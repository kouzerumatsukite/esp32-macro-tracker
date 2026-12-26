#include "board.h"
#include "files.h"

#define PLACE 0x9000u                                  // the nvs partition, which this player has no other use for
#define MAGIC 0x504B5254u                              // "TRKP"
#define VERSION 1u
typedef struct { uint32_t magic, version; uint8_t pin[12]; uint32_t sum; } Block;
uint8_t board_pin[PIN_SLOTS];
static const uint8_t usual_pin[PIN_SLOTS] = {AUDIO_PIN, AUDIO_PIN_2, AUDIO_PIN_3, RIGHT_PIN, RIGHT_PIN_2, BUTTON_PIN, LED_PIN, LED_ON, PIN_USUAL, PIN_USUAL};

uint32_t crc32(const uint8_t *p, uint32_t n) {
  uint32_t c = ~0u;
  while (n--) { c ^= *p++; for (uint32_t i = 0; i < 8u; ++i) c = c >> 1 ^ (0xEDB88320u & (0u - (c & 1u))); }
  return ~c;
}
// Only the exact unencrypted NVS partition that ships with this player may
// hold the pin block. A different partition table is never writable.
static uint32_t pins_area(void) {
  uint32_t e[8], found=0;
  if(flash_capacity()!=0x400000u)return 0;
  for(uint32_t at=0x8000u;at<0x8c00u;at+=32u){
    if(flash_read(at,e,sizeof e))return 0;
    const uint32_t magic=e[0]&65535u;
    if(magic==65535u||magic==0xebebu)return found;
    if(magic!=0x50aau||e[1]<0x9000u||!e[2]||(e[1]&4095u)||(e[2]&4095u)||e[1]>=0x400000u||e[2]>0x400000u-e[1])return 0;
    if(e[1]<0xe000u&&e[1]+e[2]>PLACE){
      if(e[0]>>16!=0x0201u||e[1]!=PLACE||e[2]!=0x5000u||e[7]||found)return 0;
      found=1;
    }
  }
  return 0;
}
static uint32_t pin_block_valid(const Block *b) {
  return b->magic==MAGIC&&b->version==VERSION&&b->sum==crc32((const uint8_t *)b,sizeof *b-4u)&&pins_good(b->pin);
}
// The whole partition must be blank apart from our own valid 24-byte block.
// Never erase another program's data even if its first word happens to be FF.
static uint32_t pins_owned(const Block *old) {
  uint32_t words[16];
  const uint32_t own=pin_block_valid(old);
  for(uint32_t at=PLACE;at<0xe000u;at+=sizeof words){
    if(flash_read(at,words,sizeof words))return 0;
    for(uint32_t i=0;i<sizeof words/4u;++i)
      if((!own||at+4u*i>=PLACE+sizeof *old)&&words[i]!=0xffffffffu)return 0;
  }
  return 1;
}
static uint32_t in_use(uint32_t slot) {                // by this build
  if (slot == PIN_SOUND_3) return OUTPUT_DAC;
  if (slot == PIN_RIGHT || slot == PIN_RIGHT_2) return STEREO;
#if OUTPUT_IDAC
  if (slot == PIN_SOUND || slot == PIN_SOUND_2) return 0;   // the internal DAC cannot move
#endif
  return 1;
}
uint32_t pins_good(const uint8_t *wanted) {
  static const uint32_t usable[2] = {(uint32_t)PINS_USABLE, (uint32_t)(PINS_USABLE >> 32)};
  uint32_t taken[2] = {0, 0};
  for (uint32_t i = 0; i < PIN_SLOTS; ++i) {
    uint32_t pin = wanted[i];
    if (i == PIN_LED_ON) { if (pin > 1u && pin != PIN_USUAL) return 0; continue; }
    if (pin == PIN_USUAL) pin = usual_pin[i];
#if OUTPUT_IDAC
    if(i==PIN_SOUND||i==PIN_SOUND_2)pin=i==PIN_SOUND?25u:26u;
    else if(pin==25u||pin==26u)return 0;
#endif
    if (pin == PIN_NONE || pin == PIN_USUAL || !in_use(i)) continue;
    if (pin >= 64u || !(usable[pin / 32u] >> pin % 32u & 1u)) return 0;
    if (i == PIN_BUTTON || i == PIN_LED) continue;     // these give way to the OLED, and are checked below
    if (taken[pin / 32u] >> pin % 32u & 1u) return 0;
    taken[pin / 32u] |= 1u << pin % 32u;
  }
  for (uint32_t i = PIN_SOUND; i <= PIN_RIGHT_2; ++i) {
    const uint32_t pin = wanted[i] == PIN_USUAL ? usual_pin[i] : wanted[i];
    for (uint32_t other = PIN_BUTTON; other <= PIN_LED; ++other)
      if (pin != PIN_NONE && in_use(i) && pin == (wanted[other] == PIN_USUAL ? usual_pin[other] : wanted[other])) return 0;
  }
  // Auto (254) and disabled (255) must be paired, not mixed.
  if(wanted[PIN_SDA]>=PIN_USUAL||wanted[PIN_SCL]>=PIN_USUAL)
    if(wanted[PIN_SDA]!=wanted[PIN_SCL])return 0;
  if(wanted[PIN_SOUND]==PIN_NONE|| (OUTPUT_DAC&&(wanted[PIN_SOUND_2]==PIN_NONE||wanted[PIN_SOUND_3]==PIN_NONE)))return 0;
  const uint32_t button=wanted[PIN_BUTTON]==PIN_USUAL?usual_pin[PIN_BUTTON]:wanted[PIN_BUTTON];
  const uint32_t led=wanted[PIN_LED]==PIN_USUAL?usual_pin[PIN_LED]:wanted[PIN_LED];
  return button==PIN_NONE||led==PIN_NONE||button!=led;
}
void pins_usual(uint8_t *usual) { for (uint32_t i = 0; i < PIN_SLOTS; ++i) usual[i] = usual_pin[i]; }
void pins_start(void) {
  Block b;
  pins_usual(board_pin);
  if (!pins_area() || flash_read(PLACE, &b, sizeof b) || !pin_block_valid(&b)) return;
  for (uint32_t i = 0; i < PIN_SLOTS; ++i) if (b.pin[i] != PIN_USUAL) board_pin[i] = b.pin[i];
#if OUTPUT_IDAC
  board_pin[PIN_SOUND]=25u;board_pin[PIN_SOUND_2]=26u;
#endif
}
int pins_save(const uint8_t *wanted) {
  Block b, old;
  if (!pins_good(wanted) || !pins_area() || flash_read(PLACE, &old, sizeof old) || !pins_owned(&old)) return 1;
  b.magic = MAGIC; b.version = VERSION;
  for (uint32_t i = 0; i < sizeof b.pin; ++i) b.pin[i] = i < PIN_SLOTS ? wanted[i] : 0;
  b.sum = crc32((const uint8_t *)&b, sizeof b - 4u);
  if (flash_change(PLACE, 0, 4096u) || flash_change(PLACE, (const uint32_t *)(const void *)&b, sizeof b) || flash_read(PLACE, &old, sizeof old)) return 1;
  for (uint32_t i = 0; i < sizeof b; ++i) if (((const uint8_t *)&b)[i] != ((const uint8_t *)&old)[i]) return 1;
  return 0;
}

