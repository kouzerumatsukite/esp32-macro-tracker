// Tin Can Telephone — original composition and tracker programming by Claude, for Kouzy,
// whose ESP8266 learned to play stereo through two little black buzzers on the day this was written.
//
// One can on the left, one on the right, a wire between them. First they say hello and answer each
// other. Then both talk at once: their phrases loop in different lengths (12 against 14 rows, then 10
// against 18), so no two bars line up the same way. The wire gets long and dreamy, the line breaks, and
// when it is back both cans say the same words, in phase: two voices at the far ends of the stereo
// field become one in the middle.
//
// What does what: pan puts the cans on their sides and lets every pluck run along the wire. Fine pitch
// makes glides and vibrato smooth. "In step" macros reset their phase, so the unison is really one wave.
// One REL release fades any voice from whatever it was doing. Phase jumps and noise break the line.
// Lanes loop the chatter and the hats, and most slots have a groove of their own.
//
// A bar is 16 rows. Notes are note + octave + length (1 may be left out), '-' is a rest.
import {blankMacro, parsePitch, wrap} from './engine.mjs';

export function tinCanTelephone(){
  const TAU=2*Math.PI, BAR=16, VOICES=8, [L,R,WIRE,PAD1,PAD2,BASS,DRUM,HAT]=[0,1,2,3,4,5,6,7];
  const macros=[], patterns=[], songOrder=[], songSlots=[], make=(n,f)=>Array.from({length:n},(_,i)=>f(i));
  const byte=x=>Math.max(0,Math.min(255,Math.round(x))), hz=f=>byte(254*Math.log(f/16)/Math.log(2000));
  let seed=20261225;const grain=()=>(seed=(seed*1103515245+12345)%2147483648)/2147483648;

  // f(i) gives a step: s = pitch steps from the note (fractions become fine pitch) or at = an absolute
  // pitch, d = duty, v = volume, n = noise clock in Hz, pan, phase. Without hold the sound ends in silence.
  const mac=(name,length,f,{hold,rate=1,pan=0,reset=false}={})=>{
    const m=blankMacro(name,length+(hold==null?1:0)), steps=make(length,f), has=k=>steps.some(s=>s[k]!=null);
    Object.assign(m,{loopstart:hold??length,rate});
    if(hold==null)m.volumes[length]=0;
    if(has('n'))Object.assign(m,{noise:make(256,()=>0),noiseOn:make(256,()=>false)});
    if(has('pan')||pan)m.pan=make(256,()=>wrap(pan));
    if(steps.some(s=>s.s%1))m.fine=make(256,()=>0);
    if(has('phase'))Object.assign(m,{phase:make(256,()=>0),phaseRelative:make(256,()=>true)});
    if(reset)m.resetPhase=true;
    steps.forEach(({s=0,at,d=128,v,n,pan:p,phase},i)=>{
      m.pitches[i]=at==null?wrap(Math.round(s)):Math.round(at);m.relative[i]=at==null;
      if(m.fine&&at==null)m.fine[i]=wrap(Math.max(-128,Math.min(127,Math.round((s-Math.round(s))*256))));
      m.duties[i]=byte(d);m.volumes[i]=byte(v);
      if(n!=null){m.noise[i]=hz(n);m.noiseOn[i]=true;}
      if(p!=null)m.pan[i]=wrap(Math.max(-127,Math.min(127,Math.round(p))));
      if(phase!=null){m.phase[i]=phase;m.phaseRelative[i]=false;}
    });
    return macros.push(m)-1;
  };
  // A release that knows nothing about the note before it: everything REL and unchanged, only quieter.
  const fade=(name,length,k,drop=0)=>{
    const id=mac(name,length,i=>({s:-drop*(i/length)**2,d:0,v:255*Math.exp(-i/k)*Math.min(1,(length-i)/6),pan:0})), m=macros[id], all=()=>make(256,()=>true);
    return Object.assign(m,{dutyRelative:all(),volumeRelative:all(),panRelative:all(),fineRelative:all(),fine:m.fine??make(256,()=>0)}), id;
  };
  const FADE=fade('Fade from anything',50,13), STOP=fade('Stop',10,4), HANGUP=fade('Line goes dead',150,60,26);

  // ---- The two cans ------------------------------------------------------------------------
  // A nasal, narrow pulse that opens like a mouth. Vibrato is fine pitch, 42 steps per wave.
  const sing=(i,deep=.45)=>deep*Math.min(1,Math.max(0,(i-40)/48))*Math.sin(TAU*(i-88)/42);
  const scoop=(i,from,n)=>i<n?-from*(1-i/n)**2:0;
  const can=(name,pan,mouth,options={})=>mac(name,256,i=>({s:scoop(i,options.from??5,options.slide??9)+sing(i,options.vibrato??.45),
    d:14+(mouth-14)*(1-Math.exp(-i/7))+13*Math.sin(TAU*(i-88)/84)*Math.min(1,i/88),v:i<3?130+40*i:200+50*Math.exp(-i/30)}),{hold:88,pan,reset:options.reset});
  const CAN={[L]:can('Left can',-96,58),[R]:can('Right can',96,96)};
  const STEP={[L]:can('Left, in step',-127,78,{reset:true,from:4,slide:7,vibrato:.4}),[R]:can('Right, in step',127,78,{reset:true,from:4,slide:7,vibrato:-.4})};
  const SLOW={[L]:can('Left can, far away',-96,74,{from:12,slide:26,vibrato:.6}),[R]:can('Right can, far away',96,112,{from:12,slide:26,vibrato:.6})};
  // "Hello?" goes up at the end, with a real glide.
  const ask=(name,pan,mouth)=>mac(name,112,i=>({s:scoop(i,6,10)+(i>34?14*((i-34)/78)**1.5:0),d:14+(mouth-14)*(1-Math.exp(-i/9)),v:i<3?130+40*i:235*Math.min(1,(112-i)/40)}),{pan});
  const ASK={[L]:ask('Left can asks',-96,58),[R]:ask('Right can asks',96,96)};
  const echo=(name,pan)=>mac(name,72,i=>({s:0,d:26+i*.4,v:210*Math.exp(-i/22)}),{pan});
  const ECHO={[L]:echo('Echo, left end',-112),[R]:echo('Echo, right end',112)};

  // ---- The wire ----------------------------------------------------------------------------
  // Every pluck runs from one end to the other while the string wobbles.
  const pluck=(name,from,length=150,k=40)=>mac(name,length,i=>({s:i<2?48:.42*Math.exp(-i/26)*Math.sin(TAU*i/15),d:24+96*Math.exp(-i/16),v:i<2?150:240*Math.exp(-i/k),pan:from*Math.cos(Math.PI*Math.min(1,i/105))}));
  const RUN=[pluck('Wire, left to right',-112),pluck('Wire, right to left',112)];
  const TWANG=mac('Long wire twang',250,i=>({s:1.6*Math.exp(-i/45)*Math.sin(TAU*i/9),d:40+80*Math.exp(-i/30)+20*Math.sin(TAU*i/50),v:250*Math.exp(-i/75)*Math.min(1,(250-i)/20),pan:-118*Math.cos(TAU*i/(120+i*.35))}),{rate:.5});

  // ---- Chords, bass ------------------------------------------------------------------------
  const stab=(name,pan)=>mac(name,74,i=>({s:0,d:44+70*(1-Math.exp(-i/8)),v:i<2?140:245*Math.exp(-i/30)}),{pan});
  const STAB=[stab('Chord, left',-58),stab('Chord, right',58)];
  // Ensemble strings: fast PWM and a slow entry, swaying around their side.
  const bow=(name,side)=>mac(name,256,i=>({s:side*.13*Math.sin(TAU*i/192),d:104+58*Math.sin(TAU*(i/48+side*.1)),v:i<64?18+3.1*i:216,pan:side*(62+34*Math.sin(TAU*i/192))}),{hold:64});
  const BOW=[bow('Long string, left',-1),bow('Long string, right',1)];
  const LOW=mac('Round bass',256,i=>({s:i<2?28:i<4?10:0,d:128-44*Math.min(1,i/50),v:i<4?255:138+112*Math.exp(-i/46)}),{hold:255});

  // ---- Drums -------------------------------------------------------------------------------
  const drum={
    K:mac('Kick',44,i=>({at:5+138*Math.exp(-i/5),d:128,v:255*Math.min(1,(44-i)/20),...(i<1&&{d:255,n:5000})})),
    k:mac('Soft kick',34,i=>({at:5+92*Math.exp(-i/5),d:128,v:215*Math.min(1,(34-i)/20)})),
    S:mac('Snare',58,i=>i<2?{at:158-i*14,d:128,v:255}:i%4===2?{at:120-Math.min(9,i),d:150,v:235*Math.exp(-i/13)}:{at:200,d:255,v:210*Math.exp(-i/15),n:13500*Math.exp(-i/85)}),
    g:mac('Ghost snare',20,i=>({at:200,d:255,v:100*Math.exp(-i/5),n:8500})),
    T:mac('Tom, left',52,i=>({at:62+42*Math.exp(-i/6),d:i<4?200:128,v:235*Math.exp(-i/20)*Math.min(1,(52-i)/8),...(i<3&&{n:2500})}),{pan:-60}),
    t:mac('Tom, right',52,i=>({at:48+42*Math.exp(-i/6),d:i<4?200:128,v:240*Math.exp(-i/20)*Math.min(1,(52-i)/8),...(i<3&&{n:2500})}),{pan:60})};
  // Knuckles on tin: three pitches that do not belong together, at 80 a second each.
  const knock=(name,pan,low)=>mac(name,30,i=>i<2?{at:240,d:255,v:200,n:6500}:{at:[204,167,226][i%3]-low,d:92,v:245*Math.exp(-i/6.5)},{pan});
  Object.assign(drum,{l:knock('Knock, left can',-118,0),r:knock('Knock, right can',118,11)});
  // Hats are played on the highest note, so the pulse that gates the noise can go up to 8 kHz.
  const hat=(name,pan,length,k)=>mac(name,length,i=>({s:[127,116,105,121][i&3],d:128,v:225*Math.exp(-i/k)*Math.min(1,(length-i)/5),n:32000}),{pan});
  const hats={h:hat('Hat, left',-72,14,3.6),H:hat('Hat, right',72,16,4.4),o:hat('Open hat',34,60,20),c:hat('Closing hat',-30,22,8),
    s:mac('Shaker, left',26,i=>({s:[84,60,97][i%3],d:128,v:190*Math.sin(Math.PI*Math.min(1,(i+1)/20)),n:15000}),{pan:-84}),
    z:mac('Shaker, right',24,i=>({s:[84,60,97][i%3],d:128,v:140*Math.sin(Math.PI*Math.min(1,(i+1)/16)),n:13000}),{pan:84}),
    X:mac('Crash',250,i=>({s:[127,98,110][i%3],d:140,v:225*Math.exp(-i/62)*Math.min(1,(250-i)/60),n:32000*Math.exp(-i/190),pan:70*Math.sin(TAU*i/125)}),{rate:.5})};

  // ---- The broken line ---------------------------------------------------------------------
  // The voice hangs on one word while phase, pan and level jump; crackle is noise clocked at random.
  let level=0,side=0,sag=0;
  const BREAK=mac('Bad connection',255,i=>{
    if(i%6===0){level=grain()<.3+i/500?0:120+grain()*110;side=(grain()*2-1)*120;}
    sag-=i>110?.085*grain():.02*grain();
    return {s:sag,d:40+30*grain(),v:level*(1-i/300),pan:side,...(i%6===0&&{phase:Math.floor(grain()*256)})};
  });
  let burst=0;
  const CRACKLE=mac('Crackle',255,i=>{burst=grain()<.09?230:burst*.5;return {s:0,d:255,v:burst*(1-i/280),n:1500*8**grain(),pan:(grain()*2-1)*110};});
  const CLICK=mac('Can put down',12,i=>({at:i<2?230:96,d:i<2?255:110,v:230*Math.exp(-i/3),...(i<2&&{n:4000})}));

  // ---- Writing -----------------------------------------------------------------------------
  const semitone=s=>({C:0,D:2,E:4,F:5,G:7,A:9,B:11})[s[0]]+(s[1]==='#'?1:s[1]==='b'?-1:0);
  const qualities={maj7:[0,4,7,11,14],m7:[0,3,7,10,14],7:[0,4,7,10,14],m6:[0,3,7,9,14],6:[0,4,7,9,14],'7sus':[0,5,7,10,14],'':[0,4,7,12,14]};
  const chord=text=>{const [,root,quality]=/^([A-G][b#]?)(.*)$/.exec(text), n=semitone(root);return {n,q:qualities[quality],tones:qualities[quality].map(x=>(n+x)%12),bass:8+(n+4)%12};};
  let rows;
  const put=(r,v,base,macro,volume)=>{
    if(!rows[r]||!Number.isInteger(base)||base<0||base>255)throw new Error('Bad event @'+r+' voice '+v+' '+base);
    rows[r][v]={base,macro,volume};
  };
  const parse=(text,start)=>{
    let r=start;
    return text.split(' ').map(k=>{
      const m=/^(?:([A-G][#b]?\d)|-)(\d*)$/.exec(k);if(!m)throw new Error('Note '+k);
      const n={r,length:+m[2]||1,pitch:m[1]?parsePitch(m[1]):null};r+=n.length;return n;
    });
  };
  const span=notes=>notes.at(-1).r+notes.at(-1).length;
  // Notes with a fade in their rests. quiet leaves the rests alone, for an echo to use.
  const say=(notes,v,macro,volume)=>notes.forEach((n,i)=>{
    if(n.pitch!=null)put(n.r,v,n.pitch,macro,volume);
    else if(notes[i-1]?.pitch!=null)put(n.r,v,notes[i-1].pitch,FADE,volume);
  });
  // The other end of the line hears it a little later, wherever that voice has nothing to say itself.
  const delay=(notes,v,late,volume)=>notes.forEach(n=>{if(n.pitch!=null&&n.r+late<rows.length&&!rows[n.r+late][v])put(n.r+late,v,n.pitch,ECHO[v],volume);});
  // The same words, a chord tone lower.
  const below=(notes,at)=>notes.map(n=>{
    if(n.pitch==null)return n;
    let x=n.pitch/4-3;while(!at(n.r).tones.slice(0,4).includes(x%12))x--;
    return {...n,pitch:x*4};
  });
  const finish=(name,{lanes={},groove}={})=>{
    songOrder.push(patterns.push({name,loop:true,loopstart:0,loopend:rows.length,rows})-1);
    const slot={};
    if(Object.keys(lanes).length)slot.lanes=make(VOICES,v=>v in lanes?{pattern:lanes[v],loop:true}:null);
    if(groove)slot.groove=groove;
    songSlots.push(Object.keys(slot).length?slot:null);
  };
  const empty=n=>make(n,()=>make(VOICES,()=>null));
  // A sequence for one voice, as long as it likes to be.
  const lane=(name,length,write)=>{
    const before=rows;rows=empty(length);write();
    const id=patterns.push({name,loop:true,loopstart:0,loopend:length,rows})-1;rows=before;return id;
  };
  const chatter=(name,v,text,volume=13)=>{const notes=parse(text,0);return lane(name,span(notes),()=>say(notes,v,CAN[v],volume));};
  const hatLane=(name,text,volume=9)=>lane(name,text.length,()=>[...text].forEach((c,i)=>{if(c!=='.')put(i,HAT,255,hats[c],volume);}));

  let near=[33,39], turn=0;
  // Bars of accompaniment. comp and wire: one hex volume or chord-tone index per row; bass: 1 3 5 6 7 8
  // are degrees, u and n lead into the next root from below and above, '-' stops.
  function back(chords,{comp,bow:bowed,wire,wireLevel=12,bass,drums,hat:hatText,next}){
    const bars=chords.split(' ').map(c=>c.split('_').map(chord)), at=r=>{const h=bars[Math.floor(r/BAR)];return h[Math.floor(r%BAR*h.length/BAR)];};
    bars.forEach((halves,b)=>{
      const s=b*BAR;
      // Third and seventh, each going to the nearest place.
      const guides=halves.map(h=>{
        const a=(h.n+h.q[1])%12, z=(h.n+h.q[3])%12, close=(tone,x)=>{let y=tone+36;while(y-x>6)y-=12;while(x-y>6)y+=12;return y<30?y+12:y>44?y-12:y;};
        const one=[close(a,near[0]),close(z,near[1])], two=[close(z,near[0]),close(a,near[1])], cost=p=>Math.abs(p[0]-near[0])+Math.abs(p[1]-near[1])+(p[0]===p[1]?99:0);
        return near=cost(one)<=cost(two)?one:two;
      });
      const guide=i=>guides[Math.floor(i*halves.length/BAR)];
      if(comp?.[b])[...comp[b]].forEach((c,i)=>{if(c!=='.'){const x=Math.min(15,parseInt(c,16)+5);put(s+i,PAD1,guide(i)[0]*4,STAB[0],x);put(s+i,PAD2,guide(i)[1]*4,STAB[1],x);}});
      if(bowed)halves.forEach((_,h)=>[PAD1,PAD2].forEach((v,k)=>put(s+h*BAR/halves.length,v,guides[h][k]*4,!b&&!h||bowed==='each'?BOW[k]:null,9)));
      if(wire?.[b])[...wire[b]].forEach((c,i)=>{
        if(c==='.')return;
        const h=at(s+i), x=parseInt(c,16), low=36+h.n;
        let n=(low>42?low-12:low)+h.q[x%5]+12*Math.floor(x/5);if(n>59)n-=12;
        put(s+i,WIRE,n*4,RUN[turn++%2],wireLevel);
      });
      if(bass?.[b])[...bass[b]].forEach((c,i)=>{
        if(c==='.')return;
        const h=at(s+i), to=(bars[b+1]?.[0]??chord(next??chords.split(' ')[0].split('_')[0])).bass;
        if(c==='-')put(s+i,BASS,h.bass*4,STOP,12);
        else put(s+i,BASS,(c==='u'?to-1:c==='n'?to+1:h.bass+({1:0,3:h.q[1],5:h.q[2],7:h.q[3],8:12})[c])*4,LOW,c==='u'||c==='n'?11:12);
      });
      if(drums?.[b])[...drums[b]].forEach((c,i)=>{if(c!=='.')put(s+i,DRUM,144,drum[c],'lr'.includes(c)?10:c==='g'?12:15);});
      if(hatText?.[b])[...hatText[b]].forEach((c,i)=>{if(c!=='.')put(s+i,HAT,255,hats[c],c==='X'?12:9);});
    });
    return at;
  }
  const SWING=[38,26];

  // ---- 1. Knock knock ----------------------------------------------------------------------
  rows=empty(64);
  [[0,'l'],[2,'l'],[10,'r'],[12,'r']].forEach(([r,c])=>put(r,DRUM,144,drum[c],12));
  put(16,WIRE,parsePitch('D3'),TWANG,13);
  put(24,L,parsePitch('A4'),CAN[L],11);put(26,L,parsePitch('D5'),ASK[L],13);
  delay([{r:24,pitch:parsePitch('A4')},{r:26,pitch:parsePitch('D5')}],R,4,6);
  put(36,R,parsePitch('A4'),CAN[R],11);put(38,R,parsePitch('E5'),ASK[R],13);
  delay([{r:36,pitch:parsePitch('A4')},{r:38,pitch:parsePitch('E5')}],L,4,6);
  put(32,WIRE,parsePitch('A2'),TWANG,12);
  put(32,PAD1,parsePitch('C#4'),BOW[0],7);put(32,PAD2,parsePitch('F#4'),BOW[1],7);
  put(48,PAD1,parsePitch('D4'),null,8);put(48,PAD2,parsePitch('G4'),null,8);
  say(parse('E5 - A5 -',48),L,CAN[L],12);say(parse('E5 - A5 -',52),R,CAN[R],12);
  say(parse('G5 E5 - C#5 E5 -3',56),L,CAN[L],12);
  put(48,BASS,parsePitch('A1'),LOW,12);put(60,BASS,parsePitch('A1'),STOP,12);
  [...'....l.....r.gSrl'].forEach((c,i)=>{if(c!=='.')put(48+i,DRUM,144,drum[c],'lr'.includes(c)?11:13);});
  finish('Knock knock',{groove:[...make(24,()=>34),...make(24,()=>33),...make(16,i=>SWING[i%2])]});

  // ---- 2. Hello? Hello! --------------------------------------------------------------------
  const HATS=hatLane('Hats, 24 rows','h.Hhh.H.h.HhH.h.o.c.hHH.',11);
  const TALK=['F#42 A4 D52 - C#52 A42 - E5 F#52 -2','-2 E5 C#5 A42 B4 C#52 - E42 -2 F#4 A4','B42 D5 F#52 - E52 D52 - B4 D52 -2','-2 E5 D5 Bb42 D5 E52 - G52 -2 F5 E5',
    'C#53 A4 C#52 E52 - A52 G#5 A5 E52 -','D#53 B4 D#52 F#52 - A52 F#5 D#5 C52 -','B42 E5 G52 - F#5 E5 D52 B4 C#5 D52 -2','E52 - C#5 E52 G52 F#52 E5 C#5 A44'];
  const TALK_CHORDS=['Dmaj7 F#m7 Gmaj7 Gm6','F#m7 B7 Em7 A7sus_A7'];
  const comps=[['..9...8...9.....','...9..8.....9...','..8...9..8......','...9....9..8....'],['..9..8....9.....','...9..9...8...9.','..9...8..9....8.','..9...9.9..9.9..']];
  const basses=[['1.....1-5..8.-5.','1..-..8.5.-.3.u.','1.....5-8..5.-1n','1..-..1.5.-8..n.'],['1.....8-5..3.-5u','1..-..5.8.-7..3.','1.....1-5.8..-7.','1..5.-8.1..3.5u.']];
  const beats=[['K.....K.S.....l.','K..K....S.....r.','K.....K.S..K..l.','K..K..g.S....rr.'],['K....gK.S..K..l.','K..K....Sg.K..r.','K.....K.S.gK.l.r','K..K.K..S..SlrSt']];
  const wires=[['............0.1.','8.......6.....5.','............1.2.','6.......5.....3.'],['..............0.','............2.1.','..............6.','................']];
  [0,1].forEach(p=>{
    rows=empty(64);
    back(TALK_CHORDS[p],{comp:comps[p],bass:basses[p],drums:beats[p],wire:wires[p],next:p?'Bm7':'F#m7'});
    const lines=TALK.slice(p*4,p*4+4).map((t,b)=>parse(t,b*BAR));
    lines.forEach((notes,b)=>say(notes,b%2?R:L,CAN[b%2?R:L],15));
    lines.forEach((notes,b)=>delay(notes,b%2?L:R,3,5));
    finish('Hello? Hello! '+(p+1),{lanes:{[HAT]:HATS}});
  });

  // ---- 3. Both talking at once -------------------------------------------------------------
  const B1=[chatter('Left chatter, 12 rows',L,'B4 D5 - E5 -2 F#5 E5 D52 -2'),chatter('Right chatter, 14 rows',R,'F#5 - A5 -2 F#5 E52 D5 - B42 -2')];
  const B2=[chatter('Left chatter, 10 rows',L,'A5 F#5 -2 E5 D5 - B42 -'),chatter('Right chatter, 18 rows',R,'D5 E5 - F#52 -2 A5 B5 A52 -2 F#5 E52 -')];
  const HATS2=hatLane('Hats, 20 rows','h.HhH.h.c.HhhH.ho.H.',12);
  const WIRES=lane('Wire, 6 rows',6,()=>{put(0,WIRE,parsePitch('B3'),RUN[0],11);put(3,WIRE,parsePitch('F#4'),RUN[1],10);});
  rows=empty(64);
  back('Bm7 Bm7 Gmaj7 A6',{comp:['9.....9...8.....','..8.....9.....8.','9.....9...8..8..','..9...8...9..9..'],bass:['1.8.1.-81.8.5.7.','1.8.1.-.5.8.3.u.','1.8.1.-81.8.3.5.','1.8.5.-.1.3.5.u.'],
    drums:['K..K..K.S..K..g.','K.gK..K.S..K.gSg','K..K..K.S.gK..K.','K..K.gK.S.SK.STt'],hat:['X...............'],next:'Bm7'});
  finish('Both at once 1',{lanes:{[L]:B1[0],[R]:B1[1],[WIRE]:WIRES}});
  const WIRES2=lane('Wire, 14 rows',14,()=>{put(0,WIRE,parsePitch('D4'),RUN[1],11);put(3,WIRE,parsePitch('A4'),RUN[0],10);put(8,WIRE,parsePitch('E4'),RUN[1],10);});
  rows=empty(64);
  back('Bm7 Em7 Gmaj7 A7sus',{comp:['9..9....9..8....','.9..9.....9..9..','9..9....9..8..9.','..9..9..a..a.a..'],bass:['1.8.1.5-8.1.7.8.','1.8.7.5.-.1.3.5.','1.8.1.5-8.1.3.5.','1.1.5.5.8.8.1.1.'],
    drums:['K..K..K.S..Kl.r.','K.gK..K.S..K.lSr','K..K.lK.S.rK..K.','KgSgKgSgSgSgSTTt'],next:'Bbmaj7'});
  finish('Both at once 2',{lanes:{[L]:B2[0],[R]:B2[1],[WIRE]:WIRES2,[HAT]:HATS2}});

  // ---- 4. A very long wire -----------------------------------------------------------------
  const FAR=['D54 F54 A56 -2','G56 E52 G56 -2','E54 G54 C68','A510 -2 F54','Bb56 A52 G54 D54','E56 F52 G56 -2','G54 Bb54 D66 C62','D68 C#68'];
  const ORBIT=[hatLane('Shakers, 12 rows','s..z..s.z.z.',7)];
  [['Bbmaj7 C6 Am7 Dm7','Gm7'],['Gm7 C7 Ebmaj7 A7sus_A7','A7']].forEach(([chords,next],p)=>{
    rows=empty(64);
    back(chords,{bow:true,bass:p?['1.........5.8...','1.......8.....5.','1.........3.5...','1.......1.......']:['1.........5.8...','1.........8...5.','1.......5.....3.','1.....8.......u.'],
      drums:p?['k.......l.......','k..k......r.....','k.......l....r..','k.......r.l.r.lr']:['k.........l.....','k.......r.......','k..k......l.....','k.......r....l.r'],
      wire:p?['0.1.2.3.5.3.2.1.','4.3.2.1.0.1.2.4.','0.2.3.5.6.5.3.2.','5.3.2.1.5.3.2.1.']:['0...2...3...5...','6...5...3...2...','0..2..3..5..3.2.','6..5..3..2..1.0.'],wireLevel:10,next});
    if(!p)put(0,HAT,255,hats.X,9);
    const notes=FAR.slice(p*4,p*4+4).flatMap((t,b)=>parse(t,b*BAR));
    say(notes,L,SLOW[L],14);delay(notes,R,6,8);
    // Long words are held at the far end as well, but let go before they rub against the next one.
    notes.forEach(n=>{
      if(n.pitch==null||n.length<=5||n.r+6>=64)return;
      put(n.r+6,R,n.pitch,SLOW[R],7);
      const end=Math.min(63,n.r+Math.max(8,n.length));if(!rows[end][R]||rows[end][R].macro===ECHO[R])put(end,R,n.pitch,FADE,7);
    });
    finish('A very long wire '+(p+1),{lanes:p?{[HAT]:ORBIT[0]}:{},groove:[36,30]});
  });

  // ---- 5. Bad connection -------------------------------------------------------------------
  rows=empty(32);
  put(0,L,parsePitch('C#6'),BREAK,12);put(5,R,parsePitch('A5'),BREAK,9);
  [PAD1,PAD2].forEach((v,k)=>put(0,v,near[k]*4,HANGUP,9));put(0,BASS,chord('A7').bass*4,HANGUP,13);
  put(1,HAT,200,CRACKLE,13);put(9,HAT,200,CRACKLE,9);put(4,WIRE,parsePitch('A2'),TWANG,11);
  [[17,'l'],[18,'l'],[21,'r'],[22,'r'],[24,'l'],[25,'r'],[26,'g'],[27,'S'],[28,'S'],[29,'T'],[30,'S'],[31,'t']].forEach(([r,c])=>put(r,DRUM,144,drum[c],r<24?13:14));
  say(parse('C#5 E5 A5',29),L,STEP[L],13);say(parse('C#5 E5 A5',29),R,STEP[R],13);
  finish('Bad connection',{groove:[...make(12,i=>30+i*2),52,58,64,70,...make(8,()=>34),...make(8,i=>SWING[i%2])]});

  // ---- 6. The same words -------------------------------------------------------------------
  // Both cans have the whole melody now. Equal wave, equal phase, opposite sides: one voice in the middle.
  const HATS3=hatLane('Hats, 28 rows','h.HhH.HhhHH.o.c.hHh.H.hHhHo.',12);
  const wires2=[['..0.2...3.5.....','6..5..3.....2.3.','..5.6...5.3.....','..6..5..3....2..'],['....0..2..3....5','6...5..3...2....','....5.3..2....3.','5..3..2..3......']];
  [0,1].forEach(p=>{
    rows=empty(64);
    back(TALK_CHORDS[p],{comp:p?['9..9..8...9..8..','..9..9..8...9...','9...9..9...8..9.','9..9..9.a..a.a..']:['9...9..8...9....','..9..8...9...9..','9..9...8..9..8..','..9...9..9...9..'],
      bass:p?['1.8-1..85.-3..5u','1.-81.5.8.-7..3n','1.8-1..85.-7..5.','1.5.8.-51.3.5.u.']:['1.8-1..85.-8..5.','1.-81.5.8.-5..3u','1.8-1..85.-3..5n','1.-81..8.5-1..u.'],
      drums:p?['K.g.S.gKK.g.S..g','K..KS.g..K..S.lr','K.g.S..KKg..S.g.','K..KS.K.SgSgSTTt']:['K.g.S..KK...S.g.','K..KS.g..K..S..g','K.g.S..KK.g.S.gK','K..KS.g..K.gS.lr'],wire:wires2[p],hat:p?[]:['X...............'],next:p?'Dmaj7':'F#m7'});
    if(!p)rows[0][HAT]=null;
    const notes=TALK.slice(p*4,p*4+4).flatMap((t,b)=>parse(p===1&&b===3?'E52 - C#5 E52 G52 A52 B5 C#6 E5 G52 -':t,b*BAR));
    [L,R].forEach(v=>say(notes,v,STEP[v],14));
    finish('The same words '+(p+1),{lanes:{[HAT]:HATS3}});
  });

  // ---- 7. Laughing about it ----------------------------------------------------------------
  const HIGH=['A52 F#5 D52 E5 F#52 A52 B5 A5 F#52 -2','C#62 A5 E52 F#5 A52 - C#6 B5 A52 E53','D62 B5 F#52 G5 B52 - D6 C#6 B52 A52 -','Bb54 D62 Bb5 G5 E52 F5 G5 Bb52 D62',
    'C#63 A5 C#62 E52 - F#5 A5 B5 C#62 A52','D#63 B5 A52 F#52 - D#5 F#5 A5 C62 B52','G53 F#5 E52 G52 C#62 B5 A5 G52 E52','D56 -2 F#5 A5 D64 -2'];
  [0,1].forEach(p=>{
    rows=empty(64);
    const chords=p?'F#m7 B7 Em7_A7 D6':'Dmaj7 F#m7 Gmaj7 Gm6';
    const at=back(chords,{comp:p?['9..9..9..8..9...','..9..9..9..9..9.','9..9..9.9..9..9.','9.....a...a.....']:['9..9..8..9..8...','..9..9...8..9.9.','9..9..9...8..9..','..9..9..9..9..9.'],
      bass:p?['1.8.1-8.5.1.3.5u','1.8.1-8.7.5.3.n.','1.8.5.7.1.3.5.u.','1.....5.8.5.1-..']:['1.8.1-8.5.8.3.5.','1.8.1-5.8.7.5.3u','1.8.1-8.5.1.3.n.','1.8.1-5.8.5.3.u.'],
      drums:p?['K.gKS.gKKgg.S.gK','K..KSgK.gK.KS.lr','K.gKS..KK.gKS.Sg','K.S.K.l.r.lrS...']:['K.gKS..KK.g.S.gK','K..KS.gK.K.gS.lr','K.gKS.gKKg..S..K','K..KS.K.gK.KSgSt'],
      wire:p?['..0...2...3...5.','..6...5...3...2.','..5...3...6...5.','..0.1.2.3.5.6.8.']:['..3...5...6...5.','..2...3...5...6.','..6...5...3...2.','..5...6...8...6.'],next:p?'D6':'F#m7'});
    if(!p){const x=patterns[HATS3];rows.forEach((row,r)=>{const c=x.rows[r%x.rows.length][HAT];if(c&&r>5)row[HAT]={...c};});put(0,HAT,255,hats.X,12);}
    const notes=HIGH.slice(p*4,p*4+4).flatMap((t,b)=>parse(t,b*BAR));
    // The last word is in unison again.
    const last=p?notes.findIndex(n=>n.r>=48):notes.length;
    say(notes.slice(0,last),L,CAN[L],15);say(below(notes.slice(0,last),at),R,CAN[R],13);
    if(p)[L,R].forEach(v=>say(notes.slice(last),v,STEP[v],14));
    finish('Laughing about it '+(p+1),{lanes:p?{[HAT]:HATS3}:{},groove:[37,25]});
  });

  // ---- 8. Same time tomorrow? --------------------------------------------------------------
  rows=empty(68);
  put(0,PAD1,parsePitch('B3'),BOW[0],8);put(0,PAD2,parsePitch('F#4'),BOW[1],8);
  put(16,PAD1,parsePitch('Bb3'),null,8);put(16,PAD2,parsePitch('E4'),null,8);
  put(32,PAD1,parsePitch('A3'),null,8);put(32,PAD2,parsePitch('F#4'),null,8);put(46,PAD1,parsePitch('A3'),HANGUP,8);put(46,PAD2,parsePitch('F#4'),HANGUP,8);
  [[0,'D2'],[8,'A1'],[16,'G1'],[24,'D2'],[32,'D2']].forEach(([r,n])=>put(r,BASS,parsePitch(n),LOW,12));put(46,BASS,parsePitch('D2'),HANGUP,12);
  put(0,DRUM,144,drum.k,14);put(16,DRUM,144,drum.k,12);put(32,DRUM,144,drum.k,11);
  [[4,'F#4'],[6,'A4'],[20,'D4'],[22,'Bb4']].forEach(([r,n],i)=>put(r,WIRE,parsePitch(n),RUN[i%2],7));
  say(parse('F#53 D53 -2',0),L,CAN[L],12);say(parse('F#53 D53 -2',8),R,CAN[R],12);
  say(parse('E53 Bb43 -2',16),L,CAN[L],11);say(parse('E53 Bb43 -2',24),R,CAN[R],11);
  // Bye. Bye! Bye bye. You hang up first.
  say(parse('A4 -2 A4 -2 D5 -',32),L,CAN[L],11);say(parse('A4 -2 A4 -2 F#5 -',34).slice(0,5).concat(parse('F#5 -',40)),R,CAN[R],11);
  put(43,L,parsePitch('D5'),STEP[L],11);put(43,R,parsePitch('D5'),STEP[R],11);put(46,L,parsePitch('D5'),HANGUP,11);put(46,R,parsePitch('D5'),HANGUP,11);
  put(44,WIRE,parsePitch('D3'),TWANG,11);
  put(54,DRUM,144,drum.l,11);put(55,DRUM,144,CLICK,12);put(59,DRUM,144,drum.r,10);put(60,DRUM,144,CLICK,11);
  finish("Same time tomorrow?",{groove:make(68,i=>i<32?(i%2?28:38)+Math.floor(i/4):i<44?36+(i-32):44)});

  return {schema:1,noiseTop:32000,timingHz:240,framesPerRow:SWING[0],groove:SWING,tempo:150,autoMacro:true,name:'Tin Can Telephone',artist:'Claude',
    subtitle:'By Claude · one can on the left, one on the right, a wire between them',voiceCount:VOICES,
    macros,patterns,playMode:'song',songLoop:true,songOrder,songSlots,macroKeys:make(10,i=>i)};
}
