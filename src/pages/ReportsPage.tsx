import React, { useCallback, useEffect, useState } from 'react';
import { Download, Info, Printer, Star } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { ApiError, apiDownloadBlob, apiGet } from '../lib/api.ts';
import type { Department } from '../types/domain.ts';
import {
  EmptyState,
  ErrorBanner,
  formatDate,
  formatDateTime,
  inputClass,
  LoadingRows,
  MetricLedger,
  primaryBtnClass,
  PriorityText,
  secondaryBtnClass,
  SplitWorkspace,
  StatusDot,
  UnderlineTabs,
} from '../components/ui/Primitives.tsx';
import {
  DailyTrendChart,
  DepartmentWorkloadChart,
} from '../components/ui/EnterpriseCharts.tsx';

/* -------------------------------------------------------------------------- */
/* Screen 23: Reports & Analytics                                             */
/* -------------------------------------------------------------------------- */

interface ReportSummaryResponse {
  metadata: {
    generatedAt: string;
    period: string;
    periodLabel: string;
    departmentId: number | null;
    dataSource: string;
    kpiDefinitions: Array<{ key: string; label: string; formula: string }>;
  };
  kpis: {
    totalTasks: number;
    completedTasks: number;
    overdueTasks: number;
    taskCompletionRate: number;
    totalRequests: number;
    completedRequests: number;
    requestResolutionRate: number;
    exceptionCount: number;
  };
  departmentComparison: Array<{
    id: number;
    code: string;
    name: string;
    active_staff: number;
    total_tasks: number;
    completed_tasks: number;
    overdue_tasks: number;
    incoming_requests: number;
    resolved_requests: number;
  }>;
  workloadByEmployee: Array<{
    id: number;
    employee_code: string;
    full_name: string;
    department_name: string | null;
    active_tasks: number;
    completed_tasks: number;
    overdue_tasks: number;
  }>;
  exceptions: Array<{
    exception_type: string;
    code: string;
    title: string;
    department_name: string;
    deadline: string | null;
    severity: string;
  }>;
  drilldownRows: Array<Record<string, unknown>>;
}

interface MemberServicesReportResponse {
  metadata: {
    generatedAt: string;
    period: string;
    periodLabel: string;
    departmentId: number | null;
    firstResponseRule: string;
  };
  memberCounts: {
    totalRegistered: number;
    verifiedMembers: number;
    pendingVerifications: number;
    restrictedOrSuspended: number;
  };
  kpis: {
    totalConversations: number;
    newConversations: number;
    unassignedConversations: number;
    unresolvedConversations: number;
    overdueConversations: number;
    reopenedConversations: number;
    avgFirstResponseMinutes: number | null;
    avgResolutionHours: number | null;
  };
  volumeByDepartment: Array<{
    id: number;
    code: string;
    name: string;
    total_conversations: number;
    open_conversations: number;
    resolved_conversations: number;
  }>;
  categoryDistribution: Array<{
    id: number;
    name: string;
    sla_first_response_hours: number;
    sla_resolution_hours: number;
    conversation_count: number;
    active_count: number;
  }>;
  dailyTrends: Array<{ day: string; opened: number; resolved: number }>;
  csat?: {
    averageRating: number | null;
    totalRatings: number;
    distribution: Record<string, number>;
  };
  dormitel?: {
    kpis: {
      totalBookings: number;
      pendingBookings: number;
      confirmedBookings: number;
      checkedInBookings: number;
      checkedOutBookings: number;
      cancelledOrDeclinedBookings: number;
      totalBookedNights: number;
      paidRevenuePhp: number;
      projectedRevenuePhp: number;
    };
    byRoom: Array<{
      id: number;
      name: string;
      room_category: string;
      total_units: number;
      member_rate_php: number;
      guest_rate_php: number;
      booking_count: number;
      room_nights: number;
      revenue_php: number;
    }>;
  };
  applications?: {
    serviceKpis: {
      totalApplications: number;
      loanCount: number;
      withdrawalCount: number;
      sukliCount: number;
      awaitingComakersCount: number;
      pendingReviewCount: number;
      approvedOrReleasedCount: number;
      totalRequestedAmountPhp: number;
      totalReleasedAmountPhp: number;
    };
    serviceByType: Array<{
      service_type: string;
      total_count: number;
      pending_count: number;
      approved_count: number;
      released_count: number;
      declined_count: number;
      total_amount_php: number;
    }>;
    membershipKpis: {
      totalApplications: number;
      pendingCount: number;
      pmesScheduledCount: number;
      approvedCount: number;
      declinedCount: number;
    };
  };
}

