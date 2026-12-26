import {pitchTransform} from './rainfall-pitch.mjs';

// Row-aligned tiles make the expensive paint independent of viewport motion.
// A fixed-size pool retains only the visible span and its adjacent tiles.
export const RAIN_TILE_ROWS = 16;
export function rainTileStarts(start, end, tileRows=RAIN_TILE_ROWS) {
  const first=Math.floor(start/tileRows)*tileRows;
  const last=Math.ceil(end/tileRows)*tileRows;
  const result=[];
  for(let row=first;row<last;row+=tileRows) result.push(row);
  return result;
}
export function rainFrameEqual(a,b) {
  if(!a||!b) return a===b;
  if(a.voices.length!==b.voices.length||a.tick!==b.tick||a.sequenceIndex!==b.sequenceIndex||a.row!==b.row||a.rowFrames!==b.rowFrames||
     a.frameInRow!==b.frameInRow||a.patternIndex!==b.patternIndex||a.orderIndex!==b.orderIndex)return false;
  return a.voices.every((v,i)=>{
    const other=b.voices[i];
    if(!v||!other)return v===other;
    return ['pitch','duty','volume','trigger','macro','step','macroHold','noiseFreq'].every(field=>v[field]===other[field]);
  });
}
// Collapse consecutive engine ticks of one held macro step, before doing
// any canvas work. The start phase distinguishes one-step looping macros
// from a continuing hold. A retrigger, pitch/volume/duty change, missing
// tick, or tile boundary always ends the rectangle.
// scale (row-scale.mjs) is only given for rows of different heights.
export function* rainNoteRuns(source,voice,tileStart,stepHeight,sequence,pitchRange=null,scale=null){
  const origin=scale?.y(tileStart);
  let run=null,lastTick=-Infinity,lastHold=-1;
  for(const frame of source){
    const sample=frame.voices[voice];
    if(!sample?.duty||sample.volume===0||(pitchRange&&(sample.pitch<pitchRange[0]||sample.pitch>pitchRange[1]))){
      if(run)yield run;
      run=null;continue;
    }
    const y=scale?scale.y(frame.sequenceIndex+frame.frameInRow/frame.rowFrames)-origin:((sequence?frame.sequenceIndex+frame.frameInRow/frame.rowFrames:frame.tick)-tileStart)*stepHeight;
    const height=scale?scale.height(frame.sequenceIndex)/frame.rowFrames:sequence?stepHeight/frame.rowFrames:stepHeight;
    const hold=sample.macroHold??0;
    const previous=run?.sample;
    if(run&&!sample.trigger&&hold>0&&hold===lastHold+1&&frame.tick===lastTick+1&&
       Math.abs(y-(run.y+run.height))<1e-6&&
       sample.macro===previous.macro&&sample.step===previous.step&&
       sample.pitch===previous.pitch&&sample.duty===previous.duty&&sample.volume===previous.volume&&sample.noiseFreq===previous.noiseFreq){
      run.height=y+height-run.y;
    }else{
      if(run)yield run;
      run={sample,y,height};
    }
    lastTick=frame.tick;lastHold=hold;
  }
  if(run)yield run;
}
export class RainFrameTiles {
  constructor(tileRows=RAIN_TILE_ROWS) { this.tileRows=tileRows; this.tiles=new Map(); this.revision=0;this.lastStarts=null;this.lastTiles=null;this.free=[]; }
  retire(tile){
    // Reuse the frame-list containers, not stale tile identities.
    tile.view.length=0;tile.compareView.length=0;
    this.free.push({view:tile.view,compareView:tile.compareView});
  }
  clear(){for(const tile of this.tiles.values())this.retire(tile);this.tiles.clear();this.lastStarts=null;this.lastTiles=null;this.revision++;}
  get(row) {return this.tiles.get(Math.floor(row/this.tileRows)*this.tileRows);}
  // Check the actual accepted tick against the forecast before keeping its pixels.
  // Edits/seeks explicitly clear the cache too.
  accept(actual, rowOf, comparing=false) {
    if(!actual)return true;
    const rows=this.get(rowOf(actual));
    if(!rows)return true;
    const entries=comparing?rows.compareView:rows.view;
    const predicted=entries[actual.tick-entries[0]?.tick];
    if(predicted?.tick===actual.tick&&!rainFrameEqual(predicted,actual)){this.clear();return false;}
    return true;
  }
  acquire(starts,produce,rowOf) {
    if(this.lastStarts&&starts.length===this.lastStarts.length&&starts.every((key,i)=>key===this.lastStarts[i]))return this.lastTiles;
    const keep=new Set(starts);
    for(const [key,tile] of this.tiles)if(!keep.has(key)){this.tiles.delete(key);this.retire(tile);}
    const missing=starts.filter(start=>!this.tiles.has(start));
    if(missing.length){
      const first=missing[0],last=missing.at(-1)+this.tileRows;
      const produced=produce(first,last);
      for(const start of missing)this.tiles.set(start,{start,...(this.free.pop()??{view:[],compareView:[]})});
      const missingSet=new Set(missing);
      for(const field of ['view','compareView'])for(const frame of produced[field]){
        const key=Math.floor(rowOf(frame)/this.tileRows)*this.tileRows;
        if(missingSet.has(key))this.tiles.get(key)[field].push(frame);
      }
    }
    this.lastStarts=starts;this.lastTiles=starts.map(start=>this.tiles.get(start));
    return this.lastTiles;
  }
}
// Slots remain mounted with their backing stores intact at the viewport's
// high-water mark. Scrolling only changes logical ownership and transforms.
export class RainCanvasTiles {
  constructor(track,createCanvas=()=>document.createElement('canvas')) {
    this.track=track;this.createCanvas=createCanvas;this.slots=new Map();this.free=[];this.origin=null;
    this.paints=0;this.allocations=0;this.resizes=0;this.pending=false;
    this.lastTiles=null;this.lastKey=null;this.lastWidth=null;this.lastDpr=null;this.lastTileHeight=null;this.lastProjection=null;this.lastQuality=null;this.lastSettled=null;this.lastCapacity=null;this.lastRasterProjection=null;
  }
  // With a scale, tiles have different heights, and scaleTop is the top of the view in its pixels.
  display(tiles,{width,dpr,tileHeight:plainHeight,stepHeight,top,styleKey,capacity=tiles.length+1,projection=null,rasterProjection=null,scale=null,scaleTop=0},paint){
    const origin=tiles[0]?.start??0, tileHeight=plainHeight;
    const translate=scale?scale.y(origin)-scaleTop:(origin-top)*stepHeight;
    if(this.origin!==translate){this.track.style.transform='translate3d(0,'+translate+'px,0)';this.origin=translate;}
    // The tile mapping target is the lane's stable reference. The camera's
    // desired projection is used only for optional settled quality refresh.
    const target=projection?.target??null,quality=projection?.quality??target;
    const settled=!!projection?.settled,oldTarget=this.lastProjection,oldQuality=this.lastQuality;
    const sameQuality=!settled||(!quality&&!oldQuality)||quality&&oldQuality&&quality.slope===oldQuality.slope;
    const sameProjection=!target&&!oldTarget||target&&oldTarget&&target.slope===oldTarget.slope&&target.offset===oldTarget.offset;
    const previousRaster=this.lastRasterProjection;
    const sameRaster=!rasterProjection&&!previousRaster||rasterProjection&&previousRaster&&rasterProjection.slope===previousRaster.slope&&rasterProjection.offset===previousRaster.offset;
    const sameTiles=this.lastTiles===tiles;
    const geometryChanged=this.lastWidth!==width||this.lastDpr!==dpr||this.lastTileHeight!==tileHeight;
    if(sameTiles&&!geometryChanged&&this.lastKey===styleKey&&sameProjection&&sameQuality&&sameRaster&&this.lastSettled===settled&&this.lastCapacity===capacity&&!this.pending)return false;
    if(!sameTiles){
      const wanted=new Set(tiles.map(t=>t.start));
      for(const [key,slot] of this.slots)if(!wanted.has(key)){
        this.slots.delete(key);slot.canvas.hidden=true;
        if(slot.canvas.dataset)delete slot.canvas.dataset.tileStart;
        slot.tile=null;slot.basis=null;slot.styleKey=null;this.free.push(slot);
      }
    }
    // Capacity depends on real viewport geometry, not how a tile boundary
    // happens to intersect it. Only shrink after a real layout contraction.
    const limit=Math.max(capacity,tiles.length);
    while(this.slots.size+this.free.length>limit&&this.free.length){
      const slot=this.free.pop();slot.canvas.remove();slot.canvas.width=1;slot.canvas.height=1;
    }
    let pending=false;
    for(const tile of tiles){
      let slot=this.slots.get(tile.start);
      if(!slot){
        slot=this.free.pop();
        if(!slot){const canvas=this.createCanvas();slot={canvas,context:canvas.getContext('2d')};this.track.append(canvas);this.allocations++;}
        this.slots.set(tile.start,slot);slot.canvas.hidden=false;
        slot.tile=null;slot.styleKey=null;slot.transform=null;slot.basis=null;
        if(slot.canvas.dataset)slot.canvas.dataset.tileStart=String(tile.start);
      }
      const tileHeight=scale?scale.y(tile.start+RAIN_TILE_ROWS)-scale.y(tile.start):plainHeight;
      // A canvas has a size limit. Notes are vertical bars, so a very high tile can do with fewer lines.
      const lines=scale?Math.min(dpr,8192/tileHeight):dpr;
      const w=Math.max(1,Math.round(width*dpr)),h=Math.max(1,Math.round(tileHeight*lines));
      const resized=slot.canvas.width!==w||slot.canvas.height!==h;
      const mustPaint=slot.tile!==tile||slot.styleKey!==styleKey||geometryChanged||resized||!sameRaster;
      let repaint=mustPaint,basis=slot.basis;
      if(projection){
        if(mustPaint)basis=projection.basis(tile);
        // Existing pixels are projected to the new axis by CSS. Refresh
        // very stretched glyphs only after motion has settled, with a shared
        // one-tile budget per visual frame across all voices.
        else if(settled){
          const ratio=quality.slope/basis.slope;
          if(ratio<.8||ratio>1.25){
            const desired=projection.basis(tile);
            if(Math.abs(desired.slope/basis.slope-1)>1e-6){
              if(projection.budget.remaining>0){projection.budget.remaining--;basis=desired;repaint=true;}
              else pending=true;
            }
          }
        }
      }
      if(repaint){
        if(resized){this.resizes++;if(slot.canvas.width!==w)slot.canvas.width=w;if(slot.canvas.height!==h)slot.canvas.height=h;}
        const cs=slot.canvas.style,wCss=width+'px',hCss=tileHeight+'px';
        if(cs.width!==wCss)cs.width=wCss;if(cs.height!==hCss)cs.height=hCss;
        const context=slot.context;
        context.setTransform(dpr,0,0,lines,0,0);context.clearRect(0,0,width,tileHeight);
        paint(context,tile,rasterProjection??basis);
        slot.tile=tile;slot.styleKey=styleKey;slot.basis=basis;this.paints++;
      }
      const y=scale?scale.y(tile.start)-scale.y(origin):(tile.start-origin)*stepHeight;
      const xform=projection?pitchTransform(target,slot.basis):null;
      const transform=xform?'translate3d('+xform.translate+'px,'+y+'px,0) scaleX('+xform.scale+')':'translate3d(0,'+y+'px,0)';
      if(slot.transform!==transform){slot.canvas.style.transform=transform;slot.transform=transform;}
    }
    this.lastTiles=tiles;this.lastKey=styleKey;this.lastWidth=width;this.lastDpr=dpr;this.lastTileHeight=tileHeight;
    this.lastRasterProjection=rasterProjection;this.lastProjection=target;this.lastQuality=quality;this.lastSettled=settled;this.lastCapacity=capacity;this.pending=pending;
    return pending;
  }
}
