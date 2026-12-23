// Compares the app with figures worked out separately in Python. See reference/make_reference.py.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { metrics, probWaitLessThan } from '../js/queue.js';
import { simulateRuns } from '../js/simulate.js';

const { cases, simulations } = JSON.parse(readFileSync(new URL('./reference/reference.json', import.meta.url), 'utf8'));

test('150 random queues match the separate calculation', () => {
  assert.equal(cases.length, 150);
  for (const { lam, mu, c, t, share, ...expected } of cases) {
    const actual = metrics(lam, mu, c);
    for (const [key, value] of Object.entries(expected)) {
      assert.ok(Math.abs(actual[key] - value) <= 1e-8 * Math.max(1e-6, value), `${key} for λ=${lam} μ=${mu} c=${c}: ${actual[key]} and ${value}`);
    }
    assert.ok(Math.abs(probWaitLessThan(t, lam, mu, c) - share) < 1e-8, `share for λ=${lam} μ=${mu} c=${c} t=${t}`);
  }
});

test('a separate Python simulation of 1,000,000 customers agrees', () => {
  for (const { lam, mu, c, Wq, rho } of simulations) {
    const formula = metrics(lam, mu, c);
    const app = simulateRuns({ lambda: lam, mu, c });
    assert.ok(Math.abs(Wq / formula.Wq - 1) < 0.05, `Python against formula, c=${c}`);
    assert.ok(Math.abs(app.Wq.mean / Wq - 1) < 0.12, `app against Python, c=${c}`);
    assert.ok(Math.abs(rho / formula.rho - 1) < 0.01);
  }
});
