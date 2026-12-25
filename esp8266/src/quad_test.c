// QUAD_TEST=1 ./build.sh: the four-pin stereo player with a hardware test in front of it. The test
// takes about 1 second and the sound check in main.c another 4; then the songs play as usual.
// One capture of a logic analyzer from before the reset, 6 MHz or more, answers everything:
//  - Roll call: every pin gives a number of pulses, so the channels may be connected in any order.
//  - The log goes out on TX (115200 baud), so a channel on TX has it in the capture.
// The analyzer is needed because the chip reads 0 from any pin that is not on its GPIO function
// (NodeMCU v3, 2026-12-25). Nothing in the flash is changed for good.
#include "audio.h"
#include "quad.h"

static void wait_us(uint32_t us) { const uint32_t from = cycles(); while (cycles() - from < us * CPU_MHZ) uart_pump(); }
static void hex(uint32_t n, uint32_t digits) {
  char text[9];
  text[digits] = 0;
  while (digits--) { const uint32_t v = n & 15u; text[digits] = (char)(v < 10u ? '0' + v : 'A' + v - 10u); n >>= 4; }
  print(text);
}
static void yes_no(uint32_t yes) { print(yes ? "yes\r\n" : "NO\r\n"); }
static void text_sent(void) { while (uart_waiting()) uart_pump(); wait_us(200); }

// ---- Pins ------------------------------------------------------------------------------------
typedef struct { uint32_t pin, mux, gpio; const char *name; } Pin;
static const Pin pins[] = {
  {13, 0x808, 3, "D7"}, {12, 0x804, 3, "D6"}, {10, 0x82C, 3, "S3"}, {9, 0x828, 3, "S2"}, {0, 0x834, 0, "D3"},
  {2, 0x838, 0, "D4"}, {3, 0x814, 3, "RX"}, {14, 0x80C, 3, "D5"}, {4, 0x83C, 0, "D2"}, {5, 0x840, 0, "D1"}};
#define PINS (sizeof pins / sizeof pins[0])
static uint32_t function_bits(uint32_t function) { return (function & 3u) << 4 | (function & 4u) << 6; }
static void pin_free(const Pin *p) { REG(0x314) = 1u << p->pin; REG(p->mux) = function_bits(p->gpio) | PULLED_UP; }

static void roll_call(uint32_t with_s2) {              // pulses of 20 us, 1 ms between the pins
  print("Roll call, pulses:");
  for (uint32_t p = 0; p < PINS; ++p) {
    const uint32_t bit = 1u << pins[p].pin;
    print(" "); print(pins[p].name); print("="); print_number(p + 1u, 1);
    if (pins[p].pin == 9u && !with_s2) { print("(skipped)"); continue; }
    REG(0x304) = bit;
    REG(0x310) = bit;
    for (uint32_t n = 0; n <= p; ++n) { REG(0x308) = bit; wait_us(20); REG(0x304) = bit; wait_us(20); }
    pin_free(&pins[p]);
    wait_us(1000);
  }
  print("\r\n");
}

// ---- What is between two pins? One is held low, the other high and then let go. A piezo is a capacitor and keeps it high;
// a coil (magnetic buzzer, speaker, earphones) or a short pulls it down.
static uint32_t pulled_down(const Pin *high, const Pin *low) {
  const uint32_t up = 1u << high->pin, down = 1u << low->pin;
  REG(0x304) = up; REG(0x308) = down;
  REG(0x310) = up | down;
  REG(high->mux) = function_bits(high->gpio); REG(low->mux) = function_bits(low->gpio);   // no pull-ups
  wait_us(20);
  REG(0x314) = up;
  wait_us(20);
  const uint32_t is_low = !(REG(0x318) & up);
  pin_free(high); pin_free(low);
  wait_us(200);
  return is_low;
}
static void between(const Pin *a, const Pin *b) {
  uint32_t n = 0;
  for (uint32_t i = 0; i < 4u; ++i) n += pulled_down(a, b) + pulled_down(b, a);
  print("Between "); print(a->name); print(" and "); print(b->name);
  print(n == 0u ? ": does not conduct (a piezo, or nothing)" : n == 8u ? ": CONDUCTS (a coil or a short), put 150 ohm in each wire" : ": unclear");
  print(" ("); print_number(n, 1); print(" of 8)\r\n");
}

