// Macro Tracker songs on a bare chip: plays every song in turn, forever. Shared by the ESP8266 and
// the ESP32 (esp32/src); pins, clocks and the sound and display hardware are in their own files.
#include "audio.h"
#include "board.h"
#include "files.h"
#ifdef ESP32
#include "link.h"
#endif
#include "oled.h"
#include "player.h"

#define BLOCKS_PER_SECOND 100u              // close enough for the interface

static Player player;
static int32_t mix[SIDES][AUDIO_BLOCK];
static const Song *song;                    // the one that plays, or comes after the title
static uint32_t song_index, song_files;     // songs on LittleFS take the place of the built-in ones
static uint32_t songs_here(void) { return song_files ? song_files : song_count; }

static void print_time(uint32_t seconds) {
  print_number(seconds / 60u, 1); print(":"); print_number(seconds % 60u, 2);
}
static void start_song(void) {
  player_start(&player, song, AUDIO_RATE_NUM, AUDIO_RATE_DEN, audio_volume);
  print("\r\n"); print_number(song_index + 1u, 2); print("/"); print_number(songs_here(), 2);
  print("  "); print(song->name); print("  ("); print_time(song->seconds); print(", ");
  print_number(song->voices, 1); print(" voices, "); print_number(song->hz_milli / 1000u, 1); print(" Hz)\r\n");
}

// ---- Falling notes ---------------------------------------------------------------------------
// Sound is rendered about 70 ms before it is heard. Each line waits here until its block plays.
// The rain speed is the number of 10 ms blocks per line: fewer blocks, taller notes, faster rain.
#ifndef RAIN
#define RAIN 2                              // 50 lines per second: a note takes 1.3 s to fall
#endif
#if RAIN != 1 && RAIN != 2 && RAIN != 3 && RAIN != 4 && RAIN != 6 && RAIN != 8
#error "RAIN must be 1, 2, 3, 4, 6 or 8 audio blocks per line"
#endif
static uint32_t rain_blocks = RAIN;
static void rain_speed(int32_t change, uint32_t wrap) {
  static const uint32_t steps[] FLASH = {1, 2, 3, 4, 6, 8};
  uint32_t i = 0;
  while (i < 5u && steps[i] < rain_blocks) ++i;
  if (change > 0 && i < 5u) ++i;
  else if (change > 0 && wrap) i = 0;
  else if (change < 0 && i > 0u) --i;
  rain_blocks = steps[i];
  print("  rain "); print_number(BLOCKS_PER_SECOND / rain_blocks, 1); print(" lines per second\r\n");
}
static void rain_range(void) {
  rain_wide = !rain_wide;
  for (uint32_t w = 0; w < 4u; ++w) player.rain[w] = 0; // do not mix old and new pitch axes
  player.rain_tick = player.tick;
  print(rain_wide ? "  pitch -128 to 382\r\n" : "  pitch 0 to 255\r\n");
}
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
// A pixel is on or off, so a fade leaves out more and more of them. Down each column the 16
// thresholds come in bit-reversed order, so a long note turns into evenly spaced dots.
static void fade_row(PixelRow *row, uint32_t level) {  // level 0 to 16
  static uint32_t y;
  ++y;
  for (uint32_t x = 0; x < 128u; ++x) {
    const uint32_t n = y + x * 7u;
    const uint32_t threshold = (n & 1u) << 3 | (n & 2u) << 1 | (n & 4u) >> 1 | (n & 8u) >> 3;
    if (threshold >= level) row->bits[x >> 5] &= ~(0x80000000u >> (x & 31u));
  }
}
static uint32_t draw_lines(void) {                     // 1 = there was something to do
  if (line_in != line_out && oled_ready() && (int32_t)(audio_played() - lines[line_out % WAITING].block) >= 0) {
    oled_push_row(&lines[line_out++ % WAITING].row);
    oled_poll();
    return 1;
  }
  return oled_poll();
}

