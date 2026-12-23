// The saved work: checks on everything typed, imported or loaded.
import { readDate } from './dates.js';
import { STATUSES } from './track.js';

export const LIMITS = { lines: 2000, name: 80 };
export const emptyProject = () => ({ name: '', lines: [] });
export const isBlank = (p) => !p.name && !p.lines.length;

/** A purchase order can have many lines, so a line is known by both: 4501-2 is line 2 of purchase order 4501. */
export const nameOf = (line) => `${line.po}-${line.line}`;
const keyOf = (line) => `${line.po.toLowerCase()}|${line.line}`;

export const FIELDS = [
  { key: 'po', label: 'PO number', type: 'text', max: 30, required: true },
  { key: 'line', label: 'Line on the PO', type: 'whole', hint: 'Leave blank for the next free one.' },
  { key: 'item', label: 'Item', type: 'text', max: 160, required: true, wide: true },
  { key: 'supplier', label: 'Supplier', type: 'text', max: 80, required: true, list: 'suppliers' },
  { key: 'quantity', label: 'Quantity', type: 'amount', required: true },
  { key: 'ordered', label: 'Order date', type: 'date' },
  { key: 'promised', label: 'Promised date', type: 'date', hint: 'The first date the supplier promised. If it slips, keep this one and put the new date in the notes. Otherwise the delay disappears from the results.' },
  { key: 'status', label: 'Status', type: 'choice', options: STATUSES, required: true },
  { key: 'part', label: 'Quantity here so far', type: 'amount', hint: 'The line stays open until the rest arrives.' },
  { key: 'actual', label: 'Arrived on', type: 'date', hint: 'The day the last of it arrived.' },
  { key: 'owner', label: 'Owner-furnished', type: 'yes', hint: 'Bought by the building’s owner, not by the contractor.' },
  { key: 'notes', label: 'Notes', type: 'area', max: 1000 },
];

const YES = ['yes', 'y', 'true', '1'];
const NO = ['no', 'n', 'false', '0', ''];

function readField({ label, type, max, required, options }, typed) {
  const raw = typeof typed === 'string' ? typed : ['number', 'boolean'].includes(typeof typed) ? String(typed) : '';
  const value = type === 'area' ? raw.replace(/\r\n?/g, '\n').trim() : raw.trim().replace(/\s+/g, ' ');
  if (type === 'yes') {
    const word = value.toLowerCase();
    return YES.includes(word) ? { value: true } : NO.includes(word) ? { value: false } : { error: `${label} must be yes or no.` };
  }
  if (!value) return required ? { error: `${label} is blank.` } : { value: ['whole', 'amount'].includes(type) ? null : '' };
  if (type === 'date') {
    const date = readDate(value);
    return date ? { value: date } : { error: `${label} isn’t a date.` };
  }
  if (type === 'choice') {
    const match = options.find((o) => o.toLowerCase() === value.toLowerCase());
    return match ? { value: match } : { error: `${label} must be one of: ${options.join(', ')}.` };
  }
  if (type === 'whole') return /^0*[1-9]\d{0,4}$/.test(value) ? { value: Number(value) } : { error: `${label} must be a whole number from 1 to 99,999.` };
  if (type === 'amount') {
    // Spreadsheets write 1,200 with a comma.
    const plain = /^\d{1,3}(,\d{3})+(\.\d*)?$/.test(value) ? value.replaceAll(',', '') : value;
    const n = /^(\d+\.?\d*|\.\d+)$/.test(plain) ? Number(Number(plain).toFixed(4)) : NaN;
    return n > 0 && n <= 1e9 ? { value: n } : { error: `${label} must be a number above 0, such as 12 or 2.5.` };
  }
  return value.length > max ? { error: `${label} can have at most ${max} characters.` } : { value };
}

/** Checks one line. Returns { value } or { errors }. With `today`, an arrival in the future is refused. */
export function readLine(raw, today = null) {
  const errors = {};
  const value = {};
  for (const field of FIELDS) {
    // Nothing here yet is a plain 0 in the file this tool writes.
    const typed = field.key === 'part' && Number(raw?.part) === 0 ? '' : raw?.[field.key];
    const read = readField(field, typed);
    if (read.error) errors[field.key] = read.error;
    value[field.key] = read.value;
  }
  const { status, quantity, part, ordered, promised, actual } = value;
  if (status === 'Received') {
    if (actual === '') errors.actual = 'Enter the day it arrived.';
    if (part !== null && quantity && part < quantity) errors.part ??= `The quantity here is ${part} of ${quantity}, but the status is Received. Change one of them.`;
    value.part = null;
  } else if (status) {
    if (actual) errors.actual = `This has an arrival date, but its status is ${status}. The date belongs to the day the last of it arrives.`;
    if (part && status !== 'Partial') errors.part = `Some of it is here, so the status is Partial, not ${status}.`;
    if (part && quantity && part >= quantity) errors.part = `All ${quantity} are here, so the status is Received, not Partial.`;
  }
  if (today && actual > today) errors.actual ??= 'This date is in the future.';
  if (ordered && promised && promised < ordered) errors.promised ??= 'The promised date is before the order date.';
  if (ordered && actual && actual < ordered) errors.actual ??= 'This is before the order date.';
  return Object.keys(errors).length ? { errors } : { value };
}

