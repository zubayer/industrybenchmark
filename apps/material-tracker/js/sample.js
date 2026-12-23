// A made-up server room job. The dates move with today, so the example always looks current.
import { addDays } from './dates.js';

export function exampleProject(today) {
  const day = (n) => (n === null ? '' : addDays(today, n));
  const line = (po, number, item, supplier, quantity, [ordered, promised, actual = null], status, { part = null, owner = false, notes = '' } = {}) => ({
    po, line: number, item, supplier, quantity, ordered: day(ordered), promised: day(promised), status, part, actual: day(actual), owner, notes,
  });
  return {
    name: 'Example server room job',
    lines: [
      line('4501', 1, 'Main switchboard, 2000 A', 'Example Switchgear', 1, [-150, -12], 'Shipped', { owner: true, notes: 'New date from the supplier: next week. The crane is booked for the old date.' }),
      line('4501', 2, 'Distribution panel, 400 A', 'Example Switchgear', 4, [-150, -20, -15], 'Received', { owner: true }),
      line('4501', 3, 'Transformer, 500 kVA', 'Example Switchgear', 2, [-150, -30, -30], 'Received', { owner: true }),
      line('4502', 1, 'Server room air handler', 'Example Cooling', 6, [-90, -8, -10], 'Received', { owner: true }),
      line('4502', 2, 'Chilled water pump', 'Example Cooling', 2, [-90, -6, -6], 'Received'),
      line('4502', 3, 'Pipe insulation, box', 'Example Cooling', 40, [-30, 2], 'Shipped'),
      line('4503', 1, 'Copper cable 500 kcmil, reel', 'Example Cable', 12, [-60, -3], 'Partial', { part: 8, notes: '4 reels are still at the mill.' }),
      line('4503', 2, 'Cable tray, 10 ft', 'Example Cable', 150, [-60, -25, -22], 'Received'),
      line('4503', 3, 'Ground bar kit', 'Example Cable', 10, [-60, -25, -25], 'Received'),
      line('4504', 1, 'Equipment rack', 'Example Steel', 24, [-45, -14, -15], 'Received'),
      line('4504', 2, 'Raised floor panel', 'Example Steel', 320, [-45, 0], 'Shipped'),
      line('4504', 3, 'Seismic anchor kit', 'Example Steel', 24, [-45, 12], 'Ordered'),
      line('4505', 1, 'Temperature sensor', 'Example Controls', 36, [-20, 5], 'Ordered'),
      line('4505', 2, 'Control panel for the cooling', 'Example Controls', 1, [-20, null], 'Ordered', { owner: true, notes: 'The supplier has not given a date yet.' }),
      line('4505', 3, 'Backup battery cabinet', 'Example Controls', 2, [-20, 30], 'Ordered', { owner: true }),
    ],
  };
}
