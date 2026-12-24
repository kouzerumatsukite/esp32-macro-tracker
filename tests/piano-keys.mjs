import assert from 'node:assert/strict';
import {pianoKeyPitch, trackerPitchLabel, parsePitch} from '../dist/engine.mjs';
const lower=['KeyZ','KeyS','KeyX','KeyD','KeyC','KeyV','KeyG','KeyB','KeyH','KeyN','KeyJ','KeyM'];
const upper=['KeyQ','Digit2','KeyW','Digit3','KeyE','KeyR','Digit5','KeyT','Digit6','KeyY','Digit7','KeyU'];
const names=['C-','C#','D-','D#','E-','F-','F#','G-','G#','A-','A#','B-'];
for (const [keys,normal,shifted] of [[lower,3,2],[upper,4,5]]) {
  keys.forEach((code,i)=>{
    for (const [shift,octave] of [[false,normal],[true,shifted]]) {
      const value=pianoKeyPitch(code,shift);
      assert.equal(value,(octave-1)*48+i*4);
      assert.equal(trackerPitchLabel(value),names[i]+octave);
      assert.equal(parsePitch(trackerPitchLabel(value)),value);
    }
  })
}
for (const code of ['Digit1','Digit4','KeyA','KeyK','Space','Enter','ArrowDown','ShiftLeft','']) assert.equal(pianoKeyPitch(code),null);
for (const [keys,octave,shifted] of [
  [['Comma','KeyL','Period','Semicolon','Slash'],4,3],
  [['KeyI','Digit9','KeyO','Digit0','KeyP','BracketLeft','Equal','BracketRight'],5,6]
]) keys.forEach((code,i)=>{
  assert.equal(pianoKeyPitch(code),(octave-1)*48+i*4);
  assert.equal(pianoKeyPitch(code,true),(shifted-1)*48+i*4);
  assert.equal(trackerPitchLabel(pianoKeyPitch(code,true)),names[i]+shifted);
});
for(let i=0;i<256;i++) assert.equal(parsePitch(trackerPitchLabel(i)),i);
console.log('PASS: all 74 normal/shifted piano mappings and 256 note labels round-trip');
