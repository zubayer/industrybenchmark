// Connects the page to the quiz modules. All text goes in as text, never as HTML.
import { optionsFor, problems } from './bank.js';
import { draw } from './charts.js';
import { workFromCsv, workToCsv } from './csv.js';
import { QUESTIONS, answersTo, decide, explainPath } from './decide.js';
import { deliver, goOffline, loadSituations, store } from './platform.js';
import { ENOUGH, MOST_LETTERS, emptyWork, fromSaved, latest, mergeWork, missed, mixUps, pickRound, streaks, toSaved, topicScores, weakTopics } from './progress.js';
import { TOOLS, TOPICS, toolsIn } from './tools.js';

const $ = (id) => document.getElementById(id);
const TABS = ['practice', 'helper', 'progress', 'tools'];
const MAX_FILE = 5_000_000;

let bank = [];
let work = emptyWork();
let undo = null; // the work to put back when the last change is taken back
let tab = 'practice';
let result = null; // the round that was just finished, while its result is on show
let given = {}; // the answers in the helper
let asked = []; // the helper's questions in the order they were answered
let armed = null; // the timer while "Delete everything" waits for a second tap

// ---------- small helpers ----------
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const find = (id) => bank.find((s) => s.id === id);
/** A tool's name inside a sentence: abbreviations and names keep their capitals. */
const inText = (key) => TOOLS[key].name.replace(/^(Paired|One-way|Chi-square|Correlation|Regression|Capability|Test|Fishbone)/, (word) => word.toLowerCase());

function element(tag, props = {}, ...children) {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
}
const strong = (textContent) => element('strong', { textContent });
const small = (textContent) => element('small', { textContent });

function setText(id, text) {
  $(id).textContent = text ?? '';
  $(id).hidden = !text;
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
    if (text) return fromSaved(text, bank);
  } catch (error) {
    if (text) {
      try { store.setAside(text); } catch { /* storage is off or full */ }
      say(`The saved progress could not be read, so this starts empty. The old text was kept in this browser. ${error.message}`);
    }
  }
  return emptyWork();
}

function save() {
  let problem = '';
  try { store.write(JSON.stringify(toSaved(work))); } catch { problem = 'This browser is not saving your progress. Save it as CSV under Progress before you close the page.'; }
  setText('storage-problem', problem);
}

function change(next, message) {
  const before = work;
  work = next;
  save();
  say(message, before);
  render();
}

// ---------- practice ----------
const FROM = { all: 'All topics', ...TOPICS };

function showStart() {
  const seen = latest(work, bank).size;
  const open = missed(work, bank).length;
  $('start-answer').textContent = seen ? `${seen} of ${bank.length} situations answered.` : 'Which tool would you use?';
  $('start-note').textContent = seen
    ? (seen < bank.length ? 'New ones come first, then the ones you missed.' : 'You have seen them all. Missed ones come first, then those you haven’t seen for longest.')
    : `${bank.length} short situations, 10 at a time. Pick one of four tools and see at once why it fits and the others don’t.`;
  $('start-round').textContent = 'Start a round';
  $('start-missed').hidden = !open;
  $('start-missed').textContent = `Review ${plural(open, 'missed one', 'missed ones')}`;
}

function startRound(from) {
  const ids = pickRound(work, bank, from);
  if (!ids.length) return;
  work = { ...work, round: { ids, options: ids.map((id) => optionsFor(find(id))), picks: [], from, open: false } };
  result = null;
  save();
  say('');
  render();
  $('q-ask').focus({ preventScroll: true });
  $('q-count').scrollIntoView({ block: 'start' });
}

/** The question on show: the last answered one while its feedback is open, else the first one without an answer. */
const place = (round) => (round.open ? round.picks.length - 1 : round.picks.length);

function showQuestion() {
  const { round } = work;
  const i = place(round);
  const s = find(round.ids[i]);
  const pick = round.open ? round.picks[i] : null;
  $('q-count').textContent = `Question ${i + 1} of ${round.ids.length}`;
  Object.assign($('q-bar'), { max: round.ids.length, value: round.picks.length });
  $('q-setting').textContent = s.setting;
  const { head, rows, note } = s.data;
  $('q-data').replaceChildren(
    ...(head.some((h) => h !== '') && !(head.length === 2 && !head[1]) ? [element('thead', {}, element('tr', {}, ...head.map((h) => element('th', { textContent: h, scope: 'col' }))))] : []),
    element('tbody', {}, ...rows.map((row) => element('tr', {}, ...row.map((value) => element('td', { textContent: value }))))),
  );
  setText('q-data-note', note);
  $('q-ask').textContent = s.ask;
  $('q-options').replaceChildren(...round.options[i].map((key) => {
    const button = element('button', { type: 'button', disabled: !!pick, onclick: () => choose(key) }, strong(TOOLS[key].name), small(TOOLS[key].long));
    if (pick && key === s.answer) { button.className = 'is-right'; button.append(element('span', { className: 'mark', textContent: pick === key ? '✓ Right' : '✓ This one fits' })); }
    if (pick === key && key !== s.answer) { button.className = 'is-wrong'; button.append(element('span', { className: 'mark', textContent: '✗ Your pick' })); }
    return button;
  }));
  $('feedback').hidden = !pick;
  if (pick) showFeedback(s, pick, i === round.ids.length - 1);
}

