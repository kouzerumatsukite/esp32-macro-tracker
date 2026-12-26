/* Classic ESP32, from Minespclone's platforms/nosdk32/ld. */
ENTRY(call_start_cpu0)
MEMORY
{
  iram  (RX) : org = 0x40080000, len = 0x20000
  dram  (RW) : org = 0x3FFB0000, len = 0x2C200
  songs (RW) : org = 0x3FFE8000, len = 0x18000   /* SRAM1 above what the ROM uses: one song from LittleFS */
  dflash (R) : org = 0x3F400020, len = 0x3FFFE0   /* constants and songs, read through the cache */
  iflash (RX): org = 0x400D0020, len = 0x3FFFE0   /* code, run through the cache */
}
SECTIONS
{
  .iram0.text  : ALIGN(4) { *(.iram.literal .iram.text .iram.text.*) . = ALIGN(4); } >iram
  .dram0.data  : ALIGN(4) { *(.data .data.*) . = ALIGN(4); } >dram
  .dram0.bss (NOLOAD) : ALIGN(8) { _bss_start = .; *(.bss .bss.* COMMON) . = ALIGN(8); _bss_end = .; } >dram
  .songs (NOLOAD) : ALIGN(4) { *(.songs) } >songs
  .flash.rodata : ALIGN(4) { *(.rodata .rodata.*) . = ALIGN(4); } >dflash
  .flash.text  : ALIGN(4) { *(.literal .literal.* .text .text.*) . = ALIGN(4); } >iflash
}
/* Mask ROM */
PROVIDE( board_restart = 0x4000824c );               /* software_reset() */
PROVIDE( ets_delay_us = 0x40008534 );
PROVIDE( rom_i2c_writeReg = 0x400041a4 );
PROVIDE( ets_update_cpu_frequency_rom = 0x40008550 );
PROVIDE( g_rom_flashchip = 0x3ffae270 );
PROVIDE( esp_rom_spiflash_erase_sector = 0x40062ccc );
PROVIDE( esp_rom_spiflash_wait_idle = 0x400622c0 );
PROVIDE( cache_flash_mmu_set_rom = 0x400095e0 );
PROVIDE( Cache_Flush_rom = 0x40009a14 );
PROVIDE( Cache_Read_Enable_rom = 0x40009a84 );
PROVIDE( Cache_Read_Disable_rom = 0x40009ab8 );
PROVIDE( memset = 0x4000c44c );
PROVIDE( memcpy = 0x4000c2c8 );
