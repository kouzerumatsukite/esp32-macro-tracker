import {examples,uploadedExamples} from './examples.mjs';
import {songFile} from './song-data.mjs';
import {openLibraryBuilder,SONG_LIMIT} from './library-image.mjs';
self.onmessage=async event=>{
 try{
  const all=[...examples,...uploadedExamples],ids=event.data.ids;
  if(!Array.isArray(ids)||!ids.length||new Set(ids).size!==ids.length||ids.length>all.length)throw new Error('Choose at least one example.');
  // Keep only one source project and one packed file resident at a time.
  const response=await fetch(new URL('./library-image.wasm',import.meta.url));
  if(!response.ok)throw new Error('LittleFS builder unavailable. Use a release with a successful library build.');
  const builder=await openLibraryBuilder(await response.arrayBuffer()),sizes=[];
  for(const id of ids){
   const e=all.find(x=>x.id===id);if(!e)throw new Error('Unknown example: '+id);
   self.postMessage({type:'progress',done:sizes.length,total:ids.length,name:e.title});
   const bytes=songFile({...await (e.create??e.load)(),name:e.title});
   if(bytes.length>SONG_LIMIT)throw new Error(e.title+' is '+Math.ceil(bytes.length/1024)+' KiB; exceeds the 96 KiB ESP32 limit.');
   builder.append(bytes);sizes.push({name:e.title,size:bytes.length});
  }
  const used=builder.used(),image=builder.finish();self.postMessage({type:'done',image,sizes,used},[image.buffer]);
 }catch(e){self.postMessage({type:'error',message:e?.message??String(e)});}
};
