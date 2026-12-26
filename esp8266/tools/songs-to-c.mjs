#!/usr/bin/env node
// Pack tracker songs into one flash image for the ESP8266 player.
//   node esp8266/tools/songs-to-c.mjs OUT_DIR                   every built-in example
//   node esp8266/tools/songs-to-c.mjs OUT_DIR a.esptm b.esptm    your own exported songs
// SIDES=1 in front: for a player with one output, where panned voices are quieter than on two.
// Everything is made of 32-bit words, because the ESP8266 can only read
// flash 32 bits at a time without raising an exception.
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {projectFromJSON, songPatternEnd, macroDivisor, engineHz, engineHzMilli, voiceCount, defaultSongOrder,
  transportTimeline, projectGroove, slotTiming, BYTE_FRAMES_PER_ROW, MIN_EFFECTIVE_PITCH, MAX_EFFECTIVE_PITCH, DEFAULT_FRAMES_PER_ROW, DEFAULT_TEMPO,
  newClock, advanceSong, noiseFrequency} from '../../dist/engine.mjs';
import {packCurve, noteTokens, packNotes} from './squeeze.mjs';
import {columnRelative, columnValue, noiseSwitch, usesNoise, panGains, panMono} from '../../dist/macro-columns.mjs';
import {flattenLanes} from '../../dist/song-slots.mjs';
import {hasMix, mixOf, mixGain, panned} from '../../dist/mixer.mjs';

export const SAMPLE_RATE = 160e6 / (4 * 13 * 64); // I2S bit clock 160 MHz / 52, 64 bits per audio sample
// What a column is where a macro does not mention it: flags (pitch is REL), pitch, duty, volume, noise, pan, phase, fine.
export const COLUMN_DEFAULTS = [1, 0, 128, 255, 0, 0, 0, 0];

