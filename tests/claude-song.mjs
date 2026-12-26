import assert from 'node:assert/strict';
import {theLongWayHome} from '../dist/claude-song.mjs';
import {newClock, advanceSong, projectFromJSON, HZ} from '../dist/engine.mjs';
import {PwmRenderer} from '../dist/audio-buffer.mjs';

const p=theLongWayHome(), clock=newClock(), rate=24000, renderer=new PwmRenderer(rate,4);
assert.deepEqual(projectFromJSON(JSON.parse(JSON.stringify(p))),{...p,noiseTop:32000});
assert.equal(p.artist,'Claude');
const rows=p.songOrder.reduce((n,i)=>n+p.patterns[i].rows.length,0), ticks=rows*p.framesPerRow;
assert.equal(ticks/HZ,522.6);
assert.equal(new Set(p.songOrder).size,p.patterns.length);
const names=p.patterns.map(x=>x.name.split(/[. ]/)[0]);
assert.equal(new Set(names).size,10);

// Every trigger carries its own volume, so the song loop starts as it did the first time.
for(const pattern of p.patterns)for(const row of pattern.rows)for(const cell of row)if(cell)assert(cell.volume!=null);

const n=rate/HZ, channels=Array.from({length:4},()=>new Float32Array(n)), rms=Array(4).fill(0);
let peak=0, silent=0, longestSilence=0;
for(let tick=0;tick<ticks;tick++){
  renderer.render(channels,0,n,advanceSong(clock,p).voices);
  let active=false;
  for(let i=0;i<n;i++){
    let sum=0;
    for(let v=0;v<4;v++){const x=channels[v][i];assert(Number.isFinite(x));rms[v]+=x*x;sum+=x;if(Math.abs(x)>1e-5)active=true;}
    peak=Math.max(peak,Math.abs(sum));
  }
  silent=active?0:silent+1;
  longestSilence=Math.max(longestSilence,silent);
}
assert.equal(advanceSong(clock,p).orderIndex,0);
assert(rms.every(x=>x>0));
assert(peak>.1 && peak<1);
assert(longestSilence<HZ*3);
console.log(p.name,'duration',ticks/HZ+'s','peak',peak.toFixed(3),'longest rest',(longestSilence/HZ).toFixed(2)+'s');
