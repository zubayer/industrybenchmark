// Connects the page to the calculation modules. All text goes in as text, never as HTML.
import { barDrawing, barSizes } from './bars.js';
import { toCsv } from './csv.js';
import { NUMBERS, WORDS, calculate, emptyRequest, fromBackup, isBlank, readNumbers, savings, shortRows, toBackup } from './model.js';
import { deliver, printPage, store } from './platform.js';
import { exampleRequest } from './sample.js';
import { basisWords, money, riskName, riskWords, tiles, verdict } from './words.js';

const $ = (id) => document.getElementById(id);
const TABS = ['numbers', 'result', 'request'];
const MAX_FILE = 100_000;

let own = emptyRequest();
let example = null; // the made-up request while it is on show, changed in memory only
let undo = null; // the request before the last change that can be taken back
let tab = 'result';
const touched = new Set(); // fields whose messages may show

const request = () => example ?? own;

// ---------- the fields ----------
const GROUPS = {
  title: [['title', 'What do you want to buy?', 'For example: Case sealer for packing line 2']],
  cost: [['equipment', 'Equipment price ($)'], ['installation', 'Installation ($)'], ['training', 'Training ($)'], ['other', 'Other, such as freight ($)']],
  life: [
    ['life', 'Life (whole years)', 'How long you’ll use it.'],
    ['marr', 'MARR (% a year)', 'Minimum attractive rate of return. Finance sets it.'],
    ['salvage', 'Salvage value at the end ($)', 'What it sells for then. Put a minus in front if removing it costs money.'],
  ],
  save: [
    ['laborHours', 'Labor hours saved a year'], ['laborRate', 'Cost per labor hour, with benefits ($)'],
    ['scrapUnits', 'Scrap units avoided a year'], ['scrapCost', 'Cost per scrapped unit ($)'],
    ['downHours', 'Downtime hours avoided a year'], ['downCost', 'Cost per downtime hour ($)'],
    ['maintenance', 'Added maintenance a year ($)', 'Taken off the savings. Put a minus in front if maintenance gets cheaper.'],
  ],
  tax: [['taxRate', 'Income tax rate (%)'], ['method', 'Depreciation']],
  words: [
    ['person', 'Requested by'], ['site', 'Site or department'],
    ['purpose', 'Purpose: what is wrong today?'], ['options', 'Options you looked at, including doing nothing'],
    ['basis', 'Where the savings numbers come from'], ['recommendation', 'Your recommendation'],
  ],
};
const METHOD_NAMES = { 5: 'MACRS, 5-year property', 3: 'MACRS, 3-year property', 7: 'MACRS, 7-year property', 10: 'MACRS, 10-year property', all: 'All in year 1 (100% special allowance)' };
const LONG = ['purpose', 'options', 'basis', 'recommendation'];

function element(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}

function buildField([key, label, hint]) {
  let input;
  if (key === 'method') input = element('select', { id: key }, ...Object.entries(METHOD_NAMES).map(([value, textContent]) => element('option', { value, textContent })));
  else if (LONG.includes(key)) input = element('textarea', { id: key, rows: 4, maxLength: WORDS[key] });
  else input = element('input', { id: key, type: 'text', autocomplete: 'off', maxLength: WORDS[key] ?? 24, inputMode: NUMBERS[key] && !['salvage', 'maintenance'].includes(key) ? 'decimal' : 'text' });
  const note = key === 'method' ? 'The allowance is for property that qualifies and was acquired after January 19, 2025.' : LONG.includes(key) ? `Up to ${WORDS[key]} characters, so that the request fits one page.` : hint;
  input.setAttribute('aria-describedby', `${note ? `${key}-hint ` : ''}${key}-error`);
  input.addEventListener('input', () => edit(key, input.value));
  input.addEventListener('change', () => { touched.add(key); showErrors(); });
  return element('div', { className: LONG.includes(key) || ['title', 'maintenance', 'method'].includes(key) ? 'field wide' : 'field' },
    element('label', { htmlFor: key, textContent: label }), input,
    ...(note ? [element('p', { className: 'hint', id: `${key}-hint`, textContent: note })] : []),
    element('p', { className: 'error', id: `${key}-error`, hidden: true }));
}

const inputs = () => Object.values(GROUPS).flat().map(([key]) => key);
const fill = () => { for (const key of inputs()) $(key).value = request()[key]; $('tax').open = !!request().taxRate.trim(); };

