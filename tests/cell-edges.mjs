// Moving the line between two cells: no note may be lost, reordered or change another voice.
import assert from 'node:assert/strict';
import {cellEdge,voiceCells,mergeCells,tidyMerges} from '../dist/cell-merges.mjs';

const make=(text,merged)=>{
  const p={rows:[...text].map((c,i)=>[c==='.'?null:{base:c},i%3?null:{base:i}])};
  if(merged)mergeCells(p,0,0,p.rows.length,true);mergeCells(p,1,0,p.rows.length,true);return p;
};
// A letter is a note, "-" the rest of its cell, "_" an empty merged cell, "." a loose empty row.
const show=p=>{const out=Array(p.rows.length).fill('.');for(const c of voiceCells(p,0))for(let i=0;i<c.rows;i++)out[c.row+i]=c.event?(i?'-':c.event.base):'_';return out.join('');};
const drag=(text,merged,row,to,along)=>{const p=make(text,merged),edge=cellEdge(p,0,row,along);if(!edge)return null;edge.move(to);return show(p);};

// Merged cells: the note starts elsewhere and ends where it did.
assert.equal(show(make('A...B...C',true)),'A---B---C');
assert.equal(drag('A...B...C',true,4,6),'A-----B-C');
assert.equal(drag('A...B...C',true,4,2),'A-B-----C');
assert.equal(drag('A...B...C',true,4,0),'AB------C');assert.equal(drag('A...B...C',true,4,99),'A------BC');
assert.equal(drag('A...B...C',true,8,5),'A---BC---');              // a single cell grows upwards
assert.equal(drag('A...B...C',true,8,9),'A---B---C');              // and has nowhere to go down
assert.equal(drag('A...B...C',true,2,4),null);                     // inside a cell is no line
assert.equal(drag('A...B...C',true,0,2),'__A-B---C');              // the first note later, and back again
{const p=make('A...B...C',true);cellEdge(p,0,0).move(3);assert.equal(show(p),'___AB---C');cellEdge(p,0,3).move(0);assert.equal(show(p),'A---B---C');}
// Along: everything after it keeps its length.
assert.equal(drag('A...B...C...',true,4,6,true),'A-----B---C-');
assert.equal(drag('A...B...C...',true,4,2,true),'A-B---C-----');
assert.equal(drag('A...B...C...',true,0,1,true),'.A---B---C--');assert.equal(drag('A...B...C...',true,0,99,true),'___A---B---C');
// Plain notes: just the note moves, a lower line makes the cell longer.
assert.equal(drag('A...B...C',false,4,6),'A.....B.C');assert.equal(drag('A...B...C',false,4,1),'AB......C');
assert.equal(drag('A...B...C',false,1,3),'A--.B...C');assert.equal(drag('A...B...C',false,1,99),'A---B...C');
assert.equal(drag('AB..C',false,1,3),'A..BC');assert.equal(drag('A...B...C..',false,4,5,true),'A....B...C.');
assert.equal(cellEdge(make('A...B',false),0,2),null);assert.equal(cellEdge(make('A...B',true),0,5),null);

let seed=7;const random=n=>(seed=(seed*1103515245+12345)&0x7fffffff)%n;
for(let i=0;i<20000;i++){
  const length=1+random(14),text=Array.from({length},()=>random(3)?'.':String.fromCharCode(65+random(26))).join(''),p=make(text,false);
  if(random(2)){const a=random(length);mergeCells(p,0,a,1+random(length-a),true);}
  const row=random(length),along=Boolean(random(2)),edge=cellEdge(p,0,row,along);
  if(!edge)continue;
  const events=q=>q.rows.map(r=>r[0]?.base).filter(Boolean).join(''),other=q=>JSON.stringify([q.rows.map(r=>r[1]),q.merges?.filter(m=>m[1])]);
  const before=events(p),rest=other(p),view=show(p);
  assert(edge.min<=row&&edge.max>=row,view+' '+row+' '+edge.min+' '+edge.max);
  const q=structuredClone(p);cellEdge(q,0,row,along).move(row);assert.equal(show(q),view,'no move, no change');
  const to=edge.move(random(length+4)-2);
  assert.equal(events(p),before,view+' '+row+' → '+to);assert.equal(other(p),rest);
  const merges=JSON.stringify(p.merges);tidyMerges(p);assert.equal(JSON.stringify(p.merges),merges,'merges are tidy');
  if(edge.event)assert.equal(p.rows[to][0],edge.event);
}
console.log('PASS: the line between cells moves notes without losing, reordering or touching anything else');
