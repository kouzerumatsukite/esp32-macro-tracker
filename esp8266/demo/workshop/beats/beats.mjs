// Where the beats of the Overture are, in milliseconds: node beats.mjs > ../../overture/beats.json
// Only needed when the tempo of the song changes. It runs the song's own source with one extra line that writes the beats down.
import {readFileSync, writeFileSync, rmSync} from 'node:fs';
const dist=new URL('../../../../dist/',import.meta.url), copy=new URL('.beats-tmp.mjs',dist);
const from='level=curve(dynamics);marks.push(', source=readFileSync(new URL('small-fox-overture.mjs',dist),'utf8');
if(source.split(from).length!==2) throw Error('the song has changed: find where a part ends, and adjust `from`');
writeFileSync(copy,source.replace(from,'level=curve(dynamics);(globalThis.BEATS??=[]).push(Array.from({length:beats+1},(_,i)=>beatAt(i)));marks.push('));
try{
  (await import(copy)).smallFoxOverture();
}finally{rmSync(copy);}
// The last beat of a part is the first of the next one. A row takes 40 ticks of 1920 a second.
const rows=BEATS.flatMap((part,i)=>i<BEATS.length-1?part.slice(0,-1):part);
console.log(JSON.stringify(rows.map(row=>Math.round(row*40/1920*1000))));
