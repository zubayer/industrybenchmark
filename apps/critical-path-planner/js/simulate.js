// Monte Carlo check: play the project many times with random durations.
import { topoSort } from './cpm.js';
import { sampleDuration, seededRandom } from './stats.js';

export const RUNS = 5000;
export const SEED = 42;

/** Returns sorted project durations, their mean, and how often each activity was critical. */
export function simulate(activities, runs = RUNS, seed = SEED) {
  const order = topoSort(activities);
  const index = new Map(order.map((x, i) => [x.id, i]));
  const before = order.map((x) => x.predecessors.map((p) => index.get(p)));
  const random = seededRandom(seed);
  const n = order.length;
  const length = new Float64Array(n);
  const finish = new Float64Array(n);
  const late = new Float64Array(n);
  const criticalRuns = new Uint32Array(n);
  const durations = new Float64Array(runs);

  for (let run = 0; run < runs; run++) {
    let end = 0;
    for (let i = 0; i < n; i++) {
      length[i] = sampleDuration(order[i].a, order[i].m, order[i].b, random);
      let start = 0;
      for (const p of before[i]) if (finish[p] > start) start = finish[p];
      finish[i] = start + length[i];
      if (finish[i] > end) end = finish[i];
    }
    late.fill(end);
    for (let i = n - 1; i >= 0; i--) {
      const latestStart = late[i] - length[i];
      for (const p of before[i]) if (latestStart < late[p]) late[p] = latestStart;
      if (late[i] - finish[i] < 1e-7) criticalRuns[i]++;
    }
    durations[run] = end;
  }
  durations.sort();
  return {
    runs,
    durations,
    mean: durations.reduce((sum, d) => sum + d, 0) / runs,
    criticalShare: new Map(order.map((x, i) => [x.id, criticalRuns[i] / runs])),
  };
}

/** Share of runs that finished by the target day. */
export function shareBy(result, target) {
  let count = 0;
  while (count < result.runs && result.durations[count] <= target + 1e-7) count++;
  return count / result.runs;
}

/** Days needed so that this share of runs finished in time. */
export const daysFor = (result, share) => result.durations[Math.min(result.runs - 1, Math.ceil(share * result.runs) - 1)];
