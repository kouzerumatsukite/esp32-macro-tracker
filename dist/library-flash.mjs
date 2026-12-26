import {examples,uploadedExamples} from './examples.mjs';
import {LIBRARY_START,LIBRARY_END,LIBRARY_SIZE,SONG_LIMIT} from './library-image.mjs';
import {downloadFirmware} from './player-firmware-manifest.mjs';
const $=id=>document.getElementById(id);
const all=[...examples,...uploadedExamples],selected=new Set();
let worker=null,image=null,manifest=null;const sizes=new Map();
function save(name,bytes){
 const link=document.createElement('a'),url=URL.createObjectURL(new Blob([bytes],{type:'application/octet-stream'}));
 link.href=url;link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function update(){
 const known=[...selected].every(x=>sizes.has(x)),bytes=[...selected].reduce((n,x)=>n+(sizes.get(x)??0),0);
 $('library-count').textContent=selected.size+' / '+all.length+' selected · '+(known?Math.ceil(bytes/1024)+' KiB payload / ':'')+(LIBRARY_SIZE/1024)+' KiB partition · 96 KiB/song';
 $('library-build').disabled=!selected.size||!!worker||[...selected].some(x=>(sizes.get(x)??0)>SONG_LIMIT);
 $('library-cancel').disabled=!worker;$('library-download').disabled=!image||!!worker;
}
function refreshSelection(){image=null;$('library-report').textContent='Choose songs, then build the image.';update();}
function tab(custom){
 $('tab-player').setAttribute('aria-pressed',String(!custom));$('tab-library').setAttribute('aria-pressed',String(custom));
 for(const x of document.querySelectorAll('.normal-flash-card'))x.hidden=custom;
 $('library-card').hidden=!custom;
}
$('tab-player').onclick=()=>tab(false);$('tab-library').onclick=()=>tab(true);
const list=$('library-songs');
for(const e of all){
 const label=document.createElement('label'),input=document.createElement('input'),name=document.createElement('span'),detail=document.createElement('small');
 input.type='checkbox';input.value=e.id;name.textContent=e.title;detail.textContent=e.kind;detail.dataset.id=e.id;
 label.append(input,name,detail);list.append(label);
 input.onchange=()=>{if(input.checked)selected.add(e.id);else selected.delete(e.id);refreshSelection();};
}
function setAll(on){for(const input of list.querySelectorAll('input')){input.checked=on;if(on&&!(sizes.get(input.value)>SONG_LIMIT))selected.add(input.value);else{selected.delete(input.value);input.checked=false;}}refreshSelection();}
$('library-all').onclick=()=>setAll(true);$('library-none').onclick=()=>setAll(false);
function setEditing(on){for(const input of list.querySelectorAll('input'))input.disabled=!on||sizes.get(input.value)>SONG_LIMIT;$('library-all').disabled=!on;$('library-none').disabled=!on;}
function stop(){worker?.terminate();worker=null;setEditing(true);update();}
$('library-cancel').onclick=()=>{stop();$('library-report').textContent='Cancelled.';};
$('library-build').onclick=()=>{
 if(worker||!selected.size)return;image=null;setEditing(false);
 worker=new Worker(new URL('./library-image-worker.mjs',import.meta.url),{type:'module'});update();
 const report=$('library-report');
 worker.onerror=e=>{report.textContent='Builder failed: '+e.message;stop();};
 worker.onmessage=({data:m})=>{
  if(m.type==='progress')report.textContent='Packing '+(m.done+1)+'/'+m.total+': '+m.name;
  else if(m.type==='done'){image=m.image;report.textContent=m.sizes.length+' songs · '+m.sizes.reduce((n,s)=>n+s.size,0).toLocaleString()+' packed song bytes · '+m.used.toLocaleString()+' allocated LittleFS bytes / '+image.length.toLocaleString()+' byte partition image\n'+m.sizes.map(s=>s.name+' · '+Math.ceil(s.size/1024)+' KiB').join('\n');stop();}
  else if(m.type==='error'){report.textContent=m.message;stop();}
 };
 worker.postMessage({ids:all.filter(x=>selected.has(x.id)).map(x=>x.id)});
};
$('library-download').onclick=()=>{if(image)save('tracker-songs-littlefs-0x291000.bin',image);};
async function getManifest(){
 if(manifest)return manifest;
 const urls=[new URL('./firmware/library-manifest.json',location.href).href,'https://kouzerumatsukite.github.io/esp32-macro-tracker/firmware/library-manifest.json'];
 for(const url of [...new Set(urls)])try{
  const r=await fetch(url,{cache:'no-store'});if(!r.ok)continue;
  const m=await r.json();if(m.schema!==1||m.catalogSongs!==0||m.start!==LIBRARY_START||m.end!==LIBRARY_END||!Array.isArray(m.variants)||!/^[a-f0-9]{40}$/i.test(m.commit))continue;
  manifest={m,url};return manifest;
 }catch{}
 throw new Error('Zero-catalog firmware has not been published yet.');
}
async function showSizes(){
 try{
  const {m}=await getManifest();
  if(worker||!Array.isArray(m.songs))return;
  for(const e of m.songs)if(all.some(x=>x.id===e.id)&&Number.isSafeInteger(e.size)&&e.size>0)sizes.set(e.id,e.size);
  for(const label of list.querySelectorAll('label')){
   const input=label.querySelector('input'),detail=label.querySelector('small'),n=sizes.get(input.value);
   if(!n)continue;
   detail.textContent=Math.ceil(n/1024)+' KiB'+(n>SONG_LIMIT?' (too large)':'');
   if(n>SONG_LIMIT){input.checked=false;selected.delete(input.value);input.disabled=true;}
  }
  update();
 }catch{}
}
$('library-firmware').onclick=async()=>{
 const btn=$('library-firmware'),report=$('library-firmware-status');btn.disabled=true;
 try{
  const found=await getManifest();
  const mode=$('library-output').value,entry=found.m.variants.find(v=>v.output===mode);
  if(!entry||entry.file!=='tracker32-library-'+mode+'.bin'||entry.chip!=='esp32'||!Number.isSafeInteger(entry.size)||entry.size<=0x10000||entry.size>0x150000||!/^[a-f0-9]{64}$/i.test(entry.sha256))throw new Error('Invalid library firmware entry.');
  const result=await downloadFirmware(entry,found.url,fetch,found.m.commit);
  save(entry.file,result.bytes);report.textContent='Downloaded SHA-256-verified empty-catalog firmware. Install only after backing up the board.';
 }catch(e){report.textContent=e.message;}finally{btn.disabled=false;}
};
$('library-report').textContent='Choose songs, then build the image.';update();
showSizes();
