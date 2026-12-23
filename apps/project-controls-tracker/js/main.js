// Connects the page to the calculation modules. All text goes in as text, never as HTML.
import { chartReady, draw } from './charts.js';
import { logToCsv, periodsToCsv, rowsFromCsv } from './csv.js';
import { dateText } from './dates.js';
import { budgetAt, costWord, isActual, latest, missing, scheduleWord, track } from './evm.js';
import { LOGS, changeTotals, choose, count, daysLate, daysOpen, hasDates, inOrder, isOpen, nextNumber, overdueItems, waitingOn } from './logs.js';
import { LISTS, emptyProject, finish, fromBackup, isBlank, mergeRows, money, periodsToCheck, readBudget, readMoney, readName, saveItem, savePeriod, toBackup } from './model.js';
import { deliver, printPage, store } from './platform.js';
import { exampleProject } from './sample.js';

const $ = (id) => document.getElementById(id);
const TABS = ['report', ...LISTS, 'value', 'setup'];
const PANELS = ['report', 'log', 'value', 'setup'];
const PAGE = 25;
const MAX_FILE = 5_000_000;
const now = () => dateText(new Date());

let own = emptyProject();
let example = null; // the made-up project while it is on show, changed in memory only
let undo = null; // the project before the last change that can be taken back
let tab = 'report';
let filter = '';
let shown = PAGE;
let editing = null; // the open form: { list, key }, where key is the number or date being changed, or null for a new one
let drawnOn = '';

const project = () => example ?? own;

