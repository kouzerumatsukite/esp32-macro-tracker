// What one slot of the song order may do differently. Everything here is optional.
//
// project.songSlots runs parallel to project.songOrder. An entry is null, or has
//   lanes   one entry per voice: null = the slot's own pattern, or {pattern, loop}. The voice then plays
//           its column of that pattern: once, or looped until the slot ends.
//   groove  frames per row for this slot, in place of the song's groove.
// The slot's own pattern always decides how many rows the slot lasts. A column of a pattern is therefore
// a voice's sequence, and no second bank is needed. A project that uses none of this has no songSlots.

export const laneRows = pattern => pattern.loop ? pattern.loopend : pattern.rows.length;
export const slotGroove = (project, slot) => project?.songSlots?.[slot]?.groove ?? null;
export const slotLane = (project, slot, voice) => project.songSlots?.[slot]?.lanes?.[voice] ?? null;
export const slotHasLanes = (project, slot) => Boolean(project.songSlots?.[slot]?.lanes?.some(Boolean));

// Where the cell shown at (row, voice) of a slot is stored.
//   copy    the row repeats an earlier one, because the lane loops
//   silent  the lane has ended: there is no cell, and the voice's last macro simply keeps running
export function slotCell(project, slot, row, voice) {
  const own = project.songOrder[slot], lane = slotLane(project, slot, voice);
  if (!lane) return {pattern: own, row, copy: false, silent: false};
  const length = laneRows(project.patterns[lane.pattern]);
  if (row < length) return {pattern: lane.pattern, row, copy: false, silent: false};
  return lane.loop ? {pattern: lane.pattern, row: row % length, copy: true, silent: false}
    : {pattern: lane.pattern, row: null, copy: false, silent: true};
}
export function slotRow(project, slot, row) {
  const cells = project.patterns[project.songOrder[slot]].rows[row];
  if (!slotHasLanes(project, slot)) return cells;
  return cells.map((_, voice) => {
    const at = slotCell(project, slot, row, voice);
    return at.silent ? null : project.patterns[at.pattern].rows[at.row][voice];
  });
}
// A slot written out as one ordinary pattern.
export function slotPattern(project, slot) {
  const own = project.patterns[project.songOrder[slot]];
  return slotHasLanes(project, slot) ? {...own, rows: own.rows.map((_, row) => slotRow(project, slot, row))} : own;
}

// How many slots play this voice's column of a pattern.
export function laneUses(project, pattern, voice) {
  return project.songOrder.reduce((sum, own, slot) => sum + ((slotLane(project, slot, voice)?.pattern ?? own) === pattern), 0);
}

