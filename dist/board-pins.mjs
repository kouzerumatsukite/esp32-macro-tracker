// The player's pins, as in esp32/src/pins.c: a small block at 0x9000 of the flash names the ones that differ from the usual.
import {crc32} from './player-flash-protocol.mjs';
export const PIN_SLOTS = ['sound', 'sound2', 'sound3', 'right', 'right2', 'button', 'led', 'ledOn', 'sda', 'scl'], PIN_NONE = 255, PIN_USUAL = 254, PIN_PLACE = 0x9000;
const list = text => text.split(' ').flatMap(p => {const [a, b = a] = p.split('-').map(Number); return Array.from({length: b - a + 1}, (_, i) => a + i);});
const chip = (name, usable, usual) => ({name, usable: list(usable), usual: [...usual, PIN_USUAL, PIN_USUAL]});
// usual: sound, upside down, LRC; right, upside down; button, LED, LED lit by
export const PIN_CHIPS = {
  esp32: chip('ESP32', '0 2 4 5 13-19 21-23 25-27 32 33', [25, 26, 27, 27, 14, 0, 2, 1]),
  esp32c3: chip('ESP32-C3', '0-10 20 21', [3, 4, 10, 255, 255, 9, 8, 0]),
  esp32s3: chip('ESP32-S3', '0-18 21 33-44 47 48', [1, 2, 4, 4, 7, 0, 21, 0]),
  esp32c6: chip('ESP32-C6', '0-11 15-23', [1, 2, 18, 255, 255, 9, 15, 1]),
  esp32h2: chip('ESP32-H2', '0-5 8-14 22-25', [4, 5, 10, 255, 255, 9, 13, 1]),
  esp32s2: chip('ESP32-S2', '0-18 21 33-44', [3, 5, 7, 255, 255, 0, 15, 1]),
};
export const pinChip = name => Object.keys(PIN_CHIPS).find(k => PIN_CHIPS[k].name === name) ?? null;

