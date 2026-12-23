// Connects the page to the calculation modules.
import { MAX_ROWS, classify, parseItems, toCsv } from './abc.js';
import { chartsReady, costChart, money, paretoChart, stockChart } from './charts.js';
import { FIELDS, SERVICE_LEVELS, analyseItem, annualCost, checkFields, costCurve, serviceLevelTable } from './inventory.js';
import { SIM_DAYS, buildPolicies, comparePolicies, longRun } from './simulate.js';

const $ = (id) => document.getElementById(id);
const STORE = 'inventory-policy-lab';
const MAX_FILE = 2_000_000;
const MAX_BARS = 40;

const SIM_FIELDS = {
  reviewDays: { label: 'Review period R', unit: 'days, for (R, S)', min: 1, max: 365, integer: true },
  seed: { label: 'Random seed', unit: 'same seed, same year', min: 0, max: 4294967295, integer: true, optional: 42 },
  quantity: { label: 'Order quantity Q', unit: 'blank = EOQ', min: 0, exclusive: true, max: 1e9, optional: null },
  reorder: { label: 'Reorder point s', unit: 'blank = formula', min: 0, max: 1e9, optional: null },
};
const ABC_FIELDS = {
  limitA: { label: 'Class A up to', unit: '% of value', min: 0, exclusive: true, max: 99 },
  limitB: { label: 'Class B up to', unit: '% of value', min: 0, exclusive: true, max: 99.9 },
};
const SAMPLE = {
  demand: 20, demandSd: 6, leadTime: 9, leadTimeSd: 1.5, orderCost: 45, unitCost: 18,
  holdingRate: 22, serviceLevel: 95, workingDays: 365, reviewDays: 14, seed: 42, quantity: '', reorder: '',
};
const SHARED = Object.keys(SAMPLE);

const state = { item: null, result: null, sim: null, abc: null };

// ---------- small helpers ----------
const num = (value, digits = 0) =>
  value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits });
const pct = (share, digits = 1) => `${num(share * 100, digits)}%`;
/** More decimals for small quantities, so 0.42 units does not show as 0. */
const units = (value) => num(value, Math.abs(value) < 10 && !Number.isInteger(value) ? 2 : 0);

