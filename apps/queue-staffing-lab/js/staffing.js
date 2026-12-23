// How many servers are enough? Pure functions, no dependencies on the page.
import { metrics, probWaitLessThan, smallestStable } from './queue.js';

export const MAX_SERVERS = 200;
export const EXTRA_ROWS = 6;
const TINY = 1e-12;

/**
 * targets: { wait, within, share }
 *   wait    longest acceptable average wait, in hours
 *   within  service level time limit, in hours
 *   share   share of customers who must wait no longer than `within`, 0 to 1
 */
export function staffingRow(lambda, mu, c, targets) {
  const result = metrics(lambda, mu, c);
  const share = probWaitLessThan(targets.within, lambda, mu, c);
  const meetsWait = result.stable && result.Wq <= targets.wait + TINY;
  const meetsShare = result.stable && share >= targets.share - TINY;
  return { c, ...result, share, meetsWait, meetsShare, meetsBoth: meetsWait && meetsShare };
}

/** Fewest servers that meet both targets, or null when that takes more than MAX_SERVERS. */
export function recommend(lambda, mu, targets) {
  for (let c = smallestStable(lambda, mu); c <= MAX_SERVERS; c++) {
    if (staffingRow(lambda, mu, c, targets).meetsBoth) return c;
  }
  return null;
}

/** One row per server count: from the fewest that keep up to 6 more, or further to reach the recommended one. */
export function staffingTable(lambda, mu, targets) {
  const first = smallestStable(lambda, mu);
  const last = Math.min(MAX_SERVERS, Math.max(first + EXTRA_ROWS, recommend(lambda, mu, targets) ?? 0));
  const rows = [];
  for (let c = first; c <= last; c++) rows.push(staffingRow(lambda, mu, c, targets));
  return rows;
}
