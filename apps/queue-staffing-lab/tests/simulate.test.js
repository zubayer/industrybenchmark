import assert from 'node:assert/strict';
import { test } from 'node:test';
import { metrics, probWaitLessThan } from '../js/queue.js';
import { exponential, mulberry32 } from '../js/rng.js';
import { WARMUP, simulate, simulateRuns, warmupFor, warmupIsEnough } from '../js/simulate.js';

const off = (actual, expected) => Math.abs(actual / expected - 1);

test('random numbers repeat for a seed, stay in range and have the right average', () => {
  const [a, b, other] = [mulberry32(5), mulberry32(5), mulberry32(6)];
  const first = Array.from({ length: 5 }, a);
  assert.deepEqual(first, Array.from({ length: 5 }, b));
  assert.notDeepEqual(first, Array.from({ length: 5 }, other));
  const random = mulberry32(1);
  let sum = 0;
  for (let i = 0; i < 200_000; i++) {
    const value = exponential(random, 4);
    assert.ok(value >= 0 && Number.isFinite(value));
    sum += value;
  }
  assert.ok(off(sum / 200_000, 1 / 4) < 0.01);
});

test('the same seed repeats exactly and another seed does not', () => {
  const queue = { lambda: 6, mu: 4, c: 2, within: 0.1 };
  assert.deepEqual(simulate({ ...queue, random: 3 }), simulate({ ...queue, random: 3 }));
  assert.notDeepEqual(simulate({ ...queue, random: 3 }), simulate({ ...queue, random: 4 }));
  assert.deepEqual(simulateRuns({ ...queue, seed: 3 }), simulateRuns({ ...queue, seed: 3 }));
});

test('one long run: within 10% of the formula at 50,000 customers', () => {
  const run = simulate({ lambda: 6, mu: 4, c: 2, customers: 50_000 });
  const formula = metrics(6, 4, 2);
  assert.ok(off(run.Wq, formula.Wq) < 0.1, `off by ${off(run.Wq, formula.Wq)}`);
  assert.ok(off(run.rho, formula.rho) < 0.02);
});

test('a run worked by hand', () => {
  // Uniform draws picked so that -ln(1 − u) gives round numbers. λ = μ = 1, one server.
  // Gaps 1, 1, 1 and services 2, 2, 1: arrivals at 1, 2, 3; service starts at 1, 3, 5.
  const draws = [1, 2, 1, 2, 1, 1].map((x) => 1 - Math.exp(-x));
  const run = simulate({ lambda: 1, mu: 1, c: 1, within: 1.5, customers: 3, warmup: 0, random: () => draws.shift() });
  assert.ok(Math.abs(run.Wq - (0 + 1 + 2) / 3) < 1e-12);
  assert.equal(run.share, 2 / 3);
  assert.equal(run.pWait, 2 / 3);
  assert.ok(Math.abs(run.rho - 1) < 1e-12);
});

test('several servers share one line', () => {
  // Gaps 1, 1, 1, 1 and services 10, 1, 1, 1 with two servers: only the first server is held up.
  const draws = [1, 10, 1, 1, 1, 1, 1, 1].map((x) => 1 - Math.exp(-x));
  const run = simulate({ lambda: 1, mu: 1, c: 2, customers: 4, warmup: 0, random: () => draws.shift() });
  assert.ok(run.Wq < 1e-9);
});

test('the stated 95% range holds the formula about 95% of the time', () => {
  const [lambda, mu, c, within] = [60, 10, 7, 2 / 60];
  const formula = metrics(lambda, mu, c);
  const share = probWaitLessThan(within, lambda, mu, c);
  const hits = { Wq: 0, rho: 0, share: 0, pWait: 0 };
  const tries = 200;
  let sum = 0;
  for (let seed = 1; seed <= tries; seed++) {
    const result = simulateRuns({ lambda, mu, c, within, seed, customers: 2000 });
    sum += result.Wq.mean;
    for (const [key, truth] of [['Wq', formula.Wq], ['rho', formula.rho], ['share', share], ['pWait', formula.pWait]]) {
      if (result[key].low <= truth && truth <= result[key].high) hits[key]++;
    }
  }
  for (const [key, count] of Object.entries(hits)) assert.ok(count >= 0.89 * tries, `${key}: ${count} of ${tries}`);
  assert.ok(off(sum / tries, formula.Wq) < 0.02, 'no bias');
});

test('busy queues get a longer warm-up', () => {
  assert.equal(warmupFor(6, 4, 2), WARMUP);
  assert.ok(warmupFor(95, 100, 1) > 5 * WARMUP);
  assert.equal(warmupIsEnough(98, 100, 1), true);
  assert.equal(warmupIsEnough(99.9, 100, 1), false);
});