function element(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

/** Fill a table. The first column is a row header. All text goes in as text, never as HTML. */
function fillTable(id, headers, rows, picked = () => false) {
  const head = element('tr', {}, ...headers.map((h) => element('th', { scope: 'col', textContent: h })));
  const body = rows.map((cells, i) =>
    element('tr', { className: picked(i) ? 'picked' : '' }, ...cells.map((c, col) =>
      (col === 0 ? element('th', { scope: 'row', textContent: c }) : element('td', { textContent: c })))));
  $(id).replaceChildren(element('thead', {}, head), element('tbody', {}, ...body));
}

function fillList(id, pairs) {
  $(id).replaceChildren(...pairs.map(([term, value, unit]) => {
    const dd = element('dd', {}, value);
    if (unit) dd.append(' ', element('small', { textContent: unit }));
    return element('div', {}, element('dt', { textContent: term }), dd);
  }));
}

function buildFields(container, fields) {
  $(container).append(...Object.entries(fields).map(([key, field]) => {
    const label = element('label', { htmlFor: key }, `${field.label} `, element('span', { className: 'unit', textContent: `(${field.unit})` }));
    const input = element('input', { id: key, name: key, type: 'text', inputMode: 'decimal', autocomplete: 'off' });
    input.setAttribute('aria-describedby', `${key}-error`);
    return element('div', { className: 'field' }, label, input, element('p', { id: `${key}-error`, className: 'error', hidden: true }));
  }));
}

function readFields(fields) {
  const raw = Object.fromEntries(Object.keys(fields).map((key) => [key, $(key).value]));
  return checkFields(fields, raw);
}
function showErrors(fields, errors) {
  for (const key of Object.keys(fields)) {
    $(key).setAttribute('aria-invalid', String(Boolean(errors[key])));
    $(`${key}-error`).textContent = errors[key] ?? '';
    $(`${key}-error`).hidden = !errors[key];
  }
}
function showProblem(prefix, message) {
  $(`${prefix}-problem`).textContent = message ?? '';
  $(`${prefix}-problem`).hidden = !message;
  $(`${prefix}-results`).hidden = Boolean(message);
}

function download(name, headers, rows) {
  // The byte order mark makes Excel read accented letters correctly.
  const url = URL.createObjectURL(new Blob(['\uFEFF', toCsv(headers, rows)], { type: 'text/csv;charset=utf-8' }));
  element('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const isOpen = (name) => !$(`panel-${name}`).hidden;

// ---------- order size and safety stock ----------
function updatePolicy() {
  const { values, errors } = readFields(FIELDS);
  showErrors(FIELDS, errors);
  if (Object.keys(errors).length) {
    state.item = state.result = null;
    showProblem('policy', 'Fix the inputs marked above to see results.');
    return;
  }
  showProblem('policy');
  const item = values;
  const r = analyseItem(item);
  Object.assign(state, { item, result: r });

  $('policy-answer').textContent =
    `Order ${units(r.eoq)} units each time stock on hand plus on order falls to ${units(r.reorderPoint)}.`;
  $('demand-note').hidden = item.demandSd <= item.demand * 0.5;
  $('demand-note').textContent =
    'Demand varies a lot compared with its average. The normal distribution behind these formulas fits poorly here, so real service is likely to fall short of the target.';
  fillList('policy-tiles', [
    ['Order quantity (EOQ)', units(r.eoq), 'units'],
    ['Reorder point', units(r.reorderPoint), 'units'],
    ['Safety stock', units(r.safetyStock), 'units'],
    ['Ordering + holding cost', money(r.cost.total), `a year, plus ${money(r.safetyStockCost)} for safety stock`],
  ]);
  fillList('policy-facts', [
    ['Annual demand D', `${units(r.annualDemand)} units`],
    ['Holding cost H per unit per year', `$${num(r.holdingCost, 2)}`],
    ['Orders per year', num(r.ordersPerYear, 1)],
    ['Working days between orders', num(r.cycleDays, 1)],
    ['Annual ordering cost', money(r.cost.ordering)],
    ['Annual holding cost of cycle stock', money(r.cost.holding)],
    ['Annual holding cost of safety stock (extra)', money(r.safetyStockCost)],
    ['Expected demand during lead time', `${units(r.leadTimeDemand)} units`],
    ['Standard deviation of demand during lead time', `${num(r.sigma, 2)} units`],
    ['z value for the service level', num(r.z, 3)],
  ]);

  const levels = serviceLevelTable(item);
  fillTable('service-table', ['Service level', 'z', 'Safety stock', 'Reorder point', 'Safety stock cost a year'],
    levels.map((l) => [`${l.serviceLevel}%`, num(l.z, 3), units(l.safetyStock), units(l.reorderPoint), money(l.holdingCost)]),
    (i) => SERVICE_LEVELS[i] === item.serviceLevel);

  const ratios = [0.5, 0.75, 0.9, 1, 1.1, 1.25, 1.5, 2, 3];
  fillTable('cost-table', ['Order quantity', 'Ordering', 'Holding', 'Total', 'Above lowest'], ratios.map((ratio) => {
    const c = annualCost(r.annualDemand, item.orderCost, r.holdingCost, r.eoq * ratio);
    return [ratio === 1 ? `${units(r.eoq)} (EOQ)` : units(r.eoq * ratio), money(c.ordering), money(c.holding), money(c.total), pct(c.total / r.cost.total - 1)];
  }), (i) => ratios[i] === 1);
  if (isOpen('policy')) costChart(costCurve(r, item.orderCost), r.eoq);
}

// ---------- simulation ----------
const POLICY_NAMES = { sQ: 'Fixed order size (s, Q)', RS: 'Fixed review day (R, S)' };

function updateSimulation() {
  state.sim = null;
  const { values, errors } = readFields(SIM_FIELDS);
  showErrors(SIM_FIELDS, errors);
  const { item, result } = state;
  $('sim-item').hidden = !item;
  if (!item) return showProblem('sim', 'Fix the item inputs on the first tab to run the simulation.');
  $('sim-item').textContent =
    `Item: ${units(item.demand)} units a day (standard deviation ${units(item.demandSd)}), lead time ${units(item.leadTime)} days (standard deviation ${units(item.leadTimeSd)}), target ${item.serviceLevel}%. Change these on the first tab.`;
  if (Object.keys(errors).length) return showProblem('sim', 'Fix the settings marked above to run the simulation.');

  const quantity = values.quantity ?? Math.max(1, Math.round(result.eoq));
  if (quantity < item.demand / 20) {
    return showProblem('sim', `An order quantity of ${units(quantity)} means more than 20 orders a day. Enter ${units(Math.ceil(item.demand / 20))} or more.`);
  }
  showProblem('sim');
  const policies = buildPolicies(item, { quantity, reorder: values.reorder, reviewDays: values.reviewDays });
  const run = comparePolicies(item, policies, values.seed);
  const long = longRun(item, policies, values.seed);
  state.sim = { run, policies, seed: values.seed };

  const days = run.sQ.stockoutDays;
  $('sim-answer').textContent =
    `With the (s, Q) policy, ${pct(run.sQ.fillRate)} of demand was met from the shelf, with ${days === 0 ? 'no stockout days' : `${days} stockout ${days === 1 ? 'day' : 'days'}`} in ${SIM_DAYS}.`;
  const both = (label, pick) => [label, pick(run.sQ, 'sQ'), pick(run.RS, 'RS')];
  const { sQ, RS } = policies;
  fillTable('compare-table', ['One simulated year', POLICY_NAMES.sQ, POLICY_NAMES.RS], [
    ['Rule', `at ${units(sQ.reorderPoint)}, order ${units(sQ.quantity)}`, `every ${RS.reviewDays} days, fill to ${units(RS.level)}`],
    both('Fill rate (units met)', (r) => pct(r.fillRate)),
    both('Stockout days', (r) => num(r.stockoutDays)),
    both('Average stock on hand', (r) => units(r.averageOnHand)),
    both('Orders placed', (r) => num(r.orders)),
    both('Ordering cost a year', (r) => money(r.cost.ordering)),
    both('Holding cost a year', (r) => money(r.cost.holding)),
    both('Total cost a year', (r) => money(r.cost.total)),
  ]);
  const longBoth = (label, pick) => [label, pick(long.sQ), pick(long.RS)];
  fillTable('long-table', [`Average of ${long.years} years`, POLICY_NAMES.sQ, POLICY_NAMES.RS], [
    longBoth(`Order cycles with no stockout (target ${item.serviceLevel}%)`, (r) => (r.cycleService === null ? 'no orders' : pct(r.cycleService))),
    longBoth('Fill rate (units met)', (r) => pct(r.fillRate, 2)),
    longBoth('Average stock on hand', (r) => units(r.averageOnHand)),
    longBoth('Total cost a year', (r) => money(r.cost)),
  ]);
  updateStockChart();
}

function updateStockChart() {
  if (!state.sim || !isOpen('sim')) return;
  const { run, policies } = state.sim;
  const key = $('chart-policy').value;
  const continuous = key === 'sQ';
  stockChart(run[key].log, continuous ? policies.sQ.reorderPoint : policies.RS.level, continuous ? 'Reorder point s' : 'Order-up-to level S');
  $('stock-note').textContent = continuous
    ? 'The reorder point is compared with stock on hand plus stock on order, so with long lead times the shelf can sit below the line.'
    : 'Stock on hand stays below S because S also covers units still on order.';
}

// ---------- ABC analysis ----------
function updateAbc() {
  state.abc = null;
  const { values, errors } = readFields(ABC_FIELDS);
  if (!errors.limitA && !errors.limitB && values.limitA >= values.limitB) errors.limitB = 'Class B must end above class A.';
  showErrors(ABC_FIELDS, errors);
  const box = $('abc-problem');
  $('abc-results').hidden = true;
  box.hidden = true;
  if (!$('abc-text').value.trim() || Object.keys(errors).length) return;

  const parsed = parseItems($('abc-text').value);
  const problems = [...parsed.errors];
  let result = null;
  if (parsed.items.length) {
    try { result = classify(parsed.items, values.limitA, values.limitB); } catch (error) { problems.push(error.message); }
  }
  if (problems.length) {
    const shown = problems.slice(0, 10).map((p) => element('li', { textContent: p }));
    if (problems.length > 10) shown.push(element('li', { textContent: `and ${problems.length - 10} more` }));
    box.replaceChildren(result ? `Some rows were left out. The results below cover ${parsed.items.length} items.` : 'These rows could not be read.', element('ul', {}, ...shown));
    box.hidden = false;
  }
  if (!result) return;

  state.abc = result;
  const { rows, summary, total } = result;
  const top = summary[0];
  $('abc-answer').textContent =
    `${top.count} of ${rows.length} items (${num(top.countShare)}%) hold ${num(top.valueShare)}% of the ${money(total)} yearly value.`;
  fillTable('abc-summary', ['Class', 'Items', 'Share of items', 'Share of value'],
    summary.map((s) => [s.class, num(s.count), `${num(s.countShare, 1)}%`, `${num(s.valueShare, 1)}%`]));
  fillTable('abc-table', ['Item', 'Class', 'Units a year', 'Unit cost', 'Yearly value', 'Share', 'Running total'],
    rows.map((r) => [r.item, r.class, units(r.units), `$${num(r.cost, 2)}`, money(r.value), `${num(r.share, 1)}%`, `${num(r.cumulative, 1)}%`]));
  $('pareto-note').textContent = rows.length > MAX_BARS ? `The chart shows the top ${MAX_BARS} of ${rows.length} items. The table has them all.` : '';
  $('abc-results').hidden = false;
  if (isOpen('abc')) paretoChart(rows.slice(0, MAX_BARS));
}

function abcMessage(text) {
  $('abc-problem').textContent = text;
  $('abc-problem').hidden = false;
}

// ---------- remember, share ----------
function writeInputs(source) {
  for (const key of SHARED) if (source[key] !== undefined && source[key] !== null) $(key).value = source[key];
}
function currentInputs() {
  return Object.fromEntries(SHARED.map((key) => [key, $(key).value.trim()]));
}
function save() {
  try { localStorage.setItem(STORE, JSON.stringify(currentInputs())); } catch { /* storage is off: carry on */ }
}
function load() {
  writeInputs(SAMPLE);
  try {
    const saved = JSON.parse(localStorage.getItem(STORE));
    if (saved && typeof saved === 'object') writeInputs(saved);
  } catch { /* nothing saved, or not readable */ }
  const query = new URLSearchParams(location.search);
  if (SHARED.some((key) => query.has(key))) {
    writeInputs(SAMPLE);
    writeInputs(Object.fromEntries(SHARED.filter((key) => query.has(key)).map((key) => [key, query.get(key).slice(0, 30)])));
  }
}
async function copyLink() {
  const query = new URLSearchParams(Object.entries(currentInputs()).filter(([, value]) => value !== ''));
  const link = `${location.origin}${location.pathname}?${query}`;
  try {
    await navigator.clipboard.writeText(link);
    $('share-status').textContent = 'Link copied. Anyone who opens it sees these inputs.';
    $('share-link').hidden = true;
  } catch {
    $('share-status').textContent = 'Copy this link:';
    $('share-link').value = link;
    $('share-link').hidden = false;
    $('share-link').select();
  }
}

// ---------- tabs ----------
const TABS = ['policy', 'sim', 'abc'];
function refresh() {
  updatePolicy();
  if (isOpen('sim')) updateSimulation();
  if (isOpen('abc')) updateAbc();
}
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

// ---------- start ----------
function start() {
  buildFields('item-fields', FIELDS);
  buildFields('sim-fields', SIM_FIELDS);
  buildFields('abc-fields', ABC_FIELDS);
  $('limitA').value = 80;
  $('limitB').value = 95;
  load();

  TABS.forEach((name, i) => {
    $(`tab-${name}`).addEventListener('click', () => openTab(name));
    $(`tab-${name}`).addEventListener('keydown', (event) => {
      const target = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: TABS.length - 1 }[event.key];
      if (target === undefined) return;
      event.preventDefault();
      openTab(TABS[(target + TABS.length) % TABS.length], true);
    });
  });

  let timer;
  const later = (work) => () => { clearTimeout(timer); timer = setTimeout(work, 150); };
  $('item-form').addEventListener('input', () => { save(); updatePolicy(); });
  $('sim-form').addEventListener('input', later(() => { save(); updateSimulation(); }));
  $('abc-form').addEventListener('input', later(updateAbc));
  for (const id of ['item-form', 'sim-form', 'abc-form']) $(id).addEventListener('submit', (event) => event.preventDefault());

  $('sample-item').addEventListener('click', () => { writeInputs(SAMPLE); save(); refresh(); });
  $('copy-link').addEventListener('click', copyLink);
  $('chart-policy').addEventListener('change', updateStockChart);

  $('sample-abc').addEventListener('click', async () => {
    try {
      const response = await fetch('data/sample-items.csv');
      if (!response.ok) throw new Error(String(response.status));
      $('abc-text').value = await response.text();
      updateAbc();
    } catch { abcMessage('The sample file could not be loaded. Paste your own rows instead.'); }
  });
  $('abc-file').addEventListener('change', (event) => {
    const file = event.target.files[0];
    if (!file) return;
    if (file.size > MAX_FILE) return abcMessage(`That file is too large. Use one with up to ${num(MAX_ROWS)} rows.`);
    const reader = new FileReader();
    reader.onload = () => { $('abc-text').value = reader.result; updateAbc(); };
    reader.onerror = () => abcMessage('That file could not be read.');
    reader.readAsText(file);
  });

  $('service-csv').addEventListener('click', () => {
    if (!state.item) return;
    download('service-levels.csv', ['service_level_percent', 'z', 'safety_stock', 'reorder_point', 'safety_stock_cost_per_year'],
      serviceLevelTable(state.item).map((l) => [l.serviceLevel, l.z, l.safetyStock, l.reorderPoint, l.holdingCost]));
  });
  $('log-csv').addEventListener('click', () => {
    if (!state.sim) return;
    const key = $('chart-policy').value;
    download(`daily-log-${key}-seed-${state.sim.seed}.csv`, ['day', 'opening', 'received', 'demand', 'sold', 'lost', 'closing', 'ordered', 'on_order'],
      state.sim.run[key].log.map((d) => [d.day, d.opening, d.received, d.demand, d.sold, d.lost, d.closing, d.ordered, d.onOrder]));
  });
  $('abc-csv').addEventListener('click', () => {
    if (!state.abc) return;
    download('abc-analysis.csv', ['rank', 'item', 'class', 'annual_units', 'unit_cost', 'annual_value', 'share_percent', 'running_total_percent'],
      state.abc.rows.map((r) => [r.rank, r.item, r.class, r.units, r.cost, r.value, r.share, r.cumulative]));
  });

  document.documentElement.classList.toggle('no-charts', !chartsReady());
  $('chart-warning').hidden = chartsReady();
  window.matchMedia?.('(prefers-color-scheme: dark)').addEventListener?.('change', refresh);
  refresh();
}
start();
