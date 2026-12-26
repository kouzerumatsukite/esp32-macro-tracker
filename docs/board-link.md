# Songs and pins over the serial line

The page [`board.html`](https://kouzerumatsukite.github.io/esp32-macro-tracker/board.html) (**Songs on your board**) talks to a running player on an ESP32, C3, S3, C6, H2 or S2. It lists, adds, plays and removes songs, and changes the pins. No firmware is flashed for that. It needs Chrome or Edge on a computer, and a player built from this version or later. Newer chips remain experimental source builds; the public ROM flasher still supports only the classic ESP32 and ESP8266. The ESP8266 player cannot do it, because its serial input is the sound pin.

## What to expect

- The music fades out while page and player talk, then goes on. If you only looked, the same song goes on where it was.
- **Save** puts a song on the board's LittleFS partition. The page confirms replacement of an existing file; incomplete uploads are refused. As soon as there is one, the player plays the saved songs in the order of their names, instead of the built-in ones.
- **Play** on a new song sends it into the chip's memory only. The flash is not touched, and the song is gone after it ends.
- A contiguous song arrives in memory first and is fully structurally checked, then written into an exclusive hidden staging file, read back and renamed. Host tests interrupt individual flash operations; existing files remain intact. A power loss may leave a hidden staging file consuming space; the next upload uses a different name rather than deleting unknown data.
- Writes are available only for the verified, unencrypted 4 MiB layout (song partition 0x291000–0x3FFFFF). Other layouts can still be read during normal playback. A blank partition must be prepared once; an unknown nonblank partition requires explicit confirmation and should be backed up first. The page verifies the area again immediately before formatting.
- If the page closes in the middle, the player goes on by itself after 3 seconds.

## Pins

Boards that are already soldered can have the buzzer, OLED, button and LED on other pins. The page saves them on the board, or puts them into a firmware file (`player image.bin` → `…-pins.bin`) for the first flash. The [flasher](https://kouzerumatsukite.github.io/esp32-macro-tracker/flasher.html) has the same form for the classic ESP32. A buzzer with one leg on GND needs only one pin: set the other one to None. Flashing a complete image again brings back the usual pins, unless the new file has its own.

Pins that the flash, USB or the start-up need are not offered. Both sides check this (`dist/board-pins.mjs`, `esp32/src/pins.c`).

The block is 24 bytes at 0x9000, in the `nvs` partition, which the player does not use otherwise. The table must have the expected unencrypted NVS partition at 0x9000–0xDFFF. The entire partition must be erased except for a valid tracker pin block; the player refuses other data. An interrupted pin update may revert to the default pins and require a backed-up reflashing procedure. Local image patching verifies the boot and app chip IDs before editing this range.

| Bytes | Meaning |
| --- | --- |
| 0–3 | `TRKP` |
| 4–7 | 1 |
| 8–17 | sound, sound upside down (or BCLK), LRC, right, right upside down, button, LED, LED lit by 1 or 0, SDA, SCL. 254 = usual, 255 = none |
| 18, 19 | 0 |
| 20–23 | CRC-32 of the bytes before |

## The line

115,200 baud on UART0, or the chip's USB port. The player answers where the question came from.

The page sends the byte `0x10` until the player listens. Then every packet stands between two `0xC0`, with `0xC0` and `0xDB` inside written as `DB DC` and `DB DD`:

`what` (1 byte), `number` (1), data, CRC-32 of all that (4, little endian)

The answer has bit 7 of `what` set and the same number; its first data byte is 0 = done or 1 = no. A question without an answer is sent again with the same number, and the player then only repeats its answer.

| What | Data | Answer |
| --- | --- | --- |
| `h` | | version 1, sides, area (0 none, 1 blank, 2 songs, 3 other), output (1 I2S, 2 stereo, 4 internal DAC), then 32 bits each: memory for a song, start and size of the area, bytes used, built-in songs; chip name |
| `l` | song number | size, path, title; nothing if there is no such song |
| `o` | size | a song of this size comes |
| `d` | offset, up to 1,020 bytes | |
| `s` | path | checks the song and saves it: `/name.esptb` or `/songs/name.esptb` |
| `p` | | plays it without saving, and ends the conversation |
| `x` | path | removes that song |
| `f` | `ERASE` | makes the whole area an empty LittleFS |
| `c` | | pins in use, usual pins (10 bytes each), possible pins (64 bits) |
| `w` | 10 pins | saves them for the next start |
| `r` | | starts the chip again |
| `q` | path or nothing | goes on, with that song |

The player's side is `esp32/src/link.c`, the page's `dist/board-link.mjs`. `node esp32/tests/link.mjs` runs both against each other on a PC, with a bad line, a full flash and pulled cables.
