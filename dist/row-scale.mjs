// Where rows are, in pixels, when they are zoomed or when their height shows how long they last.
// index is a row, fractions included. After the last row the list goes on at loopStart, if there is one.
// Before the first row and after the end of a list that does not loop, rows have the plain height.
export const ROW_HEIGHT = 28, MIN_ROW_HEIGHT = 4, MAX_ROW_HEIGHT = 2000;
export const ZOOMS = Object.freeze([.35, .5, .7, .85, 1, 1.2, 1.5, 2, 3, 4]);

// An average row of the groove has the plain height. Only very short and very long rows are not to scale.
export function rowHeights(frames, groove, plain = ROW_HEIGHT) {
  const average = groove.reduce((sum, n) => sum + n, 0) / groove.length;
  return frames.map(n => Math.max(MIN_ROW_HEIGHT, Math.min(MAX_ROW_HEIGHT, Math.round(n / average * plain))));
}

export function rowScale(heights, loopStart = null, plain = ROW_HEIGHT) {
  const count = heights.length, sums = [0];
  for (const height of heights) sums.push(sums.at(-1) + height);
  const loops = loopStart !== null && loopStart < count, total = sums[count];
  const cycle = loops ? count - loopStart : 0, cycleHeight = loops ? total - sums[loopStart] : 0;
  // A row of the list, and how far the loops before it moved it down.
  const locate = row => {
    if (row < 0 || row >= count && !loops) return null;
    if (row < count) return {row, shift: 0};
    const past = row - count;
    return {row: loopStart + past % cycle, shift: total - sums[loopStart] + Math.floor(past / cycle) * cycleHeight};
  };
  const height = index => {const at = locate(Math.floor(index)); return at ? heights[at.row] : plain;};
  const y = index => {
    const row = Math.floor(index), part = index - row, at = locate(row);
    if (at) return sums[at.row] + at.shift + part * heights[at.row];
    return row < 0 ? index * plain : total + (index - count) * plain;
  };
  const at = top => {
    if (top < 0) return top / plain;
    let base = 0, rest = top;
    if (top >= total) {
      if (!loops) return count + (top - total) / plain;
      const turns = Math.floor((top - total) / cycleHeight);
      base = count + turns * cycle - loopStart;
      rest = sums[loopStart] + top - total - turns * cycleHeight;
    }
    let low = 0, high = count - 1;
    while (low < high) {const middle = (low + high + 1) >> 1; if (sums[middle] <= rest) low = middle; else high = middle - 1;}
    return base + low + (rest - sums[low]) / heights[low];
  };
  return {y, at, height};
}
export const PLAIN_ROWS = Object.freeze({y: index => index * ROW_HEIGHT, at: top => top / ROW_HEIGHT, height: () => ROW_HEIGHT});
// The same rows, counted from another number.
export const shiftScale = (scale, shift) => shift ? {y: index => scale.y(index + shift), at: top => scale.at(top) - shift, height: index => scale.height(index + shift)} : scale;

// The rows to keep mounted: the visible ones and some around them. The last window stays while it still covers the view.
export function windowScaledRows(count, top, at, pad, scroll, viewport, previous, overscan = 6, guard = 2) {
  const clamp = n => Math.max(0, Math.min(count, n));
  const first = clamp(Math.floor(at(scroll - pad))), last = Math.max(first, clamp(Math.ceil(at(scroll + viewport - pad))));
  if (previous && previous.start <= Math.max(0, first - guard) && previous.end >= Math.min(count, last + guard)
    && previous.end <= count && previous.end - previous.start <= last - first + 3 * overscan) return previous;
  return {start: Math.max(0, first - overscan), end: Math.min(count, Math.max(first + 1, last) + overscan)};
}

// Text belongs to the merged cell, not just its first timing row. Borrow
// only visual space from its covered rows, never from the next cell.
export function mergedLabelHeight(scale, key, rows, readable = 18, cap = ROW_HEIGHT) {
  const first = scale.height(key);
  if (rows < 2 || first >= readable) return 0;
  const height = Math.min(cap, scale.y(key + rows) - scale.y(key));
  return height > first ? height : 0;
}

// A dense event gets a readable ink box even when its timing cell is tiny.
// The bottom-most label is painted last. Never cross an occurrence boundary.
export function layeredLabelHeight(scale, key, coveredRows, end, readable = 18, cap = ROW_HEIGHT) {
  if (key >= end) return 0;
  const cell = scale.y(Math.min(end, key + coveredRows)) - scale.y(key);
  return Math.min(cap, Math.max(readable, cell), scale.y(end) - scale.y(key));
}
// Only the few rows that could be touched by 18px ink need a raised label.
export function followsShortRow(scale, key, start, readable = 18) {
  const y = scale.y(key);
  for (let p = key - 1; p >= start && y - scale.y(p) < readable; --p) {
    if (scale.height(p) < readable) return true;
  }
  return false;
}
