// The rules for deliveries: days late, on time, due soon, and the results by supplier and by status. Pure functions.
// `today` is always the person's own day, as 'YYYY-MM-DD'. All days are calendar days.
import { addDays, daysBetween } from './dates.js';

export const STATUSES = ['Ordered', 'Shipped', 'Partial', 'Received'];
/** "Due soon" is today and the six days after it. */
export const SOON_DAYS = 7;
export const lastSoonDay = (today) => addDays(today, SOON_DAYS - 1);

/** Everything but Received is open. A partial delivery stays open until the rest arrives. */
export const isOpen = (line) => line.status !== 'Received';
export const isOverdue = (line, today) => isOpen(line) && !!line.promised && line.promised < today;
export const isDueSoon = (line, today) => isOpen(line) && !!line.promised && line.promised >= today && line.promised <= lastSoonDay(today);
export const hasNoDate = (line) => isOpen(line) && !line.promised;

/** Days from the promised day to the day it arrived, or to today while it is open. Negative is early. Null without a promised day. */
export const daysFromPromise = (line, today) => (line.promised ? daysBetween(line.promised, isOpen(line) ? today : line.actual) : null);
/** Never below zero: arriving early doesn't make up for another line that is late. */
export const daysLate = (line, today) => Math.max(0, daysFromPromise(line, today) ?? 0);

/** A line counts once it has arrived or is overdue. Before that, nobody knows yet. Without a promised day it never counts. */
export const counts = (line, today) => !!line.promised && (!isOpen(line) || isOverdue(line, today));
export const isOnTime = (line, today) => counts(line, today) && !isOpen(line) && line.actual <= line.promised;

const ratio = (part, whole) => (whole ? part / whole : null);

/** Results for a group of lines. Shares and averages are null when nothing counts yet. */
export function summarize(lines, today) {
  const counted = lines.filter((l) => counts(l, today));
  const onTime = counted.filter((l) => isOnTime(l, today)).length;
  const arrived = counted.filter((l) => !isOpen(l)).length;
  const late = counted.length - onTime;
  const days = counted.reduce((sum, l) => sum + daysLate(l, today), 0);
  return {
    lines: lines.length,
    counted: counted.length,
    onTime,
    late,
    overdue: counted.length - arrived,
    share: ratio(onTime, counted.length),
    // The same without the overdue lines. It hides suppliers that never deliver, so it is only shown beside the other.
    arrivedShare: ratio(onTime, arrived),
    average: ratio(days, counted.length),
    averageWhenLate: ratio(days, late),
  };
}

/** One entry per supplier, the lowest on-time share first. Names that differ only in capitals are one supplier. */
export function bySupplier(lines, today) {
  const groups = new Map();
  for (const line of lines) {
    const key = line.supplier.toLowerCase();
    if (!groups.has(key)) groups.set(key, { supplier: line.supplier, list: [] });
    groups.get(key).list.push(line);
  }
  return [...groups.values()]
    .map(({ supplier, list }) => ({ supplier, ...summarize(list, today) }))
    .sort((a, b) => (a.share ?? 2) - (b.share ?? 2) || b.late - a.late || a.supplier.localeCompare(b.supplier, 'en'));
}

export const byStatus = (lines) => STATUSES.map((status) => {
  const list = lines.filter((l) => l.status === status);
  return { status, lines: list.length, owner: list.filter((l) => l.owner).length };
});

const byName = (a, b) => a.po.localeCompare(b.po, 'en', { numeric: true }) || a.line - b.line;
// Lines without a promised day go after the ones that have one.
const byPromise = (a, b) => (a.promised || '9999').localeCompare(b.promised || '9999') || byName(a, b);
export const ORDERS = {
  open: { label: 'Open first, by promised date', sort: (a, b) => isOpen(b) - isOpen(a) || byPromise(a, b) },
  promised: { label: 'Promised date', sort: byPromise },
  supplier: { label: 'Supplier', sort: (a, b) => a.supplier.localeCompare(b.supplier, 'en', { sensitivity: 'base' }) || byPromise(a, b) },
  po: { label: 'PO number', sort: byName },
};

/** What someone should ask about now: overdue, due soon, and open without a promised day. */
export function toChase(lines, today) {
  const pick = (test) => lines.filter((l) => test(l, today)).sort(byPromise);
  return { overdue: pick(isOverdue), soon: pick(isDueSoon), undated: pick(hasNoDate) };
}
