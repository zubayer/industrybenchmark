// Connects the page to the calculation modules. All text goes in as text, never as HTML.
import { mergeTable, positionsToCsv, tableFromCsv, tripsToCsv } from './csv.js';
import { drawLayout, extentOf, number } from './draw.js';
import { MAX_EXACT, bestArrangement, distanceMatrix, pairTravel, score, swapSearch } from './flow.js';
import { LAYOUTS, MAX_DEPARTMENTS, POSITIONS, addDepartment, readNumber, readPlan, removeDepartment, sharedSpots } from './model.js';
import { EXAMPLES } from './sample.js';

const $ = (id) => document.getElementById(id);
const STORE = 'layout-flow-analyzer';
const MAX_FILE = 1_000_000;
const TABS = ['compare', ...LAYOUTS, 'trips'];
const SETTINGS = ['metric', 'unit', 'cost', 'days'];
const DEFAULTS = { metric: 'rectilinear', unit: 'ft', cost: '', days: '250' };

const state = { departments: [], trips: [], undo: null, tab: 'compare', result: null, swaps: null };

// ---------- small helpers ----------
const plan = () => ({ departments: state.departments, trips: state.trips });
const settings = () => Object.fromEntries(SETTINGS.map((id) => [id, $(id).value]));
const distance = (value) => `${number(value)} ${$('unit').value}`;
const money = (value) => value.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: Math.abs(value) < 100 ? 2 : 0 });
const percent = (share) => `${number(share * 100)}%`;
const plural = (count, word) => `${number(count)} ${word}${count === 1 ? '' : 's'}`;
/** True when two scores differ by more than rounding. */
const differs = (a, b) => Math.abs(a - b) > Math.max(a, b) * 1e-9;

