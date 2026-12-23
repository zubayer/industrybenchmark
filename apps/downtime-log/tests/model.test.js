import assert from 'node:assert/strict';
import { test } from 'node:test';
import { shiftsToCsv, stopsToCsv } from '../js/csv.js';
import { addItem, changeItem, draftFrom, emptyLog, fromBackup, isBlank, newDraft, readNumber, readShift, removeItem, saveDraft, shiftDate, toBackup } from '../js/model.js';
import { measure, tooFast } from '../js/oee.js';
import { exampleEntries } from '../js/sample.js';

const NOW = new Date(2026, 11, 23, 16, 30);
const timed = (start, end, reason = 'Jam', kind = 'unplanned') => ({ reason, kind, start, end });
const form = (changes = {}) => ({ date: '2026-12-23', machine: 'Machine 1', shift: 'Day', shiftStart: '07:00', minutes: '480', idealSeconds: '30', total: '700', good: '665', stops: [], ...changes });
const errorOf = (changes) => readShift(form(changes)).errors;
const logWith = (...drafts) => drafts.reduce((log, draft) => ({ ...log, entries: saveDraft({ ...log, draft }, NOW).entries }), emptyLog());

test('blank, negative and text inputs get a message and no entry', () => {
  for (const field of ['minutes', 'idealSeconds', 'total', 'good']) {
    for (const bad of ['', '  ', '-5', 'abc', '1.2.3', 'NaN', 'Infinity', '1e3', '12,34']) {
      const { entry, errors } = readShift(form({ [field]: bad }));
      assert.equal(entry, null, `${field}: ${bad}`);
      assert.match(errors[field], /blank|must be|can’t be negative|at least/);
    }
  }
  assert.match(errorOf({ total: '10.5' }).total, /whole/);
  assert.match(errorOf({ minutes: '0' }).minutes, /at least 1/);
  assert.match(errorOf({ minutes: '1441' }).minutes, /at most 1,440/);
  assert.match(errorOf({ good: '701' }).good, /more good parts/);
  assert.match(errorOf({ date: '2026-02-30' }).date, /date/);
  assert.equal(readNumber('19,271', { whole: true }).value, 19271);
});

test('stops by clock time, also across midnight', () => {
  const { entry } = readShift(form({ shift: 'Night', shiftStart: '23:00', stops: [timed('23:50', '00:20'), timed('06:30', '07:00'), timed('23:00', '23:10')] }));
  assert.deepEqual(entry.stops.map((s) => s.minutes), [30, 30, 10]);
});

test('stops outside the shift, overlapping, too long or still open are refused', () => {
  assert.match(errorOf({ stops: [timed('14:50', '15:10')] }).stops, /outside the Day shift \(7:00 AM to 3:00 PM\)/);
  assert.match(errorOf({ stops: [timed('06:50', '07:10')] }).stops, /outside/);
  assert.match(errorOf({ stops: [timed('10:00', '10:30'), timed('09:00', '10:01')] }).stops, /overlap: Jam, 9:00 AM to 10:01 AM, and Jam, 10:00 AM to 10:30 AM/);
  assert.deepEqual(errorOf({ stops: [timed('10:00', '10:30'), timed('10:30', '10:40')] }), {});
  assert.match(errorOf({ stops: [{ reason: 'Jam', kind: 'unplanned', minutes: '300' }, { reason: 'Jam', kind: 'unplanned', minutes: '181' }] }).stops, /481 minutes/);
  assert.match(errorOf({ stops: [timed('10:00', '')] }).stops, /10:00 AM is still open/);
  assert.match(errorOf({ stops: [timed('10:00', '10:00')] }).stops, /same minute/);
  assert.match(errorOf({ stops: [{ reason: 'Break', kind: 'schedule', minutes: '480' }] }).stops, /not scheduled at all/);
});

test('after midnight a night shift still belongs to the day before', () => {
  const night = { start: '23:00', minutes: 480 };
  assert.equal(shiftDate(night, new Date(2026, 11, 24, 2, 0)), '2026-12-23');
  assert.equal(shiftDate(night, new Date(2026, 11, 24, 7, 0)), '2026-12-24');
  assert.equal(shiftDate(night, new Date(2026, 11, 23, 23, 30)), '2026-12-23');
  assert.equal(shiftDate({ start: '07:00', minutes: 480 }, new Date(2026, 11, 23, 0, 30)), '2026-12-23');
  assert.equal(shiftDate(night, new Date(2027, 0, 1, 1, 0)), '2026-12-31');
});

test('saving: newest first, no doubles, no future dates, and edits replace', () => {
  let log = logWith(form({ date: '2026-12-21' }), form(), form({ date: '2026-12-22' }));
  assert.deepEqual(log.entries.map((e) => e.date), ['2026-12-23', '2026-12-22', '2026-12-21']);
  assert.match(saveDraft({ ...log, draft: form() }, NOW).errors.date, /already logged/);
  assert.match(saveDraft({ ...log, draft: form({ date: '2026-12-24' }) }, NOW).errors.date, /future/);
  const draft = { ...draftFrom(log.entries[1]), good: '600' };
  const { entries } = saveDraft({ ...log, draft }, NOW);
  assert.deepEqual(entries.map((e) => e.good), [665, 600, 665]);
  assert.match(saveDraft({ ...log, draft: { ...draft, date: '2026-12-21' } }, NOW).errors.date, /already logged/);
});

