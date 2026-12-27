import {synthHeader} from './esp32synth-export.mjs';
self.onmessage=event=>{
  try{self.postMessage({type:'done',...synthHeader(event.data.project)});}
  catch(error){self.postMessage({type:'error',message:error?.message??String(error)});}
};
