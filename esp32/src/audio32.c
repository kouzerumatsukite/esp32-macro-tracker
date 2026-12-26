// ESP32 sound output: I2S0 fed by its DMA from a ring of buffers, without interrupts. Interface: audio.h.
// With STEREO=1 the right side has I2S1 with its own DMA. Both blocks divide the same 160 MHz, so
// they never drift apart.
#include "audio.h"
#include "board.h"
#if !defined(CHIP_NAME) || CHIP_S2                     // the ESP32-S2 has the same I2S block, once; audio_chips.c is for the others

#if CHIP_S2
#define I2S(offset)     REG32(I2S0_BASE + (offset) + 0u * block)
#define CLOCK_SOURCE    (2u << 21)                     // the 160 MHz of the PLL
#else
#define I2S(offset)     REG32((block ? 0x3FF6D000 : 0x3FF4F000) + (offset))   // block: 0 = I2S0, 1 = I2S1
#define CLOCK_SOURCE    0u
#define PERIP_CLK_EN    REG32(0x3FF000C0)
#define PERIP_RST_EN    REG32(0x3FF000C4)
#define SIGNAL_I2S0_BCK  23u
#define SIGNAL_I2S0_WS   25u
#define SIGNAL_I2S0_DATA 163u
#define SIGNAL_I2S1_DATA 189u
#endif
#define I2S_CONF        I2S(0x08)
#define I2S_INT_ENA     I2S(0x14)
#define I2S_INT_CLR     I2S(0x18)
#define I2S_FIFO_CONF   I2S(0x20)
#define I2S_CONF_CHAN   I2S(0x2C)
#define I2S_OUT_LINK    I2S(0x30)
#define I2S_OUT_EOF_DES I2S(0x38)
#define I2S_LC_CONF     I2S(0x60)
#define I2S_CONF1       I2S(0xA0)
#define I2S_PD_CONF     I2S(0xA4)
#define I2S_CONF2       I2S(0xA8)
#define I2S_CLKM_CONF   I2S(0xAC)
#define I2S_SAMPLE_RATE I2S(0xB0)
#define I2S_PDM_CONF    I2S(0xB4)
#define RTC_PAD_DAC(i)   REG32(0x3FF48484 + 4u * (i))
#define SENS_DAC_CTRL1   REG32(0x3FF48898)
#define SENS_DAC_CTRL2   REG32(0x3FF4889C)
#define SENS_MEAS_CTRL2  REG32(0x3FF488A0)

#define BUFFERS 8u
#define BLOCKS (SIDES == 2u && !OUTPUT_DAC && !OUTPUT_IDAC ? 2u : 1u)      // I2S blocks in use
#define WORDS (AUDIO_BLOCK * WORDS_PER_SAMPLE)
#if OUTPUT_IDAC
#define SILENCE 0x80008000u
#elif OUTPUT_DAC
#define SILENCE 0u
#else
#define SILENCE 0xCCCCCCCCu
#endif
typedef struct { uint32_t flags; uint32_t *data; void *next; } Descriptor;
#define PARTS (WORDS * 4u > 4092u ? 2u : 1u)            // a descriptor holds at most 4092 bytes
#define PART_BYTES (WORDS * 4u / PARTS)
#define DMA_OWNS (0x80000000u | PART_BYTES << 12 | PART_BYTES)        // owner, two lengths
#define END_OF_BUFFER (1u << 30)
static Descriptor chain[BLOCKS][BUFFERS * 2u];
static uint32_t buffer[BUFFERS][BLOCKS * WORDS];
static uint32_t written, played, last_finished, moved_at;
uint32_t audio_underruns;

static void dma_start(uint32_t block, uint32_t first) {
  I2S_OUT_LINK = 0;
  I2S_LC_CONF = 0xEu; I2S_LC_CONF = 0;                 // reset the link and the bus side
  I2S_INT_ENA = 0; I2S_INT_CLR = 0xFFFFFFFFu;
  I2S_LC_CONF = 1u << 8;                               // a buffer counts as finished when it has left the FIFO
  I2S_OUT_LINK = 1u << 29 | ((uint32_t)&chain[block][first * PARTS] & 0xFFFFFu);
}

