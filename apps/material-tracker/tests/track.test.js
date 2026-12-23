import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { addDays } from '../js/dates.js';
import { ORDERS, bySupplier, byStatus, daysFromPromise, daysLate, isDueSoon, isOnTime, isOverdue, summarize, toChase } from '../js/track.js';

const line = (more) => ({ po: '1', line: 1, item: 'x', supplier: 'S', quantity: 1, part: null, ordered: '', promised: '', actual: '', status: 'Ordered', owner: false, notes: '', ...more });
const came = (promised, actual, more) => line({ promised, actual, status: 'Received', ...more });
const TODAY = '2026-05-20';

test('worked example: 3 of 4 on time is 75%, and 2 days over 4 lines is 0.5', () => {
  const lines = [came('2026-05-04', '2026-05-04'), came('2026-05-06', '2026-05-05'), came('2026-05-08', '2026-05-08'), came('2026-05-11', '2026-05-13')];
  const r = summarize(lines, TODAY);
  assert.deepEqual([r.share, r.average, r.averageWhenLate, r.onTime, r.counted], [0.75, 0.5, 2, 3, 4]);
  // A fifth line that never came makes it 3 of 5, not 75%.
  const worse = summarize([...lines, line({ promised: '2026-05-18' })], TODAY);
  assert.deepEqual([worse.share, worse.arrivedShare, worse.average, worse.overdue], [0.6, 0.75, 0.8, 1]);
});

test('a line due today is not late until tomorrow', () => {
  for (const status of ['Ordered', 'Shipped', 'Partial']) {
    const l = line({ promised: TODAY, status });
    assert.deepEqual([isOverdue(l, TODAY), daysLate(l, TODAY), summarize([l], TODAY).counted], [false, 0, 0]);
    const tomorrow = addDays(TODAY, 1);
    assert.deepEqual([isOverdue(l, tomorrow), daysLate(l, tomorrow), summarize([l], tomorrow).share], [true, 1, 0]);
  }
});

test('early is 0 days late, and does not make up for a late line', () => {
  const early = came('2026-05-10', '2026-05-01');
  assert.deepEqual([daysFromPromise(early, TODAY), daysLate(early, TODAY), isOnTime(early, TODAY)], [-9, 0, true]);
  assert.equal(summarize([early, came('2026-05-10', '2026-05-13')], TODAY).average, 1.5);
});

test('due soon is today and the six days after it', () => {
  const days = [-1, 0, 1, 6, 7].map((n) => isDueSoon(line({ promised: addDays(TODAY, n) }), TODAY));
  assert.deepEqual(days, [false, true, true, true, false]);
  assert.equal(isDueSoon(came(TODAY, TODAY), TODAY), false, 'it is already here');
});

test('without a promised date a line is never late, never on time and never counted', () => {
  const lines = [line({}), came('', '2026-05-01')];
  assert.deepEqual(summarize(lines, TODAY), { lines: 2, counted: 0, onTime: 0, late: 0, overdue: 0, share: null, arrivedShare: null, average: null, averageWhenLate: null });
  assert.deepEqual(toChase(lines, TODAY).undated, [lines[0]]);
});

test('the default order puts open lines first, and those without a promised date after the others', () => {
  const lines = [came('2026-05-01', '2026-05-01', { po: 'a' }), line({ po: 'b' }), line({ po: 'c10', promised: '2026-06-01' }), line({ po: 'c9', promised: '2026-06-01' }), line({ po: 'd', promised: '2026-05-30' })];
  assert.deepEqual([...lines].sort(ORDERS.open.sort).map((l) => l.po), ['d', 'c9', 'c10', 'b', 'a']);
});

test('a leap day and a clock change are one day each', () => {
  assert.equal(daysLate(came('2028-02-28', '2028-03-01'), '2028-04-01'), 2);
  assert.equal(daysLate(came('2026-03-07', '2026-03-09'), '2026-04-01'), 2);
  assert.equal(daysLate(came('2025-12-31', '2026-01-01'), '2026-04-01'), 1);
});

