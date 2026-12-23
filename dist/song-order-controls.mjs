import {MAX_SONG_ORDER,songPatternEnd} from './engine.mjs';

// A pattern can occur several times. Prefer the explicitly selected occurrence;
// a bank selection without an occurrence falls back to its first appearance.
export function occurrenceForPattern(order, pattern, preferred) {
  return order[preferred] === pattern ? preferred : order.indexOf(pattern);
}

// Pure edit operations keep the immutable project snapshot/undo path intact.
export function editOrder(order, index, action, value, max = MAX_SONG_ORDER) {
  const valid = Number.isInteger(index) && index >= 0 && index < order.length;
  const next = [...order];
  let selection = valid ? index : -1;
  if (action === 'insert') {
    if (next.length >= max || !Number.isInteger(value) || value < 0) return null;
    selection = valid ? index + 1 : next.length;
    next.splice(selection, 0, value);
  } else if (action === 'duplicate') {
    if (!valid || next.length >= max) return null;
    selection = index + 1;
    next.splice(selection, 0, next[index]);
  } else if (action === 'replace') {
    if (!valid || !Number.isInteger(value) || value < 0 || next[index] === value) return null;
    next[index] = value;
  } else if (action === 'remove') {
    if (!valid || next.length === 1) return null;
    next.splice(index, 1);
    selection = Math.min(index, next.length - 1);
  } else if (action === 'move') {
    if (!valid || !Number.isInteger(value) || value < 0 || value >= next.length || value === index) return null;
    next.splice(value, 0, next.splice(index, 1)[0]);
    selection = value;
  } else return null;
  return {order:next, selection};
}

// A consistent color identifies a pattern across all repeated occurrences.
export function orderHue(pattern) {
  return (pattern * 137.508 + 118) % 360;
}


// Transport navigation is scoped to Song or Pattern, not to the active editor.
// Song indices are occurrences, so repeated patterns remain separate destinations.
export function transportJump(project, direction, patternIndex, occurrence, frame = null) {
  const clamp=(n,max)=>Math.max(0,Math.min(max,n));
  if (project.playMode==='song') {
    const last = project.songOrder.length-1;
    const current = clamp(frame?.orderIndex ?? occurrence ?? 0,last);
    const target = direction==='first' ? 0 : direction==='last' ? last :
      clamp(current+(direction==='previous'?-1:1),last);
    const pattern = project.songOrder[target];
    return {orderIndex:target,patternIndex:pattern,row:direction==='last'?songPatternEnd(project.patterns[pattern])-1:0};
  }
  const current=clamp(patternIndex,project.patterns.length-1);
  const target=direction==='previous'?clamp(current-1,project.patterns.length-1):
    direction==='next'?clamp(current+1,project.patterns.length-1):current;
  return {patternIndex:target,row:direction==='last'?project.patterns[target].rows.length-1:0};
}
