// The layout math. Pure functions: no page, no storage.
//
// Three things describe a problem:
//   flows  trips[i][j] from department i to department j
//   spots  the {x, y} center points that departments can stand on
//   order  order[i] is the index of the spot that department i stands on

/** Ways to measure between two center points. */
export const DISTANCES = {
  rectilinear: { name: 'Rectilinear', between: (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) },
  straight: { name: 'Straight line', between: (a, b) => Math.hypot(a.x - b.x, a.y - b.y) },
};

/** The largest layout for which every arrangement is checked. */
export const MAX_EXACT = 8;

export const distanceMatrix = (spots, type = 'rectilinear') =>
  spots.map((a) => spots.map((b) => DISTANCES[type].between(a, b)));

const inPlace = (list) => list.map((_, i) => i);

/** Every pair of departments with trips in both directions added up, and the travel they cause. */
export function pairTravel(flows, distances, order = inPlace(flows)) {
  const pairs = [];
  for (let a = 0; a < flows.length; a++) {
    for (let b = a + 1; b < flows.length; b++) {
      const there = flows[a][b] * distances[order[a]][order[b]];
      const back = flows[b][a] * distances[order[b]][order[a]];
      pairs.push({ a, b, trips: flows[a][b] + flows[b][a], distance: distances[order[a]][order[b]], travel: there + back });
    }
  }
  return pairs;
}

/** Score = the sum of flow × distance over all pairs. Lower is better. */
export const score = (flows, distances, order) => pairTravel(flows, distances, order).reduce((sum, p) => sum + p.travel, 0);

/** Differences smaller than this are rounding, not savings. */
const tolerance = (value) => Math.abs(value) * 1e-9;

export function swapped(order, a, b) {
  const next = [...order];
  [next[a], next[b]] = [order[b], order[a]];
  return next;
}

/** The score after each possible exchange of two departments. */
export function trySwaps(flows, distances, order = inPlace(flows)) {
  const tries = [];
  for (let a = 0; a < order.length; a++) {
    for (let b = a + 1; b < order.length; b++) tries.push({ a, b, score: score(flows, distances, swapped(order, a, b)) });
  }
  return tries;
}

/**
 * Pairwise exchange, steepest descent: make the swap that saves the most, then look again, until no swap saves anything.
 * Ties go to the pair listed first. The result can't be improved by one swap, but it is not always the best layout.
 */
export function swapSearch(flows, distances, start = inPlace(flows)) {
  let order = [...start];
  let now = score(flows, distances, order);
  const first = now;
  const steps = [];
  for (;;) {
    let best = null;
    for (const swap of trySwaps(flows, distances, order)) {
      if (swap.score < (best?.score ?? now) - tolerance(now)) best = swap;
    }
    if (!best) return { start: first, end: now, steps, order };
    order = swapped(order, best.a, best.b);
    steps.push({ a: best.a, b: best.b, before: now, after: best.score, order });
    now = best.score;
  }
}

/**
 * The lowest score of all arrangements of the departments on the same spots, or null when there are too many to check.
 * Places departments one at a time and drops a branch once it already costs as much as the best one found.
 */
export function bestArrangement(flows, distances, start = inPlace(flows)) {
  const n = flows.length;
  if (n > MAX_EXACT) return null;
  let best = { score: score(flows, distances, start), order: [...start] };
  const margin = tolerance(best.score);
  // Busy departments first: their cost shows early, so poor branches are dropped sooner.
  const trips = flows.map((row, i) => row.reduce((sum, value, j) => sum + value + flows[j][i], 0));
  const queue = inPlace(flows).sort((a, b) => trips[b] - trips[a]);
  const order = Array(n).fill(-1);
  const used = new Set();
  const place = (depth, cost) => {
    if (depth === n) { best = { score: cost, order: [...order] }; return; }
    const i = queue[depth];
    for (const spot of start) {
      if (used.has(spot)) continue;
      let next = cost;
      for (let k = 0; k < depth; k++) {
        const j = queue[k];
        next += flows[i][j] * distances[spot][order[j]] + flows[j][i] * distances[order[j]][spot];
      }
      if (next >= best.score - margin) continue;
      order[i] = spot;
      used.add(spot);
      place(depth + 1, next);
      used.delete(spot);
    }
  };
  place(0, 0);
  return best;
}
