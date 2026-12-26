// FamiTracker modules (.ftm: 2A03, VRC6 and MMC5) as Macro Tracker projects. See docs/famitracker-import.md.
//
// The module is played the way FamiTracker's driver does, one tick at a time: periods, instrument sequences,
// slides, vibrato, fine pitch, delays and cuts. Each event starts a macro that holds what the channel does from
// there on, so rows, notes and the volume column stay where they were written. Pitch keeps the chip's own tuning.
// PWM has no triangle or saw: the triangle becomes a square, the saw a narrow pulse, about as loud as they were.
import {projectFromJSON, NOISE_TOP} from './engine.mjs';

const KINDS = ['2A03', '2A03', 'TRI', 'NOISE', 'DPCM', 'VRC6', 'VRC6', 'SAW', 'MMC5', 'MMC5'];
const LABELS = {'2A03': 'pulse', MMC5: 'pulse', VRC6: 'pulse', SAW: 'saw', TRI: 'triangle', NOISE: 'noise'};
const [SPEED, JUMP, SKIP, HALT, EVOL, PORTA, PORTA_OFF, SWEEP_UP, SWEEP_DOWN, ARPEGGIO, VIBRATO, TREMOLO, PITCH, DELAY, DAC, UP, DOWN, DUTY, OFFSET, SLIDE_UP, SLIDE_DOWN, VOLUME_SLIDE, CUT, RETRIGGER, DELAYED_VOLUME]
  = Array.from({length: 25}, (_, i) => i + 1);
const LETTERS = {[EVOL]: 'Exx', [SWEEP_UP]: 'Hxx', [SWEEP_DOWN]: 'Ixx'};
const DPCM_ONLY = new Set([DAC, OFFSET, RETRIGGER]);
const VOL = 0, ARP = 1, PIT = 2, HIP = 3, DUT = 4, RELEASE = 13, NOTE_OFF = 14, EMPTY = 64;
const mod = (n, m) => (n % m + m) % m, clamp = (n, low, high) => Math.max(low, Math.min(high, n));
const even = n => {const f = Math.floor(n), d = n - f; return d > .5 || d === .5 && f % 2 ? f + 1 : f;};   // halves go to the even side

