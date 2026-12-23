import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { barSizes } from '../js/bars.js';
import { toCsv } from '../js/csv.js';
import { npv, zeroRates } from '../js/finance.js';
import { calculate, emptyRequest, fromBackup, isBlank, readNumber, readNumbers, savings, shortRows, toBackup } from '../js/model.js';
import { exampleRequest } from '../js/sample.js';
import { basisWords, irrWords, money, paybackWords, riskWords, verdict } from '../js/words.js';

const near = (actual, expected, within = 0.005) => assert.ok(Math.abs(actual - expected) <= within, `${actual} is not within ${within} of ${expected}`);
const typed = (more) => ({ ...emptyRequest(), equipment: '10,000', life: '5', marr: '10', scrapUnits: '3000', scrapCost: '1', ...more });
const results = (request, method = request.method) => { const { values, errors } = readNumbers(request); assert.deepEqual(errors, {}); return { values, ...calculate(values, method) }; };

const reference = JSON.parse(readFileSync(new URL('./reference/reference.json', import.meta.url)));

test('300 random projects agree with a separate Python version', () => {
  const cases = reference.projects;
  assert.equal(cases.length, 300);
  const seen = {};
  for (const c of cases) {
    const r = calculate(c.values, c.method);
    r.rows.forEach((row, t) => near(row.flow, c.flows[t], 0.001));
    near(r.npv, c.npv, 0.001);
    for (const [ours, theirs] of [[r.payback, c.payback], [r.discountedPayback, c.discounted]]) {
      if (theirs === null) assert.equal(ours.years, null); else near(ours.years, theirs, 1e-6);
    }
    const from0 = c.rates.filter((rate) => rate >= 0);
    if (r.irr.kind === 'one') near(r.irr.rate, from0.length ? from0[0] : c.rates[0], 1e-6);
    if (r.irr.kind === 'several') r.irr.rates.forEach((rate, i) => near(rate, from0[i], 1e-6));
    if (r.irr.kind === 'none' && r.irr.why === 'no rate') assert.ok(from0.length === 0 && c.rates.length !== 1);
    seen[r.irr.kind] = (seen[r.irr.kind] ?? 0) + 1;
    // The rule behind the page's words: with one rate, IRR above MARR and NPV above zero are the same thing.
    if (r.irr.kind === 'one') assert.equal(r.irr.rate > c.values.marr / 100, r.npv > 0);
  }
  assert.ok(seen.one > 150 && seen.several && seen.none > 50, JSON.stringify(seen));
});

test('200 random cash flows with many changes of sign: the same rates as numpy finds', () => {
  assert.equal(reference.wild.length, 200);
  for (const { flows, rates } of reference.wild) {
    const ours = zeroRates(flows);
    assert.equal(ours.length, rates.length, JSON.stringify({ flows, rates, ours }));
    ours.forEach((rate, i) => near(rate, rates[i], 1e-6 * (1 + rates[i])));
  }
});

test('100 cash flows built from two to four chosen rates: exactly those rates come back', () => {
  let state = 7;
  const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
  for (let i = 0; i < 100; i++) {
    const rates = Array.from({ length: 2 + (i % 3) }, (_, k) => Math.round(random() * 20 + k * 25) / 100);
    // Multiplying out (y − (1 + rate)) for each rate gives a cash flow whose NPV is zero at just those rates.
    const flows = rates.reduce((c, r) => [...c, 0].map((v, t) => v - (t ? c[t - 1] * (1 + r) : 0)), [-1000]);
    const found = zeroRates(flows);
    assert.equal(found.length, rates.length, String(rates));
    found.forEach((rate, k) => near(rate, rates[k], 1e-9));
  }
});

test('the example adds up by hand, and 20% lower savings turn it negative', () => {
  const r = results(exampleRequest());
  assert.equal(r.first, 68000 + 9500 + 2500 + 5000);
  assert.deepEqual([r.savings.labor, r.savings.scrap, r.savings.downtime, r.savings.net], [620 * 32, 1500 * 2.4, 18 * 150, 22140]);
  const factor = (1 - 1.12 ** -7) / 0.12;
  near(r.npv, -85000 + 22140 * factor + 8000 / 1.12 ** 7);
  near(r.risks[0].npv, -85000 + (26140 * 0.8 - 4000) * factor + 8000 / 1.12 ** 7);
  assert.ok(r.risks[0].npv < 0);
  assert.match(riskWords(r), /^With savings 20% lower, NPV turns negative, at −\$4,199\. It reaches zero at 16\.5% lower\.$/);
});

test('at the break-even share NPV is zero, before and after tax', () => {
  for (const taxRate of ['', '25']) {
    const { values, breakEven } = results({ ...exampleRequest(), taxRate });
    const { net } = savings(values, 1 + breakEven);
    const same = { ...values, laborHours: 0, scrapUnits: 1, scrapCost: net + values.maintenance, downHours: 0 };
    near(calculate(same, '7').npv, 0, 1e-6);
  }
});

test('typed numbers', () => {
  for (const [text, value] of [['12,500.50', 12500.5], [' $1,250 ', 1250], ['−300', -300], ['-$300', -300], ['12%', 12], ['.5', 0.5], ['', null], ['0', 0]]) assert.equal(readNumber(text), value, text);
  for (const text of ['abc', '1,25', '1.2.3', '12 500', '1e5', '-', '.', '$', 'NaN', 'Infinity', '5-3', '1,2345']) assert.ok(Number.isNaN(readNumber(text)), text);
});

