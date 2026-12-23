// The S-curve. Without Chart.js it stays hidden and the table of status dates carries everything.
let live = null;
export const chartReady = () => typeof window.Chart === 'function';
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim();
const DAY = 86_400_000;
const at = (date) => Date.parse(date) / DAY; // days, so that uneven gaps between dates show as such

export function curveConfig(periods, colors, { dayName, money, short }) {
  const points = (key) => periods.filter((p) => p[key] !== null).map((p) => ({ x: at(p.date), y: p[key] }));
  const line = (key, label, color, more = {}) => ({ label, data: points(key), borderColor: color, backgroundColor: color, borderWidth: 2, pointRadius: periods.length > 40 ? 0 : 4, pointHoverRadius: 6, clip: false, ...more });
  const name = (x) => dayName(new Date(x * DAY).toISOString().slice(0, 10));
  return {
    type: 'line',
    data: {
      datasets: [
        line('ev', 'Earned (EV)', colors.earned),
        line('ac', 'Actual cost (AC)', colors.actual),
        line('pv', 'Planned (PV)', colors.muted, { borderDash: [6, 4], pointRadius: 0 }),
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: 'x', intersect: false },
      scales: {
        x: {
          type: 'linear', min: at(periods[0].date), max: at(periods.at(-1).date),
          afterBuildTicks: (axis) => { axis.ticks = periods.map((p) => ({ value: at(p.date) })); },
          ticks: { color: colors.muted, autoSkip: true, autoSkipPadding: 12, maxRotation: 0, callback: name },
          grid: { display: false }, border: { color: colors.line },
        },
        y: { min: 0, ticks: { color: colors.muted, maxTicksLimit: 6, callback: short }, grid: { color: colors.line }, border: { display: false } },
      },
      plugins: {
        legend: { labels: { color: colors.text, usePointStyle: true, pointStyle: 'line' } },
        tooltip: { callbacks: { title: ([item]) => (item ? name(item.parsed.x) : ''), label: (item) => `${item.dataset.label}: ${money(item.parsed.y)}` } },
      },
    },
  };
}

export function draw(canvas, periods, format) {
  live?.destroy();
  live = null;
  if (!chartReady()) return;
  const colors = Object.fromEntries(['earned', 'actual', 'text', 'muted', 'line'].map((name) => [name, css(name)]));
  live = new window.Chart(canvas, curveConfig(periods, colors, format));
}
