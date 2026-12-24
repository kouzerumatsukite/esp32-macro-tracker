import {expandMacroComponents,restoreComponentLinks,packMacroComponents} from './macro-components.mjs';
export const formatStepNumber = n => n.toString(16).toUpperCase().padStart(3, '0');
export const HZ = 60; // legacy/default rate
export const MIN_ENGINE_HZ = 12;
export const MAX_ENGINE_HZ = 1920;
export const ENGINE_HZ_SCALE = 1000; // millihertz; exact rational export
export function normalizeEngineHz(value) {
  if(typeof value!=='number'||!Number.isFinite(value)||value<MIN_ENGINE_HZ||value>MAX_ENGINE_HZ)return null;
  return Math.round(value*ENGINE_HZ_SCALE)/ENGINE_HZ_SCALE;
}
export const engineHzMilli = value => Math.round(value*ENGINE_HZ_SCALE);
export function formatTickTime(ticks,timingHz,precision=0){
  const scale=10**precision;
  const units=Math.floor(ticks*scale*ENGINE_HZ_SCALE/engineHzMilli(timingHz));
  const seconds=Math.floor(units/scale);
  const fractional=precision?'.'+String(units%scale).padStart(precision,'0'):'';
  return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0')+fractional;
}
export const MACRO_RATES = [1, .5, .25, .125, .0625, .03125];
export const engineHz = project => project?.timingHz ?? HZ;
// Independent logarithmic noise clock, disabled at byte 0.
export const noiseFrequency = byte => byte ? 16 * 1000 ** ((byte-1)/254) : 0;
export const macroRate = macro => macro?.rate ?? 1;
export const macroDivisor = macro => 1/macroRate(macro);
// A step is emitted immediately, then held for divisor engine ticks.
// Arithmetic advancement also makes long seek pre-roll exact and inexpensive.
export function advanceMacroPhase(voice, macro, ticks=1, release=false) {
  const divisor=macroDivisor(macro);
  const total=Math.min(voice.hold??0,divisor-1)+ticks;
  const steps=Math.floor(total/divisor);
  voice.hold=total%divisor;
  if(release){voice.step+=steps;return;}
  const remaining=macro.loopend-voice.step;
  voice.step=steps<remaining?voice.step+steps:macro.loopstart+((steps-remaining)%(macro.loopend-macro.loopstart));
}

export const DEFAULT_FRAMES_PER_ROW = 6;
export const MAX_FRAMES_PER_ROW = 256;
export const MAX_GROOVE_LENGTH = 256;
// A single duration is legacy speed; lists repeat from logical pattern row zero.
const LEGACY_GROOVES=Array.from({length:MAX_FRAMES_PER_ROW},(_,i)=>Object.freeze([i+1]));
export const projectGroove = project => project.groove ?? LEGACY_GROOVES[(project.framesPerRow ?? DEFAULT_FRAMES_PER_ROW)-1] ?? LEGACY_GROOVES[DEFAULT_FRAMES_PER_ROW-1];
export const grooveFrames = (groove,row) => Array.isArray(groove) ? groove[(row ?? 0) % groove.length] : groove;
export function parseGroove(text) {
  const values=String(text).trim().split(/[\s,]+/);
  if(values.length>MAX_GROOVE_LENGTH||values.some(v=>!/^\d+$/.test(v)))return null;
  const result=values.map(Number);
  return result.every(v=>Number.isInteger(v)&&v>=1&&v<=MAX_FRAMES_PER_ROW)?result:null;
}
export const DEFAULT_TEMPO = 150;
export const MIN_TEMPO = 32;
export const MAX_TEMPO = 255;
// Tempo 150 gives the original integer speed. Other tempos distribute
// fractional row lengths over whole engine frames without cumulative drift.
export function nextRowFrames(clock, speed, tempo = DEFAULT_TEMPO) {
  if (clock.tempo !== tempo) { clock.tempo = tempo; clock.tempoDebt = 0; }
  const ideal = speed * DEFAULT_TEMPO;
  if (ideal <= tempo) { clock.tempoDebt = 0; return 1; }
  const frames = Math.max(1, Math.ceil((ideal - clock.tempoDebt) / tempo));
  clock.tempoDebt += frames * tempo - ideal;
  return frames;
}
export const effectiveVolume = (macroVolume = 255, inlineVolume = 15) => Math.round(macroVolume * inlineVolume / 15);
export const STEPS = 256;
export const VOICES = ['Lead', 'Arp', 'Bass', 'Pulse']; // legacy labels
export const DEFAULT_VOICES=4, MAX_VOICES=16;
export const voiceCount=project=>project?.voiceCount??project?.patterns?.[0]?.rows?.[0]?.length??DEFAULT_VOICES;
export const voiceLabels=count=>Array.from({length:count},(_,i)=>VOICES[i]??'Voice '+(i+1));
export function resizeProjectVoices(project,count){
  if(!Number.isInteger(count)||count<1||count>MAX_VOICES)throw new Error('Choose 1–16 voices.');
  for(const p of project.patterns)for(const row of p.rows){
    while(row.length<count)row.push(null);
    row.length=count;
  }
  project.voiceCount=count;
  return project;
}

