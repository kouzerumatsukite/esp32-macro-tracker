/* ESP32-S2: 320 KB of SRAM at 0x40020000 for code and 0x3FFB0000 for data. The caches have at most the first
   32 KB; the bootloader's loader is at 0x3FFDB000 while it copies the program, its stack above 0x3FFFA000. */
MEMORY
{
  iram  (RX) : org = 0x40028000, len = 0xC000
  dram  (RW) : org = 0x3FFC4000, len = 0x34000
  dflash (R) : org = 0x3F000020, len = 0x2FFFE0
  iflash (RX): org = 0x40080020, len = 0x37FFE0
}
/* Mask ROM */
ets_update_cpu_frequency = 0x4000D8A4;
Cache_Suspend = 0x40018CA4;                 /* Cache_Suspend_ICache: this bus reads through it */
Cache_Resume = 0x40018CDC;
Cache_Invalidate_Addr = 0x400182E4;
Cache_Ibus_MMU_Set = 0x40018DF4;
memset = 0x4001AD3C;
memcpy = 0x4001ABA8;
SPI_flashchip_data = 0x3FFFFD3C;
esp_rom_spiflash_erase_sector = 0x4001716C;
esp_rom_spiflash_write = 0x400171CC;
board_restart = 0x40010068;                       /* software_reset() */
INCLUDE chips.ld
