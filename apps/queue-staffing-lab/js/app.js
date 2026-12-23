// Connects the page to the calculation modules. All text goes in as text, never as HTML.
import { chartReady, drawChart } from './chart.js';
import { UNITS, amount, difference, number, percent, servers, short, time } from './format.js';
import { smallestStable } from './queue.js';
import { CUSTOMERS, RUNS, simulateRuns, warmupIsEnough } from './simulate.js';
import { MAX_SERVERS, recommend, staffingRow, staffingTable } from './staffing.js';

const $ = (id) => document.getElementById(id);

const PRESETS = [
  { name: 'Help desk', arrivals: 60, service: 10, servers: 7, wait: 2, share: 80, within: 2 },
  { name: 'Bank tellers', arrivals: 45, service: 15, servers: 3, wait: 3, share: 80, within: 5 },
  { name: 'Loading dock', arrivals: 5, service: 1.5, servers: 4, wait: 10, share: 90, within: 30 },
  { name: 'Machine repair crew', arrivals: 1.2, service: 0.5, servers: 6, wait: 15, share: 80, within: 30 },
];

/** Each entry: what a good value looks like. */
const FIELDS = {
  arrivals: { ok: (v) => v > 0 && v <= 1e6, message: 'Enter a number above 0, such as 60.' },
  service: { ok: (v) => v > 0 && v <= 1e6, message: 'Enter a number above 0, such as 10.' },
  servers: { ok: (v) => Number.isInteger(v) && v >= 1 && v <= MAX_SERVERS, message: `Enter a whole number from 1 to ${MAX_SERVERS}.` },
  wait: { ok: (v) => v > 0 && v <= 1e5, message: 'Enter a number of minutes above 0, such as 2.' },
  share: { ok: (v) => v > 0 && v < 100, message: 'Enter a percentage above 0 and below 100, such as 80.' },
  within: { ok: (v) => v >= 0 && v <= 1e5, message: 'Enter a number of minutes, 0 or more.' },
};
const NAMES = Object.keys(FIELDS);

let shown = null; // the scenario on screen, or null when an entry is wrong
let seed = 0;

