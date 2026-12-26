import assert from 'node:assert/strict';
import {rainNoteRuns,rainFrameEqual} from '../dist/rainfall-tiles.mjs';
import {blankMacro,blankPattern,newClock,advance} from '../dist/engine.mjs';
const gen=(div,n=64)=>Array.from({length:n},(_,tick)=>({
  tick,sequenceIndex:Math.floor(tick/32),frameInRow:tick%32,rowFrames:32,
  voices:[{pitch:100,duty:128,volume:200,macro:4,step:Math.floor(tick/div)%2,macroHold:tick%div,trigger:tick===0}]
}));
const runs=(frames,pitchRange=null)=>[...rainNoteRuns(frames,0,0,32,true,pitchRange)];
for(const divisor of [1,2,4,8,16,32]){
  const f=gen(divisor);
  const out=runs(f);
  assert.equal(out.length,64/divisor);
  assert(out.every(x=>x.height===divisor));
  assert.equal(out[0].sample.trigger,true);
  assert.equal(out.map(x=>x.height).reduce((a,b)=>a+b,0),64);
  assert.equal(out.filter(x=>x.sample.trigger).length,1);
  // Slices in the middle of a hold don't extend past the real boundary.
  const clipped=runs(f.slice(1,63));
  assert.equal(clipped.reduce((a,b)=>a+b.height,0),62);
}
let f=gen(16,32);
f[3].voices[0].volume=0;
assert.equal(runs(f).reduce((a,b)=>a+b.height,0),31);
assert.equal(runs(f).length,3);
f=gen(16,32);f[5].voices[0].pitch=337;f[7].voices[0].pitch=-13;
assert.equal(runs(f,[-12,336]).reduce((a,b)=>a+b.height,0),30);
f[5].voices[0].pitch=336;f[7].voices[0].pitch=-12;
assert.equal(runs(f,[-12,336]).reduce((a,b)=>a+b.height,0),32);
f=gen(16,32);f[5].voices[0].trigger=true;
assert.equal(runs(f).length,3);
assert.equal(runs(f).filter(x=>x.sample.trigger).length,2);
f=gen(16,32);f[5].voices[0].volume=100;
assert.equal(runs(f).length,4);
f=gen(16,32);f[5].voices[0].duty=90;
assert.equal(runs(f).length,4);
f=gen(16,32);f[5].voices[0].macro=9;
assert.equal(runs(f).length,4);
f=gen(16,32);f.splice(5,1);
assert.equal(runs(f).length,3);
// Unequal row durations: one held step spans two rows with exact height.
f=[
  {tick:8,sequenceIndex:0,frameInRow:2,rowFrames:3,voices:[{pitch:100,macro:0,step:3,macroHold:0,duty:100,volume:200}]},
  {tick:9,sequenceIndex:1,frameInRow:0,rowFrames:4,voices:[{pitch:100,macro:0,step:3,macroHold:1,duty:100,volume:200}]}
];
assert.equal(runs(f).length,1);
assert(Math.abs(runs(f)[0].height-(32/3+8))<1e-8);
const one=blankMacro('Single test step',1);one.rate=1/16;one.duties[0]=128;
const pattern=blankPattern('test',2,1);pattern.rows[0][0]={base:100,macro:0,volume:15};
const clock=newClock(1);
f=Array.from({length:32},()=>advance(clock,pattern,[one],32));
assert.deepEqual(f.map(fr=>fr.voices[0].macroHold),Array.from({length:32},(_,i)=>i%16));
assert.equal(runs(f).length,2); // even a single-step macro loops at each real hold boundary
const bad=structuredClone(f[4]);bad.voices[0].macroHold++;
assert.equal(rainFrameEqual(f[4],bad),false);
console.log('PASS: held glyph runs at ÷1/2/4/8/16/32, exact boundaries, variable row timing, retriggers and silence');
