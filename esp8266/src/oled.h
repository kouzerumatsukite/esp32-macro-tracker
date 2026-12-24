#pragma once
#include <stdint.h>

// 128x64 SSD1306. Looked for on D7/D6 (SDA GPIO13, SCL GPIO12: sent by the SPI hardware) and then
// on D2/D1 (SDA GPIO4, SCL GPIO5: bit-banged). Nothing here waits; call oled_poll() often.
#ifndef OLED
#define OLED 1
#endif
typedef struct { uint32_t bits[4]; } PixelRow;       // x = 0 is the top bit of bits[0]

enum { OLED_NONE, OLED_SPI, OLED_GPIO };
extern uint32_t oled_kind;
extern uint32_t oled_queued_bytes;                   // everything sent so far, for the curious
void oled_start(void);
uint32_t oled_ready(void);                           // 1 = room for another row
void oled_poll(void);
void oled_push_row(const PixelRow *row);             // new line on top, everything else falls by one

// Text as a small picture: centred, wrapped to 128 pixels. Returns its height, at most max_rows.
uint32_t oled_draw_title(PixelRow *rows, uint32_t max_rows, const char *text);
