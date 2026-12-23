import assert from 'node:assert/strict';
import {
  HZ, blankMacro, starterProject, newClock, advanceSong, newAudition,
  auditionSlot, auditionPress, auditionRelease, auditionSample, auditionStop,
  pianoKeyPitch,
} from '../dist/engine.mjs';
import {PwmRenderer} from '../dist/audio-buffer.mjs';

const first = 4, count = 16, state = newAudition(first + count);
const hold = blankMacro('sustain', 4);
hold.releaseMacro = 1;
hold.loopstart = 1;
hold.pitches.splice(0,4,0,1,2,3);
hold.duties.splice(0,4,120,130,140,150);
const tail = blankMacro('release', 3);
tail.duties.splice(0,3,80,40,0);
const macros = [hold,tail];
const press = (key, pitch = pianoKeyPitch(key), bank = 0) => {
  const slot = auditionSlot(state, key, first);
  if (slot >= 0) assert(auditionPress(state,key,slot,pitch,bank,macros));
  return slot;
};

// Sequence audition has its own four channels; polyphonic audition must
// allocate elsewhere and leave their state exactly as it was.
assert(auditionPress(state,'SequenceTest',0,48,0,macros));
const originalSequence = structuredClone(state.slice(0,first));
const z = press('KeyZ'), x = press('KeyX'), c = press('KeyC');
assert.deepEqual([z,x,c],[4,5,6]);
assert.deepEqual([z,x,c].map(slot=>auditionSample(state,slot,macros).pitch),[96,104,112]);
assert.equal(press('KeyZ'),-1); // key repeat never adds another note
assert.deepEqual(auditionRelease(state,'KeyX',macros),[x]);
assert.equal(state[z].phase,'held'); assert.equal(state[c].phase,'held');
assert.deepEqual([0,1,2].map(()=>auditionSample(state,x,macros).duty),[80,40,0]);
assert.equal(auditionSample(state,x,macros),null);
assert.equal(state[x],null);
assert.deepEqual(state.slice(0,first),originalSequence);

// Release tails are independent, even on retrigger. All slots can be held
// and the allocator will not take an already held note from the keyboard.
auditionRelease(state,'KeyZ',macros);
assert.equal(press('KeyZ'),z);
assert.equal(state[z].phase,'held');
const keys = ['KeyS','KeyD','KeyV','KeyG','KeyB','KeyH','KeyN','KeyJ','KeyM','Comma','KeyL','Period','KeyQ','KeyW'];
keys.forEach(key=>assert(press(key)>=first));
assert.equal(state.slice(first).filter(v=>v?.phase==='held').length,count);
assert.equal(press('KeyE'),-1);
const releasing = auditionRelease(state,'KeyS',macros)[0];
assert.equal(press('KeyE'),releasing);
assert.deepEqual(auditionRelease(state,'KeyS',macros),[]);
assert.equal(state[releasing].key,'KeyE');
assert.deepEqual(state.slice(0,first),originalSequence);

// Audition and song renderers do not share clocks or oscillator phases.
// Overlap a chord and the actual song; song samples must remain bit-identical.
const song = starterProject(), a = newClock(), b = newClock();
const rate=24000, samplesPerFrame=rate/HZ;
const songOnly = new PwmRenderer(rate,4);
const concurrentSong = new PwmRenderer(rate,4);
const concurrentPreview = new PwmRenderer(rate,count);
const render = (renderer, voices) => {
  const channels = Array.from({length:voices.length},()=>new Float32Array(samplesPerFrame));
  renderer.render(channels,0,samplesPerFrame,voices);
  return channels;
};
for (let frame=0;frame<20;frame++) {
  const expected = render(songOnly,advanceSong(a,song).voices);
  render(concurrentPreview,Array.from({length:count},(_,i)=>auditionSample(state,first+i,macros)));
  const actual = render(concurrentSong,advanceSong(b,song).voices);
  assert.deepEqual(actual,expected);
}
assert.deepEqual(a,b);
auditionStop(state);assert(state.every(v=>v===null));
console.log('PASS: 16-key independent chords, key-up release/retrigger, bounded allocation, panic and bit-identical concurrent song audio');
