// Dates are kept as 'YYYY-MM-DD' text, the day on the person's own calendar.
const two = (n) => String(n).padStart(2, '0');

/** The local day of a Date. toISOString would give the day in London instead. */
export const dateText = (d) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;

const parts = (text) => /^(\d{4})-(\d\d)-(\d\d)$/.exec(text ?? '')?.slice(1).map(Number);
// Counting in UTC keeps every day 24 hours long, so clock changes can't drop or add one.
const dayNumber = (text) => { const [y, m, d] = parts(text); return Date.UTC(y, m - 1, d) / 86_400_000; };
const fromDayNumber = (n) => new Date(n * 86_400_000).toISOString().slice(0, 10);

export function isDate(text) {
  const p = parts(text);
  return !!p && p[0] >= 1990 && p[0] <= 2100 && fromDayNumber(dayNumber(text)) === text;
}

export const daysBetween = (from, to) => dayNumber(to) - dayNumber(from);
export const addDays = (text, days) => fromDayNumber(dayNumber(text) + days);

/** The last day of the month `months` away from the month of `text`. */
export function monthEnd(text, months = 0) {
  const [y, m] = parts(text);
  return new Date(Date.UTC(y, m + months, 0)).toISOString().slice(0, 10);
}

/** Reads 2026-03-31, or 3/31/2026 as spreadsheets in the US write it. Returns null for anything else. */
export function readDate(typed) {
  const text = String(typed ?? '').trim();
  const us = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text);
  const date = us ? `${us[3]}-${two(us[1])}-${two(us[2])}` : text;
  return isDate(date) ? date : null;
}
