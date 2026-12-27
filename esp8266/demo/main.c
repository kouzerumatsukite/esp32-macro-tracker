// Music, pictures and greys on a bare ESP8266. The sound is always 70 ms ahead, so drawing only has to look
// after it now and then: demo_poll() is called from all over the scenes.
#include "audio.h"
#include "board.h"
#include "grey.h"
#include "oled.h"
#include "story.h"
#include "sync.h"

#define NOTES 16u                                       // more than the sound is ahead
static Player player;
static int32_t mix[SIDES][AUDIO_BLOCK];
static Sync notes[NOTES], now;                          // now = the block rendered last
static uint8_t px[W * H] __attribute__((aligned(4)));
static uint32_t rows[16][4], silence = 100, worst_sound, busy_sound;

#define NOTHING 0xFFFFFF00u                             // a row after every song: a dark picture
static void start(void) { player_start(&player, &songs[0], AUDIO_RATE_NUM, AUDIO_RATE_DEN, audio_volume); sync_start(&now); }
static void sound(void) {                               // a quarter of a block at a time: sixteen voices take a while
  static uint32_t quarter;
  uint32_t *out = audio_next_buffer();
  if (!out) return;
  const uint32_t from = cycles();
  if (silence) {
    for (uint32_t i = 0; i < AUDIO_BLOCK / 4u; ++i) mix[0][quarter * (AUDIO_BLOCK / 4u) + i] = 0;
  } else player_render(&player, (int32_t (*)[AUDIO_BLOCK])(void *)&mix[0][quarter * (AUDIO_BLOCK / 4u)], AUDIO_BLOCK / 4u);
  if (++quarter == 4u) {
    quarter = 0;
    if (silence) { if (!--silence) start(); else now.row256 = NOTHING; }
    else {
      sync_note(&now, &player);
      if (player.ended && now.ms > DEMO_MS) silence = 200;   // and again
    }
    audio_encode(out, mix);
    notes[audio_written() % NOTES] = now;
    audio_commit();
  }
  const uint32_t took = cycles() - from;
  busy_sound += took >> 10;
  if (took > worst_sound) worst_sound = took;
}
void demo_poll(void) {                                  // the panel first; sound has seven blocks of time
  grey_poll();
  if (grey_pause() > SOUND_US || audio_written() - audio_played() < 4u) sound();
}

static void button(void) {                              // tap: 4, 8 or 16 shades. Hold: the time of a plane, for panels with another clock
  static uint32_t armed, since, down;
  const uint32_t pressed = board_button(), at = cycles();
  if (!pressed && down && armed && at - since > 30000u * CPU_MHZ) {
    if (at - since < 600000u * CPU_MHZ) grey_set(grey_bits >= 4u ? 2u : grey_bits + 1u);
    else grey_plane_us = grey_plane_us >= 12900u ? 7984u : grey_plane_us + 500u;
    print("  "); print_number(1u << grey_bits, 1); print(" shades, "); print_number(grey_plane_us, 1); print(" us per plane\r\n");
  }
  if (!pressed) armed = 1;                              // GPIO0 is also the boot pin
  if (pressed != down) { down = pressed; since = at; }
}

void main_loop(void) {
  board_start();
  print("\r\n\r\n" DEMO_NAME ", a demo for ESP8266 and SSD1306, no SDK. Sound on GPIO3 (RX).\r\nGPIO0: tap = 4, 8, 16 shades, hold = time per plane.\r\n");
  const uint32_t panel = grey_start();
  print(panel == OLED_SPI ? "OLED: SDA GPIO13 (D7), SCL GPIO12 (D6), real greys\r\n"
      : panel == OLED_GPIO ? "OLED: SDA GPIO4 (D2), SCL GPIO5 (D1): too slow for greys, so only dots. Move it to D7 (SDA) and D6 (SCL)!\r\n"
      : "No OLED found\r\n");
  sync_start(&now);
  now.row256 = NOTHING;
  for (uint32_t i = 0; i < NOTES; ++i) notes[i] = now;
  audio_encode_start();
  audio_start();
  uint32_t shown = 0, sent = 0, gaps = 0, late = 0, report = cycles(), slowest = 0, longest = 0;
  for (;;) {
    demo_poll(); uart_pump(); button();
    Planes *next = grey_next();
    if (next) {
      const uint32_t from = cycles();
      Sync s = notes[(audio_played() + 2u) % NOTES];    // it will be seen a moment from now
      board_led(DEMO_LED(s));
      demo_picture(px, &s);
      demo_scroller(rows, &s);
      demo_poll();
      quant_picture(next, px);
      quant_scroller(next, rows);
      grey_commit();
      const uint32_t took = cycles() - from;
      if (took > longest) { longest = took; slowest = s.ms / 1000u; }
    }
    if (cycles() - report > 2750u * 1000u * CPU_MHZ) {  // half a part of the song
      const uint32_t ms = (cycles() - report) / (1000u * CPU_MHZ);
      print("  "); print_number(now.ms / 1000u, 2); print(" s  pictures "); print_number((grey_shown - shown) * 1000u / ms, 1);
      print("/s, planes "); print_number((grey_sent - sent) * 1000u / ms, 1);
      print("/s ("); print_number(grey_late - late, 1); print(" late), slowest picture "); print_number(longest / CPU_MHZ, 1); print(" us (at "); print_number(slowest, 1);
      print(" s), sound "); print_number(busy_sound / (ms * CPU_MHZ / 100u), 1); print("%, at most "); print_number(worst_sound / CPU_MHZ, 1);
      print(" us, gaps "); print_number(audio_underruns - gaps, 1); print("\r\n");
      shown = grey_shown; sent = grey_sent; late = grey_late; gaps = audio_underruns; longest = busy_sound = worst_sound = 0; report = cycles();
    }
  }
}
