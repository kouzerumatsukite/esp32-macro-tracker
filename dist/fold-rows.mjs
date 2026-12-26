// Fold empty rows: every row without an event is added to the length of the row before it.
// For songs written on a very fine grid because their tempo moves. Nothing you hear changes.
import {projectGroove, rowFrames, MAX_FRAMES_PER_ROW} from './engine.mjs';
import {slotGroove, slotHasLanes} from './song-slots.mjs';
import {mergeCells} from './cell-merges.mjs';

export function foldPattern(pattern, groove) {
  const keep = [], rows = [], frames = [], place = new Map();
  const last = pattern.loop ? pattern.loopend : pattern.rows.length;
  pattern.rows.forEach((row, r) => {
    const own = rowFrames(pattern, groove, r);
    // The loop bounds stay rows of their own.
    if (!r || row.some(Boolean) || r === pattern.loopstart || r === last || frames.at(-1) + own > MAX_FRAMES_PER_ROW) {
      place.set(r, rows.length); keep.push(r); rows.push(row); frames.push(own);
    } else frames[frames.length - 1] += own;
  });
  const {merges, ...rest} = pattern;
  const folded = {...rest, loopstart: place.get(pattern.loopstart) ?? 0, loopend: place.get(pattern.loopend) ?? rows.length, rows, frames};
  // What is still empty is there for another voice. Each note becomes one cell with the empty rows after it.
  if (rows.length > 1) rows[0].forEach((_, voice) => mergeCells(folded, voice, 0, rows.length, true));
  return folded;
}
// groove: what new rows start from, and the row that Advanced tempo draws at normal height.
export function foldRows(project, {groove = projectGroove(project), ...changes} = {}) {
  project.songOrder.forEach((_, slot) => {
    if (slotHasLanes(project, slot) || slotGroove(project, slot)) throw new Error('Only songs without voice sequences and slot grooves can be folded.');
  });
  return {...project, ...changes, framesPerRow: groove[0], groove: [...groove], patterns: project.patterns.map(p => foldPattern(p, projectGroove(project)))};
}