static void block_start(uint32_t block) {
  const uint32_t bit = block ? 1u << 21 : 1u << 4;
#if CHIP_S2
  REG32(PERIP_CLK_EN0) |= bit; REG32(PERIP_RST_EN0) |= bit; REG32(PERIP_RST_EN0) &= ~bit;
#else
  PERIP_CLK_EN |= bit;                                 // power on, out of reset
  PERIP_RST_EN |= bit;
  PERIP_RST_EN &= ~bit;
#endif
  I2S_PD_CONF = (I2S_PD_CONF & ~1u) | 1u << 1;         // FIFO powered
  I2S_CONF2 = OUTPUT_IDAC ? 1u << 5 : 0;               // LCD mode feeds the internal DAC
#if !CHIP_S2
  I2S_PDM_CONF = 0;                                    // the chip's own PDM converter stays off
#endif
  I2S_CONF1 = 1u << 3;                                 // no companding; keep going when the FIFO is empty

  // 160 MHz / DIV1 = master clock, / DIV2 = bit clock. ESP-IDF writes another value first, because
  // the divider may otherwise settle on a wrong rate.
  I2S_CLKM_CONF = CLOCK_SOURCE | 1u << 20 | 47u << 14 | 3u << 8 | 7u;
  I2S_CLKM_CONF = CLOCK_SOURCE | 1u << 20 | 1u << 14 | I2S_DIV1;
#if OUTPUT_DAC || OUTPUT_IDAC
  const uint32_t bits = 16, fifo_mode = 0;             // one word: left and right, 16 bits each
#else
  const uint32_t bits = 32, fifo_mode = 2;             // whole words in memory order, top bit first
#endif
  I2S_SAMPLE_RATE = bits << 18 | bits << 12 | I2S_DIV2 << 6 | I2S_DIV2;
  I2S_CONF_CHAN = 0;                                   // both channels
  I2S_FIFO_CONF = 1u << 20 | 1u << 19 | fifo_mode << 16 | fifo_mode << 13 | 1u << 12 | 32u << 6 | 32u;   // DMA on
#if OUTPUT_IDAC
  const uint32_t conf = 1u << 8;                       // as in ESP-IDF's dac_dma.c: right first, no shift
#else
  const uint32_t conf = 1u << 10 | (OUTPUT_DAC ? 1u << 16 : 0);   // Philips format, master
#endif
  I2S_CONF = conf | 0xFu;                              // reset transmitter, receiver and FIFOs
  I2S_CONF = conf;
  dma_start(block, 0);
}
static inline __attribute__((always_inline)) void block_go(uint32_t block) { I2S_CONF |= 1u << 4; }

void audio_start(void) {
  for (uint32_t i = 0; i < BUFFERS; ++i) {
    for (uint32_t w = 0; w < BLOCKS * WORDS; ++w) buffer[i][w] = SILENCE;
    for (uint32_t block = 0; block < BLOCKS; ++block) for (uint32_t part = 0; part < PARTS; ++part) {
      const uint32_t n = i * PARTS + part;
      chain[block][n].flags = DMA_OWNS | (part + 1u == PARTS ? END_OF_BUFFER : 0u);
      chain[block][n].data = buffer[i] + block * WORDS + part * (PART_BYTES / 4u);
      chain[block][n].next = &chain[block][(n + 1u) % (BUFFERS * PARTS)];
    }
  }
#if OUTPUT_IDAC
  // Start with a 20 ms rise from 0 V to the middle instead of a jump, which would thump.
  for (uint32_t w = 0; w < 2u * WORDS; ++w) buffer[w / WORDS][w % WORDS] = (w * 128u / (2u * WORDS)) * 0x01000100u;
#endif
  written = 2; played = 0; last_finished = BUFFERS - 1u;

  for (uint32_t block = 0; block < BLOCKS; ++block) block_start(block);
  moved_at = cycles();
#if SIDES == 2 && !OUTPUT_DAC && !OUTPUT_IDAC
  block_go(1);                                         // first, so that it is done with a buffer when I2S0 says so
#endif
  block_go(0);

#if OUTPUT_IDAC
  // The DACs sit in the RTC part of the chip. Hand it the two pads, digital side and pulls off.
  SENS_MEAS_CTRL2 &= ~0xFu;                            // the ADC leaves the DAC alone
  SENS_DAC_CTRL2 &= ~(3u << 24);                       // no built-in cosine wave
  SENS_DAC_CTRL1 = (SENS_DAC_CTRL1 & ~(1u << 16)) | 1u << 25 | 1u << 22;    // samples come from I2S0
  for (uint32_t i = 0; i < 2u; ++i) {
    GPIO_RELEASE(25u + i);
    RTC_PAD_DAC(i) = (RTC_PAD_DAC(i) & ~(3u << 27 | 3u << 15 | 1u << 11)) | 1u << 18 | 1u << 17 | 1u << 10;
  }
#else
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
#endif
}

uint32_t *audio_next_buffer(void) {
  enum { block = 0 };
  const uint32_t eof = I2S_OUT_EOF_DES & 0xFFFFFu, first = (uint32_t)chain[0] & 0xFFFFFu;
  if (eof >= first && eof < first + sizeof(chain[0])) {
    const uint32_t finished = (eof - first) / sizeof(Descriptor) / PARTS;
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