function showFeedback(s, pick, isLast) {
  $('f-verdict').textContent = pick === s.answer ? `Right: ${inText(s.answer)}.` : `Better: ${inText(s.answer)}.`;
  $('f-why').textContent = s.why;
  $('f-pick').hidden = pick === s.answer;
  $('f-pick').replaceChildren(...(pick === s.answer ? [] : [strong(`Why not ${inText(pick)}? `), s.wrong[pick]]));
  const others = Object.keys(s.wrong).filter((key) => key !== pick);
  $('f-wrong-title').textContent = pick === s.answer ? 'Why not the others' : 'Why not the other two';
  $('f-wrong').replaceChildren(...others.map((key) => element('li', {}, strong(TOOLS[key].name), element('p', { textContent: s.wrong[key] }))));
  $('f-picture-card').hidden = !s.plot;
  $('f-picture').replaceChildren(...(s.plot ? [draw(s.plot)] : []));
  $('f-steps').replaceChildren(...s.steps.map((step) => element('li', { textContent: step })));
  $('f-path').replaceChildren(...pathRows(explainPath(s.tags)));
  $('f-say').textContent = `“${TOOLS[s.answer].say}”`;
  $('next').textContent = isLast ? 'See the result' : 'Next question';
}

const pathRows = (path) => path.flatMap(([question, answer]) => [element('dt', { textContent: question }), element('dd', { textContent: answer })]);

function choose(key) {
  const { round } = work;
  if (round.open) return;
  const id = round.ids[round.picks.length];
  work = { ...work, answers: [...work.answers, { at: new Date().toISOString(), id, pick: key }], round: { ...round, picks: [...round.picks, key], open: true } };
  save();
  render();
  $('f-verdict').focus({ preventScroll: true });
  $('f-verdict').scrollIntoView({ block: 'nearest' });
}

function next() {
  const { round } = work;
  if (round.picks.length === round.ids.length) return finish();
  work = { ...work, round: { ...round, open: false } };
  save();
  render();
  $('q-ask').focus({ preventScroll: true });
  $('q-count').scrollIntoView({ block: 'start' });
}

function finish() {
  result = work.round;
  work = { ...work, round: null };
  save();
  render();
  $(result ? 'r-answer' : 'tab-practice').focus({ preventScroll: true });
  $('question').parentElement.scrollIntoView({ block: 'start' });
}

function stop() {
  result = work.round.picks.length ? { ...work.round, ids: work.round.ids.slice(0, work.round.picks.length) } : null;
  work = { ...work, round: null };
  save();
  render();
  $(result ? 'r-answer' : 'tab-practice').focus();
}

function showResult() {
  const wrong = result.ids.map((id, i) => ({ s: find(id), pick: result.picks[i] })).filter(({ s, pick }) => s.answer !== pick);
  const right = result.ids.length - wrong.length;
  $('r-answer').textContent = `${right} of ${result.ids.length} right.`;
  const { now } = streaks(work, bank);
  $('r-note').textContent = wrong.length ? 'These come back when you review. Look at the difference between the two tools.' : `Nothing missed. ${now > result.ids.length ? `That makes ${now} right in a row.` : 'Try another topic, or say the reasons out loud this time.'}`;
  $('r-list').hidden = !wrong.length;
  $('r-list').replaceChildren(...wrong.map(({ s, pick }) => element('li', {}, strong(s.ask), element('p', { textContent: `You picked: ${TOOLS[pick].name}. Better: ${TOOLS[s.answer].name}.` }))));
  const open = missed(work, bank).length;
  $('r-review').hidden = !open;
  $('r-review').textContent = `Review ${plural(open, 'missed one', 'missed ones')}`;
}

function showPractice() {
  const view = work.round ? 'question' : result ? 'result' : 'start';
  for (const id of ['start', 'question', 'result']) $(id).hidden = id !== view;
  if (view === 'start') showStart();
  if (view === 'question') showQuestion();
  if (view === 'result') showResult();
}

