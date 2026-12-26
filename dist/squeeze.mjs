// Song data for the chip player, squeezed. player.c reads it as it plays, so nothing has to be unpacked into RAM.
// The formats are described in docs/song-data.md; the reading side is player.c.
const signed = n => (n + 128 & 255) - 128;
const width = range => 32 - Math.clz32(range);                         // bits for 0...range

// ---- Curves: one column of a macro, from its first step to its loop ----
// After the first value come segments. Header: code << 3 | length.
export const LENGTHS = [0, 1, 2, 4, 8, 16, 32, 64];                    // 0: the next byte holds the length - 1
export const HOLD = 0, RAMP = 1, DELTA = 1, PLAIN = 8, RAW = 16, SMALL = 17, TABLE = 30, END = 31;   // DELTA and PLAIN + bits per step
export const SMALL_STEPS = [[1, -1], [2, -2], [2, -1], [2, -3], [3, -4], [3, -7], [4, -8], [1, 0], [2, 0], [3, 0], [3, -3], [5, -16], [1, -2]];   // [bits, lowest change]
const lengthCode = LENGTHS.reduce((map, n, i) => map.set(n, i), new Map());

function segments(values, from, to) {
  const n = to - from, cost = Array(n + 1).fill(Infinity), how = []; cost[0] = 0;
  for (let i = 0; i < n; i++) {
    let low = 127, high = -128, least = 255, most = 0;
    for (let length = 1; i + length <= n && length <= 256; length++) {
      const k = from + i + length - 1, value = values[k], step = signed(value - values[k - 1]);
      low = Math.min(low, step); high = Math.max(high, step); least = Math.min(least, value); most = Math.max(most, value);
      const head = cost[i] + (lengthCode.has(length) ? 1 : 2), bytes = bits => Math.ceil(length * bits / 8);
      const offer = (extra, code, bits, base, coded) => {if (head + extra < cost[i + length]) {cost[i + length] = head + extra; how[i + length] = {from: i, code, bits, base, coded};}};
      if (!low && !high) {offer(0, HOLD, 0, 0); continue;}
      if (low === high) {offer(1, RAMP, 0, low, true); continue;}
      SMALL_STEPS.forEach(([bits, base], s) => {if (low >= base && high < base + (1 << bits)) offer(bytes(bits), SMALL + s, bits, base);});
      const change = width(high - low), range = width(most - least);
      if (change < 8) offer(1 + bytes(change), DELTA + change, change, low, true);
      if (range < 8) offer(1 + bytes(Math.max(1, range)), PLAIN + Math.max(1, range), Math.max(1, range), least, true); else offer(length, RAW, 8, 0);
    }
  }
  const list = []; for (let i = n; i; i = how[i].from) list.unshift({...how[i], length: i - how[i].from});
  const out = [];
  for (const {from: i, code, bits, base, coded, length} of list) {
    const l = lengthCode.get(length); out.push(code << 3 | (l ?? 0)); if (l === undefined) out.push(length - 1);
    if (coded) out.push(base & 255);
    let word = 0, have = 0;
    if (bits) for (let k = from + i; k < from + i + length; k++) {
      const plain = code > PLAIN && code <= RAW, n = plain ? values[k] - base : signed(values[k] - values[k - 1]) - base;
      word |= n << have; have += bits;
      while (have >= 8) {out.push(word & 255); word >>>= 8; have -= 8;}
    }
    if (have) out.push(word & 255);
  }
  return out;
}
function curve(values, loop) {
  const {length} = values;
  if (loop === length - 1) return [values[0], ...segments(values, 1, length), END << 3];         // the last value stays
  // The loop starts with its second value; the first one is set again by the end code.
  const head = [values[0], ...segments(values, 1, loop + 1)], body = segments(values, loop + 1, length), back = body.length;
  return [...head, ...body, ...(back < 256 ? [END << 3 | 1, values[loop], back] : [END << 3 | 2, values[loop], back & 255, back >> 8])];
}
// The shortest start and period that go on forever like these steps.
function shape(values, loop) {
  const {length} = values; let period = length - loop;
  for (let p = 1; p < period; p++) if (period % p === 0 && values.every((v, i) => i < loop || i + p >= length || v === values[i + p])) {period = p; break;}
  while (loop && values[loop - 1] === values[loop - 1 + period]) loop--;
  return [values.slice(0, loop + period), loop];
}
export function packCurve(list, loopstart) {
  const [values, loop] = shape(list, loopstart);
  if (values.length === 1) return {constant: values[0]};
  let best = curve(values, loop);
  const table = [...new Set(values)].sort((a, b) => a - b);
  if (table.length <= 64) {
    const [first, ...rest] = curve(values.map(v => table.indexOf(v)), loop), other = [first, TABLE << 3, table.length, ...table, ...rest];
    if (other.length < best.length) best = other;
  }
  return {bytes: best};
}

