// The grey OLED of Minespclone (MIT, Copyright (c) 2026 Kouzerumatsukite), without interrupts: the SPI transmitter makes
// the I2C signals on two lines, and whoever draws calls grey_poll() every few microseconds.
//
// The panel's own picture clock cannot be read, so it is caught instead. Kouzy's panel needs 9.5 ms for its 64 rows, a plane
// lasts 10. In every plane, counted from its release:
//   0.0 ms  release: this plane's light, 64 rows. The panel starts with the scroller, whose rows come first.
//           The last two pages of the picture are written, and the scroller if it moved; the panel gets there later.
//   4.5     park: 16 rows. The panel still finishes its 64, then goes round in the scroller, the same in all planes.
//   6.0     the other four pages of the next plane; the panel is through with them.
//  10.0     the next release.
// So every plane is shown exactly once, and at its own light. Between 1.5 and 6 there is time for other things.
#include "grey.h"
#include "board.h"
#include "oled.h"
#include "oled_port.h"

#ifndef GREY_SPI_DIV
#define GREY_SPI_DIV 10u                                // 80 MHz / 10 = 8 MHz = 2.6 Mbit/s of I2C. Kouzy's panel can take 11.4 MHz
#endif
#define SPI_CMD   REG(0x100)
#define SPI_USER1 REG(0x120)
#define SPI_FIFO  (&REG(0x140))
#define SPI_BUSY  (1u << 18)

#ifndef GREY_BITS
#define GREY_BITS 3                                     // 8 shades, 33 whole pictures a second
#endif
#ifndef GREY_PLANE_US
#define GREY_PLANE_US 9984                              // as long as a block of sound, so there is one of each
#endif
uint32_t grey_bits = GREY_BITS, grey_plane_us = GREY_PLANE_US, grey_shown, grey_sent, grey_late;
static Planes sets[2] SPARE;
static uint32_t units[256][2] SPARE;                    // every byte as the 56 bits that the two lines need for it
static uint32_t showing, ready;                         // ready = the other set waits
static uint32_t plane, step, left, released, fresh_top;
static const uint32_t *data;

// ---- One SPI transfer ------------------------------------------------------------------------
static inline void go(uint32_t bytes) { SPI_USER1 = (SPI_USER1 & ~(0x1FFu << 17)) | (bytes * 8u - 1u) << 17; SPI_CMD |= SPI_BUSY; }
static void send_units(const uint32_t *list, uint32_t count) {
  uint32_t words[17] = {0}, bytes = 0;
  for (uint32_t i = 0; i < count; ++i) bytes += oled_encode((uint8_t *)words + bytes, list[i]);
  for (uint32_t i = 0; i < 16u; ++i) SPI_FIFO[i] = words[i];
  go(bytes);
}
HOT static void send_eight(uint32_t last) {             // eight bytes of picture = 56 bytes for the lines, 63 with a STOP
  volatile uint32_t *fifo = SPI_FIFO;
  uint32_t acc = 0, have = 0;
  for (uint32_t w = 0; w < 2u; ++w) {
    uint32_t four = *data++;
    for (uint32_t i = 0; i < 4u; ++i, four >>= 8) {
      const uint32_t *u = units[four & 255u], a = u[0], b = u[1];
      if (!have) { *fifo++ = a; acc = b; have = 24; continue; }
      *fifo++ = acc | a << have; acc = a >> (32u - have);
      *fifo++ = acc | b << have; acc = b >> (32u - have);
      have -= 8u;
    }
  }
  if (last) { *fifo++ = 0xFFFFFF8Bu; *fifo++ = 0x00FFFFFFu; }   // STOP, then idle, as in oled_encode()
  while (fifo < SPI_FIFO + 16) *fifo++ = 0;             // the unused end must stay 0: both lines low
  go(last ? 63u : 56u);
}

