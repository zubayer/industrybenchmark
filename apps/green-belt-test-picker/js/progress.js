// What the person has answered: scores, topics, missed questions and the next round. Pure functions on plain data.
import { shuffle, topicOf } from './bank.js';
import { TOOLS, TOPICS } from './tools.js';

export const ROUND = 10;
/** Below this many different questions in a topic, a percent says too little to call the topic weak. */
export const ENOUGH = 4;
const WEAK_BELOW = 0.75;
const MOST_ANSWERS = 20_000;
export const MOST_LETTERS = 2_000;

export const emptyWork = () => ({ answers: [], notes: {}, round: null });

const byId = (bank) => new Map(bank.map((s) => [s.id, s]));

/** The last answer to each question that is still in the bank: id -> { at, id, pick, right }. */
export function latest(work, bank) {
  const known = byId(bank);
  const last = new Map();
  for (const a of work.answers) {
    if (!known.has(a.id)) continue;
    last.delete(a.id); // so that the order is by last answer
    last.set(a.id, { ...a, right: known.get(a.id).answer === a.pick });
  }
  return last;
}

export function streaks(work, bank) {
  const known = byId(bank);
  let now = 0;
  let best = 0;
  for (const a of work.answers) {
    if (!known.has(a.id)) continue;
    now = known.get(a.id).answer === a.pick ? now + 1 : 0;
    best = Math.max(best, now);
  }
  return { now, best };
}

export const missed = (work, bank) => [...latest(work, bank).values()].filter((a) => !a.right);

/** Each topic with the questions in it, those answered, and those right the last time. */
export function topicScores(work, bank) {
  const last = latest(work, bank);
  return Object.keys(TOPICS).map((topic) => {
    const all = bank.filter((s) => topicOf(s) === topic);
    const seen = all.filter((s) => last.has(s.id));
    const right = seen.filter((s) => last.get(s.id).right).length;
    return { topic, all: all.length, seen: seen.length, right, enough: seen.length >= ENOUGH };
  });
}

/** The topics to look at first: enough answers, and fewer than three in four right. Weakest first. */
export const weakTopics = (scores) => scores.filter((t) => t.enough && t.right / t.seen < WEAK_BELOW).sort((a, b) => a.right / a.seen - b.right / b.seen);

/** Which tool was picked in place of which, from the questions that are still missed. */
export function mixUps(work, bank) {
  const known = byId(bank);
  const counts = new Map();
  for (const { id, pick } of missed(work, bank)) {
    const key = `${pick} ${known.get(id).answer}`;
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }
  return [...counts].map(([key, times]) => ({ pick: key.split(' ')[0], right: key.split(' ')[1], times })).sort((a, b) => b.times - a.times);
}

/**
 * Picks the questions for a round: new ones first, then missed ones, then those not seen for longest.
 * `from` is "all", "missed" or a topic. No tool is the answer more than twice while there are others left.
 */
export function pickRound(work, bank, from = 'all', random = Math.random) {
  const last = latest(work, bank);
  const age = new Map([...last.keys()].map((id, i) => [id, i]));
  const rank = (s) => (!last.has(s.id) ? 0 : last.get(s.id).right ? 2 + age.get(s.id) : 1);
  const pool = shuffle(bank, random).filter((s) => from === 'all' || (from === 'missed' ? last.has(s.id) && !last.get(s.id).right : topicOf(s) === from)).sort((a, b) => rank(a) - rank(b));
  const uses = {};
  const first = pool.filter((s) => (uses[s.answer] = (uses[s.answer] ?? 0) + 1) <= 2);
  const rest = pool.filter((s) => !first.includes(s));
  return shuffle([...first, ...rest].slice(0, ROUND), random).map((s) => s.id);
}

// ---------- saving ----------
const isTime = (value) => typeof value === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/.test(value) && !Number.isNaN(Date.parse(value));

function readAnswer(a, where) {
  if (!isTime(a?.at)) throw new Error(`${where}: the time is not valid.`);
  if (typeof a.id !== 'string' || !/^[a-z][a-z0-9-]{0,59}$/.test(a.id)) throw new Error(`${where}: the question is not valid.`);
  if (!Object.hasOwn(TOOLS, a.pick)) throw new Error(`${where}: “${a.pick}” is not a tool in this quiz.`);
  return { at: a.at, id: a.id, pick: a.pick };
}

function readNote(tool, text, where) {
  if (!Object.hasOwn(TOOLS, tool)) throw new Error(`${where}: “${tool}” is not a tool in this quiz.`);
  if (typeof text !== 'string') throw new Error(`${where}: the note is not text.`);
  return text.slice(0, MOST_LETTERS);
}

/** Oldest first, without doubles, and not without end. */
function tidy(answers) {
  const unique = new Map(answers.map((a) => [`${a.at} ${a.id}`, a]));
  return [...unique.values()].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)).slice(-MOST_ANSWERS);
}

/** Adds what a file holds to what is here. A note that is already here stays. */
export function mergeWork(work, { answers, notes }) {
  const own = Object.fromEntries(Object.entries(work.notes).filter(([, text]) => text.trim()));
  return { ...work, answers: tidy([...work.answers, ...answers.map((a, i) => readAnswer(a, a.where ?? `Answer ${i + 1}`))]), notes: { ...Object.fromEntries(Object.entries(notes).map(([k, v]) => [k, readNote(k, v, 'Note')])), ...own } };
}

/** A round is only kept when every question and option in it still exists. */
function readRound(round, bank) {
  if (!round) return null;
  const known = byId(bank);
  const { ids, options, picks, from } = round;
  const fits = Array.isArray(ids) && ids.length > 0 && Array.isArray(options) && Array.isArray(picks) && options.length === ids.length && picks.length <= ids.length
    && ids.every((id, i) => known.has(id) && Array.isArray(options[i]) && [...options[i]].sort().join() === [known.get(id).answer, ...Object.keys(known.get(id).wrong)].sort().join())
    && picks.every((pick, i) => options[i].includes(pick));
  return fits ? { ids, options, picks, from: String(from ?? 'all'), open: round.open === true && picks.length > 0 } : null;
}

export const toSaved = (work) => ({ version: 1, ...work });

export function fromSaved(source, bank) {
  const saved = typeof source === 'string' ? JSON.parse(source) : source;
  if (saved?.version !== 1 || !Array.isArray(saved.answers)) throw new Error('This is not progress from this quiz.');
  return {
    answers: tidy(saved.answers.map((a, i) => readAnswer(a, `Answer ${i + 1}`))),
    notes: Object.fromEntries(Object.entries(saved.notes ?? {}).map(([tool, text]) => [tool, readNote(tool, text, 'Note')])),
    round: readRound(saved.round, bank),
  };
}
