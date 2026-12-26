// Runs the player's sound start-up on a PC against pretended registers, and compares what is in them afterwards,
// and the addresses in chips.h, with ESP-IDF's register headers. Started by registers.mjs, once for each chip and output.
#include <stdint.h>
#include <stdio.h>
#include "board.h"
#include "soc/soc.h"
#include "soc/soc_caps.h"
#include "soc/i2s_reg.h"
#include "soc/gpio_reg.h"
#include "soc/gpio_sig_map.h"
#include "soc/io_mux_reg.h"
#include "soc/uart_reg.h"
#include "soc/timer_group_reg.h"
#include "soc/system_reg.h"
#include "soc/efuse_reg.h"
#if CHIP_C6 || CHIP_H2
#include "soc/pcr_reg.h"
#include "soc/lp_wdt_reg.h"
#include "soc/hp_apm_reg.h"
#include "soc/lp_apm_reg.h"
#include "soc/lp_apm0_reg.h"
#include "soc/spi_mem_reg.h"
#else
#include "soc/rtc_cntl_reg.h"
#include "soc/ext_mem_defs.h"
#endif
#if !CHIP_S2
#include "soc/gdma_reg.h"
#include "soc/gdma_channel.h"
#include "soc/usb_serial_jtag_reg.h"
#endif
#if CHIP_S2                     // other names for the same
#define SYSTEM_CPU_PER_CONF_REG  DPORT_CPU_PER_CONF_REG
#define SYSTEM_CPUPERIOD_SEL_S   DPORT_CPUPERIOD_SEL_S
#define SYSTEM_PERIP_CLK_EN0_REG DPORT_PERIP_CLK_EN0_REG
#define SYSTEM_PERIP_RST_EN0_REG DPORT_PERIP_RST_EN0_REG
#define SYSTEM_I2S0_CLK_EN       DPORT_I2S0_CLK_EN
#endif

static struct { uint32_t address, value; } bank[256];
static uint32_t used, wrong, checked, handed_over, time_now;
uint32_t oled_sda, oled_scl, oled_kind;
uint8_t board_pin[PIN_SLOTS] = {AUDIO_PIN, AUDIO_PIN_2, AUDIO_PIN_3, RIGHT_PIN, RIGHT_PIN_2};
uint32_t cycles(void) { return time_now += 100u; }
#if CHIP_S2
#define TX_CONF_ADDRESS 0u
#elif CHIP_H2
#define TX_CONF_ADDRESS I2S_TX_CONF_REG
#else
#define TX_CONF_ADDRESS I2S_TX_CONF_REG(0)
#endif
volatile uint32_t *test_register(uint32_t address) {
  uint32_t i = 0;
  while (i < used && bank[i].address != address) ++i;
  if (i == used) bank[used++].address = address;
#if !CHIP_S2
  if ((address == TX_CONF_ADDRESS || (CHIP_S3 && address == TX_CONF_ADDRESS + 0x1E000u)) && bank[i].value & I2S_TX_UPDATE) { bank[i].value &= ~I2S_TX_UPDATE; ++handed_over; }
#endif
  return &bank[i].value;
}
static void same(const char *what, uint32_t have, uint32_t want) {
  ++checked;
  if (have != want) { ++wrong; printf("  %s: %s is 0x%X, the headers say 0x%X\n", CHIP_NAME, what, have, want); }
}
#define SAME(have, want) same(#have, (uint32_t)(have), (uint32_t)(want))
#define HOLDS(reg, want) same(#reg, *test_register((uint32_t)(reg)), (uint32_t)(want))
#define F(field, value) ((uint32_t)(value) << field##_S)

#if CHIP_S2
#include "../src/audio32.c"
#else
#include "../src/audio_chips.c"
#endif