// ---- The file ----
const MAGIC = ['FamiTracker Module', 'Dn-FamiTracker Module'];
const latin = bytes => String.fromCharCode(...bytes);
export const isFamiTracker = bytes => MAGIC.some(text => latin(bytes.subarray(0, text.length)) === text);
const BLOCKS = {PARAMS: 6, HEADER: 3, INSTRUMENTS: 6, SEQUENCES: 6, SEQUENCES_VRC6: 6, FRAMES: 3, PATTERNS: 5};
class Reader {
  constructor(bytes, name) {this.bytes = bytes; this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length); this.p = 0; this.name = name;}
  need(n) {if (n < 0 || this.p + n > this.bytes.length) throw new Error('This FamiTracker module is damaged' + (this.name ? ' in ' + this.name : '') + '.');}
  byte() {this.need(1); return this.bytes[this.p++];}
  signed() {this.need(1); return this.view.getInt8(this.p++);}
  int() {this.need(4); this.p += 4; return this.view.getInt32(this.p - 4, true);}
  take(n) {this.need(n); this.p += n; return this.bytes.subarray(this.p - n, this.p);}
  text() {const start = this.p; while (this.byte()); return latin(this.bytes.subarray(start, this.p - 1));}
  get left() {return this.bytes.length - this.p;}
}
export function readFamiTracker(bytes) {
  if (!isFamiTracker(bytes)) throw new Error('This is not a FamiTracker module.');
  const file = new Reader(bytes), blocks = {};
  file.p = MAGIC.find(text => latin(bytes.subarray(0, text.length)) === text).length + 4;
  while (file.left >= 24 && latin(bytes.subarray(file.p, file.p + 3)) !== 'END') {
    const name = latin(file.take(16)).replace(/\0[^]*$/, ''), version = file.int();
    blocks[name] = {version, data: file.take(file.int())};
  }
  const open = (name, optional) => {
    const block = blocks[name];
    if (!block) {if (optional) return null; throw new Error('This FamiTracker module has no ' + name + ' block.');}
    if (block.version !== BLOCKS[name]) throw new Error('This module was saved by another version of FamiTracker (' + name + ' ' + block.version + '). Only files like those of FamiTracker 0.4.6 can be opened.');
    return new Reader(block.data, name);
  };
  const m = {}, params = open('PARAMS'), chips = params.byte();
  const other = [[2, 'VRC7'], [4, 'FDS'], [16, 'N163'], [32, 'S5B']].filter(([bit]) => chips & bit).map(([, name]) => name);
  if (other.length) throw new Error('This module uses ' + other.join(' and ') + '. Only 2A03, VRC6 and MMC5 can be converted so far.');
  const count = params.int();
  m.pal = params.int() === 1; m.rate = params.int() || (m.pal ? 50 : 60);
  m.newVibrato = params.int() === 1; params.int(); params.int(); m.split = params.int();
  if (count < 5 || count > KINDS.length || m.rate < 12 || m.rate > 1920) throw new Error('This FamiTracker module has settings that make no sense.');
  const info = blocks.INFO?.data ?? new Uint8Array(96), string = i => latin(info.subarray(i * 32, i * 32 + 32)).replace(/\0[^]*$/, '').trim();
  m.title = string(0); m.artist = string(1); m.copyright = string(2);

  const header = open('HEADER'), songs = header.byte() + 1;
  m.songs = Array.from({length: songs}, () => ({name: header.text().trim(), columns: [], patterns: new Map()}));
  m.channels = Array.from({length: count}, () => {const id = header.byte(); for (const song of m.songs) song.columns.push(header.byte() + 1); return id;});
  if (m.channels.some(id => id >= KINDS.length)) throw new Error('This module has channels that can not be converted.');

  const sequences = new Map();
  for (const [name, chip] of [['SEQUENCES', '2A03'], ['SEQUENCES_VRC6', 'VRC6']]) {
    const r = open(name, true); if (!r) continue;
    const list = Array.from({length: r.int()}, () => {
      const index = r.int(), kind = r.int(), size = r.byte(), loop = r.int(), s = {loop, items: Array.from({length: size}, () => r.signed())};
      sequences.set(chip + index + '/' + kind, s); return s;
    });
    for (const s of list) {s.release = r.int(); s.setting = r.int();}
  }
  m.instruments = new Map();
  const r = open('INSTRUMENTS');
  for (let n = r.int(); n > 0; n--) {
    const index = r.int(), type = r.byte(), chip = {1: '2A03', 2: 'VRC6'}[type];
    if (!chip) throw new Error('Instrument ' + index + ' is for a chip that can not be converted.');
    const flags = Array.from({length: r.int()}, () => [r.byte(), r.byte()]);
    if (type === 1) r.take(288);                                       // which DPCM sample each key plays
    const name = latin(r.take(r.int())).trim();
    m.instruments.set(index, {chip, name, sequences: flags.map(([on, s], kind) => on ? sequences.get(chip + s + '/' + kind) ?? null : null)});
  }
  const f = open('FRAMES');
  for (const song of m.songs) {
    const frames = f.int(); Object.assign(song, {speed: f.int(), tempo: f.int(), rows: f.int()});
    if (song.rows < 1 || song.rows > 256 || frames < 1 || frames > 256) throw new Error('This FamiTracker module is damaged in FRAMES.');
    song.frames = Array.from({length: frames}, () => [...f.take(count)]);
  }
  const p = open('PATTERNS');
  while (p.left) {
    const song = m.songs[p.int()], channel = p.int(), index = p.int(), rows = new Map();
    for (let n = p.int(); n > 0; n--) {
      const row = p.int(), [note, octave, inst, vol] = p.take(4), fx = Array.from({length: song?.columns[channel] ?? 1}, () => [p.byte(), p.byte()]);
      rows.set(row, {note, octave, inst, vol, fx: fx.filter(e => e[0])});
    }
    song?.patterns.set(channel + '/' + index, rows);
  }
  return m;
}
const cellAt = (song, frame, channel, row) => song.patterns.get(channel + '/' + song.frames[frame][channel])?.get(row);

