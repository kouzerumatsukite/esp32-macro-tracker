// Samples to what the I2S transmitter sends.
#include "audio.h"

uint32_t audio_volume = VOLUME, audio_one_pair;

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
HOT __attribute__((optimize("O2"))) void audio_encode(uint32_t *out, int32_t mix[SIDES][AUDIO_BLOCK]) {
  static int32_t keep1[2], keep2[2];
  static uint32_t random = 1;
  uint32_t r = random;
  const uint32_t loud = audio_volume > 100u;
  // Each DAC takes the upper byte of its half of the word: GPIO25, left, the lower half; GPIO26 the upper.
  for (uint32_t side = 0; side < 2u; ++side) {
    int32_t e1 = keep1[side], e2 = keep2[side];
    uint32_t *to = out;
    for (uint32_t i = 0; i < AUDIO_BLOCK; ++i) {
      int32_t x = mix[side][i];
      if (loud) x = round_off(x) + (round_off(x) >> 1);  // no 1-bit loop here, so there is room for more
      if (x > ROOM) x = ROOM;
      if (x < -ROOM) x = -ROOM;
      x += FULL_SCALE;                                 // silence is the middle, 1.65 V
      for (uint32_t w = 0; w < 4u; ++w) {
        r = r * 1664525u + 1013904223u;
        const int32_t want = x + 2 * e1 - e2;
        int32_t code = (want + (int32_t)(r >> (32 - STEP_BITS))) >> STEP_BITS;
        if (code < 0) code = 0;
        if (code > 255) code = 255;
        e2 = e1; e1 = want - (code << STEP_BITS);
        if (e1 > 1 << 21) e1 = 1 << 21;
        if (e1 < -(1 << 21)) e1 = -(1 << 21);
        if (side) *to++ |= (uint32_t)code << 24; else *to++ = (uint32_t)code << 8;
      }
    }
    keep1[side] = e1; keep2[side] = e2;
  }
  random = r;
}
#elif OUTPUT_DAC
static int32_t to_16_bits(int32_t x) {
  const int32_t s = (audio_volume > 100u ? round_off(x) : x) >> 11;   // FULL_SCALE -> 32768
  return s > 32767 ? 32767 : s < -32768 ? -32768 : s;
}
void audio_encode(uint32_t *out, int32_t mix[SIDES][AUDIO_BLOCK]) {   // left goes out in the lower half
  for (uint32_t i = 0; i < AUDIO_BLOCK; ++i) out[i] = (uint32_t)(to_16_bits(mix[0][i]) & 0xFFFF) | (uint32_t)to_16_bits(mix[1][i]) << 16;
}
#else
// Second-order delta-sigma: every sample becomes 64 bits whose average is the sample. The rounding
// error of the last two bits is fed back, which pushes the noise far above what we can hear.
#if QUAD
#define LIMIT (FULL_SCALE / 128 * 68)                  // the bits also have to make up for the pauses
#else
#define LIMIT (FULL_SCALE / 4 * 3)                     // louder than this the loop stops tracking
#endif
#if QUAD && !PDM_TABLE
#error "QUAD=1 needs PDM_TABLE=1: only the table encoder knows about the pauses"
#endif
#if PDM_TABLE
// The same 64 bits, but a whole 32-bit word at a time from a table (tools/pdm-words.c makes it).
// Three running sums say what the pin still owes: d adds up x - bit, e adds up d, and z adds up e.
// After 32 bits with sample x they have grown by a part that is easy to calculate, minus S0, S1 and
// S2 of the word. So: calculate that part, take the word whose sums are nearest, subtract them. The
// steps of the table are coarse but the sums stay exact, so no error is ever lost. z is what keeps
// the middle of a word from drifting away; with d and e alone the noise is 20 dB louder.
#include "pdm_words.h"
#if PDM_SMALL
#define STEPS 5                                        // log2 of the S2 step
#define W(a, b) a,
#else
#define STEPS 4
#define W(a, b) a, b,
#endif
#define ONE (QUAD ? 16 : 18)                           // log2 of one bit; z goes up to 5200 bits
#define ACROSS (PDM_S2 >> (STEPS - 4))
static const uint32_t words_in_flash[] FLASH = {
#include "pdm_words.h"
};
static uint32_t words[PDM_S0 * PDM_S1 * ACROSS];       // flash is too slow to jump around in

