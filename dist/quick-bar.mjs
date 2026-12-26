// A bar at the bottom of small screens: play or pause from anywhere, see what is playing, and jump
// between the song order, the table and Rainfall. CSS shows it only on narrow screens.
export const QUICK_PLACES = [
  {id: 'song', label: 'Song', target: 'song-controls'},
  {id: 'table', label: 'Notes', target: 'voice-scope-panel'},
  {id: 'rain', label: 'Rain', target: 'rain-panel'}
];
// The place whose top edge was passed last. A little slack, so a jump lands inside its own place.
export function placeInView(tops, slack = 24) {
  let current = 0;
  tops.forEach((top, i) => { if (top <= slack) current = i; });
  return current;
}

// onPlace(id) runs before a jump, to show a place that is hidden behind the mixer.
export function createQuickBar({document, onPlay, onPlace = () => {}}) {
  const bar = document.createElement('nav');
  bar.id = 'quick-bar';
  bar.className = 'quick-bar';
  bar.setAttribute('aria-label', 'Quick controls');
  bar.innerHTML = `<button type="button" class="quick-play"></button><span class="quick-now"></span>
    <div class="quick-places">${QUICK_PLACES.map(p => `<button type="button" data-place="${p.id}">${p.label}</button>`).join('')}</div>`;
  const play = bar.querySelector('.quick-play'), now = bar.querySelector('.quick-now');
  const buttons = [...bar.querySelectorAll('[data-place]')];
  const view = document.defaultView;
  let table = QUICK_PLACES[1].target;
  const targets = () => QUICK_PLACES.map((p, i) => i === 1 ? table : p.target);
  const tops = () => targets().map(id => {const box = document.getElementById(id)?.getBoundingClientRect(); return box?.height ? box.top : Infinity;});
  const mark = () => {
    if (!bar.offsetParent && view.getComputedStyle(bar).display === 'none') return;
    const atEnd = view.innerHeight + view.scrollY >= document.documentElement.scrollHeight - 2;
    const places = tops(), current = atEnd ? places.findLastIndex(top => top < Infinity) : placeInView(places);
    buttons.forEach((b, i) => { const on = String(i === current); if (b.getAttribute('aria-current') !== on) b.setAttribute('aria-current', on); });
  };
  play.addEventListener('click', onPlay);
  buttons.forEach((b, i) => b.addEventListener('click', () => {
    const calm = view.matchMedia('(prefers-reduced-motion: reduce)').matches;
    onPlace(QUICK_PLACES[i].id);
    document.getElementById(targets()[i])?.scrollIntoView({behavior: calm ? 'auto' : 'smooth', block: 'start'});
  }));
  let waiting = false;
  view.addEventListener('scroll', () => {
    if (waiting) return;
    waiting = true;
    view.requestAnimationFrame(() => { waiting = false; mark(); });
  }, {passive: true});
  document.body.append(bar);
  let last = '';
  return {
    // Cheap enough to call for every painted frame: it touches the page only after a change.
    update({playing, playLabel, playIcon, text, tableLabel, tableTarget = QUICK_PLACES[1].target}) {
      const key = [playing, playLabel, text, tableLabel].join('\n');
      if (key === last) return;
      last = key; table = tableTarget;
      play.innerHTML = playIcon;
      play.setAttribute('aria-label', playLabel);
      now.textContent = now.title = text;
      buttons[1].textContent = tableLabel;
      mark();
    }
  };
}
