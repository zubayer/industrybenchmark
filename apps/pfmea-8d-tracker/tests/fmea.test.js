import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { daysLate, describe, inOrder, isRating, lookFirst, ORDERS, rankSteps, rpn } from '../js/fmea.js';
import { lateSteps, percent } from '../js/eightd.js';
import { SCALES } from '../js/scales.js';

const line = (number, s, o, d, more = {}) => ({ number, step: 'Cap', fn: '', mode: 'x', effect: 'x', s, cause: 'x', o, controls: '', d, rs: null, ro: null, rd: null, ...more });
const done = (row) => ({ number: `A-${row}`, row, action: 'x', owner: '', due: '', status: 'Done', done: '2026-01-02', notes: '' });

test('the worked example: 8 × 4 × 5 = 160, and 8 × 2 × 3 = 48 after the actions', () => {
  const row = line('1', 8, 4, 5, { rs: 8, ro: 2, rd: 3 });
  const [now] = describe({ rows: [row], actions: [done('1')] });
  assert.equal(now.first.rpn, 160);
  assert.equal(now.after.rpn, 48);
  assert.equal(now.now.rpn, 48);
});

test('ratings after the actions count only while an action is done', () => {
  const rows = [line('1', 8, 4, 5, { rs: 8, ro: 2, rd: 3 })];
  for (const actions of [[], [{ ...done('1'), status: 'In progress', done: '' }], [done('2')]]) {
    const [l] = describe({ rows, actions });
    assert.equal(l.now.rpn, 160);
    assert.equal(l.counts, false);
  }
});

test('ratings outside 1 to 10 are refused', () => {
  for (const bad of [0, 11, -1, 2.5, NaN, null, undefined, '8']) {
    assert.equal(isRating(bad), false);
    assert.throws(() => rpn(bad, 5, 5), RangeError);
    assert.throws(() => rpn(5, bad, 5), RangeError);
    assert.throws(() => rpn(5, 5, bad), RangeError);
  }
});

test('severity 9 and 10 are always flagged, also with RPN 18 and after re-rating', () => {
  const rows = [line('1', 9, 1, 2), line('2', 8, 10, 10), line('3', 10, 5, 5, { rs: 4, ro: 1, rd: 1 }), line('4', 3, 1, 1, { rs: 9, ro: 1, rd: 1 })];
  const lines = describe({ rows, actions: [done('3')] });
  assert.deepEqual(lines.map((l) => l.severe), [true, false, true, true]);
  assert.equal(lines[0].now.rpn, 18);
  assert.deepEqual(lookFirst(lines).map((l) => l.row.number), ['1', '3', '4', '2']);
});

test('what the page says about RPN is true', () => {
  const values = new Map();
  for (let s = 1; s <= 10; s++) for (let o = 1; o <= 10; o++) for (let d = 1; d <= 10; d++) values.set(rpn(s, o, d), (values.get(rpn(s, o, d)) ?? 0) + 1);
  assert.equal(values.size, 120); // 1,000 combinations share 120 different numbers
  assert.equal(Math.min(...values.keys()), 1);
  assert.equal(Math.max(...values.keys()), 1000);
  assert.equal(rpn(10, 2, 3), 60);
  assert.equal(rpn(3, 5, 4), 60);
});

test('orders: by RPN with severity breaking ties, by severity, by number', () => {
  const lines = describe({ rows: [line('10', 3, 5, 4), line('9', 10, 2, 3), line('2', 5, 5, 6)], actions: [] });
  const sorted = (how) => [...lines].sort(ORDERS[how].sort).map((l) => l.row.number);
  assert.deepEqual(sorted('rpn'), ['2', '9', '10']);
  assert.deepEqual(sorted('severity'), ['9', '2', '10']);
  assert.deepEqual(sorted('number'), ['2', '9', '10']);
});

