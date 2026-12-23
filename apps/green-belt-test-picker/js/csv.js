// The progress as a table for spreadsheets. It can be read back in, also on another device.
import { TOOLS, TOPICS } from './tools.js';

const COLUMNS = ['type', 'time_utc', 'question', 'topic', 'your_pick', 'right_tool', 'right', 'your_words'];

/** Text that a spreadsheet would run as a formula gets an apostrophe in front. Reading takes it off again. */
const RISKY = /^'*[=+\-@\t\r]/;
function cell(value) {
  const text = RISKY.test(value) ? `'${value}` : value;
  return /[",;\r\n\t]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
const clean = (value = '') => (RISKY.test(value) && value.startsWith("'") ? value.slice(1) : value);
const named = (name) => Object.keys(TOOLS).find((key) => TOOLS[key].name.toLowerCase() === name.trim().toLowerCase());

export function workToCsv(work, bank) {
  const known = new Map(bank.map((s) => [s.id, s.answer]));
  const answers = work.answers.map(({ at, id, pick }) => {
    const right = known.get(id);
    return ['answer', at, id, right ? TOPICS[TOOLS[right].topic] : '', TOOLS[pick].name, right ? TOOLS[right].name : '', right ? (right === pick ? 'yes' : 'no') : '', ''];
  });
  const notes = Object.entries(work.notes).filter(([, text]) => text.trim()).map(([tool, text]) => ['note', '', '', TOPICS[TOOLS[tool].topic], '', TOOLS[tool].name, '', text]);
  return [COLUMNS, ...answers, ...notes].map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n';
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

/** Reads a saved file. Returns { answers, notes }, ready to be added to what is here. */
export function workFromCsv(text) {
  if (text.includes('\uFFFD')) throw new Error('Some letters in this file can’t be read. In Excel, save it as “CSV UTF-8”.');
  const [head, ...rows] = parse(text);
  if (!head || !rows.length) throw new Error('This file has no rows under its headings.');
  const names = head.cells.map((c) => c.trim().toLowerCase());
  const lost = ['type', 'time_utc', 'question', 'your_pick', 'right_tool', 'your_words'].filter((name) => !names.includes(name));
  if (lost.length) throw new Error(`This file has no column called ${lost.join(' or ')}. Choose a file that was saved here.`);
  const answers = [];
  const notes = {};
  for (const { row, cells } of rows) {
    const get = (name) => clean(cells[names.indexOf(name)]);
    const type = get('type').trim().toLowerCase();
    const where = `Row ${row}`;
    if (type === 'answer') {
      const pick = named(get('your_pick'));
      if (!pick) throw new Error(`${where}: “${get('your_pick')}” is not a tool in this quiz.`);
      answers.push({ at: get('time_utc').trim(), id: get('question').trim(), pick, where });
    } else if (type === 'note') {
      const tool = named(get('right_tool'));
      if (!tool) throw new Error(`${where}: “${get('right_tool')}” is not a tool in this quiz.`);
      notes[tool] = get('your_words');
    } else throw new Error(`${where}: type must be answer or note.`);
  }
  return { answers, notes };
}
