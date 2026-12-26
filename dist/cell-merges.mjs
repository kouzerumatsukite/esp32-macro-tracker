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
