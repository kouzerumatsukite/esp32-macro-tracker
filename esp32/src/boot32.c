// Bare-metal ESP32 start-up, from Minespclone's platforms/nosdk32/nosdk32_boot.c (MIT, Copyright
// (c) 2026 Kouzerumatsukite), trimmed to what a music player needs. The PLL sequence is his code
// unchanged; its register values follow ESP-IDF v4.4 rtc_clk.c.
// Espressif's second-stage bootloader maps the flash, loads the RAM parts and calls call_start_cpu0().
#include <stdint.h>
#include "board.h"

#define MAIN_MHZ CPU_MHZ
extern void rom_i2c_writeReg(uint8_t block, uint8_t host_id, uint8_t reg_add, uint8_t data);
extern void ets_update_cpu_frequency_rom(uint32_t ticks_per_us);
extern void ets_delay_us(uint32_t us);
extern uint32_t _bss_start, _bss_end;

// ---- UART0 output through a RAM ring, so printing never stalls the audio ---------------------
#define UART0_FIFO_REG   REG32(0x3FF40000u)
#define UART0_STATUS_REG REG32(0x3FF4001Cu)
#define RING 1024u
static uint8_t ring[RING];
static uint32_t ring_head, ring_tail;

void uart_pump(void) {
  while (ring_tail != ring_head && ((UART0_STATUS_REG >> 16) & 0xFFu) < 120u) {
    UART0_FIFO_REG = ring[ring_tail];
    ring_tail = (ring_tail + 1u) & (RING - 1u);
  }
}
static void uart_putc(char c) {
  const uint32_t next = (ring_head + 1u) & (RING - 1u);
  if (next == ring_tail) uart_pump();
  if (next == ring_tail) return;              // full: drop the character rather than the beat
  ring[ring_head] = (uint8_t)c;
  ring_head = next;
}
uint32_t uart_waiting(void) { return ring_tail != ring_head || (UART0_STATUS_REG >> 16 & 0xFFu); }
void print(const char *s) { for (char c; (c = *s); ++s) uart_putc(c); }
void print_number(uint32_t n, uint32_t digits) {
  char text[11];
  uint32_t i = 10;
  text[10] = 0;
  do { text[--i] = (char)('0' + n % 10u); n /= 10u; } while (i && (n || 10u - i < digits));
  print(text + i);
}

// ---- CPU clock (BBPLL) ----
// Register values follow ESP-IDF v4.4 components/esp_hw_support/port/esp32/rtc_clk.c
// (rtc_clk_cpu_freq_set_config / rtc_clk_bbpll_configure / rtc_clk_cpu_freq_to_pll_mhz).
#define RTC_CNTL_OPTIONS0_REG     REG32(0x3FF48000u)
#define RTC_CNTL_CLK_CONF_REG     REG32(0x3FF48070u)
#define RTC_CNTL_REG              REG32(0x3FF4807Cu)
#define RTC_CNTL_STORE4_REG       REG32(0x3FF480B0u)   /* RTC_XTAL_FREQ_REG (bootloader) */
#define RTC_CNTL_STORE5_REG       REG32(0x3FF480B4u)   /* RTC_APB_FREQ_REG */
#define DPORT_CPU_PER_CONF_REG    REG32(0x3FF0003Cu)
#define APB_CTRL_SYSCLK_CONF_REG  REG32(0x3FF66000u)
#define APB_CTRL_XTAL_TICK_CONF_REG REG32(0x3FF66004u)
#define EFUSE_BLK0_RDATA5_REG     REG32(0x3FF5A014u)

