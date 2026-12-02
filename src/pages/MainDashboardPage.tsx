import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Building2,
  CheckSquare,
  Megaphone,
  Plus,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { ApiError, apiGet, apiPost } from '../lib/api.ts';
import {
  DeadlineLabel,
  EmptyState,
  ErrorBanner,
  formatDateTime,
  inputClass,
  labelClass,
  LoadingRows,
  MetricLedger,
  type MetricLedgerItem,
  Modal,
  primaryBtnClass,
  PriorityText,
  secondaryBtnClass,
  SplitWorkspace,
  StatusDot,
  UnderlineTabs,
} from '../components/ui/Primitives.tsx';
import {
  AccountabilityTimeline,
  DepartmentWorkloadChart,
} from '../components/ui/EnterpriseCharts.tsx';

interface DashboardPayload {
  roleView: string;
  kpis: {
    myOpenTasks: number;
    myOverdueTasks: number;
    deptOpenTasks: number;
    deptCompleted30d: number;
    pendingApprovalsCount: number;
    unreadNotificationsCount: number;
    pendingDormitelBookings?: number | null;
    pendingMemberApplications?: number | null;
  };
  orgStats: {
    totalActiveEmployees: number;
    totalOpenTasks: number;
    totalOverdueTasks: number;
    openRequests: number;
    activeProjects: number;
    activeResearch: number;
    pendingApprovalsCount: number;
    openInquiries: number;
  } | null;
  departmentBreakdown: Array<{
    id: number;
    code: string;
    name: string;
    open_tasks: number;
    completed_tasks: number;
    open_requests: number;
  }>;
  departmentInfo: {
    id: number;
    name: string;
    code: string;
    responsibilities: string;
    head_name?: string;
  } | null;
  assignedTasks: Array<{
    id: number;
    task_code: string;
    title: string;
    status: string;
    priority: string;
    due_date: string | null;
    department_name: string;
  }>;
  pendingRequests: Array<{
    id: number;
    request_code: string;
    title: string;
    priority: string;
    status: string;
    deadline?: string | null;
    originating_department: string;
    receiving_department: string;
  }>;
  pendingApprovals: Array<{
    id: number;
    approval_code: string;
    title: string;
    entity_type: string;
    status: string;
    deadline?: string | null;
    requester_name: string;
  }>;
  unreadNotifications: Array<{
    id: number;
    title: string;
    body: string;
    link_path: string;
    created_at: string;
  }>;
  upcomingDeadlines: Array<{
    id: number;
    code: string;
    title: string;
    due_date: string;
    priority: string;
  }>;
  recentActivities: Array<{
    id: number;
    actor_email: string;
    action: string;
    entity_type: string;
    created_at: string;
  }>;
  announcements: Array<{
    id: number;
    title: string;
    body: string;
    author_name: string;
    department_name?: string;
    created_at: string;
  }>;
  recentRecords: Array<{ route_path: string; label: string; visited_at: string }>;
}

type QueueTab = 'approvals' | 'tasks' | 'requests';

function isTaskOverdue(dueDate: string | null): boolean {
  if (!dueDate) return false;
  const due = new Date(dueDate.includes('T') ? dueDate : `${dueDate}T23:59:59`).getTime();
  return !Number.isNaN(due) && due < Date.now();
}

