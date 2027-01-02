// The columns of a macro besides pitch. Every step has a byte and may be ABS or REL:
//   ABS  the byte is the value
//   REL  the byte changes what the voice was doing when this macro was triggered, so a release macro
//        can go on from any note: duty, noise and pan add a signed offset (0 = stay), volume scales
//        (255 = stay, 0 = silent). Pan and fine are signed in both modes. Phase is the exception:
//        REL turns the wave from where it is now. REL noise that is switched on stays off after none.
// Only what differs from the plain ABS defaults is stored, so other macros look the same as ever.
export const MACRO_COLUMNS = Object.freeze({
  duty: {values: 'duties', relative: 'dutyRelative', plain: 0, abs: 128},
  volume: {values: 'volumes', relative: 'volumeRelative', plain: 255, abs: 255, scale: true},
  noise: {values: 'noise', relative: 'noiseRelative', plain: 0, abs: 0},                        // 0 lowest, 255 highest; noiseOn switches it
  pan: {values: 'pan', relative: 'panRelative', plain: 0, abs: 0, signed: true, least: -127},   // -127 left, 0 center, 127 right
  phase: {values: 'phase', relative: 'phaseRelative', plain: 0, abs: 0, relativeByDefault: true},  // 256 = one wave
  fine: {values: 'fine', relative: 'fineRelative', plain: 0, abs: 0, signed: true}                 // -128 to 127, in 1/256 pitch step
});
export const PAN_CENTER = 0;
// Fine divides a pitch step into 256, so that every frequency between two pitches has its place: half a
// step down to half a step up. A straight line between the two neighbors is within 0.05 cents of the exact
// curve, and is what the chip player can calculate.
export function fineFrequency(frequencyOf, pitch, fine) {
  const frequency = frequencyOf(pitch);
  return fine ? frequency + Math.abs(frequencyOf(pitch + Math.sign(fine)) - frequency) * fine / 256 : frequency;
}
import {macroEnd} from './key-cells.mjs';
const STEPS = 256, MOST_STEPS = 16384, CUT = Object.freeze({duty: 0, volume: 0, noise: 0, pan: PAN_CENTER, fine: 0}), FRESH = Object.freeze({duty: 128, volume: 255, noise: 0, pan: PAN_CENTER, fine: 0});   // a voice that never played
const signed = byte => byte < 128 ? byte : byte - 256;
// A column that is new needs a value for every step that its macros play.
const blank = (users, value) => Array(Math.max(STEPS, ...users.map(macro => macroEnd(macro) || 0))).fill(value);
const clamp = (value, min) => value < min ? min : value > 255 ? 255 : value;