#define RTC_CNTL_BIAS_I2C_FORCE_PD  (1u << 18)
#define RTC_CNTL_BBPLL_FORCE_PD     (1u << 10)
#define RTC_CNTL_BBPLL_I2C_FORCE_PD (1u << 8)
#define RTC_CNTL_BB_I2C_FORCE_PD    (1u << 6)
#define RTC_CNTL_SOC_CLK_SEL_S      27
#define RTC_CNTL_SOC_CLK_SEL_M      (3u << RTC_CNTL_SOC_CLK_SEL_S)
#define RTC_CNTL_SOC_CLK_SEL_XTL    0u
#define RTC_CNTL_SOC_CLK_SEL_PLL    1u
#define RTC_CNTL_DIG_DBIAS_WAK_S    11
#define RTC_CNTL_DIG_DBIAS_WAK_M    (7u << RTC_CNTL_DIG_DBIAS_WAK_S)
#define RTC_CNTL_DBIAS_1V10         4u
#define RTC_CNTL_DBIAS_1V25         7u
#define APB_CTRL_PRE_DIV_CNT_M      0x3FFu

#define I2C_BBPLL                   0x66u
#define I2C_BBPLL_HOSTID            4u
#define I2C_BBPLL_IR_CAL_DELAY      0u
#define I2C_BBPLL_IR_CAL_EXT_CAP    1u
#define I2C_BBPLL_OC_LREF           2u
#define I2C_BBPLL_OC_DIV_7_0        3u
#define I2C_BBPLL_OC_ENB_FCAL       4u
#define I2C_BBPLL_OC_DCUR           5u
#define I2C_BBPLL_BBADC_DSMP        9u
#define I2C_BBPLL_OC_ENB_VCON       10u
#define I2C_BBPLL_ENDIV5            11u
#define I2C_BBPLL_BBADC_CAL_7_0     12u

#define NOSDK32_IRAM __attribute__((section(".iram.text"), noinline))

static inline void reg_set_field(volatile uint32_t* r, uint32_t mask, uint32_t shift, uint32_t v) {
  *r = (*r & ~mask) | ((v << shift) & mask);
}

static uint32_t nosdk32_xtal_mhz(void) {
  const uint32_t v = RTC_CNTL_STORE4_REG;
  if ((v & 0xFFFFu) == ((v >> 16) & 0xFFFFu) && v != 0u && v != 0xFFFFFFFFu) return v & 0xFFFFu;
  return 40u;  // bootloader did not record it: classic DevKits use 40 MHz
}

// What the clock registers say the CPU runs at now.
static uint32_t nosdk32_cpu_mhz_from_regs(void) {
  const uint32_t sel = (RTC_CNTL_CLK_CONF_REG & RTC_CNTL_SOC_CLK_SEL_M) >> RTC_CNTL_SOC_CLK_SEL_S;
  if (sel == RTC_CNTL_SOC_CLK_SEL_PLL) {
    switch (DPORT_CPU_PER_CONF_REG & 3u) {
      case 1u: return 160u;
      case 2u: return 240u;
      default: return 80u;
    }
  }
  if (sel == RTC_CNTL_SOC_CLK_SEL_XTL) {
    return nosdk32_xtal_mhz() / ((APB_CTRL_SYSCLK_CONF_REG & APB_CTRL_PRE_DIV_CNT_M) + 1u);
  }
  return 8u;  // RC_FAST / APLL: not used by the bootloader
}

