#pragma once
#include "board.h"
#include "player.h"

#define AUDIO_BLOCK 480u                    // samples per buffer, 10 ms
#define AUDIO_RATE_NUM 625000u              // 160 MHz / 3328 = 48076.9 samples per second, exactly 625000 / 13
#define AUDIO_RATE_DEN 13u
#if OUTPUT_IDAC                            // ESP32: its own 8-bit DAC, four steps per sample
#define WORDS_PER_SAMPLE 4u                 // one step: the same byte for both DAC pins
#define I2S_DIV1 26u                        // 160 MHz / 26 / 16 / 2 = 4 * 48076.9
#define I2S_DIV2 16u
#elif OUTPUT_DAC
#define WORDS_PER_SAMPLE 1u                 // 16 bits left + 16 bits right
#define I2S_DIV1 8u
#else
#define WORDS_PER_SAMPLE 2u                 // 64 one-bit steps
#define I2S_DIV1 4u
#endif
#ifndef I2S_DIV2
#define I2S_DIV2 13u
#endif

extern uint32_t audio_underruns, audio_volume;
void audio_start(void);
uint32_t *audio_next_buffer(void);
void audio_encode(uint32_t *out, const int32_t *mix);
void audio_commit(void);
uint32_t audio_written(void);               // blocks committed so far
uint32_t audio_played(void);                // the block being heard now
