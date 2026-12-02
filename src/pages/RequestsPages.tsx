import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Eye, Plus, Search } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useFeedback } from '../context/FeedbackContext.tsx';
import { useDebouncedValue, useUrlPageState, useUrlQueryState } from '../hooks/useUiState.ts';
import { ApiError, apiGet, apiPost } from '../lib/api.ts';
import type { Department, InterdeptRequest } from '../types/domain.ts';
import {
  DeadlineLabel,
  EmptyState,
  ErrorBanner,
  FormField,
  formatDateTime,
  inputClass,
  labelClass,
  LoadingRows,
  MetricLedger,
  Modal,
  primaryBtnClass,
  PriorityText,
  secondaryBtnClass,
  SlideOverInspector,
  SortableHeader,
  SplitWorkspace,
  StatusDot,
  UnderlineTabs,
} from '../components/ui/Primitives.tsx';
import { AccountabilityTimeline, WorkflowStepper } from '../components/ui/EnterpriseCharts.tsx';
import { StaffPicker } from '../components/ui/AsyncEntityPicker.tsx';
import { PaginationBar } from '../components/ui/PaginationBar.tsx';

type RequestSortKey = 'request_code' | 'title' | 'priority' | 'deadline' | 'status';
const REQ_PRIORITY_WEIGHT: Record<string, number> = { low: 1, medium: 2, high: 3, urgent: 4 };

