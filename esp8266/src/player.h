// Portable player core for ESP32 Macro Tracker songs: song clock + PWM voices.
// The same file runs on the ESP8266 and in the PC tests.
#pragma once
#include <stdint.h>

#if defined(ESP32)
#define FLASH
#define HOT   __attribute__((section(".iram.text")))
#elif defined(__XTENSA__)
#define FLASH __attribute__((section(".irom.text.data"), aligned(4)))
#define HOT   __attribute__((section(".iram.text")))
#else
#define FLASH
#define HOT
#endif

#define MAX_VOICES 16
#define PITCH_MIN (-128)
#define PITCH_MAX 382
#define FULL_SCALE (1 << 26)   // one bit of the output stream is +/- this

// Song data, written by tools/songs-to-c.mjs. All fields are 32 bits: flash allows nothing smaller.
typedef struct { uint32_t inc, recip_shift; } PitchStep;           // recip (Q15 of 1/inc) | shift << 16
typedef struct { const uint32_t *data; uint32_t span, divisor; const uint32_t *noise; } PackedMacro;   // span: loopstart | loopend << 16
typedef struct { const uint32_t *data; uint32_t rows; } PackedPattern;
typedef struct {
  const char *name;
  const PackedMacro *macros;
  const PackedPattern *patterns;
  const uint32_t *order;
  uint32_t order_count, voices, hz_milli, frames_per_row, tempo, seconds;
  uint32_t unit;              // amplitude of volume 1, levelled so all songs are equally loud
  const uint32_t *groove;      // four (duration - 1) bytes per aligned word; null for constant timing
  uint32_t groove_count;      // 0 for constant timing
} Song;
extern const PitchStep pitch_steps[];
extern const uint32_t noise_steps[];
extern const Song songs[];
extern const uint32_t song_count;
extern const uint32_t title_font[][2];

typedef struct {
  // tracker state
  const uint32_t *macro;      // current macro data, 0 = never triggered
  const uint32_t *noise_data; // optional packed four noise bytes per flash word
  uint16_t loopstart, loopend, step;
  uint8_t hold, divisor, base, inline_volume;
  // what the engine emits this tick
  int16_t pitch;
  uint8_t duty, volume, noise_freq;
  uint8_t struck;             // a macro was triggered since the last tick
  // oscillator
  int16_t osc_pitch;
  uint8_t osc_shift;
  uint16_t osc_recip;
  uint32_t phase, inc;
  uint32_t noise_phase, noise_inc;
  uint16_t lfsr;
  uint8_t osc_noise;
} Voice;

typedef struct {
  const Song *song;
  uint32_t voices, frames_per_row, tempo, order_count;
  // row clock
  uint32_t frame_in_row, row_frames, tempo_debt;
  uint32_t order_index, rows_left, empty_rows;
  const uint32_t *stream;
  uint8_t ended;              // the last order entry has finished; macros keep running
  uint32_t row, tick, triggers;
  // audio clock: samples per tick, with the exact remainder carried along
  uint32_t tick_samples, tick_rem, hz_milli, rem_acc, samples_left;
  int32_t unit;               // amplitude of volume 1
  uint32_t rain[4];           // 128 pixels: where notes sounded since the last player_rain()
  uint32_t rain_tick;
  Voice v[MAX_VOICES];
} Player;

// Audio samples per second = rate_num / rate_den.
void player_start(Player *p, const Song *song, uint32_t rate_num, uint32_t rate_den, uint32_t volume_percent);
void player_volume(Player *p, uint32_t percent);              // may change while playing
extern uint32_t rain_wide;                                    // 0: pitch 0 to 255 fills the line, 1: -128 to 382
void player_rain(Player *p, uint32_t *row);                   // the next line of falling notes, 4 words
void player_tick(Player *p);                                  // one engine tick
void player_render(Player *p, int32_t *mix, uint32_t count);  // the next count samples of audio
