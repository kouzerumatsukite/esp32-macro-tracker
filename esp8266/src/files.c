// Songs from a LittleFS partition (files.h). The partition is only read, never formatted or changed.
//
// A file lies in pieces all over the partition, and the player wants a song in one piece:
// - ESP32: a song is read into RAM in the silence before it plays.
// - ESP8266: no scratch is used by default. If an explicitly reserved erased area is configured,
//   load only validated songs into that area, reuse identical copies, and never erase or overwrite
//   unknown or conflicting bytes.
#include "board.h"
#include "files.h"
#include "esptb.h"
#include "littlefs/lfs.h"
#pragma GCC optimize ("no-tree-loop-distribute-patterns")   // no strlen() inside strlen()

// ---- The file: 32-bit words, little endian (dist/song-data.mjs) ------------------------------
enum {MAGIC, VERSION, WORDS, SUM, BYTES_AT, MACROS_AT, PATTERNS_AT, ORDER_AT, CURVES_AT, NOTES_AT, ORDERS, VOICES, HZ_MILLI,
  FRAMES_PER_ROW, TEMPO, SECONDS, UNIT_ONE_SIDE, UNIT_TWO_SIDES, GROOVE_AT, GROOVE_COUNT, SLOT_GROOVES_AT, MIX_AT, NAME_AT, COUNTS, HEADER};
#define MAGIC_WORD 0x54505345u                         // "ESPT"
#define NONE 0xFFFFFFFFu

static const Song *song_in(const uint32_t *file) {
  static Song song;
  const uint32_t *data = file + HEADER;
#define WORDS_AT(field) (file[field] == NONE ? 0 : data + file[field])
  song = (Song){.name = (const char *)WORDS_AT(NAME_AT), .bytes = WORDS_AT(BYTES_AT), .macros = WORDS_AT(MACROS_AT), .patterns = WORDS_AT(PATTERNS_AT),
    .order = WORDS_AT(ORDER_AT), .curves_at = file[CURVES_AT], .notes_at = file[NOTES_AT], .order_count = file[ORDERS], .voices = file[VOICES],
    .hz_milli = file[HZ_MILLI], .frames_per_row = file[FRAMES_PER_ROW], .tempo = file[TEMPO], .seconds = file[SECONDS],
    .unit = file[SIDES == 2u ? UNIT_TWO_SIDES : UNIT_ONE_SIDE], .groove = WORDS_AT(GROOVE_AT), .groove_count = file[GROOVE_COUNT],
    .data = data, .slot_grooves = WORDS_AT(SLOT_GROOVES_AT), .wide = file[COUNTS]>>31, .mix = WORDS_AT(MIX_AT)};
  return &song;
}

// ---- LittleFS --------------------------------------------------------------------------------
#define CACHE 64u
#define PATH 128u
typedef struct {
  lfs_t lfs;
  struct lfs_config config;
  struct lfs_file_config file_config;
  lfs_file_t file;
  lfs_dir_t dir;
  struct lfs_info info;
  char path[PATH];
  uint32_t base, limit;                                // verified partition bounds in flash
  uint32_t cache[3][CACHE / 4u], lookahead[2];
} Files;
static Files *fs;

