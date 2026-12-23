import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { exampleWork } from '../js/sample.js';
import { CRITERIA, defectPercent, evenDefectCost, floorCheck, landedCosts, missing, rank, removalCheck, sumOf, unitsLookMixed, weightRange, winners } from '../js/score.js';

const near = (a, b, within = 1e-9) => assert.ok(Math.abs(a - b) <= within * Math.max(1, Math.abs(b)), `${a} is not ${b}`);
const supplier = (name, fields) => ({ name, otd: 90, defects: 1, unit: 'percent', price: 10, freight: 0, other: null, lead: 10, included: true, notes: '', ...fields });
const only = (criterion) => Object.fromEntries(CRITERIA.map((c) => [c, c === criterion ? 100 : 0]));
const scores = (ranked) => Object.fromEntries(ranked.map((r) => [r.supplier.name, Number(r.total.toFixed(1))]));

test('the worked example of the spec: S2 96.7, S1 76.8, S3 66.4', () => {
  const { ranked, out } = rank(exampleWork().suppliers, exampleWork());
  assert.deepEqual(ranked.map((r) => [r.supplier.name, r.rank, r.total.toFixed(1)]), [['Supplier S2', 1, '96.7'], ['Supplier S1', 2, '76.8'], ['Supplier S3', 3, '66.4']]);
  assert.deepEqual(out.map((s) => s.name), ['Supplier S4']);
  // Each part of S1 by hand: 40 × 95/98, 40 × 0.5/1, 20 × 9/10
  const { points } = ranked[1];
  near(points.delivery, 38.775510204); near(points.quality, 20); near(points.price, 18); assert.equal(points.lead, 0);
});

test('landed cost of the example, by hand: the cheapest unit price is not the lowest total', () => {
  const { list } = landedCosts(exampleWork().suppliers, exampleWork());
  assert.deepEqual(list.map((r) => [r.supplier.name, Number(r.total.toFixed(6)), Number(r.more.toFixed(6)), r.bad]), [['Supplier S1', 10400, 0, 10], ['Supplier S2', 10700, 300, 5], ['Supplier S3', 11400, 1000, 20]]);
  const [s1, s2] = exampleWork().suppliers;
  near(evenDefectCost(s2, s1), 80);
  near(landedCosts([s1, s2], { quantity: 1000, defectCost: 80 }).list[1].more, 0);
  assert.equal(evenDefectCost(s1, { ...s1, price: 12 }), null); // the same defect rate
  assert.equal(evenDefectCost(s1, { ...s1, price: 12, defects: 2 }), null); // better on both
});

test('published price scores: the four examples in the UK government guide', () => {
  const check = (prices, expected) => {
    const { ranked } = rank(prices.map((price, i) => supplier('ABC'[i], { price })), { weights: only('price'), floor: 0.1 });
    prices.forEach((_, i) => near(ranked.find((r) => r.supplier.name === 'ABC'[i]).ratios.price, expected[i], 0.005));
  };
  check([15000, 10000, 30000], [0.667, 1, 0.333]);
  check([76000, 75000, 100000], [0.987, 1, 0.75]);
  check([500, 600, 350], [0.7, 0.58, 1]);
  check([120, 100, 90], [0.75, 0.9, 1]);
});

test('published rank reversal: a fourth bidder swaps the first two, whose bids did not change', () => {
  // Price has 60 points. The other 40 are marks out of 40, put here as delivery. Bidder X has full marks and a price that earns nothing,
  // so that marks are compared with 40 as in the article.
  const settings = { weights: { delivery: 40, quality: 0, price: 60, lead: 0 }, floor: 0.1 };
  const bid = (name, price, marks) => supplier(name, { price, otd: (marks / 40) * 100 });
  const three = [bid('A', 400, 38), bid('B', 350, 32), bid('C', 300, 20), bid('X', 1e12, 40)];
  const four = [...three, bid('D', 250, 15)];
  const [before, after] = [three, four].map((list) => scores(rank(list, settings).ranked));
  assert.deepEqual([before.A, before.B, before.C], [83, 83.4, 80]);
  assert.deepEqual([after.A, after.B, after.C, after.D], [75.5, 74.9, 70, 75]);
  assert.deepEqual(winners(rank(four, settings).ranked), ['A']);
  assert.equal(removalCheck(four, settings).find((r) => r.without === 'D').order[0], 'B');
  // The same without the stand-in: the marks are then compared with the best of them, and the first two still swap.
  assert.deepEqual([three, four].map((list) => winners(rank(list.filter((s) => s.name !== 'X'), settings).ranked)[0]), ['B', 'A']);
});

