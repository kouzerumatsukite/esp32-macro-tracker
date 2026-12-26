// The C player must emit exactly what the tracker emits, tick by tick, for every song,
// and its audio must match the web renderer. Needs gcc (or set CC).
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, writeFileSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {songsToC, builtInSongs, SAMPLE_RATE} from '../tools/songs-to-c.mjs';
import {newClock, advanceSong, engineHz, voiceCount, blankMacro, blankPattern, starterProject, resizeProjectVoices, continuingRelease} from '../../dist/engine.mjs';
import {panMono, panGains} from '../../dist/macro-columns.mjs';
import {mixGain, panned} from '../../dist/mixer.mjs';
import {PwmRenderer, sampleBoundary} from '../../dist/audio-buffer.mjs';

const here = dirname(fileURLToPath(import.meta.url)), dir = mkdtempSync(join(tmpdir(), 'player-'));
// An isolated register fixture verifies byte indexing across words, 0 (PWM),
// independent noise rates, full duty noise, held steps, and the gate.
const fixture=resizeProjectVoices(starterProject(false),1), m=blankMacro('Noise gate fixture',5);
m.noiseFreq=Array(256).fill(0);
[255,128,1,0,254].forEach((v,i)=>m.noiseFreq[i]=v);
[255,128,0,128,192].forEach((v,i)=>m.duties[i]=v);
m.rate=1/8;
fixture.name='Noise register fixture';fixture.macros=[m];fixture.patterns=[blankPattern('Register fixture',16,1)];
fixture.patterns[0].rows[0][0]={base:144,macro:0};
fixture.songOrder=[0];fixture.songLoop=false;
const builtins=await builtInSongs();
const grooveFixture=resizeProjectVoices(starterProject(false),1);
grooveFixture.name='Silent groove timing fixture';
grooveFixture.groove=[7,5,256,1];grooveFixture.framesPerRow=7;grooveFixture.tempo=215;
grooveFixture.patterns=[blankPattern('Silent A',5,1),blankPattern('Silent B',3,1)];
grooveFixture.songOrder=[0,1,0];grooveFixture.songLoop=false;
// Voices with their own sequences (once, looped, shorter, longer, shared) and slots with their own groove.
const lanesFixture=resizeProjectVoices(starterProject(false),3);
lanesFixture.name='Lanes fixture';lanesFixture.tempo=170;lanesFixture.groove=[7,5];lanesFixture.framesPerRow=7;
lanesFixture.patterns=[[16,144],[3,96],[7,60],[24,180]].map(([rows,base],i)=>{
  const p=blankPattern('L'+i,rows,3);p.loopend=rows;p.loop=true;
  for(let v=0;v<3;v++)for(let r=v;r<rows;r+=2+v)p.rows[r][v]=r%5===4?{base:null,macro:null,volume:r%16}:{base:base+r+v*8,macro:r%lanesFixture.macros.length};
  return p;
});
lanesFixture.macros[0].resetPhase=true;
lanesFixture.songOrder=[0,0,1,3,0];lanesFixture.songLoop=false;
lanesFixture.songSlots=[null,{lanes:[null,{pattern:1,loop:true},{pattern:2,loop:false}],groove:[3,9,4,4,5]},
  {lanes:[{pattern:3,loop:false},null,null]},{lanes:[{pattern:2,loop:true},{pattern:2,loop:true},{pattern:1,loop:false}],groove:[1]},{groove:Array.from({length:256},(_,i)=>1+i%7)}];
// Every optional macro column with ABS and REL steps mixed, slow rates, and macros that go on from each other.
const columnsFixture=resizeProjectVoices(starterProject(false),4);
let seed=7;const random=n=>(seed=(seed*1103515245+12345)%2147483648)%n;
const bytes=(n=256)=>Array.from({length:256},()=>random(n)), flags=()=>Array.from({length:256},()=>random(2)===1);
columnsFixture.name='Columns fixture';columnsFixture.framesPerRow=5;
columnsFixture.macros=Array.from({length:12},(_,i)=>({...blankMacro('C'+i,3+random(20)),rate:1/2**random(3),pitches:bytes(24),duties:bytes(),volumes:bytes(),
  ...(i%2?{dutyRelative:flags()}:{}),...(i%3?{volumeRelative:flags()}:{}),...(i%4===1?{noiseFreq:bytes(3).map(v=>v&&bytes()[0])}:i%4?{noise:bytes(),noiseOn:flags(),noiseRelative:flags()}:{}),
  ...(i%5?{pan:bytes(),panRelative:flags()}:{}),...(i%3===1?{phase:bytes(),phaseRelative:flags()}:{}),...(i%5<3?{fine:bytes(),fineRelative:flags()}:{}),...(i%4===0?{resetPhase:true}:{})}));