test('bad entries get a message and never a result', () => {
  const message = (more) => readNumbers(typed(more)).errors;
  assert.deepEqual(readNumbers(emptyRequest()).errors, { equipment: 'Enter the equipment price.', life: 'Enter the life.', marr: 'Enter the MARR.' });
  assert.equal(message({ equipment: '-5' }).equipment, 'Equipment price can’t be negative.');
  assert.equal(message({ equipment: '0' }).equipment, 'Equipment price must be above zero.');
  assert.equal(message({ marr: 'ten' }).marr, 'MARR must be a number, like 12.');
  assert.equal(message({ marr: '101' }).marr, 'MARR can be at most 100.');
  assert.equal(message({ life: '2.5' }).life, 'Life must be in whole years.');
  assert.equal(message({ life: '0' }).life, 'Life must be at least 1.');
  assert.equal(message({ laborHours: '100' }).laborRate, 'Enter the cost per labor hour too.');
  assert.equal(message({ laborRate: '30' }).laborHours, 'Enter the hours saved too.');
  assert.deepEqual(message({ laborHours: '0', salvage: '-500', maintenance: '-200' }), {});
});

test('words for every kind of result', () => {
  const say = (more) => { const r = results(typed(more)); return { v: verdict(r, r.values.marr), i: irrWords(r), p: paybackWords(r.payback, r.values.life), s: riskWords(r) }; };
  let w = say({});
  assert.equal(w.v, 'Earns more than the 10% MARR: NPV is $1,372.');
  assert.deepEqual(w.i, { value: '15.24%', note: 'above the MARR' });
  assert.equal(w.p.value, '3.33 years');
  w = say({ scrapUnits: '1500' });
  assert.equal(w.v, 'Doesn’t earn the 10% MARR: NPV is −$4,314.');
  assert.deepEqual(w.i, { value: '−8.88%', note: 'less comes back than was spent' });
  assert.deepEqual(w.p, { value: 'Never', note: 'not within 5 years' });
  assert.match(w.s, /^Savings would have to be 75\.9% higher/);
  w = say({ scrapUnits: '', scrapCost: '' });
  assert.deepEqual(w.i, { value: 'None', note: 'no money comes back' });
  assert.equal(w.s, '');
  w = say({ salvage: '-30000' });
  assert.equal(w.i.value, 'None');
  assert.equal(w.p.note, 'repaid at first, but not after the end costs');
  w = say({ scrapUnits: '5000', life: '2', marr: '0' });
  assert.equal(w.v, 'Just earns the 0% MARR: NPV is $0.');
  assert.equal(w.i.note, 'equal to the MARR');
  w = say({ scrapUnits: '25,000', life: '2', salvage: '-40000' }); // −10,000, +25,000, −15,000
  assert.deepEqual(w.i, { value: 'Several', note: '0.00% and 50.00% both fit, so go by NPV' });
  assert.equal(money(-0.4), '$0');
});

test('the request always says whether tax is in', () => {
  const plain = results(exampleRequest());
  assert.match(basisWords(plain, plain.values, '7'), /^Before income tax\./);
  const taxed = results({ ...exampleRequest(), taxRate: '25' });
  assert.match(basisWords(taxed, taxed.values, '7'), /^After 25% income tax: MACRS 7-year property/);
  near(taxed.beforeTax, plain.npv, 1e-9);
});

test('the short table keeps every dollar', () => {
  for (const taxRate of ['', '25']) {
    const { rows, npv: value } = results({ ...exampleRequest(), life: '30', taxRate });
    const lines = shortRows(rows);
    assert.ok(lines.length <= 12);
    near(lines.reduce((sum, l) => sum + l.present, 0), value, 1e-6);
    near(lines.reduce((sum, l) => sum + l.flow * (l.to - l.from + 1), 0), rows.reduce((sum, r) => sum + r.flow, 0), 0.5);
    assert.equal(lines.at(-1).to, 30);
  }
});

test('the CSV can be added up again', () => {
  for (const taxRate of ['', '25']) {
    const r = results({ ...exampleRequest(), taxRate });
    const [head, ...lines] = toCsv(r).trim().split('\r\n').map((line) => line.split(','));
    assert.equal(lines.length, 8);
    assert.equal(head.includes('income_tax'), !!taxRate);
    const column = (name) => lines.map((line) => Number(line[head.indexOf(name)]));
    near(npv(0.12, column('net_cash_flow')), r.npv, 0.05);
    near(column('cumulative_present_value').at(-1), r.npv, 0.01);
    column('net_cash_flow').forEach((flow, t) => { if (t) near(column('net_savings')[t] - (taxRate ? column('income_tax')[t] : 0) + column(taxRate ? 'salvage_after_tax' : 'salvage')[t], flow, 0.02); });
  }
});

test('a saved file comes back unchanged, and other files are refused', () => {
  const request = { ...exampleRequest(), purpose: 'Line one\n"quotes", <b>, é' };
  assert.deepEqual(fromBackup(toBackup(request)), request);
  assert.ok(isBlank(emptyRequest()) && !isBlank(request));
  for (const text of ['', 'hello', '[]', 'null', '{}', '{"app":"capital-request-builder","version":2,"request":{}}', toBackup({ ...request, life: 7 }), toBackup({ ...request, method: '4' }), toBackup({ ...request, title: 'x'.repeat(81) })]) assert.throws(() => fromBackup(text), /file/);
});

test('bars start at zero and stay on the track', () => {
  const { zero, bars } = barSizes([-50, 50, 150]);
  assert.equal(zero, 25);
  assert.deepEqual(bars, [{ start: 0, size: 25 }, { start: 25, size: 25 }, { start: 25, size: 75 }]);
  assert.deepEqual(barSizes([0, 0]).bars[0], { start: 0, size: 0 });
});
