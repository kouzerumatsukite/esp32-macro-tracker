// DOM-level deterministic UI test: real browser rendering is checked separately.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
class E{
 constructor(tag=''){this.tag=tag;this.children=[];this.attrs={};this.dataset={};this.disabled=false;this.hidden=false;this.checked=false;this.value='';this.textContent='';}
 append(...children){this.children.push(...children);}
 setAttribute(k,v){this.attrs[k]=v;}
 querySelectorAll(k){return this.children.flatMap(x=>[...(x.tag===k?[x]:[]),...x.querySelectorAll(k)]);}
 querySelector(k){return this.querySelectorAll(k)[0];}
}
test('Custom library selector preserves default tab, selections and error gates',async()=>{
 const html=readFileSync(new URL('../dist/flasher.html',import.meta.url),'utf8'),map=new Map();
 for(const m of html.matchAll(/id="([^"]+)"/g))map.set(m[1],new E());
 const normal=[new E(),new E(),new E()];map.get('library-card').hidden=true;
 assert.match(html,/id="tab-player" aria-pressed="true"/);assert.match(html,/id="target-8266" aria-pressed="true"/);
 globalThis.document={getElementById:id=>map.get(id),createElement:tag=>new E(tag),querySelectorAll:k=>k==='.normal-flash-card'?normal:[]};
 globalThis.location={href:'https://local.invalid/flasher.html'};
 globalThis.fetch=async()=>({ok:false});
 let last;
 globalThis.Worker=class {constructor(){last=this;}postMessage(data){this.data=data;}terminate(){this.terminated=true;}};
 await import('../dist/library-flash.mjs');
 const $=id=>map.get(id);
 assert.equal($('library-build').disabled,true);
 $('tab-library').onclick();assert.equal($('library-card').hidden,false);assert(normal.every(x=>x.hidden));
 const inputs=$('library-songs').querySelectorAll('input');assert(inputs.length>=30);
 $('library-all').onclick();assert(inputs.every(x=>x.checked));assert.equal($('library-build').disabled,false);
 $('library-none').onclick();assert(inputs.every(x=>!x.checked));assert.equal($('library-build').disabled,true);
 inputs[0].checked=true;inputs[0].onchange();$('library-build').onclick();assert.deepEqual(last.data.ids,[inputs[0].value]);assert(inputs.every(x=>x.disabled));
 last.onmessage({data:{type:'error',message:'Missing WASM'}});assert.equal($('library-report').textContent,'Missing WASM');assert.equal($('library-download').disabled,true);
 $('library-build').onclick();$('library-cancel').onclick();assert(last.terminated);assert.equal($('library-download').disabled,true);
 $('tab-player').onclick();assert.equal($('library-card').hidden,true);assert(normal.every(x=>!x.hidden));
});
