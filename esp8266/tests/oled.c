// The OLED code against a pretend panel: reads the SPI bytes as I2C and must end up with the right picture.
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "../src/oled.c"
#include "../src/oled_port.c"

volatile uint32_t test_registers[0x1000];
uint32_t cycles(void) { static uint32_t t; return t += 100; }

static uint8_t ram[8][128];
static int column, row_page, first_line, mode = -1, on, args, pending;
static int state, bits, shift, control, data, more;      // state: 0 idle, 1 address, 2 control byte, 3 payload
static long stops, bytes;
static void command(int b) {
  if (args) { --args; if (pending == 0x20) mode = b; return; }
  if (b <= 0x0F) column = (column & 0xF0) | b;
  else if (b <= 0x1F) column = (column & 15) | (b & 15) << 4;
  else if (b >= 0x40 && b <= 0x7F) first_line = b & 63;
  else if (b >= 0xB0 && b <= 0xB7) row_page = b & 7;
  else if (b == 0xAE || b == 0xAF) on = b & 1;
  else if (strchr("\x20\x23\x81\x8D\xA8\xD3\xD5\xD9\xDA\xDB", b)) { pending = b; args = 1; }
}
static void byte_received(int b) {
  ++bytes;
  if (state == 1) { if (b != 0x78) { printf("address %02X\n", b); exit(1); } state = 2; return; }
  if (state == 2) { more = b >> 7; data = b >> 6 & 1; state = 3; (void)control; return; }
  if (data) { if (mode != 2) { printf("not in page mode\n"); exit(1); } ram[row_page][column] = (uint8_t)b; column = (column + 1) & 127; }
  else command(b);
  if (more) state = 2;
}
static void lines_are(int d, int c) {
  static int pd = 1, pc = 1;
  if (pc && c && pd && !d) { state = 1; bits = 0; }
  else if (pc && c && !pd && d) { if (state && bits > 1) {   // one clock belongs to the STOP itself
      printf("STOP inside a byte\n"); exit(1); } state = 0; ++stops; }
  else if (!pc && c && state) { if (bits < 8) shift = shift << 1 | d; ++bits; }
  else if (pc && !c && bits == 9) { byte_received(shift & 255); bits = 0; }
  pd = d; pc = c;
}
static void run_spi(void) {
  while (REG(0x100) & SPI_BUSY) {
    const uint8_t *fifo = (const uint8_t *)&REG(0x140);
    const uint32_t n = ((REG(0x120) >> 17 & 0x1FF) + 1) / 8;
    for (uint32_t i = 0; i < n; ++i) for (int s = 6; s >= 0; s -= 2) lines_are(fifo[i] >> s & 1, fifo[i] >> (s + 1) & 1);
    if (n % 7) { printf("cut inside a block\n"); exit(1); }
    REG(0x100) &= ~SPI_BUSY;
    lines_are(0, 0);                                      // the pins fall low after every FIFO load...
    lines_are(0, 1);                                      // ...and SCL drifts up through its pull-up
    oled_poll();
  }
}

static uint32_t pump(void) { const uint32_t sent = oled_poll(); run_spi(); return sent; }

int main(void) {
  static PixelRow history[64];
  memset(ram, 0xA5, sizeof ram);                          // power-on noise
  oled_kind = OLED_SPI;
  spi_open(); run_spi();
  srand(7);
  // panel set-up as oled_start() does it, without the probing
  oled_setup(pump);
  if (oled_poll() != 0) { puts("idle poll reported work"); return 1; }
  oled_kind = OLED_NONE;
  if (oled_poll() != 0) { puts("absent OLED reported work"); return 1; }
  oled_kind = OLED_SPI;
  if (!on || mode != 2) { printf("panel not set up\n"); return 1; }
  for (int line = 0; line < 3000; ++line) {
    PixelRow row = {{0, 0, 0, 0}};
    const int kind = line / 64 % 4;                       // empty, sparse, notes, noise
    for (int x = 0; x < 128; ++x)
      if (kind == 1 ? rand() % 40 == 0 : kind == 2 ? (x + line / 9) % 23 < 4 : kind == 3 ? rand() % 2 : 0)
        row.bits[x >> 5] |= 0x80000000u >> (x & 31);
    memmove(history + 1, history, sizeof history - sizeof *history);
    history[0] = row;
    if (!oled_ready()) { printf("queue full\n"); return 1; }
    oled_push_row(&row);
    if (!queued() || oled_poll() != 1) { puts("queued SPI work not reported"); return 1; }
    if (oled_poll() != 0) { puts("busy SPI poll reported work"); return 1; }
    run_spi();
    while (queued()) pump();
    if (oled_poll() != 0) { puts("drained SPI poll reported work"); return 1; }
    for (int y = 0; y < 64; ++y) for (int x = 0; x < 128; ++x) {
      const int g = (first_line + y) & 63, lit = ram[g >> 3][x] >> (g & 7) & 1, want = history[y].bits[x >> 5] >> (31 - (x & 31)) & 1;
      if (lit != want) { printf("line %d: pixel %d,%d is %d\n", line, x, y, lit); return 1; }
    }
  }
  PixelRow title[48];
  if (oled_draw_title(title, 48, "gypq") != 8u) { puts("title height omits descenders"); return 1; }
  if (!(title[7].bits[0] | title[7].bits[1] | title[7].bits[2] | title[7].bits[3])) { puts("title descenders missing"); return 1; }
  if (oled_draw_title(title, 48, "g\ny\np\nq\ng") != 48u) { puts("five-line title truncated"); return 1; }
  printf("3000 lines drawn correctly, %.0f I2C bytes per line on average\n", bytes / 3000.0);
  return 0;
}
