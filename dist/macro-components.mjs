// Shared register arrays are references in memory, indexed pools on disk.
// Identical *values* do not imply sharing: only an explicit link does.
export const COMPONENT_FIELDS=Object.freeze({
  pitch:['pitches','relative'],duty:['duties'],volume:['volumes'],noise:['noiseFreq']
});
export const COMPONENT_NAMES=Object.freeze({pitch:'Pitch + ABS/REL',duty:'Duty',volume:'Volume',noise:'Noise'});
const kinds=Object.keys(COMPONENT_FIELDS);
const validate=(macros,id,kind)=>{
  if(!Number.isInteger(id)||!macros[id]||!COMPONENT_FIELDS[kind])throw new Error('Invalid macro component.');
};
const same=(a,b,kind)=>Boolean(a&&b&&COMPONENT_FIELDS[kind].every(field=>a[field]&&a[field]===b[field]));
export function componentUsers(macros,id,kind){
  validate(macros,id,kind);
  return macros.flatMap((m,i)=>i===id||same(m,macros[id],kind)?[i]:[]);
}
export function linkComponent(macros,id,source,kind){
  validate(macros,id,kind);validate(macros,source,kind);
  if(id===source)return;
  for(const field of COMPONENT_FIELDS[kind]){
    if(!macros[source][field])macros[source][field]=Array(256).fill(field==='volumes'?255:0);
    macros[id][field]=macros[source][field];
  }
}
export function makeComponentUnique(macros,id,kind){
  validate(macros,id,kind);
  for(const field of COMPONENT_FIELDS[kind])if(macros[id][field])macros[id][field]=[...macros[id][field]];
}
export function hasSharedComponents(macros){
  return macros.some((_,id)=>kinds.some(kind=>componentUsers(macros,id,kind).length>1));
}
// The input was fully validated by the engine before calling this. Retain
// explicitly shared identities after conversion of signed pitch bytes etc.
export function restoreComponentLinks(raw,normalized){
  for(const kind of kinds){
    const seen=new Map();
    for(let i=0;i<raw.length;i++){
      const fields=COMPONENT_FIELDS[kind],first=raw[i][fields[0]];
      if(!first)continue;
      let group=seen.get(first);if(!group)seen.set(first,group=[]);
      const previous=group.find(j=>same(raw[j],raw[i],kind));
      if(previous!==undefined){
        for(const field of fields){
          // Explicitly linked all-zero noise arrays must stay linkable.
          if(!normalized[previous][field])normalized[previous][field]=[...raw[previous][field]];
          normalized[i][field]=normalized[previous][field];
        }
      }else group.push(i);
    }
  }
}
export function packMacroComponents(macros){
  const pools=Object.fromEntries(kinds.map(k=>[k,[]]));
  const sources=Object.fromEntries(kinds.map(k=>[k,[]]));
  const descriptors=macros.map((macro,i)=>{
    const {pitches,relative,duties,volumes,noiseFreq,...metadata}=macro;
    const components={};
    for(const kind of kinds){
      const fields=COMPONENT_FIELDS[kind];
      if(kind==='noise'&&!noiseFreq){components.noise=null;continue;}
      let at=sources[kind].findIndex(m=>same(m,macro,kind));
      if(at<0){
        at=pools[kind].length;sources[kind].push(macro);
        pools[kind].push(kind==='pitch'?{pitches:[...pitches],relative:[...relative]}:[...(macro[fields[0]]??Array(256).fill(255))]);
      }
      components[kind]=at;
    }
    return {...metadata,components};
  });
  return {macroComponents:pools,macros:descriptors};
}
export function expandMacroComponents(raw){
  if(raw?.schema!==2)return raw;
  const pools=raw.macroComponents;
  if(!pools||!Array.isArray(raw.macros)||!raw.macros.length||raw.macros.length>256||!kinds.every(k=>Array.isArray(pools[k])&&pools[k].length<=256))throw new Error('Invalid shared macro component pools.');
  const macros=raw.macros.map(m=>{
    if(!m||!m.components)throw new Error('Invalid macro descriptor.');
    const {components,...metadata}=m;
    const result={...metadata};
    for(const kind of kinds){
      const ref=components[kind],fields=COMPONENT_FIELDS[kind];
      if(kind==='noise'&&ref===null){delete result.noiseFreq;continue;}
      if(!Number.isInteger(ref)||ref<0||ref>=pools[kind].length)throw new Error('Invalid '+kind+' component reference.');
      const data=pools[kind][ref];
      if(kind==='pitch'){result.pitches=data?.pitches;result.relative=data?.relative;}
      else result[fields[0]]=data;
    }
    return result;
  });
  const {macroComponents,...rest}=raw;
  return {...rest,schema:1,macros};
}
export function packProject(project){
  return {...project,schema:2,...packMacroComponents(project.macros)};
}
// Paste is transactional, but commit arrays in-place so links survive.
export function commitComponentValues(target,staged){
  for(const fields of Object.values(COMPONENT_FIELDS))for(const field of fields){
    if(!staged[field])continue;
    if(!target[field])target[field]=[...staged[field]];
    else for(let i=0;i<staged[field].length;i++)target[field][i]=staged[field][i];
  }
}
