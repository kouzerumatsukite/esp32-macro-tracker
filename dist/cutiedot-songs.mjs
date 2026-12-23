// Two original compositions for the four independent PWM voices.
// Music and tracker programming by CutieDot, December 2026.
import {HZ, blankMacro, blankPattern, parsePitch, wrap} from './engine.mjs';

const OFF=0, LEAD=1, SING=2, BELL=3, BASS=4, KICK=5, SNARE=6, HAT=7, RELEASE=8, PAD=9;
function instrument(name, loopstart, pitch, duty, volume) {
  const n=volume.length, m=blankMacro(name,n);
  m.loopstart=loopstart;
  for(let i=0;i<n;i++){
    m.pitches[i]=wrap(pitch[i%pitch.length]);
    m.duties[i]=Array.isArray(duty)?duty[i%duty.length]:duty;
    m.volumes[i]=volume[i];
  }
  return m;
}
function instruments(soft) {
  const macros=[
    blankMacro('Silence',1),
    instrument('Peach pulse',7,[0],64,[0,205,248,234,210,193,180,174,170,168]),
    instrument('Little fox sings',8,[0,0,0,0,0,0,0,0,0,0,1,0,-1,0],96,[0,90,170,212,225,220,211,203,195,190,188,188,190,195]),
    instrument('Star bell',17,[0],42,[210,192,169,147,129,112,98,83,72,60,48,37,28,20,13,8,3,0]),
    instrument('Soft paws bass',9,[0],128,[195,183,172,159,145,132,118,98,80,65,52,38,25,12,0,0]),
    instrument('Kick tap',9,[36,23,12,4,-4,-12,-16,-20,-24,-24],128,[185,173,150,117,88,62,39,22,8,0]),
    instrument('Paper snare',9,[28,100,40,76,12,92,32,60,0,0],80,[135,118,101,80,63,48,31,17,6,0]),
    instrument('Pencil tick',5,[28,48,24,64,40,0],40,[105,75,51,28,9,0]),
    instrument('Soft tail',9,[0],64,[180,144,110,80,58,39,24,12,4,0]),
    instrument('Moonlit harmony',8,[0,0,0,0,0,0,0,0,0,1,0,-1],64,[0,28,57,84,104,121,130,136,139,141,140,138])
  ];
  for(const id of [LEAD,SING,BELL,BASS,PAD])macros[id].releaseMacro=RELEASE;
  // The soft piece has a gentler balance without changing pitch or timing.
  if(soft) for(const id of [BELL,BASS,KICK,SNARE,HAT,PAD]){
    macros[id].volumes=macros[id].volumes.map(v=>Math.round(v*.72));
  }
  return macros;
}
function note(p,row,v,n,m,volume) {
  const base=typeof n==='number'?n:parsePitch(n);
  if(base==null||!p.rows[row])throw Error('Bad note '+n+' @'+row);
  const cell={base,macro:m};
  if(volume!==undefined)cell.volume=volume;
  p.rows[row][v]=cell;
}
function silence(p,row,v){
  let base=0;
  for(let i=row-1;i>=0;i--){if(p.rows[i][v]?.base!=null){base=p.rows[i][v].base;break;}}
  note(p,row,v,base,OFF);
}
// Explicit lengths in sixteenth-note rows. The final note of a bar may
// flow into the next one, but rests and phrase endings are genuine mutes.
function phrase(p,bar,v,events,instrumentId=LEAD){
  if(!events.length||events[0][0]>0)silence(p,bar*16,v);
  events.forEach(([offset,n,duration,m=instrumentId,volume],i)=>{
    note(p,bar*16+offset,v,n,m,volume);
    const end=offset+duration, next=events[i+1]?.[0]??16;
    if(end<next)silence(p,bar*16+end,v);
  });
}
const harmony={
  D:{root:'D2',fifth:'A2',oct:'D3',arp:['F#3','A3','D4','A3','F#3','A3','D4','E4']},
  A:{root:'A1',fifth:'E2',oct:'A2',arp:['E3','A3','C#4','A3','E3','A3','B3','C#4']},
  'A/C#':{root:'C#2',fifth:'E2',oct:'A2',arp:['E3','A3','C#4','A3','E3','A3','B3','C#4']},
  Bm:{root:'B1',fifth:'F#2',oct:'B2',arp:['F#3','B3','D4','B3','F#3','A3','D4','B3']},
  G:{root:'G1',fifth:'D2',oct:'G2',arp:['D3','G3','B3','G3','D3','F#3','B3','A3']},
  Em:{root:'E2',fifth:'B2',oct:'E3',arp:['E3','G3','B3','G3','E3','G3','B3','D4']},
  C:{root:'C2',fifth:'G2',oct:'C3',arp:['E3','G3','C4','G3','E3','G3','B3','G3']},
  Am:{root:'A1',fifth:'E2',oct:'A2',arp:['E3','A3','C4','A3','E3','G3','C4','B3']},
  F:{root:'F1',fifth:'C2',oct:'F2',arp:['F3','A3','C4','E4','C4','A3','G3','E3']},
  Em7:{root:'E2',fifth:'B2',oct:'E3',arp:['E3','G3','B3','D4','B3','G3','D4','B3']},
  G7:{root:'G1',fifth:'D2',oct:'G2',arp:['F3','G3','B3','D4','B3','G3','F3','D4']}
};
function accompaniment(p,bar,chord,style,variation=false){
  const c=harmony[chord], start=bar*16;
  if(style==='bouncy'){
    const b=[0,3,6,8,11,14], bass=[c.root,c.root,c.fifth,c.oct,c.fifth,c.root];
    b.forEach((at,i)=>note(p,start+at,2,bass[i],BASS));
    // Syncopated answers to the lead motif, every second bar more sparkle.
    [2,6,9,13].forEach((at,i)=>note(p,start+at,1,c.arp[(i*2+(variation?1:0))%8],BELL));
    [[0,KICK,'C2'],[2,HAT,'D4'],[4,SNARE,'E3'],[6,HAT,'D4'],
     [8,KICK,'C2'],[10,HAT,'D4'],[12,SNARE,'E3'],[14,HAT,'D4']].forEach(([at,m,n])=>note(p,start+at,3,n,m));
    if(variation)note(p,start+15,3,'F3',SNARE);
  }else{
    [0,4,8,12].forEach((at,i)=>note(p,start+at,2,[c.root,c.fifth,c.oct,c.fifth][i],BASS));
    c.arp.forEach((n,i)=>note(p,start+i*2,1,n,BELL));
    [[0,KICK,'C2'],[6,HAT,'C4'],[8,KICK,'C2'],[14,HAT,'E4']].forEach(([at,m,n])=>note(p,start+at,3,n,m));
    if(variation)note(p,start+12,3,'D3',SNARE);
  }
}
function section(name,chords,phrases,style,variation=false){
  const p=blankPattern(name,64);
  chords.forEach((chord,i)=>{
    accompaniment(p,i,chord,style,variation&&i===3);
    phrase(p,i,0,phrases[i],style==='bouncy'?LEAD:SING);
  });
  return p;
}
function song(name,subtitle,patterns,framesPerRow,soft){
  const macros=instruments(soft);
  return {schema:1,timingHz:HZ,framesPerRow,tempo:150,autoMacro:true,name,artist:'CutieDot',subtitle,
    macros,patterns,playMode:'song',songLoop:true,songOrder:patterns.map((_,i)=>i),
    macroKeys:Array.from({length:10},(_,i)=>i)};
}

