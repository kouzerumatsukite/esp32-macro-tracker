// Fixed-height virtual grid geometry, independent of the DOM.
export function windowRows(count, height, pad, scroll, viewport, previous, overscan = 6, guard = 2) {
  const first = Math.max(0, Math.min(count, Math.floor((scroll - pad) / height)));
  const last = Math.max(first, Math.min(count, Math.ceil((scroll + viewport - pad) / height)));
  const needFirst = Math.max(0, first - guard);
  const needLast = Math.min(count, last + guard);
  if (previous && previous.start <= needFirst && previous.end >= needLast &&
      previous.end <= count && previous.end - previous.start <= Math.ceil(viewport / height) + 2 * overscan + 2) {
    return previous;
  }
  return {start: Math.max(0, first - overscan), end: Math.min(count, Math.max(first + 1, last) + overscan)};
}
export function rowTop(row, height, pad, scroll) {
  return pad + row * height - scroll;
}
export function ensureVisibleScroll(row, height, pad, scroll, viewport) {
  const top = rowTop(row, height, pad, scroll);
  if (top < 0) return pad + row * height;
  if (top + height > viewport) return pad + (row + 1) * height - viewport;
  return scroll;
}
export function centerScroll(row, height, pad, viewport) {
  return pad + row * height - (viewport - height) / 2;
}
