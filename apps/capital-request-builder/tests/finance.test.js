import test from 'node:test';
import assert from 'node:assert/strict';
import { irr, npv, payback, zeroRates } from '../js/finance.js';

const near = (actual, expected, within) => assert.ok(Math.abs(actual - expected) <= within, `${actual} is not within ${within} of ${expected}`);
const even = (cost, saving, years, salvage = 0) => [-cost, ...Array(years - 1).fill(saving), saving + salvage];
const back = (cost, savings, rate = 0, salvage = 0) => payback(cost, [0, ...savings], [...Array(savings.length).fill(0), salvage], rate);

test('the worked example: 10,000 for 3,000 a year over 5 years at 10%', () => {
  const flows = even(10000, 3000, 5);
  near(npv(0.1, flows), 1372.36, 0.005);
  near(irr(flows).rate, 0.1524, 0.00005);
  near(back(10000, Array(5).fill(3000)).years, 3.33, 0.005);
  near(back(10000, Array(5).fill(3000), 0.1).years, 4.26, 0.005);
});

// Published: slides for White, Case and Pratt, Principles of Engineering Economic Analysis, chapters 5 and 8.
// https://faculty.ksu.edu.sa/sites/default/files/Ch05.pdf and Ch08.pdf (read December 23, 2026)
test('published: the placement machine (examples 5.2, 5.6, 5.8 and 8.1)', () => {
  const flows = even(500000, 92500, 10, 50000);
  near(npv(0.1, flows), 87650, 1); // they print 87,650.50 from tables and 87,649.62 from Excel
  near(irr(flows).rate, 0.138003, 0.000001);
  near(back(500000, Array(10).fill(92500)).years, 5.41, 0.005);
  near(back(500000, Array(10).fill(92500), 0.1).years, 8.16, 0.01); // their logarithm formula, see the README
});

test('published: two alternatives (examples 5.3, 5.9 and 8.5)', () => {
  for (const [cost, saving, worth, rate, years] of [[300000, 55000, 37951, 0.1287, 8.273], [450000, 80000, 41566, 0.1211, 8.674]]) {
    near(npv(0.1, even(cost, saving, 10)), worth, 1);
    near(irr(even(cost, saving, 10)).rate, rate, 0.00005);
    near(back(cost, Array(10).fill(saving), 0.1).years, years, 0.01);
  }
});

test('published: payback and present worth can rank projects differently (example 5.10)', () => {
  const alternatives = [[[5000, 5000, 0, 0, 1000], 2, -701.39], [[5000, 4000, 3000, 2000, 1000], 2.33, 2092.13], [[2500, 2500, 2500, 2500, 12500], 4, 5686.18]];
  for (const [savings, years, worth] of alternatives) {
    near(back(10000, savings).years, years, 0.005);
    near(npv(0.1, [-10000, ...savings]), worth, 0.01);
  }
});

test('published: a cash flow with three rates of return (example 8.2)', () => {
  const found = irr([-4000, 16400, -22320, 10080]);
  assert.equal(found.kind, 'several');
  assert.deepEqual(found.rates.map((r) => Math.round(r * 1e6) / 1e6), [0.2, 0.4, 0.5]);
});

// Published: Schmid and Vanderby, Engineering Economics, https://openpress.usask.ca/engecon/?p=415
test('published: a 25% rate of return, and payback between two years', () => {
  assert.equal(irr([-2000, 1300, 1500]).kind, 'one');
  near(irr([-2000, 1300, 1500]).rate, 0.25, 1e-12);
  near(back(345, [75, 75, 75, 100, 50]).years, 4.4, 1e-9);
});

test('no rate of return, and why', () => {
  assert.deepEqual(irr([-1000, -5, -5]), { kind: 'none', why: 'no return' });
  assert.deepEqual(irr([-1000, 0, 0]), { kind: 'none', why: 'no return' });
  assert.deepEqual(irr([-1000, 1000, -1000]), { kind: 'none', why: 'no rate' });
});

test('one rate is only given when it can be compared with the MARR', () => {
  assert.equal(irr([-1000, 500]).rate.toFixed(9), '-0.500000000');
  assert.equal(irr([-1000, 500, 500]).rate, 0);
  // A removal cost adds a second rate far below zero, which changes nothing for a MARR from 0% up.
  const removal = [-85000, ...Array(6).fill(22140), -7860];
  assert.equal(zeroRates(removal).length, 2);
  const { kind, rate } = irr(removal);
  assert.equal(kind, 'one');
  for (let marr = 0; marr < 1; marr += 0.01) assert.equal(npv(marr, removal) > 0, rate > marr);
  // NPV touches zero at 20% and is negative everywhere else.
  assert.equal(irr([-1000, 2400, -1440]).kind, 'touch');
  assert.ok(npv(0.1, [-1000, 2400, -1440]) < 0 && npv(0.3, [-1000, 2400, -1440]) < 0);
});

test('rates far from the usual range and long lives', () => {
  near(irr([-1, 1000]).rate, 999, 1e-6);
  near(irr(even(1000, 1, 40)).rate, -0.1062, 0.01);
  for (const rate of [0.001, 0.07, 0.6]) {
    const factor = (1 - (1 + rate) ** -40) / rate;
    near(irr(even(factor * 500, 500, 40)).rate, rate, 1e-9);
  }
});

test('payback at the edges', () => {
  assert.deepEqual(back(1000, [250, 250, 250, 250]), { years: 4, by: 'savings' });
  assert.deepEqual(back(1000, [200, 200, 200]), { years: null, why: 'never' });
  assert.deepEqual(back(1000, [300, 300, 300], 0, 100), { years: 3, by: 'end' });
  assert.deepEqual(back(1000, [600, 600], 0, -500), { years: null, why: 'lost' });
  assert.equal(back(1000, [600, 600], 0, -200).years.toFixed(4), '1.6667'); // still ahead after the removal
  assert.deepEqual(back(0.3, [0.1, 0.1, 0.1]), { years: 3, by: 'savings' });
});
