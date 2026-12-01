import { Router } from 'express';
import { z } from 'zod';
import type { AppDb } from '../db/connection.ts';
import { withTransaction } from '../db/connection.ts';
import { buildFtsMatchQuery } from '../db/fts.ts';
import {
  createNotification,
  generateSequentialCode,
  recordAuditLog,
  requireAuth,
  requirePermission,
} from '../middleware/auth.ts';
import { asyncHandler, HttpError } from '../middleware/errorHandler.ts';
import { getUserDepartmentIds, isOrgWideElevated } from '../security/rbac.ts';

const VALID_STATUS_TRANSITIONS: Record<string, string[]> = {
  todo: ['in_progress', 'blocked', 'cancelled'],
  in_progress: ['todo', 'in_review', 'blocked', 'completed', 'cancelled'],
  in_review: ['in_progress', 'completed', 'blocked', 'cancelled'],
  blocked: ['todo', 'in_progress', 'cancelled'],
  completed: ['in_progress'],
  cancelled: ['todo'],
};

function canAccessTask(
  db: AppDb,
  task: { department_id: number; creator_id: number; assignee_id: number | null },
  u: NonNullable<Express.Request['user']>
): boolean {
  if (isOrgWideElevated(u)) {
    return true;
  }
  if (task.creator_id === u.id || task.assignee_id === u.id) return true;
  if (getUserDepartmentIds(u).includes(task.department_id)) return true;
  if (task.assignee_id) {
    const sup = db.prepare('SELECT supervisor_id FROM users WHERE id = ?').get(task.assignee_id) as
      | { supervisor_id: number | null }
      | undefined;
    if (sup?.supervisor_id === u.id) return true;
  }
  return false;
}

const WEEKDAY_MAP: Record<string, number> = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

export function computeNextRecurrenceDate(baseDateStr: string | null | undefined, rule: string): string {
  const base = baseDateStr && /^\d{4}-\d{2}-\d{2}/.test(baseDateStr)
    ? new Date(`${baseDateStr.slice(0, 10)}T00:00:00Z`)
    : new Date();
  const next = new Date(Date.UTC(base.getUTCFullYear(), base.getUTCMonth(), base.getUTCDate()));
  const r = String(rule || '').toLowerCase();

  if (r.includes('daily') || r.includes('every day')) {
    next.setUTCDate(next.getUTCDate() + 1);
  } else if (r.includes('biweekly') || r.includes('bi-weekly') || r.includes('every 2 week') || r.includes('fortnight')) {
    next.setUTCDate(next.getUTCDate() + 14);
  } else if (r.includes('quarter')) {
    next.setUTCMonth(next.getUTCMonth() + 3);
  } else if (r.includes('month')) {
    next.setUTCMonth(next.getUTCMonth() + 1);
  } else if (r.includes('year') || r.includes('annual')) {
    next.setUTCFullYear(next.getUTCFullYear() + 1);
  } else {
    const matchedDay = Object.keys(WEEKDAY_MAP).find((day) => r.includes(day));
    if (matchedDay) {
      const targetDow = WEEKDAY_MAP[matchedDay];
      const delta = ((targetDow - next.getUTCDay() + 7) % 7) || 7;
      next.setUTCDate(next.getUTCDate() + delta);
    } else {
      next.setUTCDate(next.getUTCDate() + 7);
    }
  }
  return next.toISOString().slice(0, 10);
}

export interface RecurringTaskRow {
  id: number;
  task_code: string;
  title: string;
  description: string;
  task_scope: string;
  department_id: number;
  creator_id: number;
  assignee_id: number | null;
  priority: string;
  due_date: string | null;
  is_recurring: number;
  recurrence_rule: string;
  project_id: number | null;
}

