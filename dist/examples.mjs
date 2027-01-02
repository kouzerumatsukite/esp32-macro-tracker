import {foldRows} from './fold-rows.mjs';
import {borrowedStrings} from './borrowed-strings.mjs';
import {theLongWayHome} from './claude-song.mjs';
import {pocketSunrise} from './sol-song.mjs';
import {tinyVictoryPaws, starlightScribbles} from './cutiedot-songs.mjs';
import {plainlandData} from './plainland-data.mjs';
import {HZ, DEFAULT_FRAMES_PER_ROW, blankMacro, blankPattern, parsePitch, releasePreset, starterProject, wrap, projectFromJSON} from './engine.mjs';

// Fresh browsers open Claude’s suite; existing drafts still take priority.
export function initialProject(stored = null) {
  return stored ? projectFromJSON(JSON.parse(stored)) : projectFromJSON(theLongWayHome());
}

// Pitch offsets are in quarter-semitone units. A numeric sequence pitch is a raw byte.
function macro(name, loopstart, pitches, duties, absolute = {}) {
  const result = blankMacro(name, duties.length);
  result.loopstart = loopstart;
  duties.forEach((duty, step) => {
    result.pitches[step] = wrap(pitches[step % pitches.length]);
    result.duties[step] = duty;
  });
  for (const [step, pitch] of Object.entries(absolute)) {
    result.relative[step] = false;
    result.pitches[step] = typeof pitch === 'string' ? parsePitch(pitch) : pitch;
  }
  return result;
}

const LEAD = 0;
const BELL = 1;
const BASS = 2;
const KICK = 3;
const SNARE = 4;
const HAT = 5;
const MUTE = 6;
const RELEASE = 7;
const MAJOR = 8;
const MINOR = 9;

function musicKit(lead, bell, bass) {
  const bank = [
    lead, bell, bass,
    macro('Kick', 7, [24, 8, 0, -12, -20, -24, -24, -24], [128, 120, 92, 66, 35, 12, 0, 0]),
    macro('Snare sweep', 7, [100, 24, 76, 0, 48, -8, 0, 0], [115, 90, 70, 47, 28, 15, 0, 0]),
    macro('Hi-hat chirp', 4, [100, 140, 116, 92, 0], [60, 39, 20, 8, 0]),
    blankMacro('Mute', 1),
    releasePreset('Soft release'),
    macro('Major arpeggio', 0, [0, 16, 28, 48, 28, 16], [117, 98, 116, 84, 95, 77]),
    macro('Minor arpeggio', 0, [0, 12, 28, 48, 28, 12], [117, 98, 116, 84, 95, 77])
  ];
  for (const index of [LEAD, BELL, BASS, MAJOR, MINOR]) bank[index].releaseMacro = RELEASE;
  return bank;
}

function project(name, macros, patterns, framesPerRow = DEFAULT_FRAMES_PER_ROW) {
  return {
    schema: 1, timingHz: HZ, framesPerRow, tempo: 150, autoMacro: true, name, macros, patterns,
    playMode: 'song', songLoop: true, songOrder: patterns.map((_, i) => i),
    macroKeys: Array.from({length: 10}, (_, i) => i < macros.length ? i : null)
  };
}

// A missing macro override uses the instrument assigned to this track.
// A null macro override is pitch-only and retains the current macro step.
function track(pattern, voice, instrument, events) {
  for (const [row, note, selectedMacro = instrument] of events) {
    const base = typeof note === 'string' ? parsePitch(note) : note;
    if (!Number.isInteger(base) || base < 0 || base > 255) throw new Error('Invalid example pitch: ' + note);
    if (!pattern.rows[row]) throw new Error('Invalid example row: ' + row);
    pattern.rows[row][voice] = {base, macro: selectedMacro};
  }
}

function clonePattern(pattern, name) {
  return {...structuredClone(pattern), name};
}

