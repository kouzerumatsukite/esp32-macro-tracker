// A song as the chip player reads it: squeezed into 32-bit words, because the ESP8266 can read flash only
// 32 bits at a time. docs/song-data.md. Used by the .esptb export and by esp8266/tools.
import {projectFromJSON, songPatternEnd, macroDivisor, engineHz, engineHzMilli, voiceCount, defaultSongOrder,
  transportTimeline, projectGroove, slotTiming, withoutKeys, BYTE_FRAMES_PER_ROW, DEFAULT_TEMPO, newClock, advanceSong} from './engine.mjs';
import {packCurve, noteTokens, packNotes} from './squeeze.mjs';
import {columnRelative, columnValue, noiseSwitch, usesNoise, panGains, panMono} from './macro-columns.mjs';
import {flattenLanes} from './song-slots.mjs';
import {hasMix, mixOf, mixGain, panned} from './mixer.mjs';

// What a column is where a macro does not mention it: flags (pitch is REL), pitch, duty, volume, noise, pan, phase, fine.
export const COLUMN_DEFAULTS = [1, 0, 128, 255, 0, 0, 0, 0];

export function packSong(raw, sides = 2) {
  // Voices that play their own sequence are written out per slot, so the player only knows patterns.
  const song = withoutKeys(flattenLanes(projectFromJSON(structuredClone(raw)))); // releases and cuts are ordinary triggers on the chip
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
      if (!places.has(key)) {places.set(key, curves.length); for(const b of bytes)curves.push(b);}
      fields.push({at: places.get(key)});
    });
    return [Math.log2(macroDivisor(m)) | (m.resetPhase ? 8 : 0), present, moving, ...fields];
  });
  const wide=curves.length>65536||records.length>256;
  const used = new Set(order), streams = [], shape = new Map();        // equal patterns are stored once
  const patterns = song.patterns.map((pattern, index) => {
    if (!used.has(index)) return {stream: null, rows: 0};
    const rows = songPatternEnd(pattern), tokens = noteTokens(pattern.rows.slice(0, rows),wide), key = tokens.join('|');
    if (!shape.has(key)) {shape.set(key, streams.length); streams.push(tokens);}
    return {stream: shape.get(key), rows};
  });
  const notes = packNotes(streams), bytes = [], macros = [];
  for (const record of records) {macros.push(bytes.length); for (const field of record) if (typeof field === 'number') bytes.push(field); else bytes.push(field.at & 255, field.at >> 8 & 255,...(wide?[field.at>>16]:[]));}
  if(bytes.length>65536)throw new Error(song.name+': macro records exceed 64 KiB chip table.');
  const curvesAt = bytes.length, notesAt = curvesAt + curves.length;
  if(notesAt+notes.bytes.length>0xffffff)throw new Error(song.name+': packed chip stream exceeds 24-bit offsets.');
  for(const list of [curves,notes.bytes])for(const b of list)bytes.push(b);
  while (bytes.length % 4) bytes.push(0);
  const orderAt = add(order);
  const groove=projectGroove(song), grooveCount=groove.length>1?groove.length:0;
  const addGroove=list=>add(Array.from({length:Math.ceil(list.length/4)},(_,i)=>{
    let word=0;for(let j=0;j<4;j++)word|=((list[i*4+j]??1)-1)<<(j*8);return word>>>0;
  }));
  // Lists with rows longer than 256 frames take two bytes each, marked by a bit of their own.
  const long=list=>list.some(n=>n>BYTE_FRAMES_PER_ROW);
  const addRows=list=>long(list)?add(Array.from({length:Math.ceil(list.length/2)},(_,i)=>(list[i*2]-1|(list[i*2+1]??1)-1<<16)>>>0)):addGroove(list);
  const addTiming=list=>addRows(list)|long(list)<<23;
  const grooveAt=grooveCount?addRows(groove):null, grooveSize=grooveCount|(grooveCount&&long(groove))<<16;
  const slotGrooves=order.map((_,slot)=>{const own=slotTiming(song,slot);return own?(addTiming(own)+1|own.length-1<<24)>>>0:0;});
  const slotGroovesAt=slotGrooves.some(Boolean)?add(slotGrooves):null;
  // Tables of positions in the bytes: two 16-bit halves per word for the macros, one word per pattern with its rows.
  const macrosAt=add(Array.from({length:Math.ceil(macros.length/2)},(_,i)=>macros[i*2]|(macros[i*2+1]??0)<<16));
  const patternsAt=add(patterns.map(q=>(q.stream===null?0:notesAt+notes.starts[q.stream])|Math.max(0,q.rows-1)<<24));
  const mixAt=hasMix(song)?add(Array.from({length:voiceCount(song)},(_,v)=>(Math.round(mixGain(song,v)*256)|(mixOf(song,v).pan&255)<<16)>>>0)):null;
  const bytesAt=words.length;for(let i=0;i<bytes.length;i+=4)words.push((bytes[i]|bytes[i+1]<<8|bytes[i+2]<<16|bytes[i+3]<<24)>>>0);
  // This exact loudness analysis walks every engine tick and retains two RMS lists.
  // Bound it explicitly for expert projects, rather than freezing/out-of-memory.
  if(transportTimeline({...song,playMode:'song'}).ticks>4_000_000)throw new Error('Chip export exceeds 4 million engine ticks for exact loudness analysis. Split the song; the editable project is unchanged.');
  const levels=songLevels(song);
  return {song, words, wide, macrosAt, patternsAt, bytesAt, curvesAt, notesAt, order, orderAt, grooveAt, grooveSize, slotGroovesAt, mixAt, level: levels[sides - 1], levels,
    size: words.length*4, parts: {macros: curvesAt+macros.length*2, curves: curves.length, notes: notes.bytes.length}};
}

