#include "oled.h"
#include "board.h"
#include "player.h"
#include "oled_port.h"

uint32_t oled_kind, oled_queued_bytes, oled_sda, oled_scl;

// ---- Queue of I2C bytes. A START or STOP belongs to the byte it comes with. ------------------
uint16_t queue[QUEUE];
uint32_t head, tail;
static void put(uint32_t unit) { queue[head++ & (QUEUE - 1u)] = (uint16_t)unit; ++oled_queued_bytes; }

// ---- I2C from the SPI transmitter (the trick of Minespclone's grey OLED modes) ---------------
// In dual-line mode every SPI clock puts one bit on MOSI and one on MISO at the same moment: here
// SDA and SCL. One I2C byte is 28 clocks = 7 FIFO bytes, laid out by phase_encoder.h so that the
// stream may pause after any of them. The FIFO takes nine at a time and sends them on its own.
#define PAIR(sda, scl) ((scl) << 1 | (sda))
uint32_t oled_encode(uint8_t *out, uint32_t unit) {
  uint32_t acc = unit & START ? PAIR(1u, 1u) << 2 | PAIR(0u, 1u)      // bus free, then START
                              : PAIR(0u, 1u) << 2 | PAIR(0u, 1u);     // clock of the previous ACK
  uint32_t phases = 2, before = 0, n = 0;
  for (uint32_t i = 8; i--;) {                          // SCL low: hold the old bit, set the new one; then SCL high
    const uint32_t bit = unit >> i & 1u;
    acc = acc << 6 | PAIR(before, 0u) << 4 | PAIR(bit, 0u) << 2 | PAIR(bit, 1u);
    before = bit;
    for (phases += 3; phases >= 4; phases -= 4) out[n++] = (uint8_t)(acc >> (phases - 4) * 2);
  }
  acc = acc << 4 | PAIR(before, 0u) << 2 | PAIR(0u, 0u);   // ACK: the panel pulls SDA low as well
  out[n++] = (uint8_t)acc;
  if (unit & STOP) {                                    // ACK clock, SCL low so the panel lets go, STOP, idle
    out[n++] = PAIR(0u, 1u) << 6 | PAIR(0u, 0u) << 4 | PAIR(0u, 1u) << 2 | PAIR(1u, 1u);
    while (n < 2u * UNIT) out[n++] = 0xFFu;
  }
  return n;
}

// ---- Panel -----------------------------------------------------------------------------------
static uint8_t screen[8][128];                          // what the panel's memory holds
static uint32_t top_line;                               // memory line shown at the top

__attribute__((unused)) static void oled_setup(uint32_t (*send)(void)) {
  // Start-up commands, four to a word because flash is read in words. The six NOPs finish
  // any command a reset may have cut short (from Minespclone's ssd1306_clean.h).
  static const uint32_t setup[] FLASH = {
    0xE3E3E3E3, 0xE3E3AE2E, 0xD580A83F, 0xD3004020, 0x02A1C8DA, 0x1281CFD9, 0xF1DB40A4, 0xA68D14E3
  };
  put(ADDRESS); put(0x00);
  for (uint32_t i = 0; i < sizeof(setup) / 4u; ++i)
    for (uint32_t shift = 32; shift; shift -= 8) put(setup[i] >> (shift - 8) & 0xFFu);
  put(STOP | 0xE3u);
  for (uint32_t page = 0; page < 8u; ++page) {          // the panel powers up full of noise
    put(ADDRESS); put(0x80); put(0xB0 | page); put(0x80); put(0x00); put(0x80); put(0x10); put(0x40);
    for (uint32_t x = 0; x < 127u; ++x) put(0);
    put(STOP);
    while (queued() > QUEUE - 160u) send();
  }
  put(ADDRESS); put(0x00); put(STOP | 0xAFu);           // on
  while (queued()) send();
}

void oled_start(void) {
#if OLED
  oled_kind = oled_port_start();
  if (!oled_kind) return;
  oled_setup(oled_poll);
#endif
}

uint32_t oled_ready(void) { return oled_kind && queued() < 200u; }

// The panel can start its picture at any memory line, so falling costs one command. The line that
// leaves at the bottom becomes the new one on top; only its changed pixels are sent.
void oled_push_row(const PixelRow *row) {
  top_line = (top_line - 1u) & 63u;
  uint8_t *page = screen[top_line >> 3];
  const uint32_t mask = 1u << (top_line & 7u);
  uint32_t last = 0xFFFFu;                              // last column sent, none yet
  for (uint32_t x = 0; x < 128u; ++x) {
    const uint32_t on = row->bits[x >> 5] >> (31u - (x & 31u)) & 1u;
    if (((page[x] & mask) != 0) == on) continue;
    page[x] ^= (uint8_t)mask;
    if (last != 0xFFFFu && x - last <= 7u) {            // short gaps are cheaper to fill than to skip
      while (++last < x) put(page[last]);
    } else {
      if (last != 0xFFFFu) queue[(head - 1u) & (QUEUE - 1u)] |= STOP;
      put(ADDRESS);
      put(0x80); put(0xB0u | top_line >> 3);
      put(0x80); put(x & 15u);
      put(0x80); put(0x10u | x >> 4);
      put(0x40);
    }
    put(page[x]);
    last = x;
  }
  if (last != 0xFFFFu) queue[(head - 1u) & (QUEUE - 1u)] |= STOP;
  put(ADDRESS); put(0x00); put(STOP | 0x40u | top_line);
}

// ---- Titles ----------------------------------------------------------------------------------
#define GLYPH_ROWS 8u                                  // seven, and one more for the tails of g, p, q and y
static uint32_t glyph_width(char c) { return title_font[c < 32 || c > 126 ? '?' - 32 : c - 32][1] >> 24; }

uint32_t oled_draw_title(PixelRow *rows, uint32_t max_rows, const char *text) {
  for (uint32_t i = 0; i < max_rows; ++i) for (uint32_t w = 0; w < 4u; ++w) rows[i].bits[w] = 0;
  uint32_t y = 0;
  while (*text && y + GLYPH_ROWS <= max_rows) {
    // Longest run of words that fits, or everything up to a line break.
    uint32_t width = 0, end = 0, end_width = 0, i = 0;
    for (;; ++i) {
      const char c = text[i];
      if (!c || c == '\n' || c == ' ') { end = i; end_width = width; }
      if (!c || c == '\n') break;
      width += glyph_width(c);
      if (width > 129u) break;                          // the last column of a letter is empty
    }
    if (!end) { end = i; end_width = width; }           // one very long word
    uint32_t x = (129u - end_width) / 2u;
    for (i = 0; i < end; ++i) {
      const uint32_t *glyph = title_font[text[i] < 32 || text[i] > 126 ? '?' - 32 : text[i] - 32];
      const uint32_t columns = glyph[1] >> 24;
      for (uint32_t c = 0; c < columns; ++c, ++x) {
        const uint32_t column = glyph[c >> 2] >> ((c & 3u) * 8u) & 0xFFu;
        if (x < 128u) for (uint32_t r = 0; r < GLYPH_ROWS; ++r)
          if (column >> r & 1u) rows[y + r].bits[x >> 5] |= 0x80000000u >> (x & 31u);
      }
    }
    text += end;
    if (*text) ++text;
    y += 10u;
  }
  return y ? y - (10u - GLYPH_ROWS) : 0;
}
