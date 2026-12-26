import assert from 'node:assert/strict';
import {inflateSync} from 'node:zlib';
import {execFileSync} from 'node:child_process';
import {CHIP_MAGIC, SlipDecoder, RomLoader, BLOCK, SECTOR, compressionSupported, prepareCompression, checksum, crc32} from '../dist/player-flash-protocol.mjs';
import {LzmaEnc} from '../dist/player-flash-lzma.mjs';
import {XZ_STUB} from '../dist/player-flash-xz-stub.mjs';
const fixture=chip=>{
  const b=new Uint8Array(0x10021).fill(0xff),at=chip==='esp32'?0x1000:0;
  for(let i=0x2000;i<0x2100;i++)b[i]=i&255;
  b[at]=0xe9;b[at+1]=2;
  if(chip==='esp32'){b[0x8000]=0xaa;b[0x8001]=0x50;b[0x10000]=0xe9;b[at+12]=b[at+13]=b[0x1000c]=b[0x1000d]=0;}
  return b;
};
const raw=fixture('esp8266'),esp32=fixture('esp32');
assert.equal(crc32(new TextEncoder().encode('123456789')),0xcbf43926);
for(const [chip,mode] of [['esp32','deflate'],['esp8266','xz']]){
 const input=fixture(chip),p=await prepareCompression(input,chip,mode);
 assert.equal(p.data.length%SECTOR,0);assert.deepEqual(p.data.slice(0,input.length),input);
 assert.ok(p.data.slice(input.length).every(b=>b===255));assert.ok(p.encoded.length<input.length);
 if(mode==='deflate')assert.deepEqual(inflateSync(p.encoded),Buffer.from(p.data));
 else{
  // Verify exact raw stream with independent liblzma, with the upstream LZMA1 header.
  const header=Buffer.alloc(13);header[0]=LzmaEnc.PROPS;header.writeUInt32LE(1<<LzmaEnc.DICT_BITS,1);header.writeUInt32LE(p.data.length,5);
  assert.deepEqual(execFileSync('xz',['--format=lzma','-dc'],{input:Buffer.concat([header,p.encoded])}),Buffer.from(p.data));
 }
}
function reply(op,chip,value=0,status=0){const n=chip==='esp32'?4:2,p=new Uint8Array(8+n),v=new DataView(p.buffer);p[0]=1;p[1]=op;v.setUint16(2,n,true);v.setUint32(4,value,true);p[8]=status;return p;}
function setup(chip,{fail=null,badCrc=false,badGreeting=false,wrongChip=false,failAt=0}={}){
 const ops=[],pending=[],wire=[],ram=[],starts=[];let begin;
 const mock={write(frame){const [p]=new SlipDecoder().push(frame),op=p[1],body=p.subarray(8),d=new DataView(body.buffer,body.byteOffset,body.byteLength),check=new DataView(p.buffer).getUint32(4,true);ops.push(op);
  if([5,6,7,11,0xd8,0xd9,0xda].includes(op))assert.equal(chip,'esp8266');
  if([13,16,17,18].includes(op))assert.equal(chip,'esp32');
  if(op===5)starts.push([d.getUint32(0,true),d.getUint32(12,true)]);
  if(op===7){const chunk=body.slice(16);assert.equal(check,checksum(chunk));ram.push(chunk);}
  if(op===15){assert.equal(d.getUint32(0,true),460800);assert.equal(d.getUint32(4,true),chip==='esp8266'?115200:0);}
  if(op===6){assert.equal(d.getUint32(0,true),0);assert.equal(d.getUint32(4,true),XZ_STUB.entry);}
  if(op===0xd8){begin=Array.from({length:5},(_,i)=>d.getUint32(i*4,true));assert.equal(begin[0],0);assert.equal(begin[4],0);assert.equal(begin[3],LzmaEnc.PROPS|(LzmaEnc.DICT_BITS<<8));}
  if(op===16){begin=Array.from({length:4},(_,i)=>d.getUint32(i*4,true));assert.equal(begin[3],0);assert.equal(begin[2],BLOCK);}
  if(op===0xd9||op===17){const head=op===0xd9?4:16,chunk=body.slice(head);assert.equal(d.getUint32(op===0xd9?0:4,true),wire.length);assert.equal(check,checksum(chunk));if(op===17)assert.equal(d.getUint32(0,true),chunk.length);assert.ok(chunk.length<=BLOCK);wire.push(chunk);}
  const v=op===10?(wrongChip?CHIP_MAGIC[chip==='esp32'?'esp8266':'esp32']:CHIP_MAGIC[chip]):op===0xda?(badCrc?0:crc32((()=>{const b=new Uint8Array(Math.ceil(raw.length/SECTOR)*SECTOR).fill(255);b.set(raw);return b;})())):0;
  pending.push(reply(op,chip,v,op===fail&&ops.filter(o=>o===op).length>failAt?1:0));
  if(op===6)pending.push(new TextEncoder().encode(badGreeting?'FAIL':'OHAI'));
  return Promise.resolve();
 },packet:async()=>{if(!pending.length)throw Error('timeout');return pending.shift();},clear(){pending.length=0;},signals:async()=>{},reopen:async()=>{}};
 const loader=new RomLoader(mock,{sleep:async()=>{}});loader.chip=chip;
 return {loader,ops,wire,ram,starts,get begin(){return begin;}};
}
for(const [chip,mode] of [['esp32','deflate'],['esp8266','xz']]){
 const a=setup(chip),input=fixture(chip),expected=await prepareCompression(input,chip,mode),out=await a.loader.flash(input,chip,115200,mode);
 assert.equal(out.bytes,input.length);assert.equal(out.verified,mode==='xz');assert.equal(a.loader.chip,null);
 assert.deepEqual(Buffer.concat(a.wire.map(Buffer.from)),Buffer.from(expected.encoded));
 assert.ok(!a.ops.includes(2)&&!a.ops.includes(3));
 if(mode==='xz'){assert.equal(a.ops.at(-1),0xda);assert.deepEqual(a.starts,[[atob(XZ_STUB.text).length,XZ_STUB.textStart],[atob(XZ_STUB.data).length,XZ_STUB.dataStart]]);assert.deepEqual(Buffer.concat(a.ram.map(Buffer.from)),Buffer.from(atob(XZ_STUB.text)+atob(XZ_STUB.data),'latin1'));assert.equal(a.begin[1],expected.data.length);assert.equal(a.begin[2],expected.encoded.length);}
 else{assert.equal(a.begin[0],expected.data.length);assert.equal(a.begin[1],out.blocks);assert.equal(a.ops.at(-1),17);}
 for(const fail of mode==='xz'?[0xd8,0xd9,0xda]:[16,17]){const b=setup(chip,{fail});await assert.rejects(b.loader.flash(input,chip,115200,mode),/No automatic retry/);assert.equal(b.loader.chip,null);assert.ok(!b.ops.includes(2)&&!b.ops.includes(3));assert.equal(b.ops.filter(op=>op===fail).length,1);}
}
let a=setup('esp8266',{badGreeting:true});await assert.rejects(a.loader.flash(raw,'esp8266',115200,'xz'),/handshake/);assert.ok(!a.ops.includes(0xd8));
a=setup('esp8266',{badCrc:true});await assert.rejects(a.loader.flash(raw,'esp8266',115200,'xz'),/CRC mismatch/);assert.ok(!a.ops.includes(2));
a=setup('esp32',{wrongChip:true});await assert.rejects(a.loader.flash(esp32,'esp32',115200,'deflate'),/Chip changed/);assert.deepEqual(a.ops,[10]);
for(const [chip,mode] of [['esp32','xz'],['esp8266','deflate']]){assert.equal(compressionSupported(chip,mode),false);a=setup(chip);await assert.rejects(a.loader.flash(fixture(chip),chip,115200,mode),/unavailable/);assert.deepEqual(a.ops,[]);}
a=setup('esp8266');await assert.rejects(a.loader.flash(new Uint8Array(0x100001),'esp8266',115200,'xz'),/outside/);assert.deepEqual(a.ops,[]);
// Fail on a later compressed data packet, after actual prior packet acknowledgements.
for(const [chip,mode,op] of [['esp32','deflate',17],['esp8266','xz',0xd9]]){
 const data=fixture(chip);let state=0x12345678;
 for(let i=0x2000;i<0x8000;i++){state^=state<<13;state^=state>>>17;state^=state<<5;data[i]=state&255;}
 const b=setup(chip,{fail:op,failAt:1});
 await assert.rejects(b.loader.flash(data,chip,115200,mode),/No automatic retry/);
 assert.equal(b.ops.filter(x=>x===op).length,2);assert.ok(!b.ops.includes(2));assert.equal(b.loader.chip,null);
}
for(const [chip,mode] of [['esp32','deflate'],['esp8266','xz']]){
 a=setup(chip);await a.loader.flash(fixture(chip),chip,460800,mode);
 assert.ok(a.ops.includes(15));assert.ok(a.ops.indexOf(15)<a.ops.indexOf(mode==='xz'?0xd8:16));
}
console.log('PASS: independent LZMA/zlib roundtrip, sector bounds, exact RAM stub, strict checksum/CRC, wrong-chip and unsupported mode rejection, no fallback after write failures');
