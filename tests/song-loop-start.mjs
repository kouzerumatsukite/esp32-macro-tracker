import assert from 'node:assert/strict';
import {starterProject,blankPattern,advanceSong,newClock,clockAtSongRow,projectFromJSON,cHeader} from '../dist/engine.mjs';
import {songWindow} from '../dist/song-window.mjs';
import {editOrder,remapLoopStart} from '../dist/song-order-controls.mjs';
// Silent register-only fixtures: no music generation.
const p={...starterProject(false),patterns:[blankPattern('Intro',2),blankPattern('Body',3)],songOrder:[0,1,0,1],songLoop:true,songLoopStart:2,framesPerRow:1};
for(const pattern of p.patterns){pattern.loop=false;}
const run=(project,n)=>{const c=newClock();return Array.from({length:n},()=>advanceSong(c,project));};
let f=run(p,25);
assert.deepEqual(f.filter(x=>x.row===0).map(x=>x.orderIndex),[0,1,2,3,2,3,2,3,2,3]);
assert.deepEqual(songWindow(p,f[5]).segments.map(s=>s.orderIndex),[1,2,3]);
assert.deepEqual(songWindow(p,f[7]).segments.map(s=>s.orderIndex),[2,3,2]);
assert.deepEqual(songWindow(p,f[10]).segments.map(s=>s.orderIndex),[3,2,3]);
assert.equal(advanceSong(clockAtSongRow(p,1,2,0),p).sequenceIndex,5);
assert.equal(run({...p,songLoop:false},12).at(-1).row,null);
assert.deepEqual(run({...p,songLoopStart:3},17).filter(x=>x.row===0).map(x=>x.orderIndex),[0,1,2,3,3,3,3]);
const legacy={...p};delete legacy.songLoopStart;assert.deepEqual(run(legacy,12).filter(x=>x.row===0).map(x=>x.orderIndex),[0,1,2,3,0]);
assert.equal(projectFromJSON(p).songLoopStart,2);
assert.equal(projectFromJSON(legacy).songLoopStart??0,0);
for(const i of [-1,4,2.5,'2',null])assert.throws(()=>projectFromJSON({...p,songLoopStart:i}));
assert.match(cHeader(p),/#define TRACKER_SONG_LOOP_START 2U/);assert.match(cHeader(legacy),/#define TRACKER_SONG_LOOP_START 0U/);
const order=p.songOrder;
for(const [source,action,value,expected] of [[0,'insert',1,3],[0,'duplicate',null,3],[2,'move',0,0],[0,'move',3,1],[3,'move',0,3],[0,'remove',null,1],[2,'remove',null,2],[2,'replace',1,2]]){
  assert.equal(remapLoopStart(2,source,action,editOrder(order,source,action,value)),expected);
}
assert.equal(remapLoopStart(3,3,'remove',editOrder(order,3,'remove')),2);
assert.equal(remapLoopStart(2,0,'all',{order:[0,1],selection:0}),0);
console.log('PASS: intro once, exact loop occurrence even with repeated pattern IDs, loop preview, seek, finite playback, old defaults, C export and order remapping');
