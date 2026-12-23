// Draws a layout as SVG: one box per department, one line per pair with trips.
const SVG = 'http://www.w3.org/2000/svg';
export const number = (value, digits = 1) => value.toLocaleString('en-US', { maximumFractionDigits: digits });

function shape(tag, attributes, ...children) {
  const node = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
  node.append(...children);
  return node;
}

/** The smallest box around every point given. */
export function extentOf(...lists) {
  const all = lists.flat();
  const range = (axis) => [Math.min(...all.map((s) => s[axis])), Math.max(...all.map((s) => s[axis]))];
  const [left, right] = range('x');
  const [bottom, top] = range('y');
  return { left, right, bottom, top };
}

/** Round axis steps: 1, 2 or 5 times a power of ten. */
export function axisSteps(from, to, most) {
  if (!(to > from)) return [from];
  const rough = (to - from) / most;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= rough * (1 - 1e-9));
  const first = Math.ceil(from / step - 1e-9);
  const last = Math.floor(to / step + 1e-9);
  return Array.from({ length: last - first + 1 }, (_, i) => Number(((first + i) * step).toPrecision(12)));
}

/** How far point p is from the line between a and b. */
function distanceToLine(p, a, b) {
  const [dx, dy] = [b.x - a.x, b.y - a.y];
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
}

const overlap = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/**
 * `pairs` comes from pairTravel in flow.js. `most` is the trip count that gets the thickest line.
 * Returns { svg, named }: named is false when the names would overlap, so only the numbers are shown.
 */
export function drawLayout({ names, spots, pairs, extent, width, most, heaviest, label, describe }) {
  const pad = { left: 46, right: 40, top: 30, bottom: 56 };
  const wide = extent.right - extent.left;
  const deep = extent.top - extent.bottom;
  const room = Math.max(width - pad.left - pad.right, 60);
  const scale = Math.min(wide ? room / wide : Infinity, deep ? 420 / deep : Infinity);
  const per = Number.isFinite(scale) ? scale : 1;
  const left = pad.left + (room - wide * per) / 2;
  const height = pad.top + deep * per + pad.bottom;
  const at = ({ x, y }) => ({ x: left + (x - extent.left) * per, y: pad.top + (extent.top - y) * per });
  const points = spots.map(at);

  const gaps = points.flatMap((a, i) => points.slice(i + 1).map((b) => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y)))).filter((g) => g > 0);
  const half = Math.max(8, Math.min(15, Math.min(...gaps) * 0.4));
  const box = (p, i) => ({ left: p.x - half, right: p.x + half, top: p.y - half, bottom: p.y + half, i });
  const tag = (p, i) => {
    const reach = names[i].length * 3.4 + 2;
    return { left: p.x - reach, right: p.x + reach, top: p.y + half + 2, bottom: p.y + half + 18, i };
  };
  const tags = points.map(tag);
  const named = tags.every((t) => t.left >= 0 && t.right <= width
    && points.every((p, i) => i === t.i || !overlap(t, box(p, i))) && tags.every((o) => o.i === t.i || !overlap(t, o)));

  const svg = shape('svg', { viewBox: `0 0 ${width} ${height.toFixed(1)}`, width, height: height.toFixed(1), role: 'img', 'aria-label': label });
  const [floor, wall] = [height - pad.bottom + 34, left - 24];
  for (const x of axisSteps(extent.left, extent.right, Math.max(2, Math.floor((wide * per) / 60)))) {
    const px = at({ x, y: 0 }).x;
    svg.append(shape('line', { class: 'grid', x1: px, x2: px, y1: pad.top - 18, y2: floor }), shape('text', { class: 'tick', x: px, y: floor + 14, 'text-anchor': 'middle' }, number(x, 6)));
  }
  for (const y of axisSteps(extent.bottom, extent.top, Math.max(2, Math.floor((deep * per) / 45)))) {
    const py = at({ x: 0, y }).y;
    svg.append(shape('line', { class: 'grid', x1: wall, x2: width - left + 24, y1: py, y2: py }), shape('text', { class: 'tick', x: wall - 5, y: py + 4, 'text-anchor': 'end' }, number(y, 6)));
  }

  const lanes = pairs.filter((p) => p.trips > 0).sort((p, q) => (p === heaviest) - (q === heaviest) || p.trips - q.trips);
  for (const pair of lanes) {
    const [a, b] = [points[pair.a], points[pair.b]];
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    if (!length) continue;
    // Bend a line that would run behind another department.
    const blocked = points.some((p, i) => i !== pair.a && i !== pair.b && distanceToLine(p, a, b) < half + 2);
    const bend = blocked ? Math.min(half * 3.2, length * 0.35) : 0;
    const middle = { x: (a.x + b.x) / 2 + ((b.y - a.y) / length) * bend, y: (a.y + b.y) / 2 - ((b.x - a.x) / length) * bend };
    const xy = (p) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
    svg.append(shape('path', {
      class: pair === heaviest ? 'lane heaviest' : 'lane', d: `M${xy(a)} Q${xy(middle)} ${xy(b)}`, 'stroke-width': (1 + (9 * pair.trips) / most).toFixed(2),
    }, shape('title', {}, describe(pair))));
  }

  points.forEach((p, i) => {
    svg.append(
      shape('rect', { class: 'box', x: p.x - half, y: p.y - half, width: half * 2, height: half * 2, rx: 4 }, shape('title', {}, names[i])),
      shape('text', { class: 'box-number', x: p.x, y: p.y + 4.5, 'text-anchor': 'middle' }, String(i + 1)),
    );
    if (named) svg.append(shape('text', { class: 'box-name', x: p.x, y: p.y + half + 14, 'text-anchor': 'middle' }, names[i]));
  });
  return { svg, named };
}
