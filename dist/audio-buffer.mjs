import {HZ,ENGINE_HZ_SCALE,engineHzMilli,noiseFrequency} from './engine.mjs';
import {PAN_CENTER,panGains,fineFrequency} from './macro-columns.mjs';

const gain = 0.12;
const pitchFrequency = pitch => 32.7032 * 2 ** (pitch / 48);
const fraction = phase => phase - Math.floor(phase);
const Q32 = 4294967296;
export const noiseSeed = voice => (0x7fff ^ (voice & 0x7fff)) || 1;
// Maximal-length 15-bit register: x^15 + x^14 + 1, never seed zero.
export const lfsrStep = state => (state >>> 1) | (((state ^ (state >>> 1)) & 1) << 14);


// Smooth the two PWM edges over one sample to reduce high-frequency aliasing.
function polyBlep(phase, increment) {
  if (phase < increment) {
    const t = phase / increment;
    return t + t - t * t - 1;
  }
  if (phase > 1 - increment) {
    const t = (phase - 1) / increment;
    return t * t + t + t + 1;
  }
  return 0;
}

export class PwmRenderer {
  constructor(sampleRate, voices) {
    this.sampleRate = sampleRate;
    this.phases = new Float64Array(voices);
    this.noisePhases = new Uint32Array(voices);
    this.noiseStates = Uint16Array.from({length:voices},(_,v)=>noiseSeed(v));
  }

  render(channels, offset, length, voices) {
    for (let v = 0; v < channels.length; v++) {
      const sample = voices[v];
      const output = channels[v];
      if (!sample) {
        output.fill(0, offset, offset + length);
        continue;
      }
      const increment = fineFrequency(pitchFrequency, sample.pitch, sample.fine) / this.sampleRate;
      // A macro may set the wave's phase or turn it, in steps of 1/256 wave, at the start of a step.
      if (sample.phaseSet !== undefined) this.phases[v] = sample.phaseSet / 256;
      if (sample.phaseAdd) this.phases[v] = fraction(this.phases[v] + sample.phaseAdd / 256);
      let phase = this.phases[v];
      if(sample.noiseFreq){
        // A second phase accumulator clocks a per-voice LFSR. The digital
        // gate is literally PWM & bit; remove its mean for signed PCM.
        const noiseInc=Math.round(noiseFrequency(sample.noiseFreq)/this.sampleRate*Q32);
        let np=this.noisePhases[v], state=this.noiseStates[v];
        const duty=sample.duty/255, amplitude=gain*(sample.volume??255)/255;
        for(let i=offset;i<offset+length;i++){
          output[i]=amplitude*((phase<duty&&(state&1)?1:0)-duty*.5);
          phase=fraction(phase+increment);
          const next=np+noiseInc;
          for(let wraps=Math.floor(next/Q32);wraps>0;wraps--)state=lfsrStep(state);
          np=next>>>0;
        }
        this.phases[v]=phase;this.noisePhases[v]=np;this.noiseStates[v]=state;
        continue;
      }
      if (sample.duty === 0 || sample.duty === 255 || sample.volume === 0) {
        // A constant logic level makes no audible AC signal.
        output.fill(0, offset, offset + length);
        this.phases[v] = fraction(phase + increment * length);
        continue;
      }
      const duty = sample.duty / 255;
      const amplitude = gain * (sample.volume ?? 255) / 255;
      for (let i = offset; i < offset + length; i++) {
        const pulse = (phase < duty ? 1 : 0) - duty;
        const smooth = pulse + .5 * (polyBlep(phase, increment) - polyBlep(fraction(phase - duty), increment));
        output[i] = amplitude * smooth;
        phase = fraction(phase + increment);
      }
      this.phases[v] = phase;
    }
  }
}

// Turn rendered voices into left (first half of the channels) and right (second half).
export function panVoices(channels, offset, length, voices) {
  const count = channels.length / 2;
  for (let v = 0; v < count; v++) {
    const [left, right] = panGains(voices[v]?.pan), l = channels[v], r = channels[v + count];
    for (let i = offset; i < offset + length; i++) {const x = l[i]; r[i] = x * right; l[i] = x * left;}
  }
}

// One engine frame can contain a fractional number of samples. Using
// cumulative integer boundaries prevents long-running drift at any sample rate.
export function sampleBoundary(index, rate, timingHz=HZ){
  const numerator=rate*ENGINE_HZ_SCALE, denominator=engineHzMilli(timingHz);
  // Quotient/remainder limits intermediate integer products, even after a
  // long run. At fractional Hz, never accumulate rounded samples per tick.
  const quotient=Math.floor(index/denominator), remainder=index%denominator;
  return quotient*numerator+Math.floor(remainder*numerator/denominator);
}

