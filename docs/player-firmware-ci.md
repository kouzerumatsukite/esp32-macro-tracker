# Bare-metal player firmware in CI

The tracker Pages workflow runs the web tests, checks native player register
parity and encoders, and cross-compiles the complete example catalog for both
chips. The tools use the existing player build scripts, not a separate song
export. A new example registered in `dist/examples.mjs` is included in both
binaries on the next successful main build.

All six images are available as GitHub Actions artifacts (three per chip) and
deployed atomically alongside the same website revision:

- `firmware/manifest-v3.json` — schema 3; all six audio variants, with output mode and startup volume.
- `firmware/manifest-v2.json` — schema 2, three profiles; `firmware/manifest.json` — backward-compatible schema 1 with the original two images; source commit SHA; target ID/chip,
  display name, binary filename, flash offset, byte size, SHA-256.
- `firmware/tracker8266.bin` — ESP8266 Amp (100% volume) complete image, address `0x0`, 4 MB
  flash configuration. The flash-mapped section begins at `0x10000`; the
  firmware must fit the first 1 MiB.
- `firmware/tracker8266-buzzer.bin` — ESP8266 Buzzer (250% volume, rounded peaks), same GPIO and flash layout.
- `firmware/tracker8266-i2s.bin` — external I²S DAC, 100% volume.
- `firmware/tracker32-i2s.bin` — external I²S DAC, 100%.
- `firmware/tracker32-idac.bin` — classic ESP32 internal DAC, 100%.
- `firmware/tracker32.bin` — complete classic ESP32 image, address `0x0`,
  4 MB flash configuration. Includes bootloader at `0x1000`, partition table
  at `0x8000`, boot_app0 at `0xE000`, and the player app at `0x10000`.
  The app must fit its 1.25 MiB partition.

The canonical hosted firmware URLs are under
`https://kouzerumatsukite.github.io/esp32-macro-tracker/firmware/`. A second
frontend should read that manifest and resolve its filename relative to the
manifest URL, verify the downloaded size and SHA-256, and require the actual
connected chip to match the manifest before allowing a write.

Both chips are standard player builds with OLED support and their documented
default audio pins. ESP8266 outputs single-ended bitstream on GPIO3; classic
ESP32 outputs differential on GPIO25/26. This is **not** firmware for ESP32-S2,
S3, C3 or another newer SoC. Flashing these full images overwrites the existing
firmware and portions of flash covered by the merged image; back up anything
you need first. There is no automatic flash or erase in CI.

The build jobs run on pushes/PRs and workflow dispatch; only main publishes.
If either target fails, including catalog capacity limits or absent images,
the new Pages deployment is blocked and the last successful firmware/site
remain available. Newer main runs supersede older ones.

The ESP8266 toolchain comes from Ubuntu packages; the classic ESP32 compiler
is the official Espressif 12.2.0 release, downloaded with a checked SHA-256 and
cached. Both use esptool 4.8.1. For local builds, see
[ESP8266](../esp8266/README.md) and [ESP32](../esp32/README.md).
