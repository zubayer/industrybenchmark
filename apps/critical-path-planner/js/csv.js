// CSV import and export. Cells are always treated as plain text.

export const COLUMNS = ['id', 'name', 'a', 'm', 'b', 'predecessors'];

/** Split CSV text into rows of cells. Handles quotes, commas and line breaks inside quotes. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const source = text.replace(/^\uFEFF/, '');
  const endRow = () => { row.push(cell); rows.push(row); row = []; cell = ''; };
  for (let i = 0; i < source.length; i++) {
    const c = source[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (source[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; } else if (c === ',') { row.push(cell); cell = ''; } else if (c === '\n') endRow();
    else if (c !== '\r') cell += c;
  }
  if (quoted) throw new Error('A quote mark in this file is never closed.');
  if (cell || row.length) endRow();
  return rows.filter((r) => r.some((value) => value.trim()));
}

// Spreadsheets run cells that start with these characters as formulas. A leading apostrophe stops that.
const FORMULA = /^'*[=+\-@\t]/;
const guard = (text) => (FORMULA.test(text) ? `'${text}` : text);
const unguard = (text) => (text.startsWith("'") && FORMULA.test(text) ? text.slice(1) : text);

/** CSV text to table rows. The header can list the columns in any order. */
export function rowsFromCsv(text) {
  const [header, ...body] = parseCsv(text);
  const names = (header ?? []).map((h) => h.trim().toLowerCase());
  const missing = COLUMNS.filter((c) => !names.includes(c));
  if (missing.length) throw new Error(`The first line must be: ${COLUMNS.join(',')}. Missing: ${missing.join(', ')}.`);
  if (!body.length) throw new Error('This file has a header line but no activities.');
  return body.map((cells) => Object.fromEntries(COLUMNS.map((c) => {
    const value = unguard((cells[names.indexOf(c)] ?? '').trim());
    return [c, c === 'predecessors' ? value.split(/[,;]/).map((s) => s.trim()).filter(Boolean).join(', ') : value];
  })));
}

/** Table rows to CSV text. Predecessors are separated by semicolons. */
export function rowsToCsv(rows) {
  const line = (cells) => cells.map((text) => (/[",\n\r]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text)).join(',');
  return [COLUMNS, ...rows.map((row) => COLUMNS.map((c) => {
    const value = String(row[c] ?? '').trim();
    return guard(c === 'predecessors' ? value.split(/[,;]/).map((s) => s.trim()).filter(Boolean).join(';') : value);
  }))].map(line).join('\r\n') + '\r\n';
}
