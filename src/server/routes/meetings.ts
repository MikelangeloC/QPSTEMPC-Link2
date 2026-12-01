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

function assertCanManageMeeting(
  db: AppDb,
  meetingId: number,
  u: NonNullable<Express.Request['user']>,
  allowParticipant: boolean
): { id: number; department_id: number | null; title: string; organizer_id: number } {
  const meeting = db
    .prepare('SELECT id, department_id, title, organizer_id FROM meetings WHERE id = ?')
    .get(meetingId) as
    | { id: number; department_id: number | null; title: string; organizer_id: number }
    | undefined;
  if (!meeting) throw new HttpError(404, 'Meeting not found', 'NOT_FOUND');

  if (['sys_admin', 'management'].includes(u.roleCode)) return meeting;
  if (meeting.organizer_id === u.id) return meeting;
  if (u.roleCode === 'dept_head' && u.primaryDepartmentId && meeting.department_id === u.primaryDepartmentId) {
    return meeting;
  }
  if (allowParticipant) {
    const participant = db
      .prepare('SELECT 1 as ok FROM meeting_participants WHERE meeting_id = ? AND user_id = ?')
      .get(meetingId, u.id);
    if (participant) return meeting;
  }

  throw new HttpError(403, 'You do not have permission to manage this meeting.', 'FORBIDDEN');
}

