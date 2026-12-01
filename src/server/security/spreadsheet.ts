import ExcelJS from 'exceljs';

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const FORMULA_PREFIX_RE = /^[\t\r]*[=+\-@]|^[\t\r]/;

export function sanitizeSpreadsheetCell(value: unknown): string | number | boolean {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : '';
  }
  if (typeof value === 'boolean') return value;
  const str = value instanceof Date ? value.toISOString() : String(value);
  if (FORMULA_PREFIX_RE.test(str)) {
    return `'${str}`;
  }
  return str;
}

function sanitizeSheetName(name: string): string {
  const cleaned = name.replace(/[\\/*?:[\]]/g, ' ').trim();
  return (cleaned || 'Report').slice(0, 31);
}

export async function exportRowsToXlsxBuffer(
  rows: Array<Record<string, unknown>>,
  sheetName = 'Report'
): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  workbook.created = new Date();
  const sheet = workbook.addWorksheet(sanitizeSheetName(sheetName));

  if (rows.length > 0) {
    const columnSet = new Set<string>();
    for (const row of rows) {
      for (const key of Object.keys(row)) {
        if (!FORBIDDEN_KEYS.has(key)) columnSet.add(key);
      }
    }
    const headers = Array.from(columnSet);
    sheet.columns = headers.map((h) => ({
      header: String(sanitizeSpreadsheetCell(h)),
      key: h,
      width: Math.min(Math.max(h.length + 4, 14), 42),
    }));
    const headerRow = sheet.getRow(1);
    headerRow.font = { bold: true };

    for (const row of rows) {
      const safeRow: Record<string, string | number | boolean> = {};
      for (const h of headers) {
        safeRow[h] = sanitizeSpreadsheetCell(row[h]);
      }
      sheet.addRow(safeRow);
    }
  }

  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}

function escapeCsvField(value: unknown): string {
  const safe = String(sanitizeSpreadsheetCell(value));
  if (/[",\r\n]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function exportRowsToCsv(rows: Array<Record<string, unknown>>): string {
  if (rows.length === 0) return '';
  const columnSet = new Set<string>();
  for (const row of rows) {
    for (const key of Object.keys(row)) {
      if (!FORBIDDEN_KEYS.has(key)) columnSet.add(key);
    }
  }
  const headers = Array.from(columnSet);
  const lines: string[] = [headers.map((h) => escapeCsvField(h)).join(',')];
  for (const row of rows) {
    lines.push(headers.map((h) => escapeCsvField(row[h])).join(','));
  }
  return `${lines.join('\r\n')}\r\n`;
}

function normalizeCellValue(val: ExcelJS.CellValue): unknown {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') return val;
  if (val instanceof Date) return val.toISOString();
  if (typeof val === 'object') {
    if ('result' in val && val.result !== undefined) {
      return normalizeCellValue(val.result as ExcelJS.CellValue);
    }
    if ('text' in val && typeof val.text === 'string') {
      return val.text;
    }
    if ('richText' in val && Array.isArray(val.richText)) {
      return val.richText.map((part) => part.text || '').join('');
    }
  }
  return String(val);
}

function parseCsvText(text: string, maxRows: number): Array<Record<string, unknown>> {
  const cleaned = text.replace(/^\uFEFF/, '');
  const matrix: string[][] = [];
  let currentRow: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < cleaned.length; i++) {
    const ch = cleaned[i];
    if (inQuotes) {
      if (ch === '"') {
        if (cleaned[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(field);
      field = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && cleaned[i + 1] === '\n') i++;
      currentRow.push(field);
      field = '';
      if (currentRow.some((cell) => cell.trim() !== '')) {
        matrix.push(currentRow);
        if (matrix.length > maxRows + 1) {
          throw new Error(`Spreadsheet exceeds maximum allowed row limit (${maxRows}).`);
        }
      }
      currentRow = [];
    } else {
      field += ch;
    }
  }

  if (field.length > 0 || currentRow.length > 0) {
    currentRow.push(field);
    if (currentRow.some((cell) => cell.trim() !== '')) {
      matrix.push(currentRow);
    }
  }

  if (matrix.length < 2) return [];

  const headers = matrix[0].map((h, idx) => {
    const trimmed = h.trim();
    if (!trimmed || FORBIDDEN_KEYS.has(trimmed)) return `column_${idx + 1}`;
    return trimmed;
  });

  const rows: Array<Record<string, unknown>> = [];
  for (let r = 1; r < matrix.length; r++) {
    const line = matrix[r];
    const obj: Record<string, unknown> = Object.create(null);
    for (let c = 0; c < headers.length; c++) {
      const key = headers[c];
      if (!FORBIDDEN_KEYS.has(key)) {
        obj[key] = (line[c] ?? '').trim();
      }
    }
    rows.push({ ...obj });
  }
  return rows;
}

export async function parseSpreadsheetBuffer(
  buffer: Buffer,
  filename: string,
  maxRows = 10_000
): Promise<Array<Record<string, unknown>>> {
  const lower = filename.toLowerCase();
  if (lower.endsWith('.csv')) {
    return parseCsvText(buffer.toString('utf8'), maxRows);
  }
  if (!lower.endsWith('.xlsx')) {
    throw new Error('Only .xlsx and .csv spreadsheet files are supported.');
  }

  const workbook = new ExcelJS.Workbook();
  const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer;
  await workbook.xlsx.load(arrayBuffer);
  const sheet = workbook.worksheets[0];
  if (!sheet) return [];

  const headerRow = sheet.getRow(1);
  const headers: string[] = [];
  headerRow.eachCell({ includeEmpty: true }, (cell, colNumber) => {
    const raw = String(normalizeCellValue(cell.value)).trim();
    headers[colNumber] = !raw || FORBIDDEN_KEYS.has(raw) ? `column_${colNumber}` : raw;
  });

  if (headers.length === 0) return [];

  const rows: Array<Record<string, unknown>> = [];
  sheet.eachRow({ includeEmpty: false }, (row, rowNumber) => {
    if (rowNumber === 1) return;
    if (rows.length >= maxRows) {
      throw new Error(`Spreadsheet exceeds maximum allowed row limit (${maxRows}).`);
    }
    const obj: Record<string, unknown> = {};
    let hasValue = false;
    for (let col = 1; col < headers.length; col++) {
      const key = headers[col];
      if (!key || FORBIDDEN_KEYS.has(key)) continue;
      const val = normalizeCellValue(row.getCell(col).value);
      if (val !== '') hasValue = true;
      obj[key] = val;
    }
    if (hasValue) rows.push(obj);
  });

  return rows;
}
