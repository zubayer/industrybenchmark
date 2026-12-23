/* Time Study Studio: capacity engine.
   Loads weekly demand onto machines and work centers. Plain JavaScript, no dependencies.
   Works in the browser (window.Capacity) and in Node (module.exports), like calc.js.

   plan: { isSample, name, operatorMinutes, demandChange,
           resources: [{ id, name, machines, shifts, minutes, days, efficiency }],
           products:  [{ id, name, demand, steps: [{ resource, minutes, study }] }],
           studies:   [{ id, name, operation, seconds, date, isSample, missing, enough }] }
   A step is one visit of a product to a resource. Its minutes per unit are typed,
   or come from a time study when "study" holds the id of one. */
(function (root) {
  'use strict';

  var DAY = 1440, WEEK = 7 * DAY, TINY = 1e-9, MAX_ROWS = 200;

  function number(v) {
    if (typeof v === 'number') return v;
    return typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  }
  function text(v, max) { return (typeof v === 'string' || typeof v === 'number' ? String(v) : '').trim().slice(0, max || 80); }
  function byId(list, id) { return list.filter(function (x) { return x.id === id; })[0]; }

  // ---------- time studies ----------
  /* Standard time per unit of a saved study, worked out exactly as the Time study tab does.
     A study file that lacks an allowance gets the same starting values the app gives it. */
  function studyTime(study, TS, isFile) {
    if (!study || !Array.isArray(study.elements)) return null;
    var s = {}, start = { allowanceP: 5, allowanceF: 4, allowanceD: 5 };
    Object.keys(study).forEach(function (k) { s[k] = study[k]; });
    if (isFile) Object.keys(start).forEach(function (k) { if (s[k] === undefined) s[k] = start[k]; });
    s.allowance = ((+s.allowanceP || 0) + (+s.allowanceF || 0) + (+s.allowanceD || 0)) / 100;
    var r = TS.analyzeStudy(s);
    if (!(r.standardPerUnit > 0) || !isFinite(r.standardPerUnit)) return null;
    return {
      name: text(s.name) || text(s.operation) || 'Study without a name',
      operation: text(s.operation), date: text(s.date, 10), seconds: r.standardPerUnit,
      isSample: !!s.isSample, missing: r.missingElements, enough: r.allEnough
    };
  }
  function sameStudy(a, b) { return a.name === b.name && a.operation === b.operation; }

  function stepMinutes(step, studies) {
    var s = step.study && byId(studies, step.study);
    return s ? s.seconds / 60 : number(step.minutes);
  }

  // ---------- checks ----------
  function range(v, min, max, above) { return isFinite(v) && (above ? v > min : v >= min) && v <= max; }

  /* Every entry that can't be used, in words. The result is only shown when this list is empty,
     so a half-typed plan never gives a number that looks right. */
  function check(plan) {
    var out = [];
    function bad(key, where, message) { out.push({ key: key, where: where, text: message }); }
    function names(list, prefix, what) {
      var seen = {};
      list.forEach(function (x, i) {
        var n = text(x.name).toLowerCase(), where = text(x.name) || what + ' ' + (i + 1);
        if (!n) bad(prefix + x.id + '-name', where, 'Give it a name.');
        else if (seen['=' + n]) bad(prefix + x.id + '-name', where, 'This name is used twice.');
        seen['=' + n] = true;
      });
    }
    if (!range(number(plan.operatorMinutes), 0, WEEK, true)) bad('operatorMinutes', 'People', 'Type the minutes one person works in a week, above 0.');
    if (!range(number(plan.demandChange), -20, 20)) bad('demandChange', 'What if', 'Pick a change from −20% to +20%.');
    names(plan.resources, '', 'Resource');
    plan.resources.forEach(function (r, i) {
      var where = text(r.name) || 'Resource ' + (i + 1), m = number(r.machines), s = number(r.shifts), t = number(r.minutes);
      if (!range(m, 1, 1000) || m % 1) bad(r.id + '-machines', where, 'Type a whole number, 1 or more.');
      if (!range(s, 0, 24, true)) bad(r.id + '-shifts', where, 'Type the shifts a day, above 0.');
      if (!range(t, 0, DAY, true)) bad(r.id + '-minutes', where, 'Type the minutes, above 0 and up to 1,440.');
      else if (range(s, 0, 24, true) && s * t > DAY + TINY) bad(r.id + '-minutes', where, 'These shifts are longer than a day (1,440 minutes).');
      if (!range(number(r.days), 0, 7, true)) bad(r.id + '-days', where, 'Type the days a week, above 0 and up to 7.');
      if (!range(number(r.efficiency), 0, 150, true)) bad(r.id + '-efficiency', where, 'Type a percentage above 0 and up to 150.');
    });
    names(plan.products, '', 'Product');
    plan.products.forEach(function (p, i) {
      var where = text(p.name) || 'Product ' + (i + 1);
      if (!range(number(p.demand), 0, 1e9)) bad(p.id + '-demand', where, 'Type the units a week, 0 or more.');
      p.steps.forEach(function (step, j) {
        if (!byId(plan.resources, step.resource)) bad(p.id + '-' + j + '-resource', where, 'Pick a resource.');
        if (!range(stepMinutes(step, plan.studies), 0, 1e6, true)) bad(p.id + '-' + j + '-time', where, 'Type the minutes per unit, above 0.');
      });
    });
    return out;
  }

  // ---------- loading ----------
  // The tiny step down keeps calculator noise from adding a person; max turns -0 into 0.
  function wholePeople(x) { return Math.max(0, Math.ceil(x - TINY)); }
  function utilization(required, r, extra) {
    var e = extra || {};
    return required / ((r.machines + (e.machines || 0)) * (r.shifts + (e.shifts || 0)) * r.minutes * (r.days + (e.days || 0)) * r.efficiency);
  }

  /* required      = sum of demand x standard minutes
     available     = machines x shifts x minutes x days
     effective     = available x efficiency (the standard minutes that time can produce)
     utilization   = required / effective
     overtime      = (required - effective) / efficiency, in clock minutes
     people        = required / (minutes per person per week x efficiency), rounded up */
  function load(plan) {
    var problems = check(plan);
    if (problems.length) return { problems: problems };
    var perPerson = number(plan.operatorMinutes), factor = 1 + number(plan.demandChange) / 100;

    var rows = plan.resources.map(function (raw) {
      var r = { id: raw.id, name: text(raw.name), machines: number(raw.machines), shifts: number(raw.shifts), minutes: number(raw.minutes),
        days: number(raw.days), efficiency: number(raw.efficiency) / 100 };
      r.parts = [];
      r.required = 0;
      plan.products.forEach(function (p) {
        var units = number(p.demand) * factor, minutes = 0;
        p.steps.forEach(function (step) { if (step.resource === r.id) minutes += units * stepMinutes(step, plan.studies); });
        if (minutes > 0) r.parts.push({ name: text(p.name), minutes: minutes });
        r.required += minutes;
      });
      r.available = r.machines * r.shifts * r.minutes * r.days;
      r.effective = r.available * r.efficiency;
      r.utilization = r.required / r.effective;
      r.over = r.utilization > 1 + TINY;
      r.overtime = r.over ? (r.required - r.effective) / r.efficiency : 0;
      r.peopleExact = r.required / (perPerson * r.efficiency);
      r.people = wholePeople(r.peopleExact);
      r.ways = r.over ? waysToFit(r) : null;
      return r;
    });

    var top = rows.reduce(function (m, r) { return Math.max(m, r.utilization); }, 0);
    function sum(key) { return rows.reduce(function (s, r) { return s + r[key]; }, 0); }
    return {
      problems: [], rows: rows, highest: top,
      bottlenecks: top > 0 ? rows.filter(function (r) { return r.utilization >= top * (1 - TINY); }) : [],
      room: top > 0 ? 1 / top - 1 : Infinity,
      required: sum('required'), effective: sum('effective'), overtime: sum('overtime'),
      people: sum('people'), peopleShared: wholePeople(sum('peopleExact')),
      notCounted: plan.products.filter(function (p) { return number(p.demand) > 0 && !p.steps.length; }).map(function (p) { return text(p.name); })
    };
  }

  /* What each single change would do to an overloaded resource. It gives no pick, because costs aren't known here. */
  function waysToFit(r) {
    var perDay = r.overtime / r.machines / r.days;
    return {
      overtimePerDay: perDay,
      overtimeFits: r.overtime <= r.machines * WEEK - r.available + TINY,
      overtimeNeedsDaysOff: perDay > DAY - r.shifts * r.minutes + TINY,
      shift: (r.shifts + 1) * r.minutes <= DAY + TINY ? utilization(r.required, r, { shifts: 1 }) : null,
      day: r.days + 1 <= 7 ? utilization(r.required, r, { days: 1 }) : null,
      machine: utilization(r.required, r, { machines: 1 })
    };
  }

  // ---------- saving ----------
  /* Rebuilds a plan from storage or a file: known fields only, fresh ids, links kept. Throws when it isn't a plan. */
  function readPlan(o) {
    if (!o || !Array.isArray(o.resources) || !Array.isArray(o.products)) throw new Error('Not a capacity plan');
    function keep(v) { var n = number(v); return isFinite(n) ? n : ''; }
    function list(a) { return (Array.isArray(a) ? a : []).filter(function (x) { return x && typeof x === 'object'; }).slice(0, MAX_ROWS); }
    var resourceIds = {}, studyIds = {};
    var plan = { isSample: o.isSample === true, name: text(o.name), operatorMinutes: keep(o.operatorMinutes), demandChange: range(number(o.demandChange), -20, 20) ? number(o.demandChange) : 0 };
    plan.studies = list(o.studies).filter(function (s) { return range(number(s.seconds), 0, 6e7, true); }).map(function (s, i) {
      studyIds['=' + s.id] = 's' + (i + 1);
      return { id: 's' + (i + 1), name: text(s.name) || 'Study without a name', operation: text(s.operation), date: text(s.date, 10), seconds: number(s.seconds),
        isSample: s.isSample === true, missing: number(s.missing) || 0, enough: s.enough === true };
    });
    plan.resources = list(o.resources).map(function (r, i) {
      resourceIds['=' + r.id] = 'r' + (i + 1);
      return { id: 'r' + (i + 1), name: text(r.name), machines: keep(r.machines === undefined ? 1 : r.machines), shifts: keep(r.shifts), minutes: keep(r.minutes), days: keep(r.days), efficiency: keep(r.efficiency) };
    });
    plan.products = list(o.products).map(function (p, i) {
      return { id: 'p' + (i + 1), name: text(p.name), demand: keep(p.demand), steps: list(p.steps).map(function (s) {
        return { resource: resourceIds['=' + s.resource] || '', minutes: keep(s.minutes), study: studyIds['=' + s.study] || '' };
      }) };
    });
    return plan;
  }

  function nextId(list, letter) {
    return letter + (1 + list.reduce(function (m, x) { return Math.max(m, +x.id.slice(1) || 0); }, 0));
  }

  // ---------- CSV ----------
  // A cell that starts like a formula gets a leading ' so a spreadsheet shows it as text.
  function csvCell(v) {
    var s = String(v === undefined || v === null ? '' : v);
    if (typeof v !== 'number' && /^[\s]*[=+\-@]/.test(s)) s = "'" + s;
    return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }
  function round(x, d) { var f = Math.pow(10, d); return Math.round(x * f) / f; }

  function toCsv(plan) {
    var res = load(plan), lines = [];
    if (res.problems.length) return null;
    if (plan.isSample) lines.push(['NOTE', 'Sample plan: made-up numbers for demonstration']);
    lines.push(['Capacity plan', plan.name], ['Demand change %', number(plan.demandChange)], ['Minutes per person per week', number(plan.operatorMinutes)], []);
    lines.push(['Resource', 'Machines', 'Shifts per day', 'Minutes per shift', 'Days per week', 'Efficiency %', 'Required min', 'Available min', 'Effective available min',
      'Utilization %', 'Overtime clock min', 'People exact', 'People needed', 'Bottleneck']);
    res.rows.forEach(function (r) {
      lines.push([r.name, r.machines, r.shifts, r.minutes, r.days, round(r.efficiency * 100, 4), round(r.required, 2), round(r.available, 2), round(r.effective, 2),
        round(r.utilization * 100, 2), round(r.overtime, 2), round(r.peopleExact, 3), r.people, res.bottlenecks.indexOf(r) !== -1 ? 'Yes' : '']);
    });
    lines.push(['All resources', '', '', '', '', '', round(res.required, 2), '', round(res.effective, 2), '', round(res.overtime, 2), '', res.people, ''], []);
    lines.push(['Product', 'Weekly demand', 'Resource', 'Minutes per unit', 'Time from', 'Required min']);
    plan.products.forEach(function (p) {
      if (!p.steps.length) lines.push([text(p.name), number(p.demand), '', '', 'No times', 0]);
      p.steps.forEach(function (s) {
        var m = stepMinutes(s, plan.studies), study = byId(plan.studies, s.study);
        lines.push([text(p.name), number(p.demand), text(byId(plan.resources, s.resource).name), round(m, 5), study ? 'Study: ' + study.name : 'Typed',
          round(number(p.demand) * (1 + number(plan.demandChange) / 100) * m, 2)]);
      });
    });
    return lines.map(function (l) { return l.map(csvCell).join(','); }).join('\r\n');
  }

  var api = { studyTime: studyTime, sameStudy: sameStudy, stepMinutes: stepMinutes, check: check, load: load, readPlan: readPlan, nextId: nextId, toCsv: toCsv };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Capacity = api;
})(this);
