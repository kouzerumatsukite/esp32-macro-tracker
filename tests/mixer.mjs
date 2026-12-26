// The mixer: volume, pan and name of each voice.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {starterProject, projectFromJSON, resizeProjectVoices, cHeader, newClock, advanceSong} from '../dist/engine.mjs';
import {compactProject} from '../dist/project-file.mjs';
import {mixOf, mixGain, mixPan, setMix, hasMix, panned, decibels} from '../dist/mixer.mjs';
import {voiceLevel, panText} from '../dist/mixer-panel.mjs';
import {packSong} from '../esp8266/tools/songs-to-c.mjs';

const plain = starterProject(false), json = p => JSON.stringify(compactProject(p)), before = json(plain), header = cHeader(plain), chip = packSong(plain);
// Nothing set: nothing changes, also after setting something and taking it back.
const p = structuredClone(plain);
setMix(p, 2, {volume: 50, pan: -40, name: '  Bass '}, 4); assert.deepEqual(p.mixer, [null, null, {name: 'Bass', volume: 50, pan: -40}, null]);
assert.deepEqual(mixOf(p, 2), {name: 'Bass', volume: 50, pan: -40}); assert.deepEqual(mixOf(p, 0), {name: '', volume: 100, pan: 0}); assert.equal(mixGain(p, 2), .5); assert.equal(mixGain(p, 0), 1);
assert.deepEqual(projectFromJSON(JSON.parse(json(p))).mixer, p.mixer);
const kept = structuredClone(p); setMix(p, 2, {volume: 100, pan: 0, name: ''}, 4); assert(!('mixer' in p)); assert.equal(json(p), before);
assert.deepEqual(packSong(p).words, chip.words); assert.equal(cHeader(p), header); assert.equal(chip.mixAt, null);
// A name alone is not a change of the sound.
const named = setMix(structuredClone(plain), 0, {name: 'Lead'}, 4); assert(!hasMix(named)); assert.equal(cHeader(named), header); assert.deepEqual(packSong(named).words, chip.words);
// Pan is added to that of the macro and stays in range; frames are left alone.
assert.equal(mixPan(undefined, 0), undefined); assert.equal(mixPan(undefined, 30), 30); assert.equal(mixPan(100, 60), 127); assert.equal(mixPan(-100, -60), -127); assert.equal(mixPan(50, -50), 0);
const frame = advanceSong(newClock(4), kept).voices, heard = panned(frame, kept); assert.equal(panned(frame, plain), frame);
frame.forEach((s, v) => {if (s) {assert.equal(heard[v].pan ?? 0, (s.pan ?? 0) + (v === 2 ? -40 : 0)); assert.equal(heard[v].volume, s.volume);}});
// Broken files are refused, unknown keys dropped, and the voice count is followed.
for (const mixer of [{}, [{volume: 201}], [{volume: -1}], [{volume: 1.5}], [{pan: 128}], [{name: 'x'.repeat(17)}], [5], Array(5).fill(null)]) assert.throws(() => projectFromJSON({...plain, mixer}), /mixer/);
assert.deepEqual(projectFromJSON({...plain, mixer: [{volume: 80, color: 'red'}]}).mixer, [{volume: 80}, null, null, null]);
assert(!('mixer' in projectFromJSON({...plain, mixer: [{volume: 100}, null]})));
const more = resizeProjectVoices(structuredClone(kept), 6); assert.equal(more.mixer.length, 6); projectFromJSON(more);
assert(!('mixer' in resizeProjectVoices(more, 2)));
// The chip gets one word per voice, the header two lists, and both compile.
const packed = packSong(kept); assert.deepEqual(packed.words.slice(packed.mixAt, packed.mixAt + 4), [256, 256, (128 | (-40 & 255) << 16) >>> 0, 256]);
const text = cHeader(kept); assert.match(text, /tracker_mix_volume\[TRACKER_VOICES\] = \{\s*100, 100, 50, 100/); assert.match(text, /tracker_mix_pan\[TRACKER_VOICES\] = \{\s*0, 0, -40, 0/);
const dir = mkdtempSync(join(tmpdir(), 'mixer-')); writeFileSync(dir + '/song.h', text); writeFileSync(dir + '/a.c', '#include "song.h"\nint main(void) {return tracker_mix_volume[2] == 50 && tracker_mix_pan[2] == -40 ? 0 : 1;}\n');
execFileSync(process.env.CC ?? 'gcc', ['-Wall', '-Wno-unused', '-Werror', dir + '/a.c', '-o', dir + '/a']); execFileSync(dir + '/a');
assert.deepEqual([0, 50, 100, 200].map(decibels), ['−∞ dB', '−6.0 dB', '0.0 dB', '+6.0 dB']); assert.deepEqual([-127, 0, 64].map(panText), ['L 100', 'Center', 'R 50']);
assert.equal(voiceLevel(null), 0); assert.equal(voiceLevel({duty: 255, volume: 255}), 0); assert(voiceLevel({duty: 128, volume: 255}) > .99); assert(voiceLevel({duty: 255, volume: 255, noiseFreq: 200}) > .99);
console.log('PASS: mixer settings, saving, refusing, pan sums, voice count, chip data and C header; unused it changes nothing');