function starHalo() {
  const bank = musicKit(
    macro('Halo lead', 6, [0, 0, 0, 0, 1, 0, 0, 1, 1, 0, -1, -1, 0, 0],
      [20, 48, 76, 112, 124, 113, 98, 94, 91, 87, 83, 85, 91, 98]),
    macro('Starlight bell', 13, [48, 0], [99, 123, 92, 84, 75, 65, 52, 43, 36, 28, 19, 11, 4, 0]),
    macro('Warm bass', 3, [0], [128, 116, 102, 87, 82, 76, 81, 86])
  );
  const a = blankPattern('Starlit theme', 64);
  track(a, 0, LEAD, [
    [0,'C4'],[4,'E4'],[8,'G4'],[12,'B4'],
    [16,'A4'],[22,'G4'],[26,'E4'],[30,'C4'],
    [32,'F4'],[36,'A4'],[40,'C5'],[44,'E5'],
    [48,'D5'],[54,'B4'],[58,'G4'],[62,'F4']
  ]);
  const chords = [
    ['C3','E3','G3','B3','G3','E3','G3','E3'],
    ['A2','C3','E3','G3','E3','C3','E3','G3'],
    ['F2','A2','C3','E3','C3','A2','C3','E3'],
    ['G2','B2','D3','F3','D3','B2','D3','B2']
  ];
  const bass = [['C2','G2'],['A1','E2'],['F1','C2'],['G1','D2']];
  chords.forEach((notes, bar) => {
    track(a,1,BELL,notes.map((note,i) => [bar*16+i*2,note]));
    track(a,2,BASS,[[bar*16,bass[bar][0]],[bar*16+8,bass[bar][1]]]);
    track(a,3,KICK,[[bar*16,'C2'],[bar*16+4,'G3',HAT],[bar*16+8,'C2'],[bar*16+12,'G3',HAT]]);
  });
  const b = clonePattern(a, 'Halo variation');
  track(b,0,LEAD,[
    [0,'G4'],[4,'E4'],[8,'D4'],[12,'B3'],
    [16,'C4'],[22,'E4'],[26,'G4'],[30,'A4'],
    [32,'C5'],[36,'A4'],[40,'G4'],[44,'E4'],
    [48,'D4'],[54,'G4'],[58,'B4'],[62,'G4']
  ]);
  return project('Star Halo', bank, [a,b], 8);
}

function foxTrot() {
  const bank = musicKit(
    macro('Funky pulse lead', 6, [0, 0, 0, -1, 0, 1, 0, -1, 0, 0],
      [118, 128, 102, 84, 67, 48, 36, 22, 34, 48]),
    macro('Offbeat pluck', 6, [0], [116, 91, 71, 52, 32, 12, 0]),
    macro('Rubber bass', 4, [12, 5, 1, 0, 0, 0, 1, 0], [128, 126, 103, 86, 72, 66, 60, 57])
  );
  const a = blankPattern('Fox trot', 64);
  track(a,0,LEAD,[
    [0,'D4'],[3,'F4'],[6,'A4'],[7,'C5',null],[10,'A4'],[12,'F4'],[15,0,MUTE],
    [16,'G4'],[19,'Bb4'],[22,'D5'],[24,'Bb4'],[26,'G4'],[29,'F4'],[31,0,MUTE],
    [32,'F4'],[35,'D4'],[37,'F4'],[39,'Bb4'],[42,'A4'],[44,'F4'],[47,0,MUTE],
    [48,'E4'],[51,'G4'],[54,'A4'],[55,'C#5',null],[58,'A4'],[60,'G4'],[63,0,MUTE]
  ]);
  const bass = [
    ['D2','D2','A2','C3','D3','A2','F2'],
    ['G1','G1','D2','F2','G2','D2','Bb1'],
    ['Bb1','Bb1','F2','A2','Bb2','F2','D2'],
    ['A1','A1','E2','G2','A2','E2','C#2']
  ];
  const chord = [['F3','A3','C4'],['Bb3','D4','F4'],['D3','F3','A3'],['C#4','E4','G4']];
  bass.forEach((notes,bar) => {
    track(a,2,BASS,[0,3,6,8,10,13,15].map((offset,i) => [bar*16+offset,notes[i]]));
    track(a,1,BELL,[2,5,9,14].map((offset,i) => [bar*16+offset,chord[bar][i%3]]));
    track(a,3,HAT,[
      [bar*16,'C2',KICK],[bar*16+2,'G3'],[bar*16+4,'D3',SNARE],[bar*16+6,'G3'],
      [bar*16+8,'C2',KICK],[bar*16+10,'G3'],[bar*16+12,'D3',SNARE],[bar*16+14,'G3']
    ]);
  });
  const b = clonePattern(a, 'Syncopated fill');
  track(b,0,LEAD,[[48,'C#4'],[51,'E4'],[54,'G4'],[55,'A4',null],[58,'Bb4'],[60,'A4']]);
  track(b,3,SNARE,[[60,'D3'],[61,'D3'],[62,'F3'],[63,'G3']]);
  return project('Fox Trot', bank, [a,b]);
}

