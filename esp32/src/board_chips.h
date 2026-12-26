// ESP32-C3, S3, C6, H2 and S2: pins and the few registers used everywhere.
#pragma once
#include <stdint.h>
#ifndef OUTPUT_DAC
#define OUTPUT_DAC 0          // 0 = 1-bit audio on two pins, 1 = 16-bit I2S for an external DAC
#endif
#include "chips.h"
#ifndef STEREO
#define STEREO 0
#endif
#if OUTPUT_IDAC
#error "IDAC=1 is only for the classic ESP32"
#endif
#undef OUTPUT_IDAC
#define OUTPUT_IDAC 0
#if STEREO && !CHIP_S3
#error "STEREO=1 needs two I2S blocks, which only the classic ESP32 and the S3 have. OUTPUT_DAC=1 is stereo on every chip"
#endif
#define FIRST_OF(a, ...) a
#define SECOND_OF(a, b, ...) b
#define THIRD_OF(a, b, c) c
#define PICK(of, pins) of(pins)
#define APPLY(macro, ...) macro(__VA_ARGS__)
#ifndef VOLUME
#define VOLUME 250            // percent, + and - change it while playing; above 100 the peaks are rounded off
#endif
#ifndef AUDIO_PIN
#define AUDIO_PIN APPLY(FIRST_OF, PINS_AUDIO)          // sound, or DIN of the DAC
#endif
#ifndef AUDIO_PIN_2
#define AUDIO_PIN_2 APPLY(SECOND_OF, PINS_AUDIO)       // the same sound upside down, or BCLK of the DAC
#endif
#ifndef AUDIO_PIN_3
#define AUDIO_PIN_3 APPLY(THIRD_OF, PINS_AUDIO)        // LRC / WS of the DAC, otherwise unused
#endif
#ifndef PINS_RIGHT
#define PINS_RIGHT 255, 255     // none
#endif
#ifndef RIGHT_PIN
#define RIGHT_PIN APPLY(FIRST_OF, PINS_RIGHT)       // STEREO=1
#endif
#ifndef RIGHT_PIN_2
#define RIGHT_PIN_2 APPLY(SECOND_OF, PINS_RIGHT, 0)
#endif
#ifndef LED_PIN
#define LED_PIN PIN_OF_LED
#endif
#ifndef LED_ON
#define LED_ON LED_LIT
#endif

#ifdef REGISTER_TEST          // tests/registers.c watches the registers on a PC
volatile uint32_t *test_register(uint32_t address);
uint32_t cycles(void);
#define REG32(address) (*test_register(address))
#else
#define REG32(address) (*(volatile uint32_t *)(address))
#ifdef __riscv
static inline uint32_t cycles(void) { uint32_t c; __asm__ volatile("csrr %0, 0x7E2" : "=r"(c)); return c; }   // boot_chips.c starts it
#else
static inline uint32_t cycles(void) { uint32_t c; __asm__ volatile("rsr.ccount %0" : "=a"(c)); return c; }
#endif
#endif

// ---- GPIO matrix: any signal to any pin ------------------------------------------------------
#if MANY_PINS                 // a second register for pins from 32 on
#define GPIO_BIT(first, second, pin)  (REG32(GPIO_BASE + ((pin) < 32u ? first : second)) = 1u << ((pin) & 31u))
#define GPIO_LEVEL(pin)       (REG32(GPIO_BASE + ((pin) < 32u ? 0x3Cu : 0x40u)) >> ((pin) & 31u) & 1u)
#else
#define GPIO_BIT(first, second, pin)  (REG32(GPIO_BASE + first) = 1u << (pin))
#define GPIO_LEVEL(pin)       (REG32(GPIO_BASE + 0x3Cu) >> (pin) & 1u)
#endif
#define GPIO_OUT_SET(pin)     GPIO_BIT(0x08u, 0x14u, pin)
#define GPIO_OUT_CLEAR(pin)   GPIO_BIT(0x0Cu, 0x18u, pin)
#define GPIO_DRIVE(pin)       GPIO_BIT(0x24u, 0x30u, pin)
#define GPIO_RELEASE(pin)     GPIO_BIT(0x28u, 0x34u, pin)
#define PULL_UP               (1u << 8)
#define DRIVE_STRONG          (3u << 10)
static inline volatile uint32_t *pin_mux(uint32_t pin) { return &REG32(IO_MUX_BASE + 4u + 4u * pin); }
// Pin as GPIO-matrix pin, readable, with the given extra IO_MUX bits, connected to an output signal.
static inline void pin_connect(uint32_t pin, uint32_t signal, uint32_t mux_bits) {
  REG32(GPIO_BASE + 0x74u + 4u * pin) = 0;             // push-pull, no interrupt
  REG32(GPIO_BASE + 0x554u + 4u * pin) = signal;
  *pin_mux(pin) = 1u << 12 | 1u << 9 | (mux_bits & DRIVE_STRONG ? 0 : 2u << 10) | mux_bits;
}

// ---- What main.c needs -----------------------------------------------------------------------
#define BOARD_NAME CHIP_NAME
// The same as a byte stream for link.c: port 0 = UART0, port 1 = USB. -1 = nothing there; 0 = no room now.
#ifdef USB_SERIAL_BASE
#define BOARD_PORTS 2u
#else
#define BOARD_PORTS 1u
#endif
static inline int board_rx(uint32_t port) {
#ifdef USB_SERIAL_BASE
  if (port) return REG32(USB_SERIAL_BASE + 4u) & 1u << 2 ? (int)(REG32(USB_SERIAL_BASE) & 255u) : -1;
#endif
  (void)port;
  return REG32(UART0_BASE + 0x1Cu) & 0xFFu ? (int)(REG32(UART0_BASE) & 255u) : -1;
}
static inline uint32_t board_tx(uint32_t port, uint32_t byte) {
#ifdef USB_SERIAL_BASE
  if (port) { if (!(REG32(USB_SERIAL_BASE + 4u) & 1u << 1)) return 0; REG32(USB_SERIAL_BASE) = byte; return 1; }
#endif
  (void)port;
  if ((REG32(UART0_BASE + 0x1Cu) >> 16 & 0xFFu) >= 120u) return 0;
  REG32(UART0_BASE) = byte;
  return 1;
}
static inline void board_tx_end(uint32_t port) {
#ifdef USB_SERIAL_BASE
  if (port) REG32(USB_SERIAL_BASE + 4u) = 1u;          // send what is there
#endif
  (void)port;
}
static inline char board_key(void) {                   // UART0, 115200 baud, or the chip's own USB port
  if (REG32(UART0_BASE + 0x1Cu) & 0xFFu) return (char)REG32(UART0_BASE);
#ifdef USB_SERIAL_BASE
  if (REG32(USB_SERIAL_BASE + 4u) & 1u << 2) return (char)REG32(USB_SERIAL_BASE);
#endif
  return 0;
}
#include "pins.h"
