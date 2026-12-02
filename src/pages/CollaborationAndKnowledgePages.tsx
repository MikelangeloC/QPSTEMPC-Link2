import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BookOpen,
  Check,
  CheckCheck,
  MessageSquare,
  Plus,
  Search,
  Send,
  Upload,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useFeedback } from '../context/FeedbackContext.tsx';
import { useDebouncedValue, useUrlPageState, useUrlQueryState } from '../hooks/useUiState.ts';
import { ApiError, apiGet, apiPatch, apiPost } from '../lib/api.ts';
import { enqueueOfflineAction, isNetworkOfflineError } from '../lib/offlineQueue.ts';
import { useRealtimeSubscription } from '../lib/realtimeClient.ts';
import type { Department, EmployeeSummary } from '../types/domain.ts';
import {
  EmptyState,
  ErrorBanner,
  formatDate,
  formatDateTime,
  inputClass,
  labelClass,
  LoadingRows,
  Modal,
  PageHeader,
  Panel,
  primaryBtnClass,
  PriorityText,
  secondaryBtnClass,
  SortableHeader,
  StatusIndicator,
} from '../components/ui/Primitives.tsx';
import { StaffPicker } from '../components/ui/AsyncEntityPicker.tsx';
import { PaginationBar } from '../components/ui/PaginationBar.tsx';

/* -------------------------------------------------------------------------- */
/* Screen 21: Communication Center                                            */
/* -------------------------------------------------------------------------- */

interface ChannelSummary {
  id: number;
  name: string;
  channel_type: 'department' | 'group' | 'project' | 'direct';
  department_id: number | null;
  department_name?: string | null;
  message_count: number;
  last_message_at: string | null;
  last_message_preview: string | null;
  last_read_at: string | null;
}

interface ChannelMessage {
  id: number;
  channel_id: number;
  sender_id: number;
  sender_name: string;
  sender_code: string;
  body: string;
  attachment_doc_id: number | null;
  attachment_doc_code?: string | null;
  attachment_doc_title?: string | null;
  mentions_json: string;
  created_at: string;
}

