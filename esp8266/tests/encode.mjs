// Portable DC/register tests; does not execute MCU MMIO or require a board.
import {execFileSync} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
const here=dirname(fileURLToPath(import.meta.url));
const dir=mkdtempSync(join(tmpdir(),'tracker-encode-'));
try{
 for(const [idac,dac,table,small=0,stereo=0,quad=0] of [[0,0,1],[0,0,1,1],[0,0,0],[0,0,1,0,1],[0,0,0,0,1],[0,0,1,1,1,1],[0,1,1],[1,0,1]]){
  const out=join(dir,'test');
  execFileSync(process.env.CC??'gcc',['-O2','-Wno-int-to-pointer-cast','-fsanitize=undefined,address','-fno-sanitize-recover=undefined',
    '-DESP32=1','-DOUTPUT_IDAC='+idac,'-DOUTPUT_DAC='+dac,'-DPDM_TABLE='+table,'-DPDM_SMALL='+small,'-DSTEREO='+stereo,'-DQUAD='+quad,'-I'+join(here,'../../esp32/src'),'-I'+join(here,'../src'),
    join(here,'encode.c'),join(here,'../src/encode.c'),'-o',out],{stdio:'inherit'});
  execFileSync(out,[],{stdio:'inherit'});
 }
}finally{rmSync(dir,{recursive:true,force:true});}
