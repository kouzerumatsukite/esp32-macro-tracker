/* ESP32-C3: 400 KB of SRAM, seen at 0x4037C000 for code and 0x3FC7C000 for data. The first 16 KB are the cache;
   the bootloader's loader is at 0x3FCCE710 while it copies the program. */
MEMORY
{
  iram  (RX) : org = 0x40380000, len = 0x10000
  dram  (RW) : org = 0x3FC90000, len = 0x3E000
  dflash (R) : org = 0x3C000020, len = 0x3FFFE0
  iflash (RX): org = 0x42000020, len = 0x3FFFE0
}
_stack_top = 0x3FCD0000;
/* Mask ROM */
ets_update_cpu_frequency = 0x40000588;
Cache_Suspend = 0x40000524;                 /* Cache_Suspend_ICache: the C3 has one cache */
Cache_Resume = 0x40000528;
Cache_Invalidate_Addr = 0x400004D4;
memset = 0x40000354;
memcpy = 0x40000358;
rom_spiflash_legacy_data = 0x3FCDFFF0;
esp_rom_spiflash_erase_sector = 0x40000128;
esp_rom_spiflash_write = 0x4000012C;
board_restart = 0x40000090;                       /* software_reset() */
INCLUDE chips.ld
