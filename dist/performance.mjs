// A song as it is played, for plugins that export it: what each voice does in every tick, one time through the song order. Grooves, row
// lengths, merged cells, song slots and macros are all worked out, so a plugin does not have to know them. See docs/plugins.md.
import {newClock, advanceSong, engineHz, projectGroove, voiceCount, DEFAULT_TEMPO} from './engine.mjs';
import {mixOf, mixGain} from './mixer.mjs';
import {slotGroove} from './song-slots.mjs';
export const MAX_PERFORMANCE_TICKS = 2000000;

export function songPerformance(project) {
  const count = voiceCount(project), once = {...project, songLoop: false}, rows = []; let ticks = 0;
  for (const clock = newClock(count); ; ticks++) {
    const f = advanceSong(clock, once); if (f.row === null) break; if (ticks >= MAX_PERFORMANCE_TICKS) throw new Error('This song is too long to export it with a plugin.');
    if (!f.frameInRow) rows.push({order: f.orderIndex, pattern: f.patternIndex, row: f.row, tick: ticks, ticks: f.rowFrames});
  }
  const voices = Array.from({length: count}, (_, v) => ({name: mixOf(project, v).name || 'Voice ' + (v + 1), gain: mixGain(project, v), panned: mixOf(project, v).pan !== 0,
    pitch: new Float32Array(ticks), base: new Float32Array(ticks), relative: new Uint8Array(ticks), duty: new Uint8Array(ticks), level: new Uint8Array(ticks), volume: new Uint8Array(ticks), noise: new Uint16Array(ticks), macro: new Uint16Array(ticks), start: new Uint8Array(ticks)}));
  const clock = newClock(count), bases = Array(count).fill(null);
  for (let t = 0; t < ticks; t++) advanceSong(clock, once).voices.forEach((s, v) => {
    if (!s) return; const to = voices[v];
    to.pitch[t] = (s.pitch + (s.fine ?? 0) / 256) / 4; to.base[t] = s.base / 4; to.relative[t] = +Boolean(project.macros[s.macro].relative[s.step]); to.duty[t] = s.duty; to.level[t] = s.macroVolume; to.volume[t] = s.inlineVolume; to.noise[t] = s.noiseFreq ?? 0; to.macro[t] = s.macro;
    to.start[t] = s.trigger ? 1 : s.base !== bases[v] ? 2 : 0; bases[v] = s.base; if (s.pan) to.panned = true;
  });
  // The same speed and tempo everywhere, if it is that simple.
  const groove = projectGroove(project), simple = groove.length === 1 && !project.songOrder.some((p, slot) => project.patterns[p].frames?.some(Boolean) || slotGroove(project, slot));
  return {hz: engineHz(project), steady: simple ? {speed: groove[0], tempo: project.tempo ?? DEFAULT_TEMPO} : null, loop: project.songLoop === false ? null : project.songLoopStart ?? 0, rows, voices};
}
