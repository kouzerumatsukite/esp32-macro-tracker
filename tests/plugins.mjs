// Plugins: how one is found, checked, started and asked, with a pretended website.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createPlugins, importerFor, readManifest, withFormats, acceptedFiles, IMPORTERS} from '../dist/plugins.mjs';
const ascii = text => Uint8Array.from(text, c => c.charCodeAt(0)), id = 'esp32-macro-tracker-ftm';
assert.equal(importerFor('Song.FTM', ascii('x')).id, id); assert.equal(importerFor('a.0cc', ascii('')).id, id); assert.equal(importerFor('noname', ascii('Dn-FamiTracker Module...')).id, id);
assert.equal(importerFor('song.json', ascii('{"name":"FamiTracker Module"}')), null); assert(IMPORTERS.every(i => i.home.startsWith('https://')));
const good = {macroTrackerPlugin: 1, kind: 'importer', id, name: 'FamiTracker importer', version: '1.0.0', worker: 'importer.mjs', extra: 1};
assert.deepEqual(readManifest(good, id), {id, name: 'FamiTracker importer', version: '1.0.0', worker: 'importer.mjs', extensions: [], start: [], examples: [], options: [], exports: []});
for (const change of [{macroTrackerPlugin: 2}, {kind: 'theme'}, {id: 'other'}, {name: ''}, {version: 3}, {worker: '../evil.mjs'}, {worker: 'https://x.y/a.mjs'}, {worker: undefined}]) assert.equal(readManifest({...good, ...change}, id), null);
assert.equal(readManifest(null, id), null);
// A plugin says what it opens. What makes no sense is left out, and the tracker's own files stay its own.
const wide = {...good, extensions: ['.ftm', '.txt', '.esptm', '.json', 'mid', '.a b', 7], start: ['FamiTracker Module', '# FamiTracker text export', '{"x', '', 'MT', 5]}, [known] = IMPORTERS;
const learned = withFormats(known, readManifest(wide, id)); assert.deepEqual([learned.extensions, learned.start, learned.home], [['.ftm', '.txt'], ['FamiTracker Module', '# FamiTracker text export'], known.home]);
assert.deepEqual(withFormats(known, null), known); assert.deepEqual(withFormats(known, readManifest(good, id)), known);     // not there, or older than this
assert.equal(importerFor('a.txt', ascii('')), null); assert.equal(importerFor('a.txt', ascii(''), [learned]).id, id); assert.equal(importerFor('noname', ascii('\xef\xbb\xbf# FamiTracker text export 0.4.2'), [learned]).id, id); assert.equal(importerFor('a.esptm', ascii('{}'), [learned]), null);
assert(readFileSync(new URL('../dist/index.html', import.meta.url), 'utf8').includes('accept="' + acceptedFiles() + '"')); assert.equal(acceptedFiles([learned]), '.esptm,.json,.ftm,.txt,application/json,application/octet-stream');
// Songs of a plugin: complete ones are listed, others left out.
const song = {id: 'paws', title: 'Paws', creator: 'Fox', description: 'A walk', file: 'examples/paws.json', added: '2026-12-26T08:45:00+08:00', meta: ['2 voices', 5]};
assert.deepEqual(readManifest({...good, examples: [song]}, id).examples, [{...song, meta: ['2 voices']}]); assert.equal(readManifest({...good, examples: [{...song, added: 'soon', meta: 1}]}, id).examples[0].added, null);
for (const change of [{file: '../x.json'}, {file: 'https://x.y/a.json'}, {file: 'a.mjs'}, {id: 'a b'}, {title: ''}, {creator: undefined}]) assert.deepEqual(readManifest({...good, examples: [{...song, ...change}]}, id).examples, []);

