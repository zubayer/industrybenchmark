// The yamazumi chart (Chart.js) and the precedence diagram (SVG).
import { diagramLayout } from './graph.js';

export const number = (value, digits = 2) => value.toLocaleString('en-US', { maximumFractionDigits: digits });
export const UNITS = { s: { short: 's', long: 'seconds', perMinute: 60 }, min: { short: 'min', long: 'minutes', perMinute: 1 } };
export const amount = (value, unit) => `${number(value, unit === 'min' ? 3 : 2)} ${UNITS[unit].short}`;

const live = new Map();
export const chartReady = () => typeof window.Chart === 'function';
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** Task IDs inside the bars, where they fit, and the takt line across the whole chart. */
const labels = (takt, unit, colors) => ({
  id: 'labels',
  afterDatasetsDraw(chart) {
    const { ctx, data, chartArea, scales } = chart;
    ctx.save();
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = colors.onBar;
    data.datasets.forEach((set, k) => chart.getDatasetMeta(k).data.forEach((bar, i) => {
      const task = set.tasks[i];
      if (!task) return;
      const height = Math.abs(bar.base - bar.y);
      const size = Math.min(13, height - 4);
      if (size < 9) return;
      ctx.font = `600 ${size}px system-ui, sans-serif`;
      if (ctx.measureText(task.id).width <= bar.width - 6) ctx.fillText(task.id, bar.x, (bar.base + bar.y) / 2);
    }));
    const y = scales.y.getPixelForValue(takt);
    ctx.strokeStyle = colors.takt;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(chartArea.left, y);
    ctx.lineTo(chartArea.right, y);
    ctx.stroke();
    ctx.fillStyle = colors.text;
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText(`Takt ${amount(takt, unit)}`, chartArea.right, y - 11);
    ctx.restore();
  },
});

/** Chart.js settings. Layer k holds the k-th task of every station. Kept apart from the drawing so they can be tested. */
export function yamazumiConfig(stations, { takt, unit, colors }) {
  const layers = Math.max(...stations.map((s) => s.tasks.length));
  return {
    type: 'bar',
    data: {
      labels: stations.map((_, i) => i + 1),
      datasets: Array.from({ length: layers }, (_, k) => ({
        tasks: stations.map((s) => s.tasks[k] ?? null),
        data: stations.map((s) => s.tasks[k]?.time ?? null),
        backgroundColor: colors.bar,
        hoverBackgroundColor: colors.bar,
        borderColor: colors.surface,
        borderWidth: { bottom: k ? 2 : 0 }, // a gap between tasks that leaves the station's top edge exact
        borderSkipped: false,
        maxBarThickness: 64,
        categoryPercentage: 0.86,
        barPercentage: 1,
      })),
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: { stacked: true, title: { display: true, text: 'Station', color: colors.muted }, ticks: { color: colors.muted, maxRotation: 0 }, grid: { display: false }, border: { color: colors.line } },
        y: {
          stacked: true,
          beginAtZero: true,
          max: takt * 1.15,
          title: { display: true, text: `Time (${UNITS[unit].long})`, color: colors.muted },
          // The top of the scale is an uneven number, so it gets no label.
          ticks: { color: colors.muted, maxTicksLimit: 7, includeBounds: false, callback: (v) => number(v, 3) },
          grid: { color: colors.line },
          border: { display: false },
        },
      },
      plugins: {
        legend: { display: false },
        tooltip: {
          displayColors: false,
          filter: (item) => Boolean(item.dataset.tasks[item.dataIndex]),
          callbacks: {
            title: ([item]) => (item ? `Station ${item.dataIndex + 1}: ${amount(stations[item.dataIndex].time, unit)}, ${amount(stations[item.dataIndex].idle, unit)} idle` : ''),
            label: (item) => { const t = item.dataset.tasks[item.dataIndex]; return `${t.id} ${t.description}`.trim() + `: ${amount(t.time, unit)}`; },
          },
        },
      },
    },
    plugins: [labels(takt, unit, colors)],
  };
}

/** Draws into `canvas`. Without Chart.js this does nothing and the table remains. */
export function drawYamazumi(canvas, stations, options) {
  if (!chartReady()) return false;
  live.get(canvas)?.destroy();
  const colors = Object.fromEntries(['bar', 'takt', 'surface', 'text', 'muted', 'line'].map((name) => [name, css(`--${name}`)]));
  colors.onBar = css('--on-bar');
  live.set(canvas, new window.Chart(canvas, yamazumiConfig(stations, { ...options, colors })));
  return true;
}

/** An arrow through its lanes: curves between columns, straight across each lane. */
function arrowPath(points) {
  const parts = [`M${points[0].join(' ')}`];
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    const middle = (x0 + x1) / 2;
    parts.push(i % 2 ? `C${middle} ${y0} ${middle} ${y1} ${x1} ${y1}` : `L${x1} ${y1}`);
  }
  return parts.join('');
}

const shorten = (text, most) => ([...text].length > most ? `${[...text].slice(0, most - 1).join('')}…` : text);

/** Tasks as boxes in columns, arrows from each task to what waits for it. `stationOf` maps a task ID to its station number. */
export function drawDiagram(tasks, stationOf, unit) {
  const layout = diagramLayout(tasks, { nodeWidth: 84, nodeHeight: 64 });
  const make = (tag, attributes, ...children) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [name, value] of Object.entries(attributes)) node.setAttribute(name, value);
    node.append(...children);
    return node;
  };
  const text = (x, y, className, value) => make('text', { x, y, class: className, 'text-anchor': 'middle' }, value);
  return make('svg', { width: layout.width, height: layout.height, viewBox: `0 0 ${layout.width} ${layout.height}`, role: 'img', 'aria-label': 'Precedence diagram. The task list and station tables hold the same information.' },
    ...layout.arrows.flatMap(({ points }) => {
      const [x, y] = points.at(-1);
      return [
        make('path', { d: arrowPath([...points.slice(0, -1), [x - 6, y]]), class: 'd-arrow' }),
        make('path', { d: `M${x} ${y}l-8 -4.5v9z`, class: 'd-head' }),
      ];
    }),
    ...layout.nodes.map(({ task, x, y, width, height }) => make('g', {},
      make('title', {}, `${task.id} ${task.description}`.trim()),
      make('rect', { x, y, width, height, rx: 6, class: 'd-box' }),
      text(x + width / 2, y + 19, 'd-id', shorten(task.id, 8)),
      text(x + width / 2, y + 36, 'd-note', amount(task.time, unit)),
      text(x + width / 2, y + 53, 'd-note', `Station ${stationOf.get(task.id)}`))));
}
