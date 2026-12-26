// What differs between the newer ESP32 chips: addresses, bits and the usual pins, from ESP-IDF v5.1 components/soc.
// esp32/tests/registers.mjs compares these numbers with those headers. The classic ESP32 has board32.h.
#pragma once
#ifndef CHIP_C3
#define CHIP_C3 0
#endif
#ifndef CHIP_S3
#define CHIP_S3 0
#endif
#ifndef CHIP_C6
#define CHIP_C6 0
#endif
#ifndef CHIP_H2
#define CHIP_H2 0
#endif
#ifndef CHIP_S2
#define CHIP_S2 0
#endif

// ---- Pins -----------------------------------------------------------------------------------
// OLED_PINS: SDA and SCL of common boards, tried in this order.
#if CHIP_C3
#define CHIP_NAME "ESP32-C3"
#define PINS_USABLE 0x3007FFull  // not the flash and USB (18, 19)
#define PINS_AUDIO 3, 4, 10
#define BUTTON_PIN 9
#define PIN_OF_LED 8                       // SuperMini
#define LED_LIT 0
#define OLED_PINS {5, 6}, {8, 9}, {6, 7}, {8, 10}       // board with a 0.42" OLED, SuperMini and DevKit, XIAO, Lolin C3 mini
#elif CHIP_S3
#define CHIP_NAME "ESP32-S3"
#define PINS_USABLE 0x19FFE0027FFFFull  // not the flash, USB (19, 20), 45 and 46 (read at power-up)
#define PINS_AUDIO 1, 2, 4
#define PINS_RIGHT 4, 7
#define BUTTON_PIN 0
#define PIN_OF_LED 21                      // XIAO
#define LED_LIT 0
#define OLED_PINS {8, 9}, {5, 6}           // DevKit and SuperMini, XIAO
#elif CHIP_C6
#define CHIP_NAME "ESP32-C6"
#define PINS_USABLE 0xFF8FFFull  // not the flash and USB (12, 13)
#define PINS_AUDIO 1, 2, 18
#define BUTTON_PIN 9
#define PIN_OF_LED 15                      // SuperMini
#define LED_LIT 1
#define OLED_PINS {23, 22}, {22, 23}, {6, 7}            // DevKit, XIAO, the low-power I2C pins
#elif CHIP_H2
#define CHIP_NAME "ESP32-H2"
#define PINS_USABLE 0x3C07F3Full  // not the flash and USB (26, 27)
#define PINS_AUDIO 4, 5, 10
#define BUTTON_PIN 9
#define PIN_OF_LED 13
#define LED_LIT 1
#define OLED_PINS {12, 22}                 // DevKit
#elif CHIP_S2
#define CHIP_NAME "ESP32-S2"
#define PINS_USABLE 0x1FFE0027FFFFull  // not the flash, USB (19, 20), 45 and 46 (read at power-up)
#define PINS_AUDIO 3, 5, 7
#define BUTTON_PIN 0
#define PIN_OF_LED 15                      // Lolin S2 mini
#define LED_LIT 1
#define OLED_PINS {33, 35}, {8, 9}         // Lolin S2 mini, DevKit
#else
#error "no such chip"
#endif

// ---- Addresses ------------------------------------------------------------------------------
#if CHIP_S2
#define GPIO_BASE        0x3F404000u
#define IO_MUX_BASE      0x3F409000u
#define UART0_BASE       0x3F400000u
#define TIMER0_BASE      0x3F41F000u
#define TIMER1_BASE      0x3F420000u
#define I2S0_BASE        0x3F40F000u
#elif CHIP_C6 || CHIP_H2
#define GPIO_BASE        0x60091000u
#define IO_MUX_BASE      0x60090000u
#define UART0_BASE       0x60000000u
#define USB_SERIAL_BASE  0x6000F000u
#define DMA_BASE         0x60080000u
#define PCR_BASE         0x60096000u
#if CHIP_C6
#define TIMER0_BASE      0x60008000u
#define TIMER1_BASE      0x60009000u
#define I2S0_BASE        0x6000C000u
#else
#define TIMER0_BASE      0x60009000u
#define TIMER1_BASE      0x6000A000u
#define I2S0_BASE        0x6000D000u
#endif
#else
#define GPIO_BASE        0x60004000u
#define IO_MUX_BASE      0x60009000u
#define UART0_BASE       0x60000000u
#define TIMER0_BASE      0x6001F000u
#define TIMER1_BASE      0x60020000u
#define DMA_BASE         0x6003F000u
#if CHIP_C3
#define USB_SERIAL_BASE  0x60043000u
#define I2S0_BASE        0x6002D000u
#else
#define USB_SERIAL_BASE  0x60038000u
#define I2S0_BASE        0x6000F000u
#define I2S1_BASE        0x6002D000u
#endif
#endif

