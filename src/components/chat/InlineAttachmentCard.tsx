import React, { useEffect, useState } from 'react';
import { Eye, FileText, Image as ImageIcon, X } from 'lucide-react';
import { apiDownloadBlob, memberApiDownloadBlob } from '../../lib/api.ts';

export interface ChatAttachmentMeta {
  id: number;
  message_id?: number | null;
  original_filename: string;
  mime_type: string;
  file_size: number;
  uploader_type?: string;
}

const thumbUrlCache = new Map<string, string>();

export function InlineAttachmentCard({
  attachment,
  scope,
  isMine,
  onOpenPreview,
}: {
  attachment: ChatAttachmentMeta;
  scope: 'member' | 'staff';
  isMine: boolean;
  onOpenPreview: (attachmentId: number) => void;
}) {
  const isImage = (attachment.mime_type || '').startsWith('image/');
  const cacheKey = `${scope}:${attachment.id}`;
  const [thumbUrl, setThumbUrl] = useState<string | null>(() => thumbUrlCache.get(cacheKey) || null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!isImage || thumbUrl || failed) return;
    let cancelled = false;
    const url =
      scope === 'member'
        ? `/api/portal/me/attachments/${attachment.id}`
        : `/api/internal/member-comms/attachments/${attachment.id}`;
    const downloader = scope === 'member' ? memberApiDownloadBlob : apiDownloadBlob;

    downloader(url)
      .then(({ blob }) => {
        if (cancelled) return;
        const objUrl = URL.createObjectURL(blob);
        thumbUrlCache.set(cacheKey, objUrl);
        setThumbUrl(objUrl);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });

    return () => {
      cancelled = true;
    };
  }, [attachment.id, cacheKey, failed, isImage, scope, thumbUrl]);

  const sizeLabel = `${Math.max(1, Math.ceil((attachment.file_size || 0) / 1024))} KB`;

  if (isImage) {
    return (
      <button
        type="button"
        onClick={() => onOpenPreview(attachment.id)}
        className={`mt-2 block text-left rounded-xl overflow-hidden border transition-opacity hover:opacity-95 ${
          isMine ? 'border-white/25 bg-black/10' : 'border-link-border-strong bg-link-surface-alt'
        }`}
      >
        {thumbUrl ? (
          <img
            src={thumbUrl}
            alt={attachment.original_filename}
            className="max-h-52 max-w-[260px] w-auto object-cover block"
          />
        ) : (
          <div className="w-48 h-28 flex items-center justify-center gap-1.5 text-xs opacity-80">
            <ImageIcon className="w-4 h-4" />
            <span>{failed ? 'Tap to open image' : 'Loading photo...'}</span>
          </div>
        )}
        <div
          className={`px-2.5 py-1.5 text-[11px] flex items-center justify-between gap-2 ${
            isMine ? 'bg-black/20 text-white' : 'bg-link-surface text-link-text'
          }`}
        >
          <span className="truncate max-w-[180px]">{attachment.original_filename}</span>
          <span className="shrink-0 opacity-80">{sizeLabel}</span>
        </div>
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => onOpenPreview(attachment.id)}
      className={`mt-2 w-full max-w-[280px] flex items-center gap-2.5 px-3 py-2 rounded-xl border text-left transition-colors ${
        isMine
          ? 'bg-white/15 border-white/25 text-white hover:bg-white/20'
          : 'bg-link-surface-alt border-link-border-strong text-link-text-strong hover:border-link-deep'
      }`}
    >
      <FileText className={`w-4 h-4 shrink-0 ${isMine ? 'text-[#D7F0D4]' : 'text-link-deep'}`} />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-medium truncate">{attachment.original_filename}</p>
        <p className={`text-[10px] ${isMine ? 'text-white/80' : 'text-link-text-muted'}`}>{sizeLabel} · Tap to preview</p>
      </div>
      <Eye className={`w-3.5 h-3.5 shrink-0 ${isMine ? 'text-white/80' : 'text-link-text-muted'}`} />
    </button>
  );
}

export interface StagedFile {
  id: string;
  file: File;
  previewUrl: string | null;
}

export function createStagedFiles(fileList: FileList | File[]): StagedFile[] {
  const arr = Array.from(fileList);
  return arr.map((file) => ({
    id: `${file.name}-${file.size}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    file,
    previewUrl: file.type.startsWith('image/') ? URL.createObjectURL(file) : null,
  }));
}

export function revokeStagedFiles(files: StagedFile[]): void {
  for (const f of files) {
    if (f.previewUrl) URL.revokeObjectURL(f.previewUrl);
  }
}

export function StagedFilesBar({
  files,
  onRemove,
}: {
  files: StagedFile[];
  onRemove: (id: string) => void;
}) {
  if (files.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-2 pb-1">
      {files.map((item) => (
        <div
          key={item.id}
          className="relative flex items-center gap-2 pr-2 pl-1.5 py-1 rounded-xl border border-link-tint-border bg-link-tint text-xs text-link-text-strong max-w-[220px]"
        >
          {item.previewUrl ? (
            <img
              src={item.previewUrl}
              alt={item.file.name}
              className="w-9 h-9 rounded-lg object-cover border border-link-border-strong shrink-0"
            />
          ) : (
            <div className="w-9 h-9 rounded-lg bg-link-surface border border-link-border-strong flex items-center justify-center shrink-0">
              <FileText className="w-4 h-4 text-link-deep" />
            </div>
          )}
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-medium truncate">{item.file.name}</p>
            <p className="text-[10px] text-link-text-muted">{Math.max(1, Math.ceil(item.file.size / 1024))} KB</p>
          </div>
          <button
            type="button"
            onClick={() => onRemove(item.id)}
            aria-label={`Remove ${item.file.name}`}
            className="p-1 rounded-full hover:bg-link-tint text-link-text"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      ))}
    </div>
  );
}

/* --------------------- UNSENT DRAFT PERSISTENCE HELPERS --------------------- */

export function loadChatDraft(key: string): string {
  if (typeof window === 'undefined') return '';
  try {
    return window.sessionStorage.getItem(`qpstempc_draft:${key}`) || '';
  } catch {
    return '';
  }
}

export function saveChatDraft(key: string, value: string): void {
  if (typeof window === 'undefined') return;
  try {
    if (value) {
      window.sessionStorage.setItem(`qpstempc_draft:${key}`, value);
    } else {
      window.sessionStorage.removeItem(`qpstempc_draft:${key}`);
    }
  } catch {
    // ignore storage errors
  }
}

export function clearChatDraft(key: string): void {
  saveChatDraft(key, '');
}