// ---- Slow transfers: 156 kHz, 6.4 us per bit -------------------------------------------------
static void lines_on(uint32_t with_s2) {
  PIN_D7(FUNCTION_2); PIN_D6(FUNCTION_2); PIN_S3(FUNCTION_4);
  if (with_s2) PIN_S2(FUNCTION_4);
  REG(0x80C) = FUNCTION_2;                             // D5 = clock
}
static uint32_t word_of_test(uint32_t w) { return 0x84218421u ^ w * 0x11111111u; }   // every nibble differs from the next
static void fill(uint32_t last) {
  for (uint32_t w = 0; w < 16u; ++w) SPI_FIFO[w] = word_of_test(w);
  SPI_FIFO[15] = (word_of_test(15) & ~15u) | last;
}
static uint32_t finish(void) {                         // 0 = the transmitter hangs
  const uint32_t from = cycles();
  while (SPI_CMD & SPI_BUSY) if (cycles() - from > 100000u * CPU_MHZ) return 0;
  return 1;
}
static void rest_levels(void) {                        // what do the lines do after each last nibble?
  static const uint8_t last[] = {0, 15, 3, 12, 5, 10};
  for (uint32_t wp = 0; wp < 2u; ++wp) {
    SPI_CTRL = wp << 21;
    for (uint32_t i = 0; i < sizeof last; ++i) {
      fill(last[i]);
      SPI_CMD = SPI_BUSY;
      finish();
      wait_us(150);
    }
  }
  SPI_CTRL = 0;
}
static void peeks(uint32_t rest, uint32_t with_s2) {  // how many of 8 looks saw a 1, per line
  uint32_t ones[4] = {0, 0, 0, 0};
  for (uint32_t i = 0; i < 8u; ++i) {
    const uint32_t seen = quad_peek(rest, 200, with_s2);
    for (uint32_t line = 0; line < 4u; ++line) ones[line] += seen >> line & 1u;
    uart_pump();
  }
  for (uint32_t line = 4; line--; ) { print(line == 3u ? " " : ","); print_number(ones[line], 1); }
}
// Replaces words while the transfer runs: word w at the moment bit `bit` goes out.
static IRAM void replace(uint32_t w, uint32_t bit) {
  uint32_t level;
  __asm__ volatile("rsil %0, 15" : "=a"(level));
  const uint32_t from = cycles();
  SPI_CMD = SPI_BUSY;
  while (cycles() - from < bit * 1024u + 512u) {}
  SPI_FIFO[w] = 0xFFFFFFFFu;
  __asm__ volatile("wsr.ps %0\n rsync" :: "a"(level));
}

static uint32_t times[3];
static IRAM void speed(void) {                         // in CPU cycles
  uint32_t level, send = 0, all = 0, write = 0;
  __asm__ volatile("rsil %0, 15" : "=a"(level));
  for (uint32_t i = 0; i < 16u; ++i) {
    while (SPI_CMD & SPI_BUSY) {}
    const uint32_t a = cycles();
    volatile uint32_t *fifo = SPI_FIFO;
    for (uint32_t w = 0; w < 16u; ++w) fifo[w] = 0xCCCCCCCCu;
    const uint32_t b = cycles();
    SPI_CMD = SPI_BUSY;
    while (SPI_CMD & SPI_BUSY) {}
    const uint32_t c = cycles();
    if (c - b > send) send = c - b;
    if (c - a > all) all = c - a;
    if (b - a > write) write = b - a;
  }
  times[0] = write; times[1] = send; times[2] = all;
  __asm__ volatile("wsr.ps %0\n rsync" :: "a"(level));
}

// ---- Pin scan: functions 0 to 7 of a pin, each during one transfer of HSPI and one of the flash's
// SPI (with the flash deselected). The pin tables leave some of these functions open.
static uint32_t shadow_words[16];
static IRAM void nothing(void) {}
static void scan(const Pin *p, uint32_t with_s2) {
  const uint32_t before = REG(p->mux);
  REG(0x314) = 1u << p->pin;
  for (uint32_t function = 0; function < 8u; ++function) {
    quad_setup(8, 64);
    lines_on(with_s2);
    fill(15);
    REG(p->mux) = function_bits(function) | PULLED_UP;
    wait_us(100);
    SPI_CMD = SPI_BUSY;
    finish();
    REG(p->mux) = function_bits(p->gpio) | PULLED_UP;
    wait_us(100);
    PIN_S3(1u << 4);                                   // the flash's own IO2 and IO3
    if (with_s2) PIN_S2(1u << 4);
    REG(p->mux) = function_bits(function) | PULLED_UP;
    wait_us(20);
    flash_quad_shadow(7u << 18 | 63u << 12 | 31u << 6 | 63u, shadow_words, nothing);
    REG(p->mux) = function_bits(p->gpio) | PULLED_UP;
    wait_us(100);
  }
  REG(p->mux) = before;
}

