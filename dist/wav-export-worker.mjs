import {renderWave} from './wav-export.mjs';
self.onmessage=event=>{
  try{
    const result=renderWave(event.data.project,{format:event.data.format,progress:info=>self.postMessage({type:'progress',...info})});
    self.postMessage({type:'done',...result});
  }catch(error){self.postMessage({type:'error',message:error?.message??String(error)});}
};