// The song title falls to the middle between two songs, rests, and falls on with the first notes.
#define TITLE_ROWS 48u                      // up to five lines of text, 10 rows apart
#define TITLE_SPACE 10u                     // empty lines between the last notes and the title
#define TITLE_REST 45u                      // blocks
#define TITLE_BLOCKS 2u                     // per line, whatever the rain speed is
static PixelRow title[TITLE_ROWS];
static uint32_t title_height;
#ifdef ESP32
static uint32_t key_is_link(char key) { return key == LINK_KEY; }
#else
static uint32_t key_is_link(char key) { (void)key; return 0; }
#endif
static uint32_t link_songs(void);
// An empty custom player, or a partition which became unreadable, must stay silent. It returns when the serial line may have changed that.
static void empty_library(void) {
  print("No playable songs. Install a valid LittleFS library and reset.\r\n");
  const PixelRow row={{0,0,0,0}};
  for (;;) {
    uart_pump(); oled_poll();
    if(key_is_link(board_key())&&link_songs())return;
    uint32_t *out=audio_next_buffer();
    if(out){
      for(uint32_t side=0;side<SIDES;side++)for(uint32_t i=0;i<AUDIO_BLOCK;i++)mix[side][i]=0;
      audio_encode(out,mix);audio_commit();
      if(oled_kind&&oled_ready())oled_push_row(&row);
    }
  }
}
static uint32_t title_blocks(void) {        // silence before the song, in blocks; without a song there is only empty_library()
  if (!song) return 0;
  if (!oled_kind) return 40u;
  title_height = oled_draw_title(title, TITLE_ROWS, song->name);
  return (TITLE_SPACE + (64u + title_height) / 2u) * TITLE_BLOCKS + TITLE_REST;
}
static uint32_t gap_blocks(void) {          // loads the song
  song = song_files ? files_song(song_index) : 0;
  if (!song && song_count) song = &songs[song_index % song_count];
  return title_blocks();
}
// All sound buffers silent. The DMA goes round them without us, so after this we may take our time: checking a big song
// takes longer than the buffers last, and without this the end of the last song would be heard again.
static void quiet(void) {
  for (uint32_t i = 0; i < SIDES * AUDIO_BLOCK; ++i) mix[i / AUDIO_BLOCK][i % AUDIO_BLOCK] = 0;
  for (uint32_t blocks = 0; blocks < 9u; ) {
    uint32_t *out = audio_next_buffer();
    if (out) { audio_encode(out, mix); audio_commit(); ++blocks; }
  }
}
#ifdef ESP32
// Somebody at the other end of the serial line looks at the songs or changes them. 1 = another song may be next.
static uint32_t link_songs(void) {
  static char path[128];
  quiet();
  const uint32_t result = link_session(path);
  if (result == LINK_NO_CHANGE) return 0;
  if (result == LINK_PLAY_MEMORY) { song = files_memory_song(); return 2; }   // then the same song as before again
  song_files = files_start((uint32_t *)mix, sizeof mix);
  song_index = path[0] && song_files ? files_find(path) : song_index % (songs_here() ? songs_here() : 1u);
  song = 0;
  return 1;
}
#else
static uint32_t link_songs(void) { return 0; }
#endif
static uint32_t next_song(void) {           // the same, but waits until there is a song
  uint32_t gap = gap_blocks();
  while (!song) { empty_library(); gap = song ? title_blocks() : gap_blocks(); }
  return gap;
}

#if QUAD_TEST
// The real sound output with different settings, for a logic analyzer: songs[0] each time.
static void sound_check(void) {
  static const uint8_t settings[][2] = {{25, 1}, {24, 1}, {23, 1}, {25, 0}};
  for (uint32_t s = 0; s < 4u; ++s) {
    while (audio_played() != audio_written()) uart_pump();
    audio_quad_set(settings[s][0], settings[s][1]);
    print("Sound at 80/"); print_number(settings[s][0], 1); print(settings[s][1] ? ", WP high: " : ", WP low: ");
    player_start(&player, &songs[0], AUDIO_RATE_NUM, AUDIO_RATE_DEN, audio_volume);
    for (uint32_t b = 0; !player.ended; ++b) {
      uint32_t *out;
      while (!(out = audio_next_buffer())) uart_pump();
      player_render(&player, mix, AUDIO_BLOCK);
      audio_encode(out, mix);
      audio_commit();
      if (b == 3u) audio_late = audio_underruns = 0;   // after the start
    }
    print_number(audio_late, 1); print(" late, "); print_number(audio_underruns, 1); print(" gaps\r\n");
  }
  while (audio_played() != audio_written()) uart_pump();
  audio_quad_set(QUAD_DIV, audio_quad_wp);
  for (const uint32_t from = cycles(); cycles() - from < 200u * CPU_MHZ; ) uart_pump();   // the end of the test is no gap
  audio_late = audio_underruns = 0;
  print("==== end of the test, now the songs ====\r\n");
  if (song_count > 1u) song_index = 1;
}
#endif

