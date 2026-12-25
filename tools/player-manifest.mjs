// Verify both merged binary layouts before publication, then write the manifest
// consumed by the browser flasher. No placeholder images or hashes are emitted.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const targets = [
  { id: 'esp8266', chip: 'esp8266', name: 'ESP8266 player', file: 'tracker8266.bin', offset: 0 },
  { id: 'esp32', chip: 'esp32', name: 'ESP32 player (classic)', file: 'tracker32.bin', offset: 0 },
];

export const profileTargets = [
  {...targets[0], name: 'ESP8266 player (Amp)', profile:'amp', volume:100},
  {id:'esp8266-buzzer', chip:'esp8266', name:'ESP8266 player (Buzzer)', file:'tracker8266-buzzer.bin', offset:0, profile:'buzzer', volume:250},
  {...targets[1], profile:'standard'},
];
export const outputTargets = [
  ...profileTargets.map(p=>({...p,output:'pdm',...(p.chip==='esp32'?{volume:250}:{})})),
  {id:'esp8266-i2s',chip:'esp8266',name:'ESP8266 external I²S DAC',file:'tracker8266-i2s.bin',offset:0,output:'i2s',profile:'standard',volume:100},
  {id:'esp32-i2s',chip:'esp32',name:'ESP32 external I²S DAC',file:'tracker32-i2s.bin',offset:0,output:'i2s',profile:'standard',volume:100},
  {id:'esp32-idac',chip:'esp32',name:'ESP32 internal DAC',file:'tracker32-idac.bin',offset:0,output:'idac',profile:'standard',volume:100},
];
export const stereoTargets = [
  ...outputTargets,
  {id:'esp8266-quad',chip:'esp8266',name:'ESP8266 four-pin stereo (experimental)',file:'tracker8266-quad.bin',offset:0,output:'stereo-pdm',profile:'standard',volume:100},
  {id:'esp32-stereo',chip:'esp32',name:'ESP32 differential stereo',file:'tracker32-stereo.bin',offset:0,output:'stereo-pdm',profile:'standard',volume:250},
];
export function verifyPlayerImage(id, bytes) {
  if (id === 'esp8266') {
    if (bytes.length <= 0x10000 || bytes.length > 0x100000 || bytes[0] !== 0xe9)
      throw new Error('Invalid ESP8266 merged image (RAM at 0, mapped FLASH at 0x10000; must fit first 1 MiB)');
  } else if (id === 'esp32') {
    if (bytes.length <= 0x10000 || bytes.length > 0x150000 ||
        bytes[0x1000] !== 0xe9 || bytes[0x8000] !== 0xaa || bytes[0x8001] !== 0x50 ||
        bytes[0x10000] !== 0xe9 ||
        bytes.readUInt16LE(0x1000 + 12) !== 0 || bytes.readUInt16LE(0x10000 + 12) !== 0)
      throw new Error('Invalid classic ESP32 merged image (bootloader 0x1000, partition table 0x8000, classic app 0x10000)');
  } else throw new Error(`Unknown player: ${id}`);
}

export function makePlayerManifest(directory, commit, profiles = false) {
  if (!/^[0-9a-f]{40}$/i.test(commit ?? '')) throw new Error('A full Git commit SHA is required');
  const firmware = (profiles===4?stereoTargets:profiles===3?outputTargets:profiles?profileTargets:targets).map(target => {
    const bytes = readFileSync(resolve(directory, target.file));
    verifyPlayerImage(target.chip, bytes);
    return { ...target, size: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') };
  });
  return { schema: profiles===4?4:profiles===3?3:profiles?2:1, commit, firmware };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  const [, , directory, commit] = process.argv;
  const manifest = makePlayerManifest(directory, commit, 4);
  const outputs = makePlayerManifest(directory, commit, 3);
  const profiles = makePlayerManifest(directory, commit, true);
  const legacy = makePlayerManifest(directory, commit);
  writeFileSync(resolve(directory, 'manifest-v4.json'), JSON.stringify(manifest, null, 2) + '\n');
  writeFileSync(resolve(directory, 'manifest-v3.json'), JSON.stringify(outputs, null, 2) + '\n');
  writeFileSync(resolve(directory, 'manifest-v2.json'), JSON.stringify(profiles, null, 2) + '\n');
  writeFileSync(resolve(directory, 'manifest.json'), JSON.stringify(legacy, null, 2) + '\n');
  for (const p of manifest.firmware)
    console.log(`${p.id}: ${p.size} B at 0x${p.offset.toString(16)}, SHA-256 ${p.sha256}`);
}
