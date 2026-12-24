import assert from 'node:assert/strict';
import {pitchProjection,projectionRange,pitchTransform,interpolateProjection,RainPitchMotion} from '../dist/rainfall-pitch.mjs';
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,`${a} != ${b}`);
for(const width of [53,109.5,480]){
  const old=pitchProjection([20,130],width),next=pitchProjection([40,82],width);
  const {scale,translate}=pitchTransform(old,next);
  for(const pitch of [20,40,61,82,130]){
    near((next.offset+pitch*next.slope)*scale+translate,old.offset+pitch*old.slope);
    const mid=interpolateProjection(old,next,.4);
    near(mid.offset+pitch*mid.slope,.6*(old.offset+pitch*old.slope)+.4*(next.offset+pitch*next.slope));
  }
  const [lo,hi]=projectionRange(next);near(lo,40);near(hi,82);
}
let animations=[];
const strip={animate(frames,options){
  const a={frames,options,progress:0,playState:'running',cancel(){this.playState='idle'},effect:{getComputedTiming:()=>({progress:a.progress})}};
  animations.push(a);return a;
}};
const motion=new RainPitchMotion(strip);
motion.update([20,130],100);assert.equal(animations.length,0);
motion.update([40,82],100);assert.equal(animations.length,1);assert.equal(motion.active(),true);
motion.update([40,82],100);assert.equal(animations.length,1);
animations[0].progress=.42;
const before=motion.sample();motion.update([0,200],100);assert.equal(animations.length,2);
assert.equal(animations[0].playState,'idle');near(motion.sample().slope,before.slope);near(motion.sample().offset,before.offset);
animations[1].progress=1;animations[1].playState='finished';near(motion.sample().offset,pitchProjection([0,200],100).offset);
motion.update([30,70],100,true);assert.equal(motion.active(),false);assert.equal(animations.length,2);
motion.update([30,80],200);assert.equal(animations.length,2);
console.log('pitch affine transforms, interruption continuity, reduced motion, and resize reset passed');
