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
export class RainPitchMotion {
  constructor(element) { this.element=element;this.from=null;this.to=null;this.animation=null; }
  sample() {
    if(!this.animation||this.animation.playState==='finished')return this.to;
    const progress=this.animation.effect.getComputedTiming().progress;
    return interpolateProjection(this.from,this.to,progress??0);
  }
  active() {return !!this.animation && (this.animation.pending||this.animation.playState==='running');}
  update(range,width,reduced=false) {
    const to=pitchProjection(range,width),old=this.to;
    if(old&&old.slope===to.slope&&old.offset===to.offset&&old.width===width&&!reduced)return;
    const from=this.sample();
    this.animation?.cancel();this.animation=null;this.to=to;this.from=to;
    if(reduced||!from||from.width!==width||!this.element.animate)return;
    const {scale,translate}=pitchTransform(from,to);
    if(Math.abs(scale-1)<1e-7&&Math.abs(translate)<1e-5)return;
    this.from=from;
    // Reproject retained tiles to the target, then FLIP from the actual
    // in-flight projection. Transform-only Web Animations run on the CSS
    // compositor; rapid target changes do not restart from stale endpoints.
    this.animation=this.element.animate([
      {transform:'translateX('+translate+'px) scaleX('+scale+')'},
      {transform:'translateX(0px) scaleX(1)'}
    ],{duration:RAIN_PITCH_DURATION,easing:'cubic-bezier(.2,.7,.25,1)',fill:'backwards'});
  }
  dispose(){this.animation?.cancel();}
}
