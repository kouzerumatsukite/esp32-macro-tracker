# Plugins

A plugin is a separate program that the tracker can use when it is there. It has its own repository, its own license and its own folder on the same website:

```
https://kouzerumatsukite.github.io/esp32-macro-tracker/
https://kouzerumatsukite.github.io/esp32-macro-tracker-ftm/
```

The tracker works without any. The only kind so far is an importer: it opens files of other programs, and it may write some too.

| Plugin | Opens | Writes |
| --- | --- | --- |
| [esp32-macro-tracker-ftm](https://github.com/kouzerumatsukite/esp32-macro-tracker-ftm) | FamiTracker modules: `.ftm`, `.0cc`, `.dnm`, and their text exports | The text form of FamiTracker, `.txt` |

## How it is found

`dist/plugins.mjs` lists the importers. When the Open window is shown, or such a file is chosen, the tracker reads `../esp32-macro-tracker-ftm/plugin.json`. If there is none, as in a local copy, it tries the one on the website. If that fails too, it says where to get the plugin, and everything else goes on as usual.

```json
{
  "macroTrackerPlugin": 1,
  "kind": "importer",
  "id": "esp32-macro-tracker-ftm",
  "name": "FamiTracker importer",
  "version": "1.0.0",
  "extensions": [".ftm", ".0cc", ".dnm", ".txt"],
  "start": ["FamiTracker Module", "# FamiTracker text export"],
  "worker": "importer.mjs",
  "examples": [{
    "id": "my-song",
    "title": "My Song",
    "creator": "Somebody",
    "added": "2026-12-26T08:45:00+08:00",
    "description": "One or two sentences",
    "meta": ["10 voices", "30 patterns"],
    "file": "examples/my-song.json"
  }]
}
```

`extensions` and `start` say what the plugin opens: the ends of file names, in small letters, and the first characters of a file, which count more than its name. The tracker asks for them each time it is loaded, so **a plugin that learns a new format only says so here, and the tracker offers it by itself**. Without them, or while the plugin is not there, the tracker goes by the short list in `IMPORTERS`. `.esptm`, `.esptb` and `.json` stay the tracker's own.

`examples` is optional: songs that belong to the plugin. While the plugin is there, the tracker shows them in Examples next to its own. Each file is a project file, with its song notes inside. They are not part of the tracker, its license or the ready-made player firmware.

`options` is optional too: choices for people who want another conversion than the usual one. The tracker shows them under *Expert conversion* in the Open window, and again after an import. The first choice of each is the usual one.

```json
"options": [{
  "id": "samples",
  "name": "Samples",
  "help": "One sentence that explains it",
  "choices": [{"id": "pulse", "name": "Pulses and noise (usual)"}, {"id": "wave", "name": "As they are"}]
}]
```

`exports` is optional as well: the files that a plugin can write. Each one appears in the Export window **by itself**, as long as the plugin is there. It has a worker of its own, and its own `options`, which are offered after the first export.

```json
"exports": [{
  "id": "famitracker-text",
  "name": "FamiTracker text",
  "help": "One short line for the button",
  "extension": ".txt",
  "worker": "exporter.mjs",
  "options": []
}]
```

`worker` is a file next to `plugin.json`: one ES module without imports. A new `version` makes browsers load it again.

## What they say to each other

The worker is started for one file and stopped after its answer. It gets

```js
{api: 1, name: 'song.ftm', bytes: ArrayBuffer, song: 2, options: {samples: 'wave'}}
// song: only after the question below. options: only what differs from the usual choices, or nothing at all
```

and answers with one of

```js
{project: {...}, notes: ['small remarks for the user']}   // a project, the same data as in a project file
{songs: ['First', 'Second']}                              // several songs: the tracker asks which one
{error: 'What went wrong, in words.'}
```

The project is checked like any file that is opened, so a plugin can not break the tracker's data. Older project forms are fine.

An export gets the project, and also the song as it is played, so it does not have to know grooves, song slots, merged cells or macros:

```js
{api: 1, export: 'famitracker-text', name: 'My Song', project: {...}, options: {...}, performance: {
  hz: 60,                                   // ticks per second
  steady: {speed: 6, tempo: 150},           // if all rows have the same groove, otherwise null
  loop: 0,                                  // the place in the song order where it goes on, or null if it ends
  rows: [{order, pattern, row, tick, ticks}, ...],
  voices: [{name, gain, panned,             // from the mixer: 1 is 100 %
    pitch, base,                            // per tick, in semitones: 0 is 32.70 Hz, the C that FamiTracker calls C-0
    relative,                               // 1 if the macro step follows the note
    duty, level, volume,                    // 0 to 255, 0 to 255 (the macro), 0 to 15 (the cell)
    noise,                                  // 0 for a tone, otherwise 1 + its value, as in noiseFreq of a macro
    macro, start}, ...]                     // start: 1 where a macro starts, 2 where only the pitch of the note changes
}}
```

It answers with `{file: {text: '...'}, notes: [...]}`, or `{file: {bytes: Uint8Array}, notes: [...]}`, or `{error: '...'}`. What is in `performance` is made by `dist/performance.mjs`.

To add an importer, add a line to `IMPORTERS` in `dist/plugins.mjs`.
