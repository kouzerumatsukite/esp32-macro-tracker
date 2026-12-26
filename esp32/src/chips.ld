/* The newer ESP32 chips. Included by esp32c3.ld and so on, which say where the memory is.
   The program and its data are loaded into RAM; songs and constants are read through the cache. */
ENTRY(call_start_cpu0)
SECTIONS
{
  .iram0.text  : ALIGN(4) { *(.iram.literal .iram.text .iram.text.*) *(.literal .literal.* .text .text.*) . = ALIGN(16); } >iram
  .dram0.data  : ALIGN(4) { *(.data .data.* .sdata .sdata.*) . = ALIGN(4); } >dram
  .dram0.bss (NOLOAD) : ALIGN(16) { _bss_start = .; *(.bss .bss.* .sbss .sbss.* COMMON) . = ALIGN(16); _bss_end = .; } >dram
  .songs (NOLOAD) : ALIGN(4) { *(.songs) } >dram
  .flash.rodata : ALIGN(4) { *(.rodata .rodata.* .srodata .srodata.*) . = ALIGN(4); } >dflash
  /* On its own 64 KiB page, because the cache maps whole pages. */
  .flash.text ORIGIN(iflash) + ALIGN(SIZEOF(.flash.rodata) + 0x20, 0x10000) : { KEEP(*(.flash_code)) . = ALIGN(4); } >iflash
  /DISCARD/ : { *(.eh_frame .eh_frame.* .riscv.attributes) }
}
