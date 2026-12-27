import assert from 'node:assert/strict';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {synthHeader,SYNTH_RATE} from '../dist/esp32synth-export.mjs';
import {blankMacro,blankPattern,starterProject,resizeProjectVoices,projectFromJSON,transportTimeline,engineHz} from '../dist/engine.mjs';
import {packSong} from '../dist/song-data.mjs';
import {sampleBoundary} from '../dist/audio-buffer.mjs';
execFileSync(process.execPath,[new URL('../tools/update-esp32synth-core.mjs',import.meta.url).pathname,'--check']);
const p=resizeProjectVoices(starterProject(false),2),a=blankMacro('tone',8),b=blankMacro('noise',8);
a.pitches.fill(0);a.duties.fill(128);a.volumes.fill(200);a.rate=.5;a.resetPhase=true;
b.pitches.fill(0);b.duties.fill(175);b.volumes.fill(180);b.noiseFreq=Array(256).fill(90);b.rate=.25;
p.macros=[a,b];p.patterns=[blankPattern('A',4,2),blankPattern('B',3,2)];
p.patterns[0].rows[0]=[{base:144,macro:0,volume:15},{base:96,macro:1,volume:9}];
p.patterns[1].rows[1][0]={base:152,macro:null};p.patterns[1].frames=[3,null,7];
Object.assign(p,{name:'Test "quotes" \\ \\n */',songOrder:[0,1,0],songLoop:true,playMode:'pattern',groove:[2,5,3],framesPerRow:2,tempo:137,timingHz:120.123,mixer:[{pan:-127,volume:77},{pan:127,volume:60}]});
const input=projectFromJSON(p),before=JSON.stringify(input),out=synthHeader(input),once={...input,songLoop:false,playMode:'song'};
assert.equal(JSON.stringify(input),before);assert.equal(out.ticks,transportTimeline(once).ticks);assert.equal(out.frames,sampleBoundary(out.ticks,SYNTH_RATE,engineHz(once)));assert.equal(out.packedBytes,packSong(once,2).size);
const dir=mkdtempSync(join(tmpdir(),'tracker-synth-'));
try{
 writeFileSync(join(dir,'song.h'),out.text);
 // Compile the exported header with the actual API signatures checked against
 // ESP32Synth 2.6.1. A host harness supplies callbacks, not the library itself.
 writeFileSync(join(dir,'ESP32Synth.h'),`#pragma once
#include <stdint.h>
#define MAX_VOICES 80
#define MAX_BUSES 4
struct Voice {};
class ESP32Synth {
public:
  int32_t rate = 48000; bool active = false; uint16_t index = 0; uint8_t bus = 0;
  int32_t getSampleRate() {return rate;}
  bool isVoiceActive(uint16_t) {return active;}
  void setVoiceBus(uint16_t v,uint8_t b) {index=v;bus=b;}
  void setEnv(uint16_t,uint16_t,uint16_t,uint8_t,uint16_t) {}
  void setSmoothEnv(uint16_t,bool) {}
#if SYNTH_STEREO
  using Callback=void(*)(Voice*,int32_t*,int32_t*,int,int32_t,int32_t);
  Callback callback=nullptr;
  void setCustomStereoWave(uint16_t,Callback cb) {callback=cb;}
#else
  using Callback=void(*)(Voice*,int32_t*,int,int32_t,int32_t);
  Callback callback=nullptr;
  void setCustomWave(uint16_t,Callback cb) {callback=cb;}
#endif
  void noteOn(uint16_t,uint32_t,uint16_t) {active=true;}
};
`);
 writeFileSync(join(dir,'test.cpp'),`#include <assert.h>
#include <algorithm>
#include <vector>
#include "song.h"
int main(){
  static_assert(MAX_VOICES==80,"library macro must not be changed");
  namespace T=MacroTrackerSong;
  ESP32Synth synth;
  synth.rate=44100;assert(!T::attach(synth));synth.rate=48000;
  assert(!T::attach(synth,80));assert(!T::attach(synth,0,4));
  synth.active=true;assert(!T::attach(synth));synth.active=false;
  assert(T::attach(synth,3,1));assert(synth.active&&synth.index==3&&synth.bus==1&&synth.callback);assert(!T::attach(synth));
  T::Player ref;T::player_start(&ref,&T::song,48000,1,100);
  int32_t reference[2][480];uint64_t pos=0;bool audible=false,different=false;
  const int lengths[]={1,7,31,255,480,711,1024,17};int nblocks=0;
  while(pos<T::song_frames+1100){
    int n=lengths[(nblocks++)%8];std::vector<int32_t> l(n,17),r(n,-11);
#if SYNTH_STEREO
    synth.callback(nullptr,l.data(),r.data(),n,0,0);
#else
    synth.callback(nullptr,l.data(),n,0,0);
#endif
    for(int off=0;off<n;){
      int amount=(int)std::min<uint64_t>(std::min(480,n-off),pos<T::song_frames?T::song_frames-pos:0);
      if(!amount){for(int j=off;j<n;j++){assert(l[j]==17);assert(r[j]==-11);}pos+=n-off;break;}
      T::player_render(&ref,reference,amount);
      for(int j=0;j<amount;j++){
        int32_t expectedL=reference[0][j]/2048,expectedR=reference[1][j]/2048;
        audible|=expectedL!=0||expectedR!=0;different|=expectedL!=expectedR;
#if SYNTH_STEREO
        assert(l[off+j]==17+expectedL);assert(r[off+j]==-11+expectedR);
#else
        assert(l[off+j]==17+((int64_t)reference[0][j]+reference[1][j])/4096);
#endif
      }
      off+=amount;pos+=amount;
    }
  }
  assert(audible&&different);assert(ref.tick==${out.ticks});assert(T::remaining==0);
}`);
 for(const stereo of [0,1]){
   const binary=join(dir,'check-'+stereo);
   execFileSync('g++',['-std=gnu++17','-O2','-Wall','-Wextra','-Werror','-fsanitize=undefined','-fno-sanitize-recover=all','-DSYNTH_STEREO='+stereo,'-I'+dir,join(dir,'test.cpp'),'-o',binary],{stdio:'inherit'});
   execFileSync(binary,[],{stdio:'inherit'});
 }
}finally{rmSync(dir,{recursive:true,force:true});}
console.log('PASS: packed export, exact fractional song length, native stereo/mono samples and additive variable blocks, one-shot silence, API guards, unchanged project');
