/* SAMPLE PLAN: made-up products, machines and times for demonstration only.
   The bench time of the bracket kit comes from the made-up study in sample-data.js. */
window.CAPACITY_SAMPLE = {
  isSample: true,
  name: 'Bracket shop, one week (SAMPLE PLAN)',
  operatorMinutes: 2150,
  demandChange: 0,
  resources: [
    { id: 'r1', name: 'Laser cutter', machines: 1, shifts: 2, minutes: 450, days: 5, efficiency: 85 },
    { id: 'r2', name: 'Press brake', machines: 1, shifts: 2, minutes: 450, days: 5, efficiency: 85 },
    { id: 'r3', name: 'Assembly bench', machines: 2, shifts: 1, minutes: 430, days: 5, efficiency: 90 },
    { id: 'r4', name: 'Packing', machines: 1, shifts: 1, minutes: 430, days: 5, efficiency: 90 }
  ],
  products: [
    { id: 'p1', name: 'Bracket kit', demand: 2400, steps: [
      { resource: 'r1', minutes: 0.6, study: '' }, { resource: 'r2', minutes: 0.9, study: '' },
      { resource: 'r3', minutes: 0.689, study: 's1' }, { resource: 'r4', minutes: 0.25, study: '' }] },
    { id: 'p2', name: 'Shelf set', demand: 900, steps: [
      { resource: 'r1', minutes: 1.1, study: '' }, { resource: 'r2', minutes: 1.6, study: '' },
      { resource: 'r3', minutes: 1.5, study: '' }, { resource: 'r4', minutes: 0.5, study: '' }] },
    { id: 'p3', name: 'Wall mount', demand: 600, steps: [
      { resource: 'r1', minutes: 0.9, study: '' }, { resource: 'r2', minutes: 0.7, study: '' },
      { resource: 'r3', minutes: 1, study: '' }, { resource: 'r4', minutes: 0.3, study: '' }] }
  ],
  studies: [
    { id: 's1', name: 'Bracket kit assembly (SAMPLE DATA)', operation: 'Assemble one bracket kit at a bench station', date: '',
      seconds: 41.351125, isSample: true, missing: 0, enough: false }
  ]
};
