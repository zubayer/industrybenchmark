// Critical Path Method. Pure functions, no dependencies, no page code.

export const MAX_ACTIVITIES = 300;
export const MAX_DAYS = 100_000;
/** Durations are sixths of decimals, so sums carry tiny rounding errors. Differences below this are zero. */
const TINY = 1e-7;

/** PERT expected duration: te = (a + 4m + b) / 6 */
export const expectedDuration = (a, m, b) => (a + 4 * m + b) / 6;
/** PERT variance: ((b - a) / 6)^2 */
export const variance = (a, b) => ((b - a) / 6) ** 2;

const FIELD_NAMES = { a: 'shortest', m: 'most likely', b: 'longest' };

/** "B, C" or "B; C" to ['B', 'C'], with blanks and repeats removed. */
export function parsePredecessors(text) {
  return [...new Set(String(text ?? '').split(/[,;]/).map((s) => s.trim()).filter(Boolean))];
}

export const isBlankRow = (row) =>
  ['id', 'name', 'a', 'm', 'b', 'predecessors'].every((key) => !String(row[key] ?? '').trim());

function readDays(text, field) {
  const raw = String(text ?? '').trim();
  if (/^-\s*\d/.test(raw)) return { error: `The ${FIELD_NAMES[field]} duration can't be negative.` };
  if (!/^(\d+\.?\d*|\.\d+)$/.test(raw)) return { error: `The ${FIELD_NAMES[field]} duration must be a number of days, such as 4 or 2.5.` };
  const value = Number(raw);
  if (value > MAX_DAYS) return { error: `The ${FIELD_NAMES[field]} duration is too large.` };
  return { value };
}

/**
 * Turn typed rows into activities. Blank rows are skipped.
 * Every problem names its row (index into `rows`) and field, so the page can mark it.
 */
export function validate(rows) {
  const problems = [];
  const activities = [];
  const firstRow = new Map();
  const used = rows.map((row, index) => ({ row, index })).filter(({ row }) => !isBlankRow(row));
  if (used.length > MAX_ACTIVITIES) {
    return { activities, problems: [{ row: used[MAX_ACTIVITIES].index, field: 'id', message: `This tool handles up to ${MAX_ACTIVITIES} activities.` }] };
  }

  for (const { row, index } of used) {
    const report = (field, message) => problems.push({ row: index, field, message });
    const id = String(row.id ?? '').trim();
    if (!id) report('id', 'Give this activity an ID.');
    else if (/[,;]/.test(id)) report('id', "An ID can't contain a comma or semicolon.");
    else if (firstRow.has(id)) report('id', `ID "${id}" is already used in row ${firstRow.get(id) + 1}.`);
    else firstRow.set(id, index);

    // One known duration goes in the middle box; the other two can stay empty.
    const blank = (key) => !String(row[key] ?? '').trim();
    const single = blank('a') && blank('b');
    const days = {};
    if (single && blank('m')) report('m', 'Enter a duration in days.');
    else {
      for (const field of single ? ['m'] : ['a', 'm', 'b']) {
        const { value, error } = readDays(row[field], field);
        if (error) report(field, error); else days[field] = value;
      }
      if (single) days.a = days.b = days.m;
      if (days.a > days.m) report('a', "The shortest duration can't be more than the most likely.");
      if (days.m > days.b) report('b', "The longest duration can't be less than the most likely.");
      if (days.a > days.b && days.m === undefined) report('b', "The longest duration can't be less than the shortest.");
    }
    activities.push({ id, name: String(row.name ?? '').trim(), ...days, predecessors: parsePredecessors(row.predecessors), row: index });
  }

  for (const activity of activities) {
    for (const predecessor of activity.predecessors) {
      if (firstRow.has(predecessor)) continue;
      const near = [...firstRow.keys()].find((id) => id.toLowerCase() === predecessor.toLowerCase());
      problems.push({
        row: activity.row, field: 'predecessors',
        message: `There is no activity "${predecessor}".${near ? ` Did you mean "${near}"?` : ''}`,
      });
    }
  }
  if (!problems.length) {
    const { cycle } = sortOrCycle(activities);
    if (cycle) {
      problems.push({ row: activities.find((x) => x.id === cycle[0]).row, field: 'predecessors', message: cycleMessage(cycle) });
    }
  }
  problems.sort((p, q) => p.row - q.row);
  return { activities, problems };
}

const cycleMessage = (cycle) => (cycle.length === 1
  ? `"${cycle[0]}" can't depend on itself.`
  : `These activities wait for each other in a loop: ${[...cycle, cycle[0]].join(' → ')}.`);

