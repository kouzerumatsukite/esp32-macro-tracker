// Validate the compact player data before exposing any pointers to player.c.
// File readers return 1 on success and the array length is measured independently.
#include "esptb.h"
enum {MAGIC,VERSION,WORDS,SUM,BYTES_AT,MACROS_AT,PATTERNS_AT,ORDER_AT,CURVES_AT,NOTES_AT,ORDERS,VOICES,HZ_MILLI,
 FRAMES_PER_ROW,TEMPO,SECONDS,UNIT_ONE_SIDE,UNIT_TWO_SIDES,GROOVE_AT,GROOVE_COUNT,SLOT_GROOVES_AT,MIX_AT,NAME_AT,COUNTS,HEADER};
#define NONE 0xffffffffu
typedef struct {SongWordReader read;void*ctx;uint32_t size,h[HEADER],bytes,macros,patterns,wide,max_steps;int bad;} View;
static uint32_t word(View*v,uint32_t i){uint32_t w=0;if(i>=v->size||!v->read(v->ctx,i,&w))v->bad=1;return w;}
static uint32_t data(View*v,uint32_t i){if(i>=v->h[NAME_AT]){v->bad=1;return 0;}return word(v,HEADER+i);}
static int range(View*v,uint32_t at,uint32_t n){return at<=v->h[BYTES_AT]&&n<=v->h[BYTES_AT]-at;}
static uint32_t byte(View*v,uint32_t at){if(at>=v->bytes){v->bad=1;return 0;}return data(v,v->h[BYTES_AT]+at/4)>>(8*(at&3))&255;}
static uint32_t get(View*v,uint32_t*at,uint32_t end){if(*at>=end){v->bad=1;return 0;}return byte(v,(*at)++);}
static int groove(View*v,uint32_t at,uint32_t count,uint32_t wide){
 if(!count||count>256||wide>1||!range(v,at,(count+(wide?1:3))/(wide?2:4)))return 0;
 for(uint32_t i=0;i<count;i++){uint32_t w=data(v,at+(wide?i/2:i/4)),n=wide?(w>>(16*(i&1))&65535):(w>>(8*(i&3))&255);if(n>=9999)return 0;}return !v->bad;
}
// Each forward segment is bounded, table indices and loop target are checked.
// A long curve can emit at most 16384 steps. Check loop targets by a second
// bounded scan instead of keeping one stack entry per segment.
static int curve_scan(View*v,uint32_t start,uint32_t stop,uint32_t expected,uint32_t*target,uint32_t*reset){
 uint32_t at=start,end=v->h[NOTES_AT],value=get(v,&at,end),table=0;
 if(v->bad||at>=end)return 0;
 if(byte(v,at)>>3==30){if(get(v,&at,end)!=(30u<<3))return 0;table=get(v,&at,end);if(!table||table>64||value>=table||table>end-at)return 0;at+=table;}
 uint32_t segments=0,steps=1;
 static const uint8_t small[]={0x79,0x72,0x7a,0x6a,0x63,0x4b,0x44,0x81,0x82,0x83,0x6b,0x05,0x71};
 while(at<end&&!v->bad&&steps<=v->max_steps&&segments<=v->max_steps){
  if(stop!=NONE){if(at==stop)return value==expected;if(at>stop)return 0;}
  uint32_t head_at=at,head=get(v,&at,end),code=head>>3,lc=head&7;
  if(code==31){
   if(!lc)return stop==NONE&&!v->bad;
   if(lc>2)return 0;
   uint32_t next=get(v,&at,end),back=get(v,&at,end);if(lc==2)back|=get(v,&at,end)<<8;
   if(stop!=NONE||!back||back>head_at-start||v->bad||(table&&next>=table))return 0;
   *target=head_at-back;*reset=next;return 1;
  }
  if(code==30)return 0;
  ++segments;
  uint32_t n=lc?1u<<(lc-1):get(v,&at,end)+1u,bits=0,low=0,plain=0;
  if(n>v->max_steps-steps)return 0;
  if(code>=17){uint32_t s=small[code-17];bits=s&7;low=(uint8_t)((s>>3)-16u);}
  else if(code==16){bits=8;plain=1;}
  else if(code){low=get(v,&at,end);if(code>8){plain=1;bits=code-8;}else bits=code-1;}
  uint32_t packed=(n*bits+7)/8;if(v->bad||packed>end-at)return 0;
  for(uint32_t i=0;i<n;i++){
   uint32_t x=low;
   if(bits){uint32_t bit=i*bits,shift=bit&7;uint32_t b=byte(v,at+bit/8);if(shift+bits>8)b|=byte(v,at+bit/8+1)<<8;x+=(b>>shift)&((1u<<bits)-1);}
   value=(uint8_t)(plain?x:value+x);if(table&&value>=table)return 0;
  }
  steps+=n;at+=packed;
 }
 return 0;
}
static int curve(View*v,uint32_t start){
 uint32_t target=NONE,reset=0;
 if(!curve_scan(v,start,NONE,0,&target,&reset))return 0;
 return target==NONE||curve_scan(v,start,target,reset,&target,&reset);
}
static int macro(View*v,uint32_t n){
 uint32_t at=(data(v,v->h[MACROS_AT]+n/2)>>(16*(n&1)))&65535,end=v->h[CURVES_AT];
 uint32_t head=get(v,&at,end),present=get(v,&at,end),moving=get(v,&at,end);
 if(v->bad||head>15||(moving&~present))return 0;
 // Divisors 1..32 are supported by the tracker.
 if((head&7)>5)return 0;
 for(uint32_t i=0;i<8;i++)if(present&(1u<<i)){uint32_t x=get(v,&at,end);if(moving&(1u<<i)){x|=get(v,&at,end)<<8;if(v->wide)x|=get(v,&at,end)<<16;if(v->bad||x>=v->h[NOTES_AT]-end||!curve(v,end+x))return 0;}}
 return !v->bad;
}
static int pattern(View*v,uint32_t item){
 uint32_t desc=data(v,v->h[PATTERNS_AT]+item),at=desc&0xffffff,rows=(desc>>24)+1,known=0,borrow=0,back=0,events=0;
 if(at<v->h[NOTES_AT]||at>=v->bytes)return 0;
 while(rows&&!v->bad){
  if(!borrow&&back){at=back;back=0;}
  uint32_t head_at=at,head=get(v,&at,v->bytes),kind=head>>5,voice=head&15;
  if(kind==7&&(head&31)==31){
   if(borrow||back)return 0;
   uint32_t target=get(v,&at,v->bytes);target|=get(v,&at,v->bytes)<<8;borrow=get(v,&at,v->bytes)+1;
   back=at;at=v->h[NOTES_AT]+target;if(v->bad||at>=head_at)return 0;continue;
  }
  if(borrow){--borrow;if(at>=back)return 0;}
  if(kind==7){
   if(events)return 0;
   uint32_t n=head&31;if(n==30)n=get(v,&at,v->bytes)+1;
   if(!n||n>rows)return 0;
   rows-=n;continue;
  }
  if(voice>=v->h[VOICES]||++events>32)return 0;
  if(kind<=1){uint32_t n=get(v,&at,v->bytes);if(v->wide)n|=get(v,&at,v->bytes)<<8;if(n>=v->macros)return 0;known|=1u<<voice;}
  else if(kind<=4&&!(known&(1u<<voice)))return 0;
  if(kind!=4&&kind!=6)(void)get(v,&at,v->bytes);
  if(kind==0||kind==2||kind==6){if(get(v,&at,v->bytes)>15)return 0;}
  if(head&16){--rows;events=0;}
 }
 return !v->bad&&!borrow&&!events;
}
int esptb_valid(SongWordReader read,void*ctx,uint32_t size){
 if(!read||size<=HEADER||size>0x40000u)return 0;
 View v={.read=read,.ctx=ctx,.size=size};
 for(uint32_t i=0;i<HEADER;i++)v.h[i]=word(&v,i);
 uint32_t*h=v.h;
 if(v.bad||h[MAGIC]!=0x54505345u||(h[VERSION]!=2&&h[VERSION]!=3)||h[WORDS]!=size||h[NAME_AT]>=size-HEADER||h[BYTES_AT]>=h[NAME_AT])return 0;
 v.wide=h[COUNTS]>>31;v.max_steps=h[VERSION]==3?16384:256;
 if(h[VERSION]==2&&v.wide)return 0;
 v.macros=h[COUNTS]&65535;v.patterns=(h[COUNTS]>>16)&32767;v.bytes=(h[NAME_AT]-h[BYTES_AT])*4;
 if(!v.macros||v.macros>(v.wide?1024u:256u)||!v.patterns||v.patterns>256||!h[ORDERS]||h[ORDERS]>256||!h[VOICES]||h[VOICES]>16||
 h[HZ_MILLI]<12000||h[HZ_MILLI]>1920000||h[FRAMES_PER_ROW]<1||h[FRAMES_PER_ROW]>9999||h[TEMPO]<32||h[TEMPO]>255||
 h[UNIT_ONE_SIDE]>524288||h[UNIT_TWO_SIDES]>524288||h[CURVES_AT]>65536u||(!v.wide&&h[NOTES_AT]-h[CURVES_AT]>65536u)||h[CURVES_AT]>h[NOTES_AT]||h[NOTES_AT]>=v.bytes||
 !range(&v,h[MACROS_AT],(v.macros+1)/2)||!range(&v,h[PATTERNS_AT],v.patterns)||!range(&v,h[ORDER_AT],h[ORDERS]))return 0;
 uint32_t length=0,ended=0;for(uint32_t i=HEADER+h[NAME_AT];i<size&&!ended;i++){uint32_t w=word(&v,i);for(uint32_t j=0;j<4;j++,w>>=8){uint32_t b=w&255;if(!b){ended=1;break;}if(b<32||b>126||++length>80)return 0;}}
 if(!ended||!length||v.bad)return 0;
 uint32_t sum=0;for(uint32_t i=4;i<size;i++)sum=(sum<<5|sum>>27)+word(&v,i);if(v.bad||sum!=h[SUM])return 0;
 if(h[GROOVE_AT]==NONE){if(h[GROOVE_COUNT])return 0;}else if(!groove(&v,h[GROOVE_AT],h[GROOVE_COUNT]&65535,h[GROOVE_COUNT]>>16))return 0;
 if(h[SLOT_GROOVES_AT]!=NONE){if(!range(&v,h[SLOT_GROOVES_AT],h[ORDERS]))return 0;for(uint32_t i=0;i<h[ORDERS];i++){uint32_t x=data(&v,h[SLOT_GROOVES_AT]+i);if(x&&(!(x&0x7fffff)||!groove(&v,(x&0x7fffff)-1,(x>>24)+1,(x>>23)&1)))return 0;}}
 if(h[MIX_AT]!=NONE){if(!range(&v,h[MIX_AT],h[VOICES]))return 0;for(uint32_t i=0;i<h[VOICES];i++){uint32_t x=data(&v,h[MIX_AT]+i);if((x&65535)>512||(x>>24)||((x>>16)&255)==128)return 0;}}
 for(uint32_t i=0;i<v.macros;i++)if(!macro(&v,i))return 0;
 uint32_t seen[8]={0};for(uint32_t i=0;i<h[ORDERS];i++){uint32_t x=data(&v,h[ORDER_AT]+i);if(x>=v.patterns)return 0;if(!(seen[x/32]&(1u<<(x&31)))){if(!pattern(&v,x))return 0;seen[x/32]|=1u<<(x&31);}}
 return !v.bad;
}