static void NOSDK32_IRAM nosdk32_set_cpu_pll(uint32_t mhz, uint32_t xtal) {
  volatile uint32_t* rtc = &RTC_CNTL_REG;
  volatile uint32_t* clk = &RTC_CNTL_CLK_CONF_REG;
  const uint32_t hp_inv = (EFUSE_BLK0_RDATA5_REG >> 22) & 3u;
  const uint32_t dbias_hp = RTC_CNTL_DBIAS_1V25 - hp_inv;   // RTC_CNTL_DBIAS_HP_VOLT
  const uint32_t dbias_pll = (mhz == 240u) ? dbias_hp : RTC_CNTL_DBIAS_1V10;

  // 1. CPU/APB to XTAL (rtc_clk_cpu_freq_to_xtal(xtal, 1))
  ets_update_cpu_frequency_rom(xtal);
  APB_CTRL_SYSCLK_CONF_REG &= ~APB_CTRL_PRE_DIV_CNT_M;
  APB_CTRL_XTAL_TICK_CONF_REG = xtal - 1u;                     // 1 MHz REF_TICK
  reg_set_field(clk, RTC_CNTL_SOC_CLK_SEL_M, RTC_CNTL_SOC_CLK_SEL_S, RTC_CNTL_SOC_CLK_SEL_XTL);
  RTC_CNTL_STORE5_REG = ((xtal * 1000000u) >> 12) | (((xtal * 1000000u) >> 12) << 16);
  reg_set_field(rtc, RTC_CNTL_DIG_DBIAS_WAK_M, RTC_CNTL_DIG_DBIAS_WAK_S, RTC_CNTL_DBIAS_1V10);
  ets_delay_us(20u);                                           // > 1 slow-clock cycle

  // 2. BBPLL power cycle + reset (rtc_clk_bbpll_disable / rtc_clk_bbpll_enable)
  RTC_CNTL_OPTIONS0_REG |= RTC_CNTL_BB_I2C_FORCE_PD | RTC_CNTL_BBPLL_FORCE_PD | RTC_CNTL_BBPLL_I2C_FORCE_PD;
  RTC_CNTL_OPTIONS0_REG &= ~(RTC_CNTL_BIAS_I2C_FORCE_PD | RTC_CNTL_BB_I2C_FORCE_PD |
                             RTC_CNTL_BBPLL_FORCE_PD | RTC_CNTL_BBPLL_I2C_FORCE_PD);
  rom_i2c_writeReg(I2C_BBPLL, I2C_BBPLL_HOSTID, I2C_BBPLL_IR_CAL_DELAY, 0x18);
  rom_i2c_writeReg(I2C_BBPLL, I2C_BBPLL_HOSTID, I2C_BBPLL_IR_CAL_EXT_CAP, 0x20);
  rom_i2c_writeReg(I2C_BBPLL, I2C_BBPLL_HOSTID, I2C_BBPLL_OC_ENB_FCAL, 0x9A);
  rom_i2c_writeReg(I2C_BBPLL, I2C_BBPLL_HOSTID, I2C_BBPLL_OC_ENB_VCON, 0x00);
  rom_i2c_writeReg(I2C_BBPLL, I2C_BBPLL_HOSTID, I2C_BBPLL_BBADC_CAL_7_0, 0x00);
  ets_delay_us(20u);

  // 3. BBPLL frequency (rtc_clk_bbpll_configure)
  uint32_t div_ref, div7_0, div10_8, lref, dcur, bw;
  if (mhz == 240u) {
    reg_set_field(rtc, RTC_CNTL_DIG_DBIAS_WAK_M, RTC_CNTL_DIG_DBIAS_WAK_S, dbias_hp);
    ets_delay_us(3u);
    if (xtal == 40u)      { div_ref = 0;  div7_0 = 28;  div10_8 = 0; lref = 0; dcur = 6; bw = 3; }
    else if (xtal == 26u) { div_ref = 12; div7_0 = 144; div10_8 = 4; lref = 1; dcur = 0; bw = 1; }
    else                  { div_ref = 11; div7_0 = 144; div10_8 = 4; lref = 1; dcur = 0; bw = 1; }  // 24 MHz
    rom_i2c_writeReg(I2C_BBPLL, I2C_BBPLL_HOSTID, I2C_BBPLL_ENDIV5, 0xC3);
    rom_i2c_writeReg(I2C_BBPLL, I2C_BBPLL_HOSTID, I2C_BBPLL_BBADC_DSMP, 0x74);
  } else {
    reg_set_field(rtc, RTC_CNTL_DIG_DBIAS_WAK_M, RTC_CNTL_DIG_DBIAS_WAK_S, RTC_CNTL_DBIAS_1V10);
    if (xtal == 40u)      { div_ref = 0;  div7_0 = 32;  div10_8 = 0; lref = 0; dcur = 6; bw = 3; }
    else if (xtal == 26u) { div_ref = 12; div7_0 = 224; div10_8 = 4; lref = 1; dcur = 0; bw = 1; }
    else                  { div_ref = 11; div7_0 = 224; div10_8 = 4; lref = 1; dcur = 0; bw = 1; }  // 24 MHz
    rom_i2c_writeReg(I2C_BBPLL, I2C_BBPLL_HOSTID, I2C_BBPLL_ENDIV5, 0x43);
    rom_i2c_writeReg(I2C_BBPLL, I2C_BBPLL_HOSTID, I2C_BBPLL_BBADC_DSMP, 0x84);
  }
  rom_i2c_writeReg(I2C_BBPLL, I2C_BBPLL_HOSTID, I2C_BBPLL_OC_LREF, (uint8_t)((lref << 7) | (div10_8 << 4) | div_ref));
  rom_i2c_writeReg(I2C_BBPLL, I2C_BBPLL_HOSTID, I2C_BBPLL_OC_DIV_7_0, (uint8_t)div7_0);
  rom_i2c_writeReg(I2C_BBPLL, I2C_BBPLL_HOSTID, I2C_BBPLL_OC_DCUR, (uint8_t)((bw << 6) | dcur));
  ets_delay_us(160u);                                          // PLL lock (DELAY_PLL_ENABLE_WITH_32K)

  // 4. CPU to PLL (rtc_clk_cpu_freq_to_pll_mhz); APB stays 80 MHz
  DPORT_CPU_PER_CONF_REG = (mhz == 240u) ? 2u : (mhz == 160u) ? 1u : 0u;
  reg_set_field(rtc, RTC_CNTL_DIG_DBIAS_WAK_M, RTC_CNTL_DIG_DBIAS_WAK_S, dbias_pll);
  reg_set_field(clk, RTC_CNTL_SOC_CLK_SEL_M, RTC_CNTL_SOC_CLK_SEL_S, RTC_CNTL_SOC_CLK_SEL_PLL);
  RTC_CNTL_STORE5_REG = (80000000u >> 12) | ((80000000u >> 12) << 16);
  ets_update_cpu_frequency_rom(mhz);
  ets_delay_us(20u);
}

