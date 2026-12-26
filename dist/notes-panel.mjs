// What a song is about, next to the song. Notes are plain text in the project:
// "# " starts a section, and a line that starts with a time (1:07) belongs to that moment.
// Sections of {title, lines}; a line is {text}, or {text, time, seconds}.
export function readNotes(text) {
  const sections = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.trim(), title = /^#+\s+(.+)$/.exec(line);
    if (title) {sections.push({title: title[1], lines: []}); continue;}
    if (!line) continue;
    if (!sections.length) sections.push({title: '', lines: []});
    const time = /^((?:\d+:)?\d{1,3}:[0-5]\d)(?:\s+(.*))?$/.exec(line);
    sections.at(-1).lines.push(time ? {text: time[2] ?? '', time: time[1], seconds: time[1].split(':').reduce((sum, n) => sum * 60 + Number(n), 0)} : {text: line});
  }
  return sections;
}

// Notes have whole seconds, so a part may start a moment after its time: take a pattern that starts within that second.
// Only complete, standalone HTTP(S) URLs become links. All other note
// content stays text, never a fragment of executable HTML.
export function noteLink(text) {
  if(!/^https?:\/\/[^\s<>]+$/i.test(text))return null;
  try {
    const url=new URL(text);
    return url.username||url.password?null:url.href;
  } catch {return null;}
}

export function rowForTime(rows, seconds, hz) {
  const from = seconds * hz - 1e-6, first = rows.findIndex(r => r.tick >= from);
  if (first < 0) return rows.length - 1;
  for (let i = first; i < rows.length && rows[i].tick < from + hz; i++) if (rows[i].row === 0) return i;
  return first;
}

export const clock = seconds => Math.floor(seconds / 60) + ':' + String(Math.floor(seconds % 60)).padStart(2, '0');

const HINT = `# The story
What is this song about?

# Listen along
0:00 The beginning.
0:12 A line that starts with a time can be clicked.`;

// read() and write(text) are the notes of the open project, now() is the playing time in seconds or null, go(seconds) moves the player.
export function createNotesPanel({root, button, limit, read, write, now, go}) {
  const document = root.ownerDocument, KEY = 'tracker-notes-open';
  let shown = null, editing = false, marked = null, moments = [];
  let open = false;
  try {open = localStorage.getItem(KEY) === 'true';} catch {}
  const make = (tag, className, text) => {const node = document.createElement(tag); if (className) node.className = className; if (text != null) node.textContent = text; return node;};
  const action = (label, className, click) => {const node = make('button', 'button ' + className, label); node.type = 'button'; node.addEventListener('click', click); return node;};

  function view(text) {
    const head = make('div', 'song-notes-head'), body = make('div', 'song-notes-body');
    head.append(make('strong', '', 'About this song'), action(text ? 'Edit' : 'Write notes', 'notes-edit', edit), action('Close', 'notes-close', () => show(false)));
    moments = [];
    for (const {title, lines} of readNotes(text)) {
      const section = make('section', 'song-notes-part');
      if (title) section.append(make('h3', '', title));
      for (const line of lines) {
        if (line.seconds == null) {
          const p=make('p',''),url=noteLink(line.text);
          if(url){
            const link=make('a','song-notes-link',line.text);
            link.href=url;link.target='_blank';link.rel='noopener noreferrer';
            p.append(link);
          }else p.textContent=line.text;
          section.append(p);continue;
        }
        const row = make('button', 'song-notes-moment'); row.type = 'button';
        row.append(make('span', '', line.time), make('span', '', line.text));
        row.title = 'Go to ' + line.time;
        row.addEventListener('click', () => go(line.seconds));
        section.append(row); moments.push({seconds: line.seconds, row});
      }
      body.append(section);
    }
    if (!text) body.append(make('p', 'song-notes-empty', 'Nothing here yet. What is the song about, how is it built, what should people listen for?'));
    moments.sort((a, b) => a.seconds - b.seconds); marked = null;
    root.replaceChildren(head, body);
    follow(now());
  }

  function edit() {
    editing = true;
    const head = make('div', 'song-notes-head'), field = make('textarea', 'song-notes-field'), help = make('p', 'song-notes-help', 'Start a line with # for a heading, or with a time such as 0:12 to seek. A standalone web URL becomes a link.');
    field.value = read(); field.maxLength = limit; field.placeholder = HINT; field.setAttribute('aria-label', 'Song notes');
    const done = keep => {editing = false; shown = null; if (keep) write(field.value.replace(/\s+$/, '')); sync(); root.querySelector('.notes-edit')?.focus();};
    const time = action('Insert time', 'notes-time', () => {
      const at = field.selectionStart, line = at && field.value[at - 1] !== '\n' ? '\n' : '';
      field.setRangeText(line + clock(now() ?? 0) + ' ', at, field.selectionEnd, 'end');
      field.focus();
    });
    time.title = 'Put the playing time here';
    head.append(make('strong', '', 'About this song'), time, action('Cancel', 'notes-cancel', () => done(false)), action('Done', 'notes-done', () => done(true)));
    field.addEventListener('keydown', event => {
      event.stopPropagation();
      if (event.key === 'Escape') {event.preventDefault(); done(false);}
      else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {event.preventDefault(); done(true);}
    });
    root.replaceChildren(head, field, help);
    field.focus(); field.setSelectionRange(0, 0); field.scrollTop = 0;
  }

  // The moment that is playing lights up.
  function follow(seconds) {
    if (!open || editing) return;
    const current = seconds == null ? null : moments.findLast(m => m.seconds <= seconds + .001)?.row ?? null;
    if (current === marked) return;
    marked?.classList.remove('now'); marked?.removeAttribute('aria-current');
    marked = current;
    marked?.classList.add('now'); marked?.setAttribute('aria-current', 'true');
  }

  function sync() {
    const text = read(), label = text ? 'What this song is about' : 'Write what this song is about';
    button.classList.toggle('has-notes', Boolean(text));
    if (button.title !== label) {button.title = label; button.setAttribute('aria-label', text ? 'Story: ' + label.toLowerCase() : label);}
    button.setAttribute('aria-expanded', String(open));
    root.hidden = !open;
    if (!open || editing || shown === text) return;
    shown = text; view(text);
  }
  function show(value) {
    if (editing && !value) return;                              // an unfinished text is not thrown away
    open = value; try {localStorage.setItem(KEY, String(open));} catch {}
    sync();
  }
  button.addEventListener('click', () => show(!open));
  sync();
  return {sync, follow, show, isEditing: () => editing};
}