export function packSong(raw, sides = 2) {
  // Voices that play their own sequence are written out per slot, so the player only knows patterns.
  const song = flattenLanes(projectFromJSON(JSON.parse(JSON.stringify(raw))));
  const order = song.songOrder ?? defaultSongOrder(song.patterns);
  const words = [], shared = new Map();
  const add = list => { // identical macro data is stored once
    const key = list.join();
    if (!shared.has(key)) {shared.set(key, words.length); for (const word of list) words.push(word >>> 0);}
    return shared.get(key);
  };
  // Macros: a record each, then their curves, then the notes, all as bytes. See docs/song-data.md.
  const curves = [], places = new Map(), records = song.macros.map(m => {
    const steps = Array.from({length: m.loopend}, (_, i) => i), list = f => steps.map(f);
    let noise = 0;                                                     // a step without noise keeps the last value, which costs nothing
    const columns = [
      list(i => Number(m.relative[i]) | columnRelative(m, 'duty', i) << 1 | columnRelative(m, 'volume', i) << 2 | noiseSwitch(m, i) << 3 | (noiseSwitch(m, i) && columnRelative(m, 'noise', i)) << 4
        | (m.pan && columnRelative(m, 'pan', i)) << 5 | (m.phase && !columnRelative(m, 'phase', i)) << 6 | (m.fine && columnRelative(m, 'fine', i)) << 7),
      list(i => m.pitches[i]), list(i => m.duties[i]), list(i => m.volumes?.[i] ?? 255), list(i => noise = noiseSwitch(m, i) ? columnValue(m, 'noise', i) : noise),
      ...['pan', 'phase', 'fine'].map(field => list(i => m[field] ? columnValue(m, field, i) : 0))];
    let present = 0, moving = 0; const fields = [];
    columns.forEach((values, c) => {
      const {constant, bytes} = packCurve(values, m.loopstart);
      if (constant === COLUMN_DEFAULTS[c]) return;
      present |= 1 << c;
      if (constant !== undefined) return fields.push(constant);
      moving |= 1 << c;
      const key = bytes.join();
      if (!places.has(key)) {places.set(key, curves.length); curves.push(...bytes);}
      fields.push({at: places.get(key)});
    });
    return [Math.log2(macroDivisor(m)) | (m.resetPhase ? 8 : 0), present, moving, ...fields];
  });
  if (curves.length > 65536) throw new Error(song.name + ': more than 64 KB of macro curves.');
  const used = new Set(order), streams = [], shape = new Map();        // equal patterns are stored once
  const patterns = song.patterns.map((pattern, index) => {
    if (!used.has(index)) return {stream: null, rows: 0};
    const rows = songPatternEnd(pattern), tokens = noteTokens(pattern.rows.slice(0, rows)), key = tokens.join('|');
    if (!shape.has(key)) {shape.set(key, streams.length); streams.push(tokens);}
    return {stream: shape.get(key), rows};
  });
  const notes = packNotes(streams), bytes = [], macros = [];
  for (const record of records) {macros.push(bytes.length); for (const field of record) if (typeof field === 'number') bytes.push(field); else bytes.push(field.at & 255, field.at >> 8);}
  const curvesAt = bytes.length, notesAt = curvesAt + curves.length;
  bytes.push(...curves, ...notes.bytes); while (bytes.length % 4) bytes.push(0);
  const orderAt = add(order);
  const groove=projectGroove(song), grooveCount=groove.length>1?groove.length:0;
  const addGroove=list=>add(Array.from({length:Math.ceil(list.length/4)},(_,i)=>{
    let word=0;for(let j=0;j<4;j++)word|=((list[i*4+j]??1)-1)<<(j*8);return word>>>0;
  }));
  // Lists with rows longer than 256 frames take two bytes each, marked by a bit of their own.
  const wide=list=>list.some(n=>n>BYTE_FRAMES_PER_ROW);
  const addRows=list=>wide(list)?add(Array.from({length:Math.ceil(list.length/2)},(_,i)=>(list[i*2]-1|(list[i*2+1]??1)-1<<16)>>>0)):addGroove(list);
  const addTiming=list=>addRows(list)|wide(list)<<23;
  const grooveAt=grooveCount?addRows(groove):null, grooveSize=grooveCount|(grooveCount&&wide(groove))<<16;
  const slotGrooves=order.map((_,slot)=>{const own=slotTiming(song,slot);return own?(addTiming(own)+1|own.length-1<<24)>>>0:0;});
  const slotGroovesAt=slotGrooves.some(Boolean)?add(slotGrooves):null;
  // Tables of positions in the bytes: two 16-bit halves per word for the macros, one word per pattern with its rows.
  const macrosAt=add(Array.from({length:Math.ceil(macros.length/2)},(_,i)=>macros[i*2]|(macros[i*2+1]??0)<<16));
  const patternsAt=add(patterns.map(q=>(q.stream===null?0:notesAt+notes.starts[q.stream])|Math.max(0,q.rows-1)<<24));
  const mixAt=hasMix(song)?add(Array.from({length:voiceCount(song)},(_,v)=>(Math.round(mixGain(song,v)*256)|(mixOf(song,v).pan&255)<<16)>>>0)):null;
  const bytesAt=words.length;for(let i=0;i<bytes.length;i+=4)words.push((bytes[i]|bytes[i+1]<<8|bytes[i+2]<<16|bytes[i+3]<<24)>>>0);
  return {song, words, macrosAt, patternsAt, bytesAt, curvesAt, notesAt, order, orderAt, grooveAt, grooveSize, slotGroovesAt, mixAt, level: songLevel(song, sides),
    size: words.length*4, parts: {macros: curvesAt+macros.length*2, curves: curves.length, notes: notes.bytes.length}};
}

// Songs differ in level: sixteen voices are mixed lower than four. Bring each one to the same loudness,
// as far as the 1-bit output allows. A pulse of height a and duty d has power a^2 * d * (1 - d) and
// can never exceed a * max(d, 1 - d), so no audio has to be rendered for this.
const LOUDNESS = .15, HEADROOM = .72;
export function songLevel(song, sides = 2) {
  const voices = voiceCount(song), once = {...song, songLoop: false}, clock = newClock(voices), rms = [];
  const gain = .12 * Math.min(1, 4 / voices);  // the web tracker's mix
  let peak = 0;
  for (;;) {
    const frame = advanceSong(clock, once);
    if (frame.row === null) break;
    let power = 0, reachLeft = 0, reachRight = 0;
    for (const [v, s] of panned(frame.voices, song).entries()) if (s && s.duty && (s.duty!==255||s.noiseFreq) && s.volume) {
      const a = gain * mixGain(song, v) * s.volume / 255, [left, right] = sides === 1 ? [panMono(s.pan), panMono(s.pan)] : panGains(s.pan), d = s.duty / 255 * (s.noiseFreq ? .5 : 1);
      power += a * a * d * (1 - d) * (left * left + right * right) / 2;
      reachLeft += a * left * Math.max(d, 1 - d); reachRight += a * right * Math.max(d, 1 - d);
    }
    if (power) rms.push(Math.sqrt(power));
    peak = Math.max(peak, reachLeft, reachRight);
  }
  rms.sort((a, b) => a - b);
  const loud = rms[Math.floor(rms.length * .9)] ?? 0;
  const boost = loud ? Math.min(LOUDNESS / loud, HEADROOM / peak, 6) : 1;
  return {boost, unit: Math.floor(2 ** 26 * gain * boost / 255)};
}