// ---- What the panel gets, in order -----------------------------------------------------------
static uint32_t page_units(uint32_t *list, uint32_t page) {
  data = page < 6u ? &sets[showing].planes[plane][page * 32u] : &sets[showing].top[(page - 6u) * 32u];
  left = 128;
  list[0] = ADDRESS; list[1] = 0x80; list[2] = 0xB0u | page; list[3] = 0x80; list[4] = 0x00; list[5] = 0x80; list[6] = 0x10; list[7] = 0x40;
  return 8;
}
static uint32_t since_release(void) { return (cycles() - released) / CPU_MHZ; }
static void next_picture(void) { fresh_top = ready; if (ready) { showing ^= 1u; ready = 0; ++grey_shown; } }
enum {FIRST, RELEASE = 4, LAST, SCROLLER = 7, PARK = 9};   // steps: four pages, release, two pages, two of the scroller, park
static uint32_t next_units(uint32_t *list) {            // returns how many; may set data and left
  if (oled_kind == OLED_GPIO) {                         // one bit per pixel, page after page
    if (step == 8u) { step = 0; ++grey_sent; next_picture(); }
    return page_units(list, step++);
  }
  if (step == FIRST) {
    if (since_release() < grey_plane_us * 3u / 5u) return 0;
    if (plane == 0u) next_picture();
  }
  if (step == RELEASE) {
    const uint32_t at = since_release();
    if (at < grey_plane_us) return 0;
    if (at > grey_plane_us + 200u) ++grey_late;
    released = at < 2u * grey_plane_us ? released + grey_plane_us * CPU_MHZ : cycles();
    ++step;
    list[0] = ADDRESS; list[1] = 0x00; list[2] = 0x81; list[3] = 0xFFu >> plane; list[4] = 0xA8; list[5] = STOP | 0x3Fu;
    return 6;
  }
  if (step == SCROLLER && !(fresh_top && plane == 0u)) step = PARK;   // once per picture
  if (step == PARK) {
    if (since_release() < grey_plane_us * 9u / 20u) return 0;
    step = FIRST; ++grey_sent; if (++plane >= grey_bits) plane = 0;
    list[0] = ADDRESS; list[1] = 0x00; list[2] = 0xA8; list[3] = STOP | 0x0Fu;
    return 4;
  }
  const uint32_t page = step < RELEASE ? step : step - 1u;
  ++step;
  return page_units(list, page);
}
uint32_t grey_pause(void) {                             // microseconds in which the panel needs nothing
  if (oled_kind != OLED_SPI) return 10000;
  if (left || (step != FIRST && step != PARK)) return 0;
  const uint32_t at = since_release(), until = grey_plane_us * 3u / 5u;
  return at < until ? until - at : 0;
}
void grey_poll(void) {
  static uint32_t list[8], at, count;
  if (oled_kind == OLED_SPI) {
    if (SPI_CMD & SPI_BUSY) return;
    if (left) { left -= 8u; send_eight(!left); return; }
    count = next_units(list);
    if (count) send_units(list, count);
  } else if (oled_kind == OLED_GPIO) {
    if (at < count) { queue[head++ & (QUEUE - 1u)] = (uint16_t)list[at++]; oled_poll(); return; }
    if (left) {
      const uint32_t i = 128u - left--, b = data[i >> 2] >> ((i & 3u) * 8u) & 255u;
      queue[head++ & (QUEUE - 1u)] = (uint16_t)(b | (left ? 0u : STOP)); oled_poll(); return;
    }
    at = 0; count = next_units(list);
  }
}
Planes *grey_next(void) { return oled_kind && !ready ? &sets[showing ^ 1u] : 0; }
void grey_commit(void) { ready = 1; }
void grey_set(uint32_t bits) { grey_bits = oled_kind == OLED_GPIO ? 1u : bits; plane = plane < grey_bits ? plane : 0; quant_start(grey_bits); }

uint32_t grey_start(void) {
  for (uint32_t s = 0; s < 2u; ++s) for (uint32_t i = 0; i < sizeof(Planes) / 4u; ++i) ((uint32_t *)&sets[s])[i] = 0;
  oled_start();
  if (!oled_kind) return 0;
  for (uint32_t v = 0; v < 256u; ++v) { uint32_t w[2] = {0, 0}; (void)oled_encode((uint8_t *)w, v); units[v][0] = w[0]; units[v][1] = w[1]; }
  // Minespclone's tuned numbers: fastest picture clock, short charging, scan from below, rows turned by 16 so that the first
  // 16 rows of every scan are the scroller.
  static const uint32_t greys[] FLASH = {ADDRESS, 0x00, 0xD5, 0xF0, 0xD9, 0x32, 0xDB, 0x00, 0xC0, 0xD3, 0x10, 0x70, 0xA8, STOP | 0x3Fu};
  static const uint32_t plain[] FLASH = {ADDRESS, 0x00, 0xC0, STOP | 0x40u};
  const uint32_t spi = oled_kind == OLED_SPI, n = spi ? sizeof greys / 4u : sizeof plain / 4u;
  for (uint32_t i = 0; i < n; ++i) queue[head++ & (QUEUE - 1u)] = (uint16_t)(spi ? greys[i] : plain[i]);
  while (queued()) (void)oled_poll();
  if (spi) {
    while (SPI_CMD & SPI_BUSY) {}
    REG(0x118) = (GREY_SPI_DIV - 1u) << 12 | GREY_SPI_DIV / 2u;
  }
  grey_set(grey_bits);
  return oled_kind;
}
