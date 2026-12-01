import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import type { AppConfig } from '../config.ts';
import type { AppDb } from '../db/connection.ts';
import { withTransaction } from '../db/connection.ts';
import { buildFtsMatchQuery } from '../db/fts.ts';
import {
  generateSequentialCode,
  recordAuditLog,
  requireAuth,
  requirePermission,
} from '../middleware/auth.ts';
import { asyncHandler, HttpError } from '../middleware/errorHandler.ts';
import { safeResolveInDir } from '../security/crypto.ts';
import { getUserDepartmentIds, isOrgWideElevated } from '../security/rbac.ts';

const ALLOWED_EXTENSIONS = new Set([
  '.pdf', '.doc', '.docx', '.xls', '.xlsx', '.csv', '.txt', '.md', '.png', '.jpg', '.jpeg', '.pptx',
]);

const ALLOWED_MIMES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/csv',
  'text/plain',
  'text/markdown',
  'image/png',
  'image/jpeg',
]);

const SAFE_MIME_BY_EXT: Record<string, string> = {
  '.pdf': 'application/pdf',
  '.doc': 'application/msword',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xls': 'application/vnd.ms-excel',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  '.csv': 'text/csv; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
};

const SAFE_INLINE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.txt', '.csv', '.md']);

function validateDocumentFileHeader(
  filePath: string,
  fileSize: number,
  ext: string
): { ok: true } | { ok: false; error: string } {
  if (!fileSize || fileSize <= 0) {
    return { ok: false, error: 'Uploaded file cannot be empty.' };
  }
  const fd = fs.openSync(filePath, 'r');
  let buf: Buffer;
  let bytesRead = 0;
  try {
    buf = Buffer.alloc(16);
    bytesRead = fs.readSync(fd, buf, 0, 16, 0);
  } finally {
    fs.closeSync(fd);
  }
  if (bytesRead === 0) {
    return { ok: false, error: 'Uploaded file cannot be empty.' };
  }
  // Reject executable binaries (PE/MZ, ELF)
  if (
    (bytesRead >= 2 && buf[0] === 0x4d && buf[1] === 0x5a) || // MZ (Windows PE)
    (bytesRead >= 4 && buf[0] === 0x7f && buf[1] === 0x45 && buf[2] === 0x4c && buf[3] === 0x46) // ELF
  ) {
    return { ok: false, error: 'Executable binaries are not permitted.' };
  }
  if (ext === '.pdf' && (bytesRead < 4 || buf.subarray(0, 4).toString('ascii') !== '%PDF')) {
    return { ok: false, error: 'File content does not match PDF signature.' };
  }
  if (
    ext === '.png' &&
    (bytesRead < 8 || !buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])))
  ) {
    return { ok: false, error: 'File content does not match PNG signature.' };
  }
  if ((ext === '.jpg' || ext === '.jpeg') && (bytesRead < 3 || buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff)) {
    return { ok: false, error: 'File content does not match JPEG signature.' };
  }
  if (
    (ext === '.doc' || ext === '.xls') &&
    (bytesRead < 4 || buf[0] !== 0xd0 || buf[1] !== 0xcf || buf[2] !== 0x11 || buf[3] !== 0xe0)
  ) {
    return { ok: false, error: `File content does not match legacy ${ext} OLE2 signature.` };
  }
  if (
    (ext === '.docx' || ext === '.xlsx' || ext === '.pptx') &&
    (bytesRead < 4 || buf[0] !== 0x50 || buf[1] !== 0x4b)
  ) {
    return { ok: false, error: `File content does not match ${ext} archive signature.` };
  }
  return { ok: true };
}

function hashFileSha256(filePath: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', () => resolve(hash.digest('hex')));
    stream.on('error', reject);
  });
}

function canAccessDocument(
  db: AppDb,
  doc: { id: number; owner_id: number; department_id: number | null; access_level: string },
  userId: number,
  userDeptIds: number[],
  roleCode: string
): boolean {
  if (roleCode === 'sys_admin' || doc.owner_id === userId) return true;
  if (doc.access_level === 'public_internal') return true;
  if (doc.access_level === 'department' && doc.department_id && userDeptIds.includes(doc.department_id)) return true;
  const grant = db
    .prepare('SELECT 1 FROM document_access_grants WHERE document_id = ? AND user_id = ?')
    .get(doc.id, userId);
  return Boolean(grant);
}

