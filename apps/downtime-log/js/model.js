// The saved log: default lists, checks on everything typed or restored, and dates and clock times.
import { KINDS } from './oee.js';

export const DAY = 1440;
export const LIMITS = { name: 40, list: 40, stops: 100, count: 10_000_000, seconds: 86_400, entries: 5000 };

export const DEFAULT_REASONS = [
  { name: 'Breakdown', kind: 'breakdown' },
  { name: 'Changeover', kind: 'planned' },
  { name: 'Jam', kind: 'unplanned' },
  { name: 'Material wait', kind: 'unplanned' },
  { name: 'Quality hold', kind: 'unplanned' },
  { name: 'Planned maintenance', kind: 'planned' },
  { name: 'Break', kind: 'schedule' },
];

export const emptyLog = () => ({
  machines: [{ name: 'Machine 1', idealSeconds: 30 }],
  shifts: [
    { name: 'Day', start: '07:00', minutes: 480 },
    { name: 'Evening', start: '15:00', minutes: 480 },
    { name: 'Night', start: '23:00', minutes: 480 },
  ],
  reasons: structuredClone(DEFAULT_REASONS),
  entries: [],
  draft: null,
});

// ---------- dates and clock times ----------
const two = (n) => String(n).padStart(2, '0');
export const dateText = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const timeText = (minutes) => `${two(Math.floor(minutes / 60) % 24)}:${two(minutes % 60)}`;
export const nowText = (now) => timeText(now.getHours() * 60 + now.getMinutes());

/** '07:30' as minutes after midnight, or null. */
export function clock(text) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(text ?? '');
  return match ? match[1] * 60 + +match[2] : null;
}

export function isDate(text) {
  const match = /^(\d{4})-(\d\d)-(\d\d)$/.exec(text ?? '');
  return !!match && dateText(new Date(+match[1], match[2] - 1, +match[3])) === text;
}

export const daysBefore = (now, days) => dateText(new Date(now.getFullYear(), now.getMonth(), now.getDate() - days));

/** 7:30 AM */
export const friendlyTime = (text) => {
  const at = clock(text);
  return `${Math.floor(at / 60) % 12 || 12}:${two(at % 60)} ${at < 720 ? 'AM' : 'PM'}`;
};

/** Minutes from one clock time to a later one, across midnight if needed. */
export const between = (start, end) => (clock(end) - clock(start) + DAY) % DAY;

/** The day the current shift started: after midnight, a night shift still belongs to yesterday. */
export function shiftDate({ start, minutes }, now) {
  const at = now.getHours() * 60 + now.getMinutes();
  return daysBefore(now, at < clock(start) + minutes - DAY ? 1 : 0);
}

// ---------- reading what was typed ----------
/** Reads a typed number. Returns { value } or { error }. */
export function readNumber(text, { min = 0, max = Infinity, whole = false, name = 'This' } = {}) {
  const typed = String(text ?? '').trim();
  if (!typed) return { error: `${name} is blank.` };
  if (!/^[+-]?(\d+|\d{1,3}(,\d{3})+)?(\.\d+)?$/.test(typed) || !/\d/.test(typed)) return { error: `${name} must be a number.` };
  const value = Number(typed.replaceAll(',', ''));
  if (whole && !Number.isInteger(value)) return { error: `${name} must be a whole number.` };
  if (value < min) return { error: min === 0 ? `${name} can’t be negative.` : `${name} must be at least ${min.toLocaleString('en-US')}.` };
  if (value > max) return { error: `${name} can be at most ${max.toLocaleString('en-US')}.` };
  return { value };
}

export function readName(text, name = 'The name') {
  const value = typeof text === 'string' ? text.trim().replace(/\s+/g, ' ') : '';
  if (!value) return { error: `${name} is blank.` };
  if (value.length > LIMITS.name) return { error: `${name} can have at most ${LIMITS.name} characters.` };
  return { value };
}

const readMinutes = (text, name) => readNumber(text, { min: 1, max: DAY, name });
const readSeconds = (text) => readNumber(text, { min: 0.01, max: LIMITS.seconds, name: 'The ideal cycle time' });

