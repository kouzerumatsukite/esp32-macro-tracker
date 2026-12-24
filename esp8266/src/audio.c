// Sound output: I2S transmitter fed by the SLC DMA from a ring of buffers. No interrupts: the main
// loop asks which buffer the DMA finished last and refills behind it.
#include "audio.h"
#include "board.h"

extern void rom_i2c_writeReg_Mask(uint32_t block, uint32_t host_id, uint32_t reg_add, uint32_t msb, uint32_t lsb, uint32_t data);

#define SLC_CONF0      REG(0xB00)
#define SLC_INT_CLR    REG(0xB10)
#define SLC_INT_ENA    REG(0xB0C)
#define SLC_RX_LINK    REG(0xB24)
#define SLC_TX_LINK    REG(0xB28)
#define SLC_RX_EOF_DES REG(0xB48)
#define SLC_RX_DSCR    REG(0xB5C)
#define I2S_CONF       REG(0xE08)
#define I2S_INT_ENA    REG(0xE14)
#define I2S_INT_CLR    REG(0xE18)
#define I2S_FIFO_CONF  REG(0xE20)
#define I2S_CHAN_CONF  REG(0xE2C)

#define BUFFERS 8u
#define WORDS (AUDIO_BLOCK * WORDS_PER_SAMPLE)         // at most 1023: the DMA counts bytes in 12 bits
#define SILENCE (OUTPUT_DAC ? 0u : 0xCCCCCCCCu)
#define DMA_OWNS (0xC0000000u | (WORDS * 4u) << 12 | (WORDS * 4u))    // owner, end-of-frame, two lengths
typedef struct { uint32_t flags; uint32_t *data; void *next; } Descriptor;
static Descriptor chain[BUFFERS];
static uint32_t buffer[BUFFERS][WORDS];
static uint32_t written, played, last_finished;        // counted in buffers since the start
static uint32_t moved_at;                              // CPU cycle of the last finished buffer
uint32_t audio_underruns;

static void dma_start(uint32_t first) {
  SLC_CONF0 |= 3u; SLC_CONF0 &= ~3u;                   // reset both DMA links
  SLC_INT_ENA = 0; SLC_INT_CLR = 0xFFFFFFFFu;
  SLC_CONF0 = (SLC_CONF0 & ~(3u << 12)) | 1u << 12;
  SLC_RX_DSCR = (SLC_RX_DSCR | 3u << 16) & ~(7u << 18);
  // Address and start bit in one write.
  SLC_TX_LINK = 1u << 29 | ((uint32_t)&chain[1] & 0xFFFFFu);       // unused, but must be valid
  SLC_RX_LINK = 1u << 29 | ((uint32_t)&chain[first] & 0xFFFFFu);   // memory -> I2S
}

void audio_start(void) {
  for (uint32_t i = 0; i < BUFFERS; ++i) {
    for (uint32_t w = 0; w < WORDS; ++w) buffer[i][w] = SILENCE;
    chain[i].flags = DMA_OWNS;
    chain[i].data = buffer[i];
    chain[i].next = &chain[(i + 1u) % BUFFERS];
  }
  written = 2; played = 0; last_finished = BUFFERS - 1u;

  REG(0x814) = (REG(0x814) & ~0x130u) | 0x10u;         // GPIO3 (RX) = I2S data
#if OUTPUT_DAC
  REG(0x838) = (REG(0x838) & ~0x130u) | 0x10u;         // GPIO2 = I2S word select
  REG(0x810) = (REG(0x810) & ~0x130u) | 0x10u;         // GPIO15 = I2S bit clock
#endif
  rom_i2c_writeReg_Mask(0x67, 4, 4, 7, 7, 1);          // audio clock from the PLL: 160 MHz

  I2S_INT_ENA = 0; I2S_INT_CLR = 0x3Fu;
  I2S_CONF &= ~15u; I2S_CONF |= 15u; I2S_CONF &= ~15u; // reset both directions and FIFOs
  I2S_FIFO_CONF = (I2S_FIFO_CONF & ~(7u << 13 | 7u << 16)) | 1u << 12;          // 16-bit stereo, DMA on
  I2S_CHAN_CONF &= ~(7u | 3u << 3);
  I2S_CONF = (I2S_CONF & ~(3u << 4 | 15u << 12 | 63u << 22 | 63u << 16 | 1u << 8))
    | 1u << 6 | 1u << 7 | 1u << 10 | 1u << 11 | I2S_DIV1 << 22 | I2S_DIV2 << 16;
  dma_start(0);
  moved_at = cycles();
  I2S_CONF |= 1u << 8;                                 // go
}

