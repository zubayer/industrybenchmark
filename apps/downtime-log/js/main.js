// Connects the page to the calculation modules. All text goes in as text, never as HTML.
import { chartsReady, draw, paretoConfig, trendConfig } from './charts.js';
import { shiftsToCsv, stopsToCsv } from './csv.js';
import {
  LISTS, addItem, between, changeItem, clock, dateText, daysBefore, draftFrom, emptyLog, friendlyTime, fromBackup, isBlank, newDraft, nowText,
  readShift, readStop, removeItem, sameShift, saveDraft, shiftDate, timeText, toBackup,
} from './model.js';
import { KINDS, analyze, groupBy, measure, pareto, results, tooFast } from './oee.js';
import { deliver, goOffline, store } from './platform.js';
import { exampleEntries } from './sample.js';

const $ = (id) => document.getElementById(id);
const TABS = ['log', 'dashboard', 'setup'];
const DRAFT_FIELDS = ['date', 'minutes', 'idealSeconds', 'total', 'good'];
const ERROR_FIELDS = ['machine', 'shift', ...DRAFT_FIELDS, 'stops'];
const MAX_FILE = 10_000_000;
const PAGE = 10;

let log = emptyLog();
let undo = null; // the log before the last change that can be taken back
let tab = 'dashboard';
let example = false; // show the example although there are own entries
let shown = PAGE;

// ---------- small helpers ----------
const number = (value, digits = 0) => value.toLocaleString('en-US', { maximumFractionDigits: digits });
const percent = (share) => (share === null ? '–' : `${(share * 100).toFixed(1)}%`);
const plural = (count, word) => `${number(count)} ${word}${count === 1 ? '' : 's'}`;
const duration = (minutes) => (minutes < 120 ? `${number(minutes, 1)} min` : `${number(minutes / 60, 1)} h`);
const dayName = (date, options = { month: 'short', day: 'numeric' }) => new Date(`${date}T12:00`).toLocaleDateString('en-US', options);
const longDay = (date) => dayName(date, { weekday: 'short', month: 'short', day: 'numeric', ...(+date.slice(0, 4) !== new Date().getFullYear() && { year: 'numeric' }) });
const openStop = () => log.draft.stops.find((s) => s.start && !s.end);

function element(tag, props = {}, ...children) {
  const { label, ...rest } = props;
  const node = Object.assign(document.createElement(tag), rest);
  if (label) node.setAttribute('aria-label', label);
  node.append(...children);
  return node;
}

function fillTable(table, headers, rows) {
  const head = element('tr', {}, ...headers.map((h) => element('th', { scope: 'col', textContent: h })));
  const body = rows.map((cells) => element('tr', {}, ...cells.map((c, col) => (col ? element('td', { textContent: c }) : element('th', { scope: 'row', textContent: c })))));
  table.replaceChildren(element('thead', {}, head), element('tbody', {}, ...body));
}

function fillSelect(select, options, value) {
  select.replaceChildren(...options.map(([v, text]) => element('option', { value: v, textContent: text })));
  select.value = value;
  if (select.selectedIndex < 0) select.selectedIndex = 0;
}

function setError(id, message) {
  $(`${id}-error`).textContent = message ?? '';
  $(`${id}-error`).hidden = !message;
  if ($(id).matches('input, select')) $(id).setAttribute('aria-invalid', String(!!message));
}
const clearErrors = () => ERROR_FIELDS.forEach((id) => setError(id, ''));

function say(message, before = null) {
  undo = before;
  $('status-text').textContent = message;
  $('status').hidden = !message;
  $('undo').hidden = !before;
}

// ---------- keeping the log ----------
function save() {
  let problem = '';
  try { store.write(toBackup(log)); } catch { problem = 'This browser is not saving your entries. Back up on the Setup tab before you close the page.'; }
  $('storage-problem').textContent = problem;
  $('storage-problem').hidden = !problem;
}

function load() {
  let text = null;
  try {
    text = store.read();
    if (text) return fromBackup(text);
  } catch (error) {
    if (text) {
      try { store.setAside(text); } catch { /* storage is off or full */ }
      say(`The saved log could not be read, so this is a new one. The old text was kept in this browser. ${error.message}`);
    }
  }
  return emptyLog();
}

