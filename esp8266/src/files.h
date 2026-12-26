// Songs from a LittleFS partition: .esptb files, made by the tracker (Export) or tools/song-files.mjs.
// Shared by the ESP8266 and the ESP32.
#pragma once
#include "player.h"

// Looks for song files. Returns how many can be played; 0 = no partition or no songs, play the built-in ones.
// Only before the sound starts. The ESP8266 borrows `work` while it looks, the ESP32 has memory of its own.
uint32_t files_start(uint32_t *work, uint32_t bytes);
// Song number `index`, valid until the next call. 0 if it cannot be read any more.
const Song *files_song(uint32_t index);

#ifdef ESP32
// ---- For link.c, which changes the songs over the serial line. Song files only, and only inside the partition. ----
enum {AREA_NONE, AREA_BLANK, AREA_SONGS, AREA_OTHER};  // no partition, nothing in it, a LittleFS, something else
typedef struct {uint32_t state, base, bytes, used;} FilesArea;
void files_area(FilesArea *area);                      // looks again; the other calls need AREA_SONGS
uint32_t files_entry(uint32_t index, char *path, char *title, uint32_t room, uint32_t *bytes);   // 0 = there are no more
uint32_t files_path_good(const char *path);            // "/name.esptb" or "/songs/name.esptb"
int files_format(void);                                // all of these: 0 = done
int files_remove(const char *path);
int files_save(const char *path, uint32_t bytes);      // the song in the memory, in place of one with the same path
uint32_t *files_memory(uint32_t *room);                // where the song from files_song() is, too
uint32_t files_memory_good(uint32_t bytes);            // is that a whole, valid song?
const Song *files_memory_song(void);
uint32_t files_find(const char *path);                 // its number for files_song(), 0 if it is not there
#endif
