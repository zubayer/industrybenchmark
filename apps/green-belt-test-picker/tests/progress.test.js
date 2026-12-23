import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { workFromCsv, workToCsv } from '../js/csv.js';
import { ROUND, emptyWork, fromSaved, latest, mergeWork, missed, mixUps, pickRound, streaks, toSaved, topicScores, weakTopics } from '../js/progress.js';

const bank = JSON.parse(readFileSync(new URL('../data/scenarios.json', import.meta.url), 'utf8'));
const find = (id) => bank.find((s) => s.id === id);
let clock = Date.UTC(2026, 0, 1);
/** An answer: right, or the first wrong option. */
const reply = (id, right = true) => ({ at: new Date(clock += 1000).toISOString(), id, pick: right ? find(id).answer : Object.keys(find(id).wrong)[0] });
const withAnswers = (...answers) => ({ ...emptyWork(), answers });

test('the last answer counts, and a missed question stays missed until it is right', () => {
  let work = withAnswers(reply('bottle-fill', false), reply('two-lines'));
  assert.deepEqual(missed(work, bank).map((a) => a.id), ['bottle-fill']);
  work = { ...work, answers: [...work.answers, reply('bottle-fill')] };
  assert.deepEqual(missed(work, bank), []);
  assert.deepEqual([...latest(work, bank).keys()], ['two-lines', 'bottle-fill']);
});

test('streaks', () => {
  const work = withAnswers(reply('bottle-fill'), reply('two-lines'), reply('complaints'), reply('late-orders', false), reply('two-plants'));
  assert.deepEqual(streaks(work, bank), { now: 1, best: 3 });
  assert.deepEqual(streaks(emptyWork(), bank), { now: 0, best: 0 });
});

test('a topic is only called weak after enough different questions', () => {
  const causes = ['complaints', 'downtime-minutes', 'cracked-welds'];
  let work = withAnswers(...causes.map((id) => reply(id, false)), reply('complaints', false));
  assert.deepEqual(weakTopics(topicScores(work, bank)), []); // four answers, but three questions
  work = { ...work, answers: [...work.answers, reply('late-material')] };
  const [weak] = weakTopics(topicScores(work, bank));
  assert.deepEqual(weak, { topic: 'causes', all: 4, seen: 4, right: 1, enough: true });
  for (const id of causes) work.answers.push(reply(id));
  assert.deepEqual(weakTopics(topicScores(work, bank)), []);
});

test('mix-ups name the pick and the right tool', () => {
  const work = withAnswers(reply('two-adhesives', false), { ...reply('new-fixture'), pick: 'paired' }, reply('complaints'));
  assert.deepEqual(mixUps(work, bank), [{ pick: 'paired', right: 't2', times: 2 }]);
});

test('a round holds ten different questions, new ones first', () => {
  let work = emptyWork();
  const seen = new Set();
  for (let r = 0; r < bank.length / ROUND; r++) {
    const ids = pickRound(work, bank);
    assert.equal(new Set(ids).size, ROUND);
    for (const id of ids) { assert.ok(!seen.has(id), id); seen.add(id); }
    work = { ...work, answers: [...work.answers, ...ids.map((id) => reply(id, id !== 'late-orders'))] };
  }
  assert.equal(seen.size, bank.length);
  const again = pickRound(work, bank);
  assert.ok(again.includes('late-orders')); // the missed one comes back first
  for (let i = 0; i < 50; i++) {
    const uses = {};
    for (const id of pickRound(emptyWork(), bank)) uses[find(id).answer] = (uses[find(id).answer] ?? 0) + 1;
    assert.ok(Math.max(...Object.values(uses)) <= 2);
  }
});

test('a round can be one topic or the missed ones', () => {
  assert.equal(pickRound(emptyWork(), bank, 'causes').length, 4);
  assert.deepEqual(pickRound(emptyWork(), bank, 'missed'), []);
  assert.deepEqual(pickRound(withAnswers(reply('two-lines', false), reply('two-plants')), bank, 'missed'), ['two-lines']);
});

