// Temporary development-only QA counter. Does not read or produce audio.
(() => {
  let active=false, counters={}, rafTimes=[], previous=0;
  function inc(key,n=1){if(active)counters[key]=(counters[key]||0)+n;}
  const originalRect=Element.prototype.getBoundingClientRect;
  Element.prototype.getBoundingClientRect=function(...args){inc('rectReads');return originalRect.apply(this,args)};
  for(const name of ['clientWidth','clientHeight','scrollTop']){
    const p=Object.getOwnPropertyDescriptor(Element.prototype,name);
    if(p?.get&&p.configurable)Object.defineProperty(Element.prototype,name,{...p,get(){inc(name+'Reads');return p.get.call(this)}});
  }
  for(const name of ['offsetHeight','offsetTop']){
    const p=Object.getOwnPropertyDescriptor(HTMLElement.prototype,name);
    if(p?.get&&p.configurable)Object.defineProperty(HTMLElement.prototype,name,{...p,get(){inc(name+'Reads');return p.get.call(this)}});
  }
  const isRain=c=>c?.closest?.('#rain-tile-track,.rain-pitch-track');
  const isNote=c=>c?.closest?.('.rain-pitch-track');
  for(const name of ['width','height']){
    const p=Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype,name);
    Object.defineProperty(HTMLCanvasElement.prototype,name,{...p,set(v){if(isRain(this))inc('rainBackingWrites');return p.set.call(this,v)}});
  }
  const ctx=CanvasRenderingContext2D.prototype;
  for(const name of ['createLinearGradient','roundRect','fill','drawImage','clearRect']){
    const method=ctx[name];ctx[name]=function(...args){inc(name);if(name==='clearRect'&&isRain(this.canvas)){inc(isNote(this.canvas)?'noteTilePaints':'gridTilePaints');}return method.apply(this,args)};
  }
  new MutationObserver(records=>{
    if(!active)return;
    for(const m of records){inc('domMutations');if(m.type==='childList'){inc('addedNodes',m.addedNodes.length);inc('removedNodes',m.removedNodes.length);if(m.target.matches?.('#rain-tile-track,.rain-pitch-track')){inc('rainAdded',Array.from(m.addedNodes).filter(n=>n.nodeName==='CANVAS').length);inc('rainRemoved',Array.from(m.removedNodes).filter(n=>n.nodeName==='CANVAS').length);}}}
  }).observe(document.documentElement,{subtree:true,childList:true,attributes:true,characterData:true});
  const step=t=>{if(active&&previous)rafTimes.push(t-previous);previous=t;requestAnimationFrame(step);};
  requestAnimationFrame(step);
  window.addEventListener('load',()=> {
    const box=document.createElement('div');box.style.cssText='position:fixed;bottom:3px;right:3px;z-index:9999;background:#18212e;color:white;padding:5px;font:12px monospace;max-width:90vw;';
    box.innerHTML='<button id="qa-run">Run silent 10s benchmark</button><pre id="qa-result" style="white-space:pre-wrap"></pre>';
    document.body.append(box);
    document.getElementById('qa-run').onclick=()=>{
      const audio=document.getElementById('audio'),play=document.getElementById('play'),stop=document.getElementById('stop');stop.click();
      if(audio.getAttribute('aria-pressed')!=='true')audio.click();
      play.click();
      setTimeout(()=>{
        active=true;counters={};rafTimes=[];previous=0;
        const start=performance.now(),startTick=Number(document.getElementById('tick').textContent);
        document.getElementById('qa-result').textContent='Running…';
        setTimeout(()=>{
          active=false;const elapsed=performance.now()-start,tick=Number(document.getElementById('tick').textContent);stop.click();
          const sorted=rafTimes.slice().sort((a,b)=>a-b);const result={elapsedMs:Math.round(elapsed),ticks:tick-startTick,frames:rafTimes.length,fps:+(rafTimes.length*1000/elapsed).toFixed(1),p95:+(sorted[Math.floor(sorted.length*.95)]||0).toFixed(1),over25ms:rafTimes.filter(x=>x>25).length,rows:document.querySelectorAll('#tracker-rows tr[data-row]').length,inputs:document.querySelectorAll('#tracker-rows input').length,dom:counters,rainCanvasCount:document.querySelectorAll('#rain-tile-track canvas,.rain-pitch-track canvas').length};
          document.getElementById('qa-result').textContent=JSON.stringify(result);
        },10000);
      },1500);
    };
  });
})();
