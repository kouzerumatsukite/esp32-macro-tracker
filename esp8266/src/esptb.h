#pragma once
#include <stdint.h>
typedef int (*SongWordReader)(void*,uint32_t,uint32_t*);
int esptb_valid(SongWordReader,void*,uint32_t);
