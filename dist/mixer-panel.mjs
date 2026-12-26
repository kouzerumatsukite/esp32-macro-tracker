// The Mixer tab: a strip per voice with its name, pan, fader, level, mute and solo.
import {MIX_MAX, MIX_FULL, MIX_NAME, decibels} from './mixer.mjs';
export const panText = pan => pan ? (pan < 0 ? 'L ' : 'R ') + Math.round(Math.abs(pan) / 1.27) : 'Center';
// How loud a voice sounds this tick, 0 to 1 = a square wave at full volume. Meters show what is heard, after the mixer.
export function voiceLevel(sample) {
  if (!sample?.duty || !sample.volume || sample.duty === 255 && !sample.noiseFreq) return 0;
  const duty = sample.duty / 255 * (sample.noiseFreq ? .5 : 1);
  return sample.volume / 255 * 2 * Math.sqrt(duty * (1 - duty));
}
// voices() lists {name, volume, pan, muted, solo, style}. edit(voice, change, first) changes the project while a control moves, done() ends
// it. levels() has a number per voice. mute, solo and reset do what they say.
export function createMixer({root, voices, edit, done, levels, mute, solo, reset}) {
  const document = root.ownerDocument, make = (tag, className, text) => {const node = document.createElement(tag); if (className) node.className = className; if (text != null) node.textContent = text; return node;};
  let strips = [], request = 0, held = null;
  const head = make('div', 'mixer-head'), row = make('div', 'mixer-strips'), clear = make('button', 'button', 'Reset mixer');
  head.append(make('p', '', 'Volume and pan are saved with the song and come after macros and patterns. Mute and solo are only for listening. Double-click a slider to set it back.'), clear);
  clear.type = 'button'; clear.title = 'Every volume to 100 % and every pan to the center. Names stay'; clear.addEventListener('click', reset);
  root.append(head, row);
  // A drag is one step to undo, however many values it passes.
  const change = (key, voice, value) => {const id = key + voice; edit(voice, {[key]: value}, held !== id); held = id; show();};
  const finish = () => {if (held !== null) {held = null; done();}};
  function slider(className, key, voice, min, max, normal) {
    const input = make('input', className); Object.assign(input, {type: 'range', min, max, step: 1});
    input.addEventListener('input', () => {
      let value = Number(input.value);
      if (Math.abs(value - normal) <= (key === 'pan' ? 5 : 2) && input.matches(':active')) value = normal;      // snaps when dragged
      change(key, voice, value);
    });
    input.addEventListener('change', finish);
    input.addEventListener('dblclick', () => {change(key, voice, normal); finish();});
    return input;
  }
  function build(list) {
    row.replaceChildren(); row.style.setProperty('--strips', list.length);
    strips = list.map((_, voice) => {
      const strip = make('section', 'mixer-strip'), title = 'Voice ' + (voice + 1); strip.setAttribute('aria-label', title);
      const name = make('input', 'mixer-name'); Object.assign(name, {type: 'text', maxLength: MIX_NAME, placeholder: title, spellcheck: false, title: 'Name this voice'}); name.setAttribute('aria-label', title + ' name');
      name.addEventListener('change', () => {change('name', voice, name.value.trim()); finish();});
      name.addEventListener('keydown', event => {if (event.key === 'Enter') name.blur();});
      const pan = slider('mixer-pan', 'pan', voice, -127, 127, 0), place = make('output', 'mixer-place'), fader = slider('mixer-fader', 'volume', voice, 0, MIX_MAX, MIX_FULL);
      pan.setAttribute('aria-label', title + ' pan'); fader.setAttribute('aria-label', title + ' volume'); fader.setAttribute('orient', 'vertical');
      const middle = make('div', 'mixer-middle'), meter = make('div', 'mixer-meter'), bar = make('i'); meter.append(bar); meter.setAttribute('aria-hidden', 'true');
      const mark = make('span', 'mixer-mark'); mark.setAttribute('aria-hidden', 'true'); middle.append(mark, fader, meter);
      const value = make('output', 'mixer-value'), db = make('small'), buttons = make('div', 'mixer-buttons');
      const button = (text, label, click) => {const node = make('button', 'button', text); node.type = 'button'; node.title = label; node.addEventListener('click', () => click(voice)); return node;};
      const m = button('M', 'Mute ' + title, mute), s = button('S', 'Solo ' + title, solo); m.classList.add('mixer-mute'); s.classList.add('mixer-solo'); buttons.append(m, s);
      strip.append(make('span', 'mixer-number', 'V' + (voice + 1)), name, pan, place, middle, value, db, buttons); row.append(strip);
      return {strip, name, pan, place, fader, bar, value, db, m, s, level: 0};
    });
  }
  const set = (node, key, value) => {if (node[key] !== value) node[key] = value;};
  function show() {
    const list = voices(); if (strips.length !== list.length) build(list);
    list.forEach((v, i) => {
      const s = strips[i]; s.strip.style.cssText = v.style;
      if (document.activeElement !== s.name) set(s.name, 'value', v.name);
      set(s.pan, 'value', String(v.pan)); set(s.fader, 'value', String(v.volume)); set(s.place, 'textContent', panText(v.pan));
      set(s.value, 'textContent', v.volume + ' %'); set(s.db, 'textContent', decibels(v.volume));
      s.fader.setAttribute('aria-valuetext', v.volume + ' percent, ' + decibels(v.volume)); s.pan.setAttribute('aria-valuetext', panText(v.pan));
      s.strip.classList.toggle('muted', v.muted); s.m.setAttribute('aria-pressed', String(v.muted)); s.s.setAttribute('aria-pressed', String(v.solo));
    });
    clear.disabled = !list.some(v => v.volume !== MIX_FULL || v.pan);
  }
  function animate() {
    request = 0; if (root.hidden) return;
    const now = levels(); let moving = false;
    strips.forEach((s, i) => {
      const target = Math.min(1, now[i] ?? 0), level = Math.max(target, s.level * .86); if (level > .002) moving = true;
      if (Math.abs(level - s.level) > .001 || !level !== !s.level) s.bar.style.transform = 'scaleY(' + level.toFixed(3) + ')';
      s.level = level < .002 ? 0 : level;
    });
    if (moving) wake();
  }
  // Called for every tick that is heard; sleeps while nothing sounds.
  function wake() {if (!request && !root.hidden) request = requestAnimationFrame(animate);}
  return {show, wake, busy: () => held !== null};
}