int main(void) {
  // Addresses
  SAME(GPIO_BASE, DR_REG_GPIO_BASE); SAME(IO_MUX_BASE + 4u, IO_MUX_GPIO0_REG); SAME(UART0_BASE + 0x1Cu, UART_STATUS_REG(0)); SAME(UART0_BASE, UART_FIFO_REG(0));
  SAME(GPIO_BASE + 0x08u, GPIO_OUT_W1TS_REG); SAME(GPIO_BASE + 0x0Cu, GPIO_OUT_W1TC_REG); SAME(GPIO_BASE + 0x24u, GPIO_ENABLE_W1TS_REG); SAME(GPIO_BASE + 0x28u, GPIO_ENABLE_W1TC_REG); SAME(GPIO_BASE + 0x3Cu, GPIO_IN_REG);
#if MANY_PINS
  SAME(GPIO_BASE + 0x14u, GPIO_OUT1_W1TS_REG); SAME(GPIO_BASE + 0x18u, GPIO_OUT1_W1TC_REG); SAME(GPIO_BASE + 0x30u, GPIO_ENABLE1_W1TS_REG); SAME(GPIO_BASE + 0x34u, GPIO_ENABLE1_W1TC_REG); SAME(GPIO_BASE + 0x40u, GPIO_IN1_REG);
#endif
  SAME(GPIO_BASE + 0x74u, GPIO_PIN0_REG); SAME(GPIO_BASE + 0x554u, GPIO_FUNC0_OUT_SEL_CFG_REG);
  SAME(SIGNAL_GPIO, SIG_GPIO_OUT_IDX); SAME(SIGNAL_INVERTED, GPIO_FUNC0_OUT_INV_SEL); SAME(SIGNAL_KEEP_ENABLE, GPIO_FUNC0_OEN_SEL);
  SAME((PINS_USABLE & ~(uint64_t)SOC_GPIO_VALID_OUTPUT_GPIO_MASK) != 0, 0);
  SAME(PULL_UP, FUN_PU); SAME(DRIVE_STRONG, 3u << FUN_DRV_S); SAME(1u << 12 | 1u << 9, (uint32_t)PIN_FUNC_GPIO << MCU_SEL_S | FUN_IE);
  SAME(UART_TXFIFO_CNT_S, 16); SAME(UART_RXFIFO_CNT_S, 0);
  SAME(TIMER0_BASE + 0x48u, TIMG_WDTCONFIG0_REG(0)); SAME(TIMER0_BASE + 0x64u, TIMG_WDTWPROTECT_REG(0)); SAME(TIMER1_BASE + 0x48u, TIMG_WDTCONFIG0_REG(1)); SAME(TIMER1_BASE + 0x64u, TIMG_WDTWPROTECT_REG(1));
#if CHIP_C6 || CHIP_H2
  SAME(RTC_WDT_CONFIG, LP_WDT_CONFIG0_REG); SAME(RTC_WDT_PROTECT, LP_WDT_WPROTECT_REG); SAME(SUPER_WDT_CONFIG, LP_WDT_SWD_CONFIG_REG); SAME(SUPER_WDT_PROTECT, LP_WDT_SWD_WPROTECT_REG);
  SAME(SUPER_WDT_FEEDS_ITSELF, LP_WDT_SWD_AUTO_FEED_EN);
  const uint32_t guards[] = {GUARDS};
  SAME(guards[0], HP_APM_FUNC_CTRL_REG); SAME(guards[1], LP_APM0_FUNC_CTRL_REG); SAME(guards[2], LP_APM_FUNC_CTRL_REG);
  SAME(MMU_INDEX, SPI_MEM_MMU_ITEM_INDEX_REG(0)); SAME(MMU_CONTENT, SPI_MEM_MMU_ITEM_CONTENT_REG(0));
  SAME(PCR_SYSCLK_CONF, PCR_SYSCLK_CONF_REG); SAME(PCR_CPU_FREQ, PCR_CPU_FREQ_CONF_REG); SAME(PCR_AHB_FREQ, PCR_AHB_FREQ_CONF_REG); SAME(PCR_SOC_CLK_SEL_S, 16);
#if CHIP_H2
  SAME(PCR_BUS_UPDATE, PCR_BUS_CLK_UPDATE_REG); SAME(PCR_CPU_DIV_NUM_S, 0); SAME(PCR_AHB_DIV_NUM_S, 0);
#else
  SAME(PCR_CPU_HS_DIV_NUM_S, 8); SAME(PCR_CPU_HS_120M_FORCE_S, 16);
#endif
#else
  SAME(RTC_WDT_CONFIG, RTC_CNTL_WDTCONFIG0_REG); SAME(RTC_WDT_PROTECT, RTC_CNTL_WDTWPROTECT_REG); SAME(SUPER_WDT_CONFIG, RTC_CNTL_SWD_CONF_REG); SAME(SUPER_WDT_PROTECT, RTC_CNTL_SWD_WPROTECT_REG);
  SAME(SUPER_WDT_FEEDS_ITSELF, RTC_CNTL_SWD_AUTO_FEED_EN);
  SAME(CPU_PER_CONF, SYSTEM_CPU_PER_CONF_REG); SAME(SYSTEM_CPUPERIOD_SEL_S, 0);
#if !CHIP_S2
  SAME(MMU_TABLE, DR_REG_MMU_TABLE); SAME(MMU_NOTHING, MMU_INVALID);
#endif
#endif
#if !CHIP_S2
  SAME(USB_SERIAL_BASE, USB_SERIAL_JTAG_EP1_REG); SAME(USB_SERIAL_BASE + 4u, USB_SERIAL_JTAG_EP1_CONF_REG);
  SAME(USB_SERIAL_JTAG_WR_DONE_S, 0); SAME(USB_SERIAL_JTAG_SERIAL_IN_EP_DATA_FREE_S, 1); SAME(USB_SERIAL_JTAG_SERIAL_OUT_EP_DATA_AVAIL_S, 2);
#endif

  SAME(FLASH_CRYPT_FUSES, EFUSE_RD_REPEAT_DATA1_REG); SAME(EFUSE_SPI_BOOT_CRYPT_CNT_S, 18); SAME(EFUSE_SPI_BOOT_CRYPT_CNT, 7);

  audio_start();
  // The I2S block: left and right are 32 bits each in the bit stream, 16 for a DAC.
  const uint32_t bits = OUTPUT_DAC ? 16u : 32u;
#if CHIP_S2
  HOLDS(SYSTEM_PERIP_CLK_EN0_REG, SYSTEM_I2S0_CLK_EN); HOLDS(SYSTEM_PERIP_RST_EN0_REG, 0);
  HOLDS(I2S_CLKM_CONF_REG(0), F(I2S_CLK_SEL, 2) | I2S_CLK_EN | F(I2S_CLKM_DIV_A, 1) | F(I2S_CLKM_DIV_NUM, I2S_DIV1));
  HOLDS(I2S_SAMPLE_RATE_CONF_REG(0), F(I2S_TX_BITS_MOD, bits) | F(I2S_RX_BITS_MOD, bits) | F(I2S_TX_BCK_DIV_NUM, I2S_DIV2) | F(I2S_RX_BCK_DIV_NUM, I2S_DIV2));
  SAME(SIGNAL_I2S0_BCK, I2S0O_BCK_OUT_IDX); SAME(SIGNAL_I2S0_WS, I2S0O_WS_OUT_IDX); SAME(SIGNAL_I2S0_DATA, I2S0O_DATA_OUT23_IDX);
  const uint32_t conf = *test_register(I2S_CONF_REG(0)), fifo = *test_register(I2S_FIFO_CONF_REG(0)), link = *test_register(I2S_OUT_LINK_REG(0));
  SAME(conf & (I2S_TX_START | I2S_TX_RESET | I2S_TX_FIFO_RESET | I2S_TX_SLAVE_MOD), I2S_TX_START); SAME(conf & I2S_TX_MSB_SHIFT, I2S_TX_MSB_SHIFT);   // one bit late, in a bit stream too: there it does not matter
  SAME(fifo & I2S_DSCR_EN, I2S_DSCR_EN); SAME(fifo & I2S_TX_FIFO_MOD_FORCE_EN, I2S_TX_FIFO_MOD_FORCE_EN); SAME(fifo >> I2S_TX_FIFO_MOD_S & 7u, OUTPUT_DAC ? 0u : 2u);
  SAME(link & (I2S_OUTLINK_START | I2S_OUTLINK_STOP), I2S_OUTLINK_START); SAME(link & I2S_OUTLINK_ADDR, (uint32_t)(uintptr_t)chain & I2S_OUTLINK_ADDR);
  HOLDS(I2S_CONF1_REG(0), I2S_TX_PCM_BYPASS); HOLDS(I2S_CONF2_REG(0), 0);
  SAME(REG32(I2S_PD_CONF_REG(0)) & (I2S_FIFO_FORCE_PU | I2S_FIFO_FORCE_PD), I2S_FIFO_FORCE_PU);
#else
  for (uint32_t block = 0; block < BLOCKS; ++block) {
#if CHIP_H2
#define AT(reg) (reg)
    HOLDS(I2S_TX_CONF1_REG, F(I2S_TX_TDM_CHAN_BITS, bits - 1u) | F(I2S_TX_HALF_SAMPLE_BITS, bits - 1u) | F(I2S_TX_BITS_MOD, bits - 1u) | F(I2S_TX_TDM_WS_WIDTH, bits - 1u));
    HOLDS(I2S_TX_CONF_REG, I2S_TX_TDM_EN | I2S_TX_LEFT_ALIGN | I2S_TX_PCM_BYPASS | F(I2S_TX_BCK_DIV_NUM, I2S_DIV2 - 1u) | F(I2S_TX_MSB_SHIFT, OUTPUT_DAC) | I2S_TX_START);
#else
#define AT(reg) (reg(block))
    HOLDS(I2S_TX_CONF1_REG(block), F(I2S_TX_MSB_SHIFT, OUTPUT_DAC) | F(I2S_TX_TDM_CHAN_BITS, bits - 1u) | F(I2S_TX_HALF_SAMPLE_BITS, bits - 1u) | F(I2S_TX_BITS_MOD, bits - 1u) | F(I2S_TX_BCK_DIV_NUM, I2S_DIV2 - 1u) | F(I2S_TX_TDM_WS_WIDTH, bits - 1u));
    HOLDS(I2S_TX_CONF_REG(block), I2S_TX_TDM_EN | I2S_TX_LEFT_ALIGN | I2S_TX_PCM_BYPASS | I2S_TX_START);
#endif
    HOLDS(AT(I2S_TX_TDM_CTRL_REG), F(I2S_TX_TDM_TOT_CHAN_NUM, 1) | I2S_TX_TDM_CHAN0_EN | I2S_TX_TDM_CHAN1_EN);
    HOLDS(AT(I2S_TX_PCM2PDM_CONF_REG), 0); HOLDS(AT(I2S_TX_TIMING_REG), 0); HOLDS(AT(I2S_INT_ENA_REG), 0);
#if CHIP_C6 || CHIP_H2
    HOLDS(AT(I2S_TX_CLKM_CONF_REG), I2S_CLK_EN);
    HOLDS(PCR_I2S_CONF_REG, PCR_I2S_CLK_EN); HOLDS(PCR_GDMA_CONF_REG, PCR_GDMA_CLK_EN);
    HOLDS(PCR_I2S_TX_CLKM_CONF_REG, PCR_I2S_TX_CLKM_EN | F(PCR_I2S_TX_CLKM_SEL, 2) | F(PCR_I2S_TX_CLKM_DIV_NUM, I2S_DIV1)); HOLDS(PCR_I2S_TX_CLKM_DIV_CONF_REG, 0);
#else
    HOLDS(AT(I2S_TX_CLKM_CONF_REG), I2S_CLK_EN | F(I2S_TX_CLK_SEL, 2) | I2S_TX_CLK_ACTIVE | F(I2S_TX_CLKM_DIV_NUM, I2S_DIV1)); HOLDS(AT(I2S_TX_CLKM_DIV_CONF_REG), 0);
    HOLDS(SYSTEM_PERIP_CLK_EN0_REG, SYSTEM_I2S0_CLK_EN | (BLOCKS == 2u ? SYSTEM_I2S1_CLK_EN : 0)); HOLDS(SYSTEM_PERIP_RST_EN0_REG, 0);
    HOLDS(SYSTEM_PERIP_CLK_EN1_REG, SYSTEM_DMA_CLK_EN); HOLDS(SYSTEM_PERIP_RST_EN1_REG, 0);
#endif
    // The DMA channel that feeds it. ESP-IDF calls the registers DMA_ on the C3 and GDMA_ on the others.
#if CHIP_C3
#define G(name) DMA_##name
#else
#define G(name) GDMA_##name
#endif
    const uint32_t channel = block * (G(OUT_CONF0_CH1_REG) - G(OUT_CONF0_CH0_REG));
    HOLDS(G(MISC_CONF_REG), G(CLK_EN)); HOLDS(G(OUT_CONF0_CH0_REG) + channel, G(OUT_EOF_MODE_CH0)); HOLDS(G(OUT_CONF1_CH0_REG) + channel, 0);
    HOLDS(G(OUT_PRI_CH0_REG) + channel, 5); HOLDS(G(OUT_LINK_CH0_REG) + channel, G(OUTLINK_START_CH0) | ((uint32_t)(uintptr_t)chain[block] & G(OUTLINK_ADDR_CH0)));
    HOLDS(G(OUT_PERI_SEL_CH0_REG) + channel, block ? SOC_GDMA_TRIG_PERIPH_I2S0 + 1 : SOC_GDMA_TRIG_PERIPH_I2S0);
    SAME(DMA_OUT(block) + DMA_EOF_DESCRIPTOR, G(OUT_EOF_DES_ADDR_CH0_REG) + channel);
  }
  SAME(handed_over, BLOCKS);
#if CHIP_S3
  SAME(I2S1_BASE, REG_I2S_BASE(1)); SAME(SIGNAL_I2S0_BCK, I2S0O_BCK_OUT_IDX); SAME(SIGNAL_I2S0_WS, I2S0O_WS_OUT_IDX); SAME(SIGNAL_I2S0_DATA, I2S0O_SD_OUT_IDX); SAME(SIGNAL_I2S1_DATA, I2S1O_SD_OUT_IDX);
#else
  SAME(SIGNAL_I2S0_BCK, I2SO_BCK_OUT_IDX); SAME(SIGNAL_I2S0_WS, I2SO_WS_OUT_IDX); SAME(SIGNAL_I2S0_DATA, I2SO_SD_OUT_IDX);
#endif
#endif
  printf("%s %s: %u numbers compared, %u wrong\n", CHIP_NAME, OUTPUT_DAC ? "I2S module" : STEREO ? "stereo" : "two pins", checked, wrong);
  return wrong != 0;
}
