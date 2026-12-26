// The songs on the board, changed over the serial line by dist/board-link.mjs. Format: docs/board-link.md
#pragma once
#include <stdint.h>
#define LINK_KEY 0x10                                  // this byte asks for it
enum {LINK_NO_CHANGE, LINK_CHANGED, LINK_PLAY_MEMORY};  // go on; look for songs again; play the one in the memory
// Returns when the other side says so, or 3 s after its last word. The sound buffers must be silent.
// `path` (128 bytes) is the song to go on with, "" = any.
uint32_t link_session(char *path);
