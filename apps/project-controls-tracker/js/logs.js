// The four logs: what each holds, and what is open, late or costing money. Pure functions.
// `today` is always the person's own day, as 'YYYY-MM-DD'.
import { daysBetween } from './dates.js';
import { cents } from './evm.js';

const text = (key, label, max, more = {}) => ({ key, label, max, type: 'text', ...more });
const dates = (due, closed) => [
  { key: 'sent', label: 'Date sent', type: 'date', required: true },
  { key: 'due', label: due, type: 'date' },
  { key: 'status', label: 'Status', type: 'status' },
  { key: 'closed', label: closed, type: 'date' },
  text('ball', 'Ball in court: who acts next', 60, { list: 'parties' }),
];
const number = text('number', 'Number', 20, { required: true });
const title = text('title', 'Title', 120, { required: true });
const notes = { key: 'notes', label: 'Notes', max: 1000, type: 'area' };

/** `open` statuses keep the clock running. `quick` is the one-tap way to finish an item. */
export const LOGS = {
  rfis: {
    one: 'RFI', many: 'RFIs', about: 'An RFI (request for information) asks the designer or owner to clear something up.', prefix: 'RFI-',
    statuses: ['Open', 'Answered', 'Closed'], open: ['Open'], quick: 'Answered',
    fields: [number, title, ...dates('Answer due', 'Answered or closed on'), notes],
  },
  submittals: {
    one: 'submittal', many: 'submittals', about: 'A submittal is a drawing, data sheet or sample sent for approval before the work starts.', prefix: 'SUB-',
    statuses: ['In review', 'Revise and resubmit', 'Approved', 'Approved as noted'], open: ['In review', 'Revise and resubmit'], quick: 'Approved',
    fields: [number, title, ...dates('Review due', 'Approved on'), notes],
  },
  changes: {
    one: 'change order', many: 'change orders', about: 'A change order alters the agreed work, its cost or its time. Only approved ones change the budget.', prefix: 'CO-',
    statuses: ['Pending', 'Approved', 'Rejected'], open: ['Pending'], quick: 'Approved',
    fields: [number, title,
      { key: 'cost', label: 'Change to the cost budget ($)', type: 'money', hint: 'Without profit or markup. Use a minus for a credit. Leave it blank until there is a price.' },
      { key: 'days', label: 'Change to the finish (days)', type: 'days', hint: 'Enter 0 if there are none.' },
      ...dates('Decision due', 'Decided on'), notes],
  },
  punch: {
    one: 'punch list item', many: 'punch list items', about: 'The punch list holds small fixes to finish before handover.', prefix: 'P-',
    statuses: ['Open', 'Ready to check', 'Closed'], open: ['Open', 'Ready to check'], quick: 'Closed',
    fields: [number, { ...title, label: 'Item' }, text('location', 'Location', 60), text('trade', 'Trade', 60, { list: 'trades' }), { key: 'status', label: 'Status', type: 'status' },
      text('photo', 'Photo note (text only)', 200), notes],
  },
};

export const hasDates = (list) => LOGS[list].fields.some((f) => f.key === 'due');
export const isOpen = (list, item) => LOGS[list].open.includes(item.status);

/** Late from the day after the due date. An item without one is never overdue. */
export const daysLate = (list, item, today) => (isOpen(list, item) && item.due && item.due < today ? daysBetween(item.due, today) : 0);
export const isOverdue = (list, item, today) => daysLate(list, item, today) > 0;

/** Days from sending to today, or to the answer once there is one. */
export const daysOpen = (list, item, today) => (hasDates(list) ? Math.max(0, daysBetween(item.sent, isOpen(list, item) ? today : item.closed)) : null);

/** `choice` is '', 'open', 'overdue', or '=' and a status. */
export function choose(list, items, choice, today) {
  if (choice === 'open') return items.filter((i) => isOpen(list, i));
  if (choice === 'overdue') return items.filter((i) => isOverdue(list, i, today));
  return choice ? items.filter((i) => `=${i.status}` === choice) : [...items];
}

const byNumber = (a, b) => a.number.localeCompare(b.number, 'en', { numeric: true });

/** Open items first, the earliest due date on top. Finished ones follow, newest first. */
export const inOrder = (list, items) => [...items].sort((a, b) => {
  const open = isOpen(list, a);
  if (open !== isOpen(list, b)) return open ? -1 : 1;
  const dates = open ? (a.due || '9').localeCompare(b.due || '9') : (b.closed ?? '').localeCompare(a.closed ?? '');
  return dates || byNumber(a, b);
});

export function count(list, items, today) {
  const done = items.filter((i) => !isOpen(list, i));
  return {
    total: items.length,
    open: items.length - done.length,
    overdue: items.filter((i) => isOverdue(list, i, today)).length,
    average: hasDates(list) && done.length ? done.reduce((sum, i) => sum + daysOpen(list, i, today), 0) / done.length : null,
  };
}

/** Cost and days by status. Pending changes without a price are counted apart, so a total never hides them. */
export function changeTotals(changes) {
  return Object.fromEntries(LOGS.changes.statuses.map((status) => {
    const items = changes.filter((c) => c.status === status);
    return [status, {
      count: items.length,
      cost: cents(items.reduce((sum, c) => sum + (c.cost ?? 0), 0)),
      days: items.reduce((sum, c) => sum + (c.days ?? 0), 0),
      unpriced: items.filter((c) => c.cost === null).length,
    }];
  }));
}

/** Open RFIs, submittals and change orders by who has to act. The one with the most overdue is first. */
export function waitingOn(project, today) {
  const parties = new Map();
  for (const list of ['rfis', 'submittals', 'changes']) {
    for (const item of project[list].filter((i) => isOpen(list, i))) {
      const name = item.ball || 'Nobody named';
      const key = name.toLowerCase();
      const row = parties.get(key) ?? { name, open: 0, overdue: 0 };
      row.open += 1;
      row.overdue += isOverdue(list, item, today) ? 1 : 0;
      parties.set(key, row);
    }
  }
  return [...parties.values()].sort((a, b) => b.overdue - a.overdue || b.open - a.open || a.name.localeCompare(b.name, 'en'));
}

/** Every overdue item, the latest first. */
export const overdueItems = (project, today) => ['rfis', 'submittals', 'changes']
  .flatMap((list) => project[list].filter((i) => isOverdue(list, i, today)).map((item) => ({ list, item, late: daysLate(list, item, today) })))
  .sort((a, b) => b.late - a.late || byNumber(a.item, b.item));

/** The number after the highest one in use, such as RFI-008 after RFI-007. */
export function nextNumber(list, items) {
  const { prefix } = LOGS[list];
  const used = items.map((i) => /^(.*?)(\d{1,9})$/.exec(i.number)).filter(Boolean);
  const top = used.reduce((best, m) => (best && +best[2] >= +m[2] ? best : m), null);
  return top ? `${top[1]}${String(+top[2] + 1).padStart(top[2].length, '0')}` : `${prefix}001`;
}