// ---- What is on the functions that the pin tables leave open or mark with "?", and could they carry SPI data? The chip looks by
// itself (see pin_hunt), so the log has the whole answer. D7 and S3 show that the hunt can find a data pin.
static char hunt_state(const uint8_t *seen) {          // seen[0]: nothing sent, 1 to 8: one of the eight lines high
  static const char lines[] = "abcdABCD";
  uint32_t low = 0, high = 0, open = 0, line = 0;
  for (uint32_t s = 0; s < 9u; ++s) {
    if (seen[s] == (2u | 8u)) ++low;
    else if (seen[s] == (1u | 4u)) { ++high; line = s; }
    else if (seen[s] == (2u | 4u)) ++open;
  }
  return low == 9u ? 'L' : high == 9u ? 'H' : open == 9u ? '-' : low == 8u && high == 1u && line ? lines[line - 1u] : '~';
}
static void hunt(const HuntPin *which, uint32_t host) {
  static uint8_t seen[9][HUNT_PINS][16];
  uint32_t early = 0;
  for (uint32_t s = 0; s < 9u; ++s) {
    for (uint32_t p = 0; p < HUNT_PINS; ++p) for (uint32_t f = 0; f < 16u; ++f) seen[s][p][f] = 0;
    early |= pin_hunt(which, s ? 1u << (s - 1u) : 0u, host, seen[s]);
  }
  print("\r\n  routing "); hex(host, 2); print(":");
  for (uint32_t p = 0; p < HUNT_PINS; ++p) {
    char text[8];
    for (uint32_t f = 1; f < 8u; ++f) {
      uint8_t slow[9], quick[9];
      for (uint32_t s = 0; s < 9u; ++s) { slow[s] = seen[s][p][f]; quick[s] = seen[s][p][f + 8u]; }
      const char a = hunt_state(slow), b = hunt_state(quick);
      // A buzzer makes a data pin slow, so letters count from both. Otherwise the quick look: a pull-up cannot fake a level there.
      text[f - 1u] = a >= 'A' && a != 'H' && a != 'L' && a != '~' ? a : b;
    }
    text[7] = 0;
    print("  "); print(which[p].name); print(" "); print(text);
  }
  if (early) print(early == 1u ? "  (HSPI done early)" : early == 2u ? "  (flash SPI done early)" : "  (both done early)");
  text_sent();
}
static void hunts(void) {
  static HuntPin groups[2][HUNT_PINS] = {                // not const: must be in RAM
    {{4, 0x83C, 0, "D2"}, {5, 0x840, 0, "D1"}, {13, 0x808, FUNCTION_3, "D7"}, {10, 0x82C, FUNCTION_3, "S3"}},
    {{0, 0x834, 0, "D3"}, {2, 0x838, 0, "D4"}, {3, 0x814, FUNCTION_3, "RX"}, {1, 0x818, FUNCTION_3, "TX"}}};
  static const uint8_t routings[] = {0x00, 0x02, 0x40, 0x80, 0xA0};   // bits: 02 swap both SPIs, 40 and 80 overlap, 20 HSPI first
  print("Functions 1 to 7 of each pin. L drives low, H drives high, - drives nothing, ~ changes, abcd HSPI IO0 to IO3, ABCD flash SPI");
  quad_setup(8, 64);
  for (uint32_t p = 0; p < PINS; ++p) pin_free(&pins[p]);
  text_sent();
  for (uint32_t g = 0; g < 2u; ++g) for (uint32_t i = 0; i < sizeof routings; ++i) hunt(groups[g], routings[i]);
  print("\r\n");
}

// Blocks of 4 KB that came out wrong, of 16 times `rounds`. At 40 MHz the first round is the truth.
static uint32_t truth[16], sums[16];
static uint32_t wrong_blocks(uint32_t mhz, uint32_t sound, uint32_t rounds) {
  uint32_t wrong = 0;
  while (rounds--) {
    flash_read_test(mhz, sound, sums);
    for (uint32_t i = 0; i < 16u; ++i) wrong += sums[i] != truth[i];
    uart_pump();
  }
  return wrong;
}
static void flash_speeds(uint32_t sound) {
  if (!sound) flash_read_test(40, 0, truth);
  print(sound ? "Flash reading while the sound pins move" : "Flash reading, pins quiet");
  print(": wrong blocks at 40 MHz "); print_number(wrong_blocks(40, sound, 4), 1);
  print(" of 64, at 80 MHz "); print_number(wrong_blocks(80, sound, 16), 1); print(" of 256\r\n");
}