function formatPhp(amount: number): string {
  return `₱${Number(amount || 0).toLocaleString('en-PH', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export function ReportsAnalyticsPage() {
  const { hasPermission } = useAuth();
  const [reportDomain, setReportDomain] = useState<'operational' | 'member_services' | 'dormitel_apps'>('operational');
  const [period, setPeriod] = useState('monthly');
  const [departmentId, setDepartmentId] = useState('');
  const [reportType, setReportType] = useState('tasks');
  const [statusFilter, setStatusFilter] = useState('');
  const [departments, setDepartments] = useState<Department[]>([]);
  const [report, setReport] = useState<ReportSummaryResponse | null>(null);
  const [memberReport, setMemberReport] = useState<MemberServicesReportResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({ period, reportType });
      if (departmentId) qs.set('departmentId', departmentId);
      if (statusFilter) qs.set('status', statusFilter);

      const mQs = new URLSearchParams({ period });
      if (departmentId) mQs.set('departmentId', departmentId);

      const [repRes, memberRes, deptRes] = await Promise.all([
        apiGet<ReportSummaryResponse>(`/api/reports/summary?${qs}`),
        apiGet<MemberServicesReportResponse>(`/api/reports/member-services?${mQs}`),
        apiGet<{ departments: Department[] }>('/api/org/departments'),
      ]);
      setReport(repRes);
      setMemberReport(memberRes);
      setDepartments(deptRes.departments);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to generate operational report.');
    } finally {
      setLoading(false);
    }
  }, [period, departmentId, reportType, statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const handleExport = async (format: 'xlsx' | 'csv', overrideType?: string) => {
    try {
      const effectiveType =
        overrideType ||
        (reportDomain === 'member_services'
          ? 'member_services'
          : reportDomain === 'dormitel_apps'
            ? 'dormitel_bookings'
            : reportType);
      const qs = new URLSearchParams({ format, reportType: effectiveType });
      if (departmentId) qs.set('departmentId', departmentId);
      const { blob, filename } = await apiDownloadBlob(`/api/reports/export?${qs}`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Export failed.');
    }
  };

  const canExport = hasPermission('reports.export');

  return (
    <div className="space-y-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-3 border-b border-link-border">
        <div className="min-w-0">
          <h1 className="link-page-title">Reports &amp; Operational Analytics</h1>
          <p className="link-meta mt-1">
            Live transactional metrics across internal operations, Member Portal communications, Dormitel stays, and online applications.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0 print:hidden">
          <button type="button" onClick={() => window.print()} className={secondaryBtnClass}>
            <Printer className="w-3.5 h-3.5" />
            <span>Print</span>
          </button>
          {canExport && (
            <>
              <button type="button" onClick={() => handleExport('csv')} className={secondaryBtnClass}>
                <Download className="w-3.5 h-3.5" />
                <span>Export CSV</span>
              </button>
              <button type="button" onClick={() => handleExport('xlsx')} className={primaryBtnClass}>
                <Download className="w-3.5 h-3.5" />
                <span>Export Excel (.xlsx)</span>
              </button>
            </>
          )}
        </div>
      </header>

      {/* Unified Domain Tabs + Filter Sheet */}
      <section className="bg-link-surface border border-link-border rounded-md overflow-hidden print:hidden">
        <div className="px-4 pt-1 bg-link-surface">
          <UnderlineTabs
            ariaLabel="Report domains"
            activeTab={reportDomain}
            onChange={setReportDomain}
            tabs={[
              { id: 'operational', label: 'Internal Operations' },
              { id: 'member_services', label: 'Member Comms & Portal' },
              { id: 'dormitel_apps', label: 'Dormitel & Applications' },
            ]}
          />
        </div>
        <div className="px-4 py-3 bg-link-surface-alt grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div>
            <label className="block text-[12px] font-medium text-link-text-muted mb-1">Reporting Period</label>
            <select value={period} onChange={(e) => setPeriod(e.target.value)} className={`${inputClass} py-1.5`}>
              <option value="daily">Daily (Last 24 Hours)</option>
              <option value="weekly">Weekly (Last 7 Days)</option>
              <option value="monthly">Monthly (Last 30 Days)</option>
              <option value="quarterly">Quarterly (Last 90 Days)</option>
              <option value="annual">Annual (Last 365 Days)</option>
            </select>
          </div>
          <div>
            <label className="block text-[12px] font-medium text-link-text-muted mb-1">Department Scope</label>
            <select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className={`${inputClass} py-1.5`}>
              <option value="">All 12 Cooperative Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-[12px] font-medium text-link-text-muted mb-1">Drill-Down Module</label>
            <select value={reportType} onChange={(e) => setReportType(e.target.value)} className={`${inputClass} py-1.5`}>
              <option value="tasks">Tasks &amp; Workflows</option>
              <option value="requests">Interdepartmental Requests</option>
              <option value="projects">Projects &amp; Initiatives</option>
              <option value="research">Research Projects</option>
            </select>
          </div>
          <div>
            <label className="block text-[12px] font-medium text-link-text-muted mb-1">Status Filter (Drill-Down)</label>
            <input
              type="text"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              placeholder="e.g., completed, in_progress"
              className={`${inputClass} py-1.5`}
            />
          </div>
        </div>
      </section>

      {error && <ErrorBanner message={error} onRetry={load} />}

      {loading || !report ? (
        <LoadingRows rows={6} />
      ) : reportDomain === 'member_services' && memberReport ? (
        <div className="space-y-4">
          <MetricLedger
            ariaLabel="Member communication analytics"
            items={[
              {
                id: 'members',
                label: 'Verified / Registered Members',
                value: `${memberReport.memberCounts.verifiedMembers} / ${memberReport.memberCounts.totalRegistered}`,
                hint: `${memberReport.memberCounts.pendingVerifications} pending verification`,
              },
              {
                id: 'convs',
                label: 'Total / Unresolved Threads',
                value: `${memberReport.kpis.totalConversations} / ${memberReport.kpis.unresolvedConversations}`,
                hint: `${memberReport.kpis.newConversations} new · ${memberReport.kpis.unassignedConversations} unassigned`,
              },
              {
                id: 'first_resp',
                label: 'Avg First Staff Response',
                value: memberReport.kpis.avgFirstResponseMinutes !== null ? `${memberReport.kpis.avgFirstResponseMinutes}m` : '—',
                tone: 'accent',
                hint: 'Excludes automated notices',
              },
              {
                id: 'resolution',
                label: 'Avg Resolution Time',
                value: memberReport.kpis.avgResolutionHours !== null ? `${memberReport.kpis.avgResolutionHours}h` : '—',
                tone: memberReport.kpis.overdueConversations > 0 ? 'warning' : 'default',
                hint: `${memberReport.kpis.overdueConversations} overdue · ${memberReport.kpis.reopenedConversations} reopened`,
              },
            ]}
          />

          <SplitWorkspace
            ratio="65-35"
            primary={
              <div className="p-5 space-y-3">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <div>
                    <h2 className="link-section-title">Daily Member Conversation Volume</h2>
                    <p className="text-[12px] text-link-text-muted">
                      Opened vs. resolved threads · {memberReport.metadata.periodLabel}
                    </p>
                  </div>
                  <span className="font-mono text-[11px] text-link-text-muted tabular-nums">
                    Generated {formatDateTime(memberReport.metadata.generatedAt)}
                  </span>
                </div>
                <DailyTrendChart data={memberReport.dailyTrends} />
                <p className="text-[12px] text-link-text-muted pt-2 border-t border-link-border-subtle flex items-start gap-1.5">
                  <Info className="w-3.5 h-3.5 text-link-deep shrink-0 mt-0.5" />
                  <span>{memberReport.metadata.firstResponseRule}</span>
                </p>
              </div>
            }
            secondary={
              <div className="p-5 space-y-4">
                <div>
                  <h2 className="link-section-title">Member Satisfaction (CSAT)</h2>
                  <p className="text-[12px] text-link-text-muted mt-0.5">
                    {memberReport.csat && memberReport.csat.totalRatings > 0
                      ? `${memberReport.csat.totalRatings} rated conversation${memberReport.csat.totalRatings === 1 ? '' : 's'} in period`
                      : 'Post-resolution 1–5 star ratings'}
                  </p>
                </div>
                {memberReport.csat && memberReport.csat.totalRatings > 0 ? (
                  <div className="space-y-4">
                    <div className="flex items-baseline justify-between pb-3 border-b border-link-border">
                      <div className="flex items-baseline gap-1.5">
                        <span className="text-[28px] font-semibold text-link-text-strong font-mono tabular-nums">
                          {memberReport.csat.averageRating?.toFixed(2)}
                        </span>
                        <span className="text-[12px] text-link-text-muted">/ 5.0</span>
                      </div>
                      <div className="flex items-center gap-0.5">
                        {[1, 2, 3, 4, 5].map((s) => (
                          <Star
                            key={s}
                            className={`w-3.5 h-3.5 ${
                              s <= Math.round(memberReport.csat?.averageRating || 0)
                                ? 'fill-[#A16207] text-link-warning'
                                : 'text-[#CBD2CB]'
                            }`}
                          />
                        ))}
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      {[5, 4, 3, 2, 1].map((stars) => {
                        const count = memberReport.csat?.distribution[String(stars)] || 0;
                        const pct = memberReport.csat?.totalRatings
                          ? Math.round((count / memberReport.csat.totalRatings) * 100)
                          : 0;
                        return (
                          <div key={stars} className="flex items-center gap-2 text-[12px]">
                            <span className="w-7 font-mono text-link-text shrink-0">{stars}★</span>
                            <div className="flex-1 h-1.5 rounded bg-link-border overflow-hidden">
                              <div className="h-full bg-link-accent-bg" style={{ width: `${pct}%` }} />
                            </div>
                            <span className="w-7 text-right font-mono text-link-text-muted tabular-nums shrink-0">{count}</span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <p className="text-[12px] text-link-text-muted">
                    No post-resolution member ratings submitted for this period yet.
                  </p>
                )}
              </div>
            }
          />

          <section className="bg-link-surface border border-link-border rounded-md overflow-hidden grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-link-border">
            <div>
              <div className="px-4 py-2.5 border-b border-link-border bg-link-surface-alt">
                <h2 className="link-section-title">Inquiry Volume by Department</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-[13px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-link-border bg-link-canvas text-[12px] text-link-text-muted">
                      <th className="py-2 pl-4 pr-3 font-medium">Department</th>
                      <th className="py-2 px-3 font-medium text-right">Total</th>
                      <th className="py-2 px-3 font-medium text-right">Open</th>
                      <th className="py-2 pl-3 pr-4 font-medium text-right">Resolved</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-link-border-subtle">
                    {memberReport.volumeByDepartment.map((d) => (
                      <tr key={d.id} className="hover:bg-link-surface-hover">
                        <td className="py-2 pl-4 pr-3 font-medium text-link-text-strong">
                          {d.name} <span className="font-mono text-[12px] text-link-text-muted">({d.code})</span>
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-[12px] tabular-nums">{d.total_conversations}</td>
                        <td className="py-2 px-3 text-right font-mono text-[12px] tabular-nums text-link-warning">{d.open_conversations}</td>
                        <td className="py-2 pl-3 pr-4 text-right font-mono text-[12px] tabular-nums text-link-deep">{d.resolved_conversations}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <div className="px-4 py-2.5 border-b border-link-border bg-link-surface-alt">
                <h2 className="link-section-title">Category Distribution &amp; SLA Targets</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-[13px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-link-border bg-link-canvas text-[12px] text-link-text-muted">
                      <th className="py-2 pl-4 pr-3 font-medium">Category</th>
                      <th className="py-2 px-3 font-medium text-right">1st Resp / Res SLA</th>
                      <th className="py-2 px-3 font-medium text-right">Total</th>
                      <th className="py-2 pl-3 pr-4 font-medium text-right">Active</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-link-border-subtle">
                    {memberReport.categoryDistribution.map((c) => (
                      <tr key={c.id} className="hover:bg-link-surface-hover">
                        <td className="py-2 pl-4 pr-3 font-medium text-link-text-strong">{c.name}</td>
                        <td className="py-2 px-3 text-right font-mono text-[12px] text-link-text-muted tabular-nums">
                          {c.sla_first_response_hours}h / {c.sla_resolution_hours}h
                        </td>
                        <td className="py-2 px-3 text-right font-mono text-[12px] tabular-nums">{c.conversation_count}</td>
                        <td className="py-2 pl-3 pr-4 text-right font-mono text-[12px] tabular-nums text-link-deep">{c.active_count}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </section>
        </div>
      ) : reportDomain === 'dormitel_apps' && memberReport ? (
        <div className="space-y-4">
          <MetricLedger
            ariaLabel="Dormitel and online application metrics"
            items={[
              {
                id: 'dormitel_bookings',
                label: 'Dormitel Bookings / Nights',
                value: `${memberReport.dormitel?.kpis.totalBookings ?? 0} / ${memberReport.dormitel?.kpis.totalBookedNights ?? 0}`,
                hint: `${memberReport.dormitel?.kpis.pendingBookings ?? 0} pending · ${memberReport.dormitel?.kpis.checkedInBookings ?? 0} in-house`,
              },
              {
                id: 'dormitel_rev',
                label: 'Dormitel Paid Revenue',
                value: formatPhp(memberReport.dormitel?.kpis.paidRevenuePhp ?? 0),
                tone: 'accent',
                hint: `Projected ${formatPhp(memberReport.dormitel?.kpis.projectedRevenuePhp ?? 0)}`,
              },
              {
                id: 'service_apps',
                label: 'Online Service Applications',
                value: memberReport.applications?.serviceKpis.totalApplications ?? 0,
                hint: `${memberReport.applications?.serviceKpis.pendingReviewCount ?? 0} in review · ${memberReport.applications?.serviceKpis.approvedOrReleasedCount ?? 0} released`,
              },
              {
                id: 'member_apps',
                label: 'Membership Applications',
                value: memberReport.applications?.membershipKpis.totalApplications ?? 0,
                hint: `${memberReport.applications?.membershipKpis.approvedCount ?? 0} approved · ${memberReport.applications?.membershipKpis.pmesScheduledCount ?? 0} PMES`,
              },
            ]}
          />

          {canExport && (
            <section className="bg-link-surface border border-link-border rounded-md overflow-hidden print:hidden">
              <div className="px-4 py-2.5 border-b border-link-border bg-link-surface-alt flex flex-wrap items-center justify-between gap-2">
                <h2 className="link-section-title">Dedicated Transactional Registers</h2>
                <span className="text-[12px] text-link-text-muted">{memberReport.metadata.periodLabel}</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-link-border">
                {[
                  {
                    type: 'dormitel_bookings',
                    title: 'Dormitel Reservations Register',
                    desc: 'Booking codes, room types, stay dates, guest types, payment status, and OR numbers.',
                  },
                  {
                    type: 'service_applications',
                    title: 'Loans, Savings & Sukli Applications',
                    desc: 'Reference codes, requested amounts, co-maker counts, payout methods, and statuses.',
                  },
                  {
                    type: 'membership_applications',
                    title: 'Online Membership Applications',
                    desc: 'Prospective members, DepEd stations, branches, PMES completion, and issued IDs.',
                  },
                ].map((exp) => (
                  <div key={exp.type} className="p-4 flex flex-col justify-between gap-3">
                    <div>
                      <p className="text-[13px] font-semibold text-link-text-strong">{exp.title}</p>
                      <p className="text-[12px] text-link-text-muted mt-0.5 leading-relaxed">{exp.desc}</p>
                    </div>
                    <div className="flex items-center gap-2">
                      <button type="button" onClick={() => handleExport('csv', exp.type)} className={secondaryBtnClass}>
                        <Download className="w-3.5 h-3.5" />
                        <span>CSV</span>
                      </button>
                      <button type="button" onClick={() => handleExport('xlsx', exp.type)} className={primaryBtnClass}>
                        <Download className="w-3.5 h-3.5" />
                        <span>Excel</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          <section className="bg-link-surface border border-link-border rounded-md overflow-hidden grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-link-border">
            <div>
              <div className="px-4 py-2.5 border-b border-link-border bg-link-surface-alt">
                <h2 className="link-section-title">Dormitel Performance by Room Type</h2>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-[13px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-link-border bg-link-canvas text-[12px] text-link-text-muted">
                      <th className="py-2 pl-4 pr-3 font-medium">Room Category</th>
                      <th className="py-2 px-3 font-medium text-right">Units</th>
                      <th className="py-2 px-3 font-medium text-right">Bookings</th>
                      <th className="py-2 px-3 font-medium text-right">Nights</th>
                      <th className="py-2 pl-3 pr-4 font-medium text-right">Projected</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-link-border-subtle">
                    {(memberReport.dormitel?.byRoom || []).map((room) => (
                      <tr key={room.id} className="hover:bg-link-surface-hover">
                        <td className="py-2 pl-4 pr-3 font-medium text-link-text-strong">{room.name}</td>
                        <td className="py-2 px-3 text-right font-mono text-[12px] tabular-nums">{room.total_units}</td>
                        <td className="py-2 px-3 text-right font-mono text-[12px] tabular-nums">{room.booking_count}</td>
                        <td className="py-2 px-3 text-right font-mono text-[12px] tabular-nums">{room.room_nights}</td>
                        <td className="py-2 pl-3 pr-4 text-right font-mono text-[12px] tabular-nums text-link-deep">
                          {formatPhp(room.revenue_php)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div>
              <div className="px-4 py-2.5 border-b border-link-border bg-link-surface-alt flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="link-section-title">Online Service Applications Breakdown</h2>
                <span className="font-mono text-[11px] text-link-text-muted tabular-nums">
                  Req {formatPhp(memberReport.applications?.serviceKpis.totalRequestedAmountPhp ?? 0)} · Rel{' '}
                  {formatPhp(memberReport.applications?.serviceKpis.totalReleasedAmountPhp ?? 0)}
                </span>
              </div>
              {(memberReport.applications?.serviceByType || []).length === 0 ? (
                <div className="p-5">
                  <EmptyState
                    title="No service applications in period"
                    description="Loan, Savings Withdrawal, and Sukli Refund totals will appear here as members submit online requests."
                  />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-[13px] text-left border-collapse">
                    <thead>
                      <tr className="border-b border-link-border bg-link-canvas text-[12px] text-link-text-muted">
                        <th className="py-2 pl-4 pr-3 font-medium">Service Type</th>
                        <th className="py-2 px-3 font-medium text-right">Total</th>
                        <th className="py-2 px-3 font-medium text-right">Pending</th>
                        <th className="py-2 px-3 font-medium text-right">Released</th>
                        <th className="py-2 pl-3 pr-4 font-medium text-right">Active Volume</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-link-border-subtle">
                      {(memberReport.applications?.serviceByType || []).map((row) => (
                        <tr key={row.service_type} className="hover:bg-link-surface-hover">
                          <td className="py-2 pl-4 pr-3 font-medium text-link-text-strong capitalize">
                            {row.service_type.replace(/_/g, ' ')}
                          </td>
                          <td className="py-2 px-3 text-right font-mono text-[12px] tabular-nums">{row.total_count}</td>
                          <td className="py-2 px-3 text-right font-mono text-[12px] tabular-nums text-link-warning">
                            {row.pending_count}
                          </td>
                          <td className="py-2 px-3 text-right font-mono text-[12px] tabular-nums text-link-deep">
                            {row.released_count}
                          </td>
                          <td className="py-2 pl-3 pr-4 text-right font-mono text-[12px] tabular-nums text-link-text-strong">
                            {formatPhp(row.total_amount_php)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </section>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Narrative KPI Ledger replacing floating donut-ring cards */}
          <MetricLedger
            ariaLabel="Operational performance summary"
            items={[
              {
                id: 'task_rate',
                label: 'Task Completion Rate',
                value: `${report.kpis.taskCompletionRate}%`,
                tone: 'accent',
                hint: `${report.kpis.completedTasks} / ${report.kpis.totalTasks} tasks`,
              },
              {
                id: 'req_rate',
                label: 'Request Resolution Rate',
                value: `${report.kpis.requestResolutionRate}%`,
                hint: `${report.kpis.completedRequests} / ${report.kpis.totalRequests} requests`,
              },
              {
                id: 'overdue',
                label: 'Active Overdue Tasks',
                value: report.kpis.overdueTasks,
                tone: report.kpis.overdueTasks > 0 ? 'danger' : 'accent',
                hint: 'Past due date, non-closed',
              },
              {
                id: 'exceptions',
                label: 'Operational Exceptions',
                value: report.kpis.exceptionCount,
                tone: report.kpis.exceptionCount > 0 ? 'warning' : 'default',
                hint: 'Overdue tasks & escalations',
              },
            ]}
          />

          {/* Compact Data Lineage & Metric Formulas Strip */}
          <section className="bg-link-surface border border-link-border rounded-md overflow-hidden">
            <div className="px-4 py-2.5 border-b border-link-border bg-link-surface-alt flex flex-wrap items-center justify-between gap-2 text-[12px]">
              <span className="inline-flex items-center gap-1.5 font-medium text-link-text-strong">
                <Info className="w-3.5 h-3.5 text-link-deep shrink-0" />
                <span>Metric Definitions &amp; Data Lineage · {report.metadata.dataSource}</span>
              </span>
              <span className="font-mono text-[11px] text-link-text-muted tabular-nums">
                {report.metadata.periodLabel} · {formatDateTime(report.metadata.generatedAt)}
              </span>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-link-border-subtle">
              {report.metadata.kpiDefinitions.map((def) => (
                <div key={def.key} className="px-4 py-3">
                  <p className="text-[12px] font-semibold text-link-text-strong">{def.label}</p>
                  <p className="text-[12px] text-link-text-muted mt-0.5 leading-relaxed">{def.formula}</p>
                </div>
              ))}
            </div>
          </section>

          {/* Paired Chart + Staff Workload Companion Split */}
          <SplitWorkspace
            ratio="65-35"
            primary={
              <div className="p-5 space-y-3">
                <div>
                  <h2 className="link-section-title">Department Workload &amp; Completion Comparison</h2>
                  <p className="text-[12px] text-link-text-muted mt-0.5">
                    Live completed vs. open task load and interdepartmental request volume per unit
                  </p>
                </div>
                <DepartmentWorkloadChart
                  rows={report.departmentComparison.map((d) => ({
                    id: d.id,
                    code: d.code,
                    name: d.name,
                    completedTasks: d.completed_tasks,
                    openTasks: Math.max(0, d.total_tasks - d.completed_tasks),
                    openRequests: Math.max(0, d.incoming_requests - d.resolved_requests),
                    overdueTasks: d.overdue_tasks,
                  }))}
                />
              </div>
            }
            secondary={
              <div className="flex flex-col h-full">
                <div className="px-4 py-3 border-b border-link-border flex items-center justify-between">
                  <h2 className="link-section-title">Staff Workload Distribution</h2>
                  <span className="font-mono text-[11px] text-link-text-muted tabular-nums">
                    {report.workloadByEmployee.length}
                  </span>
                </div>
                {report.workloadByEmployee.length === 0 ? (
                  <div className="p-4">
                    <EmptyState
                      title="No active personnel in scope"
                      description="Adjust department filters to view staff workload."
                    />
                  </div>
                ) : (
                  <div className="overflow-x-auto max-h-96 overflow-y-auto">
                    <table className="w-full text-[12px] text-left border-collapse">
                      <thead>
                        <tr className="border-b border-link-border bg-link-canvas text-link-text-muted">
                          <th className="py-2 pl-4 pr-2 font-medium">Employee</th>
                          <th className="py-2 px-2 font-medium text-right">Act</th>
                          <th className="py-2 px-2 font-medium text-right">Done</th>
                          <th className="py-2 pl-2 pr-4 font-medium text-right">Late</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-link-border-subtle bg-link-surface">
                        {report.workloadByEmployee.map((w) => (
                          <tr key={w.id} className="hover:bg-link-surface-hover">
                            <td className="py-2 pl-4 pr-2">
                              <div className="font-medium text-link-text-strong">{w.full_name}</div>
                              <div className="text-[11px] text-link-text-muted">{w.department_name || 'HQ'}</div>
                            </td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums">{w.active_tasks}</td>
                            <td className="py-2 px-2 text-right font-mono tabular-nums text-link-deep">{w.completed_tasks}</td>
                            <td
                              className={`py-2 pl-2 pr-4 text-right font-mono tabular-nums ${
                                w.overdue_tasks > 0 ? 'text-link-danger font-semibold' : 'text-link-text-muted'
                              }`}
                            >
                              {w.overdue_tasks}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            }
          />

          {/* Operational Exceptions Ledger */}
          <section className="bg-link-surface border border-link-border rounded-md overflow-hidden">
            <div className="px-4 py-2.5 border-b border-link-border bg-link-surface-alt flex items-center justify-between">
              <h2 className="link-section-title">Operational Exceptions &amp; Escalations</h2>
              <span className="font-mono text-[12px] text-link-text-muted tabular-nums">
                {report.exceptions.length} item{report.exceptions.length === 1 ? '' : 's'}
              </span>
            </div>
            {report.exceptions.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  title="Zero operational exceptions"
                  description="No overdue tasks or escalated requests detected within current scope."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[13px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-link-border bg-link-canvas text-[12px] text-link-text-muted">
                      <th className="py-2 pl-4 pr-3 font-medium">Type</th>
                      <th className="py-2 px-3 font-medium">Code</th>
                      <th className="py-2 px-3 font-medium">Title</th>
                      <th className="py-2 px-3 font-medium">Department</th>
                      <th className="py-2 px-3 font-medium">Severity</th>
                      <th className="py-2 pl-3 pr-4 font-medium">Deadline</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-link-border-subtle">
                    {report.exceptions.map((ex, i) => (
                      <tr key={`${ex.code}-${i}`} className="hover:bg-link-surface-hover">
                        <td className="py-2.5 pl-4 pr-3 text-[12px] text-link-danger font-medium whitespace-nowrap">
                          {ex.exception_type}
                        </td>
                        <td className="py-2.5 px-3 font-mono text-[12px] text-link-text-muted whitespace-nowrap">{ex.code}</td>
                        <td className="py-2.5 px-3 text-link-text-strong font-medium">{ex.title}</td>
                        <td className="py-2.5 px-3 text-[12px] text-link-text whitespace-nowrap">{ex.department_name}</td>
                        <td className="py-2.5 px-3 whitespace-nowrap"><PriorityText priority={ex.severity} /></td>
                        <td className="py-2.5 pl-3 pr-4 font-mono text-[12px] text-link-text tabular-nums whitespace-nowrap">
                          {formatDate(ex.deadline)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* Drill-Down Records Table */}
          <section className="bg-link-surface border border-link-border rounded-md overflow-hidden">
            <div className="px-4 py-2.5 border-b border-link-border bg-link-surface-alt flex items-center justify-between">
              <h2 className="link-section-title">Drill-Down Records ({reportType.toUpperCase()})</h2>
              <span className="font-mono text-[12px] text-link-text-muted tabular-nums">
                {report.drilldownRows.length} row{report.drilldownRows.length === 1 ? '' : 's'}
              </span>
            </div>
            {report.drilldownRows.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  title="No records match these filters"
                  description="Try expanding the reporting period or clearing the status filter."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-[13px] text-left border-collapse">
                  <thead>
                    <tr className="border-b border-link-border bg-link-canvas text-[12px] text-link-text-muted">
                      {Object.keys(report.drilldownRows[0]).map((col, idx) => (
                        <th
                          key={col}
                          className={`py-2 font-medium capitalize ${idx === 0 ? 'pl-4 pr-3' : 'px-3'}`}
                        >
                          {col.replace(/_/g, ' ')}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-link-border-subtle">
                    {report.drilldownRows.map((row, idx) => (
                      <tr key={idx} className="hover:bg-link-surface-hover">
                        {Object.entries(row).map(([k, val], colIdx) => (
                          <td
                            key={k}
                            className={`py-2.5 text-link-text-strong whitespace-nowrap ${
                              colIdx === 0 ? 'pl-4 pr-3' : 'px-3'
                            }`}
                          >
                            {k === 'status' ? (
                              <StatusDot status={String(val || '')} />
                            ) : k === 'code' ? (
                              <span className="font-mono text-[12px] text-link-deep font-medium">
                                {String(val || '')}
                              </span>
                            ) : (
                              String(val ?? '—')
                            )}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