/** Swap in a changed log, save it and show it. With a `message`, the change can be taken back. */
function change(next, message = '') {
  const before = message ? log : null;
  log = next;
  if (!log.draft) log = { ...log, draft: newDraft(log, new Date()) };
  save();
  say(message, before);
  render();
}

// ---------- log a shift ----------
/** An untouched form follows the clock, so one left open overnight doesn't keep yesterday's date. */
function freshen() {
  if (!log.draft || isBlank(log.draft)) log = { ...log, draft: newDraft(log, new Date(), log.draft) };
}

/** Change the typed shift without rebuilding its fields. */
function edit(changes) {
  log = { ...log, draft: { ...log.draft, ...changes } };
  save();
  say('');
  showPreview();
}

const names = (list, chosen) => [...new Set([...log[list].map((i) => i.name), chosen])].map((n) => [n, n]);

function showLog() {
  const { draft } = log;
  fillSelect($('machine'), names('machines', draft.machine), draft.machine);
  fillSelect($('shift'), names('shifts', draft.shift), draft.shift);
  for (const id of DRAFT_FIELDS) $(id).value = draft[id];
  $('shift-title').textContent = draft.editing ? `Change ${draft.editing.shift}, ${longDay(draft.editing.date)}` : 'Shift';
  $('save').textContent = draft.editing ? 'Save the changes' : 'Save this shift';
  $('discard').textContent = draft.editing ? 'Cancel' : 'Clear the form';
  showStops();
  showLogged();
}

function showStops() {
  const open = openStop();
  const picked = open ? open.reason : document.querySelector('[name="reason"]:checked')?.value;
  $('reason-buttons').replaceChildren(...log.reasons.map(({ name }) =>
    element('label', {}, element('input', { type: 'radio', name: 'reason', value: name, checked: name === picked }), name)));
  $('open-stop').hidden = !open;
  $('add-stop').hidden = !!open;
  if (open) $('open-stop-text').textContent = `Stopped since ${friendlyTime(open.start)}`;

  $('stops').replaceChildren(...log.draft.stops.map((stop, i) => {
    const text = stop === open ? 'Still stopped' : duration(stop.minutes);
    const when = stop.start ? `${friendlyTime(stop.start)} to ${stop.end ? friendlyTime(stop.end) : 'now'}` : '';
    const what = stop.reason || 'No reason yet';
    const kind = stop.kind === 'schedule' ? 'not scheduled to run' : '';
    return element('li', {},
      element('span', { className: 'what' }, `${what}: ${text}`, element('small', { textContent: [when, kind].filter(Boolean).join(', ') })),
      element('button', { type: 'button', className: 'remove', textContent: '×', label: `Remove ${what}, ${text}`, onclick: () => change({ ...log, draft: { ...log.draft, stops: log.draft.stops.filter((_, j) => j !== i) } }, `Removed ${what}.`) }));
  }));
  showPreview();
}

/** Results while typing, once there is enough to work them out. */
function showPreview() {
  const { entry } = readShift(log.draft);
  const minutes = entry && measure(entry);
  const r = minutes && results(minutes);
  $('preview').textContent = r ? `OEE ${percent(r.oee)}: availability ${percent(r.availability)}, performance ${percent(r.performance)}, quality ${percent(r.quality)}` : '';
  const fast = !!minutes && tooFast(minutes);
  $('preview-problem').hidden = !fast;
  $('preview-problem').textContent = fast ? fastText(entry, minutes) : '';
}

const fastText = (entry, minutes) =>
  `These numbers can’t all be right. ${plural(entry.total, 'part')} at ${number(entry.idealSeconds, 2)} seconds each would take ${duration(minutes.idealTotal)}, but the machine ran for ${duration(minutes.run)}. Check the count, the ideal cycle time and the stops.`;

function pickedReason() {
  const name = document.querySelector('[name="reason"]:checked')?.value;
  const found = log.reasons.find((r) => r.name === name);
  return found ? { reason: found.name, kind: found.kind } : null;
}

function stopError(message, fields = []) {
  $('stop-error').textContent = message;
  $('stop-error').hidden = !message;
  for (const id of ['stop-minutes', 'stop-start', 'stop-end']) $(id).setAttribute('aria-invalid', String(fields.includes(id)));
}

function setStops(stops) {
  stopError('');
  setError('stops', '');
  edit({ stops });
  showStops();
}

