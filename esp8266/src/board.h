#pragma once
#include <stdint.h>

#ifndef FLASH_MHZ
#define FLASH_MHZ 80          // 80 or 40; anything lower keeps the boot ROM's 20 MHz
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

void uart_pump(void);
void print(const char *s);
void print_number(uint32_t n, uint32_t digits);
void main_loop(void) __attribute__((noreturn));