export function tinyVictoryPaws(){
  // D major · bright, dotted motif · musical ABA'B' with a final tonic.
  const a=section('A · Tiny steps',['D','A/C#','Bm','G'],[
    [[0,'D5',2],[3,'E5',1],[4,'F#5',3],[8,'A5',2],[11,'F#5',1],[12,'E5',2],[14,'D5',2]],
    [[0,'C#5',2],[3,'E5',1],[4,'A4',3],[8,'E5',2],[11,'C#5',1],[12,'B4',2],[14,'A4',2]],
    [[0,'B4',2],[3,'C#5',1],[4,'D5',3],[8,'F#5',2],[11,'D5',1],[12,'C#5',2],[14,'B4',2]],
    [[0,'G4',2],[3,'A4',1],[4,'B4',3],[8,'D5',2],[11,'B4',1],[12,'A4',2],[14,'G4',2]]
  ],'bouncy');
  const b=section('B · Paws in the air',['D','G','Em','A'],[
    [[0,'F#5',2],[2,'A5',2],[4,'D5',4,SING],[9,'E5',1],[10,'F#5',2],[12,'A5',2],[14,'F#5',2]],
    [[0,'G5',3],[4,'F#5',2],[6,'E5',2],[8,'D5',3],[12,'B4',2],[14,'D5',2]],
    [[0,'E5',2],[2,'G5',2],[4,'B4',3],[8,'E5',2],[10,'G5',2],[12,'A5',2],[14,'G5',2]],
    [[0,'E5',3],[4,'C#5',2],[6,'E5',2],[8,'A5',3,SING],[12,'G5',2],[14,'E5',2]]
  ],'bouncy',true);
  const c=section('A′ · Tail wag',['D','A/C#','Bm','G'],[
    [[0,'D5',2],[3,'E5',1],[4,'F#5',3],[8,'A5',2],[10,'B5',1],[11,'A5',1],[12,'F#5',2],[14,'E5',2]],
    [[0,'C#5',2],[3,'E5',1],[4,'A4',3],[8,'C#5',2],[10,'D5',1],[11,'E5',1],[12,'G5',2],[14,'E5',2]],
    [[0,'F#5',2],[3,'E5',1],[4,'D5',3],[8,'B4',2],[11,'D5',1],[12,'F#5',2],[14,'A5',2]],
    [[0,'G5',2],[3,'F#5',1],[4,'E5',3],[8,'D5',2],[11,'B4',1],[12,'A4',2],[14,'G4',2]]
  ],'bouncy');
  const d=section('B′ · Victory paws!',['Bm','G','A','D'],[
    [[0,'B4',2],[2,'D5',2],[4,'F#5',3],[8,'A5',2],[10,'F#5',2],[12,'D5',4,SING]],
    [[0,'G5',2],[3,'F#5',1],[4,'D5',3],[8,'B4',2],[11,'D5',1],[12,'G5',2],[14,'B5',2]],
    [[0,'A5',2],[3,'G5',1],[4,'E5',3],[8,'C#5',2],[11,'E5',1],[12,'G5',2],[14,'A5',2]],
    [[0,'F#5',2],[2,'E5',2],[4,'D5',8,SING],[12,'A4',2],[14,'D5',2]]
  ],'bouncy',true);
  return song('Tiny Victory Paws','By CutieDot · a bouncy little fox theme',[a,b,c,d],7,false);
}

