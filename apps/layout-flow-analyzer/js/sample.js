// Made-up examples. data/ holds the first one as files.
const plan = (rows, lanes) => ({
  departments: rows.map(([name, Ax, Ay, Bx, By]) => ({ name, Ax: String(Ax), Ay: String(Ay), Bx: String(Bx), By: String(By) })),
  trips: rows.map(([from]) => rows.map(([to]) => String(lanes[from]?.[to] ?? ''))),
});

export const EXAMPLES = {
  shop: {
    name: 'metal shop example',
    ...plan([
      ['Stores', 20, 20, 20, 20],
      ['Cutting', 60, 60, 60, 20],
      ['Drilling', 100, 20, 100, 20],
      ['Welding', 140, 60, 140, 20],
      ['Painting', 60, 20, 140, 60],
      ['Assembly', 20, 60, 60, 60],
      ['Inspection', 100, 60, 20, 60],
      ['Packing', 140, 20, 100, 60],
    ], {
      Stores: { Cutting: 40, Assembly: 22, Packing: 10 },
      Cutting: { Drilling: 24, Welding: 14 },
      Drilling: { Welding: 18, Assembly: 6 },
      Welding: { Painting: 30 },
      Painting: { Assembly: 28 },
      Assembly: { Inspection: 36 },
      Inspection: { Packing: 34, Assembly: 4, Welding: 3 },
      Packing: { Stores: 5 },
    }),
  },
  small: {
    name: '3-department example',
    ...plan([['Dept A', 0, 0, 10, 0], ['Dept B', 10, 0, 0, 0], ['Dept C', 20, 0, 20, 0]], { 'Dept A': { 'Dept B': 10, 'Dept C': 5 }, 'Dept B': { 'Dept C': 2 } }),
  },
};
