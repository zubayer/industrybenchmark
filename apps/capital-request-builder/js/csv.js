// The cash flow table as a file for Excel or Google Sheets. It holds numbers only, never typed text.
const COLUMNS = [
  ['year', 'year'], ['net_savings', 'savings'], ['depreciation', 'depreciation'], ['taxable_income', 'taxable'], ['income_tax', 'tax'],
  ['salvage_after_tax', 'atEnd'], ['net_cash_flow', 'flow'], ['discount_factor', 'factor'], ['present_value', 'present'],
  ['cumulative', 'total'], ['cumulative_present_value', 'discounted'],
];
const TAX_ONLY = ['depreciation', 'taxable', 'tax'];

export function toCsv(result) {
  const columns = COLUMNS.filter(([, key]) => result.tax || !TAX_ONLY.includes(key)).map(([name, key]) => [name === 'salvage_after_tax' && !result.tax ? 'salvage' : name, key]);
  const cell = (row, key) => {
    const value = key === 'savings' ? (row.year ? result.savings.net : 0) : row[key] ?? 0;
    return String(Number(value.toFixed(key === 'factor' ? 6 : 2)));
  };
  return [columns.map(([name]) => name), ...result.rows.map((row) => columns.map(([, key]) => cell(row, key)))].map((line) => line.join(',')).join('\r\n') + '\r\n';
}
