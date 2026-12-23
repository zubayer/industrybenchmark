import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { MAX_EXACT, bestArrangement, distanceMatrix, pairTravel, score, swapSearch, swapped, trySwaps } from '../js/flow.js';

const line = (...xs) => distanceMatrix(xs.map((x) => ({ x, y: 0 })));
const reference = JSON.parse(readFileSync(new URL('reference/reference.json', import.meta.url)))
  .map((c) => ({ ...c, distances: distanceMatrix(c.spots.map(([x, y]) => ({ x, y }))) }));

test('worked example: 220 as it stands, 190 after swapping A and B, 270 after swapping B and C', () => {
  const flows = [[0, 10, 5], [0, 0, 2], [0, 0, 0]];
  const distances = line(0, 10, 20);
  assert.equal(score(flows, distances), 220);
  assert.deepEqual(trySwaps(flows, distances), [{ a: 0, b: 1, score: 190 }, { a: 0, b: 2, score: 220 }, { a: 1, b: 2, score: 270 }]);
  const found = swapSearch(flows, distances);
  assert.deepEqual(found.steps, [{ a: 0, b: 1, before: 220, after: 190, order: [1, 0, 2] }]);
  assert.equal(bestArrangement(flows, distances).score, 190);
});

test('distances: rectilinear and straight line', () => {
  const spots = [{ x: 0, y: 0 }, { x: 3, y: 4 }, { x: -3, y: 4 }];
  assert.deepEqual(distanceMatrix(spots), [[0, 7, 7], [7, 0, 6], [7, 6, 0]]);
  assert.deepEqual(distanceMatrix(spots, 'straight'), [[0, 5, 5], [5, 0, 6], [5, 6, 0]]);
});

test('trips both ways count, and the pairs add up to the score', () => {
  const flows = [[0, 3, 0], [4, 0, 1], [2, 0, 0]];
  const distances = line(0, 10, 25);
  const pairs = pairTravel(flows, distances);
  assert.deepEqual(pairs.map((p) => [p.trips, p.distance, p.travel]), [[7, 10, 70], [2, 25, 50], [1, 15, 15]]);
  assert.equal(score(flows, distances), 135);
});

// Andrew Kusiak, University of Iowa, lecture 12 "Facility layout", pairwise exchange example:
// https://user.engineering.uiowa.edu/~ie166/Private/Lecture/Ch12.pdf
test('published swap search: 510, then 410, then 370, with the cost change of every swap', () => {
  const flows = [[0, 50, 20, 100], [0, 0, 30, 10], [0, 0, 0, 70], [0, 0, 0, 0]];
  const distances = line(0, 1, 2, 3);
  const start = [0, 3, 1, 2]; // sites A to D hold departments 1, 3, 4, 2
  const changes = (order) => trySwaps(flows, distances, order).map((t) => t.score - score(flows, distances, order));
  const found = swapSearch(flows, distances, start);
  assert.equal(found.start, 510);
  assert.deepEqual(found.steps.map((s) => [s.a + 1, s.b + 1, s.after]), [[1, 2, 410], [1, 3, 370]]);
  assert.deepEqual(changes(start), [-100, -50, -80, -60, 90, -100]);
  assert.deepEqual(changes(found.steps[0].order), [100, -40, 10, 30, 100, 100]);
  // The slide prints 40 for the fifth figure. By hand: 100×1 + 10×2 + 70×3 + 50×1 + 20×2 + 30×1 = 450, and 450 − 370 = 80.
  assert.deepEqual(changes(found.order), [80, 40, 90, 90, 80, 60]);
});

