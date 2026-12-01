import { Router } from 'express';
import { z } from 'zod';
import type { AppDb } from '../db/connection.ts';
import { buildFtsMatchQuery } from '../db/fts.ts';
import {
  generateSequentialCode,
  recordAuditLog,
  requireAuth,
  requirePermission,
} from '../middleware/auth.ts';
import { asyncHandler, HttpError } from '../middleware/errorHandler.ts';

export function createKnowledgeRouter(db: AppDb): Router {
  const router = Router();
  router.use(requireAuth(db));

  router.get(
    '/',
    requirePermission('knowledge.read'),
    asyncHandler((req, res) => {
      const u = req.user!;
      const category = req.query.category ? String(req.query.category) : null;
      const status = req.query.status ? String(req.query.status) : null;
      const search = String(req.query.search || '').trim().toLowerCase();

      let sql = `
        SELECT ka.*, d.name as department_name,
               au.full_name as author_name,
               ap.full_name as approved_by_name
        FROM knowledge_articles ka
        LEFT JOIN departments d ON d.id = ka.department_id
        LEFT JOIN users au ON au.id = ka.author_id
        LEFT JOIN users ap ON ap.id = ka.approved_by
        WHERE (
          ka.access_level = 'all'
          OR ka.author_id = ?
          OR ? IN ('sys_admin', 'management')
          OR (ka.access_level = 'department' AND ka.department_id = ?)
        )
      `;
      const params: Array<string | number> = [u.id, u.roleCode, u.primaryDepartmentId ?? -1];

      if (category) {
        sql += ' AND ka.category = ?';
        params.push(category);
      }
      if (status) {
        sql += ' AND ka.status = ?';
        params.push(status);
      }
      if (search) {
        const ftsQ = buildFtsMatchQuery(search);
        if (ftsQ) {
          sql += ' AND (ka.id IN (SELECT rowid FROM knowledge_articles_fts WHERE knowledge_articles_fts MATCH ?) OR LOWER(ka.article_code) LIKE ?)';
          params.push(ftsQ, `%${search}%`);
        } else {
          sql += ' AND (LOWER(ka.title) LIKE ? OR LOWER(ka.content_markdown) LIKE ? OR LOWER(ka.article_code) LIKE ?)';
          const like = `%${search}%`;
          params.push(like, like, like);
        }
      }

      const whereIndex = sql.indexOf('WHERE (');
      const total = (
        db.prepare(`SELECT COUNT(*) as total FROM knowledge_articles ka ${sql.slice(whereIndex)}`).get(...params) as {
          total: number;
        }
      ).total;

      const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 200);
      const offset = Math.max(Number(req.query.offset) || 0, 0);
      sql += ' ORDER BY ka.updated_at DESC LIMIT ? OFFSET ?';
      params.push(limit, offset);
      res.json({ articles: db.prepare(sql).all(...params), total, pagination: { limit, offset, total } });
    })
  );

  router.post(
    '/',
    requirePermission('knowledge.write'),
    asyncHandler((req, res) => {
      const schema = z.object({
        title: z.string().trim().min(3).max(200),
        category: z.enum([
          'policy', 'procedure', 'manual', 'work_instruction', 'faq',
          'training', 'template', 'decision', 'lesson_learned', 'best_practice',
        ]),
        departmentId: z.number().int().positive().nullable().optional(),
        accessLevel: z.enum(['all', 'department', 'management']).default('all'),
        contentMarkdown: z.string().trim().min(10).max(30000),
        tags: z.array(z.string().trim()).default([]),
        publishImmediately: z.boolean().default(false),
      });
      const input = schema.parse(req.body);
      const u = req.user!;
      if (input.accessLevel === 'management' && !['sys_admin', 'management'].includes(u.roleCode)) {
        throw new HttpError(403, 'Only Management or Administrators can create management-restricted articles.', 'FORBIDDEN');
      }

      const status =
        input.publishImmediately && u.permissions.has('knowledge.approve') ? 'published' : 'draft';
      const approvedBy = status === 'published' ? u.id : null;
      const code = generateSequentialCode(db, 'KB', 'knowledge_articles', 'article_code');

      const info = db
        .prepare(
          `INSERT INTO knowledge_articles (article_code, title, category, department_id, author_id, approved_by, status, version, access_level, content_markdown, tags_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?)`
        )
        .run(
          code,
          input.title,
          input.category,
          input.departmentId ?? u.primaryDepartmentId,
          u.id,
          approvedBy,
          status,
          input.accessLevel,
          input.contentMarkdown,
          JSON.stringify(input.tags)
        );

      recordAuditLog(db, {
        actorId: u.id,
        actorEmail: u.email,
        action: 'KNOWLEDGE_ARTICLE_CREATED',
        entityType: 'knowledge_article',
        entityId: Number(info.lastInsertRowid),
        details: { code, status },
        ipAddress: req.clientIp,
      });

      res.status(201).json({
        article: db.prepare('SELECT * FROM knowledge_articles WHERE id = ?').get(info.lastInsertRowid),
      });
    })
  );

  router.patch(
    '/:id',
    requirePermission('knowledge.write'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const schema = z.object({
        title: z.string().trim().min(3).max(200).optional(),
        contentMarkdown: z.string().trim().min(10).max(30000).optional(),
        status: z.enum(['draft', 'published', 'archived']).optional(),
        accessLevel: z.enum(['all', 'department', 'management']).optional(),
      });
      const input = schema.parse(req.body);
      const u = req.user!;

      if (input.status === 'published' && !u.permissions.has('knowledge.approve')) {
        throw new HttpError(403, 'Publishing institutional knowledge requires knowledge.approve permission.', 'FORBIDDEN');
      }

      const existing = db
        .prepare('SELECT version, author_id, department_id, access_level FROM knowledge_articles WHERE id = ?')
        .get(id) as
        | { version: number; author_id: number | null; department_id: number | null; access_level: string }
        | undefined;
      if (!existing) throw new HttpError(404, 'Article not found', 'NOT_FOUND');

      const isAdminOrMgmt = ['sys_admin', 'management'].includes(u.roleCode);
      if (
        (existing.access_level === 'management' || input.accessLevel === 'management') &&
        !isAdminOrMgmt &&
        existing.author_id !== u.id
      ) {
        throw new HttpError(403, 'Only Management or Administrators can edit management-restricted articles.', 'FORBIDDEN');
      }
      const canEdit =
        isAdminOrMgmt ||
        existing.author_id === u.id ||
        (existing.access_level === 'department' && existing.department_id === u.primaryDepartmentId) ||
        (u.permissions.has('knowledge.approve') &&
          (existing.access_level === 'all' || existing.department_id === u.primaryDepartmentId));
      if (!canEdit) {
        throw new HttpError(403, 'You do not have permission to modify this knowledge article.', 'FORBIDDEN');
      }

      const nextVersion = input.contentMarkdown ? existing.version + 1 : existing.version;

      db.prepare(
        `UPDATE knowledge_articles
         SET title = COALESCE(?, title),
             content_markdown = COALESCE(?, content_markdown),
             status = COALESCE(?, status),
             access_level = COALESCE(?, access_level),
             approved_by = CASE WHEN ? = 'published' THEN ? ELSE approved_by END,
             version = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        input.title ?? null,
        input.contentMarkdown ?? null,
        input.status ?? null,
        input.accessLevel ?? null,
        input.status ?? '',
        u.id,
        nextVersion,
        id
      );

      res.json({ version: nextVersion });
    })
  );

  return router;
}
