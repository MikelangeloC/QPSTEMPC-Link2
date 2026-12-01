import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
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
import { parseSpreadsheetBuffer } from '../security/spreadsheet.ts';

const inquiryUploadDir = path.join(os.tmpdir(), 'qpstempc-inquiry-uploads');
fs.mkdirSync(inquiryUploadDir, { recursive: true });

const importUpload = multer({
  dest: inquiryUploadDir,
  limits: { fileSize: 5 * 1024 * 1024 },
});

export function createInquiriesRouter(db: AppDb): Router {
  const router = Router();
  router.use(requireAuth(db));

  router.get(
    '/',
    requirePermission('inquiries.read'),
    asyncHandler((req, res) => {
      const status = req.query.status ? String(req.query.status) : null;
      const departmentId = req.query.departmentId ? Number(req.query.departmentId) : null;
      const search = String(req.query.search || '').trim().toLowerCase();

      let sql = `
        SELECT mi.*, d.name as assigned_department_name, u.full_name as assigned_to_name, c.full_name as created_by_name
        FROM member_inquiries mi
        LEFT JOIN departments d ON d.id = mi.assigned_department_id
        LEFT JOIN users u ON u.id = mi.assigned_to_id
        JOIN users c ON c.id = mi.created_by
        WHERE 1 = 1
      `;
      const params: Array<string | number> = [];
      if (status) {
        sql += ' AND mi.status = ?';
        params.push(status);
      }
      if (departmentId) {
        sql += ' AND mi.assigned_department_id = ?';
        params.push(departmentId);
      }
      if (search) {
        sql += ' AND (LOWER(mi.subject) LIKE ? OR LOWER(mi.member_name) LIKE ? OR LOWER(mi.inquiry_code) LIKE ? OR LOWER(mi.member_ref) LIKE ?)';
        const like = `%${search}%`;
        params.push(like, like, like, like);
      }
      const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 200);
      const offset = Math.max(Number(req.query.offset) || 0, 0);
      const whereIndex = sql.indexOf('WHERE 1 = 1');
      const total = (
        db.prepare(`SELECT COUNT(*) as total FROM member_inquiries mi ${sql.slice(whereIndex)}`).get(...params) as {
          total: number;
        }
      ).total;

      sql += ' ORDER BY mi.created_at DESC LIMIT ? OFFSET ?';
      const inquiries = db.prepare(sql).all(...params, limit, offset);
      const externalIntegrations = db
        .prepare("SELECT code, name, status, last_error FROM integrations WHERE code IN ('facebook_messenger', 'smtp_mail')")
        .all();

      const summary = {
        total,
        open: (db.prepare("SELECT COUNT(*) as c FROM member_inquiries WHERE status IN ('open', 'assigned', 'in_progress')").get() as { c: number }).c,
        escalated: (db.prepare("SELECT COUNT(*) as c FROM member_inquiries WHERE status = 'escalated'").get() as { c: number }).c,
        resolved: (db.prepare("SELECT COUNT(*) as c FROM member_inquiries WHERE status IN ('resolved', 'closed')").get() as { c: number }).c,
      };

      res.json({ inquiries, total, pagination: { limit, offset, total }, summary, externalIntegrations });
    })
  );

  router.post(
    '/',
    requirePermission('inquiries.write'),
    asyncHandler((req, res) => {
      const schema = z.object({
        memberRef: z.string().trim().max(80).default(''),
        memberName: z.string().trim().min(2).max(160),
        channelSource: z.enum(['walk_in', 'manual_phone', 'manual_email', 'manual_social', 'csv_import']).default('walk_in'),
        category: z.string().trim().min(2).max(80),
        subject: z.string().trim().min(3).max(200),
        description: z.string().trim().min(5).max(4000),
        assignedDepartmentId: z.number().int().positive().nullable().optional(),
        assignedToId: z.number().int().positive().nullable().optional(),
        priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
        followUpDate: z.string().nullable().optional(),
      });
      const input = schema.parse(req.body);
      const u = req.user!;

      const inquiryId = withTransaction(db, () => {
        const code = generateSequentialCode(db, 'INQ', 'member_inquiries', 'inquiry_code');
        const status = input.assignedToId || input.assignedDepartmentId ? 'assigned' : 'open';

        const info = db
          .prepare(
            `INSERT INTO member_inquiries (inquiry_code, member_ref, member_name, channel_source, category, subject, description, assigned_department_id, assigned_to_id, status, priority, follow_up_date, created_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            code,
            input.memberRef,
            input.memberName,
            input.channelSource,
            input.category,
            input.subject,
            input.description,
            input.assignedDepartmentId ?? null,
            input.assignedToId ?? null,
            status,
            input.priority,
            input.followUpDate ?? null,
            u.id
          );

        const newId = Number(info.lastInsertRowid);
        db.prepare(`INSERT INTO member_inquiry_logs (inquiry_id, actor_id, action, notes) VALUES (?, ?, 'REGISTERED', ?)`).run(
          newId,
          u.id,
          `Source: ${input.channelSource}`
        );

        if (input.assignedToId && input.assignedToId !== u.id) {
          createNotification(db, {
            userId: input.assignedToId,
            title: `Member Inquiry Assigned: ${code}`,
            body: `${input.subject} (${input.memberName})`,
            category: 'inquiry',
            linkPath: '/inquiries',
          });
        }

        recordAuditLog(db, {
          actorId: u.id,
          actorEmail: u.email,
          action: 'MEMBER_INQUIRY_REGISTERED',
          entityType: 'member_inquiry',
          entityId: newId,
          details: { code, category: input.category },
          ipAddress: req.clientIp,
        });

        return newId;
      });

      res.status(201).json({ inquiry: db.prepare('SELECT * FROM member_inquiries WHERE id = ?').get(inquiryId) });
    })
  );

  router.post(
    '/import',
    requirePermission('inquiries.write'),
    importUpload.single('file'),
    asyncHandler(async (req, res) => {
      const uploadedFile = req.file;
      if (!uploadedFile) throw new HttpError(400, 'CSV or Excel (.xlsx) file is required.', 'FILE_REQUIRED');
      let rows: Array<Record<string, unknown>>;
      try {
        const buf = fs.readFileSync(uploadedFile.path);
        rows = await parseSpreadsheetBuffer(buf, uploadedFile.originalname, 5_000);
      } catch (err) {
        throw new HttpError(400, err instanceof Error ? err.message : 'Unable to parse spreadsheet.', 'INVALID_SPREADSHEET');
      } finally {
        fs.rmSync(uploadedFile.path, { force: true });
      }
      if (rows.length === 0) throw new HttpError(400, 'No rows found to import.', 'EMPTY_IMPORT');

      const u = req.user!;
      const importedCount = withTransaction(db, () => {
        let count = 0;
        for (const r of rows) {
          const memberName = String(r.member_name || r.memberName || r.Member || '').trim();
          const subject = String(r.subject || r.Subject || '').trim();
          const description = String(r.description || r.Description || subject).trim();
          const category = String(r.category || r.Category || 'General Inquiry').trim();
          const memberRef = String(r.member_ref || r.memberRef || r.MemberID || '').trim();
          if (!memberName || !subject) continue;

          const code = generateSequentialCode(db, 'INQ', 'member_inquiries', 'inquiry_code');
          db.prepare(
            `INSERT INTO member_inquiries (inquiry_code, member_ref, member_name, channel_source, category, subject, description, status, created_by)
             VALUES (?, ?, ?, 'csv_import', ?, ?, ?, 'open', ?)`
          ).run(code, memberRef, memberName, category, subject, description, u.id);
          count++;
        }
        return count;
      });

      recordAuditLog(db, {
        actorId: u.id,
        actorEmail: u.email,
        action: 'MEMBER_INQUIRIES_IMPORTED',
        entityType: 'member_inquiry',
        details: { importedCount },
        ipAddress: req.clientIp,
      });

      res.status(201).json({ importedCount });
    })
  );

  router.get(
    '/:id',
    requirePermission('inquiries.read'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const inquiry = db
        .prepare(
          `SELECT mi.*, d.name as assigned_department_name, u.full_name as assigned_to_name
           FROM member_inquiries mi
           LEFT JOIN departments d ON d.id = mi.assigned_department_id
           LEFT JOIN users u ON u.id = mi.assigned_to_id
           WHERE mi.id = ?`
        )
        .get(id);
      if (!inquiry) throw new HttpError(404, 'Inquiry not found', 'NOT_FOUND');

      const logs = db
        .prepare(
          `SELECT l.*, u.full_name as actor_name
           FROM member_inquiry_logs l
           JOIN users u ON u.id = l.actor_id
           WHERE l.inquiry_id = ? ORDER BY l.created_at DESC`
        )
        .all(id);

      res.json({ inquiry, logs });
    })
  );

  router.patch(
    '/:id',
    requirePermission('inquiries.write'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const schema = z.object({
        status: z.enum(['open', 'assigned', 'in_progress', 'escalated', 'resolved', 'closed']).optional(),
        assignedDepartmentId: z.number().int().positive().nullable().optional(),
        assignedToId: z.number().int().positive().nullable().optional(),
        responseNotes: z.string().max(4000).optional(),
        followUpDate: z.string().nullable().optional(),
        actionNote: z.string().max(500).default('Status updated'),
      });
      const input = schema.parse(req.body);
      const u = req.user!;

      const existing = db.prepare('SELECT id, inquiry_code FROM member_inquiries WHERE id = ?').get(id) as
        | { id: number; inquiry_code: string }
        | undefined;
      if (!existing) throw new HttpError(404, 'Inquiry not found', 'NOT_FOUND');

      withTransaction(db, () => {
        db.prepare(
          `UPDATE member_inquiries
           SET status = COALESCE(?, status),
               assigned_department_id = CASE WHEN ? THEN ? ELSE assigned_department_id END,
               assigned_to_id = CASE WHEN ? THEN ? ELSE assigned_to_id END,
               response_notes = COALESCE(?, response_notes),
               follow_up_date = CASE WHEN ? THEN ? ELSE follow_up_date END,
               resolved_at = CASE WHEN ? IN ('resolved', 'closed') THEN datetime('now') ELSE resolved_at END,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          input.status ?? null,
          input.assignedDepartmentId !== undefined ? 1 : 0,
          input.assignedDepartmentId ?? null,
          input.assignedToId !== undefined ? 1 : 0,
          input.assignedToId ?? null,
          input.responseNotes ?? null,
          input.followUpDate !== undefined ? 1 : 0,
          input.followUpDate ?? null,
          input.status ?? '',
          id
        );

        db.prepare(`INSERT INTO member_inquiry_logs (inquiry_id, actor_id, action, notes) VALUES (?, ?, ?, ?)`).run(
          id,
          u.id,
          input.status ? `STATUS_${input.status.toUpperCase()}` : 'UPDATED',
          input.actionNote
        );
      });

      res.json({ success: true });
    })
  );

  return router;
}
