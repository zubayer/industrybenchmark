// The saved work: checks on everything typed, imported or restored, and the backup file.
import { readDate } from './dates.js';
import { CAUSE_KINDS, STEPS, changeStep, emptyRecord, problem } from './eightd.js';
import { isDone, isRating } from './fmea.js';

export const LIMITS = { rows: 500, actions: 1000, records: 200, name: 80 };
export const STATUSES = ['Planned', 'In progress', 'Done'];
const LISTS = {
  rows: { one: 'PFMEA line', many: 'PFMEA lines', prefix: 'FM-' },
  actions: { one: 'action', many: 'actions', prefix: 'A-' },
  records: { one: '8D', many: '8Ds', prefix: '8D-' },
};

export const emptyProject = () => ({ name: '', rows: [], actions: [], records: [] });
export const isBlank = (p) => !p.name && !p.rows.length && !p.actions.length && !p.records.length;

const text = (key, label, max, more = {}) => ({ key, label, max, type: 'text', ...more });
const area = (key, label, max, more = {}) => ({ key, label, max, type: 'area', ...more });
const rating = (key, label, scale, more = {}) => ({ key, label, scale, type: 'rating', ...more });
const number = text('number', 'Number', 20, { required: true, hidden: true });

export const ROW_FIELDS = [
  number,
  text('step', 'Process step', 60, { required: true, list: 'steps' }),
  text('fn', 'What the step should do', 160),
  text('mode', 'How it can fail (failure mode)', 160, { required: true, wide: true }),
  area('effect', 'What happens then (effect)', 300, { required: true }),
  rating('s', 'Severity', 's', { required: true }),
  area('cause', 'Why it would happen (cause)', 300, { required: true, hint: 'One cause per line. A second cause gets its own line.' }),
  rating('o', 'Occurrence', 'o', { required: true }),
  area('controls', 'What prevents or finds it today (controls)', 300),
  rating('d', 'Detection', 'd', { required: true }),
  rating('rs', 'Severity after the actions', 's', { hint: 'Severity falls only when the design or the process itself changes the effect.' }),
  rating('ro', 'Occurrence after the actions', 'o'),
  rating('rd', 'Detection after the actions', 'd'),
];
export const ACTION_FIELDS = [
  number,
  { key: 'row', label: 'For PFMEA line', type: 'row', required: true, wide: true },
  area('action', 'Action', 300, { required: true }),
  text('owner', 'Owner', 60, { list: 'people' }),
  { key: 'due', label: 'Due date', type: 'date' },
  { key: 'status', label: 'Status', type: 'choice', options: STATUSES, required: true },
  { key: 'done', label: 'Done on', type: 'date' },
  area('notes', 'Notes', 1000),
];
export const RECORD_FIELDS = [
  number,
  text('title', 'Problem in a few words', 120, { required: true, wide: true }),
  text('lead', 'Lead', 60, { list: 'people' }),
  { key: 'opened', label: 'Opened on', type: 'date', required: true },
  { key: 'rows', label: 'PFMEA lines this is about', type: 'rows', wide: true },
];
const whys = [1, 2, 3, 4, 5].map((n) => area(`why${n}`, n === 1 ? 'Why 1: why did it happen?' : `Why ${n}: and why was that?`, 300, { rows: 2 }));
export const stepFields = (index) => [
  ...(STEPS[index].code === 'D4' ? [
    ...whys,
    { key: 'kind', label: 'Kind of cause', type: 'choice', options: ['', ...CAUSE_KINDS] },
    area('root', 'Root cause', 500),
    area('escape', 'Why was it not noticed earlier?', 500),
  ] : []),
  area('notes', 'Notes', 2000, { hint: STEPS[index].ask }),
  text('owner', 'Owner', 60, { list: 'people' }),
  { key: 'due', label: 'Due date', type: 'date' },
  { key: 'done', label: 'Signed off on', type: 'date', wide: true, hint: 'Leave it blank until the step is finished.' },
];

