// No Bar Twice — original composition and tracker programming by Claude.
// One rule: apart from rests, no voice ever plays the same bar twice. A four-note
// cell (A C D E) is shifted, flipped, stretched and re-harmonised instead.
//
// Each bar is 16 rows. Notes are note + octave + length (length 1 may be left out).
// '-' is a rest: the lead fills its own rests with an echo from three rows earlier,
// so one PWM voice sounds like a lead with a delay pedal.
// Bass: 1 3 4 5 7 8 are chord degrees, a c d e g h the same with a kick inside,
// u/n lead into the next root from below/above, - mutes. Stabs: one hex volume each.
// Drums: H hat, O open hat, S snare, g ghost snare, T tom, X crash.
import {blankMacro, parsePitch, wrap} from './engine.mjs';

export function noBarTwice(){
  const macros=[], G=[], patterns=[], BAR=16;
  const mac=(name,loopstart,frames,releaseMacro=null)=>{
    const m=blankMacro(name,frames.length);
    Object.assign(m,{loopstart,releaseMacro});
    frames.forEach(([pitch,duty,volume,absolute],i)=>{
      m.pitches[i]=wrap(pitch);m.duties[i]=Math.round(duty);m.volumes[i]=Math.round(volume);m.relative[i]=!absolute;
    });
    return macros.push(m)-1;
  };
  const make=(n,f)=>Array.from({length:n},(_,i)=>f(i));
  const once=(name,frames)=>mac(name,frames.length,[...frames,[0,0,0]]);
  const vibrato=[0,1,1,0,0,-1,-1,0], pwm=i=>104+56*Math.sin(i*13*Math.PI/60)+18*Math.sin(i*Math.PI/60);

  const OFF=mac('Silence',0,[[0,0,0]]);
  const TAIL=once('Short tail',make(10,i=>[0,80,150*Math.exp(-i/3)]));
  // The duty opens like a mouth on every note.
  const LEAD=mac('Talking lead',20,make(84,i=>[i<1?-3:i<20?0:vibrato[(i>>1)%8],i<9?18+i*11:112-26*Math.sin((i-9)*Math.PI/32),i<20?250-3*i:192]),TAIL);
  const ECHO=once('Lead echo',make(14,i=>[0,24+i*5,230*Math.exp(-i/6)]));
  const SECOND=mac('Second voice',16,make(80,i=>[0,60+14*Math.sin(i*Math.PI/32),i<16?210-4*i:148]),TAIL);
  const STRING_TAIL=once('String tail',make(28,i=>[0,pwm(i),190*Math.exp(-i/8)]));
  const STRINGS=mac('Ensemble strings',18,make(138,i=>[0,pwm(i),i<18?30+180*Math.sin(i/36*Math.PI):210]),STRING_TAIL);
  const LOW=mac('Low strings',34,make(154,i=>[0,pwm(i),i<34?170*Math.sin(i/68*Math.PI):170]),STRING_TAIL);
  const slap=i=>[0,Math.max(34,126-i*7),70+165*Math.exp(-i/13)];
  const kick=[[150,128,255,1],[88,128,255,1],[50,128,250,1],[26,128,225,1],[10,128,190,1]];
  const BASS=mac('Wah bass',43,make(44,slap)), KICK=mac('Kick > wah bass',48,[...kick,...make(44,slap)]);
  const snare=[[112,120,255,1],[255,47,240,1],[85,75,210,1],[240,23,165,1],[234,20,120,1],[106,118,80,1],[219,74,45,1]];
  const drums={
    H:once('Hat',[[159,33,150,1],[155,27,80,1],[157,8,35,1]]),
    O:once('Open hat',[[240,11,160,1],[167,38,135,1],[152,50,110,1],[153,46,85,1],[171,49,60,1],[170,9,35,1]]),
    S:once('Snare',snare), g:once('Ghost snare',snare.slice(1,5).map(([p,d,v,a])=>[p,d,v*.33,a])),
    T:once('Tom',[[124,128,250,1],[102,128,235,1],[84,128,205,1],[70,128,165,1],[60,128,115,1],[52,128,70,1]]),
    X:once('Crash',[211,145,160,204,118,204,168,160,133,155,229,231,186,220].map((p,i)=>[p,[43,75,88,35,11,13,41,82,55,84,11,10,13,26][i],235*Math.exp(-i/7),1]))
  };
  // Plainland-style arpeggio: duty opens 32 > 64 > 128, here as a short stab.
  const stabs={}, stab=shape=>stabs[shape]??=once('Stab '+shape.join('-'),make(20,i=>[4*shape[i%3],[32,64][i]??128,215*Math.exp(-i/8)]));

  const semitone=s=>({C:0,D:2,E:4,F:5,G:7,A:9,B:11})[s[0]]+(s[1]==='#'?1:s[1]==='b'?-1:0);
  // Quality: three upper chord tones, then the bass degrees 3, 5 and 7.
  const qualities={'':[[0,4,7],4,7,9],m:[[0,3,7],3,7,10],7:[[4,7,10],4,7,10],m7:[[3,7,10],3,7,10],maj7:[[4,7,11],4,7,11],
    9:[[4,10,14],4,7,10],m6:[[3,7,9],3,7,9],dim:[[0,3,6],3,6,9],m7b5:[[3,6,10],3,6,10],'7sus':[[5,7,10],5,7,10]};
  const chord=text=>{
    const [,root,quality,slash]=/^([A-G][b#]?)([^/]*)\/?(.*)$/.exec(text), n=semitone(root), [tones,third,fifth,seventh]=qualities[quality];
    const v=tones.map(t=>29+(n+t+7)%12).sort((a,b)=>a-b), bass=7+(semitone(slash||root)+5)%12, up=slash?n-semitone(slash)+12:0;
    return {tones:v.map(x=>x%12),low:v[0],shape:v.map(x=>x-v[0]),bass,degree:{1:0,3:slash?up%12:third,4:5,5:slash?(up+7)%12:fifth,7:slash?12:seventh,8:12}};
  };
  const put=(r,v,base,macro,volume)=>{
    if(!Number.isInteger(base)||base<0||base>255||!G[r])throw new Error('Bad event @'+r+' voice '+v);
    G[r][v]={base,macro,volume};
  };
  const parse=(bar,start)=>{
    let r=start;
    const notes=bar.split(' ').map(k=>{
      const m=/^(?:([A-G][#b]?\d)|-)(\d*)$/.exec(k), n={r,length:+m[2]||1,pitch:m[1]?parsePitch(m[1]):null};
      r+=n.length;return n;
    });
    if(r!==start+BAR)throw new Error('Bar length '+(r-start)+': '+bar);
    return notes;
  };
  const strings=(notes,v,macro,volume,bow)=>notes.forEach((n,i)=>put(n.r,v,n.pitch,!i&&bow?macro:null,volume));
  const plain=(notes,v,macro,volume)=>notes.forEach((n,i)=>{
    if(n.pitch!==null)put(n.r,v,n.pitch,macro,volume);
    else if(notes[i-1]?.pitch!=null)put(n.r,v,notes[i-1].pitch,TAIL,volume);
    else if(!i&&n.r)put(n.r,v,0,OFF,volume);
  });
  const progression=[];
  function section(name,{chords,lead,second,stab:hits,bass,drums:beat,level=14,strings:bowed=false}){
    const start=G.length, bars=chords.split(' ').map(c=>c.split('_').map(chord));
    G.push(...make(bars.length*BAR,()=>[null,null,null,null]));
    bars.forEach((halves,b)=>{
      const s=start+b*BAR, at=i=>halves[Math.floor(i*halves.length/BAR)];
      progression.push({s,halves,bass:bass[b]});
      [...beat[b]].forEach((c,i)=>{if(c!=='.')put(s+i,3,144,drums[c],bowed?13:15)});
      if(lead[b]){
        const notes=parse(lead[b],s);
        if(bowed)strings(notes,0,STRINGS,13,b%2===0);
        else{
          plain(notes,0,LEAD,level);
          if(second==='harmony')plain(notes.map(n=>{
            if(n.pitch===null)return n;
            let x=n.pitch/4-3;while(!at(n.r-s).tones.includes(x%12))x--;
            return {...n,pitch:x*4};
          }),1,SECOND,11);
          // Echo: replay whatever started three rows ago, only inside rests.
          notes.filter(n=>n.pitch===null).forEach(n=>{
            for(let r=n.r;r<n.r+n.length;r++){
              const source=notes.find(x=>x.pitch!==null&&x.r===r-3);
              if(source)put(r,0,source.pitch,ECHO,6);
            }
          });
        }
      }
      if(Array.isArray(second))strings(parse(second[b],s),1,LOW,12,b%2===1||!b);
      if(hits)[...hits[b]].forEach((c,i)=>{if(c!=='.')put(s+i,1,at(i).low*4,stab(at(i).shape),parseInt(c,16)+4)});
    });
    for(let r=start,n=1;r<G.length;r+=64)patterns.push([name+(bars.length>4?' '+n++:''),r]);
  }

  section('Bass walks in',{chords:'Am7 Am7 D9 D9',level:11,
    lead:[null,null,null,'-12 E5 G5 A5 -1'],
    stab:['................','................','..9...9....9....','..9..9....9..9..'],
    bass:['a..1-.8.a-7.8.5.','a..1-.8-a.3.4.5.','a-8.1..7a..8-.5u','a.81-.7.a.5.8.3u'],
    drums:['H.H.H.H.H.H.H.HH','H.HgS.H.H.HgS.HH','HgH.S.HgHgH.S.O.','H.HgS.gHH.SgSTTT']});
  section('The cell',{chords:'Am7 D9 Am7 Em7 Fmaj7 G Am7 E7',
    lead:['A4 C5 D52 - E5 -2 G5 E5 D52 - C5 A42','-2 F#5 E5 D52 - C5 -2 A4 C5 E52 D52','- A4 C5 D52 E5 -2 G52 A5 - G5 E5 D5 -',
      'B43 - D5 E5 G52 -2 F#5 E5 - D5 B42','E5 C5 B42 - A4 -2 C5 E5 A52 - G5 E52','D5 B4 A42 - G4 -2 B4 D5 G52 - A5 B52',
      'C63 - A5 G5 E52 -2 D5 E5 - G5 A52','G#5 B5 G#52 - E5 -2 D5 C5 B42 - G#4 B42'],
    stab:['..a...9....a..8.','...a..9...a....9','..a..8....a..9..','....a..9..a...8.','..9a......a..8..','...9..a....9..8.','..a....9...a.8..','a..9..a..9..a.8.'],
    bass:['a..1-.8.a-7.8.53','a..1-.5.a-8.7.5u','a.1.-.8.a..7-.8.','a..8-.7.a-5.3.4u','a.-.1.8.a..5-.8.','a..1-.8-a.5.3.4n','a.1-..8.a.8-7.5.','a..5-.8.a.7.5.3u'],
    drums:['X.HgS.HgH.HHS.H.','H.HgS.gHHgH.S.O.','HHH.S.HgH.HgS.HH','H.HgSgH.HgO.S.H.','HgH.S.HHH.HgSgH.','H.O.S.HgHgHHS.Hg','H.HHSgH.H.HgS.O.','HgH.S.HgS.HgSSTT']});
  section('Stretched',{chords:'Dm7 G9 Cmaj7 A7 Dm7 Fm6 C/E E7',
    lead:['D54 F52 A54 - C6 A52 G52','B56 A5 G5 F52 -2 D52 G52','E53 G53 B54 -2 A5 G5 E52','C#53 E53 G52 Bb54 A52 G52',
      'F52 E5 D5 A54 -2 F5 A5 D62 C62','C66 -2 Ab52 G5 F5 D54','E52 G5 C62 G5 E52 -2 D5 E5 G52 C52','B53 - G#53 - E52 D5 B4 G#42 E42'],
    stab:['a.....8...a.....','a...8.....a..8..','a..8....a.....8.','a.....a...8...8.','a....8....a...8.','a...a.....8..8..','a.......a..8....','a..8..a..8..a...'],
    bass:['a.8.1.8.a.8.5.8.','a.8.5.8.a.7.8.5u','a.8-1.8.a.5.3.5.','a.3.5.7.a.8.7.3u','a.8.1.5.a.8.7.8.','a-8.5.8.a.8.3.5n','a.5.8.3.a.8.5.1.','a.8.7.5.a.3.1.5u'],
    drums:['X.O.S.O.H.O.S.O.','H.O.S.O.HHO.S.Og','HgO.S.O.H.O.SgO.','H.O.S.OgHgO.S.OH','H.OgS.O.H.OHS.O.','HHO.SgO.H.O.S.OO','H.O.SgOgH.O.S.Hg','H.O.S.O.S.SgSTST']});
  section('Falling slowly',{chords:'Fmaj7 Em7 Ebmaj7 Dm7 Dbmaj7 Cm7 Bm7b5 E7sus_E7',strings:true,
    lead:['C58 E58','D512 B44','Bb46 D56 G54','F510 E52 C54','F56 Ab56 C64','Bb58 G54 Eb54','A56 F52 D58','E58 G#58'],
    second:['A416','G416','G48 F48','A48 F48','Ab412 F44','Eb412 G44','F48 D48','B48 D58'],
    bass:['a.............5.','a...........5...','a.......8.......','a.........5.8...','a.....5.........','a...........8.5.','a.......3.......','a.....8.a...5.u.'],
    drums:['X.......S.....H.','....H...S...H...','..H.....S.......','....H...S....gH.','H.......S...H.g.','......H.S.....O.','..H...H.S...H...','H...H...S.H.SgSS']});
  section('Every which way',{chords:'Am7 Bm7 C D9 Em7 F#m7b5 B7 E7',
    lead:['A4 C5 E5 G5 A5 G5 E5 C5 D5 E5 G5 A5 C6 A5 G5 E5','F#5 D5 B4 D5 F#5 A5 B5 A5 F#5 E5 D5 B4 D52 E52','G52 E5 G5 C62 B5 G5 E5 D5 C5 E5 G52 E52',
      'A5 F#5 D5 F#5 A5 C6 B5 A5 F#52 - E5 D5 C5 A42','B4 E5 G5 B5 D62 B5 G5 F#5 G5 A5 F#5 E52 G52','C6 A5 E5 C5 E5 F#5 A5 C6 B52 A52 F#5 E5 C52',
      'D#5 F#5 A5 B5 C6 B5 A5 F#5 D#5 F#5 D#5 C5 B44','G#4 B4 D5 F5 G#5 B5 D62 C6 B5 G#5 F5 E54'],
    stab:['..8..8..8..8..8.','.8...8..8...8..8','8..8...8..8..8..','..8.8...8..8...8','8...8..8...8..8.','..8..8.8...8.8..','8.8..8...8..8.8.','8..8..8..8.8.8.8'],
    bass:['a.1.8.1.a.1.7.8.','a.1.8.5.a.1.8.3u','a.1.5.8.a-1.8.5.','a.1.8.7.a.5.1.3u','a.118.1.a.1.5.8.','a.1.7.8.a.1.5-3u','a.8.1.5.a.118.5.','a.1.8.3.a.5.7.8u'],
    drums:['X.HgS.HgHgH.S.HH','HgHHS.HgH.HgSgH.','H.HgS.HHHgHgS.O.','HHH.SgHgH.HHS.Hg','HgH.S.gHHgO.S.H.','H.HHSgHgHHH.S.HH','HgHgS.H.HgHgSgHg','S.HgS.S.TTS.TTSS']});
  section('Two of them now',{chords:'Am7 D9 Fmaj7 G_G#dim Am7 F#m7b5 Fmaj7 E7',second:'harmony',level:15,
    lead:['A4 C5 D5 E5 G52 - A5 -2 C6 A5 G52 E52','F#53 - A5 C6 D62 -2 C6 A5 - F#5 E52','E52 - C5 E5 A52 - G5 A5 C62 - B5 A52','B52 G5 D52 G5 B5 D6 D62 B5 G#52 F5 G#5 B5',
      'C62 - A5 E52 - C5 - D5 E5 G5 A54','A53 F#5 E52 C52 - E5 F#5 A5 C62 A52','A5 C6 A52 - E5 - F5 G5 A5 C62 B52 G52','E53 G#53 B52 D63 B5 G#54'],
    bass:['a..1-.8.a.1-8.5.','a.1.-.8.a-7.8.3u','a..8-.5.a.8.7.5.','a.5.8.5.a.5.8.3u','a..1-18.a-7.8.5.','a.8-.1.7a..5-.3n','a..5-.8-a.8.5.3.','a.8.a.5.a.8.a.a.'],
    drums:['X.HgS.HgH.O.S.Hg','H.HHS.gHH.HgS.O.','HgH.S.H.HHHgS.HH','H.O.SgH.H.O.SgHg','HHHgS.HgHgH.SgO.','H.HgS.O.HgHHS.H.','HgO.S.HgH.HgSSHg','S..S..S.S..STTTT']});
  section('And off it goes',{chords:'Am7 D9 Am7 Am',level:13,
    lead:['A42 C52 D54 -2 E52 -4','-4 F#52 E52 D54 -4','A4 C5 D5 -5 G5 E5 D5 -5','A4 C5 D5 E5 A52 -10'],
    stab:['..9...9.........','...9..9.........','..8.........8...','....b...........'],
    bass:['a..1-.8.a-......','a..1-.7.a-......','a..-....a..-....','acdeh.-.........'],
    drums:['X.HgS.H.HgH.S...','H.HgS...H.HgS.O.','H..g....H..g..H.','SSSSX...........']});

  progression.forEach(({s,halves,bass},b)=>[...bass].forEach((c,i)=>{
    if(c==='.')return;
    const h=halves[Math.floor(i*halves.length/BAR)], next=progression[(b+1)%progression.length].halves[0].bass, k='acdegh'.indexOf(c);
    if(c==='-')return put(s+i,2,h.bass*4,OFF,14);
    if(c==='u'||c==='n')return put(s+i,2,(next+(c==='u'?-1:1))*4,BASS,12);
    put(s+i,2,(h.bass+h.degree[k<0?c:'134578'[k]])*4,k<0?BASS:KICK,k<0?13:14);
  }));
  return {schema:1,timingHz:60,framesPerRow:7,tempo:150,autoMacro:true,name:'No Bar Twice',artist:'Claude',
    subtitle:'By Claude · 48 bars, and no voice repeats one',
    macros,patterns:patterns.map(([name,r])=>({name,loop:true,loopstart:0,loopend:64,rows:G.slice(r,r+64)})),
    playMode:'song',songLoop:true,songOrder:patterns.map((_,i)=>i),macroKeys:make(10,i=>i)};
}
