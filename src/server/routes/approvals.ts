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

export function createApprovalsRouter(db: AppDb): Router {
  const router = Router();
  router.use(requireAuth(db));

  router.get(
    '/routes',
    requirePermission('approvals.read'),
    asyncHandler((_req, res) => {
      const routes = db.prepare('SELECT * FROM approval_routes ORDER BY id ASC').all() as Array<Record<string, unknown>>;
      const hydrated = routes.map((r) => ({
        ...r,
        steps: db
          .prepare(
            `SELECT s.*, ro.name as role_name, ro.code as role_code, u.full_name as specific_approver_name
             FROM approval_route_steps s
             LEFT JOIN roles ro ON ro.id = s.approver_role_id
             LEFT JOIN users u ON u.id = s.specific_approver_id
             WHERE s.route_id = ?
             ORDER BY s.step_order ASC`
          )
          .all(Number(r.id)),
      }));
      res.json({ routes: hydrated });
    })
  );

  router.post(
    '/routes',
    requirePermission('approvals.configure'),
    asyncHandler((req, res) => {
      const schema = z.object({
        name: z.string().trim().min(3).max(160),
        entityType: z.enum(['request', 'document', 'research', 'project', 'supply_replenishment', 'general']),
        departmentId: z.number().int().positive().nullable().optional(),
        steps: z
          .array(
            z.object({
              stepName: z.string().trim().min(2).max(120),
              approverRoleId: z.number().int().positive().nullable().optional(),
              specificApproverId: z.number().int().positive().nullable().optional(),
              requireSeparationOfDuties: z.boolean().default(true),
              slaHours: z.number().int().min(1).max(720).default(48),
            })
          )
          .min(1),
      });
      const input = schema.parse(req.body);

      const routeId = withTransaction(db, () => {
        const info = db
          .prepare('INSERT INTO approval_routes (name, entity_type, department_id) VALUES (?, ?, ?)')
          .run(input.name, input.entityType, input.departmentId ?? null);
        const rId = Number(info.lastInsertRowid);
        const addStep = db.prepare(
          `INSERT INTO approval_route_steps (route_id, step_order, step_name, approver_role_id, specific_approver_id, require_separation_of_duties, sla_hours)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        );
        input.steps.forEach((s, idx) => {
          addStep.run(
            rId,
            idx + 1,
            s.stepName,
            s.approverRoleId ?? null,
            s.specificApproverId ?? null,
            s.requireSeparationOfDuties ? 1 : 0,
            s.slaHours
          );
        });
        return rId;
      });

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'APPROVAL_ROUTE_CREATED',
        entityType: 'approval_route',
        entityId: routeId,
        ipAddress: req.clientIp,
      });

      res.status(201).json({ id: routeId });
    })
  );

  router.get(
    '/',
    requirePermission('approvals.read'),
    asyncHandler((req, res) => {
      const u = req.user!;
      const tab = String(req.query.tab || 'all');

      const rows = db
        .prepare(
          `SELECT ar.*,
                  r.name as route_name,
                  req_u.full_name as requester_name,
                  d.name as department_name,
                  del_u.full_name as delegated_to_name,
                  s.step_name as current_step_name,
                  s.approver_role_id as current_approver_role_id,
                  s.specific_approver_id as current_specific_approver_id,
                  s.require_separation_of_duties as require_sod,
                  (SELECT COUNT(*) FROM approval_route_steps st WHERE st.route_id = ar.route_id) as total_steps
           FROM approval_requests ar
           JOIN approval_routes r ON r.id = ar.route_id
           JOIN users req_u ON req_u.id = ar.requester_id
           LEFT JOIN departments d ON d.id = ar.department_id
           LEFT JOIN users del_u ON del_u.id = ar.delegated_to_id
           LEFT JOIN approval_route_steps s ON s.route_id = ar.route_id AND s.step_order = ar.current_step_order
           ORDER BY ar.created_at DESC`
        )
        .all() as Array<Record<string, unknown>>;

      const enriched: Array<Record<string, unknown> & { canAct: boolean; sodBlocked: boolean; actions: unknown[] }> =
        rows.map((row) => {
        const isPendingStatus = ['pending', 'in_review', 'escalated'].includes(String(row.status));
        const sodBlocked = Boolean(row.require_sod) && Number(row.requester_id) === u.id;
        const matchesRole = Number(row.current_approver_role_id) === u.roleId;
        const matchesSpecific = Number(row.current_specific_approver_id) === u.id;
        const matchesDelegate = Number(row.delegated_to_id) === u.id;
        const canAct =
          isPendingStatus &&
          u.permissions.has('approvals.act') &&
          !sodBlocked &&
          (matchesRole || matchesSpecific || matchesDelegate);

        return {
          ...row,
          canAct,
          sodBlocked,
          actions: db
            .prepare(
              `SELECT aa.*, actor.full_name as actor_name
               FROM approval_actions aa
               JOIN users actor ON actor.id = aa.actor_id
               WHERE aa.approval_request_id = ?
               ORDER BY aa.created_at ASC`
            )
            .all(Number(row.id)),
        };
      });

      const filtered =
        tab === 'inbox'
          ? enriched.filter((r) => r.canAct)
          : tab === 'submitted'
            ? enriched.filter((r) => Number(r.requester_id) === u.id)
            : enriched;

      res.json({ approvals: filtered });
    })
  );

  router.post(
    '/',
    requirePermission('approvals.submit'),
    asyncHandler((req, res) => {
      const schema = z.object({
        routeId: z.number().int().positive(),
        entityType: z.enum(['request', 'document', 'research', 'project', 'supply_replenishment', 'general']).default('general'),
        entityId: z.number().int().positive().nullable().optional(),
        title: z.string().trim().min(3).max(200),
        summary: z.string().trim().max(4000).default(''),
        deadline: z.string().nullable().optional(),
      });
      const input = schema.parse(req.body);
      const u = req.user!;

      const step1 = db
        .prepare('SELECT * FROM approval_route_steps WHERE route_id = ? AND step_order = 1')
        .get(input.routeId) as
        | { approver_role_id: number | null; specific_approver_id: number | null; sla_hours: number }
        | undefined;
      if (!step1) throw new HttpError(400, 'Approval route has no defined steps.', 'INVALID_ROUTE');

      const approvalId = withTransaction(db, () => {
        const code = generateSequentialCode(db, 'APR', 'approval_requests', 'approval_code');
        const deadline =
          input.deadline ?? new Date(Date.now() + step1.sla_hours * 3600_000).toISOString();

        const info = db
          .prepare(
            `INSERT INTO approval_requests (approval_code, route_id, entity_type, entity_id, title, summary, requester_id, department_id, current_step_order, status, deadline)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, 'pending', ?)`
          )
          .run(
            code,
            input.routeId,
            input.entityType,
            input.entityId ?? null,
            input.title,
            input.summary,
            u.id,
            u.primaryDepartmentId,
            deadline
          );
        const aId = Number(info.lastInsertRowid);

        // Notify eligible step-1 approvers (excluding requester due to SoD)
        if (step1.specific_approver_id && step1.specific_approver_id !== u.id) {
          createNotification(db, {
            userId: step1.specific_approver_id,
            title: `Approval Required: ${code}`,
            body: `${u.fullName} submitted "${input.title}" for approval.`,
            category: 'approval',
            linkPath: '/approvals',
          });
        } else if (step1.approver_role_id) {
          const approvers = db
            .prepare(`SELECT id FROM users WHERE role_id = ? AND status = 'active' AND id != ?`)
            .all(step1.approver_role_id, u.id) as Array<{ id: number }>;
          for (const ap of approvers) {
            createNotification(db, {
              userId: ap.id,
              title: `Approval Required: ${code}`,
              body: `${u.fullName} submitted "${input.title}" for approval.`,
              category: 'approval',
              linkPath: '/approvals',
            });
          }
        }

        recordAuditLog(db, {
          actorId: u.id,
          actorEmail: u.email,
          action: 'APPROVAL_SUBMITTED',
          entityType: 'approval_request',
          entityId: aId,
          details: { code, title: input.title },
          ipAddress: req.clientIp,
        });

        return aId;
      });

      res.status(201).json({ approval: db.prepare('SELECT * FROM approval_requests WHERE id = ?').get(approvalId) });
    })
  );

  router.post(
    '/:id/act',
    requirePermission('approvals.act'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const schema = z.object({
        decision: z.enum(['recommend', 'approve', 'reject', 'return', 'delegate', 'escalate']),
        comments: z.string().trim().max(2000).default(''),
        delegateToUserId: z.number().int().positive().optional(),
      });
      const input = schema.parse(req.body);
      const u = req.user!;

      const approval = db.prepare('SELECT * FROM approval_requests WHERE id = ?').get(id) as
        | {
            id: number;
            approval_code: string;
            route_id: number;
            title: string;
            requester_id: number;
            current_step_order: number;
            status: string;
            delegated_to_id: number | null;
          }
        | undefined;
      if (!approval) throw new HttpError(404, 'Approval request not found', 'NOT_FOUND');

      if (!['pending', 'in_review', 'escalated'].includes(approval.status)) {
        throw new HttpError(400, `Cannot act on approval in status "${approval.status}".`, 'INVALID_STATE');
      }

      const step = db
        .prepare('SELECT * FROM approval_route_steps WHERE route_id = ? AND step_order = ?')
        .get(approval.route_id, approval.current_step_order) as
        | {
            step_order: number;
            approver_role_id: number | null;
            specific_approver_id: number | null;
            require_separation_of_duties: number;
          }
        | undefined;
      if (!step) throw new HttpError(400, 'Approval step definition missing.', 'STEP_MISSING');

      // Enforce Separation of Duties strictly on the server
      if (step.require_separation_of_duties && approval.requester_id === u.id) {
        recordAuditLog(db, {
          actorId: u.id,
          actorEmail: u.email,
          action: 'SEPARATION_OF_DUTIES_VIOLATION_BLOCKED',
          entityType: 'approval_request',
          entityId: id,
          ipAddress: req.clientIp,
          severity: 'security',
        });
        throw new HttpError(
          403,
          'Separation of duties violation: You cannot approve or act on your own submission.',
          'SOD_VIOLATION'
        );
      }

      const authorizedForStep =
        step.approver_role_id === u.roleId ||
        step.specific_approver_id === u.id ||
        approval.delegated_to_id === u.id;

      if (!authorizedForStep) {
        throw new HttpError(
          403,
          'You are not an authorized approver for the current approval step.',
          'NOT_STEP_APPROVER'
        );
      }

      if (['reject', 'return'].includes(input.decision) && input.comments.trim().length < 3) {
        throw new HttpError(400, 'Comments are required when rejecting or returning for revision.', 'COMMENTS_REQUIRED');
      }

      const nextResult = withTransaction(db, () => {
        db.prepare(
          `INSERT INTO approval_actions (approval_request_id, step_order, actor_id, decision, comments)
           VALUES (?, ?, ?, ?, ?)`
        ).run(id, approval.current_step_order, u.id, input.decision, input.comments);

        let nextStatus = approval.status;
        let nextStep = approval.current_step_order;
        let nextDelegate = approval.delegated_to_id;

        if (input.decision === 'reject') {
          nextStatus = 'rejected';
        } else if (input.decision === 'return') {
          nextStatus = 'returned';
        } else if (input.decision === 'escalate') {
          nextStatus = 'escalated';
        } else if (input.decision === 'delegate') {
          if (!input.delegateToUserId || input.delegateToUserId === approval.requester_id) {
            throw new HttpError(400, 'Valid delegate user (distinct from requester) is required.', 'INVALID_DELEGATE');
          }
          nextDelegate = input.delegateToUserId;
          nextStatus = 'in_review';
        } else if (input.decision === 'approve' || input.decision === 'recommend') {
          const followingStep = db
            .prepare('SELECT * FROM approval_route_steps WHERE route_id = ? AND step_order = ?')
            .get(approval.route_id, approval.current_step_order + 1) as
            | { step_order: number }
            | undefined;

          if (followingStep) {
            nextStep = followingStep.step_order;
            nextStatus = 'in_review';
            nextDelegate = null;
          } else {
            nextStatus = 'approved';
            nextDelegate = null;
          }
        }

        db.prepare(
          `UPDATE approval_requests
           SET status = ?, current_step_order = ?, delegated_to_id = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(nextStatus, nextStep, nextDelegate, id);

        createNotification(db, {
          userId: approval.requester_id,
          title: `Approval ${approval.approval_code}: ${nextStatus}`,
          body: `${u.fullName} recorded "${input.decision}" on "${approval.title}".`,
          category: 'approval',
          linkPath: '/approvals',
        });

        recordAuditLog(db, {
          actorId: u.id,
          actorEmail: u.email,
          action: `APPROVAL_${input.decision.toUpperCase()}`,
          entityType: 'approval_request',
          entityId: id,
          details: { step: approval.current_step_order, nextStatus, nextStep },
          ipAddress: req.clientIp,
        });

        return { status: nextStatus, currentStepOrder: nextStep };
      });

      res.json(nextResult);
    })
  );

  return router;
}
