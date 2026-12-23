// Average wait for each number of servers. Without Chart.js this does nothing and the table remains.
import { UNITS, number, servers, time } from './format.js';

let live = null;
export const chartReady = () => typeof window.Chart === 'function';
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** Chart.js settings. Kept apart from the drawing so they can be tested. */
export function chartConfig(rows, { target, recommended, unit, colors }) {
  const { perHour, long } = UNITS[unit];
  const isPick = (point) => rows[point.dataIndex]?.c === recommended;
  return {
    type: 'line',
    data: {
      labels: rows.map((r) => r.c),
      datasets: [
        {
          label: 'Average wait',
          data: rows.map((r) => r.Wq * perHour),
          borderColor: colors.wait,
          backgroundColor: colors.wait,
          borderWidth: 2,
          pointRadius: (p) => (isPick(p) ? 8 : 4),
          pointHoverRadius: (p) => (isPick(p) ? 9 : 6),
        },
        {
          label: 'Your target',
          data: rows.map(() => target * perHour),
          borderColor: colors.target,
          backgroundColor: colors.target,
          borderWidth: 2,
          borderDash: [6, 4],
          pointRadius: 0,
          pointHoverRadius: 0,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: {
          title: { display: true, text: recommended ? `Servers (large dot: recommended, ${recommended})` : 'Servers', color: colors.muted },
          ticks: { color: colors.muted, maxRotation: 0, autoSkipPadding: 12 },
          grid: { display: false },
          border: { color: colors.line },
        },
        y: {
          beginAtZero: true,
          title: { display: true, text: `Average wait (${long})`, color: colors.muted },
          ticks: { color: colors.muted, maxTicksLimit: 7, callback: (v) => number(v, 3) },
          grid: { color: colors.line },
          border: { display: false },
        },
      },
      plugins: {
        legend: { labels: { color: colors.text, usePointStyle: true, pointStyle: 'line' } },
        tooltip: {
          callbacks: {
            title: (items) => servers(rows[items[0].dataIndex].c),
            label: (item) => `${item.dataset.label}: ${time(item.parsed.y / perHour, unit)}`,
          },
        },
      },
    },
  };
}

export function drawChart(canvas, rows, options) {
  if (!chartReady()) return false;
  live?.destroy();
  const colors = Object.fromEntries(['wait', 'target', 'text', 'muted', 'line'].map((name) => [name, css(`--${name}`)]));
  live = new window.Chart(canvas, chartConfig(rows, { ...options, colors }));
  return true;
}