// Nugent, Vollmann and Ruml's 12-department problem "nug12" on a 4 by 3 grid, best score 578, from QAPLIB.
// Trips: https://netlib.org/toms-2014-06-10/754  Best arrangement: https://coral.ise.lehigh.edu/data-sets/qaplib/qaplib-problem-instances-and-solutions
test('published best layout: nug12 scores 578, and swapping alone stops above it', () => {
  const flows = [
    [0, 5, 2, 4, 1, 0, 0, 6, 2, 1, 1, 1], [5, 0, 3, 0, 2, 2, 2, 0, 4, 5, 0, 0], [2, 3, 0, 0, 0, 0, 0, 5, 5, 2, 2, 2],
    [4, 0, 0, 0, 5, 2, 2, 10, 0, 0, 5, 5], [1, 2, 0, 5, 0, 10, 0, 0, 0, 5, 1, 1], [0, 2, 0, 2, 10, 0, 5, 1, 1, 5, 4, 0],
    [0, 2, 0, 2, 0, 5, 0, 10, 5, 2, 3, 3], [6, 0, 5, 10, 0, 1, 10, 0, 0, 0, 5, 0], [2, 4, 5, 0, 0, 1, 5, 0, 0, 0, 10, 10],
    [1, 5, 2, 0, 5, 5, 2, 0, 0, 0, 5, 0], [1, 0, 2, 5, 1, 4, 3, 5, 10, 5, 0, 2], [1, 0, 2, 5, 1, 0, 3, 0, 10, 0, 2, 0],
  ];
  const distances = distanceMatrix(Array.from({ length: 12 }, (_, i) => ({ x: i % 4, y: Math.floor(i / 4) })));
  const departmentAt = [12, 7, 9, 3, 4, 8, 11, 1, 5, 6, 10, 2]; // as published: the department on each grid point
  const order = departmentAt.map((_, i) => departmentAt.indexOf(i + 1));
  assert.equal(score(flows, distances, order), 578);
  assert.equal(swapSearch(flows, distances, order).steps.length, 0);
  assert.equal(swapSearch(flows, distances).end, 630);
  assert.equal(bestArrangement(flows, distances), null); // too many arrangements to check here
});

test('600 random layouts: every score and swap matches the separate Python version', () => {
  for (const c of reference) {
    const found = swapSearch(c.flows, c.distances);
    assert.equal(found.start, c.start);
    assert.equal(found.end, c.end);
    assert.deepEqual(found.steps.map((s) => [s.a, s.b, s.after]), c.steps);
  }
});

test('the best arrangement matches scoring every one of them in Python', () => {
  const small = reference.filter((c) => c.flows.length <= MAX_EXACT);
  assert.equal(small.length, 500);
  for (const c of small) {
    const best = bestArrangement(c.flows, c.distances);
    assert.equal(best.score, c.best);
    assert.equal(score(c.flows, c.distances, best.order), c.best);
    assert.deepEqual([...best.order].sort(), c.flows.map((_, i) => i));
  }
});

test('how often swapping reaches the best layout, as the README reports it', () => {
  const reached = {};
  for (const c of reference) reached[c.flows.length] = (reached[c.flows.length] ?? 0) + (c.end === c.best);
  assert.deepEqual(reached, { 4: 100, 5: 49, 6: 46, 7: 21, 8: 18, 9: 5 });
  const missed = reference.filter((c) => c.end > c.best).map((c) => c.end / c.best - 1);
  assert.equal((missed.reduce((a, b) => a + b, 0) / missed.length).toFixed(3), '0.064');
  assert.equal(Math.max(...missed).toFixed(3), '0.585');
});

test('swapping never makes the score worse, with straight lines and decimals too', () => {
  for (const c of reference) {
    const distances = distanceMatrix(c.spots.map(([x, y]) => ({ x: x / 7, y: y / 3 })), 'straight');
    const flows = c.flows.map((row) => row.map((f) => f / 10));
    const { start, end, steps, order } = swapSearch(flows, distances);
    let before = start;
    let now = flows.map((_, i) => i);
    for (const s of steps) {
      assert.ok(s.after < s.before && s.before === before);
      now = swapped(now, s.a, s.b);
      assert.deepEqual(now, s.order);
      before = s.after;
    }
    assert.equal(end, before);
    assert.deepEqual(now, order);
    assert.ok(trySwaps(flows, distances, order).every((t) => t.score >= end * (1 - 1e-9)));
  }
});

test('nothing to improve: no trips, one department, or everything on one point', () => {
  assert.deepEqual(swapSearch([[0, 0], [0, 0]], line(0, 5)).steps, []);
  assert.deepEqual(swapSearch([[0]], line(0)), { start: 0, end: 0, steps: [], order: [0] });
  assert.deepEqual(swapSearch([[0, 3], [1, 0]], line(2, 2)).steps, []);
  assert.equal(bestArrangement([[0, 0], [0, 0]], line(0, 5)).score, 0);
});
