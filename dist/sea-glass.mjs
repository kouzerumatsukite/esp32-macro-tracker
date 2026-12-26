// Sea Glass — original composition and tracker programming by Claude.
// Liquid drum and bass at 172 bpm, D major, six voices, on a 240 Hz engine clock.
// Written for the per-step noise clock that Kouzy and CutieDot added:
//  - Snare: a pitched PWM step or two, then noise ANDed with a 190 Hz pulse, so the body and
//    the wires come out of one voice at once.
//  - Hats, crash and shaker: noise clocks between 4 and 32 kHz.
//  - Waves: one long swell each, whose noise clock opens and closes with its volume.
//  - The flute starts every note with a few steps of breath, then turns into a clean pulse.
//  - The kick begins with a single noisy step as its click.
// Rows are 1/24 of a beat, so ghost notes can sit a little late.
// Lines: note + octave + length in sixteenths, '-' rests, '|' ends a bar.
import {blankMacro, parsePitch, wrap} from './engine.mjs';

export function seaGlass(){
  const BAR=96, CLOCK=240, LEAD=0, SIDE=1, KEYS=2, AIR=3, LOW=4, DRUM=5, TAU=Math.PI*2;
  const make=(n,f)=>Array.from({length:n},(_,i)=>f(i)), macros=[], bank={}, events=[];
  const generator=state=>()=>{state=(state+0x6D2B79F5)|0;let t=Math.imul(state^state>>>15,1|state);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};
  const random=generator(172), grain=generator(240), pick=(list,by=random)=>list[Math.floor(by()*list.length)];
  const byte=x=>Math.max(0,Math.min(255,Math.round(x)));
  // Noise clock in Hz to the tracker's byte.
  const hz=f=>byte(1+254*Math.log(Math.max(16,f)/16)/Math.log(2000));

  // frame -> [pitch, duty, volume, noise byte, absolute?]; hold = loop start of a sustained sound.
  const define=(name,{length,rate=1/4,hold,f})=>{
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

  // ---- Drums -------------------------------------------------------------------------------
  // Drums are triggered at the highest base note, so a step can reach pitch 382 (8.1 kHz).
  const FULL=255;
  const KICK=define('Kick',{length:46,rate:1,f:i=>[6+140*Math.exp(-i/5),i?128:FULL,255*Math.min(1,(48-i)/18),i?0:hz(5000),true]});
  const SOFTKICK=define('Soft kick',{length:36,rate:1,f:i=>[6+90*Math.exp(-i/5),128,225*Math.min(1,(38-i)/20),0,true]});
  const snare=(name,length,k,body,bright)=>define(name,{length,rate:1,f:i=>i<2?[body+34-i*14,128,255,0,true]:[...i%4===2?[body-Math.min(10,i),150]:i%4===3?[body,FULL]:[380-i%3*9-255,128],255*Math.exp(-(i-2)/k)*Math.min(1,(length-i)/8),hz(bright*Math.exp(-i/90)),i%4>1]});
  const SNARE=make(2,n=>snare('Snare '+(n+1),58,15+n*2,122+n*3,15000)), GHOST=make(2,n=>snare('Ghost snare '+(n+1),20,4.5+n,118+n*4,9000));
  // High PWM gates move the noise up, away from the snare.
  const hat=(name,length,k,low=0)=>define(name,{length,rate:1,f:i=>[[382,371,360,376][i&3]-255-low,128,235*Math.exp(-i/k)*Math.min(1,(length-i)/5),hz(32000)]});
  const HAT=make(3,n=>hat('Closed hat '+(n+1),12+n*3,3+n*1.1,n*9)), OPEN=make(2,n=>hat('Open hat '+(n+1),46+n*8,17+n*3,n*7));
  const SAND=make(2,n=>define('Sand '+(n+1),{length:22,rate:1,f:i=>[120-n*12,80,200*Math.sin(Math.min(1,i/(9+n*2))*Math.PI/2)*Math.exp(-Math.max(0,i-9-n*2)/4),hz(12500-n*2500)]}));
  const RIM=define('Shell click',{length:9,rate:1,f:i=>[i<1?236:214,i<1?90:40,230*Math.exp(-i/2.2),i===1?hz(7000):0,true]});
  const TOM=make(3,n=>define('Drift tom '+(n+1),{length:52,rate:1,f:i=>[64-n*14+40*Math.exp(-i/6),i<4?200:128,240*Math.exp(-i/19)*Math.min(1,(52-i)/8),i<4?hz(2500):0,true]}));
  const CRASH=define('Crash',{length:250,rate:1/2,f:i=>[i%2?127:112,i<4?FULL:150,235*Math.exp(-i/62)*Math.min(1,(250-i)/60),hz(32000*Math.exp(-i/170))]});

  // ---- Sea ---------------------------------------------------------------------------------
  const wave=(name,length,peak,top,depth)=>define(name,{length,rate:1/8,f:i=>{
    const x=i/length, s=x<peak?Math.sin(x/peak*Math.PI/2)**2:Math.cos((x-peak)/(1-peak)*Math.PI/2)**1.6;
    return [0,FULL,depth*s*(.92+.08*grain()),hz(500*(top/500)**(s**.8)*(x<peak?1:1+.5*(x-peak)))];
  }});
  const WAVE=[wave('Wave 1',126,.42,7000,190),wave('Wave 2',150,.3,5200,205),wave('Wave 3',112,.55,8500,175)];
  const PEBBLES=make(3,n=>{let left=0,v=0;return define('Pebbles '+(n+1),{length:256,rate:1/2,f:i=>{if(left--<=0&&grain()<.16){v=70+grain()*150;left=1;}else v*=.35;return [[150,172,196,188][Math.floor(grain()*4)],60,v*Math.sin(i/256*Math.PI),hz(5000+grain()*8000),true];}});});
  const RISE=define('Undertow',{length:165,rate:1/4,f:i=>{const x=i/165;return [-40+x*160,150+70*Math.sin(i*TAU/5.2),40+190*x**1.4,hz(400*(32000/400)**x)];}});

  // ---- Tones -------------------------------------------------------------------------------
  const vib=(i,from,deep=1.3)=>i<from?0:Math.round(deep*Math.min(1,(i-from)/30)*Math.sin(TAU*5.6*i/60));
  const sway=(i,n,mid,deep)=>mid+deep*Math.asin(Math.sin(TAU*n*i/192))/(Math.PI/2);
  // Breath: noise ANDed with the note itself, so even the air is in tune.
  const flute=(name,breath,scoop)=>define(name,{length:256,hold:64,f:i=>[i<scoop?-4*(scoop-i)/scoop*2:vib(i,20),i<breath?172-i*4:sway(i,3,92,18),
    i<breath?120+i*14:i<64?238-i*.6:200,i<breath?hz(15000-i*900):0]});
  flute('Sea flute',4,0);flute('Sea flute slide',5,6);flute('Deep breath',13,3);
  define('Glass lead',{length:256,hold:64,f:i=>[i<1?48:vib(i,16),i<2?40:sway(i,6,104,58),i<64?248-i*.8:197]});
  define('Second voice',{length:256,hold:64,f:i=>[0,sway(i,3,70,20),i<3?90+i*40:i<64?200-i*.7:155]});
  define('Echo',{length:24,f:i=>[0,86,165*Math.exp(-i/8)]});
  define('Fade',{length:14,f:i=>[0,100,120*Math.exp(-i/4.5)]});
  define('Sea glass',{length:60,f:i=>[i<1?96:i<2?48:0,[128,64][i]??36,225*Math.exp(-i/12)]});
  define('Droplet',{length:20,f:i=>[i<2?24-i*12:0,60,190*Math.exp(-i/5)]});
  define('Reese',{length:192,rate:1/2,hold:0,f:i=>[0,128+96*Math.asin(Math.sin(TAU*i/192))/(Math.PI/2),235]});
  define('Round bass',{length:90,hold:89,rate:1/2,f:i=>[i<2?24:0,128-Math.min(30,i*.6),i<4?255:150+100*Math.exp(-i/34)]});
  define('Pop bass',{length:40,rate:1/2,f:i=>[i<1?48:0,30+80*Math.exp(-i/9),250*Math.exp(-i/15)]});
  const shaped=(kind,shape,spec)=>{const name=kind+' '+shape.join('-');return bank[name]!=null?name:define(name,spec);};
  const stab=shape=>shaped('Tide stab',shape,{length:48,f:i=>[4*shape[i%shape.length]+(i<1?48:0),[30,48,70][i]??92,225*Math.exp(-i/14)]});
  const pad=shape=>shaped('Haze',shape,{length:240,hold:48,f:i=>[4*shape[i%shape.length],96+50*Math.sin(TAU*i/96),i<48?24+3*i:168]});

  // Base notes stop at D#6. Anything higher is played an octave down by a copy of the macro
  // whose steps all sit an octave up.
  const octave=name=>{
    const high=name+' 8va';
    if(bank[high]==null){const m=structuredClone(macros[bank[name]]);m.name=high;m.pitches=m.pitches.map((p,i)=>i<m.loopend?wrap(Math.min(127,(p>127?p-256:p)+48)):p);bank[high]=macros.push(m)-1;}
    return high;
  };
  const add=(channel,priority,row,length,name,pitch,volume)=>pitch>255?add(channel,priority,row,length,octave(name),pitch-48,volume):events.push({channel,priority,start:Math.round(row),end:Math.round(row)+Math.max(1,Math.round(length)),name,pitch,volume,id:events.length});
  const at=x=>{const w=Math.floor(x);return w*6+(w%2?1:0)+(x-w)*6;};

  // ---- Harmony -----------------------------------------------------------------------------
  const semi=s=>({C:0,D:2,E:4,F:5,G:7,A:9,B:11})[s[0]]+(s[1]==='#'?1:s[1]==='b'?-1:0);
  // Written notes may go above the highest base note; add() deals with those.
  const pitchOf=text=>parsePitch(text)??parsePitch(text.replace(/\d$/,o=>o-1))+48;
  const quality={maj9:[4,11,14],maj7:[4,7,11],m9:[3,10,14],m7:[3,7,10],6:[4,7,9],sus:[5,10,14],'7sus':[5,7,10],7:[4,7,10]};
  const chord=text=>{const [,r,q]=/^([A-G][b#]?)(.*)$/.exec(text), n=semi(r), v=quality[q].map(t=>30+(n+t+6)%12).sort((a,b)=>a-b);return {tones:v.map(x=>x%12).concat(n%12),low:v[0],shape:v.map(x=>x-v[0]),bass:n,
    // The pad leaves out whatever sits a semitone from the root, so the tune may rest there.
    soft:[q.startsWith('m')&&!q.startsWith('maj')?3:q.includes('sus')?5:4,7,/^m[79]/.test(q)?10:14].map(t=>30+(n+t+6)%12).sort((a,b)=>a-b)};};
  const A='Dmaj9 Dmaj9 Bbmaj7 Csus Dmaj9 Bm7 Gmaj7 A7sus ', B='Gmaj9 A6 F#m7 Bm9 Em9 A7sus Bbmaj7 C6 ';
  const chart=(A+'Dmaj9 Dmaj9 Bbmaj7 Csus Dmaj9 Bm7 Gmaj7 A7sus '+A+A+B+'Bm9 Gmaj7 Em7 F#7 Bm9 Gmaj7 Bbmaj7 C6 '+A+B+'Dmaj9 Bbmaj7 Csus Dmaj9').trim().split(/ +/).map(chord);
  [15,31,55,61].forEach(b=>chart[b]=chord('A7'));      // where the tune rests on C#
  const total=chart.length*BAR, harmony=x=>chart[Math.min(chart.length-1,Math.floor(x/16))];
  const notes=(text,start)=>text.split('|').flatMap((bar,b)=>{
    let x=(start+b)*16;
    const list=bar.trim().split(' ').map(k=>{const m=/^(?:([A-G][#b]?\d)|-)(\d+)$/.exec(k),n={x,length:+m[2],pitch:m[1]?pitchOf(m[1]):null};x+=n.length;return n;});
    if(x!==(start+b+1)*16)throw new Error('Bar '+(start+b)+': '+bar);
    return list.filter(n=>n.pitch!==null);
  });
  const sing=(list,name,volume,{echo=0,gate=.92,slide}={})=>list.forEach((n,i)=>{
    const s=at(n.x), e=at(n.x+n.length), before=list[i-1], leap=slide&&before&&before.x+before.length===n.x&&n.pitch-before.pitch>=16&&n.length>=4;
    add(LEAD,3,s,(e-s)*gate,leap?slide:name,n.pitch,volume);
    if(echo&&n.length>=2){add(SIDE,1,at(n.x+3),16,'Echo',n.pitch,echo);if(n.length>=4)add(SIDE,.8,at(n.x+6),16,'Echo',n.pitch,Math.max(1,echo-3));}
  });
  const line=(list,channel,name,volume,priority=3,gate=.93)=>list.forEach(n=>{const s=at(n.x);add(channel,priority,s,(at(n.x+n.length)-s)*gate,name,n.pitch,volume);});
  // The second voice: the nearest chord tone at least three semitones under the tune.
  const under=(list,volume)=>line(list.map(n=>{let p=n.pitch/4-3;while(!harmony(n.x).tones.includes(p%12))p--;return {...n,pitch:p*4};}),SIDE,'Second voice',volume);

  // ---- Players -----------------------------------------------------------------------------
  const drums=(bar,patterns,scale=1)=>patterns.forEach((text,b)=>[...text].forEach((c,x)=>{
    const row=at((bar+b)*16+x), hit=(name,v,length,late=0)=>add(DRUM,9,row+late,length,name,255,Math.max(1,Math.round(v*scale)));
    if(c==='S')hit(SNARE[b%2],15,24);
    if(c==='g')hit(pick(GHOST),6+Math.floor(random()*3),8,1);
    if(c==='h')hit(pick(HAT),7+Math.floor(random()*3),6);
    if(c==='H')hit(pick(HAT),11,7);
    if(c==='o')hit(OPEN[x>>3],10,16);
    if(c==='s')hit(pick(SAND),8,8);
    if(c==='r')hit(RIM,10,5);
    if('123'.includes(c))hit(TOM[c-1],14,14);
  }));
  const feet=(bar,patterns)=>patterns.forEach((text,b)=>[...text].forEach((c,x)=>{if(c==='K')add(LOW,9,at((bar+b)*16+x),7,KICK,144,15);if(c==='k')add(LOW,9,at((bar+b)*16+x),6,SOFTKICK,144,11);}));
  const breaks=['H.h.S.hghgh.S.hg','H.hoS.hghgh.S.o.','H.h.S.hghgh..gSh','hghoSgh.hgSgh.oo','H.h.S.hghgo.S.hg','HghsS.hgSgh.S.hs','H.h.S.ogh.h.Sgsg','HgS.hgS.hgS.S1S2'];
  const kicks=['K.K.......KK....','K.........K.....','K.K.......K..K..','K..K..K.........','K.K......KK.....','K.....K...K..K..','K.K.......KK....','K..K..K...K.....'];
  const turn=(list,n)=>list.map((_,i)=>list[(i+n)%8]);
  const riffs=[[[0,6,0,'r'],[6,2,12,'p'],[8,2,0,'r'],[12,4,7,'r']],[[0,4,0,'r'],[5,1,12,'p'],[6,5,0,'r'],[13,1,12,'p'],[14,2,-1,'r']],
    [[0,3,0,'r'],[3,3,0,'r'],[7,1,12,'p'],[8,6,7,'r'],[14,2,12,'p']],[[0,8,0,'r'],[9,1,12,'p'],[11,3,0,'r'],[14,2,-1,'r']]];
  const bassline=(from,to,volume,shift=0)=>{for(let b=from;b<to;b++)riffs[(b+shift)%4].forEach(([x,n,d,k])=>{
    const h=chart[b].bass, next=chart[Math.min(b+1,chart.length-1)].bass, p=d===-1?Math.max(0,next+(next>h?-2:next<h?2:0)):h+d;
    add(LOW,2,at(b*16+x),(at(x+n)-at(x))*.95,k==='p'?'Pop bass':'Round bass',p*4,volume);
  });};
  const reese=(from,to,volume)=>{for(let b=from;b<to;b++)add(LOW,1,b*BAR,BAR-2,'Reese',chart[b].bass*4,volume);};
  const stabs=(from,patterns,volume)=>patterns.forEach((text,b)=>[...text].forEach((c,x)=>{if(c==='.')return;const h=chart[from+b];add(KEYS,2,at((from+b)*16+x),c==='X'?22:11,stab(h.shape),h.low*4,Math.min(15,volume+(c==='X'?1:c==='x'?0:-4)));}));
  // Broken chords in drops of glass: up and down over two octaves, never the same bar twice.
  const drops=(from,to,volume,density,name='Sea glass')=>{for(let b=from;b<to;b++){const h=chart[b], t=[...h.shape.map(s=>h.low+s),...h.shape.map(s=>h.low+s+12)];let i=Math.floor(random()*3), up=1;
    for(let x=0;x<16;x++){if(random()>density[x&3])continue;add(KEYS,2,at(b*16+x),name==='Droplet'?8:14,name,t[i]*4,Math.max(1,volume-Math.floor(random()*4)-(x&1)));i+=up*(random()<.25?2:1);if(i>5){i=4;up=-1;}if(i<0){i=1;up=1;}}}};
  const haze=(from,to,volume)=>{for(let b=from;b<to;b++)add(AIR,1,b*BAR,BAR,pad(chart[b].soft.map(x=>x-chart[b].soft[0])),chart[b].soft[0]*4,volume);};
  const sea=(bar,x,n,volume,rows)=>add(AIR,4,at(bar*16+x),rows??(n===1?300:n===2?250:270),WAVE[n],144,volume);
  const crash=(bar,volume=13)=>add(AIR,6,bar*BAR,140,CRASH,255,volume);

  // ---- The song ----------------------------------------------------------------------------
  // 0-7    Low tide: waves first, then glass in the sand.
  sea(0,0,1,13);sea(2,12,0,12);sea(5,4,2,12);
  add(DRUM,1,BAR*.9,150,PEBBLES[0],255,8);add(DRUM,1,BAR*3.2,150,PEBBLES[1],255,8);
  drops(1,4,11,[.75,.2,.55,.15]);drops(4,8,12,[.9,.35,.7,.3]);
  reese(2,4,6);reese(4,8,8);
  sing(notes("-8 F#58|E54 A512|-16|-16",4),'Deep breath',10,{echo:6});
  drums(6,['..s...s...s...s.','s.s.r.s.s.srs.rr']);
  // 8-15   The break finds its feet.
  crash(8,10);drums(8,['h.h.S.hgh.h.S.hg','h.hsS.h.hgh.S.o.','h.h.S.hgh.hgS.hg','h.hoS.hghs.gSs.g',breaks[0],breaks[1],breaks[2],'HgS.hgSghSgSSSSS'],.92);
  feet(8,turn(kicks,1));bassline(8,16,13);haze(10,16,9);
  drops(8,16,11,[.8,.3,.6,.25],'Droplet');
  sing(notes("-16|-8 A52 B52 D64|-16|-10 C62 Bb52 G52|-16|-8 F#52 A52 D64|-16|-4 E52 G52 A52 B52 C#62 E62",8),'Glass lead',9,{echo:7});
  // 16-31  High tide: the tune.
  crash(16);crash(24);drums(16,breaks);feet(16,kicks);drums(24,turn(breaks,4).map((p,i)=>i===7?'HgSghgSgS1S2S3SS':p));feet(24,turn(kicks,3));
  bassline(16,32,15,1);haze(17,24,9);haze(25,32,9);
  sing(notes("F#56 E52 F#54 A54|B56 A52 F#58|F56 E52 D54 C54|D510 -2 G52 A52|A56 B52 C#64 E64|D66 C#62 B54 A54|B56 A52 F#54 D54|E512 -4",16),'Sea flute',11,{echo:7,slide:'Sea flute slide'});
  sing(notes("F#56 E52 F#54 A54|D66 C#62 A58|D64 C62 Bb56 A52 F52|G510 -2 A52 C62|C#64 D62 E66 F#64|D66 B52 A54 F#54|G54 A52 B56 D64|C#66 B52 A58",24),'Sea flute',11,{echo:8,slide:'Sea flute slide'});
  stabs(16,['..X.......x..o..','....x..o......x.','..X.......x..o..','......x...x..o..','..X....o..x.....','....x..o..x...o.','..X.......x..o..','x..x..x...o..o..'],11);
  stabs(24,['..X....o..x..o..','....x..o......x.','x.....x...x..o..','..x...o...x..x..','..X....o..x.....','....x..o..x...o.','..X..x....x..o..','x..x..x..x..x.x.'],11);
  // 32-39  Current: a second tune, harmonised, over a rolling bass.
  crash(32);drums(32,turn(breaks,2).map((p,i)=>i===7?breaks[3]:p));feet(32,turn(kicks,5));bassline(32,40,15,2);haze(33,40,8);
  {
    const tune=notes("-2 B52 D62 F#62 E66 D62|C#64 E68 C#64|A54 C#62 E66 D62 C#62|D66 C#62 B54 F#54|G54 B52 D66 B54|E64 D62 B56 A54|D66 F62 A64 F64|G66 E62 C64 G54",32);
    sing(tune,'Glass lead',10);under(tune,10);
  }
  drops(32,40,11,[.5,.55,.35,.6],'Droplet');
  // 40-47  Under water: the drums sink, the flute breathes.
  crash(40,11);sea(41,8,1,13);sea(44,4,0,12);
  reese(40,46,9);reese(46,48,11);add(DRUM,1,40*BAR+30,150,PEBBLES[2],255,8);add(DRUM,1,42*BAR+20,150,PEBBLES[0],255,8);
  sing(notes("F#512 E54|D58 B48|G58 B58|A#412 C#54|D512 F#54|B512 A54|F58 D64 C64|E612 -4",40),'Deep breath',13,{echo:8});
  drops(40,46,12,[.85,.3,.65,.3]);stabs(46,['x..x..x..x..x.x.','xoxoxoxoxxxxxxxx'],10);
  drums(43,['..s...s...s...s.','s.s.r.s.s.s.r.ss','s.shr.s.s.shr.hs','hghghghgShghghgh','SgggSgggSgSgSSSS'],.85);feet(44,['k...............','k.......k.......','k...k...k...k...','k.k.k.k.........']);
  add(AIR,7,46*BAR,BAR*2-6,RISE,144,12);
  // 48-63  Full moon: a dancing new tune, then the second one again, higher at the end.
  crash(48,14);crash(56);drums(48,turn(breaks,5).map((p,i)=>i===7?breaks[7]:p));feet(48,turn(kicks,2));bassline(48,64,15,3);haze(49,56,8);haze(57,64,8);
  sing(notes("A52 F#52 D52 A52 -2 B54 A52|F#52 E52 D52 F#52 -2 A56|F52 D52 Bb42 F52 -2 G54 A52|G52 F52 D52 G52 C64 Bb54|A52 D62 F#62 E62 -2 D64 C#62|D62 B52 F#52 B52 -2 C#64 D62|B52 A52 G52 B52 D64 G64|E66 D62 C#64 B54",48),'Glass lead',10,{echo:8});
  stabs(48,['....X..o..x.....','..x....o....x..o','....X..o..x.....','..x...x...x..o..','....X..o..x..o..','..x....o....x...','....X..o..x...o.','x..x..x...x..x..'],11);
  drums(56,turn(breaks,1).map((p,i)=>i===7?'HgSghgSgS1S1S2S3':i===6?breaks[4]:p));feet(56,turn(kicks,4));
  {
    const tune=notes("-2 B52 D62 F#62 A66 F#62|E64 C#68 E64|C#64 E62 A66 F#62 E62|D66 F#62 D64 B54|G54 B52 E66 D64|C#64 D62 E66 G64|F64 D62 Bb52 D64 F64|G64 A62 G62 E68",56);
    sing(tune,'Sea flute',11,{slide:'Sea flute slide'});under(tune,10);
  }
  drops(56,64,11,[.5,.55,.35,.6],'Droplet');
  // 64-67  The water comes back for the glass.
  crash(64,12);sea(65,0,1,13);sea(66,14,0,10,200);
  drums(64,['H.h.S.hgh...r...','....s...r.....s.']);feet(64,['K.K.......K.....','k...............']);
  reese(64,67,9);add(LOW,1,67*BAR,BAR-24,'Reese',pitchOf('D1'),7);
  sing(notes("F#612 -4|D68 F64 C64|D612 -4|-16",64),'Deep breath',12,{echo:7});
  drops(64,66,12,[.85,.3,.65,.3]);drops(66,67,10,[.7,.1,.4,.1]);
  ['D5','A5','C#6','E6','F#6'].forEach((p,i)=>add(KEYS,3,67*BAR+i*7,i===4?70:14,'Sea glass',pitchOf(p),12-i));

  events.slice().forEach(e=>{if(/^(Sea flute|Deep|Glass lead|Second|Reese|Round)/.test(e.name))events.push({...e,priority:.5,start:e.end,end:e.end+4,name:e.name.endsWith('8va')?octave('Fade'):'Fade',id:events.length});});

  // ---- Flatten to six voices ---------------------------------------------------------------
  const VOICES=6, rows=make(total,()=>Array(VOICES).fill(null));
  const silent=blankMacro('Silence',1);Object.assign(silent,{releaseMacro:null,rate:1/32});silent.volumes[0]=0;silent.duties[0]=0;
  const OFF=macros.push(silent)-1;
  for(let channel=0;channel<VOICES;channel++){
    const owner=Array(total).fill(null);
    events.filter(e=>e.channel===channel).sort((a,b)=>a.priority-b.priority||a.start-b.start||a.id-b.id).forEach(e=>{for(let r=Math.max(0,e.start);r<Math.min(total,e.end);r++)owner[r]=e;});
    let last=null;
    for(let r=0;r<total;r++){
      const e=owner[r];
      if(e===last)continue;
      if(!e){if(last)rows[r][channel]={base:0,macro:OFF,volume:0};last=null;continue;}
      if(!Number.isInteger(e.pitch)||e.pitch<0||e.pitch>255)throw new Error(e.name+' '+e.pitch+' at bar '+r/BAR);
      const m=macros[bank[e.name]], spent=r>e.start&&m.volumes[m.loopstart]===0;
      rows[r][channel]=spent?{base:0,macro:OFF,volume:0}:{base:e.pitch,macro:bank[e.name],volume:e.volume};
      last=e;
    }
  }
  const used=[...new Set(rows.flat().flatMap(c=>c?.macro!=null?[c.macro]:[]))].sort((a,b)=>a-b), slot=new Map(used.map((id,i)=>[id,i]));
  rows.forEach(row=>row.forEach(c=>{if(c?.macro!=null)c.macro=slot.get(c.macro);}));
  const names=[...Array(4).fill('Low tide'),...Array(4).fill('Finding its feet'),...Array(8).fill('High tide'),...Array(4).fill('Current'),...Array(4).fill('Under water'),...Array(4).fill('Full moon'),...Array(4).fill('Current, higher'),'Gone out','Sea glass'];
  const patterns=names.map((name,i)=>{const same=names.filter(n=>n===name).length, nth=names.slice(0,i+1).filter(n=>n===name).length;return {name:name+(same>1?' '+nth:''),loop:true,loopstart:0,loopend:BAR*2,rows:rows.slice(i*BAR*2,(i+1)*BAR*2)};});
  return {schema:1,noiseTop:32000,voiceCount:VOICES,timingHz:CLOCK,framesPerRow:4,tempo:172,autoMacro:true,name:'Sea Glass',artist:'Claude',
    subtitle:'By Claude · waves, sand and a fast break, all made with the noise clock',
    macros:used.map(id=>macros[id]),patterns,playMode:'song',songLoop:true,songOrder:patterns.map((_,i)=>i),macroKeys:make(10,i=>i)};
}