function addStop() {
  const reason = pickedReason();
  if (!reason) return stopError('Choose a reason first.');
  const start = $('stop-start').value;
  const end = $('stop-end').value;
  if ($('stop-minutes').value.trim() && (start || end)) return stopError('Enter the minutes or the times, not both.', ['stop-minutes']);
  const { value, error } = readStop({ ...reason, start, end, minutes: $('stop-minutes').value });
  if (error) return stopError(error, start || end ? ['stop-start', 'stop-end'] : ['stop-minutes']);
  for (const id of ['stop-minutes', 'stop-start', 'stop-end']) $(id).value = '';
  clearReason();
  setStops([...log.draft.stops, value]);
}

const clearReason = () => { for (const radio of document.querySelectorAll('[name="reason"]')) radio.checked = false; };

function stopNow() {
  const now = new Date();
  freshen();
  const reason = pickedReason() ?? { reason: '', kind: '' };
  setStops([...log.draft.stops, { ...reason, start: nowText(now), end: '', minutes: 0, since: now.getTime() }]);
  showLog();
  $('running').focus();
}

function runningAgain() {
  const open = openStop();
  if (!open.reason) return stopError('Choose why it stopped, then tap Running again.');
  const now = new Date();
  if (now - open.since >= 86_400_000) return stopError('This stop has been open for more than a day. Remove it below, then add it with its times or minutes.');
  const early = nowText(now) === open.start;
  const end = early ? timeText((clock(open.start) + 1) % 1440) : nowText(now);
  const done = { reason: open.reason, kind: open.kind, start: open.start, end, minutes: between(open.start, end) };
  clearReason();
  setStops(log.draft.stops.map((s) => (s === open ? done : s)));
  say(`${done.reason}: ${duration(done.minutes)}.${early ? ' One minute is the shortest stop this log keeps.' : ''}`);
  $('stopped').focus();
}

function saveShift(event) {
  event.preventDefault();
  const { entry, entries, errors } = saveDraft(log, new Date());
  clearErrors();
  if (errors) {
    for (const [field, message] of Object.entries(errors)) setError(field, message);
    const first = ERROR_FIELDS.find((field) => errors[field]);
    ($(first).matches('ul') ? $('stops-error') : $(first)).scrollIntoView?.({ block: 'center' });
    if (!$(first).matches('ul')) $(first).focus({ preventScroll: true });
    return;
  }
  const { editing } = log.draft;
  example = false;
  const next = { ...log, entries };
  change({ ...next, draft: newDraft(next, new Date(), log.draft) }, `${editing ? 'Changed' : 'Saved'} ${entry.shift}, ${longDay(entry.date)}, ${entry.machine}: OEE ${percent(results(measure(entry)).oee)}.`);
  $('status').scrollIntoView?.({ block: 'center' });
}

function showLogged() {
  $('logged-empty').hidden = log.entries.length > 0;
  $('more').hidden = log.entries.length <= shown;
  $('logged').replaceChildren(...log.entries.slice(0, shown).map((entry) => {
    const minutes = measure(entry);
    const title = `${longDay(entry.date)}, ${entry.shift}`;
    return element('li', {},
      element('span', { className: 'what' }, title, element('small', { textContent: `${entry.machine}: OEE ${percent(results(minutes).oee)}${tooFast(minutes) ? ', check the data' : ''}` })),
      element('button', { type: 'button', className: 'link', textContent: 'Edit', label: `Edit ${title}, ${entry.machine}`, onclick: () => openEntry(entry) }),
      element('button', {
        type: 'button', className: 'remove', textContent: '×', label: `Delete ${title}, ${entry.machine}`,
        onclick: () => change({ ...log, entries: log.entries.filter((e) => e !== entry), draft: log.draft.editing && sameShift(log.draft.editing, entry) ? null : log.draft }, `Deleted ${title}, ${entry.machine}.`),
      }));
  }));
}

function openEntry(entry) {
  const { editing, stops, total, good } = log.draft;
  if (!editing && (stops.length || total || good)) return say('Save or clear the shift you are typing first.');
  clearErrors();
  stopError('');
  change({ ...log, draft: draftFrom(entry) });
  $('shift-title').scrollIntoView?.({ block: 'start' });
  $('machine').focus({ preventScroll: true });
}

