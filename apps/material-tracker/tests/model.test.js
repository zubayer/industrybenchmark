import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { chaseText, suppliersToAsk } from '../js/chase.js';
import { linesFromCsv, linesToCsv, parse } from '../js/csv.js';
import { dateText } from '../js/dates.js';
import { emptyProject, fromSaved, mergeLines, nameOf, readLine, removeLine, saveLine, toSaved } from '../js/model.js';
import { exampleProject } from '../js/sample.js';
import { summarize } from '../js/track.js';

const TODAY = '2026-05-20';
const typed = { po: '4501', line: '', item: 'Pump', supplier: 'Example Cooling', quantity: '2', ordered: '2026-04-01', promised: '2026-05-10', status: 'Ordered', part: '', actual: '', owner: false, notes: '' };
const add = (project, more = {}) => saveLine(project, { ...typed, ...more }, null, TODAY);
const base = () => add(emptyProject()).project;

test('a line is numbered, added, changed and deleted', () => {
  let p = add(base(), { item: 'Valve' }).project;
  assert.deepEqual(p.lines.map(nameOf), ['4501-1', '4501-2']);
  p = add(p, { line: '10' }).project;
  assert.equal(nameOf(add(p).value), '4501-11');
  assert.match(add(p, { line: '010' }).errors.line, /4501-10 is already here/);
  assert.equal(nameOf(add(p, { po: '4600' }).value), '4600-1');
  assert.match(add(add(p, { po: 'ab', line: '1' }).project, { po: 'AB', line: '1' }).errors.line, /AB-1 is already here/, 'capitals make no difference');
  const [first, second] = p.lines;
  p = saveLine(p, { ...first, quantity: '1,200' }, first, TODAY).project;
  assert.equal(p.lines[0].quantity, 1200);
  assert.match(saveLine(p, { ...first, line: 2 }, first, TODAY).errors.line, /4501-2 is already here/);
  assert.deepEqual(removeLine(p, second).lines.map(nameOf), ['4501-1', '4501-10']);
  assert.match(saveLine(removeLine(p, second), second, second, TODAY).errors.full, /no longer here/);
});

test('blank, negative and wrong values get a friendly message', () => {
  assert.deepEqual(Object.keys(readLine({}).errors), ['po', 'item', 'supplier', 'quantity', 'status']);
  for (const quantity of ['0', '-3', 'ten', '1e3', 'NaN', '1,2', '2000000000']) assert.match(add(emptyProject(), { quantity }).errors.quantity, /number above 0/, quantity);
  assert.equal(add(emptyProject(), { quantity: '2.5' }).value.quantity, 2.5);
  for (const line of ['0', '-1', '1.5', 'a']) assert.match(add(emptyProject(), { line }).errors.line, /whole number/);
  assert.match(add(emptyProject(), { promised: '2026-02-30' }).errors.promised, /isn’t a date/);
  assert.match(add(emptyProject(), { promised: '2026-03-31' }).errors.promised, /before the order date/);
  assert.match(add(emptyProject(), { status: 'Lost' }).errors.status, /Ordered, Shipped, Partial, Received/);
  assert.match(add(emptyProject(), { item: 'x'.repeat(161) }).errors.item, /at most 160/);
  assert.match(add(emptyProject(), { owner: 'maybe' }).errors.owner, /yes or no/);
});

test('status, arrival date and partial quantity have to fit together', () => {
  const wrong = (more) => add(emptyProject(), more).errors;
  assert.match(wrong({ status: 'Received' }).actual, /day it arrived/);
  assert.match(wrong({ status: 'Received', actual: '2026-05-21' }).actual, /future/);
  assert.match(wrong({ status: 'Received', actual: '2026-03-01' }).actual, /before the order date/);
  assert.match(wrong({ status: 'Received', actual: TODAY, part: '1' }).part, /1 of 2/);
  assert.match(wrong({ status: 'Partial', actual: TODAY }).actual, /the last of it arrives/);
  assert.match(wrong({ status: 'Partial', part: '2' }).part, /status is Received/);
  assert.match(wrong({ status: 'Shipped', part: '1' }).part, /status is Partial/);
  assert.equal(add(emptyProject(), { status: 'Partial', part: '1' }).value.part, 1);
  assert.equal(add(emptyProject(), { status: 'Partial' }).value.part, null, 'nobody has to count');
  assert.equal(add(emptyProject(), { status: 'Received', actual: TODAY, part: '2' }).value.part, null);
});

test('CSV: every field comes back, also awkward text', () => {
  const notes = 'He said "soon", then nothing;\nwait\ttwo days';
  let { project } = add(exampleProject(TODAY), { po: '=1+1', item: '-5 °C sensor, "small"', supplier: '+Fön', notes, owner: true, status: 'Partial', part: '0.5' });
  project = add(project, { po: "'9", ordered: '', promised: '', status: 'Received', actual: TODAY }).project;
  const text = linesToCsv(project.lines, TODAY);
  const back = mergeLines(emptyProject(), linesFromCsv(`\uFEFF${text}`), TODAY);
  assert.equal(back.errors, undefined);
  assert.deepEqual(back.project.lines, project.lines);
  assert.ok(text.includes("'=1+1"), 'a spreadsheet must not run it');
  const again = mergeLines(project, linesFromCsv(text), TODAY);
  assert.deepEqual([again.added, again.changed, again.project.lines], [0, 17, project.lines]);
});

