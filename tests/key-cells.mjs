// A release inside the macro, and the cells that let a key go (===) or cut a voice (---).
import assert from 'node:assert/strict';
import {blankMacro, blankPattern, starterProject, projectFromJSON, newClock, advance, advanceSong, clockAtSongRow, voiceCount, transportTimeline, addRelease, removeRelease, moveLoopEnd, hasRelease, macroEnd, withoutKeys, keyFromText, cHeader, newAudition, auditionPress, auditionRelease, auditionSample, MAX_STEPS} from '../dist/engine.mjs';
import {makeContinuing} from '../dist/macro-columns.mjs';
import {compactProject, expandProject} from '../dist/project-file.mjs';
import {incomplete} from '../dist/key-cells.mjs';
import {flattenLanes} from '../dist/song-slots.mjs';
import {packSong} from '../dist/song-data.mjs';
const OFF = {base: null, macro: null, key: 'off'}, CUT = {base: null, macro: null, key: 'cut'}, on = (base, macro = 0, volume) => ({base, macro, ...(volume === undefined ? {} : {volume})});
const song = (macros, rows, more = {}) => projectFromJSON({...starterProject(false), groove: [4], framesPerRow: 4, macros, voiceCount: rows[0].length, patterns: [{...blankPattern('A', rows.length, rows[0].length), rows}], ...more});
const play = (project, ticks, clock = newClock(voiceCount(project))) => Array.from({length: ticks}, () => advanceSong(clock, project).voices);
assert.deepEqual(['===', '---', '-', '', 'C-4'].map(keyFromText), ['off', 'cut', null, null, null]);

// Three steps up, a loop of two, and a release that fades in four steps from wherever the key went up.
const lead = blankMacro('Lead', 5); lead.loopstart = 3; [60, 120, 200, 240, 180].forEach((v, i) => {lead.volumes[i] = v; lead.duties[i] = 100 + i;}); lead.pitches[4] = 8; addRelease(lead, 4);
assert.deepEqual([lead.loopstart, lead.loopend, lead.releaseloop, lead.releaseend, macroEnd(lead)], [3, 5, 8, 9, 9]);
const held = play(song([lead], [[on(96)], [null], [OFF], [null], [null]]), 20).map(([s]) => s);
assert.deepEqual(held.slice(0, 8).map(s => [s.step, s.volume, s.pitch]), [[0, 60, 96], [1, 120, 96], [2, 200, 96], [3, 240, 96], [4, 180, 104], [3, 240, 96], [4, 180, 104], [3, 240, 96]]);
assert.deepEqual(held.slice(8, 13).map(s => s.step), [5, 6, 7, 8, 8]); assert.equal(held[8].volume, 240); assert(held[9].volume < 240 && held[10].volume < held[9].volume); assert.equal(held[11].volume, 0); assert(held.slice(8).every(s => s.duty === 103 && s.pitch === 96 && !s.trigger));
// In the middle of the attack it leaves at once, and fades from there.
const early = play(song([lead], [[on(96)], [OFF], [null]], {groove: [2], framesPerRow: 2}), 6).map(([s]) => s); assert.deepEqual(early.map(s => s.step), [0, 1, 5, 6, 7, 8]); assert.equal(early[2].volume, 120);
// A second key-off changes nothing, a pitch still does, and the next note begins as ever.
const more = play(song([lead], [[on(96)], [OFF], [{base: 100, macro: null}], [OFF], [on(90, 0, 7)]]), 20).map(([s]) => s); assert.deepEqual(more.slice(4, 8).map(s => s.step), [5, 6, 7, 8]); assert.equal(more[8].pitch, 100); assert.equal(more[12].step, 8); assert.deepEqual([more[16].step, more[16].pitch, more[16].inlineVolume], [0, 90, 7]);
// A release may sound on: its loop goes round as long as nobody starts something else.
const pad = blankMacro('Pad', 2); addRelease(pad, 4); Object.assign(pad, {releaseloop: 3}); pad.volumes.splice(2, 4, 90, 80, 70, 60); pad.volumeRelative.fill(false, 2, 6); const pads = play(song([pad], [[on(96)], [OFF], [null], [null]]), 16).map(([s]) => s); assert.deepEqual(pads.slice(4, 12).map(s => s.volume), [90, 80, 70, 60, 80, 70, 60, 80]);
// Without a release of its own: the release macro, once; or silence. A cut is silence for everybody.
const plain = blankMacro('Plain', 2), once = makeContinuing(blankMacro('Once')), other = {...blankMacro('Other', 2), releaseMacro: 1}, both = play(song([plain, once, other], [[on(96, 0), on(96, 2), on(96, 2)], [OFF, OFF, CUT], ...Array(4).fill([null, null, null])]), 24);
assert.equal(both[4][0], null); assert.equal(both[4][2], null); assert.deepEqual([4, 5, 19].map(t => both[t][1].macro + ':' + both[t][1].step), ['1:0', '1:1', '1:15']); assert.equal(both[20][1], null);
// REL steps after a cut start from silence, and a key that goes up without a note does nothing.
assert.equal(play(song([plain, once], [[on(96)], [CUT], [on(96, 1)]]), 12)[8][0].volume, 0); assert(play(song([plain], [[OFF], [CUT], [null]]), 12).every(([s]) => s === null));
// Volumes in these cells count, also for the next note.
assert.equal(play(song([lead], [[on(96)], [{...OFF, volume: 5}], [on(96)]]), 9)[8][0].inlineVolume, 5);

