/* ESP32-C6: 512 KB of SRAM, code and data at the same addresses. The bootloader's loader is at 0x4086E610 while
   it copies the program. */
MEMORY
{
  iram  (RX) : org = 0x40800000, len = 0x10000
  dram  (RW) : org = 0x40810000, len = 0x5C000
  dflash (R) : org = 0x42000020, len = 0x3FFFE0
  iflash (RX): org = 0x42000020, len = 0x3FFFE0
}
_stack_top = 0x40870000;
/* Mask ROM */
ets_update_cpu_frequency = 0x40000048;
Cache_Suspend = 0x40000698;
Cache_Resume = 0x4000069C;
Cache_Invalidate_Addr = 0x40000648;
memset = 0x400004A8;
memcpy = 0x400004AC;
rom_spiflash_legacy_data = 0x4087FFEC;
esp_rom_spiflash_erase_sector = 0x40000144;
esp_rom_spiflash_write = 0x4000014C;
board_restart = 0x40000090;                       /* software_reset() */
INCLUDE chips.ld
