// M/M/c queue formulas. Pure functions, no dependencies on the page.
//
// lambda: arrivals per hour. mu: customers one server finishes per hour. c: number of servers.
// All times are in hours.

/** Closer to 100% than this counts as 100%: guards against rounding, e.g. 0.3 / (3 × 0.1). */
const FULL = 1 - 1e-9;

/** Share of the time an average server is busy. 1 or more means the servers cannot keep up. */
export const utilization = (lambda, mu, c) => lambda / (c * mu);

export const isStable = (lambda, mu, c) => utilization(lambda, mu, c) < FULL;

/** Fewest servers that can keep up at all. */
export function smallestStable(lambda, mu) {
  if (!(lambda > 0 && mu > 0 && Number.isFinite(lambda / mu))) throw new RangeError('Rates must be numbers above 0.');
  let c = Math.max(1, Math.floor(lambda / mu));
  while (!isStable(lambda, mu, c)) c++;
  return c;
}

/**
 * Probability that a customer has to wait (Erlang C).
 * Built up one server at a time through Erlang B, so no factorials or powers can overflow.
 */
export function erlangC(lambda, mu, c) {
  if (!isStable(lambda, mu, c)) return 1;
  const load = lambda / mu;
  let blocked = 1; // Erlang B with 0 servers
  for (let k = 1; k <= c; k++) blocked = (load * blocked) / (k + load * blocked);
  return blocked / (1 - utilization(lambda, mu, c) * (1 - blocked));
}

/** Long-run averages, or { stable: false } when the line would grow forever. */
export function metrics(lambda, mu, c) {
  const rho = utilization(lambda, mu, c);
  if (!isStable(lambda, mu, c)) return { stable: false, rho };
  const pWait = erlangC(lambda, mu, c);
  const Wq = pWait / (c * mu - lambda);
  const W = Wq + 1 / mu;
  return { stable: true, rho, pWait, Wq, W, Lq: lambda * Wq, L: lambda * W };
}

/** Share of customers who wait `t` hours or less in line. */
export function probWaitLessThan(t, lambda, mu, c) {
  if (!isStable(lambda, mu, c)) return 0;
  return 1 - erlangC(lambda, mu, c) * Math.exp(-(c * mu - lambda) * t);
}