export const MAX_BANK = 256;
export const MAX_SONG_ORDER = 256;
export const defaultSongOrder = patterns => patterns.map((_, i) => i);
export const songPatternEnd = pattern => pattern.loop ? pattern.loopend : pattern.rows.length;
export const defaultMacroKeys = () => Array.from({length:10}, (_,i)=>i);
export function macroKeySlot(code) {
  const m = /^(?:Digit|Numpad)([0-9])$/.exec(code);
  return m ? (Number(m[1]) + 9) % 10 : null;
}
export const wrap = n => ((n % 256) + 256) % 256;
export const signed = n => n >= 128 ? n - 256 : n;
export const MIN_EFFECTIVE_PITCH = -128;
export const MAX_EFFECTIVE_PITCH = 382;
// The macro field is still one byte. Only REL interprets it as signed;
// widening before addition makes underflow/overflow audible in its true octave.
export function effectivePitch(base, byte, relative) {
  return relative ? base + signed(byte) : byte;
}
export function macroPitchByte(value, relative) {
  if(!Number.isInteger(value) || value < (relative ? -128 : 0) || value > (relative ? 127 : 255)) return null;
  return relative ? wrap(value) : value;
}

const notes = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export function pitchLabel(value) {
  const note = Math.floor(value / 4);
  const fine = value - note * 4;
  return notes[((note % 12) + 12) % 12] + (Math.floor(note / 12) + 1) + (fine ? '+' + fine : '');
}

// Tracker-style note notation retains the same byte encoding.
export function trackerPitchLabel(value) {
  return pitchLabel(value).replace(/^([A-G])(\d)/, '$1-$2');
}

const lowerPiano = ['KeyZ','KeyS','KeyX','KeyD','KeyC','KeyV','KeyG','KeyB','KeyH','KeyN','KeyJ','KeyM'];
const upperPiano = ['KeyQ','Digit2','KeyW','Digit3','KeyE','KeyR','Digit5','KeyT','Digit6','KeyY','Digit7','KeyU'];
const extraPiano = new Map([
  ...['Comma','KeyL','Period','Semicolon','Slash'].map((code,i)=>[code,144+i*4]),
  ...['KeyI','Digit9','KeyO','Digit0','KeyP','BracketLeft','Equal','BracketRight'].map((code,i)=>[code,192+i*4])
]);
export function pianoKeyPitch(code, shift = false) {
  if (extraPiano.has(code)) {
    const base=extraPiano.get(code);
    // Extensions follow their physical keyboard row, not the note octave.
    return base+(shift?(base<192?-48:48):0);
  }
  const lower = lowerPiano.indexOf(code);
  if (lower !== -1) return ((shift ? 2 : 3) - 1) * 48 + lower * 4;
  const upper = upperPiano.indexOf(code);
  if (upper !== -1) return ((shift ? 5 : 4) - 1) * 48 + upper * 4;
  return null;
}