function element(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

/** Fill a table. The first column is a row header. */
function fillTable(table, headers, rows) {
  const head = element('tr', {}, ...headers.map((h) => element('th', { scope: 'col', textContent: h })));
  const body = rows.map((cells) => element('tr', {}, ...cells.map((c, col) =>
    (col === 0 ? element('th', { scope: 'row', textContent: c }) : element('td', { textContent: c, className: c.includes(', ') ? 'names' : '' })))));
  table.replaceChildren(element('thead', {}, head), element('tbody', {}, ...body));
}

function download(name, text) {
  // The byte order mark makes Excel read accented letters correctly.
  const url = URL.createObjectURL(new Blob([`\uFEFF${text}`], { type: 'text/csv;charset=utf-8' }));
  element('a', { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// ---------- the plan ----------
/** Swap the whole plan. With a `message`, the old one can be brought back with Undo. */
function replacePlan({ departments, trips, settings: chosen }, message) {
  state.undo = message ? { ...plan(), settings: settings() } : null;
  state.departments = departments;
  state.trips = trips;
  if (chosen) for (const id of SETTINGS) $(id).value = chosen[id];
  showMessage(message ?? '', true);
  openTab(state.tab);
}

function showMessage(message, canUndo = false) {
  if (!canUndo) state.undo = null;
  $('status-text').textContent = message;
  $('status').hidden = !message;
  $('undo').hidden = !state.undo;
}

/** An edit by hand ends the chance to undo the last big change. */
function edited() {
  showMessage('');
  refresh();
}

function add(focus) {
  if (state.departments.length >= MAX_DEPARTMENTS) return showMessage(`This tool handles up to ${MAX_DEPARTMENTS} departments.`);
  const used = new Set(state.departments.map((d) => d.name.trim().toLowerCase()));
  let n = state.departments.length + 1;
  while (used.has(`department ${n}`)) n++;
  replacePlan(addDepartment(plan(), `Department ${n}`));
  focus?.();
}

// ---------- layout tabs ----------
function buildLayoutPanel(layout) {
  const panel = $(`panel-${layout}`);
  const other = LAYOUTS.find((l) => l !== layout);
  panel.append($('layout-panel').content.cloneNode(true));
  panel.querySelector('.positions-hint').textContent = `The center point of each department in Layout ${layout}. x goes to the right and y goes up. Names are shared by both layouts.`;
  panel.querySelector('.copy').textContent = `Copy positions from Layout ${other}`;
  panel.querySelector('.copy').addEventListener('click', () => {
    replacePlan({
      departments: state.departments.map((d) => ({ ...d, [`${layout}x`]: d[`${other}x`], [`${layout}y`]: d[`${other}y`] })), trips: state.trips,
    }, `Layout ${layout} is now a copy of Layout ${other}.`);
  });
  panel.querySelector('.add').addEventListener('click', () => add(() => panel.querySelector('.departments li:last-child input').select()));
}

function drawDepartments(layout) {
  const panel = $(`panel-${layout}`);
  const fields = [['name', 'Department', 'name'], [`${layout}x`, 'x', 'x'], [`${layout}y`, 'y', 'y']];
  panel.querySelector('.departments').replaceChildren(...state.departments.map((row, i) => {
    const inputs = fields.map(([key, text, kind]) => {
      const input = element('input', { type: 'text', id: `${layout}-${i}-${kind}`, value: row[key], autocomplete: 'off', spellcheck: false, maxLength: kind === 'name' ? 40 : 12 });
      // iPhones have no minus sign on the decimal keypad, so positions keep the full keyboard.
      input.setAttribute('aria-label', `${text}, department ${i + 1}`);
      input.setAttribute('aria-describedby', `${layout}-${i}-error`);
      input.addEventListener('input', () => { row[key] = input.value; edited(); });
      return element('label', { className: `field-${kind}` }, element('span', { textContent: text }), input);
    });
    const remove = element('button', { type: 'button', className: 'remove', textContent: '×' });
    remove.setAttribute('aria-label', `Remove ${row.name.trim() || `department ${i + 1}`}`);
    remove.addEventListener('click', () => {
      replacePlan(removeDepartment(plan(), i), `Removed ${row.name.trim() || `department ${i + 1}`} and its trips.`);
      const buttons = panel.querySelectorAll('.remove');
      (buttons[Math.min(i, buttons.length - 1)] ?? panel.querySelector('.add')).focus();
    });
    return element('li', {}, element('span', { className: 'index', textContent: String(i + 1) }), ...inputs, remove,
      element('p', { id: `${layout}-${i}-error`, className: 'error', hidden: true }));
  }));
}

function markDepartments(layout, problems) {
  $(`panel-${layout}`).querySelectorAll('.departments li').forEach((item, i) => {
    const mine = problems.filter((p) => p.department === i && (p.field === 'name' || p.field[0] === layout));
    for (const kind of ['name', 'x', 'y']) {
      item.querySelector(`.field-${kind} input`).setAttribute('aria-invalid', String(mine.some((p) => p.field === (kind === 'name' ? kind : `${layout}${kind}`))));
    }
    const box = item.querySelector('.error');
    box.textContent = mine.map((p) => p.message).join(' ');
    box.hidden = !mine.length;
  });
}

// ---------- trips tab ----------
function drawChart() {
  const names = state.departments.map((d, i) => d.name.trim() || `Department ${i + 1}`);
  const head = element('tr', {}, element('th', { scope: 'col', textContent: 'From ↓ To →' }), ...names.map((name) => element('th', { scope: 'col', textContent: name })));
  const body = names.map((from, i) => element('tr', {}, element('th', { scope: 'row', textContent: from }), ...names.map((to, j) => {
    if (i === j) return element('td', { className: 'same', textContent: '–' });
    const input = element('input', { type: 'text', inputMode: 'decimal', id: `trips-${i}-${j}`, value: state.trips[i][j], autocomplete: 'off', maxLength: 12 });
    input.setAttribute('aria-label', `Trips a day from ${from} to ${to}`);
    input.addEventListener('input', () => { state.trips[i][j] = input.value; edited(); });
    return element('td', {}, input);
  })));
  $('chart').replaceChildren(element('thead', {}, head), element('tbody', {}, ...body));
}

function markChart({ problems, blanks, names }) {
  const bad = problems.filter((p) => p.from !== undefined);
  const marked = new Set(bad.map((p) => `trips-${p.from}-${p.to}`));
  for (const input of $('chart').querySelectorAll('input')) input.setAttribute('aria-invalid', String(marked.has(input.id)));
  $('trips-error').textContent = bad.slice(0, 3).map((p) => `${names[p.from]} to ${names[p.to]}: ${p.message}`).join(' ') + (bad.length > 3 ? ` And ${bad.length - 3} more.` : '');
  $('trips-error').hidden = !bad.length;
  $('blank-note').textContent = `Trips a day from the department on the left to the one on top. ${
    blanks ? `Blank cells count as no trips (${plural(blanks, 'cell')} blank now).` : 'Every cell is filled in.'}`;
}

// ---------- results ----------
function readSettings() {
  const cost = readNumber($('cost').value);
  const days = readNumber($('days').value);
  const bad = {
    cost: $('cost').value.trim() && !(cost >= 0 && cost <= 1e6) ? 'Enter a number, such as 0.02, or leave it blank.' : '',
    days: days > 0 && days <= 366 ? '' : 'Enter a number of days from 1 to 366.',
  };
  for (const [id, message] of Object.entries(bad)) {
    $(id).setAttribute('aria-invalid', String(Boolean(message)));
    $(`${id}-error`).textContent = message;
    $(`${id}-error`).hidden = !message;
  }
  return { metric: $('metric').value, cost: cost > 0 && !bad.cost && !bad.days ? cost : null, days };
}

function problemText({ names, flows, problems }) {
  if (names.length < 2) return 'Add at least two departments on the Layout A tab, or load an example on the Trips tab.';
  if (problems.length) {
    const [first] = problems;
    const more = problems.length - 1;
    const where = first.from !== undefined ? `Trips from ${names[first.from]} to ${names[first.to]}`
      : first.field === 'name' ? `Department ${first.department + 1}` : `Layout ${first.field[0]}, ${names[first.department]}`;
    return `${where}: ${first.message}${more ? ` There ${more === 1 ? 'is 1 more problem' : `are ${more} more problems`}.` : ''}`;
  }
  if (!flows.flat().some((f) => f > 0)) return 'Add trips on the Trips tab to see the travel.';
  return '';
}

/** Worth knowing, but no reason to stop. */
function overlapText({ names, spots }) {
  return LAYOUTS.flatMap((layout) => sharedSpots(spots[layout]).slice(0, 1).map(([a, b]) =>
    `${names[a]} and ${names[b]} have the same center point in Layout ${layout}, so trips between them count as zero distance.`)).join(' ');
}

function refresh() {
  save();
  $('cost-label').textContent = `Trip cost per ${$('unit').value} ($)`;
  const chosen = readSettings();
  const read = readPlan(plan());
  const problem = problemText(read);
  LAYOUTS.forEach((layout) => markDepartments(layout, read.problems));
  markChart(read);

  state.result = null;
  if (!problem) {
    const layouts = Object.fromEntries(LAYOUTS.map((layout) => {
      const distances = distanceMatrix(read.spots[layout], chosen.metric);
      const pairs = pairTravel(read.flows, distances);
      const heaviest = pairs.reduce((a, b) => (b.travel > a.travel ? b : a));
      return [layout, { spots: read.spots[layout], distances, pairs, heaviest: heaviest.travel > 0 ? heaviest : null, score: score(read.flows, distances) }];
    }));
    state.result = { ...read, ...chosen, layouts, totalTrips: read.flows.flat().reduce((a, b) => a + b, 0) };
  }
  const notice = problem || overlapText(read);
  $('problem').textContent = notice;
  $('problem').hidden = !notice;
  $('answer').textContent = problem ? 'No comparison yet.' : headline(state.result);
  $('answer-note').textContent = problem ? '' : note(state.result);
  $('answer-note').hidden = Boolean(problem);
  $('results').hidden = Boolean(problem);
  document.querySelectorAll('.layout-results').forEach((part) => { part.hidden = Boolean(problem); });
  showTab();
}

function headline({ layouts: { A, B } }) {
  if (!differs(A.score, B.score)) return 'Both layouts need the same travel.';
  if (!A.score) return 'Layout A needs no travel, and Layout B does.';
  return `Layout B needs ${percent(Math.abs(B.score - A.score) / A.score)} ${B.score < A.score ? 'less' : 'more'} travel than Layout A.`;
}

function note({ layouts: { A, B }, cost, days }) {
  const saved = (A.score - B.score) * (cost ?? 0) * days;
  const yearly = saved ? ` At your handling cost that ${saved > 0 ? 'saves' : 'adds'} ${money(Math.abs(saved))} a year.` : '';
  return `Material travels ${distance(A.score)} a day in Layout A and ${distance(B.score)} in Layout B.${yearly}`;
}

function showTab() {
  if (!state.result) return;
  if (state.tab === 'compare') showCompare();
  else if (LAYOUTS.includes(state.tab)) showLayout(state.tab);
}

function drawInto(holder, layout) {
  const { names, layouts } = state.result;
  const { spots, pairs, heaviest, score: total } = layouts[layout];
  const pair = heaviest && `${names[heaviest.a]} and ${names[heaviest.b]}`;
  const { svg, named } = drawLayout({
    names, spots, pairs, heaviest,
    extent: extentOf(...LAYOUTS.map((l) => layouts[l].spots)), // the same scale for both layouts
    most: Math.max(...pairs.map((p) => p.trips)),
    width: holder.clientWidth || 600,
    label: `Drawing of Layout ${layout}. Total travel ${distance(total)} a day.${pair ? ` The most travel is between ${pair}.` : ''}`,
    describe: (p) => `${names[p.a]} and ${names[p.b]}: ${plural(p.trips, 'trip')} × ${distance(p.distance)} = ${distance(p.travel)} a day`,
  });
  holder.replaceChildren(svg);
  return named;
}

function showCompare() {
  const { names, layouts: { A, B }, layouts, totalTrips, cost, days } = state.result;
  const named = LAYOUTS.map((layout) => drawInto($(`small-${layout}`), layout)).every(Boolean);
  $('drawing-hint').replaceChildren(
    `Thicker lines carry more trips. `, element('span', { className: 'key' }), ` marks the pair with the most travel.${named ? '' : ' Department numbers are on the layout tabs.'}`);
  const row = (label, show, value) => [label, show(A), show(B), value(B) - value(A)];
  const signed = (value, show) => (Math.abs(value) < 1e-9 ? '0' : `${value > 0 ? '+' : '−'}${show(Math.abs(value))}`);
  const rows = [row('Travel a day', (l) => distance(l.score), (l) => l.score), row('Average trip', (l) => distance(l.score / totalTrips), (l) => l.score / totalTrips)]
    .map((cells) => [...cells.slice(0, 3), signed(cells[3], distance)]);
  if (cost !== null) {
    const yearly = (l) => l.score * cost * days;
    rows.push(['Handling cost a year', money(yearly(A)), money(yearly(B)), signed(yearly(B) - yearly(A), money)]);
  }
  rows.push(['Most travel between', ...LAYOUTS.map((l) => (layouts[l].heaviest ? `${names[layouts[l].heaviest.a]}, ${names[layouts[l].heaviest.b]}` : 'none')), '']);
  fillTable($('scores'), ['', 'A', 'B', 'B − A'], rows);
  showSwaps();
}

function showSwaps() {
  const from = $('swap-start').value;
  const { names, flows, layouts } = state.result;
  const { distances, score: now } = layouts[from];
  const search = swapSearch(flows, distances);
  const best = bestArrangement(flows, distances, search.order);
  const better = best && differs(best.score, search.end) ? best : null;
  state.swaps = { from, search, better };
  const { steps, end } = search;

  $('swap-summary').textContent = steps.length
    ? `${plural(steps.length, 'swap')} would cut the travel in Layout ${from} by ${percent((now - end) / now)}, from ${distance(now)} to ${distance(end)} a day.`
    : `No single swap cuts the travel in Layout ${from}.`;
  $('swaps').hidden = !steps.length;
  fillTable($('swaps'), ['Swap', 'Travel after', 'Saves'], steps.map((s, i) => [`${i + 1}. ${names[s.a]} with ${names[s.b]}`, distance(s.after), distance(s.before - s.after)]));

  const stop = steps.length ? 'where the swaps end' : 'this one';
  $('swap-limit').textContent = better
    ? `This isn’t the best layout. Another arrangement of the same center points needs ${distance(better.score)} a day, ${percent((end - better.score) / end)} less than ${stop}. Swapping stops when no single swap helps, so it can miss it.`
    : best ? `This is the best possible: all ${number(factorial(names.length))} ways to place these departments on the same center points were checked, and none needs less travel.`
      : `A better layout may exist. Swapping stops when no single swap helps, and with more than ${MAX_EXACT} departments there are too many arrangements to check them all here.`;
  $('swap-actions').hidden = !steps.length && !better;
  $('apply-all').hidden = !steps.length;
  $('apply-all').textContent = steps.length === 1 ? 'Put this swap in Layout B' : `Put these ${steps.length} swaps in Layout B`;
  $('apply-first').hidden = steps.length < 2;
  $('apply-best').hidden = !better;
}

const factorial = (n) => (n < 2 ? 1 : n * factorial(n - 1));

/** Write an arrangement of the starting layout's center points into Layout B. Layout A stays as it is. */
function applyOrder(order, what) {
  const { from } = state.swaps;
  replacePlan({
    departments: state.departments.map((d, i) => ({ ...d, Bx: state.departments[order[i]][`${from}x`], By: state.departments[order[i]][`${from}y`] })), trips: state.trips,
  }, `Layout B is now Layout ${from} with ${what}.`);
}

function showLayout(layout) {
  const panel = $(`panel-${layout}`);
  const { names, layouts } = state.result;
  const { pairs, distances, score: total } = layouts[layout];
  panel.querySelector('.layout-title').textContent = `Layout ${layout}: ${distance(total)} a day`;
  panel.querySelector('.names-hint').hidden = drawInto(panel.querySelector('.drawing'), layout);
  const top = pairs.filter((p) => p.travel > 0).sort((p, q) => q.travel - p.travel).slice(0, 5);
  fillTable(panel.querySelector('.heaviest-pairs'), ['Between', 'Trips', 'Distance', 'Travel'],
    top.map((p) => [`${names[p.a]}, ${names[p.b]}`, number(p.trips), distance(p.distance), distance(p.travel)]));
  fillTable(panel.querySelector('.distances'), [$('unit').value, ...names], names.map((name, i) => [name, ...distances[i].map((d) => number(d))]));
}

// ---------- remember ----------
function save() {
  try { localStorage.setItem(STORE, JSON.stringify({ ...plan(), settings: settings() })); } catch { /* storage is off: carry on */ }
}

/** Rebuild a saved plan field by field, so a damaged or older one can't break the page. */
function restore(saved) {
  if (!Array.isArray(saved?.departments)) return null;
  const text = (value) => (typeof value === 'string' ? value : '');
  const departments = saved.departments.slice(0, MAX_DEPARTMENTS).map((d) => Object.fromEntries(['name', ...POSITIONS].map((key) => [key, text(d?.[key])])));
  const trips = departments.map((_, i) => departments.map((__, j) => text(saved.trips?.[i]?.[j])));
  const chosen = Object.fromEntries(SETTINGS.map((id) => [id, typeof saved.settings?.[id] === 'string' ? saved.settings[id] : DEFAULTS[id]]));
  for (const id of ['metric', 'unit']) if (![...$(id).options].some((o) => o.value === chosen[id])) chosen[id] = DEFAULTS[id];
  return { departments, trips, settings: chosen };
}

function load() {
  try {
    const saved = restore(JSON.parse(localStorage.getItem(STORE)));
    if (saved) return saved;
  } catch { /* nothing saved, or not readable */ }
  return { ...example('shop'), settings: DEFAULTS };
}

const example = (key) => structuredClone({ departments: EXAMPLES[key].departments, trips: EXAMPLES[key].trips });

// ---------- start ----------
function openTab(name, focus = false) {
  state.tab = name;
  for (const tab of TABS) {
    const on = tab === name;
    $(`tab-${tab}`).setAttribute('aria-selected', String(on));
    $(`tab-${tab}`).tabIndex = on ? 0 : -1;
    $(`panel-${tab}`).hidden = !on;
  }
  if (focus) $(`tab-${name}`).focus();
  LAYOUTS.forEach(drawDepartments); // names may have changed on another tab
  drawChart();
  refresh();
}

/** Returns true when the text held a table. */
function importText(text) {
  try {
    const table = tableFromCsv(text);
    const { added, removed, ...next } = mergeTable(plan(), table);
    const placed = added && table.trips ? ` New departments (${added}) stand on free points for now: set where they go on the layout tabs.` : '';
    replacePlan(next, `Imported ${table.trips ? 'trips' : 'positions'} for ${plural(table.names.length, 'department')}.${placed}${removed ? ` Departments not in the table (${removed}) were removed.` : ''}`);
    return true;
  } catch (error) {
    showMessage(`${error.message} Your plan was not changed.`);
    return false;
  }
}

async function importFile(event) {
  const [file] = event.target.files;
  event.target.value = ''; // lets the same file be chosen again
  if (!file) return;
  if (file.size > MAX_FILE) showMessage('That file is too large. Your plan was not changed.');
  else importText(await file.text());
}

function start() {
  LAYOUTS.forEach(buildLayoutPanel);
  TABS.forEach((name, i) => {
    $(`tab-${name}`).addEventListener('click', () => openTab(name));
    $(`tab-${name}`).addEventListener('keydown', (event) => {
      const target = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: TABS.length - 1 }[event.key];
      if (target === undefined) return;
      event.preventDefault();
      openTab(TABS[(target + TABS.length) % TABS.length], true);
    });
  });
  for (const id of SETTINGS) $(id).addEventListener('input', edited);
  $('swap-start').addEventListener('input', () => { if (state.result) showSwaps(); });
  $('apply-all').addEventListener('click', () => applyOrder(state.swaps.search.order, plural(state.swaps.search.steps.length, 'swap')));
  $('apply-first').addEventListener('click', () => applyOrder(state.swaps.search.steps[0].order, 'the first swap'));
  $('apply-best').addEventListener('click', () => applyOrder(state.swaps.better.order, 'its center points used in the best order'));
  $('undo').addEventListener('click', () => { replacePlan(state.undo); $(`tab-${state.tab}`).focus(); });

  $('add-trips').addEventListener('click', () => add(() => $('chart').querySelector('tr:last-child input')?.focus()));
  for (const key of Object.keys(EXAMPLES)) $(`load-${key}`).addEventListener('click', () => replacePlan(example(key), `Loaded the ${EXAMPLES[key].name}.`));
  $('clear-all').addEventListener('click', () => replacePlan({ departments: [], trips: [] }, 'Cleared the plan.'));
  $('import-file').addEventListener('change', importFile);
  $('use-paste').addEventListener('click', () => { if (importText($('paste').value)) $('paste').value = ''; });
  $('export-trips').addEventListener('click', () => {
    if (!state.departments.length) return showMessage('There is no plan to download yet.');
    download('from-to-chart.csv', tripsToCsv(plan()));
  });
  $('export-positions').addEventListener('click', () => {
    if (!state.departments.length) return showMessage('There is no plan to download yet.');
    download('positions.csv', positionsToCsv(plan()));
  });

  let width = 0;
  new ResizeObserver(([{ contentRect }]) => {
    if (contentRect.width === width) return;
    width = contentRect.width;
    showTab();
  }).observe(document.querySelector('main'));
  replacePlan(load());
}

start();
