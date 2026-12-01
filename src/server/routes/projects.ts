import { Router } from 'express';
import { z } from 'zod';
import type { AppDb } from '../db/connection.ts';
import { withTransaction } from '../db/connection.ts';
import {
  generateSequentialCode,
  recordAuditLog,
  requireAuth,
  requirePermission,
} from '../middleware/auth.ts';
import { asyncHandler, HttpError } from '../middleware/errorHandler.ts';

function assertCanModifyProject(
  db: AppDb,
  projectId: number,
  u: NonNullable<Express.Request['user']>
): void {
  const project = db
    .prepare('SELECT id, project_manager_id, department_id FROM projects WHERE id = ?')
    .get(projectId) as { id: number; project_manager_id: number; department_id: number } | undefined;
  if (!project) throw new HttpError(404, 'Project not found', 'NOT_FOUND');

  if (['sys_admin', 'management'].includes(u.roleCode)) return;
  if (project.project_manager_id === u.id) return;
  if (u.primaryDepartmentId && project.department_id === u.primaryDepartmentId) return;

  const member = db
    .prepare('SELECT 1 as ok FROM project_members WHERE project_id = ? AND user_id = ?')
    .get(projectId, u.id);
  if (member) return;

  throw new HttpError(403, 'You do not have permission to modify this project.', 'FORBIDDEN');
}

