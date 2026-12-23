import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { mergeTable, parseCsv, positionsToCsv, tableFromCsv, toCsv, tripsToCsv } from '../js/csv.js';
import { axisSteps } from '../js/draw.js';
import { distanceMatrix, score, swapSearch } from '../js/flow.js';
import { addDepartment, readNumber, readPlan, readTrips, removeDepartment, sharedSpots } from '../js/model.js';
import { EXAMPLES } from '../js/sample.js';

const { shop, small } = EXAMPLES;
const department = (name, x, y) => ({ name, Ax: x, Ay: y, Bx: x, By: y });

test('numbers', () => {
  assert.deepEqual(['12', ' 0.5 ', '.5', '-3', '\u22123', '0'].map(readNumber), [12, 0.5, 0.5, -3, -3, 0]);
  for (const text of ['', ' ', 'abc', '1,5', '1e3', '1 2', '--1', 'Infinity', undefined]) assert.ok(Number.isNaN(readNumber(text)));
});

test('a blank trip count is zero, and bad ones get a message instead of NaN', () => {
  assert.deepEqual(readTrips(' '), { value: 0, message: '' });
  assert.deepEqual(readTrips('7'), { value: 7, message: '' });
  for (const [text, message] of [['-1', /negative/], ['ten', /number/], ['1e9', /number/], ['99999999', /too large/]]) {
    assert.match(readTrips(text).message, message);
    assert.equal(readTrips(text).value, 0);
  }
});

test('problems name the department, field and layout', () => {
  const read = readPlan({
    departments: [department('Stores', '0', '0'), { ...department('stores ', '', '5'), Bx: 'x' }, department(' ', '1', '99999999')],
    trips: [['', '-2', ''], ['', '', '3'], ['', '', '']],
  });
  assert.deepEqual(read.problems.map((p) => [p.department ?? p.from, p.field ?? p.to]), [[1, 'name'], [2, 'name'], [1, 'Ax'], [2, 'Ay'], [1, 'Bx'], [2, 'By'], [0, 1]]);
  assert.equal(read.blanks, 4);
  assert.ok(read.flows.flat().every(Number.isFinite));
});

test('adding a department adds a row and a column, and a free point in both layouts', () => {
  const next = addDepartment(shop, 'Offices');
  assert.equal(next.departments.length, 9);
  assert.ok(next.trips.length === 9 && next.trips.every((cells) => cells.length === 9));
  assert.deepEqual(next.trips.slice(0, 8).map((cells) => cells.slice(0, 8)), shop.trips);
  assert.deepEqual(sharedSpots(readPlan(next).spots.A), []);
  assert.deepEqual(readPlan(next).problems, []);
  assert.deepEqual(removeDepartment(next, 8), { departments: shop.departments, trips: shop.trips });
  let grown = { departments: [], trips: [] };
  for (let i = 0; i < 12; i++) grown = addDepartment(grown, `D${i}`);
  assert.deepEqual(sharedSpots(readPlan(grown).spots.B), []);
});

test('removing a department takes out its own row and column', () => {
  const next = removeDepartment(shop, 1);
  assert.equal(next.departments[1].name, 'Drilling');
  assert.equal(next.trips[0][4], '22'); // Stores to Assembly
  assert.equal(next.trips.flat().filter(Boolean).length, shop.trips.flat().filter(Boolean).length - 3);
});

test('both tables survive saving and loading, also with awkward names', () => {
  const awkward = structuredClone(shop);
  awkward.departments[0].name = '=SUM(A1), "x"';
  awkward.departments[1].name = 'Zuschnitt für\nGroßteile';
  awkward.departments[2].Ax = '-12.5';
  for (const plan of [shop, small, awkward]) {
    const trips = tableFromCsv(`\uFEFF${tripsToCsv(plan)}`);
    assert.deepEqual(trips.trips, plan.trips);
    const { added, removed, ...merged } = mergeTable(plan, trips);
    assert.deepEqual([added, removed], [0, 0]);
    assert.deepEqual(merged, { departments: plan.departments, trips: plan.trips });
    const positions = mergeTable({ departments: [], trips: [] }, tableFromCsv(positionsToCsv(plan)));
    assert.deepEqual(positions.departments, plan.departments);
    assert.deepEqual(mergeTable(positions, trips).trips, plan.trips);
  }
  assert.match(positionsToCsv(awkward), /'=SUM/); // spreadsheets must not run it
  assert.match(positionsToCsv(awkward), /,-12\.5,/);
});

test('a chart can come from a spreadsheet, in another order, with new and missing departments', () => {
  const table = tableFromCsv('\tPacking\tStores\r\nStores\t10\t9\r\npacking\t\t5\r\n');
  assert.deepEqual(table, { names: ['Stores', 'packing'], trips: [['', '10'], ['5', '']] }); // the diagonal is dropped
  const merged = mergeTable(shop, tableFromCsv('from,Stores,Laser\nStores,,8\nLaser,2,'));
  assert.deepEqual([merged.added, merged.removed], [1, 7]);
  assert.equal(merged.departments[0].Ax, '20');
  assert.deepEqual(readPlan(merged).problems, []);
  assert.deepEqual(sharedSpots(readPlan(merged).spots.A), []);
});

test('positions: one layout is enough, and trips stay', () => {
  const { positions } = tableFromCsv('name,X,Y\nStores,1,2\nPacking,3,4');
  assert.deepEqual(positions[1], { Ax: '3', Ay: '4', Bx: '3', By: '4' });
  assert.deepEqual(mergeTable(shop, tableFromCsv('name,X,Y\nStores,1,2\nPacking,3,4')).trips, [['', '10'], ['5', '']]);
});

test('unusable tables get a plain message', () => {
  for (const [text, message] of [['  ', /nothing in it/], ['a,b', /no departments/], ['x,A,B\nA,,1', /"B" is only in one/], ['x,A\nA,\nB,1', /"B" is only in one/],
    ['x,A,A\nA,,1\nA,1,', /listed twice/], ['x,A,\nA,,1\n,1,', /no name/], ['"a,b', /never closed/]]) {
    assert.throws(() => tableFromCsv(text), message);
  }
  const many = Array.from({ length: 31 }, (_, i) => `D${i}`);
  assert.throws(() => tableFromCsv(toCsv([['', ...many], ...many.map((n) => [n])])), /up to 30 departments/);
  assert.deepEqual(parseCsv('a,"b ""c"", d"\n\n1,2'), [['a', 'b "c", d'], ['1', '2']]);
});

test('the examples: the files match, and the figures in the README are right', () => {
  assert.equal(readFileSync(new URL('../data/sample-from-to.csv', import.meta.url), 'utf8'), tripsToCsv(shop));
  assert.equal(readFileSync(new URL('../data/sample-positions.csv', import.meta.url), 'utf8'), positionsToCsv(shop));
  const ends = (example) => ['A', 'B'].flatMap((layout) => {
    const { flows, spots, problems } = readPlan(example);
    assert.deepEqual(problems, []);
    const distances = distanceMatrix(spots[layout]);
    return [score(flows, distances), swapSearch(flows, distances).end];
  });
  assert.deepEqual(ends(shop), [22960, 12240, 16680, 13520]);
  assert.deepEqual(ends(small), [220, 190, 190, 190]);
});

test('axis steps are round numbers inside the range', () => {
  assert.deepEqual(axisSteps(20, 140, 6), [20, 40, 60, 80, 100, 120, 140]);
  assert.deepEqual(axisSteps(-1, 1, 4), [-1, -0.5, 0, 0.5, 1]);
  assert.deepEqual(axisSteps(5, 5, 4), [5]);
});
