import assert from 'node:assert/strict';
import {pocketSunrise} from '../dist/sol-song.mjs';
import {newClock, advanceSong, projectFromJSON, HZ} from '../dist/engine.mjs';
import {PwmRenderer} from '../dist/audio-buffer.mjs';

const p=pocketSunrise(), clock=newClock(), rate=48000, renderer=new PwmRenderer(rate,4);
assert.deepEqual(projectFromJSON(JSON.parse(JSON.stringify(p))),{...p,noiseTop:32000});
assert.equal(p.artist,'Sol');
assert.equal(p.patterns.length,4);
assert(p.patterns.every(pattern=>pattern.rows.length===96));
const ticks=p.patterns.reduce((n,pattern)=>n+pattern.rows.length,0)*p.framesPerRow;
const n=rate/HZ, channels=Array.from({length:4},()=>new Float32Array(n));
const rms=Array(4).fill(0), patterns=new Set(), melody=new Set();
let peak=0;
for(let tick=0;tick<ticks;tick++){
  const frame=advanceSong(clock,p);
  patterns.add(frame.patternIndex);
  const lead=frame.voices[0];
  if(lead?.duty && lead?.volume)melody.add(lead.base);
  renderer.render(channels,0,n,frame.voices);
  for(let i=0;i<n;i++){
    let sum=0;
    for(let v=0;v<4;v++){
      const x=channels[v][i];assert(Number.isFinite(x));rms[v]+=x*x;sum+=x;
    }
    peak=Math.max(peak,Math.abs(sum));
  }
}
assert.equal(patterns.size,4);
assert.equal(advanceSong(clock,p).patternIndex,0);
assert(melody.size>=12);
assert(rms.every(x=>x>0));
assert(peak>.1 && peak<1);
console.log(p.name, 'duration',ticks/HZ+'s','peak',peak.toFixed(3),
  'voice RMS',rms.map(x=>Math.sqrt(x/(ticks*n)).toFixed(3)).join('/'));
