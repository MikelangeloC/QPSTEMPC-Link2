import { Router } from 'express';
import { z } from 'zod';
import type { AppDb } from '../db/connection.ts';
import { recordAuditLog, requireAuth } from '../middleware/auth.ts';
import { asyncHandler } from '../middleware/errorHandler.ts';
import {
  canManageDormitel,
  canStaffAccessMembershipApps,
  getAllowedServiceTypesForStaff,
  hasExecutiveDashboardVisibility,
} from '../security/rbac.ts';

export function createDashboardRouter(db: AppDb): Router {
  const router = Router();
  router.use(requireAuth(db));

  router.get(
    '/',
    asyncHandler((req, res) => {
      const u = req.user!;
      const deptId = u.primaryDepartmentId;

      const assignedTasks = db
        .prepare(
          `SELECT t.id, t.task_code, t.title, t.status, t.priority, t.due_date, d.name as department_name
           FROM tasks t
           JOIN departments d ON d.id = t.department_id
           WHERE t.deleted_at IS NULL AND t.assignee_id = ? AND t.status NOT IN ('completed', 'cancelled')
           ORDER BY CASE WHEN t.due_date IS NULL THEN 1 ELSE 0 END, t.due_date ASC
           LIMIT 10`
        )
        .all(u.id);

      const pendingRequests = db
        .prepare(
          `SELECT r.id, r.request_code, r.title, r.priority, r.status, r.deadline,
                  od.name as originating_department, rd.name as receiving_department
           FROM requests r
           JOIN departments od ON od.id = r.originating_department_id
           JOIN departments rd ON rd.id = r.receiving_department_id
           WHERE (r.requester_id = ? OR r.assigned_to_id = ? OR r.receiving_department_id = ?)
             AND r.status NOT IN ('completed', 'closed', 'rejected')
           ORDER BY r.created_at DESC
           LIMIT 10`
        )
        .all(u.id, u.id, deptId ?? -1);

      const pendingApprovals = db
        .prepare(
          `SELECT ar.id, ar.approval_code, ar.title, ar.entity_type, ar.status, ar.deadline, ar.current_step_order,
                  u.full_name as requester_name
           FROM approval_requests ar
           JOIN users u ON u.id = ar.requester_id
           JOIN approval_route_steps s ON s.route_id = ar.route_id AND s.step_order = ar.current_step_order
           WHERE ar.status IN ('pending', 'in_review', 'escalated')
             AND ar.requester_id != ?
             AND (s.approver_role_id = ? OR s.specific_approver_id = ? OR ar.delegated_to_id = ?)
           ORDER BY ar.created_at DESC
           LIMIT 10`
        )
        .all(u.id, u.roleId, u.id, u.id);

      const unreadNotifications = db
        .prepare(
          `SELECT id, title, body, category, link_path, created_at
           FROM notifications
           WHERE user_id = ? AND is_read = 0
           ORDER BY created_at DESC LIMIT 10`
        )
        .all(u.id);

      const upcomingDeadlines = db
        .prepare(
          `SELECT id, task_code as code, title, due_date, priority, 'task' as item_type
           FROM tasks
           WHERE deleted_at IS NULL
             AND (assignee_id = ? OR department_id = ?)
             AND due_date IS NOT NULL
             AND status NOT IN ('completed', 'cancelled')
           ORDER BY due_date ASC LIMIT 8`
        )
        .all(u.id, deptId ?? -1);

      const recentActivities = db
        .prepare(
          `SELECT id, actor_email, action, entity_type, entity_id, created_at
           FROM audit_logs
           WHERE actor_id = ? OR (? = 'sys_admin' OR ? = 'management')
           ORDER BY created_at DESC LIMIT 12`
        )
        .all(u.id, u.roleCode, u.roleCode);

      const announcements = db
        .prepare(
          `SELECT a.*, u.full_name as author_name, d.name as department_name
           FROM department_announcements a
           JOIN users u ON u.id = a.author_id
           LEFT JOIN departments d ON d.id = a.department_id
           WHERE (
             a.audience = 'all'
             OR (a.audience = 'department' AND a.department_id = ?)
             OR (a.audience = 'management' AND ? IN ('sys_admin', 'management'))
           )
             AND (a.expires_at IS NULL OR a.expires_at > datetime('now'))
           ORDER BY a.is_pinned DESC, a.created_at DESC LIMIT 6`
        )
        .all(deptId ?? -1, u.roleCode);

      const recentRecords = db
        .prepare(
          `SELECT route_path, label, MAX(visited_at) as visited_at
           FROM user_recent_pages
           WHERE user_id = ?
           GROUP BY route_path, label
           ORDER BY visited_at DESC LIMIT 6`
        )
        .all(u.id);

      // Calculated real KPIs scoped by role
      const myOpenTasks = (
        db
          .prepare(
            `SELECT COUNT(*) as c FROM tasks WHERE deleted_at IS NULL AND assignee_id = ? AND status NOT IN ('completed', 'cancelled')`
          )
          .get(u.id) as { c: number }
      ).c;

      const myOverdueTasks = (
        db
          .prepare(
            `SELECT COUNT(*) as c FROM tasks WHERE deleted_at IS NULL AND assignee_id = ? AND due_date < datetime('now') AND status NOT IN ('completed', 'cancelled')`
          )
          .get(u.id) as { c: number }
      ).c;

      const deptOpenTasks = deptId
        ? (
            db
              .prepare(
                `SELECT COUNT(*) as c FROM tasks WHERE deleted_at IS NULL AND department_id = ? AND status NOT IN ('completed', 'cancelled')`
              )
              .get(deptId) as { c: number }
          ).c
        : 0;

      const deptCompleted30d = deptId
        ? (
            db
              .prepare(
                `SELECT COUNT(*) as c FROM tasks WHERE deleted_at IS NULL AND department_id = ? AND status = 'completed' AND completed_at >= datetime('now', '-30 days')`
              )
              .get(deptId) as { c: number }
          ).c
        : 0;

      const hasExecOverview = hasExecutiveDashboardVisibility(u);

      const orgStats = hasExecOverview
        ? {
            totalActiveEmployees: (db.prepare(`SELECT COUNT(*) as c FROM users WHERE status = 'active'`).get() as { c: number }).c,
            totalOpenTasks: (db.prepare(`SELECT COUNT(*) as c FROM tasks WHERE deleted_at IS NULL AND status NOT IN ('completed', 'cancelled')`).get() as { c: number }).c,
            totalOverdueTasks: (db.prepare(`SELECT COUNT(*) as c FROM tasks WHERE deleted_at IS NULL AND due_date < datetime('now') AND status NOT IN ('completed', 'cancelled')`).get() as { c: number }).c,
            openRequests: (db.prepare(`SELECT COUNT(*) as c FROM requests WHERE status NOT IN ('completed', 'closed', 'rejected')`).get() as { c: number }).c,
            activeProjects: (db.prepare(`SELECT COUNT(*) as c FROM projects WHERE status IN ('planning', 'active')`).get() as { c: number }).c,
            activeResearch: (db.prepare(`SELECT COUNT(*) as c FROM research_projects WHERE status NOT IN ('completed', 'archived')`).get() as { c: number }).c,
            pendingApprovalsCount: (db.prepare(`SELECT COUNT(*) as c FROM approval_requests WHERE status IN ('pending', 'in_review', 'escalated')`).get() as { c: number }).c,
            openInquiries: (db.prepare(`SELECT COUNT(*) as c FROM member_inquiries WHERE status NOT IN ('resolved', 'closed')`).get() as { c: number }).c,
          }
        : null;

      const departmentBreakdown = hasExecOverview
        ? db
            .prepare(
              `SELECT d.id, d.code, d.name,
                      (SELECT COUNT(*) FROM tasks t WHERE t.department_id = d.id AND t.deleted_at IS NULL AND t.status NOT IN ('completed', 'cancelled')) as open_tasks,
                      (SELECT COUNT(*) FROM tasks t WHERE t.department_id = d.id AND t.deleted_at IS NULL AND t.status = 'completed') as completed_tasks,
                      (SELECT COUNT(*) FROM requests r WHERE r.receiving_department_id = d.id AND r.status NOT IN ('completed', 'closed', 'rejected')) as open_requests
               FROM departments d
               ORDER BY d.id ASC`
            )
            .all()
        : [];

      const departmentInfo = deptId
        ? db
            .prepare(
              `SELECT d.*, h.full_name as head_name
               FROM departments d
               LEFT JOIN users h ON h.id = d.head_user_id
               WHERE d.id = ?`
            )
            .get(deptId)
        : null;

      const canViewDormitel = canManageDormitel(u);

      const pendingDormitelBookings = canViewDormitel
        ? (
            db
              .prepare(`SELECT COUNT(*) as c FROM dormitel_bookings WHERE status = 'pending'`)
              .get() as { c: number }
          ).c
        : null;

      const allowedServiceTypes: string[] = getAllowedServiceTypesForStaff(u);
      const canViewMembershipApps = canStaffAccessMembershipApps(u);

      let pendingMemberApplications: number | null = null;
      if (allowedServiceTypes.length > 0 || canViewMembershipApps) {
        let count = 0;
        if (allowedServiceTypes.length > 0) {
          const ph = allowedServiceTypes.map(() => '?').join(', ');
          count += (
            db
              .prepare(
                `SELECT COUNT(*) as c FROM member_service_applications
                 WHERE service_type IN (${ph})
                   AND status IN ('submitted', 'under_review', 'needs_documents', 'for_release')`
              )
              .get(...allowedServiceTypes) as { c: number }
          ).c;
        }
        if (canViewMembershipApps) {
          count += (
            db
              .prepare(
                `SELECT COUNT(*) as c FROM membership_applications
                 WHERE status IN ('submitted', 'under_review', 'needs_documents', 'pmes_scheduled')`
              )
              .get() as { c: number }
          ).c;
        }
        pendingMemberApplications = count;
      }

      res.json({
        roleView: u.roleCode,
        kpis: {
          myOpenTasks,
          myOverdueTasks,
          deptOpenTasks,
          deptCompleted30d,
          pendingApprovalsCount: pendingApprovals.length,
          unreadNotificationsCount: unreadNotifications.length,
          pendingDormitelBookings,
          pendingMemberApplications,
        },
        orgStats,
        departmentBreakdown,
        departmentInfo,
        assignedTasks,
        pendingRequests,
        pendingApprovals,
        unreadNotifications,
        upcomingDeadlines,
        recentActivities,
        announcements,
        recentRecords,
      });
    })
  );

  router.post(
    '/announcements',
    asyncHandler((req, res) => {
      const schema = z.object({
        title: z.string().trim().min(3).max(160),
        body: z.string().trim().min(5).max(4000),
        departmentId: z.number().int().positive().nullable().optional(),
        audience: z.enum(['all', 'department', 'management']).default('all'),
        isPinned: z.boolean().default(false),
      });
      const input = schema.parse(req.body);
      const u = req.user!;

      if (
        input.audience === 'all' &&
        !['sys_admin', 'management', 'dept_head'].includes(u.roleCode)
      ) {
        res.status(403).json({ error: 'Only Supervisors, Management, or Admins can post organization-wide announcements.' });
        return;
      }

      if (input.audience === 'management' && !['sys_admin', 'management'].includes(u.roleCode)) {
        res.status(403).json({ error: 'Only Management or Administrators can post management-only announcements.' });
        return;
      }

      let targetDepartmentId: number | null = input.departmentId ?? null;
      if (input.audience === 'department') {
        targetDepartmentId = input.departmentId ?? u.primaryDepartmentId;
        if (!targetDepartmentId) {
          res.status(400).json({ error: 'Department ID is required for department announcements.' });
          return;
        }
        if (!['sys_admin', 'management'].includes(u.roleCode) && targetDepartmentId !== u.primaryDepartmentId) {
          res.status(403).json({ error: 'You can only post department announcements to your own department.' });
          return;
        }
      }

      const info = db
        .prepare(
          `INSERT INTO department_announcements (title, body, department_id, author_id, is_pinned, audience)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(
          input.title,
          input.body,
          targetDepartmentId,
          u.id,
          input.isPinned ? 1 : 0,
          input.audience
        );

      recordAuditLog(db, {
        actorId: u.id,
        actorEmail: u.email,
        action: 'ANNOUNCEMENT_POSTED',
        entityType: 'announcement',
        entityId: Number(info.lastInsertRowid),
        ipAddress: req.clientIp,
      });

      res.status(201).json({ id: Number(info.lastInsertRowid) });
    })
  );

  return router;
}
