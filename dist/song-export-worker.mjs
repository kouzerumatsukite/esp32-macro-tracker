import {songFile} from './song-data.mjs';
self.onmessage=event=>{
  try{const bytes=songFile(event.data.project);self.postMessage({type:'done',bytes},[bytes.buffer]);}
  catch(error){self.postMessage({type:'error',message:error?.message??String(error)});}
};
