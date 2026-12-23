// Turns results into the words on the page and on the request, so both always say the same.
export const money = (value) => {
  const whole = Math.round(value) || 0;
  return `${whole < 0 ? '−' : ''}$${Math.abs(whole).toLocaleString('en-US')}`;
};
const number = (value, digits) => value.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }).replace('-', '−');
export const percent = (value, digits = 2) => `${number(value * 100, digits)}%`;
/** A rate as it was typed: 12 or 7.25. */
export const plainPercent = (value) => `${value.toLocaleString('en-US', { maximumFractionDigits: 4 })}%`;
const list = (parts) => (parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`);
const about0 = (value) => Math.abs(value) < 0.5;

export function verdict(result, marr) {
  const rate = plainPercent(marr);
  if (about0(result.npv)) return `Just earns the ${rate} MARR: NPV is $0.`;
  return result.npv > 0 ? `Earns more than the ${rate} MARR: NPV is ${money(result.npv)}.` : `Doesn’t earn the ${rate} MARR: NPV is ${money(result.npv)}.`;
}

export function irrWords({ irr, npv }) {
  if (irr.kind === 'one') return { value: percent(irr.rate), note: irr.rate < 0 ? 'less comes back than was spent' : about0(npv) ? 'equal to the MARR' : npv > 0 ? 'above the MARR' : 'below the MARR' };
  if (irr.kind === 'several') return { value: 'Several', note: `${list(irr.rates.map((r) => percent(r)))} ${irr.rates.length === 2 ? 'both' : 'all'} fit, so go by NPV` };
  if (irr.kind === 'touch') return { value: 'None', note: `NPV only touches zero, at ${percent(irr.rates[0])}, so go by NPV` };
  return { value: 'None', note: irr.why === 'no return' ? 'no money comes back' : 'no rate from 0% up makes NPV zero, so go by NPV' };
}

export function paybackWords(found, life) {
  if (found.years !== null) return { value: `${number(found.years, 2)} years`, note: found.by === 'end' ? 'only with the salvage value' : '' };
  return { value: 'Never', note: found.why === 'lost' ? 'repaid at first, but not after the end costs' : `not within ${life} ${life === 1 ? 'year' : 'years'}` };
}

export const tiles = (result, values) => [
  ['NPV (present worth)', { value: money(result.npv), note: `at a ${plainPercent(values.marr)} MARR` }],
  ['IRR', irrWords(result)],
  ['Simple payback', paybackWords(result.payback, values.life)],
  ['Discounted payback', paybackWords(result.discountedPayback, values.life)],
];

export function riskWords({ risks, breakEven, npv }) {
  if (breakEven === null) return '';
  const low = risks[0].npv;
  const limit = Math.abs(breakEven * 100).toLocaleString('en-US', { maximumFractionDigits: 1 });
  if (about0(npv)) return 'NPV is zero as entered, so any shortfall in savings means it no longer earns the MARR.';
  if (npv < 0) return `Savings would have to be ${limit}% higher for NPV to reach zero.`;
  if (breakEven <= -1) return `With savings 20% lower, NPV is still ${money(low)}. It stays above zero even without these savings.`;
  if (low < 0) return `With savings 20% lower, NPV turns negative, at ${money(low)}. It reaches zero at ${limit}% lower.`;
  return `With savings 20% lower, NPV is still ${money(low)}. It reaches zero at ${limit}% lower.`;
}

export const riskName = (change) => (change === 0 ? 'As entered' : `${change < 0 ? '−' : '+'}${Math.abs(Math.round(change * 100))}%`);

/** What the numbers rest on. Printed on every request. */
export function basisWords(result, values, method) {
  const timing = 'NPV and IRR count each year’s cash flow at the end of the year. Both paybacks assume that savings arrive evenly through the year.';
  if (!result.tax) return `Before income tax. ${timing}`;
  const how = method === 'all' ? 'the whole basis deducted in year 1' : `MACRS ${method}-year property, half-year convention`;
  return `After ${plainPercent(values.taxRate)} income tax: ${how}. Losses are assumed to save tax on other profits. ${timing}`;
}
