import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { ALSO_RIGHT, optionsFor, problems, topicOf } from '../js/bank.js';
import { TOOLS, TOPICS, toolsIn } from '../js/tools.js';

const read = (file) => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));
const bank = read('../data/scenarios.json');

test('the bank is complete', () => {
  assert.deepEqual(problems(bank), []);
  assert.ok(bank.length >= 30);
  for (const key of Object.keys(TOOLS)) assert.ok(bank.filter((s) => s.answer === key).length >= 2, key);
  for (const topic of Object.keys(TOPICS)) assert.ok(toolsIn(topic).length >= 2, topic);
});

test('the checks notice a broken situation', () => {
  const [good] = bank;
  const broken = (changes, words) => assert.match(problems([{ ...good, ...changes }]).join('\n'), words);
  broken({ why: ' ' }, /why is blank/);
  broken({ answer: 'magic' }, /not a known tool/);
  broken({ wrong: { t2: 'x', cap: 'y' } }, /needs 3 wrong options, not 2/);
  broken({ wrong: { t1: 'x', cap: 'y', p1: 'z' } }, /also listed as wrong/);
  broken({ wrong: { t2: '', cap: 'y', p1: 'z' } }, /no reason why t2/);
  broken({ answer: 'c', wrong: { u: 'x', p: 'y', imr: 'z' } }, /u would be right too/);
  broken({ tags: { goal: 'fly' } }, /unknown tag goal: fly/);
  broken({ steps: ['one'] }, /three steps/);
  broken({ data: { head: ['a'], rows: [[1, 2]] } }, /different lengths/);
  assert.match(problems([good, good]).join(), /used twice/);
  assert.match(problems([null]).join(), /number 1/);
  assert.deepEqual(problems('text'), ['The situations are not a list.']);
});

test('two equally right tools never stand side by side', () => {
  for (const [answer, others] of Object.entries(ALSO_RIGHT)) for (const s of bank.filter((b) => b.answer === answer)) for (const other of others) assert.ok(!(other in s.wrong), `${s.id}: ${other}`);
  // Chi-square and the 2-proportion test are the same test on a 2 by 2 table, so they may only meet when there are more groups or categories.
  for (const s of bank.filter((b) => b.answer === 'chi' && 'p2' in b.wrong)) assert.ok(s.data.rows.length > 2 || s.data.head.length > 3, s.id);
});

test('the options don’t give the answer away', () => {
  // Every tool also turns up as a wrong option, and the answer isn't regularly the only one from its topic.
  for (const key of Object.keys(TOOLS)) assert.ok(bank.filter((s) => key in s.wrong).length >= 2, key);
  const alone = bank.filter((s) => !Object.keys(s.wrong).some((key) => TOOLS[key].topic === topicOf(s)));
  assert.ok(alone.length <= bank.length / 5, `${alone.length}: ${alone.map((s) => s.id)}`);
  // The place of the right answer is random.
  const places = [0, 0, 0, 0];
  for (let i = 0; i < 200; i++) for (const s of bank) { const four = optionsFor(s); assert.equal(new Set(four).size, 4); places[four.indexOf(s.answer)]++; }
  for (const n of places) assert.ok(Math.abs(n - 2500) < 250, places.join());
});

test('every number in the steps comes out the same when it is worked out a second way', () => {
  const reference = read('reference/reference.json');
  const without = ['cracked-welds', 'late-material', 'new-bore']; // these hold no results
  assert.deepEqual(new Set([...Object.keys(reference), ...without]), new Set(bank.map((s) => s.id)));
  for (const s of bank) for (const text of reference[s.id] ?? []) assert.ok(s.steps.join(' ').includes(text), `${s.id}: ${text}`);
});
