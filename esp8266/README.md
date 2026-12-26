# Tracker songs on a bare ESP8266

Plays Macro Tracker songs on an ESP8266 with no SDK, no Arduino core and no Wi-Fi: up to 16 PWM voices, engine clocks up to 1920 Hz, sound from one pin, and falling notes on an optional OLED. The boot code comes from [Minespclone](https://github.com/kouzerumatsukite/Minespclone)'s `nosdk8266` target. There is also a version for the classic [ESP32](../esp32/README.md).

## Wiring

Sound comes out of **GPIO3**, the pin marked **RX** (D9 on some NodeMCU boards).

| To listen with | Connect |
| --- | --- |
| Piezo buzzer | GPIO3 and GND, directly |
| Magnetic buzzer (has a coil: a multimeter shows 10 to 100 Ω) | GPIO3 → 100 Ω → capacitor 10 to 100 µF (+ side towards the ESP) → buzzer → GND. The capacitor keeps the constant 1.65 V out of the coil |
| Amplifier module, line-in | GPIO3 → 1 kΩ → signal. 10 nF from signal to GND. Then 10 µF in series to the input (+ side towards the ESP) |
| Bare speaker or headphones | Not directly: the pin can only give about 12 mA. Use an amplifier |
| I2S DAC (MAX98357A, PCM5102) | Build with `OUTPUT_DAC=1`. GPIO3 = DIN, GPIO2 = LRC/WS, GPIO15 = BCLK. This build is stereo (panned voices go left and right); the 1-bit output plays the average of both sides |

The resistor and capacitor remove the 3 MHz bit stream and leave the music. Start with the amplifier turned down.

### Stereo from four pins (`QUAD=1`)

For boards that bring out S2 and S3, such as a NodeMCU (not the Wemos D1 mini). Each side gets a pin and its opposite, so a buzzer between them has twice the swing of one pin and GND:

| | + | − |
| --- | --- | --- |
| Left buzzer | D7 (GPIO13) | D6 (GPIO12) |
| Right buzzer | S3 (GPIO10) | S2 (GPIO9) |

This is for piezo discs. Round black buzzers are often magnetic, with a coil of a few ohms to some tens of ohms, even when they are sold as piezo. Put about 150 ohm in each wire of either kind: a coil can draw far more than the 12 mA of a pin in loud passages, and a piezo is a capacitor that draws strong current pulses at 3.2 MHz (calculated, not measured). A coil gets much quieter that way, so use a small amplifier for it. The `Between D7 and D6` lines of the test below tell which kind is connected. D2 and D1 cannot replace S3 and S2: on a NodeMCU v3 no function of these pins carries SPI data, with any setting of the chip's SPI routing. For a line-in, use D7 and S3, each with its own resistor and capacitors from the table above, and leave D6 and S2 open. The OLED goes to D2/D1, and RX is free, so a serial terminal can send `n` next, `b` back, `+` louder, `-` quieter, `f` faster rain, `s` slower rain and `w` pitch range.

**Test the board first.** S2 is also the HOLD input of the flash chip, which stops the flash when it goes low, and the program with it. Most flash chips can be told to ignore it until power-off. The player does that at every start and tries whether it worked. If the flash cannot let go of S2, it leaves S2 and S3 alone and plays both sides together on D7 and D6.

`QUAD_TEST=1 ./build.sh` makes `build/quadtest8266.bin`: the same player with a hardware test in front, for a board that nobody has tried yet. It takes about 5 seconds and needs a logic analyzer (6 MHz is enough), because the chip reads 0 from its own pins in SPI mode. (It does look at them for a moment after letting them go, which shows levels but not timing.) Connect D7, D6, S3, S2, TX, D3, D4 and RX in any order, plus GND, start a capture of 6 seconds and press reset. Every pin first gives its own number of pulses (D7 one, D6 two, S3 three, S2 four, D3 five, D4 six, RX seven), so the capture tells which channel is which, and the log is on TX. Then come slow transfers, the pin functions that the tables leave open, and a short sound at 80/24, 80/25 and 80/23 MHz. The last part needs no analyzer: it prints what functions 1 to 7 of D2, D1, D7, S3, D3, D4, RX and TX do, with SPI data on them or not. Leave D2 and D1 empty for it.

This build reads the flash at 40 MHz. S2 and S3 are on the flash chip's own lines, and a NodeMCU v3 with probes on them crashed twice at 80 MHz. `FLASH_MHZ=80` brings the faster setting back; the test counts how many blocks come out wrong with it.

### Falling notes on an SSD1306 (128×64, I2C)

| | SDA | SCL | CPU load |
| --- | --- | --- | --- |
| Best | D7 (GPIO13) | D6 (GPIO12) | about 0.5 % |
| Also works | D2 (GPIO4) | D1 (GPIO5) | about 5 % |

The player finds the panel by itself at power-up. Left to right is pitch 0 to 255, two steps per pixel (or -128 to 382, four steps per pixel); louder notes are wider, and a new note has a wide head. New notes appear at the top and fall for 1.3 seconds, or 0.6 to 5 seconds with another rain speed. At the end of a song they fade into dots along with the sound.

### Other pins

- **GPIO0** to GND, for example the FLASH button on a NodeMCU: tap for the next song, hold for the previous one, tap twice to change how fast the rain falls (100, 50, 33, 25, 16 or 12 lines per second), three times to switch between pitch 0 to 255 and the full -128 to 382.
- **GPIO2**: the blue LED blinks with the notes (not in the DAC build).
- **TX, 115200 baud**: song names, CPU load, and `gaps`, which counts sound dropouts and should stay 0.
- If the player stops with `CRASH C=... P=... V=...`: C is the cause, P the address in the program (look it up in `build/player.map`), V the address it wanted.

## Build and flash

```sh
sudo apt-get install gcc-xtensa-lx106 binutils-xtensa-lx106
pip install esptool

./build.sh                       # all built-in examples
./build.sh my-song.esptm         # or your own songs: Export → Project file in the tracker

esptool --chip esp8266 --port /dev/ttyUSB0 --baud 460800 write-flash 0x0 build/tracker8266.bin
```

(`write_flash` in esptool before version 5.) Options go in front: `QUAD=1`, `OUTPUT_DAC=1`, `VOLUME=60`, `VOLUME=250` (about 7 dB louder with rounded peaks, for small buzzers), `OLED=0`, `RAIN=4` (slower rain from the start: 10 ms steps per line, 1 to 8), `FLASH_MHZ=40` if a board does not start at the default 80 MHz.

## Songs without a compiler

With an explicitly reserved, verified blank scratch region, the player can read compact songs (**Export → Song for the chip**, `.esptb`) from LittleFS. Default builds use the built-ins and do not write scratch: [docs/songs-on-littlefs.md](../docs/songs-on-littlefs.md).

## How it works

- `tools/songs-to-c.mjs` squeezes songs into flash: only what changes is stored, in macros as well as in patterns, and the player reads it as it plays ([docs/song-data.md](../docs/song-data.md)). All 32 examples take 355,800 bytes of packed song data; the complete image size is reported by the firmware build. Noise values are an LFSR clock from 16 Hz to 32 kHz; a 15-bit LFSR per voice gates PWM, and duty 255 is noise only. The tool also levels the songs so they are equally loud.
- `src/player.c` is the engine: the same song clock as `dist/engine.mjs` and the same band-limited PWM as `dist/audio-buffer.mjs`, in integer math.
- `src/encode.c` turns each sample into 64 bits (second-order delta-sigma, 3.08 MHz) and `src/audio.c` lets the DMA feed them to the I2S pin. There are no interrupts; about 70 ms is buffered.
- Those 64 bits are two 32-bit words from a table, chosen so that the error the pin still owes stays exactly known. That takes less than half the CPU of working them out bit by bit: 14 % becomes 6 % here and 10 % becomes 4 % on the ESP32 (both in an emulator). The noise below 20 kHz, compared with a full-scale sine:

  | | noise | table in RAM |
  | --- | --- | --- |
  | Bit by bit (`PDM_TABLE=0 ./build.sh`) | -69 to -84 dB, depending on the song | none |
  | Table, ESP32 | -79 dB | 61 KB |
  | Table, ESP8266 (`PDM_SMALL`) | -74 dB | 30 KB |

  `tools/pdm-words.c` finds the words. `tests/encode.mjs` checks the levels and that nothing can leave the table.
- With `QUAD=1`, `src/audio_quad.c` sends the two sides and their opposites through the SPI transmitter in quad mode, 128 bits per pin every two samples (3.2 MHz). It has no DMA, so a timer interrupt refills it 24,038 times per second and starts every transfer at an exact CPU cycle. The transmitter needs a pause in between. Both pins of a pair are level then, so the buzzer sees 0 V, and it matters little if a transfer starts late. The encoder counts the pause as sound that is missing and makes up for it, half in the word before and half in the word after. `QUAD_DIV=24` or `23` leaves more time between two transfers, for a longer pause and rougher treble. `late` in the log counts transfers that began too late and should stay near 0.
- `src/oled.c` draws one new line every 20 ms. The panel's start-line command moves the whole picture down, so only the changed pixels of that line are sent. `src/oled_port.c` sends them: on D7/D6 the bytes go out through the SPI transmitter in dual-line mode, MOSI as SDA and MISO as SCL (the trick from Minespclone's grey OLED modes). Each line waits until its sound is heard, not until it is rendered.
- `src/font.c` is Kouzerumatsukite's kouzuNx7 font.
- `src/files.c` finds songs on a LittleFS partition, with [LittleFS](https://github.com/littlefs-project/littlefs) 2.9.3 in `src/littlefs/`, compiled to read only. It borrows the sound's memory before playback; the bounded validator adds transient stack use.
- `src/boot.c` sets the CPU to 160 MHz and maps the flash.

## Tests

`node tests/player.mjs` (needs `gcc`) plays every example through the C engine and through the tracker, and checks that pitch, duty and volume are identical on every tick and that the audio matches. It also runs the OLED code against a simulated panel, pixel by pixel. `node tests/encode.mjs` exercises the shared one-bit, external DAC and ESP32 internal DAC encoders on the host. `node tests/files.mjs` reads songs from LittleFS partitions.

Checked in [espemu](https://github.com/kouzerumatsukite/espemu), 2026-12-24: all 26 examples, button, song changes, both OLED wirings and the DAC build, with no gaps and at most 19 % CPU. The D7/D6 wiring needs an espemu with the "HSPI-owned I2C pins" fix. Run on a real Wemos D1 mini with the OLED and a buzzer by the owner on 2026-12-24: the 16-voice overture at 1920 Hz plays in time with the falling notes. CPU load on hardware has not been read yet.

`QUAD=1`, 2026-12-25, only in espemu with quad lines and the HOLD input added: left and right match the tracker to better than -45 dB up to 6 kHz (less above: -31 to -44 dB from 8 to 16 kHz), no gaps, 25 % CPU for 16 voices at 1920 Hz plus 5 % for the OLED. Flash chips that take either command for ignoring HOLD, and one that takes none.

On a real NodeMCU v3 (flash ID 16405E), 2026-12-25, with a logic analyzer at 6 MHz. The sound decoded from the pins matches the web app to -56 dB below 2 kHz and -43 dB from 6 to 12 kHz for the test sound (80/24; 80/25 the same), and to -53 dB on the right for the first 7 seconds of a 4-voice song. 469,250 transfers in a row without a break in the rhythm. No late transfers at 80/23, 24 or 25. 35 % CPU for the 4-voice song at 960 Hz, 48.0 kHz. Flash at 80 MHz: in one of five runs 57 of 256 blocks of 4 KB came out wrong while the sound pins moved, in the other four none, and never any with the pins quiet; at 40 MHz none either way. Probes were on S2 and other pins. In a later capture with two magnetic buzzers connected directly, both pairs were opposite in all 13,136,245 bits, no transfer was off the rhythm, and 4.4 seconds of a 16-voice song at 1920 Hz matched to -54 dB (left) and -53 dB (right) below 2 kHz. D6 went high for about half a microsecond in many of the pauses then, which it did not do without the buzzers (their coils push current back into the pin); at worst that adds an error of -26 dB on the left.

The hardened LittleFS draft passed host tests; real-board and target-emulator verification of the safety changes remains pending.
