// Gantt chart as SVG. `ganttLayout` is pure and tested; `drawGantt` turns it into elements.

const NARROW = 620;
const COLORS = {
  critical: '#ec4647', normal: '#257de0', float: '#b4bac4', grid: '#dcdfe4', text: '#191919', muted: '#5c5c5c', surface: '#ffffff',
};
export const formatDays = (value) => value.toLocaleString('en-US', { maximumFractionDigits: 2 });
/** "1 day", "2.5 days" */
export const days = (value) => `${formatDays(value)} ${formatDays(value) === '1' ? 'day' : 'days'}`;

/** About `count` round steps (1, 2, 5, 10...) from 0 up to `max`. */
export function ticks(max, count) {
  if (!(max > 0)) return [0];
  const rough = max / Math.max(1, count);
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((k) => k * power).find((s) => s >= rough * 0.999);
  const list = [];
  for (let i = 0; i * step <= max * 1.0001; i++) list.push(Number((i * step).toPrecision(12)));
  return list;
}

/** Shorten text to a pixel width, using an average letter width. */
const fit = (text, width, letter = 7.4) => {
  const room = Math.max(4, Math.floor(width / letter));
  const letters = [...text];
  return letters.length <= room ? text : `${letters.slice(0, room - 1).join('').trimEnd()}…`;
};

export function ganttLayout(result, width) {
  const narrow = width < NARROW;
  const left = narrow ? 8 : 230;
  const right = narrow ? 12 : 24;
  const rowHeight = narrow ? 46 : 32;
  const top = 34;
  const plot = width - left - right;
  const x = (day) => left + (result.duration > 0 ? (day / result.duration) * plot : 0);
  const height = top + result.activities.length * rowHeight + 10;

  const bars = result.activities.map((item, i) => {
    const rowTop = top + i * rowHeight;
    const barHeight = narrow ? 14 : 16;
    const y = narrow ? rowTop + 24 : rowTop + (rowHeight - barHeight) / 2;
    const title = item.name ? `${item.id}  ${item.name}` : item.id;
    return {
      item,
      row: { y: rowTop, height: rowHeight },
      label: { x: narrow ? left : 8, y: narrow ? rowTop + 17 : rowTop + rowHeight / 2 + 5, text: fit(title, narrow ? plot : left - 20) },
      bar: { x: x(item.es), y, width: x(item.ef) - x(item.es), height: barHeight },
      // Float runs from the earliest to the latest finish.
      tail: item.totalFloat > 0 ? { x: x(item.ef), y: y + barHeight / 2 - 3, width: x(item.lf) - x(item.ef), height: 6 } : null,
      milestone: item.duration === 0,
    };
  });
  const axis = ticks(result.duration, Math.max(3, Math.floor(plot / 70))).map((day) => ({ day, x: x(day) }));
  return { width, height, top, left, right, bars, axis };
}

export const describe = (x) =>
  `${x.id}${x.name ? ` ${x.name}` : ''}: ${days(x.duration)}, from day ${formatDays(x.es)} to day ${formatDays(x.ef)}. ${
    x.critical ? 'Critical, no float.' : `Can slip ${days(x.totalFloat)}.`}`;

/**
 * Build the SVG. Colors are set as attributes so a downloaded file looks right on its own;
 * on the page, CSS classes replace them to follow light and dark mode.
 */
export function drawGantt(result, width, { document, standalone = false }) {
  const layout = ganttLayout(result, width);
  const legend = standalone ? 34 : 0;
  const make = (tag, attributes, text) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, typeof value === 'number' ? Number(value.toFixed(2)) : value);
    if (text !== undefined) node.textContent = text;
    return node;
  };
  const svg = make('svg', {
    viewBox: `0 0 ${layout.width} ${layout.height + legend}`, width: layout.width, height: layout.height + legend,
    'font-family': 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif', 'font-size': 14, role: 'img',
    'aria-label': `Gantt chart, ${days(result.duration)}. The schedule table has the same figures.`,
  });
  if (standalone) svg.append(make('rect', { width: '100%', height: '100%', fill: COLORS.surface }));

  const bottom = layout.height - 6;
  for (const { day, x } of layout.axis) {
    svg.append(
      make('line', { x1: x, x2: x, y1: layout.top - 6, y2: bottom, stroke: COLORS.grid, class: 'g-grid' }),
      make('text', { x, y: 18, 'text-anchor': day === 0 ? 'start' : x > layout.width - 30 ? 'end' : 'middle', 'font-size': 12, fill: COLORS.muted, class: 'g-muted' }, day === 0 ? 'Day 0' : formatDays(day)),
    );
  }

  for (const { item, row, label, bar, tail, milestone } of layout.bars) {
    const kind = item.critical ? 'critical' : 'normal';
    const group = make('g', { class: 'g-row', 'data-id': item.id });
    group.append(
      make('title', {}, describe(item)),
      make('rect', { x: 0, y: row.y, width: layout.width, height: row.height, fill: 'transparent', class: 'g-hit' }),
      make('text', { x: label.x, y: label.y, fill: COLORS.text, class: 'g-text', 'font-weight': item.critical ? 700 : 400 }, label.text),
    );
    if (tail) group.append(make('rect', { ...tail, rx: 3, fill: COLORS.float, class: 'g-float' }));
    if (milestone) {
      const middle = bar.y + bar.height / 2;
      const size = bar.height / 2;
      const cx = Math.min(Math.max(bar.x, size), layout.width - size);
      group.append(make('path', { d: `M${cx} ${middle - size}l${size} ${size}l${-size} ${size}l${-size} ${-size}z`, fill: COLORS[kind], class: `g-${kind}` }));
    } else {
      group.append(make('rect', { ...bar, width: Math.max(bar.width, 2), rx: 3, fill: COLORS[kind], class: `g-${kind}` }));
    }
    svg.append(group);
  }

  if (standalone) {
    let x = layout.left;
    const y = layout.height + 14;
    for (const [color, text] of [[COLORS.critical, 'Critical (bold name)'], [COLORS.normal, 'Has float'], [COLORS.float, 'Float: how far it can slip']]) {
      svg.append(make('rect', { x, y: y - 10, width: 14, height: 12, rx: 3, fill: color }), make('text', { x: x + 20, y, 'font-size': 12, fill: COLORS.muted }, text));
      x += 40 + text.length * 6.6;
    }
  }
  return svg;
}