test('progress survives saving', () => {
  const work = { ...withAnswers(reply('two-lines', false)), notes: { t1: 'Mine: "x", y\nz' }, round: { ids: ['two-lines', 'late-orders'], options: ['two-lines', 'late-orders'].map((id) => [find(id).answer, ...Object.keys(find(id).wrong)]), picks: ['p2'], from: 'all', open: true } };
  assert.deepEqual(fromSaved(JSON.stringify(toSaved(work)), bank), work);
});

test('a round that no longer fits the questions is dropped, the answers stay', () => {
  const work = withAnswers(reply('two-lines'));
  for (const round of [{ ids: ['gone'], options: [['t1']], picks: [] }, { ids: [], options: [], picks: [] }, { ids: ['two-lines'], options: [['p2', 't1', 't2', 'anova']], picks: [] }, { ids: ['two-lines'] }]) {
    const back = fromSaved({ version: 1, ...work, round }, bank);
    assert.equal(back.round, null);
    assert.equal(back.answers.length, 1);
  }
});

test('broken saves are refused with a reason', () => {
  for (const bad of ['{', '{}', '[]', 'null', '{"version":2,"answers":[]}']) assert.throws(() => fromSaved(bad, bank));
  const [a] = [reply('two-lines')];
  assert.throws(() => fromSaved({ version: 1, answers: [{ ...a, at: 'yesterday' }] }, bank), /time is not valid/);
  assert.throws(() => fromSaved({ version: 1, answers: [{ ...a, pick: 'constructor' }] }, bank), /not a tool/);
  assert.throws(() => fromSaved({ version: 1, answers: [], notes: { magic: 'x' } }, bank), /not a tool/);
});

test('the CSV brings answers and notes to another device', () => {
  const work = { ...withAnswers(reply('two-lines', false), reply('late-orders')), notes: { t1: '=1+1, "quoted"\nsecond line', p: '  ' } };
  const csv = workToCsv(work, bank);
  assert.match(csv, /^type,time_utc,question,topic,your_pick,right_tool,right,your_words\r\n/);
  assert.match(csv, /,two-lines,Percents and categories,2-sample t-test,2-proportion test,no,/);
  assert.match(csv, /"'=1\+1, ""quoted""/); // a spreadsheet must not run it
  const back = mergeWork(emptyWork(), workFromCsv(`\uFEFF${csv}`));
  assert.deepEqual(back.answers, work.answers);
  assert.deepEqual(back.notes, { t1: work.notes.t1 });
  assert.deepEqual(mergeWork(work, workFromCsv(csv)).answers, work.answers); // nothing twice
  assert.equal(mergeWork({ ...emptyWork(), notes: { t1: 'mine' } }, workFromCsv(csv)).notes.t1, 'mine');
  assert.deepEqual(mergeWork(emptyWork(), workFromCsv(csv.replaceAll(',', ';').replace(/note;.*\n.*\n/, ''))).answers, work.answers); // as some spreadsheets save it
});

test('files that can’t be used are refused with a reason', () => {
  const head = 'type,time_utc,question,topic,your_pick,right_tool,right,your_words\n';
  const refuse = (text, words) => assert.throws(() => mergeWork(emptyWork(), workFromCsv(text)), words);
  refuse('', /no rows/);
  refuse('hello', /no rows/);
  refuse('a,b\n1,2', /no column called type or/);
  refuse(`${head}answer,2026-01-01T00:00:00.000Z,two-lines,,Magic test,,,`, /Row 2: “Magic test” is not a tool/);
  refuse(`${head}answer,tomorrow,two-lines,,Pareto chart,,,`, /Row 2: the time is not valid/);
  refuse(`${head}answer,2026-01-01T00:00:00.000Z,-5,,Pareto chart,,,`, /Row 2: the question is not valid/);
  refuse(`${head}other,,,,,,,`, /type must be answer or note/);
  refuse(`${head}answer,"x`, /never closed/);
});
