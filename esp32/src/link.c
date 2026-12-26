// One question, one answer. Both are packets between two 0xC0 (SLIP, as in Espressif's bootloader):
//   what, number, data..., CRC-32 of all that. An answer has bit 7 of `what` set, and its data begins with 0 = done.
// A question that comes twice was answered too late: it gets the same answer again and does nothing twice.
#include "board.h"
#include "files.h"
#include "link.h"

#define END 0xC0u
#define ESCAPE 0xDBu
#define MOST_DATA 1024u
#define TITLE_ROOM 100u
#define PATH_ROOM 128u
#define WAIT 3000u                                     // ms

static uint8_t packet[MOST_DATA + 16u], answer[4u + 8u + PATH_ROOM + TITLE_ROOM + 32u];
static uint32_t answer_size;

static uint32_t word_at(const uint8_t *p) { return p[0] | (uint32_t)p[1] << 8 | (uint32_t)p[2] << 16 | (uint32_t)p[3] << 24; }
static void add_byte(uint32_t v) { answer[answer_size++] = (uint8_t)v; }
static void add_word(uint32_t v) { for (uint32_t i = 0; i < 4u; ++i) add_byte(v >> 8u * i); }
static void add_text(const char *s) { while (*s) add_byte((uint8_t)*s++); add_byte(0); }

static void send_byte(uint32_t port, uint32_t b) {
  const uint32_t from = cycles();
  while (!board_tx(port, b)) if (cycles() - from > 50000u * CPU_MHZ) return;   // 50 ms: nobody reads
}
static void send(uint32_t port) {
  send_byte(port, END);
  for (uint32_t i = 0; i < answer_size; ++i) {
    const uint32_t b = answer[i];
    if (b == END || b == ESCAPE) { send_byte(port, ESCAPE); send_byte(port, b == END ? 0xDCu : 0xDDu); } else send_byte(port, b);
  }
  send_byte(port, END);
  board_tx_end(port);
}
// Waits for a packet with the right CRC. Returns its size without the CRC, 0 = nothing came in time.
// *port: where the packets come from; BOARD_PORTS = the first one decides.
static uint32_t receive(uint32_t *port) {
  uint32_t n = 0, inside = 0, escaped = 0, quiet = 0, then = cycles();
  for (;;) {
    int b = -1;
    if (*port < BOARD_PORTS) b = board_rx(*port);
    else for (uint32_t p = 0; p < BOARD_PORTS && b < 0; ++p) if ((b = board_rx(p)) == (int)END) *port = p;
    if (b < 0) {
      if (cycles() - then >= 1000u * CPU_MHZ) { then = cycles(); if (++quiet > WAIT) return 0; }
      continue;
    }
    if (b == (int)END) {
      if (n > 4u && !escaped && crc32(packet, n - 4u) == word_at(packet + n - 4u)) return n - 4u;
      n = 0; inside = 1; escaped = 0;
    } else if (!inside) continue;
    else if (escaped) {
      escaped = 0;
      if (b == 0xDC || b == 0xDD) packet[n++] = b == 0xDC ? END : ESCAPE; else inside = 0;
    } else if (b == (int)ESCAPE) escaped = 1;
    else packet[n++] = (uint8_t)b;
    if (n >= sizeof packet - 1u) { inside = 0; n = 0; }
  }
}

