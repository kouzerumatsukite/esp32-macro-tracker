// Merged cells of a pattern: several rows of one voice shown and edited as one, like in a spreadsheet.
//   pattern.merges = [[row, voice, rows], ...]     left out when there are none
// A merge is only a frame around one cell and the empty rows below it. Steps and time go on as ever, so it
// changes nothing you hear. If anything puts an event into a covered row, the merge gives way, not the event.
const lookup = new WeakMap(); // from the list itself: every change makes a new one

const covers = pattern => {
  let map = lookup.get(pattern.merges);
  if (!map) {
    lookup.set(pattern.merges, map = new Map());
    for (const [row, voice, rows] of pattern.merges) for (let i = 0; i < rows; i++) map.set((row + i) * 16 + voice, {row, rows});
  }
  return map;
};
// The merge that a cell belongs to: {row: its first row, rows}, or null.
export const mergeAt = (pattern, row, voice) => pattern?.merges ? covers(pattern).get(row * 16 + voice) ?? null : null;

const store = (pattern, list) => {if (list.length) pattern.merges = list.sort((a, b) => a[0] - b[0] || a[1] - b[1]); else delete pattern.merges;};
export function tidyMerges(pattern) {
  if (!pattern.merges) return;
  const taken = new Set(), next = [];
  for (const [row, voice, rows] of [...pattern.merges].sort((a, b) => a[0] - b[0] || a[1] - b[1])) {
    let end = row;
    while (end < row + rows && end < pattern.rows.length && voice < pattern.rows[0].length && !taken.has(end * 16 + voice)
      && (end === row || !pattern.rows[end][voice])) end++;
    if (end - row < 2) continue;
    for (let i = row; i < end; i++) taken.add(i * 16 + voice);
    next.push([row, voice, end - row]);
  }
  if (JSON.stringify(next) !== JSON.stringify(pattern.merges)) store(pattern, next);
}
export const mergesValid = list => Array.isArray(list) && list.every(m => Array.isArray(m) && m.length === 3
  && m.every(Number.isInteger) && m[0] >= 0 && m[1] >= 0 && m[1] < 16 && m[2] >= 1);

export function unmergeCells(pattern, voice, row, rows) {
  if (!pattern.merges) return 0;
  const kept = pattern.merges.filter(m => m[1] !== voice || m[0] >= row + rows || m[0] + m[2] <= row), removed = pattern.merges.length - kept.length;
  if (removed) store(pattern, kept);
  return removed;
}
// Events below the first row: what "one big cell" has to move or give up.
export function eventsBelow(pattern, voice, row, rows) {
  let count = 0;
  for (let i = row + 1; i < row + rows; i++) if (pattern.rows[i][voice]) count++;
  return count;
}
// between = false: one cell for all rows. It keeps the first event, moved to the top if the first row is empty.
// between = true: every event is merged with the empty rows after it, and nothing is lost.
export function mergeCells(pattern, voice, row, rows, between = false) {
  unmergeCells(pattern, voice, row, rows);
  const list = [...pattern.merges ?? []];
  let start = row;
  const cells = pattern.rows;
  if (!between && !cells[row][voice]) for (let i = row + 1; i < row + rows; i++) if (cells[i][voice]) {
    cells[row][voice] = cells[i][voice]; cells[i][voice] = null; break;
  }
  const close = end => {if (end - start > 1) list.push([start, voice, end - start]);};
  for (let i = row + 1; i < row + rows; i++) {
    if (!cells[i][voice]) continue;
    if (between) {close(i); start = i;} else cells[i][voice] = null;
  }
  close(row + rows);
  store(pattern, list);
}
// The same block, large enough that no merge is only partly inside.
export function growBlock(at, block) {
  let {top, bottom} = block;
  for (let again = true; again;) {
    again = false;
    for (let voice = block.left; voice <= block.right; voice++) for (const row of [top, bottom]) {
      const merge = at(row, voice);
      if (!merge) continue;
      if (merge.row < top) {top = merge.row; again = true;}
      if (merge.row + merge.rows - 1 > bottom) {bottom = merge.row + merge.rows - 1; again = true;}
    }
  }
  return {...block, top, bottom};
}