export function parsePitch(text) {
  if (/^\d{1,3}$/.test(text) && Number(text) <= 255) return Number(text);
  const match = /^([A-G])([#b]?)-?([1-6])(?:\+([0-3]))?$/i.exec(text);
  if (!match) return null;
  const name = match[1].toUpperCase();
  const accidental = match[2] === '#' ? 1 : match[2] ? -1 : 0;
  const value = ((Number(match[3]) - 1) * 12 + notes.indexOf(name) + accidental) * 4 + Number(match[4] || 0);
  return value >= 0 && value <= 255 ? value : null;
}

export function blankMacro(name, loopend = 16) {
  return {
    name, loopstart: 0, loopend, releaseMacro: null, rate:1,
    pitches: Array(STEPS).fill(0),
    duties: Array(STEPS).fill(0),
    volumes: Array(STEPS).fill(255),
    relative: Array(STEPS).fill(true)
  };
}

// A release is a separate editable macro, traversed once (never looped).
export function releasePreset(name = 'Default release') {
  const macro = blankMacro(name, 8);
  macro.duties.splice(0, 8, 112, 84, 56, 36, 20, 10, 4, 0);
  return macro;
}

export function addDefaultRelease(macros) {
  if (macros.length >= MAX_BANK) return;
  const index = macros.length;
  macros.push(releasePreset());
  for (let i = 0; i < index; i++) macros[i].releaseMacro = index;
}

export function blankPattern(name, length = 32, count=DEFAULT_VOICES) {
  return {name, loop: true, loopstart: 0, loopend: length,
    rows: Array.from({length}, () => Array(count).fill(null))};
}

export function starterProject(withExample = true) {
  const pattern = blankPattern(withExample ? 'Signal Garden' : 'Pattern 01');
  const macros = ['Soft Lead', 'Glass Arp', 'Sub Pulse', 'Noise Gate'].map(name => blankMacro(name));
  if (!withExample) {
    const blank = [blankMacro('Macro 00')];
    addDefaultRelease(blank);
    return {schema: 1, timingHz: HZ, framesPerRow: DEFAULT_FRAMES_PER_ROW, tempo: DEFAULT_TEMPO, autoMacro: true, macroKeys: defaultMacroKeys(), name: 'Untitled project', playMode: 'song', songLoop: true, songLoopStart: 0, songOrder: [0], patterns: [pattern], macros: blank};
  }

  const set = (id, start, pitches, duties) => {
    const macro = macros[id];
    macro.loopstart = start;
    macro.loopend = duties.length;
    duties.forEach((duty, step) => {
      macro.duties[step] = duty;
      macro.pitches[step] = wrap(pitches[step % pitches.length]);
    });
  };
  set(0, 4, [0, 0, 1, 0, -1, 0, 1, 0], [184, 174, 156, 145, 133, 124, 116, 102]);
  set(1, 0, [0, 16, 28, 48, 28, 16, 28, 16], [128, 102, 145, 101, 80, 110, 76, 92]);
  set(2, 4, [0, 0, 0, 0, 0, 0, -1, 0], [180, 147, 127, 98, 0, 0, 110, 76]);
  set(3, 6, [0, -8, -20, -32, -36, -40, -40, -40], [88, 72, 30, 0, 0, 0, 0, 0]);
  const triggers = [
    [[0, 'C4'], [4, 'E4'], [8, 'G4'], [12, 'B4'], [16, 'A4'], [20, 'G4'], [24, 'E4'], [28, 'D4']],
    [[0, 'E3'], [3, 'G3'], [7, 'A3'], [11, 'B3'], [16, 'C4'], [23, 'G3'], [27, 'F3']],
    [[0, 'C2'], [6, 'G2'], [10, 'C2'], [16, 'A2'], [22, 'E2'], [26, 'G2']],
    [[2, 'C3'], [6, 'D3'], [10, 'C3'], [14, 'E3'], [18, 'D3'], [22, 'D3'], [26, 'C3'], [30, 'E3']]
  ];
  triggers.forEach((column, voice) => column.forEach(([step, label]) => {
    pattern.rows[step][voice] = {base: parsePitch(label), macro: voice};
  }));
  const variation = structuredClone(pattern);
  variation.name = 'Garden Variation';
  variation.rows[4][0].base = parsePitch('F4');
  variation.rows[12][0].base = parsePitch('A4');
  variation.rows[16][2].base = parsePitch('F2');
  variation.rows[18][3] = null;
  variation.rows[20][3] = {base: parsePitch('F3'), macro: 3};
  addDefaultRelease(macros);
  return {schema: 1, timingHz: HZ, framesPerRow: DEFAULT_FRAMES_PER_ROW, tempo: DEFAULT_TEMPO, autoMacro: true, macroKeys: defaultMacroKeys(), name: 'Signal Garden', playMode: 'song', songLoop: true, songLoopStart: 0, songOrder: [0,1], patterns: [pattern, variation], macros};
}

export function newClock(count=DEFAULT_VOICES) {
  return {tick: 0, nextRow: 0, activeRow: null, nextOrder: 0, orderIndex: null, patternIndex: null, sequenceIndex: -1, frameInRow: 0, rowFrames: 0, tempo: DEFAULT_TEMPO, tempoDebt: 0, volumes: Array(count).fill(15), voices: Array(count).fill(null)};
}

export function copyClock(clock) {
  return {...clock, volumes: [...clock.volumes], voices: clock.voices.map(voice => voice && {...voice})};
}

export function advance(clock, pattern, macros, framesPerRow = DEFAULT_FRAMES_PER_ROW, song = null, tempo = DEFAULT_TEMPO) {
  // The macro clock always advances every tick. Latch the speed at the
  // beginning of each sequence row, so changing speed never retriggers it.
  const count=song?voiceCount(song):pattern?.rows?.[0]?.length??clock.voices.length;
  if(clock.voices.length!==count){while(clock.voices.length<count){clock.voices.push(null);clock.volumes.push(15);}clock.voices.length=count;clock.volumes.length=count;}
  const boundary = clock.rowFrames === 0 || clock.frameInRow >= clock.rowFrames;
  if (boundary) {
    clock.activeRow = clock.nextRow;
    if (song) {
      clock.orderIndex = clock.nextOrder;
      clock.patternIndex = clock.orderIndex === null ? null : song.songOrder[clock.orderIndex];
      pattern = song.patterns[clock.patternIndex];
    }
    clock.sequenceIndex++;
    clock.frameInRow = 0;
    clock.rowFrames = nextRowFrames(clock, grooveFrames(song?.groove ?? framesPerRow, clock.activeRow), tempo);
    const row = clock.activeRow;
    if (row !== null) {
      if (song) {
        // Play each order entry once, then advance the order without touching the voices.
        if (row + 1 < songPatternEnd(pattern)) clock.nextRow = row + 1;
        else {
          const next = clock.orderIndex + 1;
          clock.nextOrder = next < song.songOrder.length ? next : song.songLoop ? (song.songLoopStart ?? 0) : null;
          clock.nextRow = clock.nextOrder === null ? null : 0;
        }
      } else if (pattern.loop && row + 1 === pattern.loopend) clock.nextRow = pattern.loopstart;
      else clock.nextRow = row + 1 < pattern.rows.length ? row + 1 : null;
    }
  }
  const row = clock.activeRow;
  if (song) pattern = song.patterns[clock.patternIndex];
  const triggers = boundary && row !== null ? pattern.rows[row] : null;
  const voices = clock.voices.map((voice, index) => {
    const trigger = triggers?.[index];
    if (trigger?.volume != null) clock.volumes[index] = trigger.volume;
    const retrigger = trigger != null && trigger.macro != null;
    if (retrigger) {
      voice = {base: trigger.base, macro: trigger.macro, step: 0, hold:0};
      clock.voices[index] = voice;
    } else if (trigger?.base != null && voice) {
      voice.base = trigger.base; // Pitch-only event: preserve macro and its current step.
    }
    if (!voice) return null;

    const macro = macros[voice.macro];
    const step = voice.step < macro.loopend ? voice.step : macro.loopstart;
    const pitch = effectivePitch(voice.base, macro.pitches[step], macro.relative[step]);
    const duty = macro.duties[step];
    const noiseFreq = macro.noiseFreq?.[step] ?? 0;
    const macroHold=voice.hold??0;
    voice.step=step;advanceMacroPhase(voice,macro);
    const macroVolume = macro.volumes?.[step] ?? 255;
    const inlineVolume = clock.volumes[index];
    return {pitch, duty, volume: effectiveVolume(macroVolume,inlineVolume), macroVolume, inlineVolume, step, macroHold, base: voice.base, macro: voice.macro, trigger: retrigger, ...(noiseFreq ? {noiseFreq} : {})};
  });
  return {tick: clock.tick++, row, patternIndex: clock.patternIndex, orderIndex: clock.orderIndex, sequenceIndex: clock.sequenceIndex, frameInRow: clock.frameInRow++, rowFrames: clock.rowFrames, voices};
}

export function advanceSong(clock, project, speed = projectGroove(project)) {
  return advance(clock, null, project.macros, speed, project, project.tempo ?? DEFAULT_TEMPO);
}

// Seek in order-occurrence coordinates, not just pattern numbers. Pre-roll all
// earlier rows so carried macro phases, volumes and fractional tempo stay exact.
export function clockAtSongRow(project, speed, orderIndex, row) {
  const target = Math.max(0, Math.min(orderIndex, project.songOrder.length - 1));
  const pattern = project.patterns[project.songOrder[target]];
  const targetRow = Math.max(0, Math.min(row, songPatternEnd(pattern) - 1));
  const clock = newClock(voiceCount(project));
  for (let index = 0; index <= target; index++) {
    const count = index === target ? targetRow : songPatternEnd(project.patterns[project.songOrder[index]]);
    for (let y = 0; y < count; y++) {
      const first = advanceSong(clock, project, speed);
      // No triggers occur again until the next row. Advance macro phases
      // arithmetically for the silent pre-roll instead of synthesizing every frame.
      const skip = first.rowFrames - 1;
      for (const voice of clock.voices) if (voice) {
        const macro = project.macros[voice.macro];
        advanceMacroPhase(voice,macro,skip);
      }
      clock.tick += skip;
      clock.frameInRow += skip;
    }
  }
  return clock;
}

export function transportTimeline(project, patternIndex = 0) {
  const order = project.playMode === 'song' ? project.songOrder : [patternIndex];
  const timing = newClock(), rows = [], starts = [];
  let tick = 0;
  order.forEach((index, orderIndex) => {
    starts.push(rows.length);
    const pattern = project.patterns[index];
    const count = project.playMode === 'song' ? songPatternEnd(pattern) : pattern.rows.length;
    for (let row = 0; row < count; row++) {
      rows.push({orderIndex, patternIndex:index, row, tick});
      tick += nextRowFrames(timing, grooveFrames(projectGroove(project),row), project.tempo);
    }
  });
  return {rows, starts, ticks:tick};
}

// Pre-roll without looping, so a cursor start retains the preceding macro
// state (including pitch-only events) without emitting any earlier sound.
export function clockAtRow(pattern, macros, speed, row, tempo = DEFAULT_TEMPO) {
  const clock = newClock(pattern.rows[0].length);
  const linear = {...pattern, loop:false};
  for (let i = 0; i < row; i++) {
    const first = advance(clock, linear, macros, speed, null, tempo);
    for(let j = 1; j < first.rowFrames; j++) advance(clock, linear, macros, speed, null, tempo);
  }
  return clock;
}
// Empty lanes use a truly empty interval; 0 and 255 are now valid interior
// positions, not range sentinels. This also handles high-only/low-only lanes.
export function pitchRanges(sources, initial = [],count=initial.length||sources.find(s=>s.length)?.[0]?.voices?.length||DEFAULT_VOICES) {
  return Array.from({length:count},(_, voice)=>{
    let [low,high] = initial[voice] ?? [Infinity,-Infinity];
    for(const source of sources)for(const frame of source){
      const sample=frame.voices[voice];
      if(!sample?.duty || sample.volume===0)continue;
      low=Math.min(low,sample.pitch);high=Math.max(high,sample.pitch);
    }
    return [low,high];
  });
}
export function unifiedPitchRange(ranges) {
  const valid = ranges.filter(([low,high]) => low <= high);
  return valid.length ? [Math.min(...valid.map(r=>r[0])), Math.max(...valid.map(r=>r[1]))] : [0,255];
}
export function auditionPattern(base, macro, voice, count=Math.max(DEFAULT_VOICES,voice+1)) {
  const pattern = blankPattern('', 1,count);
  pattern.loop = false;
  pattern.rows[0][voice] = {base, macro};
  return pattern;
}

export function noteCell(existing, base, selectedMacro, autoMacro = true) {
  return {base, macro: existing?.macro ?? (autoMacro ? selectedMacro : null), ...(existing?.volume != null ? {volume:existing.volume} : {})};
}

// Independent audition state. Each channel is monophonic and remembers the
// physical key, so a stale key-up cannot release a newer note in that channel.
export function newAudition(count = 4) { return Array(count).fill(null); }
// Allocate an independent preview note without taking a channel away from the
// four sequence auditions. Keep held notes until key-up; reuse release tails
// only if no free preview slot remains.
export function auditionSlot(state, key, first = 0, last = state.length) {
  let free = -1, release = -1, ownRelease = -1;
  for (let voice = first; voice < last; voice++) {
    const note = state[voice];
    if (!note && free < 0) free = voice;
    else if (note?.phase === 'release') {
      if (note.key === key) ownRelease = voice;
      else if (release < 0) release = voice;
    } else if (note?.key === key) return -1;
  }
  return ownRelease >= 0 ? ownRelease : free >= 0 ? free : release;
}
export function auditionPress(state, key, voice, base, macro, macros) {
  if (!macros[macro] || !Number.isInteger(voice) || voice < 0 || voice >= state.length) return false;
  state[voice] = {key, base, macro, release: macros[macro].releaseMacro ?? null, step: 0, hold:0, phase:'held'};
  return true;
}
export function auditionRelease(state, key, macros) {
  const changed = [];
  state.forEach((v,i) => {
    if (!v || v.key !== key || v.phase !== 'held') return;
    if (v.release === null || !macros[v.release]) state[i] = null;
    else state[i] = {...v, macro:v.release, step:0, hold:0, phase:'release'};
    changed.push(i);
  });
  return changed;
}
export function auditionSample(state, voice, macros) {
  const v = state[voice];
  if (!v) return null;
  const m = macros[v.macro];
  if (!m || (v.phase === 'release' && v.step >= m.loopend)) {
    state[voice] = null;
    return null;
  }
  const step = v.step < m.loopend ? v.step : m.loopstart;
  const sample = {pitch:effectivePitch(v.base, m.pitches[step], m.relative[step]), duty:m.duties[step], volume:m.volumes?.[step] ?? 255, step, macro:v.macro, phase:v.phase, ...(m.noiseFreq?.[step] ? {noiseFreq:m.noiseFreq[step]} : {})};
  v.step=step;advanceMacroPhase(v,m,1,v.phase==='release');
  return sample;
}
export function auditionStop(state) { state.fill(null); }

export function projectFromJSON(raw) {
  raw=expandMacroComponents(raw);
  const int = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
  const name = value => typeof value === 'string' && value.trim().length > 0 && value.length <= 80;
  const bank = list => Array.isArray(list) && list.length >= 1 && list.length <= MAX_BANK;
  const vector = (list, check) => Array.isArray(list) && list.length === STEPS && list.every(check);
  const bounds = (entry, length) => int(entry.loopend, 1, length) && int(entry.loopstart, 0, entry.loopend - 1);
  if (!raw || raw.schema !== 1 || !name(raw.name) || !bank(raw.macros) || !bank(raw.patterns)) {
    throw new Error('Choose a valid Macro Tracker project.');
  }
  const count=raw.voiceCount===undefined?voiceCount(raw):raw.voiceCount;
  if(!int(count,1,MAX_VOICES))throw new Error('Voice count must be 1–16.');
  const timingHz=normalizeEngineHz(raw.timingHz===undefined?HZ:raw.timingHz);
  if(timingHz===null) throw new Error('Engine rate must be '+MIN_ENGINE_HZ+'–'+MAX_ENGINE_HZ+' Hz.');
  const groove=raw.groove;
  if(groove!==undefined&&(!Array.isArray(groove)||groove.length<1||groove.length>MAX_GROOVE_LENGTH||!groove.every(v=>int(v,1,MAX_FRAMES_PER_ROW))))throw new Error('Groove needs 1–256 entries, each 1–256 frames.');
  const framesPerRow = groove?.[0] ?? (raw.framesPerRow === undefined ? DEFAULT_FRAMES_PER_ROW : raw.framesPerRow);
  if (!int(framesPerRow, 1, MAX_FRAMES_PER_ROW)) throw new Error('Speed must be 1–'+MAX_FRAMES_PER_ROW+' frames per sequence row.');
  const tempo = raw.tempo ?? DEFAULT_TEMPO;
  if (!int(tempo, MIN_TEMPO, MAX_TEMPO)) throw new Error('Tempo must be 32–255.');
  const subtitle = raw.subtitle;
  if (subtitle != null && (typeof subtitle !== 'string' || subtitle.length > 120)) throw new Error('Invalid song subtitle.');
  const artist = raw.artist;
  if (artist != null && !name(artist)) throw new Error('Invalid artist credit.');
  const legacyRelease = raw.macros.every(m => m && m.releaseMacro === undefined);
  const autoMacro = raw.autoMacro === undefined ? true : raw.autoMacro;
  const macroKeys = raw.macroKeys === undefined ? defaultMacroKeys() : raw.macroKeys;
  if (!Array.isArray(macroKeys) || macroKeys.length !== 10 || !macroKeys.every(key => key === null || int(key,0,MAX_BANK-1))) throw new Error('Macro shortcuts need ten valid macro slots.');
  if (typeof autoMacro !== 'boolean') throw new Error('Auto Macro must be on or off.');
  for (const [index, macro] of raw.macros.entries()) {
    if (!macro || !name(macro.name) || !bounds(macro, STEPS)
      || (macro.bankHue!==undefined&&(!Number.isFinite(macro.bankHue)||macro.bankHue<0||macro.bankHue>=360))
      || (macro.bankColor!==undefined&&(typeof macro.bankColor!=='string'||!/^#[0-9a-f]{6}$/i.test(macro.bankColor))) || (macro.rate!==undefined&&!MACRO_RATES.includes(macro.rate))
      || !vector(macro.pitches, (n) => int(n, -128, 255)) || !vector(macro.duties, n => int(n, 0, 255))
      || (macro.volumes !== undefined && !vector(macro.volumes, n => int(n, 0, 255)))
      || (macro.noiseFreq !== undefined && !vector(macro.noiseFreq, n => int(n, 0, 255)))
      || !vector(macro.relative, value => typeof value === 'boolean')
      || !macro.pitches.every((n,step)=>n>=0||macro.relative[step])
      || (macro.releaseMacro != null && (!int(macro.releaseMacro, 0, raw.macros.length - 1) || macro.releaseMacro === index))) {
      throw new Error('Each macro needs valid loop bounds and 256 pitch, duty, and relative-mode entries.');
    }
  }
  for (const pattern of raw.patterns) {
    if (!pattern || !name(pattern.name) || !bank(pattern.rows) || !bounds(pattern, pattern.rows.length) || typeof pattern.loop !== 'boolean') {
      throw new Error('A sequence pattern has invalid loop bounds or length.');
    }
    for (const row of pattern.rows) {
      if (!Array.isArray(row) || row.length !== count || !row.every(cell => cell === null
        || (cell && (cell.base === null || int(cell.base, 0, 255))
          && (cell.macro === null || (cell.base !== null && int(cell.macro, 0, raw.macros.length - 1)))
          && (cell.volume == null || int(cell.volume,0,15))
          && (cell.base !== null || cell.volume != null)))) {
        throw new Error('Each sequence row needs '+count+' valid triggers or Continue cells.');
      }
    }
  }
  const songOrder = raw.songOrder === undefined ? defaultSongOrder(raw.patterns) : raw.songOrder;
  const songLoop = raw.songLoop === undefined ? true : raw.songLoop;
  const songLoopStart = raw.songLoopStart === undefined ? 0 : raw.songLoopStart;
  const playMode = raw.playMode === undefined ? 'song' : raw.playMode;
  if (!Array.isArray(songOrder) || songOrder.length < 1 || songOrder.length > MAX_SONG_ORDER
    || !songOrder.every(i => int(i, 0, raw.patterns.length - 1))) throw new Error('Song order needs 1–256 valid pattern entries.');
  const songOrderColors=raw.songOrderColors;
  if (songOrderColors!==undefined&&(!Array.isArray(songOrderColors)||songOrderColors.length!==songOrder.length||!songOrderColors.every(c=>c===null||typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c)))) throw new Error('Song order colors must be valid hex colors or Auto for each occurrence.');
  if (!int(songLoopStart,0,songOrder.length-1)) throw new Error('Song loop start must reference an existing order occurrence.');
  if (typeof songLoop !== 'boolean' || !['song','pattern'].includes(playMode)) throw new Error('Invalid song playback settings.');
  const result = {
    schema: 1, ...(raw.voiceCount!==undefined||count!==DEFAULT_VOICES?{voiceCount:count}:{}), timingHz, framesPerRow, ...(groove!==undefined?{groove:[...groove]}:{}), tempo, autoMacro, ...(artist ? {artist} : {}), ...(subtitle != null ? {subtitle} : {}), songOrder: [...songOrder], ...(songOrderColors!==undefined?{songOrderColors:[...songOrderColors]}:{}), songLoop, ...(raw.songLoopStart!==undefined?{songLoopStart}:{}), playMode, macroKeys: [...macroKeys], name: raw.name,
    macros: raw.macros.map(({name, loopstart, loopend, pitches, duties, volumes, relative, releaseMacro, rate, noiseFreq,bankHue,bankColor}) => (
      {name, loopstart, loopend, pitches:pitches.map(n=>n<0?wrap(n):n), duties, volumes: volumes ?? Array(STEPS).fill(255), relative, releaseMacro: releaseMacro ?? null, rate:rate??1, ...(bankHue!==undefined?{bankHue}:{}), ...(bankColor!==undefined?{bankColor}:{}), ...(noiseFreq?.some(Boolean) ? {noiseFreq:[...noiseFreq]} : {})}
    )),
    patterns: raw.patterns.map(({name, loop, loopstart, loopend, rows}) => (
      {name, loop, loopstart, loopend, rows: rows.map(row => row.map(cell => cell && {base: cell.base, macro: cell.macro, ...(cell.volume != null ? {volume:cell.volume} : {})}))}
    ))
  };
  restoreComponentLinks(raw.macros,result.macros);
  if (legacyRelease) addDefaultRelease(result.macros);
  return result;
}

export function cHeader(project,{shared=false}={}) {
  const count=voiceCount(project),maskType=count>8?'uint16_t':'uint8_t';
  const array = (values, indent = '  ') => '{\n' + Array.from(
    {length: Math.ceil(values.length / 16)},
    (_, i) => indent + values.slice(i * 16, i * 16 + 16).join(', ')
  ).join(',\n') + '\n' + indent.slice(2) + '}';
  const hasNoise = project.macros.some(m => m.noiseFreq?.some(Boolean));
  const packed=shared?packMacroComponents(project.macros):null;
  const noiseData = hasNoise&&!shared ? project.macros.map((m,i)=>m.noiseFreq?.some(Boolean) ? "static const uint8_t tracker_noise_"+i+"[] = "+array(m.noiseFreq.slice(0,m.loopend))+";\n" : "").join("") : "";
  const componentData=shared?Object.entries(packed.macroComponents).flatMap(([kind,list])=>list.flatMap((entry,i)=>{
    if(kind==='noise'&&!hasNoise)return [];
    if(kind==='pitch')return ['static const uint8_t tracker_pitch_'+i+'[256] = '+array(entry.pitches)+';','static const uint8_t tracker_relative_'+i+'[256] = '+array(entry.relative.map(Number))+';'];
    return ['static const uint8_t tracker_component_'+kind+'_'+i+'[256] = '+array(entry)+';'];
  })).join('\n\n')+'\n\n':'';
  const macros = project.macros.map((macro,index) => shared ? (()=> {
    const c=packed.macros[index].components;
    return '  {tracker_pitch_'+c.pitch+', tracker_component_duty_'+c.duty+', tracker_component_volume_'+c.volume+', tracker_relative_'+c.pitch+', '+macro.loopstart+', '+macro.loopend+', '+(macro.releaseMacro??65535)+', '+macroDivisor(macro)+(hasNoise?', '+(c.noise===null?'0':'tracker_component_noise_'+c.noise):'')+'}';
  })() : [
    '  {', '    ' + array(macro.pitches, '      ') + ',',
    '    ' + array(macro.duties, '      ') + ',',
    '    ' + array(macro.volumes ?? Array(STEPS).fill(255), '      ') + ',',
    '    ' + array(macro.relative.map(Number), '      ') + ',',
    '    ' + macro.loopstart + ', ' + macro.loopend + ', ' + (macro.releaseMacro ?? 65535) + ', ' + macroDivisor(macro) + (hasNoise ? ', ' + (macro.noiseFreq?.some(Boolean) ? 'tracker_noise_'+index : '0') : ''), '  }'
  ].join('\n')).join(',\n');
  const patternData = project.patterns.map((pattern, index) => {
    const bytes = pattern.rows.flatMap(row => row.flatMap(cell => cell ? [cell.base ?? 0, cell.macro ?? 0] : [0, 0]));
    const masks = pattern.rows.map(row => row.reduce((mask, cell, v) => mask | (cell?.macro != null ? 1 << v : 0), 0));
    const pitchMasks = pattern.rows.map(row => row.reduce((mask, cell, v) => mask | (cell?.base != null ? 1 << v : 0), 0));
    const volumes = pattern.rows.flatMap(row => row.map(cell=>cell?.volume ?? 255));
    return 'static const uint8_t tracker_sequence_' + index + '[] = ' + array(bytes) + ';\n'
      + 'static const '+maskType+' tracker_trigger_mask_' + index + '[] = ' + array(masks) + ';\n'
      + 'static const '+maskType+' tracker_pitch_mask_' + index + '[] = ' + array(pitchMasks) + ';\n'
      + 'static const uint8_t tracker_volume_' + index + '[] = ' + array(volumes) + ';';
  }).join('\n\n');
  const patterns = project.patterns.map((pattern, index) =>
    '  {tracker_sequence_' + index + ', tracker_trigger_mask_' + index + ', ' + pattern.rows.length
      + ', ' + pattern.loopstart + ', ' + pattern.loopend + ', ' + Number(pattern.loop) + ', tracker_pitch_mask_' + index + ', tracker_volume_' + index + '}'
  ).join(',\n');
  return `#ifndef ESP32_MACRO_TRACKER_DATA_H
#define ESP32_MACRO_TRACKER_DATA_H
#include <stdint.h>

#define TRACKER_HZ ${engineHz(project)}
#define TRACKER_HZ_MILLI ${engineHzMilli(engineHz(project))}U
#define TRACKER_HZ_SCALE 1000U
#define TRACKER_PITCH_MIN (-128)
#define TRACKER_PITCH_MAX 382
#define TRACKER_TEMPO ${project.tempo ?? DEFAULT_TEMPO}
#define TRACKER_VOLUME_CONTINUE 255U
#define TRACKER_FRAMES_PER_ROW ${projectGroove(project)[0]}
#define TRACKER_GROOVE_LENGTH ${projectGroove(project).length}
#define TRACKER_VOICES ${count}
#define TRACKER_NO_RELEASE 65535U
#define TRACKER_MACRO_COUNT ${project.macros.length}
#define TRACKER_PATTERN_COUNT ${project.patterns.length}
#define TRACKER_SONG_ORDER_COUNT ${(project.songOrder ?? defaultSongOrder(project.patterns)).length}
#define TRACKER_SONG_LOOP ${Number(project.songLoop ?? true)}
#define TRACKER_SONG_LOOP_START ${project.songLoopStart ?? 0}U
#define TRACKER_SONG_MODE ${Number((project.playMode ?? 'song') === 'song')}

/* All loopend values are exclusive. Engine ticks run at TRACKER_HZ.
 * Each macro step is held for rate_divisor ticks (1, 2, 4, 8, 16 or 32).
 * TRACKER_HZ_MILLI / TRACKER_HZ_SCALE is the exact requested clock.
 * Firmware may quantize timer reload/sample boundaries to its hardware;
 * for fractional rates carry the integer remainder between ticks.
 * Trigger/release starts step 0 and resets the divider phase immediately.
 * On each tick emit current step; advance only after rate_divisor ticks.
 * Base/volume-only events change output immediately without resetting phase.
 * A sequence row lasts TRACKER_FRAMES_PER_ROW ticks when the groove has one
 * entry. Otherwise use tracker_row_frames(row). At tempo 150 this is exact.
 * For other tempos, distribute tracker_row_frames(row)*150/tempo over integer frames.
 * The groove repeats from logical row 0 of every pattern. Tempo remainder
 * is carried between rows and patterns; macros keep their independent clock.
 * Use at least uint16_t for row frame counters (up to 1200 ticks).
 * Inline volume defaults to 15, 255 means unchanged. Effective amplitude
 * = volumes[step] * inline_volume / 15 (round to nearest). Duty stays unchanged.
 * Independent volume requires an audio mixer or amplitude-capable hardware. Apply its triggers
 * once on the first tick; they reset that voice's macro to step 0.
 * A pitch_mask bit updates the base; a trigger_mask bit also restarts the macro.
 * Pitch-only events leave the running macro step unchanged; muted stays muted.
 * A release_macro other than TRACKER_NO_RELEASE is played once on live note-off,
 * from step 0 to loopend exclusive, ignoring its loopstart. Then mute.
 * In song mode, play tracker_song_order entries from row 0 to
 * (pattern.loop ? pattern.loopend : pattern.length), exclusive.
 * At each pattern boundary, continue the voices; only triggers retrigger.
 * After the last order entry, wrap if TRACKER_SONG_LOOP, else enter macro tail.
 * In single-pattern mode, respect the pattern's loopstart/loopend.
 * After a finite sequence, active macros keep running. Start voices muted.
 * Each semitone is four pitch units. Base and ABS are uint8_t (0..255).
 * REL interprets the stored byte as signed two's complement (-128..127).
 * Compute the effective pitch in int16_t (-128..382), never wrap or clamp.
 * Use tracker_effective_pitch(base, pitches[step], relative[step]).
 * Duty 0 mutes the output for that step. The macro clock keeps advancing.
 * Noise frequency 0 = PWM only; 1..255 clocks a 15-bit LFSR independently
 * at 16 * 1000^((noise_freq-1)/254) Hz; AND its output bit with PWM.
 * A noise-enabled step with duty 255 emits pure LFSR noise.
 * Retain the nonzero LFSR and noise phase when the noise clock is disabled.
 */
typedef struct {
  ${shared?'const uint8_t *pitches;\n  const uint8_t *duties;\n  const uint8_t *volumes;\n  const uint8_t *relative;':'uint8_t pitches[256];\n  uint8_t duties[256];\n  uint8_t volumes[256];\n  uint8_t relative[256];'}
  uint16_t loopstart;
  uint16_t loopend;
  uint16_t release_macro; /* TRACKER_NO_RELEASE or macro index */
  uint8_t rate_divisor; /* engine ticks per macro step: 1, 2, 4, 8, 16, 32 */${hasNoise ? "\n  const uint8_t *noise_freq; /* optional loopend bytes; 0 = PWM */" : ""}
} TrackerMacro;

/* Counter state starts at {0, 0}. Emit index before advancing.
 * For a one-shot release, stop when step == loopend. */
typedef struct { uint16_t step; uint8_t hold; } TrackerMacroClock;
static inline void tracker_macro_tick(TrackerMacroClock *clock, const TrackerMacro *macro, uint8_t release) {
  if (release && clock->step >= macro->loopend) return;
  if (clock->step >= macro->loopend) clock->step = macro->loopstart;
  if (++clock->hold >= macro->rate_divisor) {
    clock->hold = 0;
    ++clock->step;
    if (!release && clock->step >= macro->loopend) clock->step = macro->loopstart;
  }
}

/* Portable signed decode without relying on an out-of-range int8_t cast. */
static inline int16_t tracker_effective_pitch(uint8_t base, uint8_t pitch, uint8_t relative) {
  int16_t value = (int16_t)pitch;
  if (!relative) return value;
  if (pitch >= 128U) value -= 256;
  return (int16_t)base + value;
}

typedef struct {
  const uint8_t *sequence;     /* [row][voice][base pitch, macro index] */
  const ${maskType} *trigger_mask; /* One bit per voice per row, bit 0 = Voice 1 */
  uint16_t length;
  uint16_t loopstart;
  uint16_t loopend;
  uint8_t loop;
  const ${maskType} *pitch_mask; /* One base-pitch bit per voice per row */
  const uint8_t *volume; /* [row][voice]; 0..15 or TRACKER_VOLUME_CONTINUE */
} TrackerPattern;

/* Frame counts 1..256 encoded as 0..255. */
static const uint8_t tracker_groove[TRACKER_GROOVE_LENGTH] = ${array(projectGroove(project).map(v=>v-1))};
static inline uint16_t tracker_row_frames(uint16_t row) {
  return (uint16_t)tracker_groove[row % TRACKER_GROOVE_LENGTH] + 1U;
}

${componentData}${noiseData}static const TrackerMacro tracker_macros[TRACKER_MACRO_COUNT] = {
${macros}
};

${patternData}

static const TrackerPattern tracker_patterns[TRACKER_PATTERN_COUNT] = {
${patterns}
};

static const uint8_t tracker_song_order[TRACKER_SONG_ORDER_COUNT] = ${array(project.songOrder ?? defaultSongOrder(project.patterns))};
#endif
`;
}
