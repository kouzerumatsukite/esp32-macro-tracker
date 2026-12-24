import assert from 'node:assert/strict';
import {blankMacro,blankPattern,starterProject,projectFromJSON,engineHz,macroRate,advance,advanceSong,newClock,copyClock,clockAtSongRow,transportTimeline,cHeader,newAudition,auditionPress,auditionRelease,auditionSample} from '../dist/engine.mjs';
import {BufferedStream,sampleBoundary} from '../dist/audio-buffer.mjs';

const make=()=>{const m=blankMacro('test',4);m.loopstart=1;m.duties.splice(0,4,12,24,36,48);return m;};
for(const divisor of [1,2,4,8]){
 const m=make();m.rate=1/divisor;const p=blankPattern('clock',4);p.rows[0][0]={base:48,macro:0};p.rows[1][0]={base:64,macro:null};p.rows[3][0]={base:80,macro:0};
 const clock=newClock(),speed=13;const f=Array.from({length:4*speed},()=>advance(clock,p,[m],speed));
 const expected=t=>{const index=Math.floor(t/divisor);return index<4?index:1+(index-4)%3;};
 for(let tick=0;tick<3*speed;tick++){
  assert.equal(f[tick].voices[0].step,expected(tick));
  assert.equal(f[tick].voices[0].base,tick<speed?48:64);
  assert.equal(f[tick].row,Math.floor(tick/speed));
 }
 assert.equal(f[3*speed].voices[0].step,0);
 assert.equal(f[3*speed].voices[0].trigger,true);
 for(let tick=0;tick<speed;tick++)assert.equal(f[3*speed+tick].voices[0].step,expected(tick));
 const release=make();release.rate=1/divisor;m.releaseMacro=1;const a=newAudition();
 auditionPress(a,'z',0,48,0,[m,release]);for(let tick=0;tick<divisor*5;tick++)assert.equal(auditionSample(a,0,[m,release]).step,expected(tick));
 auditionRelease(a,'z',[m,release]);
 for(let tick=0;tick<divisor*4;tick++)assert.equal(auditionSample(a,0,[m,release]).step,Math.floor(tick/divisor));
 assert.equal(auditionSample(a,0,[m,release]),null);
 const project={...starterProject(false),timingHz:480,patterns:[p,p],macros:[m,release],songOrder:[0,1,0],framesPerRow:13,tempo:215};
 const linear=newClock();
 for(let order=0;order<3;order++)for(let row=0;row<4;row++){
  assert.deepEqual(clockAtSongRow(project,13,order,row),linear);
  const frame=advanceSong(linear,project);for(let j=1;j<frame.rowFrames;j++)advanceSong(linear,project);
 }
 const valid=projectFromJSON(project);assert.equal(valid.timingHz,480);assert.equal(valid.macros[0].rate,1/divisor);
 assert.match(cHeader(valid),/#define TRACKER_HZ 480/);assert.match(cHeader(valid),/rate_divisor/);
}
const old=starterProject(false);delete old.timingHz;old.macros.forEach(m=>delete m.rate);
const migrated=projectFromJSON(old);assert.equal(engineHz(migrated),60);assert(migrated.macros.every(m=>macroRate(m)===1));
for(const bad of [11,481,12.5,'60',null])assert.throws(()=>projectFromJSON({...old,timingHz:bad}));
for(const bad of [2,4,8,16,0,-1,.1,null,'0.5'])assert.throws(()=>projectFromJSON({...old,macros:old.macros.map(m=>({...m,rate:bad}))}));
for(const hz of [12,13,60,127,240,480]) {
 const p=projectFromJSON({...old,timingHz:hz});
 assert.equal(engineHz(p),hz);
 for(const sampleRate of [22050,44100,48000]){
  let sum=0;for(let i=0;i<hz*17;i++)sum+=sampleBoundary(i+1,sampleRate,hz)-sampleBoundary(i,sampleRate,hz);
  assert.equal(sum,sampleRate*17);
 }
 assert.equal(transportTimeline(p).ticks,transportTimeline(migrated).ticks);
}
// A 480 Hz stream at 44100 Hz uses exact cumulative sample boundaries,
// including alternating 91/92 sample engine steps and a rate-sized chunk.
class FakeContext{
 constructor(){this.sampleRate=44100;this.currentTime=0;this.sources=[];}
 createBuffer(n,length){return {length,copyToChannel(){}};}
 createBufferSource(){const s={connect(){},disconnect(){},start(t){this.time=t},stop(){}};this.sources.push(s);return s;}
}
for(const hz of [12,127,480]){
 const ctx=new FakeContext(),s=new BufferedStream(ctx,{},1,{timingHz:hz,lookahead:.25});
 let tick=0;
 s.pump(()=>({samples:[null],tick:tick++}),()=>{});
 assert.equal(s.chunkFrames,Math.max(1,Math.round(hz*.1)));
 const sum=ctx.sources.reduce((n,source)=>n+source.buffer.length,0);
 assert.equal(sum,sampleBoundary(s.frameCount,ctx.sampleRate,hz));
 for(let i=0;i<s.queue.length;i++){
  const f=s.queue[i];
  assert(Math.abs((f.end-f.start)*ctx.sampleRate-(sampleBoundary(i+1,ctx.sampleRate,hz)-sampleBoundary(i,ctx.sampleRate,hz)))<1e-7);
 }
 s.stop();
}
console.log('PASS adjustable engine clock: legacy 60 Hz, exact divider/retrigger/held release, seek parity, JSON, C export, fractional PCM boundaries at 12–480 Hz');