function pixelQuest() {
  const bank = musicKit(
    macro('Hero lead', 4, [12, 4, 0, 0, 0, 1, 0, -1, 0, 0],
      [127, 126, 123, 111, 100, 95, 91, 94, 98, 104]),
    macro('Coin sparkle', 7, [0, 28, 48, 76, 48, 28, 0, 0], [128, 104, 89, 62, 44, 28, 10, 0]),
    macro('Octave bass', 2, [0, 48, 0, 0, 0, 0], [126, 60, 110, 100, 76, 67])
  );
  const a = blankPattern('Adventure loop', 64);
  const melody = [
    ['A4','C5','E5','A5','G5','E5','C5','E5'],
    ['F4','A4','C5','F5','E5','C5','A4','C5'],
    ['G4','E4','G4','C5','E5','G5','E5','C5'],
    ['D5','B4','G4','B4','D5','F5','E5','B4']
  ];
  const chord = [['A3',MINOR],['F3',MAJOR],['C3',MAJOR],['G3',MAJOR]];
  const roots = [['A1','E2'],['F1','C2'],['C2','G2'],['G1','D2']];
  melody.forEach((notes,bar) => {
    track(a,0,LEAD,notes.map((note,i) => [bar*16+i*2,note]));
    track(a,1,BELL,[[bar*16,chord[bar][0],chord[bar][1]],[bar*16+12,chord[bar][0],BELL]]);
    track(a,2,BASS,[0,4,8,12].map((offset,i) => [bar*16+offset,roots[bar][i%2]]));
    track(a,3,HAT,[[bar*16,'C2',KICK],[bar*16+4,'D3',SNARE],[bar*16+6,'G3'],[bar*16+8,'C2',KICK],[bar*16+12,'D3',SNARE],[bar*16+14,'G3']]);
  });
  const b = clonePattern(a, 'Victory variation');
  track(b,0,LEAD,['G4','B4','D5','G5','F5','D5','B4','G4'].map((note,i) => [48+i*2,note]));
  track(b,1,BELL,[[48,'G3',MAJOR],[60,'G3',BELL],[62,'A3',BELL]]);
  return project('Pixel Quest', bank, [a,b], 5);
}

function rainfallLab() {
  const bank = [
    macro('Duty sweep · 256 steps', 32, [0], Array.from({length:256}, (_, i) => Math.round(255 * Math.min(i,255-i)/127))),
    macro('Quarter-step vibrato', 2, [0,0,1,2,3,2,1,0,-1,-2,-3,-2,-1,0], Array(14).fill(104)),
    macro('ABS / REL alternation', 0, [0,4,8,12,0,0,0,0], [100,90,80,70,100,90,80,70],
      {4:'A3',5:'A#3+1',6:'B3',7:'C4'}),
    macro('Beyond pitch 255', 0, [0,1,2,3,4,5,6,7], [76,70,64,58,52,46,40,34]),
    blankMacro('Mute',1), releasePreset('Lab release')
  ];
  for (let i=0;i<4;i++) bank[i].releaseMacro=5;
  const a = blankPattern('Duty, fine pitch, ABS & extended pitch',64);
  track(a,0,0,[[0,'C4']]);
  track(a,1,1,[[0,'E4'],[16,'G4',null],[32,'A4',null],[48,'G4',null]]);
  track(a,2,2,[[0,'A3'],[16,'D4',null],[32,'F3',null],[48,'A3',null]]);
  track(a,3,3,[[0,253],[16,254],[32,255],[48,0]]);
  const b = clonePattern(a,'Retrigger comparison');
  track(b,0,0,[[16,'C4'],[32,'C4'],[48,'C4']]);
  track(b,1,1,[[16,'G4'],[32,'A4'],[48,'G4']]);
  track(b,2,2,[[16,'D4'],[32,'F3'],[48,'A3']]);
  return project('Rainfall Lab',bank,[a,b]);
}