export function RequestsManagementPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { hasPermission } = useAuth();
  const feedback = useFeedback();
  const [requests, setRequests] = useState<InterdeptRequest[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [directionRaw, setDirectionRaw] = useUrlQueryState('direction', 'all');
  const direction = (['all', 'incoming', 'outgoing', 'mine'].includes(directionRaw)
    ? directionRaw
    : 'all') as 'all' | 'incoming' | 'outgoing' | 'mine';
  const [statusFilter, setStatusFilter] = useUrlQueryState('status', '');
  const [search, setSearch] = useUrlQueryState('q', '');
  const debouncedSearch = useDebouncedValue(search, 250);
  const [page, setPage] = useUrlPageState('page');
  const [total, setTotal] = useState(0);
  const [sortBy, setSortBy] = useState<RequestSortKey>('deadline');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const PAGE_SIZE = 25;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [inspectedRequest, setInspectedRequest] = useState<InterdeptRequest | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('IT Support');
  const [receivingDeptId, setReceivingDeptId] = useState('');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high' | 'urgent'>('medium');
  const [deadline, setDeadline] = useState('');
  const [description, setDescription] = useState('');
  const [formErrors, setFormErrors] = useState<{ title?: string; description?: string }>({});
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkAction, setBulkAction] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);

  const canWriteRequests = hasPermission('requests.write');

  useEffect(() => {
    if (!canWriteRequests) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('new') === '1') {
      setCreateOpen(true);
      params.delete('new');
      const next = params.toString();
      window.history.replaceState(null, '', `${window.location.pathname}${next ? `?${next}` : ''}`);
    }
  }, [canWriteRequests]);

  useEffect(() => {
    setSelectedIds([]);
  }, [direction, statusFilter, debouncedSearch, page]);

  const toggleSelectRequest = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSort = (key: RequestSortKey) => {
    if (sortBy === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(key);
      setSortDir('asc');
    }
  };

  const sortedRequests = useMemo(() => {
    const copy = requests.slice();
    const dir = sortDir === 'asc' ? 1 : -1;
    copy.sort((a, b) => {
      if (sortBy === 'priority') {
        return ((REQ_PRIORITY_WEIGHT[a.priority] || 0) - (REQ_PRIORITY_WEIGHT[b.priority] || 0)) * dir;
      }
      const av = String(a[sortBy] || (sortBy === 'deadline' ? '9999-12-31' : ''));
      const bv = String(b[sortBy] || (sortBy === 'deadline' ? '9999-12-31' : ''));
      return av.localeCompare(bv) * dir;
    });
    return copy;
  }, [requests, sortBy, sortDir]);

  const toggleSelectAllRequests = () => {
    if (selectedIds.length === sortedRequests.length && sortedRequests.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(sortedRequests.map((r) => r.id));
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({
        direction,
        limit: String(PAGE_SIZE),
        offset: String(page * PAGE_SIZE),
      });
      if (statusFilter) qs.set('status', statusFilter);
      if (debouncedSearch.trim()) qs.set('search', debouncedSearch.trim());
      const [rRes, dRes] = await Promise.all([
        apiGet<{ requests: InterdeptRequest[]; total?: number }>(`/api/requests?${qs.toString()}`),
        apiGet<{ departments: Department[] }>('/api/org/departments'),
      ]);
      setRequests(rRes.requests);
      setTotal(rRes.total ?? rRes.requests.length);
      setDepartments(dRes.departments);
      setReceivingDeptId((prev) => prev || String(dRes.departments[0]?.id || ''));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load requests.');
    } finally {
      setLoading(false);
    }
  }, [direction, statusFilter, debouncedSearch, page]);

  useEffect(() => {
    load();
  }, [load]);

  const handleBulkRequestAction = async () => {
    if (selectedIds.length === 0 || !bulkAction) return;
    const ok = await feedback.confirm({
      title: `Apply "${bulkAction}" to ${selectedIds.length} Request${selectedIds.length === 1 ? '' : 's'}?`,
      message: 'Authorized requests will transition immediately and requesters will be notified. Ineligible items will be skipped.',
      confirmLabel: 'Apply Bulk Action',
    });
    if (!ok) return;

    setBulkBusy(true);
    setError('');
    try {
      const res = await apiPost<{
        updatedCount: number;
        skipped: Array<{ id: number; reason: string }>;
      }>('/api/requests/bulk', {
        requestIds: selectedIds,
        action: bulkAction,
      });
      feedback.notify(
        `Updated ${res.updatedCount} request${res.updatedCount === 1 ? '' : 's'}${res.skipped.length > 0 ? ` (${res.skipped.length} skipped)` : ''}.`,
        res.updatedCount > 0 ? 'success' : 'info'
      );
      setSelectedIds([]);
      setBulkAction('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to apply bulk request action.');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: { title?: string; description?: string } = {};
    if (title.trim().length < 3) {
      errs.title = 'Request title must be at least 3 characters.';
    }
    if (description.trim().length < 10) {
      errs.description = 'Please provide at least 10 characters of request details.';
    }
    if (Object.keys(errs).length > 0) {
      setFormErrors(errs);
      return;
    }
    setFormErrors({});
    try {
      await apiPost('/api/requests', {
        title: title.trim(),
        category,
        receivingDepartmentId: Number(receivingDeptId),
        priority,
        deadline: deadline || null,
        description: description.trim(),
      });
      setCreateOpen(false);
      setTitle('');
      setDescription('');
      setDeadline('');
      feedback.success('Interdepartmental request submitted.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to submit request.');
      feedback.error(err instanceof ApiError ? err.message : 'Failed to submit request.');
    }
  };

  const summary = useMemo(() => {
    let pendingReview = 0;
    let inProgress = 0;
    let escalatedOrClarify = 0;
    for (const r of requests) {
      if (['submitted', 'under_review', 'accepted'].includes(r.status)) pendingReview += 1;
      else if (r.status === 'in_progress') inProgress += 1;
      else if (['escalated', 'clarification_needed'].includes(r.status)) escalatedOrClarify += 1;
    }
    return { pendingReview, inProgress, escalatedOrClarify };
  }, [requests]);

  const toggleStatusFilter = (target: string) => {
    setStatusFilter(statusFilter === target ? '' : target);
    setPage(0);
  };

  return (
    <div className="space-y-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-3 border-b border-link-border">
        <div className="min-w-0">
          <h1 className="link-page-title">Interdepartmental Requests</h1>
          <p className="link-meta mt-0.5">
            Cross-department service routing, SLA tracking, clarifications, escalations, and documented resolution.
          </p>
        </div>
        {canWriteRequests && (
          <button type="button" onClick={() => setCreateOpen(true)} className={primaryBtnClass}>
            <Plus className="w-4 h-4" />
            <span>Submit Request</span>
          </button>
        )}
      </header>

      {error && <ErrorBanner message={error} onRetry={load} />}

      <MetricLedger
        ariaLabel="Interdepartmental request summary"
        items={[
          {
            id: 'visible',
            label: 'Visible Requests',
            value: total,
            hint: direction === 'all' ? 'All authorized' : `${direction} view`,
            active: statusFilter === '',
            onClick: () => {
              setStatusFilter('');
              setPage(0);
            },
          },
          {
            id: 'submitted',
            label: 'Pending / Review',
            value: summary.pendingReview,
            hint: 'Awaiting intake',
            active: statusFilter === 'submitted',
            onClick: () => toggleStatusFilter('submitted'),
          },
          {
            id: 'in-progress',
            label: 'In Progress',
            value: summary.inProgress,
            hint: 'Active fulfillment',
            tone: summary.inProgress > 0 ? 'accent' : 'default',
            active: statusFilter === 'in_progress',
            onClick: () => toggleStatusFilter('in_progress'),
          },
          {
            id: 'attention',
            label: 'Escalated / Clarify',
            value: summary.escalatedOrClarify,
            hint: summary.escalatedOrClarify > 0 ? 'Needs attention' : 'Clear',
            tone: summary.escalatedOrClarify > 0 ? 'danger' : 'default',
            active: statusFilter === 'escalated',
            onClick: () => toggleStatusFilter('escalated'),
          },
        ]}
      />

      <section className="bg-link-surface border border-link-border rounded-md overflow-hidden">
        <div className="px-4 pt-1">
          <UnderlineTabs
            ariaLabel="Request routing direction"
            activeTab={direction}
            onChange={(next) => {
              setDirectionRaw(next);
              setPage(0);
            }}
            tabs={[
              { id: 'all', label: 'All Visible' },
              { id: 'incoming', label: 'Incoming to Dept' },
              { id: 'outgoing', label: 'Outgoing from Dept' },
              { id: 'mine', label: 'My Requests' },
            ]}
          />
        </div>

        {/* Inline filter strip */}
        <div className="px-4 py-2.5 bg-link-surface-alt border-b border-link-border flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[220px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-link-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
              }}
              placeholder="Search request ID or title..."
              aria-label="Search requests"
              className={`${inputClass} pl-8 py-1.5`}
            />
          </div>
          <div className="w-48 shrink-0">
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(0);
              }}
              aria-label="Filter requests by status"
              className={`${inputClass} py-1.5`}
            >
              <option value="">All Statuses</option>
              <option value="submitted">Submitted</option>
              <option value="under_review">Under Review</option>
              <option value="clarification_needed">Clarification Needed</option>
              <option value="accepted">Accepted</option>
              <option value="in_progress">In Progress</option>
              <option value="escalated">Escalated</option>
              <option value="completed">Completed</option>
              <option value="rejected">Rejected</option>
            </select>
          </div>
          {(search || statusFilter) && (
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setStatusFilter('');
                setPage(0);
              }}
              className="text-[12px] font-medium text-link-deep hover:underline px-1.5 whitespace-nowrap"
            >
              Reset filters
            </button>
          )}
        </div>

        {canWriteRequests && selectedIds.length > 0 && (
          <div className="no-print px-4 py-2.5 bg-link-tint border-b border-link-tint-border flex flex-wrap items-center justify-between gap-2 text-[12px]">
            <span className="font-semibold text-link-text-strong font-mono tabular-nums">
              {selectedIds.length} request{selectedIds.length === 1 ? '' : 's'} selected
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={bulkAction}
                onChange={(e) => setBulkAction(e.target.value)}
                aria-label="Bulk request workflow action"
                className="bg-link-surface border border-link-border-strong rounded-md px-2.5 py-1.5 text-[12px] text-link-text-strong"
              >
                <option value="">Choose action...</option>
                <option value="review">Mark Under Review</option>
                <option value="accept">Accept Request</option>
                <option value="start">Start Progress</option>
                <option value="escalate">Escalate</option>
                <option value="close">Close Request</option>
              </select>
              <button
                type="button"
                disabled={bulkBusy || !bulkAction}
                onClick={() => void handleBulkRequestAction()}
                className={primaryBtnClass}
              >
                {bulkBusy ? 'Applying...' : 'Apply'}
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds([])}
                className="text-[12px] font-medium text-link-text-muted hover:text-link-text-strong px-1.5"
              >
                Clear
              </button>
            </div>
          </div>
        )}

        {loading ? (
          <div className="p-4">
            <LoadingRows rows={6} />
          </div>
        ) : requests.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No interdepartmental requests found"
              description="Submit a request to coordinate work or approvals with another QPSTEMPC department."
              action={
                canWriteRequests && (
                  <button type="button" onClick={() => setCreateOpen(true)} className={primaryBtnClass}>
                    Submit Request
                  </button>
                )
              }
            />
          </div>
        ) : (
          <>
            {/* Mobile stacked hairline list */}
            <div className="md:hidden divide-y divide-link-border">
              {sortedRequests.map((r) => (
                <div key={r.id} className="px-4 py-3 space-y-1.5 text-[12px]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {canWriteRequests && (
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(r.id)}
                          onChange={() => toggleSelectRequest(r.id)}
                          aria-label={`Select request ${r.request_code}`}
                        />
                      )}
                      <span className="link-code text-link-text-muted">{r.request_code}</span>
                    </div>
                    <StatusDot status={r.status} />
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate(`/requests/${r.id}`)}
                    className="font-semibold text-[13px] text-link-text-strong hover:text-link-deep text-left block"
                  >
                    {r.title}
                  </button>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-link-text-muted">
                    <span className="font-mono text-link-text-strong">
                      {r.originating_department_code} → {r.receiving_department_code}
                    </span>
                    <span>· {r.category}</span>
                    <span>· <DeadlineLabel date={r.deadline} status={r.status} /></span>
                    <span>· <PriorityText priority={r.priority} /></span>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop dense table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-[13px] border-collapse">
                <thead>
                  <tr className="border-b border-link-border bg-link-surface-alt text-[12px] text-link-text-muted">
                    {canWriteRequests && (
                      <th className="py-2.5 pl-4 pr-2 w-9 no-print">
                        <input
                          type="checkbox"
                          checked={sortedRequests.length > 0 && selectedIds.length === sortedRequests.length}
                          onChange={toggleSelectAllRequests}
                          aria-label="Select all requests on this page"
                        />
                      </th>
                    )}
                    <SortableHeader
                      label="Request ID"
                      sortKey="request_code"
                      activeKey={sortBy}
                      direction={sortDir}
                      onSort={handleSort}
                      className={`py-2.5 pr-3 ${canWriteRequests ? '' : 'pl-4'}`}
                    />
                    <SortableHeader
                      label="Title & Category"
                      sortKey="title"
                      activeKey={sortBy}
                      direction={sortDir}
                      onSort={handleSort}
                      className="py-2.5 px-3"
                    />
                    <th className="py-2.5 px-3 font-medium">Routing</th>
                    <th className="py-2.5 px-3 font-medium">Handler</th>
                    <SortableHeader
                      label="Priority"
                      sortKey="priority"
                      activeKey={sortBy}
                      direction={sortDir}
                      onSort={handleSort}
                      className="py-2.5 px-3"
                    />
                    <SortableHeader
                      label="Deadline"
                      sortKey="deadline"
                      activeKey={sortBy}
                      direction={sortDir}
                      onSort={handleSort}
                      className="py-2.5 px-3"
                    />
                    <SortableHeader
                      label="Status"
                      sortKey="status"
                      activeKey={sortBy}
                      direction={sortDir}
                      onSort={handleSort}
                      className="py-2.5 px-3"
                    />
                    <th className="py-2.5 pl-2 pr-4 w-10 text-right font-medium no-print">
                      <span className="sr-only">Quick inspect</span>
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-link-border-subtle">
                  {sortedRequests.map((r) => {
                    const selected = selectedIds.includes(r.id);
                    return (
                      <tr
                        key={r.id}
                        className={`transition-colors ${
                          selected ? 'bg-link-tint' : 'hover:bg-link-surface-hover'
                        }`}
                      >
                        {canWriteRequests && (
                          <td className="py-2.5 pl-4 pr-2 no-print">
                            <input
                              type="checkbox"
                              checked={selected}
                              onChange={() => toggleSelectRequest(r.id)}
                              aria-label={`Select request ${r.request_code}`}
                            />
                          </td>
                        )}
                        <td className={`py-2.5 pr-3 link-code text-link-text-muted whitespace-nowrap ${canWriteRequests ? '' : 'pl-4'}`}>
                          {r.request_code}
                        </td>
                        <td className="py-2.5 px-3 max-w-[320px]">
                          <button
                            type="button"
                            onClick={() => onNavigate(`/requests/${r.id}`)}
                            className="font-medium text-link-text-strong hover:text-link-deep hover:underline text-left block truncate max-w-full"
                          >
                            {r.title}
                          </button>
                          <span className="text-[11px] text-link-text-muted">{r.category}</span>
                        </td>
                        <td className="py-2.5 px-3 link-code whitespace-nowrap">
                          <span className="text-link-text font-medium">{r.originating_department_code}</span>{' '}
                          <span className="text-link-deep font-semibold">→</span>{' '}
                          <span className="text-link-text-strong font-semibold">{r.receiving_department_code}</span>
                        </td>
                        <td className="py-2.5 px-3 text-[12px] text-link-text whitespace-nowrap">
                          {r.assigned_to_name || <span className="text-link-text-muted">Pending Assignment</span>}
                        </td>
                        <td className="py-2.5 px-3">
                          <PriorityText priority={r.priority} />
                        </td>
                        <td className="py-2.5 px-3">
                          <DeadlineLabel date={r.deadline} status={r.status} />
                        </td>
                        <td className="py-2.5 px-3">
                          <StatusDot status={r.status} />
                        </td>
                        <td className="py-2.5 pl-2 pr-4 text-right no-print">
                          <button
                            type="button"
                            onClick={() => setInspectedRequest(r)}
                            aria-label={`Quick inspect ${r.request_code}`}
                            title="Quick inspect"
                            className="inline-flex items-center justify-center w-7 h-7 rounded-md text-link-text-muted hover:text-link-deep hover:bg-link-tint transition-colors"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="px-4 py-2 border-t border-link-border bg-link-surface-alt">
              <PaginationBar
                page={page}
                pageSize={PAGE_SIZE}
                total={total}
                itemLabel="requests"
                onPageChange={setPage}
              />
            </div>
          </>
        )}
      </section>

      <SlideOverInspector
        open={Boolean(inspectedRequest)}
        onClose={() => setInspectedRequest(null)}
        code={inspectedRequest?.request_code}
        title={inspectedRequest?.title || ''}
        subtitle={
          inspectedRequest
            ? `${inspectedRequest.originating_department_code} → ${inspectedRequest.receiving_department_code} · ${inspectedRequest.category}`
            : ''
        }
        footer={
          inspectedRequest && (
            <>
              <button type="button" onClick={() => setInspectedRequest(null)} className={secondaryBtnClass}>
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = inspectedRequest.id;
                  setInspectedRequest(null);
                  onNavigate(`/requests/${id}`);
                }}
                className={primaryBtnClass}
              >
                Open Full Request
              </button>
            </>
          )
        }
      >
        {inspectedRequest && (
          <div className="space-y-4 text-[13px]">
            <dl className="divide-y divide-link-border-subtle border border-link-border rounded-md bg-link-surface-alt px-3.5 text-[12px]">
              <div className="py-2 flex items-center justify-between gap-2">
                <dt className="text-link-text-muted">Status</dt>
                <dd><StatusDot status={inspectedRequest.status} /></dd>
              </div>
              <div className="py-2 flex items-center justify-between gap-2">
                <dt className="text-link-text-muted">Priority</dt>
                <dd><PriorityText priority={inspectedRequest.priority} /></dd>
              </div>
              <div className="py-2 flex items-center justify-between gap-2">
                <dt className="text-link-text-muted">Deadline</dt>
                <dd><DeadlineLabel date={inspectedRequest.deadline} status={inspectedRequest.status} /></dd>
              </div>
              <div className="py-2 flex items-center justify-between gap-2">
                <dt className="text-link-text-muted">Requester</dt>
                <dd className="font-medium text-link-text-strong">{inspectedRequest.requester_name}</dd>
              </div>
              <div className="py-2 flex items-center justify-between gap-2">
                <dt className="text-link-text-muted">Assigned Handler</dt>
                <dd className="font-medium text-link-text-strong">
                  {inspectedRequest.assigned_to_name || 'Pending Assignment'}
                </dd>
              </div>
            </dl>
            <div>
              <p className="text-[12px] font-semibold text-link-text-strong mb-1">Request Details</p>
              <p className="text-[13px] text-link-text whitespace-pre-line leading-relaxed">
                {inspectedRequest.description}
              </p>
            </div>
          </div>
        )}
      </SlideOverInspector>

      <Modal
        open={createOpen}
        onClose={() => {
          setCreateOpen(false);
          setFormErrors({});
        }}
        title="Submit Interdepartmental Request"
        isDirty={Boolean(title.trim() || description.trim())}
      >
        <form onSubmit={handleCreate} noValidate className="space-y-3.5">
          <FormField label="Request Title" required error={formErrors.title}>
            {(fieldProps) => (
              <input
                {...fieldProps}
                type="text"
                required
                value={title}
                onChange={(e) => {
                  setTitle(e.target.value);
                  if (formErrors.title) setFormErrors((prev) => ({ ...prev, title: undefined }));
                }}
                className={inputClass}
              />
            )}
          </FormField>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Category</label>
              <select value={category} onChange={(e) => setCategory(e.target.value)} className={inputClass}>
                <option value="IT Support">IT Support</option>
                <option value="Supplies Issuance">Supplies Issuance</option>
                <option value="Facility Maintenance">Facility Maintenance</option>
                <option value="Document Verification">Document Verification</option>
                <option value="Reconciliation Coordination">Reconciliation Coordination</option>
                <option value="HR / Compliance Coordination">HR / Compliance Coordination</option>
                <option value="Research / Survey Support">Research / Survey Support</option>
                <option value="Member Concern Escalation">Member Concern Escalation</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Receiving Department</label>
              <select value={receivingDeptId} onChange={(e) => setReceivingDeptId(e.target.value)} className={inputClass}>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Priority</label>
              <select value={priority} onChange={(e) => setPriority(e.target.value as typeof priority)} className={inputClass}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Target Deadline</label>
              <input type="date" value={deadline} onChange={(e) => setDeadline(e.target.value)} className={inputClass} />
            </div>
          </div>
          <FormField
            label="Detailed Request Description"
            required
            error={formErrors.description}
            hint="Include reference numbers, branch/unit context, and expected deliverable."
          >
            {(fieldProps) => (
              <textarea
                {...fieldProps}
                rows={4}
                required
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  if (formErrors.description) setFormErrors((prev) => ({ ...prev, description: undefined }));
                }}
                className={inputClass}
              />
            )}
          </FormField>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className={secondaryBtnClass}>Cancel</button>
            <button type="submit" className={primaryBtnClass}>Submit Request</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function RequestDetailPage({ requestId, onNavigate }: { requestId: number; onNavigate: (path: string) => void }) {
  const [data, setData] = useState<{
    request: InterdeptRequest & { requester_email?: string };
    comments: Array<{ id: number; author_name: string; comment_type: string; body: string; created_at: string }>;
    history: Array<{ id: number; actor_name: string; from_status: string; to_status: string; notes: string; created_at: string }>;
  } | null>(null);
  const [actionNotes, setActionNotes] = useState('');
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [assigneeLabel, setAssigneeLabel] = useState('');
  const [commentBody, setCommentBody] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const rRes = await apiGet<NonNullable<typeof data>>(`/api/requests/${requestId}`);
      setData(rRes);
      setAssigneeId(rRes.request.assigned_to_id ? String(rRes.request.assigned_to_id) : '');
      setAssigneeLabel(rRes.request.assigned_to_name || '');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load request.');
    } finally {
      setLoading(false);
    }
  }, [requestId]);

  useEffect(() => {
    load();
  }, [load]);

  const runTransition = async (action: string) => {
    setError('');
    try {
      await apiPost(`/api/requests/${requestId}/transition`, {
        action,
        notes: actionNotes,
        assignedToId: assigneeId ? Number(assigneeId) : null,
        resolutionNotes: action === 'complete' ? resolutionNotes : undefined,
      });
      setActionNotes('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Transition failed.');
    }
  };

  const handleComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentBody.trim()) return;
    await apiPost(`/api/requests/${requestId}/comments`, { body: commentBody.trim() });
    setCommentBody('');
    await load();
  };

  if (loading) return <LoadingRows rows={5} />;
  if (error && !data) return <ErrorBanner message={error} onRetry={load} />;
  if (!data) return null;

  const r = data.request;

  const requestSteps = [
    { key: 'submitted', label: 'Submitted' },
    { key: 'under_review', label: 'Under Review' },
    { key: 'accepted', label: 'Accepted' },
    { key: 'in_progress', label: 'In Progress' },
    { key: 'completed', label: 'Completed' },
  ];
  const stepIndexMap: Record<string, number> = {
    submitted: 0,
    under_review: 1,
    clarification_needed: 1,
    accepted: 2,
    in_progress: 3,
    escalated: 3,
    completed: 4,
    closed: 4,
    rejected: 1,
  };
  const currentStepIdx = stepIndexMap[r.status] ?? 0;
  const isAlertStatus = ['rejected', 'escalated', 'clarification_needed'].includes(r.status);

  return (
    <div className="space-y-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-3 border-b border-link-border">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-[12px] text-link-text-muted mb-1">
            <button
              type="button"
              onClick={() => onNavigate('/requests')}
              className="inline-flex items-center gap-1 hover:text-link-deep font-medium"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Requests</span>
            </button>
            <span>/</span>
            <span className="link-code text-link-deep font-semibold">{r.request_code}</span>
            <span>·</span>
            <span className="font-mono text-link-text-strong">
              {r.originating_department_name} → {r.receiving_department_name}
            </span>
          </div>
          <h1 className="link-page-title">{r.title}</h1>
          <p className="link-meta mt-0.5">
            {r.category} · Requested by {r.requester_name} · Handler: {r.assigned_to_name || 'Pending Assignment'}
          </p>
        </div>
        <div className="shrink-0">
          <StatusDot status={r.status} />
        </div>
      </header>

      {error && <ErrorBanner message={error} />}

      <div className="bg-link-surface border border-link-border rounded-md px-5 py-3">
        <WorkflowStepper
          steps={requestSteps}
          currentIndex={currentStepIdx}
          isBlockedOrRejected={isAlertStatus}
        />
      </div>

      <SplitWorkspace
        ratio="65-35"
        primary={
          <div className="divide-y divide-link-border">
            <section className="p-5 space-y-3">
              <h2 className="link-section-title">Request Details</h2>
              <p className="text-[13px] text-link-text whitespace-pre-line leading-relaxed">{r.description}</p>
              {r.resolution_notes && (
                <div className="p-3.5 rounded-md bg-link-tint border border-link-tint-border text-[13px] text-link-text-strong">
                  <p className="text-[12px] font-semibold text-link-deep mb-1">Resolution Documentation</p>
                  <p className="whitespace-pre-line leading-relaxed">{r.resolution_notes}</p>
                </div>
              )}
            </section>

            <section className="p-5 space-y-3.5">
              <h2 className="link-section-title">Comments &amp; Clarifications</h2>
              {data.comments.length === 0 ? (
                <p className="text-[12px] text-link-text-muted">No comments recorded yet.</p>
              ) : (
                <div className="divide-y divide-link-border-subtle border border-link-border rounded-md bg-link-surface-alt">
                  {data.comments.map((c) => (
                    <div key={c.id} className="p-3 text-[13px]">
                      <div className="flex items-center justify-between gap-2 text-[12px] text-link-text-muted mb-1">
                        <span className="font-semibold text-link-text-strong">
                          {c.author_name}{' '}
                          <span className="font-normal text-link-text-muted capitalize">
                            · {c.comment_type.replace('_', ' ')}
                          </span>
                        </span>
                        <span className="link-code">{formatDateTime(c.created_at)}</span>
                      </div>
                      <p className="text-link-text leading-relaxed">{c.body}</p>
                    </div>
                  ))}
                </div>
              )}
              <form onSubmit={handleComment} className="flex gap-2">
                <input
                  type="text"
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                  placeholder="Add comment or clarification note..."
                  className={inputClass}
                />
                <button type="submit" className={secondaryBtnClass}>Post</button>
              </form>
            </section>

            <section className="p-5 space-y-3">
              <div>
                <h2 className="link-section-title">Auditable Status History</h2>
                <p className="link-meta mt-0.5">Complete transition log with actor and timestamp</p>
              </div>
              <AccountabilityTimeline
                emptyText="No status transitions recorded yet."
                items={data.history.map((h) => ({
                  id: h.id,
                  actor: h.actor_name,
                  summary: `moved request from ${(h.from_status || 'new').replace(/_/g, ' ')} to ${h.to_status.replace(/_/g, ' ')}`,
                  detail: h.notes || undefined,
                  timestamp: formatDateTime(h.created_at),
                  tone:
                    h.to_status === 'completed' || h.to_status === 'accepted'
                      ? 'success'
                      : h.to_status === 'rejected' || h.to_status === 'escalated'
                        ? 'danger'
                        : h.to_status === 'clarification_needed'
                          ? 'warning'
                          : 'info',
                }))}
              />
            </section>
          </div>
        }
        secondary={
          <div className="divide-y divide-link-border text-[12px]">
            <section className="p-4 space-y-2.5">
              <div>
                <h2 className="link-section-title">Workflow &amp; SLA Controls</h2>
                <p className="link-meta mt-0.5">Routing, assignment &amp; resolution</p>
              </div>
              <dl className="divide-y divide-link-border-subtle pt-1">
                <div className="py-2 flex items-center justify-between gap-2">
                  <dt className="text-link-text-muted">Status</dt>
                  <dd><StatusDot status={r.status} /></dd>
                </div>
                <div className="py-2 flex items-center justify-between gap-2">
                  <dt className="text-link-text-muted">Priority</dt>
                  <dd><PriorityText priority={r.priority} /></dd>
                </div>
                <div className="py-2 flex items-center justify-between gap-2">
                  <dt className="text-link-text-muted">Deadline</dt>
                  <dd><DeadlineLabel date={r.deadline} status={r.status} /></dd>
                </div>
              </dl>
            </section>

            <section className="p-4 space-y-3">
              <div>
                <label className={labelClass}>Assigned Handler</label>
                <StaffPicker
                  value={assigneeId}
                  selectedLabel={assigneeLabel}
                  onChange={(staff) => {
                    setAssigneeId(staff ? String(staff.id) : '');
                    setAssigneeLabel(staff ? staff.full_name : '');
                  }}
                  placeholder="Search handler by name or code..."
                  emptyOptionLabel="Unassigned"
                />
              </div>
              <div>
                <label className={labelClass}>Action / Clarification / Rejection Notes</label>
                <textarea
                  rows={2}
                  value={actionNotes}
                  onChange={(e) => setActionNotes(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => runTransition('accept')} className={secondaryBtnClass}>Accept</button>
                <button type="button" onClick={() => runTransition('start')} className={secondaryBtnClass}>Start Work</button>
                <button type="button" onClick={() => runTransition('clarify')} className={secondaryBtnClass}>Clarify</button>
                <button type="button" onClick={() => runTransition('reassign')} className={secondaryBtnClass}>Reassign</button>
                <button type="button" onClick={() => runTransition('escalate')} className={secondaryBtnClass}>Escalate</button>
                <button
                  type="button"
                  onClick={() => runTransition('reject')}
                  className={`${secondaryBtnClass} text-link-danger hover:border-link-danger-border hover:bg-link-danger-bg`}
                >
                  Reject
                </button>
              </div>
            </section>

            <section className="p-4 space-y-2.5">
              <label className={labelClass}>Resolution Documentation (to Complete)</label>
              <textarea
                rows={3}
                value={resolutionNotes}
                onChange={(e) => setResolutionNotes(e.target.value)}
                placeholder="Document final resolution actions and outcome..."
                className={inputClass}
              />
              <button type="button" onClick={() => runTransition('complete')} className={`${primaryBtnClass} w-full`}>
                Mark Completed
              </button>
            </section>
          </div>
        }
      />
    </div>
  );
}
