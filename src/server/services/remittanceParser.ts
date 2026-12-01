import fs from 'node:fs';
import path from 'node:path';
import ExcelJS from 'exceljs';
import type { AppDb } from '../db/connection.ts';

export const MAX_REMITTANCE_ROWS = 500;

export interface ParsedRemittanceRow {
  rowNumber: number;
  voucherNumber: string;
  grossAmount: number;
  transactionFee: number;
  referenceNumber: string;
  recipientName: string;
  netAmount: number;
  senderName: string;
  employeeNumber?: string;
  memberCode?: string;
  remittanceChannel?: string;
  notes?: string;
}

export interface RemittancePreviewRow extends ParsedRemittanceRow {
  matchStatus: 'matched' | 'ambiguous' | 'unmatched';
  matchedMemberId: number | null;
  matchedMemberName: string | null;
  matchedMemberCode: string | null;
  matchedEmployeeNumber: string | null;
  activeCollectionConvId: number | null;
  activeCollectionConvCode: string | null;
  duplicateReference: boolean;
  warnings: string[];
  candidates: Array<{
    id: number;
    memberCode: string;
    fullName: string;
    employeeNumber: string;
    mobileNumber: string;
  }>;
}

function normalizeHeader(raw: string): string {
  return raw
    .replace(/^\uFEFF/, '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function parsePhpNumber(raw: unknown): number {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.round(raw * 100) / 100;
  }
  const str = String(raw ?? '')
    .trim()
    .replace(/[₱,\s]/g, '')
    .replace(/^php/i, '');
  if (!str) return 0;
  const n = Number(str);
  return Number.isFinite(n) ? Math.round(n * 100) / 100 : 0;
}

function cellToString(val: unknown): string {
  if (val === null || val === undefined) return '';
  if (typeof val === 'string') return val.trim();
  if (typeof val === 'number' || typeof val === 'boolean') return String(val).trim();
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    if (typeof obj.text === 'string') return obj.text.trim();
    if (obj.result !== undefined) return cellToString(obj.result);
    if (Array.isArray(obj.richText)) {
      return obj.richText.map((r: { text?: string }) => r.text || '').join('').trim();
    }
  }
  return String(val).trim();
}

/** RFC-4180 compliant CSV parser (handles quoted commas, escaped quotes, CRLF/LF) */
export function parseCsvMatrix(content: string): string[][] {
  const clean = content.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i];
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(cell.trim());
      cell = '';
    } else if (ch === '\r' || ch === '\n') {
      if (ch === '\r' && clean[i + 1] === '\n') {
        i += 1;
      }
      row.push(cell.trim());
      if (row.some((c) => c.length > 0)) {
        rows.push(row);
      }
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }

  row.push(cell.trim());
  if (row.some((c) => c.length > 0)) {
    rows.push(row);
  }
  return rows;
}

const HEADER_ALIASES: Record<keyof Omit<ParsedRemittanceRow, 'rowNumber'>, string[]> = {
  voucherNumber: ['voucher', 'voucher no', 'voucher number', 'voucher num', 'cv', 'cv no', 'cv number'],
  grossAmount: ['gross amount', 'gross', 'gross amt'],
  transactionFee: ['transaction fee', 'trans fee', 'tx fee', 'fee', 'service fee', 'remittance fee', 'charges'],
  referenceNumber: ['reference number', 'reference no', 'reference', 'ref no', 'ref number', 'ref', 'control number', 'control no'],
  recipientName: ['name', 'member name', 'full name', 'recipient', 'recipient name', 'payee', 'borrower', 'borrower name'],
  netAmount: ['amount', 'net amount', 'net', 'remittance amount', 'net proceeds', 'released amount'],
  senderName: ['sender', 'sender name', 'remitted by', 'sent by', 'released by', 'disbursed by', 'source'],
  employeeNumber: ['employee number', 'employee no', 'emp no', 'emp id', 'employee id'],
  memberCode: ['member code', 'member id', 'membership no', 'membership number'],
  remittanceChannel: ['remittance option', 'remittance channel', 'channel', 'bank', 'mode', 'payout option'],
  notes: ['notes', 'remarks', 'memo', 'particulars'],
};

function mapColumns(headerRow: string[]): Partial<Record<keyof Omit<ParsedRemittanceRow, 'rowNumber'>, number>> {
  const normalized = headerRow.map(normalizeHeader);
  const mapping: Partial<Record<keyof Omit<ParsedRemittanceRow, 'rowNumber'>, number>> = {};

  (Object.keys(HEADER_ALIASES) as Array<keyof Omit<ParsedRemittanceRow, 'rowNumber'>>).forEach((field) => {
    const aliases = HEADER_ALIASES[field];
    const exactIdx = normalized.findIndex((h) => aliases.includes(h));
    if (exactIdx >= 0) {
      mapping[field] = exactIdx;
    }
  });

  return mapping;
}

