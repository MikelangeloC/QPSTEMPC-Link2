import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Download,
  ExternalLink,
  Eye,
  FileText,
  Folder,
  FolderPlus,
  Plus,
  Search,
  Upload,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useFeedback } from '../context/FeedbackContext.tsx';
import { useDebouncedValue, useUrlPageState, useUrlQueryState } from '../hooks/useUiState.ts';
import { ApiError, apiDownloadBlob, apiGet, apiPatch, apiPost } from '../lib/api.ts';
import type { Department } from '../types/domain.ts';
import {
  EmptyState,
  ErrorBanner,
  formatDate,
  formatDateTime,
  inputClass,
  labelClass,
  LoadingRows,
  MetricLedger,
  Modal,
  primaryBtnClass,
  secondaryBtnClass,
  SortableHeader,
  SplitWorkspace,
  StatusDot,
} from '../components/ui/Primitives.tsx';
import { WorkflowStepper } from '../components/ui/EnterpriseCharts.tsx';
import { StaffPicker } from '../components/ui/AsyncEntityPicker.tsx';
import { PaginationBar } from '../components/ui/PaginationBar.tsx';

interface DocumentRecord {
  id: number;
  doc_code: string;
  title: string;
  description: string;
  category: string;
  access_level: 'public_internal' | 'department' | 'restricted';
  status: string;
  retention_policy: string;
  expires_at: string | null;
  current_version: number;
  owner_name: string;
  department_name?: string;
  folder_name?: string;
  original_filename?: string;
  mime_type?: string;
  file_size?: number;
  tags_json?: string;
  updated_at: string;
}

type DocSortKey = 'doc_code' | 'title' | 'current_version' | 'status';

function formatAccessShort(level: string): string {
  if (level === 'public_internal') return 'Internal';
  if (level === 'department') return 'Dept';
  if (level === 'restricted') return 'Restricted';
  return level.replace(/_/g, ' ');
}

function formatAccessLabel(level: string): string {
  if (level === 'public_internal') return 'All Cooperative Staff';
  if (level === 'department') return 'Department Only';
  if (level === 'restricted') return 'Restricted Access';
  return level.replace(/_/g, ' ');
}

function parseDocTags(tagsJson?: string): string[] {
  if (!tagsJson) return [];
  try {
    const parsed = JSON.parse(tagsJson);
    if (Array.isArray(parsed)) {
      return parsed.map((t) => String(t).trim()).filter(Boolean);
    }
  } catch {
    return tagsJson
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean);
  }
  return [];
}

function formatFileSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function DocumentRepositoryPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { hasPermission } = useAuth();
  const feedback = useFeedback();
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [folders, setFolders] = useState<Array<{ id: number; name: string; access_level: string }>>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [selectedFolderId, setSelectedFolderId] = useUrlQueryState('folder', '');
  const [search, setSearch] = useUrlQueryState('q', '');
  const debouncedSearch = useDebouncedValue(search, 250);
  const [page, setPage] = useUrlPageState('page');
  const [total, setTotal] = useState(0);
  const [sortBy, setSortBy] = useState<DocSortKey>('doc_code');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const PAGE_SIZE = 25;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [selectedDocId, setSelectedDocId] = useState<number | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [folderOpen, setFolderOpen] = useState(false);

  const [previewDoc, setPreviewDoc] = useState<DocumentRecord | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMime, setPreviewMime] = useState('');
  const [previewText, setPreviewText] = useState('');

  const [folderName, setFolderName] = useState('');
  const [folderAccess, setFolderAccess] = useState<'public_internal' | 'department' | 'restricted'>('department');

  const [docTitle, setDocTitle] = useState('');
  const [docCat, setDocCat] = useState('Operational Policy');
  const [docAccess, setDocAccess] = useState<'public_internal' | 'department' | 'restricted'>('department');
  const [docDeptId, setDocDeptId] = useState('');
  const [docFolderId, setDocFolderId] = useState('');
  const [docTags, setDocTags] = useState('');
  const [docRetention, setDocRetention] = useState('5 Years Standard');
  const [docFile, setDocFile] = useState<File | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('new') === '1' && hasPermission('documents.write')) {
      setUploadOpen(true);
      params.delete('new');
      const next = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}`;
      window.history.replaceState(null, '', next);
    }
  }, [hasPermission]);

  const closePreview = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setPreviewText('');
    setPreviewMime('');
    setPreviewDoc(null);
  };

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const isPreviewableMime = (mime?: string) =>
    Boolean(
      mime &&
        ['application/pdf', 'image/png', 'image/jpeg', 'text/plain', 'text/csv', 'text/markdown'].includes(
          mime.toLowerCase()
        )
    );

  const handleQuickPreview = async (doc: DocumentRecord) => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewDoc(doc);
    setPreviewLoading(true);
    setPreviewUrl(null);
    setPreviewText('');
    setPreviewMime('');
    try {
      const { blob, mimeType } = await apiDownloadBlob(`/api/documents/${doc.id}/download?preview=true`);
      setPreviewMime(mimeType);
      if (mimeType.startsWith('text/') || mimeType.includes('csv')) {
        setPreviewText(await blob.text());
      } else {
        setPreviewUrl(URL.createObjectURL(blob));
      }
    } catch (err) {
      feedback.error(err instanceof ApiError ? err.message : 'Unable to load document preview.');
      setPreviewDoc(null);
    } finally {
      setPreviewLoading(false);
    }
  };

  const handleSort = (key: DocSortKey) => {
    if (sortBy === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(key);
      setSortDir('asc');
    }
  };

  const sortedDocuments = useMemo(() => {
    const copy = documents.slice();
    const dir = sortDir === 'asc' ? 1 : -1;
    copy.sort((a, b) => {
      if (sortBy === 'current_version') {
        return ((a.current_version || 0) - (b.current_version || 0)) * dir;
      }
      return String(a[sortBy] || '').localeCompare(String(b[sortBy] || '')) * dir;
    });
    return copy;
  }, [documents, sortBy, sortDir]);

  const selectedDoc = useMemo(() => {
    if (sortedDocuments.length === 0) return null;
    if (selectedDocId !== null) {
      const found = sortedDocuments.find((d) => d.id === selectedDocId);
      if (found) return found;
    }
    return sortedDocuments[0];
  }, [sortedDocuments, selectedDocId]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({
        limit: String(PAGE_SIZE),
        offset: String(page * PAGE_SIZE),
      });
      if (selectedFolderId) qs.set('folderId', selectedFolderId);
      if (debouncedSearch.trim()) qs.set('search', debouncedSearch.trim());
      const [docRes, fRes, dRes] = await Promise.all([
        apiGet<{ documents: DocumentRecord[]; total?: number }>(`/api/documents?${qs.toString()}`),
        apiGet<{ folders: typeof folders }>('/api/documents/folders'),
        apiGet<{ departments: Department[] }>('/api/org/departments'),
      ]);
      setDocuments(docRes.documents);
      setTotal(docRes.total ?? docRes.documents.length);
      setFolders(fRes.folders);
      setDepartments(dRes.departments);
      setDocDeptId((prev) => prev || String(dRes.departments[0]?.id || ''));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load documents.');
    } finally {
      setLoading(false);
    }
  }, [selectedFolderId, debouncedSearch, page]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiPost('/api/documents/folders', { name: folderName, accessLevel: folderAccess });
      setFolderOpen(false);
      setFolderName('');
      feedback.success('Document folder created.');
      await load();
    } catch (err) {
      feedback.error(err instanceof ApiError ? err.message : 'Unable to create folder.');
    }
  };

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!docFile) return;
    setError('');
    try {
      const fd = new FormData();
      fd.append('file', docFile);
      fd.append('title', docTitle);
      fd.append('category', docCat);
      fd.append('accessLevel', docAccess);
      if (docDeptId) fd.append('departmentId', docDeptId);
      if (docFolderId) fd.append('folderId', docFolderId);
      fd.append('tags', docTags);
      fd.append('retentionPolicy', docRetention);
      await apiPost('/api/documents', fd);
      setUploadOpen(false);
      setDocTitle('');
      setDocTags('');
      setDocFile(null);
      feedback.success('Controlled document uploaded.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Upload failed.');
      feedback.error(err instanceof ApiError ? err.message : 'Upload failed.');
    }
  };

  const handleDownload = async (docId: number) => {
    const { blob, filename } = await apiDownloadBlob(`/api/documents/${docId}/download`);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const approvedCount = documents.filter((d) => d.status === 'approved').length;
  const inReviewCount = documents.filter((d) => d.status === 'in_review' || d.status === 'draft').length;
  const restrictedCount = documents.filter((d) => d.access_level === 'restricted').length;
  const activeFolderObj = folders.find((f) => String(f.id) === selectedFolderId);

  return (
    <div className="space-y-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-3 border-b border-link-border">
        <div className="min-w-0">
          <h1 className="link-page-title">Document &amp; Records Repository</h1>
          <p className="link-meta mt-1">
            Controlled institutional files with folder scoping, version history, retention policies, and auditable downloads.
          </p>
        </div>
        {hasPermission('documents.write') && (
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button type="button" onClick={() => setFolderOpen(true)} className={secondaryBtnClass}>
              <FolderPlus className="w-3.5 h-3.5" />
              <span>New Folder</span>
            </button>
            <button type="button" onClick={() => setUploadOpen(true)} className={primaryBtnClass}>
              <Upload className="w-3.5 h-3.5" />
              <span>Upload Document</span>
            </button>
          </div>
        )}
      </header>

      {error && <ErrorBanner message={error} onRetry={load} />}

      <MetricLedger
        ariaLabel="Document repository metrics"
        items={[
          {
            id: 'total',
            label: 'Authorized Documents',
            value: total,
            hint: activeFolderObj ? activeFolderObj.name : 'All accessible folders',
          },
          {
            id: 'folders',
            label: 'Repository Folders',
            value: folders.length,
            hint: 'Scoped directories',
          },
          {
            id: 'approved',
            label: 'Approved (Page)',
            value: approvedCount,
            tone: 'accent',
            hint: 'Active controlled versions',
          },
          {
            id: 'review',
            label: 'Draft / In Review',
            value: inReviewCount,
            tone: inReviewCount > 0 ? 'warning' : 'default',
            hint: restrictedCount > 0 ? `${restrictedCount} restricted` : 'Pending governance sign-off',
          },
        ]}
      />

      {/* Three-Zone Repository Browser: Folder Tree | Metadata List | Persistent Document Inspector */}
      <section
        aria-label="Controlled document browser"
        className="bg-link-surface border border-link-border rounded-md overflow-hidden grid grid-cols-1 lg:grid-cols-[196px_minmax(0,1fr)_268px] divide-y lg:divide-y-0 lg:divide-x divide-link-border"
      >
        {/* Zone 1: Folder & Scope Tree */}
        <aside className="bg-link-surface-alt flex flex-col min-w-0">
          <div className="px-3.5 py-2.5 border-b border-link-border flex items-center justify-between">
            <h2 className="text-[12px] font-semibold text-link-text-strong">Folders</h2>
            <span className="font-mono text-[11px] text-link-text-muted tabular-nums">{folders.length + 1}</span>
          </div>
          <nav aria-label="Document folders" className="divide-y divide-link-border-subtle">
            <button
              type="button"
              onClick={() => {
                setSelectedFolderId('');
                setPage(0);
              }}
              className={`w-full text-left px-3.5 py-2.5 text-[13px] flex items-center justify-between gap-2 transition-colors border-l-[2.5px] ${
                !selectedFolderId
                  ? 'bg-link-tint border-l-[#2E7D32] text-link-text-strong font-semibold'
                  : 'border-l-transparent text-link-text hover:bg-link-surface'
              }`}
            >
              <span className="inline-flex items-center gap-2 min-w-0">
                <Folder className={`w-3.5 h-3.5 shrink-0 ${!selectedFolderId ? 'text-link-deep' : 'text-link-text-muted'}`} />
                <span className="truncate">All Authorized</span>
              </span>
              <span className="font-mono text-[11px] text-link-text-muted tabular-nums shrink-0">{total}</span>
            </button>
            {folders.map((f) => {
              const active = selectedFolderId === String(f.id);
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setSelectedFolderId(String(f.id));
                    setPage(0);
                  }}
                  className={`w-full text-left px-3.5 py-2.5 text-[13px] flex items-center justify-between gap-2 transition-colors border-l-[2.5px] ${
                    active
                      ? 'bg-link-tint border-l-[#2E7D32] text-link-text-strong font-semibold'
                      : 'border-l-transparent text-link-text hover:bg-link-surface'
                  }`}
                >
                  <span className="inline-flex items-center gap-2 min-w-0">
                    <Folder className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-link-deep' : 'text-link-text-muted'}`} />
                    <span className="truncate">{f.name}</span>
                  </span>
                  <span className="text-[11px] text-link-text-muted shrink-0">
                    {formatAccessShort(f.access_level)}
                  </span>
                </button>
              );
            })}
          </nav>
        </aside>

        {/* Zone 2: Dense Metadata Ledger */}
        <div className="min-w-0 bg-link-surface flex flex-col">
          <div className="px-4 py-2.5 border-b border-link-border bg-link-surface-alt flex flex-wrap items-center justify-between gap-2.5">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-link-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(0);
                }}
                placeholder="Search document title, code, or tags..."
                aria-label="Search documents"
                className={`${inputClass} pl-8 py-1.5`}
              />
            </div>
            <span className="text-[12px] text-link-text-muted font-mono tabular-nums">
              {activeFolderObj ? activeFolderObj.name : 'All Folders'} · {sortedDocuments.length} shown
            </span>
          </div>

          {loading ? (
            <div className="p-4">
              <LoadingRows rows={6} />
            </div>
          ) : documents.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No authorized documents found"
                description="Upload a controlled document or select another folder."
              />
            </div>
          ) : (
            <div className="overflow-x-auto flex-1">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-link-border bg-link-canvas text-[12px] font-medium text-link-text-muted">
                    <SortableHeader label="Code" sortKey="doc_code" activeKey={sortBy} direction={sortDir} onSort={handleSort} className="py-2 pl-3.5 pr-2.5" />
                    <SortableHeader label="Document & Category" sortKey="title" activeKey={sortBy} direction={sortDir} onSort={handleSort} className="py-2 px-2.5" />
                    <th className="py-2 px-2.5 font-medium">Scope</th>
                    <SortableHeader label="Status" sortKey="status" activeKey={sortBy} direction={sortDir} onSort={handleSort} className="py-2 px-2.5" />
                    <th className="py-2 pl-2 pr-3.5 font-medium text-right">Files</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-link-border-subtle text-[13px]">
                  {sortedDocuments.map((doc) => {
                    const isSelected = selectedDoc?.id === doc.id;
                    return (
                      <tr
                        key={doc.id}
                        onClick={() => setSelectedDocId(doc.id)}
                        className={`cursor-pointer transition-colors ${
                          isSelected ? 'bg-link-tint' : 'hover:bg-link-surface-hover'
                        }`}
                      >
                        <td className="py-2.5 pl-3.5 pr-2.5 font-mono text-[12px] text-link-text-muted whitespace-nowrap align-top">
                          <span className="block">{doc.doc_code}</span>
                          <span className="text-[11px] text-link-deep font-semibold tabular-nums">
                            v{doc.current_version}
                          </span>
                        </td>
                        <td className="py-2.5 px-2.5 min-w-0 align-top">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onNavigate(`/documents/${doc.id}`);
                            }}
                            className="font-medium text-link-text-strong hover:text-link-deep hover:underline text-left block leading-snug"
                          >
                            {doc.title}
                          </button>
                          <span className="text-[12px] text-link-text-muted">
                            {doc.category} · {doc.owner_name}
                          </span>
                        </td>
                        <td className="py-2.5 px-2.5 text-[12px] text-link-text whitespace-nowrap align-top">
                          {formatAccessShort(doc.access_level)}
                        </td>
                        <td className="py-2.5 px-2.5 whitespace-nowrap align-top">
                          <StatusDot status={doc.status} />
                        </td>
                        <td className="py-2.5 pl-2 pr-3.5 text-right whitespace-nowrap align-top">
                          <div
                            className="inline-flex items-center justify-end gap-1"
                            onClick={(e) => e.stopPropagation()}
                          >
                            {isPreviewableMime(doc.mime_type) && (
                              <button
                                type="button"
                                onClick={() => void handleQuickPreview(doc)}
                                title="Preview document"
                                aria-label={`Preview ${doc.title}`}
                                className="p-1.5 rounded text-link-text hover:text-link-deep hover:bg-link-tint transition-colors"
                              >
                                <Eye className="w-3.5 h-3.5" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleDownload(doc.id)}
                              title="Download document"
                              aria-label={`Download ${doc.title}`}
                              className="p-1.5 rounded text-link-deep hover:bg-link-tint transition-colors"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          <div className="px-4 py-2 border-t border-link-border bg-link-surface-alt">
            <PaginationBar
              page={page}
              pageSize={PAGE_SIZE}
              total={total}
              itemLabel="documents"
              onPageChange={setPage}
            />
          </div>
        </div>

        {/* Zone 3: Persistent Document Metadata Inspector */}
        <aside className="bg-link-surface-alt flex flex-col min-w-0">
          <div className="px-4 py-2.5 border-b border-link-border flex items-center justify-between">
            <h2 className="text-[12px] font-semibold text-link-text-strong">Document Inspector</h2>
            {selectedDoc && (
              <span className="font-mono text-[11px] text-link-deep font-semibold">
                v{selectedDoc.current_version}
              </span>
            )}
          </div>

          {!selectedDoc ? (
            <div className="p-5 text-center text-[12px] text-link-text-muted my-auto">
              <FileText className="w-5 h-5 mx-auto mb-2 text-link-text-muted" />
              <p>Select a document row to inspect version metadata, access scope, and retention details.</p>
            </div>
          ) : (
            <div className="p-4 space-y-4 flex-1 flex flex-col justify-between">
              <div className="space-y-4">
                <div>
                  <p className="font-mono text-[12px] text-link-deep font-semibold">
                    {selectedDoc.doc_code}
                  </p>
                  <h3 className="text-[14px] font-semibold text-link-text-strong mt-0.5 leading-snug">
                    {selectedDoc.title}
                  </h3>
                  <div className="mt-2">
                    <StatusDot status={selectedDoc.status} />
                  </div>
                </div>

                {selectedDoc.description && (
                  <p className="text-[12px] text-link-text leading-relaxed border-t border-link-border pt-3">
                    {selectedDoc.description}
                  </p>
                )}

                <dl className="border-t border-link-border pt-3 space-y-2 text-[12px]">
                  <div className="flex items-baseline justify-between gap-2">
                    <dt className="text-link-text-muted">Category</dt>
                    <dd className="text-link-text-strong font-medium text-right">{selectedDoc.category}</dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <dt className="text-link-text-muted">Owner</dt>
                    <dd className="text-link-text-strong text-right">{selectedDoc.owner_name}</dd>
                  </div>
                  {selectedDoc.department_name && (
                    <div className="flex items-baseline justify-between gap-2">
                      <dt className="text-link-text-muted">Department</dt>
                      <dd className="text-link-text-strong text-right">{selectedDoc.department_name}</dd>
                    </div>
                  )}
                  <div className="flex items-baseline justify-between gap-2">
                    <dt className="text-link-text-muted">Access Scope</dt>
                    <dd className="text-link-text-strong text-right">{formatAccessLabel(selectedDoc.access_level)}</dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <dt className="text-link-text-muted">Retention</dt>
                    <dd className="text-link-text-strong text-right">{selectedDoc.retention_policy || 'Standard'}</dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <dt className="text-link-text-muted">Expires</dt>
                    <dd className="font-mono text-link-text-strong tabular-nums text-right">
                      {formatDate(selectedDoc.expires_at)}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <dt className="text-link-text-muted">File Size</dt>
                    <dd className="font-mono text-link-text-strong tabular-nums text-right">
                      {formatFileSize(selectedDoc.file_size)}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <dt className="text-link-text-muted">Updated</dt>
                    <dd className="font-mono text-link-text-muted tabular-nums text-right">
                      {formatDate(selectedDoc.updated_at)}
                    </dd>
                  </div>
                </dl>

                {parseDocTags(selectedDoc.tags_json).length > 0 && (
                  <div className="border-t border-link-border pt-3">
                    <p className="text-[11px] font-medium text-link-text-muted mb-1">Tags</p>
                    <p className="text-[12px] text-link-text">
                      {parseDocTags(selectedDoc.tags_json).join(' · ')}
                    </p>
                  </div>
                )}
              </div>

              <div className="border-t border-link-border pt-3 space-y-2">
                <button
                  type="button"
                  onClick={() => onNavigate(`/documents/${selectedDoc.id}`)}
                  className={`${primaryBtnClass} w-full`}
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open Version Ledger</span>
                </button>
                <div className="grid grid-cols-2 gap-2">
                  {isPreviewableMime(selectedDoc.mime_type) && (
                    <button
                      type="button"
                      onClick={() => void handleQuickPreview(selectedDoc)}
                      className={`${secondaryBtnClass} w-full`}
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>Preview</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => void handleDownload(selectedDoc.id)}
                    className={`${secondaryBtnClass} w-full ${!isPreviewableMime(selectedDoc.mime_type) ? 'col-span-2' : ''}`}
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Download</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </aside>
      </section>

      <Modal open={folderOpen} onClose={() => setFolderOpen(false)} title="Create Folder">
        <form onSubmit={handleCreateFolder} className="space-y-3">
          <div>
            <label className={labelClass}>Folder Name</label>
            <input type="text" required value={folderName} onChange={(e) => setFolderName(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Access Scope</label>
            <select value={folderAccess} onChange={(e) => setFolderAccess(e.target.value as typeof folderAccess)} className={inputClass}>
              <option value="public_internal">All Cooperative Staff</option>
              <option value="department">Department Restricted</option>
              <option value="restricted">Restricted (Owner / Admin)</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setFolderOpen(false)} className={secondaryBtnClass}>Cancel</button>
            <button type="submit" className={primaryBtnClass}>Create Folder</button>
          </div>
        </form>
      </Modal>

      <Modal
        open={uploadOpen}
        onClose={() => setUploadOpen(false)}
        title="Upload Controlled Document"
        isDirty={Boolean(docTitle.trim() || docTags.trim() || docFile)}
      >
        <form onSubmit={handleUpload} className="space-y-3.5">
          <div>
            <label className={labelClass}>Document Title</label>
            <input type="text" required value={docTitle} onChange={(e) => setDocTitle(e.target.value)} className={inputClass} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Category</label>
              <input type="text" required value={docCat} onChange={(e) => setDocCat(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Access Restriction</label>
              <select value={docAccess} onChange={(e) => setDocAccess(e.target.value as typeof docAccess)} className={inputClass}>
                <option value="public_internal">All Internal Personnel</option>
                <option value="department">Department Only</option>
                <option value="restricted">Restricted (Owner + Explicit Grants)</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Department</label>
              <select value={docDeptId} onChange={(e) => setDocDeptId(e.target.value)} className={inputClass}>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Folder</label>
              <select value={docFolderId} onChange={(e) => setDocFolderId(e.target.value)} className={inputClass}>
                <option value="">Root Repository</option>
                {folders.map((f) => (
                  <option key={f.id} value={f.id}>{f.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Retention Policy</label>
              <input type="text" value={docRetention} onChange={(e) => setDocRetention(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Tags (comma-separated)</label>
              <input type="text" value={docTags} onChange={(e) => setDocTags(e.target.value)} className={inputClass} placeholder="policy, 2026" />
            </div>
          </div>
          <div>
            <label className={labelClass}>File (PDF, Office, CSV, Image — max 25MB)</label>
            <input
              type="file"
              required
              onChange={(e) => setDocFile(e.target.files?.[0] || null)}
              className="text-xs"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setUploadOpen(false)} className={secondaryBtnClass}>Cancel</button>
            <button type="submit" className={primaryBtnClass}>Upload Document</button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(previewDoc)}
        onClose={closePreview}
        title={previewDoc ? `${previewDoc.doc_code} — ${previewDoc.title}` : 'Document Preview'}
        maxWidth="max-w-4xl"
      >
        {previewLoading ? (
          <LoadingRows rows={4} />
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-link-text-muted pb-2 border-b border-link-border">
              <span>
                {previewDoc?.original_filename || previewDoc?.title} · v{previewDoc?.current_version} · Auditable preview logged
              </span>
              {previewDoc && (
                <button
                  type="button"
                  onClick={() => void handleDownload(previewDoc.id)}
                  className={secondaryBtnClass}
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download File</span>
                </button>
              )}
            </div>
            {previewText ? (
              <pre className="text-xs font-mono bg-link-surface-alt p-4 rounded border border-link-border overflow-auto max-h-[65vh] whitespace-pre-wrap">
                {previewText}
              </pre>
            ) : previewMime.startsWith('image/') && previewUrl ? (
              <div className="flex justify-center bg-link-surface-alt p-3 rounded border border-link-border">
                <img src={previewUrl} alt={previewDoc?.title || 'Document preview'} className="max-h-[65vh] rounded object-contain" />
              </div>
            ) : previewUrl ? (
              <iframe
                title={previewDoc?.title || 'Document Preview'}
                src={previewUrl}
                className="w-full h-[65vh] border border-link-border rounded bg-link-surface"
              />
            ) : (
              <p className="text-xs text-link-text-muted">
                Inline preview is not available for this file format. Use Download File above to open locally.
              </p>
            )}
          </div>
        )}
      </Modal>
    </div>
  );
}

export function DocumentDetailPage({
  docId,
  onNavigate,
}: {
  docId: number;
  onNavigate: (path: string) => void;
}) {
  const { hasPermission } = useAuth();
  const [data, setData] = useState<{
    document: DocumentRecord;
    versions: Array<{
      id: number;
      version_number: number;
      original_filename: string;
      mime_type: string;
      file_size: number;
      sha256_hash: string;
      change_notes: string;
      uploaded_by_name: string;
      created_at: string;
    }>;
    grants: Array<{ user_id: number; full_name: string; employee_code: string }>;
  } | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMime, setPreviewMime] = useState('');
  const [previewText, setPreviewText] = useState('');
  const [newVerFile, setNewVerFile] = useState<File | null>(null);
  const [changeNotes, setChangeNotes] = useState('');
  const [grantUserId, setGrantUserId] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const dRes = await apiGet<NonNullable<typeof data>>(`/api/documents/${docId}`);
      setData(dRes);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load document.');
    } finally {
      setLoading(false);
    }
  }, [docId]);

  useEffect(() => {
    load();
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [load]);

  const handlePreview = async () => {
    const { blob, mimeType } = await apiDownloadBlob(`/api/documents/${docId}/download?preview=true`);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewMime(mimeType);
    if (mimeType.startsWith('text/') || mimeType.includes('csv')) {
      setPreviewText(await blob.text());
      setPreviewUrl(null);
    } else {
      setPreviewText('');
      setPreviewUrl(URL.createObjectURL(blob));
    }
  };

  const handleDownloadVersion = async (ver: number) => {
    const { blob, filename } = await apiDownloadBlob(`/api/documents/${docId}/download?version=${ver}`);
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleUploadVersion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newVerFile) return;
    const fd = new FormData();
    fd.append('file', newVerFile);
    fd.append('changeNotes', changeNotes);
    await apiPost(`/api/documents/${docId}/versions`, fd);
    setNewVerFile(null);
    setChangeNotes('');
    await load();
  };

  const handleStatusChange = async (status: string) => {
    try {
      await apiPatch(`/api/documents/${docId}/status`, { status });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Status update failed.');
    }
  };

  const handleGrant = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!grantUserId) return;
    await apiPost(`/api/documents/${docId}/grants`, { userId: Number(grantUserId), canEdit: false });
    setGrantUserId('');
    await load();
  };

  if (loading) return <LoadingRows rows={5} />;
  if (error && !data) return <ErrorBanner message={error} onRetry={load} />;
  if (!data) return null;

  const doc = data.document;

  const docSteps = [
    { key: 'draft', label: 'Draft' },
    { key: 'in_review', label: 'In Review' },
    { key: 'approved', label: 'Approved' },
    { key: 'archived', label: 'Archived' },
  ];
  const docStepIdxMap: Record<string, number> = {
    draft: 0,
    in_review: 1,
    approved: 2,
    archived: 3,
    expired: 3,
  };
  const docStepIdx = docStepIdxMap[doc.status] ?? 0;

  return (
    <div className="space-y-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-3 border-b border-link-border">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-link-text-muted mb-1">
            <button
              type="button"
              onClick={() => onNavigate('/documents')}
              className="inline-flex items-center gap-1 hover:text-link-text-strong transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Documents</span>
            </button>
            <span aria-hidden="true">/</span>
            <span className="font-mono font-semibold text-link-deep">{doc.doc_code}</span>
            <span aria-hidden="true">·</span>
            <span>{doc.category}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">v{doc.current_version}</span>
          </div>
          <h1 className="link-page-title">{doc.title}</h1>
          <p className="link-meta mt-0.5">
            Owner: {doc.owner_name} · {formatAccessLabel(doc.access_level)} · Retention: {doc.retention_policy}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button type="button" onClick={handlePreview} className={secondaryBtnClass}>
            <Eye className="w-3.5 h-3.5" />
            <span>Preview</span>
          </button>
          <button type="button" onClick={() => handleDownloadVersion(doc.current_version)} className={primaryBtnClass}>
            <Download className="w-3.5 h-3.5" />
            <span>Download v{doc.current_version}</span>
          </button>
        </div>
      </header>

      {error && <ErrorBanner message={error} />}

      <div className="bg-link-surface border border-link-border rounded-md px-5 py-3">
        <WorkflowStepper
          steps={docSteps}
          currentIndex={docStepIdx}
          isBlockedOrRejected={doc.status === 'expired'}
        />
      </div>

      {(previewUrl || previewText) && (
        <section className="bg-link-surface border border-link-border rounded-md overflow-hidden">
          <div className="px-4 py-2.5 border-b border-link-border bg-link-surface-alt flex items-center justify-between">
            <h2 className="link-section-title">Authenticated Document Preview</h2>
            <button
              type="button"
              onClick={() => {
                if (previewUrl) URL.revokeObjectURL(previewUrl);
                setPreviewUrl(null);
                setPreviewText('');
              }}
              className="text-[12px] text-link-text-muted hover:text-link-text-strong"
            >
              Close Preview
            </button>
          </div>
          <div className="p-4">
            {previewText ? (
              <pre className="text-xs font-mono bg-link-surface-alt p-4 rounded border border-link-border overflow-x-auto max-h-96">
                {previewText}
              </pre>
            ) : previewMime.startsWith('image/') && previewUrl ? (
              <img src={previewUrl} alt={doc.title} className="max-h-96 rounded border border-link-border" />
            ) : previewUrl ? (
              <iframe title="Document Preview" src={previewUrl} className="w-full h-96 border border-link-border rounded" />
            ) : null}
          </div>
        </section>
      )}

      <SplitWorkspace
        ratio="65-35"
        primary={
          <div className="divide-y divide-link-border">
            <section className="p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="link-section-title">Version History Ledger</h2>
                <span className="font-mono text-[12px] text-link-text-muted tabular-nums">
                  {data.versions.length} version{data.versions.length === 1 ? '' : 's'}
                </span>
              </div>
              <div className="divide-y divide-link-border-subtle">
                {data.versions.map((v) => (
                  <div key={v.id} className="py-3 flex items-start justify-between gap-3 text-[13px]">
                    <div className="min-w-0">
                      <p className="font-medium text-link-text-strong">
                        <span className="font-mono text-link-deep mr-1.5">v{v.version_number}</span>
                        <span>{v.original_filename}</span>
                      </p>
                      <p className="text-[12px] text-link-text-muted mt-0.5">
                        {v.uploaded_by_name} · <span className="font-mono tabular-nums">{formatDateTime(v.created_at)}</span> ·{' '}
                        <span className="font-mono tabular-nums">{formatFileSize(v.file_size)}</span>
                      </p>
                      {v.change_notes && (
                        <p className="text-[12px] text-link-text mt-1">{v.change_notes}</p>
                      )}
                      <p className="font-mono text-[11px] text-link-text-muted truncate mt-1">
                        SHA-256: {v.sha256_hash}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleDownloadVersion(v.version_number)}
                      className={secondaryBtnClass}
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Download</span>
                    </button>
                  </div>
                ))}
              </div>
            </section>

            {hasPermission('documents.write') && (
              <section className="p-5 bg-link-surface-alt">
                <h3 className="text-[13px] font-semibold text-link-text-strong mb-3">Commit New Version</h3>
                <form onSubmit={handleUploadVersion} className="flex flex-wrap items-end gap-3">
                  <div className="w-full sm:w-56">
                    <label className={labelClass}>Replacement File</label>
                    <input
                      type="file"
                      required
                      onChange={(e) => setNewVerFile(e.target.files?.[0] || null)}
                      className="text-xs w-full"
                    />
                  </div>
                  <div className="flex-1 min-w-[200px]">
                    <label className={labelClass}>Change Notes</label>
                    <input
                      type="text"
                      value={changeNotes}
                      onChange={(e) => setChangeNotes(e.target.value)}
                      placeholder="Summary of revision..."
                      className={inputClass}
                    />
                  </div>
                  <button type="submit" className={primaryBtnClass}>
                    <Plus className="w-3.5 h-3.5" />
                    <span>Commit Version</span>
                  </button>
                </form>
              </section>
            )}
          </div>
        }
        secondary={
          <div className="divide-y divide-link-border">
            <section className="p-5 space-y-3">
              <h2 className="link-section-title">Governance &amp; Lifecycle</h2>
              <dl className="space-y-2.5 text-[12px]">
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-link-text-muted">Status</dt>
                  <dd><StatusDot status={doc.status} /></dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-link-text-muted">Access Scope</dt>
                  <dd className="font-medium text-link-text-strong">{formatAccessLabel(doc.access_level)}</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-link-text-muted">Retention Policy</dt>
                  <dd className="text-link-text-strong">{doc.retention_policy || 'Standard'}</dd>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-link-text-muted">Expiration</dt>
                  <dd className="font-mono text-link-text-strong tabular-nums">{formatDate(doc.expires_at)}</dd>
                </div>
              </dl>

              {hasPermission('documents.write') && (
                <div className="pt-3 border-t border-link-border">
                  <label className={labelClass}>Review / Approval Workflow</label>
                  <select value={doc.status} onChange={(e) => handleStatusChange(e.target.value)} className={inputClass}>
                    <option value="draft">Draft</option>
                    <option value="in_review">In Review</option>
                    {hasPermission('documents.approve') && <option value="approved">Approved</option>}
                    <option value="archived">Archived</option>
                    <option value="expired">Expired</option>
                  </select>
                </div>
              )}
            </section>

            <section className="p-5 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="link-section-title">Restricted Access Grants</h2>
                <span className="font-mono text-[12px] text-link-text-muted tabular-nums">{data.grants.length}</span>
              </div>
              <div className="space-y-2 text-[12px]">
                {data.grants.length === 0 ? (
                  <p className="text-link-text-muted">No individual user grants assigned.</p>
                ) : (
                  data.grants.map((g) => (
                    <div key={g.user_id} className="flex items-center justify-between gap-2 py-1 border-b border-link-border-subtle last:border-b-0">
                      <span className="font-medium text-link-text-strong">{g.full_name}</span>
                      <span className="font-mono text-link-text-muted">{g.employee_code}</span>
                    </div>
                  ))
                )}
              </div>
              <form onSubmit={handleGrant} className="flex gap-2 items-start pt-1">
                <StaffPicker
                  value={grantUserId}
                  onChange={(staff) => setGrantUserId(staff ? String(staff.id) : '')}
                  placeholder="Search staff to grant access..."
                  emptyOptionLabel=""
                  className="flex-1"
                />
                <button type="submit" className={secondaryBtnClass}>Grant</button>
              </form>
            </section>
          </div>
        }
      />
    </div>
  );
}
