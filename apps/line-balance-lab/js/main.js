// Connects the page to the calculation modules. All text goes in as text, never as HTML.
import { RULES, balanceBoth, taktTime, unitsPerShift } from './balance.js';
import { UNITS, amount, drawDiagram, drawYamazumi, number } from './charts.js';
import { rowsFromCsv, rowsToCsv, stationsToCsv } from './csv.js';
import { COLUMNS, MAX_TASKS, isBlankRow, readNumber, validate } from './graph.js';
import { EXAMPLES } from './sample.js';

const $ = (id) => document.getElementById(id);
const STORE = 'line-balance-lab';
const MAX_FILE = 1_000_000;
const TABS = ['balance', 'tasks'];
const LABELS = { id: 'ID', description: 'Work', time: 'Time', predecessors: 'Comes after' };
const LENGTHS = { id: 20, description: 120, time: 12, predecessors: 2000 };
const SETTINGS = {
  demand: { ok: (v) => v > 0 && v <= 1e7, message: 'Enter a number above 0, such as 540.' },
  available: { ok: (v) => v > 0 && v <= 1e5, message: 'Enter a number of minutes above 0, such as 450.' },
};

const blankRow = () => Object.fromEntries(COLUMNS.map((key) => [key, '']));
const state = { rows: [], undo: null, line: null };

// ---------- small helpers ----------
const plural = (count, word) => `${number(count)} ${word}${count === 1 ? '' : 's'}`;
const percent = (share) => `${(share * 100).toFixed(1)}%`;
const unit = () => $('unit').value;
const settings = () => ({ demand: $('demand').value, available: $('available').value, unit: unit() });

