import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {newClock, copyClock, advance, advanceSong, blankMacro, blankPattern, starterProject, projectFromJSON, cHeader, effectiveVolume, clockAtRow} from '../dist/engine.mjs';
import {PwmRenderer} from '../dist/audio-buffer.mjs';
import {examples} from '../dist/examples.mjs';
const m=blankMacro('volume test',4);m.duties.fill(128);m.volumes.splice(0,4,255,128,0,64);
const p=blankPattern('inline',4);p.rows[0][0]={base:96,macro:0,volume:8};p.rows[1][0]={base:null,macro:null,volume:0};p.rows[2][0]={base:null,macro:null,volume:15};p.rows[3][0]={base:100,macro:0};
p.rows[0][1]={base:null,macro:null,volume:4};p.rows[1][1]={base:96,macro:0};
const c=newClock();const frames=Array.from({length:4},()=>advance(c,p,[m],1));
assert.equal(frames[0].voices[0].volume,136);
assert.equal(frames[1].voices[0].volume,0);assert.equal(frames[1].voices[0].step,1);assert.equal(frames[1].voices[0].base,96);
assert.equal(frames[2].voices[0].volume,0);assert.equal(frames[2].voices[0].step,2);
assert.equal(frames[3].voices[0].volume,255);assert.equal(frames[3].voices[0].step,0);
assert.equal(frames[1].voices[1].volume,68);
assert.equal(frames[1].voices[0].duty,128);assert.equal(frames[1].voices[0].trigger,false);
assert.equal(effectiveVolume(128,8),68);assert.equal(effectiveVolume(255,15),255);
assert.deepEqual(copyClock(c).volumes,c.volumes);assert.notEqual(copyClock(c).volumes,c.volumes);
const old=starterProject();delete old.tempo;old.macros.forEach(m=>delete m.volumes);
assert.equal(projectFromJSON(old).tempo,150);assert(projectFromJSON(old).macros.every(m=>m.volumes.every(v=>v===255)));
const project={...starterProject(),patterns:[p],songOrder:[0],macros:[m]};
assert.equal(projectFromJSON(project).patterns[0].rows[1][0].volume,0);
assert.throws(()=>projectFromJSON({...project,patterns:[{...p,rows:[[null,null,null,{base:null,macro:null,volume:16}],...p.rows.slice(1)]}]}));
assert.match(cHeader(project),/tracker_volume_0\[\]/);assert.match(cHeader(project),/uint8_t volumes\[256\]/);
const full=new Float32Array(200), half=new Float32Array(200), silent=new Float32Array(200);
new PwmRenderer(48000,1).render([full],0,200,[{pitch:96,duty:128,volume:255}]);
new PwmRenderer(48000,1).render([half],0,200,[{pitch:96,duty:128,volume:128}]);
new PwmRenderer(48000,1).render([silent],0,200,[{pitch:96,duty:128,volume:0}]);
assert(full.some(x=>x!==0));assert(silent.every(x=>x===0));assert(full.every((x,i)=>Math.abs(x*128/255-half[i])<1e-8));
const plain=examples.find(x=>x.id==='plainland').create();
const raw=JSON.parse(readFileSync(new URL('../sources/Plainland_psg3.json',import.meta.url),'utf8'));
assert.equal(plain.artist,'Kouzerumatsukite');assert.equal(plain.tempo,215);assert.equal(plain.patterns.length,5);assert(plain.patterns.every(p=>p.rows.length===128));
let events=0,volumeEvents=0;
const sourceTracks=raw.songs[0].tracks.filter(t=>t.patterns.length);
for(let f=0;f<5;f++)for(let v=0;v<4;v++){
 const original=sourceTracks[v].patterns.find(p=>p.index===sourceTracks[v].frame_list[f]);
 for(const r of original.notes) {
   const cell=plain.patterns[f].rows[r.row][v];
   if(r.note.kind==='note') {assert(cell);assert.equal(cell.base,r.note.value*4);events++;}
   if(r.note.kind==='halt') {assert(cell);assert.equal(plain.macros[cell.macro].duties[0],0);events++;}
   if(r.note.effects?.length) assert(cell);
   if(r.note.volume!=null) {assert.equal(cell.volume,r.note.volume);volumeEvents++;}
 }
}
assert.equal(events,682);assert.equal(volumeEvents,12);assert.equal(plain.macros.length,21);
const pc=newClock(), heard=new Set(), positions=new Set();let tick=0;
const length=Math.ceil(640*900/215);
for(;tick<length;tick++){const f=advanceSong(pc,plain);positions.add(f.patternIndex+':'+f.row);f.voices.forEach((v,i)=>{if(v?.duty && v?.volume)heard.add(i);});}
assert.equal(positions.size,640);assert.equal(heard.size,4);
const next=advanceSong(pc,plain);assert.equal(next.patternIndex,0);assert.equal(next.row,0);
const at=clockAtRow(plain.patterns[0],plain.macros,6,100,215);assert.equal(at.tick,Math.ceil(100*900/215));
assert.deepEqual(projectFromJSON(plain),{...plain,noiseTop:32000});
console.log('PASS: 682 notes/halts and 9 effect-only rows, 12 inline volumes, all 640 rows, exact tempo average, mute and volume multiplication; 21 reusable macros');
