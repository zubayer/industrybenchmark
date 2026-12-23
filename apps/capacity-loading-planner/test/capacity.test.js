// Run: node --test   (checks the capacity math against worked, published and separately calculated numbers)
const test = require('node:test');
const assert = require('node:assert');
const C = require('../capacity.js');
const TS = require('../calc.js');
const near = (a, b, tol = 1e-9) => assert.ok(Math.abs(a - b) <= tol * Math.max(1, Math.abs(b)), `expected ${b}, got ${a}`);
const copy = (o) => JSON.parse(JSON.stringify(o));

const resource = (o) => ({ id: 'r1', name: 'Mill', machines: 1, shifts: 2, minutes: 450, days: 5, efficiency: 85, ...o });
const product = (id, demand, ...steps) => ({ id, name: id.toUpperCase(), demand, steps: steps.map(([r, minutes, study = '']) => ({ resource: r, minutes, study })) });
const plan = (o) => ({ isSample: false, name: 'Test', operatorMinutes: 2250, demandChange: 0, studies: [], resources: [resource()], products: [], ...o });
const worked = () => plan({ products: [product('p1', 1000, ['r1', 2.4]), product('p2', 500, ['r1', 3])] });

test('worked example from the build spec', () => {
  const r = C.load(worked()), m = r.rows[0];
  near(m.required, 3900); near(m.available, 4500); near(m.effective, 3825);
  near(m.utilization, 3900 / 3825); assert.strictEqual((m.utilization * 100).toFixed(0), '102');
  near(m.overtime, 75 / 0.85); assert.strictEqual(m.overtime.toFixed(1), '88.2');
  near(m.peopleExact, 3900 / (2250 * 0.85)); assert.strictEqual(m.people, 3);
  assert.deepStrictEqual(r.bottlenecks.map((x) => x.name), ['Mill']);
  assert.deepStrictEqual(m.parts, [{ name: 'P1', minutes: 2400 }, { name: 'P2', minutes: 1500 }]);
  // Overtime at 85% efficiency makes exactly the missing standard minutes.
  near(m.effective + m.overtime * 0.85, m.required);
});

test('published: 80 hours a week at 37 units an hour (capacity requirements planning, figure 15.1)', () => {
  [[3370, 91.1, true], [2150, 58.1, false], [2600, 70.3, false], [3200, 86.5, true]].forEach(([units, hours, over]) => {
    const m = C.load(plan({ resources: [resource({ minutes: 480, efficiency: 100 })], products: [product('p1', units, ['r1', 60 / 37])] })).rows[0];
    near(m.available / 60, 80); assert.strictEqual((m.required / 60).toFixed(1), hours.toFixed(1)); assert.strictEqual(m.over, over);
  });
});

test('published: 18 machines, 70 hours, 500 parts of 6 operations at 0.30 hours (Montana State, IME 471, problem 3)', () => {
  const steps = Array.from({ length: 6 }, () => ['r1', 18]);
  const m = C.load(plan({ resources: [resource({ machines: 18, shifts: 2, minutes: 420, efficiency: 100 })], products: [product('p1', 500, ...steps)] })).rows[0];
  near(m.available / 60, 18 * 70); assert.strictEqual((m.utilization * 100).toFixed(2), '71.43');
  near(500 / m.utilization, 700); // the plant capacity it gives, in parts a week
});

test('published: 16 hours a day at 50% efficiency gives 8 (Sage 100, work center capacity)', () => {
  near(C.load(plan({ resources: [resource({ machines: 2, shifts: 1, minutes: 480, days: 1, efficiency: 50 })] })).rows[0].effective / 60, 8);
});

test('200 random plans match a separate calculation with exact fractions', () => {
  const cases = require('./reference/reference.json');
  assert.strictEqual(cases.length, 200);
  for (const c of cases) {
    const r = C.load(c.plan);
    c.rows.forEach((want, i) => {
      const got = r.rows[i];
      for (const k of ['required', 'available', 'effective', 'utilization']) near(got[k], want[k]);
      near(got.overtime, want.overtime, 1e-7); assert.strictEqual(got.people, want.people);
      assert.strictEqual(got.over, want.utilization > 1);
      if (got.over) { if (want.shift === null) assert.strictEqual(got.ways.shift, null); else near(got.ways.shift, want.shift); }
    });
    assert.strictEqual(r.peopleShared, c.peopleShared);
    assert.deepStrictEqual(r.bottlenecks.map((x) => x.id), c.bottleneck);
  }
});

test('one time per product and resource decides the bottleneck', () => {
  const r = C.load(plan({ resources: [resource(), resource({ id: 'r2', name: 'Lathe' }), resource({ id: 'r3', name: 'Idle' })], products: [product('p1', 1000, ['r1', 1], ['r2', 3.5], ['r1', 0.5])] }));
  near(r.rows[0].required, 1500); near(r.rows[1].required, 3500);
  assert.deepStrictEqual(r.bottlenecks.map((x) => x.name), ['Lathe']); near(r.room, 3825 / 3500 - 1);
  const idle = r.rows[2];
  assert.deepStrictEqual([idle.required, idle.utilization, idle.overtime, idle.people, idle.parts.length], [0, 0, 0, 0, 0]);
});

