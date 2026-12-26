import {SlipDecoder,RomLoader,firmwareHeader,verifyTarget,compressionSupported} from './player-flash-protocol.mjs';
import {pinForm} from './pins-ui.mjs';
import {withPins} from './board-pins.mjs';
import {fetchManifest,downloadFirmware,playerEntry} from './player-firmware-manifest.mjs';
const $=id=>document.getElementById(id),safe=!!navigator.serial&&isSecureContext;
let target='esp8266',profile='buzzer',output='pdm',catalog=null,image=null,transport=null,loader=null,busy=false,monitor=false,clearedAt=new Date(),logText='';
function log(line,raw=false){const stamp=$('timestamps').checked&&!raw?'['+new Date().toLocaleTimeString()+'] ':'';logText=(logText+stamp+line+(raw?'':'\n')).slice(-250000);$('log').textContent=logText;if($('autoscroll').checked)$('log').scrollTop=$('log').scrollHeight;}
function status(text,ok=false){$('device-status').textContent=text;$('device-status').classList.toggle('ok',ok);}
function progress(p,text){$('progress').value=p;$('progress-text').textContent=text;}
function selectedEntry(){return playerEntry(catalog?.manifest,target,profile,output);}
// The pins go into the image right before it is written or saved; the verified image itself stays as it is.
const pins=pinForm($('pins'),{chip:'esp32'});let pinsFor='pdm';
const flashBytes=()=>target==='esp32'&&Object.keys(pins.pins).length?withPins(image.bytes,pins.pins,{chip:'esp32',output:output==='stereo-pdm'?'pdm':output,stereo:output==='stereo-pdm'}):image.bytes;
function checkPins(){if(target==='esp32'&&pins.trouble){$('pins-details').open=true;throw new Error('Pins: '+pins.trouble);}}
function refresh(){
  $('pins-details').hidden=target!=='esp32';
  if(pinsFor!==output&&target==='esp32'){pinsFor=output;pins.set({output:output==='i2s'||output==='idac'?output:'pdm',stereo:output==='stereo-pdm',pins:pins.pins});}
  $('target-8266').setAttribute('aria-pressed',String(target==='esp8266'));$('target-32').setAttribute('aria-pressed',String(target==='esp32'));$('target-info').textContent=(target==='esp8266'?'ESP8266 · 4 MB flash':'Classic ESP32 · 4 MB flash')+' · merged image @ 0x00000';
    $('profile-row').hidden=target!=='esp8266'||output!=='pdm';
  for(const mode of ['pdm','stereo-pdm','i2s','idac']){
    const btn=$('output-'+mode);btn.hidden=mode==='idac'&&target==='esp8266';btn.setAttribute('aria-pressed',String(mode===output));
    btn.disabled=busy||!playerEntry(catalog?.manifest,target,mode==='pdm'?'amp':'standard',mode);
  }
  $('pinout-info').textContent=output==='stereo-pdm'?(target==='esp8266'?'Left: D7/GPIO13 + D6/GPIO12 (inverted) · Right: S3/GPIO10 + S2/GPIO9 (inverted) · OLED D2/D1':'Left: GPIO25/26 · Right: GPIO27/14 (inverted pairs)'):target==='esp8266'?(output==='i2s'?'GPIO3 = DIN · GPIO2 = LRC/WS · GPIO15 = BCLK':'GPIO3 = delta-sigma data (RX)'):
    output==='i2s'?'GPIO25 = DIN · GPIO26 = BCLK · GPIO27 = LRC/WS':output==='idac'?'GPIO25 and GPIO26 = internal DAC · line-in / amplifier only' :'GPIO25 / GPIO26 = inverted delta-sigma pair';
  $('stereo-warning').hidden=output!=='stereo-pdm'||target!=='esp8266';$('stereo-warning').textContent='Experimental: only boards exposing S2/S3, such as compatible NodeMCU. Test the board first; S2/S3 are flash pins. 40 MHz flash, fallback to left pair if HOLD cannot be disabled. Use series resistors (~150 Ω per wire for piezo); use an appropriate amplifier for magnetic buzzers.';
  $('profile-buzzer').setAttribute('aria-pressed',String(profile==='buzzer'));$('profile-amp').setAttribute('aria-pressed',String(profile==='amp'));
  $('profile-buzzer').disabled=busy||!playerEntry(catalog?.manifest,'esp8266','buzzer');
  $('profile-amp').disabled=busy;
  if(output==='stereo-pdm')$('target-info').textContent+=target==='esp8266'?' · Experimental four-pin stereo · 100% volume':' · Differential stereo · 250% volume';else if(output!=='pdm')$('target-info').textContent+=' · '+(output==='i2s'?'External I²S DAC':'Internal DAC')+(catalog?.manifest?.schema>=4?' stereo':'')+' · 100% volume';else if(target==='esp8266')$('target-info').textContent+=' · '+(profile==='buzzer'?'Buzzer 250% (rounded peaks)':'Amp 100% (cleaner peaks)');else $('target-info').textContent+=' · Delta-sigma/PDM · 250% startup volume';
  $('load-latest').disabled=busy||!selectedEntry();$('download-bin').disabled=busy||!image;$('local-bin').disabled=busy;$('target-8266').disabled=busy;$('target-32').disabled=busy;$('reload-build').disabled=busy;
  const compression=$('compression');
  for(const opt of compression.options)opt.disabled=!compressionSupported(target,opt.value);
  if(!compressionSupported(target,compression.value))compression.value='raw';
  compression.disabled=busy;$('baud').disabled=busy;
  $('compression-info').textContent=compression.value==='xz'?'ESPemu MIT RAM stub: strict sector readback and CRC. No skipped sectors.':compression.value==='deflate'?'ESP32 ROM zlib transfer: compressed blocks acknowledged, no full flash readback.':target==='esp8266'?'Uncompressed ROM transfer. ESP8266 ROM does not support zlib; choose xz for compression.':'Uncompressed ROM transfer. Choose zlib for compression.';
  $('detect').disabled=busy||!transport;$('connect').disabled=busy||!safe||!!transport;$('disconnect').disabled=busy||!transport;$('flash').disabled=busy||!image||loader?.chip!==target;$('reset').disabled=busy||!transport;
  $('monitor').disabled=busy||!transport;$('monitor').textContent=monitor?'Stop monitor':'Start monitor';$('monitor-state').textContent=monitor?'Monitor ON · 115200':'Idle';$('uart-line').disabled=busy||!monitor;$('send-line').disabled=busy||!monitor;
  $('image-info').textContent=image?image.name+' · '+image.bytes.length.toLocaleString()+' B · '+(image.verified?'SHA-256 verified':'Local image · header checked'):'No image loaded.';
  if(transport&&!busy&&loader?.chip)status('Detected '+loader.chip.toUpperCase(),true);
}
$('compression').onchange=refresh;
function choose(chip){target=chip;output='pdm';image=null;refresh();}for(const mode of ['pdm','stereo-pdm','i2s','idac'])$('output-'+mode).onclick=()=>{output=mode;image=null;refresh();};$('profile-buzzer').onclick=()=>{profile='buzzer';image=null;refresh();};$('profile-amp').onclick=()=>{profile='amp';image=null;refresh();};$('target-8266').onclick=()=>choose('esp8266');$('target-32').onclick=()=>choose('esp32');$('compat').hidden=safe;
async function probe(){$('build-info').textContent='Checking the latest successful CI build…';catalog=null;refresh();try{catalog=await fetchManifest();if(!playerEntry(catalog.manifest,'esp8266',profile)){profile='amp';image=null;}if(!selectedEntry()){output='pdm';image=null;}$('build-info').textContent='Published build '+catalog.manifest.commit.slice(0,12)+' · '+catalog.manifest.firmware.length+' images / two chips';}catch(error){$('build-info').textContent=error.message;}refresh();}
$('reload-build').onclick=probe;
$('load-latest').onclick=async()=>{const entry=selectedEntry();if(busy||!entry)return;busy=true;refresh();try{image={...await downloadFirmware(entry,catalog.url,fetch,catalog.manifest.commit),name:entry.file,chip:entry.chip};log('Verified '+entry.file+' SHA-256.');}catch(e){image=null;log(e.message);}finally{busy=false;refresh();}};
$('local-bin').onchange=async e=>{const file=e.target.files?.[0];e.target.value='';if(!file||busy)return;try{const bytes=new Uint8Array(await file.arrayBuffer());firmwareHeader(bytes,target);image={bytes,name:file.name,chip:target,verified:false};}catch(error){image=null;log(error.message);}refresh();};
function save(name,blob){const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
$('download-bin').onclick=()=>{if(!image)return;try{checkPins();const patched=target==='esp32'&&Object.keys(pins.pins).length;save(patched?image.name.replace(/(-pins)?\.bin$/i,'')+'-pins.bin':image.name,new Blob([flashBytes()],{type:'application/octet-stream'}));}catch(e){log(e.message);}};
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
$('detect').onclick=()=>work(async()=>{monitor=false;transport.clear();if(transport.baud!==115200)await transport.reopen(115200);await loader.detect();progress(0,'Choose the matching image, then Flash player.');});
$('disconnect').onclick=()=>work(async()=>{monitor=false;await transport.close();transport=loader=null;status('Disconnected');log('Serial disconnected.');});
$('reset').onclick=()=>work(async()=>{monitor=false;await loader.hardReset();if(transport.baud!==115200)await transport.reopen(115200);status('Connected · reset',true);});
$('flash').onclick=()=>{try{verifyTarget(loader?.chip,target);if(!image)return;checkPins();$('confirm-info').textContent=image.name+' · '+image.bytes.length.toLocaleString()+' bytes → '+target.toUpperCase()+' · '+$('compression').selectedOptions[0].textContent+(target==='esp32'&&Object.keys(pins.pins).length?' · with your pins':'');$('confirm').showModal();}catch(e){log(e.message);}};
$('cancel-flash').onclick=()=>$('confirm').close();
$('confirm-flash').onclick=()=>{$('confirm').close();work(async()=>{if(!image)throw new Error('No image selected.');monitor=false;status('Flashing…');await loader.flash(flashBytes(),target,Number($('baud').value),$('compression').value);status('Firmware written',true);if(transport.baud!==115200)await transport.reopen(115200);monitor=$('auto-monitor').checked;await loader.hardReset();log('Board reset; player boot is not yet verified.');});};
$('monitor').onclick=()=>work(async()=>{if(transport.baud!==115200)await transport.reopen(115200);monitor=!monitor;transport.clear();loader.chip=null;log(monitor?'Serial monitor ON (115200)':'Serial monitor OFF');status('Connected · 115200',true);});
async function send(){if(!monitor||!transport)return;try{await transport.write(new TextEncoder().encode($('uart-line').value+'\r\n'));$('uart-line').value='';}catch(e){log(e.message);}}
$('send-line').onclick=send;$('uart-line').onkeydown=e=>{if(e.key==='Enter')send();};
$('copy-log').onclick=async()=>{try{await navigator.clipboard.writeText(logText);log('Copied terminal.');}catch{log('Clipboard unavailable; select and copy the terminal text.');}};
$('save-log').onclick=()=>save('esplog_'+clearedAt.toISOString().replace(/[:.]/g,'-')+'.txt',new Blob([logText],{type:'text/plain'}));
$('clear-log').onclick=()=>{clearedAt=new Date();logText='';$('log').textContent='';};
navigator.serial?.addEventListener('disconnect',event=>{if(event.target===transport?.port||event.port===transport?.port){monitor=false;transport=loader=null;status('Disconnected');refresh();}});
refresh();probe();