// ---- The driver ----
const DEPTH = [1, 1.5, 2.5, 4, 5, 7, 10, 12, 14, 17, 22, 30, 44, 64, 96, 128], OLD_DEPTH = [1, 1, 2, 3, 4, 7, 8, 15, 16, 31, 32, 63, 64, 127, 128, 255];
class Channel {
  constructor(m, kind) {
    Object.assign(this, {m, kind, note: 0, period: 0, gate: false, released: false, volume: 15 << 3, inst: 0, instVolume: 15, duty: 0, defaultDuty: 0, fine: 0x80,
      effect: 0, speed: 0, target: 0, arp: 0, arpStep: 0, vibSpeed: 0, vibDepth: 0, vibPhase: 0, tremSpeed: 0, tremDepth: 0, tremPhase: 0,
      slide: 0, cut: 0, delay: 0, delayed: null, volumeDelay: 0, newVolume: 0, sequences: [], at: [-1, -1, -1, -1, -1], fixed: false});
  }
  copy() {const c = Object.assign(Object.create(Channel.prototype), this); c.sequences = [...this.sequences]; c.at = [...this.at]; return c;}
  key() {
    return [this.note, this.period, +this.gate, +this.released, this.volume, this.instVolume, this.duty, this.fine, this.effect, this.speed, this.target, this.effect === ARPEGGIO ? this.arp + ':' + this.arpStep : 0,
      this.vibSpeed, this.vibDepth, this.vibSpeed && this.vibDepth ? this.vibPhase : 0, this.tremSpeed, this.tremDepth, this.tremSpeed ? this.tremPhase : 0,
      this.slide, this.cut, this.delay, this.volumeDelay, this.at].join();
  }
  get instrument() {return this.m.instruments.get(this.inst);}
  of(note) {
    if (this.kind === 'NOISE') return mod(note, 16) | 0x100;
    return even(this.m.cpu / ((this.kind === 'SAW' ? 14 : 16) * 32.7032 * 2 ** (clamp(note, 0, 95) / 12))) - 1;
  }
  slideTo(effect, param) {
    this.speed = ((param & 0xF0) >> 3) + 1; this.effect = effect;
    this.note += effect === SLIDE_UP ? param & 15 : -(param & 15); this.target = this.of(this.note);
  }
  row(cell) {
    if (this.delay) {this.delay = 0; this.play(this.delayed);}         // a new row overtakes a waiting note
    const wait = cell.fx.find(([e, p]) => e === DELAY && p)?.[1];
    if (wait) {this.delay = wait + 1; this.delayed = {...cell, fx: cell.fx.filter(e => e[0] !== DELAY)};} else this.play(cell);
  }
  play(cell) {
    const {note} = cell, trigger = note > 0 && note < 13; let post = null;
    if (note) this.cut = 0;
    for (const [e, p] of cell.fx) {
      if (e === PORTA) {this.speed = p; this.effect = p ? PORTA : 0; if (!p) this.target = 0;}
      else if (e === UP || e === DOWN) {this.speed = p; this.effect = p ? e : 0;}
      else if (e === ARPEGGIO) {this.arp = p; this.effect = p ? ARPEGGIO : 0; if (!p) this.period = this.of(this.note);}
      else if (e === VIBRATO) {this.vibSpeed = p >> 4; this.vibDepth = p & 15; if (!p) this.vibPhase = this.m.newVibrato ? 0 : 48;}
      else if (e === TREMOLO) {this.tremSpeed = p >> 4; this.tremDepth = p & 15; if (!p) this.tremPhase = 0;}
      else if (e === PITCH) this.fine = p;
      else if (e === DUTY) this.defaultDuty = this.duty = p;
      else if (e === SLIDE_UP || e === SLIDE_DOWN) {post = [e, p]; this.slideTo(e, p);}
      else if (e === VOLUME_SLIDE) this.slide = p;
      else if (e === CUT) this.cut = p + 1;
      else if (e === DELAYED_VOLUME && p >> 4 && p & 15) {this.volumeDelay = (p >> 4) + 1; this.newVolume = (p & 15) << 3;}
    }
    if (cell.vol < 16) this.volume = cell.vol << 3;
    const old = this.inst;
    if (note < 13 && cell.inst < EMPTY) this.inst = cell.inst;
    if (note === NOTE_OFF) this.gate = false;
    else if (note === RELEASE) {
      if (!this.released) {this.released = true; this.sequences.forEach((s, k) => {if (s && s.release >= 0) this.at[k] = s.release;});}
    } else if (trigger) {
      this.note = cell.octave * 12 + note - 1; const period = this.of(this.note);
      if (this.effect === PORTA && this.speed && this.period) this.target = period; else this.period = period;
      this.gate = true; this.released = false; this.duty = this.defaultDuty;
    }
    if (trigger || this.inst !== old) {
      for (let k = 0; k < 5; k++) {
        const s = this.instrument?.sequences[k] ?? null;
        if (trigger || s !== (this.sequences[k] ?? null)) {this.sequences[k] = s; this.at[k] = s?.items.length ? 0 : -1;}
      }
      if (trigger) this.instVolume = 15;
    }
    if (trigger) {
      if (post) {this.note = cell.octave * 12 + note - 1; this.slideTo(...post);}
      else if (this.effect === SLIDE_UP || this.effect === SLIDE_DOWN) this.effect = 0;
    }
  }
  tick() {
    if (this.delay && !--this.delay) this.play(this.delayed);
    if (this.cut && !--this.cut) this.gate = false;
    if (this.volumeDelay && !--this.volumeDelay) this.volume = this.newVolume;
    this.volume = clamp(clamp(this.volume - (this.slide & 15), 0, 127) + (this.slide >> 4), 0, 127);
    this.vibPhase = this.vibPhase + this.vibSpeed & 63; this.tremPhase = this.tremPhase + this.tremSpeed & 63; this.fixed = false;
    const e = this.effect;
    if (e === ARPEGGIO) {
      this.period = this.of(this.note + [0, this.arp >> 4, this.arp & 15][this.arpStep]);
      this.arpStep = this.arpStep === 1 && !(this.arp & 15) ? 0 : (this.arpStep + 1) % 3;
    } else if (e === PORTA && this.speed && this.target || (e === SLIDE_UP || e === SLIDE_DOWN) && this.speed) {
      this.period += clamp(this.target - this.period, -this.speed, this.speed);
      if (e !== PORTA && this.period === this.target) this.effect = this.speed = this.target = 0;
    } else if (e === UP) this.period -= this.speed;
    else if (e === DOWN) this.period += this.speed;
    for (let k = 0; k < 5; k++) this.step(k);
    return this.out();
  }
  step(k) {
    let i = this.at[k]; if (i < 0) return;
    const s = this.sequences[k], size = s.items.length;
    if (i >= size) {                                                   // the tick after the last item
      if (k === ARP && s.setting === 1) this.period = this.of(this.note);
      this.at[k] = -1; return;
    }
    const v = s.items[i];
    if (k === VOL) this.instVolume = v;
    else if (k === ARP) {
      if (s.setting === 1) {this.period = this.of(v); this.fixed = true;}
      else if (s.setting === 2) {this.note += v; this.period = this.of(this.note);}
      else this.period = this.of(this.note + v);
    } else if (k === PIT) this.period += v;
    else if (k === HIP) this.period += v << 4;
    else {
      const chip = this.instrument?.chip;
      this.duty = this.kind === 'VRC6' && chip === '2A03' ? [1, 3, 7, 3][v & 3] : (this.kind === '2A03' || this.kind === 'MMC5') && chip === 'VRC6' ? [0, 0, 1, 1, 1, 1, 2, 2][v & 7] : v;
    }
    i++;
    if (i === s.release + 1 && s.release >= 0 || i >= size) {
      if (s.loop >= 0 && s.loop < size && !(this.released && s.release >= 0 && s.loop < s.release)) i = s.loop;
      else if (i < size && !this.released) i--;                        // waits for the release
    }
    this.at[k] = i;
  }
  wave(phase, depth) {
    const quarter = phase >> 4, j = quarter % 2 ? 15 - (phase & 15) : phase & 15;
    return this.m.newVibrato ? Math.trunc(Math.sin(j / 16 * Math.PI / 2) * DEPTH[depth]) : Math.trunc(j * OLD_DEPTH[depth] / 16 + 1);
  }
  vibrato() {
    if (!this.vibSpeed || !this.vibDepth && !this.vibPhase) return 0;
    let v = this.wave(this.vibPhase, this.vibDepth); if (this.vibPhase >> 4 > 1) v = -v;
    return this.m.newVibrato ? v : v + this.wave(15, this.vibDepth) + 1 >> 1;
  }
  // [period, duty, level]: level 0-15, for the saw the step of its accumulator, 0-63.
  out() {
    const volume = this.volume >> 3; let level = 0;
    if (this.gate && volume && this.instVolume) {
      level = this.kind === 'TRI' ? 15 : Math.max(1, Math.floor(this.instVolume * volume / 15));
      if (this.tremSpeed && this.tremDepth && this.kind !== 'TRI') level = Math.max(0, level - (this.wave(this.tremPhase >> 1, this.tremDepth) >> 1));
      if (this.kind === 'SAW' && level && !(this.sequences[VOL]?.setting === 1 && this.instrument?.chip === 'VRC6')) level = Math.min(level, 15) << 1 | (this.duty & 1) << 5;
    }
    if (this.kind === 'NOISE') return [this.period & 15 ^ 15, this.duty & 1, level];
    return [clamp(this.period - this.vibrato() + 0x80 - this.fine, 0, this.kind === 'VRC6' || this.kind === 'SAW' ? 4095 : 2047), this.duty, level];
  }
}

