// What can be typed, the checks on it, and the whole calculation from typed numbers to results.
import { irr, npv, payback } from './finance.js';
import { taxes } from './tax.js';

const MONEY = 1e9;
/** Numbers, in the order of the page. `needed` ones can't be blank. Blank others count as 0. */
export const NUMBERS = {
  equipment: { name: 'equipment price', min: 0, max: MONEY, needed: true },
  installation: { name: 'installation cost', min: 0, max: MONEY },
  training: { name: 'training cost', min: 0, max: MONEY },
  other: { name: 'other cost', min: 0, max: MONEY },
  laborHours: { name: 'hours saved', min: 0, max: 1e7, with: 'laborRate' },
  laborRate: { name: 'cost per labor hour', min: 0, max: 1e6, with: 'laborHours' },
  scrapUnits: { name: 'number of units', min: 0, max: 1e10, with: 'scrapCost' },
  scrapCost: { name: 'cost per unit', min: 0, max: 1e7, with: 'scrapUnits' },
  downHours: { name: 'downtime hours', min: 0, max: 1e6, with: 'downCost' },
  downCost: { name: 'cost per downtime hour', min: 0, max: 1e8, with: 'downHours' },
  maintenance: { name: 'added maintenance', min: -MONEY, max: MONEY },
  life: { name: 'life', min: 1, max: 40, needed: true, whole: true },
  salvage: { name: 'salvage value', min: -MONEY, max: MONEY },
  marr: { name: 'MARR', min: 0, max: 100, needed: true, percent: true },
  taxRate: { name: 'tax rate', min: 0, max: 60, percent: true },
};
/** Words, with the most characters that still fit the one-page request. */
export const WORDS = { title: 80, site: 60, person: 60, purpose: 300, options: 400, basis: 300, recommendation: 300 };
export const METHODS = ['5', '3', '7', '10', 'all'];
export const FIELDS = [...Object.keys(NUMBERS), ...Object.keys(WORDS), 'method'];

export const emptyRequest = () => Object.fromEntries(FIELDS.map((key) => [key, key === 'method' ? '7' : '']));
export const isBlank = (request) => FIELDS.every((key) => key === 'method' || !request[key].trim());

/** Reads "12,500.50", "$12,500", "−300" or "12%". Returns null for a blank and NaN for anything unclear. */
export function readNumber(text) {
  if (!text.trim()) return null;
  const plain = text.trim().replace(/^([-−]?)\s*\$\s*/, '$1').replace(/\s*%$/, '').replace('−', '-');
  return /^-?(\d+|\d{1,3}(,\d{3})+)?(\.\d+)?$/.test(plain) && /\d/.test(plain) ? Number(plain.replaceAll(',', '')) : NaN;
}

const capital = (text) => text[0].toUpperCase() + text.slice(1);
const amount = (value) => value.toLocaleString('en-US');

/** Turns the typed text into numbers, with a message for each field that can't be used. */
export function readNumbers(request) {
  const values = {};
  const errors = {};
  for (const [key, field] of Object.entries(NUMBERS)) {
    const value = readNumber(request[key]);
    const name = capital(field.name);
    if (value === null) {
      if (field.needed) errors[key] = `Enter the ${field.name}.`;
    } else if (Number.isNaN(value)) errors[key] = `${name} must be a number, like ${field.percent ? '12' : field.whole ? '7' : '1,250'}.`;
    else if (field.whole && !Number.isInteger(value)) errors[key] = `${name} must be in whole years.`;
    else if (value < field.min) errors[key] = field.min === 0 ? `${name} can’t be negative.` : `${name} must be at least ${amount(field.min)}.`;
    else if (value > field.max) errors[key] = `${name} can be at most ${amount(field.max)}.`;
    values[key] = value ?? 0;
  }
  for (const [key, field] of Object.entries(NUMBERS)) {
    if (field.with && !errors[key] && !request[key].trim() && values[field.with]) errors[key] = `Enter the ${field.name} too.`;
  }
  if (!errors.equipment && values.equipment === 0) errors.equipment = 'Equipment price must be above zero.';
  return { values, errors };
}

