// A made-up project, dated around today so that some items are always open and some overdue.
import { addDays, monthEnd } from './dates.js';

export function exampleProject(today) {
  const ago = (days) => addDays(today, -days);
  // The last full month is the latest status date.
  const month = (n) => monthEnd(today, n - 1);
  const party = { a: 'Architect', e: 'Engineer', o: 'Owner', c: 'General contractor', s: 'Subcontractor' };
  const item = (number, title, sent, due, status, closed, ball, notes = '') => ({ number, title, sent, due, status, closed, ball: party[ball] ?? '', notes });
  const change = (cost, days, ...rest) => { const { number, title, ...more } = item(...rest); return { number, title, cost, days, ...more }; };
  const punch = (number, title, location, trade, status, photo = '') => ({ number, title, location, trade, status, photo, notes: '' });
  const period = (n, pv, ev = null, ac = null) => ({ date: month(n), pv, ev, ac, fell: false });

  return {
    name: 'Clinic fit-out (made-up example)',
    budget: 480_000,
    rfis: [
      item('RFI-001', 'Ceiling height in corridor B', ago(96), ago(86), 'Closed', ago(88), 'c'),
      item('RFI-002', 'Floor box location in exam room 3', ago(71), ago(61), 'Closed', ago(57), 'c'),
      item('RFI-003', 'Duct clashes with beam at grid C4', ago(40), ago(30), 'Answered', ago(33), 'c', 'Answer: lower the duct by 4 inches.'),
      item('RFI-004', 'Door hardware for the storage room', ago(17), ago(7), 'Open', '', 'a', 'The lead time is 5 weeks, so the answer is needed before ordering.'),
      item('RFI-005', 'Panel schedule doesn’t match sheet E-201', ago(12), ago(2), 'Open', '', 'e'),
      item('RFI-006', 'Wall finish behind the reception desk', ago(4), addDays(today, 6), 'Open', '', 'a'),
    ],
    submittals: [
      item('SUB-001', 'Light fixtures', ago(83), ago(69), 'Approved', ago(72), 'c'),
      item('SUB-002', 'Fire doors and frames', ago(58), ago(44), 'Approved as noted', ago(41), 'c'),
      item('SUB-003', 'Rooftop air handler', ago(30), ago(9), 'Revise and resubmit', '', 's', 'The vibration mounts are missing from the drawing.'),
      item('SUB-004', 'Acoustic ceiling tiles', ago(10), addDays(today, 4), 'In review', '', 'a'),
      item('SUB-005', 'Epoxy floor sample', ago(6), addDays(today, 8), 'In review', '', 'a'),
    ],
    changes: [
      change(12_400, 4, 'CO-001', 'Added data outlets in the exam rooms', addDays(month(-2), -21), addDays(month(-2), -7), 'Approved', addDays(month(-2), -9), 'o'),
      change(-3_200, 0, 'CO-002', 'Standard tile in place of stone', addDays(month(-1), -18), '', 'Approved', addDays(month(-1), -10), 'o'),
      change(5_600, 2, 'CO-003', 'Glass partition in the waiting area', ago(35), ago(21), 'Rejected', ago(24), 'o'),
      change(8_750, 3, 'CO-004', 'Lower the duct at grid C4', ago(20), ago(5), 'Pending', '', 'o', 'Follows from RFI-003.'),
      change(null, null, 'CO-005', 'Second emergency exit sign', ago(3), addDays(today, 11), 'Pending', '', 's', 'Waiting for the subcontractor’s price.'),
    ],
    punch: [
      punch('P-001', 'Paint scratches on the door frame', 'Exam room 1', 'Painting', 'Closed'),
      punch('P-002', 'Loose outlet cover', 'Corridor B', 'Electrical', 'Closed'),
      punch('P-003', 'Ceiling tile out of line', 'Waiting area', 'Ceilings', 'Ready to check', 'Taken from the entrance, facing east'),
      punch('P-004', 'Tap drips', 'Staff room', 'Plumbing', 'Open', 'Close-up of the handle'),
      punch('P-005', 'Gap in the floor trim', 'Exam room 3', 'Flooring', 'Open'),
      punch('P-006', 'Switch label missing', 'Electrical room', 'Electrical', 'Open'),
    ],
    periods: [
      period(-4, 45_000, 35_000, 36_500), period(-3, 118_000, 96_000, 101_000), period(-2, 218_000, 178_000, 189_500),
      period(-1, 306_000, 255_000, 273_000), period(0, 376_000, 318_000, 341_000),
      period(1, 436_000), period(2, 474_000), period(3, 489_200),
    ],
  };
}
