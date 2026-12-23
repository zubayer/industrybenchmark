// The saved work: checks on everything typed, imported or loaded.
import { CRITERIA, sumOf } from './score.js';

export const LIMITS = { suppliers: 200, name: 80 };
/** A new comparison weighs everything the same, so that no choice is made silently. */
export const emptyWork = () => ({ name: '', weights: { delivery: 25, quality: 25, price: 25, lead: 25 }, floor: 0.1, quantity: null, defectCost: null, suppliers: [] });
export const isBlank = (w) => !w.name && !w.suppliers.length;

export const UNITS = { percent: 'percent (%)', ppm: 'parts per million (ppm)' };
export const FIELDS = [
  { key: 'name', label: 'Supplier', type: 'text', max: LIMITS.name, required: true, wide: true },
  { key: 'price', label: 'Unit price, dollars', type: 'number', above: 0, most: 1e7, required: true },
  { key: 'freight', label: 'Freight per unit, dollars', type: 'number', most: 1e7, required: true, hint: 'Type 0 if the price includes delivery.' },
  { key: 'other', label: 'Duty, tariff, insurance and other cost per unit, dollars', type: 'number', most: 1e7, wide: true, hint: 'Blank counts as 0.' },
  { key: 'otd', label: 'On-time delivery, percent', type: 'number', most: 100, hint: 'Out of all deliveries, how many came by the promised date. Type 95 for 95%.' },
  { key: 'lead', label: 'Lead time, days', type: 'number', above: 0, most: 3650, hint: 'From order to delivery. Same day counts as 1.' },
  { key: 'defects', label: 'Defect rate', type: 'number', most: 1e6 },
  { key: 'unit', label: 'The defect rate is in', type: 'unit' },
  { key: 'included', label: 'In the comparison', type: 'yes', wide: true },
  { key: 'notes', label: 'Notes', type: 'area', max: 1000 },
];

const YES = ['yes', 'y', 'true', '1', ''];
const NO = ['no', 'n', 'false', '0'];
const UNIT_WORDS = { percent: 'percent', '%': 'percent', pct: 'percent', ppm: 'ppm', 'parts per million': 'ppm' };
const plain = (typed) => (typeof typed === 'string' ? typed : ['number', 'boolean'].includes(typeof typed) ? String(typed) : '');
const amount = (n) => n.toLocaleString('en-US', { maximumFractionDigits: 6 });

/** Reads 1,200 or $9.50 or 95% too. Blank is null. */
export function readNumber(label, typed, { above, most, required } = {}) {
  const text = plain(typed).trim().replace(/^\$\s*/, '').replace(/\s*%$/, '');
  if (!text) return required ? { error: `${label} is blank.` } : { value: null };
  const digits = /^\d{1,3}(,\d{3})+(\.\d*)?$/.test(text) ? text.replaceAll(',', '') : text;
  // Six decimals hold a price of a fraction of a cent, and a rate of 0.01 parts per million typed as a percent.
  const value = /^(\d+\.?\d*|\.\d+)$/.test(digits) ? Number(Number(digits).toFixed(6)) : NaN;
  if (Number.isNaN(value)) return { error: `${label} must be a number, 0 or more, such as 12 or 2.5.` };
  if (above !== undefined && value <= above) return { error: `${label} must be above ${above}.` };
  return value > most ? { error: `${label} can be at most ${amount(most)}.` } : { value };
}

function readField(field, typed) {
  const { label, type, max, required } = field;
  if (type === 'number') return readNumber(label, typed, field);
  const raw = plain(typed);
  const value = type === 'area' ? raw.replace(/\r\n?/g, '\n').trim() : raw.trim().replace(/\s+/g, ' ');
  const word = value.toLowerCase();
  if (type === 'yes') return YES.includes(word) ? { value: true } : NO.includes(word) ? { value: false } : { error: `${label} must be yes or no.` };
  if (type === 'unit') return !word ? { value: null } : UNIT_WORDS[word] ? { value: UNIT_WORDS[word] } : { error: 'The unit of the defect rate must be percent or ppm.' };
  if (!value && required) return { error: `${label} is blank.` };
  return value.length > max ? { error: `${label} can have at most ${max} characters.` } : { value };
}

