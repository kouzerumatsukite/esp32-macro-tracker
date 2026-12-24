// ROM-only Web Serial flasher; adapted from the user's Minespclone flasher.
// Never write before exact chip detection. No full-chip erase or uploaded stub.
export const CHIP_MAGIC={esp8266:0xfff0c101,esp32:0x00f01d83};
const OP={begin:2,data:3,end:4,sync:8,read:10,attach:13,baud:15};
export const BLOCK=1024,SECTOR=4096;
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export function words(...values){const b=new Uint8Array(values.length*4),d=new DataView(b.buffer);values.forEach((v,i)=>d.setUint32(i*4,v>>>0,true));return b;}
export function slipEncode(payload){const out=[0xc0];for(const b of payload){if(b===0xc0)out.push(0xdb,0xdc);else if(b===0xdb)out.push(0xdb,0xdd);else out.push(b);}out.push(0xc0);return Uint8Array.from(out);}
export class SlipDecoder {
  constructor(){this.frame=[];this.inFrame=false;this.escaped=false;}
  push(bytes){
    const packets=[];
    for(const b of bytes){
      if(b===0xc0){if(this.inFrame&&this.frame.length&&!this.escaped)packets.push(Uint8Array.from(this.frame));this.inFrame=true;this.frame=[];this.escaped=false;continue;}
      if(!this.inFrame)continue;
      if(this.escaped){if(b===0xdc)this.frame.push(0xc0);else if(b===0xdd)this.frame.push(0xdb);else{this.inFrame=false;this.frame=[];}this.escaped=false;}
      else if(b===0xdb)this.escaped=true;else this.frame.push(b);
      if(this.frame.length>65543){this.inFrame=false;this.frame=[];this.escaped=false;}
    }
    return packets;
  }
}
export function checksum(data){let c=0xef;for(const byte of data)c^=byte;return c;}
export function requestPacket(op,data=new Uint8Array(),check=0){const pkt=new Uint8Array(8+data.length),v=new DataView(pkt.buffer);pkt[1]=op;v.setUint16(2,data.length,true);v.setUint32(4,check>>>0,true);pkt.set(data,8);return slipEncode(pkt);}
export function romResponse(pkt,op,chip=null){
  if(pkt.length<10||pkt[0]!==1||pkt[1]!==op)return null;
  const v=new DataView(pkt.buffer,pkt.byteOffset,pkt.byteLength),size=v.getUint16(2,true);
  if(size!==pkt.length-8)throw new Error('Invalid ROM response length.');
  const body=pkt.subarray(8),statusLen=chip==='esp32'||(!chip&&body.length===4)?4:2;
  if(body.length<statusLen)throw new Error('Truncated ROM status.');
  if(body[body.length-statusLen]!==0)throw new Error('ROM command 0x'+op.toString(16)+' failed: '+body[body.length-statusLen+1]);
  return {value:v.getUint32(4,true),body:body.subarray(0,body.length-statusLen)};
}
export function esp8266EraseSize(offset,size){const sectors=Math.ceil(size/SECTOR),head=Math.min(sectors,16-Math.floor(offset/SECTOR)%16);return (sectors<2*head?Math.floor((sectors+1)/2):sectors-head)*SECTOR;}
export function firmwareHeader(data,chip){
  if(!(data instanceof Uint8Array)||!CHIP_MAGIC[chip])throw new Error('Select a supported player target.');
  if(data.length<=0x10000||data.length>(chip==='esp32'?0x150000:0x100000))throw new Error('Merged firmware outside the supported image size.');
  const at=chip==='esp32'?0x1000:0;
  if(data[at]!==0xe9||!data[at+1]||data[at+1]>16)throw new Error('Invalid '+chip+' merged boot image.');
  if(chip==='esp32'&&(data[0x10000]!==0xe9||data[0x1000+12]!==0||data[0x1000+13]!==0||data[0x8000]!==0xaa||data[0x8001]!==0x50||data[0x10000+12]!==0||data[0x10000+13]!==0))throw new Error('Invalid classic ESP32 app image at 0x10000.');
  return true;
}
export function verifyTarget(chip,target){if(!CHIP_MAGIC[chip]||chip!==target)throw new Error('Chip mismatch: detected '+(chip??'unsupported')+', selected '+target+'. Nothing was written.');}
export class RomLoader {
  constructor(transport,{log=()=>{},progress=()=>{},sleep=delay}={}){this.transport=transport;this.log=log;this.progress=progress;this.sleep=sleep;this.chip=null;}
  async command(op,data,check=0,timeout=3000){
    await this.transport.write(requestPacket(op,data,check));
    const end=Date.now()+timeout;
    while(Date.now()<end){const response=romResponse(await this.transport.packet(Math.max(1,end-Date.now())),op,this.chip);if(response)return response;}
    throw new Error('Timed out waiting for ROM 0x'+op.toString(16)+'.');
  }
  async resetBoot(){await this.transport.signals(false,true);await this.sleep(100);await this.transport.signals(true,false);await this.sleep(50);await this.transport.signals(false,false);await this.sleep(50);}
  async hardReset(){await this.transport.signals(false,true);await this.sleep(100);await this.transport.signals(false,false);this.chip=null;}
  async detect({reset=true}={}){
    this.chip=null;if(reset)await this.resetBoot();this.transport.clear();
    const sync=new Uint8Array(36).fill(0x55);sync.set([7,7,0x12,0x20]);let connected=false;
    for(let i=0;i<5&&!connected;i++)try{await this.command(OP.sync,sync,0,600);connected=true;}catch{}
    if(!connected)throw new Error('Could not sync. Hold BOOT/FLASH while tapping RESET, then try Detect again.');
    for(let i=0;i<7;i++)try{await this.transport.packet(80);}catch{break;}
    this.transport.clear();const {value}=await this.command(OP.read,words(0x40001000));
    this.chip=Object.keys(CHIP_MAGIC).find(k=>CHIP_MAGIC[k]===value)??null;
    if(!this.chip)throw new Error('Unsupported chip magic 0x'+value.toString(16)+'. No write performed.');
    this.log('Detected '+this.chip.toUpperCase()+'.');return this.chip;
  }
  async changeBaud(baud){if(baud===115200)return;await this.command(OP.baud,words(baud,0),0,1500);await this.sleep(50);await this.transport.reopen(baud);const {value}=await this.command(OP.read,words(0x40001000));if(value!==CHIP_MAGIC[this.chip])throw new Error('ROM verification failed after baud change.');}
  async flash(data,target,baud=115200){
    firmwareHeader(data,target);verifyTarget(this.chip,target);
    const {value}=await this.command(OP.read,words(0x40001000));if(value!==CHIP_MAGIC[target])throw new Error('Chip changed before flash. Nothing was written.');
    if(baud!==115200){try{await this.changeBaud(baud);}catch(error){this.log('Fast baud unavailable; retrying at 115200. '+error.message);await this.transport.reopen(115200);await this.detect();verifyTarget(this.chip,target);}}
    if(target==='esp32')await this.command(OP.attach,words(0,0));
    const blocks=Math.ceil(data.length/BLOCK),erase=target==='esp8266'?esp8266EraseSize(0,data.length):data.length;
    this.progress(0,'Erasing only the firmware range…');await this.command(OP.begin,words(erase,blocks,BLOCK,0),0,Math.max(8000,Math.ceil(data.length/65536)*2000));
    const block=new Uint8Array(BLOCK),payload=new Uint8Array(16+BLOCK);
    for(let i=0;i<blocks;i++){block.fill(255);block.set(data.subarray(i*BLOCK,(i+1)*BLOCK));payload.set(words(BLOCK,i,0,0));payload.set(block,16);await this.command(OP.data,payload,checksum(block),4000);if(i%8===0||i===blocks-1)this.progress((i+1)/blocks*100,'Writing '+(i+1)+'/'+blocks+' blocks');}
    await this.command(OP.end,words(1),0,3000);this.log('All '+blocks+' blocks acknowledged. Flash readback was not performed.');this.progress(100,'Firmware written. Reset the board to start player.');return {bytes:data.length,blocks};
  }
}