// One pool per AudioContext, shared by sequence and preview voices. Never
// lease a buffer until its previous one-shot source has actually ended.
export const PCM_IDLE_LIMIT_BYTES = 1024 * 1024;
export class AudioBufferPool {
  constructor(context, {idleLimit=PCM_IDLE_LIMIT_BYTES,maxPerSize=16}={}) {
    this.context=context;this.idleLimit=idleLimit;this.maxPerSize=maxPerSize;
    this.buckets=new Map();this.scratch=new Map();this.idleBytes=0;
    this.created=0;this.reused=0;this.scratchAllocations=0;
  }
  acquire(voices,length) {
    const key=voices+':'+length,bucket=this.buckets.get(key);
    if(bucket?.length){
      const lease=bucket.pop();if(!bucket.length)this.buckets.delete(key);
      this.idleBytes-=lease.bytes;lease.inUse=true;this.reused++;return lease;
    }
    this.created++;
    return {buffer:this.context.createBuffer(voices,length,this.context.sampleRate),key,bytes:voices*length*4,inUse:true};
  }
  release(lease) {
    if(!lease?.inUse)return;
    lease.inUse=false;
    if(lease.bytes>this.idleLimit-this.idleBytes)return;
    let bucket=this.buckets.get(lease.key);
    if(!bucket){bucket=[];this.buckets.set(lease.key,bucket);}
    if(bucket.length>=this.maxPerSize)return;
    bucket.push(lease);this.idleBytes+=lease.bytes;
  }
  // Calls are synchronous on the JS thread and copyToChannel copies samples,
  // so all streams of this channel count can share the same scratch memory.
  // Never retain getChannelData() views: Web Audio may detach them on start.
  scratchFor(voices,length) {
    let channels=this.scratch.get(voices);
    if(!channels||channels[0].length<length){
      channels=Array.from({length:voices},()=>new Float32Array(length));
      this.scratch.set(voices,channels);this.scratchAllocations++;
    }
    return channels;
  }
}
const bufferPools=new WeakMap();
export function audioBufferPool(context) {
  let pool=bufferPools.get(context);
  if(!pool){pool=new AudioBufferPool(context);bufferPools.set(context,pool);}
  return pool;
}

// How much sound to prepare ahead while the page is visible. Edits cancel and re-render what is
// queued, so a longer queue does not delay them. Phones freeze the page for longer (scrolling,
// switching patterns), so they start with more, and every gap that still happens doubles it.
export class AudioCushion {
  constructor(touch = false) { this.seconds = touch ? .75 : .25; }
  lookahead(stream, background = false) {
    if (stream.underruns) {
      stream.underruns = 0;
      this.seconds = Math.min(1.5, this.seconds * 2);
    }
    return background ? 3 : this.seconds;
  }
}

export class BufferedStream {
  // stereo: where chunks with panned voices go, as twice the channels: every voice's left, then every right.
  constructor(context, destination, voices, {stereo = null, lookahead = .25, timingHz = HZ, chunkFrames = Math.max(1,Math.round(timingHz*.1)), lead = .02} = {}) {
    this.context = context;
    this.destination = destination;
    this.stereo = stereo;
    this.voices = voices;
    this.lookahead = lookahead;
    this.timingHz=timingHz;
    this.chunkFrames = chunkFrames;
    this.lead = lead;
    this.renderer = new PwmRenderer(context.sampleRate, voices);
    this.pool = audioBufferPool(context);
    this.entries = [];
    this.freeFrames = [];
    this.frameCount = 0;
    this.nextTime = null;
    this.queue = [];
    this.nodes = new Set();
    this.lastStarted = null;
    this.underruns = 0;
  }

  consume(accept) {
    let changed = false;
    const now = this.context.currentTime;
    while (this.queue.length && this.queue[0].start <= now) {
      this.recycleFrame(this.lastStarted);
      this.lastStarted = this.queue.shift();
      accept(this.lastStarted.entry);
      changed = true;
    }
    return changed;
  }

  pump(produce, accept) {
    const changed = this.consume(accept);
    const now = this.context.currentTime;
    if (this.nextTime === null) this.nextTime = now + this.lead;
    else if (this.nextTime < now) {
      // If a stall exceeds the queued duration, give the audio thread a new
      // start time. Resume the next unrendered frame; never skip macro steps.
      this.underruns++;
      this.nextTime = now + this.lead;
    }
    while (this.nextTime < now + this.lookahead) {
      const entries = this.entries;
      entries.length = 0;
      for (let i = 0; i < this.chunkFrames; i++) {
        const entry = produce();
        if (!entry) break;
        entries.push(entry);
      }
      if (!entries.length) break;
      this.schedule(entries);
      entries.length = 0;
    }
    return changed;
  }

  recycleFrame(frame) {
    if(!frame)return;
    frame.entry=null;
    // Three seconds of engine-rate lookahead plus one chunk. Larger uncommon
    // queues don't keep unbounded retired metadata after playback.
    if(this.freeFrames.length<Math.ceil(this.timingHz*3.2))this.freeFrames.push(frame);
  }