/** Checks one supplier. Returns { value } or { errors }. */
export function readSupplier(raw) {
  const errors = {};
  const value = {};
  for (const field of FIELDS) {
    const read = readField(field, raw?.[field.key]);
    if (read.error) errors[field.key] = read.error;
    value[field.key] = read.value;
  }
  // A spreadsheet can turn 95% into 0.95.
  if (value.otd > 0 && value.otd <= 1) errors.otd = `On-time delivery is a percent, so ${value.otd} would mean almost never. Type 95 for 95%.`;
  if (value.defects !== null && value.unit === null) errors.unit ??= 'Say whether the defect rate is in percent or ppm. A mix-up is a factor of 10,000.';
  if (value.unit === 'percent' && value.defects > 100) errors.defects = 'Defects can’t be more than 100 percent. Is this in parts per million?';
  value.unit ??= 'percent';
  return Object.keys(errors).length ? { errors } : { value };
}

const keyOf = (name) => name.toLowerCase();
const tooMany = `There can be at most ${LIMITS.suppliers} suppliers.`;

/** Adds a supplier, or replaces `editing`, one that is here now. Returns { work, value } or { errors }. */
export function saveSupplier(work, raw, editing = null) {
  const { value, errors } = readSupplier(raw);
  if (errors) return { errors };
  const at = editing ? work.suppliers.findIndex((s) => s.name === editing.name) : -1;
  if (editing && at < 0) return { errors: { full: 'This supplier is no longer here. It may have been deleted in another tab.' } };
  if (work.suppliers.some((s, i) => i !== at && keyOf(s.name) === keyOf(value.name))) return { errors: { name: `${value.name} is already here.` } };
  if (at < 0 && work.suppliers.length >= LIMITS.suppliers) return { errors: { full: tooMany } };
  return { work: { ...work, suppliers: at < 0 ? [...work.suppliers, value] : work.suppliers.with(at, value) }, value };
}
export const removeSupplier = (work, { name }) => ({ ...work, suppliers: work.suppliers.filter((s) => s.name !== name) });
export const readName = (typed) => readField({ label: 'The name', type: 'text', max: LIMITS.name }, typed);

export const WEIGHTS = { delivery: 'On-time delivery', quality: 'Quality', price: 'Price', lead: 'Lead time' };
const FLOOR = { label: 'The smallest defect rate', above: 0, most: 10, required: true };

/** How far the typed weights are from 100. Null when one of them isn't a number. Blank is 0. */
export function weightGap(raw) {
  const read = CRITERIA.map((c) => readNumber(WEIGHTS[c], raw[c], { most: 100 }));
  if (read.some((r) => r.error)) return null;
  return Number((100 - sumOf(Object.fromEntries(CRITERIA.map((c, i) => [c, read[i].value ?? 0])))).toFixed(6));
}

/** Weights and the floor on defects. Returns { weights, floor } or { errors }. */
export function readScoring(raw) {
  const errors = {};
  const weights = {};
  for (const c of CRITERIA) {
    const { value, error } = readNumber(`The weight of ${WEIGHTS[c].toLowerCase()}`, raw?.weights?.[c], { most: 100 });
    if (error) errors[c] = error;
    weights[c] = value ?? 0;
  }
  const floor = readNumber(FLOOR.label, raw?.floor, FLOOR);
  if (floor.error) errors.floor = floor.error;
  if (!CRITERIA.some((c) => errors[c]) && sumOf(weights) !== 100) {
    const sum = sumOf(weights);
    errors.sum = `The weights add up to ${amount(sum)}. They must add up to 100, so ${sum < 100 ? `add ${amount(100 - sum)}` : `take off ${amount(sum - 100)}`}.`;
  }
  return Object.keys(errors).length ? { errors } : { weights, floor: floor.value };
}

