// Chart.js helpers. If Chart.js did not load, every function here quietly does nothing.

const live = new Map();
export const chartsReady = () => typeof window.Chart === 'function';
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const number = (value, digits = 0) => value.toLocaleString('en-US', { maximumFractionDigits: digits });
export const money = (value) => value.toLocaleString('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });

/** Draws a labelled vertical line at an x value (used to mark the EOQ). */
const verticalMark = {
  id: 'verticalMark',
  afterDatasetsDraw(chart, _args, options) {
    if (!options?.label) return;
    const { ctx, chartArea: area, scales } = chart;
    const x = scales.x.getPixelForValue(options.value);
    ctx.save();
    ctx.strokeStyle = options.color;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(x, area.top);
    ctx.lineTo(x, area.bottom);
    ctx.stroke();
    ctx.fillStyle = options.color;
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText(options.label, x + 6, area.top + 12);
    ctx.restore();
  },
};

function draw(id, config) {
  if (!chartsReady()) return;
  live.get(id)?.destroy();
  live.set(id, new window.Chart(document.getElementById(id), config));
}

function baseOptions({ xTitle, yTitle, yFormat, xType, xFormat }) {
  const text = css('--muted');
  const grid = css('--line');
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    interaction: { mode: 'index', intersect: false },
    scales: {
      x: {
        type: xType,
        title: { display: true, text: xTitle, color: text },
        ticks: { color: text, maxRotation: 60, autoSkipPadding: 12, includeBounds: false, ...(xFormat && { callback: xFormat }) },
        grid: { display: false },
        border: { color: grid },
      },
      y: {
        beginAtZero: true,
        title: { display: true, text: yTitle, color: text },
        ticks: { color: text, callback: yFormat },
        grid: { color: grid },
        border: { display: false },
      },
    },
    plugins: {
      legend: { labels: { color: css('--text'), usePointStyle: true, pointStyle: 'line' } },
      tooltip: { callbacks: {} },
    },
  };
}

const line = (label, data, color, extra = {}) => ({
  type: 'line', label, data, borderColor: color, backgroundColor: color, borderWidth: 2, pointRadius: 0, pointHoverRadius: 5, ...extra,
});

export function costChart(curve, eoq) {
  const points = (key) => curve.map((p) => ({ x: p.quantity, y: p[key] }));
  const options = baseOptions({
    xTitle: 'Order quantity (units)', yTitle: 'Cost per year', yFormat: money, xType: 'linear', xFormat: (v) => number(v),
  });
  options.scales.x.min = 0;
  options.scales.x.max = curve.at(-1).quantity;
  options.plugins.tooltip.callbacks = {
    title: (items) => `Order ${number(items[0].parsed.x)} units`,
    label: (item) => `${item.dataset.label}: ${money(item.parsed.y)}`,
  };
  options.plugins.verticalMark = { value: eoq, label: `EOQ ${number(eoq)}`, color: css('--text') };
  draw('cost-chart', {
    type: 'line',
    data: {
      datasets: [
        line('Total', points('total'), css('--series-1'), { borderWidth: 3 }),
        line('Ordering', points('ordering'), css('--series-2')),
        line('Holding', points('holding'), css('--series-3')),
      ],
    },
    options,
    plugins: [verticalMark],
  });
}

export function stockChart(log, level, levelName) {
  const options = baseOptions({
    xTitle: 'Day', yTitle: 'Units on hand', yFormat: (v) => number(v), xType: 'linear', xFormat: (v) => number(v),
  });
  options.scales.x.min = 0;
  options.scales.x.max = log.length;
  options.plugins.tooltip.callbacks = {
    title: (items) => `Day ${items[0].parsed.x}`,
    label: (item) => `${item.dataset.label}: ${number(item.parsed.y)}`,
  };
  draw('stock-chart', {
    type: 'line',
    data: {
      datasets: [
        line('Closing stock', log.map((d) => ({ x: d.day, y: d.closing })), css('--series-1')),
        line(levelName, log.map((d) => ({ x: d.day, y: level })), css('--series-2'), { borderDash: [6, 4] }),
      ],
    },
    options,
  });
}

/** Bars and running total share one percent axis, so the two can be read against each other. */
export function paretoChart(rows) {
  const short = (text) => (text.length > 16 ? `${text.slice(0, 15)}…` : text);
  const options = baseOptions({ xTitle: 'Item, highest value first', yTitle: 'Share of yearly value', yFormat: (v) => `${v}%`, xType: 'category' });
  options.scales.y.max = 100;
  options.plugins.tooltip.callbacks = {
    title: (items) => `${rows[items[0].dataIndex].item} (class ${rows[items[0].dataIndex].class})`,
    label: (item) => `${item.dataset.label}: ${number(item.parsed.y, 1)}%`,
  };
  options.plugins.legend.labels = { color: css('--text'), usePointStyle: true, boxHeight: 7 };
  draw('pareto-chart', {
    data: {
      labels: rows.map((r) => short(r.item)),
      datasets: [
        line('Running total', rows.map((r) => r.cumulative), css('--series-2'), { pointRadius: 3, pointStyle: 'circle', clip: false }),
        {
          type: 'bar', label: 'Item share', data: rows.map((r) => r.share), backgroundColor: css('--series-1'),
          borderRadius: 4, maxBarThickness: 32, pointStyle: 'rect',
        },
      ],
    },
    options,
  });
}
