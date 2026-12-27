import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {CHIP_MAGIC,SlipDecoder,slipEncode,romResponse,checksum,esp8266EraseSize,verifyTarget,firmwareHeader,RomLoader,BLOCK} from '../dist/player-flash-protocol.mjs';
import {validateManifest,fetchManifest,downloadFirmware,CANONICAL_MANIFEST,PROFILE_MANIFEST,OUTPUT_MANIFEST,STEREO_MANIFEST,MULTICHIP_MANIFEST,playerEntry} from '../dist/player-firmware-manifest.mjs';
const bytes=Uint8Array.from([1,0xc0,0xdb,2,3]),decoder=new SlipDecoder(),framed=slipEncode(bytes);
assert.deepEqual([...decoder.push(framed.slice(0,4)),...decoder.push(framed.slice(4))],[bytes]);
assert.equal(checksum(bytes),[...bytes].reduce((c,b)=>c^b,0xef));
function reply(op,chip,value=0,status=0){const len=chip==='esp32'?4:2,pkt=new Uint8Array(8+len),d=new DataView(pkt.buffer);pkt[0]=1;pkt[1]=op;d.setUint16(2,len,true);d.setUint32(4,value,true);pkt[8]=status;return pkt;}
assert.equal(romResponse(reply(10,'esp32',CHIP_MAGIC.esp32),10).value,CHIP_MAGIC.esp32);
assert.throws(()=>romResponse(reply(3,'esp8266',0,1),3,'esp8266'),/failed/);assert.throws(()=>verifyTarget('esp32','esp8266'),/mismatch/);
assert.equal(esp8266EraseSize(0,65536),32768);assert.equal(esp8266EraseSize(0,32*4096),16*4096);
function fixture(chip){const b=new Uint8Array(0x10021),at=chip==='esp32'?0x1000:0;b[at]=0xe9;b[at+1]=2;if(chip==='esp32'){b[0x8000]=0xaa;b[0x8001]=0x50;b[0x10000]=0xe9;}return b;}
assert.throws(()=>firmwareHeader(fixture('esp8266'),'esp32'),/Invalid/);
for(const chip of ['esp8266','esp32']){const data=fixture(chip),ops=[],pending=[],writes=[];
 const mock={write(frame){const [p]=new SlipDecoder().push(frame),op=p[1],body=p.subarray(8),d=new DataView(body.buffer,body.byteOffset,body.byteLength);ops.push(op);if(op===2){assert.equal(d.getUint32(12,true),0);assert.equal(d.getUint32(8,true),BLOCK);}if(op===3){assert.equal(d.getUint32(4,true),writes.length);assert.equal(new DataView(p.buffer).getUint32(4,true),checksum(body.subarray(16)));writes.push(body.subarray(16));}pending.push(reply(op,chip,op===10?CHIP_MAGIC[chip]:0));return Promise.resolve();},packet:async()=>{if(!pending.length)throw new Error('timeout');return pending.shift();},signals:async()=>{},clear:()=>{pending.length=0;},reopen:async()=>{}};
 const loader=new RomLoader(mock,{sleep:async()=>{}});assert.equal(await loader.detect(),chip);assert.ok(!ops.includes(2));
 await assert.rejects(loader.flash(fixture(chip==='esp32'?'esp8266':'esp32'),chip==='esp32'?'esp8266':'esp32'),/mismatch/);assert.ok(!ops.includes(2));
 const out=await loader.flash(data,chip);assert.equal(out.blocks,Math.ceil(data.length/BLOCK));assert.equal(writes.length,out.blocks);assert.deepEqual(Buffer.concat(writes.map(x=>Buffer.from(x))).subarray(0,data.length),Buffer.from(data));assert.equal(ops.at(-1),4);
}
const files=['esp8266','esp32'].map(chip=>{const bytes=fixture(chip);return {entry:{id:chip,chip,file:chip==='esp8266'?'tracker8266.bin':'tracker32.bin',offset:0,size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')},bytes};});
const manifest={schema:1,commit:'1'.repeat(40),firmware:files.map(f=>f.entry)};assert.equal(validateManifest(manifest),manifest);
assert.throws(()=>validateManifest({...manifest,firmware:[{...files[0].entry,file:'../other.bin'},files[1].entry]}),/Invalid/);
const urls=[];const lookup=await fetchManifest(async url=>{urls.push(url);return url===CANONICAL_MANIFEST?{ok:true,json:async()=>manifest}:{ok:false};},'https://test.invalid/firmware/manifest.json');
assert.equal(lookup.url,CANONICAL_MANIFEST);assert.equal(urls.length,10);
for(const {entry,bytes} of files){const verified=await downloadFirmware(entry,lookup.url,async url=>{assert.ok(url.includes('commit='+manifest.commit));return {ok:true,arrayBuffer:async()=>bytes.buffer};},manifest.commit);
 assert.equal(verified.verified,true);assert.deepEqual(verified.bytes,bytes);
 await assert.rejects(downloadFirmware({...entry,sha256:'0'.repeat(64)},lookup.url,async()=>({ok:true,arrayBuffer:async()=>bytes.buffer})),/SHA-256 mismatch/);
}
console.log('PASS: fragmented SLIP, wrong-chip rejection before erase, ROM blocks and checksums, image headers, manifest and SHA-256, canonical failover');

const amp={...files[0].entry,profile:'amp',volume:100},
 buzzer={...files[0].entry,id:'esp8266-buzzer',file:'tracker8266-buzzer.bin',profile:'buzzer',volume:250},
 classic={...files[1].entry,profile:'standard'};
const v2={schema:2,commit:manifest.commit,firmware:[amp,buzzer,classic]};
assert.equal(validateManifest(v2),v2);
assert.equal(playerEntry(v2,'esp8266','buzzer'),buzzer);
assert.equal(playerEntry(v2,'esp8266','amp'),amp);
assert.equal(playerEntry(manifest,'esp8266','buzzer'),null);
assert.throws(()=>validateManifest({...v2,firmware:[amp,{...buzzer,volume:100},classic]}),/Invalid/);
assert.throws(()=>validateManifest({...v2,firmware:[amp,classic]}),/missing/);
assert.throws(()=>validateManifest({...v2,firmware:[amp,{...buzzer,chip:'esp32'},classic]}),/Invalid/);
let tried=[];
const latest=await fetchManifest(async url=>{tried.push(url);return url===PROFILE_MANIFEST?{ok:true,json:async()=>v2}:{ok:false};},'https://test.invalid/firmware/manifest.json');
assert.equal(latest.manifest,v2);assert.equal(tried.length,8);
console.log('PASS: profile selection, legacy catalog compatibility, volume and chip validation');

const variants=[
 {...amp,output:'pdm'},{...buzzer,output:'pdm'},{...classic,output:'pdm',volume:250},
 {...amp,id:'esp8266-i2s',file:'tracker8266-i2s.bin',profile:'standard',output:'i2s'},
 {...classic,id:'esp32-i2s',file:'tracker32-i2s.bin',volume:100,output:'i2s'},
 {...classic,id:'esp32-idac',file:'tracker32-idac.bin',volume:100,output:'idac'}
];
const v3={schema:3,commit:manifest.commit,firmware:variants};
assert.equal(validateManifest(v3),v3);
for(const f of variants)assert.equal(playerEntry(v3,f.chip,f.profile,f.output),f);
assert.equal(playerEntry(v3,'esp8266','amp','idac'),null);
assert.throws(()=>validateManifest({...v3,firmware:variants.slice(0,-1)}),/missing/);
assert.throws(()=>validateManifest({...v3,firmware:variants.map(f=>f.id==='esp32-idac'?{...f,output:'i2s'}:f)}),/Invalid/);
const modern=await fetchManifest(async url=>url===OUTPUT_MANIFEST?{ok:true,json:async()=>v3}:{ok:false},'https://test.invalid/firmware/manifest.json');
assert.equal(modern.manifest,v3);
console.log('PASS: six output variants, v3 selection and invalid mode rejection');

const quad={...amp,id:'esp8266-quad',file:'tracker8266-quad.bin',profile:'standard',output:'stereo-pdm'}, stereo={...classic,id:'esp32-stereo',file:'tracker32-stereo.bin',volume:250,output:'stereo-pdm'};
const v4={schema:4,commit:manifest.commit,firmware:[...variants,quad,stereo]};
assert.equal(validateManifest(v4),v4);assert.equal(playerEntry(v4,'esp8266','standard','stereo-pdm'),quad);assert.equal(playerEntry(v4,'esp32','standard','stereo-pdm'),stereo);
assert.equal(playerEntry(v3,'esp8266','standard','stereo-pdm'),null);assert.throws(()=>validateManifest({...v4,firmware:v4.firmware.slice(0,-1)}),/missing/);
assert.throws(()=>validateManifest({...v4,schema:3}),/Invalid/);
const newest=await fetchManifest(async url=>url===STEREO_MANIFEST?{ok:true,json:async()=>v4}:{ok:false},'https://test.invalid/firmware/manifest.json');assert.equal(newest.manifest,v4);
console.log('PASS: v4 stereo variants, legacy manifest fallback and explicit selection');

const newChips=['esp32c3','esp32s3','esp32c6','esp32h2','esp32s2'];
const extras=newChips.flatMap(chip=>{
 const file='tracker32'+chip.slice(5);
 return [{...classic,id:chip,chip,file:file+'.bin',volume:250,output:'pdm'},{...classic,id:chip+'-i2s',chip,file:file+'-i2s.bin',volume:100,output:'i2s'}];
});
extras.push({...classic,id:'esp32s3-stereo',chip:'esp32s3',file:'tracker32s3-stereo.bin',volume:250,output:'stereo-pdm'});
const v5={schema:5,commit:manifest.commit,firmware:[...v4.firmware,...extras]};
assert.equal(validateManifest(v5),v5);
for(const f of v5.firmware)assert.equal(playerEntry(v5,f.chip,f.profile,f.output),f);
for(const chip of newChips){assert.equal(playerEntry(v4,chip),null);assert.equal(playerEntry(v5,chip,'standard','idac'),null);if(chip!=='esp32s3')assert.equal(playerEntry(v5,chip,'standard','stereo-pdm'),null);}
assert.throws(()=>validateManifest({...v5,firmware:v5.firmware.slice(0,-1)}),/missing/);
assert.throws(()=>validateManifest({...v5,firmware:v5.firmware.map(f=>f.id==='esp32c6'?{...f,chip:'esp32h2'}:f)}),/Invalid/);
assert.throws(()=>validateManifest({...v5,firmware:v5.firmware.map(f=>f.id==='esp32s3-stereo'?{...f,id:'esp32s2-stereo'}:f)}),/Invalid/);
assert.throws(()=>validateManifest({...v4,firmware:[...v4.firmware.slice(0,-1),extras[0]]}),/Invalid/);
const latestV5=await fetchManifest(async url=>url===MULTICHIP_MANIFEST?{ok:true,json:async()=>v5}:{ok:false},'https://test.invalid/firmware/manifest.json');assert.equal(latestV5.manifest,v5);
const fallback=await fetchManifest(async url=>url===MULTICHIP_MANIFEST?{ok:true,json:async()=>({...v5,firmware:v5.firmware.slice(0,-1)})}:url===STEREO_MANIFEST?{ok:true,json:async()=>v4}:{ok:false},'https://test.invalid/firmware/manifest.json');assert.equal(fallback.manifest,v4);
console.log('PASS: v5 all 19 variants, chip/output selection, malformed v5 rejection and v4 fallback');
