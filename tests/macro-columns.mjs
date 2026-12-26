import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {noiseFrequency,starterProject,blankMacro,blankPattern,projectFromJSON,projectGroove,continuingRelease,newClock,advanceSong,clockAtSongRow,cHeader,auditionPress,auditionRelease,auditionSample} from '../dist/engine.mjs';
import {withOldNoise,columnValue,noiseSwitch,writeNoiseSwitch,stepSound,panGains,parseColumn,showColumn,writeColumn,writeColumnMode,usesFullColumns} from '../dist/macro-columns.mjs';
import {BufferedStream,PwmRenderer,panVoices} from '../dist/audio-buffer.mjs';
import {packProject,linkComponent,componentUsers,makeComponentUnique} from '../dist/macro-components.mjs';
const held=(name,duty,volume,extra={})=>{const m=blankMacro(name,4);m.duties.fill(duty);m.volumes=Array.from({length:256},(_,i)=>volume-i*10&255);m.loopstart=3;return Object.assign(m,extra);};
const make=()=>{
  const p=starterProject(false);p.songLoop=false;p.playMode='song';p.framesPerRow=6;p.groove=[6];
  p.macros=[held('A',100,200),held('B',60,90,{noiseFreq:Array(256).fill(40),pan:Array(256).fill(20)}),continuingRelease('R')];
  const q=blankPattern('P',12);q.loop=true;q.loopend=12;
  q.rows[0][0]={base:100,macro:0};q.rows[2][0]={base:100,macro:2,volume:8};q.rows[4][0]={base:110,macro:1};q.rows[5][0]={base:110,macro:2};
  q.rows[1][1]={base:90,macro:2};
  p.patterns=[q];p.songOrder=[0];return projectFromJSON(p);
};
const play=p=>{const c=newClock(),out=[];for(;;){const f=advanceSong(c,p);if(f.row===null)return out;out.push(f);}};
const p=make(),frames=play(p),at=row=>frames.find(f=>f.row===row);
// A continuing release starts with exactly the sound before it, then fades to nothing.
const before=frames.filter(f=>f.row===1).at(-1).voices[0];
assert.deepEqual([at(2).voices[0].duty,at(2).voices[0].macroVolume,at(2).voices[0].noiseFreq],[before.duty,before.macroVolume,undefined]);
assert.equal(before.macroVolume,170);assert.equal(at(2).voices[0].inlineVolume,8,'the pattern volume still applies on top');
assert.equal(frames.filter(f=>f.row===3).at(-1).voices[0].volume,Math.round(170*8/15*8/255)||0,'step 11 of the fade');
const noisy=frames.filter(f=>f.row===4).at(-1).voices[0];
assert.deepEqual([at(5).voices[0].duty,at(5).voices[0].macroVolume,at(5).voices[0].noiseFreq,at(5).voices[0].pan],[60,noisy.macroVolume,40,20]);
assert.equal(frames.filter(f=>f.row===8).at(-1).voices[0].volume,0);
assert.equal(at(1).voices[1].macroVolume,255,'a voice that never played counts as full volume');
// Seeking lands on the same sound.
for(let row=0;row<12;row++)assert.deepEqual(advanceSong(clockAtSongRow(p,projectGroove(p),0,row),p),at(row),'row '+row);
// Live: the release goes on from the held note.
const state=[null];p.macros[0].releaseMacro=2;auditionPress(state,'k',0,100,0,p.macros);
let last;for(let i=0;i<3;i++)last=auditionSample(state,0,p.macros);
auditionRelease(state,'k',p.macros);const first=auditionSample(state,0,p.macros);
assert.deepEqual([first.duty,first.volume],[last.duty,last.volume]);p.macros[0].releaseMacro=null;
// Offsets clamp; no noise stays no noise.
const m=blankMacro('X',1),users=[m];
writeColumnMode(users,'duty',[0],true);writeColumn(users,'duty',0,parseColumn(m,'duty',0,-100));assert.equal(showColumn(m,'duty',0),'-100');
assert.equal(parseColumn(m,'duty',0,200),null);assert.equal(parseColumn(m,'volume',0,-1),null);
writeColumnMode(users,'pan',[0,1],true);assert.equal(showColumn(m,'pan',0),'+0');writeColumnMode(users,'pan',[0],false);assert.equal(showColumn(m,'pan',0),'+0');assert.equal(parseColumn(m,'pan',0,-128),null);assert.equal(parseColumn(m,'pan',0,-127),129);
// Noise: 0 is the lowest value and a switch of its own turns it on. Old macros are read as before and change when edited.
const old=blankMacro('Old',4);old.noiseFreq=[0,1,40,255,...Array(252).fill(0)];const twin=old,loaded=()=>projectFromJSON({...make(),macros:[old,...make().macros.slice(1)]}).macros[0];
assert.deepEqual(Object.keys(loaded()).filter(k=>k.startsWith('noise')),['noiseFreq'],'an old macro is saved as it was');
assert.deepEqual([0,1,2,3].map(i=>[noiseSwitch(old,i),columnValue(old,'noise',i)]),[[false,0],[true,0],[true,39],[true,254]]);
const soundsLike=m=>[0,1,2,3].map(i=>stepSound({},m,i).noise),was=soundsLike(old),before8=structuredClone(old);
writeNoiseSwitch([before8],[],true);assert.equal('noiseFreq' in before8,false);assert.deepEqual(soundsLike(before8),was,'the new form sounds the same');
writeNoiseSwitch([before8],[2],false);assert.equal(columnValue(before8,'noise',2),39,'a switched-off step remembers its value');assert.equal(soundsLike(before8)[2],0);
writeColumn([before8],'noise',0,255);writeNoiseSwitch([before8],[0],true);assert.equal(soundsLike(before8)[0],256);
const again=projectFromJSON({...make(),macros:[before8,...make().macros.slice(1)]}).macros[0];assert.deepEqual([again.noise,again.noiseOn],[before8.noise,before8.noiseOn]);
const pair=[structuredClone(twin),structuredClone(twin)];pair[1].noiseFreq=pair[0].noiseFreq;const shared=pair.concat(make().macros);
writeColumn(componentUsers(shared,0,'noise').map(i=>shared[i]),'noise',1,77);assert.equal(columnValue(shared[1],'noise',1),77);assert.equal(shared[0].noiseOn,shared[1].noiseOn);
const packed=projectFromJSON(JSON.parse(JSON.stringify(packProject({...make(),macros:shared}))));
assert.deepEqual(componentUsers(packed.macros,0,'noise'),[0,1]);assert.deepEqual(packed.macros[1].noiseOn,shared[1].noiseOn);
const legacy=JSON.parse(JSON.stringify(withOldNoise({...make(),macros:[before8,...make().macros.slice(1)]})));
assert.deepEqual(legacy.macros[0].noiseFreq.slice(0,4),[255,1,0,255]);assert.equal('noiseTop' in legacy,false);assert.equal(before8.noise[0],255,'the export leaves the project alone');
// Projects from when 254 was 16 kHz are moved into the wider range once, REL steps as well, and the legacy export goes back.
{
  const wide={...blankMacro('Wide',4),noise:Array.from({length:256},(_,i)=>i%232),noiseOn:Array(256).fill(true)},p={...make(),macros:[wide,...make().macros.slice(1)]};
  const back=JSON.parse(JSON.stringify(withOldNoise(p))),in16=n=>16*1000**(n/254);
  back.macros[0].noise.forEach((n,i)=>assert(Math.abs(Math.log(in16(n)/noiseFrequency(wide.noise[i]+1)))<.0145));
  const loaded=projectFromJSON(back);assert.deepEqual(loaded.macros[0].noise,wide.noise);assert.deepEqual(projectFromJSON(JSON.parse(JSON.stringify(loaded))),loaded,'only once');
  const rel=projectFromJSON({...make(),noiseTop:undefined,macros:[{...wide,noise:Array(256).fill(256-22),noiseRelative:Array(256).fill(true)},...make().macros.slice(1)]});
  assert.equal(rel.macros[0].noise[0],256-20);assert.throws(()=>projectFromJSON({...make(),noiseTop:48000}),/noise range/);
}
// Phase: ABS sets, REL turns, only when a step starts.
const w=make();w.macros[0].rate=1/2;w.macros[0].phase=[64,10,0,3,...Array(252).fill(0)];w.macros[0].phaseRelative=[false,...Array(255).fill(true)];
assert.deepEqual(play(projectFromJSON(w)).slice(0,10).map(f=>[f.voices[0].phaseSet,f.voices[0].phaseAdd]),[[64,,],[,,],[,10],[,,],[,,],[,,],[,3],[,,],[,3],[,,]].map(([a,b])=>[a,b]));
const r=new PwmRenderer(48000,1),buf=[new Float32Array(10)];r.render(buf,0,1,[{pitch:0,duty:100,volume:255,phaseSet:64}]);assert(Math.abs(r.phases[0]-.25)<.01);
r.render(buf,0,1,[{pitch:0,duty:100,volume:255,phaseAdd:200}]);assert(Math.abs(r.phases[0]-(.25+200/256-1))<.01);
// Fine: signed in both modes, 256 to a pitch step, with no gap or overlap between pitches.
writeColumn(users,'fine',0,parseColumn(m,'fine',0,-128));assert.equal(showColumn(m,'fine',0),'-128');assert.equal(parseColumn(m,'fine',0,128),null);
writeColumnMode(users,'fine',[0],true);assert.equal(showColumn(m,'fine',0),'-128');
const heard=(pitch,fine)=>{const one=new PwmRenderer(48000,1);one.render([new Float32Array(1)],0,1,[{pitch,duty:100,volume:255,fine}]);return one.phases[0]*48000;};
for(const pitch of [-128,-1,0,48,144,240,381]){
  const step=heard(pitch+1)/heard(pitch),cents=f=>1200*Math.log2(f/heard(pitch));
  assert(Math.abs(heard(pitch,64)/heard(pitch)-(1+(step-1)/4))<1e-9);
  for(const fine of [-128,-50,1,127])assert(Math.abs(cents(heard(pitch,fine))-fine*25/256)<.05,pitch+' '+fine);
  const last=heard(pitch,127),next=heard(pitch+1,-128);assert(next>last&&Math.abs(1200*Math.log2(next/last)-25/256)<.01,'the next pitch goes on where this one ends');
}
const f=make();f.macros[0].fine=Array(256).fill(100);f.macros[1].fine=Array(256).fill(60);f.macros[1].fineRelative=Array(256).fill(true);f.patterns[0].rows[4][0].macro=1;
const fines=play(projectFromJSON(f));assert.deepEqual([0,2,5].map(row=>fines.find(x=>x.row===row).voices[0].fine),[100,100,127],'kept by a release, added and clamped by REL');
// Pan: full in the center, one side off at the ends.
assert.deepEqual([-127,0,127].map(v=>panGains(v)),[[1,0],[1,1],[0,1]]);
const lr=[Float32Array.of(1,1),Float32Array.of(1,1),new Float32Array(2),new Float32Array(2)];panVoices(lr,0,2,[{pan:-127},{pan:127}]);
assert.deepEqual(lr.map(c=>c[0]),[1,0,0,1]);
for(let v=0;v<128;v++)assert.deepEqual(panGains(v),panGains(-v).reverse());
for(const [byte,want] of [[128,-127],[200,-56],[56,56]]){const q=make();q.macros[0].pan=Array(256).fill(byte);assert.equal(play(projectFromJSON(q))[0].voices[0].pan,want);}
// The stream makes stereo buffers only for chunks that have a panned voice.
const made=[];const ctx={sampleRate:48000,currentTime:0,createBuffer:(n,l)=>({n,copyToChannel(){}}),createBufferSource:()=>({connect(d){made.push([this.buffer.n,d]);},start(){},stop(){},disconnect(){}})};
const stream=new BufferedStream(ctx,'mono',2,{stereo:'stereo',lookahead:.3,chunkFrames:6});let n=0;
stream.pump(()=>n<18?{samples:[{pitch:9,duty:9,volume:9,...(n++>=6&&n<=12?{pan:30}:{})},null]}:null,()=>{});
assert.deepEqual(made,[[2,'mono'],[4,'stereo'],[2,'mono']]);
// Saved only when used, also with shared components.
const plain=projectFromJSON(starterProject());assert(!plain.macros.some(usesFullColumns));assert(!/"(pan|phase|\w+Relative)"/.test(JSON.stringify(plain)));
assert.doesNotMatch(cHeader(plain),/modes/);
const none=make();none.macros[0].pan=Array(256).fill(0);none.macros[0].dutyRelative=Array(256).fill(false);none.macros[0].phase=Array(256).fill(0);none.macros[0].phaseRelative=Array(256).fill(true);
assert.equal(usesFullColumns(projectFromJSON(none).macros[0]),false);
const link=make();linkComponent(link.macros,0,2,'volume');linkComponent(link.macros,0,2,'pan');linkComponent(link.macros,1,0,'duty');
const back=projectFromJSON(JSON.parse(JSON.stringify(packProject(link))));
assert.deepEqual(play(back),play(link));
for(const kind of ['volume','pan','duty','noise'])assert.deepEqual(componentUsers(back.macros,0,kind),componentUsers(link.macros,0,kind),kind);
assert.equal(back.macros[0].volumeRelative,back.macros[2].volumeRelative);
makeComponentUnique(back.macros,0,'volume');assert.notEqual(back.macros[0].volumeRelative,back.macros[2].volumeRelative);
linkComponent(back.macros,0,1,'volume');assert.equal('volumeRelative' in back.macros[0],false);
for(const bad of [{pan:[1]},{pan:Array(256).fill(256)},{volumeRelative:Array(256).fill(1)},{phase:'x'}])assert.throws(()=>projectFromJSON({...make(),macros:[{...make().macros[0],...bad}]}));
// The C header compiles and has the same data.
const dir=mkdtempSync(tmpdir()+'/columns-');let gcc=true;try{execFileSync('gcc',['--version'],{stdio:'ignore'});}catch{gcc=false;}
if(gcc)for(const shared of [false,true]){
  const h=projectFromJSON(w);h.macros[0].resetPhase=true;
  writeFileSync(dir+'/t.h',cHeader(h,{shared}));
  writeFileSync(dir+'/t.c','#include "t.h"\n#include <stdio.h>\nint main(void){const TrackerMacro*m=tracker_macros;printf("%d %d %d %d %d %d %d | %d %d %d",m[0].phase[0],m[0].modes[0],m[0].pan==0,m[1].pan[0],m[2].modes[0],m[2].volumes[1],m[0].reset_phase,m[0].duties[2],m[1].volumes[1],m[1].noise_freq[1]);}');
  execFileSync('gcc',['-Wall','-Werror','-Wno-unused',dir+'/t.c','-o',dir+'/t']);
  assert.equal(execFileSync(dir+'/t').toString(),'64 16 1 20 111 186 1 | 100 80 39');
}
console.log('PASS: ABS/REL for duty, volume, noise and pan, phase steps, continuing release, stereo, links, C header'+(gcc?' compiled':''));
