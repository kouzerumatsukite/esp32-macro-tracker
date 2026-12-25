// Stereo from four pins, each pair a pin and its opposite, so a buzzer between them gets twice the
// swing. The SPI transmitter has no DMA: a timer interrupt refills it 24,038 times per second. In the
// pause between two transfers both pins of a pair are level and the buzzer sees 0 V, which the
// encoder has planned for. Every transfer begins at an exact CPU cycle. Interface: audio.h.
#include "audio.h"
#include "quad.h"

extern void ets_isr_attach(int number, void *handler, void *argument);
extern void ets_isr_unmask(uint32_t mask);

#define BUFFERS 4u
#define WORDS (AUDIO_BLOCK * 2u)                       // one side
#define TRANSFERS (AUDIO_BLOCK / 2u)
#define CYCLES (QUAD_PERIOD * CPU_MHZ / 80u)           // from one start to the next
#define LEAD 1300u                                     // the interrupt comes this much earlier: it may have to wait for 4 us of flash reading

static uint32_t buffer[BUFFERS][2u * WORDS];
static volatile uint32_t written, played;              // counted in buffers since the start
static uint32_t position, playing, start_at;
static uint32_t spread[256];                           // 8 bits to 8 nibbles: 1 becomes 01, 0 becomes 10
static uint32_t next[16];
volatile uint32_t audio_late;                          // transfers that began after their time
uint32_t audio_underruns, audio_quad_wp;

static inline __attribute__((always_inline)) void compare(uint32_t at) { __asm__ volatile("wsr.ccompare0 %0\n esync" :: "a"(at)); }

static IRAM __attribute__((optimize("O2"))) void refill(void *unused) {
  (void)unused;
  // First the words, while the last transfer is still running.
  uint32_t *to = next;
  if (!position) {
    const uint32_t before = playing;
    playing = written != played;
    audio_underruns += before && !playing;             // silence that goes on is one gap
  }
  if (playing) {
    const uint32_t *left = buffer[played % BUFFERS] + position * 4u, *right = left + WORDS;
    for (uint32_t w = 0; w < 4u; ++w) {
      const uint32_t l = *left++, r = *right++;
      *to++ = spread[l >> 24] | spread[r >> 24] << 2;
      *to++ = spread[l >> 16 & 255u] | spread[r >> 16 & 255u] << 2;
      *to++ = spread[l >> 8 & 255u] | spread[r >> 8 & 255u] << 2;
      *to++ = spread[l & 255u] | spread[r & 255u] << 2;
    }
  } else {
    for (uint32_t w = 0; w < 16u; ++w) next[w] = 0xCCCCCCCCu;
  }
  next[15] = (next[15] & ~15u) | QUAD_REST;            // level for the pause
  if (++position == TRANSFERS) { position = 0; if (playing) ++played; }

  // Words that have been sent can be replaced while the rest still goes out (measured). By now that is
  // all but the last two, so the transmitter can start again soon after it finishes.
  volatile uint32_t *fifo = SPI_FIFO;
  for (uint32_t w = 0; w < 14u; ++w) fifo[w] = next[w];
  while (SPI_CMD & SPI_BUSY) {}
  fifo[14] = next[14]; fifo[15] = next[15];
  if ((int32_t)(cycles() - start_at) > 16) ++audio_late;
  while ((int32_t)(cycles() - start_at) < 0) {}
  SPI_CMD = SPI_BUSY;

  start_at += CYCLES;
  if ((int32_t)(start_at - LEAD - cycles()) < 200) start_at = cycles() + LEAD + 200u;   // far too late: begin anew
  compare(start_at - LEAD);
}

void audio_start(void) {
  for (uint32_t b = 0; b < 256u; ++b)
    for (uint32_t bit = 0; bit < 8u; ++bit) spread[b] |= (b >> bit & 1u ? 1u : 2u) << bit * 4u;
  written = played = 0;

  const uint32_t hold = flash_hold_off();
  audio_one_pair = !hold;
  print(hold ? "Stereo: left D7 and D6, right S3 and S2\r\n"
             : "S2 is still the flash's HOLD pin, so S2 and S3 stay off: both sides together on D7 and D6\r\n");
  quad_setup(1, QUAD_DIV);
  for (uint32_t w = 0; w < 16u; ++w) SPI_FIFO[w] = 0xCCCCCCCCu;
  SPI_CMD = SPI_BUSY;                                  // both pairs level before they reach the pins
  while (SPI_CMD & SPI_BUSY) {}
  PIN_D7(FUNCTION_2); PIN_D6(FUNCTION_2);
  if (hold) { PIN_S3(FUNCTION_4); PIN_S2(FUNCTION_4); }

  // Which WP setting makes S3 rest at the same level as S2?
  uint32_t wp = 1;
  if (hold) {
    uint32_t level_pair[2];
    for (wp = 0; wp < 2u; ++wp) {
      quad_wp(wp);
      uint32_t count = 0;
      for (uint32_t i = 0; i < 15u; ++i) { const uint32_t seen = quad_peek(1, 0, 1); count += (seen >> 2 & 1u) == (seen >> 3 & 1u); }
      level_pair[wp] = count;
    }
    wp = level_pair[1] >= level_pair[0];
    print("S3 rests like S2 in "); print_number(level_pair[0], 1); print(" of 15 tries with WP low, "); print_number(level_pair[1], 1); print(" with WP high\r\n");
  }
  quad_wp(wp);
  audio_quad_wp = wp;

  // The main loop fills three buffers before the first one is due.
  start_at = cycles() + 30u * 1000u * CPU_MHZ;
  compare(start_at - LEAD);
  ets_isr_attach(6, (void *)refill, 0);
  ets_isr_unmask(1u << 6);
  uint32_t level;
  __asm__ volatile("rsil %0, 0" : "=a"(level));
}

void audio_quad_set(uint32_t div, uint32_t wp) {
  uint32_t level;
  __asm__ volatile("rsil %0, 15" : "=a"(level));
  while (SPI_CMD & SPI_BUSY) {}
  quad_setup(1, div);
  quad_wp(wp);
  audio_encode_pause(div);
  start_at = cycles() + 2u * CYCLES;
  compare(start_at - LEAD);
  __asm__ volatile("wsr.ps %0\n rsync" :: "a"(level));
}

uint32_t *audio_next_buffer(void) { return written - played < BUFFERS ? buffer[written % BUFFERS] : 0; }
void audio_commit(void) { __asm__ volatile("" ::: "memory"); ++written; }
uint32_t audio_written(void) { return written; }
uint32_t audio_played(void) { return played; }
