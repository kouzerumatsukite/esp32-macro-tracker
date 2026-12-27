// ESP32Synth is an optional external dependency of the resulting sketch, not
// the tracker. Its custom-wave API keeps the packed native macro semantics,
// including noise gating and sample-accurate timing, instead of approximating
// them with its differently timed Instrument sequences.
import {playerCore} from './esp32synth-core.mjs';
import {packSong,songNumbers,chipName} from './song-data.mjs';
import {MIN_EFFECTIVE_PITCH,MAX_EFFECTIVE_PITCH,engineHz,noiseFrequency,transportTimeline} from './engine.mjs';
import {sampleBoundary} from './audio-buffer.mjs';
export const SYNTH_RATE=48000;
export const SYNTH_REVISION='e9df78308008922310b09f0c308d986884ee1021';
const dump=(rows,per=10)=>Array.from({length:Math.ceil(rows.length/per)},(_,i)=>'  '+rows.slice(i*per,(i+1)*per).join(', ')).join(',\n');
const u=n=>`${n>>>0}u`;
function pitchTable(){return Array.from({length:MAX_EFFECTIVE_PITCH-MIN_EFFECTIVE_PITCH+1},(_,i)=>{
  const inc=Math.round(32.7032*2**((i+MIN_EFFECTIVE_PITCH)/48)/SYNTH_RATE*2**32);
  const shift=16-Math.clz32(inc),recip=Math.floor(2**30/(inc>>>shift));
  return `{${u(inc)}, ${u(recip|shift<<16)}}`;
});}
const cstr=s=>'"'+chipName(s).replace(/["\\]/g,x=>'\\'+x)+'"';
export function synthHeader(project){
  const p=packSong({...project,playMode:'song',songLoop:false},2),n=songNumbers(p);
  const ticks=transportTimeline({...p.song,playMode:'song',songLoop:false}).ticks;
  const frames=sampleBoundary(ticks,SYNTH_RATE,engineHz(p.song));
  const addr=at=>at===null?'nullptr':`song_words + ${at}u`;
  const fields=[cstr(p.song.name),...[p.bytesAt,p.macrosAt,p.patternsAt,p.orderAt].map(addr),p.curvesAt,p.notesAt,n.orders,n.voices,n.hzMilli,n.framesPerRow,n.tempo,n.seconds,p.level.unit,addr(p.grooveAt),p.grooveSize,'song_words',addr(p.slotGroovesAt),addr(p.mixAt),Number(p.wide)];
  const prefix=`#pragma once\n#include <stdint.h>\n#include <ESP32Synth.h>\n\n/* Macro Tracker song source for ESP32Synth 2.6.1 (API checked at ${SYNTH_REVISION}).\n   https://github.com/danilogcrf2-oss/ESP32Synth\n   Include this header in ONE sketch translation unit. One song source per header.\n   Configure an audio output at 48000 Hz and attach after successful synth.begin().\n   Example (classic ESP32, external I2S DAC; change pins to match your board):\n     ESP32Synth synth;\n     void setup() {\n       if (synth.begin(4, 15, 2, I2S_32BIT))\n         MacroTrackerSong::attach(synth, 0, 0);\n     }\n     void loop() { delay(100); }\n   The reserved synth voice plays the entire arrangement once, then contributes\n   silence. Its bus can use ESP32Synth effects and other synth voices can play.\n   The tracker owns the internal oscillator/envelope/pan; this is a custom-wave\n   source, not a conversion to ESP32Synth Instrument macros. No library source\n   is included. The portable tracker player below is MIT licensed.\n*/\nnamespace MacroTrackerSong {\n`;
  const data=`\nconst PitchStep pitch_steps[] = {\n${dump(pitchTable(),6)}\n};\nconst uint32_t noise_steps[] = {\n${dump(Array.from({length:257},(_,i)=>u(Math.round(noiseFrequency(i)/SYNTH_RATE*2**32))))}\n};\nstatic const uint32_t song_words[] = {\n${dump(p.words.map(u))}\n};\nstatic const Song song = {${fields.join(', ')}};\nstatic constexpr uint64_t song_frames = ${frames}ULL;\n`;
  const adapter=`\n// Q26 tracker audio -> signed Q15 synth mix, before the library bus FX.\nstatic Player player;\nstatic int32_t block[2][480];\nstatic uint64_t remaining;\nstatic bool attached = false;\nstatic inline int32_t add_sample(int32_t a, int32_t b) {\n  const int64_t sum = (int64_t)a + b;\n  return sum > INT32_MAX ? INT32_MAX : sum < INT32_MIN ? INT32_MIN : (int32_t)sum;\n}\nstatic void render(int32_t* left, int32_t* right, int samples) {\n  while (samples > 0 && remaining) {\n    uint32_t n = samples < 480 ? (uint32_t)samples : 480u;\n    if (remaining < n) n = (uint32_t)remaining;\n    player_render(&player, block, n);\n    for (uint32_t i=0; i<n; ++i) {\n      if (right) {\n        left[i] = add_sample(left[i], block[0][i] / 2048);\n        right[i] = add_sample(right[i], block[1][i] / 2048);\n      } else {\n        left[i] = add_sample(left[i], (int32_t)(((int64_t)block[0][i]+block[1][i])/4096));\n      }\n    }\n    left += n; if (right) right += n; samples -= (int)n; remaining -= n;\n  }\n}\n#if SYNTH_STEREO\nstatic void wave(::Voice*, int32_t* l, int32_t* r, int n, int32_t, int32_t) { render(l,r,n); }\n#else\nstatic void wave(::Voice*, int32_t* mix, int n, int32_t, int32_t) { render(mix,nullptr,n); }\n#endif\n// Call once from setup, on an unused voice, after configuring audio output.\n// Refuse mismatched clocks instead of playing out of tune.\ninline bool attach(ESP32Synth& synth, uint16_t voice = 0, uint8_t bus = 0) {\n  if (attached || synth.getSampleRate() != 48000 || voice >= MAX_VOICES || bus >= MAX_BUSES || synth.isVoiceActive(voice)) return false;\n  player_start(&player, &song, 48000u, 1u, 100u);\n  remaining = song_frames;\n  attached = true;\n  synth.setVoiceBus(voice, bus);\n  synth.setEnv(voice, 0, 0, 255, 0);\n  synth.setSmoothEnv(voice, false);\n#if SYNTH_STEREO\n  synth.setCustomStereoWave(voice, wave);\n#else\n  synth.setCustomWave(voice, wave);\n#endif\n  // This source handles its own envelope and frequency from packed events.\n  synth.noteOn(voice, 10000, 255);\n  return true;\n}\n} // namespace MacroTrackerSong\n`;
  return {text:prefix+playerCore+data+adapter,frames,ticks,packedBytes:p.size};
}
