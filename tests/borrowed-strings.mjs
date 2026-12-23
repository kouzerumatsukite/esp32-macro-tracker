import assert from 'node:assert/strict';
import {borrowedStrings} from '../dist/borrowed-strings.mjs';
import {advanceSong,newClock,projectFromJSON,transportTimeline,HZ} from '../dist/engine.mjs';
import {PwmRenderer} from '../dist/audio-buffer.mjs';
const p=borrowedStrings();
assert.equal(p.artist,'Claude');assert.equal(p.patterns.length,11);assert.equal(p.macros.length,15);
assert.deepEqual(projectFromJSON(JSON.parse(JSON.stringify(p))),p);
const timeline=transportTimeline(p),clock=newClock(),rate=24000,n=rate/HZ;
const render=new PwmRenderer(rate,4),channels=Array.from({length:4},()=>new Float32Array(n)),rms=Array(4).fill(0);
let peak=0;
for(let tick=0;tick<timeline.ticks;tick++){
  const f=advanceSong(clock,p);render.render(channels,0,n,f.voices);
  for(let i=0;i<n;i++){
    let sum=0;for(let v=0;v<4;v++){const x=channels[v][i];assert(Number.isFinite(x));sum+=x;rms[v]+=x*x;}
    peak=Math.max(peak,Math.abs(sum));
  }
}
assert(rms.every(x=>x>0));assert(peak>0 && peak<1);assert.equal(advanceSong(clock,p).orderIndex,0);
p.macros[0].pitches[0]=255;assert.notEqual(borrowedStrings().macros[0].pitches[0],255);
console.log('Borrowed Strings:',timeline.ticks/HZ+'s', 'peak',peak.toFixed(3),'all four voices active, loop and independent copies verified');