export function MainDashboardPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { user, hasPermission } = useAuth();
  const [data, setData] = useState<DashboardPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Actionable workbench tab + overdue filter
  const [queueTab, setQueueTab] = useState<QueueTab>('tasks');
  const [overdueOnly, setOverdueOnly] = useState(false);
  const [tabInitialized, setTabInitialized] = useState(false);

  // Announcement modal state
  const [announceOpen, setAnnounceOpen] = useState(false);
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annAudience, setAnnAudience] = useState<'all' | 'department' | 'management'>('all');
  const [savingAnn, setSavingAnn] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiGet<DashboardPayload>('/api/dashboard');
      setData(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  // Select the highest-priority non-empty queue on initial load
  useEffect(() => {
    if (!data || tabInitialized) return;
    if (data.pendingApprovals.length > 0) {
      setQueueTab('approvals');
    } else if (data.assignedTasks.length > 0) {
      setQueueTab('tasks');
    } else if (data.pendingRequests.length > 0) {
      setQueueTab('requests');
    } else {
      setQueueTab('tasks');
    }
    setTabInitialized(true);
  }, [data, tabInitialized]);

  const handlePostAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAnn(true);
    try {
      await apiPost('/api/dashboard/announcements', {
        title: annTitle,
        body: annBody,
        audience: annAudience,
        departmentId: annAudience === 'department' ? user?.primaryDepartmentId : null,
      });
      setAnnounceOpen(false);
      setAnnTitle('');
      setAnnBody('');
      await loadDashboard();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to post announcement.');
    } finally {
      setSavingAnn(false);
    }
  };

  const reportingDate = useMemo(
    () =>
      new Date().toLocaleDateString('en-PH', {
        weekday: 'short',
        year: 'numeric',
        month: 'short',
        day: 'numeric',
      }),
    []
  );

  if (loading) return <LoadingRows variant="dashboard" />;
  if (error && !data) return <ErrorBanner message={error} onRetry={loadDashboard} />;
  if (!data) return null;

  const canAnnounce = ['sys_admin', 'management', 'dept_head'].includes(user?.roleCode || '');
  const isExecutiveView = Boolean(data.orgStats);

  // Real-data completion ratio derived strictly from departmentBreakdown
  const totalDeptOpen = data.departmentBreakdown.reduce((acc, d) => acc + Number(d.open_tasks || 0), 0);
  const totalDeptCompleted = data.departmentBreakdown.reduce(
    (acc, d) => acc + Number(d.completed_tasks || 0),
    0
  );
  const totalDeptTasks = totalDeptOpen + totalDeptCompleted;
  const cooperativeCompletionRate =
    totalDeptTasks > 0 ? Math.round((totalDeptCompleted / totalDeptTasks) * 100) : 0;

  const overdueAssignedTasks = data.assignedTasks.filter((t) => isTaskOverdue(t.due_date));
  const displayedTasks = overdueOnly ? overdueAssignedTasks : data.assignedTasks;

  // Unified Metric Ledger (strictly up to 5 real, role-scoped indicators — zero invented stats)
  const ledgerItems: MetricLedgerItem[] = [
    {
      id: 'approvals',
      label: 'Pending Approvals',
      value: isExecutiveView ? data.orgStats!.pendingApprovalsCount : data.kpis.pendingApprovalsCount,
      hint: data.pendingApprovals.length > 0 ? `${data.pendingApprovals.length} routed to you` : 'Queue clear',
      tone:
        (isExecutiveView ? data.orgStats!.pendingApprovalsCount : data.kpis.pendingApprovalsCount) > 0
          ? 'warning'
          : 'default',
      active: queueTab === 'approvals',
      onClick: () => {
        setOverdueOnly(false);
        setQueueTab('approvals');
      },
    },
    {
      id: 'overdue',
      label: isExecutiveView ? 'Overdue Tasks (Org)' : 'My Overdue Tasks',
      value: isExecutiveView ? data.orgStats!.totalOverdueTasks : data.kpis.myOverdueTasks,
      hint: data.kpis.myOverdueTasks > 0 ? `${data.kpis.myOverdueTasks} assigned to you` : 'On schedule',
      tone:
        (isExecutiveView ? data.orgStats!.totalOverdueTasks : data.kpis.myOverdueTasks) > 0
          ? 'danger'
          : 'default',
      active: queueTab === 'tasks' && overdueOnly,
      onClick: () => {
        if (overdueAssignedTasks.length > 0) {
          setQueueTab('tasks');
          setOverdueOnly((prev) => !(queueTab === 'tasks' && prev));
        } else {
          onNavigate('/tasks?scope=overdue');
        }
      },
    },
    {
      id: 'open-tasks',
      label: 'My Open Tasks',
      value: data.kpis.myOpenTasks,
      hint: `${data.kpis.deptOpenTasks} in unit`,
      active: queueTab === 'tasks' && !overdueOnly,
      onClick: () => {
        setOverdueOnly(false);
        setQueueTab('tasks');
      },
    },
    {
      id: 'requests',
      label: isExecutiveView ? 'Open Requests (Org)' : 'Pending Requests',
      value: isExecutiveView ? data.orgStats!.openRequests : data.pendingRequests.length,
      hint: `${data.pendingRequests.length} in your scope`,
      active: queueTab === 'requests',
      onClick: () => {
        setOverdueOnly(false);
        setQueueTab('requests');
      },
    },
  ];

  // Role-scoped 5th operational metric using only real available payload counters
  if (data.kpis.pendingMemberApplications != null) {
    ledgerItems.push({
      id: 'member-apps',
      label: 'Member Applications',
      value: data.kpis.pendingMemberApplications,
      hint: 'Awaiting review',
      tone: data.kpis.pendingMemberApplications > 0 ? 'warning' : 'accent',
      onClick: () => onNavigate('/member-applications'),
    });
  } else if (data.kpis.pendingDormitelBookings != null) {
    ledgerItems.push({
      id: 'dormitel',
      label: 'Dormitel Pending',
      value: data.kpis.pendingDormitelBookings,
      hint: 'Awaiting room assignment',
      tone: data.kpis.pendingDormitelBookings > 0 ? 'warning' : 'accent',
      onClick: () => onNavigate('/dormitel-bookings'),
    });
  } else {
    ledgerItems.push({
      id: 'completed-30d',
      label: 'Unit Closed (30d)',
      value: data.kpis.deptCompleted30d,
      hint: 'Completed deliverables',
      tone: 'accent',
      onClick: () => onNavigate('/tasks?scope=department&status=completed'),
    });
  }

  return (
    <div className="space-y-4">
      {/* A. Compact Operational Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-3 border-b border-link-border">
        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <h1 className="link-page-title">Operations Overview</h1>
            <span className="link-code text-link-text-muted">{reportingDate}</span>
          </div>
          <p className="link-meta mt-0.5 truncate">
            {user?.roleName}
            {user?.departmentName ? ` · ${user.departmentName}` : ''}
            {isExecutiveView ? ' · Organization-wide visibility' : ' · Unit operational scope'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {hasPermission('tasks.write') && (
            <button type="button" onClick={() => onNavigate('/tasks?new=1')} className={primaryBtnClass}>
              <Plus className="w-4 h-4" />
              <span>New Task</span>
            </button>
          )}
          {hasPermission('requests.write') && (
            <button type="button" onClick={() => onNavigate('/requests?new=1')} className={secondaryBtnClass}>
              <span>Submit Request</span>
            </button>
          )}
          {canAnnounce && (
            <button type="button" onClick={() => setAnnounceOpen(true)} className={secondaryBtnClass}>
              <Megaphone className="w-4 h-4" />
              <span>Announcement</span>
            </button>
          )}
        </div>
      </div>

      {error && <ErrorBanner message={error} onRetry={loadDashboard} />}

      {/* B. Unified Metric Ledger (Single Horizontal Hairline Strip) */}
      <MetricLedger items={ledgerItems} ariaLabel="Operational summary metrics" />

      {/* C. Asymmetric Operational Workbench (65% Priority Action Queue / 35% Activity & SLA Rail) */}
      <SplitWorkspace
        ratio="65-35"
        primary={
          <div className="flex flex-col h-full">
            <div className="px-4 pt-2 bg-link-surface">
              <UnderlineTabs<QueueTab>
                ariaLabel="Priority operational queues"
                activeTab={queueTab}
                onChange={(next) => {
                  setQueueTab(next);
                  if (next !== 'tasks') setOverdueOnly(false);
                }}
                tabs={[
                  {
                    id: 'approvals',
                    label: 'Approvals',
                    count: data.pendingApprovals.length,
                    tone: data.pendingApprovals.length > 0 ? 'warning' : 'default',
                  },
                  {
                    id: 'tasks',
                    label: 'Tasks',
                    count: data.assignedTasks.length,
                    tone: overdueAssignedTasks.length > 0 ? 'danger' : 'default',
                  },
                  {
                    id: 'requests',
                    label: 'Requests',
                    count: data.pendingRequests.length,
                  },
                ]}
                rightSlot={
                  <div className="flex items-center gap-3">
                    {queueTab === 'tasks' && overdueAssignedTasks.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setOverdueOnly((v) => !v)}
                        className={`text-[12px] font-medium px-2 py-1 rounded border transition-colors ${
                          overdueOnly
                            ? 'bg-link-danger-bg border-link-danger-border text-link-danger font-semibold'
                            : 'bg-link-surface border-link-border-strong text-link-text hover:bg-link-surface-hover'
                        }`}
                      >
                        Overdue only ({overdueAssignedTasks.length})
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() =>
                        onNavigate(
                          queueTab === 'approvals'
                            ? '/approvals'
                            : queueTab === 'requests'
                              ? '/requests'
                              : '/tasks'
                        )
                      }
                      className="inline-flex items-center gap-1 text-[12px] font-medium text-link-deep hover:underline whitespace-nowrap"
                    >
                      <span>
                        {queueTab === 'approvals'
                          ? 'Open Approval Center'
                          : queueTab === 'requests'
                            ? 'Open Requests'
                            : 'Open Task Board'}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                }
              />
            </div>

            {/* Active Queue Content */}
            <div className="flex-1 min-w-0">
              {queueTab === 'approvals' && (
                <>
                  {data.pendingApprovals.length === 0 ? (
                    <div className="p-6">
                      <EmptyState
                        title="No approvals awaiting your decision"
                        description="Governance and operational items routed to your role or delegate queue will appear here."
                        action={
                          <button
                            type="button"
                            onClick={() => onNavigate('/approvals')}
                            className={secondaryBtnClass}
                          >
                            View Approval History
                          </button>
                        }
                      />
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-link-border bg-link-canvas text-[12px] font-medium text-link-text-muted">
                            <th className="py-2 pl-4 pr-3 font-medium">Code</th>
                            <th className="py-2 px-3 font-medium">Item &amp; Requester</th>
                            <th className="py-2 px-3 font-medium">Type</th>
                            <th className="py-2 px-3 font-medium">Status</th>
                            <th className="py-2 pl-3 pr-4 font-medium text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-link-border text-[13px]">
                          {data.pendingApprovals.map((a) => (
                            <tr
                              key={a.id}
                              className="group hover:bg-link-surface-hover transition-colors"
                            >
                              <td className="py-2.5 pl-4 pr-3 font-mono text-[12px] text-link-text-muted whitespace-nowrap align-middle">
                                {a.approval_code}
                              </td>
                              <td className="py-2.5 px-3 min-w-[200px] align-middle">
                                <button
                                  type="button"
                                  onClick={() => onNavigate('/approvals')}
                                  className="font-medium text-link-text-strong hover:text-link-deep text-left block truncate max-w-md"
                                >
                                  {a.title}
                                </button>
                                <span className="text-[12px] text-link-text-muted">
                                  Requested by {a.requester_name}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 text-[12px] text-link-text capitalize whitespace-nowrap align-middle">
                                {a.entity_type}
                              </td>
                              <td className="py-2.5 px-3 align-middle">
                                <StatusDot status={a.status} />
                              </td>
                              <td className="py-2.5 pl-3 pr-4 text-right whitespace-nowrap align-middle">
                                <button
                                  type="button"
                                  onClick={() => onNavigate('/approvals')}
                                  className="px-2.5 py-1 text-[12px] font-medium rounded border border-link-border-strong bg-link-surface text-link-deep hover:bg-link-tint hover:border-link-deep transition-colors"
                                >
                                  Review
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}

              {queueTab === 'tasks' && (
                <>
                  {displayedTasks.length === 0 ? (
                    <div className="p-6">
                      <EmptyState
                        title={overdueOnly ? 'No overdue tasks assigned' : 'No open tasks assigned'}
                        description={
                          overdueOnly
                            ? 'All tasks currently assigned to your account are on or ahead of schedule.'
                            : 'Tasks assigned to your account will appear here for daily tracking.'
                        }
                        icon={CheckSquare}
                        action={
                          overdueOnly ? (
                            <button
                              type="button"
                              onClick={() => setOverdueOnly(false)}
                              className={secondaryBtnClass}
                            >
                              Show All Assigned Tasks
                            </button>
                          ) : hasPermission('tasks.write') ? (
                            <button
                              type="button"
                              onClick={() => onNavigate('/tasks?new=1')}
                              className={primaryBtnClass}
                            >
                              Create Task
                            </button>
                          ) : undefined
                        }
                      />
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-link-border bg-link-canvas text-[12px] font-medium text-link-text-muted">
                            <th className="py-2 pl-4 pr-3 font-medium">Code</th>
                            <th className="py-2 px-3 font-medium">Deliverable</th>
                            <th className="py-2 px-3 font-medium">Priority</th>
                            <th className="py-2 px-3 font-medium">Due Date</th>
                            <th className="py-2 pl-3 pr-4 font-medium">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-link-border text-[13px]">
                          {displayedTasks.map((t) => (
                            <tr
                              key={t.id}
                              onClick={() => onNavigate(`/tasks/${t.id}`)}
                              className="group hover:bg-link-surface-hover transition-colors cursor-pointer"
                            >
                              <td className="py-2.5 pl-4 pr-3 font-mono text-[12px] text-link-text-muted whitespace-nowrap align-middle">
                                {t.task_code}
                              </td>
                              <td className="py-2.5 px-3 min-w-[200px] align-middle">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onNavigate(`/tasks/${t.id}`);
                                  }}
                                  className="font-medium text-link-text-strong group-hover:text-link-deep text-left block truncate max-w-md"
                                >
                                  {t.title}
                                </button>
                                <span className="text-[12px] text-link-text-muted">{t.department_name}</span>
                              </td>
                              <td className="py-2.5 px-3 align-middle">
                                <PriorityText priority={t.priority} />
                              </td>
                              <td className="py-2.5 px-3 align-middle">
                                <DeadlineLabel date={t.due_date} status={t.status} />
                              </td>
                              <td className="py-2.5 pl-3 pr-4 align-middle">
                                <StatusDot status={t.status} />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}

              {queueTab === 'requests' && (
                <>
                  {data.pendingRequests.length === 0 ? (
                    <div className="p-6">
                      <EmptyState
                        title="No pending interdepartmental requests"
                        description="Cross-unit coordination items involving you or your department appear here."
                        action={
                          hasPermission('requests.write') ? (
                            <button
                              type="button"
                              onClick={() => onNavigate('/requests?new=1')}
                              className={secondaryBtnClass}
                            >
                              Submit Request
                            </button>
                          ) : undefined
                        }
                      />
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="border-b border-link-border bg-link-canvas text-[12px] font-medium text-link-text-muted">
                            <th className="py-2 pl-4 pr-3 font-medium">Code</th>
                            <th className="py-2 px-3 font-medium">Request &amp; Routing</th>
                            <th className="py-2 px-3 font-medium">Priority</th>
                            <th className="py-2 pl-3 pr-4 font-medium">Status</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-link-border text-[13px]">
                          {data.pendingRequests.map((r) => (
                            <tr
                              key={r.id}
                              onClick={() => onNavigate(`/requests/${r.id}`)}
                              className="group hover:bg-link-surface-hover transition-colors cursor-pointer"
                            >
                              <td className="py-2.5 pl-4 pr-3 font-mono text-[12px] text-link-text-muted whitespace-nowrap align-middle">
                                {r.request_code}
                              </td>
                              <td className="py-2.5 px-3 min-w-[200px] align-middle">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onNavigate(`/requests/${r.id}`);
                                  }}
                                  className="font-medium text-link-text-strong group-hover:text-link-deep text-left block truncate max-w-md"
                                >
                                  {r.title}
                                </button>
                                <span className="text-[12px] text-link-text-muted">
                                  {r.originating_department} → {r.receiving_department}
                                </span>
                              </td>
                              <td className="py-2.5 px-3 align-middle">
                                <PriorityText priority={r.priority} />
                              </td>
                              <td className="py-2.5 pl-3 pr-4 align-middle">
                                <StatusDot status={r.status} />
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </>
              )}
            </div>

            {/* Executive Unit Breakdown (Only rendered when role has executive dashboard visibility) */}
            {data.orgStats && data.departmentBreakdown.length > 0 && (
              <div className="border-t border-link-border p-4 space-y-3 bg-link-surface">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="link-section-title">Cooperative Unit Workload</h2>
                    <p className="link-meta mt-0.5">
                      {data.orgStats.totalActiveEmployees} active staff ·{' '}
                      <span className="font-mono text-link-deep font-semibold">
                        {cooperativeCompletionRate}%
                      </span>{' '}
                      completion ({totalDeptCompleted}/{totalDeptTasks}) · {data.orgStats.activeProjects} projects ·{' '}
                      {data.orgStats.activeResearch} research · {data.orgStats.openInquiries} open inquiries
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    {hasPermission('reports.read') && (
                      <button
                        type="button"
                        onClick={() => onNavigate('/reports')}
                        className="text-[12px] font-medium text-link-deep hover:underline whitespace-nowrap"
                      >
                        BI Reports
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onNavigate('/departments')}
                      className="text-[12px] font-medium text-link-text hover:text-link-deep hover:underline whitespace-nowrap"
                    >
                      All Units
                    </button>
                  </div>
                </div>
                <DepartmentWorkloadChart
                  rows={data.departmentBreakdown.map((d) => ({
                    id: d.id,
                    code: d.code,
                    name: d.name,
                    openTasks: Number(d.open_tasks || 0),
                    completedTasks: Number(d.completed_tasks || 0),
                    openRequests: Number(d.open_requests || 0),
                  }))}
                  onSelectDepartment={(deptId) => onNavigate(`/departments/${deptId}`)}
                />
              </div>
            )}
          </div>
        }
        secondary={
          <div className="divide-y divide-link-border">
            {/* Rail Section 1: Upcoming Deadlines */}
            <section className="p-4">
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <h2 className="link-section-title">Upcoming Deadlines</h2>
                <button
                  type="button"
                  onClick={() => onNavigate('/tasks')}
                  className="text-[12px] font-medium text-link-deep hover:underline"
                >
                  All
                </button>
              </div>
              {data.upcomingDeadlines.length === 0 ? (
                <p className="link-meta">No upcoming deadlines scheduled in your scope.</p>
              ) : (
                <div className="divide-y divide-link-border">
                  {data.upcomingDeadlines.slice(0, 6).map((d) => (
                    <div
                      key={d.id}
                      className="py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onNavigate(`/tasks/${d.id}`)}
                          className="text-[13px] font-medium text-link-text-strong hover:text-link-deep transition-colors truncate block text-left"
                        >
                          {d.title}
                        </button>
                        <span className="link-code text-link-text-muted">{d.code}</span>
                      </div>
                      <DeadlineLabel date={d.due_date} />
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Rail Section 2: Authorized Member Service Desks & Alerts */}
            {(data.kpis.pendingMemberApplications != null ||
              data.kpis.pendingDormitelBookings != null ||
              data.kpis.unreadNotificationsCount > 0 ||
              data.departmentInfo) && (
              <section className="p-4 space-y-2">
                <h2 className="link-section-title">Queues &amp; Unit Access</h2>
                <div className="divide-y divide-link-border border border-link-border rounded-md bg-link-surface overflow-hidden">
                  {data.departmentInfo && (
                    <button
                      type="button"
                      onClick={() => onNavigate(`/departments/${data.departmentInfo!.id}`)}
                      className="w-full px-3 py-2.5 text-left hover:bg-link-surface-hover transition-colors flex items-center justify-between gap-2"
                    >
                      <span className="min-w-0 flex items-center gap-2">
                        <Building2 className="w-3.5 h-3.5 text-link-deep shrink-0" />
                        <span className="text-[13px] font-medium text-link-text-strong truncate">
                          {data.departmentInfo.name}
                        </span>
                      </span>
                      <span className="link-code text-link-deep font-semibold shrink-0">
                        {data.departmentInfo.code}
                      </span>
                    </button>
                  )}
                  {data.kpis.pendingMemberApplications != null && (
                    <button
                      type="button"
                      onClick={() => onNavigate('/member-applications')}
                      className="w-full px-3 py-2.5 text-left hover:bg-link-surface-hover transition-colors flex items-center justify-between gap-2"
                    >
                      <span className="text-[13px] text-link-text truncate">
                        Member Service Applications
                      </span>
                      <span
                        className={`link-code font-semibold shrink-0 ${
                          data.kpis.pendingMemberApplications > 0 ? 'text-link-warning' : 'text-link-deep'
                        }`}
                      >
                        {data.kpis.pendingMemberApplications}
                      </span>
                    </button>
                  )}
                  {data.kpis.pendingDormitelBookings != null && (
                    <button
                      type="button"
                      onClick={() => onNavigate('/dormitel-bookings')}
                      className="w-full px-3 py-2.5 text-left hover:bg-link-surface-hover transition-colors flex items-center justify-between gap-2"
                    >
                      <span className="text-[13px] text-link-text truncate">
                        Dormitel Reservations Desk
                      </span>
                      <span
                        className={`link-code font-semibold shrink-0 ${
                          data.kpis.pendingDormitelBookings > 0 ? 'text-link-warning' : 'text-link-deep'
                        }`}
                      >
                        {data.kpis.pendingDormitelBookings}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onNavigate('/notifications')}
                    className="w-full px-3 py-2.5 text-left hover:bg-link-surface-hover transition-colors flex items-center justify-between gap-2"
                  >
                    <span className="text-[13px] text-link-text truncate">Unread Notifications</span>
                    <span
                      className={`link-code font-semibold shrink-0 ${
                        data.kpis.unreadNotificationsCount > 0 ? 'text-link-deep' : 'text-link-text-muted'
                      }`}
                    >
                      {data.kpis.unreadNotificationsCount}
                    </span>
                  </button>
                </div>
              </section>
            )}

            {/* Rail Section 3: Institutional Announcements */}
            <section className="p-4">
              <div className="flex items-center justify-between gap-2 mb-2.5">
                <h2 className="link-section-title">Institutional Advisories</h2>
                {canAnnounce && (
                  <button
                    type="button"
                    onClick={() => setAnnounceOpen(true)}
                    className="text-[12px] font-medium text-link-deep hover:underline"
                  >
                    Post
                  </button>
                )}
              </div>
              {data.announcements.length === 0 ? (
                <p className="link-meta">No active advisories posted.</p>
              ) : (
                <div className="divide-y divide-link-border">
                  {data.announcements.slice(0, 3).map((a) => (
                    <article key={a.id} className="py-2.5 first:pt-0 last:pb-0">
                      <p className="text-[13px] font-semibold text-link-text-strong leading-snug">{a.title}</p>
                      <p className="text-[12px] text-link-text mt-1 whitespace-pre-line leading-relaxed line-clamp-3">
                        {a.body}
                      </p>
                      <p className="text-[12px] text-link-text-muted mt-1.5">
                        {a.author_name} ·{' '}
                        <span className="font-mono">{formatDateTime(a.created_at)}</span>
                      </p>
                    </article>
                  ))}
                </div>
              )}
            </section>

            {/* Rail Section 4: Cooperative Activity & Recent */}
            <section className="p-4 space-y-3">
              <h2 className="link-section-title">Recent Activity</h2>
              <AccountabilityTimeline
                emptyText="No recent system events recorded."
                items={data.recentActivities.slice(0, 5).map((act) => ({
                  id: act.id,
                  actor: act.actor_email.split('@')[0],
                  summary: act.action.replace(/_/g, ' '),
                  detail: act.entity_type ? `Module: ${act.entity_type}` : undefined,
                  timestamp: formatDateTime(act.created_at),
                  tone:
                    act.action.includes('approve') || act.action.includes('complete')
                      ? 'success'
                      : act.action.includes('reject') || act.action.includes('escalat')
                        ? 'danger'
                        : 'info',
                }))}
              />
              {data.recentRecords.length > 0 && (
                <div className="pt-3 border-t border-link-border">
                  <p className="text-[12px] font-medium text-link-text-muted mb-1.5">Recently Visited</p>
                  <div className="space-y-1">
                    {data.recentRecords.slice(0, 3).map((r) => (
                      <button
                        key={r.route_path}
                        type="button"
                        onClick={() => onNavigate(r.route_path)}
                        className="w-full flex items-center justify-between gap-2 text-left py-0.5 text-[12px] text-link-deep hover:underline truncate"
                      >
                        <span className="truncate">{r.label}</span>
                        <ArrowRight className="w-3 h-3 shrink-0 text-link-text-muted" />
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>
        }
      />

      <Modal open={announceOpen} onClose={() => setAnnounceOpen(false)} title="Post Announcement">
        <form onSubmit={handlePostAnnouncement} className="space-y-4">
          <div>
            <label className={labelClass} htmlFor="ann-title">Title</label>
            <input
              id="ann-title"
              type="text"
              required
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass} htmlFor="ann-aud">Audience</label>
            <select
              id="ann-aud"
              value={annAudience}
              onChange={(e) => setAnnAudience(e.target.value as 'all' | 'department' | 'management')}
              className={inputClass}
            >
              <option value="all">Organization-wide (All Departments)</option>
              <option value="department">My Primary Department Only</option>
              <option value="management">Management Only</option>
            </select>
          </div>
          <div>
            <label className={labelClass} htmlFor="ann-body">Message</label>
            <textarea
              id="ann-body"
              rows={4}
              required
              value={annBody}
              onChange={(e) => setAnnBody(e.target.value)}
              className={inputClass}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-link-border">
            <button type="button" onClick={() => setAnnounceOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={savingAnn} className={primaryBtnClass}>
              {savingAnn ? 'Posting...' : 'Publish Announcement'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
