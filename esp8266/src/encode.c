// Samples to what the I2S transmitter sends.
#include "audio.h"

uint32_t audio_volume = VOLUME;

// Louder than the songs' own level: round the peaks off (x - x^3 / 2.27) instead of cutting them.
// The curve levels out at 0.58 of full scale. With more, dense songs make the delta-sigma loop lose
// track now and then, which clicks; at 0.58 none of the examples does so from start to end.
#define ROUND_END (FULL_SCALE / 100 * 87)
static inline __attribute__((always_inline)) int32_t round_off(int32_t x) {
  if (x > ROUND_END) x = ROUND_END;
  if (x < -ROUND_END) x = -ROUND_END;
  const int32_t t = x >> 12, square = (t * t) >> 14;
  return x - ((t * square) >> 12) * 451;
}

#if OUTPUT_IDAC
// Eight bits alone would give 256 coarse steps, and quiet notes would crackle. So the DAC gets four
// steps per sample. Each is rounded with a little random dither, which turns the rounding error into
// even noise, and the error of the last two steps is fed back, which moves that noise above hearing.
#define STEP_BITS 19                                   // FULL_SCALE is 128 DAC steps
#define ROOM (FULL_SCALE / 32 * 31)                    // leaves space for the feedback
HOT __attribute__((optimize("O2"))) void audio_encode(uint32_t *out, const int32_t *mix) {
  static int32_t keep1, keep2;
  static uint32_t random = 1;
  int32_t e1 = keep1, e2 = keep2;
  uint32_t r = random;
  const uint32_t loud = audio_volume > 100u;
  for (const int32_t *end = mix + AUDIO_BLOCK; mix < end; ++mix) {
    int32_t x = *mix;
    if (loud) x = round_off(x) + (round_off(x) >> 1);  // no 1-bit loop here, so there is room for more
    if (x > ROOM) x = ROOM;
    if (x < -ROOM) x = -ROOM;
    x += FULL_SCALE;                                   // silence is the middle, 1.65 V
    for (uint32_t w = 0; w < 4u; ++w) {
      r = r * 1664525u + 1013904223u;
      const int32_t want = x + 2 * e1 - e2;
      int32_t code = (want + (int32_t)(r >> (32 - STEP_BITS))) >> STEP_BITS;
      if (code < 0) code = 0;
      if (code > 255) code = 255;
      e2 = e1; e1 = want - (code << STEP_BITS);
      if (e1 > 1 << 21) e1 = 1 << 21;
      if (e1 < -(1 << 21)) e1 = -(1 << 21);
      *out++ = (uint32_t)code * 0x01000100u;           // the DACs take the upper byte of each half
    }
  }
  keep1 = e1; keep2 = e2; random = r;
}
#elif OUTPUT_DAC
void audio_encode(uint32_t *out, const int32_t *mix) {
  for (uint32_t i = 0; i < AUDIO_BLOCK; ++i) {
    int32_t s = (audio_volume > 100u ? round_off(mix[i]) : mix[i]) >> 11;   // FULL_SCALE -> 32768
    if (s > 32767) s = 32767;
    if (s < -32768) s = -32768;
    out[i] = (uint32_t)(s & 0xFFFF) * 0x10001u;        // the same sample left and right
  }
}
#else
// Second-order delta-sigma: every sample becomes 64 bits whose average is the sample. The rounding
// error of the last two bits is fed back, which pushes the noise far above what we can hear.
#define ONE_BIT { \
    const int32_t want = x + 2 * e1 - e2; \
    e2 = e1; bits <<= 1; \
    if (want >= 0) { bits |= 1u; e1 = want - FULL_SCALE; } else e1 = want + FULL_SCALE; }
#define EIGHT_BITS ONE_BIT ONE_BIT ONE_BIT ONE_BIT ONE_BIT ONE_BIT ONE_BIT ONE_BIT
#define LIMIT (FULL_SCALE / 4 * 3)
HOT __attribute__((optimize("O2"))) void audio_encode(uint32_t *out, const int32_t *mix) {
  static int32_t keep1, keep2;
  int32_t e1 = keep1, e2 = keep2;
  const uint32_t loud = audio_volume > 100u;
  for (const int32_t *end = mix + AUDIO_BLOCK; mix < end; ++mix) {
    int32_t x = *mix;
    if (loud) x = round_off(x);
    if (x > LIMIT) x = LIMIT;                          // louder than this the loop stops tracking
    if (x < -LIMIT) x = -LIMIT;
    for (uint32_t w = 0; w < 2u; ++w) {
      uint32_t bits = 0;
      EIGHT_BITS EIGHT_BITS EIGHT_BITS EIGHT_BITS
      *out++ = bits;
    }
    if (e1 > 4 * FULL_SCALE || e1 < -4 * FULL_SCALE) e1 = e2 = 0;
  }
  keep1 = e1; keep2 = e2;
}
#endif
