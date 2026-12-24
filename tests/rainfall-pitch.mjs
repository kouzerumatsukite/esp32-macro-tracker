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
const strip={style:{},animate(frames,options){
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

// The reference is invariant across fit changes; the inline transform freezes
// the last displayed projection even before the new animation is ready.
const track={style:{},animate:strip.animate};
const camera=new RainPitchMotion(track);
camera.update([20,130],200);
const reference=camera.reference,first=animations.length;
camera.update([40,82],200);
const a=animations[first];
assert.equal(camera.reference,reference);
assert.equal(a.options.fill,'both');
assert.equal(track.style.transform,a.frames[0].transform);
assert.notEqual(a.frames[1].transform,'translateX(0px) scaleX(1)');
a.progress=.37;
const during=camera.sample();
camera.update([-128,382],200);
const b=animations[first+1];
assert.equal(camera.reference,reference);
assert.equal(track.style.transform,b.frames[0].transform);
near(camera.sample().slope,during.slope);near(camera.sample().offset,during.offset);
b.progress=null;near(camera.sample().offset,during.offset);
b.progress=1;b.playState='finished';b.onfinish();
assert.equal(camera.animation,null);assert.equal(track.style.transform,b.frames[1].transform);
camera.update([100,200],200,true);assert.equal(camera.reference,reference);assert.equal(camera.animation,null);
camera.update([100,200],150);assert.notEqual(camera.reference,reference);
assert.equal(track.style.transform,'translateX(0px) scaleX(1)');
console.log('stable reference, pending animation continuity, interrupted camera and exact finish');

// User setting and OS reduced motion are independent; full range guarantees
// one invariant projection for every lane until the physical viewport changes.
const {RAIN_PITCH_VIEWS,fixedPitchView,fixedPitchScales,pitchMotionEnabled}=await import('../dist/rainfall-pitch.mjs');
assert.deepEqual(RAIN_PITCH_VIEWS,['smooth','smooth-fast','snap','byte','full']);
assert.equal(pitchMotionEnabled('smooth'),true);assert.equal(pitchMotionEnabled('smooth',true),false);
assert.equal(pitchMotionEnabled('smooth-fast'),true);
assert.equal(pitchMotionEnabled('smooth-fast',true),false);
assert.equal(pitchMotionEnabled('byte'),false);
assert.equal(fixedPitchView('byte'),true);assert.equal(fixedPitchView('full'),true);
assert.equal(fixedPitchView('smooth-fast'),false);
assert.deepEqual(fixedPitchScales('byte',true),[[0,255]]);
assert.equal(fixedPitchScales('byte',false),null);
assert.equal(pitchMotionEnabled('snap'),false);assert.equal(pitchMotionEnabled('full'),false);
assert.deepEqual(fixedPitchScales('full',true),[[-128,382]]);
assert.equal(fixedPitchScales('full',false),null);
assert.equal(fixedPitchScales('snap',true),null);
const snap=new RainPitchMotion({style:{},animate:strip.animate});
snap.update([30,90],100);snap.update([40,80],100);
assert(snap.active());const anim=snap.animation;
snap.update([40,80],100,true);
assert(!snap.active());assert.equal(anim.playState,'idle');
near(snap.sample().slope,pitchProjection([40,80],100).slope);
const beforeSnap=animations.length;
for(let i=0;i<100;i++)snap.update([30+i%3,90],100,true);
assert.equal(animations.length,beforeSnap);
snap.update(fixedPitchScales('full',true)[0],100,true);
const base=snap.sample();
for(let i=0;i<100;i++)snap.update(fixedPitchScales('full',true)[0],100,true);
assert.equal(snap.sample(),base);assert.equal(animations.length,beforeSnap);
console.log('pitch view: snap cancels in-flight motion, full locks domain, no animations for either');
