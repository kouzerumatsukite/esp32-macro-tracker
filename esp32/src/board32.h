// Classic ESP32: pins and the few registers used everywhere. Addresses and bits are from
// ESP-IDF v5.1 components/soc/esp32/include/soc.
#pragma once
#if CHIP_C3 || CHIP_S3 || CHIP_C6 || CHIP_H2 || CHIP_S2
#include "board_chips.h"
#else
#include <stdint.h>

#ifndef OUTPUT_DAC
#define OUTPUT_DAC 0          // 0 = 1-bit audio on two pins, 1 = 16-bit I2S for an external DAC
#endif
#ifndef OUTPUT_IDAC
#define OUTPUT_IDAC 0         // 1 = the ESP32's own 8-bit DAC, on GPIO25 and GPIO26
#endif
#ifndef VOLUME
#define VOLUME 250            // percent, + and - change it while playing; above 100 the peaks are rounded off
#endif
#ifndef AUDIO_PIN
#define AUDIO_PIN 25          // sound, or DIN of the DAC
#endif
#ifndef AUDIO_PIN_2
#define AUDIO_PIN_2 26        // the same sound upside down, or BCLK of the DAC
#endif
#ifndef AUDIO_PIN_3
#define AUDIO_PIN_3 27        // LRC / WS of the DAC, otherwise unused
#endif
#ifndef RIGHT_PIN
#define RIGHT_PIN 27          // STEREO=1: the right side
#endif
#ifndef RIGHT_PIN_2
#define RIGHT_PIN_2 14        // STEREO=1: the right side upside down
#endif
#ifndef LED_PIN
#define LED_PIN 2             // most DevKits; 5 with LED_ON=0 on a Lolin32
#endif
#ifndef LED_ON
#define LED_ON 1
#endif
#define BUTTON_PIN 0          // BOOT button

#define CPU_MHZ 240u
#ifndef REG32
#define REG32(address) (*(volatile uint32_t *)(address))
#endif
static inline uint32_t cycles(void) { uint32_t c; __asm__ volatile("rsr.ccount %0" : "=a"(c)); return c; }

// ---- GPIO matrix: any signal to any pin ------------------------------------------------------
#define GPIO_OUT_SET(pin) (REG32((pin) < 32u ? 0x3FF44008u : 0x3FF44014u) = 1u << ((pin) & 31u))
#define GPIO_OUT_CLEAR(pin) (REG32((pin) < 32u ? 0x3FF4400Cu : 0x3FF44018u) = 1u << ((pin) & 31u))
#define GPIO_DRIVE(pin) (REG32((pin) < 32u ? 0x3FF44024u : 0x3FF44030u) = 1u << ((pin) & 31u))
#define GPIO_RELEASE(pin) (REG32((pin) < 32u ? 0x3FF44028u : 0x3FF44034u) = 1u << ((pin) & 31u))
#define GPIO_LEVEL(pin)       (REG32((pin) < 32u ? 0x3FF4403Cu : 0x3FF44040u) >> ((pin) & 31u) & 1u)
#define RTC_XTAL32K_PAD REG32(0x3FF4848Cu)
#define RTC_XTAL32K_ACTIVE (1u << 19)
#define SIGNAL_GPIO           256u          // plain GPIO
#define SIGNAL_INVERTED       (1u << 9)
#define SIGNAL_KEEP_ENABLE    (1u << 10)    // the peripheral may not switch the pin off
#define PULL_UP               (1u << 8)
#define DRIVE_STRONG          (3u << 10)
static inline volatile uint32_t *pin_mux(uint32_t pin) {
  static const uint8_t offset[34] = {0x44, 0x88, 0x40, 0x84, 0x48, 0x6C, 0x60, 0x64, 0x68, 0x54, 0x58, 0x5C, 0x34, 0x38, 0x30, 0x3C,
    0x4C, 0x50, 0x70, 0x74, 0x78, 0x7C, 0x80, 0x8C, 0x90, 0x24, 0x28, 0x2C, 0, 0, 0, 0, 0x1C, 0x20};
  return &REG32(0x3FF49000 + offset[pin]);
}
// Pin as GPIO-matrix pin, readable, with the given extra IO_MUX bits, connected to an output signal.
static inline void pin_connect(uint32_t pin, uint32_t signal, uint32_t mux_bits) {
  // GPIO32 (X32P) and GPIO33 (X32N) use RTC pull controls.
  // ESP-IDF rtcio_ll_function_select(DIGITAL) clears the RTC mux select.
  if (pin == 32u || pin == 33u) {
    const uint32_t mux = 1u << (pin == 32u ? 17u : 18u);
    const uint32_t pull = 1u << (pin == 32u ? 22u : 27u);
    RTC_XTAL32K_PAD = (RTC_XTAL32K_PAD & ~(mux | pull | (pull << 1))) |
                    (mux_bits & PULL_UP ? pull : 0u);
  }
  REG32(0x3FF44088 + 4u * pin) = 0;                    // push-pull, no interrupt
  REG32(0x3FF44530 + 4u * pin) = signal;
  *pin_mux(pin) = 2u << 12 | 1u << 9 | (mux_bits & DRIVE_STRONG ? 0 : 2u << 10) | mux_bits;
}

// ---- What main.c needs -----------------------------------------------------------------------
#define TEXT_OF(x) #x
#define TEXT(x) TEXT_OF(x)
#define BOARD_NAME "ESP32"
// Every pin on the headers that can do all jobs. Not: 1 and 3 (serial line), 6 to 11 (flash), 12 (sets the flash's voltage at
// power-up), 34 to 39 (inputs only).
#define PINS_USABLE 0x30EEFE035ull
#define BOARD_PORTS 1u        // the same as a byte stream for link.c: -1 = nothing there, 0 = no room now
static inline int board_rx(uint32_t port) { (void)port; return REG32(0x3FF4001C) & 0xFFu ? (int)(REG32(0x3FF40000) & 255u) : -1; }
static inline uint32_t board_tx(uint32_t port, uint32_t byte) {
  (void)port;
  if ((REG32(0x3FF4001C) >> 16 & 0xFFu) >= 120u) return 0;
  REG32(0x3FF40000) = byte;
  return 1;
}
static inline void board_tx_end(uint32_t port) { (void)port; }
static inline char board_key(void) {                   // UART0, 115200 baud
  return REG32(0x3FF4001C) & 0xFFu ? (char)REG32(0x3FF40000) : 0;
}
#include "pins.h"
#endif
