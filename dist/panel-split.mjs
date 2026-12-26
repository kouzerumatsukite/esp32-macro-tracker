// The splitter is a view preference, not song data. Keep one ratio for
// the desktop columns and one for the stacked panel heights.
export const SPLIT_GUTTER = 12;
const clamp = (n,lo,hi) => Math.min(hi,Math.max(lo,n));
export function splitColumns(width,voices,macro,preferred=null,compact=false) {
  const available=Math.max(0,width-SPLIT_GUTTER);
  const wide=voices>4&&!macro;
  const editorBase=50+(compact?52:76)*voices;
  const ratio=preferred??(wide?(editorBase+Math.max(0,available-editorBase-340)*.75)/Math.max(1,available):1.18/2.18);
  // Deliberately keep narrow panes scrollable rather than crushing their cells.
  const min=Math.min(300,available*.5),max=Math.max(min,available-280);
  const editor=Math.round(clamp(available*ratio,min,max));
  return {editor,available,min,max,ratio:available?editor/available:.5};
}
export function splitAxis(desktop,width,voices,macro,forced=false,compact=false) {
  if(!desktop)return 'y';
  return forced||macro||voices<=4||width-SPLIT_GUTTER>=50+(compact?52:76)*voices+340?'x':'y';
}
export function splitHeights(total,preferred=.5) {
  const min=Math.min(180,total/2),max=total-min;
  const editor=clamp(total*preferred,min,max);
  return {editor,available:total,min,max,ratio:total?editor/total:.5};
}
export function loadSplitPreference(raw) {
  try {
    const p=JSON.parse(raw);
    if(!p||typeof p!=='object')throw Error();
    const ratio=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0&&v<=1?v:null;
    return {columns:ratio(p.columns),heights:ratio(p.heights),forced:p.forced===true};
  } catch {return {columns:null,heights:null,forced:false};}
}
export function installPanelSplitter(panels,grip,sideButton,context) {
  const key='esp32-macro-tracker-panel-split';
  let preference;
  try {preference=loadSplitPreference(localStorage.getItem(key));}
  catch {preference=loadSplitPreference(null);}
  let drag=null,axis='y',frame=0;
  const desktop=matchMedia('(min-width:1000px)');
  const editor=panels.querySelector('.editor'),rain=panels.querySelector('.rain');
  const grid=editor.querySelector('.grid-scroll'),chart=rain.querySelector('.chart-shell');
  const save=()=>{try{localStorage.setItem(key,JSON.stringify(preference));}catch{}};
  function limits(){
    const {voices,macro,compact}=context();
    return axis==='x'?splitColumns(panels.clientWidth,voices,macro,preference.columns,compact):
      splitHeights(grid.clientHeight+chart.clientHeight,preference.heights??.5);
  }
  function refresh(){
    const {voices,macro,compact}=context();
    axis=splitAxis(desktop.matches,panels.clientWidth,voices,macro,preference.forced,compact);
    if(panels.dataset.splitAxis!==axis)panels.dataset.splitAxis=axis;
    sideButton.hidden=!(desktop.matches&&axis==='y');
    const bounds=limits();
    if(axis==='x'){
      const width=bounds.editor+'px';
      if(panels.style.getPropertyValue('--split-editor-width')!==width)panels.style.setProperty('--split-editor-width',width);
    }
    // The base grid-height still adapts to phone/desktop and viewport height.
    const ratio=preference.heights??.5;
    for(const [name,value] of [['--split-editor-ratio',2*ratio],['--split-rain-ratio',2*(1-ratio)]]){
      if(panels.style.getPropertyValue(name)!==String(value))panels.style.setProperty(name,value);
    }
    grip.setAttribute('aria-orientation',axis==='x'?'vertical':'horizontal');
    grip.setAttribute('aria-valuemin',String(Math.round(100*bounds.min/Math.max(1,bounds.available))));
    grip.setAttribute('aria-valuemax',String(Math.round(100*bounds.max/Math.max(1,bounds.available))));
    grip.setAttribute('aria-valuenow',String(Math.round(100*bounds.ratio)));
    grip.setAttribute('aria-valuetext',Math.round(100*bounds.ratio)+'% editor, '+Math.round(100*(1-bounds.ratio))+'% Rainfall');
  }
  function adjust(position,bounds){
    const ratio=clamp(position,bounds.min,bounds.max)/Math.max(1,bounds.available);
    if(axis==='x')preference.columns=ratio;else preference.heights=ratio;
    refresh();
  }
  function reset(){
    if(axis==='x'){preference.columns=null;preference.forced=false;}
    else preference.heights=null;
    refresh();save();
  }
  function applyDrag(){
    if(!drag)return;
    const delta=drag.latest-drag.start;
    adjust(drag.editor+delta,drag.bounds);
  }
  grip.addEventListener('pointerdown',event=>{
    if(event.button!==0||drag)return;
    event.preventDefault();grip.focus({preventScroll:true});
    const bounds=limits(),start=axis==='x'?event.clientX:event.clientY;
    drag={id:event.pointerId,axis,start,latest:start,editor:bounds.editor,bounds};
    grip.setPointerCapture(event.pointerId);
    panels.classList.add('split-dragging');
    document.documentElement.classList.add('split-resizing');
  });
  grip.addEventListener('pointermove',event=>{
    if(!drag||drag.id!==event.pointerId||drag.axis!==axis)return;
    drag.latest=axis==='x'?event.clientX:event.clientY;
    if(!frame)frame=requestAnimationFrame(()=>{frame=0;applyDrag();});
  });
  function end(event){
    if(!drag||drag.id!==event.pointerId)return;
    if(frame){cancelAnimationFrame(frame);frame=0;}
    if(event.type==='pointerup'&&drag.axis===axis)drag.latest=axis==='x'?event.clientX:event.clientY;
    if(drag.axis===axis)applyDrag();
    drag=null;panels.classList.remove('split-dragging');
    document.documentElement.classList.remove('split-resizing');save();
  }
  for(const name of ['pointerup','pointercancel','lostpointercapture'])grip.addEventListener(name,end);
  grip.addEventListener('dblclick',reset);
  grip.addEventListener('keydown',event=>{
    const bounds=limits(),step=event.shiftKey?64:16;
    let next;
    if(event.key==='Home')next=bounds.min;
    else if(event.key==='End')next=bounds.max;
    else if(event.key==='Enter'){event.preventDefault();event.stopPropagation();reset();return;}
    else if(event.key===(axis==='x'?'ArrowLeft':'ArrowUp'))next=bounds.editor-step;
    else if(event.key===(axis==='x'?'ArrowRight':'ArrowDown'))next=bounds.editor+step;
    else return;
    event.preventDefault();event.stopPropagation();adjust(next,bounds);save();
  });
  sideButton.addEventListener('click',()=>{preference.forced=true;refresh();save();grip.focus({preventScroll:true});});
  // Only respond to outer width changes; height changes from the splitter
  // itself must not trigger a second layout on every drag frame.
  let lastWidth=-1;
  new ResizeObserver(()=>{const width=panels.clientWidth;if(width!==lastWidth){lastWidth=width;refresh();}}).observe(panels);
  desktop.addEventListener('change',refresh);
  window.addEventListener('resize',refresh);
  refresh();
  return {refresh};
}
