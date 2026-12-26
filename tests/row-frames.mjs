// Rows with a length of their own: they win over grooves, survive saving, and compress empty rows without moving a note.
import assert from 'node:assert/strict';
import {starterProject,resizeProjectVoices,blankPattern,newClock,advanceSong,advance,clockAtSongRow,transportTimeline,projectFromJSON,
  rowFrames,setRowFrames,parseRowFrames,slotTiming,cHeader,MAX_FRAMES_PER_ROW} from '../dist/engine.mjs';
import {compactProject} from '../dist/project-file.mjs';

const make=()=>{
  const p=resizeProjectVoices(starterProject(false),1);
  p.groove=[7,5];p.framesPerRow=7;p.patterns=[blankPattern('A',6,1),blankPattern('B',4,1)];p.songOrder=[0,1,0];p.songLoop=false;
  for(const [row,base] of [[0,100],[2,110],[5,120]])p.patterns[0].rows[row][0]={base,macro:0};
  p.patterns[1].rows[1][0]={base:90,macro:0};
  return p;
};
const play=p=>{const clock=newClock(1),out=[];for(;;){const f=advanceSong(clock,p);if(f.row===null)return out;out.push(f);}};
const starts=p=>play(p).filter(f=>f.frameInRow===0).map(f=>[f.orderIndex,f.row,f.tick,f.rowFrames]);
const sound=p=>play(p).map(f=>f.voices);

// Setting and clearing keeps the pattern free of leftovers.
const p=make();
setRowFrames(p.patterns[0],3,40);assert.deepEqual(p.patterns[0].frames,[null,null,null,40]);
setRowFrames(p.patterns[0],1,300);assert.deepEqual(p.patterns[0].frames,[null,300,null,40]);
assert.deepEqual(starts(p).slice(0,6).map(x=>x[3]),[7,300,7,40,7,5]);
assert.deepEqual([0,1,2,3,4,5].map(r=>rowFrames(p.patterns[0],[7,5],r)),[7,300,7,40,7,5]);
assert.equal(rowFrames(undefined,[7,5],1),5);assert.equal(rowFrames(p.patterns[0],9,0),9);

// The row's own length also wins over the groove of a slot, and pattern mode follows it too.
p.songSlots=[null,null,{groove:[3]}];
assert.deepEqual(starts(p).slice(-6).map(x=>x[3]),[3,300,3,40,3,3]);
assert.deepEqual(slotTiming(p,0),[7,300,7,40,7,5]);assert.equal(slotTiming(p,1),null);assert.deepEqual(slotTiming(p,2),[3,300,3,40,3,3]);
const loop=newClock(1),lengths=[];for(let i=0;i<4;i++){const f=advance(loop,p.patterns[0],p.macros,p.groove);lengths.push(f.rowFrames);for(let j=1;j<f.rowFrames;j++)advance(loop,p.patterns[0],p.macros,p.groove);}
assert.deepEqual(lengths,[7,300,7,40]);

// Timeline and seeking agree with playing, at an uneven tempo as well.
for(const tempo of [150,97,215]){
  p.tempo=tempo;const all=starts(p),line=transportTimeline(p);
  assert.deepEqual(line.rows.map(r=>[r.orderIndex,r.row,r.tick]),all.map(x=>x.slice(0,3)));assert.equal(line.ticks,play(p).length);
  const clock=clockAtSongRow(p,p.groove,2,4);assert.equal(clock.tick,all.find(x=>x[0]===2&&x[1]===4)[2]);
}

// Saving: both formats keep it, trailing nulls and empty lists go away, old projects stay the same.
p.tempo=150;
assert.deepEqual(projectFromJSON(JSON.parse(JSON.stringify(p))).patterns[0].frames,[null,300,null,40]);
assert.deepEqual(projectFromJSON(JSON.parse(JSON.stringify(compactProject(p)))).patterns[0].frames,[null,300,null,40]);
assert(!('frames' in projectFromJSON(JSON.parse(JSON.stringify(make()))).patterns[0]));
for(const bad of [[0],[MAX_FRAMES_PER_ROW+1],[1.5],['7'],Array(7).fill(1),7]){const q=make();q.patterns[0].frames=bad;assert.throws(()=>projectFromJSON(JSON.parse(JSON.stringify(q))),/row must be/);}
setRowFrames(p.patterns[0],1,null);setRowFrames(p.patterns[0],3,null);assert(!('frames' in p.patterns[0]));
assert.deepEqual(['1','9999','0','10000','','x','-3','2.5'].map(parseRowFrames),[1,9999,null,null,null,null,null,null]);

// What it is for: empty rows folded into the row before them. Same sound on every tick, a third of the rows.
for(const tempo of [150,131]){
  const long=make();long.tempo=tempo;long.songOrder=[0,1];
  const short=make();short.tempo=tempo;short.songOrder=[0,1];
  short.patterns[0]={...blankPattern('A',3,1),frames:[12,19,5]};
  [[0,100],[1,110],[2,120]].forEach(([row,base])=>{short.patterns[0].rows[row][0]={base,macro:0};});
  assert.deepEqual(sound(short),sound(long));
}

// C header: slots with such rows get a list of their own, in two bytes when a row is longer than 256.
const h=make();assert(!cHeader(h).includes('tracker_slot_groove'));
setRowFrames(h.patterns[0],1,200);assert.match(cHeader(h),/uint8_t tracker_slot_groove\[\] = \{\s*6, 199, 6, 4, 6, 4, 6, 199/);
setRowFrames(h.patterns[0],1,300);assert.match(cHeader(h),/uint16_t tracker_slot_groove\[\] = \{\s*6, 299, 6, 4/);
console.log('PASS: row lengths over grooves, seek and timeline at uneven tempos, saving, folded empty rows, C header');
