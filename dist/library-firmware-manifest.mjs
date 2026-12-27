// Shared, exact-chip catalog for the custom-library page and release generator.
import {ESP32_FAMILIES} from './player-flash-protocol.mjs';
import {LIBRARY_START,LIBRARY_END} from './library-image.mjs';
export const libraryTargets=Object.keys(ESP32_FAMILIES).flatMap(chip=>{
 const modes=['pdm','i2s'];
 if(chip==='esp32'||chip==='esp32s3')modes.push('stereo-pdm');
 if(chip==='esp32')modes.push('idac');
 return modes.map(output=>({chip,output,file:'tracker32'+chip.slice(5)+'-library-'+output+'.bin'}));
});
export function validateLibraryManifest(m){
 if(![1,2].includes(m?.schema)||m.catalogSongs!==0||m.start!==LIBRARY_START||m.end!==LIBRARY_END||!Array.isArray(m.variants)||!/^[0-9a-f]{40}$/i.test(m.commit))throw new Error('Invalid library manifest.');
 const expected=m.schema===1?libraryTargets.filter(v=>v.chip==='esp32'):libraryTargets;
 const seen=new Set();
 for(const v of m.variants){
  const key=v?.chip+':'+v?.output,spec=expected.find(e=>e.chip===v?.chip&&e.output===v?.output);
  if(!spec||seen.has(key)||v.file!==spec.file||!Number.isSafeInteger(v.size)||v.size<=0x10000||v.size>0x150000||!/^[0-9a-f]{64}$/i.test(v.sha256))throw new Error('Invalid library firmware entry.');
  seen.add(key);
 }
 if(seen.size!==expected.length)throw new Error('Incomplete library manifest.');
 return m;
}
export function libraryEntry(m,chip,output){return m?.variants.find(v=>v.chip===chip&&v.output===output)??null;}
export async function fetchLibraryManifest(fetcher=fetch,local=new URL('./firmware/library-manifest.json',location.href).href){
 const canonical='https://kouzerumatsukite.github.io/esp32-macro-tracker/firmware/library-manifest.json';
 const urls=[local.replace(/library-manifest\.json$/,'library-manifest-v2.json'),canonical.replace(/library-manifest\.json$/,'library-manifest-v2.json'),local,canonical];
 for(const url of new Set(urls))try{const r=await fetcher(url,{cache:'no-store'});if(!r.ok)continue;const m=validateLibraryManifest(await r.json());return {m,url};}catch{}
 throw new Error('Zero-catalog firmware has not been published yet.');
}
