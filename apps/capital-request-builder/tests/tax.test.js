import test from 'node:test';
import assert from 'node:assert/strict';
import { MACRS, depreciation, taxes } from '../js/tax.js';
import { calculate, emptyRequest, readNumbers } from '../js/model.js';

const near = (actual, expected, within = 0.005) => assert.ok(Math.abs(actual - expected) <= within, `${actual} is not within ${within} of ${expected}`);
const results = (typed, method) => calculate(readNumbers({ ...emptyRequest(), ...typed }).values, method);

test('every MACRS table adds up to 100%', () => {
  for (const [years, table] of Object.entries(MACRS)) {
    near(table.reduce((a, b) => a + b, 0), 100, 1e-9);
    assert.equal(table.length, Number(years) + 1);
  }
});

test('published: examples in IRS Publication 946 for 2025', () => {
  assert.deepEqual(depreciation(5000, '3', 10).slice(0, 3).map((v) => v.toFixed(2)), ['1666.50', '2222.50', '740.50']);
  near(depreciation(15000, '7', 10)[0], 2144, 0.5);
});

test('a sale halves the last year, but not once the table has ended', () => {
  const last = (life) => Number(depreciation(100, '5', life).at(-1).toFixed(4));
  assert.deepEqual([1, 2, 5, 6, 7].map(last), [0, 16, 5.76, 5.76, 0]);
});

// Published: Eschenbach, Lavelle and Lewis, "The Tax Cuts and Jobs Act and Teaching Engineering Economy", ASEE 2019, https://peer.asee.org/33428.pdf
test('published: a $10,000 asset sold for $2,000 in year 2', () => {
  const macrs = taxes({ basis: 10000, expensed: 0, net: 0, life: 2, salvage: 2000, rate: 0.21, method: '5' });
  assert.deepEqual(macrs.years.map((y) => Math.round(y.depreciation)), [2000, 1600]);
  near(macrs.book, 6400);
  near(macrs.gain, -4400);
  const all = taxes({ basis: 10000, expensed: 0, net: 0, life: 2, salvage: 2000, rate: 0.21, method: 'all' });
  near(all.gain, 2000);
});

test('published: $25,000 of equipment that saves $8,000 a year (table 4)', () => {
  const typed = { equipment: '25000', scrapUnits: '8000', scrapCost: '1', life: '5', salvage: '6000', marr: '10' };
  near(results(typed, 'all').irr.rate, 0.222, 0.0005);
  const r = results({ ...typed, taxRate: '21' }, 'all');
  assert.deepEqual(r.rows.slice(2, 5).map((row) => Math.round(row.tax)), [1680, 1680, 1680]);
  near(r.tax.gainTax, 1260);
  // They take the $5,250 saved by the deduction at year 0, this tool one year later. Moved to year 0, the flows are theirs.
  const flows = r.rows.map((row) => row.flow);
  flows[0] += 5250; flows[1] -= 5250;
  assert.deepEqual(flows.map(Math.round), [-19750, 6320, 6320, 6320, 6320, 11060]);
});

test('over the whole life, tax is the rate times the profit, whatever the method', () => {
  for (const method of ['3', '5', '7', '10', 'all']) {
    for (const life of [1, 2, 3, 5, 6, 8, 11, 20]) {
      const t = taxes({ basis: 40000, expensed: 3000, net: 9000, life, salvage: 5000, rate: 0.25, method });
      near(t.years.reduce((sum, y) => sum + y.tax, 0) + t.gainTax, 0.25 * (9000 * life + 5000 - 40000 - 3000), 1e-6);
    }
  }
});
