import assert from 'node:assert/strict';
import {examples,uploadedExamples} from '../dist/examples.mjs';
import {advanceSong,newClock,transportTimeline,projectFromJSON} from '../dist/engine.mjs';
import {friendsSuite,SUITE_SOURCES,SUITE_BREAK_TICKS,SUITE_TITLE} from '../dist/friends-suite.mjs';
const suite=friendsSuite(examples),clock=newClock(4);
assert.equal(suite.name,SUITE_TITLE);
assert.equal(suite.timingHz,60);assert.equal(suite.framesPerRow,1);
assert.equal(suite.songLoop,false);
assert.deepEqual(projectFromJSON(JSON.parse(JSON.stringify(suite))),suite);
assert.deepEqual(await uploadedExamples.find(e=>e.id==='beyond-the-star-halo-suite').load(),suite);
let macroBase=1,total=0,framesCompared=0;
for(const entry of SUITE_SOURCES){
  const src=projectFromJSON(examples.find(e=>e.id===entry.id).create());
  const timeline=transportTimeline(src),sourceClock=newClock(4);
  const duration=timeline.ticks;
  for(let i=0;i<src.macros.length;i++){
    const a=src.macros[i],b=suite.macros[macroBase+i];
    for(const field of ['pitches','duties','volumes','relative','loopstart','loopend','rate'])assert.deepEqual(b[field],a[field]);
    assert.equal(b.releaseMacro,a.releaseMacro===null?null:macroBase+a.releaseMacro);
  }
  for(let t=0;t<duration;t++){
    const a=advanceSong(sourceClock,src),b=advanceSong(clock,suite);
    for(let v=0;v<4;v++){
      if(!a.voices[v])assert.ok(!b.voices[v]||b.voices[v].duty===0||b.voices[v].volume===0);
      else{
        const A=a.voices[v],B=b.voices[v];
        assert.ok(B,entry.id+' missing voice '+v+' at '+t);
        assert.deepEqual({...B,macro:B.macro-macroBase},A,entry.id+' tick '+t+' voice '+v);
      }
    }
    framesCompared++;
  }
  for(let n=0;n<SUITE_BREAK_TICKS;n++){
    const gap=advanceSong(clock,suite);
    assert(gap.voices.every(v=>v.duty===0));
  }
  total+=duration+SUITE_BREAK_TICKS;
  macroBase+=src.macros.length;
  console.log(entry.label,duration/60+'s, original frames preserved');
}
assert.equal(transportTimeline(suite).ticks,total);
assert(advanceSong(clock,suite).voices.every(v=>v.duty===0));
console.log('PASS: '+framesCompared+' source ticks, '+(framesCompared*4)+' voice frames; '+suite.patterns.length+' patterns, '+suite.macros.length+' macros, '+(total/60).toFixed(2)+' seconds including silence');
