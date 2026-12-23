import assert from 'node:assert/strict';
import test from 'node:test';
import { diagramLayout, followers, levels, parsePredecessors, readNumber, validate } from '../js/graph.js';
import { EXAMPLES } from '../js/sample.js';

const row = (id, time, predecessors = '') => ({ id, description: '', time, predecessors });
const messages = (rows) => validate(rows).problems.map((p) => `${p.row} ${p.field}: ${p.message}`);
const small = validate(EXAMPLES.small.rows).tasks;

test('followers and levels', () => {
  assert.deepEqual([...followers(small).get('A')].sort(), ['B', 'C', 'D', 'E']);
  assert.deepEqual([...followers(small).get('E')], []);
  assert.deepEqual(Object.fromEntries(levels(small)), { A: 0, B: 1, C: 1, D: 2, E: 3 });
});

test('loops are named', () => {
  assert.deepEqual(messages([row('A', '1', 'B'), row('B', '1', 'A')]).length, 1);
  assert.match(messages([row('A', '1', 'B'), row('B', '1', 'A')])[0], /loop: (A → B → A|B → A → B)/);
  assert.match(messages([row('A', '1', 'A')])[0], /"A" can't come before itself/);
  assert.match(messages([row('S', '1'), row('A', '1', 'S, C'), row('B', '1', 'A'), row('C', '1', 'B'), row('Z', '1', 'C')])[0], /A → B → C → A|B → C → A → B|C → A → B → C/);
});

test('bad entries get a plain message on the right row', () => {
  for (const bad of ['', '-3', 'abc', '0', '1e5', '1,5', 'NaN', 'Infinity', '3 s']) assert.match(messages([row('A', bad)])[0], /^0 time: Enter a time above 0/, bad);
  assert.match(messages([row('A', '9999999')])[0], /too large/);
  assert.match(messages([row('', '2')])[0], /^0 id: Give this task an ID/);
  assert.match(messages([row('A', '2'), row('A', '2')])[0], /^1 id: ID "A" is already used in row 1/);
  assert.match(messages([row('A;B', '2')])[0], /comma or semicolon/);
  assert.match(messages([row('A', '2'), row('B', '2', 'a')])[0], /^1 predecessors: There is no task "a". Did you mean "A"\?/);
  assert.match(messages(Array.from({ length: 201 }, (_, i) => row(`${i}`, '1')))[0], /^200 id: This tool handles up to 200/);
  assert.deepEqual(validate([row('', ''), row('A', '2'), row('', '')]).tasks.map((t) => t.id), ['A']);
});

test('IDs that match built-in property names are ordinary IDs', () => {
  assert.deepEqual(messages([row('__proto__', '1'), row('constructor', '1', '__proto__')]), []);
});

test('predecessor lists and numbers', () => {
  assert.deepEqual(parsePredecessors(' B, C;B ,, '), ['B', 'C']);
  assert.deepEqual([readNumber(' 0.4 '), readNumber('.5'), readNumber('5.')], [0.4, 0.5, 5]);
});

test('diagram: arrows go right, boxes never overlap, and no arrow runs behind another task', () => {
  let seed = 7;
  const random = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const lines = [small, validate(EXAMPLES.lamp.rows).tasks];
  for (let n = 1; n <= 40; n++) lines.push(Array.from({ length: n }, (_, i) => ({ id: `T${i}`, predecessors: Array.from({ length: i }, (_, j) => `T${j}`).filter(() => random() < 0.15) })));
  for (const tasks of lines) {
    const { nodes, arrows, width, height } = diagramLayout(tasks);
    assert.equal(nodes.length, tasks.length);
    nodes.forEach((a, i) => {
      assert.ok(a.x >= 0 && a.y >= 0 && a.x + a.width <= width && a.y + a.height <= height);
      for (const b of nodes.slice(i + 1)) assert.ok(a.x !== b.x || Math.abs(a.y - b.y) >= a.height);
    });
    assert.equal(arrows.length, tasks.reduce((sum, t) => sum + t.predecessors.length, 0));
    const level = levels(tasks);
    for (const { from, to, points } of arrows) {
      assert.equal(points.length, 2 * (level.get(to) - level.get(from))); // a lane in every column it skips
      for (let i = 1; i < points.length; i++) assert.ok(points[i][0] > points[i - 1][0]);
      for (let i = 1; i < points.length - 1; i++) {
        const [x, y] = points[i];
        for (const n of nodes) if (n.task.id !== from && n.task.id !== to) assert.ok(x < n.x || x > n.x + n.width || y < n.y || y > n.y + n.height);
      }
    }
  }
});
