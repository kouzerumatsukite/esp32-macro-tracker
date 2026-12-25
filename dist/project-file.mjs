// The saved form of a project (schema 3): the same data as schema 2, without what repeats.
//   Lists of 256 steps stop where only the last value follows: [152, 90, 0] goes on with 0.
//   true and false are 1 and 0 in them.
//   A pattern has its number of rows, and only the cells that hold something:
//     [row, voice, base], [row, voice, base, macro] or [row, voice, base, macro, volume], null = not set.
// Nothing is lost. The Legacy JSON export has the old form, for older trackers.
import {packProject} from './macro-components.mjs';
const STEPS = 256;
const shorten = list => {
  let end = list.length;
  while (end > 1 && list[end - 2] === list[end - 1]) end--;
  return list.slice(0, end).map(value => typeof value === 'boolean' ? Number(value) : value);
};
const lengthen = (list, flags) => Array.isArray(list) && list.length >= 1 && list.length <= STEPS
  ? Array.from({length: STEPS}, (_, i) => {const value = list[Math.min(i, list.length - 1)]; return flags && (value === 0 || value === 1) ? value === 1 : value;}) : list;
const FLAGS = new Set(['relative', 'on']);
const eachList = (pools, change) => Object.fromEntries(Object.entries(pools).map(([kind, pool]) => [kind, Array.isArray(pool) ? pool.map(entry =>
  Array.isArray(entry) ? change(entry, false) : entry && typeof entry === 'object'
    ? Object.fromEntries(Object.entries(entry).map(([name, list]) => [name, change(list, FLAGS.has(name))])) : entry) : pool]));

export function compactProject(project) {
  const {macroComponents, macros, patterns, ...rest} = packProject(project);
  return {...rest, schema: 3, macros, macroComponents: eachList(macroComponents, shorten),
    patterns: patterns.map(({rows, ...pattern}) => ({...pattern, rows: rows.length, cells: rows.flatMap((cells, row) => cells.flatMap((cell, voice) => {
      if (!cell) return [];
      const list = [row, voice, cell.base, cell.macro, ...(cell.volume != null ? [cell.volume] : [])];
      while (list.length > 3 && list.at(-1) === null) list.pop();
      return [list];
    }))}))};
}
// Back to schema 2. What is not right is left for projectFromJSON to refuse.
export function expandProject(raw) {
  if (raw?.schema !== 3) return raw;
  const voices = raw.voiceCount ?? 4, whole = (n, end) => Number.isInteger(n) && n >= 0 && n < end;
  if (!whole(voices - 1, 16) || !raw.macroComponents || !Array.isArray(raw.patterns)) throw new Error('This is not a complete Macro Tracker project.');
  return {...raw, schema: 2, macroComponents: eachList(raw.macroComponents, lengthen), patterns: raw.patterns.map(pattern => {
    if (!pattern || !whole(pattern.rows - 1, STEPS) || !Array.isArray(pattern.cells)) throw new Error('A sequence pattern has invalid rows.');
    const {cells, ...rest} = pattern, rows = Array.from({length: pattern.rows}, () => Array(voices).fill(null));
    for (const cell of cells) {
      if (!Array.isArray(cell) || cell.length < 3 || cell.length > 5 || !whole(cell[0], rows.length) || !whole(cell[1], voices)) throw new Error('A sequence pattern has an invalid cell.');
      const [row, voice, base, macro = null, volume = null] = cell;
      rows[row][voice] = {base, macro, ...(volume !== null ? {volume} : {})};
    }
    return {...rest, rows};
  })};
}

// JSON that people can read and compare: short things stay on one line, and long lists fill their lines
// instead of taking one for every number.
export function tidyJSON(value, width = 110, indent = '') {
  const flat = JSON.stringify(value);
  if (value === null || typeof value !== 'object' || flat.length + indent.length <= width) return flat;
  const inner = indent + '  ';
  if (!Array.isArray(value)) return '{\n' + Object.entries(value).filter(([, item]) => item !== undefined).map(([key, item]) =>
    inner + JSON.stringify(key) + ': ' + tidyJSON(item, width, inner)).join(',\n') + '\n' + indent + '}';
  const small = value.every(item => item === null || typeof item !== 'object' || (Array.isArray(item) && item.length <= 5 && item.every(v => v === null || typeof v !== 'object')));
  if (!small) return '[\n' + value.map(item => inner + tidyJSON(item, width, inner)).join(',\n') + '\n' + indent + ']';
  const lines = [];
  for (const item of value) {
    const text = JSON.stringify(item), last = lines.length - 1;
    if (last >= 0 && lines[last].length + text.length + 2 <= width) lines[last] += ', ' + text; else lines.push(inner + text);
  }
  return '[\n' + lines.join(',\n') + '\n' + indent + ']';
}
