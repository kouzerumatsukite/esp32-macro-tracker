// PC test helper: host TICKS_FILE PCM_FILE SONG_INDEX SECONDS
#include <stdio.h>
#include <stdlib.h>
#include "player.h"
int main(int argc, char **argv) {
  if (argc < 5) return 2;
  static Player p;
  const Song *song = &songs[atoi(argv[3])];
  player_start(&p, song, 625000, 13, 100);
  FILE *f = fopen(argv[1], "wb");
  while (1) {                       // every engine tick until the order ends
    player_tick(&p);
    if (p.ended) break;
    for (uint32_t i = 0; i < p.voices; ++i) {
      const Voice *v = &p.v[i];
      const int16_t out[6] = {v->macro ? v->pitch : -999, v->macro ? v->duty : 0, v->macro ? v->volume : 0, v->macro ? v->noise_freq : 0, v->macro ? v->pan : 0, v->macro ? v->fine : 0};
      fwrite(out, 2, 6, f);
    }
  }
  fclose(f);
  player_start(&p, song, 625000, 13, 100);
  f = fopen(argv[2], "wb");
  static int32_t mix[SIDES][AUDIO_BLOCK];
  for (long left = (long)(atof(argv[4]) * 625000 / 13); left > 0; left -= 480) {
    player_render(&p, mix, 480);
    for (uint32_t i = 0; i < AUDIO_BLOCK; ++i) for (uint32_t side = 0; side < SIDES; ++side) fwrite(&mix[side][i], 4, 1, f);
  }
  fclose(f);
  return 0;
}
