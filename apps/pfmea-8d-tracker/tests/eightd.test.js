import { test } from 'node:test';
import assert from 'node:assert/strict';
import { STEPS, changeStep, emptyRecord, isClosed, lateSteps, nextStep, percent, problem, stepLate } from '../js/eightd.js';

const TODAY = '2026-05-20';
const record = (signed, more = {}) => {
  const r = { ...emptyRecord(), number: '8D-001', title: 'Leaks', opened: '2026-05-01', root: signed > 4 ? 'Worn clutch' : '', ...more };
  r.steps = r.steps.map((s, i) => (i < signed ? { ...s, notes: 'Written', done: `2026-05-0${i + 1}` } : s));
  return r;
};
const step = (more) => ({ notes: 'Written', owner: '', due: '', done: '', ...more });

test('the nine steps run from D0 to D8', () => {
  assert.deepEqual(STEPS.map((s) => s.code), ['D0', 'D1', 'D2', 'D3', 'D4', 'D5', 'D6', 'D7', 'D8']);
});

test('percent, next step and closing', () => {
  assert.deepEqual([0, 1, 4, 5, 8, 9].map((n) => percent(record(n))), [0, 11, 44, 56, 89, 100]);
  assert.equal(nextStep(record(4)), 4);
  assert.equal(isClosed(record(8)), false);
  assert.equal(isClosed(record(9)), true);
});

test('steps are signed off in order', () => {
  assert.equal(changeStep(record(3), 4, step({ root: 'x', done: TODAY }), TODAY).errors.done, 'Sign off D3 first. The steps go in order.');
  assert.ok(changeStep(record(3), 3, step({ done: TODAY }), TODAY).record);
  assert.ok(changeStep(record(0), 8, step({ due: TODAY }), TODAY).record, 'notes and dates can be written early');
});

test('D4 needs a root cause, and D5 can’t go before D4', () => {
  const at4 = record(4);
  assert.equal(changeStep(at4, 5, step({ done: TODAY }), TODAY).errors.done, 'Sign off D4 first. The steps go in order.');
  assert.match(changeStep(at4, 4, step({ done: TODAY }), TODAY).errors.root, /root cause/);
  const { record: at5 } = changeStep(at4, 4, step({ root: 'Worn clutch', whys: ['a', 'b', '', '', ''], kind: 'Machine', done: TODAY }), TODAY);
  assert.equal(at5.root, 'Worn clutch');
  assert.deepEqual(at5.whys, ['a', 'b', '', '', '']);
  assert.ok(changeStep(at5, 5, step({ done: TODAY }), TODAY).record);
  assert.match(changeStep(at5, 4, step({ root: '', done: TODAY }), TODAY).errors.root, /root cause/, 'it can’t be emptied later');
});

test('a step needs words before it is signed off', () => {
  assert.match(changeStep(record(1), 1, step({ notes: '', done: TODAY }), TODAY).errors.notes, /Write what was done/);
});

test('sign-off dates follow each other and are never in the future', () => {
  const r = record(3);
  assert.match(changeStep(r, 3, step({ done: '2026-05-02' }), TODAY).errors.done, /before D2/);
  assert.match(changeStep(r, 3, step({ done: '2026-05-21' }), TODAY).errors.done, /future/);
  assert.match(changeStep(record(0), 0, step({ done: '2026-04-30' }), TODAY).errors.done, /before the 8D was opened/);
  assert.match(changeStep(r, 1, step({ done: '2026-05-10' }), TODAY).errors.done, /D2 was signed off earlier/);
  assert.ok(changeStep(r, 3, step({ done: '2026-05-03' }), TODAY).record, 'two steps on one day are fine');
});

test('opening a step again also opens the later ones, and keeps their words', () => {
  const { record: r, reopened } = changeStep(record(7), 4, step({ root: 'Worn clutch' }), TODAY);
  assert.equal(reopened, 2);
  assert.equal(nextStep(r), 4);
  assert.deepEqual(r.steps.map((s) => !!s.done), [true, true, true, true, false, false, false, false, false]);
  assert.equal(r.steps[6].notes, 'Written');
  assert.equal(problem(r), null);
});

test('a step is late from the day after its due date until it is signed off', () => {
  assert.equal(stepLate(step({ due: '2026-05-20' }), TODAY), 0);
  assert.equal(stepLate(step({ due: '2026-05-18' }), TODAY), 2);
  assert.equal(stepLate(step({ due: '2026-05-18', done: '2026-05-19' }), TODAY), 0);
  const r = record(2);
  r.steps[2].due = '2026-05-19';
  r.steps[5].due = '2026-05-10';
  assert.deepEqual(lateSteps(r, TODAY).map((s) => [s.i, s.late]), [[2, 1], [5, 10]]);
});
