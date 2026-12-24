// ESP32 sound output: I2S0 fed by its DMA from a ring of buffers, without interrupts. Interface: audio.h.
#include "audio.h"
#include "board.h"

#define I2S(offset)     REG32(0x3FF4F000 + (offset))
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
#define PERIP_CLK_EN    REG32(0x3FF000C0)
#define PERIP_RST_EN    REG32(0x3FF000C4)
#define RTC_PAD_DAC(i)   REG32(0x3FF48484 + 4u * (i))
#define SENS_DAC_CTRL1   REG32(0x3FF48898)
#define SENS_DAC_CTRL2   REG32(0x3FF4889C)
#define SENS_MEAS_CTRL2  REG32(0x3FF488A0)
#define SIGNAL_I2S0_BCK  23u
#define SIGNAL_I2S0_WS   25u
#define SIGNAL_I2S0_DATA 163u

#define BUFFERS 8u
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
static Descriptor chain[BUFFERS * 2u];
static uint32_t buffer[BUFFERS][WORDS];
static uint32_t written, played, last_finished, moved_at;
uint32_t audio_underruns;

static void dma_start(uint32_t first) {
  I2S_OUT_LINK = 0;
  I2S_LC_CONF = 0xEu; I2S_LC_CONF = 0;                 // reset the link and the bus side
  I2S_INT_ENA = 0; I2S_INT_CLR = 0xFFFFFFFFu;
  I2S_LC_CONF = 1u << 8;                               // a buffer counts as finished when it has left the FIFO
  I2S_OUT_LINK = 1u << 29 | ((uint32_t)&chain[first * PARTS] & 0xFFFFFu);
}

void audio_start(void) {
  for (uint32_t i = 0; i < BUFFERS; ++i) {
    for (uint32_t w = 0; w < WORDS; ++w) buffer[i][w] = SILENCE;
    for (uint32_t part = 0; part < PARTS; ++part) {
      const uint32_t n = i * PARTS + part;
      chain[n].flags = DMA_OWNS | (part + 1u == PARTS ? END_OF_BUFFER : 0u);
      chain[n].data = buffer[i] + part * (PART_BYTES / 4u);
      chain[n].next = &chain[(n + 1u) % (BUFFERS * PARTS)];
    }
  }
#if OUTPUT_IDAC
  // Start with a 20 ms rise from 0 V to the middle instead of a jump, which would thump.
  for (uint32_t w = 0; w < 2u * WORDS; ++w) buffer[w / WORDS][w % WORDS] = (w * 128u / (2u * WORDS)) * 0x01000100u;
#endif
  written = 2; played = 0; last_finished = BUFFERS - 1u;

  PERIP_CLK_EN |= 1u << 4;                             // I2S0 on, out of reset
  PERIP_RST_EN |= 1u << 4;
  PERIP_RST_EN &= ~(1u << 4);
  I2S_PD_CONF = (I2S_PD_CONF & ~1u) | 1u << 1;         // FIFO powered
  I2S_CONF2 = OUTPUT_IDAC ? 1u << 5 : 0;               // LCD mode feeds the internal DAC
  I2S_PDM_CONF = 0;                                    // the chip's own PDM converter stays off
  I2S_CONF1 = 1u << 3;                                 // no companding; keep going when the FIFO is empty

  // 160 MHz / DIV1 = master clock, / DIV2 = bit clock. ESP-IDF writes another value first, because
  // the divider may otherwise settle on a wrong rate.
  I2S_CLKM_CONF = 1u << 20 | 47u << 14 | 3u << 8 | 7u;
  I2S_CLKM_CONF = 1u << 20 | 1u << 14 | I2S_DIV1;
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

  dma_start(0);
  moved_at = cycles();
  I2S_CONF = conf | 1u << 4;                           // go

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
  GPIO_DRIVE(AUDIO_PIN);
  GPIO_DRIVE(AUDIO_PIN_2);
#if OUTPUT_DAC
  GPIO_DRIVE(AUDIO_PIN_3);
  pin_connect(AUDIO_PIN, SIGNAL_I2S0_DATA | SIGNAL_KEEP_ENABLE, 0);
  pin_connect(AUDIO_PIN_2, SIGNAL_I2S0_BCK | SIGNAL_KEEP_ENABLE, 0);
  pin_connect(AUDIO_PIN_3, SIGNAL_I2S0_WS | SIGNAL_KEEP_ENABLE, 0);
#else
  pin_connect(AUDIO_PIN, SIGNAL_I2S0_DATA | SIGNAL_KEEP_ENABLE, DRIVE_STRONG);
  pin_connect(AUDIO_PIN_2, SIGNAL_I2S0_DATA | SIGNAL_KEEP_ENABLE | SIGNAL_INVERTED, DRIVE_STRONG);
#endif
#endif
}

uint32_t *audio_next_buffer(void) {
  const uint32_t eof = I2S_OUT_EOF_DES & 0xFFFFFu, first = (uint32_t)chain & 0xFFFFFu;
  if (eof >= first && eof < first + sizeof(chain)) {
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
    dma_start(played % BUFFERS);
    moved_at = cycles();
  }
  return written - played < BUFFERS ? buffer[written % BUFFERS] : 0;
}
void audio_commit(void) { ++written; }
uint32_t audio_written(void) { return written; }
uint32_t audio_played(void) { return played; }
