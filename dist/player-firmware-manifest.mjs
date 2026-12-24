import {firmwareHeader} from './player-flash-protocol.mjs';
export const CANONICAL_MANIFEST='https://kouzerumatsukite.github.io/esp32-macro-tracker/firmware/manifest.json';
export function validateManifest(raw){
  if(raw?.schema!==1||!Array.isArray(raw.firmware)||!/^[0-9a-f]{40}$/i.test(raw.commit))throw new Error('Invalid firmware manifest.');
  const ids=new Set();
  for(const f of raw.firmware){
    if(!f||!['esp8266','esp32'].includes(f.chip)||f.id!==f.chip||ids.has(f.id)||f.offset!==0||f.file!==({esp8266:'tracker8266.bin',esp32:'tracker32.bin'})[f.chip]||!Number.isSafeInteger(f.size)||f.size<=0x10000||f.size>(f.chip==='esp8266'?0x100000:0x150000)||!/^[0-9a-f]{64}$/i.test(f.sha256))throw new Error('Invalid player firmware entry.');
    ids.add(f.id);
  }
  if(ids.size!==2)throw new Error('Manifest must contain both player targets.');
  return raw;
}
export async function fetchManifest(fetcher=fetch,local=new URL('./firmware/manifest.json',location.href).href){
  for(const url of [...new Set([local,CANONICAL_MANIFEST])])try{const r=await fetcher(url,{cache:'no-store'});if(r.ok)return {manifest:validateManifest(await r.json()),url};}catch{}
  throw new Error('No successful firmware build is available yet. You can still load your own merged .bin.');
}
export async function downloadFirmware(entry,manifestUrl,fetcher=fetch,commit=null){
  const url=new URL(entry.file,manifestUrl);if(commit)url.searchParams.set('commit',commit);
  const r=await fetcher(url.href,{cache:'no-store'});if(!r.ok)throw new Error('Firmware download failed: HTTP '+r.status);
  const bytes=new Uint8Array(await r.arrayBuffer());if(bytes.byteLength!==entry.size)throw new Error('Firmware size differs from manifest.');
  if(!globalThis.crypto?.subtle)throw new Error('SHA-256 unavailable. Use an HTTPS browser.');
  const hex=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),v=>v.toString(16).padStart(2,'0')).join('');
  if(hex!==entry.sha256.toLowerCase())throw new Error('Firmware SHA-256 mismatch. Nothing was written.');
  firmwareHeader(bytes,entry.chip);return {bytes,verified:true};
}
