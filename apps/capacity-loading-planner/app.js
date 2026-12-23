/* Time Study Studio: user interface. Depends on calc.js (window.TimeStudy). */
(function () {
  'use strict';
  var TS = window.TimeStudy;
  var KEY = 'timeStudyStudio.v1';
  var $ = function (id) { return document.getElementById(id); };

  function blank() {
    return {
      isSample: false, name: '', operation: '', observer: '', date: '',
      allowanceP: 5, allowanceF: 4, allowanceD: 5, basis: 'normal',
      z: 1.96, accuracy: 0.05, k: 2, excludeFlagged: false,
      shiftMinutes: 480, breakMinutes: 50, demandPerShift: 0,
      elements: [{ name: 'Element 1', frequency: 1, rating: 100, readings: [] }]
    };
  }
  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  var state = null;
  try { state = JSON.parse(localStorage.getItem(KEY)); } catch (e) { state = null; }
  // First visit opens on the labeled sample so the tool is shown mid-use.
  if (!state || !Array.isArray(state.elements)) state = clone(window.TIME_STUDY_SAMPLE);
  var hot = window.claude && window.claude.hot;

  function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) {} }
  function say(t) { $('msg').textContent = t; }
  function ask(text, onYes) {
    var d = $('dlg');
    if (!d || typeof d.showModal !== 'function') { if (window.confirm(text)) onYes(); return; }
    $('dlgText').textContent = text;
    $('dlgYes').onclick = function () { d.close(); onYes(); };
    $('dlgNo').onclick = function () { d.close(); };
    d.showModal();
  }
  function fmt(x, d) { return isFinite(x) ? x.toFixed(d === undefined ? 2 : d) : '–'; }
  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function parseReadings(txt) {
    return String(txt).split(/[\s,;]+/).map(Number).filter(function (x) { return isFinite(x) && x > 0; });
  }
  function studyInput() {
    var s = clone(state);
    s.allowance = ((+s.allowanceP || 0) + (+s.allowanceF || 0) + (+s.allowanceD || 0)) / 100;
    return s;
  }

  // ---------- setup fields ----------
  var fields = ['name', 'operation', 'observer', 'date', 'allowanceP', 'allowanceF', 'allowanceD',
    'basis', 'z', 'accuracy', 'k', 'shiftMinutes', 'breakMinutes', 'demandPerShift'];
  var numeric = { allowanceP: 1, allowanceF: 1, allowanceD: 1, z: 1, k: 1, shiftMinutes: 1, breakMinutes: 1, demandPerShift: 1 };

  function loadFields() {
    fields.forEach(function (f) {
      if (f === 'accuracy') $(f).value = Math.round((state.accuracy || 0.05) * 100);
      else if (f === 'z') $(f).value = String(state.z);
      else $(f).value = state[f] === undefined ? '' : state[f];
    });
    $('excludeFlagged').checked = !!state.excludeFlagged;
    $('sampleBanner').hidden = !state.isSample;
  }
  fields.forEach(function (f) {
    $(f).addEventListener('input', function () {
      var v = $(f).value;
      if (f === 'accuracy') state.accuracy = (+v || 5) / 100;
      else state[f] = numeric[f] ? (+v || 0) : v;
      save(); render(false);
    });
  });
  $('excludeFlagged').addEventListener('change', function () { state.excludeFlagged = $('excludeFlagged').checked; save(); render(false); });

  // ---------- elements table ----------
  function buildTable() {
    var tb = document.querySelector('#elTable tbody');
    tb.textContent = '';
    state.elements.forEach(function (e, i) {
      var tr = el('tr');
      tr.appendChild(el('td', null, String(i + 1)));
      var tdName = el('td'); var inName = el('input', { type: 'text', 'aria-label': 'Element name' }); inName.value = e.name;
      inName.addEventListener('input', function () { e.name = inName.value; save(); render(false); });
      tdName.appendChild(inName); tr.appendChild(tdName);
      var tdF = el('td'); var inF = el('input', { type: 'number', min: '0.001', step: '0.05', 'aria-label': 'Frequency per unit' }); inF.value = e.frequency;
      inF.addEventListener('input', function () { e.frequency = +inF.value || 1; save(); render(false); });
      tdF.appendChild(inF); tr.appendChild(tdF);
      var tdR = el('td'); var inR = el('input', { type: 'number', min: '50', max: '150', step: '5', 'aria-label': 'Performance rating percent' }); inR.value = e.rating;
      inR.addEventListener('input', function () { e.rating = +inR.value || 100; save(); render(false); });
      tdR.appendChild(inR); tr.appendChild(tdR);
      var tdT = el('td'); var ta = el('textarea', { 'aria-label': 'Readings in seconds' }); ta.value = (e.readings || []).join(', ');
      var flag = el('div', { 'class': 'flagtxt' });
      ta.addEventListener('change', function () { e.readings = parseReadings(ta.value); ta.value = e.readings.join(', '); save(); render(false); });
      tdT.appendChild(ta); tdT.appendChild(flag); tr.appendChild(tdT);
      ['n', 'mean', 'sd', 'normal', 'standard', 'need'].forEach(function (c) { tr.appendChild(el('td', { 'class': 'num', 'data-c': c })); });
      var tdX = el('td'); var bx = el('button', { type: 'button', 'class': 'del', 'aria-label': 'Remove element' }, '✕');
      bx.addEventListener('click', function () { state.elements.splice(i, 1); if (!state.elements.length) state.elements.push(blank().elements[0]); save(); render(true); });
      tdX.appendChild(bx); tr.appendChild(tdX);
      tb.appendChild(tr);
    });
  }

  function fillTable(res) {
    var trs = document.querySelectorAll('#elTable tbody tr');
    res.rows.forEach(function (r, i) {
      var tr = trs[i]; if (!tr) return;
      var set = function (c, v) { tr.querySelector('[data-c="' + c + '"]').textContent = v; };
      set('n', r.n + (r.nAll !== r.n ? ' of ' + r.nAll : ''));
      set('mean', fmt(r.mean)); set('sd', fmt(r.sd)); set('normal', fmt(r.normal)); set('standard', fmt(r.standard));
      var needCell = tr.querySelector('[data-c="need"]');
      needCell.textContent = isFinite(r.required) ? String(r.required) : '–';
      needCell.className = 'num ' + (r.n ? (r.enough ? 'ok' : 'bad') : '');
      needCell.title = r.n ? (r.enough ? 'Enough readings' : 'Take ' + (r.required - r.n) + ' more') : '';
      var flag = tr.querySelector('.flagtxt');
      flag.textContent = r.flagged.length ? 'Flagged: ' + r.flagged.map(function (j) { return r.readings[j]; }).join(', ') + ' s' : '';
    });
  }

  // ---------- results ----------
  function kpi(label, value) {
    var d = el('div', { 'class': 'kpi' });
    d.appendChild(el('div', { 'class': 'v' }, value));
    d.appendChild(el('div', { 'class': 'l' }, label));
    return d;
  }
  function renderKpis(res) {
    var k = $('kpis'); k.textContent = '';
    k.appendChild(kpi('Normal time per unit (s)', fmt(res.normalPerUnit)));
    k.appendChild(kpi('Standard time per unit (s)', fmt(res.standardPerUnit)));
    k.appendChild(kpi('Standard time per unit (min)', fmt(res.standardPerUnit / 60, 3)));
    k.appendChild(kpi('Units per hour, one operator', fmt(res.unitsPerHour, 1)));
    k.appendChild(kpi('Total allowance', fmt(res.options.allowance * 100, 1) + ' %'));
    var sc = $('sampleCheck');
    var short = res.rows.filter(function (r) { return r.n && !r.enough; });
    if (!res.rows.some(function (r) { return r.n; })) sc.textContent = 'Add readings to see results.';
    if (short.length) {
      sc.textContent = 'More readings needed for ' + short.map(function (r) { return '"' + r.name + '" (' + (r.required - r.n) + ' more)'; }).join(', ') +
        ' to be within ±' + Math.round(res.options.accuracy * 100) + ' % at the chosen confidence.';
      sc.className = 'note bad';
    } else if (res.rows.some(function (r) { return r.n; })) {
      sc.textContent = 'Every element has enough readings for ±' + Math.round(res.options.accuracy * 100) + ' % at the chosen confidence.';
      sc.className = 'note ok';
    } else sc.className = 'note';

    var c = $('capKpis'); c.textContent = '';
    c.appendChild(kpi('Available time per shift (min)', fmt(res.availableSec / 60, 0)));
    c.appendChild(kpi('Takt time (s per unit)', fmt(res.takt, 1)));
    c.appendChild(kpi('Units per shift, one operator', fmt(res.unitsPerShiftOneOperator, 0)));
    c.appendChild(kpi('Labor hours for demand', fmt(res.laborHours, 2)));
    c.appendChild(kpi('Operators needed (exact)', fmt(res.operatorsExact, 2)));
    c.appendChild(kpi('Operators needed (rounded up)', isFinite(res.operatorsNeeded) ? String(res.operatorsNeeded) : '–'));
  }

  var SVGNS = 'http://www.w3.org/2000/svg';
  function svg(tag, attrs, text) {
    var e = document.createElementNS(SVGNS, tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function barChart(res) {
    var box = $('barChart'); box.textContent = '';
    var rows = res.rows.filter(function (r) { return r.n; });
    if (!rows.length) return;
    var W = 760, rowH = 34, left = 210, top = 26, H = top + rows.length * rowH + 10;
    var max = Math.max.apply(null, rows.map(function (r) { return r.standardPerUnit; })) || 1;
    var s = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Observed, normal and standard time per unit by element' });
    var legend = [['Observed', '#94a3b8'], ['Normal', '#0f766e'], ['Standard', '#1f6feb']];
    legend.forEach(function (l, i) {
      s.appendChild(svg('rect', { x: left + i * 110, y: 6, width: 12, height: 12, fill: l[1], rx: 2 }));
      s.appendChild(svg('text', { x: left + i * 110 + 16, y: 16 }, l[0]));
    });
    rows.forEach(function (r, i) {
      var y = top + i * rowH, sc = (W - left - 60) / max;
      var name = r.name.length > 30 ? r.name.slice(0, 29) + '…' : r.name;
      s.appendChild(svg('text', { x: 4, y: y + 18 }, name));
      [[r.mean * r.frequency, '#94a3b8'], [r.normalPerUnit, '#0f766e'], [r.standardPerUnit, '#1f6feb']].forEach(function (b, j) {
        s.appendChild(svg('rect', { x: left, y: y + 3 + j * 9, width: Math.max(1, b[0] * sc), height: 8, fill: b[1], rx: 2 }));
      });
      s.appendChild(svg('text', { x: left + r.standardPerUnit * sc + 6, y: y + 25 }, fmt(r.standardPerUnit) + ' s'));
    });
    box.appendChild(s);
  }

  function runChart(res) {
    var sel = $('runSel'), keep = sel.value;
    sel.textContent = '';
    res.rows.forEach(function (r, i) { var o = el('option', { value: String(i) }, (i + 1) + '. ' + r.name); sel.appendChild(o); });
    if (keep && +keep < res.rows.length) sel.value = keep;
    var box = $('runChart'); box.textContent = '';
    var r = res.rows[+sel.value || 0];
    if (!r || r.readings.length < 2) { box.appendChild(el('p', { 'class': 'hint' }, 'Needs at least 2 readings.')); return; }
    var xs = r.readings, m = TS.mean(xs), sd = TS.stdev(xs), k = res.options.k;
    var W = 760, H = 230, L = 46, R = 90, T = 14, B = 30;
    var lo = Math.min(Math.min.apply(null, xs), m - k * sd), hi = Math.max(Math.max.apply(null, xs), m + k * sd);
    var pad = (hi - lo) * 0.08 || 1; lo -= pad; hi += pad;
    var X = function (i) { return L + (i * (W - L - R)) / Math.max(1, xs.length - 1); };
    var Y = function (v) { return T + (hi - v) * (H - T - B) / (hi - lo); };
    var s = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Run chart of readings for ' + r.name });
    s.appendChild(svg('line', { x1: L, y1: H - B, x2: W - R, y2: H - B, stroke: '#94a3b8' }));
    [[m, 'Mean ' + fmt(m), '#0f766e', ''], [m + k * sd, '+' + k + 'σ ' + fmt(m + k * sd), '#b45309', '4 4'], [m - k * sd, '−' + k + 'σ ' + fmt(m - k * sd), '#b45309', '4 4']].forEach(function (ln) {
      s.appendChild(svg('line', { x1: L, y1: Y(ln[0]), x2: W - R, y2: Y(ln[0]), stroke: ln[2], 'stroke-dasharray': ln[3] }));
      s.appendChild(svg('text', { x: W - R + 4, y: Y(ln[0]) + 4 }, ln[1]));
    });
    var d = xs.map(function (v, i) { return (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1); }).join(' ');
    s.appendChild(svg('path', { d: d, fill: 'none', stroke: '#1f6feb', 'stroke-width': 2 }));
    xs.forEach(function (v, i) {
      var fl = r.flagged.indexOf(i) !== -1;
      var c = svg('circle', { cx: X(i), cy: Y(v), r: fl ? 5 : 3.5, fill: fl ? '#b91c1c' : '#1f6feb' });
      c.appendChild(svg('title', {}, 'Reading ' + (i + 1) + ': ' + v + ' s' + (fl ? ' (flagged)' : '')));
      s.appendChild(c);
      if (xs.length <= 30) s.appendChild(svg('text', { x: X(i) - 3, y: H - B + 16 }, String(i + 1)));
    });
    s.appendChild(svg('text', { x: 4, y: T + 8 }, 's'));
    box.appendChild(s);
  }
  $('runSel').addEventListener('change', function () { runChart(TS.analyzeStudy(studyInput())); });

  function render(rebuild) {
    if (rebuild) { buildTable(); loadFields(); }
    var res = TS.analyzeStudy(studyInput());
    fillTable(res); renderKpis(res); barChart(res); runChart(res); watchNext();
    return res;
  }

  // ---------- buttons ----------
  $('btnAdd').addEventListener('click', function () {
    state.elements.push({ name: 'Element ' + (state.elements.length + 1), frequency: 1, rating: 100, readings: [] });
    save(); render(true);
  });
  function replaceWith(fn) {
    var go = function () { state = fn(); save(); render(true); };
    if (hasData()) ask('Replace the current study? Save it first if you want to keep it.', go); else go();
  }
  $('btnSample').addEventListener('click', function () { replaceWith(function () { return clone(window.TIME_STUDY_SAMPLE); }); });
  $('btnNew').addEventListener('click', function () { replaceWith(blank); });
  function hasData() { return !state.isSample && state.elements.some(function (e) { return (e.readings || []).length; }); }

  function download(name, text, type) {
    var a = el('a'); a.href = URL.createObjectURL(new Blob([text], { type: type }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function csvCell(v) { var s = String(v === undefined || v === null ? '' : v); return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; }
  function slug() { return (state.name || 'time-study').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'time-study'; }

  function buildCsv() {
    var res = TS.analyzeStudy(studyInput()), lines = [];
    if (state.isSample) lines.push(['NOTE', 'Sample data: made-up readings for demonstration']);
    lines.push(['Study', state.name], ['Operation', state.operation], ['Observer', state.observer], ['Date', state.date],
      ['Allowance %', fmt(res.options.allowance * 100, 1)], ['Allowance basis', res.options.basis], []);
    lines.push(['Element', 'Frequency per unit', 'Rating %', 'Readings used', 'Mean s', 'Std dev s', 'Normal s', 'Standard s', 'Standard per unit s', 'Readings needed', 'Flagged readings', 'All readings']);
    res.rows.forEach(function (r) {
      lines.push([r.name, r.frequency, fmt(r.rating * 100, 0), r.n, fmt(r.mean, 3), fmt(r.sd, 3), fmt(r.normal, 3), fmt(r.standard, 3), fmt(r.standardPerUnit, 3),
        r.required, r.flagged.map(function (j) { return r.readings[j]; }).join(' '), r.readings.join(' ')]);
    });
    lines.push([], ['Normal time per unit s', fmt(res.normalPerUnit, 3)], ['Standard time per unit s', fmt(res.standardPerUnit, 3)],
      ['Units per hour', fmt(res.unitsPerHour, 2)], ['Takt time s', fmt(res.takt, 2)], ['Labor hours for demand', fmt(res.laborHours, 2)],
      ['Operators needed', isFinite(res.operatorsNeeded) ? res.operatorsNeeded : '']);
    return lines.map(function (l) { return l.map(csvCell).join(','); }).join('\n');
  }
  $('btnCsv').addEventListener('click', function () { download(slug() + '.csv', buildCsv(), 'text/csv'); say('CSV download started. If nothing downloads, use Copy CSV.'); });
  $('btnCopy').addEventListener('click', function () {
    try {
      navigator.clipboard.writeText(buildCsv()).then(function () { say('CSV copied. Paste it into Excel or Google Sheets.'); }, function () { say('Copy was blocked by the browser.'); });
    } catch (e) { say('Copy was blocked by the browser.'); }
  });
  $('btnJson').addEventListener('click', function () { download(slug() + '.json', JSON.stringify(state, null, 2), 'application/json'); });
  $('fileIn').addEventListener('change', function (ev) {
    var f = ev.target.files[0]; if (!f) return;
    var rd = new FileReader();
    rd.onload = function () {
      try {
        var o = JSON.parse(rd.result);
        if (!o || !Array.isArray(o.elements)) throw new Error('No elements');
        var b = blank();
        Object.keys(b).forEach(function (k) { if (o[k] !== undefined) b[k] = o[k]; });
        b.elements = o.elements.map(function (e) {
          return { name: String(e.name || ''), frequency: +e.frequency || 1, rating: +e.rating || 100, readings: parseReadings((e.readings || []).join(',')) };
        });
        state = b; save(); render(true);
      } catch (e) { say('That file is not a Time Study Studio study file.'); }
      ev.target.value = '';
    };
    rd.readAsText(f);
  });
  $('btnPrint').addEventListener('click', function () { window.print(); });

  // ---------- stopwatch ----------
  var watch = { running: false, t0: 0, last: 0, idx: 0, laps: [], timer: null };
  function cycleElements() {
    var out = [];
    state.elements.forEach(function (e, i) { if ((+e.frequency || 1) === 1) out.push(i); });
    return out;
  }
  function watchNext() {
    var ce = cycleElements();
    $('watchNext').textContent = ce.length ? state.elements[ce[watch.idx % ce.length]].name : 'none (set an element to frequency 1)';
  }
  function now() { return (window.performance && performance.now) ? performance.now() : Date.now(); }
  function tick() { $('watchTime').textContent = ((now() - watch.t0) / 1000).toFixed(1) + ' s'; }
  function setBtns() {
    $('btnStart').disabled = watch.running; $('btnLap').disabled = !watch.running;
    $('btnStop').disabled = !watch.running; $('btnUndo').disabled = !watch.laps.length;
  }
  $('btnStart').addEventListener('click', function () {
    if (!cycleElements().length) { say('Set at least one element to frequency 1 first.'); return; }
    watch.running = true; watch.t0 = now(); watch.last = watch.t0; watch.idx = 0;
    watch.timer = setInterval(tick, 100); setBtns(); watchNext();
  });
  function lap() {
    if (!watch.running) return;
    var t = now(), ce = cycleElements(), ei = ce[watch.idx % ce.length];
    var secs = Math.round((t - watch.last) / 100) / 10;
    watch.last = t;
    if (secs <= 0) return;
    state.elements[ei].readings = (state.elements[ei].readings || []).concat([secs]);
    watch.laps.push(ei); watch.idx++;
    var log = $('watchLog');
    log.insertBefore(el('div', null, 'Cycle ' + (Math.floor((watch.idx - 1) / ce.length) + 1) + ', ' + state.elements[ei].name + ': ' + secs + ' s'), log.firstChild);
    save(); render(true); setBtns();
  }
  $('btnLap').addEventListener('click', lap);
  $('btnStop').addEventListener('click', function () { watch.running = false; clearInterval(watch.timer); setBtns(); });
  $('btnUndo').addEventListener('click', function () {
    var ei = watch.laps.pop(); if (ei === undefined) return;
    state.elements[ei].readings.pop(); watch.idx = Math.max(0, watch.idx - 1);
    var log = $('watchLog'); if (log.firstChild) log.removeChild(log.firstChild);
    save(); render(true); setBtns();
  });
  document.addEventListener('keydown', function (ev) {
    if (ev.code === 'Space' && watch.running && !/INPUT|TEXTAREA|SELECT|BUTTON/.test(document.activeElement.tagName)) { ev.preventDefault(); lap(); }
  });

  function start(d) {
    if (d && Array.isArray(d.elements)) state = d;
    render(true); setBtns();
  }
  if (hot && typeof hot.snapshot === 'function') hot.snapshot(function () { return state; });
  if (hot && typeof hot.ready === 'function') hot.ready(start); else start(hot && hot.data);
})();
