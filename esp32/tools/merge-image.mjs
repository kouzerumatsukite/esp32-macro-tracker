// Bounded, exact-chip image assembly. No device access or deployment.
import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,join} from 'node:path';
export const family = Object.freeze({
  esp32:{id:0,boot:'bootloader.bin',start:0x1000},
  esp32s2:{id:2,boot:'bootloader-s2.bin',start:0x1000},
  esp32c3:{id:5,boot:'bootloader-c3.bin',start:0},
  esp32s3:{id:9,boot:'bootloader-s3.bin',start:0},
  esp32c6:{id:13,boot:'bootloader-c6.bin',start:0},
  esp32h2:{id:16,boot:'bootloader-h2.bin',start:0},
});
export function checkImage(bytes,chip) {
  const spec=family[chip];if(!spec||!Buffer.isBuffer(bytes)||bytes.length<24||bytes[0]!==0xe9||bytes[1]<1||bytes[1]>16||bytes.readUInt16LE(12)!==spec.id)throw Error('Invalid image or chip ID for '+chip);
  let at=24,check=0xef;
  for(let i=0;i<bytes[1];i++){
    if(at+8>bytes.length)throw Error('Truncated segment header');
    const size=bytes.readUInt32LE(at+4);at+=8;
    if(size>bytes.length-at)throw Error('Truncated segment data');
    for(let j=0;j<size;j++)check^=bytes[at+j];at+=size;
  }
  const end=Math.floor((at+16)/16)*16;
  if(end>bytes.length||bytes[end-1]!==check)throw Error('Image XOR checksum mismatch');
  if(bytes[23]){
    if(end+32>bytes.length||!createHash('sha256').update(bytes.subarray(0,end)).digest().equals(bytes.subarray(end,end+32)))throw Error('Image SHA-256 mismatch');
  }
}
export function checkPartitions(table) {
  if(table.length<32||table.length%32||table.length>0x1000)throw Error('Invalid partition table size');
  const entries=[];let terminated=false;
  for(let at=0;at<table.length;at+=32){
    const magic=table.readUInt16LE(at);
    if(magic===0xffff){terminated=true;break;}
    if(magic===0xebeb){
      if(!createHash('md5').update(table.subarray(0,at)).digest().equals(table.subarray(at+16,at+32)))throw Error('Partition table MD5 mismatch');
      terminated=true;break;
    }
    if(magic!==0x50aa)throw Error('Invalid partition entry');
    const start=table.readUInt32LE(at+4),size=table.readUInt32LE(at+8);
    if(start<0x9000||!size||start%4096||size%4096||size>0x400000-start||entries.some(e=>start<e.end&&e.start<start+size))throw Error('Partition geometry overlap or out of bounds');
    entries.push({type:table[at+2],sub:table[at+3],start,end:start+size});
  }
  if(!terminated||!entries.some(e=>e.type===0&&e.sub===0x10&&e.start===0x10000&&e.end===0x150000)||
      !entries.some(e=>e.type===1&&e.sub===0&&e.start===0xe000&&e.end===0x10000))throw Error('Unexpected player partition geometry');
}
export function assemble(chip,boot,partitions,bootApp,app) {
  const f=family[chip];if(!f)throw Error('Unknown chip '+chip);
  checkImage(boot,chip);checkImage(app,chip);
  if(boot.length>0x8000-f.start||partitions.length>0x1000||bootApp.length>0x2000||app.length>0x140000)throw Error('Image segment exceeds its flash range');
  checkPartitions(partitions);
  const image=Buffer.alloc(0x10000+app.length,255);
  for(const [data,at] of [[boot,f.start],[partitions,0x8000],[bootApp,0xe000],[app,0x10000]])data.copy(image,at);
  return image;
}
if(process.argv[1]&&resolve(process.argv[1])===new URL(import.meta.url).pathname){
  const [chip,dir,app,out]=process.argv.slice(2);const f=family[chip];if(!f||!out)throw Error('Usage: merge-image.mjs CHIP BOOT_DIR APP OUT');
  const image=assemble(chip,readFileSync(join(dir,f.boot)),readFileSync(join(dir,'partitions.bin')),readFileSync(join(dir,'boot_app0.bin')),readFileSync(app));
  writeFileSync(out,image);console.log(out+'  '+(image.length/1024).toFixed(0)+' KB, merged address 0x0');
}