export function createProjectsRouter(db: AppDb): Router {
  const router = Router();
  router.use(requireAuth(db));

  router.get(
    '/',
    requirePermission('projects.read'),
    asyncHandler((req, res) => {
      const status = req.query.status ? String(req.query.status) : null;
      const departmentId = req.query.departmentId ? Number(req.query.departmentId) : null;
      let sql = `
        SELECT p.*, u.full_name as manager_name, d.name as department_name,
               (SELECT COUNT(*) FROM project_milestones pm WHERE pm.project_id = p.id) as total_milestones,
               (SELECT COUNT(*) FROM project_milestones pm WHERE pm.project_id = p.id AND pm.status = 'completed') as completed_milestones,
               (SELECT COUNT(*) FROM project_risks_issues pri WHERE pri.project_id = p.id AND pri.status IN ('open', 'mitigating')) as open_risks_count
        FROM projects p
        JOIN users u ON u.id = p.project_manager_id
        JOIN departments d ON d.id = p.department_id
        WHERE 1 = 1
      `;
      const params: Array<string | number> = [];
      if (status) {
        sql += ' AND p.status = ?';
        params.push(status);
      }
      if (departmentId) {
        sql += ' AND p.department_id = ?';
        params.push(departmentId);
      }
      sql += ' ORDER BY p.created_at DESC';
      res.json({ projects: db.prepare(sql).all(...params) });
    })
  );

  router.post(
    '/',
    requirePermission('projects.write'),
    asyncHandler((req, res) => {
      const schema = z.object({
        title: z.string().trim().min(3).max(200),
        charterSummary: z.string().trim().max(4000).default(''),
        objectives: z.string().trim().max(4000).default(''),
        deliverables: z.string().trim().max(4000).default(''),
        departmentId: z.number().int().positive().optional(),
        projectManagerId: z.number().int().positive().optional(),
        startDate: z.string().nullable().optional(),
        targetEndDate: z.string().nullable().optional(),
        budgetReference: z.string().trim().max(120).default(''),
        memberIds: z.array(z.number().int().positive()).optional(),
      });
      const input = schema.parse(req.body);
      const u = req.user!;
      const deptId = input.departmentId ?? u.primaryDepartmentId;
      if (!deptId) throw new HttpError(400, 'Department ID is required.', 'DEPT_REQUIRED');

      const projectId = withTransaction(db, () => {
        const code = generateSequentialCode(db, 'PRJ', 'projects', 'project_code');
        const info = db
          .prepare(
            `INSERT INTO projects (project_code, title, charter_summary, objectives, deliverables, project_manager_id, department_id, start_date, target_end_date, budget_reference)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            code,
            input.title,
            input.charterSummary,
            input.objectives,
            input.deliverables,
            input.projectManagerId ?? u.id,
            deptId,
            input.startDate ?? null,
            input.targetEndDate ?? null,
            input.budgetReference
          );

        const pId = Number(info.lastInsertRowid);
        db.prepare(`INSERT OR IGNORE INTO project_members (project_id, user_id, role_label) VALUES (?, ?, 'Project Manager')`).run(
          pId,
          input.projectManagerId ?? u.id
        );
        if (input.memberIds?.length) {
          const addM = db.prepare(`INSERT OR IGNORE INTO project_members (project_id, user_id, role_label) VALUES (?, ?, 'Team Member')`);
          for (const mId of input.memberIds) addM.run(pId, mId);
        }

        recordAuditLog(db, {
          actorId: u.id,
          actorEmail: u.email,
          action: 'PROJECT_CREATED',
          entityType: 'project',
          entityId: pId,
          details: { code, title: input.title },
          ipAddress: req.clientIp,
        });
        return pId;
      });

      res.status(201).json({ project: db.prepare('SELECT * FROM projects WHERE id = ?').get(projectId) });
    })
  );

  router.get(
    '/:id',
    requirePermission('projects.read'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const project = db
        .prepare(
          `SELECT p.*, u.full_name as manager_name, d.name as department_name
           FROM projects p
           JOIN users u ON u.id = p.project_manager_id
           JOIN departments d ON d.id = p.department_id
           WHERE p.id = ?`
        )
        .get(id);
      if (!project) throw new HttpError(404, 'Project not found', 'NOT_FOUND');

      const members = db
        .prepare(
          `SELECT pm.role_label, u.id, u.full_name, u.employee_code
           FROM project_members pm
           JOIN users u ON u.id = pm.user_id
           WHERE pm.project_id = ?`
        )
        .all(id);

      const milestones = db
        .prepare('SELECT * FROM project_milestones WHERE project_id = ? ORDER BY sort_order ASC, due_date ASC')
        .all(id);

      const risksAndIssues = db
        .prepare(
          `SELECT pri.*, u.full_name as owner_name
           FROM project_risks_issues pri
           LEFT JOIN users u ON u.id = pri.owner_id
           WHERE pri.project_id = ?
           ORDER BY pri.created_at DESC`
        )
        .all(id);

      const linkedTasks = db
        .prepare(
          `SELECT t.id, t.task_code, t.title, t.status, t.priority, t.due_date, a.full_name as assignee_name
           FROM tasks t
           LEFT JOIN users a ON a.id = t.assignee_id
           WHERE t.project_id = ? AND t.deleted_at IS NULL`
        )
        .all(id);

      res.json({ project, members, milestones, risksAndIssues, linkedTasks });
    })
  );

  router.patch(
    '/:id',
    requirePermission('projects.write'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const schema = z.object({
        status: z.enum(['planning', 'active', 'on_hold', 'completed', 'closed']).optional(),
        evaluationNotes: z.string().max(4000).optional(),
        closureNotes: z.string().max(4000).optional(),
      });
      const input = schema.parse(req.body);
      assertCanModifyProject(db, id, req.user!);
      db.prepare(
        `UPDATE projects
         SET status = COALESCE(?, status),
             evaluation_notes = COALESCE(?, evaluation_notes),
             closure_notes = COALESCE(?, closure_notes),
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(input.status ?? null, input.evaluationNotes ?? null, input.closureNotes ?? null, id);

      res.json({ success: true });
    })
  );

  router.post(
    '/:id/milestones',
    requirePermission('projects.write'),
    asyncHandler((req, res) => {
      const projectId = Number(req.params.id);
      const schema = z.object({
        title: z.string().trim().min(2).max(200),
        description: z.string().trim().max(1000).default(''),
        dueDate: z.string().nullable().optional(),
        dependencyMilestoneId: z.number().int().positive().nullable().optional(),
      });
      const input = schema.parse(req.body);
      assertCanModifyProject(db, projectId, req.user!);
      const info = db
        .prepare(
          `INSERT INTO project_milestones (project_id, title, description, due_date, dependency_milestone_id)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(projectId, input.title, input.description, input.dueDate ?? null, input.dependencyMilestoneId ?? null);

      res.status(201).json({ id: Number(info.lastInsertRowid) });
    })
  );

  router.patch(
    '/:id/milestones/:milestoneId',
    requirePermission('projects.write'),
    asyncHandler((req, res) => {
      const projectId = Number(req.params.id);
      const milestoneId = Number(req.params.milestoneId);
      const { status } = z.object({ status: z.enum(['pending', 'in_progress', 'completed', 'delayed']) }).parse(req.body);
      assertCanModifyProject(db, projectId, req.user!);
      const info = db
        .prepare('UPDATE project_milestones SET status = ? WHERE id = ? AND project_id = ?')
        .run(status, milestoneId, projectId);
      if (info.changes === 0) throw new HttpError(404, 'Milestone not found', 'NOT_FOUND');
      res.json({ success: true });
    })
  );

  router.post(
    '/:id/risks-issues',
    requirePermission('projects.write'),
    asyncHandler((req, res) => {
      const projectId = Number(req.params.id);
      const schema = z.object({
        entryType: z.enum(['risk', 'issue']),
        title: z.string().trim().min(2).max(200),
        description: z.string().trim().max(2000).default(''),
        severity: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
        mitigationPlan: z.string().trim().max(2000).default(''),
      });
      const input = schema.parse(req.body);
      assertCanModifyProject(db, projectId, req.user!);
      const info = db
        .prepare(
          `INSERT INTO project_risks_issues (project_id, entry_type, title, description, severity, mitigation_plan, owner_id)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(projectId, input.entryType, input.title, input.description, input.severity, input.mitigationPlan, req.user!.id);

      res.status(201).json({ id: Number(info.lastInsertRowid) });
    })
  );

  return router;
}
