# Tracker songs on a bare ESP32

The [ESP8266 player](../esp8266/README.md) for the classic ESP32 (DevKit, Lolin32, ESP32-WROOM and -WROVER): no ESP-IDF, no Arduino core, no Wi-Fi. Up to 16 PWM voices, engine clocks up to 1920 Hz, and falling notes on an optional OLED. Not for the S2, S3, C3 and other newer chips, which have different registers.

The boot and clock code comes from [Minespclone](https://github.com/kouzerumatsukite/Minespclone)'s `nosdk32` target. The engine, font, titles and main loop are the ESP8266 player's files; only what is in `src/` here differs.

## Wiring

**GPIO25** gives the sound and **GPIO26** gives the same sound upside down.

| To listen with | Connect |
| --- | --- |
| Piezo buzzer | Between GPIO25 and GPIO26. This gives twice the swing of one pin and GND |
| Magnetic buzzer (has a coil: a multimeter shows 10 to 100 Ω) | Prefer a suitable external driver for low-ohm coils. If connecting between GPIO25 and GPIO26 via series resistance, size it to keep peak current within both GPIO ratings; 33–100 Ω is not necessarily safe for every coil. Equal average pin voltage removes DC coil bias, not peak current. |
| Amplifier module, line-in | GPIO25 → 1 kΩ → signal. 10 nF from signal to GND. Then 10 µF in series to the input (+ side towards the ESP). Leave GPIO26 open, and never connect it to GND |
| Bare speaker or headphones | Not directly. Use an amplifier |
| Amplifier or line-in, without a filter | Build with `IDAC=1`: the chip's own DAC, left on GPIO25 and right on GPIO26. Only 10 µF in series to the input (+ side towards the ESP). Too weak for a buzzer or speaker |
| I2S DAC (MAX98357A, PCM5102) | Build with `OUTPUT_DAC=1`. GPIO25 = DIN, GPIO26 = BCLK, GPIO27 = LRC/WS |

### Stereo

Macros can place their voice left or right (the Pan column). The normal build has one output, so it plays the average of both sides. For two sides:

| Build with | Left | Right |
| --- | --- | --- |
| `STEREO=1` | GPIO25, and GPIO26 upside down | GPIO27, and GPIO14 upside down |
| `IDAC=1` | GPIO25 | GPIO26 |
| `OUTPUT_DAC=1` | left channel of the module | right channel |

With `STEREO=1`, connect one piezo buzzer between GPIO25 and GPIO26 and another between GPIO27 and GPIO14. For a stereo line-in, give GPIO25 and GPIO27 each their own resistor and capacitors from the table above, and leave GPIO26 and GPIO14 open. The wiring of the normal build also works, but then you hear only the left side. A MAX98357A module plays one channel or both mixed, depending on its SD pin; a PCM5102 plays both.

SSD1306 OLED (128×64, I2C): **SDA = GPIO21, SCL = GPIO22**. The player also looks on SDA/SCL 23/19, 5/4 (Lolin32 boards with a built-in OLED), and **32/33**. The last pair is on the same header as default stereo audio pins (25/26 and 27/14) on common 30-pin ESP32-WROOM DevKits. Use 3.3 V power and pull-ups, not 5 V; the 3V3 pin may be on the other header. Detection skips the new pair if a 32 kHz RTC crystal is powered or GPIO32/33 is reserved by audio or LED configuration.

- **BOOT button** (GPIO0): tap for the next song, hold for the previous one, tap twice to change the rain speed, three times for the full pitch range.
- **Serial terminal, 115200 baud**: `n` next, `b` back, `+` louder, `-` quieter, `f` faster rain, `s` slower rain, `w` pitch range 0 to 255 or -128 to 382. It also prints song names, CPU load, `gaps` (sound dropouts, should stay 0) and the measured sound clock (should say 48.0 or 48.1 kHz).
- **LED** on GPIO2 blinks with the notes. For a Lolin32: `LED="-DLED_PIN=5 -DLED_ON=0" ./build.sh`.

The volume starts at 250 %, which rounds off the peaks and suits a small buzzer. For an amplifier or DAC module, `VOLUME=100` sounds cleaner; it is the default with `IDAC=1`.

## Build and flash

Needs `node`, `esptool` and `xtensa-esp32-elf-gcc`. The script finds the compiler of PlatformIO, ESP-IDF or the Arduino ESP32 core by itself.

```sh
./build.sh                       # all built-in examples
./build.sh my-song.esptm         # or your own songs: Export → Project file in the tracker

esptool --chip esp32 --port /dev/ttyUSB0 --baud 460800 write-flash 0x0 build/tracker32.bin
```

(`write_flash` in esptool before version 5.) `tracker32.bin` is one file for address 0 and replaces everything the board had, saved settings included. To update only the player later, write `build/app.bin` to 0x10000. Options go in front: `STEREO=1`, `IDAC=1`, `OUTPUT_DAC=1`, `VOLUME=100`, `OLED=0`, `RAIN=4` (slower rain from the start), and `PINS="-DAUDIO_PIN=18 -DAUDIO_PIN_2=19"` for other sound pins (also `RIGHT_PIN` and `RIGHT_PIN_2`; any of 4, 5, 14, 18, 19, 21 to 23, 25 to 27).

## Songs without a compiler

Put songs (**Export → Song for the chip**, `.esptb`) on the board's LittleFS partition, and the player plays those in place of the built-in ones: [docs/songs-on-littlefs.md](../docs/songs-on-littlefs.md).

## How it works

- `src/audio32.c`: I2S0 sends 64 bits per sample (second-order delta-sigma, 3.08 MHz) from a DMA ring, without interrupts. The GPIO matrix copies the signal to a second pin and inverts it, at no cost. With `STEREO=1` the right side has I2S1 and a DMA ring of its own. Both divide the same clock and start together, so they stay in step.
- With `IDAC=1` the same DMA feeds the internal 8-bit DAC at 192 kHz, four steps per sample. Dither and second-order noise shaping hide the coarse steps: calculated noise is about 22 dB lower (A-weighted) than plain 8-bit, and notes smaller than one step stay audible instead of vanishing. The real DAC adds its own noise and distortion on top.
- `src/oled_port32.c`: the SPI2 transmitter in dual-line mode makes the I2C signals, and one DMA transfer carries a whole line of falling notes. At start it sends a test pattern and reads the pins back, to learn which SPI line is which. If neither order fits, it uses plain GPIO.
- `src/boot32.c`: stops the watchdogs and sets the CPU to 240 MHz.
- `boot/` holds the second-stage bootloader (DIO, 40 MHz), `default.csv` partition table and `boot_app0.bin` from Espressif's [arduino-esp32](https://github.com/espressif/arduino-esp32) 2.0.17 (bootloader from ESP-IDF, Apache 2.0).

## Checked so far

In QEMU with added models of I2S0, SPI2, the GPIO matrix and an SSD1306, 2026-12-24: all 26 examples with no gaps, the three OLED wirings, both SPI line orders, the GPIO fallback, button, serial keys and both DAC builds. The decoded sound matches the web app's renderer to better than -50 dB (-43 dB with the internal DAC, noise included).

Stereo, 2026-12-25, only in QEMU (with a model of I2S1 added) and host tests: `STEREO=1`, both DAC builds and the ESP8266's I2S output play left and right as the web app does, to better than -43 dB below 12 kHz, for songs with every macro panned (16 voices at 1920 Hz: no gaps, 10 % CPU). Both sides start together. The normal build still sends the same bits as before. Not yet tried on a real board, nor which side of the internal DAC is which.

On a real ESP32 DevKit, by the owner on 2026-12-25: the buzzer between GPIO25 and GPIO26 (much louder than on the ESP8266), the BOOT button, and the OLED on all three pin pairs through the SPI hardware. A video of Hat Lab v3 (1920 Hz) stays in time. The log shows no gaps, a 48.0 kHz sound clock and 17 % CPU for 4-voice songs (QEMU says 10 %, because it does not count flash and memory delays). Not yet tried on hardware: the internal DAC and an I2S DAC module.

Host integration checks after applying these patches: 27 existing-song variants plus a noise-register fixture, 1,258,230 matching engine ticks, 3,000 OLED lines, and all three encoder modes tested with a DC-register sweep and undefined-behavior sanitizer (`node ../esp8266/tests/encode.mjs`). These are host checks, not new QEMU or real-board measurements.

The hardened LittleFS draft passed host tests; real-board and target-emulator verification of the safety changes remains pending.
