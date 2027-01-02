import {macroEnd} from './key-cells.mjs';
import {ensureMacroBudget,growthValues} from './macro-budget.mjs';
import {lengthenMacro} from './macro-columns.mjs';
// Shared register arrays are references in memory, indexed pools on disk.
// Identical *values* do not imply sharing: only an explicit link does.
export const COMPONENT_FIELDS=Object.freeze({
  pitch:['pitches','relative'],duty:['duties','dutyRelative'],volume:['volumes','volumeRelative'],noise:['noiseFreq','noiseRelative','noise','noiseOn'],
  pan:['pan','panRelative'],phase:['phase','phaseRelative'],fine:['fine','fineRelative']
});
// Noise is either the old noiseFreq or noise with its switch. The first field makes the component; an ABS/REL list may be missing, except for pitch.
// Not in files from before they existed, and left out when nothing uses them.
const late=['pan','phase','fine'];
const optional=new Set(['noise','pan','phase','fine']);
export const COMPONENT_NAMES=Object.freeze({pitch:'Pitch + ABS/REL',duty:'Duty',volume:'Volume',noise:'Noise',pan:'Pan',phase:'Phase',fine:'Fine pitch'});
const kinds=Object.keys(COMPONENT_FIELDS), MOST=1024;
const validate=(macros,id,kind)=>{
  if(!Number.isInteger(id)||!macros[id]||!COMPONENT_FIELDS[kind])throw new Error('Invalid macro component.');
};
const main=(macro,kind)=>macro[COMPONENT_FIELDS[kind][0]]??(kind==='noise'?macro.noise:undefined);
const same=(a,b,kind)=>Boolean(a&&b&&main(a,kind)&&COMPONENT_FIELDS[kind].every(field=>a[field]===b[field]));
export function componentUsers(macros,id,kind){
  validate(macros,id,kind);
  return macros.flatMap((m,i)=>i===id||same(m,macros[id],kind)?[i]:[]);
}
export function linkComponent(macros,id,source,kind){
  validate(macros,id,kind);validate(macros,source,kind);
  if(id===source)return;
  const sourceMacro=macros[source], target=macros[id], fields=COMPONENT_FIELDS[kind];
  const extra=fields.reduce((n,field)=>n+Math.max(0,(sourceMacro[field]?.length??0)-(target[field]?.length??0)),0);
  ensureMacroBudget(macros,extra+growthValues(macros,sourceMacro,macroEnd(target)));
  for(const field of COMPONENT_FIELDS[kind]){
    if(!main(macros[source],kind))macros[source][COMPONENT_FIELDS[kind][0]]=Array(Math.max(256,macroEnd(macros[source])||0)).fill(kind==='volume'?255:0);
    if(macros[source][field])macros[id][field]=macros[source][field];else delete macros[id][field];
  }
  lengthenMacro(macros[id]);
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
      const fields=COMPONENT_FIELDS[kind],first=main(raw[i],kind);
      if(!first)continue;
      let group=seen.get(first);if(!group)seen.set(first,group=[]);
      const previous=group.find(j=>same(raw[j],raw[i],kind));
      if(previous!==undefined){
        for(const field of fields){
          // Explicitly linked all-zero noise arrays must stay linkable.
          if(!normalized[previous][field]&&raw[previous][field]&&optional.has(kind)&&(kind==='noise'||field===fields[0]))normalized[previous][field]=[...raw[previous][field]];
          if(normalized[previous][field])normalized[i][field]=normalized[previous][field];else delete normalized[i][field];
        }
      }else group.push(i);
    }
  }
}
export function packMacroComponents(macros){
  const pools=Object.fromEntries(kinds.map(k=>[k,[]]));
  const sources=Object.fromEntries(kinds.map(k=>[k,[]]));
  const descriptors=macros.map((macro,i)=>{
    const {pitches,relative,duties,volumes,noiseFreq,noise,noiseOn,dutyRelative,volumeRelative,noiseRelative,pan,panRelative,phase,phaseRelative,fine,fineRelative,...metadata}=macro;
    const components={};
    for(const kind of kinds){
      const fields=COMPONENT_FIELDS[kind];
      if(kind==='noise'&&!main(macro,kind)){components.noise=null;continue;}
      if(optional.has(kind)&&!main(macro,kind))continue;
      let at=sources[kind].findIndex(m=>same(m,macro,kind));
      if(at<0){
        at=pools[kind].length;sources[kind].push(macro);
        const values=[...(main(macro,kind)??Array(Math.max(256,macroEnd(macro)||0)).fill(255))];
        pools[kind].push(kind==='pitch'?{pitches:[...pitches],relative:[...relative]}:macro[fields[1]]||(kind==='noise'&&noise)?{values,...(macro[fields[1]]?{relative:[...macro[fields[1]]]}:{}),...(kind==='noise'&&noise?{on:[...noiseOn]}:{})}:values);
      }
      components[kind]=at;
    }
    return {...metadata,components};
  });
  for(const kind of late)if(!pools[kind].length)delete pools[kind];
  return {macroComponents:pools,macros:descriptors};
}
export function expandMacroComponents(raw){
  if(raw?.schema!==2)return raw;
  const pools=raw.macroComponents;
  if(!pools||!Array.isArray(raw.macros)||!raw.macros.length||raw.macros.length>MOST||!kinds.every(k=>(pools[k]===undefined&&late.includes(k))||Array.isArray(pools[k])&&pools[k].length<=MOST))throw new Error('Invalid shared macro component pools.');
  const macros=raw.macros.map(m=>{
    if(!m||!m.components)throw new Error('Invalid macro descriptor.');
    const {components,...metadata}=m;
    const result={...metadata};
    for(const kind of kinds){
      const ref=components[kind],fields=COMPONENT_FIELDS[kind];
      if(kind==='noise'&&ref===null){delete result.noiseFreq;continue;}
      if(ref===undefined&&late.includes(kind))continue;
      if(!Number.isInteger(ref)||ref<0||!pools[kind]||ref>=pools[kind].length)throw new Error('Invalid '+kind+' component reference.');
      const data=pools[kind][ref];
      if(kind==='pitch'){result.pitches=data?.pitches;result.relative=data?.relative;}
      else if(data&&!Array.isArray(data)){
        result[kind==='noise'&&data.on?'noise':fields[0]]=data.values;
        if(data.relative)result[fields[1]]=data.relative;
        if(data.on)result.noiseOn=data.on;
      }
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
