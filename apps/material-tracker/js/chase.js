// The list of open deliveries to ask about, as plain text for an email. Buyers call this expediting.
import { nameOf } from './model.js';
import { daysLate, lastSoonDay, toChase } from './track.js';

const date = (text) => new Date(`${text}T12:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
const days = (n) => `${n} ${n === 1 ? 'day' : 'days'}`;

/** The suppliers that have something to ask about, by name. */
export function suppliersToAsk(lines, today) {
  const { overdue, soon, undated } = toChase(lines, today);
  const names = new Map();
  for (const { supplier } of [...overdue, ...soon, ...undated]) if (!names.has(supplier.toLowerCase())) names.set(supplier.toLowerCase(), supplier);
  return [...names.values()].sort((a, b) => a.localeCompare(b, 'en'));
}

/**
 * The text for one supplier, or for all of them when `supplier` is ''.
 * A supplier's text holds only its own lines. Notes stay out of both, because they are written for the team.
 */
export function chaseText(lines, supplier, today) {
  const own = supplier ? lines.filter((l) => l.supplier.toLowerCase() === supplier.toLowerCase()) : lines;
  const { overdue, soon, undated } = toChase(own, today);
  const row = (line, when) => `- PO ${line.po}, line ${line.line}: ${line.item}, ${[
    `quantity ${line.quantity.toLocaleString('en-US', { maximumFractionDigits: 4 })}${line.part ? ` (${line.part.toLocaleString('en-US', { maximumFractionDigits: 4 })} here so far)` : ''}`,
    !supplier && line.supplier, when, line.status.toLowerCase(), line.owner && 'owner-furnished',
  ].filter(Boolean).join(', ')}`;
  const part = (title, list, when) => (list.length ? [`${title}\n${list.map((l) => row(l, when(l))).join('\n')}`] : []);
  const parts = [
    ...part('OVERDUE', overdue, (l) => `promised ${date(l.promised)}, ${days(daysLate(l, today))} late`),
    ...part(`DUE BY ${date(lastSoonDay(today)).toUpperCase()}`, soon, (l) => `promised ${date(l.promised)}`),
    ...part('NO PROMISED DATE', undated, () => 'date needed'),
  ];
  if (!parts.length) return '';
  const end = supplier ? ['Please confirm the delivery date of each line.'] : [];
  return `${[`Open deliveries${supplier ? `: ${supplier}` : ', all suppliers'}\nAs of ${date(today)}`, ...parts, ...end].join('\n\n')}\n`;
}
