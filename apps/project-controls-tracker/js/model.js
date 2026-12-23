// The saved project: checks on everything typed, imported or restored, and the backup file.
import { readDate } from './dates.js';
import { budgetAt, cents, problems } from './evm.js';
import { LOGS } from './logs.js';

export const LIMITS = { items: 2000, periods: 300, name: 80, money: 1e12, days: 3650 };
export const LISTS = Object.keys(LOGS);

export const emptyProject = () => ({ name: '', budget: null, rfis: [], submittals: [], changes: [], punch: [], periods: [] });
export const isBlank = (p) => !p.name && p.budget === null && !p.periods.length && LISTS.every((list) => !p[list].length);

export const money = (value) => `${value < 0 ? '−' : ''}$${Math.abs(value).toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(value) ? 0 : 2, maximumFractionDigits: 2 })}`;

// ---------- reading what was typed ----------
const blank = (typed) => String(typed ?? '').trim() === '';

/** Reads 1234.5, $1,234.50, -500 or (500). Returns { value } or { error }. */
export function readMoney(typed, name, { negative = false } = {}) {
  if (blank(typed)) return { error: `${name} is blank.` };
  const text = String(typed).trim().replace('−', '-');
  const match = /^(\()?([+-]?)\$?((?:\d+|\d{1,3}(?:,\d{3})+)?(?:\.\d+)?)(\))?$/.exec(text);
  if (!match || !/\d/.test(match[3]) || !!match[1] !== !!match[4] || (match[1] && match[2])) return { error: `${name} must be an amount, such as 1,250.` };
  const value = cents(Number(match[3].replaceAll(',', ''))) * (match[1] || match[2] === '-' ? -1 : 1) || 0;
  if (value < 0 && !negative) return { error: `${name} can’t be negative.` };
  if (Math.abs(value) > LIMITS.money) return { error: `${name} is too large.` };
  return { value };
}

function readDays(typed, name) {
  const text = String(typed ?? '').trim().replace('−', '-');
  if (!/^[+-]?\d+$/.test(text)) return { error: `${name} must be a whole number of days.` };
  const value = Number(text) || 0;
  return Math.abs(value) > LIMITS.days ? { error: `${name} can be at most ${LIMITS.days.toLocaleString('en-US')} days.` } : { value };
}

function readText(typed, { label, max, type, required }) {
  const raw = typeof typed === 'string' ? typed : typeof typed === 'number' ? String(typed) : '';
  const value = type === 'area' ? raw.replace(/\r\n?/g, '\n').trim() : raw.trim().replace(/\s+/g, ' ');
  if (!value && required) return { error: `${label} is blank.` };
  if (value.length > max) return { error: `${label} can have at most ${max} characters.` };
  return { value };
}

/**
 * Checks one log item. Returns { item, errors }: the item is null when anything is wrong.
 * With `today`, dates in the future are refused where something has already happened.
 */
export function readItem(list, raw, today = null) {
  const { fields, statuses, open } = LOGS[list];
  const errors = {};
  const item = {};
  for (const field of fields) {
    const { key, label, type } = field;
    const typed = raw?.[key];
    let read;
    if (type === 'status') {
      const value = statuses.find((s) => s.toLowerCase() === String(typed ?? '').trim().toLowerCase());
      read = value ? { value } : { error: `Status must be one of: ${statuses.join(', ')}.` };
    } else if (type === 'date') {
      const value = blank(typed) ? '' : readDate(typed);
      read = value === null ? { error: `${label} isn’t a date.` } : value || !field.required ? { value } : { error: `${label} is blank.` };
    } else if (type === 'money' || type === 'days') {
      read = blank(typed) ? { value: null } : type === 'money' ? readMoney(typed, 'The cost', { negative: true }) : readDays(typed, 'The days');
    } else read = readText(typed, field);
    if (read.error) errors[key] = read.error;
    item[key] = read.value;
  }

  if (item.status && 'closed' in item) {
    const done = !open.includes(item.status);
    const { label } = fields.find((f) => f.key === 'closed');
    if (done && item.closed === '') errors.closed = `${label} is blank.`;
    if (!done && item.closed) errors.closed = `This has a closing date, but its status is ${item.status}.`;
  }
  if (item.sent && item.due && item.due < item.sent) errors.due = 'The due date is before the date sent.';
  if (item.sent && item.closed && item.closed < item.sent) errors.closed = 'This is before the date sent.';
  if (today) for (const key of ['sent', 'closed']) if (item[key] > today) errors[key] = 'This date is in the future.';
  if (list === 'changes' && item.status === 'Approved') {
    if (item.cost === null) errors.cost = 'An approved change needs a cost. Enter 0 if there is none.';
    if (item.days === null) errors.days = 'An approved change needs its days. Enter 0 if there are none.';
  }
  return { item: Object.keys(errors).length ? null : item, errors };
}

