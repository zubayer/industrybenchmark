import assert from 'node:assert/strict';
import { test } from 'node:test';
import { onTimeFromCsv, parse, workFromCsv, workToCsv } from '../js/csv.js';
import { LIMITS, applyOnTime, emptyWork, fromSaved, mergeSuppliers, readNumber, readOrder, readScoring, readSupplier, removeSupplier, saveSupplier, toSaved, weightGap } from '../js/model.js';
import { exampleWork } from '../js/sample.js';

const typed = (fields) => ({ name: 'Acme', price: '10', freight: '0', other: '', otd: '95', defects: '1', unit: 'percent', lead: '14', included: true, notes: '', ...fields });
const errorsOf = (fields) => readSupplier(typed(fields)).errors;

test('a supplier is read from what a person types', () => {
  assert.deepEqual(readSupplier(typed({ name: '  Acme   Bolts ', price: '$1,200.50', otd: '95%', defects: '5,000', unit: 'ppm', lead: '', notes: 'a\r\nb ' })).value,
    { name: 'Acme Bolts', price: 1200.5, freight: 0, other: null, otd: 95, lead: null, defects: 5000, unit: 'ppm', included: true, notes: 'a\nb' });
});

test('bad entries get a message, never a wrong number', () => {
  for (const price of ['', '0', '-1', 'ten', '1.2.3', '1e3', 'NaN', 'Infinity', '1,20']) assert.ok(errorsOf({ price }).price, price);
  assert.equal(errorsOf({ price: '' }).price, 'Unit price, dollars is blank.');
  assert.ok(errorsOf({ freight: '' }).freight);
  assert.ok(errorsOf({ name: ' ' }).name);
  assert.ok(errorsOf({ name: 'x'.repeat(81) }).name);
  assert.ok(errorsOf({ otd: '101' }).otd);
  assert.ok(errorsOf({ lead: '0' }).lead);
  assert.equal(readSupplier(typed({ otd: '0', defects: '0', lead: '0.5' })).errors, undefined);
  assert.equal(readNumber('x', '0.0000001', { above: 0 }).error, 'x must be above 0.');
});

test('mix-ups of units are caught: 0.95 for 95%, more than 100 percent defects, and a rate without a unit', () => {
  assert.match(errorsOf({ otd: '0.95' }).otd, /Type 95 for 95%/);
  assert.match(errorsOf({ defects: '5000' }).defects, /parts per million/);
  assert.equal(errorsOf({ defects: '5000', unit: 'ppm' }), undefined);
  assert.ok(errorsOf({ defects: '1000001', unit: 'ppm' }).defects);
  assert.match(errorsOf({ unit: '' }).unit, /factor of 10,000/);
  assert.equal(readSupplier(typed({ defects: '', unit: '' })).value.unit, 'percent');
  assert.ok(errorsOf({ unit: 'per thousand' }).unit);
});

test('weights must add up to 100, and the message says how far off they are', () => {
  const read = (delivery, quality, price, lead, floor = '0.1') => readScoring({ weights: { delivery, quality, price, lead }, floor });
  assert.deepEqual(read('40', '40', '20', ''), { weights: { delivery: 40, quality: 40, price: 20, lead: 0 }, floor: 0.1 });
  assert.equal(read('40', '40', '15', '').errors.sum, 'The weights add up to 95. They must add up to 100, so add 5.');
  assert.equal(read('40', '40', '20.5', '').errors.sum, 'The weights add up to 100.5. They must add up to 100, so take off 0.5.');
  assert.equal(read('33.3', '33.3', '33.4', '0').errors, undefined);
  assert.ok(read('-10', '50', '60', '').errors.delivery);
  assert.ok(read('', '', '', '').errors.sum);
  for (const floor of ['0', '', 'x', '11']) assert.ok(read('100', '', '', '', floor).errors.floor, floor);
  assert.equal(weightGap({ delivery: '40', quality: '', price: '20', lead: '' }), 40);
  assert.equal(weightGap({ delivery: 'x', quality: '', price: '', lead: '' }), null);
});

test('the order: blank is allowed, 0 units and text are not', () => {
  assert.deepEqual(readOrder({ quantity: '', defectCost: '' }), { quantity: null, defectCost: null });
  assert.deepEqual(readOrder({ quantity: '1,000', defectCost: '$0' }), { quantity: 1000, defectCost: 0 });
  assert.deepEqual(Object.keys(readOrder({ quantity: '0', defectCost: '-1' }).errors), ['quantity', 'defectCost']);
});

test('suppliers are added, changed, renamed and removed, and a name is used once', () => {
  let { work } = saveSupplier(emptyWork(), typed({}));
  assert.equal(saveSupplier(work, typed({ name: 'ACME' })).errors.name, 'ACME is already here.');
  ({ work } = saveSupplier(work, typed({ name: 'Bolt' })));
  const [acme] = work.suppliers;
  ({ work } = saveSupplier(work, typed({ name: 'acme', price: '12' }), acme));
  assert.deepEqual(work.suppliers.map((s) => [s.name, s.price]), [['acme', 12], ['Bolt', 10]]);
  assert.ok(saveSupplier(work, typed({ name: 'bolt' }), work.suppliers[0]).errors.name);
  assert.ok(saveSupplier(work, typed({}), acme).errors.full);
  assert.deepEqual(removeSupplier(work, work.suppliers[0]).suppliers.map((s) => s.name), ['Bolt']);
  const full = { ...work, suppliers: Array.from({ length: LIMITS.suppliers }, (_, i) => readSupplier(typed({ name: `S${i}` })).value) };
  assert.ok(saveSupplier(full, typed({})).errors.full);
});

