// Greys to bit planes. The panel's memory is upside down here: its scan goes from the bottom up (Minespclone's tuned setup).
#include "quant.h"
#include "gamma.h"
static uint32_t shade[256] SPARE;                       // brightness the eye sees -> light of the panel, in 1/256 of a step
static uint32_t planes_used;
void quant_start(uint32_t bits) {
  planes_used = bits;
  for (uint32_t v = 0; v < 256u; ++v) shade[v] = (gamma_words[v >> 1] >> ((v & 1u) * 16u) & 0xFFFFu) * ((1u << bits) - 1u) / 255u;
}
// What does not fit a step becomes a fine pattern between two neighbours.
HOT void quant_picture(Planes *out, const uint8_t *px) {
  static const uint32_t order[4] FLASH = {0xA8288808u, 0x68E848C8u, 0x9818B838u, 0x58D878F8u};   // 16 thresholds
  const uint32_t up = 4u - planes_used;
  for (uint32_t page = 0; page < 6u; ++page) {
    const uint8_t *bottom = px + (47u - page * 8u) * W;
    for (uint32_t x4 = 0; x4 < W; x4 += 4u) {
      uint32_t w0 = 0, w1 = 0, w2 = 0, w3 = 0;
      const uint8_t *line = bottom + x4;
      for (uint32_t bit = 0; bit < 8u; ++bit, line -= W) {
        uint32_t t = order[3u - (bit & 3u)];
        for (uint32_t i = 0, at = bit; i < 4u; ++i, at += 8u, t >>= 8) {
          const uint32_t v = (shade[line[i]] + (t & 255u)) >> 8 << up;
          w0 |= (v >> 3) << at; w1 |= (v >> 2 & 1u) << at; w2 |= (v >> 1 & 1u) << at; w3 |= (v & 1u) << at;
        }
      }
      const uint32_t n = page * 32u + (x4 >> 2);
      out->planes[0][n] = w0; out->planes[1][n] = w1; out->planes[2][n] = w2; out->planes[3][n] = w3;
      if ((x4 & 31u) == 28u) demo_poll();
    }
  }
}
void quant_scroller(Planes *out, uint32_t rows[16][4]) {
  for (uint32_t page = 0; page < 2u; ++page) for (uint32_t x = 0; x < W; x += 4u) {
    uint32_t w = 0;
    for (uint32_t bit = 0; bit < 8u; ++bit) {
      const uint32_t four = rows[15u - page * 8u - bit][x >> 5] >> (28u - (x & 31u)) & 15u;
      w |= ((four >> 3 & 1u) | (four >> 2 & 1u) << 8 | (four >> 1 & 1u) << 16 | (four & 1u) << 24) << bit;
    }
    out->top[page * 32u + (x >> 2)] = w;
  }
}
