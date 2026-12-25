#include "quad.h"

extern void Cache_Read_Enable(uint32_t odd_even, uint32_t mb_count, uint32_t no_idea);
extern void Cache_Read_Disable(void);

#define F_CMD   REG(0x200)
#define F_CTRL  REG(0x208)
#define F_CLOCK REG(0x218)
#define F_USER  REG(0x21C)
#define F_USER1 REG(0x220)
#define F_USER2 REG(0x224)
#define F_DATA  REG(0x240)

// One command with up to 32 bits each way, first byte in the lowest bits. The flash cache is off
// meanwhile, so everything here is in RAM. hold = 1: with S2 low.
static IRAM uint32_t command(uint32_t op, uint32_t data, uint32_t bits_out, uint32_t bits_in, uint32_t hold) {
  uint32_t level;
  __asm__ volatile("rsil %0, 15" : "=a"(level));
  Cache_Read_Disable();
  while (F_CMD) {}
  const uint32_t ctrl = F_CTRL, clock = F_CLOCK, user = F_USER, user1 = F_USER1, user2 = F_USER2, mux = REG(0x800);
  REG(0x800) = mux & ~(1u << 8);
  F_CTRL = 0;                                          // one line in, one line out; before the clock
  F_CLOCK = 0x00003043u;                               // 20 MHz
  F_USER = 1u << 31 | (bits_out ? 1u << 27 : 0u) | (bits_in ? 1u << 28 : 0u) | 1u << 5 | 1u << 4;
  F_USER1 = (bits_out ? bits_out - 1u : 0u) << 17 | (bits_in ? bits_in - 1u : 0u) << 8;
  F_USER2 = 7u << 28 | op;
  F_DATA = data;
  if (hold) REG(0x308) = 1u << 9;
  F_CMD = SPI_BUSY;
  while (F_CMD & SPI_BUSY) {}
  if (hold) REG(0x304) = 1u << 9;
  const uint32_t answer = F_DATA;
  if (op == 0x31 || op == 0x01) {                      // the flash cannot be read before it has taken the new status
    F_USER = 1u << 31 | 1u << 28 | 1u << 5 | 1u << 4;
    F_USER1 = 7u << 8;
    F_USER2 = 7u << 28 | 0x05u;
    uint32_t tries = 100000;
    do { F_CMD = SPI_BUSY; while (F_CMD & SPI_BUSY) {} } while ((F_DATA & 1u) && --tries);
  }
  F_USER = user; F_USER1 = user1; F_USER2 = user2;
  F_CTRL = ctrl; F_CLOCK = clock; REG(0x800) = mux;
  Cache_Read_Enable(0, 0, 1);
  __asm__ volatile("wsr.ps %0\n rsync" :: "a"(level));
  return bits_in < 32u ? answer & ((1u << bits_in) - 1u) : answer;
}
uint32_t flash_command(uint32_t op, uint32_t data, uint32_t bits_out, uint32_t bits_in) {
  return command(op, data, bits_out, bits_in, 0);
}
uint32_t flash_id(void) { return command(0x9F, 0, 0, 24, 0); }

uint32_t flash_ignores_hold(void) {
  const uint32_t id = flash_id(), before = REG(0x828);
  REG(0x304) = 1u << 9;                                // S2: high, output
  REG(0x310) = 1u << 9;
  PIN_S2(FUNCTION_3);
  const uint32_t held = command(0x9F, 0, 0, 24, 1), again = command(0x9F, 0, 0, 24, 1);
  REG(0x314) = 1u << 9;
  PIN_S2(before);
  return held == id && again == id;
}
uint32_t flash_hold_off(void) {
  if (flash_ignores_hold()) return HOLD_WAS_OFF;
  const uint32_t status1 = flash_command(0x05, 0, 0, 8), status2 = flash_command(0x35, 0, 0, 8);
  // 0x50 = "the next status write is only until power-off". Without it these writes do nothing.
  flash_command(0x50, 0, 0, 0);
  flash_command(0x31, status2 | 2u, 8, 0);
  if (flash_ignores_hold()) return HOLD_OFF_BY_31;
  flash_command(0x50, 0, 0, 0);                        // older Winbond chips: both status bytes in one go
  flash_command(0x01, (status1 & 0xFCu) | (status2 | 2u) << 8, 16, 0);
  if (flash_ignores_hold()) return HOLD_OFF_BY_01;
  return HOLD_ON;
}