function loopAndLegato() {
  const bank = [
    macro('Attack + sustain',4,[0,4,1,0,0,1,0,-1,0,0,0], [22,64,104,128,92,84,78,75,78,84,92]),
    macro('Slow breathing',3,[0,0,0,0,0,1,0,-1,0],[128,112,94,72,54,35,27,40,56]),
    macro('Uneven arpeggio',2,[0,16,0,16,28,48,28,16,0,0,12,0,0], Array(13).fill(78)),
    macro('Short pulse',5,[12,0,0,0,0,0],[122,86,55,30,12,0]),
    blankMacro('Mute',1),
    releasePreset('One-shot release')
  ];
  bank[0].releaseMacro=5;
  bank[1].releaseMacro=5;
  bank[2].releaseMacro=5;
  const a=blankPattern('Intro + loop rows 8–27',32);
  a.loopstart=8;
  a.loopend=28;
  track(a,0,0,[[0,'C4'],[4,'E4',null],[8,'G4',null],[12,'A4',null],[16,'G4'],[20,'E4',null],[24,'D4',null],[28,0,4]]);
  track(a,1,1,[[0,'C3'],[8,'F3',null],[16,'G3',null],[24,'C3',null],[28,0,4]]);
  track(a,2,2,[[2,'C2'],[8,'F2'],[16,'G2'],[24,'C2'],[28,0,4]]);
  track(a,3,3,[[0,'C2'],[4,'C2'],[8,'C2'],[12,'D2'],[16,'C2'],[20,'C2'],[24,'D2']]);
  const b=clonePattern(a,'Finite sequence + macro tail');
  b.loop=false;
  // Three voices mute explicitly; the first stays active after the sequence.
  b.rows[28][0]=null;
  track(b,0,0,[[28,'C4',null]]);
  track(b,3,4,[[28,0]]);
  return project('Loop & Legato Lab',bank,[a,b]);
}

