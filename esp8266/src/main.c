// ESP32 Macro Tracker songs on a bare ESP8266: plays every song in turn, forever.
//   GPIO3 (RX)   audio out
//   D7/D6        optional SSD1306 OLED (SDA/SCL), falling notes; D2/D1 work too
//   GPIO0        button: short press = next song, long press = previous song
//   GPIO2        blue LED, blinks with the notes (off when an external DAC uses the pin)
//   GPIO1 (TX)   song names and CPU load, 115200 baud
#include "audio.h"
#include "board.h"
#include "oled.h"
#include "player.h"

#define GPIO_OUT_SET   REG(0x304)
#define GPIO_OUT_CLEAR REG(0x308)
#define GPIO_DIR_SET   REG(0x310)
#define GPIO_IN        REG(0x318)
#define BLOCKS_PER_SECOND 100u              // close enough for the interface

static Player player;
static int32_t mix[AUDIO_BLOCK];
static uint32_t song_index;

static void print_time(uint32_t seconds) {
  print_number(seconds / 60u, 1); print(":"); print_number(seconds % 60u, 2);
}
static void start_song(void) {
  const Song *song = &songs[song_index];
  player_start(&player, song, AUDIO_RATE_NUM, AUDIO_RATE_DEN, VOLUME);
  print("\r\n"); print_number(song_index + 1u, 2); print("/"); print_number(song_count, 2);
  print("  "); print(song->name); print("  ("); print_time(song->seconds); print(", ");
  print_number(song->voices, 1); print(" voices, "); print_number(song->hz_milli / 1000u, 1); print(" Hz)\r\n");
}

// ---- Falling notes ---------------------------------------------------------------------------
// Sound is rendered about 70 ms before it is heard. Each line waits here until its block plays.
#define BLOCKS_PER_LINE 2u                  // 50 lines per second: a note takes 1.3 s to fall
#define WAITING 16u
static struct { PixelRow row; uint32_t block; } lines[WAITING];
static uint32_t line_in, line_out;

static void queue_line(const PixelRow *row) {
  if (!oled_kind) return;
  if (line_in - line_out == WAITING) ++line_out;       // the panel is behind: skip a line, stay in time
  lines[line_in % WAITING].row = *row;
  lines[line_in % WAITING].block = audio_written();
  ++line_in;
}
static void draw_lines(void) {
  if (line_in != line_out && oled_ready() && (int32_t)(audio_played() - lines[line_out % WAITING].block) >= 0)
    oled_push_row(&lines[line_out++ % WAITING].row);
  oled_poll();
}

// The song title falls to the middle between two songs, rests, and falls on with the first notes.
#define TITLE_ROWS 47u
#define TITLE_REST 45u                      // blocks
static PixelRow title[TITLE_ROWS];
static uint32_t title_height;
static uint32_t gap_blocks(void) {          // silence before the song, in blocks
  if (!oled_kind) return 40u;
  title_height = oled_draw_title(title, TITLE_ROWS, songs[song_index].name);
  return (64u + title_height) / 2u * BLOCKS_PER_LINE + TITLE_REST;
}

