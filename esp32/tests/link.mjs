// The page's dist/board-link.mjs against the player's own link.c, files.c and LittleFS (link.c here). Needs gcc.
import assert from 'node:assert/strict';
import {execFileSync, spawn} from 'node:child_process';
import {mkdtempSync, readFileSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os'; import {dirname, join} from 'node:path'; import {fileURLToPath} from 'node:url';
import {builtInSongs} from '../../esp8266/tools/songs-to-c.mjs';
import {songFile} from '../../dist/song-data.mjs';
import {BoardLink, BoardRefused, boardPath, LINK_KEY} from '../../dist/board-link.mjs';

const here = dirname(fileURLToPath(import.meta.url)), shared = join(here, '../../esp8266/src'), dir = mkdtempSync(join(tmpdir(), 'link-')), program = join(dir, 'link');
execFileSync(process.env.CC || 'gcc', ['-O1', '-g', '-fsanitize=undefined', '-fno-sanitize-recover', '-std=gnu11', '-Wall', '-Wextra', '-Wno-int-to-pointer-cast', '-DESP32=1', '-DSTEREO=0', '-DLFS_NO_MALLOC', '-DLFS_NO_DEBUG', '-DLFS_NO_WARN', '-DLFS_NO_ERROR',
  '-I' + join(here, '../src'), '-I' + shared, join(here, 'link.c'), join(shared, 'files.c'), join(shared, 'esptb.c'), join(shared, 'littlefs/lfs.c'), join(shared, 'littlefs/lfs_util.c'), '-o', program]);
import {PIN_CHIPS, pinSlots, pinTrouble, withPins} from '../../dist/board-pins.mjs';
const table = readFileSync(join(here, '../boot/partitions.bin')), START = 0x291000, SIZE = 0x400000;
const flash = fill => {const f = Buffer.alloc(SIZE, 255); table.copy(f, 0x8000); if (fill) f.fill(0x5A, START); return f;};
const image = join(dir, 'flash.bin');

// A board with this flash. `spoil(bytes, toBoard)` may damage or lose what is on the line.
function board(contents, {spoil = b => b, power} = {}) {
  if (contents) writeFileSync(image, contents);
  const child = spawn(program, [image, ...(power === undefined ? [] : [String(power)])], {stdio: ['pipe', 'pipe', 'inherit']});
  const line = {write: async b => {const s = spoil(Buffer.from(b), true); if (s?.length && child.stdin.writable) child.stdin.write(s);}, onbytes() {}};
  let text = ''; child.stdin.on('error', () => {});
  child.stdout.on('data', b => {text += b.toString('latin1'); const s = spoil(b, false); if (s?.length) line.onbytes(s);});
  const link = new BoardLink(line, {patience: .15}), left = new Promise(r => child.on('exit', r));
  return {link, left, text: () => text, async off() {child.stdin.end(); return left;},
    async said(pattern) {for (let i = 0; i < 100; i++) {const m = text.match(pattern); if (m) return m; await new Promise(r => setTimeout(r, 50));} throw new Error('not said: ' + pattern + '\n' + text.slice(-300));}};
}
const songs = await builtInSongs(), by = name => songFile(songs.find(s => s.name.startsWith(name))), names = l => l.map(s => s.path);
const big = by('Overture for a Small Fox'), small = by('Plainland'), other = by('Afterglow');

// A blank area: prepare it, fill it, change it.
let b = board(flash());
let info = await b.link.start();
assert.deepEqual({...info, used: 0}, {version: 1, sides: 1, state: 'blank', output: 'pdm', stereo: false, room: 0x18000, base: START, bytes: SIZE - START, used: 0, builtIn: 0, chip: 'ESP32'});
await assert.rejects(b.link.save('/x.esptb', small), BoardRefused);
await b.link.format(); assert.equal(b.link.info.state, 'songs'); assert.deepEqual(await b.link.list(), []);
const steps = [];
await b.link.save('/b.esptb', big, p => steps.push(p)); assert.equal(steps.at(-1), 1);
await b.link.save('/a.esptb', small); await b.link.save('/songs/c.esptb', other);
const u32=n=>Uint8Array.of(n,n>>>8,n>>>16,n>>>24);
await b.link.ask('o',u32(small.length));await assert.rejects(b.link.ask('s',new TextEncoder().encode('/partial.esptb')),BoardRefused);
await assert.rejects(b.link.ask('d',Uint8Array.of(4,0,0,0,9)),BoardRefused);
assert.deepEqual((await b.link.list()).map(s => [s.path, s.title, s.bytes]), [['/a.esptb', 'Plainland', small.length], ['/b.esptb', 'Overture for a Small Fox', big.length], ['/songs/c.esptb', 'Afterglow', other.length]]);
await b.link.save('/a.esptb', other);                                       // in place of the old one
assert.equal((await b.link.list())[0].title, 'Afterglow');
await b.link.finish('/b.esptb'); await b.said(/\[1 3 Overture for a Small Fox\]/);

// Again: remove, play without saving, and things that must not work.
await b.link.start(); await b.link.remove('/a.esptb'); assert.deepEqual(names(await b.link.list()), ['/b.esptb', '/songs/c.esptb']);
for (const path of ['/a.esptb', '/../x.esptb', '/x/y.esptb', '/x.txt', 'x.esptb', '/songs/', '/', '', '/.esptb', '/' + 'y'.repeat(140) + '.esptb']) await assert.rejects(b.link.remove(path), BoardRefused, path);
for (const path of ['/x.txt', '/x/y.esptb', '/.esptb', '/.hidden.esptb']) await assert.rejects(b.link.save(path, small), BoardRefused, path);
const broken = small.slice(); broken[300] ^= 1; await assert.rejects(b.link.save('/broken.esptb', broken), BoardRefused);
await assert.rejects(b.link.save('/huge.esptb', new Uint8Array(0x18004)), /too big/);
await assert.rejects(b.link.play(small), BoardRefused);                    // files changed: the player must look again first
await b.link.finish(); await b.said(/\[1 2 Overture for a Small Fox\][^[]*$/);
await b.link.start(); assert.equal((await b.link.list()).length, 2); await b.link.finish(); await b.said(/\[0 2 -\]/);      // only looked: the music goes on
await b.link.start(); await b.link.play(small); await b.said(/\[2 2 Plainland\]/);
await b.link.start(); await b.said(/\[0 2 -\][^[]*$/s);                      // the page went away: 3 s later the player goes on
await b.off();

// The songs are in the flash after power-up, and nothing but the song area has changed.
const after = readFileSync(image), before = flash(); assert.equal(Buffer.compare(after.subarray(0, START), before.subarray(0, START)), 0);
b = board(); await b.said(/LittleFS at 2628 KB[^]*b\.esptb: ok[^]*c\.esptb: ok/); await b.off();

// Something else is in the area: only `format` may touch it.
b = board(flash(true)); info = await b.link.start(); assert.equal(info.state, 'other');
await assert.rejects(b.link.save('/x.esptb', small), BoardRefused); await assert.rejects(b.link.remove('/x.esptb'), BoardRefused); await b.link.finish(); await b.off();
assert.equal(Buffer.compare(readFileSync(image), flash(true)), 0);
const foreignLayout=flash();foreignLayout.writeUInt32LE(0x16e000,0x8000+5*32+8);
b=board(foreignLayout);assert.equal((await b.link.start()).state,'none');await assert.rejects(b.link.format(),BoardRefused);await b.off();
assert.deepEqual(readFileSync(image),foreignLayout);
// No partition for songs.
const none = flash(); none.fill(255, 0x8000, 0x9000); b = board(none); assert.equal((await b.link.start()).state, 'none'); await assert.rejects(b.link.format(), BoardRefused); await b.link.play(other); await b.said(/\[2 0 Afterglow\]/); await b.off();

// Full: the song that does not fit is refused, and all the others stay.
b = board(flash()); await b.link.start(); await b.link.format();
let n = 0; for (;; n++) {try {await b.link.save('/' + String(n).padStart(2, '0') + '.esptb', big);} catch (error) {assert(error instanceof BoardRefused); break;}}
assert(n >= 24, n + ' songs fit'); let list = await b.link.list(); assert.equal(list.length, n); assert(list.every(s => s.bytes === big.length));
await b.link.remove('/00.esptb'); await b.link.save('/again.esptb', big); await b.link.finish(); await b.said(new RegExp('\\[1 ' + n + ' ')); await b.off();

// A bad line: a tenth of all packets damaged or lost, both ways.
let seed = 7; const chance = () => (seed = seed * 1103515245 + 12345 & 0x7fffffff) / 0x7fffffff;
b = board(flash(), {spoil(x) {if (x.length < 2) return x; if (chance() < .05) return null; if (chance() < .05) {x = Buffer.from(x); x[Math.floor(chance() * x.length)] ^= 1 << Math.floor(chance() * 8);} return x;}});
await b.link.start(); await b.link.format(); await b.link.save('/a.esptb', other); await b.link.save('/b.esptb', small);
assert.deepEqual((await b.link.list()).map(s => s.bytes), [other.length, small.length]); await b.link.finish('/a.esptb'); await b.off();
b = board(); await b.said(/a\.esptb: ok[^]*b\.esptb: ok/); await b.off();

// Pins: over the line, and in a firmware file. The page and the player agree on what is possible.
b = board(flash()); await b.said(/Audio on GPIO25 and 26\.\r\nGPIO0 \(BOOT\): tap/); await b.link.start();
let pins = await b.link.pins(); assert.deepEqual(pins, {now: PIN_CHIPS.esp32.usual, usual: PIN_CHIPS.esp32.usual, usable: PIN_CHIPS.esp32.usable});
let agreed = [0, 0];
for (let i = 0; i < 400; i++) {
  const any = () => [undefined, null, ...Array(12).fill(0).map(() => Math.floor(chance() * 40))][Math.floor(chance() * 14)], wanted = Object.fromEntries(['sound', 'sound2', 'button', 'led', ...(chance() < .5 ? ['sda', 'scl'] : [])].map(k => [k, any()]).filter(([, v]) => v !== undefined));
  const trouble = pinTrouble('esp32', wanted), taken = await b.link.ask('w', pinSlots(wanted)).then(() => true, () => false); assert.equal(taken, !trouble, JSON.stringify(wanted) + ' ' + trouble); ++agreed[+taken];
}
assert(agreed[0] > 50 && agreed[1] > 15, agreed.join());
await assert.rejects(b.link.setPins(pinSlots({sound: 6})), BoardRefused); b.link.open = true;
await b.link.setPins(pinSlots({sound: 32, sound2: null, sda: 4, scl: 0, led: null})); assert.equal(await b.left, 4);
b = board(); await b.said(/Audio on GPIO32\.\r\nGPIO0/); await b.link.start(); assert.deepEqual((await b.link.pins()).now, [32, 255, 27, 27, 14, 0, 255, 1, 4, 0]); await b.link.setPins(pinSlots({})); await b.left;
b = board(); await b.said(/GPIO25 and 26/); await b.off();
const whole = flash(); whole[0x10000] = whole[0x1000] = 0xE9; whole.writeUInt16LE(0,0x1000c); whole.writeUInt16LE(0,0x100c); b = board(Buffer.from(withPins(whole, {sound: 5, sound2: 18, button: 4}))); await b.said(/Audio on GPIO5 and 18\.\r\nGPIO4: tap/); await b.off();
assert.throws(()=>withPins(whole,{sound:5},{chip:'esp32c3'}),/another ESP32 chip/);
for(const offset of [0x9200,0xa000]){
  const occupied=Buffer.from(whole);occupied[offset]=0x11;
  assert.throws(()=>withPins(occupied,{sound:5}),/Something else/);
  b=board(occupied);await b.link.start();await assert.rejects(b.link.setPins(pinSlots({sound:5})),BoardRefused);await b.off();
  assert.deepEqual(readFileSync(image),occupied);
}
const badNvs=Buffer.from(whole);badNvs[0x8003]=0x99;
b=board(badNvs);await b.link.start();await assert.rejects(b.link.setPins(pinSlots({sound:5})),BoardRefused);await b.off();
assert.deepEqual(readFileSync(image),badNvs);
const foreign = flash(); foreign.fill(0, 0x9000, 0x9100); b = board(foreign); await b.said(/GPIO25 and 26/); await b.link.start(); await assert.rejects(b.link.setPins(pinSlots({sound: 5})), BoardRefused); await b.off();

// The cable is pulled at any moment while a song is replaced: the old one or the new one is there, whole.
b = board(flash()); await b.link.start(); await b.link.format(); await b.link.save('/a.esptb', small); await b.link.save('/z.esptb', small); await b.off();
const start = readFileSync(image); let old = 0, fresh = 0;
for (let power = 0; ; power += power < 12 ? 1 : 37) {
  b = board(start, {power}); await b.link.start(); let done = false; const save = b.link.save('/a.esptb', other).then(() => {done = true;}, () => {});
  const code = await Promise.race([b.left, save.then(() => 'saved')]); if (code === 'saved') {await b.off(); assert(done); break;}
  assert.equal(code, 3); b = board(); await b.link.start(); list = await b.link.list();
  assert.deepEqual(names(list), ['/a.esptb', '/z.esptb'], 'after ' + power + ' changes'); if (list[0].bytes === small.length) ++old; else {assert.equal(list[0].bytes, other.length); ++fresh;}
  await b.link.save('/new.esptb', small); await b.link.finish('/a.esptb'); await b.said(/\[1 3 (Plainland|Afterglow)\]/); await b.off();
}
assert(old > 5);
for (const [title, path] of [['Paws Around You', '/Paws Around You.esptb'], ['Rainy Café v2', '/Rainy Cafe v2.esptb'], ['../a/b:c', '/a b c.esptb'], ['🦊', '/song.esptb'], ['x'.repeat(200), '/' + 'x'.repeat(60) + '.esptb']]) assert.equal(boardPath(title), path);
assert.equal(LINK_KEY, 0x10);
console.log(`board link: ${n} big songs fit, cable pulled ${old + fresh} times (${old} old, ${fresh} new song), all good`);
process.exit(0);
