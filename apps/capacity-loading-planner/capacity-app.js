/* Time Study Studio: the Capacity tab. Depends on calc.js, capacity.js and capacity-sample.js.
   It reads the study that app.js saves, and never writes to it. */
(function () {
  'use strict';
  var TS = window.TimeStudy, C = window.Capacity;
  var KEY = 'timeStudyStudio.capacity.v1', STUDY_KEY = 'timeStudyStudio.v1';
  var $ = function (id) { return document.getElementById(id); };
  var plan = null;

  function blank() {
    return C.readPlan({ operatorMinutes: 2150, demandChange: 0, studies: [],
      resources: [{ id: 1, name: 'Resource 1', machines: 1, shifts: 1, minutes: 430, days: 5, efficiency: 85 }],
      products: [{ id: 1, name: 'Product 1', demand: 0, steps: [] }] });
  }
  function sample() { return C.readPlan(window.CAPACITY_SAMPLE); }
  try { plan = C.readPlan(JSON.parse(localStorage.getItem(KEY))); } catch (e) { plan = null; }
  // First visit opens on the labeled sample, like the Time study tab.
  if (!plan) plan = sample();

  var cannotSave = false;
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(plan)); cannotSave = false; } catch (e) {
      if (!cannotSave) say('This browser isn’t saving the plan. Download a plan file to keep it.');
      cannotSave = true;
    }
  }
  function say(t) { $('cpMsg').textContent = t; }
  function sayStudy(t) { $('cpStudyMsg').textContent = t; }

  function el(tag, attrs, text) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { if (attrs[k] !== null) e.setAttribute(k, attrs[k]); });
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function add(parent) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) parent.appendChild(arguments[i]); return parent; }
  function find(list, id) { return list.filter(function (x) { return x.id === id; })[0]; }
  function fmt(x, d) { return x.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: d === undefined ? 1 : d }); }
  function count(n, one, many) { return fmt(n) + ' ' + (n === 1 ? one : many || one + 's'); }
  function joined(a) { return a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a[a.length - 1]; }
  // Never rounds an overloaded resource down to a harmless "100%", or a full one up to it.
  function pct(u) {
    var s = (u * 100).toFixed(1);
    if (s === '100.0' && u > 1 + 1e-9) return 'just over 100%';
    if (s === '100.0' && u < 1 - 1e-9) return 'just under 100%';
    return fmt(+s) + '%';
  }
  function ask(text, yes, onYes) {
    var d = $('cpDlg');
    if (typeof d.showModal !== 'function') { if (window.confirm(text)) onYes(); return; }
    $('cpDlgText').textContent = text; $('cpDlgYes').textContent = yes;
    $('cpDlgYes').onclick = function () { d.close(); onYes(); };
    $('cpDlgNo').onclick = function () { d.close(); };
    d.showModal();
  }

  // ---------- fields ----------
  /* One labeled entry. The key matches the key of a problem from capacity.js, so its message lands under it. */
  function field(key, label, control) {
    var id = 'cp-' + key;
    control.id = id;
    control.setAttribute('aria-describedby', id + '-error');
    return add(el('div', { 'class': 'cp-field' }), el('label', { 'for': id }, label), control, el('span', { 'class': 'cp-err', id: id + '-error' }));
  }
  function entry(owner, prop, isText, step) {
    var input = el('input', isText ? { type: 'text', maxlength: '80' } : { type: 'number', step: step || 'any', min: '0', inputmode: 'decimal' });
    input.value = owner[prop];
    input.addEventListener('input', function () {
      owner[prop] = isText ? input.value : (input.value === '' ? '' : +input.value);
      save(); render();
    });
    return input;
  }
  // The spoken label holds the current name, which render() keeps up to date for owners in the plan.
  function remove(before, owner, onClick) {
    var b = el('button', { type: 'button', 'class': 'cp-link', 'data-before': before, 'data-owner': owner.id, 'aria-label': before + owner.name }, 'Remove');
    b.addEventListener('click', onClick);
    return b;
  }
  function rebuild(focusId) {
    save(); build(); render();
    var target = focusId && $(focusId);
    if (target) { target.focus(); if (target.select) target.select(); }
  }

  function buildResources() {
    var box = $('cpResources'); box.textContent = '';
    plan.resources.forEach(function (r) {
      var set = el('fieldset', { 'class': 'cp-item' }), grid = el('div', { 'class': 'cp-fields' });
      add(grid, field(r.id + '-machines', 'Machines alike', entry(r, 'machines', false, '1')),
        field(r.id + '-shifts', 'Shifts a day', entry(r, 'shifts')),
        field(r.id + '-minutes', 'Minutes a shift', entry(r, 'minutes')),
        field(r.id + '-days', 'Days a week', entry(r, 'days')),
        field(r.id + '-efficiency', 'Efficiency %', entry(r, 'efficiency')));
      add(box, add(set, el('legend', { 'data-name': r.id }), field(r.id + '-name', 'Name', entry(r, 'name', true)), grid, remove('Remove ', r, function () {
        var users = plan.products.filter(function (p) { return p.steps.some(function (s) { return s.resource === r.id; }); });
        var go = function () {
          plan.resources = plan.resources.filter(function (x) { return x !== r; });
          plan.products.forEach(function (p) { p.steps = p.steps.filter(function (s) { return s.resource !== r.id; }); });
          rebuild('cpAddResource');
        };
        if (users.length) ask('Remove ' + (r.name || 'this resource') + '? Its times in ' + joined(users.map(function (p) { return p.name || 'a product without a name'; })) + ' go too.', 'Remove', go); else go();
      })));
    });
    $('cpPeople').textContent = '';
    add($('cpPeople'), field('operatorMinutes', 'Minutes one person works in a week', entry(plan, 'operatorMinutes')));
  }

  function buildStep(p, s, j) {
    var key = p.id + '-' + j, row = el('div', { 'class': 'cp-fields cp-step' });
    var where = el('select');
    add(where, el('option', { value: '' }, 'Pick a resource'));
    plan.resources.forEach(function (r) { add(where, el('option', { value: r.id, 'data-name': r.id }, r.name)); });
    where.value = s.resource;
    where.addEventListener('change', function () { s.resource = where.value; save(); render(); });

    var study = find(plan.studies, s.study), time = study ? el('input', { type: 'text', readonly: '' }) : entry(s, 'minutes');
    if (study) time.value = fmt(study.seconds / 60, 3);

    var from = el('select'), open = openStudy().time;
    add(from, el('option', { value: '' }, 'Typed'));
    plan.studies.forEach(function (x) { add(from, el('option', { value: x.id }, 'Study: ' + x.name + ' (' + fmt(x.seconds / 60, 3) + ' min)')); });
    if (open && !plan.studies.some(function (x) { return C.sameStudy(x, open); })) add(from, el('option', { value: 'open' }, 'Time study tab: ' + open.name + ' (' + fmt(open.seconds / 60, 3) + ' min)'));
    from.value = study ? study.id : '';
    from.addEventListener('change', function () {
      if (from.value === 'open') s.study = keepStudy(openStudy().time).id;
      else {
        if (study && !from.value) s.minutes = +(study.seconds / 60).toFixed(5);
        s.study = from.value;
      }
      rebuild('cp-' + key + '-from');
    });
    add(row, field(key + '-resource', 'Resource', where), field(key + '-time', 'Minutes a unit', time), field(key + '-from', 'Time from', from),
      remove('Remove this time of ', p, function () { p.steps.splice(j, 1); rebuild('cpAddStep-' + p.id); }));
    return row;
  }

  function buildProducts() {
    var box = $('cpProducts'); box.textContent = '';
    plan.products.forEach(function (p) {
      var set = el('fieldset', { 'class': 'cp-item' }), more = el('button', { type: 'button', 'class': 'ghost', id: 'cpAddStep-' + p.id }, 'Add a time');
      add(set, el('legend', { 'data-name': p.id }), add(el('div', { 'class': 'cp-fields' }), field(p.id + '-name', 'Name', entry(p, 'name', true)), field(p.id + '-demand', 'Demand a week (units)', entry(p, 'demand'))));
      p.steps.forEach(function (s, j) { add(set, buildStep(p, s, j)); });
      more.addEventListener('click', function () {
        var free = plan.resources.filter(function (r) { return !p.steps.some(function (s) { return s.resource === r.id; }); })[0];
        p.steps.push({ resource: free ? free.id : '', minutes: '', study: '' });
        rebuild('cp-' + p.id + '-' + (p.steps.length - 1) + (free ? '-time' : '-resource'));
      });
      add(box, add(set, add(el('div', { 'class': 'row-btns' }), more, remove('Remove ', p, function () {
        var go = function () { plan.products = plan.products.filter(function (x) { return x !== p; }); rebuild('cpAddProduct'); };
        if (p.steps.length) ask('Remove ' + (p.name || 'this product') + ' with its demand and times?', 'Remove', go); else go();
      }))));
    });
  }

  // ---------- time studies ----------
  /* The study in the Time study tab: what app.js saved, or the sample it opens with. */
  function openStudy() {
    var raw;
    try { raw = localStorage.getItem(STUDY_KEY); } catch (e) { return { time: null, why: 'This browser blocks saving, so the open study can’t be read here. Download it as a study file and add that.' }; }
    var study = null;
    try { study = JSON.parse(raw); } catch (e) { study = null; }
    if (!study || !Array.isArray(study.elements)) study = window.TIME_STUDY_SAMPLE;
    var time = null;
    try { time = C.studyTime(study, TS); } catch (e) { time = null; }
    return { time: time, why: time ? '' : 'The study in the Time study tab has no standard time yet. Add readings there first.' };
  }
  function keepStudy(time) {
    var old = plan.studies.filter(function (x) { return C.sameStudy(x, time); })[0];
    var target = old || { id: C.nextId(plan.studies, 's') };
    Object.keys(time).forEach(function (k) { target[k] = time[k]; });
    if (!old) plan.studies.push(target);
    return target;
  }
  function buildStudies() {
    var box = $('cpStudies'), open = openStudy().time; box.textContent = '';
    if (!plan.studies.length) add(box, el('li', null, 'No studies added yet.'));
    plan.studies.forEach(function (x) {
      var li = el('li', null, x.name), uses = 0;
      plan.products.forEach(function (p) { p.steps.forEach(function (s) { if (s.study === x.id) uses++; }); });
      add(li, el('span', null, fmt(x.seconds, 2) + ' s = ' + fmt(x.seconds / 60, 3) + ' min a unit' + (x.date ? ', ' + x.date : '') + '. Used for ' + count(uses, 'time') + '.'));
      if (x.isSample) add(li, el('span', null, 'Made-up sample readings.'));
      if (x.missing) add(li, el('span', { 'class': 'bad' }, count(x.missing, 'element has', 'elements have') + ' no readings, so this time is too short.'));
      else if (!x.enough) add(li, el('span', null, 'Some elements need more readings before this time is reliable.'));
      if (open && C.sameStudy(open, x) && Math.abs(open.seconds - x.seconds) > 1e-6) {
        add(li, el('span', { 'class': 'bad' }, 'The study now gives ' + fmt(open.seconds / 60, 3) + ' min.'));
        var up = el('button', { type: 'button', 'class': 'ghost' }, 'Use the new time');
        up.addEventListener('click', function () { keepStudy(openStudy().time); sayStudy(x.name + ' was updated.'); rebuild('cpAddStudy'); });
        add(li, up);
      }
      add(li, remove('Remove ', x, function () {
        plan.products.forEach(function (p) { p.steps.forEach(function (s) { if (s.study === x.id) { s.minutes = +(x.seconds / 60).toFixed(5); s.study = ''; } }); });
        plan.studies = plan.studies.filter(function (y) { return y !== x; });
        sayStudy(x.name + ' was removed.' + (uses ? ' Its minutes stay in the plan as typed times.' : ''));
        rebuild('cpAddStudy');
      }));
      add(box, li);
    });
  }
  $('cpAddStudy').addEventListener('click', function () {
    var open = openStudy();
    if (!open.time) { sayStudy(open.why); return; }
    keepStudy(open.time);
    sayStudy(open.time.name + ' is ready to pick in section 3.');
    rebuild();
  });
  $('cpStudyFiles').addEventListener('change', function (ev) {
    var files = [].slice.call(ev.target.files), good = [], wrong = [], left = files.length;
    files.forEach(function (f) {
      readFile(f, function (o) {
        var time = null;
        try { time = C.studyTime(o, TS, true); } catch (e) { time = null; }
        if (time) good.push(keepStudy(time).name); else wrong.push(f.name);
        if (--left) return;
        sayStudy((good.length ? 'Added: ' + good.join(', ') + '. ' : '') + (wrong.length ? 'Not a study file with readings: ' + wrong.join(', ') + '.' : ''));
        ev.target.value = '';
        rebuild();
      });
    });
  });
  function readFile(f, done) {
    var rd = new FileReader();
    rd.onload = function () { var o = null; try { o = JSON.parse(rd.result); } catch (e) { o = null; } done(o); };
    rd.onerror = function () { done(null); };
    rd.readAsText(f);
  }

  // ---------- result ----------
  function answer(res) {
    var worst = res.bottlenecks, names = joined(worst.map(function (r) { return r.name; }));
    if (!plan.resources.length) return ['Add a resource to start.', 'Section 2 is the place.'];
    if (!worst.length) return ['Nothing is loaded yet.', 'Give a product a demand and a time in section 3.'];
    var tie = worst.length > 1 ? names + ' are tied as the bottleneck, at ' + pct(res.highest) + ' each.' : '';
    if (worst[0].over) {
      var others = res.rows.filter(function (r) { return r.over && worst.indexOf(r) === -1; });
      return [tie || names + ' is the bottleneck, at ' + pct(res.highest) + ' of what it can do.',
        (worst.length > 1 ? 'Together they need ' : 'It needs ') + fmt(worst.reduce(function (s, r) { return s + r.overtime; }, 0)) + ' more clock minutes a week.' +
        (others.length ? ' Also over 100%: ' + joined(others.map(function (r) { return r.name + ' (' + pct(r.utilization) + ')'; })) + '.' : '')];
    }
    var grow = Math.floor(res.room * 1000 + 1e-6) / 10;
    return [res.highest >= 1 - 1e-9 ? 'It just fits. ' + (tie || names + ' is full, at 100%.') : 'Everything fits. ' + (tie || names + ' is the bottleneck, at ' + pct(res.highest) + '.'),
      grow < 0.1 ? 'There is no room for more demand.' : 'All demand could grow by ' + fmt(grow) + '% before it is full.'];
  }

  function kpi(label, value) { return add(el('div', { 'class': 'kpi' }), el('div', { 'class': 'v' }, value), el('div', { 'class': 'l' }, label)); }

  var SVGNS = 'http://www.w3.org/2000/svg';
  function svg(tag, attrs, text) {
    var e = document.createElementNS(SVGNS, tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    if (text !== undefined) e.textContent = text;
    return e;
  }
  // Drawn at the width it is shown at, so the words keep their size on a phone.
  function chart(rows) {
    var box = $('cpChart'); box.textContent = '';
    if (!rows.length) return;
    var W = Math.max(260, box.clientWidth || 760), rowH = 50, top = 22, H = top + rows.length * rowH + 4;
    var max = rows.reduce(function (m, r) { return Math.max(m, r.utilization); }, 1.1), X = function (u) { return u / max * (W - 2) + 1; };
    var s = svg('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': 'Load by resource: ' + rows.map(function (r) { return r.name + ' ' + pct(r.utilization); }).join(', ') });
    var room = Math.floor((W - 130) / 8);
    rows.forEach(function (r, i) {
      var y = top + i * rowH;
      s.appendChild(svg('rect', { 'class': 'track', x: X(0), y: y + 22, width: X(1) - X(0), height: 18, rx: 3 }));
      var bar = svg('rect', { 'class': 'bar' + (r.over ? ' over' : ''), x: X(0), y: y + 22, width: Math.max(r.utilization ? 2 : 0, X(r.utilization) - X(0)), height: 18, rx: 3 });
      bar.appendChild(svg('title', {}, r.name + ': ' + pct(r.utilization))); s.appendChild(bar);
      s.appendChild(svg('line', { 'class': 'limit', x1: X(1), y1: y + 18, x2: X(1), y2: y + 44 })); // the 100% line, open where the words are
    });
    s.appendChild(svg('text', { 'class': 'small', x: X(1), y: 12, 'text-anchor': 'middle' }, '100%'));
    rows.forEach(function (r, i) {
      var y = top + i * rowH + 16, name = r.name.length > room ? r.name.slice(0, room - 1) + '…' : r.name;
      s.appendChild(svg('text', { x: 1, y: y }, name));
      s.appendChild(svg('text', { x: W - 1, y: y, 'text-anchor': 'end' }, pct(r.utilization)));
    });
    box.appendChild(s);
  }

  function ways(rows) {
    var box = $('cpWays'); box.textContent = '';
    rows.filter(function (r) { return r.over; }).forEach(function (r) {
      var w = r.ways, list = el('ul'), item = function (t) { add(list, el('li', null, t)); };
      var change = function (what, u) { return what + ': load goes to ' + pct(u) + (u > 1 + 1e-9 ? ', still too much.' : '.'); };
      item(w.overtimeFits ? 'Overtime: ' + fmt(r.overtime) + ' clock min a week, or ' + fmt(w.overtimePerDay) + ' min a working day' + (r.machines > 1 ? ' on each machine' : '') +
        (w.overtimeNeedsDaysOff ? '. That is more than those days have left, so days off are needed too.' : '.') : 'Overtime alone can’t fix it: the week is too short.');
      item(w.shift === null ? 'One more shift: a day has no room for it.' : change('One more shift a day', w.shift));
      item(w.day === null ? 'One more day: it already runs more than 6 days.' : change('One more day a week', w.day));
      item(change('One more machine', w.machine));
      add(box, add(el('div', { 'class': 'cp-ways' }), el('h3', null, 'Ways to make ' + r.name + ' fit'), list));
    });
    if (box.firstChild) add(box, el('p', { 'class': 'note' }, 'Each line is one change by itself. Compare what they cost before choosing.'));
  }

  function table(res) {
    var tb = $('cpTable').tBodies[0]; tb.textContent = '';
    res.rows.forEach(function (r) {
      var th = el('th', { scope: 'row' }, r.name + (res.bottlenecks.indexOf(r) !== -1 ? ' (bottleneck)' : ''));
      add(th, el('small', null, r.parts.length ? r.parts.map(function (p) { return p.name + ' ' + fmt(p.minutes, 0); }).join(', ') : 'No product uses it'));
      var tr = add(el('tr'), th);
      [['Work needed (min)', fmt(r.required)], ['Can do (min)', fmt(r.effective)], ['Load', pct(r.utilization), r.over], ['Overtime (min)', fmt(r.overtime)], ['People', fmt(r.people) + ' (' + r.peopleExact.toFixed(2) + ')']].forEach(function (c) {
        add(tr, el('td', { 'class': 'num' + (c[2] ? ' bad' : ''), 'data-l': c[0] }, c[1]));
      });
      add(tb, tr);
    });
  }

  function render() {
    var res = C.load(plan), wrong = {};
    res.problems.forEach(function (p) { if (!wrong[p.key]) wrong[p.key] = p.text; });
    [].forEach.call(document.querySelectorAll('.cp-err'), function (e) {
      var key = e.id.slice(3, -6), control = $('cp-' + key);
      e.textContent = wrong[key] || '';
      if (wrong[key]) control.setAttribute('aria-invalid', 'true'); else control.removeAttribute('aria-invalid');
    });
    [].forEach.call(document.querySelectorAll('.cp [data-name]'), function (e) {
      var x = find(plan.resources, e.getAttribute('data-name')) || find(plan.products, e.getAttribute('data-name'));
      e.textContent = x.name || 'No name yet';
    });
    [].forEach.call(document.querySelectorAll('.cp [data-owner]'), function (b) {
      var x = find(plan.resources.concat(plan.products, plan.studies), b.getAttribute('data-owner'));
      b.setAttribute('aria-label', b.getAttribute('data-before') + (x.name || 'the one without a name'));
    });
    $('cpBanner').hidden = !plan.isSample;
    $('cp-demandChange').value = plan.demandChange;
    $('cpChange').textContent = (plan.demandChange > 0 ? '+' : plan.demandChange < 0 ? '−' : '') + Math.abs(plan.demandChange) + '%';
    $('cpReset').hidden = !plan.demandChange;

    var list = $('cpProblems'), bad = res.problems.length > 0; list.textContent = '';
    list.hidden = !bad; $('cpResult').hidden = bad || !plan.resources.length;
    var a = bad ? ['Fix ' + count(res.problems.length, 'entry', 'entries') + ' to see the result.', ''] : answer(res);
    if (!bad && plan.demandChange) a[1] = 'With demand ' + Math.abs(plan.demandChange) + '% ' + (plan.demandChange > 0 ? 'higher' : 'lower') + '. ' + a[1];
    if (!bad && res.notCounted.length) a[1] += ' Not counted, because no time is given: ' + joined(res.notCounted) + '.';
    // Only touched when the words change, so a screen reader isn't told the same thing at every key.
    if ($('cpAnswer').textContent !== a[0]) $('cpAnswer').textContent = a[0];
    if ($('cpAnswerNote').textContent !== a[1]) $('cpAnswerNote').textContent = a[1];
    $('cpAnswer').className = 'cp-answer' + (!bad && res.highest > 1 + 1e-9 ? ' over' : '');
    if (bad) {
      res.problems.forEach(function (p) {
        var b = el('button', { type: 'button' }, p.where + ': ' + p.text);
        b.addEventListener('click', function () { $('cp-' + p.key).focus(); });
        add(list, add(el('li'), b));
      });
      return;
    }
    chart(res.rows); ways(res.rows); table(res);
    var k = $('cpKpis'); k.textContent = '';
    add(k, kpi('Work needed a week (min)', fmt(res.required, 0)), kpi('Overtime needed a week (clock min)', fmt(res.overtime)),
      kpi('People, each staying at one resource', fmt(res.people)), kpi('People, if everyone can work anywhere', fmt(res.peopleShared)));
  }

  function build() { buildResources(); buildProducts(); buildStudies(); $('cp-name').value = plan.name; }

  // ---------- buttons ----------
  $('cp-demandChange').addEventListener('input', function () { plan.demandChange = +$('cp-demandChange').value; save(); render(); });
  $('cpReset').addEventListener('click', function () { plan.demandChange = 0; save(); render(); $('cp-demandChange').focus(); });
  $('cp-name').addEventListener('input', function () { plan.name = $('cp-name').value; save(); });
  $('cpAddResource').addEventListener('click', function () {
    var id = C.nextId(plan.resources, 'r');
    plan.resources.push({ id: id, name: 'Resource ' + id.slice(1), machines: 1, shifts: 1, minutes: 430, days: 5, efficiency: 85 });
    rebuild('cp-' + id + '-name');
  });
  $('cpAddProduct').addEventListener('click', function () {
    var id = C.nextId(plan.products, 'p');
    plan.products.push({ id: id, name: 'Product ' + id.slice(1), demand: 0, steps: [] });
    rebuild('cp-' + id + '-name');
  });
  function replaceWith(fn, done) {
    var go = function () { plan = fn(); say(''); sayStudy(''); rebuild(); if (done) say(done); };
    var now = JSON.stringify(plan);
    if (now !== JSON.stringify(sample()) && now !== JSON.stringify(blank())) ask('Replace the current plan? Download a plan file first if you want to keep it.', 'Replace', go); else go();
  }
  $('cpSample').addEventListener('click', function () { replaceWith(sample); });
  $('cpNew').addEventListener('click', function () { replaceWith(blank); });

  function slug() { return (plan.name || 'capacity-plan').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'capacity-plan'; }
  function download(name, text, type) {
    var a = el('a'); a.href = URL.createObjectURL(new Blob([text], { type: type }));
    a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    say('Download started: ' + name);
  }
  function csv() { var t = C.toCsv(plan); if (t === null) say('Fix the marked entries first. They are listed in section 1.'); return t; }
  $('cpCsv').addEventListener('click', function () { var t = csv(); if (t !== null) download(slug() + '.csv', '\uFEFF' + t, 'text/csv;charset=utf-8'); });
  $('cpCopy').addEventListener('click', function () {
    var t = csv(), no = function () { say('Copy was blocked by the browser.'); };
    if (t === null) return;
    try { navigator.clipboard.writeText(t).then(function () { say('CSV copied. Paste it into Excel or Google Sheets.'); }, no); } catch (e) { no(); }
  });
  $('cpJson').addEventListener('click', function () { download(slug() + '.json', JSON.stringify(plan, null, 2), 'application/json'); });
  $('cpFile').addEventListener('change', function (ev) {
    var f = ev.target.files[0]; if (!f) return;
    readFile(f, function (o) {
      ev.target.value = '';
      var next = null;
      try { next = C.readPlan(o); } catch (e) { next = null; }
      if (!next) { say(o && Array.isArray(o.elements) ? 'That is a study file. Add it in section 4.' : 'That file is not a capacity plan.'); return; }
      replaceWith(function () { return next; }, 'Opened ' + f.name + '.');
    });
  });
  $('cpPrint').addEventListener('click', function () { window.print(); });

  // ---------- tabs ----------
  function show() {
    var on = location.hash === '#capacity';
    document.body.classList.toggle('capacity', on);
    $('capacityTab').hidden = !on; $('studyTab').hidden = on;
    $(on ? 'linkCapacity' : 'linkStudy').setAttribute('aria-current', 'page');
    $(on ? 'linkStudy' : 'linkCapacity').removeAttribute('aria-current');
    if (on) { build(); render(); } // the open study may have changed, and the chart now has a width
  }
  window.addEventListener('hashchange', show);
  var width = 0;
  window.addEventListener('resize', function () {
    var w = $('cpChart').clientWidth;
    if (w && w !== width) { width = w; render(); }
  });
  build(); render(); show();
})();
