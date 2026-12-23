// Pocket Sunrise — original composition and tracker programming by Sol.
// Four independent PWM voices, in E major / C-sharp minor, 6/8.
import {HZ, blankMacro, blankPattern, parsePitch, wrap} from './engine.mjs';

const OFF=0, LEAD=1, SING=2, GLASS=3, BASS=4, KICK=5, SNARE=6, TICK=7, TAIL=8, CHIME=9;
function instrument(name, loopstart, pitch, duty, volume) {
  const m=blankMacro(name,volume.length);
  m.loopstart=loopstart;
  volume.forEach((v,i)=>{
    m.pitches[i]=wrap(pitch[i%pitch.length]);
    m.duties[i]=Array.isArray(duty)?duty[i%duty.length]:duty;
    m.volumes[i]=v;
  });
  return m;
}
function instruments(){
  const bank=[
    blankMacro('Silence',1),
    instrument('Sunbeam pulse',8,[0,0,0,0,0,0,0,0,0,1,1,0,-1,-1,0,0],
      [45,58,72,78,82,86,90,86,82,79,76,75,76,79,82,84],
      [0,170,224,228,212,192,179,170,168,166,164,163,164,166,168,170]),
    instrument('Morning song',10,[3,1,0,0,0,0,0,0,0,0,0,0,1,1,0,0,-1,-1,0,0],
      [104,104,102,100,97,95,94,92,90,90,90,90,90,90,90,90,90,90,90,90],
      [0,73,145,190,213,225,220,213,205,200,197,196,195,194,194,195,196,197,198,198]),
    instrument('Dewdrop',15,[48,0], [44,48,52,56,52,48,48,48,48,48,48,48,48,48,48,48],
      [115,160,143,125,108,90,74,61,49,38,29,21,14,8,3,0]),
    instrument('Warm foundation',15,[0],128,[0,190,204,191,178,165,155,146,137,128,118,106,92,78,63,52]),
    instrument('Heartbeat',10,[36,22,12,4,-4,-10,-15,-19,-22,-24,-24],128,[200,192,172,145,119,89,60,37,19,7,0]),
    instrument('Paper percussion',9,[68,24,84,32,100,52,76,24,48,0],83,[122,107,90,76,59,43,29,17,6,0]),
    instrument('Little tick',5,[80,44,112,60,24,0],45,[90,59,34,17,5,0]),
    instrument('Evening tail',10,[0],70,[170,133,102,75,54,37,22,12,5,2,0]),
    instrument('Sunrise chime',17,[48,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0],56,
      [130,170,159,146,132,119,105,91,78,65,53,42,31,22,14,8,3,0])
  ];
  // Keep the dewdrop octave transient to a single tick.
  bank[GLASS].pitches.fill(0,1);
  for(const id of [LEAD,SING,GLASS,BASS,CHIME])bank[id].releaseMacro=TAIL;
  return bank;
}
// Two dotted-quarter beats per bar, twelve sixteenth-note rows.
const BAR=12;
const chords={
  E:    ['E2','B2','E3',['G#3','B3','E4','B3','G#3','F#3']],
  'E/G#':['G#2','B2','E3',['E3','G#3','B3','E4','B3','G#3']],
  'B/D#':['D#2','B2','F#3',['F#3','B3','D#4','F#4','D#4','B3']],
  B:    ['B1','F#2','B2',['F#3','B3','D#4','F#4','D#4','B3']],
  Bsus: ['B1','F#2','B2',['F#3','B3','E4','F#4','E4','B3']],
  Csm:  ['C#2','G#2','C#3',['E3','G#3','C#4','G#3','E3','B3']],
  Gsm:  ['G#1','D#2','G#2',['B3','D#4','G#4','D#4','B3','F#3']],
  A:    ['A1','E2','A2',['E3','A3','C#4','E4','C#4','A3']],
  Fsm:  ['F#2','C#3','F#3',['A3','C#4','F#4','C#4','A3','E3']],
  Fsh:  ['F#2','C#3','F#3',['A#3','C#4','E4','F#4','E4','C#4']],
};
function put(p,row,voice,n,macro,volume){
  const base=typeof n==='number'?n:parsePitch(n);
  if(!Number.isInteger(base)||base<0||base>255||!p.rows[row])throw new Error('Bad Pocket Sunrise event '+n+' @ '+row);
  p.rows[row][voice]={base,macro,...(volume===undefined?{}:{volume})};
}
function phrase(p,bar,voice,tokens,defaultMacro,level){
  const start=bar*BAR;
  const notes=tokens.split(' ').filter(Boolean).map(token=>{
    const [at,pitch,duration,kind]=token.split(':');
    return {at:Number(at),pitch,duration:Number(duration),macro:kind==='s'?SING:kind==='c'?CHIME:defaultMacro};
  });
  if(!notes.length||notes[0].at>0)put(p,start,voice,0,OFF,level);
  notes.forEach(({at,pitch,duration,macro},i)=>{
    put(p,start+at,voice,pitch,macro,level);
    const end=at+duration,next=notes[i+1]?.at??BAR;
    if(end<next)put(p,start+end,voice,0,OFF);
  });
}
function section(name, bars, style){
  const p=blankPattern(name,bars.length*BAR);
  bars.forEach(([chord,line],i)=>{
    const start=i*BAR,[root,fifth,oct,arp]=chords[chord];
    phrase(p,i,0,line,LEAD,style==='bridge'?13:15);
    if(style==='bridge'){
      // Let the open, bell-like counterline answer the slower melody.
      put(p,start,1,arp[0],GLASS,11);
      put(p,start+4,1,arp[2],CHIME,10);
      put(p,start+8,1,arp[4],GLASS,11);
      [[0,root],[7,fifth]].forEach(([t,n])=>put(p,start+t,2,n,BASS,10));
      [[0,KICK,'C2'],[6,TICK,'C4'],[10,TICK,'F#3']].forEach(([t,m,n])=>put(p,start+t,3,n,m,11));
    }else{
      const order=style==='reprise'?[0,2,3,1,4,5]:[0,1,2,3,4,5];
      order.forEach((n,j)=>put(p,start+j*2,1,arp[n],j===2&&i%2===1?CHIME:GLASS,j%3===0?12:10));
      [[0,root],[4,fifth],[6,oct],[10,fifth]].forEach(([t,n],j)=>put(p,start+t,2,n,BASS,j===0?13:11));
      [[0,KICK,'C2'],[2,TICK,'E3'],[4,TICK,'B3'],[6,SNARE,'D3'],[8,TICK,'E3'],[10,TICK,'B3']]
        .forEach(([t,m,n])=>put(p,start+t,3,n,m,11));
      if(i===3||i===7)put(p,start+11,3,'F#3',SNARE,9);
    }
  });
  return p;
}

