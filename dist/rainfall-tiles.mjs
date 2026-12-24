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
  if(a.tick!==b.tick||a.sequenceIndex!==b.sequenceIndex||a.row!==b.row||a.rowFrames!==b.rowFrames||
     a.frameInRow!==b.frameInRow||a.patternIndex!==b.patternIndex||a.orderIndex!==b.orderIndex)return false;
  return a.voices.every((v,i)=>{
    const other=b.voices[i];
    if(!v||!other)return v===other;
    return ['pitch','duty','volume','trigger'].every(field=>v[field]===other[field]);
  });
}
export class RainFrameTiles {
  constructor(tileRows=RAIN_TILE_ROWS) { this.tileRows=tileRows; this.tiles=new Map(); this.revision=0; }
  clear(){this.tiles.clear();this.revision++;}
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
    const keep=new Set(starts);
    for(const key of this.tiles.keys())if(!keep.has(key))this.tiles.delete(key);
    const missing=starts.filter(start=>!this.tiles.has(start));
    if(missing.length){
      const first=missing[0],last=missing.at(-1)+this.tileRows;
      const produced=produce(first,last);
      for(const start of missing)this.tiles.set(start,{start,view:[],compareView:[]});
      const missingSet=new Set(missing);
      for(const field of ['view','compareView'])for(const frame of produced[field]){
        const key=Math.floor(rowOf(frame)/this.tileRows)*this.tileRows;
        if(missingSet.has(key))this.tiles.get(key)[field].push(frame);
      }
    }
    return starts.map(start=>this.tiles.get(start));
  }
}
// This pool never needs geometry reads. Caller provides cached CSS dimensions;
// only newly visible / invalidated tiles repaint, and the strip translates.
export class RainCanvasTiles {
  constructor(track,createCanvas=()=>document.createElement('canvas')) {
    this.track=track;this.createCanvas=createCanvas;this.slots=new Map();this.free=[];this.origin=null;
    this.paints=0;
  }
  display(tiles,{width,dpr,tileHeight,stepHeight,top,styleKey},paint){
    const wanted=new Set(tiles.map(t=>t.start));
    for(const [key,slot] of this.slots)if(!wanted.has(key)){
      this.slots.delete(key);slot.canvas.remove();this.free.push(slot);
    }
    const origin=tiles[0]?.start??0;
    for(const tile of tiles){
      let slot=this.slots.get(tile.start);
      if(!slot){
        slot=this.free.pop()??{canvas:this.createCanvas()};
        this.slots.set(tile.start,slot);this.track.append(slot.canvas);
        slot.tile=null;slot.styleKey=null;slot.position=null;
        if(slot.canvas.dataset)slot.canvas.dataset.tileStart=String(tile.start);
      }
      const x=0,y=(tile.start-origin)*stepHeight;
      if(slot.position!==y){slot.canvas.style.transform='translate('+x+'px,'+y+'px)';slot.position=y;}
      if(slot.tile!==tile||slot.styleKey!==styleKey){
        const w=Math.max(1,Math.round(width*dpr)),h=Math.max(1,Math.round(tileHeight*dpr));
        if(slot.canvas.width!==w)slot.canvas.width=w;
        if(slot.canvas.height!==h)slot.canvas.height=h;
        const canvasStyle=slot.canvas.style;
        const wCss=width+'px',hCss=tileHeight+'px';
        if(canvasStyle.width!==wCss)canvasStyle.width=wCss;
        if(canvasStyle.height!==hCss)canvasStyle.height=hCss;
        const context=slot.canvas.getContext('2d');
        context.setTransform(dpr,0,0,dpr,0,0);context.clearRect(0,0,width,tileHeight);
        paint(context,tile);
        slot.tile=tile;slot.styleKey=styleKey;this.paints++;
      }
    }
    // Keep only a tiny free list, release large backing stores otherwise.
    while(this.free.length>1){const slot=this.free.pop();slot.canvas.width=1;slot.canvas.height=1;}
    const translate=(origin-top)*stepHeight;
    if(this.origin!==translate){this.track.style.transform='translate3d(0,'+translate+'px,0)';this.origin=translate;}
  }
}