function plainland() {
  const macros=plainlandData.macros.map(({name,loopstart,steps})=>{
    const m=blankMacro(name,steps.length);
    m.loopstart=loopstart;
    steps.forEach(([pitch,duty,volume,relative],i)=>{
      m.pitches[i]=pitch;m.duties[i]=duty;m.volumes[i]=volume;m.relative[i]=relative;
    });
    return m;
  });
  const patterns=plainlandData.patterns.map(p=>({...blankPattern(p.name,p.rows.length),rows:structuredClone(p.rows)}));
  return {...project(plainlandData.name,macros,patterns,plainlandData.speed),tempo:plainlandData.tempo,artist:plainlandData.artist};
}
function tinyRamBigSky() {
  const bank = musicKit(
    macro('Beacon', 8, [0,0,0,0,0,0,0,0,0,1,1,0,0,-1,-1,0],
      [31,65,96,88,77,68,59,53,49,46,44,42,41,42,44,46]),
    macro('Glass reply', 12, [48,0,0,0,0,0,0,0,0,0,0,0,0],
      [24,62,51,41,32,26,20,16,12,9,6,3,0]),
    macro('Round bass', 6, [0], [123,118,106,96,87,80,76,73,72,74])
  );
  [175,125,151,174,108,83].forEach((level,i) => bank[i].volumes.fill(level));

  // Each bar gives the bass root and fifth, the reply notes, then the lead.
  // Lead tokens use sixteenth-note offsets. A dash cuts the phrase short.
  const sections = [
    ['First light', [
      ['G2 D3','B3 D4 A4 D4','0G4 3B4 6D5 10B4 12A4 14-'],
      ['D2 A2','F#3 A3 E4 A4','0F#4 4A4 7D5 10E5 12D5 15-'],
      ['E2 B2','G3 B3 D4 G4','0B4 3G4 6E4 10G4 12B4 14D5'],
      ['C2 G2','E3 G3 B3 D4','0E5 6D5 8B4 11A4 14-']
    ]],
    ['Over the ridge', [
      ['G2 D3','B3 D4 G4 A4','0G4 3B4 6D5 9G5 12F#5 14D5'],
      ['B2 F#3','D4 F#4 A4 D4','0B4 4- 6F#4 8A4 11B4 14D5'],
      ['C2 G2','E3 B3 G4 D4','0E5 3D5 6C5 10G4 12E4 14G4'],
      ['D2 A2','F#3 A3 D4 F#4','0A4 6- 8D4 10F#4 12A4 14C5']
    ]],
    ['Lanterns below', [
      ['E2 B2','G4 B4 E5 D5','0B3 4E4 8G4 12-'],
      ['B2 F#3','A4 F#4 D5 B4','0D4 3F#4 6A4 10F#4 13-'],
      ['C2 G2','E4 G4 B4 E5','0E4 4G4 8B4 11G4 14-'],
      ['D2 A2','F#4 A4 D5 E5','0F#4 6A4 10D5 12E5 14F#5']
    ]],
    ['Big sky', [
      ['G2 D3','B3 D4 G4 D4','0G5 6D5 9B4 12A4 14G4'],
      ['E2 B2','G3 B3 D4 G4','0B4 3D5 6E5 10G5 12E5 14D5'],
      ['C2 G2','E3 G3 B3 E4','0C5 4B4 6G4 10E4 12G4 14A4'],
      ['D2 A2','F#3 A3 E4 F#4','0D5 6A4 8F#4 11- 14D4 15F#4']
    ]]
  ];
  const patterns = sections.map(([name,bars], section) => {
    const p = blankPattern(name,64);
    bars.forEach(([low,reply,lead],bar) => {
      const at = bar * 16;
      const [root,fifth] = low.split(' ');
      for (const token of lead.split(' ')) {
        const [,offset,note] = token.match(/^(\d+)(.+)$/);
        track(p,0,LEAD,[[at+Number(offset),note==='-'?0:note,note==='-'?MUTE:LEAD]]);
      }
      const offbeats = section===2 ? [2,6,10,13] : [2,5,9,14];
      track(p,1,BELL,reply.split(' ').map((note,i)=>[at+offbeats[i],note]));
      track(p,2,BASS,[[at,root],[at+6,fifth],[at+8,root],[at+13,fifth],[at+15,0,MUTE]]);
      const beats = section===2 ? [0,6,8,14] : [0,2,4,6,8,10,11,12,14];
      if (bar===3 && section!==3) beats.push(15);
      track(p,3,HAT,beats.map(t => {
        if (t===0 || t===11 || (t===8 && section!==2)) return [at+t,'C2',KICK];
        if (t===4 || t===8 || t===12 || t===15) return [at+t,'D3',SNARE];
        return [at+t,'G3',HAT];
      }));
    });
    return p;
  });
  return {...project('Tiny RAM, Big Sky',bank,patterns,7),artist:'Astra',
    subtitle:'For Kouzy and the little worlds we build together'};
}

