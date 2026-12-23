// Connects the page to the calculation modules. All text goes in as text, never as HTML.
import { actionsToCsv, recordsToCsv, rowsFromCsv, rowsToCsv } from './csv.js';
import { dateText } from './dates.js';
import { ROOT, STEPS, isClosed, lateSteps, nextStep, percent, signedOff, stepLate } from './eightd.js';
import { ORDERS, daysLate, describe, inOrder, isDone, isRating, lookFirst, rankSteps } from './fmea.js';
import { ACTION_FIELDS, RECORD_FIELDS, ROW_FIELDS, emptyProject, fromBackup, isBlank, mergeRows, readName, remove, saveAction, saveRecord, saveRow, saveStep, stepFields, stepValues, toBackup } from './model.js';
import { deliver, printPage, store } from './platform.js';
import { exampleProject } from './sample.js';
import { SCALES } from './scales.js';

const $ = (id) => document.getElementById(id);
const TABS = ['overview', 'pfmea', 'actions', 'eightd', 'setup'];
const MAX_FILE = 5_000_000;
const now = () => dateText(new Date());

let own = emptyProject();
let example = null; // the made-up work while it is on show, changed in memory only
let undo = null; // the work before the last change that can be taken back
let tab = 'overview';
let record = null; // the number of the 8D on show, or null for the list
let form = null; // the open form: { list, key, index }, where key is the number being changed, or null for a new one
let drawnOn = '';

const project = () => example ?? own;

