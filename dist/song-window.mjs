import {songPatternEnd,clockAtSongRow,advanceSong,projectGroove} from './engine.mjs';

// Absolute row keys follow playback, including repeated patterns and song loops.
// A three-occurrence virtual span provides context without mounting whole sheets.
export function songWindow(project, frame) {
  if(frame?.row==null||frame.orderIndex==null)return null;
  const order=project.songOrder,n=order.length,i=frame.orderIndex;
  if(i<0||i>=n||order[i]!==frame.patternIndex)return null;
  const activeBase=frame.sequenceIndex-frame.row;
  const segment=(index,start,active=false)=>{
    const patternIndex=order[index],entry=project.patterns[patternIndex];
    return {orderIndex:index,patternIndex,start,end:start+songPatternEnd(entry),entry,active};
  };
  const active=segment(i,activeBase,true),segments=[active];
  const loopStart=project.songLoopStart??0;
  // When the intro has already played, the previous occurrence at the loop
  // point is the last occurrence, not the one preceding the intro boundary.
  let wrapped=false;
  if(project.songLoop&&i===loopStart){
    let firstBase=0;
    for(let j=0;j<i;j++)firstBase+=songPatternEnd(project.patterns[order[j]]);
    wrapped=activeBase>firstBase;
  }
  const prev=wrapped?n-1:i>0?i-1:null;
  const next=i+1<n?i+1:project.songLoop?loopStart:null;
  if(prev!==null){const length=songPatternEnd(project.patterns[order[prev]]);segments.unshift(segment(prev,activeBase-length));}
  if(next!==null)segments.push(segment(next,active.end));
  return {key:segments.map(s=>[s.orderIndex,s.patternIndex,s.start,s.end]).flat().join('/'),
    start:segments[0].start,end:segments.at(-1).end,activeBase,activeEnd:active.end,segments};
}
export function songWindowRow(window,absoluteRow){
  const segment=window?.segments.find(s=>absoluteRow>=s.start&&absoluteRow<s.end);
  return segment?{...segment,row:absoluteRow-segment.start}:null;
}
// Pre-roll only on an explicit seek; keep a small exact tail for the viewport.
// Automatic pattern switches already have real history and forecast tiles.
export function seekHistory(project,orderIndex,row,targetClock,maxRows=32){
  if(orderIndex===0&&row===0)return [];
  let i=orderIndex,y=row,remaining=maxRows;
  while(remaining>0){
    if(y>=remaining){y-=remaining;break;}
    remaining-=y;
    if(i===0){y=0;break;}
    i--;y=songPatternEnd(project.patterns[project.songOrder[i]]);
  }
  // The loop may have stopped on an occurrence's exclusive end.
  if(y===songPatternEnd(project.patterns[project.songOrder[i]])){i++;y=0;}
  if(i===orderIndex&&y===row)return [];
  const c=clockAtSongRow(project,projectGroove(project),i,y),history=[];
  while(c.tick<targetClock.tick)history.push(advanceSong(c,project,projectGroove(project)));
  return history;
}

// Retain complete recent rows. Prune in batches at row boundaries, rather
// than shifting a potentially 76,800-entry array on every 1920 Hz tick.
export function appendFrameHistory(history,frame){
  history.push(frame);
  if(frame.frameInRow!==0||history.length<2)return;
  const first=history[0].sequenceIndex;
  if(frame.sequenceIndex-first<72)return;
  const cutoff=frame.sequenceIndex-64;
  let lo=0,hi=history.length;
  while(lo<hi){const mid=(lo+hi)>>>1;if(history[mid].sequenceIndex<cutoff)lo=mid+1;else hi=mid;}
  if(lo)history.splice(0,lo);
}
