import assert from 'node:assert/strict';
import {starterProject,blankPattern,projectFromJSON,projectGroove,parseGroove,newClock,advanceSong,advance,clockAtSongRow,clockAtRow,transportTimeline,cHeader} from '../dist/engine.mjs';
const raw=starterProject(false);
raw.patterns=[blankPattern('Silent A',5),blankPattern('Silent B',3)];
raw.songOrder=[0,1,0];raw.songLoop=false;
raw.groove=[7,5];raw.framesPerRow=6;
const p=projectFromJSON(raw);
assert.deepEqual(projectGroove(p),[7,5]);assert.equal(p.framesPerRow,7);
for(const bad of [[],[0],[10000],[1.5],['6'],null,Array(257).fill(1)])assert.throws(()=>projectFromJSON({...raw,groove:bad}));
assert.deepEqual(parseGroove(' 7, 5 256 9999 '),[7,5,256,9999]);for(const bad of ['','0','10000','1.5','-4','6 x'])assert.equal(parseGroove(bad),null);
const legacy={...p,framesPerRow:6};delete legacy.groove;
assert.deepEqual(projectGroove(projectFromJSON(legacy)),[6]);
for(const tempo of [150,215,32,255]){
 const project={...p,tempo,groove:[7,5,256,1]};
 const timeline=transportTimeline(project), clock=newClock(), boundaries=[];
 for(let i=0;i<timeline.ticks;i++){
   const f=advanceSong(clock,project);
   if(!f.frameInRow){
    const t=timeline.rows[boundaries.length];
    assert.equal(f.tick,t.tick);assert.equal(f.row,t.row);assert.equal(f.orderIndex,t.orderIndex);
    assert.deepEqual(advanceSong(clockAtSongRow(project,projectGroove(project),f.orderIndex,f.row),project),f);
    boundaries.push(f);
   }
 }
 assert.equal(boundaries.length,13);assert.equal(advanceSong(clock,project).row,null);
 if(tempo===150)assert.deepEqual(boundaries.map(f=>f.rowFrames),[7,5,256,1,7,7,5,256,7,5,256,1,7]);
}
// Long rows: slow music on a fast clock. The same rules, and exports switch to 16-bit values.
{
 const project=projectFromJSON({...raw,tempo:131,groove:[649,5,9999]}),timeline=transportTimeline(project),clock=newClock();let row=0;
 for(let i=0;i<timeline.ticks;i++){const f=advanceSong(clock,project);if(!f.frameInRow)assert.equal(f.tick,timeline.rows[row++].tick);}
 assert.equal(row,13);assert.equal(advanceSong(clock,project).row,null);
 assert.equal(projectGroove(projectFromJSON({...legacy,framesPerRow:480}))[0],480);
 assert.match(cHeader(project),/uint16_t tracker_groove\[TRACKER_GROOVE_LENGTH\] = \{\s*648, 4, 9998/);assert.match(cHeader(p),/uint8_t tracker_groove\[/);
}
const pattern={...p.patterns[0],loop:true,loopstart:1,loopend:4};
const clk=newClock(), hits=[];
while(hits.length<8){const f=advance(clk,pattern,p.macros,p.groove);if(!f.frameInRow)hits.push([f.row,f.rowFrames]);}
assert.deepEqual(hits,[[0,7],[1,5],[2,7],[3,5],[1,5],[2,7],[3,5],[1,5]]);
assert.equal(advance(clockAtRow(pattern,p.macros,p.groove,3),pattern,p.macros,p.groove).rowFrames,5);
assert.match(cHeader({...p,groove:[1,256]}),/#define TRACKER_GROOVE_LENGTH 2/);
assert.match(cHeader({...p,groove:[1,256]}),/tracker_groove\[TRACKER_GROOVE_LENGTH\] = \{\s*0, 255/);
console.log('PASS: validated groove lists, pattern reset, loop/seek, tempo parity, legacy migration and byte export');
