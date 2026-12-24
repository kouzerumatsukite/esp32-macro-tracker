// Register-level tests: no song data or audio synthesis needed.
#include <assert.h>
#include <stdio.h>
#include "player.h"
const PitchStep pitch_steps[511] = {0};
const uint32_t noise_steps[256] = {0};
static uint32_t pixels(const uint32_t *r) {
  uint32_t n = 0;
  for (unsigned w = 0; w < 4; ++w) n += __builtin_popcount(r[w]);
  return n;
}
int main(void) {
  Player p = {0};
  uint32_t r[4], dummy = 0;
  p.voices = 1;
  p.v[0].macro = &dummy;
  p.v[0].duty = 128;
  p.v[0].volume = 24;
  p.v[0].pitch = 128;
  player_rain(&p, r);
  assert(pixels(r) == 1 && r[2] == 0x80000000u);
  player_rain(&p, r); // faster rain than engine tick: held note must not disappear
  assert(pixels(r) == 1 && r[2] == 0x80000000u);
  rain_wide = 1;
  p.v[0].pitch = PITCH_MIN;
  player_rain(&p, r);
  assert(pixels(r) == 1 && r[0] == 0x80000000u);
  p.v[0].pitch = PITCH_MAX;
  player_rain(&p, r);
  assert(pixels(r) == 1 && r[3] == 1u);
  p.v[0].duty = 255;
  player_rain(&p, r);
  assert(pixels(r) == 0);
  p.v[0].noise_freq = 255;
  player_rain(&p, r);
  assert(pixels(r) == 1 && r[3] == 1u);
  p.v[0].volume = 0;
  player_rain(&p, r);
  assert(pixels(r) == 0);
  puts("PASS: rain hold, wide endpoints, noise and mute register cases");
}
