# Shared groove timing

The Song order toolbar accepts one frame count or a space/comma-separated repeating list of 1–256 counts, each 1–256. At tempo 150, each row lasts that many engine ticks. Groove indexing is by logical row, restarting at row zero for every order occurrence; pattern loops resume at their logical loop-start row. Fractional tempo remainder is carried across pattern boundaries just as before. Macros, their dividers, and the engine clock are independent of row duration.

A slot of the song order can have its own groove, see [song-slots.md](song-slots.md).

Existing projects without a groove field retain the exact original speed. New edited projects store `groove: [7, 5]` (for example), alongside `framesPerRow` as a legacy single-duration fallback. The browser, timeline, seek pre-roll, Rainfall, and both native players use the same row-indexed durations. The C header exports count-minus-one bytes and a row-indexed lookup; the player packs four bytes per aligned word for ESP8266 flash-safe reads. A single-entry groove needs no additional data words. No per-voice clocks or microtiming offsets are introduced in this version.

Validation: silent timing fixture, variable tempo/odd pattern lengths, loops and exact seek, 1/256 boundaries, malformed input, old project parity, and native packed row ticks.
