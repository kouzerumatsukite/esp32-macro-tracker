import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {examples,uploadedExamples,initialProject} from '../dist/examples.mjs';

// Only audit the uploaded modules as source data here. The site loads a
// composition module after its user selects a card, never on catalog open.
const expected=[
 ['marble-run','Marble Run','marbleRun','58a434b8528c5438ca0cbed88e26486d6167e327fb0a8d288805c10eb4049f7f'],
 ['kouzy-theme',"Peek! (Kouzy's Theme)",'kouzyTheme','d32f0a249b853704b73d664fad8c0c601d9712d54a88272d75deb99edd1ae277'],
 ['no-bar-twice','No Bar Twice','noBarTwice','bb774cfbb88b7e47c47c4647c031cae7f2a48c8769910a1ee93643882532bdc6']
];
assert.equal(uploadedExamples.length,expected.length);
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
assert.equal(initialProject().name,'The Long Way Home');
console.log('PASS: 3 byte-identical uploaded song sources, unique credited lazy catalog entries, unchanged default project');