export function createMeetingsRouter(db: AppDb): Router {
  const router = Router();
  router.use(requireAuth(db));

  router.get(
    '/',
    requirePermission('meetings.read'),
    asyncHandler((req, res) => {
      const status = req.query.status ? String(req.query.status) : null;
      let sql = `
        SELECT m.*, u.full_name as organizer_name, d.name as department_name,
               (SELECT COUNT(*) FROM meeting_participants mp WHERE mp.meeting_id = m.id) as participant_count,
               (SELECT COUNT(*) FROM meeting_action_items mai WHERE mai.meeting_id = m.id) as action_items_count
        FROM meetings m
        JOIN users u ON u.id = m.organizer_id
        LEFT JOIN departments d ON d.id = m.department_id
        WHERE 1 = 1
      `;
      const params: Array<string> = [];
      if (status) {
        sql += ' AND m.status = ?';
        params.push(status);
      }
      sql += ' ORDER BY m.scheduled_start DESC';
      res.json({ meetings: db.prepare(sql).all(...params) });
    })
  );

  router.post(
    '/',
    requirePermission('meetings.write'),
    asyncHandler((req, res) => {
      const schema = z.object({
        title: z.string().trim().min(3).max(200),
        meetingType: z.string().trim().max(80).default('Operational'),
        departmentId: z.number().int().positive().nullable().optional(),
        scheduledStart: z.string().min(8),
        scheduledEnd: z.string().min(8),
        locationOrLink: z.string().trim().max(200).default('Boardroom A'),
        agenda: z.string().trim().max(4000).default(''),
        participantIds: z.array(z.number().int().positive()).default([]),
      });
      const input = schema.parse(req.body);
      const u = req.user!;

      const meetingId = withTransaction(db, () => {
        const code = generateSequentialCode(db, 'MTG', 'meetings', 'meeting_code');
        const info = db
          .prepare(
            `INSERT INTO meetings (meeting_code, title, meeting_type, department_id, organizer_id, scheduled_start, scheduled_end, location_or_link, agenda)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            code,
            input.title,
            input.meetingType,
            input.departmentId ?? u.primaryDepartmentId,
            u.id,
            input.scheduledStart,
            input.scheduledEnd,
            input.locationOrLink,
            input.agenda
          );
        const mId = Number(info.lastInsertRowid);
        const addPart = db.prepare(
          `INSERT OR IGNORE INTO meeting_participants (meeting_id, user_id, rsvp_status, attended) VALUES (?, ?, ?, ?)`
        );
        addPart.run(mId, u.id, 'accepted', 1);

        for (const pId of input.participantIds) {
          if (pId !== u.id) {
            addPart.run(mId, pId, 'invited', 0);
            createNotification(db, {
              userId: pId,
              title: `Meeting Invitation: ${code}`,
              body: `${u.fullName} invited you to "${input.title}" (${input.scheduledStart}).`,
              category: 'meeting',
              linkPath: `/meetings?id=${mId}`,
            });
          }
        }

        recordAuditLog(db, {
          actorId: u.id,
          actorEmail: u.email,
          action: 'MEETING_SCHEDULED',
          entityType: 'meeting',
          entityId: mId,
          details: { code, title: input.title },
          ipAddress: req.clientIp,
        });

        return mId;
      });

      res.status(201).json({ meeting: db.prepare('SELECT * FROM meetings WHERE id = ?').get(meetingId) });
    })
  );

  router.get(
    '/:id',
    requirePermission('meetings.read'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const meeting = db
        .prepare(
          `SELECT m.*, u.full_name as organizer_name, d.name as department_name
           FROM meetings m
           JOIN users u ON u.id = m.organizer_id
           LEFT JOIN departments d ON d.id = m.department_id
           WHERE m.id = ?`
        )
        .get(id);
      if (!meeting) throw new HttpError(404, 'Meeting not found', 'NOT_FOUND');

      const participants = db
        .prepare(
          `SELECT mp.*, u.full_name, u.employee_code
           FROM meeting_participants mp
           JOIN users u ON u.id = mp.user_id
           WHERE mp.meeting_id = ?`
        )
        .all(id);

      const actionItems = db
        .prepare(
          `SELECT mai.*, u.full_name as assignee_name, t.task_code
           FROM meeting_action_items mai
           LEFT JOIN users u ON u.id = mai.assignee_id
           LEFT JOIN tasks t ON t.id = mai.linked_task_id
           WHERE mai.meeting_id = ?`
        )
        .all(id);

      res.json({ meeting, participants, actionItems });
    })
  );

  router.patch(
    '/:id',
    requirePermission('meetings.write'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const schema = z.object({
        status: z.enum(['scheduled', 'in_progress', 'completed', 'cancelled']).optional(),
        agenda: z.string().max(4000).optional(),
        minutes: z.string().max(10000).optional(),
        decisions: z.string().max(6000).optional(),
        resolutions: z.string().max(6000).optional(),
      });
      const input = schema.parse(req.body);
      assertCanManageMeeting(db, id, req.user!, false);
      db.prepare(
        `UPDATE meetings
         SET status = COALESCE(?, status),
             agenda = COALESCE(?, agenda),
             minutes = COALESCE(?, minutes),
             decisions = COALESCE(?, decisions),
             resolutions = COALESCE(?, resolutions),
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        input.status ?? null,
        input.agenda ?? null,
        input.minutes ?? null,
        input.decisions ?? null,
        input.resolutions ?? null,
        id
      );
      res.json({ success: true });
    })
  );

  router.post(
    '/:id/rsvp',
    requirePermission('meetings.read'),
    asyncHandler((req, res) => {
      const meetingId = Number(req.params.id);
      const { rsvpStatus } = z.object({ rsvpStatus: z.enum(['accepted', 'declined']) }).parse(req.body);
      const exists = db.prepare('SELECT id FROM meetings WHERE id = ?').get(meetingId);
      if (!exists) throw new HttpError(404, 'Meeting not found', 'NOT_FOUND');
      db.prepare(
        `INSERT INTO meeting_participants (meeting_id, user_id, rsvp_status)
         VALUES (?, ?, ?)
         ON CONFLICT(meeting_id, user_id) DO UPDATE SET rsvp_status = excluded.rsvp_status`
      ).run(meetingId, req.user!.id, rsvpStatus);
      res.json({ rsvpStatus });
    })
  );

  router.post(
    '/:id/attendance',
    requirePermission('meetings.write'),
    asyncHandler((req, res) => {
      const meetingId = Number(req.params.id);
      const { userId, attended } = z.object({ userId: z.number().int().positive(), attended: z.boolean() }).parse(req.body);
      assertCanManageMeeting(db, meetingId, req.user!, false);
      db.prepare('UPDATE meeting_participants SET attended = ? WHERE meeting_id = ? AND user_id = ?').run(
        attended ? 1 : 0,
        meetingId,
        userId
      );
      res.json({ success: true });
    })
  );

  router.post(
    '/:id/action-items',
    requirePermission('meetings.write'),
    asyncHandler((req, res) => {
      const meetingId = Number(req.params.id);
      const schema = z.object({
        description: z.string().trim().min(3).max(500),
        assigneeId: z.number().int().positive().nullable().optional(),
        dueDate: z.string().nullable().optional(),
        createLinkedTask: z.boolean().default(true),
      });
      const input = schema.parse(req.body);
      const u = req.user!;

      const meeting = assertCanManageMeeting(db, meetingId, u, true);

      const result = withTransaction(db, () => {
        let linkedTaskId: number | null = null;
        if (input.createLinkedTask) {
          const deptId = meeting.department_id ?? u.primaryDepartmentId ?? 1;
          const taskCode = generateSequentialCode(db, 'TSK', 'tasks', 'task_code');
          const tInfo = db
            .prepare(
              `INSERT INTO tasks (task_code, title, description, task_scope, department_id, creator_id, assignee_id, priority, due_date)
               VALUES (?, ?, ?, 'team', ?, ?, ?, 'medium', ?)`
            )
            .run(
              taskCode,
              input.description.slice(0, 180),
              `Action item from meeting: ${meeting.title}`,
              deptId,
              u.id,
              input.assigneeId ?? u.id,
              input.dueDate ?? null
            );
          linkedTaskId = Number(tInfo.lastInsertRowid);
        }

        const aiInfo = db
          .prepare(
            `INSERT INTO meeting_action_items (meeting_id, description, assignee_id, due_date, linked_task_id)
             VALUES (?, ?, ?, ?, ?)`
          )
          .run(meetingId, input.description, input.assigneeId ?? null, input.dueDate ?? null, linkedTaskId);

        if (input.assigneeId && input.assigneeId !== u.id) {
          createNotification(db, {
            userId: input.assigneeId,
            title: 'Meeting Action Item Assigned',
            body: `${input.description}`,
            category: 'meeting',
            linkPath: linkedTaskId ? `/tasks/${linkedTaskId}` : `/meetings?id=${meetingId}`,
          });
        }

        return { id: Number(aiInfo.lastInsertRowid), linkedTaskId };
      });

      res.status(201).json(result);
    })
  );

  return router;
}
