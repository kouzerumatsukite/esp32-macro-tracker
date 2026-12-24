// The C player must emit exactly what the tracker emits, tick by tick, for every song,
// and its audio must match the web renderer. Needs gcc (or set CC).
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, writeFileSync, readFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {songsToC, builtInSongs, SAMPLE_RATE} from '../tools/songs-to-c.mjs';
import {newClock, advanceSong, engineHz, voiceCount, blankMacro, blankPattern, starterProject, resizeProjectVoices} from '../../dist/engine.mjs';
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
const {out, packed} = songsToC([...builtins,fixture,grooveFixture]);
writeFileSync(dir + '/songs.c', out);
execFileSync(process.env.CC ?? 'gcc', ['-O2', '-I' + here + '/../src', here + '/host.c', here + '/../src/player.c', dir + '/songs.c', '-o', dir + '/host']);
const SECONDS = 12;
let ticks = 0, worst = -Infinity;
packed.forEach(({song, level}, index) => {
  execFileSync(dir + '/host', [dir + '/ticks', dir + '/pcm', String(index), String(SECONDS)]);
  const raw = readFileSync(dir + '/ticks'), got = new Int16Array(raw.buffer, raw.byteOffset, raw.length / 2);
  const count = voiceCount(song), once = {...song, songLoop: false}, clock = newClock(count);
  let at = 0;
  for (;; ticks++) {
    const frame = advanceSong(clock, once);
    if (frame.row === null) break;
    for (let v = 0; v < count; v++, at += 4) {
      const s = frame.voices[v];
      if ((s ? s.pitch : -999) !== got[at] || (s ? s.duty : 0) !== got[at + 1] || (s ? s.volume : 0) !== got[at + 2] || (s?.noiseFreq ?? 0) !== got[at + 3])
        assert.fail(song.name + ' tick ' + frame.tick + ' voice ' + (v + 1) + ': tracker ' + JSON.stringify(s && [s.pitch, s.duty, s.volume]) + ', C ' + got.slice(at, at + 4));
    }
  }
  assert.equal(at, got.length, song.name + ': same length');

  const pcmRaw = readFileSync(dir + '/pcm'), pcm = new Int32Array(pcmRaw.buffer.slice(pcmRaw.byteOffset, pcmRaw.byteOffset + pcmRaw.length));
  const web = new PwmRenderer(SAMPLE_RATE, count), clock2 = newClock(count), n = pcm.length;
  const mix = new Float64Array(n + 8192), channels = Array.from({length: count}, () => new Float64Array(n + 8192));
  for (let tick = 0; ; tick++) {
    const from = Math.round(sampleBoundary(tick, SAMPLE_RATE, engineHz(song))), to = Math.round(sampleBoundary(tick + 1, SAMPLE_RATE, engineHz(song)));
    if (from >= n) break;
    web.render(channels, from, Math.min(to, n + 8000) - from, advanceSong(clock2, once).voices);
  }
  const bus = Math.min(1, 4 / count);
  let error = 0, power = 0;
  for (let i = 0; i < n; i++) {
    for (const ch of channels) mix[i] += ch[i] * bus;
    power += mix[i] ** 2; error += (pcm[i] / 2 ** 26 / level.boost - mix[i]) ** 2;
  }
  const db = power ? 10 * Math.log10(error / power) : -Infinity;
  worst = Math.max(worst, db);
  if (process.env.VERBOSE) console.log(db.toFixed(1).padStart(7) + ' dB  ' + song.name);
  assert.ok(!power || db < -20, song.name + ': audio differs from the web renderer, ' + db.toFixed(1) + ' dB');
});
console.log(builtins.length + ' songs + noise and silent groove fixtures, ' + ticks + ' engine ticks identical; audio difference at most ' + worst.toFixed(1) + ' dB');

execFileSync(process.env.CC ?? 'gcc', ['-O1', '-I' + here + '/../src', here + '/oled.c', here + '/../src/font.c', '-o', dir + '/oled']);
process.stdout.write('OLED: ' + execFileSync(dir + '/oled'));

execFileSync(process.env.CC ?? 'gcc', ['-O1', '-fsanitize=undefined', '-fno-sanitize-recover=undefined', '-I' + here + '/../src', here + '/rain.c', here + '/../src/player.c', '-o', dir + '/rain']);
process.stdout.write(execFileSync(dir + '/rain'));

execFileSync(process.env.CC ?? 'gcc', ['-O1', '-fsanitize=undefined', '-fno-sanitize-recover=undefined', '-I' + here + '/../src', here + '/groove.c', here + '/../src/player.c', '-o', dir + '/groove']);
process.stdout.write(execFileSync(dir + '/groove'));
