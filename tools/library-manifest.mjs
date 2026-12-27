import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {verifyPlayerImage} from './player-manifest.mjs';
import {builtInSongs} from '../esp8266/tools/songs-to-c.mjs';
import {examples,uploadedExamples} from '../dist/examples.mjs';
import {songFile} from '../dist/song-data.mjs';
import {LIBRARY_START,LIBRARY_END} from '../dist/library-image.mjs';
import {libraryTargets,validateLibraryManifest} from '../dist/library-firmware-manifest.mjs';
const [directory,commit]=process.argv.slice(2);
if(!/^[a-f0-9]{40}$/i.test(commit))throw new Error('Expected commit SHA');
const variants=libraryTargets.map(target=>{
 const bytes=readFileSync(resolve(directory,target.file));
 verifyPlayerImage(target.chip,bytes); // exact boot, partition table and app for every chip
 return {...target,size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
});
const list=await builtInSongs(),entries=[...examples,...uploadedExamples];
if(list.length!==entries.length)throw new Error('Catalog mismatch');
const songs=list.map((song,i)=>({id:entries[i].id,size:songFile(song).length}));
const manifest={schema:2,commit,catalogSongs:0,start:LIBRARY_START,end:LIBRARY_END,variants,songs};
const legacy={...manifest,schema:1,variants:variants.filter(v=>v.chip==='esp32')};
for(const [name,m] of [['library-manifest-v2.json',manifest],['library-manifest.json',legacy]]){
 validateLibraryManifest(m);writeFileSync(resolve(directory,name),JSON.stringify(m,null,2)+'\n');
}