test('ties, exactly full, and nothing to load', () => {
  const two = [resource(), resource({ id: 'r2', name: 'Lathe' })];
  assert.strictEqual(C.load(plan({ resources: two, products: [product('p1', 100, ['r1', 2], ['r2', 2])] })).bottlenecks.length, 2);
  const full = C.load(plan({ products: [product('p1', 3825, ['r1', 1])] })).rows[0];
  assert.deepStrictEqual([full.over, full.overtime, full.ways], [false, 0, null]);
  for (const p of [plan(), plan({ resources: [] }), plan({ products: [product('p1', 0, ['r1', 1])] })]) {
    const r = C.load(p); assert.deepStrictEqual([r.highest, r.bottlenecks, r.required, r.people], [0, [], 0, 0]);
  }
  assert.deepStrictEqual(C.load(plan({ products: [product('p1', 5), product('p2', 0)] })).notCounted, ['P1']);
});

test('people: whole numbers are not rounded up by calculator noise', () => {
  // 0.1 x 3 x 6,375 at 85% is exactly one person of 2,250 minutes
  const r = C.load(plan({ products: [product('p1', 6375, ['r1', 0.1], ['r1', 0.1], ['r1', 0.1])] }));
  assert.strictEqual(r.rows[0].people, 1); assert.strictEqual(r.peopleShared, 1);
  // 2.7 + 1.7 + 1.2 + 0.4 people is 6, though plain adding gives 6.000000000000001
  const units = [5400, 3400, 2400, 800], four = units.map((_, i) => resource({ id: `r${i + 1}`, name: `R${i + 1}`, efficiency: 100 }));
  assert.strictEqual(C.load(plan({ operatorMinutes: 2000, resources: four, products: units.map((u, i) => product(`p${i + 1}`, u, [`r${i + 1}`, 1])) })).peopleShared, 6);
  const half = C.load(plan({ resources: [resource(), resource({ id: 'r2', name: 'Lathe' })], products: [product('p1', 1912.5 / 2, ['r1', 1], ['r2', 1])] }));
  assert.deepStrictEqual([half.people, half.peopleShared], [2, 1]);
});

test('what-if demand scales the work', () => {
  near(C.load({ ...worked(), demandChange: 20 }).rows[0].required, 4680); near(C.load({ ...worked(), demandChange: -20 }).rows[0].required, 3120);
  assert.strictEqual(C.load({ ...worked(), demandChange: 21 }).problems[0].key, 'demandChange');
});

test('ways to fit an overloaded resource', () => {
  const w = C.load(worked()).rows[0].ways;
  near(w.shift, 3900 / (3825 * 1.5)); near(w.day, 3900 / (3825 * 1.2)); near(w.machine, 3900 / 7650); near(w.overtimePerDay, 75 / 0.85 / 5);
  assert.deepStrictEqual([w.overtimeFits, w.overtimeNeedsDaysOff], [true, false]);
  const heavy = (o, demand) => C.load(plan({ resources: [resource(o)], products: [product('p1', demand, ['r1', 1])] })).rows[0].ways;
  const always = heavy({ shifts: 3, minutes: 480, days: 7, efficiency: 100 }, 10081); // 24 hours, 7 days: no time left
  assert.deepStrictEqual([always.overtimeFits, always.shift, always.day], [false, null, null]);
  const weekend = heavy({ shifts: 3, minutes: 480, efficiency: 100 }, 7300); // the 5 days are full, the weekend is free
  assert.deepStrictEqual([weekend.overtimeFits, weekend.overtimeNeedsDaysOff], [true, true]);
  assert.notStrictEqual(heavy({ shifts: 2, minutes: 480, efficiency: 100 }, 5000).shift, null); // a third shift of 8 hours just fits
  near(heavy({ machines: 3 }, 12000).overtimePerDay, (12000 - 3 * 3825) / 0.85 / 15);
});

test('entries that can’t be used are named, and no result is given', () => {
  const keyed = (p) => C.check(p).map((x) => x.key);
  assert.deepStrictEqual(C.check(worked()), []);
  const bad = (field, values) => values.forEach((v) => {
    const p = worked(); p.resources[0][field] = v;
    assert.deepStrictEqual(keyed(p), [`r1-${field}`], `${field} ${v}`); assert.strictEqual(C.load(p).rows, undefined);
  });
  bad('machines', ['', 0, -1, 1.5, 'x', null, NaN]); bad('shifts', ['', 0, -2, 'two']); bad('minutes', ['', 0, -5, 1441, 721]);
  bad('days', ['', 0, 7.1, -1]); bad('efficiency', ['', 0, -85, 151, Infinity]); bad('name', ['', '  ']);
  for (const v of ['', -1, 'many', undefined]) { const p = worked(); p.products[0].demand = v; assert.deepStrictEqual(keyed(p), ['p1-demand']); }
  for (const v of ['', 0, -2, 'abc']) { const p = worked(); p.products[1].steps[0].minutes = v; assert.deepStrictEqual(keyed(p), ['p2-0-time']); }
  for (const v of ['', 0, -1, 10081]) assert.deepStrictEqual(keyed({ ...worked(), operatorMinutes: v }), ['operatorMinutes']);
  const lost = worked(); lost.products[0].steps[0].resource = 'r9'; assert.deepStrictEqual(keyed(lost), ['p1-0-resource']);
  const twice = worked(); twice.products[1].name = 'p1 '; assert.deepStrictEqual(keyed(twice), ['p2-name']);
  C.check({ ...worked(), operatorMinutes: '' }).forEach((x) => assert.match(x.text, /^[A-Z].*\.$/));
});

