import assert from 'node:assert/strict';
import {splitAxis,splitColumns,splitHeights,loadSplitPreference} from '../dist/panel-split.mjs';
assert.equal(splitAxis(false,380,4,false,true),'y');
assert.equal(splitAxis(true,1300,4,false),'x');
assert.equal(splitAxis(true,1300,16,false),'y');
assert.equal(splitAxis(true,1300,16,false,false,true),'x');
assert.equal(splitAxis(false,380,16,false,false,true),'y');
const compact=splitColumns(1300,16,false,null,true);
assert(compact.editor>=50+52*16&&compact.available-compact.editor>=280);
assert.equal(splitAxis(true,1300,16,false,true),'x');
assert.equal(splitAxis(true,1700,16,false),'x');
assert.equal(splitAxis(true,1300,16,true),'x');
for(const width of [1000,1300,1700,2500]){
  for(const voices of [1,4,8,16]) {
    for(const ratio of [null,0,.25,.5,.8,1]){
      const c=splitColumns(width,voices,false,ratio);
      assert.ok(c.editor>=Math.floor(c.min)&&c.editor<=Math.ceil(c.max));
      assert.equal(c.available,width-12);
      assert.ok(c.available-c.editor>=279);
    }
  }
}
for(const total of [690,780,952,1260])for(const ratio of [0,.3,.5,.7,1]){
  const h=splitHeights(total,ratio);
  assert.ok(h.editor>=180&&total-h.editor>=180);
  assert.equal(h.ratio,h.editor/total);
}
assert.deepEqual(loadSplitPreference('{"columns":0.73,"heights":0.3,"forced":true}'),{columns:.73,heights:.3,forced:true});
assert.deepEqual(loadSplitPreference('{"columns":2,"heights":"0.5","forced":"true"}'),{columns:null,heights:null,forced:false});
assert.deepEqual(loadSplitPreference('8'),{columns:null,heights:null,forced:false});
console.log('PASS: desktop auto/forced layout, 1–16 voices, minimum widths/heights and stored preferences');