function setText(id, text) {
  $(id).textContent = text;
  $(id).hidden = !text;
}

/** Shows messages for the fields that were left, or takes them away once fixed. While typing, no new one appears. */
function showErrors(typing = false) {
  const { errors } = readNumbers(request());
  for (const key of Object.keys(NUMBERS)) {
    const message = touched.has(key) ? errors[key] ?? '' : '';
    if (typing && message && $(`${key}-error`).hidden) continue;
    setText(`${key}-error`, message);
    $(key).setAttribute('aria-invalid', String(!!message));
  }
}

function say(message, before = null) {
  undo = before;
  setText('status-text', message);
  $('status').hidden = !message;
  $('undo').hidden = !before;
}

// ---------- keeping the request ----------
function load() {
  let text = null;
  try {
    text = store.read();
    if (text) return fromBackup(text);
  } catch (error) {
    if (text) {
      try { store.setAside(text); } catch { /* storage is off or full */ }
      say(`The saved request could not be read, so this is a new one. The old text was kept in this browser. ${error.message}`);
    }
  }
  return emptyRequest();
}

function keep(next) {
  if (example) { example = next; return; }
  own = next;
  let problem = '';
  try { store.write(toBackup(own)); } catch { problem = 'This browser is not saving your entries. Save to a file under Numbers before you close the page.'; }
  setText('storage-problem', problem);
}

function edit(key, value) {
  keep({ ...request(), [key]: value });
  say('');
  showErrors(true);
  render();
}

/** Puts a whole request on the page. */
function replace(next, message = '', before = null) {
  keep(next);
  touched.clear();
  fill();
  showErrors();
  say(message, before);
  render();
}

function showExample(on) {
  example = on ? exampleRequest() : null;
  touched.clear();
  fill();
  showErrors();
  say('');
}

// ---------- the views ----------
/** The results, or how many entries are still in the way. */
function current() {
  const { values, errors } = readNumbers(request());
  const wrong = Object.keys(errors);
  return wrong.length ? { values, errors, wrong } : { values, errors, wrong, result: calculate(values, request().method) };
}

function fillSum(id, rows) {
  $(id).replaceChildren(...sumRows(rows));
}
const sumRows = (rows) => rows.flatMap(([name, amount], i) => ['dt', 'dd'].map((tag, col) => element(tag, { textContent: col ? money(amount) : name, className: i === rows.length - 1 ? 'total' : '' })));

const costRows = (v, all) => [['Equipment', v.equipment], ['Installation', v.installation], ['Training', v.training], ['Other', v.other]].filter(([, amount], i) => all || amount || !i).concat([['First cost', v.equipment + v.installation + v.training + v.other]]);
const saveRows = (v) => {
  const s = savings(v);
  return [['Labor', s.labor], ['Scrap', s.scrap], ['Downtime', s.downtime], ['Added maintenance', -s.maintenance], ['Net savings a year', s.net]];
};

function fillTable(table, headers, rows) {
  const head = element('tr', {}, ...headers.map((textContent) => element('th', { scope: 'col', textContent })));
  const body = rows.map((cells) => element('tr', {}, ...cells.map((textContent, col) => element(col ? 'td' : 'th', { textContent, ...(!col && { scope: 'row' }) }))));
  table.replaceChildren(element('thead', {}, head), element('tbody', {}, ...body));
}

function drawBars(table, risks) {
  const { zero, bars } = barSizes(risks.map((r) => r.npv));
  table.replaceChildren(element('tbody', {}, ...risks.map(({ change, npv }, i) => element('tr', { className: change === 0 ? 'now' : '' },
    element('th', { scope: 'row', textContent: riskName(change) }),
    element('td', { className: 'track' }, barDrawing(bars[i], zero, npv < 0)),
    element('td', { textContent: money(npv) })))));
  table.setAttribute('aria-label', 'NPV when savings change');
}

const tileNodes = (result, values) => tiles(result, values).map(([name, { value, note }]) => element('div', {}, element('dt', { textContent: name }), element('dd', { textContent: value }), ...(note ? [element('dd', { className: 'note', textContent: note })] : [])));

function showNumbers({ values, errors, result }) {
  const sum = (key) => (errors[key] || Number.isNaN(values[key]) ? 0 : values[key]);
  const usable = Object.fromEntries(Object.keys(NUMBERS).map((key) => [key, sum(key)]));
  fillSum('sum-cost', [['First cost', usable.equipment + usable.installation + usable.training + usable.other]]);
  fillSum('sum-save', saveRows(usable));
  $('live').textContent = result ? verdict(result, values.marr) : '';
  $('where').textContent = example ? 'The example isn’t saved. Opening a file or starting your own request replaces it on this page.' : store.about;
  $('see-example').hidden = !!example;
  $('delete-all').hidden = !!example;
}

