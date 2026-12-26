// Sound output of the ESP32-C3, S3, C6 and H2: I2S fed by the general DMA from a ring of buffers, without
// interrupts. Interface: audio.h. The four have the same transmitter; the H2 keeps a few fields elsewhere.
// The S2 is like the classic ESP32: audio32.c.
#include "audio.h"
#include "board.h"
#if !CHIP_S2

#if CHIP_S3
#define I2S(offset)     REG32((block ? I2S1_BASE : I2S0_BASE) + (offset))
#else
#define I2S(offset)     REG32(I2S0_BASE + (offset) + 0u * block)
#endif
#define I2S_INT_ENA     I2S(0x14)
#define I2S_INT_CLR     I2S(0x18)
#define I2S_TX_CONF     I2S(0x24)
#define I2S_TX_CONF1    I2S(0x2C)
#define I2S_TX_CLKM     I2S(0x34)
#define I2S_TX_DIV      I2S(0x3C)
#define I2S_TX_PDM      I2S(0x40)
#define I2S_TX_TDM      I2S(0x54)
#define I2S_TX_TIMING   I2S(0x5C)
#define TX_RESET  3u                                   // transmitter and FIFO
#define TX_START  (1u << 2)
#define TX_UPDATE (1u << 8)                            // hand the settings over to the bit clock's side; clears itself
#define DMA(offset)     REG32(DMA_OUT(block) + (offset))

#define BUFFERS 8u
#define BLOCKS (SIDES == 2u && !OUTPUT_DAC ? 2u : 1u)  // I2S blocks in use
#define WORDS (AUDIO_BLOCK * WORDS_PER_SAMPLE)
#define BYTES (WORDS * 4u)
#define SILENCE (OUTPUT_DAC ? 0u : 0xCCCCCCCCu)
_Static_assert(BYTES <= 4092u, "a descriptor holds at most 4092 bytes");
typedef struct { uint32_t flags; uint32_t *data; void *next; } Descriptor;
#define DMA_OWNS (1u << 31 | 1u << 30 | BYTES << 12 | BYTES)       // owner, last of its buffer, two lengths
static Descriptor chain[BLOCKS][BUFFERS];
static uint32_t buffer[BUFFERS][BLOCKS * WORDS];
static uint32_t written, played, last_finished, moved_at;
uint32_t audio_underruns;

static void dma_start(uint32_t block, uint32_t first) {
  DMA(DMA_LINK) = 1u << 20;                            // stop
  DMA(0x00) = 1u; DMA(0x00) = 0;                       // reset the channel
  DMA(0x00) = 1u << 3;                                 // a buffer counts as finished when it has left the FIFO
  DMA(0x04) = 0;
  DMA(DMA_PRIORITY) = 5u;
  DMA(DMA_PERIPHERAL) = 3u + block;                    // I2S0 or I2S1
  DMA(DMA_LINK) = (uint32_t)&chain[block][first] & 0xFFFFFu;
  DMA(DMA_LINK) |= 1u << 21;                           // go
}

static void clocks_on(void) {
#if CHIP_C6 || CHIP_H2
  REG32(PCR_DMA_CONF) = 3u; REG32(PCR_DMA_CONF) = 1u;  // on, out of reset
  REG32(PCR_I2S_CONF) = 3u; REG32(PCR_I2S_CONF) = 1u;
#else
  const uint32_t i2s = 1u << 4 | (BLOCKS == 2u ? 1u << 21 : 0);
  REG32(PERIP_CLK_EN0) |= i2s;
  REG32(PERIP_RST_EN0) |= i2s;
  REG32(PERIP_RST_EN0) &= ~i2s;
  REG32(PERIP_CLK_EN1) |= 1u << 6;
  REG32(PERIP_RST_EN1) |= 1u << 6;
  REG32(PERIP_RST_EN1) &= ~(1u << 6);
#endif
  REG32(DMA_MISC) = DMA_CLOCK_ON;
}

