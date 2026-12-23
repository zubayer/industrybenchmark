// The two charts. Without Chart.js they stay hidden and the tables carry everything.
const live = {};
export const chartsReady = () => typeof window.Chart === 'function';
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
const percent = (share) => `${(share * 100).toFixed(1)}%`;

/** Long names break into lines so that they fit under a bar. */
const lines = (name) => name.split(' ').reduce((list, word) => {
  const last = list.at(-1);
  return last && last.length + word.length < 11 ? [...list.slice(0, -1), `${last} ${word}`] : [...list, word];
}, []);

function options(colors, { legend, label }) {
  return {
    responsive: true,
    maintainAspectRatio: false,
    animation: false,
    interaction: { mode: 'index', intersect: false },
    scales: {
      x: { ticks: { color: colors.muted, maxRotation: 45, autoSkipPadding: 8 }, grid: { display: false }, border: { color: colors.line } },
      y: { min: 0, max: 1, ticks: { color: colors.muted, stepSize: 0.25, callback: (v) => `${Math.round(v * 100)}%` }, grid: { color: colors.line }, border: { display: false } },
    },
    plugins: {
      legend: { display: legend, labels: { color: colors.text, boxWidth: 14, boxHeight: 10 } },
      tooltip: { callbacks: { label } },
    },
  };
}

/** Bars and the running total are both shares of all stop time, so one scale serves both. */
export function paretoConfig(rows, colors, duration) {
  const config = {
    data: {
      labels: rows.map((r) => lines(r.reason)),
      datasets: [
        { type: 'line', label: 'Running total', data: rows.map((r) => r.cumulative), borderColor: colors.total, backgroundColor: colors.total, borderWidth: 2, pointRadius: 4, pointHoverRadius: 6, clip: false },
        { type: 'bar', label: 'Share of stop time', data: rows.map((r) => r.share), backgroundColor: colors.bar, borderRadius: { topLeft: 4, topRight: 4 }, categoryPercentage: 0.9, barPercentage: 0.85, maxBarThickness: 64 },
      ],
    },
    options: options(colors, {
      legend: true,
      label: (item) => (item.datasetIndex ? `${duration(rows[item.dataIndex].minutes)}, ${percent(item.parsed.y)}` : `Running total: ${percent(item.parsed.y)}`),
    }),
  };
  config.options.scales.x.ticks.autoSkip = rows.length > 12; // name every bar while there is room
  return config;
}

export function trendConfig(days, colors, dayName) {
  const config = {
    type: 'line',
    data: {
      labels: days.map((d) => dayName(d.name)),
      datasets: [{ label: 'OEE', data: days.map((d) => d.oee), borderColor: colors.bar, backgroundColor: colors.bar, borderWidth: 2, pointRadius: days.length > 40 ? 0 : 4, pointHoverRadius: 6, clip: false }],
    },
    options: options(colors, { legend: false, label: (item) => `OEE: ${percent(item.parsed.y)}` }),
  };
  // Flagged data can pass 100%. Let the scale grow rather than hide it.
  config.options.scales.y = { ...config.options.scales.y, max: undefined, suggestedMax: 1 };
  return config;
}

export function draw(canvas, makeConfig, ...input) {
  live[canvas.id]?.destroy();
  delete live[canvas.id];
  if (!chartsReady()) return false;
  const colors = Object.fromEntries(['bar', 'total', 'text', 'muted', 'line'].map((name) => [name, css(name)]));
  live[canvas.id] = new window.Chart(canvas, makeConfig(input[0], colors, input[1]));
  return true;
}
