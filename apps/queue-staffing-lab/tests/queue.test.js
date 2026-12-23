import assert from 'node:assert/strict';
import { test } from 'node:test';
import { erlangC, isStable, metrics, probWaitLessThan, smallestStable, utilization } from '../js/queue.js';

const near = (actual, expected, tolerance = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);

test('one server, 4 arrivals and 5 services an hour', () => {
  // With one server the chance of waiting is ρ, so Wq = 0.8 / (5 − 4) = 0.8 h and Lq = 4 × 0.8.
  const m = metrics(4, 5, 1);
  near(m.rho, 0.8);
  near(m.pWait, 0.8);
  near(m.Lq, 3.2);
  near(m.Wq, 0.8);
  near(m.W, 1);
  near(m.L, 4);
});

test('two servers, 6 arrivals and 4 services an hour', () => {
  // By hand: load a = 6 / 4 = 1.5, ρ = 0.75.
  // 1 / P0 = 1 + 1.5 + (1.5² / 2) / (1 − 0.75) = 7, so P(wait) = 4.5 / 7 = 9/14.
  // Wq = (9/14) / (8 − 6) = 9/28 h.
  const m = metrics(6, 4, 2);
  near(m.pWait, 9 / 14);
  near(m.Wq, 9 / 28);
  near(m.Lq, 27 / 14);
  near(m.L, 27 / 14 + 1.5);
});

test('County Hospital emergency room (Hillier and Lieberman, chapter 17), 1 and 2 doctors', () => {
  const one = metrics(2, 3, 1);
  near(one.Lq, 4 / 3);
  near(one.L, 2);
  near(one.Wq, 2 / 3);
  near(one.W, 1);
  near(one.pWait, 0.667, 5e-4);
  const two = metrics(2, 3, 2);
  near(two.Lq, 1 / 12);
  near(two.L, 3 / 4);
  near(two.W, 3 / 8);
  near(two.pWait, 0.167, 5e-4);
});

test('published call center example: 200 calls an hour, 3 minutes each, answered within 20 seconds', () => {
  // Call Centre Helper, "Erlang C Formula: Made Simple With an Easy Worked Example".
  const within = 20 / 3600;
  const published = [[11, 0.6821, 39.0], [12, 0.4494, 64.0], [13, 0.2853, 79.6], [14, 0.1741, 88.8]];
  for (const [agents, pWait, share] of published) {
    near(erlangC(200, 20, agents), pWait, 6e-5);
    near(100 * probWaitLessThan(within, 200, 20, agents), share, 0.06);
  }
  near(metrics(200, 20, 14).Wq * 3600, 7.8, 0.05);
  near(utilization(200, 20, 14), 0.714, 5e-4);
});

test('100% busy or more has no steady state', () => {
  for (const [lambda, mu, c] of [[10, 5, 2], [11, 5, 2], [0.3, 0.1, 3]]) {
    assert.equal(isStable(lambda, mu, c), false);
    assert.equal(metrics(lambda, mu, c).stable, false);
    assert.equal(erlangC(lambda, mu, c), 1);
    assert.equal(probWaitLessThan(1, lambda, mu, c), 0);
  }
});

test('fewest servers that keep up', () => {
  assert.equal(smallestStable(4, 5), 1);
  assert.equal(smallestStable(5, 5), 2); // exactly 100% with one
  assert.equal(smallestStable(45, 15), 4);
  assert.equal(smallestStable(0.3, 0.1), 4); // 0.3 / 0.1 is 2.9999999999999996 in floating point
  assert.equal(smallestStable(0.001, 10), 1);
});

test('rates that are not numbers above 0 are refused', () => {
  for (const [lambda, mu] of [[NaN, 5], [5, 0], [0, 5], [-1, 5], [Infinity, 5]]) assert.throws(() => smallestStable(lambda, mu), RangeError);
});

test('large and very quiet queues stay finite', () => {
  for (const [lambda, mu, c] of [[199.99, 1, 200], [1e6, 5025, 200], [1e-6, 1e6, 200], [1e-6, 1e6, 1]]) {
    const m = metrics(lambda, mu, c);
    assert.ok(m.stable);
    for (const value of Object.values(m)) assert.ok(value === true || (Number.isFinite(value) && value >= 0));
  }
});

test('waiting time distribution behaves', () => {
  near(probWaitLessThan(0, 6, 4, 2), 1 - 9 / 14); // served at once
  near(probWaitLessThan(100, 6, 4, 2), 1);
  assert.ok(probWaitLessThan(0.2, 6, 4, 2) > probWaitLessThan(0.1, 6, 4, 2));
});
