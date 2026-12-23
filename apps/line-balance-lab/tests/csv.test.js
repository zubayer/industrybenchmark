import assert from 'node:assert/strict';
import test from 'node:test';
import { RULES, balanceBoth } from '../js/balance.js';
import { parseCsv, rowsFromCsv, rowsToCsv, stationsToCsv } from '../js/csv.js';
import { validate } from '../js/graph.js';
import { EXAMPLES } from '../js/sample.js';

const row = (id, description, time, predecessors) => ({ id, description, time, predecessors });

test('a task list survives saving and loading', () => {
  const rows = [row('A', 'Fit, then "check"', '4', ''), row('B', 'Zwölf\nSchrauben', '0.5', 'A'), row('C', '=SUM(A1)', '2', 'A, B')];
  assert.deepEqual(rowsFromCsv(`\uFEFF${rowsToCsv(rows)}`), rows);
});

test('columns can be in any order, in tabs, or without a heading line', () => {
  const expected = [row('A', 'Fit base', '12', ''), row('B', 'Fit arm', '20', 'A'), row('C', 'Pack', '5', 'A, B')];
  assert.deepEqual(rowsFromCsv('Standard time,Task,Name,Predecessors\n12,A,Fit base,\n20,B,Fit arm,A\n5,C,Pack,"A,B"'), expected);
  assert.deepEqual(rowsFromCsv('id\tdescription\ttime (s)\tpredecessors\r\nA\tFit base\t12\t\r\nB\tFit arm\t20\tA\r\nC\tPack\t5\tA, B\r\n'), expected);
  assert.deepEqual(rowsFromCsv('A,Fit base,12,\nB,Fit arm,20,A\nC,Pack,5,A,B'), expected);
  assert.deepEqual(rowsFromCsv('id,description,time,predecessors,notes\nA,Fit base,12,,x\nB,Fit arm,20,A,y\nC,Pack,5,A;B,z'), expected);
});

test('unusable text gets a plain message', () => {
  assert.throws(() => rowsFromCsv('  '), /no tasks/);
  assert.throws(() => rowsFromCsv('hello'), /first line must name/);
  assert.throws(() => rowsFromCsv('id,time\n'), /heading line but no tasks/);
  assert.throws(() => rowsFromCsv('"a,b'), /never closed/);
});

test('station table', () => {
  const { tasks } = validate(EXAMPLES.small.rows);
  const text = stationsToCsv(Object.values(balanceBoth(tasks, 10).plans), { names: RULES, unit: 'seconds', takt: 10 });
  const rows = parseCsv(text);
  assert.equal(rows.length, 7);
  assert.deepEqual(rows[0], ['Rule', 'Station', 'Tasks', 'Station time (seconds)', 'Idle time (seconds)', 'Takt time (seconds)']);
  assert.deepEqual(rows[1], ['Ranked positional weight', '1', 'A C', '9', '1', '10']);
  assert.ok(stationsToCsv([{ rule: 'rpw', stations: [{ tasks: [{ id: '=1+1' }], time: 1, idle: 0 }] }], { names: RULES, unit: 's', takt: 1 }).includes("'=1+1"));
});