const site = 'https://fox.github.io/', here = site + 'esp32-macro-tracker/index.html?x=1';
function world(files, page = here, reply = () => ({project: {name: 'A'}, notes: ['one', 5]})) {
  const log = {asked: [], workers: [], ended: 0, blobs: []};
  class FakeWorker {
    constructor(url, options) {this.url = url; log.workers.push(url); assert.equal(options.type, 'module');}
    postMessage(message) {queueMicrotask(() => {const data = reply(message); if (data === 'crash') this.onerror({}); else if (data !== 'silent') this.onmessage({data});});}
    terminate() {log.ended++;}
  }
  class FakeURL extends URL {static createObjectURL(blob) {log.blobs.push(blob); return 'blob:1';} static revokeObjectURL() {log.freed = true;}}
  const fetch = async url => {log.asked.push(url); const body = files[url]; if (body === undefined) return {ok: false}; if (body === 'offline') throw new TypeError('offline'); return {ok: true, json: async () => body, text: async () => 'code'};};
  return {log, files, ...createPlugins({page, site, fetch, Worker: FakeWorker, URL: FakeURL, Blob, timeout: 50})};
}
// Next to the tracker: started from there, asked once.
const near = world({[site + 'esp32-macro-tracker-ftm/plugin.json']: good}), plugin = await near.find(id);
assert.equal(plugin.base, site + 'esp32-macro-tracker-ftm/'); await near.find(id); assert.deepEqual(near.log.asked, [site + 'esp32-macro-tracker-ftm/plugin.json']);
assert.deepEqual(await near.run(plugin, {name: 'a.ftm', bytes: ascii('abc')}), {project: {name: 'A'}, notes: ['one']});
assert.deepEqual(near.log.workers, [site + 'esp32-macro-tracker-ftm/importer.mjs?v=1.0.0']); assert.equal(near.log.ended, 1); assert.equal(near.log.blobs.length, 0);
const songs = world({[site + 'esp32-macro-tracker-ftm/plugin.json']: {...good, examples: [song]}, [site + 'esp32-macro-tracker-ftm/examples/paws.json?v=1.0.0']: {name: 'Paws'}}), box = await songs.find(id);
assert.deepEqual(await songs.example(box, box.examples[0]), {name: 'Paws'}); await assert.rejects(songs.example(box, {title: 'Gone', file: 'examples/gone.json'}), /Gone could not be loaded/);
// The formats come with the plugin.
const asks = world({[site + 'esp32-macro-tracker-ftm/plugin.json']: wide}); assert.deepEqual((await asks.importers()).map(i => i.extensions), [['.ftm', '.txt']]); assert.deepEqual(await world({}).importers(), IMPORTERS);
// Missing: looked for again later, and found once it is there.
const late = world({}); assert.equal(await late.find(id), null); late.files[site + 'esp32-macro-tracker-ftm/plugin.json'] = good; assert(await late.find(id));
// A local tracker takes it from the website, and a worker from another site is read first.
const local = world({'http://localhost:8000/esp32-macro-tracker-ftm/plugin.json': 'offline', [site + 'esp32-macro-tracker-ftm/plugin.json']: good, [site + 'esp32-macro-tracker-ftm/importer.mjs?v=1.0.0']: {}}, 'http://localhost:8000/');
const far = await local.find(id); assert.equal(far.base, site + 'esp32-macro-tracker-ftm/'); await local.run(far, {name: 'a', bytes: ascii('')}); assert.deepEqual(local.log.workers, ['blob:1']); assert(local.log.freed);
// Several songs, a chosen one, errors in words, and answers that make no sense.
const many = world({[site + 'esp32-macro-tracker-ftm/plugin.json']: good}, here, m => {assert.equal(m.api, 1); return m.song === undefined ? {songs: ['First', 7]} : {project: {n: m.song}};}), p = await many.find(id);
assert.deepEqual(await many.run(p, {name: 'a', bytes: ascii('')}), {songs: ['First', 'Song 2']}); assert.deepEqual(await many.run(p, {name: 'a', bytes: ascii(''), song: 1}), {project: {n: 1}, notes: []});
for (const [reply, message] of [[{error: 'No notes.'}, /No notes\./], ['crash', /stopped working/], ['silent', /too long/], [null, /no project/], [{project: 'x'}, /no project/], [{songs: []}, /no project/]]) {
  const w = world({[site + 'esp32-macro-tracker-ftm/plugin.json']: good}, here, () => reply); await assert.rejects(async () => w.run(await w.find(id), {name: 'a', bytes: ascii('')}), new RegExp(message)); assert.equal(w.log.ended, 1);
}
// Choices: described by the plugin, checked, and only sent when they are not the usual ones.
const choices = [{id: 'samples', name: 'Samples', help: 'How', choices: [{id: 'pulse', name: 'Pulses'}, {id: 'wave', name: 'Waves', more: 1}, {id: 'a b', name: 'Bad'}]}, {id: 'one', name: 'One', choices: [{id: 'x', name: 'X'}]}, {id: '../x', name: 'Bad', choices: []}, null];
const asked = [], picky = world({[site + 'esp32-macro-tracker-ftm/plugin.json']: {...good, options: choices}}, here, m => {asked.push(m.options); return {project: {}};}), q = await picky.find(id);
assert.deepEqual(q.options, [{id: 'samples', name: 'Samples', help: 'How', choices: [{id: 'pulse', name: 'Pulses'}, {id: 'wave', name: 'Waves'}]}]); assert.deepEqual(readManifest({...good, options: 'x'}, id).options, []);
for (const options of [undefined, {samples: 'pulse'}, {samples: 'none', other: 'wave'}, {samples: 'wave', other: 1}]) await picky.run(q, {name: 'a', bytes: ascii(''), options});
assert.deepEqual(asked, [undefined, undefined, undefined, {samples: 'wave'}]);
// Files that a plugin writes: shown because it says so, each with its own worker and choices.
const txt = {id: 'some-text', name: 'Some text', help: 'For somebody', extension: '.txt', worker: 'writer.mjs', options: choices, more: 1}, wrote = [];
for (const change of [{id: 'a b'}, {name: ''}, {extension: 'txt'}, {extension: '.json'}, {worker: '../x.mjs'}, {worker: undefined}]) assert.deepEqual(readManifest({...good, exports: [{...txt, ...change}]}, id).exports, []);
const pen = (reply = m => {wrote.push(m); return {file: {text: 'hello'}, notes: ['one', 5]};}) => world({[site + 'esp32-macro-tracker-ftm/plugin.json']: {...good, exports: [txt]}}, here, reply), desk = pen(), [{plugin: author, format}] = await desk.exporters();
assert.deepEqual(format, {id: 'some-text', name: 'Some text', help: 'For somebody', extension: '.txt', worker: 'writer.mjs', options: q.options}); assert.deepEqual(await world({}).exporters(), []); assert.deepEqual(await near.exporters(), []);
const project = {name: 'Song'}, played = {hz: 60}; assert.deepEqual(await desk.write(author, format, {project, performance: played, options: {samples: 'wave', other: 1}}), {data: 'hello', notes: ['one']}); await desk.write(author, format, {project, performance: played});
assert.deepEqual(wrote, [{api: 1, export: 'some-text', name: 'Song', project, performance: played, options: {samples: 'wave'}}, {api: 1, export: 'some-text', name: 'Song', project, performance: played}]); assert(desk.log.workers.every(url => url.endsWith('/writer.mjs?v=1.0.0'))); assert.equal(desk.log.ended, 2);
for (const [reply, message] of [[{error: 'Too long.'}, /Too long\./], [{}, /no file/], [{file: {text: ''}}, /no file/], [{file: {bytes: [1]}}, /no file/], ['crash', /stopped working/]]) {const w = pen(() => reply), [{plugin, format}] = await w.exporters(); await assert.rejects(w.write(plugin, format, {project, performance: played}), message);}
console.log('PASS: plugins next to the tracker, files they write, choices, missing, from the website, songs of their own, several songs in a file, errors, nonsense');
