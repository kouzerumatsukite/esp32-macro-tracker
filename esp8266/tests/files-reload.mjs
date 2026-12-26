// Synthetic silent fixture: no external or catalog music.
import assert from 'node:assert/strict';
import {starterProject,blankMacro} from '../../dist/engine.mjs';
import {songFile} from '../../dist/song-data.mjs';
import {mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {execFileSync,spawnSync} from 'node:child_process';
const here=dirname(fileURLToPath(import.meta.url)),src=join(here,'../src'),dir=mkdtempSync(join(tmpdir(),'tracker-reload-'));
try {
 const p=starterProject(false);p.name='Silent reload fixture';p.macros=[blankMacro('Mute',1)];p.macros[0].duties.fill(0);p.patterns[0].rows[0][0]={base:0,macro:0};
 const song=join(dir,'silent.esptb');writeFileSync(song,songFile(p));
 for(const chip of ['classic','C3','S3','C6','H2','S2']){
  const exe=join(dir,chip);
  execFileSync(process.env.CC??'gcc',['-O1','-g','-fsanitize=undefined','-fno-sanitize-recover','-std=gnu11','-Wno-int-to-pointer-cast','-DESP32=1',...(chip==='classic'?[]:['-DCHIP_'+chip+'=1','-DREGISTER_TEST']),'-DLFS_NO_MALLOC','-DLFS_NO_DEBUG','-DLFS_NO_WARN','-DLFS_NO_ERROR','-I'+src,'-I'+join(here,'../../esp32/src'),join(here,'files.c'),join(src,'files.c'),join(src,'esptb.c'),join(src,'littlefs/lfs.c'),join(src,'littlefs/lfs_util.c'),'-o',exe]);
  const run=spawnSync(exe,['4096','0x291000','silent.esptb='+song],{env:{...process.env,TEST_RELOAD_COLLISION:'1'},encoding:'utf8'});
  assert.equal(run.status,0,chip+': '+run.stderr);assert.match(run.stderr,/PASS: rejected malformed same-checksum reload/);
  console.log('PASS '+chip+': same-checksum malformed reload rejected; original file retained');
 }
}finally{rmSync(dir,{recursive:true,force:true});}
