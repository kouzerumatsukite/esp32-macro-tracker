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
