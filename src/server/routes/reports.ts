import { Router } from 'express';
import type { AppDb } from '../db/connection.ts';
import { recordAuditLog, requireAuth, requirePermission, type AuthenticatedUser } from '../middleware/auth.ts';
import { asyncHandler, HttpError } from '../middleware/errorHandler.ts';
import {
  canExportOrgWideOperationalRecords,
  canManageDormitel,
  canStaffAccessMembershipApps,
  canViewOrgWideReports,
  getAllowedServiceTypesForStaff,
  getUserDepartmentIds,
  isExecutiveOnlyReportViewer,
} from '../security/rbac.ts';
import { exportRowsToCsv, exportRowsToXlsxBuffer } from '../security/spreadsheet.ts';

function resolveAuthorizedDepartmentScope(
  user: AuthenticatedUser,
  rawDepartmentId: unknown,
  allowOrgWide: boolean = canViewOrgWideReports(user)
): number | null {
  const requested = rawDepartmentId ? Number(rawDepartmentId) : null;
  if (requested !== null && (!Number.isInteger(requested) || requested <= 0)) {
    throw new HttpError(400, 'Invalid departmentId filter.', 'VALIDATION_ERROR');
  }
  if (allowOrgWide) {
    return requested;
  }
  const userDepts = getUserDepartmentIds(user);
  if (userDepts.length === 0) {
    throw new HttpError(403, 'Your account is not assigned to a department for scoped reporting.', 'FORBIDDEN');
  }
  if (requested !== null && !userDepts.includes(requested)) {
    throw new HttpError(403, 'You are only authorized to access reports for your own department.', 'FORBIDDEN');
  }
  return requested ?? userDepts[0];
}

