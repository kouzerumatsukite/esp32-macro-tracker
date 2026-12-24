import assert from 'node:assert/strict';
import {rainTileStarts, RainFrameTiles, RainCanvasTiles, RAIN_TILE_ROWS, rainFrameEqual} from '../dist/rainfall-tiles.mjs';

assert.deepEqual(rainTileStarts(-7,13),[-16,0]);
assert.deepEqual(rainTileStarts(4,20),[0,16]);
assert.deepEqual(rainTileStarts(16,32),[16]);
const range=new RainFrameTiles();
const rowOf=f=>f.sequenceIndex;
let produced=0;
function frame(row,phase){return {tick:row*6+phase,sequenceIndex:row,row,rowFrames:6,frameInRow:phase,patternIndex:0,orderIndex:0,voices:[{pitch:row%32,duty:100,volume:200,trigger:phase===0},null,null,null]}}
function produce(first,last){
  produced++;
  const view=[];
  for(let row=Math.max(first,0);row<last;row++)for(let phase=0;phase<6;phase++)view.push(frame(row,phase));
  return {view,compareView:[]};
}
const first=range.acquire([-16,0],produce,rowOf);
assert.equal(produced,1);assert.equal(first[0].view.length,0);assert.equal(first[1].view.length,16*6);
for(let tick=0;tick<60;tick++){
  assert.equal(range.accept(frame(Math.floor(tick/6),tick%6),rowOf),true);
  assert.equal(range.acquire([-16,0],produce,rowOf)[1],first[1]);
}
assert.equal(produced,1);
const next=range.acquire([0,16],produce,rowOf);assert.equal(next[0],first[1]);assert.equal(produced,2);
assert.equal(next[1].view[0].tick,96);
assert.equal(rainFrameEqual(frame(15,5),structuredClone(frame(15,5))),true);
assert.equal(range.accept({...frame(15,5),voices:[{pitch:255,duty:100,volume:200,trigger:false},null,null,null]},rowOf),false);
assert.equal(range.tiles.size,0);
assert.notEqual(range.acquire([0,16],produce,rowOf)[0],next[0]);

// Mock only geometry-free canvas methods. Verify pool reuses paint and nodes
// on steady-state macro ticks and creates at most one new tile at a boundary.
const track={style:{},children:[],append(c){this.children.push(c);c.remove=()=>{this.children=this.children.filter(item=>item!==c)}}};
let created=0,painted=0;
const pool=new RainCanvasTiles(track,()=>{created++;return {style:{},getContext:()=>({setTransform(){},clearRect(){}})}});
const base={width:360,dpr:2,tileHeight:RAIN_TILE_ROWS*28,stepHeight:28,styleKey:'initial'};
const tiles=range.acquire([0,16],produce,rowOf);
pool.display(tiles,{...base,top:0},()=>painted++);
assert.equal(painted,2);assert.equal(created,2);
for(let i=1;i<16;i++)pool.display(tiles,{...base,top:i/60},()=>painted++);
assert.equal(painted,2);assert.equal(created,2);assert.equal(track.children.length,2);
const newTiles=range.acquire([16,32],produce,rowOf);
pool.display(newTiles,{...base,top:16},()=>painted++);
assert.equal(painted,3);assert.equal(created,2);
assert.equal(track.children.length,2);
pool.display(newTiles,{...base,top:16,styleKey:'color-changed'},()=>painted++);
assert.equal(painted,5);assert.equal(created,2);
pool.display(newTiles,{...base,top:16,width:720,styleKey:'resized'},()=>painted++);
assert.equal(painted,7);
assert.equal(track.children[0].width,1440);
console.log('rainfall tiles: exact forecast validation, no repaint during transport translation, bounded pool reuse, style/resize invalidation');