test('a study gives the same time as the Time study tab', () => {
  global.window = {}; require('../sample-data.js'); require('../capacity-sample.js');
  const study = window.TIME_STUDY_SAMPLE, t = C.studyTime(study, TS);
  near(t.seconds, 41.351125); // 6.1 x 1.05 ... with 14% allowance, as the user manual shows
  near(t.seconds, TS.analyzeStudy({ ...study, allowance: 0.14 }).standardPerUnit);
  near(window.CAPACITY_SAMPLE.studies[0].seconds, t.seconds); // the sample plan holds the sample study's real result
  assert.deepStrictEqual([t.isSample, t.missing, t.enough, t.name], [true, 0, false, study.name]);
  near(C.studyTime({ ...study, basis: 'workday' }, TS).seconds, 41.351125 / 1.14 / 0.86);
  assert.ok(C.studyTime({ ...study, excludeFlagged: true }, TS).seconds < t.seconds);
  const gap = copy(study); gap.elements[1].readings = []; assert.strictEqual(C.studyTime(gap, TS).missing, 1);
  // A file without allowances gets the 14% the app itself starts with.
  const bare = { elements: study.elements }; near(C.studyTime(bare, TS, true).seconds, t.seconds); near(C.studyTime(bare, TS).seconds, t.seconds / 1.14);
  for (const x of [null, {}, { elements: [] }, { elements: [{ name: 'A', readings: [] }] }, { ...study, basis: 'workday', allowanceP: 100 }]) assert.strictEqual(C.studyTime(x, TS), null);
  const p = plan({ studies: [{ id: 's1', ...t }], products: [product('p1', 1000, ['r1', 9, 's1'])] });
  near(C.load(p).rows[0].required, 1000 * 41.351125 / 60);
  assert.deepStrictEqual(C.check(C.readPlan(window.CAPACITY_SAMPLE)), []);
  delete global.window;
});

test('a plan survives saving, and a damaged one is refused or cleaned', () => {
  const p = worked(); p.studies = [{ id: 's7', name: 'S', operation: 'O', date: '2026-12-01', seconds: 90, isSample: false, missing: 0, enough: true }];
  p.products[0].steps[0].study = 's7'; p.resources[0].id = 'r4'; p.products.forEach((x) => { x.steps[0].resource = 'r4'; });
  const again = C.readPlan(JSON.parse(JSON.stringify(p)));
  assert.deepStrictEqual(C.load(again).rows[0].required, C.load(p).rows[0].required); assert.deepStrictEqual(C.readPlan(copy(again)), again);
  assert.strictEqual(C.nextId(p.resources, 'r'), 'r5'); assert.strictEqual(C.nextId([], 'p'), 'p1');
  for (const x of [null, 5, [], {}, { elements: [] }, { resources: [] }]) assert.throws(() => C.readPlan(x));
  const odd = C.readPlan({ resources: [null, { id: 'x"><b>', name: { a: 1 }, shifts: [2], minutes: 'NaN' }], products: [{ name: 'A', demand: true, steps: 'none' }, 7], demandChange: 900, studies: [{ seconds: -1 }] });
  assert.deepStrictEqual([odd.resources.length, odd.resources[0].id, odd.resources[0].name, odd.resources[0].shifts, odd.resources[0].minutes], [1, 'r1', '', '', '']);
  assert.deepStrictEqual([odd.products.length, odd.products[0].demand, odd.products[0].steps, odd.demandChange, odd.studies], [1, '', [], 0, []]);
  assert.ok(C.load(odd).problems.length > 3);
});

test('CSV: numbers, notes, quoting and formula-like names', () => {
  const p = worked(); p.isSample = true; p.resources[0].name = '=HYPERLINK("x")'; p.products[0].name = 'Kit, small'; p.products.push({ id: 'p3', name: '-New', demand: 5, steps: [] });
  const lines = C.toCsv(p).split('\r\n');
  assert.match(lines[0], /^NOTE,Sample plan/);
  assert.ok(lines.includes(`"'=HYPERLINK(""x"")",1,2,450,5,85,3900,4500,3825,101.96,88.24,2.039,3,Yes`));
  assert.ok(lines.includes(`"Kit, small",1000,"'=HYPERLINK(""x"")",2.4,Typed,2400`)); assert.ok(lines.includes("'-New,5,,,No times,0"));
  assert.ok(lines.includes('Demand change %,-5') === false && C.toCsv({ ...p, demandChange: -5 }).includes('Demand change %,-5'));
  assert.strictEqual(C.toCsv({ ...p, operatorMinutes: '' }), null);
});
