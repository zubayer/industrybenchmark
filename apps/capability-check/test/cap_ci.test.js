// Capability Check tests. Run with: node --test
// Reference numbers come from test/cap_ci_ref.py (Python standard library, different methods) and from published examples.
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), path = require('path');
const { execFileSync } = require('child_process');
const S = require('../src/core.js');
const file = f => fs.readFileSync(path.join(__dirname, f), 'utf8');
const ref = JSON.parse(file('cap_ci_ref.json'));
const shaft = S.column(S.parseCSV(file('sample_xbar.csv')), 1);
const nist = S.column(S.parseCSV(file('nist_zarr13.csv')), 0);
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''} ${a} vs ${b}`);
const study = (data, n, lsl, usl, level) => {
  const r = n > 1 ? S.xbarR(data, n) : S.imr(data), cap = S.capability(data, r.sigmaWithin, lsl, usl);
  return { r, cap, ci: S.capabilityCI(cap, S.withinDf(r), level) };
};
// small seeded generator, so every run sees the same numbers
const seeded = s => () => { s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const gauss = u => () => Math.sqrt(-2 * Math.log(1 - u())) * Math.cos(2 * Math.PI * u());

test('older capability figures still match the stored Python results', () => {
  const js = JSON.parse(execFileSync(process.execPath, [path.join(__dirname, 'cap_js.js')], { encoding: 'utf8' })), py = JSON.parse(file('cap_py.json'));
  let n = 0;
  for (const c in py) for (const k in py[c]) { if (py[c][k] === null) assert.equal(js[c][k], null); else near(js[c][k], py[c][k], 1e-6 * Math.max(1, Math.abs(py[c][k])), c + ' ' + k); n++; }
  assert.equal(n, 60);
});
test('normal quantile matches published values', () => {
  near(S.normalQuantile(0.975), 1.959963984540054, 1e-12); near(S.normalQuantile(0.95), 1.6448536269514722, 1e-12);
  near(S.normalQuantile(0.995), 2.5758293035489004, 1e-12); near(S.normalQuantile(0.001), -3.090232306167813, 1e-12);
  assert.equal(S.normalQuantile(0.5), 0);
});
test('chi-square quantile matches the published table (3 decimals)', () => {
  for (const [p, nu, v] of [[0.025, 100, 74.222], [0.975, 100, 129.561], [0.025, 10, 3.247], [0.975, 10, 20.483], [0.05, 30, 18.493], [0.95, 30, 43.773], [0.95, 1, 3.841]]) near(S.chiSquareQuantile(p, nu), v, 0.0006, `p ${p} nu ${nu}`);
});
test('log of the normal distribution stays finite far into the tail', () => {
  near(S.logPhi(-10), -53.23128515051247, 1e-9); assert.ok(Number.isFinite(S.logPhi(-100)));
});
test('NIST heat flow data: mean, sigma and published Anderson-Darling 0.129', () => {
  const a = S.andersonDarling(nist);
  assert.equal(a.n, 195); near(a.mean, 9.261460, 1.1e-6); near(a.sd, 0.022789, 5e-7);
  // NIST prints the statistic with the older adjustment (Stephens 1974), the one that goes with its 0.787 critical value
  near(a.A2 * (1 + 4 / 195 - 25 / 195 ** 2), 0.129, 0.0005); assert.ok(a.normal);
});
test('Anderson-Darling matches the Python reference', () => {
  const sets = { shaft, nist, normal500: ref.data.normal500, skewed500: ref.data.skewed500, short20: shaft.slice(0, 20) };
  for (const k in sets) {
    const a = S.andersonDarling(sets[k]);
    near(a.A2, ref.ad[k].A2, 1e-9, k); near(a.A2adj, ref.ad[k].A2adj, 1e-9, k);
    // past A*² = 10 the published p-value curve no longer applies, so only "close to zero" is compared
    if (a.A2adj < 10) near(a.p, ref.ad[k].p, 1e-9, k); else assert.ok(a.p < 1e-20);
  }
});
test('normal data passes, skewed data is flagged', () => {
  assert.ok(S.andersonDarling(ref.data.normal500).p > 0.05); assert.ok(S.andersonDarling(ref.data.skewed500).p < 0.01);
});
test('the test raises a false alarm on about 5% of normal samples', () => {
  const g = gauss(seeded(1)); let hits = 0;
  for (let i = 0; i < 3000; i++) if (S.andersonDarling(Array.from({ length: 50 }, g)).p < 0.05) hits++;
  near(hits / 3000, 0.05, 0.015);
});
test('normality is not reported for fewer than 8 values or constant data', () => {
  assert.equal(S.andersonDarling([1, 2, 3, 4, 5, 6, 7]), null); assert.equal(S.andersonDarling(Array(20).fill(25.01)), null);
});
test('probability plot uses Blom positions on sorted data', () => {
  const p = S.probPlotPoints([3, 1, 2]);
  assert.deepEqual(p.map(q => q.x), [1, 2, 3]); near(p[0].p, 0.625 / 3.25, 1e-15); near(p[1].z, 0, 1e-12); near(p[0].z, -p[2].z, 1e-12);
});
test('all interval ends match the Python reference', () => {
  const run = { shaft_95: study(shaft, 5, 24.94, 25.06, 0.95), shaft_90: study(shaft, 5, 24.94, 25.06, 0.9), shaft_99: study(shaft, 5, 24.94, 25.06, 0.99),
    shaft_usl_only: study(shaft, 5, null, 25.06, 0.95), short20_imr: study(shaft.slice(0, 20), 1, 24.95, 25.05, 0.95) };
  let n = 0;
  for (const c in run) for (const k of ['Cp', 'Cpk', 'Pp', 'Ppk']) {
    const e = ref.ci[c][k], g = run[c].ci[k];
    if (e === null) assert.equal(g, null); else { near(g.lo, e[0], 1e-9, c + k); near(g.hi, e[1], 1e-9, c + k); n += 2; }
  }
  assert.equal(n, 36);
});
test('published worked example: Cpk 1.2 from 150 values gives 1.05 to 1.35 (Quality Magazine)', () => {
  const q = S.capabilityCI({ n: 150, Cp: null, Cpk: null, Pp: null, Ppk: 1.2 }, 149, 0.95).Ppk;
  assert.equal(q.lo.toFixed(2), '1.05'); assert.equal(q.hi.toFixed(2), '1.35');
});
test('NIST capability example: limits 8 and 20, mean 16, sigma 2', () => {
  const s = Math.sqrt(2); // two values either side of 16 whose standard deviation is 2
  const c = S.capability([16 - s, 16 + s], 2, 8, 20); near(c.Cp, 1, 1e-12); near(c.Pp, 1, 1e-12); near(c.Cpk, 2 / 3, 1e-12); near(c.Ppk, 2 / 3, 1e-12);
});
test('intervals narrow with more data and widen with a higher level', () => {
  const g = gauss(seeded(3)), d = Array.from({ length: 1000 }, g), w = q => q.hi - q.lo;
  const a = study(d.slice(0, 50), 5, -4, 4, 0.95), b = study(d, 5, -4, 4, 0.95), c = study(d, 5, -4, 4, 0.99);
  for (const k of ['Cp', 'Cpk', 'Pp', 'Ppk']) { assert.ok(w(b.ci[k]) < w(a.ci[k]), k); assert.ok(w(c.ci[k]) > w(b.ci[k]), k); }
});
test('95% intervals hold the true index in about 95% of simulated studies', () => {
  const g = gauss(seeded(12345)), N = 2500, lsl = -4, usl = 4.6, t = { Cp: 8.6 / 6, Cpk: 4 / 3, Pp: 8.6 / 6, Ppk: 4 / 3 };
  for (const [k, n] of [[25, 5], [50, 1]]) {
    const hit = { Cp: 0, Cpk: 0, Pp: 0, Ppk: 0 };
    for (let i = 0; i < N; i++) { const { ci } = study(Array.from({ length: k * n }, g), n, lsl, usl, 0.95); for (const q in t) if (ci[q].lo <= t[q] && t[q] <= ci[q].hi) hit[q]++; }
    for (const q in t) near(hit[q] / N, 0.95, 0.02, `${k} x ${n} ${q}`);
  }
});
test('sample size warning: under 30 values or under 25 subgroups', () => {
  assert.equal(S.sampleSizeCheck(S.imr(shaft.slice(0, 20))).small, true); assert.equal(S.sampleSizeCheck(S.imr(shaft.slice(0, 30))).small, false);
  assert.equal(S.sampleSizeCheck(S.xbarR(shaft.slice(0, 120), 5)).small, true); assert.equal(S.sampleSizeCheck(S.xbarR(shaft, 5)).small, false);
});
test('one-sided specification: Cp and Pp are not defined, Cpk and Ppk still are', () => {
  for (const [l, u, side] of [[null, 25.06, 'USL'], [24.94, null, 'LSL']]) {
    const { cap, ci } = study(shaft, 5, l, u, 0.95);
    assert.equal(ci.Cp, null); assert.equal(ci.Pp, null); assert.ok(ci.Ppk.lo < cap.Ppk && cap.Ppk < ci.Ppk.hi);
    assert.equal(S.limitingSide(cap), side); assert.match(S.capabilityVerdict(cap, ci).text, new RegExp(side));
  }
});
test('verdict names the limiting side and the right remedy', () => {
  const v = (m, s, n = 200) => { const cap = { n, Cp: null, Cpk: null, Pp: 12 / (6 * s), Ppk: Math.min(6 - m, m + 6) / (3 * s), zL: { o: (m + 6) / s }, zU: { o: (6 - m) / s } }; return S.capabilityVerdict(cap, S.capabilityCI(cap, 180)); };
  assert.equal(v(0, 1).level, 'good'); assert.equal(v(0, 1).side, 'both');
  assert.match(v(3, 1).text, /needs centering\..*USL/); assert.match(v(-1, 3).text, /less variation and better centering.*LSL/);
  assert.match(v(0, 3).text, /needs less variation\./); assert.match(v(7, 1).text, /outside the specification/);
  assert.equal(v(0, 1.45, 30).level, 'mid'); assert.match(v(0, 1.45, 30).text, /more data is needed/);
});
test('values that never vary do not crash the verdict', () => {
  const d = Array(30).fill(5), cap = S.capability(d, 0, 4, 6), ci = S.capabilityCI(cap, 18);
  assert.equal(ci.Ppk, null); assert.match(S.capabilityVerdict(cap, ci).text, /not defined/);
});
test('Box-Cox finds the log transform for log-normal data and skips data with zeros or negatives', () => {
  const g = gauss(seeded(9)), d = Array.from({ length: 400 }, () => Math.exp(0.6 * g()));
  const b = S.boxCox(d); near(b.lambda, 0, 0.15); assert.ok(b.after.p > 0.05); assert.equal(S.boxCox([0, 1, 2, 3, 4, 5, 6, 7, 8]), null);
});
test('index.html is the current build of src', () => {
  let h = file('../src/app.html');
  for (const [k, f] of [['/*CORE*/', '../src/core.js'], ['/*SAMPLE_X*/', 'sample_xbar.csv'], ['/*SAMPLE_P*/', 'sample_p.csv']]) h = h.replace(k, () => f.endsWith('.js') ? file(f) : file(f).trim());
  assert.equal(file('../index.html'), h);
});
