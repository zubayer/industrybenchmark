// Made-up examples. data/sample-tasks.csv holds the first one as a file.
const rows = (list) => list.map(([id, description, time, predecessors]) => ({ id, description, time, predecessors }));

export const EXAMPLES = {
  lamp: {
    name: 'desk lamp example', available: '450', demand: '540', unit: 's',
    rows: rows([
      ['A', 'Fit weight in base', '10', ''],
      ['B', 'Fit rubber feet', '12', 'A'],
      ['C', 'Fit switch in base', '23', 'A'],
      ['D', 'Feed cord through base', '16', 'A'],
      ['E', 'Wire the switch', '34', 'C, D'],
      ['F', 'Assemble arm joints', '28', ''],
      ['G', 'Thread cord through arm', '21', 'E, F'],
      ['H', 'Bolt arm to base', '17', 'G'],
      ['I', 'Wire lamp socket', '28', 'G'],
      ['J', 'Fit shade', '10', 'I'],
      ['K', 'Test lamp', '15', 'H, J'],
      ['L', 'Clean and pack', '22', 'B, K'],
    ]),
  },
  small: {
    name: '5-task example', available: '450', demand: '2700', unit: 's',
    rows: rows([['A', '', '4', ''], ['B', '', '3', 'A'], ['C', '', '5', 'A'], ['D', '', '2', 'B, C'], ['E', '', '6', 'D']]),
  },
};
