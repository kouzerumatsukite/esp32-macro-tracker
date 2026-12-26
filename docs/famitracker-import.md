# Opening FamiTracker modules

**Open → Import file** takes `.ftm` files as well as project JSON. A file with several songs asks which one. `node tools/convert-ftm.mjs MODULE.ftm OUT.json` does the same outside the browser. Nothing is uploaded; the converter (`dist/ftm-import.mjs`) runs in the page and is only loaded when it is needed.

## What is converted

- Chips: 2A03, VRC6 and MMC5, NTSC or PAL, also with a custom engine speed. Every channel with notes becomes a voice, in the module's order. DPCM samples are left out.
- Instruments: volume, arpeggio (absolute, fixed, relative), pitch, hi-pitch and duty sequences with loop and release points, and 64-step VRC6 saw volumes.
- Effects: 0xy, 1xx, 2xx, 3xx, 4xy, 7xy, Axy, Bxx, Cxx, Dxx, Fxx, Gxx, Mxy, Pxx, Qxy, Rxy, Sxx, Vxx. Exx and the 2A03 sweeps Hxx and Ixx are ignored, and the import says so.
- Frames become patterns in the order in which they play; Bxx sets where the song loops. Frames that never play are kept as patterns outside the order.
- Tempo 0, which 0CC and Dn use for no tempo at all: a row is as many ticks as the speed says, and Fxx is always a speed.
- Speed and tempo: a speed for whole frames becomes the groove or slot grooves. Changes inside a frame, and tempos the tracker does not have, become row lengths.

VRC7, FDS, N163 and S5B modules, and files of FamiTracker versions with other block layouts, are refused with a message.

## How

The module is played tick by tick the way the FamiTracker driver works. Every event starts a macro with what the channel does from there on, so notes, rows and the volume column stay where they were written. A macro is therefore not the same as an instrument: one instrument with different slides, vibrato phases or detunes becomes several macros. Events that sound alike for as long as they are heard share one. If a song needs more than 256, small pitch differences are rounded further, up to a limit.

- Pitch is that of the chip's period, to the nearest 3 cents, written in the pitch and fine columns. Notes keep their sound: FamiTracker's A-3 is 440 Hz, which this tracker calls A-4. The triangle sounds an octave lower than it is written there. Notes above D#6 are written an octave lower with a macro that sounds higher.
- PWM has no triangle or saw wave. The triangle becomes a square, the saw a pulse whose harmonics come closest, both at about the same loudness.
- Noise above 32 kHz is played at 32 kHz and quieter. The short, metallic noise mode is played as ordinary noise.
- After a loop, FamiTracker keeps effects from the end of the song (such as Pxx) that the first pass did not have. Here every pass sounds like the first.

Tests: `tests/ftm-import.mjs` builds modules byte by byte; `tests/tsukite.mjs` checks the built-in song that was made this way.
