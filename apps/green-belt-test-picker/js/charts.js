// Small pictures of a situation's data, drawn as SVG. Each one also says in words what it shows.
const NS = 'http://www.w3.org/2000/svg';
const W = 320;

function svg(tag, attributes, ...children) {
  const node = document.createElementNS(NS, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  node.append(...children);
  return node;
}
const text = (x, y, words, anchor = 'start', cls = '') => svg('text', { x, y, 'text-anchor': anchor, class: cls }, words);
const line = (x1, y1, x2, y2, cls) => svg('line', { x1, y1, x2, y2, class: cls });
const dot = (cx, cy, cls = 'dot', r = 3.5) => svg('circle', { cx, cy, r, class: cls });
const brief = (n) => n.toLocaleString('en-US', { maximumSignificantDigits: 6 });
const withUnit = (n, unit) => `${brief(n)}${unit === '%' ? '%' : unit ? ` ${unit}` : ''}`;

/** Maps values to positions, with a little room at both ends. */
function scale(values, from, to) {
  const low = Math.min(...values);
  const high = Math.max(...values);
  const room = (high - low || 1) * 0.06;
  return (value) => from + ((value - low + room) / (high - low + 2 * room)) * (to - from);
}

function picture(height, label, ...parts) {
  return svg('svg', { viewBox: `0 0 ${W} ${height}`, role: 'img', 'aria-label': label, class: 'picture' }, ...parts);
}

function dots({ unit, groups, lines }) {
  const all = groups.flatMap((g) => g.values);
  const x = scale([...all, ...lines.map((l) => l.at)], 62, W - 10);
  const height = 30 + groups.length * 34 + 22;
  const parts = groups.flatMap((g, i) => {
    const y = 34 + i * 34;
    const mean = g.values.reduce((a, b) => a + b, 0) / g.values.length;
    const seen = {};
    return [
      text(0, y + 4, g.name),
      line(62, y, W - 10, y, 'grid'),
      ...g.values.map((v) => { const n = (seen[v] = (seen[v] ?? -1) + 1); return dot(x(v), y - n * 6); }),
      svg('path', { d: `M${x(mean)} ${y + 5}l5 9h-10z`, class: 'mean' }),
    ];
  });
  const end = 34 + (groups.length - 1) * 34 + 16;
  for (const l of lines) parts.push(line(x(l.at), 16, x(l.at), end, 'limit'), text(x(l.at), 11, `${l.name} ${brief(l.at)}`, x(l.at) > W * 0.75 ? 'end' : 'middle'));
  parts.push(text(62, height - 4, withUnit(Math.min(...all), unit)), text(W - 10, height - 4, withUnit(Math.max(...all), unit), 'end'), text((62 + W - 10) / 2, height - 4, '▲ average', 'middle', 'soft'));
  return picture(height, `Dot plot of ${groups.map((g) => `${g.name}: ${brief(Math.min(...g.values))} to ${withUnit(Math.max(...g.values), unit)}`).join('; ')}.${lines.map((l) => ` ${l.name}: ${brief(l.at)}.`).join('')}`, ...parts);
}

function pairs({ unit, names, pairs: list }) {
  const y = scale(list.flat(), 168, 26);
  const [a, b] = [80, 240];
  const values = list.flat();
  return picture(186, `Each line joins the two values of one item: ${names.join(' and ')}, from ${brief(Math.min(...values))} to ${withUnit(Math.max(...values), unit)}.`,
    text(a, 12, names[0], 'middle'), text(b, 12, names[1], 'middle'), line(a, 18, a, 172, 'grid'), line(b, 18, b, 172, 'grid'),
    ...list.flatMap(([p, q]) => [line(a, y(p), b, y(q), 'link'), dot(a, y(p)), dot(b, y(q))]),
    text(a - 10, y(Math.max(...values)) + 4, withUnit(Math.max(...values), unit), 'end'), text(a - 10, y(Math.min(...values)) + 4, withUnit(Math.min(...values), unit), 'end'));
}

function scatter({ x: xName, y: yName, points, line: fit }) {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  const x = scale(xs, 40, W - 10);
  const y = scale(ys, 158, 22);
  const [low, high] = [Math.min(...xs), Math.max(...xs)];
  return picture(196, `Scatter plot of ${yName} against ${xName}, ${points.length} points${fit ? ' with a fitted line' : ''}.`,
    line(40, 160, W - 10, 160, 'grid'), line(40, 20, 40, 160, 'grid'),
    ...(fit ? [line(x(low), y(fit[0] + fit[1] * low), x(high), y(fit[0] + fit[1] * high), 'link')] : []),
    ...points.map(([p, q]) => dot(x(p), y(q))),
    text(0, 12, yName), text(34, y(Math.max(...ys)) + 4, brief(Math.max(...ys)), 'end'), text(34, y(Math.min(...ys)) + 4, brief(Math.min(...ys)), 'end'),
    text(x(low), 175, brief(low), 'middle'), text(x(high), 175, brief(high), 'middle'), text((40 + W - 10) / 2, 192, xName, 'middle'));
}

/** A control chart: values in time order, the average, and limits that can differ from point to point. */
function run({ unit, x: xName, values, center, upper, lower }) {
  const at = (limit, i) => (Array.isArray(limit) ? limit[i] : limit);
  const limits = [upper, lower].flat();
  const x = (i) => 12 + (i / (values.length - 1)) * (W - 90);
  const y = scale([...values, ...limits], 150, 14);
  const step = (W - 90) / (values.length - 1) / 2;
  const stairs = (limit) => svg('path', { d: values.map((_, i) => `${i ? 'L' : 'M'}${x(i) - step} ${y(at(limit, i))}H${x(i) + step}`).join(''), class: 'limit' });
  const out = values.map((v, i) => v > at(upper, i) || v < at(lower, i));
  const where = values.map((_, i) => i + 1).filter((_, i) => out[i]);
  const last = values.length - 1;
  const right = W - 90 + 12 + step + 4;
  const mark = (value, name) => [text(right, y(value), name, 'start', 'soft'), text(right, y(value) + 12, withUnit(value, unit === '%' ? unit : ''))];
  return picture(192, `Control chart of ${values.length} points. Average ${withUnit(center, unit)}. ${where.length ? `Outside the limits: ${xName.toLowerCase()} ${where.join(', ')}.` : 'All points are inside the limits.'}`,
    stairs(upper), stairs(lower), line(x(0) - step, y(center), x(last) + step, y(center), 'center'),
    svg('polyline', { points: values.map((v, i) => `${x(i)},${y(v)}`).join(' '), class: 'link' }),
    ...values.map((v, i) => dot(x(i), y(v), out[i] ? 'dot out' : 'dot', out[i] ? 5 : 3)),
    ...mark(at(upper, last), 'upper'), ...mark(center, 'average'), ...mark(at(lower, last), 'lower'),
    text(x(0), 178, `${xName} 1`), text(x(last), 178, String(values.length), 'middle'), ...(unit && unit !== '%' ? [text(W, 178, `in ${unit}`, 'end', 'soft')] : []));
}

function bars({ unit, items, target, running }) {
  const total = items.reduce((sum, i) => sum + i.value, 0);
  const most = Math.max(...items.map((i) => i.value), target?.at ?? 0);
  const wide = (value) => (value / most) * (W - 8);
  let sum = 0;
  const parts = items.flatMap((item, i) => {
    const y = 14 + i * 38;
    sum += item.value;
    return [text(0, y, item.name), text(W, y, `${withUnit(Number(item.value.toFixed(1)), unit)}${running ? `, together ${Math.round((sum / total) * 100)}%` : ''}`, 'end'), svg('rect', { x: 0, y: y + 5, width: Math.max(2, wide(item.value)), height: 14, rx: 2, class: 'bar' })];
  });
  const height = items.length * 38 + (target ? 20 : 0);
  if (target) parts.push(line(wide(target.at), 16, wide(target.at), height - 16, 'limit'), text(wide(target.at), height - 3, `${target.name} ${withUnit(target.at, unit)}`, 'middle'));
  return picture(height, `Bars: ${items.map((i) => `${i.name} ${withUnit(Number(i.value.toFixed(1)), unit)}`).join(', ')}.${target ? ` ${target.name}: ${withUnit(target.at, unit)}.` : ''}`, ...parts);
}

/** The bell curve of a process between its specification limits. */
function curve({ unit, mean, sd, lower, upper }) {
  const edges = [mean - 4 * sd, mean + 4 * sd, lower, upper].filter((v) => v !== null);
  const x = scale(edges, 10, W - 10);
  const steps = Array.from({ length: 81 }, (_, i) => mean + (i / 10 - 4) * sd);
  const y = (v) => 140 - 100 * Math.exp(-(((v - mean) / sd) ** 2) / 2);
  const limit = (value, name) => (value === null ? [] : [line(x(value), 30, x(value), 140, 'limit'), text(x(value), 24, `${name} ${brief(value)}`, x(value) > W * 0.75 ? 'end' : x(value) < W * 0.25 ? 'start' : 'middle')]);
  return picture(162, `Bell curve with average ${withUnit(mean, unit)}.${lower === null ? '' : ` Lower limit ${brief(lower)}.`}${upper === null ? '' : ` Upper limit ${brief(upper)}.`}`,
    svg('path', { d: `M${steps.map((v) => `${x(v)} ${y(v)}`).join('L')}Z`, class: 'area' }), line(10, 140, W - 10, 140, 'grid'),
    line(x(mean), y(mean), x(mean), 140, 'center'), ...limit(lower, 'Lower'), ...limit(upper, 'Upper'), text(x(mean), 156, `average ${withUnit(mean, unit)}`, 'middle'));
}

function fish({ effect, bones }) {
  const parts = [line(4, 100, 224, 100, 'spine'), svg('rect', { x: 224, y: 78, width: 94, height: 44, rx: 6, class: 'head' })];
  effect.split(' ').forEach((word, i, all) => parts.push(text(271, 104 + (i - (all.length - 1) / 2) * 15, word, 'middle')));
  bones.forEach(([name, cause], i) => {
    const top = i < 3;
    const x = 4 + (i % 3) * 108;
    const y = top ? 26 : 174;
    const joint = 56 + (i % 3) * 78;
    parts.push(line(x + 22, y + (top ? 12 : -20), joint, 100, 'link'), text(x - 4, y - (top ? 12 : -10), name, 'start', 'strong'), text(x - 4, y + (top ? 4 : -6), cause, 'start', 'small'));
  });
  return picture(194, `Fishbone diagram for “${effect}”. ${bones.map(([name, cause]) => `${name}: ${cause}`).join('. ')}.`, ...parts);
}

const KINDS = { dots, pairs, scatter, run, bars, curve, fish };
export const draw = (plot) => KINDS[plot.type](plot);
