import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { makePlayerManifest, verifyPlayerImage, multichipTargets } from '../tools/player-manifest.mjs';

import { assemble, family } from '../esp32/tools/merge-image.mjs';

const commit = 'a'.repeat(40);
const readBoot = name => readFileSync(new URL('../esp32/boot/'+name, import.meta.url));
const chipFixture = chip => {
  // Correct chip ID, checksum and offsets using checked-in bootloader bytes
  // as a structural test stand-in; never treat these as flashable players.
  const boot = readBoot(family[chip].boot);
  return assemble(chip,boot,readBoot('partitions.bin'),readBoot('boot_app0.bin'),boot);
};
function images() {
  // Structural fixtures, intentionally not executable tracker firmware.
  const esp8266 = Buffer.alloc(0x10010, 0xff);
  esp8266[0] = 0xe9;
  const esp32 = chipFixture('esp32');
  return { esp8266, esp32 };
}
test('player manifest includes both canonical images, addresses, hashes and source commit', () => {
  const dir = mkdtempSync(join(tmpdir(), 'player-manifest-'));
  try {
    const {esp8266, esp32} = images();
    writeFileSync(join(dir, 'tracker8266.bin'), esp8266);
    writeFileSync(join(dir, 'tracker32.bin'), esp32);
    const m = makePlayerManifest(dir, commit);
    assert.deepEqual([m.schema, m.commit], [1, commit]);
    assert.deepEqual(m.firmware.map(x => [x.id, x.chip, x.offset, x.file, x.size, x.sha256]), [
      ['esp8266', 'esp8266', 0, 'tracker8266.bin', esp8266.length, createHash('sha256').update(esp8266).digest('hex')],
      ['esp32', 'esp32', 0, 'tracker32.bin', esp32.length, createHash('sha256').update(esp32).digest('hex')],
    ]);
    assert.throws(() => makePlayerManifest(dir, 'bad'));
    rmSync(join(dir, 'tracker32.bin'));
    assert.throws(() => makePlayerManifest(dir, commit), /ENOENT/);
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});
test('wrong chip, truncated or oversized image fails manifest generation', () => {
  const {esp8266, esp32} = images();
  assert.throws(() => verifyPlayerImage('esp8266', esp32));
  assert.throws(() => verifyPlayerImage('esp32', esp8266));
  assert.throws(() => verifyPlayerImage('esp8266', Buffer.alloc(0x10000)));
  assert.throws(() => verifyPlayerImage('esp32', Buffer.alloc(0x150001)));
  esp32.writeUInt16LE(2, 0x10000 + 12); // S2 image in classic ESP32 package
  assert.throws(() => verifyPlayerImage('esp32', esp32));
});

test('v2 requires two ESP8266 profiles and one ESP32 image',()=>{
 const dir=mkdtempSync(join(tmpdir(),'player-profiles-'));
 try{
  const {esp8266,esp32}=images();
  writeFileSync(join(dir,'tracker8266.bin'),esp8266);
  writeFileSync(join(dir,'tracker32.bin'),esp32);
  assert.throws(()=>makePlayerManifest(dir,commit,true),/ENOENT/);
  const buzzer=Buffer.from(esp8266);buzzer[32]=250;
  writeFileSync(join(dir,'tracker8266-buzzer.bin'),buzzer);
  const m=makePlayerManifest(dir,commit,true);
  assert.equal(m.schema,2);
  assert.deepEqual(m.firmware.map(f=>[f.id,f.chip,f.profile,f.volume]),
    [['esp8266','esp8266','amp',100],['esp8266-buzzer','esp8266','buzzer',250],['esp32','esp32','standard',undefined]]);
  assert.notEqual(m.firmware[0].sha256,m.firmware[1].sha256);
  assert.equal(makePlayerManifest(dir,commit).firmware.length,2);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('v3 requires all six build artifacts',()=>{
 const dir=mkdtempSync(join(tmpdir(),'player-outputs-'));
 try{
  const {esp8266,esp32}=images();
  for(const [file,bytes] of [['tracker8266.bin',esp8266],['tracker8266-buzzer.bin',esp8266],['tracker8266-i2s.bin',esp8266],['tracker32.bin',esp32],['tracker32-i2s.bin',esp32]])writeFileSync(join(dir,file),bytes);
  assert.throws(()=>makePlayerManifest(dir,commit,3),/ENOENT/);
  writeFileSync(join(dir,'tracker32-idac.bin'),esp32);
  const m=makePlayerManifest(dir,commit,3);assert.equal(m.schema,3);
  assert.deepEqual(m.firmware.map(f=>[f.id,f.output,f.volume]),[['esp8266','pdm',100],['esp8266-buzzer','pdm',250],['esp32','pdm',250],['esp8266-i2s','i2s',100],['esp32-i2s','i2s',100],['esp32-idac','idac',100]]);
  assert.equal(makePlayerManifest(dir,commit,true).firmware.length,3);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('v4 requires eight player images and retains v3 compatibility',()=>{
 const dir=mkdtempSync(join(tmpdir(),'player-stereo-'));
 try{const {esp8266,esp32}=images();for(const [file,bytes] of [['tracker8266.bin',esp8266],['tracker8266-buzzer.bin',esp8266],['tracker8266-i2s.bin',esp8266],['tracker32.bin',esp32],['tracker32-i2s.bin',esp32],['tracker32-idac.bin',esp32],['tracker8266-quad.bin',esp8266]])writeFileSync(join(dir,file),bytes);
 assert.throws(()=>makePlayerManifest(dir,commit,4),/ENOENT/);writeFileSync(join(dir,'tracker32-stereo.bin'),esp32);const m=makePlayerManifest(dir,commit,4);assert.equal(m.schema,4);assert.equal(m.firmware.length,8);assert.deepEqual(m.firmware.slice(-2).map(f=>[f.id,f.output,f.volume]),[['esp8266-quad','stereo-pdm',100],['esp32-stereo','stereo-pdm',250]]);assert.equal(makePlayerManifest(dir,commit,3).firmware.length,6);
 }finally{rmSync(dir,{recursive:true,force:true});}
});

test('v5 expands to nineteen exact-chip artifacts while retaining v1-v4 manifests',()=>{
 const dir=mkdtempSync(join(tmpdir(),'player-multichip-'));
 try {
  const {esp8266}=images();
  for(const target of multichipTargets.slice(0,-1))
    writeFileSync(join(dir,target.file),target.chip==='esp8266'?esp8266:chipFixture(target.chip));
  assert.throws(()=>makePlayerManifest(dir,commit,5),/ENOENT/);
  const last=multichipTargets.at(-1);
  writeFileSync(join(dir,last.file),chipFixture(last.chip));
  const m=makePlayerManifest(dir,commit,5);
  assert.equal(m.schema,5);
  assert.equal(m.commit,commit);
  assert.equal(m.firmware.length,19);
  assert.equal(new Set(m.firmware.map(f=>f.id)).size,19);
  assert.equal(new Set(m.firmware.map(f=>f.file)).size,19);
  assert.deepEqual(m.firmware.slice(8).map(f=>[f.id,f.chip,f.file,f.output,f.volume]),[
    ['esp32c3','esp32c3','tracker32c3.bin','pdm',250],
    ['esp32c3-i2s','esp32c3','tracker32c3-i2s.bin','i2s',100],
    ['esp32s3','esp32s3','tracker32s3.bin','pdm',250],
    ['esp32s3-i2s','esp32s3','tracker32s3-i2s.bin','i2s',100],
    ['esp32s3-stereo','esp32s3','tracker32s3-stereo.bin','stereo-pdm',250],
    ['esp32c6','esp32c6','tracker32c6.bin','pdm',250],
    ['esp32c6-i2s','esp32c6','tracker32c6-i2s.bin','i2s',100],
    ['esp32h2','esp32h2','tracker32h2.bin','pdm',250],
    ['esp32h2-i2s','esp32h2','tracker32h2-i2s.bin','i2s',100],
    ['esp32s2','esp32s2','tracker32s2.bin','pdm',250],
    ['esp32s2-i2s','esp32s2','tracker32s2-i2s.bin','i2s',100],
  ]);
  for(const f of m.firmware) {
    const bytes=readFileSync(join(dir,f.file));
    assert.equal(f.offset,0);
    assert.equal(f.size,bytes.length);
    assert.equal(f.sha256,createHash('sha256').update(bytes).digest('hex'));
  }
  assert.deepEqual(makePlayerManifest(dir,commit,4).firmware,m.firmware.slice(0,8));
  assert.equal(makePlayerManifest(dir,commit,3).firmware.length,6);
  assert.equal(makePlayerManifest(dir,commit,true).firmware.length,3);
  assert.equal(makePlayerManifest(dir,commit).firmware.length,2);
  writeFileSync(join(dir,'tracker32s2-i2s.bin'),chipFixture('esp32c3'));
  assert.throws(()=>makePlayerManifest(dir,commit,5),/Invalid esp32s2/);
 } finally {rmSync(dir,{recursive:true,force:true});}
});

test('new chip merged images reject other families, wrong boot offset, changed partition or damaged app',()=>{
 for(const [chip,f] of Object.entries(family)){
  const bytes=chipFixture(chip);
  assert.doesNotThrow(()=>verifyPlayerImage(chip,bytes));
  for(const other of ['esp8266',...Object.keys(family).filter(x=>x!==chip)])
    assert.throws(()=>verifyPlayerImage(other,bytes));
  const partition=Buffer.from(bytes);partition[0x8000+8]^=1;
  assert.throws(()=>verifyPlayerImage(chip,partition));
  const app=Buffer.from(bytes);app.writeUInt16LE(f.id^1,0x1000c);
  assert.throws(()=>verifyPlayerImage(chip,app),/chip ID/);
  const badApp=Buffer.from(bytes);badApp[0x10020]^=1;
  assert.throws(()=>verifyPlayerImage(chip,badApp),/checksum|Truncated/);
  const wrongStart=Buffer.from(bytes);
  wrongStart[f.start]=255;
  assert.throws(()=>verifyPlayerImage(chip,wrongStart));
  assert.throws(()=>verifyPlayerImage(chip,bytes.subarray(0,0x10010)));
 }
});

test('production schema five target list matches browser selectors exactly', async()=>{
 const {multichipTargets}=await import('../tools/player-manifest.mjs');
 const {validateManifest,playerEntry}=await import('../dist/player-firmware-manifest.mjs');
 const m={schema:5,commit,firmware:multichipTargets.map(f=>({...f,size:0x12000,sha256:'b'.repeat(64)}))};
 validateManifest(m);
 for(const f of m.firmware)assert.equal(playerEntry(m,f.chip,f.profile,f.output)?.id,f.id);
});