function canEditDocument(
  db: AppDb,
  doc: { id: number; owner_id: number; department_id: number | null; access_level: string },
  userId: number,
  roleCode: string
): boolean {
  if (roleCode === 'sys_admin' || doc.owner_id === userId) return true;
  const grant = db
    .prepare('SELECT can_edit FROM document_access_grants WHERE document_id = ? AND user_id = ?')
    .get(doc.id, userId) as { can_edit: number } | undefined;
  return Boolean(grant && grant.can_edit === 1);
}

export function createDocumentsRouter(db: AppDb, config: AppConfig): Router {
  const router = Router();
  router.use(requireAuth(db));

  const tempUploadDir = path.join(config.storageRoot, '_tmp_uploads');
  fs.mkdirSync(tempUploadDir, { recursive: true });

  const upload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, tempUploadDir),
      filename: (_req, _file, cb) => cb(null, `${crypto.randomUUID()}.tmp`),
    }),
    limits: { fileSize: config.maxUploadBytes },
  });

  router.get(
    '/folders',
    requirePermission('documents.read'),
    asyncHandler((req, res) => {
      const u = req.user!;
      const userDeptIds = getUserDepartmentIds(u);
      const deptPlaceholders = userDeptIds.length > 0 ? userDeptIds.map(() => '?').join(', ') : '-1';
      const folders = db
        .prepare(
          `SELECT f.*, d.name as department_name
           FROM document_folders f
           LEFT JOIN departments d ON d.id = f.department_id
           WHERE f.access_level = 'public_internal'
              OR f.created_by = ?
              OR ? = 'sys_admin'
              OR (f.access_level = 'department' AND f.department_id IN (${deptPlaceholders}))
           ORDER BY f.name ASC`
        )
        .all(u.id, u.roleCode, ...userDeptIds);
      res.json({ folders });
    })
  );

  router.post(
    '/folders',
    requirePermission('documents.write'),
    asyncHandler((req, res) => {
      const schema = z.object({
        name: z.string().trim().min(2).max(120),
        parentFolderId: z.number().int().positive().nullable().optional(),
        departmentId: z.number().int().positive().nullable().optional(),
        accessLevel: z.enum(['public_internal', 'department', 'restricted']).default('department'),
      });
      const input = schema.parse(req.body);
      const u = req.user!;
      const targetDeptId = input.departmentId ?? u.primaryDepartmentId;
      if (!isOrgWideElevated(u) && targetDeptId !== null && !getUserDepartmentIds(u).includes(targetDeptId)) {
        throw new HttpError(
          403,
          'You can only create document folders within your assigned department(s).',
          'FORBIDDEN'
        );
      }
      const info = db
        .prepare(
          `INSERT INTO document_folders (name, parent_folder_id, department_id, access_level, created_by)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(
          input.name,
          input.parentFolderId ?? null,
          targetDeptId,
          input.accessLevel,
          u.id
        );
      res.status(201).json({ id: Number(info.lastInsertRowid) });
    })
  );

  router.get(
    '/',
    requirePermission('documents.read'),
    asyncHandler((req, res) => {
      const u = req.user!;
      const userDeptIds = getUserDepartmentIds(u);
      const deptPlaceholders = userDeptIds.length > 0 ? userDeptIds.map(() => '?').join(', ') : '-1';
      const category = req.query.category ? String(req.query.category) : null;
      const status = req.query.status ? String(req.query.status) : null;
      const folderId = req.query.folderId ? Number(req.query.folderId) : null;
      const search = String(req.query.search || '').trim().toLowerCase();

      let sql = `
        SELECT doc.*, u.full_name as owner_name, d.name as department_name, f.name as folder_name,
               dv.original_filename, dv.mime_type, dv.file_size
        FROM documents doc
        JOIN users u ON u.id = doc.owner_id
        LEFT JOIN departments d ON d.id = doc.department_id
        LEFT JOIN document_folders f ON f.id = doc.folder_id
        LEFT JOIN document_versions dv ON dv.document_id = doc.id AND dv.version_number = doc.current_version
        WHERE doc.deleted_at IS NULL
          AND (
            doc.access_level = 'public_internal'
            OR doc.owner_id = ?
            OR ? = 'sys_admin'
            OR (doc.access_level = 'department' AND doc.department_id IN (${deptPlaceholders}))
            OR EXISTS (SELECT 1 FROM document_access_grants dag WHERE dag.document_id = doc.id AND dag.user_id = ?)
          )
      `;
      const params: Array<string | number> = [u.id, u.roleCode, ...userDeptIds, u.id];

      if (category) {
        sql += ' AND doc.category = ?';
        params.push(category);
      }
      if (status) {
        sql += ' AND doc.status = ?';
        params.push(status);
      }
      if (folderId) {
        sql += ' AND doc.folder_id = ?';
        params.push(folderId);
      }
      if (search) {
        const ftsQ = buildFtsMatchQuery(search);
        if (ftsQ) {
          sql += ' AND (doc.id IN (SELECT rowid FROM documents_fts WHERE documents_fts MATCH ?) OR LOWER(doc.doc_code) LIKE ?)';
          params.push(ftsQ, `%${search}%`);
        } else {
          sql += ' AND (LOWER(doc.title) LIKE ? OR LOWER(doc.doc_code) LIKE ? OR LOWER(doc.tags_json) LIKE ?)';
          const like = `%${search}%`;
          params.push(like, like, like);
        }
      }

      const whereIndex = sql.indexOf('WHERE doc.deleted_at IS NULL');
      const total = (
        db.prepare(`SELECT COUNT(*) as total FROM documents doc ${sql.slice(whereIndex)}`).get(...params) as {
          total: number;
        }
      ).total;

      const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));
      const offset = Math.max(0, Number(req.query.offset) || 0);
      sql += ' ORDER BY doc.updated_at DESC LIMIT ? OFFSET ?';
      params.push(limit, offset);
      res.json({ documents: db.prepare(sql).all(...params), total, pagination: { limit, offset, total } });
    })
  );

  router.post(
    '/',
    requirePermission('documents.write'),
    upload.single('file'),
    asyncHandler(async (req, res) => {
      const uploadedFile = req.file;
      const cleanupTemp = () => {
        if (uploadedFile?.path && fs.existsSync(uploadedFile.path)) {
          fs.rmSync(uploadedFile.path, { force: true });
        }
      };

      if (!uploadedFile) throw new HttpError(400, 'File attachment is required.', 'FILE_REQUIRED');

      let targetPath: string | null = null;
      try {
        const ext = path.extname(uploadedFile.originalname).toLowerCase();
        if (!ALLOWED_EXTENSIONS.has(ext) || !ALLOWED_MIMES.has(uploadedFile.mimetype)) {
          throw new HttpError(400, `File type "${ext || uploadedFile.mimetype}" is not permitted.`, 'DISALLOWED_FILE_TYPE');
        }
        const binCheck = validateDocumentFileHeader(uploadedFile.path, uploadedFile.size, ext);
        if (!binCheck.ok) {
          throw new HttpError(400, binCheck.error, 'INVALID_FILE_SIGNATURE');
        }

        const schema = z.object({
          title: z.string().trim().min(2).max(200),
          description: z.string().trim().max(2000).default(''),
          category: z.string().trim().min(2).max(80).default('Operational Record'),
          folderId: z.coerce.number().int().positive().nullable().optional(),
          departmentId: z.coerce.number().int().positive().nullable().optional(),
          accessLevel: z.enum(['public_internal', 'department', 'restricted']).default('department'),
          retentionPolicy: z.string().trim().max(120).default('5 Years Standard'),
          expiresAt: z.string().nullable().optional(),
          tags: z.string().optional(),
        });
        const input = schema.parse(req.body);
        const u = req.user!;
        const targetDeptId = input.departmentId ?? u.primaryDepartmentId;
        if (!isOrgWideElevated(u) && targetDeptId !== null && !getUserDepartmentIds(u).includes(targetDeptId)) {
          throw new HttpError(
            403,
            'You can only upload documents into your assigned department(s).',
            'FORBIDDEN'
          );
        }

        const storedFilename = `${crypto.randomUUID()}${ext}`;
        targetPath = safeResolveInDir(config.storageRoot, storedFilename);
        const sha256 = await hashFileSha256(uploadedFile.path);
        fs.renameSync(uploadedFile.path, targetPath);

        const tagsArr = input.tags
          ? input.tags
              .split(',')
              .map((t) => t.trim())
              .filter(Boolean)
          : [];

        const docId = withTransaction(db, () => {
          const docCode = generateSequentialCode(db, 'DOC', 'documents', 'doc_code');
          const info = db
            .prepare(
              `INSERT INTO documents (doc_code, title, description, category, folder_id, department_id, owner_id, access_level, tags_json, retention_policy, expires_at, current_version)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`
            )
            .run(
              docCode,
              input.title,
              input.description,
              input.category,
              input.folderId ?? null,
              targetDeptId,
              u.id,
              input.accessLevel,
              JSON.stringify(tagsArr),
              input.retentionPolicy,
              input.expiresAt || null
            );

          const newDocId = Number(info.lastInsertRowid);
          db.prepare(
            `INSERT INTO document_versions (document_id, version_number, original_filename, stored_filename, mime_type, file_size, sha256_hash, uploaded_by, change_notes)
             VALUES (?, 1, ?, ?, ?, ?, ?, ?, 'Initial upload')`
          ).run(
            newDocId,
            path.basename(uploadedFile.originalname),
            storedFilename,
            SAFE_MIME_BY_EXT[ext] || uploadedFile.mimetype,
            uploadedFile.size,
            sha256,
            u.id
          );

          recordAuditLog(db, {
            actorId: u.id,
            actorEmail: u.email,
            action: 'DOCUMENT_UPLOADED',
            entityType: 'document',
            entityId: newDocId,
            details: { docCode, filename: path.basename(uploadedFile.originalname), sha256 },
            ipAddress: req.clientIp,
          });

          return newDocId;
        });

        targetPath = null;
        res.status(201).json({ document: db.prepare('SELECT * FROM documents WHERE id = ?').get(docId) });
      } catch (err) {
        if (targetPath && fs.existsSync(targetPath)) {
          fs.rmSync(targetPath, { force: true });
        }
        throw err;
      } finally {
        cleanupTemp();
      }
    })
  );

  router.get(
    '/:id',
    requirePermission('documents.read'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const u = req.user!;
      const doc = db
        .prepare(
          `SELECT doc.*, u.full_name as owner_name, d.name as department_name, f.name as folder_name
           FROM documents doc
           JOIN users u ON u.id = doc.owner_id
           LEFT JOIN departments d ON d.id = doc.department_id
           LEFT JOIN document_folders f ON f.id = doc.folder_id
           WHERE doc.id = ? AND doc.deleted_at IS NULL`
        )
        .get(id) as
        | { id: number; owner_id: number; department_id: number | null; access_level: string }
        | undefined;

      if (!doc) throw new HttpError(404, 'Document not found', 'NOT_FOUND');
      if (!canAccessDocument(db, doc, u.id, getUserDepartmentIds(u), u.roleCode)) {
        throw new HttpError(403, 'You are not authorized to access this document.', 'FORBIDDEN');
      }

      const versions = db
        .prepare(
          `SELECT dv.id, dv.version_number, dv.original_filename, dv.mime_type, dv.file_size, dv.sha256_hash, dv.change_notes, dv.created_at,
                  u.full_name as uploaded_by_name
           FROM document_versions dv
           JOIN users u ON u.id = dv.uploaded_by
           WHERE dv.document_id = ?
           ORDER BY dv.version_number DESC`
        )
        .all(id);

      const grants = db
        .prepare(
          `SELECT dag.user_id, dag.can_edit, u.full_name, u.employee_code
           FROM document_access_grants dag
           JOIN users u ON u.id = dag.user_id
           WHERE dag.document_id = ?`
        )
        .all(id);

      res.json({ document: doc, versions, grants });
    })
  );

  router.post(
    '/:id/versions',
    requirePermission('documents.write'),
    upload.single('file'),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const u = req.user!;
      const uploadedFile = req.file;
      const cleanupTemp = () => {
        if (uploadedFile?.path && fs.existsSync(uploadedFile.path)) {
          fs.rmSync(uploadedFile.path, { force: true });
        }
      };

      if (!uploadedFile) throw new HttpError(400, 'File is required for new version.', 'FILE_REQUIRED');

      let targetPath: string | null = null;
      try {
        const ext = path.extname(uploadedFile.originalname).toLowerCase();
        if (!ALLOWED_EXTENSIONS.has(ext) || !ALLOWED_MIMES.has(uploadedFile.mimetype)) {
          throw new HttpError(400, `File type "${ext}" is not permitted.`, 'DISALLOWED_FILE_TYPE');
        }
        const binCheck = validateDocumentFileHeader(uploadedFile.path, uploadedFile.size, ext);
        if (!binCheck.ok) {
          throw new HttpError(400, binCheck.error, 'INVALID_FILE_SIGNATURE');
        }

        const doc = db
          .prepare('SELECT id, owner_id, department_id, access_level, current_version FROM documents WHERE id = ? AND deleted_at IS NULL')
          .get(id) as
          | { id: number; owner_id: number; department_id: number | null; access_level: string; current_version: number }
          | undefined;
        if (!doc) throw new HttpError(404, 'Document not found', 'NOT_FOUND');
        if (!canEditDocument(db, doc, u.id, u.roleCode)) {
          throw new HttpError(403, 'You do not have edit permission to upload versions for this document.', 'FORBIDDEN');
        }

        const storedFilename = `${crypto.randomUUID()}${ext}`;
        targetPath = safeResolveInDir(config.storageRoot, storedFilename);
        const sha256 = await hashFileSha256(uploadedFile.path);
        fs.renameSync(uploadedFile.path, targetPath);

        const nextVersion = doc.current_version + 1;
        const changeNotes = String(req.body.changeNotes || `Version ${nextVersion} upload`).slice(0, 400);

        withTransaction(db, () => {
          db.prepare(
            `INSERT INTO document_versions (document_id, version_number, original_filename, stored_filename, mime_type, file_size, sha256_hash, uploaded_by, change_notes)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            id,
            nextVersion,
            path.basename(uploadedFile.originalname),
            storedFilename,
            SAFE_MIME_BY_EXT[ext] || uploadedFile.mimetype,
            uploadedFile.size,
            sha256,
            u.id,
            changeNotes
          );
          db.prepare(`UPDATE documents SET current_version = ?, updated_at = datetime('now') WHERE id = ?`).run(
            nextVersion,
            id
          );
        });

        targetPath = null;
        recordAuditLog(db, {
          actorId: u.id,
          actorEmail: u.email,
          action: 'DOCUMENT_VERSION_UPLOADED',
          entityType: 'document',
          entityId: id,
          details: { version: nextVersion, sha256 },
          ipAddress: req.clientIp,
        });

        res.status(201).json({ version: nextVersion });
      } catch (err) {
        if (targetPath && fs.existsSync(targetPath)) {
          fs.rmSync(targetPath, { force: true });
        }
        throw err;
      } finally {
        cleanupTemp();
      }
    })
  );

  router.get(
    '/:id/download',
    requirePermission('documents.read'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const versionNumber = req.query.version ? Number(req.query.version) : null;
      const preview = req.query.preview === 'true';
      const u = req.user!;

      const doc = db
        .prepare('SELECT id, owner_id, department_id, access_level, current_version FROM documents WHERE id = ? AND deleted_at IS NULL')
        .get(id) as
        | { id: number; owner_id: number; department_id: number | null; access_level: string; current_version: number }
        | undefined;
      if (!doc) throw new HttpError(404, 'Document not found', 'NOT_FOUND');
      if (!canAccessDocument(db, doc, u.id, getUserDepartmentIds(u), u.roleCode)) {
        recordAuditLog(db, {
          actorId: u.id,
          actorEmail: u.email,
          action: 'DOCUMENT_UNAUTHORIZED_ACCESS_BLOCKED',
          entityType: 'document',
          entityId: id,
          ipAddress: req.clientIp,
          severity: 'security',
        });
        throw new HttpError(403, 'Unauthorized document download blocked.', 'FORBIDDEN');
      }

      const ver = db
        .prepare('SELECT * FROM document_versions WHERE document_id = ? AND version_number = ?')
        .get(id, versionNumber ?? doc.current_version) as
        | { stored_filename: string; original_filename: string; mime_type: string; version_number: number }
        | undefined;
      if (!ver) throw new HttpError(404, 'Document version file not found', 'NOT_FOUND');

      const fullPath = safeResolveInDir(config.storageRoot, ver.stored_filename);
      if (!fs.existsSync(fullPath)) throw new HttpError(404, 'Stored document binary missing', 'FILE_MISSING');

      recordAuditLog(db, {
        actorId: u.id,
        actorEmail: u.email,
        action: preview ? 'DOCUMENT_PREVIEWED' : 'DOCUMENT_DOWNLOADED',
        entityType: 'document',
        entityId: id,
        details: { version: ver.version_number },
        ipAddress: req.clientIp,
      });

      const ext = path.extname(ver.stored_filename).toLowerCase();
      const allowInline = preview && SAFE_INLINE_EXTS.has(ext);
      const responseMime =
        allowInline && (ext === '.csv' || ext === '.md' || ext === '.txt')
          ? 'text/plain; charset=utf-8'
          : SAFE_MIME_BY_EXT[ext] || 'application/octet-stream';
      res.setHeader('Content-Type', responseMime);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader(
        'Content-Disposition',
        `${allowInline ? 'inline' : 'attachment'}; filename="${ver.original_filename.replace(/["\\\r\n]/g, '_')}"`
      );
      res.sendFile(fullPath);
    })
  );

  router.patch(
    '/:id/status',
    requirePermission('documents.write'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const { status } = z.object({ status: z.enum(['draft', 'in_review', 'approved', 'archived', 'expired']) }).parse(req.body);
      const u = req.user!;

      const doc = db
        .prepare('SELECT id, owner_id, department_id, access_level FROM documents WHERE id = ? AND deleted_at IS NULL')
        .get(id) as
        | { id: number; owner_id: number; department_id: number | null; access_level: string }
        | undefined;
      if (!doc) throw new HttpError(404, 'Document not found', 'NOT_FOUND');

      if (status === 'approved') {
        if (!u.permissions.has('documents.approve') || !canAccessDocument(db, doc, u.id, getUserDepartmentIds(u), u.roleCode)) {
          throw new HttpError(403, 'Document approval requires documents.approve permission and document access.', 'FORBIDDEN');
        }
      } else if (!canEditDocument(db, doc, u.id, u.roleCode)) {
        throw new HttpError(403, 'Only the document owner, System Admin, or an editor with grant can change document status.', 'FORBIDDEN');
      }

      db.prepare(`UPDATE documents SET status = ?, updated_at = datetime('now') WHERE id = ? AND deleted_at IS NULL`).run(
        status,
        id
      );

      recordAuditLog(db, {
        actorId: u.id,
        actorEmail: u.email,
        action: 'DOCUMENT_STATUS_CHANGED',
        entityType: 'document',
        entityId: id,
        details: { status },
        ipAddress: req.clientIp,
      });

      res.json({ status });
    })
  );

  router.post(
    '/:id/grants',
    requirePermission('documents.write'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const { userId, canEdit } = z.object({ userId: z.number().int().positive(), canEdit: z.boolean().default(false) }).parse(req.body);
      const doc = db
        .prepare('SELECT owner_id FROM documents WHERE id = ? AND deleted_at IS NULL')
        .get(id) as { owner_id: number } | undefined;
      if (!doc) throw new HttpError(404, 'Document not found', 'NOT_FOUND');
      if (doc.owner_id !== req.user!.id && req.user!.roleCode !== 'sys_admin') {
        throw new HttpError(403, 'Only document owner or System Admin can grant restricted access.', 'FORBIDDEN');
      }
      db.prepare(
        `INSERT INTO document_access_grants (document_id, user_id, can_edit) VALUES (?, ?, ?)
         ON CONFLICT(document_id, user_id) DO UPDATE SET can_edit = excluded.can_edit`
      ).run(id, userId, canEdit ? 1 : 0);
      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'DOCUMENT_ACCESS_GRANTED',
        entityType: 'document',
        entityId: id,
        details: { targetUserId: userId, canEdit },
        ipAddress: req.clientIp,
        severity: 'security',
      });
      res.json({ success: true });
    })
  );

  return router;
}
