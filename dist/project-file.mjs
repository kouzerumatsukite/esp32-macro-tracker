import {MAX_MACRO_VALUES,MAX_MACRO_BANK} from './macro-budget.mjs';
// The saved form of a project (schema 3): the same data as schema 2, without what repeats.
//   The lists of a macro stop where only the last value follows: [152, 90, 0] goes on with 0, up to step 256 or
//   the end of the longest macro that uses them.
//   true and false are 1 and 0 in them.
//   A pattern has its number of rows, and only the cells that hold something:
//     [row, voice, base], [row, voice, base, macro] or [row, voice, base, macro, volume], null = not set.
//     "off" and "cut" in place of base: the key goes up, or the voice is cut.
// Nothing is lost. The Legacy JSON export has the old form, for older trackers.
import {KEYS, macroEnd} from './key-cells.mjs';
import {packProject} from './macro-components.mjs';
const STEPS = 256, MOST_STEPS = 16384;
const shorten = list => {
  let end = list.length;
  while (end > 1 && list[end - 2] === list[end - 1]) end--;
  return list.slice(0, end).map(value => typeof value === 'boolean' ? Number(value) : value);
};
const lengthen = (list, flags, steps = STEPS) => Array.isArray(list) && list.length >= 1 && list.length <= MOST_STEPS
  ? Array.from({length: Math.max(steps, list.length)}, (_, i) => {const value = list[Math.min(i, list.length - 1)]; return flags && (value === 0 || value === 1) ? value === 1 : value;}) : list;
const FLAGS = new Set(['relative', 'on']);
const eachList = (pools, change) => Object.fromEntries(Object.entries(pools).map(([kind, pool]) => [kind, Array.isArray(pool) ? pool.map((entry, i) =>
  Array.isArray(entry) ? change(entry, false, kind, i) : entry && typeof entry === 'object'
    ? Object.fromEntries(Object.entries(entry).map(([name, list]) => [name, change(list, FLAGS.has(name), kind, i)])) : entry) : pool]));

export function compactProject(project) {
  const {macroComponents, macros, patterns, ...rest} = packProject(project);
  return {...rest, schema: 3, macros, macroComponents: eachList(macroComponents, list => shorten(list)),
    patterns: patterns.map(({rows, ...pattern}) => ({...pattern, rows: rows.length, cells: rows.flatMap((cells, row) => cells.flatMap((cell, voice) => {
      if (!cell) return [];
      const list = [row, voice, cell.key ?? cell.base, cell.macro, ...(cell.volume != null ? [cell.volume] : [])];
      while (list.length > 3 && list.at(-1) === null) list.pop();
      return [list];
    }))}))};
}
// Back to schema 2. What is not right is left for projectFromJSON to refuse.
export function expandProject(raw) {
  if (raw?.schema !== 3) return raw;
  const voices = raw.voiceCount ?? 4, whole = (n, end) => Number.isInteger(n) && n >= 0 && n < end;
  if (!whole(voices - 1, 16) || !raw.macroComponents || !Array.isArray(raw.patterns)) throw new Error('This is not a complete Macro Tracker project.');
  if(!Array.isArray(raw.macros)||raw.macros.length>MAX_MACRO_BANK||raw.patterns.length>256||Object.values(raw.macroComponents).some(pool=>!Array.isArray(pool)||pool.length>MAX_MACRO_BANK))throw new Error('Invalid project bank limits.');
  const longest = new Map();                                           // lists of long macros: how many steps they are used for
  for (const macro of Array.isArray(raw.macros) ? raw.macros : []) if (whole(macro && macroEnd(macro), MOST_STEPS + 1) && macroEnd(macro) > STEPS)
    for (const [kind, id] of Object.entries(macro.components ?? {})) longest.set(kind + id, Math.max(longest.get(kind + id) ?? 0, macroEnd(macro)));
  let expandedValues=0;
  eachList(raw.macroComponents,(list,flags,kind,i)=>{if(!Array.isArray(list)||!list.length||list.length>MOST_STEPS)throw new Error('Invalid compact register list.');expandedValues+=Math.max(STEPS,longest.get(kind+i)??0,list.length);if(expandedValues>MAX_MACRO_VALUES)throw new Error('Expert macro bank exceeds the safe aggregate memory limit.');return list;});
  return {...raw, schema: 2, macroComponents: eachList(raw.macroComponents, (list, flags, kind, i) => lengthen(list, flags, Math.max(STEPS, longest.get(kind + i) ?? 0))), patterns: raw.patterns.map(pattern => {
    if (!pattern || !whole(pattern.rows - 1, STEPS) || !Array.isArray(pattern.cells)) throw new Error('A sequence pattern has invalid rows.');
    const {cells, ...rest} = pattern, rows = Array.from({length: pattern.rows}, () => Array(voices).fill(null));
    for (const cell of cells) {
      if (!Array.isArray(cell) || cell.length < 3 || cell.length > 5 || !whole(cell[0], rows.length) || !whole(cell[1], voices)) throw new Error('A sequence pattern has an invalid cell.');
      const [row, voice, base, macro = null, volume = null] = cell;
      rows[row][voice] = {base: Object.hasOwn(KEYS, base) ? null : base, macro, ...(Object.hasOwn(KEYS, base) ? {key: base} : {}), ...(volume !== null ? {volume} : {})};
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