test('steps rank by their highest RPN, so more lines do not move a step up', () => {
  const rows = [line('1', 5, 5, 4, { step: 'One' }), line('2', 4, 4, 4, { step: 'Many' }), line('3', 4, 4, 4, { step: 'many' }), line('4', 4, 4, 4, { step: 'Many' })];
  const lines = describe({ rows, actions: [] });
  assert.deepEqual(rankSteps(lines).map((s) => [s.step, s.value, s.lines]), [['One', 100, 1], ['Many', 64, 3]]);
  const total = rankSteps(lines, 'total');
  assert.deepEqual(total.map((s) => [s.step, s.value]), [['Many', 192], ['One', 100]]);
  assert.equal(total[1].running, 1);
  assert.equal('running' in rankSteps(lines)[0], false);
  assert.deepEqual(rankSteps([]), []);
});

test('overdue starts the day after the due date, and never without a date or once done', () => {
  const a = { ...done('1'), status: 'Planned', done: '', due: '2026-03-07' };
  assert.equal(daysLate(a, '2026-03-07'), 0);
  assert.equal(daysLate(a, '2026-03-08'), 1);
  assert.equal(daysLate(a, '2026-03-09'), 2); // the clocks change on March 8 in the United States
  assert.equal(daysLate({ ...a, due: '' }, '2026-03-09'), 0);
  assert.equal(daysLate({ ...a, status: 'Done', done: '2026-03-09' }, '2026-03-20'), 0);
});

test('open actions come first, the earliest due date on top', () => {
  const a = (number, due, doneOn = '') => ({ number, due, status: doneOn ? 'Done' : 'Planned', done: doneOn });
  assert.deepEqual(inOrder([a('1', ''), a('2', '2026-02-01', '2026-01-05'), a('3', '2026-02-02'), a('4', '2026-01-02'), a('5', '2026-01-01', '2026-01-09')]).map((x) => x.number), ['4', '3', '1', '5', '2']);
});

test('each scale has words for 1 to 10', () => {
  for (const { words } of Object.values(SCALES)) {
    assert.deepEqual(Object.keys(words), ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);
    assert.equal(new Set(Object.values(words)).size, 10);
  }
});

test('25 published lines give the published RPNs', () => {
  // Ratings and RPNs in Table IV of https://arxiv.org/abs/1610.01364, a study of radiography equipment: S, O, D, RPN.
  const published = [[8, 3, 8, 192], [9, 2, 3, 54], [9, 1, 3, 27], [5, 2, 3, 30], [5, 3, 9, 135], [8, 3, 9, 216], [3, 4, 2, 24], [6, 4, 5, 120], [9, 2, 2, 36], [8, 2, 9, 144], [9, 1, 10, 90], [9, 2, 10, 180], [3, 3, 1, 9],
    [3, 6, 1, 18], [3, 3, 7, 63], [3, 2, 1, 6], [6, 1, 1, 6], [6, 3, 1, 18], [3, 2, 3, 18], [4, 3, 1, 12], [1, 1, 7, 7], [2, 2, 1, 4], [9, 1, 1, 9], [9, 1, 7, 63], [4, 1, 9, 36]];
  for (const [s, o, d, result] of published) assert.equal(rpn(s, o, d), result);
});

test('200 random projects agree with a separate Python version', () => {
  const cases = JSON.parse(readFileSync(new URL('./reference/reference.json', import.meta.url)));
  assert.equal(cases.length, 200);
  for (const { project, today, expected } of cases) {
    const lines = describe(project);
    assert.deepEqual(lines.map((l) => [l.row.number, l.first.rpn, l.now.rpn, l.severe]), expected.lines);
    assert.deepEqual([...lines].sort(ORDERS.rpn.sort).map((l) => l.row.number), expected.byRpn);
    assert.deepEqual(lookFirst(lines).map((l) => l.row.number), expected.lookFirst);
    assert.deepEqual(rankSteps(lines).map((s) => [s.step, s.highest, s.severe]), expected.highest);
    const total = rankSteps(lines, 'total');
    assert.deepEqual(total.map((s) => [s.step, s.total]), expected.total.map((t) => t.slice(0, 2)));
    total.forEach((s, i) => assert.ok(Math.abs(s.running - expected.total[i][2]) < 1e-12));
    assert.deepEqual(project.actions.map((a) => daysLate(a, today)), expected.late);
    assert.deepEqual(project.records.map((r) => [percent(r), lateSteps(r, today).map((s) => [s.i, s.late])]), expected.records);
  }
});