export function spawnNextRecurringTask(
  db: AppDb,
  source: RecurringTaskRow,
  actorId: number | null
): number | null {
  if (!source.is_recurring) return null;

  // Idempotent guard: do not duplicate if a child occurrence already exists
  const alreadySpawned = db
    .prepare('SELECT id FROM tasks WHERE parent_task_id = ? AND deleted_at IS NULL LIMIT 1')
    .get(source.id) as { id: number } | undefined;
  if (alreadySpawned) return null;

  const nextDue = computeNextRecurrenceDate(source.due_date, source.recurrence_rule);
  const today = new Date().toISOString().slice(0, 10);

  return withTransaction(db, () => {
    const taskCode = generateSequentialCode(db, 'TSK', 'tasks', 'task_code');
    const info = db
      .prepare(
        `INSERT INTO tasks (
           task_code, title, description, task_scope, department_id, creator_id, assignee_id,
           priority, status, start_date, due_date, is_recurring, recurrence_rule, parent_task_id, project_id
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'todo', ?, ?, 1, ?, ?, ?)`
      )
      .run(
        taskCode,
        source.title,
        source.description,
        source.task_scope,
        source.department_id,
        source.creator_id,
        source.assignee_id,
        source.priority,
        today,
        nextDue,
        source.recurrence_rule || 'Weekly',
        source.id,
        source.project_id ?? null
      );

    const newTaskId = Number(info.lastInsertRowid);

    // Clone checklist items (reset to unchecked)
    const items = db
      .prepare('SELECT label, sort_order FROM task_checklists WHERE task_id = ? ORDER BY sort_order ASC, id ASC')
      .all(source.id) as Array<{ label: string; sort_order: number }>;
    const insItem = db.prepare('INSERT INTO task_checklists (task_id, label, sort_order) VALUES (?, ?, ?)');
    for (const item of items) {
      insItem.run(newTaskId, item.label, item.sort_order);
    }

    db.prepare(
      `INSERT INTO task_history (task_id, actor_id, action, field_name, old_value, new_value)
       VALUES (?, ?, 'AUTO_SPAWNED_RECURRENCE', 'parent_task_id', ?, ?)`
    ).run(newTaskId, actorId ?? source.creator_id, source.task_code, nextDue);

    if (source.assignee_id) {
      createNotification(db, {
        userId: source.assignee_id,
        title: `Recurring Task Scheduled: ${taskCode}`,
        body: `"${source.title}" has been scheduled for its next cycle (due ${nextDue}).`,
        category: 'task',
        linkPath: `/tasks/${newTaskId}`,
      });
    }

    return newTaskId;
  });
}