// A note and a macro each for itself. The macro starts on the pitch that the voice has, also after a cut, or if the note came alone before.
const apart = play(song([lead, plain], [[on(90)], [{base: null, macro: 1}], [{base: 100, macro: null}], [CUT], [{base: null, macro: 0}]]), 20).map(([s]) => s); assert.deepEqual([4, 8, 16].map(t => [apart[t].macro, apart[t].step, apart[t].pitch, apart[t].trigger]), [[1, 0, 90, true], [1, 0, 100, false], [0, 0, 100, true]]); assert.equal(apart[12], null);
assert.deepEqual(play(song([plain], [[{base: 80, macro: null}, null], [{base: null, macro: 0}, {base: null, macro: 0}]]), 5).at(-1).map(s => s.pitch), [80, 144]);

// Saved and read again, in all forms. Nonsense is refused.
const kept = song([lead], [[on(96)], [OFF], [{...CUT, volume: 3}], [null]]), again = projectFromJSON(expandProject(JSON.parse(JSON.stringify(compactProject(kept))))); assert.deepEqual(again, kept); assert(hasRelease(again.macros[0])); assert(JSON.stringify(compactProject(kept)).includes('[1,0,"off"]'));
for (const [key, value] of [['releaseend', 5], ['releaseend', MAX_STEPS + 1], ['releaseloop', 4], ['releaseloop', 9], ['releaseloop', undefined], ['releaseend', 'x']]) assert.throws(() => song([{...lead, [key]: value}], [[null]]), /loop bounds/);
for (const cell of [{...OFF, macro: 0}, {...OFF, key: 'x'}, {...OFF, base: 5}, {...OFF, key: 'toString'}]) assert.throws(() => song([lead], [[cell]]), /valid triggers/);
assert(!hasRelease(removeRelease({...lead})));
// Lists that other macros use are left alone.
const a = blankMacro('A', 4), b = blankMacro('B', 40); b.volumes = a.volumes; b.pitches = a.pitches; addRelease(a, 8, [a, b]); assert(b.volumes.every(v => v === 255)); assert.notEqual(a.volumes, b.volumes);
const moving = structuredClone(lead), tailOf = m => JSON.stringify(Object.entries(m).filter(([, l]) => Array.isArray(l)).map(([, l]) => l.slice(m.loopend, m.releaseend))), was = tailOf(moving); moveLoopEnd(moving, 4); assert.deepEqual([moving.loopend, moving.releaseloop, moving.releaseend], [4, 7, 8]); assert.equal(tailOf(moving), was); moveLoopEnd(moving, 300); assert.equal(tailOf(moving), was); assert.equal(moving.volumes[200], 240); assert.equal(moving.volumes.length, 304);
const long = blankMacro('Long', 300); addRelease(long, 20); assert.equal(long.volumes.length, 320); song([long], [[on(96)]]);

// Live keys: held, let go, and gone when it is silent. One that sounds on ends after a while.
const live = (macro, ticks) => {const state = newAudition(1), out = []; auditionPress(state, 'k', 0, 96, 0, [macro]); for (let t = 0; t < ticks; t++) {if (t === 2) assert.deepEqual(auditionRelease(state, 'k', [macro], 60), [0]); out.push(auditionSample(state, 0, [macro]));} return out;};
const tail = live(lead, 12); assert.deepEqual(tail.slice(0, 6).map(s => s?.step), [0, 1, 5, 6, 7, 8]); assert.equal(tail[6], null); assert.equal(tail[2].volume, 120); const drone = live(pad, 400); assert(drone[300]); assert.equal(drone[303], null);

