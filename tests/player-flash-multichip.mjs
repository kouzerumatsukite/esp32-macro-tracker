import assert from 'node:assert/strict';
import {inflateSync} from 'node:zlib';
import {CHIP_MAGIC,ESP32_FAMILIES,chipFromMagic,SlipDecoder,RomLoader,BLOCK,firmwareHeader,compressionSupported,checksum} from '../dist/player-flash-protocol.mjs';
const chips=Object.keys(ESP32_FAMILIES).filter(c=>c!=='esp32');
function fixture(chip){
 const b=new Uint8Array(0x14021).fill(255),spec=ESP32_FAMILIES[chip],view=new DataView(b.buffer);
 b[spec.boot]=0xe9;b[spec.boot+1]=2;view.setUint16(spec.boot+12,spec.id,true);
 b[0x8000]=0xaa;b[0x8001]=0x50;b[0x10000]=0xe9;b[0x10001]=1;view.setUint16(0x1000c,spec.id,true);
 return b;
}
function response(op,chip,value,body=new Uint8Array(),status=0){
 const n=4,p=new Uint8Array(8+body.length+n),v=new DataView(p.buffer);p[0]=1;p[1]=op;v.setUint16(2,body.length+n,true);v.setUint32(4,value,true);p.set(body,8);p[8+body.length]=status;return p;
}
function security(chip,{id=ESP32_FAMILIES[chip].id,flags=0,crypt=0,truncated=false}={}){
 const b=new Uint8Array(truncated?4:chip==='esp32s2'?12:20),v=new DataView(b.buffer);v.setUint32(0,flags,true);
 if(!truncated){b[4]=crypt;if(chip!=='esp32s2')v.setUint32(12,id,true);}
 return b;
}
function setup(chip,{magic=CHIP_MAGIC[chip],beforeSecurity={},changedMagic,changedSecurity,changeAfter=1,failOp,usb=false}={}){
 const ops=[],wire=[],pending=[],writes=[];let begin=null,reads=0,securityReads=0;
 const mock={baud:115200,async write(frame){const [p]=new SlipDecoder().push(frame),op=p[1],b=p.subarray(8),v=new DataView(b.buffer,b.byteOffset,b.byteLength);ops.push(op);
  let addr=op===10?v.getUint32(0,true):0;
  if(op===10&&addr===0x40001000)reads++;
  if(op===9){assert.equal(usb,true);assert.equal(v.getUint32(8,true),0xffffffff);assert.equal(v.getUint32(12,true),0);writes.push([v.getUint32(0,true),v.getUint32(4,true)]);}
  if(op===13)assert.deepEqual([...b],Array(8).fill(0));
  if(op===16||op===2){assert.equal(b.length,20);begin=Array.from({length:5},(_,i)=>v.getUint32(i*4,true));assert.equal(begin[2],BLOCK);assert.equal(begin[3],0);assert.equal(begin[4],0);}
  if(op===3||op===17){const chunk=b.subarray(16);assert.equal(v.getUint32(0,true),chunk.length);assert.equal(new DataView(p.buffer).getUint32(4,true),checksum(chunk));assert.equal(v.getUint32(4,true),wire.length);wire.push(chunk);}
  const ports={0x3fcdf07c:3,0x3fcef14c:4,0x4087f580:3};
  const value=op===10?(addr===0x40001000?(reads>changeAfter&&changedMagic!==undefined?changedMagic:magic):usb?(ports[addr]??0x12):0):0;
  const body=op===20?security(chip,++securityReads>changeAfter&&changedSecurity?changedSecurity:beforeSecurity):new Uint8Array();
  pending.push(response(op,chip,value,body,op===failOp?1:0));},
  async packet(){if(!pending.length)throw Error('timeout');return pending.shift();},clear(){pending.length=0;},async signals(){},async reopen(baud){this.baud=baud;}};
 const loader=new RomLoader(mock,{sleep:async()=>{}});return {loader,ops,wire,writes,get begin(){return begin;}};
}
for(const chip of chips){
 const data=fixture(chip);assert.equal(firmwareHeader(data,chip),true);
 for(const other of Object.keys(ESP32_FAMILIES).filter(c=>c!==chip))assert.throws(()=>firmwareHeader(data,other),/Invalid/);
 assert.throws(()=>firmwareHeader(data,'esp8266'),/image/);
 const wrong=data.slice();new DataView(wrong.buffer).setUint16(0x1000c,0x1234,true);assert.throws(()=>firmwareHeader(wrong,chip),/chip ID/);
 assert.equal(compressionSupported(chip,'xz'),false);
 for(const mode of ['raw','deflate']){
  const a=setup(chip);assert.equal(await a.loader.detect({reset:false}),chip);assert.ok(a.ops.includes(20));assert.ok(!a.ops.includes(2));
  const result=await a.loader.flash(data,chip,115200,mode);assert.equal(result.bytes,data.length);
  const op=mode==='raw'?2:16;assert.ok(a.ops.indexOf(op)>a.ops.lastIndexOf(20));assert.equal(a.ops.filter(n=>n===13).length,1);assert.equal(a.begin[1],result.blocks);
  if(mode==='raw'){assert.deepEqual(Buffer.concat(a.wire.map(Buffer.from)).subarray(0,data.length),Buffer.from(data));}
  else assert.deepEqual(inflateSync(Buffer.concat(a.wire.map(Buffer.from))).subarray(0,data.length),Buffer.from(data));
 }
 const a=setup(chip,{changedMagic:CHIP_MAGIC.esp32});await a.loader.detect({reset:false});await assert.rejects(a.loader.flash(data,chip),/Chip changed/);assert.ok(!a.ops.includes(13)&&!a.ops.includes(2));
 const b=setup(chip,{changedSecurity:{flags:1}});await b.loader.detect({reset:false});await assert.rejects(b.loader.flash(data,chip),/Secure boot/);assert.ok(!b.ops.includes(13)&&!b.ops.includes(2));
 const c=setup(chip,{beforeSecurity:{crypt:1}});await assert.rejects(c.loader.detect({reset:false}),/flash encryption/);assert.equal(c.loader.chip,null);
 const d=setup(chip,{beforeSecurity:{truncated:true}});await assert.rejects(d.loader.detect({reset:false}),/security info/);assert.equal(d.loader.chip,null);
 if(chip!=='esp32s2'){const e=setup(chip,{beforeSecurity:{id:0}});await assert.rejects(e.loader.detect({reset:false}),/Chip ID mismatch/);assert.equal(e.loader.chip,null);}
 const f=setup(chip,{failOp:20});await assert.rejects(f.loader.detect({reset:false}),/failed/);assert.equal(f.loader.chip,null);
}
for(const magic of [0x6921506f,0x1b31506f,0x4881606f,0x4361606f])assert.equal(chipFromMagic(magic),'esp32c3');
const c3=setup('esp32c3',{magic:0x4361606f});assert.equal(await c3.loader.detect({reset:false}),'esp32c3');await c3.loader.flash(fixture('esp32c3'),'esp32c3',460800);assert.ok(c3.ops.includes(15));assert.ok(c3.ops.indexOf(2)>c3.ops.lastIndexOf(20));
console.log('PASS: five ROM families, four C3 ECO identities, exact boot/app match, raw and zlib protocol, secure or changed chips fail before erase');

