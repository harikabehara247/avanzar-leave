/**
 * CSV parsing and export helpers with spreadsheet formula injection protection.
 */

const FORMULA_PREFIXES = ['=', '+', '-', '@', '\t', '\r'];

/** Neutralizes Excel/Sheets formula injection while preserving numbers cleanly. */
export function sanitizeSpreadsheetCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  const str = String(value);
  if (str.length === 0) return '';
  if (FORMULA_PREFIXES.some((prefix) => str.startsWith(prefix))) {
    // Allow plain negative numbers like -1 or -2.5
    if (/^-\d+(\.\d+)?$/.test(str)) {
      return str;
    }
    return `'${str}`;
  }
  return str;
}

export function escapeCsvField(value: string | number | null | undefined): string {
  const safe = sanitizeSpreadsheetCell(value);
  if (safe.includes(',') || safe.includes('"') || safe.includes('\n') || safe.includes('\r')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function toCsv(headers: string[], rows: Array<Array<string | number | null | undefined>>): string {
  const lines = [
    headers.map(escapeCsvField).join(','),
    ...rows.map((row) => row.map(escapeCsvField).join(',')),
  ];
  return lines.join('\r\n');
}

export function toTsvForExcel(headers: string[], rows: Array<Array<string | number | null | undefined>>): string {
  const escapeTsv = (val: string | number | null | undefined) =>
    sanitizeSpreadsheetCell(val).replace(/\t/g, ' ').replace(/\r?\n/g, ' ');
  return [
    headers.map(escapeTsv).join('\t'),
    ...rows.map((row) => row.map(escapeTsv).join('\t')),
  ].join('\n');
}

export function parseCsvRows(input: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  const normalized = input.replace(/^\uFEFF/, '');

  for (let i = 0; i < normalized.length; i++) {
    const ch = normalized[i];
    const next = normalized[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field.trim());
      field = '';
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((c) => c.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else if (ch === '\r') {
      // ignore, wait for \n
    } else {
      field += ch;
    }
  }

  row.push(field.trim());
  if (row.some((c) => c.length > 0)) {
    rows.push(row);
  }

  return rows;
}

export function downloadTextFile(filename: string, content: string, mimeType = 'text/csv;charset=utf-8;'): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
