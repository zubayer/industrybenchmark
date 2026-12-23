/* SAMPLE DATA: made-up readings for demonstration only.
   Not measured in a real plant. Replace with your own study. */
window.TIME_STUDY_SAMPLE = {
  isSample: true,
  name: 'Bracket kit assembly (SAMPLE DATA)',
  operation: 'Assemble one bracket kit at a bench station',
  observer: 'Observer A',
  date: '',
  allowanceP: 5, allowanceF: 4, allowanceD: 5,
  basis: 'normal',
  z: 1.96, accuracy: 0.05, k: 2, excludeFlagged: false,
  shiftMinutes: 480, breakMinutes: 50, demandPerShift: 600,
  elements: [
    { name: 'Get base plate from bin', frequency: 1, rating: 105,
      readings: [6.2, 5.8, 6.5, 6.0, 6.1, 5.9, 6.4, 6.3, 6.0, 5.7, 6.2, 6.1] },
    { name: 'Place in fixture and clamp', frequency: 1, rating: 100,
      readings: [4.1, 4.4, 3.9, 4.2, 4.0, 4.3, 4.1, 4.5, 4.0, 4.2, 4.1, 4.3] },
    { name: 'Insert and drive 4 screws', frequency: 1, rating: 95,
      readings: [18.5, 19.2, 17.8, 18.9, 26.9, 18.1, 18.7, 19.4, 18.3, 18.8, 18.0, 19.1] },
    { name: 'Inspect and place in tote', frequency: 1, rating: 100,
      readings: [5.0, 5.3, 4.8, 5.1, 5.2, 4.9, 5.0, 5.4, 5.1, 4.9, 5.2, 5.0] },
    { name: 'Swap full tote (every 10 units)', frequency: 0.1, rating: 100,
      readings: [22.0, 25.0, 20.5, 23.5] }
  ]
};
