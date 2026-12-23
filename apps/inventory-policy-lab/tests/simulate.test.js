import test from 'node:test';
import assert from 'node:assert/strict';
import { analyseItem } from '../js/inventory.js';
import { buildPolicies, comparePolicies, demandSeries, longRun, runPolicy, simulatedCost } from '../js/simulate.js';

const near = (actual, expected, tolerance = 1e-6) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);
const steady = {
  demand: 20, demandSd: 0, leadTime: 9, leadTimeSd: 0, orderCost: 45, unitCost: 18, holdingRate: 22,
  serviceLevel: 95, workingDays: 365,
};
const typical = { ...steady, demandSd: 6, leadTimeSd: 1.5 };
const policiesFor = (item, reviewDays = 14) =>
  buildPolicies(item, { quantity: Math.round(analyseItem(item).eoq), reviewDays });

test('hand-worked (s, Q) case', () => {
  // Demand 10 a day, lead time 2 days, s = 20, Q = 50, so stock starts at 70.
  // It reaches 20 at the end of day 5, the order lands at the end of day 7 just as stock hits 0,
  // and stock is 50 again. Average over days 1-7 is 70/2 = 35.
  const r = runPolicy({
    policy: { type: 'sQ', reorderPoint: 20, quantity: 50 },
    demands: Array(7).fill(10),
    nextLeadTime: () => 2,
  });
  assert.equal(r.orders, 1);
  assert.equal(r.stockoutDays, 0);
  near(r.averageOnHand, 35);
  assert.deepEqual(r.log.map((d) => Math.round(d.closing)), [60, 50, 40, 30, 20, 10, 50]);
});

test('hand-worked shortage: lost sales, not back-orders', () => {
  // s = 10, Q = 50, lead time 3 days: stock starts at 60, reaches 10 at the end of day 5, is empty
  // from the end of day 6, and the order lands at the end of day 8. Days 7 and 8 lose 20 units.
  const r = runPolicy({
    policy: { type: 'sQ', reorderPoint: 10, quantity: 50 },
    demands: Array(10).fill(10),
    nextLeadTime: () => 3,
  });
  near(r.fillRate, 0.8);
  assert.equal(r.stockoutDays, 2);
  assert.equal(r.cycles, 1);
  assert.equal(r.goodCycles, 0);
  near(r.log[9].closing, 30);
});

test('hand-worked (R, S) case', () => {
  // Review every 5 days, S = 70, demand 10, lead time 2. Orders of 50 on days 6 and 11.
  const r = runPolicy({
    policy: { type: 'RS', reviewDays: 5, level: 70 },
    demands: Array(12).fill(10),
    nextLeadTime: () => 2,
  });
  assert.deepEqual(r.log.filter((d) => d.ordered).map((d) => [d.day, d.ordered]), [[6, 50], [11, 50]]);
  assert.equal(r.fillRate, 1);
});

test('steady demand and formula settings: no stockouts, even when Q is not a multiple of demand', () => {
  const r = comparePolicies(steady, policiesFor(steady), 42);
  for (const key of ['sQ', 'RS']) {
    assert.equal(r[key].fillRate, 1);
    assert.equal(r[key].stockoutDays, 0);
  }
});

test('steady demand: simulated stock and cost match the EOQ formula', () => {
  const formula = analyseItem(steady);
  const policies = buildPolicies(steady, { quantity: formula.eoq, reorder: 180, reviewDays: 14 });
  const r = comparePolicies(steady, policies, 1, 36500).sQ;
  near(r.averageOnHand, formula.eoq / 2, 0.5);
  near(r.cost.total, formula.cost.total, 2);
});

test('works when lead time is longer than the order cycle (several orders on the way)', () => {
  const item = { ...steady, leadTime: 45 }; // about 2 orders in the pipeline
  const r = comparePolicies(item, policiesFor(item), 42);
  assert.equal(r.sQ.fillRate, 1);
  assert.equal(r.RS.fillRate, 1);
});

test('every unit is accounted for, each day and across days', () => {
  for (const r of Object.values(comparePolicies(typical, policiesFor(typical), 42)).slice(0, 2)) {
    r.log.forEach((d, i) => {
      near(d.opening + d.received - d.sold, d.closing, 1e-5);
      near(d.sold + d.lost, d.demand, 1e-9);
      assert.ok(d.closing >= 0);
      if (i) near(d.opening, r.log[i - 1].closing);
    });
  }
});

test('a very low reorder point gives a fill rate below 90%', () => {
  const policies = buildPolicies(typical, { quantity: 407, reorder: 0, reviewDays: 14 });
  assert.ok(comparePolicies(typical, policies, 42).sQ.fillRate < 0.9);
});

test('same seed, same result; both policies face the same demand', () => {
  const run = (seed) => comparePolicies(typical, policiesFor(typical), seed);
  assert.deepEqual(run(42), run(42));
  assert.notEqual(run(42).sQ.averageOnHand, run(43).sQ.averageOnHand);
  assert.equal(run(42).sQ.demand, run(42).RS.demand);
});

test('over 200 years both policies land near the 95% cycle service target, with a higher fill rate', () => {
  const r = longRun(typical, policiesFor(typical), 42);
  for (const key of ['sQ', 'RS']) {
    near(r[key].cycleService, 0.95, 0.02);
    assert.ok(r[key].fillRate > 0.95);
  }
});

test('demand is never negative and cost scales to the working year', () => {
  assert.ok(demandSeries({ demand: 2, demandSd: 5 }, 2000, 3).every((d) => d >= 0));
  const cost = simulatedCost({ orders: 10, days: 365, averageOnHand: 100 }, { ...steady, workingDays: 73 });
  near(cost.ordering, 90); // 10 x 73/365 x $45
  near(cost.holding, 396); // 100 x $18 x 22%
});

test('zero lead time works and bad policies throw', () => {
  const item = { ...steady, leadTime: 0 };
  assert.equal(comparePolicies(item, policiesFor(item), 1).sQ.fillRate, 1);
  const base = { demands: [1], nextLeadTime: () => 1 };
  assert.throws(() => runPolicy({ ...base, policy: { type: 'sQ', reorderPoint: 1, quantity: 0 } }), RangeError);
  assert.throws(() => runPolicy({ ...base, policy: { type: 'RS', reviewDays: 0, level: 5 } }), RangeError);
});