export async function parseRemittanceSpreadsheetFile(
  filePath: string,
  originalFilename: string
): Promise<{ ok: true; rows: ParsedRemittanceRow[]; headersDetected: string[] } | { ok: false; error: string }> {
  const ext = path.extname(originalFilename || '').toLowerCase();
  if (ext !== '.csv' && ext !== '.xlsx') {
    return {
      ok: false,
      error: 'Unsupported spreadsheet format. Please upload a .csv or .xlsx file.',
    };
  }

  let matrix: string[][] = [];
  try {
    if (ext === '.csv') {
      const text = fs.readFileSync(filePath, 'utf8');
      matrix = parseCsvMatrix(text);
    } else {
      const workbook = new ExcelJS.Workbook();
      const buf = fs.readFileSync(filePath);
      await workbook.xlsx.load(buf as unknown as ExcelJS.Buffer);
      const sheet = workbook.worksheets[0];
      if (!sheet) {
        return { ok: false, error: 'The uploaded Excel workbook contains no worksheet.' };
      }
      sheet.eachRow({ includeEmpty: false }, (excelRow) => {
        const values = excelRow.values as unknown[];
        // excelRow.values is 1-indexed (index 0 is empty)
        const cells = values.slice(1).map(cellToString);
        if (cells.some((c) => c.length > 0)) {
          matrix.push(cells);
        }
      });
    }
  } catch {
    return {
      ok: false,
      error: 'Could not read the uploaded spreadsheet. Please make sure it is a valid CSV or Excel (.xlsx) file.',
    };
  }

  if (matrix.length < 2) {
    return {
      ok: false,
      error: 'The spreadsheet must include a header row and at least one remittance data row.',
    };
  }

  // Locate header row within the first 5 non-empty rows (handles optional title rows above headers)
  let headerRowIdx = 0;
  let colMap = mapColumns(matrix[0]);
  for (let i = 0; i < Math.min(5, matrix.length - 1); i += 1) {
    const candidate = mapColumns(matrix[i]);
    if (candidate.recipientName !== undefined && (candidate.referenceNumber !== undefined || candidate.netAmount !== undefined || candidate.voucherNumber !== undefined)) {
      headerRowIdx = i;
      colMap = candidate;
      break;
    }
  }

  if (colMap.recipientName === undefined) {
    return {
      ok: false,
      error: 'Missing required "NAME" column. Expected headers: voucher, GROSS AMOUNT, Transaction Fee, reference number, NAME, AMOUNT, sender.',
    };
  }

  const dataRows = matrix.slice(headerRowIdx + 1);
  if (dataRows.length > MAX_REMITTANCE_ROWS) {
    return {
      ok: false,
      error: `Upload exceeds the maximum of ${MAX_REMITTANCE_ROWS} rows per batch. Please split the file into smaller batches.`,
    };
  }

  const parsed: ParsedRemittanceRow[] = [];
  for (let i = 0; i < dataRows.length; i += 1) {
    const r = dataRows[i];
    const get = (k: keyof Omit<ParsedRemittanceRow, 'rowNumber'>) => {
      const idx = colMap[k];
      return idx !== undefined ? (r[idx] ?? '').trim() : '';
    };

    const recipientName = get('recipientName');
    const voucherNumber = get('voucherNumber');
    const referenceNumber = get('referenceNumber');
    const senderName = get('senderName');
    const rawGross = get('grossAmount');
    const rawFee = get('transactionFee');
    const grossAmount = parsePhpNumber(rawGross);
    const transactionFee = parsePhpNumber(rawFee);
    const rawNet = get('netAmount');
    const netAmount = rawNet
      ? parsePhpNumber(rawNet)
      : Math.round((grossAmount - transactionFee) * 100) / 100;

    // Skip blank trailing rows or summary "TOTAL" rows
    if (!recipientName && !referenceNumber && !voucherNumber) continue;
    if (/^total\b/i.test(recipientName) && !referenceNumber) continue;

    const rowNumber = headerRowIdx + 2 + i;
    if (grossAmount < 0 || transactionFee < 0 || netAmount < 0) {
      return {
        ok: false,
        error: `Row ${rowNumber} (${recipientName || referenceNumber || 'unnamed'}) contains a negative monetary amount. Gross, fee, and net amounts must be zero or positive.`,
      };
    }
    if (rawGross && rawNet && grossAmount > 0) {
      const expectedNet = Math.round((grossAmount - transactionFee) * 100) / 100;
      if (Math.abs(expectedNet - netAmount) > 0.01) {
        return {
          ok: false,
          error: `Row ${rowNumber} (${recipientName || referenceNumber || 'unnamed'}) failed financial reconciliation: Gross (${grossAmount.toFixed(2)}) minus Fee (${transactionFee.toFixed(2)}) = ${expectedNet.toFixed(2)}, but Net Amount is ${netAmount.toFixed(2)}.`,
        };
      }
    }

    parsed.push({
      rowNumber,
      voucherNumber: voucherNumber.slice(0, 80),
      grossAmount,
      transactionFee,
      referenceNumber: referenceNumber.slice(0, 120),
      recipientName: recipientName.slice(0, 150),
      netAmount,
      senderName: senderName.slice(0, 150),
      employeeNumber: get('employeeNumber').slice(0, 60) || undefined,
      memberCode: get('memberCode').slice(0, 60) || undefined,
      remittanceChannel: get('remittanceChannel').slice(0, 100) || undefined,
      notes: get('notes').slice(0, 300) || undefined,
    });
  }

  if (parsed.length === 0) {
    return { ok: false, error: 'No valid remittance rows were found in the uploaded file.' };
  }

  return {
    ok: true,
    rows: parsed,
    headersDetected: matrix[headerRowIdx],
  };
}