// ---- The order: frames as they play, up to the loop ----
function playOrder(m, song) {
  const order = [], seen = new Map(); let frame = 0, start = 0;
  for (;;) {
    const key = frame + '/' + start;
    if (seen.has(key)) return {order, loop: seen.get(key)};
    seen.set(key, order.length);
    let end = song.rows, next = (frame + 1) % song.frames.length, row = 0, stop = false;
    for (let r = start; r < song.rows; r++) {
      const fx = m.channels.flatMap((_, c) => cellAt(song, frame, c, r)?.fx ?? []), find = e => fx.findLast(x => x[0] === e)?.[1];
      const jump = find(JUMP), skip = find(SKIP); stop = find(HALT) !== undefined;
      if (jump === undefined && skip === undefined && !stop) continue;
      end = r + 1; if (jump !== undefined) next = Math.min(jump, song.frames.length - 1); if (skip < song.rows) row = skip;
      break;
    }
    order.push({frame, start, end}); if (stop) return {order, loop: null};
    if (order.length > 256) throw new Error('This song plays more than 256 frames before it repeats.');
    frame = next; start = row;
  }
}

// ---- What each chip level sounds like as PWM ----
// Two 2A03 pulses together push each other down to about .0086 per step, the VRC6 stays at .0080.
const UNIT = {'2A03': .0083, MMC5: .0083, VRC6: .0083, SAW: .0080}, FULL = .1744 * 1.12;    // FULL is what macro volume 255 stands for
const NOISE_PERIOD = [4, 8, 16, 32, 64, 96, 128, 160, 202, 254, 380, 508, 762, 1016, 2034, 4068];
const NOISE_PAL = [4, 8, 14, 30, 60, 88, 118, 148, 188, 236, 354, 472, 708, 944, 1890, 3778];
// The pulse [duty, height] whose harmonics come closest to the saw of an accumulator step.
const sawPulses = new Map();
function sawPulse(step) {
  if (sawPulses.has(step)) return sawPulses.get(step);
  const harmonics = parts => Array.from({length: 24}, (_, i) => {
    const w = 2 * Math.PI * (i + 1); let re = 0, im = 0;
    for (const [a, b, v] of parts) {re += v * (Math.cos(w * b) - Math.cos(w * a)); im -= v * (Math.sin(w * b) - Math.sin(w * a));}
    return Math.hypot(re, im) / w * 2;
  });
  const wave = []; for (let i = 0, sum = 0; i < 7; i++) {wave.push([i / 7, (i + 1) / 7, (sum >> 3) * UNIT.SAW]); sum = sum + step & 255;}
  const want = harmonics(wave), sum = (list, f) => list.reduce((total, x, i) => total + f(x, i), 0); let best = null;
  for (let d = 26; d < 129; d += 2) {
    const shape = harmonics([[0, d / 255, 1]]), height = sum(want, (w, i) => w * shape[i]) / sum(shape, s => s * s);
    const error = sum(want, (w, i) => Math.abs(w - shape[i] * height) ** 2 * (i + 1) ** .8);
    if (!best || error < best[0]) best = [error, d];
  }
  const power = list => Math.sqrt(sum(list, (h, i) => (h * Math.min(1, (i + 1) / 3)) ** 2)), d = best[1];
  sawPulses.set(step, [d, power(want) / power(harmonics([[0, d / 255, 1]]))]);
  return sawPulses.get(step);
}
// [pitch * 256 + fine as one number, duty, height, noise value or null]
function pwm(m, kind, [period, duty, level]) {
  if (kind === 'NOISE') {
    const rate = m.cpu / (m.pal ? NOISE_PAL : NOISE_PERIOD)[period];
    // The LFSR here runs at 32 kHz at most. Faster noise spreads above hearing, so it gets quieter.
    return [0, 255, level * .1744 / 15 * Math.min(1, Math.sqrt(NOISE_TOP / rate) * 1.05), clamp(even(254 * Math.log(rate / 16) / Math.log(NOISE_TOP / 16)), 0, 254)];
  }
  const f = m.cpu / (({TRI: 32, SAW: 14})[kind] ?? 16) / (period + 1), pitch = clamp(m.grid * even(48 * 256 * Math.log2(f / 32.7032) / m.grid), -128 * 256, 382 * 256);
  if (kind === 'TRI') return [pitch, 128, level ? .103 : 0, null];
  if (kind === 'SAW') return level ? [pitch, ...sawPulse(level), null] : [pitch, 64, 0, null];
  return [pitch, even(255 * (kind === 'VRC6' ? ((duty & 7) + 1) / 16 : [1, 2, 4, 6][duty & 3] / 8)), level * UNIT[kind], null];
}

