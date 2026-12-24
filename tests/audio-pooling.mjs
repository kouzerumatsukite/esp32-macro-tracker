import assert from 'node:assert/strict';
import {BufferedStream,AudioBufferPool,audioBufferPool,PCM_IDLE_LIMIT_BYTES} from '../dist/audio-buffer.mjs';

// Model native source ownership: a buffer remains leased up to its actual
// ended callback, not merely until stop() is requested. Use silence for the
// allocation workload; existing audio-buffer tests cover sample math.
class FakeContext {
  constructor(rate=48000){this.sampleRate=rate;this.currentTime=0;this.sources=[];this.buffers=0;this.copies=0;}
  createBuffer(voices,length,rate){
    assert.equal(rate,this.sampleRate);this.buffers++;
    const data=Array.from({length:voices},()=>new Float32Array(length));
    return {length,voices,data,copyToChannel:(input,ch,offset=0)=>{
      this.copies++;
      assert.equal(offset,0);
      data[ch].set(input.subarray(0,length));
    }};
  }
  createBufferSource(){
    const source={buffer:null,startTime:Infinity,stopTime:Infinity,ended:false,
      connect(){},disconnect(){},start(t){this.startTime=t;},stop(t=0){this.stopTime=t;}};
    this.sources.push(source);return source;
  }
  advance(t){
    this.currentTime=t;
    for(const s of this.sources){
      if(!s.ended&&Math.min(s.stopTime,s.startTime+s.buffer.length/this.sampleRate)<=t){
        s.ended=true;s.onended?.();
      }
    }
    const active=this.sources.filter(s=>!s.ended&&s.startTime<Infinity);
    assert.equal(new Set(active.map(s=>s.buffer)).size,active.length,'live sources must never share a leased buffer');
  }
}
const silence={samples:[null,null,null,null]};
const accept=()=>{};

// Foreground: 10 seconds, then a second start in the same context. Timings
// remain contiguous and new sources are still one-shot objects.
const context=new FakeContext();
const stream=new BufferedStream(context,{},4);
let sequenceTick=0;const heard=[];
const produce=()=>({...silence,tick:sequenceTick++});
const consume=e=>heard.push(e.tick);
for(let i=0;i<=1000;i++){context.advance(i/100);stream.pump(produce,consume);}
const pool=audioBufferPool(context);
assert(context.sources.length>=100);
assert(context.buffers<=5);
assert(pool.reused>=95);
assert.equal(pool.scratchAllocations,1);
assert.equal(context.copies,context.sources.length*4);
assert.deepEqual(heard,Array.from({length:heard.length},(_,i)=>i));
for(let i=1;i<context.sources.length;i++)assert(Math.abs(context.sources[i].startTime-context.sources[i-1].startTime-.1)<1e-9);
const initialBuffers=context.buffers;
stream.stop();
assert.equal(stream.nodes.size,0);
assert.equal(stream.queue.length,0);
context.advance(10.01);
const restart=new BufferedStream(context,{},4);
restart.pump(()=>silence,accept);
assert.equal(context.buffers,initialBuffers);
assert.equal(restart.pool,pool);
restart.stop();context.advance(10.02);
assert(pool.idleBytes<=PCM_IDLE_LIMIT_BYTES);
console.log('10s foreground:',{sources:context.sources.length-3,allocated:initialBuffers,reused:pool.reused,scratch:pool.scratchAllocations,idleBytes:pool.idleBytes});

// A stop is not an ended callback. A new stream must lease separate native
// buffers until old callbacks arrive, even when switching within one tick.
const stopCtx=new FakeContext();
const first=new BufferedStream(stopCtx,{},4);
first.pump(()=>silence,accept);const old=stopCtx.sources.map(s=>s.buffer);
first.stop();
const second=new BufferedStream(stopCtx,{},4);second.pump(()=>silence,accept);
assert(stopCtx.sources.slice(3).every(s=>!old.includes(s.buffer)));
stopCtx.advance(.01);
second.stop();stopCtx.advance(.02);
assert.equal(audioBufferPool(stopCtx).idleBytes,stopCtx.buffers*4800*4*4);

// Truncated sources release only on ended; queued state and timing remain
// contiguous and the kept entry still has the correct phase snapshot.
const edits=new FakeContext(44100);const seq=new BufferedStream(edits,{},4);
let tick=0;const consumed=[];
seq.pump(()=>({...silence,tick:tick++}),e=>consumed.push(e.tick));
edits.advance(.127);
const tail=seq.truncate(e=>consumed.push(e.tick));
const boundary=seq.nextTime;
tick=tail.tick+1;
seq.pump(()=>({...silence,tick:tick++}),e=>consumed.push(e.tick));
assert(edits.sources.some(s=>s.startTime===boundary));
edits.advance(.4);seq.consume(e=>consumed.push(e.tick));
assert.deepEqual(consumed,Array.from({length:consumed.length},(_,i)=>i));
seq.stop();edits.advance(.41);

// Background lookahead and irregular sample rate/partial chunk lengths.
const bg=new FakeContext(22051);const background=new BufferedStream(bg,{},4,{lookahead:3,chunkFrames:6});
let produced=0,played=[];
for(let second=0;second<=10;second++){
  bg.advance(second);
  background.pump(()=>({...silence,tick:produced++}),e=>played.push(e.tick));
}
assert.equal(background.underruns,0);
assert.deepEqual(played,Array.from({length:played.length},(_,i)=>i));
assert(audioBufferPool(bg).created<=36);
assert(audioBufferPool(bg).idleBytes<=PCM_IDLE_LIMIT_BYTES);
background.stop();bg.advance(10.01);
assert(audioBufferPool(bg).idleBytes<=PCM_IDLE_LIMIT_BYTES);

// Exact-size buckets, shared scratch, multiple simultaneous preview streams,
// duplicate-ended safety and a strict retained-memory budget.
const small=new FakeContext();
const bounded=new AudioBufferPool(small,{idleLimit:64,maxPerSize:2});
const leases=Array.from({length:6},()=>bounded.acquire(1,4));
for(const l of leases)bounded.release(l);
assert.equal(bounded.idleBytes,32);
bounded.release(leases[0]);assert.equal(bounded.idleBytes,32);
assert.equal(bounded.acquire(1,4),leases[1]);
assert.equal(bounded.idleBytes,16);
const scratch=bounded.scratchFor(1,100);
assert.equal(bounded.scratchFor(1,20),scratch);
assert.notEqual(bounded.scratchFor(1,101),scratch);
assert.equal(bounded.scratchAllocations,2);
const poly=new FakeContext(),previews=Array.from({length:16},()=>new BufferedStream(poly,{},1,{lookahead:.12,chunkFrames:3,lead:.012}));
for(let i=0;i<=100;i++){
  poly.advance(i/100);
  for(const p of previews)p.pump(()=>({samples:[null]}),accept);
}
assert.equal(audioBufferPool(poly).scratchAllocations,1);
for(const p of previews)p.stop();poly.advance(1.01);
assert(audioBufferPool(poly).idleBytes<=PCM_IDLE_LIMIT_BYTES);
console.log('PASS: native lifetime, exact-size reuse, capped idle pool, shared scratch, phase state, background, stop/restart and polyphony');
