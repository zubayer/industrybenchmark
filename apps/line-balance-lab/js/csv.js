// Reading and writing CSV. Cells are always treated as plain text.
import { COLUMNS, parsePredecessors, readNumber } from './graph.js';

/** Split comma or tab separated text into rows of cells. Handles quotes, and separators or line breaks inside them. */
export function parseCsv(text) {
  const source = text.replace(/^\uFEFF/, '');
  const comma = source.split(/\r?\n/, 1)[0].includes('\t') ? '\t' : ','; // cells copied from a spreadsheet arrive with tabs
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const endCell = () => { row.push(cell); cell = ''; };
  const endRow = () => { endCell(); rows.push(row); row = []; };
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (source[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; } else if (c === comma) endCell();
    else if (c === '\n') endRow();
    else if (c !== '\r') cell += c;
  }
  if (quoted) throw new Error('A quote mark is never closed.');
  if (cell || row.length) endRow();
  return rows.filter((r) => r.some((value) => value.trim()));
}

// Spreadsheets run cells that start with these characters as formulas. A leading apostrophe stops that.
const FORMULA = /^'*[=+\-@\t]/;
const guard = (text) => (FORMULA.test(text) ? `'${text}` : text);
const unguard = (text) => (text.startsWith("'") && FORMULA.test(text) ? text.slice(1) : text);

export function toCsv(rows) {
  return `${rows.map((cells) => cells.map((value) => {
    const text = guard(String(value));
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }).join(',')).join('\r\n')}\r\n`;
}

const HEADINGS = {
  id: /^(id|task|task id|element|no\.?)$/,
  description: /^(description|name|task name|work)$/,
  time: /^((standard |task )?time|seconds|minutes)( ?\(.*\))?$/,
  predecessors: /^((immediate )?predecessors?|after|comes after)$/,
};

/** CSV text to task rows. With a heading line the columns can be in any order; without one they are id, description, time, predecessors. */
export function rowsFromCsv(text) {
  const rows = parseCsv(text);
  if (!rows.length) throw new Error('There are no tasks in it.');
  const heading = rows[0].map((h) => h.trim().toLowerCase());
  let at = Object.fromEntries(COLUMNS.map((c) => [c, heading.findIndex((h) => HEADINGS[c].test(h))]));
  const named = at.id >= 0 && at.time >= 0;
  if (named) rows.shift();
  else if (readNumber(rows[0][2]) > 0) at = { id: 0, description: 1, time: 2, predecessors: 3 };
  else throw new Error('The first line must name the columns: id, description, time, predecessors.');
  if (!rows.length) throw new Error('It has a heading line but no tasks.');
  // A predecessor list with unquoted commas spills into the cells after it when it is the last column.
  const spills = !named || at.predecessors === heading.length - 1;
  return rows.map((cells) => {
    const row = Object.fromEntries(COLUMNS.map((c) => [c, unguard((cells[at[c]] ?? '').trim())]));
    if (spills) row.predecessors = [row.predecessors, ...cells.slice(at.predecessors + 1)].join(',');
    return { ...row, predecessors: parsePredecessors(row.predecessors).join(', ') };
  });
}

export const rowsToCsv = (rows) => toCsv([COLUMNS, ...rows.map((row) => COLUMNS.map((c) => (
  c === 'predecessors' ? parsePredecessors(row[c]).join(';') : String(row[c] ?? '').trim())))]);

/** The finished plans as one table, one line per station and rule. */
export const stationsToCsv = (plans, { names, unit, takt }) => toCsv([
  ['Rule', 'Station', 'Tasks', `Station time (${unit})`, `Idle time (${unit})`, `Takt time (${unit})`],
  ...plans.flatMap((plan) => plan.stations.map((s, i) => [names[plan.rule], i + 1, s.tasks.map((t) => t.id).join(' '), s.time, s.idle, Number(takt.toPrecision(12))])),
]);
