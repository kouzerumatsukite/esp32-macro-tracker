// Lights a panel row by row from the bytes it received, with its own picture clock, and says how often every row was lit at every contrast.
#include <stdio.h>
#include <stdlib.h>
#include <math.h>
typedef struct{double t;int k,a,c,b;}Ev;
int main(int c,char**v){ FILE*f=fopen(v[1],"rb"); fseek(f,0,2); long n=ftell(f)/sizeof(Ev); rewind(f); Ev*e=malloc(n*sizeof*e); if(fread(e,sizeof*e,n,f)!=(size_t)n)return 1;
  double hz=atof(v[2]),from=atof(v[3]),to=atof(v[4]); static double light[64][128]; static unsigned char ram[8][128]; static int stamp[8]; int mux=64,con=127,r=0,plane=0; double rt=1/(hz*64); long i=0; static double rows[64][256]; long old=0,all=0;
  double lastpark=0,lo=9,hi=0,wmax=0,unp=0;
  for(double now=0;now<to;now+=rt){
    while(i<n&&e[i].t<=now){ Ev*x=&e[i]; if(x->k==0){ram[x->a][x->c]=x->b; stamp[x->a]=x->c==127?plane:-1;} else if(x->k==1)con=x->a; else { mux=x->a; if(mux==16){ if(now>from){ double d=now-lastpark; if(d<lo)lo=d; if(d>hi)hi=d; if(now-unp>wmax)wmax=now-unp; } lastpark=now; ++plane; } else unp=now; } ++i; }
    if(now>=from){ int m=(r+48)&63,y=63-m; rows[y][con]++; if((m>>3)<6){ ++all; if(stamp[m>>3]!=plane-(mux==16)) ++old; } for(int x=0;x<128;++x)if(ram[m>>3][x]>>(m&7)&1)light[y][x]+=con; }
    if(++r==mux||r>=64)r=0; }
  FILE*o=fopen(v[5],"wb"); fwrite(light,1,sizeof light,o); fclose(o);
  double worst=0; for(int k=0;k<4;++k){ int cs[4]={255,127,63,31}; double a=1e9,b=0; for(int y=16;y<64;++y){ if(rows[y][cs[k]]<a)a=rows[y][cs[k]]; if(rows[y][cs[k]]>b)b=rows[y][cs[k]]; } printf(" plane%d %.0f-%.0f",k,a,b); if(b-a>worst)worst=b-a; }
  printf(" | scroller %.0f | rows lit with another plane's picture %.2f %% | plane every %.2f-%.2f ms, last pages %.2f ms after release\n",rows[5][255]+rows[5][127]+rows[5][63]+rows[5][31],100.*old/all,lo*1e3,hi*1e3,wmax*1e3); return 0; }
