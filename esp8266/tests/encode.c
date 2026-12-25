#include <stdint.h>
#include <stdio.h>
#include <assert.h>
#include <string.h>
#include "audio.h"
#define OUTPUTS (OUTPUT_IDAC || OUTPUT_DAC ? 1u : SIDES)   // blocks of words, one after the other
#define TOTAL (AUDIO_BLOCK*WORDS_PER_SAMPLE*OUTPUTS)
// Average of one side, -1 to 1; the two sides must not touch each other.
static double average(const uint32_t *out, unsigned side) {
    double sum=0;
    for(unsigned i=0;i<AUDIO_BLOCK*WORDS_PER_SAMPLE;i++){
#if OUTPUT_IDAC
      assert((out[i]&0x00ff00ffu)==0);
      sum+=((side?out[i]>>24:out[i]>>8&255)-128.)/128;
#elif OUTPUT_DAC
      sum+=(int16_t)(side?out[i]>>16:out[i])/32768.;
#else
      uint32_t bits=out[side*AUDIO_BLOCK*WORDS_PER_SAMPLE+i];
#if QUAD
      sum+=i%4==3?(__builtin_popcount(bits>>1)*2-31)/32.:__builtin_popcount(bits)/16.-1;   // the last bit is not sent
#else
      sum+=__builtin_popcount(bits)/16.-1;
#endif
#endif
    }
#if QUAD
    sum*=128.*QUAD_DIV/QUAD_PERIOD*(audio_volume>100?32./29:32./23);   // the pauses, and the level that makes room for them
#endif
    return sum/(AUDIO_BLOCK*WORDS_PER_SAMPLE);
}
int main(void) {
    static int32_t mix[SIDES][AUDIO_BLOCK];
    audio_encode_start();
    static uint32_t out[TOTAL+2];
    for(unsigned loud=0;loud<2;loud++){
      audio_volume=loud?250:100;
      for(int level=-2;level<=2;level++)for(int other=-2;other<=2;other++){
        for(unsigned side=0;side<SIDES;side++)for(unsigned i=0;i<AUDIO_BLOCK;i++)mix[side][i]=(side?other:level)*(FULL_SCALE/4);
        out[0]=0xa5a5a5a5;out[TOTAL+1]=0x5a5a5a5a;
        // Warm feedback before measurement, then guard the actual output bounds.
        for(unsigned j=0;j<10;j++)audio_encode(out+1,mix);
        assert(out[0]==0xa5a5a5a5 && out[TOTAL+1]==0x5a5a5a5a);
        for(unsigned side=0;side<SIDES;side++){
          const int want=side?other:level;const double avg=average(out+1,side);
          if(!loud||!want)assert(avg>want*.25-.01&&avg<want*.25+.01);
          else assert(avg/want>.2&&avg/want<.38);   // peaks rounded off, never past the other side
        }
      }
    }
    // Anything at all, up to far too loud: must stay inside the tables (address sanitizer).
    for(unsigned n=0,r=1;n<4000;n++){
      for(unsigned i=0;i<SIDES*AUDIO_BLOCK;i++){r=r*1664525u+1013904223u;mix[i/AUDIO_BLOCK][i%AUDIO_BLOCK]=n&1?(r>>31?FULL_SCALE:-FULL_SCALE):(int32_t)(r>>4)-(1<<27);}
      audio_encode(out+1,mix);
    }
    printf("PASS: OUTPUT_IDAC=%d OUTPUT_DAC=%d PDM_TABLE=%d sides=%d quad=%d, both volume settings, DC-register sweep and buffer guards\n",OUTPUT_IDAC,OUTPUT_DAC,PDM_TABLE,SIDES,QUAD);
}
