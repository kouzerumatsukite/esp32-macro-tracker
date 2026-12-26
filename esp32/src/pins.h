// The pins in use. The build has usual ones (AUDIO_PIN and so on); a small block in the flash can name others, so
// the same firmware fits a board that is already soldered. dist/board-pins.mjs writes the block into a firmware file,
// link.c on a running board. Included by board32.h and board_chips.h.
#pragma once
enum {PIN_SOUND, PIN_SOUND_2, PIN_SOUND_3, PIN_RIGHT, PIN_RIGHT_2, PIN_BUTTON, PIN_LED, PIN_LED_ON, PIN_SDA, PIN_SCL, PIN_SLOTS};
#define PIN_NONE 255u                                  // nothing there
#define PIN_USUAL 254u                                 // in the block: as the build says. In board_pin only for the OLED: look for it
extern uint8_t board_pin[PIN_SLOTS];
void pins_start(void);                                 // before everything that uses a pin
void pins_print(void);
uint32_t pins_good(const uint8_t *wanted);             // usable on this chip, and no pin twice?
int pins_save(const uint8_t *wanted);                  // for the next start; 0 = done
void pins_usual(uint8_t *usual);
void board_restart(void);                              // in the ROM
uint32_t crc32(const uint8_t *p, uint32_t n);

extern uint32_t oled_sda, oled_scl, oled_kind;         // some boards have the OLED on the pins of the button and the LED
#define OLED_HAS(pin) (oled_kind && (oled_sda == (pin) || oled_scl == (pin)))
static inline void board_start(void) {
  const uint32_t button = board_pin[PIN_BUTTON], led = board_pin[PIN_LED];
  if (button != PIN_NONE) { GPIO_RELEASE(button); pin_connect(button, SIGNAL_GPIO, PULL_UP); }
  if (led == PIN_NONE) return;
  pin_connect(led, SIGNAL_GPIO, 0);
  if (board_pin[PIN_LED_ON]) GPIO_OUT_CLEAR(led); else GPIO_OUT_SET(led);
  GPIO_DRIVE(led);
}
#define BUTTON_LOST OLED_HAS(board_pin[PIN_BUTTON])
static inline uint32_t board_button(void) { return board_pin[PIN_BUTTON] != PIN_NONE && !BUTTON_LOST && !GPIO_LEVEL(board_pin[PIN_BUTTON]); }
static inline void board_led(uint32_t on) {
  const uint32_t led = board_pin[PIN_LED];
  if (led == PIN_NONE || OLED_HAS(led)) return;
  if (on == board_pin[PIN_LED_ON]) GPIO_OUT_SET(led); else GPIO_OUT_CLEAR(led);
}
static inline void sound_pin(uint32_t slot, uint32_t signal, uint32_t mux_bits) {
  const uint32_t pin = board_pin[slot];
  if (pin == PIN_NONE) return;
  GPIO_DRIVE(pin);
  pin_connect(pin, signal | SIGNAL_KEEP_ENABLE, mux_bits);
}
