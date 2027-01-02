import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {projectFromJSON,transportTimeline,engineHz} from '../dist/engine.mjs';
import {readNotes,rowForTime} from '../dist/notes-panel.mjs';
import {examples,uploadedExamples,initialProject} from '../dist/examples.mjs';

// Only audit the uploaded modules as source data here. The site loads a
// composition module after its user selects a card, never on catalog open.
const expected=[
 ['tin-can-telephone','Tin Can Telephone','tinCanTelephone','37c8a544f115eb6f80019f145d55f5f3eadd6b66b1186d3b0faccd336864deba'],
 ['marble-run','Marble Run','marbleRun','58a434b8528c5438ca0cbed88e26486d6167e327fb0a8d288805c10eb4049f7f'],
 ['kouzy-theme',"Peek! (Kouzy's Theme)",'kouzyTheme','d32f0a249b853704b73d664fad8c0c601d9712d54a88272d75deb99edd1ae277'],
 ['no-bar-twice','No Bar Twice','noBarTwice','bb774cfbb88b7e47c47c4647c031cae7f2a48c8769910a1ee93643882532bdc6'],
 ['neon-tail','Neon Tail','neonTail','bc89f69ff5f849220e7352a4b99acf2ad56d8960f1b4a16e726a48c8d484f03e'],
 ['rain-cafe-v2','Rainy Café v2','rainyCafe','b482821afa6d36b00933bd35829bf810b5eaa7aea548815144bb8daac65bb982'],
 ['small-fox-overture','Overture for a Small Fox','smallFoxOverture','c3a9f3cc892a12b63d3c5c5d9960f48d22dc231680ca105c8c2d127adedbd8d9'],
 ['small-fox-overture-60','Overture for a Small Fox (60 Hz)','smallFoxOvertureLight','cf9c7548f84a99fee5fd5939f5c716fa4ec87ef666b136af5c1020ddb0219c8c'],
 ['afterglow','Afterglow','afterglow','923a7b7f90a1b88eaba226dfe86496ace6ccee4b70df96c8f3f26c4ed317181d'],
 ['small-warm-room','Small Warm Room','smallWarmRoom','8fb4e59f6654d817beb7d00a929ac2cb37516a3059296086d6e9e4267a64ebbb'],
 ['sea-glass','Sea Glass','seaGlass','7762ab024bbcef15e7517eb3b722b40c34e76a1ab23a640f7c05e7cae82ccd06']
];
assert.equal(uploadedExamples.length,expected.length+12);
assert.equal(new Set([...examples,...uploadedExamples].map(e=>e.id)).size,examples.length+uploadedExamples.length);
for(const [id,title,fn,digest] of expected){
 const item=uploadedExamples.find(e=>e.id===id);
 assert.equal(item.title,title);assert.equal(item.kind,'Music');
 assert.match(item.description,/By Claude/);assert.equal(typeof item.load,'function');
 const file=readFileSync(new URL('../dist/'+id+'.mjs',import.meta.url));
 assert.equal(createHash('sha256').update(file).digest('hex'),digest);
 const text=file.toString('utf8');
 assert.match(text,new RegExp('export function '+fn+'\\('));
 assert.equal((text.match(/^import /gm)||[]).length,1);
 assert.match(text,/import \{blankMacro, parsePitch, wrap\} from '\.\/engine\.mjs';/);
 assert.match(text,/artist:'Claude'/);
}
// JSON data can be parsed safely; the uploaded composition module is
// checked as source only and loaded by the user on intentional selection.
const hat=uploadedExamples.find(e=>e.id==='hat-lab-v1');
assert.equal(hat.title,'Hat Lab v1');assert.equal(hat.kind,'Experiment');
const original=readFileSync(new URL('../dist/hat-lab-v1.json',import.meta.url));
assert.equal(createHash('sha256').update(original).digest('hex'),'3fb51d33f76e6def6aa05c2e226eafa030682f88166d961c6825136742870b97');
const parsed=JSON.parse(original.toString('utf8'));
assert.equal(parsed.name,'Hat Lab');assert.equal(parsed.artist,'Claude');
const valid=projectFromJSON({...parsed,name:hat.title});
assert.equal(valid.name,'Hat Lab v1');assert.equal(valid.timingHz,60);assert.equal(valid.framesPerRow,6);
assert.equal(valid.patterns.length,10);assert.equal(valid.macros.length,20);
assert(valid.macros.every(m=>m.rate===1));
const hat2=uploadedExamples.find(e=>e.id==='hat-lab-v2');
assert.equal(hat2.title,'Hat Lab v2');assert.equal(hat2.kind,'Experiment');
assert.match(hat2.description,/By Claude/);
const v2bytes=readFileSync(new URL('../dist/hat-lab-v2.json',import.meta.url));
assert.equal(createHash('sha256').update(v2bytes).digest('hex'),'2595228950cb40edeb30ad0c60bba990c0a2be51dd3bce78f0b8de83c720b541');
const v2=JSON.parse(v2bytes.toString('utf8'));
const valid2=projectFromJSON(v2);
assert.equal(valid2.name,'Hat Lab v2');assert.equal(valid2.artist,'Claude');
assert.equal(valid2.timingHz,960);assert.equal(valid2.framesPerRow,32);
assert.equal(valid2.patterns.length,14);assert.equal(valid2.macros.length,44);
assert.deepEqual(valid2.macros.map(m=>m.rate),v2.macros.map(m=>m.rate??1));
const hat3=uploadedExamples.find(e=>e.id==='hat-lab-v3');
assert.equal(hat3.title,'Hat Lab v3');assert.equal(hat3.kind,'Experiment');
assert.match(hat3.description,/By Claude/);
const v3bytes=readFileSync(new URL('../dist/hat-lab-v3.json',import.meta.url));
assert.equal(createHash('sha256').update(v3bytes).digest('hex'),'e58ff2cc29c78e0af9c39647b7d45b00b180ef720be6c08945c961ee4f82bec0');
const v3=JSON.parse(v3bytes.toString('utf8')),valid3=projectFromJSON(v3);
assert.equal(valid3.name,'Hat Lab v3');assert.equal(valid3.artist,'Claude');
assert.equal(valid3.timingHz,1920);assert.equal(valid3.framesPerRow,64);
assert.equal(valid3.patterns.length,20);assert.equal(valid3.macros.length,89);
assert.deepEqual(valid3.macros.map(m=>m.rate),v3.macros.map(m=>m.rate??1));
assert.equal(valid3.patterns.filter(p=>p.name.startsWith('Blind test')).length,6);
const hat4=uploadedExamples.find(e=>e.id==='hat-lab-v4');
assert.equal(hat4.title,'Hat Lab v4');assert.equal(hat4.kind,'Experiment');
const v4bytes=readFileSync(new URL('../dist/hat-lab-v4.json',import.meta.url));
assert.equal(createHash('sha256').update(v4bytes).digest('hex'),'3d73dbce0c5e38b161c87d27a53c343f3b069bd1b2573ca056c755f78ab34714');
const v4=JSON.parse(v4bytes.toString('utf8')),valid4=projectFromJSON(v4);
assert.equal(valid4.name,'Hat Lab v4');assert.equal(valid4.artist,'Claude');
assert.equal(valid4.timingHz,1920);assert.equal(valid4.framesPerRow,64);
assert.equal(valid4.patterns.length,21);assert.equal(valid4.macros.length,45);
assert.deepEqual(valid4.macros.map(m=>m.rate),v4.macros.map(m=>m.rate??1));
assert.deepEqual(projectFromJSON(JSON.parse(JSON.stringify(valid4))),valid4);
const rain=uploadedExamples.find(e=>e.id==='rain-cafe');
assert.equal(rain.title,'Rainy Café');assert.equal(rain.kind,'Music');
assert.match(rain.description,/By Claude/);
const cafe=readFileSync(new URL('../dist/rain-cafe.mjs',import.meta.url));
assert.equal(createHash('sha256').update(cafe).digest('hex'),'e7666daf3b214b50c5e234bb1246f0bec3bad9cb83a00b581fc0c083aee79ed4');
assert.match(cafe.toString('utf8'),/export function rainyCafe\(/);
assert.match(cafe.toString('utf8'),/timingHz:960,framesPerRow:31,tempo:151/);
const overture=readFileSync(new URL('../dist/small-fox-overture.mjs',import.meta.url),'utf8');
assert.match(overture,/CLOCK=1920, TICKS=40, LINK=6, VOICES=16/);
assert.match(overture,/voiceCount:VOICES,timingHz:CLOCK,framesPerRow:TICKS/);
assert.deepEqual(uploadedExamples.find(e=>e.id==='small-fox-overture').meta,['16 voices','1920 Hz','Stereo','Row lengths']);
const light=readFileSync(new URL('../dist/small-fox-overture-60.mjs',import.meta.url),'utf8');
assert.match(light,/CLOCK=60, TICKS=1, ROLL_ROWS=8, VOICES=16/);
assert.match(light,/voiceCount:VOICES,timingHz:CLOCK,framesPerRow:TICKS/);
assert.deepEqual(uploadedExamples.find(e=>e.id==='small-fox-overture-60').meta,['16 voices','60 Hz','Stereo','Row lengths']);
assert.equal(initialProject().name,'The Long Way Home');
console.log('PASS: 12 byte-identical uploaded example sources, unique credited lazy catalog entries, unchanged default project');

const panBytes=readFileSync(new URL('../dist/pan-lab.json',import.meta.url));
assert.equal(createHash('sha256').update(panBytes).digest('hex'),'293ee2033e6169a41302e96e373db2209d059c30c1c458adb5a33b81f01e279d');
const pan=projectFromJSON(JSON.parse(panBytes.toString('utf8')));
assert.equal(pan.name,'Pan Lab');assert.equal(pan.artist,'Claude & Kouzy');assert.equal(pan.voiceCount,2);
assert.equal(pan.patterns.length,5);assert.equal(pan.macros.length,13);assert.equal(pan.timingHz,240);
assert.equal(uploadedExamples.find(e=>e.id==='pan-lab').kind,'Experiment');

const pawsBytes=readFileSync(new URL('../dist/paws-around-you.json',import.meta.url));
assert.equal(createHash('sha256').update(pawsBytes).digest('hex'),'34fd1d7d643d10298fd21183e989fb5cf5be778b8ae17d5f98c0626dfca05118');
const paws=projectFromJSON(JSON.parse(pawsBytes.toString('utf8')));
assert.equal(paws.name,'Paws Around You');assert.equal(paws.artist,'Claude');assert.equal(paws.voiceCount,16);
assert.equal(paws.patterns.length,53);assert.equal(paws.macros.length,177);assert.equal(paws.timingHz,1920);

const moonEntry=uploadedExamples.find(e=>e.id==='the-fox-who-ferried-the-moon');
const moonBytes=readFileSync(new URL('../dist/the-fox-who-ferried-the-moon.json',import.meta.url));
assert.equal(createHash('sha256').update(moonBytes).digest('hex'),'70161726da85b6e265006b811fb9d29171625bfb8050cea3d42dee0b1d24b318');
const moonOriginal=JSON.parse(moonBytes.toString('utf8'));
globalThis.fetch=async url=>({ok:true,json:async()=>JSON.parse(readFileSync(url,'utf8'))});
const moon=await moonEntry.load();
assert.equal(moon.artist,'Astra');assert.equal(moon.name,'The Fox Who Ferried the Moon');
assert.equal(moon.voiceCount,4);assert.equal(moon.timingHz,120);assert.equal(moon.patterns.length,21);assert.equal(moon.macros.length,33);
assert.equal(moon.notes,moonOriginal.notes.trimEnd()+'\n\n# Creation conversation\nhttps://chatgpt.com/share/6b2f9546-d020-83ec-9c22-6161d3c1c5f7\n');
assert.deepEqual({...moon,notes:moonOriginal.notes},moonOriginal);
assert.equal(projectFromJSON(moon).notes,moon.notes);
console.log('PASS: Astra source byte-identical, all musical fields unchanged, requested story link included');

const geminiBytes=readFileSync(new URL('../dist/glass-lanterns-at-2am.json',import.meta.url));
assert.equal(createHash('sha256').update(geminiBytes).digest('hex'),'615608f9bbd2ef37de32d76507c0e337dc382147c205ea0dbadc02a59d742ec1');
const originalGemini=JSON.parse(geminiBytes.toString('utf8'));
const gemini=await uploadedExamples.find(e=>e.id==='glass-lanterns-at-2am').load();
assert.deepEqual({...gemini,notes:originalGemini.notes},originalGemini);
const g=projectFromJSON(gemini);
assert.equal(g.name,'Glass Lanterns at 2 A.M.');assert.equal(g.artist,'Gemini');
assert.equal(g.voiceCount,12);assert.equal(g.timingHz,240);assert.equal(g.patterns.length,20);assert.equal(g.macros.length,20);
const sections=readNotes(g.notes);
assert.deepEqual(sections.map(x=>x.title),['The story','Listen along','How it is made']);
const moments=sections[1].lines;
assert.deepEqual(moments.map(x=>x.seconds),[0,8,16,32,40,56,64,80]);
const gTimeline=transportTimeline(g);
assert.deepEqual(moments.map(x=>gTimeline.rows[rowForTime(gTimeline.rows,x.seconds,engineHz(g))].orderIndex+1),[1,3,5,9,11,15,17,21]);
console.log('PASS: Gemini original byte-identical, musical fields preserved, all eight movement timestamps seek correctly');