// Songs differ in level: sixteen voices are mixed lower than four. Bring each one to the same loudness,
// as far as the 1-bit output allows. A pulse of height a and duty d has power a^2 * d * (1 - d) and
// can never exceed a * max(d, 1 - d), so no audio has to be rendered for this.
const LOUDNESS = .15, HEADROOM = .72;
export function songLevels(song) {                                    // for a player with one output, and with two
  const voices = voiceCount(song), once = {...song, songLoop: false}, clock = newClock(voices), rms = [[], []];
  const gain = .12 * Math.min(1, 4 / voices);  // the web tracker's mix
  const peak = [0, 0], gains = Array.from({length: voices}, (_, v) => gain * mixGain(song, v));
  for (;;) {
    const frame = advanceSong(clock, once);
    if (frame.row === null) break;
    const power = [0, 0], reach = [0, 0, 0];                           // the peak of one output, of left and of right
    for (const [v, s] of panned(frame.voices, song).entries()) if (s && s.duty && (s.duty!==255||s.noiseFreq) && s.volume) {
      const a = gains[v] * s.volume / 255, both = panMono(s.pan), [left, right] = panGains(s.pan), d = s.duty / 255 * (s.noiseFreq ? .5 : 1);
      const loud = a * a * d * (1 - d), far = a * Math.max(d, 1 - d);
      power[0] += loud * (both * both + both * both) / 2; power[1] += loud * (left * left + right * right) / 2;
      reach[0] += far * both; reach[1] += far * left; reach[2] += far * right;
    }
    power.forEach((p, i) => {if (p) rms[i].push(Math.sqrt(p));});
    peak[0] = Math.max(peak[0], reach[0]); peak[1] = Math.max(peak[1], reach[1], reach[2]);
  }
  return rms.map((list, i) => {
    list.sort((a, b) => a - b);
    const loud = list[Math.floor(list.length * .9)] ?? 0;
    const boost = loud ? Math.min(LOUDNESS / loud, HEADROOM / peak[i], 6) : 1;
    return {boost, unit: Math.floor(2 ** 26 * gain * boost / 255)};
  });
}

// The numbers the player wants besides the words.
export const songNumbers = p => ({orders: p.order.length, voices: voiceCount(p.song), hzMilli: engineHzMilli(engineHz(p.song)),
  framesPerRow: projectGroove(p.song)[0], tempo: p.song.tempo ?? DEFAULT_TEMPO,
  seconds: Math.round(transportTimeline({...p.song, playMode: 'song'}).ticks / engineHz(p.song))});
// The display's font has the letters of ASCII.
export const chipName = name => name.replace(/[^\x20-\x7e]/g, ch => ({'é': 'e', '’': "'", '–': '-', '—': '-'})[ch] ?? '?');

// ---- Song files (.esptb): the same words behind a header, for a LittleFS partition ----
// Read by esp8266/src/files.c. The version changes when an older player could not play the song.
export const SONG_FILE_MAGIC = 0x54505345, SONG_FILE_VERSION = 2, SONG_FILE_EXTENDED = 3, SONG_FILE_HEADER = 24, SONG_FILE_NONE = 0xFFFFFFFF;
export function songFile(raw) {
  const p = packSong(raw, 2), n = songNumbers(p), name = [...new TextEncoder().encode(chipName(p.song.name))], nameAt = p.words.length;
  const words = [...p.words];
  do words.push([0, 1, 2, 3].reduce((word, i) => word | (name[i] ?? 0) << i * 8, 0) >>> 0); while (name.splice(0, 4).length === 4);   // ends with a zero
  const at = value => value === null ? SONG_FILE_NONE : value;
  const fields = [p.bytesAt, p.macrosAt, p.patternsAt, p.orderAt, p.curvesAt, p.notesAt, n.orders, n.voices, n.hzMilli, n.framesPerRow, n.tempo, n.seconds,
    p.levels[0].unit, p.levels[1].unit, at(p.grooveAt), p.grooveSize, at(p.slotGroovesAt), at(p.mixAt), nameAt, (p.song.macros.length | p.song.patterns.length << 16) >>> 0];
  const extended=p.wide||p.song.macros.some(m=>m.loopend>256);
  if(p.wide)fields[19]=(fields[19]|0x80000000)>>>0;
  const body = [...fields, ...words];
  if((4+body.length)*4>0x100000)throw new Error('Packed song exceeds the 1 MiB playback file limit; keep the editable project or reduce it.');
  const file = Uint32Array.from([SONG_FILE_MAGIC, extended?SONG_FILE_EXTENDED:SONG_FILE_VERSION, 4 + body.length, songFileSum(body), ...body]);
  const bytes = new DataView(new ArrayBuffer(file.length * 4));
  file.forEach((word, i) => bytes.setUint32(i * 4, word, true));
  return new Uint8Array(bytes.buffer);
}
export function songFileSum(words) {
  let sum = 0;
  for (const word of words) sum = (sum << 5 | sum >>> 27) + word >>> 0;
  return sum;
}
