#include <stdint.h>
#include <stdio.h>
#include <assert.h>
#include <string.h>
#include "audio.h"
int main(void) {
    int32_t mix[AUDIO_BLOCK];
    static uint32_t out[AUDIO_BLOCK*WORDS_PER_SAMPLE+2];
    for(unsigned loud=0;loud<2;loud++){
      audio_volume=loud?250:100;
      for(int level=-2;level<=2;level++){
        for(unsigned i=0;i<AUDIO_BLOCK;i++)mix[i]=level*(FULL_SCALE/4);
        out[0]=0xa5a5a5a5;out[AUDIO_BLOCK*WORDS_PER_SAMPLE+1]=0x5a5a5a5a;
        // Warm feedback before measurement, then guard the actual output bounds.
        for(unsigned j=0;j<10;j++)audio_encode(out+1,mix);
        assert(out[0]==0xa5a5a5a5 && out[AUDIO_BLOCK*WORDS_PER_SAMPLE+1]==0x5a5a5a5a);
#if OUTPUT_IDAC
        uint32_t sum=0;
        for(unsigned i=1;i<=AUDIO_BLOCK*WORDS_PER_SAMPLE;i++){
          const uint32_t x=out[i];
          assert((x&0x00ff00ffu)==0 && (x>>24)==((x>>8)&255));
          sum+=x>>24;
        }
        double avg=(double)sum/(AUDIO_BLOCK*WORDS_PER_SAMPLE);
        if(!loud)assert(avg>127+32*level && avg<129+32*level);
        if(!level)assert(avg>127 && avg<129);
#elif OUTPUT_DAC
        for(unsigned i=1;i<=AUDIO_BLOCK*WORDS_PER_SAMPLE;i++){assert((out[i]>>16)==(out[i]&65535));if(!level)assert(out[i]==0);}
#else
        unsigned ones=0;for(unsigned i=1;i<=AUDIO_BLOCK*WORDS_PER_SAMPLE;i++)ones+=__builtin_popcount(out[i]);
        double avg=2.0*ones/(AUDIO_BLOCK*64)-1;
        if(!loud)assert(avg>level*.25-.01&&avg<level*.25+.01);
        if(!level)assert(avg>-.01&&avg<.01);
#endif
      }
    }
    printf("PASS: OUTPUT_IDAC=%d OUTPUT_DAC=%d, both volume settings, DC-register sweep and buffer guards\n",OUTPUT_IDAC,OUTPUT_DAC);
}