// Native USB/JTAG is a special ROM path. The exact watchdog state changes
// happen after security validation and only at the correct family addresses.
const watchdogExpected={
 esp32c3:[[0x600080a8,0x50d83aa1],[0x60008090,0],[0x600080a8,0],[0x600080b0,0x8f1d312a],[0x600080ac,0x80000012],[0x600080b0,0]],
 esp32s3:[[0x600080b0,0x50d83aa1],[0x60008098,0],[0x600080b0,0],[0x600080b8,0x8f1d312a],[0x600080b4,0x80000012],[0x600080b8,0]],
 esp32c6:[[0x600b1c18,0x50d83aa1],[0x600b1c00,0],[0x600b1c18,0],[0x600b1c20,0x50d83aa1],[0x600b1c1c,0x40012],[0x600b1c20,0]],
 esp32h2:[[0x600b1c1c,0x50d83aa1],[0x600b1c00,0],[0x600b1c1c,0],[0x600b1c24,0x50d83aa1],[0x600b1c20,0x40012],[0x600b1c24,0]],
};
for(const [chip,expected] of Object.entries(watchdogExpected)){
 const a=setup(chip,{usb:true});await a.loader.detect({reset:false});assert.deepEqual(a.writes,expected);assert.ok(a.ops.indexOf(9)>a.ops.indexOf(20));assert.ok(!a.ops.includes(2));
 await a.loader.flash(fixture(chip),chip);assert.deepEqual(a.writes,[...expected,...expected]);assert.ok(a.ops.indexOf(2)>a.ops.lastIndexOf(9));
 const b=setup(chip,{usb:true,beforeSecurity:{flags:4}});await assert.rejects(b.loader.detect({reset:false}),/Secure boot/);assert.equal(b.writes.length,0);
}
console.log('PASS: native USB Serial/JTAG watchdog setup exact to each family, no writes for secured chips');

// Changing transport speed requires fresh identity/security, including on the
// 115200 recovery path. Neither a changed chip nor newly secured device erases.
for(const chip of chips){
 const a=setup(chip,{changedMagic:CHIP_MAGIC.esp32,changeAfter:2});await a.loader.detect({reset:false});await assert.rejects(a.loader.flash(fixture(chip),chip,460800),/mismatch|security info|Chip changed/);assert.ok(a.ops.includes(15));assert.ok(!a.ops.includes(13)&&!a.ops.includes(2));
 const b=setup(chip,{changedSecurity:{crypt:1},changeAfter:2});await b.loader.detect({reset:false});await assert.rejects(b.loader.flash(fixture(chip),chip,460800,'deflate'),/flash encryption/);assert.ok(b.ops.includes(15));assert.ok(!b.ops.includes(13)&&!b.ops.includes(16));
}
console.log('PASS: changed chip and secured device after fast baud switch reject both raw/zlib before attach/erase');