void main_loop(void) {
  REG(0x834) = (REG(0x834) & ~0x130u) | 1u << 7;       // GPIO0: input with pull-up
#if !OUTPUT_DAC
  REG(0x838) &= ~0x130u;                               // GPIO2: LED, lit when low
  GPIO_DIR_SET = 1u << 2;
  GPIO_OUT_SET = 1u << 2;
#endif
  print("\r\n\r\nMacro Tracker on ESP8266, no SDK. Audio on GPIO3 (RX). GPIO0: tap = next, hold = back.\r\n");
  oled_start();
  print(oled_kind == OLED_SPI ? "OLED on D7/D6, sent by the SPI hardware\r\n"
    : oled_kind == OLED_GPIO ? "OLED on D2/D1, bit-banged\r\n" : "No OLED found\r\n");
  audio_start();

  uint32_t blocks = 0, busy = 0, busiest = 0, drawing = 0, underruns = 0;
  uint32_t fade = 0, fade_length = 0;                  // in blocks; fade_length 0 = playing
  uint32_t gap = gap_blocks(), gap_length = gap, line_blocks = 0;
  int32_t step = 1;                                    // where to go after the fade
  uint32_t held = 0, armed = 0;
#if !OUTPUT_DAC
  uint32_t led = 0, triggers = 0;
#endif
  for (;;) {
    uart_pump();
    uint32_t *out = audio_next_buffer();
    if (!out) {
      const uint32_t from = cycles();
      draw_lines();
      const uint32_t took = cycles() - from;
      if (took > 100u) drawing += took;                // do not count the idle polls
      continue;
    }

    const uint32_t from = cycles();
    const uint32_t gap_at = gap_length - gap;          // blocks since the gap began
    if (gap) {
      for (uint32_t i = 0; i < AUDIO_BLOCK; ++i) mix[i] = 0;
      if (!--gap) start_song();
    } else player_render(&player, mix, AUDIO_BLOCK);
    if (fade_length && !gap) {
      const int32_t level = (int32_t)((fade_length - fade) * 256u / fade_length);
      const int32_t next = (int32_t)((fade_length - fade - 1u) * 256u / fade_length);
      for (uint32_t i = 0; i < AUDIO_BLOCK; ++i)
        mix[i] = (mix[i] >> 8) * (level + (next - level) * (int32_t)i / (int32_t)AUDIO_BLOCK);
      if (++fade == fade_length) {
        song_index = (song_index + song_count + (uint32_t)step) % song_count;
        fade_length = 0;
        gap = gap_length = gap_blocks();
      }
    }
    audio_encode(out, mix);
    if (++line_blocks >= BLOCKS_PER_LINE) {
      line_blocks = 0;
      PixelRow row = {{0, 0, 0, 0}};
      const uint32_t n = gap_at / BLOCKS_PER_LINE;     // the title goes in bottom line first
      if (gap_at >= gap_length) {
        for (uint32_t w = 0; w < 4u; ++w) { row.bits[w] = player.rain[w]; player.rain[w] = 0; }
        queue_line(&row);
      } else if (gap_at < gap_length - TITLE_REST) {
        if (n < title_height) row = title[title_height - 1u - n];
        queue_line(&row);
      }
    }
    audio_commit();
    const uint32_t took = cycles() - from;
    busy += took / 1000u;
    if (took > busiest) busiest = took;
    ++blocks;

    if (player.ended && !fade_length && !gap) { step = 1; fade = 0; fade_length = 150; }

    // Button. It must be seen released once: GPIO0 is also the boot pin.
    if (GPIO_IN & 1u) {
      if (armed && held >= 3u && held < 70u && !fade_length && !gap) { step = 1; fade = 0; fade_length = 6; }
      held = 0; armed = 1;
    } else if (armed && held < 1000u && ++held == 70u && !fade_length && !gap) { step = -1; fade = 0; fade_length = 6; }

#if !OUTPUT_DAC
    if (player.triggers != triggers) { triggers = player.triggers; led = 4; GPIO_OUT_CLEAR = 1u << 2; }
    else if (led && !--led) GPIO_OUT_SET = 1u << 2;
#endif

    if (blocks % (5u * BLOCKS_PER_SECOND) == 0) {
      const uint32_t block_cycles = AUDIO_BLOCK * 3328u;       // 160 MHz / 48076.9 Hz
      const uint32_t percent = block_cycles / 100u * 5u * BLOCKS_PER_SECOND;
      if (!gap) {
        print("  "); print_time(player.tick / (player.song->hz_milli / 1000u));
        print("  CPU "); print_number(busy / (percent / 1000u), 1);
        print("%, worst "); print_number(busiest / (block_cycles / 100u), 1);
        if (oled_kind) {
          const uint32_t tenths = drawing / (percent / 10u);
          print("%, OLED "); print_number(tenths / 10u, 1); print("."); print_number(tenths % 10u, 1);
        }
        print("%, gaps "); print_number(audio_underruns - underruns, 1); print("\r\n");
      }
      underruns = audio_underruns; busy = busiest = drawing = 0;
    }
  }
}
