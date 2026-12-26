import assert from 'node:assert/strict';
import {blankMacro} from '../dist/engine.mjs';
import {linkComponent,makeComponentUnique} from '../dist/macro-components.mjs';
import {sharedComponentInfo,editorModeInfo} from '../dist/ui-clarity.mjs';
const macros=[blankMacro('A'),blankMacro('B'),blankMacro('C')];
assert.deepEqual(sharedComponentInfo(macros,0),[]);
linkComponent(macros,1,0,'pitch');linkComponent(macros,2,0,'pitch');
linkComponent(macros,2,0,'volume');
assert.deepEqual(sharedComponentInfo(macros,0).map(x=>[x.kind,x.count]),[['pitch',3],['volume',2]]);
makeComponentUnique(macros,1,'pitch');
assert.deepEqual(sharedComponentInfo(macros,0).map(x=>[x.kind,x.count]),[['pitch',2],['volume',2]]);
assert.equal(editorModeInfo('macro',true).label,'EDIT');
assert.match(editorModeInfo('macro',false).hint,/←\/→ macro/);
assert.match(editorModeInfo('macro',true).hint,/←\/→ component/);
assert.match(editorModeInfo('sequence',true).hint,/Piano keys/);
console.log('PASS: mode-specific keyboard guidance and identity-based usage counts');

const {macroNumber,macroIndexFromText,inlineVolumeFromText}=await import('../dist/ui-clarity.mjs');
for(let i=0;i<256;i++){const label=macroNumber(i);assert.equal(label.length,2);assert.equal(macroIndexFromText(label),i);assert.equal(macroIndexFromText('M'+label),i);}
assert.equal(macroNumber(10),'0A');assert.equal(macroNumber(255),'FF');
for(const i of [256,1023]){assert.equal(macroIndexFromText('M'+macroNumber(i)),i);assert.equal(macroIndexFromText(macroNumber(i,true),true),i);}
for(const text of ['M400','-1','GG','0xA','M',''])assert(Number.isNaN(macroIndexFromText(text)));
for(let i=0;i<16;i++)assert.equal(inlineVolumeFromText('v'+i.toString(16)),i);
console.log('PASS: all 256 hexadecimal macro labels roundtrip; optional v volume prefixes');

for(let i=0;i<256;i++){assert.equal(macroIndexFromText('M'+macroNumber(i,true),true),i);}
assert.equal(macroNumber(10,true),'10');assert.equal(macroNumber(255,true),'255');assert.equal(macroIndexFromText('10',true),10);assert.equal(macroIndexFromText('10',false),16);assert(Number.isNaN(macroIndexFromText('M0A',true)));assert(Number.isNaN(macroIndexFromText('1024',true)));
console.log('PASS: macro IDs use the selected row radix, with strict bounded parsing');

const {volumeNumber}=await import('../dist/ui-clarity.mjs');
for(let i=0;i<16;i++)for(const decimal of [false,true])assert.equal(inlineVolumeFromText('v'+volumeNumber(i,decimal),decimal),i);
assert.equal(volumeNumber(15,true),'15');assert.equal(volumeNumber(15,false),'F');assert(Number.isNaN(inlineVolumeFromText('16',true)));assert(Number.isNaN(inlineVolumeFromText('F',true)));
console.log('PASS: inline volume follows row radix without changing its four-bit range');

const {showPatternLoopControls}=await import('../dist/ui-clarity.mjs');
const ordinary={rows:Array(64),loop:true,loopstart:0,loopend:64};
assert.equal(showPatternLoopControls('song',ordinary),false);
assert.equal(showPatternLoopControls('pattern',ordinary),true);
assert.equal(showPatternLoopControls('song',{...ordinary,loopend:48}),true);
assert.equal(showPatternLoopControls('song',{...ordinary,loop:false,loopend:48}),false);
console.log('PASS: regular song-order patterns hide redundant loop controls; shortened occurrences remain visible');
