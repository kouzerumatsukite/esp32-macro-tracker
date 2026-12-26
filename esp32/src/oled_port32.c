// How the ESP32 reaches the OLED. The GPIO matrix can put the SPI transmitter's two data lines on
// any pins, so the usual I2C wiring works as it is.
#include "oled.h"
#include "board.h"
#include "oled_port.h"

#ifndef OLED_KHZ
#define OLED_KHZ 400
#endif
#ifndef CHIP_NAME                                      // the SPI part below knows the classic ESP32 only
#define SPI2(offset)      REG32(0x3FF64000 + (offset))
#define SPI2_CMD          SPI2(0x00)
#define SPI2_CTRL         SPI2(0x08)
#define SPI2_CTRL2        SPI2(0x14)
#define SPI2_CLOCK        SPI2(0x18)
#define SPI2_USER         SPI2(0x1C)
#define SPI2_USER1        SPI2(0x20)
#define SPI2_USER2        SPI2(0x24)
#define SPI2_MOSI_LENGTH  SPI2(0x28)
#define SPI2_PIN          SPI2(0x34)
#define SPI2_SLAVE        SPI2(0x38)
#define SPI2_FIFO         (&SPI2(0x80))
#define SPI2_DMA_CONF     SPI2(0x100)
#define SPI2_DMA_OUT_LINK SPI2(0x104)
#define SPI_DMA_CHANNELS  REG32(0x3FF005A8)
#define PERIP_CLK_EN      REG32(0x3FF000C0)
#define PERIP_RST_EN      REG32(0x3FF000C4)
#define SPI_BUSY (1u << 18)
#define SIGNAL_SPI2_Q 9u                                // MISO
#define SIGNAL_SPI2_D 10u                               // MOSI
#endif

// ---- Bit-banged I2C: finds the panel, and carries on if the SPI test below fails --------------
static void half_bit(void) { const uint32_t from = cycles(); while (cycles() - from < 5u * CPU_MHZ / 4u) {} }
static void line(uint32_t pin, uint32_t level) { if (level) GPIO_RELEASE(pin); else GPIO_DRIVE(pin); }
static uint32_t gpio_send(uint32_t unit) {
  const uint32_t sda = oled_sda, scl = oled_scl;
  if (unit & START) { line(sda, 1); line(scl, 1); half_bit(); line(sda, 0); half_bit(); line(scl, 0); }
  for (uint32_t i = 8; i--;) { line(sda, unit >> i & 1u); half_bit(); line(scl, 1); half_bit(); line(scl, 0); }
  line(sda, 1); half_bit(); line(scl, 1); half_bit();
  const uint32_t ack = !GPIO_LEVEL(sda);
  line(scl, 0);
  if (unit & STOP) { line(sda, 0); half_bit(); line(scl, 1); half_bit(); line(sda, 1); half_bit(); }
  return ack;
}
static void gpio_pins(void) {
  for (uint32_t i = 0; i < 2u; ++i) {
    const uint32_t pin = i ? oled_scl : oled_sda;
    GPIO_RELEASE(pin);
    GPIO_OUT_CLEAR(pin);
    pin_connect(pin, SIGNAL_GPIO, PULL_UP);
  }
}
static uint32_t sounds(uint32_t pin) {                  // is there sound on this pin?
#if OUTPUT_IDAC
  return pin == 25u || pin == 26u;
#else
  return pin == board_pin[PIN_SOUND] || pin == board_pin[PIN_SOUND_2] || (OUTPUT_DAC && pin == board_pin[PIN_SOUND_3]) ||
    (STEREO && (pin == board_pin[PIN_RIGHT] || pin == board_pin[PIN_RIGHT_2]));
#endif
}
static uint32_t probe(uint32_t sda, uint32_t scl) {
  if (sounds(sda) || sounds(scl)) return 0;
#ifndef CHIP_NAME
  const uint32_t high = sda >= 32u || scl >= 32u;
  // Do not disturb the optional 32 kHz RTC crystal.
  const uint32_t rtc = high ? RTC_XTAL32K_PAD : 0u;
  if (high && (rtc & RTC_XTAL32K_ACTIVE)) return 0;
#endif
  oled_sda = sda; oled_scl = scl;
  gpio_pins();
  for (uint32_t i = 0; i < 40u; ++i) half_bit();
  for (uint32_t i = 0; i < 9u; ++i) { line(scl, 0); half_bit(); line(scl, 1); half_bit(); }   // free a stuck bus
  if (GPIO_LEVEL(scl) && gpio_send(ADDRESS | STOP)) return 1;
#ifdef CHIP_NAME
  *pin_mux(sda) = *pin_mux(scl) = 1u << 12 | 2u << 10;  // not here: leave the pins alone
#else
  *pin_mux(sda) = *pin_mux(scl) = 2u << 12 | 2u << 10;  // not here: leave the pins alone
  if (high) RTC_XTAL32K_PAD = rtc;
#endif
  return 0;
}

