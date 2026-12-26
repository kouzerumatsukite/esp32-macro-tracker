/* ESP32-H2: 320 KB of SRAM, code and data at the same addresses. The bootloader's loader is at 0x4083EFD0 while
   it copies the program. */
MEMORY
{
  iram  (RX) : org = 0x40800000, len = 0x10000
  dram  (RW) : org = 0x40810000, len = 0x32000
  dflash (R) : org = 0x42000020, len = 0x3FFFE0
  iflash (RX): org = 0x42000020, len = 0x3FFFE0
}
_stack_top = 0x40844000;
/* Mask ROM */
ets_update_cpu_frequency = 0x40000048;
Cache_Suspend = 0x4000066C;
Cache_Resume = 0x40000670;
Cache_Invalidate_Addr = 0x4000061C;
memset = 0x400004A0;
memcpy = 0x400004A4;
rom_spiflash_legacy_data = 0x4084FFEC;
esp_rom_spiflash_erase_sector = 0x4000013C;
esp_rom_spiflash_write = 0x40000144;
board_restart = 0x40000090;                       /* software_reset() */
INCLUDE chips.ld
