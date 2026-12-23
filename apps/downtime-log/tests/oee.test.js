import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { readShift } from '../js/model.js';
import { analyze, groupBy, measure, pareto, tooFast } from '../js/oee.js';

const near = (actual, expected, within = 1e-9) => assert.ok(Math.abs(actual - expected) <= within, `${actual} is not ${expected}`);
const stop = (kind, minutes, reason = kind) => ({ reason, kind, start: '', end: '', minutes });
const shift = (changes = {}) => ({ date: '2026-12-21', shift: 'Day', machine: 'M1', shiftStart: '07:00', minutes: 480, idealSeconds: 30, total: 700, good: 665, stops: [stop('breakdown', 60)], ...changes });

test('worked example: 480 planned, 60 stopped, 0.5 min ideal, 700 made, 665 good', () => {
  const r = analyze([shift()]);
  near(r.availability, 0.875);
  near(r.performance, 0.8333, 1e-4);
  near(r.quality, 0.95);
  near(r.oee, 0.6927, 1e-4);
  near(r.oee, r.availability * r.performance * r.quality);
});

test('published: the shift worked out on oee.com', () => {
  // https://www.oee.com/calculating-oee/ : 480 min shift, 60 min breaks, 47 min down, 1.0 s ideal, 19,271 made, 423 rejects.
  const r = analyze([shift({ idealSeconds: 1, total: 19271, good: 19271 - 423, stops: [stop('schedule', 60), stop('breakdown', 47)] })]);
  assert.equal(r.minutes.planned, 420);
  assert.equal(r.minutes.run, 373);
  near(r.availability, 0.8881, 5e-5);
  near(r.performance, 0.8611, 5e-5);
  near(r.quality, 0.978, 5e-5);
  near(r.oee, 0.7479, 5e-5);
});

test('published: MTBF and downtime per failure from reliamag.com', () => {
  // https://reliamag.com/topics/guides/how-to-calculate-mtbf-mttr : hours there, minutes here. Three examples.
  // Its own MTTR counts hands-on repair only; from stop to running is what it calls mean downtime, so that is compared.
  const log = (hours, stops) => {
    let left = hours * 60;
    const entries = stops.map(([kind, h]) => shift({ minutes: Math.min(1440 * 7, left), stops: [stop(kind, h * 60)] }));
    for (const e of entries) left -= e.minutes;
    return analyze([...entries, shift({ minutes: left, stops: [] })]);
  };
  const pump = log(2160, [['breakdown', 6], ['breakdown', 6], ['breakdown', 6]]); // 18 hours down over three failures
  near(pump.mtbf / 60, 714);
  near(pump.mttr / 60, 6);
  const mixed = log(2184, [['breakdown', 7.5], ['breakdown', 22], ['breakdown', 3], ['planned', 4], ['unplanned', 0.2]]);
  near(mixed.mtbf / 60, 715.77, 0.005);
  near(mixed.mttr / 60, 10.83, 0.005);
  near(mixed.availability, 0.9832, 5e-5);
  const line = log(1040, Array(5).fill(['breakdown', 3]));
  near(line.mtbf / 60, 205);
  near(line.mttr / 60, 3);
});

test('time not scheduled to run leaves availability alone, a changeover lowers it', () => {
  const plain = analyze([shift({ minutes: 450 })]);
  const withBreak = analyze([shift({ stops: [stop('breakdown', 60), stop('schedule', 30)] })]);
  for (const key of ['availability', 'performance', 'quality', 'oee', 'mtbf', 'mttr']) assert.equal(withBreak[key], plain[key]);
  const withChangeover = analyze([shift({ stops: [stop('breakdown', 60), stop('planned', 30)] })]);
  near(withChangeover.availability, 390 / 480);
  assert.equal(withChangeover.minutes.breakdowns, 1);
});

