// One table per log and one of periods. Each can be edited in a spreadsheet and read back in.
import { track } from './evm.js';
import { LOGS, daysOpen, hasDates, isOverdue } from './logs.js';

const HEADERS = {
  number: 'number', title: 'title', sent: 'date_sent', due: 'due_date', status: 'status', closed: 'closed_date', ball: 'ball_in_court', notes: 'notes',
  cost: 'cost_change', days: 'days_change', location: 'location', trade: 'trade', photo: 'photo_note',
};
const PERIOD_HEADERS = { date: 'status_date', pv: 'pv_total', ev: 'ev_total', ac: 'ac_total', fell: 'correction' };
const headersOf = (list) => (list === 'periods' ? PERIOD_HEADERS : Object.fromEntries(LOGS[list].fields.map((f) => [f.key, HEADERS[f.key]])));

/** Text that a spreadsheet would run as a formula gets an apostrophe in front. Reading takes it off again. */
const RISKY = /^'*[=+\-@\t\r]/;
function cell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return String(Number(value.toFixed(6)));
  const text = RISKY.test(value) ? `'${value}` : value;
  return /[",;\r\n\t]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
const table = (rows) => rows.map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n';

export function logToCsv(list, items, today) {
  const headers = headersOf(list);
  const extra = hasDates(list) ? ['days_open', 'overdue'] : [];
  return table([
    [...Object.values(headers), ...extra],
    ...items.map((i) => [...Object.keys(headers).map((key) => i[key]), ...(extra.length ? [daysOpen(list, i, today), isOverdue(list, i, today) ? 'yes' : 'no'] : [])]),
  ]);
}

export function periodsToCsv({ budget, changes, periods }) {
  const results = ['cv', 'sv', 'cpi', 'spi', 'eac', 'etc', 'vac'];
  return table([
    [...Object.values(PERIOD_HEADERS), 'bac', ...results],
    ...track(budget, changes, periods).map((p) => [p.date, p.pv, p.ev, p.ac, p.fell ? 'yes' : 'no', p.bac, ...results.map((key) => p.results?.[key])]),
  ]);
}

/** Splits delimited text into rows of cells, with quotes, line breaks inside quotes, and commas, semicolons or tabs. */
export function parse(source) {
  const text = source.replace(/^\uFEFF/, '');
  const top = text.split(/\r?\n/, 1)[0];
  const [mark] = [',', ';', '\t'].sort((a, b) => top.split(b).length - top.split(a).length);
  const rows = [];
  let row = [];
  let value = '';
  let quoted = false;
  let line = 1;
  let start = 1;
  const endCell = () => { row.push(value); value = ''; };
  const endRow = () => { endCell(); if (row.some((c) => c.trim())) rows.push({ line: start, cells: row }); row = []; start = line; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\n') line += 1;
    if (quoted) {
      if (c !== '"') value += c;
      else if (text[i + 1] === '"') { value += '"'; i += 1; } else quoted = false;
    } else if (c === '"' && !value) quoted = true;
    else if (c === mark) endCell();
    else if (c === '\n') endRow();
    else if (c !== '\r' || text[i + 1] !== '\n') value += c;
  }
  if (quoted) throw new Error('A quotation mark in this file is never closed.');
  if (value || row.length) endRow();
  return rows;
}

/** Reads a file for one log. Columns can be in any order, and calculated or unknown ones are skipped. */
export function rowsFromCsv(list, text) {
  const [head, ...rows] = parse(text);
  if (!head || !rows.length) throw new Error('This file has no rows under its headings.');
  const names = head.cells.map((c) => c.trim().toLowerCase().replace(/[\s-]+/g, '_'));
  const headers = headersOf(list);
  const needed = list === 'periods' ? ['date', 'pv', 'ev', 'ac'] : ['number', 'title', 'status', ...(hasDates(list) ? ['sent'] : [])];
  const lost = needed.map((key) => headers[key]).filter((name) => !names.includes(name));
  if (lost.length) throw new Error(`This file has no column called ${lost.join(' or ')}. Save this table as CSV first to see the columns.`);
  const clean = (value = '') => (RISKY.test(value) && value.startsWith("'") ? value.slice(1) : value);
  return rows.map(({ line, cells }) => ({ line, raw: Object.fromEntries(Object.entries(headers).filter(([, name]) => names.includes(name)).map(([key, name]) => [key, clean(cells[names.indexOf(name)])])) }));
}
