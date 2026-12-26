/* Boot ROM routines this player uses (addresses from cnlohr/nosdk8266 and Minespclone). */
PROVIDE ( rom_i2c_writeReg = 0x400072d8 );
PROVIDE ( rom_i2c_writeReg_Mask = 0x4000730c );
PROVIDE ( Cache_Read_Enable = 0x40004678 );
PROVIDE ( Cache_Read_Disable = 0x400047f0 );
PROVIDE ( SPIWrite = 0x40004a4c );
PROVIDE ( SPIRead = 0x40004b1c );
PROVIDE ( uart_div_modify = 0x400039d8 );
PROVIDE ( ets_isr_attach = 0x40000f88 );
PROVIDE ( ets_isr_unmask = 0x40000fa8 );
PROVIDE ( _xtos_set_exception_handler = 0x40000454 );
/* 32 and 64-bit division and multiplication, left out of libgcc on this chip */
PROVIDE ( __divsi3 = 0x4000dc88 );
PROVIDE ( __udivsi3 = 0x4000e21c );
PROVIDE ( __umodsi3 = 0x4000e268 );
PROVIDE ( __udivdi3 = 0x4000d310 );
PROVIDE ( __umoddi3 = 0x4000d770 );
PROVIDE ( __divdi3 = 0x4000ce60 );
PROVIDE ( __umulsidi3 = 0x4000dcf0 );
PROVIDE ( __muldi3 = 0x40000650 );
/* GCC 12 may emit memset for aggregate initialization in freestanding code.
   The mask-ROM implementation matches Minespclone's nosdk8266 ROM table. */
PROVIDE ( memcpy = 0x4000df48 );
PROVIDE ( memset = 0x4000e190 );
