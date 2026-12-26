// The form for the player's pins (board-pins.mjs), used by board.html and flasher.html.
import {PIN_CHIPS, PIN_SLOTS, PIN_NONE, PIN_USUAL, pinTrouble} from './board-pins.mjs';
const el = (tag, props = {}, ...children) => {const e = document.createElement(tag); Object.assign(e, props); e.append(...children); return e;};
const choice = (value, text) => {const o = el('option', {value: String(value)}); o.textContent = text; return o;};

export function pinForm(root, {chip = 'esp32', output = 'pdm', stereo = false, onchange = () => {}} = {}) {
  const selects = {}, rows = el('div', {className: 'pin-rows'}), trouble = el('p', {className: 'warning'}), oled = el('select');
  trouble.setAttribute('role', 'status');
  const names = () => ({...(output === 'idac' ? {} : {sound: output === 'i2s' ? 'DIN of the module' : 'Buzzer / sound', sound2: output === 'i2s' ? 'BCLK' : 'Other buzzer leg (same sound, upside down)'}), ...(output === 'i2s' ? {sound3: 'LRC / WS'} : {}),
    ...(stereo ? {right: 'Right buzzer', right2: 'Its other leg'} : {}), sda: 'OLED SDA', scl: 'OLED SCL', button: 'Button', led: 'LED', ledOn: 'LED lights when the pin is'});
  const line = (text, control) => {const label = el('label'), span = el('span'); span.textContent = text; label.append(span, control); rows.append(label);};
  const value = () => {
    const pins = {};
    for (const [slot, s] of Object.entries(selects)) if (s.value !== 'usual') pins[slot] = s.value === 'none' ? null : Number(s.value);
    if (oled.value === 'look') {delete pins.sda; delete pins.scl;}
    if (oled.value === 'none') {pins.sda = null; pins.scl = null;}
    return pins;
  };
  const check = () => {
    for (const s of ['sda', 'scl']) selects[s].parentNode.hidden = oled.value !== 'set';
    const text = pinTrouble(chip, value(), {output, stereo}); trouble.textContent = text; trouble.hidden = !text;
    onchange(value(), text);
  };
  const draw = (pins = {}) => {
    const {usable, usual} = PIN_CHIPS[chip]; rows.replaceChildren(); for (const k of Object.keys(selects)) delete selects[k];
    for (const [slot, text] of Object.entries(names())) {
      const s = selects[slot] = el('select'), normal = usual[PIN_SLOTS.indexOf(slot)];
      if (slot === 'ledOn') s.append(choice('usual', `Usual (${normal ? 'high' : 'low'})`), choice(1, 'high'), choice(0, 'low'));
      else {
        if (slot !== 'sda' && slot !== 'scl') s.append(choice('usual', `Usual (${normal === PIN_NONE ? 'none' : 'GPIO' + normal})`));
        if (!['sound', 'sda', 'scl'].includes(slot) && !(output === 'i2s' && slot.startsWith('sound'))) s.append(choice('none', slot === 'sound2' || slot === 'right2' ? 'None (that leg is on GND)' : 'None'));
        s.append(...usable.map(p => choice(p, 'GPIO' + p)));
      }
      const have = pins[slot]; if (have === null) s.value = 'none'; else if (have !== undefined) s.value = String(have); else if (slot === 'sda' || slot === 'scl') s.value = String(usable[slot === 'sda' ? 0 : 1]);
      s.onchange = check;
      if (slot === 'sda') {
        oled.replaceChildren(choice('look', 'Look for it on the usual pins'), choice('set', 'On these pins'), choice('none', 'None')); oled.value = pins.sda === null ? 'none' : pins.sda === undefined ? 'look' : 'set'; oled.onchange = check;
        line('OLED', oled);
      }
      line(text, s);
    }
    check();
  };
  root.replaceChildren(rows, trouble); draw();
  return {get pins() {return value();}, get trouble() {return pinTrouble(chip, value(), {output, stereo});},
    set(next) {chip = next.chip ?? chip; output = next.output ?? output; stereo = next.stereo ?? stereo; draw(next.pins);}};
}
// What the player says it uses, as pins of the form: only what differs from the usual.
export function pinsFrom(now, usual) {
  const pins = {};
  PIN_SLOTS.forEach((slot, i) => {if (now[i] !== usual[i] && now[i] !== PIN_USUAL) pins[slot] = now[i] === PIN_NONE ? null : now[i];});
  return pins;
}