columnsFixture.macros.push(continuingRelease('Release'));
columnsFixture.patterns=[blankPattern('C',200,4)];columnsFixture.patterns[0].loopend=200;
for(let r=0;r<200;r++)for(let v=0;v<4;v++)if(random(4)===0)columnsFixture.patterns[0].rows[r][v]={base:60+random(120),macro:random(13),...(random(3)?{}:{volume:random(16)})};
columnsFixture.songOrder=[0];columnsFixture.songLoop=false;
// Rows with a length of their own: some above 256 frames (two bytes each), some below, one slot with a groove as well.
const rowsFixture=resizeProjectVoices(starterProject(false),1);
Object.assign(rowsFixture,{name:'Row length fixture',groove:[7,5],framesPerRow:7,tempo:131,songOrder:[0,1,2,0],songLoop:false,songSlots:[null,null,null,{groove:[4,9,2]}],
  patterns:[{...blankPattern('Long rows',5,1),frames:[null,700,null,257]},{...blankPattern('Short rows',4,1),frames:[1,256]},blankPattern('Groove only',3,1)]});
rowsFixture.patterns.forEach((pattern,i)=>{pattern.rows[1][0]={base:100+i*8,macro:0};});
// A song groove with rows above 256 frames, next to slots with a short, a long and no groove of their own; and one long constant length.
const longGrooveFixture=resizeProjectVoices(starterProject(false),1);
Object.assign(longGrooveFixture,{name:'Long groove fixture',groove:[649,5,300],framesPerRow:649,tempo:143,timingHz:1920,songOrder:[0,1,0,1],songLoop:false,songSlots:[null,{groove:[7,5]},null,{groove:[9999,2]}],
  patterns:[blankPattern('Five',5,1),blankPattern('Four',4,1)]});
const longRowFixture={...structuredClone(longGrooveFixture),name:'Long constant rows',groove:[480],framesPerRow:480,songSlots:undefined};
for(const f of [longGrooveFixture,longRowFixture])f.patterns.forEach((pattern,i)=>pattern.rows.forEach((row,r)=>{row[0]={base:90+r*6+i,macro:0};}));
// Every voice at another volume and place, over macros that pan by themselves.
const mixerFixture={...structuredClone(columnsFixture),name:'Mixer fixture',mixer:[{volume:35},{pan:-90},{volume:180,pan:60},{name:'Off',volume:0}]};
// More macros than a byte can count, macros of thousands of steps at the fastest clock, and more than 64 KB of curves.
const hugeFixture=resizeProjectVoices(starterProject(false),2);
const walk=(n,step,from=128)=>{let at=from;return Array.from({length:Math.max(256,n)},()=>at=Math.max(0,Math.min(255,at+random(2*step+1)-step)));};
Object.assign(hugeFixture,{name:'Huge fixture',timingHz:1920,framesPerRow:480,songOrder:[0],songLoop:false,patterns:[blankPattern('Huge',44,2)]});
hugeFixture.macros=Array.from({length:300},(_,i)=>{const n=[4,300,3000,16384][i<290?0:i%4],m=blankMacro('H'+i,n);
  return {...m,loopstart:random(n),pitches:walk(n,3,40),duties:walk(n,30),volumes:walk(n,40),phase:Array.from({length:Math.max(256,n)},()=>random(256)),phaseRelative:Array.from({length:Math.max(256,n)},()=>random(4)>0)};});
