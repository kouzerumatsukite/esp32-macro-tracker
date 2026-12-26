// LittleFS image builder for the existing classic ESP32 player data partition.
// Writes only a private RAM image, never attached flash. Shared by host and browser WASM.
#include <stdint.h>
#include <string.h>
#include "littlefs/lfs.h"
#include "esptb.h"
#ifdef __wasm__
#define API __attribute__((visibility("default")))
#else
#define API
#endif
#define SIZE 0x16f000u
#define BLOCK 4096u
#define INPUT 0x18000u
#define CACHE 64u
static uint32_t image[SIZE/4], input[INPUT/4], cache[3][CACHE/4], look[8];
static lfs_t fs;
static uint32_t active,count;
static int read_block(const struct lfs_config *c,lfs_block_t b,lfs_off_t o,void *dst,lfs_size_t n){
 (void)c;if(b>=SIZE/BLOCK||o>BLOCK||n>BLOCK-o)return LFS_ERR_IO;
 memcpy(dst,(uint8_t*)image+b*BLOCK+o,n);return 0;
}
static int prog(const struct lfs_config*c,lfs_block_t b,lfs_off_t o,const void*src,lfs_size_t n){
 (void)c;if(b>=SIZE/BLOCK||o>BLOCK||n>BLOCK-o)return LFS_ERR_IO;
 uint8_t*d=(uint8_t*)image+b*BLOCK+o;const uint8_t*s=src;
 for(uint32_t i=0;i<n;i++){if((d[i]&s[i])!=s[i])return LFS_ERR_CORRUPT;d[i]&=s[i];}return 0;
}
static int erase(const struct lfs_config*c,lfs_block_t b){(void)c;if(b>=SIZE/BLOCK)return LFS_ERR_IO;memset((uint8_t*)image+b*BLOCK,255,BLOCK);return 0;}
static int sync(const struct lfs_config*c){(void)c;return 0;}
static const struct lfs_config cfg={.read=read_block,.prog=prog,.erase=erase,.sync=sync,
 .read_size=CACHE,.prog_size=CACHE,.block_size=BLOCK,.block_count=SIZE/BLOCK,.block_cycles=16,
 .cache_size=CACHE,.lookahead_size=sizeof look,.read_buffer=cache[0],.prog_buffer=cache[1],.lookahead_buffer=look};
static int word(void*ctx,uint32_t i,uint32_t*out){*out=((uint32_t*)ctx)[i];return 1;}
API uint8_t *library_input(void){return (uint8_t*)input;}
API uint8_t *library_image(void){return (uint8_t*)image;}
API uint32_t library_size(void){return SIZE;}
API int library_init(void){
 if(active){lfs_unmount(&fs);active=0;}
 memset(image,255,SIZE);count=0;
 int r=lfs_format(&fs,&cfg);if(r<0)return r;
 r=lfs_mount(&fs,&cfg);if(r<0)return r;
 active=1;r=lfs_mkdir(&fs,"/songs");return r<0?r:0;
}
API int library_append(uint32_t size){
 if(!active||count>=256u||size<100u||size>INPUT||size%4u||!esptb_valid(word,input,size/4u))return LFS_ERR_INVAL;
 char path[]="/songs/000.esptb";
 path[7]=(char)('0'+count/100);path[8]=(char)('0'+count/10%10);path[9]=(char)('0'+count%10);
 lfs_file_t file;const struct lfs_file_config fc={.buffer=cache[2]};
 int r=lfs_file_opencfg(&fs,&file,path,LFS_O_WRONLY|LFS_O_CREAT|LFS_O_EXCL,&fc);
 if(r<0)return r;
 lfs_ssize_t w=lfs_file_write(&fs,&file,input,size);int close=lfs_file_close(&fs,&file);
 if(w!=(lfs_ssize_t)size||close<0){lfs_remove(&fs,path);return w<0?(int)w:close<0?close:LFS_ERR_IO;}
 ++count;return 0;
}
API int library_used(void){if(!active)return LFS_ERR_INVAL;lfs_ssize_t n=lfs_fs_size(&fs);return n<0?(int)n:(int)(n*BLOCK);}
API int library_finish(void){if(!active||!count)return LFS_ERR_INVAL;int r=lfs_unmount(&fs);active=0;return r;}
