import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, rowsFromCsv, rowsToCsv } from '../js/csv.js';
import { SAMPLE } from '../js/sample.js';

test('sample survives export and import unchanged', () => {
  assert.deepEqual(rowsFromCsv(rowsToCsv(SAMPLE)), SAMPLE);
  assert.match(rowsToCsv(SAMPLE), /^id,name,a,m,b,predecessors\r\n/);
  assert.match(rowsToCsv(SAMPLE), /F;G;H;I/);
});

test('quotes, commas, line breaks and formula-like names survive, and formulas are defused', () => {
  const names = ['Pour "A", then B', 'two\nlines', '=SUM(A1)', '-5 days', "'=quoted", "'tis fine", '<img src=x onerror=alert(1)>', 'Café'];
  const rows = names.map((name, i) => ({ id: `N${i}`, name, a: '1', m: '2', b: '3', predecessors: '' }));
  const text = rowsToCsv(rows);
  assert.ok(text.includes(",'=SUM(A1),"));
  assert.deepEqual(rowsFromCsv(text), rows);
});

test('reads other column orders, a byte order mark, plain line ends and short rows', () => {
  const rows = rowsFromCsv('\uFEFFName,ID,predecessors,b,m,a\nDig,A,,3,2,1\n\nPour,B,A;,6,5\n');
  assert.deepEqual(rows[0], { id: 'A', name: 'Dig', a: '1', m: '2', b: '3', predecessors: '' });
  assert.deepEqual(rows[1], { id: 'B', name: 'Pour', a: '', m: '5', b: '6', predecessors: 'A' });
});

test('clear errors for files it cannot use', () => {
  assert.throws(() => rowsFromCsv('id,name\nA,Dig'), /Missing: a, m, b, predecessors/);
  assert.throws(() => rowsFromCsv(''), /first line must be/);
  assert.throws(() => rowsFromCsv('id,name,a,m,b,predecessors\n'), /no activities/);
  assert.throws(() => parseCsv('id\n"open'), /never closed/);
});