/** Reads one stop: either minutes, or a start and an end. */
export function readStop({ reason, kind, start = '', end = '', minutes }) {
  const name = readName(reason, 'The reason');
  if (name.error) return name;
  if (!Object.hasOwn(KINDS, kind)) return { error: 'Choose a reason.' };
  if (!start && !end) {
    const read = readMinutes(minutes, 'The length of the stop');
    return read.error ? read : { value: { reason: name.value, kind, start: '', end: '', minutes: read.value } };
  }
  if (clock(start) === null) return { error: 'Enter when the stop started.' };
  if (clock(end) === null) return { error: 'Enter when the machine ran again.' };
  if (start === end) return { error: 'The start and the end are the same minute.' };
  return { value: { reason: name.value, kind, start, end, minutes: between(start, end) } };
}

export const sameShift = (a, b) => a.date === b.date && a.shift === b.shift && a.machine === b.machine;

const stopText = (s) => `${s.reason}, ${friendlyTime(s.start)} to ${friendlyTime(s.end)}`;

/** Checks one shift. Returns { entry, errors }: the entry is null when anything is wrong. */
export function readShift(form) {
  const errors = {};
  const take = (field, read) => {
    if (read.error) errors[field] = read.error;
    return read.value;
  };
  const entry = {
    date: take('date', isDate(form.date) ? { value: form.date } : { error: 'Choose a date.' }),
    machine: take('machine', readName(form.machine, 'The machine')),
    shift: take('shift', readName(form.shift, 'The shift')),
    shiftStart: take('shift', clock(form.shiftStart) === null ? { error: 'Choose a shift.' } : { value: form.shiftStart }),
    minutes: take('minutes', readMinutes(form.minutes, 'The shift length')),
    idealSeconds: take('idealSeconds', readSeconds(form.idealSeconds)),
    total: take('total', readNumber(form.total, { max: LIMITS.count, whole: true, name: 'The total count' })),
    good: take('good', readNumber(form.good, { max: LIMITS.count, whole: true, name: 'The good count' })),
    stops: [],
  };
  if (entry.good > entry.total) errors.good = 'There can’t be more good parts than parts in total.';

  const stops = Array.isArray(form.stops) ? form.stops : [];
  if (stops.length > LIMITS.stops) errors.stops = `One shift can have at most ${LIMITS.stops} stops.`;
  for (const stop of stops.slice(0, LIMITS.stops)) {
    if (stop?.start && !stop.end) errors.stops = `The stop that began at ${clock(stop.start) === null ? 'an unknown time' : friendlyTime(stop.start)} is still open. Tap Running again, or remove it.`;
    const read = readStop(stop ?? {});
    if (read.error) errors.stops ??= read.error;
    else entry.stops.push(read.value);
  }
  if (!errors.stops && !errors.minutes && !errors.shift) {
    const problem = checkStops(entry);
    if (problem) errors.stops = problem;
  }
  return { entry: Object.keys(errors).length ? null : entry, errors };
}

/** Stops must fit in the shift, and no minute may count twice. */
function checkStops({ shift, shiftStart, minutes, stops }) {
  const timed = stops.filter((s) => s.start).map((s) => ({ ...s, from: between(shiftStart, s.start) })).sort((a, b) => a.from - b.from);
  const late = timed.find((s) => s.from + s.minutes > minutes);
  if (late) {
    return `${stopText(late)}, is outside the ${shift} shift (${friendlyTime(shiftStart)} to ${friendlyTime(timeText(clock(shiftStart) + minutes))}). Change the shift or its length, or enter the stop in minutes.`;
  }
  const clash = timed.findIndex((s, i) => i > 0 && s.from < timed[i - 1].from + timed[i - 1].minutes);
  if (clash > 0) return `Two stops overlap: ${stopText(timed[clash - 1])}, and ${stopText(timed[clash])}. Shorten one so no minute counts twice.`;
  const all = stops.reduce((total, s) => total + s.minutes, 0);
  if (all > minutes) return `The stops add up to ${all.toLocaleString('en-US')} minutes, longer than the shift.`;
  if (stops.reduce((total, s) => total + (KINDS[s.kind].lowers ? 0 : s.minutes), 0) >= minutes) return 'The machine was not scheduled at all in this shift, so there is nothing to measure.';
  return null;
}

