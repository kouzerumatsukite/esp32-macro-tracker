import {signed, macroEnd} from './engine.mjs';

// Visualize existing register values without simulating or generating sound.
// Both domains share a centered zero; ABS is unsigned, REL is int8.
export function macroPitchPreview(macro){
  const count=macroEnd(macro);
  const values=Array.from({length:count},(_,step)=>{
    const relative=Boolean(macro.relative[step]);
    return {step,relative,value:relative?signed(macro.pitches[step]):macro.pitches[step]};
  });
  const extent=Math.max(4,...values.map(({value})=>Math.abs(value)));
  const range=Math.min(256,Math.ceil(extent/4)*4);
  return {values,range,loopstart:macro.loopstart,loopend:macro.loopend,releaseloop:macro.releaseloop??null,count};
}
export function macroPitchRect(value,range,width,height,step,count){
  const zero=height/2,span=Math.max(1,zero-3);
  const tip=zero-value/range*span;
  return {x:step*width/count, y:value===0?zero-1.5:Math.min(zero,tip), width:width/count, height:Math.max(value===0?3:1.5,Math.abs(tip-zero))};
}

// Each audible voice/held key retains its own identity, even when several
// notes reach the same macro step on the same visual frame.
export function macroPlayheads(macroIndex,count,songVoices,auditionStates,auditionSamples){
  const heads=[];
  const valid=sample=>sample?.macro===macroIndex&&Number.isInteger(sample.step)&&sample.step>=0&&sample.step<count;
  for(let slot=0;slot<(songVoices?.length??0);slot++){
    const sample=songVoices[slot];
    if(valid(sample))heads.push({kind:'song',slot,step:sample.step});
    for(const [macro,step] of sample?.under??[])if(valid({macro,step}))heads.push({kind:'song',slot,step});   // still running below a newer one
  }
  for(let slot=0;slot<auditionStates.length;slot++){
    const state=auditionStates[slot];
    if(!state||state.macro!==macroIndex)continue;
    const sample=auditionSamples[slot];
    if(valid(sample))heads.push({kind:'audition',slot,step:sample.step});
    else heads.push({kind:'audition',slot,step:Math.max(0,Math.min(count-1,state.step??0))});
  }
  return heads;
}

// Stable visual lanes for keyboard polyphony, independent of the song mixer.
// Surviving held notes keep their lanes when another key is released.
export function macroRainLanes(states,first,preferred,previous=[]){
  const active=[];
  for(let slot=first;slot<states.length;slot++){
    const state=states[slot];
    if(state)active.push({slot,base:state.base,key:state.key});
  }
  const used=new Set();
  const mapped=active.map(note=>{
    const old=previous.find(p=>p.slot===note.slot&&p.key===note.key);
    if(old&&!used.has(old.lane)){used.add(old.lane);return {...note,lane:old.lane};}
    return note;
  });
  for(const note of mapped){
    if(note.lane!==undefined)continue;
    let lane=used.size===0?preferred:0;
    while(used.has(lane))lane++;
    note.lane=lane;used.add(lane);
  }
  return mapped;
}

export const macroModeColor=relative=>relative?'#bd9bfa':'#9bdf9a';