function element(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

/** Fill a table. The first column is a row header. */
function fillTable(id, headers, rows) {
  const head = element('tr', {}, ...headers.map((h) => element('th', { scope: 'col' }, ...[h].flat())));
  const body = rows.map((cells) => element('tr', {}, ...cells.map((c, col) =>
    (col === 0 ? element('th', { scope: 'row', textContent: c }) : element('td', { textContent: c })))));
  $(id).replaceChildren(element('thead', {}, head), element('tbody', {}, ...body));
}

function download(name, text) {
  // The byte order mark makes Excel read accented letters correctly.
  const url = URL.createObjectURL(new Blob([`\uFEFF${text}`], { type: 'text/csv;charset=utf-8' }));
  element('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- task list ----------
function drawRows() {
  $('task-list').replaceChildren(...state.rows.map((row, i) => {
    const fields = COLUMNS.map((key) => {
      const input = element('input', { type: 'text', id: `row-${i}-${key}`, value: row[key], autocomplete: 'off', spellcheck: key === 'description', maxLength: LENGTHS[key] });
      if (key === 'time') input.inputMode = 'decimal';
      if (key === 'id' || key === 'predecessors') input.autocapitalize = 'characters';
      input.setAttribute('aria-label', `${LABELS[key]}, row ${i + 1}`);
      input.setAttribute('aria-describedby', `row-${i}-error`);
      input.addEventListener('input', () => { row[key] = input.value; state.undo = null; $('task-status').hidden = true; refresh(); });
      return element('label', { className: `field-${key}` }, element('span', { textContent: LABELS[key] }), input);
    });
    const remove = element('button', { type: 'button', className: 'remove', textContent: '×' });
    remove.setAttribute('aria-label', `Remove row ${i + 1}`);
    remove.addEventListener('click', () => {
      replaceAll({ rows: state.rows.filter((r) => r !== row) }, `Removed ${row.id.trim() ? `task ${row.id.trim()}` : `row ${i + 1}`}.`);
      const buttons = document.querySelectorAll('.remove');
      (buttons[Math.min(i, buttons.length - 1)] ?? $('add-row')).focus();
    });
    return element('li', {}, ...fields, remove, element('p', { id: `row-${i}-error`, className: 'error', hidden: true }));
  }));
}

function showRowProblems(problems) {
  [...$('task-list').children].forEach((item, i) => {
    const mine = problems.filter((p) => p.row === i);
    COLUMNS.forEach((key) => item.querySelector(`.field-${key} input`).setAttribute('aria-invalid', String(mine.some((p) => p.field === key))));
    const box = item.querySelector('.error');
    box.textContent = mine.map((p) => p.message).join(' ');
    box.hidden = !mine.length;
  });
}

/** Swap the task list, and the shift settings when given. With a `message`, the old line can be brought back with Undo. */
function replaceAll({ rows, demand, available, unit: chosen }, message) {
  state.undo = message ? { rows: state.rows, ...settings() } : null;
  state.rows = rows.length ? rows : [blankRow()];
  if (demand !== undefined) $('demand').value = demand;
  if (available !== undefined) $('available').value = available;
  if (chosen !== undefined) $('unit').value = chosen;
  $('task-message').textContent = message ?? '';
  $('task-status').hidden = !message;
  $('undo').hidden = !state.undo;
  drawRows();
  refresh();
}

function showMessage(message) {
  state.undo = null;
  $('undo').hidden = true;
  $('task-message').textContent = message;
  $('task-status').hidden = false;
}

// ---------- results ----------
function readSettings() {
  const values = {};
  for (const [name, { ok, message }] of Object.entries(SETTINGS)) {
    const value = readNumber($(name).value);
    const good = ok(value);
    $(name).setAttribute('aria-invalid', String(!good));
    $(`${name}-error`).textContent = good ? '' : message;
    $(`${name}-error`).hidden = good;
    values[name] = good ? value : null;
  }
  return values;
}

/** Why there is no balance to show, or '' when there is one. */
function problemText({ demand, available }, tasks, problems) {
  if (demand === null || available === null) return 'Fix the marked entry above to see the balance.';
  if (problems.length) {
    const { row, message } = problems[0];
    const id = state.rows[row].id.trim();
    const more = problems.length - 1;
    return `Row ${row + 1}${id ? ` (${id})` : ''}: ${message}${more ? ` There ${more === 1 ? 'is 1 more problem' : `are ${more} more problems`} on the Tasks tab.` : ''}`;
  }
  if (!tasks.length) return 'Add tasks on the Tasks tab, or load an example there.';
  return '';
}

function tooLongText(tasks, takt, available) {
  const long = tasks.filter((t) => t.time > takt * (1 + 1e-9));
  if (!long.length) return '';
  const u = unit();
  const worst = long.reduce((a, b) => (b.time > a.time ? b : a));
  const most = unitsPerShift(available * UNITS[u].perMinute, worst.time);
  const names = long.slice(0, 5).map((t) => `${t.id} (${amount(t.time, u)})`).join(', ');
  return `${long.length === 1 ? 'One task is' : `${long.length} tasks are`} longer than the takt time of ${amount(takt, u)}, so no single station can keep up: ${names}${long.length > 5 ? ', …' : ''}. ${
    long.length === 1 ? 'Split it, or run it on two stations side by side.' : 'Split them, or run each on two stations side by side.'}${most >= 1 ? ` With the tasks as they are, the most this line can make is ${number(most)} a shift.` : ''}`;
}

function refresh() {
  save();
  const u = unit();
  $('time-hint').textContent = `Times are in ${UNITS[u].long}. In "${LABELS.predecessors}", list the tasks that must be finished first, separated by commas.`;
  const shift = readSettings();
  const { tasks, problems } = validate(state.rows);
  showRowProblems(problems);

  const { demand, available } = shift;
  const takt = taktTime(available * UNITS[u].perMinute, demand);
  const problem = problemText(shift, tasks, problems) || tooLongText(tasks, takt, available);
  state.line = problem ? null : { ...balanceBoth(tasks, takt), tasks, takt, demand, available, unit: u };

  $('problem').textContent = problem;
  $('problem').hidden = !problem;
  $('results').hidden = Boolean(problem);
  $('answer').textContent = problem ? 'No balance yet.' : headline(state.line);
  $('answer-note').textContent = problem ? '' : note(state.line);
  $('answer-note').hidden = Boolean(problem);
  if (!problem && !$('panel-balance').hidden) showResults();
}

const headline = ({ plans, better, demand }) => `${plural(plans[better].count, 'station')} can make ${number(demand)} a shift.`;

function note({ plans, better, minimum }) {
  const best = plans[better];
  const other = plans[better === 'rpw' ? 'largest' : 'rpw'];
  const compared = best.count < other.count
    ? `The ${RULES[best.rule].toLowerCase()} rule finds this plan. The ${RULES[other.rule].toLowerCase()} rule needs ${other.count}.`
    : 'Both rules need the same number.';
  const bound = best.count === minimum
    ? `The theoretical minimum is also ${minimum}, so no plan can use fewer.`
    : `The theoretical minimum is ${minimum}. These rules are quick methods, so a plan with fewer stations may exist.`;
  return `${compared} ${bound}`;
}

function showResults() {
  const { plans, better, tied, minimum, tasks, takt, available, unit: u } = state.line;
  const tile = (term, value, text) => element('div', {}, element('dt', { textContent: term }), element('dd', { textContent: value }), element('dd', { className: 'note', textContent: text }));
  $('tiles').replaceChildren(
    tile('Takt time', amount(takt, u), 'one unit must leave the line this often'),
    tile('Total work', amount(plans.rpw.total, u), `in ${plural(tasks.length, 'task')}`),
    tile('Theoretical minimum', plural(minimum, 'station'), 'total work ÷ takt, rounded up'),
  );

  const both = [plans.rpw, plans.largest];
  const row = (label, show) => [label, ...both.map(show)];
  fillTable('compare-table',
    ['', ...both.map((p) => [RULES[p.rule], ...(!tied && p.rule === better ? [' ', element('small', { textContent: '✓ better' })] : [])])],
    [
      row('Stations', (p) => String(p.count)),
      row('Line efficiency', (p) => percent(p.efficiency)),
      row('Balance delay', (p) => percent(p.delay)),
      row('Idle time per unit', (p) => amount(p.idle, u)),
      row('Slowest station', (p) => amount(p.slowest, u)),
      row('Smoothness index', (p) => number(p.smoothness)),
      row('Most it could make a shift', (p) => number(unitsPerShift(available * UNITS[u].perMinute, p.slowest))),
    ]);

  for (const plan of both) {
    const { rule, stations } = plan;
    $(`${rule}-chart`).parentElement.style.minWidth = `${stations.length * 30 + 60}px`;
    const drawn = drawYamazumi($(`${rule}-chart`), stations, { takt, unit: u });
    $(`${rule}-scroll`).hidden = !drawn;
    $('chart-missing').hidden = drawn || document.readyState !== 'complete';
    fillTable(`${rule}-table`, ['Station', 'Tasks', `Time (${UNITS[u].short})`, `Idle (${UNITS[u].short})`],
      stations.map((s, i) => [String(i + 1), s.tasks.map((t) => t.id).join(', '), number(s.time, 3), number(s.idle, 3)]));
  }

  $('diagram-note').textContent = `Work flows left to right. Station numbers are from the ${RULES[better].toLowerCase()} plan.`;
  const stationOf = new Map(plans[better].stations.flatMap((s, i) => s.tasks.map((t) => [t.id, i + 1])));
  $('diagram').replaceChildren(drawDiagram(tasks, stationOf, u));
}

// ---------- remember ----------
function save() {
  try { localStorage.setItem(STORE, JSON.stringify({ rows: state.rows, ...settings() })); } catch { /* storage is off: carry on */ }
}

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE));
    if (Array.isArray(saved?.rows) && saved.rows.length) {
      const text = (value) => (typeof value === 'string' ? value : '');
      return {
        rows: saved.rows.slice(0, MAX_TASKS).map((r) => Object.fromEntries(COLUMNS.map((key) => [key, text(r?.[key])]))),
        demand: text(saved.demand), available: text(saved.available), unit: Object.hasOwn(UNITS, saved.unit) ? saved.unit : 's',
      };
    }
  } catch { /* nothing saved, or not readable */ }
  return example('lamp');
}

