// The songs on a board, over its serial line: what the player's esp32/src/link.c understands. Format: docs/board-link.md
import {SlipDecoder, slipEncode, crc32} from './player-flash-protocol.mjs';
export const LINK_KEY = 0x10, LINK_VERSION = 1, PIECE = 1024 - 8;
export const AREA = ['none', 'blank', 'songs', 'other'];
const text = new TextEncoder(), read = new TextDecoder();
const word = v => Uint8Array.of(v, v >>> 8, v >>> 16, v >>> 24);
const join = (...parts) => {const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0)); let at = 0; for (const p of parts) {out.set(p, at); at += p.length;} return out;};

export function question(what, number, data = new Uint8Array()) {
  const body = join(Uint8Array.of(what.charCodeAt(0), number), data);
  return slipEncode(join(body, word(crc32(body))));
}
// The data of the answer to that question, or null for anything else on the line. An answer that says no throws.
export function answerTo(packet, what, number) {
  if (packet.length < 7) return null;
  const v = new DataView(packet.buffer, packet.byteOffset, packet.length), n = packet.length - 4;
  if (v.getUint32(n, true) !== crc32(packet.subarray(0, n)) || packet[0] !== (what.charCodeAt(0) | 0x80) || packet[1] !== number) return null;
  if (packet[2]) throw new BoardRefused(what);
  return packet.subarray(3, n);
}
const REFUSED = {o: 'The song is too big for this chip’s memory.', d: 'The board did not take the data.', s: 'The board could not save the song. Is its song area full?',
  p: 'The board could not play the song.', x: 'The board could not remove the song.', f: 'The board could not prepare its song area.', w: 'The board does not take these pins.'};
export class BoardRefused extends Error {constructor(what) {super(REFUSED[what] ?? 'The board said no.'); this.name = 'BoardRefused';}}

// A file name in the board's own form: "/Title.esptb". Titles that a file name cannot have lose those characters.
export function boardPath(title) {
  const name = title.normalize('NFKD').replace(/[^\x20-\x7e]/g, '').replace(/[\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ').replace(/^[ .]+/, '').slice(0, 60).trim() || 'song';
  return '/' + name + '.esptb';
}

// `line`: {write(bytes), onbytes} - Web Serial in the page, a pipe in the tests.
export class BoardLink {
  constructor(line, {sleep = ms => new Promise(r => setTimeout(r, ms)), now = () => Date.now(), patience = 1} = {}) {
    this.line = line; this.sleep = sleep; this.now = now; this.patience = patience; this.number = Math.floor(Math.random() * 256); this.open = false;
    this.decoder = new SlipDecoder(); this.waiting = null; this.busy = Promise.resolve();
    line.onbytes = bytes => {for (const packet of this.decoder.push(bytes)) this.waiting?.(packet);};
  }
  // One question, repeated until the answer is there. The player does nothing twice for the same number.
  async ask(what, data, {wait = 700, tries = 5} = {}) {
    const number = this.number = (this.number + 1) & 255, bytes = question(what, number, data);
    for (let i = 0; i < tries; i++) {
      const packet = await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {this.waiting = null; resolve(null);}, wait * this.patience);
        this.waiting = p => {
          try {const answer = answerTo(p, what, number); if (!answer) return; clearTimeout(timer); this.waiting = null; resolve(answer);}
          catch (error) {clearTimeout(timer); this.waiting = null; reject(error);}
        };
        this.line.write(bytes).catch(error => {clearTimeout(timer); this.waiting = null; reject(error);});
      });
      if (packet) return packet;
    }
    throw new Error('The board does not answer any more.');
  }
  // Asks the player to listen. It may still be starting, and it fades out first.
  async start(ms = 8000) {
    const end = this.now() + ms * this.patience;
    for (;;) {
      await this.line.write(Uint8Array.of(LINK_KEY)); await this.sleep(250 * this.patience);
      try {this.info = this.#hello(await this.ask('h', undefined, {wait: 500, tries: 3})); break;}
      catch (error) {if (this.now() > end) throw new Error('No answer. Does the board run a player that knows this page, and is no other program using its port?');}
    }
    if (this.info.version !== LINK_VERSION) throw new Error('This player speaks another version. Please flash the current one.');
    this.open = true;
    return this.info;
  }
  #hello(b) {
    const v = new DataView(b.buffer, b.byteOffset, b.length), end = b.indexOf(0, 24);
    return {version: b[0], sides: b[1], state: AREA[b[2]] ?? 'none', output: b[3] & 1 ? 'i2s' : b[3] & 4 ? 'idac' : 'pdm', stereo: !!(b[3] & 2), room: v.getUint32(4, true), base: v.getUint32(8, true), bytes: v.getUint32(12, true), used: v.getUint32(16, true), builtIn: v.getUint32(20, true), chip: read.decode(b.subarray(24, end))};
  }
  async refresh() {return this.info = this.#hello(await this.ask('h', undefined, {wait: 3000}));}
  async list() {
    const songs = [];
    if (this.info.state === 'songs') for (let i = 0; i < 1024; i++) {
      const b = await this.ask('l', word(i));
      if (!b.length) break;
      const at = b.indexOf(0, 4), title = b.indexOf(0, at + 1);
      songs.push({path: read.decode(b.subarray(4, at)), title: read.decode(b.subarray(at + 1, title < 0 ? b.length : title)), bytes: new DataView(b.buffer, b.byteOffset).getUint32(0, true)});
    }
    return songs;
  }
  async #send(song, progress) {
    if (song.length > this.info.room) throw new Error('The song is too big for this chip: ' + Math.ceil(song.length / 1024) + ' KB, it has room for ' + this.info.room / 1024 + ' KB.');
    await this.ask('o', word(song.length));
    for (let at = 0; at < song.length; at += PIECE) {
      await this.ask('d', join(word(at), song.subarray(at, at + PIECE)));
      progress?.(Math.min(song.length, at + PIECE) / song.length);
    }
  }
  async save(path, song, progress) {await this.#send(song, progress); await this.ask('s', text.encode(path), {wait: 30000, tries: 2}); await this.refresh();}
  async play(song, progress) {await this.#send(song, progress); await this.ask('p'); this.open = false;}
  async remove(path) {await this.ask('x', text.encode(path), {wait: 10000, tries: 2}); await this.refresh();}
  async format() {await this.ask('f', text.encode('ERASE'), {wait: 30000, tries: 2}); await this.refresh();}
  async pins() {
    const b = await this.ask('c'), v = new DataView(b.buffer, b.byteOffset), bits = BigInt(v.getUint32(20, true)) | BigInt(v.getUint32(24, true)) << 32n;
    return {now: [...b.subarray(0, 10)], usual: [...b.subarray(10, 20)], usable: Array.from({length: 64}, (_, i) => i).filter(i => bits >> BigInt(i) & 1n)};
  }
  // From pinSlots() of board-pins.mjs. The player starts again with them.
  async setPins(slots) {await this.ask('w', slots, {wait: 5000, tries: 3}); this.open = false; try {await this.ask('r', undefined, {tries: 1});} catch {}}
  // The player goes on, with the song at `path` if there is one. If this gets lost, it goes on by itself after 3 seconds.
  async finish(path = '') {if (!this.open) return; this.open = false; try {await this.ask('q', text.encode(path), {tries: 2});} catch {}}
}
