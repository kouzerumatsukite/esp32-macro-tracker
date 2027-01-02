// A song as it is played, for plugins that export it: the same ticks as the engine, one time through.
import assert from 'node:assert/strict';
import {examples} from '../dist/examples.mjs';
import {projectFromJSON, newClock, advanceSong, voiceCount, engineHz, songPatternEnd} from '../dist/engine.mjs';
import {songPerformance} from '../dist/performance.mjs';
const copy = project => projectFromJSON(JSON.parse(JSON.stringify(project)));
for (const {id, create} of examples.filter(e => ['plainland', 'signal-garden', 'fox-trot', 'loop-legato-lab'].includes(e.id))) {
  const project = copy(create()), before = JSON.stringify(project), song = songPerformance(project), ticks = song.voices[0].level.length; assert.equal(JSON.stringify(project), before, id + ' changed');
  assert.equal(song.hz, engineHz(project)); assert.equal(song.voices.length, voiceCount(project)); assert.equal(song.rows.length, project.songOrder.reduce((n, p) => n + songPatternEnd(project.patterns[p]), 0));
  assert.equal(song.rows.reduce((n, r) => n + r.ticks, 0), ticks); song.rows.forEach((r, i) => assert.equal(r.tick, i ? song.rows[i - 1].tick + song.rows[i - 1].ticks : 0));
  const clock = newClock(voiceCount(project)); let starts = 0;
  for (let t = 0; t < ticks; t++) advanceSong(clock, project).voices.forEach((s, v) => {
    const own = song.voices[v]; if (!s) return assert.equal(own.level[t] + own.start[t], 0);
    assert.deepEqual([own.pitch[t], own.duty[t], own.level[t], own.volume[t], own.noise[t], own.macro[t]], [Math.fround((s.pitch + (s.fine ?? 0) / 256) / 4), s.duty, s.macroVolume, s.inlineVolume, s.noiseFreq ?? 0, s.macro]); assert.equal(own.start[t] === 1, Boolean(s.trigger)); starts += own.start[t] > 0;
  });
  assert(starts > 4); assert.equal(song.loop, project.songLoop === false ? null : project.songLoopStart ?? 0);
}
const signal = copy(examples.find(e => e.id === 'signal-garden').create()); assert(songPerformance(signal).steady); signal.mixer = [{name: 'Lead', volume: 50, pan: 20}]; signal.songLoop = false;
const mixed = songPerformance(signal); assert.deepEqual([mixed.voices[0].name, mixed.voices[0].gain, mixed.voices[0].panned, mixed.voices[1].name, mixed.voices[1].gain, mixed.loop], ['Lead', .5, true, 'Voice 2', 1, null]);
console.log('PASS: songs as they are played, for plugins that export them');