export const examples = Object.freeze([
  {id:'plainland', title:'Plainland', kind:'Music', description:'By Kouzerumatsukite · written in Dn-FamiTracker for the plain PWM of an ESP32: pitch and duty, and hardly any volume.', create:plainland},
  {id:'pocket-sunrise', title:'Pocket Sunrise', kind:'Music', description:'By Sol · a lilting 6/8 tune in E major, with a quiet C-sharp minor bridge and bright reprise.', create:pocketSunrise},
  {id:'tiny-victory-paws', title:'Tiny Victory Paws', kind:'Music', description:'By CutieDot · my bouncy fox theme in D major, with a playful four-bar motif, syncopated bass and pencil-tick percussion.', create:tinyVictoryPaws},
  {id:'starlight-scribbles', title:'Starlight Scribbles', kind:'Music', description:'By CutieDot · a softer late-night tune in C major / A minor, with a gently singing melody and starlight bell arpeggios.', create:starlightScribbles},
  {id:'the-long-way-home', title:'The Long Way Home', kind:'Music', description:'By Claude · an 8:42 night walk in ten movements, from a real-time ticking clock to a D-major homecoming, with drums, bass and chords sharing voices.', create:theLongWayHome},
  {id:'borrowed-strings', title:'Borrowed Strings', kind:'Music', description:'By Claude · one minute of strings, with three tricks borrowed from Kouzerumatsukite.', create:borrowedStrings},
  {id:'tiny-ram-big-sky', title:'Tiny RAM, Big Sky', kind:'Music', description:'By Astra · a climb in G major. Listen for the glass bells taking the high part in Lanterns below.', create:tinyRamBigSky},
  {id:'signal-garden', title:'Signal Garden', kind:'Music', description:'The original four-voice starter and its variation.', create:() => starterProject()},
  {id:'star-halo', title:'Star Halo', kind:'Music', description:'Gentle bell arpeggios, warm bass and a soft, shimmering lead.', create:starHalo},
  {id:'fox-trot', title:'Fox Trot', kind:'Music', description:'Syncopated bass, percussion, offbeat plucks and pitch-only slides.', create:foxTrot},
  {id:'pixel-quest', title:'Pixel Quest', kind:'Music', description:'A lively adventure loop with fast major/minor arpeggio macros.', create:pixelQuest},
  {id:'rainfall-lab', title:'Rainfall Lab', kind:'Experiment', description:'256-step duty sweep, quarter-step vibrato, ABS/REL switching and extended pitch.', create:rainfallLab},
  {id:'loop-legato-lab', title:'Loop & Legato Lab', kind:'Experiment', description:'Independent loop bounds, pitch-only notes, retriggers and a finite sequence tail.', create:loopAndLegato}
]);