// ---------- dashboard ----------
function showDashboard() {
  const own = log.entries.length > 0;
  const showing = example || !own;
  const all = showing ? exampleEntries(new Date()) : log.entries;
  $('example-note').hidden = !showing;
  $('example-note').textContent = own ? 'These are made-up example numbers, not your log.' : 'These are made-up example numbers. The first shift you save replaces them.';
  $('toggle-example').hidden = !own;
  $('toggle-example').textContent = example ? 'Back to my log' : 'See the example';

  for (const [id, field] of [['filter-machine', 'machine'], ['filter-shift', 'shift']]) {
    const options = [...new Set(all.map((e) => e[field]))].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));
    // The value starts with =, so a machine that is really called "All" still works.
    fillSelect($(id), [['', 'All'], ...options.map((o) => [`=${o}`, o])], $(id).value);
  }
  const wanted = { machine: $('filter-machine').value, shift: $('filter-shift').value };
  const since = $('filter-days').value && daysBefore(new Date(), $('filter-days').value - 1);
  const entries = all.filter((e) => (!wanted.machine || `=${e.machine}` === wanted.machine) && (!wanted.shift || `=${e.shift}` === wanted.shift) && e.date >= since);
  $('nothing').hidden = entries.length > 0;
  $('results').hidden = !entries.length;
  showDashboard.entries = entries;
  showDashboard.prefix = showing ? 'example-' : '';
  if (!entries.length) return;

  const r = analyze(entries);
  const m = r.minutes;
  $('answer').textContent = `OEE is ${percent(r.oee)} over ${plural(entries.length, 'logged shift')}.`;
  $('answer-note').textContent = lossText(r);
  const flagged = entries.filter((e) => tooFast(measure(e)));
  $('check-data').hidden = !flagged.length;
  $('check-data').textContent = flagged.length ? `Check the data: ${plural(flagged.length, 'shift')} made more parts than the ideal cycle time allows, starting with ${flagged[0].machine}, ${flagged[0].shift}, ${longDay(flagged[0].date)}. Until that is fixed, performance and OEE are too high.` : '';

  const breakdowns = plural(m.breakdowns, 'breakdown');
  const tiles = [
    ['Availability', percent(r.availability), `ran ${duration(m.run)} of ${duration(m.planned)}`],
    ['Performance', percent(r.performance), 'of ideal speed while running'],
    ['Quality', percent(r.quality), `${number(m.good)} good of ${number(m.total)}`],
    ['OEE', percent(r.oee), 'the three multiplied'],
    ['MTBF', r.mtbf === null ? '–' : duration(r.mtbf), r.mtbf === null ? `no breakdown in ${duration(m.run)} of running` : `between failures, ${breakdowns}`],
    ['MTTR', r.mttr === null ? '–' : duration(r.mttr), r.mttr === null ? 'no breakdown to repair' : 'from stop to running'],
  ];
  $('tiles').replaceChildren(...tiles.map(([name, value, note]) => element('div', {}, element('dt', { textContent: name }), element('dd', { textContent: value }), element('dd', { className: 'note', textContent: note }))));

  const reasons = pareto(entries);
  const top = reasons.findIndex((row) => row.cumulative >= 0.8 - 1e-9) + 1;
  $('pareto-hint').textContent = reasons.length
    ? `${reasons[0].reason} takes the most time, ${duration(reasons[0].minutes)}.${reasons.length > 2 ? ` The first ${top === 1 ? 'reason makes' : `${top} reasons make`} up ${percent(reasons[top - 1].cumulative)} of all stop time.` : ''}`
    : 'No stops logged in these shifts.';
  $('pareto-table').hidden = !reasons.length;
  fillTable($('pareto-table'), ['Reason', 'Stops', 'Time', 'Share', 'Running total'], reasons.map((row) => [row.reason, number(row.count), duration(row.minutes), percent(row.share), percent(row.cumulative)]));

  const days = groupBy(entries, 'date');
  $('trend-hint').textContent = days.length > 1 ? `${dayName(days[0].name)}: ${percent(days[0].oee)}. ${dayName(days.at(-1).name)}: ${percent(days.at(-1).oee)}.` : `${dayName(days[0].name)}: ${percent(days[0].oee)}. More days make a trend.`;
  const factors = (rows, label, title) => [[title, 'OEE', 'Avail.', 'Perf.', 'Qual.'], rows.map((g) => [label(g.name), ...['oee', 'availability', 'performance', 'quality'].map((key) => percent(g[key]))])];
  fillTable($('trend-table'), ...factors(days.slice(-14), dayName, 'Day'));
  fillTable($('by-machine'), ...factors(groupBy(entries, 'machine'), String, 'Machine'));
  fillTable($('by-shift'), ...factors(groupBy(entries, 'shift'), String, 'Shift'));

  $('pareto-box').hidden = !chartsReady() || !reasons.length;
  $('trend-box').hidden = !chartsReady() || days.length < 2;
  if (!$('pareto-box').hidden) draw($('pareto-chart'), paretoConfig, reasons, duration);
  if (!$('trend-box').hidden) draw($('trend-chart'), trendConfig, days, dayName);
}

