// A macro may take over only some elements of a voice. The others go on in the macro that had them, and each has its own release.
import assert from 'node:assert/strict';
import {starterProject, blankMacro, blankPattern, newClock, advanceSong, projectFromJSON, withoutKeys, addRelease, cHeader} from '../dist/engine.mjs';
import {compactProject, expandProject} from '../dist/project-file.mjs';
import {packSong} from '../dist/song-data.mjs';
import {macroPlayheads} from '../dist/macro-pitch-preview.mjs';

const macro = (name, length, lists, more = {}) => {const m = blankMacro(name, length); for (const [key, list] of Object.entries(lists)) list.forEach((value, i) => {m[key][i] = value;}); return Object.assign(m, more);};
const song = (macros, cells) => projectFromJSON({...starterProject(false), voiceCount: 1, macros, patterns: [{...blankPattern('P', cells.length, 1), rows: cells.map(cell => [cell])}], songOrder: [0], songLoop: false, groove: [4], tempo: 150});
const play = (project, ticks) => {const clock = newClock(1); return Array.from({length: ticks}, () => {const s = advanceSong(clock, project).voices[0]; return s && structuredClone(s);});};
const on = (base, macro) => ({base, macro}), OFF = {base: null, macro: null, key: 'off'};
const same = (project, ticks) => {const f = s => !s || !s.volume ? null : [s.pitch, s.duty, s.volume]; assert.deepEqual(play(withoutKeys(project), ticks).map(f), play(project, ticks).map(f));};
const arp = macro('Arp', 3, {pitches: [0, 16, 28], duties: [100, 101, 102]}), rest = ['pitch', 'duty', 'noise', 'pan', 'phase'];

// Only the volume: the arpeggio does not stumble, and goes on with a new note as well.
const swell = macro('Swell', 2, {volumes: [50, 90]}, {keeps: rest, loopstart: 1});
let p = song([arp, swell], [on(80, 0), {base: null, macro: 1}, on(90, 1), null]), x = play(p, 16);
assert.deepEqual(x.map(s => s.pitch), [80, 96, 108, 80, 96, 108, 80, 96, 118, 90, 106, 118, 90, 106, 118, 90]);
assert.deepEqual(x.map(s => s.duty - 100), Array.from({length: 16}, (_, i) => i % 3));
assert.deepEqual(x.slice(3, 10).map(s => s.macroVolume), [255, 50, 90, 90, 90, 50, 90]); same(p, 16);
// Both macros have a playhead.
assert.deepEqual(x[5].extras?.under ?? x[5].under, [[0, 2]]); for (const [id, step] of [[0, 2], [1, 1]]) assert.deepEqual(macroPlayheads(id, 3, [x[5]], [], []).map(h => h.step), [step]);
// Without anything before it, or after silence, it takes everything.
assert.deepEqual(play(song([arp, swell], [on(80, 1)]), 3).map(s => [s.pitch, s.macroVolume]), [[80, 50], [80, 90], [80, 90]]);
assert.equal(play(song([arp, swell], [on(80, 0), {...OFF, key: 'cut'}, on(80, 1)]), 9)[8].under, undefined);
// The layers below go when nothing of them is left.
assert.equal(play(song([arp, swell], [on(80, 0), on(80, 1), on(80, 0)]), 9)[8].under, undefined);

// Key up: each element goes to the release of its own macro, and without one it goes on. Only the volume is cut.
const fading = structuredClone(swell); addRelease(fading, 4); for (let i = 0; i < 4; i++) fading.volumes[2 + i] = [200, 150, 100, 0][i]; fading.volumeRelative &&= fading.volumeRelative.map(() => false); fading.releaseloop = 5; fading.releaseend = 6;
p = song([arp, fading], [on(80, 0), on(80, 1), OFF, null]); x = play(p, 16);
assert.deepEqual(x.slice(8, 13).map(s => s.macroVolume), [200, 150, 100, 0, 0]); assert.deepEqual(x.slice(8, 11).map(s => s.pitch), [108, 80, 96]); same(p, 16);
p = song([arp, swell], [on(80, 0), on(80, 1), OFF, null]); assert(play(p, 16).slice(8).every(s => s === null)); same(p, 16);
const falling = structuredClone(arp); addRelease(falling, 2); falling.pitches[3] = 200; falling.pitches[4] = 190; falling.relative[3] = falling.relative[4] = false; falling.releaseloop = 4; falling.releaseend = 5;
p = song([falling, fading], [on(80, 0), on(80, 1), OFF, null]); x = play(p, 16); assert.deepEqual(x.slice(7, 11).map(s => s.pitch), [96, 200, 190, 190]); assert.deepEqual(x.slice(8, 11).map(s => s.macroVolume), [200, 150, 100]); same(p, 16);

// Saved and read again, packed for the chip, and written for C. Nonsense is refused.
const again = projectFromJSON(expandProject(JSON.parse(JSON.stringify(compactProject(p))))); assert.deepEqual(again, p); assert.deepEqual(again.macros[1].keeps, rest);
packSong(p); cHeader(p); assert(withoutKeys(p).macros.every(m => !m.keeps));
assert.equal(song([arp, {...swell, keeps: []}], [null]).macros[1].keeps, undefined);
for (const keeps of ['pitch', ['pitch', 'pitch'], ['colour'], ['toString'], [...rest, 'volume']]) assert.throws(() => song([arp, {...swell, keeps}], [null]), /macro/i);
console.log('PASS: macros that take over only some elements, their releases, playheads and files');
