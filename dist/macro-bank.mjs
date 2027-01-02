import {ensureMacroBudget} from './macro-budget.mjs';
import {hasSharedComponents,packMacroComponents,expandMacroComponents} from './macro-components.mjs';
// Bank edits preserve the identity of every referenced macro.
import {MAX_MACROS,NOISE_TOP,blankPattern,projectFromJSON} from './engine.mjs';
import {orderHue,orderColorHex} from './song-order-controls.mjs';
const clone=value=>structuredClone(value);
export const macroBankHue=(macro,index)=>macro.bankHue??orderHue(index);
export const macroBankColor=(macro,index)=>macro.bankColor??orderColorHex(index,macroBankHue(macro,index));
const withHue=(macro,index)=>({...macro,bankHue:macroBankHue(macro,index)});
const index=(n,length)=>Number.isInteger(n)&&n>=0&&n<length;
export function macroUsage(project,id) {
  let triggers=0,releases=0,keys=0;
  for(const p of project.patterns)for(const row of p.rows)for(const cell of row)if(cell?.macro===id)triggers++;
  for(const m of project.macros)if(m.releaseMacro===id)releases++;
  for(const k of project.macroKeys??[])if(k===id)keys++;
  return {triggers,releases,keys};
}
export function bankOrder(length,from,target,kind='swap') {
  if(!index(from,length)||!Number.isInteger(target)||target<0||target>(kind==='insert'?length:length-1))throw new Error('Invalid macro destination.');
  const order=Array.from({length},(_,i)=>i);
  if(kind==='swap'){[order[from],order[target]]=[order[target],order[from]];}
  else if(kind==='insert'){order.splice(from,1);order.splice(target>from?target-1:target,0,from);}
  else throw new Error('Invalid macro move.');
  return order;
}
export function remapBank(project,order,replacements=new Map()) {
  const old=project.macros, before=old.length;
  if(!order.length||order.length>before||new Set(order).size!==order.length||!order.every(i=>index(i,before)))throw new Error('Invalid macro order.');
  const mapping=new Map(order.map((id,i)=>[id,i]));
  const translate=id=>id==null?null:mapping.get(id)??(replacements.has(id)?mapping.get(replacements.get(id))??null:null);
  project.macros=order.map((id,i)=>{
    const m=old[id],r=translate(m.releaseMacro);
    return {...withHue(m,id),releaseMacro:r===i?null:r};
  });
  for(const p of project.patterns)for(const row of p.rows)for(let v=0;v<row.length;v++){
    const cell=row[v];if(cell?.macro!=null)row[v]={...cell,macro:translate(cell.macro)};
  }
  if(project.macroKeys)project.macroKeys=project.macroKeys.map(k=>k!=null&&k>=before?k:translate(k));
  return mapping;
}
export function deleteMacro(project,id,replacement=null) {
  if(project.macros.length<=1||!index(id,project.macros.length))throw new Error('Keep at least one macro.');
  if(replacement!==null&&(!index(replacement,project.macros.length)||replacement===id))throw new Error('Invalid replacement macro.');
  return remapBank(project,Array.from({length:project.macros.length},(_,i)=>i).filter(i=>i!==id),new Map([[id,replacement]]));
}
export function bankPayload(project) {
  const macros=clone(project.macros.map(withHue)),macroKeys=clone(project.macroKeys??Array(10).fill(null));
  return hasSharedComponents(macros)?{schema:2,kind:'macro-bank',noiseTop:NOISE_TOP,...packMacroComponents(macros),macroKeys}:{schema:1,kind:'macro-bank',noiseTop:NOISE_TOP,macros,macroKeys};
}
export function singlePayload(project,id) {
  if(!index(id,project.macros.length))throw new Error('Invalid macro.');
  const macro=clone(withHue(project.macros[id],id)),release=macro.releaseMacro;
  return {schema:1,kind:'macro',noiseTop:NOISE_TOP,macro,release:index(release,project.macros.length)?clone(project.macros[release]):null};
}
function validatedMacros(macros,noiseTop,keys=Array(10).fill(null)) {
  if(!Array.isArray(macros)||!macros.length||macros.length>MAX_MACROS)throw new Error('Choose a macro bank with 1–'+MAX_MACROS+' macros.');
  return projectFromJSON({schema:1,...(noiseTop===undefined?{}:{noiseTop}),name:'Macro bank',macros:macros.map(m=>({...m,releaseMacro:m?.releaseMacro??null})),macroKeys:keys,patterns:[blankPattern('Validation',1)]});
}
export function parseBankPayload(raw) {
  raw=expandMacroComponents(raw);
  if(!raw||raw.schema!==1||raw.kind!=='macro-bank')throw new Error('Choose an exported macro bank JSON.');
  const p=validatedMacros(raw.macros,raw.noiseTop,raw.macroKeys??Array(10).fill(null));
  return {schema:1,kind:'macro-bank',noiseTop:NOISE_TOP,macros:p.macros,macroKeys:p.macroKeys};
}
const identity=m=>JSON.stringify([m.name,m.loopstart,m.loopend,m.releaseloop,m.releaseend,m.keeps,m.rate??1,m.pitches,m.duties,m.volumes??Array(256).fill(255),m.relative,m.noiseFreq??(m.noise?[m.noise,m.noiseOn]:Array(256).fill(0)),Boolean(m.resetPhase),m.dutyRelative,m.volumeRelative,m.noiseRelative,m.pan,m.panRelative,m.phase,m.phaseRelative,m.fine,m.fineRelative]);
export function pasteMacro(project,id,raw) {
  if(!index(id,project.macros.length)||!raw||raw.schema!==1||raw.kind!=='macro'||!raw.macro)throw new Error('Choose a copied macro.');
  const m=validatedMacros([{...raw.macro,releaseMacro:null}],raw.noiseTop).macros[0];
  const match=raw.release?project.macros.findIndex((entry,i)=>i!==id&&identity(entry)===identity(raw.release)):-1;
  ensureMacroBudget(project.macros.map((entry,i)=>i===id?m:entry));
  project.macros[id]={...m,releaseMacro:match>=0?match:null};
  return {releaseMissing:!!raw.release&&match<0};
}
export function appendBank(project,raw) {
  const b=parseBankPayload(raw),offset=project.macros.length;
  if(offset+b.macros.length>MAX_MACROS)throw new Error('The combined bank exceeds '+MAX_MACROS+' macros.');
  ensureMacroBudget([...project.macros,...b.macros]);
  project.macros.push(...b.macros.map((m,i)=>({...withHue(m,i),releaseMacro:m.releaseMacro==null?null:m.releaseMacro+offset})));
  return offset;
}
export function replaceBank(project,raw) {
  const b=parseBankPayload(raw),count=b.macros.length;
  for(const p of project.patterns)for(const row of p.rows)for(const cell of row)
    if(cell?.macro!=null&&cell.macro>=count)throw new Error('The replacement bank is too short for this song’s macro references. Append instead.');
  project.macros=b.macros.map(withHue);
  project.macroKeys=b.macroKeys;
  return 0;
}
