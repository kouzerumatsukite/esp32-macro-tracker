// Overture for a Small Fox — original composition and tracker programming by Claude.
// A title theme for an RPG that does not exist yet. The first song for sixteen voices:
// one PWM voice per player, 1920 Hz engine clock.
//    1 flute      5 violins II   9 horn 1     13 harp, low hand
//    2 clarinet   6 violas      10 horn 2     14 harp, high hand and celesta
//    3 violins I  7 cellos      11 trumpet 1  15 timpani
//    4 violins I  8 basses      12 trumpet 2  16 cymbals, snare, triangle
//  - The conductor is a tempo map: beats pass through it and land on the nearest row
//    (about 21 ms), so the orchestra can slow down, breathe and rush.
//  - Hairpins: held notes are re-levelled with volume-only rows as the music swells.
//  - Inner strings and horns are led from chord to chord by the smallest move.
//  - The hall: everybody has a chair (pan), the violins sit on both sides, and the harp runs from
//    ear to ear. Players who rest play the echoes, quietly, from the side across the room.
//    Cymbals get another place on every step, so they are everywhere. Vibrato bends in fine pitch.
//  - Notes above D#6 use macros that sound one octave higher than they are written.
// The falling third A-F# is Kouzy being called, as in "Peek!". It is in every scene.
// Lines: note + octave + length in sixteenths (or in the bar's own unit), '-' rests.
import {blankMacro, parsePitch, wrap} from './engine.mjs';

