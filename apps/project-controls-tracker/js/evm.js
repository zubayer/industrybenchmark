// Earned value. Pure functions. PV, EV and AC are always running totals from the start of the project.

/** Removes the noise that adding decimal amounts leaves behind. */
export const cents = (value) => Math.round(value * 100) / 100;
const ratio = (part, whole) => (whole > 0 ? part / whole : null);

/**
 * The budget at completion on a date: the original budget plus the change orders approved by then.
 * Pending and rejected ones never count.
 */
export const budgetAt = (budget, changes, date) =>
  cents(changes.reduce((sum, c) => (c.status === 'Approved' && c.closed <= date ? sum + c.cost : sum), budget));

/**
 * Every result for one status date. One that can't be worked out is null, never Infinity or NaN.
 * `forecasts` holds the three estimates at completion. EAC, ETC and VAC use the first.
 */
export function measure({ bac, pv, ev, ac }) {
  const left = bac - ev;
  const forecasts = {
    same: ev > 0 && ac > 0 ? (bac * ac) / ev : null, // BAC / CPI
    plan: ac + left,
    both: ev > 0 && ac > 0 && pv > 0 ? ac + (left * ac * pv) / (ev * ev) : null, // AC + (BAC − EV) / (CPI × SPI)
  };
  const eac = forecasts.same;
  return {
    cv: cents(ev - ac),
    sv: cents(ev - pv),
    cpi: ratio(ev, ac),
    spi: ratio(ev, pv),
    eac,
    etc: eac === null ? null : eac - ac,
    vac: eac === null ? null : bac - eac,
    complete: ratio(ev, bac),
    spent: ratio(ac, bac),
    forecasts,
  };
}

/** Why a result is missing, in words. Empty when nothing is. */
export function missing({ pv, ev, ac }) {
  const reasons = [];
  if (ac === 0) reasons.push('No actual cost is entered yet, so CPI and the forecast can’t be worked out.');
  else if (ev === 0) reasons.push('Money has been spent but no work is earned yet, so CPI is 0 and gives no forecast.');
  if (pv === 0) reasons.push('Nothing was planned by this date, so SPI can’t be worked out.');
  return reasons;
}

const word = (value, below, above, even) => (value < 0 ? below : value > 0 ? above : even);
export const scheduleWord = ({ sv }) => word(sv, 'behind schedule', 'ahead of schedule', 'on schedule');
export const costWord = ({ cv }) => word(cv, 'over budget', 'under budget', 'on budget');

export const isActual = (period) => period.ev !== null;

/** Each period with its budget and, where work has been measured, its results. */
export const track = (budget, changes, periods) => periods.map((p) => {
  const bac = budgetAt(budget, changes, p.date);
  return { ...p, bac, ...(isActual(p) && { results: measure({ ...p, bac }) }) };
});

/** The latest period with measured work. */
export const latest = (tracked) => tracked.findLast(isActual) ?? null;

const NAMES = { pv: 'Planned value (PV)', ev: 'Earned value (EV)', ac: 'Actual cost (AC)' };

/**
 * Entries that can't be right, as { field, text, fell }. `periods` is in date order and holds the one being checked.
 * A running total that goes down usually means that one period's amount was typed instead.
 */
export function problems(period, periods, bac, money) {
  const found = [];
  for (const field of ['pv', 'ev']) {
    if (period[field] > bac) found.push({ field, text: `${NAMES[field]} can’t be more than the whole budget on that date, ${money(bac)}.` });
  }
  if (period.fell) return found;
  for (const field of ['pv', 'ev', 'ac']) {
    if (period[field] === null) continue;
    const before = periods.findLast((p) => p.date < period.date && p[field] !== null);
    if (before && period[field] < before[field]) {
      found.push({ field, fell: true, text: `${NAMES[field]} is less than the ${money(before[field])} of the period before. Enter the total since the project began, not this period’s amount.` });
    }
  }
  return found;
}
