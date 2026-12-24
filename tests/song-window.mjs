import assert from 'node:assert/strict';
import {blankPattern,blankMacro,clockAtSongRow,advanceSong,newClock} from '../dist/engine.mjs';
import {songWindow,songWindowRow,seekHistory} from '../dist/song-window.mjs';

const p0=blankPattern('a',8),p1=blankPattern('b',5);
p0.loop=true;p0.loopend=6;
const project={patterns:[p0,p1],macros:[blankMacro('mute',4)],songOrder:[0,1,0],songLoop:true,playMode:'song',framesPerRow:6,tempo:150};
const frame=(orderIndex,patternIndex,row,sequenceIndex)=>({orderIndex,patternIndex,row,sequenceIndex});
let w=songWindow(project,frame(0,0,0,0));
assert.deepEqual(w.segments.map(x=>[x.orderIndex,x.start,x.end,x.active]),[[0,0,6,true],[1,6,11,false]]);
assert.equal(songWindowRow(w,6).row,0);
w=songWindow(project,frame(1,1,0,6));
assert.deepEqual(w.segments.map(x=>[x.orderIndex,x.start,x.end,x.active]),[[0,0,6,false],[1,6,11,true],[2,11,17,false]]);
assert.equal(songWindowRow(w,6).active,true);
assert.equal(songWindowRow(w,5).active,false);
w=songWindow(project,frame(2,0,0,11));
assert.deepEqual(w.segments.map(x=>[x.orderIndex,x.start,x.end]),[[1,6,11],[2,11,17],[0,17,23]]);
w=songWindow(project,frame(0,0,0,17));
assert.deepEqual(w.segments.map(x=>[x.orderIndex,x.start,x.end]),[[2,11,17],[0,17,23],[1,23,28]]);
assert.equal(songWindowRow(w,16).orderIndex,2);
assert.equal(songWindowRow(w,17).active,true);
project.songLoop=false;
w=songWindow(project,frame(2,0,4,15));
assert.equal(w.segments.length,2);assert.equal(w.end,17);
assert.equal(songWindow(project,{row:null}),null);
for(let i=0;i<3;i++)for(let row=0;row<(i===1?5:6);row++){
  const clock=clockAtSongRow(project,6,i,row);
  const frames=seekHistory(project,i,row,clock,4);
  const replay=newClock(),all=[];
  while(replay.tick<clock.tick)all.push(advanceSong(replay,project,6));
  assert.deepEqual(frames,all.slice(-Math.min(all.length,4*6)));
}
console.log('PASS: previous/next order occurrence, repeated ids, loop wrap and exact seek lookbehind');

const {appendFrameHistory}=await import('../dist/song-window.mjs');
const history=[];
for(let row=0;row<150;row++){
 const ticks=[1,256,1200,3][row%4];
 for(let i=0;i<ticks;i++)appendFrameHistory(history,{sequenceIndex:row,frameInRow:i,seq:row*1200+i});
 const min=history[0].sequenceIndex;
 assert(min<=Math.max(0,row-64)); // retain at least 64 complete rows
 assert(min>=Math.max(0,row-71)); // batch-prune worst excess
 assert.equal(history[0].frameInRow,0);
 assert.equal(history.at(-1).frameInRow,ticks-1);
}
assert(history.length<72*1200);
console.log('PASS bounded history, including 1200-tick rows, prunes only whole old rows');