void audio_encode_start(void) {
#if QUAD
  audio_encode_pause(QUAD_DIV);
#endif
  for (uint32_t i = 0; i < sizeof words / 4u; ++i) words[i] = words_in_flash[i];
}

#define ONE_WORD { \
    z += 32 * e + 528 * d + x2; e += 32 * d + x1; d += x0; \
    NEAREST_WORD }
#define NEAREST_WORD \
    const int32_t flip = d >> 31;                      /* below zero: use the opposite word */ \
    d = (d ^ flip) - flip; e = (e ^ flip) - flip; z = (z ^ flip) - flip; \
    int32_t s0 = (d + (1 << ONE)) >> (ONE + 1), s1 = (e + (1 << ONE)) >> (ONE + 1);   /* halves */ \
    IN_TABLE(s0, 0, PDM_S0 - 1); IN_TABLE(s1, (33 * s0 >> 1) - PDM_S1 / 2 + 1, (33 * s0 >> 1) + PDM_S1 / 2); \
    const int32_t s2 = (PDM_MIDDLE0 * s0 + PDM_MIDDLE1 * s1 + 32768) >> 16; \
    d -= s0 * (2 << ONE); e -= s1 * (2 << ONE); z -= s2 * (2 << ONE); \
    int32_t k = (z + (1 << (ONE + STEPS - 1))) >> (ONE + STEPS); \
    IN_TABLE(k, -ACROSS / 2, ACROSS / 2 - 1); \
    z -= k * (1 << (ONE + STEPS)); \
    *out++ = middle[(s0 * PDM_S1 + s1 - (33 * s0 >> 1)) * ACROSS + k] ^ (uint32_t)flip; \
    d = (d ^ flip) - flip; e = (e ^ flip) - flip; z = (z ^ flip) - flip;
#if QUAD
// After every fourth word both pins of a pair are level: from the last bit on, for PAUSE bits (in
// 1/256). The sums go on in that time. The word before the pause makes up for half of it in advance
// and the word after it for the rest, each evenly from its first to its last bit, which is what the
// table is made for: half = d of half a pause, and 16.5 and 187 times that for e and z. While d is
// ahead and then behind, e only swings to one side, so z would run away. SWING is that part.
static struct { int32_t bits, sum1, sum2, swing; } pause;
void audio_encode_pause(uint32_t div) {
  const int32_t p = (int32_t)((QUAD_PERIOD * 256u + div / 2u) / div) - 128 * 256;
  pause.bits = p;
  pause.sum1 = p * (p + 256) / 512 / 256;              // P (P + 1) / 2 in whole bits
  pause.sum2 = pause.sum1 * (p + 512) / 768;           // P (P + 1) (P + 2) / 6
  pause.swing = 342 + p * 33 / 512 + pause.sum1 - pause.sum2 * 512 / p;
}
#define LAST_WORD { \
    const int32_t half = x * p_bits >> 9; \
    z += 32 * e + 528 * d + x2 + 187 * half; e += 32 * d + x1 + (half >> 1) * 33; d += x0 + half; \
    { NEAREST_WORD } \
    const int32_t bit = out[-1] & 1u ? 1 << ONE : -(1 << ONE); \
    d += bit - half; e += bit - (half >> 1) * 33; z += bit - 187 * half; \
    z += ((e >> 4) * p_bits >> 4) + d * p_sum1 + x * p_sum2 + p_swing * half; \
    e += ((d >> 3) * p_bits >> 5) + x * p_sum1; \
    d += x * p_bits >> 8; \
    IN_TABLE(e, -(400 << ONE), 400 << ONE); IN_TABLE(z, -(2000 << ONE), 2000 << ONE); }                /* past the limit */
