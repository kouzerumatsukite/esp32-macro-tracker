import {HZ} from './engine.mjs';

const gain = 0.12;
const pitchFrequency = pitch => 32.7032 * 2 ** (pitch / 48);
const fraction = phase => phase - Math.floor(phase);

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
  }

  render(channels, offset, length, voices) {
    for (let v = 0; v < channels.length; v++) {
      const sample = voices[v];
      const output = channels[v];
      if (!sample) {
        output.fill(0, offset, offset + length);
        continue;
      }
      const increment = pitchFrequency(sample.pitch) / this.sampleRate;
      let phase = this.phases[v];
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

// One 60 Hz tracker frame can contain a fractional number of samples. Using
// cumulative integer boundaries prevents long-running drift at any sample rate.
const sampleBoundary = (index, rate) => Math.floor(index * rate / HZ);

export class BufferedStream {
  constructor(context, destination, voices, {lookahead = .25, chunkFrames = 6, lead = .02} = {}) {
    this.context = context;
    this.destination = destination;
    this.voices = voices;
    this.lookahead = lookahead;
    this.chunkFrames = chunkFrames;
    this.lead = lead;
    this.renderer = new PwmRenderer(context.sampleRate, voices);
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
      const entries = [];
      for (let i = 0; i < this.chunkFrames; i++) {
        const entry = produce();
        if (!entry) break;
        entries.push(entry);
      }
      if (!entries.length) break;
      this.schedule(entries);
    }
    return changed;
  }

  schedule(entries) {
    const rate = this.context.sampleRate;
    const first = sampleBoundary(this.frameCount, rate);
    const length = sampleBoundary(this.frameCount + entries.length, rate) - first;
    const buffer = this.context.createBuffer(this.voices, length, rate);
    const channels = Array.from({length: this.voices}, (_, voice) => buffer.getChannelData(voice));
    const start = this.nextTime;
    for (const entry of entries) {
      const offset = sampleBoundary(this.frameCount, rate) - first;
      this.frameCount++;
      const endOffset = sampleBoundary(this.frameCount, rate) - first;
      this.renderer.render(channels, offset, endOffset - offset, entry.samples);
      this.queue.push({
        entry, start: start + offset / rate, end: start + endOffset / rate,
        frameCount: this.frameCount, phases: this.renderer.phases.slice()
      });
    }
    const source = this.context.createBufferSource();
    source.buffer = buffer;
    source.connect(this.destination);
    const node = {source, end: start + length / rate};
    this.nodes.add(node);
    source.onended = () => {
      this.nodes.delete(node);
      source.disconnect();
    };
    source.start(start);
    this.nextTime = node.end;
  }

  // Keep the current frame and enough near-future audio for a glitch-free
  // handover. Cancel the rest and regenerate from the retained frame state.
  truncate(accept) {
    this.consume(accept);
    const cutoff = this.context.currentTime + this.lead;
    const kept = this.queue.filter(frame => frame.start < cutoff);
    const tail = kept.at(-1) ?? this.lastStarted;
    const boundary = tail?.end ?? this.context.currentTime;
    for (const node of this.nodes) {
      if (node.end > boundary) {
        node.source.stop(boundary);
        node.end = boundary;
      }
    }
    this.queue = kept;
    this.frameCount = tail?.frameCount ?? 0;
    this.renderer.phases.set(tail?.phases ?? new Float64Array(this.voices));
    this.nextTime = tail?.end ?? null;
    return tail?.entry ?? null;
  }

  stop() {
    for (const {source} of this.nodes) {
      source.stop();
      source.disconnect();
    }
    this.nodes.clear();
    this.queue = [];
    this.lastStarted = null;
    this.nextTime = null;
    this.frameCount = 0;
    this.renderer.phases.fill(0);
  }
}
