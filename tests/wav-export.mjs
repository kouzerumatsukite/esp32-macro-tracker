import assert from 'node:assert/strict';
import {renderWave,waveHeader,WAV_RATE} from '../dist/wav-export.mjs';
import {blankMacro,blankPattern,starterProject,resizeProjectVoices,projectFromJSON,newClock,advanceSong,transportTimeline,engineHz} from '../dist/engine.mjs';
import {PwmRenderer,sampleBoundary} from '../dist/audio-buffer.mjs';
import {mixGain,panned} from '../dist/mixer.mjs';
import {panGains} from '../dist/macro-columns.mjs';
import {compactProject} from '../dist/project-file.mjs';
const p=resizeProjectVoices(starterProject(false),2);
const a=blankMacro('test tone',8),b=blankMacro('test noise',8);
a.pitches.fill(0);a.duties.fill(128);a.volumes.fill(200);a.rate=.5;
b.pitches.fill(0);b.duties.fill(175);b.volumes.fill(180);b.noiseFreq=Array(256).fill(90);b.rate=.25;
p.macros=[a,b];p.patterns=[blankPattern('A',4,2),blankPattern('B',3,2)];
p.patterns[0].rows[0]=[{base:144,macro:0,volume:15},{base:96,macro:1,volume:9}];
p.patterns[1].rows[1][0]={base:152,macro:null};p.patterns[1].frames=[3,null,7];
Object.assign(p,{songOrder:[0,1,0],songLoop:true,playMode:'pattern',groove:[2,5,3],framesPerRow:2,tempo:137,timingHz:120.123,mixer:[{pan:-127,volume:77},{pan:127,volume:60}]});
const input=compactProject(projectFromJSON(p)),before=JSON.stringify(input);
const once={...projectFromJSON(input),songLoop:false,playMode:'song'};
const {ticks}=transportTimeline(once),hz=engineHz(once),frames=sampleBoundary(ticks,WAV_RATE,hz);
// A separate reference plays the entire arrangement once into continuous arrays.
const renderer=new PwmRenderer(WAV_RATE,2),clock=newClock(2),voice=[new Float32Array(frames),new Float32Array(frames)];
const reference=[new Float64Array(frames),new Float64Array(frames)];
for(let tick=0;tick<ticks;tick++){
 const at=sampleBoundary(tick,WAV_RATE,hz),end=sampleBoundary(tick+1,WAV_RATE,hz);
 const v=panned(advanceSong(clock,once).voices,once);
 renderer.render(voice,at,end-at,v);
 for(let i=0;i<2;i++){
  const gains=panGains(v[i]?.pan).map(g=>g*mixGain(once,i));
  for(let j=at;j<end;j++)for(let s=0;s<2;s++)reference[s][j]+=voice[i][j]*gains[s];
 }
}
const read=async result=>new DataView(await result.blob.arrayBuffer());
const id=(v,offset)=>String.fromCharCode(...new Uint8Array(v.buffer,offset,4));
const events=[];
for(const format of ['pcm16','float32']){
 const result=renderWave(input,{format,progress:e=>events.push(e.percent)});
 const data=await read(result),floating=format==='float32',header=floating?56:44,align=floating?8:4;
 assert.equal(result.frames,frames);assert.equal(result.ticks,ticks);assert.equal(result.rate,48000);
 assert.equal(data.byteLength,frames*align+header);assert.equal(id(data,0),'RIFF');assert.equal(id(data,8),'WAVE');
 assert.equal(data.getUint32(4,true),data.byteLength-8);assert.equal(data.getUint16(20,true),floating?3:1);
 assert.equal(data.getUint16(22,true),2);assert.equal(data.getUint32(24,true),WAV_RATE);
 assert.equal(data.getUint16(32,true),align);assert.equal(data.getUint16(34,true),floating?32:16);
 if(floating){assert.equal(id(data,36),'fact');assert.equal(data.getUint32(44,true),frames);}
 assert.equal(id(data,header-8),'data');assert.equal(data.getUint32(header-4,true),frames*align);
 for(let i=0;i<frames;i++)for(let s=0;s<2;s++){
  const at=header+i*align+s*(align/2),expected=reference[s][i];
  if(floating)assert.equal(data.getFloat32(at,true),Math.fround(expected));
  else assert.equal(data.getInt16(at,true),Math.max(-32768,Math.min(32767,Math.round(expected*32768))));
 }
}
assert.equal(events[0],0);assert.equal(events.at(-1),100);
assert(reference[0].some(v=>v!==0)&&reference[1].some(v=>v!==0));
assert.notDeepEqual(reference[0],reference[1]);assert.equal(JSON.stringify(input),before);
assert.throws(()=>renderWave(input,{maxBytes:100}),/export limit/);
assert.throws(()=>waveHeader(0x100000000),/RIFF capacity/);
assert.throws(()=>waveHeader(1,'mp3'),/Unknown WAV format/);
console.log('PASS: offline WAV 48 kHz stereo PCM16 and IEEE float32, exact fractional timing, complete song once, per-voice mixer/phase/noise, RIFF bounds, unchanged project');
