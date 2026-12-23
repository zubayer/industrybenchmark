import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { actionsToCsv, parse, recordsToCsv, rowsFromCsv, rowsToCsv } from '../js/csv.js';
import { addDays, dateText } from '../js/dates.js';
import { emptyProject, fromBackup, mergeRows, nextNumber, remove, saveAction, saveRecord, saveRow, saveStep, stepValues, toBackup } from '../js/model.js';
import { describe } from '../js/fmea.js';
import { exampleProject } from '../js/sample.js';

const TODAY = '2026-05-20';
const typedRow = { step: 'Cap', fn: '', mode: 'Loose cap', effect: 'Leaks', s: '8', cause: 'Worn clutch', o: '4', controls: '', d: '5', rs: '', ro: '', rd: '' };
const typedAction = { row: 'FM-001', action: 'New clutch', owner: 'Dana', due: '2026-05-30', status: 'Planned', done: '', notes: '' };
const base = () => saveRow(emptyProject(), typedRow).project;

test('a line is numbered, added, changed and deleted with its actions and links', () => {
  let p = saveRow(base(), { ...typedRow, mode: 'No cap' }).project;
  assert.deepEqual(p.rows.map((r) => r.number), ['FM-001', 'FM-002']);
  assert.equal(p.rows[0].s, 8);
  p = saveRow(p, { ...typedRow, s: '9' }, 'FM-001').project;
  assert.equal(p.rows[0].s, 9);
  p = saveAction(p, typedAction, null, TODAY).project;
  p = saveRecord(p, { title: 'Leaks', lead: '', opened: TODAY, rows: ['FM-002', 'FM-001', 'FM-099'] }, null, TODAY).project;
  assert.deepEqual(p.records[0].rows, ['FM-001', 'FM-002']);
  const less = remove(p, 'rows', 'FM-001');
  assert.deepEqual([less.rows.length, less.actions.length, less.records[0].rows], [1, 0, ['FM-002']]);
  assert.equal(p.rows.length, 2, 'the earlier work is untouched, so undo can bring it back');
});

test('bad ratings get a friendly message', () => {
  for (const [typed, message] of [['', /Choose a rating for severity/], ['0', /whole number from 1 to 10/], ['11', /1 to 10/], ['-3', /1 to 10/], ['high', /1 to 10/], ['7.5', /1 to 10/], ['1e1', /1 to 10/]]) {
    assert.match(saveRow(emptyProject(), { ...typedRow, s: typed }).errors.s, message);
  }
  assert.deepEqual(Object.keys(saveRow(emptyProject(), {}).errors), ['step', 'mode', 'effect', 's', 'cause', 'o', 'd']);
  assert.match(saveRow(emptyProject(), { ...typedRow, mode: 'x'.repeat(161) }).errors.mode, /at most 160/);
});

test('rating again needs a done action and all three ratings', () => {
  let p = base();
  const again = { ...typedRow, rs: '8', ro: '2', rd: '3' };
  assert.match(saveRow(p, again, 'FM-001').errors.rs, /action for this line as done first/);
  assert.match(saveRow(saveAction(p, typedAction, null, TODAY).project, again, 'FM-001').errors.rs, /as done first/, 'a planned action is not enough');
  p = saveAction(p, { ...typedAction, status: 'Done', done: TODAY }, null, TODAY).project;
  assert.deepEqual(Object.keys(saveRow(p, { ...again, rd: '' }, 'FM-001').errors), ['rd']);
  p = saveRow(p, again, 'FM-001').project;
  assert.equal(describe(p)[0].now.rpn, 48);
  p = saveAction(p, typedAction, 'A-001', TODAY).project;
  assert.equal(describe(p)[0].now.rpn, 160, 'back to the first ratings when the action is open again');
});

test('actions: line, status and dates are checked', () => {
  const p = base();
  const wrong = (more) => saveAction(p, { ...typedAction, ...more }, null, TODAY).errors;
  assert.match(wrong({ row: '' }).row, /Choose the PFMEA line/);
  assert.match(wrong({ row: 'FM-009' }).row, /no PFMEA line FM-009/);
  assert.match(wrong({ status: 'Done' }).done, /date it was done/);
  assert.match(wrong({ done: TODAY }).done, /status is Planned/);
  assert.match(wrong({ status: 'Done', done: '2026-05-21' }).done, /future/);
  assert.match(wrong({ due: '2026-02-30' }).due, /isn’t a date/);
  assert.match(wrong({ status: 'Maybe' }).status, /one of/);
  assert.equal(saveAction(p, { ...typedAction, due: '', owner: '' }, null, TODAY).value.due, '');
});

test('8D: heading and steps', () => {
  let p = saveRecord(base(), { title: 'Leaks', lead: 'Kim', opened: '2026-05-10', rows: ['FM-001'] }, null, TODAY).project;
  assert.equal(p.records[0].number, '8D-001');
  assert.match(saveRecord(p, { title: 'x', opened: '2026-05-21' }, null, TODAY).errors.opened, /future/);
  p = saveStep(p, '8D-001', 0, { notes: 'Plan', owner: '', due: '', done: '2026-05-11' }, TODAY).project;
  assert.match(saveRecord(p, { title: 'x', opened: '2026-05-12' }, '8D-001', TODAY).errors.opened, /D0 was signed off before/);
  p = saveRecord(p, { title: 'Leaking', lead: '', opened: '2026-05-09', rows: [] }, '8D-001', TODAY).project;
  assert.equal(p.records[0].steps[0].notes, 'Plan', 'the steps stay');
  p = saveStep(p, '8D-001', 4, { ...stepValues(p.records[0], 4), why1: 'Because', root: 'Clutch', kind: 'Machine' }, TODAY).project;
  assert.deepEqual([p.records[0].whys[0], p.records[0].root, p.records[0].kind], ['Because', 'Clutch', 'Machine']);
  p = saveStep(p, '8D-001', 1, stepValues(p.records[0], 1), TODAY).project;
  assert.equal(p.records[0].root, 'Clutch', 'other steps leave the root cause alone');
  assert.match(saveStep(p, '8D-009', 1, {}, TODAY).errors.full, /no longer here/);
});

