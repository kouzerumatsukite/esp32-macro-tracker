import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {QUICK_PLACES,placeInView} from '../dist/quick-bar.mjs';
import {slotLabels,editorModeInfo} from '../dist/ui-clarity.mjs';

assert.equal(placeInView([300,900,1500]),0,'above everything: the first place');
assert.equal(placeInView([-200,10,700]),1,'a jump lands inside its own place');
assert.equal(placeInView([-900,-400,0]),2);
const html=readFileSync(new URL('../dist/index.html',import.meta.url),'utf8');
for(const place of QUICK_PLACES)assert.ok(html.includes('id="'+place.target+'"'),place.target+' exists in the page');

assert.deepEqual(slotLabels(19,19,19),{plays:'Slot 20 plays',editing:'Editing',different:false});
assert.equal(slotLabels(0,3,5).different,true,'editing another pattern than the slot plays');
assert.deepEqual(slotLabels(-1,undefined,0),{plays:'No slot',editing:'Editing',different:false});

for(const tab of ['sequence','macro'])for(const on of [false,true]){
  assert.equal(editorModeInfo(tab,on,true).label,editorModeInfo(tab,on).label);
  assert.doesNotMatch(editorModeInfo(tab,on,true).hint,/Space|[←→↑↓]/,'touch hints name no keys');
}
console.log('PASS: quick bar places, slot labels and touch hints');