// For the pin scan of quad_test.c: lets the flash's own SPI block send 16 words on four lines while the
// flash is deselected (its CS pin is held high as GPIO), so the flash never sees them.
IRAM void flash_quad_shadow(uint32_t clock_register, const uint32_t *words, void (*watch)(void)) {
  uint32_t level;
  __asm__ volatile("rsil %0, 15" : "=a"(level));
  Cache_Read_Disable();
  while (F_CMD) {}
  const uint32_t ctrl = F_CTRL, clock = F_CLOCK, user = F_USER, user1 = F_USER1, mux = REG(0x800), cs = REG(0x830);
  REG(0x304) = 1u << 11;
  REG(0x310) = 1u << 11;
  REG(0x830) = FUNCTION_3;
  REG(0x800) = mux & ~(1u << 8);
  F_CTRL = 0;
  F_CLOCK = clock_register;
  F_USER = 1u << 27 | 1u << 13 | 1u << 11;
  F_USER1 = 511u << 17;
  for (uint32_t w = 0; w < 16u; ++w) (&F_DATA)[w] = words[w];
  F_CMD = SPI_BUSY;
  watch();
  while (F_CMD & SPI_BUSY) {}
  F_USER = user; F_USER1 = user1;
  F_CTRL = ctrl; F_CLOCK = clock; REG(0x800) = mux;
  REG(0x830) = cs;
  REG(0x314) = 1u << 11;
  Cache_Read_Enable(0, 0, 1);
  __asm__ volatile("wsr.ps %0\n rsync" :: "a"(level));
}

#define HOST_INF_SEL (*(volatile uint32_t *)0x3FF00028u)
IRAM uint32_t pin_hunt(const HuntPin *pins, uint32_t send, uint32_t host, uint8_t seen[HUNT_PINS][16]) {
  uint32_t level, early;
  __asm__ volatile("rsil %0, 15" : "=a"(level));
  while (SPI_CMD & SPI_BUSY) {}
  Cache_Read_Disable();
  while (F_CMD) {}
  const uint32_t ctrl = F_CTRL, clock = F_CLOCK, user = F_USER, user1 = F_USER1, mux = REG(0x800), cs = REG(0x830), select = HOST_INF_SEL;
  REG(0x304) = 1u << 11;                               // the flash stays deselected: nothing in here reaches it
  REG(0x310) = 1u << 11;
  REG(0x830) = FUNCTION_3;
  REG(0x800) = mux & ~(1u << 8);
  F_CTRL = 0;
  F_CLOCK = SPI_CLOCK;
  F_USER = 1u << 27 | 1u << 13 | 1u << 11;
  F_USER1 = 511u << 17;
  for (uint32_t w = 0; w < 16u; ++w) { SPI_FIFO[w] = (send & 15u) * 0x11111111u; (&F_DATA)[w] = (send >> 4 & 15u) * 0x11111111u; }
  HOST_INF_SEL = select ^ host;
  SPI_CMD = SPI_BUSY;
  F_CMD = SPI_BUSY;
  for (uint32_t from = cycles(); cycles() - from < 15u * CPU_MHZ; ) {}
  for (uint32_t p = 0; p < HUNT_PINS; ++p) {
    volatile uint32_t *const pad = &REG(pins[p].mux);
    const uint32_t bit = 1u << pins[p].pin, gpio = pins[p].gpio, before = *pad;
    for (uint32_t look = 0; look < 56u; ++look) {
      const uint32_t function = (look >> 3) + 1u, high = look & 1u, quick = look >> 1 & 1u, wait = quick ? 0u : 2u * CPU_MHZ + look * 3u;
      if (high) REG(0x304) = bit; else REG(0x308) = bit;
      REG(0x310) = bit;
      *pad = gpio;
      for (uint32_t from = cycles(); cycles() - from < CPU_MHZ; ) {}
      REG(0x314) = bit;
      *pad = (function & 3u) << 4 | (function & 4u) << 6;
      for (uint32_t from = cycles(); cycles() - from < wait; ) {}
      *pad = gpio;
      const uint32_t one = REG(0x318) & bit;
      seen[p][function + 8u * quick] |= (uint8_t)((one ? 1u : 2u) << (high ? 2 : 0));
    }
    *pad = before;
  }
  early = (SPI_CMD & SPI_BUSY ? 0u : 1u) | (F_CMD & SPI_BUSY ? 0u : 2u);
  for (uint32_t from = cycles(); ((SPI_CMD | F_CMD) & SPI_BUSY) && cycles() - from < 5000u * CPU_MHZ; ) {}
  HOST_INF_SEL = select;
  F_USER = user; F_USER1 = user1;
  F_CTRL = ctrl; F_CLOCK = clock; REG(0x800) = mux;
  REG(0x830) = cs;
  REG(0x314) = 1u << 11;
  Cache_Read_Enable(0, 0, 1);
  __asm__ volatile("wsr.ps %0\n rsync" :: "a"(level));
  return early;
}

