// The demo on the PC: host VIDEO SOUND PLANES [FROM TO]   raw 128x64 bytes per frame (light, not gamma), 50 a second
#include <stdio.h>
#include <stdlib.h>
#include "story.h"
#include "sync.h"
#include "quant.h"
void demo_poll(void) {}
int main(int c, char **a) {
  static Player p; static int32_t mix[SIDES][AUDIO_BLOCK]; static uint8_t px[W * H] __attribute__((aligned(4))); static uint32_t rows[16][4]; static Planes shown;
  if (c < 4) return 2;
  FILE *v = fopen(a[1], "wb"), *w = fopen(a[2], "wb");
  const unsigned bits = (unsigned)atoi(a[3]); const double from = c > 4 ? atof(a[4]) : 0, to = c > 5 ? atof(a[5]) : DEMO_MS / 1000.;
  player_start(&p, &songs[0], 625000, 13, 100);
  Sync s; sync_start(&s); quant_start(bits);
  for (int block = 0; block < to * 100.16; ++block) {
    player_render(&p, mix, AUDIO_BLOCK); sync_note(&s, &p);
    if (block < from * 100.16) continue;
    for (int i = 0; i < 480; ++i) { const short o = (short)(mix[0][i] >> 12); fwrite(&o, 2, 1, w); }
    if (block & 1) continue;
    demo_picture(px, &s); demo_scroller(rows, &s); quant_picture(&shown, px); quant_scroller(&shown, rows);
    uint8_t out[64][128];
    for (int y = 0; y < 64; ++y) for (int x = 0; x < 128; ++x) {
      const int m = 63 - y, page = m >> 3; unsigned l = 0;
      if (page > 5) l = ((uint8_t *)shown.top)[(page - 6) * 128 + x] >> (m & 7) & 1 ? 15 : 0;
      else for (unsigned k = 0; k < bits; ++k) l += (unsigned)(((uint8_t *)shown.planes[k])[page * 128 + x] >> (m & 7) & 1) * (8u >> k);
      out[y][x] = (uint8_t)(page > 5 ? l * 17 : l * 255 / (16u - (16u >> bits)));
    }
    fwrite(out, 1, sizeof out, v);
  }
  return 0;
}
