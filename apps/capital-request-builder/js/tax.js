// Federal income tax on the project, in the simple form that engineering economy courses use.

/**
 * Yearly MACRS percentages (modified accelerated cost recovery system): general depreciation system, half-year convention.
 * Copied from Table A-1 in IRS Publication 946 for 2025, https://www.irs.gov/publications/p946 (read December 23, 2026).
 */
export const MACRS = {
  3: [33.33, 44.45, 14.81, 7.41],
  5: [20, 32, 19.2, 11.52, 11.52, 5.76],
  7: [14.29, 24.49, 17.49, 12.49, 8.93, 8.92, 8.93, 4.46],
  10: [10, 18, 14.4, 11.52, 9.22, 7.37, 6.55, 6.55, 6.56, 6.55, 3.28],
};

/** Depreciation for years 1 to `life`, when the equipment is sold or scrapped at the end of the last one. */
export function depreciation(basis, method, life) {
  const years = Array(life).fill(0);
  if (life === 1) return years; // in and out within one tax year: nothing to depreciate, all of it counts at the sale
  if (method === 'all') { years[0] = basis; return years; }
  const table = MACRS[method];
  return years.map((_, i) => {
    const full = (basis * (table[i] ?? 0)) / 100;
    // Publication 946: in the year of a sale before the recovery period ends, half of the full year's amount.
    return i === life - 1 && life < table.length ? full / 2 : full;
  });
}

/**
 * Tax by year. All of it counts at the end of its year, so the first deduction comes one year after the purchase.
 * A year with a loss gives a tax saving, which is right only if the company has other profits to set it against.
 */
export function taxes({ basis, expensed, net, life, salvage, rate, method }) {
  const amounts = depreciation(basis, method, life);
  const years = amounts.map((amount, i) => {
    const taxable = net - amount - (i === 0 ? expensed : 0);
    return { depreciation: amount, taxable, tax: taxable * rate };
  });
  const book = basis - amounts.reduce((a, b) => a + b, 0);
  const gain = salvage - book;
  return { years, book, gain, gainTax: gain * rate };
}
