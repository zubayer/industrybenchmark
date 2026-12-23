// Run: node test/calc.test.js   (checks the math against hand-worked numbers)
const assert = require('assert');
const TS = require('../calc.js');
const near = (a, b, tol = 1e-6, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} expected ${b}, got ${a}`);

// 1. Mean and sample standard deviation: readings 10, 12, 14 -> mean 12, s = 2
near(TS.mean([10, 12, 14]), 12);
near(TS.stdev([10, 12, 14]), 2);

// 2. Standard time, both allowance bases. NT = 20 s, A = 15 %
near(TS.standardTime(20, 0.15, 'normal'), 23);          // 20 x 1.15
near(TS.standardTime(20, 0.15, 'workday'), 20 / 0.85);  // 23.5294...

// 3. Sample size: mean 20, s 2, z 1.96, accuracy 5 % -> (1.96*2/(0.05*20))^2 = 15.3664 -> 16
assert.strictEqual(TS.requiredSamples(20, 2, 1.96, 0.05), 16);

// 4. Outlier flag at 2 sigma
const flags = TS.flagOutliers([10, 10, 10, 10, 10, 10, 10, 10, 10, 20], 2);
assert.deepStrictEqual(flags, [9]);

// 5. Whole study, worked by hand
// Element A: readings 10, 12, 14 (mean 12), rating 110 % -> NT 13.2, ST (A=10 %, normal basis) 14.52
// Element B: readings 30, 30 (mean 30), rating 100 %, frequency 0.2 -> NT/unit 6, ST/unit 6.6
// ST per unit = 21.12 s; units/hour = 3600/21.12 = 170.4545...
// Shift 480 - 30 = 450 min = 27000 s; demand 1500 -> takt 18 s; operators = 21.12/18 = 1.1733 -> 2
// Labor hours = 21.12 x 1500 / 3600 = 8.8
const res = TS.analyzeStudy({
  elements: [
    { name: 'A', readings: [10, 12, 14], rating: 110, frequency: 1 },
    { name: 'B', readings: [30, 30], rating: 100, frequency: 0.2 }
  ],
  allowance: 0.10, basis: 'normal', z: 1.96, accuracy: 0.05, k: 2,
  shiftMinutes: 480, breakMinutes: 30, demandPerShift: 1500
});
near(res.rows[0].normal, 13.2);
near(res.rows[0].standard, 14.52);
near(res.rows[1].standardPerUnit, 6.6);
near(res.normalPerUnit, 19.2);
near(res.standardPerUnit, 21.12);
near(res.unitsPerHour, 3600 / 21.12);
near(res.takt, 18);
near(res.operatorsExact, 21.12 / 18);
assert.strictEqual(res.operatorsNeeded, 2);
near(res.laborHours, 8.8);
// Element A needs (1.96*2/(0.05*12))^2 = 42.68 -> 43 readings; has 3
assert.strictEqual(res.rows[0].required, 43);
assert.strictEqual(res.rows[0].enough, false);

// 6. Excluding flagged readings changes the mean used
const ex = TS.analyzeElement({ name: 'X', readings: [10, 10, 10, 10, 10, 10, 10, 10, 10, 20], rating: 100, frequency: 1 },
  { allowance: 0, basis: 'normal', z: 1.96, accuracy: 0.05, k: 2, excludeFlagged: true });
near(ex.mean, 10); assert.strictEqual(ex.n, 9); assert.strictEqual(ex.nAll, 10);

// 7. Bad input is ignored, not crashed on
const bad = TS.analyzeStudy({ elements: [{ name: 'empty', readings: ['', 'abc', -3] }], allowance: 0.1 });
assert.strictEqual(bad.rows[0].n, 0);
assert.strictEqual(bad.standardPerUnit, 0);

console.log('All calculation checks passed');
