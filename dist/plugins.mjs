// Plugins are separate programs next to the tracker, each in a repository and a folder of its own:
//   https://name.github.io/esp32-macro-tracker/   the tracker
//   https://name.github.io/esp32-macro-tracker-ftm/          a plugin, described by its plugin.json
// The tracker runs without them. An importer gets the bytes of a file in a Web Worker and answers with a project;
// the same plugin may also write files of other programs, from the song as it is played. See docs/plugins.md.
export const PLUGIN_API = 1;
// What is known without asking a plugin. Once it is found, its own plugin.json says what it opens (withFormats below), so new formats need no change here.
export const IMPORTERS = [{id: 'esp32-macro-tracker-ftm', name: 'FamiTracker', extensions: ['.ftm', '.0cc', '.dnm'], start: ['FamiTracker Module', 'Dn-FamiTracker Module'], home: 'https://github.com/kouzerumatsukite/esp32-macro-tracker-ftm'}];
export const PLUGIN_SITE = 'https://kouzerumatsukite.github.io/';

// The importer a file belongs to, by its first bytes or its name; null for project files.
export function importerFor(name, bytes, importers = IMPORTERS) {
  const head = String.fromCharCode(...bytes.subarray(0, 80)).replace(/^\xef\xbb\xbf/, ''), lower = name.toLowerCase();
  return importers.find(i => i.start.some(text => head.startsWith(text))) ?? importers.find(i => i.extensions.some(end => lower.endsWith(end))) ?? null;
}
const text = (value, most) => typeof value === 'string' && value.length > 0 && value.length <= most;
// An importer with what its plugin says it opens. The tracker's own files stay its own.
const OWN = ['.esptm', '.esptb', '.json'];
export const withFormats = (importer, plugin) => ({...importer, ...(plugin?.extensions.length ? {extensions: plugin.extensions} : {}), ...(plugin?.start.length ? {start: plugin.start} : {})});
// For the file window: everything that can be opened.
export const acceptedFiles = (importers = IMPORTERS) => [...new Set(['.esptm', '.json', ...importers.flatMap(i => i.extensions), 'application/json', 'application/octet-stream'])].join(',');
const readList = (raw, good, most) => Array.isArray(raw) ? raw.filter(good).slice(0, most) : [];
const goodWorker = name => typeof name === 'string' && /^[\w-]+\.m?js$/.test(name);
// What a plugin says about itself, or null if it is none this tracker can use.
export function readManifest(raw, id) {
  if (raw?.macroTrackerPlugin !== PLUGIN_API || raw.kind !== 'importer' || raw.id !== id || !text(raw.name, 60) || !text(raw.version, 20) || !goodWorker(raw.worker)) return null;
  return {id, name: raw.name, version: raw.version, worker: raw.worker, extensions: readList(raw.extensions, e => typeof e === 'string' && /^\.[a-z\d]{1,12}$/.test(e) && !OWN.includes(e), 32), start: readList(raw.start, s => text(s, 60) && s.length > 3 && s.trimStart()[0] !== '{', 32), examples: readExamples(raw.examples), options: readOptions(raw.options), exports: readExports(raw.exports)};
}
// Files it can write. Each has its own worker and its own choices.
function readExports(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 12).filter(e => typeof e?.id === 'string' && /^[\w-]{1,40}$/.test(e.id) && text(e.name, 60) && typeof e.extension === 'string' && /^\.[a-z\d]{1,12}$/.test(e.extension) && !OWN.includes(e.extension) && goodWorker(e.worker))
    .map(({id, name, help, extension, worker, options}) => ({id, name, help: text(help, 120) ? help : '', extension, worker, options: readOptions(options)}));
}
// Songs that come with a plugin. They belong to it, so the tracker only shows them while the plugin is there.
function readExamples(raw) {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 100).filter(e => /^[\w-]{1,60}$/.test(e?.id ?? '') && text(e.title, 80) && text(e.creator, 80) && text(e.description, 300) && /^[\w-]+(?:\/[\w-]+)*\.json$/.test(e.file ?? ''))
    .map(({id, title, creator, description, file, added, meta}) => ({id, title, creator, description, file, added: Number.isNaN(Date.parse(added)) ? null : added, meta: Array.isArray(meta) ? meta.filter(m => text(m, 40)).slice(0, 6) : []}));
}

// Choices that a plugin offers for its conversion. The first one of each is what it does when nobody asks for anything.
function readOptions(raw) {
  if (!Array.isArray(raw)) return [];
  const id = value => typeof value==='string'&&/^[\w-]{1,30}$/.test(value)&&!['__proto__','constructor','prototype'].includes(value);
  return raw.slice(0, 12).filter(o => id(o?.id) && text(o.name, 40) && Array.isArray(o.choices)).map(o => ({id: o.id, name: o.name, help: text(o.help, 300) ? o.help : '',
    choices: o.choices.slice(0, 12).filter(c => id(c?.id) && text(c.name, 60)).map(({id, name}) => ({id, name}))})).filter(o => o.choices.length > 1);
}
// Only what differs from the usual, so that a plugin without choices is asked as ever.
export const chosenOptions = (plugin, chosen = {}) => Object.fromEntries((plugin.options??[]).filter(o => o.choices.slice(1).some(c => c.id === chosen[o.id])).map(o => [o.id, chosen[o.id]]));

