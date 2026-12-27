import {firmwareHeader,ESP32_FAMILIES} from './player-flash-protocol.mjs';
export const CANONICAL_MANIFEST='https://kouzerumatsukite.github.io/esp32-macro-tracker/firmware/manifest.json';
export const PROFILE_MANIFEST=CANONICAL_MANIFEST.replace('manifest.json','manifest-v2.json');
export const OUTPUT_MANIFEST=CANONICAL_MANIFEST.replace('manifest.json','manifest-v3.json');
export const STEREO_MANIFEST=CANONICAL_MANIFEST.replace('manifest.json','manifest-v4.json');
export const MULTICHIP_MANIFEST=CANONICAL_MANIFEST.replace('manifest.json','manifest-v5.json');
const allowed={
  esp8266:{chip:'esp8266',file:'tracker8266.bin',profile:'amp',volume:100},
  'esp8266-buzzer':{chip:'esp8266',file:'tracker8266-buzzer.bin',profile:'buzzer',volume:250},
  esp32:{chip:'esp32',file:'tracker32.bin',profile:'standard'},
  'esp8266-i2s':{chip:'esp8266',file:'tracker8266-i2s.bin',profile:'standard',volume:100,output:'i2s'},
  'esp32-i2s':{chip:'esp32',file:'tracker32-i2s.bin',profile:'standard',volume:100,output:'i2s'},
  'esp8266-quad':{chip:'esp8266',file:'tracker8266-quad.bin',profile:'standard',volume:100,output:'stereo-pdm'},
  'esp32-stereo':{chip:'esp32',file:'tracker32-stereo.bin',profile:'standard',volume:250,output:'stereo-pdm'},
  'esp32-idac':{chip:'esp32',file:'tracker32-idac.bin',profile:'standard',volume:100,output:'idac'},
};
for(const chip of Object.keys(ESP32_FAMILIES).filter(c=>c!=='esp32')){
  const file='tracker32'+chip.slice(5);
  allowed[chip]={chip,file:file+'.bin',profile:'standard',volume:250,minSchema:5};
  allowed[chip+'-i2s']={chip,file:file+'-i2s.bin',profile:'standard',volume:100,output:'i2s',minSchema:5};
}
allowed['esp32s3-stereo']={chip:'esp32s3',file:'tracker32s3-stereo.bin',profile:'standard',volume:250,output:'stereo-pdm',minSchema:5};
export function validateManifest(raw){
  if(![1,2,3,4,5].includes(raw?.schema)||!Array.isArray(raw.firmware)||!/^[0-9a-f]{40}$/i.test(raw.commit))throw new Error('Invalid firmware manifest.');
  const ids=new Set();
  for(const f of raw.firmware){
    const spec=Object.hasOwn(allowed,f?.id)?allowed[f.id]:null;
    if(!spec||raw.schema<(spec.minSchema??1)||f.chip!==spec.chip||ids.has(f.id)||f.offset!==0||f.file!==spec.file||!Number.isSafeInteger(f.size)||f.size<=0x10000||f.size>(f.chip==='esp8266'?0x100000:0x150000)||!/^[0-9a-f]{64}$/i.test(f.sha256))throw new Error('Invalid player firmware entry.');
    if(raw.schema<3&&spec.output||raw.schema<4&&spec.output==='stereo-pdm'||raw.schema===1&&f.id==='esp8266-buzzer')throw new Error('Invalid firmware profile.');
    if(raw.schema>=2&&(f.profile!==spec.profile||f.volume!==(raw.schema>=3&&f.id==='esp32'?250:spec.volume)))throw new Error('Invalid firmware profile.');
    if(raw.schema>=3&&f.output!==(spec.output??'pdm'))throw new Error('Invalid audio output.');
    ids.add(f.id);
  }
  if(!ids.has('esp8266')||!ids.has('esp32')||ids.size!==(raw.schema===5?19:raw.schema===4?8:raw.schema===3?6:raw.schema===2?3:2)||raw.schema>=2&&!ids.has('esp8266-buzzer'))throw new Error('Manifest missing required firmware profiles.');
  return raw;
}
export function playerEntry(manifest,chip,profile='amp',output='pdm'){
  if(!manifest)return null;
  const id=output==='stereo-pdm'?(chip==='esp8266'?'esp8266-quad':(chip==='esp32'||chip==='esp32s3')?chip+'-stereo':null):output==='pdm'?(chip==='esp8266'&&profile==='buzzer'?'esp8266-buzzer':chip):output==='i2s'?chip+'-i2s':output==='idac'&&chip==='esp32'?'esp32-idac':null;
  return manifest.firmware.find(f=>f.id===id)??null;
}
export async function fetchManifest(fetcher=fetch,local=new URL('./firmware/manifest.json',location.href).href){
  const candidates=[local.replace(/manifest\.json$/,'manifest-v5.json'),MULTICHIP_MANIFEST,local.replace(/manifest\.json$/,'manifest-v4.json'),STEREO_MANIFEST,local.replace(/manifest\.json$/,'manifest-v3.json'),OUTPUT_MANIFEST,local.replace(/manifest\.json$/,'manifest-v2.json'),PROFILE_MANIFEST,local,CANONICAL_MANIFEST];
  for(const url of [...new Set(candidates)])try{const r=await fetcher(url,{cache:'no-store'});if(r.ok)return {manifest:validateManifest(await r.json()),url};}catch{}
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
