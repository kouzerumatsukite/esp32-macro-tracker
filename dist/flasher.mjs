import {SlipDecoder,RomLoader,firmwareHeader,verifyTarget,compressionSupported,ESP32_FAMILIES} from './player-flash-protocol.mjs';
import {pinForm} from './pins-ui.mjs';
import {withPins,PIN_CHIPS} from './board-pins.mjs';
import {fetchManifest,downloadFirmware,playerEntry} from './player-firmware-manifest.mjs';
const $=id=>document.getElementById(id),safe=!!navigator.serial&&isSecureContext;
const targets={esp8266:'target-8266',esp32:'target-32',esp32c3:'target-c3',esp32s3:'target-s3',esp32c6:'target-c6',esp32h2:'target-h2',esp32s2:'target-s2'};
const modes=['pdm','stereo-pdm','i2s','idac'];
const chipLabel=chip=>ESP32_FAMILIES[chip]?.name??(chip==='esp8266'?'ESP8266':'Unknown chip');
const isFamily=chip=>Object.hasOwn(ESP32_FAMILIES,chip);
const experimental=chip=>isFamily(chip)&&chip!=='esp32';
const supported=(chip,mode)=>mode==='pdm'||mode==='i2s'||(mode==='stereo-pdm'&&['esp8266','esp32','esp32s3'].includes(chip))||(mode==='idac'&&chip==='esp32');
let target='esp8266',profile='buzzer',output='pdm',catalog=null,image=null,transport=null,loader=null,busy=false,monitor=false,clearedAt=new Date(),logText='';
function log(line,raw=false){const stamp=$('timestamps').checked&&!raw?'['+new Date().toLocaleTimeString()+'] ':'';logText=(logText+stamp+line+(raw?'':'\n')).slice(-250000);$('log').textContent=logText;if($('autoscroll').checked)$('log').scrollTop=$('log').scrollHeight;}
function status(text,ok=false){$('device-status').textContent=text;$('device-status').classList.toggle('ok',ok);}
function progress(p,text){$('progress').value=p;$('progress-text').textContent=text;}
function selectedEntry(){return playerEntry(catalog?.manifest,target,profile,output);}
// Keep modifications separated by exact chip and output. The verified image stays immutable.
const pins=pinForm($('pins'),{chip:'esp32'}),pinProfiles=new Map();let pinKey='esp32:pdm';
function updatePins(){
  const key=target+':'+output;
  if(isFamily(target)&&pinKey!==key){
    pinProfiles.set(pinKey,pins.pins);pinKey=key;
    pins.set({chip:target,output:output==='stereo-pdm'?'pdm':output,stereo:output==='stereo-pdm',pins:pinProfiles.get(key)??{}});
  }
}
const patchedPins=()=>isFamily(target)&&Object.keys(pins.pins).length;
const flashBytes=()=>patchedPins()?withPins(image.bytes,pins.pins,{chip:target,output:output==='stereo-pdm'?'pdm':output,stereo:output==='stereo-pdm'}):image.bytes;
function checkPins(){if(isFamily(target)&&pins.trouble){$('pins-details').open=true;throw new Error('Pins: '+pins.trouble);}}
function pinout(){
  if(target==='esp8266')return output==='stereo-pdm'?'Left: D7/GPIO13 + D6/GPIO12 (inverted) · Right: S3/GPIO10 + S2/GPIO9 (inverted) · OLED D2/D1':output==='i2s'?'GPIO3 = DIN · GPIO2 = LRC/WS · GPIO15 = BCLK':'GPIO3 = delta-sigma data (RX)';
  const [a,b,c,d,e]=PIN_CHIPS[target].usual;
  if(output==='i2s')return `GPIO${a} = DIN · GPIO${b} = BCLK · GPIO${c} = LRC/WS`;
  if(output==='idac')return 'GPIO25 and GPIO26 = internal DAC · line-in / amplifier only';
  if(output==='stereo-pdm')return `Left: GPIO${a}/${b} · Right: GPIO${d}/${e} (inverted pairs)`;
  return `GPIO${a} / GPIO${b} = inverted delta-sigma pair`;
}
function refresh(){
  $('pins-details').hidden=!isFamily(target);updatePins();
  for(const [chip,id] of Object.entries(targets)){$(id).setAttribute('aria-pressed',String(chip===target));$(id).disabled=busy;}
  $('target-info').textContent=chipLabel(target)+' · 4 MB flash · merged image @ 0x00000';
  $('profile-row').hidden=target!=='esp8266'||output!=='pdm';
  for(const mode of modes){
    const btn=$('output-'+mode),available=supported(target,mode);btn.hidden=false;btn.setAttribute('aria-pressed',String(mode===output));
    btn.disabled=busy||!available;btn.title=available?'':'Not supported on '+chipLabel(target);
  }
  $('pinout-info').textContent=pinout();
  $('stereo-warning').hidden=output!=='stereo-pdm'||target!=='esp8266';$('stereo-warning').textContent='Experimental: only boards exposing S2/S3, such as compatible NodeMCU. These are flash pins. Use 40 MHz flash; fallback to left pair if HOLD cannot be disabled. Use series resistors (~150 Ω per wire for piezo); use an appropriate amplifier for magnetic buzzers.';
  $('family-warning').hidden=!experimental(target);$('family-warning').textContent='Experimental family: ROM protocol and firmware checks do not establish physical-board validation. Use a compatible 4 MB board, backed up first; enter ROM download mode manually if needed.';
  $('target-availability').textContent=selectedEntry()?'Latest CI image available.':catalog?'No published image for this target/output in the available build. A matching local merged .bin may still be loaded.':'Waiting for a successful CI manifest; matching local .bin files are supported.';
  $('profile-buzzer').setAttribute('aria-pressed',String(profile==='buzzer'));$('profile-amp').setAttribute('aria-pressed',String(profile==='amp'));
  $('profile-buzzer').disabled=busy;$('profile-amp').disabled=busy;
  if(output==='stereo-pdm')$('target-info').textContent+=target==='esp8266'?' · Experimental four-pin stereo · 100% volume':' · Differential stereo · 250% volume';else if(output!=='pdm')$('target-info').textContent+=' · '+(output==='i2s'?'External I²S DAC':'Internal DAC')+(catalog?.manifest?.schema>=4||experimental(target)?' stereo':'')+' · 100% volume';else if(target==='esp8266')$('target-info').textContent+=' · '+(profile==='buzzer'?'Buzzer 250% (rounded peaks)':'Amp 100% (cleaner peaks)');else $('target-info').textContent+=' · Delta-sigma/PDM · 250% startup volume';
  $('load-latest').disabled=busy||!selectedEntry();$('download-bin').disabled=busy||!image;$('local-bin').disabled=busy;$('reload-build').disabled=busy;
  const compression=$('compression');
  for(const opt of compression.options)opt.disabled=!compressionSupported(target,opt.value);
  if(!compressionSupported(target,compression.value))compression.value='raw';
  compression.disabled=busy;$('baud').disabled=busy;$('manual-boot').disabled=busy;
  $('compression-info').textContent=compression.value==='xz'?'ESPemu MIT RAM stub: strict sector readback and CRC. No skipped sectors.':compression.value==='deflate'?'ESP32-family ROM zlib transfer: compressed blocks acknowledged, no full flash readback.':target==='esp8266'?'Uncompressed ROM transfer. ESP8266 ROM does not support zlib; choose xz for compression.':'Uncompressed ROM transfer. Choose zlib for compression.';
  const mismatch=loader?.chip&&loader.chip!==target;
  $('chip-mismatch').hidden=!mismatch;$('chip-mismatch').textContent=mismatch?`Detected ${chipLabel(loader.chip)}, selected ${chipLabel(target)}. Select the exact detected chip before flashing.`:'';
  $('detect').disabled=busy||!transport;$('connect').disabled=busy||!safe||!!transport;$('disconnect').disabled=busy||!transport;$('flash').disabled=busy||!image||image.chip!==target||loader?.chip!==target;$('reset').disabled=busy||!transport;
  $('monitor').disabled=busy||!transport;$('monitor').textContent=monitor?'Stop monitor':'Start monitor';$('monitor-state').textContent=monitor?'Monitor ON · 115200':'Idle';$('uart-line').disabled=busy||!monitor;$('send-line').disabled=busy||!monitor;
  $('image-info').textContent=image?image.name+' · '+image.bytes.length.toLocaleString()+' B · '+(image.verified?'SHA-256 verified':'Local image · chip header checked, output/profile not verified'):'No image loaded.';
  if(transport&&!busy&&loader?.chip)status('Detected '+chipLabel(loader.chip),true);
}
$('compression').onchange=refresh;
function choose(chip){if(busy||chip===target)return;target=chip;output='pdm';image=null;if(experimental(chip)){$('manual-boot').checked=true;$('baud').value='115200';}else $('manual-boot').checked=false;refresh();}
for(const [chip,id] of Object.entries(targets))$(id).onclick=()=>choose(chip);
for(const mode of modes)$('output-'+mode).onclick=()=>{if(!busy&&supported(target,mode)&&output!==mode){output=mode;image=null;refresh();}};
$('profile-buzzer').onclick=()=>{if(!busy&&profile!=='buzzer'){profile='buzzer';image=null;refresh();}};$('profile-amp').onclick=()=>{if(!busy&&profile!=='amp'){profile='amp';image=null;refresh();}};$('compat').hidden=safe;
async function probe(){
  if(busy)return;busy=true;$('build-info').textContent='Checking the latest successful CI build…';catalog=null;refresh();
  try{catalog=await fetchManifest();if(!playerEntry(catalog.manifest,'esp8266',profile)){profile='amp';if(target==='esp8266'&&output==='pdm')image=null;}const count=new Set(catalog.manifest.firmware.map(f=>f.chip)).size;$('build-info').textContent='Published build '+catalog.manifest.commit.slice(0,12)+' · '+catalog.manifest.firmware.length+' images / '+count+' chips';}
  catch(error){$('build-info').textContent=error.message;}
  finally{busy=false;refresh();}
}
$('reload-build').onclick=probe;
$('load-latest').onclick=async()=>{const entry=selectedEntry();if(busy||!entry)return;busy=true;refresh();try{image={...await downloadFirmware(entry,catalog.url,fetch,catalog.manifest.commit),name:entry.file,chip:entry.chip};log('Verified '+entry.file+' SHA-256.');}catch(e){image=null;log(e.message);}finally{busy=false;refresh();}};
$('local-bin').onchange=async e=>{const file=e.target.files?.[0];e.target.value='';if(!file||busy)return;busy=true;refresh();try{const bytes=new Uint8Array(await file.arrayBuffer());firmwareHeader(bytes,target);image={bytes,name:file.name,chip:target,verified:false};}catch(error){image=null;log(error.message);}finally{busy=false;refresh();}};
function save(name,blob){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
$('download-bin').onclick=()=>{if(busy||!image)return;try{checkPins();save(patchedPins()?image.name.replace(/(-pins)?\.bin$/i,'')+'-pins.bin':image.name,new Blob([flashBytes()],{type:'application/octet-stream'}));}catch(e){log(e.message);}};
class WebSerialTransport{
 constructor(port){this.port=port;this.decoder=new SlipDecoder();this.textDecoder=new TextDecoder();this.queue=[];this.waiters=[];this.baud=115200;this.running=false;}
 async open(baud=115200){await this.port.open({baudRate:baud,bufferSize:65536});this.baud=baud;this.writer=this.port.writable.getWriter();this.reader=this.port.readable.getReader();this.running=true;this.pump=this.read();}
 async read(){try{while(this.running){const {value,done}=await this.reader.read();if(done)break;if(!value)continue;if(monitor){log(this.textDecoder.decode(value,{stream:true}),true);continue;}for(const pkt of this.decoder.push(value)){const waiter=this.waiters.shift();if(waiter)waiter.resolve(pkt);else if(this.queue.length<64)this.queue.push(pkt);}}}catch(error){if(this.running)log('Serial read: '+error.message);}finally{try{this.reader.releaseLock();}catch{}}}
 packet(ms){if(this.queue.length)return Promise.resolve(this.queue.shift());return new Promise((resolve,reject)=>{const w={resolve:p=>{clearTimeout(timer);resolve(p);},reject:e=>{clearTimeout(timer);reject(e);}};const timer=setTimeout(()=>{const i=this.waiters.indexOf(w);if(i>=0)this.waiters.splice(i,1);reject(new Error('ROM response timeout.'));},ms);this.waiters.push(w);});}
 clear(){this.queue=[];this.decoder=new SlipDecoder();}
 write(bytes){return this.writer.write(bytes);}
 signals(dtr,rts){return this.port.setSignals({dataTerminalReady:dtr,requestToSend:rts});}
 async close(){this.running=false;try{await this.reader?.cancel();}catch{}try{await this.pump;}catch{}try{this.writer?.releaseLock();}catch{}for(const w of this.waiters.splice(0))w.reject(new Error('Serial closed.'));this.clear();await this.port.close();}
 async reopen(baud){await this.close();await this.open(baud);}
}
async function work(fn){if(busy)return;busy=true;refresh();try{await fn();}catch(error){log(error.message);progress(0,error.message);status('Error');}finally{busy=false;refresh();}}
$('connect').onclick=()=>work(async()=>{const port=await navigator.serial.requestPort();const next=new WebSerialTransport(port);try{await next.open();}catch(e){try{await next.close();}catch{}throw e;}transport=next;loader=new RomLoader(transport,{log,progress});status('Connected · 115200',true);log('Serial port connected.');});
$('detect').onclick=()=>work(async()=>{monitor=false;transport.clear();if(transport.baud!==115200)await transport.reopen(115200);await loader.detect({reset:!$('manual-boot').checked});progress(0,'Choose the matching image, then Flash player.');});
$('disconnect').onclick=()=>work(async()=>{monitor=false;await transport.close();transport=loader=null;status('Disconnected');log('Serial disconnected.');});
$('reset').onclick=()=>work(async()=>{monitor=false;await loader.hardReset();if(transport.baud!==115200)await transport.reopen(115200);status('Connected · reset',true);});
$('flash').onclick=()=>{try{verifyTarget(loader?.chip,target);if(!image||image.chip!==target||busy)return;checkPins();$('confirm-info').textContent=image.name+' · '+image.bytes.length.toLocaleString()+' bytes → '+chipLabel(target)+' · '+$('compression').selectedOptions[0].textContent+(patchedPins()?' · with your pins':'');$('confirm').showModal();}catch(e){log(e.message);}};
$('cancel-flash').onclick=()=>$('confirm').close();
$('confirm-flash').onclick=()=>{$('confirm').close();work(async()=>{if(!image||image.chip!==target)throw new Error('No matching image selected.');verifyTarget(loader?.chip,target);checkPins();monitor=false;status('Flashing…');await loader.flash(flashBytes(),target,Number($('baud').value),$('compression').value);status('Firmware written',true);if(transport.baud!==115200)await transport.reopen(115200);monitor=$('auto-monitor').checked;if($('manual-boot').checked){loader.chip=null;log('Firmware written. Tap RESET to start the player; reconnect the running USB port if needed. Player boot is not yet verified.');}else{await loader.hardReset();log('Board reset; player boot is not yet verified.');}});};
$('monitor').onclick=()=>work(async()=>{if(transport.baud!==115200)await transport.reopen(115200);monitor=!monitor;transport.clear();loader.chip=null;log(monitor?'Serial monitor ON (115200)':'Serial monitor OFF');status('Connected · 115200',true);});
async function send(){if(!monitor||!transport)return;try{await transport.write(new TextEncoder().encode($('uart-line').value+'\r\n'));$('uart-line').value='';}catch(e){log(e.message);}}
$('send-line').onclick=send;$('uart-line').onkeydown=e=>{if(e.key==='Enter')send();};
$('copy-log').onclick=async()=>{try{await navigator.clipboard.writeText(logText);log('Copied terminal.');}catch{log('Clipboard unavailable; select and copy the terminal text.');}};
$('save-log').onclick=()=>save('esplog_'+clearedAt.toISOString().replace(/[:.]/g,'-')+'.txt',new Blob([logText],{type:'text/plain'}));
$('clear-log').onclick=()=>{clearedAt=new Date();logText='';$('log').textContent='';};
navigator.serial?.addEventListener('disconnect',event=>{if(event.target===transport?.port||event.port===transport?.port){monitor=false;transport=loader=null;status('Disconnected');refresh();}});
refresh();probe();
