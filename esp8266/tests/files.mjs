// Songs from a LittleFS partition: what files.c finds there must be what the tracker packed.
// The partition is made with LittleFS itself, in the block sizes of the Arduino cores. Needs gcc (or set CC).
import assert from 'node:assert/strict';
import {execFileSync, spawnSync} from 'node:child_process';
import {mkdtempSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {builtInSongs, packSong} from '../tools/songs-to-c.mjs';
import {blankMacro,starterProject} from '../../dist/engine.mjs';
import {songFile, songFileSum, songNumbers, chipName, SONG_FILE_HEADER} from '../../dist/song-data.mjs';

const here = dirname(fileURLToPath(import.meta.url)), src = join(here, '../src'), dir = mkdtempSync(join(tmpdir(), 'files-'));
const songs = await builtInSongs(), by = name => songs.find(s => s.name.startsWith(name));
const u32 = bytes => new Uint32Array(bytes.buffer);
const put = (name, bytes) => {const path = join(dir, name); writeFileSync(path, bytes); return path;};

const mixed = structuredClone(by('Peek!')); mixed.mixer = [{name: 'Bell', volume: 60, pan: -90}]; mixed.name = 'Büro — 4 é';
// Synthetic register-only fixtures; duty remains zero. Exercise both extended formats.
const long=starterProject(false);long.name='Long narrow fixture';long.macros=[blankMacro('Long',5000)];long.macros[0].volumes=long.macros[0].volumes.map((_,i)=>i%256);long.macros[0].loopstart=3000;long.patterns[0].rows[0][0]={base:127,macro:0};
const wide=starterProject(false);wide.name='Wide bank fixture';wide.macros=Array.from({length:300},(_,i)=>blankMacro('M'+i,i===299?16384:2));wide.macros[299].volumes=wide.macros[299].volumes.map((_,i)=>(i%7)*30);wide.macros[299].loopstart=16000;wide.patterns[0].rows[0][0]={base:127,macro:299};
const longFile=songFile(long),wideFile=songFile(wide);
assert.equal(u32(longFile)[1],3);assert.equal(u32(longFile)[23]>>>31,0);
assert.equal(u32(wideFile)[1],3);assert.equal(u32(wideFile)[23]>>>31,1);
const list = [['01 overture.esptb', by('Overture for a Small Fox')], ['02 groove.ESPTB', by('Rainy Café v2')], ['03 mixer.esptb', mixed], ['a.esptb', by('Plainland')],
  ['songs/01 first there.esptb', by('Afterglow')],['songs/02 long narrow.esptb',long],['songs/03 wide bank.esptb',wide]];
const args = list.map(([name, song], i) => name + '=' + put(i + '.esptb', songFile(song)));
const old = u32(songFile(by('Plainland'))); old[1] = 99;
const extra = ['b damaged.esptb:x=' + join(dir, '0.esptb'), 'c other version.esptb=' + put('old', old), 'd short.esptb=' + put('short', songFile(by('Plainland')).slice(0, 1000)),
  'e nothing.esptb=' + put('nothing', new Uint8Array(0)), 'f.esptm=' + put('project', JSON.stringify(by('Plainland'))), 'notes.txt=' + put('txt', 'hello'), 'songs/' + 'x'.repeat(150) + '.esptb=' + join(dir, '3.esptb')];
// A checksum is not structural validation: malformed files recompute it deliberately.
const malicious = (name, change,source=by('Plainland')) => {
 const bytes=songFile(source), words=u32(bytes);
 change(words, new DataView(bytes.buffer)); words[3]=songFileSum(words.slice(4));
 return name+'.esptb='+put(name,bytes);
};
const maliciousFiles=[
 malicious('g bad voices', w=>w[11]=17),
 malicious('h zero clock',w=>w[12]=0),
 malicious('i zero tempo',w=>w[14]=0),
 malicious('j bad pointer',w=>w[5]=0xffffffff),
 malicious('k bad order',w=>w[24+w[7]]=256),
 malicious('l no counts',w=>w[23]=0),
 malicious('m invalid note', (w,v)=>{
  const row=w[24+w[6]+w[24+w[7]]]&0xffffff, at=(24+w[4])*4+row;
  v.setUint8(at,0xff);v.setUint16(at+1,row-w[9],true);v.setUint8(at+3,255);
 }),
 malicious('n bad version',w=>w[1]=1),
 malicious('o bad macro offset',w=>w[24+w[5]]|=65535),
 malicious('p overlong name',w=>w[22]=0xffffffff),
 malicious('q wide flag missing',w=>w[23]&=0x7fffffff,wide),
 malicious('r invalid wide index',(w,v)=>{const row=w[24+w[6]+w[24+w[7]]]&0xffffff,at=(24+w[4])*4+row;v.setUint16(at+1,65535,true);},wide),
 malicious('s invalid narrow version',w=>w[1]=2,long),
];
extra.push(...maliciousFiles);
// "Too many" for the ESP8266: more than the 560 KB behind the program.
const big = Array.from({length: 12}, (_, i) => 'z' + String(i).padStart(2, '0') + '.esptb=' + join(dir, '0.esptb'));

const packs = new Map(), pack = song => {if (!packs.has(song)) packs.set(song, packSong(song)); return packs.get(song);};
const seen = (song, sides) => {
  const p = pack(song), n = songNumbers(p), at = v => v ?? -1;
  return {name: chipName(song.name), at: [p.bytesAt, p.macrosAt, p.patternsAt, p.orderAt, at(p.grooveAt), at(p.slotGroovesAt), at(p.mixAt)],
    n: [p.curvesAt, p.notesAt, n.orders, n.voices, n.hzMilli, n.framesPerRow, n.tempo, n.seconds, p.levels[sides - 1].unit, p.grooveSize,Number(p.wide)],
    sum: p.words.reduce((sum, word) => Math.imul(sum, 31) + word >>> 0, 0)};
};
const flags = ['-O1', '-g', '-fsanitize=undefined', '-fno-sanitize-recover', '-std=gnu11', '-Wall', '-Wextra', '-I' + src, '-DTRACKER_SCRATCH_START=0x74000', '-DLFS_NO_MALLOC', '-DLFS_NO_DEBUG', '-DLFS_NO_WARN', '-DLFS_NO_ERROR'];
let checks = 0;
for (const chip of [8266, 32]) for (const sides of [1, 2]) {
  const exe = join(dir, 'files' + chip + sides), board = chip === 32 ? ['-DESP32=1', '-Wno-int-to-pointer-cast', '-I' + join(here, '../../esp32/src')] : [];
  execFileSync(process.env.CC ?? 'gcc', [...flags, ...board, '-DSTEREO=' + (sides - 1), join(here, 'files.c'), join(src, 'files.c'), join(src, 'esptb.c'), join(src, 'littlefs/lfs.c'), join(src, 'littlefs/lfs_util.c'), '-o', exe]);
  const run = (block, base, args, env={}) => {
    const {status, stdout, stderr} = spawnSync(exe, [block, base, ...args], {encoding: 'utf8', env:{...process.env,...env}});
    assert.equal(status, 0, stderr);
    return {log: stderr, ...Object.fromEntries(stdout.trim().split('\n').map(line => {const r = JSON.parse(line); return [r.when, r];}))};
  };
  if(chip===32){
    for(const env of [{TEST_BAD_TABLE:'1'},{TEST_TINY_PARTITION:'1'},{TEST_BAD_CAP:'1'}]){
      const bad=run(4096,0x291000,args,env);
      assert.equal(bad.first.songs.length,0);assert.equal(bad.first.written,0);
    }
  }
  const expected = list.map(([, song]) => seen(song, sides));
  for (const [block, base] of chip === 32 ? [[4096, 0x291000], [4096, 0x290000]] : [[8192, 0x200000], [8192, 0x300000], [8192, 0x100000], [4096, 0x200000]]) {
    const r = run(block, base, [...args, ...extra]);
    for (const when of ['nothing', 'empty']) assert.deepEqual(r[when], {when, erased: 0, written: 0, songs: []});
    for (const when of ['first', 'again', ...(base === 0x290000 ? [] : ['twin']), ...[]]) {
      assert.deepEqual(r[when].songs.sort((a, b) => a.i - b.i).map(({i, ...song}) => song), expected, chip + ' ' + when);
      ++checks;
    }
    for (const when of ['again', 'twin']) assert.equal(r[when].erased, 0, 'songs that are there stay');
    if(chip===8266){assert(r.first.written>0);assert.equal(r.first.erased,0);assert.equal(r.refused.written,0);assert.equal(r.refused.erased,0);assert(r.log.includes('scratch is not blank'));}
    for(const file of maliciousFiles){const name=file.split('=')[0];assert(r.log.includes(name),name+' not visited');assert(r.log.split('\r\n').some(line=>line.includes(name)&&(line.includes('damaged')||line.includes('another version'))),name+' not rejected');}
    for (const [name, says] of [['b damaged.esptb', 'damaged'], ['c other version.esptb', 'another version'], ['d short.esptb', 'damaged'], ['e nothing.esptb', 'damaged'], ['f.esptm', 'reads .esptb']])
      assert(r.log.split('\r\n').some(line => line.includes(name) && line.includes(says)), name + ' should be ' + says + ':\n' + r.log);
  }
  const many = run(chip === 32 ? 4096 : 8192, chip === 32 ? 0x210000 : 0x200000, [...big, ...args.slice(1)]);
  if (chip === 32) assert.equal(many.first.songs.length,big.length+args.length-1);
  else {
    // Those that fit still play, also a small one after a large one that did not fit.
    assert(many.first.songs.length < big.length+args.length-1 && many.first.songs.some(s => s.name === 'Plainland') && many.log.includes('no room'), many.log);
  }
  assert(many.first.songs.every(Boolean));
}
// The released ESP8266 build has no scratch reservation: even with a populated
// LittleFS, it must perform no flash reads/programs/erases and use built-ins.
{
 const exe=join(dir,'files-default');
 execFileSync(process.env.CC??'gcc',[...flags.filter(f=>!f.startsWith('-DTRACKER_SCRATCH_START')),join(here,'files.c'),join(src,'files.c'),join(src,'esptb.c'),join(src,'littlefs/lfs.c'),join(src,'littlefs/lfs_util.c'),'-o',exe]);
 const r=spawnSync(exe,[8192,0x200000,...args],{encoding:'utf8'});assert.equal(r.status,0,r.stderr);
 for(const line of r.stdout.trim().split('\n'))assert.deepEqual(JSON.parse(line).songs,[]);
}
// The file itself.
const direct=[];
for (const song of songs) {
  const bytes=songFile(song),words=u32(bytes),p=pack(song);direct.push(put("catalog-"+direct.length+".esptb",bytes));
  assert.equal(words[0], 0x54505345); assert.equal(words[1],p.wide||p.song.macros.some(m=>m.loopend>256)?3:2); assert.equal(words[2], words.length); assert.equal(words[3], songFileSum(words.slice(4)));
  assert.equal(words[16], p.levels[0].unit); assert.equal(words[17], p.levels[1].unit);
  assert.deepEqual([...words.slice(SONG_FILE_HEADER, SONG_FILE_HEADER + p.words.length)], p.words);
}
const directExe=join(dir,'esptb');
execFileSync(process.env.CC??'gcc',[...flags,join(here,'esptb.c'),join(src,'esptb.c'),'-o',directExe]);
// More than 64 KiB of curves but fewer than 256 macros: wide curve addresses.
const curveBig=starterProject(false);curveBig.name='Wide curves fixture';let seed=1;
const byte=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed>>>24;};
curveBig.macros=Array.from({length:5},(_,i)=>{const m=blankMacro('Curve'+i,16384);m.pitches=m.pitches.map(()=>byte());m.volumes=m.volumes.map(()=>byte());m.loopstart=12345;return m;});
curveBig.patterns[0].rows[0][0]={base:127,macro:4};
const curvePack=packSong(curveBig);assert(curvePack.parts.curves>65536&&curvePack.wide);
direct.push(put('extended-narrow',longFile),put('extended-bank',wideFile),put('extended-curves',songFile(curveBig)));
process.stdout.write(execFileSync(directExe,direct));
console.log('LittleFS songs: '+ checks + ' partitions read back exactly, ' + songs.length + ' files checked');
