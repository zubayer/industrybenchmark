import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { QUESTIONS, answersTo, decide, explainPath } from '../js/decide.js';
import { TOOLS } from '../js/tools.js';

const bank = JSON.parse(readFileSync(new URL('../data/scenarios.json', import.meta.url), 'utf8'));
const tool = (tags) => decide(tags).tool;

test('the examples from the specification', () => {
  assert.equal(tool({ goal: 'compare', data: 'measured', what: 'average', groups: 2, paired: 'no' }), 't2');
  assert.equal(tool({ goal: 'compare', data: 'measured', what: 'average', groups: '3+', paired: 'no' }), 'anova');
  assert.equal(tool({ goal: 'relate', data: 'categories' }), 'chi');
  assert.equal(tool({ goal: 'monitor', data: 'passfail' }), 'p');
});

test('it agrees with a published guide: Penn State STAT 500, lesson 12', () => {
  // https://online.stat.psu.edu/stat500/Lesson12 lists example questions with their method. In short, with the tags I read from them:
  const measured = (groups, more = {}) => ({ goal: 'compare', data: 'measured', what: 'average', groups, ...more });
  const share = (groups, more = {}) => ({ goal: 'compare', data: 'passfail', groups, ...more });
  const guide = [
    ['average grade above 3.0', measured('1'), 't1'],
    ['share of failing students below 0.1', share('1'), 'p1'],
    ['pulse of people who exercise and people who don’t', measured('2', { paired: 'no' }), 't2'],
    ['pulse of the same people before and after exercise', measured('2', { paired: 'yes' }), 'paired'],
    ['share of men and of women with a disease', share('2', { paired: 'no' }), 'p2'],
    ['smoking related to disease', { goal: 'relate', data: 'categories' }, 'chi'],
    ['predict weight from height', { goal: 'relate', data: 'measured', predict: 'yes' }, 'reg'],
    ['strength of the link between height and weight', { goal: 'relate', data: 'measured', predict: 'no' }, 'corr'],
    ['average grade in four class years', measured('3+', { paired: 'no' }), 'anova'],
    ['variation in length from two companies', { ...measured('2', { paired: 'no' }), what: 'spread' }, 'var'],
    ['nights in a hotel compared with 3.4', measured('1'), 't1'],
    ['at least 35% of banks', share('1'), 'p1'],
    ['production time under two schedules', measured('2', { paired: 'no' }), 't2'],
    ['success rate of two guidance systems', share('2', { paired: 'no' }), 'p2'],
    ['the same employees rate two benefit packages', measured('2', { paired: 'yes' }), 'paired'],
    ['drug, placebo and no treatment', measured('3+', { paired: 'no' }), 'anova'],
    ['cover color and city', { goal: 'relate', data: 'categories' }, 'chi'],
  ];
  for (const [question, tags, method] of guide) assert.equal(tool(tags), method, question);
});

test('it leads to the answer of every situation', () => {
  for (const s of bank) assert.equal(tool(s.tags), s.answer, s.id);
});

/** Every complete set of answers. */
function ends(given = {}) {
  const found = decide(given);
  if (!found.ask) return [{ given, found }];
  return answersTo(found.ask, given).flatMap(([value]) => ends({ ...given, [found.ask]: value }));
}

test('every path ends, and every tool can be reached', () => {
  const all = ends();
  for (const { found } of all) assert.ok(found.tool ? TOOLS[found.tool] : found.outside.length > 20);
  assert.deepEqual(new Set(all.map((e) => e.found.tool).filter(Boolean)), new Set(Object.keys(TOOLS)));
  assert.equal(all.length, 39); // a changed path should be a decision, not an accident
});

test('capability is never the answer while stability is unknown', () => {
  for (const { given, found } of ends()) if (given.goal === 'capability' && given.stable === 'no') assert.notEqual(found.tool, 'cap');
});

test('it asks for what is missing, and refuses what it doesn’t know', () => {
  assert.equal(decide().ask, 'goal');
  assert.equal(decide({ goal: '' }).ask, 'goal');
  assert.equal(decide({ goal: 'compare', data: 'measured', what: 'average' }).ask, 'groups');
  assert.throws(() => decide({ goal: 'fly' }), /“fly” is not an answer to “What do you want to do\?”/);
  assert.throws(() => decide({ goal: 'compare', data: 'measured', what: 'average', groups: -2 }), /not an answer/);
  assert.throws(() => decide({ goal: 'monitor', data: 'mixed' }), /not an answer/);
  assert.throws(() => decide({ goal: 'toString' }), /not an answer/);
});

test('the path is told in words', () => {
  assert.deepEqual(explainPath({ goal: 'monitor', data: 'defects', same: 'no' }), [
    [QUESTIONS.goal.text, 'Follow a process over time'], [QUESTIONS.data.text, 'The number of defects, and one item can have several'], ['Do you inspect the same amount every time?', 'No'],
  ]);
});
