#pragma once
#include "board.h"
#include "player.h"

#ifndef AUDIO_RATE_NUM                      // the ESP32-H2 has another clock: chips.h
#define AUDIO_RATE_NUM 625000u              // 160 MHz / 3328 = 48076.9 samples per second, exactly 625000 / 13
#define AUDIO_RATE_DEN 13u
#endif
#if OUTPUT_IDAC                            // ESP32: its own 8-bit DAC, four steps per sample
#define WORDS_PER_SAMPLE 4u                 // one step: the same byte for both DAC pins
#define I2S_DIV1 26u                        // 160 MHz / 26 / 16 / 2 = 4 * 48076.9
#define I2S_DIV2 16u
#elif OUTPUT_DAC
#define WORDS_PER_SAMPLE 1u                 // 16 bits left + 16 bits right
#ifndef I2S_DIV1
#define I2S_DIV1 8u
#endif
#else
#define WORDS_PER_SAMPLE 2u                 // 64 one-bit steps
#ifndef I2S_DIV1
#define I2S_DIV1 4u
#endif
#endif
#ifndef I2S_DIV2
#define I2S_DIV2 13u
#endif

#ifndef PDM_TABLE
#define PDM_TABLE 1                         // 0: work the 1-bit output out bit by bit, with more CPU
#endif
#ifndef PDM_SMALL
#define PDM_SMALL !ESP32                    // 30 KB of RAM for the table instead of 61 KB, 5 dB more noise
#endif

#ifndef QUAD
#define QUAD 0                              // ESP8266: 1-bit stereo on four pins (audio_quad.c)
#endif
#if QUAD
// Every two samples (3328 APB clocks) one transfer of 128 bits per pin, then a pause in which + and -
// are level. The transmitter stays busy for about 3 bits after the last one (measured on a board), and
// has to be started again.
#ifndef QUAD_DIV
#define QUAD_DIV 25u                        // 80 MHz / 25 = 3.2 MHz. 24 has more time to spare, but a longer pause and more noise
#endif
#define QUAD_PERIOD 3328u
extern uint32_t audio_quad_wp;              // the WP setting with which S3 rests like S2, found by audio_start()
extern volatile uint32_t audio_late;        // transfers that began too late
void audio_encode_pause(uint32_t div);      // the encoder's idea of the pause
void audio_quad_set(uint32_t div, uint32_t wp);   // while nothing plays: bit clock, and the WP bit, which S3 rests at
#endif

extern uint32_t audio_underruns, audio_volume;
extern uint32_t audio_one_pair;             // QUAD: only the left pins can be used, so they get both sides
void audio_start(void);
uint32_t *audio_next_buffer(void);
void audio_encode_start(void);              // before the first audio_encode
void audio_encode(uint32_t *out, int32_t mix[SIDES][AUDIO_BLOCK]);   // 1-bit stereo: all of left, then all of right
void audio_commit(void);
uint32_t audio_written(void);               // blocks committed so far
uint32_t audio_played(void);                // the block being heard now
