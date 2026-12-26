// Start-up of the ESP32-C3, S3, C6, H2 and S2 without an SDK. Espressif's second-stage bootloader has
// set up the flash and the PLL, loaded the RAM parts and calls call_start_cpu0().
// The whole program runs from RAM; only songs and constants stay in the flash.
#include "board.h"

extern void ets_update_cpu_frequency(uint32_t ticks_per_us);
extern uint32_t _bss_start, _bss_end;

// ---- Text through a RAM ring, so printing never stalls the audio: to UART0, and to the chip's own USB port ----
#define UART_FIFO   REG32(UART0_BASE)
#define UART_STATUS REG32(UART0_BASE + 0x1Cu)
#define RING 1024u
static uint8_t ring[RING];
static uint32_t ring_head, uart_tail;
#ifdef USB_SERIAL_BASE
static uint32_t usb_tail;
static void usb_pump(void) {                           // nobody may be listening, so this never waits
  uint32_t sent = 0;
  while (usb_tail != ring_head && sent < 64u && REG32(USB_SERIAL_BASE + 4u) & 1u << 1) {
    REG32(USB_SERIAL_BASE) = ring[usb_tail++ % RING];
    ++sent;
  }
  if (sent) REG32(USB_SERIAL_BASE + 4u) = 1u;          // send what is there
}
#endif
void uart_pump(void) {
  while (uart_tail != ring_head && (UART_STATUS >> 16 & 0xFFu) < 120u) UART_FIFO = ring[uart_tail++ % RING];
#ifdef USB_SERIAL_BASE
  usb_pump();
#endif
}
static void uart_putc(char c) {
  if (ring_head - uart_tail >= RING) uart_pump();
  if (ring_head - uart_tail >= RING) return;           // full: drop the character rather than the beat
  ring[ring_head++ % RING] = (uint8_t)c;
#ifdef USB_SERIAL_BASE
  if (ring_head - usb_tail > RING) usb_tail = ring_head - RING;
#endif
}
uint32_t uart_waiting(void) { return ring_head != uart_tail || (UART_STATUS >> 16 & 0xFFu); }
void print(const char *s) { for (char c; (c = *s); ++s) uart_putc(c); }
void print_number(uint32_t n, uint32_t digits) {
  char text[11];
  uint32_t i = 10;
  text[10] = 0;
  do { text[--i] = (char)('0' + n % 10u); n /= 10u; } while (i && (n || 10u - i < digits));
  print(text + i);
}

// ---- Flash ----------------------------------------------------------------------------------
// The cache shows any 64 KiB page of the flash where its table says. The songs take at most 20 pages; the 16
// at WINDOW show what is read here. No code runs from the flash, so nothing is in the way of a change.
extern uint32_t Cache_Suspend(void);                   // names from the linker script, for the cache that has the songs
extern void Cache_Resume(uint32_t), Cache_Invalidate_Addr(uint32_t, uint32_t);
#if CHIP_S2
extern int Cache_Ibus_MMU_Set(uint32_t memory, uint32_t to, uint32_t from, uint32_t page_kb, uint32_t pages, uint32_t fixed);
#endif
extern uint32_t SPI_flashchip_data[], *rom_spiflash_legacy_data;
uint32_t flash_capacity(void) {                        // 0 = unknown, or encrypted: then nothing is read as files
  uint32_t crypt = REG32(FLASH_CRYPT_FUSES) >> 18 & 7u, odd = 0;
  for (; crypt; crypt >>= 1) odd ^= crypt & 1u;
  const uint32_t *chip = FLASH_CHIP;
  if (!chip) return 0;
  const uint32_t id = chip[0], power = id & 255u, maker = id >> 16 & 255u, configured = chip[1];
  if (odd || !maker || maker == 255u || power < 20u || power > 24u) return 0;
  return configured && configured < 1u << power ? configured : 1u << power;
}
static uint32_t shown[16];                             // page + 1
static uint32_t show_page(uint32_t page) {
  const uint32_t slot = page % 16u, at = WINDOW + (slot << 16);
  uint32_t failed = 0;
  const uint32_t autoload = Cache_Suspend();
#if CHIP_S2
  failed = (uint32_t)Cache_Ibus_MMU_Set(1u << 15, at, page << 16, 64, 1, 0);
#elif CHIP_C6 || CHIP_H2
  REG32(MMU_INDEX) = WINDOW_ENTRY + slot;
  REG32(MMU_CONTENT) = 0;                              // nothing, so that no old copy stays
  REG32(MMU_INDEX) = WINDOW_ENTRY + slot;
  REG32(MMU_CONTENT) = page | MMU_VALID;
#else
  REG32(MMU_TABLE + 4u * (WINDOW_ENTRY + slot)) = MMU_NOTHING;      // so that no old copy stays
  REG32(MMU_TABLE + 4u * (WINDOW_ENTRY + slot)) = page;
#endif
  Cache_Invalidate_Addr(at, 0x10000u);
  Cache_Resume(autoload);
  return failed;
}
int flash_read(uint32_t from, void *to, uint32_t bytes) {
  if ((from | bytes | (uintptr_t)to) & 3u || from > 0x1000000u || bytes > 0x1000000u - from) return 1;
  uint32_t *out = to;
  for (; bytes; bytes -= 4u, from += 4u) {
    const uint32_t page = from >> 16, slot = page % 16u;
    if (shown[slot] != page + 1u) {
      shown[slot] = 0;
      if (show_page(page)) return 1;
      shown[slot] = page + 1u;
    }
    *out++ = REG32(WINDOW + (slot << 16) + (from & 0xFFFFu));
  }
  return 0;
}