function lossText({ minutes, lost }) {
  const all = minutes.planned - minutes.idealGood;
  if (all <= 0) return `Good parts filled all ${duration(minutes.planned)} of planned production time.`;
  const names = { stops: 'stops', speed: 'running slower than the ideal cycle time', quality: 'parts that weren’t good' };
  const [most, time] = Object.entries(lost).sort(([, a], [, b]) => b - a)[0];
  return `${duration(all)} of ${duration(minutes.planned)} planned production time was lost. The most went to ${names[most]}: ${duration(time)}.`;
}

// ---------- setup ----------
const SETUP_FIELDS = {
  machines: [['name', 'Name', 'name'], ['idealSeconds', 'Ideal seconds per part', 'wide']],
  shifts: [['name', 'Name', 'name'], ['start', 'Starts', ''], ['minutes', 'Minutes', '']],
  reasons: [['name', 'Name', 'name'], ['kind', 'Counts as', 'wide']],
};

function showSetup() {
  for (const [list, fields] of Object.entries(SETUP_FIELDS)) {
    $(`list-${list}`).replaceChildren(...log[list].map((item, index) => {
      const error = element('p', { className: 'error', id: `${list}-${index}-error`, hidden: true });
      const inputs = fields.map(([key, label, className]) => {
        const id = `${list}-${index}-${key}`;
        const input = key === 'kind'
          ? element('select', { id }, ...Object.entries(KINDS).map(([kind, { label: text }]) => element('option', { value: kind, textContent: text })))
          : element('input', { id, type: key === 'start' ? 'time' : 'text', inputMode: key === 'name' ? 'text' : 'decimal', autocomplete: 'off', maxLength: 40 });
        input.value = item[key];
        input.setAttribute('aria-describedby', error.id);
        input.addEventListener('change', () => {
          const result = changeItem(log, list, index, key, input.value);
          input.setAttribute('aria-invalid', String(!!result.error));
          error.textContent = result.error ? `${result.error} Still saved as ${key === 'start' ? friendlyTime(log[list][index][key]) : log[list][index][key]}.` : '';
          error.hidden = !result.error;
          if (result.error) return;
          log = result.log;
          freshen();
          save();
          say('');
        });
        return element('label', { className }, element('span', { textContent: label }), input);
      });
      const remove = element('button', {
        type: 'button', className: 'remove', textContent: '×', label: `Remove ${item.name}`,
        onclick: () => {
          const result = removeItem(log, list, index);
          if (result.error) return say(result.error);
          change(result.log, `Removed ${item.name}. Shifts already logged with it stay as they are.`);
        },
      });
      return element('li', {}, ...inputs, remove, error);
    }));
  }
  $('where').textContent = `${plural(log.entries.length, 'logged shift')}. ${store.about}`;
}

async function restoreFile(event) {
  const [file] = event.target.files;
  event.target.value = ''; // lets the same file be chosen again
  if (!file) return;
  if (file.size > MAX_FILE) return say('That file is too large. Your log was not changed.');
  try {
    const next = fromBackup(await file.text());
    example = false;
    change(next, `Restored ${plural(next.entries.length, 'shift')} in place of ${plural(log.entries.length, 'shift')}.`);
  } catch (error) {
    say(`${error.message} Your log was not changed.`);
  }
}

const exportCsv = (name, make) => async () => {
  // The byte order mark makes Excel read accented letters correctly.
  say(await deliver(`${showDashboard.prefix}${name}.csv`, `\uFEFF${make(showDashboard.entries)}`, 'text/csv'));
};