export function smallFoxOverture(){
  const CLOCK=1920, TICKS=40, LINK=6, VOICES=16, TAU=Math.PI*2, linkTime=LINK*TICKS/CLOCK*1000;
  const FLUTE=0, CLARINET=1, VIOLIN=2, VIOLIN_B=3, SECOND=4, VIOLA=5, CELLO=6, BASS=7, HORN=8, HORN_B=9, TRUMPET=10, TRUMPET_B=11, HARP=12, HARP_B=13, TIMPANI=14, CYMBAL=15;
  const make=(n,f)=>Array.from({length:n},(_,i)=>f(i)), macros=[], bank={}, events=[], echoes=[], marks=[];
  let state=1225;
  const grain=()=>{state=(state+0x6D2B79F5)|0;let t=Math.imul(state^state>>>15,1|state);t=t+Math.imul(t^t>>>7,61|t)^t;return ((t^t>>>14)>>>0)/4294967296;};
  // Where things are in the hall has dice of its own, so the notes do not depend on it.
  let dust=7;const place=()=>{dust=(dust*1103515245+12345)&0x7fffffff;return dust/0x40000000-1;};
  const pick=list=>list[Math.floor(grain()*list.length)];

  // ---- The players ----
  // f(step) -> [pitch, duty, volume, absolute?]; hold is the loop start of a sustained sound.
  const specs={}, player=(name,spec)=>{specs[name]=spec;return name;};
  const side=x=>x?' '+(x<0?'L':'R')+Math.abs(x):'';
  // seat: -1 left ... 1 right. tune: in quarter semitones, for desks that are not quite one player.
  // ear: Kouzy's trick. Two players share one note, one in each ear, with the wave a quarter turn apart
  // and slowly swinging around that. The sound is then not at a place any more, but around you.
  const build=(name,up,seat=0,tune=0,ear=0)=>{
    if(ear){seat=ear*.9;tune=0;}
    const at=Math.round(Math.max(-.95,Math.min(.95,seat))*20)*5, follows=/release|hall/.test(name), key=name+(up?' 8va':'')+(follows?'':ear?ear<0?' left ear':' right ear':side(at)+(tune?' '+(tune>0?'+':'−'):''));   // endings stay where the note was
    if(bank[key]!=null)return bank[key];
    const {length,rate=1/16,hold,f}=specs[name], m=blankMacro(key,length+(hold==null&&length<256?1:0));
    Object.assign(m,{loopstart:hold??m.loopend-1,releaseMacro:null,rate});
    const fine=make(256,()=>0), pan=make(256,()=>0), from=hold??0;
    make(length,i=>{
      const [p,d,v,absolute,move=0]=f(i), x=Math.max(-1,Math.min(1,at/100+(ear?0:move)));
      if(!follows)pan[i]=Math.round(x*127);
      m.pitches[i]=absolute?Math.round(p):wrap(Math.round(p)+(up?48:0));m.relative[i]=!absolute;
      fine[i]=absolute?0:Math.round((p+tune-Math.round(p))*256+(i<from?0:ear*7*Math.sin(TAU*(i-from)/(m.loopend-from))));
      m.duties[i]=Math.max(0,Math.min(255,Math.round(d)));m.volumes[i]=Math.max(0,Math.min(255,Math.round(v*(follows?1:(ear?.72:1)*.86/Math.sqrt((1+(1-Math.abs(x))**2)/2)))));   // as loud on every chair
    });
    if(hold==null){m.volumes[m.loopend-1]=0;pan[m.loopend-1]=pan[Math.max(0,m.loopend-2)];}
    const all=value=>make(256,()=>value), bytes=list=>list.map(x=>wrap(Math.max(-128,Math.min(127,x))));
    if(ear&&!follows)Object.assign(m,{phase:make(256,i=>!i&&ear>0?64:0),phaseRelative:make(256,i=>i>0)});
    if(name==='Echo release')m.volumeRelative=all(true);
    if(follows)Object.assign(m,{pan:bytes(pan),panRelative:all(true),fine:bytes(fine),fineRelative:all(true)});
    else{
      if(pan.some(Boolean))Object.assign(m,{pan:bytes(pan.map((x,i)=>i<m.loopend?x:0)),panRelative:all(false)});
      if(fine.some(Boolean))Object.assign(m,{fine:bytes(fine),fineRelative:all(false)});
    }
    return bank[key]=macros.push(m)-1;
  };
  const tri=x=>Math.asin(Math.sin(TAU*x))/(Math.PI/2);
  const vibrato=(i,from,speed,depth)=>i<from?0:depth*Math.sin(TAU*speed*(i-from)/256);
  // String sections: duty sways at two speeds, a different pair for every desk.
  const bowed=(attack,level,a,b,vib)=>({length:256,hold:Math.max(attack,32),f:i=>[vibrato(i,44,12,vib),108+46*tri((i-32)*a/224)+22*tri((i-32)*b/224),level*(i<attack?.25+.75*Math.sin(i/attack*Math.PI/2):1)]});
  player('Violins I',bowed(9,232,11,2,1.2));player('Violins I, desk 2',bowed(12,205,13,3,1));player('Violins II',bowed(12,190,10,3,1));
  player('Violas',bowed(14,185,9,2,.8));player('Cellos',bowed(13,215,8,3,1));player('Basses',bowed(11,235,6,1,0));
  const tremolo=(level,a)=>({length:240,hold:0,f:i=>[0,110+52*tri(i*a/240),level*(.5+.5*Math.abs(Math.sin(TAU*i/20))),false,.24*Math.sin(TAU*i/240)]});
  player('Tremolo high',tremolo(190,7));player('Tremolo low',tremolo(195,5));
  const short=(level,k,low)=>({length:46,f:i=>[0,Math.max(low,128-i*3),level*Math.min(1,(i+2)/4)*Math.exp(-i/k)]});
  player('Spiccato high',short(240,13,58));player('Spiccato low',short(250,17,70));
  player('Pizzicato',{length:60,f:i=>[i<1?24:0,Math.max(40,120-i*4),250*Math.exp(-i/(i<6?7:17))]});
  player('Flute',{length:256,hold:64,f:i=>[i<2?40-i*20:vibrato(i,40,12,1.2),128-14*Math.exp(-i/6),(205+22*Math.sin(TAU*12*i/256)*(i>40?1:0))*Math.min(1,(i+2)/8)]});
  player('Clarinet',{length:200,hold:199,f:i=>[i<3?-3+i:0,128,215*Math.min(1,(i+1)/9)-Math.min(30,i*.2)]});
  player('Horn',{length:256,hold:64,f:i=>[i<4?-5+i:vibrato(i,120,8,.7),i<20?122-i:102+4*Math.sin(TAU*3*i/256),226*Math.min(1,(i+2)/14)]});
  player('Trumpet',{length:256,hold:64,f:i=>[i<3?-4+i:vibrato(i,60,11,1.1),i<14?96-i*4.4:34+6*Math.sin(TAU*11*i/256),(i<10?200+i*5:250-Math.min(26,i*.4))]});
  player('Harp',{length:180,f:i=>[i<1?48:0,Math.max(28,86-i),245*Math.exp(-i/(i<20?30:46))]});
  player('Celesta',{length:200,f:i=>[i<1?76:i<3?48:0,30,235*Math.exp(-i/44)]});
  player('Triangle',{length:200,rate:1/8,f:i=>[[372,381][i%2]-255+0,60,190*Math.exp(-i/60)]});
  player('Timpani',{length:170,f:i=>[34*Math.exp(-i/2.6)+Math.exp(-i/30)*2,128-Math.min(26,i*.3),255*Math.exp(-i/(i<12?40:52))]});
  player('Bow release',{length:26,f:i=>[0,112,150*Math.exp(-i/8)]});
  player('Bow in the hall',{length:216,f:i=>[0,112,112*Math.exp(-i/8)+44*Math.exp(-i/52)*Math.min(1,(216-i)/40)]});
  player('Breath in the hall',{length:200,f:i=>[0,122,104*Math.exp(-i/4.5)+42*Math.exp(-i/46)*Math.min(1,(200-i)/40)]});
  // What comes back from the other side of the room: no attack, no vibrato, fading at once.
  [['Flute',124,64],['Clarinet',128,64],['Horn',112,60],['Trumpet',84,46],['Violins I',116,50],['Celesta',44,40],['Triangle',60,44]].forEach(([name,duty,k])=>[['Echo',.4],['Far echo',.19]].forEach(([word,gain])=>
    player(word+', '+name,{...(name==='Triangle'?specs[name]:{}),length:Math.min(name==='Triangle'?200:230,k*4),f:i=>[name==='Celesta'?(i<3?48:0):name==='Triangle'?specs[name].f(i)[0]:0,duty,255*gain*Math.min(1,(i+1)/(k===40||k===44?1:9))*Math.exp(-i/k),name==='Triangle'&&specs[name].f(i)[3]]})));
  player('Echo release',{length:12,f:i=>[0,120,255*Math.exp(-i/4)]});
  player('Breath release',{length:14,f:i=>[0,122,140*Math.exp(-i/4.5)]});
  const loud=d=>Math.min(1,.48/Math.sqrt(d/255*(1-d/255))), wide=[64,90,128];
  const hop=()=>{let last=-999;return (a,b)=>{let p;do p=a+grain()*(b-a);while(Math.abs(p-last)<Math.min(7,(b-a)/4));return last=p;};};
  const noise=(name,ms,low,high,duties,volume,rate=1,spread=()=>.5)=>{
    const next=hop(), at=(x,t)=>typeof x==='function'?x(t):x, link=linkTime/rate, count=Math.max(1,Math.ceil((ms-8)/link));
    return {rows:LINK/rate,names:make(count,n=>{
      const from=n*link, data=make(Math.min(256,Math.ceil((ms-from)*CLOCK*rate/1000)),i=>{
        const t=from+i*1000/CLOCK/rate, p=next(at(low,t),at(high,t)), d=pick(duties), v=255*volume(t)*loud(d);
        const x=spread(t)*place();return p<=255?[Math.max(0,p),d,v,true,x]:[Math.round(p-255),d,v,false,x];
      });
      return player(name+(count>1?' · '+(n+1):''),{length:data.length,rate,f:i=>data[i]});
    })};
  };
  const CRASH=make(2,n=>noise('Cymbals '+(n+1),1500,t=>286-t*.02,383,wide,t=>Math.exp(-t/(430+n*60))*Math.min(1,(1500-t)/500),1/2,t=>Math.min(.95,.3+t/60)));
  const ROLL=make(8,n=>noise('Cymbal roll '+(n+1),125,()=>262+n*5,383,wide,()=>.62+.38*grain(),1,()=>.3+n*.09));
  const SNARE=make(3,n=>noise('Field snare '+(n+1),n===2?90:170,t=>t<9?96:214,t=>t<9?128:368,[40,...wide],t=>Math.exp(-t/(n===2?20:44)),1,t=>t<9?.1:.5));
  const BRUSH=noise('Soft cymbal',300,300,383,[24,40,64],t=>.8*Math.exp(-t/80)*Math.min(1,(300-t)/60),1,()=>.7);

  // ---- The chairs ----
  // [place, tuning] seen from the audience, wider or narrower from scene to scene.
  const CHAIR=[];CHAIR[FLUTE]=[-.3,0];CHAIR[CLARINET]=[.35,0];CHAIR[VIOLIN]=[-.62,0];CHAIR[VIOLIN_B]=[.7,-.16];CHAIR[SECOND]=[-.42,.12];CHAIR[VIOLA]=[.45,-.1];CHAIR[CELLO]=[.6,0];CHAIR[BASS]=[.15,0];
  CHAIR[HORN]=[-.7,0];CHAIR[HORN_B]=[-.45,.1];CHAIR[TRUMPET]=[.4,0];CHAIR[TRUMPET_B]=[.75,-.1];CHAIR[HARP]=CHAIR[HARP_B]=[0,0];CHAIR[TIMPANI]=[-.1,0];CHAIR[CYMBAL]=[.1,0];
  let width=1, hall={};
  // Low strings on the left, high ones on the right, as the player sees them.
  const across=pitch=>Math.round(Math.max(-1,Math.min(1,(pitch/4-44)/18))*5)*.17;
  const chair=(voice,pitch,name)=>/Harp|Celesta/.test(name)?across(pitch):CHAIR[voice][0]*width;

  // ---- The conductor ----
  let clockRow=8, beatAt=null, level=null;
  const curve=points=>x=>{const i=points.findIndex(p=>p[0]>=x);if(i<0)return points.at(-1)[1];if(!i)return points[0][1];const [a,u]=points[i-1],[b,v]=points[i];return u+(v-u)*(x-a)/(b-a||1);};
  const scene=(name,beats,tempo,dynamics,play,room={})=>{
    width=room.width??1;hall=room.hall??{};
    const bpm=curve(tempo), N=48, table=[clockRow];
    for(let i=0;i<beats*N;i++)table.push(table[i]+60/bpm((i+.5)/N)/N*CLOCK/TICKS);
    beatAt=b=>{const x=Math.max(0,Math.min(beats*N,b*N)),i=Math.floor(x);return table[i]+((table[i+1]??table[i])-table[i])*(x-i);};
    level=curve(dynamics);marks.push([name,Math.round(clockRow)]);play();clockRow=beatAt(beats);
  };
  const HALL=86;                                          // rows
  const held=/^(Violin|Viola|Cello|Bass|Tremolo|Flute|Clarinet|Horn|Trumpet)/;
  // One note. gain is the player's own balance; the hairpin comes from the scene.
  const note=(voice,from,to,name,pitch,gain=1,{early=0,cut=.94,flat=false,pan,twin=false}={})=>{
    const a=beatAt(from), b=beatAt(to), start=Math.round(a+early), end=Math.max(start+1,Math.round(a+(b-a)*cut)), steps=[];
    const loudness=x=>Math.max(1,Math.min(15,Math.round(15*gain*(flat?1:level(x)))));
    let last=loudness(from);const first=last;
    if(held.test(name))for(let x=from+.5;x<to;x+=.5){const v=loudness(x);if(v!==last){const r=Math.round(beatAt(x));if(r>start&&r<end)steps.push([r,v]);last=v;}}
    const seat=pan??chair(voice,pitch,name), beat=(b-a)/(to-from), [delay=0,times=0]=hall[name]??[];
    events.push({voice,start,end,name,pitch,volume:first,last,steps,seat,tune:held.test(name)?CHAIR[voice][1]:0,twin});
    for(let k=1;k<=times;k++){const at=start+Math.round(k*delay*beat);echoes.push({start:at,end:at+Math.max(6,Math.round(Math.min(end-start,1.6*beat))),name:(k===1?'Echo, ':'Far echo, ')+name,pitch,volume:first,last:first,steps:[],
      seat:(k%2?-1:1)*(seat<0?-1:1)*(k===1?.85:.95),tune:0,order:k});}
  };
  const strike=(sound,beat,gain,beats=99,seat=CHAIR[CYMBAL][0])=>{
    const a=Math.round(beatAt(beat)), v=Math.max(1,Math.min(15,Math.round(15*gain*level(beat)))), stop=beats===99?Infinity:Math.round(beatAt(beat+beats));
    sound.names.forEach((name,n)=>{const r=a+n*sound.rows;if(r<stop)events.push({voice:CYMBAL,start:r,end:Math.min(stop,r+sound.rows),name,pitch:255,volume:v,last:v,steps:[],seat,hit:a});});
  };
  const swell=(from,to,a,b)=>{const start=Math.round(beatAt(from)), end=Math.round(beatAt(to)), n=Math.ceil((end-start)/LINK);for(let i=0;i<n;i++){const v=Math.max(1,Math.round(15*(a+(b-a)*(i/n)**1.6)));events.push({voice:CYMBAL,start:start+i*LINK,end:Math.min(end,start+(i+1)*LINK),name:ROLL[Math.min(7,Math.floor(i/n*7)+i%2)].names[0],pitch:255,volume:v,last:v,steps:[],seat:0,hit:start+i*LINK});}};
  const drum=(beat,pitch,gain)=>{const v=Math.max(1,Math.min(15,Math.round(15*gain*level(beat)))),start=Math.round(beatAt(beat));events.push({voice:TIMPANI,start,end:start+70,name:'Timpani',pitch:parsePitch(pitch),volume:v,last:v,steps:[],seat:CHAIR[TIMPANI][0]});};
  const drumroll=(from,to,pitch,a,b)=>{const n=Math.floor((beatAt(to)-beatAt(from))/3);for(let i=0;i<n;i++){const start=Math.round(beatAt(from))+i*3, v=Math.max(1,Math.round(15*(a+(b-a)*i/n)*(i%2?.86:1)));events.push({voice:TIMPANI,start,end:start+(i===n-1?70:3),name:'Timpani',pitch:parsePitch(pitch),volume:v,last:v,steps:[],seat:CHAIR[TIMPANI][0]});}};

  // ---- The library ----
  const semi=s=>({C:0,D:2,E:4,F:5,G:7,A:9,B:11})[s[0]]+(s[1]==='#'?1:s[1]==='b'?-1:0);
  const quality={'':[0,4,7],m:[0,3,7],7:[0,4,7,10],m7:[0,3,7,10],maj7:[0,4,7,11],m6:[0,3,7,9],'7sus':[0,5,7,10],sus:[0,5,7],dim7:[0,3,6,9],add9:[0,2,4,7]};
  let shift=0;
  const chord=text=>{const [,r,q,b]=/^([A-G][b#]?)([^/]*)\/?(.*)$/.exec(text),n=semi(r)+shift+12;return {tones:quality[q].map(t=>(n+t)%12),root:n%12,third:(n+quality[q][1])%12,bass:(semi(b||r)+shift+12)%12};};
  const harmony=(text,beats=4)=>text.split(' ').flatMap((bar,i)=>{const h=bar.split('_');return h.map((c,k)=>({...chord(c),from:i*beats+k*beats/h.length,to:i*beats+(k+1)*beats/h.length}));});
  const sounding=(chords,beat)=>chords.findLast(c=>c.from<=beat+1e-6)??chords[0];
  const lines=(text,bar=16,beats=4)=>text.split('|').flatMap((part,b)=>{
    let x=0;
    const list=part.trim().split(' ').map(k=>{const m=/^(?:([A-G][#b]?)(\d)|-)(\d+)$/.exec(k),n={from:b*beats+x/bar*beats,to:0,pitch:m[1]?(semi(m[1])+shift+(m[2]-1)*12)*4:null};x+=+m[3];n.to=b*beats+x/bar*beats;return n;});
    if(x!==bar)throw new Error('Bar '+(b+1)+' has '+x+': '+part);
    return list.filter(n=>n.pitch!==null);
  });
  const sing=(voice,list,name,gain,options={})=>list.forEach(n=>note(voice,n.from,n.to,name,n.pitch+(options.octave??0)*48,gain,typeof options.pan==='function'?{...options,pan:options.pan(n)}:options));
  const below=(list,chords,least=3)=>list.map(n=>{let p=n.pitch/4-least;const t=sounding(chords,n.from).tones;while(!t.includes(p%12))p--;return {...n,pitch:p*4};});
  // Smallest-move voice leading inside each player's comfortable range.
  const lead=(chords,low,high,start,avoid=[])=>{
    let p=start;
    return chords.map((c,i)=>{
      const taken=avoid.map(line=>line[i]%12), options=make(high-low+1,k=>low+k).filter(x=>c.tones.includes(x%12));
      p=options.reduce((best,x)=>{const cost=y=>Math.abs(y-p)+(taken.includes(y%12)?3.2:0)-(y%12===c.third&&!taken.includes(c.third)?1.2:0);return cost(x)<cost(best)?x:best;});
      return p;
    });
  };
  const choir=chords=>{const cello=lead(chords,19,33,26),viola=lead(chords,30,43,36,[cello]),second=lead(chords,38,51,43,[cello,viola]);return {cello,viola,second,bass:chords.map(c=>4+(c.bass+8)%12)};};
  const pad=(chords,names,gain,{octaveBass=0,twin=0}={})=>{
    const v=choir(chords);
    chords.forEach((c,i)=>{
      note(SECOND,c.from,c.to,names[0],v.second[i]*4,gain*.95,{early:1,cut:1,twin:twin>0});note(VIOLA,c.from,c.to,names[1],v.viola[i]*4,gain*.95,{cut:1,twin:twin>1});
      note(CELLO,c.from,c.to,names[2],v.cello[i]*4,gain,{early:1,cut:1});if(names[3])note(BASS,c.from,c.to,names[3],(v.bass[i]+octaveBass*12)*4,gain,{cut:.98});
    });
  };
  const horns=(chords,gain)=>{const low=lead(chords,26,38,31),high=lead(chords,33,46,38,[low]);chords.forEach((c,i)=>{note(HORN,c.from,c.to,'Horn',high[i]*4,gain,{cut:.97});note(HORN_B,c.from,c.to,'Horn',low[i]*4,gain*.94,{early:1,cut:.97});});};
  // Repeated short chords for the inner strings. '.' rests, any digit is an accent level.
  const pulse=(chords,pattern,gain,beats,step=.5)=>{
    const v=choir(chords);
    for(let x=0,i=0;x<beats-1e-6;x+=step,i++){
      const c=pattern[i%pattern.length];if(c==='.')continue;
      const k=chords.findLastIndex(q=>q.from<=x+1e-6), g=gain*(.55+.05*+c), at=[[SECOND,v.second,'Spiccato high'],[VIOLA,v.viola,'Spiccato high'],[CELLO,v.cello,'Spiccato low']];
      at.forEach(([voice,line,name])=>note(voice,x,x+step,name,line[k]*4,g,{cut:1}));
    }
  };
  const strum=(chords,beats,step,shape,gain,name='Harp',low=28)=>{
    for(let x=0,i=0;x<beats-1e-6;x+=step,i++){
      const c=shape[i%shape.length];if(c==='-')continue;
      const h=sounding(chords,x), t=h.tones.map(q=>low+((q-low)%12+12)%12).sort((a,b)=>a-b).slice(0,3), k=+c, p=(t[k%3]+12*Math.floor(k/3))*4;
      note(i%2?HARP_B:HARP,x,x+step*2,name,p,gain,{cut:3});
    }
  };
  const glide=(from,to,low,count,gain,tones)=>{for(let i=0;i<count;i++){const t=low+Math.floor(i/tones.length)*12+tones[i%tones.length];note(i%2?HARP_B:HARP,from+(to-from)*i/count,from+(to-from)*(i+1)/count,'Harp',t*4,gain*(.6+.4*i/count),{cut:4});}};

  // ---- 1. Curtain: mist, and somebody small calling a name. ----
  scene('Curtain',32,[[0,60],[6,72],[15,66],[16,78],[28,80],[31,58],[32,60]],[[0,.3],[8,.5],[15,.42],[24,.72],[29,.85],[32,.5]],()=>{
    const c=harmony('D Gmaj7/D D Gm6/D Bb F/A Gm7 A7sus_A7');
    pad(c.slice(0,4),['Tremolo high','Tremolo high','Tremolo low'],.78,{twin:2});pad(c.slice(4),['Violins II','Violas','Cellos','Basses'],.82,{twin:2});
    note(BASS,0,16,'Basses',parsePitch('D2'),.7);
    strum(c,30,.5,'0-3-4-5-1-4-3-2-',.8,'Celesta',38);strum(c.filter(x=>x.from>=16),0,.5,'0',.8);
    sing(FLUTE,lines('-4 A44 D54 E54|F#512 -4|-4 B54 A54 F#54|E512 -4|D56 F52 Bb58|A56 F52 C58|Bb46 D52 G58|A58 G54 E54'),'Flute',1.15,{pan:-.6});
    sing(CLARINET,lines('-16|-10 A42 F#44|-16|-10 Bb42 G44|F412 D44|C412 A44|D48 Bb38|D48 C#48'),'Clarinet',1,{pan:.6});
    horns(c.slice(4),.6);
    sing(VIOLIN,lines('-16|-16|-16|-16|F58 D58|F58 A58|D58 Bb58|D68 C#68'),'Violins I',.8,{twin:true});
    [18,22,26].forEach(b=>drum(b,'D2',.7));drumroll(28,32,'A1',.25,.75);strike(BRUSH,16,.8);swell(28,31.9,.1,.75);
  },{width:1.1,hall:{Flute:[1,2],Clarinet:[1,2],Celesta:[.75,2],'Violins I':[1,1]}});
  // ---- 2. The gates open. ----
  scene('The gates open',16,[[0,108],[12,116],[15,96],[16,118]],[[0,.8],[8,.86],[14,1],[16,1]],()=>{
    const c=harmony('A_G/A A D/A A7');
    const call=lines('A44 A42 A42 E58|D54 C#52 B42 C#54 A44|A44 A42 A42 F#58|E54 G52 F#52 E58');
    sing(TRUMPET,call,'Trumpet',.95);sing(TRUMPET_B,below(call,c),'Trumpet',.84,{early:1});
    horns(c,.85);pulse(c,'9..5968.9..5968.',1,14,.25);
    for(let b=0;b<14;b+=2){note(BASS,b,b+1,'Basses',parsePitch('A1'),.95,{cut:.7});drum(b,'A1',.95);drum(b+1.5,'A1',.7);drum(b+1.75,'A1',.75);}
    sing(VIOLIN,lines('-8 E58|-8 A54 E54|-8 F#58|-4 G54 A54 B54'),'Violins I',.85);sing(VIOLIN_B,lines('-8 E48|-8 A44 E44|-8 F#48|-4 G44 A44 B44'),'Violins I, desk 2',.85);
    [0,4,8].forEach(b=>{strike(CRASH[b/4%2],b,.85,3);[3,3.25,3.5,3.75].forEach((x,i)=>strike(SNARE[i%3],b+x,.6+i*.08));});
    drumroll(14,16,'A1',.6,1);swell(12,15.9,.25,1);glide(14.5,16,33,16,1,[0,2,4,5,7,9,11]);
    [SECOND,VIOLA,CELLO].forEach((v,i)=>note(v,14,16,['Tremolo high','Tremolo high','Tremolo low'][i],[49,43,28][i]*4,.95));note(BASS,14,16,'Basses',parsePitch('A1'),1);
    [[FLUTE,'Flute','C#6'],[CLARINET,'Clarinet','G5']].forEach(([v,n,p])=>note(v,13,16,n,parsePitch(p),.9));
  },{width:1.1,hall:{Trumpet:[1,2],Flute:[1,1]}});
  // ---- 3. The adventure: the main theme. ----
  const theme='D54 A56 F#52 E54|G54 B56 A52 G54|F#54 A56 C#62 D64|C#66 B52 A58|B54 D66 C#62 B54|A54 B56 A52 G54|E54 G56 F#52 E54|D58 C#54 E54|'+
    'D54 A56 F#52 E54|G54 B56 A52 G54|F54 Bb56 D62 C64|E54 G56 C62 D64|F#56 A52 D68|C#64 B54 A54 G54|F#54 D54 E54 G54|F#53 E51 C#54 D58';
  const themeChords='D G D/F# A Bm G Em7 A7sus_A D G Bb C D/A A7 Bm_G A7_D';
  const march=(from,to,gain,busy)=>{for(let b=from;b<to;b+=4){[0,1,1.5,2,3].forEach((x,i)=>strike(SNARE[i%3],b+x,gain*(i%2?.62:.8)));if(busy)[2.75,3.5,3.75].forEach((x,i)=>strike(SNARE[(i+1)%3],b+x,gain*(.5+i*.1)));}};
  scene('The adventure',64,[[0,122],[28,126],[32,116],[33,126],[58,128],[61,112],[64,104]],[[0,.95],[12,.86],[16,.8],[30,.95],[33,.9],[44,1],[52,1],[60,.95],[64,.75]],()=>{
    const c=harmony(themeChords), tune=lines(theme), first=tune.filter(n=>n.from<32), second=tune.filter(n=>n.from>=32);
    sing(VIOLIN,tune,'Violins I',1);sing(VIOLIN_B,first,'Violins I, desk 2',1,{octave:-1,early:1});sing(VIOLIN_B,second,'Violins I, desk 2',.95,{early:1});
    sing(FLUTE,second,'Flute',.85,{octave:1});
    pulse(c,'9.67.6799.67.678',.98,60);
    c.forEach((h,i)=>{const p=4+(h.bass+8)%12;for(let b=h.from;b<h.to;b+=2){note(BASS,b,b+1,'Basses',p*4,1,{cut:.85});if(b+1<h.to)note(BASS,b+1,b+2,'Pizzicato',(p+(i%2?12:7)>27?p:p+(h.tones.includes((p+7)%12)?7:12))*4,.95);}});
    horns(c.filter(h=>h.from<32),.72);
    // Second time the horns sing back: the call, and a long answer.
    const answer=lines('-16|-12 B42 G42|-8 D58|-8 C54 G44|A48 F#48|E48 C#48|-8 B44 D54|C#48 D48').map(n=>({...n,from:n.from+32,to:n.to+32}));
    sing(HORN,answer,'Horn',1);sing(HORN_B,below(answer,c),'Horn',.88,{early:1});
    // The clarinet calls the name in the gaps of the tune.
    sing(CLARINET,lines('-12 A42 F#42|-12 B42 G42|-12 A42 F#42|-8 E54 C#54|-12 D52 B42|-12 B42 G42|-12 G42 E42|A48 G48').map(n=>n),'Clarinet',.95);
    const brass=lines('-16|-16|F54 F42 F42 Bb48|E54 E42 E42 C58|D54 D42 D42 A48|A44 A42 A42 C#58|-16|A44 A44 F#48').map(n=>({...n,from:n.from+32,to:n.to+32}));
    sing(TRUMPET,brass,'Trumpet',.8);sing(TRUMPET_B,below(brass,c),'Trumpet',.7,{early:1});
    march(0,28,.8,false);march(32,60,.92,true);
    [0,16,32,40,48].forEach((b,i)=>strike(CRASH[i%2],b,i===2?1:.85,1.9));
    [[0,'D2'],[3,'A1'],[4,'G1'],[8,'F#2'],[12,'A1'],[15,'A1'],[16,'B1'],[20,'G1'],[24,'E2'],[28,'A1'],[30,'A1'],[31,'A1'],[32,'D2'],[35,'A1'],[36,'G1'],[40,'Bb1'],[42,'F2'],[44,'C2'],[46,'G1'],[48,'A1'],[50,'D2'],[52,'A1'],[54,'A1'],[56,'B1'],[58,'G1'],[60,'A1'],[62,'D2'],[63,'D2']].forEach(([b,p])=>drum(b,p,.92));
    strum(c.filter(h=>h.from<64),60,.5,'0123454321234543',.55);
  },{hall:{Clarinet:[1,2],Horn:[1,1],Trumpet:[1,1]}});
  // ---- 4. The dark wood: short bows, low tune, faster and faster. ----
  scene('The dark wood',48,[[0,132],[30,150],[44,164],[47,150],[48,120]],[[0,.55],[14,.7],[16,.62],[30,.85],[32,.7],[46,1],[48,1]],()=>{
    const c=harmony('Bm Bm_F# G F# Bm Em C F#7 G A Bm C');
    pulse(c,'9455945594559465',1.02,46);
    c.forEach(h=>{
      const p=4+(h.bass+8)%12, bar=h.from/4, name=['C2','C#2','D2','D#2','E2','F2','F#1','G1','G#1','A1','A#1','B1'][h.bass];
      [0,1.5,3].forEach((x,k)=>{if(h.from+x<h.to)note(BASS,h.from+x,h.from+x+1,'Pizzicato',(k===1&&p+12<=27?p+12:p)*4,1);});
      if(bar%2===0)drum(h.from,name,.85);if(bar>5)drum(h.from+2.5,name,.8);
    });
    const low=lines('B34 D44 F#46 E42|D44 C#42 B32 C#48|B34 D44 G46 F#42|E44 C#42 A#32 F#48|B44 D54 F#56 E52|G54 F#52 E52 B48|C54 E54 G56 E52|F#54 E52 C#52 A#48');
    sing(HORN,low.filter(n=>n.from<16),'Horn',1.1);sing(HORN_B,low.filter(n=>n.from<16),'Horn',.9,{octave:-1,early:1});
    sing(CLARINET,low.filter(n=>n.from>=16),'Clarinet',1.1);sing(VIOLIN,low.filter(n=>n.from>=16),'Violins I',1);sing(VIOLIN_B,below(low.filter(n=>n.from>=16),c),'Violins I, desk 2',.95);
    // Things moving between the trees.
    sing(FLUTE,lines('-16|-12 F#51 G51 F#51 -1|-16|-10 C#61 B51 A#51 G51 F#52|-16|-12 B51 C61 B51 -1|-16|-8 C#61 A#51 F#51 E51 C#51 A#41 -2'),'Flute',1.1,{pan:n=>[0,-.8,0,.85,0,-.6,0,.7][Math.floor(n.from/4)%8]??0});
    const threat=lines('-16|-8 F#42 F#42 F#44|-16|-8 A#42 A#42 C#54|-16|-8 G42 G42 B44|-16|-4 F#44 A#44 C#54|B44 D54 G58|C#54 E54 A58|D54 F#54 B58|E54 G54 C68');
    sing(TRUMPET,threat,'Trumpet',.95);sing(TRUMPET_B,below(threat,c),'Trumpet',.84,{early:1});
    const climb=c.filter(h=>h.from>=32), rush=lines('-16|-16|-16|-16|-16|-16|-16|-16|B51 C#51 D51 E51 D51 E51 F#51 G51 F#51 G51 A51 B51 A51 B51 C#61 D61|C#61 B51 A51 G51 A51 B51 C#61 D61 C#61 B51 A51 G51 F#51 G51 A51 B51|F#51 G51 A51 B51 A51 B51 C#61 D61 C#61 D61 B51 C#61 A51 B51 F#51 A51|G51 A51 B51 C61 B51 C61 D61 C61 B51 A51 G51 E51 G51 A51 B51 C61');
    sing(VIOLIN,rush,'Spiccato high',1.15);sing(FLUTE,rush,'Flute',.9,{octave:1});horns(climb,.95);
    sing(CLARINET,below(rush.filter((_,i)=>i%2===0).map(n=>({...n,to:n.from+.5})),c),'Clarinet',.9);
    for(let b=16;b<46;b+=1)strike(SNARE[2],b+.5,.5+(b-16)*.012,99,b%2?.6:-.6);for(let b=32;b<46;b+=1){strike(SNARE[b%2],b,.75);strike(SNARE[2],b+.75,.6);}
    strike(BRUSH,0,.9);strike(CRASH[1],32,.7,.5);drumroll(44,47,'C2',.6,1);swell(46,47.4,.4,1);
    strum(c,32,.25,'0-1---2---1-----',.7);
  },{width:1.15,hall:{Flute:[.75,2],Trumpet:[1.5,2],Horn:[1.5,1],Clarinet:[1.5,1]}});
  // ---- 5. A clearing: a very small fox, waiting. Twelve-eight, swung. ----
  scene('A small fox',32,[[0,52],[2,80],[14,84],[16,74],[17,86],[29,84],[32,54]],[[0,.55],[8,.7],[15,.6],[17,.8],[26,.98],[32,.6]],()=>{
    shift=2;
    const c=harmony('F D7 Gm7 C7_F Bb_Bdim7 F/C_D7 Gm7 C7sus_C7');
    const tune=lines('C54 A42 -2 C52 F52 A54 G52 F52 D52 C52|F#54 A52 -4 C62 A54 F#52 D56|G54 Bb52 D64 C62 Bb54 A52 G56|E54 G52 C64 E52 F58 -4|D64 Bb52 F56 D64 B52 G#56|C64 A52 F56 C64 A52 F#56|Bb54 A52 G52 A52 Bb52 D66 C66|C612 E512',24);
    sing(CLARINET,tune.filter(n=>n.from<16),'Clarinet',1.2,{cut:.86,pan:0});sing(FLUTE,tune.filter(n=>n.from>=16),'Flute',1.05);
    sing(VIOLIN,tune.filter(n=>n.from>=16),'Violins I',.95,{twin:true});sing(VIOLIN_B,below(tune.filter(n=>n.from>=16),c),'Violins I, desk 2',.9);
    sing(FLUTE,lines('-24|-10 C62 -12|-24|-18 C64 A52',24),'Flute',.8);
    sing(CLARINET,lines('-24|-24|-24|-24|-12 D54 B42 G#46|-24|Bb46 G46 F412|G412 Bb412',24),'Clarinet',.95);
    // Plucked strings walk on tiptoe; the harp keeps the lilt.
    c.forEach(h=>{const p=4+(h.bass+8)%12;for(let b=h.from;b<h.to;b++)note(BASS,b,b+1,'Pizzicato',((b-h.from)%2&&h.tones.includes((p+7)%12)?p+7:p)*4,1.1);});
    const v=choir(c);c.forEach((h,i)=>{for(let b=h.from;b<h.to;b++){if(b<16){const paw=b%2?.55:-.55;note(SECOND,b+2/3,b+1,'Pizzicato',v.second[i]*4,.85,{pan:paw});note(VIOLA,b+2/3,b+1,'Pizzicato',v.viola[i]*4,.85,{pan:paw});if((b|0)%2)note(CELLO,b+2/3,b+1,'Pizzicato',v.cello[i]*4,.85);}}
      if(h.from>=16){note(SECOND,h.from,h.to,'Violins II',v.second[i]*4,.8,{cut:1,twin:true});note(VIOLA,h.from,h.to,'Violas',v.viola[i]*4,.8,{cut:1});note(CELLO,h.from,h.to,'Cellos',v.cello[i]*4,.85,{cut:1});}});
    horns(c.filter(h=>h.from>=16),.62);strum(c,31,1/3,'0-23-4',.8,'Harp',31);
    for(let b=1;b<16;b+=2)strike(BRUSH,b,.42,.6);[17,19,21,23,25,27].forEach(b=>strike(BRUSH,b,.5,.6));
    [3,7,11,15].forEach(b=>events.push({voice:HARP_B,start:Math.round(beatAt(b+2/3)),end:Math.round(beatAt(b+2/3))+60,name:'Triangle',pitch:255,volume:5,last:5,steps:[],seat:[-.7,.7,-.45,.55][b>>2]}));
    drumroll(29,32,'G1',.2,.75);swell(29,31.9,.08,.9);glide(31,32,35,14,1,[0,2,4,5,7,9,11]);
  },{hall:{Triangle:[1,2],Flute:[1,1]}});
  // ---- 6. Everyone. The theme a tone higher, and the name called by the whole brass. ----
  shift=2;
  scene('Everyone',64,[[0,120],[28,128],[32,122],[34,130],[50,130],[55,112],[56,96],[60,84],[64,60]],[[0,1],[30,.95],[32,1],[64,1]],()=>{
    const c=harmony('D G D/F# A Bm G Em7 A7sus_A D G Bb C D/A_Bbdim7 Bm_Gm6 D/A_A7 Bb_C');
    const tune=lines('D54 A56 F#52 E54|G54 B56 A52 G54|F#54 A56 C#62 D64|C#66 B52 A58|B54 D66 C#62 B54|A54 B56 A52 G54|E54 G56 F#52 E54|D58 C#54 E54|D54 A56 F#52 E54|G54 B56 A52 G54|F54 Bb56 D62 C64|E54 G56 C62 D64|A56 F#52 C#64 E54|D66 C#62 Bb58|A56 F#52 E54 G54|F54 Bb54 E54 C64');
    sing(VIOLIN,tune,'Violins I',1);sing(VIOLIN_B,tune,'Violins I, desk 2',1,{octave:-1,early:1});sing(FLUTE,tune.filter(n=>n.from>=32),'Flute',.9,{octave:1});
    sing(FLUTE,lines('-8 F#61 E61 D61 C#61 D64|-8 B51 C#61 D61 E61 D64|-8 A51 B51 C#61 D61 E61 F#61 E61 D61|E68 C#68|-8 D61 C#61 B51 C#61 D64|-8 G61 F#61 E61 D61 B54|-8 B51 D61 E61 G61 F#61 E61 D61 B51|A58 G58'),'Flute',.9);
    sing(CLARINET,below(tune,c),'Clarinet',.9);
    // Trumpets take the call; the horns run a long line underneath.
    const call=lines('-8 A54 F#54|-8 B54 G54|-8 A54 F#54|E54 E42 E42 C#58|-8 F#54 D54|-8 B54 G54|-8 G54 E54|D54 D52 D52 E58|A54 A42 A42 F#58|B44 B42 B42 G58|F54 F42 F42 D58|G54 E42 E42 E58|F#58 E58|D58 D58|F#58 E54 C#54|D58 E58');
    sing(TRUMPET,call,'Trumpet',.95);sing(TRUMPET_B,below(call,c),'Trumpet',.88,{early:1});
    const song=lines('F#412 E44|D48 G48|A412 F#44|E48 C#48|D412 F#44|G48 B38|B38 E48|D48 C#48|F#48 A48|B48 D54 B44|Bb48 F48|G48 C58|A48 G48|F#48 G48|A48 C#48|Bb38 C48');
    sing(HORN,song,'Horn',1.05);sing(HORN_B,below(song,c),'Horn',.95,{early:1});
    pulse(c.filter(h=>h.from<48),'9.67.6799.67.679',1.05,48);pad(c.filter(h=>h.from>=48),['Violins II','Violas','Cellos'],1);
    c.forEach((h,i)=>{const p=4+(h.bass+8)%12;for(let b=h.from;b<h.to;b+=2){note(BASS,b,Math.min(h.to,b+2),'Basses',p*4,1.05,{cut:.88});drum(b,['C2','C#2','D2','D#2','E2','F2','F#1','G1','G#1','A1','A#1','B1'][h.bass],.95);if(h.to-b>=2&&b<48){drum(b+1.5,['C2','C#2','D2','D#2','E2','F2','F#1','G1','G#1','A1','A#1','B1'][h.bass],.7);}}});
    march(0,28,.95,true);march(32,48,1,true);[0,8,16,24,32,36,40,44,48,56].forEach((b,i)=>strike(CRASH[i%2],b,i===4||i>7?1:.92,b<48?1.7:4));
    [28,29,30,30.5,31,31.25,31.5,31.75].forEach((b,i)=>strike(SNARE[i%3],b,.7+i*.04));
    strum(c,48,.25,'0123454321234543',.7);swell(60,63.9,.3,1);drumroll(60,64,'C2',.6,1);glide(62,64,31,24,1,[0,2,4,5,7,9,10]);
  },{width:1.2,hall:{Trumpet:[1,1],Flute:[1,1]}});
  // ---- 7. The last chord, and after it, one small voice. ----
  scene('Good night, everyone',32,[[0,76],[8,66],[12,58],[20,66],[28,56],[32,44]],[[0,1],[6,1],[10,.55],[12,.42],[32,.36]],()=>{
    const full=[[BASS,'Basses','D1'],[CELLO,'Cellos','D2'],[VIOLA,'Violas','F#4'],[SECOND,'Violins II','A4'],[VIOLIN_B,'Violins I, desk 2','F#5'],[VIOLIN,'Violins I','D6'],[HORN,'Horn','A3'],[HORN_B,'Horn','D3'],[TRUMPET,'Trumpet','A5'],[TRUMPET_B,'Trumpet','F#5'],[CLARINET,'Clarinet','D5']];
    full.forEach(([v,n,p])=>note(v,0,v===TRUMPET||v===TRUMPET_B?8:10,n,Math.max(0,parsePitch(p)+shift*4),.98,{cut:1}));note(FLUTE,0,8,'Flute',parsePitch('A5')+shift*4+48,.85);
    strike(CRASH[0],0,1);drumroll(0,8,'E2',.95,.25);[0,1,2,3].forEach(i=>note(i%2?HARP_B:HARP,i/6,i/6+3,'Harp',(26+[0,7,12,16][i])*4,1,{cut:2}));
    const c=harmony('D D D Gmaj7/D Gm6/D D D D');
    const v=choir(c);c.forEach((h,i)=>{if(i<3||i>6)return;[[SECOND,'Tremolo high',v.second],[VIOLA,'Tremolo high',v.viola],[CELLO,'Cellos',v.cello]].forEach(([p,n,l])=>note(p,h.from,h.to,n,l[i]*4,.8,{cut:1,twin:true}));});
    note(BASS,12,28,'Basses',parsePitch('D2')+shift*4,.8);
    // Kou-zy.
    sing(CLARINET,lines('-16|-16|-16|-4 A44 F#48|-16|-16|-16|-16'),'Clarinet',1.5,{pan:-.65});sing(FLUTE,lines('-16|-16|-16|-16|-4 Bb54 G58|-16|-16|-16'),'Flute',1.5,{pan:.65});
    note(HARP_B,24,27,'Celesta',parsePitch('A5')+shift*4,2,{cut:2});note(HARP,25,28,'Celesta',parsePitch('F#5')+shift*4,2,{cut:2,twin:true});
    [[22,'D4'],[22.5,'F#4'],[23,'A4'],[23.5,'D5']].forEach(([b,p],i)=>note(i%2?HARP_B:HARP,b,b+1,'Celesta',parsePitch(p)+shift*4,1.5,{cut:1}));
    [CELLO,BASS].forEach((p,i)=>note(p,28,29,'Pizzicato',parsePitch(i?'D2':'D3')+shift*4,1.7,{cut:1}));note(VIOLA,28,29,'Pizzicato',parsePitch('F#4')+shift*4,1.4,{cut:1});
    note(TIMPANI,28,31,'Timpani',parsePitch('E2'),.7);strike(BRUSH,28,.8);
  },{width:1.15,hall:{Flute:[1,2],Clarinet:[1,2],Celesta:[1,2],Trumpet:[1,2],Horn:[1.5,1],'Violins I':[1.5,1]}});

  // ---- Copy out the parts: one row per 40 ticks, one column per player. ----
  const total=Math.round(clockRow), rows=make(total,()=>Array(VOICES).fill(null));
  const silent=blankMacro('Silence',1);Object.assign(silent,{releaseMacro:null,rate:1/32});silent.volumes[0]=0;silent.duties[0]=0;
  const OFF=macros.push(silent)-1;
  const cuts=marks.flatMap(([name,start],i)=>{const from=i?start:0, length=(marks[i+1]?.[1]??total)-from, parts=Math.ceil(length/256);return make(parts,n=>({name:name+(parts>1?' '+(n+1):''),from:from+Math.round(n*length/parts),to:from+Math.round((n+1)*length/parts)}));});
  const edges=new Set(cuts.map(c=>c.from)), desks=[], alone=[];
  for(let voice=0;voice<VOICES;voice++){
    const part=events.filter(e=>e.voice===voice&&e.start<total).sort((a,b)=>(a.hit??a.start)-(b.hit??b.start)||a.start-b.start), owner=Array(total).fill(null);
    part.forEach((e,i)=>{
      // A new entry silences whatever the player was still holding, chained noise included.
      const next=part.slice(i+1).find(x=>(x.hit??x.start)>(e.hit??e.start))?.start??Infinity;
      if(e.start>=next)return;
      const end=Math.min(total,e.end,next);for(let r=e.start;r<end;r++)owner[r]=e;
      if(held.test(e.name)&&end<next){
        // With enough time before the next entry, the hall holds on to the sound a little.
        const kind=/Flute|Clarinet|Horn|Trumpet/.test(e.name)?'Breath':'Bow', long=next-end>HALL, tail={...e,name:kind+(long?' in the hall':' release'),volume:e.last,steps:[],start:end,of:e};
        for(let r=end;r<Math.min(total,next,end+(long?HALL:kind==='Breath'?6:11));r++)owner[r]=tail;}
    });
    desks.push(owner);
  }
  // Notes for both ears need somebody who rests for all of it.
  desks.forEach((owner,voice)=>{let last=-1;for(const e of new Set(owner.filter(e=>e?.twin&&!/release|hall/.test(e.name)))){
    const from=owner.indexOf(e);let to=from;while(to<total&&(owner[to]===e||owner[to]?.of===e))to++;
    const free=desks.map(other=>{let r=from;while(r<total&&!other[r])r++;return r-from;}), best=free[last]>=to-from?last:free.indexOf(Math.max(...free));
    if(free[best]<to-from){alone.push(e.name+' '+from);continue;}
    last=best;e.ear=-1;const second={...e,ear:1,twin:false}, tail=owner[to-1]===e?null:{...owner[to-1],ear:1};
    for(let r=from;r<to;r++)desks[best][r]=owner[r]===e?second:tail;
  }});
  // Echoes go to whoever rests for long enough; the first ones first, and nobody is interrupted.
  for(const e of echoes.sort((a,b)=>a.order-b.order||a.start-b.start)){
    const free=desks.map(owner=>{let r=e.start;while(r<total&&r<e.end+HALL&&!owner[r])r++;return r-e.start;});
    const best=free.indexOf(Math.max(...free));
    if(free[best]<Math.min(e.end-e.start,10))continue;
    for(let r=e.start;r<Math.min(e.end,e.start+free[best]);r++)desks[best][r]=e;
    const fade={...e,name:'Echo release',start:e.end};
    for(let r=e.end;r<Math.min(e.end+5,e.start+free[best]);r++)desks[best][r]=fade;
  }
  for(let voice=0;voice<VOICES;voice++){
    const owner=desks[voice];
    let last=null, volume=0;
    for(let r=0;r<total;r++){
      const e=owner[r], change=e?.steps.find(s=>s[0]===r);
      if(change)volume=change[1];
      if(e===last&&!(edges.has(r)&&e&&held.test(e.name))){if(change)rows[r][voice]={base:null,macro:null,volume};continue;}
      if(!e){rows[r][voice]={base:0,macro:OFF,volume:0};last=null;continue;}
      if(e!==last)volume=e.volume;
      let base=e.pitch, up=false;while(base>255&&!specs[e.name].f(0)[3]){base-=48;up=true;}
      if(base<0||base>255||!Number.isInteger(base))throw new Error(e.name+' pitch '+e.pitch+' row '+r);
      rows[r][voice]={base,macro:build(e.name,up,e.seat,e.tune,e.ear),volume};last=e;
    }
  }
  const ids=[...new Set(rows.flat().flatMap(c=>c?.macro!=null?[c.macro]:[]))].sort((a,b)=>a-b), slot=new Map(ids.map((id,i)=>[id,i]));
  rows.forEach(row=>row.forEach(c=>{if(c?.macro!=null)c.macro=slot.get(c.macro);}));
  const patterns=cuts.map(({name,from,to})=>({name,loop:true,loopstart:0,loopend:to-from,rows:rows.slice(from,to)}));
  return {schema:1,voiceCount:VOICES,timingHz:CLOCK,framesPerRow:TICKS,tempo:150,autoMacro:true,name:'Overture for a Small Fox',artist:'Claude',
    subtitle:'By Claude · sixteen PWM voices, one tiny orchestra, one small fox',
    macros:ids.map(id=>macros[id]),patterns,playMode:'song',songLoop:true,songOrder:patterns.map((_,i)=>i),macroKeys:make(10,i=>i)};
}
