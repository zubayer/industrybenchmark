// One table of shifts and one of stops. The shift_id column links them in Power BI or Tableau.
import { measure, results, tooFast } from './oee.js';

export const SHIFT_COLUMNS = ['shift_id', 'date', 'shift', 'machine', 'shift_length_min', 'not_scheduled_min', 'planned_production_min', 'stop_min', 'run_min',
  'ideal_cycle_sec', 'total_count', 'good_count', 'breakdowns', 'breakdown_min', 'availability', 'performance', 'quality', 'oee', 'check_data'];
export const STOP_COLUMNS = ['shift_id', 'date', 'shift', 'machine', 'reason', 'type', 'start', 'end', 'minutes'];

function cell(value) {
  if (value === null) return '';
  if (typeof value === 'number') return String(Number(value.toFixed(6)));
  // Text starting with one of these would run as a formula in a spreadsheet.
  const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
const table = (rows) => rows.map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n';
const id = (e) => `${e.date} ${e.shift} ${e.machine}`;

export function shiftsToCsv(entries) {
  return table([SHIFT_COLUMNS, ...entries.map((e) => {
    const m = measure(e);
    const r = results(m);
    return [id(e), e.date, e.shift, e.machine, e.minutes, m.notScheduled, m.planned, m.stopped, m.run,
      e.idealSeconds, e.total, e.good, m.breakdowns, m.repair, r.availability, r.performance, r.quality, r.oee, tooFast(m) ? 'yes' : 'no'];
  })]);
}

export function stopsToCsv(entries) {
  return table([STOP_COLUMNS, ...entries.flatMap((e) => e.stops.map((s) => [id(e), e.date, e.shift, e.machine, s.reason, s.kind, s.start, s.end, s.minutes]))]);
}
