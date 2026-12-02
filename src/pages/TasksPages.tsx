import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  Calendar,
  CheckCircle2,
  Columns3,
  Eye,
  GanttChart,
  List,
  Plus,
  Search,
  ShieldAlert,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { useFeedback } from '../context/FeedbackContext.tsx';
import { useDebouncedValue, useUrlPageState, useUrlQueryState } from '../hooks/useUiState.ts';
import { ApiError, apiGet, apiPatch, apiPost } from '../lib/api.ts';
import { enqueueOfflineAction, isNetworkOfflineError } from '../lib/offlineQueue.ts';
import type { Department, TaskItem } from '../types/domain.ts';
import {
  DeadlineLabel,
  EmptyState,
  ErrorBanner,
  FormField,
  formatDate,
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
import {
  AccountabilityTimeline,
  WorkflowStepper,
} from '../components/ui/EnterpriseCharts.tsx';
import { StaffPicker } from '../components/ui/AsyncEntityPicker.tsx';
import { PaginationBar } from '../components/ui/PaginationBar.tsx';

type TaskSortKey = 'task_code' | 'title' | 'priority' | 'due_date' | 'status';
const TASK_PRIORITY_WEIGHT: Record<string, number> = { low: 1, medium: 2, high: 3, critical: 4 };

export function TasksManagementPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { user, hasPermission } = useAuth();
  const feedback = useFeedback();
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [scopeRaw, setScopeRaw] = useUrlQueryState('scope', 'my');
  const scope = (['my', 'team', 'department', 'all', 'overdue'].includes(scopeRaw)
    ? scopeRaw
    : 'my') as 'my' | 'team' | 'department' | 'all' | 'overdue';
  const [viewMode, setViewMode] = useState<'list' | 'kanban' | 'calendar' | 'timeline'>('list');
  const [statusFilter, setStatusFilter] = useUrlQueryState('status', '');
  const [search, setSearch] = useUrlQueryState('q', '');
  const debouncedSearch = useDebouncedValue(search, 250);
  const [page, setPage] = useUrlPageState('page');
  const [total, setTotal] = useState(0);
  const [sortBy, setSortBy] = useState<TaskSortKey>('due_date');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');
  const PAGE_SIZE = 25;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [inspectedTask, setInspectedTask] = useState<TaskItem | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [taskScope, setTaskScope] = useState<'individual' | 'team' | 'department'>('individual');
  const [deptId, setDeptId] = useState('');
  const [assigneeId, setAssigneeId] = useState('');
  const [priority, setPriority] = useState<'low' | 'medium' | 'high' | 'critical'>('medium');
  const [startDate, setStartDate] = useState(new Date().toISOString().slice(0, 10));
  const [dueDate, setDueDate] = useState('');
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurrenceRule, setRecurrenceRule] = useState('');
  const [checklistText, setChecklistText] = useState('');
  const [formErrors, setFormErrors] = useState<{ title?: string; dueDate?: string }>({});
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [bulkStatus, setBulkStatus] = useState('');
  const [bulkPriority, setBulkPriority] = useState('');
  const [bulkBusy, setBulkBusy] = useState(false);

  const canWriteTasks = hasPermission('tasks.write');

  useEffect(() => {
    if (!canWriteTasks) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('new') === '1') {
      setCreateOpen(true);
      params.delete('new');
      const next = params.toString();
      window.history.replaceState(null, '', `${window.location.pathname}${next ? `?${next}` : ''}`);
    }
  }, [canWriteTasks]);

  useEffect(() => {
    setSelectedIds([]);
  }, [scope, statusFilter, debouncedSearch, page, viewMode]);

  const toggleSelectTask = (id: number) => {
    setSelectedIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleSort = (key: TaskSortKey) => {
    if (sortBy === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortBy(key);
      setSortDir('asc');
    }
  };

  const sortedTasks = useMemo(() => {
    const copy = tasks.slice();
    const dir = sortDir === 'asc' ? 1 : -1;
    copy.sort((a, b) => {
      if (sortBy === 'priority') {
        return ((TASK_PRIORITY_WEIGHT[a.priority] || 0) - (TASK_PRIORITY_WEIGHT[b.priority] || 0)) * dir;
      }
      const av = String(a[sortBy] || (sortBy === 'due_date' ? '9999-12-31' : ''));
      const bv = String(b[sortBy] || (sortBy === 'due_date' ? '9999-12-31' : ''));
      return av.localeCompare(bv) * dir;
    });
    return copy;
  }, [tasks, sortBy, sortDir]);

  const toggleSelectAllTasks = () => {
    if (selectedIds.length === sortedTasks.length && sortedTasks.length > 0) {
      setSelectedIds([]);
    } else {
      setSelectedIds(sortedTasks.map((t) => t.id));
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (scope === 'overdue') {
        qs.set('scope', 'all');
        qs.set('overdue', 'true');
      } else {
        qs.set('scope', scope);
      }
      if (statusFilter) qs.set('status', statusFilter);
      if (debouncedSearch.trim()) qs.set('search', debouncedSearch.trim());
      if (viewMode === 'list') {
        qs.set('limit', String(PAGE_SIZE));
        qs.set('offset', String(page * PAGE_SIZE));
      } else {
        qs.set('limit', '100');
        qs.set('offset', '0');
      }

      const [tRes, dRes] = await Promise.all([
        apiGet<{ tasks: TaskItem[]; total?: number }>(`/api/tasks?${qs.toString()}`),
        apiGet<{ departments: Department[] }>('/api/org/departments'),
      ]);
      setTasks(tRes.tasks);
      setTotal(tRes.total ?? tRes.tasks.length);
      setDepartments(dRes.departments);
      setDeptId((prev) => prev || String(user?.primaryDepartmentId || dRes.departments[0]?.id || ''));
      setAssigneeId((prev) => prev || String(user?.id || ''));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load tasks.');
    } finally {
      setLoading(false);
    }
  }, [scope, statusFilter, debouncedSearch, viewMode, page, user]);

  useEffect(() => {
    load();
  }, [load]);

  const handleBulkUpdate = async () => {
    if (selectedIds.length === 0 || (!bulkStatus && !bulkPriority)) return;
    const ok = await feedback.confirm({
      title: `Update ${selectedIds.length} Selected Task${selectedIds.length === 1 ? '' : 's'}?`,
      message: `Apply ${[bulkStatus ? `status "${bulkStatus.replace('_', ' ')}"` : '', bulkPriority ? `priority "${bulkPriority}"` : ''].filter(Boolean).join(' and ')} to the selected tasks. Tasks that cannot legally transition will be skipped safely.`,
      confirmLabel: 'Apply Bulk Update',
    });
    if (!ok) return;

    setBulkBusy(true);
    setError('');
    try {
      const payload: { taskIds: number[]; status?: string; priority?: string } = { taskIds: selectedIds };
      if (bulkStatus) payload.status = bulkStatus;
      if (bulkPriority) payload.priority = bulkPriority;
      const res = await apiPost<{
        updatedCount: number;
        skipped: Array<{ id: number; reason: string }>;
        spawnedRecurringIds: number[];
      }>('/api/tasks/bulk', payload);

      const extras = [
        res.skipped.length > 0 ? `${res.skipped.length} skipped` : '',
        res.spawnedRecurringIds.length > 0 ? `${res.spawnedRecurringIds.length} recurring cycle(s) spawned` : '',
      ]
        .filter(Boolean)
        .join(', ');
      feedback.notify(
        `Updated ${res.updatedCount} task${res.updatedCount === 1 ? '' : 's'}${extras ? ` (${extras})` : ''}.`,
        res.updatedCount > 0 ? 'success' : 'info'
      );
      setSelectedIds([]);
      setBulkStatus('');
      setBulkPriority('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to apply bulk task update.');
    } finally {
      setBulkBusy(false);
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: { title?: string; dueDate?: string } = {};
    if (title.trim().length < 3) {
      errs.title = 'Task title must be at least 3 characters.';
    }
    if (startDate && dueDate && dueDate < startDate) {
      errs.dueDate = 'Due date cannot be earlier than the start date.';
    }
    if (Object.keys(errs).length > 0) {
      setFormErrors(errs);
      return;
    }
    setFormErrors({});
    try {
      const checklistItems = checklistText
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);
      await apiPost('/api/tasks', {
        title: title.trim(),
        description,
        taskScope,
        departmentId: deptId ? Number(deptId) : undefined,
        assigneeId: assigneeId ? Number(assigneeId) : null,
        priority,
        startDate: startDate || null,
        dueDate: dueDate || null,
        isRecurring,
        recurrenceRule,
        checklistItems,
      });
      setCreateOpen(false);
      setTitle('');
      setDescription('');
      setDueDate('');
      setChecklistText('');
      feedback.success('Task created.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create task.');
      feedback.error(err instanceof ApiError ? err.message : 'Failed to create task.');
    }
  };

  const handleQuickStatus = async (taskId: number, status: TaskItem['status']) => {
    try {
      await apiPatch(`/api/tasks/${taskId}`, { status });
      feedback.success(`Task moved to ${status.replace('_', ' ')}.`);
      setInspectedTask((prev) => (prev && prev.id === taskId ? { ...prev, status } : prev));
      await load();
    } catch (err) {
      if (isNetworkOfflineError(err)) {
        enqueueOfflineAction({
          method: 'PATCH',
          path: `/api/tasks/${taskId}`,
          body: { status },
          label: `Update task #${taskId} status`,
        });
        setTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, status } : t)));
        setInspectedTask((prev) => (prev && prev.id === taskId ? { ...prev, status } : prev));
        feedback.notify('Offline: status change queued and will sync when reconnected.', 'info');
      } else {
        setError(err instanceof ApiError ? err.message : 'Status transition rejected.');
        feedback.error(err instanceof ApiError ? err.message : 'Status transition rejected.');
      }
    }
  };

  const kanbanCols: Array<{ key: TaskItem['status']; label: string }> = [
    { key: 'todo', label: 'To Do' },
    { key: 'in_progress', label: 'In Progress' },
    { key: 'in_review', label: 'In Review' },
    { key: 'blocked', label: 'Blocked' },
    { key: 'completed', label: 'Completed' },
  ];

  const statusCounts = useMemo(() => {
    const counts = { todo: 0, in_progress: 0, in_review: 0, blocked: 0, completed: 0 };
    for (const t of tasks) {
      if (t.status in counts) counts[t.status as keyof typeof counts] += 1;
    }
    return counts;
  }, [tasks]);

  const toggleStatusFilter = (target: string) => {
    setStatusFilter(statusFilter === target ? '' : target);
    setPage(0);
  };

  return (
    <div className="space-y-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-3 border-b border-link-border">
        <div className="min-w-0">
          <h1 className="link-page-title">Tasks &amp; Workflows</h1>
          <p className="link-meta mt-0.5">
            Individual, team, and departmental work execution with checklists, deadlines, and verification.
          </p>
        </div>
        {canWriteTasks && (
          <button type="button" onClick={() => setCreateOpen(true)} className={primaryBtnClass}>
            <Plus className="w-4 h-4" />
            <span>New Task</span>
          </button>
        )}
      </header>

      {error && <ErrorBanner message={error} onRetry={load} />}

      <MetricLedger
        ariaLabel="Task status summary"
        items={[
          {
            id: 'total',
            label: 'Visible Tasks',
            value: total,
            hint: scope === 'overdue' ? 'Overdue filter' : 'In scope',
            active: statusFilter === '',
            onClick: () => {
              setStatusFilter('');
              setPage(0);
            },
          },
          {
            id: 'in_progress',
            label: 'In Progress',
            value: statusCounts.in_progress,
            hint: `${statusCounts.in_review} in review`,
            tone: statusCounts.in_progress > 0 ? 'accent' : 'default',
            active: statusFilter === 'in_progress',
            onClick: () => toggleStatusFilter('in_progress'),
          },
          {
            id: 'blocked',
            label: 'Blocked',
            value: statusCounts.blocked,
            hint: statusCounts.blocked > 0 ? 'Needs unblocking' : 'Clear',
            tone: statusCounts.blocked > 0 ? 'danger' : 'default',
            active: statusFilter === 'blocked',
            onClick: () => toggleStatusFilter('blocked'),
          },
          {
            id: 'completed',
            label: 'Completed',
            value: statusCounts.completed,
            hint: tasks.length > 0 ? `${Math.round((statusCounts.completed / tasks.length) * 100)}% of page` : '—',
            tone: statusCounts.completed > 0 ? 'accent' : 'default',
            active: statusFilter === 'completed',
            onClick: () => toggleStatusFilter('completed'),
          },
        ]}
      />

      <section className="bg-link-surface border border-link-border rounded-md overflow-hidden">
        <div className="px-4 pt-1">
          <UnderlineTabs
            ariaLabel="Task visibility scope"
            activeTab={scope}
            onChange={(next) => {
              setScopeRaw(next);
              setPage(0);
            }}
            tabs={[
              { id: 'my', label: 'My Tasks' },
              { id: 'team', label: 'Team' },
              { id: 'department', label: 'Department' },
              { id: 'all', label: 'All Authorized' },
              { id: 'overdue', label: 'Overdue', tone: 'danger' },
            ]}
            rightSlot={
              <div
                role="group"
                aria-label="Task view mode"
                className="inline-flex items-center border border-link-border-strong rounded-md overflow-hidden divide-x divide-link-border bg-link-surface"
              >
                {[
                  { id: 'list', label: 'List', icon: List },
                  { id: 'kanban', label: 'Board', icon: Columns3 },
                  { id: 'calendar', label: 'Schedule', icon: Calendar },
                  { id: 'timeline', label: 'Timeline', icon: GanttChart },
                ].map((v) => {
                  const Icon = v.icon;
                  const active = viewMode === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => setViewMode(v.id as typeof viewMode)}
                      aria-pressed={active}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                        active
                          ? 'bg-link-tint text-link-deep font-semibold'
                          : 'text-link-text-muted hover:text-link-text-strong hover:bg-link-surface-hover'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>{v.label}</span>
                    </button>
                  );
                })}
              </div>
            }
          />
        </div>

        {/* Inline filter bar */}
        <div className="px-4 py-2.5 bg-link-surface-alt border-b border-link-border flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[260px]">
            <div className="relative flex-1 min-w-[220px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-link-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(0);
                }}
                placeholder="Search code, title, or description..."
                aria-label="Search tasks"
                className={`${inputClass} pl-8 py-1.5`}
              />
            </div>
            <div className="w-44 shrink-0">
              <select
                value={statusFilter}
                onChange={(e) => {
                  setStatusFilter(e.target.value);
                  setPage(0);
                }}
                aria-label="Filter tasks by status"
                className={`${inputClass} py-1.5`}
              >
                <option value="">All Statuses</option>
                <option value="todo">To Do</option>
                <option value="in_progress">In Progress</option>
                <option value="in_review">In Review</option>
                <option value="blocked">Blocked</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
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
          {!loading && tasks.length > 0 && (
            <div className="hidden lg:flex items-center gap-3 text-[12px] text-link-text-muted shrink-0">
              <div className="w-32 h-2 rounded-sm bg-link-border overflow-hidden flex" aria-hidden="true">
                {[
                  { value: statusCounts.completed, color: '#2E7D32' },
                  { value: statusCounts.in_review, color: '#6DBE45' },
                  { value: statusCounts.in_progress, color: '#1D4ED8' },
                  { value: statusCounts.todo, color: '#CBD2CB' },
                  { value: statusCounts.blocked, color: '#B91C1C' },
                ].map((seg, i) =>
                  seg.value > 0 ? (
                    <span
                      key={i}
                      style={{
                        width: `${(seg.value / tasks.length) * 100}%`,
                        backgroundColor: seg.color,
                      }}
                    />
                  ) : null
                )}
              </div>
              <span className="font-mono tabular-nums">
                {statusCounts.completed}/{tasks.length} done
              </span>
            </div>
          )}
        </div>

        {/* Bulk action toolbar */}
        {canWriteTasks && selectedIds.length > 0 && viewMode === 'list' && (
          <div className="no-print px-4 py-2.5 bg-link-tint border-b border-link-tint-border flex flex-wrap items-center justify-between gap-2 text-[12px]">
            <span className="font-semibold text-link-text-strong font-mono tabular-nums">
              {selectedIds.length} task{selectedIds.length === 1 ? '' : 's'} selected
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <select
                value={bulkStatus}
                onChange={(e) => setBulkStatus(e.target.value)}
                aria-label="Bulk task status"
                className="bg-link-surface border border-link-border-strong rounded-md px-2.5 py-1.5 text-[12px] text-link-text-strong"
              >
                <option value="">Set status...</option>
                <option value="todo">To Do</option>
                <option value="in_progress">In Progress</option>
                <option value="in_review">In Review</option>
                <option value="blocked">Blocked</option>
                <option value="completed">Completed</option>
                <option value="cancelled">Cancelled</option>
              </select>
              <select
                value={bulkPriority}
                onChange={(e) => setBulkPriority(e.target.value)}
                aria-label="Bulk task priority"
                className="bg-link-surface border border-link-border-strong rounded-md px-2.5 py-1.5 text-[12px] text-link-text-strong"
              >
                <option value="">Set priority...</option>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
              <button
                type="button"
                disabled={bulkBusy || (!bulkStatus && !bulkPriority)}
                onClick={() => void handleBulkUpdate()}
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

        {/* Main view body */}
        {loading ? (
          <div className="p-4">
            <LoadingRows rows={6} />
          </div>
        ) : tasks.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No tasks match current filters"
              description="Create a task or switch scopes to view assigned work."
              action={
                canWriteTasks && (
                  <button type="button" onClick={() => setCreateOpen(true)} className={primaryBtnClass}>
                    Create First Task
                  </button>
                )
              }
            />
          </div>
        ) : viewMode === 'list' ? (
          <>
            {/* Mobile hairline rows */}
            <div className="md:hidden divide-y divide-link-border">
              {sortedTasks.map((t) => (
                <div key={t.id} className="px-4 py-3 space-y-1.5 text-[12px]">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {canWriteTasks && (
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(t.id)}
                          onChange={() => toggleSelectTask(t.id)}
                          aria-label={`Select task ${t.task_code}`}
                        />
                      )}
                      <span className="link-code text-link-text-muted">{t.task_code}</span>
                    </div>
                    <StatusDot status={t.status} />
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate(`/tasks/${t.id}`)}
                    className="font-semibold text-[13px] text-link-text-strong hover:text-link-deep text-left block"
                  >
                    {t.title}
                  </button>
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-link-text-muted">
                    <span>{t.department_name}</span>
                    <span>· {t.assignee_name || 'Unassigned'}</span>
                    <span>· <DeadlineLabel date={t.due_date} status={t.status} /></span>
                    <span>· <PriorityText priority={t.priority} /></span>
                  </div>
                </div>
              ))}
            </div>

            {/* Desktop dense ledger table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-[13px] border-collapse">
                <thead>
                  <tr className="border-b border-link-border bg-link-surface-alt text-[12px] text-link-text-muted">
                    {canWriteTasks && (
                      <th className="py-2.5 pl-4 pr-2 w-9 no-print">
                        <input
                          type="checkbox"
                          checked={sortedTasks.length > 0 && selectedIds.length === sortedTasks.length}
                          onChange={toggleSelectAllTasks}
                          aria-label="Select all tasks on this page"
                        />
                      </th>
                    )}
                    <SortableHeader
                      label="Code"
                      sortKey="task_code"
                      activeKey={sortBy}
                      direction={sortDir}
                      onSort={handleSort}
                      className={`py-2.5 pr-3 ${canWriteTasks ? '' : 'pl-4'}`}
                    />
                    <SortableHeader
                      label="Task"
                      sortKey="title"
                      activeKey={sortBy}
                      direction={sortDir}
                      onSort={handleSort}
                      className="py-2.5 px-3"
                    />
                    <th className="py-2.5 px-3 font-medium">Department</th>
                    <th className="py-2.5 px-3 font-medium">Assignee</th>
                    <SortableHeader
                      label="Priority"
                      sortKey="priority"
                      activeKey={sortBy}
                      direction={sortDir}
                      onSort={handleSort}
                      className="py-2.5 px-3"
                    />
                    <SortableHeader
                      label="Due Date"
                      sortKey="due_date"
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
                  {sortedTasks.map((t) => {
                    const selected = selectedIds.includes(t.id);
                    return (
                      <tr
                        key={t.id}
                        className={`transition-colors ${
                          selected ? 'bg-link-tint' : 'hover:bg-link-surface-hover'
                        }`}
                      >
                        {canWriteTasks && (
                          <td className="py-2.5 pl-4 pr-2 no-print">
                            <input
                              type="checkbox"
                              checked={selected}
                              onChange={() => toggleSelectTask(t.id)}
                              aria-label={`Select task ${t.task_code}`}
                            />
                          </td>
                        )}
                        <td className={`py-2.5 pr-3 link-code text-link-text-muted whitespace-nowrap ${canWriteTasks ? '' : 'pl-4'}`}>
                          {t.task_code}
                        </td>
                        <td className="py-2.5 px-3 max-w-[360px]">
                          <div className="flex items-center gap-2 min-w-0">
                            <button
                              type="button"
                              onClick={() => onNavigate(`/tasks/${t.id}`)}
                              className="font-medium text-link-text-strong hover:text-link-deep hover:underline text-left truncate"
                            >
                              {t.title}
                            </button>
                            {(t.checklist_total ?? 0) > 0 && (
                              <span className="link-code text-link-text-muted shrink-0">
                                {t.checklist_done}/{t.checklist_total}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 text-[12px] text-link-text whitespace-nowrap">
                          {t.department_name}
                        </td>
                        <td className="py-2.5 px-3 text-[12px] text-link-text whitespace-nowrap">
                          {t.assignee_name || <span className="text-link-text-muted">Unassigned</span>}
                        </td>
                        <td className="py-2.5 px-3">
                          <PriorityText priority={t.priority} />
                        </td>
                        <td className="py-2.5 px-3">
                          <DeadlineLabel date={t.due_date} status={t.status} />
                        </td>
                        <td className="py-2.5 px-3">
                          <StatusDot status={t.status} />
                        </td>
                        <td className="py-2.5 pl-2 pr-4 text-right no-print">
                          <button
                            type="button"
                            onClick={() => setInspectedTask(t)}
                            aria-label={`Quick inspect ${t.task_code}`}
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
                itemLabel="tasks"
                onPageChange={setPage}
              />
            </div>
          </>
        ) : viewMode === 'kanban' ? (
          <div className="p-4 grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-3 bg-link-canvas">
            {kanbanCols.map((col) => {
              const colTasks = tasks.filter((t) => t.status === col.key);
              return (
                <div
                  key={col.key}
                  className="bg-link-surface-alt border border-link-border rounded-md flex flex-col min-h-[260px]"
                >
                  <div className="flex items-center justify-between px-3 py-2.5 border-b border-link-border bg-link-surface rounded-t-md">
                    <span className="text-[12px] font-semibold text-link-text-strong">{col.label}</span>
                    <span className="link-code text-link-text-muted">{colTasks.length}</span>
                  </div>
                  <div className="p-2 space-y-2 flex-1">
                    {colTasks.length === 0 ? (
                      <p className="text-[12px] text-link-text-muted text-center py-6">No items</p>
                    ) : (
                      colTasks.map((t) => (
                        <div
                          key={t.id}
                          className="p-2.5 rounded-md border border-link-border bg-link-surface hover:border-link-border-strong transition-colors text-[12px] space-y-2"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="link-code text-link-text-muted">{t.task_code}</span>
                            <PriorityText priority={t.priority} />
                          </div>
                          <button
                            type="button"
                            onClick={() => onNavigate(`/tasks/${t.id}`)}
                            className="font-medium text-[13px] text-link-text-strong hover:text-link-deep text-left block leading-snug"
                          >
                            {t.title}
                          </button>
                          <div className="flex items-center justify-between gap-2 pt-1.5 border-t border-link-border-subtle">
                            <DeadlineLabel date={t.due_date} status={t.status} />
                            {col.key !== 'completed' && (
                              <button
                                type="button"
                                onClick={() =>
                                  handleQuickStatus(t.id, col.key === 'todo' ? 'in_progress' : 'completed')
                                }
                                className="text-[12px] font-semibold text-link-deep hover:underline whitespace-nowrap"
                              >
                                {col.key === 'todo' ? 'Start' : 'Complete'}
                              </button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ) : viewMode === 'calendar' ? (
          <div className="divide-y divide-link-border-subtle">
            {tasks
              .slice()
              .sort((a, b) => (a.due_date || '9999').localeCompare(b.due_date || '9999'))
              .map((t) => (
                <div
                  key={t.id}
                  className="px-4 py-2.5 flex flex-wrap items-center justify-between gap-3 text-[13px] hover:bg-link-surface-hover"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <div className="w-32 shrink-0">
                      <DeadlineLabel date={t.due_date} status={t.status} />
                    </div>
                    <span className="link-code text-link-text-muted shrink-0">{t.task_code}</span>
                    <button
                      type="button"
                      onClick={() => onNavigate(`/tasks/${t.id}`)}
                      className="font-medium text-link-text-strong hover:text-link-deep hover:underline truncate text-left"
                    >
                      {t.title}
                    </button>
                  </div>
                  <div className="flex items-center gap-4 shrink-0 text-[12px]">
                    <span className="text-link-text-muted">{t.assignee_name || 'Unassigned'}</span>
                    <StatusDot status={t.status} />
                  </div>
                </div>
              ))}
          </div>
        ) : (
          <div className="divide-y divide-link-border-subtle">
            {tasks.map((t) => (
              <div key={t.id} className="px-4 py-3 text-[13px] hover:bg-link-surface-hover">
                <div className="flex items-center justify-between gap-3 mb-1.5">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className="link-code text-link-text-muted shrink-0">{t.task_code}</span>
                    <button
                      type="button"
                      onClick={() => onNavigate(`/tasks/${t.id}`)}
                      className="font-medium text-link-text-strong hover:text-link-deep hover:underline truncate text-left"
                    >
                      {t.title}
                    </button>
                  </div>
                  <StatusDot status={t.status} />
                </div>
                <div className="flex items-center justify-between gap-3 text-[12px] font-mono text-link-text-muted tabular-nums">
                  <span>
                    {formatDate(t.start_date || t.created_at)} → {formatDate(t.due_date)}
                  </span>
                  <span className="font-sans text-link-text-muted">{t.assignee_name || 'Unassigned'}</span>
                </div>
                <div className="mt-2 h-1.5 rounded-sm bg-link-border-subtle overflow-hidden">
                  <div
                    className={`h-full ${
                      t.status === 'completed'
                        ? 'bg-link-accent-bg'
                        : t.status === 'blocked'
                          ? 'bg-[#B91C1C]'
                          : 'bg-link-green'
                    }`}
                    style={{
                      width:
                        t.status === 'completed'
                          ? '100%'
                          : t.status === 'in_review'
                            ? '80%'
                            : t.status === 'in_progress'
                              ? '50%'
                              : '15%',
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <SlideOverInspector
        open={Boolean(inspectedTask)}
        onClose={() => setInspectedTask(null)}
        code={inspectedTask?.task_code}
        title={inspectedTask?.title || ''}
        subtitle={inspectedTask ? `${inspectedTask.department_name} · ${inspectedTask.assignee_name || 'Unassigned'}` : ''}
        footer={
          inspectedTask && (
            <>
              <button type="button" onClick={() => setInspectedTask(null)} className={secondaryBtnClass}>
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = inspectedTask.id;
                  setInspectedTask(null);
                  onNavigate(`/tasks/${id}`);
                }}
                className={primaryBtnClass}
              >
                Open Full Task
              </button>
            </>
          )
        }
      >
        {inspectedTask && (
          <div className="space-y-4 text-[13px]">
            <dl className="divide-y divide-link-border-subtle border border-link-border rounded-md bg-link-surface-alt px-3.5 text-[12px]">
              <div className="py-2 flex items-center justify-between gap-2">
                <dt className="text-link-text-muted">Status</dt>
                <dd><StatusDot status={inspectedTask.status} /></dd>
              </div>
              <div className="py-2 flex items-center justify-between gap-2">
                <dt className="text-link-text-muted">Priority</dt>
                <dd><PriorityText priority={inspectedTask.priority} /></dd>
              </div>
              <div className="py-2 flex items-center justify-between gap-2">
                <dt className="text-link-text-muted">Due Date</dt>
                <dd><DeadlineLabel date={inspectedTask.due_date} status={inspectedTask.status} /></dd>
              </div>
              <div className="py-2 flex items-center justify-between gap-2">
                <dt className="text-link-text-muted">Assignee</dt>
                <dd className="font-medium text-link-text-strong">{inspectedTask.assignee_name || 'Unassigned'}</dd>
              </div>
              {(inspectedTask.checklist_total ?? 0) > 0 && (
                <div className="py-2 flex items-center justify-between gap-2">
                  <dt className="text-link-text-muted">Checklist</dt>
                  <dd className="link-code text-link-text-strong">
                    {inspectedTask.checklist_done}/{inspectedTask.checklist_total} done
                  </dd>
                </div>
              )}
            </dl>

            <div>
              <p className="text-[12px] font-semibold text-link-text-strong mb-1">Specification</p>
              <p className="text-[13px] text-link-text whitespace-pre-line leading-relaxed">
                {inspectedTask.description || 'No description provided.'}
              </p>
            </div>

            {canWriteTasks && (
              <div className="pt-3 border-t border-link-border">
                <label className={labelClass}>Quick Status Transition</label>
                <select
                  value={inspectedTask.status}
                  onChange={(e) => void handleQuickStatus(inspectedTask.id, e.target.value as TaskItem['status'])}
                  className={inputClass}
                >
                  <option value="todo">To Do</option>
                  <option value="in_progress">In Progress</option>
                  <option value="in_review">In Review</option>
                  <option value="blocked">Blocked</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
            )}
          </div>
        )}
      </SlideOverInspector>

      <Modal
        open={createOpen}
        onClose={() => {
          setCreateOpen(false);
          setFormErrors({});
        }}
        title="Create Task"
        isDirty={Boolean(title.trim() || description.trim() || checklistText.trim())}
      >
        <form onSubmit={handleCreate} noValidate className="space-y-3.5">
          <FormField label="Task Title" required error={formErrors.title}>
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
          <FormField label="Description">
            {(fieldProps) => (
              <textarea
                {...fieldProps}
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className={inputClass}
              />
            )}
          </FormField>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelClass}>Scope</label>
              <select value={taskScope} onChange={(e) => setTaskScope(e.target.value as typeof taskScope)} className={inputClass}>
                <option value="individual">Individual</option>
                <option value="team">Team</option>
                <option value="department">Department</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Department</label>
              <select value={deptId} onChange={(e) => setDeptId(e.target.value)} className={inputClass}>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Priority</label>
              <select value={priority} onChange={(e) => setPriority(e.target.value as typeof priority)} className={inputClass}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelClass}>Assignee</label>
              <StaffPicker
                value={assigneeId}
                departmentId={deptId ? Number(deptId) : undefined}
                onChange={(staff) => setAssigneeId(staff ? String(staff.id) : '')}
                placeholder="Search staff..."
                emptyOptionLabel="Unassigned"
              />
            </div>
            <FormField label="Start Date">
              {(fieldProps) => (
                <input
                  {...fieldProps}
                  type="date"
                  value={startDate}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    if (formErrors.dueDate) setFormErrors((prev) => ({ ...prev, dueDate: undefined }));
                  }}
                  className={inputClass}
                />
              )}
            </FormField>
            <FormField label="Due Date" error={formErrors.dueDate}>
              {(fieldProps) => (
                <input
                  {...fieldProps}
                  type="date"
                  value={dueDate}
                  onChange={(e) => {
                    setDueDate(e.target.value);
                    if (formErrors.dueDate) setFormErrors((prev) => ({ ...prev, dueDate: undefined }));
                  }}
                  className={inputClass}
                />
              )}
            </FormField>
          </div>
          <div className="flex items-center gap-3">
            <label className="inline-flex items-center gap-2 text-[12px] text-link-text">
              <input type="checkbox" checked={isRecurring} onChange={(e) => setIsRecurring(e.target.checked)} />
              <span>Recurring Task</span>
            </label>
            {isRecurring && (
              <input
                type="text"
                value={recurrenceRule}
                onChange={(e) => setRecurrenceRule(e.target.value)}
                placeholder="e.g., Every Monday 09:00"
                className={`${inputClass} flex-1`}
              />
            )}
          </div>
          <div>
            <label className={labelClass}>Checklist Items (one per line)</label>
            <textarea
              rows={3}
              value={checklistText}
              onChange={(e) => setChecklistText(e.target.value)}
              placeholder="Verify documents&#10;Coordinate with receiving unit"
              className={inputClass}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className={secondaryBtnClass}>Cancel</button>
            <button type="submit" className={primaryBtnClass}>Create Task</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function TaskDetailPage({ taskId, onNavigate }: { taskId: number; onNavigate: (path: string) => void }) {
  const { hasPermission } = useAuth();
  const [data, setData] = useState<{
    task: TaskItem;
    checklists: Array<{ id: number; label: string; is_completed: number; completed_by_name?: string }>;
    subtasks: TaskItem[];
    dependencies: Array<{ depends_on_task_id: number; task_code: string; title: string; status: string }>;
    comments: Array<{ id: number; author_name: string; body: string; created_at: string }>;
    history: Array<{ id: number; actor_name: string; action: string; field_name: string; old_value: string; new_value: string; created_at: string }>;
  } | null>(null);
  const [newCheck, setNewCheck] = useState('');
  const [commentBody, setCommentBody] = useState('');
  const [escalateReason, setEscalateReason] = useState('');
  const [escalateOpen, setEscalateOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const tRes = await apiGet<NonNullable<typeof data>>(`/api/tasks/${taskId}`);
      setData(tRes);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load task details.');
    } finally {
      setLoading(false);
    }
  }, [taskId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleStatusChange = async (status: string) => {
    setError('');
    try {
      await apiPatch(`/api/tasks/${taskId}`, { status });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to transition task status.');
    }
  };

  const handleReassign = async (assigneeId: string) => {
    await apiPatch(`/api/tasks/${taskId}`, { assigneeId: assigneeId ? Number(assigneeId) : null });
    await load();
  };

  const handleToggleChecklist = async (itemId: number, current: number) => {
    await apiPatch(`/api/tasks/${taskId}/checklists/${itemId}`, { isCompleted: !current });
    await load();
  };

  const handleAddChecklist = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCheck.trim()) return;
    await apiPost(`/api/tasks/${taskId}/checklists`, { label: newCheck.trim() });
    setNewCheck('');
    await load();
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentBody.trim()) return;
    await apiPost(`/api/tasks/${taskId}/comments`, { body: commentBody.trim() });
    setCommentBody('');
    await load();
  };

  const handleVerify = async () => {
    await apiPost(`/api/tasks/${taskId}/verify`, {});
    await load();
  };

  const handleEscalate = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiPost(`/api/tasks/${taskId}/escalate`, { reason: escalateReason });
    setEscalateOpen(false);
    setEscalateReason('');
    await load();
  };

  if (loading) return <LoadingRows rows={6} />;
  if (error && !data) return <ErrorBanner message={error} onRetry={load} />;
  if (!data) return null;

  const t = data.task;
  const taskSteps = [
    { key: 'todo', label: 'To Do' },
    { key: 'in_progress', label: 'In Progress' },
    { key: 'in_review', label: 'In Review' },
    { key: 'completed', label: 'Completed' },
  ];
  const taskStepIdxMap: Record<string, number> = {
    todo: 0,
    in_progress: 1,
    blocked: 1,
    in_review: 2,
    completed: 3,
    cancelled: 0,
  };
  const taskStepIdx = taskStepIdxMap[t.status] ?? 0;
  const checklistDone = data.checklists.filter((c) => Boolean(c.is_completed)).length;
  const checklistPct =
    data.checklists.length > 0 ? Math.round((checklistDone / data.checklists.length) * 100) : 0;

  return (
    <div className="space-y-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-3 border-b border-link-border">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-[12px] text-link-text-muted mb-1">
            <button
              type="button"
              onClick={() => onNavigate('/tasks')}
              className="inline-flex items-center gap-1 hover:text-link-deep font-medium"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Tasks</span>
            </button>
            <span>/</span>
            <span className="link-code text-link-deep font-semibold">{t.task_code}</span>
            <span>·</span>
            <span>{t.department_name}</span>
            {t.escalation_level > 0 && (
              <>
                <span>·</span>
                <span className="text-link-danger font-semibold">Escalation L{t.escalation_level}</span>
              </>
            )}
          </div>
          <h1 className="link-page-title">{t.title}</h1>
          <p className="link-meta mt-0.5">
            Created by {t.creator_name} · Assigned to {t.assignee_name || 'Unassigned'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {hasPermission('tasks.verify') && t.status !== 'completed' && (
            <button type="button" onClick={() => setEscalateOpen(true)} className={secondaryBtnClass}>
              <ShieldAlert className="w-4 h-4 text-link-danger" />
              <span>Escalate</span>
            </button>
          )}
          {hasPermission('tasks.verify') && ['in_review', 'completed'].includes(t.status) && !t.verified_by && (
            <button type="button" onClick={handleVerify} className={primaryBtnClass}>
              <CheckCircle2 className="w-4 h-4" />
              <span>Verify Completion</span>
            </button>
          )}
        </div>
      </header>

      {error && <ErrorBanner message={error} />}

      <div className="bg-link-surface border border-link-border rounded-md px-5 py-3">
        <WorkflowStepper
          steps={taskSteps}
          currentIndex={taskStepIdx}
          isBlockedOrRejected={t.status === 'blocked' || t.status === 'cancelled'}
        />
      </div>

      <SplitWorkspace
        ratio="65-35"
        primary={
          <div className="divide-y divide-link-border">
            {/* Specification */}
            <section className="p-5 space-y-3">
              <h2 className="link-section-title">Task Specification</h2>
              <p className="text-[13px] text-link-text whitespace-pre-line leading-relaxed">
                {t.description || 'No detailed description recorded.'}
              </p>
              {t.verified_by && (
                <div className="px-3.5 py-2.5 rounded-md bg-link-tint border border-link-tint-border text-[12px] text-link-deep font-medium">
                  Verified by {t.verifier_name} on {formatDateTime(t.verified_at)}
                </div>
              )}
            </section>

            {/* Deliverable Checklist */}
            <section className="p-5 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="link-section-title">Checklist</h2>
                {data.checklists.length > 0 && (
                  <span className="link-code text-link-text-muted">
                    {checklistDone}/{data.checklists.length} ({checklistPct}%)
                  </span>
                )}
              </div>
              {data.checklists.length > 0 && (
                <div className="h-1.5 rounded-sm bg-link-border-subtle overflow-hidden">
                  <div
                    className="h-full bg-link-accent-bg transition-[width] duration-300"
                    style={{ width: `${checklistPct}%` }}
                  />
                </div>
              )}
              <div className="divide-y divide-link-border-subtle">
                {data.checklists.length === 0 ? (
                  <p className="text-[12px] text-link-text-muted py-1">No checklist items added.</p>
                ) : (
                  data.checklists.map((c) => (
                    <label
                      key={c.id}
                      className="flex items-center gap-2.5 text-[13px] py-2 cursor-pointer hover:bg-link-surface-hover px-1 rounded"
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(c.is_completed)}
                        onChange={() => handleToggleChecklist(c.id, c.is_completed)}
                      />
                      <span className={c.is_completed ? 'line-through text-link-text-muted' : 'text-link-text-strong'}>
                        {c.label}
                      </span>
                    </label>
                  ))
                )}
              </div>
              <form onSubmit={handleAddChecklist} className="flex gap-2 pt-1">
                <input
                  type="text"
                  value={newCheck}
                  onChange={(e) => setNewCheck(e.target.value)}
                  placeholder="Add verifiable checklist item..."
                  className={inputClass}
                />
                <button type="submit" className={secondaryBtnClass}>Add</button>
              </form>
            </section>

            {/* Subtasks (if any) */}
            {data.subtasks.length > 0 && (
              <section className="p-5 space-y-2.5">
                <h2 className="link-section-title">Subtasks ({data.subtasks.length})</h2>
                <div className="divide-y divide-link-border-subtle">
                  {data.subtasks.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => onNavigate(`/tasks/${st.id}`)}
                      className="w-full py-2 flex items-center justify-between gap-3 text-left text-[13px] hover:bg-link-surface-hover px-1 rounded"
                    >
                      <span className="truncate">
                        <span className="link-code text-link-text-muted mr-2">{st.task_code}</span>
                        <span className="font-medium text-link-text-strong">{st.title}</span>
                      </span>
                      <StatusDot status={st.status} />
                    </button>
                  ))}
                </div>
              </section>
            )}

            {/* Comments & Audit History */}
            <section className="p-5 space-y-4">
              <h2 className="link-section-title">Progress Comments &amp; Activity</h2>
              {data.comments.length > 0 && (
                <div className="divide-y divide-link-border-subtle border border-link-border rounded-md bg-link-surface-alt">
                  {data.comments.map((c) => (
                    <div key={c.id} className="p-3 text-[13px]">
                      <div className="flex items-center justify-between gap-2 text-[12px] text-link-text-muted mb-1">
                        <span className="font-semibold text-link-text-strong">{c.author_name}</span>
                        <span className="link-code">{formatDateTime(c.created_at)}</span>
                      </div>
                      <p className="text-link-text leading-relaxed">{c.body}</p>
                    </div>
                  ))}
                </div>
              )}
              <form onSubmit={handleAddComment} className="flex gap-2">
                <input
                  type="text"
                  value={commentBody}
                  onChange={(e) => setCommentBody(e.target.value)}
                  placeholder="Write a progress update or comment..."
                  className={inputClass}
                />
                <button type="submit" className={primaryBtnClass}>Comment</button>
              </form>

              <div className="pt-4 border-t border-link-border">
                <h3 className="text-[12px] font-semibold text-link-text-muted mb-3">Audit History</h3>
                <AccountabilityTimeline
                  emptyText="No audit history entries yet."
                  items={data.history.map((h) => ({
                    id: h.id,
                    actor: h.actor_name,
                    summary: h.field_name
                      ? `${h.action} (${h.field_name}: ${h.old_value} → ${h.new_value})`
                      : h.action,
                    timestamp: formatDateTime(h.created_at),
                    tone:
                      h.new_value === 'completed' || h.action.includes('verif')
                        ? 'success'
                        : h.new_value === 'blocked' || h.action.includes('escalat')
                          ? 'danger'
                          : 'info',
                  }))}
                />
              </div>
            </section>
          </div>
        }
        secondary={
          <div className="divide-y divide-link-border">
            <section className="p-4 space-y-3.5 text-[12px]">
              <div>
                <h2 className="link-section-title">Workflow Controls</h2>
                <p className="link-meta mt-0.5">Status, owner &amp; deadline accountability</p>
              </div>
              <div className="flex items-center justify-between pt-1">
                <span className="text-link-text-muted">Current Status</span>
                <StatusDot status={t.status} />
              </div>
              <div>
                <label className={labelClass}>Transition Status</label>
                <select
                  value={t.status}
                  onChange={(e) => handleStatusChange(e.target.value)}
                  className={inputClass}
                >
                  <option value="todo">To Do</option>
                  <option value="in_progress">In Progress</option>
                  <option value="in_review">In Review</option>
                  <option value="blocked">Blocked</option>
                  <option value="completed">Completed</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>
              <div>
                <label className={labelClass}>Assignee</label>
                <StaffPicker
                  value={t.assignee_id || ''}
                  selectedLabel={t.assignee_name || ''}
                  onChange={(staff) => handleReassign(staff ? String(staff.id) : '')}
                  placeholder="Search staff..."
                  emptyOptionLabel="Unassigned"
                />
              </div>
              <dl className="divide-y divide-link-border-subtle pt-2 border-t border-link-border">
                <div className="py-2 flex items-center justify-between gap-2">
                  <dt className="text-link-text-muted">Priority</dt>
                  <dd><PriorityText priority={t.priority} /></dd>
                </div>
                <div className="py-2 flex items-center justify-between gap-2">
                  <dt className="text-link-text-muted">Due Date</dt>
                  <dd><DeadlineLabel date={t.due_date} status={t.status} /></dd>
                </div>
                <div className="py-2 flex items-center justify-between gap-2">
                  <dt className="text-link-text-muted">Escalation</dt>
                  <dd className="link-code text-link-text-strong">Level {t.escalation_level}</dd>
                </div>
                {t.is_recurring ? (
                  <div className="py-2 flex items-center justify-between gap-2">
                    <dt className="text-link-text-muted">Recurrence</dt>
                    <dd className="text-link-text-strong">{t.recurrence_rule || 'Recurring'}</dd>
                  </div>
                ) : null}
              </dl>
            </section>

            {data.dependencies.length > 0 && (
              <section className="p-4 space-y-2.5 text-[12px]">
                <h2 className="link-section-title">Dependencies ({data.dependencies.length})</h2>
                <div className="divide-y divide-link-border-subtle">
                  {data.dependencies.map((d) => (
                    <button
                      key={d.depends_on_task_id}
                      type="button"
                      onClick={() => onNavigate(`/tasks/${d.depends_on_task_id}`)}
                      className="w-full py-2 flex items-center justify-between gap-2 text-left hover:text-link-deep"
                    >
                      <span className="truncate">
                        <span className="link-code text-link-text-muted mr-1.5">{d.task_code}</span>
                        <span className="text-link-text-strong">{d.title}</span>
                      </span>
                      <StatusDot status={d.status} />
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        }
      />

      <Modal open={escalateOpen} onClose={() => setEscalateOpen(false)} title="Escalate Task">
        <form onSubmit={handleEscalate} className="space-y-4">
          <div>
            <label className={labelClass}>Escalation Reason</label>
            <textarea rows={3} required value={escalateReason} onChange={(e) => setEscalateReason(e.target.value)} className={inputClass} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEscalateOpen(false)} className={secondaryBtnClass}>Cancel</button>
            <button type="submit" className={primaryBtnClass}>Escalate Task</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
