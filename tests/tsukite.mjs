// The converted FamiTracker song: its shape, and a few sounds taken from the module by hand.
import assert from 'node:assert/strict';
import {tsukiteTheBananafox} from '../dist/tsukite-the-bananafox.mjs';
import {projectFromJSON,newClock,advanceSong,transportTimeline,noiseFrequency} from '../dist/engine.mjs';
const p=tsukiteTheBananafox();
assert.deepEqual(projectFromJSON(JSON.parse(JSON.stringify(p))),p);
assert.equal(p.artist,'Kouzerumatsukite');assert.equal(p.voiceCount,9);assert.equal(p.songOrder.length,12);assert.equal(p.songLoopStart,3);assert.equal(p.patterns.length,13);
// Frame 00 ends after 8 rows and frame 06 after 32. Speed 6 in the first two, 3 after that, at tempo 100.
assert.deepEqual(p.patterns.slice(0,12).map(q=>q.rows.length),[8,64,64,64,64,64,32,64,64,64,64,64]);
assert.equal(transportTimeline({...p,songLoop:false}).ticks,(8+64)*9+(64*9+32)*4.5);
const clock=newClock(9),frames=[];for(let i=0;i<3384;i++)frames.push(advanceSong(clock,{...p,songLoop:false}));
const at=(order,row,tick=0)=>frames.find(f=>f.orderIndex===order&&f.row===row&&f.frameInRow===tick).voices;
const hz=v=>32.7032*2**((v.pitch+(v.fine??0)/256)/48),cpu=1789773;
// Frame 01 row 00: F-1 on the saw, A-3 on MMC5 pulse 1 (period 253), and the noise drum's first fixed note, 6 = period 254.
const cents=(v,f)=>Math.abs(1200*Math.log2(hz(v)/f));
assert(cents(at(1,0)[6],cpu/14/1464)<4);assert(cents(at(1,0)[7],cpu/16/254)<4);assert.equal(at(1,0)[7].duty,128);
assert(Math.abs(noiseFrequency(at(1,0)[3].noiseFreq)/(cpu/254)-1)<.016);
// The fixed-note drums of the triangle fall from the same pitch on every note, an octave below the pulses.
assert(at(1,4)[2].pitch>at(1,4,1)[2].pitch);
console.log('PASS: Tsukite the Bananafox, 12 frames in 56.4 s, notes and noise at the pitch of the chip');
