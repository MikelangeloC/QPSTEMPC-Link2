import { Router } from 'express';
import { z } from 'zod';
import type { AppDb } from '../db/connection.ts';
import { withTransaction } from '../db/connection.ts';
import { buildFtsMatchQuery } from '../db/fts.ts';
import { recordAuditLog, requireAuth, requirePermission } from '../middleware/auth.ts';
import { asyncHandler, HttpError } from '../middleware/errorHandler.ts';
import {
  canManageDormitel,
  canStaffAccessMembershipApps,
  getAllowedServiceTypesForStaff,
} from '../security/rbac.ts';

export function createOrgRouter(db: AppDb): Router {
  const router = Router();
  router.use(requireAuth(db));

  router.get(
    '/departments',
    requirePermission('org.view'),
    asyncHandler((req, res) => {
      const rows = db
        .prepare(
          `SELECT d.*,
                  u.full_name as head_name,
                  u.employee_code as head_employee_code,
                  pd.name as parent_department_name,
                  (SELECT COUNT(*) FROM users emp WHERE emp.primary_department_id = d.id AND emp.status = 'active') as member_count,
                  (SELECT COUNT(*) FROM tasks t WHERE t.department_id = d.id AND t.deleted_at IS NULL AND t.status NOT IN ('completed', 'cancelled')) as open_task_count,
                  (SELECT COUNT(*) FROM requests r WHERE r.receiving_department_id = d.id AND r.status NOT IN ('completed', 'closed', 'rejected')) as incoming_request_count
           FROM departments d
           LEFT JOIN users u ON u.id = d.head_user_id
           LEFT JOIN departments pd ON pd.id = d.parent_department_id
           ORDER BY d.id ASC`
        )
        .all();
      res.json({ departments: rows });
    })
  );

  router.post(
    '/departments',
    requirePermission('org.manage'),
    asyncHandler((req, res) => {
      const schema = z.object({
        code: z.string().trim().min(2).max(16).toUpperCase(),
        name: z.string().trim().min(2).max(120),
        description: z.string().trim().max(500).default(''),
        responsibilities: z.string().trim().max(1000).default(''),
        parentDepartmentId: z.number().int().positive().nullable().optional(),
        headUserId: z.number().int().positive().nullable().optional(),
      });
      const input = schema.parse(req.body);
      const info = db
        .prepare(
          `INSERT INTO departments (code, name, description, responsibilities, parent_department_id, head_user_id)
           VALUES (?, ?, ?, ?, ?, ?)`
        )
        .run(
          input.code,
          input.name,
          input.description,
          input.responsibilities,
          input.parentDepartmentId ?? null,
          input.headUserId ?? null
        );

      db.prepare(`INSERT INTO channels (name, channel_type, department_id) VALUES (?, 'department', ?)`).run(
        `${input.name} Workspace`,
        info.lastInsertRowid
      );

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'DEPARTMENT_CREATED',
        entityType: 'department',
        entityId: Number(info.lastInsertRowid),
        details: { code: input.code, name: input.name },
        ipAddress: req.clientIp,
      });

      res.status(201).json({ id: Number(info.lastInsertRowid) });
    })
  );

  router.patch(
    '/departments/:id',
    requirePermission('org.manage'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const schema = z.object({
        name: z.string().trim().min(2).max(120).optional(),
        description: z.string().trim().max(500).optional(),
        responsibilities: z.string().trim().max(1000).optional(),
        parentDepartmentId: z.number().int().positive().nullable().optional(),
        headUserId: z.number().int().positive().nullable().optional(),
        status: z.enum(['active', 'inactive']).optional(),
      });
      const input = schema.parse(req.body);

      const existing = db.prepare('SELECT id FROM departments WHERE id = ?').get(id);
      if (!existing) throw new HttpError(404, 'Department not found', 'NOT_FOUND');

      db.prepare(
        `UPDATE departments
         SET name = COALESCE(?, name),
             description = COALESCE(?, description),
             responsibilities = COALESCE(?, responsibilities),
             parent_department_id = CASE WHEN ? THEN ? ELSE parent_department_id END,
             head_user_id = CASE WHEN ? THEN ? ELSE head_user_id END,
             status = COALESCE(?, status),
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        input.name ?? null,
        input.description ?? null,
        input.responsibilities ?? null,
        input.parentDepartmentId !== undefined ? 1 : 0,
        input.parentDepartmentId ?? null,
        input.headUserId !== undefined ? 1 : 0,
        input.headUserId ?? null,
        input.status ?? null,
        id
      );

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'DEPARTMENT_UPDATED',
        entityType: 'department',
        entityId: id,
        details: input,
        ipAddress: req.clientIp,
      });

      res.json({ success: true });
    })
  );

  router.get(
    '/positions',
    requirePermission('org.view'),
    asyncHandler((req, res) => {
      const deptId = req.query.departmentId ? Number(req.query.departmentId) : null;
      const rows = deptId
        ? db
            .prepare(
              `SELECT p.*, d.name as department_name
               FROM positions p
               LEFT JOIN departments d ON d.id = p.department_id
               WHERE p.department_id = ?
               ORDER BY p.level DESC, p.title ASC`
            )
            .all(deptId)
        : db
            .prepare(
              `SELECT p.*, d.name as department_name
               FROM positions p
               LEFT JOIN departments d ON d.id = p.department_id
               ORDER BY d.name ASC, p.level DESC`
            )
            .all();
      res.json({ positions: rows });
    })
  );

  router.post(
    '/positions',
    requirePermission('org.manage'),
    asyncHandler((req, res) => {
      const schema = z.object({
        code: z.string().trim().min(2).max(24).toUpperCase(),
        title: z.string().trim().min(2).max(120),
        departmentId: z.number().int().positive(),
        level: z.number().int().min(1).max(10).default(1),
        description: z.string().trim().max(400).default(''),
      });
      const input = schema.parse(req.body);
      const info = db
        .prepare(
          `INSERT INTO positions (code, title, department_id, level, description) VALUES (?, ?, ?, ?, ?)`
        )
        .run(input.code, input.title, input.departmentId, input.level, input.description);

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'POSITION_CREATED',
        entityType: 'position',
        entityId: Number(info.lastInsertRowid),
        details: input,
        ipAddress: req.clientIp,
      });
      res.status(201).json({ id: Number(info.lastInsertRowid) });
    })
  );

  router.get(
    '/employees',
    requirePermission('org.view'),
    asyncHandler((req, res) => {
      const q = String(req.query.q || '').trim().toLowerCase();
      const departmentId = req.query.departmentId ? Number(req.query.departmentId) : null;
      const status = req.query.status ? String(req.query.status) : null;

      let sql = `
        SELECT u.id, u.employee_code, u.full_name, u.email, u.role_id, u.primary_department_id,
               u.position_id, u.supervisor_id, u.phone, u.office_location, u.status, u.last_login_at, u.created_at,
               r.name as role_name, r.code as role_code,
               d.name as department_name, d.code as department_code,
               p.title as position_title,
               sup.full_name as supervisor_name
        FROM users u
        JOIN roles r ON r.id = u.role_id
        LEFT JOIN departments d ON d.id = u.primary_department_id
        LEFT JOIN positions p ON p.id = u.position_id
        LEFT JOIN users sup ON sup.id = u.supervisor_id
        WHERE 1 = 1
      `;
      const params: Array<string | number> = [];

      if (departmentId) {
        sql += ' AND u.primary_department_id = ?';
        params.push(departmentId);
      }
      if (status) {
        sql += ' AND u.status = ?';
        params.push(status);
      }
      if (q) {
        const ftsQ = buildFtsMatchQuery(q);
        if (ftsQ) {
          sql +=
            " AND (u.id IN (SELECT rowid FROM users_fts WHERE users_fts MATCH ?) OR LOWER(COALESCE(p.title, '')) LIKE ? OR LOWER(u.employee_code) LIKE ?)";
          const like = `%${q}%`;
          params.push(ftsQ, like, like);
        } else {
          sql +=
            " AND (LOWER(u.full_name) LIKE ? OR LOWER(u.email) LIKE ? OR LOWER(u.employee_code) LIKE ? OR LOWER(COALESCE(p.title, '')) LIKE ?)";
          const like = `%${q}%`;
          params.push(like, like, like, like);
        }
      }

      const limit = req.query.limit ? Math.min(Math.max(Number(req.query.limit) || 20, 1), 500) : null;
      const offset = Math.max(Number(req.query.offset) || 0, 0);
      const fromIndex = sql.indexOf('FROM users u');
      const total = (
        db.prepare(`SELECT COUNT(*) as total ${sql.slice(fromIndex)}`).get(...params) as { total: number }
      ).total;

      sql += ' ORDER BY u.full_name ASC';
      if (limit) {
        sql += ' LIMIT ? OFFSET ?';
        params.push(limit, offset);
      }
      const employees = db.prepare(sql).all(...params);
      res.json({ employees, total, pagination: limit ? { limit, offset, total } : undefined });
    })
  );

  router.get(
    '/employees/:id',
    requirePermission('org.view'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const employee = db
        .prepare(
          `SELECT u.id, u.employee_code, u.full_name, u.email, u.role_id, u.primary_department_id,
                  u.position_id, u.supervisor_id, u.phone, u.office_location, u.status, u.last_login_at, u.created_at,
                  r.name as role_name, r.code as role_code,
                  d.name as department_name, d.code as department_code,
                  p.title as position_title,
                  sup.full_name as supervisor_name
           FROM users u
           JOIN roles r ON r.id = u.role_id
           LEFT JOIN departments d ON d.id = u.primary_department_id
           LEFT JOIN positions p ON p.id = u.position_id
           LEFT JOIN users sup ON sup.id = u.supervisor_id
           WHERE u.id = ?`
        )
        .get(id);

      if (!employee) throw new HttpError(404, 'Employee not found', 'NOT_FOUND');

      const assignments = db
        .prepare(
          `SELECT a.*, d.name as department_name, p.title as position_title, ab.full_name as assigned_by_name
           FROM user_department_assignments a
           JOIN departments d ON d.id = a.department_id
           LEFT JOIN positions p ON p.id = a.position_id
           LEFT JOIN users ab ON ab.id = a.assigned_by
           WHERE a.user_id = ?
           ORDER BY a.is_active DESC, a.start_date DESC`
        )
        .all(id);

      const directReports = db
        .prepare(
          `SELECT id, employee_code, full_name, email, status FROM users WHERE supervisor_id = ? ORDER BY full_name ASC`
        )
        .all(id);

      res.json({ employee, assignments, directReports });
    })
  );

  router.post(
    '/employees/:id/assignments',
    requirePermission('org.manage'),
    asyncHandler((req, res) => {
      const userId = Number(req.params.id);
      const schema = z.object({
        departmentId: z.number().int().positive(),
        positionId: z.number().int().positive().nullable().optional(),
        assignmentType: z.enum(['primary', 'secondary', 'acting']).default('primary'),
        startDate: z.string().min(4),
        notes: z.string().max(400).default(''),
        supervisorId: z.number().int().positive().nullable().optional(),
      });
      const input = schema.parse(req.body);

      withTransaction(db, () => {
        if (input.assignmentType === 'primary') {
          db.prepare(
            `UPDATE user_department_assignments
             SET is_active = 0, end_date = date('now')
             WHERE user_id = ? AND assignment_type = 'primary' AND is_active = 1`
          ).run(userId);

          db.prepare(
            `UPDATE users
             SET primary_department_id = ?,
                 position_id = COALESCE(?, position_id),
                 supervisor_id = CASE WHEN ? THEN ? ELSE supervisor_id END,
                 updated_at = datetime('now')
             WHERE id = ?`
          ).run(
            input.departmentId,
            input.positionId ?? null,
            input.supervisorId !== undefined ? 1 : 0,
            input.supervisorId ?? null,
            userId
          );
        }

        db.prepare(
          `INSERT INTO user_department_assignments (user_id, department_id, position_id, assignment_type, start_date, assigned_by, notes)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(
          userId,
          input.departmentId,
          input.positionId ?? null,
          input.assignmentType,
          input.startDate,
          req.user!.id,
          input.notes
        );
      });

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'EMPLOYEE_ASSIGNMENT_UPDATED',
        entityType: 'user',
        entityId: userId,
        details: input,
        ipAddress: req.clientIp,
      });

      res.status(201).json({ success: true });
    })
  );

  router.get(
    '/chart',
    requirePermission('org.view'),
    asyncHandler((_req, res) => {
      const departments = db
        .prepare(
          `SELECT d.id, d.code, d.name, d.parent_department_id, d.head_user_id, d.status,
                  h.full_name as head_name, h.employee_code as head_code,
                  p.title as head_position
           FROM departments d
           LEFT JOIN users h ON h.id = d.head_user_id
           LEFT JOIN positions p ON p.id = h.position_id
           ORDER BY d.id ASC`
        )
        .all();

      const members = db
        .prepare(
          `SELECT u.id, u.employee_code, u.full_name, u.primary_department_id, u.supervisor_id, u.status,
                  p.title as position_title, r.name as role_name
           FROM users u
           JOIN roles r ON r.id = u.role_id
           LEFT JOIN positions p ON p.id = u.position_id
           WHERE u.status != 'deactivated'
           ORDER BY u.full_name ASC`
        )
        .all();

      res.json({ departments, members });
    })
  );

  // Permission-aware global search across operational modules
  router.get(
    '/search',
    asyncHandler((req, res) => {
      const q = String(req.query.q || '').trim();
      if (q.length < 2) {
        res.json({ results: [] });
        return;
      }
      const like = `%${q.toLowerCase()}%`;
      const u = req.user!;
      const results: Array<{ type: string; id: number; code: string; title: string; subtitle: string; route: string }> = [];

      const isOrgWide =
        ['sys_admin', 'management'].includes(u.roleCode) || u.permissions.has('admin.system');

      if (u.permissions.has('tasks.read')) {
        const tasks = db
          .prepare(
            `SELECT id, task_code, title, status FROM tasks
             WHERE deleted_at IS NULL
               AND (? = 1 OR department_id = ? OR assignee_id = ? OR creator_id = ?)
               AND (LOWER(title) LIKE ? OR LOWER(task_code) LIKE ?)
             LIMIT 6`
          )
          .all(isOrgWide ? 1 : 0, u.primaryDepartmentId ?? -1, u.id, u.id, like, like) as Array<{
            id: number;
            task_code: string;
            title: string;
            status: string;
          }>;
        for (const t of tasks) {
          results.push({ type: 'Task', id: t.id, code: t.task_code, title: t.title, subtitle: t.status, route: `/tasks/${t.id}` });
        }
      }

      if (u.permissions.has('requests.read')) {
        const reqs = db
          .prepare(
            `SELECT id, request_code, title, status FROM requests
             WHERE (? = 1 OR originating_department_id = ? OR receiving_department_id = ? OR requester_id = ? OR assigned_to_id = ?)
               AND (LOWER(title) LIKE ? OR LOWER(request_code) LIKE ?)
             LIMIT 6`
          )
          .all(isOrgWide ? 1 : 0, u.primaryDepartmentId ?? -1, u.primaryDepartmentId ?? -1, u.id, u.id, like, like) as Array<{
            id: number;
            request_code: string;
            title: string;
            status: string;
          }>;
        for (const r of reqs) {
          results.push({ type: 'Request', id: r.id, code: r.request_code, title: r.title, subtitle: r.status, route: `/requests/${r.id}` });
        }
      }

      if (u.permissions.has('documents.read')) {
        const docs = db
          .prepare(
            `SELECT id, doc_code, title, category FROM documents
             WHERE deleted_at IS NULL
               AND (
                 ? = 'sys_admin'
                 OR access_level = 'public_internal'
                 OR owner_id = ?
                 OR (access_level = 'department' AND department_id = ?)
                 OR (access_level = 'management' AND ? IN ('sys_admin', 'management'))
                 OR EXISTS (
                   SELECT 1 FROM document_access_grants g
                   WHERE g.document_id = documents.id AND g.user_id = ?
                 )
               )
               AND (LOWER(title) LIKE ? OR LOWER(doc_code) LIKE ?)
             LIMIT 6`
          )
          .all(
            u.roleCode,
            u.id,
            u.primaryDepartmentId ?? -1,
            u.roleCode,
            u.id,
            like,
            like
          ) as Array<{ id: number; doc_code: string; title: string; category: string }>;
        for (const d of docs) {
          results.push({ type: 'Document', id: d.id, code: d.doc_code, title: d.title, subtitle: d.category, route: `/documents/${d.id}` });
        }
      }

      if (u.permissions.has('research.read')) {
        const resProjs = db
          .prepare(
            `SELECT id, project_code, title, status FROM research_projects
             WHERE LOWER(title) LIKE ? OR LOWER(project_code) LIKE ?
             LIMIT 5`
          )
          .all(like, like) as Array<{ id: number; project_code: string; title: string; status: string }>;
        for (const rp of resProjs) {
          results.push({ type: 'Research', id: rp.id, code: rp.project_code, title: rp.title, subtitle: rp.status, route: `/research/${rp.id}` });
        }
      }

      if (u.permissions.has('org.view')) {
        const emps = db
          .prepare(
            `SELECT id, employee_code, full_name, email FROM users
             WHERE LOWER(full_name) LIKE ? OR LOWER(employee_code) LIKE ?
             LIMIT 5`
          )
          .all(like, like) as Array<{ id: number; employee_code: string; full_name: string; email: string }>;
        for (const e of emps) {
          results.push({ type: 'Employee', id: e.id, code: e.employee_code, title: e.full_name, subtitle: e.email, route: `/employees/${e.id}` });
        }
      }

      if (u.permissions.has('knowledge.read')) {
        const kbs = db
          .prepare(
            `SELECT id, article_code, title, category FROM knowledge_articles
             WHERE status = 'published'
               AND (
                 access_level = 'all'
                 OR author_id = ?
                 OR ? IN ('sys_admin', 'management')
                 OR (access_level = 'department' AND department_id = ?)
               )
               AND (LOWER(title) LIKE ? OR LOWER(article_code) LIKE ?)
             LIMIT 5`
          )
          .all(u.id, u.roleCode, u.primaryDepartmentId ?? -1, like, like) as Array<{
            id: number;
            article_code: string;
            title: string;
            category: string;
          }>;
        for (const k of kbs) {
          results.push({ type: 'Knowledge', id: k.id, code: k.article_code, title: k.title, subtitle: k.category, route: `/knowledge?article=${k.id}` });
        }
      }

      const canSearchDormitel = canManageDormitel(u);

      if (canSearchDormitel) {
        const dormRows = db
          .prepare(
            `SELECT b.id, b.booking_code, b.guest_name, b.status, b.check_in_date, r.name as room_name
             FROM dormitel_bookings b
             JOIN dormitel_rooms r ON r.id = b.room_id
             WHERE LOWER(b.booking_code) LIKE ?
                OR LOWER(b.guest_name) LIKE ?
                OR LOWER(b.assigned_room_number) LIKE ?
             ORDER BY b.id DESC
             LIMIT 5`
          )
          .all(like, like, like) as Array<{
          id: number;
          booking_code: string;
          guest_name: string;
          status: string;
          check_in_date: string;
          room_name: string;
        }>;
        for (const d of dormRows) {
          results.push({
            type: 'Dormitel',
            id: d.id,
            code: d.booking_code,
            title: `${d.guest_name} (${d.room_name})`,
            subtitle: `${d.check_in_date} · ${d.status}`,
            route: `/dormitel-bookings?q=${encodeURIComponent(d.booking_code)}`,
          });
        }
      }

      const allowedAppTypes: string[] = getAllowedServiceTypesForStaff(u);
      if (allowedAppTypes.length > 0) {
        const placeholders = allowedAppTypes.map(() => '?').join(', ');
        const appRows = db
          .prepare(
            `SELECT a.id, a.reference_code, a.service_type, a.product_name, a.status, m.full_name as member_name
             FROM member_service_applications a
             JOIN member_accounts m ON m.id = a.member_id
             WHERE a.service_type IN (${placeholders})
               AND (LOWER(a.reference_code) LIKE ? OR LOWER(m.full_name) LIKE ? OR LOWER(a.product_name) LIKE ?)
             ORDER BY a.id DESC
             LIMIT 5`
          )
          .all(...allowedAppTypes, like, like, like) as Array<{
          id: number;
          reference_code: string;
          service_type: string;
          product_name: string;
          status: string;
          member_name: string;
        }>;
        for (const a of appRows) {
          results.push({
            type: 'Application',
            id: a.id,
            code: a.reference_code,
            title: `${a.member_name} · ${a.product_name || a.service_type}`,
            subtitle: a.status,
            route: `/member-applications`,
          });
        }
      }

      const canSearchMembershipApps = canStaffAccessMembershipApps(u);
      if (canSearchMembershipApps) {
        const memApps = db
          .prepare(
            `SELECT id, reference_code, full_name, preferred_branch, status
             FROM membership_applications
             WHERE LOWER(reference_code) LIKE ? OR LOWER(full_name) LIKE ?
             ORDER BY id DESC
             LIMIT 5`
          )
          .all(like, like) as Array<{
          id: number;
          reference_code: string;
          full_name: string;
          preferred_branch: string;
          status: string;
        }>;
        for (const m of memApps) {
          results.push({
            type: 'Membership App',
            id: m.id,
            code: m.reference_code,
            title: m.full_name,
            subtitle: `${m.preferred_branch} · ${m.status}`,
            route: `/member-applications`,
          });
        }
      }

      res.json({ results });
    })
  );

  return router;
}
