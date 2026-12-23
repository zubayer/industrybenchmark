import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { test } from 'node:test';
import { logToCsv, parse, periodsToCsv, rowsFromCsv } from '../js/csv.js';
import { LISTS, emptyProject, finish, fromBackup, isBlank, mergeRows, money, periodsToCheck, readBudget, readItem, readMoney, saveItem, savePeriod, toBackup } from '../js/model.js';
import { exampleProject } from '../js/sample.js';
import { latest, track } from '../js/evm.js';

const TODAY = '2026-12-23';
const rfi = (more) => ({ number: 'RFI-001', title: 'Wall', sent: '2026-12-01', due: '2026-12-10', status: 'Open', closed: '', ball: '', notes: '', ...more });
const change = (more) => ({ ...rfi({ number: 'CO-001', status: 'Pending' }), cost: '', days: '', ...more });
const errors = (list, raw) => readItem(list, raw, TODAY).errors;
const withBudget = (more) => ({ ...emptyProject(), budget: 100_000, ...more });
const period = (date, pv, ev = '', ac = '', fell = false) => ({ date, pv, ev, ac, fell });

test('amounts can be typed the usual ways', () => {
  const read = (text) => readMoney(text, 'Cost', { negative: true });
  assert.deepEqual(['1250', '$1,250.50', '-500', '−$500', '(1,000)', ' 0 ', '.5'].map((t) => read(t).value), [1250, 1250.5, -500, -500, -1000, 0, 0.5]);
  for (const bad of ['', 'abc', '1,25', '1.2.3', '(5', '-(5)', '1e5', '5%', 'NaN', '$', '2000000000000']) assert.ok(read(bad).error, bad);
  assert.match(readMoney('-1', 'Actual cost').error, /can’t be negative/);
  assert.match(readBudget('0').error, /more than 0/);
  assert.deepEqual([money(-1234.5), money(0), money(1e6)], ['−$1,234.50', '$0', '$1,000,000']);
});

test('a mistake in a form gets a plain message and no saved item', () => {
  assert.deepEqual(errors('rfis', rfi()), {});
  assert.match(errors('rfis', rfi({ title: '  ' })).title, /blank/);
  assert.match(errors('rfis', rfi({ sent: '' })).sent, /blank/);
  assert.match(errors('rfis', rfi({ sent: '2026-02-30' })).sent, /isn’t a date/);
  assert.match(errors('rfis', rfi({ due: '2026-11-30' })).due, /before the date sent/);
  assert.match(errors('rfis', rfi({ sent: '2026-12-24', due: '' })).sent, /future/);
  assert.match(errors('rfis', rfi({ status: 'Closed' })).closed, /blank/);
  assert.match(errors('rfis', rfi({ status: 'Closed', closed: '2026-12-24' })).closed, /future/);
  assert.match(errors('rfis', rfi({ status: 'Closed', closed: '2026-11-01' })).closed, /before the date sent/);
  assert.match(errors('rfis', rfi({ closed: '2026-12-02' })).closed, /its status is Open/);
  assert.match(errors('rfis', rfi({ status: 'Lost' })).status, /must be one of/);
  assert.match(errors('changes', change({ cost: 'lots' })).cost, /must be an amount/);
  assert.match(errors('changes', change({ days: '1.5' })).days, /whole number/);
  assert.equal(readItem('rfis', rfi({ title: 'x'.repeat(121) })).item, null);
  assert.equal(readItem('rfis', null).item, null);
});

test('a pending change may wait for its price, an approved one may not', () => {
  assert.equal(readItem('changes', change()).item.cost, null);
  const project = { ...withBudget(), changes: [readItem('changes', change()).item] };
  assert.deepEqual(Object.keys(finish(project, 'changes', 'CO-001', TODAY).errors), ['cost', 'days']);
  project.changes = [readItem('changes', change({ cost: '-250', days: '0' })).item];
  const { item } = finish(project, 'changes', 'CO-001', TODAY);
  assert.deepEqual([item.status, item.closed, item.cost, item.days], ['Approved', TODAY, -250, 0]);
});

test('items are added and changed, and a number is used once', () => {
  let { project } = saveItem(emptyProject(), 'rfis', rfi(), null, TODAY);
  assert.match(saveItem(project, 'rfis', rfi({ number: 'rfi-001' }), null, TODAY).errors.number, /already in this log/);
  ({ project } = saveItem(project, 'rfis', rfi({ number: 'RFI-002' }), null, TODAY));
  ({ project } = saveItem(project, 'rfis', rfi({ number: 'RFI-007', title: 'Door' }), 'RFI-001', TODAY));
  assert.deepEqual(project.rfis.map((i) => i.number), ['RFI-007', 'RFI-002']);
  assert.ok(saveItem(project, 'rfis', rfi({ number: 'RFI-002' }), 'RFI-007', TODAY).errors);
});