export function starlightScribbles(){
  // C major / A minor · swaying late-night melody and lower bell counterpoint.
  // Four distinct phrases, with a softer dynamic and a major-key resolution.
  const a=section('A · Pencil and stars',['Am','F','C','G7'],[
    [[0,'E4',4],[4,'A4',2],[6,'C5',4],[11,'B4',2],[13,'A4',3]],
    [[0,'A4',4],[5,'G4',3],[8,'F4',4],[13,'E4',3]],
    [[0,'G4',4],[4,'C5',2],[6,'E5',5],[12,'D5',4]],
    [[0,'B4',4],[5,'G4',2],[7,'D5',5],[13,'B4',3]]
  ],'soft');
  const b=section('B · A shared constellation',['F','C','Em7','Am'],[
    [[0,'C5',4],[4,'A4',3],[8,'F4',4],[12,'G4',4]],
    [[0,'E4',4],[4,'G4',2],[6,'C5',6],[13,'B4',3]],
    [[0,'G4',4],[4,'B4',2],[6,'D5',4],[11,'C5',2],[13,'B4',3]],
    [[0,'A4',8],[9,'E4',3],[12,'G4',2],[14,'A4',2]]
  ],'soft',true);
  const c=section('A′ · Little lights',['Am','F','C','G7'],[
    [[0,'E4',4],[4,'A4',2],[6,'C5',4],[11,'E5',2],[13,'C5',3]],
    [[0,'A4',4],[5,'C5',3],[8,'F5',4],[13,'E5',3]],
    [[0,'G5',4],[4,'E5',2],[6,'C5',5],[12,'D5',4]],
    [[0,'B4',4],[5,'D5',2],[7,'G5',5],[13,'D5',3]]
  ],'soft');
  const d=section('C · Home beneath the halo',['F','Em7','G7','C'],[
    [[0,'F5',4],[4,'E5',3],[8,'C5',4],[12,'A4',4]],
    [[0,'B4',4],[4,'G4',2],[6,'E4',6],[13,'G4',3]],
    [[0,'D5',4],[5,'B4',2],[8,'G4',4],[12,'F4',4]],
    [[0,'E4',3],[4,'G4',3],[8,'C5',8,SING]]
  ],'soft');
  // Final tonic: gentle harmonic color rather than a busy last bar.
  for(let row=48;row<64;row++)d.rows[row][1]=null;
  phrase(d,3,1,[[0,'E3',4,PAD],[4,'G3',4,PAD],[8,'C4',8,PAD]],PAD);
  note(d,60,2,'C2',BASS);
  return song('Starlight Scribbles','By CutieDot · a quiet tune for late-night ideas',[a,b,c,d],10,true);
}
