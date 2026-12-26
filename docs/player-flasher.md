# Browser player flasher
Use desktop Chrome/Edge on HTTPS. Choose ESP8266 (4 MB) or classic ESP32 (4 MB),
load the matching firmware and verify SHA-256, select the serial port, Detect
chip, then Flash player and explicitly confirm the write. The merged images
start at 0. No full-chip erase. Unsupported chip magic or mismatch prevents
writes. Back up existing device data before writing. Board must remain powered.
The optional high baud is negotiated before erasing; on failure, reconnect at
115200 and detect again. ROM block checksum and acknowledgement are checked;
no flash readback is provided. Physical boot requires board testing.
The flasher reads the GitHub Pages CI manifest if hosted on the ChatGPT Site;
cache-busted downloads verify SHA-256 and byte length. The terminal supports
timestamp, auto-scroll, copy, TXT, clear and line send. The ESP8266 uses GPIO3
for I2S audio, so UART0 RX needs a separate stopped-audio upload mode.

ESP8266 output profiles: choose Buzzer (250%) for the louder rounded-peak player, or Amp (100%) for cleaner peaks. Both contain the same examples and use identical pins and flash layout. The classic ESP32 player retains its existing runtime volume/output behavior. The legacy manifest remains available for cached older flasher pages.

Audio output selection: ESP8266 supports delta-sigma/PDM and external I²S DAC. Classic ESP32 supports delta-sigma/PDM, external I²S DAC and internal DAC. The flasher displays the corresponding pin mapping. The DAC variants start at 100%; the ESP32 internal DAC is for a line input or amplifier, not direct speaker drive. Older manifest versions are retained for cached frontends.

## Transfer compression (optional)

The default remains **None (ROM)**. The target-specific compression menu also
offers:

- **ESP8266: xz / LZMA**, using the ESPemu RAM-only flasher stub. The browser
  encodes an LZMA1 stream, uploads the bundled stub, verifies its OHAI handshake
  and chip register, and sends checksummed blocks. The stub checks each written
  sector by reading it back, and the browser checks its stream CRC-32. Strict
  mode only: skipped sectors, bad-sector scanning and automatic fallback after
  write/erase are deliberately disabled.
- **Classic ESP32: zlib**, using the ROM's native compressed download commands
  and the browser's CompressionStream. Compressed blocks are checksummed and
  acknowledged; this is not independent full flash readback.

Both modes pad the last firmware sector with FF, validate image and detected chip
before the first destructive command, and restrict writes to the existing merged
player range. A failed upload/write must be followed by manual reset and Detect
before retrying; there is no automatic fallback once writing begins. The ESP8266
ROM cannot accept zlib; unsupported options are disabled before writing. No
third-party GPL stub is bundled. Neither mode provides a general-purpose
partition backup or flash write interface. These paths need validation on real
boards before claiming hardware compatibility.

The MIT-licensed ESPemu encoder and generated stub come from
[ESPemu 36cf93e187708d45432b8f45af5c003bf91d7c97](https://github.com/kouzerumatsukite/espemu/tree/36cf93e187708d45432b8f45af5c003bf91d7c97).
Source and build helper are in `tools/player-xzstub` with the upstream MIT notice
(Copyright (c) 2026 digitake and contributors); only module export/paths and
attribution were adapted. The ESP32 ROM protocol is described in
[Espressif's serial protocol documentation](https://docs.espressif.com/projects/esptool/en/latest/esp32/advanced-topics/serial-protocol.html).

Synthetic codec/protocol checks:
`node --test tests/player-flash-protocol.mjs tests/player-flash-compression.mjs`
(the independent LZMA round-trip test requires stock `xz`).
