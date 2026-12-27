import assert from 'node:assert/strict';
import test from 'node:test';
import {libraryTargets,libraryEntry,validateLibraryManifest,fetchLibraryManifest} from '../dist/library-firmware-manifest.mjs';
import {LIBRARY_START,LIBRARY_END} from '../dist/library-image.mjs';
import {multichipTargets,verifyPlayerImage} from '../tools/player-manifest.mjs';
import {family,assemble} from '../esp32/tools/merge-image.mjs';
import {readFileSync} from 'node:fs';
const manifest={schema:2,commit:'c'.repeat(40),catalogSongs:0,start:LIBRARY_START,end:LIBRARY_END,variants:libraryTargets.map(x=>({...x,size:0x20000,sha256:'a'.repeat(64)})),songs:[]};
test('all 15 library variants match supported ESP32 catalog output pairs',()=>{
 assert.equal(libraryTargets.length,15);
 assert.deepEqual(new Set(libraryTargets.map(v=>v.chip+':'+v.output)),new Set(multichipTargets.filter(v=>v.chip!=='esp8266').map(v=>v.chip+':'+v.output)));
 validateLibraryManifest(manifest);
 for(const t of libraryTargets)assert.equal(libraryEntry(manifest,t.chip,t.output).file,t.file);
 assert.equal(libraryEntry(manifest,'esp32c3','idac'),null);assert.equal(libraryEntry(manifest,'esp8266','pdm'),null);
 for(const change of [m=>m.variants.pop(),m=>m.variants[0].file='../wrong.bin',m=>m.variants[0].chip='esp32s3',m=>m.variants[1]=m.variants[0],m=>m.end--,m=>m.catalogSongs++]){
  const bad=structuredClone(manifest);change(bad);assert.throws(()=>validateLibraryManifest(bad));
 }
});
test('library manifest prefers complete v2 and falls back to classic-only v1',async()=>{
 const legacy={...manifest,schema:1,variants:manifest.variants.filter(v=>v.chip==='esp32')};validateLibraryManifest(legacy);
 assert.equal(libraryEntry(legacy,'esp32s3','pdm'),null);
 const local='https://test.invalid/firmware/library-manifest.json';
 const v2=await fetchLibraryManifest(async url=>({ok:true,json:async()=>manifest}),local);
 assert.equal(v2.m.schema,2);assert.match(v2.url,/library-manifest-v2\.json$/);
 const v1=await fetchLibraryManifest(async url=>({ok:!url.includes('-v2'),json:async()=>legacy}),local);
 assert.equal(v1.m.schema,1);assert.equal(v1.url,local);
});
test('exact chip and partition validation of library images (structural fixtures only)',()=>{
 const read=n=>readFileSync(new URL('../esp32/boot/'+n,import.meta.url));
 for(const [chip,f] of Object.entries(family)){
  const boot=read(f.boot),image=assemble(chip,boot,read('partitions.bin'),read('boot_app0.bin'),boot);
  verifyPlayerImage(chip,image);
  for(const other of Object.keys(family).filter(c=>c!==chip))assert.throws(()=>verifyPlayerImage(other,image));
  image[0x8000+4]^=1;assert.throws(()=>verifyPlayerImage(chip,image));
 }
});