// ---- GPIO matrix ----------------------------------------------------------------------------
#if CHIP_S2 || CHIP_S3
#define MANY_PINS 1                        // more than 32
#define SIGNAL_GPIO           256u         // plain GPIO
#define SIGNAL_INVERTED       (1u << 9)
#define SIGNAL_KEEP_ENABLE    (1u << 10)   // the peripheral may not switch the pin off
#else
#define MANY_PINS 0
#define SIGNAL_GPIO           128u
#define SIGNAL_INVERTED       (1u << 8)
#define SIGNAL_KEEP_ENABLE    (1u << 9)
#endif
#if CHIP_S2
#define SIGNAL_I2S0_BCK 23u
#define SIGNAL_I2S0_WS 25u
#define SIGNAL_I2S0_DATA 166u
#elif CHIP_S3
#define SIGNAL_I2S0_BCK 22u
#define SIGNAL_I2S0_WS 24u
#define SIGNAL_I2S0_DATA 25u
#define SIGNAL_I2S1_DATA 30u
#else
#define SIGNAL_I2S0_BCK 13u
#define SIGNAL_I2S0_WS 14u
#define SIGNAL_I2S0_DATA 15u
#endif

// ---- Watchdogs ------------------------------------------------------------------------------
#define WATCHDOG_KEY 0x50D83AA1u
#if CHIP_C6 || CHIP_H2
#define RTC_WDT_CONFIG   0x600B1C00u
#define RTC_WDT_PROTECT  (CHIP_C6 ? 0x600B1C18u : 0x600B1C1Cu)
#define SUPER_WDT_CONFIG  (CHIP_C6 ? 0x600B1C1Cu : 0x600B1C20u)
#define SUPER_WDT_PROTECT (CHIP_C6 ? 0x600B1C20u : 0x600B1C24u)
#define SUPER_WDT_KEY    0x50D83AA1u
#define SUPER_WDT_FEEDS_ITSELF (1u << 18)
// The guards that keep everything but the CPU out of the memory until somebody opens them. 0 = open.
#define GUARDS 0x600990C4u, 0x600998C4u, 0x600B38C4u
#else
#define RTC_WDT_CONFIG   (CHIP_C3 ? 0x60008090u : CHIP_S3 ? 0x60008098u : 0x3F408094u)
#define RTC_WDT_PROTECT  (CHIP_C3 ? 0x600080A8u : CHIP_S3 ? 0x600080B0u : 0x3F4080ACu)
#define SUPER_WDT_CONFIG  (CHIP_C3 ? 0x600080ACu : CHIP_S3 ? 0x600080B4u : 0x3F4080B0u)
#define SUPER_WDT_PROTECT (CHIP_C3 ? 0x600080B0u : CHIP_S3 ? 0x600080B8u : 0x3F4080B4u)
#define SUPER_WDT_KEY    0x8F1D312Au
#define SUPER_WDT_FEEDS_ITSELF (1u << 31)
#endif

