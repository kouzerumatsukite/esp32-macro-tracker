import {MIN_EFFECTIVE_PITCH,MAX_EFFECTIVE_PITCH,MAX_VOICES} from './engine.mjs';

export const RAIN_PITCH_VIEWS = ['smooth-fast','smooth','snap','piano','full'];
export const DEFAULT_RAIN_PITCH_VIEW=RAIN_PITCH_VIEWS[0];
const FULL_RANGE=Object.freeze([MIN_EFFECTIVE_PITCH,MAX_EFFECTIVE_PITCH]);
// A0 to C8: MIDI 21 through 108, in four quarter-semitone units per key.
export const PIANO_PITCH_RANGE=Object.freeze([-12,336]);
const fixedLanes=range=>Object.freeze(Array.from({length:MAX_VOICES+1},(_,n)=>Object.freeze(Array(n).fill(range))));
const FULL_LANES=fixedLanes(FULL_RANGE),PIANO_LANES=fixedLanes(PIANO_PITCH_RANGE);
export const fixedPitchView=mode=>mode==='full'||mode==='piano';
// Each separate lane receives the same invariant domain. Cache by lane count
// so fixed modes neither refit the camera nor allocate scale arrays per frame.
export const fixedPitchScales=(mode,unified,voices=1)=>{
  const lanes=unified?1:Math.max(1,Math.min(MAX_VOICES,voices|0));
  return mode==='full'?FULL_LANES[lanes]:mode==='piano'?PIANO_LANES[lanes]:null;
};
export const pitchMotionEnabled=(mode,reduced=false)=>(mode==='smooth'||mode==='smooth-fast')&&!reduced;
// Pitch is an affine coordinate. Animate only the horizontal foreground
// strips: the row/grid canvas and the time-axis translation never scale.
export const RAIN_PITCH_DURATION = 220;
export function pitchProjection(range, width) {
  const [low,high] = range, span=Math.max(1,high-low);
  const inset=Math.min(9,width/4);
  const slope=Math.max(1,width-2*inset)/span;
  return {slope,offset:inset-low*slope,inset,width};
}
export function projectionRange(p) {
  return [(p.inset-p.offset)/p.slope,(p.width-p.inset-p.offset)/p.slope];
}
export function interpolateProjection(from,to,t) {
  t=Math.max(0,Math.min(1,t));
  return {...to,slope:from.slope+(to.slope-from.slope)*t,offset:from.offset+(to.offset-from.offset)*t};
}
export function pitchTransform(from,to) {
  const scale=from.slope/to.slope;
  return {scale,translate:from.offset-scale*to.offset};
}
// Map a stable lane coordinate system to any visible camera projection.
// These strings compose in the same order for both keyframes, avoiding
// matrix decomposition surprises at retarget time.
export function pitchCameraTransform(projection,reference) {
  const {scale,translate}=pitchTransform(projection,reference);
  return 'translateX('+translate+'px) scaleX('+scale+')';
}
export class RainPitchMotion {
  constructor(element) { this.element=element;this.reference=null;this.from=null;this.to=null;this.animation=null; }
  sample() {
    if(!this.animation||this.animation.playState==='finished')return this.to;
    const progress=this.animation.effect.getComputedTiming().progress;
    return interpolateProjection(this.from,this.to,progress??0);
  }
  active() {return !!this.animation && (this.animation.pending||this.animation.playState==='running');}
  write(projection) {
    const transform=pitchCameraTransform(projection,this.reference);
    // Avoid duplicate style writes, including false differences introduced
    // by CSSOM's numeric string normalization.
    if(this.inlineTransform!==transform){this.element.style.transform=transform;this.inlineTransform=transform;}
  }
  cancel() {
    const animation=this.animation;
    this.animation=null;
    if(animation){animation.onfinish=null;animation.cancel();}
  }
  update(range,width,reduced=false) {
    const target=pitchProjection(range,width),old=this.to;
    if(old&&old.slope===target.slope&&old.offset===target.offset&&old.width===width&&(!reduced||!this.animation))return;
    const current=this.sample();
    // Rebase only for real layout size changes (not a pitch fit change).
    // Every retained or newly painted tile maps to this one coordinate space.
    if(!this.reference||this.reference.width!==width){
      this.cancel();this.reference=target;this.from=target;this.to=target;this.write(target);return;
    }
    // Freeze the actual in-flight camera before canceling the old animation.
    // While the replacement is pending the inline transform is still this
    // exact projection, never the new range or an identity transform.
    const from=current??target;
    this.write(from);this.cancel();this.from=from;this.to=target;
    const {scale,translate}=pitchTransform(from,target);
    if(reduced||!this.element.animate||(Math.abs(scale-1)<1e-7&&Math.abs(translate)<1e-5)){
      this.from=target;this.write(target);return;
    }
    const animation=this.element.animate([
      {transform:pitchCameraTransform(from,this.reference)},
      {transform:pitchCameraTransform(target,this.reference)}
    ],{duration:RAIN_PITCH_DURATION,easing:'cubic-bezier(.2,.7,.25,1)',fill:'both'});
    this.animation=animation;
    animation.onfinish=()=>{
      if(this.animation!==animation)return;
      // Preserve the exact final camera when releasing the finished effect.
      this.write(target);this.cancel();this.from=target;
    };
  }
  dispose(){this.cancel();}
}

// Every glyph is measured in pitch units, never fixed CSS pixels.
// A semitone is four fine steps: 90% for the body, 100% for attacks.
// The same affine projection moves both edges, so cached tiles can be
// scaled directly without ever changing the note's musical width.
export function rainGlyphExtent(projection,trigger=false,comparison=false) {
  return projection.slope*(trigger&&!comparison?2:1.8);
}
export function rainGlyphCenter(projection,pitch){return projection.offset+projection.slope*pitch;}
