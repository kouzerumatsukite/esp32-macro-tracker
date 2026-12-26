import assert from 'node:assert/strict';
import {mergeAt,mergeCells,unmergeCells,eventsBelow,tidyMerges,growBlock,mergedPlaybackMask,displayedMergeRange} from '../dist/cell-merges.mjs';
import {starterProject,resizeProjectVoices,blankPattern,projectFromJSON,newClock,advanceSong,cHeader} from '../dist/engine.mjs';
import {compactProject} from '../dist/project-file.mjs';
import {makeLaneUnique} from '../dist/song-slots.mjs';

const note=base=>({base,macro:0});
const make=()=>{
  const p=resizeProjectVoices(starterProject(false),2), a=blankPattern('A',16,2);
  for(const [row,voice,base] of [[0,0,100],[4,0,110],[5,0,112],[12,0,120],[3,1,90]])a.rows[row][voice]=note(base);
  p.patterns=[a];p.songOrder=[0,0];p.songLoop=false;return p;
};
const sound=p=>{const c=newClock(2),out=[];for(;;){const f=advanceSong(c,p);if(f.row===null)return out;out.push(f.voices);}};

// One big cell over empty rows: nothing to lose, nothing changes in the sound.
const p=make(),a=p.patterns[0],before=sound(p);
assert.equal(eventsBelow(a,0,0,4),0);mergeCells(a,0,0,4);
assert.deepEqual(a.merges,[[0,0,4]]);
assert.deepEqual([0,3,4].map(r=>mergeAt(a,r,0)),[{row:0,rows:4},{row:0,rows:4},null]);assert.equal(mergeAt(a,1,1),null);
assert.deepEqual(sound(p),before);

// Merging between the notes folds a whole column and keeps every note.
assert.equal(eventsBelow(a,0,0,16),3);mergeCells(a,0,0,16,true);mergeCells(a,1,0,16,true);
assert.deepEqual(a.merges,[[0,0,4],[0,1,3],[3,1,13],[5,0,7],[12,0,4]]);
assert.deepEqual(sound(p),before);

// As one cell, only the first row keeps its note, like in a spreadsheet.
const q=make();mergeCells(q.patterns[0],0,4,9);
assert.deepEqual(q.patterns[0].merges,[[4,0,9]]);assert.deepEqual([4,5,12].map(r=>q.patterns[0].rows[r][0]?.base),[110,undefined,undefined]);

// With an empty first row, the first note below moves to the top; any others are removed.
const t=make();t.patterns[0].rows[4][0].volume=9;mergeCells(t.patterns[0],0,2,8);mergeCells(t.patterns[0],1,0,8);
assert.deepEqual(t.patterns[0].rows.map(r=>r[0]?.base??0).slice(0,10),[100,0,110,0,0,0,0,0,0,0]);assert.equal(t.patterns[0].rows[2][0].volume,9);
assert.equal(t.patterns[0].rows[0][1].base,90);assert.equal(t.patterns[0].rows[3][1],null);assert.deepEqual(t.patterns[0].merges,[[0,1,8],[2,0,8]]);
const w=make();mergeCells(w.patterns[0],0,2,8,true);assert.equal(w.patterns[0].rows[4][0].base,110);assert.deepEqual(w.patterns[0].merges,[[2,0,2],[5,0,5]]);

// A selection that cuts through merges takes them in whole; unmerging removes what it touches.
assert.deepEqual(growBlock((r,v)=>mergeAt(a,r,v),{top:2,bottom:6,left:0,right:1}),{top:0,bottom:15,left:0,right:1});
assert.deepEqual(growBlock((r,v)=>mergeAt(a,r,v),{top:4,bottom:4,left:0,right:0}),{top:4,bottom:4,left:0,right:0});
assert.equal(unmergeCells(a,0,11,2),2);assert.deepEqual(a.merges,[[0,0,4],[0,1,3],[3,1,13]]);

// An event in a covered row wins: the merge ends before it, or goes away. The same for shorter patterns.
a.rows[2][0]=note(70);tidyMerges(a);assert.deepEqual(a.merges[0],[0,0,2]);
a.rows[1][0]=note(71);tidyMerges(a);assert.deepEqual(a.merges,[[0,1,3],[3,1,13]]);
a.rows.length=9;tidyMerges(a);assert.deepEqual(a.merges,[[0,1,3],[3,1,6]]);
a.rows.length=4;tidyMerges(a);assert.deepEqual(a.merges,[[0,1,3]]);
unmergeCells(a,1,0,4);assert(!('merges' in a));

// Saved in both formats, cleaned while loading, absent from projects without them.
const s=make();mergeCells(s.patterns[0],0,0,16,true);
const again=x=>projectFromJSON(JSON.parse(JSON.stringify(x)));
assert.deepEqual(again(s).patterns[0].merges,s.patterns[0].merges);assert.deepEqual(again(compactProject(s)).patterns[0].merges,s.patterns[0].merges);
assert(!('merges' in again(make()).patterns[0]));
const odd=make();odd.patterns[0].merges=[[0,0,99],[1,0,2],[2,9,3],[6,1,1]];assert.deepEqual(again(odd).patterns[0].merges,[[0,0,4]]);
for(const bad of [7,[[1,2]],[[0,0,'4']],[[-1,0,2]]]){const x=make();x.patterns[0].merges=bad;assert.throws(()=>again(x),/merged cells/);}
assert.equal(cHeader(s),cHeader(make()));                                      // exports know nothing about it
// Fewer voices, and a voice that gets its own copy of a sequence.
const u=make();mergeCells(u.patterns[0],0,0,4);mergeCells(u.patterns[0],1,3,5);
const made=makeLaneUnique(u,1,1);assert.deepEqual(u.patterns[made].merges,[[3,1,5]]);
resizeProjectVoices(u,1);assert.deepEqual(u.patterns[0].merges,[[0,0,4]]);
console.log('PASS: merged cells keep every tick, give way to events, survive saving, lanes and voice changes');

// The cursor extends only within each voice's displayed merge, including
// the 16th voice, and clears at the terminal boundary or when stopped.
const ranges=Array(16).fill(null);
ranges[0]=[0,4];ranges[1]=[2,7];ranges[15]=[4,6];
assert.equal(mergedPlaybackMask(ranges,null),0);
assert.equal(mergedPlaybackMask(ranges,0),1);
assert.equal(mergedPlaybackMask(ranges,3),3);
assert.equal(mergedPlaybackMask(ranges,4),0x8002);
assert.equal(mergedPlaybackMask(ranges,6),2);
assert.equal(mergedPlaybackMask(ranges,7),0);
assert.equal(mergedPlaybackMask(null,3),0);
assert.equal(mergedPlaybackMask([[8,12]],3),0); // repeated source, different occurrence
assert.equal(mergedPlaybackMask([[8,12]],9),1);

assert.deepEqual(displayedMergeRange({row:3,rows:7},4,4,1),[3,5]);
assert.deepEqual(displayedMergeRange({row:3,rows:7},9,4,1),[8,10]);
assert.equal(mergedPlaybackMask([displayedMergeRange({row:3,rows:7},4,4,1)],9),0);