// ---------- the shift being typed ----------
/** A blank form for a machine and shift, keeping the last choice where it still exists. */
export function newDraft(log, now, last = null) {
  const machine = log.machines.find((m) => m.name === last?.machine) ?? log.machines[0];
  const shift = log.shifts.find((s) => s.name === last?.shift) ?? log.shifts[0];
  return {
    editing: null, date: shiftDate(shift, now), machine: machine.name, idealSeconds: String(machine.idealSeconds),
    shift: shift.name, shiftStart: shift.start, minutes: String(shift.minutes), total: '', good: '', stops: [],
  };
}

/** Nothing typed yet, so the form may follow the clock and the setup. */
export const isBlank = (draft) => !draft.editing && !draft.touched && !draft.stops.length && !draft.total && !draft.good;

const TEXT_FIELDS = ['machine', 'shift', 'shiftStart', 'minutes', 'idealSeconds', 'total', 'good'];
export const draftFrom = (entry) => ({
  editing: { date: entry.date, shift: entry.shift, machine: entry.machine },
  date: entry.date,
  ...Object.fromEntries(TEXT_FIELDS.map((key) => [key, String(entry[key])])),
  stops: structuredClone(entry.stops),
});

/** Newest first; on one day, the later shift first. */
export const newestFirst = (a, b) => b.date.localeCompare(a.date) || b.shiftStart.localeCompare(a.shiftStart) || a.machine.localeCompare(b.machine, 'en', { numeric: true });

/** Adds the typed shift to the log, or replaces the one being edited. Returns { entries, entry } or { errors }. */
export function saveDraft(log, now) {
  const { draft } = log;
  const { entry, errors } = readShift(draft);
  if (isDate(draft.date) && draft.date > dateText(now)) errors.date = 'This date is in the future.';
  const others = draft.editing ? log.entries.filter((e) => !sameShift(e, draft.editing)) : log.entries;
  if (entry && others.some((e) => sameShift(e, entry))) errors.date = `The ${entry.shift} shift on this day is already logged for ${entry.machine}. Open it under Logged shifts to change it.`;
  if (!draft.editing && others.length >= LIMITS.entries) errors.date = `This log is full at ${LIMITS.entries.toLocaleString('en-US')} shifts. Download a backup, then delete the oldest ones.`;
  if (Object.keys(errors).length) return { errors };
  return { entry, entries: [...others, entry].sort(newestFirst) };
}

// ---------- setup lists ----------
export const LISTS = {
  machines: { one: 'machine', field: 'machine', fields: { name: readName, idealSeconds: readSeconds } },
  shifts: {
    one: 'shift', field: 'shift',
    fields: { name: readName, start: (v) => (clock(v) === null ? { error: 'Enter a start time.' } : { value: v }), minutes: (v) => readMinutes(v, 'The shift length') },
  },
  reasons: { one: 'reason', field: 'reason', fields: { name: readName, kind: (v) => (Object.hasOwn(KINDS, v) ? { value: v } : { error: 'Choose what it counts as.' }) } },
};

const same = (a, b) => a.toLowerCase() === b.toLowerCase();

/** Changes one field of one item. A new name also goes into the shifts already logged; other changes only affect new ones. */
export function changeItem(log, list, index, key, typed) {
  const { fields, field, one } = LISTS[list];
  const read = fields[key](typed);
  if (read.error) return read;
  const old = log[list][index];
  const next = { ...log, [list]: log[list].map((item, i) => (i === index ? { ...item, [key]: read.value } : item)) };
  if (key !== 'name' || read.value === old.name) return { log: next };

  const logged = list === 'reasons' ? log.entries.flatMap((e) => e.stops.map((s) => s.reason)) : log.entries.map((e) => e[field]);
  const taken = [...log[list].filter((_, i) => i !== index).map((item) => item.name), ...logged.filter((name) => name !== old.name)];
  if (taken.some((name) => same(name, read.value))) return { error: `Another ${one} already has this name.` };
  const rename = (record) => (record && record[field] === old.name ? { ...record, [field]: read.value } : record);
  const inShift = (shift) => (list === 'reasons' ? { ...shift, stops: shift.stops.map(rename) } : rename(shift));
  next.entries = log.entries.map(inShift);
  if (log.draft) next.draft = { ...inShift(log.draft), editing: rename(log.draft.editing) };
  return { log: next };
}

