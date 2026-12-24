// Afterglow — original composition and tracker programming by Claude.
// The morning after Neon Tail: its F-minor hook, turned around over warm A-flat chords.
// Two-step garage at 132 bpm on the 1920 Hz engine clock, four PWM voices.
//  - Hats, shaker, claps and risers jump to a random pitch 1920 times a second. 256 steps
//    last 0.13 s at that speed, so longer noise is a chain of macros, seven rows each.
//  - The pump: every kick pushes the chords down with volume-only rows, and they swell back.
//  - Two saws in one pulse again (a duty that moves in a straight line), but slow and soft.
//  - Musical macros use the 1/32 or 1/16 divider: 60 or 120 Hz.
// Rows are 1/24 of a beat, so the swing sits between the sixteenths.
// Lines: note + octave + length in sixteenths, '-' rests, '|' ends a bar.
import {blankMacro, parsePitch, wrap} from './engine.mjs';

export function afterglow(){
  const BAR=96, CLOCK=1920, LINK=7, LEAD=0, SIDE=1, LOW=2, DRUM=3, TAU=Math.PI*2;
  const rowTime=40*150/165/CLOCK*1000, linkTime=LINK*rowTime;
  const make=(n,f)=>Array.from({length:n},(_,i)=>f(i)), macros=[], bank={}, events=[], hits=[], kicks=[];
  const generator=state=>()=>{state=(state+0x6D2B79F5)|0;let t=Math.imul(state^state>>>15,1|state);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};
  const random=generator(132), grain=generator(1920), pick=(list,by=random)=>list[Math.floor(by()*list.length)];

  const define=(name,{length,rate=1/32,hold,f})=>{
    const m=blankMacro(name,length+(hold==null&&length<256?1:0));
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
  const loudness=d=>Math.min(1,.46/Math.sqrt(d/255*(1-d/255)));
  const hop=()=>{let last=-999;return (lo,hi)=>{let p;do p=lo+grain()*(hi-lo);while(Math.abs(p-last)<Math.min(7,(hi-lo)/4));return last=p;};};
  const noise=(name,ms,low,high,duties,volume)=>{
    const next=hop(), at=(x,t)=>typeof x==='function'?x(t):x, count=Math.max(1,Math.ceil((ms-8)/linkTime));
    return make(count,n=>{
      const from=n*linkTime;
      return define(name+(count>1?' · '+(n+1):''),{length:Math.min(256,Math.ceil((ms-from)*CLOCK/1000)),rate:1,f:i=>{
        const t=from+i*1000/CLOCK, p=next(at(low,t),at(high,t)), d=pick(duties,grain), v=255*volume(t)*loudness(d);
        return p<=255?[Math.max(0,p),d,v,true]:[p-255,d,v];
      }});
    });
  };
  const wide=[40,64,90,128], decay=k=>t=>Math.exp(-t/k);
  const HAT=make(4,n=>noise('Closed hat '+(n+1),72,312,383,wide,decay(13+n*4)));
  const OPEN=make(2,n=>noise('Open hat '+(n+1),264,304,383,wide,t=>Math.exp(-t/(105+n*25))*Math.min(1,(264-t)/50)));
  const SHAKER=make(3,n=>noise('Shaker '+(n+1),95,326,383,[24,40,64],t=>.8*Math.sin(Math.min(1,t/(30+n*9))*Math.PI/2)*Math.exp(-Math.max(0,t-30-n*9)/17)));
  const CLAP=make(2,n=>noise('Clap '+(n+1),235,218,356,[40,64,90],t=>{const g=[0,10+n,21+n*2], k=g.findLastIndex(x=>t>=x);return (k<2?Math.exp(-(t-g[k])/4.5):Math.exp(-(t-g[2])/54))*Math.min(1,(235-t)/30);}));
  const RIM=noise('Finger snap',46,250,330,[24,40],decay(9));
  const RISE=make(25,n=>noise('Sunrise '+(n+1),133,196+n*4.5,270+n*4.7,[24,40,64],()=>.62+.38*grain())[0]);
  const WASH=noise('Cymbal wash',1050,t=>300-t*.04,383,wide,t=>Math.min(1,t/6)*Math.exp(-t/330)*Math.min(1,(1050-t)/250));
  const KICK=define('Kick',{length:52,rate:1/8,f:i=>[7+150*Math.exp(-i/4.4),128,255*Math.min(1,(54-i)/20),true]});

  // The two saws again: one step of duty per tick, so they drift slowly past each other.
  define('Sun bass',{length:256,rate:1/8,hold:0,f:i=>[0,(64+i)%256,240]});
  define('Organ bass',{length:70,hold:69,rate:1/16,f:i=>[i<3?48:0,128-Math.min(40,i),110+140*Math.exp(-i/22)]});
  define('Bounce',{length:60,rate:1/16,f:i=>[i<2?-10:0,34+94*Math.exp(-i/13),250*Math.exp(-i/30)]});
  const sway=(i,n,deep)=>104+deep*Math.asin(Math.sin(TAU*n*i/256))/(Math.PI/2), vib=i=>i<70?0:Math.round(1.2*Math.sin(TAU*12*i/256));
  define('Glow lead',{length:256,rate:1/16,hold:64,f:i=>[i<2?48:vib(i),sway(i,6,52),i<64?245-i*.75:197]});
  define('Glow slide',{length:256,rate:1/16,hold:64,f:i=>[i<11?-22+i*2:vib(i),sway(i,6,52),i<64?245-i*.75:197]});
  define('Morning strings',{length:256,rate:1/16,hold:32,f:i=>[0,sway(i-32,8,70),i<32?30+170*Math.sin(i/64*Math.PI):200]});
  define('Low strings',{length:256,rate:1/16,hold:64,f:i=>[0,sway(i,8,62),i<64?170*Math.sin(i/128*Math.PI):170]});
  define('Second light',{length:256,rate:1/16,hold:32,f:i=>[0,74+22*Math.sin(TAU*4*i/256),i<32?200-i*1.5:152]});
  // A chopped "ah": the duty opens like a mouth, and a tiny pitch dip makes it sound sung.
  define('Chopped voice',{length:90,rate:1/16,f:i=>[i<6?-7+i:i>60?-(i-60)*.4:vib(i+50),i<14?14+i*6:98-14*Math.sin(i*.35),235*Math.min(1,(i+2)/6)*Math.min(1,(90-i)/30)]});
  define('Glass',{length:70,f:i=>[i<1?76:i<3?48:0,40,220*Math.exp(-i/11)]});
  define('Echo',{length:26,f:i=>[0,84,170*Math.exp(-i/8)]});
  define('Fade',{length:20,rate:1/16,f:i=>[0,104,135*Math.exp(-i/6)]});
  const shaped=(kind,shape,spec)=>{const name=kind+' '+shape.join('-');return bank[name]!=null?name:define(name,spec);};
  const stab=shape=>shaped('Organ stab',shape,{length:64,rate:1/16,f:i=>[4*shape[(i>>1)%3]+(i<2?48:0),[36,56,76,96][i>>1]??116,238*Math.exp(-i/21)]});
  const held=shape=>shaped('Pump chord',shape,{length:240,rate:1/16,hold:0,f:i=>[4*shape[(i>>1)%3],96+44*Math.sin(TAU*i/120),178]});

  const add=(channel,priority,row,length,name,pitch,volume)=>events.push({channel,priority,start:Math.round(row),end:Math.round(row)+Math.max(1,Math.round(length)),name,pitch,volume,id:events.length});
  const hit=(row,chain,volume,length=40)=>hits.push({row:Math.round(row),chain,volume,length});
  const kick=(row,volume=15,pump=true)=>{add(LOW,9,row,3,KICK,144,volume);if(pump)kicks.push(Math.round(row));};
  const at=x=>{const w=Math.floor(x);return Math.floor(w/2)*12+(w%2?7:0)+(x-w)*6;};

  const semi=s=>({C:0,D:2,E:4,F:5,G:7,A:9,B:11})[s[0]]+(s[1]==='#'?1:s[1]==='b'?-1:0);
  const quality={'':[0,4,7],maj7:[4,7,11],maj9:[4,11,14],m7:[3,7,10],m9:[3,10,14],9:[4,10,14],7:[4,7,10],'7b9':[4,10,13],sus:[5,10,14]};
  const chord=text=>{const [,r,q]=/^([A-G][b#]?)(.*)$/.exec(text), n=semi(r), v=quality[q].map(t=>30+(n+t+6)%12).sort((a,b)=>a-b);return {tones:v.map(x=>x%12),low:v[0],top:v[2],shape:v.map(x=>x-v[0]),bass:1+(n+11)%12,fifth:7};};
  const chart=('Dbmaj9 Cm7 Fm9 Eb9 '+
    'Dbmaj9 Cm7 Fm9 Eb9_Abmaj7 Bbm7 Eb9 Abmaj7 C7b9 '+
    'Dbmaj9 Cm7 Fm9 Eb9_Abmaj7 Bbm7 Eb9 Abmaj7 C7b9 '+
    'Dbmaj7 Cm7 Bbm7 Abmaj7 Dbmaj7 Eb F C7b9 '+
    'Dbmaj9 Cm7 Fm9 Eb9_Abmaj7 Bbm7 Eb9 Abmaj7 C7b9 '+
    'Dbmaj9 Eb9 Cm7 Fm9 Dbmaj9 Eb9 Cm7_Fm9 Bbm7_Eb9 '+
    'Dbmaj9 Cm7 Fm9 Eb9_Abmaj7 Dbmaj9 Eb9 Abmaj7 Abmaj7').split(' ').map(c=>c.split('_').map(chord));
  const total=chart.length*BAR, harmony=x=>{const b=Math.min(chart.length-1,Math.floor(x/16));return chart[b][Math.floor(x%16*chart[b].length/16)];};
  const notes=(text,start)=>text.split('|').flatMap((bar,b)=>{
    let x=(start+b)*16;
    const list=bar.trim().split(' ').map(k=>{const m=/^(?:([A-G][#b]?\d)|-)(\d+)$/.exec(k),n={x,length:+m[2],pitch:m[1]?parsePitch(m[1]):null};x+=n.length;return n;});
    if(x!==(start+b+1)*16)throw new Error('Bar '+(start+b)+': '+bar);
    return list.filter(n=>n.pitch!==null);
  });
  const sing=(list,volume,echo=0)=>list.forEach((n,i)=>{
    const s=at(n.x), e=at(n.x+n.length), before=list[i-1], leap=before&&before.x+before.length===n.x&&n.pitch-before.pitch>=16&&n.length>=3;
    add(LEAD,3,s,(e-s)*(n.length>2?.88:.94),leap?'Glow slide':'Glow lead',n.pitch,volume);
    if(echo){add(LEAD,1,at(n.x+3),13,'Echo',n.pitch,echo);add(LEAD,.8,at(n.x+6),13,'Echo',n.pitch,Math.max(1,echo-3));}
  });
  const line=(list,channel,name,volume,priority=3)=>list.forEach(n=>{const s=at(n.x);add(channel,priority,s,(at(n.x+n.length)-s)*.95,name,n.pitch,volume);});
  const under=(list,volume)=>line(list.map(n=>{let p=n.pitch/4-3;while(!harmony(n.x).tones.includes(p%12))p--;return {...n,pitch:p*4};}),SIDE,'Second light',volume);

  // Drums. One character per sixteenth: K kick, c clap, h H hats, O open, s shaker, r snap.
  const groove=(bar,patterns,{scale=1,pump=true}={})=>patterns.forEach((text,b)=>[...text].forEach((c,x)=>{
    const row=at((bar+b)*16+x), v=n=>Math.max(1,Math.round(n*scale));
    if('Kk'.includes(c))kick(row,c==='K'?15:12,pump);
    if('cC'.includes(c)){hit(row+(c==='c'?1:0),CLAP[b%2],v(15));if(c==='C')kick(row,15,pump);}
    if(c==='h')hit(row,pick(HAT),v(6),6);
    if(c==='H')hit(row,pick(HAT),v(11),8);
    if(c==='O')hit(row,OPEN[(x>>2)%2],v(11),14);
    if(c==='s')hit(row,pick(SHAKER),v(8),6);
    if(c==='r')hit(row,RIM,v(10),4);
  }));
  // Kicks live on the bass voice, so they are written next to the hats that fall on them.
  const feet=(bar,patterns,pump=true)=>patterns.forEach((text,b)=>[...text].forEach((c,x)=>{if(c==='K')kick(at((bar+b)*16+x),15,pump);}));
  const step=['h.O.c.Osh.Oscs.O','hsO.c.OhhsO.c.Or','h.Osc.O.h.OscsOh','hsO.crOsh.Osc.Oh','h.Ohc.Osh.O.csOs','hsO.c.OshsOrc.O.','h.Osc.Ohh.Osc.Os','hsO.crO.hsOhcrsh'];
  const legs=['K.........K.....','K......K..K.....','K.....K...K.....','K.........K..K..','K..K......K.....','K.........K....K','K......K..K..K..','K.........K.K...'];
  const four=['H.Osc.Osh.Oscs.O','hsO.c.OshsO.crOs','H.Osc.Os.sOscsOh','hsOrc.Osh.Osc.Oh','H.Osc.Osh.OscrO.','hsO.csOshsO.c.Os','H.Osc.Os.sOscsOh','hsO.crOshsOhcchh'];
  const riff=[[[0,3,0,'o'],[3,1,12,'b'],[6,2,7,'o'],[8,2,12,'b'],[10,3,0,'o'],[14,2,-1,'o']],[[0,2,0,'o'],[3,2,12,'b'],[7,3,0,'o'],[11,1,12,'b'],[12,2,7,'o'],[15,1,-1,'b']],
    [[0,4,0,'o'],[6,1,12,'b'],[7,1,12,'b'],[8,2,0,'o'],[10,4,7,'o'],[14,1,12,'b']],[[0,2,0,'o'],[2,1,12,'b'],[5,3,0,'o'],[8,2,7,'o'],[11,2,12,'b'],[13,3,-1,'o']]];
  const bassline=(from,to,volume,turn=0)=>{for(let b=from;b<to;b++)riff[(b+turn)%4].forEach(([x,n,d,k])=>{
    const h=harmony(b*16+x), next=chart[Math.min(b+1,chart.length-1)][0], p=d===-1?Math.max(0,next.bass-1):h.bass+d;
    add(LOW,2,at(b*16+x),(at(b*16+x+n)-at(b*16+x))*.93,k==='b'?'Bounce':'Organ bass',p*4,volume);
  });};
  const stabs=(from,patterns,volume)=>patterns.forEach((text,b)=>[...text].forEach((c,x)=>{if(c==='.')return;const q=(from+b)*16+x, h=harmony(q);add(SIDE,2,at(q),14,stab(h.shape),h.low*4,Math.min(15,volume+(c==='x'?0:-4)));}));
  const pumped=(from,to,volume)=>{for(let b=from;b<to;b++)chart[b].forEach((h,i)=>add(SIDE,1,b*BAR+i*BAR/chart[b].length,BAR/chart[b].length,held(h.shape),h.low*4,volume));};
  const chops=(list,volume)=>line(list,SIDE,'Chopped voice',volume,4);
  const rise=(from,bars,low,high)=>{const n=Math.floor(bars*BAR/LINK);for(let i=0;i<n;i++)add(DRUM,1,from*BAR+i*LINK,LINK,RISE[Math.min(24,i)],255,Math.round(low+(high-low)*i/n));};

  const hook=["C52 F52 -1 G51 Ab52 -1 G51 F52 C52 Eb52","-2 G52 Bb51 -1 G51 F51 Eb52 -1 C51 Eb52 G52","Ab53 G51 F52 -2 C52 Eb51 F51 G52 Ab52","Bb53 Ab51 G52 F52 Eb54 -4","-1 F51 Ab52 Db62 C62 -1 Ab51 F52 Ab54","G53 F51 G52 Bb52 -2 Db62 Bb52 G52","C63 Bb51 Ab52 G52 Eb52 -2 C52 Eb52","E53 G51 Bb52 Db62 C62 Bb52 G54"];

  // 0-3  First light: chords breathing on their own, and a shaker.
  pumped(0,4,10);for(let b=0;b<4;b++)[0,4,8,12].forEach(x=>kicks.push(at(b*16+x)));
  groove(0,['....r.......r...','..s.r.s...s.r.s.','s.s.r.shs.s.r.sh','s.h.r.shs.hsrhhh'],{scale:.8});
  line(notes("-16|-8 G52 Eb52 C54|-16|-4 Bb52 G52 F52 Eb52 C52 Eb52",0),LEAD,'Glass',11);
  add(LOW,1,0,BAR*2-2,'Sun bass',parsePitch('Db1'),5);add(LOW,1,BAR*2,BAR-2,'Sun bass',parsePitch('F1'),7);add(LOW,1,BAR*3,BAR-8,'Sun bass',parsePitch('Eb1'),9);
  // 4-11  Two-step: the beat skips, a chopped voice answers.
  hit(4*BAR,WASH,10);groove(4,step);feet(4,legs);bassline(4,12,15);
  stabs(4,['..x..o....x.....','...x..o...x..o..','..x....x..o.....','..x..o......x...','...x..x...o.....','..x...o..x...o..','..x..o....x..o..','x..x..o.........'],14);
  chops(notes("-12 C52 Eb52|-16|-12 Ab42 C52|-8 Bb42 -2 C52 -2|-12 F52 Db52|-16|-10 Eb52 C52 -2|-8 E52 G52 Bb52 G52",4),12);
  line(notes("-6 Eb62 C62 -6|-4 G52 Bb52 -8",4),LEAD,'Glass',11);
  sing(notes("-16|-16|-8 C52 F52 -1 G51 Ab52|-16|-16|-10 Bb52 G52 F52|-16|-16",4),10,6);
  // 12-19  The Neon Tail hook, turned towards the sun.
  hit(12*BAR,WASH,11);groove(12,step.map((_,i)=>step[(i+3)%8]).map((p,i)=>i===7?'hsO.crO.hhcrhccc':p));feet(12,legs.map((_,i)=>legs[(i+3)%8]));bassline(12,20,15,1);
  sing(notes(hook.join('|'),12),12,6);
  stabs(12,['....x.....x..o..','..x....o....x...','....x..x...o....','..x...x...x.....','x.....o...x..x..','....x...x....o..','..x..o....x.....','x..x...x..x.....'],12);
  // 20-27  Eyes closed: strings, the hook at half speed, one bright F major, then the climb.
  hit(20*BAR,WASH,12);
  line(notes("C58 F58|G512 Eb54|Ab58 F58|Eb512 C54|F58 Ab58|G58 Bb58|A512 C64|Bb58 G58",20),LEAD,'Morning strings',13);
  line(notes("Ab416|Bb416|F48 Db58|C516|Ab48 Db58|Bb48 Eb58|C516|E516",20),SIDE,'Low strings',12);
  [['Db1',1],['C1',1],['Bb1',1],['Ab1',1],['Db1',1],['Eb1',1],['F1',1],['C1',1]].forEach(([p],i)=>add(LOW,1,(20+i)*BAR,BAR-(i===7?16:2),'Sun bass',parsePitch(p),9+(i>>2)));
  groove(22,['....r.......r...','..s.r.s...s.r.sh','s.s.r.s.s.s.r.ss','s.h.rhs.s.h.rhsh'],{scale:.75});
  rise(26,1.86,3,12);
  for(let x=0;x<14;x+=x<8?2:1)hit(at(27*16+x),x%4?RIM:CLAP[0],6+Math.floor(x*.6),x<8?10:5);
  // 28-35  Four on the floor. The chords duck under every kick.
  hit(28*BAR,WASH,13);groove(28,four);feet(28,make(8,i=>i===7?'K...K...K...K.KK':'K...K...K...K...'));bassline(28,36,15,2);pumped(28,36,13);
  sing(notes([hook[0].replace('Eb52','Ab52'),hook[1],hook[2],"Bb53 C61 Bb52 G52 Eb52 G52 Ab54",hook[4],hook[5],"C62 Eb62 C62 Ab52 Bb52 G52 Eb54",hook[7]].join('|'),28),12,6);
  chops(notes("-14 C52|-16|-14 F52|-16|-14 Db52|-16|-14 Eb52|-16",28),11);
  // 36-43  Windows open: a new tune on top, second voice, and the voice chops again.
  hit(36*BAR,WASH,13);groove(36,four.map((_,i)=>four[(i+4)%8]).map((p,i)=>i===3?four[7]:p));feet(36,make(8,i=>['K...K...K...K...','K...K...K..KK...','K...K...K...K...','K...K...K...K.K.'][i%4]));bassline(36,44,15,3);pumped(36,44,12);
  {
    const tune=notes("Ab53 C61 -2 Ab52 F52 Eb52 F54|G53 Bb51 -2 G52 F52 G52 Bb54|Bb52 C62 -2 Bb51 G51 Eb52 F52 G54|Ab52 G52 F52 C52 -2 Eb52 F54|F52 Ab52 C62 Db62 C64 Ab54|Bb52 G52 Eb52 G52 Bb54 Db64|C66 Bb52 Ab54 G52 F52|Db64 Bb52 Ab52 G54 F54",36);
    sing(tune,13,6);under(tune.filter(n=>n.length>=3),12);
    chops(notes("-4 Ab42 -10|-4 Bb42 -10|-4 Eb52 -10|-8 C52 -6|-16|-16|-16|-16",36),12);
  }
  // 44-51  Going home: the beat thins out, the chords keep breathing.
  hit(44*BAR,WASH,12);groove(44,['h.Osc.Osh.Osc.Os','hsO.c.Osh.O.c.Or','h.s.c.s.h.s.c.sh','h.s.r.s.h.s.r.s.','..s.r.s...s.r.s.','....r.......r...'],{scale:.85});
  feet(44,['K...K...K...K...','K...K...K...K...','K.........K.....','K.........K.....']);bassline(44,48,14);pumped(44,51,11);
  for(let b=48;b<51;b++)[0,4,8,12].forEach(x=>kicks.push(at(b*16+x)));
  sing(notes("C52 F52 -1 G51 Ab52 -8|-8 G51 F51 Eb52 C54|-16|-4 Bb52 G52 F52 Eb52 C54",44),11,6);
  line(notes("C52 F52 -1 G51 Ab52 -8|-4 Bb52 G52 F52 Eb52 -4|C52 Eb52 G52 Bb52 C64 -4|-16",48),LEAD,'Glass',12);
  add(LOW,1,48*BAR,BAR-2,'Sun bass',parsePitch('Db1'),9);add(LOW,1,49*BAR,BAR-2,'Sun bass',parsePitch('Eb1'),9);add(LOW,1,50*BAR,BAR*2-30,'Sun bass',parsePitch('Ab1'),9);
  add(SIDE,3,51*BAR,BAR-30,'Low strings',parsePitch('C5'),8);hit(51*BAR,WASH,6);add(LEAD,3,51*BAR+at(4),40,'Glass',parsePitch('Eb6'),10);

  // Each new hit chokes what is left of the one before it.
  hits.sort((a,b)=>a.row-b.row).forEach((h,i)=>{
    const until=Math.min(h.chain===WASH?999:h.length,(hits[i+1]?.row??Infinity)-h.row);
    h.chain.forEach((name,n)=>{const from=n*LINK;if(from<until)add(DRUM,9,h.row+from,Math.min(LINK,until-from),name,255,h.volume);});
  });
  events.slice().forEach(e=>{if(/^(Glow|Second|Morning|Low|Sun|Organ bass)/.test(e.name))events.push({...e,priority:.5,start:e.end,end:e.end+7,name:'Fade',id:events.length});});

  // Flatten to four voices.
  const rows=make(total,()=>[null,null,null,null]);
  const silent=blankMacro('Silence',1);Object.assign(silent,{releaseMacro:null,rate:1/32});silent.volumes[0]=0;silent.duties[0]=0;
  const OFF=macros.push(silent)-1, owners=[];
  for(let channel=0;channel<4;channel++){
    const owner=owners[channel]=Array(total).fill(null);
    events.filter(e=>e.channel===channel).sort((a,b)=>a.priority-b.priority||a.start-b.start||a.id-b.id).forEach(e=>{for(let r=Math.max(0,e.start);r<Math.min(total,e.end);r++)owner[r]=e;});
    let last=null;
    for(let r=0;r<total;r++){
      const e=owner[r];
      if(e===last&&r%(BAR*2))continue;
      if(!e){if(last)rows[r][channel]={base:0,macro:OFF,volume:0};last=null;continue;}
      if(!Number.isInteger(e.pitch)||e.pitch<0||e.pitch>255)throw new Error(e.name+' '+e.pitch+' at bar '+r/BAR);
      const m=macros[bank[e.name]], spent=r>e.start&&m.volumes[m.loopstart]===0;
      rows[r][channel]=spent?{base:0,macro:OFF,volume:0}:{base:e.pitch,macro:bank[e.name],volume:e.volume};
      last=e;
    }
  }
  // The pump: volume-only rows after every kick, on whatever chord or string is sounding.
  const curve=[[0,.22],[4,.34],[7,.5],[10,.68],[13,.85],[16,1]], pumps=/^(Pump|Low strings)/;
  [...new Set(kicks)].sort((a,b)=>a-b).forEach(k=>curve.forEach(([d,g])=>{
    const r=k+d, e=owners[SIDE][r];
    if(!e||!pumps.test(e.name))return;
    const volume=Math.max(1,Math.round(e.volume*g)), cell=rows[r][SIDE];
    rows[r][SIDE]=cell?{...cell,volume}:{base:null,macro:null,volume};
  }));
  // A chord that comes back in the middle of a duck takes the ducked level.
  for(let r=1;r<total;r++){const c=rows[r][SIDE], e=owners[SIDE][r];if(c?.macro==null||!e||!pumps.test(e.name))continue;const k=kicks.filter(x=>x<=r&&r-x<16).at(-1);if(k!=null)c.volume=Math.max(1,Math.round(e.volume*curve.findLast(([d])=>d<=r-k)[1]));}
  // Riser pieces that ended up completely behind a drum would only waste flash.
  const used=[...new Set(rows.flat().flatMap(c=>c?.macro!=null?[c.macro]:[]))].sort((a,b)=>a-b), slot=new Map(used.map((id,i)=>[id,i]));
  rows.forEach(row=>row.forEach(c=>{if(c?.macro!=null)c.macro=slot.get(c.macro);}));
  const names=['First light','First light','Two-step','Two-step','Two-step','Two-step','The hook, turned','The hook, turned','The hook, turned','The hook, turned','Eyes closed','Eyes closed','Eyes closed','The climb','Four on the floor','Four on the floor','Four on the floor','Four on the floor','Windows open','Windows open','Windows open','Windows open','Going home','Going home','Going home','Good morning'];
  const patterns=names.map((name,i)=>{const same=names.filter(n=>n===name).length, nth=names.slice(0,i+1).filter(n=>n===name).length;return {name:name+(same>1?' '+nth:''),loop:true,loopstart:0,loopend:BAR*2,rows:rows.slice(i*BAR*2,(i+1)*BAR*2)};});
  return {schema:1,timingHz:CLOCK,framesPerRow:40,tempo:165,autoMacro:true,name:'Afterglow',artist:'Claude',
    subtitle:'By Claude · the morning after Neon Tail, with chords that breathe under the kick',
    macros:used.map(id=>macros[id]),patterns,playMode:'song',songLoop:true,songOrder:patterns.map((_,i)=>i),macroKeys:make(10,i=>i)};
}
