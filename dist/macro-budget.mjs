// The expert per-macro and bank limits are independent. Bound aggregate memory
// too: a full 1024 x 16384 bank with all register columns cannot safely be
// expanded and copied in a browser. Count materialized scalar entries, not bytes.
export const MAX_MACRO_VALUES=8_000_000;
export const MAX_MACRO_STEPS=16384;
export const MAX_MACRO_BANK=1024;
export function macroValues(macros,{unique=false}={}){
  const seen=new Set();let n=0;
  for(const macro of macros??[])for(const value of Object.values(macro??{}))if(Array.isArray(value)&&(!unique||!seen.has(value))){
    n+=value.length;seen.add(value);
  }
  return n;
}
export function ensureMacroBudget(macros,extra=0){
  if(macroValues(macros)+extra>MAX_MACRO_VALUES)throw new Error('Expert macro bank exceeds the safe aggregate memory limit (8 million register values). Split the project or shorten macros.');
}
export function manualMacroLimits(project,expert){
  return {bank:expert?MAX_MACRO_BANK:Math.max(256,project.macros.length),steps:macro=>expert?MAX_MACRO_STEPS:Math.max(256,macro.releaseend??macro.loopend)};
}
export function growthValues(macros,macro,steps){
  // Shared arrays grow once in RAM but normalization/export may expand them per user.
  const arrays=new Set(Object.values(macro).filter(Array.isArray));let more=0;
  for(const m of macros)for(const list of Object.values(m))if(arrays.has(list))more+=Math.max(0,steps-list.length);
  return more;
}
