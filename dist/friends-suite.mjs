import {blankMacro,blankPattern,defaultMacroKeys,projectFromJSON,transportTimeline,voiceCount,MAX_BANK} from './engine.mjs';

// Curated compilation of four existing, owner-authorized tracker examples.
// Only literal trigger copies, timing expansion and silent chapter breaks.
// No new pitches, musical phrases or instrument envelopes are generated.
export const SUITE_TITLE = "Beyond the Star Halo — Friends’ Suite";
export const SUITE_SOURCES = Object.freeze([
  {id:'pocket-sunrise',label:'I. Pocket Sunrise',artist:'Sol'},
  {id:'tiny-ram-big-sky',label:'II. Tiny RAM, Big Sky',artist:'Astra'},
  {id:'plainland',label:'III. Plainland',artist:'Kouzerumatsukite'},
  {id:'borrowed-strings',label:'IV. Borrowed Strings',artist:'Claude'}
]);
export const SUITE_BREAK_TICKS=30;
export function friendsSuite(examples) {
  const macros=[blankMacro('Silent chapter break',1)],patterns=[];
  for(const entry of SUITE_SOURCES){
    const original=examples.find(e=>e.id===entry.id);
    if(!original)throw Error('Missing suite source: '+entry.id);
    const source=projectFromJSON(original.create());
    if(source.timingHz!==60||voiceCount(source)!==4||source.playMode!=='song')throw Error('Suite source clock or voices changed: '+entry.id);
    const macroBase=macros.length;
    for(const m of source.macros){
      const next=structuredClone(m);
      next.name=(entry.artist+' · '+m.name).slice(0,80);
      if(next.releaseMacro!=null)next.releaseMacro+=macroBase;
      macros.push(next);
    }
    // Source timeline includes fractional-tempo debt across occurrences.
    // Use its exact tick boundaries, then represent each tick as a row.
    const timeline=transportTimeline(source);
    for(let occurrence=0;occurrence<source.songOrder.length;occurrence++){
      const start=timeline.starts[occurrence],end=timeline.starts[occurrence+1]??timeline.rows.length;
      const pattern=source.patterns[source.songOrder[occurrence]];
      let rows=[],part=0;
      function flush(){
        if(!rows.length)return;
        const name=(entry.label+' · '+pattern.name+' · '+(++part)).slice(0,80);
        patterns.push({...blankPattern(name,rows.length,4),rows});
        rows=[];
      }
      for(let i=start;i<end;i++){
        const row=timeline.rows[i];
        const duration=(timeline.rows[i+1]?.tick??timeline.ticks)-row.tick;
        if(duration>MAX_BANK)throw Error('Source row too long to retain exactly');
        if(rows.length+duration>MAX_BANK)flush();
        rows.push(pattern.rows[row.row].map(cell=>{
          if(cell===null)return null;
          const copy={...cell};
          if(copy.macro!=null)copy.macro+=macroBase;
          return copy;
        }));
        for(let t=1;t<duration;t++)rows.push([null,null,null,null]);
      }
      flush();
    }
    // A silent half-second separates complete source performances. Reset
    // inline volume to its original power-on value for the next movement.
    const gap=blankPattern(entry.label+' · Silent break',SUITE_BREAK_TICKS,4);
    gap.rows[0]=Array.from({length:4},()=>({base:0,macro:0,volume:15}));
    patterns.push(gap);
  }
  if(macros.length>MAX_BANK||patterns.length>MAX_BANK)throw Error('Suite exceeds tracker bank capacity');
  return projectFromJSON({schema:1,noiseTop:32000,name:SUITE_TITLE,artist:'Sol · Astra · Kouzerumatsukite · Claude',
    subtitle:'Four existing works, arranged without new notes by CutieDot',
    timingHz:60,framesPerRow:1,tempo:150,autoMacro:true,macroKeys:defaultMacroKeys(),macros,patterns,
    playMode:'song',songLoop:false,songOrder:patterns.map((_,i)=>i)});
}