// The cursor may start anywhere: the same as playing until there.
// And for the chip, all of it is written out with ordinary triggers. Random songs, tick by tick, more than once round.
let seed = 5; const random = n => (seed = seed * 48271 % 2147483647) % n, pick = list => list[random(list.length)];
const heard = (voices) => voices.map(s => !s || !s.volume || !s.duty && !s.noiseFreq ? null : [s.pitch, s.duty, s.macroVolume, s.inlineVolume, s.noiseFreq ?? 0, s.fine ?? 0, s.pan ?? 0, s.phaseSet ?? '', s.phaseAdd ?? '']);
let keys = 0, twice = 0, endless = 0;
for (let round = 0; round < 160; round++) {
  const macros = Array.from({length: 5}, (_, id) => {
    const m = random(4) ? blankMacro('M' + id, 1 + random(9)) : makeContinuing(blankMacro('C' + id)); m.loopstart = random(m.loopend);
    for (let i = 0; i < 40; i++) {m.pitches[i] = random(12); m.duties[i] = m.dutyRelative ? random(9) : 1 + random(250); m.volumes[i] = 40 + random(216);}
    if (random(2)) {addRelease(m, 1 + random(8)); m.releaseloop = m.loopend + random(m.releaseend - m.loopend); if (random(2)) for (let i = m.loopend; i < m.releaseend; i++) {m.volumes[i] = random(256); m.pitches[i] = random(9);}}
    m.rate = pick([1, 1, .5, .25]); m.resetPhase = !random(3); m.releaseMacro = random(2) ? (id + 1 + random(4)) % 5 : null;
    if (!random(3)) {m.pan = Array.from({length: 256}, () => random(256)); m.noise = Array.from({length: 256}, () => random(255)); m.noiseOn = Array.from({length: 256}, () => !random(3)); m.phase = Array.from({length: 256}, () => random(3) ? 0 : random(256)); m.phaseRelative = Array.from({length: 256}, () => Boolean(random(3))); for (const name of ['noise', 'pan']) if (m[name + 'Relative']) m[name + 'Relative'] = m[name + 'Relative'].map(() => Boolean(random(2)));}
    if (random(2)) {m.keeps = ['pitch', 'duty', 'volume', 'noise', 'pan', 'phase'].filter(() => random(2)).slice(0, 5); if (!m.keeps.length) delete m.keeps;} return m;
  });
  const voices = 1 + random(4), patterns = Array.from({length: 1 + random(4)}, (_, i) => {
    const p = blankPattern('P' + i, 3 + random(9), voices); if (!random(4)) p.loopend = 2; for (const row of p.rows) for (let v = 0; v < voices; v++) {const k = random(9); row[v] = k < 2 ? on(60 + random(80), random(5), random(3) ? undefined : random(16)) : k < 4 ? {...pick([OFF, OFF, CUT]), ...(random(4) ? {} : {volume: 1 + random(15)})} : k === 4 ? {base: 60 + random(80), macro: null} : k === 5 ? {base: null, macro: random(5)} : null;} return p;
  });
  const order = Array.from({length: 1 + random(5)}, () => random(patterns.length)), lanes = random(3) ? undefined : order.map(() => ({lanes: Array.from({length: voices}, () => random(2) ? null : {pattern: random(patterns.length), loop: Boolean(random(2))})}));
  const project = projectFromJSON({...starterProject(false), voiceCount: voices, macros, patterns, songOrder: order, songLoopStart: random(order.length), groove: [1 + random(5), 1 + random(5)], tempo: pick([150, 150, 130]), ...(lanes ? {songSlots: lanes} : {})});
  const flat = withoutKeys(flattenLanes(project)), ticks = incomplete.has(flat) ? transportTimeline(flat).ticks : 500; endless += incomplete.has(flat); assert(!flat.patterns.some(p => p.rows.some(row => row.some(cell => cell?.key || cell && cell.macro !== null && cell.base === null)))); assert(!flat.macros.some(m => hasRelease(m) || m.keeps)); projectFromJSON(structuredClone(flat));
  const x = play(project, ticks), y = play(flat, ticks); for (let t = 0; t < ticks; t++) assert.deepEqual(heard(y[t]), heard(x[t]), 'round ' + round + ', tick ' + t);
  keys += project.patterns.reduce((n, p) => n + p.rows.flat().filter(c => c?.key).length, 0); twice += flat.patterns.length > project.patterns.length;
  const slot = random(order.length), row = random(2), clock = newClock(voices); let guard = 0; for (;;) {const before = structuredClone(clock), f = advanceSong(clock, project); if (f.orderIndex === slot && f.row === row) {const seek = clockAtSongRow(project, undefined, slot, row); for (let t = 0; t < 30; t++) assert.deepEqual(heard(advanceSong(seek, project).voices), heard(advanceSong(before, project).voices), 'seek in round ' + round); break;} if (++guard > 2000) break;}
  if (round % 8 === 0) packSong(project);
}
assert(keys > 1000 && twice > 10 && endless < 40, endless + ' songs without an end');
// A song without any of it is not touched, and a C header gets releases as release macros for live notes.
const old = song([plain], [[on(96)]]); assert.equal(withoutKeys(old), old); assert.match(cHeader(song([lead], [[on(96)]])), /TRACKER_MACRO_COUNT 2\n/);
console.log('PASS: releases inside macros, key-off, cuts, live keys, files; ' + keys + ' key cells sound the same written out for the chip');