function showResult({ values, wrong, result }) {
  $('result-title').textContent = request().title.trim() || 'Unnamed request';
  $('ready').hidden = !result;
  $('to-numbers').hidden = !!result;
  if (!result) {
    $('answer').textContent = 'No result yet.';
    $('answer-note').textContent = missing(wrong);
    return;
  }
  $('answer').textContent = verdict(result, values.marr);
  $('answer-note').textContent = `${money(result.first)} today, for net savings of ${money(result.savings.net)} a year over ${values.life} ${values.life === 1 ? 'year' : 'years'}. ${result.tax ? `This is after tax. Before tax, NPV is ${money(result.beforeTax)} at the same MARR.` : 'This is before income tax.'}`;
  $('tiles').replaceChildren(...tileNodes(result, values));
  $('risk-card').hidden = result.breakEven === null;
  $('risk-words').textContent = riskWords(result);
  drawBars($('risk-bars'), result.risks);
  const taxed = !!result.tax;
  const last = values.life;
  fillTable($('flows'), ['Year', ...(taxed ? ['Net savings', 'Depreciation', 'Tax', 'Salvage after tax'] : []), 'Cash flow', 'Present value', 'Running total', 'Discounted total'], result.rows.map((r) => [
    String(r.year),
    ...(taxed ? (r.year ? [money(result.savings.net), money(r.depreciation), money(r.tax), r.year === last ? money(r.atEnd) : '–'] : ['–', '–', '–', '–']) : []),
    money(r.flow), money(r.present), money(r.total), money(r.discounted),
  ]));
}

const missing = (wrong) => `${wrong.length === 1 ? 'One entry' : `${wrong.length} entries`} under Numbers still ${wrong.length === 1 ? 'needs' : 'need'} attention: ${wrong.slice(0, 4).map((key) => NUMBERS[key].name).join(', ')}${wrong.length > 4 ? ' and more' : ''}.`;

function showRequest({ values, wrong, result }) {
  const r = request();
  setText('not-ready', result ? '' : `The request appears here once the numbers are complete. ${missing(wrong)}`);
  for (const id of ['print-row', 'preview-hint', 'paper']) $(id).hidden = !result;
  if (!result) return $('paper').replaceChildren();
  const words = (title, key) => {
    const text = r[key].trim().replace(/\n\s*\n+/g, '\n');
    return text ? [element('h3', { textContent: title }), element('p', { className: 'words', textContent: text })] : [];
  };
  const today = new Date().toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
  const bars = element('table', { className: 'bars' });
  if (result.breakEven !== null) drawBars(bars, result.risks);
  const flows = element('table');
  fillTable(flows, ['Year', 'Cash flow', 'Present value', 'Discounted total'], shortRows(result.rows).map((l) => [l.from === l.to ? String(l.from) : `${l.from} to ${l.to}`, `${money(l.flow)}${l.from === l.to ? '' : ' each'}`, money(l.present), money(l.discounted)]));
  $('paper').replaceChildren(
    element('header', {}, element('h2', { textContent: `Capital request: ${r.title.trim() || 'unnamed'}` }), element('p', { textContent: [r.site.trim(), r.person.trim(), today].filter(Boolean).join(' · ') })),
    element('p', { className: 'verdict', textContent: verdict(result, values.marr) }),
    element('dl', { className: 'tiles' }, ...tileNodes(result, values)),
    ...words('Recommendation', 'recommendation'), ...words('Purpose', 'purpose'), ...words('Options', 'options'),
    element('div', { className: 'pair' },
      element('div', {}, element('h3', { textContent: 'Cost' }), element('dl', { className: 'sum' }, ...sumRows(costRows(values, false)))),
      element('div', {}, element('h3', { textContent: 'Savings a year' }), element('dl', { className: 'sum' }, ...sumRows(saveRows(values).filter(([, amount], i, all) => amount || i === all.length - 1))))),
    ...words('Where the savings come from', 'basis'),
    element('div', { className: 'pair' },
      element('div', {}, element('h3', { textContent: 'Cash flow' }), element('div', { className: 'scroll' }, flows)),
      result.breakEven === null ? '' : element('div', {}, element('h3', { textContent: 'NPV if the savings differ' }), bars, element('p', { className: 'small', textContent: riskWords(result) }))),
    element('p', { className: 'small basis', textContent: `Life ${values.life} ${values.life === 1 ? 'year' : 'years'}, salvage value ${money(values.salvage)}. ${basisWords(result, values, r.method)}` }),
    element('div', { className: 'sign' }, ...['Requested by', 'Date', 'Approved by', 'Date'].map((textContent) => element('p', { textContent }))));
}