// ---------- reading ----------
const RATING_NAMES = { s: 'severity', o: 'occurrence', d: 'detection' };

function readField(field, typed) {
  const { key, label, type, max, required, scale, options } = field;
  const raw = typeof typed === 'string' ? typed : typeof typed === 'number' ? String(typed) : '';
  const value = type === 'area' ? raw.replace(/\r\n?/g, '\n').trim() : raw.trim().replace(/\s+/g, ' ');
  if (type === 'rating') {
    if (!value) return required ? { error: `Choose a rating for ${RATING_NAMES[scale]}.` } : { value: null };
    const n = /^\d{1,2}(\.0+)?$/.test(value) ? Number(value) : NaN;
    return isRating(n) ? { value: n } : { error: `The ${RATING_NAMES[scale]} rating must be a whole number from 1 to 10.` };
  }
  if (type === 'choice') {
    const match = options.find((o) => o.toLowerCase() === value.toLowerCase());
    return match === undefined ? { error: `${label} must be one of: ${options.filter(Boolean).join(', ')}.` } : { value: match };
  }
  if (!value) return required ? { error: key === 'row' ? 'Choose the PFMEA line.' : `${label} is blank.` } : { value: '' };
  if (type === 'date') {
    const date = readDate(value);
    return date ? { value: date } : { error: `${label} isn’t a date.` };
  }
  return value.length > max ? { error: `${label} can have at most ${max} characters.` } : { value };
}

function readFields(fields, raw) {
  const errors = {};
  const value = {};
  for (const field of fields) {
    if (field.type === 'rows') continue;
    const read = readField(field, raw?.[field.key]);
    if (read.error) errors[field.key] = read.error;
    value[field.key] = read.value;
  }
  return { value, errors };
}
const finished = ({ value, errors }) => (Object.keys(errors).length ? { errors } : { value });

export function readRow(raw) {
  const read = readFields(ROW_FIELDS, raw);
  const after = ['rs', 'ro', 'rd'];
  const given = after.filter((k) => read.value[k] !== null);
  if (given.length && given.length < 3) for (const k of after) if (read.value[k] === null) read.errors[k] = 'Fill in all three ratings after the actions, or leave all three blank.';
  return finished(read);
}

/** With `today`, a done date in the future is refused. */
export function readAction(raw, rows, today = null) {
  const read = readFields(ACTION_FIELDS, raw);
  const { value, errors } = read;
  const line = rows.find((r) => r.number.toLowerCase() === (value.row ?? '').toLowerCase());
  if (line) value.row = line.number; else errors.row ??= `There is no PFMEA line ${value.row}.`;
  if (value.status === 'Done' && value.done === '') errors.done = 'Enter the date it was done.';
  if (value.status !== 'Done' && value.status && value.done) errors.done = `This has a done date, but its status is ${value.status}.`;
  if (today && value.done > today) errors.done = 'This date is in the future.';
  return finished(read);
}

const linksOf = (typed, rows) => {
  const wanted = new Set((Array.isArray(typed) ? typed : []).map((n) => String(n).toLowerCase()));
  return rows.filter((r) => wanted.has(r.number.toLowerCase())).map((r) => r.number);
};

// ---------- changes, one at a time ----------
/** The number after the highest one in use, such as FM-008 after FM-007. */
export function nextNumber(list, items) {
  const { prefix } = LISTS[list];
  const used = items.map((i) => new RegExp(`^${prefix}(\\d{1,9})$`, 'i').exec(i.number)).filter(Boolean).map((m) => Number(m[1]));
  return `${prefix}${String(Math.max(0, ...used) + 1).padStart(3, '0')}`;
}