// ---- Clocks ---------------------------------------------------------------------------------
#if CHIP_H2
#define CPU_MHZ 96u
#else
#define CPU_MHZ 160u                       // 240 on S2 and S3 would need another core voltage
#endif
#if CHIP_C6 || CHIP_H2
#define PCR_SYSCLK_CONF  (PCR_BASE + (CHIP_C6 ? 0x110u : 0x10Cu))
#define PCR_CPU_FREQ     (PCR_BASE + (CHIP_C6 ? 0x118u : 0x114u))
#define PCR_AHB_FREQ     (PCR_BASE + (CHIP_C6 ? 0x11Cu : 0x118u))
#define PCR_BUS_UPDATE   (PCR_BASE + 0x148u)            // H2
#define PCR_I2S_CONF     (PCR_BASE + 0x6Cu)
#define PCR_I2S_TX_CLKM  (PCR_BASE + 0x70u)
#define PCR_I2S_TX_DIV   (PCR_BASE + 0x74u)
#define PCR_DMA_CONF     (PCR_BASE + (CHIP_C6 ? 0xBCu : 0xB8u))
#else
#define CPU_PER_CONF     (CHIP_C3 ? 0x600C0008u : CHIP_S3 ? 0x600C0010u : 0x3F4C0018u)
#define PERIP_CLK_EN0    (CHIP_C3 ? 0x600C0010u : CHIP_S3 ? 0x600C0018u : 0x3F4C0040u)
#define PERIP_RST_EN0    (CHIP_C3 ? 0x600C0018u : CHIP_S3 ? 0x600C0020u : 0x3F4C0048u)
#define PERIP_CLK_EN1    (CHIP_C3 ? 0x600C0014u : 0x600C001Cu)          // C3, S3: bit 6 = DMA
#define PERIP_RST_EN1    (CHIP_C3 ? 0x600C001Cu : 0x600C0024u)
#endif
// The sound: I2S_CLOCK / DIV1 / DIV2 is the bit clock, 64 bits are one sample.
#if CHIP_H2
#define I2S_CLOCK_SELECT 2u                // 64 MHz / 1344 = 47619 samples per second
#define I2S_DIV1_FIRST 8u                  // the odd divider that ESP-IDF sets for a moment
#define I2S_FRACTION_FIRST (1u << 27 | 1u << 18 | 1u << 9 | 73u)
#define AUDIO_RATE_NUM 1000000u
#define AUDIO_RATE_DEN 21u
#define I2S_DIV1 (OUTPUT_DAC ? 6u : 3u)
#define I2S_DIV2 7u
#else
#define I2S_CLOCK_SELECT 2u                // 160 MHz / 3328 = 48077, as on the classic ESP32
#define I2S_DIV1_FIRST 7u
#define I2S_FRACTION_FIRST (317u << 18 | 7u << 9 | 3u)
#endif

// ---- DMA: one channel for each I2S block ----------------------------------------------------
#if CHIP_S3
#define DMA_OUT(channel) (DMA_BASE + 0x60u + 0xC0u * (channel))
#define DMA_PRIORITY 0x44u
#define DMA_PERIPHERAL 0x48u
#define DMA_MISC (DMA_BASE + 0x3C8u)
#define DMA_CLOCK_ON (1u << 4)
#define DMA_LINK 0x20u
#define DMA_EOF_DESCRIPTOR 0x28u
#elif !CHIP_S2
#define DMA_OUT(channel) (DMA_BASE + 0xD0u + 0xC0u * (channel))
#define DMA_PRIORITY 0x2Cu
#define DMA_PERIPHERAL 0x30u
#define DMA_MISC (DMA_BASE + (CHIP_C3 ? 0x44u : 0x64u))
#define DMA_CLOCK_ON (1u << 3)
#define DMA_LINK 0x10u
#define DMA_EOF_DESCRIPTOR 0x18u
#endif

// ---- The flash as the bootloader found it ----------------------------------------------------
#if CHIP_S2
#define FLASH_CHIP (&SPI_flashchip_data[0])            // identity and size, from the linker script: the ROM's own place for them
#else
#define FLASH_CHIP (rom_spiflash_legacy_data)          // the same behind a pointer
#endif
#define FLASH_CRYPT_FUSES (CHIP_C3 ? 0x60008834u : CHIP_S3 ? 0x60007034u : CHIP_S2 ? 0x3F41A034u : 0x600B0834u)    // bits 18 to 20

// ---- Flash through the cache ----------------------------------------------------------------
// WINDOW: 16 pages of 64 KiB that the program does not use, WINDOW_ENTRY: the first one's place in the table.
#define WINDOW (CHIP_S2 ? 0x3F300000u : CHIP_C6 || CHIP_H2 ? 0x42400000u : 0x3C400000u)
#define WINDOW_ENTRY 64u
#define MMU_TABLE 0x600C5000u              // C3, S3
#define MMU_NOTHING (CHIP_C3 ? 1u << 8 : 1u << 14)
#define MMU_INDEX 0x60002380u              // C6, H2
#define MMU_CONTENT 0x6000237Cu
#define MMU_VALID (1u << 9)
#define SONG_ROOM (CHIP_S3 ? (STEREO ? 0x1C000u : 0x24000u) : CHIP_C6 ? 0x30000u : CHIP_C3 ? 0x20000u : 0x18000u)     // the .songs of the linker script
