#pragma once
#include <stdint.h>
#ifdef ESP32
#include "board32.h"        // esp32/src
#else

#ifndef FLASH_MHZ
#define FLASH_MHZ 80          // 80 or 40; anything lower keeps the boot ROM's 20 MHz
#endif
#ifndef OUTPUT_IDAC
#define OUTPUT_IDAC 0         // the ESP8266 has no DAC of its own; PC tests may try the ESP32's
#endif
#ifndef OUTPUT_DAC
#define OUTPUT_DAC 0          // 0 = 1-bit audio on GPIO3, 1 = 16-bit I2S for an external DAC
#endif
#ifndef VOLUME
#define VOLUME 100            // percent; above 100 the peaks are rounded off, 250 suits small buzzers
#endif

#ifdef __XTENSA__
#define REG(offset) (*(volatile uint32_t *)(0x60000000u + (offset)))
static inline uint32_t cycles(void) { uint32_t c; __asm__ volatile("rsr %0, ccount" : "=a"(c)); return c; }
#else                         // PC tests bring their own registers
extern volatile uint32_t test_registers[];
#define REG(offset) (test_registers[(offset) / 4])
uint32_t cycles(void);
#endif
#define CPU_MHZ 160u

#ifndef QUAD
#define QUAD 0                // 1 = 1-bit stereo on D7/D6 and S3/S2
#endif
#define BUTTON_TEXT "GPIO0: tap = next, hold = back, 2 taps = rain speed, 3 taps = pitch range.\r\n"
#if QUAD
#define BOARD_TEXT "Macro Tracker on ESP8266, no SDK. " BUTTON_TEXT \
  "Keys: n next, b back, f faster rain, s slower rain, w wide pitch range, + louder, - quieter.\r\n"
#else
#define BOARD_TEXT "Macro Tracker on ESP8266, no SDK. Audio on GPIO3 (RX). " BUTTON_TEXT
#endif
static inline void board_start(void) {
  REG(0x834) = (REG(0x834) & ~0x130u) | 1u << 7;       // GPIO0: input with pull-up
#if QUAD
  REG(0x814) = 1u << 7;                                // GPIO3 = U0RXD, for the keys
#endif
#if !OUTPUT_DAC
  REG(0x838) &= ~0x130u;                               // GPIO2: LED, lit when low
  REG(0x310) = 1u << 2;
  REG(0x304) = 1u << 2;
#endif
}
static inline uint32_t board_button(void) { return !(REG(0x318) & 1u); }
static inline void board_led(uint32_t on) {
#if OUTPUT_DAC
  (void)on;                                            // the DAC uses GPIO2
#else
  REG(on ? 0x308 : 0x304) = 1u << 2;
#endif
}
#if QUAD
static inline char board_key(void) { return REG(0x01C) & 0xFFu ? (char)REG(0x000) : 0; }
#else
static inline char board_key(void) { return 0; }       // RX is the audio pin
#endif
#endif  // ESP32

// Flash, by its own addresses. Sizes and pointers are multiples of 4; 0 = done.
int flash_read(uint32_t from, void *to, uint32_t bytes);
#ifdef ESP32
int flash_change(uint32_t at, const uint32_t *data, uint32_t bytes);   // no data = erase the 4 KiB sector at `at`
#endif
uint32_t flash_capacity(void); // actual JEDEC capacity, or 0 if unknown
#ifndef TRACKER_SCRATCH_START
#define TRACKER_SCRATCH_START 0u // explicit reserved area; disabled in default builds
#endif
#ifndef ESP32
int flash_write(uint32_t to, const void *from, uint32_t bytes);
uint32_t flash_free(void);                 // the first sector behind the program
#define FLASH_MAPPED 0x100000u             // the part the CPU can read directly
const uint32_t *flash_window(uint32_t at);
#endif
void uart_pump(void);
uint32_t uart_waiting(void);               // 1 while text is on its way out
void print(const char *s);
void print_number(uint32_t n, uint32_t digits);
void main_loop(void) __attribute__((noreturn));
#ifndef QUAD_TEST
#define QUAD_TEST 0
#endif
void quad_test(void);
