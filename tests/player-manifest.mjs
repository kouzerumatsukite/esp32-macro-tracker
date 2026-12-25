import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { makePlayerManifest, verifyPlayerImage } from '../tools/player-manifest.mjs';

const commit = 'a'.repeat(40);
function images() {
  // Header-only fixtures, intentionally not executable firmware.
  const esp8266 = Buffer.alloc(0x10010, 0xff);
  esp8266[0] = 0xe9;
  const esp32 = Buffer.alloc(0x10010, 0xff);
  esp32[0x1000] = esp32[0x10000] = 0xe9;
  esp32[0x8000] = 0xaa; esp32[0x8001] = 0x50;
  esp32.writeUInt16LE(0, 0x1000 + 12);
  esp32.writeUInt16LE(0, 0x10000 + 12);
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
