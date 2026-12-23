// OEE, MTBF, MTTR and the downtime Pareto. Pure functions: every time is in minutes.

/** What a stop does to the numbers. `lowers` means it reduces availability. */
export const KINDS = {
  breakdown: { label: 'Breakdown', lowers: true },
  unplanned: { label: 'Other unplanned stop', lowers: true },
  planned: { label: 'Planned stop', lowers: true },
  schedule: { label: 'Not scheduled to run', lowers: false },
};

const sum = (list, value) => list.reduce((total, item) => total + value(item), 0);
const ratio = (part, whole) => (whole > 0 ? part / whole : null);

/** The raw minutes and counts of one logged shift. These add up across shifts; percentages don't. */
export function measure({ minutes, idealSeconds, total, good, stops }) {
  const time = (test) => sum(stops.filter(test), (s) => s.minutes);
  const notScheduled = time((s) => !KINDS[s.kind].lowers);
  const stopped = time((s) => KINDS[s.kind].lowers);
  const planned = minutes - notScheduled;
  return {
    shifts: 1,
    notScheduled,
    planned,
    stopped,
    run: planned - stopped,
    breakdowns: stops.filter((s) => s.kind === 'breakdown').length,
    repair: time((s) => s.kind === 'breakdown'),
    total,
    good,
    // Minutes the parts would have taken at the ideal cycle time.
    idealTotal: (total * idealSeconds) / 60,
    idealGood: (good * idealSeconds) / 60,
  };
}

export function combine(measures) {
  const keys = ['shifts', 'notScheduled', 'planned', 'stopped', 'run', 'breakdowns', 'repair', 'total', 'good', 'idealTotal', 'idealGood'];
  return Object.fromEntries(keys.map((key) => [key, sum(measures, (m) => m[key])]));
}

/**
 * Results from the minutes of one shift, or of many added together.
 * A result that can't be worked out is null, never zero or NaN.
 */
export function results(m) {
  return {
    availability: ratio(m.run, m.planned),
    performance: ratio(m.idealTotal, m.run),
    quality: ratio(m.idealGood, m.idealTotal), // the same as good / total when every part has one ideal cycle time
    oee: ratio(m.idealGood, m.planned),
    mtbf: ratio(m.run, m.breakdowns),
    mttr: ratio(m.repair, m.breakdowns),
    lost: { stops: m.stopped, speed: m.run - m.idealTotal, quality: m.idealTotal - m.idealGood },
  };
}

/** More parts than the ideal cycle time allows: the cycle time, a count or a stop must be wrong. */
export const tooFast = (m) => m.idealTotal > m.run * (1 + 1e-9);

export const analyze = (entries) => {
  const minutes = combine(entries.map(measure));
  return { minutes, ...results(minutes) };
};

/** Group shifts by a field, such as date or machine, in the order of the names. */
export function groupBy(entries, field) {
  const groups = new Map();
  for (const entry of entries) groups.set(entry[field], [...(groups.get(entry[field]) ?? []), entry]);
  return [...groups].sort(([a], [b]) => a.localeCompare(b, 'en', { numeric: true })).map(([name, list]) => ({ name, ...analyze(list) }));
}

/** Stop time by reason, longest first, with the running share. Time not scheduled to run is left out. */
export function pareto(entries) {
  const reasons = new Map();
  for (const stop of entries.flatMap((e) => e.stops)) {
    if (!KINDS[stop.kind].lowers) continue;
    const row = reasons.get(stop.reason) ?? { reason: stop.reason, minutes: 0, count: 0 };
    row.minutes += stop.minutes;
    row.count += 1;
    reasons.set(stop.reason, row);
  }
  const rows = [...reasons.values()].sort((a, b) => b.minutes - a.minutes || a.reason.localeCompare(b.reason, 'en'));
  const all = sum(rows, (r) => r.minutes);
  let running = 0;
  return rows.map((r) => ({ ...r, share: r.minutes / all, cumulative: (running += r.minutes) / all }));
}
