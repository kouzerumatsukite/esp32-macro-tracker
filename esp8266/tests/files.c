// Song files on a LittleFS partition in a pretended flash chip. Driven by files.mjs.
//   files BLOCK_SIZE BASE [NAME=FILE ...]      NAME:DAMAGED=FILE turns one bit of that file afterwards
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "board.h"
#include "files.h"
#include "littlefs/lfs.h"

#define SIZE 0x400000u
static uint32_t chip[SIZE / 4u], erased, written, read_count;
static uint32_t base, block_size, allowed_end;
volatile uint32_t test_registers[0x400];
uint32_t audio_volume;
uint32_t flash_capacity(void) { return getenv("TEST_BAD_CAP")?0:SIZE; }
#ifdef ESP32
int flash_change(uint32_t at, const uint32_t *data, uint32_t bytes) { (void)at; (void)data; (void)bytes; exit(7); }   // playing changes nothing
#endif
void uart_pump(void) {}
uint32_t uart_waiting(void) { return 0; }
void print(const char *s) { fputs(s, stderr); }
void print_number(uint32_t n, uint32_t digits) { fprintf(stderr, "%0*u", (int)digits, n); }
#ifndef ESP32
uint32_t cycles(void) { return 0; }
#endif
int flash_read(uint32_t from, void *to, uint32_t bytes) {
  if (from % 4u || bytes % 4u || (uintptr_t)to % 4u || from > SIZE || bytes > SIZE-from) return 1;
#ifdef ESP32
  if(!((from>=0x8000u&&from+bytes<=0x8c00u)||(from>=base&&from+bytes<=allowed_end)))abort(); // no off-partition reads
#endif
  ++read_count;
  memcpy(to, (char *)chip + from, bytes);
  return 0;
}
#ifndef ESP32
#define PROGRAM 0x73210u
int flash_erase(uint32_t at) { if (at < PROGRAM || at >= FLASH_MAPPED) abort(); memset((char *)chip + at / 4096u * 4096u, 255, 4096); ++erased; return 0; }
int flash_write(uint32_t to, const void *from, uint32_t bytes) {
  if (to < PROGRAM || to + bytes > FLASH_MAPPED || to % 4u || bytes % 4u) abort();
  for (uint32_t i = 0; i < bytes / 4u; ++i) chip[to / 4u + i] &= ((const uint32_t *)from)[i];   // bits only go from 1 to 0
  written += bytes;
  return 0;
}
uint32_t flash_free(void) { return (PROGRAM + 4095u) & ~4095u; }
const uint32_t *flash_window(uint32_t at) { return chip + at / 4u; }
#endif

// ---- Writing the partition, with LittleFS itself ----
static int rd(const struct lfs_config *c, lfs_block_t b, lfs_off_t o, void *to, lfs_size_t n) { (void)c; memcpy(to, (char *)chip + base + b * block_size + o, n); return 0; }
static int wr(const struct lfs_config *c, lfs_block_t b, lfs_off_t o, const void *from, lfs_size_t n) { (void)c; memcpy((char *)chip + base + b * block_size + o, from, n); return 0; }
static int er(const struct lfs_config *c, lfs_block_t b) { (void)c; memset((char *)chip + base + b * block_size, 255, block_size); return 0; }
static int sy(const struct lfs_config *c) { (void)c; return 0; }
static void need(int result) { if (result < 0) { fprintf(stderr, "LittleFS says %d\n", result); exit(2); } }

static void report(const char *when) {
  static uint32_t work[SIDES * AUDIO_BLOCK];
  erased = written = read_count = 0;
  memset(work, 0xA5, sizeof work);
  const uint32_t count = files_start(work, sizeof work);
#ifndef ESP32
  if(!TRACKER_SCRATCH_START&&(count||written||erased||read_count))abort();
#endif
#ifdef ESP32
  if (getenv("TEST_RELOAD_COLLISION") && !strcmp(when, "first")) {
    // Mutate a valid, mounted file after files_start. Two coordinated words keep
    // its original rotate-add checksum, but make its voice count invalid.
    if (count != 1) abort();
    uint32_t *hit = 0;
    for (uint32_t at = base / 4u; at < allowed_end / 4u - 24u; ++at) {
      if (chip[at] == 0x54505345u && (chip[at+1] == 2u || chip[at+1] == 3u) &&
          chip[at+2] > 24u && chip[at+11] >= 1u && chip[at+11] <= 16u) {hit = chip + at; break;}
    }
    if (!hit) abort();
    const uint32_t saved_voices = hit[11], saved_hz = hit[12];
    uint32_t prefix = 0;
    for (uint32_t i = 4; i < 11; ++i) prefix = (prefix << 5 | prefix >> 27) + hit[i];
    const uint32_t before = (prefix << 5 | prefix >> 27) + saved_voices;
    hit[11] = 17;
    const uint32_t after = (prefix << 5 | prefix >> 27) + hit[11];
    hit[12] = saved_hz + (before << 5 | before >> 27) - (after << 5 | after >> 27);
    if (files_song(0)) {fprintf(stderr, "accepted malformed same-checksum reload\n"); abort();}
    hit[11] = saved_voices; hit[12] = saved_hz;
    fprintf(stderr, "PASS: rejected malformed same-checksum reload\n");
    // Revalidate the restored original before the normal report.
    if (files_start(work, sizeof work) != count) abort();
  }
#endif
  memset(work, 0x5A, sizeof work);                     // it belongs to the mix again
  printf("{\"when\":\"%s\",\"erased\":%u,\"written\":%u,\"songs\":[", when, erased, written);
  for (uint32_t turn = 0; turn < count; ++turn) {
    const uint32_t i = count - 1u - turn;                // not in order
    const Song *s = files_song(i);
    if (!s) { printf("%snull", turn ? "," : ""); continue; }
#define AT(p) (long)(s->p ? s->p - s->data : -1)
    printf("%s{\"i\":%u,\"name\":\"%s\",\"at\":[%ld,%ld,%ld,%ld,%ld,%ld,%ld],\"n\":[%u,%u,%u,%u,%u,%u,%u,%u,%u,%u,%u]", turn ? "," : "", i, s->name,
      AT(bytes), AT(macros), AT(patterns), AT(order), AT(groove), AT(slot_grooves), AT(mix),
      s->curves_at, s->notes_at, s->order_count, s->voices, s->hz_milli, s->frames_per_row, s->tempo, s->seconds, s->unit, s->groove_count,s->wide);
    uint32_t sum = 0;
    for (const uint32_t *w = s->data; w < (const uint32_t *)s->name; ++w) sum = sum * 31u + *w;
    printf(",\"sum\":%u}", sum);
  }
  printf("]}\n");
}

