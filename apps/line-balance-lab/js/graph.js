// The task list and its precedence graph. Pure functions, no page code.

export const MAX_TASKS = 200;
const MAX_TIME = 1_000_000;
export const COLUMNS = ['id', 'description', 'time', 'predecessors'];

/** "B, C" or "B; C" to ['B', 'C'], with blanks and repeats removed. */
export function parsePredecessors(text) {
  return [...new Set(String(text ?? '').split(/[,;]/).map((s) => s.trim()).filter(Boolean))];
}

/** Reads a plain positive number. Returns NaN for anything else, including blanks and text. */
export function readNumber(text) {
  const raw = String(text ?? '').trim();
  return /^(\d+\.?\d*|\.\d+)$/.test(raw) ? Number(raw) : NaN;
}

export const isBlankRow = (row) => COLUMNS.every((key) => !String(row[key] ?? '').trim());

/**
 * Turn typed rows into tasks. Blank rows are skipped.
 * Every problem names its row (index into `rows`) and field, so the page can mark it.
 */
export function validate(rows) {
  const problems = [];
  const tasks = [];
  const firstRow = new Map();
  const used = rows.map((row, index) => ({ row, index })).filter(({ row }) => !isBlankRow(row));
  if (used.length > MAX_TASKS) {
    return { tasks, problems: [{ row: used[MAX_TASKS].index, field: 'id', message: `This tool handles up to ${MAX_TASKS} tasks.` }] };
  }

  for (const { row, index } of used) {
    const report = (field, message) => problems.push({ row: index, field, message });
    const id = String(row.id ?? '').trim();
    if (!id) report('id', 'Give this task an ID.');
    else if (/[,;]/.test(id)) report('id', "An ID can't contain a comma or semicolon.");
    else if (firstRow.has(id)) report('id', `ID "${id}" is already used in row ${firstRow.get(id) + 1}.`);
    else firstRow.set(id, index);

    const time = readNumber(row.time);
    if (!(time > 0)) report('time', 'Enter a time above 0, such as 12 or 0.4.');
    else if (time > MAX_TIME) report('time', 'This time is too large.');
    tasks.push({ id, description: String(row.description ?? '').trim(), time, predecessors: parsePredecessors(row.predecessors), row: index });
  }

  for (const task of tasks) {
    for (const predecessor of task.predecessors) {
      if (firstRow.has(predecessor)) continue;
      const near = [...firstRow.keys()].find((id) => id.toLowerCase() === predecessor.toLowerCase());
      problems.push({ row: task.row, field: 'predecessors', message: `There is no task "${predecessor}".${near ? ` Did you mean "${near}"?` : ''}` });
    }
  }
  if (!problems.length) {
    const { cycle } = sortOrCycle(tasks);
    if (cycle) problems.push({ row: tasks.find((t) => t.id === cycle[0]).row, field: 'predecessors', message: cycleMessage(cycle) });
  }
  problems.sort((p, q) => p.row - q.row);
  return { tasks, problems };
}

const cycleMessage = (cycle) => (cycle.length === 1
  ? `"${cycle[0]}" can't come before itself.`
  : `These tasks wait for each other in a loop: ${[...cycle, cycle[0]].join(' → ')}.`);

function successorMap(tasks) {
  const successors = new Map(tasks.map((t) => [t.id, []]));
  for (const t of tasks) for (const p of t.predecessors) successors.get(p).push(t.id);
  return successors;
}

/** Kahn's algorithm. Returns an order with every predecessor first, or one loop. */
export function sortOrCycle(tasks) {
  const byId = new Map(tasks.map((t) => [t.id, t]));
  const waiting = new Map(tasks.map((t) => [t.id, t.predecessors.length]));
  const successors = successorMap(tasks);
  const order = tasks.filter((t) => !t.predecessors.length);
  for (let i = 0; i < order.length; i++) {
    for (const id of successors.get(order[i].id)) {
      waiting.set(id, waiting.get(id) - 1);
      if (waiting.get(id) === 0) order.push(byId.get(id));
    }
  }
  if (order.length === tasks.length) return { order };

  // Every task left over waits for another one left over, so walking back must meet itself.
  const stuck = (id) => waiting.get(id) > 0;
  const trail = [];
  let id = tasks.find((t) => stuck(t.id)).id;
  while (!trail.includes(id)) {
    trail.push(id);
    id = byId.get(id).predecessors.find(stuck);
  }
  return { cycle: trail.slice(trail.indexOf(id)).reverse() };
}

