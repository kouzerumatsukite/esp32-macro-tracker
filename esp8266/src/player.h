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
#define AUDIO_BLOCK 480u         // samples per buffer, 10 ms
// Two sides where there are two outputs: the internal DAC, I2S modules, and STEREO=1 on the ESP32.
#ifndef STEREO
#define STEREO 0
#endif
#if STEREO || OUTPUT_DAC || OUTPUT_IDAC
#define SIDES 2u
#else
#define SIDES 1u
#endif
#define FULL_SCALE (1 << 26)   // one bit of the output stream is +/- this

// Song data, written by dist/song-data.mjs. All fields are 32 bits: flash allows nothing smaller.
typedef struct { uint32_t inc, recip_shift; } PitchStep;           // recip (Q15 of 1/inc) | shift << 16
// Macros, curves and notes are squeezed bytes, read as they are played: docs/song-data.md.
typedef struct {
  const char *name;
  const uint32_t *bytes;
  const uint32_t *macros;     // where each macro starts in bytes, two 16-bit halves per word
  const uint32_t *patterns;   // where its notes start in bytes | (rows - 1) << 24
  const uint32_t *order;
  uint32_t curves_at, notes_at;   // what positions inside macros and notes count from
  uint32_t order_count, voices, hz_milli, frames_per_row, tempo, seconds;
  uint32_t unit;              // amplitude of volume 1, levelled so all songs are equally loud
  const uint32_t *groove;      // (duration - 1) of each row, four bytes per aligned word; null for constant timing
  uint32_t groove_count;      // 0 for constant timing; | 1 << 16 = two halves per word instead of four bytes
  const uint32_t *data;       // start of the song's words
  const uint32_t *slot_grooves; // per order entry: 0 = the song's groove, or (word offset + 1) | wide << 23 | (length - 1) << 24; null if unused.
                                // wide = two (duration - 1) halves per word instead of four bytes
  const uint32_t *mix;        // per voice: gain, 256 = as written, | (pan & 255) << 16; null if the mixer is not used
  uint32_t wide;              // big songs: macro numbers in the notes have two bytes, positions of curves three
} Song;
extern const PitchStep pitch_steps[];
extern const uint32_t noise_steps[];
extern const Song songs[];
extern const uint32_t song_count;
extern const uint32_t title_font[][2];

// Columns of a macro. Flags: 1 pitch, 2 duty, 4 volume, 32 pan, 128 fine are REL; 8 noise is on, 16 and REL; 64 phase is ABS.
enum {COL_FLAGS, COL_PITCH, COL_DUTY, COL_VOLUME, COL_NOISE, COL_PAN, COL_PHASE, COL_FINE, COLUMNS};
typedef struct {
  uint32_t at, table;         // the next byte; where the values of its table are, 0 = none
  uint16_t left;              // steps left in this segment
  uint8_t bit, bits, low, plain, value;
} Curve;

typedef struct {
  // tracker state
  uint32_t macro;             // number of the current macro + 1, 0 = never triggered
  union {uint32_t words[2]; uint8_t is[COLUMNS];} now;   // this step of every column
  Curve curve[COLUMNS];
  uint8_t moving;             // columns that still change, a bit each
  uint8_t hold, divisor, base, inline_volume;
  // what the engine emits this tick
  int16_t pitch;
  uint8_t duty, volume;
  uint16_t noise_freq, from_noise;    // 0 = no noise, otherwise its value + 1
  int8_t pan, from_pan;               // -127 left, 0 center, 127 right
  int8_t mix_pan, side;               // the mixer's pan, and both together: where the voice is heard
  int32_t unit;               // amplitude of volume 1 after the mixer
  uint8_t level;              // volume before the pattern's own
  int8_t fine, from_fine, osc_fine;   // 1/256 pitch step
  uint8_t from_duty, from_level;   // what REL steps start from: the sound before the trigger
  uint8_t struck;             // a macro was triggered since the last tick
  // oscillator
  int16_t osc_pitch;
  uint8_t osc_shift;
  uint16_t osc_recip;
  uint32_t phase, inc;
  uint32_t noise_phase, noise_inc;
  uint16_t lfsr;
  uint16_t osc_noise;
} Voice;

typedef struct {
  const Song *song;
  uint32_t voices, frames_per_row, tempo, order_count;
  // row clock
  uint32_t frame_in_row, row_frames, tempo_debt;
  uint32_t order_index, rows_left, empty_rows;
  const uint32_t *groove;     // of the current order entry
  uint32_t groove_count;
  uint32_t groove_wide;       // its rows have two bytes each
  uint32_t note_at, return_at, borrow_left;   // the next note; while it borrows a phrase, where to go on and how many events are left
  uint8_t borrowed;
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
void player_render(Player *p, int32_t mix[SIDES][AUDIO_BLOCK], uint32_t count);  // the next count samples of audio
