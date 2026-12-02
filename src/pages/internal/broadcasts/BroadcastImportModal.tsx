import React, { useRef } from 'react';
import { FileSpreadsheet, Upload } from 'lucide-react';
import {
  Modal,
  inputClass,
  labelClass,
  primaryBtnClass,
  secondaryBtnClass,
} from '../../../components/ui/Primitives.tsx';

const IMPORT_TARGET_FIELDS: Array<{ key: string; label: string; required?: boolean }> = [
  { key: 'full_name', label: 'Full Name', required: true },
  { key: 'membership_number', label: 'Membership Number' },
  { key: 'mobile_number', label: 'Mobile Number (+639 / 09)' },
  { key: 'email', label: 'Email Address' },
  { key: 'membership_status', label: 'Membership Status' },
  { key: 'area_municipality', label: 'Area / Municipality' },
  { key: 'district', label: 'District' },
  { key: 'branch', label: 'Branch / Office' },
  { key: 'admission_date', label: 'Admission / Joined Date (YYYY-MM-DD)' },
];

export interface ImportPreviewPayload {
  filename: string;
  totalRows: number;
  headers: string[];
  suggestedMapping: Record<string, string>;
  sampleRows: Array<Record<string, unknown>>;
}

export function BroadcastImportModal({
  open,
  onClose,
  importFile,
  importPreview,
  importMapping,
  submitting,
  onSelectFile,
  onChangeMapping,
  onCommit,
}: {
  open: boolean;
  onClose: () => void;
  importFile: File | null;
  importPreview: ImportPreviewPayload | null;
  importMapping: Record<string, string>;
  submitting: boolean;
  onSelectFile: (file: File) => void;
  onChangeMapping: (next: Record<string, string>) => void;
  onCommit: () => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Import Member Roster (CSV / Excel .xlsx)"
      maxWidth="max-w-3xl"
    >
      <div className="space-y-4">
        <div className="p-4 rounded-lg border border-dashed border-link-border-strong bg-link-surface-alt text-center">
          <input
            ref={fileInputRef}
            type="file"
            accept=".csv,.xlsx"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onSelectFile(f);
            }}
          />
          <FileSpreadsheet className="w-7 h-7 text-link-deep mx-auto mb-2" />
          <p className="text-sm font-medium text-link-text-strong">
            {importFile ? importFile.name : 'Select a .csv or .xlsx member masterlist'}
          </p>
          <p className="text-xs text-link-text-muted mt-1">
            Duplicates are merged automatically, Philippine mobile numbers normalized to +639XXXXXXXXX, and permanent RA 10173 opt-outs are always preserved.
          </p>
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className={`${secondaryBtnClass} mt-3`}
          >
            <Upload className="w-4 h-4" />
            {importFile ? 'Choose Different File' : 'Select Spreadsheet File'}
          </button>
        </div>

        {importPreview && (
          <div className="space-y-4">
            <div className="flex items-center justify-between text-xs bg-link-tint border border-link-tint-border rounded px-3 py-2 text-link-deep">
              <span>
                Detected <strong>{importPreview.totalRows.toLocaleString()}</strong> rows and{' '}
                <strong>{importPreview.headers.length}</strong> columns.
              </span>
              <span>Verify field mapping below before committing.</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {IMPORT_TARGET_FIELDS.map((tf) => (
                <div key={tf.key}>
                  <label className={labelClass}>
                    {tf.label} {tf.required ? <span className="text-link-danger">*</span> : null}
                  </label>
                  <select
                    className={inputClass}
                    value={importMapping[tf.key] || ''}
                    onChange={(e) => onChangeMapping({ ...importMapping, [tf.key]: e.target.value })}
                  >
                    <option value="">-- Skip / Not Mapped --</option>
                    {importPreview.headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 pt-3 border-t border-link-border-subtle">
              <button type="button" onClick={onClose} className={secondaryBtnClass}>
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting || !importMapping.full_name}
                onClick={onCommit}
                className={primaryBtnClass}
              >
                Commit Import ({importPreview.totalRows.toLocaleString()} Rows)
              </button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