/** What the order is about. Both can be blank, and then there is no landed cost yet. */
export function readOrder(raw) {
  const quantity = readNumber('The quantity', raw?.quantity, { above: 0, most: 1e9 });
  const defectCost = readNumber('The cost of one defect', raw?.defectCost, { most: 1e7 });
  const errors = { ...(quantity.error && { quantity: quantity.error }), ...(defectCost.error && { defectCost: defectCost.error }) };
  return Object.keys(errors).length ? { errors } : { quantity: quantity.value, defectCost: defectCost.value };
}

/**
 * Adds rows from a file. A row whose supplier is already here replaces it, and a column that the file leaves out keeps what is here.
 * All rows go in, or none. `settings` holds the weights and the order, where the file has them.
 */
export function mergeSuppliers(work, rows, settings = {}) {
  const errors = [];
  const list = new Map(work.suppliers.map((s) => [keyOf(s.name), s]));
  const seen = new Set();
  let changed = 0;
  for (const { row, raw } of rows) {
    const key = keyOf(plain(raw.name).trim().replace(/\s+/g, ' '));
    const old = list.get(key);
    const full = { ...old, ...raw };
    // A rate from the file never borrows its unit from what was here.
    if (raw.defects !== undefined && raw.unit === undefined) full.unit = '';
    const { value, errors: wrong } = readSupplier(full);
    if (wrong) { errors.push(`Row ${row}: ${Object.values(wrong)[0]}`); continue; }
    if (seen.has(key)) errors.push(`Row ${row}: ${value.name} is in the file twice.`);
    seen.add(key);
    if (old) changed += 1;
    list.set(key, value);
  }
  const scoring = readScoring({ weights: { ...work.weights, ...settings.weights }, floor: settings.floor ?? work.floor });
  const order = readOrder({ quantity: settings.quantity ?? work.quantity, defectCost: settings.defectCost ?? work.defectCost });
  for (const wrong of [scoring, order]) if (wrong.errors) errors.push(Object.values(wrong.errors)[0]);
  if (list.size > LIMITS.suppliers) errors.push(tooMany);
  if (errors.length) return { errors };
  return { work: { ...work, ...scoring, ...order, suppliers: [...list.values()] }, added: rows.length - changed, changed };
}

/** Puts on-time percents worked out from deliveries on the suppliers with the same name. Returns { work, updated, unknown, waiting }. */
export function applyOnTime(work, results) {
  const known = new Map(results.map((r) => [keyOf(r.supplier), r]));
  const updated = [];
  const suppliers = work.suppliers.map((s) => {
    const found = known.get(keyOf(s.name));
    if (!found?.counted) return s;
    updated.push(found);
    return { ...s, otd: Number(((found.onTime / found.counted) * 100).toFixed(6)) };
  });
  const here = new Set(work.suppliers.map((s) => keyOf(s.name)));
  return {
    work: { ...work, suppliers },
    updated,
    unknown: results.filter((r) => !here.has(keyOf(r.supplier))),
    waiting: results.filter((r) => here.has(keyOf(r.supplier)) && !r.counted),
  };
}

// ---------- what the browser keeps ----------
const APP = 'supplier-scorecard';
export const toSaved = (work) => JSON.stringify({ app: APP, version: 1, ...work });

/** Rebuilds saved work field by field. Throws a message a person can act on. */
export function fromSaved(text) {
  let saved;
  try { saved = JSON.parse(text); } catch { throw new Error('It is not complete.'); }
  if (saved?.app !== APP || saved.version !== 1 || !Array.isArray(saved.suppliers) || saved.suppliers.length > LIMITS.suppliers) throw new Error('It was not written by this version.');
  const scoring = readScoring(saved);
  const order = readOrder(saved);
  if (scoring.errors || order.errors) throw new Error('Its weights or order are damaged.');
  const seen = new Set();
  const suppliers = saved.suppliers.map((raw, i) => {
    const { value } = readSupplier(raw);
    if (!value || seen.has(keyOf(value.name))) throw new Error(`Supplier ${i + 1} is damaged.`);
    seen.add(keyOf(value.name));
    return value;
  });
  return { name: readName(saved.name).value ?? '', ...scoring, ...order, suppliers };
}
