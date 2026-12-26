# Shared groove timing

The Song order toolbar accepts one frame count or a space/comma-separated repeating list of 1–256 counts, each 1–9999. At tempo 150, each row lasts that many engine ticks. Groove indexing is by logical row, restarting at row zero for every order occurrence; pattern loops resume at their logical loop-start row. Fractional tempo remainder is carried across pattern boundaries just as before. Macros, their dividers, and the engine clock are independent of row duration.

A slot of the song order can have its own groove, see [song-slots.md](song-slots.md). A single row can have its own length, see [row-lengths.md](row-lengths.md).

## As tempo control

With one entry per row, a groove is a tempo curve: `240 240 240 240 260 290 330 400` slows down over eight rows. Entered as a slot groove it belongs to that slot alone, so the same pattern can play in time in one place and slow down in another. Row lengths of the pattern itself, where set, come first. Counts above 256 are useful at high engine rates: at 1920 Hz, a sixteenth note at 60 BPM lasts 480 ticks. Versions of the tracker from before this change cannot open projects that use them.

Existing projects without a groove field retain the exact original speed. New edited projects store `groove: [7, 5]` (for example), alongside `framesPerRow` as a legacy single-duration fallback. The browser, timeline, seek pre-roll, Rainfall, and both native players use the same row-indexed durations. The C header exports count-minus-one bytes and a row-indexed lookup; the player packs four bytes per aligned word for ESP8266 flash-safe reads. Lists with a count above 256 are written as 16-bit values instead (`uint16_t` in the C header, two per word in the player). A single-entry groove needs no additional data words. No per-voice clocks or microtiming offsets are introduced in this version.

Validation: silent timing fixture, variable tempo/odd pattern lengths, loops and exact seek, 1/256/9999 boundaries, malformed input, old project parity, and native packed row ticks.
