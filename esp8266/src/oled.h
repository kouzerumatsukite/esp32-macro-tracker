#pragma once
#include <stdint.h>

// 128x64 SSD1306, found at power-up (oled_port.c knows where to look). Nothing here waits; call
// oled_poll() often.
#ifndef OLED
#define OLED 1
#endif
typedef struct { uint32_t bits[4]; } PixelRow;       // x = 0 is the top bit of bits[0]

enum { OLED_NONE, OLED_SPI, OLED_GPIO };
extern uint32_t oled_kind, oled_sda, oled_scl;
extern uint32_t oled_queued_bytes;                   // everything sent so far, for the curious
void oled_start(void);
uint32_t oled_ready(void);                           // 1 = room for another row
uint32_t oled_poll(void);                            // 1 = sent something
void oled_push_row(const PixelRow *row);             // new line on top, everything else falls by one

// Text as a small picture: centred, wrapped to 128 pixels. Returns its height, at most max_rows.
uint32_t oled_draw_title(PixelRow *rows, uint32_t max_rows, const char *text);