static void print_pin(uint32_t slot) { print_number(board_pin[slot], 1); }
void pins_print(void) {
  print("\r\n\r\nMacro Tracker on " BOARD_NAME ", no SDK. Audio on GPIO"); print_pin(PIN_SOUND);
  if (board_pin[PIN_SOUND_2] != PIN_NONE) { print(" and "); print_pin(PIN_SOUND_2); }
#if OUTPUT_IDAC
  print(", internal DAC, left and right");
#elif OUTPUT_DAC
  print(", I2S for a DAC module");
#elif STEREO
  print(" (left), "); print_pin(PIN_RIGHT);
  if (board_pin[PIN_RIGHT_2] != PIN_NONE) { print(" and "); print_pin(PIN_RIGHT_2); }
  print(" (right)");
#endif
  print(".\r\n");
  if (board_pin[PIN_BUTTON] != PIN_NONE) {
    print("GPIO"); print_pin(PIN_BUTTON);
    if (board_pin[PIN_BUTTON] == BUTTON_PIN) print(" (BOOT)");
    print(": tap = next, hold = back, 2 taps = rain speed, 3 taps = pitch range.\r\n");
  }
  print("Keys: n next, b back, f faster rain, s slower rain, w wide pitch range, + louder, - quieter.\r\n");
}
