// A made-up line that fills and packs hand soap. The dates move with today, so the example always looks current.
import { addDays } from './dates.js';
import { emptyRecord } from './eightd.js';

const row = (number, step, fn, mode, effect, s, cause, o, controls, d, [rs, ro, rd] = [null, null, null]) => ({ number, step, fn, mode, effect, s, cause, o, controls, d, rs, ro, rd });

export function exampleProject(today) {
  const day = (n) => addDays(today, n);
  const action = (number, rowNumber, text, owner, due, status, done = '', notes = '') => ({ number, row: rowNumber, action: text, owner, due: due === null ? '' : day(due), status, done: done === '' ? '' : day(done), notes });
  const step = (notes = '', owner = '', due = '', done = '') => ({ notes, owner, due: due === '' ? '' : day(due), done: done === '' ? '' : day(done) });
  return {
    name: 'Example hand soap line',
    rows: [
      row('FM-001', 'Receive bottles', 'Bring clean bottles to the line', 'Dust inside the bottles', 'Specks in the soap, and the batch is filtered again', 6, 'Wrap torn on the way to the plant', 3, 'One pallet in five is looked at', 7),
      row('FM-002', 'Fill', 'Put 250 ml in each bottle', 'Too little soap', 'Customers complain that the bottle is not full', 5, 'Worn pump seal', 5, 'Five bottles are weighed every hour', 6),
      row('FM-003', 'Fill', 'Put 250 ml in each bottle', 'Too much soap', 'Soap on the thread, and a sticky cap', 4, 'Pump not reset after a size change', 4, 'Five bottles are weighed every hour', 6),
      row('FM-004', 'Fill', 'Put 250 ml in each bottle', 'Wrong scent', 'The run is reworked', 6, 'Hose connected to the wrong tank', 2, 'The operator smells the first bottle', 7),
      row('FM-005', 'Cap', 'Close the bottle tightly', 'Loose cap', 'Bottles leak in the box, and the order is refused', 8, 'Worn clutch on the capper', 4, 'Every cap is twisted by hand before packing', 5, [8, 2, 3]),
      row('FM-006', 'Cap', 'Close the bottle tightly', 'No cap', 'The bottle empties into the box', 7, 'Cap chute runs dry', 3, 'A camera checks every bottle', 3),
      row('FM-007', 'Label', 'Show what is in the bottle', 'Label of another product', 'Someone with an allergy uses it and gets a skin reaction', 9, 'Old labels left on the reel holder', 1, 'A scanner reads the reel before it can be loaded', 2),
      row('FM-008', 'Label', 'Show what is in the bottle', 'Crooked label', 'Looks careless on the shelf', 3, 'Bottle guide out of line', 5, 'A camera at the packing step checks every label', 4),
      row('FM-009', 'Pack', 'Put 12 bottles in each case', 'Bottle missing from the case', 'The store claims a credit', 5, 'Bottle falls over at the turn', 3, 'Every case is weighed at the end of the line', 4),
      row('FM-010', 'Pack', 'Fold and close the case', 'Hand caught in the case folder', 'The operator is badly hurt', 10, 'Reaching in to clear a jam', 2, 'The folder stops when its door is opened', 3),
    ],
    actions: [
      action('A-001', 'FM-005', 'Replace the clutch and add it to the maintenance list', 'Dana', -20, 'Done', -21),
      action('A-002', 'FM-005', 'Check the twist force of every cap with a tester', 'Lee', -12, 'Done', -10),
      action('A-003', 'FM-010', 'Add a light curtain in front of the folder', 'Lee', -3, 'In progress', '', 'The part is ordered.'),
      action('A-004', 'FM-002', 'Change the pump seal every 200 hours', 'Dana', 6, 'Planned'),
      action('A-005', 'FM-001', 'Ask the supplier for a second layer of wrap', '', null, 'Planned'),
    ],
    records: [
      {
        ...emptyRecord(), number: '8D-001', title: 'Leaking bottles in a store order', lead: 'Dana', opened: day(-34), rows: ['FM-005'],
        steps: [
          step('A store refused 40 cases because of leaks. Stop shipping this size until bad ones can be sorted out.', 'Dana', -33, -34),
          step('Dana: maintenance. Lee: engineering. Sam: line operator. Kim: quality.', 'Dana', -33, -33),
          step('62 of 480 bottles leaked, all from the night shift of one day, all closed on capper 2.', 'Kim', -31, -31),
          step('Every bottle in stock was twisted by hand. 118 loose ones were taken out.', 'Kim', -30, -29),
          step('With the worn clutch, 9 of 50 caps were loose. With a new one, 0 of 50.', 'Lee', -25, -25),
          step('New clutch, plus a tester for every cap. In a trial, the tester found all 20 loose caps that were put in on purpose.', 'Lee', -20, -21),
          step('Both run since the clutch was changed. No leaks in the next 30 cases that were opened.', 'Lee', -8, -9),
          step('Add wear parts of all machines to the maintenance list, and update the PFMEA.', 'Dana', 4),
          step('', 'Kim', 10),
        ],
        whys: ['Soap leaked from the cap.', 'The cap was not tight.', 'The clutch on the capper slipped.', 'It was worn and nobody had checked it.', 'It was never on the maintenance list.'],
        kind: 'Method', root: 'New machines are put to work without adding their wear parts to the maintenance list.', escape: 'A cap that is only slightly loose still feels tight by hand.',
      },
      {
        ...emptyRecord(), number: '8D-002', title: 'Bottles under 250 ml', lead: 'Kim', opened: day(-6), rows: ['FM-002'],
        steps: [
          step('Two hourly checks in a row were low.', 'Kim', -5, -6),
          step('Kim: quality. Sam: line operator. Dana: maintenance.', 'Kim', -5, -5),
          step('Bottles from pump 3 hold 241 to 246 ml. The other pumps are fine.', 'Sam', -4, -4),
          step('Weigh every bottle from pump 3 until it is repaired.', 'Sam', -2),
          step('', 'Dana', 3), step(), step(), step(), step(),
        ],
      },
    ],
  };
}
