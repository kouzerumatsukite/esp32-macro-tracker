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
const switched=structuredClone(frame(15,5));switched.voices[0].macro=2;
assert.equal(rainFrameEqual(frame(15,5),switched),false);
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

// Stable high-water backing stores: a viewport alternates 2/3 visible
// tiles for 100 boundary crossings. No detach, shrink, alloc or resize
// after the third canvas has been created.
const track2={style:{},children:[],append(c){this.children.push(c);c.remove=()=>{this.children=this.children.filter(item=>item!==c)}}};
const pool2=new RainCanvasTiles(track2,()=>({style:{},dataset:{},getContext:()=>({setTransform(){},clearRect(){}})}));
const allOptions={...base,capacity:3};
for(let k=0;k<100;k++){
  const starts=k%2===0?[k*16,(k+1)*16,(k+2)*16]:[k*16,(k+1)*16];
  const tiles=range.acquire(starts,produce,rowOf);
  assert.equal(range.acquire(starts,produce,rowOf),tiles);
  pool2.display(tiles,{...allOptions,top:k*16},()=>{});
  assert.equal(track2.children.length,3);
  assert.equal(track2.children.filter(c=>!c.hidden).length,starts.length);
  assert(track2.children.every(c=>c.width===720&&c.height===896));
}
assert.equal(pool2.allocations,3);assert.equal(pool2.resizes,3);

// Pitch motion uses retained pixels. Verify exact centers and defer expensive
// width normalization to at most one raster per frame, shared across pools.
const {pitchProjection,pitchTransform}=await import('../dist/rainfall-pitch.mjs');
const p3=new RainCanvasTiles(track2,()=>({style:{},dataset:{},getContext:()=>({setTransform(){},clearRect(){}})}));
const ts=range.acquire([0,16,32],produce,rowOf);
const a=pitchProjection([0,100],80),b=pitchProjection([30,60],80);
let paints=0;
const draw=(projection,settled,budget)=>p3.display(ts,{...allOptions,width:80,top:0,projection:{target:projection,basis:()=>projection,settled,budget}},()=>paints++);
draw(a,true,{remaining:1});assert.equal(paints,3);
draw(b,false,{remaining:1});assert.equal(paints,3);
for(const slot of p3.slots.values()){
  const transform=pitchTransform(b,slot.basis);
  for(const pitch of [30,40,60])assert(Math.abs((slot.basis.offset+slot.basis.slope*pitch)*transform.scale+transform.translate-(b.offset+b.slope*pitch))<1e-8);
}
assert.equal(draw(b,true,{remaining:1}),true);assert.equal(paints,4);
assert.equal(draw(b,true,{remaining:1}),true);assert.equal(paints,5);
assert.equal(draw(b,true,{remaining:1}),false);assert.equal(paints,6);
const actual=p3.slots.get(0).canvas;
draw(b,true,{remaining:1});assert.equal(paints,6);assert.equal(p3.slots.get(0).canvas,actual);
assert.equal(p3.allocations,3);assert.equal(p3.resizes,3);
console.log('high-water pool: 100 crossings, no reallocations after warm-up; exact reprojection and one-tile reraster budget');

// A moving camera does not change existing tile CSS transforms at all.
// A tile entering during a pan uses its own basis but maps into the same
// reference, so the parent transform places both at identical pitch x.
const stableTrack={style:{},children:[],append(c){this.children.push(c);c.remove=()=>{this.children=this.children.filter(item=>item!==c)}}};
const stable=new RainCanvasTiles(stableTrack,()=>({style:{},dataset:{},getContext:()=>({setTransform(){},clearRect(){}})}));
const ref=pitchProjection([0,100],80);
const desired=pitchProjection([30,60],80);
const sourceBasis=pitchProjection([0,160],80);
const tx=range.acquire([0,16],produce,rowOf);
let count=0;
const display=(tiles,quality,basis,settled)=>stable.display(tiles,{...allOptions,width:80,top:0,projection:{target:ref,quality,basis:()=>basis,settled,budget:{remaining:1}}},()=>count++);
display(tx,ref,ref,true);
const unchanged=stable.slots.get(16).canvas.style.transform;
display(tx,desired,sourceBasis,false);
assert.equal(count,2);assert.equal(stable.slots.get(16).canvas.style.transform,unchanged);
const ty=range.acquire([0,16,32],produce,rowOf);
display(ty,desired,sourceBasis,false);assert.equal(count,3);assert.equal(stable.slots.get(16).canvas.style.transform,unchanged);
const cameraProjection=pitchProjection([12,80],80);
const cameraTransform=pitchTransform(cameraProjection,ref);
for(const slot of stable.slots.values()){
  const map=pitchTransform(ref,slot.basis);
  const sourceX=slot.basis.offset+slot.basis.slope*48;
  const actual=(sourceX*map.scale+map.translate)*cameraTransform.scale+cameraTransform.translate;
  assert(Math.abs(actual-(cameraProjection.offset+cameraProjection.slope*48))<1e-8);
}
console.log('moving camera never repositions retained children; new tile source composes to same instantaneous x');

