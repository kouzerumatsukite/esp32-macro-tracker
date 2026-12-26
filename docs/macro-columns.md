# Pan, phase, fine pitch, and ABS/REL for every macro column

Macros tab → **Advanced** → **Pan, phase, fine and ABS/REL columns**. Hidden by default; a macro that uses any of it always shows them. Nothing here is stored in a macro that does not use it, and such macros sound exactly as before.

Every step of duty, volume, noise, pan, phase and fine is ABS or REL. Click ABS/REL next to a value (or press **R** in the cell) to switch a step, or ABS / REL in the column header to switch the whole column.

## What REL means

REL compares with **what the voice was doing on the last tick before this macro was triggered**. The macro does not need to know which note it follows, which is what a release needs.

| Column | ABS | REL | REL value that changes nothing |
| --- | --- | --- | --- |
| Duty | 0–255 | adds −128…+127, clamped to 0–255 | +0 |
| Volume | 0–255 | part of the volume: old × value / 255 | 255 |
| Noise, where it is on | 0 lowest (16 Hz), 254 = 32 kHz, 255 highest | adds −128…+127, clamped to 0–255; no noise stays no noise | +0 |
| Pan | −127 left, 0 center, +127 right | adds −128…+127, clamped | +0 |
| Fine | −128…+127, in 1/256 pitch step | adds −128…+127, clamped | +0 |
| Phase | sets the wave to value / 256 | turns the wave by value / 256 | +0 (the default) |

- Volume scales instead of adding, so a fade reaches silence from any volume. It uses the macro volume; the volume column of the pattern applies on top as always.
- A voice that never played counts as duty 128, volume 255, no noise, center, fine 0.
- Phase acts once, when a step starts. A REL phase on a one-step loop is also a detune, +1 on every tick at 60 Hz is about 0.23 Hz, but it moves in jumps that start to buzz at larger numbers. Fine does the same without jumps.
- Pitch keeps its own REL, relative to the note.

**+ Release** now makes a release that goes on from any note: all columns REL and unchanged, only the volume fades. Existing releases are not touched.

## Noise and its switch

Noise has a value and a switch of its own in every step, in the normal table too: 16 × 2000^(value / 254) Hz where it is on, plain PWM where it is off. Typing a value switches it on, clearing the cell switches it off, **N** or a click on ON/OFF switches it and keeps the value.

Before, a macro had one list, `noiseFreq`, where 0 meant off and n meant value n − 1. Such macros are still read, sound the same and are saved as they were; they change to `noise` and `noiseOn` when their noise is edited. The Legacy JSON export writes `noiseFreq` as well, for older trackers. A C header has the old encoding as long as no macro of the project has the new one; its comment says which.

Noise went up to 16 kHz before. That left out hats and crashes with energy near the top of hearing: noise clocked at 16 kHz is 4 dB down at 8 kHz and silent at 16 kHz, at 32 kHz it is only 1 dB down at 8 kHz. Projects now carry `"noiseTop": 32000`. Projects, banks and copied macros without it have their noise values multiplied by log 1000 / log 2000 when they are opened, so 254 becomes 231 and still means 16 kHz (rounding moves a clock by at most 1.5 %). Most song modules in `dist/` are written in the old values and go through the same step. Sea Glass and Tin Can Telephone, whose hats and crashes were at the old limit, use the new range, and new songs should set `noiseTop: 32000` too. The Legacy JSON export is written in the old range, with everything above 16 kHz at 16 kHz.

## Fine

Fine divides every pitch step into 256: −128 is half a step down, +127 almost half a step up, and the next pitch goes on from there. Pitch × 256 + fine is therefore one continuous pitch without gaps, and one unit is about 0.1 cent on every note. Slides and vibrato sound the same everywhere; two detuned voices beat twice as fast an octave higher.

The frequency lies on a straight line between the two neighboring pitches, within 0.05 cents of the exact curve. It is set in the step that the wave takes on every sample, so nothing jumps.

## Pan

The center is full volume on both sides and panning lowers the other side: left = min(1, (127 − pan) / 127), right = min(1, (127 + pan) / 127). Songs without pan stay as loud as before. One voice in the center is one oscillator on both sides and always in phase; two voices that should make a center together need *Reset phase on trigger* ([phase-reset.md](phase-reset.md)).

The tracker plays stereo. So does the chip player with `STEREO=1` or `IDAC=1` on the ESP32, with `QUAD=1` on the ESP8266, or with an I2S DAC module on either chip. The other builds have one output and play the average of both sides.

## Around you instead of in front of you

Two voices with the same note, one far left and one far right, are heard as one sound without a place when their waves start at different points. Give both macros an ABS phase in step 0, 0 on the left and 64 (a quarter wave) on the right, and leave the other steps at REL +0. A slow fine pitch swing of a few units, opposite on both sides and back at the start when the macro loops, keeps it alive. A quarter wave also survives on one speaker: the sum of both is 3 dB quieter than two equal waves, where half a wave (128) would lose the note itself. *Overture for a Small Fox* does this wherever a player rests; macros ending in “left ear” and “right ear”. The idea is Kouzy's.

## A place around your head

One voice per ear again, but now as a real head hears it: the ear on the far side gets the sound up to 0.66 ms later and quieter. Later is a phase that depends on the note: delay × frequency × 256, so 0.66 ms at A-3 (220 Hz) is 37. Louder on one side alone stays on a line between the speakers; both together sit outside of the head in headphones. It works best below about 700 Hz. *Paws Around You* walks its whole bass line around the listener this way, and ends with two notes a quarter wave apart that turn until they are one.

## Data

Optional fields of a macro, each with 256 entries: `dutyRelative`, `volumeRelative`, `noise`, `noiseOn`, `noiseRelative`, `pan`, `panRelative`, `phase`, `phaseRelative` (missing = all REL), `fine`, `fineRelative`. Pan and fine are two's complement bytes, like REL pitches. With shared components, an ABS/REL list belongs to its column: a pool entry is then `{"values": […], "relative": […], "on": […]}` with only the lists it needs (`on` is the noise switch), and `pan`, `phase` and `fine` have pools of their own.

The C header adds `pan`, `phase`, `fine` and `modes` to `TrackerMacro` when a project uses them. In the chip player's flash the ABS/REL flags of duty, volume and noise and the noise switch use spare bits of the step's word; pan, phase and fine share one more word per step in the macros that have any of them.
