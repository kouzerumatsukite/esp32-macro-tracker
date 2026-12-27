# ESP32 Macro Tracker

A browser-based 1–16-voice PWM music workstation inspired by classic trackers, built for experimenting with ESP32 LEDC sound.

**[Play the tracker on GitHub Pages](https://kouzerumatsukite.github.io/esp32-macro-tracker/)**

<img width="1080" height="836" alt="ChatGPT_MDoUknEm6S" src="https://github.com/user-attachments/assets/92b5bc08-7737-4e06-910a-ad23166411c1" />

## Features

- One to sixteen independent voices, sequence patterns, song order, loop bounds and a synchronized rainfall pitch visualization.
- Pitch and duty macros of up to 16,384 steps, up to 1,024 in a project with Expert limits ([docs/huge-macros.md](docs/huge-macros.md)), with looping, relative and absolute pitch, release macros and per-voice volume.
- A Mixer tab with volume, pan, name, level meter, mute and solo for each voice.
- Adjustable 12–1920 Hz engine clock (60 Hz by default), independent macro dividers and sequence timing; quarter-semitone pitch steps and signed relative offsets without playback wrap.
- Keyboard note entry, live macro audition, undo/redo, Auto Macro, Follow-mode, per-voice mute, individual scopes above the editor, and the summed mix with registers above Rainfall.
- Opens FamiTracker modules with the [esp32-macro-tracker-ftm](https://github.com/kouzerumatsukite/esp32-macro-tracker-ftm) plugin, a separate program that the tracker finds by itself ([docs/plugins.md](docs/plugins.md)).
- Web Audio preview using buffered PWM or oscillators, local browser saves, project files (`.esptm`), songs for the chip's LittleFS partition (`.esptb`, [how](docs/songs-on-littlefs.md)) and C header export.
- [ESP32Synth header export](docs/esp32synth-export.md): optional compact custom-wave playback source for the ESP32Synth library.
- [Songs on your board](https://kouzerumatsukite.github.io/esp32-macro-tracker/board.html): adds, plays and removes songs on a running ESP32 player over USB, and changes its pins ([docs/board-link.md](docs/board-link.md)).
- [Firmware flasher](https://kouzerumatsukite.github.io/esp32-macro-tracker/flasher.html): CI packages ESP8266, classic ESP32, ESP32-C3, S3, C6, H2 and S2 with chip-specific audio outputs. The five newer ESP32 families remain experimental; custom-library images cover all six ESP32 families with a verified 4 MiB layout.

- Background playback while switching browser tabs or the editor, with extended PCM lookahead.
- Up to 16 simultaneous macro auditions on a separate preview mix.
- Click individual scopes to mute/unmute their voices; double-click to solo/unsolo. Rainfall offers Default (classic voice colors and duty brightness), Voice color (duty saturation, volume opacity), and Duty hue (volume opacity); all modes use shaded notes and highlighted attacks.
- Use First / Previous / Play-Pause / Stop / Next / Last to jump between arrangement occurrences, with Speed beside Tempo. Scrub the whole arrangement, select repeated pattern occurrences and manage order graphically in the full-width Song order panel below transport, accessible from Sequence and Macros, with drag/reorder, insert, copy, replace and remove.

## Try it

First-time visitors open **The Long Way Home** by Claude. Returning visitors keep their autosaved project. Choose **Open → Browse examples** to switch to another song or experiment. For editing, enable Edit mode and select a sequence cell. Play with the computer keyboard or edit the macro directly.

| Example | Composer | Description |
| --- | --- | --- |
| Plainland | Kouzerumatsukite | Written in Dn-FamiTracker within the limits of plain ESP32 PWM: pitch, duty, slides, and hardly any volume |
| Tiny Victory Paws | CutieDot | Playful D-major fox theme |
| Starlight Scribbles | CutieDot | Gentle C-major / A-minor night theme |
| Tiny RAM, Big Sky | Astra | G-major climb with glass bells |
| Pocket Sunrise | Sol | E-major 6/8 tune with a C-sharp minor bridge |
| The Long Way Home | Claude | Ten-movement, 8:42 night walk with shared drum, bass and chord macros |
| Borrowed Strings | Claude | String ensemble, layered bows and shared percussion/bass macros |

Other built-in examples demonstrate macro looping, legato, fine pitch and PWM duty. The songs are editable projects, not audio recordings.

## Run locally

No build system or dependencies are required. With Python installed:

```sh
python3 -m http.server 8000 --directory dist
```

Open http://localhost:8000. A local HTTP server is needed for JavaScript modules.

Run the regression tests with Node.js 22 or newer:

```sh
node --test tests/*.mjs
```

## Source layout

- `dist/` — static web app, PWM preview, tracker engine and bundled examples
- `sources/` — original Plainland module JSON
- `tools/` — Dn-FamiTracker-to-PWM project conversion
- `tests/` — engine, audio and input regression tests

The exported C header contains tracker data for hardware integration; the browser preview does not itself program the ESP32.

Project by **Kouzerumatsukite** with **CutieDot**. Plainland retains its original author's credit.

## License

The tracker and its ESP8266 and ESP32 players are under the [MIT License](LICENSE), Copyright (c) 2026 Kouzerumatsukite. Use them in your own projects, free or sold; only keep the copyright notice with the code. Games, toys, demos: if there is retro music in your project because of this one, that makes the author happy.

- **What you make is yours.** Projects, audio and C headers that you export belong to you. An exported C header needs no notice, although it has a few small helper functions.
- **The songs belong to their composers** and are not under the MIT License. Please ask the composer before you use a built-in song or its notes somewhere else.
- **Parts by others** are listed with their licenses in [THIRD-PARTY.md](THIRD-PARTY.md).