// Screen-space glyph rendering updates centers during camera motion, but
// reuses all backing stores and paints no static frames.
const rasterTrack={style:{},children:[],append(c){this.children.push(c);c.remove=()=>{this.children=this.children.filter(item=>item!==c)}}};
const raster=new RainCanvasTiles(rasterTrack,()=>({style:{},dataset:{},getContext:()=>({setTransform(){},clearRect(){}})}));
const rt=range.acquire([0,16],produce,rowOf);
const {rainGlyphExtent,rainGlyphCenter}=await import('../dist/rainfall-pitch.mjs');
let draws=0;
for(const interval of [[0,500],[20,50],[0,500],[40,42],[40,42]]){
  const projection=pitchProjection(interval,160);
  raster.display(rt,{...allOptions,width:160,top:0,rasterProjection:projection},(ctx,tile,p)=>{
    draws++;assert.equal(p,projection);
    for(const trigger of [false,true]){
      const e=rainGlyphExtent(p,trigger),x=rainGlyphCenter(p,45);
      assert(Math.abs((x+e)-(x-e)-p.slope*(trigger?4:3.6))<1e-8);
    }
  });
  for(const slot of raster.slots.values())assert(!slot.canvas.style.transform.includes('scaleX'));
}
assert.equal(draws,8);assert.equal(raster.allocations,2);assert.equal(raster.resizes,2);
console.log('screen-space raster: pitch-relative note widths through huge zoom changes; no backing-store churn or static repaint');


// Smooth-fast keeps the same backing pixels across arbitrarily large
// retargets, including after animation settles. Only new tiles repaint.
const ft={style:{},children:[],append(c){this.children.push(c);c.remove=()=>{this.children=this.children.filter(item=>item!==c)}}};
const fast=new RainCanvasTiles(ft,()=>({style:{},dataset:{},getContext:()=>({setTransform(){},clearRect(){}})}));
const fastRef=pitchProjection([20,100],160);
const ft1=range.acquire([0,16],produce,rowOf);
let fastPaint=0;
const fastDraw=(tiles,target)=>fast.display(tiles,{...allOptions,width:160,top:0,styleKey:'fast',projection:{target:fastRef,basis:()=>target,settled:false}},()=>fastPaint++);
fastDraw(ft1,fastRef);
const retained=fast.slots.get(16),childTransform=retained.canvas.style.transform;
for(let i=0;i<120;i++)fastDraw(ft1,pitchProjection([i%60,101+i],160));
assert.equal(fastPaint,2);
assert.equal(retained.canvas.style.transform,childTransform);
const ft2=range.acquire([16,32],produce,rowOf);
fastDraw(ft2,pitchProjection([-128,382],160));
assert.equal(fastPaint,3);assert.equal(fast.allocations,2);
assert.equal(fast.slots.get(16),retained);
const zoom=pitchTransform(pitchProjection([40,42],160),fastRef);
assert(zoom.scale>1);
const targetPitch=pitchProjection([40,42],160);
for(const slot of fast.slots.values()){
  const child=pitchTransform(fastRef,slot.basis);
  for(const trigger of [false,true]){
    const fastWidth=rainGlyphExtent(slot.basis,trigger)*2*child.scale*zoom.scale;
    assert(Math.abs(fastWidth-rainGlyphExtent(targetPitch,trigger)*2)<1e-8);
  }
}
fast.display(ft2,{...allOptions,width:160,top:0,styleKey:'accurate',rasterProjection:fastRef},()=>fastPaint++);
assert.equal(fastPaint,5);assert.equal(fast.allocations,2);
assert([...fast.slots.values()].every(x=>!x.canvas.style.transform.includes('scaleX')));
console.log('Smooth-fast: 120 retargets, zero raster work; one paint for entering tile, switch back reuses stores');
