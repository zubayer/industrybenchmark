// Tables for spreadsheets. PFMEA lines and actions can be edited there and read back in. 8Ds are saved only.
import { STEPS, stepLate } from './eightd.js';
import { daysLate, describe } from './fmea.js';

const HEADERS = {
  rows: {
    number: 'number', step: 'process_step', fn: 'function', mode: 'failure_mode', effect: 'effect', s: 'severity', cause: 'cause', o: 'occurrence', controls: 'controls', d: 'detection',
    rs: 'severity_after', ro: 'occurrence_after', rd: 'detection_after',
  },
  actions: { number: 'number', row: 'pfmea_line', action: 'action', owner: 'owner', due: 'due_date', status: 'status', done: 'done_date', notes: 'notes' },
};
const NEEDED = { rows: ['step', 'mode', 'effect', 's', 'cause', 'o', 'd'], actions: ['row', 'action', 'status'] };

/** Text that a spreadsheet would run as a formula gets an apostrophe in front. Reading takes it off again. */
const RISKY = /^'*[=+\-@\t\r]/;
function cell(value) {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return String(Number(value.toFixed(6)));
  const text = RISKY.test(value) ? `'${value}` : value;
  return /[",;\r\n\t]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
const table = (rows) => rows.map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n';

export function rowsToCsv(project) {
  const keys = Object.keys(HEADERS.rows);
  return table([
    [...Object.values(HEADERS.rows), 'rpn', 'rpn_after', 'rpn_now', 'severity_9_or_10', 'actions_open', 'actions_done'],
    ...describe(project).map(({ row, first, after, now, severe, actions }) => [
      ...keys.map((k) => row[k]), first.rpn, after?.rpn, now.rpn, severe ? 'yes' : 'no', actions.filter((a) => a.status !== 'Done').length, actions.filter((a) => a.status === 'Done').length,
    ]),
  ]);
}

export function actionsToCsv(actions, today) {
  const keys = Object.keys(HEADERS.actions);
  return table([[...Object.values(HEADERS.actions), 'days_late'], ...actions.map((a) => [...keys.map((k) => a[k]), daysLate(a, today)])]);
}

/** One row per step. The root cause sits in the row of D4. */
export function recordsToCsv(records, today) {
  return table([
    ['number', 'problem', 'lead', 'opened', 'pfmea_lines', 'step', 'step_name', 'notes', 'why_1', 'why_2', 'why_3', 'why_4', 'why_5', 'kind_of_cause', 'root_cause', 'why_not_noticed', 'owner', 'due_date', 'signed_off', 'days_late'],
    ...records.flatMap((r) => r.steps.map((step, i) => {
      const cause = STEPS[i].code === 'D4' ? [...r.whys, r.kind, r.root, r.escape] : Array(8).fill('');
      return [r.number, r.title, r.lead, r.opened, r.rows.join(' '), STEPS[i].code, STEPS[i].name, step.notes, ...cause, step.owner, step.due, step.done, stepLate(step, today)];
    })),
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

/** Reads a file of PFMEA lines or actions. Columns can be in any order, and calculated or unknown ones are skipped. */
export function rowsFromCsv(list, text) {
  const [head, ...rows] = parse(text);
  if (!head || !rows.length) throw new Error('This file has no rows under its headings.');
  const names = head.cells.map((c) => c.trim().toLowerCase().replace(/[\s-]+/g, '_'));
  const headers = HEADERS[list];
  const lost = NEEDED[list].map((key) => headers[key]).filter((name) => !names.includes(name));
  if (lost.length) throw new Error(`This file has no column called ${lost.join(' or ')}. Save this table as CSV first to see the columns.`);
  const clean = (value = '') => (RISKY.test(value) && value.startsWith("'") ? value.slice(1) : value);
  return rows.map(({ line, cells }) => ({ line, raw: Object.fromEntries(Object.entries(headers).filter(([, name]) => names.includes(name)).map(([key, name]) => [key, clean(cells[names.indexOf(name)])])) }));
}
