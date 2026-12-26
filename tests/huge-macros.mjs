// Macros of up to 16384 steps, and up to 1024 of them.
import assert from 'node:assert/strict';
import {blankMacro,starterProject,projectFromJSON,newClock,advanceSong,cHeader,MAX_STEPS,MAX_MACROS,macroRows} from '../dist/engine.mjs';
import {compactProject,expandProject} from '../dist/project-file.mjs';
import {componentUsers,linkComponent} from '../dist/macro-components.mjs';
import {lengthenMacro,writeColumn,writeColumnMode,columnValue} from '../dist/macro-columns.mjs';
import {appendBank,bankPayload} from '../dist/macro-bank.mjs';
import {ensureMacroBudget,manualMacroLimits,growthValues} from '../dist/macro-budget.mjs';
import {rainfallColor} from '../dist/voice-visuals.mjs';

const project=starterProject(false),plain=JSON.stringify(compactProject(projectFromJSON(project)));
const long=blankMacro('Long',5000);long.volumes=long.volumes.map((_,i)=>i*7%256);long.loopstart=4000;
const other=blankMacro('Other',700);
project.macros=[blankMacro('Short',4),long,other];project.timingHz=1920;
linkComponent(project.macros,2,1,'volume');                                      // 700 steps of a list that has 5000
linkComponent(project.macros,0,2,'duty');
writeColumn([long],'phase',4999,17);writeColumnMode([long],'phase',[4999],false);writeColumn([long],'phase',4999,17);
assert.equal(long.phase.length,5000);assert.equal(columnValue(long,'phase',4999),17);
const opened=projectFromJSON(JSON.parse(JSON.stringify(project)));               // the plain form has no links
assert.equal(opened.macros[1].volumes[4999],4999*7%256);
// The saved form: short lists stay short, links stay links, and every list is as long as its longest macro needs.
const saved=JSON.parse(JSON.stringify(compactProject(projectFromJSON(project))));
const back=projectFromJSON(saved);
assert.deepEqual(componentUsers(back.macros,2,'volume'),[1,2]);assert.deepEqual(componentUsers(back.macros,0,'duty'),[0,2]);
for(const [i,m] of back.macros.entries()){assert.equal(m.loopend,project.macros[i].loopend);for(const list of [m.pitches,m.duties,m.volumes,m.relative])assert(list.length>=m.loopend&&list.length>=256);assert.equal(macroRows(m),Math.max(256,m.loopend));}
assert.equal(back.macros[1].volumes[4999],4999*7%256);assert.equal(back.macros[1].phase[4999],17);assert.equal(back.macros[1].duties.length,5000);
assert.deepEqual(compactProject(back),saved);
// It plays to its last step and loops from there.
back.patterns[0].rows[0][0]={base:100,macro:1};back.framesPerRow=9999;back.playMode='song';
const clock=newClock(4);let steps=[];for(let i=0;i<7000;i++)steps.push(advanceSong(clock,back).voices[0].step);
assert.deepEqual([steps[4999],steps[5000],steps[6500]],[4999,4000,4000+(6500-4000)%1000]);
// Growing keeps the last value and the links.
lengthenMacro(back.macros[2],6000);assert.equal(back.macros[1].volumes.length,6000);assert.equal(back.macros[1].volumes[5999],back.macros[1].volumes[4999]);
// The limits.
const with_=macros=>projectFromJSON({...starterProject(false),macros});
with_([blankMacro('Most',MAX_STEPS)]);assert.throws(()=>with_([blankMacro('Too long',MAX_STEPS+1)]));
assert.throws(()=>with_([{...blankMacro('Lists too short',300),duties:Array(256).fill(0)}]));assert.throws(()=>with_([{...blankMacro('Lists too short',300),pan:Array(256).fill(0)}]));
const many=with_(Array.from({length:MAX_MACROS},(_,i)=>blankMacro('M'+i)));many.patterns[0].rows[0][0]={base:9,macro:MAX_MACROS-1};
assert.equal(projectFromJSON(JSON.parse(JSON.stringify(compactProject(many)))).patterns[0].rows[0][0].macro,1023);
assert.throws(()=>with_(Array.from({length:MAX_MACROS+1},(_,i)=>blankMacro('M'+i))));assert.throws(()=>appendBank(many,bankPayload(starterProject(false))));
// The C header gives long lists a length of their own, and macro numbers above 255 two bytes.
const header=cHeader(back);assert(header.includes('tracker_component_volume_1[6000]')||header.includes('[6000]'));assert(!header.includes('uint8_t pitches[256]'));
assert(cHeader(many).includes('uint16_t tracker_sequence_0[]'));assert(cHeader(starterProject(false)).includes('uint8_t pitches[256]'));
// Nothing changes for other projects.
assert.equal(JSON.stringify(compactProject(projectFromJSON(expandProject(JSON.parse(plain))))),plain);
// Default manual editing retains the classic ceiling; imports remain editable at their existing size.
assert.equal(manualMacroLimits(starterProject(false),false).bank,256);
assert.equal(manualMacroLimits(back,false).steps(back.macros[1]),5000);
assert.equal(manualMacroLimits(back,true).steps(back.macros[1]),MAX_STEPS);
assert.equal(manualMacroLimits(many,false).bank,1024);
assert(growthValues(back.macros,back.macros[1],7000)>0);
const sharedHuge=blankMacro('Shared huge',MAX_STEPS);
assert.throws(()=>ensureMacroBudget(Array(1024).fill(sharedHuge)),/aggregate memory/);
// A malicious compact file must be rejected BEFORE allocating its enormous
// expanded pools; the on-disk lists are tiny.
const tooBig=compactProject(starterProject(false));
tooBig.macros=Array.from({length:1024},(_,i)=>({name:'M'+i,loopstart:0,loopend:16384,components:{pitch:i,duty:0,volume:0,noise:null}}));
tooBig.macroComponents.pitch=Array.from({length:1024},()=>({pitches:[0],relative:[1]}));
assert.throws(()=>expandProject(tooBig),/aggregate memory/);
const shorter=structuredClone(back);shorter.macros[1].loopend=16;shorter.macros[1].loopstart=0;shorter.macros[2].loopend=16;shorter.macros[2].loopstart=0;
assert(cHeader(shorter).includes('const uint8_t *pitches;')); // stored tails cannot overflow a fixed-size C array
assert.equal(new Set(Array.from({length:1024},(_,id)=>rainfallColor(0,128,'macro',id))).size,1024);
// Worker entrypoint gets the supplied silent fixture without losing the v3 flag.
const replies=[];globalThis.self={postMessage:(message,transfer)=>replies.push({message,transfer})};
await import('../dist/song-export-worker.mjs');
self.onmessage({data:{project:{...starterProject(false),macros:[blankMacro('Long silent fixture',5000)]}}});
assert.equal(replies[0].message.type,'done');assert.equal(new DataView(replies[0].message.bytes.buffer).getUint32(4,true),3);
assert.equal(replies[0].transfer[0],replies[0].message.bytes.buffer);
delete globalThis.self;
console.log('PASS: macros with up to 16384 steps, 1024 macros, shared lists of different lengths, files and C headers');