test('the next number follows the highest one', () => {
  assert.equal(nextNumber('rows', []), 'FM-001');
  assert.equal(nextNumber('rows', [{ number: 'FM-009' }, { number: 'fm-010' }, { number: 'Old 77' }]), 'FM-011');
});

test('the example passes its own checks, on any day', () => {
  for (const day of [TODAY, '2028-02-29', '2026-12-31', '2027-01-01']) {
    const p = exampleProject(day);
    assert.deepEqual(fromBackup(toBackup(p)), p);
    for (const list of ['actions']) for (const a of p[list]) assert.ok(a.done <= day);
  }
});

test('lines and actions come back from CSV unchanged', () => {
  const p = exampleProject(TODAY);
  p.rows[0].effect = 'Says "no", then:\nnew line; and, commas';
  p.rows[1].cause = '=SUM(A1:A9)';
  p.rows[2].cause = "'=quoted";
  p.actions[0].notes = '-5 degrees\n@home';
  let q = mergeRows(emptyProject(), 'rows', rowsFromCsv('rows', `\uFEFF${rowsToCsv(p)}`), TODAY).project;
  q = mergeRows(q, 'actions', rowsFromCsv('actions', actionsToCsv(p.actions, TODAY)), TODAY).project;
  assert.deepEqual(q.rows, p.rows);
  assert.deepEqual(q.actions, p.actions);
  assert.ok(rowsToCsv(p).includes("'=SUM(A1:A9)"), 'a spreadsheet won’t run it');
});

test('8Ds are saved with one row per step', () => {
  const rows = parse(recordsToCsv(exampleProject(TODAY).records, TODAY));
  assert.equal(rows.length, 1 + 2 * 9);
  assert.ok(rows.every((r) => r.cells.length === rows[0].cells.length));
  assert.match(rows[5].cells.join(), /maintenance list/);
});

test('a CSV goes in whole or not at all', () => {
  const p = base();
  const read = (text) => mergeRows(p, 'rows', rowsFromCsv('rows', text), TODAY);
  const head = 'process_step;failure_mode;effect;severity;cause;occurrence;detection;number\n';
  const ok = read(`${head}Fill;Short;Bad;5;Seal;5;6;\nFill;Over;Bad;4;Pump;4;5;FM-002\nCap;Loose;Leaks;7;Clutch;4;5;fm-001\n`);
  assert.deepEqual([ok.added, ok.changed], [2, 1]);
  assert.deepEqual(ok.project.rows.map((r) => [r.number, r.s]), [['FM-001', 7], ['FM-003', 5], ['FM-002', 4]]);
  const bad = read(`${head}Fill;Short;Bad;5;Seal;5;6;\nFill;Over;Bad;12;Pump;4;5;\n`);
  assert.deepEqual(bad.errors, ['Row 3: The severity rating must be a whole number from 1 to 10.']);
  assert.match(read(`${head}a;b;c;5;d;5;6;X1\na;b;c;5;d;5;6;x1\n`).errors[0], /in the file twice/);
  assert.throws(() => rowsFromCsv('rows', 'a,b\n1,2\n'), /no column called process_step/);
  assert.throws(() => rowsFromCsv('rows', ''), /no rows/);
  assert.throws(() => parse('a,"b\n'), /never closed/);
});

test('damaged backups are refused with a reason', () => {
  const p = JSON.parse(toBackup(exampleProject(TODAY)));
  const broken = (change) => { const q = structuredClone(p); change(q); return () => fromBackup(JSON.stringify(q)); };
  assert.throws(() => fromBackup('{'), /not a PFMEA/);
  assert.throws(broken((q) => { q.app = 'x'; }), /not a PFMEA/);
  assert.throws(broken((q) => { q.version = 2; }), /newer version/);
  assert.throws(broken((q) => { q.rows[0].s = 11; }), /PFMEA line 1.*1 to 10/);
  assert.throws(broken((q) => { q.rows[1].number = 'fm-001'; }), /there twice/);
  assert.throws(broken((q) => { q.actions[0].row = 'FM-999'; }), /no PFMEA line FM-999/);
  assert.throws(broken((q) => { q.records[0].steps.pop(); }), /incomplete/);
  assert.throws(broken((q) => { q.records[0].root = ''; }), /root cause/);
  assert.throws(broken((q) => { q.records[1].steps[8] = { notes: 'x', owner: '', due: '', done: TODAY }; }), /in order/);
  assert.throws(broken((q) => { delete q.records; }), /can’t be read/);
});

test('today is the day on the person’s own calendar', () => {
  // 11:30 PM in Chicago on March 7 is already March 8 in London.
  const code = `import { dateText } from ${JSON.stringify(new URL('../js/dates.js', import.meta.url).href)}; console.log(dateText(new Date('2026-03-08T05:30:00Z')))`;
  for (const [zone, day] of [['America/Chicago', '2026-03-07'], ['UTC', '2026-03-08'], ['Asia/Dhaka', '2026-03-08']]) {
    assert.equal(execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, TZ: zone } }).toString().trim(), day);
  }
  assert.equal(addDays('2028-02-28', 1), '2028-02-29');
  assert.match(dateText(new Date()), /^\d{4}-\d\d-\d\d$/);
});