// ---------- start ----------
function render() {
  freshen();
  if (tab === 'log') showLog();
  if (tab === 'dashboard') showDashboard();
  if (tab === 'setup') showSetup();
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

function start() {
  log = load();
  freshen();
  TABS.forEach((name, i) => {
    $(`tab-${name}`).addEventListener('click', () => { say(''); openTab(name); });
    $(`tab-${name}`).addEventListener('keydown', (event) => {
      const target = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: TABS.length - 1 }[event.key];
      if (target === undefined) return;
      event.preventDefault();
      openTab(TABS[(target + TABS.length) % TABS.length], true);
    });
  });

  for (const id of DRAFT_FIELDS) $(id).addEventListener('input', () => { setError(id, ''); edit({ [id]: $(id).value, touched: true }); });
  $('machine').addEventListener('change', () => {
    const machine = log.machines.find((m) => m.name === $('machine').value);
    setError('machine', '');
    edit({ machine: $('machine').value, ...(machine && { idealSeconds: String(machine.idealSeconds) }) });
    showLog();
  });
  $('shift').addEventListener('change', () => {
    const shift = log.shifts.find((s) => s.name === $('shift').value);
    setError('shift', '');
    if (shift) edit({ shift: shift.name, shiftStart: shift.start, minutes: String(shift.minutes), ...(isBlank(log.draft) && { date: shiftDate(shift, new Date()) }) });
    showLog();
  });
  $('reason-buttons').addEventListener('change', () => {
    stopError('');
    const open = openStop();
    if (open) setStops(log.draft.stops.map((s) => (s === open ? { ...open, ...pickedReason() } : s)));
  });
  $('stopped').addEventListener('click', stopNow);
  $('running').addEventListener('click', runningAgain);
  $('add').addEventListener('click', addStop);
  for (const id of ['stop-minutes', 'stop-start', 'stop-end']) {
    $(id).addEventListener('keydown', (event) => { if (event.key === 'Enter') { event.preventDefault(); addStop(); } });
  }
  $('shift-form').addEventListener('submit', saveShift);
  $('discard').addEventListener('click', () => {
    const { editing } = log.draft;
    clearErrors();
    stopError('');
    change({ ...log, draft: newDraft(log, new Date(), log.draft) }, isBlank(log.draft) ? '' : editing ? 'The shift stays as it was.' : 'Cleared the form.');
  });
  $('more').addEventListener('click', () => { shown += PAGE; showLogged(); });

  for (const id of ['filter-machine', 'filter-shift', 'filter-days']) $(id).addEventListener('change', showDashboard);
  $('toggle-example').addEventListener('click', () => { example = !example; showDashboard(); });
  $('export-shifts').addEventListener('click', exportCsv('shifts', shiftsToCsv));
  $('export-stops').addEventListener('click', exportCsv('stops', stopsToCsv));

  for (const list of Object.keys(LISTS)) {
    $(`add-${list}`).addEventListener('click', () => {
      const result = addItem(log, list);
      if (result.error) return say(result.error);
      change(result.log);
      const input = $(`${list}-${log[list].length - 1}-name`);
      input.focus();
      input.select();
    });
  }
  $('backup').addEventListener('click', async () => say(await deliver(`downtime-log-${dateText(new Date())}.json`, toBackup(log), 'application/json')));
  $('restore').addEventListener('change', restoreFile);
  const calm = () => { $('delete-all').textContent = 'Delete everything'; };
  $('delete-all').addEventListener('blur', calm);
  $('delete-all').addEventListener('click', () => {
    if ($('delete-all').textContent === 'Delete everything') {
      $('delete-all').textContent = `Tap again to delete ${plural(log.entries.length, 'shift')} and the setup`;
      return;
    }
    calm();
    change(emptyLog(), `Deleted ${plural(log.entries.length, 'shift')} and the setup.`);
  });
  $('undo').addEventListener('click', () => { const before = undo; change(before); $(`tab-${tab}`).focus(); });

  store.onOtherTab((text) => { try { log = fromBackup(text); say(''); render(); } catch { /* keep what is here */ } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && tab !== 'setup' && isBlank(log.draft)) render(); });
  const redraw = () => { if (tab === 'dashboard') showDashboard(); };
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', redraw);
  openTab(isBlank(log.draft) ? 'dashboard' : 'log');
  goOffline((text) => { $('offline').textContent = text; });
}

start();
