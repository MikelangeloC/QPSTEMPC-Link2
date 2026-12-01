import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { z } from 'zod';
import type { AppConfig } from '../config.ts';
import { type AppDb, withTransaction } from '../db/connection.ts';
import { SQL_SERVER_DDL_REFERENCE } from '../db/sqlserver-ddl.ts';
import {
  createRateLimiter,
  recordAuditLog,
  requireAuth,
  requirePermission,
} from '../middleware/auth.ts';
import { asyncHandler, HttpError } from '../middleware/errorHandler.ts';
import { createIdempotencyGuard } from '../middleware/idempotency.ts';
import {
  disconnectSocketsByAccount,
  disconnectSocketsBySession,
  revalidateOrDisconnectStaffSockets,
  revokeSocketsForRole,
} from '../realtime/wsHub.ts';
import { generateOpaqueToken, hashPasswordAsync, hashToken, safeResolveInDir } from '../security/crypto.ts';
import { getAutomationStatus, runAutomationSweep } from '../services/automationScheduler.ts';
import { createPairedBackupArchive, verifyBackupArtifact } from '../services/backupService.ts';
import {
  getMessagingProviderStatus,
  sendEmail,
  sendSms,
  validateSafeExternalUrlWithDns,
  verifyEmailProviderConnectivity,
  verifySmsProviderConnectivity,
} from '../services/messagingService.ts';