export const columnRelative = (macro, field, step) => macro[MACRO_COLUMNS[field].relative]?.[step] ?? Boolean(MACRO_COLUMNS[field].relativeByDefault);
// Songs from before noise had a switch keep noiseFreq: 0 = off, n = value n - 1. It turns into noise and
// noiseOn when its noise is edited, so untouched songs are saved as they were.
export const noiseSwitch = (macro, step) => macro.noiseFreq ? macro.noiseFreq[step] > 0 : macro.noiseOn?.[step] ?? false;
export const usesNoise = macro => Boolean(macro.noiseFreq?.some(Boolean) || macro.noiseOn?.some(Boolean));
function newNoise(users) {
  const old = users[0].noiseFreq, first = users[0];
  const noise = old ? old.map(n => n ? n - 1 : 0) : first.noise ?? blank(users, 0);
  const noiseOn = old ? old.map(Boolean) : first.noiseOn ?? blank(users, false);
  for (const macro of users) {delete macro.noiseFreq; macro.noise = noise; macro.noiseOn = noiseOn;}
}
// Value 254 was 16 kHz before it became 32 kHz. The same clocks lie a little lower in the new range.
const NARROW = Math.log(1000) / Math.log(2000);
const eachNoise = (macros, plain, offset) => {
  const done = new Map(), change = (list, f) => {if (!done.has(list)) done.set(list, list.map(f)); return done.get(list);};
  for (const macro of macros) {
    if (macro.noiseFreq) macro.noiseFreq = change(macro.noiseFreq, n => n && plain(n - 1) + 1);
    if (macro.noise) {
      const relative = macro.noiseRelative;
      macro.noise = change(macro.noise, (value, i) => relative?.[i] ? offset(signed(value)) & 255 : plain(value));
    }
  }
  return macros;
};
export const widenNoise = macros => eachNoise(macros, n => Math.round(n * NARROW), n => Math.round(n * NARROW));
const narrowNoise = macros => eachNoise(macros, n => Math.min(254, Math.round(n / NARROW)), n => Math.max(-128, Math.min(127, Math.round(n / NARROW))));
// For trackers that only know noiseFreq, up to 16 kHz. This one ignores it when noise is there too. REL noise has no old form.
export const withOldNoise = ({noiseTop, ...project}) => ({...project, macros: narrowNoise(project.macros.map(macro => ({...macro}))).map(macro => macro.noise ? {...macro,
  noiseFreq: macro.noise.map((value, i) => macro.noiseOn[i] && !macro.noiseRelative?.[i] ? Math.min(255, value + 1) : 0)} : macro)});
export function writeNoiseSwitch(users, steps, on) {newNoise(users); for (const step of steps) users[0].noiseOn[step] = on;}

export const columnValue = (macro, field, step) => field === 'noise' && macro.noiseFreq ? Math.max(0, macro.noiseFreq[step] - 1) : macro[MACRO_COLUMNS[field].values]?.[step] ?? MACRO_COLUMNS[field].plain;
// Anything here that a plain macro does not have?
export const usesFullColumns = macro => Boolean(macro.dutyRelative || macro.volumeRelative || macro.noiseRelative || macro.pan || macro.panRelative || macro.phase || macro.phaseRelative || macro.fine || macro.fineRelative);
const continues = macro => Boolean(macro.dutyRelative || macro.volumeRelative || macro.noiseRelative || macro.panRelative || macro.fineRelative);

// What a voice sounds like at a step, before the pattern's own volume.
export function stepSound(voice, macro, step) {
  const from = voice.from ?? FRESH;
  let duty = macro.duties[step], volume = macro.volumes?.[step] ?? 255, noise = 0;   // 0 = none, otherwise its value + 1
  if (macro.dutyRelative?.[step]) duty = clamp(from.duty + signed(duty), 0);
  if (macro.volumeRelative?.[step]) volume = Math.floor((2 * from.volume * volume + 255) / 510);
  if (macro.noiseFreq) noise = macro.noiseFreq[step];
  else if (macro.noiseOn?.[step]) {
    if (!macro.noiseRelative?.[step]) noise = macro.noise[step] + 1;
    else if (from.noise) noise = Math.max(1, Math.min(256, from.noise + signed(macro.noise[step])));
  }
  let pan = PAN_CENTER;
  if (macro.pan) pan = Math.max(-127, Math.min(127, signed(macro.pan[step]) + (macro.panRelative?.[step] ? from.pan : 0)));
  let fine = macro.fine ? signed(macro.fine[step]) : 0;
  if (macro.fineRelative?.[step]) fine = Math.max(-128, Math.min(127, from.fine + fine));
  return {duty, volume, noise, pan, fine};
}
// ---- Elements ----
// A macro takes over all elements of a voice, or only some (macro.keeps lists the others): those go on in the macro that had them, each with
// its own place in it. So a voice may have several layers: itself, the newest, and voice.under. mask: the elements that a layer still has.
export const ELEMENTS = Object.freeze({pitch: 1, duty: 2, volume: 4, noise: 8, pan: 16, phase: 32}), ALL_ELEMENTS = 63;       // pitch has fine with it
export const takes = macro => macro.keeps ? macro.keeps.reduce((mask, name) => mask & ~ELEMENTS[name], ALL_ELEMENTS) : ALL_ELEMENTS;
export const keepsValid = keeps => keeps === undefined || Array.isArray(keeps) && keeps.length < 6 && new Set(keeps).size === keeps.length && keeps.every(name => Object.hasOwn(ELEMENTS, name));
export const layersOf = voice => voice.under ? [voice, ...voice.under] : [voice];
export const maskOf = layer => layer.mask ?? ALL_ELEMENTS;
// What the layers sound like together. at: the step of each.
export function layeredSound(layers, macros, at) {
  const out = {duty: 128, volume: 255, noise: 0, pan: PAN_CENTER, fine: 0};
  for (const layer of layers) {
    const mask = maskOf(layer), sound = stepSound(layer, macros[layer.macro], at(layer));
    if (mask & 1) out.fine = sound.fine; if (mask & 2) out.duty = sound.duty; if (mask & 4) out.volume = sound.volume; if (mask & 8) out.noise = sound.noise; if (mask & 16) out.pan = sound.pan;
  }
  return out;
}
// The sound that REL steps of a newly triggered macro start from. voice.last is the last step it played.
export function soundBefore(voice, macros, next) {
  if (!voice || !continues(next)) return undefined;
  if (voice.mute) return voice.macro === undefined ? undefined : CUT;
  if (voice.last === undefined) return undefined;
  return voice.under ? layeredSound(layersOf(voice), macros, layer => layer.last) : stepSound(voice, macros[voice.macro], voice.last);
}

