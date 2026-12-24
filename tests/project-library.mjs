import assert from 'node:assert/strict';
import {createProjectLibrary,projectEntry} from '../dist/project-library.mjs';
import {starterProject} from '../dist/engine.mjs';
import {examples,uploadedExamples} from '../dist/examples.mjs';
import {EXAMPLE_CATALOG} from '../dist/example-catalog.mjs';

const data=new Map(),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
const library=createProjectLibrary({indexedDB:null,storage}),p=starterProject(false);
await library.put(projectEntry('saved',p,{id:'saved:1',time:'2026-12-24T00:00:00Z'}),p);
p.name='Unsaved draft';
await library.put(projectEntry('recovery',p,{id:'recovery:1',time:'2026-12-24T01:00:00Z'}),p);
await library.put(projectEntry('recent',p,{id:'recent:example:1',time:'2026-12-24T02:00:00Z',exampleId:'plainland'}),null);
await library.put(projectEntry('recent',p,{id:'recent:example:1',time:'2026-12-24T03:00:00Z',exampleId:'plainland'}),null);
const reopened=createProjectLibrary({indexedDB:null,storage});
assert.deepEqual((await reopened.list()).map(m=>m.kind),['recent','recovery','saved']);
assert.equal((await reopened.list())[0].time,'2026-12-24T03:00:00Z');
assert.equal((await reopened.get('recovery:1')).name,'Unsaved draft');
assert.notEqual((await reopened.get('saved:1')).name,'Unsaved draft');
assert.equal(await reopened.get('recent:example:1'),null);
await assert.rejects(createProjectLibrary({indexedDB:null,storage:{setItem(){throw new Error('full');}}}).put(projectEntry('saved',p),p),/full/);
const ids=[...examples,...uploadedExamples].map(e=>e.id);
assert.equal(ids.length,Object.keys(EXAMPLE_CATALOG).length);
for(const id of ids){const c=EXAMPLE_CATALOG[id];assert.ok(c.creator);assert.ok(Number.isFinite(Date.parse(c.added)));assert.ok(c.meta.length);}
console.log('PASS: persistent project record fallback, recent example dedupe, recovery isolation, storage failures, all catalog dates');
