// Connects the page to the calculation modules. All text goes in as text, never as HTML.
import { onTimeFromCsv, workFromCsv, workToCsv } from './csv.js';
import { FIELDS, UNITS, WEIGHTS, applyOnTime, emptyWork, fromSaved, isBlank, mergeSuppliers, readName, readOrder, readScoring, removeSupplier, saveSupplier, toSaved, weightGap } from './model.js';
import { deliver, printPage, store } from './platform.js';
import { exampleWork } from './sample.js';
import { CRITERIA, PPM_PER_PERCENT, defectPercent, evenDefectCost, floorCheck, landedCosts, rank, removalCheck, unitsLookMixed, weightRange, winners } from './score.js';

const $ = (id) => document.getElementById(id);
const TABS = ['score', 'cost', 'suppliers', 'setup'];
const MAX_FILE = 5_000_000;

let own = emptyWork();
let example = null; // the made-up work while it is on show, changed in memory only
let undo = null; // what to put back when the last change is taken back: { own, example }
let tab = 'score';
let form = null; // the open form: { editing }, where editing is the supplier being changed, or null for a new one
let filled = {}; // the saved values that the weights and the order boxes were last filled from, so half-typed ones survive a redraw

const work = () => example ?? own;

// ---------- small helpers ----------
const number = (n, most = 1, least = 0) => n.toLocaleString('en-US', { minimumFractionDigits: least, maximumFractionDigits: most });
const plural = (n, one, many = `${one}s`) => `${number(n)} ${n === 1 ? one : many}`;
const score = (n) => number(n, 1, 1);
/** Unit prices keep fractions of a cent. */
const each = (n) => `$${number(n, 4, 2)}`;
const total = (n) => `$${Math.abs(n) >= 1000 ? number(n, 0) : number(n, 2, 2)}`;
/** Three figures are enough to compare small rates: 0.00034, 0.5, 12.3. */
const rate = (n) => n.toLocaleString('en-US', { maximumSignificantDigits: 3 });
const defects = (s) => (defectPercent(s) === null ? 'no defect rate' : `${rate(defectPercent(s))}% defects${defectPercent(s) ? ` (${rate(defectPercent(s) * PPM_PER_PERCENT)} ppm)` : ''}`);
const list = (names, word = 'and') => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} ${word} ${names.at(-1)}`);
/** A long list of names is cut, with how many are left. */
const some = (names) => (names.length > 5 ? `${names.slice(0, 4).join(', ')} and ${names.length - 4} more` : list(names));

function element(tag, props = {}, ...children) {
  const { label, ...rest } = props;
  const node = Object.assign(document.createElement(tag), rest);
  if (label) node.setAttribute('aria-label', label);
  node.append(...children);
  return node;
}
const strong = (textContent) => element('strong', { textContent });
const small = (textContent) => element('small', { textContent });
const link = (text, name, onclick) => element('button', { type: 'button', className: 'link', textContent: text, label: `${text}: ${name}`, onclick });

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
  return emptyWork();
}

function save() {
  let problem = '';
  try { store.write(toSaved(own)); } catch { problem = 'This browser is not saving your entries. Save them as CSV under Suppliers before you close the page.'; }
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
  filled = {};
  if (own !== before.own) { own = before.own; save(); }
  say('');
  closeForm();
  render();
  $(`tab-${tab}`).focus();
}

function showExample(on) {
  example = on ? exampleWork() : null;
  filled = {};
  closeForm();
  say('');
}

// ---------- score ----------
const NEEDS = { delivery: 'on-time delivery', quality: 'a defect rate', price: 'a price', lead: 'a lead time' };
const typedFor = { delivery: (s) => `${number(s.otd)}% on time`, quality: defects, price: (s) => each(s.price), lead: (s) => `${number(s.lead)} days lead time` };

function showScore() {
  const current = work();
  const { ranked, unranked, out } = rank(current.suppliers, current);
  const { weights, floor } = current;
  $('score-name').textContent = current.name || 'Unnamed comparison';
  $('ranking-card').hidden = !ranked.length;
  $('checks-card').hidden = ranked.length < 2;
  if ($('print-score')) $('print-score').hidden = !ranked.length;
  fillScoring(current);

  const first = winners(ranked);
  const next = ranked[first.length];
  if (!ranked.length) {
    $('score-answer').textContent = current.suppliers.length ? 'Nobody can be ranked yet.' : 'No suppliers yet.';
    $('score-note').textContent = current.suppliers.length ? '' : 'Add the first one under Suppliers: its price, and what you know about its deliveries and quality.';
  } else if (ranked.length === 1) {
    $('score-answer').textContent = `Only ${first[0]} is ranked.`;
    $('score-note').textContent = 'A score compares suppliers, so it needs at least two.';
  } else {
    const gap = next && ranked[0].total - next.total;
    $('score-answer').textContent = first.length > 1 ? `${some(first)} share first place with ${score(ranked[0].total)} of 100.` : `${first[0]} scores best: ${score(ranked[0].total)} of 100.`;
    $('score-note').textContent = [next && `${next.supplier.name} is next with ${score(next.total)}.${gap < 1 ? ' That is less than 1 point behind, so treat them as equal.' : ''}`, costRemark(current, first)].filter(Boolean).join(' ');
  }

  const alerts = unranked.map(({ supplier, missing }) => `${supplier.name} isn’t ranked: ${list(missing.map((c) => NEEDS[c]))} ${missing.length === 1 ? 'is' : 'are'} missing. Edit it under Suppliers, or set that weight to 0.`);
  const mixed = weights.quality ? unitsLookMixed(ranked.map((r) => r.supplier)) : null;
  if (mixed) alerts.push(`Check the units: ${mixed[1].name} has ${rate(defectPercent(mixed[1]) / defectPercent(mixed[0]))} times the defects of ${mixed[0].name}. Is one of them in parts per million (ppm) and typed as percent?`);
  const under = weights.quality ? ranked.filter((r) => defectPercent(r.supplier) < floor).map((r) => r.supplier) : [];
  const runs = ranked.length > 1 && weights.quality ? floorCheck(current.suppliers, current) : [];
  if (under.length) alerts.push(`${some(under.map((s) => `${s.name} (${rate(defectPercent(s))}%)`))} ${under.length === 1 ? 'has' : 'have'} fewer defects than the smallest rate that counts, so ${rate(floor)}% is used.${runs.length > 1 ? ' That number decides who comes first. See “Would first place change?”.' : ''}`);
  $('score-alerts').hidden = !alerts.length;
  $('score-alerts').replaceChildren(...alerts.map((textContent) => element('li', { textContent })));

  bars('ranking', ['Supplier', 'Score'], ranked.map((r) => ({
    name: `${r.rank}. ${r.supplier.name}`,
    notes: CRITERIA.filter((c) => weights[c]).map((c) => `${score(r.points[c])} of ${number(weights[c], 2)} for ${typedFor[c](r.supplier)}`),
    width: r.total / 100,
    value: score(r.total),
  })));
  const idle = CRITERIA.filter((c) => !weights[c]).map((c) => WEIGHTS[c].toLowerCase());
  $('ranking-hint').replaceChildren(...[idle.length ? `${list(idle).replace(/^./, (c) => c.toUpperCase())} ${idle.length === 1 ? 'has' : 'have'} weight 0 and ${idle.length === 1 ? 'doesn’t' : 'don’t'} count. ` : '', ...(out.length ? [`Left out: ${some(out.map((s) => s.name))}. `, ...(out.length === 1 ? [link('Put back', out[0].name, () => include(out[0], true))] : [])] : [])]);
  if (ranked.length > 1) showChecks(current, first, runs);
}

/** One sentence that points to the cost when it names someone else. */
function costRemark(current, first) {
  if (current.quantity === null || current.defectCost === null) return '';
  const { list: costs } = landedCosts(current.suppliers, current);
  const low = costs.filter((r) => r.more < 0.005).map((r) => r.supplier.name);
  if (!low.length) return '';
  const both = first.filter((name) => low.includes(name));
  return both.length ? `${both[0]} also has the lowest total landed cost.` : `But ${low[0]} has the lowest total landed cost. See Cost.`;
}

function showChecks(current, first, runs) {
  const { weights } = current;
  const rows = [];
  const same = (names) => names.join('|') === first.join('|');
  if (weights.quality) {
    const span = ({ from, to }) => (from === to ? `at ${rate(from)}%` : `from ${rate(from)}% to ${rate(to)}%`);
    rows.push(['A different smallest defect rate', runs.length > 1 ? `Yes. First comes ${runs.map((r) => `${some(r.first)} ${span(r)}`).join(', ')}.` : `No. ${some(first)} stays first at every rate tried, ${span(runs[0])}.`, runs.length > 1]);
    const good = winners(rank(current.suppliers, { ...current, quality: 'good' }).ranked);
    rows.push(['Good parts in place of defects', `${same(good) ? `No. ${some(first)} would stay first` : `Yes. ${some(good)} would be first`} if quality compared the good parts. Then 99.5% against 99% is almost equal. Here it is half the defects, so twice the points.`, !same(good)]);
  }
  const removed = removalCheck(current.suppliers, current);
  const count = rank(current.suppliers, current).ranked.length;
  if (count > 2) {
    rows.push(['One supplier fewer', removed.length ? `The order of the others would change without ${removed.slice(0, 3).map(({ without, order }) => `${without} (then ${some(order)})`).join(', or without ')}.${removed.length > 3 ? ` The same goes for ${removed.length - 3} more.` : ''}` : 'No. Whoever you take off, the others keep their order. Their scores can still move.', removed.length > 0]);
  }
  $('checks').replaceChildren(...rows.map(([title, text, changes]) => element('li', { className: changes ? 'changes' : '' }, element('span', { className: 'what' }, strong(title), small(text)))));

  const words = (c) => {
    if (first.length > 1) return 'First place is shared.';
    const range = weightRange(current.suppliers, current, c);
    if (!range) return weights[c] === 100 ? 'All the weight is here.' : 'Not everyone has a lead time.';
    const { from, to, below, above } = range;
    if (!below && !above) return `${first[0]} stays first at any weight.`;
    return `${first[0]} stays first from ${number(from)} to ${number(to)}.${below ? ` Below that, ${below}.` : ''}${above ? ` Above that, ${above}.` : ''}`;
  };
  $('ranges').replaceChildren($('ranges').querySelector('caption'),
    element('thead', {}, element('tr', {}, ...['Weight', 'Now', 'First place'].map((textContent) => element('th', { scope: 'col', textContent })))),
    element('tbody', {}, ...CRITERIA.map((c) => element('tr', {}, element('th', { scope: 'row', textContent: WEIGHTS[c] }), element('td', { textContent: number(weights[c], 2) }), element('td', { textContent: words(c) })))));
}

/** A table with a bar in each row. The number stands beside its bar, so the table can be read without it. */
function bars(id, [first, last], rows) {
  $(id).replaceChildren(
    element('thead', {}, element('tr', {}, element('th', { scope: 'col', textContent: first }), element('th', { scope: 'col', label: 'Bar' }), element('th', { scope: 'col', textContent: last }))),
    element('tbody', {}, ...rows.map(({ name, notes, width, value, extra }) => {
      const bar = element('div', { className: 'bar-fill' });
      bar.style.width = `${width * 100}%`;
      return element('tr', {}, element('th', { scope: 'row' }, strong(name), ...notes.map(small)), element('td', {}, width ? bar : ''), element('td', {}, value, ...(extra ? [small(extra)] : [])));
    })));
}

// ---------- weights ----------
const weightBoxes = () => Object.fromEntries(CRITERIA.map((c) => [c, $(`w-${c}`).value]));

function fillScoring({ weights, floor }) {
  const saved = JSON.stringify([weights, floor]);
  if (filled.scoring === saved) return;
  filled.scoring = saved;
  for (const c of CRITERIA) $(`w-${c}`).value = weights[c];
  $('w-floor').value = floor;
  for (const id of ['w-sum', 'w-floor', ...CRITERIA.map((c) => `w-${c}`)]) setText(`${id}-error`, '');
  showSum();
}

function showSum() {
  const boxes = weightBoxes();
  const gap = weightGap(boxes);
  const waiting = CRITERIA.some((c) => Number(boxes[c]) !== work().weights[c]);
  $('weights-sum').textContent = gap === null ? 'A weight is a number from 0 to 100.' : gap === 0 ? `They add up to 100.${waiting ? ' Tap “Use these weights” to see the new score.' : ''}` : `They add up to ${number(100 - gap, 6)}. ${gap > 0 ? `Add ${number(gap, 6)}` : `Take off ${number(-gap, 6)}`}.`;
}

function submitScoring(event) {
  event.preventDefault();
  const { errors, ...scoring } = readScoring({ weights: weightBoxes(), floor: $('w-floor').value });
  for (const id of [...CRITERIA, 'floor']) setError(`w-${id}`, errors?.[id]);
  setText('w-sum-error', errors?.sum);
  if (errors) { $(`w-${[...CRITERIA, 'floor'].find((id) => errors[id]) ?? CRITERIA[0]}`).focus(); return; }
  filled.scoring = null;
  change({ ...work(), ...scoring }, 'The score uses these weights now.');
}

// ---------- cost ----------
function fillOrder({ quantity, defectCost }) {
  const saved = JSON.stringify([quantity, defectCost]);
  if (filled.order === saved) return;
  filled.order = saved;
  $('o-quantity').value = quantity ?? '';
  $('o-defectCost').value = defectCost ?? '';
  setError('o-quantity', '');
  setError('o-defectCost', '');
}

function submitOrder(event) {
  event.preventDefault();
  const { errors, ...order } = readOrder({ quantity: $('o-quantity').value, defectCost: $('o-defectCost').value });
  for (const key of ['quantity', 'defectCost']) setError(`o-${key}`, errors?.[key]);
  if (errors) { $(`o-${Object.keys(errors)[0]}`).focus(); return; }
  filled.order = null;
  change({ ...work(), ...order }, 'The cost uses this order now.');
}

function showCost() {
  const current = work();
  const { quantity, defectCost } = current;
  fillOrder(current);
  const ready = quantity !== null && defectCost !== null;
  const { list: costs, unknown } = ready ? landedCosts(current.suppliers, current) : { list: [], unknown: [] };
  $('costs-card').hidden = !costs.length;
  $('both-card').hidden = costs.length < 2;
  if ($('print-cost')) $('print-cost').hidden = !costs.length;
  if (!costs.length) {
    $('cost-answer').textContent = !current.suppliers.length ? 'No suppliers yet.' : ready ? 'No cost to show yet.' : 'Type the quantity and what one defect costs you.';
    $('cost-note').textContent = !current.suppliers.length ? 'Add the first one under Suppliers.' : ready ? 'The landed cost needs a defect rate for each supplier. Add it under Suppliers.' : 'Then this shows what each supplier costs in total, not just per unit.';
    return;
  }
  const [low] = costs;
  const ties = costs.filter((r) => r.more < 0.005).map((r) => r.supplier.name);
  const units = plural(quantity, 'unit');
  $('cost-answer').textContent = costs.length === 1 ? `${low.supplier.name} costs ${total(low.total)} for ${units}.` : ties.length > 1 ? `${some(ties)} cost the same: ${total(low.total)} for ${units}.` : `${low.supplier.name} costs the least in total: ${total(low.total)} for ${units}.`;
  const cheap = costs.reduce((a, b) => (b.supplier.price < a.supplier.price ? b : a));
  $('cost-note').textContent = costs.length < 2 ? '' : cheap.supplier.price < Math.min(...costs.filter((r) => ties.includes(r.supplier.name)).map((r) => r.supplier.price)) ? `${cheap.supplier.name} has the lowest unit price, ${each(cheap.supplier.price)}, but costs ${total(cheap.more)} more once freight, other cost and defects are in.` : `${ties[0]} also has the lowest unit price.`;
  bars('costs', ['Supplier', 'Total'], costs.map((r) => ({
    name: r.supplier.name,
    notes: [
      `${each(r.unit)} per unit`,
      `price ${each(r.supplier.price)}, freight ${each(r.supplier.freight)}${r.supplier.other ? `, other ${each(r.supplier.other)}` : ''}, defects ${each(r.parts.defects / quantity)}`,
      `${number(r.bad)} defects expected`,
    ],
    width: low.total ? r.total / costs.at(-1).total : 0,
    value: total(r.total),
    extra: r.more >= 0.005 ? `+${total(r.more)}` : '',
  })));
  const without = costs.filter((r) => r.supplier.other === null).map((r) => r.supplier.name);
  $('costs-hint').textContent = [
    without.length && `No duty, tariff or insurance is typed for ${some(without)}, so it counts as 0.`,
    unknown.length && `Not shown, because the defect rate is missing: ${some(unknown.map((s) => s.name))}.`,
  ].filter(Boolean).join(' ');
  if (costs.length > 1) showBoth(current, costs, ties);
}

/** The best score beside the lowest cost: what the difference costs, and what it buys. */
function showBoth(current, costs, ties) {
  const { ranked } = rank(current.suppliers, current);
  const first = winners(ranked);
  const both = first.filter((name) => ties.includes(name));
  const line = (...parts) => element('p', {}, ...parts);
  if (ranked.length < 2) return $('both').replaceChildren(line('Fewer than two suppliers have a score. See Score.'));
  if (both.length) return $('both').replaceChildren(line(strong(both[0]), ` has both: the best score, ${score(ranked[0].total)}, and the lowest total landed cost.`));
  const a = costs.find((r) => r.supplier.name === first[0]);
  const [b] = costs;
  if (!a) return $('both').replaceChildren(line(strong(first[0]), ' has the best score, but no defect rate, so its cost isn’t known.'));
  const [x, y] = [a.supplier, b.supplier];
  const gains = [];
  const losses = [];
  const compare = (gap, words) => { if (Math.abs(gap) > 1e-9) (gap > 0 ? gains : losses).push(words(Math.abs(gap), gap > 0)); };
  if (x.otd !== null && y.otd !== null) compare(x.otd - y.otd, (n, good) => `${number(n)} more ${good ? 'on-time' : 'late'} deliveries in 100`);
  compare(b.bad - a.bad, (n, good) => `${number(n)} ${good ? 'fewer' : 'more'} defects`);
  if (x.lead !== null && y.lead !== null) compare(y.lead - x.lead, (n, good) => `a lead time ${plural(n, 'day')} ${good ? 'shorter' : 'longer'}`);
  const even = evenDefectCost(x, y);
  $('both').replaceChildren(
    line(strong(x.name), ` has the best score, ${score(ranked[0].total)}. `, strong(y.name), ` has the lowest total landed cost, ${total(b.total)}.`),
    line(`${x.name} costs ${total(a.more)} more. That is ${each(a.unit - b.unit)} per unit, or ${number((a.more / b.total) * 100)}%.`),
    ...(gains.length ? [line(`For that you get ${list(gains)}.`)] : []),
    ...(losses.length ? [line(`You also get ${list(losses)}.`)] : []),
    ...(even === null ? [] : [line(`${x.name} would be the cheaper of the two if one defect cost you ${defectPercent(x) < defectPercent(y) ? 'more' : 'less'} than ${each(Number(even.toFixed(2)))}. You typed ${each(current.defectCost)}.`)]),
  );
}

// ---------- suppliers ----------
function showSuppliers() {
  const { suppliers } = work();
  const out = suppliers.filter((s) => !s.included).length;
  $('suppliers-answer').textContent = suppliers.length ? `${plural(suppliers.length, 'supplier')}${out ? `, ${out} left out` : ''}.` : 'No suppliers yet.';
  $('suppliers').hidden = !suppliers.length;
  $('suppliers').replaceChildren(...suppliers.map((s) => element('li', {},
    element('span', { className: 'what' }, strong(s.name), ...(s.included ? [] : [' ', element('span', { className: 'chip', textContent: 'Left out' })]),
      small([`${each(s.price)} + ${each(s.freight)} freight${s.other ? ` + ${each(s.other)} other` : ''}`, s.otd === null ? 'no on-time percent' : typedFor.delivery(s), defects(s), s.lead === null ? 'no lead time' : typedFor.lead(s)].join(' · ')),
      ...(s.notes ? [element('small', { className: 'notes', textContent: s.notes })] : [])),
    element('span', { className: 'row-actions' }, link(s.included ? 'Leave out' : 'Put back', s.name, () => include(s, !s.included)), link('Edit', s.name, () => openForm(s))))));
}

function include(supplier, included) {
  const { work: next, errors } = saveSupplier(work(), { ...supplier, included }, supplier);
  if (errors) return say(Object.values(errors)[0]);
  change(next, included ? `${supplier.name} is back in.` : `${supplier.name} is left out.`);
  $(`tab-${tab}`).focus();
}

// ---------- the form ----------
const idOf = (key) => `f-${key}`;

function control(field, value) {
  const id = idOf(field.key);
  if (field.type === 'yes') return element('input', { id, type: 'checkbox', checked: value !== false });
  if (field.type === 'unit') return Object.assign(element('select', { id }, ...Object.entries(UNITS).map(([unit, textContent]) => element('option', { value: unit, textContent }))), { value: value ?? 'percent' });
  const node = field.type === 'area' ? element('textarea', { id, rows: 3 }) : element('input', { id, type: 'text' });
  if (field.type === 'number') node.inputMode = 'decimal';
  if (field.max) node.maxLength = field.max;
  node.setAttribute('autocomplete', 'off');
  node.value = value === null || value === undefined ? '' : String(value);
  return node;
}

function fieldNode(field, value) {
  const id = idOf(field.key);
  const input = control(field, value);
  const name = `${field.label}${field.required || ['yes', 'unit'].includes(field.type) ? '' : ' (optional)'}`;
  const hint = field.key === 'defects' ? ' ' : field.hint;
  input.setAttribute('aria-describedby', `${hint ? `${id}-hint ` : ''}${id}-error`);
  input.addEventListener('input', () => setError(id, ''));
  return element('div', { className: `field${field.wide || field.type === 'area' ? ' wide' : ''}`, id: `${id}-row` },
    ...(field.type === 'yes' ? [element('label', { className: 'check' }, input, element('span', { textContent: name }))] : [element('label', { htmlFor: id, textContent: name }), input]),
    ...(hint ? [element('p', { className: 'hint', id: `${id}-hint`, textContent: hint })] : []),
    element('p', { className: 'error', id: `${id}-error`, hidden: true }));
}

/** Opens the form for a new supplier, or for `editing`. `typed` goes in place of the saved values. */
function openForm(editing = null, typed = null) {
  form = { editing };
  const values = typed ?? editing ?? {};
  $('form-heading').textContent = editing ? `Change ${editing.name}` : 'New supplier';
  setText('form-full-error', '');
  $('form-delete').hidden = !editing;
  $('form-fields').replaceChildren(...FIELDS.map((field) => fieldNode(field, values[field.key])));
  for (const [id, type] of [['f-defects', 'input'], ['f-unit', 'change']]) $(id).addEventListener(type, () => { setError('f-defects', ''); showRate(); });
  showRate();
  say('');
  showPanels();
  $('form-heading').scrollIntoView?.({ block: 'start' });
  $('form-heading').focus({ preventScroll: true });
}

/** Says the typed defect rate in both units and in plain words, because a mix-up is a factor of 10,000. */
function showRate() {
  const typed = $('f-defects').value.trim().replaceAll(',', '').replace(/\s*%$/, '');
  const value = typed && Number(typed) >= 0 ? defectPercent({ defects: Number(typed), unit: $('f-unit').value }) : null;
  const both = value === null ? '' : `${rate(value)}% = ${rate(value * PPM_PER_PERCENT)} ppm`;
  $('f-defects-hint').textContent = value === null ? 'Bad parts out of all parts. Blank if you don’t know.'
    : value > 100 ? 'More than every part. Is this in the other unit?'
      : value === 0 ? 'No defects at all.'
        : `${both}, or 1 bad part in ${rate(100 / value)}.${value >= 20 ? ' That is a lot. Is it in ppm?' : value < 0.001 ? ' That is very few. Is it in percent?' : ''}`;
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
  const { work: next, value, errors } = saveSupplier(work(), typedValues(), form.editing);
  showErrors(errors);
  if (errors) return;
  closeForm();
  change(next, `Saved ${value.name}.`);
  $(`tab-${tab}`).focus();
}

function deleteSupplier() {
  const { editing } = form;
  closeForm();
  change(removeSupplier(work(), editing), `Deleted ${editing.name}.`);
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
const today = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-'); };
// The byte order mark makes Excel read accented letters correctly.
const saveCsv = async () => say(await deliver(`${example ? 'example-' : ''}suppliers-${today()}.csv`, `\uFEFF${workToCsv(work())}`, 'text/csv'));

/** Hands the text of a chosen file to `use`. Any error leaves everything as it was. */
async function readFile(event, use) {
  const [file] = event.target.files;
  event.target.value = '';
  if (!file) return;
  try {
    if (file.size > MAX_FILE) throw new Error('That file is too large.');
    use(await file.text());
  } catch (error) {
    say(`${error.message} Nothing was changed.`);
  }
}

/** Suppliers go into the person's own comparison, never into the example. */
function useSuppliers(text) {
  const { rows, settings } = workFromCsv(text);
  const { work: next, added, changed, errors } = mergeSuppliers(own, rows, settings);
  if (errors) throw new Error(`${errors.slice(0, 3).join(' ')}${errors.length > 3 ? ` And ${errors.length - 3} more.` : ''}`);
  const before = { own, example };
  example = null;
  own = next;
  save();
  say(`Read the file: ${number(added)} added, ${number(changed)} replaced.${before.example ? ' The example is closed.' : ''}`, before);
  render();
}

function useOnTime(text) {
  const { work: next, updated, unknown, waiting } = applyOnTime(work(), onTimeFromCsv(text));
  const rest = [unknown.length && `Not on this list: ${some(unknown.map((r) => r.supplier))}.`, waiting.length && `No delivery that counts yet: ${some(waiting.map((r) => r.supplier))}.`].filter(Boolean).join(' ');
  if (!updated.length) throw new Error(`No supplier in that file can be used here. ${rest}`);
  change(next, `On-time delivery filled in: ${updated.slice(0, 5).map((r) => `${r.supplier} ${number((r.onTime / r.counted) * 100)}% (${r.onTime} of ${r.counted})`).join(', ')}${updated.length > 5 ? ` and ${updated.length - 5} more` : ''}. A percent from a few deliveries says little.${rest ? ` ${rest}` : ''}`);
}

// ---------- start ----------
function showSetup() {
  $('name').value = work().name;
  setError('name', '');
  $('where').textContent = example ? 'The example isn’t saved. Starting your own, or reading a CSV file of suppliers, closes it.' : store.about;
  $('see-example').hidden = !!example;
}

function render() {
  $('example-note').hidden = !example;
  $('leave-example').textContent = isBlank(own) ? 'Start my own' : 'Back to my work';
  ({ score: showScore, cost: showCost, suppliers: showSuppliers, setup: showSetup })[tab]();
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
  if (isBlank(own)) example = exampleWork();
  $('weights-fields').replaceChildren(...CRITERIA.map((c) => {
    const input = element('input', { id: `w-${c}`, type: 'text', inputMode: 'decimal' });
    input.setAttribute('autocomplete', 'off');
    input.setAttribute('aria-describedby', `w-${c}-error weights-sum`);
    input.addEventListener('input', () => { setError(`w-${c}`, ''); setText('w-sum-error', ''); showSum(); });
    return element('div', { className: 'field' }, element('label', { htmlFor: `w-${c}`, textContent: WEIGHTS[c] }), input, element('p', { className: 'error', id: `w-${c}-error`, hidden: true }));
  }));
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
  $('leave-example').addEventListener('click', () => { showExample(false); openTab(isBlank(own) ? 'setup' : 'score', true); });
  $('see-example').addEventListener('click', () => { showExample(true); openTab('score', true); });
  $('undo').addEventListener('click', takeBack);
  for (const button of document.querySelectorAll('button.print')) button.addEventListener('click', printPage);

  $('weights-form').addEventListener('submit', submitScoring);
  $('order-form').addEventListener('submit', submitOrder);
  $('add-supplier').addEventListener('click', () => openForm());
  $('form').addEventListener('submit', submitForm);
  $('form-cancel').addEventListener('click', () => openTab(tab, true));
  $('form-delete').addEventListener('click', deleteSupplier);
  $('save-csv').addEventListener('click', saveCsv);
  $('read-csv').addEventListener('change', (event) => readFile(event, useSuppliers));
  $('read-track').addEventListener('change', (event) => readFile(event, useOnTime));
  $('name-form').addEventListener('submit', (event) => {
    event.preventDefault();
    const { value, error } = readName($('name').value);
    setError('name', error);
    if (!error) change({ ...work(), name: value }, value ? `The comparison is called ${value}.` : 'The name was removed.');
  });
  twice('delete-all', 'Tap again to delete everything', () => change(emptyWork(), 'Deleted everything.'));

  store.onOtherTab((text) => { try { own = fromSaved(text); if (!example && !form) { say(''); render(); } } catch { /* keep what is here */ } });
  // Paper is light, whatever the screen is.
  for (const [event, light] of [['beforeprint', true], ['afterprint', false]]) window.addEventListener(event, () => document.documentElement.classList.toggle('paper', light));
  openTab('score');
}

start();
