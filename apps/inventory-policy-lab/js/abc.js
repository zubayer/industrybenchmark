// CSV reading and writing, and ABC (Pareto) classification. Pure functions.

const COLUMNS = ['item', 'annual_units', 'unit_cost'];
export const MAX_ROWS = 5000;

/** Split CSV text into rows of cells. Handles quoted cells, doubled quotes and Windows line ends. */
export function splitCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  let line = 1;
  let rowLine = 1;
  const endRow = () => {
    row.push(cell);
    if (row.some((c) => c.trim() !== '')) rows.push({ line: rowLine, cells: row.map((c) => c.trim()) });
    row = [];
    cell = '';
  };
  const source = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    if (ch === '\n') line++;
    if (quoted) {
      if (ch === '"' && source[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell.trim() === '') { quoted = true; cell = ''; }
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n') { endRow(); rowLine = line; }
    else cell += ch;
  }
  endRow();
  return rows;
}

/** "1,200" and "$4.50" are read as numbers; anything else that is not a plain number is null. */
function readNumber(text) {
  let clean = text.replace(/^\$\s*/, '');
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(clean)) clean = clean.replace(/,/g, '');
  return /^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(clean) ? Number(clean) : null;
}

/** Read `item,annual_units,unit_cost`. A header row is optional. Bad rows are reported, never hidden. */
export function parseItems(text) {
  const rows = splitCsv(text);
  const errors = [];
  const items = [];
  if (rows.length === 0) return { items, errors: ['Paste or upload at least one row.'] };

  let order = [0, 1, 2];
  let expected = COLUMNS.length;
  const header = rows[0].cells.map((c) => c.toLowerCase().replace(/[\s-]+/g, '_'));
  if (COLUMNS.some((name) => header.includes(name))) {
    order = COLUMNS.map((name) => header.indexOf(name));
    const missing = COLUMNS.filter((_, i) => order[i] < 0);
    if (missing.length) return { items, errors: [`The header row is missing: ${missing.join(', ')}.`] };
    expected = header.length;
    rows.shift();
    if (rows.length === 0) return { items, errors: ['There is a header row but no items under it.'] };
  }
  if (rows.length > MAX_ROWS) return { items, errors: [`This file has ${rows.length} rows. The limit is ${MAX_ROWS}.`] };

  const width = Math.max(...order) + 1;
  const seen = new Set();
  for (const { line, cells } of rows) {
    const [name, unitsText, costText] = order.map((i) => cells[i] ?? '');
    const units = readNumber(unitsText);
    const cost = readNumber(costText);
    const problems = [];
    if (cells.length < width) problems.push(`expected ${width} columns, found ${cells.length}`);
    else if (cells.slice(expected).some((c) => c !== '')) {
      problems.push('too many columns (put numbers like "1,200" in quotes)');
    } else {
      if (!name) problems.push('item name is blank');
      if (units === null) problems.push(`annual units "${unitsText}" is not a number`);
      else if (units < 0) problems.push('annual units is negative');
      if (cost === null) problems.push(`unit cost "${costText}" is not a number`);
      else if (cost < 0) problems.push('unit cost is negative');
      if (name && seen.has(name.toLowerCase())) problems.push(`"${name}" is listed more than once`);
    }
    if (problems.length) errors.push(`Line ${line}: ${problems.join('; ')}.`);
    else {
      seen.add(name.toLowerCase());
      items.push({ item: name, units, cost });
    }
  }
  return { items, errors };
}

/**
 * Rank items by annual value and label them A, B or C.
 * An item belongs to the class in which its slice of the cumulative value starts. So the item that
 * crosses the 80% line is still an A, and a single dominant item can never end up as a B.
 */
export function classify(items, limitA = 80, limitB = 95) {
  if (!(limitA > 0 && limitA < limitB && limitB < 100)) {
    throw new RangeError('Limits must rise: more than 0, A below B, B below 100.');
  }
  const ranked = items
    .map((it) => ({ ...it, value: it.units * it.cost }))
    .sort((x, y) => y.value - x.value || (x.item < y.item ? -1 : 1));
  const total = ranked.reduce((sum, it) => sum + it.value, 0);
  if (!(total > 0)) throw new RangeError('Total annual value is zero, so there is nothing to rank.');
  let running = 0;
  const rows = ranked.map((it, i) => {
    const before = (running / total) * 100;
    running += it.value;
    const label = before < limitA - 1e-9 ? 'A' : before < limitB - 1e-9 ? 'B' : 'C';
    return { rank: i + 1, ...it, share: (it.value / total) * 100, cumulative: (running / total) * 100, class: label };
  });
  const summary = ['A', 'B', 'C'].map((label) => {
    const group = rows.filter((r) => r.class === label);
    return {
      class: label,
      count: group.length,
      countShare: (group.length / rows.length) * 100,
      valueShare: group.reduce((sum, r) => sum + r.share, 0),
    };
  });
  return { rows, summary, total };
}

/** Build CSV text. Text that a spreadsheet would run as a formula gets a leading apostrophe. */
export function toCsv(headers, rows) {
  const cell = (value) => {
    if (typeof value === 'number') return Number.isFinite(value) ? String(Math.round(value * 1e4) / 1e4) : '';
    let text = String(value ?? '');
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  return [headers, ...rows].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
