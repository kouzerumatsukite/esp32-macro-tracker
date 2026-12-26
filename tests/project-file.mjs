import assert from 'node:assert/strict';
import {starterProject,blankMacro,projectFromJSON,resizeProjectVoices,continuingRelease} from '../dist/engine.mjs';
import {compactProject,expandProject,tidyJSON} from '../dist/project-file.mjs';
import {packProject,linkComponent,componentUsers} from '../dist/macro-components.mjs';
import {setSlotLane,setSlotGroove} from '../dist/song-slots.mjs';
import {builtInSongs} from '../esp8266/tools/songs-to-c.mjs';
const same=(project,label)=>{
  const text=tidyJSON(compactProject(project)),back=projectFromJSON(JSON.parse(text));
  assert.deepEqual(back,project,label);
  assert.equal(JSON.stringify(packProject(back)),JSON.stringify(packProject(project)),label+': also the links between macros');
  assert.deepEqual(JSON.parse(text),JSON.parse(JSON.stringify(compactProject(project))),label+': tidy text is the same JSON');
  return text.length;
};
let before=0,after=0;
for(const song of await builtInSongs()){
  const p=projectFromJSON(JSON.parse(JSON.stringify(song)));
  after+=same(p,p.name);before+=JSON.stringify(packProject(p),null,2).length;
}
assert(after<before/8,'much smaller: '+after+' of '+before);
// Everything a project can hold: every column, links, slots, all kinds of cells.
const p=resizeProjectVoices(starterProject(false),16);
let seed=3;const random=n=>(seed=(seed*1103515245+12345)%2147483648)%n,list=(n=256,min=0)=>Array.from({length:256},()=>min+random(n)),flags=()=>Array.from({length:256},()=>random(2)===1);
p.macros=Array.from({length:8},(_,i)=>({...blankMacro('M'+i,1+random(256)),pitches:list(),duties:list(),volumes:list(),relative:flags(),dutyRelative:flags(),noise:list(),noiseOn:flags(),noiseRelative:flags(),pan:list(),phase:list(),phaseRelative:flags(),fine:list(),fineRelative:flags(),resetPhase:true}));
p.macros.push(continuingRelease('R'),{...blankMacro('Old',3),noiseFreq:list()});
for(const kind of ['pitch','noise','fine','duty'])linkComponent(p.macros,1,0,kind);
const rows=p.patterns[0].rows;rows[0]=Array.from({length:16},(_,v)=>[null,{base:0,macro:null},{base:255,macro:9},{base:null,macro:null,volume:0},{base:7,macro:null,volume:15},{base:9,macro:0,volume:3}][v%6]);
setSlotLane(p,0,3,null);setSlotGroove(p,0,[3,4]);p.songOrderColors=['#123456'];
const full=projectFromJSON(p);same(full,'everything');assert.deepEqual(componentUsers(projectFromJSON(compactProject(full)).macros,0,'noise'),[0,1]);
// Older files still open, and broken ones are refused.
assert.deepEqual(projectFromJSON(packProject(full)),full);assert.equal(expandProject(full),full);
const broken=change=>{const raw=JSON.parse(JSON.stringify(compactProject(full)));change(raw);return raw;};
for(const change of [r=>{r.patterns[0].rows=0;},r=>{r.patterns[0].rows=1e9;},r=>{r.voiceCount=1e9;},r=>{r.patterns[0].cells[0][0]=9999;},r=>{r.patterns[0].cells[0][1]=16;},r=>{r.patterns[0].cells.push([1]);},r=>{r.patterns[0].cells[0]=5;},
  r=>{r.macroComponents.duty[0]=[];},r=>{r.macroComponents.duty[0]=[256];},r=>{r.macroComponents.pitch[0].relative=[2];},r=>{delete r.macroComponents;},r=>{r.patterns=null;}])assert.throws(()=>projectFromJSON(broken(change)),change.toString());
console.log('PASS: project files keep everything, open older files, refuse broken ones; examples '+(before/1e6).toFixed(1)+' MB -> '+(after/1e6).toFixed(2)+' MB');
