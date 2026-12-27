# Demos for an ESP8266 and a small OLED

Songs of the tracker with moving pictures, on a bare ESP8266 and a 128x64 SSD1306. No SDK, no interrupts. The greys are real: the panel shows two to four one-bit pictures one after another, each half as bright as the one before (the trick of Minespclone's grey OLED modes).

| | |
| --- | --- |
| `neon-tail` | The song as a classic demo: twister, tunnel, voxel city, mirror ball, and a fox who runs through all of it |
| `overture` | "Overture for a Small Fox" as the beginning of a game that does not exist yet, with dialogues and a small tile engine |

## Wiring

| | |
| --- | --- |
| OLED SDA | **D7** (GPIO13) |
| OLED SCL | **D6** (GPIO12) |
| OLED VCC, GND | 3V3, GND |
| Sound | GPIO3 (RX), as for the player |

An OLED on D2 (SDA) and D1 (SCL) works too, but those pins are too slow for greys, so there it shows dots.

The FLASH button: a tap changes between 4, 8 and 16 shades (50, 33 or 25 whole pictures a second; more shades flicker more). Holding it for 0.6 s makes every plane 0.5 ms longer, from 10 up to 13 ms, then on from 8 ms. Try that if dark bands move over the picture: 10 ms fits panels that draw 101 pictures a second or more. The serial port (115200) says what is set.

There are no flashes of the whole screen. The first snare roll of Neon Tail makes the picture a little brighter with every hit, and some transitions have a bright edge.

## Build

`./build.sh neon-tail` or `./build.sh overture` makes `build/NAME-demo.bin`, to be flashed at 0x0. It needs what the player needs, and python3 with numpy, opencv-python and cairocffi for the pictures. `GREY_BITS=2|3|4` sets the shades at the start, `GREY_SPI_DIV=10` the speed of the OLED: 80 MHz / 10 is 2.6 Mbit/s, far above the 400 kbit/s of the data sheet. If the picture has wrong dots, try 16 or 20.

`PC=1 ./build.sh NAME` makes `build/NAME/host`, which draws the same pictures into a file: `host VIDEO SOUND PLANES`.

## Change the Overture

No C needed for these, just build again:

- `overture/world.txt` is the map, a letter for every tile. Kouzy finds his own way over it, and jumps where a step or a hole comes.
- `overture/story.txt` says who says what and when, with which face and pose, and where Kouzy is at which beat, and whether he walks, trots, runs or flees. Times are beats of the song, so the story slows down and rushes with the orchestra. The letters move in the mood of the face: scared ones tremble, angry ones shake, happy ones bounce, sleepy ones fade. `[big shake]` and the like in front of a line choose something else, `shout` puts big letters into the picture, and `effect` sparkles, hearts, fireworks and shooting stars. `sky` lets sun, moon, clouds, a comet and an aurora travel across the sky. `|` turns the page, and the speech bubble grows with the words. The top of the file lists everything.
- `overture/art/` has every picture as a PNG: grey, with transparency, frames side by side (`FRAMES` in `gen.py` says how many). `gen.py` can also make blank boxes with a name on them for pictures that are still to be drawn: `PLACEHOLDERS`.

The orchestra: a fox plays the violin, a rabbit the cello, a badger the bass, a deer the horn, an owl the trumpet, a squirrel the harp, a raccoon the drum and a mouse the cymbals. Each of them plays when their voice of the song does. The clarinet is Kouzy, and the flute is a secret until the fifth scene.

## How it is made

- `draw.h`: glows, sprites, text and the transitions. In a transition both scenes keep moving: the old one is drawn first and waits in instruction RAM.
- `NAME/scenes.c`: the pictures. Whole numbers only, 128x48 bytes, brightness as the eye sees it.
- `sync.c`: notes down for every 10 ms of sound what every voice does.
- `quant.c`: brightness to bit planes, with a fine pattern for what lies between two shades.
- `grey.c`: the panel's timetable.
- `main.c`: all of it together. The sixteen voices of the Overture take 17 % of the time, and its pictures 5 to 28 ms of the 30 there are.

Want to work on the demos? [`workshop/`](workshop/README.md) has the state of things, open jobs and the tools for cutting pictures and testing.
