import test from 'node:test';
import assert from 'node:assert/strict';
import {
  FIELDS, analyseItem, annualCost, checkField, checkFields, costCurve, demandSdOver, eoq,
  orderUpTo, reorderPoint, serviceLevelTable,
} from '../js/inventory.js';

const near = (actual, expected, tolerance = 1e-6) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);
const item = {
  demand: 20, demandSd: 4, leadTime: 9, leadTimeSd: 0, orderCost: 10, unitCost: 2, holdingRate: 25,
  serviceLevel: 95, workingDays: 50,
};

test('textbook EOQ: D 1,000, S $10, H $0.50 gives 200 units and $100 a year', () => {
  near(eoq(1000, 10, 0.5), 200);
  assert.deepEqual(annualCost(1000, 10, 0.5, 200), { ordering: 50, holding: 50, total: 100 });
});

test('no nearby quantity is cheaper than the EOQ', () => {
  const best = eoq(7300, 45, 3.96);
  const cost = (q) => annualCost(7300, 45, 3.96, q).total;
  for (const factor of [0.5, 0.9, 0.99, 1.01, 1.1, 2]) assert.ok(cost(best * factor) > cost(best));
});

test('textbook safety stock: 20 a day, sd 4, 9 days, 95% gives 19.74 and reorder point 199.74', () => {
  const r = reorderPoint(item);
  near(r.sigma, 12);
  near(r.safetyStock, 19.738243, 1e-5);
  near(r.reorderPoint, 199.738243, 1e-5);
});

test('lead time variation: sqrt(9 x 4^2 + 20^2 x 1.5^2) = sqrt(1044)', () => {
  near(demandSdOver(9, { ...item, leadTimeSd: 1.5 }), Math.sqrt(1044));
});

test('order-up-to level covers review period + lead time', () => {
  const r = orderUpTo(item, 7); // sigma = 4 x sqrt(16) = 16
  near(r.sigma, 16);
  near(r.level, 320 + 1.6448536 * 16, 1e-5);
});

test('safety stock grows with service level, demand variation, lead time and its variation', () => {
  const ss = (change) => reorderPoint({ ...item, ...change }).safetyStock;
  for (const change of [{ serviceLevel: 99 }, { demandSd: 5 }, { leadTime: 12 }, { leadTimeSd: 1 }]) {
    assert.ok(ss(change) > ss({}), JSON.stringify(change));
  }
  near(ss({ serviceLevel: 50 }), 0);
});

test('full item analysis ties together', () => {
  const r = analyseItem(item); // D = 1,000 and H = $0.50, the textbook case
  near(r.eoq, 200);
  near(r.ordersPerYear, 5);
  near(r.cycleDays, 10);
  near(r.cost.total, 100);
  near(r.safetyStockCost, 9.869121, 1e-5);
});

test('service level table has the five levels, rising', () => {
  const rows = serviceLevelTable(item);
  assert.deepEqual(rows.map((r) => r.serviceLevel), [90, 95, 97.5, 99, 99.9]);
  for (let i = 1; i < rows.length; i++) assert.ok(rows[i].safetyStock > rows[i - 1].safetyStock);
  near(rows[1].holdingCost, rows[1].safetyStock * 0.5);
});

test('cost curve is lowest at the EOQ', () => {
  const curve = costCurve(analyseItem(item), item.orderCost);
  const lowest = curve.reduce((a, b) => (b.total < a.total ? b : a));
  near(lowest.ratio, 1, 0.05);
  assert.ok(curve.every((p) => p.total >= 100 - 1e-9));
});

test('impossible values throw instead of returning NaN', () => {
  for (const bad of [0, -1, NaN, Infinity, 'x']) {
    assert.throws(() => eoq(bad, 10, 0.5), RangeError);
    assert.throws(() => eoq(1000, bad, 0.5), RangeError);
    assert.throws(() => eoq(1000, 10, bad), RangeError);
    assert.throws(() => annualCost(1000, 10, 0.5, bad), RangeError);
  }
});

test('typed values get friendly messages', () => {
  assert.match(checkField(FIELDS.demand, '').error, /Enter average daily demand/);
  assert.match(checkField(FIELDS.demand, '-5').error, /more than 0/);
  assert.match(checkField(FIELDS.unitCost, 'abc').error, /must be a number/);
  assert.match(checkField(FIELDS.serviceLevel, '100').error, /99.99 or less/);
  assert.deepEqual(checkField(FIELDS.leadTimeSd, ''), { value: 0 });
  assert.deepEqual(checkField(FIELDS.workingDays, ' '), { value: 365 });
  const { values, errors } = checkFields(FIELDS, { demand: '20', demandSd: 'x' });
  assert.equal(values.demand, 20);
  assert.ok(errors.demandSd && errors.unitCost && !errors.demand);
});