export function CommunicationCenterPage({
  onNavigate,
}: {
  onNavigate: (path: string) => void;
}) {
  const { user } = useAuth();
  const feedback = useFeedback();
  const [channels, setChannels] = useState<ChannelSummary[]>([]);
  const [selectedChannelId, setSelectedChannelId] = useState<number | null>(() => {
    const params = new URLSearchParams(window.location.search);
    const c = params.get('channel');
    return c ? Number(c) : null;
  });
  const [messages, setMessages] = useState<ChannelMessage[]>([]);
  const [readers, setReaders] = useState<Array<{ user_id: number; full_name: string; last_read_at: string | null }>>([]);
  const [employees, setEmployees] = useState<EmployeeSummary[]>([]);
  const [docs, setDocs] = useState<Array<{ id: number; doc_code: string; title: string }>>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [body, setBody] = useState('');
  const [attachmentDocId, setAttachmentDocId] = useState('');
  const [mentionId, setMentionId] = useState('');
  const [sending, setSending] = useState(false);

  const [createOpen, setCreateOpen] = useState(false);
  const [newName, setNewName] = useState('');
  const [newType, setNewType] = useState<'group' | 'direct'>('group');
  const [selectedMembers, setSelectedMembers] = useState<number[]>([]);

  const loadChannels = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [cRes, eRes, dRes] = await Promise.all([
        apiGet<{ channels: ChannelSummary[] }>('/api/collab/channels'),
        apiGet<{ employees: EmployeeSummary[] }>('/api/org/employees'),
        apiGet<{ documents: Array<{ id: number; doc_code: string; title: string }> }>('/api/documents').catch(() => ({
          documents: [],
        })),
      ]);
      setChannels(cRes.channels);
      setEmployees(eRes.employees);
      setDocs(dRes.documents);
      if (!selectedChannelId && cRes.channels[0]) {
        setSelectedChannelId(cRes.channels[0].id);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load communication channels.');
    } finally {
      setLoading(false);
    }
  }, [selectedChannelId]);

  const loadMessages = useCallback(async (chId: number, searchTerm: string) => {
    try {
      const qs = searchTerm.trim() ? `?search=${encodeURIComponent(searchTerm.trim())}` : '';
      const res = await apiGet<{
        messages: ChannelMessage[];
        readers: typeof readers;
      }>(`/api/collab/channels/${chId}/messages${qs}`);
      setMessages(res.messages);
      setReaders(res.readers);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load channel messages.');
    }
  }, []);

  useEffect(() => {
    loadChannels();
  }, [loadChannels]);

  useEffect(() => {
    if (selectedChannelId) {
      loadMessages(selectedChannelId, search);
    }
  }, [selectedChannelId, search, loadMessages]);

  // Real-time push for internal channel messages (idempotent by message ID)
  useRealtimeSubscription('staff', Boolean(user), (evt) => {
    if (evt.type !== 'channel:message') return;
    const chId = Number(evt.channelId);
    const incoming = evt.message as ChannelMessage | undefined;
    if (!incoming || !Number.isFinite(chId)) return;

    setChannels((prev) =>
      prev.map((c) =>
        c.id === chId
          ? {
              ...c,
              message_count: Number(c.message_count || 0) + 1,
              last_message_at: incoming.created_at,
              last_message_preview: incoming.body,
            }
          : c
      )
    );

    if (chId === selectedChannelId && !search.trim()) {
      setMessages((prev) => (prev.some((m) => m.id === incoming.id) ? prev : [...prev, incoming]));
    }
  });

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedChannelId || !body.trim()) return;
    setSending(true);
    setError('');
    const payload = {
      body: body.trim(),
      attachmentDocId: attachmentDocId ? Number(attachmentDocId) : null,
      mentionUserIds: mentionId ? [Number(mentionId)] : [],
    };
    try {
      await apiPost(`/api/collab/channels/${selectedChannelId}/messages`, payload);
      setBody('');
      setAttachmentDocId('');
      setMentionId('');
      await loadMessages(selectedChannelId, search);
      await loadChannels();
    } catch (err) {
      if (isNetworkOfflineError(err)) {
        enqueueOfflineAction({
          method: 'POST',
          path: `/api/collab/channels/${selectedChannelId}/messages`,
          body: payload,
          label: 'Internal channel message',
        });
        setBody('');
        setAttachmentDocId('');
        setMentionId('');
        feedback.notify('Offline: message queued and will send automatically when reconnected.', 'info');
      } else {
        setError(err instanceof ApiError ? err.message : 'Unable to send message.');
      }
    } finally {
      setSending(false);
    }
  };

  const handleCreateChannel = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await apiPost<{ channel: { id: number } }>('/api/collab/channels', {
        name: newName,
        channelType: newType,
        memberIds: selectedMembers,
      });
      setCreateOpen(false);
      setNewName('');
      setSelectedMembers([]);
      setSelectedChannelId(res.channel.id);
      await loadChannels();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create channel.');
    }
  };

  const activeChannel = channels.find((c) => c.id === selectedChannelId);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Communication Center"
        subtitle="Internal departmental channels, group coordination rooms, and direct messages within QPSTEMPC LINK."
        actions={
          <button type="button" onClick={() => setCreateOpen(true)} className={primaryBtnClass}>
            <Plus className="w-4 h-4" />
            <span>New Channel</span>
          </button>
        }
      />

      {error && <ErrorBanner message={error} onRetry={loadChannels} />}

      {loading ? (
        <LoadingRows rows={6} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 bg-link-surface border border-link-border rounded-lg overflow-hidden flex flex-col max-h-[680px]">
            <div className="px-4 py-3 border-b border-link-border-subtle flex items-center justify-between">
              <h2 className="text-sm font-semibold text-link-text-strong">Channels ({channels.length})</h2>
            </div>
            <div className="divide-y divide-link-border-subtle overflow-y-auto flex-1">
              {channels.map((ch) => {
                const active = ch.id === selectedChannelId;
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => setSelectedChannelId(ch.id)}
                    className={`w-full text-left px-4 py-3 transition-colors ${
                      active ? 'bg-link-tint' : 'hover:bg-link-surface-hover'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className={`text-sm font-medium truncate ${active ? 'text-link-deep' : 'text-link-text-strong'}`}>
                        {ch.name}
                      </span>
                      <span className="text-[11px] font-mono text-link-text-muted shrink-0">
                        {ch.channel_type}
                      </span>
                    </div>
                    <p className="text-xs text-link-text-muted truncate mt-1">
                      {ch.last_message_preview || 'No messages yet'}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="lg:col-span-8 bg-link-surface border border-link-border rounded-lg flex flex-col h-[680px]">
            {activeChannel ? (
              <>
                <div className="px-5 py-3.5 border-b border-link-border-subtle flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold text-link-text-strong">{activeChannel.name}</h2>
                    <p className="text-xs text-link-text-muted">
                      {activeChannel.department_name ? `${activeChannel.department_name} · ` : ''}
                      Read by {readers.length} participant{readers.length === 1 ? '' : 's'}
                    </p>
                  </div>
                  <div className="relative w-full sm:w-56">
                    <Search className="w-3.5 h-3.5 text-link-text-muted absolute left-3 top-2.5" />
                    <input
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search messages..."
                      className={`${inputClass} pl-8 py-1.5 text-xs`}
                    />
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto p-5 space-y-3 bg-link-surface-alt">
                  {messages.length === 0 ? (
                    <EmptyState
                      title="No messages in this channel"
                      description="Start the internal discussion below or attach a controlled document reference."
                    />
                  ) : (
                    messages.map((m) => {
                      const isMine = m.sender_id === user?.id;
                      return (
                        <div
                          key={m.id}
                          className={`p-3.5 rounded-lg border ${
                            isMine
                              ? 'bg-link-tint border-link-tint-border ml-6'
                              : 'bg-link-surface border-link-border mr-6'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 mb-1">
                            <span className="text-xs font-semibold text-link-text-strong">
                              {m.sender_name}{' '}
                              <span className="font-mono font-normal text-link-text-muted">
                                ({m.sender_code})
                              </span>
                            </span>
                            <span className="text-[11px] text-link-text-muted tabular-nums">
                              {formatDateTime(m.created_at)}
                            </span>
                          </div>
                          <p className="text-sm text-link-text-strong whitespace-pre-wrap">{m.body}</p>
                          {m.attachment_doc_id && (
                            <button
                              type="button"
                              onClick={() => onNavigate(`/documents/${m.attachment_doc_id}`)}
                              className="mt-2 inline-flex items-center gap-1.5 text-xs text-link-deep hover:underline font-medium"
                            >
                              Document: {m.attachment_doc_code} — {m.attachment_doc_title}
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                <form onSubmit={handleSend} className="p-4 border-t border-link-border-subtle bg-link-surface space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <select
                      value={attachmentDocId}
                      onChange={(e) => setAttachmentDocId(e.target.value)}
                      className={`${inputClass} py-1.5 text-xs`}
                      aria-label="Attach Document Reference"
                    >
                      <option value="">Attach Document Reference (Optional)</option>
                      {docs.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.doc_code} — {d.title}
                        </option>
                      ))}
                    </select>
                    <StaffPicker
                      compact
                      value={mentionId}
                      excludeUserId={user?.id}
                      onChange={(staff) => setMentionId(staff ? String(staff.id) : '')}
                      placeholder="Notify / @Mention colleague (optional)..."
                      emptyOptionLabel="No @mention"
                    />
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={body}
                      onChange={(e) => setBody(e.target.value)}
                      placeholder="Write a message to this channel..."
                      className={inputClass}
                      required
                    />
                    <button type="submit" disabled={sending} className={primaryBtnClass}>
                      <Send className="w-4 h-4" />
                      <span>Send</span>
                    </button>
                  </div>
                </form>
              </>
            ) : (
              <div className="p-6">
                <EmptyState title="Select a channel" description="Choose a departmental or group channel on the left." />
              </div>
            )}
          </div>
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Communication Channel">
        <form onSubmit={handleCreateChannel} className="space-y-4">
          <div>
            <label className={labelClass}>Channel Name</label>
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              className={inputClass}
              placeholder="e.g., Q4 Audit Readiness Team"
              required
            />
          </div>
          <div>
            <label className={labelClass}>Channel Type</label>
            <select
              value={newType}
              onChange={(e) => setNewType(e.target.value as 'group' | 'direct')}
              className={inputClass}
            >
              <option value="group">Group Channel</option>
              <option value="direct">Direct / Private Thread</option>
            </select>
          </div>
          <div>
            <label className={labelClass}>Participants</label>
            <div className="max-h-44 overflow-y-auto border border-link-border-strong rounded-md p-2 space-y-1">
              {employees
                .filter((e) => e.id !== user?.id)
                .map((e) => (
                  <label key={e.id} className="flex items-center gap-2 text-xs text-link-text py-1 px-1 hover:bg-link-surface-hover">
                    <input
                      type="checkbox"
                      checked={selectedMembers.includes(e.id)}
                      onChange={(ev) =>
                        setSelectedMembers((prev) =>
                          ev.target.checked ? [...prev, e.id] : prev.filter((id) => id !== e.id)
                        )
                      }
                    />
                    <span>
                      {e.full_name} ({e.department_code || 'HQ'})
                    </span>
                  </label>
                ))}
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" className={primaryBtnClass}>
              Create Channel
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Screen 22: Member Inquiry Management                                       */
/* -------------------------------------------------------------------------- */

interface MemberInquiryRow {
  id: number;
  inquiry_code: string;
  member_ref: string;
  member_name: string;
  channel_source: string;
  category: string;
  subject: string;
  description: string;
  assigned_department_id: number | null;
  assigned_department_name?: string | null;
  assigned_to_id: number | null;
  assigned_to_name?: string | null;
  status: string;
  priority: string;
  follow_up_date: string | null;
  response_notes: string;
  created_at: string;
}

type InquirySortKey = 'inquiry_code' | 'member_name' | 'priority' | 'status';
const INQ_PRIORITY_WEIGHT: Record<string, number> = { low: 1, medium: 2, high: 3, urgent: 4, critical: 4 };

export function MemberInquiriesPage() {
  const { hasPermission } = useAuth();
  const feedback = useFeedback();
  const [inquiries, setInquiries] = useState<MemberInquiryRow[]>([]);
  const [summary, setSummary] = useState({ total: 0, open: 0, escalated: 0, resolved: 0 });
  const [externalIntegrations, setExternalIntegrations] = useState<
    Array<{ code: string; name: string; status: string; last_error: string }>
  >([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [statusFilter, setStatusFilter] = useUrlQueryState('status', '');
  const [search, setSearch] = useUrlQueryState('q', '');
  const debouncedSearch = useDebouncedValue(search, 250);
  const [page, setPage] = useUrlPageState('page');
  const [total, setTotal] = useState(0);
  const [sortBy, setSortBy] = useState<InquirySortKey>('inquiry_code');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const PAGE_SIZE = 25;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [memberRef, setMemberRef] = useState('');
  const [memberName, setMemberName] = useState('');
  const [channelSource, setChannelSource] = useState('walk_in');
  const [category, setCategory] = useState('Membership Verification');
  const [subject, setSubject] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState('medium');
  const [assignedDeptId, setAssignedDeptId] = useState('');
  const [assignedToId, setAssignedToId] = useState('');

  const [selectedDetail, setSelectedDetail] = useState<{
    inquiry: MemberInquiryRow;
    logs: Array<{ id: number; actor_name: string; action: string; notes: string; created_at: string }>;
  } | null>(null);
  const [updateStatus, setUpdateStatus] = useState('');
  const [responseNotes, setResponseNotes] = useState('');

  const handleSort = (key: InquirySortKey) => {
    if (sortBy === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(key);
      setSortDir('asc');
    }
  };

  const sortedInquiries = useMemo(() => {
    const copy = inquiries.slice();
    const dir = sortDir === 'asc' ? 1 : -1;
    copy.sort((a, b) => {
      if (sortBy === 'priority') {
        return ((INQ_PRIORITY_WEIGHT[a.priority] || 0) - (INQ_PRIORITY_WEIGHT[b.priority] || 0)) * dir;
      }
      return String(a[sortBy] || '').localeCompare(String(b[sortBy] || '')) * dir;
    });
    return copy;
  }, [inquiries, sortBy, sortDir]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({
        limit: String(PAGE_SIZE),
        offset: String(page * PAGE_SIZE),
      });
      if (statusFilter) qs.set('status', statusFilter);
      if (debouncedSearch.trim()) qs.set('search', debouncedSearch.trim());
      const [inqRes, deptRes] = await Promise.all([
        apiGet<{
          inquiries: MemberInquiryRow[];
          total?: number;
          summary: typeof summary;
          externalIntegrations: typeof externalIntegrations;
        }>(`/api/inquiries?${qs.toString()}`),
        apiGet<{ departments: Department[] }>('/api/org/departments'),
      ]);
      setInquiries(inqRes.inquiries);
      setTotal(inqRes.total ?? inqRes.inquiries.length);
      setSummary(inqRes.summary);
      setExternalIntegrations(inqRes.externalIntegrations);
      setDepartments(deptRes.departments);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load member inquiries.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, debouncedSearch, page]);

  useEffect(() => {
    load();
  }, [load]);

  const openDetail = async (id: number) => {
    const res = await apiGet<NonNullable<typeof selectedDetail>>(`/api/inquiries/${id}`);
    setSelectedDetail(res);
    setUpdateStatus(res.inquiry.status);
    setResponseNotes(res.inquiry.response_notes || '');
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiPost('/api/inquiries', {
        memberRef,
        memberName,
        channelSource,
        category,
        subject,
        description,
        priority,
        assignedDepartmentId: assignedDeptId ? Number(assignedDeptId) : null,
        assignedToId: assignedToId ? Number(assignedToId) : null,
      });
      setCreateOpen(false);
      setMemberRef('');
      setMemberName('');
      setSubject('');
      setDescription('');
      feedback.success('Member inquiry registered.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to register inquiry.');
      feedback.error(err instanceof ApiError ? err.message : 'Unable to register inquiry.');
    }
  };

  const handleBatchImport = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError('');
    setNotice('');
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await apiPost<{ importedCount: number }>('/api/inquiries/import', fd);
      const msg = `Imported ${res.importedCount} member inquiry record(s) from ${file.name}.`;
      setNotice(msg);
      feedback.success(msg);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to import inquiry file.');
      feedback.error(err instanceof ApiError ? err.message : 'Unable to import inquiry file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleUpdateDetail = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedDetail) return;
    await apiPatch(`/api/inquiries/${selectedDetail.inquiry.id}`, {
      status: updateStatus,
      responseNotes,
      actionNote: `Updated to ${updateStatus}`,
    });
    feedback.success('Inquiry status updated.');
    await openDetail(selectedDetail.inquiry.id);
    await load();
  };

  const canWrite = hasPermission('inquiries.write');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Member Inquiry Management"
        subtitle="Centralized tracking for walk-in, phone, email-logged, and CSV/Excel-imported member inquiries with departmental routing and resolution logs."
        actions={
          canWrite && (
            <div className="flex flex-wrap gap-2">
              <label className={`${secondaryBtnClass} cursor-pointer`}>
                <Upload className="w-4 h-4" />
                <span>Import CSV / Excel</span>
                <input type="file" accept=".csv,.xlsx,.xls" onChange={handleBatchImport} className="hidden" />
              </label>
              <button type="button" onClick={() => setCreateOpen(true)} className={primaryBtnClass}>
                <Plus className="w-4 h-4" />
                <span>Register Inquiry</span>
              </button>
            </div>
          )
        }
      />

      {error && <ErrorBanner message={error} onRetry={load} />}
      {notice && (
        <div className="px-4 py-2.5 rounded-md bg-link-tint border border-link-tint-border text-sm text-link-deep">
          {notice}
        </div>
      )}

      {/* Honest external channel boundary banner */}
      {externalIntegrations.length > 0 && (
        <div className="bg-link-surface border border-link-border rounded-lg px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-4 h-4 text-link-warning mt-0.5 shrink-0" />
            <div className="text-xs text-link-text">
              <span className="font-semibold text-link-text-strong">External Channel Connectors:</span>{' '}
              {externalIntegrations.map((i) => `${i.name} (${i.status})`).join(' · ')}. Manual registration and CSV/XLSX import remain fully operational.
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Filtered Records', value: summary.total },
          { label: 'Open & Active', value: summary.open },
          { label: 'Escalated', value: summary.escalated },
          { label: 'Resolved / Closed', value: summary.resolved },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-link-surface border border-link-border rounded-lg p-4">
            <p className="text-xs text-link-text-muted">{kpi.label}</p>
            <p className="text-2xl font-semibold text-link-text-strong mt-1 font-mono tabular-nums">{kpi.value}</p>
          </div>
        ))}
      </div>

      <Panel
        title="Member Inquiry Register"
        action={
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              placeholder="Search member or code..."
              aria-label="Search member inquiries"
              className={`${inputClass} w-44 py-1.5 text-xs`}
            />
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(0);
              }}
              aria-label="Filter inquiries by status"
              className={`${inputClass} w-36 py-1.5 text-xs`}
            >
              <option value="">All Statuses</option>
              <option value="open">Open</option>
              <option value="assigned">Assigned</option>
              <option value="in_progress">In Progress</option>
              <option value="escalated">Escalated</option>
              <option value="resolved">Resolved</option>
              <option value="closed">Closed</option>
            </select>
          </div>
        }
      >
        {loading ? (
          <LoadingRows rows={5} />
        ) : inquiries.length === 0 ? (
          <EmptyState
            title="No member inquiries recorded"
            description="Register a member inquiry manually or import a CSV/Excel batch from branch or service desks."
          />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-link-border-subtle text-xs text-link-text-muted">
                  <SortableHeader label="Code" sortKey="inquiry_code" activeKey={sortBy} direction={sortDir} onSort={handleSort} className="py-2.5 pr-4" />
                  <SortableHeader label="Member" sortKey="member_name" activeKey={sortBy} direction={sortDir} onSort={handleSort} className="py-2.5 pr-4" />
                  <th className="py-2.5 pr-4 font-medium">Subject</th>
                  <th className="py-2.5 pr-4 font-medium">Source</th>
                  <th className="py-2.5 pr-4 font-medium">Assigned Dept</th>
                  <SortableHeader label="Priority" sortKey="priority" activeKey={sortBy} direction={sortDir} onSort={handleSort} className="py-2.5 pr-4" />
                  <SortableHeader label="Status" sortKey="status" activeKey={sortBy} direction={sortDir} onSort={handleSort} className="py-2.5 pr-4" />
                  <th className="py-2.5 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-link-border-subtle">
                {sortedInquiries.map((inq) => (
                  <tr key={inq.id} className="hover:bg-link-surface-hover">
                    <td className="py-3 pr-4 font-mono text-xs text-link-deep whitespace-nowrap">
                      {inq.inquiry_code}
                    </td>
                    <td className="py-3 pr-4">
                      <div className="font-medium text-link-text-strong">{inq.member_name}</div>
                      {inq.member_ref && (
                        <div className="text-xs font-mono text-link-text-muted">{inq.member_ref}</div>
                      )}
                    </td>
                    <td className="py-3 pr-4">
                      <div className="text-link-text-strong">{inq.subject}</div>
                      <div className="text-xs text-link-text-muted">{inq.category}</div>
                    </td>
                    <td className="py-3 pr-4 text-xs text-link-text capitalize">
                      {inq.channel_source.replace(/_/g, ' ')}
                    </td>
                    <td className="py-3 pr-4 text-xs text-link-text">
                      {inq.assigned_department_name || 'Unassigned'}
                    </td>
                    <td className="py-3 pr-4">
                      <PriorityText priority={inq.priority} />
                    </td>
                    <td className="py-3 pr-4">
                      <StatusIndicator status={inq.status} />
                    </td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        onClick={() => openDetail(inq.id)}
                        className="text-xs font-medium text-link-deep hover:underline"
                      >
                        Manage
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <PaginationBar
          page={page}
          pageSize={PAGE_SIZE}
          total={total}
          itemLabel="inquiries"
          onPageChange={setPage}
        />
      </Panel>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Register Member Inquiry">
        <form onSubmit={handleRegister} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Member Full Name</label>
              <input type="text" value={memberName} onChange={(e) => setMemberName(e.target.value)} className={inputClass} required />
            </div>
            <div>
              <label className={labelClass}>Member Reference / ID (Optional)</label>
              <input type="text" value={memberRef} onChange={(e) => setMemberRef(e.target.value)} className={inputClass} placeholder="e.g., MEM-2026-0142" />
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelClass}>Channel Source</label>
              <select value={channelSource} onChange={(e) => setChannelSource(e.target.value)} className={inputClass}>
                <option value="walk_in">Walk-in Desk</option>
                <option value="manual_phone">Phone Log</option>
                <option value="manual_email">Email Log</option>
                <option value="manual_social">Social Media Log</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Category</label>
              <input type="text" value={category} onChange={(e) => setCategory(e.target.value)} className={inputClass} required />
            </div>
            <div>
              <label className={labelClass}>Priority</label>
              <select value={priority} onChange={(e) => setPriority(e.target.value)} className={inputClass}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
          </div>
          <div>
            <label className={labelClass}>Subject</label>
            <input type="text" value={subject} onChange={(e) => setSubject(e.target.value)} className={inputClass} required />
          </div>
          <div>
            <label className={labelClass}>Description</label>
            <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} className={inputClass} required />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Route to Department</label>
              <select
                value={assignedDeptId}
                onChange={(e) => {
                  setAssignedDeptId(e.target.value);
                  setAssignedToId('');
                }}
                className={inputClass}
              >
                <option value="">Unassigned</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Assign Staff</label>
              <StaffPicker
                value={assignedToId}
                departmentId={assignedDeptId ? Number(assignedDeptId) : undefined}
                onChange={(staff) => setAssignedToId(staff ? String(staff.id) : '')}
                placeholder="Search staff..."
                emptyOptionLabel="Unassigned"
              />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className={secondaryBtnClass}>Cancel</button>
            <button type="submit" className={primaryBtnClass}>Register Inquiry</button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(selectedDetail)}
        onClose={() => setSelectedDetail(null)}
        title={selectedDetail ? `${selectedDetail.inquiry.inquiry_code} — ${selectedDetail.inquiry.subject}` : 'Inquiry'}
        maxWidth="max-w-2xl"
      >
        {selectedDetail && (
          <div className="space-y-4">
            <div className="bg-link-surface-alt border border-link-border-subtle rounded-md p-3.5 text-xs space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-link-text-strong">{selectedDetail.inquiry.member_name}</span>
                <StatusIndicator status={selectedDetail.inquiry.status} />
              </div>
              <p className="text-link-text pt-1 whitespace-pre-wrap">{selectedDetail.inquiry.description}</p>
            </div>

            {canWrite && (
              <form onSubmit={handleUpdateDetail} className="space-y-3 border-t border-link-border-subtle pt-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={labelClass}>Update Status</label>
                    <select value={updateStatus} onChange={(e) => setUpdateStatus(e.target.value)} className={inputClass}>
                      <option value="open">Open</option>
                      <option value="assigned">Assigned</option>
                      <option value="in_progress">In Progress</option>
                      <option value="escalated">Escalated</option>
                      <option value="resolved">Resolved</option>
                      <option value="closed">Closed</option>
                    </select>
                  </div>
                </div>
                <div>
                  <label className={labelClass}>Response / Resolution Notes</label>
                  <textarea rows={3} value={responseNotes} onChange={(e) => setResponseNotes(e.target.value)} className={inputClass} />
                </div>
                <div className="flex justify-end">
                  <button type="submit" className={primaryBtnClass}>Save Update</button>
                </div>
              </form>
            )}

            <div className="border-t border-link-border-subtle pt-3">
              <p className="text-xs font-semibold text-link-text-strong mb-2">Inquiry Audit Trail</p>
              <div className="space-y-2 max-h-44 overflow-y-auto">
                {selectedDetail.logs.map((l) => (
                  <div key={l.id} className="text-xs flex items-start justify-between gap-2 py-1 border-b border-[#F2F3F2]">
                    <div>
                      <span className="font-medium text-link-text-strong">{l.actor_name}</span> ·{' '}
                      <span className="font-mono text-link-deep">{l.action}</span>
                      {l.notes && <span className="text-link-text-muted"> — {l.notes}</span>}
                    </div>
                    <span className="text-[11px] text-link-text-muted shrink-0">{formatDateTime(l.created_at)}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Screen 24: Knowledge Center                                                */
/* -------------------------------------------------------------------------- */

interface KnowledgeArticle {
  id: number;
  article_code: string;
  title: string;
  category: string;
  department_id: number | null;
  department_name?: string | null;
  author_name: string;
  approved_by_name?: string | null;
  status: string;
  version: number;
  access_level: string;
  content_markdown: string;
  updated_at: string;
}

export function KnowledgeCenterPage() {
  const { hasPermission } = useAuth();
  const [articles, setArticles] = useState<KnowledgeArticle[]>([]);
  const [selected, setSelected] = useState<KnowledgeArticle | null>(null);
  const [category, setCategory] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [newCategory, setNewCategory] = useState('procedure');
  const [accessLevel, setAccessLevel] = useState<'all' | 'department' | 'management'>('all');
  const [content, setContent] = useState('');
  const [publishNow, setPublishNow] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (category) qs.set('category', category);
      if (search.trim()) qs.set('search', search.trim());
      const res = await apiGet<{ articles: KnowledgeArticle[] }>(
        `/api/knowledge${qs.toString() ? `?${qs}` : ''}`
      );
      setArticles(res.articles);
      if (!selected && res.articles[0]) {
        setSelected(res.articles[0]);
      } else if (selected) {
        const refreshed = res.articles.find((a) => a.id === selected.id);
        if (refreshed) setSelected(refreshed);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load knowledge repository.');
    } finally {
      setLoading(false);
    }
  }, [category, search]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await apiPost<{ article: KnowledgeArticle }>('/api/knowledge', {
        title,
        category: newCategory,
        accessLevel,
        contentMarkdown: content,
        publishImmediately: publishNow,
      });
      setCreateOpen(false);
      setTitle('');
      setContent('');
      setSelected(res.article);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save article.');
    }
  };

  const handlePublish = async (id: number) => {
    await apiPatch(`/api/knowledge/${id}`, { status: 'published' });
    await load();
  };

  const canWrite = hasPermission('knowledge.write');
  const canApprove = hasPermission('knowledge.approve');

  return (
    <div className="space-y-6">
      <PageHeader
        title="Institutional Knowledge Center"
        subtitle="Versioned policies, standard operating procedures, work instructions, templates, and cooperative governance lessons."
        actions={
          canWrite && (
            <button type="button" onClick={() => setCreateOpen(true)} className={primaryBtnClass}>
              <Plus className="w-4 h-4" />
              <span>Author Article</span>
            </button>
          )
        }
      />

      {error && <ErrorBanner message={error} onRetry={load} />}

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px] max-w-md">
          <Search className="w-4 h-4 text-link-text-muted absolute left-3 top-2.5" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search policies, SOPs, or article codes..."
            className={`${inputClass} pl-9`}
          />
        </div>
        <select value={category} onChange={(e) => setCategory(e.target.value)} className={`${inputClass} w-52`}>
          <option value="">All Categories</option>
          <option value="policy">Policy</option>
          <option value="procedure">Procedure / SOP</option>
          <option value="manual">Operations Manual</option>
          <option value="work_instruction">Work Instruction</option>
          <option value="faq">FAQ</option>
          <option value="training">Training Guide</option>
          <option value="template">Template</option>
          <option value="decision">Governance Decision</option>
          <option value="lesson_learned">Lesson Learned</option>
          <option value="best_practice">Best Practice</option>
        </select>
      </div>

      {loading ? (
        <LoadingRows rows={5} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 space-y-2.5">
            {articles.length === 0 ? (
              <EmptyState title="No articles found" description="Try another category or create a new SOP or policy record." />
            ) : (
              articles.map((art) => {
                const active = selected?.id === art.id;
                return (
                  <button
                    key={art.id}
                    type="button"
                    onClick={() => setSelected(art)}
                    className={`w-full text-left p-4 rounded-lg border transition-colors ${
                      active
                        ? 'bg-link-tint border-link-deep'
                        : 'bg-link-surface border-link-border hover:border-link-border-strong'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-xs text-link-deep">
                        {art.article_code} · v{art.version}
                      </span>
                      <StatusIndicator status={art.status} />
                    </div>
                    <h3 className="text-sm font-semibold text-link-text-strong mt-1">{art.title}</h3>
                    <p className="text-xs text-link-text-muted mt-1 capitalize">
                      {art.category.replace(/_/g, ' ')} · {art.author_name}
                    </p>
                  </button>
                );
              })
            )}
          </div>

          <div className="lg:col-span-7">
            {selected ? (
              <Panel
                title={selected.title}
                subtitle={`${selected.article_code} · Version ${selected.version} · Updated ${formatDateTime(selected.updated_at)}`}
                action={
                  selected.status === 'draft' &&
                  canApprove && (
                    <button
                      type="button"
                      onClick={() => handlePublish(selected.id)}
                      className={primaryBtnClass}
                    >
                      <Check className="w-4 h-4" />
                      <span>Publish</span>
                    </button>
                  )
                }
              >
                <div className="flex flex-wrap items-center gap-3 text-xs text-link-text-muted pb-4 mb-4 border-b border-link-border-subtle">
                  <StatusIndicator status={selected.status} />
                  <span className="capitalize">Category: {selected.category.replace(/_/g, ' ')}</span>
                  <span>Access: {selected.access_level}</span>
                  <span>Author: {selected.author_name}</span>
                  {selected.approved_by_name && <span>Approved by: {selected.approved_by_name}</span>}
                </div>
                <div className="text-sm text-link-text-strong whitespace-pre-wrap leading-relaxed font-sans">
                  {selected.content_markdown}
                </div>
              </Panel>
            ) : (
              <EmptyState title="Select an article" description="Choose an institutional article from the list to inspect its contents." />
            )}
          </div>
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Author Knowledge Article" maxWidth="max-w-2xl">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className={labelClass}>Article Title</label>
            <input type="text" value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} required />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Category</label>
              <select value={newCategory} onChange={(e) => setNewCategory(e.target.value)} className={inputClass}>
                <option value="policy">Policy</option>
                <option value="procedure">Procedure / SOP</option>
                <option value="manual">Operations Manual</option>
                <option value="work_instruction">Work Instruction</option>
                <option value="faq">FAQ</option>
                <option value="training">Training Guide</option>
                <option value="template">Template</option>
                <option value="decision">Governance Decision</option>
                <option value="lesson_learned">Lesson Learned</option>
                <option value="best_practice">Best Practice</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Access Visibility</label>
              <select
                value={accessLevel}
                onChange={(e) => setAccessLevel(e.target.value as 'all' | 'department' | 'management')}
                className={inputClass}
              >
                <option value="all">All Cooperative Personnel</option>
                <option value="department">Primary Department Only</option>
                <option value="management">Management & Governance Only</option>
              </select>
            </div>
          </div>
          <div>
            <label className={labelClass}>Content (Markdown / Structured Text)</label>
            <textarea rows={8} value={content} onChange={(e) => setContent(e.target.value)} className={inputClass} required />
          </div>
          {canApprove && (
            <label className="flex items-center gap-2 text-xs text-link-text">
              <input type="checkbox" checked={publishNow} onChange={(e) => setPublishNow(e.target.checked)} />
              <span>Publish immediately as approved institutional guidance</span>
            </label>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className={secondaryBtnClass}>Cancel</button>
            <button type="submit" className={primaryBtnClass}>Save Article</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Screen 25: Notification Center                                             */
/* -------------------------------------------------------------------------- */

interface NotificationRow {
  id: number;
  title: string;
  body: string;
  category: string;
  link_path: string;
  is_read: number;
  created_at: string;
}

export function NotificationCenterPage({
  onNavigate,
}: {
  onNavigate: (path: string) => void;
}) {
  const { refreshUnreadCount } = useAuth();
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiGet<{ notifications: NotificationRow[] }>('/api/collab/notifications');
      setNotifications(res.notifications);
      await refreshUnreadCount();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load notifications.');
    } finally {
      setLoading(false);
    }
  }, [refreshUnreadCount]);

  useEffect(() => {
    load();
  }, [load]);

  // Live notification feed updates over WebSocket (idempotent by notification ID)
  useRealtimeSubscription('staff', true, (evt) => {
    if (evt.type !== 'notification:created') return;
    const incoming = evt.notification as NotificationRow | undefined;
    if (!incoming?.id) return;
    setNotifications((prev) => (prev.some((n) => n.id === incoming.id) ? prev : [incoming, ...prev]));
  });

  const markRead = async (n: NotificationRow) => {
    if (!n.is_read) {
      await apiPatch(`/api/collab/notifications/${n.id}/read`);
      await load();
    }
    if (n.link_path) {
      onNavigate(n.link_path);
    }
  };

  const markAllRead = async () => {
    await apiPost('/api/collab/notifications/read-all');
    await load();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Notification Center"
        subtitle="Actionable alerts for task assignments, interdepartmental requests, approval decisions, and channel mentions."
        actions={
          <button type="button" onClick={markAllRead} className={secondaryBtnClass}>
            <CheckCheck className="w-4 h-4" />
            <span>Mark All Read</span>
          </button>
        }
      />

      {error && <ErrorBanner message={error} onRetry={load} />}

      <Panel title="Alerts Feed">
        {loading ? (
          <LoadingRows rows={5} />
        ) : notifications.length === 0 ? (
          <EmptyState
            title="You are all caught up"
            description="Notifications appear here when colleagues assign tasks, submit approvals, or mention you."
          />
        ) : (
          <div className="divide-y divide-link-border-subtle">
            {notifications.map((n) => (
              <div
                key={n.id}
                className={`py-3.5 px-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded ${
                  n.is_read ? '' : 'bg-link-tint/50'
                }`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <Bell className={`w-4 h-4 shrink-0 ${n.is_read ? 'text-link-text-muted' : 'text-link-deep'}`} />
                    <span className={`text-sm ${n.is_read ? 'text-link-text' : 'font-semibold text-link-text-strong'}`}>
                      {n.title}
                    </span>
                    <span className="text-[11px] font-mono text-link-text-muted uppercase">{n.category}</span>
                  </div>
                  {n.body && <p className="text-xs text-link-text-muted mt-1 ml-6">{n.body}</p>}
                  <p className="text-[11px] text-link-text-muted mt-1 ml-6">{formatDateTime(n.created_at)}</p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  {n.link_path && (
                    <button
                      type="button"
                      onClick={() => markRead(n)}
                      className={secondaryBtnClass}
                    >
                      Open Item
                    </button>
                  )}
                  {!n.is_read && (
                    <button
                      type="button"
                      onClick={async () => {
                        await apiPatch(`/api/collab/notifications/${n.id}/read`);
                        await load();
                      }}
                      className="text-xs text-link-deep hover:underline px-2"
                    >
                      Mark Read
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
