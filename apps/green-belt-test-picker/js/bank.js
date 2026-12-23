// The situations: checks them, and mixes the options.
import { QUESTIONS } from './decide.js';
import { TOOLS } from './tools.js';

/**
 * Tools that would also be right for a question with this answer, so they can't be offered as wrong options.
 * For example, a c chart's data can go on a u chart as well, and ANOVA with two groups asks the same as a pooled t-test.
 */
export const ALSO_RIGHT = { t2: ['anova'], paired: ['t1'], corr: ['reg'], c: ['u'], p1: ['chi'], p2: ['chi'] };

const isText = (value) => typeof value === 'string' && value.trim() !== '';

/** Everything that is wrong with the list, in words. An empty list means it can be used. */
export function problems(list) {
  if (!Array.isArray(list)) return ['The situations are not a list.'];
  const found = [];
  const ids = new Set();
  list.forEach((s, i) => {
    const id = s?.id ?? `number ${i + 1}`;
    const say = (text) => found.push(`${id}: ${text}`);
    if (!/^[a-z0-9-]+$/.test(s?.id ?? '')) say('needs an id of small letters, digits and hyphens');
    if (ids.has(s?.id)) say('this id is used twice');
    ids.add(s?.id);
    for (const key of ['setting', 'ask', 'why']) if (!isText(s?.[key])) say(`${key} is blank`);
    if (!Array.isArray(s?.steps) || s.steps.length < 3 || !s.steps.every(isText)) say('needs at least three steps');
    const { head, rows } = s?.data ?? {};
    if (!Array.isArray(head) || !Array.isArray(rows) || !rows.length || rows.some((row) => row.length !== head.length)) say('the table has rows of different lengths');
    const wrong = Object.keys(s?.wrong ?? {});
    if (!TOOLS[s?.answer]) say('the answer is not a known tool');
    if (wrong.length !== 3) say(`needs 3 wrong options, not ${wrong.length}`);
    for (const key of wrong) {
      if (!TOOLS[key]) say(`${key} is not a known tool`);
      if (key === s.answer) say('the right answer is also listed as wrong');
      if (!isText(s.wrong[key])) say(`no reason why ${key} is worse`);
      if (ALSO_RIGHT[s.answer]?.includes(key)) say(`${key} would be right too`);
    }
    const tags = Object.entries(s?.tags ?? {});
    if (!tags.length) say('has no tags');
    for (const [key, value] of tags) if (!Object.hasOwn(QUESTIONS[key]?.answers ?? {}, value)) say(`unknown tag ${key}: ${value}`);
  });
  return found;
}

export function shuffle(list, random = Math.random) {
  const mixed = [...list];
  for (let i = mixed.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [mixed[i], mixed[j]] = [mixed[j], mixed[i]];
  }
  return mixed;
}

/** The four tools to choose from, in a random order. */
export const optionsFor = (situation, random) => shuffle([situation.answer, ...Object.keys(situation.wrong)], random);
export const topicOf = (situation) => TOOLS[situation.answer].topic;
