// Connects the page to the calculation modules. All text goes in as text, never as HTML.
import { chaseText, suppliersToAsk } from './chase.js';
import { linesFromCsv, linesToCsv } from './csv.js';
import { dateText } from './dates.js';
import { FIELDS, emptyProject, fromSaved, isBlank, mergeLines, nameOf, readName, removeLine, saveLine, toSaved } from './model.js';
import { copy, deliver, printPage, store } from './platform.js';
import { exampleProject } from './sample.js';
import { ORDERS, bySupplier, byStatus, daysFromPromise, daysLate, hasNoDate, isDueSoon, isOpen, isOverdue, lastSoonDay, summarize, toChase } from './track.js';

const $ = (id) => document.getElementById(id);
const TABS = ['overview', 'lines', 'ask', 'setup'];
const MAX_FILE = 5_000_000;
const now = () => dateText(new Date());

let own = emptyProject();
let example = null; // the made-up work while it is on show, changed in memory only
let undo = null; // what to put back when the last change is taken back: { own, example }
let tab = 'overview';
let form = null; // the open form: { editing }, where editing is the line being changed, or null for a new one
let drawnOn = ''; // the day the page was last drawn for
let drawnAsk = false; // whether the choice of supplier has been filled, so that a chosen "all" stays chosen

const project = () => example ?? own;

