// The squeezed song data of the chip player, unpacked again here. esp8266/tests/player.mjs does the same with player.c.
import assert from 'node:assert/strict';
import * as S from '../dist/squeeze.mjs';
import {songFile,songFileSum,SONG_FILE_HEADER} from '../dist/song-data.mjs';
import {packSong,builtInSongs} from '../esp8266/tools/songs-to-c.mjs';
import {blankMacro,starterProject,resizeProjectVoices,blankPattern} from '../dist/engine.mjs';

const codes=new Set(), signed=n=>(n+128&255)-128;
function curve(bytes,count){
  let at=0,table=null,value=bytes[at++],left=0,seg=null,held=false;const out=[],emit=()=>out.push(table?table[value]:value);
  if(bytes[at]>>3===S.TABLE){codes.add('table');table=bytes.slice(at+2,at+2+bytes[at+1]);at+=2+table.length;}
  for(emit();out.length<count;emit()){
    if(held)continue;
    if(!left){
      const start=at,head=bytes[at++],code=head>>3,length=head&7;codes.add(code);
      if(code===S.END){codes.add('end '+length);if(!length){held=true;continue;}value=bytes[at];at=start-(bytes[at+1]|(length===2?bytes[at+2]<<8:0));continue;}
      if(!length)codes.add('long');left=length?S.LENGTHS[length]:bytes[at++]+1;
      let bits=0,low=0,plain=false;
      if(code>=S.SMALL)[bits,low]=S.SMALL_STEPS[code-S.SMALL];else if(code===S.RAW){bits=8;plain=true;}
      else if(code){low=signed(bytes[at++]);if(code>S.PLAIN){bits=code-S.PLAIN;plain=true;}else bits=code-S.DELTA;}
      seg={bits,low,plain,data:at,k:0};at+=Math.ceil(left*bits/8);
    }
    let n=0;for(let b=0;b<seg.bits;b++){const i=seg.k*seg.bits+b;n|=(bytes[seg.data+(i>>3)]>>(i&7)&1)<<b;}
    seg.k++;left--;value=(seg.plain?0:value)+n+seg.low&255;
  }
  return out;
}
let seed=5;const random=n=>(seed=(seed*1103515245+12345)%2147483648)/2147483648*n|0;
function check(list,loop,label){
  const want=Array.from({length:list.length*2+600},(_,i)=>list[i<list.length?i:loop+(i-loop)%(list.length-loop)]),packed=S.packCurve(list,loop);
  if('constant' in packed)return assert(want.every(v=>v===packed.constant),label);
  assert.deepEqual(curve(packed.bytes,want.length),want,label);assert(packed.bytes.every(n=>n>=0&&n<256));return packed.bytes.length;
}
// Curves of every kind, with loops everywhere.
for(let i=0;i<1500;i++){
  const n=1+random(256),kind=i%12,a=random(256),b=1+random(1<<random(9)),c=1+random(40),v=[];
  for(let k=0;k<n;k++)v.push([()=>a,()=>random(256),()=>255*Math.exp(-k/c),()=>a+k*b,()=>a+random(b),()=>k?v[k-1]+random(b)-(b>>1):a,()=>[a,b,c,a^255][k*7%4],()=>k%c<2?random(256):v[k-1]??a,
    ()=>k<c?a:b,()=>128+100*Math.sin(k/c),()=>[a,b,c,7,99,200,33,54,180][random(9)],()=>k&&k%c?v[k-1]-random(3):a][kind]()&255);
  check(v,random(n),'curve '+i);check(v,n-1,'held curve '+i);
}
for(const [bits,low] of S.SMALL_STEPS){const v=[128];for(let k=0;k<200;k++)v.push(v[k]+low+random(1<<bits)&255);check(v,200,'small '+bits+' '+low);check(v,3,'small loop');}
check(Array.from({length:256},()=>random(256)),0,'a loop of more than 255 bytes');
for(let code=0;code<=31;code++)assert(codes.has(code===S.TABLE?'table':code),'code '+code+' is never used');
for(const kind of ['long','end 0','end 1','end 2'])assert(codes.has(kind),kind);
assert(check(Array.from({length:256},(_,i)=>255-i),255,'ramp')<6);assert(check(Array.from({length:200},(_,i)=>i%2*90),0,'square')<12);

