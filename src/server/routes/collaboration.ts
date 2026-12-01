import { Router } from 'express';
import { z } from 'zod';
import type { AppDb } from '../db/connection.ts';
import { withTransaction } from '../db/connection.ts';
import {
  createNotification,
  requireAuth,
  requirePermission,
  type AuthenticatedUser,
} from '../middleware/auth.ts';
import { asyncHandler, HttpError } from '../middleware/errorHandler.ts';
import { emitToAllCollabStaff, emitToStaffUsers } from '../realtime/wsHub.ts';

function isChannelElevated(u: AuthenticatedUser): boolean {
  return u.roleCode === 'sys_admin' || u.roleCode === 'management' || u.roleCode === 'dept_head';
}

function canAccessChannel(
  db: AppDb,
  u: AuthenticatedUser,
  channel: { id: number; channel_type: string; department_id?: number | null }
): boolean {
  if (channel.channel_type === 'group') {
    return true;
  }
  const isExplicitMember = Boolean(
    db.prepare('SELECT 1 FROM channel_members WHERE channel_id = ? AND user_id = ?').get(channel.id, u.id)
  );
  if (channel.channel_type === 'direct') {
    return isExplicitMember;
  }
  if (channel.channel_type === 'project') {
    return isExplicitMember || u.roleCode === 'sys_admin' || u.roleCode === 'management';
  }
  if (channel.channel_type === 'department') {
    return (
      isChannelElevated(u) ||
      isExplicitMember ||
      (channel.department_id !== null &&
        channel.department_id !== undefined &&
        channel.department_id === u.primaryDepartmentId)
    );
  }
  return isExplicitMember;
}

