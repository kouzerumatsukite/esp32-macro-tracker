// A one-octave piano uses the tracker's native quarter-semitone base units.
// Pointer IDs are independent so simultaneous fingers (even on one key) work.
import {pitchLabel} from './engine.mjs';
const BLACK = new Map([[1,1],[3,2],[6,4],[8,5],[10,6]]);
export const MIN_PIANO_OCTAVE = 1, MAX_PIANO_OCTAVE = 8;
export function pianoKeys(octave) {
  const oct=Math.max(MIN_PIANO_OCTAVE,Math.min(MAX_PIANO_OCTAVE,Number.isFinite(octave)?Math.trunc(octave):4));
  let white=0;
  return Array.from({length:12},(_,n)=>{
    const pitch=(oct-1)*48+n*4, black=BLACK.has(n);
    return {pitch,label:pitchLabel(pitch),black,position:black?BLACK.get(n):white++};
  });
}
export function pianoContacts(press,release) {
  const held=new Map();
  return {
    down(id,pitch) {
      if(held.has(id))return false;
      held.set(id,pitch);press(id,pitch);return true;
    },
    up(id) {
      if(!held.delete(id))return false;
      release(id);return true;
    },
    clear(releaseNotes=true) {
      for(const id of [...held.keys()]){
        if(releaseNotes)this.up(id);
        else held.delete(id);
      }
    },
    pitches(){return new Set(held.values());},
    has(id){return held.has(id);}
  };
}
export function installTouchPiano(root,{press,release,octave=4}) {
  const keys=root.querySelector('.touch-piano-keys');
  const low=root.querySelector('[data-octave="-1"]'), high=root.querySelector('[data-octave="1"]');
  const value=root.querySelector('.touch-piano-octave');
  const contacts=pianoContacts(press,release);
  let buttons=[],lastActive='';
  const pointers=new Map();
  const sync=()=>{
    const active=contacts.pitches(),signature=[...active].sort((a,b)=>a-b).join(',');
    if(signature===lastActive)return;
    lastActive=signature;
    for(const key of buttons){
      const on=active.has(Number(key.dataset.pitch));
      key.classList.toggle('held',on);key.setAttribute('aria-pressed',String(on));
    }
  };
  function clear(releaseNotes=true){
    contacts.clear(releaseNotes);
    pointers.clear();
    sync();
  }
  function render(){
    value.textContent='C'+octave+'–B'+octave;
    low.disabled=octave<=MIN_PIANO_OCTAVE; high.disabled=octave>=MAX_PIANO_OCTAVE;
    buttons=pianoKeys(octave).map(key=>{
      const button=document.createElement('button');
      button.type='button';button.className='touch-piano-key '+(key.black?'black':'white');
      button.dataset.pitch=String(key.pitch);button.style.setProperty('--key-position',String(key.position));
      button.setAttribute('aria-label','Play '+key.label);button.setAttribute('aria-pressed','false');
      button.title=key.label;button.textContent=key.label;
      return button;
    });
    keys.replaceChildren(...buttons);lastActive='';sync();
  }
  function changeOctave(delta){
    clear();octave=Math.min(MAX_PIANO_OCTAVE,Math.max(MIN_PIANO_OCTAVE,octave+delta));render();
  }
  low.addEventListener('click',()=>changeOctave(-1));high.addEventListener('click',()=>changeOctave(1));
  const findKey=target=>target.closest?.('.touch-piano-key');
  const pointerId=event=>'touch-piano:'+event.pointerId;
  keys.addEventListener('pointerdown',event=>{
    const key=findKey(event.target);
    if(!key || event.button!==0)return;
    event.preventDefault();
    // Capture allows releasing outside the keyboard without stuck notes.
    keys.setPointerCapture(event.pointerId);
    const id=pointerId(event);
    pointers.set(id,key);contacts.down(id,Number(key.dataset.pitch));sync();
  });
  const finish=event=>{
    const id=pointerId(event);
    pointers.delete(id);contacts.up(id);sync();
  };
  for(const name of ['pointerup','pointercancel','lostpointercapture'])keys.addEventListener(name,finish);
  keys.addEventListener('pointermove',event=>{
    const id=pointerId(event);
    if(!pointers.has(id))return;
    // Glissando, including moving from a black to a white key.
    const key=findKey(document.elementFromPoint(event.clientX,event.clientY));
    const target=key&&keys.contains(key)?key:null;
    if(target===pointers.get(id))return;
    contacts.up(id);pointers.set(id,target);
    if(target)contacts.down(id,Number(target.dataset.pitch));
    sync();
  });
  // Native keyboard accessibility: hold Space or Enter on a focused key.
  keys.addEventListener('keydown',event=>{
    const key=findKey(event.target);
    if(!key||!['Space','Enter'].includes(event.code))return;
    event.preventDefault();event.stopPropagation();
    if(!event.repeat){contacts.down('touch-piano:key:'+event.code,Number(key.dataset.pitch));sync();}
  });
  keys.addEventListener('keyup',event=>{
    const id='touch-piano:key:'+event.code;
    if(!contacts.has(id))return;
    event.preventDefault();event.stopPropagation();contacts.up(id);sync();
  });
  keys.addEventListener('focusout',()=>{
    for(const code of ['Space','Enter'])contacts.up('touch-piano:key:'+code);
    sync();
  });
  render();
  return {clear};
}
