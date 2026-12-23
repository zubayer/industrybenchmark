// PFMEA rules: ratings, RPN, flags, order and the ranking of process steps. Pure functions.
// `today` is always the person's own day, as 'YYYY-MM-DD'.
import { daysBetween } from './dates.js';

export const SEVERE = 9;
export const isRating = (value) => Number.isInteger(value) && value >= 1 && value <= 10;

/** Risk priority number. Anything but whole ratings from 1 to 10 is refused. */
export function rpn(s, o, d) {
  if (![s, o, d].every(isRating)) throw new RangeError('Ratings are whole numbers from 1 to 10.');
  return s * o * d;
}
const rated = (s, o, d) => ({ s, o, d, rpn: rpn(s, o, d) });

export const isDone = (action) => action.status === 'Done';
/** Late from the day after the due date. An action without one is never overdue. */
export const daysLate = (action, today) => (!isDone(action) && action.due && action.due < today ? daysBetween(action.due, today) : 0);

/**
 * Every PFMEA line with its actions and ratings.
 * `now` uses the ratings after the actions, but only while at least one action is done.
 * `severe` looks at both sets of ratings, so re-rating never hides a severity of 9 or 10.
 */
export function describe({ rows, actions }) {
  const mine = new Map(rows.map((row) => [row.number, []]));
  for (const action of actions) mine.get(action.row)?.push(action);
  return rows.map((row) => {
    const own = mine.get(row.number);
    const first = rated(row.s, row.o, row.d);
    const after = row.rs === null ? null : rated(row.rs, row.ro, row.rd);
    const counts = !!after && own.some(isDone);
    return { row, actions: own, first, after, counts, now: counts ? after : first, severe: row.s >= SEVERE || (row.rs ?? 0) >= SEVERE };
  });
}

const byNumber = (a, b) => a.row.number.localeCompare(b.row.number, 'en', { numeric: true });
const bySeverity = (a, b) => b.now.s - a.now.s || b.now.o - a.now.o || b.now.d - a.now.d;
export const ORDERS = {
  rpn: { label: 'Highest RPN first', sort: (a, b) => b.now.rpn - a.now.rpn || bySeverity(a, b) || byNumber(a, b) },
  severity: { label: 'Highest severity first', sort: (a, b) => bySeverity(a, b) || byNumber(a, b) },
  number: { label: 'By number', sort: byNumber },
};

/** The lines to look at first: flagged ones on top whatever their RPN, then by RPN. */
export const lookFirst = (lines) => [...lines].sort((a, b) => b.severe - a.severe || ORDERS.rpn.sort(a, b));

const key = (text) => text.toLowerCase();

/**
 * One entry per process step, the highest first. `by` is 'highest' (the RPN of its worst line) or 'total' (its RPNs added).
 * `share` and `running` belong to the totals only: highest values can't be added up to a meaningful whole.
 */
export function rankSteps(lines, by = 'highest') {
  const steps = new Map();
  for (const { row, now, severe } of lines) {
    const step = steps.get(key(row.step)) ?? { step: row.step, lines: 0, highest: 0, total: 0, severity: 0, severe: 0 };
    step.lines += 1;
    step.highest = Math.max(step.highest, now.rpn);
    step.total += now.rpn;
    step.severity = Math.max(step.severity, now.s);
    step.severe += severe ? 1 : 0;
    steps.set(key(row.step), step);
  }
  const all = [...steps.values()].reduce((sum, s) => sum + s.total, 0);
  const other = by === 'total' ? 'highest' : 'total';
  let sum = 0;
  return [...steps.values()]
    .sort((a, b) => b[by] - a[by] || b.severity - a.severity || b[other] - a[other] || a.step.localeCompare(b.step, 'en'))
    .map((s) => { sum += s.total; return { ...s, value: s[by], ...(by === 'total' && { share: s.total / all, running: sum / all }) }; });
}

/** Open actions first, the earliest due date on top and those without a date after them. Done ones follow, newest first. */
export const inOrder = (actions) => [...actions].sort((a, b) => {
  if (isDone(a) !== isDone(b)) return isDone(a) ? 1 : -1;
  const dates = isDone(a) ? b.done.localeCompare(a.done) : (a.due || '9').localeCompare(b.due || '9');
  return dates || a.number.localeCompare(b.number, 'en', { numeric: true });
});
