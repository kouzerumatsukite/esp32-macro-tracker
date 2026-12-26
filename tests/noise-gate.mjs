import assert from 'node:assert/strict';
import {blankMacro,blankPattern,starterProject,resizeProjectVoices,projectFromJSON,newClock,advanceSong,newAudition,auditionPress,auditionSample,noiseFrequency,cHeader} from '../dist/engine.mjs';
import {PwmRenderer,lfsrStep,noiseSeed,BufferedStream} from '../dist/audio-buffer.mjs';
import {rainFrameEqual} from '../dist/rainfall-tiles.mjs';
assert.equal(noiseFrequency(0),0);assert.equal(noiseFrequency(1),16);assert.equal(noiseFrequency(255),32000);
assert(Math.abs(noiseFrequency(128)-Math.sqrt(16*32000))<1e-8);
for(let i=2;i<=255;i++)assert(noiseFrequency(i)>noiseFrequency(i-1));
// Verify maximal-length polynomial and nonzero state.
let q=noiseSeed(0), start=q, period=0;
do{q=lfsrStep(q);assert(q!==0);period++;assert(period<=32767);}while(q!==start);
assert.equal(period,32767);
// Register fixture: one held oscillator, not a composed musical passage.
const project=resizeProjectVoices(starterProject(false),1);
const m=blankMacro('Noise register fixture',2);
m.noiseFreq=Array(256).fill(0);m.noiseFreq[0]=255;m.duties[0]=255;m.duties[1]=128;
project.macros=[m];project.patterns=[blankPattern('Register fixture',1,1)];project.patterns[0].rows[0][0]={base:144,macro:0};project.songOrder=[0];
const imported=projectFromJSON(project);assert.deepEqual(imported,project);
for(const bad of [-1,256,1.5,'1']){const p=structuredClone(project);p.macros[0].noiseFreq[0]=bad;assert.throws(()=>projectFromJSON(p));}
const c=newClock(1);const f0=advanceSong(c,project),f1=advanceSong(c,project);
assert.equal(f0.voices[0].noiseFreq,255);assert.equal(f1.voices[0].noiseFreq,undefined);
assert(!rainFrameEqual(f0,{...f0,voices:[{...f0.voices[0],noiseFreq:1}]}));
const a=newAudition(1);auditionPress(a,'fixture',0,144,0,[m]);assert.equal(auditionSample(a,0,[m]).noiseFreq,255);
assert.match(cHeader(project),/tracker_noise_0/);assert.match(cHeader(project),/const uint8_t \*noise_freq/);
assert.doesNotMatch(cHeader(starterProject(false)),/const uint8_t \*noise_freq/);
for(const duty of [0,1,128,255]){
 const reg={pitch:144,duty,volume:255,noiseFreq:255};
 const total=4096,whole=new Float32Array(total),split=new Float32Array(total);
 const r=new PwmRenderer(48000,1);r.render([whole],0,total,[reg]);
 const t=new PwmRenderer(48000,1);t.render([split],0,997,[reg]);t.render([split],997,total-997,[reg]);
 assert.deepEqual(whole,split);assert.deepEqual(r.noiseStates,t.noiseStates);assert.deepEqual(r.noisePhases,t.noisePhases);
 const expectedHigh=Math.fround(.12*(1-duty/510)),expectedLow=Math.fround(-.12*duty/510);
 assert(whole.every(x=>x===expectedHigh||x===expectedLow));
 if(duty===0)assert(whole.every(x=>x===0));else assert(whole.includes(expectedHigh)&&whole.includes(expectedLow));
}
const r=new PwmRenderer(48000,1),on={pitch:144,duty:255,volume:255,noiseFreq:255};
const b=new Float32Array(600);r.render([b],0,200,[on]); const state=r.noiseStates[0],phase=r.noisePhases[0];
r.render([b],200,200,[{...on,noiseFreq:0}]);assert.equal(r.noiseStates[0],state);assert.equal(r.noisePhases[0],phase);assert(b.slice(200,400).every(x=>x===0));
r.render([b],400,200,[on]);assert.notEqual(r.noiseStates[0],state);
// Two equal pitches use separate initialized LFSRs; silent duty continues clock.
const two=new PwmRenderer(48000,2);two.render([new Float32Array(200),new Float32Array(200)],0,200,[on,on]);assert.notEqual(two.noiseStates[0],two.noiseStates[1]);
console.log('PASS: 32,767-period LFSR, independent logarithmic clock, gate, silence, chunk continuity, import/export, audition and rainfall identity.');
