// A cell may have a note, a macro, or both. A note alone changes the pitch of what sounds. A macro alone starts on the pitch that the
// voice has; a voice that never had one takes NO_NOTE, which a macro with absolute pitches does not even look at.
import {soundBefore} from './macro-columns.mjs';
import {newClock, advanceSong, startVoice, soundVoice} from './engine.mjs';
export const NO_NOTE = 144;
// Two more cells start nothing:
//   {base: null, macro: null, key: 'off'}   ===  lets the key go: the macro leaves its loop and plays its release
//   {base: null, macro: null, key: 'cut'}   ---  silence at once
// Either may set the volume of the voice too. See docs/release.md.
export const KEYS = Object.freeze({off: '===', cut: '---'});
export const keyFromText = text => Object.keys(KEYS).find(key => KEYS[key] === text) ?? null;
// The steps that a macro has, its own release among them. Without one that is the end of the loop.
export const macroEnd = macro => macro.releaseend ?? macro.loopend;
const isList = (name, list) => Array.isArray(list) && name !== 'keeps';
export const hasRelease = macro => macro.releaseend !== undefined;
// What a voice goes round in: the loop, or that of the release once the key is up.
export const loopOf = (voice, macro) => voice?.out && hasRelease(macro) ? [macro.releaseloop, macro.releaseend] : [macro.loopstart, macro.loopend];
export const releaseValid = ({loopend, releaseend, releaseloop}, most) => releaseend === undefined && releaseloop === undefined
  || Number.isInteger(releaseend) && Number.isInteger(releaseloop) && releaseend > loopend && releaseend <= most && releaseloop >= loopend && releaseloop < releaseend;
// A release that is silent from here on, whatever the note was.
export const endsSilent = macro => hasRelease(macro) && macro.volumes.slice(macro.releaseloop, macro.releaseend).every(v => v === 0);

// Gives a macro a release of its own: everything goes on as it was when the key went up, and only the volume fades.
// The steps behind the loop are written anew. Lists that other macros use as well are copied first.
export function addRelease(macro, steps, macros = [macro]) {
  const from = macro.loopend, end = from + steps, size = Math.max(256, end);
  for (const [name, list] of Object.entries(macro)) if (isList(name, list)) {
    if (macros.some(other => other !== macro && other[name] === list)) macro[name] = [...list];
    while (macro[name].length < end) macro[name].push(macro[name].at(-1));
  }
  const fill = (name, value, before) => {macro[name] ??= Array(size).fill(before); for (let i = from; i < end; i++) macro[name][i] = value(i - from);};
  const same = () => 0, on = () => true;
  fill('pitches', same, 0); fill('relative', on, true); fill('duties', same, 0); fill('dutyRelative', on, false);
  fill('volumes', k => k === steps - 1 ? 0 : Math.round(255 * Math.exp(-5.5 * k / steps)), 255); fill('volumeRelative', on, false);
  if (macro.noiseFreq) {macro.noise = macro.noiseFreq.map(n => n ? n - 1 : 0); macro.noiseOn = macro.noiseFreq.map(Boolean); delete macro.noiseFreq;}
  if (macro.noise) {fill('noise', same, 0); fill('noiseOn', on, false); fill('noiseRelative', on, false);}
  for (const name of ['pan', 'fine']) if (macro[name]) {fill(name, same, 0); fill(name + 'Relative', on, false);}
  if (macro.phase) {fill('phase', same, 0); if (macro.phaseRelative) fill('phaseRelative', on, true);}
  return Object.assign(macro, {releaseloop: end - 1, releaseend: end});
}
// Another end for the loop: the release moves along as it is, and a longer loop goes on with its last step.
export function moveLoopEnd(macro, to, macros = [macro]) {
  const {loopend: from, releaseend, releaseloop} = macro;
  for (const [name, old] of Object.entries(macro)) if (isList(name, old)) {
    const list = macros.some(other => other !== macro && other[name] === old) ? macro[name] = [...old] : old, release = list.slice(from, releaseend), end = to + release.length;
    while (list.length < end) list.push(list.at(-1)); for (let i = from; i < to; i++) list[i] = list[from - 1]; release.forEach((value, i) => {list[to + i] = value;});
  }
  return Object.assign(macro, {loopend: to, releaseloop: releaseloop + to - from, releaseend: releaseend + to - from});
}
export function removeRelease(macro) {delete macro.releaseend; delete macro.releaseloop; return macro;}