// ---------- helper ----------
function showHelper() {
  const found = decide(given);
  $('h-path').hidden = !asked.length;
  $('h-path').replaceChildren(...pathRows(asked.map((key) => [QUESTIONS[key].text, QUESTIONS[key].answers[given[key]]])));
  $('h-back').hidden = !asked.length;
  $('h-reset').hidden = !asked.length;
  $('h-options').hidden = !found.ask;
  $('h-tool').hidden = !found.tool;
  setText('h-body', found.outside ?? (found.tool ? TOOLS[found.tool].use : ''));
  if (found.ask) {
    $('h-text').textContent = QUESTIONS[found.ask].text;
    $('h-options').replaceChildren(...answersTo(found.ask, given).map(([value, label]) => element('button', { type: 'button', textContent: label, onclick: () => { given = { ...given, [found.ask]: value }; asked = [...asked, found.ask]; showHelper(); $('h-text').focus({ preventScroll: true }); } })));
    return;
  }
  $('h-options').replaceChildren();
  $('h-text').textContent = found.tool ? `Use: ${TOOLS[found.tool].name}` : 'This one is outside the quiz';
  if (found.tool) $('h-tool').replaceChildren(...toolText(found.tool));
}

function helperBack(all) {
  const key = asked.at(-1);
  asked = all ? [] : asked.slice(0, -1);
  given = all ? {} : Object.fromEntries(Object.entries(given).filter(([k]) => k !== key));
  showHelper();
  $('h-text').focus({ preventScroll: true });
}

// ---------- progress ----------
function showProgress() {
  const last = [...latest(work, bank).values()];
  const right = last.filter((a) => a.right).length;
  const { now, best } = streaks(work, bank);
  const scores = topicScores(work, bank);
  const weak = weakTopics(scores);
  const thin = scores.filter((t) => !t.enough).length;
  $('p-answer').textContent = !last.length ? 'No answers yet.' : weak.length ? `Look first at: ${TOPICS[weak[0].topic].toLowerCase()}.` : `${right} of ${last.length} right.`;
  $('p-note').textContent = !last.length ? 'Your score, topics and mix-ups show up here after the first round.'
    : [weak.length ? `${right} of ${last.length} right overall.` : thin === scores.length ? `Too few answers yet to name a topic to work on. That takes at least ${ENOUGH} in a topic.` : 'No topic stands out as weak in the ones with enough answers.',
      `${last.length} of ${bank.length} situations answered. Right in a row: ${now} now, ${best} at best.`].join(' ');
  $('p-topics').replaceChildren(
    element('thead', {}, element('tr', {}, ...['Topic', 'Share right', 'Right'].map((h) => element('th', { textContent: h, scope: 'col' })))),
    element('tbody', {}, ...scores.map((t) => {
      const bar = element('div', { className: 'bar-fill' });
      bar.style.width = t.enough ? `${Math.max(1, (t.right / t.seen) * 100)}%` : '0';
      return element('tr', {}, element('th', { scope: 'row' }, TOPICS[t.topic], small(`${t.seen} of ${t.all} answered`)), element('td', {}, t.enough ? bar : small(t.seen ? 'too few to tell' : 'not started')), element('td', { textContent: t.seen ? `${t.right} of ${t.seen}` : '' }));
    })),
  );
  const mix = mixUps(work, bank);
  $('p-mix-card').hidden = !mix.length;
  $('p-mix').replaceChildren(...mix.map(({ pick, right: tool, times }) => element('li', {}, strong(`${TOOLS[pick].name} instead of ${inText(tool)}`), ` ${times > 1 ? `(${times} times)` : ''}`, element('p', { textContent: TOOLS[tool].use }))));
  $('where').textContent = store.about;
}

async function saveCsv() {
  if (!work.answers.length && !Object.values(work.notes).some((text) => text.trim())) return say('There is nothing to save yet.');
  const day = new Date();
  const name = `test-picker-${day.getFullYear()}-${String(day.getMonth() + 1).padStart(2, '0')}-${String(day.getDate()).padStart(2, '0')}.csv`;
  say(await deliver(name, `\uFEFF${workToCsv(work, bank)}`, 'text/csv'));
}

async function readCsv(input) {
  const [file] = input.files;
  if (!file) return;
  try {
    if (file.size > MAX_FILE) throw new Error('This file is too large.');
    const read = workFromCsv(await file.text());
    const merged = mergeWork(work, read);
    const added = merged.answers.length - work.answers.length;
    const notes = Object.keys(merged.notes).filter((k) => merged.notes[k] !== (work.notes[k] ?? '')).length;
    if (!added && !notes) say('Everything in that file was already here.');
    else change(merged, `Read the file: ${plural(added, 'answer')} and ${plural(notes, 'note')} added.`);
  } catch (error) {
    say(`${error.message} Nothing was changed.`);
  }
  input.value = '';
}