// ---- Moving the line between two cells of a voice ----
// The cells of a voice from top to bottom. Empty rows that belong to no merge are left out.
export function voiceCells(pattern, voice) {
  const list = [];
  for (let row = 0, rows; row < pattern.rows.length; row += rows) {
    const merge = mergeAt(pattern, row, voice), event = pattern.rows[row][voice];
    rows = merge?.row === row ? merge.rows : 1;
    if (event || rows > 1) list.push({row, rows, event});
  }
  return list;
}
function writeCells(pattern, voice, cells) {
  for (const row of pattern.rows) row[voice] = null;
  const list = (pattern.merges ?? []).filter(m => m[1] !== voice);
  for (const {row, rows, event} of cells) {
    pattern.rows[row][voice] = event;
    if (rows > 1) list.push([row, voice, rows]);
  }
  store(pattern, list);
}
// The line above a row, if a cell starts or ends there: {min, max, event, move(to)}, else null. min and max are the rows it can go to.
// The note below it starts at the new row and still ends where it did; the cell above grows or shrinks along.
// along = true: everything below keeps its length and moves too.
export function cellEdge(pattern, voice, row, along = false) {
  const end = pattern.rows.length, cells = voiceCells(pattern, voice), until = cell => cell.row + cell.rows;
  const below = cells.find(c => c.row === row), above = cells.findLast(c => c.row < row), rest = cells.filter(c => c.row >= row);
  const touching = above && until(above) === row;
  if (row >= end || !below && !touching) return null;
  // Two plain notes in a row are just two notes. With a merged cell on either side, the line belongs to both.
  const joined = touching && (!below || above.rows > 1 || below.rows > 1);
  const next = rest.find(c => c.row > row)?.row ?? end;
  const fixed = below && (below.rows > 1 || joined && next === row + 1), stop = fixed ? until(below) : next;
  const min = !above ? 0 : !touching ? until(above) : above.event ? above.row + 1 : above.row;
  const last = rest.findLast(c => c.event);
  const max = along ? row + end - 1 - (last?.row ?? row) : !below || fixed && !below.event ? stop : stop - 1;
  return {min, max, event: below?.event ?? null, move(to) {
    to = Math.max(min, Math.min(max, to));
    const by = to - row, list = cells.filter(c => c.row < row && !(joined && c === above));
    if (joined && to > above.row) list.push({...above, rows: to - above.row});
    if (!above && !row && to && below.rows > 1) list.push({row: 0, rows: to, event: null});
    if (along) for (const cell of rest) {
      const start = cell.row + by, reach = until(cell) === end && (cell.rows > 1 || joined) ? end : Math.min(end, start + cell.rows);
      if (start < end) list.push({...cell, row: start, rows: reach - start});
    } else {
      if (below && to < stop) list.push({...below, row: to, rows: fixed ? stop - to : 1});
      list.push(...rest.filter(c => c !== below));
    }
    writeCells(pattern, voice, list);
    return to;
  }};
}

// Per-voice displayed merge intervals in a mounted row. The exact playback
// row remains green; the dim extension uses this mask even across thin rows.
export function mergedPlaybackMask(ranges, row) {
  if (!ranges || row == null) return 0;
  let mask = 0;
  for (let v = 0; v < ranges.length; v++) {
    const range = ranges[v];
    if (range && row >= range[0] && row < range[1]) mask |= 1 << v;
  }
  return mask;
}

// A lane may end or loop partway through a source merge. Clip to its displayed
// occurrence so a playhead in the next repetition cannot light this one.
export function displayedMergeRange(merge,row,sourceRow,remaining) {
  if (!merge) return null;
  const start = row - sourceRow + merge.row;
  return [start, Math.min(start + merge.rows, row + remaining)];
}
