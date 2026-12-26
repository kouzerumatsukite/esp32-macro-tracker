// Browser builder: no remote compiler or upload. LittleFS code runs in a worker.
export const LIBRARY_START=0x291000, LIBRARY_END=0x400000, LIBRARY_SIZE=LIBRARY_END-LIBRARY_START, SONG_LIMIT=0x18000, SONG_COUNT_LIMIT=256;
export async function openLibraryBuilder(bytes){
 const {instance}=await WebAssembly.instantiate(bytes,{});
 const w=instance.exports,m=w.memory;
 if(w.library_size()!==LIBRARY_SIZE)throw new Error('LittleFS generator geometry mismatch.');
 const checked=(code,where)=>{if(code<0)throw new Error(where+(code===-28?': library is full.':': LittleFS error '+code));};
 checked(w.library_init(),'Initialize image');
 let count=0;
 return {append(song){
   if(!(song instanceof Uint8Array)||song.length>SONG_LIMIT||count>=SONG_COUNT_LIMIT)throw new Error('Song exceeds ESP32 playback capacity.');
   new Uint8Array(m.buffer,w.library_input(),song.length).set(song);
   checked(w.library_append(song.length),'Append song '+(count+1));count++;
 },used(){const size=w.library_used();checked(size,"Measure image");return size;},finish(){checked(w.library_finish(),'Finalize image');return new Uint8Array(m.buffer,w.library_image(),LIBRARY_SIZE).slice();}};
}