// ---- Notes ----
// One byte per event: what follows << 5 | last of its row << 4 | voice. A macro, base or volume that the voice already has
// in this pattern is left out. Kind 7 is a run of empty rows, or "play n events from there", which never points at another one.
export const TRIGGER_ALL = 0, TRIGGER = 1, AGAIN_BASE_VOLUME = 2, AGAIN_BASE = 3, AGAIN = 4, BASE = 5, VOLUME = 6, OTHER = 7;
export const LONG_REST = 30, BORROW = 31;
export function noteTokens(rows) {
  const tokens = [], known = []; let empty = 0;
  const rest = () => {for (; empty; empty -= Math.min(empty, 256)) tokens.push(empty < LONG_REST ? [OTHER << 5 | empty] : [OTHER << 5 | LONG_REST, Math.min(empty, 256) - 1]);};
  for (const row of rows) {
    const events = [];
    row.forEach((cell, voice) => {
      if (!cell) return;
      const v = known[voice] ??= {}, volume = cell.volume != null && cell.volume !== v.volume ? cell.volume : null;
      if (cell.volume != null) v.volume = cell.volume;
      if (cell.macro != null) {
        const base = cell.base ?? 0, again = v.macro === cell.macro;
        if (!again) events.push(volume === null ? [TRIGGER << 5 | voice, cell.macro, base] : [TRIGGER_ALL << 5 | voice, cell.macro, base, volume]);
        else if (volume !== null) events.push([AGAIN_BASE_VOLUME << 5 | voice, base, volume]);
        else events.push(v.base === base ? [AGAIN << 5 | voice] : [AGAIN_BASE << 5 | voice, base]);
        v.macro = cell.macro; v.base = base;
      } else {
        if (cell.base != null) {events.push([BASE << 5 | voice, cell.base]); if (v.macro !== undefined) v.base = cell.base;}
        if (volume !== null) events.push([VOLUME << 5 | voice, volume]);
      }
    });
    if (!events.length) {empty++; continue;}
    rest(); events.at(-1)[0] |= 16; tokens.push(...events);
  }
  rest(); return tokens;
}
// All patterns of a song as one stream: {bytes, starts}. Phrases that were written out before are borrowed.
export function packNotes(patterns) {
  const bytes = [], starts = [], plain = [], places = new Map(), text = t => t.join();     // plain: [token text, where, last in its stretch]
  for (const tokens of patterns) {
    starts.push(bytes.length);
    const words = tokens.map(text), pair = i => i + 1 < words.length ? words[i] + '|' + words[i + 1] : null;
    let fresh = true;
    for (let i = 0; i < tokens.length;) {
      let best = 0, saved = 0, source = 0; const key = pair(i);
      for (const p of places.get(key) ?? []) {
        let n = 0, size = 0;
        while (i + n < words.length && plain[p + n] && (!n || !plain[p + n].cut) && plain[p + n].text === words[i + n] && n < 256) size += tokens[i + n++].length;
        if (size - 4 > saved && plain[p].at < 65536) {saved = size - 4; best = n; source = plain[p].at;}
      }
      if (best) {bytes.push(OTHER << 5 | BORROW, source & 255, source >> 8, best - 1); i += best; fresh = true; continue;}
      const here = plain.length; plain.push({text: words[i], at: bytes.length, cut: fresh}); fresh = false;
      // Found again only once both tokens of the pair are written out side by side.
      const before = plain[here - 1];
      if (before && !plain[here].cut) {const k = before.text + '|' + words[i]; if (!places.has(k)) places.set(k, []); places.get(k).push(here - 1);}
      bytes.push(...tokens[i++]);
    }
  }
  return {bytes, starts};
}
