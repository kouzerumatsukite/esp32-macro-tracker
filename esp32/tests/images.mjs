import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {family,checkImage,assemble} from '../tools/merge-image.mjs';
const read=name=>readFileSync(new URL('../boot/'+name,import.meta.url));
for(const [chip,f] of Object.entries(family)){
 const boot=read(f.boot),part=read('partitions.bin'),bootApp=read('boot_app0.bin');
 // Use the provided bootloader bytes as a header/checksum test stand-in only;
 // this is not a bootable player or an image for flashing.
 checkImage(boot,chip);
 const merged=assemble(chip,boot,part,bootApp,boot);
 assert.deepEqual(merged.subarray(f.start,f.start+boot.length),boot);
 assert.deepEqual(merged.subarray(0x8000,0x8000+part.length),part);
 assert.deepEqual(merged.subarray(0xe000,0xe000+bootApp.length),bootApp);
 assert.deepEqual(merged.subarray(0x10000),boot);
 if(f.start)assert.ok(merged.subarray(0,f.start).every(v=>v===255));
 const overlapping=Buffer.from(part); overlapping.writeUInt32LE(0x9000,36);assert.throws(()=>assemble(chip,boot,overlapping,bootApp,boot),/geometry/);
 const wrong=Buffer.from(boot);wrong.writeUInt16LE(f.id^1,12);
 assert.throws(()=>checkImage(wrong,chip),/chip ID/);
 const bad=Buffer.from(boot);bad[32]^=1;assert.throws(()=>checkImage(bad,chip),/checksum|Truncated/);
 const badSha=Buffer.from(boot);badSha[badSha.length-1]^=1;if(boot[23])assert.throws(()=>checkImage(badSha,chip),/SHA-256/);
 assert.throws(()=>assemble(chip,boot,Buffer.alloc(0x1001),bootApp,boot),/range/);
}
console.log('PASS: all six chip-specific supplied bootloader images, headers, checksum/SHA and merged offsets; oversized or wrong-chip images rejected');
