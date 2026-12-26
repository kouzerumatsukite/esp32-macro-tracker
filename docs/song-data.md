# Song data on the chip

`esp8266/tools/songs-to-c.mjs` writes songs for the ESP8266 and ESP32 player, and the export **Song for the chip** puts the same data in a file for [LittleFS](songs-on-littlefs.md). The 32 built-in songs take 355,800 bytes. Nothing is unpacked into RAM: `player.c` reads the bytes as it plays, with a 16-byte `Curve` state for each of eight columns per voice. The writing side is `dist/song-data.mjs` and `dist/squeeze.mjs`.

A song is one array of 32-bit words, because the ESP8266 can only read whole words from flash: tables (order, grooves, where macros and patterns start), then bytes: macros, curves, notes. If the Mixer is used, there is also one word per voice: the volume, 256 = as written, in the low half, and the pan as a signed byte above it.

## Macros

A macro has eight columns: flags, pitch, duty, volume, noise, pan, phase, fine. Its record:

| Byte | |
| --- | --- |
| 0 | ticks per step as a power of two, + 8 = a trigger resets the phase |
| 1 | columns that differ from the default (pitch REL 0, duty 128, volume 255, the rest 0), a bit each |
| 2 | columns that change from step to step, a bit each |
| 3… | for each column in byte 1: its value, or two bytes with the position of its curve |

Flags: 1 pitch, 2 duty, 4 volume, 32 pan, 128 fine are REL; 8 noise is on, 16 noise is REL; 64 phase is ABS.

Every column loops on its own. A volume that fades and a duty with a cycle of four steps become a curve that stops and a curve of four values, whatever the loop of the macro is. Equal curves of different macros are stored once.

## Curves

The first value, then segments. The first byte of a segment is `code << 3 | length`; lengths 1–7 mean 1, 2, 4, 8, 16, 32, 64 steps, with 0 the next byte is the number of steps − 1.

| Code | Steps |
| --- | --- |
| 0 | stay |
| 1 | every step changes by the next byte |
| 2–8 | changes with 1–7 bits each, on top of the lowest change in the next byte |
| 9–15 | values with 1–7 bits each, on top of the lowest value in the next byte |
| 16 | whole bytes |
| 17–29 | changes with few bits and a fixed lowest change (`SMALL_STEPS`) |
| 30 | only first: a table follows, its size and values. The curve is then made of positions in it |
| 31 | the end. Length 0: stays. 1, 2: back to a value (next byte), one or two bytes with how far to go back |

Bits are packed from the lowest, and each segment starts on a new byte. The writer tries every way to split a curve and keeps the smallest.

## Notes

One byte per event, `kind << 5 | last of its row << 4 | voice`, followed by what the voice does not have yet in this pattern:

| Kind | Followed by |
| --- | --- |
| 0 | macro, base, volume |
| 1 | macro, base |
| 2 | the same macro again: base, volume |
| 3 | the same macro again: base |
| 4 | the same macro and base again |
| 5 | base only, no trigger |
| 6 | volume only |
| 7 | in place of voice and last: 1–29 empty rows; 30: the next byte + 1 empty rows; 31: play a phrase from another place, two bytes position and one byte number of events − 1 |

A phrase is only borrowed from notes that are written out, so the player has one place to return to.

## Big songs

With more than 256 macros, or more than 64 KB of curves, macro numbers in the notes take two bytes and the positions of curves three (`wide` in `Song`). A song file then has version 3 with bit 31 of header word 23 set. Long macros without wide addresses also use version 3, but with that bit clear. Validated version 2 files retain the original count metadata and narrow byte encoding.

Tests: `tests/song-data.mjs` unpacks it in JavaScript, `esp8266/tests/player.mjs` compares `player.c` with the tracker on every tick of every built-in song, and of one with 300 macros of up to 16,384 steps at 1920 Hz.