function render() {
  $('example-note').hidden = !example;
  $('leave-example').textContent = isBlank(own) ? 'Start my own request' : 'Back to my request';
  const now = current();
  ({ numbers: showNumbers, result: showResult, request: showRequest })[tab](now);
}

function openTab(name, focus = false) {
  tab = name;
  for (const t of TABS) {
    $(`tab-${t}`).setAttribute('aria-selected', String(t === name));
    $(`tab-${t}`).tabIndex = t === name ? 0 : -1;
    $(`panel-${t}`).hidden = t !== name;
  }
  if (focus) $(`tab-${name}`).focus();
  render();
}

/** Shows every message, and moves to the first field that has one. */
function toFirstProblem() {
  openTab('numbers');
  for (const key of Object.keys(NUMBERS)) touched.add(key);
  showErrors();
  const { errors } = current();
  const first = inputs().find((key) => errors[key]);
  if (!first) return false;
  if (first === 'taxRate') $('tax').open = true;
  $(first).focus();
  return true;
}

/** Asks for a second tap on the same button before something is deleted. */
function twice(id, question, act) {
  const label = $(id).textContent;
  const calm = () => { $(id).textContent = label; };
  $(id).addEventListener('blur', calm);
  $(id).addEventListener('click', () => {
    if ($(id).textContent === label) { $(id).textContent = question; return; }
    calm();
    act();
  });
}

const fileName = (ending) => `${example ? 'example-' : ''}capital-request${ending}`;

function start() {
  for (const [group, fields] of Object.entries(GROUPS)) $(`fields-${group}`).replaceChildren(...fields.map(buildField));
  own = load();
  if (isBlank(own)) example = exampleRequest();
  fill();
  TABS.forEach((name, i) => {
    $(`tab-${name}`).addEventListener('click', () => { say(''); openTab(name); });
    $(`tab-${name}`).addEventListener('keydown', (event) => {
      const target = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: TABS.length - 1 }[event.key];
      if (target === undefined) return;
      event.preventDefault();
      openTab(TABS[(target + TABS.length) % TABS.length], true);
    });
  });
  $('leave-example').addEventListener('click', () => { showExample(false); openTab(isBlank(own) ? 'numbers' : 'result', true); });
  $('see-example').addEventListener('click', () => { showExample(true); openTab('result', true); });
  $('numbers').addEventListener('submit', (event) => { event.preventDefault(); if (!toFirstProblem()) openTab('result', true); });
  $('to-numbers').addEventListener('click', toFirstProblem);
  $('to-request').addEventListener('click', () => openTab('request', true));
  $('print').addEventListener('click', printPage);
  $('undo').addEventListener('click', () => { const before = undo; replace(before); $(`tab-${tab}`).focus(); });

  $('save-csv').addEventListener('click', async () => say(await deliver(fileName('-cash-flow.csv'), toCsv(current().result), 'text/csv')));
  $('backup').addEventListener('click', async () => say(await deliver(fileName('.json'), toBackup(request()), 'application/json')));
  $('restore').addEventListener('change', async (event) => {
    const [file] = event.target.files;
    event.target.value = '';
    if (!file) return;
    try {
      if (file.size > MAX_FILE) throw new Error('That file is too large.');
      const next = fromBackup(await file.text());
      const before = own;
      example = null;
      replace(next, `Opened ${next.title.trim() || 'the request'}.`, before);
    } catch (error) {
      say(`${error.message} Nothing was changed.`);
    }
  });
  twice('delete-all', 'Tap again to delete the whole request', () => { const before = request(); replace(emptyRequest(), 'Deleted the request.', before); });
  store.onOtherTab((text) => { try { own = fromBackup(text); if (!example) { fill(); showErrors(); say(''); render(); } } catch { /* keep what is here */ } });
  window.addEventListener('beforeprint', () => { if (tab !== 'request') openTab('request'); });
  openTab('result');
}

start();