export function createPlugins({page, site = PLUGIN_SITE, fetch, Worker, URL, Blob, timeout = 60000, longTimeout = 300000}) {
  const found = new Map();
  // Next to the tracker first; a tracker that runs somewhere else takes the plugin from the website.
  const places = id => [...new Set([new URL('../' + id + '/', page).href, new URL(id + '/', site).href])];
  async function look(id) {
    for (const base of places(id)) {
      try {
        const reply = await fetch(base + 'plugin.json', {cache: 'no-cache'}); if (!reply.ok) continue;
        const manifest = readManifest(await reply.json(), id); if (manifest) return {...manifest, base};
      } catch {}
    }
    return null;
  }
  // Asks once and remembers what was found; what was missing is looked for again the next time.
  function find(id) {
    if (!found.has(id)) {const search = look(id); found.set(id, search); search.then(plugin => {if (!plugin) found.delete(id);});}
    return found.get(id);
  }
  // All importers with what they open now: asked from the plugins that are there, known by heart for the others.
  const importers = () => Promise.all(IMPORTERS.map(async importer => withFormats(importer, await find(importer.id))));
  async function start(plugin, file) {
    const url = plugin.base + file + '?v=' + encodeURIComponent(plugin.version);
    if (new URL(url).origin === new URL(page).origin) return {worker: new Worker(url, {type: 'module'}), end() {}};
    // A worker has to come from the same site, so a plugin from another one is read first.
    const reply = await fetch(url); if (!reply.ok) throw new Error(plugin.name + ' could not be loaded.');
    const local = URL.createObjectURL(new Blob([await reply.text()], {type: 'text/javascript'}));
    return {worker: new Worker(local, {type: 'module'}), end: () => URL.revokeObjectURL(local)};
  }
  // One question to a worker that lives no longer than its answer.
  async function ask(plugin, file, message, patience) {
    const {worker, end} = await start(plugin, file); let timer;
    try {
      const reply = await new Promise((resolve, reject) => {
        timer = setTimeout(() => reject(new Error(plugin.name + ' took too long.')), patience);
        worker.onmessage = event => resolve(event.data);
        worker.onerror = () => reject(new Error(plugin.name + ' stopped working.'));
        worker.postMessage({api: PLUGIN_API, ...message});
      });
      if (text(reply?.error, 1000)) throw new Error(reply.error);
      return reply;
    } finally {clearTimeout(timer); worker.terminate(); end();}
  }
  const words = list => Array.isArray(list) ? list.filter(item => text(item, 1000)) : [];
  // {project, notes}, or {songs: [name]} when the file has several and none was chosen.
  async function run(plugin, {name, bytes, song, options}) {
    const extra = chosenOptions(plugin, options), expert = Object.keys(extra).length > 0;
    const reply = await ask(plugin, plugin.worker, {name, bytes, ...(song === undefined ? {} : {song}), ...(expert ? {options: extra} : {})}, expert ? longTimeout : timeout);
    if (Array.isArray(reply?.songs) && reply.songs.length) return {songs: reply.songs.slice(0, 256).map((item, i) => text(item, 200) ? item : 'Song ' + (i + 1))};
    if (!reply?.project || typeof reply.project !== 'object') throw new Error(plugin.name + ' gave no project back.');
    return {project: reply.project, notes: words(reply.notes)};
  }
  // All files that plugins can write now: [{plugin, format}].
  const exporters = async () => (await Promise.all(IMPORTERS.map(({id}) => find(id)))).flatMap(plugin => (plugin?.exports ?? []).map(format => ({plugin, format})));
  // {data, notes}: a text or bytes for the file. performance is what songPerformance in performance.mjs makes of the project.
  async function write(plugin, format, {project, performance, options}) {
    const extra = chosenOptions(format, options);
    const reply = await ask(plugin, format.worker, {export: format.id, name: project.name, project, performance, ...(Object.keys(extra).length ? {options: extra} : {})}, longTimeout), data = reply?.file?.text ?? reply?.file?.bytes;
    if (!(typeof data === 'string' || data instanceof Uint8Array || data instanceof ArrayBuffer) || !(data.length ?? data.byteLength)) throw new Error(plugin.name + ' gave no file back.');
    return {data, notes: words(reply.notes)};
  }
  async function example(plugin, {title, file}) {
    const reply = await fetch(plugin.base + file + '?v=' + encodeURIComponent(plugin.version)); if (!reply.ok) throw new Error(title + ' could not be loaded.');
    return reply.json();
  }
  return {find, importers, run, exporters, write, example};
}
