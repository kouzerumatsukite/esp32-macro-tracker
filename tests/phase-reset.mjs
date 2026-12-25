import assert from 'node:assert/strict';
import {starterProject,blankPattern,projectFromJSON,newClock,advanceSong,cHeader,auditionPress,auditionRelease,auditionSample} from '../dist/engine.mjs';
import {PwmRenderer} from '../dist/audio-buffer.mjs';
import {packProject} from '../dist/macro-components.mjs';
const make=reset=>{
  const p=starterProject(false);p.songLoop=false;p.playMode='song';
  Object.assign(p.macros[0],{pitches:Array(256).fill(0),relative:Array(256).fill(true),duties:Array(256).fill(128),volumes:Array(256).fill(255),loopstart:0,loopend:1});
  if(reset)p.macros[0].resetPhase=true;
  const q=blankPattern('P',8);q.loop=true;q.loopend=8;
  q.rows[0][0]={base:101,macro:0};                 // Voice 1 has been running for a while when both play the same note
  q.rows[3][0]={base:150,macro:0};q.rows[3][1]={base:150,macro:0};
  p.patterns=[q];p.songOrder=[0];return p;
};
const render=p=>{
  const c=newClock(),r=new PwmRenderer(48000,4),out=[];
  for(;;){const f=advanceSong(c,p);if(f.row===null)break;const ch=[0,1,2,3].map(()=>new Float32Array(800));r.render(ch,0,800,f.voices);out.push({f,ch});}
  return out;
};
// Off by default, and then nothing is stored, sent or exported.
const plain=projectFromJSON(make(false));
assert.equal('resetPhase' in plain.macros[0],false);
assert.equal('resetPhase' in projectFromJSON({...make(false),macros:make(false).macros.map(m=>({...m,resetPhase:false}))}).macros[0],false);
assert(render(plain).every(({f})=>f.voices.every(v=>!v||!('phaseSet' in v))));
assert.doesNotMatch(cHeader(plain),/reset_phase/);
assert.throws(()=>projectFromJSON({...make(false),macros:[{...make(false).macros[0],resetPhase:1}]}));
// Same note on the same row: the two voices only match with the reset.
const p=projectFromJSON(make(true));assert.equal(p.macros[0].resetPhase,true);
assert.equal(projectFromJSON(JSON.parse(JSON.stringify(packProject?.(p)??p))).macros[0].resetPhase,true);
const equal=list=>list.filter(({f})=>f.row>=3).every(({ch})=>ch[0].every((x,i)=>x===ch[1][i]));
assert.equal(equal(render(p)),true);assert.equal(equal(render(plain)),false);
// Only the trigger's first tick carries the mark.
assert.equal(render(p).filter(({f})=>f.voices[0]?.phaseSet===0).length,2);
assert.match(cHeader(p),/uint8_t reset_phase;/);assert.match(cHeader(p,{shared:true}),/uint8_t reset_phase;/);
// Live notes: once when pressed; the release macro follows its own setting.
const state=[null];auditionPress(state,'a',0,100,0,p.macros);
p.macros[0].releaseMacro=1;state[0].release=1;
assert.equal(auditionSample(state,0,p.macros).phaseSet,0);assert.equal(auditionSample(state,0,p.macros).phaseSet,undefined);
auditionRelease(state,'a',p.macros);assert.equal(auditionSample(state,0,p.macros).phaseSet,undefined);
console.log('PASS: phase reset is off by default and stored only when used; triggered voices start in phase');
