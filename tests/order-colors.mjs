import assert from 'node:assert/strict';
import {starterProject,blankPattern,projectFromJSON,MAX_BANK} from '../dist/engine.mjs';
import {editOrder,editOrderColors,nextEmptyPattern,orderColorHex,orderColorValid,remapLoopStart} from '../dist/song-order-controls.mjs';
const p=starterProject(false);
p.patterns.push(blankPattern('Unused',16),blankPattern('Other',16));
p.songOrder=[0,2,0];
p.songOrderColors=['#abcdef',null,'#ff6633'];
p.songLoopStart=2;
assert.deepEqual(projectFromJSON(p).songOrderColors,p.songOrderColors);
for(const bad of [[],['red',null,null],['#ab',null,null],['#ffffff',null,0],null])assert.throws(()=>projectFromJSON({...p,songOrderColors:bad}));
for(let i=0;i<MAX_BANK;i++)assert(orderColorValid(orderColorHex(i)));
const cases=[
  ['duplicate',0,null,['#abcdef','#abcdef',null,'#ff6633']],
  ['move',2,0,['#ff6633','#abcdef',null]],
  ['remove',1,null,['#abcdef','#ff6633']],
  ['replace',1,0,['#abcdef',null,'#ff6633']],
  ['insert',0,1,['#abcdef',null,null,'#ff6633']],
];
for(const [action,source,value,expected] of cases){
  const changed=editOrder(p.songOrder,source,action,value);
  assert.deepEqual(editOrderColors(p,source,action,changed),expected);
}
assert.deepEqual(editOrderColors(p,1,'paste',{order:[0,0,0],selection:1},'#abcdef'),['#abcdef','#abcdef','#ff6633']);
assert.equal(nextEmptyPattern(p),1);
assert.equal(nextEmptyPattern(p,true),0);
p.patterns[1].rows[0][0]={base:0,macro:null};
assert.equal(nextEmptyPattern(p),3);
assert.deepEqual(editOrderColors(p,0,'clear',{order:[3],selection:0}),[null]);
assert.equal(remapLoopStart(2,0,'clear',{order:[3],selection:0}),0);
assert.deepEqual(p.songOrder,[0,2,0]);assert.equal(p.songOrderColors[2],'#ff6633');
const legacy={...p};delete legacy.songOrderColors;
assert.equal(projectFromJSON(legacy).songOrderColors,undefined);
console.log('PASS: per-occurrence colors, duplicate/drag/paste/remove remapping, blank pattern search, clear preserves bank, backward-compatible JSON and validation');