// Notes: what the tokens say is what the rows say, also through borrowed phrases and long rests.
const kinds=new Set();
function rows(bytes,at,count,voices){
  const out=[],state=Array.from({length:voices},()=>({}));let empty=0,back=null,left=0;
  const next=()=>{for(;;){if(back!==null&&!left--){at=back;back=null;}const head=bytes[at++];if(head!==(S.OTHER<<5|S.BORROW))return head;assert(back===null,'a borrowed phrase never borrows');kinds.add('borrow');back=at+3;left=bytes[at+2]+1;at=bytes[at]|bytes[at+1]<<8;}};
  while(out.length<count){
    const row=Array(voices).fill(null);out.push(row);if(empty){empty--;continue;}
    for(;;){const head=next(),kind=head>>5;kinds.add(kind);
      if(kind===S.OTHER){empty=(head&31)===S.LONG_REST?(kinds.add('long rest'),bytes[at++]):(head&31)-1;break;}
      const v=state[head&15],cell=row[head&15]??={base:null,macro:null,volume:null};
      if(kind<=S.TRIGGER)v.macro=bytes[at++];if(kind!==S.AGAIN&&kind!==S.VOLUME)v.base=bytes[at++];if([S.TRIGGER_ALL,S.AGAIN_BASE_VOLUME,S.VOLUME].includes(kind))v.volume=bytes[at++];
      if(kind<=S.AGAIN){cell.macro=v.macro;cell.base=v.base;}else if(kind===S.BASE)cell.base=v.base;cell.now=v.volume;
      if(head&16)break;}
  }
  return out;
}
const p=resizeProjectVoices(starterProject(false),16);p.patterns=[];
for(let i=0;i<14;i++){const q=blankPattern('N'+i,1+random(256),16);q.rows.forEach((row,r)=>{for(let v=0;v<16;v++)if(!random(i%3===1?90:12))row[v]=[()=>({base:random(256),macro:random(4)}),()=>({base:60,macro:1,volume:random(3)}),()=>({base:random(9),macro:null}),()=>({base:null,macro:null,volume:random(16)}),()=>({base:5,macro:null,volume:9})][random(5)]();});p.patterns.push(q);}
p.patterns[5]=structuredClone(p.patterns[2]);p.patterns[7].rows=p.patterns[7].rows.map((row,r)=>p.patterns[4].rows[r]?structuredClone(p.patterns[4].rows[r]):row);p.patterns[9]=blankPattern('Long rest',256,16);p.patterns[9].rows[200][3]={base:9,macro:2};
const tokens=p.patterns.map(q=>S.noteTokens(q.rows)),packed=S.packNotes(tokens);
p.patterns.forEach((q,i)=>{
  const got=rows(packed.bytes,packed.starts[i],q.rows.length,16),volume=[],sounding=[];
  q.rows.forEach((row,r)=>row.forEach((cell,v)=>{const g=got[r][v];
    assert.equal(g?.macro??null,cell?.macro??null,[i,r,v].join());assert.equal(g?.base??null,cell?.base??null,[i,r,v].join());
    if(cell?.volume!=null)volume[v]=cell.volume;if(g?.now!==undefined)sounding[v]=g.now;assert.equal(sounding[v],volume[v],'volume '+[i,r,v].join());}));
});
for(const kind of [0,1,2,3,4,5,6,7,'borrow','long rest'])assert(kinds.has(kind),'note kind '+kind);
assert(packed.bytes.length<tokens.flat().reduce((n,t)=>n+t.length,0));

let size=0,plain=0;
for(const song of await builtInSongs()){const q=packSong(song);size+=q.size;assert.equal(q.words.length*4,q.size);plain+=q.song.macros.reduce((n,m)=>n+m.loopend*4,0);}
assert(size<400000&&size<plain*.7,size+' bytes');
// A song file (.esptb) is the same words behind a header. esp8266/tests/files.mjs reads such files from LittleFS with files.c.
for(const [name,words] of [['Four',1],['Büro — 5',2]]){
  const song={...starterProject(false),name},file=songFile(song),view=new DataView(file.buffer),w=Array.from({length:file.length/4},(_,i)=>view.getUint32(i*4,true)),q=packSong(song);
  assert.equal(String.fromCharCode(...file.slice(0,4)),'ESPT');assert.equal(w[2],w.length);assert.equal(w[3],songFileSum(w.slice(4)));
  assert.deepEqual(w.slice(SONG_FILE_HEADER,SONG_FILE_HEADER+q.words.length),q.words);assert.deepEqual(w.slice(16,18),q.levels.map(l=>l.unit));
  const text=file.slice((SONG_FILE_HEADER+w[22])*4);assert.equal(text.at(-1),0);assert.equal(text.length,words*4+4);
  assert.equal(String.fromCharCode(...text).replace(/\0+$/,''),name.replace('ü','?').replace('—','-'));
}
// Long macro or wide bank uses v3, retaining the explicit counts in v2/v3.
{const song=starterProject(false);song.macros=Array.from({length:257},(_,i)=>blankMacro('M'+i,4));const w=new Uint32Array(songFile(song).buffer);
 assert.equal(w[1],3);assert.equal(w[23]&65535,257);assert.equal(w[23]>>>31,1);
 const few=new Uint32Array(songFile(starterProject(false)).buffer);assert.equal(few[1],2);assert.equal(few[23]>>>31,0);
 assert.deepEqual(S.noteTokens([[{base:7,macro:260,volume:3}],[{base:7,macro:1}]],true).map(t=>t.slice(1)),[[4,1,7,3],[1,0,7]]);
 const long=Array.from({length:16384},(_,i)=>random(4)*50);check(long,9000,'a macro of 16384 steps');
}
console.log('PASS: every code of the squeezed curves and notes, loops, tables, borrowed phrases; built-in songs '+size.toLocaleString('en')+' bytes');
