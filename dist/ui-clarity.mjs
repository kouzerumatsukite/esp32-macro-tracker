import {COMPONENT_NAMES,componentUsers} from './macro-components.mjs';

// Read the same identity rules as the editor. No content-based deduplication.
export function sharedComponentInfo(macros,id){
  return Object.entries(COMPONENT_NAMES).map(([kind,label])=>{
    const users=componentUsers(macros,id,kind);
    return {kind,label,users,count:users.length};
  }).filter(info=>info.count>1);
}
export function editorModeInfo(tab,enabled){
  if(tab==='macro')return enabled
    ? {label:'EDIT',hint:'Space: exit · ←/→ component · ↑/↓ step'}
    : {label:'BROWSE',hint:'Space: edit · ←/→ macro · ↑/↓ step'};
  return enabled
    ? {label:'EDIT',hint:'Piano keys: enter notes · ↑/↓ row · ←/→ cells'}
    : {label:'BROWSE',hint:'Edit mode: enter notes · Space: play/pause'};
}