function normalizeNameTokens(name: string): string {
  return name
    .toLowerCase()
    .replace(/[.,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function buildNameVariants(fullName: string): string[] {
  const norm = normalizeNameTokens(fullName);
  const variants = new Set<string>([norm]);
  // Also support "Last, First Middle" -> "first middle last"
  if (fullName.includes(',')) {
    const [last, ...rest] = fullName.split(',');
    const flipped = normalizeNameTokens(`${rest.join(' ')} ${last}`);
    if (flipped) variants.add(flipped);
  }
  const parts = norm.split(' ').filter(Boolean);
  if (parts.length >= 2) {
    // First + Last (ignoring middle initial/name)
    variants.add(`${parts[0]} ${parts[parts.length - 1]}`);
    // Sorted token set for resilient Last/First reordering
    variants.add([...parts].sort().join(' '));
  }
  return Array.from(variants);
}

function maskMobile(mobile: string): string {
  const s = (mobile || '').trim();
  if (s.length <= 6) return '***';
  return `${s.slice(0, 5)}****${s.slice(-3)}`;
}

export function matchRemittanceRowsToMembers(
  db: AppDb,
  rows: ParsedRemittanceRow[]
): {
  previewRows: RemittancePreviewRow[];
} {
  const members = db
    .prepare(
      `SELECT id, member_code, full_name, employee_number, membership_number, mobile_number
       FROM member_accounts
       WHERE account_status != 'suspended'
       ORDER BY full_name ASC`
    )
    .all() as Array<{
    id: number;
    member_code: string;
    full_name: string;
    employee_number: string;
    membership_number: string;
    mobile_number: string;
  }>;

  // Map open Collection conversations by member_id so staff know if it attaches to an active ticket
  const openCollectionRows = db
    .prepare(
      `SELECT c.id, c.conversation_code, c.member_id
       FROM member_conversations c
       JOIN portal_inquiry_categories cat ON cat.id = c.category_id
       WHERE cat.slug = 'collection'
         AND c.status NOT IN ('resolved', 'closed')
       ORDER BY c.last_activity_at DESC`
    )
    .all() as Array<{ id: number; conversation_code: string; member_id: number }>;

  const openCollectionByMember = new Map<number, { id: number; code: string }>();
  for (const row of openCollectionRows) {
    if (!openCollectionByMember.has(row.member_id)) {
      openCollectionByMember.set(row.member_id, { id: row.id, code: row.conversation_code });
    }
  }

  // Existing reference numbers to flag duplicates
  const refList = Array.from(
    new Set(rows.map((r) => r.referenceNumber.trim()).filter(Boolean))
  );
  const existingRefs = new Set<string>();
  if (refList.length > 0) {
    const ph = refList.map(() => '?').join(', ');
    const dupRows = db
      .prepare(`SELECT DISTINCT reference_number FROM remittance_confirmations WHERE reference_number IN (${ph})`)
      .all(...refList) as Array<{ reference_number: string }>;
    for (const d of dupRows) {
      existingRefs.add(d.reference_number.trim());
    }
  }

  const byEmpNo = new Map<string, (typeof members)[number][]>();
  const byMemberCode = new Map<string, (typeof members)[number]>();
  const byExactName = new Map<string, (typeof members)[number][]>();
  const byLooseVariant = new Map<string, (typeof members)[number][]>();

  for (const m of members) {
    if (m.employee_number) {
      const key = m.employee_number.trim().toLowerCase();
      byEmpNo.set(key, [...(byEmpNo.get(key) || []), m]);
    }
    byMemberCode.set(m.member_code.trim().toLowerCase(), m);
    if (m.membership_number) {
      byMemberCode.set(m.membership_number.trim().toLowerCase(), m);
    }

    const exact = normalizeNameTokens(m.full_name);
    byExactName.set(exact, [...(byExactName.get(exact) || []), m]);

    for (const v of buildNameVariants(m.full_name)) {
      const existing = byLooseVariant.get(v) || [];
      if (!existing.some((x) => x.id === m.id)) {
        byLooseVariant.set(v, [...existing, m]);
      }
    }
  }

  const toCandidate = (m: (typeof members)[number]) => ({
    id: m.id,
    memberCode: m.member_code,
    fullName: m.full_name,
    employeeNumber: m.employee_number || '',
    mobileNumber: maskMobile(m.mobile_number),
  });

  const seenRefsInBatch = new Set<string>();

  const previewRows: RemittancePreviewRow[] = rows.map((row) => {
    const warnings: string[] = [];
    let matchedList: (typeof members)[number][] = [];

    if (row.memberCode) {
      const m = byMemberCode.get(row.memberCode.trim().toLowerCase());
      if (m) matchedList = [m];
    }
    if (matchedList.length === 0 && row.employeeNumber) {
      matchedList = byEmpNo.get(row.employeeNumber.trim().toLowerCase()) || [];
    }
    if (matchedList.length === 0 && row.recipientName) {
      const exactKey = normalizeNameTokens(row.recipientName);
      matchedList = byExactName.get(exactKey) || [];
      if (matchedList.length === 0) {
        const looseMatches = new Map<number, (typeof members)[number]>();
        for (const variant of buildNameVariants(row.recipientName)) {
          for (const cand of byLooseVariant.get(variant) || []) {
            looseMatches.set(cand.id, cand);
          }
        }
        matchedList = Array.from(looseMatches.values());
      }
    }

    const refClean = row.referenceNumber.trim();
    const duplicateReference = Boolean(refClean && (existingRefs.has(refClean) || seenRefsInBatch.has(refClean)));
    if (refClean) seenRefsInBatch.add(refClean);

    if (duplicateReference) {
      warnings.push(`Reference "${refClean}" was already sent or appears twice in this file.`);
    }
    if (row.netAmount <= 0 && row.grossAmount <= 0) {
      warnings.push('Amount is ₱0.00 — verify values before sending.');
    }

    const matchStatus: 'matched' | 'ambiguous' | 'unmatched' =
      matchedList.length === 1 ? 'matched' : matchedList.length > 1 ? 'ambiguous' : 'unmatched';

    const primary = matchStatus === 'matched' ? matchedList[0] : null;
    const activeConv = primary ? openCollectionByMember.get(primary.id) || null : null;

    return {
      ...row,
      matchStatus,
      matchedMemberId: primary?.id ?? null,
      matchedMemberName: primary?.full_name ?? null,
      matchedMemberCode: primary?.member_code ?? null,
      matchedEmployeeNumber: primary?.employee_number || null,
      activeCollectionConvId: activeConv?.id ?? null,
      activeCollectionConvCode: activeConv?.code ?? null,
      duplicateReference,
      warnings,
      candidates: matchedList.map(toCandidate),
    };
  });

  return {
    previewRows,
  };
}

export function formatPhpCurrency(val: number): string {
  const num = Number.isFinite(val) ? val : 0;
  return `₱${num.toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatRemittanceMessageBody(details: {
  voucherNumber: string;
  grossAmount: number;
  transactionFee: number;
  netAmount: number;
  referenceNumber: string;
  recipientName: string;
  senderName: string;
  remittanceChannel?: string;
  notes?: string;
}): string {
  const lines: string[] = ['Remittance Released — Official Confirmation'];
  if (details.voucherNumber) lines.push(`• Voucher: ${details.voucherNumber}`);
  if (details.referenceNumber) lines.push(`• Reference No.: ${details.referenceNumber}`);
  if (details.recipientName) lines.push(`• Recipient Name: ${details.recipientName}`);
  lines.push(`• Gross Amount: ${formatPhpCurrency(details.grossAmount)}`);
  lines.push(`• Transaction Fee: ${formatPhpCurrency(details.transactionFee)}`);
  lines.push(`• Net Amount Released: ${formatPhpCurrency(details.netAmount)}`);
  if (details.senderName) lines.push(`• Sender: ${details.senderName}`);
  if (details.remittanceChannel) lines.push(`• Channel: ${details.remittanceChannel}`);
  if (details.notes) {
    lines.push('');
    lines.push(`Notes: ${details.notes}`);
  }
  return lines.join('\n');
}
