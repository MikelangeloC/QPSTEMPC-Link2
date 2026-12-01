import { Router } from 'express';
import { z } from 'zod';
import type { AppDb } from '../db/connection.ts';
import { withTransaction } from '../db/connection.ts';
import {
  createNotification,
  generateSequentialCode,
  recordAuditLog,
  requireAuth,
  requirePermission,
} from '../middleware/auth.ts';
import { asyncHandler, HttpError } from '../middleware/errorHandler.ts';
import { getUserDepartmentIds, isOrgWideElevated } from '../security/rbac.ts';

function canAccessRequest(
  reqRow: {
    originating_department_id: number;
    receiving_department_id: number;
    requester_id: number;
    assigned_to_id: number | null;
  },
  u: NonNullable<Express.Request['user']>
): boolean {
  if (isOrgWideElevated(u)) return true;
  if (reqRow.requester_id === u.id || reqRow.assigned_to_id === u.id) return true;
  const userDepts = getUserDepartmentIds(u);
  if (
    userDepts.includes(reqRow.originating_department_id) ||
    userDepts.includes(reqRow.receiving_department_id)
  ) {
    return true;
  }
  return false;
}

export function createRequestsRouter(db: AppDb): Router {
  const router = Router();
  router.use(requireAuth(db));

  router.get(
    '/',
    requirePermission('requests.read'),
    asyncHandler((req, res) => {
      const u = req.user!;
      const direction = String(req.query.direction || 'all');
      const status = req.query.status ? String(req.query.status) : null;
      const departmentId = req.query.departmentId ? Number(req.query.departmentId) : null;
      const search = String(req.query.search || '').trim().toLowerCase();

      let sql = `
        SELECT r.*,
               od.name as originating_department_name, od.code as originating_department_code,
               rd.name as receiving_department_name, rd.code as receiving_department_code,
               req_u.full_name as requester_name,
               asg_u.full_name as assigned_to_name
        FROM requests r
        JOIN departments od ON od.id = r.originating_department_id
        JOIN departments rd ON rd.id = r.receiving_department_id
        JOIN users req_u ON req_u.id = r.requester_id
        LEFT JOIN users asg_u ON asg_u.id = r.assigned_to_id
        WHERE 1 = 1
      `;
      const params: Array<string | number> = [];

      const isOrgWide = isOrgWideElevated(u);
      const userDepts = getUserDepartmentIds(u);
      const deptPlaceholders = userDepts.length > 0 ? userDepts.map(() => '?').join(', ') : '-1';
      const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 200);
      const offset = Math.max(Number(req.query.offset) || 0, 0);

      if (direction === 'incoming') {
        if (isOrgWide) {
          sql += ' AND r.receiving_department_id = ?';
          params.push(departmentId ?? u.primaryDepartmentId ?? -1);
        } else if (departmentId && userDepts.includes(departmentId)) {
          sql += ' AND r.receiving_department_id = ?';
          params.push(departmentId);
        } else {
          sql += ` AND r.receiving_department_id IN (${deptPlaceholders})`;
          params.push(...userDepts);
        }
      } else if (direction === 'outgoing') {
        if (isOrgWide) {
          sql += ' AND r.originating_department_id = ?';
          params.push(departmentId ?? u.primaryDepartmentId ?? -1);
        } else if (departmentId && userDepts.includes(departmentId)) {
          sql += ' AND r.originating_department_id = ?';
          params.push(departmentId);
        } else {
          sql += ` AND r.originating_department_id IN (${deptPlaceholders})`;
          params.push(...userDepts);
        }
      } else if (direction === 'mine') {
        sql += ' AND (r.requester_id = ? OR r.assigned_to_id = ?)';
        params.push(u.id, u.id);
      } else if (!isOrgWide) {
        sql += ` AND (r.originating_department_id IN (${deptPlaceholders}) OR r.receiving_department_id IN (${deptPlaceholders}) OR r.requester_id = ? OR r.assigned_to_id = ?)`;
        params.push(...userDepts, ...userDepts, u.id, u.id);
      }

      if (status) {
        sql += ' AND r.status = ?';
        params.push(status);
      }
      if (search) {
        sql += ' AND (LOWER(r.title) LIKE ? OR LOWER(r.request_code) LIKE ? OR LOWER(r.category) LIKE ?)';
        const like = `%${search}%`;
        params.push(like, like, like);
      }

      const whereIndex = sql.indexOf('WHERE 1 = 1');
      const countSql = `SELECT COUNT(*) as total FROM requests r ${sql.slice(whereIndex)}`;
      const total = (db.prepare(countSql).get(...params) as { total: number }).total;

      sql += ' ORDER BY r.created_at DESC LIMIT ? OFFSET ?';
      params.push(limit, offset);
      const requests = db.prepare(sql).all(...params);
      res.json({ requests, total, pagination: { limit, offset, total } });
    })
  );

  router.post(
    '/',
    requirePermission('requests.write'),
    asyncHandler((req, res) => {
      const schema = z.object({
        title: z.string().trim().min(3).max(200),
        category: z.string().trim().min(2).max(80),
        description: z.string().trim().min(5).max(4000),
        originatingDepartmentId: z.number().int().positive().optional(),
        receivingDepartmentId: z.number().int().positive(),
        assignedToId: z.number().int().positive().nullable().optional(),
        priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
        deadline: z.string().nullable().optional(),
      });
      const input = schema.parse(req.body);
      const u = req.user!;
      const origDeptId = input.originatingDepartmentId ?? u.primaryDepartmentId;
      if (!origDeptId) {
        throw new HttpError(400, 'Originating department is required.', 'DEPT_REQUIRED');
      }
      if (!isOrgWideElevated(u) && !getUserDepartmentIds(u).includes(origDeptId)) {
        throw new HttpError(
          403,
          'You can only originate requests from your assigned department(s).',
          'FORBIDDEN'
        );
      }
      const recvDeptCheck = db
        .prepare('SELECT id FROM departments WHERE id = ?')
        .get(input.receivingDepartmentId);
      if (!recvDeptCheck) {
        throw new HttpError(400, 'Referenced receiving department does not exist.', 'REFERENCE_ERROR');
      }

      const reqId = withTransaction(db, () => {
        const requestCode = generateSequentialCode(db, 'REQ', 'requests', 'request_code');
        const info = db
          .prepare(
            `INSERT INTO requests (request_code, title, category, description, originating_department_id, receiving_department_id, requester_id, assigned_to_id, priority, deadline)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            requestCode,
            input.title,
            input.category,
            input.description,
            origDeptId,
            input.receivingDepartmentId,
            u.id,
            input.assignedToId ?? null,
            input.priority,
            input.deadline ?? null
          );

        const newId = Number(info.lastInsertRowid);
        db.prepare(
          `INSERT INTO request_history (request_id, actor_id, from_status, to_status, notes) VALUES (?, ?, '', 'submitted', ?)`
        ).run(newId, u.id, 'Request submitted');

        // Notify receiving department head and/or assignee
        const recvDept = db
          .prepare('SELECT head_user_id, name FROM departments WHERE id = ?')
          .get(input.receivingDepartmentId) as { head_user_id: number | null; name: string } | undefined;

        const notifyTargets = new Set<number>();
        if (input.assignedToId) notifyTargets.add(input.assignedToId);
        if (recvDept?.head_user_id) notifyTargets.add(recvDept.head_user_id);

        for (const targetId of notifyTargets) {
          if (targetId !== u.id) {
            createNotification(db, {
              userId: targetId,
              title: `Incoming Request: ${requestCode}`,
              body: `${u.fullName} submitted "${input.title}" to ${recvDept?.name || 'your department'}.`,
              category: 'request',
              linkPath: `/requests/${newId}`,
            });
          }
        }

        recordAuditLog(db, {
          actorId: u.id,
          actorEmail: u.email,
          action: 'REQUEST_SUBMITTED',
          entityType: 'request',
          entityId: newId,
          details: { requestCode, receivingDepartmentId: input.receivingDepartmentId },
          ipAddress: req.clientIp,
        });

        return newId;
      });

      const created = db.prepare('SELECT * FROM requests WHERE id = ?').get(reqId);
      res.status(201).json({ request: created });
    })
  );

  router.post(
    '/bulk',
    requirePermission('requests.write'),
    asyncHandler((req, res) => {
      const schema = z.object({
        requestIds: z.array(z.number().int().positive()).min(1).max(100),
        action: z.enum(['review', 'accept', 'start', 'escalate', 'close', 'reassign']),
        assignedToId: z.number().int().positive().nullable().optional(),
        notes: z.string().trim().max(1000).default(''),
      });
      const input = schema.parse(req.body);
      const u = req.user!;
      const uniqueIds = Array.from(new Set(input.requestIds));

      if (input.action === 'reassign' && input.assignedToId === undefined) {
        throw new HttpError(400, 'An assignee must be selected for bulk reassignment.', 'ASSIGNEE_REQUIRED');
      }
      if (input.assignedToId) {
        const assigneeExists = db
          .prepare(`SELECT id FROM users WHERE id = ? AND status = 'active'`)
          .get(input.assignedToId);
        if (!assigneeExists) {
          throw new HttpError(400, 'Selected assignee is not an active staff member.', 'INVALID_ASSIGNEE');
        }
      }

      const statusMap: Record<string, string | null> = {
        review: 'under_review',
        accept: 'accepted',
        start: 'in_progress',
        escalate: 'escalated',
        close: 'closed',
        reassign: null,
      };

      const updatedIds: number[] = [];
      const skipped: Array<{ id: number; reason: string }> = [];

      withTransaction(db, () => {
        for (const reqId of uniqueIds) {
          const existing = db.prepare('SELECT * FROM requests WHERE id = ?').get(reqId) as
            | {
                id: number;
                request_code: string;
                title: string;
                status: string;
                requester_id: number;
                assigned_to_id: number | null;
                originating_department_id: number;
                receiving_department_id: number;
              }
            | undefined;

          if (!existing) {
            skipped.push({ id: reqId, reason: 'Not found' });
            continue;
          }
          if (!canAccessRequest(existing, u)) {
            skipped.push({ id: reqId, reason: 'Forbidden' });
            continue;
          }
          if (
            ['accept', 'reassign'].includes(input.action) &&
            !['sys_admin', 'management'].includes(u.roleCode) &&
            u.primaryDepartmentId !== existing.receiving_department_id
          ) {
            skipped.push({ id: reqId, reason: 'Receiving department authorization required' });
            continue;
          }

          const nextStatus = statusMap[input.action] ?? existing.status;

          db.prepare(
            `UPDATE requests
             SET status = ?,
                 assigned_to_id = CASE WHEN ? THEN ? ELSE assigned_to_id END,
                 escalated_at = CASE WHEN ? = 'escalate' THEN datetime('now') ELSE escalated_at END,
                 updated_at = datetime('now')
             WHERE id = ?`
          ).run(
            nextStatus,
            input.assignedToId !== undefined ? 1 : 0,
            input.assignedToId ?? null,
            input.action,
            reqId
          );

          db.prepare(
            `INSERT INTO request_history (request_id, actor_id, from_status, to_status, notes) VALUES (?, ?, ?, ?, ?)`
          ).run(reqId, u.id, existing.status, nextStatus, input.notes || `Bulk action: ${input.action}`);

          if (existing.requester_id !== u.id) {
            createNotification(db, {
              userId: existing.requester_id,
              title: `Request ${existing.request_code}: ${nextStatus.replace(/_/g, ' ')}`,
              body: `${u.fullName} updated "${existing.title}".`,
              category: 'request',
              linkPath: `/requests/${reqId}`,
            });
          }
          if (input.assignedToId && input.assignedToId !== u.id) {
            createNotification(db, {
              userId: input.assignedToId,
              title: `Request Assigned: ${existing.request_code}`,
              body: `${u.fullName} assigned you "${existing.title}".`,
              category: 'request',
              linkPath: `/requests/${reqId}`,
            });
          }

          updatedIds.push(reqId);
        }
      });

      if (updatedIds.length > 0) {
        recordAuditLog(db, {
          actorId: u.id,
          actorEmail: u.email,
          action: 'REQUESTS_BULK_UPDATED',
          entityType: 'request',
          entityId: updatedIds.join(','),
          details: {
            count: updatedIds.length,
            action: input.action,
            assignedToId: input.assignedToId,
            skippedCount: skipped.length,
          },
          ipAddress: req.clientIp,
        });
      }

      res.json({
        updatedCount: updatedIds.length,
        updatedIds,
        skipped,
      });
    })
  );

  router.get(
    '/:id',
    requirePermission('requests.read'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const request = db
        .prepare(
          `SELECT r.*,
                  od.name as originating_department_name, rd.name as receiving_department_name,
                  req_u.full_name as requester_name, req_u.email as requester_email,
                  asg_u.full_name as assigned_to_name
           FROM requests r
           JOIN departments od ON od.id = r.originating_department_id
           JOIN departments rd ON rd.id = r.receiving_department_id
           JOIN users req_u ON req_u.id = r.requester_id
           LEFT JOIN users asg_u ON asg_u.id = r.assigned_to_id
           WHERE r.id = ?`
        )
        .get(id) as
        | {
            originating_department_id: number;
            receiving_department_id: number;
            requester_id: number;
            assigned_to_id: number | null;
            [key: string]: unknown;
          }
        | undefined;

      if (!request) throw new HttpError(404, 'Request not found', 'NOT_FOUND');
      if (!canAccessRequest(request, req.user!)) {
        throw new HttpError(403, 'You do not have permission to view this request.', 'FORBIDDEN');
      }

      const comments = db
        .prepare(
          `SELECT rc.*, u.full_name as author_name, u.employee_code
           FROM request_comments rc
           JOIN users u ON u.id = rc.user_id
           WHERE rc.request_id = ?
           ORDER BY rc.created_at ASC`
        )
        .all(id);

      const history = db
        .prepare(
          `SELECT rh.*, u.full_name as actor_name
           FROM request_history rh
           JOIN users u ON u.id = rh.actor_id
           WHERE rh.request_id = ?
           ORDER BY rh.created_at DESC`
        )
        .all(id);

      res.json({ request, comments, history });
    })
  );

  router.post(
    '/:id/transition',
    requirePermission('requests.write'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const schema = z.object({
        action: z.enum(['review', 'clarify', 'accept', 'start', 'reject', 'reassign', 'escalate', 'complete', 'close']),
        notes: z.string().trim().max(2000).default(''),
        assignedToId: z.number().int().positive().nullable().optional(),
        resolutionNotes: z.string().trim().max(4000).optional(),
      });
      const input = schema.parse(req.body);
      const u = req.user!;

      const existing = db.prepare('SELECT * FROM requests WHERE id = ?').get(id) as
        | {
            id: number;
            request_code: string;
            title: string;
            status: string;
            requester_id: number;
            assigned_to_id: number | null;
            originating_department_id: number;
            receiving_department_id: number;
          }
        | undefined;
      if (!existing) throw new HttpError(404, 'Request not found', 'NOT_FOUND');
      if (!canAccessRequest(existing, u)) {
        throw new HttpError(403, 'You do not have permission to act on this request.', 'FORBIDDEN');
      }

      if (
        ['accept', 'reject', 'reassign'].includes(input.action) &&
        !['sys_admin', 'management'].includes(u.roleCode) &&
        u.primaryDepartmentId !== existing.receiving_department_id
      ) {
        throw new HttpError(403, 'Only authorized receiving department personnel or management can perform this action.', 'FORBIDDEN');
      }

      const statusMap: Record<string, string> = {
        review: 'under_review',
        clarify: 'clarification_needed',
        accept: 'accepted',
        start: 'in_progress',
        reject: 'rejected',
        reassign: existing.status,
        escalate: 'escalated',
        complete: 'completed',
        close: 'closed',
      };

      const nextStatus = statusMap[input.action];
      if (input.action === 'reject' && input.notes.trim().length < 3) {
        throw new HttpError(400, 'Rejection reason is required.', 'NOTES_REQUIRED');
      }
      if (input.action === 'complete' && (!input.resolutionNotes || input.resolutionNotes.trim().length < 3)) {
        throw new HttpError(400, 'Resolution documentation is required to complete a request.', 'RESOLUTION_REQUIRED');
      }

      withTransaction(db, () => {
        db.prepare(
          `UPDATE requests
           SET status = ?,
               assigned_to_id = CASE WHEN ? THEN ? ELSE assigned_to_id END,
               resolution_notes = COALESCE(?, resolution_notes),
               escalated_at = CASE WHEN ? = 'escalate' THEN datetime('now') ELSE escalated_at END,
               completed_at = CASE WHEN ? = 'complete' THEN datetime('now') ELSE completed_at END,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          nextStatus,
          input.assignedToId !== undefined ? 1 : 0,
          input.assignedToId ?? null,
          input.resolutionNotes ?? null,
          input.action,
          input.action,
          id
        );

        db.prepare(
          `INSERT INTO request_history (request_id, actor_id, from_status, to_status, notes) VALUES (?, ?, ?, ?, ?)`
        ).run(id, u.id, existing.status, nextStatus, input.notes || input.resolutionNotes || input.action);

        if (input.notes || input.resolutionNotes) {
          const cType =
            input.action === 'clarify' ? 'clarification' : input.action === 'complete' ? 'resolution' : 'status_note';
          db.prepare(
            `INSERT INTO request_comments (request_id, user_id, comment_type, body) VALUES (?, ?, ?, ?)`
          ).run(id, u.id, cType, input.resolutionNotes || input.notes);
        }

        if (existing.requester_id !== u.id) {
          createNotification(db, {
            userId: existing.requester_id,
            title: `Request ${existing.request_code}: ${nextStatus.replace('_', ' ')}`,
            body: `${u.fullName} updated "${existing.title}".`,
            category: 'request',
            linkPath: `/requests/${id}`,
          });
        }
        if (input.assignedToId && input.assignedToId !== u.id) {
          createNotification(db, {
            userId: input.assignedToId,
            title: `Request Assigned: ${existing.request_code}`,
            body: `${u.fullName} assigned you "${existing.title}".`,
            category: 'request',
            linkPath: `/requests/${id}`,
          });
        }
      });

      recordAuditLog(db, {
        actorId: u.id,
        actorEmail: u.email,
        action: `REQUEST_${input.action.toUpperCase()}`,
        entityType: 'request',
        entityId: id,
        details: { from: existing.status, to: nextStatus },
        ipAddress: req.clientIp,
      });

      res.json({ status: nextStatus });
    })
  );

  router.post(
    '/:id/comments',
    requirePermission('requests.write'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const schema = z.object({
        commentType: z.enum(['comment', 'clarification', 'resolution']).default('comment'),
        body: z.string().trim().min(1).max(2000),
      });
      const input = schema.parse(req.body);
      const existing = db
        .prepare('SELECT originating_department_id, receiving_department_id, requester_id, assigned_to_id FROM requests WHERE id = ?')
        .get(id) as
        | {
            originating_department_id: number;
            receiving_department_id: number;
            requester_id: number;
            assigned_to_id: number | null;
          }
        | undefined;
      if (!existing) throw new HttpError(404, 'Request not found', 'NOT_FOUND');
      if (!canAccessRequest(existing, req.user!)) {
        throw new HttpError(403, 'You do not have permission to comment on this request.', 'FORBIDDEN');
      }
      const info = db
        .prepare('INSERT INTO request_comments (request_id, user_id, comment_type, body) VALUES (?, ?, ?, ?)')
        .run(id, req.user!.id, input.commentType, input.body);
      res.status(201).json({ id: Number(info.lastInsertRowid) });
    })
  );

  return router;
}