// Reads 64 KB of flash through the cache, 4 KB per sum, at 80 or 40 MHz. The cache has 32 KB, so every
// line comes from the flash. sound = 1: with the four sound pins busy at the same time.
IRAM void flash_read_test(uint32_t mhz, uint32_t sound, uint32_t *sums) {
  uint32_t level;
  __asm__ volatile("rsil %0, 15" : "=a"(level));
  while (F_CMD) {}
  const uint32_t clock = F_CLOCK, mux = REG(0x800);
  Cache_Read_Disable();
  if (mhz == 80u) { REG(0x800) = mux | 1u << 8; F_CLOCK = 0x80000000u; }
  else { REG(0x800) = mux & ~(1u << 8); F_CLOCK = 0x00001001u; }
  Cache_Read_Enable(0, 0, 1);
  const volatile uint32_t *from = (const volatile uint32_t *)0x40210000u;
  for (uint32_t block = 0; block < 16u; ++block) {
    uint32_t sum = 0;
    for (uint32_t w = 0; w < 1024u; ++w) {
      if (sound && !(SPI_CMD & SPI_BUSY)) SPI_CMD = SPI_BUSY;
      sum = (sum << 1 | sum >> 31) + *from++;
    }
    sums[block] = sum;
  }
  while (SPI_CMD & SPI_BUSY) {}
  Cache_Read_Disable();
  REG(0x800) = mux; F_CLOCK = clock;
  Cache_Read_Enable(0, 0, 1);
  __asm__ volatile("wsr.ps %0\n rsync" :: "a"(level));
}

IRAM uint32_t quad_peek(uint32_t rest, uint32_t us, uint32_t with_s2) {
  volatile uint32_t *const mux[4] = {&REG(0x808), &REG(0x804), &REG(0x82C), &REG(0x828)};
  uint32_t level, seen = 0;
  __asm__ volatile("rsil %0, 15" : "=a"(level));
  REG(0x314) = QUAD_LINES;                             // inputs, once they are GPIO
  for (uint32_t line = 0; line < 3u + with_s2; ++line) {
    volatile uint32_t *const m = mux[line];
    const uint32_t function = *m, bit = line == 0 ? 1u << 13 : line == 1 ? 1u << 12 : line == 2 ? 1u << 10 : 1u << 9;
    while (SPI_CMD & SPI_BUSY) {}
    const uint32_t from = cycles();
    SPI_CMD = SPI_BUSY;
    if (rest) while (SPI_CMD & SPI_BUSY) {}
    else while (cycles() - from < us * CPU_MHZ) {}
    *m = FUNCTION_3;
    const uint32_t in = REG(0x318);
    *m = function;
    if (in & bit) seen |= 1u << line;
  }
  while (SPI_CMD & SPI_BUSY) {}
  __asm__ volatile("wsr.ps %0\n rsync" :: "a"(level));
  return seen;
}