test('published example: a supplier delivery measure as of March 10, 2026', () => {
  // https://www.m365.fm/community/library/mirko-p-supplier-on-time-delivery-and-otif-in-dax-with-explicit-due-/
  const day = (n) => `2026-03-${String(n).padStart(2, '0')}`;
  const today = day(10);
  const open = (supplier, promised) => line({ supplier, promised: day(promised) });
  const lines = [
    came(day(2), day(2), { supplier: 'S1' }), came(day(3), day(5), { supplier: 'S1' }), open('S1', 9), open('S1', 10),
    came(day(4), day(4), { supplier: 'S2' }), came(day(6), day(5), { supplier: 'S2' }), came(day(7), day(8), { supplier: 'S2' }), came(day(9), day(9), { supplier: 'S2' }), open('S2', 12),
  ];
  const r = summarize(lines, today);
  assert.deepEqual([r.onTime, r.counted, r.overdue], [4, 7, 1]);
  assert.deepEqual(bySupplier(lines, today).map((s) => [s.supplier, s.onTime, s.counted]), [['S1', 1, 3], ['S2', 3, 4]]);
  // Its line 6 came with 150 of 200. As a partial delivery here, it is a miss, which gives its "on time in full" result.
  const inFull = summarize(lines.with(4, line({ supplier: 'S2', promised: day(4), status: 'Partial', part: 150, quantity: 200 })), today);
  assert.deepEqual([inFull.onTime, inFull.counted], [3, 7]);
  // Its line 5 came 12 days early. The article waits for the promised day to pass. This tool counts it at once.
  assert.deepEqual([summarize([...lines, came(day(20), day(8))], today).onTime, summarize([...lines, came(day(20), day(8))], today).counted], [5, 8]);
});

test('published example: TL 9000 on-time delivery to the promised date', () => {
  // https://www.tl9000.org/handbooks/documents/meas-ex-5-4.pdf, without its two February lines
  const rows = [['03-10', '03-10'], ['03-13', '03-13'], ['03-17', '03-18'], ['03-20', '03-22'], ['03-22', '03-25'], ['03-29', '03-29'], ['03-30', '03-30'], ['03-25', '03-25'], ['03-15', '03-10']];
  const lines = rows.map(([p, a]) => came(`2026-${p}`, `2026-${a}`));
  assert.deepEqual([summarize(lines, '2026-04-01').onTime, summarize(lines, '2026-04-01').counted], [6, 9]);
  // Its tenth line came 5 days early without the customer's consent. TL 9000 calls that a miss (6 of 10). Early is on time here.
  const early = summarize([...lines, came('2026-03-10', '2026-03-05')], '2026-04-01');
  assert.deepEqual([early.onTime, early.counted], [7, 10]);
});

test('published example: 5 of 8 orders on time is 62.5%, not 5 of the 6 that came', () => {
  // https://www.17track.net/en/blog/how-to-calculate-on-time-delivery-by-promised-week
  const lines = [...Array(5).fill(came('2026-03-06', '2026-03-06')), came('2026-03-06', '2026-03-07'), line({ promised: '2026-03-06' }), line({ promised: '2026-03-06', status: 'Shipped' })];
  const r = summarize(lines, '2026-03-10');
  assert.deepEqual([r.share, r.arrivedShare], [0.625, 5 / 6]);
});

test('200 random jobs match a separate Python version', () => {
  const near = (mine, theirs, what) => {
    assert.deepEqual(Object.keys(mine).sort(), Object.keys(theirs).sort());
    for (const [k, v] of Object.entries(theirs)) assert.ok(typeof v === 'number' ? Math.abs(mine[k] - v) < 1e-9 : mine[k] === v, `${what} ${k}: ${mine[k]} and ${v}`);
  };
  for (const [i, job] of JSON.parse(readFileSync(new URL('./reference/reference.json', import.meta.url))).entries()) {
    near(summarize(job.lines, job.today), job.all, `job ${i}`);
    const mine = bySupplier(job.lines, job.today);
    assert.equal(mine.length, job.suppliers.length);
    mine.forEach((s, n) => near(s, job.suppliers[n], `job ${i}, supplier ${n}`));
    assert.deepEqual(byStatus(job.lines).map((s) => [s.status, s.lines, s.owner]), job.status);
    const chase = toChase(job.lines, job.today);
    for (const k of ['overdue', 'soon', 'undated']) assert.deepEqual(chase[k].map((l) => l.line), job.chase[k], `job ${i} ${k}`);
  }
});