// ---- Flash ----------------------------------------------------------------------------------
// The cache shows any 64 KiB page of the flash where it is told to. Songs and constants begin at
// 0x3F400000 and take at most 20 pages (1.25 MiB); the last 16 of the 64 show what is read here.
#define WINDOW 0x3F700000u
extern void Cache_Read_Disable_rom(int cpu), Cache_Flush_rom(int cpu), Cache_Read_Enable_rom(int cpu);
extern unsigned int cache_flash_mmu_set_rom(int cpu, int process, unsigned int to, unsigned int from, int page_kb, int pages);
static uint32_t shown[16];                             // page + 1
static NOSDK32_IRAM unsigned int show_page(uint32_t page) {   // the program itself runs through the cache
  uint32_t level;
  __asm__ volatile("rsil %0, 15" : "=a"(level));
  Cache_Read_Disable_rom(0);
  Cache_Flush_rom(0);
  const unsigned int failed = cache_flash_mmu_set_rom(0, 0, WINDOW + (page % 16u << 16), page << 16, 64, 1);
  Cache_Read_Enable_rom(0);
  __asm__ volatile("wsr.ps %0\n rsync" :: "a"(level));
  return failed;
}
// ESP-IDF ROM table: first field is device_id (capacity in low byte; manufacturer high), second chip_size.
extern uint32_t g_rom_flashchip[];
uint32_t flash_capacity(void) {
  uint32_t crypt=(REG32(0x3FF5A000u)>>20)&127u,parity=0;
  while(crypt){parity^=crypt&1u;crypt>>=1;}if(parity)return 0; // encrypted flash: unsupported, no FS accesses
  const uint32_t id=g_rom_flashchip[0], exp=id&255u, manufacturer=id>>16&255u, configured=g_rom_flashchip[1];
  if(!manufacturer||manufacturer==255u||exp<20u||exp>24u)return 0;
  const uint32_t measured=1u<<exp;
  return configured && configured<measured ? configured : measured;
}
int flash_read(uint32_t from, void *to, uint32_t bytes) {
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
// The bootloader has already lifted the write protection. The program runs through the cache, so it waits here.
// The ROM can erase, but its esp_rom_spiflash_write() may put the data in the SPI registers and then read the flash's
// status through the first of them: 4 of every 32 bytes are lost. ESP-IDF has a corrected copy, and this is ours.
extern int esp_rom_spiflash_erase_sector(uint32_t sector), esp_rom_spiflash_wait_idle(uint32_t *flash_chip);
#define SPI1_CMD    REG32(0x3FF42000u)
#define SPI1_ADDR   REG32(0x3FF42004u)
#define SPI1_STATUS REG32(0x3FF42010u)
#define SPI1_DATA   (&REG32(0x3FF42080u))
static NOSDK32_IRAM void spi1_do(uint32_t command) { SPI1_CMD = command; while (SPI1_CMD) {} }
static NOSDK32_IRAM int flash_program(uint32_t at, const uint32_t *data, uint32_t bytes) {
  while (bytes) {
    uint32_t n = 32u - at % 32u;                       // never across a page of the flash
    if (n > bytes) n = bytes;
    if (esp_rom_spiflash_wait_idle(g_rom_flashchip)) return 1;
    spi1_do(1u << 30);                                 // write enable
    uint32_t tries = 0;
    do { SPI1_STATUS = 0; spi1_do(1u << 27); } while (!(SPI1_STATUS & 2u) && ++tries < 1000u);
    if (tries == 1000u) return 1;
    SPI1_ADDR = at | n << 24;
    for (uint32_t i = 0; i < n / 4u; ++i) SPI1_DATA[i] = *data++;
    spi1_do(1u << 25);                                 // program
    at += n; bytes -= n;
  }
  return esp_rom_spiflash_wait_idle(g_rom_flashchip);
}
NOSDK32_IRAM int flash_change(uint32_t at, const uint32_t *data, uint32_t bytes) {
  uint32_t level;
  __asm__ volatile("rsil %0, 15" : "=a"(level));
  Cache_Read_Disable_rom(0);
  const int failed = data ? flash_program(at, data, bytes) : esp_rom_spiflash_erase_sector(at / 4096u);
  Cache_Flush_rom(0);
  Cache_Read_Enable_rom(0);
  __asm__ volatile("wsr.ps %0\n rsync" :: "a"(level));
  return failed;
}

static void unlock_and_stop(uint32_t protect, uint32_t config) {
  REG32(protect) = 0x50D83AA1u;
  REG32(config) = 0;
  REG32(protect) = 0;
}

void __attribute__((noreturn)) call_start_cpu0(void) {
  unlock_and_stop(0x3FF480A4u, 0x3FF4808Cu);  // RTC watchdog
  unlock_and_stop(0x3FF5F064u, 0x3FF5F048u);  // timer group 0
  unlock_and_stop(0x3FF60064u, 0x3FF60048u);  // timer group 1
  for (uint32_t *p = &_bss_start; p < &_bss_end; ++p) *p = 0;

  const uint32_t xtal = nosdk32_xtal_mhz();
  if (nosdk32_cpu_mhz_from_regs() != MAIN_MHZ && (xtal == 40u || xtal == 26u || xtal == 24u)) {
    while ((UART0_STATUS_REG >> 16) & 0xFFu) {}   // let the bootloader finish its last line
    ets_delay_us(200u);
    nosdk32_set_cpu_pll(MAIN_MHZ, xtal);
  }
  main_loop();
}