// Writes `bytes` (a multiple of 4) from RAM, or erases the 4 KiB sector at `at` if there is no data. 0 = done.
// The bootloader has already lifted the write protection. Constants are in the flash, so none may be used here.
extern int esp_rom_spiflash_erase_sector(uint32_t sector), esp_rom_spiflash_write(uint32_t at, const uint32_t *data, int32_t bytes);
__attribute__((noinline)) int flash_change(uint32_t at, const uint32_t *data, uint32_t bytes) {
  const uint32_t autoload = Cache_Suspend();
  const int failed = data ? esp_rom_spiflash_write(at, data, (int32_t)bytes) : esp_rom_spiflash_erase_sector(at / 4096u);
  Cache_Resume(autoload);
  shown[(at >> 16) % 16u] = 0;                         // to be read again
  return failed;
}

// ---- Clock: the PLL runs already, only the CPU's divider changes -----------------------------
static void cpu_faster(void) {
#if CHIP_C6                                            // 480 MHz / 3, / 1 instead of / 2; the bus stays at 40 MHz
  REG32(PCR_CPU_FREQ) &= ~(0xFFu << 8 | 1u << 16);
#elif CHIP_H2                                          // 96 MHz, the bus a third of it
  REG32(PCR_CPU_FREQ) &= ~0xFFu;
  REG32(PCR_AHB_FREQ) = (REG32(PCR_AHB_FREQ) & ~0xFFu) | 2u;
  REG32(PCR_SYSCLK_CONF) = (REG32(PCR_SYSCLK_CONF) & ~(3u << 16)) | 1u << 16;
  REG32(PCR_BUS_UPDATE) |= 1u;
  while (REG32(PCR_BUS_UPDATE) & 1u) {}
#else                                                  // 160 MHz; bit 2 = the PLL is at 480 MHz
  REG32(CPU_PER_CONF) = (REG32(CPU_PER_CONF) & ~3u) | 1u;
#endif
  ets_update_cpu_frequency(CPU_MHZ);
}

static void stop_watchdog(uint32_t protect, uint32_t config) {
  REG32(protect) = WATCHDOG_KEY;
  REG32(config) = 0;
  REG32(protect) = 0;
}
static __attribute__((noreturn, used)) void start(void) {
  stop_watchdog(RTC_WDT_PROTECT, RTC_WDT_CONFIG);
  stop_watchdog(TIMER0_BASE + 0x64u, TIMER0_BASE + 0x48u);
  stop_watchdog(TIMER1_BASE + 0x64u, TIMER1_BASE + 0x48u);
  REG32(SUPER_WDT_PROTECT) = SUPER_WDT_KEY;            // this one cannot be stopped, but it can feed itself
  REG32(SUPER_WDT_CONFIG) |= SUPER_WDT_FEEDS_ITSELF;
  REG32(SUPER_WDT_PROTECT) = 0;
#ifdef GUARDS
  static const uint32_t guards[] = {GUARDS};           // Espressif's bootloader opens them too; without that the DMA reads nothing
  for (uint32_t i = 0; i < 3u; ++i) REG32(guards[i]) = 0;
#endif
  for (volatile uint32_t *p = &_bss_start; p < &_bss_end; ++p) *p = 0;
  while (UART_STATUS >> 16 & 0xFFu) {}                 // let the bootloader finish its last line
  cpu_faster();
#ifdef __riscv
  __asm__ volatile("csrwi 0x7E0, 1\n csrwi 0x7E1, 1"); // count cycles, always
#endif
  main_loop();
}
#ifdef __riscv
__attribute__((naked, noreturn)) void call_start_cpu0(void) {      // no interrupts, and a stack of our own
  __asm__ volatile("csrci mstatus, 8\n la sp, _stack_top\n j start");
}
#else
void __attribute__((noreturn)) call_start_cpu0(void) { start(); }
#endif

// The bootloader wants a part with code in the flash as well. This is it.
__attribute__((section(".flash_code"), used)) void unused_code(void) {}
