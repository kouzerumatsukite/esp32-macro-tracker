#include "string.h"
void *memset(void*d,int v,size_t n){unsigned char*p=d;while(n--)*p++=(unsigned char)v;return d;}
void *memcpy(void*d,const void*s,size_t n){unsigned char*p=d;const unsigned char*q=s;while(n--)*p++=*q++;return d;}
void *memmove(void*d,const void*s,size_t n){unsigned char*p=d;const unsigned char*q=s;if(p<q){while(n--)*p++=*q++;}else if(p>q){while(n){--n;p[n]=q[n];}}return d;}
int memcmp(const void*a,const void*b,size_t n){const unsigned char*p=a,*q=b;while(n--){if(*p!=*q)return *p-*q;++p;++q;}return 0;}
size_t strlen(const char*s){size_t n=0;while(s[n])++n;return n;}
char *strchr(const char*s,int c){for(;;++s){if(*s==(char)c)return (char*)s;if(!*s)return 0;}}
char *strcpy(char*d,const char*s){char*p=d;while((*p++=*s++)){}return d;}
size_t strspn(const char*s,const char*set){size_t n=0;while(s[n]&&strchr(set,s[n]))++n;return n;}
size_t strcspn(const char*s,const char*set){size_t n=0;while(s[n]&&!strchr(set,s[n]))++n;return n;}