  schedule(entries) {
    const rate = this.context.sampleRate;
    const first = sampleBoundary(this.frameCount, rate,this.timingHz);
    const length = sampleBoundary(this.frameCount + entries.length, rate,this.timingHz) - first;
    const panned=this.stereo!==null&&entries.some(entry=>entry.samples.some(sample=>sample?.pan!==undefined&&sample.pan!==PAN_CENTER));
    const count=panned?this.voices*2:this.voices;
    const lease=this.pool.acquire(count,length),buffer=lease.buffer;
    const channels=this.pool.scratchFor(count,length),mono=panned?channels.slice(0,this.voices):channels;
    const start = this.nextTime;
    let source=null,node=null;
    try {
      for (const entry of entries) {
        const offset = sampleBoundary(this.frameCount, rate,this.timingHz) - first;
        this.frameCount++;
        const endOffset = sampleBoundary(this.frameCount, rate,this.timingHz) - first;
        this.renderer.render(mono, offset, endOffset - offset, entry.samples);
        if(panned)panVoices(channels, offset, endOffset - offset, entry.samples);
        const record=this.freeFrames.pop()??{phases:new Float64Array(this.voices),noisePhases:new Uint32Array(this.voices),noiseStates:new Uint16Array(this.voices)};
        record.entry=entry;record.start=start+offset/rate;record.end=start+endOffset/rate;
        record.frameCount=this.frameCount;record.phases.set(this.renderer.phases);
        record.noisePhases.set(this.renderer.noisePhases);record.noiseStates.set(this.renderer.noiseStates);
        this.queue.push(record);
      }
      for(let voice=0;voice<count;voice++){
        // copyToChannel copies only as many samples as fit in the exact
        // buffer length, even if the reusable scratch array is larger.
        if(typeof buffer.copyToChannel==='function')buffer.copyToChannel(channels[voice],voice,0);
        else buffer.getChannelData(voice).set(channels[voice].length===length?channels[voice]:channels[voice].subarray(0,length));
      }
      source = this.context.createBufferSource();
      source.buffer = buffer;
      source.connect(!panned?this.destination:typeof this.stereo==='function'?this.stereo():this.stereo);
      node = {source, lease, end: start + length / rate, disconnected:false};
      this.nodes.add(node);
      source.onended = () => {
        if(!node.lease)return; // stop/ended races cannot return the lease twice
        this.nodes.delete(node);
        source.onended=null;
        if(!node.disconnected)source.disconnect();
        node.disconnected=true;
        this.pool.release(node.lease);node.lease=null;
      };
      source.start(start);
      this.nextTime = node.end;
    } catch(error) {
      // An unsuccessful start has no scheduled consumer. The caller resets
      // its transport; prevent an orphaned buffer/node on that failure path.
      if(node){this.nodes.delete(node);node.lease=null;}
      if(source){source.onended=null;source.disconnect();}
      this.pool.release(lease);
      throw error;
    }
  }

  // Keep the current frame and enough near-future audio for a glitch-free
  // handover. Cancel the rest and regenerate from the retained frame state.
  truncate(accept) {
    this.consume(accept);
    const cutoff = this.context.currentTime + this.lead;
    let keepCount=0;
    while(keepCount<this.queue.length&&this.queue[keepCount].start<cutoff)keepCount++;
    const tail = this.queue[keepCount-1] ?? this.lastStarted;
    const boundary = tail?.end ?? this.context.currentTime;
    for (const node of this.nodes) {
      if (node.end > boundary) {
        node.source.stop(boundary);
        node.end = boundary;
      }
    }
    for(let i=keepCount;i<this.queue.length;i++)this.recycleFrame(this.queue[i]);
    this.queue.length=keepCount;
    this.frameCount = tail?.frameCount ?? 0;
    if(tail){
      this.renderer.phases.set(tail.phases);
      this.renderer.noisePhases.set(tail.noisePhases);
      this.renderer.noiseStates.set(tail.noiseStates);
    }else this.resetOscillatorState();
    this.nextTime = tail?.end ?? null;
    return tail?.entry ?? null;
  }

  stop() {
    for (const node of this.nodes) {
      node.source.stop();
      if(!node.disconnected)node.source.disconnect();
      node.disconnected=true;
      // The native source may still own its samples until its ended event.
      // Keep the callback alive and return the lease only then.
    }
    this.nodes.clear();
    for(const frame of this.queue)this.recycleFrame(frame);
    this.queue.length=0;
    this.recycleFrame(this.lastStarted);this.lastStarted = null;
    this.entries.length=0;
    this.nextTime = null;
    this.frameCount = 0;
    this.resetOscillatorState();
  }
  resetOscillatorState(){
    this.renderer.phases.fill(0);
    this.renderer.noisePhases.fill(0);
    this.renderer.noiseStates.forEach((_,v)=>{this.renderer.noiseStates[v]=noiseSeed(v);});
  }
}
