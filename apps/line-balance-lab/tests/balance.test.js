import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { assignStations, balanceBoth, measure, minimumStations, positionalWeights, taktTime, unitsPerShift } from '../js/balance.js';
import { rowsFromCsv } from '../js/csv.js';
import { validate } from '../js/graph.js';
import { EXAMPLES } from '../js/sample.js';

const near = (actual, expected, tolerance = 1e-9) => assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} is not ${expected}`);
const line = (...list) => list.map(([id, time, before = '']) => ({ id, description: '', time, predecessors: before ? before.split(' ') : [] }));
const ids = (stations) => stations.map((s) => s.tasks.map((t) => t.id).join(' '));

/** Every task placed once, no station over takt, every predecessor in the same station before it or an earlier one. */
function checkPlan(tasks, stations, takt) {
  const seen = new Set();
  for (const s of stations) {
    near(s.time, s.tasks.reduce((total, t) => total + t.time, 0));
    assert.ok(s.time <= takt * (1 + 1e-9));
    near(s.idle, takt - s.time, 1e-8);
    for (const t of s.tasks) {
      assert.ok(!seen.has(t.id));
      assert.ok(t.predecessors.every((p) => seen.has(p)), `${t.id} is placed too early`);
      seen.add(t.id);
    }
  }
  assert.equal(seen.size, tasks.length);
}

const spec = line(['A', 4], ['B', 3, 'A'], ['C', 5, 'A'], ['D', 2, 'B C'], ['E', 6, 'D']);

test('worked example: weights, stations and efficiency', () => {
  assert.equal(taktTime(450 * 60, 2700), 10);
  assert.deepEqual(Object.fromEntries(positionalWeights(spec)), { A: 20, B: 11, C: 13, D: 8, E: 6 });
  assert.equal(minimumStations(20, 10), 2);
  const stations = assignStations(spec, 10, 'rpw');
  assert.deepEqual(ids(stations), ['A C', 'B D', 'E']);
  const m = measure(stations, 10);
  near(m.efficiency, 20 / 30);
  near(m.delay, 10 / 30);
  assert.equal(m.idle, 10);
  near(m.smoothness, Math.sqrt(0 + 4 ** 2 + 3 ** 2)); // stations of 9, 5 and 6
});

test('published: cordless drill line, The Lean Suite', () => {
  const drill = line(['A', 6], ['B', 26, 'A'], ['C', 12, 'A'], ['D', 32, 'B C'], ['E', 12, 'A'], ['F', 20, 'C E'], ['G', 14, 'B'],
    ['H', 16, 'A'], ['I', 6, 'D F H'], ['J', 34, 'I'], ['K', 22, 'G J'], ['L', 13, 'K']);
  const takt = taktTime(27000, 540);
  assert.equal(takt, 50);
  assert.deepEqual(Object.fromEntries(positionalWeights(drill)), { A: 213, B: 147, C: 139, D: 107, E: 107, F: 95, G: 49, H: 91, I: 75, J: 69, K: 35, L: 13 });
  const stations = assignStations(drill, takt, 'rpw');
  assert.deepEqual(ids(stations).map((s) => s.split(' ').sort().join('')), ['ABC', 'DE', 'FHI', 'GJ', 'KL']);
  assert.deepEqual(stations.map((s) => s.time), [44, 44, 42, 48, 35]);
  assert.equal(minimumStations(213, takt), 5);
  near(measure(stations, takt).efficiency, 0.852);
  near(measure(stations, takt).delay, 0.148);
  assert.equal(measure(stations, takt).idle, 37);
});

// The task times and order below have not been checked against the book. The expected results are the ones quoted at
// https://rekadayaupaya.wordpress.com/2013/05/13/6-5-methods-of-line-balancing/
test('figures quoted online: small electrical appliance, Groover (input not checked against the book)', () => {
  const appliance = line(['1', 0.2], ['2', 0.4], ['3', 0.7, '1'], ['4', 0.1, '1 2'], ['5', 0.3, '2'], ['6', 0.11, '3'], ['7', 0.32, '3'],
    ['8', 0.6, '3 4'], ['9', 0.27, '6 7 8'], ['10', 0.38, '5 8'], ['11', 0.5, '9 10'], ['12', 0.12, '11']);
  assert.equal(positionalWeights(appliance).get('1'), 3.3);
  const largest = assignStations(appliance, 1, 'largest');
  assert.equal(ids(largest)[0], '2 5 1 4');
  assert.equal(largest[0].time, 1);
  assert.equal(largest[0].idle, 0);
  assert.equal(largest.length, 5);
  near(measure(largest, 1).delay, 0.2);
  const rpw = assignStations(appliance, 1, 'rpw');
  assert.equal(rpw.length, 5);
  assert.equal(measure(rpw, 1).slowest, 0.92);
  assert.equal(rpw[2].time, 0.92); // the text names station 3 as the slowest
  // Run at that pace, the text's 1.075 units a minute counts lost time too. Without it the line gives 1/0.92.
  assert.equal(balanceBoth(appliance, 1).better, 'rpw');
});

// Totals from https://gyansanchay.csjmu.ac.in/wp-content/uploads/2021/11/L14.pdf
test('totals only: Model J Wagon (task list and station plan not compared)', () => {
  const takt = taktTime(420 * 60, 500);
  near(takt, 50.4);
  assert.equal(minimumStations(195, takt), 4);
  // Any split of the 195 seconds over 5 stations gives the same efficiency, so these station times are made up.
  near(measure([50, 50, 45, 30, 20].map((time) => ({ time, idle: takt - time })), takt).efficiency, 0.77, 0.005);
});

const reference = JSON.parse(readFileSync(new URL('reference/reference.json', import.meta.url)));
const fromReference = ({ times, before }) => times.map((time, i) => ({ id: `T${i + 1}`, description: '', time, predecessors: before[i].map((p) => `T${p + 1}`) }));

test('330 random lines match the Python version, task by task', () => {
  assert.equal(reference.length, 330);
  for (const r of reference) {
    const tasks = fromReference(r);
    assert.deepEqual([...positionalWeights(tasks).values()], r.weights);
    const { plans, minimum } = balanceBoth(tasks, r.takt);
    assert.equal(minimum, r.minimum);
    for (const rule of ['rpw', 'largest']) {
      const plan = plans[rule];
      checkPlan(tasks, plan.stations, r.takt);
      const where = new Map(plan.stations.flatMap((s, k) => s.tasks.map((t) => [t.id, k])));
      assert.deepEqual(tasks.map((t) => where.get(t.id)), r[rule].station);
      near(plan.efficiency, r[rule].efficiency);
      near(plan.smoothness, r[rule].smoothness);
    }
  }
});

test('no plan beats the true best, and the better of the two rules is usually it', (t) => {
  const small = reference.filter((r) => r.best !== null);
  const hits = { rpw: 0, largest: 0, either: 0 };
  let worst = 0;
  for (const r of small) {
    const { plans, better, minimum } = balanceBoth(fromReference(r), r.takt);
    assert.ok(minimum <= r.best);
    for (const rule of ['rpw', 'largest']) {
      assert.ok(plans[rule].count >= r.best);
      hits[rule] += plans[rule].count === r.best;
    }
    hits.either += plans[better].count === r.best;
    worst = Math.max(worst, plans[better].count - r.best);
  }
  t.diagnostic(`fewest possible stations in ${small.length} lines: weight rule ${hits.rpw}, largest candidate ${hits.largest}, better of the two ${hits.either}, worst miss ${worst}`);
  assert.ok(hits.either / small.length > 0.9);
  assert.ok(worst <= 1);
});

test('decimal times are not thrown off by rounding', () => {
  const tenths = Array.from({ length: 30 }, (_, i) => ({ id: `${i}`, description: '', time: 0.1, predecessors: [] }));
  const plan = balanceBoth(tenths, 0.3).plans.rpw;
  assert.equal(plan.count, 10);
  assert.equal(plan.efficiency, 1);
  assert.equal(plan.idle, 0);
  assert.equal(minimumStations(3, 0.3), 10);
  assert.equal(minimumStations(2.1, 0.3), 7);
  assert.equal(unitsPerShift(27000, 0.3), 90000);
  assert.equal(unitsPerShift(450, 0.7), 642);
});

test('a task longer than takt, or a loop, is refused', () => {
  assert.throws(() => assignStations(spec, 5.9, 'rpw'), /"E" is longer/);
  assert.equal(assignStations(spec, 6, 'rpw').length, 4);
  assert.throws(() => assignStations(line(['A', 1, 'B'], ['B', 1, 'A']), 5, 'largest'), /loop/);
});

test('one task, equal plans and the choice of the better plan', () => {
  const one = balanceBoth(line(['A', 5]), 10);
  assert.equal(one.plans.rpw.count, 1);
  assert.equal(one.plans.rpw.smoothness, 0);
  assert.equal(one.tied, true);
  const lamp = validate(EXAMPLES.lamp.rows).tasks;
  const { plans, better, tied, minimum } = balanceBoth(lamp, 50);
  assert.deepEqual([plans.rpw.count, plans.largest.count, better, tied, minimum], [5, 6, 'rpw', false, 5]);
  checkPlan(lamp, plans.rpw.stations, 50);
  checkPlan(lamp, plans.largest.stations, 50);
});

test('the examples are valid, and the sample file holds the first one', () => {
  for (const { rows } of Object.values(EXAMPLES)) assert.deepEqual(validate(rows).problems, []);
  assert.deepEqual(rowsFromCsv(readFileSync(new URL('../data/sample-tasks.csv', import.meta.url), 'utf8')), EXAMPLES.lamp.rows);
});
