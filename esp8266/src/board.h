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

#define BOARD_TEXT "Macro Tracker on ESP8266, no SDK. Audio on GPIO3 (RX). GPIO0: tap = next, hold = back, 2 taps = rain speed, 3 taps = pitch range.\r\n"
static inline void board_start(void) {
  REG(0x834) = (REG(0x834) & ~0x130u) | 1u << 7;       // GPIO0: input with pull-up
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
static inline char board_key(void) { return 0; }       // RX is the audio pin
#endif  // ESP32

void uart_pump(void);
void print(const char *s);
void print_number(uint32_t n, uint32_t digits);
void main_loop(void) __attribute__((noreturn));
