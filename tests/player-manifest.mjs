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
