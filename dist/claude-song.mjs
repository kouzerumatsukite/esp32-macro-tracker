// The Long Way Home — original composition and tracker programming by Claude.
// Ten movements between 4 a.m. and the front door, for four PWM voices.
//
// Speed and tempo never change (6 frames/row, tempo 150). One row is 100 ms, so
// ten rows are one real second, and each movement only regroups the rows:
// 4 rows/beat, 3 (Rooftops), 5 (Vending-Machine Light), 7/8 (Clockwork)...
//
// Score notation
//   melody  'A42 D54 -2 F51\' ~G54'  note + octave + length in rows; - rest,
//           ' staccato, ~ pitch-only (legato). | ends a bar; lengths are checked.
//   chords  'Dm9 F/A G_A'  one per bar; _ splits a bar evenly.
//   bass    one character per row: K kick+root, Q kick+octave, F kick+fifth,
//           1 root, 5 fifth, 8 octave, L approach note, k dry kick, s/d long notes.
//   drums   h hat, o open hat, s snare, C crash (all turn into a chord arpeggio),
//           c chord, p pad; H S X V t T are dry hat, snare, crash, tom, tick, tock.
//           In both, x silences and . continues.
import * as E from './engine.mjs';

export function theLongWayHome(){
const M=[],K={},PD=[],G=[],S=[],CH=[],rp=(n,x)=>Array(n).fill(x),ex=(v0,k,n)=>Array.from({length:n},(_,i)=>Math.round(v0*Math.exp(-i/k)));
const def=(n,ls,f,rel)=>{if(K[n]==null){const m=E.blankMacro(n,f.length);m.loopstart=ls;f.forEach(([p,d,v,a],i)=>{m.pitches[i]=E.wrap(p);m.duties[i]=d;m.volumes[i]=v;m.relative[i]=!a});if(rel!=null)m.releaseMacro=rel;K[n]=M.push(m)-1}return K[n]};
const tail=(d,v)=>def('Tail d'+d+' v'+v,13,[...ex(v*.8,4,13),0].map(x=>[0,d,x]));
const VIB=[0,1,1,1,0,0,-1,-1,-1,0];
// sustained voices: pitch attack, duty centre/sweep, volume peak->sustain, vibrato delay
const sus=(n,at,d0,dw,pk,sv,dl,rise=2)=>{const f=[];for(let i=0;i<dl+120;i++){const j=i-dl;f.push([(at[i]??0)+(j>=0?VIB[j%10]:0),Math.round(d0+dw*Math.sin(Math.PI*2*(i-dl)/120)),Math.round(i<rise?pk*(i+1)/(rise+1):sv+(pk-sv)*Math.exp(-(i-rise)/14))])}return def(n,dl,f,tail(d0,sv))};
const scoop=[-9,-7,-5,-4,-3,-2,-1];
const I={
lantern:[sus('Lantern lead',[-2,-1],78,16,245,190,18),sus('Lantern scoop',scoop,78,16,240,190,22)],
razor:[sus('Razor lead',[48],44,14,250,185,16,0),sus('Razor scoop',scoop,44,14,245,185,18,1)],
flute:[sus('River flute',[-1],118,8,225,190,26,8),sus('River flute scoop',scoop,118,8,225,190,28,6)],
hero:[sus('Homeward lead',[12,4,-1],96,26,255,205,20,0),sus('Homeward scoop',scoop,96,26,250,205,22,1)],
under:[sus('Second fox',[0],56,10,185,140,24,4)]};
I.whistle=[def('Rooftop whistle',35,[...ex(245,26,35).map((v,i)=>[[8,3][i]??0,104-i,v]),[0,69,60]],tail(96,120))];
I.vend=[def('Warm neon keys',50,[...ex(245,34,50),...rp(40,56)].map((v,i)=>[i<12?0:[0,0,1,1,1,1,0,0,-1,-1][(i/4|0)%10],128-(i>>2),v]),tail(112,90))];
I.clock=[def('Clockwork pin',15,[...ex(250,9,15).map((v,i)=>[i?0:28,40+i*4,v]),[0,96,44]],tail(90,50))];
const bell=(n,d,v,k,l,g)=>[def(n,l,[...ex(v,k,l),0].map((x,i)=>[i<1?g:0,d,x]))];
I.bell=bell('Night bell',36,200,17,64,48);I.box=bell('Music box',24,250,34,130,76);I.drop=bell('Raindrop',52,190,9,34,0);
const OFF=def('Silence',0,[[0,0,0]]);
// drums (absolute pitches), later frames hand the voice back to bass or chords
const KICK=[[150,128,255,1],[88,128,255,1],[52,128,250,1],[30,128,225,1],[14,128,190,1]];
const SN=[[112,120,255,1],[255,47,240,1],[85,75,215,1],[240,23,170,1],[234,20,130,1],[106,118,95,1],[219,74,60,1]];
const HH=[[159,33,150,1],[155,27,80,1],[157,8,35,1]];
const OH=[[240,11,150,1],[167,38,120,1],[152,50,90,1],[153,46,65,1],[171,49,40,1]];
const CR=[211,43,145,75,160,88,204,35,118,11,204,13,168,41,160,82,133,55,155,84,229,11,231,10,186,13,220,26].reduce((a,x,i,q)=>(i%2||a.push([x,q[i+1],Math.round(235*Math.exp(-i/14)),1]),a),[]);
const dry=(n,f)=>def(n,f.length,[...f,[0,0,0]]);
const D={S:dry('Snare',SN),H:dry('Hat',HH),X:dry('Crash',CR),t:dry('Clock tick',[[232,20,170,1],[216,14,70,1],[216,8,24,1]]),T:dry('Clock tock',[[184,24,170,1],[168,16,70,1],[168,8,24,1]]),
V:dry('Tom',[[120,128,250,1],[100,128,235,1],[84,128,205,1],[70,128,165,1],[60,128,120,1],[52,128,75,1],[46,128,35,1]])};
const bassF=(k,l,s)=>[...ex(225,k,l).map((v,i)=>[0,Math.max(58,120-i*2),Math.max(v,s)])];
const B={b:def('Bass',29,bassF(24,30,70),tail(62,70)),K:def('Kick + bass',34,[...KICK,...bassF(24,30,70)],tail(62,70)),
k:dry('Kick',[...KICK,[4,128,120,1],[0,128,60,1]]),
s:def('River bass',40,[...ex(200,60,40),...rp(120,102)].map((v,i)=>[0,Math.round(92+30*Math.sin(i*Math.PI/60)),v]),tail(92,100)),
d:def('Drone, 256-step PWM',16,Array.from({length:256},(_,i)=>[0,Math.round(70-52*Math.cos((i-16)*Math.PI/120)),Math.min(150,i*10)]),tail(30,120))};
const PRE={c:[],h:HH,o:OH,s:SN,C:CR,p:[]};
const NM={c:'Chord',h:'Hat>chord',o:'Open hat>chord',s:'Snare>chord',C:'Crash>chord',p:'Pad'};
const arp=(ty,sh)=>def(NM[ty]+' '+sh.join('-'),PRE[ty].length+(ty=='p'?24:30),(()=>{const n=PRE[ty].length,f=[...PRE[ty]];const l=ty=='p'?24:30;for(let i=0;i<l+24;i++)f.push([sh[(i>>1)%3]*4,ty=='p'?100:60+Math.round(12*Math.sin(i/4)),ty=='p'?Math.min(105,i*6):Math.round(96+74*Math.exp(-i/9))]);return f})(),tail(60,80));
// ---- score helpers ----
const PC={C:0,D:2,E:4,F:5,G:7,A:9,B:11},pc=s=>PC[s[0]]+(s[1]=='#'?1:s[1]=='b'?-1:0);
const Q={'':[0,4,7],m:[0,3,7],7:[4,7,10],m7:[3,7,10],maj7:[4,7,11],sus:[0,5,7],'7sus':[5,7,10],dim:[0,3,6],m7b5:[3,6,10],m6:[3,7,9],m9:[3,10,14],9:[4,10,14],maj9:[4,11,14],'7b9':[4,10,13]};
const chord=(c,tr=0)=>{const m=/^([A-G][b#]?)([^/]*)(?:\/(.+))?$/.exec(c),r=pc(m[1])+tr,q=Q[m[2]];if(!q)throw c;return{t:q.map(x=>(r+x+24)%12),b:((m[3]?pc(m[3])+tr:r)+24)%12,f:(r+24+(m[3]?0:q.includes(6)?6:7))%12}};
const voic=(t,lo)=>t.map(p=>lo+((p-lo)%12+12)%12).sort((a,b)=>a-b);
const root=b=>7+((b-7)%12+12)%12;
let TR=0;
const sec=(name,len,bars,grp=4)=>{const s=G.length;for(let i=0;i<len*bars;i++)G.push([null,null,null,null]);S.push([name,s,len*bars,len*grp]);return s};
const put=(r,v,n,m,vol)=>{const base=n<0?0:Math.round(n*4);if(base>255||!G[r])throw Error('range '+n+' row '+r);G[r][v]={base,macro:m,volume:vol}};
const vol=(r,v,x)=>{G[r][v]??={base:null,macro:null,volume:x}};
const chs=(s,len,str)=>str.split(' ').forEach((b,i)=>{const h=b.split('_');for(let r=0;r<len;r++)CH[s+i*len+r]=chord(h[Math.floor(r*h.length/len)],TR)});
const parse=(s,len,str,tr=0)=>str.split('|').flatMap((bar,b)=>{let t=s+b*len;const o=bar.trim().split(/\s+/).map(k=>{const m=/^(~?)(?:([A-G][#b]?)(\d)|-)(\d+)('?)$/.exec(k);if(!m)throw 'token '+k;const d=+m[4],n={r:t,d,n:m[2]?pc(m[2])+(m[3]-1)*12+TR+tr:null,leg:m[1],st:m[5]};t+=d;return n});if(t-s-b*len!=len)throw Error('bar '+b+' = '+(t-s-b*len)+' not '+len+': '+bar);return o}).filter(x=>x.n!=null);
const play=(v,ns,ins,vo)=>{const X=I[ins];ns.forEach((a,i)=>{const pv=ns[i-1],nx=ns[i+1],adj=pv&&pv.r+pv.d==a.r;
if(a.leg&&adj)G[a.r][v]={base:a.n*4,macro:null,volume:vo};
else put(a.r,v,a.n,X[adj&&X[1]!=null&&a.d>=4&&a.n-pv.n>=4?1:0],vo);
const rel=M[X[0]].releaseMacro,e=a.r+(a.st?Math.max(1,a.d>>1):a.d);
let lv=vo;if(a.d>=8&&!a.st&&vo>6)for(let k=4;k<a.d&&lv>vo-3;k+=3)vol(a.r+k,v,--lv);
if(rel!=null&&(!nx||nx.r>e))PD.push([e,v,a.n,rel,lv])});return ns};
const mel=(v,s,len,str,ins,vo,tr)=>play(v,parse(s,len,str,tr),ins,vo);
const echo=(v,ns,dl,ins,vo,tr=0)=>play(v,ns.map(a=>({...a,r:a.r+dl,n:a.n+tr,leg:''})).filter(a=>G[a.r+a.d]),ins,vo);
const harm=(v,ns,ins,vo)=>play(v,ns.map(a=>{let n=a.n-3;while(!CH[a.r].t.includes(n%12))n--;return{...a,n,leg:''}}),ins,vo);
const rip=(v,s,n,step,pat,lo,ins,vo)=>{for(let i=0;i*step<n;i++){const c=pat[i%pat.length];if(c=='-')continue;const r=s+i*step,t=voic(CH[r].t,lo),k=+c;put(r,v,t[k%3]+12*(k/3|0),I[ins][0],vo)}};
const bas=(s,len,from,to,pat,vo=13)=>{for(let b=from;b<to;b++)for(let i=0;i<len;i++){const r=s+b*len+i,c0=pat[i%pat.length],ro=root(CH[r].b);let c=c0;if(c=='.'){if(i&&CH[r]!==CH[r-1]&&CH[r].b!=CH[r-1].b)c='1';else continue}
if(c=='x'){put(r,2,ro,OFF,vo);continue}if(c=='k'){put(r,2,0,B.k,vo);continue}
const f=root(CH[r].f)+(root(CH[r].f)<9&&ro>14?12:0),n={K:ro,1:ro,Q:ro+12,8:ro+12,F:f,5:f,s:ro,d:ro,L:ro+(r+1<CH.length&&root(CH[Math.min(CH.length-1,s+(b+1)*len)]?.b??CH[r].b)>ro?1:-1)}[c];put(r,2,n,'KQF'.includes(c)?B.K:B[c]??B.b,vo)}};
const cmp=(s,len,from,to,pat,fill,vo=13,lo=29)=>{for(let b=from;b<to;b++){const p=fill&&b==to-1?fill:pat;for(let i=0;i<len;i++){const r=s+b*len+i;let c=p[i%p.length];if(c=='.'){if(i&&CH[r]!==CH[r-1]&&CH[r].t.join()!=CH[r-1].t.join()&&/[chosCp]/.test(p))c='c';else continue}
if(c=='x')put(r,3,0,OFF,vo);else if(D[c]!=null)put(r,3,36,D[c],vo);else{const t=voic(CH[r].t,lo);put(r,3,t[0],arp(c,t.map(x=>x-t[0])),vo)}}}};
let s,a;
// I  04:00 - ten rows are exactly one second, so the clock really ticks
s=sec('I. 04:00',20,12);
chs(s,20,'Dm9 Bbmaj7 Gm9 A7sus Dm9 Bbmaj7 Gm9 A7 Dm9 Bbmaj7 Gm9 A7');
cmp(s,20,0,10,'t.........T.........',0,9);cmp(s,20,10,11,'t....t....T....t....',0,10);cmp(s,20,11,12,'t...T...t...T...t.T.',0,11);
bas(s,20,2,12,'d...................',9);rip(1,s,240,2,'0-2134-321',29,'bell',9);
mel(0,s+80,20,'A44 D54 E54 F58|A54 F54 D512|Bb44 D54 G54 F58|E512 C#58|A44 D54 E54 F58|Bb54 A54 F54 E58|D54 F54 E54 D58|C#54 E58 A58','flute',11);
// II  Streetlights
s=sec('II. Streetlights',16,48);
chs(s,16,'Dm Dm Dm Dm Dm C Bb A Dm F Gm A_Dm Dm C Bb A Dm F Gm A_Dm Bb C Am Dm Bb C F A7 Bb C Am Dm Gm Em7b5 A7sus A7 Dm Dm Bb C Dm C Bb A Dm F Gm C7');
bas(s,16,0,4,'K.....1.K...1.8.');cmp(s,16,0,2,'t...T...t...T...',0,11);cmp(s,16,2,4,'h.h.s.h.h.h.s.h.','h.h.s.hsh.s.ssss');
rip(1,s,64,1,'024531420-352-31',29,'drop',9);
bas(s,16,4,20,'K..1..8.K.1.8.5.');cmp(s,16,4,12,'h.h.s.h.h.h.s.h.','h.h.s.h.h.s.s.ss');cmp(s,16,12,20,'h.hhs.h.hhh.s.oh','h.h.s.hss.h.ssss');
a=mel(0,s+64,16,"A42 D52 E52 F54 E52 D54|E53 C53 G44 A42 C54|D52 F52 G52 A54 G52 F54|E56 C#52 E54 A44|A42 D52 E52 F54 G52 A54|C63 A53 F54 G52 A54|Bb53 A53 G52 F52 E52 D54|E54 F52 E52 D58",'lantern',14);
echo(1,a,3,'under',6);
a=mel(0,s+192,16,"A42 D52 E52 F54 A52 G51 F51 E52|E53 G53 C62 G54 E54|D52 F52 G52 A54 Bb52 A52 F52|E56 C#52 E52 G52 A54|A52 G51 F51 E52 F54 G52 A54|C63 A53 F52 C62 A52 G52 F52|Bb53 A53 G52 D62 Bb52 A52 G52|A54 G52 E52 D58",'lantern',14);
harm(1,a,'under',9);
bas(s,16,20,36,'K.1.8.1.K.1.8.5L');cmp(s,16,20,28,'C.h.s.h.h.hhs.h.','h.h.s.h.h.hss.ss');cmp(s,16,28,36,'C.h.s.h.h.hhs.hh','s.ss.ss.s.s.ssss');
mel(0,s+320,16,"D54 F54 Bb56 A52|G56 E52 C54 E54|E54 A54 C66 A52|A56 F52 D58|D52 F52 D52 F54 Bb52 A54|G53 A53 G52 E54 C54|A53 G53 F52 C58|C#53 E53 G52 A58|D54 F54 Bb56 C62|C63 Bb53 G52 E58|E53 G53 A52 C68|A54 F52 E52 F52 E52 D54|Bb42 D52 G54 F52 D52 Bb44|G42 Bb42 E54 D52 Bb42 G44|A44 D54 E54 D54|C#54 E54 G54 A54",'lantern',14);
rip(1,s+320,256,2,'35432134',24,'drop',9);
bas(s,16,36,40,'k.....k...k.....');cmp(s,16,36,40,'H.H.S.HHH.HSS.H.','V.VVS.V.VVS.SSSS',13);
mel(0,s+576,16,"D51' D51' -2 F51' D51' -2 A52' G52' F52 D52|-16|D51' D51' -2 F51' D51' -2 Bb52' A52' F52 D52|-16",'razor',13);
mel(1,s+576,16,"-16|D41' D41' -2 F41' D41' -2 A42' G42' F42 D42|-16|E41' E41' -2 G41' E41' -2 C52' Bb42' G42 E42",'razor',12);
bas(s,16,40,48,'K..1..8.K.1.8.5L',14);cmp(s,16,40,48,'C.hhs.h.hhh.s.oh','h.h.s.s.h.s.ssss',13);
a=mel(0,s+640,16,"A42 D52 E52 F54 E52 D54|E53 C53 G52 E54 C54|D52 F52 G52 A54 Bb52 A54|A56 G52 E54 C#54|A42 D52 E52 F54 G52 A54|C63 A53 F52 D64 C64|Bb53 A53 G52 F52 G52 Bb54|E54 G54 Bb54 C64",'hero',14);
harm(1,a,'under',10);
// III  Rooftops - three rows to the beat
s=sec('III. Rooftops',12,50);
chs(s,12,'F C7 F Dm Bb C F Dm Bb_C F F Dm Bb C F Dm Bb_C F Bb F/A Gm F Bb F/A G7 C7 F Dm Bb C F Dm Bb_C F Db Ab/C Bbm Gb Db Ab/C Gm7b5 C7 F Dm Bb C F Dm Gm_C F');
bas(s,12,0,2,'K.....K..5..');bas(s,12,2,18,'K..5..K..5.8');bas(s,12,18,26,'K..8..5..8..');bas(s,12,26,34,'K.15.8K.15.8');bas(s,12,34,41,'K.....5.....',11);bas(s,12,41,42,'K.1K.1K.1K.1');bas(s,12,42,49,'K.15.8K.15.8',14);bas(s,12,49,50,'K..5..K.....',14);
cmp(s,12,0,10,'H.cS.cH.cS.c');cmp(s,12,10,18,'H.cs.cHhcs.c','h.cs.cs.ss.s');cmp(s,12,18,26,'h.hs.hh.hs.h','h.hs.hs.ssss');cmp(s,12,26,34,'C.cs.hh.cs.h','h.cs.cs.ssss');cmp(s,12,34,42,'t.tT.tt.tT.t','S..S..S.SSSS',11);cmp(s,12,42,50,'C.hs.hhhhs.h','C.hs..S.....',13);
const RT="C52 F51 A53 G52 F51 C53|D52 F51 A53 C62 A51 F53|Bb52 A51 G52 F51 D52 F51 G53|E52 G51 C63 Bb51 A51 G51 E53|C52 F51 A53 G52 F51 A53|D52 F51 A52 Bb51 C62 D61 C63|Bb52 G51 D53 C62 G51 E53|";
a=mel(0,s+24,12,RT+"F53 A52 G51 F53 -3",'whistle',14);
a=mel(0,s+120,12,RT+"F53 A52 C61 F53' -3",'whistle',14);harm(1,a,'whistle',8);
rip(1,s+24,96,3,'3-4-5-43',24,'drop',8);
mel(0,s+216,12,"D53 Bb42 D51 F53 D53|C53 A42 C51 F56|Bb43 G42 Bb41 D53 G53|A52 G51 F52 E51 F56|D52 F51 Bb53 A52 G51 F53|C52 F51 A53 G52 F51 C53|B42 D51 F53 G52 F51 D53|E51 F51 G51 Bb53 G51 A51 Bb51 C63",'lantern',13);
rip(1,s+216,96,1,'0-1-2-3-2-1-',29,'drop',8);
a=mel(0,s+312,12,"C52 F51 A53 G51 A51 G51 F51 E51 C51|D52 F51 A53 C61 D61 C61 A51 G51 F51|Bb52 A51 G51 A51 G51 F52 D51 G53|E52 G51 C63 Bb51 A51 G51 E51 F51 G51|C52 F51 A53 Bb51 A51 G51 A53|D52 F51 A52 Bb51 C62 D61 C61 A51 F51|Bb52 G51 D53 C62 G51 E53|F53 A52 G51 F53 -3",'whistle',14);
harm(1,a,'whistle',8);
mel(0,s+408,12,"Ab52 F51 D#53' -6|Ab52 D#51 C53' -6|Db52 F51 Bb53' -6|Bb52 Ab51 Gb53' -6|F51 Gb51 Ab51 Db63' -6|C62 Bb51 Ab53' -6|Bb52 G51 Db53' -6|C51 E51 G51 Bb53 C66",'whistle',14);
mel(1,s+408,12,"-6 Ab42 F41 D#43'|-6 Ab42 D#41 C43'|-6 Db42 F41 Bb43'|-6 Bb42 Ab41 Gb43'|-6 F41 Gb41 Ab41 Db53'|-6 C52 Bb41 Ab43'|-6 Bb42 G41 Db43'|C41 E41 G41 Bb43 E56",'vend',12);
a=mel(0,s+504,12,RT.replace('Bb52 G51 D53','Bb52 D61 Bb53')+"F52 A51 C62 A51 F53' -3",'hero',14);harm(1,a,'whistle',10);
// IV  The river
s=sec('IV. The River',32,16);
chs(s,32,'Bbmaj7 F/A Gm7 Dm7 Ebmaj7 Bb/D Cm7 F7sus Bb D7/F# Gm C7/E Eb Ebm6 Bb/F_F7 Bb');
bas(s,32,0,16,'s...............................',11);cmp(s,32,0,4,'x...............................');cmp(s,32,4,8,'........t...............t.......',0,8);cmp(s,32,8,16,'p.......H...h.......p...H...h...','p...............................',10);
rip(1,s,512,2,'0123454321234543',24,'bell',10);
mel(0,s,32,"D512 F54 A58 G54 F54|C516 -4 A44 C54 F54|F512 D54 G58 F54 D54|A420 -4 C54 D54|Eb58 D54 Eb54 G512 Bb54|A54 Bb54 F516 D58|Eb58 D54 C54 G512 F54|F54 Eb54 C520 F54|D512 F54 Bb58 A54 F54|A512 F#54 D58 F#54 A54|Bb512 A54 G58 D58|E512 G54 C612 Bb54|Bb512 G54 Eb58 F54 G54|Gb516 Eb58 C58|D58 F58 Eb58 C58|Bb424 -8",'flute',14);
// V  Vending-machine light - five rows to the beat, swung 3+2
s=sec('V. Vending-Machine Light',20,26);
chs(s,20,'Gm9 C9 Gm9 C9 Fmaj9 D7b9 Gm7 C9 Fmaj9 D7b9 Bbmaj7 Am7 Gm7 C7 Bbm7 Eb7 Abmaj7 D7b9 Gm9 C9 Fmaj9 D7b9 Gm7 C9 Fmaj9 E7b9');
bas(s,20,0,10,'K.......1.K....5..8.',12);bas(s,20,10,18,'K....8..5.K....8..5L',12);bas(s,20,18,26,'K....5..8.K..1.5..8L',13);
cmp(s,20,0,2,'H..H.S..H.H..HHS..H.');cmp(s,20,2,10,'h..h.s..h.h..hhs..h.','h..h.s..h.h.ss.s.ss.');cmp(s,20,10,18,'h....s....h..h.s..o.');cmp(s,20,18,26,'h..h.s..hhh..hhs..o.','h..s.s..s.s..sss.sss');
rip(1,s,40,1,'0--2-3-1--4--2-3-1--',29,'drop',8);
const VM="-5 D53 F52 A55 G53 F52|E55 -3 D52 E53 G52 D55|C58 A42 C53 E52 G55|F#55 Eb53 C52 D510|-5 D53 F52 Bb55 A53 G52|E53 G52 Bb55 A53 G52 E55|A58 G52 E53 C52 D55|";
a=mel(0,s+40,20,VM+"C53 D52 F#55 A510",'vend',14);echo(1,a,5,'drop',7);
mel(0,s+200,20,"D55 F53 A512|G55 E53 C512|Bb45 D53 F57 D55|E53 D52 C55 Bb43 G47|Db55 F53 Ab512|G55 F53 Db512|C55 Eb53 G57 Eb55|F#53 Eb52 D55 C53 A42 F#45",'flute',13);
rip(1,s+200,160,1,'2-----4-3-1----3--4-',29,'drop',9);
a=mel(0,s+360,20,VM+"D53 B42 G#45 E510",'vend',14);harm(1,a,'vend',9);
// VI  Clockwork - 7/8 (4+4+6)
s=sec('VI. Clockwork',14,28);
chs(s,14,'Am Am Am E7 Am Am F E Am Dm Bdim E7 Am E/G# C/G D/F# F C/E Bdim E7 Am Am F E Am Dm Bdim E7');
cmp(s,14,0,4,'t.T.t.T.t.T.t.',0,12);cmp(s,14,4,12,'h.t.h.t.s.t.h.','h.t.h.t.s.s.s.');cmp(s,14,12,20,'h.h.s.h.h.s.h.','h.h.s.h.s.s.ss');cmp(s,14,20,28,'C.hhs.hhh.s.hh','h.h.s.s.s.ssss',13);
bas(s,14,0,12,'1.8.5.1.8.5.L.',13);bas(s,14,12,20,'K.1.8.1.K.8.5.',13);bas(s,14,20,28,'K.8.F.1.K.8.L.',14);
rip(1,s,56,2,'3--4--5',29,'clock',9);
const CW="A42 C52 E54 D#52 E54|A42 C52 E54 F52 E54|A42 C52 F54 E52 D52 C52|B44 G#44 E56|A42 C52 E54 D#52 E54|D52 F52 A54 G#52 A54|B52 A52 F54 D52 F52 B42|";
a=mel(0,s+56,14,CW+"G#42 B42 D54 E56",'clock',15);echo(1,a,2,'clock',7);
mel(0,s+168,14,"E54 A54 G#52 A54|E54 G#54 F52 E54|E54 G54 F52 E54|F#54 A54 D56|C54 F54 A56|G54 E54 C56|D54 F54 G#56|B54 G#54 E56",'razor',13);
rip(1,s+168,112,1,'3-2-1-0-3-2-1-',29,'clock',9);
a=mel(0,s+280,14,CW+"G#52 B52 D64 B52 G#54",'razor',14);harm(1,a,'clock',11);
// the mainspring winds up: every turn is shorter than the last
s=sec('VI. Mainspring',90,1,1);chs(s,90,'E7');for(let r=0;r<90;r++)CH[r+s]=chord('E7');
{let r=s,n=40;[14,12,10,8,6,6,4,4,4,4,2,2,2,2,2].forEach((d,i)=>{put(r,0,n,I.clock[0],14);if(d>2)put(r+(d>>1),0,n+4,I.clock[0],11);put(r,1,n-5,I.clock[0],10);put(r,2,i%2?16:4,B.K,14);put(r,3,36,D[i%2?'T':'t'],13);if(d>4)put(r+(d>>1),3,36,D.H,11);r+=d;n++});
for(let i=0;r<s+90;r++,i++){put(r,3,36,D.S,8+i);put(r,0,n-(i%2)*6,I.razor[0],8+i);if(!i){put(r,2,16,OFF,14);put(r,1,49,OFF,10)}}}
// VII  Chase
s=sec('VII. The Chase',16,36);
chs(s,16,'Dm Dm Dm Bb C A7 Dm Gm Em7b5_A7 Dm Fm Db Eb C Fm Db Bbm C7 Fm Bbm Eb7 Ab Db Gm7b5 C7 A7 Dm Bb C A7 Dm Gm Bb C A7sus A7sus');
bas(s,16,0,34,'K.K.1.8.1.KK1.8.',14);cmp(s,16,0,2,'H.H.S.HSHSH.S.HS','X.H.S.HSHSH.SSSS',13);cmp(s,16,2,10,'h.h.s.hshsh.s.hs','h.h.s.hshs.ss.ss',13);cmp(s,16,10,18,'C.h.s.hshsh.s.hs','h.h.s.s.h.s.ssss',13);cmp(s,16,18,26,'h.h.s.hshsh.s.hs','s..s..s.s.s.ssss',13);cmp(s,16,26,34,'C.hhs.hshshhs.hs','h.h.s.hss.ssssss',13);
rip(1,s,32,1,'0010200100102034',29,'razor',9);put(s,0,0,OFF,14);
const CA="D51 A41 D51 F51 E51 D51 C51 E51 D54 A54|Bb41 D51 F51 Bb51 A51 F51 D51 F51 G54 F54|C51 E51 G51 C61 Bb51 G51 E51 G51 A52 G52 E54|C#51 E51 G51 A51 G51 E51 C#51 E51 A44 C#54|D51 A41 D51 F51 A51 F51 D51 F51 D64 C64|Bb51 G51 D51 G51 Bb51 A51 G51 F51 G54 D54|";
a=mel(0,s+32,16,CA+"E51 G51 Bb51 A51 G51 E51 D51 E51 C#51 E51 A51 G51 E51 C#51 A41 C#51|D52 F52 A52 D66 C54",'razor',14);echo(1,a,3,'razor',5);
a=mel(0,s+160,16,"C54 F54 G54 Ab54|Db64 C64 Ab58|Bb54 G54 Eb54 G54|E58 G54 C64|C54 F54 G54 Ab54|Db64 C64 Ab54 F54|Db62 C62 Bb54 Ab52 G52 F54|E54 G54 Bb54 C64",'hero',14);
rip(1,s+160,128,1,'3234323532343231',24,'razor',7);
const run=x=>x.split('|').map(b=>b.trim().split(' ').map(n=>n+'1').join(' ')).join('|');
a=mel(0,s+288,16,run("F5 C5 F5 Ab5 G5 F5 E5 F5 C6 Ab5 F5 Ab5 G5 F5 Eb5 C5|Db5 Bb4 Db5 F5 Eb5 Db5 C5 Db5 Bb5 F5 Db5 F5 Eb5 Db5 C5 Bb4|G5 Eb5 G5 Bb5 Ab5 G5 F#5 G5 Db6 Bb5 G5 Bb5 Ab5 G5 F5 Eb5|Eb5 C5 Eb5 Ab5 G5 Ab5 Bb5 Ab5 C6 Ab5 Eb5 Ab5 C6 Bb5 Ab5 G5|F5 Db5 F5 Ab5 Gb5 F5 E5 F5 Db6 Ab5 F5 Ab5 Gb5 F5 Eb5 Db5|Bb5 G5 Db5 G5 Bb5 Ab5 G5 F5 Db5 F5 G5 Bb5 Db6 Bb5 G5 F5|E5 C5 E5 G5 F5 E5 D#5 E5 Bb5 G5 E5 G5 C6 Bb5 G5 E5")+"|C#51 E51 G51 A51 Bb51 A51 G51 E51 C#52 E52 G52 A52",'razor',14);
rip(1,s+288,128,4,'5445',24,'under',11);
a=mel(0,s+416,16,CA+"D51 F51 Bb51 F51 D51 F51 Bb51 D61 C64 Bb54|C51 E51 G51 E51 C51 E51 G51 C61 D64 C64",'razor',15);harm(1,a,'razor',9);
put(s+544,2,root(9),B.s,14);put(s+544,3,36,D.X,14);mel(0,s+544,16,'A516|~G54 ~E54 ~D58','hero',14);mel(1,s+544,16,'D516|~D58 ~A48','under',11);
// VIII  Fog - a waltz, while the real clock keeps its own time
s=sec('VIII. Fog',24,14,2);
chs(s,24,'D D D G Em7 A D Bm G_A D Bbmaj7 C Dm7 G7sus');
for(let i=0;i<336;i+=10)put(s+i,3,36,D[i%20?'T':'t'],8);
bas(s,24,0,1,'x.......................');bas(s,24,6,14,'s.......................',9);
rip(1,s,336,4,'023132',24,'drop',10);
mel(0,s+48,24,"A44 D54 E54 F#512|B54 A54 F#54 D512|G44 B44 D54 E512|E54 F#54 E54 C#56 A46|A44 D54 E54 F#512|B54 A54 F#54 A512|G54 F#54 D54 E58 C#54|D524|D58 F58 A58|G516 E58|F54 A54 D64 C612|C68 A58 G58",'box',15);
// IX  Home - first in C, then the last turn of the key lifts it to D
const H1="A42 D52 E52 F#56 E52 D52|B53 A53 F#52 D54 E52 F#52|F#53 E53 D52 B44 D54|E58 C#52 D52 E54|A42 D52 E52 F#56 G52 A52|B53 A53 G52 D66 B52|G53 F#53 E52 C#54 E54|D512 -4";
const H2="A42 D52 E52 F#54 A52 F#52 E52|B53 D63 B52 A54 F#54|F#53 G53 F#52 D54 B44|E53 F#53 E52 C#54 A44|A42 D52 E52 F#54 A52 B52 A52|D63 B53 G52 A52 B52 G54|F#53 G53 E52 E52 D52 C#54|";
const HK="B44 D54 G56 F#52|E56 C#52 A44 E54|F#54 A54 C#66 B52|A53 F#53 D52 B44 D54|B53 A53 G52 D54 G54|A53 B53 C#62 E54 A54|D66 C#62 B54 A54|Bb54 G54 A54 C#54";
const HC="F#48 A48|G48 B44 A44|F#48 D44 F#44|C#48 E48|D44 F#44 A48|G48 B48|G44 B44 A44 G44|F#416";
const cH='D G Bm A D/F# G Em7_A D',cK='G A F#m Bm G A Bm Gm6_A7';
const GB='K...1.8.K.1.5.8L',GD='C.h.s.h.h.h.s.h.',GE='C.hhs.hhh.hhs.oh',FL='h.h.s.s.h.s.ssss';
s=sec('IX. Home (C)',16,28);TR=-2;
chs(s,16,cH+' '+cH+' '+cK+' G_A Bm_E7 Gm6_A7 B7');
bas(s,16,0,8,'K.......K...5.8.',13);bas(s,16,8,24,GB,14);bas(s,16,24,28,'K.1.K.1.K.1.K.1.',14);
cmp(s,16,0,8,'C...s...h.h.s.h.','h.h.s.h.s.s.ssss');cmp(s,16,8,16,GD,FL);cmp(s,16,16,24,GE,FL);cmp(s,16,24,28,'h.hhs.hhs.hhs.hh','s.s.s.s.ssssssss');
mel(0,s,16,H1,'hero',13);mel(1,s,16,HC,'under',10);
a=mel(0,s+128,16,H2+"D58 A42 B42 C#52 D52",'hero',14);harm(1,a,'under',10);
mel(0,s+256,16,HK,'lantern',14);rip(1,s+256,128,1,'3-4-5-4-3-4-5-43',24,'drop',10);
a=mel(0,s+384,16,"B54 D54 A54 C#54|D54 F#54 G#54 B54|Bb54 G54 A54 C#64|D#54 F#54 A54 B54",'hero',14);harm(1,a,'under',11);
TR=0;s=sec('IX. Home (D)',16,34);
chs(s,16,cH+' '+cK+' '+cH.replace('Bm','Bm7')+' G Gm6 D/A Bbdim Bm7 Gm6 A7sus A7 D D');
bas(s,16,0,32,'K.1.8.1.K.1.5.8L',15);bas(s,16,32,34,'K...............',14);cmp(s,16,0,8,GE,FL,14);cmp(s,16,8,16,'C.hhs.hsh.hhs.oh',FL,14);cmp(s,16,16,24,'C.h.s.hshsh.s.hs',FL,14);cmp(s,16,24,32,GE,'s..s..s.s.s.ssss',14);cmp(s,16,32,33,'C...............',0,14);
a=mel(0,s,16,H1.replace('D512 -4','D58 A54 D64'),'hero',15);harm(1,a,'under',12);
mel(0,s+128,16,HK,'hero',15);mel(1,s+128,16,"D44 G44 B48|C#44 E44 A48|A44 C#54 F#48|D44 F#44 B48|G44 B44 D58|E44 A44 C#58|F#44 B44 D58|Bb48 G44 E44",'lantern',11);
a=mel(0,s+256,16,H2+"D54 F#54 A54 D64",'hero',15);echo(1,a,3,'hero',6);
a=mel(0,s+384,16,"B58 A54 G54|Bb58 A54 G54|A56 F#52 D54 A44|C#54 E54 G54 Bb54|A54 D64 C#64 B54|Bb56 A52 G54 E54|D54 E54 G54 A54|C#64 B54 A54 E54|D516|~F#516",'hero',15);
harm(1,a.slice(0,-1),'under',11);
// X  The key in the door
s=sec('X. The Key in the Door',20,10);
chs(s,20,'Dmaj9 G/D Dmaj9 Gm6/D Dmaj9 Bbmaj7 A7sus Dmaj9 D D');
cmp(s,20,0,8,'t.........T.........',0,8);cmp(s,20,8,10,'x...................');bas(s,20,0,8,'d...................',9);bas(s,20,8,9,'s...................',9);bas(s,20,9,10,'x...................');
rip(1,s,160,2,'0-2134-321',29,'bell',8);rip(1,s+160,12,2,'012345',29,'box',9);
mel(0,s,20,"-8 A44 D54 E54|F#520|-8 B54 A54 F#54|E520|A44 D54 E54 F#58|A58 F512|E58 D512|D516 -4|-12 D68|-20",'flute',11);
put(s+172,0,59,I.box[0],12);
PD.forEach(p=>{if(G[p[0]]&&!G[p[0]][p[1]])put(...p)});
// ---- cut into patterns, sharing identical ones ----
const pats=[],ord=[],seen={};
S.forEach(([n,st,len,ch])=>{for(let o=0,i=1;o<len;o+=ch,i++){const rows=G.slice(st+o,st+Math.min(len,o+ch)),k=JSON.stringify(rows);if(seen[k]==null){seen[k]=pats.length;pats.push({name:n+' · '+i,loop:true,loopstart:0,loopend:rows.length,rows})}ord.push(seen[k])}});
return{schema:1,timingHz:60,framesPerRow:6,tempo:150,autoMacro:true,name:'The Long Way Home',artist:'Claude',subtitle:'By Claude · ten movements between 4 a.m. and the front door, for Kouzy',songOrder:ord,songLoop:true,playMode:'song',macroKeys:Array.from({length:10},(_,i)=>i),macros:M,patterns:pats};
}
