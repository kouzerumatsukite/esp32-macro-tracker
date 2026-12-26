import assert from 'node:assert/strict';
import {VOICE_COLORS,rainfallColor,rainfallOpacity,rainfallShade,isMuted,muteVoice,soloVoice,resizeSolo,scopeGestures,voiceTitleGlow} from '../dist/voice-visuals.mjs';
for (let voice=0;voice<4;voice++){
  assert.equal(rainfallColor(voice,0,'default'),VOICE_COLORS[voice]);
  assert.equal(rainfallColor(voice,255,'default'),VOICE_COLORS[voice]);
  assert.equal(rainfallColor(voice,0,'voice'),'#ffffff');
  assert.equal(rainfallColor(voice,255,'voice'),'#ffffff');
  assert.equal(rainfallColor(voice,127.5,'voice'),VOICE_COLORS[voice]);
  assert.equal(rainfallColor(voice,2.55,'voice'),rainfallColor(voice,252.45,'voice'));
  assert.equal(rainfallColor(voice,100,'duty'),rainfallColor(0,100,'duty'));
  assert.match(rainfallColor(voice,128,'duty'),/^#[0-9a-f]{6}$/);
}
assert.notEqual(rainfallColor(0,1,'duty'),rainfallColor(0,254,'duty'));
assert.equal(rainfallOpacity(0),0);assert.equal(rainfallOpacity(255),1);assert.equal(rainfallOpacity(127.5),.5);
assert.equal(rainfallOpacity(255,0,'default'),.35);
assert.equal(rainfallOpacity(255,255,'default'),1);
assert.equal(rainfallOpacity(1,127.5,'default'),.675);
assert.equal(rainfallOpacity(0,255,'default'),0);
for (const mode of ['default','voice','duty','macro']) {
  const color=rainfallColor(1,120,mode,42);
  assert.deepEqual(rainfallShade(color),[color+'ff',color+'8c']);
}
const mutes=[true,false,true,false];
let solo=soloVoice(null,2);
assert.deepEqual(mutes.map((_,v)=>isMuted(mutes,solo,v)),[true,true,false,true]);
solo=soloVoice(solo,2);
assert.deepEqual(mutes.map((_,v)=>isMuted(mutes,solo,v)),mutes);
const state=muteVoice(mutes,soloVoice(null,1),2);
assert.deepEqual(state.mutes,mutes);
assert.equal(state.solo.voice,1);
assert.deepEqual(mutes.map((_,v)=>isMuted(state.mutes,state.solo,v)),[true,false,false,true]);
const another=muteVoice(state.mutes,state.solo,3);
assert.deepEqual(mutes.map((_,v)=>isMuted(another.mutes,another.solo,v)),[true,false,false,false]);
assert.deepEqual(mutes.map((_,v)=>isMuted(another.mutes,soloVoice(another.solo,1),v)),mutes);
assert.deepEqual(mutes.map((_,v)=>isMuted(another.mutes,soloVoice(another.solo,0),v)),[false,true,true,true]);
const mutedSolo=muteVoice(mutes,soloVoice(null,2),2);
assert.deepEqual(mutes.map((_,v)=>isMuted(mutedSolo.mutes,mutedSolo.solo,v)),[true,true,true,true]);
assert.equal(resizeSolo(another.solo,1),null);
assert.deepEqual(resizeSolo(another.solo,3),{voice:1,toggles:4});
const big=Array(16).fill(false),bigSolo=muteVoice(big,soloVoice(null,0),15).solo;
assert.equal(isMuted(big,bigSolo,15),false);assert.equal(isMuted(big,bigSolo,14),true);
assert.deepEqual(muteVoice(mutes,null,1),{mutes:[true,true,true,false],solo:null});
const actions=[],tasks=new Map();let seq=0;
const g=scopeGestures(v=>actions.push(['mute',v]),v=>actions.push(['solo',v]),{schedule:f=>{tasks.set(++seq,f);return seq;},cancel:id=>tasks.delete(id)});
g.click(1);assert.deepEqual(actions,[]);g.click(1,2);g.double(1);assert.deepEqual(actions,[['solo',1]]);assert.equal(tasks.size,0);
g.click(2);[...tasks.values()].forEach(f=>f());assert.deepEqual(actions,[['solo',1],['mute',2]]);
tasks.clear();g.click(3,0);assert.deepEqual(actions.at(-1),['mute',3]);
g.click(0);g.clear();assert.equal(tasks.size,0);
console.log('PASS: classic duty brightness, shared gradient shading, triangular duty saturation, duty hue independent of voice, linear volume opacity, preserved solo mutes, click vs double click');

const palette=Array.from({length:256},(_,i)=>rainfallColor(0,128,'macro',i));
assert.equal(new Set(palette).size,256);
for(let id=0;id<256;id++){
 assert.match(palette[id],/^#[0-9a-f]{6}$/);
 for(let voice=0;voice<4;voice++)for(const duty of [0,1,128,254,255])assert.equal(rainfallColor(voice,duty,'macro',id),palette[id]);
}
assert.equal(rainfallOpacity(128,1,'macro'),128/255);
assert.equal(rainfallColor(2,0,'macro',null),VOICE_COLORS[2]);
console.log('PASS: 256 stable unique macro hues, independent of voice/duty, volume opacity preserved');

for (const duty of [1,64,128,254]) {
  assert.equal(voiceTitleGlow({duty,volume:0},true,false),0);
  assert.equal(voiceTitleGlow({duty,volume:255},true,false),44);
  assert.equal(voiceTitleGlow({duty,volume:128},true,false),22);
}
assert.equal(voiceTitleGlow({duty:255,volume:255},true,false),0);
assert.equal(voiceTitleGlow({duty:255,volume:255,noiseFreq:1},true,false),44);
assert.equal(voiceTitleGlow({duty:128,volume:255},false,false),0);
assert.equal(voiceTitleGlow({duty:128,volume:255},true,true),0);
assert.equal(voiceTitleGlow(null,true,false),0);
console.log('PASS: volume-reactive titles, silence, mute, and full-duty noise');