test('saved work comes back the same, and damaged work is refused', () => {
  assert.deepEqual(fromSaved(toSaved(exampleWork())), exampleWork());
  assert.deepEqual(fromSaved(toSaved(emptyWork())), emptyWork());
  const broken = (change) => { const saved = JSON.parse(toSaved(exampleWork())); change(saved); return () => fromSaved(JSON.stringify(saved)); };
  assert.throws(() => fromSaved('{"a'), /not complete/);
  for (const change of [(s) => { s.app = 'x'; }, (s) => { s.version = 2; }, (s) => { s.weights.price = 21; }, (s) => { s.quantity = -1; }, (s) => { s.suppliers[0].price = null; }, (s) => { s.suppliers[1].name = 'supplier s1'; }, (s) => { delete s.weights; }]) assert.throws(broken(change));
});

test('CSV: the whole comparison comes back unchanged, with weights, order and awkward text', () => {
  const work = exampleWork();
  work.suppliers[0] = { ...work.suppliers[0], name: '=Bolts, "A" & Co', notes: 'one\ntwo; -three\'', other: 0.75, otd: null, defects: null, lead: null };
  work.suppliers[1].notes = '@home';
  const { rows, settings } = workFromCsv(`\uFEFF${workToCsv(work)}`);
  const { work: back, added, changed } = mergeSuppliers(emptyWork(), rows, settings);
  assert.deepEqual([{ ...back, name: work.name }, added, changed], [work, 4, 0]);
  assert.match(workToCsv(work), /'=Bolts/);
  // Without a rate there is no unit either, so a rate added in the spreadsheet can't get the wrong one.
  assert.equal(rows[0].raw.unit, '');
});

test('CSV: the calculated columns hold what the page shows', () => {
  const [head, ...rows] = parse(workToCsv(exampleWork())).map((r) => r.cells);
  const column = (name) => rows.map((r) => r[head.indexOf(name)]);
  assert.deepEqual(column('rank'), ['2', '1', '3', '']);
  assert.deepEqual(column('score'), ['76.77551', '96.734694', '66.363636', '']);
  assert.deepEqual(column('defect_percent'), ['1', '0.5', '2', '0']);
  assert.deepEqual(column('total_landed_cost'), ['10400', '10700', '11400', '']);
  assert.deepEqual(parse(workToCsv({ ...exampleWork(), quantity: null }))[1].cells[head.indexOf('total_landed_cost')], '');
});

test('CSV: a short file from a spreadsheet, with other separators, and what it leaves out stays', () => {
  const read = (text, work = exampleWork()) => { const { rows, settings } = workFromCsv(text); return mergeSuppliers(work, rows, settings); };
  const { work, added, changed } = read('Unit Price;Supplier;Freight per unit\n8,5;x;0'.replace('8,5', '8.5') + '\n12;SUPPLIER S1;1');
  assert.deepEqual([added, changed], [1, 1]);
  assert.deepEqual(work.weights, exampleWork().weights);
  assert.deepEqual([work.suppliers[0].name, work.suppliers[0].price, work.suppliers[0].otd], ['SUPPLIER S1', 12, 95]);
  assert.equal(work.suppliers.at(-1).otd, null);
  // A new rate never takes over the old unit.
  assert.match(read('supplier,unit_price,freight_per_unit,defects\nSupplier S2,9,0,0.4').errors[0], /^Row 2: Say whether/);
  assert.match(read('supplier,unit_price,freight_per_unit\na,1,0\nA,2,0').errors[0], /twice/);
  assert.match(read('supplier,unit_price,freight_per_unit\na,1,0\nb,,0').errors[0], /^Row 3: Unit price/);
  assert.match(read('supplier,unit_price,freight_per_unit,weight_price\na,1,0,30').errors[0], /add up to 110/);
  assert.throws(() => read('supplier,unit_price,freight_per_unit,order_quantity\na,1,0,30\nb,1,0,31'), /same value in every row/);
  assert.throws(() => read('supplier,price\na,1'), /unit_price or freight_per_unit/);
  assert.throws(() => read('supplier,unit_price,freight_per_unit'), /no rows/);
  assert.throws(() => read('supplier,unit_price,freight_per_unit\n"a,1,0'), /never closed/);
  assert.throws(() => read('supplier\n\uFFFD'), /can’t be read/);
  assert.throws(() => read('po_number,supplier,on_time\n1,a,yes'), /file of deliveries/);
});

test('on-time results from Delivery and Material Tracker: yes rows over rows that count', () => {
  const file = 'po_number,line,supplier,on_time\r\n1,1,supplier s1,yes\r\n1,2,Supplier S1,no\r\n1,3,Supplier S1,yes\r\n1,4,Supplier S1,\r\n2,1,Supplier S3,\r\n3,1,Other Co,no\r\n';
  const results = onTimeFromCsv(file);
  assert.deepEqual(results[0], { supplier: 'supplier s1', onTime: 2, counted: 3 });
  const { work, updated, unknown, waiting } = applyOnTime(exampleWork(), results);
  assert.deepEqual(work.suppliers.map((s) => s.otd), [66.666667, 90, 98, 80]);
  assert.deepEqual([updated, unknown, waiting].map((list) => list.map((r) => r.supplier)), [['supplier s1'], ['Other Co'], ['Supplier S3']]);
  assert.throws(() => onTimeFromCsv('supplier\na'), /on_time/);
  assert.throws(() => onTimeFromCsv('supplier,on_time\na,maybe'), /Row 2/);
});
