// Between oled.c (what to draw) and oled_port.c (how the chip sends it).
#pragma once
#include <stdint.h>

#define START 0x100u
#define STOP  0x200u
#define QUEUE 512u                                      // one row needs at most about 260
#define ADDRESS (START | 0x78u)
extern uint16_t queue[QUEUE];
extern uint32_t head, tail;
static inline uint32_t queued(void) { return head - tail; }

#define UNIT 7u
uint32_t oled_encode(uint8_t *out, uint32_t unit);      // one I2C byte as 28 two-line clocks; 7 bytes, 14 with a STOP

uint32_t oled_port_start(void);                         // finds the panel; OLED_NONE, OLED_SPI or OLED_GPIO
uint32_t oled_poll(void);