test('one period’s amount typed in place of a running total is caught', () => {
  let { project } = savePeriod(withBudget(), period('2026-10-31', '30000', '25000', '26000'), null, TODAY);
  const wrong = savePeriod(project, period('2026-11-30', '20000', '15000', '19000'), null, TODAY);
  assert.deepEqual(Object.keys(wrong.errors).sort(), ['ac', 'ev', 'pv']);
  assert.match(wrong.errors.pv, /less than the \$30,000 of the period before\. Enter the total since the project began/);
  assert.equal(wrong.fell, true);
  assert.ok(savePeriod(project, period('2026-11-30', '30000', '24000', '26000', true), null, TODAY).project, 'a real correction can be confirmed');
  ({ project } = savePeriod(project, period('2026-11-30', '50000', '40000', '45000'), null, TODAY));
  assert.equal(latest(track(project.budget, project.changes, project.periods)).results.eac, 112_500);
  const early = savePeriod(project, period('2026-09-30', '31000', '1', '1'), null, TODAY);
  assert.match(early.errors.pv, /more than the total of \$30,000 already entered for 2026-10-31/);
  assert.equal(early.fell, false);
  const corrected = savePeriod(project, period('2026-11-30', '29000', '24000', '45000', true), '2026-11-30', TODAY).project;
  assert.ok(savePeriod(corrected, period('2026-10-31', '31000', '25000', '26000'), '2026-10-31', TODAY).project, 'a total before a confirmed correction may be higher');
});

test('other periods that can’t be right are refused', () => {
  const tried = (p, project = withBudget()) => savePeriod(project, p, null, TODAY).errors;
  assert.match(tried(period('2026-11-30', '100001', '1', '1')).pv, /can’t be more than the whole budget/);
  assert.match(tried(period('2026-11-30', '1', '100001', '1')).ev, /can’t be more than the whole budget/);
  assert.match(tried(period('2026-11-30', '1', '1')).ac, /Fill in both EV and AC, or leave both blank/);
  assert.match(tried(period('2026-11-30', '1', '-1', '1')).ev, /negative/);
  assert.match(tried(period('2026-11-30', 'x', '1', '1')).pv, /must be an amount/);
  assert.match(tried(period('2027-01-31', '1', '1', '1')).date, /future/);
  assert.equal(tried(period('2027-01-31', '1')), undefined, 'a planned period may be in the future');
  assert.match(tried(period('', '1')).date, /blank/);
  assert.match(tried(period('2026-11-30', '1'), emptyProject()).date, /original budget first/);
  assert.equal(tried(period('2026-11-30', '99999', '1', '250000')), undefined, 'cost may pass the budget');
  const { project } = savePeriod(withBudget(), period('2026-11-30', '90000', '90000', '1'), null, TODAY);
  assert.match(tried(period('2026-11-30', '1', '1', '1'), project).date, /already in the table/);
  assert.deepEqual(periodsToCheck(project), []);
  assert.match(periodsToCheck({ ...project, budget: 80_000 })[0].text, /whole budget on that date, \$80,000/);
});

const messy = () => {
  const project = exampleProject(TODAY);
  project.rfis[0] = { ...project.rfis[0], title: 'A "quoted", comma; title', notes: 'Line one\nline two, with a comma' };
  project.rfis[1] = { ...project.rfis[1], title: '=SUM(A1)', ball: '@owner', notes: "'=already marked" };
  project.punch[0] = { ...project.punch[0], number: '-7', location: "O'Hara room", photo: '+1 more' };
  return project;
};

test('every table comes back from CSV as it was', () => {
  const project = messy();
  for (const list of LISTS) {
    const csv = `\uFEFF${logToCsv(list, project[list], TODAY)}`;
    for (const start of [{ ...project, [list]: [] }, project]) {
      const back = mergeRows(start, list, rowsFromCsv(list, csv), TODAY);
      assert.deepEqual(back.errors, undefined);
      assert.deepEqual(back.project[list], project[list]);
      assert.equal(back.changed, start[list].length);
    }
  }
  const back = mergeRows({ ...project, periods: [] }, 'periods', rowsFromCsv('periods', periodsToCsv(project)), TODAY);
  assert.deepEqual(back.project.periods, project.periods);
});

test('text that looks like a formula can’t run in a spreadsheet', () => {
  for (const { cells } of parse(logToCsv('rfis', messy().rfis, TODAY))) for (const cell of cells) assert.doesNotMatch(cell, /^[=+\-@]/);
  assert.match(logToCsv('changes', [{ number: 'CO-1', title: 'x', cost: -500, days: -2, sent: '2026-12-01', due: '', status: 'Pending', closed: '', ball: '', notes: '' }], TODAY), /,-500,-2,/, 'amounts stay numbers');
});