static int read_block(const struct lfs_config *c, lfs_block_t block, lfs_off_t offset, void *to, lfs_size_t size) {
  const uint32_t span=fs->limit-fs->base;
  if(block>=span/c->block_size||offset>c->block_size||size>c->block_size-offset||
    (offset&3u)||(size&3u)||((uintptr_t)to&3u))return LFS_ERR_IO;
  return flash_read(fs->base+block*c->block_size+offset,to,size)?LFS_ERR_IO:0;
}
// The size of the blocks differs: 8 KiB with the Arduino core for the ESP8266, 4 KiB elsewhere. It is
// written in the first block and in its twin, the second one, behind the word "littlefs".
static uint32_t mount(uint32_t base,uint32_t limit) {
  if(base>=limit||limit-base<8192u)return 0;
  uint32_t head[8];
  for (uint32_t twin = 0; twin <= 65536u; twin = twin ? twin * 2u : 4096u) {
    if (twin>limit-base-sizeof head || flash_read(base + twin, head, sizeof head) || head[2] != 0x7474696Cu || head[3] != 0x7366656Cu) continue;
    const uint32_t size = head[6];
    if (size < 4096u || size > 65536u || size > (limit-base)/2u || size & (size - 1u) || (twin && twin != size)) continue;
    fs->base = base; fs->limit = limit;
    fs->config = (struct lfs_config){.read = read_block, .read_size = CACHE, .prog_size = CACHE, .cache_size = CACHE,
      .block_size = size, .block_count = 0, .block_cycles = -1, .lookahead_size = sizeof fs->lookahead,
      .read_buffer = fs->cache[0], .prog_buffer = fs->cache[1], .lookahead_buffer = fs->lookahead};
    if (!lfs_mount(&fs->lfs, &fs->config)) {
      if(fs->lfs.block_count>=2&&fs->lfs.block_count<=(limit-base)/size)return 1;
      lfs_unmount(&fs->lfs);
    }
  }
  return 0;
}
static uint32_t find_partition(void) {
  const uint32_t cap=flash_capacity();
  if(cap<0x100000u||cap>0x1000000u)return 0;
#ifdef ESP32
  // Validate actual table first. Never search one sector before a partition.
  uint32_t selected=0,selected_end=0,ended=0;
  for(uint32_t at=0x8000u;at<0x8c00u;at+=32u){
    uint32_t e[8];if(flash_read(at,e,sizeof e))return 0;
    uint32_t magic=e[0]&65535u;
    if(magic==65535u||magic==0xebebu){ended=1;break;}
    if(magic!=0x50aau||e[1]<0x9000u||(e[1]&4095u)||(e[2]&4095u)||!e[2]||e[1]>=cap||e[2]>cap-e[1])return 0;
    for(uint32_t earlier=0x8000u;earlier<at;earlier+=32u){
      uint32_t old[3];if(flash_read(earlier,old,sizeof old))return 0;
      if(e[1]<old[1]+old[2]&&old[1]<e[1]+e[2])return 0;
    }
    if(!selected&&(e[0]>>16==0x8201u||e[0]>>16==0x8301u)&&!e[7]){selected=e[1];selected_end=e[1]+e[2];}
  }
#if TRACKER_LIBRARY_ONLY
  // The custom image is made for the existing 4 MiB (Arduino-compatible)
  // partition table only. Never probe some other filesystem in this variant.
  if(cap!=0x400000u||selected!=0x291000u||selected_end!=0x400000u)return 0;
#endif
  if(ended&&selected)return mount(selected,selected_end);
#else
  // ESP8266 fixed candidates, upper-bounded by chip geometry and RF/EEPROM reserve.
  // The writable scratch region (if explicitly reserved) is strictly below 1 MiB.
  static const uint32_t places[] FLASH={0x200000u,0x300000u,0x100000u,0x180000u};
  for(uint32_t i=0;i<4u;i++)if(places[i]<cap-0x8000u&&mount(places[i],cap-0x8000u))return 1;
#endif
  return 0;
}
static uint32_t open_file(void) {
  fs->file_config = (struct lfs_file_config){.buffer = fs->cache[2]};
  return !lfs_file_opencfg(&fs->lfs, &fs->file, fs->path, LFS_O_RDONLY, &fs->file_config);
}
static uint32_t read_file(void *to, uint32_t bytes) { return lfs_file_read(&fs->lfs, &fs->file, to, bytes) == (lfs_ssize_t)bytes; }
static uint32_t ends_with(const char *name, uint32_t length, const char *ending) {
  uint32_t n = 0;
  while (ending[n]) ++n;
  if (length <= n) return 0;
  for (uint32_t i = 0; i < n; ++i) if ((name[length - n + i] | 32) != ending[i]) return 0;   // capitals too; a dot stays a dot
  return 1;
}
// The file is open and begins like a song that fits: header[0 to 3].
static uint32_t song_file(uint32_t *header, uint32_t room) {
  const uint32_t size = (uint32_t)lfs_file_size(&fs->lfs, &fs->file);
  if (size%4u || !read_file(header, 16u) || header[MAGIC] != MAGIC_WORD || header[WORDS] != size/4u || header[WORDS] <= HEADER) { print("damaged"); return 0; }
  if (header[VERSION] != 2u && header[VERSION] != 3u) { print("made for another version of the player, please export it again"); return 0; }
  if (size > room) { print("no room left for its "); print_number(size / 1024u, 1); print(" KB"); return 0; }
  return size;
}
#ifndef ESP32
static uint32_t add(uint32_t sum,const uint32_t *words,uint32_t count){while(count--)sum=(sum<<5|sum>>27)+*words++;return sum;}
#endif
static int memory_word(void*ctx,uint32_t i,uint32_t*out){*out=((const uint32_t*)ctx)[i];return 1;}

#ifdef ESP32
// ---- ESP32: into RAM, one at a time ----------------------------------------------------------
#define MOST 256u
#define ROOM 0x18000u                                  // the second SRAM, which nothing else uses
static uint32_t memory[ROOM / 4u] __attribute__((section(".songs")));
static Files files;
static uint16_t entry_of[MOST];                        // songs by their place in the folders
static uint32_t found;

