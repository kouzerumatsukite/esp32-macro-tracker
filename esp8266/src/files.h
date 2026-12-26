// Songs from a LittleFS partition: .esptb files, made by the tracker (Export) or tools/song-files.mjs.
// Shared by the ESP8266 and the ESP32.
#pragma once
#include "player.h"

// Looks for song files. Returns how many can be played; 0 = no partition or no songs, play the built-in ones.
// Only before the sound starts. The ESP8266 borrows `work` while it looks, the ESP32 has memory of its own.
uint32_t files_start(uint32_t *work, uint32_t bytes);
// Song number `index`, valid until the next call. 0 if it cannot be read any more.
const Song *files_song(uint32_t index);
