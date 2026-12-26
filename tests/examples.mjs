import assert from 'node:assert/strict';
import {advance, auditionPress, auditionRelease, auditionSample, cHeader, newAudition, newClock, parsePitch, projectFromJSON} from '../dist/engine.mjs';
import {examples, initialProject} from '../dist/examples.mjs';

// The first-open song is Claude's composition, never a replacement for a draft.
const incoming = initialProject();
assert.equal(incoming.name, 'The Long Way Home');
assert.equal(incoming.artist, 'Claude');
const saved = examples.find(x => x.id === 'plainland').create();
saved.name = 'My edited draft';
assert.deepEqual(initialProject(JSON.stringify(saved)), {...saved, noiseTop: 32000});
incoming.name = 'Edited';
assert.equal(initialProject().name, 'The Long Way Home');
const ids = new Set();
for (const example of examples) {
  assert(!ids.has(example.id));
  ids.add(example.id);
  const project = example.create();
  assert.equal(project.name, example.title);
  assert.deepEqual(projectFromJSON(JSON.parse(JSON.stringify(project))), {...project, noiseTop: 32000});
  assert(project.patterns.length >= 2);
  assert.notDeepEqual(project.patterns[0].rows, project.patterns[1].rows);
  assert.match(cHeader(project), new RegExp('#define TRACKER_FRAMES_PER_ROW ' + project.framesPerRow));
  for (const pattern of project.patterns) {
    const clock = newClock();
    assert.deepEqual(clock.voices, [null,null,null,null]);
    const heard = new Set();
    const frames = pattern.rows.length * project.framesPerRow * 2;
    for (let i=0;i<frames;i++) {
      const frame = advance(clock, pattern, project.macros, project.framesPerRow);
      frame.voices.forEach((sample, voice) => {
        if (!sample) return;
        assert(sample.pitch >= -128 && sample.pitch <= 382);
        assert(sample.duty >= 0 && sample.duty <= 255);
        if (sample.duty > 0 && sample.duty < 255) heard.add(voice);
      });
    }
    // These two leave voices resting for whole patterns on purpose.
    if(!['plainland','the-long-way-home'].includes(example.id)) assert.equal(heard.size,4,example.title + ' / ' + pattern.name);
    else assert(heard.size >= 1,example.title + ' / ' + pattern.name);
  }
  // Each catalog selection is a fresh project, so editing a sample cannot alter the preset.
  project.macros[0].pitches[0] = 255;
  const fresh = example.create();
  assert.notEqual(fresh.macros[0].pitches[0],255);
  console.log('PASS:',example.title,project.patterns.length,'patterns,',project.macros.length,'macros');
}

const rain = examples.find(entry=>entry.id==='rainfall-lab').create();
const rainClock = newClock();
const rainFrames=Array.from({length:257},()=>advance(rainClock,rain.patterns[0],rain.macros,rain.framesPerRow));
assert.equal(rainFrames[127].voices[0].duty,255);
assert.equal(rainFrames[255].voices[0].duty,0);
assert.equal(rainFrames[256].voices[0].step,32);
assert.deepEqual(rainFrames.slice(0,5).map(f=>f.voices[3].pitch),[253,254,255,256,257]);
assert.equal(rainFrames[4].voices[2].pitch,parsePitch('A3'));
assert.equal(rainFrames[96].voices[1].trigger,false);
assert.equal(rainFrames[96].voices[1].base,parsePitch('G4'));

const lab=examples.find(entry=>entry.id==='loop-legato-lab').create();
const clock=newClock();
const frames=Array.from({length:28*6+1},()=>advance(clock,lab.patterns[0],lab.macros,6));
assert.equal(frames[8*6].voices[0].trigger,false);
assert.equal(frames[16*6].voices[0].trigger,true);
assert.equal(frames[16*6].voices[0].step,0);
assert.equal(frames.at(-1).row,8);
assert.equal(frames.at(-1).voices[0].trigger,false);
const finite=newClock();
const tail=Array.from({length:32*6+1},()=>advance(finite,lab.patterns[1],lab.macros,6)).at(-1);
assert.equal(tail.row,null);
assert(tail.voices[0].duty>0);
assert(tail.voices.slice(1).every(v=>v.duty===0));

const audition=newAudition();
assert(auditionPress(audition,'KeyZ',0,parsePitch('C3'),0,lab.macros));
auditionSample(audition,0,lab.macros);
auditionRelease(audition,'KeyZ',lab.macros);
const release=lab.macros[lab.macros[0].releaseMacro];
for(let step=0;step<release.loopend;step++) assert.equal(auditionSample(audition,0,lab.macros).step,step);
assert.equal(auditionSample(audition,0,lab.macros),null);
console.log('PASS: demo extended pitch, duty sweep, ABS/REL, nonzero loop starts, pitch-only events and finite tail, one-shot release');