export function addItem(log, list) {
  if (log[list].length >= LIMITS.list) return { error: `There can be at most ${LIMITS.list} here.` };
  const { one, field } = LISTS[list];
  const names = [...log[list].map((i) => i.name), ...log.entries.flatMap((e) => (list === 'reasons' ? e.stops.map((s) => s.reason) : [e[field]]))];
  const label = one[0].toUpperCase() + one.slice(1);
  let n = log[list].length + 1;
  while (names.some((name) => same(name, `${label} ${n}`))) n++;
  const blank = { machines: { idealSeconds: 30 }, shifts: { start: '07:00', minutes: 480 }, reasons: { kind: 'unplanned' } }[list];
  return { log: { ...log, [list]: [...log[list], { name: `${label} ${n}`, ...blank }] } };
}

/** Takes an item off the list. Shifts already logged with it stay as they are. */
export function removeItem(log, list, index) {
  if (log[list].length === 1) return { error: `Keep at least one ${LISTS[list].one}.` };
  return { log: { ...log, [list]: log[list].filter((_, i) => i !== index) } };
}

// ---------- backup and restore ----------
const APP = 'downtime-log';
export const toBackup = ({ machines, shifts, reasons, entries, draft = null }) => JSON.stringify({ app: APP, version: 1, machines, shifts, reasons, entries, draft });

/** Rebuilds a saved log or a backup file field by field. Throws a message a person can act on. */
export function fromBackup(text) {
  let saved;
  try { saved = JSON.parse(text); } catch { throw new Error('This file is not a Downtime Log backup.'); }
  if (saved?.app !== APP) throw new Error('This file is not a Downtime Log backup.');
  if (saved.version !== 1) throw new Error('This backup was made by a newer version of Downtime Log.');

  const log = {};
  for (const [list, { one, fields }] of Object.entries(LISTS)) {
    const items = Array.isArray(saved[list]) ? saved[list] : [];
    if (!items.length || items.length > LIMITS.list) throw new Error(`The ${list} in this backup can’t be read.`);
    log[list] = items.map((item, i) => {
      const read = Object.entries(fields).map(([key, reader]) => [key, reader(item?.[key])]);
      const bad = read.find(([, r]) => r.error);
      if (bad) throw new Error(`In this backup, ${one} ${i + 1} can’t be read. ${bad[1].error}`);
      return Object.fromEntries(read.map(([key, r]) => [key, r.value]));
    });
    if (new Set(log[list].map((i) => i.name.toLowerCase())).size < items.length) throw new Error(`In this backup, one ${one} is listed twice.`);
  }

  if (!Array.isArray(saved.entries) || saved.entries.length > LIMITS.entries) throw new Error('The shifts in this backup can’t be read.');
  const seen = new Set();
  log.entries = saved.entries.map((raw, i) => {
    const { entry, errors } = readShift(raw ?? {});
    if (!entry) throw new Error(`In this backup, shift ${i + 1} can’t be read. ${Object.values(errors)[0]}`);
    const key = JSON.stringify([entry.date, entry.shift, entry.machine]);
    if (seen.has(key)) throw new Error(`In this backup, shift ${i + 1} is there twice.`);
    seen.add(key);
    return entry;
  }).sort(newestFirst);
  log.draft = readDraft(saved.draft, log);
  return log;
}

/** The half-typed shift may hold blanks and mistakes, so only its shape is checked. */
function readDraft(raw, log) {
  if (!raw || typeof raw !== 'object' || !Array.isArray(raw.stops)) return null;
  const text = (value) => (typeof value === 'string' ? value.slice(0, 60) : '');
  const editing = log.entries.find((e) => raw.editing && sameShift(e, raw.editing));
  if (raw.editing && !editing) return null;
  const stops = raw.stops.slice(0, LIMITS.stops).filter((s) => {
    const open = s && clock(s.start) !== null && s.end === '';
    return open || !readStop(s ?? {}).error;
  }).map((s) => ({ reason: readName(s.reason).value ?? '', kind: Object.hasOwn(KINDS, s.kind) ? s.kind : '', start: text(s.start), end: text(s.end), minutes: Number(s.minutes) || 0, ...(Number.isFinite(s.since) ? { since: s.since } : {}) }));
  return {
    editing: editing ? { date: editing.date, shift: editing.shift, machine: editing.machine } : null,
    date: text(raw.date),
    ...Object.fromEntries(TEXT_FIELDS.map((key) => [key, text(raw[key])])),
    stops,
    ...(raw.touched === true && { touched: true }),
  };
}