#define IN_TABLE(v, from, to) { if (v < (from)) v = (from); if (v > (to)) v = (to); }
#else
#define IN_TABLE(v, from, to)
#endif
static HOT __attribute__((optimize("O2"))) void encode_side(uint32_t *out, const int32_t *mix, int32_t *keep) {
  int32_t d = keep[0], e = keep[1], z = keep[2];
  const uint32_t *middle = words + (PDM_S1 / 2 - 1) * ACROSS + ACROSS / 2;
  const uint32_t loud = audio_volume > 100u;
#if QUAD
  const int32_t p_bits = pause.bits, p_sum1 = pause.sum1, p_sum2 = pause.sum2, p_swing = pause.swing;
#endif
  for (const int32_t *end = mix + AUDIO_BLOCK; mix < end; ++mix) {
    int32_t x = *mix;
    if (loud) x = round_off(x);
#if QUAD
    x = (x >> 5) * (loud ? 29 : 23);                   // room for the pauses. Two pins still give 3 to 5 dB more than one
#endif
    if (x > LIMIT) x = LIMIT;
    if (x < -LIMIT) x = -LIMIT;
    x >>= 26 - ONE;
    const int32_t x0 = x * 32, x1 = x * 528, x2 = x * 5984;
    ONE_WORD
#if QUAD
    if ((uint32_t)(end - mix) & 1u) LAST_WORD else
#endif
    ONE_WORD
  }
  keep[0] = d; keep[1] = e; keep[2] = z;
}
#else
#define ONE_BIT { \
    const int32_t want = x + 2 * e1 - e2; \
    e2 = e1; bits <<= 1; \
    if (want >= 0) { bits |= 1u; e1 = want - FULL_SCALE; } else e1 = want + FULL_SCALE; }
#define EIGHT_BITS ONE_BIT ONE_BIT ONE_BIT ONE_BIT ONE_BIT ONE_BIT ONE_BIT ONE_BIT
static HOT __attribute__((optimize("O2"))) void encode_side(uint32_t *out, const int32_t *mix, int32_t *keep) {
  int32_t e1 = keep[0], e2 = keep[1];
  const uint32_t loud = audio_volume > 100u;
  for (const int32_t *end = mix + AUDIO_BLOCK; mix < end; ++mix) {
    int32_t x = *mix;
    if (loud) x = round_off(x);
    if (x > LIMIT) x = LIMIT;
    if (x < -LIMIT) x = -LIMIT;
    for (uint32_t w = 0; w < 2u; ++w) {
      uint32_t bits = 0;
      EIGHT_BITS EIGHT_BITS EIGHT_BITS EIGHT_BITS
      *out++ = bits;
    }
    if (e1 > 4 * FULL_SCALE || e1 < -4 * FULL_SCALE) e1 = e2 = 0;
  }
  keep[0] = e1; keep[1] = e2;
}
#endif
void audio_encode(uint32_t *out, int32_t mix[SIDES][AUDIO_BLOCK]) {
  static int32_t keep[SIDES][3];
#if QUAD
  if (audio_one_pair) for (uint32_t i = 0; i < AUDIO_BLOCK; ++i) mix[0][i] = (mix[0][i] >> 1) + (mix[1][i] >> 1);
#endif
  for (uint32_t side = 0; side < SIDES; ++side) encode_side(out + side * AUDIO_BLOCK * WORDS_PER_SAMPLE, mix[side], keep[side]);
}
#endif

#if OUTPUT_DAC || OUTPUT_IDAC || !PDM_TABLE
void audio_encode_start(void) {}
#endif
