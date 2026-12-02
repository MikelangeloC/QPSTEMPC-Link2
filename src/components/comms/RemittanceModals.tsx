import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  History,
  Paperclip,
  Send,
  Upload,
  X,
} from 'lucide-react';
import {
  ErrorBanner,
  formatDateTime,
  inputClass,
  labelClass,
  Modal,
  primaryBtnClass,
  secondaryBtnClass,
} from '../ui/Primitives.tsx';
import { ApiError, apiGet, apiPost } from '../../lib/api.ts';
import { REMITTANCE_OPTIONS } from '../../lib/inquirySubcategories.ts';

function formatPhp(v: number): string {
  const n = Number.isFinite(v) ? v : 0;
  return `₱${n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

/* -------------------------------------------------------------------------- */
/* Single-Thread "Remittance Released" Confirmation Modal                     */
/* -------------------------------------------------------------------------- */

export function SingleRemittanceModal({
  open,
  onClose,
  conversationId,
  conversationCode,
  defaultRecipientName,
  defaultSenderName,
  defaultChannel,
  onSent,
}: {
  open: boolean;
  onClose: () => void;
  conversationId: number;
  conversationCode: string;
  defaultRecipientName: string;
  defaultSenderName: string;
  defaultChannel?: string;
  onSent: () => Promise<void> | void;
}) {
  const [voucherNumber, setVoucherNumber] = useState('');
  const [grossAmount, setGrossAmount] = useState('');
  const [transactionFee, setTransactionFee] = useState('0');
  const [netAmount, setNetAmount] = useState('');
  const [netTouched, setNetTouched] = useState(false);
  const [referenceNumber, setReferenceNumber] = useState('');
  const [recipientName, setRecipientName] = useState(defaultRecipientName);
  const [senderName, setSenderName] = useState(defaultSenderName);
  const [remittanceChannel, setRemittanceChannel] = useState(defaultChannel || '');
  const [notes, setNotes] = useState('');
  const [markResolved, setMarkResolved] = useState(false);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    setVoucherNumber('');
    setGrossAmount('');
    setTransactionFee('0');
    setNetAmount('');
    setNetTouched(false);
    setReferenceNumber('');
    setRecipientName(defaultRecipientName);
    setSenderName(defaultSenderName);
    setRemittanceChannel(defaultChannel || '');
    setNotes('');
    setMarkResolved(false);
    setReceiptFile(null);
    setError('');
  }, [open, defaultRecipientName, defaultSenderName, defaultChannel]);

  // Auto-compute Net Amount = Gross - Fee unless staff explicitly overrides Net Amount
  useEffect(() => {
    if (netTouched) return;
    const g = Number(grossAmount || 0);
    const f = Number(transactionFee || 0);
    if (Number.isFinite(g) && g > 0) {
      const calc = Math.max(0, Math.round((g - (Number.isFinite(f) ? f : 0)) * 100) / 100);
      setNetAmount(String(calc));
    }
  }, [grossAmount, transactionFee, netTouched]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const parsedNet = Number(netAmount);
    if (!Number.isFinite(parsedNet) || parsedNet < 0) {
      setError('Enter a valid Net Amount released.');
      return;
    }
    if (!referenceNumber.trim()) {
      setError('Reference number is required.');
      return;
    }

    setBusy(true);
    try {
      const parsedGross = Number(grossAmount || parsedNet);
      const parsedFee = Number(transactionFee || 0);
      if (receiptFile) {
        const fd = new FormData();
        fd.append('voucherNumber', voucherNumber.trim());
        fd.append('grossAmount', String(Number.isFinite(parsedGross) ? parsedGross : 0));
        fd.append('transactionFee', String(Number.isFinite(parsedFee) ? parsedFee : 0));
        fd.append('netAmount', String(parsedNet));
        fd.append('referenceNumber', referenceNumber.trim());
        fd.append('recipientName', recipientName.trim());
        fd.append('senderName', senderName.trim());
        fd.append('remittanceChannel', remittanceChannel.trim());
        fd.append('notes', notes.trim());
        fd.append('markResolved', String(markResolved));
        fd.append('file', receiptFile);
        await apiPost(`/api/internal/member-comms/conversations/${conversationId}/remittance-confirmation`, fd);
      } else {
        await apiPost(`/api/internal/member-comms/conversations/${conversationId}/remittance-confirmation`, {
          voucherNumber: voucherNumber.trim(),
          grossAmount: Number.isFinite(parsedGross) ? parsedGross : 0,
          transactionFee: Number.isFinite(parsedFee) ? parsedFee : 0,
          netAmount: parsedNet,
          referenceNumber: referenceNumber.trim(),
          recipientName: recipientName.trim(),
          senderName: senderName.trim(),
          remittanceChannel: remittanceChannel.trim(),
          notes: notes.trim(),
          markResolved,
        });
      }
      await onSent();
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to send remittance confirmation.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Send Remittance Released Confirmation (${conversationCode})`}
      maxWidth="max-w-xl"
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <p className="text-xs text-link-text-muted">
          Posts a verified Remittance Released confirmation card directly into this member&apos;s conversation thread and sends them a portal notification.
        </p>

        {error && <ErrorBanner message={error} />}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={labelClass}>Voucher Number</label>
            <input
              type="text"
              value={voucherNumber}
              onChange={(e) => setVoucherNumber(e.target.value)}
              placeholder="e.g., CV-2026-0412"
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>
              Reference Number <span className="text-link-danger">*</span>
            </label>
            <input
              type="text"
              required
              value={referenceNumber}
              onChange={(e) => setReferenceNumber(e.target.value)}
              placeholder="Bank / GCash / Palawan Ref No."
              className={inputClass}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div>
            <label className={labelClass}>Gross Amount (₱)</label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={grossAmount}
              onChange={(e) => setGrossAmount(e.target.value)}
              placeholder="0.00"
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Transaction Fee (₱)</label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={transactionFee}
              onChange={(e) => setTransactionFee(e.target.value)}
              placeholder="0.00"
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>
              Net Amount (₱) <span className="text-link-danger">*</span>
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              required
              value={netAmount}
              onChange={(e) => {
                setNetTouched(true);
                setNetAmount(e.target.value);
              }}
              placeholder="0.00"
              className={inputClass}
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label className={labelClass}>
              Recipient Name <span className="text-link-danger">*</span>
            </label>
            <input
              type="text"
              required
              value={recipientName}
              onChange={(e) => setRecipientName(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Sender</label>
            <input
              type="text"
              value={senderName}
              onChange={(e) => setSenderName(e.target.value)}
              placeholder="e.g., QPSTEMPC Collection / Staff Name"
              className={inputClass}
            />
          </div>
        </div>

        <div>
          <label className={labelClass}>Remittance Channel (Optional)</label>
          <select
            value={remittanceChannel}
            onChange={(e) => setRemittanceChannel(e.target.value)}
            className={inputClass}
          >
            <option value="">Select remittance channel...</option>
            {REMITTANCE_OPTIONS.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label className={labelClass}>Attach Receipt / Slip (Optional — JPG, PNG, or PDF)</label>
          <div className="flex items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,application/pdf,.jpg,.jpeg,.png,.pdf"
              className="hidden"
              onChange={(e) => {
                setReceiptFile(e.target.files?.[0] || null);
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              className={secondaryBtnClass}
            >
              <Paperclip className="w-3.5 h-3.5" />
              <span>{receiptFile ? 'Change File' : 'Upload Receipt'}</span>
            </button>
            {receiptFile && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded bg-link-tint border border-link-tint-border text-xs text-link-text-strong">
                <span className="truncate max-w-[220px]">{receiptFile.name}</span>
                <button
                  type="button"
                  onClick={() => setReceiptFile(null)}
                  className="text-link-text-muted hover:text-link-danger"
                  aria-label="Remove receipt"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </span>
            )}
          </div>
        </div>

        <div>
          <label className={labelClass}>Additional Notes (Optional)</label>
          <input
            type="text"
            maxLength={500}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="e.g., Claimable at any Palawan Express branch with valid ID"
            className={inputClass}
          />
        </div>

        <label className="flex items-center gap-2 text-xs text-link-text-strong select-none cursor-pointer">
          <input
            type="checkbox"
            checked={markResolved}
            onChange={(e) => setMarkResolved(e.target.checked)}
            className="rounded border-link-border-strong accent-[#2E7D32]"
          />
          <span>Also mark this conversation as Resolved</span>
        </label>

        <div className="flex items-center justify-end gap-2 pt-2 border-t border-link-border-subtle">
          <button type="button" onClick={onClose} className={secondaryBtnClass}>
            Cancel
          </button>
          <button type="submit" disabled={busy} className={primaryBtnClass}>
            <Send className="w-3.5 h-3.5" />
            <span>{busy ? 'Sending...' : 'Send Remittance Confirmation'}</span>
          </button>
        </div>
      </form>
    </Modal>
  );
}

/* -------------------------------------------------------------------------- */
/* Bulk Remittance Upload & Per-Member Dispatch Modal                         */
/* -------------------------------------------------------------------------- */

interface PreviewRow {
  rowNumber: number;
  voucherNumber: string;
  grossAmount: number;
  transactionFee: number;
  referenceNumber: string;
  recipientName: string;
  netAmount: number;
  senderName: string;
  remittanceChannel?: string;
  notes?: string;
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

interface MemberDirectoryItem {
  id: number;
  memberCode: string;
  fullName: string;
  employeeNumber: string;
  mobileNumber: string;
}

interface BatchHistoryRow {
  id: number;
  batch_code: string;
  filename: string;
  total_rows: number;
  sent_count: number;
  skipped_count: number;
  uploaded_by_name: string | null;
  created_at: string;
}

export function BulkRemittanceModal({
  open,
  onClose,
  onDispatched,
}: {
  open: boolean;
  onClose: () => void;
  onDispatched: (summary: { batchCode: string; sentCount: number }) => Promise<void> | void;
}) {
  const [tab, setTab] = useState<'upload' | 'history'>('upload');
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [filename, setFilename] = useState('');
  const [rows, setRows] = useState<PreviewRow[]>([]);
  const [memberLookupPool, setMemberLookupPool] = useState<MemberDirectoryItem[]>([]);
  const [searchingRow, setSearchingRow] = useState<number | null>(null);
  const [rowSearchText, setRowSearchText] = useState('');
  const [rowSearchResults, setRowSearchResults] = useState<MemberDirectoryItem[]>([]);
  const [selectedMap, setSelectedMap] = useState<Record<number, boolean>>({});
  const [overrideMemberMap, setOverrideMemberMap] = useState<Record<number, number | ''>>({});
  const [autoResolveOpenThread, setAutoResolveOpenThread] = useState(false);
  const [dispatchResult, setDispatchResult] = useState<{
    batchCode: string;
    sentCount: number;
    skippedCount: number;
  } | null>(null);
  const [batches, setBatches] = useState<BatchHistoryRow[]>([]);
  const [loadingBatches, setLoadingBatches] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const loadBatches = async () => {
    setLoadingBatches(true);
    try {
      const res = await apiGet<{ batches: BatchHistoryRow[] }>('/api/internal/member-comms/remittances/batches');
      setBatches(res.batches);
    } catch {
      // ignore
    } finally {
      setLoadingBatches(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    setError('');
    setDispatchResult(null);
    if (tab === 'history') {
      void loadBatches();
    }
  }, [open, tab]);

  const handleDownloadTemplate = () => {
    const csv = [
      'voucher,GROSS AMOUNT,Transaction Fee,reference number,NAME,AMOUNT,sender',
      'CV-2026-0101,5000.00,25.00,REF-99881122,Juan Dela Cruz,4975.00,QPSTEMPC Lucena Collection',
      'CV-2026-0102,3200.00,15.00,REF-99881123,Maria Santos,3185.00,QPSTEMPC Lucena Collection',
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'qpstempc-remittance-upload-template.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const handleUploadFile = async (file: File) => {
    setError('');
    setDispatchResult(null);
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiPost<{
        filename: string;
        rows: PreviewRow[];
      }>('/api/internal/member-comms/remittances/bulk-preview', fd);

      setFilename(res.filename);
      setRows(res.rows);

      const poolMap = new Map<number, MemberDirectoryItem>();
      const initSel: Record<number, boolean> = {};
      const initOverrides: Record<number, number | ''> = {};
      for (const r of res.rows) {
        for (const c of r.candidates || []) {
          poolMap.set(c.id, c);
        }
        initOverrides[r.rowNumber] = r.matchedMemberId ?? '';
        // Auto-select cleanly matched non-duplicate rows
        initSel[r.rowNumber] = Boolean(r.matchedMemberId && !r.duplicateReference);
      }
      setMemberLookupPool(Array.from(poolMap.values()));
      setSearchingRow(null);
      setRowSearchText('');
      setRowSearchResults([]);
      setSelectedMap(initSel);
      setOverrideMemberMap(initOverrides);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to parse remittance spreadsheet.');
    } finally {
      setUploading(false);
    }
  };

  const readyRows = useMemo(() => {
    return rows.filter((r) => {
      const memberId = overrideMemberMap[r.rowNumber];
      return Boolean(selectedMap[r.rowNumber] && typeof memberId === 'number' && memberId > 0);
    });
  }, [rows, selectedMap, overrideMemberMap]);

  const totalNetToSend = useMemo(
    () => readyRows.reduce((sum, r) => sum + (Number.isFinite(r.netAmount) ? r.netAmount : 0), 0),
    [readyRows]
  );

  const handleSendAll = async () => {
    if (readyRows.length === 0) {
      setError('Select at least one matched member row before dispatching.');
      return;
    }
    setError('');
    setSending(true);
    try {
      const payload = {
        filename: filename || 'remittance-upload.csv',
        totalUploadedRows: rows.length,
        autoResolveOpenThread,
        rows: readyRows.map((r) => ({
          memberId: Number(overrideMemberMap[r.rowNumber]),
          voucherNumber: r.voucherNumber,
          grossAmount: r.grossAmount,
          transactionFee: r.transactionFee,
          netAmount: r.netAmount,
          referenceNumber: r.referenceNumber || r.voucherNumber || `ROW-${r.rowNumber}`,
          recipientName: r.recipientName,
          senderName: r.senderName,
          remittanceChannel: r.remittanceChannel || '',
          notes: r.notes || '',
        })),
      };
      const res = await apiPost<{
        batchCode: string;
        sentCount: number;
        skippedCount: number;
      }>('/api/internal/member-comms/remittances/bulk-send', payload);

      setDispatchResult({
        batchCode: res.batchCode,
        sentCount: res.sentCount,
        skippedCount: res.skippedCount,
      });
      await onDispatched({ batchCode: res.batchCode, sentCount: res.sentCount });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Bulk remittance dispatch failed.');
    } finally {
      setSending(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Bulk Remittance Upload & Member Dispatch"
      maxWidth="max-w-5xl"
    >
      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-link-border-subtle pb-3">
          <div className="inline-flex items-center gap-1 p-1 bg-link-canvas rounded-lg">
            <button
              type="button"
              onClick={() => setTab('upload')}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md ${
                tab === 'upload' ? 'bg-link-surface text-link-text-strong font-semibold shadow-xs' : 'text-link-text'
              }`}
            >
              <FileSpreadsheet className="w-3.5 h-3.5 text-link-deep" />
              <span>Upload & Dispatch</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setTab('history');
                void loadBatches();
              }}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md ${
                tab === 'history' ? 'bg-link-surface text-link-text-strong font-semibold shadow-xs' : 'text-link-text'
              }`}
            >
              <History className="w-3.5 h-3.5 text-link-deep" />
              <span>Recent Batches</span>
            </button>
          </div>

          {tab === 'upload' && (
            <button
              type="button"
              onClick={handleDownloadTemplate}
              className={secondaryBtnClass}
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download CSV Template</span>
            </button>
          )}
        </div>

        {error && <ErrorBanner message={error} />}

        {tab === 'history' ? (
          <div className="space-y-2">
            {loadingBatches ? (
              <p className="text-xs text-link-text-muted py-6 text-center">Loading batch history...</p>
            ) : batches.length === 0 ? (
              <p className="text-xs text-link-text-muted py-8 text-center">
                No bulk remittance batches have been dispatched yet.
              </p>
            ) : (
              <div className="overflow-x-auto border border-link-border rounded-lg">
                <table className="w-full text-xs text-left">
                  <thead className="bg-link-tint text-link-text border-b border-link-border">
                    <tr>
                      <th className="py-2 px-3">Batch Code</th>
                      <th className="py-2 px-3">File</th>
                      <th className="py-2 px-3 text-right">Sent</th>
                      <th className="py-2 px-3 text-right">Skipped</th>
                      <th className="py-2 px-3">Dispatched By</th>
                      <th className="py-2 px-3">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-link-border-subtle">
                    {batches.map((b) => (
                      <tr key={b.id}>
                        <td className="py-2 px-3 font-mono font-semibold text-link-deep">{b.batch_code}</td>
                        <td className="py-2 px-3 text-link-text-strong">{b.filename}</td>
                        <td className="py-2 px-3 text-right font-mono font-semibold text-link-deep">{b.sent_count}</td>
                        <td className="py-2 px-3 text-right font-mono text-link-text-muted">{b.skipped_count}</td>
                        <td className="py-2 px-3 text-link-text">{b.uploaded_by_name || 'Staff'}</td>
                        <td className="py-2 px-3 text-link-text-muted">{formatDateTime(b.created_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        ) : dispatchResult ? (
          <div className="rounded-xl bg-link-tint border border-link-tint-border p-5 space-y-3 text-center">
            <CheckCircle2 className="w-9 h-9 text-link-deep mx-auto" />
            <div>
              <h3 className="text-base font-bold text-link-text-strong">
                Bulk Remittance Dispatched ({dispatchResult.batchCode})
              </h3>
              <p className="text-xs text-link-deep mt-1">
                Sent official remittance confirmation cards &amp; notifications to{' '}
                <strong>{dispatchResult.sentCount}</strong> member{dispatchResult.sentCount === 1 ? '' : 's'}
                {dispatchResult.skippedCount > 0 ? ` (${dispatchResult.skippedCount} skipped)` : ''}.
              </p>
            </div>
            <div className="flex items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  setRows([]);
                  setFilename('');
                  setDispatchResult(null);
                }}
                className={secondaryBtnClass}
              >
                Upload Another File
              </button>
              <button type="button" onClick={onClose} className={primaryBtnClass}>
                Done
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* File Drop / Picker */}
            <div className="rounded-xl border border-dashed border-[#B7D4AE] bg-link-tint p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-link-text-strong">
                  Upload CSV or Excel (.xlsx) Remittance Sheet
                </p>
                <p className="text-[11px] text-link-text-muted">
                  Columns: <span className="font-mono">voucher, GROSS AMOUNT, Transaction Fee, reference number, NAME, AMOUNT, sender</span> (up to 500 rows)
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) void handleUploadFile(f);
                    e.target.value = '';
                  }}
                />
                <button
                  type="button"
                  disabled={uploading}
                  onClick={() => fileInputRef.current?.click()}
                  className={primaryBtnClass}
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>{uploading ? 'Parsing File...' : rows.length > 0 ? 'Replace File' : 'Select CSV / XLSX'}</span>
                </button>
              </div>
            </div>

            {rows.length > 0 && (
              <div className="space-y-3">
                {/* Summary Strip */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs bg-link-surface-alt border border-link-border rounded-lg px-3.5 py-2.5">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-semibold text-link-text-strong">{filename}</span>
                    <span className="text-link-text-muted">Rows: <strong>{rows.length}</strong></span>
                    <span className="text-link-deep">Ready to Send: <strong>{readyRows.length}</strong></span>
                    <span className="font-mono text-link-text-strong">Total Net: <strong>{formatPhp(totalNetToSend)}</strong></span>
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-[11px] text-link-text cursor-pointer">
                    <input
                      type="checkbox"
                      checked={autoResolveOpenThread}
                      onChange={(e) => setAutoResolveOpenThread(e.target.checked)}
                      className="rounded border-link-border-strong accent-[#2E7D32]"
                    />
                    <span>Auto-mark open Collection tickets as Resolved</span>
                  </label>
                </div>

                {/* Preview & Member Matching Table */}
                <div className="max-h-[340px] overflow-auto border border-link-border rounded-lg">
                  <table className="w-full text-[11px] text-left">
                    <thead className="sticky top-0 bg-link-tint text-link-text border-b border-link-border z-10">
                      <tr>
                        <th className="py-2 px-2 w-8 text-center">Send</th>
                        <th className="py-2 px-2">Voucher / Ref</th>
                        <th className="py-2 px-2">Spreadsheet Name</th>
                        <th className="py-2 px-2">Matched Portal Member</th>
                        <th className="py-2 px-2 text-right">Gross</th>
                        <th className="py-2 px-2 text-right">Fee</th>
                        <th className="py-2 px-2 text-right">Net Amount</th>
                        <th className="py-2 px-2">Sender</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-link-border-subtle">
                      {rows.map((r) => {
                        const chosenId = overrideMemberMap[r.rowNumber];
                        const hasMember = typeof chosenId === 'number' && chosenId > 0;
                        const checked = Boolean(selectedMap[r.rowNumber] && hasMember);
                        return (
                          <tr
                            key={r.rowNumber}
                            className={
                              r.duplicateReference
                                ? 'bg-link-warning-bg'
                                : !hasMember
                                  ? 'bg-link-danger-bg/60'
                                  : 'bg-link-surface'
                            }
                          >
                            <td className="py-2 px-2 text-center">
                              <input
                                type="checkbox"
                                disabled={!hasMember}
                                checked={checked}
                                onChange={(e) =>
                                  setSelectedMap((prev) => ({ ...prev, [r.rowNumber]: e.target.checked }))
                                }
                                className="rounded border-link-border-strong accent-[#2E7D32]"
                              />
                            </td>
                            <td className="py-2 px-2 font-mono">
                              <div className="font-semibold text-link-text-strong">{r.voucherNumber || '—'}</div>
                              <div className="text-[10px] text-link-text-muted">{r.referenceNumber || 'Missing ref'}</div>
                              {r.duplicateReference && (
                                <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-link-warning">
                                  <AlertTriangle className="w-3 h-3" /> Dup Ref
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-2 font-medium text-link-text-strong">{r.recipientName}</td>
                            <td className="py-2 px-2 min-w-[230px]">
                              <div className="space-y-1">
                                <div className="flex items-center gap-1">
                                  <select
                                    value={chosenId}
                                    onChange={(e) => {
                                      const nextVal = e.target.value ? Number(e.target.value) : '';
                                      setOverrideMemberMap((prev) => ({ ...prev, [r.rowNumber]: nextVal }));
                                      setSelectedMap((prev) => ({
                                        ...prev,
                                        [r.rowNumber]: Boolean(nextVal && !r.duplicateReference),
                                      }));
                                    }}
                                    className="flex-1 min-w-0 px-2 py-1 text-[11px] rounded border border-link-border-strong bg-link-surface text-link-text-strong"
                                  >
                                    <option value="">
                                      {r.matchStatus === 'ambiguous'
                                        ? 'Multiple matches — pick member...'
                                        : 'Unmatched — search or skip...'}
                                    </option>
                                    {Array.from(
                                      new Map(
                                        [...(r.candidates || []), ...memberLookupPool].map((m) => [m.id, m])
                                      ).values()
                                    ).map((m) => (
                                      <option key={m.id} value={m.id}>
                                        {m.fullName} ({m.memberCode}
                                        {m.employeeNumber ? ` · ${m.employeeNumber}` : ''})
                                      </option>
                                    ))}
                                  </select>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      if (searchingRow === r.rowNumber) {
                                        setSearchingRow(null);
                                        setRowSearchText('');
                                        setRowSearchResults([]);
                                      } else {
                                        setSearchingRow(r.rowNumber);
                                        setRowSearchText('');
                                        setRowSearchResults([]);
                                      }
                                    }}
                                    className="px-2 py-1 text-[10px] font-medium rounded border border-link-border-strong bg-link-surface-alt text-link-deep hover:bg-link-tint shrink-0"
                                    title="Search member by name, code, or employee number"
                                  >
                                    {searchingRow === r.rowNumber ? 'Done' : 'Find'}
                                  </button>
                                </div>
                                {searchingRow === r.rowNumber && (
                                  <div className="p-1.5 rounded border border-[#D4E6D6] bg-[#F8FBF8] space-y-1">
                                    <input
                                      type="text"
                                      value={rowSearchText}
                                      onChange={async (e) => {
                                        const val = e.target.value;
                                        setRowSearchText(val);
                                        if (val.trim().length < 2) {
                                          setRowSearchResults([]);
                                          return;
                                        }
                                        try {
                                          const found = await apiGet<{ members: MemberDirectoryItem[] }>(
                                            `/api/internal/member-comms/remittances/member-search?q=${encodeURIComponent(val.trim())}`
                                          );
                                          setRowSearchResults(found.members);
                                        } catch {
                                          setRowSearchResults([]);
                                        }
                                      }}
                                      placeholder="Type name, member code, or emp #..."
                                      className="w-full px-2 py-1 text-[11px] rounded border border-[#CFD8D0] bg-link-surface"
                                    />
                                    {rowSearchResults.length > 0 && (
                                      <div className="max-h-28 overflow-y-auto divide-y divide-link-border-subtle bg-link-surface rounded border border-[#E2E6E2]">
                                        {rowSearchResults.map((m) => (
                                          <button
                                            key={m.id}
                                            type="button"
                                            onClick={() => {
                                              setMemberLookupPool((prev) =>
                                                prev.some((x) => x.id === m.id) ? prev : [...prev, m]
                                              );
                                              setOverrideMemberMap((prev) => ({ ...prev, [r.rowNumber]: m.id }));
                                              setSelectedMap((prev) => ({
                                                ...prev,
                                                [r.rowNumber]: !r.duplicateReference,
                                              }));
                                              setSearchingRow(null);
                                              setRowSearchText('');
                                              setRowSearchResults([]);
                                            }}
                                            className="w-full text-left px-2 py-1 text-[11px] hover:bg-link-tint text-link-text-strong"
                                          >
                                            <span className="font-semibold">{m.fullName}</span>{' '}
                                            <span className="text-link-text-muted">({m.memberCode})</span>
                                          </button>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                )}
                                {r.activeCollectionConvCode && hasMember && chosenId === r.matchedMemberId && (
                                  <p className="text-[10px] text-link-deep">
                                    Posts to open thread {r.activeCollectionConvCode}
                                  </p>
                                )}
                              </div>
                            </td>
                            <td className="py-2 px-2 text-right font-mono">{formatPhp(r.grossAmount)}</td>
                            <td className="py-2 px-2 text-right font-mono text-link-text-muted">{formatPhp(r.transactionFee)}</td>
                            <td className="py-2 px-2 text-right font-mono font-bold text-link-deep">{formatPhp(r.netAmount)}</td>
                            <td className="py-2 px-2 text-link-text">{r.senderName || '—'}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-link-border-subtle">
                  <p className="text-[11px] text-link-text-muted">
                    Members with an open Collection thread receive the confirmation there; others receive a new Collection thread + notification automatically.
                  </p>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={onClose} className={secondaryBtnClass}>
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={sending || readyRows.length === 0}
                      onClick={() => void handleSendAll()}
                      className={primaryBtnClass}
                    >
                      <Banknote className="w-3.5 h-3.5" />
                      <span>
                        {sending
                          ? 'Dispatching...'
                          : `Send to ${readyRows.length} Member${readyRows.length === 1 ? '' : 's'}`}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