/** The line number after the highest one on that purchase order. */
export const nextLine = (lines, po) => Math.max(0, ...lines.filter((l) => l.po.toLowerCase() === po.toLowerCase()).map((l) => l.line)) + 1;

const tooMany = `There can be at most ${LIMITS.lines.toLocaleString('en-US')} lines.`;

/** Adds a line, or replaces `editing`, a line that is here now. Returns { project, value } or { errors }. */
export function saveLine(project, raw, editing, today) {
  const { value, errors } = readLine(raw, today);
  if (errors) return { errors };
  const at = editing ? project.lines.findIndex((l) => keyOf(l) === keyOf(editing)) : -1;
  if (editing && at < 0) return { errors: { full: 'This line is no longer here. It may have been deleted in another tab.' } };
  const others = project.lines.filter((_, i) => i !== at);
  value.line ??= nextLine(others, value.po);
  if (value.line > 99999) return { errors: { line: 'This purchase order has no line number left. Choose one.' } };
  if (others.some((l) => keyOf(l) === keyOf(value))) return { errors: { line: `${nameOf(value)} is already here.` } };
  if (at < 0 && project.lines.length >= LIMITS.lines) return { errors: { full: tooMany } };
  return { project: { ...project, lines: at < 0 ? [...project.lines, value] : project.lines.with(at, value) }, value };
}

export const removeLine = (project, line) => ({ ...project, lines: project.lines.filter((l) => keyOf(l) !== keyOf(line)) });
export const readName = (typed) => readField({ label: 'The name', type: 'text', max: LIMITS.name }, typed);

/**
 * Adds rows from a file. A row whose PO and line are already here replaces that line. A row without a line number gets the next free one.
 * All rows go in, or none. `rows` holds { row, raw }. Returns { project, added, changed } or { errors }.
 */
export function mergeLines(project, rows, today) {
  const errors = [];
  const lines = new Map(project.lines.map((l) => [keyOf(l), l]));
  const read = rows.map(({ row, raw }) => {
    // A column that the file leaves out keeps what is already here.
    const typed = readField(FIELDS[1], raw.line).value;
    const old = typed ? lines.get(keyOf({ po: String(raw.po ?? '').trim().replace(/\s+/g, ' '), line: typed })) : undefined;
    const full = { ...old, ...raw };
    if (raw.part === undefined && String(raw.status).trim().toLowerCase() !== 'partial') full.part = '';
    const { value, errors: wrong } = readLine(full, today);
    if (wrong) errors.push(`Row ${row}: ${Object.values(wrong)[0]}`);
    return { row, value };
  });
  if (errors.length) return { errors };
  // Line numbers in the file are taken before new ones are given out.
  const taken = new Map();
  const note = ({ po, line }) => taken.set(po.toLowerCase(), Math.max(taken.get(po.toLowerCase()) ?? 0, line));
  for (const line of [...project.lines, ...read.map((r) => r.value).filter((v) => v.line)]) note(line);
  const seen = new Set();
  let changed = 0;
  for (const { row, value } of read) {
    if (!value.line) { value.line = (taken.get(value.po.toLowerCase()) ?? 0) + 1; note(value); }
    const key = keyOf(value);
    if (seen.has(key)) errors.push(`Row ${row}: ${nameOf(value)} is in the file twice.`);
    if (value.line > 99999) errors.push(`Row ${row}: ${value.po} has no line number left.`);
    seen.add(key);
    if (lines.has(key)) changed += 1;
    lines.set(key, value);
  }
  if (lines.size > LIMITS.lines) errors.push(tooMany);
  return errors.length ? { errors } : { project: { ...project, lines: [...lines.values()] }, added: rows.length - changed, changed };
}

// ---------- what the browser keeps ----------
const APP = 'material-tracker';
export const toSaved = (project) => JSON.stringify({ app: APP, version: 1, ...project });

/** Rebuilds saved work field by field. Throws a message a person can act on. */
export function fromSaved(text) {
  let saved;
  try { saved = JSON.parse(text); } catch { throw new Error('It is not complete.'); }
  if (saved?.app !== APP || saved.version !== 1 || !Array.isArray(saved.lines) || saved.lines.length > LIMITS.lines) throw new Error('It was not written by this version.');
  const name = readName(saved.name);
  const seen = new Set();
  const lines = saved.lines.map((raw, i) => {
    const { value, errors } = readLine(raw);
    if (errors || !value.line || seen.has(keyOf(value))) throw new Error(`Line ${i + 1} is damaged.`);
    seen.add(keyOf(value));
    return value;
  });
  return { name: name.value ?? '', lines };
}