// {sound: 5, sound2: null, sda: 8, scl: 9}: a number = that pin, null = none, left out = the usual one.
export function pinSlots(pins) {
  return Uint8Array.from(PIN_SLOTS, name => {const v = pins[name]; return v === undefined ? PIN_USUAL : v === null ? PIN_NONE : v;});
}
// Why these pins do not work, in words; '' = they do. The player checks the same.
export function pinTrouble(id, pins, {output = 'pdm', stereo = false} = {}) {
  const {usable, usual, name} = PIN_CHIPS[id], slots = pinSlots(pins), value = i => slots[i] === PIN_USUAL ? usual[i] : slots[i];
  if(stereo&&id!=='esp32'&&id!=='esp32s3')return "Stereo PDM is only supported by ESP32 and ESP32-S3.";
  if(output==='idac'&&id!=='esp32')return "Internal DAC is only supported by classic ESP32.";
  const label = {sound: 'Sound', sound2: output === 'i2s' ? 'BCLK' : 'Second sound pin', sound3: 'LRC', right: 'Right side', right2: 'Second right pin', button: 'Button', led: 'LED', sda: 'OLED SDA', scl: 'OLED SCL'};
  const used = PIN_SLOTS.filter(s => s !== 'ledOn' && (s !== 'sound3' || output === 'i2s') && (!s.startsWith('right') || stereo) && (!/^sound2?$/.test(s) || output !== 'idac'));
  if (slots[0] === PIN_NONE || (output === 'i2s' && (slots[1] === PIN_NONE || slots[2] === PIN_NONE))) return 'The audio output needs its primary pins.';
  if (output === 'idac' && used.some(s => [25,26].includes(value(PIN_SLOTS.indexOf(s))))) return 'GPIO25 and GPIO26 are reserved for the internal DAC.';
  if (value(5) !== PIN_NONE && value(5) === value(6)) return 'Button and LED cannot share a pin.';
  for (const s of used) {const v = value(PIN_SLOTS.indexOf(s)); if (v < PIN_USUAL && !usable.includes(v)) return `${label[s]}: GPIO${v} cannot be used on the ${name}.`;}
  const taken = new Map(), sounds = used.filter(s => /^(sound|right)/.test(s));
  for (const s of [...sounds, ...['sda', 'scl'].filter(s => used.includes(s)), ...['button', 'led'].filter(s => used.includes(s))]) {
    const v = value(PIN_SLOTS.indexOf(s)), other = taken.get(v);
    if (v >= PIN_USUAL) continue;
    if (other && !(['button', 'led'].includes(s) && !sounds.includes(other))) return `GPIO${v} is used twice: ${label[other]} and ${label[s]}.`;   // the button and the LED give way to the OLED
    if (!other) taken.set(v, s);
  }
  if ((slots[8] >= PIN_USUAL || slots[9] >= PIN_USUAL) && slots[8] !== slots[9]) return 'The OLED needs both SDA and SCL.';
  return '';
}
export function pinBlock(pins) {
  const b = new Uint8Array(24), v = new DataView(b.buffer);
  v.setUint32(0, 0x504B5254, true); v.setUint32(4, 1, true); b.set(pinSlots(pins), 8); v.setUint32(20, crc32(b.subarray(0, 20)), true);
  return b;
}
// A copy of a whole player image (made for address 0) with these pins in it.
export function withPins(image, pins, {chip: selected, output = "pdm", stereo = false} = {}) {
  if (image.length < 0x10018 || image[0x8000] !== 0xAA || image[0x8001] !== 0x50 || image[0x10000] !== 0xE9) throw new Error('This is not a whole ESP32 player image.');
  const family={esp32:0,esp32s2:2,esp32c3:5,esp32s3:9,esp32c6:13,esp32h2:16};
  const header=new DataView(image.buffer,image.byteOffset,image.byteLength), id=header.getUint16(0x1000c,true);
  const chip=Object.keys(family).find(k=>family[k]===id);
  if(!chip||(selected&&chip!==selected))throw new Error('This image is for another ESP32 chip.');
  const boot=chip==='esp32'||chip==='esp32s2'?0x1000:0;
  if(image[boot]!==0xe9||header.getUint16(boot+12,true)!==id)throw new Error('The bootloader does not match the player chip.');
  const problem=pinTrouble(chip,pins,{output,stereo});if(problem)throw new Error(problem);
  const copy = image.slice(), old = copy.subarray(PIN_PLACE, PIN_PLACE + 0x5000), v = new DataView(old.buffer,old.byteOffset);
  // A valid, unencrypted, non-overlapping NVS partition must cover the pin block.
  const table=new DataView(copy.buffer,copy.byteOffset); let found=false,ended=false;
  for(let at=0x8000;at<0x8c00;at+=32){
    const magic=table.getUint16(at,true);
    if(magic===0xffff||magic===0xebeb){ended=true;break;}
    if(magic!==0x50aa)throw new Error('Invalid partition table.');
    const begin=table.getUint32(at+4,true),size=table.getUint32(at+8,true);
    if(begin<0xe000 && begin+size>PIN_PLACE){
      if(found||table.getUint16(at+2,true)!==0x0201||begin!==PIN_PLACE||size!==0x5000||table.getUint32(at+28,true))throw new Error('The expected NVS partition is not reserved.');
      found=true;
    }
  }
  if(!ended||!found)throw new Error('The expected NVS partition is not reserved.');
  const own=v.getUint32(0,true)===0x504B5254&&v.getUint32(4,true)===1&&v.getUint32(20,true)===crc32(old.subarray(0,20));
  if (old.subarray(own?24:0).some(b => b !== 255)) throw new Error('Something else is where the pins belong.');
  old.fill(255); if (Object.keys(pins).length) old.set(pinBlock(pins));
  return copy;
}
