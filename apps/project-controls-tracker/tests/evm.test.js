import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { budgetAt, costWord, latest, measure, missing, scheduleWord, track } from '../js/evm.js';

const near = (actual, expected, label) => {
  if (expected === null) return assert.equal(actual, null, label);
  assert.ok(actual !== null && Math.abs(actual - expected) <= 1e-9 * Math.max(1, Math.abs(expected)), `${label}: ${actual} instead of ${expected}`);
};
const round = (value, digits) => Number(value.toFixed(digits));

test('the worked example in the README', () => {
  const r = measure({ bac: 100_000, pv: 50_000, ev: 40_000, ac: 45_000 });
  assert.deepEqual([r.cv, r.sv, round(r.cpi, 3), r.spi, r.eac, r.etc, r.vac], [-5000, -10_000, 0.889, 0.8, 112_500, 67_500, -12_500]);
  assert.deepEqual(r.forecasts, { same: 112_500, plan: 105_000, both: 129_375 });
  assert.equal(scheduleWord(r), 'behind schedule');
  assert.equal(costWord(r), 'over budget');
});

test('a published example from the Project Management Institute', () => {
  // pmi.org/learning/library/earned-value-analysis-forecast-outcomes-7898: week 20 of a 40-week, $100,000 project.
  const r = measure({ bac: 100_000, pv: 50_000, ev: 40_000, ac: 60_000 });
  assert.deepEqual([r.cv, r.sv, round(r.cpi, 2), round(r.spi, 2)], [-20_000, -10_000, 0.67, 0.8]);
  near(r.eac, 150_000, 'EAC');
  near(r.vac, -50_000, 'VAC');
});

test('a published example from a college workbook, with its rounding', () => {
  // spscc.pressbooks.pub/pmworkbook, chapter 10: the totals at the end of month 3.
  const r = measure({ bac: 150_300, pv: 53_100, ev: 56_437, ac: 59_900 });
  assert.deepEqual([r.cv, r.sv, round(r.cpi, 2), round(r.spi, 2)], [-3463, 3337, 0.94, 1.06]);
  assert.equal(scheduleWord(r), 'ahead of schedule');
  // The workbook rounds CPI to 0.94 first and gets ETC 99,854 and EAC 159,754. Unrounded, the same formula gives 159,522.
  assert.equal(Math.round((150_300 - 56_437) / round(r.cpi, 2)), 99_854);
  assert.equal(Math.round(r.eac), 159_522);
});

test('results that can’t be worked out are blank and explained', () => {
  const start = { bac: 1000, pv: 0, ev: 0, ac: 0 };
  const r = measure(start);
  assert.deepEqual([r.cpi, r.spi, r.eac, r.etc, r.vac, r.forecasts.both], [null, null, null, null, null, null]);
  assert.match(missing(start).join(' '), /No actual cost.*Nothing was planned/);
  const spent = { bac: 1000, pv: 100, ev: 0, ac: 50 };
  assert.equal(measure(spent).cpi, 0);
  assert.equal(measure(spent).eac, null);
  assert.match(missing(spent)[0], /no work is earned/);
  assert.deepEqual(missing({ pv: 1, ev: 1, ac: 1 }), []);
});

test('a finished project ends at what it cost', () => {
  const r = measure({ bac: 700, pv: 700, ev: 700, ac: 811.1 });
  for (const eac of Object.values(r.forecasts)) near(eac, 811.1, 'EAC');
  near(r.etc, 0, 'ETC');
  assert.equal(r.spi, 1);
});

test('only approved changes move the budget, from the day they were approved', () => {
  const changes = [
    { status: 'Approved', closed: '2026-03-31', cost: 1000.1 }, { status: 'Approved', closed: '2026-04-01', cost: -200.2 },
    { status: 'Pending', closed: '', cost: 5000 }, { status: 'Rejected', closed: '2026-01-01', cost: 7000 },
  ];
  assert.deepEqual(['2026-03-30', '2026-03-31', '2026-04-01'].map((d) => budgetAt(10_000, changes, d)), [10_000, 11_000.1, 10_799.9]);
});

test('the latest period is the last one with measured work', () => {
  const periods = [{ date: '2026-01-31', pv: 10, ev: 9, ac: 8 }, { date: '2026-02-28', pv: 20, ev: null, ac: null }];
  const tracked = track(100, [], periods);
  assert.equal(latest(tracked).date, '2026-01-31');
  assert.equal(tracked[1].results, undefined);
  assert.equal(latest(track(100, [], periods.slice(1))), null);
});

test('150 random projects agree with a separate calculation in Python', () => {
  const cases = JSON.parse(readFileSync(new URL('./reference/reference.json', import.meta.url)));
  let compared = 0;
  for (const { project, expected } of cases) {
    track(project.budget, project.changes, project.periods).forEach((p, i) => {
      const { plan, both, bac, ...rest } = expected.periods[i];
      near(p.bac, bac, 'BAC');
      near(p.results.forecasts.plan, plan, 'EAC at the planned rate');
      near(p.results.forecasts.both, both, 'EAC with CPI × SPI');
      for (const [key, value] of Object.entries(rest)) near(p.results[key], value, key);
      compared += 1;
    });
  }
  assert.ok(compared > 500, String(compared));
});