const clean = slot => {
  const lanes = slot?.lanes?.some(Boolean) ? slot.lanes.map(lane => lane ? {pattern: lane.pattern, loop: lane.loop} : null) : null;
  const groove = slot?.groove?.length ? [...slot.groove] : null;
  return lanes || groove ? {...(lanes ? {lanes} : {}), ...(groove ? {groove} : {})} : null;
};
export const songSlots = project => Array.from({length: project.songOrder.length}, (_, i) => clean(project.songSlots?.[i]));
export function storeSongSlots(project, slots) {
  const next = slots.map(clean);
  if (next.some(Boolean)) project.songSlots = next; else delete project.songSlots;
}
// Slots keep their settings when the order is edited, just like their colors.
export function editSongSlots(project, source, action, changed, pasted = null) {
  const next = songSlots(project);
  if (action === 'all' || action === 'clear') return changed.order.map(() => null);
  if (action === 'insert') next.splice(changed.selection, 0, null);
  else if (action === 'duplicate') next.splice(changed.selection, 0, clean(next[source]));
  else if (action === 'remove') next.splice(source, 1);
  else if (action === 'move') next.splice(changed.selection, 0, next.splice(source, 1)[0]);
  else if (action === 'paste') next[source] = clean(pasted);
  return next;
}
export function setSlotLane(project, slot, voice, lane) {
  const next = songSlots(project), count = project.patterns[0].rows[0].length;
  const lanes = Array.from({length: count}, (_, v) => next[slot]?.lanes?.[v] ?? null);
  lanes[voice] = lane && lane.pattern !== project.songOrder[slot] ? lane : null; // its own pattern needs no entry
  next[slot] = {...next[slot], lanes};
  storeSongSlots(project, next);
}
export function setSlotGroove(project, slot, groove) {
  const next = songSlots(project);
  next[slot] = {...next[slot], groove};
  storeSongSlots(project, next);
}
// How many rows a voice's sequence lasts. Shortening only moves its end, so no notes are lost.
export function setLaneRows(pattern, rows) {
  while (pattern.rows.length < rows) pattern.rows.push(Array(pattern.rows[0].length).fill(null));
  pattern.loop = true;
  pattern.loopend = rows;
  pattern.loopstart = Math.min(pattern.loopstart, rows - 1);
}
// Give this voice of this slot a sequence that nothing else plays. Returns the pattern it now uses.
export function makeLaneUnique(project, slot, voice, maxPatterns = 256) {
  const lane = slotLane(project, slot, voice), from = lane?.pattern ?? project.songOrder[slot];
  if (laneUses(project, from, voice) < 2) return from;
  if (project.patterns.length >= maxPatterns) return null;
  const source = project.patterns[from], length = laneRows(source), count = source.rows[0].length;
  const suffix = ' · V' + (voice + 1), merges = source.merges?.filter(m => m[1] === voice && m[0] + m[2] <= length).map(m => [...m]) ?? [];
  project.patterns.push({name: source.name.slice(0, 80 - suffix.length) + suffix, loop: true, loopstart: 0, loopend: length, ...(merges.length ? {merges} : {}),
    rows: Array.from({length}, (_, row) => Array.from({length: count}, (_, v) => {
      const cell = v === voice ? source.rows[row][v] : null;
      return cell && {...cell};
    }))});
  setSlotLane(project, slot, voice, {pattern: project.patterns.length - 1, loop: lane?.loop ?? false});
  return project.patterns.length - 1;
}

export function songSlotsFromJSON(raw, {order, voices, patterns, grooveValid}) {
  if (raw === undefined) return undefined;
  const lane = l => l === null || (l && Number.isInteger(l.pattern) && l.pattern >= 0 && l.pattern < patterns && typeof l.loop === 'boolean');
  const slot = s => s === null || (s && typeof s === 'object'
    && (s.lanes === undefined || (Array.isArray(s.lanes) && s.lanes.length === voices && s.lanes.every(lane)))
    && (s.groove === undefined || grooveValid(s.groove)));
  if (!Array.isArray(raw) || raw.length !== order.length || !raw.every(slot)) throw new Error('Song slots need valid voice sequences and grooves for each order entry.');
  const slots = raw.map(clean);
  return slots.some(Boolean) ? slots : undefined;
}

// The same song with every slot written out as an ordinary pattern, for exports that know nothing
// about lanes. Slot grooves stay in songSlots. Equal slots share one pattern.
export function flattenLanes(project, maxPatterns = 256) {
  if (!project.songOrder.some((_, slot) => slotHasLanes(project, slot))) return project;
  const patterns = [...project.patterns], made = new Map();
  let order = project.songOrder.map((own, slot) => {
    if (!slotHasLanes(project, slot)) return own;
    const key = own + JSON.stringify(project.songSlots[slot].lanes);
    if (!made.has(key)) {made.set(key, patterns.length); patterns.push(slotPattern(project, slot));}
    return made.get(key);
  });
  let kept = patterns;
  if (patterns.length > maxPatterns) { // at most 256 slots, so the patterns in use always fit
    const used = [...new Set(order)];
    kept = used.map(i => patterns[i]);
    order = order.map(i => used.indexOf(i));
  }
  const flat = {...project, patterns: kept, songOrder: order};
  storeSongSlots(flat, songSlots(project).map(slot => slot?.groove ? {groove: slot.groove} : null));
  return flat;
}
