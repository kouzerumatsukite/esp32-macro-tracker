// The mixer: how loud each voice is, where it stands, and what it is called. It comes after everything else, so
// macros and patterns stay as they are, and a voice without settings costs nothing.
// project.mixer has one entry per voice: null, or {name, volume, pan} with only what is not at its default.
//   volume: 0 to 200 percent, 100 = as written      pan: -127 (left) to +127 (right), added to the pan of the macro
import {PAN_CENTER} from './macro-columns.mjs';
export const MIX_MAX = 200, MIX_FULL = 100, MIX_NAME = 16;
const whole = (n, min, max) => Number.isInteger(n) && n >= min && n <= max;
const tidy = ({name = '', volume = MIX_FULL, pan = PAN_CENTER}) => {
  const entry = {...(name.trim() ? {name: name.trim()} : {}), ...(volume !== MIX_FULL ? {volume} : {}), ...(pan !== PAN_CENTER ? {pan} : {})};
  return Object.keys(entry).length ? entry : null;
};
export const mixOf = (project, voice) => ({name: '', volume: MIX_FULL, pan: PAN_CENTER, ...project?.mixer?.[voice]});
export const mixGain = (project, voice) => (project?.mixer?.[voice]?.volume ?? MIX_FULL) / MIX_FULL;
export const mixPan = (pan, own) => own ? Math.max(-127, Math.min(127, (pan ?? PAN_CENTER) + own)) : pan;
export const hasMix = project => Boolean(project?.mixer?.some(entry => entry && (entry.volume !== undefined || entry.pan !== undefined)));
// What a project file says, checked; undefined if nothing is set.
export function mixerFromJSON(raw, voices) {
  if (raw == null) return undefined;
  if (!Array.isArray(raw) || raw.length > voices || !raw.every(entry => entry === null || entry && typeof entry === 'object' && !Array.isArray(entry)
    && (entry.name === undefined || typeof entry.name === 'string' && entry.name.length <= MIX_NAME)
    && (entry.volume === undefined || whole(entry.volume, 0, MIX_MAX)) && (entry.pan === undefined || whole(entry.pan, -127, 127)))) {
    throw new Error('The mixer needs a volume of 0–' + MIX_MAX + ' %, a pan of −127 to +127 and a name of up to ' + MIX_NAME + ' characters per voice.');
  }
  const list = Array.from({length: voices}, (_, v) => raw[v] ? tidy(raw[v]) : null);
  return list.some(Boolean) ? list : undefined;
}
// Change one voice. A mixer with nothing set leaves the project.
export function setMix(project, voice, change, voices) {
  const list = Array.from({length: voices}, (_, v) => project.mixer?.[v] ?? null);
  list[voice] = tidy({...mixOf(project, voice), ...change});
  if (list.some(Boolean)) project.mixer = list; else delete project.mixer;
  return project;
}
// The voices of one tick with the mixer's pan. Volume is left to whoever mixes them.
export const panned = (samples, project) => project?.mixer?.some(entry => entry?.pan)
  ? samples.map((sample, v) => sample && project.mixer[v]?.pan ? {...sample, pan: mixPan(sample.pan, project.mixer[v].pan)} : sample) : samples;
export const decibels = percent => percent ? (20 * Math.log10(percent / MIX_FULL)).toFixed(1).replace('-', '−').replace(/^(?=[^−0])/, '+') + ' dB' : '−∞ dB';
