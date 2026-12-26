// The songs and pins of a running player, over Web Serial. The other half is esp32/src/link.c.
import {BoardLink, boardPath} from './board-link.mjs';
import {PIN_CHIPS, pinChip, pinSlots, withPins} from './board-pins.mjs';
import {pinForm, pinsFrom} from './pins-ui.mjs';
import {examples, uploadedExamples} from './examples.mjs';
import {createProjectLibrary} from './project-library.mjs';
import {projectFromJSON} from './engine.mjs';
import {songFile} from './song-data.mjs';

const $ = id => document.getElementById(id), KB = n => n < 10240 ? (n / 1024).toFixed(1) + ' KB' : Math.round(n / 1024) + ' KB';
const make = (tag, props = {}, ...children) => {const e = document.createElement(tag); Object.assign(e, props); e.append(...children); return e;};
const serial = navigator.serial, storage = (() => {try {return window.localStorage;} catch {return null;}})();
let port = null, line = null, link = null, songs = [], busy = false, queue = [], next = 0;
const say = (text, bad = false) => {$('message').textContent = text; $('message').className = bad ? 'warning' : 'muted';};

// ---- The serial line ------------------------------------------------------------------------
class SerialLine {
  constructor(port) {this.port = port; this.onbytes = () => {}; this.text = new TextDecoder();}
  async open() {
    await this.port.open({baudRate: 115200, bufferSize: 16384});
    try {await this.port.setSignals({dataTerminalReady: false, requestToSend: false});} catch {}   // so that the board is neither held nor restarted
    this.writer = this.port.writable.getWriter(); this.running = true; this.done = this.#read();
  }
  async #read() {
    while (this.running && this.port.readable) {
      this.reader = this.port.readable.getReader();
      try {for (;;) {const {value, done} = await this.reader.read(); if (done) break; this.onbytes(value); show(this.text.decode(value, {stream: true}));}}
      catch (error) {if (/lost|disconnected/i.test(error.message)) {this.running = false; gone();}}
      finally {this.reader.releaseLock();}
    }
  }
  write(bytes) {return this.writer.write(bytes);}
  async close() {this.running = false; try {await this.reader?.cancel();} catch {} await this.done; try {this.writer.releaseLock();} catch {} try {await this.port.close();} catch {}}
}
let log = '', packet = false;
function show(text) {                                                       // without the packets, which are between two 0xC0
  let out = ''; if (link?.open || talking) {packet = true; return;}
  for (const c of text) if (c === '\n' || (c >= ' ' && c <= '~')) out += c;
  if (packet && out) {packet = false; out = out.replace(/^[^\n]*\n?/, '');}
  log = (log + out).slice(-20000); $('log').textContent = log; $('log').scrollTop = $('log').scrollHeight;
}
function gone() {port = line = link = null; songs = []; draw(); $('state').textContent = 'Not connected'; $('state').classList.remove('ok'); say('The board is gone. Connect it again.', true);}

// ---- One thing at a time: the player listens, we do it, the music goes on -----------------------
let talking = false;
async function talk(what, work) {
  if (busy || !line) return false;
  busy = true; talking = true; draw(); say(what);
  let ok = false;
  try {
    link.line = line; await link.start(); const after = await work(link);
    await link.finish(typeof after === 'string' ? after : ''); ok = true; say('');
  } catch (error) {try {await link?.finish();} catch {} say(error.message, true);}
  finally {talking = false; busy = false; progress(null); draw();}
  return ok;
}
function progress(part, text = '') {$('progress').hidden = part === null; $('progress').value = (part ?? 0) * 100; $('progress-text').textContent = text;}
const look = async link => {songs = await link.list();};

$('compat').hidden = !!serial; $('connect').disabled = !serial;
$('connect').onclick = async () => {
  try {
    port = await serial.requestPort(); const l = new SerialLine(port); await l.open(); line = l; link = new BoardLink(line); log = '';
    const known = await talk('Looking for the player…', async link => {
      await look(link); const pins = await link.pins(), chip = pinChip(link.info.chip);
      if (chip) {$('pin-chip').value = chip; $('pin-output').value = link.info.stereo ? 'stereo' : link.info.output; form.set({...player(), chip, pins: pinsFrom(pins.now, pins.usual)});}
    });
    if (known) {$('state').textContent = link.info.chip; $('state').classList.add('ok');}
    else {const text = $('message').textContent; await line.close(); port = line = link = null; draw(); say(text, true);}
  } catch (error) {port = line = link = null; draw(); if (error.name !== 'NotFoundError') say(error.name === 'InvalidStateError' || error.name === 'NetworkError' ? 'The port is in use. Close the other program or page that has it open.' : error.message, true);}
};
$('disconnect').onclick = async () => {const l = line; port = line = link = null; songs = []; draw(); $('state').textContent = 'Not connected'; $('state').classList.remove('ok'); await l?.close(); say('');};
serial?.addEventListener('disconnect', event => {if (port && (event.target === port || event.port === port)) gone();});

