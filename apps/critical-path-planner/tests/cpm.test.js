import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { expectedDuration, isBlankRow, parsePredecessors, schedule, topoSort, validate, variance } from '../js/cpm.js';
import { SAMPLE } from '../js/sample.js';
import { normalCdf, probabilityByTarget } from '../js/stats.js';

const near = (actual, expected, label, tolerance = 1e-9) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: got ${actual}, expected ${expected}`);
const activity = ([id, a, m, b, predecessors = []]) => ({ id, name: '', a, m, b, predecessors });
const fixed = (id, days, predecessors) => activity([id, days, days, days, predecessors]);
const row = (id, m, predecessors = '', extra = {}) => ({ id, name: '', a: '', m, b: '', predecessors, ...extra });
const byId = (result) => Object.fromEntries(result.activities.map((x) => [x.id, x]));

test('PERT expected duration and variance', () => {
  assert.equal(expectedDuration(2, 4, 12), 5);
  near(variance(2, 12), 100 / 36, 'variance');
  assert.equal(variance(4, 4), 0);
});

test('hand-worked network: A(3) to B(4), A to C(2), B and C to D(5)', () => {
  const result = schedule([fixed('A', 3), fixed('B', 4, ['A']), fixed('C', 2, ['A']), fixed('D', 5, ['B', 'C'])]);
  assert.equal(result.duration, 12);
  assert.deepEqual(result.criticalPath, ['A', 'B', 'D']);
  const { C } = byId(result);
  assert.deepEqual([C.es, C.ef, C.ls, C.lf, C.totalFloat, C.freeFloat, C.critical], [3, 5, 5, 7, 2, 2, false]);
});

// Hillier and Lieberman, Introduction to Operations Research, 11th ed., chapter 22:
// Tables 22.1 and 22.4 (inputs), figures 22.3 to 22.5 and Table 22.3 (ES, EF, LS, LF, slack).
test('published example: Reliable Construction Co.', () => {
  const inputs = [
    ['A', 1, 2, 3], ['B', 2, 3.5, 8, ['A']], ['C', 6, 9, 18, ['B']], ['D', 4, 5.5, 10, ['C']], ['E', 1, 4.5, 5, ['C']],
    ['F', 4, 4, 10, ['E']], ['G', 5, 6.5, 11, ['D']], ['H', 5, 8, 17, ['E', 'G']], ['I', 3, 7.5, 9, ['C']],
    ['J', 3, 9, 9, ['F', 'I']], ['K', 4, 4, 4, ['J']], ['L', 1, 5.5, 7, ['J']], ['M', 1, 2, 3, ['H']], ['N', 5, 5.5, 9, ['K', 'L']],
  ];
  const published = {
    A: [0, 2, 0, 2, 0], B: [2, 6, 2, 6, 0], C: [6, 16, 6, 16, 0], D: [16, 22, 20, 26, 4], E: [16, 20, 16, 20, 0],
    F: [20, 25, 20, 25, 0], G: [22, 29, 26, 33, 4], H: [29, 38, 33, 42, 4], I: [16, 23, 18, 25, 2], J: [25, 33, 25, 33, 0],
    K: [33, 37, 34, 38, 1], L: [33, 38, 33, 38, 0], M: [38, 40, 42, 44, 4], N: [38, 44, 38, 44, 0],
  };
  const result = schedule(inputs.map(activity));
  near(result.duration, 44, 'duration');
  assert.equal(result.criticalPath.join('-'), 'A-B-C-E-F-J-L-N');
  assert.equal(result.criticalPathCount, 1);
  near(result.pathVariance, 9, 'variance of the critical path');
  const rows = byId(result);
  for (const [id, values] of Object.entries(published)) {
    ['es', 'ef', 'ls', 'lf', 'totalFloat'].forEach((key, i) => near(rows[id][key], values[i], `${id} ${key}`));
  }
  near(probabilityByTarget(result.duration, result.pathVariance, 47).probability, 0.8413, 'chance by week 47', 5e-5);
});

// Heizer and Render, Operations Management, chapter 3 (Tables 3.1 to 3.4).
test('published example: Milwaukee Paper Manufacturing', () => {
  const inputs = [
    ['A', 1, 2, 3], ['B', 2, 3, 4], ['C', 1, 2, 3, ['A']], ['D', 2, 4, 6, ['A', 'B']], ['E', 1, 4, 7, ['C']],
    ['F', 1, 2, 9, ['C']], ['G', 3, 4, 11, ['D', 'E']], ['H', 1, 2, 3, ['F', 'G']],
  ];
  const published = {
    A: [0, 2, 0, 2, 0], B: [0, 3, 1, 4, 1], C: [2, 4, 2, 4, 0], D: [3, 7, 4, 8, 1],
    E: [4, 8, 4, 8, 0], F: [4, 7, 10, 13, 6], G: [8, 13, 8, 13, 0], H: [13, 15, 13, 15, 0],
  };
  const result = schedule(inputs.map(activity));
  near(result.duration, 15, 'duration');
  assert.equal(result.criticalPath.join('-'), 'A-C-E-G-H');
  near(result.pathVariance, 3.11, 'variance', 0.005);
  const rows = byId(result);
  for (const [id, values] of Object.entries(published)) {
    ['es', 'ef', 'ls', 'lf', 'totalFloat'].forEach((key, i) => near(rows[id][key], values[i], `${id} ${key}`));
  }
  // The book rounds z to 0.57 before reading 71.57% from a table. Unrounded, the chance is 71.46%.
  const { z, probability } = probabilityByTarget(result.duration, result.pathVariance, 16);
  assert.equal(z.toFixed(2), '0.57');
  near(normalCdf(0.57), 0.7157, 'table value', 5e-5);
  near(probability, 0.7146, 'chance by week 16', 5e-5);
});

test('151 networks match an independent path-listing method in Python', () => {
  const { networks } = JSON.parse(readFileSync(new URL('./reference/reference.json', import.meta.url), 'utf8'));
  assert.equal(networks.length, 151);
  let ties = 0;
  networks.forEach(({ activities, answer }, i) => {
    const result = schedule(activities.map(activity));
    const label = `network ${i}`;
    near(result.duration, answer.duration, label);
    near(result.pathVariance, answer.pathVariance, `${label} path variance`);
    assert.ok(answer.longestPaths.includes(result.criticalPath.join('-')), `${label} path`);
    assert.equal(result.criticalPathCount, answer.longestPaths.length, `${label} number of critical paths`);
    if (answer.longestPaths.length > 1) ties++;
    const map = { duration: 'te', variance: 'var', es: 'es', ef: 'ef', ls: 'ls', lf: 'lf', totalFloat: 'tf', freeFloat: 'ff' };
    for (const x of result.activities) {
      for (const [ours, theirs] of Object.entries(map)) near(x[ours], answer.rows[x.id][theirs], `${label} ${x.id} ${ours}`);
      assert.equal(x.critical, answer.rows[x.id].tf === 0, `${label} ${x.id} critical`);
    }
  });
  assert.ok(ties >= 15, 'the set includes tied critical paths');
});

test('sample project: 27 days, critical path A-C-G-J-K, everything else has float', () => {
  const { activities, problems } = validate(SAMPLE);
  assert.deepEqual(problems, []);
  const result = schedule(activities);
  near(result.duration, 27, 'duration');
  assert.deepEqual(result.criticalPath, ['A', 'C', 'G', 'J', 'K']);
  for (const x of result.activities) assert.equal(x.totalFloat > 0, !x.critical);
});

test('tied critical paths: the one with the larger variance is reported', () => {
  const result = schedule([activity(['A', 4, 4, 4]), activity(['B', 1, 4, 7]), fixed('C', 1, ['A', 'B'])]);
  assert.deepEqual(result.criticalPath, ['B', 'C']);
  assert.equal(result.criticalPathCount, 2);
  near(result.pathVariance, 1, 'variance');
});

test('delaying an activity beyond its float moves the finish and the critical path', () => {
  const { activities } = validate(SAMPLE);
  near(schedule(activities, { D: 1 }).duration, 27, 'delay equal to float');
  const late = schedule(activities, { D: 3 });
  near(late.duration, 29, 'delay two days beyond float');
  assert.deepEqual(late.criticalPath, ['A', 'B', 'D', 'G', 'J', 'K']);
});

test('several starts, several ends, zero-length milestones and an empty project', () => {
  const result = schedule([fixed('Start', 0), fixed('A', 5, ['Start']), fixed('B', 2, ['Start']), fixed('End', 0, ['A'])]);
  assert.equal(result.duration, 5);
  assert.deepEqual(result.criticalPath, ['Start', 'A', 'End']);
  assert.equal(byId(result).B.freeFloat, 3);
  assert.equal(schedule([]).duration, 0);
  assert.deepEqual(schedule([]).criticalPath, []);
});

test('order puts every predecessor first, however the rows are listed', () => {
  const order = topoSort([fixed('D', 1, ['B', 'C']), fixed('C', 1, ['A']), fixed('B', 1, ['A']), fixed('A', 1)]).map((x) => x.id);
  assert.equal(order[0], 'A');
  assert.equal(order[3], 'D');
});

test('a loop is named in the right direction and never crashes', () => {
  const rows = [row('A', '1'), row('B', '1', 'A, D'), row('C', '1', 'B'), row('D', '1', 'C'), row('E', '1', 'D')];
  const { problems } = validate(rows);
  assert.equal(problems.length, 1);
  const loop = problems[0].message.match(/loop: (.*)\.$/)[1].split(' → ');
  assert.equal(loop.length, 4);
  assert.equal(loop[0], loop[3]);
  const before = { B: 'D', C: 'B', D: 'C' };
  for (let i = 1; i < loop.length; i++) assert.equal(before[loop[i]], loop[i - 1]);
  assert.match(validate([row('A', '1', 'A')]).problems[0].message, /can't depend on itself/);
  assert.throws(() => topoSort([fixed('A', 1, ['B']), fixed('B', 1, ['A'])]), /loop/);
});

test('each input mistake is reported on its own row and field', () => {
  const only = (rows) => {
    const { problems } = validate(rows);
    assert.equal(problems.length, 1, JSON.stringify(problems));
    return problems[0];
  };
  const good = row('A', '2');
  let p = only([good, row('B', '2', 'Z')]);
  assert.deepEqual([p.row, p.field], [1, 'predecessors']);
  assert.match(p.message, /no activity "Z"/);
  assert.match(only([good, row('B', '2', 'a')]).message, /Did you mean "A"/);
  p = only([good, row('A', '3')]);
  assert.deepEqual([p.row, p.field], [1, 'id']);
  assert.match(p.message, /already used in row 1/);
  assert.equal(only([good, row('', '3')]).field, 'id');
  assert.equal(only([good, row('B', '3', '', { a: '4', b: '5' })]).field, 'a');
  assert.equal(only([good, row('B', '3', '', { a: '1', b: '2' })]).field, 'b');
  assert.match(only([good, row('B', '-3')]).message, /negative/);
  assert.match(only([good, row('B', 'x')]).message, /number of days/);
  assert.match(only([good, row('B', '')]).message, /Enter a duration/);
  for (const bad of ['1e3', 'Infinity', '1,5', '0x10', '1 2']) assert.ok(validate([row('A', bad)]).problems.length, bad);
});

test('blank rows are skipped, one duration is enough, predecessors are tidied', () => {
  const blank = { id: ' ', name: '', a: '', m: '', b: '', predecessors: '' };
  assert.ok(isBlankRow(blank));
  const { activities, problems } = validate([blank, row(' A ', '2.5'), row('B', '.5', ' A ;A, ')]);
  assert.deepEqual(problems, []);
  assert.deepEqual([activities[0].id, activities[0].a, activities[0].b, activities[0].row], ['A', 2.5, 2.5, 1]);
  assert.deepEqual(activities[1].predecessors, ['A']);
  assert.deepEqual(parsePredecessors('A;B, C'), ['A', 'B', 'C']);
});

test('awkward IDs such as __proto__ work', () => {
  const { activities, problems } = validate([row('__proto__', '2'), row('constructor', '3', '__proto__')]);
  assert.deepEqual(problems, []);
  assert.equal(schedule(activities).duration, 5);
  assert.equal(schedule(activities, { ['__proto__']: 2 }).duration, 7);
});

test('300 activities are fine, 301 are refused', () => {
  const rows = Array.from({ length: 301 }, (_, i) => row(`N${i}`, '1', i ? `N${i - 1}` : ''));
  const ok = validate(rows.slice(0, 300));
  assert.equal(schedule(ok.activities).duration, 300);
  assert.match(validate(rows).problems[0].message, /up to 300/);
});
