// The lines as a table for spreadsheets. It can be edited there and read back in. Supplier Scorecard is meant to read the same columns.
import { counts, daysLate, isOnTime, isOpen } from './track.js';

export const COLUMNS = {
  po: 'po_number', line: 'line', item: 'item', supplier: 'supplier', quantity: 'quantity', part: 'quantity_received',
  ordered: 'order_date', promised: 'promised_date', actual: 'actual_date', status: 'status', owner: 'owner_furnished', notes: 'notes',
};
const NEEDED = ['po', 'item', 'supplier', 'quantity', 'promised', 'status'];

/** Text that a spreadsheet would run as a formula gets an apostrophe in front. Reading takes it off again. */
const RISKY = /^'*[=+\-@\t\r]/;
function cell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  const text = RISKY.test(value) ? `'${value}` : value;
  return /[",;\r\n\t]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** How much is here: all of it, none of it, or what was typed for a partial delivery (blank when nobody typed it). */
const received = (line) => (!isOpen(line) ? line.quantity : line.status === 'Partial' ? line.part : 0);

export function linesToCsv(lines, today) {
  const rows = lines.map((l) => [
    ...Object.keys(COLUMNS).map((key) => (key === 'part' ? received(l) : l[key])),
    // Blank means it doesn't count yet.
    l.promised ? daysLate(l, today) : null, counts(l, today) ? isOnTime(l, today) : null,
  ]);
  return [[...Object.values(COLUMNS), 'days_late', 'on_time'], ...rows].map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n';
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
  let at = 1;
  let start = 1;
  const endCell = () => { row.push(value); value = ''; };
  const endRow = () => { endCell(); if (row.some((c) => c.trim())) rows.push({ row: start, cells: row }); row = []; start = at; };
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '\n') at += 1;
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

/** Reads a file of lines. Columns can be in any order, and calculated or unknown ones are skipped. */
export function linesFromCsv(text) {
  if (text.includes('\uFFFD')) throw new Error('Some letters in this file can’t be read. In Excel, save it as “CSV UTF-8”.');
  const [head, ...rows] = parse(text);
  if (!head || !rows.length) throw new Error('This file has no rows under its headings.');
  const names = head.cells.map((c) => c.trim().toLowerCase().replace(/[\s-]+/g, '_'));
  const lost = NEEDED.map((key) => COLUMNS[key]).filter((name) => !names.includes(name));
  if (lost.length) throw new Error(`This file has no column called ${lost.join(' or ')}. Save the lines as CSV first to see the columns.`);
  const clean = (value = '') => (RISKY.test(value) && value.startsWith("'") ? value.slice(1) : value);
  const found = Object.entries(COLUMNS).filter(([, name]) => names.includes(name));
  return rows.map(({ row, cells }) => ({ row, raw: Object.fromEntries(found.map(([key, name]) => [key, clean(cells[names.indexOf(name)])])) }));
}
