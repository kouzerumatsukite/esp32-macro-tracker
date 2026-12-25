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
