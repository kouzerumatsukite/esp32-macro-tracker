// Direct host validation of every exported built-in, with independently bounded reader.
#include "esptb.h"
#include <assert.h>
#include <stdio.h>
#include <stdint.h>
static uint32_t words[0x40000u],count;
static int read_word(void*ctx,uint32_t at,uint32_t*out){(void)ctx;assert(at<count);*out=words[at];return 1;}
int main(int argc,char**argv){
 for(int i=1;i<argc;i++){
  FILE*f=fopen(argv[i],"rb");assert(f);count=(uint32_t)fread(words,4,0x40000u,f);
  assert(feof(f));fclose(f);
  if(!esptb_valid(read_word,0,count)){fprintf(stderr,"invalid packed file: %s\n",argv[i]);return 1;}
 }
 printf("%d direct .esptb structural validations passed\n",argc-1);
}
