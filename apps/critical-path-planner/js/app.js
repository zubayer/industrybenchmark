// Connects the page to the calculation modules. All text goes in as text, never as HTML.
import { MAX_ACTIVITIES, isBlankRow, schedule, validate } from './cpm.js';
import { rowsFromCsv, rowsToCsv } from './csv.js';
import { days, describe, drawGantt, formatDays } from './gantt.js';
import { SAMPLE, SAMPLE_TARGET } from './sample.js';
import { RUNS, daysFor, shareBy, simulate } from './simulate.js';
import { inverseNormal, probabilityByTarget } from './stats.js';

const $ = (id) => document.getElementById(id);
const STORE = 'critical-path-planner';
const MAX_FILE = 1_000_000;
const TABS = ['activities', 'schedule', 'odds'];
const FIELDS = [
  ['id', 'ID'], ['name', 'Name'], ['a', 'Shortest'], ['m', 'Likely'], ['b', 'Longest'], ['predecessors', 'Waits for'],
];

const blankRow = () => Object.fromEntries(FIELDS.map(([key]) => [key, '']));
const state = { rows: [], target: '', undo: null, plan: null, activities: [] };

// ---------- small helpers ----------
const percent = (share) => {
  if (share > 0.999 && share < 1) return 'over 99.9%';
  if (share > 0 && share < 0.001) return 'under 0.1%';
  return `${(share * 100).toFixed(1)}%`;
};
const nameOf = (x) => (x.name ? `${x.id} ${x.name}` : x.id);
const pathText = (path) => (path.length > 12 ? [...path.slice(0, 6), '…', ...path.slice(-5)] : path).join(' → ');