function put(project, list, value, editing) {
  const at = editing ? project[list].findIndex((i) => i.number === editing) : -1;
  if (at < 0 && project[list].length >= LIMITS[list]) return { errors: { full: `There can be at most ${LIMITS[list].toLocaleString('en-US')} ${LISTS[list].many}.` } };
  return { project: { ...project, [list]: at < 0 ? [...project[list], value] : project[list].with(at, value) }, value };
}
const numbered = (project, list, raw, editing) => ({ ...raw, number: editing ?? nextNumber(list, project[list]) });

/** Adds a PFMEA line, or replaces the one called `editing`. Returns { project, value } or { errors }. */
export function saveRow(project, raw, editing = null) {
  const { value, errors } = readRow(numbered(project, 'rows', raw, editing));
  if (errors) return { errors };
  if (value.rs !== null && !project.actions.some((a) => a.row === value.number && isDone(a))) {
    return { errors: { rs: 'Mark an action for this line as done first. Ratings after the actions need something that changed.' } };
  }
  return put(project, 'rows', value, editing);
}

export function saveAction(project, raw, editing, today) {
  const { value, errors } = readAction(numbered(project, 'actions', raw, editing), project.rows, today);
  return errors ? { errors } : put(project, 'actions', value, editing);
}

/** Changes the heading of an 8D. Its steps are changed with saveStep. */
export function saveRecord(project, raw, editing, today) {
  const read = readFields(RECORD_FIELDS, numbered(project, 'records', raw, editing));
  if (read.value.opened > today) read.errors.opened = 'This date is in the future.';
  const { value, errors } = finished(read);
  if (errors) return { errors };
  const record = { ...(project.records.find((r) => r.number === editing) ?? emptyRecord()), ...value, rows: linksOf(raw.rows, project.rows) };
  if (problem(record)) return { errors: { opened: 'D0 was signed off before this date.' } };
  return put(project, 'records', record, editing);
}

export function saveStep(project, recordNumber, index, raw, today) {
  const { value, errors } = finished(readFields(stepFields(index), raw));
  if (errors) return { errors };
  const { why1, why2, why3, why4, why5, ...step } = value;
  const record = project.records.find((r) => r.number === recordNumber);
  if (!record) return { errors: { full: 'This 8D is no longer here. It may have been deleted in another tab.' } };
  const result = changeStep(record, index, { ...step, ...(why1 !== undefined && { whys: [why1, why2, why3, why4, why5] }) }, today);
  return result.errors ? result : { ...put(project, 'records', result.record, recordNumber), reopened: result.reopened };
}

/** The values a step's form starts with. */
export const stepValues = (record, index) => ({ ...record.steps[index], ...Object.fromEntries(record.whys.map((w, i) => [`why${i + 1}`, w])), kind: record.kind, root: record.root, escape: record.escape });

/** Deleting a PFMEA line also deletes its actions and its links from 8Ds. */
export const removeRow = (project, n) => ({
  ...project,
  rows: project.rows.filter((r) => r.number !== n),
  actions: project.actions.filter((a) => a.row !== n),
  records: project.records.map((r) => ({ ...r, rows: r.rows.filter((x) => x !== n) })),
});
export const remove = (project, list, n) => (list === 'rows' ? removeRow(project, n) : { ...project, [list]: project[list].filter((i) => i.number !== n) });

export const readName = (typed) => readField(text('name', 'The name', LIMITS.name), typed);

// ---------- many rows at once ----------
/**
 * Adds rows from a file. A row whose number is already there replaces it, and one without a number gets the next free one.
 * All rows go in, or none. `rows` holds { line, raw }. Returns { project, added, changed } or { errors }.
 */