/** Savings per year. `share` 0.8 means that labor, scrap and downtime savings come in 20% lower. Maintenance stays. */
export function savings(v, share = 1) {
  const labor = v.laborHours * v.laborRate * share;
  const scrap = v.scrapUnits * v.scrapCost * share;
  const downtime = v.downHours * v.downCost * share;
  const gross = labor + scrap + downtime;
  return { labor, scrap, downtime, gross, maintenance: v.maintenance, net: gross - v.maintenance };
}

const RISKS = [-0.2, -0.1, 0, 0.1];

function cashFlows(v, method, share = 1, taxed = v.taxRate > 0) {
  const first = v.equipment + v.installation + v.training + v.other;
  const { net } = savings(v, share);
  const during = [0, ...Array(v.life).fill(net)];
  const atEnd = Array(v.life + 1).fill(0);
  atEnd[v.life] = v.salvage;
  let tax = null;
  if (taxed) {
    // Freight, installation and testing belong to the basis (Publication 946). Training is deducted in year 1.
    tax = taxes({ basis: first - v.training, expensed: v.training, net, life: v.life, salvage: v.salvage, rate: v.taxRate / 100, method });
    tax.years.forEach((year, i) => { during[i + 1] -= year.tax; });
    atEnd[v.life] -= tax.gainTax;
  }
  const flows = during.map((amount, t) => (t ? amount + atEnd[t] : -first));
  return { first, during, atEnd, flows, tax };
}

/** Everything the page and the request show, from checked numbers. Rates in `v` are percentages. */
export function calculate(v, method) {
  const rate = v.marr / 100;
  const { first, during, atEnd, flows, tax } = cashFlows(v, method);
  const worth = (share, taxed) => npv(rate, cashFlows(v, method, share, taxed).flows);
  const value = npv(rate, flows);

  let total = 0;
  let discounted = 0;
  const rows = flows.map((flow, t) => {
    const factor = (1 + rate) ** -t;
    total += flow;
    discounted += flow * factor;
    return { year: t, during: during[t], atEnd: atEnd[t], ...(tax && t ? tax.years[t - 1] : {}), flow, factor, present: flow * factor, total, discounted };
  });

  // NPV changes in a straight line with the savings, so two points give the share at which it is zero.
  const slope = value - worth(0);
  return {
    first, savings: savings(v), tax, rows, npv: value, irr: irr(flows),
    payback: payback(first, during, atEnd), discountedPayback: payback(first, during, atEnd, rate),
    beforeTax: tax ? worth(1, false) : null,
    risks: RISKS.map((change) => ({ change, npv: worth(1 + change) })),
    breakEven: slope > 0 ? -value / slope : null, // −0.16: NPV is zero when savings are 16% lower
  };
}

/** Neighboring years with the same cash flow as one line, so that a long life still fits the page. */
export function shortRows(rows) {
  const cents = (value) => Math.round(value * 100);
  const lines = [];
  for (const row of rows) {
    const last = lines.at(-1);
    if (row.year && last?.from && cents(last.flow) === cents(row.flow)) Object.assign(last, { to: row.year, present: last.present + row.present, discounted: row.discounted });
    else lines.push({ from: row.year, to: row.year, flow: row.flow, present: row.present, discounted: row.discounted });
  }
  return lines;
}

// ---------- the saved file ----------
const APP = 'capital-request-builder';
export const toBackup = (request) => JSON.stringify({ app: APP, version: 1, request }, null, 1);

export function fromBackup(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('This file is not a saved request.'); }
  if (data?.app !== APP || data.version !== 1 || typeof data.request !== 'object' || !data.request) throw new Error('This file is not a saved request from this tool.');
  const request = emptyRequest();
  for (const key of FIELDS) {
    const value = data.request[key] ?? request[key];
    const longest = WORDS[key] ?? 24;
    if (typeof value !== 'string' || value.length > longest || (key === 'method' && !METHODS.includes(value))) throw new Error(`The entry “${key}” in this file can’t be used.`);
    request[key] = value;
  }
  return request;
}
