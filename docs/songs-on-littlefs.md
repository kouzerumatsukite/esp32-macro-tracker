# Songs on LittleFS

The easiest way on the ESP32 family: connect the board and use the page **Songs on your board** ([board-link.md](board-link.md)). What follows is for making the partition yourself, and for the ESP8266.

The ESP8266 and ESP32 players can discover compact playback files in the root
of an existing LittleFS partition or its `songs` folder. If accepted external
songs are present, the player uses that list; otherwise it falls back to the
unchanged built-in songs. No compiler is needed for new song data.

1. In the tracker: **Export → Song for the chip**. This makes `my-song.esptb`.
   (`node esp8266/tools/song-files.mjs data my-song.esptm` exports many files.)
2. Add the files to a known, backed-up LittleFS partition with your existing
   filesystem uploader. They play in name order, root first.
3. Start the board again.

Keep the editable `.esptm` project. A playback-only `.esptb` cannot be imported
as an editable project. Version 1 files from the earlier unpublished prototype
must be exported again; version 2 is the first structurally validated format.

## Storage safety

The ESP8266's filesystem backend is compiled read-only; it never formats, creates,
updates or deletes any LittleFS file. The ESP32 player writes only when somebody asks for
it over the serial line ([board-link.md](board-link.md)), and playing never does. Its read callback confines every block
access to the verified partition. Filesystem geometry is bounded against the
physical chip's JEDEC capacity, not supplied file data. ESP32 uses the actual
partition table, rejecting invalid/overlapping entries and encrypted flash
or encrypted partitions; it never probes the sector before a partition.
A flag-free SPIFFS/LittleFS data partition may be mounted read-only if it contains
valid LittleFS. The USB manager enables writes only in the unencrypted 4 MiB player layout at 0x291000–0x3FFFFF, never automatically formats it, and refuses other layouts. Songs are fully structurally validated on every reload, not merely checked against a cached checksum.

The ESP8266 looks only at known Arduino-layout candidate starts (1, 1.5, 2,
3 MiB) above its mapped program window and below the final 32 KiB reserve.
It supports 4–64 KiB power-of-two LittleFS blocks when they fit the bounded
region; an unrecognised or damaged filesystem falls back to built-in songs.

**ESP8266 scratch writes are disabled by default.** A native image must be
explicitly built with `TRACKER_SCRATCH_START` set to the start of an already
dedicated, erased, sector-aligned scratch area strictly behind the linked
program and below 1 MiB. Do not choose an address based on a guessed free
space value. Verify the actual chip geometry and image end, and back up
anything in that area first. The loader reuses a byte-identical cached song
or programs a completely erased, bounded destination. It has no flash erase
path. Any nonblank conflicting/partially written area is refused unchanged,
not overwritten or auto-repaired. Updating cached songs therefore requires
deliberate offline clearing of the specifically reserved scratch area after
checking its contents; it is not an automatic firmware operation.

Do not run whole-partition image upload commands against a device with
unknown data. For a new blank or verified backed-up partition only, use the
existing Arduino LittleFS uploader or the correct mklittlefs/esptool workflow
for that exact layout. Flashing arbitrary LittleFS images overwrites the
destination; this firmware cannot guarantee other tools preserve files.

## Loading and caveats

ESP32 loads one song into its separate 96 KiB RAM area at a song boundary
(newer chips: C3 128 KiB, S3 144 KiB or 112 KiB with `STEREO=1`, C6 192 KiB, H2 and S2 96 KiB).
All files are validated at power-up; when a song is loaded again its checksum
must be the one of the validated file.
ESP8266 streams validation through a 64-byte cache and copies approved files
into the explicitly reserved scratch space before audio starts. The whole
payload is checked for checksum, table and name bounds, order, voices,
clock/tempo, macro records, curves, event tokens, borrowed phrases, grooves
and mixer ranges before playback. Checksum alone is not sufficient.
A bad file, unknown version, failed read or inadequate space is skipped.

The current code is a reviewed host-tested draft, not confirmed on a physical
board. The ESP32 RAM mapping and cache-remap logic, inherited stack range,
real flash timing and possible audio gaps when loading an external file
between tracks require target and board tests. ESP8266 JEDEC detection and
actual scratch placement must be validated before enabling its optional
write path. For uploads over USB see [board-link.md](board-link.md).

## File format (versions 2 and 3)

32-bit words, little endian. Written by `songFile()` in `dist/song-data.mjs`,
read by `esp8266/src/files.c` and validated by `esp8266/src/esptb.c`.

| Word | Meaning |
| --- | --- |
| 0 | `ESPT` |
| 1 | version = 2 (ordinary) or 3 (long macros or wider addresses) |
| 2 | number of words |
| 3 | checksum of words 4 onward: rotate left by five, add |
| 4–9 | byte stream, macro, pattern, order table offsets; curve/note offsets in the byte stream |
| 10–15 | order entries, voices, engine milliHz, frames/row, tempo, seconds |
| 16, 17 | normalized amplitude per unit for one/two outputs |
| 18–21 | groove pointer, groove length, slot grooves, mixer; 0xFFFFFFFF = unused |
| 22 | ASCII zero-terminated title pointer |
| 23 | macro count bits 0–15 (1–256 narrow; up to 1,024 wide), pattern count bits 16–30 (1–256), bit 31 = wide encoding (version 3 only) |
| 24… | [packed song data](song-data.md) |

Data offsets count from word 24. Ordinary v2 payloads and headers remain unchanged. V3 allows up to 16,384 steps per macro; wide v3 stores 16-bit trigger macro IDs and 24-bit curve positions. Structural validation checks both versions, including bounded backward loop targets.

The `esp8266/tests/files.mjs` fixture creates LittleFS images and compares
each accepted song against the same packer; it also tests corrupted files
with intentionally recomputed checksums, unknown versions, partition
bounds, nonblank scratch refusal and preservation of the source partition.
