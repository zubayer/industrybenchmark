import test from 'node:test';
import assert from 'node:assert/strict';
import { schedule, validate } from '../js/cpm.js';
import { describe, ganttLayout, ticks } from '../js/gantt.js';
import { SAMPLE } from '../js/sample.js';

const plan = schedule(validate(SAMPLE).activities);
const near = (actual, expected) => assert.ok(Math.abs(actual - expected) < 1e-9, `got ${actual}, expected ${expected}`);

test('bars start at the earliest start, span the duration, and float runs to the latest finish', () => {
  for (const width of [300, 960]) {
    const { bars, axis } = ganttLayout(plan, width);
    assert.deepEqual(bars.map((b) => b.item.id), plan.activities.map((x) => x.id));
    const origin = axis[0].x;
    const perDay = (axis[1].x - origin) / axis[1].day;
    for (const { item, bar, tail } of bars) {
      near(bar.x, origin + item.es * perDay);
      near(bar.width, item.duration * perDay);
      assert.equal(Boolean(tail), !item.critical);
      if (tail) near(tail.x + tail.width, origin + item.lf * perDay);
      assert.ok(bar.x >= 0 && bar.x + bar.width <= width);
    }
  }
});

test('axis steps are round numbers that stay inside the project', () => {
  assert.deepEqual(ticks(27, 3), [0, 10, 20]);
  assert.deepEqual(ticks(12, 12), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
  assert.deepEqual(ticks(0.5, 5), [0, 0.1, 0.2, 0.3, 0.4, 0.5]);
  assert.deepEqual(ticks(0, 5), [0]);
});

test('zero-length projects and long names do not break the layout', () => {
  const activities = [{ id: 'A', name: 'x'.repeat(200), a: 0, m: 0, b: 0, predecessors: [] }];
  const { bars } = ganttLayout(schedule(activities), 300);
  assert.ok(bars[0].milestone && Number.isFinite(bars[0].bar.x));
  assert.ok(bars[0].label.text.length < 50);
  assert.match(describe(plan.activities.find((x) => x.id === 'B')), /^B Permit approval: 9 days, from day 3 to day 12\. Can slip 1 day\.$/);
});
