/* Bare-metal ESP8266 memory map, from Minespclone's platforms/nosdk8266/ld (cnlohr/nosdk8266 style). */
MEMORY
{
  dram  : org = 0x3FFE8000, len = 0x14000   /* 80 KiB */
  iram  : org = 0x40100000, len = 0x8000    /* 32 KiB, the other 32 KiB cache the flash */
  flash : org = 0x40210000, len = 0xF0000   /* 960 KiB mapped flash, from file offset 0x10000 */
}
PHDRS { iram PT_LOAD; dram PT_LOAD; bss PT_LOAD; flash PT_LOAD; }
ENTRY(nosdk_entry)
SECTIONS
{
  .text : ALIGN(4) {
    _text_start = .;
    KEEP(*(.nosdk.entry.literal .nosdk.entry))
    *(.iram.literal .iram.text.literal .iram.text .iram.text.*)
    . = ALIGN(4);
    _text_end = .;
  } >iram : iram
  .irom0.text : ALIGN(4) {
    _irom0_start = .;
    *(.literal .literal.* .text .text.*)
    *(.rodata .rodata.*)
    . = ALIGN(4);
    *(.irom.text.data)
    . = ALIGN(4);
    _irom0_end = .;
  } >flash : flash
  .data : ALIGN(4) { _data_start = .; *(.data .data.*) . = ALIGN(4); } >dram : dram
  .bss (NOLOAD) : ALIGN(4) { _bss_start = .; *(.bss .bss.* COMMON) . = ALIGN(8); _bss_end = .; } >dram : bss
}
ASSERT(_bss_end < 0x3FFFC000 - 0x1000, "less than 4 KiB left for the stack")
