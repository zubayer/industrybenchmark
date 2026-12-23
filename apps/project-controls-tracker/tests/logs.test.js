import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { addDays, dateText, daysBetween, isDate, monthEnd, readDate } from '../js/dates.js';
import { changeTotals, choose, count, daysLate, daysOpen, inOrder, isOverdue, nextNumber, overdueItems, waitingOn } from '../js/logs.js';

const rfi = (more) => ({ number: 'RFI-001', title: 'Wall', sent: '2026-02-20', due: '2026-02-28', status: 'Open', closed: '', ball: 'Architect', notes: '', ...more });

test('an item is overdue from the day after its due date, and only while open', () => {
  assert.equal(isOverdue('rfis', rfi(), '2026-02-28'), false);
  assert.equal(isOverdue('rfis', rfi(), '2026-03-01'), true);
  assert.equal(daysLate('rfis', rfi(), '2026-03-01'), 1);
  assert.equal(isOverdue('rfis', rfi({ status: 'Answered', closed: '2026-03-05' }), '2026-03-10'), false);
  assert.equal(isOverdue('rfis', rfi({ due: '' }), '2030-01-01'), false);
  assert.equal(isOverdue('submittals', rfi({ status: 'Revise and resubmit' }), '2026-03-01'), true);
});

test('days open stop at the answer, across month ends, leap days and clock changes', () => {
  assert.equal(daysOpen('rfis', rfi(), '2026-03-01'), 9);
  assert.equal(daysOpen('rfis', rfi({ status: 'Closed', closed: '2026-02-25' }), '2026-06-01'), 5);
  assert.equal(daysOpen('rfis', rfi({ sent: '2026-03-01' }), '2026-03-01'), 0);
  assert.equal(daysBetween('2028-02-28', '2028-03-01'), 2);
  assert.equal(daysBetween('2026-12-31', '2027-01-01'), 1);
  assert.equal(daysBetween('2026-03-07', '2026-03-09'), 2); // US clocks change on March 8
  assert.equal(daysBetween('2026-10-31', '2026-11-02'), 2); // and on November 1
  assert.deepEqual([addDays('2026-12-31', 1), monthEnd('2028-01-31', 1), monthEnd('2026-01-15', -1)], ['2027-01-01', '2028-02-29', '2025-12-31']);
});

test('today is the person’s own day, just before and after midnight, in any time zone', () => {
  const url = new URL('../js/dates.js', import.meta.url).href;
  const code = `import { dateText } from ${JSON.stringify(url)}; console.log(dateText(new Date(2026, 11, 31, 23, 59, 59)), dateText(new Date(2027, 0, 1, 0, 0, 1)), dateText(new Date(Date.UTC(2026, 11, 31, 23, 30))));`;
  const run = (TZ) => execFileSync(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, TZ } }).toString().trim();
  assert.equal(run('America/Chicago'), '2026-12-31 2027-01-01 2026-12-31');
  assert.equal(run('Asia/Dhaka'), '2026-12-31 2027-01-01 2027-01-01');
  assert.equal(run('Pacific/Kiritimati'), '2026-12-31 2027-01-01 2027-01-01');
  assert.equal(dateText(new Date(2026, 0, 5)), '2026-01-05');
});

test('dates that don’t exist are refused', () => {
  assert.deepEqual(['2026-02-29', '2026-13-01', '0026-01-01', '', null, '2026-2-3'].map(isDate), [false, false, false, false, false, false]);
  assert.deepEqual(['3/1/2026', '12/31/2026', '2026-03-01', '13/1/2026', '3/1/26', 'soon'].map(readDate), ['2026-03-01', '2026-12-31', '2026-03-01', null, null, null]);
});

test('filters, order and counts', () => {
  const items = [
    rfi({ number: 'RFI-10' }), rfi({ number: 'RFI-9' }), rfi({ number: 'RFI-3', due: '' }), rfi({ number: 'RFI-4', due: '2026-02-21' }),
    rfi({ number: 'RFI-1', status: 'Closed', closed: '2026-02-24' }), rfi({ number: 'RFI-2', status: 'Answered', closed: '2026-02-26' }),
  ];
  const numbers = (list) => list.map((i) => i.number.slice(4)).join(' ');
  assert.equal(numbers(inOrder('rfis', items)), '4 9 10 3 2 1');
  assert.equal(numbers(choose('rfis', items, 'open', '2026-02-25')), '10 9 3 4');
  assert.equal(numbers(choose('rfis', items, 'overdue', '2026-02-25')), '4');
  assert.equal(numbers(choose('rfis', items, '=Closed', '2026-02-25')), '1');
  assert.equal(choose('rfis', items, '', '2026-02-25').length, 6);
  assert.deepEqual(count('rfis', items, '2026-02-25'), { total: 6, open: 4, overdue: 1, average: 5 });
  assert.deepEqual(count('punch', [{ status: 'Closed' }, { status: 'Ready to check' }], '2026-02-25'), { total: 2, open: 1, overdue: 0, average: null });
});

test('the next number follows the highest one', () => {
  assert.equal(nextNumber('rfis', []), 'RFI-001');
  assert.equal(nextNumber('rfis', [{ number: 'RFI-009' }, { number: 'RFI-002' }, { number: 'draft' }]), 'RFI-010');
  assert.equal(nextNumber('changes', [{ number: 'PCO 99' }]), 'PCO 100');
});

test('change totals keep pending changes and missing prices apart', () => {
  const totals = changeTotals([
    { status: 'Approved', cost: 0.1, days: 2 }, { status: 'Approved', cost: 0.2, days: -1 },
    { status: 'Pending', cost: 500, days: 3 }, { status: 'Pending', cost: null, days: null }, { status: 'Rejected', cost: 9, days: 9 },
  ]);
  assert.deepEqual(totals.Approved, { count: 2, cost: 0.3, days: 1, unpriced: 0 });
  assert.deepEqual(totals.Pending, { count: 2, cost: 500, days: 3, unpriced: 1 });
  assert.deepEqual(totals.Rejected, { count: 1, cost: 9, days: 9, unpriced: 0 });
});

test('open work is grouped by who has to act', () => {
  const project = { rfis: [rfi(), rfi({ number: 'RFI-002', ball: 'architect', due: '' }), rfi({ number: 'RFI-003', status: 'Closed', closed: '2026-02-21' })], submittals: [], changes: [{ ...rfi({ status: 'Pending', ball: '' }), cost: null, days: null }] };
  assert.deepEqual(waitingOn(project, '2026-03-02'), [{ name: 'Architect', open: 2, overdue: 1 }, { name: 'Nobody named', open: 1, overdue: 1 }]);
  assert.deepEqual(overdueItems(project, '2026-03-02').map((o) => [o.list, o.late]), [['rfis', 2], ['changes', 2]]);
});

test('150 random projects agree with a separate calculation in Python', () => {
  const cases = JSON.parse(readFileSync(new URL('./reference/reference.json', import.meta.url)));
  let compared = 0;
  for (const { today, project, expected } of cases) {
    for (const [list, results] of Object.entries(expected.items)) {
      results.forEach((want, i) => {
        const item = project[list][i];
        assert.deepEqual({ open: choose(list, [item], 'open', today).length === 1, days: daysOpen(list, item, today), late: daysLate(list, item, today) }, want, `${today} ${JSON.stringify(item)}`);
        compared += 1;
      });
    }
    assert.deepEqual(changeTotals(project.changes), expected.changes);
  }
  assert.ok(compared > 1500, String(compared));
});