const example = (key) => ({ ...EXAMPLES[key], rows: EXAMPLES[key].rows.map((r) => ({ ...r })) });

// ---------- start ----------
function openTab(name, focus = false) {
  for (const tab of TABS) {
    const on = tab === name;
    $(`tab-${tab}`).setAttribute('aria-selected', String(on));
    $(`tab-${tab}`).tabIndex = on ? 0 : -1;
    $(`panel-${tab}`).hidden = !on;
  }
  if (focus) $(`tab-${name}`).focus();
  if (name === 'balance' && state.line) showResults();
}

/** Returns true when the text held a task list. */
function importText(text) {
  try {
    const rows = rowsFromCsv(text);
    if (rows.length > MAX_TASKS) throw new Error(`This tool handles up to ${MAX_TASKS} tasks and the list has ${rows.length}.`);
    replaceAll({ rows }, `Imported ${plural(rows.length, 'task')}.`);
    return true;
  } catch (error) {
    showMessage(`${error.message} Your tasks were not changed.`);
    return false;
  }
}

async function importFile(event) {
  const [file] = event.target.files;
  event.target.value = ''; // lets the same file be chosen again
  if (!file) return;
  if (file.size > MAX_FILE) showMessage('That file is too large. Your tasks were not changed.');
  else importText(await file.text());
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
  for (const id of ['demand', 'available', 'unit']) $(id).addEventListener('input', () => { state.undo = null; $('task-status').hidden = true; refresh(); });

  $('add-row').addEventListener('click', () => {
    if (state.rows.length >= MAX_TASKS) return showMessage(`This tool handles up to ${MAX_TASKS} tasks.`);
    state.rows.push(blankRow());
    drawRows();
    refresh();
    $('task-list').lastElementChild.querySelector('input').focus();
  });
  for (const key of Object.keys(EXAMPLES)) $(`load-${key}`).addEventListener('click', () => replaceAll(example(key), `Loaded the ${EXAMPLES[key].name}.`));
  $('clear-all').addEventListener('click', () => replaceAll({ rows: [] }, 'Cleared all tasks.'));
  $('undo').addEventListener('click', () => { replaceAll(state.undo); $('add-row').focus(); });
  $('import-file').addEventListener('change', importFile);
  $('use-paste').addEventListener('click', () => { if (importText($('paste').value)) $('paste').value = ''; });
  $('export-tasks').addEventListener('click', () => {
    const rows = state.rows.filter((r) => !isBlankRow(r));
    if (!rows.length) return showMessage('There are no tasks to download yet.');
    download('line-balance-tasks.csv', rowsToCsv(rows));
  });
  $('export-stations').addEventListener('click', () => {
    const { plans, takt, unit: u } = state.line;
    download('line-balance-stations.csv', stationsToCsv(Object.values(plans), { names: RULES, unit: UNITS[u].long, takt }));
  });

  const redraw = () => { if (state.line && !$('panel-balance').hidden) showResults(); };
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', redraw);
  addEventListener('load', redraw); // the chart library can arrive after this script
  replaceAll(load());
}

start();
