// Engineering economy: net present value, internal rate of return and payback. Nothing here knows about the page.
// Year 0 is the day of the purchase. Every other cash flow counts at the end of its year.

/** NPV (net present value), also called present worth, at a rate per year such as 0.12. */
export const npv = (rate, flows) => flows.reduceRight((sum, flow) => sum / (1 + rate) + flow, 0);

/** All places between 0 (not included) and 1 (included) where the polynomial c[0] + c[1]x + c[2]x² … is zero. */
function rootsUpToOne(c) {
  if (c.length < 2) return [];
  const size = Math.max(...c.map(Math.abs));
  if (!size) return [];
  const p = c.map((v) => v / size);
  const at = (x) => p.reduceRight((sum, v) => sum * x + v, 0);
  // Between two turning points a curve crosses zero at most once, so halving the gap finds every crossing.
  const turns = rootsUpToOne(p.slice(1).map((v, i) => v * (i + 1)));
  const roots = [];
  let low = 0;
  for (const high of [...turns.filter((x) => x < 1), 1]) {
    if (Math.abs(at(high)) < 1e-12) roots.push(high);
    else if (at(low) * at(high) < 0 && Math.abs(at(low)) >= 1e-12) {
      let [a, b] = [low, high];
      for (let i = 0; i < 100; i++) {
        const middle = (a + b) / 2;
        if (at(a) * at(middle) <= 0) b = middle; else a = middle;
      }
      roots.push((a + b) / 2);
    }
    low = high;
  }
  return roots;
}

/** Every rate above −100% at which NPV is zero, from low to high. */
export function zeroRates(flows) {
  const c = flows.slice(flows.findIndex((v) => v !== 0));
  while (c.length && c.at(-1) === 0) c.pop();
  if (c.length < 2) return [];
  const atOrAbove0 = rootsUpToOne(c).map((x) => 1 / x - 1); // x = 1 / (1 + rate)
  const below0 = rootsUpToOne(c.toReversed()).filter((x) => x < 1 - 1e-9).map((x) => x - 1); // x = 1 + rate
  const all = [...below0, ...atOrAbove0].sort((a, b) => a - b);
  return all.filter((r, i) => !i || r - all[i - 1] > 1e-9).map((r) => (Math.abs(r) < 1e-12 ? 0 : r));
}

/**
 * IRR (internal rate of return) of a cash flow that starts with money going out.
 * kind 'one': the usual case. IRR above MARR and NPV above zero then always mean the same, at any MARR from 0% up.
 * kind 'several': more than one rate from 0% up. kind 'touch': NPV only touches zero there and is negative on both sides.
 * kind 'none': no usable rate, because nothing ever comes back ('no return') or no rate from 0% up fits ('no rate').
 */
export function irr(flows) {
  const rates = zeroRates(flows);
  const usable = rates.filter((r) => r >= 0);
  const total = npv(0, flows);
  if (usable.length > 1) return { kind: 'several', rates: usable };
  if (usable.length === 1) return total > 0 || usable[0] === 0 ? { kind: 'one', rate: usable[0] } : { kind: 'touch', rates: usable };
  if (!flows.some((v) => v > 0)) return { kind: 'none', why: 'no return' };
  return rates.length === 1 ? { kind: 'one', rate: rates[0] } : { kind: 'none', why: 'no rate' };
}

/**
 * Years until the running total reaches zero and stays there.
 * `during[t]` arrives evenly through year t, `atEnd[t]` in one sum when year t ends. A rate above 0 gives the discounted payback,
 * where each year's amounts first get that year's year-end present value, as in NPV.
 */
export function payback(cost, during, atEnd, rate = 0) {
  const tiny = cost * 1e-10;
  let total = -cost;
  let years = null;
  let by = null;
  let lost = false;
  for (let t = 1; t < during.length; t++) {
    const factor = (1 + rate) ** -t;
    const next = total + during[t] * factor;
    if (total < -tiny && next >= -tiny) { years = t - 1 + Math.min(1, -total / (during[t] * factor)); by = 'savings'; }
    const after = next + atEnd[t] * factor;
    if (after < -tiny) { lost = next >= -tiny; years = null; } else if (next < -tiny) { years = t; by = 'end'; }
    total = after;
  }
  return years === null ? { years, why: lost ? 'lost' : 'never' } : { years, by };
}
