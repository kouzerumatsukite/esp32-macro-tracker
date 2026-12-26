#!/usr/bin/env node
// Pack tracker songs into one flash image for the ESP8266 player.
//   node esp8266/tools/songs-to-c.mjs OUT_DIR                   every built-in example
//   node esp8266/tools/songs-to-c.mjs OUT_DIR a.json b.json     your own exported songs
// SIDES=1 in front: for a player with one output, where panned voices are quieter than on two.
// Everything is made of 32-bit words, because the ESP8266 can only read
// flash 32 bits at a time without raising an exception.
import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {projectFromJSON, songPatternEnd, macroDivisor, engineHz, engineHzMilli, voiceCount, defaultSongOrder,
  transportTimeline, projectGroove, slotTiming, BYTE_FRAMES_PER_ROW, MIN_EFFECTIVE_PITCH, MAX_EFFECTIVE_PITCH, DEFAULT_FRAMES_PER_ROW, DEFAULT_TEMPO,
  newClock, advanceSong, noiseFrequency} from '../../dist/engine.mjs';
import {columnRelative, columnValue, noiseSwitch, usesNoise, panGains, panMono} from '../../dist/macro-columns.mjs';
import {flattenLanes} from '../../dist/song-slots.mjs';

export const SAMPLE_RATE = 160e6 / (4 * 13 * 64); // I2S bit clock 160 MHz / 52, 64 bits per audio sample
export const EMPTY_ROWS = 0x80000000;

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
  const macros = song.macros.map(m => ({
    data: add(Array.from({length: m.loopend}, (_, i) =>
      m.pitches[i] | m.duties[i] << 8 | (m.volumes?.[i] ?? 255) << 16 | Number(m.relative[i]) << 24
      | Number(columnRelative(m, 'duty', i)) << 25 | Number(columnRelative(m, 'volume', i)) << 26 | Number(columnRelative(m, 'noise', i)) << 27 | Number(noiseSwitch(m, i)) << 28)),
    span: m.loopstart | m.loopend << 16, divisor: macroDivisor(m) | (m.resetPhase ? 256 : 0),
    noise: usesNoise(m) ?
      add(Array.from({length: Math.ceil(m.loopend/4)},(_,i)=>(
        columnValue(m,'noise',i*4) | columnValue(m,'noise',i*4+1)<<8 | columnValue(m,'noise',i*4+2)<<16 | columnValue(m,'noise',i*4+3)<<24
      ))) : null,
    extra: m.pan || m.phase || m.fine ? add(Array.from({length: m.loopend}, (_, i) => columnValue(m, 'pan', i) | columnValue(m, 'phase', i) << 8
      | Number(columnRelative(m, 'pan', i)) << 16 | Number(!columnRelative(m, 'phase', i)) << 17 | Number(columnRelative(m, 'fine', i)) << 18 | columnValue(m, 'fine', i) << 24)) : null
  }));
  const used = new Set(order);
  const patterns = song.patterns.map((pattern, index) => {
    if (!used.has(index)) return {data: 0, rows: 0};
    const rows = songPatternEnd(pattern), list = [];
    let empty = 0;
    const flush = () => {if (empty) list.push(EMPTY_ROWS | empty); empty = 0;};
    for (let r = 0; r < rows; r++) {
      const events = [];
      pattern.rows[r].forEach((cell, voice) => {
        if (!cell) return;
        const hasBase = cell.base != null, hasMacro = cell.macro != null, hasVolume = cell.volume != null;
        if (!hasBase && !hasMacro && !hasVolume) return;
        events.push((cell.base ?? 0) | (cell.macro ?? 0) << 8 | (cell.volume ?? 0) << 16
          | hasBase << 20 | hasMacro << 21 | hasVolume << 22 | voice << 24);
      });
      if (!events.length) {empty++; continue;}
      flush();
      events[events.length - 1] |= 1 << 28; // last event of this row
      list.push(...events);
    }
    flush();
    return {data: add(list), rows};
  });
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
  return {song, words, macros, patterns, order, orderAt, grooveAt, grooveSize, slotGroovesAt, level: songLevel(song, sides)};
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
    for (const s of frame.voices) if (s && s.duty && (s.duty!==255||s.noiseFreq) && s.volume) {
      const a = gain * s.volume / 255, [left, right] = sides === 1 ? [panMono(s.pan), panMono(s.pan)] : panGains(s.pan), d = s.duty / 255 * (s.noiseFreq ? .5 : 1);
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
    out += '\n// ' + p.song.name + '\nstatic const uint32_t data_' + i + '[] FLASH = {\n' + dump(p.words) + '\n};\n'
      + 'static const PackedMacro macros_' + i + '[] FLASH = {\n' + dump(p.macros.map(m => '{data_' + i + ' + ' + m.data + ', ' + m.span + 'u, ' + m.divisor + ', ' + (m.noise===null ? '0' : 'data_'+i+' + '+m.noise) + ', ' + (m.extra===null ? '0' : 'data_'+i+' + '+m.extra) + '}'), 4) + '\n};\n'
      + 'static const PackedPattern patterns_' + i + '[] FLASH = {\n' + dump(p.patterns.map(q => '{data_' + i + ' + ' + q.data + ', ' + q.rows + '}'), 5) + '\n};\n';
  });
  out += '\nconst Song songs[] FLASH = {\n' + packed.map((p, i) =>
    '  {' + [c(p.song.name), 'macros_' + i, 'patterns_' + i, 'data_' + i + ' + ' + p.orderAt, p.order.length, voiceCount(p.song),
      engineHzMilli(engineHz(p.song)), projectGroove(p.song)[0], p.song.tempo ?? DEFAULT_TEMPO,
      Math.round(transportTimeline({...p.song, playMode: 'song'}).ticks / engineHz(p.song)), p.level.unit,p.grooveAt===null?'0':'data_'+i+' + '+p.grooveAt,p.grooveSize,'data_'+i,p.slotGroovesAt===null?'0':'data_'+i+' + '+p.slotGroovesAt].join(', ') + '}').join(',\n')
    + '\n};\nconst uint32_t song_count = ' + packed.length + ';\n';
  return {out, packed};
}

if (process.argv[1] && resolve(process.argv[1]) === new URL(import.meta.url).pathname) {
  const [outDir, ...files] = process.argv.slice(2);
  if (!outDir) {console.error('usage: songs-to-c.mjs OUT_DIR [song.json ...]'); process.exit(1);}
  const list = files.length ? files.map(f => JSON.parse(readFileSync(f, 'utf8'))) : await builtInSongs();
  const {out, packed} = songsToC(list, Number(process.env.SIDES ?? 2));
  mkdirSync(outDir, {recursive: true});
  writeFileSync(outDir + '/songs.c', out);
  let total = 0;
  packed.forEach((p, i) => {
    const bytes = p.words.length * 4 + p.macros.length * 20 + p.patterns.length * 8;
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
