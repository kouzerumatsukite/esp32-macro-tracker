#include <stdio.h>
#include <stdint.h>
#include <stdlib.h>
extern uint8_t *library_input(void),*library_image(void);
extern uint32_t library_size(void);
extern int library_init(void),library_append(uint32_t),library_finish(void),library_used(void);
int main(int argc,char **argv){
 if(argc<3||library_init()<0)return 1;
 for(int i=2;i<argc;i++){
  FILE*f=fopen(argv[i],"rb");if(!f)return 2;
  size_t n=fread(library_input(),1,0x18000,f);int extra=fgetc(f);fclose(f);
  int r=extra==EOF?library_append(n):-22;
  if(r<0){fprintf(stderr,"%s: LittleFS builder error %d\n",argv[i],r);return 3;}
 }
 int used=library_used();if(used<0||library_finish()<0)return 4;
 printf("%d allocated LittleFS bytes of %u\n",used,library_size());
 FILE*f=fopen(argv[1],"wb");if(!f)return 5;size_t n=fwrite(library_image(),1,library_size(),f);int r=fclose(f);
 return r||n!=library_size()?6:0;
}