// ---- Events and their macros. A step is [pitch, duty, volume, fine, noise or null, absolute]. ----
const pitchOf = s => s[0] * 256 + s[3];
const stepAt = ({steps, loop}, k) => steps[k < steps.length ? k : loop + (k - loop) % (steps.length - loop)];
class Bank {
  macros = []; ids = new Map();
  add(steps, loop, name) {
    const tail = steps.slice(loop), text = tail.map(s => s.join());
    for (let n = 1; n <= tail.length; n++) {
      if (tail.length % n || !text.every((t, i) => t === text[i % n])) continue;
      while (loop && steps[loop - 1].join() === steps[loop - 1 + n].join()) loop--;
      steps = steps.slice(0, loop + n); break;
    }
    const key = loop + '|' + steps.join('|');
    if (!this.ids.has(key)) {this.ids.set(key, this.macros.length); this.macros.push({name, loop, steps});}
    return this.ids.get(key);
  }
}
function label(name, kind, out, loop) {
  let text = name + ' · ' + LABELS[kind];
  if (kind === 'NOISE' || kind === 'TRI' || kind === 'SAW') return text;
  const loud = out.filter(s => s[2]), pitches = loud.map(pitchOf), tail = pitches.slice(loop);
  if (new Set(loud.map(s => s[1])).size === 1) text += ' ' + even(loud[0][1] / 2.55) + '%';
  if (new Set(tail).size > 1 && Math.max(...tail) - Math.min(...tail) < 4000) text += ' vibrato'; else if (new Set(pitches).size > 1) text += ' slide';
  if (out[0][2] > Math.max(1, out[loop][2])) text += ' fade';
  return text;
}
function makeEvent(m, ch, cell, voice, bank, force = false) {
  const {kind} = ch, trigger = cell.note > 0 && cell.note < 13, state = ch.copy(), seen = new Map(), steps = [];
  let key;
  while (!seen.has(key = state.key()) && steps.length < 256) {seen.set(key, steps.length); const out = pwm(m, kind, state.tick()); steps.push([...out, state.fixed]);}
  const loop = seen.get(key) ?? steps.length - 1, waiting = ch.delay ? ch.delayed : null;
  let volume = kind === 'NOISE' || kind === 'TRI' ? 15 : ch.volume >> 3;
  if (waiting?.vol < 16) volume = waiting.vol;
  volume ||= 15;
  if (ch.volumeDelay && !(cell.vol < 16)) volume = Math.max(volume, ch.newVolume >> 3);
  // The note as written; a slide or a waiting note is part of the macro.
  const note = waiting && waiting.note > 0 && waiting.note < 13 ? waiting.octave * 12 + waiting.note - 1 : ch.note;
  let base = kind === 'NOISE' ? 48 : Math.max(0, note * 4 - (kind === 'TRI' ? 48 : 0));
  while (base > 255) base -= 48;                                       // written an octave lower, the macro sounds higher
  // The volume column stays as written, unless the sound would need more than a full macro volume.
  volume = Math.min(15, Math.max(volume, Math.ceil(Math.max(...steps.map(s => s[2])) / FULL * 15 - .4)));
  const out = steps.map(([pitch, duty, height, noise, fixed]) => {
    const level = Math.min(255, even(255 * height / FULL * 15 / volume));
    if (!level) return [0, 0, 0, 0, null, false];                      // silent steps carry no pitch
    if (noise !== null) return [0, duty, level, 0, noise, false];
    // Notes that an arpeggio sequence fixes are absolute, so one drum serves every note it is written on.
    let whole = Math.floor((pitch + 128) / 256), fine = pitch - whole * 256;       // -128...+127 is left for fine
    if (fixed && whole < 0) whole = fine = 0;
    if (fixed && whole <= 255) return [whole, duty, level, fine, null, true];
    const offset = whole - base;
    return offset >= -128 && offset <= 127 ? [offset, duty, level, fine, null, false] : [clamp(whole, 0, 255), duty, level, fine, null, true];
  });
  if (!out.some(s => s[2])) {
    if (!voice.sounding && !trigger && !force) return null;
    voice.sounding = false; return {base: trigger ? base : 0, macro: 0, note: trigger || cell.note > 12};
  }
  const name = m.instruments.get(waiting?.inst < EMPTY ? waiting.inst : ch.inst)?.name || 'Instrument';
  const result = {base, macro: bank.add(out, loop, label(name, kind, out, loop)), note: trigger || force};
  if (voice.volume !== volume || cell.vol < 16) voice.volume = result.volume = volume;
  voice.sounding = true; return result;
}
// Fewer macros: events that sound alike for as long as they are heard share one, with resting pitches equal and moving
// ones within `moving` cents. An event without a note whose sound is already playing, at most at another volume, needs none.
function share(patterns, macros, voices, moving) {
  const events = [], open = [], level = []; let tick = 0;
  for (const {rows, frames} of patterns) rows.forEach((row, r) => {
    row.forEach((cell, v) => {
      if (!cell) return;
      if (cell.volume !== undefined) level[v] = cell.volume;
      if (open[v]) open[v].heard = tick - open[v].start;
      events.push(open[v] = {cell, v, start: tick, heard: 0, volume: level[v] ?? 15});
    });
    tick += frames[r];
  });
  for (const e of open) if (e) e.heard = tick - e.start;
  const last = [], kept = events.filter(e => {
    const before = last[e.v], {cell} = e;
    if (before && !cell.note) {
      const a = macros[cell.macro], b = macros[before.cell.macro], since = e.start - before.start; let same = true;
      for (let k = 0; same && k < e.heard; k++) {
        const x = stepAt(a, k), y = stepAt(b, since + k), silent = !x[2] && !y[2];
        const cents = Math.abs(pitchOf(x) - pitchOf(y) + (x[5] ? 0 : (cell.base - before.cell.base) * 256)) * 25 / 256;
        same = x[1] === y[1] && x[4] === y[4] && x[5] === y[5] && (silent || cents <= (pitchOf(x) === pitchOf(stepAt(a, k + 1)) ? 0 : moving) && Math.abs(x[2] * e.volume - y[2] * e.volume) <= 18);
      }
      if (same) {
        if (cell.volume === undefined && e.volume !== before.volume) cell.volume = e.volume;
        cell.macro = cell.base = null; before.volume = e.volume; before.heard = e.start + e.heard - before.start; return false;
      }
    }
    last[e.v] = e; return true;
  });
  const uses = [], longest = [];
  for (const e of kept) {uses[e.cell.macro] = (uses[e.cell.macro] ?? 0) + 1; longest[e.cell.macro] = Math.max(longest[e.cell.macro] ?? 0, Math.min(e.heard, 512));}
  const fits = (a, b, n) => {
    for (let k = 0; k < n; k++) {
      const x = stepAt(a, k), y = stepAt(b, k);
      if (x[1] !== y[1] || Math.abs(x[2] - y[2]) > 1 || x[4] !== y[4] || x[5] !== y[5]) return false;
      const p = pitchOf(x), d = Math.abs(p - pitchOf(y)) * 25 / 256;
      if (d && (d > moving || p === pitchOf(stepAt(a, k + 1)) && p === pitchOf(stepAt(a, Math.max(0, k - 1))))) return false;
    }
    return true;
  };
  const chosen = [], to = new Map([[0, 0]]);
  for (const i of Object.keys(uses).map(Number).sort((a, b) => uses[b] - uses[a] || longest[b] - longest[a] || a - b)) {
    if (!i) continue;
    const match = chosen.find(k => fits(macros[i], macros[k], longest[i])) ?? i;
    to.set(i, match); if (match === i) chosen.push(i);
  }
  const order = [0, ...chosen.sort((a, b) => a - b)], names = new Map();
  for (const e of kept) e.cell.macro = order.indexOf(to.get(e.cell.macro));
  return order.map(i => {
    const {name} = macros[i], n = (names.get(name) ?? 0) + 1; names.set(name, n);
    return {...macros[i], name: name.slice(0, 74) + (n > 1 ? ' ' + n : '')};
  });
}

