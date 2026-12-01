import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { jsPDF } from 'jspdf';
import { z } from 'zod';
import { DEFAULT_SITE_CONTENT, mergeSiteContent } from '../../lib/siteContent.ts';
import type { AppConfig } from '../config.ts';
import type { AppDb } from '../db/connection.ts';
import { withTransaction } from '../db/connection.ts';
import { buildFtsMatchQuery } from '../db/fts.ts';
import {
  createNotification,
  generateSequentialCode,
  recordAuditLog,
  requireAnyPermission,
  requireAuth,
  requirePermission,
} from '../middleware/auth.ts';
import { asyncHandler } from '../middleware/errorHandler.ts';
import { createIdempotencyGuard } from '../middleware/idempotency.ts';
import {
  ALLOWED_REACTION_EMOJIS,
  computeConversationSla,
  CONVERSATION_STATUSES,
  type ConversationStatus,
  createMemberNotification,
  enrichMessagesWithQuotesAndReactions,
  getPortalSettings,
  isValidStaffStatusTransition,
  recordMemberAccountHistory,
  validatePortalAttachmentFile,
} from '../middleware/memberAuth.ts';
import { broadcastConversationUpdate, disconnectSocketsByAccount } from '../realtime/wsHub.ts';
import { safeResolveInDir } from '../security/crypto.ts';
import {
  formatPhpCurrency,
  formatRemittanceMessageBody,
  matchRemittanceRowsToMembers,
  MAX_REMITTANCE_ROWS,
  parseRemittanceSpreadsheetFile,
} from '../services/remittanceParser.ts';

