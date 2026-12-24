import assert from 'node:assert/strict';
import {effectivePitch,macroPitchByte,MIN_EFFECTIVE_PITCH,MAX_EFFECTIVE_PITCH,pitchLabel,pitchRanges,unifiedPitchRange,blankMacro,blankPattern,advance,newClock,starterProject,projectFromJSON,newAudition,auditionPress,auditionSample,auditionRelease,cHeader} from '../dist/engine.mjs';

// Exhaust every base/encoded byte pair, both modes; no narrowing on addition.
let low=Infinity,high=-Infinity;
for(let base=0;base<256;base++)for(let raw=0;raw<256;raw++){
  const offset=raw<128?raw:raw-256;
  const pitch=effectivePitch(base,raw,true);
  assert.equal(pitch,base+offset);
  assert.equal(effectivePitch(base,raw,false),raw);
  assert.equal(macroPitchByte(offset,true),raw);
  assert.equal(macroPitchByte(raw,false),raw);
  low=Math.min(low,pitch);high=Math.max(high,pitch);
}
assert.deepEqual([low,high],[MIN_EFFECTIVE_PITCH,MAX_EFFECTIVE_PITCH]);
for(const value of [-129,128,255,1.5,NaN])assert.equal(macroPitchByte(value,true),null);
for(const value of [-1,256,1.5,NaN])assert.equal(macroPitchByte(value,false),null);
assert.equal(pitchLabel(-128),'E-2');
assert.equal(pitchLabel(-1),'B0+3');
assert.equal(pitchLabel(0),'C1');
assert.equal(pitchLabel(255),'D#6+3');
assert.equal(pitchLabel(256),'E6');
assert.equal(pitchLabel(382),'B8+2');
for(let p=low;p<=high;p++)assert.match(pitchLabel(p),/^[A-G]#?-?\d+(?:\+[1-3])?$/);

const hold=blankMacro('Boundary test',1),release=blankMacro('Release boundary test',1);
hold.releaseMacro=1;hold.pitches[0]=128;release.pitches[0]=127;
hold.duties[0]=release.duties[0]=100;
const pattern=blankPattern('Test',2);
pattern.rows[0][0]={base:0,macro:0};
pattern.rows[1][0]={base:255,macro:1};
let clock=newClock();
const f1=advance(clock,pattern,[hold,release],1),f2=advance(clock,pattern,[hold,release],1);
assert.equal(f1.voices[0].pitch,-128);
assert.equal(f2.voices[0].pitch,382);
// Pitch-only event keeps the running macro state even across zero.
pattern.rows[1][0]={base:255,macro:null};clock=newClock();
assert.equal(advance(clock,pattern,[hold,release],1).voices[0].pitch,-128);
assert.equal(advance(clock,pattern,[hold,release],1).voices[0].pitch,127);

const audition=newAudition();
assert(auditionPress(audition,'test',0,255,0,[hold,release]));
assert.equal(auditionSample(audition,0,[hold,release]).pitch,127);
auditionRelease(audition,'test',[hold,release]);
assert.equal(auditionSample(audition,0,[hold,release]).pitch,382);
assert.equal(auditionSample(audition,0,[hold,release]),null);
// Separate and Unified must not artificially include 0 or 255 in a lane.
const frames=[{voices:[{pitch:-128,duty:1},{pitch:382,duty:1},null,null]},{voices:[{pitch:-80,duty:1},{pitch:300,duty:1},null,null]}];
const ranges=pitchRanges([frames]);
assert.deepEqual(ranges.slice(0,2),[[-128,-80],[300,382]]);
assert.deepEqual(unifiedPitchRange(ranges),[-128,382]);
assert.deepEqual(pitchRanges([[]],ranges),ranges);
assert.deepEqual(unifiedPitchRange(pitchRanges([[]])),[0,255]);

const p=starterProject();
p.macros[0].relative[0]=true;p.macros[0].pitches[0]=-128;
const normalized=projectFromJSON(p);
assert.equal(normalized.macros[0].pitches[0],128);
assert.deepEqual(projectFromJSON(JSON.parse(JSON.stringify(normalized))),normalized);
p.macros[0].relative[0]=false;assert.throws(()=>projectFromJSON(p));
assert.match(cHeader(normalized),/static inline int16_t tracker_effective_pitch/);
console.log('PASS: 131,072 ABS/REL cases, signed entry, all labels, playback, audition/release, range fitting and byte-compatible JSON/C export');
