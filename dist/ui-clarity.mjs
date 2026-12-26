import {COMPONENT_NAMES,componentUsers} from './macro-components.mjs';

// Read the same identity rules as the editor. No content-based deduplication.
export function sharedComponentInfo(macros,id){
  return Object.entries(COMPONENT_NAMES).map(([kind,label])=>{
    const users=componentUsers(macros,id,kind);
    return {kind,label,users,count:users.length};
  }).filter(info=>info.count>1);
}
// The two pattern dropdowns do different jobs: one changes the song, one changes what you edit.
export function slotLabels(slot,plays,editing){
  const valid=slot>=0&&plays!=null;
  return {plays:valid?'Slot '+String(slot+1).padStart(2,'0')+' plays':'No slot',editing:'Editing',different:valid&&plays!==editing};
}
export function editorModeInfo(tab,enabled,touch=false){
  if(touch)return tab==='macro'
    ? (enabled?{label:'EDIT',hint:'Tap a value to change it'}:{label:'BROWSE',hint:'Tap a macro above · hold the piano to listen'})
    : (enabled?{label:'EDIT',hint:'Tap a cell to change it'}:{label:'BROWSE',hint:'Tap a row to select it · turn on Edit mode to change notes'});
  if(tab==='macro')return enabled
    ? {label:'EDIT',hint:'Space: exit · ←/→ component · ↑/↓ step'}
    : {label:'BROWSE',hint:'Space: edit · ←/→ macro · ↑/↓ step'};
  return enabled
    ? {label:'EDIT',hint:'Piano keys: enter notes · ↑/↓ row · ←/→ cells'}
    : {label:'BROWSE',hint:'Edit mode: enter notes · Space: play/pause'};
}

// Display and clipboard labels follow the selected radix; the project retains numeric indices.
export const macroNumber = (index,decimal=false) => index.toString(decimal?10:16).toUpperCase().padStart(2,'0');
export function macroIndexFromText(text,decimal=false){
  const token=text.trim().replace(/^m/i,'');
  if(!(decimal?/^[0-9]{1,3}$/:/^[0-9a-f]{1,2}$/i).test(token))return NaN;
  const index=parseInt(token,decimal?10:16);return index<=255?index:NaN;
}
export const volumeNumber=(value,decimal=false)=>value==null?'':value.toString(decimal?10:16).toUpperCase();
export function inlineVolumeFromText(text,decimal=false){
  const token=text.trim().replace(/^v/i,'');
  if(!(decimal?/^[0-9]{1,2}$/:/^[0-9a-f]$/i).test(token))return NaN;
  const value=parseInt(token,decimal?10:16);return value<=15?value:NaN;
}

// Song playback honors a shortened loop end as an occurrence length. Keep
// that unusual setting visible rather than hiding a real timing constraint.
export const showPatternLoopControls=(playMode,pattern)=>playMode==='pattern'||Boolean(pattern.loop&&pattern.loopend<pattern.rows.length);
