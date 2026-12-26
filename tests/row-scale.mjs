import assert from 'node:assert/strict';
import {rowHeights,rowScale,shiftScale,windowScaledRows,PLAIN_ROWS,ROW_HEIGHT,MIN_ROW_HEIGHT,MAX_ROW_HEIGHT,mergedLabelHeight,layeredLabelHeight,followsShortRow} from '../dist/row-scale.mjs';

assert.deepEqual(rowHeights([6,6,12,3,1,9999],[6]),[28,28,56,14,5,MAX_ROW_HEIGHT]);
assert.deepEqual(rowHeights([6,1,12],[6],10),[10,MIN_ROW_HEIGHT,20]);         // zoomed out
assert.deepEqual(rowHeights([38,26],[38,26]),[33,23]);                         // swing: the pair is as high as two plain rows
const near=(a,b,text)=>assert(Math.abs(a-b)<1e-9,text+': '+a+' '+b);
for(const loop of [null,0,2]){
  const heights=[28,56,14,33,23], s=rowScale(heights,loop);
  let y=0;
  for(let i=0;i<40;i++){
    const h=i<5?heights[i]:loop===null?ROW_HEIGHT:heights[loop+(i-5)%(5-loop)];
    near(s.y(i),y,'y '+i);assert.equal(s.height(i),h);
    for(const part of [0,.25,.999]){near(s.y(i+part),y+h*part,'part');near(s.at(y+h*part),i+part,'at '+i);}
    y+=h;
  }
  near(s.y(-2.5),-70,'before the start');near(s.at(-70),-2.5,'before the start');
}
const plain=rowScale(Array(9).fill(ROW_HEIGHT),0);
for(const i of [0,3.5,9,20.25]){near(plain.y(i),PLAIN_ROWS.y(i),'plain');near(plain.at(i*28),PLAIN_ROWS.at(i*28),'plain');}
const moved=shiftScale(rowScale([10,20,30]),-100);near(moved.y(101),10,'shift');near(moved.at(10),101,'shift');assert.equal(moved.height(102),30);

// The mounted window always covers the view, whatever the heights, and does not change on every pixel.
const heights=Array.from({length:200},(_,i)=>[14,28,336,33,23][i*7%5]), s=rowScale(heights);
let range=null,changes=0;
for(let scroll=0;scroll<s.y(200);scroll+=3){
  const next=windowScaledRows(200,s.y,s.at,40,scroll,476,range);
  if(next!==range)changes++;range=next;
  assert(s.y(range.start)+40<=Math.max(40,scroll));assert(range.end===200||s.y(range.end)+40>=scroll+476);
}
assert(changes<150,'remounted '+changes+' times');
console.log('PASS: proportional row heights, loops, both directions, mounted window');

// A 4px event followed by a merged hold paints legible text without
// borrowing from the following event, occurrence or lane-loop boundary.
const merged=rowScale([4,40,4,4,4,28,30]);
assert.equal(mergedLabelHeight(merged,0,2),28);
assert.equal(mergedLabelHeight(merged,0,1),0);
assert.equal(mergedLabelHeight(merged,2,3),12);
assert.equal(mergedLabelHeight(merged,5,2),0);
assert.equal(mergedLabelHeight(shiftScale(merged,-100),100,2),28);
assert.deepEqual([merged.y(0),merged.y(1),merged.y(2)],[0,4,44]);

// Minimum 18px event ink, larger merged labels, later labels in the same
// lane paint over older ink; the last occurrence is clipped safely.
assert.equal(layeredLabelHeight(merged,0,1,7),18);
assert.equal(layeredLabelHeight(merged,0,2,7),28);
assert.equal(layeredLabelHeight(merged,2,3,7),18);
assert.equal(layeredLabelHeight(merged,2,1,3),4);
assert.equal(followsShortRow(merged,1,0),true);
assert.equal(followsShortRow(merged,2,0),false);
assert.equal(followsShortRow(merged,5,2),true);
assert.equal(followsShortRow(merged,5,5),false);
