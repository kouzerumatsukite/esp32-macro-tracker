// Small Warm Room — original composition and tracker programming by Claude.
// A slow song for the end of a long night, 48 bpm, eleven voices, 240 Hz engine clock.
// Nothing in it starts suddenly. The music stays low and round, and the noise clock plays
// the room: rain on the window, a pencil, fingertips on a desk, tea, a sleeping cat, a breath.
//  - The purr is noise ANDed with a 25 Hz pulse, breathing in and out.
//  - The breath takes ten seconds, two bars: four in, six out.
//  - Pencil strokes follow the hand: the noise clock and volume rise and fall with its speed.
// The song loops back to 'Slow breathing', so once it is asleep it stays asleep.
// Rows are 1/24 of a beat (52 ms).
// Lines: note + octave + length in eighths, '-' rests, '|' ends a bar.
import {blankMacro, parsePitch, wrap} from './engine.mjs';

export function smallWarmRoom(){
  const BAR=96, CLOCK=240, TAU=Math.PI*2, VOICES=11;
  const FELT=0, HUM=1, ECHO=2, PAD=3, BASS=6, RAIN=7, DROPS=8, CLOSE=9, BREATH=10;
  const make=(n,f)=>Array.from({length:n},(_,i)=>f(i)), macros=[], bank={}, events=[];
  const generator=state=>()=>{state=(state+0x6D2B79F5)|0;let t=Math.imul(state^state>>>15,1|state);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};
  const random=generator(246), grain=generator(48), between=(a,b,by=random)=>a+(b-a)*by();
  // Shuffled, and never the same thing twice in a row.
  const deck=list=>{let left=[],last=null;return ()=>{if(!left.length){left=list.slice();if(list.length>1)left=left.filter(x=>x!==last);}last=left.splice(Math.floor(random()*left.length),1)[0];return last;};};
  const byte=x=>Math.max(0,Math.min(255,Math.round(x)));
  const hz=f=>byte(1+254*Math.log(Math.max(16,f)/16)/Math.log(1000)), FULL=255;

  // frame -> [pitch, duty, volume, noise byte, absolute?]; hold = loop start of a sustained sound.
  const define=(name,{length,rate,hold,f})=>{
    const m=blankMacro(name,length+(hold==null&&length<256?1:0)), noise=Array(256).fill(0);
    Object.assign(m,{loopstart:hold??m.loopend-1,releaseMacro:null,rate});
    make(length,i=>{
      const [p,d,v,n=0,absolute]=f(i);
      m.pitches[i]=absolute?Math.round(p):wrap(Math.round(p));m.relative[i]=!absolute;
      m.duties[i]=byte(d);m.volumes[i]=byte(v);noise[i]=byte(n);
    });
    if(hold==null)m.volumes[m.loopend-1]=0;
    if(noise.some(Boolean))m.noiseFreq=noise;
    bank[name]=macros.push(m)-1;
    return name;
  };
  const ease=x=>x<=0?0:x>=1?1:.5-.5*Math.cos(Math.PI*x);

  // ---- Music -------------------------------------------------------------------------------
  // Pulses near 50 % are the darkest ones. Everything fades in, even the plucked notes.
  define('Felt',{length:250,rate:1/4,f:i=>[0,128-6*Math.sin(TAU*i/125),[70,150,215,240][i]??242*Math.exp(-(i-3)/52)*ease((250-i)/60)]});
  define('Felt, far away',{length:200,rate:1/4,f:i=>[0,128,[40,90,140,170,180][i]??180*Math.exp(-(i-4)/40)*ease((200-i)/50)]});
  define('Hum',{length:256,rate:1/4,hold:112,f:i=>[i<112?0:Math.round(.8*Math.sin(TAU*(i-112)/12)),124+8*Math.sin(TAU*(i-112)/72),210*ease(i/34)*(i<112?1:.94+.06*Math.cos(TAU*(i-112)/72))]});
  define('Hum, settling',{length:40,rate:1/4,f:i=>[0,128,190*(1-ease(i/40))]});
  define('Low string',{length:150,rate:1/8,f:i=>[0,128,225*ease(i/9)*Math.exp(-i/75)*ease((150-i)/40)]});
  // Pads swell and sink with the bar. The lengths are five and ten seconds.
  const swell=(name,seconds,rate)=>define(name,{length:Math.round(seconds*CLOCK*rate)-2,rate,f:i=>{const x=i/(seconds*CLOCK*rate-2);return [0,128+14*Math.sin(TAU*x*1.5),235*ease(x/.36)*(1-.86*ease((x-.52)/.48))];}});
  swell('Pad, one bar',5,1/8);swell('Pad, two bars',10,1/16);
  define('Night glass',{length:120,rate:1/4,f:i=>[0,128-i*.3,[60,130,170][i]??175*Math.exp(-(i-2)/26)*ease((120-i)/40)]});

  // ---- The room ----------------------------------------------------------------------------
  define('Rain on the window',{length:256,rate:1/8,hold:0,f:i=>[0,FULL,150+22*Math.sin(TAU*i/256)+14*Math.sin(TAU*3*i/256+1)+9*Math.sin(TAU*7*i/256+2),hz(6200+900*Math.sin(TAU*2*i/256)+500*Math.sin(TAU*5*i/256))]});
  // One second of scattered drops: soft ticks, and now and then a round one that lands in a puddle.
  const scatter=(name,count,round)=>{
    const steps=make(256,()=>[0,128,0,0,true]);
    make(count,()=>{const s=Math.floor(grain()*240), v=100+150*grain()**2, f=hz(2200+4200*grain());make(3,k=>{if(steps[s+k])steps[s+k]=[0,FULL,v*[1,.45,.18][k],f,true];});});
    make(round,()=>{const s=Math.floor(grain()*232), p=112+grain()*52, v=110+90*grain();make(12,k=>{steps[s+k]=[p+k*3.2,128,v*[.5,1][k]||v*Math.exp(-(k-1)/3.4),0,true];});});
    return define(name,{length:256,rate:1,f:i=>steps[i]});
  };
  const DRIZZLE=make(10,n=>scatter('Drops '+(n+1),9+n%4,n%2)), LAST=make(6,n=>scatter('Few drops '+(n+1),3,1-n%2));
  // Handwriting and shading: strokes with small lifts of the pencil.
  const PENCIL=make(9,n=>{
    const shade=n%3===2, v=Array(256).fill(0), f=Array(256).fill(3000);let i=2;
    while(i<236){
      const length=Math.round(shade?18+grain()*8:9+grain()*30), top=(shade?185:150)+grain()*70, speed=(shade?4200:2600)+grain()*2400;
      for(let k=0;k<length&&i+k<250;k++){const x=Math.sin(Math.PI*(k+.5)/length);v[i+k]=top*x**.7*(.55+.45*grain());f[i+k]=speed*(.55+.45*x);}
      i+=length+Math.round(shade?2+grain()*3:3+grain()*(grain()<.25?34:9));
    }
    return define((shade?'Pencil, shading ':'Pencil ')+(n+1),{length:252,rate:1,f:k=>[0,FULL,v[k],hz(f[k])]});
  });
  const PAGE=define('Turning a page',{length:190,rate:1,f:i=>{const x=i/190, g=ease(x/.45)*(1-ease((x-.6)/.4)), snap=Math.exp(-(((x-.72)/.035)**2));return [0,FULL,(150*g+90*snap)*(.7+.3*grain()),hz(1500+3600*x+900*snap)];}});
  // Fingertips on wood: a round knock, with a trace of skin.
  const tapping=(name,times)=>{
    const steps=make(256,()=>[0,128,0,0,true]);
    times.forEach(([s,p,v])=>make(16,k=>{if(steps[s+k])steps[s+k]=k?[p-k*1.2,128,1.6*v*Math.exp(-(k-1)/3.6),0,true]:[0,FULL,v*.5,hz(2600),true];}));
    return define(name,{length:256,rate:1,f:i=>steps[i]});
  };
  const TAPS=[[[4,104,150],[26,112,120],[47,108,135],[70,116,110],[150,102,140],[196,110,115]],[[10,110,120],[62,104,150],[84,112,110],[160,108,135],[182,114,105],[204,118,95]],
    [[4,100,150],[22,106,125],[40,112,115],[58,118,100],[140,100,140],[158,106,120],[176,112,105],[194,118,95]],[[30,108,130],[96,104,145],[118,110,115],[206,106,130]]].map((t,n)=>tapping('Fingertips '+(n+1),t));
  const POUR=define('Pouring tea',{length:230,rate:1/4,f:i=>{const x=i/230;return [58+74*x**1.4+grain()*16,110+60*grain(),(140+60*grain())*ease(x/.08)*(1-ease((x-.93)/.07)),hz(3000+1500*grain()),true];}});
  const SPOON=make(3,n=>define('Stirring '+(n+1),{length:240,rate:1,f:i=>{const s=[[8,88,170],[14,98,180],[4,80,162]][n], k=s.findLast(x=>x<=i), a=i-(k??i);return [186+n*3+(k===s[1]?5:0),128,k==null?0:(a<2?50+a*30:120)*Math.exp(-a/13),0,true];}}));
  // A cat: in, a tiny catch, out a little lower. Three seconds.
  const PURR=define('A sleeping cat',{length:180,rate:1/4,f:i=>{const inhale=i<76, x=inhale?i/76:(i-84)/96, on=inhale||i>=84;return [inhale?-15:-20,inhale?104:122,on?(inhale?165:205)*Math.sin(Math.PI*Math.min(1,Math.max(0,x)))**.55:0,hz(inhale?1500:1050)];}});
  const AIR=define('Slow breath',{length:150,rate:1/16,f:i=>{const s=i/15;return s<4?[0,FULL,128*ease(s/4),hz(520+1150*ease(s/4))]:[0,FULL,128*(1-ease((s-4)/5.8)),hz(1670-1230*ease((s-4)/5.8))];}});
  define('Hush',{length:30,rate:1/8,f:()=>[0,128,0]});

  const add=(channel,priority,row,length,name,pitch,volume)=>events.push({channel,priority,start:Math.round(row),end:Math.round(row)+Math.max(1,Math.round(length)),name,pitch,volume,id:events.length});

  // ---- Harmony -----------------------------------------------------------------------------
  const semi=s=>({C:0,D:2,E:4,F:5,G:7,A:9,B:11})[s[0]]+(s[1]==='#'?1:s[1]==='b'?-1:0);
  const quality={maj9:[4,7,14],add9:[4,7,14],maj7:[4,7,11],m9:[3,7,10],m7:[3,7,10],m6:[3,7,9],sus:[5,7,14],7:[4,10,14],6:[4,7,9]};
  const chord=text=>{const [,r,q,b]=/^([A-G][b#]?)([^/]*)(?:\/([A-G][b#]?))?$/.exec(text);return {text,tones:quality[q].map(t=>(semi(r)+t)%12),bass:semi(b??r)};};
  const scenes=[
    'Gadd9 Bm7 Cmaj9 Cm6 Gadd9 Em9 Am9 Dsus Gadd9 Bm7 Cmaj9 Cm6 Gadd9 Em9 Am9 Dsus',
    'Cmaj9 G/B Am9 Dsus Cmaj9 Bm7 Em9 Em7 Cmaj9 G/B Am9 Dsus Fmaj9 Cmaj9 Am9 D7',
    'Ebmaj9 Ebmaj9 Dm7 Dm7 Cm9 Cm9 Fsus Fsus Bbadd9 Gm9 Ebmaj9 Dm7 Cm9 Abmaj9 Dsus D7',
    'Gadd9 Bm7 Cmaj9 Cm6 Gadd9 Em9 Am9 Dsus Gadd9 D6/F# Em9 Cm6 G6/B Cmaj9 Dsus Gadd9',
    'Cmaj9 Cmaj9 G/B G/B Am9 Am9 Gadd9 Gadd9 Cmaj9 Cmaj9 Em9 Em9 Fmaj9 Fmaj9 Dsus Dsus',
    'Gadd9 Gadd9 Em9 Em9 Cmaj9 Cmaj9 Cm6 Cm6 Gadd9 Gadd9 Am9 Am9 Cmaj9 Cmaj9 Gadd9 Gadd9'
  ].map(t=>t.replace(/\bG\/B/g,'Gadd9/B').split(' ').map(chord));
  const chart=scenes.flat(), total=chart.length*BAR;
  // Three pad voices move to the nearest free notes of the next chord, between D3 and D5.
  let voicing=[31,35,38];
  const voicings=chart.map((c,b)=>{
    if(b&&chart[b-1].text===c.text)return voicing;
    const places=c.tones.map(t=>make(4,o=>t+12*(o+1)).filter(x=>x>=26&&x<=50));let best=null;
    for(const x of places[0])for(const y of places[1])for(const z of places[2]){
      const v=[x,y,z].sort((p,q)=>p-q);
      if(v[1]-v[0]<3||v[2]-v[1]<2||v[2]-v[0]>16)continue;
      const cost=v.reduce((s,n,i)=>s+Math.abs(n-voicing[i]),0)+.35*Math.abs(v[0]+v[1]+v[2]-108)/3;
      if(!best||cost<best.cost)best={cost,v};
    }
    if(!best)throw new Error('No voicing for '+c.text);
    return voicing=best.v;
  });
  const pitchOf=text=>{const p=parsePitch(text);if(p==null)throw new Error(text);return p;};
  const notes=(text,start)=>text.split('|').flatMap((bar,b)=>{
    let x=(start+b)*8;
    const list=bar.trim().split(' ').map(k=>{const m=/^(?:([A-G][#b]?\d)|-)(\d+)$/.exec(k),n={x,length:+m[2],pitch:m[1]?pitchOf(m[1]):null};x+=n.length;return n;});
    if(x!==(start+b+1)*8)throw new Error('Bar '+(start+b)+': '+bar);
    return list.filter(n=>n.pitch!==null);
  });
  // A person at the piano: never exactly on the grid, softer on weak beats.
  const play=(list,volume,{echo=0,name='Felt'}={})=>list.forEach(n=>{
    const row=n.x*12+Math.floor(random()*3), v=Math.max(1,Math.round(volume-(n.x%2?2:n.x%4?1:0)-random()*1.4));
    add(FELT,3,row,n.length>5?84:Math.max(n.length*12+20,40),name,n.pitch,v);
    // An echo stays silent if it would rub against the note played after it.
    const rubs=x=>list.some(o=>Math.abs(o.pitch-n.pitch)===4&&o.x*12<x+30&&o.x*12+30>x);
    if(echo&&!rubs(row+18))add(ECHO,2,row+18,46,'Felt, far away',n.pitch,echo);
    if(echo&&n.length>3&&!rubs(row+36))add(ECHO,1,row+36,46,'Felt, far away',n.pitch,Math.max(1,echo-3));
  });
  const hum=(list,volume)=>list.forEach(n=>{const row=n.x*12, l=n.length*12-5;add(HUM,3,row,l,'Hum',n.pitch,volume);add(HUM,2,row+l,12,'Hum, settling',n.pitch,volume);});
  const under=(list,volume)=>hum(list.map(n=>{const c=chart[Math.floor(n.x/8)];let p=n.pitch/4-3;while(!c.tones.includes(p%12)&&c.bass!==p%12)p--;return {...n,pitch:p*4};}),volume);
  const pads=(from,to,volume)=>{for(let b=from;b<to;b++){
    const two=b+1<to&&chart[b+1].text===chart[b].text;
    voicings[b].forEach((n,i)=>add(PAD+i,1,b*BAR+i*5,(two?2:1)*BAR-i*5-1,two?'Pad, two bars':'Pad, one bar',n*4,volume-(i===2?1:0)));
    if(two)b++;
  }};
  const basses=(from,to,volume)=>{for(let b=from;b<to;b++){if(b>from&&chart[b-1].text===chart[b].text)continue;const n=chart[b].bass;add(BASS,1,b*BAR,BAR*(chart[b+1]?.text===chart[b].text?2:1)-2,'Low string',(n<4?n+24:n+12)*4,volume);}};
  // Broken chords: one or two quiet notes at a time, wandering through the pad.
  const wander=(from,to,volume,chance,name='Night glass',up=12)=>{let i=0;for(let b=from;b<to;b++)for(let x=0;x<8;x++){if(random()>chance[x&3])continue;i=(i+1+Math.floor(random()*2))%3;add(ECHO,2,b*BAR+x*12+Math.floor(random()*3),34,name,(voicings[b][i]+up)*4,Math.max(1,Math.round(volume-random()*3)));}};
  const rain=(scene,volume)=>add(RAIN,1,scene*16*BAR,16*BAR,'Rain on the window',144,volume);
  const levels=[];                                         // [row, volume]: fades of the rain
  const fade=(from,to,a,b)=>{const n=Math.abs(b-a);for(let i=1;i<=n;i++)levels.push([Math.round(from+(to-from)*i/n),a+Math.sign(b-a)*i]);};
  const drizzle=(from,to,volume,cards=DRIZZLE)=>{const draw=deck(cards);for(let r=from*BAR;r<to*BAR-20;r+=21+Math.floor(random()*3))add(DROPS,1,r,20,draw(),144,Math.max(1,Math.round(volume-random()*2)));};
  const near=(bar,beat,name,volume,rows=20)=>add(CLOSE,2,bar*BAR+beat*24,rows,name,144,volume);
  const purr=(from,to,volume)=>{let r=from*BAR;for(let k=0;r<to*BAR-58;k++,r+=59)add(BREATH,1,r,58,PURR,0,Math.min(volume,3+k));};
  const breathe=(from,to,volume)=>{for(let b=from;b<to;b+=2)add(BREATH,1,b*BAR,2*BAR-1,AIR,144,volume);};

  // ---- The song ----------------------------------------------------------------------------
  // 0-15   Rain on the window: it is late, and the lamp is on.
  rain(0,1);fade(0,2.5*BAR,1,9);drizzle(.5,16,13);
  pads(1,16,6);basses(4,16,8);
  play(notes("B44 D52 G42|A46 -2|G44 B42 E52|D56 -2|B44 D52 G52|F#54 E52 B42|C54 B42 A42|A46 -2",4),13,{echo:7});
  play(notes("-2 B42 D54|D56 F#42|E54 D52 G42|Eb54 D54",12),13,{echo:7});
  wander(0,4,7,[.5,.1,.3,.05]);
  // 16-31  The pencil: somebody is drawing.
  rain(1,8);drizzle(16,32,13);pads(16,32,6);basses(16,32,8);
  near(16,.5,PAGE,13);
  {
    const draw=deck(PENCIL);
    [[17,0],[17,1],[17,2.2],[18,.5],[18,1.6],[19,2],[19,3],[21,0],[21,1.1],[21,2.1],[22,1],[22,2.1],[23,.4],[25,0],[25,1],[25,2.2],[26,.6],[26,1.6],[27,2],[27,3],[28,0],[29,1],[29,2],[30,.5],[30,1.6]].forEach(([b,x])=>near(b,x,draw(),12+Math.floor(random()*3)));
  }
  near(24,.4,PAGE,12);near(31,1.6,PAGE,11);
  hum(notes("E54 D54|-2 B42 D54|C56 B42|A48|G44 E54|D56 -2|B44 G44|-8",16),7);
  play(notes("-8|-4 G42 B42|-8|-4 D52 A42|-8|-4 F#42 A42|-4 E52 B42|G44 B44|E52 G52 D54|-2 B42 D54|E56 C52|A46 -2|A44 C52 E52|D54 B44|C54 A44|C52 A42 F#44",16),12,{echo:6});
  hum(notes("G48|-8|C58|-8|F48|E48|E48|F#46 -2",24),6);
  // 32-47  Tea: the harmony leans over to E flat, where it is warmer.
  rain(2,8);fade(32*BAR,36*BAR,8,6);drizzle(32,48,13);pads(32,48,6);basses(32,48,8);
  near(33,0,POUR,13,74);
  {const stir=deck(SPOON);[[35,1],[35,2],[36,0],[36,1.1],[36,2.1],[38,2],[38,3]].forEach(([b,x])=>near(b,x,stir(),11));}
  {const tap=deck(TAPS);[[40,1],[40,2.1],[41,2],[42,1],[42,2.1],[43,.5],[44,1],[44,2.1],[45,2],[46,1]].forEach(([b,x])=>near(b,x,tap(),13));}
  play(notes("-4 G42 Bb42|D56 -2|-2 F42 A44|C56 -2|-4 Eb42 G42|Bb46 -2|-2 G42 Bb44|C56 -2|D54 F52 Bb42|A44 Bb44|G42 Bb42 D54|C56 -2|Eb54 D54|C54 Eb54|D54 A44|C52 A42 F#44",32),12,{echo:7});
  hum(notes("-8|G48|-8|A48|-8|G48|-8|C58|F48|G48|G48|F48|G48|G48|A48|F#46 -2",32),5);
  // 48-63  The cat is asleep: the first tune again, hummed, with somebody under it.
  rain(3,6);drizzle(48,64,13);pads(48,64,6);basses(48,64,8);purr(48,64,14);
  {
    const tune=notes("B44 D54|A46 -2|G44 E54|D56 -2|B44 G54|F#54 E54|C54 A44|A46 -2|D54 B44|A46 F#42|G44 B44|C54 Eb54|D56 B42|G44 E54|D54 C54|B48",48);
    hum(tune,8);
  }
  play(notes("-8|-4 D52 F#42|-8|-4 G42 A42|-8|-4 B42 G42|-8|-4 G42 D52|-2 G42 B44|-4 D52 A42|-2 E52 G54|-4 A44|-2 D52 G54|-4 B42 D52|-2 G42 A44|-4 D54",48),12,{echo:6});
  // 64-79  Slow breathing: every phrase waits for the next breath. The song returns here.
  rain(4,6);fade(68*BAR,76*BAR,6,4);drizzle(64,80,12,[...DRIZZLE.slice(0,4),...LAST]);pads(64,80,6);basses(64,80,7);breathe(64,80,11);
  play(notes("-4 G42 B42|E56 -2|-8|D56 -2|-4 E42 A42|C56 -2|-8|B46 -2|-4 G42 B42|D56 -2|-8|G46 -2|-4 A42 C52|E56 -2|-4 D52 A42|G46 -2",64),12,{echo:7});
  // 80-95  Lamp off.
  rain(5,4);drizzle(80,95.5,11,LAST);pads(80,96,5);basses(80,94,6);breathe(80,84,8);purr(84.2,95.5,11);
  play(notes("B44 D54|-8|G46 -2|-8|E54 B44|-8|D56 -2|-8|B44 G44|-8|C54 A44|-8|G44 E44|-8|D48|-8",80),13,{echo:7,name:'Felt, far away'});
  wander(88,92,5,[.3,.05,.2,.05],'Night glass',0);

  // ---- Flatten to eleven voices ------------------------------------------------------------
  const rows=make(total,()=>Array(VOICES).fill(null)), LOOP=64*BAR;
  const silent=blankMacro('Silence',1);Object.assign(silent,{releaseMacro:null,rate:1/32});silent.volumes[0]=0;silent.duties[0]=0;
  const OFF=macros.push(silent)-1;
  for(let channel=0;channel<VOICES;channel++){
    const owner=Array(total).fill(null);
    events.filter(e=>e.channel===channel).sort((a,b)=>a.priority-b.priority||a.start-b.start||a.id-b.id).forEach(e=>{for(let r=Math.max(0,e.start);r<Math.min(total,e.end);r++)owner[r]=e;});
    let last=null;
    for(let r=0;r<total;r++){
      const e=owner[r];
      if(r===LOOP&&!e){rows[r][channel]={base:0,macro:OFF,volume:0};last=null;continue;}
      if(e===last)continue;
      if(!e){if(last)rows[r][channel]={base:0,macro:OFF,volume:0};last=null;continue;}
      if(!Number.isInteger(e.pitch)||e.pitch<0||e.pitch>255)throw new Error(e.name+' '+e.pitch+' at bar '+r/BAR);
      const m=macros[bank[e.name]], spent=r>e.start&&m.volumes[m.loopstart]===0;
      rows[r][channel]=spent?{base:0,macro:OFF,volume:0}:{base:e.pitch,macro:bank[e.name],volume:e.volume};
      last=e;
    }
  }
  levels.forEach(([r,volume])=>{const c=rows[r][RAIN];rows[r][RAIN]=c?{...c,volume}:{base:null,macro:null,volume};});
  const used=[...new Set(rows.flat().flatMap(c=>c?.macro!=null?[c.macro]:[]))].sort((a,b)=>a-b), slot=new Map(used.map((id,i)=>[id,i]));
  rows.forEach(row=>row.forEach(c=>{if(c?.macro!=null)c.macro=slot.get(c.macro);}));
  const names=['Rain on the window','The pencil','Tea','The cat is asleep','Slow breathing','Lamp off'].flatMap(n=>make(8,i=>n+' '+(i+1)));
  const patterns=names.map((name,i)=>({name,loop:true,loopstart:0,loopend:BAR*2,rows:rows.slice(i*BAR*2,(i+1)*BAR*2)}));
  return {schema:1,voiceCount:VOICES,timingHz:CLOCK,framesPerRow:12,tempo:144,autoMacro:true,name:'Small Warm Room',artist:'Claude',
    subtitle:'By Claude · rain, a pencil, tea and a sleeping cat, for the end of a long night',
    macros:used.map(id=>macros[id]),patterns,playMode:'song',songLoop:true,songLoopStart:LOOP/(BAR*2),songOrder:patterns.map((_,i)=>i),macroKeys:make(10,i=>i)};
}