// The same song for whoever does not know these cells: the chip player, C headers and older trackers. Each release becomes a macro of its
// own, and each key cell an ordinary trigger, as does a macro without a note. Where a macro leaves elements to the ones before it, what they
// do together is written out as one macro, until it comes round. A pattern whose first key cell of a voice means something else the next time is written twice.
// Voices with their own sequence have to be written out before. live: macros keep their release for live notes, as a release macro.
// Songs whose loop did not come back the same.
export const incomplete = new WeakSet();
export function withoutKeys(project, {live = false} = {}) {
  const own = project.macros.some(hasRelease), layered = project.macros.some(macro => macro.keeps);
  const keyed = layered || project.patterns.some(p => p.rows.some(row => row.some(cell => cell?.key || cell && cell.macro !== null && cell.base === null)));
  if (!keyed && !own) return project;
  const macros = project.macros.map(macro => {if (!hasRelease(macro) && !macro.keeps) return macro; const {keeps, ...rest} = macro; return removeRelease(rest);}), made = new Map(); let silence = null;
  const add = macro => {if (macros.length >= 1024) throw new Error('This song needs more than 1,024 macros once its releases are written out.'); macros.push(macro); return macros.length - 1;};
  const silent = () => silence ??= add({name: 'Silence', loopstart: 0, loopend: 1, rate: 1, releaseMacro: null, pitches: Array(256).fill(0), relative: Array(256).fill(true), duties: Array(256).fill(0), volumes: Array(256).fill(0)});
  const piece = (macro, from, to) => {
    const {keeps, ...rest} = macro, out = {...rest, releaseMacro: null};
    for (const [name, list] of Object.entries(macro)) if (isList(name, list)) {out[name] = list.slice(from, to); while (out[name].length < 256) out[name].push(out[name].at(-1));}
    return removeRelease(out);
  };
  const releaseOf = id => {
    if (!made.has(id)) {
      const macro = project.macros[id], other = project.macros[macro.releaseMacro]; let to = null;
      if (hasRelease(macro)) {
        const {loopend: from, releaseloop, releaseend} = macro, part = piece(macro, from, releaseend); delete part.resetPhase;
        to = add(Object.assign(part, {name: macro.name.slice(0, 70) + ' release', loopstart: releaseloop - from, loopend: releaseend - from}));
      } else if (other) {                                              // played once, and then there is nothing
        const part = piece(other, 0, other.loopend), at = other.loopend;
        for (const [name, list] of Object.entries(part)) if (isList(name, list)) {while (list.length <= at) list.push(list.at(-1)); if (/Relative$/.test(name) || name === 'noiseOn') list[at] = false;}
        part.duties[at] = part.volumes[at] = 0; if (part.noiseFreq) part.noiseFreq[at] = 0; if (part.pan) part.pan[at] = 0; if (part.fine) part.fine[at] = 0; if (part.phase) {part.phase[at] = 0; if (part.phaseRelative) part.phaseRelative[at] = true;}
        to = add(Object.assign(part, {name: other.name.slice(0, 74) + ' once', loopstart: at, loopend: at + 1}));
      }
      made.set(id, to);
    }
    return made.get(id);
  };
  if (live) project.macros.forEach((macro, id) => {if (hasRelease(macro)) macros[id].releaseMacro = releaseOf(id);});
  if (!keyed) return {...project, macros};
  // What several layers sound like from here on, as one macro with one step per tick.
  const together = new Map(), placeOf = voice => JSON.stringify([voice, ...voice.under].map(({last, under, base, ...layer}) => layer));
  const layersAsMacro = start => {
    const key = placeOf(start); if (together.has(key)) return together.get(key);
    const voice = structuredClone(start), seen = new Map(), steps = [], reset = [voice, ...voice.under].some(l => l.fresh && (l.mask & 32) && project.macros[l.macro].resetPhase); let loop = null;
    while (steps.length < 16384) {
      const place = voice.mute ? 'silence' : placeOf(voice); if (seen.has(place)) {loop = seen.get(place); break;} seen.set(place, steps.length);
      const raw = {}, sound = soundVoice(voice, project.macros, raw); steps.push(sound ? {...raw, ...sound, ...sound.extras} : {byte: 0, relative: true, duty: 0, macroVolume: 0});
    }
    if (loop === null) throw new Error('The macros “' + [start, ...start.under].map(l => project.macros[l.macro].name).join('”, “') + '” together take more than 16,384 steps until they repeat. Loops whose lengths fit into each other help.');
    const list = (f, size = Math.max(256, steps.length)) => Array.from({length: size}, (_, i) => f(steps[Math.min(i, steps.length - 1)]));
    const macro = {name: project.macros[start.macro].name.slice(0, 66) + ' + ' + start.under.length, loopstart: loop, loopend: steps.length, rate: 1, releaseMacro: null, pitches: list(s => s.byte), relative: list(s => s.relative), duties: list(s => s.duty), volumes: list(s => s.macroVolume)};
    if (steps.some(s => s.noiseFreq)) Object.assign(macro, {noise: list(s => Math.max(0, (s.noiseFreq ?? 0) - 1)), noiseOn: list(s => Boolean(s.noiseFreq))});
    for (const field of ['pan', 'fine']) if (steps.some(s => s[field])) macro[field] = list(s => (s[field] ?? 0) & 255);
    // The first step after a reset has the place itself, and only adds to it on the chip.
    const placed = (s, i) => s.phaseSet !== undefined && !(reset && !i); if (steps.some((s, i) => s.phaseAdd || placed(s, i) || s.phaseSet)) Object.assign(macro, {phase: list(s => s.phaseSet ?? s.phaseAdd ?? 0), phaseRelative: list(s => !placed(s, steps.indexOf(s)))});
    if (reset) macro.resetPhase = true;
    const id = add(macro); together.set(key, id); return id;
  };
  const patterns = project.patterns.map(p => ({...p, rows: null})), kept = new Map(), songOrder = [], clock = newClock(project.patterns[0].rows[0].length), start = project.songLoopStart ?? 0, body = project.songOrder.slice(start), ROUNDS = 24;
  // The engine itself plays along, for as many rounds as may be needed.
  const rounds = project.songLoop === false ? 0 : ROUNDS, more = list => list && [...list, ...Array.from({length: rounds}, () => Array.from(body, (_, i) => list[start + i] ?? null)).flat()], walk = {...project, songLoop: false, songLoopStart: 0, songOrder: more(project.songOrder), songSlots: more(project.songSlots)};
  const write = index => {
    const pattern = project.patterns[index], end = pattern.loop ? pattern.loopend : pattern.rows.length;
    const rows = pattern.rows.map((row, r) => {
      const played = r < end, cells = row.map((cell, v) => {
        if (!cell) return null; const volume = cell.volume != null ? {volume: cell.volume} : {}, rest = cell.volume != null ? {base: null, macro: null, ...volume} : null;
        if (!played) return cell.key ? rest : cell.macro != null && cell.base == null ? {...cell, base: NO_NOTE} : cell;       // never played in a song
        const before = clock.voices[v], now = startVoice(before, cell, project.macros);
        if (cell.key) {
          if (now === before) return rest;
          return {base: now.base, macro: now.mute ? silent() : now.under ? layersAsMacro(now) : releaseOf(before.macro), ...volume};
        }
        if (cell.macro == null) return cell;
        return {...cell, base: now.base, macro: now.under ? layersAsMacro(now) : cell.macro};
      });
      if (played) for (let f = advanceSong(clock, walk), left = f.rowFrames - 1; left > 0; left--) advanceSong(clock, walk);
      return cells;
    });
    const text = index + JSON.stringify(rows); if (kept.has(text)) return kept.get(text);
    let to = index; if (patterns[index].rows) {if (patterns.length >= 1024) throw new Error('This song has too many different patterns once its releases are written out.'); to = patterns.length; patterns.push({...patterns[index], name: pattern.name.slice(0, 74) + ' again'});}
    patterns[to].rows = rows; kept.set(text, to); return to;
  };
  // What the next round depends on: nothing of a voice that begins with a macro of its own; all of it where something is left to go on.
  const first = clock.voices.map((_, v) => {for (const index of body) {const p = project.patterns[index]; for (let r = 0; r < (p.loop ? p.loopend : p.rows.length); r++) {const cell = p.rows[r][v]; if (cell && (cell.key || cell.macro != null)) return cell;}} return null;});
  const state = () => JSON.stringify([clock.tempoDebt, clock.voices.map((voice, v) => {
    const cell = first[v]; if (!voice || !cell) return null; const base = cell.base == null ? voice.base : null; if (voice.mute) return [base, 'mute', voice.macro === undefined];
    if (cell.key === 'cut') return base; if (cell.macro != null && !project.macros[cell.macro].keeps) return [base, layered && soundBefore(voice, project.macros, project.macros[cell.macro])];   // for its REL steps
    return cell.key && !layered ? [base, voice.macro, Boolean(voice.out)] : voice;
  })]);
  let started = null; project.songOrder.forEach((index, slot) => {if (slot === start) started = state(); songOrder.push(write(index));});
  // The next time round may begin with other notes still sounding, or an arpeggio at another step. Then the loop is written once more,
  // until a round comes back. If none does within 24 rounds or 256 entries, the last one is repeated, which is as close as it gets.
  const out = {...project, macros}; let complete = true;
  if (project.songLoop !== false) {
    const states = [started, state()], parts = []; let back = states[0] === states[1] ? 0 : -1;
    while (back < 0) {
      if (parts.length + 1 >= ROUNDS || start + (parts.length + 2) * body.length > 256) {back = parts.length; complete = false; break;}
      parts.push(body.map(write)); const now = state(); back = states.indexOf(now); states.push(now);
    }
    songOrder.push(...parts.flat()); out.songLoopStart = start + back * body.length;
    for (const key of ['songSlots', 'songOrderColors']) if (out[key]) out[key] = [...out[key], ...parts.flatMap(() => Array.from(body, (_, i) => out[key][start + i] ?? null))];
  }
  project.patterns.forEach((pattern, index) => {patterns[index].rows ??= pattern.rows.map(row => row.map(cell => cell?.key ? cell.volume != null ? {base: null, macro: null, volume: cell.volume} : null : cell && cell.macro != null && cell.base == null ? {...cell, base: NO_NOTE} : cell));});
  const result = Object.assign(out, {patterns, songOrder}); if (!complete) incomplete.add(result); return result;
}
