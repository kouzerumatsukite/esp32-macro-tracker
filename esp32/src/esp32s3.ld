/* ESP32-S3: SRAM at 0x40378000 for code and 0x3FC88000 for data. The bootloader's loader is at 0x3FCDC700
   while it copies the program, and its stack, which this program goes on with, at 0x3FCE9710. */
MEMORY
{
  iram  (RX) : org = 0x40378000, len = 0x10000
  dram  (RW) : org = 0x3FC98000, len = 0x44000
  dflash (R) : org = 0x3C000020, len = 0x3FFFE0
  iflash (RX): org = 0x42000020, len = 0x3FFFE0
}
/* Mask ROM */
ets_update_cpu_frequency = 0x40001A4C;
Cache_Suspend = 0x400018B4;                 /* rom_Cache_Suspend_DCache */
Cache_Resume = 0x400018C0;
Cache_Invalidate_Addr = 0x400016B0;
memset = 0x400011E8;
memcpy = 0x400011F4;
rom_spiflash_legacy_data = 0x3FCEFFE4;
esp_rom_spiflash_erase_sector = 0x400009FC;
esp_rom_spiflash_write = 0x40000A14;
board_restart = 0x400006D8;                       /* software_reset() */
INCLUDE chips.ld