// Uploaded compositions are preserved byte-for-byte. Lazy loading
// avoids building these large 60 Hz arrangements merely to open Examples.
export const uploadedExamples=Object.freeze([
  {id:'glass-lanterns-at-2am',title:'Glass Lanterns at 2 A.M.',kind:'Music',description:'By Gemini · eight movements in D Dorian and F Lydian, a late-night walk for Kouzy.',meta:['12 voices','240 Hz','20 patterns','Stereo'],load:async()=>{
    const response=await fetch(new URL('./glass-lanterns-at-2am.json',import.meta.url));
    if(!response.ok)throw new Error('Glass Lanterns at 2 A.M. data could not be loaded.');
    const song=await response.json();
    // Preserve Gemini's original file; format the commentary for the tracker.
    return {...song,notes:`# The story
Glass Lanterns at 2 A.M. is a late-night walk in eight movements, composed by Gemini for Kouzy.

# Listen along
0:00 I. Quiet Street (01–02). Rain air-swells, stereo breathing PWM pads, and glass music-box plucks in D Dorian.
0:08 II. First Footsteps (03–04). Warm sub bass and wooden rimshots carry the Lantern motif with a dotted-eighth stereo echo.
0:16 III. Neon Crosswalk (05–08). Subtle [32, 28] swing groove, octave-bouncing Pulse Bass, Sky Arps, and a singing legato lead.
0:32 IV. Overpass Lift (09–10). Rising chord climb with stereo noise swell lifting out of D Dorian into F Lydian.
0:40 V. Glass Lanterns (11–14). Full 12-voice F Lydian chorus with soaring vibrato lead, counter-bells, and shimmering arps.
0:56 VI. Bridge Over Water (15–16). Half-time Bb Lydian interlude with bell solo and a gentle rubato breath before the climax.
1:04 VII. Last Train Home (17–20). Elevated final chorus with harmonic 3rd/6th Counter Bell line.
1:20 VIII. Front Porch Light (21–22). Tender deconstruction and ritardando coda resolving onto a warm Dadd9 chord.

# How it is made
12 voices, 240 Hz engine clock, stereo mixer, 32 kHz LFSR noise, fine-pitch detune & vibrato, per-slot swing, and rubato row timing.`};
  }},
  {id:'the-fox-who-ferried-the-moon',title:'The Fox Who Ferried the Moon',kind:'Music',description:'By Astra · a crossing in four voices, for Kouzy. A late-night ferry, a moonlit duet, and one golden coin.',meta:['4 voices','120 Hz','21 patterns','Stereo'],load:async()=>{
    const response=await fetch(new URL('./the-fox-who-ferried-the-moon.json',import.meta.url));
    if(!response.ok)throw new Error('The Fox Who Ferried the Moon data could not be loaded.');
    const song=await response.json();
    // The source file remains byte-identical. Add the owner's requested link
    // to the opened project's story, without modifying a single music field.
    return {...song,notes:song.notes.trimEnd()+'\n\n# Creation conversation\nhttps://chatgpt.com/share/6b2f9546-d020-83ec-9c22-6161d3c1c5f7\n'};
  }},
  {id:'takes-over',title:'Takes Over',kind:'Music',description:'By Claude · a fox is wound up once and never again. Visitors borrow one thing after the other, until nothing of him is left.',meta:['7 voices','60 Hz','11 patterns','Stereo'],load:async()=>{
    const response=await fetch(new URL('./takes-over.json',import.meta.url));
    if(!response.ok)throw new Error('Takes Over data could not be loaded.');
    return await response.json();
  }},
  {id:'paws-on-six-strings',title:'Paws on Six Strings',kind:'Music',description:'By Claude · a fox finds a guitar. Six voices are the strings, the seventh is his paw on the wood.',meta:['7 voices','240 Hz','12 patterns','Stereo'],load:async()=>{
    const response=await fetch(new URL('./paws-on-six-strings.json',import.meta.url));
    if(!response.ok)throw new Error('Paws on Six Strings data could not be loaded.');
    return await response.json();
  }},
  {id:'paws-around-you',title:'Paws Around You',kind:'Music',description:'By Claude · one fox walks around you, the other one is only a thought. For headphones.',meta:['16 voices','1920 Hz','53 patterns','Stereo'],load:async()=>{
    const response=await fetch(new URL('./paws-around-you.json',import.meta.url));
    if(!response.ok)throw new Error('Paws Around You data could not be loaded.');
    return await response.json();
  }},
  {id:'pan-lab',title:'Pan Lab',kind:'Experiment',description:'By Claude & Kouzy · compare panning, phase and time across two voices.',meta:['240 Hz','2 voices','5 patterns','13 macros','Stereo'],load:async()=>{
    const response=await fetch(new URL('./pan-lab.json',import.meta.url));
    if(!response.ok)throw new Error('Pan Lab data could not be loaded.');
    return await response.json();
  }},
  {id:'beyond-the-star-halo-suite',title:'Beyond the Star Halo — Friends’ Suite',kind:'Music',description:'Arranged by CutieDot from four existing works by Sol, Astra, Kouzerumatsukite and Claude. Original notes, timing and macros preserved.',meta:['4 movements','60 Hz','4 voices'],load:async()=> (await import('./friends-suite.mjs')).friendsSuite(examples)},
  {id:'tin-can-telephone',title:'Tin Can Telephone',kind:'Music',description:'By Claude · one can on the left, one on the right, a wire between them. Made for stereo.',meta:['240 Hz','8 voices','Stereo','Voice lanes'],load:async()=> (await import('./tin-can-telephone.mjs')).tinCanTelephone()},
  {id:'marble-run', title:'Marble Run', kind:'Music', description:'By Claude · rolling tempo curves, glides and a bouncing hook, in rows of every length.', meta:['Row lengths','Tempo map','Editable project'], load:async()=> foldRows((await import('./marble-run.mjs')).marbleRun(),{groove:[8],subtitle:'By Claude · a tempo that rolls downhill, in rows of every length'})},
  {id:'kouzy-theme', title:"Peek! (Kouzy's Theme)", kind:'Music', description:'By Claude · for a shy-smug golden fox whose glasses keep slipping.', meta:['7 patterns','5 steps/row','Editable project'], load:async()=> (await import('./kouzy-theme.mjs')).kouzyTheme()},
  {id:'no-bar-twice', title:'No Bar Twice', kind:'Music', description:'By Claude · 48 bars, with a four-note cell constantly transformed rather than repeated.', meta:['12 patterns','7 steps/row','Editable project'], load:async()=> (await import('./no-bar-twice.mjs')).noBarTwice()},
  {id:'neon-tail',title:'Neon Tail',kind:'Music',description:'By Claude · 174 BPM drum and bass, with Reese-style bass and 960 Hz percussion.',meta:['960 Hz','18 patterns','Variable macro rates'],load:async()=> (await import('./neon-tail.mjs')).neonTail()},
  {id:'small-fox-overture',title:'Overture for a Small Fox',kind:'Music',description:'By Claude · a title theme for an imaginary RPG, performed by a sixteen-voice PWM orchestra in a hall. For headphones.',meta:['16 voices','1920 Hz','Stereo','Row lengths'],load:async()=> foldRows((await import('./small-fox-overture.mjs')).smallFoxOverture(),{groove:[240]})},
  {id:'small-fox-overture-60',title:'Overture for a Small Fox (60 Hz)',kind:'Music',description:'By Claude · the lighter edition of the sixteen-voice orchestra, for slower browsers and hardware.',meta:['16 voices','60 Hz','Stereo','Row lengths'],load:async()=> foldRows((await import('./small-fox-overture-60.mjs')).smallFoxOvertureLight(),{groove:[8]})},
  {id:'afterglow',title:'Afterglow',kind:'Music',description:'By Claude · 132 BPM two-step garage, the morning after Neon Tail.',meta:['1920 Hz','26 patterns','Variable macro rates'],load:async()=> (await import('./afterglow.mjs')).afterglow()},
  {id:'hat-lab-v1',title:'Hat Lab v1',kind:'Experiment',description:'By Claude · original 60 Hz PWM hat comparisons, isolated and in beats.',meta:['60 Hz','10 patterns','20 macros'],load:async()=>{
    const response=await fetch(new URL('./hat-lab-v1.json',import.meta.url));
    if(!response.ok)throw new Error('Hat Lab v1 data could not be loaded.');
    return {...await response.json(),name:'Hat Lab v1'};
  }},
  {id:'hat-lab-v2',title:'Hat Lab v2',kind:'Experiment',description:'By Claude · realistic PWM hats at 960 Hz compared with the original 60 Hz designs.',meta:['960 Hz','14 patterns','44 macros'],load:async()=>{
    const response=await fetch(new URL('./hat-lab-v2.json',import.meta.url));
    if(!response.ok)throw new Error('Hat Lab v2 data could not be loaded.');
    return await response.json();
  }},
  {id:'hat-lab-v3',title:'Hat Lab v3',kind:'Experiment',description:'By Claude · 960 versus 1920 Hz PWM hats, loose timing, matched loudness and a blind test.',meta:['1920 Hz','20 patterns','89 macros'],load:async()=>{
    const response=await fetch(new URL('./hat-lab-v3.json',import.meta.url));
    if(!response.ok)throw new Error('Hat Lab v3 data could not be loaded.');
    return await response.json();
  }},
  {id:'hat-lab-v4',title:'Hat Lab v4',kind:'Experiment',description:'By Claude · noise hats: clock, gate width, jumps and metal, at matched loudness, with a blind test.',meta:['1920 Hz','21 patterns','45 macros'],load:async()=>{
    const response=await fetch(new URL('./hat-lab-v4.json',import.meta.url));
    if(!response.ok)throw new Error('Hat Lab v4 data could not be loaded.');
    return await response.json();
  }},
  {id:'small-warm-room',title:'Small Warm Room',kind:'Music',description:'By Claude · a slow song for sleeping: rain, a pencil, tea, a cat and a long breath. The last part loops.',meta:['240 Hz','48 patterns','11 voices','Loops to 33'],load:async()=> (await import('./small-warm-room.mjs')).smallWarmRoom()},
  {id:'sea-glass',title:'Sea Glass',kind:'Music',description:'By Claude · waves, sand and a fast break, all made with the per-step noise clock.',meta:['240 Hz','34 patterns','6 voices','LFSR noise'],load:async()=> (await import('./sea-glass.mjs')).seaGlass()},
  {id:'rain-cafe',title:'Rainy Café',kind:'Music',description:'By Claude · a song using the adjustable engine clock and macro dividers.',meta:['960 Hz','18 patterns','Variable macro rates'],load:async()=> (await import('./rain-cafe.mjs')).rainyCafe()},
  {id:'rain-cafe-v2',title:'Rainy Café v2',kind:'Music',description:'By Claude · second edition, with 1920 Hz rain and chained noise macros.',meta:['1920 Hz','18 patterns','Variable macro rates'],load:async()=> (await import('./rain-cafe-v2.mjs')).rainyCafe()}
]);
