// Discrete-event simulation of one shared line, first come first served. It uses none of the
// queueing formulas, so it is an independent check on them.
import { exponential, mulberry32 } from './rng.js';

export const RUNS = 20;
export const CUSTOMERS = 10_000;
export const WARMUP = 1_000;
const MAX_WARMUP = 200_000;
/** Student's t for a 95% range from 20 runs (19 degrees of freedom). */
const T_95 = 2.093;

/**
 * Customers to leave out at the start, while the empty line fills up. A busy queue settles slowly,
 * in proportion to 1 / (1 − √ρ)², so it gets a longer warm-up.
 */
export function warmupFor(lambda, mu, c) {
  const rho = lambda / (c * mu);
  const settling = rho / (1 - Math.sqrt(rho)) ** 2;
  return Math.min(MAX_WARMUP, Math.max(WARMUP, 5 * c, Math.ceil(5 * settling)));
}
export const warmupIsEnough = (lambda, mu, c) => warmupFor(lambda, mu, c) < MAX_WARMUP;

/** Put a later time at the top of a smallest-first heap and restore its order. */
function replaceEarliest(heap, value) {
  let i = 0;
  for (;;) {
    let child = 2 * i + 1;
    if (child >= heap.length) break;
    if (child + 1 < heap.length && heap[child + 1] < heap[child]) child++;
    if (heap[child] >= value) break;
    heap[i] = heap[child];
    i = child;
  }
  heap[i] = value;
}

/**
 * One run. `random` is a generator or a seed.
 * Returns averages over the customers after the warm-up; times are in hours.
 */
export function simulate({ lambda, mu, c, within = 0, customers = CUSTOMERS, warmup = WARMUP, random = 1 }) {
  const next = typeof random === 'function' ? random : mulberry32(random);
  const freeAt = new Float64Array(c); // when each server is next free, earliest at the top
  const total = warmup + customers;
  const starts = new Float64Array(total);
  const ends = new Float64Array(total);
  let clock = 0;
  let from = 0;
  let waiting = 0;
  let waited = 0;
  let inTime = 0;

  for (let i = 0; i < total; i++) {
    clock += exponential(next, lambda);
    const start = Math.max(clock, freeAt[0]);
    const end = start + exponential(next, mu);
    replaceEarliest(freeAt, end);
    starts[i] = start;
    ends[i] = end;
    if (i < warmup) continue;
    if (i === warmup) from = clock;
    const wait = start - clock;
    waiting += wait;
    if (wait > 0) waited++;
    if (wait <= within) inTime++;
  }

  // Busy time between the first and the last counted arrival, whoever was being served.
  let busy = 0;
  for (let i = 0; i < total; i++) busy += Math.max(0, Math.min(ends[i], clock) - Math.max(starts[i], from));
  return { Wq: waiting / customers, rho: busy / (c * (clock - from)), share: inTime / customers, pWait: waited / customers };
}

/** Average of several runs, with the range that should hold the true value 95% of the time. */
export function simulateRuns({ seed = 1, runs = RUNS, ...queue }) {
  const random = mulberry32(seed); // one long stream, so the runs share no numbers
  const warmup = warmupFor(queue.lambda, queue.mu, queue.c);
  const all = Array.from({ length: runs }, () => simulate({ ...queue, warmup, random }));
  const summary = (key) => {
    const mean = all.reduce((sum, run) => sum + run[key], 0) / runs;
    const variance = all.reduce((sum, run) => sum + (run[key] - mean) ** 2, 0) / (runs - 1);
    const margin = T_95 * Math.sqrt(variance / runs);
    return { mean, low: mean - margin, high: mean + margin };
  };
  return { Wq: summary('Wq'), rho: summary('rho'), share: summary('share'), pWait: summary('pWait'), warmup, runs };
}