int main(int n, char **v) {
  block_size = strtoul(v[1], 0, 0); base = strtoul(v[2], 0, 0);
  memset(chip, 255, sizeof chip);
  for (uint32_t i = 0; i < 0x73210u / 4u; ++i) chip[i] = i * 2654435761u;       // some program
  static const uint32_t table[] = {0x990150AA, 0x9000, 0x1000, 0, 0, 0, 0, 0, 0x820150AA, 0, 0, 0,0,0,0,0};
  memcpy(chip + 0x8000 / 4, table, sizeof table);
  memset((char*)chip+0x8000+sizeof table,255,32);
  chip[0x8000 / 4 + 9] = base;
  allowed_end=0x3f0000u;
  if(getenv("TEST_TINY_PARTITION"))allowed_end=base+8192u;
  chip[0x8000 / 4 + 10] = allowed_end-base;
  if(getenv("TEST_BAD_TABLE"))chip[0x8000 / 4 + 10]=SIZE;
#ifdef ESP32
  const char*image=getenv("TEST_LIBRARY_IMAGE");
  if(image){
    allowed_end=SIZE;
    chip[0x8000/4+10]=SIZE-base;
    FILE*f=fopen(image,"rb");if(!f)return 5;
    if(fread((char*)chip+base,1,SIZE-base,f)!=SIZE-base||fgetc(f)!=EOF){fclose(f);return 6;}fclose(f);
    static uint32_t before[SIZE/4u];memcpy(before,chip,sizeof chip);
    report("custom");
    if(memcmp(before,chip,sizeof chip))return 7;
    return 0;
  }
#endif
  report("nothing");
  static uint8_t read[256], prog[256], look[16];
  const struct lfs_config c = {.read = rd, .prog = wr, .erase = er, .sync = sy, .read_size = 256, .prog_size = 256, .cache_size = 256, .block_size = block_size,
    .block_count = (0x3F0000u - base) / block_size, .block_cycles = 16, .lookahead_size = 16, .read_buffer = read, .prog_buffer = prog, .lookahead_buffer = look};
  static lfs_t lfs;
  need(lfs_format(&lfs, &c)); need(lfs_mount(&lfs, &c));
  report("empty");
  for (int a = 3; a < n; ++a) {
    char *name = v[a], *file = strchr(name, '='), *damaged;
    *file++ = 0;
    if ((damaged = strchr(name, ':'))) *damaged = 0;
    if (strchr(name, '/')) { char folder[256]; strcpy(folder, name); *strrchr(folder, '/') = 0; lfs_mkdir(&lfs, folder); }
    static char bytes[1 << 20];
    FILE *f = fopen(file, "rb");
    const size_t size = fread(bytes, 1, sizeof bytes, f);
    fclose(f);
    if (damaged) bytes[size / 2] ^= 4;
    static uint8_t cache[256];
    const struct lfs_file_config fc = {.buffer = cache};
    lfs_file_t out;
    need(lfs_file_opencfg(&lfs, &out, name, LFS_O_WRONLY | LFS_O_CREAT | LFS_O_TRUNC, &fc));
    need(lfs_file_write(&lfs, &out, bytes, size));
    need(lfs_file_close(&lfs, &out));
  }
  static uint32_t before[SIZE / 4u];
  memcpy(before, chip, sizeof chip);
  report("first");
  report("again");
#ifndef ESP32
  ((char *)chip)[flash_free() + 4096u * 2u + 100u] ^= 1;       // something else wrote there, or the power went away
  report("refused");
  ((char *)chip)[flash_free() + 4096u * 2u + 100u] ^= 1;
#endif
  if (memcmp((char *)before + base, (char *)chip + base, SIZE - base) || memcmp(before, chip, 0x73210u)) { fprintf(stderr, "the partition or the program changed\n"); return 3; }
  memset((char *)chip + base + 8u, 0, 8);                       // the first of the two superblocks is gone
  report("twin");
}