export function createInternalMemberCommsRouter(db: AppDb, config: AppConfig): Router {
  const router = Router();
  const idempotency = createIdempotencyGuard(db);
  router.use(requireAuth(db));

  const tempDir = path.join(config.storageRoot, '_tmp_portal');
  const portalFilesDir = path.join(config.storageRoot, 'portal');
  const cmsMediaDir = path.join(config.storageRoot, 'cms-media');
  for (const dir of [tempDir, portalFilesDir, cmsMediaDir]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const upload = multer({
    dest: tempDir,
    limits: { fileSize: config.maxUploadBytes },
  });

  const cmsImageUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
  });

  function detectSafeCmsImage(buf: Buffer): { mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; ext: 'jpg' | 'png' | 'webp' } | null {
    if (buf.length < 12) return null;
    // JPEG: FF D8 FF
    if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
      return { mimeType: 'image/jpeg', ext: 'jpg' };
    }
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    ) {
      return { mimeType: 'image/png', ext: 'png' };
    }
    // WebP: RIFF....WEBP
    if (
      buf[0] === 0x52 &&
      buf[1] === 0x49 &&
      buf[2] === 0x46 &&
      buf[3] === 0x46 &&
      buf[8] === 0x57 &&
      buf[9] === 0x45 &&
      buf[10] === 0x42 &&
      buf[11] === 0x50
    ) {
      return { mimeType: 'image/webp', ext: 'webp' };
    }
    return null;
  }

  function isCrossDeptViewer(user: Express.Request['user']): boolean {
    if (!user || user.roleCode === 'auditor') return false;
    return (
      user.roleCode === 'sys_admin' ||
      user.roleCode === 'management' ||
      user.permissions.has('portal.admin') ||
      user.permissions.has('admin.system')
    );
  }

  function assertConversationAccess(convId: number, user: NonNullable<Express.Request['user']>) {
    const conv = db
      .prepare(
        `SELECT c.*, cat.name as category_name, cat.sla_first_response_hours, cat.sla_resolution_hours,
                d.name as department_name, d.code as department_code,
                u.full_name as assigned_employee_name,
                m.member_code, m.full_name as member_name, m.mobile_number as member_mobile,
                m.email as member_email, m.employee_number, m.membership_number, m.account_status as member_account_status,
                m.branch_or_office as member_branch
         FROM member_conversations c
         JOIN portal_inquiry_categories cat ON cat.id = c.category_id
         JOIN departments d ON d.id = c.assigned_department_id
         LEFT JOIN users u ON u.id = c.assigned_employee_id
         JOIN member_accounts m ON m.id = c.member_id
         WHERE c.id = ?`
      )
      .get(convId) as Record<string, unknown> | undefined;

    if (!conv) return { ok: false as const, status: 404, error: 'Conversation not found' };
    if (
      !isCrossDeptViewer(user) &&
      Number(conv.assigned_department_id) !== user.primaryDepartmentId &&
      Number(conv.assigned_employee_id) !== user.id
    ) {
      return { ok: false as const, status: 403, error: 'You are not authorized to access this department inquiry.' };
    }
    return { ok: true as const, conv };
  }

  /* ===================== MEMBER COMMUNICATIONS CENTER ===================== */

  router.get(
    '/member-comms/categories',
    requirePermission('portal.inbox.read'),
    asyncHandler((_req, res) => {
      const categories = db
        .prepare(
          `SELECT id, name, slug, default_department_id, default_assignee_id, priority_default,
                  is_active, sla_first_response_hours, sla_resolution_hours
           FROM portal_inquiry_categories
           WHERE is_active = 1
           ORDER BY sort_order ASC, name ASC`
        )
        .all();
      res.json({ categories });
    })
  );

  router.get(
    '/member-comms/members/search',
    requireAnyPermission(['portal.inbox.manage', 'portal.admin']),
    asyncHandler((req, res) => {
      const q = String(req.query.q || '').trim();
      if (q.length < 2) {
        res.json({ members: [] });
        return;
      }
      const needle = `%${q.toLowerCase()}%`;
      const members = db
        .prepare(
          `SELECT id, member_code, full_name, mobile_number, email, membership_number,
                  employee_number, account_status, branch_or_office,
                  (SELECT COUNT(*) FROM member_conversations c WHERE c.member_id = member_accounts.id) AS conversation_count
           FROM member_accounts
           WHERE lower(full_name) LIKE ?
              OR lower(member_code) LIKE ?
              OR lower(membership_number) LIKE ?
              OR lower(employee_number) LIKE ?
              OR lower(mobile_number) LIKE ?
              OR lower(COALESCE(email, '')) LIKE ?
           ORDER BY
             CASE WHEN account_status = 'verified_member' THEN 0 ELSE 1 END,
             full_name ASC
           LIMIT 15`
        )
        .all(needle, needle, needle, needle, needle, needle);
      res.json({ members });
    })
  );

  router.post(
    '/member-comms/conversations/start',
    requirePermission('portal.inbox.manage'),
    asyncHandler((req, res) => {
      const schema = z.object({
        memberId: z.number().int().positive(),
        categoryId: z.number().int().positive(),
        subject: z.string().trim().min(3).max(240).optional(),
        message: z.string().trim().min(1).max(3000),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid conversation details.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      const member = db
        .prepare(
          `SELECT id, member_code, full_name, account_status, restriction_reason
           FROM member_accounts
           WHERE id = ?`
        )
        .get(parsed.data.memberId) as
        | {
            id: number;
            member_code: string;
            full_name: string;
            account_status: string;
            restriction_reason: string;
          }
        | undefined;
      if (!member) {
        res.status(404).json({ error: 'Member account not found.', code: 'MEMBER_NOT_FOUND' });
        return;
      }
      if (member.account_status === 'suspended') {
        res.status(409).json({
          error: 'This member account is suspended and cannot receive staff-initiated conversations.',
          code: 'MEMBER_SUSPENDED',
        });
        return;
      }

      const category = db
        .prepare(
          `SELECT id, name, slug, default_department_id, default_assignee_id, priority_default
           FROM portal_inquiry_categories
           WHERE id = ? AND is_active = 1`
        )
        .get(parsed.data.categoryId) as
        | {
            id: number;
            name: string;
            slug: string;
            default_department_id: number;
            default_assignee_id: number | null;
            priority_default: string;
          }
        | undefined;
      if (!category) {
        res.status(404).json({ error: 'Inquiry service category not found.', code: 'CATEGORY_NOT_FOUND' });
        return;
      }
      if (
        !isCrossDeptViewer(req.user!) &&
        Number(category.default_department_id) !== Number(req.user!.primaryDepartmentId || -1)
      ) {
        res.status(403).json({
          error: 'This service belongs to another department.',
          code: 'DEPARTMENT_FORBIDDEN',
        });
        return;
      }

      let conversationId = 0;
      let messageId = 0;
      withTransaction(db, () => {
        const conversationCode = generateSequentialCode(
          db,
          'CONV',
          'member_conversations',
          'conversation_code'
        );
        const ins = db
          .prepare(
            `INSERT INTO member_conversations
             (conversation_code, member_id, category_id, subcategory_slug, subcategory_name,
              subject, assigned_department_id, assigned_employee_id, status, priority,
              first_staff_response_at, last_activity_at, last_staff_read_at)
             VALUES (?, ?, ?, '', '', ?, ?, ?, 'assigned', ?, datetime('now'), datetime('now'), datetime('now'))`
          )
          .run(
            conversationCode,
            member.id,
            category.id,
            parsed.data.subject || `${category.name} — Staff-Initiated Inquiry`,
            category.default_department_id,
            req.user!.id,
            category.priority_default
          );
        conversationId = Number(ins.lastInsertRowid);

        const msg = db
          .prepare(
            `INSERT INTO member_conversation_messages
             (conversation_id, sender_type, sender_user_id, visibility, body)
             VALUES (?, 'staff', ?, 'public', ?)`
          )
          .run(conversationId, req.user!.id, parsed.data.message);
        messageId = Number(msg.lastInsertRowid);

        db.prepare(
          `INSERT INTO member_conversation_history
           (conversation_id, actor_type, actor_name, action, from_status, to_status, notes)
           VALUES (?, 'staff', ?, 'staff_started', '', 'assigned', ?)`
        ).run(
          conversationId,
          req.user!.fullName,
          `Staff initiated conversation for ${member.full_name} (${member.member_code})`
        );

        createMemberNotification(db, {
          memberId: member.id,
          title: `New QPSTEMPC inquiry: ${category.name}`,
          body: parsed.data.subject || 'QPSTEMPC staff started a support conversation with you.',
          category: 'conversation',
          linkPath: `/portal/conversations/${conversationId}`,
        });
      });

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'STAFF_STARTED_MEMBER_CONVERSATION',
        entityType: 'member_conversation',
        entityId: conversationId,
        details: {
          memberId: member.id,
          memberCode: member.member_code,
          categoryId: category.id,
          categoryName: category.name,
        },
        ipAddress: req.clientIp,
        severity: 'info',
      });

      broadcastConversationUpdate({
        memberId: member.id,
        departmentId: category.default_department_id,
        assignedEmployeeId: req.user!.id,
        type: 'conversation:updated',
        conversationId,
        visibility: 'public',
        payload: { status: 'assigned', initiatedBy: 'staff' },
      });

      const created = db
        .prepare('SELECT conversation_code FROM member_conversations WHERE id = ?')
        .get(conversationId) as { conversation_code: string };
      res.status(201).json({
        conversationId,
        messageId,
        conversationCode: created.conversation_code,
      });
    })
  );

  router.get(
    '/member-comms/inbox',
    requirePermission('portal.inbox.read'),
    asyncHandler((req, res) => {
      const view = String(req.query.view || 'all');
      const categoryId = req.query.categoryId ? Number(req.query.categoryId) : null;
      const departmentId = req.query.departmentId ? Number(req.query.departmentId) : null;
      const labelId = req.query.labelId ? Number(req.query.labelId) : null;
      const q = String(req.query.q || '').trim().toLowerCase();
      const groupParam = req.query.groupByThread !== undefined ? String(req.query.groupByThread).toLowerCase() : null;
      const isHistoricalView = view === 'resolved' || view === 'closed';
      const groupByThread =
        groupParam === null
          ? !isHistoricalView
          : groupParam !== 'false' && groupParam !== '0';

      const u = req.user!;
      const crossDept = isCrossDeptViewer(u);
      const baseScope = crossDept
        ? '1 = 1'
        : `(c.assigned_department_id = ${Number(u.primaryDepartmentId || -1)} OR c.assigned_employee_id = ${u.id})`;

      const where: string[] = [baseScope];
      const params: Array<string | number> = [];

      switch (view) {
        case 'unassigned':
          where.push("c.assigned_employee_id IS NULL AND c.status NOT IN ('resolved', 'closed')");
          break;
        case 'mine':
          where.push('c.assigned_employee_id = ?');
          params.push(u.id);
          break;
        case 'department':
          where.push('c.assigned_department_id = ?');
          params.push(departmentId || u.primaryDepartmentId || -1);
          break;
        case 'unread':
          where.push(
            `EXISTS (SELECT 1 FROM member_conversation_messages msg
                     WHERE msg.conversation_id = c.id AND msg.sender_type = 'member'
                       AND (c.last_staff_read_at IS NULL OR msg.created_at > c.last_staff_read_at))`
          );
          break;
        case 'pending':
          where.push("c.status IN ('new', 'pending_assignment', 'reopened')");
          break;
        case 'waiting_member':
          where.push("c.status = 'waiting_for_member'");
          break;
        case 'waiting_department':
          where.push("c.status = 'waiting_for_department'");
          break;
        case 'resolved':
          where.push("c.status = 'resolved'");
          break;
        case 'closed':
          where.push("c.status = 'closed'");
          break;
        case 'sla_risk':
          where.push("c.status NOT IN ('resolved', 'closed')");
          break;
        case 'all':
        default:
          break;
      }

      if (categoryId && Number.isInteger(categoryId) && categoryId > 0) {
        where.push('c.category_id = ?');
        params.push(categoryId);
      }
      if (departmentId && Number.isInteger(departmentId) && departmentId > 0 && view !== 'department') {
        where.push('c.assigned_department_id = ?');
        params.push(departmentId);
      }
      if (labelId && Number.isInteger(labelId) && labelId > 0) {
        where.push(
          'EXISTS (SELECT 1 FROM conversation_label_links cll WHERE cll.conversation_id = c.id AND cll.label_id = ?)'
        );
        params.push(labelId);
      }
      if (q) {
        where.push(
          '(lower(c.conversation_code) LIKE ? OR lower(c.subject) LIKE ? OR lower(m.full_name) LIKE ? OR lower(m.member_code) LIKE ?)'
        );
        params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
      }

      const rawConversations = db
        .prepare(
          `SELECT c.*, cat.name as category_name,
                  cat.sla_first_response_hours, cat.sla_resolution_hours,
                  d.name as department_name, d.code as department_code,
                  a.full_name as assigned_employee_name,
                  m.member_code, m.full_name as member_name, m.account_status as member_account_status,
                  cr.rating as csat_rating,
                  (SELECT COUNT(*) FROM member_conversations c2
                   WHERE c2.member_id = c.member_id
                     AND c2.assigned_department_id = c.assigned_department_id) as thread_count,
                  (SELECT COUNT(*) FROM member_conversation_messages msg
                   WHERE msg.conversation_id = c.id
                     AND msg.sender_type = 'member'
                     AND (c.last_staff_read_at IS NULL OR msg.created_at > c.last_staff_read_at)
                  ) as unread_by_staff_count,
                  (SELECT body FROM member_conversation_messages msg
                   WHERE msg.conversation_id = c.id
                   ORDER BY msg.id DESC LIMIT 1) as last_message_preview,
                  (SELECT visibility FROM member_conversation_messages msg
                   WHERE msg.conversation_id = c.id
                   ORDER BY msg.id DESC LIMIT 1) as last_message_visibility,
                  (SELECT sender_type FROM member_conversation_messages msg
                   WHERE msg.conversation_id = c.id
                   ORDER BY msg.id DESC LIMIT 1) as last_message_sender_type
           FROM member_conversations c
           JOIN portal_inquiry_categories cat ON cat.id = c.category_id
           JOIN departments d ON d.id = c.assigned_department_id
           LEFT JOIN users a ON a.id = c.assigned_employee_id
           JOIN member_accounts m ON m.id = c.member_id
           LEFT JOIN conversation_ratings cr ON cr.conversation_id = c.id
           WHERE ${where.join(' AND ')}
           ORDER BY c.last_activity_at DESC, c.id DESC`
        )
        .all(...params) as Array<Record<string, unknown>>;

      const labelsByConv = new Map<number, Array<{ id: number; slug: string; name: string; color: string }>>();
      if (rawConversations.length > 0) {
        const ids = rawConversations.map((c) => Number(c.id));
        const placeholders = ids.map(() => '?').join(', ');
        const linkRows = db
          .prepare(
            `SELECT cll.conversation_id, l.id, l.slug, l.name, l.color
             FROM conversation_label_links cll
             JOIN conversation_labels l ON l.id = cll.label_id
             WHERE cll.conversation_id IN (${placeholders})
             ORDER BY l.name ASC`
          )
          .all(...ids) as Array<{ conversation_id: number; id: number; slug: string; name: string; color: string }>;
        for (const row of linkRows) {
          const list = labelsByConv.get(row.conversation_id) || [];
          list.push({ id: row.id, slug: row.slug, name: row.name, color: row.color });
          labelsByConv.set(row.conversation_id, list);
        }
      }

      const enrichedConversations: Array<
        Record<string, unknown> & {
          labels: Array<{ id: number; slug: string; name: string; color: string }>;
          sla: ReturnType<typeof computeConversationSla>;
        }
      > = rawConversations.map((c) => ({
        ...c,
        labels: labelsByConv.get(Number(c.id)) || [],
        sla: computeConversationSla(c as {
          status: unknown;
          created_at: unknown;
          first_staff_response_at?: unknown;
          resolved_at?: unknown;
          sla_first_response_hours?: unknown;
          sla_resolution_hours?: unknown;
        }),
      }));

      const slaFiltered =
        view === 'sla_risk'
          ? enrichedConversations.filter((c) => c.sla.state === 'breached' || c.sla.state === 'at_risk')
          : enrichedConversations;

      let conversations: Array<Record<string, unknown>>;
      if (groupByThread) {
        const isClosedStatus = (st: unknown) => st === 'resolved' || st === 'closed';
        const groups = new Map<string, Array<(typeof slaFiltered)[number]>>();
        for (const conv of slaFiltered) {
          const key = `${conv.member_id}:${conv.assigned_department_id}`;
          const list = groups.get(key) || [];
          list.push(conv);
          groups.set(key, list);
        }
        conversations = Array.from(groups.values())
          .map((group) => {
            // Prefer the most recent open ticket in this member+department thread; otherwise the latest ticket
            const primary = group.find((c) => !isClosedStatus(c.status)) ?? group[0];
            const totalUnread = group.reduce((sum, c) => sum + Number(c.unread_by_staff_count || 0), 0);
            const latestActivity = group[0]?.last_activity_at ?? primary.last_activity_at;
            return {
              ...primary,
              unread_by_staff_count: totalUnread,
              last_activity_at: latestActivity,
              grouped_conversation_ids: group.map((c) => Number(c.id)),
              thread_count: Math.max(Number(primary.thread_count || 1), group.length),
            };
          })
          .sort((a, b) => String(b.last_activity_at || '').localeCompare(String(a.last_activity_at || '')));
      } else {
        conversations = slaFiltered.map((c) => ({
          ...c,
          grouped_conversation_ids: [Number(c.id)],
        }));
      }

      const threadKeyExpr = `c.member_id || ':' || c.assigned_department_id`;
      const countRow = db
        .prepare(
          groupByThread
            ? `SELECT
                 COUNT(DISTINCT ${threadKeyExpr}) as total,
                 COUNT(DISTINCT CASE WHEN assigned_employee_id IS NULL AND status NOT IN ('resolved', 'closed') THEN ${threadKeyExpr} END) as unassigned,
                 COUNT(DISTINCT CASE WHEN assigned_employee_id = ? THEN ${threadKeyExpr} END) as mine,
                 COUNT(DISTINCT CASE WHEN assigned_department_id = ? THEN ${threadKeyExpr} END) as department,
                 COUNT(DISTINCT CASE WHEN EXISTS (SELECT 1 FROM member_conversation_messages msg WHERE msg.conversation_id = c.id AND msg.sender_type = 'member' AND (c.last_staff_read_at IS NULL OR msg.created_at > c.last_staff_read_at)) THEN ${threadKeyExpr} END) as unread,
                 COUNT(DISTINCT CASE WHEN status IN ('new', 'pending_assignment', 'reopened') THEN ${threadKeyExpr} END) as pending,
                 COUNT(DISTINCT CASE WHEN status = 'waiting_for_member' THEN ${threadKeyExpr} END) as waiting_member,
                 COUNT(DISTINCT CASE WHEN status = 'waiting_for_department' THEN ${threadKeyExpr} END) as waiting_department,
                 SUM(CASE WHEN status = 'resolved' THEN 1 ELSE 0 END) as resolved,
                 SUM(CASE WHEN status = 'closed' THEN 1 ELSE 0 END) as closed
               FROM member_conversations c
               WHERE ${baseScope}`
            : `SELECT
                 COUNT(*) as total,
                 SUM(CASE WHEN assigned_employee_id IS NULL AND status NOT IN ('resolved', 'closed') THEN 1 ELSE 0 END) as unassigned,
                 SUM(CASE WHEN assigned_employee_id = ? THEN 1 ELSE 0 END) as mine,
                 SUM(CASE WHEN assigned_department_id = ? THEN 1 ELSE 0 END) as department,
                 SUM(CASE WHEN EXISTS (SELECT 1 FROM member_conversation_messages msg WHERE msg.conversation_id = c.id AND msg.sender_type = 'member' AND (c.last_staff_read_at IS NULL OR msg.created_at > c.last_staff_read_at)) THEN 1 ELSE 0 END) as unread,
                 SUM(CASE WHEN status IN ('new', 'pending_assignment', 'reopened') THEN 1 ELSE 0 END) as pending,
                 SUM(CASE WHEN status = 'waiting_for_member' THEN 1 ELSE 0 END) as waiting_member,
                 SUM(CASE WHEN status = 'waiting_for_department' THEN 1 ELSE 0 END) as waiting_department,
                 SUM(CASE WHEN status = 'resolved' THEN 1 ELSE 0 END) as resolved,
                 SUM(CASE WHEN status = 'closed' THEN 1 ELSE 0 END) as closed
               FROM member_conversations c
               WHERE ${baseScope}`
        )
        .get(u.id, u.primaryDepartmentId || -1) as Record<string, number>;

      const openSlaRows = db
        .prepare(
          `SELECT c.member_id, c.assigned_department_id, c.status, c.created_at, c.first_staff_response_at, c.resolved_at,
                  cat.sla_first_response_hours, cat.sla_resolution_hours
           FROM member_conversations c
           JOIN portal_inquiry_categories cat ON cat.id = c.category_id
           WHERE ${baseScope} AND c.status NOT IN ('resolved', 'closed')`
        )
        .all() as Array<Record<string, unknown>>;

      const slaRiskKeys = new Set<string>();
      let slaRiskCount = 0;
      for (const r of openSlaRows) {
        const s = computeConversationSla(r as {
          status: unknown;
          created_at: unknown;
          first_staff_response_at?: unknown;
          resolved_at?: unknown;
          sla_first_response_hours?: unknown;
          sla_resolution_hours?: unknown;
        });
        if (s.state === 'breached' || s.state === 'at_risk') {
          if (groupByThread) {
            slaRiskKeys.add(`${r.member_id}:${r.assigned_department_id}`);
          } else {
            slaRiskCount += 1;
          }
        }
      }
      if (groupByThread) {
        slaRiskCount = slaRiskKeys.size;
      }

      res.json({
        conversations,
        groupedByThread: groupByThread,
        counts: { ...countRow, sla_risk: slaRiskCount },
      });
    })
  );

  router.get(
    '/member-comms/conversations/:id',
    requirePermission('portal.inbox.read'),
    asyncHandler((req, res) => {
      const convId = Number(req.params.id);
      const access = assertConversationAccess(convId, req.user!);
      if (!access.ok) {
        res.status(access.status).json({ error: access.error, code: access.status === 404 ? 'NOT_FOUND' : 'FORBIDDEN' });
        return;
      }

      db.prepare(`UPDATE member_conversations SET last_staff_read_at = datetime('now') WHERE id = ?`).run(convId);

      broadcastConversationUpdate({
        memberId: Number(access.conv.member_id),
        departmentId: Number(access.conv.assigned_department_id),
        assignedEmployeeId: access.conv.assigned_employee_id ? Number(access.conv.assigned_employee_id) : null,
        type: 'conversation:read',
        conversationId: convId,
        visibility: 'public',
        payload: { reader: 'staff', readAt: new Date().toISOString() },
      });

      const rawMessages = db
        .prepare(
          `SELECT m.id, m.conversation_id, m.sender_type, m.visibility, m.body, m.reply_to_message_id, m.created_at,
                  CASE
                    WHEN m.sender_type = 'member' THEN ma.full_name
                    WHEN m.sender_type = 'staff' THEN u.full_name
                    ELSE 'QPSTEMPC LINK'
                  END as sender_name
           FROM member_conversation_messages m
           LEFT JOIN member_accounts ma ON ma.id = m.sender_member_id
           LEFT JOIN users u ON u.id = m.sender_user_id
           WHERE m.conversation_id = ?
           ORDER BY m.id ASC`
        )
        .all(convId) as Array<Record<string, unknown>>;

      const messages = enrichMessagesWithQuotesAndReactions(db, rawMessages, {
        type: 'staff',
        id: req.user!.id,
      });

      const attachments = db
        .prepare(
          `SELECT a.*, CASE WHEN a.uploader_type = 'member' THEN ma.full_name ELSE u.full_name END as uploader_name
           FROM member_conversation_attachments a
           LEFT JOIN member_accounts ma ON ma.id = a.uploader_member_id
           LEFT JOIN users u ON u.id = a.uploader_user_id
           WHERE a.conversation_id = ?
           ORDER BY a.id ASC`
        )
        .all(convId);

      const history = db
        .prepare(
          `SELECT id, actor_type, actor_name, action, from_status, to_status, notes, created_at
           FROM member_conversation_history
           WHERE conversation_id = ?
           ORDER BY id ASC`
        )
        .all(convId);

      // Continuous department history for the same member and assigned department
      const memberId = Number(access.conv.member_id);
      const deptId = Number(access.conv.assigned_department_id);
      const crossDept = isCrossDeptViewer(req.user!);
      const timelineFilter = crossDept
        ? '1 = 1'
        : `(c.assigned_department_id = ${Number(req.user!.primaryDepartmentId || -1)} OR c.assigned_employee_id = ${req.user!.id})`;

      const deptConvs = db
        .prepare(
          `SELECT c.id, c.conversation_code, c.subject, c.category_id, c.status, c.priority,
                  c.created_at, c.last_activity_at, c.last_member_read_at, c.last_staff_read_at,
                  cat.name as category_name,
                  d.name as department_name, d.code as department_code,
                  u.full_name as assigned_employee_name
           FROM member_conversations c
           JOIN portal_inquiry_categories cat ON cat.id = c.category_id
           JOIN departments d ON d.id = c.assigned_department_id
           LEFT JOIN users u ON u.id = c.assigned_employee_id
           WHERE c.member_id = ? AND c.assigned_department_id = ? AND ${timelineFilter}
           ORDER BY c.id ASC`
        )
        .all(memberId, deptId) as Array<Record<string, unknown>>;

      const rawDeptMessages = db
        .prepare(
          `SELECT m.id, m.conversation_id, m.sender_type, m.visibility, m.body, m.reply_to_message_id, m.created_at,
                  CASE
                    WHEN m.sender_type = 'member' THEN ma.full_name
                    WHEN m.sender_type = 'staff' THEN u.full_name
                    ELSE 'QPSTEMPC LINK'
                  END as sender_name
           FROM member_conversation_messages m
           JOIN member_conversations c ON c.id = m.conversation_id
           LEFT JOIN member_accounts ma ON ma.id = m.sender_member_id
           LEFT JOIN users u ON u.id = m.sender_user_id
           WHERE c.member_id = ? AND c.assigned_department_id = ? AND ${timelineFilter}
           ORDER BY c.id ASC, m.id ASC`
        )
        .all(memberId, deptId) as Array<Record<string, unknown>>;

      const deptMessages = enrichMessagesWithQuotesAndReactions(db, rawDeptMessages, {
        type: 'staff',
        id: req.user!.id,
      });

      const deptAttachments = db
        .prepare(
          `SELECT a.*, CASE WHEN a.uploader_type = 'member' THEN ma.full_name ELSE u.full_name END as uploader_name
           FROM member_conversation_attachments a
           JOIN member_conversations c ON c.id = a.conversation_id
           LEFT JOIN member_accounts ma ON ma.id = a.uploader_member_id
           LEFT JOIN users u ON u.id = a.uploader_user_id
           WHERE c.member_id = ? AND c.assigned_department_id = ? AND ${timelineFilter}
           ORDER BY a.id ASC`
        )
        .all(memberId, deptId) as Array<Record<string, unknown>>;

      const messagesByConv = new Map<number, Array<Record<string, unknown>>>();
      for (const msg of deptMessages) {
        const cid = Number(msg.conversation_id);
        const list = messagesByConv.get(cid) || [];
        list.push(msg);
        messagesByConv.set(cid, list);
      }
      const attachmentsByConv = new Map<number, Array<Record<string, unknown>>>();
      for (const att of deptAttachments) {
        const cid = Number(att.conversation_id);
        const list = attachmentsByConv.get(cid) || [];
        list.push(att);
        attachmentsByConv.set(cid, list);
      }

      const departmentTimeline = {
        departmentId: deptId,
        departmentName: String(access.conv.department_name),
        departmentCode: String(access.conv.department_code),
        conversationCount: deptConvs.length,
        threads: deptConvs.map((c) => ({
          conversation: c,
          messages: messagesByConv.get(Number(c.id)) || [],
          attachments: attachmentsByConv.get(Number(c.id)) || [],
        })),
      };

      const labels = db
        .prepare(
          `SELECT l.id, l.slug, l.name, l.color, l.description
           FROM conversation_label_links cll
           JOIN conversation_labels l ON l.id = cll.label_id
           WHERE cll.conversation_id = ?
           ORDER BY l.name ASC`
        )
        .all(convId);

      const memberProfile = db
        .prepare(
          `SELECT id, member_code, full_name, mobile_number, email, employee_number, membership_number,
                  date_of_birth, branch_or_office, address, occupation_or_agency,
                  account_status, mobile_verified, email_verified, verified_at,
                  last_login_at, created_at
           FROM member_accounts
           WHERE id = ?`
        )
        .get(memberId);

      const crmNoteRow = db
        .prepare(
          `SELECT n.notes, n.updated_at, u.full_name as updated_by_name
           FROM member_crm_notes n
           LEFT JOIN users u ON u.id = n.updated_by
           WHERE n.member_id = ?`
        )
        .get(memberId) as { notes: string; updated_at: string; updated_by_name: string | null } | undefined;

      const recentConversations = db
        .prepare(
          `SELECT c.id, c.conversation_code, c.subject, c.status, c.priority,
                  d.name as department_name, d.code as department_code,
                  cat.name as category_name, c.created_at, c.last_activity_at
           FROM member_conversations c
           JOIN departments d ON d.id = c.assigned_department_id
           JOIN portal_inquiry_categories cat ON cat.id = c.category_id
           WHERE c.member_id = ? AND ${timelineFilter}
           ORDER BY c.last_activity_at DESC
           LIMIT 15`
        )
        .all(memberId);

      const rating = db
        .prepare(
          `SELECT rating, feedback, created_at, updated_at
           FROM conversation_ratings
           WHERE conversation_id = ?`
        )
        .get(convId) as { rating: number; feedback: string; created_at: string; updated_at: string } | undefined;

      const sla = computeConversationSla(access.conv as {
        status: unknown;
        created_at: unknown;
        first_staff_response_at?: unknown;
        resolved_at?: unknown;
        sla_first_response_hours?: unknown;
        sla_resolution_hours?: unknown;
      });

      res.json({
        conversation: access.conv,
        messages,
        attachments,
        history,
        departmentTimeline,
        labels,
        sla,
        rating: rating || null,
        memberCrm: {
          member: memberProfile,
          privateNotes: crmNoteRow?.notes || '',
          notesUpdatedAt: crmNoteRow?.updated_at || null,
          notesUpdatedBy: crmNoteRow?.updated_by_name || null,
          recentConversations,
        },
      });
    })
  );

  router.get(
    '/member-comms/conversations/:id/export.pdf',
    requirePermission('portal.inbox.read'),
    asyncHandler((req, res) => {
      const convId = Number(req.params.id);
      const access = assertConversationAccess(convId, req.user!);
      if (!access.ok) {
        res.status(access.status).json({ error: access.error, code: access.status === 404 ? 'NOT_FOUND' : 'FORBIDDEN' });
        return;
      }

      const conv = access.conv;
      const messages = db
        .prepare(
          `SELECT m.sender_type, m.visibility, m.body, m.created_at,
                  CASE
                    WHEN m.sender_type = 'member' THEN ma.full_name
                    WHEN m.sender_type = 'staff' THEN u.full_name
                    ELSE 'QPSTEMPC LINK'
                  END AS sender_name
           FROM member_conversation_messages m
           LEFT JOIN member_accounts ma ON ma.id = m.sender_member_id
           LEFT JOIN users u ON u.id = m.sender_user_id
           WHERE m.conversation_id = ?
           ORDER BY m.created_at ASC, m.id ASC`
        )
        .all(convId) as Array<{ sender_type: string; visibility: string; body: string; created_at: string; sender_name: string }>;
      const attachments = db
        .prepare(
          `SELECT original_filename, mime_type, file_size, created_at
           FROM member_conversation_attachments
           WHERE conversation_id = ?
           ORDER BY created_at ASC, id ASC`
        )
        .all(convId) as Array<{ original_filename: string; mime_type: string; file_size: number; created_at: string }>;
      const rating = db
        .prepare('SELECT rating, feedback, created_at FROM conversation_ratings WHERE conversation_id = ?')
        .get(convId) as { rating: number; feedback: string; created_at: string } | undefined;

      const doc = new jsPDF({ unit: 'pt', format: 'a4' });
      const left = 42;
      const pageWidth = doc.internal.pageSize.getWidth();
      let y = 48;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(16);
      doc.text('QPSTEMPC LINK Conversation Record', left, y);
      y += 24;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      const headerLines = [
        `Conversation: ${String(conv.conversation_code)}`,
        `Member: ${String(conv.member_name)}`,
        `Department: ${String(conv.department_name)}`,
        `Subject: ${String(conv.subject)}`,
        `Status: ${String(conv.status)}`,
        `Created: ${String(conv.created_at)}`,
      ];
      for (const line of headerLines) {
        doc.text(doc.splitTextToSize(line, pageWidth - left * 2), left, y);
        y += 15;
      }
      if (conv.resolution_summary) {
        doc.text(doc.splitTextToSize(`Resolution: ${String(conv.resolution_summary)}`, pageWidth - left * 2), left, y);
        y += 15;
      }
      if (rating) {
        doc.text(doc.splitTextToSize(`Member Rating: ${rating.rating}/5${rating.feedback ? ` — ${rating.feedback}` : ''}`, pageWidth - left * 2), left, y);
        y += 15;
      }

      y += 8;
      doc.setFont('helvetica', 'bold');
      doc.text('Conversation Messages', left, y);
      y += 18;
      doc.setFont('helvetica', 'normal');
      for (const message of messages) {
        const marker = message.visibility === 'internal_note' ? ' [INTERNAL]' : '';
        const lines = doc.splitTextToSize(
          `${message.created_at} — ${message.sender_name}${marker}: ${message.body}`,
          pageWidth - left * 2
        );
        if (y + lines.length * 12 > doc.internal.pageSize.getHeight() - 42) {
          doc.addPage();
          y = 48;
        }
        doc.text(lines, left, y);
        y += lines.length * 12 + 8;
      }

      y += 8;
      doc.setFont('helvetica', 'bold');
      doc.text('Attachments', left, y);
      y += 18;
      doc.setFont('helvetica', 'normal');
      if (attachments.length === 0) {
        doc.text('No attachments.', left, y);
      } else {
        for (const attachment of attachments) {
          const line = `${attachment.created_at} — ${attachment.original_filename} (${attachment.mime_type}, ${attachment.file_size} bytes)`;
          const lines = doc.splitTextToSize(line, pageWidth - left * 2);
          if (y + lines.length * 12 > doc.internal.pageSize.getHeight() - 42) {
            doc.addPage();
            y = 48;
          }
          doc.text(lines, left, y);
          y += lines.length * 12 + 6;
        }
      }

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'CONVERSATION_PDF_EXPORTED',
        entityType: 'member_conversation',
        entityId: convId,
        details: { conversationCode: conv.conversation_code },
        ipAddress: req.clientIp,
        severity: 'info',
      });

      const pdfBuffer = Buffer.from(doc.output('arraybuffer'));
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${String(conv.conversation_code).replace(/[^A-Za-z0-9_-]/g, '_')}-conversation.pdf"`);
      res.setHeader('Content-Length', String(pdfBuffer.length));
      res.send(pdfBuffer);
    })
  );

  router.post(
    '/member-comms/conversations/:id/reply',
    requirePermission('portal.inbox.reply'),
    asyncHandler((req, res) => {
      const convId = Number(req.params.id);
      const schema = z.object({
        body: z.string().trim().min(1, 'Reply body cannot be empty').max(5000),
        visibility: z.enum(['public', 'internal_note']).default('public'),
        nextStatus: z.enum(CONVERSATION_STATUSES).optional(),
        replyToMessageId: z.number().int().positive().nullable().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reply payload', code: 'VALIDATION_ERROR' });
        return;
      }

      const access = assertConversationAccess(convId, req.user!);
      if (!access.ok) {
        res.status(access.status).json({ error: access.error });
        return;
      }

      const conv = access.conv;
      const { body, visibility, nextStatus, replyToMessageId } = parsed.data;

      if (nextStatus && !isValidStaffStatusTransition(conv.status as ConversationStatus, nextStatus)) {
        res.status(400).json({ error: `Cannot transition from ${conv.status} to ${nextStatus}`, code: 'INVALID_TRANSITION' });
        return;
      }

      let validatedReplyToId: number | null = null;
      if (replyToMessageId) {
        const refMsg = db
          .prepare('SELECT id, conversation_id, visibility FROM member_conversation_messages WHERE id = ? AND conversation_id = ?')
          .get(replyToMessageId, convId) as { id: number; conversation_id: number; visibility: string } | undefined;
        if (!refMsg) {
          res.status(404).json({ error: 'Quoted message not found in this conversation.', code: 'QUOTE_NOT_FOUND' });
          return;
        }
        // Strict privacy wall: a public reply visible to members must NEVER quote an internal staff note
        if (visibility === 'public' && refMsg.visibility === 'internal_note') {
          res.status(400).json({
            error: 'Public member replies cannot quote internal staff notes.',
            code: 'CANNOT_QUOTE_INTERNAL_NOTE',
          });
          return;
        }
        validatedReplyToId = refMsg.id;
      }

      const ins = db
        .prepare(
          `INSERT INTO member_conversation_messages
           (conversation_id, sender_type, sender_user_id, visibility, body, reply_to_message_id)
           VALUES (?, 'staff', ?, ?, ?, ?)`
        )
        .run(convId, req.user!.id, visibility, body, validatedReplyToId);

      let updatedStatus = String(conv.status);
      if (nextStatus) {
        updatedStatus = nextStatus;
      } else if (visibility === 'public' && ['new', 'pending_assignment', 'assigned', 'waiting_for_department', 'reopened'].includes(updatedStatus)) {
        updatedStatus = 'waiting_for_member';
      }

      const assignedId = Number(conv.assigned_employee_id ?? req.user!.id);

      if (visibility === 'public') {
        db.prepare(
          `UPDATE member_conversations
           SET status = ?,
               assigned_employee_id = COALESCE(assigned_employee_id, ?),
               first_staff_response_at = COALESCE(first_staff_response_at, datetime('now')),
               last_activity_at = datetime('now'),
               last_staff_read_at = datetime('now'),
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(updatedStatus, assignedId, convId);

        createMemberNotification(db, {
          memberId: Number(conv.member_id),
          title: `New Staff Reply (${conv.conversation_code})`,
          body: `${req.user!.fullName} replied on "${conv.subject}".`,
          category: 'reply',
          linkPath: `/portal/conversations/${convId}`,
        });
      } else {
        db.prepare(
          `UPDATE member_conversations
           SET last_staff_read_at = datetime('now'), updated_at = datetime('now')
           WHERE id = ?`
        ).run(convId);

        db.prepare(
          `INSERT INTO member_conversation_history
           (conversation_id, actor_type, actor_name, action, notes)
           VALUES (?, 'staff', ?, 'internal_note_added', 'Added internal staff-only note')`
        ).run(convId, req.user!.fullName);
      }

      if (updatedStatus !== conv.status) {
        db.prepare(
          `INSERT INTO member_conversation_history
           (conversation_id, actor_type, actor_name, action, from_status, to_status, notes)
           VALUES (?, 'staff', ?, 'status_changed', ?, ?, 'Status updated alongside staff reply')`
        ).run(convId, req.user!.fullName, String(conv.status), updatedStatus);
      }

      broadcastConversationUpdate({
        memberId: Number(conv.member_id),
        departmentId: Number(conv.assigned_department_id),
        assignedEmployeeId: Number(assignedId),
        type: 'message:created',
        conversationId: convId,
        visibility,
        payload: {
          message: {
            id: Number(ins.lastInsertRowid),
            conversation_id: convId,
            sender_type: 'staff',
            sender_name: req.user!.fullName,
            visibility,
            body,
            created_at: new Date().toISOString(),
          },
          status: updatedStatus,
        },
      });

      const createdMsg = db.prepare('SELECT * FROM member_conversation_messages WHERE id = ?').get(ins.lastInsertRowid);
      res.status(201).json({ message: createdMsg, status: updatedStatus });
    })
  );

  router.post(
    '/member-comms/conversations/:id/attachments',
    requirePermission('portal.inbox.reply'),
    upload.single('file'),
    asyncHandler((req, res) => {
      const convId = Number(req.params.id);
      const uploadedFile = req.file;
      if (!uploadedFile) {
        res.status(400).json({ error: 'Please select a file.', code: 'FILE_REQUIRED' });
        return;
      }

      const cleanupTemp = () => {
        if (fs.existsSync(uploadedFile.path)) fs.rmSync(uploadedFile.path, { force: true });
      };

      try {
        const access = assertConversationAccess(convId, req.user!);
        if (!access.ok) {
          cleanupTemp();
          res.status(access.status).json({ error: access.error });
          return;
        }

        const settings = getPortalSettings(db);
        const validation = validatePortalAttachmentFile(
          uploadedFile.path,
          uploadedFile.originalname,
          uploadedFile.mimetype,
          uploadedFile.size,
          settings.allowedExtensions,
          settings.maxAttachmentMb * 1024 * 1024
        );
        if (!validation.ok) {
          cleanupTemp();
          res.status(400).json({ error: validation.error, code: validation.code });
          return;
        }

        const safeOriginalName = path.basename(uploadedFile.originalname);
        const caption = String(req.body?.caption || '').trim().slice(0, 2000);
        const msgBody = caption || `Shared file: ${safeOriginalName}`;

        const storedFilename = `${crypto.randomUUID()}.${validation.ext}`;
        const destPath = safeResolveInDir(portalFilesDir, storedFilename);
        const buf = fs.readFileSync(uploadedFile.path);
        const sha256Hash = crypto.createHash('sha256').update(buf).digest('hex');
        fs.writeFileSync(destPath, buf);
        cleanupTemp();

        let messageId = 0;
        let attachmentId = 0;
        try {
          const result = withTransaction(db, () => {
            const msgIns = db
              .prepare(
                `INSERT INTO member_conversation_messages
                 (conversation_id, sender_type, sender_user_id, visibility, body)
                 VALUES (?, 'staff', ?, 'public', ?)`
              )
              .run(convId, req.user!.id, msgBody);
            const mId = Number(msgIns.lastInsertRowid);

            const attIns = db
              .prepare(
                `INSERT INTO member_conversation_attachments
                 (conversation_id, message_id, uploader_type, uploader_user_id, original_filename,
                  stored_filename, mime_type, file_size, sha256_hash, scan_status)
                 VALUES (?, ?, 'staff', ?, ?, ?, ?, ?, ?, 'scanner_unavailable')`
              )
              .run(
                convId,
                mId,
                req.user!.id,
                safeOriginalName,
                storedFilename,
                uploadedFile.mimetype || 'application/octet-stream',
                uploadedFile.size,
                sha256Hash
              );

            db.prepare(
              `UPDATE member_conversations
               SET first_staff_response_at = COALESCE(first_staff_response_at, datetime('now')),
                   last_activity_at = datetime('now'),
                   last_staff_read_at = datetime('now'),
                   updated_at = datetime('now')
               WHERE id = ?`
            ).run(convId);

            createMemberNotification(db, {
              memberId: Number(access.conv.member_id),
              title: `New Attachment (${access.conv.conversation_code})`,
              body: `${req.user!.fullName} shared ${safeOriginalName} on "${access.conv.subject}".`,
              category: 'reply',
              linkPath: `/portal/conversations/${convId}`,
            });

            return { mId, aId: Number(attIns.lastInsertRowid) };
          });
          messageId = result.mId;
          attachmentId = result.aId;
        } catch (dbErr) {
          if (fs.existsSync(destPath)) fs.rmSync(destPath, { force: true });
          throw dbErr;
        }

        broadcastConversationUpdate({
          memberId: Number(access.conv.member_id),
          departmentId: Number(access.conv.assigned_department_id),
          assignedEmployeeId: access.conv.assigned_employee_id ? Number(access.conv.assigned_employee_id) : null,
          type: 'attachment:uploaded',
          conversationId: convId,
          visibility: 'public',
          payload: {
            sender_type: 'staff',
            sender_name: req.user!.fullName,
            filename: safeOriginalName,
            messageId,
          },
        });

        const attachment = db
          .prepare('SELECT * FROM member_conversation_attachments WHERE id = ?')
          .get(attachmentId);
        const message = db
          .prepare('SELECT * FROM member_conversation_messages WHERE id = ?')
          .get(messageId);
        res.status(201).json({ attachment, message });
      } catch (err) {
        cleanupTemp();
        throw err;
      }
    })
  );

  router.get(
    '/member-comms/attachments/:attachmentId',
    requirePermission('portal.inbox.read'),
    asyncHandler((req, res) => {
      const attId = Number(req.params.attachmentId);
      const row = db
        .prepare('SELECT * FROM member_conversation_attachments WHERE id = ?')
        .get(attId) as
        | { id: number; conversation_id: number; original_filename: string; stored_filename: string; mime_type: string }
        | undefined;
      if (!row) {
        res.status(404).json({ error: 'Attachment not found', code: 'NOT_FOUND' });
        return;
      }

      const access = assertConversationAccess(row.conversation_id, req.user!);
      if (!access.ok) {
        res.status(access.status).json({ error: access.error });
        return;
      }

      const scanStatus = (row as { scan_status?: string }).scan_status;
      if (config.quarantineUnscannedUploads && scanStatus !== 'clean') {
        res.status(423).json({
          error: 'Attachment is quarantined pending malware scan clearance.',
          code: 'ATTACHMENT_QUARANTINED',
        });
        return;
      }

      const filePath = safeResolveInDir(portalFilesDir, row.stored_filename);
      if (!fs.existsSync(filePath)) {
        res.status(404).json({ error: 'Attachment file missing', code: 'FILE_MISSING' });
        return;
      }

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'STAFF_PORTAL_ATTACHMENT_DOWNLOADED',
        entityType: 'member_conversation_attachment',
        entityId: row.id,
        details: { conversationId: row.conversation_id, filename: row.original_filename },
        ipAddress: req.clientIp,
      });

      const ext = path.extname(row.stored_filename).toLowerCase().replace(/^\./, '');
      const safeMimeByExt: Record<string, string> = {
        jpg: 'image/jpeg',
        jpeg: 'image/jpeg',
        png: 'image/png',
        pdf: 'application/pdf',
        doc: 'application/msword',
        docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
        xls: 'application/vnd.ms-excel',
        xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        csv: 'text/csv; charset=utf-8',
        txt: 'text/plain; charset=utf-8',
      };
      const safeMime = safeMimeByExt[ext] || 'application/octet-stream';
      const wantsPreview = req.query.preview === '1' || req.query.preview === 'true';
      const allowInline = wantsPreview && (ext === 'jpg' || ext === 'jpeg' || ext === 'png');

      const safeName = row.original_filename.replace(/["\\\r\n;]/g, '_');
      res.setHeader('Content-Type', safeMime);
      res.setHeader('Content-Disposition', `${allowInline ? 'inline' : 'attachment'}; filename="${safeName}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      fs.createReadStream(filePath).pipe(res);
    })
  );

  router.post(
    '/member-comms/conversations/:id/assign',
    requirePermission('portal.inbox.manage'),
    asyncHandler((req, res) => {
      const convId = Number(req.params.id);
      const schema = z.object({ employeeId: z.number().int().positive().nullable() });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid assignee ID', code: 'VALIDATION_ERROR' });
        return;
      }

      const access = assertConversationAccess(convId, req.user!);
      if (!access.ok) {
        res.status(access.status).json({ error: access.error });
        return;
      }

      const conv = access.conv;
      const empId = parsed.data.employeeId;
      let empName = 'Unassigned Queue';
      if (empId) {
        const emp = db
          .prepare("SELECT id, full_name FROM users WHERE id = ? AND status = 'active'")
          .get(empId) as { id: number; full_name: string } | undefined;
        if (!emp) {
          res.status(404).json({ error: 'Target staff member not found or inactive', code: 'EMPLOYEE_NOT_FOUND' });
          return;
        }
        empName = emp.full_name;
      }

      const nextStatus =
        empId && ['new', 'pending_assignment'].includes(String(conv.status))
          ? 'assigned'
          : !empId && conv.status === 'assigned'
            ? 'pending_assignment'
            : String(conv.status);

      db.prepare(
        `UPDATE member_conversations
         SET assigned_employee_id = ?, status = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(empId, nextStatus, convId);

      const action = conv.assigned_employee_id ? 'reassigned' : 'assigned';
      db.prepare(
        `INSERT INTO member_conversation_history
         (conversation_id, actor_type, actor_name, action, from_status, to_status, notes)
         VALUES (?, 'staff', ?, ?, ?, ?, ?)`
      ).run(convId, req.user!.fullName, action, String(conv.status), nextStatus, `Assigned to ${empName}`);

      if (empId && empId !== req.user!.id) {
        createNotification(db, {
          userId: empId,
          title: `Conversation Assigned (${conv.conversation_code})`,
          body: `${req.user!.fullName} assigned "${conv.subject}" to you.`,
          category: 'member_comms',
          linkPath: `/member-comms?conv=${convId}`,
        });
      }

      createMemberNotification(db, {
        memberId: Number(conv.member_id),
        title: `Inquiry Assigned (${conv.conversation_code})`,
        body: `Your inquiry "${conv.subject}" is now being handled by ${empName}.`,
        category: 'assignment',
        linkPath: `/portal/conversations/${convId}`,
      });

      broadcastConversationUpdate({
        memberId: Number(conv.member_id),
        departmentId: Number(conv.assigned_department_id),
        assignedEmployeeId: empId,
        type: 'conversation:updated',
        conversationId: convId,
        visibility: 'public',
        payload: { assignedEmployeeId: empId, status: nextStatus },
      });

      res.json({ assignedEmployeeId: empId, status: nextStatus });
    })
  );

  router.post(
    '/member-comms/conversations/:id/refer',
    requirePermission('portal.inbox.manage'),
    asyncHandler((req, res) => {
      const convId = Number(req.params.id);
      const schema = z.object({
        departmentId: z.number().int().positive(),
        employeeId: z.number().int().positive().nullable().optional(),
        notes: z.string().trim().min(2, 'Enter referral notes').max(1000),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid referral', code: 'VALIDATION_ERROR' });
        return;
      }

      const access = assertConversationAccess(convId, req.user!);
      if (!access.ok) {
        res.status(access.status).json({ error: access.error });
        return;
      }
      const conv = access.conv;

      const dept = db.prepare('SELECT id, name FROM departments WHERE id = ?').get(parsed.data.departmentId) as
        | { id: number; name: string }
        | undefined;
      if (!dept) {
        res.status(404).json({ error: 'Target department not found', code: 'DEPT_NOT_FOUND' });
        return;
      }

      const nextStatus = parsed.data.employeeId ? 'assigned' : 'waiting_for_department';
      db.prepare(
        `UPDATE member_conversations
         SET assigned_department_id = ?,
             assigned_employee_id = ?,
             status = ?,
             last_activity_at = datetime('now'),
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(dept.id, parsed.data.employeeId ?? null, nextStatus, convId);

      db.prepare(
        `INSERT INTO member_conversation_history
         (conversation_id, actor_type, actor_name, action, from_status, to_status, notes)
         VALUES (?, 'staff', ?, 'referred', ?, ?, ?)`
      ).run(convId, req.user!.fullName, String(conv.status), nextStatus, `Referred to ${dept.name}: ${parsed.data.notes}`);

      db.prepare(
        `INSERT INTO member_conversation_messages
         (conversation_id, sender_type, sender_user_id, visibility, body)
         VALUES (?, 'staff', ?, 'internal_note', ?)`
      ).run(convId, req.user!.id, `Referred to ${dept.name}: ${parsed.data.notes}`);

      createMemberNotification(db, {
        memberId: Number(conv.member_id),
        title: `Inquiry Routed (${conv.conversation_code})`,
        body: `Your inquiry has been referred to the ${dept.name} Department for specialized assistance.`,
        category: 'assignment',
        linkPath: `/portal/conversations/${convId}`,
      });

      broadcastConversationUpdate({
        memberId: Number(conv.member_id),
        departmentId: dept.id,
        assignedEmployeeId: parsed.data.employeeId ?? null,
        type: 'conversation:updated',
        conversationId: convId,
        visibility: 'public',
        payload: { assignedDepartmentId: dept.id, status: nextStatus },
      });

      res.json({ assignedDepartmentId: dept.id, status: nextStatus });
    })
  );

  router.post(
    '/member-comms/conversations/:id/escalate',
    requirePermission('portal.inbox.manage'),
    asyncHandler((req, res) => {
      const convId = Number(req.params.id);
      const schema = z.object({
        reason: z.string().trim().min(3, 'Provide escalation justification').max(1000),
        priority: z.enum(['high', 'urgent']).default('urgent'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Escalation reason required', code: 'VALIDATION_ERROR' });
        return;
      }

      const access = assertConversationAccess(convId, req.user!);
      if (!access.ok) {
        res.status(access.status).json({ error: access.error });
        return;
      }
      const conv = access.conv;

      const nextLevel = Number(conv.escalation_level || 0) + 1;
      db.prepare(
        `UPDATE member_conversations
         SET escalation_level = ?, escalation_reason = ?, priority = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(nextLevel, parsed.data.reason, parsed.data.priority, convId);

      db.prepare(
        `INSERT INTO member_conversation_history
         (conversation_id, actor_type, actor_name, action, notes)
         VALUES (?, 'staff', ?, 'escalated', ?)`
      ).run(convId, req.user!.fullName, `Escalated to level ${nextLevel} (${parsed.data.priority}): ${parsed.data.reason}`);

      const heads = db
        .prepare(
          `SELECT u.id FROM users u
           JOIN roles r ON r.id = u.role_id
           WHERE u.status = 'active' AND (r.code IN ('management', 'dept_head', 'sys_admin'))`
        )
        .all() as Array<{ id: number }>;
      for (const h of heads) {
        createNotification(db, {
          userId: h.id,
          title: `Escalated Member Inquiry (${conv.conversation_code})`,
          body: `${req.user!.fullName} escalated "${conv.subject}": ${parsed.data.reason}`,
          category: 'escalation',
          linkPath: `/member-comms?conv=${convId}`,
        });
      }

      res.json({ escalationLevel: nextLevel, priority: parsed.data.priority });
    })
  );

  router.post(
    '/member-comms/conversations/:id/status',
    requirePermission('portal.inbox.manage'),
    asyncHandler((req, res) => {
      const convId = Number(req.params.id);
      const schema = z.object({
        status: z.enum(CONVERSATION_STATUSES),
        resolutionSummary: z.string().trim().max(2000).optional(),
        notes: z.string().trim().max(1000).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid status update', code: 'VALIDATION_ERROR' });
        return;
      }

      const access = assertConversationAccess(convId, req.user!);
      if (!access.ok) {
        res.status(access.status).json({ error: access.error });
        return;
      }
      const conv = access.conv;
      const fromStatus = String(conv.status) as ConversationStatus;
      const toStatus = parsed.data.status;

      if (!isValidStaffStatusTransition(fromStatus, toStatus)) {
        res.status(400).json({ error: `Status transition from "${fromStatus}" to "${toStatus}" is not permitted.`, code: 'INVALID_TRANSITION' });
        return;
      }

      if (toStatus === 'resolved') {
        db.prepare(
          `UPDATE member_conversations
           SET status = 'resolved',
               resolved_at = datetime('now'),
               resolved_by = ?,
               resolution_summary = ?,
               last_activity_at = datetime('now'),
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          req.user!.id,
          parsed.data.resolutionSummary || String(conv.resolution_summary || '') || 'Resolved by staff',
          convId
        );

        createMemberNotification(db, {
          memberId: Number(conv.member_id),
          title: `Inquiry Resolved (${conv.conversation_code})`,
          body: `Your inquiry "${conv.subject}" has been marked resolved.`,
          category: 'resolution',
          linkPath: `/portal/conversations/${convId}`,
        });
      } else if (toStatus === 'closed') {
        db.prepare(
          `UPDATE member_conversations
           SET status = 'closed',
               closed_at = datetime('now'),
               last_activity_at = datetime('now'),
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(convId);
      } else if (toStatus === 'reopened') {
        db.prepare(
          `UPDATE member_conversations
           SET status = 'reopened',
               reopened_at = datetime('now'),
               reopen_count = reopen_count + 1,
               last_activity_at = datetime('now'),
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(convId);
      } else {
        db.prepare(
          `UPDATE member_conversations
           SET status = ?, last_activity_at = datetime('now'), updated_at = datetime('now')
           WHERE id = ?`
        ).run(toStatus, convId);
      }

      const actionName =
        toStatus === 'resolved'
          ? 'resolved'
          : toStatus === 'closed'
            ? 'closed'
            : toStatus === 'reopened'
              ? 'reopened'
              : 'status_changed';

      db.prepare(
        `INSERT INTO member_conversation_history
         (conversation_id, actor_type, actor_name, action, from_status, to_status, notes)
         VALUES (?, 'staff', ?, ?, ?, ?, ?)`
      ).run(
        convId,
        req.user!.fullName,
        actionName,
        fromStatus,
        toStatus,
        parsed.data.notes || parsed.data.resolutionSummary || `Updated status to ${toStatus}`
      );

      broadcastConversationUpdate({
        memberId: Number(conv.member_id),
        departmentId: Number(conv.assigned_department_id),
        assignedEmployeeId: conv.assigned_employee_id ? Number(conv.assigned_employee_id) : null,
        type: 'conversation:updated',
        conversationId: convId,
        visibility: 'public',
        payload: { status: toStatus },
      });

      res.json({ status: toStatus });
    })
  );

  /* ========== SAVED REPLIES, LABELS & MEMBER CRM (STAFF-ONLY) ========== */

  router.get(
    '/member-comms/saved-replies',
    requirePermission('portal.inbox.read'),
    asyncHandler((req, res) => {
      const deptId = req.user!.primaryDepartmentId;
      const crossDept = isCrossDeptViewer(req.user!);
      const replies = crossDept
        ? db
            .prepare(
              `SELECT r.id, r.shortcut, r.title, r.body, r.department_id, r.usage_count,
                      r.created_at, r.updated_at, d.name as department_name, u.full_name as created_by_name
               FROM saved_replies r
               LEFT JOIN departments d ON d.id = r.department_id
               LEFT JOIN users u ON u.id = r.created_by
               ORDER BY r.usage_count DESC, r.title ASC`
            )
            .all()
        : db
            .prepare(
              `SELECT r.id, r.shortcut, r.title, r.body, r.department_id, r.usage_count,
                      r.created_at, r.updated_at, d.name as department_name, u.full_name as created_by_name
               FROM saved_replies r
               LEFT JOIN departments d ON d.id = r.department_id
               LEFT JOIN users u ON u.id = r.created_by
               WHERE r.department_id IS NULL OR r.department_id = ?
               ORDER BY r.usage_count DESC, r.title ASC`
            )
            .all(deptId ?? -1);
      res.json({ savedReplies: replies });
    })
  );

  router.post(
    '/member-comms/saved-replies',
    requirePermission('portal.inbox.reply'),
    asyncHandler((req, res) => {
      const schema = z.object({
        shortcut: z
          .string()
          .trim()
          .transform((v) => v.replace(/^\/+/, '').toLowerCase())
          .refine((v) => /^[a-z0-9_-]{2,32}$/.test(v), 'Shortcut must be 2-32 lowercase letters, numbers, hyphens, or underscores'),
        title: z.string().trim().min(2, 'Enter a short title').max(120),
        body: z.string().trim().min(3, 'Enter reply text').max(3000),
        departmentId: z.number().int().positive().nullable().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid saved reply', code: 'VALIDATION_ERROR' });
        return;
      }

      const d = parsed.data;
      const existing = db.prepare('SELECT id FROM saved_replies WHERE shortcut = ?').get(d.shortcut);
      if (existing) {
        res.status(409).json({ error: `Shortcut "/${d.shortcut}" is already in use.`, code: 'SHORTCUT_EXISTS' });
        return;
      }

      const ins = db
        .prepare(
          `INSERT INTO saved_replies (shortcut, title, body, department_id, created_by)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(d.shortcut, d.title, d.body, d.departmentId ?? null, req.user!.id);

      const savedReply = db.prepare('SELECT * FROM saved_replies WHERE id = ?').get(ins.lastInsertRowid);
      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'SAVED_REPLY_CREATED',
        entityType: 'saved_reply',
        entityId: Number(ins.lastInsertRowid),
        details: { shortcut: d.shortcut, title: d.title },
        ipAddress: req.clientIp,
      });

      res.status(201).json({ savedReply });
    })
  );

  router.patch(
    '/member-comms/saved-replies/:id',
    requirePermission('portal.inbox.reply'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const u = req.user!;
      const current = db.prepare('SELECT * FROM saved_replies WHERE id = ?').get(id) as
        | { id: number; shortcut: string; title: string; body: string; department_id: number | null; created_by: number | null }
        | undefined;
      if (!current) {
        res.status(404).json({ error: 'Saved reply not found.', code: 'NOT_FOUND' });
        return;
      }
      const canEditReply =
        isCrossDeptViewer(u) ||
        current.created_by === u.id ||
        (current.department_id != null && current.department_id === u.primaryDepartmentId);
      if (!canEditReply) {
        res.status(403).json({ error: 'You do not have permission to edit this saved reply.', code: 'FORBIDDEN' });
        return;
      }
      const schema = z.object({
        shortcut: z
          .string()
          .trim()
          .transform((v) => v.replace(/^\/+/, '').toLowerCase())
          .refine((v) => /^[a-z0-9_-]{2,32}$/.test(v), 'Shortcut must be 2-32 lowercase letters, numbers, hyphens, or underscores')
          .optional(),
        title: z.string().trim().min(2).max(120).optional(),
        body: z.string().trim().min(3).max(3000).optional(),
        departmentId: z.number().int().positive().nullable().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update', code: 'VALIDATION_ERROR' });
        return;
      }
      const d = parsed.data;
      if (!isCrossDeptViewer(u) && d.departmentId !== undefined && d.departmentId !== u.primaryDepartmentId) {
        res.status(403).json({ error: 'You can only assign saved replies to your own department.', code: 'FORBIDDEN' });
        return;
      }
      if (d.shortcut && d.shortcut !== current.shortcut) {
        const dup = db.prepare('SELECT id FROM saved_replies WHERE shortcut = ? AND id != ?').get(d.shortcut, id);
        if (dup) {
          res.status(409).json({ error: `Shortcut "/${d.shortcut}" is already in use.`, code: 'SHORTCUT_EXISTS' });
          return;
        }
      }
      db.prepare(
        `UPDATE saved_replies
         SET shortcut = ?, title = ?, body = ?, department_id = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        d.shortcut ?? current.shortcut,
        d.title ?? current.title,
        d.body ?? current.body,
        d.departmentId !== undefined ? d.departmentId : current.department_id,
        id
      );
      const updated = db.prepare('SELECT * FROM saved_replies WHERE id = ?').get(id);
      res.json({ savedReply: updated });
    })
  );

  router.post(
    '/member-comms/saved-replies/:id/use',
    requirePermission('portal.inbox.reply'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const result = db
        .prepare(`UPDATE saved_replies SET usage_count = usage_count + 1, updated_at = datetime('now') WHERE id = ?`)
        .run(id);
      if (!result.changes) {
        res.status(404).json({ error: 'Saved reply not found.', code: 'NOT_FOUND' });
        return;
      }
      const updated = db.prepare('SELECT id, usage_count FROM saved_replies WHERE id = ?').get(id);
      res.json({ savedReply: updated });
    })
  );

  router.delete(
    '/member-comms/saved-replies/:id',
    requirePermission('portal.inbox.manage'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const existing = db.prepare('SELECT id, shortcut FROM saved_replies WHERE id = ?').get(id) as
        | { id: number; shortcut: string }
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Saved reply not found.', code: 'NOT_FOUND' });
        return;
      }
      db.prepare('DELETE FROM saved_replies WHERE id = ?').run(id);
      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'SAVED_REPLY_DELETED',
        entityType: 'saved_reply',
        entityId: id,
        details: { shortcut: existing.shortcut },
        ipAddress: req.clientIp,
      });
      res.json({ deleted: true });
    })
  );

  router.get(
    '/member-comms/labels',
    requirePermission('portal.inbox.read'),
    asyncHandler((_req, res) => {
      const labels = db
        .prepare(
          `SELECT l.id, l.slug, l.name, l.color, l.description, l.created_at,
                  (SELECT COUNT(*) FROM conversation_label_links cll WHERE cll.label_id = l.id) as usage_count
           FROM conversation_labels l
           ORDER BY l.name ASC`
        )
        .all();
      res.json({ labels });
    })
  );

  router.post(
    '/member-comms/labels',
    requirePermission('portal.inbox.manage'),
    asyncHandler((req, res) => {
      const schema = z.object({
        name: z.string().trim().min(2, 'Enter a label name').max(40),
        color: z.string().trim().regex(/^#[0-9A-Fa-f]{6}$/, 'Color must be a valid hex code').default('#2E7D32'),
        description: z.string().trim().max(200).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid label', code: 'VALIDATION_ERROR' });
        return;
      }
      const d = parsed.data;
      const slug = d.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '')
        .slice(0, 40);
      if (!slug) {
        res.status(400).json({ error: 'Label name must contain letters or numbers.', code: 'VALIDATION_ERROR' });
        return;
      }
      const dup = db
        .prepare('SELECT id FROM conversation_labels WHERE lower(name) = lower(?) OR slug = ?')
        .get(d.name, slug);
      if (dup) {
        res.status(409).json({ error: 'A label with this name already exists.', code: 'LABEL_EXISTS' });
        return;
      }

      const ins = db
        .prepare(
          `INSERT INTO conversation_labels (slug, name, color, description, created_by)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(slug, d.name, d.color, d.description || '', req.user!.id);

      const label = db.prepare('SELECT * FROM conversation_labels WHERE id = ?').get(ins.lastInsertRowid);
      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'CONVERSATION_LABEL_CREATED',
        entityType: 'conversation_label',
        entityId: Number(ins.lastInsertRowid),
        details: { name: d.name, color: d.color },
        ipAddress: req.clientIp,
      });
      res.status(201).json({ label });
    })
  );

  router.delete(
    '/member-comms/labels/:id',
    requirePermission('portal.inbox.manage'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const existing = db.prepare('SELECT id, name FROM conversation_labels WHERE id = ?').get(id) as
        | { id: number; name: string }
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Label not found.', code: 'NOT_FOUND' });
        return;
      }
      db.prepare('DELETE FROM conversation_labels WHERE id = ?').run(id);
      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'CONVERSATION_LABEL_DELETED',
        entityType: 'conversation_label',
        entityId: id,
        details: { name: existing.name },
        ipAddress: req.clientIp,
      });
      res.json({ deleted: true });
    })
  );

  router.post(
    '/member-comms/conversations/:id/labels',
    requirePermission('portal.inbox.reply'),
    asyncHandler((req, res) => {
      const convId = Number(req.params.id);
      const schema = z.object({
        labelId: z.number().int().positive(),
        action: z.enum(['toggle', 'add', 'remove']).default('toggle'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid label action', code: 'VALIDATION_ERROR' });
        return;
      }

      const access = assertConversationAccess(convId, req.user!);
      if (!access.ok) {
        res.status(access.status).json({ error: access.error });
        return;
      }

      const label = db
        .prepare('SELECT id, name FROM conversation_labels WHERE id = ?')
        .get(parsed.data.labelId) as { id: number; name: string } | undefined;
      if (!label) {
        res.status(404).json({ error: 'Label not found.', code: 'NOT_FOUND' });
        return;
      }

      const linked = db
        .prepare('SELECT 1 FROM conversation_label_links WHERE conversation_id = ? AND label_id = ?')
        .get(convId, label.id);

      const shouldAdd = parsed.data.action === 'add' || (parsed.data.action === 'toggle' && !linked);
      if (shouldAdd) {
        db.prepare(
          `INSERT OR IGNORE INTO conversation_label_links (conversation_id, label_id, added_by)
           VALUES (?, ?, ?)`
        ).run(convId, label.id, req.user!.id);
      } else {
        db.prepare('DELETE FROM conversation_label_links WHERE conversation_id = ? AND label_id = ?').run(
          convId,
          label.id
        );
      }

      db.prepare(
        `INSERT INTO member_conversation_history
         (conversation_id, actor_type, actor_name, action, notes)
         VALUES (?, 'staff', ?, 'internal_note_added', ?)`
      ).run(convId, req.user!.fullName, `${shouldAdd ? 'Added' : 'Removed'} internal label "${label.name}"`);

      const labels = db
        .prepare(
          `SELECT l.id, l.slug, l.name, l.color, l.description
           FROM conversation_label_links cll
           JOIN conversation_labels l ON l.id = cll.label_id
           WHERE cll.conversation_id = ?
           ORDER BY l.name ASC`
        )
        .all(convId);

      res.json({ labels });
    })
  );

  router.put(
    '/member-comms/members/:memberId/crm-notes',
    requirePermission('portal.inbox.reply'),
    asyncHandler((req, res) => {
      const memberId = Number(req.params.memberId);
      const schema = z.object({
        notes: z.string().max(4000),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Notes must be 4000 characters or fewer', code: 'VALIDATION_ERROR' });
        return;
      }

      const member = db.prepare('SELECT id, member_code FROM member_accounts WHERE id = ?').get(memberId) as
        | { id: number; member_code: string }
        | undefined;
      if (!member) {
        res.status(404).json({ error: 'Member account not found.', code: 'NOT_FOUND' });
        return;
      }

      if (!isCrossDeptViewer(req.user)) {
        const hasConvInScope = db
          .prepare(
            `SELECT 1 as ok FROM member_conversations
             WHERE member_id = ? AND (assigned_department_id = ? OR assigned_employee_id = ?)
             LIMIT 1`
          )
          .get(memberId, req.user!.primaryDepartmentId ?? -1, req.user!.id);
        if (!hasConvInScope) {
          res.status(403).json({
            error: 'You can only update CRM notes for members with conversations routed to your department.',
            code: 'FORBIDDEN',
          });
          return;
        }
      }

      db.prepare(
        `INSERT INTO member_crm_notes (member_id, notes, updated_by, updated_at)
         VALUES (?, ?, ?, datetime('now'))
         ON CONFLICT(member_id) DO UPDATE SET
           notes = excluded.notes,
           updated_by = excluded.updated_by,
           updated_at = datetime('now')`
      ).run(memberId, parsed.data.notes.trim(), req.user!.id);

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'MEMBER_CRM_NOTES_UPDATED',
        entityType: 'member_account',
        entityId: memberId,
        details: { memberCode: member.member_code, length: parsed.data.notes.trim().length },
        ipAddress: req.clientIp,
      });

      const saved = db
        .prepare(
          `SELECT n.notes, n.updated_at, u.full_name as updated_by_name
           FROM member_crm_notes n
           LEFT JOIN users u ON u.id = n.updated_by
           WHERE n.member_id = ?`
        )
        .get(memberId) as { notes: string; updated_at: string; updated_by_name: string | null };

      res.json({
        notes: saved.notes,
        updatedAt: saved.updated_at,
        updatedBy: saved.updated_by_name,
      });
    })
  );

  /* ========== PHASE 3: MESSAGE REACTIONS & BULK INBOX ACTIONS ========== */

  router.post(
    '/member-comms/messages/:messageId/reactions',
    requirePermission('portal.inbox.reply'),
    asyncHandler((req, res) => {
      const messageId = Number(req.params.messageId);
      const schema = z.object({
        emoji: z.enum(ALLOWED_REACTION_EMOJIS),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Unsupported reaction emoji.', code: 'VALIDATION_ERROR' });
        return;
      }

      const msg = db
        .prepare('SELECT id, conversation_id, visibility FROM member_conversation_messages WHERE id = ?')
        .get(messageId) as { id: number; conversation_id: number; visibility: 'public' | 'internal_note' } | undefined;
      if (!msg) {
        res.status(404).json({ error: 'Message not found.', code: 'NOT_FOUND' });
        return;
      }

      const access = assertConversationAccess(msg.conversation_id, req.user!);
      if (!access.ok) {
        res.status(access.status).json({ error: access.error });
        return;
      }

      const existing = db
        .prepare(
          `SELECT id FROM message_reactions
           WHERE message_id = ? AND actor_type = 'staff' AND actor_id = ? AND emoji = ?`
        )
        .get(messageId, req.user!.id, parsed.data.emoji) as { id: number } | undefined;

      if (existing) {
        db.prepare('DELETE FROM message_reactions WHERE id = ?').run(existing.id);
      } else {
        db.prepare(
          `INSERT INTO message_reactions (message_id, actor_type, actor_id, actor_name, emoji)
           VALUES (?, 'staff', ?, ?, ?)`
        ).run(messageId, req.user!.id, req.user!.fullName, parsed.data.emoji);
      }

      const enriched = enrichMessagesWithQuotesAndReactions(db, [{ id: messageId }], {
        type: 'staff',
        id: req.user!.id,
      })[0];

      broadcastConversationUpdate({
        memberId: Number(access.conv.member_id),
        departmentId: Number(access.conv.assigned_department_id),
        assignedEmployeeId: access.conv.assigned_employee_id ? Number(access.conv.assigned_employee_id) : null,
        type: 'reaction:updated',
        conversationId: msg.conversation_id,
        visibility: msg.visibility,
        payload: { messageId, emoji: parsed.data.emoji },
      });

      res.json({ messageId, action: existing ? 'removed' : 'added', reactions: enriched?.reactions || [] });
    })
  );

  router.post(
    '/member-comms/bulk-action',
    requirePermission('portal.inbox.manage'),
    asyncHandler((req, res) => {
      const schema = z.object({
        conversationIds: z.array(z.number().int().positive()).min(1).max(50),
        action: z.enum(['assign', 'status', 'add_label', 'remove_label']),
        employeeId: z.number().int().positive().nullable().optional(),
        status: z.enum(CONVERSATION_STATUSES).optional(),
        labelId: z.number().int().positive().optional(),
        resolutionSummary: z.string().trim().max(1000).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid bulk action', code: 'VALIDATION_ERROR' });
        return;
      }

      const d = parsed.data;
      const uniqueIds = Array.from(new Set(d.conversationIds));

      // Verify target entity validity up-front
      let targetEmployee: { id: number; full_name: string } | null = null;
      if (d.action === 'assign' && d.employeeId) {
        const emp = db
          .prepare("SELECT id, full_name FROM users WHERE id = ? AND status = 'active'")
          .get(d.employeeId) as { id: number; full_name: string } | undefined;
        if (!emp) {
          res.status(404).json({ error: 'Selected employee was not found or is inactive.', code: 'EMPLOYEE_NOT_FOUND' });
          return;
        }
        targetEmployee = emp;
      }

      let targetLabel: { id: number; name: string } | null = null;
      if (d.action === 'add_label' || d.action === 'remove_label') {
        if (!d.labelId) {
          res.status(400).json({ error: 'Select a label to apply.', code: 'VALIDATION_ERROR' });
          return;
        }
        const lbl = db.prepare('SELECT id, name FROM conversation_labels WHERE id = ?').get(d.labelId) as
          | { id: number; name: string }
          | undefined;
        if (!lbl) {
          res.status(404).json({ error: 'Selected label not found.', code: 'LABEL_NOT_FOUND' });
          return;
        }
        targetLabel = lbl;
      }

      if (d.action === 'status' && !d.status) {
        res.status(400).json({ error: 'Select a target status.', code: 'VALIDATION_ERROR' });
        return;
      }

      // Verify authorization for every conversation up front
      const authorizedConvs: Array<Record<string, unknown>> = [];
      for (const cid of uniqueIds) {
        const access = assertConversationAccess(cid, req.user!);
        if (!access.ok) {
          res.status(access.status).json({ error: access.error, conversationId: cid });
          return;
        }
        authorizedConvs.push(access.conv);
      }

      const pendingBroadcasts: Array<Parameters<typeof broadcastConversationUpdate>[0]> = [];

      const { updatedCount, skippedCount } = withTransaction(db, () => {
        let updated = 0;
        let skipped = 0;

        for (const conv of authorizedConvs) {
          const cid = Number(conv.id);
          if (d.action === 'assign') {
            const nextStatus =
              targetEmployee && ['new', 'pending_assignment'].includes(String(conv.status))
                ? 'assigned'
                : String(conv.status);
            db.prepare(
              `UPDATE member_conversations
               SET assigned_employee_id = ?, status = ?, updated_at = datetime('now')
               WHERE id = ?`
            ).run(targetEmployee ? targetEmployee.id : null, nextStatus, cid);

            db.prepare(
              `INSERT INTO member_conversation_history
               (conversation_id, actor_type, actor_name, action, from_status, to_status, notes)
               VALUES (?, 'staff', ?, 'assigned', ?, ?, ?)`
            ).run(
              cid,
              req.user!.fullName,
              String(conv.status),
              nextStatus,
              targetEmployee ? `Bulk assigned to ${targetEmployee.full_name}` : 'Bulk returned to department queue'
            );
            updated += 1;
          } else if (d.action === 'status' && d.status) {
            const fromStatus = conv.status as ConversationStatus;
            if (!isValidStaffStatusTransition(fromStatus, d.status)) {
              skipped += 1;
              continue;
            }
            if (d.status === 'resolved') {
              db.prepare(
                `UPDATE member_conversations
                 SET status = 'resolved', resolved_at = datetime('now'), resolved_by = ?,
                     resolution_summary = ?, last_activity_at = datetime('now'), updated_at = datetime('now')
                 WHERE id = ?`
              ).run(req.user!.id, d.resolutionSummary || 'Resolved via bulk inbox action', cid);
            } else if (d.status === 'closed') {
              db.prepare(
                `UPDATE member_conversations
                 SET status = 'closed', closed_at = datetime('now'), last_activity_at = datetime('now'), updated_at = datetime('now')
                 WHERE id = ?`
              ).run(cid);
            } else {
              db.prepare(
                `UPDATE member_conversations
                 SET status = ?, last_activity_at = datetime('now'), updated_at = datetime('now')
                 WHERE id = ?`
              ).run(d.status, cid);
            }
            db.prepare(
              `INSERT INTO member_conversation_history
               (conversation_id, actor_type, actor_name, action, from_status, to_status, notes)
               VALUES (?, 'staff', ?, 'status_changed', ?, ?, ?)`
            ).run(cid, req.user!.fullName, fromStatus, d.status, `Bulk status updated to ${d.status}`);
            updated += 1;
          } else if (d.action === 'add_label' && targetLabel) {
            db.prepare(
              `INSERT OR IGNORE INTO conversation_label_links (conversation_id, label_id, added_by)
               VALUES (?, ?, ?)`
            ).run(cid, targetLabel.id, req.user!.id);
            updated += 1;
          } else if (d.action === 'remove_label' && targetLabel) {
            db.prepare('DELETE FROM conversation_label_links WHERE conversation_id = ? AND label_id = ?').run(
              cid,
              targetLabel.id
            );
            updated += 1;
          }

          pendingBroadcasts.push({
            memberId: Number(conv.member_id),
            departmentId: Number(conv.assigned_department_id),
            assignedEmployeeId: conv.assigned_employee_id ? Number(conv.assigned_employee_id) : null,
            type: 'conversation:updated',
            conversationId: cid,
            visibility: d.action === 'add_label' || d.action === 'remove_label' ? 'internal_note' : 'public',
            payload: { bulkAction: d.action },
          });
        }

        recordAuditLog(db, {
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          action: 'MEMBER_COMMS_BULK_ACTION',
          entityType: 'member_conversation',
          details: {
            action: d.action,
            conversationIds: uniqueIds,
            updatedCount: updated,
            skippedCount: skipped,
          },
          ipAddress: req.clientIp,
        });

        return { updatedCount: updated, skippedCount: skipped };
      });

      for (const evt of pendingBroadcasts) {
        broadcastConversationUpdate(evt);
      }

      res.json({ updatedCount, skippedCount });
    })
  );

  /* ================= PORTAL GOVERNANCE, VERIFICATION & CONFIG ================= */

  router.get(
    '/portal-admin/members',
    requireAnyPermission(['portal.members.verify', 'portal.admin']),
    asyncHandler((req, res) => {
      const status = String(req.query.status || '').trim();
      const q = String(req.query.q || '').trim().toLowerCase();
      const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 200);
      const offset = Math.max(Number(req.query.offset) || 0, 0);

      const where: string[] = ['1 = 1'];
      const params: Array<string | number> = [];
      if (status) {
        where.push('m.account_status = ?');
        params.push(status);
      }
      if (q) {
        const ftsQ = buildFtsMatchQuery(q);
        if (ftsQ) {
          where.push(
            '(m.id IN (SELECT rowid FROM member_accounts_fts WHERE member_accounts_fts MATCH ?) OR lower(m.mobile_number) LIKE ?)'
          );
          params.push(ftsQ, `%${q}%`);
        } else {
          where.push(
            '(lower(m.full_name) LIKE ? OR lower(m.member_code) LIKE ? OR lower(m.membership_number) LIKE ? OR lower(m.mobile_number) LIKE ?)'
          );
          params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
        }
      }

      const total = (
        db
          .prepare(`SELECT COUNT(*) as total FROM member_accounts m WHERE ${where.join(' AND ')}`)
          .get(...params) as { total: number }
      ).total;

      const members = db
        .prepare(
          `SELECT m.id, m.member_code, m.full_name, m.mobile_number, m.email, m.membership_number,
                  m.date_of_birth, m.branch_or_office, m.account_status, m.mobile_verified, m.email_verified,
                  m.verification_submitted_at, m.verification_notes, m.verified_at, m.restriction_reason,
                  m.storage_used_bytes, m.storage_quota_bytes, m.last_login_at, m.created_at,
                  v.full_name as verified_by_name,
                  (SELECT COUNT(*) FROM member_conversations c WHERE c.member_id = m.id) as conversation_count
           FROM member_accounts m
           LEFT JOIN users v ON v.id = m.verified_by
           WHERE ${where.join(' AND ')}
           ORDER BY
             CASE WHEN m.account_status = 'verification_pending' THEN 0 ELSE 1 END,
             m.created_at DESC
           LIMIT ? OFFSET ?`
        )
        .all(...params, limit, offset);

      res.json({ members, total, pagination: { limit, offset, total } });
    })
  );

  router.post(
    '/portal-admin/members/:id/verify',
    requirePermission('portal.members.verify'),
    asyncHandler((req, res) => {
      const memberId = Number(req.params.id);
      const schema = z.object({
        decision: z.enum(['approve', 'reject', 'request_info']),
        membershipNumber: z.string().trim().max(60).optional(),
        notes: z.string().trim().max(500).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid verification decision', code: 'VALIDATION_ERROR' });
        return;
      }

      const member = db.prepare('SELECT * FROM member_accounts WHERE id = ?').get(memberId) as
        | { id: number; member_code: string; full_name: string; membership_number: string; account_status: string }
        | undefined;
      if (!member) {
        res.status(404).json({ error: 'Member account not found', code: 'NOT_FOUND' });
        return;
      }

      const { decision, membershipNumber, notes } = parsed.data;
      if (decision === 'approve') {
        const finalNo = membershipNumber || member.membership_number;
        if (!finalNo) {
          res.status(400).json({ error: 'Membership number is required to approve verification.', code: 'MEMBERSHIP_NO_REQUIRED' });
          return;
        }
        db.prepare(
          `UPDATE member_accounts
           SET account_status = 'verified_member',
               membership_number = ?,
               verified_by = ?,
               verified_at = datetime('now'),
               verification_notes = ?,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(finalNo, req.user!.id, notes || 'Verified by authorized Membership personnel', memberId);

        createMemberNotification(db, {
          memberId,
          title: 'Membership Verified',
          body: `Your QPSTEMPC cooperative membership (${finalNo}) has been verified. Full member portal services are now active.`,
          category: 'verification',
          linkPath: '/portal',
        });

        recordMemberAccountHistory(db, {
          memberId,
          actorType: 'staff',
          actorName: req.user!.fullName,
          action: 'MEMBERSHIP_VERIFIED',
          summary: `Verified cooperative membership (${finalNo}). ${notes || ''}`.trim(),
        });
      } else {
        const nextStatus = 'contact_verified';
        db.prepare(
          `UPDATE member_accounts
           SET account_status = ?,
               verification_notes = ?,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(nextStatus, notes || 'Additional membership proof needed', memberId);

        createMemberNotification(db, {
          memberId,
          title: decision === 'reject' ? 'Membership Verification Declined' : 'Membership Verification Needs Clarification',
          body: notes || 'Please review and resubmit your cooperative membership reference.',
          category: 'verification',
          linkPath: '/portal/verify-membership',
        });

        recordMemberAccountHistory(db, {
          memberId,
          actorType: 'staff',
          actorName: req.user!.fullName,
          action: decision === 'reject' ? 'MEMBERSHIP_REJECTED' : 'MEMBERSHIP_INFO_REQUESTED',
          summary: notes || 'Requested updated membership reference information.',
        });
      }

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: `MEMBER_VERIFICATION_${decision.toUpperCase()}`,
        entityType: 'member_account',
        entityId: memberId,
        details: { memberCode: member.member_code, notes },
        ipAddress: req.clientIp,
      });

      res.json({ updated: true, decision });
    })
  );

  router.post(
    '/portal-admin/members/:id/status',
    requireAnyPermission(['portal.members.verify', 'portal.admin']),
    asyncHandler((req, res) => {
      const memberId = Number(req.params.id);
      const schema = z.object({
        accountStatus: z.enum(['contact_verified', 'verified_member', 'restricted', 'suspended']),
        reason: z.string().trim().min(3, 'Enter a reason for status change').max(500),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid status change', code: 'VALIDATION_ERROR' });
        return;
      }

      const member = db.prepare('SELECT id, member_code, full_name FROM member_accounts WHERE id = ?').get(memberId) as
        | { id: number; member_code: string; full_name: string }
        | undefined;
      if (!member) {
        res.status(404).json({ error: 'Member account not found', code: 'NOT_FOUND' });
        return;
      }

      db.prepare(
        `UPDATE member_accounts
         SET account_status = ?, restriction_reason = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(parsed.data.accountStatus, parsed.data.reason, memberId);

      if (parsed.data.accountStatus === 'suspended') {
        db.prepare(`UPDATE member_sessions SET revoked_at = datetime('now') WHERE member_id = ? AND revoked_at IS NULL`).run(
          memberId
        );
        disconnectSocketsByAccount('member', memberId);
      }

      createMemberNotification(db, {
        memberId,
        title: `Account Status Updated: ${parsed.data.accountStatus.replace(/_/g, ' ')}`,
        body: parsed.data.reason,
        category: 'account_status',
        linkPath: '/portal',
      });

      recordMemberAccountHistory(db, {
        memberId,
        actorType: 'staff',
        actorName: req.user!.fullName,
        action: 'ACCOUNT_STATUS_CHANGED',
        summary: `Changed status to ${parsed.data.accountStatus}: ${parsed.data.reason}`,
      });

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'MEMBER_ACCOUNT_STATUS_CHANGED',
        entityType: 'member_account',
        entityId: memberId,
        details: parsed.data,
        ipAddress: req.clientIp,
        severity: parsed.data.accountStatus === 'suspended' ? 'security' : 'warning',
      });

      res.json({ updated: true, accountStatus: parsed.data.accountStatus });
    })
  );

  /* ----------------- CONFIGURABLE CATEGORIES & ROUTING RULES ---------------- */

  router.get(
    '/portal-admin/categories',
    requirePermission('portal.inbox.read'),
    asyncHandler((_req, res) => {
      const categories = db
        .prepare(
          `SELECT c.*, d.name as department_name, d.code as department_code, u.full_name as default_assignee_name
           FROM portal_inquiry_categories c
           JOIN departments d ON d.id = c.default_department_id
           LEFT JOIN users u ON u.id = c.default_assignee_id
           ORDER BY c.sort_order ASC, c.id ASC`
        )
        .all();
      res.json({ categories });
    })
  );

  router.post(
    '/portal-admin/categories',
    requirePermission('portal.admin'),
    asyncHandler((req, res) => {
      const schema = z.object({
        name: z.string().trim().min(2).max(100),
        description: z.string().trim().max(400).default(''),
        defaultDepartmentId: z.number().int().positive(),
        defaultAssigneeId: z.number().int().positive().nullable().optional(),
        priorityDefault: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
        slaFirstResponseHours: z.number().int().min(1).max(168).default(8),
        slaResolutionHours: z.number().int().min(1).max(720).default(48),
        allowMemberReopen: z.boolean().default(true),
        reopenWindowDays: z.number().int().min(0).max(90).default(7),
        requiresVerifiedMember: z.boolean().default(false),
        sortOrder: z.number().int().min(1).max(999).default(10),
        isActive: z.boolean().default(true),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid category configuration', code: 'VALIDATION_ERROR' });
        return;
      }

      const d = parsed.data;
      const slug = d.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');

      const ins = db
        .prepare(
          `INSERT INTO portal_inquiry_categories
           (slug, name, description, default_department_id, default_assignee_id, priority_default,
            sla_first_response_hours, sla_resolution_hours, allow_member_reopen, reopen_window_days,
            requires_verified_member, sort_order, is_active)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          slug,
          d.name,
          d.description,
          d.defaultDepartmentId,
          d.defaultAssigneeId ?? null,
          d.priorityDefault,
          d.slaFirstResponseHours,
          d.slaResolutionHours,
          d.allowMemberReopen ? 1 : 0,
          d.reopenWindowDays,
          d.requiresVerifiedMember ? 1 : 0,
          d.sortOrder,
          d.isActive ? 1 : 0
        );

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'PORTAL_CATEGORY_CREATED',
        entityType: 'portal_inquiry_category',
        entityId: Number(ins.lastInsertRowid),
        details: d,
        ipAddress: req.clientIp,
      });

      const created = db.prepare('SELECT * FROM portal_inquiry_categories WHERE id = ?').get(ins.lastInsertRowid);
      res.status(201).json({ category: created });
    })
  );

  router.patch(
    '/portal-admin/categories/:id',
    requirePermission('portal.admin'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const current = db.prepare('SELECT * FROM portal_inquiry_categories WHERE id = ?').get(id) as
        | Record<string, unknown>
        | undefined;
      if (!current) {
        res.status(404).json({ error: 'Category not found', code: 'NOT_FOUND' });
        return;
      }

      const patchSchema = z.object({
        name: z.string().trim().min(2).max(100).optional(),
        description: z.string().trim().max(400).optional(),
        defaultDepartmentId: z.number().int().positive().optional(),
        defaultAssigneeId: z.number().int().positive().nullable().optional(),
        priorityDefault: z.enum(['low', 'medium', 'high', 'urgent']).optional(),
        slaFirstResponseHours: z.number().int().min(1).max(168).optional(),
        slaResolutionHours: z.number().int().min(1).max(720).optional(),
        allowMemberReopen: z.boolean().optional(),
        reopenWindowDays: z.number().int().min(0).max(90).optional(),
        requiresVerifiedMember: z.boolean().optional(),
        sortOrder: z.number().int().min(1).max(999).optional(),
        isActive: z.boolean().optional(),
      });
      const parsed = patchSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid category update', code: 'VALIDATION_ERROR' });
        return;
      }

      const d = parsed.data;
      db.prepare(
        `UPDATE portal_inquiry_categories
         SET name = ?,
             description = ?,
             default_department_id = ?,
             default_assignee_id = ?,
             priority_default = ?,
             sla_first_response_hours = ?,
             sla_resolution_hours = ?,
             allow_member_reopen = ?,
             reopen_window_days = ?,
             requires_verified_member = ?,
             sort_order = ?,
             is_active = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        d.name ?? String(current.name),
        d.description ?? String(current.description ?? ''),
        d.defaultDepartmentId ?? Number(current.default_department_id),
        d.defaultAssigneeId !== undefined
          ? d.defaultAssigneeId
          : (current.default_assignee_id !== null && current.default_assignee_id !== undefined
              ? Number(current.default_assignee_id)
              : null),
        d.priorityDefault ?? String(current.priority_default),
        d.slaFirstResponseHours ?? Number(current.sla_first_response_hours),
        d.slaResolutionHours ?? Number(current.sla_resolution_hours),
        d.allowMemberReopen !== undefined ? (d.allowMemberReopen ? 1 : 0) : Number(current.allow_member_reopen),
        d.reopenWindowDays ?? Number(current.reopen_window_days),
        d.requiresVerifiedMember !== undefined
          ? (d.requiresVerifiedMember ? 1 : 0)
          : Number(current.requires_verified_member),
        d.sortOrder ?? Number(current.sort_order),
        d.isActive !== undefined ? (d.isActive ? 1 : 0) : Number(current.is_active),
        id
      );

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'PORTAL_CATEGORY_UPDATED',
        entityType: 'portal_inquiry_category',
        entityId: id,
        details: d,
        ipAddress: req.clientIp,
      });

      const updated = db.prepare('SELECT * FROM portal_inquiry_categories WHERE id = ?').get(id);
      res.json({ category: updated });
    })
  );

  /* -------------------------- SETTINGS & CONTENT CRUD ----------------------- */

  router.get(
    '/member-comms/appointments',
    requireAnyPermission(['portal.inbox.read', 'dormitel.manage', 'portal.admin']),
    asyncHandler((req, res) => {
      const status = String(req.query.status || '').trim();
      const departmentId = req.query.departmentId ? Number(req.query.departmentId) : null;
      const params: Array<string | number> = [];
      const where: string[] = ['1 = 1'];
      if (status) {
        where.push('a.status = ?');
        params.push(status);
      }
      if (departmentId && Number.isInteger(departmentId)) {
        where.push('a.department_id = ?');
        params.push(departmentId);
      }
      if (!isCrossDeptViewer(req.user!) && req.user!.primaryDepartmentId) {
        where.push('a.department_id = ?');
        params.push(req.user!.primaryDepartmentId);
      }
      const appointments = db
        .prepare(
          `SELECT a.id, a.appointment_code, a.appointment_type, a.subject, a.notes,
                  a.appointment_date, a.appointment_time, a.status, a.staff_notes,
                  a.created_at, a.updated_at,
                  m.id AS member_id, m.member_code, m.full_name, m.mobile_number,
                  d.id AS department_id, d.name AS department_name, d.code AS department_code,
                  u.full_name AS staff_name
           FROM member_appointments a
           JOIN member_accounts m ON m.id = a.member_id
           JOIN departments d ON d.id = a.department_id
           LEFT JOIN users u ON u.id = a.staff_user_id
           WHERE ${where.join(' AND ')}
           ORDER BY a.appointment_date ASC, a.appointment_time ASC, a.created_at DESC`
        )
        .all(...params);
      res.json({ appointments });
    })
  );

  router.patch(
    '/member-comms/appointments/:id',
    requireAnyPermission(['portal.inbox.manage', 'dormitel.manage', 'portal.admin']),
    asyncHandler((req, res) => {
      const schema = z.object({
        status: z.enum(['requested', 'confirmed', 'completed', 'cancelled', 'declined']),
        staffNotes: z.string().trim().max(1500).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid appointment status.', code: 'VALIDATION_ERROR' });
        return;
      }
      const appointmentId = Number(req.params.id);
      const appointment = db
        .prepare(
          `SELECT a.*, d.name AS department_name
           FROM member_appointments a
           JOIN departments d ON d.id = a.department_id
           WHERE a.id = ?`
        )
        .get(appointmentId) as
        | { id: number; member_id: number; department_id: number; appointment_code: string; status: string; department_name: string }
        | undefined;
      if (!appointment) {
        res.status(404).json({ error: 'Appointment not found.', code: 'NOT_FOUND' });
        return;
      }
      if (
        !isCrossDeptViewer(req.user!) &&
        Number(appointment.department_id) !== Number(req.user!.primaryDepartmentId || -1)
      ) {
        res.status(403).json({ error: 'This appointment belongs to another department.', code: 'DEPARTMENT_FORBIDDEN' });
        return;
      }
      db.prepare(
        `UPDATE member_appointments
         SET status = ?, staff_user_id = ?, staff_notes = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        parsed.data.status,
        req.user!.id,
        parsed.data.staffNotes || '',
        appointmentId
      );
      createMemberNotification(db, {
        memberId: appointment.member_id,
        title: `Appointment ${parsed.data.status}`,
        body: `Your ${appointment.appointment_code} appointment has been ${parsed.data.status}.`,
        category: 'appointment',
        linkPath: '/portal/appointments',
      });
      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'MEMBER_APPOINTMENT_UPDATED',
        entityType: 'member_appointment',
        entityId: appointmentId,
        details: { status: parsed.data.status, department: appointment.department_name },
        ipAddress: req.clientIp,
      });
      res.json({ updated: true });
    })
  );

  router.get(
    '/portal-admin/settings',
    requirePermission('portal.admin'),
    asyncHandler((_req, res) => {
      res.json({ settings: getPortalSettings(db) });
    })
  );

  router.put(
    '/portal-admin/settings',
    requirePermission('portal.admin'),
    asyncHandler((req, res) => {
      const schema = z.object({
        maxAttachmentMb: z.number().int().min(1).max(25).optional(),
        memberStorageQuotaMb: z.number().int().min(5).max(500).optional(),
        allowedExtensions: z.string().trim().min(2).max(200).optional(),
        allowMemberReopenDays: z.number().int().min(0).max(90).optional(),
        retentionDays: z.number().int().min(30).max(3650).optional(),
        maxOpenConversationsPerDept: z.number().int().min(0).max(20).optional(),
        maxOpenConversationsTotal: z.number().int().min(0).max(50).optional(),
        autoAcknowledgeMessage: z.string().trim().min(5).max(1000).optional(),
        businessHoursEnabled: z.boolean().optional(),
        businessHoursTimezone: z.string().trim().min(3).max(80).optional(),
        businessHoursStart: z.string().trim().regex(/^\d{2}:\d{2}$/, 'Start time must be HH:MM').optional(),
        businessHoursEnd: z.string().trim().regex(/^\d{2}:\d{2}$/, 'End time must be HH:MM').optional(),
        businessDays: z.array(z.number().int().min(0).max(6)).max(7).optional(),
        awayMessageTemplate: z.string().trim().min(5).max(1200).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid portal settings', code: 'VALIDATION_ERROR' });
        return;
      }

      const upsert = db.prepare(
        `INSERT INTO portal_settings (key, value, updated_by, updated_at)
         VALUES (?, ?, ?, datetime('now'))
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = datetime('now')`
      );

      const d = parsed.data;
      if (d.maxAttachmentMb !== undefined) upsert.run('max_attachment_mb', String(d.maxAttachmentMb), req.user!.id);
      if (d.memberStorageQuotaMb !== undefined) upsert.run('member_storage_quota_mb', String(d.memberStorageQuotaMb), req.user!.id);
      if (d.allowedExtensions !== undefined) upsert.run('allowed_extensions', d.allowedExtensions, req.user!.id);
      if (d.allowMemberReopenDays !== undefined) upsert.run('allow_member_reopen_days', String(d.allowMemberReopenDays), req.user!.id);
      if (d.retentionDays !== undefined) upsert.run('retention_days', String(d.retentionDays), req.user!.id);
      if (d.maxOpenConversationsPerDept !== undefined) {
        upsert.run('max_open_conversations_per_dept', String(d.maxOpenConversationsPerDept), req.user!.id);
      }
      if (d.maxOpenConversationsTotal !== undefined) {
        upsert.run('max_open_conversations_total', String(d.maxOpenConversationsTotal), req.user!.id);
      }
      if (d.autoAcknowledgeMessage !== undefined) upsert.run('auto_acknowledge_message', d.autoAcknowledgeMessage, req.user!.id);
      if (d.businessHoursEnabled !== undefined) {
        upsert.run('business_hours_enabled', d.businessHoursEnabled ? '1' : '0', req.user!.id);
      }
      if (d.businessHoursTimezone !== undefined) {
        upsert.run('business_hours_timezone', d.businessHoursTimezone, req.user!.id);
      }
      if (d.businessHoursStart !== undefined) {
        upsert.run('business_hours_start', d.businessHoursStart, req.user!.id);
      }
      if (d.businessHoursEnd !== undefined) {
        upsert.run('business_hours_end', d.businessHoursEnd, req.user!.id);
      }
      if (d.businessDays !== undefined) {
        const uniqueSorted = Array.from(new Set(d.businessDays)).sort((a, b) => a - b);
        upsert.run('business_days', uniqueSorted.join(','), req.user!.id);
      }
      if (d.awayMessageTemplate !== undefined) {
        upsert.run('away_message_template', d.awayMessageTemplate, req.user!.id);
      }

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'PORTAL_SETTINGS_UPDATED',
        entityType: 'portal_settings',
        details: d,
        ipAddress: req.clientIp,
      });

      res.json({ settings: getPortalSettings(db) });
    })
  );

  router.get(
    '/portal-admin/content',
    requireAnyPermission(['portal.content.manage', 'portal.admin']),
    asyncHandler((_req, res) => {
      const helpArticles = db.prepare('SELECT * FROM portal_help_articles ORDER BY sort_order ASC, id DESC').all();
      const announcements = db.prepare('SELECT * FROM portal_announcements ORDER BY is_pinned DESC, id DESC').all();
      const siteRow = db
        .prepare(`SELECT content_json, updated_at FROM portal_site_content WHERE section_key = 'homepage'`)
        .get() as { content_json: string; updated_at: string } | undefined;
      let parsedSite: unknown = null;
      if (siteRow?.content_json) {
        try {
          parsedSite = JSON.parse(siteRow.content_json);
        } catch {
          parsedSite = null;
        }
      }
      const mediaRows = db
        .prepare(
          `SELECT m.id, m.filename, m.original_filename, m.mime_type, m.file_size,
                  m.alt_text, m.slot_hint, m.created_at, u.full_name as uploaded_by_name
           FROM portal_cms_media m
           LEFT JOIN users u ON u.id = m.uploaded_by
           ORDER BY m.id DESC`
        )
        .all() as Array<{
        id: number;
        filename: string;
        original_filename: string;
        mime_type: string;
        file_size: number;
        alt_text: string;
        slot_hint: string;
        created_at: string;
        uploaded_by_name: string | null;
      }>;
      res.json({
        helpArticles,
        announcements,
        siteContent: mergeSiteContent(parsedSite),
        siteContentUpdatedAt: siteRow?.updated_at ?? null,
        mediaItems: mediaRows.map((m) => ({
          id: m.id,
          filename: m.filename,
          url: `/api/portal/public/cms-media/${m.filename}`,
          originalFilename: m.original_filename,
          mimeType: m.mime_type,
          fileSize: m.file_size,
          altText: m.alt_text,
          slotHint: m.slot_hint,
          uploadedByName: m.uploaded_by_name || 'Staff',
          createdAt: m.created_at,
        })),
      });
    })
  );

  const safeCmsMediaUrlSchema = z
    .string()
    .trim()
    .refine(
      (val) =>
        val === '' || /^\/api\/portal\/public\/cms-media\/cms-[a-f0-9]{24}\.(jpg|png|webp)$/.test(val),
      'Image URL must be an uploaded CMS media asset.'
    );

  const siteContentSchema = z.object({
    hero: z.object({
      eyebrow: z.string().trim().min(3).max(220),
      headline: z.string().trim().min(5).max(200),
      tagline: z.string().trim().max(140).default(''),
      subtitle: z.string().trim().min(10).max(600),
      officeBadge: z.string().trim().min(2).max(120),
      officeAddress: z.string().trim().min(4).max(240),
      serviceCoverage: z.string().trim().max(240).default(''),
    }),
    services: z.object({
      sectionEyebrow: z.string().trim().min(2).max(120),
      sectionTitle: z.string().trim().min(5).max(200),
      loansTitle: z.string().trim().min(3).max(160),
      loansDescription: z.string().trim().min(10).max(600),
      loansMeta: z.string().trim().max(180).default(''),
      savingsTitle: z.string().trim().min(3).max(160),
      savingsDescription: z.string().trim().min(10).max(600),
      savingsMeta: z.string().trim().max(180).default(''),
      dormitelTitle: z.string().trim().min(3).max(160),
      dormitelDescription: z.string().trim().min(10).max(600),
      dormitelMeta: z.string().trim().max(180).default(''),
      pmesTitle: z.string().trim().min(3).max(160),
      pmesDescription: z.string().trim().min(10).max(500),
      membershipRequirements: z
        .array(
          z.object({
            title: z.string().trim().min(2).max(140),
            detail: z.string().trim().max(240).default(''),
          })
        )
        .min(1)
        .max(12),
    }),
    about: z.object({
      eyebrow: z.string().trim().min(2).max(120),
      title: z.string().trim().min(3).max(160),
      vision: z.string().trim().min(10).max(600),
      mission: z.array(z.string().trim().min(5).max(320)).min(1).max(10),
    }),
    directory: z.object({
      mainOfficeLabel: z.string().trim().min(2).max(120),
      mainOfficeAddress: z.string().trim().min(5).max(300),
      mainOfficePhone: z.string().trim().min(4).max(160),
      officeHours: z.string().trim().min(4).max(160),
      coverageNote: z.string().trim().max(320).default(''),
      satelliteOffices: z
        .array(
          z.object({
            name: z.string().trim().min(2).max(140),
            area: z.string().trim().max(160).default(''),
          })
        )
        .max(20),
    }),
    media: z
      .object({
        heroImageUrl: safeCmsMediaUrlSchema.default(''),
        dormitelImageUrl: safeCmsMediaUrlSchema.default(''),
        communityImageUrl: safeCmsMediaUrlSchema.default(''),
      })
      .optional(),
  });

  router.put(
    '/portal-admin/site-content',
    requireAnyPermission(['portal.content.manage', 'portal.admin']),
    asyncHandler((req, res) => {
      const parsed = siteContentSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid homepage content payload',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      const normalized = mergeSiteContent(parsed.data);
      db.prepare(
        `INSERT INTO portal_site_content (section_key, content_json, updated_by, updated_at)
         VALUES ('homepage', ?, ?, datetime('now'))
         ON CONFLICT(section_key) DO UPDATE SET
           content_json = excluded.content_json,
           updated_by = excluded.updated_by,
           updated_at = datetime('now')`
      ).run(JSON.stringify(normalized), req.user!.id);

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'PORTAL_SITE_CONTENT_UPDATED',
        entityType: 'portal_site_content',
        entityId: 'homepage',
        details: { sectionKey: 'homepage', headline: normalized.hero.headline },
        ipAddress: req.clientIp,
      });

      const updatedRow = db
        .prepare(`SELECT updated_at FROM portal_site_content WHERE section_key = 'homepage'`)
        .get() as { updated_at: string } | undefined;

      res.json({
        siteContent: normalized,
        siteContentUpdatedAt: updatedRow?.updated_at ?? new Date().toISOString(),
      });
    })
  );

  router.post(
    '/portal-admin/site-content/reset',
    requireAnyPermission(['portal.content.manage', 'portal.admin']),
    asyncHandler((req, res) => {
      db.prepare(`DELETE FROM portal_site_content WHERE section_key = 'homepage'`).run();
      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'PORTAL_SITE_CONTENT_RESET',
        entityType: 'portal_site_content',
        entityId: 'homepage',
        details: { sectionKey: 'homepage' },
        ipAddress: req.clientIp,
      });
      res.json({ siteContent: DEFAULT_SITE_CONTENT, siteContentUpdatedAt: null });
    })
  );

  // CMS Media Library: List, Upload (JPEG/PNG/WebP with magic-byte check), and Delete
  router.get(
    '/portal-admin/cms/media',
    requireAnyPermission(['portal.content.manage', 'portal.admin']),
    asyncHandler((_req, res) => {
      const rows = db
        .prepare(
          `SELECT m.id, m.filename, m.original_filename, m.mime_type, m.file_size,
                  m.alt_text, m.slot_hint, m.created_at, u.full_name as uploaded_by_name
           FROM portal_cms_media m
           LEFT JOIN users u ON u.id = m.uploaded_by
           ORDER BY m.id DESC`
        )
        .all() as Array<{
        id: number;
        filename: string;
        original_filename: string;
        mime_type: string;
        file_size: number;
        alt_text: string;
        slot_hint: string;
        created_at: string;
        uploaded_by_name: string | null;
      }>;
      res.json({
        mediaItems: rows.map((m) => ({
          id: m.id,
          filename: m.filename,
          url: `/api/portal/public/cms-media/${m.filename}`,
          originalFilename: m.original_filename,
          mimeType: m.mime_type,
          fileSize: m.file_size,
          altText: m.alt_text,
          slotHint: m.slot_hint,
          uploadedByName: m.uploaded_by_name || 'Staff',
          createdAt: m.created_at,
        })),
      });
    })
  );

  router.post(
    '/portal-admin/cms/media',
    requireAnyPermission(['portal.content.manage', 'portal.admin']),
    (req: Request, res: Response, next: NextFunction) => {
      cmsImageUpload.single('image')(req, res, (err: unknown) => {
        if (err) {
          const msg = err instanceof Error ? err.message : 'Image upload failed.';
          res.status(400).json({ error: msg, code: 'UPLOAD_ERROR' });
          return;
        }
        next();
      });
    },
    asyncHandler((req, res) => {
      const file = req.file;
      if (!file || !file.buffer || file.buffer.length === 0) {
        res.status(400).json({ error: 'Select a JPG, PNG, or WebP image to upload.', code: 'NO_FILE' });
        return;
      }

      const detected = detectSafeCmsImage(file.buffer);
      if (!detected) {
        res.status(400).json({
          error: 'Unsupported image format. Only genuine JPG, PNG, or WebP images are permitted.',
          code: 'INVALID_IMAGE_FORMAT',
        });
        return;
      }

      const slotHintRaw = String(req.body?.slotHint || 'general').trim();
      const slotHint = ['hero', 'dormitel', 'community', 'general'].includes(slotHintRaw)
        ? slotHintRaw
        : 'general';
      const altText = String(req.body?.altText || '').trim().slice(0, 200);
      const originalFilename = path.basename(file.originalname || `image.${detected.ext}`).slice(0, 180);

      const safeFilename = `cms-${crypto.randomBytes(12).toString('hex')}.${detected.ext}`;
      const targetPath = safeResolveInDir(cmsMediaDir, safeFilename);
      if (!targetPath) {
        res.status(500).json({ error: 'Unable to store uploaded image safely.', code: 'STORAGE_ERROR' });
        return;
      }

      fs.writeFileSync(targetPath, file.buffer);

      const ins = db
        .prepare(
          `INSERT INTO portal_cms_media
           (filename, original_filename, mime_type, file_size, alt_text, slot_hint, uploaded_by)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          safeFilename,
          originalFilename,
          detected.mimeType,
          file.buffer.length,
          altText,
          slotHint,
          req.user!.id
        );

      const mediaId = Number(ins.lastInsertRowid);
      const url = `/api/portal/public/cms-media/${safeFilename}`;

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'PORTAL_CMS_MEDIA_UPLOADED',
        entityType: 'portal_cms_media',
        entityId: mediaId,
        details: { filename: safeFilename, originalFilename, mimeType: detected.mimeType, fileSize: file.buffer.length, slotHint },
        ipAddress: req.clientIp,
      });

      res.status(201).json({
        media: {
          id: mediaId,
          filename: safeFilename,
          url,
          originalFilename,
          mimeType: detected.mimeType,
          fileSize: file.buffer.length,
          altText,
          slotHint,
          uploadedByName: req.user!.fullName,
          createdAt: new Date().toISOString(),
        },
      });
    })
  );

  router.delete(
    '/portal-admin/cms/media/:id',
    requireAnyPermission(['portal.content.manage', 'portal.admin']),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const existing = db
        .prepare('SELECT id, filename, original_filename FROM portal_cms_media WHERE id = ?')
        .get(id) as { id: number; filename: string; original_filename: string } | undefined;

      if (!existing) {
        res.status(404).json({ error: 'Media asset not found.', code: 'NOT_FOUND' });
        return;
      }

      const targetUrl = `/api/portal/public/cms-media/${existing.filename}`;
      let clearedSiteContent = false;
      withTransaction(db, () => {
        db.prepare('DELETE FROM portal_cms_media WHERE id = ?').run(id);

        // Automatically clear any homepage slot referencing the deleted image so visitors never see broken images
        const siteRow = db
          .prepare(`SELECT content_json FROM portal_site_content WHERE section_key = 'homepage'`)
          .get() as { content_json: string } | undefined;
        if (siteRow?.content_json) {
          try {
            const parsed = mergeSiteContent(JSON.parse(siteRow.content_json));
            let changed = false;
            if (parsed.media.heroImageUrl === targetUrl) {
              parsed.media.heroImageUrl = '';
              changed = true;
            }
            if (parsed.media.dormitelImageUrl === targetUrl) {
              parsed.media.dormitelImageUrl = '';
              changed = true;
            }
            if (parsed.media.communityImageUrl === targetUrl) {
              parsed.media.communityImageUrl = '';
              changed = true;
            }
            if (changed) {
              clearedSiteContent = true;
              db.prepare(
                `UPDATE portal_site_content
                 SET content_json = ?, updated_by = ?, updated_at = datetime('now')
                 WHERE section_key = 'homepage'`
              ).run(JSON.stringify(parsed), req.user!.id);
            }
          } catch {
            // ignore malformed JSON
          }
        }
      });

      const fullPath = safeResolveInDir(cmsMediaDir, existing.filename);
      if (fullPath && fs.existsSync(fullPath)) {
        try {
          fs.unlinkSync(fullPath);
        } catch {
          // best effort disk cleanup
        }
      }

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'PORTAL_CMS_MEDIA_DELETED',
        entityType: 'portal_cms_media',
        entityId: id,
        details: { filename: existing.filename, originalFilename: existing.original_filename, clearedSiteContent },
        ipAddress: req.clientIp,
      });

      res.json({ deleted: true, clearedUrl: targetUrl, clearedSiteContent });
    })
  );

  router.post(
    '/portal-admin/help-articles',
    requireAnyPermission(['portal.content.manage', 'portal.admin']),
    asyncHandler((req, res) => {
      const schema = z.object({
        title: z.string().trim().min(3).max(180),
        category: z.string().trim().min(2).max(80),
        articleType: z.enum(['faq', 'guide']).default('faq'),
        summary: z.string().trim().max(300).default(''),
        contentMarkdown: z.string().trim().min(10).max(10000),
        isPublic: z.boolean().default(true),
        approvalStatus: z.enum(['draft', 'pending_approval', 'published', 'archived']).default('published'),
        sortOrder: z.number().int().min(1).max(999).default(10),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid Help article', code: 'VALIDATION_ERROR' });
        return;
      }

      const d = parsed.data;
      const slug = `${d.title.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 50)}-${Date.now().toString().slice(-4)}`;
      const ins = db
        .prepare(
          `INSERT INTO portal_help_articles
           (slug, title, category, article_type, summary, content_markdown, is_public, approval_status, sort_order, author_id, approved_by, approved_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          slug,
          d.title,
          d.category,
          d.articleType,
          d.summary,
          d.contentMarkdown,
          d.isPublic ? 1 : 0,
          d.approvalStatus,
          d.sortOrder,
          req.user!.id,
          d.approvalStatus === 'published' ? req.user!.id : null,
          d.approvalStatus === 'published' ? new Date().toISOString() : null
        );

      const article = db.prepare('SELECT * FROM portal_help_articles WHERE id = ?').get(ins.lastInsertRowid);
      res.status(201).json({ article });
    })
  );

  router.post(
    '/portal-admin/announcements',
    requireAnyPermission(['portal.content.manage', 'portal.admin']),
    asyncHandler((req, res) => {
      const schema = z.object({
        title: z.string().trim().min(3).max(180),
        summary: z.string().trim().max(300).default(''),
        body: z.string().trim().min(5).max(8000),
        audience: z.enum(['all', 'verified_members']).default('all'),
        priority: z.enum(['normal', 'important', 'urgent']).default('normal'),
        isPinned: z.boolean().default(false),
        approvalStatus: z.enum(['draft', 'pending_approval', 'published', 'archived']).default('published'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid announcement', code: 'VALIDATION_ERROR' });
        return;
      }

      const d = parsed.data;
      const announcementId = withTransaction(db, () => {
        const ins = db
          .prepare(
            `INSERT INTO portal_announcements
             (title, summary, body, audience, priority, is_pinned, approval_status, author_id, approved_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            d.title,
            d.summary,
            d.body,
            d.audience,
            d.priority,
            d.isPinned ? 1 : 0,
            d.approvalStatus,
            req.user!.id,
            d.approvalStatus === 'published' ? req.user!.id : null
          );

        if (d.approvalStatus === 'published') {
          const targets = db
            .prepare(
              `SELECT id FROM member_accounts
               WHERE account_status != 'suspended'
                 ${d.audience === 'verified_members' ? "AND account_status = 'verified_member'" : ''}`
            )
            .all() as Array<{ id: number }>;
          for (const m of targets) {
            createMemberNotification(db, {
              memberId: m.id,
              title: `Cooperative Announcement: ${d.title}`,
              body: d.summary || d.body.slice(0, 140),
              category: 'announcement',
              linkPath: '/portal/announcements',
            });
          }
        }
        return Number(ins.lastInsertRowid);
      });

      const announcement = db.prepare('SELECT * FROM portal_announcements WHERE id = ?').get(announcementId);
      res.status(201).json({ announcement });
    })
  );

  router.patch(
    '/portal-admin/help-articles/:id',
    requireAnyPermission(['portal.content.manage', 'portal.admin']),
    asyncHandler((req, res) => {
      const articleId = Number(req.params.id);
      if (!Number.isInteger(articleId) || articleId <= 0) {
        res.status(400).json({ error: 'Invalid article ID', code: 'VALIDATION_ERROR' });
        return;
      }
      const existing = db.prepare('SELECT * FROM portal_help_articles WHERE id = ?').get(articleId) as
        | {
            id: number;
            title: string;
            category: string;
            article_type: string;
            summary: string;
            content_markdown: string;
            is_public: number;
            approval_status: string;
            sort_order: number;
          }
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Help article not found', code: 'NOT_FOUND' });
        return;
      }

      const schema = z.object({
        title: z.string().trim().min(3).max(180).optional(),
        category: z.string().trim().min(2).max(80).optional(),
        articleType: z.enum(['faq', 'guide']).optional(),
        summary: z.string().trim().max(300).optional(),
        contentMarkdown: z.string().trim().min(10).max(10000).optional(),
        isPublic: z.boolean().optional(),
        approvalStatus: z.enum(['draft', 'pending_approval', 'published', 'archived']).optional(),
        sortOrder: z.number().int().min(1).max(999).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid help article update',
          code: 'VALIDATION_ERROR',
        });
        return;
      }
      const d = parsed.data;
      const nextStatus = d.approvalStatus ?? String(existing.approval_status);
      db.prepare(
        `UPDATE portal_help_articles
         SET title = ?,
             category = ?,
             article_type = ?,
             summary = ?,
             content_markdown = ?,
             is_public = ?,
             approval_status = ?,
             sort_order = ?,
             approved_by = CASE WHEN ? = 'published' THEN COALESCE(approved_by, ?) ELSE approved_by END,
             approved_at = CASE WHEN ? = 'published' THEN COALESCE(approved_at, datetime('now')) ELSE approved_at END,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        d.title ?? existing.title,
        d.category ?? existing.category,
        d.articleType ?? existing.article_type,
        d.summary ?? existing.summary,
        d.contentMarkdown ?? existing.content_markdown,
        d.isPublic !== undefined ? (d.isPublic ? 1 : 0) : existing.is_public,
        nextStatus,
        d.sortOrder ?? existing.sort_order,
        nextStatus,
        req.user!.id,
        nextStatus,
        articleId
      );

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'PORTAL_HELP_ARTICLE_UPDATED',
        entityType: 'portal_help_article',
        entityId: articleId,
        details: { title: d.title ?? existing.title, approvalStatus: nextStatus },
        ipAddress: req.clientIp,
      });

      const article = db.prepare('SELECT * FROM portal_help_articles WHERE id = ?').get(articleId);
      res.json({ article });
    })
  );

  router.delete(
    '/portal-admin/help-articles/:id',
    requireAnyPermission(['portal.content.manage', 'portal.admin']),
    asyncHandler((req, res) => {
      const articleId = Number(req.params.id);
      if (!Number.isInteger(articleId) || articleId <= 0) {
        res.status(400).json({ error: 'Invalid article ID', code: 'VALIDATION_ERROR' });
        return;
      }
      const existing = db
        .prepare('SELECT id, title FROM portal_help_articles WHERE id = ?')
        .get(articleId) as { id: number; title: string } | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Help article not found', code: 'NOT_FOUND' });
        return;
      }

      db.prepare('DELETE FROM portal_help_articles WHERE id = ?').run(articleId);
      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'PORTAL_HELP_ARTICLE_DELETED',
        entityType: 'portal_help_article',
        entityId: articleId,
        details: { title: existing.title },
        ipAddress: req.clientIp,
      });
      res.json({ deleted: true, id: articleId });
    })
  );

  router.patch(
    '/portal-admin/announcements/:id',
    requireAnyPermission(['portal.content.manage', 'portal.admin']),
    asyncHandler((req, res) => {
      const announcementId = Number(req.params.id);
      if (!Number.isInteger(announcementId) || announcementId <= 0) {
        res.status(400).json({ error: 'Invalid announcement ID', code: 'VALIDATION_ERROR' });
        return;
      }
      const existing = db.prepare('SELECT * FROM portal_announcements WHERE id = ?').get(announcementId) as
        | {
            id: number;
            title: string;
            summary: string;
            body: string;
            audience: string;
            priority: string;
            is_pinned: number;
            approval_status: string;
          }
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Announcement not found', code: 'NOT_FOUND' });
        return;
      }

      const schema = z.object({
        title: z.string().trim().min(3).max(180).optional(),
        summary: z.string().trim().max(300).optional(),
        body: z.string().trim().min(5).max(8000).optional(),
        audience: z.enum(['all', 'verified_members']).optional(),
        priority: z.enum(['normal', 'important', 'urgent']).optional(),
        isPinned: z.boolean().optional(),
        approvalStatus: z.enum(['draft', 'pending_approval', 'published', 'archived']).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid announcement update',
          code: 'VALIDATION_ERROR',
        });
        return;
      }
      const d = parsed.data;
      const nextStatus = d.approvalStatus ?? String(existing.approval_status);
      db.prepare(
        `UPDATE portal_announcements
         SET title = ?,
             summary = ?,
             body = ?,
             audience = ?,
             priority = ?,
             is_pinned = ?,
             approval_status = ?,
             approved_by = CASE WHEN ? = 'published' THEN COALESCE(approved_by, ?) ELSE approved_by END
         WHERE id = ?`
      ).run(
        d.title ?? existing.title,
        d.summary ?? existing.summary,
        d.body ?? existing.body,
        d.audience ?? existing.audience,
        d.priority ?? existing.priority,
        d.isPinned !== undefined ? (d.isPinned ? 1 : 0) : existing.is_pinned,
        nextStatus,
        nextStatus,
        req.user!.id,
        announcementId
      );

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'PORTAL_ANNOUNCEMENT_UPDATED',
        entityType: 'portal_announcement',
        entityId: announcementId,
        details: { title: d.title ?? existing.title, approvalStatus: nextStatus },
        ipAddress: req.clientIp,
      });

      const announcement = db.prepare('SELECT * FROM portal_announcements WHERE id = ?').get(announcementId);
      res.json({ announcement });
    })
  );

  router.delete(
    '/portal-admin/announcements/:id',
    requireAnyPermission(['portal.content.manage', 'portal.admin']),
    asyncHandler((req, res) => {
      const announcementId = Number(req.params.id);
      if (!Number.isInteger(announcementId) || announcementId <= 0) {
        res.status(400).json({ error: 'Invalid announcement ID', code: 'VALIDATION_ERROR' });
        return;
      }
      const existing = db
        .prepare('SELECT id, title FROM portal_announcements WHERE id = ?')
        .get(announcementId) as { id: number; title: string } | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Announcement not found', code: 'NOT_FOUND' });
        return;
      }

      db.prepare('DELETE FROM portal_announcements WHERE id = ?').run(announcementId);
      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'PORTAL_ANNOUNCEMENT_DELETED',
        entityType: 'portal_announcement',
        entityId: announcementId,
        details: { title: existing.title },
        ipAddress: req.clientIp,
      });
      res.json({ deleted: true, id: announcementId });
    })
  );

  /* ========== COLLECTION REMITTANCE CONFIRMATION & BULK DISPATCH ========== */

  const maybeUploadSingleReceipt = (req: Request, res: Response, next: NextFunction) => {
    if (req.is('multipart/form-data')) {
      upload.single('file')(req, res, next);
      return;
    }
    next();
  };

  // Single-thread Remittance Released confirmation card (supports optional receipt image/PDF upload)
  router.post(
    '/member-comms/conversations/:id/remittance-confirmation',
    requirePermission('portal.inbox.reply'),
    maybeUploadSingleReceipt,
    asyncHandler((req, res) => {
      const uploadedFile = req.file;
      const cleanupTemp = () => {
        if (uploadedFile?.path && fs.existsSync(uploadedFile.path)) {
          fs.rmSync(uploadedFile.path, { force: true });
        }
      };

      try {
        const convId = Number(req.params.id);
        const access = assertConversationAccess(convId, req.user!);
        if (!access.ok) {
          cleanupTemp();
          res.status(access.status).json({ error: access.error, code: access.status === 404 ? 'NOT_FOUND' : 'FORBIDDEN' });
          return;
        }

        const schema = z.object({
          voucherNumber: z.string().trim().max(80).optional().default(''),
          grossAmount: z.coerce.number().min(0).max(100_000_000).optional().default(0),
          transactionFee: z.coerce.number().min(0).max(10_000_000).optional().default(0),
          netAmount: z.coerce.number().min(0).max(100_000_000),
          referenceNumber: z.string().trim().min(1, 'Reference number is required').max(120),
          recipientName: z.string().trim().min(1, 'Recipient name is required').max(150),
          senderName: z.string().trim().max(150).optional().default(''),
          remittanceChannel: z.string().trim().max(100).optional().default(''),
          notes: z.string().trim().max(500).optional().default(''),
          markResolved: z.union([z.boolean(), z.string()]).optional().transform((v) => v === true || v === 'true' || v === '1'),
        });

        const parsed = schema.safeParse(req.body);
        if (!parsed.success) {
          cleanupTemp();
          res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid remittance details', code: 'VALIDATION_ERROR' });
          return;
        }

        const d = parsed.data;
        const memberId = Number(access.conv.member_id);
        const prevStatus = String(access.conv.status);
        const nextStatus = d.markResolved ? 'resolved' : prevStatus === 'new' || prevStatus === 'assigned' ? 'waiting_for_member' : prevStatus;

        let savedFile: {
          storedFilename: string;
          destPath: string;
          safeOriginalName: string;
          mimeType: string;
          fileSize: number;
          sha256Hash: string;
        } | null = null;

        if (uploadedFile) {
          const settings = getPortalSettings(db);
          const maxBytes = settings.maxAttachmentMb * 1024 * 1024;
          const validation = validatePortalAttachmentFile(
            uploadedFile.path,
            uploadedFile.originalname,
            uploadedFile.mimetype,
            uploadedFile.size,
            settings.allowedExtensions,
            maxBytes
          );
          if (!validation.ok) {
            cleanupTemp();
            res.status(400).json({ error: validation.error, code: validation.code });
            return;
          }
          const storedFilename = `${crypto.randomUUID()}.${validation.ext}`;
          const destPath = safeResolveInDir(portalFilesDir, storedFilename);
          const fileBuf = fs.readFileSync(uploadedFile.path);
          const sha256Hash = crypto.createHash('sha256').update(fileBuf).digest('hex');
          fs.writeFileSync(destPath, fileBuf);
          savedFile = {
            storedFilename,
            destPath,
            safeOriginalName: path.basename(uploadedFile.originalname),
            mimeType: uploadedFile.mimetype || 'application/octet-stream',
            fileSize: uploadedFile.size,
            sha256Hash,
          };
          cleanupTemp();
        }

        const body = formatRemittanceMessageBody({
          voucherNumber: d.voucherNumber,
          grossAmount: d.grossAmount,
          transactionFee: d.transactionFee,
          netAmount: d.netAmount,
          referenceNumber: d.referenceNumber,
          recipientName: d.recipientName,
          senderName: d.senderName || req.user!.fullName,
          remittanceChannel: d.remittanceChannel,
          notes: d.notes,
        });

        let messageId = 0;
        let remittanceId = 0;
        try {
          const tx = withTransaction(db, () => {
            const msgIns = db
              .prepare(
                `INSERT INTO member_conversation_messages
                 (conversation_id, sender_type, sender_user_id, visibility, body)
                 VALUES (?, 'staff', ?, 'public', ?)`
              )
              .run(convId, req.user!.id, body);
            const mId = Number(msgIns.lastInsertRowid);

            const remIns = db
              .prepare(
                `INSERT INTO remittance_confirmations
                 (conversation_id, message_id, member_id, voucher_number, gross_amount, transaction_fee,
                  net_amount, reference_number, recipient_name, sender_name, remittance_channel, notes, sent_by)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
              )
              .run(
                convId,
                mId,
                memberId,
                d.voucherNumber,
                d.grossAmount,
                d.transactionFee,
                d.netAmount,
                d.referenceNumber,
                d.recipientName,
                d.senderName || req.user!.fullName,
                d.remittanceChannel,
                d.notes,
                req.user!.id
              );

            if (savedFile) {
              db.prepare(
                `INSERT INTO member_conversation_attachments
                 (conversation_id, message_id, uploader_type, uploader_user_id, original_filename,
                  stored_filename, mime_type, file_size, sha256_hash, scan_status)
                 VALUES (?, ?, 'staff', ?, ?, ?, ?, ?, ?, 'scanner_unavailable')`
              ).run(
                convId,
                mId,
                req.user!.id,
                savedFile.safeOriginalName,
                savedFile.storedFilename,
                savedFile.mimeType,
                savedFile.fileSize,
                savedFile.sha256Hash
              );
            }

            db.prepare(
              `UPDATE member_conversations
               SET status = ?,
                   first_staff_response_at = COALESCE(first_staff_response_at, datetime('now')),
                   resolved_at = CASE WHEN ? = 'resolved' THEN COALESCE(resolved_at, datetime('now')) ELSE resolved_at END,
                   resolved_by = CASE WHEN ? = 'resolved' THEN ? ELSE resolved_by END,
                   resolution_summary = CASE WHEN ? = 'resolved' THEN ? ELSE resolution_summary END,
                   last_activity_at = datetime('now'),
                   last_staff_read_at = datetime('now'),
                   updated_at = datetime('now')
               WHERE id = ?`
            ).run(
              nextStatus,
              nextStatus,
              nextStatus,
              req.user!.id,
              nextStatus,
              `Remittance released (Ref: ${d.referenceNumber})`,
              convId
            );

            db.prepare(
              `INSERT INTO member_conversation_history
               (conversation_id, actor_type, actor_name, action, from_status, to_status, notes)
               VALUES (?, 'staff', ?, 'remittance_released', ?, ?, ?)`
            ).run(
              convId,
              req.user!.fullName,
              prevStatus,
              nextStatus,
              `Posted remittance confirmation (Ref: ${d.referenceNumber}, Net: ${formatPhpCurrency(d.netAmount)})`
            );

            return { mId, rId: Number(remIns.lastInsertRowid) };
          });
          messageId = tx.mId;
          remittanceId = tx.rId;
        } catch (dbErr) {
          if (savedFile && fs.existsSync(savedFile.destPath)) {
            fs.rmSync(savedFile.destPath, { force: true });
          }
          throw dbErr;
        }

        createMemberNotification(db, {
          memberId,
          title: `Remittance Released (${formatPhpCurrency(d.netAmount)})`,
          body: `Ref: ${d.referenceNumber}${d.voucherNumber ? ` · Voucher: ${d.voucherNumber}` : ''} — Tap to view your remittance confirmation.`,
          category: 'conversation',
          linkPath: `/portal/conversations/${convId}`,
        });

        broadcastConversationUpdate({
          memberId,
          departmentId: Number(access.conv.assigned_department_id),
          assignedEmployeeId: access.conv.assigned_employee_id ? Number(access.conv.assigned_employee_id) : null,
          type: 'message:created',
          conversationId: convId,
          visibility: 'public',
          payload: { messageId, remittanceId, status: nextStatus },
        });

        recordAuditLog(db, {
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          action: 'REMITTANCE_CONFIRMATION_POSTED',
          entityType: 'member_conversation',
          entityId: convId,
          details: { remittanceId, referenceNumber: d.referenceNumber, netAmount: d.netAmount },
          ipAddress: req.clientIp,
        });

        const remittance = db.prepare('SELECT * FROM remittance_confirmations WHERE id = ?').get(remittanceId);
        res.status(201).json({ ok: true, remittance, messageId, status: nextStatus });
      } catch (err) {
        cleanupTemp();
        throw err;
      }
    })
  );

  const isAuthorizedForBulkRemittance = (user: NonNullable<Request['user']>): boolean => {
    const isElevated =
      user.roleCode === 'sys_admin' ||
      user.roleCode === 'management' ||
      user.roleCode === 'dept_head' ||
      user.permissions.has('portal.admin');
    if (isElevated) return true;
    const isFinanceDept = user.departmentCode === 'COL' || user.departmentCode === 'ACC';
    return isFinanceDept && user.permissions.has('portal.inbox.manage');
  };

  // Scoped member search for manual remittance row assignment (capped at 15 results, masked mobile)
  router.get(
    '/member-comms/remittances/member-search',
    requireAnyPermission(['portal.inbox.manage', 'portal.admin']),
    asyncHandler((req, res) => {
      if (!isAuthorizedForBulkRemittance(req.user!)) {
        res.status(403).json({
          error: 'Bulk remittance tools are restricted to authorized Collection, Accounting, or leadership personnel.',
          code: 'FORBIDDEN',
        });
        return;
      }

      const q = String(req.query.q || '').trim();
      if (q.length < 2) {
        res.json({ members: [] });
        return;
      }

      const like = `%${q}%`;
      const rows = db
        .prepare(
          `SELECT id, member_code, full_name, employee_number, mobile_number
           FROM member_accounts
           WHERE account_status != 'suspended'
             AND (full_name LIKE ? OR member_code LIKE ? OR membership_number LIKE ? OR employee_number LIKE ?)
           ORDER BY full_name ASC
           LIMIT 15`
        )
        .all(like, like, like, like) as Array<{
        id: number;
        member_code: string;
        full_name: string;
        employee_number: string;
        mobile_number: string;
      }>;

      res.json({
        members: rows.map((m) => ({
          id: m.id,
          memberCode: m.member_code,
          fullName: m.full_name,
          employeeNumber: m.employee_number || '',
          mobileNumber:
            m.mobile_number.length > 6
              ? `${m.mobile_number.slice(0, 5)}****${m.mobile_number.slice(-3)}`
              : '***',
        })),
      });
    })
  );

  // Bulk Remittance Upload Step 1: Parse CSV/XLSX and match members for staff review
  router.post(
    '/member-comms/remittances/bulk-preview',
    requireAnyPermission(['portal.inbox.manage', 'portal.admin']),
    upload.single('file'),
    asyncHandler(async (req, res) => {
      const uploadedFile = req.file;
      const cleanupTemp = () => {
        if (uploadedFile?.path && fs.existsSync(uploadedFile.path)) {
          fs.rmSync(uploadedFile.path, { force: true });
        }
      };

      if (!isAuthorizedForBulkRemittance(req.user!)) {
        cleanupTemp();
        res.status(403).json({
          error: 'Bulk remittance upload is restricted to authorized Collection, Accounting, or leadership personnel.',
          code: 'FORBIDDEN',
        });
        return;
      }

      if (!uploadedFile) {
        res.status(400).json({ error: 'Please select a CSV or Excel (.xlsx) remittance file.', code: 'FILE_REQUIRED' });
        return;
      }

      try {
        const parsed = await parseRemittanceSpreadsheetFile(uploadedFile.path, uploadedFile.originalname);
        cleanupTemp();
        if (!parsed.ok) {
          res.status(400).json({ error: parsed.error, code: 'INVALID_SPREADSHEET' });
          return;
        }

        const { previewRows } = matchRemittanceRowsToMembers(db, parsed.rows);
        const matchedCount = previewRows.filter((r) => r.matchStatus === 'matched').length;
        const ambiguousCount = previewRows.filter((r) => r.matchStatus === 'ambiguous').length;
        const unmatchedCount = previewRows.filter((r) => r.matchStatus === 'unmatched').length;
        const duplicateCount = previewRows.filter((r) => r.duplicateReference).length;

        res.json({
          filename: path.basename(uploadedFile.originalname),
          headersDetected: parsed.headersDetected,
          summary: {
            totalRows: previewRows.length,
            matchedCount,
            ambiguousCount,
            unmatchedCount,
            duplicateCount,
          },
          rows: previewRows,
        });
      } catch (err) {
        cleanupTemp();
        throw err;
      }
    })
  );

  // Bulk Remittance Upload Step 2: Dispatch confirmed remittance cards to each matched member
  router.post(
    '/member-comms/remittances/bulk-send',
    requireAnyPermission(['portal.inbox.manage', 'portal.admin']),
    idempotency,
    asyncHandler((req, res) => {
      if (!isAuthorizedForBulkRemittance(req.user!)) {
        res.status(403).json({
          error: 'Bulk remittance dispatch is restricted to authorized Collection, Accounting, or leadership personnel.',
          code: 'FORBIDDEN',
        });
        return;
      }

      const rowSchema = z.object({
        memberId: z.number().int().positive(),
        voucherNumber: z.string().trim().max(80).optional().default(''),
        grossAmount: z.coerce.number().min(0).max(100_000_000).optional().default(0),
        transactionFee: z.coerce.number().min(0).max(10_000_000).optional().default(0),
        netAmount: z.coerce.number().min(0).max(100_000_000),
        referenceNumber: z.string().trim().min(1, 'Reference number is required').max(120),
        recipientName: z.string().trim().min(1).max(150),
        senderName: z.string().trim().max(150).optional().default(''),
        remittanceChannel: z.string().trim().max(100).optional().default(''),
        notes: z.string().trim().max(300).optional().default(''),
      });

      const schema = z.object({
        filename: z.string().trim().min(1).max(200).default('remittance-upload.csv'),
        totalUploadedRows: z.number().int().min(1).max(MAX_REMITTANCE_ROWS).optional(),
        autoResolveOpenThread: z.boolean().optional().default(false),
        rows: z.array(rowSchema).min(1, 'Select at least one matched member row to dispatch').max(MAX_REMITTANCE_ROWS),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid bulk remittance payload', code: 'VALIDATION_ERROR' });
        return;
      }

      const d = parsed.data;
      const collectionCat = db
        .prepare(
          `SELECT id, name, default_department_id, priority_default
           FROM portal_inquiry_categories
           WHERE slug = 'collection' AND is_active = 1
           LIMIT 1`
        )
        .get() as
        | { id: number; name: string; default_department_id: number; priority_default: string }
        | undefined;

      const fallbackCat =
        collectionCat ||
        (db
          .prepare('SELECT id, name, default_department_id, priority_default FROM portal_inquiry_categories WHERE is_active = 1 ORDER BY sort_order ASC LIMIT 1')
          .get() as { id: number; name: string; default_department_id: number; priority_default: string } | undefined);

      if (!fallbackCat) {
        res.status(500).json({ error: 'No active inquiry category found for remittance dispatch.', code: 'CATEGORY_MISSING' });
        return;
      }

      const batchCode = generateSequentialCode(db, 'REMB', 'remittance_batches', 'batch_code');
      const totalUploaded = d.totalUploadedRows ?? d.rows.length;

      const dispatched: Array<{
        memberId: number;
        memberName: string;
        conversationId: number;
        conversationCode: string;
        referenceNumber: string;
        netAmount: number;
        reusedThread: boolean;
      }> = [];
      const skipped: Array<{ memberId: number; reason: string }> = [];

      const batchId = withTransaction(db, () => {
        const bIns = db
          .prepare(
            `INSERT INTO remittance_batches
             (batch_code, filename, total_rows, sent_count, skipped_count, uploaded_by)
             VALUES (?, ?, ?, 0, 0, ?)`
          )
          .run(batchCode, path.basename(d.filename), totalUploaded, req.user!.id);
        const bId = Number(bIns.lastInsertRowid);

        for (const row of d.rows) {
          const member = db
            .prepare(`SELECT id, full_name, account_status FROM member_accounts WHERE id = ?`)
            .get(row.memberId) as { id: number; full_name: string; account_status: string } | undefined;

          if (!member || member.account_status === 'suspended') {
            skipped.push({ memberId: row.memberId, reason: 'Member account not found or suspended' });
            continue;
          }

          // Reuse open Collection conversation if one exists; otherwise create a tracked Collection conversation
          const existingOpen = db
            .prepare(
              `SELECT id, conversation_code, status, assigned_department_id, assigned_employee_id
               FROM member_conversations
               WHERE member_id = ?
                 AND category_id = ?
                 AND status NOT IN ('resolved', 'closed')
               ORDER BY last_activity_at DESC
               LIMIT 1`
            )
            .get(member.id, fallbackCat.id) as
            | {
                id: number;
                conversation_code: string;
                status: string;
                assigned_department_id: number;
                assigned_employee_id: number | null;
              }
            | undefined;

          let convId: number;
          let convCode: string;
          let prevStatus: string;
          let reusedThread = false;

          if (existingOpen) {
            convId = existingOpen.id;
            convCode = existingOpen.conversation_code;
            prevStatus = existingOpen.status;
            reusedThread = true;
          } else {
            convCode = generateSequentialCode(db, 'CONV', 'member_conversations', 'conversation_code');
            prevStatus = '';
            const subj = row.voucherNumber
              ? `Remittance Released — Voucher ${row.voucherNumber}`
              : `Remittance Released — Ref ${row.referenceNumber}`;
            const convIns = db
              .prepare(
                `INSERT INTO member_conversations
                 (conversation_code, member_id, category_id, subcategory_slug, subcategory_name, intake_data_json,
                  subject, assigned_department_id, assigned_employee_id, status, priority, first_staff_response_at, last_staff_read_at)
                 VALUES (?, ?, ?, 'excess-payment-refund', 'Remittance Released', '{}', ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`
              )
              .run(
                convCode,
                member.id,
                fallbackCat.id,
                subj.slice(0, 200),
                fallbackCat.default_department_id,
                req.user!.id,
                d.autoResolveOpenThread ? 'resolved' : 'waiting_for_member',
                fallbackCat.priority_default
              );
            convId = Number(convIns.lastInsertRowid);
          }

          const body = formatRemittanceMessageBody({
            voucherNumber: row.voucherNumber,
            grossAmount: row.grossAmount,
            transactionFee: row.transactionFee,
            netAmount: row.netAmount,
            referenceNumber: row.referenceNumber,
            recipientName: row.recipientName,
            senderName: row.senderName || req.user!.fullName,
            remittanceChannel: row.remittanceChannel,
            notes: row.notes,
          });

          const msgIns = db
            .prepare(
              `INSERT INTO member_conversation_messages
               (conversation_id, sender_type, sender_user_id, visibility, body)
               VALUES (?, 'staff', ?, 'public', ?)`
            )
            .run(convId, req.user!.id, body);
          const msgId = Number(msgIns.lastInsertRowid);

          db.prepare(
            `INSERT INTO remittance_confirmations
             (batch_id, conversation_id, message_id, member_id, voucher_number, gross_amount, transaction_fee,
              net_amount, reference_number, recipient_name, sender_name, remittance_channel, notes, sent_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            bId,
            convId,
            msgId,
            member.id,
            row.voucherNumber,
            row.grossAmount,
            row.transactionFee,
            row.netAmount,
            row.referenceNumber,
            row.recipientName,
            row.senderName || req.user!.fullName,
            row.remittanceChannel,
            row.notes,
            req.user!.id
          );

          const nextStatus = d.autoResolveOpenThread ? 'resolved' : 'waiting_for_member';
          if (reusedThread) {
            db.prepare(
              `UPDATE member_conversations
               SET status = ?,
                   first_staff_response_at = COALESCE(first_staff_response_at, datetime('now')),
                   resolved_at = CASE WHEN ? = 'resolved' THEN COALESCE(resolved_at, datetime('now')) ELSE resolved_at END,
                   resolved_by = CASE WHEN ? = 'resolved' THEN ? ELSE resolved_by END,
                   resolution_summary = CASE WHEN ? = 'resolved' THEN ? ELSE resolution_summary END,
                   last_activity_at = datetime('now'),
                   last_staff_read_at = datetime('now'),
                   updated_at = datetime('now')
               WHERE id = ?`
            ).run(
              nextStatus,
              nextStatus,
              nextStatus,
              req.user!.id,
              nextStatus,
              `Remittance released via batch ${batchCode} (Ref: ${row.referenceNumber})`,
              convId
            );
          }

          db.prepare(
            `INSERT INTO member_conversation_history
             (conversation_id, actor_type, actor_name, action, from_status, to_status, notes)
             VALUES (?, 'staff', ?, 'remittance_bulk_sent', ?, ?, ?)`
          ).run(
            convId,
            req.user!.fullName,
            prevStatus,
            nextStatus,
            `Bulk remittance ${batchCode} sent (Ref: ${row.referenceNumber}, Net: ${formatPhpCurrency(row.netAmount)})`
          );

          dispatched.push({
            memberId: member.id,
            memberName: member.full_name,
            conversationId: convId,
            conversationCode: convCode,
            referenceNumber: row.referenceNumber,
            netAmount: row.netAmount,
            reusedThread,
          });
        }

        const skippedTotal = Math.max(0, totalUploaded - dispatched.length);
        db.prepare(
          `UPDATE remittance_batches SET sent_count = ?, skipped_count = ? WHERE id = ?`
        ).run(dispatched.length, skippedTotal, bId);

        return bId;
      });

      // Emit notifications and live WebSocket updates outside the DB transaction
      for (const item of dispatched) {
        createMemberNotification(db, {
          memberId: item.memberId,
          title: `Remittance Released (${formatPhpCurrency(item.netAmount)})`,
          body: `Reference No. ${item.referenceNumber} — View your official remittance confirmation details.`,
          category: 'conversation',
          linkPath: `/portal/conversations/${item.conversationId}`,
        });

        broadcastConversationUpdate({
          memberId: item.memberId,
          departmentId: fallbackCat.default_department_id,
          assignedEmployeeId: req.user!.id,
          type: item.reusedThread ? 'message:created' : 'conversation:created',
          conversationId: item.conversationId,
          visibility: 'public',
          payload: { batchCode, referenceNumber: item.referenceNumber },
        });
      }

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'REMITTANCE_BULK_DISPATCHED',
        entityType: 'remittance_batch',
        entityId: batchId,
        details: {
          batchCode,
          filename: path.basename(d.filename),
          sentCount: dispatched.length,
          skippedCount: Math.max(0, totalUploaded - dispatched.length),
        },
        ipAddress: req.clientIp,
      });

      res.status(201).json({
        ok: true,
        batchId,
        batchCode,
        sentCount: dispatched.length,
        skippedCount: Math.max(0, totalUploaded - dispatched.length),
        dispatched,
        skipped,
      });
    })
  );

  router.get(
    '/member-comms/remittances/batches',
    requireAnyPermission(['portal.inbox.manage', 'portal.admin']),
    asyncHandler((req, res) => {
      if (!isAuthorizedForBulkRemittance(req.user!)) {
        res.status(403).json({
          error: 'Bulk remittance history is restricted to authorized Collection, Accounting, or leadership personnel.',
          code: 'FORBIDDEN',
        });
        return;
      }
      const batches = db
        .prepare(
          `SELECT b.*, u.full_name as uploaded_by_name
           FROM remittance_batches b
           LEFT JOIN users u ON u.id = b.uploaded_by
           ORDER BY b.id DESC
           LIMIT 30`
        )
        .all();
      res.json({ batches });
    })
  );

  return router;
}