static void block_start(uint32_t block) {
  // Master clock. ESP-IDF writes another divider first, because it may otherwise settle on a wrong rate.
#if CHIP_C6 || CHIP_H2
  I2S_TX_CLKM |= 1u << 29;                             // the registers' own clock
  REG32(PCR_I2S_TX_CLKM) = 1u << 22 | I2S_CLOCK_SELECT << 20 | I2S_DIV1_FIRST << 12;
  REG32(PCR_I2S_TX_DIV) = I2S_FRACTION_FIRST;
  REG32(PCR_I2S_TX_CLKM) = 1u << 22 | I2S_CLOCK_SELECT << 20 | I2S_DIV1 << 12;
  REG32(PCR_I2S_TX_DIV) = 0;
#else
  const uint32_t clock = 1u << 29 | I2S_CLOCK_SELECT << 27 | 1u << 26;
  I2S_TX_CLKM = clock | I2S_DIV1_FIRST;
  I2S_TX_DIV = I2S_FRACTION_FIRST;
  I2S_TX_CLKM = clock | I2S_DIV1;
  I2S_TX_DIV = 0;
#endif
  I2S_INT_ENA = 0; I2S_INT_CLR = 0xFFFFFFFFu;
  I2S_TX_PDM = 0;                                      // the chip's own PDM converter stays off
  I2S_TX_TIMING = 0;
  I2S_TX_TDM = 1u << 16 | 3u;                          // two channels, both on
  // Whole words in memory order, top bit first; for a DAC 16 bits left, 16 right, one bit late (Philips).
  const uint32_t top = (OUTPUT_DAC ? 16u : 32u) - 1u, late = OUTPUT_DAC;
  uint32_t conf = 1u << 19 | 1u << 15 | 1u << 12;      // two slots, left aligned, no companding; keep going when the FIFO is empty
#if CHIP_H2
  I2S_TX_CONF1 = top << 27 | top << 19 | top << 14 | top;
  conf |= (I2S_DIV2 - 1u) << 21 | late << 13;
#else
  I2S_TX_CONF1 = late << 29 | top << 24 | top << 18 | top << 13 | (I2S_DIV2 - 1u) << 7 | top;
#endif
  I2S_TX_CONF = conf;
  I2S_TX_CONF = conf | TX_RESET;
  I2S_TX_CONF = conf;
  dma_start(block, 0);
  I2S_TX_CONF = conf | TX_UPDATE;
  while (I2S_TX_CONF & TX_UPDATE) {}
}

void audio_start(void) {
  for (uint32_t i = 0; i < BUFFERS; ++i) {
    for (uint32_t w = 0; w < BLOCKS * WORDS; ++w) buffer[i][w] = SILENCE;
    for (uint32_t block = 0; block < BLOCKS; ++block)
      chain[block][i] = (Descriptor){DMA_OWNS, buffer[i] + block * WORDS, &chain[block][(i + 1u) % BUFFERS]};
  }
  written = 2; played = 0; last_finished = BUFFERS - 1u;
  clocks_on();
  for (uint32_t block = 0; block < BLOCKS; ++block) block_start(block);
  moved_at = cycles();
  for (uint32_t block = BLOCKS; block--;) I2S_TX_CONF |= TX_START;   // I2S1 first, so that it is done with a buffer when I2S0 says so

#if OUTPUT_DAC
  sound_pin(PIN_SOUND, SIGNAL_I2S0_DATA, 0);
  sound_pin(PIN_SOUND_2, SIGNAL_I2S0_BCK, 0);
  sound_pin(PIN_SOUND_3, SIGNAL_I2S0_WS, 0);
#else
  sound_pin(PIN_SOUND, SIGNAL_I2S0_DATA, DRIVE_STRONG);
  sound_pin(PIN_SOUND_2, SIGNAL_I2S0_DATA | SIGNAL_INVERTED, DRIVE_STRONG);
#if SIDES == 2
  sound_pin(PIN_RIGHT, SIGNAL_I2S1_DATA, DRIVE_STRONG);
  sound_pin(PIN_RIGHT_2, SIGNAL_I2S1_DATA | SIGNAL_INVERTED, DRIVE_STRONG);
#endif
#endif
}

uint32_t *audio_next_buffer(void) {
  enum { block = 0 };
  const uint32_t eof = DMA(DMA_EOF_DESCRIPTOR) & 0xFFFFFu, first = (uint32_t)chain[0] & 0xFFFFFu;
  if (eof >= first && eof < first + sizeof(chain[0])) {
    const uint32_t finished = (eof - first) / sizeof(Descriptor);
    while (last_finished != finished) {
      last_finished = (last_finished + 1u) % BUFFERS;
      ++played;
      moved_at = cycles();
    }
  }
  if ((int32_t)(written - played) <= 0) {              // the DMA reached a buffer we had not refilled
    ++audio_underruns;
    written = played + 2u;
  }
  if (cycles() - moved_at > 40u * 1000u * CPU_MHZ) {   // no buffer finished for 40 ms: the DMA has stopped
    for (uint32_t b = BLOCKS; b--;) dma_start(b, played % BUFFERS);
    moved_at = cycles();
  }
  return written - played < BUFFERS ? buffer[written % BUFFERS] : 0;
}
void audio_commit(void) { ++written; }
uint32_t audio_written(void) { return written; }
uint32_t audio_played(void) { return played; }
#endif
