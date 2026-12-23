// Line balancing math. Pure functions, no page code. Task times and takt share one unit.
import { followers } from './graph.js';

/** Sums of decimals carry tiny rounding errors: 0.4 + 0.3 + 0.2 + 0.1 must still fit in 1. */
const SLACK = 1e-9;
const fits = (time, limit) => time <= limit * (1 + SLACK);
const clean = (value) => Number(value.toPrecision(12));
const sum = (values) => clean(values.reduce((total, v) => total + v, 0));

export const RULES = {
  rpw: 'Ranked positional weight',
  largest: 'Largest candidate',
};

/** Takt time = available time / demand. */
export const taktTime = (available, demand) => available / demand;

/** The most units per shift when one unit takes `time`. */
export const unitsPerShift = (available, time) => Math.floor((available / time) * (1 + SLACK));

/** Theoretical minimum stations = total task time / takt, rounded up. */
export const minimumStations = (total, takt) => Math.ceil((total / takt) * (1 - SLACK));

/** Positional weight = a task's own time plus the times of every task that follows it. */
export function positionalWeights(tasks) {
  const time = new Map(tasks.map((t) => [t.id, t.time]));
  const after = followers(tasks);
  return new Map(tasks.map((t) => [t.id, sum([t.time, ...[...after.get(t.id)].map((id) => time.get(id))])]));
}

/** The order in which a rule considers tasks. Ties go to the longer task, then to the one listed first. */
export function priorityList(tasks, rule) {
  const weight = rule === 'rpw' ? positionalWeights(tasks) : new Map(tasks.map((t) => [t.id, t.time]));
  return [...tasks].sort((a, b) => weight.get(b.id) - weight.get(a.id) || b.time - a.time);
}

/**
 * Fill stations one at a time. From the top of the list, take the first task whose predecessors
 * are all placed and that fits in the time left, then start again from the top.
 */
export function assignStations(tasks, takt, rule) {
  const long = tasks.find((t) => !fits(t.time, takt));
  if (long) throw new Error(`Task "${long.id}" is longer than the takt time.`);
  const waiting = priorityList(tasks, rule);
  const placed = new Set();
  const stations = [];
  while (waiting.length) {
    const station = { tasks: [], time: 0 };
    for (;;) {
      const next = waiting.findIndex((t) => t.predecessors.every((p) => placed.has(p)) && fits(station.time + t.time, takt));
      if (next < 0) break;
      const [task] = waiting.splice(next, 1);
      station.tasks.push(task);
      station.time = clean(station.time + task.time);
      placed.add(task.id);
    }
    if (!station.tasks.length) throw new Error('These tasks wait for each other in a loop.');
    stations.push(station);
  }
  return stations.map((s) => ({ ...s, idle: Math.max(0, clean(takt - s.time)) }));
}

/** Measures of a finished plan. */
export function measure(stations, takt) {
  const times = stations.map((s) => s.time);
  const total = sum(times);
  const slowest = Math.max(...times);
  const efficiency = Math.min(1, total / (stations.length * takt));
  return {
    count: stations.length,
    total,
    slowest,
    idle: sum(stations.map((s) => s.idle)),
    efficiency,
    delay: 1 - efficiency,
    // How far each station is from the slowest one. 0 means perfectly even.
    smoothness: Math.sqrt(times.reduce((acc, t) => acc + (slowest - t) ** 2, 0)),
  };
}

/** Balance the line with both rules. `better` has fewer stations, then the faster slowest station, then the more even load. */
export function balanceBoth(tasks, takt) {
  const plans = Object.fromEntries(Object.keys(RULES).map((rule) => {
    const stations = assignStations(tasks, takt, rule);
    return [rule, { rule, stations, ...measure(stations, takt) }];
  }));
  const { rpw, largest } = plans;
  const gap = [rpw.count - largest.count, rpw.slowest - largest.slowest, rpw.smoothness - largest.smoothness].find((d) => Math.abs(d) > takt * SLACK) ?? 0;
  return { plans, better: gap > 0 ? 'largest' : 'rpw', tied: gap === 0, minimum: minimumStations(rpw.total, takt) };
}
