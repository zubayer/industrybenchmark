import assert from 'node:assert/strict';
import test from 'node:test';
import { balanceBoth } from '../js/balance.js';
import { amount, yamazumiConfig } from '../js/charts.js';
import { validate } from '../js/graph.js';
import { EXAMPLES } from '../js/sample.js';

const { stations } = balanceBoth(validate(EXAMPLES.lamp.rows).tasks, 50).plans.largest;
const config = yamazumiConfig(stations, { takt: 50, unit: 's', colors: {} });

test('the layers of each bar add up to the station time, first task at the bottom', () => {
  const { datasets, labels } = config.data;
  assert.deepEqual(labels, [1, 2, 3, 4, 5, 6]);
  stations.forEach((s, i) => {
    assert.equal(datasets.reduce((sum, d) => sum + (d.data[i] ?? 0), 0), s.time);
    assert.deepEqual(datasets.map((d) => d.tasks[i]).filter(Boolean), s.tasks);
  });
});

test('the takt line sits inside the scale, and no scale label is made up from its uneven top', () => {
  const { y } = config.options.scales;
  assert.ok(y.max > 50 && y.beginAtZero && y.stacked);
  assert.equal(y.ticks.includeBounds, false);
});

test('amounts keep their unit and useful digits', () => {
  assert.deepEqual([amount(50, 's'), amount(5 / 6, 'min'), amount(1234.5, 's')], ['50 s', '0.833 min', '1,234.5 s']);
});
