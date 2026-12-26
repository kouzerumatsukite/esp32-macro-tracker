// Rainfall supports classic duty brightness and independent color mappings.
export const VOICE_COLORS = ['#b8f497','#c9afff','#78d9ef','#ffc681','#ff8e9b','#7be5be','#e3db78','#c59cf0','#8bb8ff','#ffaeca','#b3d66c','#ffae78','#9be4ff','#e0ae64','#d0a7bf','#9fc2a8'];
const byte = n => Math.max(0,Math.min(255,Number.isFinite(n)?n:0));
// Volume register drives the title tint, never duty or rainfall color mode.
export function voiceTitleGlow(sample, active, muted) {
  if (!active || muted || !sample?.duty || (sample.duty === 255 && !sample.noiseFreq)) return 0;
  // 32 intensity levels cap paint churn while keeping text readable at full volume.
  return Math.round(byte(sample.volume ?? 255) / 255 * 32) * 1.375;
}
const hex = values => '#' + values.map(v=>Math.round(v).toString(16).padStart(2,'0')).join('');
// A golden-angle stride spreads adjacent macro IDs across the hue circle.
// Precompute once; thousands of high-rate note glyphs reuse these strings.
const MACRO_COLORS=Object.freeze(Array.from({length:1024},(_,id)=>{
  const h=((id*137.507764+24)%360)/60;
  const c=.65-.07*Math.floor(id/256),x=c*(1-Math.abs(h%2-1)),m=.25;
  const rgb=[[c,x,0],[x,c,0],[0,c,x],[0,x,c],[x,0,c],[c,0,x]][Math.floor(h)];
  return hex(rgb.map(v=>(v+m)*255));
}));
export function rainfallColor(voice,duty,mode='voice',macro=null) {
  if(mode==='macro')return Number.isInteger(macro)&&macro>=0&&macro<MACRO_COLORS.length?MACRO_COLORS[macro]:VOICE_COLORS[voice]??VOICE_COLORS[0];
  if (mode==='default') return VOICE_COLORS[voice]??VOICE_COLORS[0];
  const d=byte(duty)/255;
  if (mode==='duty') {
    // 0–300 degrees gives distinctive, non-wrapping colors across the range.
    const hue=d*300, h=hue/60;
    const c=.64, x=c*(1-Math.abs(h%2-1)), m=.22;
    const rgb=[[c,x,0],[x,c,0],[0,c,x],[0,x,c],[x,0,c],[c,0,x]][Math.min(5,Math.floor(h))];
    return hex(rgb.map(v=>(v+m)*255));
  }
  const strength=1-Math.abs(2*d-1);
  const color=VOICE_COLORS[voice]??VOICE_COLORS[0];
  return hex([1,3,5].map(i=>255+(parseInt(color.slice(i,i+2),16)-255)*strength));
}
export function rainfallOpacity(volume,duty,mode='voice') {
  if (mode==='default') return byte(volume??255)>0 ? .35+.65*byte(duty)/255 : 0;
  return byte(volume??255)/255;
}
// Shared classic top-to-bottom shading; every mode uses the same depth.
export const RAINFALL_SHADE = [1,140/255];
export function rainfallShade(color) {
  return RAINFALL_SHADE.map(alpha=>color+Math.round(alpha*255).toString(16).padStart(2,'0'));
}
// A solo is a temporary listening mask. Manual M changes while soloing
// toggle just one bit in that mask; turning S off restores the original mix.
export function isMuted(mutes,solo,voice) {
  if(!solo)return Boolean(mutes[voice]);
  return (voice!==solo.voice)!==Boolean(solo.toggles&(1<<voice));
}
export function muteVoice(mutes,solo,voice) {
  if(solo)return {mutes,solo:{...solo,toggles:solo.toggles^(1<<voice)}};
  const result=[...mutes];result[voice]=!result[voice];
  return {mutes:result,solo:null};
}
export function soloVoice(solo,voice) {
  return solo?.voice===voice ? null : {voice,toggles:0};
}
export function resizeSolo(solo,count) {
  return solo&&solo.voice<count?{...solo,toggles:solo.toggles&((1<<count)-1)}:null;
}
// A double click is never also a single click. Keyboard activation is immediate.
export function scopeGestures(single,double,{delay=350,schedule=setTimeout,cancel=clearTimeout}={}) {
  const pending=new Map();
  const clear=voice=>{if(pending.has(voice))cancel(pending.get(voice));pending.delete(voice);};
  return {
    click(voice,detail=1) {
      clear(voice);
      if(detail===0){single(voice);return;}
      if(detail===1) pending.set(voice,schedule(()=>{pending.delete(voice);single(voice);},delay));
    },
    double(voice){clear(voice);double(voice);},
    cancel:clear,
    clear(){for(const voice of pending.keys())clear(voice);}
  };
}
