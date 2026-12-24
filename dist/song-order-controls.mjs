import {MAX_SONG_ORDER} from './engine.mjs';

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
    return {orderIndex:target,patternIndex:pattern,row:0};
  }
  const current=clamp(patternIndex,project.patterns.length-1);
  const last=project.patterns.length-1;
  const target=direction==='first'?0:direction==='last'?last:
    clamp(current+(direction==='previous'?-1:1),last);
  return {patternIndex:target,row:0};
}

// Preserve the chosen *occurrence*, even when pattern IDs repeat. If it is
// deleted, the next surviving occurrence takes its place (or the new last).
export function remapLoopStart(loopStart, source, action, changed) {
  let i=loopStart??0;
  if(action==='all'||action==='clear')return 0;
  if(action==='insert'||action==='duplicate'){
    if(changed.selection<=i)i++;
  }else if(action==='remove'){
    if(source<i)i--;
  }else if(action==='move'){
    const dest=changed.selection;
    if(i===source)i=dest;
    else if(source<i&&i<=dest)i--;
    else if(dest<=i&&i<source)i++;
  }
  return Math.max(0,Math.min(changed.order.length-1,i));
}

// Optional colors travel with arrangement occurrences, not with pattern-bank
// IDs. Legacy projects derive the same stable hue as before.
export const ORDER_PALETTE=['#a3e635','#22c55e','#14b8a6','#22d3ee','#60a5fa','#818cf8','#a78bfa','#e879f9','#f472b6','#fb7185','#fb923c','#facc15'];
export function orderColorValid(value){return value===null||typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value);}
export function orderColors(project){return Array.from({length:project.songOrder.length},(_,i)=>project.songOrderColors?.[i]??null);}
export function editOrderColors(project,source,action,changed,color=null){
  const next=orderColors(project);
  if(action==='all'||action==='clear')return changed.order.map(()=>null);
  if(action==='insert')next.splice(changed.selection,0,color);
  else if(action==='duplicate')next.splice(changed.selection,0,next[source]);
  else if(action==='remove')next.splice(source,1);
  else if(action==='move')next.splice(changed.selection,0,next.splice(source,1)[0]);
  else if(action==='paste')next[source]=color;
  return next;
}
export function nextEmptyPattern(project,clearing=false){
  const used=new Set(project.songOrder);
  const index=project.patterns.findIndex((pattern,i)=>(clearing||!used.has(i))&&pattern.rows.every(row=>row.every(cell=>cell===null)));
  return index<0?project.patterns.length:index;
}
export function orderColorHex(pattern,hue=orderHue(pattern)){
  // HSL hue with 65% saturation / 64% lightness, used as native picker seed.
  const h=hue/60,s=.65,l=.64,c=(1-Math.abs(2*l-1))*s,x=c*(1-Math.abs(h%2-1)),m=l-c/2;
  const vals=h<1?[c,x,0]:h<2?[x,c,0]:h<3?[0,c,x]:h<4?[0,x,c]:h<5?[x,0,c]:[c,0,x];
  return '#'+vals.map(v=>Math.round((v+m)*255).toString(16).padStart(2,'0')).join('');
}