// ---------- small helpers ----------
const plural = (n, one, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const dayName = (date) => new Date(`${date}T12:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(date.slice(0, 4) !== now().slice(0, 4) && { year: 'numeric' }) });
const share = (value) => `${Math.round(value * 100)}%`;
const product = (r) => `${r.s} × ${r.o} × ${r.d} = ${r.rpn}`;

function element(tag, props = {}, ...children) {
  const { label, ...rest } = props;
  const node = Object.assign(document.createElement(tag), rest);
  if (label) node.setAttribute('aria-label', label);
  node.append(...children);
  return node;
}
const strong = (className, textContent) => element('strong', { className, textContent });
const link = (text, name, onclick) => element('button', { type: 'button', className: 'link', textContent: text, label: `${text}: ${name}`, onclick });
const lateText = (days) => strong('late', `${plural(days, 'day')} late`);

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
    if (text) return fromBackup(text);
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
  try { store.write(toBackup(own)); } catch { problem = 'This browser is not saving your entries. Back up under Setup before you close the page.'; }
  setText('storage-problem', problem);
}

/** Swap in changed work, keep it and show it. With a `message`, the change can be taken back. */
function change(next, message = '') {
  const before = message ? project() : null;
  if (example) example = next;
  else { own = next; save(); }
  if (record && !next.records.some((r) => r.number === record)) record = null;
  say(message && example ? `${message} This is the example, so it isn’t kept.` : message, before);
  render();
}

function showExample(on) {
  example = on ? exampleProject(now()) : null;
  record = null;
  closeForm();
  say('');
}

// ---------- overview ----------
/** Everything overdue in one list: actions and the steps of 8Ds. */
function overdue(today) {
  const { actions, records } = project();
  return [
    ...actions.map((a) => ({ name: a.number, text: a.action, who: a.owner, late: daysLate(a, today) })).filter((x) => x.late),
    ...records.flatMap((r) => lateSteps(r, today).map(({ step, i, late }) => ({ name: `${r.number} ${STEPS[i].code}`, text: `${STEPS[i].name}: ${r.title}`, who: step.owner, late }))),
  ].sort((a, b) => b.late - a.late || a.name.localeCompare(b.name, 'en', { numeric: true }));
}

const severeText = (line) => (line.now.s >= 9 ? `Severity ${line.now.s}` : `Severity rated ${Math.max(line.row.s, line.row.rs ?? 0)}`);

/** What a line's actions say about it, in a few words. */
function actionWords(line) {
  const open = line.actions.filter((a) => !isDone(a)).length;
  const done = line.actions.length - open;
  if (!line.actions.length) return 'no action yet';
  return [open && plural(open, 'open action'), done && `${done} done`].filter(Boolean).join(', ');
}

function waitingText(waiting, all) {
  if (!waiting) return '';
  if (waiting === all) return all === 1 ? 'It has no action yet. ' : 'None of them has an action yet. ';
  return `${waiting} of them ${waiting === 1 ? 'has' : 'have'} no action yet. `;
}

function showOverview() {
  const p = project();
  const today = now();
  const lines = describe(p);
  const severe = lines.filter((l) => l.severe);
  const late = overdue(today);
  $('overview-name').textContent = `${p.name || 'Unnamed process'}, ${dayName(today)}`;
  const top = [...lines].sort(ORDERS.rpn.sort)[0];
  if (!top) {
    $('answer').textContent = 'No PFMEA lines yet.';
    $('answer-note').textContent = 'Add the first one under PFMEA: a process step, how it can fail, and three ratings.';
  } else {
    const waiting = severe.filter((l) => !l.actions.length).length;
    $('answer').textContent = severe.length ? `${plural(severe.length, 'line')} of ${lines.length} ${severe.length === 1 ? 'has' : 'have'} a severity of 9 or 10.` : 'No line has a severity of 9 or 10.';
    $('answer-note').textContent = `${waitingText(waiting, severe.length)}The highest RPN is ${top.now.rpn}: ${top.row.mode}, at ${top.row.step} (${top.row.number}).`;
  }
  const open = p.actions.filter((a) => !isDone(a)).length;
  const tiles = [
    ['Highest RPN', top ? String(top.now.rpn) : '–', top ? top.row.number : 'no lines yet'],
    ['Severity 9 or 10', String(severe.length), `of ${plural(lines.length, 'line')}`],
    ['Open actions', String(open), `${p.actions.length - open} done`],
    ['Open 8Ds', String(p.records.filter((r) => !isClosed(r)).length), `${p.records.filter(isClosed).length} closed`],
  ];
  $('tiles').replaceChildren(...tiles.map(([name, value, text]) => element('div', {}, element('dt', { textContent: name }), element('dd', { textContent: value }), element('dd', { className: 'note', textContent: text }))));

  $('first-card').hidden = !top;
  $('first').replaceChildren(...lookFirst(lines).slice(0, 5).map((line) => element('li', {},
    element('span', { className: 'what' }, strong('', line.row.number), ` ${line.row.mode}`,
      element('small', {}, ...joined([line.severe && strong('flag', severeText(line)), `RPN ${line.now.rpn}`, line.row.step, actionWords(line)]))),
    element('span', { className: 'row-actions' }, link('Open', line.row.number, () => { openTab('pfmea'); openForm('rows', line.row.number); })))));

  $('late-none').hidden = late.length > 0;
  setText('late-more', late.length > 8 ? `And ${late.length - 8} more under Actions and 8D.` : '');
  $('late').replaceChildren(...late.slice(0, 8).map((x) => element('li', {}, element('span', { className: 'what' }, strong('', x.name), ` ${x.text}`, element('small', {}, ...joined([lateText(x.late), x.who || 'no owner']))))));
  showRanking(lines);
}

function showRanking(lines) {
  const by = $('rank-by').value;
  const steps = rankSteps(lines, by);
  $('ranking-card').hidden = !steps.length;
  $('ranking-hint').textContent = by === 'total'
    ? 'Each bar adds up the RPNs of all lines in the step. A step with many small lines can pass one with a single serious line.'
    : 'Each bar is the highest RPN in the step, so having more lines doesn’t move a step up.';
  const most = Math.max(...steps.map((s) => s.value), 1);
  const head = element('tr', {}, ...['Step', '', by === 'total' ? 'Total' : 'RPN'].map((h, i) => element('th', { scope: 'col', textContent: h, ...(i === 1 && { label: 'Bar' }) })));
  $('ranking').replaceChildren(element('thead', {}, head), element('tbody', {}, ...steps.map((s) => {
    const bar = element('div', { className: 'bar-fill' });
    bar.style.width = `${(s.value / most) * 100}%`;
    return element('tr', {},
      element('th', { scope: 'row' }, s.step, element('small', { textContent: `${plural(s.lines, 'line')}${s.severe ? `, ${s.severe} with severity 9 or 10` : ''}` })),
      element('td', {}, bar),
      element('td', {}, String(s.value), by === 'total' ? element('small', { textContent: `${share(s.share)}, ${share(s.running)} so far` }) : ''));
  })));
}

// ---------- PFMEA ----------
const SHOW = {
  '': ['All lines', () => true],
  severe: ['Severity 9 or 10', (l) => l.severe],
  bare: ['No action yet', (l) => !l.actions.length],
  again: ['Rated again', (l) => l.after],
};

function showPfmea() {
  const p = project();
  const lines = describe(p);
  const severe = lines.filter((l) => l.severe).length;
  $('pfmea-answer').textContent = lines.length ? `${plural(lines.length, 'line')}, ${severe} with severity 9 or 10.` : 'No lines yet.';
  const chosen = lines.filter(SHOW[$('show').value][1]).sort(ORDERS[$('order').value].sort);
  setText('pfmea-empty', chosen.length ? '' : lines.length ? 'No line matches this choice.' : 'The first line you add shows up here.');
  $('lines').hidden = !chosen.length;
  $('lines-table').hidden = !chosen.length;
  const links = (n) => p.records.filter((r) => r.rows.includes(n)).map((r) => r.number).join(', ');
  const flags = (line) => joined([line.severe && strong('flag', severeText(line)), line.after && !line.counts && strong('late', 'Rated again, but no action is done')]);

  $('lines').replaceChildren(...chosen.map((line) => {
    const { row, first, after } = line;
    return element('li', {},
      element('span', { className: 'what' }, strong('', row.number), ` ${row.mode}`,
        element('small', {}, ...joined([...flags(line), `${row.step}: ${row.effect}`])),
        element('small', {}, `S × O × D: `, element('span', { className: 'score', textContent: product(first) }), ...(after ? ['. After the actions: ', element('span', { className: 'score', textContent: product(after) })] : [])),
        element('small', {}, ...joined([`Cause: ${row.cause}`, actionWords(line), links(row.number)]))),
      element('span', { className: 'row-actions' }, link('Add action', row.number, () => openForm('actions', null, { row: row.number })), link('Edit', row.number, () => openForm('rows', row.number))));
  }));

  const head = ['Line', 'Step and function', 'Failure mode', 'Effect', 'S', 'Cause', 'O', 'Controls', 'D', 'RPN', 'Actions', 'After: S × O × D'];
  const numbers = ['S', 'O', 'D', 'RPN'];
  $('lines-table').firstElementChild.replaceChildren(
    element('thead', {}, element('tr', {}, ...head.map((h) => element('th', { scope: 'col', textContent: h, className: numbers.includes(h) ? 'n' : '' })))),
    element('tbody', {}, ...chosen.map((line) => {
      const { row, first, after, actions } = line;
      const cells = [
        element('span', {}, link(row.number, 'Edit', () => openForm('rows', row.number))),
        element('span', {}, strong('', row.step), row.fn ? element('br') : '', row.fn),
        element('span', {}, row.mode, ...(flags(line).length ? [element('br'), ...flags(line)] : [])),
        row.effect, String(row.s), row.cause, String(row.o), row.controls || 'none', String(row.d), strong('', String(first.rpn)),
        element('span', {}, ...actions.flatMap((a, i) => [i ? element('br') : '', `${a.action} (${[a.owner || 'no owner', isDone(a) ? `done ${dayName(a.done)}` : a.due ? `due ${dayName(a.due)}` : 'no due date'].join(', ')})`])),
        after ? product(after) : '',
      ];
      return element('tr', {}, ...cells.map((c, i) => element(i ? 'td' : 'th', { ...(!i && { scope: 'row' }), className: numbers.includes(head[i]) ? 'n' : '' }, c)));
    })));
}

// ---------- actions ----------
function showActions() {
  const p = project();
  const today = now();
  const open = p.actions.filter((a) => !isDone(a));
  const late = open.filter((a) => daysLate(a, today));
  const loose = open.filter((a) => !a.owner || !a.due).length;
  $('actions-answer').textContent = p.actions.length ? `${plural(open.length, 'open action')}${late.length ? `, ${late.length} overdue` : ''}.` : 'No actions yet.';
  $('actions-note').textContent = !p.rows.length ? 'Add a PFMEA line first. Each action belongs to one.' : loose ? `${plural(loose, 'open action')} ${loose === 1 ? 'has' : 'have'} no owner or no due date, and can’t show up as overdue without a date.` : 'When an action is done, rate its line again to see what it changed.';
  $('add-action').hidden = !p.rows.length;
  const test = { open: (a) => !isDone(a), late: (a) => daysLate(a, today), done: isDone }[$('show-actions').value] ?? (() => true);
  const chosen = inOrder(p.actions.filter(test));
  setText('actions-empty', chosen.length || !p.rows.length ? '' : p.actions.length ? 'No action matches this choice.' : 'The first action you add shows up here.');
  $('actions').hidden = !chosen.length;
  const lines = new Map(describe(p).map((l) => [l.row.number, l]));
  $('actions').replaceChildren(...chosen.map((a) => {
    const line = lines.get(a.row);
    const days = daysLate(a, today);
    const when = isDone(a) ? dayName(a.done) : !a.due ? strong('late', 'no due date') : days ? '' : a.due === today ? 'due today' : `due ${dayName(a.due)}`;
    return element('li', {},
      element('span', { className: 'what' }, strong('', a.number), ` ${a.action}`,
        element('small', {}, element('span', { className: isDone(a) ? 'chip' : 'chip open', textContent: a.status }), ' ', ...joined([days && lateText(days), when, a.owner || (isDone(a) ? 'no owner' : strong('late', 'no owner'))])),
        element('small', {}, ...joined([`For ${a.row} ${line.row.mode}`, line.severe && strong('flag', severeText(line))])),
        a.notes ? element('small', { className: 'notes', textContent: a.notes }) : ''),
      element('span', { className: 'row-actions' },
        !isDone(a) ? link('Done', a.number, () => finishAction(a)) : !line.after ? link('Rate again', a.row, () => openForm('rows', a.row, {}, 'rs')) : '',
        link('Edit', a.number, () => openForm('actions', a.number))));
  }));
}

function finishAction(action) {
  const { project: next } = saveAction(project(), { ...action, status: 'Done', done: now() }, action.number, now());
  change(next, `${action.number} is done, dated today. Now rate ${action.row} again.`);
}

// ---------- 8D ----------
function showEightD() {
  const { records, rows } = project();
  const today = now();
  const r = records.find((x) => x.number === record);
  $('records-view').hidden = !!r;
  $('record-view').hidden = !r;
  if (r) return showRecord(r, rows, today);
  const open = records.filter((x) => !isClosed(x));
  $('records-answer').textContent = records.length ? `${plural(open.length, 'open 8D')}, ${records.length - open.length} closed.` : 'No 8Ds yet.';
  $('records').hidden = !records.length;
  $('records-save').hidden = !records.length;
  $('records').replaceChildren(...[...open, ...records.filter(isClosed)].map((x) => {
    const late = lateSteps(x, today);
    const at = nextStep(x);
    return element('li', {},
      element('span', { className: 'what' }, strong('', x.number), ` ${x.title}`,
        element('small', {}, ...joined([element('span', { className: at < 0 ? 'chip' : 'chip open', textContent: at < 0 ? 'Closed' : `At ${STEPS[at].code}` }), `${percent(x)}% signed off`, late.length && lateText(Math.max(...late.map((s) => s.late))), x.lead && `lead ${x.lead}`, x.rows.join(', ')]))),
      element('span', { className: 'row-actions' }, link('Open', x.number, () => { record = x.number; say(''); render(); $('record-back').focus(); })));
  }));
}

function showRecord(r, rows, today) {
  const at = nextStep(r);
  $('record-title').textContent = `${r.number} ${r.title}`;
  $('record-facts').textContent = [`Opened ${dayName(r.opened)}`, r.lead && `lead ${r.lead}`, at < 0 ? `closed ${dayName(r.steps[8].done)}` : `now at ${STEPS[at].code}, ${STEPS[at].name.toLowerCase()}`].filter(Boolean).join(' · ');
  $('record-percent').textContent = `${signedOff(r)} of 9 steps signed off (${percent(r)}%)`;
  $('record-progress').value = signedOff(r);
  const lines = describe(project()).filter((l) => r.rows.includes(l.row.number));
  $('record-lines').replaceChildren(...lines.map((l) => element('li', {}, element('span', { className: 'what' }, strong('', l.row.number), ` ${l.row.mode}`, element('small', {}, ...joined([l.severe && strong('flag', severeText(l)), `RPN ${l.now.rpn}${l.counts ? `, was ${l.first.rpn}` : ''}`]))), element('span', { className: 'row-actions' }, link('Open', l.row.number, () => { openTab('pfmea'); openForm('rows', l.row.number); })))));

  $('record-steps').replaceChildren(...r.steps.map((step, i) => {
    const { code, name, ask } = STEPS[i];
    const late = stepLate(step, today);
    const cause = i !== ROOT ? [] : [
      ...r.whys.map((w, n) => w && [`Why ${n + 1}`, w]), r.root && ['Root cause', r.kind ? `${r.root} (${r.kind.toLowerCase()})` : r.root], r.escape && ['Not noticed because', r.escape],
    ].filter(Boolean).map(([label, text]) => element('p', {}, strong('', `${label}: `), text));
    return element('li', { className: !step.done && i !== at ? 'waiting' : '' },
      element('div', { className: 'what' },
        element('h3', { textContent: `${code} ${name}` }),
        element('small', {}, ...joined([element('span', { className: step.done ? 'chip' : 'chip open', textContent: step.done ? `Signed off ${dayName(step.done)}` : i === at ? 'Now' : 'Later' }), late && lateText(late), !step.done && !late && step.due && `due ${dayName(step.due)}`, step.owner])),
        ...cause, step.notes ? element('p', { textContent: step.notes }) : i === at ? element('p', { className: 'hint', textContent: ask }) : ''),
      element('span', { className: 'row-actions' },
        i === at ? link('Sign off', code, () => signOff(r, i)) : '',
        link(step.notes ? 'Edit' : 'Write', code, () => openForm('steps', r.number, {}, null, i))));
  }));
}

function signOff(r, index) {
  const values = { ...stepValues(r, index), done: now() };
  const result = saveStep(project(), r.number, index, values, now());
  if (!result.errors) return change(result.project, index === 8 ? `${r.number} is closed.` : `${STEPS[index].code} is signed off, dated today.`);
  // Something is missing, such as the root cause: open the form with today's date and say what.
  openForm('steps', r.number, values, null, index);
  showErrors(result.errors);
}

// ---------- the one form, for lines, actions, 8Ds and their steps ----------
const fieldsOf = ({ list, index }) => ({ rows: ROW_FIELDS, actions: ACTION_FIELDS, records: RECORD_FIELDS, steps: index === undefined ? [] : stepFields(index) }[list]).filter((f) => !f.hidden);
const idOf = (key) => `f-${key}`;

function ratingOptions(scale) {
  return [element('option', { value: '', textContent: 'Choose' }), ...Array.from({ length: 10 }, (_, i) => 10 - i).map((n) => element('option', { value: String(n), textContent: `${n}: ${SCALES[scale].words[n]}` }))];
}

function control(field, value) {
  const id = idOf(field.key);
  if (field.type === 'rating') return Object.assign(element('select', { id }, ...ratingOptions(field.scale)), { value: value === null || value === undefined ? '' : String(value) });
  if (field.type === 'choice') return Object.assign(element('select', { id }, ...field.options.map((o) => element('option', { value: o, textContent: o || 'Not chosen' }))), { value: value ?? field.options[0] });
  if (field.type === 'row') return Object.assign(element('select', { id }, element('option', { value: '', textContent: 'Choose' }), ...project().rows.map((r) => element('option', { value: r.number, textContent: `${r.number} ${r.mode}` }))), { value: value ?? '' });
  const node = field.type === 'area' ? element('textarea', { id, rows: field.rows ?? 3 }) : element('input', { id, type: field.type === 'date' ? 'date' : 'text' });
  if (field.max) node.maxLength = field.max;
  if (field.list) node.setAttribute('list', field.list);
  node.setAttribute('autocomplete', 'off');
  node.value = value ?? '';
  return node;
}

function fieldNode(field, value) {
  const id = idOf(field.key);
  const wide = field.wide || ['area', 'rating'].includes(field.type);
  if (field.type === 'rows') {
    const { rows } = project();
    return element('fieldset', { id, className: 'field wide' }, element('legend', { textContent: `${field.label} (optional)` }),
      ...(rows.length ? rows.map((r) => element('label', { className: 'check' }, element('input', { type: 'checkbox', name: id, value: r.number, checked: (value ?? []).includes(r.number) }), element('span', { textContent: `${r.number} ${r.mode}` }))) : [element('p', { className: 'hint', textContent: 'There are no PFMEA lines yet.' })]));
  }
  const input = control(field, value);
  const optional = !field.required && !['done', 'rs', 'ro', 'rd', 'root', 'notes'].includes(field.key);
  input.setAttribute('aria-describedby', `${field.hint ? `${id}-hint ` : ''}${id}-error`);
  input.addEventListener('input', () => { setError(id, ''); live(); });
  return element('div', { className: `field${wide ? ' wide' : ''}`, id: `${id}-row` },
    element('label', { htmlFor: id, textContent: `${field.label}${optional ? ' (optional)' : ''}` }), input,
    // A phone cuts a long choice short, so it also shows the words in full.
    ...(field.type === 'rating' ? [element('p', { className: 'hint words', id: `${id}-words` })] : []),
    ...(field.hint ? [element('p', { className: 'hint', id: `${id}-hint`, textContent: field.hint })] : []),
    element('p', { className: 'error', id: `${id}-error`, hidden: true }));
}

/** Opens a form. `typed` goes over the saved values, and `focus` names the field to start at. */
function openForm(list, key = null, typed = {}, focus = null, index = undefined) {
  const p = project();
  form = { list, key, index };
  const saved = list === 'steps' ? stepValues(p.records.find((r) => r.number === key), index) : p[list].find((i) => i.number === key);
  const start = { actions: { status: 'Planned' }, records: { opened: now() } }[list] ?? {};
  const values = { ...(saved ?? start), ...typed };
  const step = STEPS[index];
  $('form-heading').textContent = { rows: key ? `Change ${key}` : 'New PFMEA line', actions: key ? `Change ${key}` : 'New action', records: key ? `Change ${key}` : 'New 8D', steps: step && `${key} ${step.code}: ${step.name}` }[list];
  setText('form-about', list === 'steps' && index > 0 ? 'You can write in any step at any time. Signing off goes in order.' : '');
  setText('form-full-error', '');
  $('form-delete').hidden = !key || list === 'steps';
  $('form-delete').textContent = 'Delete';
  $('guide').hidden = list !== 'rows';
  $('guide').open = false;
  const unique = (words) => [...new Set(words.filter(Boolean))].sort((a, b) => a.localeCompare(b, 'en')).map((value) => element('option', { value }));
  $('steps').replaceChildren(...unique(p.rows.map((r) => r.step)));
  $('people').replaceChildren(...unique([...p.actions.map((a) => a.owner), ...p.records.flatMap((r) => [r.lead, ...r.steps.map((s) => s.owner)])]));

  $('form-fields').replaceChildren(...fieldsOf(form).flatMap((field) => {
    const node = fieldNode(field, values[field.key]);
    if (field.key === 'rs') return [element('h3', { id: 'after-title', textContent: 'After the actions' }), element('p', { className: 'hint wide', id: 'after-wait', textContent: 'You can rate this line again here once one of its actions is done.' }), node];
    if (field.key === 'd' || field.key === 'rd') return [node, element('p', { className: 'live wide', id: field.key === 'd' ? 'live-first' : 'live-after' })];
    return [node];
  }));
  if (list === 'rows') {
    const canRate = p.actions.some((a) => a.row === key && isDone(a)) || ['rs', 'ro', 'rd'].some((k) => isRating(Number(values[k])));
    for (const k of ['rs', 'ro', 'rd']) $(`f-${k}-row`).hidden = !canRate;
    $('live-after').hidden = !canRate;
    $('after-wait').hidden = canRate;
  }
  if ($('f-status')) $('f-status').addEventListener('change', statusChanged);
  statusChanged();
  live();
  say('');
  showPanels();
  $('form-heading').scrollIntoView?.({ block: 'start' });
  $(focus ? idOf(focus) : 'form-heading').focus({ preventScroll: !focus });
}

/** The RPN while the ratings are being chosen. */
function live() {
  if (form?.list !== 'rows') return;
  for (const { key, type, scale } of ROW_FIELDS) if (type === 'rating') setText(`${idOf(key)}-words`, SCALES[scale].words[$(idOf(key)).value]);
  for (const [id, keys, name] of [['live-first', ['s', 'o', 'd'], 'RPN'], ['live-after', ['rs', 'ro', 'rd'], 'RPN after the actions']]) {
    const [s, o, d] = keys.map((k) => Number($(idOf(k)).value));
    $(id).textContent = [s, o, d].every(isRating) ? `${name}: ${s} × ${o} × ${d} = ${s * o * d}${s >= 9 ? `. Severity ${s} is always flagged.` : ''}` : `${name}: choose all three ratings.`;
  }
}

/** The done date shows only for a finished action, and starts at today. */
function statusChanged() {
  if (form?.list !== 'actions') return;
  const done = $('f-status').value === 'Done';
  $('f-done-row').hidden = !done;
  if (!done) $('f-done').value = '';
  else if (!$('f-done').value) $('f-done').value = now();
}

const typedValues = () => Object.fromEntries(fieldsOf(form).map((f) => [f.key, f.type === 'rows' ? [...$('form-fields').querySelectorAll('input[type="checkbox"]:checked')].map((c) => c.value) : $(idOf(f.key)).value]));

/** Shows the messages, and moves to the first field that has one. */
function showErrors(errors = {}) {
  setText('form-full-error', errors.full);
  const keys = fieldsOf(form).filter((f) => f.type !== 'rows').map((f) => f.key);
  for (const key of keys) setError(idOf(key), errors[key]);
  const first = keys.find((key) => errors[key]);
  if (first) $(idOf(first)).focus();
}

function submitForm(event) {
  event.preventDefault();
  const { list, key, index } = form;
  const p = project();
  const typed = typedValues();
  const result = list === 'rows' ? saveRow(p, typed, key) : list === 'actions' ? saveAction(p, typed, key, now()) : list === 'records' ? saveRecord(p, typed, key, now()) : saveStep(p, key, index, typed, now());
  showErrors(result.errors);
  if (result.errors) return;
  closeForm();
  if (list === 'records') record = result.value.number;
  // Show what was just saved, even if the last filter would hide it.
  if (list === 'rows') $('show').value = '';
  if (list === 'actions') $('show-actions').value = '';
  change(result.project, savedText(list, result, index, p));
  $(`tab-${tab}`).focus();
}

function savedText(list, { value, reopened, project: next }, index, before) {
  if (list === 'steps') return `Saved ${STEPS[index].code}.${reopened ? ` ${plural(reopened, 'later step')} opened again too, because ${reopened === 1 ? 'it rests' : 'they rest'} on this one.` : ''}`;
  if (list !== 'actions') return `Saved ${value.number}.`;
  const [was, is] = [before, next].map((p) => describe(p).find((l) => l.row.number === value.row).counts);
  return `Saved ${value.number}.${was && !is ? ` ${value.row} is back to its first ratings, because none of its actions is done now.` : ''}`;
}

function deleteItem() {
  const { list, key } = form;
  const before = project();
  const gone = list === 'rows' ? before.actions.filter((a) => a.row === key).length : 0;
  closeForm();
  change(remove(before, list, key), `Deleted ${key}${gone ? ` and its ${plural(gone, 'action')}` : ''}.`);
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

// ---------- files ----------
const fileName = (name, ending) => `${example ? 'example-' : ''}${name}-${now()}.${ending}`;
// The byte order mark makes Excel read accented letters correctly.
const saveCsv = async (name, text) => say(await deliver(fileName(name, 'csv'), `\uFEFF${text}`, 'text/csv'));

/** Lets the person choose a file again, and hands its text on. Any error leaves the work as it was. */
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
  $('show').value = '';
  $('show-actions').value = '';
  change(next, `Read the file: ${added} added, ${changed} replaced.`);
}

// ---------- start ----------
function render() {
  drawnOn = now();
  $('example-note').hidden = !example;
  $('leave-example').textContent = isBlank(own) ? 'Start my own' : 'Back to my work';
  ({ overview: showOverview, pfmea: showPfmea, actions: showActions, eightd: showEightD, setup: showSetup })[tab]();
}

function showSetup() {
  $('name').value = project().name;
  setError('name', '');
  $('where').textContent = example ? 'The example isn’t saved. Restoring a backup or starting your own replaces it on this page.' : store.about;
  $('see-example').hidden = !!example;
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
  $('order').replaceChildren(...Object.entries(ORDERS).map(([value, { label }]) => element('option', { value, textContent: label })));
  $('show').replaceChildren(...Object.entries(SHOW).map(([value, [label]]) => element('option', { value, textContent: label })));
  $('guide-scales').replaceChildren(...Object.values(SCALES).flatMap(({ name, question, words }) => [
    element('h3', { textContent: name }), element('p', { className: 'hint', textContent: question }),
    element('ol', {}, ...Object.entries(words).reverse().map(([n, text]) => element('li', {}, strong('', n), element('span', { textContent: text })))),
  ]));
  TABS.forEach((name, i) => {
    $(`tab-${name}`).addEventListener('click', () => { say(''); if (name === tab) record = null; openTab(name); });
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
  $('undo').addEventListener('click', () => { const before = undo; closeForm(); change(before); $(`tab-${tab}`).focus(); });
  for (const button of document.querySelectorAll('button.print')) button.addEventListener('click', printPage);

  $('rank-by').addEventListener('change', render);
  $('order').addEventListener('change', render);
  $('show').addEventListener('change', render);
  $('show-actions').addEventListener('change', render);
  $('add-row').addEventListener('click', () => openForm('rows'));
  $('add-action').addEventListener('click', () => openForm('actions'));
  $('add-record').addEventListener('click', () => openForm('records'));
  $('record-edit').addEventListener('click', () => openForm('records', record));
  $('record-back').addEventListener('click', () => { record = null; say(''); render(); $('tab-eightd').focus(); });
  $('form').addEventListener('submit', submitForm);
  $('form-cancel').addEventListener('click', () => openTab(tab, true));
  $('form-delete').addEventListener('click', deleteItem);

  $('rows-save').addEventListener('click', () => saveCsv('pfmea', rowsToCsv(project())));
  $('actions-save').addEventListener('click', () => saveCsv('actions', actionsToCsv(inOrder(project().actions), now())));
  $('records-save').addEventListener('click', () => saveCsv('8d', recordsToCsv(project().records, now())));
  onFile('rows-read', (text) => readCsv('rows', text));
  onFile('actions-read', (text) => readCsv('actions', text));

  $('name-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const { value, error } = readName($('name').value);
    setError('name', error);
    if (!error) change({ ...project(), name: value }, value ? `The process is called ${value}.` : 'The name was removed.');
  });
  $('backup').addEventListener('click', async () => say(await deliver(fileName('pfmea-8d', 'json'), toBackup(project()), 'application/json')));
  onFile('restore', (text) => {
    const next = fromBackup(text);
    const before = own;
    showExample(false);
    change(next);
    say(`Restored ${next.name || 'your work'}: ${plural(next.rows.length, 'line')}, ${plural(next.actions.length, 'action')} and ${plural(next.records.length, '8D')}.`, before);
  });
  twice('delete-all', 'Tap again to delete everything', () => change(emptyProject(), 'Deleted everything.'));

  store.onOtherTab((text) => { try { own = fromBackup(text); if (!example && !form) { say(''); render(); } } catch { /* keep what is here */ } });
  // What is overdue changes at midnight, also on a page that stays open.
  const newDay = () => { if (!document.hidden && now() !== drawnOn && !form) render(); };
  setInterval(newDay, 30_000);
  document.addEventListener('visibilitychange', newDay);
  // Paper is light, whatever the screen is.
  for (const [event, light] of [['beforeprint', true], ['afterprint', false]]) window.addEventListener(event, () => document.documentElement.classList.toggle('paper', light));
  openTab('overview');
}

start();
