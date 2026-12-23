// A made-up comparison. The first three are the worked example in the README. S4 starts left out, so that you can see what putting it back does.
export const exampleWork = () => ({
  name: 'Example bracket order',
  weights: { delivery: 40, quality: 40, price: 20, lead: 0 },
  floor: 0.1,
  quantity: 1000,
  defectCost: 20,
  suppliers: [
    { name: 'Supplier S1', otd: 95, defects: 1, unit: 'percent', price: 10, freight: 0.2, other: null, lead: 14, included: true, notes: 'Local. Delivers twice a week.' },
    { name: 'Supplier S2', otd: 90, defects: 5000, unit: 'ppm', price: 9, freight: 1.6, other: null, lead: 35, included: true, notes: 'Ships from far away, so freight is high.' },
    { name: 'Supplier S3', otd: 98, defects: 2, unit: 'percent', price: 11, freight: 0, other: null, lead: 7, included: true, notes: 'Freight is in the price.' },
    { name: 'Supplier S4', otd: 80, defects: 0, unit: 'percent', price: 14, freight: 0, other: null, lead: 28, included: false, notes: 'New. No defects so far, in only a few deliveries.' },
  ],
});
