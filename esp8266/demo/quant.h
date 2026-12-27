#pragma once
#include "scenes.h"
// One picture as bit planes: planes[k] has the six pages under the scroller, 128 bytes each, lowest page first.
// Everything is written in whole words, so it can live in the ESP8266's instruction RAM, where there is room.
typedef struct { uint32_t planes[4][192], top[64]; } Planes;
void quant_start(uint32_t bits);                        // 1 to 4 planes: 2 to 16 shades
void quant_picture(Planes *out, const uint8_t *px);
void quant_scroller(Planes *out, uint32_t rows[16][4]);
