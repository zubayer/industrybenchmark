// Turns what was typed into numbers, and names every entry that can't be used.
export const MAX_DEPARTMENTS = 30;
export const LAYOUTS = ['A', 'B'];
export const POSITIONS = LAYOUTS.flatMap((layout) => [`${layout}x`, `${layout}y`]);
const MAX_TRIPS = 1e7;
const MAX_POSITION = 1e6;

/** Reads a plain number such as 12, 0.5 or -3. Returns NaN for anything else, including blanks. */
export function readNumber(text) {
  const raw = String(text ?? '').trim().replace(/^\u2212/, '-');
  return /^-?(\d+\.?\d*|\.\d+)$/.test(raw) ? Number(raw) : NaN;
}

/** Trips between two departments. A blank means no trips. */
export function readTrips(text) {
  if (!String(text ?? '').trim()) return { value: 0, message: '' };
  const value = readNumber(text);
  if (Number.isNaN(value)) return { value: 0, message: 'Enter trips as a number, such as 12, or leave it blank for none.' };
  if (value < 0) return { value: 0, message: 'Trips can\u2019t be negative.' };
  if (value > MAX_TRIPS) return { value: 0, message: 'This number of trips is too large.' };
  return { value, message: '' };
}

/**
 * Check a whole plan: { departments: [{ name, Ax, Ay, Bx, By }], trips: [[text]] }.
 * Problems are { department, field, message } or { from, to, message }, by index, so the page can mark them.
 */
export function readPlan({ departments, trips }) {
  const problems = [];
  const seen = new Map();
  const names = departments.map(({ name }, department) => {
    const clean = name.trim();
    const key = clean.toLowerCase();
    if (!clean) problems.push({ department, field: 'name', message: 'Give this department a name.' });
    else if (seen.has(key)) problems.push({ department, field: 'name', message: `The name "${clean}" is already used by department ${seen.get(key) + 1}.` });
    else seen.set(key, department);
    return clean || `Department ${department + 1}`;
  });
  const spots = Object.fromEntries(LAYOUTS.map((layout) => [layout, departments.map((row, department) => {
    const read = (axis) => {
      const field = `${layout}${axis}`;
      const value = readNumber(row[field]);
      if (Number.isNaN(value)) problems.push({ department, field, message: `Enter ${axis} as a number, such as 40.` });
      else if (Math.abs(value) > MAX_POSITION) problems.push({ department, field, message: `This ${axis} is too large.` });
      return value;
    };
    return { x: read('x'), y: read('y') };
  })]));
  let blanks = 0;
  const flows = departments.map((_, from) => departments.map((__, to) => {
    if (from === to) return 0;
    const text = trips[from]?.[to] ?? '';
    if (!text.trim()) blanks++;
    const { value, message } = readTrips(text);
    if (message) problems.push({ from, to, message });
    return value;
  }));
  return { names, spots, flows, blanks, problems };
}

/** Pairs of departments that stand on the same point, by index. */
export const sharedSpots = (spots) => spots.flatMap((a, i) => spots.slice(i + 1)
  .flatMap((b, k) => (a.x === b.x && a.y === b.y ? [[i, i + 1 + k]] : [])));

export const blankTrips = (size) => Array.from({ length: size }, () => Array(size).fill(''));

/** A copy with one more department, on a free point of the grid that the layout already uses. */
export function addDepartment({ departments, trips }, name = '') {
  const row = { name };
  for (const layout of LAYOUTS) {
    const { x, y } = freeSpot(departments.map((d) => ({ x: readNumber(d[`${layout}x`]), y: readNumber(d[`${layout}y`]) })));
    row[`${layout}x`] = String(x);
    row[`${layout}y`] = String(y);
  }
  return {
    departments: [...departments, row],
    trips: [...trips.map((cells) => [...cells, '']), Array(departments.length + 1).fill('')],
  };
}

export const removeDepartment = ({ departments, trips }, index) => ({
  departments: departments.filter((_, i) => i !== index),
  trips: trips.filter((_, i) => i !== index).map((cells) => cells.filter((_, i) => i !== index)),
});

function freeSpot(spots) {
  const known = spots.filter((s) => Number.isFinite(s.x) && Number.isFinite(s.y));
  if (!known.length) return { x: 0, y: 0 };
  const line = (axis) => [...new Set(known.map((s) => s[axis]))].sort((a, b) => a - b);
  const xs = line('x');
  const ys = line('y');
  const gap = (values) => Math.min(...values.slice(1).map((v, i) => v - values[i]));
  const step = [gap(xs), gap(ys)].find(Number.isFinite) ?? 10;
  for (const y of ys) {
    for (const x of xs) if (!known.some((s) => s.x === x && s.y === y)) return { x, y };
  }
  return { x: Number((xs.at(-1) + step).toFixed(6)), y: ys[0] };
}
