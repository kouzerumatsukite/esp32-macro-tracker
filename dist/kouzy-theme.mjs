// Peek! (Kouzy's Theme) — composition and tracker programming by Claude,
// for Kouzerumatsukite's golden fox: glasses, floofy tail, star halo, shy-smug.
//
// Swing: 24 rows per bar, six per beat, split 4+2. The hook is his name being
// called, two falling notes (C A). Tokens are note + octave + length; '-' rests,
// ' is staccato, ! lets the glasses slip down, ^ pushes them back up.
// Bass: 1 3 5 7 8 chord degrees, a c e g h with a kick, u leads into the next root.
// Comping: a hex digit is a chord stab, * is a star from his halo.
import {blankMacro, parsePitch, wrap} from './engine.mjs';

export function kouzyTheme(){
  const macros=[], G=[], patterns=[], BAR=24, make=(n,f)=>Array.from({length:n},(_,i)=>f(i));
  const mac=(name,loopstart,frames,releaseMacro=null)=>{
    const m=blankMacro(name,frames.length);
    Object.assign(m,{loopstart,releaseMacro});
    frames.forEach(([p,d,v,abs],i)=>{m.pitches[i]=wrap(Math.round(p));m.duties[i]=Math.round(d);m.volumes[i]=Math.round(v);m.relative[i]=!abs;});
    return macros.push(m)-1;
  };
  const once=(name,frames)=>mac(name,frames.length,[...frames,[0,0,0]]);
  const pwm=i=>104+56*Math.sin(i*13*Math.PI/60)+18*Math.sin(i*Math.PI/60), vib=[0,1,1,0,0,-1,-1,0];
  const OFF=mac('Silence',0,[[0,0,0]]), TAIL=once('Little tail',make(9,i=>[0,100,150*Math.exp(-i/3)]));
  // A tiny upward chirp on each note, like a surprised "mew".
  const VOICE=mac('Kouzy voice',22,make(86,i=>[i<3?-7+3*i:i<22?0:vib[(i>>1)%8],i<8?128-4*i:98+10*Math.sin(i*Math.PI/32),i<22?245-2.4*i:192]),TAIL);
  const SLIP=once('Glasses slip',make(58,i=>[i<8?0:-64*((i-8)/49)**1.6,98-i,230*Math.min(1,(60-i)/20)]));
  const PUSH=once('Glasses push up',make(58,i=>[i<30?-36:i<38?-36+4.5*(i-29):vib[(i>>1)%8],98,i<30?0:225-3*(i-30)]));
  const SMUG=mac('Smug voice',24,make(88,i=>[i<9?-9+i:i<24?0:vib[(i>>1)%8],52+12*Math.sin((i-24)*Math.PI/32),i<4?80+45*i:i<24?245-2*i:200]),TAIL);
  const HARMONY=mac('Second voice',16,make(80,i=>[0,58+12*Math.sin(i*Math.PI/32),i<16?205-4*i:142]),TAIL);
  const STRING_TAIL=once('Warm tail',make(28,i=>[0,pwm(i),185*Math.exp(-i/8)]));
  const STRINGS=mac('Warm cheeks',20,make(140,i=>[0,pwm(i),i<20?25+180*Math.sin(i/40*Math.PI):205]),STRING_TAIL);
  const LOW=mac('Warm scarf',34,make(154,i=>[0,pwm(i),i<34?165*Math.sin(i/68*Math.PI):165]),STRING_TAIL);
  const STAR=once('Halo star',make(52,i=>[i<2?48:i<4?28:0,34,205*Math.exp(-i/14)]));
  const pluck=i=>[0,Math.max(52,122-i*4),50+185*Math.exp(-i/12)];
  const BASS=mac('Paw bass',39,make(40,pluck));
  const KICK=mac('Soft kick > paw bass',44,[[132,128,235,1],[80,128,240,1],[46,128,230,1],[24,128,200,1],[8,128,160,1],...make(40,pluck)]);
  const snare=[[112,120,235,1],[255,47,215,1],[89,75,180,1],[240,23,140,1],[234,20,105,1],[110,118,70,1],[219,74,40,1]];
  const drums={
    H:once('Brush tick',[[159,33,130,1],[155,27,70,1],[157,8,30,1]]),
    O:once('Brush swish',[[240,11,140,1],[167,38,120,1],[152,50,100,1],[153,46,78,1],[171,49,58,1],[170,9,36,1]]),
    S:once('Snare',snare),g:once('Soft tap',snare.slice(1,5).map(([p,d,v,a])=>[p,d,v*.35,a])),
    p:once('Paw step',[[96,128,120,1],[72,128,90,1],[56,128,50,1]]),
    X:once('Tail floof',[211,145,160,204,118,204,168,160,133,155,229,231,186,220].map((p,i)=>[p,[43,75,88,35,11,13,41,82,55,84,11,10,13,26][i],215*Math.exp(-i/7),1]))
  };
  const stabs={}, stab=s=>stabs[s]??=once('Stab '+s.join('-'),make(20,i=>[4*s[i%3],[32,64][i]??128,215*Math.exp(-i/8)]));
  const semi=s=>({C:0,D:2,E:4,F:5,G:7,A:9,B:11})[s[0]]+(s[1]==='#'?1:s[1]==='b'?-1:0);
  const Q={'':[[0,4,7],4,7,9],7:[[4,7,10],4,7,10],m7:[[3,7,10],3,7,10],maj7:[[4,7,11],4,7,11],dim:[[0,3,6],3,6,9],6:[[0,4,9],4,7,9]};
  const chord=text=>{
    const [,root,q,slash]=/^([A-G][b#]?)([^/]*)\/?(.*)$/.exec(text), n=semi(root), v=Q[q][0].map(t=>29+(n+t+7)%12).sort((a,b)=>a-b);
    return {tones:v.map(x=>x%12),low:v[0],top:v[2],shape:v.map(x=>x-v[0]),bass:7+(semi(slash||root)+5)%12,deg:slash?[0,5,9,12,12]:[0,...Q[q].slice(1),12]};
  };
  const put=(r,v,base,macro,volume)=>{
    if(!Number.isInteger(base)||base<0||base>255||!G[r])throw new Error('Bad event @'+r+' voice '+v);
    G[r][v]={base,macro,volume};
  };
  const parse=(bar,start)=>{
    let r=start;
    const notes=bar.split(' ').map(k=>{const [,p,l,mark]=/^(?:([A-G][#b]?\d)|-)(\d+)(['!^]?)$/.exec(k),n={r,length:+l,pitch:p?parsePitch(p):null,mark};r+=n.length;return n;});
    if(r-start!==BAR)throw new Error('Bar length '+(r-start)+': '+bar);
    return notes;
  };
  const sing=(notes,v,macro,volume)=>notes.forEach((n,i)=>{
    if(n.pitch!==null){
      const m=n.mark==='!'?SLIP:n.mark==='^'?PUSH:macro;
      put(n.r,v,n.pitch,v===0?m:macro,volume);
      if(n.mark==="'")put(n.r+Math.max(1,n.length>>1),v,n.pitch,TAIL,volume);
    }else if(notes[i-1]?.pitch!=null&&!notes[i-1].mark)put(n.r,v,notes[i-1].pitch,TAIL,volume);
    else if(!i)put(n.r,v,0,OFF,volume);
  });
  const progression=[];
  function section(name,{chords,lead,voice=VOICE,level=13,second,comp,bass,beat,beatLevel=13}){
    const start=G.length;patterns.push([name,start]);
    G.push(...make(4*BAR,()=>[null,null,null,null]));
    chords.split(' ').forEach((text,b)=>{
      const s=start+b*BAR, halves=text.split('_').map(chord), at=i=>halves[Math.floor(i*halves.length/BAR)];
      progression.push({s,at,bass:bass[b]});
      [...beat[b%beat.length]].forEach((c,i)=>{if(c!=='.')put(s+i,3,144,drums[c],Math.min(15,beatLevel+2));});
      const notes=parse(lead[b],s);
      if(voice===STRINGS)notes.forEach((n,i)=>put(n.r,0,n.pitch,!i&&b%2===0?STRINGS:null,level));
      else sing(notes,0,voice,level);
      if(second==='harmony')sing(notes.map(n=>{
        if(n.pitch===null)return n;
        let x=n.pitch/4-3;while(!at(n.r-s).tones.includes(x%12))x--;
        return {...n,pitch:x*4};
      }),1,HARMONY,11);
      else if(second)parse(second[b],s).forEach((n,i)=>put(n.r,1,n.pitch,!i&&(b%2===1||!b)?LOW:null,12));
      if(comp)[...comp[b]].forEach((c,i)=>{
        if(c==='*')put(s+i,1,(at(i).top+12)*4,STAR,12);
        else if(c!=='.')put(s+i,1,at(i).low*4,stab(at(i).shape),Math.min(15,parseInt(c,16)+4));
      });
    });
  }
  const swing=['X.....S...H.H.....S...H.','H...H.S...H.H...g.S...O.','H.....S...H.H.g...S...H.','H...H.S...H.H...S.S.S.S.'];
  section('Peek...',{chords:'F F#dim Gm7 C7',level:11,beatLevel:11,
    lead:["C54 A42' -18","-12 C54 A42' -6","-6 C52 D52 C52 A46' -6","G44 Bb42 D54 C52 -12"],
    comp:['............9.....7.....','......9.................','..................9...7.','................*...*...'],
    bass:['1...........5...........','1...........7...........','1...........5.....3.....','1...........5.....3...u.'],
    beat:['......p...........p.....','p.....p...........p.....','p...........p.....p.....','p.....p.....p...p.p.p.p.']});
  section('Tiptoe',{chords:'F D7 Gm7 C7',
    lead:['C54 A42 -6 C54 D52 C52 A42 -2','D54 F#52 -6 A54 F#52 D56','G54 Bb52 -4 A52 G54 D52 F56','E54 G52 -6 C64 Bb52 G52 E52 -2'],
    comp:['......b...*.......b.....','......b...*.......b...9.','......b...........b.....','......b...*.......b...9.'],
    bass:['a...........e...........','a...........e.........u.','a...........e.....3.....','a...........e.....3...u.'],
    beat:['H.....S...H.H.....S...H.','H.....S...H.H...g.S...H.']});
  section('Glasses slip',{chords:'Bb Bdim F/C D7',
    lead:['D64 Bb52 F56 -2 F52 G52 Bb56','D64 B52 G#56 F512!','A54 C62 A56 -2 A52 C62 A56','F#54 A52 D56 A512^'],
    comp:['......b...9.......b.....','......b.................','......b...9.......b.....','......b...........*.*.*.'],
    bass:['a.....8.....e.....3.....','a.....8.....e...........','a.....5.....a.....5...u.','a.....8.....e.....7...u.'],
    beat:['H.....S...H.H.....S...H.','H.....S.................','H.....S...H.H...g.S...H.','H.....S...........H.S.S.']});
  section('Shy-smug',{chords:'Gm7 C7 Am7 D7',voice:SMUG,level:15,
    lead:['-6 G44 A42 Bb46 D56','-6 C54 Bb42 G46 E46','-6 A44 C52 E56 G56','-6 F#54 A52 C64 A52 F#56'],
    comp:['a.....................9.','a.....................9.','a.....................9.','a...............9...9...'],
    bass:['a...8.....1.....e...3...','a...8.....1.....e.....u.','a...8.....1.....e...3...','a...8.....1...e...7...u.'],
    beat:['......S.....H.....S.....','H...g.S.....H...g.S.....','......S...g.H.....S...H.','H...g.S.....H.g...S.O...']});
  section('Squished cheeks',{chords:'Bbmaj7 Am7 Gm7 C7',voice:STRINGS,level:13,beatLevel:10,
    lead:['D512 F512','E512 C512','Bb46 D56 F512','E512 G512'],second:['A424','G424','F412 G412','Bb424'],
    bass:['1.................5.....','1.................5.....','1.................5.....','1...........5.....3...u.'],
    beat:['............p...........','......p.....p...........','............p.....p.....','......p.....p...p.H.S.S.']});
  section('Tail floof!',{chords:'F D7 Gm7 C7_F',second:'harmony',level:15,beatLevel:14,
    lead:['C54 A42 -2 C52 F52 A54 G52 F52 D52 C52','F#54 A52 -4 C62 A54 F#52 D56','G54 Bb52 D64 C62 Bb54 A52 G56','E54 G52 C64 E52 F58 -4'],
    bass:['a.....8...5.a.....8...5.','a.....8...7.a.....5...u.','a.....8...5.a.....3...u.','a.....e.....a.....8...u.'],
    beat:swing});
  section('Kouzy!',{chords:'Bb_Bdim F/C_D7 Gm7_C7 F6',level:14,beatLevel:13,
    lead:['D64 Bb52 F56 D64 B52 G#56','C64 A52 F56 C64 A52 F#56','Bb54 G52 D56 E54 G52 C66',"F58 -4 C64 A52' -6"],
    comp:['......b...*.......b...*.','......b...*.......b...*.','......b...9.......b...9.','b...*.*.*...............'],
    bass:['a.....8.....c.....8.....','a.....5...5.a.....7...u.','a.....5.....a.....3...u.','a.....e...1.-...........'],
    beat:[swing[1],swing[2],swing[3],'X...........p.....p.....']});

  progression.forEach(({s,at,bass},b)=>[...bass].forEach((c,i)=>{
    if(c==='.')return;
    const h=at(i), next=progression[(b+1)%progression.length].at(0).bass, k='acegh'.indexOf(c);
    if(c==='-')return put(s+i,2,h.bass*4,OFF,12);
    if(c==='u')return put(s+i,2,(next-1)*4,BASS,11);
    put(s+i,2,(h.bass+h.deg[k<0?'13578'.indexOf(c):k])*4,k<0?BASS:KICK,13);
  }));
  return {schema:1,timingHz:60,framesPerRow:5,tempo:150,autoMacro:true,name:"Peek! (Kouzy's Theme)",artist:'Claude',
    subtitle:'By Claude · for a shy-smug golden fox whose glasses keep slipping',macros,
    patterns:patterns.map(([name,r])=>({name,loop:true,loopstart:0,loopend:4*BAR,rows:G.slice(r,r+4*BAR)})),
    playMode:'song',songLoop:true,songOrder:patterns.map((_,i)=>i),macroKeys:make(10,i=>i)};
}
