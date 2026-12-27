import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync,spawnSync} from 'node:child_process';
import {mkdtempSync,writeFileSync,readFileSync,existsSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {starterProject,blankMacro} from '../dist/engine.mjs';
import {songFile} from '../dist/song-data.mjs';
import {openLibraryBuilder,LIBRARY_SIZE,LIBRARY_START,SONG_LIMIT} from '../dist/library-image.mjs';
import {songsToC} from '../esp8266/tools/songs-to-c.mjs';
test('Empty firmware contains zero song records',()=>{
 const {out,packed}=songsToC([],2);assert.equal(packed.length,0);assert.match(out,/song_count = 0;/);assert.doesNotMatch(out,/static const uint32_t data_/);
});
test('Custom LittleFS image builder and actual ESP32 read-only file loader agree',async()=>{
 const dir=mkdtempSync(join(tmpdir(),'tracker-library-'));
 try{
  const cc=process.env.CC??'gcc',src='esp8266/src';
  const flags=['-O1','-g','-fsanitize=undefined','-fno-sanitize-recover','-std=gnu11','-I'+src,'-DLFS_NO_MALLOC','-DLFS_NO_DEBUG','-DLFS_NO_WARN','-DLFS_NO_ERROR'];
  const lfs=[src+'/littlefs/lfs.c',src+'/littlefs/lfs_util.c'];
  const exe=join(dir,'build');
  execFileSync(cc,[...flags,'tools/library-image.c','tools/library-image-main.c',src+'/esptb.c',...lfs,'-o',exe]);
  const fixtures=Array.from({length:3},(_,i)=>{const p=starterProject(false);p.name='Silent fixture '+i;p.macros=[blankMacro('Silent',i===2?5000:2)];return songFile(p);});
  const paths=fixtures.map((b,i)=>{const p=join(dir,i+'.esptb');writeFileSync(p,b);return p;});
  const imagePath=join(dir,'image.bin');execFileSync(exe,[imagePath,...paths]);
  const image=readFileSync(imagePath);assert.equal(image.length,LIBRARY_SIZE);
  assert.equal(image.subarray(8,16).toString(),'littlefs');
  // Same exact generated image on all six family configurations, including
  // their individual SRAM limits and stereo/mono mixer metadata.
  for(const [chip,stereo,dac] of [['classic',1,0],['C3',0,0],['S3',1,0],['C6',0,1],['H2',0,0],['S2',0,1]]){
   const reader=join(dir,'reader-'+chip);
   execFileSync(cc,[...flags,'-DESP32=1','-DTRACKER_LIBRARY_ONLY=1','-DSTEREO='+stereo,'-DOUTPUT_DAC='+dac,...(chip==='classic'?[]:['-DCHIP_'+chip+'=1','-DREGISTER_TEST=1']),'-Iesp32/src','-Wno-int-to-pointer-cast','esp8266/tests/files.c',src+'/files.c',src+'/esptb.c',...lfs,'-o',reader]);
   const loaded=JSON.parse(execFileSync(reader,['4096',String(LIBRARY_START)],{encoding:'utf8',env:{...process.env,TEST_LIBRARY_IMAGE:imagePath}}));
   assert.equal(loaded.erased,0,chip);assert.equal(loaded.written,0,chip);
   assert.deepEqual(loaded.songs.map(x=>x.name),['Silent fixture 2','Silent fixture 1','Silent fixture 0'],chip);
  }
  const wrong=fixtures[0].slice();wrong[0]=0;
  const damaged=join(dir,'bad.esptb');writeFileSync(damaged,wrong);
  assert.notEqual(spawnSync(exe,[join(dir,'bad.bin'),damaged]).status,0);
  assert.notEqual(spawnSync(exe,[join(dir,'empty.bin')]).status,0);
  const huge=join(dir,'huge.esptb');writeFileSync(huge,new Uint8Array(SONG_LIMIT+4));
  assert.notEqual(spawnSync(exe,[join(dir,'huge.bin'),huge]).status,0);
  const full=spawnSync(exe,[join(dir,'too-many.bin'),...Array(257).fill(paths[0])]);assert.notEqual(full.status,0);
  // Validate exact geometry and refusal paths of offline installer with no serial device.
  const backup=join(dir,'backup.bin'),blank=Buffer.alloc(0x400000,255);
  readFileSync('esp32/boot/partitions.bin').copy(blank,0x8000);writeFileSync(backup,blank);
  execFileSync('python3',['-c',`import runpy,sys
m=runpy.run_path('tools/install-library.py'); f=m['check_backup']; b=open(sys.argv[1],'rb').read(); i=open(sys.argv[2],'rb').read(); s=m['START']
assert f(b,i)
assert f(b[:s]+i,i)==False
for bad in (b[:0x8000]+bytes([0])+b[0x8001:], b[:s]+bytes([0])+b[s+1:]):
 try: f(bad,i)
 except ValueError: pass
 else: raise AssertionError('unsafe backup accepted')
assert f(b[:s]+bytes(len(i)),i,bytes(len(i)))
for chip,id in m['CHIPS'].items():
 image=bytearray(b); boot=0x1000 if chip in ('esp32','esp32s2') else 0
 for at in (boot,0x10000):
  image[at]=0xe9;image[at+12:at+14]=id.to_bytes(2,'little')
 m['check_firmware_chip'](image,chip)
 image[0x10000+12]^=1
 try: m['check_firmware_chip'](image,chip)
 except ValueError: pass
 else: raise AssertionError('wrong chip accepted')
 if chip=='esp32': continue
 good=f'Flags: 0x0 (0b0)\\nFlash Encryption: Disabled\\nChip ID: {id}\\n'
 m['check_security'](good,chip)
 for bad in ('',good.replace('0x0','0x1'),good.replace('0x0','0x4'),good.replace('Disabled','Enabled')):
  try: m['check_security'](bad,chip)
  except ValueError: pass
  else: raise AssertionError('unsafe security response accepted')
`,backup,imagePath]);
  if(existsSync('dist/library-image.wasm')){
   const builder=await openLibraryBuilder(readFileSync('dist/library-image.wasm'));
   for(const song of fixtures)builder.append(song);
   assert.deepEqual(Buffer.from(builder.finish()),image,'WASM output differs from native LittleFS builder');
  }else console.log('WASM artifact absent locally; CI builds it before this test.');
 }finally{rmSync(dir,{recursive:true,force:true});}
});
