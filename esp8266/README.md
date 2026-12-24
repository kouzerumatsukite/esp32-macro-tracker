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
| I2S DAC (MAX98357A, PCM5102) | Build with `OUTPUT_DAC=1`. GPIO3 = DIN, GPIO2 = LRC/WS, GPIO15 = BCLK |

The resistor and capacitor remove the 3 MHz bit stream and leave the music. Start with the amplifier turned down.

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

## Build and flash

```sh
sudo apt-get install gcc-xtensa-lx106 binutils-xtensa-lx106
pip install esptool

./build.sh                       # all built-in examples
./build.sh my-song.json          # or your own songs, exported as JSON from the tracker

esptool --chip esp8266 --port /dev/ttyUSB0 --baud 460800 write-flash 0x0 build/tracker8266.bin
```

(`write_flash` in esptool before version 5.) Options go in front: `OUTPUT_DAC=1`, `VOLUME=60`, `VOLUME=250` (about 7 dB louder with rounded peaks, for small buzzers), `OLED=0`, `RAIN=4` (slower rain from the start: 10 ms steps per line, 1 to 8), `FLASH_MHZ=40` if a board does not start at the default 80 MHz.

## How it works

- `tools/songs-to-c.mjs` packs songs into flash as 32-bit words: only real events are stored, and equal macros and patterns once. Noise frequency bytes (0 = disabled, 1–255 = independent logarithmic 16 Hz–16 kHz LFSR clock) are packed four per flash word, only for macros using noise. A 15-bit LFSR per voice gates PWM; duty 255 becomes noise-only. All 27 examples, including the LFSR Hat Lab comparison, take about 676 KiB of the 960 KiB available. It also levels the songs so they are equally loud.
- `src/player.c` is the engine: the same song clock as `dist/engine.mjs` and the same band-limited PWM as `dist/audio-buffer.mjs`, in integer math.
- `src/encode.c` turns each sample into 64 bits (second-order delta-sigma, 3.08 MHz) and `src/audio.c` lets the DMA feed them to the I2S pin. There are no interrupts; about 70 ms is buffered.
- `src/oled.c` draws one new line every 20 ms. The panel's start-line command moves the whole picture down, so only the changed pixels of that line are sent. `src/oled_port.c` sends them: on D7/D6 the bytes go out through the SPI transmitter in dual-line mode, MOSI as SDA and MISO as SCL (the trick from Minespclone's grey OLED modes). Each line waits until its sound is heard, not until it is rendered.
- `src/font.c` is Kouzerumatsukite's kouzuNx7 font.
- `src/boot.c` sets the CPU to 160 MHz and maps the flash.

## Tests

`node tests/player.mjs` (needs `gcc`) plays every example through the C engine and through the tracker, and checks that pitch, duty and volume are identical on every tick and that the audio matches. It also runs the OLED code against a simulated panel, pixel by pixel. `node tests/encode.mjs` exercises the shared one-bit, external DAC and ESP32 internal DAC encoders on the host.

Checked in [espemu](https://github.com/kouzerumatsukite/espemu), 2026-12-24: all 26 examples, button, song changes, both OLED wirings and the DAC build, with no gaps and at most 19 % CPU. The D7/D6 wiring needs an espemu with the "HSPI-owned I2C pins" fix. Run on a real Wemos D1 mini with the OLED and a buzzer by the owner on 2026-12-24: the 16-voice overture at 1920 Hz plays in time with the falling notes. CPU load on hardware has not been read yet.