test('published landed cost: 100 units at $10 come to $1,401, or $1,529.10 with a tax that is not refunded', () => {
  const cost = (other) => landedCosts([supplier('P', { price: 10, freight: 2, other: other / 100, defects: 0 })], { quantity: 100, defectCost: 0 }).list[0];
  near(cost(20 + 61 + 40 + 80).total, 1401);
  near(cost(20 + 61 + 40 + 80 + 128.1).total, 1529.1);
  near(cost(20 + 61 + 40 + 80 + 128.1).unit, 15.291);
});

test('200 random comparisons agree with the separate Python version', () => {
  const cases = JSON.parse(readFileSync(new URL('./reference/reference.json', import.meta.url)));
  assert.equal(cases.length, 200);
  let changed = 0;
  for (const c of cases) {
    const { ranked } = rank(c.work.suppliers, c.work);
    assert.deepEqual(ranked.map((r) => [r.supplier.name, r.rank]), c.ranking.map(([name, , place]) => [name, place]));
    ranked.forEach((r, i) => near(r.total, c.ranking[i][1]));
    assert.deepEqual(removalCheck(c.work.suppliers, c.work).map((r) => r.without).sort(), c.removed);
    const { list } = landedCosts(c.work.suppliers, c.work);
    assert.deepEqual(list.map((r) => r.supplier.name), c.costs.map(([name]) => name));
    list.forEach((r, i) => near(r.total, c.costs[i][1]));
    for (const run of floorCheck(c.work.suppliers, c.work)) for (const [floor, first] of Object.entries(c.first)) if (Number(floor) >= run.from && Number(floor) <= run.to) assert.deepEqual(run.first, first);
    changed += c.removed.length;
  }
  assert.ok(changed > 20, 'the random comparisons must include changed orders');
});

test('no defects: the floor stands in, never a division by zero, and it can decide the ranking', () => {
  const work = exampleWork();
  work.suppliers[3].included = true;
  const at = (floor) => winners(rank(work.suppliers, { ...work, floor }).ranked)[0];
  assert.deepEqual([at(0.1), at(0.2), at(0.5), at(1)], ['Supplier S4', 'Supplier S4', 'Supplier S2', 'Supplier S1']);
  assert.deepEqual(floorCheck(work.suppliers, work), [{ from: 0.001, to: 0.2, first: ['Supplier S4'] }, { from: 0.5, to: 0.5, first: ['Supplier S2'] }, { from: 1, to: 1, first: ['Supplier S1'] }]);
  assert.deepEqual(winners(rank(work.suppliers, { ...work, quality: 'good' }).ranked), ['Supplier S2']);
  // Everyone at zero is a tie, not a missing number.
  const same = rank([supplier('a', { defects: 0 }), supplier('b', { defects: 0 })], { weights: only('quality'), floor: 0.1 }).ranked;
  assert.deepEqual(same.map((r) => [r.total, r.rank]), [[100, 1], [100, 1]]);
});

test('quality: half the defects is twice the points, and a rate at or below the floor counts as the floor', () => {
  const list = [supplier('a', { defects: 0.5 }), supplier('b', { defects: 1 }), supplier('c', { defects: 500, unit: 'ppm' })];
  assert.deepEqual(scores(rank(list, { weights: only('quality'), floor: 0.5 }).ranked), { a: 100, b: 50, c: 100 });
  assert.deepEqual(scores(rank(list, { weights: only('quality'), floor: 0.05 }).ranked), { a: 10, b: 5, c: 100 });
});

test('percent and parts per million are the same rate, 10,000 apart', () => {
  assert.equal(defectPercent({ defects: 5000, unit: 'ppm' }), 0.5);
  assert.equal(defectPercent({ defects: 0.5, unit: 'percent' }), 0.5);
  assert.equal(defectPercent({ defects: null, unit: 'ppm' }), null);
  assert.equal(defectPercent({ defects: 0, unit: 'ppm' }), 0);
  const mixed = unitsLookMixed([supplier('a', { defects: 5000, unit: 'ppm' }), supplier('b', { defects: 0.4, unit: 'ppm' }), supplier('z', { defects: 0 })]);
  assert.deepEqual(mixed.map((s) => s.name), ['b', 'a']);
  assert.equal(unitsLookMixed([supplier('a', { defects: 0.01 }), supplier('b', { defects: 9 })]), null);
});