/** Kahn's algorithm. Returns the order, or one loop (each ID comes before the next in the loop). */
function sortOrCycle(activities) {
  const byId = new Map(activities.map((x) => [x.id, x]));
  const waiting = new Map(activities.map((x) => [x.id, x.predecessors.length]));
  const successors = successorMap(activities);
  const order = activities.filter((x) => !x.predecessors.length);
  for (let i = 0; i < order.length; i++) {
    for (const id of successors.get(order[i].id)) {
      waiting.set(id, waiting.get(id) - 1);
      if (waiting.get(id) === 0) order.push(byId.get(id));
    }
  }
  if (order.length === activities.length) return { order };

  // Every activity left over still waits for another one left over, so walking back must meet itself.
  const stuck = (id) => waiting.get(id) > 0;
  const trail = [];
  let id = activities.find((x) => stuck(x.id)).id;
  while (!trail.includes(id)) {
    trail.push(id);
    id = byId.get(id).predecessors.find(stuck);
  }
  return { cycle: trail.slice(trail.indexOf(id)).reverse() };
}

function successorMap(activities) {
  const successors = new Map(activities.map((x) => [x.id, []]));
  for (const x of activities) {
    for (const p of x.predecessors) {
      if (!successors.has(p)) throw new Error(`There is no activity "${p}".`);
      successors.get(p).push(x.id);
    }
  }
  return successors;
}

/** Activities in an order where every predecessor comes first. Throws an error that names the loop if there is one. */
export function topoSort(activities) {
  const { order, cycle } = sortOrCycle(activities);
  if (cycle) throw new Error(cycleMessage(cycle));
  return order;
}

/**
 * Forward and backward pass. Day 0 is the start of the first day.
 * `delays` adds days to chosen activities, for example { C: 3 }.
 * Activities come back sorted by earliest start.
 */
export function schedule(activities, delays = {}) {
  const order = topoSort(activities);
  const successors = successorMap(activities);
  const items = new Map();

  for (const x of order) {
    const duration = expectedDuration(x.a, x.m, x.b) + (Object.hasOwn(delays, x.id) ? delays[x.id] : 0);
    const es = Math.max(0, ...x.predecessors.map((p) => items.get(p).ef));
    items.set(x.id, { ...x, duration, variance: variance(x.a, x.b), es, ef: es + duration });
  }
  const duration = Math.max(0, ...[...items.values()].map((x) => x.ef));

  for (const { id } of [...order].reverse()) {
    const x = items.get(id);
    const next = successors.get(id).map((s) => items.get(s));
    x.lf = Math.min(duration, ...next.map((s) => s.ls));
    x.ls = x.lf - x.duration;
    x.totalFloat = snap(x.ls - x.es);
    x.freeFloat = snap(Math.min(duration, ...next.map((s) => s.es)) - x.ef);
    x.critical = x.totalFloat === 0;
  }

  const sorted = order.map((x) => items.get(x.id)).sort((p, q) => (Math.abs(p.es - q.es) < TINY ? 0 : p.es - q.es));
  return { activities: sorted, duration, ...criticalPath(order, items, duration) };
}

const snap = (value) => (Math.abs(value) < TINY ? 0 : value);

/**
 * Follow critical activities from start to finish. When several paths tie for longest, the one with the
 * largest variance is reported: it is the riskiest, and its spread is used for the odds of finishing on time.
 */
function criticalPath(order, items, duration) {
  const best = new Map();
  for (const { id } of order) {
    const x = items.get(id);
    if (!x.critical) continue;
    const before = x.predecessors.map((p) => best.get(p)).filter((p) => p && Math.abs(p.item.ef - x.es) < TINY);
    const from = before.reduce((top, p) => (!top || p.variance > top.variance ? p : top), null);
    best.set(id, {
      item: x,
      from,
      variance: x.variance + (from?.variance ?? 0),
      count: before.length ? before.reduce((sum, p) => sum + p.count, 0) : 1,
    });
  }
  // A path ends at an activity that finishes with the project and has no critical follower starting then.
  const followed = new Set([...best.values()].flatMap((p) => p.item.predecessors.filter((q) => best.has(q) && Math.abs(items.get(q).ef - p.item.es) < TINY)));
  const ends = [...best.values()].filter((p) => Math.abs(p.item.ef - duration) < TINY && !followed.has(p.item.id));
  const end = ends.reduce((top, p) => (!top || p.variance > top.variance ? p : top), null);
  const path = [];
  for (let step = end; step; step = step.from) path.unshift(step.item.id);
  return { criticalPath: path, criticalPathCount: ends.reduce((sum, p) => sum + p.count, 0), pathVariance: end?.variance ?? 0 };
}
