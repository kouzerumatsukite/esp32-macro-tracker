import assert from 'node:assert/strict';
import {BufferedStream, PwmRenderer} from '../dist/audio-buffer.mjs';
import {advance, newClock, starterProject} from '../dist/engine.mjs';

class FakeContext {
  constructor(sampleRate = 48000) {
    this.sampleRate = sampleRate;
    this.currentTime = 0;
    this.sources = [];
  }

  createBuffer(count, length, rate) {
    const data = Array.from({length: count}, () => new Float32Array(length));
    return {length, rate, data, getChannelData: voice => data[voice], copyToChannel:(input,voice,offset=0)=>data[voice].set(input.subarray(0,length-offset),offset)};
  }

  createBufferSource() {
    const source = {
      starts: [], stops: [],
      connect() {}, disconnect() {},
      start(time) { this.starts.push(time); },
      stop(time = 0) { this.stops.push(time); }
    };
    this.sources.push(source);
    return source;
  }
}

const sample = {pitch: 144, duty: 128};
for (const rate of [22050, 44100, 48000]) {
  const whole = new Float32Array(rate);
  const first = new Float32Array(Math.floor(rate / 7));
  const second = new Float32Array(rate - first.length);
  new PwmRenderer(rate, 1).render([whole], 0, rate, [sample]);
  const split = new PwmRenderer(rate, 1);
  split.render([first], 0, first.length, [sample]);
  split.render([second], 0, second.length, [sample]);
  assert.deepEqual(whole, Float32Array.from([...first, ...second]));
  assert(whole.some(value => value > 0) && whole.some(value => value < 0));
  assert(whole.every(value => Number.isFinite(value) && Math.abs(value) < .13));

  const renderer = new PwmRenderer(rate, 3);
  const channels = Array.from({length: 3}, () => new Float32Array(100));
  renderer.render(channels, 0, 100, [sample, {...sample, duty: 0}, {...sample, duty: 255}]);
  assert(channels[0].some(Boolean));
  assert(channels[1].every(value => value === 0));
  assert(channels[2].every(value => value === 0));
  assert(renderer.phases[1] > 0);
}

// The whole buffer is scheduled on the audio clock, even when the UI timer stalls.
const context = new FakeContext(22050);
const stream = new BufferedStream(context, {}, 4);
const project = starterProject();
const tracker = newClock();
const played = [];
const produce = () => {
  const frame = advance(tracker, project.patterns[0], project.macros, project.framesPerRow);
  return {samples: frame.voices, frame};
};
const accept = entry => played.push(entry.frame.tick);
stream.pump(produce, accept);
assert.equal(played.length, 0);
assert.equal(context.sources.length, 3);
assert.equal(context.sources[0].buffer.data.length, 4);
assert(context.sources[0].buffer.data[0].some(Boolean));
assert.equal(context.sources.reduce((n, source) => n + source.buffer.length, 0), Math.floor(18 * context.sampleRate / 60));

context.currentTime = .221; // 200 ms stall, completely covered by the lookahead.
stream.pump(produce, accept);
assert.equal(stream.underruns, 0);
assert.deepEqual(played, Array.from({length: 13}, (_, i) => i));
for (let i = 1; i < context.sources.length; i++) {
  const previous = context.sources[i - 1];
  assert(Math.abs(context.sources[i].starts[0] - (previous.starts[0] + previous.buffer.length / context.sampleRate)) < 1e-10);
}

context.currentTime = 1; // Longer than the lookahead: pause, then resume without skipping frames.
stream.pump(produce, accept);
assert.equal(stream.underruns, 1);
const last = played.at(-1);
assert.equal(stream.queue[0].entry.frame.tick, last + 1);
assert(stream.queue[0].start > context.currentTime);
assert.deepEqual(played, Array.from({length: last + 1}, (_, i) => i));
stream.stop();
assert.equal(stream.queue.length, 0);
assert.equal(stream.nodes.size, 0);
assert(context.sources.every(source => source.stops.length));

const editedContext = new FakeContext();
const edited = new BufferedStream(editedContext, {}, 1);
let next = 0;
let duty = 128;
const event = () => ({samples: [{...sample, duty}], tick: next++});
const consumed = [];
const onFrame = entry => consumed.push(entry.tick);
edited.pump(event, onFrame);
editedContext.currentTime = .127;
const tail = edited.truncate(onFrame);
assert(tail);
const boundary = edited.nextTime;
const retainedPhase = edited.renderer.phases[0];
assert(boundary >= editedContext.currentTime);
assert(editedContext.sources.some(source => source.stops.includes(boundary)));
next = tail.tick + 1;
duty = 48;
edited.pump(event, onFrame);
const newest = editedContext.sources.find(source => source.starts[0] === boundary);
assert(newest);
const expected = new Float32Array(newest.buffer.length);
const testRenderer = new PwmRenderer(editedContext.sampleRate, 1);
testRenderer.phases[0] = retainedPhase;
testRenderer.render([expected], 0, expected.length, [{...sample, duty}]);
assert.deepEqual(newest.buffer.data[0], expected);
editedContext.currentTime = .35;
edited.consume(onFrame);
assert.deepEqual(consumed, Array.from({length: consumed.length}, (_, i) => i));
edited.stop();

const singleContext = new FakeContext();
const oneShot = new BufferedStream(singleContext, {}, 1, {lookahead: .12, chunkFrames: 3, lead: .012});
let step = 0;
oneShot.pump(() => step < 3 ? {samples: [sample], step: step++} : null, () => {});
assert.equal(singleContext.sources.length, 1);
oneShot.stop();
assert(singleContext.sources.every(source => source.stops.length));

console.log('PASS: sample-accurate PCM at three rates, phase continuity, muted/full duty, 200 ms stall, underrun recovery, edit regeneration, and immediate cancellation');

// Hidden tabs can have their JS timers grouped into one-second wakeups. The
// audio clock still owns the scheduled PCM, and the playhead catches up exactly.
const hiddenContext = new FakeContext();
const hidden = new BufferedStream(hiddenContext,{},1,{lookahead:3,chunkFrames:30});
let produced = 0;
const heard = [];
const hiddenProduce = () => ({samples:[sample], tick:produced++});
hidden.pump(hiddenProduce,e=>heard.push(e.tick));
hiddenContext.currentTime=2.2;
hidden.pump(hiddenProduce,e=>heard.push(e.tick));
assert.equal(hidden.underruns,0);
assert(heard.length>120);
assert.deepEqual(heard,Array.from({length:heard.length},(_,i)=>i));
hidden.stop();
console.log('PASS: background PCM queue survives a 2.2-second main-thread stall');