test('without breakdowns there is no MTBF or MTTR, and no NaN anywhere', () => {
  const r = analyze([shift({ stops: [stop('planned', 20)] })]);
  assert.equal(r.mtbf, null);
  assert.equal(r.mttr, null);
  const nothingMade = analyze([shift({ total: 0, good: 0 })]);
  assert.deepEqual([nothingMade.performance, nothingMade.quality, nothingMade.oee], [0, null, 0]);
  const neverRan = analyze([shift({ total: 0, good: 0, stops: [stop('breakdown', 480)] })]);
  assert.deepEqual([neverRan.availability, neverRan.performance, neverRan.oee, neverRan.mtbf, neverRan.mttr], [0, null, 0, 0, 480]);
});

test('performance above 1 is flagged, exactly 1 is not', () => {
  const most = 420 * 2; // 420 minutes at 30 seconds a part
  assert.equal(tooFast(measure(shift({ total: most, good: most }))), false);
  assert.equal(tooFast(measure(shift({ total: most + 1, good: most }))), true);
  assert.equal(tooFast(measure(shift({ total: 1, good: 1, stops: [stop('breakdown', 480)] }))), true);
});

test('several shifts: minutes are added, percentages are not averaged', () => {
  const short = shift({ minutes: 120, total: 60, good: 60, stops: [] }); // 25%
  const long = shift({ date: '2026-12-22', total: 960, good: 960, stops: [] }); // 100%
  near(analyze([short, long]).oee, 510 / 600);
  // Across machines this equals the published weighting by planned production time (https://www.oee.com/faq/).
  const other = shift({ machine: 'M2', idealSeconds: 4, total: 5000, good: 4800, stops: [stop('unplanned', 45)] });
  const parts = [short, long, other].map((e) => analyze([e]));
  const weighted = parts.reduce((t, r) => t + r.oee * r.minutes.planned, 0) / parts.reduce((t, r) => t + r.minutes.planned, 0);
  const all = analyze([short, long, other]);
  near(all.oee, weighted);
  near(all.oee, all.availability * all.performance * all.quality);
});

test('groups are in order and hold every shift once', () => {
  const log = ['Machine 10', 'Machine 2', 'Machine 2'].map((machine, i) => shift({ machine, date: `2026-12-2${i}` }));
  assert.deepEqual(groupBy(log, 'machine').map((g) => [g.name, g.minutes.shifts]), [['Machine 2', 2], ['Machine 10', 1]]);
});

test('Pareto: longest first, running share, breaks left out, empty log', () => {
  const rows = pareto([shift({ stops: [stop('unplanned', 10, 'Jam'), stop('schedule', 90, 'Break'), stop('breakdown', 60, 'Breakdown')] }), shift({ stops: [stop('unplanned', 30, 'Jam')] })]);
  assert.deepEqual(rows, [
    { reason: 'Breakdown', minutes: 60, count: 1, share: 0.6, cumulative: 0.6 },
    { reason: 'Jam', minutes: 40, count: 2, share: 0.4, cumulative: 1 },
  ]);
  assert.deepEqual(pareto([shift({ stops: [] })]), []);
});

test('300 random logs agree with a separate Python version that counts minute by minute', () => {
  const logs = JSON.parse(readFileSync(new URL('reference/reference.json', import.meta.url)));
  assert.equal(logs.length, 300);
  for (const { shifts, expected } of logs) {
    const entries = shifts.map((form) => {
      const { entry, errors } = readShift(form);
      assert.ok(entry, JSON.stringify(errors));
      return entry;
    });
    const r = analyze(entries);
    for (const key of ['planned', 'run', 'breakdowns']) assert.equal(r.minutes[key], expected[key]);
    for (const key of ['availability', 'performance', 'quality', 'oee', 'mtbf', 'mttr']) {
      if (expected[key] === null) assert.equal(r[key], null, key);
      else near(r[key], expected[key], 1e-9 * Math.max(1, expected[key]));
    }
    const rows = pareto(entries);
    assert.deepEqual(rows.map((p) => [p.reason, p.minutes]), expected.pareto.map((p) => p.slice(0, 2)));
    rows.forEach((p, i) => near(p.cumulative, expected.pareto[i][2]));
    assert.deepEqual(entries.map((e) => tooFast(measure(e))), expected.tooFast);
  }
});
