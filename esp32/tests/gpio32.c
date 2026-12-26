// Host register-map regression for bank 0 and GPIO32/33. No physical GPIO access.
#include <assert.h>
#include <stdint.h>
#include <stdio.h>
static volatile uint32_t regs[0x6000u / 4u];
#define REG32(address) regs[((address) - 0x3FF44000u) / 4u]
#define STEREO 1
#include "../src/board32.h"
int main(void) {
  for (uint32_t p = 0; p <= 33; ++p) {
    const uint32_t high = p >= 32u, bit = 1u << (p & 31u);
    GPIO_OUT_SET(p); assert(REG32(high ? 0x3FF44014u : 0x3FF44008u) == bit);
    GPIO_OUT_CLEAR(p); assert(REG32(high ? 0x3FF44018u : 0x3FF4400Cu) == bit);
    GPIO_DRIVE(p); assert(REG32(high ? 0x3FF44030u : 0x3FF44024u) == bit);
    GPIO_RELEASE(p); assert(REG32(high ? 0x3FF44034u : 0x3FF44028u) == bit);
    REG32(high ? 0x3FF44040u : 0x3FF4403Cu) = bit; assert(GPIO_LEVEL(p));
    REG32(high ? 0x3FF44040u : 0x3FF4403Cu) = 0; assert(!GPIO_LEVEL(p));
  }
  RTC_XTAL32K_PAD = (1u << 17) | (1u << 18) | (1u << 23) | (1u << 28) | (1u << 20);
  pin_connect(32, SIGNAL_GPIO, PULL_UP);
  assert(RTC_XTAL32K_PAD == ((1u << 18) | (1u << 22) | (1u << 28) | (1u << 20)));
  assert(REG32(0x3FF44530u + 4u * 32u) == SIGNAL_GPIO);
  assert(pin_mux(32) == &REG32(0x3FF4901Cu));
  pin_connect(33, 9u | SIGNAL_KEEP_ENABLE, PULL_UP);
  assert(RTC_XTAL32K_PAD == ((1u << 22) | (1u << 27) | (1u << 20)));
  assert(REG32(0x3FF44530u + 4u * 33u) == (9u | SIGNAL_KEEP_ENABLE));
  assert(pin_mux(33) == &REG32(0x3FF49020u));
  pin_connect(25, 163u | SIGNAL_KEEP_ENABLE, DRIVE_STRONG);
  assert(RTC_XTAL32K_PAD == ((1u << 22) | (1u << 27) | (1u << 20)));
  assert(REG32(0x3FF44530u + 4u * 25u) == (163u | SIGNAL_KEEP_ENABLE));
  assert(pin_mux(25) == &REG32(0x3FF49024u));
  puts("PASS: ESP32 GPIO bank 0/1, high-pad RTC mux and pullups; stereo pin unchanged");
  return 0;
}