export function pocketSunrise(){
  const a=section('A · First rays',[
    ['E','0:E4:2 2:G#4:2 4:B4:2 6:C#5:3:s 9:B4:2'],
    ['B/D#','0:F#4:2 2:A4:2 4:B4:2 6:D#5:3 9:B4:2'],
    ['Csm','0:G#4:3 3:E4:1 4:G#4:2 6:E5:4:s 10:C#5:2'],
    ['A','0:B4:2 2:A4:2 4:G#4:2 6:E4:3:s 10:F#4:2'],
    ['Fsm','0:A4:2 2:C#5:2 4:E5:2 6:F#5:4:s 10:E5:2'],
    ['E/G#','0:B4:3 4:G#4:2 6:E5:3 9:B4:2'],
    ['Bsus','0:A4:2 2:B4:2 4:E5:2 6:F#5:3 9:E5:2'],
    ['B','0:D#5:4:s 4:C#5:2 6:B4:4 10:F#4:2']
  ],'theme');
  const b=section('B · Across the little hills',[
    ['A','0:E5:4:s 4:C#5:2 6:A4:2 8:B4:2 10:C#5:2'],
    ['E/G#','0:B4:2 2:G#4:2 4:E4:2 6:G#4:4:s 10:B4:2'],
    ['Fsm','0:C#5:3 3:A4:1 4:C#5:2 6:F#5:4:s 10:E5:2'],
    ['B','0:D#5:2 2:F#5:2 4:B5:2 6:A5:2 8:F#5:2 10:D#5:2'],
    ['E','0:G#5:4:s 4:F#5:2 6:E5:2 8:B4:2 10:G#4:2'],
    ['Csm','0:E5:3 3:D#5:1 4:C#5:2 6:G#4:4:s 10:G#4:2'],
    ['A','0:A4:2 2:C#5:2 4:E5:2 6:F#5:3:s 9:E5:2'],
    ['B','0:D#5:3 3:C#5:1 4:B4:2 6:F#4:4 10:G#4:2']
  ],'theme');
  const c=section('C · Quiet before dawn',[
    ['Csm','0:C#4:6:s 6:E4:4:s 10:G#4:2'],
    ['Gsm','0:B4:6:s 6:G#4:4 10:F#4:2'],
    ['A','0:E4:4:s 4:C#4:2 6:E4:6:s'],
    ['E/G#','0:G#4:6:s 6:B4:4 10:C#5:2'],
    ['Fsm','0:A4:4:s 4:F#4:2 6:C#5:6:s'],
    ['Csm','0:G#4:4:s 4:E4:2 6:C#5:4:s 10:E5:2'],
    ['Fsh','0:F#5:6:s 6:E5:2 8:C#5:2 10:A#4:2'],
    ['B','0:B4:4:s 4:D#5:2 6:F#5:4:s 10:D#5:2']
  ],'bridge');
  const d=section('D · Pocket sunrise',[
    ['E','0:E5:2 2:G#5:2 4:B5:2 6:G#5:3:s 9:F#5:2'],
    ['B/D#','0:F#5:2 2:D#5:2 4:B4:2 6:F#5:3 9:D#5:2'],
    ['Csm','0:E5:3 3:C#5:1 4:E5:2 6:G#5:4:s 10:E5:2'],
    ['A','0:C#5:2 2:B4:2 4:A4:2 6:E5:4:s 10:C#5:2'],
    ['Fsm','0:A4:2 2:C#5:2 4:E5:2 6:F#5:4:s 10:E5:2'],
    ['E/G#','0:B4:2 2:G#4:2 4:B4:2 6:E5:4:s 10:G#5:2'],
    ['B','0:F#5:2 2:D#5:2 4:B4:2 6:C#5:2 8:D#5:2 10:F#5:2'],
    ['E','0:E5:6:s 6:G#4:2 8:B4:2 10:E5:2']
  ],'reprise');
  const patterns=[a,b,c,d], macros=instruments();
  return {schema:1,timingHz:HZ,framesPerRow:6,tempo:150,autoMacro:true,
    name:'Pocket Sunrise',artist:'Sol',subtitle:'By Sol · for Kouzy, one little sunrise at a time',
    macros,patterns,playMode:'song',songLoop:true,songOrder:[0,1,2,3],
    macroKeys:Array.from({length:10},(_,i)=>i)};
}
