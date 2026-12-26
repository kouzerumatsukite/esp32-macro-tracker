// Song notes: what they may contain, what they leave alone, and that the built-in ones tell the truth about their times.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {SONG_NOTES} from '../dist/song-notes.mjs';
import {readNotes,rowForTime,clock} from '../dist/notes-panel.mjs';
import {examples,uploadedExamples} from '../dist/examples.mjs';
import {projectFromJSON,starterProject,transportTimeline,engineHz,MAX_NOTES} from '../dist/engine.mjs';
import {compactProject,expandProject} from '../dist/project-file.mjs';

// Text to sections, headings and moments.
assert.deepEqual(readNotes('hello\n\n# Story\nIt is 4:00 somewhere.\r\n1:07 Paws.\n1:02:03\n12:75 no time\n#hashtag'),[
  {title:'',lines:[{text:'hello'}]},
  {title:'Story',lines:[{text:'It is 4:00 somewhere.'},{text:'Paws.',time:'1:07',seconds:67},{text:'',time:'1:02:03',seconds:3723},{text:'12:75 no time'},{text:'#hashtag'}]}]);
assert.deepEqual(readNotes(' \n\n'),[]);assert.equal(clock(67.9),'1:07');assert.equal(clock(0),'0:00');
// A part that starts at 24.6 s is written as 0:24.
const rows=[0,40,80,98.4,120].map((t,i)=>({tick:t*60/4,row:i===3?0:i}));
assert.equal(rowForTime(rows,24,60),3);assert.equal(rowForTime(rows,0,60),0);assert.equal(rowForTime(rows,999,60),4);

// Projects without notes stay exactly as they were; with notes they keep them, line breaks included.
const plain=starterProject(false);assert(!('notes' in projectFromJSON(plain))&&!('notes' in compactProject(projectFromJSON(plain))));
const told={...plain,notes:'# A\n0:01 b <i>"c"</i>\n'};
assert.equal(projectFromJSON(told).notes,told.notes);assert.equal(projectFromJSON(JSON.parse(JSON.stringify(compactProject(projectFromJSON(told))))).notes,told.notes);
assert.equal(projectFromJSON({...plain,notes:''}).notes,'');
assert.throws(()=>projectFromJSON({...plain,notes:5}));assert.throws(()=>projectFromJSON({...plain,notes:'x'.repeat(MAX_NOTES+1)}));

// Every built-in song has notes, and every moment in them is where something begins.
globalThis.fetch=async url=>({ok:true,json:async()=>JSON.parse(readFileSync(url,'utf8')),text:async()=>readFileSync(url,'utf8')});
const all=[...examples,...uploadedExamples];
assert.deepEqual(all.map(e=>e.id).filter(id=>!SONG_NOTES[id]),[]);assert.deepEqual(Object.keys(SONG_NOTES).filter(id=>!all.some(e=>e.id===id)),[]);
let moments=0;
for(const e of all){
  const text=SONG_NOTES[e.id];assert(text.length<MAX_NOTES&&!/[<>]/.test(text),e.id);
  const p=projectFromJSON(e.load?await e.load():e.create());p.playMode='song';
  const {rows,ticks}=transportTimeline(p),hz=engineHz(p),list=readNotes(text).flatMap(s=>s.lines).filter(l=>l.seconds!=null);
  list.forEach((l,i)=>{
    moments++;assert(l.text&&l.seconds*hz<ticks,e.id+' '+l.time);if(i)assert(l.seconds>list[i-1].seconds,e.id+' '+l.time);
    const to=rows[rowForTime(rows,l.seconds,hz)];
    if(!(to.row===0&&to.tick<(l.seconds+1)*hz))assert.fail(e.id+' '+l.time+' goes to row '+to.row+' at '+(to.tick/hz).toFixed(2)+' s; patterns start at '+rows.filter(r=>r.row===0&&Math.abs(r.tick/hz-l.seconds)<6).map(r=>(r.tick/hz).toFixed(2)));
  });
}
console.log('PASS: notes of '+all.length+' songs, '+moments+' moments that all start a pattern; projects without notes unchanged');