void quad_test(void) {
  for (uint32_t p = 0; p < PINS; ++p) pin_free(&pins[p]);
  print("\r\n\r\n==== Four-pin stereo test, version 9 ====\r\nFlash ID "); hex(flash_id(), 6);
  print(", status "); hex(flash_command(0x05, 0, 0, 8), 2); print(" "); hex(flash_command(0x35, 0, 0, 8), 2); print(" "); hex(flash_command(0x15, 0, 0, 8), 2);
  print("\r\n");
  flash_speeds(0);
  static const char *const how[] = {"NO", "already does", "yes, with command 31", "yes, with command 01"};
  const uint32_t hold = flash_hold_off();
  print("Flash ignores S2 (HOLD): "); print(how[hold]);
  print(", status now "); hex(flash_command(0x05, 0, 0, 8), 2); print(" "); hex(flash_command(0x35, 0, 0, 8), 2); print("\r\n");
  roll_call(hold != 0);
  between(&pins[0], &pins[1]);
  if (hold) between(&pins[2], &pins[3]);

  quad_setup(8, 64);
  fill(15);
  SPI_CMD = SPI_BUSY;
  print("Transfer ends: "); yes_no(finish());
  lines_on(hold != 0);
  wait_us(5000);
  print("Rest levels: 12 transfers, WP low, then high, last nibble 0 F 3 C 5 A\r\n");
  rest_levels();
  wait_us(3000);
  // The same without an analyzer. Known so far: D7 0, D6 0, S2 1.
  print("Peeking, IO3 to IO0 = S2 S3 D6 D7, 8 looks each. While sending");
  static const uint8_t values[] = {0, 1, 2, 4, 8, 15};
  for (uint32_t i = 0; i < sizeof values; ++i) {
    for (uint32_t w = 0; w < 16u; ++w) SPI_FIFO[w] = values[i] * 0x11111111u;
    peeks(0, hold != 0); print(values[i] == 15u ? " (F)" : " ("); if (values[i] != 15u) { hex(values[i], 1); print(")"); }
  }
  print("\r\n  at rest, WP low/high after 0 and F:");
  for (uint32_t i = 0; i < 4u; ++i) {
    SPI_CTRL = (i >> 1) << 21;
    for (uint32_t w = 0; w < 16u; ++w) SPI_FIFO[w] = i & 1u ? 0xFFFFFFFFu : 0;
    peeks(1, hold != 0);
  }
  SPI_CTRL = 0;
  print("\r\n");
  print("Replacing words: word 3 at bit 24, 28, 31, 32, 36, then word 15 at bit 100\r\n");
  static const uint8_t at[][2] = {{3, 24}, {3, 28}, {3, 31}, {3, 32}, {3, 36}, {15, 100}};
  for (uint32_t i = 0; i < 6u; ++i) { fill(15); replace(at[i][0], at[i][1]); finish(); wait_us(150); }
  wait_us(3000);
  for (uint32_t n = 23; n <= 25u; ++n) {
    quad_setup(1, n);
    speed();
    print("Clock 80/"); print_number(n, 1); print(": refill "); print_number(times[0], 1); print(", send "); print_number(times[1], 1);
    print(", both "); print_number(times[2], 1); print(" of 6656 cycles\r\n");
  }
  quad_setup(1, 24);
  for (uint32_t w = 0; w < 16u; ++w) SPI_FIFO[w] = 0x55AA6699u;
  flash_speeds(1);
  for (uint32_t w = 0; w < 16u; ++w) shadow_words[w] = word_of_test(w);
  print("Pin scan, functions 0 to 7, HSPI and flash SPI by turns: D3 D4 RX D2 D1, then TX\r\n");
  static const uint8_t which[] = {4, 5, 6, 8, 9};
  wait_us(20000);
  for (uint32_t i = 0; i < sizeof which; ++i) { scan(&pins[which[i]], hold != 0); wait_us(1000); }
  text_sent();
  static const Pin tx = {1, 0x818, 3, "TX"};
  scan(&tx, hold != 0);
  REG(0x818) = 0;                                      // GPIO1 = U0TXD again
  hunts();
  for (uint32_t p = 0; p < PINS; ++p) pin_free(&pins[p]);
  board_start();
  wait_us(2000);
  print("\r\nPins done.\r\n");
}
