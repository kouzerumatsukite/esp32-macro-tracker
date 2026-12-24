// Browser-only project library. Index and payloads are separated so opening
// the dashboard never clones every large song. Existing localStorage saves
// remain readable by the app; IndexedDB is preferred for new snapshots.
const DB='esp32-macro-tracker-project-library', FALLBACK=DB+'-fallback';
const request=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
const done=t=>new Promise((resolve,reject)=>{t.oncomplete=resolve;t.onabort=t.onerror=()=>reject(t.error??new Error('Project storage failed.'));});
export const libraryId=()=>globalThis.crypto?.randomUUID?.()??Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);
export function projectEntry(kind,project,{id=libraryId(),source='Project',exampleId=null,time=new Date().toISOString()}={}){
  return {id,kind,name:project.name,time,source,exampleId,patterns:project.patterns.length,macros:project.macros.length,voices:project.voiceCount??project.patterns[0].rows[0].length,timingHz:project.timingHz??60};
}
export function createProjectLibrary({indexedDB=globalThis.indexedDB,storage}={}){
  let dbPromise;
  const db=()=>dbPromise??=new Promise((resolve,reject)=>{
    if(!indexedDB)return reject(new Error('IndexedDB unavailable.'));
    const r=indexedDB.open(DB,1);
    r.onupgradeneeded=()=>{const d=r.result;d.createObjectStore('index',{keyPath:'id'});d.createObjectStore('payload',{keyPath:'id'});};
    r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(new Error('Project database is blocked.'));
  });
  const fallback=()=>{try{return JSON.parse(storage?.getItem(FALLBACK)??'{}');}catch{return {};}};
  const fallbackPut=(meta,project)=>{
    if(!storage)throw new Error('Browser project storage unavailable.');
    const all=fallback();all[meta.id]={meta,project};
    storage.setItem(FALLBACK,JSON.stringify(all));
  };
  return {
    async put(meta,project) {
      try{
        const d=await db(),t=d.transaction(['index','payload'],'readwrite'),finished=done(t);
        t.objectStore('index').put(meta);
        t.objectStore('payload').put({id:meta.id,project:project??null});
        await finished;
      }catch{fallbackPut(meta,project??null);}
      return meta;
    },
    async list(){
      let records=[];
      try{const d=await db(),t=d.transaction('index','readonly');records=await request(t.objectStore('index').getAll());}catch{}
      // Fallback entries may exist from a prior IndexedDB failure; never hide them.
      const merged=new Map(records.map(m=>[m.id,m]));
      for(const {meta} of Object.values(fallback()))if(meta?.id&&!merged.has(meta.id))merged.set(meta.id,meta);
      return [...merged.values()].sort((a,b)=>Date.parse(b.time)-Date.parse(a.time));
    },
    async get(id){
      try{const d=await db(),t=d.transaction('payload','readonly'),record=await request(t.objectStore('payload').get(id));if(record)return record.project;}catch{}
      return fallback()[id]?.project??null;
    }
  };
}
