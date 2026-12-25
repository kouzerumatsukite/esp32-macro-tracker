import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync,writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {starterProject,blankPattern,resizeProjectVoices,projectFromJSON,projectGroove,newClock,advanceSong,clockAtSongRow,transportTimeline,cHeader} from '../dist/engine.mjs';
import {slotCell,slotRow,flattenLanes,laneUses,makeLaneUnique,setSlotLane,setSlotGroove,editSongSlots,songSlots,slotHasLanes} from '../dist/song-slots.mjs';
import {editOrder} from '../dist/song-order-controls.mjs';
const make=()=>{
  const p=resizeProjectVoices(starterProject(false),3);
  p.patterns=[[16,144],[3,96],[7,60],[24,180]].map(([rows,base],i)=>{
    const q=blankPattern('P'+i,rows,3);q.loop=true;q.loopend=rows;
    for(let v=0;v<3;v++)for(let r=0;r<rows;r+=1+v)q.rows[r][v]={base:base+r+v*8,macro:0};
    return q;
  });
  p.songOrder=[0,0,1];p.songLoop=false;p.playMode='song';return p;
};
const play=(p,n=9e5)=>{const c=newClock(),out=[];for(let i=0;i<n;i++){const f=advanceSong(c,p);if(f.row===null)break;out.push(f);}return out;};
const sound=list=>list.map(({row,orderIndex,rowFrames,voices})=>({row,orderIndex,rowFrames,voices}));

// Nothing used, nothing stored: projects look exactly as before.
const plain=projectFromJSON(make());
assert.equal('songSlots' in plain,false);
assert.equal('songSlots' in projectFromJSON({...make(),songSlots:[null,null,null]}),false);
assert.equal('songSlots' in projectFromJSON({...make(),songSlots:[null,{lanes:[null,null,null]},{}]}),false);
assert.equal(flattenLanes(plain),plain);
assert.doesNotMatch(cHeader(plain),/slot/);

const p=make();
setSlotLane(p,1,1,{pattern:1,loop:true});setSlotLane(p,1,2,{pattern:2,loop:false});setSlotGroove(p,1,[3,9]);
// Loop repeats from the lane's first row, Once goes quiet; the slot's pattern keeps the length.
assert.deepEqual(slotCell(p,1,2,1),{pattern:1,row:2,copy:false,silent:false});
assert.deepEqual(slotCell(p,1,4,1),{pattern:1,row:1,copy:true,silent:false});
assert.deepEqual(slotCell(p,1,7,2),{pattern:2,row:null,copy:false,silent:true});
assert.equal(slotRow(p,1,7)[2],null);assert.equal(slotRow(p,1,5)[1].base,96+2+8);
assert.equal(slotRow(p,0,4),p.patterns[0].rows[4],'an ordinary slot is not copied');
const loaded=projectFromJSON(JSON.parse(JSON.stringify(p)));assert.deepEqual(loaded.songSlots,p.songSlots);
assert.deepEqual(play(p).filter(f=>f.orderIndex===1&&!f.frameInRow).map(f=>f.rowFrames).slice(0,5),[3,9,3,9,3]);
// Written out as patterns it is the same song, with the same frames.
assert.deepEqual(sound(play(flattenLanes(p))),sound(play(p)));
assert.equal(flattenLanes(p).patterns.length,5);
// Timeline and seeking agree with playback.
const frames=play(p).filter(f=>!f.frameInRow),line=transportTimeline(p);
assert.equal(line.ticks,play(p).length);
frames.forEach((f,i)=>{
  assert.equal(line.rows[i].tick,f.tick);
  assert.deepEqual(advanceSong(clockAtSongRow(p,projectGroove(p),f.orderIndex,f.row),p),f);
});
// Sharing and Make unique.
assert.equal(laneUses(p,0,1),1);assert.equal(laneUses(p,0,0),2);assert.equal(laneUses(p,1,1),2);
const before=sound(play(p)),made=makeLaneUnique(p,1,1);
assert.equal(made,4);assert.equal(laneUses(p,4,1),1);assert.deepEqual(sound(play(p)),before);
p.patterns[4].rows[0][1]={base:200,macro:0};assert.notEqual(p.patterns[1].rows[0][1].base,200);
assert.equal(makeLaneUnique(p,1,1),4,'already unique');
const own=make(),heard=sound(play(own));assert.equal(makeLaneUnique(own,1,0),4);assert.deepEqual(sound(play(own)),heard);
// Settings travel with their slot.
const order=make();setSlotGroove(order,1,[4]);
const at=(action,source,value)=>editSongSlots(order,source,action,editOrder(order.songOrder,source,action,value)).map(Boolean);
assert.deepEqual(at('insert',0,2),[false,false,true,false]);assert.deepEqual(at('duplicate',1),[false,true,true,false]);
assert.deepEqual(at('remove',0),[true,false]);assert.deepEqual(at('move',1,0),[true,false,false]);
// Clearing the last setting removes the field; voices can be added and removed.
setSlotGroove(order,1,null);assert.equal('songSlots' in order,false);
const wide=make();setSlotLane(wide,0,2,{pattern:1,loop:true});
resizeProjectVoices(wide,5);assert.equal(projectFromJSON(wide).songSlots[0].lanes.length,5);
resizeProjectVoices(wide,2);assert.equal('songSlots' in projectFromJSON(wide),false);
for(const bad of [[],[1,null,null],[{lanes:[null]},null,null],[{lanes:[{pattern:9,loop:true},null,null]},null,null],[{lanes:[{pattern:0},null,null]},null,null],[{groove:[0]},null,null],[{groove:[]},null,null],{}])
  assert.throws(()=>projectFromJSON({...make(),songSlots:bad}),JSON.stringify(bad));
// The C header has the written-out patterns and the slot grooves.
const header=cHeader(p),dir=mkdtempSync(tmpdir()+'/slots-');
writeFileSync(dir+'/t.h',header);
const wanted=play(p).filter(f=>!f.frameInRow&&f.orderIndex<3);
writeFileSync(dir+'/t.c','#include "t.h"\n#include <stdio.h>\nint main(void){for(int s=0;s<TRACKER_SONG_ORDER_COUNT;++s){const TrackerPattern*p=&tracker_patterns[tracker_song_order[s]];for(int r=0;r<(p->loop?p->loopend:p->length);++r){printf("%u",tracker_slot_row_frames(s,r));for(int v=0;v<TRACKER_VOICES;++v)printf(" %d",p->pitch_mask[r]>>v&1?p->sequence[(r*TRACKER_VOICES+v)*2]:-1);puts("");}}}');
let gcc=true;try{execFileSync('gcc',['--version'],{stdio:'ignore'});}catch{gcc=false;}
if(gcc){
  execFileSync('gcc',['-Wall','-Werror','-Wno-unused',dir+'/t.c','-o',dir+'/t']);
  const got=execFileSync(dir+'/t').toString().trim().split('\n');
  assert.deepEqual(got,wanted.map(f=>[f.rowFrames,...slotRow(p,f.orderIndex,f.row).map(c=>c?.base??-1)].join(' ')));
}
console.log('PASS: voice sequences (once, loop, shared, unique), slot grooves, seek, order edits, plain projects unchanged, C header'+(gcc?' compiled':''));
