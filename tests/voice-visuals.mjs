import assert from 'node:assert/strict';
import {VOICE_COLORS,rainfallColor,rainfallOpacity,isMuted,muteVoice,soloVoice,scopeGestures} from '../dist/voice-visuals.mjs';
for (let voice=0;voice<4;voice++){
  assert.equal(rainfallColor(voice,0,'voice'),'#ffffff');
  assert.equal(rainfallColor(voice,255,'voice'),'#ffffff');
  assert.equal(rainfallColor(voice,127.5,'voice'),VOICE_COLORS[voice]);
  assert.equal(rainfallColor(voice,2.55,'voice'),rainfallColor(voice,252.45,'voice'));
  assert.equal(rainfallColor(voice,100,'duty'),rainfallColor(0,100,'duty'));
  assert.match(rainfallColor(voice,128,'duty'),/^#[0-9a-f]{6}$/);
}
assert.notEqual(rainfallColor(0,1,'duty'),rainfallColor(0,254,'duty'));
assert.equal(rainfallOpacity(0),0);assert.equal(rainfallOpacity(255),1);assert.equal(rainfallOpacity(127.5),.5);
const mutes=[true,false,true,false];
let solo=soloVoice(null,2);
assert.deepEqual(mutes.map((_,v)=>isMuted(mutes,solo,v)),[true,true,false,true]);
solo=soloVoice(solo,2);
assert.deepEqual(mutes.map((_,v)=>isMuted(mutes,solo,v)),mutes);
assert.deepEqual(muteVoice(mutes,1,2),{mutes:[true,false,false,false],solo:null});
assert.deepEqual(muteVoice(mutes,null,1),{mutes:[true,true,true,false],solo:null});
const actions=[],tasks=new Map();let seq=0;
const g=scopeGestures(v=>actions.push(['mute',v]),v=>actions.push(['solo',v]),{schedule:f=>{tasks.set(++seq,f);return seq;},cancel:id=>tasks.delete(id)});
g.click(1);assert.deepEqual(actions,[]);g.click(1,2);g.double(1);assert.deepEqual(actions,[['solo',1]]);assert.equal(tasks.size,0);
g.click(2);[...tasks.values()].forEach(f=>f());assert.deepEqual(actions,[['solo',1],['mute',2]]);
tasks.clear();g.click(3,0);assert.deepEqual(actions.at(-1),['mute',3]);
g.click(0);g.clear();assert.equal(tasks.size,0);
console.log('PASS: triangular duty saturation, duty hue independent of voice, linear volume opacity, preserved solo mutes, click vs double click');
