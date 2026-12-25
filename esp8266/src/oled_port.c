// How the ESP8266 reaches the OLED: SPI hardware on D7/D6, plain GPIO on D2/D1.
#include "oled.h"
#include "board.h"
#include "oled_port.h"

#ifndef OLED_KHZ
#define OLED_KHZ 400          // I2C clock on the SPI pins; the datasheet's limit is 400
#endif

#define GPIO_OUT_CLEAR  REG(0x308)
#define GPIO_DRIVE      REG(0x310)
#define GPIO_RELEASE    REG(0x314)
#define GPIO_IN         REG(0x318)
#define SPI_CMD         REG(0x100)
#define SPI_CTRL        REG(0x108)
#define SPI_CTRL1       REG(0x10C)
#define SPI_CLOCK       REG(0x118)
#define SPI_USER        REG(0x11C)
#define SPI_USER1       REG(0x120)
#define SPI_FIFO        (&REG(0x140))
#define SPI_BUSY        (1u << 18)

static void spi_send(const uint32_t *words, uint32_t bytes) {
  for (uint32_t i = 0; i < 16u; ++i) SPI_FIFO[i] = words[i];
  SPI_USER1 = (SPI_USER1 & ~(0x1FFu << 17)) | (bytes * 8u - 1u) << 17;
  SPI_CMD |= SPI_BUSY;
}
__attribute__((unused)) static void spi_open(void) {
  for (uint32_t pin = 12; pin <= 13; ++pin) {
    REG(0x328 + 4 * pin) &= 0xFu << 7;                  // push-pull
    GPIO_RELEASE = 1u << pin;
    REG(pin == 12 ? 0x804 : 0x808) = 2u << 4;           // HSPI MISO, MOSI. SCK (GPIO14) is not needed
  }
  REG(0x800) &= ~(1u << 9);
  const uint32_t n = (80000u + 12u * OLED_KHZ - 1u) / (12u * OLED_KHZ);   // 80 MHz / 4 / n = 3 clocks per I2C bit
  SPI_CTRL = 0;
  SPI_CLOCK = 3u << 18 | (n - 1u) << 12 | n / 2u;
  SPI_USER = 1u << 27 | 1u << 12;                       // MOSI phase only, on two lines
  SPI_USER1 = 0;
  SPI_CTRL1 = 0;
  uint32_t idle[16] = {0xFFFFFFFFu, 0x00FFFFFFu};
  spi_send(idle, UNIT);
}
static uint32_t spi_poll(void) {
  if ((SPI_CMD & SPI_BUSY) || !queued()) return 0;
  uint32_t words[17] = {0}, bytes = 0;                  // the unused end must stay 0: both lines low
  while (queued()) {
    const uint32_t unit = queue[tail & (QUEUE - 1u)];
    if (bytes + (unit & STOP ? 2u * UNIT : UNIT) > 9u * UNIT) break;
    bytes += oled_encode((uint8_t *)words + bytes, unit);
    ++tail;
  }
  spi_send(words, bytes);
  return 1;
}

// ---- Plain bit-banged I2C, for finding the panel and for the D2/D1 wiring --------------------
static uint32_t sda, scl;
static void half_bit(void) { const uint32_t from = cycles(); while (cycles() - from < 190u) {} }
static void line(uint32_t pin, uint32_t level) { if (level) GPIO_RELEASE = pin; else GPIO_DRIVE = pin; }
static uint32_t gpio_send(uint32_t unit) {
  if (unit & START) { line(sda, 1); line(scl, 1); half_bit(); line(sda, 0); half_bit(); line(scl, 0); }
  for (uint32_t i = 8; i--;) { line(sda, unit >> i & 1u); half_bit(); line(scl, 1); half_bit(); line(scl, 0); }
  line(sda, 1); half_bit(); line(scl, 1); half_bit();
  const uint32_t ack = !(GPIO_IN & sda);
  line(scl, 0);
  if (unit & STOP) { line(sda, 0); half_bit(); line(scl, 1); half_bit(); line(sda, 1); half_bit(); }
  return ack;
}
static uint32_t probe(uint32_t sda_pin, uint32_t scl_pin, uint32_t sda_mux, uint32_t scl_mux, uint32_t gpio_function) {
  sda = 1u << sda_pin; scl = 1u << scl_pin;
  GPIO_RELEASE = sda | scl;
  GPIO_OUT_CLEAR = sda | scl;
  REG(sda_mux) = gpio_function << 4 | 1u << 7;          // GPIO with pull-up
  REG(scl_mux) = gpio_function << 4 | 1u << 7;
  for (uint32_t i = 0; i < 40u; ++i) half_bit();
  for (uint32_t i = 0; i < 9u; ++i) { line(scl, 0); half_bit(); line(scl, 1); half_bit(); }   // free a stuck bus
  if (!(GPIO_IN & scl)) return 0;
  return gpio_send(ADDRESS | STOP);
}

uint32_t oled_port_start(void) {
#if !QUAD                                               // there D7 and D6 are the left side
  if (probe(13, 12, 0x808, 0x804, 3)) { oled_sda = 13; oled_scl = 12; spi_open(); return OLED_SPI; }
#endif
  if (probe(4, 5, 0x83C, 0x840, 0)) { oled_sda = 4; oled_scl = 5; return OLED_GPIO; }
  return OLED_NONE;
}
uint32_t oled_poll(void) {
  if (oled_kind == OLED_SPI) return spi_poll();
  if (oled_kind != OLED_GPIO || !queued()) return 0;
  (void)gpio_send(queue[tail++ & (QUEUE - 1u)]);
  return 1;
}