static uint32_t take(uint32_t entry) {
  uint32_t header[4];
  const uint32_t size = song_file(header, ROOM);
  if (!size || found == MOST) return 0;
  for(uint32_t i=0;i<4;i++)memory[i]=header[i];
  if (!read_file(memory + 4, size - 16u) || !esptb_valid(memory_word,memory,size/4u)) { print("damaged"); return 0; }
  entry_of[found++] = (uint16_t)entry;
  return 1;
}
#else
// ---- ESP8266: into the flash behind the program, all of them at power-up ---------------------
#define SECTOR 4096u
static uint32_t found, first, free_at;                 // a song starts on a sector of its own
_Static_assert(sizeof(Files) + 512u <= SIDES * AUDIO_BLOCK * 4u, "the mix is too small to look for songs in");
static uint32_t *buffer, half;
static uint32_t scratch_limit;                         // two halves of this many bytes, one for the file and one for the flash

// Validate source from LittleFS before any copy. One bounded 64-byte cache in the work buffer.
typedef struct {uint32_t base,size;} Reader;
static int source_word(void*ctx,uint32_t i,uint32_t*out){
 Reader*r=ctx;uint32_t at=i*4u,base=at&~63u;
 if(at>=r->size)return 0;
 if(base!=r->base){
  r->base=NONE;
  if(fs->file.off==fs->config.block_size&&base!=fs->file.pos&&lfs_file_seek(&fs->lfs,&fs->file,0,LFS_SEEK_SET)<0)return 0;
  if(lfs_file_seek(&fs->lfs,&fs->file,(lfs_soff_t)base,LFS_SEEK_SET)!=(lfs_soff_t)base)return 0;
  if(!read_file(buffer,r->size-base<64?r->size-base:64))return 0;
  r->base=base;
 }
 *out=buffer[(at-base)/4u];return 1;
}
// Never erase an unknown nonblank sector. Existing exact copies are reused;
// changed/partially written cache contents require explicit offline clearing.
static int scratch_blank(uint32_t size){
 uint32_t span=(size+SECTOR-1u)&~(SECTOR-1u);
 if(free_at>scratch_limit||span>scratch_limit-free_at)return 0;
 for(uint32_t at=0;at<span;at+=half){
  if(flash_read(free_at+at,buffer,half))return 0;
  for(uint32_t i=0;i<half/4u;i++)if(buffer[i]!=NONE)return 0;
 }
 return 1;
}
static uint32_t pass(uint32_t size, uint32_t write, uint32_t *sum) {   // 1 = the flash holds the same as the file
  uint32_t *other = buffer + half / 4u, same = 1;
  *sum = 0;
  if (lfs_file_rewind(&fs->lfs, &fs->file)) return 0;
  for (uint32_t at = 0; at < size; at += half) {
    const uint32_t bytes = size - at < half ? size - at : half, to = free_at + at;
    if (!read_file(buffer, bytes)) return 0;
    *sum = add(*sum, buffer + (at ? 0 : 4), bytes / 4u - (at ? 0 : 4));
    if (write) { if(flash_write(to,buffer,bytes))return 0; } // exact reserved blank range; never erase
    else {
      if (flash_read(to, other, bytes)) return 0;
      for (uint32_t i = 0; i < bytes / 4u; ++i) same &= buffer[i] == other[i];
    }
    uart_pump();
  }
  return same;
}
static uint32_t take(uint32_t entry) {
  (void)entry;
  uint32_t header[4], sum;
  const uint32_t size = song_file(header,scratch_limit>=free_at?scratch_limit-free_at:0);
  if(!size)return 0;
  Reader r={NONE,size};
  if(!esptb_valid(source_word,&r,size/4u)){print("damaged");return 0;}
  uint32_t there = pass(size, 0, &sum);
  if (sum != header[SUM]) { print("damaged"); return 0; }
  if (!there) {
    if(!scratch_blank(size)){print("scratch is not blank; leaving it untouched");return 0;}
    print("copying ");
    there = pass(size, 1, &sum) && pass(size, 0, &sum);
    if (!there) { print("failed, the flash does not take it"); return 0; }
  }
  free_at += (size + SECTOR - 1u) / SECTOR * SECTOR;
  ++found;
  return 1;
}
#endif