function ask(title, text, yes) {
  $('confirm-title').textContent = title; $('confirm-text').textContent = text; $('yes').textContent = yes; $('confirm').showModal();
  return new Promise(resolve => {$('yes').onclick = () => {$('confirm').close('yes');}; $('no').onclick = () => $('confirm').close(''); $('confirm').returnValue = ''; $('confirm').onclose = () => resolve($('confirm').returnValue === 'yes');});
}
$('format').onclick = async () => {
  const before={...link.info};
  if (before.state === 'other' && !await ask('Erase the song area?', `Something that is not a song library is in the last ${KB(before.bytes)} of the flash, perhaps files of another program. Back it up first. Formatting deletes this partition, never the player.`, 'Erase and prepare')) return;
  await talk('Preparing the song area…', async link => {
    if(link.info.base!==before.base||link.info.bytes!==before.bytes||link.info.state!==before.state)throw new Error('The song area changed. Inspect it again before formatting.');
    await link.format(); await look(link);
  });
};

// ---- Songs to add ---------------------------------------------------------------------------
const library = createProjectLibrary({storage});
function add(name, bytes) {queue.push({id: next++, name, bytes}); drawQueue();}
function addProject(raw) {const project = projectFromJSON(raw); add(project.name, songFile(project));}
const titleOf = bytes => {const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.length), at = (24 + v.getUint32(88, true)) * 4; let end = at; while (end < bytes.length && bytes[end]) end++; return new TextDecoder().decode(bytes.subarray(at, end));};
$('files').onchange = async event => {
  for (const file of event.target.files) try {
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (/\.esptb$/i.test(file.name)) {
      if (bytes.length < 100 || new DataView(bytes.buffer).getUint32(0, true) !== 0x54505345) throw new Error('not a song for the chip');
      add(titleOf(bytes), bytes);
    } else addProject(JSON.parse(new TextDecoder().decode(bytes)));
  } catch (error) {say(file.name + ': ' + (error instanceof SyntaxError ? 'not a song of the tracker' : error.message), true);}
  event.target.value = '';
};
async function fillPick() {
  const group = (label, list) => {if (!list.length) return; const g = make('optgroup', {label}); for (const [value, text] of list) g.append(make('option', {value, textContent: text})); $('pick').append(g);};
  let mine = []; try {mine = (await library.list()).filter(m => m.kind !== 'example');} catch {}
  let draft = null; try {draft = JSON.parse(storage?.getItem('esp32-macro-tracker-v1-draft') ?? 'null');} catch {}
  group('In the tracker now', draft?.name ? [['draft', draft.name]] : []);
  group('Your projects', mine.map(m => ['mine:' + m.id, m.name]));
  group('Examples', [...examples, ...uploadedExamples].map(e => ['example:' + e.id, e.title]));
}
$('pick').onchange = async event => {
  const value = event.target.value; event.target.value = ''; if (!value) return;
  try {
    if (value === 'draft') return addProject(JSON.parse(storage.getItem('esp32-macro-tracker-v1-draft')));
    const id = value.slice(value.indexOf(':') + 1);
    if (value.startsWith('mine:')) return addProject(await library.get(id));
    const e = [...examples, ...uploadedExamples].find(e => e.id === id); addProject(e.load ? await e.load() : e.create());
  } catch (error) {say(error.message, true);}
};
fillPick();
const trouble = song => link?.info && song.bytes.length > link.info.room ? `Too big for this chip (${KB(song.bytes.length)}, at most ${KB(link.info.room)})` : '';
const ready = () => !!line && !busy;
async function send(list) {
  const paths=list.map(s=>boardPath(s.name)), unique=new Set(paths);
  if(unique.size!==paths.length){say('Two queued names map to the same file; save them separately.',true);return;}
  const replacing=new Set(songs.filter(s=>unique.has(s.path)).map(s=>s.path));
  if(replacing.size&&!await ask('Replace songs?',`Replace ${replacing.size} existing song file(s) on your board?`,'Replace'))return;
  let last = '';
  await talk('Sending…', async link => {
    await look(link);
    if(songs.some(s=>unique.has(s.path)&&!replacing.has(s.path)))throw new Error('A matching song appeared. Review it before replacing.');
    for (const [i, song] of list.entries()) {
      const path = boardPath(song.name), of = list.length > 1 ? `${i + 1} of ${list.length}: ` : '';
      await link.save(path, song.bytes, part => progress((i + part) / list.length, `${of}${song.name}${part === 1 ? ', saving…' : ''}`));
      last = path; queue = queue.filter(q => q !== song);
    }
    await look(link); return last;
  });
  drawQueue();
}
$('save-all').onclick = () => send(queue.filter(s => !trouble(s)));
const playOnly = song => talk('Sending ' + song.name + '…', link => link.play(song.bytes, part => progress(part, song.name)));