export function createAdminRouter(db: AppDb, config: AppConfig): Router {
  const router = Router();
  const idempotency = createIdempotencyGuard(db);
  const testSendLimiter = createRateLimiter(10 * 60 * 1000, config.nodeEnv === 'test' ? 100 : 10);
  router.use(requireAuth(db));

  // User Management
  router.get(
    '/users',
    requirePermission('admin.users'),
    asyncHandler((_req, res) => {
      const users = db
        .prepare(
          `SELECT u.id, u.employee_code, u.full_name, u.email, u.role_id, u.primary_department_id,
                  u.position_id, u.supervisor_id, u.phone, u.office_location, u.status,
                  u.must_change_password, u.mfa_enabled, u.failed_login_attempts, u.locked_until,
                  u.last_login_at, u.created_at,
                  r.name as role_name, r.code as role_code,
                  d.name as department_name, p.title as position_title
           FROM users u
           JOIN roles r ON r.id = u.role_id
           LEFT JOIN departments d ON d.id = u.primary_department_id
           LEFT JOIN positions p ON p.id = u.position_id
           ORDER BY u.created_at DESC`
        )
        .all();
      res.json({ users });
    })
  );

  router.post(
    '/users',
    requirePermission('admin.users'),
    asyncHandler(async (req, res) => {
      const schema = z.object({
        employeeCode: z.string().trim().min(2).max(40),
        fullName: z.string().trim().min(2).max(160),
        email: z.string().trim().email().max(180),
        initialPassword: z.string().min(10).max(128),
        roleId: z.number().int().positive(),
        primaryDepartmentId: z.number().int().positive().nullable().optional(),
        positionId: z.number().int().positive().nullable().optional(),
        supervisorId: z.number().int().positive().nullable().optional(),
        officeLocation: z.string().trim().max(120).default('Main Office'),
        mustChangePassword: z.boolean().default(true),
      });
      const input = schema.parse(req.body);
      const u = req.user!;
      const passwordHash = await hashPasswordAsync(input.initialPassword);

      const userId = withTransaction(db, () => {
        const info = db
          .prepare(
            `INSERT INTO users (employee_code, full_name, email, password_hash, role_id, primary_department_id, position_id, supervisor_id, office_location, status, must_change_password)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`
          )
          .run(
            input.employeeCode,
            input.fullName,
            input.email.toLowerCase(),
            passwordHash,
            input.roleId,
            input.primaryDepartmentId ?? null,
            input.positionId ?? null,
            input.supervisorId ?? null,
            input.officeLocation,
            input.mustChangePassword ? 1 : 0
          );

        const newId = Number(info.lastInsertRowid);
        if (input.primaryDepartmentId) {
          db.prepare(
            `INSERT INTO user_department_assignments (user_id, department_id, position_id, assignment_type, start_date, assigned_by, notes)
             VALUES (?, ?, ?, 'primary', date('now'), ?, 'Initial onboarding assignment')`
          ).run(newId, input.primaryDepartmentId, input.positionId ?? null, u.id);
        }

        db.prepare('INSERT OR IGNORE INTO user_preferences (user_id) VALUES (?)').run(newId);

        // Subscribe to public/group and primary department channels
        const channels = db
          .prepare(
            `SELECT id FROM channels WHERE channel_type = 'group' OR (channel_type = 'department' AND department_id = ?)`
          )
          .all(input.primaryDepartmentId ?? -1) as Array<{ id: number }>;
        const addCh = db.prepare('INSERT OR IGNORE INTO channel_members (channel_id, user_id) VALUES (?, ?)');
        for (const ch of channels) addCh.run(ch.id, newId);

        recordAuditLog(db, {
          actorId: u.id,
          actorEmail: u.email,
          action: 'ADMIN_USER_CREATED',
          entityType: 'user',
          entityId: newId,
          details: { employeeCode: input.employeeCode, email: input.email.toLowerCase(), roleId: input.roleId },
          ipAddress: req.clientIp,
          severity: 'security',
        });

        return newId;
      });

      res.status(201).json({ id: userId });
    })
  );

  router.patch(
    '/users/:id',
    requirePermission('admin.users'),
    asyncHandler((req, res) => {
      const targetId = Number(req.params.id);
      const schema = z.object({
        roleId: z.number().int().positive().optional(),
        primaryDepartmentId: z.number().int().positive().nullable().optional(),
        positionId: z.number().int().positive().nullable().optional(),
        supervisorId: z.number().int().positive().nullable().optional(),
        status: z.enum(['active', 'pending', 'suspended', 'deactivated']).optional(),
        unlockAccount: z.boolean().optional(),
      });
      const input = schema.parse(req.body);
      const u = req.user!;

      if (targetId === u.id && input.status && input.status !== 'active') {
        throw new HttpError(400, 'You cannot suspend or deactivate your own administrator account.', 'SELF_LOCKOUT_PREVENTED');
      }

      const existing = db
        .prepare(
          `SELECT u.id, u.email, u.status, u.role_id, r.code as role_code
           FROM users u
           JOIN roles r ON r.id = u.role_id
           WHERE u.id = ?`
        )
        .get(targetId) as
        | { id: number; email: string; status: string; role_id: number; role_code: string }
        | undefined;
      if (!existing) throw new HttpError(404, 'User not found', 'NOT_FOUND');

      if (existing.role_code === 'sys_admin' && existing.status === 'active') {
        const nextRoleCode =
          input.roleId !== undefined
            ? (
                db.prepare('SELECT code FROM roles WHERE id = ?').get(input.roleId) as
                  | { code: string }
                  | undefined
              )?.code
            : existing.role_code;
        const nextStatus = input.status ?? existing.status;

        if (nextRoleCode !== 'sys_admin' || nextStatus !== 'active') {
          const otherAdmins = (
            db
              .prepare(
                `SELECT COUNT(*) as c
                 FROM users u
                 JOIN roles r ON r.id = u.role_id
                 WHERE r.code = 'sys_admin' AND u.status = 'active' AND u.id != ?`
              )
              .get(targetId) as { c: number }
          ).c;

          if (otherAdmins === 0) {
            throw new HttpError(
              400,
              'Cannot demote or deactivate the last active System Administrator.',
              'LAST_ADMIN_PROTECTED'
            );
          }
        }
      }

      withTransaction(db, () => {
        db.prepare(
          `UPDATE users
           SET role_id = COALESCE(?, role_id),
               primary_department_id = CASE WHEN ? THEN ? ELSE primary_department_id END,
               position_id = CASE WHEN ? THEN ? ELSE position_id END,
               supervisor_id = CASE WHEN ? THEN ? ELSE supervisor_id END,
               status = COALESCE(?, status),
               failed_login_attempts = CASE WHEN ? THEN 0 ELSE failed_login_attempts END,
               locked_until = CASE WHEN ? THEN NULL ELSE locked_until END,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          input.roleId ?? null,
          input.primaryDepartmentId !== undefined ? 1 : 0,
          input.primaryDepartmentId ?? null,
          input.positionId !== undefined ? 1 : 0,
          input.positionId ?? null,
          input.supervisorId !== undefined ? 1 : 0,
          input.supervisorId ?? null,
          input.status ?? null,
          input.unlockAccount ? 1 : 0,
          input.unlockAccount ? 1 : 0,
          targetId
        );

        if (input.status && input.status !== 'active') {
          db.prepare(`UPDATE user_sessions SET revoked_at = datetime('now') WHERE user_id = ? AND revoked_at IS NULL`).run(
            targetId
          );
        }

        recordAuditLog(db, {
          actorId: u.id,
          actorEmail: u.email,
          action: 'ADMIN_USER_UPDATED',
          entityType: 'user',
          entityId: targetId,
          details: input,
          ipAddress: req.clientIp,
          severity: 'security',
        });
      });

      if (input.status && input.status !== 'active') {
        disconnectSocketsByAccount('staff', targetId);
      } else if (input.roleId !== undefined || input.primaryDepartmentId !== undefined) {
        revalidateOrDisconnectStaffSockets(db, targetId, true);
      }

      res.json({ success: true });
    })
  );

  // Issue one-time password recovery token for a user (useful when SMTP is unconfigured)
  router.post(
    '/users/:id/reset-token',
    requirePermission('admin.users'),
    asyncHandler((req, res) => {
      const targetId = Number(req.params.id);
      const user = db.prepare('SELECT id, email FROM users WHERE id = ?').get(targetId) as
        | { id: number; email: string }
        | undefined;
      if (!user) throw new HttpError(404, 'User not found', 'NOT_FOUND');

      const rawToken = generateOpaqueToken(24);
      const expiresAt = new Date(Date.now() + 30 * 60_000).toISOString();
      db.prepare(
        `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at, created_by) VALUES (?, ?, ?, ?)`
      ).run(targetId, hashToken(rawToken), expiresAt, req.user!.id);

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'ADMIN_RECOVERY_TOKEN_ISSUED',
        entityType: 'user',
        entityId: targetId,
        ipAddress: req.clientIp,
        severity: 'security',
      });

      res.json({ resetToken: rawToken, expiresAt, userEmail: user.email });
    })
  );

  // Roles & Permissions Matrix
  router.get(
    '/roles',
    requirePermission('admin.roles'),
    asyncHandler((_req, res) => {
      const roles = db.prepare('SELECT * FROM roles ORDER BY id ASC').all() as Array<Record<string, unknown>>;
      const permissions = db.prepare('SELECT * FROM permissions ORDER BY module ASC, code ASC').all();
      const hydratedRoles = roles.map((r) => ({
        ...r,
        permissionCodes: (
          db
            .prepare(
              `SELECT p.code FROM role_permissions rp JOIN permissions p ON p.id = rp.permission_id WHERE rp.role_id = ?`
            )
            .all(Number(r.id)) as Array<{ code: string }>
        ).map((x) => x.code),
      }));
      res.json({ roles: hydratedRoles, permissions });
    })
  );

  router.post(
    '/roles',
    requirePermission('admin.roles'),
    asyncHandler((req, res) => {
      const schema = z.object({
        code: z.string().trim().min(2).max(50).toLowerCase(),
        name: z.string().trim().min(2).max(100),
        description: z.string().trim().max(400).default(''),
        permissionCodes: z.array(z.string()).default([]),
      });
      const input = schema.parse(req.body);

      const roleId = withTransaction(db, () => {
        const info = db
          .prepare('INSERT INTO roles (code, name, description, is_system) VALUES (?, ?, ?, 0)')
          .run(input.code, input.name, input.description);
        const rId = Number(info.lastInsertRowid);
        const getPerm = db.prepare('SELECT id FROM permissions WHERE code = ?');
        const link = db.prepare('INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)');
        for (const code of input.permissionCodes) {
          const p = getPerm.get(code) as { id: number } | undefined;
          if (p) link.run(rId, p.id);
        }
        return rId;
      });

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'ROLE_CREATED',
        entityType: 'role',
        entityId: roleId,
        details: { code: input.code, permissionCount: input.permissionCodes.length },
        ipAddress: req.clientIp,
        severity: 'security',
      });

      res.status(201).json({ id: roleId });
    })
  );

  router.put(
    '/roles/:id/permissions',
    requirePermission('admin.roles'),
    asyncHandler((req, res) => {
      const roleId = Number(req.params.id);
      const { permissionCodes } = z.object({ permissionCodes: z.array(z.string()) }).parse(req.body);

      const role = db.prepare('SELECT id, code FROM roles WHERE id = ?').get(roleId) as
        | { id: number; code: string }
        | undefined;
      if (!role) throw new HttpError(404, 'Role not found', 'NOT_FOUND');

      if (role.code === 'sys_admin' && !permissionCodes.includes('admin.roles')) {
        throw new HttpError(400, 'System Administrator role must retain admin.roles permission.', 'PROTECTED_PERMISSION');
      }

      withTransaction(db, () => {
        db.prepare('DELETE FROM role_permissions WHERE role_id = ?').run(roleId);
        const getPerm = db.prepare('SELECT id FROM permissions WHERE code = ?');
        const link = db.prepare('INSERT OR IGNORE INTO role_permissions (role_id, permission_id) VALUES (?, ?)');
        for (const code of permissionCodes) {
          const p = getPerm.get(code) as { id: number } | undefined;
          if (p) link.run(roleId, p.id);
        }
      });

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'ROLE_PERMISSIONS_UPDATED',
        entityType: 'role',
        entityId: roleId,
        details: { roleCode: role.code, count: permissionCodes.length },
        ipAddress: req.clientIp,
        severity: 'security',
      });

      revokeSocketsForRole(db, roleId);

      res.json({ success: true });
    })
  );

  // Immutable Audit Logs & Security Monitoring
  router.get(
    '/audit-logs',
    requirePermission('admin.audit'),
    asyncHandler((req, res) => {
      const severity = req.query.severity ? String(req.query.severity) : null;
      const entityType = req.query.entityType ? String(req.query.entityType) : null;
      const search = String(req.query.search || '').trim().toLowerCase();
      const limit = Math.min(Math.max(Number(req.query.limit) || 200, 1), 500);
      const offset = Math.max(Number(req.query.offset) || 0, 0);

      let sql = 'SELECT * FROM audit_logs WHERE 1 = 1';
      const params: Array<string | number> = [];
      if (severity) {
        sql += ' AND severity = ?';
        params.push(severity);
      }
      if (entityType) {
        sql += ' AND entity_type = ?';
        params.push(entityType);
      }
      if (search) {
        sql += ' AND (LOWER(action) LIKE ? OR LOWER(actor_email) LIKE ? OR LOWER(details_json) LIKE ?)';
        const like = `%${search}%`;
        params.push(like, like, like);
      }
      const whereIndex = sql.indexOf('WHERE 1 = 1');
      const total = (
        db.prepare(`SELECT COUNT(*) as total FROM audit_logs ${sql.slice(whereIndex)}`).get(...params) as {
          total: number;
        }
      ).total;

      sql += ' ORDER BY id DESC LIMIT ? OFFSET ?';
      params.push(limit, offset);

      const logs = db.prepare(sql).all(...params);
      const recentFailedLogins = db
        .prepare(`SELECT * FROM login_history WHERE success = 0 ORDER BY created_at DESC LIMIT 25`)
        .all();
      const activeSessions = db
        .prepare(
          `SELECT s.id, s.user_id, s.device_label, s.ip_address, s.last_active_at, s.expires_at, u.full_name, u.email
           FROM user_sessions s
           JOIN users u ON u.id = s.user_id
           WHERE s.revoked_at IS NULL AND s.expires_at > datetime('now')
           ORDER BY s.last_active_at DESC`
        )
        .all();

      res.json({ logs, total, recentFailedLogins, activeSessions, pagination: { limit, offset, total } });
    })
  );

  router.delete(
    '/sessions/:sessionId',
    requirePermission('admin.audit'),
    asyncHandler((req, res) => {
      const sessionId = Number(req.params.sessionId);
      const sess = db.prepare('SELECT id, user_id FROM user_sessions WHERE id = ?').get(sessionId) as
        | { id: number; user_id: number }
        | undefined;
      db.prepare(`UPDATE user_sessions SET revoked_at = datetime('now') WHERE id = ?`).run(sessionId);
      if (sess) {
        disconnectSocketsBySession('staff', sess.user_id, sessionId);
      }
      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'ADMIN_SESSION_REVOKED',
        entityType: 'session',
        entityId: sessionId,
        ipAddress: req.clientIp,
        severity: 'security',
      });
      res.json({ success: true });
    })
  );

  // Backup Creation & Real Restoration Integrity Test
  router.get(
    '/backups',
    requirePermission('admin.backups'),
    asyncHandler((_req, res) => {
      const backups = db
        .prepare(
          `SELECT b.*, u.full_name as created_by_name
           FROM backup_records b
           LEFT JOIN users u ON u.id = b.created_by
           ORDER BY b.created_at DESC`
        )
        .all();
      res.json({ backups });
    })
  );

  router.post(
    '/backups',
    requirePermission('admin.backups'),
    idempotency,
    asyncHandler(async (req, res) => {
      const created = await createPairedBackupArchive(db, {
        backupDir: config.backupDir,
        storageRoot: config.storageRoot,
      });

      const info = db
        .prepare(
          `INSERT INTO backup_records (backup_filename, file_size, sha256_hash, status, created_by)
           VALUES (?, ?, ?, 'completed', ?)`
        )
        .run(created.filename, created.size, created.sha256, req.user!.id);

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'DATABASE_BACKUP_CREATED',
        entityType: 'backup',
        entityId: Number(info.lastInsertRowid),
        details: {
          filename: created.filename,
          size: created.size,
          sha256: created.sha256,
          format: 'paired_tar_gz',
          attachmentsCount: created.manifest.storage.fileCount,
          missingReferencedAttachments: created.manifest.referencedAttachments.missingFromBackup.length,
        },
        ipAddress: req.clientIp,
      });

      res.status(201).json({
        backup: db.prepare('SELECT * FROM backup_records WHERE id = ?').get(info.lastInsertRowid),
        manifest: created.manifest,
      });
    })
  );

  router.post(
    '/backups/:id/verify-restore',
    requirePermission('admin.backups'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const rec = db.prepare('SELECT * FROM backup_records WHERE id = ?').get(id) as
        | { id: number; backup_filename: string; sha256_hash: string }
        | undefined;
      if (!rec) throw new HttpError(404, 'Backup record not found', 'NOT_FOUND');

      const backupPath = safeResolveInDir(config.backupDir, rec.backup_filename);
      if (!fs.existsSync(backupPath)) {
        throw new HttpError(404, 'Backup file missing from backup directory', 'FILE_MISSING');
      }

      let result;
      try {
        result = verifyBackupArtifact(backupPath, rec.sha256_hash);
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Backup verification failed';
        db.prepare(`UPDATE backup_records SET status = 'failed', verification_notes = ? WHERE id = ?`).run(
          message,
          id
        );
        recordAuditLog(db, {
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          action: 'DATABASE_BACKUP_RESTORE_VERIFIED',
          entityType: 'backup',
          entityId: id,
          details: { passed: false, error: message },
          ipAddress: req.clientIp,
          severity: 'warning',
        });
        if (err instanceof HttpError) {
          throw err;
        }
        throw new HttpError(422, message, 'BACKUP_CORRUPT');
      }

      db.prepare(
        `UPDATE backup_records
         SET status = ?, verified_restore_at = datetime('now'), verification_notes = ?
         WHERE id = ?`
      ).run(result.passed ? 'verified' : 'failed', result.notes, id);

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'DATABASE_BACKUP_RESTORE_VERIFIED',
        entityType: 'backup',
        entityId: id,
        details: {
          passed: result.passed,
          notes: result.notes,
          format: result.format,
          attachmentsVerified: result.attachmentsVerified,
        },
        ipAddress: req.clientIp,
      });

      res.json({
        passed: result.passed,
        notes: result.notes,
        format: result.format,
        attachmentsVerified: result.attachmentsVerified,
        missingAttachments: result.missingAttachments,
      });
    })
  );

  // Offsite Database Backup Download (checksum-verified, attachment-forced, security-audited)
  router.get(
    '/backups/:id/download',
    requirePermission('admin.backups'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const rec = db.prepare('SELECT * FROM backup_records WHERE id = ?').get(id) as
        | { id: number; backup_filename: string; sha256_hash: string }
        | undefined;
      if (!rec) throw new HttpError(404, 'Backup record not found', 'NOT_FOUND');

      const backupPath = safeResolveInDir(config.backupDir, rec.backup_filename);
      if (!fs.existsSync(backupPath)) {
        throw new HttpError(404, 'Backup file missing from backup directory', 'FILE_MISSING');
      }

      const actualHash = crypto.createHash('sha256').update(fs.readFileSync(backupPath)).digest('hex');
      if (actualHash !== rec.sha256_hash) {
        throw new HttpError(422, 'Backup checksum verification failed; refusing download.', 'CHECKSUM_MISMATCH');
      }

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'DATABASE_BACKUP_DOWNLOADED',
        entityType: 'backup',
        entityId: id,
        details: { filename: rec.backup_filename, sha256: actualHash },
        ipAddress: req.clientIp,
        severity: 'security',
      });

      const isGzip = rec.backup_filename.endsWith('.tar.gz') || rec.backup_filename.endsWith('.tgz');
      res.setHeader('Content-Type', isGzip ? 'application/gzip' : 'application/octet-stream');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Content-Disposition', `attachment; filename="${path.basename(rec.backup_filename)}"`);
      res.sendFile(backupPath);
    })
  );

  // Pin or unpin a backup record to protect it from automated retention pruning (CTRL-03)
  router.patch(
    '/backups/:id/protect',
    requirePermission('admin.backups'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const { protected: isProtected } = z.object({ protected: z.boolean() }).parse(req.body);
      const rec = db.prepare('SELECT id, backup_filename FROM backup_records WHERE id = ?').get(id) as
        | { id: number; backup_filename: string }
        | undefined;
      if (!rec) throw new HttpError(404, 'Backup record not found', 'NOT_FOUND');

      db.prepare('UPDATE backup_records SET is_protected = ? WHERE id = ?').run(isProtected ? 1 : 0, id);
      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: isProtected ? 'DATABASE_BACKUP_PROTECTED' : 'DATABASE_BACKUP_UNPROTECTED',
        entityType: 'backup',
        entityId: id,
        details: { filename: rec.backup_filename, isProtected },
        ipAddress: req.clientIp,
        severity: 'security',
      });
      res.json({ id, isProtected });
    })
  );

  // External Integration Boundaries (never pretends unavailable integrations work)
  router.get(
    '/integrations',
    requirePermission('admin.integrations'),
    asyncHandler((_req, res) => {
      const messagingProviders = getMessagingProviderStatus();
      const rawIntegrations = db.prepare('SELECT * FROM integrations ORDER BY id ASC').all() as Array<
        Record<string, unknown> & { code: string; status: string; last_error: string }
      >;

      const integrations = rawIntegrations.map((integ) => {
        if (integ.code === 'sms_gateway') {
          return {
            ...integ,
            status: messagingProviders.sms.configured ? 'active' : 'unconfigured',
            last_error: messagingProviders.sms.summary,
          };
        }
        if (integ.code === 'smtp_mail') {
          return {
            ...integ,
            status: messagingProviders.email.configured ? 'active' : 'unconfigured',
            last_error: messagingProviders.email.summary,
          };
        }
        return integ;
      });

      const logs = db
        .prepare(
          `SELECT il.*, i.code as integration_code, i.name as integration_name
           FROM integration_logs il
           JOIN integrations i ON i.id = il.integration_id
           ORDER BY il.created_at DESC LIMIT 40`
        )
        .all();
      res.json({
        integrations,
        logs,
        messagingProviders,
        sqlServerDdlReference: SQL_SERVER_DDL_REFERENCE,
      });
    })
  );

  router.patch(
    '/integrations/:id',
    requirePermission('admin.integrations'),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const schema = z.object({
        endpointUrl: z.string().trim().max(500).optional(),
        configJson: z.string().max(4000).optional(),
      });
      const input = schema.parse(req.body);

      const integ = db.prepare('SELECT * FROM integrations WHERE id = ?').get(id) as
        | { id: number; code: string; name: string }
        | undefined;
      if (!integ) throw new HttpError(404, 'Integration not found', 'NOT_FOUND');

      if (input.endpointUrl) {
        const urlCheck = await validateSafeExternalUrlWithDns(input.endpointUrl, {
          requireResolvable: false,
        });
        if (!urlCheck.ok) {
          throw new HttpError(400, urlCheck.reason || 'Blocked or invalid endpoint URL.', 'INVALID_URL');
        }
      }

      const nextStatus = input.endpointUrl ? 'configured_inactive' : 'unconfigured';
      db.prepare(
        `UPDATE integrations
         SET endpoint_url = COALESCE(?, endpoint_url),
             config_json = COALESCE(?, config_json),
             status = ?,
             last_error = CASE WHEN ? = 'configured_inactive' THEN 'Endpoint saved; awaiting live credential verification' ELSE last_error END,
             updated_by = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(input.endpointUrl ?? null, input.configJson ?? null, nextStatus, nextStatus, req.user!.id, id);

      db.prepare(
        `INSERT INTO integration_logs (integration_id, event_type, status, message)
         VALUES (?, 'CONFIGURATION_UPDATED', 'recorded', ?)`
      ).run(id, `Updated by ${req.user!.email}`);

      res.json({ status: nextStatus });
    })
  );

  router.post(
    '/integrations/:id/test',
    requirePermission('admin.integrations'),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const integ = db.prepare('SELECT * FROM integrations WHERE id = ?').get(id) as
        | { id: number; code: string; name: string; endpoint_url: string }
        | undefined;
      if (!integ) throw new HttpError(404, 'Integration not found', 'NOT_FOUND');

      let operational = false;
      let status: string = 'unconfigured';
      let message = '';

      if (integ.code === 'sms_gateway') {
        const check = await verifySmsProviderConnectivity();
        operational = check.operational;
        status = check.status;
        message = check.message;
      } else if (integ.code === 'smtp_mail') {
        const check = await verifyEmailProviderConnectivity();
        operational = check.operational;
        status = check.status;
        message = check.message;
      } else {
        const envChecks: Record<string, boolean> = {
          mssql_core: Boolean(process.env.MSSQL_SERVER && process.env.MSSQL_DATABASE),
          core_cooperative_financials: Boolean(integ.endpoint_url),
          facebook_messenger: Boolean(process.env.MESSENGER_PAGE_ACCESS_TOKEN),
        };
        const hasCredentials = envChecks[integ.code] ?? false;
        status = hasCredentials ? 'unavailable' : 'unconfigured';
        message = hasCredentials
          ? 'Credentials detected; external host verification requires approved cooperative network connectivity.'
          : `External integration unavailable: required environment credentials for ${integ.name} are not configured.`;
      }

      // Preserve compatibility with existing SQLite CHECK constraint on integrations.status
      // (live active state for sms_gateway/smtp_mail is computed dynamically from server env in GET /integrations)
      const persistedStatus = status === 'active' ? 'configured_inactive' : status;
      db.prepare(
        `UPDATE integrations SET status = ?, last_checked_at = datetime('now'), last_error = ? WHERE id = ?`
      ).run(persistedStatus, message, id);

      db.prepare(
        `INSERT INTO integration_logs (integration_id, event_type, status, message) VALUES (?, 'CONNECTIVITY_CHECK', ?, ?)`
      ).run(id, status, message);

      res.json({ operational, status, message });
    })
  );

  // Admin live messaging verification (sends one real test SMS or test Email via configured gateway)
  router.post(
    '/integrations/messaging/test-send',
    requirePermission('admin.integrations'),
    testSendLimiter,
    asyncHandler(async (req, res) => {
      const schema = z.object({
        channel: z.enum(['sms', 'email']),
        recipient: z.string().trim().min(5).max(180),
        message: z.string().trim().min(4).max(320).optional(),
      });
      const input = schema.parse(req.body);

      const dispatch =
        input.channel === 'sms'
          ? await sendSms({
              to: input.recipient,
              purpose: 'test',
              message:
                input.message ||
                'QPSTEMPC LINK connectivity verification: Your Philippine SMS gateway is active and delivering messages.',
            })
          : await sendEmail({
              to: input.recipient,
              subject: 'QPSTEMPC LINK — Messaging Gateway Verification',
              text:
                input.message ||
                'QPSTEMPC LINK connectivity verification: Your transactional email transport is active and delivering messages.',
            });

      const integCode = input.channel === 'sms' ? 'sms_gateway' : 'smtp_mail';
      const integ = db.prepare('SELECT id FROM integrations WHERE code = ?').get(integCode) as
        | { id: number }
        | undefined;
      if (integ) {
        db.prepare(
          `INSERT INTO integration_logs (integration_id, event_type, status, message)
           VALUES (?, 'LIVE_TEST_SEND', ?, ?)`
        ).run(
          integ.id,
          dispatch.status,
          dispatch.ok
            ? `Test ${input.channel.toUpperCase()} sent via ${dispatch.provider} by ${req.user!.email}`
            : `Test ${input.channel.toUpperCase()} (${dispatch.provider}): ${dispatch.error || dispatch.status}`
        );
      }

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'INTEGRATION_MESSAGING_TEST_SENT',
        entityType: 'integration',
        entityId: integCode,
        details: { channel: input.channel, provider: dispatch.provider, status: dispatch.status },
        ipAddress: req.clientIp,
      });

      res.json(dispatch);
    })
  );

  // System Health & Consistency Checks
  router.get(
    '/system-health',
    requirePermission('admin.system'),
    asyncHandler((_req, res) => {
      const dbIntegrity = (db.prepare('PRAGMA integrity_check').get() as { integrity_check: string }).integrity_check;
      const fkViolations = db.prepare('PRAGMA foreign_key_check').all().length;
      const dbSizeBytes = fs.existsSync(config.databasePath) ? fs.statSync(config.databasePath).size : 0;

      const counts = {
        departments: (db.prepare('SELECT COUNT(*) as c FROM departments').get() as { c: number }).c,
        users: (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c,
        activeSessions: (db.prepare("SELECT COUNT(*) as c FROM user_sessions WHERE revoked_at IS NULL AND expires_at > datetime('now')").get() as { c: number }).c,
        tasks: (db.prepare('SELECT COUNT(*) as c FROM tasks WHERE deleted_at IS NULL').get() as { c: number }).c,
        requests: (db.prepare('SELECT COUNT(*) as c FROM requests').get() as { c: number }).c,
        documents: (db.prepare('SELECT COUNT(*) as c FROM documents WHERE deleted_at IS NULL').get() as { c: number }).c,
        auditLogs: (db.prepare('SELECT COUNT(*) as c FROM audit_logs').get() as { c: number }).c,
        backupsVerified: (db.prepare("SELECT COUNT(*) as c FROM backup_records WHERE status = 'verified'").get() as { c: number }).c,
      };

      const systemConfig = db.prepare('SELECT * FROM system_config ORDER BY key ASC').all();

      res.json({
        status: dbIntegrity === 'ok' && fkViolations === 0 ? 'healthy' : 'degraded',
        uptimeSeconds: Math.floor(process.uptime()),
        nodeVersion: process.version,
        database: {
          engine: 'SQLite (node:sqlite WAL)',
          integrityCheck: dbIntegrity,
          foreignKeyViolations: fkViolations,
          sizeBytes: dbSizeBytes,
          sqlServerMigrationReady: false,
          sqlServerDdlTablesCovered: 5,
          sqlServerMigrationNote:
            'Reference T-SQL DDL covers 5 foundational tables only; full SQL Server runtime migration requires a dedicated data-access layer and schema port.',
        },
        counts,
        systemConfig,
        automation: getAutomationStatus(),
      });
    })
  );

  router.post(
    '/automation/run',
    requirePermission('admin.system'),
    asyncHandler(async (req, res) => {
      const schema = z
        .object({
          forceBackup: z.boolean().optional(),
        })
        .optional();
      const input = schema.parse(req.body ?? {});
      const summary = await runAutomationSweep(db, config, { forceBackup: Boolean(input?.forceBackup) });
      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'AUTOMATION_SWEEP_TRIGGERED',
        entityType: 'system',
        entityId: 'automation_scheduler',
        details: { ...summary },
        ipAddress: req.clientIp,
      });
      res.json({ summary, automation: getAutomationStatus() });
    })
  );

  // Data Privacy (RA 10173) Data Subject Requests & Retention Enforcement
  router.get(
    '/privacy-requests',
    requirePermission('admin.audit'),
    asyncHandler((req, res) => {
      const status = req.query.status ? String(req.query.status) : null;
      let sql = `
        SELECT pr.*, m.member_code, m.full_name as member_name, m.email as member_email,
               u.full_name as handled_by_name
        FROM member_privacy_requests pr
        JOIN member_accounts m ON m.id = pr.member_id
        LEFT JOIN users u ON u.id = pr.handled_by
        WHERE 1 = 1
      `;
      const params: Array<string> = [];
      if (status) {
        sql += ' AND pr.status = ?';
        params.push(status);
      }
      sql += ' ORDER BY pr.created_at DESC LIMIT 200';
      res.json({ requests: db.prepare(sql).all(...params) });
    })
  );

  router.patch(
    '/privacy-requests/:id',
    requirePermission('admin.audit'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const schema = z.object({
        status: z.enum(['in_review', 'completed', 'rejected']),
        resolutionNotes: z.string().trim().min(3).max(2000),
      });
      const input = schema.parse(req.body);
      const existing = db.prepare('SELECT id, member_id, request_type FROM member_privacy_requests WHERE id = ?').get(id) as
        | { id: number; member_id: number; request_type: string }
        | undefined;
      if (!existing) throw new HttpError(404, 'Privacy request not found.', 'NOT_FOUND');

      db.prepare(
        `UPDATE member_privacy_requests
         SET status = ?,
             resolution_notes = ?,
             handled_by = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(input.status, input.resolutionNotes, req.user!.id, id);

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'PRIVACY_REQUEST_UPDATED',
        entityType: 'member_privacy_request',
        entityId: id,
        details: { memberId: existing.member_id, requestType: existing.request_type, status: input.status },
        ipAddress: req.clientIp,
        severity: 'security',
      });

      res.json({ updated: true, status: input.status });
    })
  );

  router.post(
    '/privacy/enforce-retention',
    requirePermission('admin.system'),
    asyncHandler((req, res) => {
      const loginDays = Math.max(30, config.retentionLoginHistoryDays || 365);
      const declinedDays = Math.max(30, config.retentionDeclinedApplicationsDays || 365);
      const appsFilesDir = path.join(config.storageRoot, 'applications');
      const portalFilesDir = path.join(config.storageRoot, 'portal');
      const retentionRow = db.prepare(`SELECT value FROM portal_settings WHERE key = 'retention_days'`).get() as
        | { value: string }
        | undefined;
      const conversationRetentionDays = Math.max(30, Number(retentionRow?.value || 1825));

      const filesToUnlink: string[] = [];
      const conversationFilesToUnlink: string[] = [];

      const summary = withTransaction(db, () => {
        const expiredOtps = db
          .prepare(`DELETE FROM member_otp_challenges WHERE expires_at < datetime('now', '-1 day') OR consumed_at IS NOT NULL`)
          .run().changes;
        const expiredStaffMfa = db
          .prepare(`DELETE FROM mfa_challenges WHERE expires_at < datetime('now') OR consumed_at IS NOT NULL`)
          .run().changes;
        const expiredMemberMfa = db
          .prepare(`DELETE FROM member_mfa_challenges WHERE expires_at < datetime('now') OR consumed_at IS NOT NULL`)
          .run().changes;
        const expiredResetTokens = db
          .prepare(`DELETE FROM password_reset_tokens WHERE expires_at < datetime('now') OR used_at IS NOT NULL`)
          .run().changes;
        const purgedStaffSessions = db
          .prepare(`DELETE FROM user_sessions WHERE (revoked_at IS NOT NULL AND revoked_at < datetime('now', '-90 days')) OR expires_at < datetime('now', '-90 days')`)
          .run().changes;
        const purgedMemberSessions = db
          .prepare(`DELETE FROM member_sessions WHERE (revoked_at IS NOT NULL AND revoked_at < datetime('now', '-90 days')) OR expires_at < datetime('now', '-90 days')`)
          .run().changes;
        const purgedLoginHistory = db
          .prepare(`DELETE FROM login_history WHERE created_at < datetime('now', ?)`)
          .run(`-${loginDays} days`).changes;
        const purgedMemberLoginHistory = db
          .prepare(`DELETE FROM member_login_history WHERE created_at < datetime('now', ?)`)
          .run(`-${loginDays} days`).changes;
        const purgedIdempotencyKeys = db
          .prepare(`DELETE FROM idempotency_keys WHERE expires_at <= ?`)
          .run(Date.now()).changes;

        const cutoffModifier = `-${conversationRetentionDays} days`;
        const agedConversations = db
          .prepare(
            `SELECT id FROM member_conversations
             WHERE status IN ('resolved', 'closed')
               AND last_activity_at < datetime('now', ?)`
          )
          .all(cutoffModifier) as Array<{ id: number }>;
        let purgedConversations = 0;
        let purgedConversationAttachmentFiles = 0;
        if (agedConversations.length > 0) {
          const ids = agedConversations.map((row) => row.id);
          const placeholders = ids.map(() => '?').join(', ');
          const attachments = db
            .prepare(
              `SELECT stored_filename FROM member_conversation_attachments
               WHERE conversation_id IN (${placeholders})`
            )
            .all(...ids) as Array<{ stored_filename: string }>;
          for (const attachment of attachments) {
            conversationFilesToUnlink.push(attachment.stored_filename);
          }
          purgedConversationAttachmentFiles = attachments.length;
          purgedConversations = Number(
            db.prepare(`DELETE FROM member_conversations WHERE id IN (${placeholders})`).run(...ids).changes
          );
        }

        // Purge aged declined/rejected public membership applications & their disk attachments (QA-D-007)
        const agedDeclinedMembership = db
          .prepare(
            `SELECT id FROM membership_applications
             WHERE status IN ('declined', 'rejected')
               AND updated_at < datetime('now', ?)`
          )
          .all(`-${declinedDays} days`) as Array<{ id: number }>;

        let purgedDeclinedMembership = 0;
        let purgedAttachmentFiles = 0;
        if (agedDeclinedMembership.length > 0) {
          const ids = agedDeclinedMembership.map((r) => r.id);
          const ph = ids.map(() => '?').join(', ');
          const attRows = db
            .prepare(
              `SELECT stored_filename FROM application_attachments
               WHERE application_kind = 'membership' AND application_id IN (${ph})`
            )
            .all(...ids) as Array<{ stored_filename: string }>;
          for (const a of attRows) {
            filesToUnlink.push(a.stored_filename);
          }
          purgedAttachmentFiles = Number(
            db
              .prepare(
                `DELETE FROM application_attachments
                 WHERE application_kind = 'membership' AND application_id IN (${ph})`
              )
              .run(...ids).changes
          );
          db.prepare(
            `DELETE FROM application_status_history
             WHERE application_kind = 'membership' AND application_id IN (${ph})`
          ).run(...ids);
          purgedDeclinedMembership = Number(
            db.prepare(`DELETE FROM membership_applications WHERE id IN (${ph})`).run(...ids).changes
          );
        }

        return {
          expiredOtps: Number(expiredOtps),
          expiredStaffMfa: Number(expiredStaffMfa),
          expiredMemberMfa: Number(expiredMemberMfa),
          expiredResetTokens: Number(expiredResetTokens),
          purgedStaffSessions: Number(purgedStaffSessions),
          purgedMemberSessions: Number(purgedMemberSessions),
          purgedLoginHistory: Number(purgedLoginHistory),
          purgedMemberLoginHistory: Number(purgedMemberLoginHistory),
          purgedIdempotencyKeys: Number(purgedIdempotencyKeys),
          purgedDeclinedMembership,
          purgedAttachmentFiles,
          purgedConversations,
          purgedConversationAttachmentFiles,
          conversationRetentionDays,
        };
      });

      for (const storedName of filesToUnlink) {
        try {
          const target = safeResolveInDir(appsFilesDir, storedName);
          if (fs.existsSync(target)) fs.rmSync(target, { force: true });
        } catch {
          // Ignore individual file removal errors
        }
      }
      for (const storedName of conversationFilesToUnlink) {
        try {
          const target = safeResolveInDir(portalFilesDir, storedName);
          if (fs.existsSync(target)) fs.rmSync(target, { force: true });
        } catch {
          // Ignore individual file removal errors
        }
      }

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'PRIVACY_RETENTION_ENFORCED',
        entityType: 'system',
        details: summary,
        ipAddress: req.clientIp,
        severity: 'security',
      });

      res.json({ executedAt: new Date().toISOString(), purged: summary });
    })
  );

  router.put(
    '/system-config',
    requirePermission('admin.system'),
    asyncHandler((req, res) => {
      const { key, value } = z.object({ key: z.string().min(2).max(80), value: z.string().max(400) }).parse(req.body);
      db.prepare(
        `INSERT INTO system_config (key, value, updated_by, updated_at) VALUES (?, ?, ?, datetime('now'))
         ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_by = excluded.updated_by, updated_at = datetime('now')`
      ).run(key, value, req.user!.id);

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'SYSTEM_CONFIG_UPDATED',
        entityType: 'system_config',
        entityId: key,
        details: { value },
        ipAddress: req.clientIp,
      });
      res.json({ success: true });
    })
  );

  return router;
}