/** For each task, the set of every task that comes after it, directly or through others. */
export function followers(tasks) {
  const successors = successorMap(tasks);
  const after = new Map();
  for (const { id } of [...sortOrCycle(tasks).order].reverse()) {
    after.set(id, new Set(successors.get(id).flatMap((s) => [s, ...after.get(s)])));
  }
  return after;
}

/** Column for each task in the diagram: 0 with no predecessors, otherwise one past the latest predecessor. */
export function levels(tasks) {
  const level = new Map();
  for (const t of sortOrCycle(tasks).order) level.set(t.id, Math.max(-1, ...t.predecessors.map((p) => level.get(p))) + 1);
  return level;
}

/**
 * Positions for the precedence diagram: tasks in columns by level.
 * An arrow that skips columns gets its own lane in each one, so it never runs behind a task it doesn't belong to.
 */
export function diagramLayout(tasks, { nodeWidth = 76, nodeHeight = 48, gapX = 44, gapY = 14, lane = 10, margin = 6 } = {}) {
  const level = levels(tasks);
  const columns = Array.from({ length: Math.max(-1, ...level.values()) + 1 }, () => []);
  const items = new Map();
  const add = (key, col, task) => { const item = { key, col, task, before: [], after: [] }; items.set(key, item); columns[col].push(item); return item; };
  for (const t of tasks) add(`task ${t.id}`, level.get(t.id), t);

  const arrows = tasks.flatMap((t) => t.predecessors.map((p) => {
    const chain = [items.get(`task ${p}`)];
    for (let col = level.get(p) + 1; col < level.get(t.id); col++) chain.push(add(`lane ${p}, ${t.id}, ${col}`, col, null));
    chain.push(items.get(`task ${t.id}`));
    for (let i = 1; i < chain.length; i++) { chain[i - 1].after.push(chain[i]); chain[i].before.push(chain[i - 1]); }
    return { from: p, to: t.id, chain };
  }));

  const stack = (column) => {
    const height = (item) => (item.task ? nodeHeight : lane);
    let y = -(column.reduce((sum, item) => sum + height(item) + gapY, -gapY)) / 2;
    for (const item of column) { item.y = y + height(item) / 2; y += height(item) + gapY; }
  };
  columns.forEach(stack);
  // Sweep back and forth, ordering each column by the average height of its neighbours. This untangles most crossings.
  for (let sweep = 0; sweep < 8; sweep++) {
    const side = sweep % 2 ? 'after' : 'before';
    for (const column of sweep % 2 ? [...columns].reverse() : columns) {
      const pull = new Map(column.map((item) => [item, item[side].length ? item[side].reduce((sum, n) => sum + n.y, 0) / item[side].length : item.y]));
      column.sort((a, b) => pull.get(a) - pull.get(b));
      stack(column);
    }
  }

  const all = [...items.values()];
  const reach = (item) => (item.task ? nodeHeight : lane) / 2;
  const top = Math.min(0, ...all.map((item) => item.y - reach(item)));
  const bottom = Math.max(0, ...all.map((item) => item.y + reach(item)));
  const x = (item) => margin + item.col * (nodeWidth + gapX);
  const y = (item) => item.y - top + margin;
  return {
    width: 2 * margin + columns.length * nodeWidth + Math.max(0, columns.length - 1) * gapX,
    height: 2 * margin + bottom - top,
    nodes: tasks.map((task) => { const item = items.get(`task ${task.id}`); return { task, x: x(item), y: y(item) - nodeHeight / 2, width: nodeWidth, height: nodeHeight }; }),
    arrows: arrows.map(({ from, to, chain }) => ({
      from,
      to,
      points: chain.flatMap((item, i) => (i === 0 ? [[x(item) + nodeWidth, y(item)]] : i === chain.length - 1 ? [[x(item), y(item)]] : [[x(item), y(item)], [x(item) + nodeWidth, y(item)]])),
    })),
  };
}