test('a file from a spreadsheet can use US dates, dollar signs, semicolons and another column order', () => {
  const rows = rowsFromCsv('changes', 'Title;Number;Status;Date sent;Closed date;Cost change;Days change;Extra\nPump;CO-9;approved;12/1/2026;12/5/2026;"$1,200.50";3;x\n');
  const { project } = mergeRows(emptyProject(), 'changes', rows, TODAY);
  assert.deepEqual(project.changes[0], { number: 'CO-9', title: 'Pump', cost: 1200.5, days: 3, sent: '2026-12-01', due: '', status: 'Approved', closed: '2026-12-05', ball: '', notes: '' });
});

test('a file with a mistake changes nothing and names the row', () => {
  const project = withBudget();
  const tried = (list, text) => mergeRows(project, list, rowsFromCsv(list, text), TODAY).errors;
  assert.deepEqual(tried('punch', 'number,title,status\n1,Paint,Open\n\n2,,Open\n1,Again,Open\n'), ['Row 4: Title is blank.', 'Row 5: 1 is in the file twice.'].map((t) => t.replace('Title', 'Item')));
  assert.match(tried('periods', 'status_date,pv_total,ev_total,ac_total\n2026-10-31,30000,1,1\n2026-11-30,20000,1,1\n')[0], /2026-11-30: Planned value.*Enter the total since/);
  assert.throws(() => rowsFromCsv('rfis', 'a,b\n1,2'), /no column called number or title/);
  assert.throws(() => rowsFromCsv('rfis', 'number,title,status,date_sent\n'), /no rows/);
  assert.throws(() => rowsFromCsv('rfis', 'number\n"open'), /never closed/);
});

test('a column missing from a file keeps what the project has', () => {
  const project = { ...emptyProject(), rfis: [readItem('rfis', rfi({ notes: 'Keep me' })).item] };
  const back = mergeRows(project, 'rfis', rowsFromCsv('rfis', 'number,title,status,date_sent\nrfi-001,New title,Open,2026-12-01\n'), TODAY);
  assert.deepEqual([back.project.rfis[0].title, back.project.rfis[0].notes, back.changed, back.added], ['New title', 'Keep me', 1, 0]);
});

test('a backup brings everything back, and a damaged one is refused', () => {
  const project = messy();
  assert.deepEqual(fromBackup(toBackup(project)), project);
  assert.deepEqual(fromBackup(toBackup(emptyProject())), emptyProject());
  assert.ok(isBlank(emptyProject()) && !isBlank(project));
  const damaged = (edit) => { const copy = JSON.parse(toBackup(project)); edit(copy); return () => fromBackup(JSON.stringify(copy)); };
  assert.throws(() => fromBackup('nonsense'), /not a Project Controls Tracker backup/);
  assert.throws(damaged((c) => { c.app = 'other'; }), /not a Project Controls Tracker backup/);
  assert.throws(damaged((c) => { c.version = 2; }), /newer version/);
  assert.throws(damaged((c) => { c.budget = -1; }), /budget can’t be read/);
  assert.throws(damaged((c) => { delete c.punch; }), /punch list items.*can’t be read/);
  assert.throws(damaged((c) => { c.rfis[2].sent = 'x'; }), /RFI 3 can’t be read/);
  assert.throws(damaged((c) => { c.rfis[1].number = c.rfis[0].number; }), /there twice/);
  assert.throws(damaged((c) => { c.budget = null; }), /earned value table/);
  assert.equal(damaged((c) => { c.rfis[0].extra = '<b>'; })().rfis[0].extra, undefined);
});

test('the example is valid on any day it is opened', () => {
  for (const today of ['2026-01-01', '2026-02-28', '2026-03-01', '2026-12-23', '2026-12-31', '2028-02-29', '2028-03-31']) {
    const project = exampleProject(today);
    for (const list of LISTS) for (const item of project[list]) assert.deepEqual(readItem(list, item, today).errors, {}, `${today} ${item.number}`);
    let copy = { ...project, periods: [] };
    for (const p of project.periods) { const saved = savePeriod(copy, p, null, today); assert.deepEqual(saved.errors, undefined, today); copy = saved.project; }
    assert.deepEqual(copy.periods, project.periods);
  }
});

test('the page only uses files of its own', () => {
  const root = new URL('../', import.meta.url);
  const html = readFileSync(new URL('index.html', root), 'utf8');
  const code = [html, readFileSync(new URL('css/styles.css', root), 'utf8'), ...readdirSync(new URL('js/', root)).map((f) => readFileSync(new URL(`js/${f}`, root), 'utf8'))].join('\n');
  assert.match(html, /default-src 'none'/);
  assert.doesNotMatch(code, /fetch\(|XMLHttpRequest|sendBeacon|WebSocket|innerHTML|insertAdjacentHTML|@import/);
  for (const [, file] of html.matchAll(/<(?:link|script)[^>]*(?:href|src)="([^":]+)"/g)) readFileSync(new URL(file, root));
});
