// The pictures of the demo: plain C with whole numbers only, so the same file runs on the chip and on the PC.
#pragma once
#include <stdint.h>
#include "player.h"
#ifdef __XTENSA__
#define SPARE __attribute__((section(".spare")))        // the ESP8266's instruction RAM: whole words only
#else
#define SPARE
#endif
#define W 128
#define H 48                      // the blue part of a two-colour panel; the 16 yellow rows above it are the scroller
enum {HIT_KICK, HIT_SNARE, HIT_BASS, HIT_LEAD, HITS};
typedef struct {
  uint32_t ms;                    // since the song began
  uint32_t row256;                // where the song is, in rows * 256
  uint16_t since[HITS];           // ms since the last kick, snare, ... (at most 9999)
  uint8_t loud[HITS];             // how loud they are now, 0 to 255
  int16_t lead;                   // pitch of the tune
  uint16_t voice_since[16];       // the same for every voice
  uint8_t voice_loud[16];
} Sync;                             // one for every 10 ms of sound
void demo_picture(uint8_t *px, const Sync *s);        // W * H bytes, 0 black to 255 white as the eye sees it
void demo_scroller(uint32_t rows[16][4], const Sync *s);
void demo_poll(void);             // called every now and then while drawing; sound and display need a hand
extern const uint32_t sine_words[], paw_tile[];
