// Neon Tail — original composition and tracker programming by Claude.
// Drum and bass at 174 bpm on a 960 Hz engine clock, four PWM voices.
//  - Reese bass: a duty that moves in a straight line forever turns one pulse into
//    two detuned saws. Three duty cycles per 256 steps at 240 Hz is 2.8 Hz apart.
//  - Growl: the duty itself vibrates at audio rate, 45 Hz, while a slow curve opens it.
//  - Drums: random pitch jumps, 960 a second; the hats hop between six metal pitches.
// Rows are thirty-second notes. Lines are note + octave + length in sixteenths;
// '-' rests, '|' ends a bar. Bass notes add r reese, g growl, w wow or z zap.
import {blankMacro, parsePitch, wrap} from './engine.mjs';

export function neonTail(){
  const BAR=32, LEAD=0, SIDE=1, LOW=2, DRUM=3, TAU=Math.PI*2;
  const make=(n,f)=>Array.from({length:n},(_,i)=>f(i)), macros=[], bank={}, events=[], G={shift:0};
  let seed=174;
  const random=()=>{seed=(seed+0x6D2B79F5)|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};
  const pick=list=>list[Math.floor(random()*list.length)];

  // step -> [pitch, duty, volume, absolute?]. hold is the loop start of a sustained sound.
  const define=(name,{length,rate=1/16,hold,f})=>{
    const room=hold==null&&length<256, m=blankMacro(name,length+(room?1:0));
    Object.assign(m,{loopstart:hold??m.loopend-1,releaseMacro:null,rate});
    make(length,i=>{
      const [p,d,v,absolute]=f(i);
      m.pitches[i]=absolute?Math.round(p):wrap(Math.round(p));m.relative[i]=!absolute;
      m.duties[i]=Math.max(0,Math.min(255,Math.round(d)));m.volumes[i]=Math.max(0,Math.min(255,Math.round(v)));
    });
    if(hold==null)m.volumes[m.loopend-1]=0;
    bank[name]=macros.push(m)-1;
    return name;
  };
  // Noise steps, written for triggers at the highest base note (255).
  const quiet=d=>Math.min(1,.5/Math.sqrt(d/255*(1-d/255)));
  const step=(p,d,v)=>p<=255?[Math.max(0,p),d,v*quiet(d),true]:[Math.min(127,p-255),d,v*quiet(d)];
  const hop=(low,high,gap=6)=>{let last=-999;return i=>{const a=typeof low==='function'?low(i):low,b=typeof high==='function'?high(i):high;let p;do p=a+random()*(b-a);while(Math.abs(p-last)<Math.min(gap,(b-a)/4));return last=p;};};
  const metal=()=>{let last=0;return ()=>{let p;do p=pick([322,339,349,360,371,381])+Math.floor(random()*5)-2;while(Math.abs(p-last)<6);return last=p;};};
  const noise=(name,length,pitch,duties,volume,rate=1,hold)=>define(name,{length,rate,hold,f:i=>step(pitch(i),pick(duties),255*volume(i/960/rate))});
  const decay=k=>t=>Math.exp(-t/k), wide=[64,90,128];
  const HAT=make(3,n=>noise('Metal hat '+(n+1),96,metal(),wide,decay(.018+n*.005)));
  const OPEN=noise('Metal open hat',250,metal(),wide,t=>Math.exp(-t/.13)*Math.min(1,(.26-t)/.05));
  const CRASH=[0,256].map((from,n)=>noise(n?'Crash tail':'Crash',n?250:256,i=>i%2?metal()():hop(275,383)(i),wide,t=>{const u=t+from/480;return Math.exp(-u/.38)*Math.min(1,(1.054-u)/.25);},1/2));
  const snare=(name,length,skin,wires)=>{const p=hop(205,372);return define(name,{length,rate:1,f:i=>i<16||(i<64&&i%3===0)?[122-i*.45,128,250*skin*Math.exp(-i/62),true]:step(p(i),pick([40,...wide]),248*Math.exp(-i/wires))});};
  const SNARE=[snare('Snare 1',250,1,80),snare('Snare 2',250,1,68)], GHOST=[snare('Ghost 1',90,.55,20),snare('Ghost 2',90,.4,26)];
  const CLAP=noise('Clap',220,hop(215,350),[40,64,90],t=>{const k=t<.011?0:t<.023?.011:.023;return Math.exp(-(t-k)/(k===.023?.05:.0045));});
  const KICK=define('Kick',{length:76,rate:1/2,f:i=>[8+178*Math.exp(-i/7.5),128,255*Math.min(1,(78-i)/26),true]});
  const BOOM=define('Impact',{length:250,rate:1/4,f:i=>[150*Math.exp(-i/26),128,255*Math.exp(-i/95),true]});
  const RISE=make(4,n=>noise('Riser '+(n+1),256,hop(i=>150+n*45+i*.17,i=>250+n*33+i*.13),[24,40,64],()=>.62+.38*random(),1/2,0));
  const FALL=noise('Fall',250,hop(i=>310-i*1.05,i=>383-i*.9),wide,decay(.3),1/2);

  // Bass. Duty starts near the middle, so the two saws never cancel on the attack.
  const line=(i,cycles)=>(64+i*cycles)%256;
  define('Reese',{length:256,rate:1/4,hold:0,f:i=>[0,line(i,3),240]});
  define('Wide reese',{length:256,rate:1/4,hold:0,f:i=>[0,line(i,5),240]});
  define('Growl',{length:256,rate:1,hold:0,f:i=>[i<10?20-i*2:0,128+(28+82*Math.min(1,i/90))*Math.sin(TAU*12*i/256),245]});
  define('Wow',{length:250,rate:1,hold:249,f:i=>[0,i<130?10+118*Math.sin(i/130*Math.PI/2)+26*Math.sin(TAU*12*i/256)*(i/130):128-(i-130)*.72,245]});
  define('Zap',{length:120,rate:1/2,f:i=>[192*Math.exp(-i/16),60+i*.5,250*Math.exp(-i/70)]});
  define('Sub',{length:40,hold:39,f:i=>[0,128-Math.min(34,i*2),150+90*Math.exp(-i/9)]});
  // Leads, pads and plucks.
  const sway=i=>104+66*Math.asin(Math.sin(TAU*4*i/256))/(Math.PI/2), vib=i=>i<96?0:Math.round(1.3*Math.sin(TAU*6*i/256));
  define('Neon lead',{length:256,rate:1/4,hold:0,f:i=>[i<4?48:0,sway(i),230]});
  define('Neon lead long',{length:256,rate:1/4,hold:128,f:i=>[i<4?48:vib(i),sway(i),i<128?238-i*.25:206]});
  define('Neon slide',{length:256,rate:1/4,hold:128,f:i=>[i<26?-28+i*28/26:vib(i),sway(i),i<128?238-i*.25:206]});
  define('Second light',{length:256,rate:1/4,hold:0,f:i=>[0,70+34*Math.sin(TAU*3*i/256),165]});
  define('City pad',{length:256,rate:1/16,hold:16,f:i=>[0,128+92*Math.asin(Math.sin(TAU*(i-16)/60))/(Math.PI/2),Math.min(190,i*8)]});
  define('Glass pluck',{length:60,f:i=>[i<1?48:0,34+i,235*Math.exp(-i/9)]});
  define('Far echo',{length:30,f:i=>[0,80,150*Math.exp(-i/8)]});
  define('Fade',{length:9,f:i=>[0,110,140*Math.exp(-i/3)]});
  const hyper=shape=>{const name='Hyper stab '+shape.join('-');return bank[name]!=null?name:define(name,{length:80,rate:1/8,f:i=>[4*shape[(i>>1)%3]+(i<2?48:0),[30,46,64,90][i>>1]??118,240*Math.exp(-i/26)]});};

  const add=(channel,priority,row,length,name,pitch,volume)=>events.push({channel,priority,start:Math.round(row),end:Math.round(row)+Math.max(1,Math.round(length)),name,pitch,volume,id:events.length});
  const semi=s=>({C:0,D:2,E:4,F:5,G:7,A:9,B:11})[s[0]]+(s[1]==='#'?1:s[1]==='b'?-1:0);
  const third={'':[0,4,7],m:[0,3,7],7:[4,7,10],m7:[3,7,10],maj7:[4,7,11],m7b5:[3,6,10],sus:[0,5,7]};
  const chord=text=>{const [,r,q]=/^([A-G][b#]?)(.*)$/.exec(text), n=semi(r)+G.shift, v=third[q].map(t=>33+(n+t+3)%12).sort((a,b)=>a-b);return {tones:v.map(x=>x%12),low:v[0],shape:v.map(x=>x-v[0])};};
  const notes=(text,bar)=>text.split('|').flatMap((part,b)=>{
    let x=0;
    const list=part.trim().split(' ').map(k=>{const m=/^(?:([A-G][#b]?\d)|-)(\d+)([rgwz]?)$/.exec(k),n={row:(bar+b)*BAR+x*2,length:+m[2]*2,pitch:m[1]?parsePitch(m[1])+G.shift*4:null,kind:m[3]};x+=+m[2];return n;});
    if(x!==16)throw new Error('Bar '+b+' has '+x+': '+part);
    return list.filter(n=>n.pitch!==null);
  });
  const chords=(text,bar)=>text.split(' ').map((c,i)=>({...chord(c),row:(bar+i)*BAR}));
  const lead=(list,volume,echo=0)=>list.forEach((n,i)=>{
    const before=list[i-1], leap=before&&before.row+before.length===n.row&&n.pitch-before.pitch>=16;
    add(LEAD,3,n.row,n.length>2?n.length-1:n.length,n.length<4?'Neon lead':leap&&n.length>=6?'Neon slide':'Neon lead long',n.pitch,volume);
    if(echo)add(LEAD,1,n.row+6,4,'Far echo',n.pitch,echo);
  });
  const harmony=(list,harmonies,volume)=>list.forEach(n=>{
    const h=harmonies.findLast(c=>c.row<=n.row);let p=n.pitch/4-3;while(!h.tones.includes(p%12))p--;
    add(SIDE,3,n.row,Math.max(1,n.length-1),'Second light',p*4,volume);
  });
  const bass=(list,volume=14)=>list.forEach(n=>add(LOW,2,n.row,n.kind==='z'?4:n.length-(n.length>2?.4:0),{r:n.length>10?'Wide reese':'Reese',g:'Growl',w:'Wow',z:'Zap','':'Sub'}[n.kind],n.pitch,volume));
  const stabs=(harmonies,patterns,volume)=>harmonies.forEach((h,i)=>[...patterns[i%patterns.length]].forEach((c,x)=>{if(c!=='.')add(SIDE,2,h.row+x*2,5,hyper(h.shape),h.low*4,Math.min(15,volume+(c==='x'?0:-3)));}));

  // One character per sixteenth. H h hats, O open, S snare, s ghost, C clap, c crash,
  // r a pair of thirty-seconds, K kick (on the bass voice).
  const drums=(bar,rows,scale=1)=>rows.forEach((text,b)=>[...text].forEach((c,x)=>{
    const row=(bar+b)*BAR+x*2, v=n=>Math.max(1,Math.round(n*scale));
    if(c==='H')add(DRUM,5,row,2,pick(HAT),255,v(14));
    if(c==='h')add(DRUM,5,row,2,pick(HAT),255,v(9));
    if(c==='O')add(DRUM,5,row,6,OPEN,255,v(13));
    if(c==='S')add(DRUM,6,row,5,SNARE[b%2],255,v(15));
    if(c==='s')add(DRUM,5,row,2,GHOST[x%2],255,v(13));
    if(c==='C')add(DRUM,6,row,5,CLAP,255,v(15));
    if(c==='r'){add(DRUM,5,row,1,GHOST[0],255,v(11));add(DRUM,5,row+1,1,GHOST[1],255,v(13));}
  }));
  const kicks=(bar,rows,volume=15)=>rows.forEach((text,b)=>[...text].forEach((c,x)=>{if(c==='K')add(LOW,9,(bar+b)*BAR+x*2,2,KICK,144,volume);}));
  const crash=(bar,channel=SIDE,volume=15)=>{add(channel,1,bar*BAR,12.8,CRASH[0],255,volume);add(channel,1,bar*BAR+13,13,CRASH[1],255,volume);};
  const riser=(from,to,low,high)=>{const n=Math.round((to-from)*BAR/8);for(let i=0;i<n;i++)add(SIDE,1,from*BAR+i*8,8,RISE[Math.min(3,Math.floor(i/n*4))],255,Math.round(low+(high-low)*i/n));};
  const breaks=['H.h.S.hsh.H.S.hs','h.H.S.hshsO.S.Hh','HhH.SshsH.h.S.sH','h.HsS.HshsH.SsSs','O.h.S.Osh.H.S.hs','H.hsS.hsHsh.SsHh','h.O.S.hsO.hsS.Hs','H.h.S.hsS.sSSrSS'];
  const feet=['K.........K.....','K..K......K.....','K.........K..K..','K.K.......K.....','K.....K...K.....','K..K.....KK.....','K.........K.K...','K.K....K..K.....'];
  const turn=(list,by)=>list.map((_,i)=>list[(i+by)%list.length]);

  const hook=["C52 F52 -1 G51 Ab53 G51 F52 C52 Eb52","F53 Ab53 -2 C62 Bb52 Ab52 F52","Eb52 Ab52 -1 Bb51 C63 Bb51 Ab52 Eb52 G52","Bb53 G53 -2 Eb52 F52 G54","C52 F52 -1 G51 Ab53 Bb51 C62 Db62 C62","Ab56 F52 Ab52 C62 Bb52 Ab52","Bb53 Ab53 F52 Db52 F52 Ab54","G56 E52 G52 Bb52 C64"];
  const riff=["F13r -1 F21g F11r Eb22w F12g -1 F11g C22w Ab12g","Db23r -1 Db21g Ab11r C22w Db22g F22w Ab14r","Ab13r -1 Ab21g G11r Ab12w Eb22g -2 C22w Eb22g","Eb23r Bb11g Eb22w G12g Bb12w Db22g D21g Eb21g Eb22w",
    "F16r F21g Eb21g F22w C22w Ab12g Bb12g","Db22g Db22w -1 Db21g Ab12r F22w Ab22g Db22w C22g","Bb13r -1 Bb11g Db21g F22w Bb22g Ab22w F22g Db22w","C24r E22w G22g C22w Bb12g G12w E12g"];
  const loop='Fm Db Ab Eb Fm Db Bbm C';

  // 0-7  Rooftops at night: pads, a far hat, the hook in pieces.
  add(LOW,1,0,BAR*4-2,'Wide reese',parsePitch('F1'),6);add(LOW,1,BAR*4,BAR*2-1,'Wide reese',parsePitch('Db1'),7);add(LOW,1,BAR*6,BAR*2-1,'Wide reese',parsePitch('C1'),8);
  notes("Ab416|C516|Bb416|G48 C58|Ab416|F48 Ab48|Bb48 Db58|C512 -4",0).forEach(n=>add(SIDE,2,n.row,n.length-1,'City pad',n.pitch,11));
  notes("-16|C52 F52 -1 G51 Ab52 -8|-8 G51 F51 C52 Eb52 -2|-16|F52 Ab52 -2 C62 -8|-4 Bb52 Ab52 F52 -6|C52 F52 -1 G51 Ab52 Bb51 C61 Db62 C62 -2|G52 E52 G52 Bb52 C62 -6",0)
    .forEach(n=>{add(LEAD,3,n.row,n.length,'Glass pluck',n.pitch,12);add(LEAD,1,n.row+6,4,'Far echo',n.pitch,8);add(LEAD,1,n.row+12,4,'Far echo',n.pitch,5);});
  drums(0,['........h.......','....h.......h...','..h...h...h...h.','h...h.h.h...h.hh'],.5);
  drums(4,['H...h...H...h.h.','H.h.H...H.h.H.hh','H.h.H.hhH.h.H.hO','H.hhH.hhHhhhHhhh'],.75);
  // 8-15  Down the fire escape: half-time beat, sub bass, then the wind-up.
  {
    const h=chords('Fm Db Ab Eb Fm Db Bbm C',8);
    stabs(h.slice(0,6),['x.....x...x.....','..x...x...o..x..','x..x......x...x.','..x..x....x.o...'],11);
    bass(notes("F18 F13 -1 C22 Eb22|Db28 Db23 -1 Ab14|Ab18 Ab13 -1 Eb22 G12|Eb28 Bb14 D22 Eb22|F16r F22 Ab12w C22w F22w Eb22w|Db26r Ab12 F22w Ab22w Db22w C22w",8),13);
    lead(notes("C54 F54 Ab58|Ab56 F52 C58|Eb54 Ab54 C66 Bb52|Bb58 G58",8),9,5);
    lead(notes("C52 F52 -1 G51 Ab53 G51 F52 -4|F53 Ab53 -2 C64 -4",12),10,5);
    drums(8,['H.h.h.h.S.h.h.hh','H.h.h.hsS.h.O.h.','H.hsh.h.S.hsh.hh','H.h.O.h.S.h.S.ss','H.hsS.hsH.h.S.hs','H.hsS.hsHsO.Srrr']);
    kicks(8,['K.....K...K.....','K..K......K.....','K.....K....K....','K..K..K...K.....','K.........K.....','K..K......K.....']);
  }
  // Two bars of wind-up: the snare roll keeps doubling its speed, then the last beat is empty.
  const windup=(bar,h)=>{
    for(let r=0;r<56;){const t=r/64;add(DRUM,7,bar*BAR+r,2,t<.4?SNARE[(r>>2)%2]:GHOST[r%2],255,Math.min(15,Math.round(7+9*t)));r+=t<.25?8:t<.5?4:t<.75?2:1;}
    riser(bar,bar+1.75,4,14);
    // An arpeggio climbs through the chord until it runs out of notes.
    for(let i=0;i<28;i++){const c=h[i>>4], p=c.low+c.shape[i%3]+(i%6>2?12:0)+(i>19?12:0);add(LEAD,3,bar*BAR+i*2,2,'Neon lead',(p>62?p-12:p)*4,7+Math.round(i/5.5));}
    add(LOW,2,bar*BAR,32,'Wide reese',h[0].root*4,10);add(LOW,2,(bar+1)*BAR,24,'Wide reese',h[1].root*4,13);
  };
  const rooted=(text,bar)=>chords(text,bar).map((h,i)=>({...h,root:((semi(text.split(' ')[i].replace(/m.*|7|sus/g,''))+G.shift)%12+12)%12}));
  windup(14,rooted('Bbm C',14));
  // 16-31  First drop: eight bars of bass talking, then the hook runs over it.
  const drop=(bar,riffs,feetTurn,breakTurn)=>{bass(notes(riffs.join('|'),bar),13);kicks(bar,riffs.map((_,i)=>turn(feet,feetTurn)[i%8]));drums(bar,riffs.map((_,i)=>i===riffs.length-1?breaks[7]:turn(breaks.slice(0,7),breakTurn)[i%7]));};
  crash(16);add(LOW,10,16*BAR,3,BOOM,144,15);
  drop(16,riff,0,0);
  stabs(chords(loop,16).slice(1),['......x..x......','..........x..x..','...x..x.........','..........x...x.','......x.....x..x','...x......x.....','x..x..x..x..x.x.'],15);
  lead(notes("-16|-12 C62 Ab52|-16|-10 Eb62 -1 Bb51 G52|-16|-12 Ab52 C62|-16|C52 E52 G52 Bb52 C62 E52 G52 Bb52",16),12,6);
  {
    crash(24);
    drop(24,[riff[4],riff[5],riff[2],riff[3],riff[0],riff[1],riff[6],riff[7]],3,2);
    const tune=notes(hook.join('|'),24), h=chords(loop,24);
    lead(tune,11);stabs(h.slice(1),['....x.....x.....','..x.......x..x..','......x...x.....','..x..x..........','..........x..x..','....x.....x...x.','x.x...x.x...x...'],13);
  }
  // 32-39  Above the clouds: no drums, just the city and a long melody.
  crash(32,DRUM,12);
  {
    const h=rooted('Fm Db Ab Eb Bbm Fm Gm7b5 C',32);
    lead(notes("C54 F54 G54 Ab54|Ab56 G52 F58|Eb54 Ab54 Bb54 C64|Bb56 Ab52 G58|Db64 C64 Bb54 Ab54|C68 Ab54 F54|Bb54 Ab54 G54 F54|E58 G58",32),12);
    notes("Ab416|F48 Ab48|C516|Bb48 Eb58|F58 Db58|F58 C58|Db58 Bb48|C516",32).forEach(n=>add(SIDE,2,n.row,n.length-1,'City pad',n.pitch,12));
    h.forEach((c,i)=>add(LOW,2,c.row,BAR-1,i%2?'Reese':'Wide reese',[5,1,8,3,10,8,7,0][i]*4,8+(i>>1)));
    drums(34,['........h...h...','h...h...h...h.h.','h...h.h.h...h.hh','h.h.h.h.h.h.h.hh','H.h.h.h.C.h.h.hh','H.h.h.hhC.h.hhhh'],.7);
  }
  // 40-47  Running again, faster footsteps, and a second wind-up.
  {
    const h=rooted('Db Eb Fm Ab Db Eb',40);
    h.forEach((c,b)=>{for(let i=0;i<16;i++){const k=[0,1,2,1,2,3,2,1,0,2,1,3,2,3,1,2][(i+b*3)%16], p=c.low+c.shape[k%3]+12*(k/3|0)+(b>3?12:0);add(LEAD,3,c.row+i*2,2,'Neon lead',(p>62?p-12:p)*4,8+b);}});
    bass(notes("Db24r Db24 Ab14 Db24|Eb24r Eb24 Bb14 Eb24|F14r F24 C24 F24w|Ab14r Ab24 Eb24 Ab24w|Db22r Db22 Db22w Db22 Ab12 Ab22w Db22 F22w|Eb22r Eb22 Eb22w Eb22 Bb12 Bb22w Eb22 G22w",40),13);
    kicks(40,['K...K...K...K...','K...K...K...K...','K...K...K...K...','K...K...K..K..K.','K...K...K...K...','K...K...K.K.K.K.'],14);
    drums(40,['..H...H...H...H.','..H..hH...H..hH.','..H.C.H...H.C.H.','.hH.C.H..hH.C.Hh','.hHhC.Hh.hHhC.Hh','.hHhC.HhC.HhCrCr']);
    stabs(h.slice(2),['..x...x...x...x.'],9);
    windup(46,rooted('C C7',46));
  }
  // 48-63  Second drop. Four new bars, four in half time, then up a whole tone for the end.
  crash(48);add(LOW,10,48*BAR,3,BOOM,144,15);
  drop(48,["F12g F21g F11g C22w F12g Ab12w F21g F11g Eb22w Bb12g","Db24r Ab11g Db21g F22w Ab22w Db22g Ab14r","Bb12g Bb21g Bb11g F22w Db22w Bb12g Ab14r Bb12z","C22g C21g C11g G12w Bb12w C22w E22w G22w C22g"],5,4);
  lead(notes("-8 C62 Ab52 F52 C52|-4 F52 Ab52 -2 Db62 C62 Ab52|-8 Bb52 F52 Db52 F52|G52 -2 Bb52 -2 C62 Bb52 G52 E52",48),12,6);
  stabs(chords('Fm Db Bbm C',48).slice(1),['x..x........x...','x..x..x.........','..x...x.....x...'],14);
  bass(notes("F18r Eb24g F24w|Db28r C24g Db24w|Bb18r Ab14g Bb14w|C28r D22w E22w F22w G22w",52),15);
  kicks(52,['K.....K.........','K..K......K.....','K.....K....K....','K..K..K..K..K.K.']);
  drums(52,['H.h.h.h.S.h.hshh','H.hsh.O.S.hsh.hh','H.h.hsh.S.hrh.O.','H.hsh.hsS.S.SrSr']);
  lead(notes("F56 G52 Ab58|Ab56 F52 C68|Db66 C62 Bb58|C64 Bb54 G54 E54",52),12);
  harmony(notes("F56 G52 Ab58|Ab56 F52 C68|Db66 C62 Bb58|C64 Bb54 G54 E54",52),chords('Fm Db Bbm C',52),11);
  G.shift=2;
  crash(56);
  drop(56,[riff[0],riff[1],riff[2],riff[3],riff[4],riff[5],riff[6],riff[7]],1,5);
  {const tune=notes(hook.join('|'),56);lead(tune,12);harmony(tune.filter(n=>n.length>=4),chords(loop,56),11);}
  // 64-71  Gone around the corner.
  crash(64,DRUM,13);
  notes("Bb416|G48 Bb48|D516|C58 F58|Bb416|C58 A48|Bb416|-16",64).forEach(n=>add(SIDE,2,n.row,n.length-1,'City pad',n.pitch-(G.shift*4),11));
  bass(notes("F116r|Db216r|Ab116r|Eb216r|F116r|C28r C18r|F116r|-16",64),10);
  drums(65,['H.h.h.h.S.h.h.hh','H.h.h.h.S.h.O.h.','H.h.h.h.C.h.h.h.','h...h...C...h...','h.......h.......'],.7);
  kicks(65,['K.....K...K.....','K..K......K.....','K.....K.........','K...............'],12);
  notes("-4 C52 F52 -1 G51 Ab52 -4|-16|-4 Eb52 Ab52 -1 Bb51 C62 -4|-16|C52 F52 -1 G51 Ab52 Bb51 C61 -6|-4 G52 E52 C52 -6|F52 -14|-16",64)
    .forEach(n=>{add(LEAD,3,n.row,n.length,'Glass pluck',n.pitch,12);add(LEAD,1,n.row+6,4,'Far echo',n.pitch,8);add(LEAD,1,n.row+12,4,'Far echo',n.pitch,5);});
  add(DRUM,3,70*BAR,24,FALL,255,9);add(LOW,3,71*BAR,20,BOOM,144,12);
  G.shift=0;

  // Flatten to four voices.
  const total=72*BAR, rows=make(total,()=>[null,null,null,null]);
  events.slice().forEach(e=>{if(/^(Neon|Second|City|Wide|Reese|Growl|Wow|Sub)/.test(e.name))events.push({...e,priority:.5,start:e.end,end:e.end+4,name:'Fade',id:events.length});});
  const silent=blankMacro('Silence',1);Object.assign(silent,{releaseMacro:null,rate:1/16});silent.volumes[0]=0;silent.duties[0]=0;
  const OFF=macros.push(silent)-1;
  for(let channel=0;channel<4;channel++){
    const owner=Array(total).fill(null);
    events.filter(e=>e.channel===channel).sort((a,b)=>a.priority-b.priority||a.start-b.start||a.id-b.id).forEach(e=>{for(let r=Math.max(0,e.start);r<Math.min(total,e.end);r++)owner[r]=e;});
    let last=null;
    for(let r=0;r<total;r++){
      const e=owner[r];
      if(e===last&&r%(BAR*4))continue;
      if(!e){if(last)rows[r][channel]={base:0,macro:OFF,volume:0};last=null;continue;}
      if(!Number.isInteger(e.pitch)||e.pitch<0||e.pitch>255)throw new Error(e.name+' '+e.pitch+' at bar '+r/BAR);
      // One-shot sounds covered by a drum do not start again halfway through.
      const late=r>e.start&&macros[bank[e.name]].loopstart===macros[bank[e.name]].loopend-1&&!/Sub|Wow/.test(e.name);
      rows[r][channel]=late?{base:0,macro:OFF,volume:0}:{base:e.pitch,macro:bank[e.name],volume:e.volume};
      last=e;
    }
  }
  const names=['Rooftops 1','Rooftops 2','Fire escape','Wind-up','Drop 1a','Drop 1b','Hook 1','Hook 2','Above the clouds 1','Above the clouds 2','Running','Wind-up 2','Drop 2','Half time','Up a tone 1','Up a tone 2','Around the corner','Gone'];
  return {schema:1,timingHz:960,framesPerRow:41,tempo:149,autoMacro:true,name:'Neon Tail',artist:'Claude',
    subtitle:'By Claude · 174 bpm drum and bass, with a bass that is two saws in one pulse',
    macros,patterns:names.map((name,i)=>({name,loop:true,loopstart:0,loopend:BAR*4,rows:rows.slice(i*BAR*4,(i+1)*BAR*4)})),
    playMode:'song',songLoop:true,songOrder:names.map((_,i)=>i),macroKeys:make(10,i=>i)};
}