// Every song file, first in the root and then in /songs, both by name. With `wanted` it stops at that
// entry and leaves its path; otherwise each one is checked and taken.
static uint32_t look(uint32_t wanted) {
  uint32_t entry = 0, walked=0;
  for (uint32_t folder = 0; folder < 2u; ++folder) {
    static const char songs_folder[] = "/songs";
    if (lfs_dir_open(&fs->lfs, &fs->dir, folder ? songs_folder : "/")) continue;
    while (walked<4096u && lfs_dir_read(&fs->lfs, &fs->dir, &fs->info) > 0) {
      ++walked;
      const char *name = fs->info.name;
      uint32_t length = 0, n = 0;
      while (name[length]) ++length;
      if (fs->info.type != LFS_TYPE_REG || length > PATH - 9u) continue;
      const uint32_t project = ends_with(name, length, ".esptm");
      if (!project && !ends_with(name, length, ".esptb")) continue;
      if (project && wanted != NONE) continue;
      if (project) { print("  "); print(name); print(": a project file. The player reads .esptb, also under Export\r\n"); continue; }
      if (folder) for (; songs_folder[n]; ++n) fs->path[n] = songs_folder[n];
      fs->path[n++] = '/';
      for (uint32_t i = 0; i <= length; ++i) fs->path[n + i] = name[i];
      if (entry == wanted) { lfs_dir_close(&fs->lfs, &fs->dir); return 1; }
      if (wanted == NONE) {
        print("  "); print(fs->path); print(": ");
        if (open_file()) { if (take(entry)) print("ok"); lfs_file_close(&fs->lfs, &fs->file); }
        else print("cannot be opened");
        print("\r\n");
        while (uart_waiting()) uart_pump();            // the text buffer is small and there is no sound yet
      }
      ++entry;
    }
    lfs_dir_close(&fs->lfs, &fs->dir);
  }
  return 0;
}

uint32_t files_start(uint32_t *work, uint32_t bytes) {
#ifdef ESP32
  (void)work; (void)bytes;
  fs = &files;
#ifdef __XTENSA__
  uintptr_t sp;__asm__ volatile("mov %0, a1":"=a"(sp));
  if(sp>=(uintptr_t)memory && sp<=(uintptr_t)memory+sizeof memory){print("LittleFS RAM overlaps stack; using built-in songs\r\n");found=0;return 0;}
#endif
#else
  const uint32_t fs_bytes=(sizeof(Files)+3u)&~3u;
  if(!work||bytes<fs_bytes+128u){found=0;return 0;}
  fs = (Files *)work;
  buffer = work + fs_bytes/4u;
  for (half=1024u;fs_bytes+2u*half>bytes;half/=2u) {} // sector is a multiple of it
  first=free_at=TRACKER_SCRATCH_START;
  scratch_limit=FLASH_MAPPED;
  if(!first||first<flash_free()||first>=scratch_limit||(first&4095u)||flash_capacity()<0x200000u){print("LittleFS playback: no verified reserved scratch; using built-in songs\r\n");found=0;return 0;}
  if(!half){found=0;return 0;}
#endif
  found = 0;
  if (find_partition()) {
    print("LittleFS at "); print_number(fs->base / 1024u, 1); print(" KB\r\n");
    look(NONE);
    if (!found) print("  no songs for this player, so here are the built-in ones\r\n");
  }
  return found;
}

#ifdef ESP32
const Song *files_song(uint32_t index) {
  if(index>=found)return 0;
  uint32_t header[4]={0};
  if (!look(entry_of[index]) || !open_file()) return 0;
  const uint32_t size=song_file(header,ROOM);
  for(uint32_t i=0;i<4;i++)memory[i]=header[i];
  const uint32_t good=size&&read_file(memory+4,size-16u)&&esptb_valid(memory_word,memory,size/4u);
  lfs_file_close(&fs->lfs, &fs->file);
  return good ? song_in(memory) : 0;
}
#else
const Song *files_song(uint32_t index) {
  if(index>=found)return 0;
  uint32_t at=first;
  for(;;){
   if(at>=free_at||free_at-at<HEADER*4u)return 0;
   const uint32_t *file=flash_window(at),words=file[WORDS];
   if(file[MAGIC]!=MAGIC_WORD||(file[VERSION]!=2&&file[VERSION]!=3)||words<=HEADER||words>(free_at-at)/4u)return 0;
   if(!index)return esptb_valid(memory_word,(void*)file,words)?song_in(file):0;
   at+=(words*4u+SECTOR-1u)&~(SECTOR-1u);--index;
  }
}
#endif

// ---- What LittleFS needs from the C library --------------------------------------------------
#ifdef __XTENSA__
int memcmp(const void *a, const void *b, size_t n) {
  for (const uint8_t *x = a, *y = b; n--; ++x, ++y) if (*x != *y) return *x - *y;
  return 0;
}
char *strchr(const char *s, int c) {
  for (; *s != (char)c; ++s) if (!*s) return 0;
  return (char *)s;
}
char *strcpy(char *to, const char *from) {
  for (char *p = to; (*p++ = *from++); ) {}
  return to;
}
size_t strspn(const char *s, const char *set) {
  size_t n = 0;
  while (s[n] && strchr(set, s[n])) ++n;
  return n;
}
size_t strcspn(const char *s, const char *set) {
  size_t n = 0;
  while (s[n] && !strchr(set, s[n])) ++n;
  return n;
}
#endif
