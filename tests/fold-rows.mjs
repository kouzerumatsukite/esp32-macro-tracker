// Folding empty rows into row lengths must not change a single tick.
import assert from 'node:assert/strict';
import {foldRows,foldPattern} from '../dist/fold-rows.mjs';
import {uploadedExamples} from '../dist/examples.mjs';
import {projectFromJSON,newClock,advanceSong,advance,starterProject,resizeProjectVoices,blankPattern,transportTimeline} from '../dist/engine.mjs';
import {mergeAt} from '../dist/cell-merges.mjs';
import {marbleRun} from '../dist/marble-run.mjs';
import {smallFoxOverture} from '../dist/small-fox-overture.mjs';
import {smallFoxOvertureLight} from '../dist/small-fox-overture-60.mjs';

const load=p=>projectFromJSON(JSON.parse(JSON.stringify(p))), rows=p=>p.patterns.reduce((n,q)=>n+q.rows.length,0);
for(const [id,make,most] of [['marble-run',marbleRun,.4],['small-fox-overture',smallFoxOverture,.35],['small-fox-overture-60',smallFoxOvertureLight,.35]]){
  const before={...load(make()),songLoop:false}, after={...load(await uploadedExamples.find(e=>e.id===id).load()),songLoop:false};
  const a=newClock(before.voiceCount??4), b=newClock(after.voiceCount??4);let ticks=0;
  for(;;ticks++){
    const x=advanceSong(a,before), y=advanceSong(b,after);
    assert.equal(x.row===null,y.row===null,id+' ends at another tick: '+ticks);
    if(x.row===null)break;
    assert.equal(x.orderIndex,y.orderIndex);assert.deepEqual(y.voices,x.voices,id+' tick '+ticks);
  }
  assert.equal(ticks,transportTimeline(after).ticks);assert(rows(after)<rows(before)*most,id);
  // One cell per note: no empty cell is left on its own below another cell of its voice.
  for(const q of after.patterns)q.rows.forEach((row,r)=>row.forEach((cell,v)=>assert(!r||cell||mergeAt(q,r,v)?.row<r,id+' has a loose cell')));
}
// Loop bounds, rows with their own length, a groove, uneven tempo and very long rests.
const p=resizeProjectVoices(starterProject(false),1), q={...blankPattern('Loop',40,1),loop:true,loopstart:6,loopend:21};
q.rows[3][0]={base:90,macro:0};q.rows[14][0]={base:null,macro:null,volume:5};q.rows[30][0]={base:70,macro:0};q.frames=[null,4,null,900];
const f=foldPattern(q,[7,5]);assert.deepEqual([f.loopstart,f.loopend],[2,4]);assert.deepEqual(f.rows.length,6);
for(const tempo of [150,97,255]){const a=newClock(1),b=newClock(1);for(let i=0;i<6000;i++)assert.deepEqual(advance(b,f,p.macros,6,null,tempo).voices,advance(a,q,p.macros,[7,5],null,tempo).voices);}
const long=foldPattern({...blankPattern('Rest',50,1),loopend:50},[1000]);assert(long.frames.every(n=>n<=9999));assert.equal(long.frames.reduce((a,b)=>a+b),50000);
assert.throws(()=>foldRows({...p,songSlots:[{groove:[4]}],songOrder:[0]}),/folded/);
console.log('PASS: folded songs sound the same on every tick; loops, grooves, tempo and long rests');