const same = (a, b) => a.toLowerCase() === b.toLowerCase();

/** Adds an item, or replaces the one called `editing`. Returns { project, item } or { errors }. */
export function saveItem(project, list, raw, editing, today) {
  const { item, errors } = readItem(list, raw, today);
  if (!item) return { errors };
  const index = editing ? project[list].findIndex((i) => i.number === editing) : -1;
  if (project[list].some((i, at) => at !== index && same(i.number, item.number))) return { errors: { number: `${item.number} is already in this log.` } };
  if (index < 0 && project[list].length >= LIMITS.items) return { errors: { number: `This log is full at ${LIMITS.items.toLocaleString('en-US')} items.` } };
  const items = index < 0 ? [...project[list], item] : project[list].with(index, item);
  return { project: { ...project, [list]: items }, item };
}

/** Reads one row of the earned value table. EV and AC stay blank for a period that is only planned. */
export function readPeriod(raw, today = null) {
  const errors = {};
  const period = { date: readDate(raw?.date), pv: null, ev: null, ac: null, fell: raw?.fell === true || /^(yes|true)$/i.test(raw?.fell ?? '') };
  if (!period.date) errors.date = blank(raw?.date) ? 'The status date is blank.' : 'The status date isn’t a date.';
  const planned = blank(raw?.ev) && blank(raw?.ac);
  for (const [key, name] of [['pv', 'Planned value'], ['ev', 'Earned value'], ['ac', 'Actual cost']]) {
    if (planned && key !== 'pv') continue;
    const read = readMoney(raw?.[key], name);
    if (read.error) errors[key] = blank(raw?.[key]) && key !== 'pv' ? `${name} is blank. Fill in both EV and AC, or leave both blank for a period that is only planned.` : read.error;
    else period[key] = read.value;
  }
  if (today && period.date > today && !planned) errors.date = 'This date is in the future, so leave EV and AC blank.';
  return { period: Object.keys(errors).length ? null : period, errors };
}

const byDate = (a, b) => a.date.localeCompare(b.date);

/** Adds a period, or replaces the one dated `editing`. Returns { project, period } or { errors, fell }. */
export function savePeriod(project, raw, editing, today) {
  if (project.budget === null) return { errors: { date: 'Enter the original budget first.' } };
  const { period, errors } = readPeriod(raw, today);
  if (!period) return { errors };
  const others = project.periods.filter((p) => p.date !== editing);
  if (others.some((p) => p.date === period.date)) return { errors: { date: 'This date is already in the table. Tap it there to change it.' } };
  if (others.length >= LIMITS.periods) return { errors: { date: `There can be at most ${LIMITS.periods} periods.` } };
  const periods = [...others, period].sort(byDate);
  const wrong = problems(period, periods, budgetAt(project.budget, project.changes, period.date), money);
  // A later total may be the one that no longer fits.
  if (!wrong.length) {
    for (const field of ['pv', 'ev', 'ac']) {
      const next = periods.find((p) => p.date > period.date && p[field] !== null);
      if (!next || next.fell || period[field] === null || period[field] <= next[field]) continue;
      wrong.push({ field, text: `This is more than the total of ${money(next[field])} already entered for ${next.date}. Check both.` });
    }
  }
  if (wrong.length) return { errors: Object.fromEntries(wrong.toReversed().map((p) => [p.field, p.text])), fell: wrong.every((p) => p.fell === true) };
  return { project: { ...project, periods }, period };
}

/** Periods that stopped making sense after a later change, such as a lower budget. */
export const periodsToCheck = (project) => project.periods
  .map((p) => ({ date: p.date, text: problems(p, project.periods, budgetAt(project.budget, project.changes, p.date), money)[0]?.text }))
  .filter((p) => p.text);

export const readName = (typed) => readText(typed, { label: 'The project name', max: LIMITS.name });

export function readBudget(typed) {
  const read = readMoney(typed, 'The budget');
  return read.value === 0 ? { error: 'The budget must be more than 0.' } : read;
}

// ---------- many rows at once ----------
/**
 * Adds rows from a file. A row whose number (or date) is already there replaces it. All rows go in, or none.
 * `rows` holds { line, raw }. Returns { project, added, changed } or { errors }.
 */