uint32_t link_session(char *path) {
  uint32_t port = BOARD_PORTS, size, files_changed = 0, restart = 0, result = LINK_NO_CHANGE, number = ~0u, song_bytes = 0, received = 0, room, going = 1;
  uint8_t *memory = (uint8_t *)files_memory(&room);
  FilesArea area = {0, 0, 0, 0};
  path[0] = 0;
  answer_size = 0;
  while (uart_waiting()) uart_pump();                  // the text before it goes first
  while (going && (size = receive(&port))) {
    if (size < 2u) continue;
    if (packet[1] == number && answer_size) { send(port); continue; }
    const uint32_t what = packet[0], bytes = size - 2u;
    const uint8_t *data = packet + 2u;
    packet[size] = 0;                                  // a path ends there
    number = packet[1];
    answer_size = 0;
    add_byte(what | 0x80u); add_byte(number); add_byte(1);   // not done, until it is
    uint32_t done = 0, path_ok = bytes < PATH_ROOM;
    if(what=='s'||what=='x'||what=='q')for(uint32_t i=0;i<bytes;++i)if(!data[i])path_ok=0;
    if (what == 'h') {                                 // who are you?
      files_area(&area);
      add_byte(1); add_byte(SIDES); add_byte(area.state); add_byte(OUTPUT_DAC | STEREO << 1 | OUTPUT_IDAC << 2);
      add_word(room); add_word(area.base); add_word(area.bytes); add_word(area.used); add_word(song_count);
#ifdef CHIP_NAME
      add_text(CHIP_NAME);
#else
      add_text("ESP32");
#endif
      done = 1;
    } else if (what == 'l' && bytes == 4u) {           // the song file with this number
      char name[PATH_ROOM], title[TITLE_ROOM];
      uint32_t length;
      if (files_entry(word_at(data), name, title, TITLE_ROOM, &length)) { add_word(length); add_text(name); add_text(title); }
      done = 1;                                        // nothing more = no such number
    } else if (what == 'o' && bytes == 4u) {           // a song of this size comes
      song_bytes = word_at(data);
      received = 0;
      done = song_bytes > 0 && song_bytes <= room && !(song_bytes & 3u);
      if (!done) song_bytes = 0;
      result = LINK_CHANGED;                           // the song that was playing is gone from the memory
    } else if (what == 'd' && bytes > 4u) {            // a piece of it, and where it belongs
      const uint32_t at = word_at(data), n = bytes - 4u;
      if (at == received && at <= song_bytes && n <= song_bytes - at) { for (uint32_t i = 0; i < n; ++i) memory[at + i] = data[4u + i]; received+=n; done = 1; }
    } else if (what == 's' && path_ok && song_bytes && received==song_bytes) {            // save it with this path
      done = !files_save((const char *)data, song_bytes);
      files_changed |= area.state == AREA_SONGS;
      if (done) for (uint32_t i = 0; (path[i] = (char)data[i]); ++i) {}
    } else if (what == 'p' && song_bytes && received==song_bytes && !files_changed) {   // play it, without saving
      done = files_memory_good(song_bytes);
      if (done) { result = LINK_PLAY_MEMORY; going = 0; }
    } else if (what == 'x' && path_ok) {                          // remove the file with this path
      result = LINK_CHANGED; files_changed |= area.state == AREA_SONGS;
      done = !files_remove((const char *)data);
    } else if (what == 'f' && bytes == 5u && data[0] == 'E' && data[1] == 'R' && data[2] == 'A' && data[3] == 'S' && data[4] == 'E') {
      result = LINK_CHANGED; files_changed |= area.bytes != 0;   // make the whole partition an empty LittleFS
      done = !files_format();
    } else if (what == 'c') {                          // which pins? In use, usual ones, and possible ones
      uint8_t usual[PIN_SLOTS];
      pins_usual(usual);
      for (uint32_t i = 0; i < PIN_SLOTS; ++i) add_byte(board_pin[i]);
      for (uint32_t i = 0; i < PIN_SLOTS; ++i) add_byte(usual[i]);
      add_word((uint32_t)PINS_USABLE); add_word((uint32_t)(PINS_USABLE >> 32));
      done = 1;
    } else if (what == 'w' && bytes == PIN_SLOTS) {    // other pins, from the next start on
      done = !pins_save(data);
    } else if (what == 'r') {                          // start again
      restart = 1; done = 1; going = 0;
    } else if (what == 'q') {                          // go on, with the song at this path if there is one
      if (path_ok && files_path_good((const char *)data)) { for (uint32_t i = 0; (path[i] = (char)data[i]); ++i) {} result = LINK_CHANGED; }
      done = 1; going = 0;
    }
    answer[2] = (uint8_t)!done;
    if (!done) answer_size = 3u;
    const uint32_t crc = crc32(answer, answer_size);
    add_word(crc);
    send(port);
  }
  if (restart) {
    for (uint32_t from = cycles(); cycles() - from < 50000u * CPU_MHZ; ) {}   // the answer is still on its way
    board_restart();
    for (;;) {}
  }
  return result;
}