export function createTasksRouter(db: AppDb): Router {
  const router = Router();
  router.use(requireAuth(db));

  router.get(
    '/',
    requirePermission('tasks.read'),
    asyncHandler((req, res) => {
      const u = req.user!;
      const scope = String(req.query.scope || 'my');
      const status = req.query.status ? String(req.query.status) : null;
      const priority = req.query.priority ? String(req.query.priority) : null;
      const departmentId = req.query.departmentId ? Number(req.query.departmentId) : null;
      const overdueOnly = req.query.overdue === 'true';
      const search = String(req.query.search || '').trim().toLowerCase();

      let sql = `
        SELECT t.*,
               d.name as department_name, d.code as department_code,
               c.full_name as creator_name,
               a.full_name as assignee_name,
               v.full_name as verifier_name,
               (SELECT COUNT(*) FROM task_checklists tc WHERE tc.task_id = t.id) as checklist_total,
               (SELECT COUNT(*) FROM task_checklists tc WHERE tc.task_id = t.id AND tc.is_completed = 1) as checklist_done,
               (SELECT COUNT(*) FROM tasks sub WHERE sub.parent_task_id = t.id AND sub.deleted_at IS NULL) as subtask_count
        FROM tasks t
        JOIN departments d ON d.id = t.department_id
        JOIN users c ON c.id = t.creator_id
        LEFT JOIN users a ON a.id = t.assignee_id
        LEFT JOIN users v ON v.id = t.verified_by
        WHERE t.deleted_at IS NULL
      `;
      const params: Array<string | number> = [];

      const hasOrgWideScope = isOrgWideElevated(u);
      const userDeptIds = getUserDepartmentIds(u);
      const deptPlaceholders = userDeptIds.length > 0 ? userDeptIds.map(() => '?').join(', ') : '-1';
      const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 200);
      const offset = Math.max(Number(req.query.offset) || 0, 0);

      if (scope === 'my') {
        sql += ' AND (t.assignee_id = ? OR t.creator_id = ?)';
        params.push(u.id, u.id);
      } else if (scope === 'team') {
        sql += ` AND (t.department_id IN (${deptPlaceholders}) OR t.assignee_id IN (SELECT id FROM users WHERE supervisor_id = ?))`;
        params.push(...userDeptIds, u.id);
      } else if (scope === 'department') {
        if (hasOrgWideScope) {
          const targetDept = departmentId ?? u.primaryDepartmentId ?? -1;
          sql += ' AND t.department_id = ?';
          params.push(targetDept);
        } else if (departmentId && userDeptIds.includes(departmentId)) {
          sql += ' AND t.department_id = ?';
          params.push(departmentId);
        } else {
          sql += ` AND t.department_id IN (${deptPlaceholders})`;
          params.push(...userDeptIds);
        }
      } else if (scope === 'all') {
        if (!hasOrgWideScope) {
          sql += ` AND (t.department_id IN (${deptPlaceholders}) OR t.assignee_id = ? OR t.creator_id = ?)`;
          params.push(...userDeptIds, u.id, u.id);
        }
      }

      if (departmentId && scope !== 'department') {
        sql += ' AND t.department_id = ?';
        params.push(departmentId);
      }
      if (status) {
        sql += ' AND t.status = ?';
        params.push(status);
      }
      if (priority) {
        sql += ' AND t.priority = ?';
        params.push(priority);
      }
      if (overdueOnly) {
        sql += ` AND t.due_date IS NOT NULL AND t.due_date < datetime('now') AND t.status NOT IN ('completed', 'cancelled')`;
      }
      if (search) {
        const ftsQ = buildFtsMatchQuery(search);
        if (ftsQ) {
          sql += ' AND (t.id IN (SELECT rowid FROM tasks_fts WHERE tasks_fts MATCH ?) OR LOWER(t.task_code) LIKE ?)';
          params.push(ftsQ, `%${search}%`);
        } else {
          sql += ' AND (LOWER(t.title) LIKE ? OR LOWER(t.task_code) LIKE ? OR LOWER(t.description) LIKE ?)';
          const like = `%${search}%`;
          params.push(like, like, like);
        }
      }

      const whereIndex = sql.indexOf('WHERE t.deleted_at IS NULL');
      const total = (
        db.prepare(`SELECT COUNT(*) as total FROM tasks t ${sql.slice(whereIndex)}`).get(...params) as {
          total: number;
        }
      ).total;

      sql += ' ORDER BY CASE WHEN t.due_date IS NULL THEN 1 ELSE 0 END, t.due_date ASC, t.created_at DESC LIMIT ? OFFSET ?';
      params.push(limit, offset);
      const tasks = db.prepare(sql).all(...params);
      res.json({ tasks, total, pagination: { limit, offset, total } });
    })
  );

  router.post(
    '/',
    requirePermission('tasks.write'),
    asyncHandler((req, res) => {
      const schema = z.object({
        title: z.string().trim().min(2).max(200),
        description: z.string().trim().max(4000).default(''),
        taskScope: z.enum(['individual', 'team', 'department']).default('individual'),
        departmentId: z.number().int().positive().optional(),
        assigneeId: z.number().int().positive().nullable().optional(),
        priority: z.enum(['low', 'medium', 'high', 'critical']).default('medium'),
        startDate: z.string().nullable().optional(),
        dueDate: z.string().nullable().optional(),
        isRecurring: z.boolean().default(false),
        recurrenceRule: z.string().max(100).default(''),
        parentTaskId: z.number().int().positive().nullable().optional(),
        projectId: z.number().int().positive().nullable().optional(),
        requestId: z.number().int().positive().nullable().optional(),
        checklistItems: z.array(z.string().trim().min(1).max(200)).optional(),
        dependsOnTaskIds: z.array(z.number().int().positive()).optional(),
      });
      const input = schema.parse(req.body);
      const u = req.user!;
      const deptId = input.departmentId ?? u.primaryDepartmentId;
      if (!deptId) {
        throw new HttpError(400, 'Department ID is required for task creation.', 'DEPT_REQUIRED');
      }
      if (!isOrgWideElevated(u) && !getUserDepartmentIds(u).includes(deptId)) {
        throw new HttpError(
          403,
          'You can only create tasks within your assigned department(s).',
          'FORBIDDEN'
        );
      }
      const deptExists = db.prepare('SELECT id FROM departments WHERE id = ?').get(deptId);
      if (!deptExists) {
        throw new HttpError(400, 'Referenced department does not exist.', 'REFERENCE_ERROR');
      }
      if (input.projectId) {
        const projExists = db.prepare('SELECT id FROM projects WHERE id = ?').get(input.projectId);
        if (!projExists) {
          throw new HttpError(400, 'Referenced project does not exist.', 'REFERENCE_ERROR');
        }
      }
      if (input.requestId) {
        const reqExists = db.prepare('SELECT id FROM requests WHERE id = ?').get(input.requestId);
        if (!reqExists) {
          throw new HttpError(400, 'Referenced request does not exist.', 'REFERENCE_ERROR');
        }
      }
      if (input.parentTaskId) {
        const parentExists = db
          .prepare('SELECT id FROM tasks WHERE id = ? AND deleted_at IS NULL')
          .get(input.parentTaskId);
        if (!parentExists) {
          throw new HttpError(400, 'Referenced parent task does not exist.', 'REFERENCE_ERROR');
        }
      }
      if (input.assigneeId) {
        const assigneeExists = db
          .prepare(`SELECT id FROM users WHERE id = ? AND status = 'active'`)
          .get(input.assigneeId);
        if (!assigneeExists) {
          throw new HttpError(400, 'Referenced assignee does not exist or is inactive.', 'REFERENCE_ERROR');
        }
      }

      const taskId = withTransaction(db, () => {
        const taskCode = generateSequentialCode(db, 'TSK', 'tasks', 'task_code');
        const info = db
          .prepare(
            `INSERT INTO tasks (task_code, title, description, task_scope, department_id, creator_id, assignee_id, priority, start_date, due_date, is_recurring, recurrence_rule, parent_task_id, project_id, request_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            taskCode,
            input.title,
            input.description,
            input.taskScope,
            deptId,
            u.id,
            input.assigneeId ?? u.id,
            input.priority,
            input.startDate ?? null,
            input.dueDate ?? null,
            input.isRecurring ? 1 : 0,
            input.recurrenceRule,
            input.parentTaskId ?? null,
            input.projectId ?? null,
            input.requestId ?? null
          );

        const newId = Number(info.lastInsertRowid);

        if (input.checklistItems?.length) {
          const insertCheck = db.prepare(
            `INSERT INTO task_checklists (task_id, label, sort_order) VALUES (?, ?, ?)`
          );
          input.checklistItems.forEach((label, idx) => insertCheck.run(newId, label, idx));
        }

        if (input.dependsOnTaskIds?.length) {
          const insertDep = db.prepare(
            `INSERT OR IGNORE INTO task_dependencies (task_id, depends_on_task_id, dependency_type) VALUES (?, ?, 'blocks')`
          );
          for (const depId of input.dependsOnTaskIds) {
            if (depId !== newId) insertDep.run(newId, depId);
          }
        }

        db.prepare(
          `INSERT INTO task_history (task_id, actor_id, action, new_value) VALUES (?, ?, 'CREATED', ?)`
        ).run(newId, u.id, taskCode);

        const targetAssignee = input.assigneeId ?? u.id;
        if (targetAssignee !== u.id) {
          createNotification(db, {
            userId: targetAssignee,
            title: `Task Assigned: ${taskCode}`,
            body: `${u.fullName} assigned you "${input.title}".`,
            category: 'task',
            linkPath: `/tasks/${newId}`,
          });
        }

        recordAuditLog(db, {
          actorId: u.id,
          actorEmail: u.email,
          action: 'TASK_CREATED',
          entityType: 'task',
          entityId: newId,
          details: { taskCode, title: input.title },
          ipAddress: req.clientIp,
        });

        return newId;
      });

      const created = db.prepare('SELECT * FROM tasks WHERE id = ?').get(taskId);
      res.status(201).json({ task: created });
    })
  );

  router.post(
    '/bulk',
    requirePermission('tasks.write'),
    asyncHandler((req, res) => {
      const schema = z
        .object({
          taskIds: z.array(z.number().int().positive()).min(1).max(100),
          status: z.enum(['todo', 'in_progress', 'in_review', 'blocked', 'completed', 'cancelled']).optional(),
          priority: z.enum(['low', 'medium', 'high', 'critical']).optional(),
          assigneeId: z.number().int().positive().nullable().optional(),
        })
        .refine(
          (val) => val.status !== undefined || val.priority !== undefined || val.assigneeId !== undefined,
          { message: 'Provide at least one field to update (status, priority, or assigneeId).' }
        );
      const input = schema.parse(req.body);
      const u = req.user!;
      const uniqueIds = Array.from(new Set(input.taskIds));

      if (input.assigneeId) {
        const assigneeExists = db
          .prepare(`SELECT id FROM users WHERE id = ? AND status = 'active'`)
          .get(input.assigneeId);
        if (!assigneeExists) {
          throw new HttpError(400, 'Selected assignee is not an active staff member.', 'INVALID_ASSIGNEE');
        }
      }

      const updatedIds: number[] = [];
      const skipped: Array<{ id: number; reason: string }> = [];
      const completedRecurringCandidates: RecurringTaskRow[] = [];

      withTransaction(db, () => {
        for (const taskId of uniqueIds) {
          const existing = db
            .prepare('SELECT * FROM tasks WHERE id = ? AND deleted_at IS NULL')
            .get(taskId) as unknown as
            | (RecurringTaskRow & {
                status: string;
                completed_at: string | null;
              })
            | undefined;

          if (!existing) {
            skipped.push({ id: taskId, reason: 'Not found' });
            continue;
          }
          if (!canAccessTask(db, existing, u)) {
            skipped.push({ id: taskId, reason: 'Forbidden' });
            continue;
          }

          if (input.status && input.status !== existing.status) {
            const allowed = VALID_STATUS_TRANSITIONS[existing.status] || [];
            if (!allowed.includes(input.status)) {
              skipped.push({
                id: taskId,
                reason: `Cannot transition from ${existing.status} to ${input.status}`,
              });
              continue;
            }
          }

          const nextStatus = input.status ?? existing.status;
          const nextPriority = input.priority ?? existing.priority;
          const nextAssignee = input.assigneeId !== undefined ? input.assigneeId : existing.assignee_id;
          const completedAt =
            input.status === 'completed'
              ? new Date().toISOString()
              : input.status
                ? null
                : existing.completed_at;

          db.prepare(
            `UPDATE tasks
             SET status = ?, priority = ?, assignee_id = ?, completed_at = ?, updated_at = datetime('now')
             WHERE id = ?`
          ).run(nextStatus, nextPriority, nextAssignee, completedAt, taskId);

          if (input.status && input.status !== existing.status) {
            db.prepare(
              `INSERT INTO task_history (task_id, actor_id, action, field_name, old_value, new_value)
               VALUES (?, ?, 'BULK_STATUS_CHANGED', 'status', ?, ?)`
            ).run(taskId, u.id, existing.status, nextStatus);
          }
          if (input.priority && input.priority !== existing.priority) {
            db.prepare(
              `INSERT INTO task_history (task_id, actor_id, action, field_name, old_value, new_value)
               VALUES (?, ?, 'BULK_PRIORITY_CHANGED', 'priority', ?, ?)`
            ).run(taskId, u.id, existing.priority, nextPriority);
          }
          if (input.assigneeId !== undefined && input.assigneeId !== existing.assignee_id) {
            db.prepare(
              `INSERT INTO task_history (task_id, actor_id, action, field_name, old_value, new_value)
               VALUES (?, ?, 'BULK_REASSIGNED', 'assignee_id', ?, ?)`
            ).run(taskId, u.id, String(existing.assignee_id ?? ''), String(nextAssignee ?? ''));

            if (nextAssignee && nextAssignee !== u.id) {
              createNotification(db, {
                userId: nextAssignee,
                title: `Task Assigned: ${existing.task_code}`,
                body: `${u.fullName} assigned you "${existing.title}".`,
                category: 'task',
                linkPath: `/tasks/${taskId}`,
              });
            }
          }

          if (input.status === 'completed' && existing.status !== 'completed' && existing.is_recurring) {
            completedRecurringCandidates.push({
              ...existing,
              priority: nextPriority,
              assignee_id: nextAssignee,
            });
          }

          updatedIds.push(taskId);
        }
      });

      const spawnedRecurringIds: number[] = [];
      for (const candidate of completedRecurringCandidates) {
        const nextId = spawnNextRecurringTask(db, candidate, u.id);
        if (nextId) spawnedRecurringIds.push(nextId);
      }

      if (updatedIds.length > 0) {
        recordAuditLog(db, {
          actorId: u.id,
          actorEmail: u.email,
          action: 'TASKS_BULK_UPDATED',
          entityType: 'task',
          entityId: updatedIds.join(','),
          details: {
            count: updatedIds.length,
            status: input.status,
            priority: input.priority,
            assigneeId: input.assigneeId,
            skippedCount: skipped.length,
          },
          ipAddress: req.clientIp,
        });
      }

      res.json({
        updatedCount: updatedIds.length,
        updatedIds,
        skipped,
        spawnedRecurringIds,
      });
    })
  );

  router.get(
    '/:id',
    requirePermission('tasks.read'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const task = db
        .prepare(
          `SELECT t.*, d.name as department_name, c.full_name as creator_name,
                  a.full_name as assignee_name, v.full_name as verifier_name
           FROM tasks t
           JOIN departments d ON d.id = t.department_id
           JOIN users c ON c.id = t.creator_id
           LEFT JOIN users a ON a.id = t.assignee_id
           LEFT JOIN users v ON v.id = t.verified_by
           WHERE t.id = ? AND t.deleted_at IS NULL`
        )
        .get(id) as
        | { department_id: number; creator_id: number; assignee_id: number | null; [key: string]: unknown }
        | undefined;

      if (!task) throw new HttpError(404, 'Task not found', 'NOT_FOUND');
      if (!canAccessTask(db, task, req.user!)) {
        throw new HttpError(403, 'You do not have permission to view this task.', 'FORBIDDEN');
      }

      const checklists = db
        .prepare(
          `SELECT tc.*, u.full_name as completed_by_name
           FROM task_checklists tc
           LEFT JOIN users u ON u.id = tc.completed_by
           WHERE tc.task_id = ?
           ORDER BY tc.sort_order ASC, tc.id ASC`
        )
        .all(id);

      const subtasks = db
        .prepare(
          `SELECT t.*, a.full_name as assignee_name
           FROM tasks t
           LEFT JOIN users a ON a.id = t.assignee_id
           WHERE t.parent_task_id = ? AND t.deleted_at IS NULL`
        )
        .all(id);

      const dependencies = db
        .prepare(
          `SELECT td.*, t.task_code, t.title, t.status
           FROM task_dependencies td
           JOIN tasks t ON t.id = td.depends_on_task_id
           WHERE td.task_id = ?`
        )
        .all(id);

      const comments = db
        .prepare(
          `SELECT tc.*, u.full_name as author_name, u.employee_code
           FROM task_comments tc
           JOIN users u ON u.id = tc.user_id
           WHERE tc.task_id = ?
           ORDER BY tc.created_at ASC`
        )
        .all(id);

      const history = db
        .prepare(
          `SELECT th.*, u.full_name as actor_name
           FROM task_history th
           JOIN users u ON u.id = th.actor_id
           WHERE th.task_id = ?
           ORDER BY th.created_at DESC`
        )
        .all(id);

      res.json({ task, checklists, subtasks, dependencies, comments, history });
    })
  );

  router.patch(
    '/:id',
    requirePermission('tasks.write'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const schema = z.object({
        title: z.string().trim().min(2).max(200).optional(),
        description: z.string().trim().max(4000).optional(),
        status: z.enum(['todo', 'in_progress', 'in_review', 'blocked', 'completed', 'cancelled']).optional(),
        priority: z.enum(['low', 'medium', 'high', 'critical']).optional(),
        assigneeId: z.number().int().positive().nullable().optional(),
        dueDate: z.string().nullable().optional(),
      });
      const input = schema.parse(req.body);
      const u = req.user!;

      const existing = db.prepare('SELECT * FROM tasks WHERE id = ? AND deleted_at IS NULL').get(id) as
        | {
            id: number;
            task_code: string;
            status: string;
            priority: string;
            department_id: number;
            creator_id: number;
            assignee_id: number | null;
            title: string;
          }
        | undefined;
      if (!existing) throw new HttpError(404, 'Task not found', 'NOT_FOUND');
      if (!canAccessTask(db, existing, u)) {
        throw new HttpError(403, 'You do not have permission to modify this task.', 'FORBIDDEN');
      }

      if (input.status && input.status !== existing.status) {
        const allowed = VALID_STATUS_TRANSITIONS[existing.status] || [];
        if (!allowed.includes(input.status)) {
          throw new HttpError(
            400,
            `Invalid task transition from "${existing.status}" to "${input.status}".`,
            'INVALID_TRANSITION'
          );
        }

        // Enforce blocking dependencies before completing
        if (input.status === 'completed') {
          const incompleteDeps = db
            .prepare(
              `SELECT t.task_code FROM task_dependencies td
               JOIN tasks t ON t.id = td.depends_on_task_id
               WHERE td.task_id = ? AND td.dependency_type = 'blocks' AND t.status != 'completed'`
            )
            .all(id) as Array<{ task_code: string }>;
          if (incompleteDeps.length > 0) {
            throw new HttpError(
              400,
              `Cannot complete task while blocking dependencies remain open: ${incompleteDeps.map((d) => d.task_code).join(', ')}`,
              'BLOCKED_BY_DEPENDENCY'
            );
          }
        }
      }

      withTransaction(db, () => {
        const completedAtSql =
          input.status === 'completed'
            ? "datetime('now')"
            : input.status && existing.status === 'completed'
              ? 'NULL'
              : 'completed_at';

        db.prepare(
          `UPDATE tasks
           SET title = COALESCE(?, title),
               description = COALESCE(?, description),
               status = COALESCE(?, status),
               priority = COALESCE(?, priority),
               assignee_id = CASE WHEN ? THEN ? ELSE assignee_id END,
               due_date = CASE WHEN ? THEN ? ELSE due_date END,
               completed_at = ${completedAtSql},
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          input.title ?? null,
          input.description ?? null,
          input.status ?? null,
          input.priority ?? null,
          input.assigneeId !== undefined ? 1 : 0,
          input.assigneeId ?? null,
          input.dueDate !== undefined ? 1 : 0,
          input.dueDate ?? null,
          id
        );

        const logHist = db.prepare(
          `INSERT INTO task_history (task_id, actor_id, action, field_name, old_value, new_value)
           VALUES (?, ?, 'UPDATED', ?, ?, ?)`
        );

        if (input.status && input.status !== existing.status) {
          logHist.run(id, u.id, 'status', existing.status, input.status);
        }
        if (input.priority && input.priority !== existing.priority) {
          logHist.run(id, u.id, 'priority', existing.priority, input.priority);
        }
        if (input.assigneeId !== undefined && input.assigneeId !== existing.assignee_id) {
          logHist.run(id, u.id, 'assignee_id', String(existing.assignee_id ?? ''), String(input.assigneeId ?? ''));
          if (input.assigneeId && input.assigneeId !== u.id) {
            createNotification(db, {
              userId: input.assigneeId,
              title: `Task Reassigned: ${existing.task_code}`,
              body: `${u.fullName} assigned you "${existing.title}".`,
              category: 'task',
              linkPath: `/tasks/${id}`,
            });
          }
        }
      });

      recordAuditLog(db, {
        actorId: u.id,
        actorEmail: u.email,
        action: 'TASK_UPDATED',
        entityType: 'task',
        entityId: id,
        details: input,
        ipAddress: req.clientIp,
      });

      const updated = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id) as unknown as RecurringTaskRow & {
        status: string;
      };
      let nextRecurringTaskId: number | null = null;
      if (input.status === 'completed' && existing.status !== 'completed' && updated?.is_recurring) {
        nextRecurringTaskId = spawnNextRecurringTask(db, updated, u.id);
      }
      res.json({ task: updated, nextRecurringTaskId });
    })
  );

  router.post(
    '/:id/verify',
    requirePermission('tasks.verify'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const u = req.user!;
      const task = db.prepare('SELECT * FROM tasks WHERE id = ? AND deleted_at IS NULL').get(id) as
        | {
            id: number;
            status: string;
            task_code: string;
            department_id: number;
            creator_id: number;
            assignee_id: number | null;
          }
        | undefined;
      if (!task) throw new HttpError(404, 'Task not found', 'NOT_FOUND');
      if (!canAccessTask(db, task, u)) {
        throw new HttpError(403, 'You do not have permission to verify this task.', 'FORBIDDEN');
      }
      if (task.status !== 'completed' && task.status !== 'in_review') {
        throw new HttpError(400, 'Task must be in review or completed before verification.', 'INVALID_STATE');
      }

      withTransaction(db, () => {
        db.prepare(
          `UPDATE tasks SET status = 'completed', completed_at = COALESCE(completed_at, datetime('now')), verified_by = ?, verified_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`
        ).run(u.id, id);
        db.prepare(
          `INSERT INTO task_history (task_id, actor_id, action, field_name, old_value, new_value) VALUES (?, ?, 'VERIFIED', 'verified_by', '', ?)`
        ).run(id, u.id, u.fullName);
      });

      if (task.assignee_id && task.assignee_id !== u.id) {
        createNotification(db, {
          userId: task.assignee_id,
          title: `Task Verified: ${task.task_code}`,
          body: `${u.fullName} verified completion of ${task.task_code}.`,
          category: 'task',
          linkPath: `/tasks/${id}`,
        });
      }

      res.json({ verified: true });
    })
  );

  router.post(
    '/:id/escalate',
    requirePermission('tasks.verify'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const { reason } = z.object({ reason: z.string().trim().min(3).max(500) }).parse(req.body);
      const u = req.user!;
      const task = db
        .prepare('SELECT id, escalation_level, task_code, department_id, creator_id, assignee_id FROM tasks WHERE id = ? AND deleted_at IS NULL')
        .get(id) as
        | {
            id: number;
            escalation_level: number;
            task_code: string;
            department_id: number;
            creator_id: number;
            assignee_id: number | null;
          }
        | undefined;
      if (!task) throw new HttpError(404, 'Task not found', 'NOT_FOUND');
      if (!canAccessTask(db, task, u)) {
        throw new HttpError(403, 'You do not have permission to escalate this task.', 'FORBIDDEN');
      }

      const nextLevel = task.escalation_level + 1;
      withTransaction(db, () => {
        db.prepare(
          `UPDATE tasks SET escalation_level = ?, escalated_at = datetime('now'), priority = 'critical', updated_at = datetime('now') WHERE id = ?`
        ).run(nextLevel, id);
        db.prepare(
          `INSERT INTO task_history (task_id, actor_id, action, field_name, old_value, new_value) VALUES (?, ?, 'ESCALATED', 'escalation_level', ?, ?)`
        ).run(id, u.id, String(task.escalation_level), `Level ${nextLevel}: ${reason}`);
      });

      if (task.assignee_id) {
        createNotification(db, {
          userId: task.assignee_id,
          title: `Task Escalated (L${nextLevel}): ${task.task_code}`,
          body: reason,
          category: 'escalation',
          linkPath: `/tasks/${id}`,
        });
      }

      res.json({ escalationLevel: nextLevel });
    })
  );

  router.post(
    '/:id/checklists',
    requirePermission('tasks.write'),
    asyncHandler((req, res) => {
      const taskId = Number(req.params.id);
      const { label } = z.object({ label: z.string().trim().min(1).max(200) }).parse(req.body);
      const task = db
        .prepare('SELECT department_id, creator_id, assignee_id FROM tasks WHERE id = ? AND deleted_at IS NULL')
        .get(taskId) as { department_id: number; creator_id: number; assignee_id: number | null } | undefined;
      if (!task) throw new HttpError(404, 'Task not found', 'NOT_FOUND');
      if (!canAccessTask(db, task, req.user!)) {
        throw new HttpError(403, 'You do not have permission to update this task.', 'FORBIDDEN');
      }
      const info = db.prepare('INSERT INTO task_checklists (task_id, label) VALUES (?, ?)').run(taskId, label);
      res.status(201).json({ id: Number(info.lastInsertRowid) });
    })
  );

  router.patch(
    '/:id/checklists/:itemId',
    requirePermission('tasks.write'),
    asyncHandler((req, res) => {
      const taskId = Number(req.params.id);
      const itemId = Number(req.params.itemId);
      const { isCompleted } = z.object({ isCompleted: z.boolean() }).parse(req.body);
      const task = db
        .prepare('SELECT department_id, creator_id, assignee_id FROM tasks WHERE id = ? AND deleted_at IS NULL')
        .get(taskId) as { department_id: number; creator_id: number; assignee_id: number | null } | undefined;
      if (!task) throw new HttpError(404, 'Task not found', 'NOT_FOUND');
      if (!canAccessTask(db, task, req.user!)) {
        throw new HttpError(403, 'You do not have permission to update this task.', 'FORBIDDEN');
      }
      const info = db
        .prepare(
          `UPDATE task_checklists
           SET is_completed = ?,
               completed_by = ?,
               completed_at = CASE WHEN ? = 1 THEN datetime('now') ELSE NULL END
           WHERE id = ? AND task_id = ?`
        )
        .run(isCompleted ? 1 : 0, isCompleted ? req.user!.id : null, isCompleted ? 1 : 0, itemId, taskId);
      if (info.changes === 0) throw new HttpError(404, 'Checklist item not found', 'NOT_FOUND');
      res.json({ success: true });
    })
  );

  router.post(
    '/:id/comments',
    requirePermission('tasks.write'),
    asyncHandler((req, res) => {
      const taskId = Number(req.params.id);
      const { body } = z.object({ body: z.string().trim().min(1).max(2000) }).parse(req.body);
      const task = db
        .prepare('SELECT department_id, creator_id, assignee_id FROM tasks WHERE id = ? AND deleted_at IS NULL')
        .get(taskId) as { department_id: number; creator_id: number; assignee_id: number | null } | undefined;
      if (!task) throw new HttpError(404, 'Task not found', 'NOT_FOUND');
      if (!canAccessTask(db, task, req.user!)) {
        throw new HttpError(403, 'You do not have permission to comment on this task.', 'FORBIDDEN');
      }
      const info = db
        .prepare('INSERT INTO task_comments (task_id, user_id, body) VALUES (?, ?, ?)')
        .run(taskId, req.user!.id, body);
      res.status(201).json({ id: Number(info.lastInsertRowid) });
    })
  );

  router.delete(
    '/:id',
    requirePermission('tasks.write'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const u = req.user!;
      const task = db
        .prepare('SELECT creator_id, department_id, assignee_id FROM tasks WHERE id = ? AND deleted_at IS NULL')
        .get(id) as { creator_id: number; department_id: number; assignee_id: number | null } | undefined;
      if (!task) throw new HttpError(404, 'Task not found', 'NOT_FOUND');
      const canArchive =
        task.creator_id === u.id ||
        ['sys_admin', 'management'].includes(u.roleCode) ||
        (u.roleCode === 'dept_head' && u.primaryDepartmentId === task.department_id);
      if (!canArchive) {
        throw new HttpError(403, 'Only task creator, department supervisor, or admin can archive this task.', 'FORBIDDEN');
      }
      db.prepare(`UPDATE tasks SET deleted_at = datetime('now') WHERE id = ?`).run(id);
      recordAuditLog(db, {
        actorId: u.id,
        actorEmail: u.email,
        action: 'TASK_ARCHIVED',
        entityType: 'task',
        entityId: id,
        ipAddress: req.clientIp,
      });
      res.json({ success: true });
    })
  );

  return router;
}