export function mergeRows(project, list, rows, today) {
  const errors = [];
  const seen = new Set();
  let next = project;
  let changed = 0;
  // A column that the file leaves out keeps what the project already has.
  const old = (raw) => (list === 'periods' ? project.periods.find((p) => p.date === readDate(raw.date)) : project[list].find((i) => same(i.number, String(raw.number ?? '').trim())));
  const read = rows.map(({ line, raw: typed }) => {
    const raw = { ...old(typed), ...typed };
    const result = list === 'periods' ? readPeriod(raw, today) : readItem(list, raw, today);
    const value = result.period ?? result.item;
    if (!value) { errors.push(`Row ${line}: ${Object.values(result.errors)[0]}`); return null; }
    const key = (value.date ?? value.number).toLowerCase();
    if (seen.has(key)) errors.push(`Row ${line}: ${value.date ?? value.number} is in the file twice.`);
    seen.add(key);
    return { line, value };
  });
  if (errors.length) return { errors };
  if (list === 'periods') {
    if (project.budget === null) return { errors: ['Enter the original budget first.'] };
    const kept = project.periods.filter((p) => !seen.has(p.date));
    changed = project.periods.length - kept.length;
    const periods = [...kept, ...read.map((r) => r.value)].sort(byDate);
    if (periods.length > LIMITS.periods) return { errors: [`There can be at most ${LIMITS.periods} periods.`] };
    for (const p of periods) {
      const wrong = problems(p, periods, budgetAt(project.budget, project.changes, p.date), money)[0];
      if (wrong) errors.push(`${p.date}: ${wrong.text}`);
    }
    next = { ...project, periods };
  } else {
    const items = [...project[list]];
    for (const { value } of read) {
      const at = items.findIndex((i) => same(i.number, value.number));
      if (at < 0) items.push(value); else { items[at] = value; changed += 1; }
    }
    if (items.length > LIMITS.items) return { errors: [`A log can have at most ${LIMITS.items.toLocaleString('en-US')} items.`] };
    next = { ...project, [list]: items };
  }
  return errors.length ? { errors } : { project: next, added: rows.length - changed, changed };
}

// ---------- backup and restore ----------
const APP = 'project-controls-tracker';
export const toBackup = (project) => JSON.stringify({ app: APP, version: 1, ...project });

/** Rebuilds a saved project field by field. Throws a message a person can act on. */
export function fromBackup(text) {
  let saved;
  try { saved = JSON.parse(text); } catch { throw new Error('This file is not a Project Controls Tracker backup.'); }
  if (saved?.app !== APP) throw new Error('This file is not a Project Controls Tracker backup.');
  if (saved.version !== 1) throw new Error('This backup was made by a newer version of Project Controls Tracker.');
  const project = emptyProject();
  const name = readName(saved.name);
  if (name.error) throw new Error(`In this backup, the name can’t be read. ${name.error}`);
  project.name = name.value;
  if (saved.budget !== null) {
    const budget = readBudget(saved.budget);
    if (budget.error) throw new Error(`In this backup, the budget can’t be read. ${budget.error}`);
    project.budget = budget.value;
  }
  for (const list of LISTS) {
    if (!Array.isArray(saved[list]) || saved[list].length > LIMITS.items) throw new Error(`The ${LOGS[list].many} in this backup can’t be read.`);
    const seen = new Set();
    project[list] = saved[list].map((raw, i) => {
      const { item, errors } = readItem(list, raw);
      if (!item) throw new Error(`In this backup, ${LOGS[list].one} ${i + 1} can’t be read. ${Object.values(errors)[0]}`);
      if (seen.has(item.number.toLowerCase())) throw new Error(`In this backup, ${item.number} is there twice.`);
      seen.add(item.number.toLowerCase());
      return item;
    });
  }
  if (!Array.isArray(saved.periods) || saved.periods.length > LIMITS.periods || (saved.periods.length && project.budget === null)) throw new Error('The earned value table in this backup can’t be read.');
  project.periods = saved.periods.map((raw, i) => {
    const { period, errors } = readPeriod(raw);
    if (!period) throw new Error(`In this backup, period ${i + 1} can’t be read. ${Object.values(errors)[0]}`);
    return period;
  }).sort(byDate);
  if (new Set(project.periods.map((p) => p.date)).size < project.periods.length) throw new Error('In this backup, one status date is there twice.');
  return project;
}

/** One tap to finish an item. Fails where a detail is still missing, such as the cost of a change. */
export function finish(project, list, number, today) {
  const item = project[list].find((i) => i.number === number);
  return saveItem(project, list, { ...item, status: LOGS[list].quick, ...('closed' in item && { closed: today }) }, number, today);
}
