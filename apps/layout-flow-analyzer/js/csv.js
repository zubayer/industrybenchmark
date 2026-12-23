// Reading and writing CSV. Cells are always treated as plain text.
import { MAX_DEPARTMENTS, POSITIONS, addDepartment, blankTrips } from './model.js';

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
const PLAIN_NUMBER = /^-?[\d.]+$/;
const guard = (text) => (FORMULA.test(text) && !PLAIN_NUMBER.test(text) ? `'${text}` : text);
const unguard = (text) => (text.startsWith("'") && FORMULA.test(text) ? text.slice(1) : text);

export function toCsv(rows) {
  return `${rows.map((cells) => cells.map((value) => {
    const text = guard(String(value));
    return /[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  }).join(',')).join('\r\n')}\r\n`;
}

const POSITION_HEADINGS = { Ax: 'A x', Ay: 'A y', Bx: 'B x', By: 'B y' };
const simple = (text) => text.toLowerCase().replace(/layout|[^a-z]/g, '');

function readNames(cells) {
  const names = cells.map((cell) => unguard(cell.trim()));
  if (names.length > MAX_DEPARTMENTS) throw new Error(`This tool handles up to ${MAX_DEPARTMENTS} departments and the list has ${names.length}.`);
  const seen = new Set();
  for (const name of names) {
    if (!name) throw new Error('A department has no name.');
    if (seen.has(name.toLowerCase())) throw new Error(`The department "${name}" is listed twice.`);
    seen.add(name.toLowerCase());
  }
  return names;
}

/**
 * Reads either table that this tool writes.
 * From-to chart: names across the top and down the side, one row per "from" department. Gives { names, trips }.
 * Positions: a heading line with department, A x, A y, B x, B y. Without the B columns, B starts as a copy of A. Gives { names, positions }.
 */
export function tableFromCsv(text) {
  const [heading, ...rows] = parseCsv(text);
  if (!heading) throw new Error('There is nothing in it.');
  if (!rows.length) throw new Error('It has a heading line but no departments.');
  const names = readNames(rows.map((cells) => cells[0] ?? ''));
  const at = heading.map(simple);
  const column = (field) => at.findIndex((h, i) => i > 0 && h === field.toLowerCase());
  const plain = { x: at.indexOf('x'), y: at.indexOf('y') };
  const isPositions = (column('Ax') > 0 && column('Ay') > 0) || (plain.x > 0 && plain.y > 0);
  if (isPositions) {
    const place = (field) => (column(field) > 0 ? column(field) : column(`A${field[1]}`) > 0 ? column(`A${field[1]}`) : plain[field[1]]);
    return { names, positions: rows.map((cells) => Object.fromEntries(POSITIONS.map((field) => [field, unguard((cells[place(field)] ?? '').trim())]))) };
  }
  const across = readNames(heading.slice(1).filter((cell, i, all) => cell.trim() || all.slice(i).some((c) => c.trim())));
  const lower = names.map((n) => n.toLowerCase());
  const columns = across.map((name) => lower.indexOf(name.toLowerCase()));
  const missing = across.find((_, i) => columns[i] < 0) ?? names.find((n) => !across.some((a) => a.toLowerCase() === n.toLowerCase()));
  if (missing) throw new Error(`The names across the top and down the side must match. "${missing}" is only in one of them.`);
  const trips = blankTrips(names.length);
  rows.forEach((cells, from) => columns.forEach((to, i) => {
    if (from !== to) trips[from][to] = unguard((cells[i + 1] ?? '').trim());
  }));
  return { names, trips };
}

export const tripsToCsv = ({ departments, trips }) => toCsv([
  ['From / To', ...departments.map((d) => d.name.trim())],
  ...departments.map((d, from) => [d.name.trim(), ...departments.map((_, to) => (from === to ? '' : trips[from][to].trim()))]),
]);

export const positionsToCsv = ({ departments }) => toCsv([
  ['Department', ...POSITIONS.map((field) => POSITION_HEADINGS[field])],
  ...departments.map((d) => [d.name.trim(), ...POSITIONS.map((field) => d[field].trim())]),
]);

/** Put an imported table into the plan. Departments whose name matches keep what they had, and ones not in the table are left out. */
export function mergeTable(plan, table) {
  const old = new Map(plan.departments.map((d, i) => [d.name.trim().toLowerCase(), i]));
  const from = table.names.map((name) => old.get(name.toLowerCase()) ?? -1);
  let next = {
    departments: table.names.flatMap((name, i) => (from[i] < 0 ? [] : [{ ...plan.departments[from[i]], name }])),
    trips: [],
  };
  // New departments stand on free points until their positions are typed in.
  const fresh = table.names.filter((_, i) => from[i] < 0);
  next.trips = blankTrips(next.departments.length);
  for (const name of fresh) next = addDepartment(next, name);
  const byName = new Map(next.departments.map((d) => [d.name, d]));
  return {
    departments: table.names.map((name, i) => ({ ...byName.get(name), ...table.positions?.[i] })),
    trips: table.trips ?? table.names.map((_, i) => table.names.map((__, j) => (i !== j && from[i] >= 0 && from[j] >= 0 ? plan.trips[from[i]][from[j]] : ''))),
    added: fresh.length,
    removed: plan.departments.length - table.names.length + fresh.length,
  };
}
