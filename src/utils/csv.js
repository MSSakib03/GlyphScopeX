// Tables as CSV, as a spreadsheet opens them.

/**
 * One cell. Text that begins with = + - @ would be run as a formula, so it gets an apostrophe before it (a lone sign is
 * harmless, and a number keeps its minus). `always`: in quotes even when it needs none.
 */
export const csvCell = (v, always = false) => {
  const s = v === undefined || v === null ? '' : String(v); const safe = /^[=+\-@\t\r]./su.test(s) && !/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?$/i.test(s) ? `'${s}` : s;
  return always || /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
export const toCsv = (rows, { always = false, end = '\n' } = {}) => rows.map(r => r.map(v => csvCell(v, always)).join(',')).join(end);
/** A CSV file: with the mark that tells a spreadsheet it is UTF-8, or Bangla comes out as signs. */
export const csvBlob = (text) => new Blob([`\uFEFF${text}`], { type: 'text/csv;charset=utf-8' });
