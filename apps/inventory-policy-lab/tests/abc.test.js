import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { classify, parseItems, splitCsv, toCsv } from '../js/abc.js';

const labels = (values, ...limits) =>
  classify(values.map((v, i) => ({ item: `i${i}`, units: v, cost: 1 })), ...limits).rows.map((r) => r.class).join('');

test('ten-item case gives the expected labels', () => {
  // Total 1,000. Cumulative: 40 65 80 88 92 95 97 98.5 99.5 100
  assert.equal(labels([400, 250, 150, 80, 40, 30, 20, 15, 10, 5]), 'AAABBBCCCC');
});

test('the item that crosses a limit stays in the higher class', () => {
  assert.equal(labels([90, 6, 4]), 'ABC');
  assert.equal(labels([50, 25, 15, 10]), 'AAAB');
});

test('limits can be changed and must rise', () => {
  assert.equal(labels([400, 250, 150, 80, 40, 30, 20, 15, 10, 5], 60, 90), 'AABBBCCCCC');
  for (const [a, b] of [[95, 80], [0, 50], [80, 100], [80, 80], [NaN, 95]]) {
    assert.throws(() => labels([1, 2], a, b), RangeError);
  }
});

test('sample file: 20 items, and the A items hold about 80% of value', () => {
  const { items, errors } = parseItems(readFileSync(new URL('../data/sample-items.csv', import.meta.url), 'utf8'));
  assert.equal(items.length, 20);
  assert.deepEqual(errors, []);
  const { rows, summary } = classify(items);
  assert.ok(summary[0].valueShare >= 80 && summary[0].valueShare < 88, String(summary[0].valueShare));
  assert.ok(Math.abs(rows.at(-1).cumulative - 100) < 1e-9);
  assert.ok(summary.every((s) => s.count > 0));
});

test('bad rows are reported with their line number, good rows are kept', () => {
  const { items, errors } = parseItems('item,annual_units,unit_cost\nBolt,100,2\nNut,many,1\n,5,5\nCap,-1,2\nBolt,3,3\nPin,4');
  assert.deepEqual(items.map((i) => i.item), ['Bolt']);
  assert.equal(errors.length, 5);
  assert.match(errors[0], /Line 3: annual units "many" is not a number/);
  assert.match(errors[1], /Line 4: item name is blank/);
  assert.match(errors[2], /Line 5: annual units is negative/);
  assert.match(errors[3], /Line 6: "Bolt" is listed more than once/);
  assert.match(errors[4], /Line 7: expected 3 columns, found 2/);
});

test('an unquoted thousands comma is caught, with or without a header', () => {
  assert.equal(parseItems('Bolt,1,200,2').errors.length, 1);
  assert.equal(parseItems('item,annual_units,unit_cost\nBolt,1,200,2').errors.length, 1);
});

test('reads quotes, Windows line ends, a byte order mark, $ signs and reordered columns', () => {
  const { items, errors } = parseItems('\uFEFFUnit cost,Item,Annual units\r\n$4.50,"Bolt, 6 mm ""hex""","1,200"\r\n');
  assert.deepEqual(errors, []);
  assert.deepEqual(items, [{ item: 'Bolt, 6 mm "hex"', units: 1200, cost: 4.5 }]);
});

test('empty input, header only and zero value give clear messages', () => {
  assert.equal(parseItems('  \n').errors.length, 1);
  assert.match(parseItems('item,annual_units,unit_cost').errors[0], /no items/);
  assert.match(parseItems('item,annual_units\nBolt,1').errors[0], /missing: unit_cost/);
  assert.throws(() => classify([{ item: 'x', units: 0, cost: 5 }]), /nothing to rank/);
});

test('CSV output survives a round trip and cannot start a spreadsheet formula', () => {
  const csv = toCsv(['item', 'n'], [['a "b", c', 1.23456], ['=HYPERLINK("x")', 2]]);
  const rows = splitCsv(csv).map((r) => r.cells);
  assert.deepEqual(rows, [['item', 'n'], ['a "b", c', '1.2346'], [`'=HYPERLINK("x")`, '2']]);
});