function getPeriodCutoff(period: string): { label: string; sqlModifier: string } {
  switch (period) {
    case 'daily':
      return { label: 'Last 24 Hours (Daily)', sqlModifier: '-1 day' };
    case 'weekly':
      return { label: 'Last 7 Days (Weekly)', sqlModifier: '-7 days' };
    case 'quarterly':
      return { label: 'Last 90 Days (Quarterly)', sqlModifier: '-90 days' };
    case 'annual':
      return { label: 'Last 365 Days (Annual)', sqlModifier: '-365 days' };
    case 'monthly':
    default:
      return { label: 'Last 30 Days (Monthly)', sqlModifier: '-30 days' };
  }
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function resolveReportDateFilter(query: Record<string, unknown>, defaultToPeriod = true): {
  period: string;
  periodLabel: string;
  dateFrom: string | null;
  dateTo: string | null;
  buildSql: (columnExpr: string) => { clause: string; params: string[] };
} {
  const rawFrom = typeof query.dateFrom === 'string' && query.dateFrom.trim() ? query.dateFrom.trim() : null;
  const rawTo = typeof query.dateTo === 'string' && query.dateTo.trim() ? query.dateTo.trim() : null;
  const rawPeriod = typeof query.period === 'string' && query.period.trim() ? query.period.trim() : null;

  if (rawFrom && !ISO_DATE_RE.test(rawFrom)) {
    throw new HttpError(400, 'dateFrom must be formatted as YYYY-MM-DD.', 'VALIDATION_ERROR');
  }
  if (rawTo && !ISO_DATE_RE.test(rawTo)) {
    throw new HttpError(400, 'dateTo must be formatted as YYYY-MM-DD.', 'VALIDATION_ERROR');
  }
  if (rawFrom && rawTo && rawFrom > rawTo) {
    throw new HttpError(400, 'dateFrom cannot be later than dateTo.', 'VALIDATION_ERROR');
  }

  if (rawFrom || rawTo) {
    const label = rawFrom && rawTo ? `${rawFrom} to ${rawTo}` : rawFrom ? `From ${rawFrom}` : `Up to ${rawTo}`;
    return {
      period: 'custom',
      periodLabel: label,
      dateFrom: rawFrom,
      dateTo: rawTo,
      buildSql: (columnExpr: string) => {
        const clauses: string[] = [];
        const params: string[] = [];
        if (rawFrom) {
          clauses.push(`${columnExpr} >= ?`);
          params.push(`${rawFrom} 00:00:00`);
        }
        if (rawTo) {
          clauses.push(`${columnExpr} <= ?`);
          params.push(`${rawTo} 23:59:59`);
        }
        return { clause: clauses.join(' AND '), params };
      },
    };
  }

  if (!rawPeriod && !defaultToPeriod) {
    return {
      period: 'all',
      periodLabel: 'All Time',
      dateFrom: null,
      dateTo: null,
      buildSql: () => ({ clause: '1 = 1', params: [] }),
    };
  }

  const period = rawPeriod || 'monthly';
  if (period === 'all') {
    return {
      period: 'all',
      periodLabel: 'All Time',
      dateFrom: null,
      dateTo: null,
      buildSql: () => ({ clause: '1 = 1', params: [] }),
    };
  }

  const { label, sqlModifier } = getPeriodCutoff(period);
  return {
    period,
    periodLabel: label,
    dateFrom: null,
    dateTo: null,
    buildSql: (columnExpr: string) => ({
      clause: `${columnExpr} >= datetime('now', ?)`,
      params: [sqlModifier],
    }),
  };
}

export function createReportsRouter(db: AppDb): Router {
  const router = Router();
  router.use(requireAuth(db));

  router.get(
    '/summary',
    requirePermission('reports.read'),
    asyncHandler((req, res) => {
      const dateFilter = resolveReportDateFilter(req.query as Record<string, unknown>, true);
      const { period, periodLabel, dateFrom, dateTo } = dateFilter;
      const departmentId = resolveAuthorizedDepartmentScope(req.user!, req.query.departmentId);
      const statusFilter = req.query.status ? String(req.query.status) : null;

      const deptWhere = departmentId ? 'AND department_id = ?' : '';
      const deptParams = departmentId ? [departmentId] : [];
      const taskDate = dateFilter.buildSql('created_at');
      const taskAliasDate = dateFilter.buildSql('t.created_at');
      const reqDate = dateFilter.buildSql('created_at');
      const reqAliasDate = dateFilter.buildSql('r.created_at');

      const totalTasks = (
        db
          .prepare(`SELECT COUNT(*) as c FROM tasks WHERE deleted_at IS NULL AND ${taskDate.clause} ${deptWhere}`)
          .get(...taskDate.params, ...deptParams) as { c: number }
      ).c;

      const completedTasks = (
        db
          .prepare(`SELECT COUNT(*) as c FROM tasks WHERE deleted_at IS NULL AND status = 'completed' AND ${taskDate.clause} ${deptWhere}`)
          .get(...taskDate.params, ...deptParams) as { c: number }
      ).c;

      const overdueTasks = (
        db
          .prepare(`SELECT COUNT(*) as c FROM tasks WHERE deleted_at IS NULL AND ${taskDate.clause} AND due_date < datetime('now') AND status NOT IN ('completed', 'cancelled') ${deptWhere}`)
          .get(...taskDate.params, ...deptParams) as { c: number }
      ).c;

      const reqDeptWhere = departmentId ? 'AND (originating_department_id = ? OR receiving_department_id = ?)' : '';
      const reqDeptParams = departmentId ? [departmentId, departmentId] : [];
      const totalRequests = (
        db
          .prepare(`SELECT COUNT(*) as c FROM requests WHERE ${reqDate.clause} ${reqDeptWhere}`)
          .get(...reqDate.params, ...reqDeptParams) as { c: number }
      ).c;

      const completedRequests = (
        db
          .prepare(`SELECT COUNT(*) as c FROM requests WHERE status IN ('completed', 'closed') AND ${reqDate.clause} ${reqDeptWhere}`)
          .get(...reqDate.params, ...reqDeptParams) as { c: number }
      ).c;

      const departmentComparison = db
        .prepare(
          `SELECT d.id, d.code, d.name,
                  (SELECT COUNT(*) FROM users u WHERE u.primary_department_id = d.id AND u.status = 'active') as active_staff,
                  (SELECT COUNT(*) FROM tasks t WHERE t.department_id = d.id AND t.deleted_at IS NULL AND ${taskAliasDate.clause}) as total_tasks,
                  (SELECT COUNT(*) FROM tasks t WHERE t.department_id = d.id AND t.deleted_at IS NULL AND t.status = 'completed' AND ${taskAliasDate.clause}) as completed_tasks,
                  (SELECT COUNT(*) FROM tasks t WHERE t.department_id = d.id AND t.deleted_at IS NULL AND ${taskAliasDate.clause} AND t.due_date < datetime('now') AND t.status NOT IN ('completed', 'cancelled')) as overdue_tasks,
                  (SELECT COUNT(*) FROM requests r WHERE r.receiving_department_id = d.id AND ${reqAliasDate.clause}) as incoming_requests,
                  (SELECT COUNT(*) FROM requests r WHERE r.receiving_department_id = d.id AND r.status IN ('completed', 'closed') AND ${reqAliasDate.clause}) as resolved_requests
           FROM departments d
           ${departmentId ? 'WHERE d.id = ?' : ''}
           ORDER BY d.id ASC`
        )
        .all(
          ...taskAliasDate.params,
          ...taskAliasDate.params,
          ...taskAliasDate.params,
          ...reqAliasDate.params,
          ...reqAliasDate.params,
          ...(departmentId ? [departmentId] : [])
        );

      const u = req.user!;
      const canReadOrgWideRows = canExportOrgWideOperationalRecords(u);
      const isExecOnly = isExecutiveOnlyReportViewer(u);
      const userDepts = getUserDepartmentIds(u);
      const rowScopedDeptId = canReadOrgWideRows
        ? departmentId
        : departmentId !== null && !userDepts.includes(departmentId)
          ? -1
          : (departmentId ?? userDepts[0] ?? -1);
      const rowDeptWhere = rowScopedDeptId !== null ? 'AND department_id = ?' : '';
      const rowDeptParams = rowScopedDeptId !== null ? [rowScopedDeptId] : [];
      const rowReqDeptWhere =
        rowScopedDeptId !== null ? 'AND (originating_department_id = ? OR receiving_department_id = ?)' : '';
      const rowReqDeptParams = rowScopedDeptId !== null ? [rowScopedDeptId, rowScopedDeptId] : [];

      // Executive-only viewers (dashboard.executive without org-wide operational/audit authority)
      // receive consolidated aggregate KPIs & departmentComparison ONLY — never individual
      // employee identities, employee-level workload rows, or operational row details.
      const workloadByEmployee = isExecOnly
        ? []
        : db
            .prepare(
              `SELECT u.id, u.employee_code, u.full_name, d.name as department_name,
                      (SELECT COUNT(*) FROM tasks t WHERE t.assignee_id = u.id AND t.deleted_at IS NULL AND ${taskAliasDate.clause} AND t.status NOT IN ('completed', 'cancelled')) as active_tasks,
                      (SELECT COUNT(*) FROM tasks t WHERE t.assignee_id = u.id AND t.deleted_at IS NULL AND ${taskAliasDate.clause} AND t.status = 'completed') as completed_tasks,
                      (SELECT COUNT(*) FROM tasks t WHERE t.assignee_id = u.id AND t.deleted_at IS NULL AND ${taskAliasDate.clause} AND t.due_date < datetime('now') AND t.status NOT IN ('completed', 'cancelled')) as overdue_tasks
               FROM users u
               LEFT JOIN departments d ON d.id = u.primary_department_id
               WHERE u.status = 'active' ${rowScopedDeptId !== null ? 'AND u.primary_department_id = ?' : ''}
               ORDER BY active_tasks DESC, u.full_name ASC`
            )
            .all(
              ...taskAliasDate.params,
              ...taskAliasDate.params,
              ...taskAliasDate.params,
              ...(rowScopedDeptId !== null ? [rowScopedDeptId] : [])
            );

      const exceptions = isExecOnly
        ? []
        : db
            .prepare(
              `SELECT 'Overdue Task' as exception_type, t.task_code as code, t.title, d.name as department_name, t.due_date as deadline, t.priority as severity
               FROM tasks t
               JOIN departments d ON d.id = t.department_id
               WHERE t.deleted_at IS NULL AND ${taskAliasDate.clause} AND t.due_date < datetime('now') AND t.status NOT IN ('completed', 'cancelled') ${rowScopedDeptId !== null ? 'AND t.department_id = ?' : ''}
               UNION ALL
               SELECT 'Escalated Request' as exception_type, r.request_code as code, r.title, d.name as department_name, r.deadline, r.priority as severity
               FROM requests r
               JOIN departments d ON d.id = r.receiving_department_id
               WHERE r.status = 'escalated' AND ${reqAliasDate.clause} ${rowScopedDeptId !== null ? 'AND r.receiving_department_id = ?' : ''}
               ORDER BY deadline ASC`
            )
            .all(
              ...taskAliasDate.params,
              ...(rowScopedDeptId !== null ? [rowScopedDeptId] : []),
              ...reqAliasDate.params,
              ...(rowScopedDeptId !== null ? [rowScopedDeptId] : [])
            );

      // Drill-down list based on report type (strictly suppressed for executive-only viewers
      // and scoped to authorized operational department for non-elevated staff)
      const reportType = String(req.query.reportType || 'tasks');
      let drilldownRows: unknown[] = [];
      if (!isExecOnly) {
        if (reportType === 'requests') {
          drilldownRows = db
            .prepare(
              `SELECT r.request_code as code, r.title, r.category, r.priority, r.status, r.created_at, r.deadline,
                      od.name as originating_department, rd.name as receiving_department
               FROM requests r
               JOIN departments od ON od.id = r.originating_department_id
               JOIN departments rd ON rd.id = r.receiving_department_id
               WHERE ${reqAliasDate.clause} ${rowReqDeptWhere} ${statusFilter ? 'AND r.status = ?' : ''}
               ORDER BY r.created_at DESC LIMIT 100`
            )
            .all(...reqAliasDate.params, ...rowReqDeptParams, ...(statusFilter ? [statusFilter] : []));
        } else if (reportType === 'projects') {
          const projDate = dateFilter.buildSql('p.created_at');
          drilldownRows = db
            .prepare(
              `SELECT p.project_code as code, p.title, p.status, p.start_date, p.target_end_date, d.name as department_name, u.full_name as manager_name
               FROM projects p
               JOIN departments d ON d.id = p.department_id
               JOIN users u ON u.id = p.project_manager_id
               WHERE ${projDate.clause} ${rowScopedDeptId !== null ? 'AND p.department_id = ?' : ''} ${statusFilter ? 'AND p.status = ?' : ''}
               ORDER BY p.created_at DESC LIMIT 100`
            )
            .all(...projDate.params, ...(rowScopedDeptId !== null ? [rowScopedDeptId] : []), ...(statusFilter ? [statusFilter] : []));
        } else if (reportType === 'research') {
          const researchDate = dateFilter.buildSql('rp.created_at');
          drilldownRows = db
            .prepare(
              `SELECT rp.project_code as code, rp.title, rp.category, rp.status, d.name as department_name, u.full_name as lead_researcher
               FROM research_projects rp
               JOIN departments d ON d.id = rp.department_id
               JOIN users u ON u.id = rp.lead_researcher_id
               WHERE ${researchDate.clause} ${rowScopedDeptId !== null ? 'AND rp.department_id = ?' : ''} ${statusFilter ? 'AND rp.status = ?' : ''}
               ORDER BY rp.created_at DESC LIMIT 100`
            )
            .all(...researchDate.params, ...(rowScopedDeptId !== null ? [rowScopedDeptId] : []), ...(statusFilter ? [statusFilter] : []));
        } else {
          drilldownRows = db
            .prepare(
              `SELECT t.task_code as code, t.title, t.status, t.priority, t.due_date, d.name as department_name, a.full_name as assignee_name
               FROM tasks t
               JOIN departments d ON d.id = t.department_id
               LEFT JOIN users a ON a.id = t.assignee_id
               WHERE t.deleted_at IS NULL AND ${taskAliasDate.clause} ${rowDeptWhere} ${statusFilter ? 'AND t.status = ?' : ''}
               ORDER BY t.created_at DESC LIMIT 100`
            )
            .all(...taskAliasDate.params, ...rowDeptParams, ...(statusFilter ? [statusFilter] : []));
        }
      }

      const aggregateEscalatedRequests = isExecOnly
        ? (
            db
              .prepare(
                `SELECT COUNT(*) as c FROM requests WHERE status = 'escalated' AND ${reqDate.clause} ${departmentId ? 'AND receiving_department_id = ?' : ''}`
              )
              .get(...reqDate.params, ...(departmentId ? [departmentId] : [])) as { c: number }
          ).c
        : 0;
      const exceptionCount = isExecOnly ? overdueTasks + aggregateEscalatedRequests : exceptions.length;

      const taskCompletionRate = totalTasks > 0 ? Number(((completedTasks / totalTasks) * 100).toFixed(1)) : 0;
      const requestResolutionRate = totalRequests > 0 ? Number(((completedRequests / totalRequests) * 100).toFixed(1)) : 0;

      res.json({
        metadata: {
          generatedAt: new Date().toISOString(),
          period,
          periodLabel,
          dateFrom,
          dateTo,
          departmentId,
          dataSource: 'QPSTEMPC LINK Operational Relational Database (live transactional tables)',
          kpiDefinitions: [
            { key: 'taskCompletionRate', label: 'Task Completion Rate', formula: '(Completed Tasks in Period / Total Tasks Created in Period) × 100' },
            { key: 'requestResolutionRate', label: 'Request Resolution Rate', formula: '(Completed or Closed Requests in Period / Total Requests Created in Period) × 100' },
            { key: 'overdueTasks', label: 'Overdue Tasks in Period', formula: 'Count of non-completed, non-cancelled tasks created in selected period with due_date < current UTC timestamp' },
          ],
        },
        kpis: {
          totalTasks,
          completedTasks,
          overdueTasks,
          taskCompletionRate,
          totalRequests,
          completedRequests,
          requestResolutionRate,
          exceptionCount,
        },
        departmentComparison,
        workloadByEmployee,
        exceptions,
        drilldownRows,
      });
    })
  );

  router.get(
    '/member-services',
    requirePermission('reports.read'),
    asyncHandler((req, res) => {
      const u = req.user!;
      const period = String(req.query.period || 'monthly');
      const departmentId = resolveAuthorizedDepartmentScope(u, req.query.departmentId);
      const { label: periodLabel, sqlModifier } = getPeriodCutoff(period);
      const isOrgWide = canViewOrgWideReports(u);
      const canSeeDormitelReport = isOrgWide || canManageDormitel(u);
      const canSeeMembershipReport = isOrgWide || canStaffAccessMembershipApps(u);
      const allowedServiceTypes = isOrgWide ? null : getAllowedServiceTypesForStaff(u);

      const deptWhere = departmentId ? 'AND c.assigned_department_id = ?' : '';
      const deptParams = departmentId ? [departmentId] : [];

      const memberCounts = canSeeMembershipReport
        ? (db
            .prepare(
              `SELECT
                 COUNT(*) as totalRegistered,
                 SUM(CASE WHEN account_status = 'verified_member' THEN 1 ELSE 0 END) as verifiedMembers,
                 SUM(CASE WHEN account_status = 'verification_pending' THEN 1 ELSE 0 END) as pendingVerifications,
                 SUM(CASE WHEN account_status IN ('suspended', 'restricted') THEN 1 ELSE 0 END) as restrictedOrSuspended
               FROM member_accounts`
            )
            .get() as {
            totalRegistered: number;
            verifiedMembers: number;
            pendingVerifications: number;
            restrictedOrSuspended: number;
          })
        : {
            totalRegistered: 0,
            verifiedMembers: 0,
            pendingVerifications: 0,
            restrictedOrSuspended: 0,
          };

      const convMetrics = db
        .prepare(
          `SELECT
             COUNT(*) as totalConversations,
             SUM(CASE WHEN c.status = 'new' THEN 1 ELSE 0 END) as newConversations,
             SUM(CASE WHEN c.assigned_employee_id IS NULL AND c.status NOT IN ('resolved', 'closed') THEN 1 ELSE 0 END) as unassignedConversations,
             SUM(CASE WHEN c.status NOT IN ('resolved', 'closed') THEN 1 ELSE 0 END) as unresolvedConversations,
             SUM(CASE WHEN c.reopen_count > 0 THEN 1 ELSE 0 END) as reopenedConversations,
             SUM(CASE WHEN c.status NOT IN ('resolved', 'closed')
                       AND datetime(c.created_at, '+' || cat.sla_resolution_hours || ' hours') < datetime('now')
                 THEN 1 ELSE 0 END) as overdueConversations,
             AVG(CASE WHEN c.first_staff_response_at IS NOT NULL
                 THEN (julianday(c.first_staff_response_at) - julianday(c.created_at)) * 1440.0
                 ELSE NULL END) as avgFirstResponseMinutes,
             AVG(CASE WHEN c.resolved_at IS NOT NULL
                 THEN (julianday(c.resolved_at) - julianday(c.created_at)) * 24.0
                 ELSE NULL END) as avgResolutionHours
           FROM member_conversations c
           JOIN portal_inquiry_categories cat ON cat.id = c.category_id
           WHERE c.created_at >= datetime('now', ?) ${deptWhere}`
        )
        .get(sqlModifier, ...deptParams) as {
        totalConversations: number;
        newConversations: number;
        unassignedConversations: number;
        unresolvedConversations: number;
        reopenedConversations: number;
        overdueConversations: number;
        avgFirstResponseMinutes: number | null;
        avgResolutionHours: number | null;
      };

      const volumeByDepartment = db
        .prepare(
          `SELECT d.id, d.code, d.name,
                  COUNT(c.id) as total_conversations,
                  SUM(CASE WHEN c.status NOT IN ('resolved', 'closed') THEN 1 ELSE 0 END) as open_conversations,
                  SUM(CASE WHEN c.status IN ('resolved', 'closed') THEN 1 ELSE 0 END) as resolved_conversations
           FROM departments d
           LEFT JOIN member_conversations c ON c.assigned_department_id = d.id AND c.created_at >= datetime('now', ?)
           ${departmentId ? 'WHERE d.id = ?' : ''}
           GROUP BY d.id
           ORDER BY total_conversations DESC, d.id ASC`
        )
        .all(sqlModifier, ...deptParams);

      const categoryDistribution = db
        .prepare(
          `SELECT cat.id, cat.name, cat.slug, cat.sla_first_response_hours, cat.sla_resolution_hours,
                  COUNT(c.id) as conversation_count,
                  SUM(CASE WHEN c.status NOT IN ('resolved', 'closed') THEN 1 ELSE 0 END) as active_count
           FROM portal_inquiry_categories cat
           LEFT JOIN member_conversations c ON c.category_id = cat.id AND c.created_at >= datetime('now', ?) ${deptWhere}
           GROUP BY cat.id
           ORDER BY cat.sort_order ASC`
        )
        .all(sqlModifier, ...deptParams);

      const dailyTrends = db
        .prepare(
          `SELECT substr(c.created_at, 1, 10) as day,
                  COUNT(*) as opened,
                  SUM(CASE WHEN c.status IN ('resolved', 'closed') THEN 1 ELSE 0 END) as resolved
           FROM member_conversations c
           WHERE c.created_at >= datetime('now', '-14 days') ${deptWhere}
           GROUP BY substr(c.created_at, 1, 10)
           ORDER BY day ASC`
        )
        .all(...deptParams);

      const csatRow = db
        .prepare(
          `SELECT
             COUNT(r.conversation_id) as totalRatings,
             AVG(r.rating) as avgRating,
             SUM(CASE WHEN r.rating = 5 THEN 1 ELSE 0 END) as star5,
             SUM(CASE WHEN r.rating = 4 THEN 1 ELSE 0 END) as star4,
             SUM(CASE WHEN r.rating = 3 THEN 1 ELSE 0 END) as star3,
             SUM(CASE WHEN r.rating = 2 THEN 1 ELSE 0 END) as star2,
             SUM(CASE WHEN r.rating = 1 THEN 1 ELSE 0 END) as star1
           FROM conversation_ratings r
           JOIN member_conversations c ON c.id = r.conversation_id
           WHERE r.created_at >= datetime('now', ?) ${deptWhere}`
        )
        .get(sqlModifier, ...deptParams) as {
        totalRatings: number;
        avgRating: number | null;
        star5: number | null;
        star4: number | null;
        star3: number | null;
        star2: number | null;
        star1: number | null;
      };

      // Dormitel Bookings & Occupancy / Revenue Analytics (period-scoped & module-authorized)
      const dormitelKpisRow = canSeeDormitelReport
        ? (db
            .prepare(
              `SELECT
                 COUNT(*) as totalBookings,
                 SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) as pendingBookings,
                 SUM(CASE WHEN status = 'confirmed' THEN 1 ELSE 0 END) as confirmedBookings,
                 SUM(CASE WHEN status = 'checked_in' THEN 1 ELSE 0 END) as checkedInBookings,
                 SUM(CASE WHEN status = 'checked_out' THEN 1 ELSE 0 END) as checkedOutBookings,
                 SUM(CASE WHEN status IN ('cancelled', 'declined') THEN 1 ELSE 0 END) as cancelledOrDeclinedBookings,
                 COALESCE(SUM(CASE WHEN status IN ('confirmed', 'checked_in', 'checked_out') THEN nights * rooms_requested ELSE 0 END), 0) as totalBookedNights,
                 COALESCE(SUM(CASE WHEN payment_status = 'paid' AND status NOT IN ('cancelled', 'declined') THEN estimated_total_php ELSE 0 END), 0) as paidRevenuePhp,
                 COALESCE(SUM(CASE WHEN status IN ('confirmed', 'checked_in', 'checked_out') THEN estimated_total_php ELSE 0 END), 0) as projectedRevenuePhp
               FROM dormitel_bookings
               WHERE created_at >= datetime('now', ?)`
            )
            .get(sqlModifier) as {
            totalBookings: number | null;
            pendingBookings: number | null;
            confirmedBookings: number | null;
            checkedInBookings: number | null;
            checkedOutBookings: number | null;
            cancelledOrDeclinedBookings: number | null;
            totalBookedNights: number | null;
            paidRevenuePhp: number | null;
            projectedRevenuePhp: number | null;
          })
        : null;

      const dormitelByRoom = canSeeDormitelReport
        ? db
            .prepare(
              `SELECT r.id, r.name, r.room_category, r.total_units, r.member_rate_php, r.guest_rate_php,
                      COUNT(b.id) as booking_count,
                      COALESCE(SUM(CASE WHEN b.status IN ('confirmed', 'checked_in', 'checked_out') THEN b.nights * b.rooms_requested ELSE 0 END), 0) as room_nights,
                      COALESCE(SUM(CASE WHEN b.status IN ('confirmed', 'checked_in', 'checked_out') THEN b.estimated_total_php ELSE 0 END), 0) as revenue_php
               FROM dormitel_rooms r
               LEFT JOIN dormitel_bookings b ON b.room_id = r.id AND b.created_at >= datetime('now', ?)
               GROUP BY r.id
               ORDER BY r.sort_order ASC, r.id ASC`
            )
            .all(sqlModifier)
        : [];

      // Online Member Service Applications (Loans, Savings Withdrawals, Sukli Refunds)
      const appDeptWhere = departmentId ? 'AND a.department_id = ?' : '';
      const appDeptParams: Array<string | number> = departmentId ? [departmentId] : [];
      const appTypeClause =
        allowedServiceTypes !== null
          ? allowedServiceTypes.length > 0
            ? `AND a.service_type IN (${allowedServiceTypes.map(() => '?').join(', ')})`
            : 'AND 1 = 0'
          : '';
      const appTypeParams = allowedServiceTypes !== null ? allowedServiceTypes : [];

      const serviceAppKpisRow = db
        .prepare(
          `SELECT
             COUNT(*) as totalApplications,
             SUM(CASE WHEN a.service_type = 'loan' THEN 1 ELSE 0 END) as loanCount,
             SUM(CASE WHEN a.service_type = 'savings_withdrawal' THEN 1 ELSE 0 END) as withdrawalCount,
             SUM(CASE WHEN a.service_type = 'sukli_refund' THEN 1 ELSE 0 END) as sukliCount,
             SUM(CASE WHEN a.status = 'awaiting_comakers' THEN 1 ELSE 0 END) as awaitingComakersCount,
             SUM(CASE WHEN a.status IN ('submitted', 'under_review', 'needs_documents') THEN 1 ELSE 0 END) as pendingReviewCount,
             SUM(CASE WHEN a.status IN ('approved', 'for_release', 'released') THEN 1 ELSE 0 END) as approvedOrReleasedCount,
             COALESCE(SUM(CASE WHEN a.status NOT IN ('declined', 'cancelled') THEN a.requested_amount ELSE 0 END), 0) as totalRequestedAmountPhp,
             COALESCE(SUM(CASE WHEN a.status = 'released' THEN a.requested_amount ELSE 0 END), 0) as totalReleasedAmountPhp
           FROM member_service_applications a
           WHERE a.created_at >= datetime('now', ?) ${appDeptWhere} ${appTypeClause}`
        )
        .get(sqlModifier, ...appDeptParams, ...appTypeParams) as {
        totalApplications: number | null;
        loanCount: number | null;
        withdrawalCount: number | null;
        sukliCount: number | null;
        awaitingComakersCount: number | null;
        pendingReviewCount: number | null;
        approvedOrReleasedCount: number | null;
        totalRequestedAmountPhp: number | null;
        totalReleasedAmountPhp: number | null;
      };

      const serviceAppByType = db
        .prepare(
          `SELECT a.service_type,
                  COUNT(*) as total_count,
                  SUM(CASE WHEN a.status IN ('awaiting_comakers', 'submitted', 'under_review', 'needs_documents') THEN 1 ELSE 0 END) as pending_count,
                  SUM(CASE WHEN a.status IN ('approved', 'for_release') THEN 1 ELSE 0 END) as approved_count,
                  SUM(CASE WHEN a.status = 'released' THEN 1 ELSE 0 END) as released_count,
                  SUM(CASE WHEN a.status IN ('declined', 'cancelled') THEN 1 ELSE 0 END) as declined_count,
                  COALESCE(SUM(CASE WHEN a.status NOT IN ('declined', 'cancelled') THEN a.requested_amount ELSE 0 END), 0) as total_amount_php
           FROM member_service_applications a
           WHERE a.created_at >= datetime('now', ?) ${appDeptWhere} ${appTypeClause}
           GROUP BY a.service_type
           ORDER BY total_count DESC`
        )
        .all(sqlModifier, ...appDeptParams, ...appTypeParams);

      // Online Public Membership Applications (module-authorized)
      const membershipAppKpisRow = canSeeMembershipReport
        ? (db
            .prepare(
              `SELECT
                 COUNT(*) as totalApplications,
                 SUM(CASE WHEN status IN ('submitted', 'under_review', 'needs_documents') THEN 1 ELSE 0 END) as pendingCount,
                 SUM(CASE WHEN status = 'pmes_scheduled' THEN 1 ELSE 0 END) as pmesScheduledCount,
                 SUM(CASE WHEN status = 'approved' THEN 1 ELSE 0 END) as approvedCount,
                 SUM(CASE WHEN status = 'declined' THEN 1 ELSE 0 END) as declinedCount
               FROM membership_applications
               WHERE created_at >= datetime('now', ?)`
            )
            .get(sqlModifier) as {
            totalApplications: number | null;
            pendingCount: number | null;
            pmesScheduledCount: number | null;
            approvedCount: number | null;
            declinedCount: number | null;
          })
        : null;

      res.json({
        metadata: {
          generatedAt: new Date().toISOString(),
          period,
          periodLabel,
          departmentId,
          firstResponseRule:
            'Calculated exclusively from real authorized staff public reply timestamps (automated acknowledgement notices excluded).',
        },
        memberCounts,
        kpis: {
          totalConversations: convMetrics.totalConversations || 0,
          newConversations: convMetrics.newConversations || 0,
          unassignedConversations: convMetrics.unassignedConversations || 0,
          unresolvedConversations: convMetrics.unresolvedConversations || 0,
          overdueConversations: convMetrics.overdueConversations || 0,
          reopenedConversations: convMetrics.reopenedConversations || 0,
          avgFirstResponseMinutes:
            convMetrics.avgFirstResponseMinutes !== null
              ? Number(convMetrics.avgFirstResponseMinutes.toFixed(1))
              : null,
          avgResolutionHours:
            convMetrics.avgResolutionHours !== null
              ? Number(convMetrics.avgResolutionHours.toFixed(1))
              : null,
        },
        csat: {
          averageRating: csatRow.avgRating !== null ? Number(csatRow.avgRating.toFixed(2)) : null,
          totalRatings: csatRow.totalRatings || 0,
          distribution: {
            5: csatRow.star5 || 0,
            4: csatRow.star4 || 0,
            3: csatRow.star3 || 0,
            2: csatRow.star2 || 0,
            1: csatRow.star1 || 0,
          },
        },
        volumeByDepartment,
        categoryDistribution,
        dailyTrends,
        dormitel: {
          kpis: {
            totalBookings: Number(dormitelKpisRow?.totalBookings || 0),
            pendingBookings: Number(dormitelKpisRow?.pendingBookings || 0),
            confirmedBookings: Number(dormitelKpisRow?.confirmedBookings || 0),
            checkedInBookings: Number(dormitelKpisRow?.checkedInBookings || 0),
            checkedOutBookings: Number(dormitelKpisRow?.checkedOutBookings || 0),
            cancelledOrDeclinedBookings: Number(dormitelKpisRow?.cancelledOrDeclinedBookings || 0),
            totalBookedNights: Number(dormitelKpisRow?.totalBookedNights || 0),
            paidRevenuePhp: Number(dormitelKpisRow?.paidRevenuePhp || 0),
            projectedRevenuePhp: Number(dormitelKpisRow?.projectedRevenuePhp || 0),
          },
          byRoom: dormitelByRoom,
        },
        applications: {
          serviceKpis: {
            totalApplications: Number(serviceAppKpisRow?.totalApplications || 0),
            loanCount: Number(serviceAppKpisRow?.loanCount || 0),
            withdrawalCount: Number(serviceAppKpisRow?.withdrawalCount || 0),
            sukliCount: Number(serviceAppKpisRow?.sukliCount || 0),
            awaitingComakersCount: Number(serviceAppKpisRow?.awaitingComakersCount || 0),
            pendingReviewCount: Number(serviceAppKpisRow?.pendingReviewCount || 0),
            approvedOrReleasedCount: Number(serviceAppKpisRow?.approvedOrReleasedCount || 0),
            totalRequestedAmountPhp: Number(serviceAppKpisRow?.totalRequestedAmountPhp || 0),
            totalReleasedAmountPhp: Number(serviceAppKpisRow?.totalReleasedAmountPhp || 0),
          },
          serviceByType: serviceAppByType,
          membershipKpis: {
            totalApplications: Number(membershipAppKpisRow?.totalApplications || 0),
            pendingCount: Number(membershipAppKpisRow?.pendingCount || 0),
            pmesScheduledCount: Number(membershipAppKpisRow?.pmesScheduledCount || 0),
            approvedCount: Number(membershipAppKpisRow?.approvedCount || 0),
            declinedCount: Number(membershipAppKpisRow?.declinedCount || 0),
          },
        },
      });
    })
  );

  router.get(
    '/export',
    requirePermission('reports.export'),
    asyncHandler(async (req, res) => {
      const u = req.user!;
      const format = String(req.query.format || 'xlsx');
      const reportType = String(req.query.reportType || 'department_comparison');
      const dateFilter = resolveReportDateFilter(req.query as Record<string, unknown>, false);
      const isOperationalOrPiiExport = [
        'tasks',
        'requests',
        'member_services',
        'dormitel_bookings',
        'service_applications',
        'membership_applications',
      ].includes(reportType);
      const isOrgWideOperational = canExportOrgWideOperationalRecords(u);
      const departmentId = resolveAuthorizedDepartmentScope(
        u,
        req.query.departmentId,
        isOperationalOrPiiExport ? isOrgWideOperational : canViewOrgWideReports(u)
      );
      const safeReportSlug = reportType.replace(/[^a-zA-Z0-9_-]/g, '_');

      let rows: Array<Record<string, unknown>> = [];
      if (reportType === 'tasks') {
        if (!isOrgWideOperational && !u.permissions.has('tasks.read')) {
          throw new HttpError(403, 'You are not authorized to export operational task records.', 'FORBIDDEN');
        }
        const df = dateFilter.buildSql('t.created_at');
        rows = db
          .prepare(
            `SELECT t.task_code, t.title, t.status, t.priority, t.due_date, d.name as department, a.full_name as assignee, t.created_at
             FROM tasks t
             JOIN departments d ON d.id = t.department_id
             LEFT JOIN users a ON a.id = t.assignee_id
             WHERE t.deleted_at IS NULL AND ${df.clause} ${departmentId ? 'AND t.department_id = ?' : ''}
             ORDER BY t.created_at DESC`
          )
          .all(...df.params, ...(departmentId ? [departmentId] : [])) as Array<Record<string, unknown>>;
      } else if (reportType === 'requests') {
        if (!isOrgWideOperational && !u.permissions.has('requests.read')) {
          throw new HttpError(403, 'You are not authorized to export operational request records.', 'FORBIDDEN');
        }
        const df = dateFilter.buildSql('r.created_at');
        rows = db
          .prepare(
            `SELECT r.request_code, r.title, r.category, r.priority, r.status, od.name as originating_dept, rd.name as receiving_dept, r.created_at
             FROM requests r
             JOIN departments od ON od.id = r.originating_department_id
             JOIN departments rd ON rd.id = r.receiving_department_id
             WHERE ${df.clause} ${departmentId ? 'AND (r.originating_department_id = ? OR r.receiving_department_id = ?)' : ''}
             ORDER BY r.created_at DESC`
          )
          .all(...df.params, ...(departmentId ? [departmentId, departmentId] : [])) as Array<Record<string, unknown>>;
      } else if (reportType === 'member_services') {
        if (!isOrgWideOperational && !u.permissions.has('portal.inbox.read')) {
          throw new HttpError(403, 'You are not authorized to export member service conversation records.', 'FORBIDDEN');
        }
        const df = dateFilter.buildSql('c.created_at');
        rows = db
          .prepare(
            `SELECT c.conversation_code, cat.name as category, c.subject, c.status, c.priority,
                    d.name as department, u.full_name as assigned_employee,
                    m.member_code, m.full_name as member_name, m.account_status as member_status,
                    c.first_staff_response_at, c.resolved_at, c.reopen_count, c.created_at
             FROM member_conversations c
             JOIN portal_inquiry_categories cat ON cat.id = c.category_id
             JOIN departments d ON d.id = c.assigned_department_id
             LEFT JOIN users u ON u.id = c.assigned_employee_id
             JOIN member_accounts m ON m.id = c.member_id
             WHERE ${df.clause} ${departmentId ? 'AND c.assigned_department_id = ?' : ''}
             ORDER BY c.created_at DESC`
          )
          .all(...df.params, ...(departmentId ? [departmentId] : [])) as Array<Record<string, unknown>>;
      } else if (reportType === 'dormitel_bookings') {
        if (!isOrgWideOperational && !canManageDormitel(u)) {
          throw new HttpError(403, 'You are not authorized to export Dormitel booking records.', 'FORBIDDEN');
        }
        const df = dateFilter.buildSql('b.created_at');
        rows = db
          .prepare(
            `SELECT b.booking_code, r.name as room_type, b.guest_type, b.guest_name, b.mobile_number,
                    b.school_or_organization, b.check_in_date, b.check_out_date, b.nights,
                    b.rooms_requested, b.guests_count, b.rate_per_night_php, b.estimated_total_php,
                    b.status, b.payment_status, b.official_receipt_number, b.assigned_room_number,
                    b.purpose_of_stay, b.created_at
             FROM dormitel_bookings b
             JOIN dormitel_rooms r ON r.id = b.room_id
             WHERE ${df.clause}
             ORDER BY b.created_at DESC`
          )
          .all(...df.params) as Array<Record<string, unknown>>;
      } else if (reportType === 'service_applications') {
        const allowedTypes = isOrgWideOperational ? null : getAllowedServiceTypesForStaff(u);
        if (allowedTypes !== null && allowedTypes.length === 0) {
          throw new HttpError(403, 'You are not authorized to export member service application records.', 'FORBIDDEN');
        }
        const df = dateFilter.buildSql('a.created_at');
        const whereParts: string[] = [df.clause];
        const whereParams: Array<string | number> = [...df.params];
        if (departmentId) {
          whereParts.push('a.department_id = ?');
          whereParams.push(departmentId);
        }
        if (allowedTypes !== null) {
          whereParts.push(`a.service_type IN (${allowedTypes.map(() => '?').join(', ')})`);
          whereParams.push(...allowedTypes);
        }
        const whereSql = `WHERE ${whereParts.join(' AND ')}`;
        rows = db
          .prepare(
            `SELECT a.reference_code, a.service_type, a.product_name, a.requested_amount, a.term_months,
                    a.payout_method, a.required_comaker_count, a.approved_comaker_count, a.status,
                    d.name as department, m.member_code, m.full_name as member_name,
                    u.full_name as assigned_staff, a.created_at, a.updated_at
             FROM member_service_applications a
             JOIN departments d ON d.id = a.department_id
             JOIN member_accounts m ON m.id = a.member_id
             LEFT JOIN users u ON u.id = a.assigned_user_id
             ${whereSql}
             ORDER BY a.created_at DESC`
          )
          .all(...whereParams) as Array<Record<string, unknown>>;
      } else if (reportType === 'membership_applications') {
        if (!isOrgWideOperational && !canStaffAccessMembershipApps(u)) {
          throw new HttpError(403, 'You are not authorized to export membership application records.', 'FORBIDDEN');
        }
        const df = dateFilter.buildSql('created_at');
        rows = db
          .prepare(
            `SELECT reference_code, full_name, mobile_number, email, employment_type,
                    school_or_agency, preferred_branch, pmes_schedule_pref, pmes_completed,
                    status, issued_membership_number, created_at, updated_at
             FROM membership_applications
             WHERE ${df.clause}
             ORDER BY created_at DESC`
          )
          .all(...df.params) as Array<Record<string, unknown>>;
      } else {
        const taskDf = dateFilter.buildSql('t.created_at');
        const reqDf = dateFilter.buildSql('r.created_at');
        rows = db
          .prepare(
            `SELECT d.code, d.name as department,
                    (SELECT COUNT(*) FROM users u WHERE u.primary_department_id = d.id AND u.status = 'active') as active_staff,
                    (SELECT COUNT(*) FROM tasks t WHERE t.department_id = d.id AND t.deleted_at IS NULL AND ${taskDf.clause}) as total_tasks,
                    (SELECT COUNT(*) FROM tasks t WHERE t.department_id = d.id AND t.deleted_at IS NULL AND t.status = 'completed' AND ${taskDf.clause}) as completed_tasks,
                    (SELECT COUNT(*) FROM requests r WHERE r.receiving_department_id = d.id AND ${reqDf.clause}) as incoming_requests
             FROM departments d
             ${departmentId ? 'WHERE d.id = ?' : ''}
             ORDER BY d.id ASC`
          )
          .all(
            ...taskDf.params,
            ...taskDf.params,
            ...reqDf.params,
            ...(departmentId ? [departmentId] : [])
          ) as Array<Record<string, unknown>>;
      }

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'REPORT_EXPORTED',
        entityType: 'report',
        details: {
          reportType,
          format,
          period: dateFilter.period,
          dateFrom: dateFilter.dateFrom,
          dateTo: dateFilter.dateTo,
          rowCount: rows.length,
        },
        ipAddress: req.clientIp,
      });

      const exportRows = rows.length ? rows : [{ message: 'No records matching filters' }];

      if (format === 'csv') {
        const csv = exportRowsToCsv(exportRows);
        res.setHeader('Content-Type', 'text/csv; charset=utf-8');
        res.setHeader('Content-Disposition', `attachment; filename="qpstempc_${safeReportSlug}.csv"`);
        res.send(csv);
        return;
      }

      const buffer = await exportRowsToXlsxBuffer(exportRows, 'QPSTEMPC_Report');
      res.setHeader(
        'Content-Type',
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      );
      res.setHeader('Content-Disposition', `attachment; filename="qpstempc_${safeReportSlug}.xlsx"`);
      res.send(buffer);
    })
  );

  return router;
}
