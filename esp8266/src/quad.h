// ESP8266, four 1-bit pins at once: the SPI transmitter in quad mode. Used by audio_quad.c and by
// the pin test (quad_test.c).
#pragma once
#include <stdint.h>
#include "board.h"

#define IRAM __attribute__((section(".iram.text"), noinline))

// SPI line    IO0         IO1         IO2         IO3
// Pin         GPIO13 D7   GPIO12 D6   GPIO10 S3   GPIO9 S2
// Sound       left +      left -      right +     right -
#define QUAD_LINES (1u << 13 | 1u << 12 | 1u << 10 | 1u << 9)
#define PIN_D7(function) (REG(0x808) = (function))
#define PIN_D6(function) (REG(0x804) = (function))
#define PIN_S3(function) (REG(0x82C) = (function))
#define PIN_S2(function) (REG(0x828) = (function))
#define FUNCTION_2 (2u << 4)                           // D6, D7: HSPI
#define FUNCTION_3 (3u << 4)                           // all four: GPIO
#define FUNCTION_4 (1u << 8)                           // S2, S3: HSPI
#define PULLED_UP (1u << 7)

#define SPI_CMD   REG(0x100)
#define SPI_CTRL  REG(0x108)
#define SPI_CTRL1 REG(0x10C)
#define SPI_CLOCK REG(0x118)
#define SPI_USER  REG(0x11C)
#define SPI_USER1 REG(0x120)
#define SPI_FIFO  (&REG(0x140))
#define SPI_BUSY  (1u << 18)
// Clock = 80 MHz / before / n, n 2 to 64. Order matters: with SPI_CTRL not 0 the board ignored the clock.
static inline void quad_setup(uint32_t before, uint32_t n) {
  REG(0x800) &= ~(1u << 9);
  SPI_CTRL = 0;
  SPI_CLOCK = (before - 1u) << 18 | (n - 1u) << 12 | (n / 2u - 1u) << 6 | (n - 1u);
  SPI_USER = 1u << 27 | 1u << 13 | 1u << 11;           // only data, on four lines, top bits of each word first
  SPI_USER1 = 511u << 17;                              // all 16 words: 128 bits per line
  SPI_CTRL1 = 0;
}

// Between transfers, measured on a NodeMCU v3 (logic analyzer, 2026-12-25): IO0 and IO1 go low at once
// (IO1 is let go and rises some microseconds later, long after the pause), IO3 goes high at once. IO2
// should follow bit 21 of SPI_CTRL (WP), which quad_peek() checks at every start. With both pairs
// level the buzzers see 0 V. The last four bits of a transfer do the same, so nothing jumps.
#define QUAD_REST 12u
static inline void quad_wp(uint32_t high) { SPI_CTRL = high << 21; }   // after the clock is set

// The chip reads 0 from a pin that belongs to the SPI. But a pin that is let go keeps its level for a
// moment, so this turns one line at a time into an input and looks at once. Sends the words in the
// FIFO; rest = 1: looks when the transfer is over, 0: `us` after its start. Returns IO3 to IO0.
uint32_t quad_peek(uint32_t rest, uint32_t us, uint32_t with_s2);

// S2 is wired to the flash chip's HOLD input: low stops the flash in the middle of a read, and the
// player lives in there. Its "quad enable" bit turns HOLD off. These set the bit for as long as the
// power is on; nothing in the flash changes for good.
void flash_quad_shadow(uint32_t clock, const uint32_t *words, void (*watch)(void));   // test only, see quad.c
// Test only: looks at 4 pins on functions 1 to 7 while both SPI blocks send one nibble over and over (send: HSPI in bits 0 to 3,
// the flash's SPI in bits 4 to 7) with these bits of HOST_INF_SEL flipped. Every look drives the pin low or high as GPIO, gives it to
// the function and takes it back: 1/2 = read 1/0 after low, 4/8 = read 1/0 after high. seen[pin][function] waited 2 us or more,
// seen[pin][8 + function] almost none, when a pin that nothing drives still has its old level. Returns 1 if HSPI was done too early,
// 2 for the flash's SPI, 3 for both.
#define HUNT_PINS 4u
typedef struct { uint32_t pin, mux, gpio; const char *name; } HuntPin;   // in RAM: the flash is off meanwhile
uint32_t pin_hunt(const HuntPin *pins, uint32_t send, uint32_t host, uint8_t seen[HUNT_PINS][16]);
void flash_read_test(uint32_t mhz, uint32_t sound, uint32_t *sums);
uint32_t flash_command(uint32_t op, uint32_t data, uint32_t bits_out, uint32_t bits_in);
uint32_t flash_id(void);
uint32_t flash_ignores_hold(void);                     // tries it: 1 = the flash still answers with S2 low
enum { HOLD_ON, HOLD_WAS_OFF, HOLD_OFF_BY_31, HOLD_OFF_BY_01 };
uint32_t flash_hold_off(void);                         // HOLD_ON = could not turn it off
