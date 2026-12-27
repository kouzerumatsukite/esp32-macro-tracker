// Bundle the MIT portable player verbatim (apart from namespacing macros and
// removing platform attributes) into the standalone browser export template.
import {readFileSync,writeFileSync} from 'node:fs';
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const header=read('esp8266/src/player.h').replace(/^[\s\S]*?(?=#define MAX_VOICES)/,'#define FLASH\n#define HOT\n').replace(/#ifndef STEREO[\s\S]*?\n#endif\n#define FULL_SCALE/,'#define SIDES 2u\n#define FULL_SCALE');
// C++ forbids jumping over an initialized local. Give that local a scope;
// the original C flow and generated machine logic are otherwise unchanged.
const source=read('esp8266/src/player.c').replace(/^#include "player.h"\n/,'')
  .replace('  uint32_t n = c->low;','  { uint32_t n = c->low;').replace('\ndone:','\n  }\ndone:');
const names=['FLASH','HOT','MAX_VOICES','PITCH_MIN','PITCH_MAX','AUDIO_BLOCK','SIDES','FULL_SCALE','height'];
const rename=s=>s.replace(new RegExp('\\b('+names.join('|')+')\\b','g'),m=>'MT_'+m);
const core='/*\n'+read('LICENSE')+'*/\n'+rename(header+'\n'+source)+'\n'+names.map(n=>'#undef MT_'+n).join('\n')+'\n';
const content='// Generated from the portable player. Run node tools/update-esp32synth-core.mjs.\nexport const playerCore = '+JSON.stringify(core)+';\n';
const at=new URL('../dist/esp32synth-core.mjs',import.meta.url);
if(process.argv.includes('--check')) {if(readFileSync(at,'utf8')!==content)throw Error('ESP32Synth export core is stale; regenerate it.');}
else writeFileSync(at,content);
