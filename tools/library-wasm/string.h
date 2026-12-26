#pragma once
#include <stddef.h>
void *memset(void *, int, size_t);
void *memcpy(void *,const void *,size_t);
void *memmove(void *,const void *,size_t);
int memcmp(const void *,const void *,size_t);
size_t strlen(const char *);
char *strchr(const char *,int);
char *strcpy(char *,const char *);
size_t strspn(const char *,const char *);
size_t strcspn(const char *,const char *);
