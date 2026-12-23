/* Time Study Studio: calculation engine.
   Plain JavaScript, no dependencies. Works in the browser (window.TimeStudy)
   and in Node (module.exports) so the math can be unit tested. */
(function (root) {
  'use strict';

  function clean(readings) {
    return (readings || [])
      .map(Number)
      .filter(function (x) { return isFinite(x) && x > 0; });
  }

  function mean(xs) {
    if (!xs.length) return NaN;
    var s = 0;
    for (var i = 0; i < xs.length; i++) s += xs[i];
    return s / xs.length;
  }

  // Sample standard deviation (n - 1 in the denominator).
  function stdev(xs) {
    if (xs.length < 2) return 0;
    var m = mean(xs), s = 0;
    for (var i = 0; i < xs.length; i++) s += (xs[i] - m) * (xs[i] - m);
    return Math.sqrt(s / (xs.length - 1));
  }

  // Readings outside mean +/- k standard deviations are flagged (not deleted).
  function flagOutliers(xs, k) {
    var m = mean(xs), sd = stdev(xs), out = [];
    if (!(sd > 0)) return out;
    for (var i = 0; i < xs.length; i++) {
      if (Math.abs(xs[i] - m) > k * sd) out.push(i);
    }
    return out;
  }

  // Number of readings needed so the mean is within +/- accuracy of the true
  // mean at the chosen confidence (normal approximation):
  //   n = (z * s / (accuracy * mean))^2
  function requiredSamples(m, sd, z, accuracy) {
    if (!(m > 0) || !(accuracy > 0)) return NaN;
    if (!(sd > 0)) return 1;
    return Math.ceil(Math.pow((z * sd) / (accuracy * m), 2));
  }

  // allowancePct is a fraction (0.14 = 14 %).
  // basis 'normal'  : ST = NT * (1 + A)   allowance as a share of normal time
  // basis 'workday' : ST = NT / (1 - A)   allowance as a share of the workday
  function standardTime(normal, allowance, basis) {
    if (basis === 'workday') {
      if (allowance >= 1) return NaN;
      return normal / (1 - allowance);
    }
    return normal * (1 + allowance);
  }

  /* element: { name, readings:[sec], rating: percent, frequency: per cycle }
     opts: { allowance, basis, z, accuracy, k, excludeFlagged } */
  function analyzeElement(el, opts) {
    var all = clean(el.readings);
    var flagged = flagOutliers(all, opts.k);
    var used = opts.excludeFlagged
      ? all.filter(function (_, i) { return flagged.indexOf(i) === -1; })
      : all.slice();
    var m = mean(used);
    var sd = stdev(used);
    var rating = (Number(el.rating) || 100) / 100;
    var freq = Number(el.frequency);
    if (!(freq > 0)) freq = 1;
    var normal = m * rating;
    var std = standardTime(normal, opts.allowance, opts.basis);
    var need = requiredSamples(m, sd, opts.z, opts.accuracy);
    return {
      name: el.name,
      nAll: all.length,
      n: used.length,
      readings: all,
      flagged: flagged,
      mean: m,
      sd: sd,
      cv: m > 0 ? sd / m : NaN,
      rating: rating,
      frequency: freq,
      normal: normal,
      standard: std,
      normalPerUnit: normal * freq,
      standardPerUnit: std * freq,
      required: need,
      enough: used.length >= need
    };
  }

  /* study: { elements:[...], allowance, basis, z, accuracy, k, excludeFlagged,
              shiftMinutes, breakMinutes, demandPerShift } */
  function analyzeStudy(study) {
    var opts = {
      allowance: Number(study.allowance) || 0,
      basis: study.basis === 'workday' ? 'workday' : 'normal',
      z: Number(study.z) || 1.96,
      accuracy: Number(study.accuracy) || 0.05,
      k: Number(study.k) || 2,
      excludeFlagged: !!study.excludeFlagged
    };
    var rows = (study.elements || []).map(function (el) { return analyzeElement(el, opts); });
    var valid = rows.filter(function (r) { return r.n > 0; });
    var normalUnit = 0, standardUnit = 0;
    valid.forEach(function (r) { normalUnit += r.normalPerUnit; standardUnit += r.standardPerUnit; });

    var availableSec = Math.max(0, (Number(study.shiftMinutes) || 0) - (Number(study.breakMinutes) || 0)) * 60;
    var demand = Number(study.demandPerShift) || 0;
    var takt = demand > 0 ? availableSec / demand : NaN;
    var unitsPerHour = standardUnit > 0 ? 3600 / standardUnit : NaN;
    var unitsPerShiftOneOperator = standardUnit > 0 ? availableSec / standardUnit : NaN;
    var laborHours = demand > 0 ? (standardUnit * demand) / 3600 : NaN;
    var operatorsExact = takt > 0 ? standardUnit / takt : NaN;

    return {
      options: opts,
      rows: rows,
      normalPerUnit: normalUnit,
      standardPerUnit: standardUnit,
      unitsPerHour: unitsPerHour,
      availableSec: availableSec,
      unitsPerShiftOneOperator: unitsPerShiftOneOperator,
      takt: takt,
      laborHours: laborHours,
      operatorsExact: operatorsExact,
      operatorsNeeded: isFinite(operatorsExact) ? Math.ceil(operatorsExact - 1e-9) : NaN,
      allEnough: valid.length > 0 && valid.every(function (r) { return r.enough; }),
      missingElements: rows.length - valid.length
    };
  }

  var api = {
    mean: mean,
    stdev: stdev,
    flagOutliers: flagOutliers,
    requiredSamples: requiredSamples,
    standardTime: standardTime,
    analyzeElement: analyzeElement,
    analyzeStudy: analyzeStudy
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.TimeStudy = api;
})(this);
