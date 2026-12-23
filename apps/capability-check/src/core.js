// SPC Studio core statistics. Pure functions, no DOM, so they run in the browser and in Node tests.
const SPC = (() => {
  // Control chart constants for subgroup size n (A2, D3, D4, d2), checked against a numeric derivation in test/constants_check.txt
  const K = {
    2: [1.880, 0, 3.267, 1.128], 3: [1.023, 0, 2.574, 1.693], 4: [0.729, 0, 2.282, 2.059],
    5: [0.577, 0, 2.114, 2.326], 6: [0.483, 0, 2.004, 2.534], 7: [0.419, 0.076, 1.924, 2.704],
    8: [0.373, 0.136, 1.864, 2.847], 9: [0.337, 0.184, 1.816, 2.970], 10: [0.308, 0.223, 1.777, 3.078]
  };
  const sum = a => a.reduce((s, x) => s + x, 0);
  const mean = a => sum(a) / a.length;
  const sd = a => { const m = mean(a); return Math.sqrt(sum(a.map(x => (x - m) ** 2)) / (a.length - 1)); };

  // CSV: returns {headers, rows} with rows as arrays of strings
  function parseCSV(text) {
    const lines = text.replace(/\r/g, '').split('\n').filter(l => l.trim() !== '');
    if (!lines.length) return { headers: [], rows: [] };
    const delim = (lines[0].match(/;/g) || []).length > (lines[0].match(/,/g) || []).length ? ';'
      : (lines[0].includes('\t') ? '\t' : ',');
    const split = l => {
      const out = []; let cur = '', q = false;
      for (const ch of l) {
        if (ch === '"') q = !q; else if (ch === delim && !q) { out.push(cur.trim()); cur = ''; } else cur += ch;
      }
      out.push(cur.trim()); return out;
    };
    let rows = lines.map(split);
    const first = rows[0];
    const hasHeader = first.some(c => c !== '' && isNaN(Number(c)));
    const headers = hasHeader ? first : first.map((_, i) => 'Column ' + (i + 1));
    if (hasHeader) rows = rows.slice(1);
    return { headers, rows };
  }
  function numericColumns(p) {
    return p.headers.map((h, i) => ({ h, i, n: p.rows.filter(r => r[i] !== undefined && r[i] !== '' && !isNaN(Number(r[i]))).length }))
      .filter(c => c.n >= Math.max(2, p.rows.length * 0.8));
  }
  const column = (p, i) => p.rows.map(r => Number(r[i])).filter(x => Number.isFinite(x));

  // Western Electric rules on a series with centre line and sigma (zone width). Returns [{i, rule}]
  function westernElectric(y, cl, s, rules = [1, 2, 3, 4]) {
    const flags = [];
    const z = y.map(v => (v - cl) / s);
    const add = (i, r) => { if (!flags.some(f => f.i === i && f.rule === r)) flags.push({ i, rule: r }); };
    z.forEach((v, i) => {
      if (rules.includes(1) && Math.abs(v) > 3) add(i, 1);
      if (rules.includes(2) && i >= 2) for (const sg of [1, -1]) {
        const w = z.slice(i - 2, i + 1); if (w.filter(x => x * sg > 2).length >= 2 && v * sg > 2) add(i, 2);
      }
      if (rules.includes(3) && i >= 4) for (const sg of [1, -1]) {
        const w = z.slice(i - 4, i + 1); if (w.filter(x => x * sg > 1).length >= 4 && v * sg > 1) add(i, 3);
      }
      if (rules.includes(4) && i >= 7) for (const sg of [1, -1]) {
        if (z.slice(i - 7, i + 1).every(x => x * sg > 0)) add(i, 4);
      }
    });
    return flags;
  }
  // Rule 1 only, against fixed or per-point limits
  function beyond(y, lcl, ucl) {
    const f = [];
    y.forEach((v, i) => { const L = Array.isArray(lcl) ? lcl[i] : lcl, U = Array.isArray(ucl) ? ucl[i] : ucl; if (v > U || v < L) f.push({ i, rule: 1 }); });
    return f;
  }

  // X-bar and R chart from consecutive data split into subgroups of size n (incomplete last subgroup dropped)
  function xbarR(data, n) {
    const groups = [];
    for (let i = 0; i + n <= data.length; i += n) groups.push(data.slice(i, i + n));
    return xbarRGroups(groups);
  }
  // Split values into subgroups by a label column (rows with the same label belong together, in first-seen order)
  function groupByLabel(values, labels) {
    const m = new Map();
    values.forEach((v, i) => { const k = labels[i]; if (!m.has(k)) m.set(k, []); m.get(k).push(v); });
    return [...m.values()];
  }
  function xbarRGroups(groups) {
    const n = groups[0].length;
    if (groups.some(g => g.length !== n)) throw new Error('Every subgroup needs the same number of values for an X-bar and R chart. Sizes found: ' + [...new Set(groups.map(g => g.length))].join(', ') + '.');
    if (!K[n]) throw new Error('Subgroup size must be 2 to 10 for an X-bar and R chart; this data has ' + n + '. Use I-MR for single values.');
    if (groups.length < 2) throw new Error('Need at least two subgroups.');
    const [A2, D3, D4, d2] = K[n];
    const xb = groups.map(mean), r = groups.map(g => Math.max(...g) - Math.min(...g));
    const xbb = mean(xb), rb = mean(r);
    const X = { y: xb, cl: xbb, ucl: xbb + A2 * rb, lcl: xbb - A2 * rb };
    const R = { y: r, cl: rb, ucl: D4 * rb, lcl: D3 * rb };
    X.flags = westernElectric(xb, xbb, A2 * rb / 3);
    R.flags = beyond(r, R.lcl, R.ucl);
    return { kind: 'xbar', n, k: groups.length, used: groups.flat(), A2, D3, D4, d2, X, R, sigmaWithin: rb / d2 };
  }
  // Individuals and moving range (n = 1), moving range of 2: d2 = 1.128, D4 = 3.267
  function imr(data) {
    const mr = data.slice(1).map((x, i) => Math.abs(x - data[i]));
    const xb = mean(data), mrb = mean(mr), s = mrb / 1.128;
    const I = { y: data, cl: xb, ucl: xb + 3 * s, lcl: xb - 3 * s };
    const M = { y: mr, cl: mrb, ucl: 3.267 * mrb, lcl: 0, offset: 1 };
    I.flags = westernElectric(data, xb, s);
    M.flags = beyond(mr, 0, M.ucl);
    return { kind: 'imr', n: 1, k: data.length, used: data, d2: 1.128, X: I, R: M, sigmaWithin: s };
  }
  // p chart: proportion defective with per-sample limits
  function pChart(defective, inspected) {
    const p = defective.map((d, i) => d / inspected[i]);
    const pb = sum(defective) / sum(inspected);
    const se = inspected.map(n => Math.sqrt(pb * (1 - pb) / n));
    const P = { y: p, cl: pb, ucl: se.map(s => Math.min(1, pb + 3 * s)), lcl: se.map(s => Math.max(0, pb - 3 * s)) };
    P.flags = beyond(p, P.lcl, P.ucl);
    return { kind: 'p', k: p.length, P, pbar: pb };
  }

  // standard normal cumulative distribution, from the complementary error function
  // (Numerical Recipes erfcc, fractional error below 1.2e-7 everywhere, so small tails stay accurate)
  const erfc = z => {
    const a = Math.abs(z), t = 1 / (1 + 0.5 * a);
    const r = t * Math.exp(-a * a - 1.26551223 + t * (1.00002368 + t * (0.37409196 + t * (0.09678418 + t * (-0.18628806 + t * (0.27886807 + t * (-1.13520398 + t * (1.48851587 + t * (-0.82215223 + t * 0.17087277)))))))));
    return z >= 0 ? r : 2 - r;
  };
  const Phi = x => 0.5 * erfc(-x / Math.SQRT2);
  // Capability. Cp, Cpk use within-subgroup sigma; Pp, Ppk use overall sample standard deviation.
  // target defaults to the middle of the specification when both limits are given.
  function capability(data, sigmaWithin, lsl, usl, target) {
    const m = mean(data), so = sd(data);
    const has = v => v !== null && v !== undefined && Number.isFinite(v);
    const both = has(lsl) && has(usl);
    const T = has(target) ? target : both ? (lsl + usl) / 2 : null;
    const c = { mean: m, sigmaWithin, sigmaOverall: so, n: data.length, target: T, targetGiven: has(target) };
    c.Cp = both ? (usl - lsl) / (6 * sigmaWithin) : null;
    c.Pp = both ? (usl - lsl) / (6 * so) : null;
    const k = s => Math.min(has(usl) ? (usl - m) / (3 * s) : Infinity, has(lsl) ? (m - lsl) / (3 * s) : Infinity);
    c.Cpk = has(lsl) || has(usl) ? k(sigmaWithin) : null;
    c.Ppk = has(lsl) || has(usl) ? k(so) : null;
    // Taguchi index: penalises distance from target as well as spread (overall sigma)
    c.tau = T === null ? null : Math.sqrt(so * so + (m - T) ** 2);
    c.Cpm = both && T !== null ? (usl - lsl) / (6 * c.tau) : null;
    // z distances from the mean to each limit, in units of each sigma
    c.zL = has(lsl) ? { w: (m - lsl) / sigmaWithin, o: (m - lsl) / so } : null;
    c.zU = has(usl) ? { w: (usl - m) / sigmaWithin, o: (usl - m) / so } : null;
    // expected parts per million outside specification under a normal model, for each sigma
    const tail = s => ({ below: has(lsl) ? 1e6 * Phi((lsl - m) / s) : 0, above: has(usl) ? 1e6 * (1 - Phi((usl - m) / s)) : 0 });
    c.ppmW = tail(sigmaWithin); c.ppmO = tail(so);
    c.ppmW.total = c.ppmW.below + c.ppmW.above; c.ppmO.total = c.ppmO.below + c.ppmO.above;
    c.ppm = (has(lsl) || has(usl)) ? c.ppmO.total : null;
    c.observedBelow = has(lsl) ? data.filter(x => x < lsl).length : 0;
    c.observedAbove = has(usl) ? data.filter(x => x > usl).length : 0;
    c.observedOut = c.observedBelow + c.observedAbove;
    return c;
  }
  function histogram(data, bins) {
    const lo = Math.min(...data), hi = Math.max(...data);
    const b = bins || Math.max(5, Math.min(20, Math.ceil(Math.sqrt(data.length))));
    const w = (hi - lo) / b || 1, counts = Array(b).fill(0);
    data.forEach(x => counts[Math.min(b - 1, Math.floor((x - lo) / w))]++);
    return { lo, hi, w, counts };
  }
  // ---------- Capability Check: normality test, confidence intervals, sample size, verdict ----------
  // Natural log of the standard normal cumulative distribution, accurate to about 1e-13 in both tails.
  // Middle: Marsaglia (2004) series. Tails: Laplace continued fraction for the Mills ratio.
  function logPhi(x) {
    const logpdf = -x * x / 2 - 0.5 * Math.log(2 * Math.PI);
    if (Math.abs(x) < 2.5) {
      let term = x, s = x;
      for (let k = 3; Math.abs(term) > 1e-17 * Math.abs(s) && k < 200; k += 2) { term *= x * x / k; s += term; }
      return Math.log(0.5 + Math.exp(logpdf) * s);
    }
    const a = Math.abs(x); let f = a;
    for (let k = 120; k >= 1; k--) f = a + k / f;
    const logTail = logpdf - Math.log(f);
    return x < 0 ? logTail : Math.log1p(-Math.exp(logTail));
  }
  // Inverse of the standard normal distribution: Acklam's rational approximation, then one Halley step
  function normalQuantile(p) {
    if (!(p > 0 && p < 1)) return p === 0 ? -Infinity : p === 1 ? Infinity : NaN;
    if (p > 0.5) return -normalQuantile(1 - p);
    const a = [-3.969683028665376e+01, 2.209460984245205e+02, -2.759285104469687e+02, 1.383577518672690e+02, -3.066479806614716e+01, 2.506628277459239e+00];
    const b = [-5.447609879822406e+01, 1.615858368580409e+02, -1.556989798598866e+02, 6.680131188771972e+01, -1.328068155288572e+01];
    const c = [-7.784894002430293e-03, -3.223964580411365e-01, -2.400758277161838e+00, -2.549732539343734e+00, 4.374664141464968e+00, 2.938163982698783e+00];
    const d = [7.784695709041462e-03, 3.224671290700398e-01, 2.445134137142996e+00, 3.754408661907416e+00];
    let x;
    if (p < 0.02425) {
      const q = Math.sqrt(-2 * Math.log(p));
      x = (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
    } else {
      const q = p - 0.5, r = q * q;
      x = (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
    }
    const u = (Math.exp(logPhi(x)) - p) * Math.sqrt(2 * Math.PI) * Math.exp(x * x / 2);
    return x - u / (1 + x * u / 2);
  }
  // log gamma, Lanczos approximation (g = 7, 9 terms)
  function lgamma(x) {
    const g = [0.99999999999980993, 676.5203681218851, -1259.1392167224028, 771.32342877765313, -176.61502916214059, 12.507343278686905, -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7];
    x -= 1; const t = x + 7.5; let s = g[0];
    for (let i = 1; i < 9; i++) s += g[i] / (x + i);
    return 0.5 * Math.log(2 * Math.PI) + (x + 0.5) * Math.log(t) - t + Math.log(s);
  }
  // Chi-square cumulative distribution: series below the mean, Lentz continued fraction above it
  function chiSquareCDF(x, nu) {
    if (!(x > 0)) return 0;
    const a = nu / 2, h = x / 2, front = Math.exp(-h + a * Math.log(h) - lgamma(a));
    if (h < a + 1) {
      let term = 1 / a, s = term;
      for (let k = 1; k < 100000 && term > s * 1e-16; k++) { term *= h / (a + k); s += term; }
      return front * s;
    }
    let b = h + 1 - a, c = 1e300, d = 1 / b, f = d;
    for (let i = 1; i < 100000; i++) {
      const an = -i * (i - a); b += 2;
      d = 1 / (an * d + b); c = b + an / c;
      const m = d * c; f *= m; if (Math.abs(m - 1) < 1e-15) break;
    }
    return 1 - front * f;
  }
  // Chi-square quantile: Wilson-Hilferty (1931) as the first guess, then Newton steps on the exact distribution.
  // The guess alone is about 2% off for 8 values and worse below that; from 20 values on it is within 0.2%.
  const wilsonHilferty = (p, nu) => nu * (1 - 2 / (9 * nu) + normalQuantile(p) * Math.sqrt(2 / (9 * nu))) ** 3;
  function chiSquareQuantile(p, nu) {
    if (!(p > 0 && p < 1) || !(nu > 0)) return NaN;
    let x = Math.max(wilsonHilferty(p, nu), 1e-6 * nu);
    const a = nu / 2;
    for (let i = 0; i < 60; i++) {
      const pdf = Math.exp((a - 1) * Math.log(x / 2) - x / 2 - lgamma(a)) / 2;
      let next = x - (chiSquareCDF(x, nu) - p) / pdf;
      if (!(next > 0)) next = x / 2;
      const done = Math.abs(next - x) < 1e-13 * x; x = next; if (done) break;
    }
    return x;
  }

  // Anderson-Darling normality test, mean and standard deviation estimated from the data.
  // Small-sample adjustment and p-value: D'Agostino and Stephens (1986), Goodness-of-Fit Techniques, Table 4.9.
  // Returns null when it can't be worked out (fewer than 8 values, or all values the same).
  function andersonDarling(data) {
    const n = data.length;
    if (n < 8) return null;
    const m = mean(data), s = sd(data);
    if (!(s > 1e-12 * Math.max(1, Math.abs(m)))) return null;
    const z = [...data].sort((a, b) => a - b).map(x => (x - m) / s);
    let S = 0;
    for (let i = 0; i < n; i++) S += (2 * i + 1) * (logPhi(z[i]) + logPhi(-z[n - 1 - i]));
    const A2 = -n - S / n, adj = A2 * (1 + 0.75 / n + 2.25 / (n * n));
    // the fitted curve for the upper tail is only valid up to about 10, where p is already near zero
    const band = adj >= 10 ? 4 : adj >= 0.6 ? 3 : adj >= 0.34 ? 2 : adj >= 0.2 ? 1 : 0;
    const p = band === 4 ? 3.7e-24
      : band === 3 ? Math.exp(1.2937 - 5.709 * adj + 0.0186 * adj * adj)
      : band === 2 ? Math.exp(0.9177 - 4.279 * adj - 1.38 * adj * adj)
      : band === 1 ? 1 - Math.exp(-8.318 + 42.796 * adj - 59.938 * adj * adj)
      : 1 - Math.exp(-13.436 + 101.14 * adj - 223.73 * adj * adj);
    return { n, mean: m, sd: s, sum: S, A2, A2adj: adj, p, band, zMin: z[0], zMax: z[n - 1], normal: p >= 0.05 };
  }
  // Normal probability plot: sorted values against normal quantiles at Blom positions (i - 0.375)/(n + 0.25)
  function probPlotPoints(data) {
    const n = data.length;
    return [...data].sort((a, b) => a - b).map((x, i) => { const p = (i + 1 - 0.375) / (n + 0.25); return { x, p, z: normalQuantile(p) }; });
  }

  // Degrees of freedom behind the within-subgroup sigma. A sigma from ranges carries less information than
  // n - 1 would suggest, so its interval has to be wider: 0.9 k (n - 1) for R-bar, 0.62 (N - 1) for a moving range of 2.
  const withinDf = r => r.kind === 'imr' ? 0.62 * (r.k - 1) : 0.9 * r.k * (r.n - 1);
  // Two-sided confidence intervals. Cp and Pp: chi-square interval. Cpk and Ppk: Bissell (1990) normal approximation.
  function capabilityCI(cap, dfWithin, level = 0.95) {
    const a = 1 - level, z = normalQuantile(1 - a / 2), n = cap.n;
    const ok = v => v !== null && Number.isFinite(v);
    const spread = nu => ({ nu, chiLo: chiSquareQuantile(a / 2, nu), chiHi: chiSquareQuantile(1 - a / 2, nu) });
    const W = spread(dfWithin), O = spread(n - 1);
    const potential = (v, q) => ok(v) ? { lo: v * Math.sqrt(q.chiLo / q.nu), hi: v * Math.sqrt(q.chiHi / q.nu) } : null;
    const actual = (v, q) => { if (!ok(v)) return null; const se = Math.sqrt(1 / (9 * n) + v * v / (2 * q.nu)); return { lo: v - z * se, hi: v + z * se, se }; };
    return { level, z, n, within: W, overall: O, Cp: potential(cap.Cp, W), Cpk: actual(cap.Cpk, W), Pp: potential(cap.Pp, O), Ppk: actual(cap.Ppk, O) };
  }
  // Usual minimums: 30 single values, or 25 subgroups for X-bar and R
  function sampleSizeCheck(r) {
    return r.kind === 'xbar' ? { small: r.k < 25 || r.k * r.n < 30, have: r.k, need: 25, unit: 'subgroups' }
      : { small: r.k < 30, have: r.k, need: 30, unit: 'values' };
  }
  // Which specification limit is closer to the mean, so sets Cpk and Ppk
  function limitingSide(cap) {
    if (!cap.zL && !cap.zU) return null;
    if (!cap.zL) return 'USL';
    if (!cap.zU) return 'LSL';
    return Math.abs(cap.zU.o - cap.zL.o) < 1e-6 ? 'both' : cap.zU.o < cap.zL.o ? 'USL' : 'LSL';
  }
  // One plain-words line on Ppk against the common 1.33 benchmark
  function capabilityVerdict(cap, ci, goal = 1.33) {
    if (!ci.Ppk) return { level: 'none', side: limitingSide(cap), text: 'Ppk is not defined for this data, because the values do not vary.' };
    const f = v => v.toFixed(2), side = limitingSide(cap), v = cap.Ppk, { lo, hi } = ci.Ppk;
    const head = `Ppk ${f(v)} (${Math.round(ci.level * 100)}% interval ${f(lo)} to ${f(hi)}).`;
    const near = side === 'both' ? 'The mean sits midway between LSL and USL.'
      : `The limiting side is the ${side === 'USL' ? 'upper limit (USL)' : 'lower limit (LSL)'}.`;
    const fix = v < 0 ? 'the mean is outside the specification and has to move first'
      : cap.Pp === null ? `the process needs less variation or a mean further from the ${side}`
      : cap.Pp >= goal ? 'the process needs centering'
      : cap.Pp - v > 0.1 * cap.Pp ? 'the process needs less variation and better centering'
      : 'the process needs less variation';
    let level, body;
    if (lo >= goal) { level = 'good'; body = `Meets the common ${goal} benchmark, even at the low end of the interval.`; }
    else if (v >= goal) { level = 'mid'; body = `Meets the common ${goal} benchmark, but the interval reaches below it, so more data is needed to be sure.`; }
    else if (hi >= goal) { level = 'mid'; body = `Below the common ${goal} benchmark, so ${fix}. The interval still reaches ${goal}, so more data would settle it.`; }
    else { level = 'bad'; body = v < 0 ? `Below the common ${goal} benchmark: ${fix}.` : `Below the common ${goal} benchmark, so ${fix}.`; }
    return { level, side, text: `${head} ${body} ${near}` };
  }
  // Box-Cox power transformation: the lambda in [-5, 5] with the highest normal likelihood, positive data only.
  // A suggestion for skewed data; the capability figures are never changed by it.
  function boxCox(data) {
    if (data.length < 8 || data.some(x => !(x > 0))) return null;
    const n = data.length, logs = data.map(Math.log), g = mean(logs), u = logs.map(v => v - g);
    if (!(sd(u) > 0)) return null;
    const tr = l => u.map(v => Math.abs(l) < 1e-9 ? v : Math.expm1(l * v) / l);
    const ll = l => { const y = tr(l), m = mean(y); return -n / 2 * Math.log(sum(y.map(v => (v - m) ** 2)) / n); };
    let best = -5; for (let l = -5; l <= 5.0001; l += 0.1) if (ll(l) > ll(best)) best = l;
    let a = Math.max(-5, best - 0.1), b = Math.min(5, best + 0.1); const r = (Math.sqrt(5) - 1) / 2;
    while (b - a > 1e-7) { const c = b - r * (b - a), d = a + r * (b - a); if (ll(c) > ll(d)) b = d; else a = c; }
    const lambda = (a + b) / 2, after = andersonDarling(tr(lambda));
    return { lambda, atEdge: Math.abs(lambda) > 4.99, after };
  }
  return { K, mean, sd, parseCSV, numericColumns, column, westernElectric, beyond, xbarR, xbarRGroups, groupByLabel, imr, pChart, capability, histogram, Phi, erfc,
    logPhi, normalQuantile, chiSquareCDF, wilsonHilferty, chiSquareQuantile, andersonDarling, probPlotPoints, withinDf, capabilityCI, sampleSizeCheck, limitingSide, capabilityVerdict, boxCox };
})();
if (typeof module !== 'undefined') module.exports = SPC;