export function createCollaborationRouter(db: AppDb): Router {
  const router = Router();
  router.use(requireAuth(db));

  router.get(
    '/channels',
    requirePermission('collab.use'),
    asyncHandler((req, res) => {
      const u = req.user!;
      const elevated = isChannelElevated(u) ? 1 : 0;
      const isMgmtOrAdmin = u.roleCode === 'sys_admin' || u.roleCode === 'management' ? 1 : 0;
      const channels = db
        .prepare(
          `SELECT c.*, d.name as department_name,
                  (SELECT COUNT(*) FROM messages m WHERE m.channel_id = c.id) as message_count,
                  (SELECT MAX(m.created_at) FROM messages m WHERE m.channel_id = c.id) as last_message_at,
                  (SELECT m.body FROM messages m WHERE m.channel_id = c.id ORDER BY m.created_at DESC LIMIT 1) as last_message_preview,
                  cm.last_read_at
           FROM channels c
           LEFT JOIN departments d ON d.id = c.department_id
           LEFT JOIN channel_members cm ON cm.channel_id = c.id AND cm.user_id = ?
           WHERE c.channel_type = 'group'
              OR (c.channel_type = 'department' AND (? = 1 OR c.department_id = ? OR EXISTS (SELECT 1 FROM channel_members m2 WHERE m2.channel_id = c.id AND m2.user_id = ?)))
              OR (c.channel_type = 'project' AND (? = 1 OR EXISTS (SELECT 1 FROM channel_members m3 WHERE m3.channel_id = c.id AND m3.user_id = ?)))
              OR (c.channel_type = 'direct' AND EXISTS (SELECT 1 FROM channel_members m4 WHERE m4.channel_id = c.id AND m4.user_id = ?))
           ORDER BY COALESCE(last_message_at, c.created_at) DESC`
        )
        .all(u.id, elevated, u.primaryDepartmentId ?? -1, u.id, isMgmtOrAdmin, u.id, u.id);

      res.json({ channels });
    })
  );

  router.post(
    '/channels',
    requirePermission('collab.use'),
    asyncHandler((req, res) => {
      const schema = z.object({
        name: z.string().trim().min(2).max(120),
        channelType: z.enum(['group', 'project', 'direct']).default('group'),
        memberIds: z.array(z.number().int().positive()).default([]),
        projectId: z.number().int().positive().nullable().optional(),
      });
      const input = schema.parse(req.body);
      const u = req.user!;

      const channelId = withTransaction(db, () => {
        const info = db
          .prepare(`INSERT INTO channels (name, channel_type, project_id, created_by) VALUES (?, ?, ?, ?)`)
          .run(input.name, input.channelType, input.projectId ?? null, u.id);
        const cId = Number(info.lastInsertRowid);
        const addMember = db.prepare(
          `INSERT OR IGNORE INTO channel_members (channel_id, user_id, last_read_at) VALUES (?, ?, datetime('now'))`
        );
        addMember.run(cId, u.id);
        for (const mId of input.memberIds) addMember.run(cId, mId);
        return cId;
      });

      res.status(201).json({ channel: db.prepare('SELECT * FROM channels WHERE id = ?').get(channelId) });
    })
  );

  router.get(
    '/channels/:id/messages',
    requirePermission('collab.use'),
    asyncHandler((req, res) => {
      const channelId = Number(req.params.id);
      const search = String(req.query.search || '').trim().toLowerCase();
      const u = req.user!;

      const channel = db.prepare('SELECT * FROM channels WHERE id = ?').get(channelId) as
        | { id: number; channel_type: string; department_id: number | null }
        | undefined;
      if (!channel) throw new HttpError(404, 'Channel not found', 'NOT_FOUND');

      if (!canAccessChannel(db, u, channel)) {
        throw new HttpError(403, 'Not authorized to view this channel.', 'FORBIDDEN');
      }

      // Mark read indicator for current user
      db.prepare(
        `INSERT INTO channel_members (channel_id, user_id, last_read_at) VALUES (?, ?, datetime('now'))
         ON CONFLICT(channel_id, user_id) DO UPDATE SET last_read_at = datetime('now')`
      ).run(channelId, u.id);

      let sql = `
        SELECT m.*, u.full_name as sender_name, u.employee_code as sender_code,
               doc.doc_code as attachment_doc_code, doc.title as attachment_doc_title
        FROM messages m
        JOIN users u ON u.id = m.sender_id
        LEFT JOIN documents doc ON doc.id = m.attachment_doc_id
        WHERE m.channel_id = ?
      `;
      const params: Array<string | number> = [channelId];
      if (search) {
        sql += ' AND LOWER(m.body) LIKE ?';
        params.push(`%${search}%`);
      }
      sql += ' ORDER BY m.created_at ASC LIMIT 200';

      const messages = db.prepare(sql).all(...params);
      const readers = db
        .prepare(
          `SELECT cm.user_id, cm.last_read_at, u.full_name
           FROM channel_members cm
           JOIN users u ON u.id = cm.user_id
           WHERE cm.channel_id = ?`
        )
        .all(channelId);

      res.json({ channel, messages, readers });
    })
  );

  router.post(
    '/channels/:id/messages',
    requirePermission('collab.use'),
    asyncHandler((req, res) => {
      const channelId = Number(req.params.id);
      const schema = z.object({
        body: z.string().trim().min(1).max(4000),
        attachmentDocId: z.number().int().positive().nullable().optional(),
        mentionUserIds: z.array(z.number().int().positive()).default([]),
        linkedEntityType: z.string().max(40).nullable().optional(),
        linkedEntityId: z.number().int().positive().nullable().optional(),
      });
      const input = schema.parse(req.body);
      const u = req.user!;

      const channel = db
        .prepare('SELECT id, name, channel_type, department_id FROM channels WHERE id = ?')
        .get(channelId) as
        | { id: number; name: string; channel_type: string; department_id: number | null }
        | undefined;
      if (!channel) throw new HttpError(404, 'Channel not found', 'NOT_FOUND');

      if (!canAccessChannel(db, u, channel)) {
        throw new HttpError(403, 'Not authorized to post in this channel.', 'FORBIDDEN');
      }

      if (input.attachmentDocId) {
        const doc = db
          .prepare('SELECT id, owner_id, department_id, access_level FROM documents WHERE id = ? AND deleted_at IS NULL')
          .get(input.attachmentDocId) as
          | { id: number; owner_id: number; department_id: number | null; access_level: string }
          | undefined;
        if (!doc) {
          throw new HttpError(404, 'Referenced document not found.', 'DOC_NOT_FOUND');
        }
        const canAttach =
          u.roleCode === 'sys_admin' ||
          doc.owner_id === u.id ||
          doc.access_level === 'public_internal' ||
          (doc.access_level === 'department' && doc.department_id === u.primaryDepartmentId) ||
          Boolean(
            db
              .prepare('SELECT 1 FROM document_access_grants WHERE document_id = ? AND user_id = ?')
              .get(doc.id, u.id)
          );
        if (!canAttach) {
          throw new HttpError(403, 'Not authorized to attach this document.', 'FORBIDDEN');
        }
      }

      const msgId = withTransaction(db, () => {
        const info = db
          .prepare(
            `INSERT INTO messages (channel_id, sender_id, body, attachment_doc_id, mentions_json, linked_entity_type, linked_entity_id)
             VALUES (?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            channelId,
            u.id,
            input.body,
            input.attachmentDocId ?? null,
            JSON.stringify(input.mentionUserIds),
            input.linkedEntityType ?? null,
            input.linkedEntityId ?? null
          );

        db.prepare(
          `INSERT INTO channel_members (channel_id, user_id, last_read_at) VALUES (?, ?, datetime('now'))
           ON CONFLICT(channel_id, user_id) DO UPDATE SET last_read_at = datetime('now')`
        ).run(channelId, u.id);

        for (const mentionedId of input.mentionUserIds) {
          if (mentionedId !== u.id) {
            createNotification(db, {
              userId: mentionedId,
              title: `Mentioned by ${u.fullName} in ${channel.name}`,
              body: input.body.slice(0, 140),
              category: 'mention',
              linkPath: `/communication?channel=${channelId}`,
            });
          }
        }

        return Number(info.lastInsertRowid);
      });

      const createdMessage = db
        .prepare(
          `SELECT m.*, u.full_name as sender_name, u.employee_code as sender_code,
                  doc.doc_code as attachment_doc_code, doc.title as attachment_doc_title
           FROM messages m
           JOIN users u ON u.id = m.sender_id
           LEFT JOIN documents doc ON doc.id = m.attachment_doc_id
           WHERE m.id = ?`
        )
        .get(msgId) as Record<string, unknown>;

      const wsPayload = {
        type: 'channel:message',
        channelId,
        channelName: channel.name,
        message: createdMessage,
      };
      if (channel.channel_type === 'direct' || channel.channel_type === 'project') {
        const members = db
          .prepare('SELECT user_id FROM channel_members WHERE channel_id = ?')
          .all(channelId) as Array<{ user_id: number }>;
        emitToStaffUsers(
          members.map((m) => m.user_id),
          wsPayload
        );
      } else if (channel.channel_type === 'department') {
        const eligibleUsers = db
          .prepare(
            `SELECT DISTINCT u.id
             FROM users u
             JOIN roles r ON r.id = u.role_id
             WHERE u.status = 'active'
               AND (
                 u.primary_department_id = ?
                 OR r.code IN ('sys_admin', 'management', 'dept_head')
                 OR EXISTS (SELECT 1 FROM channel_members cm WHERE cm.channel_id = ? AND cm.user_id = u.id)
               )`
          )
          .all(channel.department_id ?? -1, channelId) as Array<{ id: number }>;
        emitToStaffUsers(
          eligibleUsers.map((row) => row.id),
          wsPayload
        );
      } else {
        emitToAllCollabStaff(wsPayload);
      }

      res.status(201).json({
        message: createdMessage,
      });
    })
  );

  // Notifications Center
  router.get(
    '/notifications',
    asyncHandler((req, res) => {
      const rows = db
        .prepare('SELECT * FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 60')
        .all(req.user!.id);
      const unreadCount = (
        db.prepare('SELECT COUNT(*) as c FROM notifications WHERE user_id = ? AND is_read = 0').get(req.user!.id) as {
          c: number;
        }
      ).c;
      res.json({ notifications: rows, unreadCount });
    })
  );

  router.patch(
    '/notifications/:id/read',
    asyncHandler((req, res) => {
      db.prepare(`UPDATE notifications SET is_read = 1, read_at = datetime('now') WHERE id = ? AND user_id = ?`).run(
        Number(req.params.id),
        req.user!.id
      );
      res.json({ success: true });
    })
  );

  router.post(
    '/notifications/read-all',
    asyncHandler((req, res) => {
      db.prepare(`UPDATE notifications SET is_read = 1, read_at = datetime('now') WHERE user_id = ? AND is_read = 0`).run(
        req.user!.id
      );
      res.json({ success: true });
    })
  );

  return router;
}