// ---------- small helpers ----------
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const whole = (value) => (value === null || value === undefined ? '–' : money(Math.round(value) || 0));
const index = (value) => (value === null || value === undefined ? '–' : value.toFixed(2));
const signed = (value, text) => (value > 0 ? `+${text}` : text);
const signedMoney = (value) => signed(value, money(value));
const signedDays = (days) => `${days > 0 ? '+' : days < 0 ? '−' : ''}${plural(Math.abs(days), 'day')}`;
const short = (value) => (value >= 1e6 ? `$${+(value / 1e6).toFixed(2)}M` : value >= 1000 ? `$${+(value / 1000).toFixed(1)}K` : `$${value}`);
const dayName = (date) => new Date(`${date}T12:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(date.slice(0, 4) !== now().slice(0, 4) && { year: 'numeric' }) });
const capital = (text) => text[0].toUpperCase() + text.slice(1);

function element(tag, props = {}, ...children) {
  const { label, ...rest } = props;
  const node = Object.assign(document.createElement(tag), rest);
  if (label) node.setAttribute('aria-label', label);
  node.append(...children);
  return node;
}

function fillTable(table, headers, rows) {
  const head = element('tr', {}, ...headers.map((h) => element('th', { scope: 'col', textContent: h })));
  const body = rows.map((cells) => element('tr', {}, ...cells.map((c, col) => element(col ? 'td' : 'th', col ? {} : { scope: 'row' }, c))));
  table.replaceChildren(element('thead', {}, head), element('tbody', {}, ...body));
}

function setText(id, text) {
  $(id).textContent = text ?? '';
  $(id).hidden = !text;
}

function setError(id, message) {
  setText(`${id}-error`, message);
  $(id).setAttribute('aria-invalid', String(!!message));
}

/** Shows the messages, and moves to the first field that has one. */
function showErrors(ids, errors) {
  for (const [key, id] of Object.entries(ids)) setError(id, errors[key]);
  const first = Object.keys(ids).find((key) => errors[key]);
  if (first) $(ids[first]).focus();
}

function say(message, before = null) {
  undo = before;
  setText('status-text', message);
  $('status').hidden = !message;
  $('undo').hidden = !before;
}

// ---------- keeping the project ----------
function load() {
  let text = null;
  try {
    text = store.read();
    if (text) return fromBackup(text);
  } catch (error) {
    if (text) {
      try { store.setAside(text); } catch { /* storage is off or full */ }
      say(`The saved project could not be read, so this is a new one. The old text was kept in this browser. ${error.message}`);
    }
  }
  return emptyProject();
}

function save() {
  let problem = '';
  try { store.write(toBackup(own)); } catch { problem = 'This browser is not saving your entries. Back up under Setup before you close the page.'; }
  setText('storage-problem', problem);
}

/** Swap in a changed project, keep it and show it. With a `message`, the change can be taken back. */
function change(next, message = '') {
  const before = message ? project() : null;
  if (example) example = next;
  else { own = next; save(); }
  say(message && example ? `${message} This is the example, so it isn’t kept.` : message, before);
  render();
}

function showExample(on) {
  example = on ? exampleProject(now()) : null;
  closeForm();
  say('');
}

// ---------- report ----------
/** The current state in words, shared by the report and the earned value tab. */
function summary() {
  const { budget, changes, periods } = project();
  if (budget === null) return { title: 'No budget yet.', note: 'Enter the original budget and a first status date under Earned value to see cost and schedule.' };
  const p = latest(track(budget, changes, periods));
  if (!p) return { title: 'No status date with measured work yet.', note: 'Add one under Earned value: what was planned, what is done and what it cost, all as running totals.' };
  const r = p.results;
  const [schedule, cost] = [scheduleWord(r), costWord(r)];
  const both = r.sv === 0 && r.cv === 0 ? 'On schedule and on budget' : `${capital(schedule)} ${(r.sv < 0) === (r.cv < 0) ? 'and' : 'but'} ${cost}`;
  const done = `By ${dayName(p.date)}, work worth ${whole(p.ev)} was done, against ${whole(p.pv)} planned. It cost ${whole(p.ac)}.`;
  const gap = Math.round(r.vac ?? 0);
  const end = r.eac === null ? missing(p).join(' ') : `If the rest costs as much per unit of work, the project ends at ${whole(r.eac)}, ${gap ? `${whole(Math.abs(gap))} ${gap < 0 ? 'over' : 'under'} its budget` : 'on its budget'}.`;
  return { title: `${both}.`, note: `${done} ${end}`, period: p };
}

function checkText() {
  const wrong = periodsToCheck(project());
  return wrong.length ? `Check the status date ${dayName(wrong[0].date)}${wrong.length > 1 ? ` and ${wrong.length - 1} more` : ''} under Earned value. ${wrong[0].text}` : '';
}

function showReport() {
  const p = project();
  const today = now();
  const { title, note, period } = summary();
  $('report-name').textContent = `${p.name || 'Unnamed project'}, ${dayName(today)}`;
  $('answer').textContent = title;
  $('answer-note').textContent = note;
  setText('report-check', checkText());

  const r = period?.results;
  const tiles = r ? [
    ['SPI', index(r.spi), scheduleWord(r)],
    ['CPI', index(r.cpi), costWord(r)],
    ['Work done', `${(r.complete * 100).toFixed(0)}%`, `of ${whole(period.bac)} budget`],
    ['Estimate at completion', whole(r.eac), r.vac === null ? 'no forecast yet' : `${whole(Math.abs(r.vac))} ${Math.round(r.vac) < 0 ? 'over' : 'under'} budget`],
  ] : [];
  $('tiles').hidden = !tiles.length;
  $('tiles').replaceChildren(...tiles.map(([name, value, text]) => element('div', {}, element('dt', { textContent: name }), element('dd', { textContent: value }), element('dd', { className: 'note', textContent: text }))));

  const measured = p.periods.filter(isActual);
  $('curve-card').hidden = !chartReady() || p.periods.length < 2;
  if (!$('curve-card').hidden) {
    $('curve-hint').textContent = measured.length ? `Up to ${dayName(measured.at(-1).date)}: planned ${whole(measured.at(-1).pv)}, earned ${whole(measured.at(-1).ev)}, actual cost ${whole(measured.at(-1).ac)}.` : 'Only the plan so far.';
    draw($('curve'), p.periods, { dayName, money: whole, short });
  }

  const late = overdueItems(p, today);
  $('late-none').hidden = late.length > 0;
  setText('late-more', late.length > 8 ? `And ${late.length - 8} more in the logs.` : '');
  $('late').replaceChildren(...late.slice(0, 8).map(({ item, late: days }) => element('li', {}, element('span', { className: 'what' }, `${item.number} ${item.title}`, element('small', {}, element('strong', { className: 'late', textContent: `${plural(days, 'day')} late` }), item.ball ? `, with ${item.ball}` : '')))));

  fillTable($('counts'), ['', 'Open', 'Overdue', 'Finished'], LISTS.map((list) => {
    const c = count(list, p[list], today);
    return [capital(list === 'punch' ? 'punch list' : LOGS[list].many), String(c.open), hasDates(list) ? String(c.overdue) : '–', String(c.total - c.open)];
  }));

  const waiting = waitingOn(p, today);
  $('waiting-hint').textContent = waiting.length ? 'Open RFIs, submittals and change orders, by ball in court.' : 'No RFI, submittal or change order is open.';
  $('waiting').hidden = !waiting.length;
  fillTable($('waiting'), ['Who', 'Open', 'Overdue'], waiting.map((w) => [w.name, String(w.open), String(w.overdue)]));
  showChanges(today);
}

function showChanges(today) {
  const { budget, changes } = project();
  const t = changeTotals(changes);
  fillTable($('change-table'), ['', 'Count', 'Cost', 'Days'], ['Approved', 'Pending', 'Rejected'].map((s) => [s, String(t[s].count), signedMoney(t[s].cost), signed(t[s].days, String(t[s].days).replace('-', '−'))]));
  const unpriced = t.Pending.unpriced ? ` ${plural(t.Pending.unpriced, 'pending change has', 'pending changes have')} no price yet.` : '';
  const current = budget === null ? 'No budget is entered yet.' : `The budget is ${money(budgetAt(budget, changes, today))} with the approved changes. Pending ones could bring it to ${money(budgetAt(budget, changes, today) + t.Pending.cost)}.`;
  $('change-hint').textContent = `${current}${unpriced}`;
}

// ---------- the four logs ----------
function showLog(list) {
  const today = now();
  const log = LOGS[list];
  const all = project()[list];
  const c = count(list, all, today);
  $('panel-log').setAttribute('aria-labelledby', `tab-${list}`);
  $('log-answer').textContent = all.length ? `${plural(c.open, `open ${log.one}`, `open ${log.many}`)}${c.overdue ? `, ${c.overdue} overdue` : ''}.` : `No ${log.many} yet.`;
  const average = c.average === null ? '' : ` Finished ones took ${plural(Math.round(c.average * 10) / 10, 'day')} on average.`;
  $('log-about').textContent = list === 'changes' && all.length ? changeLine(all) : `${log.about}${average}`;
  $('add').textContent = `Add ${/^[aeiou]|^RFI/i.test(log.one) ? 'an' : 'a'} ${log.one}`;

  const options = [['', 'All'], ['open', 'Open'], ...(hasDates(list) ? [['overdue', 'Overdue']] : []), ...log.statuses.filter((s) => s !== 'Open' || log.open.length > 1).map((s) => [`=${s}`, `Status: ${s}`])];
  $('filter').replaceChildren(...options.map(([value, text]) => element('option', { value, textContent: text })));
  $('filter').value = filter;
  if ($('filter').selectedIndex < 0) { filter = ''; $('filter').value = ''; }

  const items = inOrder(list, choose(list, all, filter, today));
  $('items').hidden = !items.length;
  setText('log-empty', items.length ? '' : all.length ? `None of the ${plural(all.length, log.one, log.many)} match this choice.` : 'The first one you add shows up here.');
  $('more').hidden = items.length <= shown;
  $('items').replaceChildren(...items.slice(0, shown).map((item) => row(list, item, today)));
}

function changeLine(changes) {
  const { Approved: yes, Pending: open } = changeTotals(changes);
  return `Approved so far: ${signedMoney(yes.cost)} and ${signedDays(yes.days)}, already in the budget. Pending: ${signedMoney(open.cost)} and ${signedDays(open.days)}, not in the budget${open.unpriced ? `, with ${open.unpriced} not priced yet` : ''}.`;
}

function row(list, item, today) {
  const log = LOGS[list];
  const open = isOpen(list, item);
  const late = daysLate(list, item, today);
  const facts = [];
  if (hasDates(list)) {
    facts.push(open ? `open ${plural(daysOpen(list, item, today), 'day')}` : `${dayName(item.closed)}, after ${plural(daysOpen(list, item, today), 'day')}`);
    if (open && item.due && !late) facts.push(item.due === today ? 'due today' : `due ${dayName(item.due)}`);
    if (open && item.ball) facts.push(`with ${item.ball}`);
  } else facts.push(...[item.location, item.trade, item.photo && `photo: ${item.photo}`].filter(Boolean));
  if (list === 'changes') facts.unshift(item.cost === null ? 'not priced yet' : signedMoney(item.cost), ...(item.days === null ? [] : [signedDays(item.days)]));
  const button = (text, onclick, more = {}) => element('button', { type: 'button', className: 'link', textContent: text, label: `${text}: ${item.number} ${item.title}`, onclick, ...more });
  return element('li', {},
    element('span', { className: 'what' },
      element('strong', { textContent: item.number }), ` ${item.title}`,
      element('small', {}, element('span', { className: open ? 'chip open' : 'chip', textContent: item.status }), late ? element('strong', { className: 'late', textContent: ` ${plural(late, 'day')} late` }) : '', facts.length ? ` ${late ? '· ' : ''}${facts.join(' · ')}` : ''),
      item.notes ? element('small', { className: 'notes', textContent: item.notes }) : ''),
    element('span', { className: 'row-actions' },
      open ? button({ rfis: 'Answered', submittals: 'Approve', changes: 'Approve', punch: 'Close' }[list], () => quick(list, item)) : '',
      button('Edit', () => openItem(list, item.number))));
}

function quick(list, item) {
  const result = finish(project(), list, item.number, now());
  if (!result.errors) return change(result.project, `${item.number} is now ${LOGS[list].quick.toLowerCase()}${hasDates(list) ? ', dated today' : ''}.`);
  // Something is missing, such as the cost: open the form with the new status and say what.
  openItem(list, item.number);
  $('item-status').value = LOGS[list].quick;
  statusChanged();
  showErrors(itemIds(list), result.errors);
}

const itemIds = (list) => Object.fromEntries(LOGS[list].fields.map((f) => [f.key, `item-${f.key}`]));

/** Opens the form for an item, or for a new one when `number` is null. `typed` puts back what was there. */
function openItem(list, number, typed = null) {
  const log = LOGS[list];
  const item = project()[list].find((i) => i.number === number);
  editing = { list, key: item ? number : null };
  const values = typed ?? item ?? { number: nextNumber(list, project()[list]), status: log.statuses[0], sent: now() };
  $('item-heading').textContent = item ? `Change ${number}` : `New ${log.one}`;
  $('item-delete').hidden = !item;
  $('item-fields').replaceChildren(...log.fields.map(({ key, label, type, max, required, hint, list: options }) => {
    const id = `item-${key}`;
    const shared = { id, autocomplete: 'off' };
    const input = type === 'status' ? element('select', { id }, ...log.statuses.map((s) => element('option', { value: s, textContent: s })))
      : type === 'area' ? element('textarea', { ...shared, rows: 3, maxLength: max })
        : element('input', { ...shared, type: type === 'date' ? 'date' : 'text', ...(max && { maxLength: max }) });
    if (options) input.setAttribute('list', options);
    input.setAttribute('aria-describedby', `${id}-error${hint ? ` ${id}-hint` : ''}`);
    input.value = values[key] ?? '';
    input.addEventListener('input', () => setError(id, ''));
    if (type === 'status') input.addEventListener('change', statusChanged);
    return element('div', { className: `field ${['title', 'notes', 'photo', 'ball'].includes(key) ? 'wide' : ''}`, id: `${id}-row` },
      element('label', { htmlFor: id, textContent: `${label}${required || ['status', 'closed', 'cost', 'days'].includes(key) ? '' : ' (optional)'}` }), input,
      ...(hint ? [element('p', { className: 'hint', id: `${id}-hint`, textContent: hint })] : []),
      element('p', { className: 'error', id: `${id}-error`, hidden: true }));
  }));
  statusChanged();
  showForm('item', true);
}

/** The closing date shows only once an item is finished, and starts at today. */
function statusChanged() {
  if (!$('item-closed')) return;
  const done = !LOGS[editing.list].open.includes($('item-status').value);
  $('item-closed-row').hidden = !done;
  if (!done) $('item-closed').value = '';
  else if (!$('item-closed').value) $('item-closed').value = now();
}

/** Swaps the list for its form, or back. */
function showForm(which, focus = false) {
  $('log-view').hidden = which === 'item';
  $('item-form').hidden = which !== 'item';
  $('value-view').hidden = which === 'period';
  $('period-form').hidden = which !== 'period';
  if (!which || !focus) return;
  say('');
  $(`${which}-heading`).scrollIntoView?.({ block: 'start' });
  $(`${which}-heading`).focus({ preventScroll: true });
}

function closeForm() {
  editing = null;
  showForm(null);
}

const typedItem = (list) => Object.fromEntries(LOGS[list].fields.map((f) => [f.key, $(`item-${f.key}`).value]));

function submitItem(event) {
  event.preventDefault();
  const { list, key } = editing;
  const result = saveItem(project(), list, typedItem(list), key, now());
  showErrors(itemIds(list), result.errors ?? {});
  if (result.errors) return;
  closeForm();
  filter = '';
  change(result.project, `Saved ${result.item.number}.`);
  $(`tab-${list}`).focus();
}

// ---------- earned value ----------
function showValue() {
  const p = project();
  const { title, note, period } = summary();
  $('value-answer').textContent = p.budget === null ? 'Start with the original budget.' : title;
  $('value-note').textContent = p.budget === null ? 'Then add a status date for each month: what was planned, what is done and what it cost.' : note;
  setText('value-check', checkText());
  if (document.activeElement !== $('budget')) $('budget').value = p.budget === null ? '' : money(p.budget).slice(1);

  const today = now();
  const t = changeTotals(p.changes);
  $('budget-sum').hidden = p.budget === null;
  $('budget-sum').replaceChildren(...(p.budget === null ? [] : [
    ['Original budget', money(p.budget)],
    [`Approved change orders (${t.Approved.count})`, signedMoney(t.Approved.cost)],
    ['Budget at completion today', money(budgetAt(p.budget, p.changes, today))],
    [`Pending, not included (${t.Pending.count})`, signedMoney(t.Pending.cost)],
  ]).flatMap(([name, value]) => [element('dt', { textContent: name }), element('dd', { textContent: value })]));

  $('forecast-card').hidden = !period;
  if (period) {
    const f = period.results.forecasts;
    const line = (words, formula, eac) => [element('span', {}, words, element('small', { textContent: formula })), whole(eac), eac === null ? '–' : whole(period.bac - eac)];
    fillTable($('forecasts'), ['If the rest of the work…', 'EAC', 'Against budget'], [
      line('costs as much per unit as so far', 'BAC ÷ CPI', f.same),
      line('costs what was planned', 'AC + (BAC − EV)', f.plan),
      line('is slowed by both cost and schedule trouble', 'AC + (BAC − EV) ÷ (CPI × SPI)', f.both),
    ]);
  }

  const rows = p.budget === null ? [] : track(p.budget, p.changes, p.periods);
  $('periods').hidden = !rows.length;
  fillTable($('periods'), ['Date', 'BAC', 'PV', 'EV', 'AC', 'CV', 'SV', 'CPI', 'SPI', 'EAC', 'ETC', 'VAC'], rows.map(({ date, bac, pv, ev, ac, results: r }) => [
    element('button', { type: 'button', className: 'link', textContent: dayName(date), label: `Change ${dayName(date)}`, onclick: () => openPeriod(date) }),
    whole(bac), whole(pv), whole(ev), whole(ac), whole(r?.cv), whole(r?.sv), index(r?.cpi), index(r?.spi), whole(r?.eac), whole(r?.etc), whole(r?.vac),
  ]));
}

const PERIOD_IDS = { date: 'period-date', pv: 'period-pv', ev: 'period-ev', ac: 'period-ac' };

function openPeriod(date, typed = null) {
  if (project().budget === null) { setError('budget', 'Enter the original budget first.'); return $('budget').focus(); }
  const period = project().periods.find((p) => p.date === date);
  editing = { list: 'periods', key: period ? date : null };
  const values = typed ?? period ?? { date: now() };
  $('period-heading').textContent = period ? `Change ${dayName(date)}` : 'New status date';
  $('period-delete').hidden = !period;
  for (const [key, id] of Object.entries(PERIOD_IDS)) { $(id).value = typeof values[key] === 'number' ? money(values[key]).slice(1) : values[key] ?? ''; setError(id, ''); }
  $('period-fell').checked = values.fell === true;
  $('period-fell-row').hidden = !values.fell;
  showParts();
  showForm('period', true);
}

/** What each running total means for this period alone, so that a wrong kind of number stands out while typing. */
function showParts() {
  const date = $('period-date').value;
  for (const key of ['pv', 'ev', 'ac']) {
    const { value } = readMoney($(`period-${key}`).value, '');
    const before = project().periods.findLast((p) => p.date < date && p.date !== editing.key && p[key] !== null);
    $(`period-${key}-part`).textContent = value === undefined || !before ? '' : `${signedMoney(Math.round((value - before[key]) * 100) / 100)} since ${dayName(before.date)}, when it was ${money(before[key])}.`;
  }
}

const typedPeriod = () => ({ ...Object.fromEntries(Object.entries(PERIOD_IDS).map(([key, id]) => [key, $(id).value])), fell: $('period-fell').checked });

function submitPeriod(event) {
  event.preventDefault();
  const result = savePeriod(project(), typedPeriod(), editing.key, now());
  if (result.fell) $('period-fell-row').hidden = false;
  showErrors(PERIOD_IDS, result.errors ?? {});
  if (result.errors) return;
  closeForm();
  change(result.project, `Saved ${dayName(result.period.date)}.`);
  $('tab-value').focus();
}

// ---------- files ----------
const fileName = (name, ending) => `${example ? 'example-' : ''}${name}-${now()}.${ending}`;
// The byte order mark makes Excel read accented letters correctly.
const saveCsv = async (name, text) => say(await deliver(fileName(name, 'csv'), `\uFEFF${text}`, 'text/csv'));

/** Lets the person choose a file again, and hands its text on. Any error leaves the project as it was. */
const onFile = (id, use) => $(id).addEventListener('change', async (event) => {
  const [file] = event.target.files;
  event.target.value = '';
  if (!file) return;
  try {
    if (file.size > MAX_FILE) throw new Error('That file is too large.');
    use(await file.text());
  } catch (error) {
    say(`${error.message} Nothing was changed.`);
  }
});

function readCsv(list, text) {
  const { project: next, added, changed, errors } = mergeRows(project(), list, rowsFromCsv(list, text), now());
  if (errors) throw new Error(`${errors.slice(0, 3).join(' ')}${errors.length > 3 ? ` And ${errors.length - 3} more.` : ''}`);
  filter = '';
  change(next, `Read the file: ${added} added, ${changed} replaced.`);
}

// ---------- start ----------
function render() {
  drawnOn = now();
  $('example-note').hidden = !example;
  $('leave-example').textContent = isBlank(own) ? 'Start my own project' : 'Back to my project';
  if (tab === 'report') showReport();
  else if (tab === 'value') showValue();
  else if (tab === 'setup') showSetup();
  else showLog(tab);
}

function showSetup() {
  $('name').value = project().name;
  $('where').textContent = example ? 'The example isn’t saved. Restoring a backup or starting your own project replaces it on this page.' : store.about;
  $('see-example').hidden = !!example;
}

function openTab(name, focus = false) {
  if (name !== tab) { filter = ''; shown = PAGE; }
  closeForm();
  tab = name;
  const panel = LISTS.includes(name) ? 'log' : name;
  for (const t of TABS) {
    $(`tab-${t}`).setAttribute('aria-selected', String(t === name));
    $(`tab-${t}`).tabIndex = t === name ? 0 : -1;
  }
  for (const p of PANELS) $(`panel-${p}`).hidden = p !== panel;
  if (focus) $(`tab-${name}`).focus();
  render();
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

function start() {
  own = load();
  if (isBlank(own)) example = exampleProject(now());
  TABS.forEach((name, i) => {
    $(`tab-${name}`).addEventListener('click', () => { say(''); openTab(name); });
    $(`tab-${name}`).addEventListener('keydown', (event) => {
      const target = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: TABS.length - 1 }[event.key];
      if (target === undefined) return;
      event.preventDefault();
      openTab(TABS[(target + TABS.length) % TABS.length], true);
    });
  });
  $('leave-example').addEventListener('click', () => { showExample(false); openTab(isBlank(own) ? 'setup' : 'report', true); });
  $('see-example').addEventListener('click', () => { showExample(true); openTab('report', true); });
  $('undo').addEventListener('click', () => { const before = undo; closeForm(); change(before); $(`tab-${tab}`).focus(); });
  $('print').addEventListener('click', printPage);

  $('add').addEventListener('click', () => openItem(tab, null));
  $('filter').addEventListener('change', () => { filter = $('filter').value; shown = PAGE; showLog(tab); });
  $('more').addEventListener('click', () => { shown += PAGE; showLog(tab); });
  $('item-form').addEventListener('submit', submitItem);
  $('item-cancel').addEventListener('click', () => openTab(tab, true));
  $('item-delete').addEventListener('click', () => {
    const { list, key } = editing;
    closeForm();
    change({ ...project(), [list]: project()[list].filter((i) => i.number !== key) }, `Deleted ${key}.`);
    $(`tab-${list}`).focus();
  });
  $('log-save').addEventListener('click', () => saveCsv(tab === 'punch' ? 'punch-list' : LOGS[tab].many.toLowerCase().replace(' ', '-'), logToCsv(tab, inOrder(tab, project()[tab]), now())));
  onFile('log-read', (text) => readCsv(tab, text));

  $('budget-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const { value, error } = readBudget($('budget').value);
    setError('budget', error);
    if (error) return $('budget').focus();
    change({ ...project(), budget: value }, `The original budget is ${money(value)}.`);
  });
  $('budget').addEventListener('input', () => setError('budget', ''));
  $('add-period').addEventListener('click', () => openPeriod(null));
  $('period-form').addEventListener('submit', submitPeriod);
  $('period-form').addEventListener('input', (event) => { if (event.target.id !== 'period-fell') setError(event.target.id, ''); showParts(); });
  $('period-cancel').addEventListener('click', () => openTab('value', true));
  $('period-delete').addEventListener('click', () => {
    const { key } = editing;
    closeForm();
    change({ ...project(), periods: project().periods.filter((p) => p.date !== key) }, `Deleted ${dayName(key)}.`);
    $('tab-value').focus();
  });
  $('periods-save').addEventListener('click', () => saveCsv('earned-value', periodsToCsv(project())));
  onFile('periods-read', (text) => readCsv('periods', text));

  $('name-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const { value, error } = readName($('name').value);
    setError('name', error);
    if (!error) change({ ...project(), name: value }, value ? `The project is called ${value}.` : 'The name was removed.');
  });
  $('backup').addEventListener('click', async () => say(await deliver(fileName('project-controls', 'json'), toBackup(project()), 'application/json')));
  onFile('restore', (text) => {
    const next = fromBackup(text);
    const before = own;
    showExample(false);
    change(next);
    say(`Restored ${next.name || 'the project'}: ${plural(LISTS.reduce((n, list) => n + next[list].length, 0), 'log item')} and ${plural(next.periods.length, 'status date')}.`, before);
  });
  twice('delete-all', 'Tap again to delete the whole project', () => change(emptyProject(), 'Deleted the project.'));

  store.onOtherTab((text) => { try { own = fromBackup(text); if (!example) { say(''); render(); } } catch { /* keep what is here */ } });
  // Days open and overdue change at midnight, also on a page that stays open.
  const newDay = () => { if (!document.hidden && now() !== drawnOn && !editing) { if (example) example = exampleProject(now()); render(); } };
  setInterval(newDay, 30_000);
  document.addEventListener('visibilitychange', newDay);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if (tab === 'report') showReport(); });
  // Paper is light, whatever the screen is.
  for (const [event, light] of [['beforeprint', true], ['afterprint', false]]) {
    window.addEventListener(event, () => { document.documentElement.classList.toggle('paper', light); if (tab === 'report') showReport(); });
  }
  openTab('report');
}

start();