// ---------- small helpers ----------
function element(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

/** Fill a table. The first column is a row header. */
function fillTable(id, headers, rows, classOf = () => '') {
  const head = element('tr', {}, ...headers.map((h) => element('th', { scope: 'col', textContent: h })));
  const body = rows.map((cells, i) => element('tr', { className: classOf(i) }, ...cells.map((cell, col) =>
    (col === 0 ? element('th', { scope: 'row' }, ...[cell].flat()) : element('td', {}, cell)))));
  $(id).replaceChildren(element('thead', {}, head), element('tbody', {}, ...body));
}

const unit = () => ($('unit-h').checked ? 'h' : 'min');
const minutesText = (minutes) => time(minutes / 60, unit());
const shareLabel = (within) => (within ? `Wait ${minutesText(within)} or less` : 'No wait at all');

// ---------- inputs ----------
function readInputs() {
  const values = {};
  let good = true;
  for (const name of NAMES) {
    const text = $(name).value.trim();
    const value = /^(\d+\.?\d*|\.\d+)$/.test(text) ? Number(text) : NaN;
    const ok = FIELDS[name].ok(value);
    $(name).setAttribute('aria-invalid', String(!ok));
    $(`${name}-error`).hidden = ok;
    $(`${name}-error`).textContent = ok ? '' : FIELDS[name].message;
    values[name] = value;
    good &&= ok;
  }
  const each = 1 / values.service;
  $('service-hint').textContent = FIELDS.service.ok(values.service)
    ? `That is ${each >= 1 ? `${number(each)} ${number(each) === '1' ? 'hour' : 'hours'}` : each * 60 >= 1 ? `${number(each * 60)} ${number(each * 60) === '1' ? 'minute' : 'minutes'}` : `${amount(each * 3600)} seconds`} each on average.` : '';
  return good ? values : null;
}

const matchingPreset = () => PRESETS.findIndex((p) => NAMES.every((name) => $(name).value.trim() === String(p[name])));

function setInputs(source) {
  for (const name of NAMES) $(name).value = String(source[name]);
}

// ---------- results ----------
function refresh() {
  $('preset').value = String(matchingPreset() >= 0 ? matchingPreset() : '');
  $('simulation-result').hidden = true;
  $('copy-status').textContent = '';
  saveToAddress();

  const values = readInputs();
  shown = null;
  $('warning').hidden = true;
  for (const id of ['now', 'staffing', 'simulation']) $(id).hidden = true;
  if (!values) {
    $('answer').textContent = 'Fix the marked entry to see the results.';
    return;
  }

  const { arrivals: lambda, service: mu, servers: c } = values;
  const targets = { wait: values.wait / 60, within: values.within / 60, share: values.share / 100 };
  const pick = recommend(lambda, mu, targets);
  const rows = staffingTable(lambda, mu, targets);
  const now = staffingRow(lambda, mu, c, targets);
  shown = { ...values, lambda, mu, c, targets, pick, rows, now };

  $('answer').textContent = headline(shown);
  $('warning').hidden = now.stable;
  if (!now.stable) $('warning').textContent = unstableText(shown);
  $('now').hidden = !now.stable;
  $('simulation').hidden = !now.stable;
  if (now.stable) showNow(shown);
  $('staffing').hidden = !rows.length;
  if (rows.length) showStaffing(shown);
}

function headline({ c, pick, now, wait, share, within }) {
  if (pick === null) return `Meeting both targets takes more than ${MAX_SERVERS} servers, the most this tool handles.`;
  const need = `You need ${servers(pick)}.`;
  if (!now.stable) return need;
  if (c === pick) return `${need} That is what you have${c > 1 ? ', and one fewer would miss a target' : ''}.`;
  if (c > pick) return `${need} Your ${c} also meet both targets, so ${servers(c - pick)} could do other work.`;
  const misses = [];
  if (!now.meetsWait) misses.push(`the average wait is ${time(now.Wq, unit())} (target ${minutesText(wait)})`);
  if (!now.meetsShare) misses.push(`${percent(now.share)} ${within ? `wait ${minutesText(within)} or less` : 'have no wait'} (target ${number(share)}%)`);
  return `${need} With ${c}, ${misses.join(' and ')}.`;
}

function unstableText({ lambda, mu, c }) {
  const least = smallestStable(lambda, mu);
  const capacity = c * mu;
  const why = Math.abs(capacity / lambda - 1) < 1e-6
    ? `${amount(lambda)} arrive an hour and ${servers(c)} can finish exactly that many, so any delay is never made up`
    : `${amount(lambda)} arrive an hour and ${servers(c)} can finish only ${amount(capacity)}`;
  return `With ${servers(c)} the line never stops growing: ${why}. It takes at least ${number(least)} to keep up.`;
}

function showNow({ c, now, targets, wait, share, within }) {
  const u = unit();
  $('now-title').textContent = `With ${servers(c)}`;
  const tile = (term, value, note, missed = false) => element('div', { className: missed ? 'missed' : '' },
    element('dt', { textContent: term }), element('dd', { textContent: value }), ...(note ? [element('dd', { className: 'note', textContent: note })] : []));
  const verdict = (met, text) => `${met ? '✓ Meets' : '✗ Misses'} the target of ${text}`;
  $('tiles').replaceChildren(
    tile('Average wait in line', time(now.Wq, u), verdict(now.meetsWait, minutesText(wait)), !now.meetsWait),
    tile(shareLabel(within), percent(now.share), verdict(now.meetsShare, `${number(share)}%`), !now.meetsShare),
    tile('Servers busy', percent(now.rho), 'utilization'),
    tile('Have to wait at all', percent(now.pWait), 'Erlang C'),
    tile('Time from arrival to done', time(now.W, u), 'average, wait and service'),
    tile('In line', now.Lq > 0 && now.Lq < 0.01 ? 'under 0.01' : number(now.Lq), 'average number waiting'),
    tile('In line or being served', amount(now.L), 'average number'),
  );
}

const statusOf = (row) => (row.meetsBoth ? '✓\u00a0Yes' : '✗\u00a0No');

function showStaffing({ c, pick, rows, targets, within }) {
  const u = unit();
  fillTable('staffing-table', ['Servers', 'Busy', `Average wait (${UNITS[u].short})`, shareLabel(within), 'Targets met'],
    rows.map((row) => {
      const tags = [row.c === pick && 'you need', row.c === c && 'you have'].filter(Boolean).join(', ');
      return [[String(row.c), ...(tags ? [' ', element('small', { textContent: tags })] : [])],
        percent(row.rho), short(time(row.Wq, u)).replace(` ${UNITS[u].short}`, ''), short(percent(row.share)), statusOf(row)];
    }),
    (i) => (rows[i].c === pick ? 'picked' : ''));
  const drawn = drawChart($('chart'), rows, { target: targets.wait, recommended: pick, unit: u });
  $('chart-box').hidden = !drawn;
  $('chart-missing').hidden = drawn || document.readyState !== 'complete';
}

// ---------- simulation ----------
function runSimulation() {
  const scenario = shown;
  const button = $('run');
  button.disabled = true;
  button.textContent = 'Running…';
  setTimeout(() => { // lets the button repaint first
    seed++;
    const { lambda, mu, c, targets } = scenario;
    const result = simulateRuns({ lambda, mu, c, within: targets.within, seed });
    button.disabled = false;
    button.textContent = 'Run again';
    if (shown === scenario) showSimulation(scenario, result);
  }, 30);
}

function showSimulation({ lambda, mu, c, now, within }, result) {
  const u = unit();
  const rare = now.pWait * RUNS * CUSTOMERS < 100;
  const row = (label, formula, simulated, show, skip) => [label, short(show(formula)), short(show(simulated)), skip ? 'too rare' : difference(simulated, formula)];
  fillTable('simulation-table', ['', 'Formula', 'Simulation', 'Difference'], [
    row('Average wait', now.Wq, result.Wq.mean, (v) => time(v, u), rare),
    row('Servers busy', now.rho, result.rho.mean, percent),
    row(shareLabel(within), now.share, result.share.mean, percent),
  ]);
  const { low, high } = result.Wq;
  const inside = low <= now.Wq && now.Wq <= high;
  let verdict = `The simulation puts the average wait between ${time(Math.max(0, low), u)} and ${time(high, u)} (95% range). The formula's ${time(now.Wq, u)} is ${
    inside ? 'inside that range, so the two agree.' : 'just outside it. That happens by chance about 1 time in 20, so run it again to see.'}`;
  if (rare) verdict = 'Almost nobody waits here, so the simulation sees too few waits to measure an average.';
  else if (!warmupIsEnough(lambda, mu, c)) verdict = 'At more than 99% busy, the line takes so long to settle that this simulation is too short for a fair comparison. Trust the formula here.';
  $('simulation-verdict').textContent = verdict;
  $('simulation-result').hidden = false;
}

// ---------- sharing ----------
function tableText(separator) {
  const { rows, pick, within } = shown;
  const { perHour, long } = UNITS[unit()];
  const rounded = (value) => String(Number(value.toFixed(4)));
  return [
    ['Servers', 'Busy (%)', `Average wait (${long})`, `Wait ${number((within / 60) * perHour, 4).replaceAll(',', '')} ${long} or less (%)`, 'Both targets met', 'Recommended'],
    ...rows.map((r) => [r.c, rounded(r.rho * 100), rounded(r.Wq * perHour), rounded(r.share * 100), r.meetsBoth ? 'yes' : 'no', r.c === pick ? 'yes' : 'no']),
  ].map((cells) => cells.join(separator)).join('\r\n');
}

async function copy(text, done) {
  try {
    await navigator.clipboard.writeText(text);
    $('copy-status').textContent = done;
  } catch {
    $('copy-status').textContent = 'Your browser did not allow copying.';
  }
}

function downloadCsv() {
  // The byte order mark makes Excel read the file as UTF-8.
  const url = URL.createObjectURL(new Blob([`\uFEFF${tableText(',')}\r\n`], { type: 'text/csv;charset=utf-8' }));
  element('a', { href: url, download: 'queue-staffing.csv' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Keep the inputs in the page address, so a scenario can be bookmarked or sent. */
function saveToAddress() {
  const query = new URLSearchParams(NAMES.map((name) => [name, $(name).value.trim()]));
  if (unit() === 'h') query.set('unit', 'h');
  try { history.replaceState(null, '', `?${query}`); } catch { /* not allowed here: carry on */ }
}

function loadFromAddress() {
  const query = new URLSearchParams(location.search);
  setInputs(PRESETS[0]);
  for (const name of NAMES) if (query.has(name)) $(name).value = query.get(name).slice(0, 12);
  $('unit-h').checked = query.get('unit') === 'h';
  $('unit-min').checked = !$('unit-h').checked;
}

// ---------- start ----------
$('preset').append(...PRESETS.map((p, i) => element('option', { value: String(i), textContent: p.name })));
$('preset').addEventListener('change', () => {
  const preset = PRESETS[$('preset').value];
  if (preset) setInputs(preset);
  refresh();
});
for (const name of NAMES) $(name).addEventListener('input', refresh);
for (const id of ['unit-min', 'unit-h']) $(id).addEventListener('change', refresh);
$('inputs').addEventListener('submit', (event) => event.preventDefault());
$('run').addEventListener('click', runSimulation);
$('copy-table').addEventListener('click', () => copy(tableText('\t'), 'Copied. Paste it into a spreadsheet.'));
$('download-csv').addEventListener('click', downloadCsv);
$('copy-link').addEventListener('click', () => copy(location.href, 'Link copied.'));

const redraw = () => { if (shown?.rows.length) showStaffing(shown); };
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', redraw);
if (!chartReady()) addEventListener('load', redraw);

loadFromAddress();
refresh();
