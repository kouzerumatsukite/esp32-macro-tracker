// The converted 0CC song: its shape, and a few sounds taken from the module by hand.
import assert from 'node:assert/strict';
import {adventuresBegan} from '../dist/adventures-began.mjs';
import {projectFromJSON,newClock,advanceSong,transportTimeline} from '../dist/engine.mjs';
const p=adventuresBegan();
assert.deepEqual(projectFromJSON(JSON.parse(JSON.stringify(p))),p);
assert.equal(p.artist,'Kouzerumatsukite');assert.equal(p.voiceCount,6);assert.equal(p.songOrder.length,8);assert.equal(p.songLoopStart??0,0);
// Eight frames of 64 rows, speed 5 without a tempo.
assert.deepEqual(p.patterns.map(q=>q.rows.length),Array(8).fill(64));assert.equal(transportTimeline({...p,songLoop:false}).ticks,8*64*5);
const clock=newClock(6),frames=[];for(let i=0;i<2560;i++)frames.push(advanceSong(clock,{...p,songLoop:false}));
const at=(order,row,tick=0)=>frames.find(f=>f.orderIndex===order&&f.row===row&&f.frameInRow===tick).voices;
// Notes at the chip's own periods. Its octaves are one higher than their names: A-3 is 440 Hz.
const hz=v=>32.7032*2**((v.pitch+(v.fine??0)/256)/48),chip=(note,by=16)=>1789773/by/Math.round(1789773/16/32.7032/2**(note/12));
const cents=(v,f)=>Math.abs(1200*Math.log2(hz(v)/f)),[E3,B3,E4]=[40,47,52];
assert(cents(at(0,6)[0],chip(B3))<4);assert(cents(at(0,12)[0],chip(B3))<4);assert(cents(at(4,6,4)[0],chip(E4))<40);
assert(cents(at(0,2)[1],chip(E3))<4);assert(cents(at(0,2)[2],chip(E3,32))<4);
assert(at(0,4)[3].noiseFreq>0);assert(!(at(0,2)[3]?.volume>0));
console.log("PASS: Adventure's Began, 8 frames in 42.7 s, notes at the pitch of the chip");
