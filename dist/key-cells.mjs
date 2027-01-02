// A cell may have a note, a macro, or both. A note alone changes the pitch of what sounds. A macro alone starts on the pitch that the
// voice has; a voice that never had one takes NO_NOTE, which a macro with absolute pitches does not even look at.
export const NO_NOTE = 144;
// Two more cells start nothing:
//   {base: null, macro: null, key: 'off'}   ===  lets the key go: the macro leaves its loop and plays its release
//   {base: null, macro: null, key: 'cut'}   ---  silence at once
// Either may set the volume of the voice too. See docs/release.md.
export const KEYS = Object.freeze({off: '===', cut: '---'});
export const keyFromText = text => Object.keys(KEYS).find(key => KEYS[key] === text) ?? null;
// The steps that a macro has, its own release among them. Without one that is the end of the loop.
export const macroEnd = macro => macro.releaseend ?? macro.loopend;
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
  for (const [name, list] of Object.entries(macro)) if (Array.isArray(list)) {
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
  for (const [name, old] of Object.entries(macro)) if (Array.isArray(old)) {
    const list = macros.some(other => other !== macro && other[name] === old) ? macro[name] = [...old] : old, release = list.slice(from, releaseend), end = to + release.length;
    while (list.length < end) list.push(list.at(-1)); for (let i = from; i < to; i++) list[i] = list[from - 1]; release.forEach((value, i) => {list[to + i] = value;});
  }
  return Object.assign(macro, {loopend: to, releaseloop: releaseloop + to - from, releaseend: releaseend + to - from});
}
export function removeRelease(macro) {delete macro.releaseend; delete macro.releaseloop; return macro;}

// The same song for whoever does not know these cells: the chip player, C headers and older trackers. Each release becomes a macro of its
// own, and each key cell an ordinary trigger, as does a macro without a note. A pattern whose first key cell of a voice means something else the next time is written twice.
// Voices with their own sequence have to be written out before. live: macros keep their release for live notes, as a release macro.
export function withoutKeys(project, {live = false} = {}) {
  const keyed = project.patterns.some(p => p.rows.some(row => row.some(cell => cell?.key || cell && cell.macro !== null && cell.base === null))), own = project.macros.some(hasRelease);
  if (!keyed && !own) return project;
  const macros = project.macros.map(macro => hasRelease(macro) ? removeRelease({...macro}) : macro), made = new Map(); let silence = null;
  const add = macro => {if (macros.length >= 1024) throw new Error('This song needs more than 1,024 macros once its releases are written out.'); macros.push(macro); return macros.length - 1;};
  const silent = () => silence ??= add({name: 'Silence', loopstart: 0, loopend: 1, rate: 1, releaseMacro: null, pitches: Array(256).fill(0), relative: Array(256).fill(true), duties: Array(256).fill(0), volumes: Array(256).fill(0)});
  const piece = (macro, from, to) => {
    const out = {...macro, releaseMacro: null};
    for (const [name, list] of Object.entries(macro)) if (Array.isArray(list)) {out[name] = list.slice(from, to); while (out[name].length < 256) out[name].push(out[name].at(-1));}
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
        for (const [name, list] of Object.entries(part)) if (Array.isArray(list)) {while (list.length <= at) list.push(list.at(-1)); if (/Relative$/.test(name) || name === 'noiseOn') list[at] = false;}
        part.duties[at] = part.volumes[at] = 0; if (part.noiseFreq) part.noiseFreq[at] = 0; if (part.pan) part.pan[at] = 0; if (part.fine) part.fine[at] = 0; if (part.phase) {part.phase[at] = 0; if (part.phaseRelative) part.phaseRelative[at] = true;}
        to = add(Object.assign(part, {name: other.name.slice(0, 74) + ' once', loopstart: at, loopend: at + 1}));
      }
      made.set(id, to);
    }
    return made.get(id);
  };
  if (live) project.macros.forEach((macro, id) => {if (hasRelease(macro)) macros[id].releaseMacro = releaseOf(id);});
  if (!keyed) return {...project, macros};
  const patterns = project.patterns.map(p => ({...p, rows: null})), kept = new Map(), songOrder = [], voices = Array(project.patterns[0].rows[0].length).fill(null);
  const last = Array(voices.length).fill(NO_NOTE);                     // the pitch of each voice, also after a cut
  const write = index => {
    const pattern = project.patterns[index], end = pattern.loop ? pattern.loopend : pattern.rows.length;
    const rows = pattern.rows.map((row, r) => row.map((cell, v) => {
      if (!cell) return null; const volume = cell.volume != null ? {volume: cell.volume} : {}, rest = cell.volume != null ? {base: null, macro: null, ...volume} : null;
      if (r >= end) return cell.key ? rest : cell.macro != null && cell.base == null ? {...cell, base: NO_NOTE} : cell;                     // never played in a song
      if (cell.key) {
        const now = voices[v]; if (!now || cell.key === 'off' && now.out) return rest;
        const to = cell.key === 'off' ? releaseOf(now.macro) : null; voices[v] = to === null ? null : {...now, out: true};
        return {base: now.base, macro: to ?? silent(), ...volume};
      }
      if (cell.macro != null) {last[v] = cell.base ?? last[v]; voices[v] = {macro: cell.macro, base: last[v], out: false}; return cell.base == null ? {...cell, base: last[v]} : cell;}
      if (cell.base != null) {last[v] = cell.base; if (voices[v]) voices[v].base = cell.base;}
      return cell;
    }));
    const text = index + JSON.stringify(rows); if (kept.has(text)) return kept.get(text);
    let to = index; if (patterns[index].rows) {if (patterns.length >= 1024) throw new Error('This song has too many different patterns once its releases are written out.'); to = patterns.length; patterns.push({...patterns[index], name: pattern.name.slice(0, 74) + ' again'});}
    patterns[to].rows = rows; kept.set(text, to); return to;
  };
  for (const index of project.songOrder) songOrder.push(write(index));
  // The next time round may begin with other notes still sounding. Then the loop is written once more, until it comes back the same.
  const out = {...project, macros}, start = project.songLoopStart ?? 0, body = project.songOrder.slice(start); let from = start;
  if (project.songLoop !== false) for (let round = 0; round < 8; round++) {
    const again = body.map(write); if (again.every((index, i) => index === songOrder[from + i])) break;
    if (songOrder.length + body.length > 256) break; from = songOrder.length; songOrder.push(...again); out.songLoopStart = from;
    for (const key of ['songSlots', 'songOrderColors']) if (out[key]) out[key] = [...out[key], ...Array.from(body, (_, i) => out[key][start + i] ?? null)];
  }
  project.patterns.forEach((pattern, index) => {patterns[index].rows ??= pattern.rows.map(row => row.map(cell => cell?.key ? cell.volume != null ? {base: null, macro: null, volume: cell.volume} : null : cell && cell.macro != null && cell.base == null ? {...cell, base: NO_NOTE} : cell));});
  return Object.assign(out, {patterns, songOrder});
}