test('what is missing: a supplier without it is not ranked and sets no best, unless the weight is 0', () => {
  const list = [supplier('a', {}), supplier('b', { lead: null, otd: 100, price: 5 }), supplier('c', { otd: null, defects: null })];
  const weights = { delivery: 25, quality: 25, price: 25, lead: 25 };
  assert.deepEqual(missing(list[2], weights), ['delivery', 'quality']);
  const { ranked, unranked } = rank(list, { weights, floor: 0.1 });
  assert.deepEqual(scores(ranked), { a: 100 });
  assert.deepEqual(unranked.map((u) => [u.supplier.name, u.missing]), [['b', ['lead']], ['c', ['delivery', 'quality']]]);
  assert.deepEqual(scores(rank(list, { weights: only('price'), floor: 0.1 }).ranked), { b: 100, a: 50, c: 50 });
  assert.deepEqual(landedCosts(list, { quantity: 1, defectCost: 0 }).unknown.map((s) => s.name), ['c']);
});

test('nobody on time gives 0 points, and no supplier or one supplier gives no error', () => {
  assert.deepEqual(scores(rank([supplier('a', { otd: 0 }), supplier('b', { otd: 0 })], { weights: only('delivery'), floor: 0.1 }).ranked), { a: 0, b: 0 });
  const settings = { weights: only('quality'), floor: 0.1 };
  assert.deepEqual(rank([], settings), { ranked: [], unranked: [], out: [] });
  assert.deepEqual(landedCosts([], { quantity: 1, defectCost: 1 }), { list: [], unknown: [] });
  assert.deepEqual(removalCheck([supplier('a', {})], settings), []);
  assert.equal(weightRange([supplier('a', {})], settings, 'price'), null);
  assert.deepEqual(rank([supplier('a', { defects: 100 }), supplier('b', { defects: 100 })], { ...settings, quality: 'good' }).ranked.map((r) => r.total), [0, 0]);
});

test('equal scores share a place, and the next place is skipped', () => {
  const { ranked } = rank([supplier('b', {}), supplier('a', {}), supplier('c', { price: 20 })], { weights: only('price'), floor: 0.1 });
  assert.deepEqual(ranked.map((r) => [r.supplier.name, r.rank]), [['a', 1], ['b', 1], ['c', 3]]);
});

/** Moves one weight and spreads the rest in proportion. */
const move = (weights, c, w) => { const rest = 100 - weights[c]; return Object.fromEntries(CRITERIA.map((k) => [k, k === c ? w : (weights[k] / rest) * (100 - w)])); };

test('weight ranges: first place holds just inside each limit and is lost just outside', () => {
  const cases = JSON.parse(readFileSync(new URL('./reference/reference.json', import.meta.url))).map((c) => c.work);
  let limits = 0;
  for (const work of [exampleWork(), ...cases]) {
    const first = winners(rank(work.suppliers, work).ranked);
    for (const c of CRITERIA) {
      const range = weightRange(work.suppliers, work, c);
      if (!range) continue;
      const at = (w) => winners(rank(work.suppliers, { ...work, weights: move(work.weights, c, w) }).ranked);
      assert.ok(range.from <= work.weights[c] && work.weights[c] <= range.to);
      for (const [limit, out, name] of [[range.from, -1e-4, range.below], [range.to, 1e-4, range.above]]) {
        if (limit - out > 0 && limit - out < 100) assert.deepEqual(at(limit - out), first);
        if (!name) { assert.ok(limit === 0 || limit === 100); continue; }
        if (limit + out > 0 && limit + out < 100) { limits += 1; assert.ok(at(limit + out).includes(name), `${name} should lead at ${limit + out}`); }
      }
    }
  }
  assert.ok(limits > 50);
  // By hand: delivery takes over for S3 where w + (1 − w) × rest is equal for both.
  const { to, above } = weightRange(exampleWork().suppliers, exampleWork(), 'delivery');
  assert.equal(above, 'Supplier S3');
  near(to, 87.289359653, 1e-6);
});

test('weight ranges: none when all the weight is on one point, when a lead time is missing, or when first place is shared', () => {
  const list = [supplier('a', { price: 9 }), supplier('b', { lead: null })];
  const settings = { weights: only('price'), floor: 0.1 };
  assert.equal(weightRange(list, settings, 'price'), null);
  assert.equal(weightRange(list, settings, 'lead'), null);
  assert.ok(weightRange(list, settings, 'delivery'));
  assert.equal(weightRange([supplier('a', {}), supplier('b', {})], settings, 'delivery'), null);
});

test('weights: decimals add up without a rounding error', () => {
  assert.equal(sumOf({ delivery: 33.3, quality: 33.3, price: 33.4, lead: 0 }), 100);
  assert.notEqual(0.1 + 64.1 + 35.8, 100);
  assert.equal(sumOf({ delivery: 0.1, quality: 64.1, price: 35.8, lead: 0 }), 100);
});