// The extra fields of an emitted sample, only when there is something to say.
export function sampleExtras(macro, step, stepStart, sound, trigger) {
  const extras = {};
  if (sound.noise) extras.noiseFreq = sound.noise;
  if (sound.pan !== PAN_CENTER) extras.pan = sound.pan;
  if (sound.fine) extras.fine = sound.fine;
  return phaseExtras(extras, macro, step, stepStart, trigger);
}
export function phaseExtras(extras, macro, step, stepStart, trigger) {
  if (trigger && macro.resetPhase) extras.phaseSet = 0;
  if (stepStart && macro.phase) {
    const value = macro.phase[step];
    if (!columnRelative(macro, 'phase', step)) extras.phaseSet = value;
    else if (value) {if (extras.phaseSet !== undefined) extras.phaseSet = value; else extras.phaseAdd = value;}
  }
  return extras;
}

// More steps than its lists have: the last value goes on. Shared lists grow for all their macros.
const LISTS = ['pitches', 'duties', 'volumes', 'relative', 'noiseFreq', 'noiseOn', ...Object.values(MACRO_COLUMNS).flatMap(({values, relative}) => [values, relative])];
export function lengthenMacro(macro, steps = macroEnd(macro)) {
  for (const name of new Set(LISTS)) {const list = macro[name]; if (Array.isArray(list)) while (list.length < steps) list.push(list.at(-1));}
  return macro;
}

// Left and right level. The center is full on both sides, so songs without pan sound as before.
export const panGains = (pan = PAN_CENTER) => [pan > 0 ? (127 - pan) / 127 : 1, pan < 0 ? (127 + pan) / 127 : 1];
export const panMono = pan => {const [left, right] = panGains(pan); return (left + right) / 2;};