void main_loop(void) {
#ifdef ESP32
  pins_start();
#endif
  board_start();
#if QUAD_TEST
  quad_test();
#endif
#ifdef ESP32
  pins_print();
#else
  print("\r\n\r\n" BOARD_TEXT);
#endif
  oled_start();
  if (oled_kind) {
    print("OLED: SDA GPIO"); print_number(oled_sda, 1); print(", SCL GPIO"); print_number(oled_scl, 1);
    print(oled_kind == OLED_SPI ? ", sent by the SPI hardware\r\n" : ", bit-banged\r\n");
#ifdef BUTTON_LOST
    if (BUTTON_LOST) print("The OLED is on the button's pin, so only the keys work\r\n");
#endif
  } else print("No OLED found\r\n");
  song_files = files_start((uint32_t *)mix, sizeof mix);   // still silent: the mix is free memory
  uint32_t gap = gap_blocks(), gap_length = gap, line_blocks = 0;   // loads the first song, before there is sound to interrupt
  audio_encode_start();
  audio_start();
#if QUAD_TEST
  sound_check();
#endif

  uint32_t blocks = 0, busy = 0, busiest = 0, drawing = 0, underruns = 0;
  uint32_t fade = 0, fade_length = 0;                  // in blocks; fade_length 0 = playing
  if (!song) gap = gap_length = next_song();           // waits for one; needs the sound output, so not earlier
  uint32_t link = 0;                                   // 1 = wanted, 2 = fading for it, 3 = now
  uint32_t load = 0;                                   // 1 = the next song comes from a file, now
  int32_t step = 1;                                    // where to go after the fade
  uint32_t held = 0, armed = 0, taps = 0, tap_time = 0, silent = 0, led = 0, triggers = 0;
  uint32_t report_at = cycles(), report_played = audio_played();
  for (;;) {
    uart_pump();
    uint32_t *out = audio_next_buffer();
    if (!out) {
      const uint32_t from = cycles();
      if (draw_lines()) drawing += cycles() - from;    // waiting is not work
      continue;
    }

    const uint32_t from = cycles();
    uint32_t gap_at = gap_length - gap;          // blocks since the gap began
    if (gap) {
      for (uint32_t i = 0; i < SIDES * AUDIO_BLOCK; ++i) mix[i / AUDIO_BLOCK][i % AUDIO_BLOCK] = 0;
      if (!--gap) start_song();
    } else player_render(&player, mix, AUDIO_BLOCK);
    if (fade_length && !gap) {
      const int32_t level = (int32_t)((fade_length - fade) * 256u / fade_length);
      const int32_t next = (int32_t)((fade_length - fade - 1u) * 256u / fade_length);
      for (uint32_t side = 0; side < SIDES; ++side) for (uint32_t i = 0; i < AUDIO_BLOCK; ++i)
        mix[side][i] = (mix[side][i] >> 8) * (level + (next - level) * (int32_t)i / (int32_t)AUDIO_BLOCK);
      if (++fade == fade_length) {
        fade_length = 0;
        silent = 1;
        if (link == 2u) link = 3u;
        else if (song_files) load = 1;
        else {
          if (songs_here()) song_index = (song_index + songs_here() + (uint32_t)step) % songs_here();
          gap = gap_at = gap_length = gap_blocks();
          if (!song) {
            gap = gap_length = next_song();
            continue;                                  // `out` was long ago
          }
        }
      }
    }
    audio_encode(out, mix);
    if (++line_blocks >= (gap_at < gap_length ? TITLE_BLOCKS : rain_blocks)) {
      line_blocks = 0;
      PixelRow row = {{0, 0, 0, 0}};
      const uint32_t n = gap_at / TITLE_BLOCKS;     // the title goes in bottom line first
      if (gap_at >= gap_length) {
        if (!silent) player_rain(&player, row.bits);
        silent = 0;
        if (fade_length) fade_row(&row, (fade_length - fade) * 16u / fade_length);
        queue_line(&row);
      } else if (gap_at < gap_length - TITLE_REST) {
        if (n >= TITLE_SPACE && n < TITLE_SPACE + title_height) row = title[TITLE_SPACE + title_height - 1u - n];
        queue_line(&row);
      }
    }
    audio_commit();
    const uint32_t took = cycles() - from;
    busy += took / 1000u;
    if (took > busiest) busiest = took;
    ++blocks;

    if (player.ended && !fade_length && !gap) { step = 1; fade = 0; fade_length = 150; }

    // Button: hold = back, tap = next, two taps = rain speed, three = pitch range. The taps count
    // 0.3 s after the last one. It must be seen released once: GPIO0 is also the boot pin.
    int32_t go = 0;
    if (!board_button()) {
      if (armed && held >= 3u && held < 70u) { ++taps; tap_time = 30u; }
      else if (taps && !--tap_time) {
        if (taps == 1u) go = 1;
        else if (taps == 2u) rain_speed(1, 1);
        else rain_range();
        taps = 0;
      }
      held = 0; armed = 1;
    } else if (armed && held < 1000u && ++held == 70u) { go = -1; taps = 0; }
    // The same from a serial terminal, where RX is free: n, b, f, s and w for the rain, + and - for the volume.
    const char key = board_key();
    if (key == 'n') go = 1;
    if (key == 'b') go = -1;
    if (key == 'f') rain_speed(-1, 0);
    if (key == 's') rain_speed(1, 0);
    if (key == 'w') rain_range();
    if (go && !fade_length && !gap) { step = go; fade = 0; fade_length = 6; }
    if (key == '+' || key == '-') {
      static const uint32_t levels[] FLASH = {25, 40, 60, 100, 160, 250};
      uint32_t i = 0;
      while (i < 5u && levels[i] < audio_volume) ++i;
      if (key == '+' && i < 5u) ++i;
      if (key == '-' && i > 0u) --i;
      audio_volume = levels[i];
      if (!gap) player_volume(&player, audio_volume);
      print("  volume "); print_number(audio_volume, 1); print("%\r\n");
    }

    if (key_is_link(key) && !link) link = 1;
    if (load) {
      load = 0; fade_length = 0;                       // a button in this very moment comes too late
      quiet();
      song_index = (song_index + songs_here() + (uint32_t)step) % songs_here();
      gap = gap_length = next_song();
      underruns = audio_underruns; busy = busiest = drawing = 0;
      report_at = cycles(); report_played = audio_played();
      continue;
    }
    if (link == 1u && !gap && !fade_length) { link = 2; fade = 0; fade_length = 6; }
    if (link == 3u || (link == 1u && gap)) {
      link = 0;
      if (link_songs()) gap = gap_length = song ? title_blocks() : next_song();
      underruns = audio_underruns; busy = busiest = drawing = 0;
      report_at = cycles(); report_played = audio_played();
      continue;
    }
    if (player.triggers != triggers) { triggers = player.triggers; led = 4; board_led(1); }
    else if (led && !--led) board_led(0);

    if (blocks % (5u * BLOCKS_PER_SECOND) == 0) {
      const uint32_t block_cycles = AUDIO_BLOCK * CPU_MHZ * AUDIO_RATE_DEN / (AUDIO_RATE_NUM / 125000u) * 8u;   // 20.8 us per sample
      const uint32_t percent = block_cycles / 100u * 5u * BLOCKS_PER_SECOND;
      if (!gap) {
        print("  "); print_time(player.tick / (player.song->hz_milli / 1000u));
        print("  CPU "); print_number(busy / (percent / 1000u), 1);
        print("%, worst "); print_number(busiest / (block_cycles / 100u), 1);
        if (oled_kind) {
          const uint32_t tenths = drawing / (percent / 10u);
          print("%, OLED "); print_number(tenths / 10u, 1); print("."); print_number(tenths % 10u, 1);
        }
        print("%, gaps "); print_number(audio_underruns - underruns, 1);
#if QUAD
        print(", late "); print_number(audio_late, 1);
        audio_late = 0;
#endif
        // The sound clock against the CPU clock: should say 48.0 or 48.1 kHz.
        const uint32_t now = cycles(), blocks_played = audio_played() - report_played;
        const uint32_t hz100 = blocks_played * AUDIO_BLOCK * 10u / ((now - report_at) / (CPU_MHZ * 1000u));
        print(", clock "); print_number(hz100 / 10u, 1); print("."); print_number(hz100 % 10u, 1); print(" kHz\r\n");
      }
      underruns = audio_underruns; busy = busiest = drawing = 0;
      report_at = cycles(); report_played = audio_played();
    }
  }
}