export function mergeRows(project, list, rows, today) {
  const errors = [];
  const items = [...project[list]];
  const seen = new Set();
  const find = (n) => items.findIndex((i) => i.number.toLowerCase() === n.toLowerCase());
  // Numbers in the file are taken before new ones are given out.
  const typedNumbers = rows.map(({ raw }) => ({ number: String(raw.number ?? '').trim() }));
  const given = [...items, ...typedNumbers];
  let changed = 0;
  rows.forEach(({ line, raw }, i) => {
    let n = typedNumbers[i].number;
    if (!n) { n = nextNumber(list, given); given.push({ number: n }); }
    const at = find(n);
    // A column that the file leaves out keeps what is already here.
    const full = { ...items[at], ...raw, number: items[at]?.number ?? n };
    const { value, errors: wrong } = list === 'rows' ? readRow(full) : readAction(full, project.rows, today);
    if (seen.has(n.toLowerCase())) errors.push(`Row ${line}: ${n} is in the file twice.`);
    seen.add(n.toLowerCase());
    if (wrong) { errors.push(`Row ${line}: ${Object.values(wrong)[0]}`); return; }
    if (at < 0) items.push(value); else { items[at] = value; changed += 1; }
  });
  if (items.length > LIMITS[list]) errors.push(`There can be at most ${LIMITS[list].toLocaleString('en-US')} ${LISTS[list].many}.`);
  return errors.length ? { errors } : { project: { ...project, [list]: items }, added: rows.length - changed, changed };
}

// ---------- backup and restore ----------
const APP = 'pfmea-8d-tracker';
export const toBackup = (project) => JSON.stringify({ app: APP, version: 1, ...project });

function readRecord(raw, rows) {
  const { value, errors } = finished(readFields(RECORD_FIELDS, raw));
  if (errors) return { errors };
  const steps = Array.isArray(raw.steps) && raw.steps.length === STEPS.length ? raw.steps : null;
  if (!steps || !Array.isArray(raw.whys) || raw.whys.length !== 5) return { errors: { steps: 'Its steps are incomplete.' } };
  const record = { ...emptyRecord(), ...value, rows: linksOf(raw.rows, rows) };
  for (const [i, typed] of steps.entries()) {
    const step = finished(readFields(stepFields(i), { ...typed, ...stepValues({ ...raw, steps }, i) }));
    if (step.errors) return { errors: step.errors };
    const { notes, owner, due, done, why1, why2, why3, why4, why5, ...cause } = step.value;
    record.steps[i] = { notes, owner, due, done };
    if (why1 !== undefined) Object.assign(record, cause, { whys: [why1, why2, why3, why4, why5] });
  }
  const wrong = problem(record);
  return wrong ? { errors: { steps: wrong.text } } : { value: record };
}

/** Rebuilds saved work field by field. Throws a message a person can act on. */
export function fromBackup(source) {
  let saved;
  try { saved = JSON.parse(source); } catch { throw new Error('This file is not a PFMEA and 8D Tracker backup.'); }
  if (saved?.app !== APP) throw new Error('This file is not a PFMEA and 8D Tracker backup.');
  if (saved.version !== 1) throw new Error('This backup was made by a newer version of PFMEA and 8D Tracker.');
  const project = emptyProject();
  const name = readName(saved.name);
  if (name.error) throw new Error(`In this backup, the name can’t be read. ${name.error}`);
  project.name = name.value;
  for (const [list, read] of [['rows', readRow], ['actions', (raw) => readAction(raw, project.rows)], ['records', (raw) => readRecord(raw, project.rows)]]) {
    if (!Array.isArray(saved[list]) || saved[list].length > LIMITS[list]) throw new Error(`The ${LISTS[list].many} in this backup can’t be read.`);
    const seen = new Set();
    project[list] = saved[list].map((raw, i) => {
      const { value, errors } = read(raw);
      if (errors) throw new Error(`In this backup, ${LISTS[list].one} ${i + 1} can’t be read. ${Object.values(errors)[0]}`);
      if (seen.has(value.number.toLowerCase())) throw new Error(`In this backup, ${value.number} is there twice.`);
      seen.add(value.number.toLowerCase());
      return value;
    });
  }
  return project;
}
