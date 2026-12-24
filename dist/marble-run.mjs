// Marble Run — original composition and tracker programming by Claude.
// One row per frame: the sequence runs at 60 rows a second, so nothing sits on a grid.
//  - Tempo is a curve. Beats go through a tempo map and land on the nearest frame.
//  - Each channel is a stack of parts. A drum borrows the channel for a few frames,
//    then the note underneath resumes from the point in its envelope it had reached.
//  - Glides are pitch-only rows, one quarter-semitone step at a time.
// The hook is a bounce: sixteenth lengths 6-4-3-2-1, which add up to exactly one bar.
//
// Lines: note + octave + length in sixteenths, '-' rests, '|' ends a bar.
// Bass: 1 3 5 7 8 degrees (a c e g h with a kick), u leads into the next bar.
// Drums: H hat, O open hat, S snare, g ghost, T tom, X crash. Other letters are silent.
import {blankMacro, parsePitch, wrap} from './engine.mjs';

export function marbleRun(){
  const HZ=60, LEAD=0, SIDE=1, BASS=2, BACK=3;
  const make=(n,f)=>Array.from({length:n},(_,i)=>f(i)), macros=[], bank={};
  const vib=k=>[0,1,1,0,0,-1,-1,0][(k>>1)%8], pwm=k=>104+56*Math.sin(k*13*Math.PI/60)+18*Math.sin(k*Math.PI/60);

  // Instruments are functions of time: frame -> [pitch offset, duty, volume, absolute?].
  // `hold` marks where a sustained sound may loop; without it the sound ends by itself.
  const instruments={
    'Glass marble':{frames:64,f:k=>[k<1?76:k<3?48:0,k<3?30:96,245*Math.exp(-k/13)]},
    'Rolling lead':{frames:84,hold:20,f:k=>[k<1?48:k<20?0:vib(k),k<10?30+k*8:104-14*Math.sin((k-20)*Math.PI/32),k<20?250-3.4*k:182]},
    'Echo':{frames:26,f:k=>[0,58,200*Math.exp(-k/9)]},
    'Counter':{frames:80,hold:16,f:k=>[0,62+12*Math.sin(k*Math.PI/32),k<16?205-4.5*k:133]},
    'Loop strings':{frames:140,hold:20,f:k=>[0,pwm(k),k<20?40+170*Math.sin(k/40*Math.PI):210]},
    'Soft strings':{frames:150,hold:30,f:k=>[0,pwm(k),k<30?155*Math.sin(k/60*Math.PI):155]},
    'Strum':{frames:110,f:k=>[k<1?48:0,Math.max(46,118-k*2),220*Math.exp(-k/34)]},
    'Bass':{frames:54,hold:53,f:k=>[0,Math.max(54,124-k*3),76+160*Math.exp(-k/15)]},
    'Kick':{frames:5,f:k=>[[150,88,50,26,10][k],128,[255,255,250,225,190][k],1]},
    'Snare':{frames:7,f:k=>[[112,255,89,240,234,110,219][k],[120,47,75,23,20,118,74][k],[255,240,210,165,120,80,45][k],1]},
    'Ghost':{frames:4,f:k=>[[255,89,240,234][k],[47,75,23,20][k],[85,72,55,35][k],1]},
    'Hat':{frames:3,f:k=>[[159,155,157][k],[33,27,8][k],[165,90,40][k],1]},
    'Open hat':{frames:6,f:k=>[[240,167,152,153,171,170][k],[11,38,50,46,49,9][k],[175,145,120,92,64,36][k],1]},
    'Tom':{frames:6,f:k=>[[124,102,84,70,60,52][k],128,[250,235,205,165,115,70][k],1]},
    'Crash':{frames:14,f:k=>[[211,145,160,204,118,204,168,160,133,155,229,231,186,220][k],[43,75,88,35,11,13,41,82,55,84,11,10,13,26][k],235*Math.exp(-k/7),1]},
    'Tick':{frames:3,f:k=>[[232,216,216][k],[20,14,8][k],[150,65,25][k],1]},
    'Plop':{frames:26,f:k=>[150-Math.min(150,k*k*.9),128,250*Math.exp(-k/12),1]}
  };
  const arpeggio=shape=>{
    const name='Arp '+shape.join('-');
    instruments[name]??={frames:36,hold:33,f:k=>[4*shape[k%3],[32,64][k]??128,96+110*Math.exp(-k/11)]};
    return name;
  };
  // A macro that starts `skip` frames into the instrument, for resuming a covered note.
  const macro=(name,skip)=>{
    const {frames,hold,f}=instruments[name];
    if(skip>=frames){if(hold==null)return null;skip=hold;}
    if(hold!=null&&skip>hold)skip=hold;
    const key=name+(skip?' +'+skip:'');
    if(bank[key]!=null)return bank[key];
    const m=blankMacro(key,frames-skip+(hold==null?1:0));
    m.loopstart=hold==null?frames-skip:hold-skip;m.releaseMacro=null;
    make(frames-skip,i=>{
      const [p,d,v,absolute]=f(i+skip);
      m.pitches[i]=wrap(Math.round(p));m.duties[i]=Math.round(d);m.volumes[i]=Math.round(Math.max(0,Math.min(255,v)));m.relative[i]=!absolute;
    });
    if(hold==null)m.volumes[frames-skip]=0;
    return bank[key]=macros.push(m)-1;
  };

  const events=[], marks=[];
  let now=0;
  // priority: larger wins the channel. pitch may be a function of elapsed frames.
  const add=(channel,priority,start,length,name,pitch,volume)=>{
    const {frames,hold}=instruments[name];
    start=Math.round(start);
    events.push({channel,priority,start,end:Math.round(start+(hold==null?Math.min(length,frames):length)),name,pitch,volume,id:events.length});
  };
  const hit=(channel,start,name,volume=13)=>add(channel,9,start,99,name,0,volume);

  // Tempo map: points of [beat, bpm], linear in between. Returns beat -> frame.
  const tempo=points=>{
    const last=points.at(-1)[0], N=96, table=[now];
    const bpm=b=>{const i=Math.max(1,points.findIndex(p=>p[0]>=b)),[b0,t0]=points[i-1],[b1,t1]=points[i];return t0+(t1-t0)*(b-b0)/(b1-b0);};
    for(let i=0;i<last*N;i++)table.push(table[i]+HZ*60/N/bpm((i+.5)/N));
    return beat=>{const x=Math.min(beat*N,last*N),i=Math.floor(x);return table[i]+((table[i+1]??table[i])-table[i])*(x-i);};
  };
  const semi=s=>({C:0,D:2,E:4,F:5,G:7,A:9,B:11})[s[0]]+(s[1]==='#'?1:s[1]==='b'?-1:0);
  const Q={'':[[0,4,7],4,7,9],m:[[0,3,7],3,7,10],7:[[4,7,10],4,7,10],m7:[[3,7,10],3,7,10],maj7:[[4,7,11],4,7,11],m6:[[3,7,9],3,7,9],sus:[[5,7,10],5,7,10]};
  const chord=text=>{
    const [,r,q,slash]=/^([A-G][b#]?)([^/]*)\/?(.*)$/.exec(text), n=semi(r), v=Q[q][0].map(t=>29+(n+t+7)%12).sort((a,b)=>a-b);
    const bass=5+(semi(slash||r)+7)%12, to=x=>slash?(n+x-semi(slash)+12)%12||12:x;
    return {tones:v.map(x=>x%12),voicing:v,shape:v.map(x=>x-v[0]),bass,degree:{1:0,3:to(Q[q][1]),5:to(Q[q][2]),7:slash?12:Q[q][3],8:12}};
  };
  const notes=(text,bar=16)=>text.split('|').flatMap((part,b)=>{
    let at=b*bar;
    const list=part.trim().split(' ').map(k=>{const m=/^(?:([A-G][#b]?\d)|-)(\d+)$/.exec(k),n={at,length:+m[2],pitch:m[1]?parsePitch(m[1]):null};at+=n.length;return n;});
    if(at!==(b+1)*bar)throw new Error('Bar '+(b+1)+' has '+(at-b*bar)+' sixteenths: '+part);
    return list;
  });

  // A stretch of ordinary bars played through a tempo map.
  function play(name,{map,chords,lead,leadName='Rolling lead',level=14,echo=0,counter,bass,drums,arps,swing=()=>.5,hats=13}){
    const time=tempo(map), bars=chords.split(' ').map(c=>c.split('_').map(chord)), total=bars.length*16;
    const at=x=>{const pair=Math.floor(x/2),f=x/2-pair,s=swing(x/total);return time((pair+(f<.5?f*2*s:s+(f-.5)*2*(1-s)))/2);};
    const harmony=x=>{const b=Math.min(bars.length-1,Math.floor(x/16));return bars[b][Math.floor(x%16*bars[b].length/16)];};
    marks.push([name,Math.round(now)]);
    const tune=lead?notes(lead):[];
    tune.forEach(n=>{
      if(n.pitch===null)return;
      const s=at(n.at), e=at(n.at+n.length);
      add(LEAD,3,s,Math.max(2,(e-s)*(n.length>2?.86:.94)),leadName,n.pitch,level);
      if(echo){add(LEAD,1,at(n.at+echo),(e-s)*.9,'Echo',n.pitch,7);}
      if(counter==='harmony'){
        let x=n.pitch/4-3;while(!harmony(n.at).tones.includes(x%12))x--;
        add(SIDE,3,s,Math.max(2,(e-s)*.86),'Counter',x*4,11);
      }
    });
    if(counter&&counter!=='harmony')notes(counter).forEach(n=>{if(n.pitch!==null)add(SIDE,3,at(n.at),(at(n.at+n.length)-at(n.at))*.9,'Counter',n.pitch,11);});
    bars.forEach((_,b)=>{
      [...(bass?.[b%bass.length]??'')].forEach((c,i)=>{
        const x=b*16+i, h=harmony(x), k='acegh'.indexOf(c), d=k<0?c:'13578'[k];
        if(!'13578u'.includes(d))return;
        let end=i+1;while(end<16&&bass[b%bass.length][end]==='.')end++;
        const pitch=d==='u'?(bars[b+1]?.[0].bass??h.bass)-1:h.bass+h.degree[d];
        add(BASS,2,at(x),at(b*16+end)-at(x)-1,'Bass',pitch*4,13);
        if(k>=0)hit(BASS,at(x),'Kick',14);
      });
      [...(drums?.[b%drums.length]??'')].forEach((c,i)=>{const d={H:'Hat',O:'Open hat',S:'Snare',g:'Ghost',T:'Tom',X:'Crash',t:'Tick'}[c];if(d)hit(BACK,at(b*16+i),d,d==='Hat'||d==='Tick'?hats:14);});
      [...(arps?.[b%arps.length]??'')].forEach((c,i)=>{
        if(c==='.')return;
        const p=arps[b%arps.length];let end=i+1;while(end<16&&p[end]==='.')end++;
        const x=b*16+i, h=harmony(x);
        add(BACK,2,at(x),at(b*16+end)-at(x)-1,arpeggio(h.shape),h.voicing[0]*4,parseInt(c,16));
      });
    });
    now=at(total);
    return {at,harmony};
  }
  // Four strings plucked one after another, two or three frames apart.
  const strum=(t,pitches,gap,length,volume=12)=>pitches.forEach((p,i)=>add([BASS,BACK,SIDE,LEAD][i],2,t+i*gap,length-i*gap,'Strum',parsePitch(p),volume));

  // 1. A hand lets go. Each bounce is 84% as long as the one before, until it only buzzes.
  marks.push(['Let go',0]);
  {
    const scale=['A4','E5','C#5','B5','A5','E5','F#5','C#6','B5','A5','E5','B5','C#6','A5'].map(parsePitch);
    let t=6, gap=62;
    for(let i=0;gap>2.2;i++){
      const p=scale[Math.min(i,scale.length-1)], loud=Math.max(6,14-Math.floor(i*.45));
      add(LEAD,3,t,Math.min(60,gap*1.6),'Glass marble',p,loud);
      add(SIDE,1,t+Math.min(11,gap*.5),50,'Glass marble',p-48,Math.max(3,loud-6));
      hit(BACK,t,'Tick',Math.max(5,loud-2));
      if(i<7)add(BASS,1,t,gap-2,'Bass',parsePitch(['A2','A2','F#2','D2','D2','E2','E2'][i]),8);
      t+=gap;gap*=.84;
    }
    now=t+16;
  }
  // 2. It starts rolling: 88 to 132 bpm across eight bars.
  const hook="A56 C#54 E53 F#52 A51|A56 F#54 E53 C#52 E51|F#56 D54 F#53 A52 B51|G#56 E54 D53 B42 D51|C#56 E54 A53 B52 C#61|D66 A54 F#53 E52 D51|D56 F#52 G#54 B54|A512 -4";
  play('Rolling',{map:[[0,88],[8,98],[32,132]],chords:'A F#m7 D E7 A/C# Dmaj7 Bm7_E7 A',lead:hook,echo:3,
    counter:"-8 E48|C#48 E48|A48 F#48|B48 G#48|E48 A48|A412 F#44|F#48 D54 B44|C#54 B42 A42 E44 C#44",
    bass:['1.......5.......','1.......5......u','a.......e.....3.','a.....1.e......u','a.....1.a...5.8.','a..1..8.a...5..u','a...5...a.3...5u','a.8...5.a.8.5.3.'],
    drums:['t.....t...t..t.t','t.....t...t..t.t','H.....H...H..H.H','H...H.H.S.H..H.H','H...S.H...H.S..H','H.H.S.H.H.HgS..H','H.H.S.HgH.H.S.O.','H.HgS.H.S.S.STTT'],
    arps:['................','................','................','a.....8...8..8..','a.....8...8..8..','b.....9...9..9..','b.....9.b....9..','b.....9...9.9...']});
  // 3. Stairs, two taps per step. The swing leans over from straight to heavy as it goes.
  play('Stairs',{map:[[0,132],[32,138]],chords:'A E/G# F#m C#m/E D A/C# Bm7 E7',swing:x=>.5+.17*x,echo:0,
    lead:"A53 A51 G#53 G#51 F#53 F#51 E53 E51|G#53 G#51 F#53 F#51 E53 E51 B43 B41|F#53 F#51 E53 E51 C#53 C#51 A43 A41|E53 E51 G#53 G#51 C#64 B54|A52 F#52 D52 F#52 A53 B51 A54|E52 C#52 A42 C#52 E53 F#51 E54|D52 F#52 B52 D62 C#62 B52 A52 F#52|G#54 B54 D64 -4",
    counter:"C#58 A48|B48 G#48|A48 F#48|G#48 E54 G#54|F#58 D58|C#58 A48|B48 D54 F#54|E54 G#54 B54 -4",
    bass:['a...1...a...1..u','a...1...a...1..u','a...5...a...8..u','a...3...a...5..u','a..1..5.a..1..8u','a..1..5.a..1..8u','a.1.8.5.a.1.8.5u','a.1.a.1.a.a.a...'],
    drums:['X...S..HH...S..H','H..HS..HH..HS..H','H..HS.gHH..HS..H','H..HS.gHH.gHS.O.','X..HS..HH.gHS..H','H.gHS..HH..HS.gH','H.gHS.gHH.gHS.gH','S..HS..HS.SST.T.'],
    arps:['..a...a...a...a.','..a...a...a..9..','..a...a...a...a.','..a...a...a..9..','..b...b...b...b.','..b...b...b..a..','..b...b...b...b.','a...a...a.......']});
  // 4. Up the loop: slower and slower, hanging at the top, then all the way down.
  marks.push(['Up the loop',Math.round(now)]);
  {
    const time=tempo([[0,138],[4,118],[12,62],[13,50],[16,46],[17,96],[24,214]]);
    const climb=[['D5',0],['E5',2],['F#5',4],['A5',6],['B5',8],['C#6',10],['D6',12]].map(([p,b])=>[parsePitch(p),time(b)]);
    const start=climb[0][1], end=time(16), turn=climb.at(-1)[1];
    // One long note: it leans into every step, and the vibrato slows down at the top.
    let wobble=0;
    const curve=make(Math.ceil(end-start)+2,k=>{
      const t=start+k;let i=climb.findLastIndex(c=>c[1]<=t);
      const [p,since]=climb[i], from=climb[Math.max(0,i-1)][0], g=Math.min(1,(t-since)/13);
      wobble+=t<turn?.52:Math.max(.12,.52-(t-turn)*.0021);
      const depth=t-since>16?(t<turn?1:1.7):0;
      return Math.round(from+(p-from)*(1-(1-g)**2)+depth*Math.sin(wobble));
    });
    add(LEAD,3,start,end-start,'Loop strings',k=>curve[Math.min(k,curve.length-1)],14);
    [['A4',0],['B4',2],['C#5',4],['E5',6],['F#5',8],['G#5',10],['A5',12]].forEach(([p,b],i,l)=>add(SIDE,2,time(b),time(l[i+1]?.[1]??16)-time(b),'Soft strings',parsePitch(p),12));
    ['D','E','F#m','A','Bm','C#m','Dmaj7'].forEach((c,i)=>{
      const b=i*2, h=chord(c), t=time(b), len=time(i===6?16:b+2)-t;
      add(BASS,2,t,len-1,'Bass',h.bass*4,12);hit(BASS,t,'Kick',12);
      // The arpeggio is written out note by note, so it slows down with the climb.
      const steps=i===6?16:8;
      for(let n=0;n<steps;n++)add(BACK,2,time(b+n/4),40,'Echo',([...h.voicing,h.voicing[0]+12][[0,1,2,3,2,1,2,3][n%8]]+(i>3?12:0))*4,i===6?13-Math.floor(n/2):13);
    });
    // Over the edge.
    const fall="D61 C#61 B51 A51 C#61 B51 A51 G#51 B51 A51 G#51 F#51 A51 G#51 F#51 E51|G#51 F#51 E51 D51 F#51 E51 D51 C#51 E51 D51 C#51 B41 D51 C#51 B41 G#41";
    notes(fall).forEach((n,i)=>{
      const t=time(16+n.at/4), len=time(16+(n.at+1)/4)-t;
      add(LEAD,3,t,len*.92,'Rolling lead',n.pitch,Math.min(15,10+i/5|0));
      add(SIDE,2,time(16+(n.at+.5)/4),len*.9,'Counter',n.pitch-48,9);
      if(i%4===0){add(BASS,2,t,len*3,'Bass',parsePitch('E2')+(i%8?48:0),13);}
      if(i>7||i%2===0)hit(BACK,t,i%4===2?'Ghost':'Hat',Math.min(14,8+i/5|0));
    });
    for(let i=0;i<14;i++)hit(BACK,time(22.25+i/8),i>9?'Tom':'Snare',Math.min(15,8+i/2|0));
    now=time(24);
  }
  // 5. The straight, flat out.
  play('Flat out',{map:[[0,172],[24,180],[48,188]],chords:'A F#m7 D E7 C#m7 F#7 Bm7 E7 A A7 D Dm6',counter:'harmony',level:15,hats:14,
    lead:"A56 E54 A53 B52 C#61|C#66 A54 F#53 E52 F#51|A54 F#52 D52 F#51 A51 B51 D61 B52 A52|G#53 B53 E52 D64 B52 G#52|G#51 E51 C#51 E51 G#51 B51 C#62 B52 G#52 E54|A#53 C#63 F#52 E54 C#52 A#42|D52 F#51 B51 D62 C#61 B51 A52 F#52 D54|E51 F#51 G#51 A51 B52 D62 B52 G#52 E54|C#66 E54 C#53 B52 A51|G54 A52 B52 C#64 A52 G52|F#53 A53 D62 C#62 B52 A54|F54 A52 B52 D64 B52 F52",
    bass:['a.8.1.8.a.8.5.8.','a.8.5.8.a.7.8.5u','a.8.1.8.a.5.3.8.','a.8.7.8.a.5.3.1u','a.8.5.8.a.8.7.8.','a.3.5.8.a.7.5.3u','a.8.1.5.a.8.7.5.','a.8.5.8.a.a.a.au','a.8.1.8.a.8.5.8.','a.8.7.8.a.5.7.3u','a.8.3.8.a.8.5.8.','a.8.a.5.a.a.a.a.'],
    drums:['X.H.S.H.H.H.S.O.','H.HgS.H.HgH.S.H.','H.H.S.HgH.H.S.Hg','H.HgS.H.H.S.S.S.','X.H.S.HgHgH.S.O.','H.HgS.HgH.H.S.HH','HgH.S.H.HgHgS.H.','S.H.S.H.S.S.SSSS','X.HgS.O.H.HgS.O.','H.HgS.HgHgH.S.O.','HgHgS.HgH.HgS.Hg','S..S..S.S.S.TTTT'],
    arps:['..c...c...c...c.','..c..c..c..c..c.','..c...c...c.c...','c..c..c...c...c.']});
  // 6. The funnel. Every lap is quicker and a little higher, until each note is one frame.
  marks.push(['The funnel',Math.round(now)]);
  {
    let t=now, gap=13;
    const lap=[0,3,6,9,6,3], base=35;
    for(let i=0;t<now+430;i++){
      const height=Math.min(15,i/6), pitch=n=>Math.round((base+lap[((n%6)+6)%6]+height)*4), loud=Math.min(15,11+i/14|0);
      add(LEAD,3,t,Math.max(1,gap),'Echo',pitch(i),loud);
      add(SIDE,3,t+gap/2,Math.max(1,gap),'Echo',pitch(i-2)-12,loud-1);
      if(i%6===0&&gap>2){add(BASS,2,t,gap*5,'Bass',parsePitch('E2')+Math.round(height)*4,13);hit(BASS,t,'Kick',13);}
      if(gap>3?i%3===0:i%6===0)hit(BACK,t,i%2?'Hat':'Ghost',Math.min(14,9+i/14|0));
      if(i%6===3&&gap>2.5)add(BACK,2,t,gap*2,arpeggio([0,3,6]),(29+Math.round(height))*4,10);
      t+=gap;gap=Math.max(1,gap*.965);
    }
    now=t+3;
    add(BASS,5,now,26,'Plop',0,15);
    add(LEAD,3,now+34,40,'Glass marble',parsePitch('E5'),7);
    add(SIDE,3,now+43,40,'Glass marble',parsePitch('A5'),5);
    now+=78;
  }
  // 7. At rest: no beat at all, just strummed chords that breathe and slow down.
  marks.push(['At rest',Math.round(now)]);
  {
    const time=tempo([[0,66],[3,76],[4,58],[7,74],[8,54],[11,66],[14,44],[16,38],[18,38]]);
    [[0,'D2','F#3','A3'],[2,'D2','A3','D4'],[4,'D2','A3','B3'],[6,'D2','F3','D4'],[8,'E2','A3','C#4'],[10,'E2','C#4','E4'],[12,'E2','B3','D4'],[14,'E2','G#3','D4'],[16,'A1','E3','C#4']]
      .forEach(([b,...strings],i,l)=>strum(time(b),strings,b>=14?7:4,time(l[i+1]?.[0]??18)-time(b),12));
    notes("F#56 D54 F#53 A52 B51|F56 D54 F53 A52 B51|E56 C#54 E53 F#52 A51|B46 D54 G#46|A46 -10").forEach(n=>{
      if(n.pitch===null)return;
      const t=time(n.at/4)+(n.at%16?0:n.at>=48?18:11), e=time((n.at+n.length)/4);
      add(LEAD,3,t,(e-t)*.93,'Rolling lead',n.pitch,n.at>=64?10:12);
    });
    now=time(18);
    // One last little bounce, then somebody picks the marble up again.
    let t=now+10, gap=21;
    for(let i=0;i<9;i++){add(LEAD,4,t,40,'Glass marble',parsePitch('A5'),Math.max(3,10-i));hit(BACK,t,'Tick',Math.max(3,8-i));t+=gap;gap*=.76;}
    t+=44;
    const from=parsePitch('E3'), to=parsePitch('A4');
    add(SIDE,3,t,52,'Soft strings',k=>Math.round(from+(to-from)*(1-Math.cos(Math.min(1,k/50)*Math.PI))/2),9);
    add(BASS,2,t,56,'Soft strings',parsePitch('E2'),8);
    now=t+72;
  }

  // Flatten the parts into four channels, one row per frame.
  const total=Math.round(now), rows=make(total,()=>[null,null,null,null]);
  instruments.Fade={frames:9,f:k=>[0,100,135*Math.exp(-k/3)]};
  const pitchAt=(e,k)=>typeof e.pitch==='function'?e.pitch(k):e.pitch;
  for(const e of [...events])if(instruments[e.name].hold!=null&&e.end-e.start>3)
    events.push({channel:e.channel,priority:.5,start:e.end,end:e.end+9,name:'Fade',pitch:pitchAt(e,e.end-e.start-1),volume:e.volume,id:events.length});
  const off=blankMacro('Silence',1);off.volumes[0]=0;off.duties[0]=0;off.releaseMacro=null;
  const OFF=macros.push(off)-1;
  const cuts=marks.flatMap(([name,start],i)=>{
    const length=(marks[i+1]?.[1]??total)-start, parts=Math.ceil(length/256);
    return make(parts,n=>({name:name+(parts>1?' '+(n+1):''),from:start+Math.round(n*length/parts),to:start+Math.round((n+1)*length/parts)}));
  });
  // Notes held over a pattern edge resume there, so any pattern can be started on its own.
  const edges=new Set(cuts.map(cut=>cut.from));
  for(let channel=0;channel<4;channel++){
    const owner=Array(total).fill(null);
    events.filter(e=>e.channel===channel).sort((a,b)=>a.priority-b.priority||a.start-b.start||a.id-b.id)
      .forEach(e=>{for(let t=Math.max(0,e.start);t<Math.min(total,Math.max(e.end,e.start+1));t++)owner[t]=e;});
    let last=null, pitch=null;
    for(let t=0;t<total;t++){
      const e=owner[t];
      if(!e){if(last)rows[t][channel]={base:0,macro:OFF,volume:0};last=null;continue;}
      const k=t-e.start, p=instruments[e.name].f(0)[3]?144:pitchAt(e,k);
      if(!Number.isInteger(p)||p<0||p>255)throw new Error(e.name+' pitch '+p+' at '+t);
      if(e!==last||edges.has(t)){
        // Resuming under a drum: envelopes are cut in coarse steps to keep the bank small.
        const m=macro(e.name,k?k<14?Math.max(3,Math.round(k/3)*3):Math.round(k/10)*10:0);
        rows[t][channel]=m==null?{base:0,macro:OFF,volume:0}:{base:p,macro:m,volume:e.volume};
      }else if(p!==pitch)rows[t][channel]={base:p,macro:null};
      last=e;pitch=p;
    }
  }
  const patterns=cuts.map(({name,from,to})=>({name,loop:true,loopstart:0,loopend:to-from,rows:rows.slice(from,to)}));
  return {schema:1,timingHz:HZ,framesPerRow:1,tempo:150,autoMacro:true,name:'Marble Run',artist:'Claude',
    subtitle:'By Claude · one row per frame, and a tempo that rolls downhill',
    macros,patterns,playMode:'song',songLoop:true,songOrder:patterns.map((_,i)=>i),macroKeys:make(10,i=>i)};
}
