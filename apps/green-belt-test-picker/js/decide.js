// The decision helper: a short path of questions that ends at a tool. Pure functions, no page code.
const YES_NO = { yes: 'Yes', no: 'No' };

export const QUESTIONS = {
  goal: {
    text: 'What do you want to do?',
    answers: {
      compare: 'Compare a result with a target, or groups with each other',
      relate: 'See whether two things are linked, or predict one from the other',
      monitor: 'Follow a process over time',
      capability: 'See whether a process meets its specification limits',
      rank: 'Find out which problem matters most',
      causes: 'Collect possible causes of a problem',
    },
  },
  data: {
    text: 'What do you record?',
    answers: {
      measured: 'A measurement, such as time, weight or length',
      passfail: 'A yes or no for each item, such as pass or fail',
      defects: 'The number of defects, and one item can have several',
      categories: 'A kind or category, and how often each one occurs',
      mixed: 'A measurement for one and a category for the other',
    },
  },
  what: { text: 'What is the question about?', answers: { average: 'The average', spread: 'How much the values vary' } },
  groups: { text: 'How many groups do you have data from?', answers: { 1: 'One, compared with a fixed number', 2: 'Two', '3+': 'Three or more' } },
  paired: { text: 'Do the groups contain the same items?', answers: { yes: 'Yes, each item was measured in every group', no: 'No, each group has its own items' } },
  predict: { text: 'Do you need to predict a value or find a setting?', answers: YES_NO },
  subgroup: { text: 'How many values do you get each time?', answers: { 1: 'One', '2-10': 'A small group of 2 to about 10', more: 'More than 10' } },
  same: { text: 'Do you inspect the same amount every time?', answers: YES_NO },
  stable: { text: 'Do you already know that the process is stable?', answers: { yes: 'Yes, a control chart shows it', no: 'No, or not sure' } },
};

const DATA_FOR = {
  compare: ['measured', 'passfail', 'defects', 'categories'],
  relate: ['measured', 'categories', 'mixed'],
  monitor: ['measured', 'passfail', 'defects'],
  capability: ['measured', 'passfail'],
};

class Missing extends Error { constructor(key) { super(key); this.key = key; } }

const outside = (text) => ({ outside: text });
const tool = (name) => ({ tool: name });

function controlChart(answer) {
  const data = answer('data');
  if (data === 'passfail') return tool('p');
  if (data === 'defects') return tool(answer('same') === 'yes' ? 'c' : 'u');
  const size = answer('subgroup');
  if (size === 'more') return outside('Use an X-bar and S chart. It works like X-bar and R, with standard deviations in place of ranges.');
  return tool(size === '1' ? 'imr' : 'xbarr');
}

function comparison(answer) {
  const data = answer('data');
  if (data === 'defects') return outside('Comparing numbers of defects needs a test for Poisson rates. This quiz doesn’t cover it. To follow defects over time, use a c or u chart.');
  const spread = data === 'measured' && answer('what') === 'spread';
  const groups = answer('groups');
  if (groups === '1') {
    if (spread) return outside('Use a chi-square test for one variance. This quiz doesn’t cover it.');
    if (data === 'categories') return outside('Use a chi-square goodness-of-fit test, which compares counts with expected shares. This quiz doesn’t cover it.');
    return tool(data === 'measured' ? 't1' : 'p1');
  }
  if (answer('paired') === 'yes') {
    if (data === 'measured' && !spread && groups === '2') return tool('paired');
    if (data === 'measured' && !spread) return outside('The same items in three or more groups need ANOVA with the item as a block. This quiz doesn’t cover it.');
    if (data === 'measured') return outside('Comparing the spread of paired values needs a special test. This quiz doesn’t cover it.');
    return outside('Yes or no results for the same items need McNemar’s test, or Cochran’s Q for three or more groups. This quiz doesn’t cover them.');
  }
  if (spread) return tool('var');
  if (data === 'categories') return tool('chi');
  if (groups === '2') return tool(data === 'measured' ? 't2' : 'p2');
  return tool(data === 'measured' ? 'anova' : 'chi');
}

function link(answer) {
  const data = answer('data');
  if (data === 'mixed') return outside('That is a comparison of groups: the category forms the groups. Start again and choose “Compare”.');
  if (data === 'categories') return tool('chi');
  return tool(answer('predict') === 'yes' ? 'reg' : 'corr');
}

function capability(answer) {
  const data = answer('data');
  if (answer('stable') === 'no') return controlChart(answer);
  if (data === 'passfail') return outside('With pass or fail data, the average share on a stable p chart describes the capability. Cp and Cpk need measurements.');
  return tool('cap');
}

const GOALS = { compare: comparison, relate: link, monitor: controlChart, capability, rank: () => tool('pareto'), causes: () => tool('fishbone') };

/** The possible answers to a question, given what was answered before. */
export function answersTo(key, given = {}) {
  const all = Object.entries(QUESTIONS[key].answers);
  // Object keys that look like numbers come first in JavaScript, which is the order wanted here.
  return key === 'data' ? all.filter(([value]) => DATA_FOR[given.goal].includes(value)) : all;
}

/**
 * Give the answers so far. Returns { tool }, { outside: text } when this quiz has no tool for it, or { ask: key } for the next question.
 * `path` lists the questions that were used, in order.
 */
export function decide(given = {}) {
  const path = [];
  const answer = (key) => {
    const value = given[key];
    if (value === undefined || value === null || value === '') throw new Missing(key);
    if (!answersTo(key, given).some(([known]) => known === String(value))) throw new RangeError(`“${value}” is not an answer to “${QUESTIONS[key].text}”`);
    path.push(key);
    return String(value);
  };
  try {
    return { ...GOALS[answer('goal')](answer), path };
  } catch (error) {
    if (error instanceof Missing) return { ask: error.key, path };
    throw error;
  }
}

/** The path in words, for the feedback. */
export const explainPath = (given) => decide(given).path.map((key) => [QUESTIONS[key].text, QUESTIONS[key].answers[given[key]]]);
