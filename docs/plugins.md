# Plugins

A plugin is a separate program that the tracker can use when it is there. It has its own repository, its own license and its own folder on the same website:

```
https://kouzerumatsukite.github.io/esp32-macro-tracker/
https://kouzerumatsukite.github.io/esp32-macro-tracker-ftm/
```

The tracker works without any. The only kind so far is an importer: it opens files of other programs.

| Plugin | Opens |
| --- | --- |
| [esp32-macro-tracker-ftm](https://github.com/kouzerumatsukite/esp32-macro-tracker-ftm) | FamiTracker modules: `.ftm`, `.0cc`, `.dnm`, and their text exports |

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

To add an importer, add a line to `IMPORTERS` in `dist/plugins.mjs`.
