import assert from 'node:assert/strict';
import {tinyVictoryPaws, starlightScribbles} from '../dist/cutiedot-songs.mjs';
import {newClock, advanceSong, projectFromJSON, HZ} from '../dist/engine.mjs';
import {PwmRenderer} from '../dist/audio-buffer.mjs';
for(const create of [tinyVictoryPaws,starlightScribbles]){
  const p=create(), clock=newClock(), rate=48000, renderer=new PwmRenderer(rate,4);
  assert.deepEqual(projectFromJSON(JSON.parse(JSON.stringify(p))),{...p,noiseTop:32000});
  assert.equal(p.artist,'CutieDot');
  assert.equal(p.patterns.length,4);
  const sampleCount=rate/HZ, channels=Array.from({length:4},()=>new Float32Array(sampleCount));
  const ticks=p.patterns.reduce((n,pattern)=>n+pattern.rows.length,0)*p.framesPerRow;
  const rms=Array(4).fill(0),patternSet=new Set(),basePitch=new Set();
  let mixPeak=0, silenceFrames=0;
  for(let tick=0;tick<ticks;tick++){
    const frame=advanceSong(clock,p);
    patternSet.add(frame.patternIndex);
    renderer.render(channels,0,sampleCount,frame.voices);
    let active=false;
    for(let i=0;i<sampleCount;i++){
      let sum=0;
      for(let v=0;v<4;v++){
        const x=channels[v][i]; assert(Number.isFinite(x)); rms[v]+=x*x; sum+=x;
        if(Math.abs(x)>1e-5)active=true;
      }
      mixPeak=Math.max(mixPeak,Math.abs(sum));
    }
    if(!active)silenceFrames++;
    if(frame.voices[0]?.duty>0)basePitch.add(frame.voices[0].base);
  }
  assert.equal(patternSet.size,4);
  assert.equal(advanceSong(clock,p).patternIndex,0);
  assert(basePitch.size>=8);
  assert(rms.every(x=>x>0));
  assert(mixPeak>.1 && mixPeak<1);
  assert(silenceFrames<ticks*.12);
  console.log(p.name, 'duration',(ticks/HZ).toFixed(2)+'s','peak',mixPeak.toFixed(3),
    'voice RMS',rms.map(x=>Math.sqrt(x/(ticks*sampleCount)).toFixed(3)).join('/'), 'rests',silenceFrames);
}