// The buffer to fill next, or 0 while everything behind the DMA is still queued.
uint32_t *audio_next_buffer(void) {
  const uint32_t eof = SLC_RX_EOF_DES & 0xFFFFFu, first = (uint32_t)chain & 0xFFFFFu;
  if (eof >= first && eof < first + sizeof(chain)) {
    const uint32_t finished = (eof - first) / sizeof(Descriptor);
    while (last_finished != finished) {
      last_finished = (last_finished + 1u) % BUFFERS;
      chain[last_finished].flags = DMA_OWNS;           // the DMA hands back what it has played
      ++played;
      moved_at = cycles();
    }
  }
  if ((int32_t)(written - played) <= 0) {              // the DMA reached a buffer we had not refilled
    ++audio_underruns;
    written = played + 2u;
  }
  if (cycles() - moved_at > 4u * AUDIO_BLOCK * 3328u) {   // no buffer finished for 40 ms: the DMA has stopped
    dma_start(played % BUFFERS);
    moved_at = cycles();
  }
  // played = the buffer the DMA is reading now; the other seven may be queued
  return written - played < BUFFERS ? buffer[written % BUFFERS] : 0;
}
void audio_commit(void) { ++written; }
uint32_t audio_written(void) { return written; }
uint32_t audio_played(void) { return played; }

#if OUTPUT_DAC
void audio_encode(uint32_t *out, const int32_t *mix) {
  for (uint32_t i = 0; i < AUDIO_BLOCK; ++i) {
    int32_t s = mix[i] >> 11;                          // FULL_SCALE -> 32768
    if (s > 32767) s = 32767;
    if (s < -32768) s = -32768;
    out[i] = (uint32_t)(s & 0xFFFF) * 0x10001u;        // the same sample left and right
  }
}
#else
// Second-order delta-sigma: every sample becomes 64 bits whose average is the sample. The rounding
// error of the last two bits is fed back, which pushes the noise far above what we can hear.
#define ONE_BIT { \
    const int32_t want = x + 2 * e1 - e2; \
    e2 = e1; bits <<= 1; \
    if (want >= 0) { bits |= 1u; e1 = want - FULL_SCALE; } else e1 = want + FULL_SCALE; }
#define EIGHT_BITS ONE_BIT ONE_BIT ONE_BIT ONE_BIT ONE_BIT ONE_BIT ONE_BIT ONE_BIT
#define LIMIT (FULL_SCALE / 4 * 3)
#define ROUND_END (FULL_SCALE / 100 * 87)
__attribute__((section(".iram.text"), optimize("O2"))) void audio_encode(uint32_t *out, const int32_t *mix) {
  static int32_t keep1, keep2;
  int32_t e1 = keep1, e2 = keep2;
  for (const int32_t *end = mix + AUDIO_BLOCK; mix < end; ++mix) {
    int32_t x = *mix;
#if VOLUME > 100
    // Louder than the songs' own level: round the peaks off (x - x^3 / 2.27) instead of cutting them.
    // The curve levels out at 0.58 of full scale. With more, dense songs make the loop below lose
    // track now and then, which clicks; at 0.58 none of the examples does so from start to end.
    if (x > ROUND_END) x = ROUND_END;
    if (x < -ROUND_END) x = -ROUND_END;
    const int32_t t = x >> 12, square = (t * t) >> 14;
    x -= ((t * square) >> 12) * 451;
#endif
    if (x > LIMIT) x = LIMIT;                          // louder than this the loop stops tracking
    if (x < -LIMIT) x = -LIMIT;
    for (uint32_t w = 0; w < 2u; ++w) {
      uint32_t bits = 0;
      EIGHT_BITS EIGHT_BITS EIGHT_BITS EIGHT_BITS
      *out++ = bits;
    }
    if (e1 > 4 * FULL_SCALE || e1 < -4 * FULL_SCALE) e1 = e2 = 0;
  }
  keep1 = e1; keep2 = e2;
}
#endif