hugeFixture.patterns[0].rows.forEach((row,r)=>{row[r&1]={base:120+random(40),macro:r%5?290+random(10):random(300)};});
const {out, packed} = songsToC([...builtins,hugeFixture,fixture,grooveFixture,lanesFixture,columnsFixture,mixerFixture,rowsFixture,longGrooveFixture,longRowFixture]);
writeFileSync(dir + '/songs.c', out);
for (const sides of [1, 2]) execFileSync(process.env.CC ?? 'gcc', ['-O2', '-DSTEREO=' + (sides - 1), '-I' + here + '/../src', here + '/host.c', here + '/../src/player.c', dir + '/songs.c', '-o', dir + '/host' + sides]);
const SECONDS = 12;
let ticks = 0, worst = -Infinity;
packed.forEach(({song, level}, index) => {
  for (const sides of [2, 1]) execFileSync(dir + '/host' + sides, [dir + '/ticks', dir + '/pcm' + sides, String(index), String(SECONDS)]);
  const raw = readFileSync(dir + '/ticks'), got = new Int16Array(raw.buffer, raw.byteOffset, raw.length / 2);
  const count = voiceCount(song), once = {...song, songLoop: false}, clock = newClock(count);
  let at = 0;
  for (;; ticks++) {
    const frame = advanceSong(clock, once);
    if (frame.row === null) break;
    for (let v = 0; v < count; v++, at += 6) {
      const s = frame.voices[v];
      if ((s ? s.pitch : -999) !== got[at] || (s ? s.duty : 0) !== got[at + 1] || (s ? s.volume : 0) !== got[at + 2] || (s?.noiseFreq ?? 0) !== got[at + 3] || (s?.pan ?? 0) !== got[at + 4] || (s?.fine ?? 0) !== got[at + 5])
        assert.fail(song.name + ' tick ' + frame.tick + ' voice ' + (v + 1) + ': tracker ' + JSON.stringify(s && [s.pitch, s.duty, s.volume, s.noiseFreq, s.pan, s.fine]) + ', C ' + got.slice(at, at + 6));
    }
  }
  assert.equal(at, got.length, song.name + ': same length');

  const [pcm, pcm2] = [1, 2].map(sides => {const raw = readFileSync(dir + '/pcm' + sides); return new Int32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));});
  // One output, and the left and right one of the stereo builds.
  const outputs = [{pcm, step: 1, at: 0, gain: panMono}, {pcm: pcm2, step: 2, at: 0, gain: p => panGains(p)[0]}, {pcm: pcm2, step: 2, at: 1, gain: p => panGains(p)[1]}];
  const web = new PwmRenderer(SAMPLE_RATE, count), clock2 = newClock(count), n = pcm.length;
  const mixes = outputs.map(() => new Float64Array(n + 8192)), bus = Math.min(1, 4 / count), channels = Array.from({length: count}, () => new Float64Array(n + 8192));
  for (let tick = 0; ; tick++) {
    const from = Math.round(sampleBoundary(tick, SAMPLE_RATE, engineHz(song))), to = Math.round(sampleBoundary(tick + 1, SAMPLE_RATE, engineHz(song)));
    if (from >= n) break;
    const voices = panned(advanceSong(clock2, once).voices, song), end = Math.min(to, n + 8000);
    web.render(channels, from, end - from, voices);
    outputs.forEach((o, k) => voices.forEach((s, v) => {
      const gain = bus * mixGain(song, v) * (s?.pan === undefined ? 1 : o.gain(s.pan));
      for (let i = from; i < end; i++) mixes[k][i] += channels[v][i] * gain;
    }));
  }
  outputs.forEach((o, k) => {
    const mix = mixes[k];
    let error = 0, power = 0;
    for (let i = 0; i < n; i++) {
      power += mix[i] ** 2; error += (o.pcm[i * o.step + o.at] / 2 ** 26 / level.boost - mix[i]) ** 2;
    }
    const db = power ? 10 * Math.log10(error / power) : -Infinity;
    worst = Math.max(worst, db);
    if (process.env.VERBOSE) console.log(db.toFixed(1).padStart(7) + ' dB  ' + ['mono ', 'left ', 'right'][k] + '  ' + song.name);
    assert.ok(!power || db < -20, song.name + ': audio differs from the web renderer, ' + db.toFixed(1) + ' dB');
  });
});
assert(packed[builtins.length].wide&&packed[builtins.length].parts.curves>65536&&!packed.some((p,i)=>p.wide&&i!==builtins.length));
console.log(builtins.length + ' songs + huge macros, noise, silent groove, lanes, columns, mixer, row length and long groove fixtures, ' + ticks + ' engine ticks identical; mono, left and right audio differ by at most ' + worst.toFixed(1) + ' dB');

execFileSync(process.env.CC ?? 'gcc', ['-O1', '-I' + here + '/../src', here + '/oled.c', here + '/../src/font.c', '-o', dir + '/oled']);
process.stdout.write('OLED: ' + execFileSync(dir + '/oled'));

execFileSync(process.env.CC ?? 'gcc', ['-O1', '-fsanitize=undefined', '-fno-sanitize-recover=undefined', '-I' + here + '/../src', here + '/rain.c', here + '/../src/player.c', '-o', dir + '/rain']);
process.stdout.write(execFileSync(dir + '/rain'));

execFileSync(process.env.CC ?? 'gcc', ['-O1', '-fsanitize=undefined', '-fno-sanitize-recover=undefined', '-I' + here + '/../src', here + '/groove.c', here + '/../src/player.c', '-o', dir + '/groove']);
process.stdout.write(execFileSync(dir + '/groove'));