test('CSV: the columns, and what is worked out in them', () => {
  const [head, ...rows] = parse(linesToCsv(exampleProject(TODAY).lines, TODAY)).map((r) => r.cells);
  assert.deepEqual(head, ['po_number', 'line', 'item', 'supplier', 'quantity', 'quantity_received', 'order_date', 'promised_date', 'actual_date', 'status', 'owner_furnished', 'notes', 'days_late', 'on_time']);
  const last = (po, line) => rows.find((r) => r[0] === po && r[1] === line).slice(-2);
  assert.deepEqual([last('4501', '1'), last('4501', '2'), last('4502', '1'), last('4502', '3'), last('4505', '2')], [['12', 'no'], ['5', 'no'], ['0', 'yes'], ['0', ''], ['', '']]);
  // On-time percent can be taken from the last column alone. Supplier Scorecard can use that.
  const marks = rows.map((r) => r.at(-1)).filter(Boolean);
  assert.equal(marks.filter((m) => m === 'yes').length / marks.length, summarize(exampleProject(TODAY).lines, TODAY).share);
});

test('CSV: files edited in a spreadsheet', () => {
  const p = add(base(), { status: 'Partial', part: '1' }).project;
  const read = (text, project = p) => mergeLines(project, linesFromCsv(text), TODAY);
  const head = 'Supplier;PO Number;Line;Item;Quantity;Promised Date;Actual-Date;Status;Colour';
  const r = read(`${head}\nExample Cooling;4501;1;Pump;2;5/10/2026;5/12/2026;received;red\nNew One;4501;;Fan;1,200;;;Ordered;\n`);
  assert.deepEqual([r.added, r.changed, r.project.lines.map(nameOf)], [1, 1, ['4501-1', '4501-2', '4501-3']]);
  assert.deepEqual([r.project.lines[0].actual, r.project.lines[0].ordered, r.project.lines[2].quantity], ['2026-05-12', '2026-04-01', 1200], 'a column that is not in the file keeps its value');
  // The part that was here no longer matters once everything is.
  assert.equal(read(`${head}\nExample Cooling;4501;2;Pump;2;;2026-05-12;Received;`).project.lines[1].part, null);
  assert.match(read(`${head}\nA;1;1;x;0;;;Ordered;\nA;1;2;x;-1;;;Ordered;`).errors.join(' '), /^Row 2: .*above 0.* Row 3: /);
  assert.match(read(`${head}\nA;1;1;x;1;;;Ordered;\nA;1;1;y;1;;;Ordered;`).errors[0], /Row 3: 1-1 is in the file twice/);
  assert.throws(() => read('item,supplier\nx,y'), /no column called po_number or quantity or promised_date or status/);
  assert.throws(() => read('po_number'), /no rows/);
  assert.throws(() => read('a,b\n"x,y'), /never closed/);
  assert.throws(() => read('a,b\nF\uFFFDn,1'), /CSV UTF-8/);
  const many = Array.from({ length: 2001 }, () => 'A;1;;x;1;;;Ordered;').join('\n');
  assert.match(read(`${head}\n${many}`, emptyProject()).errors[0], /at most 2,000/);
});

test('saved work comes back, and damaged work is refused', () => {
  const p = exampleProject(TODAY);
  assert.deepEqual(fromSaved(toSaved(p)), p);
  for (const text of ['{', 'null', '{"app":"other","version":1,"lines":[]}', toSaved(p).replace('"version":1', '"version":2'), toSaved(p).replace('"quantity":150', '"quantity":-1'), toSaved({ ...p, lines: [p.lines[0], p.lines[0]] })]) assert.throws(() => fromSaved(text), Error);
});

test('the text for a supplier holds only its own open lines, and no notes', () => {
  const { lines } = exampleProject(TODAY);
  assert.deepEqual(suppliersToAsk(lines, TODAY), ['Example Cable', 'Example Controls', 'Example Cooling', 'Example Steel', 'Example Switchgear']);
  assert.equal(chaseText(lines, 'example cable', TODAY), [
    'Open deliveries: example cable', 'As of Wed, May 20, 2026', '', 'OVERDUE',
    '- PO 4503, line 1: Copper cable 500 kcmil, reel, quantity 12 (8 here so far), promised Sun, May 17, 2026, 3 days late, partial', '',
    'Please confirm the delivery date of each line.', '',
  ].join('\n'));
  const controls = chaseText(lines, 'Example Controls', TODAY);
  assert.match(controls, /DUE BY TUE, MAY 26, 2026\n- PO 4505, line 1/);
  assert.match(controls, /NO PROMISED DATE\n- PO 4505, line 2: .*date needed, ordered, owner-furnished/);
  assert.doesNotMatch(controls, /Backup battery|not given|Switchgear|Cooling/);
  const all = chaseText(lines, '', TODAY);
  assert.match(all, /Example Switchgear/);
  assert.doesNotMatch(all, /crane|Please confirm/);
  assert.equal(chaseText([], '', TODAY), '');
});

test('the example is valid, and reads the same on any day', () => {
  for (const today of ['2026-01-05', '2028-02-29', '2026-12-31']) {
    const { lines } = exampleProject(today);
    for (const line of lines) assert.deepEqual(readLine(line, today).value, line);
    const r = summarize(lines, today);
    assert.deepEqual([r.onTime, r.counted, r.overdue], [5, 9, 2]);
  }
});

test('today is the day on the person’s own calendar', () => {
  const code = `import('${new URL('../js/dates.js', import.meta.url)}').then((d) => console.log(d.dateText(new Date('2026-05-21T03:30:00Z'))))`;
  const at = (TZ) => execFileSync(process.execPath, ['-e', code], { env: { ...process.env, TZ } }).toString().trim();
  assert.deepEqual(['America/Chicago', 'Asia/Dhaka', 'Pacific/Kiritimati'].map(at), ['2026-05-20', '2026-05-21', '2026-05-21']);
  assert.equal(dateText(new Date(2026, 0, 5)), '2026-01-05');
});
