# Project files

A project is saved as `name.esptm`, an ESP tracker module. Inside it is plain JSON, so every text editor can open it. Files from before are called `.json` and open the same way, because the tracker looks at what is inside and not at the name.

**Export → Project file** writes schema 3: the same data as before without what repeats, about a tenth of the size.

- A list of macro steps stops where only its last value follows: `[152, 90, 0]` goes on with 0, up to step 256 or the end of the longest macro that uses the list. ABS/REL lists and the noise switch use 1 and 0.
- A pattern has its number of `rows` and `cells` with only what is there: `[row, voice, base]`, `[row, voice, base, macro]` or `[row, voice, base, macro, volume]`, with null for what is not set.
- Short things stay on one line and long lists fill their lines, so the file can still be read and compared.

Nothing is lost, also not the steps behind a macro's loop end or the links between macros (`macroComponents`, see [shared-macro-components.md](shared-macro-components.md)). All older files still open. Trackers from before schema 3 cannot open these files; **Legacy JSON** has the old form for them. The draft in the browser uses schema 3 too, so more fits into the browser's storage.

For the ESP8266 and ESP32 player there is a much smaller form, `name.esptb`, which cannot be edited: [songs-on-littlefs.md](songs-on-littlefs.md).

Code: `dist/project-file.mjs`. Tests: `tests/project-file.mjs`, with every example and a project that uses every field.

## Offline audio export

From **Export**, choose **WAV audio** for 48 kHz, 16-bit stereo PCM or
**WAV audio (float)** for 48 kHz, 32-bit IEEE float stereo. A browser worker
runs the tracker engine and the same PWM/LFSR renderer as buffered playback.
The renderer respects macro phase, noise, variable row lengths, grooves, voice
lanes, mixer gains and stereo panning, with cumulative sample boundaries at
fractional engine rates.

Audio export renders the complete song order once, even if song looping is
enabled or the current editor is in Pattern mode. Transient listening
mute/solo and live keyboard audition are not encoded; saved mixer settings
are. The exported file preserves the mix level (no normalization). The
exporter uses bounded chunks, caps output at 256 MiB, and can be canceled.
All rendering is local; it needs no network service, real-time recording,
FFmpeg, or other encoder.
