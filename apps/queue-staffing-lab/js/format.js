// Turning numbers into text. Times come in as hours.

export const UNITS = {
  min: { perHour: 60, short: 'min', long: 'minutes', smallest: 0.01, digits: 2 },
  h: { perHour: 1, short: 'h', long: 'hours', smallest: 0.001, digits: 3 },
};

export const number = (value, digits = 2) => value.toLocaleString('en-US', { maximumFractionDigits: digits });

/** For rates and counts: keeps very small values visible instead of showing 0. */
export const amount = (value) => (value > 0 && value < 0.01 ? value.toLocaleString('en-US', { maximumSignificantDigits: 2 }) : number(value));

/** "3.68 min", "0.061 h", "under 0.01 min" */
export function time(hours, unit) {
  const { perHour, short, smallest, digits } = UNITS[unit];
  const value = hours * perHour;
  if (value > 0 && value < smallest) return `under ${smallest} ${short}`;
  return `${number(value, value >= 100 ? 1 : digits)} ${short}`;
}

/** Never rounds up to 100% or down to 0%: "over 99.9%", "under 0.1%". */
export function percent(share) {
  if (share > 0.999 && share < 1) return 'over 99.9%';
  if (share > 0 && share < 0.001) return 'under 0.1%';
  return `${number(share * 100, 1)}%`;
}

/** Short forms for table cells: "over 99.9%" becomes ">99.9%". */
export const short = (text) => text.replace('over ', '>').replace('under ', '<');

/** How far `value` is from `reference`, with its sign: "+1.2%", "−0.4%". */
export function difference(value, reference) {
  const change = Math.round((value / reference - 1) * 1000) / 10;
  if (change === 0) return '0%';
  return `${change > 0 ? '+' : '−'}${number(Math.abs(change), 1)}%`;
}

export const servers = (count) => `${count} ${count === 1 ? 'server' : 'servers'}`;
