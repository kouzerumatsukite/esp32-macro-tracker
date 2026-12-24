#include <assert.h>
#include <stdio.h>
#include "player.h"
const PitchStep pitch_steps[511] = {0};
const uint32_t noise_steps[256] = {0};
const uint32_t stream1[] = {0x80000005u}, stream2[] = {0x80000003u};
const PackedPattern patterns[] = {{stream1,5},{stream2,3}};
const uint32_t order[] = {0,1,0};
const uint32_t groove[] = {0x00ff0406u}; // 7,5,256,1
const Song song={.name="Silent timing",.patterns=patterns,.order=order,.order_count=3,.voices=1,.hz_milli=60000,.frames_per_row=7,.tempo=150,.groove=groove,.groove_count=4};
int main(void){
 Player p;
 player_start(&p,&song,48000,1,100);
 const uint32_t rows[]={7,5,256,1,7,7,5,256,7,5,256,1,7};
 for(unsigned i=0;i<sizeof(rows)/sizeof(*rows);i++){
   assert(p.frame_in_row==p.row_frames);
   player_tick(&p);
   assert(p.row_frames==rows[i]&&!p.ended);
   assert(p.row==(i<5?i:i<8?i-5:i-8));
   for(uint32_t j=1;j<rows[i];j++)player_tick(&p);
 }
 player_tick(&p);assert(p.ended);
 puts("PASS: packed groove byte 255, pattern reset, exact row ticks");
}