// ---------- small helpers ----------
const amount = (n) => n.toLocaleString('en-US', { maximumFractionDigits: 4 });
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const dayName = (date) => new Date(`${date}T12:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(date.slice(0, 4) !== now().slice(0, 4) && { year: 'numeric' }) });
/** Whole percent. 100% and 0% are kept for all and none, so 199 of 200 shows as 99%. */
const percent = (share) => (share === null ? '–' : `${share === 0 || share === 1 ? share * 100 : Math.min(99, Math.max(1, Math.round(share * 100)))}%`);
const decimal = (n) => (n === null ? '–' : n.toLocaleString('en-US', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));

function element(tag, props = {}, ...children) {
  const { label, ...rest } = props;
  const node = Object.assign(document.createElement(tag), rest);
  if (label) node.setAttribute('aria-label', label);
  node.append(...children);
  return node;
}
const strong = (className, textContent) => element('strong', { className, textContent });
const link = (text, name, onclick) => element('button', { type: 'button', className: 'link', textContent: text, label: `${text}: ${name}`, onclick });

/** Puts a separator between the parts that are there. */
const joined = (parts) => parts.filter(Boolean).flatMap((part, i) => (i ? [' · ', part] : [part]));

function setText(id, text) {
  $(id).textContent = text ?? '';
  $(id).hidden = !text;
}

function setError(id, message) {
  setText(`${id}-error`, message);
  $(id).setAttribute('aria-invalid', String(!!message));
}

function say(message, before = null) {
  undo = before;
  setText('status-text', message);
  $('status').hidden = !message;
  $('undo').hidden = !before;
}

// ---------- keeping the work ----------
function load() {
  let text = null;
  try {
    text = store.read();
    if (text) return fromSaved(text);
  } catch (error) {
    if (text) {
      try { store.setAside(text); } catch { /* storage is off or full */ }
      say(`The saved entries could not be read, so this starts empty. The old text was kept in this browser. ${error.message}`);
    }
  }
  return emptyProject();
}

function save() {
  let problem = '';
  try { store.write(toSaved(own)); } catch { problem = 'This browser is not saving your entries. Save them as CSV under Lines before you close the page.'; }
  setText('storage-problem', problem);
}

/** Swap in changed work, keep it and show it. The change can be taken back. */
function change(next, message) {
  const before = { own, example };
  if (example) example = next;
  else { own = next; save(); }
  say(example ? `${message} This is the example, so it isn’t kept.` : message, before);
  render();
}

function takeBack() {
  const before = undo;
  ({ example } = before);
  if (own !== before.own) { own = before.own; save(); }
  say('');
  closeForm();
  render();
  $(`tab-${tab}`).focus();
}

function showExample(on) {
  example = on ? exampleProject(now()) : null;
  closeForm();
  say('');
}

// ---------- how a line reads ----------
/** When it is due or came in, in a few words. */
function when(line, today) {
  const days = daysFromPromise(line, today);
  if (!isOpen(line)) {
    const how = days === null ? 'no promised date' : days > 0 ? `${plural(days, 'day')} late` : days < 0 ? `${plural(-days, 'day')} early` : 'on time';
    return `arrived ${dayName(line.actual)}, ${how}`;
  }
  if (days === null) return strong('late', 'no promised date');
  if (days > 0) return strong('late', `${plural(days, 'day')} late`);
  return days === 0 ? 'due today' : `due ${dayName(line.promised)}`;
}
const statusChip = (line) => element('span', { className: isOpen(line) ? 'chip open' : 'chip', textContent: line.status === 'Partial' && line.part ? `Partial: ${amount(line.part)} of ${amount(line.quantity)}` : line.status });
const owned = (line) => line.owner && 'owner-furnished';
const quantityOf = (line) => `quantity ${amount(line.quantity)}`;

const openLine = (line) => { openTab('lines'); openForm(line); };

// ---------- overview ----------
const SHORT = 8;
function shortList(id, lines, today) {
  $(id).replaceChildren(...lines.slice(0, SHORT).map((line) => element('li', {},
    element('span', { className: 'what' }, strong('', nameOf(line)), ` ${line.item}`, element('small', {}, ...joined([when(line, today), line.supplier, statusChip(line), owned(line)]))),
    element('span', { className: 'row-actions' }, link('Open', nameOf(line), () => openLine(line))))));
  setText(`${id}-more`, lines.length > SHORT ? `And ${(lines.length - SHORT).toLocaleString('en-US')} more under Lines.` : '');
}

function showOverview() {
  const { name, lines } = project();
  const today = now();
  const all = summarize(lines, today);
  const { overdue, soon, undated } = toChase(lines, today);
  $('overview-name').textContent = `${name || 'Unnamed job'}, ${dayName(today)}`;
  for (const id of ['lists', 'by-supplier-card', 'by-status-card', 'tiles']) $(id).hidden = !lines.length;
  if ($('print-overview')) $('print-overview').hidden = !lines.length;
  if (!lines.length) {
    $('answer').textContent = 'No deliveries yet.';
    $('answer-note').textContent = 'Add the first one under Lines: what you ordered, from whom, and the date they promised.';
    return;
  }
  const next = soon.length ? plural(soon.length, overdue.length ? 'more' : 'line', overdue.length ? 'more' : 'lines') : 'nothing';
  $('answer').textContent = `${overdue.length ? `${plural(overdue.length, 'line')} ${overdue.length === 1 ? 'is' : 'are'}` : 'Nothing is'} overdue, and ${next} ${soon.length > 1 ? 'are' : 'is'} due in the next 7 days.`;
  const waiting = lines.length - all.counted - undated.length - lines.filter((l) => !isOpen(l) && !l.promised).length;
  $('answer-note').textContent = [
    all.counted ? `${all.onTime} of ${plural(all.counted, 'line')} that arrived or ${all.counted === 1 ? 'is' : 'are'} overdue came on time.` : 'No line has arrived or is overdue yet, so there is no on-time percent.',
    waiting && `${plural(waiting, 'line')} ${waiting === 1 ? 'isn’t' : 'aren’t'} due yet.`,
    undated.length && `${plural(undated.length, 'open line')} ${undated.length === 1 ? 'has' : 'have'} no promised date.`,
  ].filter(Boolean).join(' ');
  const tiles = [
    ['On time', percent(all.share), !all.counted ? 'nothing to count yet' : all.overdue && all.arrivedShare !== null ? `${percent(all.arrivedShare)} without the overdue lines` : `${all.onTime} of ${plural(all.counted, 'line')}`],
    ['Average days late', decimal(all.average), all.late ? `on time counts as 0; late lines alone: ${decimal(all.averageWhenLate)}` : all.counted ? 'on time counts as 0' : 'nothing to count yet'],
    ['Overdue', String(overdue.length), overdue.length ? `longest: ${plural(daysLate(overdue[0], today), 'day')}` : 'none'],
    ['Due in 7 days', String(soon.length), `through ${dayName(lastSoonDay(today))}`],
  ];
  $('tiles').replaceChildren(...tiles.map(([title, value, text]) => element('div', {}, element('dt', { textContent: title }), element('dd', { textContent: value }), element('dd', { className: 'note', textContent: text }))));

  $('late-none').hidden = overdue.length > 0;
  shortList('late', overdue, today);
  $('soon-range').textContent = `Today through ${dayName(lastSoonDay(today))}.${soon.length ? '' : ' Nothing is due.'}`;
  shortList('soon', soon, today);

  bars('by-supplier', ['Supplier', 'On time'], bySupplier(lines, today).map((s) => ({
    name: s.supplier,
    note: s.counted ? `${s.onTime} of ${plural(s.counted, 'line')}${s.overdue ? `, ${s.overdue} overdue` : ''}${s.late ? `, ${decimal(s.average)} days late on average` : ''}` : `${plural(s.lines, 'line')}, nothing to count yet`,
    width: s.share,
    value: percent(s.share),
  })));
  const states = byStatus(lines);
  const most = Math.max(...states.map((s) => s.lines));
  bars('by-status', ['Status', 'Lines'], states.map((s) => ({ name: s.status, note: s.owner ? `${s.owner} owner-furnished` : '', width: s.lines / most, value: String(s.lines) })));
  const mine = lines.filter((l) => l.owner);
  const here = mine.filter((l) => !isOpen(l)).length;
  const late = mine.filter((l) => isOverdue(l, today)).length;
  $('owner-hint').textContent = mine.length ? `Owner-furnished equipment: ${here} of ${plural(mine.length, 'line')} ${mine.length === 1 ? 'is' : 'are'} here${late ? `, ${late} overdue` : ''}. The building’s owner buys it, not the contractor.` : 'No line is marked as owner-furnished equipment.';
}

/** A table with a bar in each row. The number stands beside its bar, so the table can be read without it. */
function bars(id, [first, last], rows) {
  $(id).replaceChildren(
    element('thead', {}, element('tr', {}, element('th', { scope: 'col', textContent: first }), element('th', { scope: 'col', label: 'Bar' }), element('th', { scope: 'col', textContent: last }))),
    element('tbody', {}, ...rows.map(({ name, note, width, value }) => {
      const bar = element('div', { className: 'bar-fill' });
      bar.style.width = `${(width ?? 0) * 100}%`;
      return element('tr', {}, element('th', { scope: 'row' }, name, note ? element('small', { textContent: note }) : ''), element('td', {}, width ? bar : ''), element('td', { textContent: value }));
    })));
}

// ---------- lines ----------
const SHOW = {
  '': ['All lines', () => true],
  open: ['Open', isOpen],
  late: ['Overdue', isOverdue],
  soon: ['Due in the next 7 days', isDueSoon],
  undated: ['No promised date', hasNoDate],
  owner: ['Owner-furnished', (l) => l.owner],
  here: ['Received', (l) => !isOpen(l)],
};

function chosenLines(today) {
  const words = $('find').value.trim().toLowerCase().split(/\s+/);
  const test = SHOW[$('show').value][1];
  return project().lines
    .filter((l) => test(l, today) && words.every((w) => `${nameOf(l)} ${l.item} ${l.supplier}`.toLowerCase().includes(w)))
    .sort(ORDERS[$('order').value].sort);
}

function showLines() {
  const { lines } = project();
  const today = now();
  const open = lines.filter(isOpen).length;
  const late = lines.filter((l) => isOverdue(l, today)).length;
  $('lines-answer').textContent = lines.length ? `${plural(lines.length, 'line')}: ${open} open, ${lines.length - open} received${late ? `, ${late} overdue` : ''}.` : 'No lines yet.';
  const chosen = chosenLines(today);
  setText('lines-empty', chosen.length === lines.length ? (lines.length ? '' : 'The first line you add shows up here.') : chosen.length ? `Showing ${amount(chosen.length)} of ${amount(lines.length)}.` : 'No line matches. Change Find or Show.');
  $('lines').hidden = !chosen.length;
  $('lines-table').hidden = !chosen.length;
  const actions = (line) => [isOpen(line) ? link('Received today', nameOf(line), () => receive(line)) : '', link('Edit', nameOf(line), () => openForm(line))];

  $('lines').replaceChildren(...chosen.map((line) => element('li', {},
    element('span', { className: 'what' }, strong('', nameOf(line)), ` ${line.item}`,
      element('small', {}, statusChip(line), ' ', ...joined([when(line, today), line.supplier])),
      element('small', {}, ...joined([quantityOf(line), line.promised && (isOverdue(line, today) || !isOpen(line)) && `promised ${dayName(line.promised)}`, line.ordered && `ordered ${dayName(line.ordered)}`, owned(line)])),
      line.notes ? element('small', { className: 'notes', textContent: line.notes }) : ''),
    element('span', { className: 'row-actions' }, ...actions(line)))));

  const head = ['PO line', 'Item', 'Supplier', 'Quantity', 'Ordered', 'Promised', 'Status', 'When', ''];
  $('lines-table').firstElementChild.replaceChildren(
    element('thead', {}, element('tr', {}, ...head.map((h) => element('th', { scope: 'col', textContent: h, className: h === 'Quantity' ? 'n' : h ? '' : 'no-print', ...(!h && { label: 'Change' }) })))),
    element('tbody', {}, ...chosen.map((line) => {
      const cells = [
        nameOf(line), element('span', {}, line.item, ...(line.owner ? [element('small', { textContent: 'Owner-furnished' })] : []), ...(line.notes ? [element('small', { className: 'notes', textContent: line.notes })] : [])),
        line.supplier, amount(line.quantity), line.ordered && dayName(line.ordered), line.promised && dayName(line.promised), statusChip(line), when(line, today), element('span', {}, ...actions(line)),
      ];
      return element('tr', {}, ...cells.map((c, i) => element(i ? 'td' : 'th', { ...(!i && { scope: 'row' }), className: i === 3 ? 'n' : i === 8 ? 'no-print' : '' }, c)));
    })));
}

/** One tap for the usual case. If something doesn't fit, the form opens and says what. */
function receive(line) {
  const typed = { ...line, status: 'Received', part: '', actual: now() };
  const { project: next, errors } = saveLine(project(), typed, line, now());
  if (errors) { openForm(line, typed); showErrors(errors); return; }
  change(next, `${nameOf(line)} arrived today.`);
  $('tab-lines').focus();
}

// ---------- the form ----------
const idOf = (key) => `f-${key}`;

function control(field, value) {
  const id = idOf(field.key);
  if (field.type === 'yes') return element('input', { id, type: 'checkbox', checked: value === true });
  if (field.type === 'choice') return Object.assign(element('select', { id }, ...field.options.map((o) => element('option', { value: o, textContent: o }))), { value: value ?? field.options[0] });
  const node = field.type === 'area' ? element('textarea', { id, rows: 3 }) : element('input', { id, type: field.type === 'date' ? 'date' : 'text' });
  if (['whole', 'amount'].includes(field.type)) node.inputMode = field.type === 'whole' ? 'numeric' : 'decimal';
  if (field.max) node.maxLength = field.max;
  if (field.list) node.setAttribute('list', field.list);
  node.setAttribute('autocomplete', 'off');
  node.value = value === null || value === undefined ? '' : String(value);
  return node;
}

function fieldNode(field, value) {
  const id = idOf(field.key);
  const input = control(field, value);
  const optional = !field.required && !['actual', 'owner'].includes(field.key);
  const name = `${field.label}${optional ? ' (optional)' : ''}`;
  input.setAttribute('aria-describedby', `${field.hint ? `${id}-hint ` : ''}${id}-error`);
  input.addEventListener('input', () => setError(id, ''));
  return element('div', { className: `field${field.wide || field.type === 'area' ? ' wide' : ''}`, id: `${id}-row` },
    ...(field.type === 'yes' ? [element('label', { className: 'check' }, input, element('span', { textContent: name }))] : [element('label', { htmlFor: id, textContent: name }), input]),
    ...(field.hint ? [element('p', { className: 'hint', id: `${id}-hint`, textContent: field.hint })] : []),
    element('p', { className: 'error', id: `${id}-error`, hidden: true }));
}

/** Opens the form for a new line, or for `editing`. `typed` goes in place of the saved values. */
function openForm(editing = null, typed = null) {
  form = { editing };
  const values = typed ?? editing ?? {};
  $('form-heading').textContent = editing ? `Change ${nameOf(editing)}` : 'New line';
  setText('form-full-error', '');
  $('form-delete').hidden = !editing;
  const names = new Map(project().lines.map((l) => [l.supplier.toLowerCase(), l.supplier]));
  $('suppliers').replaceChildren(...[...names.values()].sort((a, b) => a.localeCompare(b, 'en')).map((value) => element('option', { value })));
  $('form-fields').replaceChildren(...FIELDS.map((field) => fieldNode(field, values[field.key])));
  $('f-status').addEventListener('change', statusChanged);
  statusChanged();
  say('');
  showPanels();
  $('form-heading').scrollIntoView?.({ block: 'start' });
  $('form-heading').focus({ preventScroll: true });
}

/** The arrival date shows only for a received line, and the quantity here so far only for a partial one. */
function statusChanged() {
  const status = $('f-status').value;
  $('f-actual-row').hidden = status !== 'Received';
  if (status !== 'Received') $('f-actual').value = '';
  else if (!$('f-actual').value) $('f-actual').value = now();
  $('f-part-row').hidden = status !== 'Partial';
  if (status !== 'Partial') $('f-part').value = '';
  setError('f-actual', '');
  setError('f-part', '');
}

const typedValues = () => Object.fromEntries(FIELDS.map((f) => [f.key, f.type === 'yes' ? $(idOf(f.key)).checked : $(idOf(f.key)).value]));

/** Shows the messages, and moves to the first field that has one. */
function showErrors(errors = {}) {
  setText('form-full-error', errors.full);
  for (const { key } of FIELDS) setError(idOf(key), errors[key]);
  const first = FIELDS.find(({ key }) => errors[key]);
  if (first) $(idOf(first.key)).focus();
}

function submitForm(event) {
  event.preventDefault();
  const { project: next, value, errors } = saveLine(project(), typedValues(), form.editing, now());
  showErrors(errors);
  if (errors) return;
  closeForm();
  // Show what was just saved, even if the last filter would hide it.
  $('show').value = '';
  $('find').value = '';
  change(next, `Saved ${nameOf(value)}.`);
  $(`tab-${tab}`).focus();
}

function deleteLine() {
  const { editing } = form;
  closeForm();
  change(removeLine(project(), editing), `Deleted ${nameOf(editing)}.`);
  $(`tab-${tab}`).focus();
}

function closeForm() {
  form = null;
  showPanels();
}

/** The form takes the place of the view it was opened from. */
function showPanels() {
  $('form').hidden = !form;
  for (const t of TABS) $(`panel-${t}`).hidden = t !== tab || !!form;
}

// ---------- ask suppliers ----------
function showAsk() {
  const { lines } = project();
  const today = now();
  const { overdue, soon, undated } = toChase(lines, today);
  const total = overdue.length + soon.length + undated.length;
  const names = suppliersToAsk(lines, today);
  $('ask-answer').textContent = total ? `${plural(total, 'line')} to ask about, from ${plural(names.length, 'supplier')}.` : 'Nothing to ask about.';
  $('ask-note').hidden = !total;
  $('ask-card').hidden = !total;
  if (!total) return;
  const before = $('ask-supplier').value;
  $('ask-supplier').replaceChildren(...names.map((n) => element('option', { value: n, textContent: n })), element('option', { value: '', textContent: 'All suppliers, for your own team' }));
  $('ask-supplier').value = names.includes(before) || (before === '' && drawnAsk) ? before : names[0];
  drawnAsk = true;
  const chosen = $('ask-supplier').value;
  $('ask-hint').textContent = chosen ? 'Only this supplier’s lines are in the text. Your notes are left out.' : 'This names every supplier, so don’t send it to one of them. Your notes are left out.';
  $('ask-text').value = chaseText(lines, chosen, today);
}

async function copyAsk() {
  if (await copy($('ask-text').value)) return say('Copied. Paste it into an email.');
  $('ask-text').focus();
  $('ask-text').select();
  say('This browser didn’t allow copying. The text is selected, so you can copy it yourself.');
}

// ---------- files ----------
const fileName = () => `${example ? 'example-' : ''}deliveries-${now()}.csv`;
// The byte order mark makes Excel read accented letters correctly.
const saveCsv = async () => say(await deliver(fileName(), `\uFEFF${linesToCsv([...project().lines].sort(ORDERS.po.sort), now())}`, 'text/csv'));

/** Reads a file into the person's own lines, never into the example. Any error leaves everything as it was. */
async function readCsv(event) {
  const [file] = event.target.files;
  event.target.value = '';
  if (!file) return;
  try {
    if (file.size > MAX_FILE) throw new Error('That file is too large.');
    const { project: next, added, changed, errors } = mergeLines(own, linesFromCsv(await file.text()), now());
    if (errors) throw new Error(`${errors.slice(0, 3).join(' ')}${errors.length > 3 ? ` And ${errors.length - 3} more.` : ''}`);
    const before = { own, example };
    example = null;
    own = next;
    save();
    $('show').value = '';
    $('find').value = '';
    say(`Read the file: ${amount(added)} added, ${amount(changed)} replaced.${before.example ? ' The example is closed.' : ''}`, before);
    render();
  } catch (error) {
    say(`${error.message} Nothing was changed.`);
  }
}

// ---------- start ----------
function showSetup() {
  $('name').value = project().name;
  setError('name', '');
  $('where').textContent = example ? 'The example isn’t saved. Starting your own, or reading a CSV file, closes it.' : store.about;
  $('see-example').hidden = !!example;
}

function render() {
  drawnOn = now();
  $('example-note').hidden = !example;
  $('leave-example').textContent = isBlank(own) ? 'Start my own' : 'Back to my work';
  ({ overview: showOverview, lines: showLines, ask: showAsk, setup: showSetup })[tab]();
}

function openTab(name, focus = false) {
  tab = name;
  closeForm();
  for (const t of TABS) {
    $(`tab-${t}`).setAttribute('aria-selected', String(t === name));
    $(`tab-${t}`).tabIndex = t === name ? 0 : -1;
  }
  if (focus) $(`tab-${name}`).focus();
  render();
}

/** Asks for a second tap on the same button before everything is deleted. */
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
  const options = (list) => Object.entries(list).map(([value, text]) => element('option', { value, textContent: text }));
  $('order').replaceChildren(...options(Object.fromEntries(Object.entries(ORDERS).map(([k, { label }]) => [k, label]))));
  $('show').replaceChildren(...options(Object.fromEntries(Object.entries(SHOW).map(([k, [label]]) => [k, label]))));
  TABS.forEach((name, i) => {
    $(`tab-${name}`).addEventListener('click', () => { say(''); openTab(name); });
    $(`tab-${name}`).addEventListener('keydown', (event) => {
      const target = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: TABS.length - 1 }[event.key];
      if (target === undefined) return;
      event.preventDefault();
      say('');
      openTab(TABS[(target + TABS.length) % TABS.length], true);
    });
  });
  $('leave-example').addEventListener('click', () => { showExample(false); openTab(isBlank(own) ? 'setup' : 'overview', true); });
  $('see-example').addEventListener('click', () => { showExample(true); openTab('overview', true); });
  $('undo').addEventListener('click', takeBack);
  for (const button of document.querySelectorAll('button.print')) button.addEventListener('click', printPage);

  $('find').addEventListener('input', showLines);
  $('show').addEventListener('change', showLines);
  $('order').addEventListener('change', showLines);
  $('add-line').addEventListener('click', () => openForm());
  $('form').addEventListener('submit', submitForm);
  $('form-cancel').addEventListener('click', () => openTab(tab, true));
  $('form-delete').addEventListener('click', deleteLine);
  $('save-csv').addEventListener('click', saveCsv);
  $('read-csv').addEventListener('change', readCsv);
  $('ask-supplier').addEventListener('change', () => { say(''); showAsk(); });
  $('ask-copy').addEventListener('click', copyAsk);
  $('name-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const { value, error } = readName($('name').value);
    setError('name', error);
    if (!error) change({ ...project(), name: value }, value ? `The job is called ${value}.` : 'The name was removed.');
  });
  twice('delete-all', 'Tap again to delete everything', () => change(emptyProject(), 'Deleted everything.'));

  store.onOtherTab((text) => { try { own = fromSaved(text); if (!example && !form) { say(''); render(); } } catch { /* keep what is here */ } });
  // What is late changes at midnight, also on a page that stays open.
  const newDay = () => { if (!document.hidden && now() !== drawnOn && !form) render(); };
  setInterval(newDay, 30_000);
  document.addEventListener('visibilitychange', newDay);
  // Paper is light, whatever the screen is.
  for (const [event, light] of [['beforeprint', true], ['afterprint', false]]) window.addEventListener(event, () => document.documentElement.classList.toggle('paper', light));
  openTab('overview');
}

start();