function element(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

/** Fill a table. The first column is a row header. */
function fillTable(id, headers, rows, picked = () => false) {
  const head = element('tr', {}, ...headers.map((h) => element('th', { scope: 'col', textContent: h })));
  const body = rows.map((cells, i) => element('tr', { className: picked(i) ? 'picked' : '' }, ...cells.map((c, col) =>
    (col === 0 ? element('th', { scope: 'row', textContent: c }) : element('td', { textContent: c })))));
  $(id).replaceChildren(element('thead', {}, head), element('tbody', {}, ...body));
}

function download(name, type, text) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  element('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const isOpen = (name) => !$(`panel-${name}`).hidden;

// ---------- activity list ----------
function drawRows() {
  $('activity-list').replaceChildren(...state.rows.map((row, i) => {
    const fields = FIELDS.map(([key, label]) => {
      const input = element('input', { type: 'text', value: row[key], autocomplete: 'off', spellcheck: key === 'name' });
      input.maxLength = key === 'predecessors' ? 2000 : key === 'name' ? 120 : 20;
      if ('amb'.includes(key)) input.inputMode = 'decimal';
      if (key === 'id' || key === 'predecessors') input.autocapitalize = 'characters';
      input.setAttribute('aria-label', `${label}, row ${i + 1}`);
      input.setAttribute('aria-describedby', `row-${i}-error`);
      input.addEventListener('input', () => { row[key] = input.value; state.undo = null; $('activity-status').hidden = true; save(); refresh(); });
      return element('label', { className: `field-${key}` }, element('span', { textContent: label }), input);
    });
    const remove = element('button', { type: 'button', className: 'remove', textContent: '×' });
    remove.setAttribute('aria-label', `Remove row ${i + 1}`);
    remove.addEventListener('click', () => {
      const label = row.id.trim() ? `Removed ${nameOf({ id: row.id.trim(), name: row.name.trim() })}.` : `Removed row ${i + 1}.`;
      replaceRows(state.rows.filter((r) => r !== row), state.target, label);
      const buttons = document.querySelectorAll('.remove');
      (buttons[Math.min(i, buttons.length - 1)] ?? $('add-row')).focus();
    });
    return element('li', {}, ...fields, remove, element('p', { id: `row-${i}-error`, className: 'error', hidden: true }));
  }));
}

function showRowProblems(problems) {
  [...$('activity-list').children].forEach((item, i) => {
    const mine = problems.filter((p) => p.row === i);
    FIELDS.forEach(([key]) => item.querySelector(`.field-${key} input`).setAttribute('aria-invalid', String(mine.some((p) => p.field === key))));
    const box = item.querySelector('.error');
    box.textContent = mine.map((p) => p.message).join(' ');
    box.hidden = !mine.length;
  });
}

/** Swap the whole list. When `message` is given, the old list can be brought back with Undo. */
function replaceRows(rows, target, message) {
  state.undo = message ? { rows: state.rows, target: state.target } : null;
  state.rows = rows.length ? rows : [blankRow()];
  state.target = target;
  $('target').value = target;
  $('activity-status').hidden = !message;
  $('activity-message').textContent = message ?? '';
  $('undo').hidden = !state.undo;
  drawRows();
  save();
  refresh();
}

function showMessage(message) {
  state.undo = null;
  $('undo').hidden = true;
  $('activity-message').textContent = message;
  $('activity-status').hidden = false;
}

// ---------- results ----------
function refresh() {
  const { activities, problems } = validate(state.rows);
  showRowProblems(problems);
  state.activities = activities;
  state.plan = !problems.length && activities.length ? schedule(activities) : null;

  let notice = '';
  if (problems.length) {
    const { row, message } = problems[0];
    const id = state.rows[row].id.trim();
    notice = `Row ${row + 1}${id ? ` (${id})` : ''}: ${message}${problems.length > 1 ? ` There ${problems.length === 2 ? 'is 1 more problem' : `are ${problems.length - 1} more problems`} on the Activities tab.` : ''}`;
  } else if (!activities.length) notice = 'Add activities on the first tab, or load the sample project.';
  for (const box of document.querySelectorAll('[data-problem]')) { box.textContent = notice; box.hidden = !notice; }
  for (const box of document.querySelectorAll('[data-results]')) box.hidden = Boolean(notice);

  const { plan } = state;
  if (!plan) {
    $('answer').textContent = problems.length ? `${problems.length === 1 ? 'One entry needs' : `${problems.length} entries need`} fixing before the schedule can be worked out.` : 'No activities yet.';
    return;
  }
  const extra = plan.criticalPathCount > 1 ? ` (one of ${plan.criticalPathCount.toLocaleString('en-US')} paths tied for longest)` : '';
  $('answer').textContent = `The project takes ${days(plan.duration)}. Critical path: ${pathText(plan.criticalPath)}${extra}.`;
  if (isOpen('schedule')) showSchedule();
  if (isOpen('odds')) showOdds();
}

function showSchedule() {
  const { plan, activities } = state;
  if (!plan) return;
  drawChart();
  fillTable('schedule-table',
    ['Activity', 'Critical', 'Expected days', 'Earliest start', 'Earliest finish', 'Latest start', 'Latest finish', 'Total float', 'Free float', 'Variance'],
    plan.activities.map((x) => [nameOf(x), x.critical ? 'Yes' : 'No', ...[x.duration, x.es, x.ef, x.ls, x.lf, x.totalFloat, x.freeFloat, x.variance].map(formatDays)]),
    (i) => plan.activities[i].critical);

  const select = $('delay-id');
  const chosen = select.value;
  select.replaceChildren(...activities.map((x) => element('option', { value: x.id, textContent: nameOf(x) })));
  // Start on an activity with float: that is where the answer is least obvious.
  const start = plan.activities.find((x) => !x.critical) ?? plan.activities[0];
  select.value = activities.some((x) => x.id === chosen) ? chosen : start.id;
  $('delay-days').max = Math.max(10, Math.min(1000, Math.ceil(plan.duration / 2)));
  showDelay();
}

function drawChart() {
  const box = $('gantt');
  if (!state.plan || !isOpen('schedule')) return;
  const width = Math.floor(box.clientWidth);
  if (width) box.replaceChildren(drawGantt(state.plan, width, { document }));
}

function showDelay() {
  const { plan, activities } = state;
  const id = $('delay-id').value;
  const delay = Number($('delay-days').value);
  const item = plan.activities.find((x) => x.id === id);
  $('delay-value').textContent = days(delay);
  $('delay-days').setAttribute('aria-valuetext', days(delay));
  if (!delay) {
    $('delay-answer').textContent = item.critical
      ? `${id} is critical. Any delay moves the finish.`
      : `${id} can slip ${days(item.totalFloat)} before the finish moves.`;
    return;
  }
  const late = schedule(activities, { [id]: delay });
  const after = late.activities.find((x) => x.id === id);
  const moved = late.duration - plan.duration;
  const samePath = late.criticalPath.join('\n') === plan.criticalPath.join('\n');
  $('delay-answer').textContent = moved > 1e-7
    ? `The finish moves ${days(moved)}, from day ${formatDays(plan.duration)} to day ${formatDays(late.duration)}. ${samePath ? 'The critical path stays the same.' : `The critical path becomes ${pathText(late.criticalPath)}.`}`
    : `The finish stays at day ${formatDays(plan.duration)}. ${after.critical ? `${id} has now used all its float, so it is critical too.` : `${id} still has ${days(after.totalFloat)} of float.`}`;
}

function showOdds() {
  const { plan, activities } = state;
  if (!plan) return;
  const raw = state.target.trim();
  const valid = /^(\d+\.?\d*|\.\d+)$/.test(raw) && Number(raw) <= 1e8;
  const wrong = Boolean(raw) && !valid;
  $('target').setAttribute('aria-invalid', String(wrong));
  $('target-error').hidden = !wrong;
  $('target-error').textContent = wrong ? 'Enter a number of days, such as 30.' : '';

  const result = simulate(activities);
  const spread = Math.sqrt(plan.pathVariance);
  const anySpread = activities.some((x) => x.b > x.a);
  $('odds-tiles').hidden = !valid;
  if (valid) {
    const target = Number(raw);
    const formula = probabilityByTarget(plan.duration, plan.pathVariance, target);
    const tile = (term, value, note) => element('div', {}, element('dt', { textContent: term }), element('dd', {}, value, ' ', element('small', { textContent: note })));
    $('odds-tiles').replaceChildren(
      tile('PERT formula', percent(formula.probability), formula.z === null ? 'critical path has no spread' : `z = ${formula.z.toFixed(2)}`),
      tile('Simulation', percent(shareBy(result, target)), `of ${RUNS.toLocaleString('en-US')} simulated projects`),
    );
  }
  $('odds-note').textContent = anySpread
    ? `Expected finish: day ${formatDays(plan.duration)}, standard deviation ${days(spread)}. The formula looks only at the critical path. The simulation lets any path run late, so it is usually lower and more realistic when other paths are nearly as long.`
    : 'Every activity has one fixed duration, so there is no uncertainty to measure. Enter shortest and longest durations to see real odds.';

  fillTable('promise-table', ['Chance of finishing', 'PERT formula', 'Simulation'], [0.5, 0.8, 0.9, 0.95].map((share) => [
    `${Math.round(share * 100)}%`, `${formatDays(Math.round((plan.duration + (share === 0.5 ? 0 : inverseNormal(share)) * spread) * 10) / 10)} days`,
    `${formatDays(Math.round(daysFor(result, share) * 10) / 10)} days`,
  ]));
  const watch = plan.activities.map((x) => ({ x, share: result.criticalShare.get(x.id) })).sort((p, q) => q.share - p.share);
  fillTable('watch-table', ['Activity', 'Critical in', 'On the planned critical path'],
    watch.map(({ x, share }) => [nameOf(x), percent(share), x.critical ? 'Yes' : 'No']), (i) => watch[i].x.critical);
}

// ---------- remember ----------
function save() {
  try { localStorage.setItem(STORE, JSON.stringify({ rows: state.rows, target: state.target })); } catch { /* storage is off: carry on */ }
}
function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE));
    if (Array.isArray(saved?.rows) && saved.rows.length) {
      const text = (value) => (typeof value === 'string' ? value : '');
      return { rows: saved.rows.slice(0, MAX_ACTIVITIES).map((r) => Object.fromEntries(FIELDS.map(([key]) => [key, text(r?.[key])]))), target: text(saved.target) };
    }
  } catch { /* nothing saved, or not readable */ }
  return { rows: sampleRows(), target: SAMPLE_TARGET };
}
const sampleRows = () => SAMPLE.map((row) => ({ ...row }));

