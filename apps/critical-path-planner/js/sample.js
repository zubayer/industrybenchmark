// A made-up warehouse fit-out. Durations are working days.
export const SAMPLE_TARGET = '30';
export const SAMPLE = [
  ['A', 'Site survey and layout', '2', '3', '4', ''],
  ['B', 'Permit approval', '5', '8', '17', 'A'],
  ['C', 'Order and receive racking', '9', '13', '23', 'A'],
  ['D', 'Floor repair and marking', '3', '4', '5', 'B'],
  ['E', 'Electrical rough-in', '4', '6', '8', 'B'],
  ['F', 'Lighting and power', '2', '4', '6', 'E'],
  ['G', 'Install racking', '4', '5', '12', 'C, D'],
  ['H', 'Sprinkler changes', '3', '4', '11', 'B'],
  ['I', 'Dock equipment', '2', '3', '4', 'D'],
  ['J', 'Final inspection', '1', '2', '3', 'F, G, H, I'],
  ['K', 'Move in and handover', '1', '2', '3', 'J'],
].map(([id, name, a, m, b, predecessors]) => ({ id, name, a, m, b, predecessors }));
