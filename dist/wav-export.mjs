// Off-line stereo export uses the same engine, phases, noise and mixer as
// buffered playback. Only the destination changes, from Web Audio to RIFF.
import {advanceSong,engineHz,newClock,projectFromJSON,transportTimeline,voiceCount} from './engine.mjs';
import {PwmRenderer,sampleBoundary} from './audio-buffer.mjs';
import {panGains} from './macro-columns.mjs';
import {mixGain,panned} from './mixer.mjs';
export const WAV_RATE=48000;
export const WAV_MAX_BYTES=256*1024*1024;
const CHUNK_FRAMES=65536;
const fourCC=(view,at,text)=>{for(let n=0;n<4;n++)view.setUint8(at+n,text.charCodeAt(n));};

export function waveHeader(frames,format='pcm16',rate=WAV_RATE){
  const float=format==='float32';
  if(!float&&format!=='pcm16')throw new Error('Unknown WAV format.');
  const sampleBytes=float?4:2,align=2*sampleBytes,dataBytes=frames*align;
  // IEEE float WAVE includes a fact chunk with the sample-frame count.
  const dataAt=float?48:36,headerBytes=dataAt+8;
  if(!Number.isSafeInteger(frames)||frames<0||dataBytes+headerBytes-8>0xffffffff)throw new Error('Song exceeds RIFF capacity.');
  const out=new Uint8Array(headerBytes),v=new DataView(out.buffer);
  fourCC(v,0,'RIFF');v.setUint32(4,dataBytes+headerBytes-8,true);fourCC(v,8,'WAVE');
  fourCC(v,12,'fmt ');v.setUint32(16,16,true);v.setUint16(20,float?3:1,true);
  v.setUint16(22,2,true);v.setUint32(24,rate,true);v.setUint32(28,rate*align,true);
  v.setUint16(32,align,true);v.setUint16(34,sampleBytes*8,true);
  if(float){fourCC(v,36,'fact');v.setUint32(40,4,true);v.setUint32(44,frames,true);}
  fourCC(v,dataAt,'data');v.setUint32(dataAt+4,dataBytes,true);
  return out;
}
const pcm16=value=>Math.max(-32768,Math.min(32767,Math.round(value*32768)));

export function renderWave(raw,{format='pcm16',progress=()=>{},maxBytes=WAV_MAX_BYTES}={}){
  const project=projectFromJSON(raw);
  // Export exactly one complete song order, regardless of the current
  // selection, repeat toggle or transient preview mute/solo.
  const song={...project,playMode:'song',songLoop:false};
  const hz=engineHz(song),count=voiceCount(song),ticks=transportTimeline(song).ticks;
  const frames=sampleBoundary(ticks,WAV_RATE,hz),header=waveHeader(frames,format);
  const sampleBytes=format==='float32'?4:2,align=2*sampleBytes;
  if(header.length+frames*align>maxBytes)throw new Error('WAV would exceed the '+Math.floor(maxBytes/1048576)+' MiB browser export limit. Shorten the arrangement before exporting.');
  const pieces=[header],engine=newClock(count),renderer=new PwmRenderer(WAV_RATE,count);
  const tickCapacity=Math.ceil(WAV_RATE/hz)+2;
  const channels=Array.from({length:count},()=>new Float32Array(tickCapacity));
  const left=new Float64Array(tickCapacity),right=new Float64Array(tickCapacity);
  const gains=Array.from({length:count},(_,i)=>Math.min(1,4/count)*mixGain(song,i));
  let done=0,chunk=null,view=null,at=0,lastPercent=-1;
  progress({percent:0,frames,ticks});
  for(let tick=0;tick<ticks;tick++){
    const frame=advanceSong(engine,song);
    if(frame.row===null)throw new Error('Timeline ended earlier than expected.');
    const voices=panned(frame.voices,song);
    const length=sampleBoundary(tick+1,WAV_RATE,hz)-sampleBoundary(tick,WAV_RATE,hz);
    renderer.render(channels,0,length,voices);
    left.fill(0,0,length);right.fill(0,0,length);
    for(let v=0;v<count;v++){
      const [l,r]=panGains(voices[v]?.pan),g=gains[v],data=channels[v],gl=g*l,gr=g*r;
      if(!g)continue;
      for(let i=0;i<length;i++){left[i]+=data[i]*gl;right[i]+=data[i]*gr;}
    }
    for(let i=0;i<length;i++){
      if(chunk===null||at===chunk.byteLength){
        chunk=new Uint8Array(Math.min(CHUNK_FRAMES,frames-done)*align);
        view=new DataView(chunk.buffer);at=0;pieces.push(chunk);
      }
      if(format==='float32'){view.setFloat32(at,left[i],true);view.setFloat32(at+4,right[i],true);}
      else{view.setInt16(at,pcm16(left[i]),true);view.setInt16(at+2,pcm16(right[i]),true);}
      at+=align;done++;
    }
    const percent=Math.floor(done*100/Math.max(1,frames));
    if(percent!==lastPercent){lastPercent=percent;progress({percent,frames,ticks});}
  }
  if(done!==frames)throw new Error('PCM sample count did not match the timeline.');
  return {blob:new Blob(pieces,{type:'audio/wav'}),frames,ticks,rate:WAV_RATE,format};
}
