import assert from 'node:assert/strict';
import {blankMacro,blankPattern,projectFromJSON,newClock,advanceSong} from '../dist/engine.mjs';
import {examples} from '../dist/examples.mjs';
import {macroUsage,bankOrder,remapBank,deleteMacro,bankPayload,singlePayload,parseBankPayload,pasteMacro,appendBank,replaceBank} from '../dist/macro-bank.mjs';

const sample=()=>{
  const macros=['A','B','C','D'].map(n=>blankMacro(n,1));
  macros[0].releaseMacro=2;macros[2].releaseMacro=1;macros[3].releaseMacro=0;
  const patterns=[blankPattern('Reference fixture',1),blankPattern('Unused pattern',1)];
  patterns[0].rows[0][0]={base:0,macro:1,volume:0};
  patterns[1].rows[0][3]={base:0,macro:3,volume:0};
  return projectFromJSON({schema:1,name:'Reference fixture',macros,patterns,songOrder:[0],macroKeys:[0,1,2,3,4,null,null,null,null,null]});
};
let p=sample(), order=bankOrder(4,0,3,'swap');
assert.deepEqual(order,[3,1,2,0]);remapBank(p,order);
assert.deepEqual(p.macros.map(m=>m.name),['D','B','C','A']);
assert.equal(p.patterns[1].rows[0][3].macro,0);
assert.equal(p.macros[0].releaseMacro,3);
assert.equal(p.macros[3].releaseMacro,2);
assert.deepEqual(p.macroKeys.slice(0,5),[3,1,2,0,4]);
projectFromJSON(p);
assert.deepEqual(bankOrder(4,0,3,'insert'),[1,2,0,3]);
assert.deepEqual(bankOrder(4,3,0,'insert'),[3,0,1,2]);
assert.deepEqual(bankOrder(4,1,2,'insert'),[0,1,2,3]);
p=sample();assert.deepEqual(macroUsage(p,1),{triggers:1,releases:1,keys:1});deleteMacro(p,1,3);
assert.equal(p.patterns[0].rows[0][0].macro,2);
assert.equal(p.macros[1].releaseMacro,2);assert.deepEqual(p.macroKeys.slice(0,5),[0,2,1,2,4]);projectFromJSON(p);
p=sample();deleteMacro(p,1);
assert.equal(p.patterns[0].rows[0][0].macro,null);assert.equal(p.patterns[0].rows[0][0].base,0);assert.equal(p.macros[1].releaseMacro,null);assert.equal(p.macroKeys[1],null);projectFromJSON(p);
p=sample();const bank=bankPayload(p);assert.deepEqual(parseBankPayload(JSON.parse(JSON.stringify(bank))),bank);assert.equal(appendBank(p,bank),4);assert.equal(p.macros[4].releaseMacro,6);assert.equal(p.macros[6].releaseMacro,5);assert.equal(p.patterns[1].rows[0][3].macro,3);projectFromJSON(p);
const copy=singlePayload(p,0);assert.equal(pasteMacro(p,1,copy).releaseMissing,false);assert.equal(p.macros[1].releaseMacro,2);
assert.equal(pasteMacro(p,2,copy).releaseMissing,false); // matching release also exists at slot 6
assert.equal(p.macros[2].releaseMacro,6);projectFromJSON(p);
const b=sample();assert.throws(()=>replaceBank(b,{schema:1,kind:'macro-bank',macros:[blankMacro('Short')]}),/too short/);
assert.equal(b.macros.length,4);replaceBank(b,bank);projectFromJSON(b);
assert.throws(()=>parseBankPayload({schema:1,kind:'macro-bank',macros:[{name:'Bad'}]}));
assert.throws(()=>deleteMacro({macros:[blankMacro('Only')]},0));
console.log('PASS: swap/insert/delete all patterns, release links, shortcuts, copy, paste, bank import/export and validation');

// Existing user-provided Plainland: permutation must not change emitted registers.
const original=projectFromJSON(examples.find(e=>e.id==='plainland').create()), changed=structuredClone(original);
const reversed=changed.macros.map((_,i)=>changed.macros.length-1-i);
const mapping=remapBank(changed,reversed),a=newClock(original.voiceCount??4),c=newClock(changed.voiceCount??4);
function signature(frame,translate) {
  return frame.voices.map(v=>v?{...v,macro:translate(v.macro)}:v);
}
let ticks=0;
for(;ticks<100000;ticks++){
  const x=advanceSong(a,{...original,songLoop:false}),y=advanceSong(c,{...changed,songLoop:false});
  assert.equal(x.row,y.row);assert.deepEqual(signature(x,id=>mapping.get(id)),signature(y,id=>id));
  if(x.row===null)break;
}
assert.ok(ticks>1000&&ticks<100000);
console.log('PASS: Plainland register parity after reversing entire bank, '+ticks+' ticks');

// Palette identity is independent of the numerical slot; legacy default hues
// become explicit on reindex, preserving the exact old appearance.
const {macroBankHue,macroBankColor}=await import('../dist/macro-bank.mjs');
p=sample();p.macros[1].bankColor='#facc15';
const visual=p.macros.map((m,i)=>[m.name,macroBankHue(m,i),macroBankColor(m,i)]);
const shiftedOrder=bankOrder(p.macros.length,1,4,'insert');
remapBank(p,shiftedOrder);
assert.deepEqual(p.macros.map((m,i)=>[m.name,macroBankHue(m,i),macroBankColor(m,i)]),shiftedOrder.map(i=>visual[i]));
const swappedOrder=bankOrder(p.macros.length,0,3,'swap'),beforeSwap=p.macros.map((m,i)=>[m.name,macroBankHue(m,i),macroBankColor(m,i)]);
remapBank(p,swappedOrder);
assert.deepEqual(p.macros.map((m,i)=>[m.name,macroBankHue(m,i),macroBankColor(m,i)]),swappedOrder.map(i=>beforeSwap[i]));
const recovered=projectFromJSON(JSON.parse(JSON.stringify(p)));
assert.deepEqual(recovered.macros.map((m,i)=>macroBankColor(m,i)),p.macros.map((m,i)=>macroBankColor(m,i)));
assert.deepEqual(parseBankPayload(bankPayload(p)).macros.map((m,i)=>macroBankColor(m,i)),p.macros.map((m,i)=>macroBankColor(m,i)));
for(const bad of ['red','#f',1])assert.throws(()=>projectFromJSON({...p,macros:p.macros.map((m,i)=>i===0?{...m,bankColor:bad}:m)}));
console.log('PASS: original and custom macro colors survive shift, swap, save, bank export and invalid-color rejection');