// ---------- start ----------
function openTab(name, focus = false) {
  for (const tab of TABS) {
    const on = tab === name;
    $(`tab-${tab}`).setAttribute('aria-selected', String(on));
    $(`tab-${tab}`).tabIndex = on ? 0 : -1;
    $(`panel-${tab}`).hidden = !on;
  }
  if (focus) $(`tab-${name}`).focus();
  refresh();
}

async function importFile(event) {
  const [file] = event.target.files;
  event.target.value = ''; // lets the same file be chosen again
  if (!file) return;
  if (file.size > MAX_FILE) return showMessage('That file is too large. Your project was not changed.');
  try {
    const rows = rowsFromCsv(await file.text());
    if (rows.length > MAX_ACTIVITIES) throw new Error(`This tool handles up to ${MAX_ACTIVITIES} activities. The file has ${rows.length}.`);
    replaceRows(rows, '', `Imported ${rows.length} ${rows.length === 1 ? 'activity' : 'activities'}.`);
  } catch (error) {
    showMessage(`${error.message} Your project was not changed.`);
  }
}

function start() {
  TABS.forEach((name, i) => {
    $(`tab-${name}`).addEventListener('click', () => openTab(name));
    $(`tab-${name}`).addEventListener('keydown', (event) => {
      const target = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: TABS.length - 1 }[event.key];
      if (target === undefined) return;
      event.preventDefault();
      openTab(TABS[(target + TABS.length) % TABS.length], true);
    });
  });

  $('add-row').addEventListener('click', () => {
    if (state.rows.length >= MAX_ACTIVITIES) return showMessage(`This tool handles up to ${MAX_ACTIVITIES} activities.`);
    state.rows.push(blankRow());
    drawRows();
    refresh();
    $('activity-list').lastElementChild.querySelector('input').focus();
  });
  $('load-sample').addEventListener('click', () => replaceRows(sampleRows(), SAMPLE_TARGET, 'Loaded the sample project.'));
  $('clear-all').addEventListener('click', () => replaceRows([], '', 'Cleared all activities.'));
  $('undo').addEventListener('click', () => { replaceRows(state.undo.rows, state.undo.target); $('add-row').focus(); });
  $('import-csv').addEventListener('change', importFile);
  $('export-csv').addEventListener('click', () => {
    const rows = state.rows.filter((r) => !isBlankRow(r));
    if (!rows.length) return showMessage('There is nothing to export yet.');
    // The byte order mark makes Excel read accented letters correctly.
    download('critical-path-planner.csv', 'text/csv;charset=utf-8', `\uFEFF${rowsToCsv(rows)}`);
  });

  $('download-svg').addEventListener('click', () => {
    const svg = drawGantt(state.plan, 960, { document, standalone: true });
    download('gantt-chart.svg', 'image/svg+xml', new XMLSerializer().serializeToString(svg));
  });
  for (const type of ['pointerover', 'click']) {
    $('gantt').addEventListener(type, (event) => {
      const id = event.target.closest?.('.g-row')?.dataset.id;
      const item = state.plan?.activities.find((x) => x.id === id);
      if (item) $('gantt-detail').textContent = describe(item);
    });
  }
  let width = 0;
  new ResizeObserver(([entry]) => {
    if (Math.floor(entry.contentRect.width) === width) return;
    width = Math.floor(entry.contentRect.width);
    drawChart();
  }).observe($('gantt'));

  $('delay-id').addEventListener('change', showDelay);
  $('delay-days').addEventListener('input', showDelay);
  let timer;
  $('target').addEventListener('input', () => {
    state.target = $('target').value;
    save();
    clearTimeout(timer);
    timer = setTimeout(showOdds, 150);
  });

  const { rows, target } = load();
  replaceRows(rows, target);
}

start();
