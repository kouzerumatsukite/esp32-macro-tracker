# Custom song library (ESP32 family, 4 MiB)

The flasher's **Custom library** tab packs only selected examples, with the existing
lossless .esptb encoder. LittleFS v2.9.3 runs in a separate browser worker, creating
a new RAM image, not changing your project. Songs are numbered by catalog order.
Each file must fit 96 KiB (the player's existing SRAM slot); the whole partition
is 0x16F000 bytes (367 × 4096). A full image is downloaded even when sparsely used.
At least one song is required. The dedicated zero-catalog firmware uses the same
boot/partition layout, and remains silent if no valid songs can be opened.
Original project files and built-in firmware variants remain unchanged.
At this review, all 33 catalog songs fit: 368,672 packed bytes, 471,040 allocated
LittleFS bytes out of 1,503,232. Largest song 54,816 bytes; no oversize songs.

**Exact layout**: the common checked-in Arduino-compatible partition table
at 0x8000 declares data subtype 0x82, label `spiffs`, start 0x291000, size 0x16F000,
end-exclusive 0x400000. The player reads LittleFS there, not SPIFFS. Do not treat
other layouts or encrypted partitions as equivalent. Classic ESP32, C3, S3, C6, H2 and S2 use the same image and partition geometry. Select the exact chip and supported audio output when downloading empty-catalog firmware. The five newer families remain experimental on physical hardware. All variants accept the common 96 KiB/song limit; some have more RAM for songs via the USB manager.
ESP8266 cannot use the custom tab because loading .esptb requires verified,
explicit mapped-flash scratch ownership; no automatic scratch erasure is added.

## Installation (offline CLI)

The ROM-only browser flasher has no readback / backup capability; the custom tab
never writes a partition. Use a desktop terminal, Python, and esptool 4.8.1.
Before installing **any firmware**, keep a complete backup of the board
(`python -m esptool --chip CHIP --port PORT read_flash 0 0x400000 backup-before-firmware.bin`
after verifying physical flash size with `flash_id`; replace `CHIP` with `esp32`, `esp32c3`, `esp32s3`, `esp32c6`, `esp32h2` or `esp32s2`). If the table differs or
the existing firmware/data must be retained, stop rather than installing a
merged image. The empty firmware download is a merged boot+app image (address 0),
and normal firmware flashing can erase existing NVS and boot metadata within this
range. Installing it is a separate decision; use only a compatible board
already dedicated to this player and retain the backup. The regular flasher can
load the downloaded empty-catalog local .bin with its own confirmation.

For the **library partition**, use the script from the repository root (substitute
your port and file paths). First run a read-only preparation:

```sh
python tools/install-library.py --chip CHIP --port PORT --image tracker-songs-littlefs-0x291000.bin --backup library-before.bin
```

For actual writing run again with a new backup path and `--write`:

```sh
python tools/install-library.py --chip CHIP --port PORT --image tracker-songs-littlefs-0x291000.bin --backup library-before-write.bin --write
```

It reads flash ID/size, MAC and full flash; checks matching chip headers and exact partition table; checks ROM security flags and encryption status on newer families;
writes and rereads a complete exclusive backup; refuses unknown/nonblank data;
then requires typing `REPLACE TRACKER SONGS`. It rechecks the same board and all
flash bytes before writing exactly the one partition, and reads the whole chip
afterwards to verify every byte against the saved backup and generated image.
No whole-chip erase, no repartition, no autoformat, no write outside that interval.
It is safe to rerun with an already-identical library, which performs no write.
To replace an existing known library, supply `--previous path-to-exact-old-image.bin`.
If the partition is different, damaged or contains other data, it refuses; do
not erase it simply to get past this check. A power loss during the explicit
whole-partition replacement can leave the library unbootable; the verified backup
is the recovery image. Firmware will stay silent if no valid song is found.

Use the USB song manager on the running player to add individual .esptb files instead, if desired. No real-board test is implied by host tests; validate on a spare, backed-up
device. Browser direct writing remains unavailable until a vetted readback and
physical-capacity/partition probe can be integrated.
