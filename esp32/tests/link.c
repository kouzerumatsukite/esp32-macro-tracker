// The player's link.c and files.c on a PC: the serial line is stdin and stdout, the flash is an array.
//   link FLASH.bin   reads the flash image, writes it back at the end. Used by link.mjs.
#include <poll.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>
#include "board.h"
#include "files.h"
#include "link.h"
#define SIZE 0x400000u
static uint8_t chip[SIZE];
static uint32_t erases, writes, power = ~0u;           // power: so many more changes until the cable is pulled
const uint32_t song_count = 0; const Song songs[1];
uint32_t test_cycles(void) { struct timespec t; clock_gettime(CLOCK_MONOTONIC, &t); return (uint32_t)(t.tv_sec * 1000000ull * CPU_MHZ + t.tv_nsec / 1000u * CPU_MHZ); }
uint32_t flash_capacity(void) { return SIZE; }
int flash_read(uint32_t from, void *to, uint32_t bytes) { if (from > SIZE || bytes > SIZE - from) return 1; memcpy(to, chip + from, bytes); return 0; }
static const char *image;
static void keep(const char *path) { FILE *f = fopen(path, "wb"); fwrite(chip, 1, SIZE, f); fclose(f); }
int flash_change(uint32_t at, const uint32_t *data, uint32_t bytes) {
  if ((at < 0x291000u && (at < 0x9000u || at + bytes > 0xA000u)) || at > SIZE || bytes > SIZE - at) { fprintf(stderr, "wrote outside: %x\n", at); exit(9); }
  if (!power--) { keep(image); exit(3); }
  if (!data) { if (at % 4096u || bytes != 4096u) exit(8); memset(chip + at, 255, 4096); ++erases; return 0; }
  for (uint32_t i = 0; i < bytes; ++i) chip[at + i] &= ((const uint8_t *)data)[i];   // as in real flash, a 0 stays until the erase
  ++writes;
  return 0;
}
int test_rx(void) { static uint8_t b[512]; static ssize_t n, i; if (i < n) return b[i++]; fflush(stdout); struct pollfd p = {0, POLLIN, 0}; if (poll(&p, 1, 1) <= 0) return -1; n = read(0, b, sizeof b); if (n <= 0) { keep(image); exit(0); } i = 1; return b[0]; }
void test_tx(uint32_t byte) { putchar((int)byte); if (byte == 0xC0) fflush(stdout); }
void uart_pump(void) {}
uint32_t uart_waiting(void) { return 0; }
void print(const char *s) { fputs(s, stdout); }        // text between the packets, as on a real board
void print_number(uint32_t n, uint32_t digits) { printf("%0*u", (int)digits, n); }
#define cycles() test_cycles()
#define board_rx(port) ((void)(port), test_rx())
#define board_tx(port, byte) ((void)(port), test_tx(byte), 1u)
#define board_tx_end(port) ((void)(port))
static void test_restart(void) { fflush(stdout); keep(image); exit(4); }
#define board_restart test_restart
#include "../src/link.c"
#include "../src/pins.c"
int main(int n, char **v) {
  char path[128];
  image = v[1]; if (n > 2) power = (uint32_t)atoi(v[2]);
  FILE *f = fopen(image, "rb"); if (!f || fread(chip, 1, SIZE, f) != SIZE) return 2; fclose(f);
  pins_start(); pins_print();
  uint32_t songs_here = files_start(0, 0);
  for (;;) {
    int b; while ((b = test_rx()) != LINK_KEY) if (b == 'e') { keep(image); return 0; }
    const uint32_t result = link_session(path);
    if (result == LINK_CHANGED) songs_here = files_start(0, 0);
    const Song *song = result == LINK_PLAY_MEMORY ? files_memory_song() : result == LINK_CHANGED && songs_here ? files_song(files_find(path)) : 0;
    printf("\n[%u %u %s]\n", result, songs_here, song ? song->name : "-"); fflush(stdout);
  }
}
