// Rainy Café — original composition and tracker programming by Claude.
// Second edition, for the 1920 Hz engine clock: one interrupt, everything divides it.
//  - Noise jumps to a new random pitch 1920 times a second. The first edition used 960,
//    and Kouzy's ears caught a metallic grain in it. One PWM voice becomes rain, brushes,
//    hats, snare wires and the crack of thunder.
//  - 256 steps last only 0.13 s at that speed, so longer noise is a chain of macros,
//    four rows each. Rain never repeats a loop: it draws from fourteen of them.
//  - Musical macros use the 1/32 divider, so they move at the familiar 60 Hz.
//  - Drum bodies use 1/8 for a smooth 240 Hz pitch drop.
// Rows are 1/24 of a beat (about 32 ms at 78 bpm): fine enough for a late snare.
//
// Lines: note + octave + length in sixteenths, '-' rests, '|' ends a bar.
import {blankMacro, parsePitch, wrap} from './engine.mjs';

export function rainyCafe(){
  const BEAT=24, BAR=96, LEAD=0, SIDE=1, LOW=2, AIR=3;
  const make=(n,f)=>Array.from({length:n},(_,i)=>f(i)), macros=[], bank={}, events=[];
  // Two small deterministic generators: one plays the arrangement, one makes the noise,
  // so the rain is the same rain every time and can be rebuilt without moving a note.
  const generator=state=>()=>{state=(state+0x6D2B79F5)|0;let t=Math.imul(state^state>>>15,1|state);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};
  const random=generator(2054488350), grain=generator(1920);
  const pick=(list,by=random)=>list[Math.floor(by()*list.length)];

  // frame -> [pitch, duty, volume, absolute?]; hold = loop start for sustained sounds.
  const define=(name,{length,hold,rate=1/32,f})=>{
    const m=blankMacro(name,length+(hold==null&&length<256?1:0));
    Object.assign(m,{loopstart:hold??m.loopend-1,releaseMacro:null,rate});
    make(length,i=>{
      const [p,d,v,absolute]=f(i);
      m.pitches[i]=absolute?Math.round(p):wrap(Math.round(p));m.relative[i]=!absolute;
      m.duties[i]=Math.round(d);m.volumes[i]=Math.max(0,Math.min(255,Math.round(v)));
    });
    if(hold==null)m.volumes[m.loopend-1]=0;
    bank[name]=macros.push(m)-1;
    return name;
  };
  // Noise is triggered at the highest base note (255), so it can reach pitch 382.
  // Volume and pitch limits are functions of milliseconds. Returns the chain of macros.
  const CLOCK=1920, LINK=4, linkTime=LINK*62*150/151/CLOCK*1000;
  const loudness=d=>Math.min(1,.42/Math.sqrt(d/255*(1-d/255)));
  const hop=()=>{let last=-999;return (lo,hi)=>{let p;do p=lo+grain()*(hi-lo);while(Math.abs(p-last)<Math.min(7,(hi-lo)/4));return last=p;};};
  const noise=(name,ms,low,high,duties,volume)=>{
    const next=hop(), at=(x,t)=>typeof x==='function'?x(t):x, count=Math.max(1,Math.ceil((ms-8)/linkTime));
    return make(count,n=>{
      const from=n*linkTime, length=Math.min(256,Math.ceil((ms-from)*CLOCK/1000));
      return define(name+(count>1?' · '+(n+1):''),{length,rate:1,f:i=>{
        const t=from+i*1000/CLOCK, p=next(at(low,t),at(high,t)), d=pick(duties,grain), v=volume(t)*loudness(d);
        return p<=255?[Math.max(0,p),d,v,true]:[p-255,d,v];
      }});
    });
  };
  const wide=[40,64,90,128], thin=[14,24,40,64], fade=(v,k)=>t=>v*Math.exp(-t/k);
  const RAIN=make(14,n=>noise('Rain '+(n+1),133,262,383,[24,40,64,90],
    // Stray drops land on top of the hiss.
    t=>172*(grain()<.03?1.5:.72+.4*grain()))[0]);
  const HAT=make(3,n=>noise('Closed hat '+(n+1),63,318,383,wide,fade(235,13.5+n*3.1)));
  const OPEN=make(2,n=>noise('Open hat '+(n+1),262,300,383,wide,t=>225*Math.exp(-t/(85+n*15))*Math.min(1,(262-t)/40)));
  const BRUSH=make(2,n=>noise('Brush '+(n+1),208,230,372,thin,t=>165*Math.sin(Math.min(1,t/73)*Math.PI/2)*Math.exp(-Math.max(0,t-62)/40)));
  const SNARE=make(3,n=>{
    const next=hop(), wires=fade(238,50+n*7.3), ms=229;
    return make(2,part=>define('Snare '+(n+1)+' · '+(part+1),{length:part?Math.ceil((ms-linkTime)*CLOCK/1000):256,rate:1,f:i=>{
      // Drum skin first, then skin and wires taking turns, then wires alone.
      const t=i*1000/CLOCK+part*linkTime, k=Math.floor(t*.96*2);
      if(t<19||(t<62&&k%3===0))return [118-t*.34,128,250*Math.exp(-t/52),true];
      const p=next(196,366), d=pick(wide,grain), v=wires(t)*Math.min(1,(ms-t)/20);
      return p<=255?[p,d,v,true]:[p-255,d,v];
    }}));
  });
  const KICK=define('Kick',{length:30,rate:1/8,f:i=>[6+150*Math.exp(-i/3.6),128,255*Math.min(1,(32-i)/12),true]});
  // Thunder: the same trick at the bottom of the pitch range, 120 random jumps a second.
  const THUNDER=make(3,n=>{
    const next=hop();
    return define('Thunder '+(n+1),{length:256,rate:1/16,hold:0,f:i=>[Math.max(0,next(0,70+45*Math.sin(i/256*Math.PI*(2+n)))),pick([60,90,128],grain),
      (150+80*Math.sin(i/256*Math.PI*2*(3+n)+n))*(grain()<.12?1.4:.55+.45*grain()),true]});
  });
  const CRACK=noise('Thunder crack',520,t=>Math.max(0,150-t*.384),t=>Math.max(90,372-t*.6),[64,90,128],t=>255*Math.exp(-t/229)*(grain()<.2?1:.7)*Math.min(1,(520-t)/60));
  const STEAM=make(5,n=>noise('Kettle steam '+(n+1),133,300,383,[14,24,40],()=>150+80*grain())[0]);
  const DROP=make(3,n=>define('Drip '+(n+1),{length:26,rate:1/8,f:i=>[i<9?-16+i*(5+n):24+n*8,40,205*Math.exp(-i/6)]}));

  const vib=i=>[0,0,1,1,0,0,-1,-1][(i>>1)%8], pwm=i=>104+56*Math.sin(i*13*Math.PI/60)+18*Math.sin(i*Math.PI/60);
  // Soft electric-piano keys with a slightly wobbly tape.
  define('Café keys',{length:104,hold:40,f:i=>[i<1?48:i<18?0:[0,0,0,1,1,1,0,0,0,-1,-1,-1][(i>>1)%12],i<2?60:128-Math.min(26,i),i<40?232*Math.exp(-i/30)+20:82]});
  define('Echo',{length:26,f:i=>[0,90,175*Math.exp(-i/9)]});
  define('Second cup',{length:80,hold:16,f:i=>[vib(i),70+14*Math.sin(i*Math.PI/32),i<16?195-4*i:131]});
  define('Window strings',{length:148,hold:28,f:i=>[0,pwm(i),i<28?30+165*Math.sin(i/56*Math.PI):195]});
  define('Fade',{length:12,f:i=>[0,104,120*Math.exp(-i/4)]});
  define('Round bass',{length:60,hold:59,f:i=>[i<2?-3:0,Math.max(70,128-i*2),100+145*Math.exp(-i/18)]});
  define('Door bell',{length:70,f:i=>[i<2?48:i%4<2?0:1,36,215*Math.exp(-i/18)]});
  define('Whistle',{length:120,hold:119,f:i=>[(i<60?-34+i*.56:0)+(i%6<3?0:2),128,Math.min(120,i*2.4)]});
  const comp=shape=>bank['Keys '+shape.join('-')]!=null?'Keys '+shape.join('-'):define('Keys '+shape.join('-'),{length:63,hold:60,f:i=>[4*shape[i%3],[40,64][i]??112,58+150*Math.exp(-i/17)]});

  const add=(channel,priority,row,length,name,pitch,volume)=>events.push({channel,priority,start:Math.round(row),end:Math.round(row+Math.max(1,length)),name,pitch,volume,id:events.length});
  // Every new hit chokes what is left of the one before, like a real pair of hats.
  const hits=[];
  const hit=(row,chain,volume,length=3)=>hits.push({row:Math.round(row),chain,volume,length});
  const pour=(from,length,sounds,volume,priority=1)=>{
    let last=-1;
    for(let r=0;r<length;r+=LINK){let n;do n=Math.floor(grain()*sounds.length);while(n===last);last=n;add(AIR,priority,from+r,Math.min(LINK,length-r),sounds[n],255,volume);}
  };
  // Swing: the second sixteenth of each pair arrives a little late.
  const at=x=>{const whole=Math.floor(x), f=x-whole;return Math.floor(whole/2)*12+(whole%2?7:0)+f*6;};

  const semi=s=>({C:0,D:2,E:4,F:5,G:7,A:9,B:11})[s[0]]+(s[1]==='#'?1:s[1]==='b'?-1:0);
  const quality={maj7:[4,7,11],m7:[3,7,10],7:[4,7,10],'7b9':[4,10,13],m6:[3,7,9],'7sus':[5,7,10],maj9:[4,11,14],m9:[3,10,14],9:[4,10,14]};
  const chord=text=>{
    const [,r,q]=/^([A-G][b#]?)(.*)$/.exec(text), n=semi(r), v=quality[q].map(t=>28+(n+t+8)%12).sort((a,b)=>a-b);
    return {tones:v.map(x=>x%12),low:v[0],shape:v.map(x=>x-v[0]),bass:5+(n+7)%12};
  };
  const notes=(text,start)=>text.split('|').flatMap((bar,b)=>{
    let x=b*16;
    const list=bar.trim().split(' ').map(k=>{const m=/^(?:([A-G][#b]?\d)|-)(\d+)$/.exec(k),n={x:start*16+x,length:+m[2],pitch:m[1]?parsePitch(m[1]):null};x+=n.length;return n;});
    if(x!==(b+1)*16)throw new Error('Bar '+(b+1)+': '+bar);
    return list.filter(n=>n.pitch!==null);
  });
  const chart='Abmaj9 G7b9 Abmaj9 G7b9 '+
    'Abmaj9 G7b9 Cm9 Bbm7_Eb9 Abmaj7 G7 Cm7_F9 Bbm7_Eb9 '+
    'Fm9 Bb9 Ebmaj9 C7b9 Fm7 Abm6 Gm7_C7 Fm7_Bb7sus '+
    'Abmaj9 Gm7 Fm9 Bb7sus '+
    'Abmaj9 G7b9 Cm9 Bbm7_Eb9 Abmaj7 G7 Cm7_F9 Bbm7_Eb9 '+
    'Abmaj9 Gm7 Fm7_Bb7sus Ebmaj9';
  const bars=chart.split(' ').map(c=>c.split('_').map(chord)), total=bars.length*BAR;
  const harmony=x=>{const b=Math.floor(x/16);return bars[b][Math.floor(x%16*bars[b].length/16)];};

  const sing=(list,channel,name,volume,priority=3)=>list.forEach(n=>{
    const s=at(n.x), e=at(n.x+n.length);
    add(channel,priority,s,(e-s)*(n.length>2?.86:.94),name,n.pitch,volume);
  });
  const echo=(list,volume)=>list.forEach(n=>add(LEAD,1,at(n.x+3),12,'Echo',n.pitch,volume));
  const under=list=>list.map(n=>{let p=n.pitch/4-3;while(!harmony(n.x).tones.includes(p%12))p--;return {...n,pitch:p*4};});

  // Rain falls behind everything on the drum voice; drums just interrupt it.
  const rain=(from,to,level)=>{
    let row=from*BAR, last=-1;
    while(row<to*BAR){
      let n;do n=Math.floor(random()*6);while(n===last);last=n;
      // The level drifts in gusts of a third to three quarters of a second.
      const length=Math.min(to*BAR-row,11+Math.floor(random()*14));
      pour(row,length,RAIN,Math.max(1,Math.round(level((row/BAR-from)/(to-from)))));
      row+=length;
    }
  };
  const drips=(from,to,chance,volume)=>{
    for(let x=from*16;x<to*16;x++)if(random()<chance){
      const h=harmony(x), t=pick(h.tones), p=48+((t-48)%12+12)%12;
      add(SIDE,1,at(x)+Math.floor(random()*3),9,pick(DROP),(p>=60?p-12:p)*4,volume);
    }
  };
  const thunder=(row,length,volume,crack)=>{
    if(crack)hit(row,CRACK,crack,14);
    for(let r=0;r<length;r+=8)add(LOW,1,row+r,8,THUNDER[Math.floor(r/8)%3],255,Math.max(1,Math.round(volume*Math.min(1,(r+8)/16)*(1-r/length))));
  };
  // Beat: hats breathe, ghost notes whisper, and the snare is one row (32 ms) late.
  const beat=(from,to,style)=>{
    for(let b=from;b<to;b++){
      const s=b*16, last=b===to-1, kicks=[[0,7,10],[0,10],[0,3,10],[0,7,10,15]][b%4];
      kicks.forEach(x=>add(LOW,9,at(s+x),2,KICK,144,x?12:14));
      [4,12].forEach(x=>hit(at(s+x)+1,SNARE[(b+x/4)%3],style==='soft'?13:15,6));
      for(let x=0;x<16;x++){
        if(x===4||x===12)continue;
        if(x%2===0)hit(at(s+x)+(x%8===6?1:0),x===14&&b%2?OPEN[(b>>1)%2]:HAT[(x+b)%3],x===14&&b%2?12:[14,10,12,9][x/2%4],x===14&&b%2?7:2);
        else if([1,7,9,13].includes(x)&&random()<.42)hit(at(s+x),HAT[x%3],7,1);
        else if(x===11&&b%2)hit(at(s+x),SNARE[0],6,2);
      }
      if(style==='brush')[2,10].forEach(x=>hit(at(s+x),BRUSH[x>>3],11,7));
      if(last)[13,14,15].forEach((x,i)=>hit(at(s+x),SNARE[i],7+i*2,3));
    }
  };
  const bassline=(from,to)=>{
    for(let b=from;b<to;b++){
      const s=b*16, h=harmony(s), k=harmony(s+8), next=bars[Math.min(b+1,bars.length-1)][0];
      const line=bars[b].length>1?[[0,5,h.bass],[6,2,h.bass+12],[8,5,k.bass],[14,2,next.bass+(b%2?1:-1)]]
        :[[[0,6,h.bass],[7,3,h.bass+12],[10,4,h.bass+7],[14,2,next.bass+1]],[[0,7,h.bass],[10,3,h.bass],[13,1,h.bass+12],[14,2,next.bass-1]],
          [[0,3,h.bass],[3,5,h.bass+12],[10,4,h.bass+7],[15,1,next.bass+1]],[[0,6,h.bass],[7,3,h.bass+7],[10,5,h.bass+12]]][b%4];
      line.forEach(([x,n,p])=>add(LOW,2,at(s+x),(at(s+x+n)-at(s+x))*.92,'Round bass',Math.max(0,p)*4,13));
    }
  };
  const keys=(from,to,rhythms,volume)=>{
    for(let b=from;b<to;b++)rhythms[b%rhythms.length].forEach(([x,n])=>{
      const h=harmony(b*16+x);add(SIDE,2,at(b*16+x),(at(b*16+x+n)-at(b*16+x))*.95,comp(h.shape),h.low*4,volume);
    });
  };
  const roll=[[[0,6],[7,7]],[[0,3],[6,4],[11,5]],[[0,7],[8,6]],[[0,5],[8,3],[11,4]]];

  const tune="-2 C52 Eb53 G51 F52 Eb52 C54|-2 B42 D53 F51 Ab52 G52 F54|G56 Eb52 D52 C52 Bb44|-2 Db52 F52 Ab52 G56 -2|C62 Bb52 G52 Eb52 -2 F51 G51 Eb54|D52 F52 Ab53 G51 F52 D52 B44|Eb54 G52 Bb52 A54 F54|Db54 F52 Ab52 G54 -4";

  // 0-3  Outside: rain, a far rumble, drips, and the door opens.
  rain(0,4,t=>1+11*Math.min(1,t*1.5));thunder(30,64,11,0);drips(0,2,.3,11);
  add(LEAD,3,BAR*1+24,20,'Door bell',parsePitch('Eb6'),9);add(LEAD,3,BAR*1+33,40,'Door bell',parsePitch('Bb5'),9);
  keys(2,4,[[[0,15]],[[0,15]]],9);bassline(3,4);
  sing(notes("-12 C52 D52|Eb56 D52 B46 -2",2),LEAD,'Café keys',10);
  [[8,6],[10,4],[12,7],[14,5]].forEach(([x,v])=>hit(at(48+x),HAT[x%3],v,2));
  // 4-11  Inside: the beat, and the tune.
  rain(4,12,()=>8);beat(4,12,'soft');bassline(4,12);keys(4,12,roll,11);
  {const list=notes(tune,4);sing(list,LEAD,'Café keys',14);echo(list,6);}
  // 12-19  Watching the window: strings, brushes, harder rain.
  rain(12,20,t=>9+3*t);beat(12,20,'brush');bassline(12,20);
  sing(notes("C58 Eb54 F54|D512 C52 Bb42|Bb48 D54 G54|E58 G54 Bb54|Ab58 G54 F54|Ab58 F54 Eb54|D58 E58|Eb54 Ab54 F54 D54",12),LEAD,'Window strings',13);
  sing(notes("Ab48 C58|Ab416|G48 Bb48|Bb48 E58|C58 Ab48|B48 Ab48|F48 Bb48|C58 Bb44 Ab44",12),SIDE,'Window strings',10);
  // 20-23  Thunder. The kettle whistles; somebody calls his name, and someone answers.
  rain(20,24,t=>12-5*t);thunder(20*BAR,110,15,15);thunder(22*BAR+30,60,8,0);
  keys(20,24,[[[0,15]]],9);
  sing(notes("-8 Bb52 G56|-16|-8 Bb52 G56|C54 Eb54 G54 Bb54",20),LEAD,'Café keys',12);
  sing(notes("-16|-4 Bb42 G46 -4|-16|-8 Eb54 F54",20),SIDE,'Second cup',12,4);
  add(LEAD,2,21*BAR+52,54,'Whistle',parsePitch('Bb5'),7);
  for(let r=0;r<42;r+=16)pour(21*BAR+54+r,Math.min(16,42-r),STEAM,9+r/16,8);
  bassline(23,24);[[8,5],[10,6],[12,8],[13,6],[14,9],[15,10]].forEach(([x,v])=>hit(at(23*16+x),x>12?SNARE[x%3]:HAT[x%3],v,2));
  // 24-31  Two cups: the tune again, now with company.
  rain(24,32,()=>8);beat(24,32,'soft');bassline(24,32);keys(24,32,roll,11);
  {
    const list=notes("-2 C52 Eb53 G51 Bb52 G52 Eb54|-2 D52 F53 Ab51 B52 Ab52 G54|G54 Bb52 D62 C62 Bb52 G54|-2 Db52 F52 Ab52 G54 Bb54|C62 Bb52 G52 Eb52 -2 F51 G51 C64|B52 Ab52 F53 G51 Ab52 F52 D54|Eb54 G52 Bb52 C64 A54|Ab54 F52 Db52 Eb54 -4",24);
    sing(list,LEAD,'Café keys',15);echo(list,6);
    // The second voice answers in the gaps, under long notes.
    sing(under(list.filter(n=>n.length>=3)),SIDE,'Second cup',11,3);
  }
  // 32-35  It clears up. The storm is far away now, and the last drops fall.
  rain(32,36,t=>8-7*t);thunder(33*BAR+20,70,6,0);keys(32,35,[[[0,15]],[[0,15]],[[0,7],[8,7]]],9);bassline(32,33);
  [0,4,8,12].forEach(x=>hit(at(32*16+x),x%8?SNARE[0]:HAT[1],x%8?6:7,3));
  sing(notes("-2 C52 Eb53 G51 Bb54 -4|-4 Bb52 G56 -4|Ab54 G54 F54 D54|Eb512 -4",32),LEAD,'Café keys',11);
  sing(notes("Bb412 -4",35),SIDE,'Second cup',8,3);
  add(LOW,2,34*BAR,44,'Round bass',parsePitch('F2'),10);add(LOW,2,34*BAR+48,44,'Round bass',parsePitch('Bb1'),10);add(LOW,2,35*BAR,64,'Round bass',parsePitch('Eb2'),10);
  drips(34,36,.24,9);

  hits.sort((a,b)=>a.row-b.row).forEach((h,i)=>{
    const until=Math.min(h.length,(hits[i+1]?.row??Infinity)-h.row);
    h.chain.forEach((name,n)=>{const from=n*LINK;if(from<until)add(AIR,9,h.row+from,Math.min(LINK,until-from),name,255,h.volume);});
  });

  // Flatten to four voices.
  const rows=make(total,()=>[null,null,null,null]);
  const tails=new Set(['Café keys','Second cup','Window strings','Round bass','Whistle']);
  events.slice().forEach(e=>{if(tails.has(e.name))events.push({...e,priority:.5,start:e.end,end:e.end+6,name:'Fade',id:events.length});});
  const silent=blankMacro('Silence',1);Object.assign(silent,{releaseMacro:null,rate:1/32});silent.volumes[0]=0;silent.duties[0]=0;
  const OFF=macros.push(silent)-1;
  for(let channel=0;channel<4;channel++){
    const owner=Array(total).fill(null);
    events.filter(e=>e.channel===channel).sort((a,b)=>a.priority-b.priority||a.start-b.start||a.id-b.id).forEach(e=>{for(let r=e.start;r<Math.min(total,e.end);r++)owner[r]=e;});
    let last=null;
    for(let r=0;r<total;r++){
      const e=owner[r];
      if(e===last&&r%(BAR*2))continue;
      if(!e){if(last)rows[r][channel]={base:0,macro:OFF,volume:0};last=null;continue;}
      if(!Number.isInteger(e.pitch)||e.pitch<0||e.pitch>255)throw new Error(e.name+' '+e.pitch);
      if(e===last&&!/Rain|Thunder|steam/.test(e.name)){
        // A held note crossing into the next pattern is restated so any pattern can start alone.
        rows[r][channel]={base:e.pitch,macro:bank[e.name],volume:Math.max(1,Math.round(e.volume*.6))};
      }else rows[r][channel]={base:e.pitch,macro:bank[e.name],volume:e.volume};
      last=e;
    }
  }
  const names=['Outside','The door','Inside 1','Inside 2','Inside 3','Inside 4','Window 1','Window 2','Window 3','Window 4','Thunder','Someone answers','Two cups 1','Two cups 2','Two cups 3','Two cups 4','Clearing up','Last drops'];
  return {schema:1,timingHz:1920,framesPerRow:62,tempo:151,autoMacro:true,name:'Rainy Café',artist:'Claude',
    subtitle:'By Claude · real rain from one PWM voice, 1920 jumps a second',
    macros,patterns:names.map((name,i)=>({name,loop:true,loopstart:0,loopend:BAR*2,rows:rows.slice(i*BAR*2,(i+1)*BAR*2)})),
    playMode:'song',songLoop:true,songOrder:names.map((_,i)=>i),macroKeys:make(10,i=>i)};
}