const c = value => JSON.stringify(value.replace(/[^\x20-\x7e]/g, ch => ({'é': 'e', '’': "'", '–': '-', '—': '-'})[ch] ?? '?'));
const dump = (list, per = 10) => {
  const lines = [];
  for (let i = 0; i < list.length; i += per) lines.push('  ' + list.slice(i, i + per).join(', '));
  return lines.join(',\n');
};

export function pitchTable() {
  const rows = [];
  for (let pitch = MIN_EFFECTIVE_PITCH; pitch <= MAX_EFFECTIVE_PITCH; pitch++) {
    const inc = Math.round(32.7032 * 2 ** (pitch / 48) / SAMPLE_RATE * 2 ** 32);
    const shift = 16 - Math.clz32(inc);          // inc >> shift is 16 bits wide
    const recip = Math.floor(2 ** 30 / (inc >>> shift));
    rows.push('{' + inc + 'u, ' + (recip | shift << 16) + 'u}');
  }
  return rows;
}

export function songsToC(list, sides = 2) {
  const packed = list.map(song => packSong(song, sides));
  let out = '// Generated by tools/songs-to-c.mjs. Do not edit.\n#include "player.h"\n\n'
    + 'const PitchStep pitch_steps[] FLASH = {\n' + dump(pitchTable(), 6) + '\n};\n'+
      'const uint32_t noise_steps[] FLASH = {\n'+dump(Array.from({length:257},(_,i)=>Math.round(noiseFrequency(i)/SAMPLE_RATE*2**32)+'u'))+'\n};\n';
  packed.forEach((p, i) => {
    out += '\n// ' + p.song.name + '\nstatic const uint32_t data_' + i + '[] FLASH = {\n' + dump(p.words) + '\n};\n';
  });
  out += '\nconst Song songs[] FLASH = {\n' + packed.map((p, i) =>
    '  {' + [c(p.song.name), ...[p.bytesAt, p.macrosAt, p.patternsAt, p.orderAt].map(at => 'data_' + i + ' + ' + at), p.curvesAt, p.notesAt, p.order.length, voiceCount(p.song),
      engineHzMilli(engineHz(p.song)), projectGroove(p.song)[0], p.song.tempo ?? DEFAULT_TEMPO,
      Math.round(transportTimeline({...p.song, playMode: 'song'}).ticks / engineHz(p.song)), p.level.unit,p.grooveAt===null?'0':'data_'+i+' + '+p.grooveAt,p.grooveSize,'data_'+i,p.slotGroovesAt===null?'0':'data_'+i+' + '+p.slotGroovesAt,p.mixAt===null?'0':'data_'+i+' + '+p.mixAt].join(', ') + '}').join(',\n')
    + '\n};\nconst uint32_t song_count = ' + packed.length + ';\n';
  return {out, packed};
}

if (process.argv[1] && resolve(process.argv[1]) === new URL(import.meta.url).pathname) {
  const [outDir, ...files] = process.argv.slice(2);
  if (!outDir) {console.error('usage: songs-to-c.mjs OUT_DIR [song.esptm ...]'); process.exit(1);}
  const list = files.length ? files.map(f => JSON.parse(readFileSync(f, 'utf8'))) : await builtInSongs();
  const {out, packed} = songsToC(list, Number(process.env.SIDES ?? 2));
  mkdirSync(outDir, {recursive: true});
  writeFileSync(outDir + '/songs.c', out);
  let total = 0;
  packed.forEach((p, i) => {
    const bytes = p.size;
    total += bytes;
    console.log(String(i + 1).padStart(3) + '  ' + (bytes / 1024).toFixed(1).padStart(6) + ' KB  x' + p.level.boost.toFixed(1) + '  ' + p.song.name);
  });
  console.log('     ' + (total / 1024).toFixed(1).padStart(6) + ' KB        total');
}

export async function builtInSongs() {
  // Node cannot fetch() file URLs, which some examples use to load their JSON.
  const webFetch = globalThis.fetch;
  globalThis.fetch = async (url, ...rest) => String(url).startsWith('file:')
    ? new Response(readFileSync(new URL(url))) : webFetch(url, ...rest);
  const {examples, uploadedExamples} = await import('../../dist/examples.mjs');
  const list = [];
  for (const entry of [...examples, ...uploadedExamples])
    list.push({...await (entry.create ?? entry.load)(), name: entry.title});
  return list;
}
