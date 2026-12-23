// A made-up request. No real company, supplier or price is behind it.
import { emptyRequest } from './model.js';

export const exampleRequest = () => ({
  ...emptyRequest(),
  title: 'Case sealer for packing line 2',
  site: 'Example Plant, packing',
  person: 'A. Example, industrial engineer',
  equipment: '68,000', installation: '9,500', training: '2,500', other: '5,000',
  laborHours: '620', laborRate: '32', scrapUnits: '1,500', scrapCost: '2.40', downHours: '18', downCost: '150', maintenance: '4,000',
  life: '7', salvage: '8,000', marr: '12',
  purpose: 'Cases on packing line 2 are taped by hand. That takes 620 hours a year, spoils about 1,500 cases, and stops the line when nobody is free to tape.',
  options: '1. Keep taping by hand: nothing to buy, and the costs stay.\n2. Semi-automatic case sealer: this request.\n3. Fully automatic sealer: also needs a new conveyor, and this line is too slow to use it well.',
  basis: 'Hours from a time study on both shifts. The freed hours fill an open packing job. Spoiled cases and line stops from last year’s records.',
  recommendation: 'Approve option 2. There is little room if the savings fall short, so confirm the hours with a one-week trial before ordering.',
});
