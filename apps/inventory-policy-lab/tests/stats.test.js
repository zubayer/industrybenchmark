import test from 'node:test';
import assert from 'node:assert/strict';
import { inverseNormal, normalSampler, seededRandom } from '../js/stats.js';

const near = (actual, expected, tolerance) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not within ${tolerance} of ${expected}`);

test('inverse normal matches published z values, including the tails', () => {
  // Reference values: Python 3.13 statistics.NormalDist().inv_cdf
  const reference = [
    [0.5, 0], [0.9, 1.2815515655446008], [0.95, 1.6448536269514715], [0.975, 1.9599639845400536],
    [0.99, 2.3263478740408408], [0.999, 3.0902323061678132], [0.9999, 3.7190164854557084],
    [0.01, -2.3263478740408408],
  ];
  for (const [p, z] of reference) near(inverseNormal(p), z, 1e-8);
});

test('inverse normal rejects 0, 1 and text', () => {
  for (const p of [0, 1, -0.1, 1.2, NaN, 'a']) assert.throws(() => inverseNormal(p), RangeError);
});

test('same seed gives the same numbers, another seed does not', () => {
  const first = (seed) => { const r = seededRandom(seed); return Array.from({ length: 5 }, r); };
  assert.deepEqual(first(42), first(42));
  assert.notDeepEqual(first(42), first(43));
  assert.ok(first(42).every((v) => v >= 0 && v < 1));
});

test('100,000 normal draws have mean 0, standard deviation 1 and normal tails', () => {
  const draw = normalSampler(seededRandom(7));
  const n = 100000;
  let sum = 0, squares = 0, above = 0;
  for (let i = 0; i < n; i++) { const x = draw(); sum += x; squares += x * x; if (x > 1.6448536) above++; }
  near(sum / n, 0, 0.02);
  near(Math.sqrt(squares / n - (sum / n) ** 2), 1, 0.02);
  near(above / n, 0.05, 0.004);
});