test('a fresh form is blank, and typing makes it not blank', () => {
  const draft = newDraft(emptyLog(), NOW);
  assert.equal(draft.date, '2026-12-23');
  assert.ok(isBlank(draft));
  for (const typed of [{ total: '5' }, { touched: true }, { stops: [timed('10:00', '')] }]) assert.equal(isBlank({ ...draft, ...typed }), false);
});

test('setup: a new name reaches logged shifts, other changes do not', () => {
  const log = { ...logWith(form({ stops: [{ reason: 'Jam', kind: 'unplanned', minutes: '5' }] })), draft: form({ stops: [timed('09:00', '')] }) };
  const machine = changeItem(log, 'machines', 0, 'name', '  Press   4 ').log;
  assert.deepEqual([machine.machines[0].name, machine.entries[0].machine, machine.draft.machine], ['Press 4', 'Press 4', 'Press 4']);
  const jam = log.reasons.findIndex((r) => r.name === 'Jam');
  const reason = changeItem(log, 'reasons', jam, 'name', 'Blocked chute').log;
  assert.deepEqual([reason.entries[0].stops[0].reason, reason.draft.stops[0].reason], ['Blocked chute', 'Blocked chute']);
  assert.equal(changeItem(log, 'machines', 0, 'idealSeconds', '12').log.entries[0].idealSeconds, 30);
  assert.equal(changeItem(log, 'reasons', jam, 'kind', 'breakdown').log.entries[0].stops[0].kind, 'unplanned');
  assert.match(changeItem(log, 'reasons', jam, 'name', 'breakdown').error, /already has this name/);
  assert.match(changeItem(log, 'machines', 0, 'idealSeconds', '0').error, /at least/);
  assert.match(removeItem(log, 'machines', 0).error, /at least one/);
  // A machine taken off the list keeps its name in the log, so a new one can't take it.
  const two = addItem(log, 'machines').log;
  const gone = removeItem(two, 'machines', 0).log;
  assert.match(changeItem(gone, 'machines', 0, 'name', 'machine 1').error, /already has this name/);
});

test('backup and restore bring everything back', () => {
  const log = { ...emptyLog(), entries: exampleEntries(NOW), draft: { ...newDraft(emptyLog(), NOW), total: '12', touched: true, stops: [{ ...timed('09:00', '', '', ''), minutes: 0, since: 5 }] } };
  assert.deepEqual(fromBackup(toBackup(log)), log);
});

test('a damaged or foreign file is refused with a reason', () => {
  const good = JSON.parse(toBackup(logWith(form())));
  const refuse = (change, message) => assert.throws(() => fromBackup(JSON.stringify(change(structuredClone(good)))), message);
  assert.throws(() => fromBackup('hello'), /not a Downtime Log backup/);
  assert.throws(() => fromBackup('null'), /not a Downtime Log backup/);
  refuse(() => [], /not a Downtime Log backup/);
  refuse((b) => ({ ...b, version: 2 }), /newer version/);
  refuse((b) => ({ ...b, machines: [] }), /machines/);
  refuse((b) => { b.reasons[1].kind = 'toString'; return b; }, /reason 2/);
  refuse((b) => { b.entries[0].good = 9999; return b; }, /shift 1 can’t be read. There can’t be more good parts/);
  refuse((b) => { b.entries.push(b.entries[0]); return b; }, /twice/);
  refuse((b) => { b.entries[0] = null; return b; }, /shift 1/);
});

test('the example: 2 machines, 10 shifts, plausible, all before today', () => {
  const entries = exampleEntries(NOW);
  assert.equal(new Set(entries.map((e) => e.machine)).size, 2);
  assert.equal(new Set(entries.map((e) => `${e.date} ${e.shift}`)).size, 10);
  for (const e of entries) {
    assert.deepEqual(readShift(e).entry, e);
    assert.equal(tooFast(measure(e)), false);
    assert.ok(e.date < '2026-12-23');
  }
});

test('CSV: one row per shift and per stop, quoted, and no live formulas', () => {
  const log = logWith(form({ machine: 'Mill, "big"', stops: [timed('09:00', '09:30', '=1+1'), { reason: 'Break', kind: 'schedule', minutes: '30' }] }), form({ date: '2026-12-22', total: '0', good: '0' }));
  const shifts = shiftsToCsv(log.entries).split('\r\n');
  assert.equal(shifts.length, 4);
  assert.equal(shifts[1], '"2026-12-23 Day Mill, ""big""",2026-12-23,Day,"Mill, ""big""",480,30,450,30,420,30,700,665,0,0,0.933333,0.833333,0.95,0.738889,no');
  assert.equal(shifts[2], '2026-12-22 Day Machine 1,2026-12-22,Day,Machine 1,480,0,480,0,480,30,0,0,0,0,1,0,,0,no');
  const stops = stopsToCsv(log.entries).split('\r\n');
  assert.equal(stops.length, 4);
  assert.match(stops[1], /,'=1\+1,unplanned,09:00,09:30,30$/);
  assert.match(stops[2], /,Break,schedule,,,30$/);
});
