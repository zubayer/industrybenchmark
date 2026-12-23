import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { schedule, validate } from '../js/cpm.js';
import { SAMPLE } from '../js/sample.js';
import { daysFor, shareBy, simulate } from '../js/simulate.js';
import { inverseNormal, normalCdf, probabilityByTarget, sampleDuration, seededRandom } from '../js/stats.js';

const near = (actual, expected, tolerance, label = '') =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label} got ${actual}, expected ${expected}`);

test('normal distribution matches standard table values', () => {
  assert.equal(normalCdf(0), 0.5);
  const table = [[1.96, 0.9750021], [-1, 0.1586553], [1, 0.8413447], [2.33, 0.9900969], [-2.5, 0.0062097], [0.57, 0.7156612]];
  for (const [z, p] of table) near(normalCdf(z), p, 2e-7, `z ${z}`);
  assert.ok(normalCdf(-40) >= 0 && normalCdf(40) <= 1);
});

test('inverse normal undoes the distribution', () => {
  near(inverseNormal(0.975), 1.959964, 5e-6);
  near(inverseNormal(0.8), 0.841621, 5e-6);
  for (const p of [0.001, 0.2, 0.5, 0.9, 0.999]) near(normalCdf(inverseNormal(p)), p, 1e-9);
  assert.throws(() => inverseNormal(1), RangeError);
});

test('chance by a target day', () => {
  assert.deepEqual(probabilityByTarget(20, 4, 20), { z: 0, probability: 0.5 });
  near(probabilityByTarget(20, 4, 22).probability, 0.8413447, 2e-7);
  assert.ok(probabilityByTarget(20, 4, 100).probability > 0.999999);
  assert.deepEqual(probabilityByTarget(20, 0, 20), { z: null, probability: 1 });
  assert.deepEqual(probabilityByTarget(20, 0, 19.9), { z: null, probability: 0 });
});

test('random durations have the PERT mean and variance, and stay in range', () => {
  for (const [a, m, b] of [[2, 4, 12], [1, 1, 5], [3, 9, 9], [5, 6, 7]]) {
    const random = seededRandom(1);
    const draws = Array.from({ length: 60_000 }, () => sampleDuration(a, m, b, random));
    const mean = draws.reduce((s, x) => s + x, 0) / draws.length;
    const spread = draws.reduce((s, x) => s + (x - mean) ** 2, 0) / draws.length;
    const te = (a + 4 * m + b) / 6;
    near(mean, te, 0.02 * (b - a), `mean of ${a},${m},${b}`);
    near(spread, ((b - a) / 6) ** 2, 0.04 * spread, `variance of ${a},${m},${b}`);
    assert.ok(draws.every((x) => x >= a && x <= b));
  }
  assert.equal(sampleDuration(4, 4, 4, seededRandom(1)), 4);
});

test('simulation agrees with a separate Python simulation of the sample', () => {
  const { sampleMonteCarlo: python } = JSON.parse(readFileSync(new URL('./reference/reference.json', import.meta.url), 'utf8'));
  const result = simulate(validate(SAMPLE).activities, 50_000);
  near(shareBy(result, python.target), python.share, 0.01, 'share by target');
  near(result.mean, python.mean, 0.05, 'mean');
});

test('simulation: same seed, same answer; one chain matches the formula; fixed durations never vary', () => {
  const { activities } = validate(SAMPLE);
  assert.deepEqual(simulate(activities, 500, 9), simulate(activities, 500, 9));
  assert.notDeepEqual(simulate(activities, 500, 9).mean, simulate(activities, 500, 10).mean);

  const chain = Array.from({ length: 12 }, (_, i) => ({ id: `N${i}`, a: 2, m: 5, b: 8, predecessors: i ? [`N${i - 1}`] : [] }));
  const plan = schedule(chain);
  const run = simulate(chain);
  near(run.mean, plan.duration, 0.15, 'chain mean');
  near(shareBy(run, 63), probabilityByTarget(plan.duration, plan.pathVariance, 63).probability, 0.03, 'chain chance');
  assert.ok([...run.criticalShare.values()].every((share) => share === 1));

  const fixed = simulate([{ id: 'A', a: 3, m: 3, b: 3, predecessors: [] }], 100);
  assert.equal(shareBy(fixed, 3), 1);
  assert.equal(shareBy(fixed, 2.9), 0);
  assert.equal(daysFor(fixed, 0.9), 3);
});

test('days needed for a chance, and the chance by that day, agree', () => {
  const result = simulate(validate(SAMPLE).activities);
  for (const share of [0.5, 0.8, 0.9, 0.95]) near(shareBy(result, daysFor(result, share)), share, 0.001);
});