function convert(m, song, grid, moving) {
  const {order, loop} = playOrder(m, song), notes = new Set(), used = new Set(order.map(o => o.frame));
  const extra = song.frames.map((_, frame) => frame).filter(frame => !used.has(frame) && m.channels.some((_, c) => song.patterns.get(c + '/' + song.frames[frame][c])?.size));
  const heard = c => song.frames.some((_, frame) => [...song.patterns.get(c + '/' + song.frames[frame][c])?.values() ?? []].some(x => x.note > 0 && x.note < 13));
  m = {...m, grid, cpu: m.pal ? 1662607 : 1789773};
  const ids = m.channels.map((_, c) => c).filter(c => heard(c) && (KINDS[m.channels[c]] !== 'DPCM' || !notes.add('DPCM samples were left out')));
  if (!ids.length) throw new Error('This song has no notes that can be converted.');
  const channels = ids.map(c => new Channel(m, KINDS[m.channels[c]])), voices = ids.map(() => ({sounding: false})), bank = new Bank();
  bank.add([[0, 0, 0, 0, null, false]], 0, 'Silence');
  // Tempo 0 (0CC and Dn) switches the tempo off: a row is as many ticks as the speed says, and Fxx is always a speed.
  const free = !song.tempo;
  let speed = song.speed, tempo = song.tempo || 2.5 * m.rate, debt = 0;
  const patterns = [...order, ...extra.map(frame => ({frame, start: 0, end: song.rows, extra: true}))].map(({frame, start, end, extra}, number) => {
    const rows = [], frames = [], speeds = [], hex = frame.toString(16).toUpperCase().padStart(2, '0');
    for (const v of voices) v.volume = undefined;                      // every pattern states its volumes
    for (let r = start; r < end; r++) {
      const cells = m.channels.map((_, c) => cellAt(song, frame, c, r));
      for (const cell of cells) for (const [e, p] of cell?.fx ?? []) {
        if (e === SPEED && p) {if (free || p < m.split) speed = p; else {tempo = p; debt = 0;}}
        else if (LETTERS[e]) notes.add('the effect ' + LETTERS[e] + ' was ignored');
        else if (e > DELAYED_VOLUME) notes.add('an effect of a newer FamiTracker was ignored');
        else if (DPCM_ONLY.has(e)) notes.add('DPCM effects were ignored');
      }
      // speed * 2.5 * rate / tempo ticks per row, with the remainder carried on
      const ideal = speed * 2.5 * m.rate, length = Math.max(1, Math.ceil((ideal - debt) / tempo)); debt += length * tempo - ideal;
      frames.push(length); speeds.push(speed + '/' + tempo);
      rows.push(ids.map((c, v) => {
        const cell = cells[c], filled = cell && (cell.note || cell.inst < EMPTY || cell.vol < 16 || cell.fx.length);
        if (!filled && !(r === start && number === loop)) return null;   // the loop starts from a known state
        if (filled) channels[v].row(cell);
        return makeEvent(m, channels[v], filled ? cell : {note: 0, inst: EMPTY, vol: 16, fx: []}, voices[v], bank, !filled);
      }));
      for (const ch of channels) for (let i = 0; i < length; i++) ch.tick();
    }
    return {name: 'Frame ' + hex + (extra ? ' (not in the song)' : ''), rows, frames, speeds, extra};
  });
  if (extra.length) notes.add(extra.length === 1 ? 'one frame that the song never reaches is kept as an extra pattern' : extra.length + ' frames that the song never reaches are kept as extra patterns');
  const macros = share(patterns, bank.macros, ids.length, moving);
  return {patterns, macros, loop, count: order.length, voices: ids.length, notes: [...notes], ticks: patterns.slice(0, order.length).reduce((n, p) => n + p.frames.reduce((a, b) => a + b), 0)};
}

