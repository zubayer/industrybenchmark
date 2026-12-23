// The comparison as a table for spreadsheets. It can be edited there and read back in. Also reads on-time results from Delivery and Material Tracker.
import { CRITERIA, defectPercent, landedCosts, rank } from './score.js';

export const COLUMNS = {
  name: 'supplier', otd: 'on_time_percent', defects: 'defects', unit: 'defect_unit', price: 'unit_price', freight: 'freight_per_unit',
  other: 'other_cost_per_unit', lead: 'lead_time_days', included: 'in_comparison', notes: 'notes',
};
/** The same in every row, so that one table holds the whole comparison. */
const WEIGHT_COLUMNS = { delivery: 'weight_on_time', quality: 'weight_quality', price: 'weight_price', lead: 'weight_lead_time' };
const ORDER_COLUMNS = { floor: 'smallest_defect_percent', quantity: 'order_quantity', defectCost: 'cost_per_defect' };
const NEEDED = ['name', 'price', 'freight'];

/** Text that a spreadsheet would run as a formula gets an apostrophe in front. Reading takes it off again. */
const RISKY = /^'*[=+\-@\t\r]/;
function cell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return String(value);
  if (typeof value === 'boolean') return value ? 'yes' : 'no';
  const text = RISKY.test(value) ? `'${value}` : value;
  return /[",;\r\n\t]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

const short = (n) => (n === undefined || n === null ? null : Number(n.toFixed(6)));

export function workToCsv(work) {
  const { ranked } = rank(work.suppliers, work);
  const costs = work.quantity !== null && work.defectCost !== null ? landedCosts(work.suppliers, work).list : [];
  const rows = work.suppliers.map((s) => {
    const place = ranked.find((r) => r.supplier === s);
    const cost = costs.find((r) => r.supplier === s);
    return [
      ...Object.keys(COLUMNS).map((key) => (key === 'unit' && s.defects === null ? null : s[key])),
      short(defectPercent(s)), short(place?.total), place?.rank, short(cost?.unit), short(cost?.total),
      ...CRITERIA.map((c) => work.weights[c]), work.floor, work.quantity, work.defectCost,
    ];
  });
  const head = [...Object.values(COLUMNS), 'defect_percent', 'score', 'rank', 'landed_cost_per_unit', 'total_landed_cost', ...Object.values(WEIGHT_COLUMNS), ...Object.values(ORDER_COLUMNS)];
  return [head, ...rows].map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n';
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

/** The headings and rows of a file, with a message when it can't be used. */
function open(text) {
  if (text.includes('\uFFFD')) throw new Error('Some letters in this file can’t be read. In Excel, save it as “CSV UTF-8”.');
  const [head, ...rows] = parse(text);
  if (!head || !rows.length) throw new Error('This file has no rows under its headings.');
  return { names: head.cells.map((c) => c.trim().toLowerCase().replace(/[\s-]+/g, '_')), rows };
}
const clean = (value = '') => (RISKY.test(value) && value.startsWith("'") ? value.slice(1) : value);

/** Reads a file of suppliers. Columns can be in any order, and calculated or unknown ones are skipped. */
export function workFromCsv(text) {
  const { names, rows } = open(text);
  if (names.includes('po_number') && names.includes('on_time')) throw new Error('This is a file of deliveries. Use “Read on-time results” for it.');
  const lost = NEEDED.map((key) => COLUMNS[key]).filter((name) => !names.includes(name));
  if (lost.length) throw new Error(`This file has no column called ${lost.join(' or ')}. Save the suppliers as CSV first to see the columns.`);
  const found = Object.entries(COLUMNS).filter(([, name]) => names.includes(name));
  // Weights and order: one value for the whole file. Blank or absent keeps what is here.
  const one = (name) => {
    const values = new Set(names.includes(name) ? rows.map(({ cells }) => (cells[names.indexOf(name)] ?? '').trim()).filter(Boolean) : []);
    if (values.size > 1) throw new Error(`The column ${name} must have the same value in every row.`);
    return [...values][0];
  };
  const present = (columns) => Object.fromEntries(Object.entries(columns).map(([key, name]) => [key, one(name)]).filter(([, value]) => value !== undefined));
  return {
    rows: rows.map(({ row, cells }) => ({ row, raw: Object.fromEntries(found.map(([key, name]) => [key, clean(cells[names.indexOf(name)])])) })),
    settings: { weights: present(WEIGHT_COLUMNS), ...present(ORDER_COLUMNS) },
  };
}

/** On-time results by supplier, from a file of deliveries: its yes rows ÷ its rows where on_time isn't blank. */
export function onTimeFromCsv(text) {
  const { names, rows } = open(text);
  const lost = ['supplier', 'on_time'].filter((name) => !names.includes(name));
  if (lost.length) throw new Error(`This file has no column called ${lost.join(' or ')}. Save it as CSV in Delivery and Material Tracker.`);
  const groups = new Map();
  for (const { row, cells } of rows) {
    const supplier = clean(cells[names.indexOf('supplier')]).trim().replace(/\s+/g, ' ');
    const word = (cells[names.indexOf('on_time')] ?? '').trim().toLowerCase();
    if (!supplier) throw new Error(`Row ${row}: supplier is blank.`);
    if (!['yes', 'no', ''].includes(word)) throw new Error(`Row ${row}: on_time must be yes, no or blank.`);
    const key = supplier.toLowerCase();
    if (!groups.has(key)) groups.set(key, { supplier, onTime: 0, counted: 0 });
    const group = groups.get(key);
    if (word) group.counted += 1;
    if (word === 'yes') group.onTime += 1;
  }
  return [...groups.values()];
}