#ifdef CHIP_NAME
uint32_t oled_port_start(void) {
  static const uint8_t pins[][2] = {OLED_PINS};
  const uint32_t sda = board_pin[PIN_SDA], scl = board_pin[PIN_SCL];
  if (sda != PIN_USUAL) return sda != PIN_NONE && scl != PIN_NONE && probe(sda, scl) ? OLED_GPIO : OLED_NONE;
  for (uint32_t i = 0; i < sizeof pins / 2u; ++i) if (probe(pins[i][0], pins[i][1])) return OLED_GPIO;
  return OLED_NONE;
}
#else
// ---- SPI2 in dual-line mode, one whole line per DMA transfer ----------------------------------
// The same two-line stream as on the ESP8266, but sent in one piece, so what the pins do between
// transfers cannot matter: the I2C bus is idle then.
static struct { uint32_t flags; void *data; void *next; } descriptor;
static uint32_t stream[(QUEUE * UNIT + 16u * UNIT) / 4u];

static void spi_wait(void) { while (SPI2_CMD & SPI_BUSY) {} }
static uint32_t spi_open(void) {
  PERIP_CLK_EN |= 1u << 6 | 1u << 22;                   // SPI2 and the SPI DMA
  PERIP_RST_EN |= 1u << 6 | 1u << 22;
  PERIP_RST_EN &= ~(1u << 6 | 1u << 22);
  const uint32_t n = (80000u + 12u * OLED_KHZ - 1u) / (12u * OLED_KHZ);   // 80 MHz / 4 / n = 3 clocks per I2C bit
  SPI2_SLAVE = 0;
  SPI2_CTRL = 0;                                        // most significant bit first
  SPI2_CTRL2 = 0;
  SPI2_CLOCK = 3u << 18 | (n - 1u) << 12 | (n / 2u - 1u) << 6 | (n - 1u);
  SPI2_USER = 1u << 27 | 1u << 12;                      // data out only, on two lines
  SPI2_USER1 = SPI2_USER2 = 0;
  SPI2_PIN = 7u;                                        // no chip selects

  // Which of the two bits of a pair goes to which line? Send pairs of (low bit 1, high bit 0) from
  // the plain FIFO and look at the pins. If neither order fits, the caller stays with GPIO.
  for (uint32_t i = 0; i < 16u; ++i) SPI2_FIFO[i] = 0x55555555u;
  uint32_t low_signal = SIGNAL_SPI2_D, high_signal = SIGNAL_SPI2_Q, good = 0;
  for (uint32_t attempt = 0; attempt < 2u && !good; ++attempt) {
    pin_connect(oled_sda, low_signal | SIGNAL_KEEP_ENABLE, PULL_UP);
    pin_connect(oled_scl, high_signal | SIGNAL_KEEP_ENABLE, PULL_UP);
    GPIO_DRIVE(oled_sda); GPIO_DRIVE(oled_scl);
    SPI2_MOSI_LENGTH = 512u - 1u;
    SPI2_CMD = SPI_BUSY;
    for (uint32_t i = 0; i < 60u; ++i) half_bit();      // well inside the transfer
    good = (SPI2_CMD & SPI_BUSY) && GPIO_LEVEL(oled_sda) && !GPIO_LEVEL(oled_scl);
    spi_wait();
    if (!good) { const uint32_t t = low_signal; low_signal = high_signal; high_signal = t; }
  }
  if (!good) { gpio_pins(); return 0; }
  print(low_signal == SIGNAL_SPI2_D ? "SPI test: MOSI has the low bit\r\n" : "SPI test: MISO has the low bit\r\n");
  SPI_DMA_CHANNELS = (SPI_DMA_CHANNELS & ~(3u << 2)) | 1u << 2;   // DMA channel 1 for SPI2
  return 1;
}
static uint32_t spi_poll(void) {
  if ((SPI2_CMD & SPI_BUSY) || !queued()) return 0;
  uint32_t bytes = 0;                                   // the queue always ends with a STOP here
  while (queued() && bytes + 2u * UNIT <= 4092u && bytes + 2u * UNIT <= sizeof(stream))
    bytes += oled_encode((uint8_t *)stream + bytes, queue[tail++ & (QUEUE - 1u)]);
  descriptor.flags = 0xC0000000u | bytes << 12 | ((bytes + 3u) & ~3u);
  descriptor.data = stream;
  descriptor.next = 0;
  SPI2_DMA_CONF = 0x3Cu; SPI2_DMA_CONF = 0;             // reset links and FIFOs
  SPI2_MOSI_LENGTH = bytes * 8u - 1u;
  SPI2_DMA_OUT_LINK = 1u << 29 | ((uint32_t)&descriptor & 0xFFFFFu);
  SPI2_CMD = SPI_BUSY;
  return 1;
}

uint32_t oled_port_start(void) {
  const uint32_t sda = board_pin[PIN_SDA], scl = board_pin[PIN_SCL];
  if (sda != PIN_USUAL) { if (sda == PIN_NONE || scl == PIN_NONE || !probe(sda, scl)) return OLED_NONE; }
  else if (!probe(21, 22) && !probe(23, 19) && !probe(5, 4) && !probe(32, 33)) return OLED_NONE;  // DevKit, SPI header, Lolin32, left-side stereo
  return spi_open() ? OLED_SPI : OLED_GPIO;
}
#endif
uint32_t oled_poll(void) {
#ifndef CHIP_NAME
  if (oled_kind == OLED_SPI) return spi_poll();
#endif
  if (oled_kind != OLED_GPIO || !queued()) return 0;
  (void)gpio_send(queue[tail++ & (QUEUE - 1u)]);
  return 1;
}