function draw() {
  const on = !!line && !!link?.info; $('board').hidden = !on; $('connect').disabled = !serial || !!line || busy; $('disconnect').disabled = !line || busy;
  if (on) {
    const {state, bytes, used, builtIn, chip} = link.info;
    $('room').textContent = state === 'songs' ? `${chip} · ${songs.length} song${songs.length === 1 ? '' : 's'} · ${KB(bytes - used)} of ${KB(bytes)} free` : chip;
    $('used').hidden = state !== 'songs'; $('used').value = bytes ? used / bytes * 100 : 0;
    $('prepare').hidden = state === 'songs';
    $('prepare-text').textContent = {blank: 'The song area is empty and has to be prepared once.', other: 'Something else is in the song area.', none: 'No writable song area in the verified 4 MiB player layout. You can still try a song from RAM.'}[state] ?? '';
    $('format').hidden = state === 'none'; $('format').textContent = state === 'other' ? 'Erase and prepare…' : 'Prepare'; $('format').disabled = busy;
    $('empty').hidden = !!songs.length || state === 'other';
    $('empty').textContent = builtIn ? `The player plays its ${builtIn} built-in songs. As soon as you save one, it plays yours instead.` : 'No songs yet.';
    $('songs').replaceChildren(...songs.map(song => {
      const title = song.title || song.path.slice(1), name = make('span', {className: 'name', textContent: title, title: song.path});
      const play = make('button', {textContent: 'Play', disabled: busy}), remove = make('button', {textContent: 'Remove', disabled: busy});
      play.setAttribute('aria-label', 'Play ' + title); remove.setAttribute('aria-label', 'Remove ' + title);
      play.onclick = () => talk('Playing ' + title + '…', async () => song.path);
      remove.onclick = async () => {if (await ask('Remove this song?', title + ' will be gone from the board.', 'Remove')) await talk('Removing ' + title + '…', async link => {await link.remove(song.path); await look(link);});};
      return make('li', {}, name, make('small', {textContent: KB(song.bytes)}), play, remove);
    }));
  }
  drawQueue(); drawPins();
}
function drawQueue() {
  $('queue-empty').hidden = !!queue.length;
  const full = link?.info?.state === 'songs';
  $('save-all').disabled = !ready() || !full || !queue.some(s => !trouble(s));
  $('queue').replaceChildren(...queue.map(song => {
    const bad = trouble(song), there = songs.some(s => s.path === boardPath(song.name)), info = make('small', {textContent: bad || KB(song.bytes.length) + (there ? ', replaces the one on the board' : ''), className: bad ? 'bad' : ''});
    const save = make('button', {textContent: 'Save', disabled: !ready() || !full || !!bad}), play = make('button', {textContent: 'Play', disabled: !ready() || !!bad}), away = make('button', {textContent: '✕', disabled: busy});
    save.setAttribute('aria-label', 'Save ' + song.name); play.setAttribute('aria-label', 'Play ' + song.name + ' without saving'); away.setAttribute('aria-label', 'Take ' + song.name + ' off this list');
    save.onclick = () => send([song]); play.onclick = () => playOnly(song); away.onclick = () => {queue = queue.filter(q => q !== song); drawQueue();};
    return make('li', {}, make('span', {className: 'name', textContent: song.name, title: song.name}), info, play, save, away);
  }));
}

// ---- Pins -----------------------------------------------------------------------------------
$('pin-chip').append(...Object.entries(PIN_CHIPS).map(([value, c]) => make('option', {value, textContent: c.name})));
const player = () => ({output: $('pin-output').value === 'stereo' ? 'pdm' : $('pin-output').value, stereo: $('pin-output').value === 'stereo'});
let form = null; form = pinForm($('pins'), {onchange: () => drawPins()});
function drawPins() {
  if (!form) return;
  const bad = !!form.trouble, cfg=player(), same = line && link?.info && pinChip(link.info.chip) === $('pin-chip').value && link.info.output===cfg.output && link.info.stereo===cfg.stereo;
  $('save-pins').disabled = !ready() || !same || bad; $('patch').disabled = bad; $('patch-label').style.opacity = bad ? .45 : '';
}
$('pin-chip').onchange = $('pin-output').onchange = () => form.set({chip: $('pin-chip').value, ...player()});
$('usual-pins').onclick = () => form.set({});
$('save-pins').onclick = () => talk('Saving the pins…', async link => {await link.setPins(pinSlots(form.pins));}).then(ok => {if (ok) say('Saved. The board starts again with these pins.');});
$('patch').onchange = async event => {
  const file = event.target.files[0]; event.target.value = ''; if (!file) return;
  try {
    const bytes = withPins(new Uint8Array(await file.arrayBuffer()), form.pins,{chip:$('pin-chip').value,...player()}), url = URL.createObjectURL(new Blob([bytes], {type: 'application/octet-stream'}));
    const a = make('a', {href: url, download: file.name.replace(/(-pins)?\.bin$/i, '') + '-pins.bin'}); a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    $('patch-text').textContent = 'Made ' + a.download + '.';
  } catch (error) {$('patch-text').textContent = error.message;}
};
draw();