function disarm() {
  clearTimeout(armed);
  armed = null;
  $('delete-all').textContent = 'Delete everything';
}

function deleteAll() {
  if (!armed) {
    $('delete-all').textContent = 'Tap again to delete everything';
    armed = setTimeout(disarm, 5000);
    return;
  }
  disarm();
  result = null;
  change(emptyWork(), 'Your answers and notes were deleted.');
}

// ---------- tools ----------
function toolText(key) {
  const t = TOOLS[key];
  const part = (label, text) => element('p', {}, strong(`${label} `), text);
  const example = bank.find((s) => s.answer === key && s.plot);
  return [
    part('Check first:', t.check), part('Easily mixed up:', t.mix), part('In an interview:', `“${t.say}”`),
    ...(example ? [element('p', {}, small(`From a situation in the quiz: ${example.setting}`)), draw(example.plot)] : []),
    element('p', {}, element('a', { href: t.source[1], textContent: t.source[0], target: '_blank', rel: 'noopener noreferrer' })),
  ];
}

function buildTools() {
  $('tools').replaceChildren(...Object.keys(TOPICS).flatMap((topic) => [
    element('h2', { textContent: TOPICS[topic] }),
    ...toolsIn(topic).map((key) => {
      const box = element('textarea', { id: `note-${key}`, value: work.notes[key] ?? '', maxLength: MOST_LETTERS, oninput: () => { work = { ...work, notes: { ...work.notes, [key]: box.value } }; save(); } });
      const label = element('label', { textContent: 'In your own words (saved as you type)' });
      label.htmlFor = box.id;
      return element('details', { className: 'card' }, element('summary', {}, TOOLS[key].name, small(TOOLS[key].use)), ...toolText(key), element('div', { className: 'field' }, label, box));
    }),
  ]));
}

/** Puts the saved notes into the boxes without rebuilding them, so an open tool stays open. */
function fillNotes() {
  for (const key of Object.keys(TOOLS)) {
    const box = $(`note-${key}`);
    if (box && document.activeElement !== box) box.value = work.notes[key] ?? '';
  }
}

// ---------- the page ----------
function render() {
  showPractice();
  showProgress();
  fillNotes();
}

function openTab(name) {
  tab = name;
  for (const t of TABS) {
    const on = t === name;
    $(`tab-${t}`).setAttribute('aria-selected', String(on));
    $(`tab-${t}`).tabIndex = on ? 0 : -1;
    $(`panel-${t}`).hidden = !on;
  }
}

function connect() {
  for (const [i, name] of TABS.entries()) {
    $(`tab-${name}`).addEventListener('click', () => { say(''); openTab(name); });
    $(`tab-${name}`).addEventListener('keydown', (event) => {
      const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: TABS.length - 1 }[event.key];
      if (to === undefined) return;
      event.preventDefault();
      const target = TABS[(to + TABS.length) % TABS.length];
      openTab(target);
      $(`tab-${target}`).focus();
    });
  }
  $('topic').replaceChildren(...Object.entries(FROM).map(([value, textContent]) => element('option', { value, textContent })));
  $('start-round').addEventListener('click', () => startRound($('topic').value));
  $('start-missed').addEventListener('click', () => startRound('missed'));
  $('next').addEventListener('click', next);
  $('stop').addEventListener('click', stop);
  $('r-review').addEventListener('click', () => startRound('missed'));
  $('r-again').addEventListener('click', () => { result = null; render(); $('start-round').focus(); });
  $('h-back').addEventListener('click', () => helperBack(false));
  $('h-reset').addEventListener('click', () => helperBack(true));
  $('save-csv').addEventListener('click', saveCsv);
  $('read-csv').addEventListener('change', (event) => readCsv(event.target));
  $('delete-all').addEventListener('click', deleteAll);
  $('undo').addEventListener('click', () => { work = undo; save(); say(''); render(); $(`tab-${tab}`).focus(); });
  store.onOtherTab((text) => { try { work = fromSaved(text, bank); result = null; render(); } catch { /* the other tab's text can't be read: keep this one */ } });
}

async function start() {
  try {
    const list = await loadSituations();
    const wrong = problems(list);
    if (wrong.length) throw new Error(wrong[0]);
    bank = list;
  } catch (error) {
    setText('storage-problem', `The quiz could not start. ${error.message} Check your connection and open the page again.`);
    for (const id of ['start', 'question', 'result']) $(id).hidden = true;
    return;
  }
  work = load();
  connect();
  buildTools();
  render();
  showHelper();
  openTab('practice');
  goOffline((text) => { $('offline').textContent = text; });
}

start();