// The project of one song, and what was left out in words.
export function famiTrackerProject(m, number = 0) {
  const song = m.songs[number]; let result, first;
  for (const [grid, moving] of [[32, 20], [64, 25], [64, 40], [128, 60], [256, 100]]) {
    result = convert(m, song, grid, moving); first ??= result.macros.length;
    if (result.macros.length <= 256) break;
  }
  const {patterns, macros, loop, count, notes} = result;
  if (macros.length > 256) throw new Error('This song needs ' + first + ' different macros, and a project holds 256.');
  if (first !== macros.length && first > 256) notes.push('small pitch differences were rounded to stay within 256 macros');
  const playing = patterns.slice(0, count), steady = playing.every(p => new Set(p.speeds).size === 1), tempos = new Set(patterns.flatMap(p => p.speeds.map(s => Number(s.split('/')[1]))));
  const tempo = [...tempos][0], simple = steady && tempos.size === 1 && m.rate === 60 && tempo >= 32 && tempo <= 255;
  const speeds = playing.map(p => Number(p.speeds[0].split('/')[0])), often = speeds.toSorted((a, b) => speeds.filter(s => s === b).length - speeds.filter(s => s === a).length || speeds.indexOf(a) - speeds.indexOf(b))[0];
  const groove = simple ? often : Math.max(1, Math.round(result.ticks / playing.reduce((n, p) => n + p.rows.length, 0)));
  const fill = (list, value) => [...list, ...Array(256 - list.length).fill(value)];
  const clean = cell => !cell || cell.macro === null && cell.volume === undefined ? null : {base: cell.base, macro: cell.macro, ...(cell.volume === undefined ? {} : {volume: cell.volume})};
  const title = (m.title || 'FamiTracker song') + (m.songs.length > 1 ? ' · ' + (song.name || 'Song ' + (number + 1)) : '');
  const project = projectFromJSON({
    schema: 1, noiseTop: NOISE_TOP, voiceCount: result.voices, timingHz: m.rate, framesPerRow: groove, groove: [groove], tempo: simple ? tempo : 150, autoMacro: true,
    name: title.slice(0, 80), ...(m.artist ? {artist: m.artist} : {}), subtitle: ((m.artist ? 'By ' + m.artist + ' · ' : '') + 'from FamiTracker').slice(0, 120),
    macros: macros.map(({name, steps, loop}) => ({name, loopstart: loop, loopend: steps.length, rate: 1, releaseMacro: null,
      pitches: fill(steps.map(s => s[0] & 255), 0), relative: fill(steps.map(s => !s[5]), true), duties: fill(steps.map(s => s[1]), 0), volumes: fill(steps.map(s => s[2]), 255),
      ...(steps.some(s => s[4] !== null) ? {noiseFreq: fill(steps.map(s => s[4] === null ? 0 : s[4] + 1), 0)} : {}), ...(steps.some(s => s[3]) ? {fine: fill(steps.map(s => s[3] & 255), 0)} : {})})),
    patterns: patterns.map(p => ({name: p.name, loop: true, loopstart: 0, loopend: p.rows.length, ...(simple ? {} : {frames: p.frames}), rows: p.rows.map(row => row.map(clean))})),
    playMode: 'song', songLoop: loop !== null, songLoopStart: loop ?? 0, songOrder: playing.map((_, i) => i),
    ...(simple && speeds.some(s => s !== often) ? {songSlots: speeds.map(s => s === often ? null : {groove: [s]})} : {})
  });
  return {project, notes};
}