export function columnsValid(macro) {
  const list = (value, check) => {if(value===undefined)return true;if(!Array.isArray(value)||value.length<Math.max(STEPS,macroEnd(macro))||value.length>MOST_STEPS)return false;for(const n of value)if(!check(n))return false;return true;};
  return Object.values(MACRO_COLUMNS).every(({values, relative}) => list(macro[relative], v => typeof v === 'boolean')
    && list(macro[values], v => Number.isInteger(v) && v >= 0 && v <= 255)) && list(macro.noiseOn, v => typeof v === 'boolean');
}
// The optional fields worth keeping. The old noiseFreq, duties and volumes themselves are handled as always.
export function keptColumns(macro) {
  const kept = {};
  for (const field of ['duty', 'volume', 'noise', 'pan', 'fine']) {
    const {relative} = MACRO_COLUMNS[field];
    if (macro[relative]?.some(Boolean)) kept[relative] = [...macro[relative]];
  }
  if (macro.noise && (kept.noiseRelative || macro.noiseOn?.some(Boolean) || macro.noise.some(Boolean))) {
    kept.noise = [...macro.noise];
    kept.noiseOn = macro.noiseOn ? [...macro.noiseOn] : blank([macro], false);
  } else delete kept.noiseRelative;
  if (macro.pan && (kept.panRelative || macro.pan.some(v => v !== PAN_CENTER))) kept.pan = [...macro.pan];
  else delete kept.panRelative;
  if (macro.fine && (kept.fineRelative || macro.fine.some(Boolean))) kept.fine = [...macro.fine];
  else delete kept.fineRelative;
  if (macro.phase?.some(Boolean) || macro.phaseRelative?.some(v => !v)) {
    kept.phase = macro.phase ? [...macro.phase] : blank([macro], 0);
    if (macro.phaseRelative?.some(v => !v)) kept.phaseRelative = [...macro.phaseRelative];
  }
  return kept;
}

// ---- Editing ----
export const hasSign = (macro, field, step) => Boolean(MACRO_COLUMNS[field].signed || (columnRelative(macro, field, step) && !MACRO_COLUMNS[field].scale));
export const showColumn = (macro, field, step) => {
  const value = columnValue(macro, field, step);
  return hasSign(macro, field, step) ? (signed(value) < 0 ? '' : '+') + signed(value) : String(value);
};
export function parseColumn(macro, field, step, value) {
  if (!hasSign(macro, field, step)) return value >= 0 && value <= 255 ? value : null;
  return value >= (MACRO_COLUMNS[field].least ?? -128) && value <= 127 ? value & 255 : null;
}
// users: every macro that shares this column, so that links survive a column's first use.
export function writeColumn(users, field, step, value) {
  if (field === 'noise') newNoise(users);
  const {values, plain} = MACRO_COLUMNS[field], list = users[0][values] ?? blank(users, plain);
  list[step] = value;
  for (const macro of users) macro[values] = list;
}
export function writeColumnMode(users, field, steps, relative) {
  if (field === 'noise') newNoise(users);
  const column = MACRO_COLUMNS[field], modes = users[0][column.relative] ?? blank(users, Boolean(column.relativeByDefault));
  for (const step of steps) {
    if (modes[step] === relative) continue;
    modes[step] = relative;
    // An offset makes no sense as a value and the other way round. Volume, pan and fine read the same in both.
    if (!column.scale && !column.signed) writeColumn(users, field, step, relative ? 0 : column.abs);
    if (field === 'noise') users[0].noiseOn[step] = relative;   // REL: as it was before. ABS starts switched off
  }
  if (!users[0][column.values]) writeColumn(users, field, 0, column.plain);
  for (const macro of users) macro[column.relative] = modes;
}
// A release that goes on from any note: same pitch, tone, noise and place, only fading.
export function makeContinuing(macro) {
  const on = () => Array.from({length: STEPS}, () => true), zero = () => Array(STEPS).fill(0);
  const fade = [255, 186, 136, 99, 72, 53, 38, 28, 20, 15, 11, 8, 5, 3, 1, 0];
  Object.assign(macro, {loopstart: fade.length - 1, loopend: fade.length, pitches: zero(), relative: on(), duties: zero(), dutyRelative: on(),
    volumes: Array.from({length: STEPS}, (_, i) => fade[i] ?? 0), volumeRelative: on(), noise: zero(), noiseOn: on(), noiseRelative: on(), pan: zero(), panRelative: on(), fine: zero(), fineRelative: on()});
  return macro;
}
