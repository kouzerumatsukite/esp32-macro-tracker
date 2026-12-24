import assert from 'node:assert/strict';
import {windowRows,rowTop,ensureVisibleScroll,centerScroll} from '../dist/grid-window.mjs';

for (const height of [28]) for (const viewport of [278,336,420,560,900]) {
  for (const count of [1,2,8,16,64,128,256]) {
    for (const follow of [false,true]) {
      const pad=follow?Math.max(0,(viewport-height)/2):0;
      const maxScroll=Math.max(0,count*height+2*pad-viewport);
      let previous;
      for(let scroll=0;scroll<=maxScroll+1;scroll+=3){
        const range=windowRows(count,height,pad,scroll,viewport,previous);
        assert(range.start>=0&&range.end<=count&&range.start<range.end);
        assert(range.end-range.start<=Math.ceil(viewport/height)+14);
        for(let row=0;row<count;row++){
          const top=rowTop(row,height,pad,scroll);
          if(top<viewport&&top+height>0)assert(row>=range.start&&row<range.end,'all visible rows must be materialized');
        }
        previous=range;
      }
      for(let row=0;row<count;row++){
        const scroll=ensureVisibleScroll(row,height,pad,0,viewport);
        const top=rowTop(row,height,pad,scroll);
        assert(top>=0&&top+height<=viewport);
        if(follow){
          const center=centerScroll(row,height,pad,viewport);
          assert(center>=0&&center<=maxScroll+1);
          assert.equal(rowTop(row,height,pad,center), (viewport-height)/2);
        }
      }
    }
  }
}
assert.equal(windowRows(256,28,0,6,390,{start:0,end:22}).end,22,'overscan holds a stable pool');
assert(windowRows(256,28,0,196,390,{start:0,end:22}).end>22,'pool replenishes before reaching its edge');
console.log('PASS: virtual row pool bounds, spacer math, overscan hysteresis, keyboard reveal and exact follow centering');
