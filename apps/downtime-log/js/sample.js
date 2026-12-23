// Made-up numbers for the example: 2 machines over 10 shifts, a day and an evening shift on 5 working days.
import { dateText, newestFirst } from './model.js';

const MACHINES = { 'CNC mill': 90, 'Packing line': 4 }; // ideal seconds per part
const SHIFTS = { Day: '07:00', Evening: '15:00' };
const KIND = { Breakdown: 'breakdown', Changeover: 'planned', 'Planned maintenance': 'planned', Jam: 'unplanned', 'Material wait': 'unplanned', 'Quality hold': 'unplanned' };

// [working day, shift, machine, total, good, stops: reason, then minutes or a start and an end]
const ROWS = [
  [1, 'Day', 'CNC mill', 208, 201, ['Changeover', 35], ['Breakdown', '10:20', '11:12']],
  [1, 'Day', 'Packing line', 4710, 4602, ['Jam', 14], ['Jam', 9], ['Material wait', 32]],
  [1, 'Evening', 'CNC mill', 231, 226, ['Material wait', 18], ['Changeover', 28]],
  [1, 'Evening', 'Packing line', 4385, 4290, ['Breakdown', '17:05', '17:47'], ['Jam', 11], ['Changeover', 25]],
  [2, 'Day', 'CNC mill', 187, 180, ['Breakdown', '08:40', '10:15'], ['Changeover', 30]],
  [2, 'Day', 'Packing line', 5015, 4931, ['Jam', 8], ['Changeover', 22]],
  [2, 'Evening', 'CNC mill', 240, 236, ['Changeover', 32]],
  [2, 'Evening', 'Packing line', 4620, 4488, ['Quality hold', 24], ['Jam', 16], ['Material wait', 20]],
  [3, 'Day', 'CNC mill', 219, 214, ['Planned maintenance', 45], ['Changeover', 26]],
  [3, 'Day', 'Packing line', 4102, 4003, ['Breakdown', '11:30', '12:38'], ['Jam', 12], ['Jam', 7], ['Material wait', 15]],
  [3, 'Evening', 'CNC mill', 226, 219, ['Breakdown', '19:10', '19:41'], ['Changeover', 30]],
  [3, 'Evening', 'Packing line', 5122, 5040, ['Changeover', 24], ['Jam', 6]],
  [4, 'Day', 'CNC mill', 248, 244, ['Changeover', 29]],
  [4, 'Day', 'Packing line', 4987, 4899, ['Jam', 13], ['Changeover', 20], ['Material wait', 12]],
  [4, 'Evening', 'CNC mill', 212, 203, ['Quality hold', 38], ['Changeover', 27], ['Material wait', 22]],
  [4, 'Evening', 'Packing line', 4760, 4671, ['Breakdown', '20:15', '20:43'], ['Jam', 10], ['Changeover', 23]],
  [5, 'Day', 'CNC mill', 252, 249, ['Changeover', 25]],
  [5, 'Day', 'Packing line', 5230, 5158, ['Jam', 9], ['Changeover', 21]],
  [5, 'Evening', 'CNC mill', 235, 231, ['Breakdown', '16:25', '16:49'], ['Changeover', 27]],
  [5, 'Evening', 'Packing line', 5080, 4996, ['Jam', 15], ['Material wait', 19]],
];

/** The five working days before today, oldest first. */
function workingDays(now) {
  const days = [];
  for (let back = 1; days.length < 5; back++) {
    const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() - back);
    if (day.getDay() % 6) days.unshift(dateText(day));
  }
  return days;
}

export function exampleEntries(now) {
  const days = workingDays(now);
  return ROWS.map(([day, shift, machine, total, good, ...stops]) => ({
    date: days[day - 1], machine, shift, shiftStart: SHIFTS[shift], minutes: 480, idealSeconds: MACHINES[machine], total, good,
    stops: [
      { reason: 'Break', kind: 'schedule', start: '', end: '', minutes: 30 },
      ...stops.map(([reason, a, b]) => {
        const at = (t) => t.slice(0, 2) * 60 + +t.slice(3);
        return { reason, kind: KIND[reason], start: b ? a : '', end: b ?? '', minutes: b ? at(b) - at(a) : a };
      }),
    ],
  })).sort(newestFirst);
}
