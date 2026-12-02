import crypto from 'node:crypto';
import { Router } from 'express';
import QRCode from 'qrcode';
import { z } from 'zod';
import { DEFAULT_STAFF_THEME_ID, STAFF_THEME_IDS } from '../../lib/staffThemes.ts';
import type { AppConfig } from '../config.ts';
import type { AppDb } from '../db/connection.ts';
import { withTransaction } from '../db/connection.ts';
import {
  createRateLimiter,
  extractClientIp,
  recordAuditLog,
  requireAuth,
} from '../middleware/auth.ts';
import { asyncHandler, HttpError } from '../middleware/errorHandler.ts';
import {
  disconnectSocketsByAccount,
  disconnectSocketsBySession,
} from '../realtime/wsHub.ts';
import {
  buildOtpAuthUri,
  decryptSensitive,
  encryptSensitive,
  generateBackupCodes,
  generateOpaqueToken,
  generateTotpSecret,
  hashPasswordAsync,
  hashToken,
  safeTimingEqualHex,
  verifyPasswordAsync,
  verifyTotpCode,
} from '../security/crypto.ts';
import {
  clearSessionCookie,
  setSessionCookie,
  STAFF_SESSION_COOKIE,
} from '../security/sessionCookies.ts';
import { getMessagingProviderStatus, sendEmail } from '../services/messagingService.ts';

// Precomputed dummy scrypt hash used to equalize login latency for unknown emails
const DUMMY_PASSWORD_HASH =
  'scrypt$00112233445566778899aabbccddeeff$' + '00'.repeat(64);

function parseUserAgentLabel(ua: string): string {
  if (!ua) return 'Unknown Client';
  if (ua.includes('Edg')) return 'Microsoft Edge';
  if (ua.includes('Chrome')) return 'Google Chrome';
  if (ua.includes('Firefox')) return 'Mozilla Firefox';
  if (ua.includes('Safari')) return 'Safari';
  if (ua.includes('Supertest') || ua.includes('node')) return 'API / Automated Client';
  return ua.slice(0, 48);
}

export function createAuthRouter(db: AppDb, config: AppConfig): Router {
  const router = Router();
  const authRateLimit = createRateLimiter(60_000, 30);

  const bootstrapSchema = z.object({
    fullName: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(180),
    employeeCode: z.string().trim().min(2).max(40).default('EMP-0001'),
    password: z.string().min(10).max(128),
    bootstrapPasscode: z.string().optional(),
    departmentId: z.number().int().positive().optional(),
  });

  const loginSchema = z.object({
    email: z.string().trim().email(),
    password: z.string().min(1),
  });

  const mfaVerifySchema = z.object({
    challengeToken: z.string().min(10),
    code: z.string().trim().min(6).max(16),
  });

  const changePasswordSchema = z.object({
    currentPassword: z.string().min(1),
    newPassword: z.string().min(10).max(128),
  });

  const recoveryRequestSchema = z.object({
    email: z.string().trim().email(),
  });

  const recoveryResetSchema = z.object({
    token: z.string().min(10),
    newPassword: z.string().min(10).max(128),
  });

  router.get(
    '/bootstrap-status',
    asyncHandler((req, res) => {
      const userCount = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
      const misDept = db.prepare("SELECT id FROM departments WHERE code = 'MIS'").get() as
        | { id: number }
        | undefined;

      res.json({
        needsInitialSetup: userCount === 0,
        requiresBootstrapPasscode: Boolean(config.adminBootstrapPasscode),
        totalUsers: userCount,
        defaultDepartmentId: misDept?.id ?? null,
      });
    })
  );

  router.post(
    '/bootstrap',
    authRateLimit,
    asyncHandler(async (req, res) => {
      const input = bootstrapSchema.parse(req.body);
      const ip = extractClientIp(req);

      if (config.adminBootstrapPasscode) {
        const provided = input.bootstrapPasscode || '';
        const a = Buffer.from(provided);
        const b = Buffer.from(config.adminBootstrapPasscode);
        if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
          throw new HttpError(403, 'Invalid bootstrap passcode.', 'INVALID_BOOTSTRAP_PASSCODE');
        }
      }

      const passwordHash = await hashPasswordAsync(input.password);

      const result = withTransaction(db, () => {
        const existingUsers = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
        const existingAdmin = (
          db
            .prepare(
              `SELECT COUNT(*) as c FROM users u
               JOIN roles r ON r.id = u.role_id
               WHERE r.code = 'sys_admin'`
            )
            .get() as { c: number }
        ).c;

        if (existingUsers > 0 || existingAdmin > 0) {
          throw new HttpError(
            409,
            'System Administrator has already been initialized. Please sign in.',
            'ALREADY_INITIALIZED'
          );
        }

        const adminRole = db.prepare("SELECT id FROM roles WHERE code = 'sys_admin'").get() as
          | { id: number }
          | undefined;
        if (!adminRole) {
          throw new HttpError(500, 'System Administrator role not seeded', 'ROLE_MISSING');
        }

        const misDept = db.prepare("SELECT id FROM departments WHERE code = 'MIS'").get() as
          | { id: number }
          | undefined;
        const deptId = input.departmentId ?? misDept?.id ?? null;

        const pos = deptId
          ? (db.prepare('SELECT id FROM positions WHERE department_id = ? ORDER BY level DESC LIMIT 1').get(deptId) as
              | { id: number }
              | undefined)
          : undefined;

        const info = db
          .prepare(
            `INSERT INTO users (employee_code, full_name, email, password_hash, role_id, primary_department_id, position_id, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, 'active')`
          )
          .run(
            input.employeeCode,
            input.fullName,
            input.email.toLowerCase(),
            passwordHash,
            adminRole.id,
            deptId,
            pos?.id ?? null
          );

        const userId = Number(info.lastInsertRowid);
        if (deptId) {
          db.prepare(
            `INSERT INTO user_department_assignments (user_id, department_id, position_id, assignment_type, start_date, assigned_by, notes)
             VALUES (?, ?, ?, 'primary', date('now'), ?, 'Initial System Administrator assignment')`
          ).run(userId, deptId, pos?.id ?? null, userId);
        }

        db.prepare('INSERT OR IGNORE INTO user_preferences (user_id) VALUES (?)').run(userId);

        // Subscribe initial admin to all channels
        const channels = db.prepare('SELECT id FROM channels').all() as Array<{ id: number }>;
        const addMember = db.prepare('INSERT OR IGNORE INTO channel_members (channel_id, user_id) VALUES (?, ?)');
        for (const ch of channels) {
          addMember.run(ch.id, userId);
        }

        const rawToken = generateOpaqueToken(32);
        const expiresAt = new Date(Date.now() + config.sessionTtlHours * 3600_000).toISOString();
        const ua = String(req.headers['user-agent'] || '');

        db.prepare(
          `INSERT INTO user_sessions (user_id, token_hash, device_label, ip_address, user_agent, mfa_verified, expires_at)
           VALUES (?, ?, ?, ?, ?, 1, ?)`
        ).run(userId, hashToken(rawToken), parseUserAgentLabel(ua), ip, ua.slice(0, 250), expiresAt);

        recordAuditLog(db, {
          actorId: userId,
          actorEmail: input.email.toLowerCase(),
          action: 'SYSTEM_BOOTSTRAP_ADMIN_CLAIMED',
          entityType: 'user',
          entityId: userId,
          details: { employeeCode: input.employeeCode },
          ipAddress: ip,
          severity: 'security',
        });

        return { token: rawToken, expiresAt, userId };
      });

      setSessionCookie(req, res, STAFF_SESSION_COOKIE, result.token, config.sessionTtlHours);
      res.status(201).json({
        token: result.token,
        expiresAt: result.expiresAt,
        message: 'Initial System Administrator account created and signed in.',
      });
    })
  );

  router.post(
    '/login',
    authRateLimit,
    asyncHandler(async (req, res) => {
      const { email, password } = loginSchema.parse(req.body);
      const normalizedEmail = email.toLowerCase();
      const ip = extractClientIp(req);
      const ua = String(req.headers['user-agent'] || '');

      const user = db
        .prepare(
          `SELECT id, employee_code, full_name, email, password_hash, status,
                  failed_login_attempts, locked_until, mfa_enabled
           FROM users WHERE email = ?`
        )
        .get(normalizedEmail) as
        | {
            id: number;
            employee_code: string;
            full_name: string;
            email: string;
            password_hash: string;
            status: string;
            failed_login_attempts: number;
            locked_until: string | null;
            mfa_enabled: number;
          }
        | undefined;

      const logAttempt = (userId: number | null, success: boolean, reason: string, mfaUsed = false) => {
        db.prepare(
          `INSERT INTO login_history (user_id, email_attempted, success, failure_reason, ip_address, user_agent, mfa_used)
           VALUES (?, ?, ?, ?, ?, ?, ?)`
        ).run(userId, normalizedEmail, success ? 1 : 0, reason, ip, ua.slice(0, 250), mfaUsed ? 1 : 0);
      };

      if (!user) {
        // Equalize verification time to mitigate account-enumeration timing side-channels
        await verifyPasswordAsync(password, DUMMY_PASSWORD_HASH);
        logAttempt(null, false, 'Account not found');
        recordAuditLog(db, {
          actorEmail: normalizedEmail,
          action: 'LOGIN_FAILED',
          entityType: 'auth',
          details: { reason: 'Unknown email' },
          ipAddress: ip,
          severity: 'warning',
        });
        throw new HttpError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
      }

      if (user.locked_until && new Date(user.locked_until).getTime() > Date.now()) {
        logAttempt(user.id, false, 'Account temporarily locked');
        throw new HttpError(
          423,
          'Account temporarily locked due to repeated failed login attempts. Try again later.',
          'ACCOUNT_LOCKED'
        );
      }

      const passwordValid = await verifyPasswordAsync(password, user.password_hash);
      if (!passwordValid) {
        const nextAttempts = user.failed_login_attempts + 1;
        const maxAttempts = 5;
        const lockedUntil =
          nextAttempts >= maxAttempts ? new Date(Date.now() + 15 * 60_000).toISOString() : null;

        db.prepare(
          `UPDATE users SET failed_login_attempts = ?, locked_until = ?, updated_at = datetime('now') WHERE id = ?`
        ).run(nextAttempts, lockedUntil, user.id);

        logAttempt(user.id, false, 'Incorrect password');
        recordAuditLog(db, {
          actorId: user.id,
          actorEmail: user.email,
          action: 'LOGIN_FAILED',
          entityType: 'user',
          entityId: user.id,
          details: { attempts: nextAttempts, locked: Boolean(lockedUntil) },
          ipAddress: ip,
          severity: 'security',
        });

        throw new HttpError(401, 'Invalid email or password.', 'INVALID_CREDENTIALS');
      }

      if (user.status !== 'active') {
        logAttempt(user.id, false, `Account status: ${user.status}`);
        recordAuditLog(db, {
          actorId: user.id,
          actorEmail: user.email,
          action: 'LOGIN_BLOCKED_INACTIVE',
          entityType: 'user',
          entityId: user.id,
          details: { status: user.status },
          ipAddress: ip,
          severity: 'security',
        });
        throw new HttpError(
          403,
          `Account is currently ${user.status}. Contact System Administration.`,
          'ACCOUNT_INACTIVE'
        );
      }

      // Password verified; reset failure counters
      db.prepare(
        `UPDATE users SET failed_login_attempts = 0, locked_until = NULL, updated_at = datetime('now') WHERE id = ?`
      ).run(user.id);

      if (user.mfa_enabled) {
        const challengeToken = generateOpaqueToken(24);
        const expiresAt = new Date(Date.now() + 5 * 60_000).toISOString();
        db.prepare(
          `INSERT INTO mfa_challenges (user_id, challenge_token_hash, expires_at) VALUES (?, ?, ?)`
        ).run(user.id, hashToken(challengeToken), expiresAt);

        res.json({
          mfaRequired: true,
          challengeToken,
          expiresAt,
        });
        return;
      }

      const rawToken = generateOpaqueToken(32);
      const expiresAt = new Date(Date.now() + config.sessionTtlHours * 3600_000).toISOString();
      db.prepare(
        `INSERT INTO user_sessions (user_id, token_hash, device_label, ip_address, user_agent, mfa_verified, expires_at)
         VALUES (?, ?, ?, ?, ?, 1, ?)`
      ).run(user.id, hashToken(rawToken), parseUserAgentLabel(ua), ip, ua.slice(0, 250), expiresAt);

      db.prepare(`UPDATE users SET last_login_at = datetime('now') WHERE id = ?`).run(user.id);
      logAttempt(user.id, true, '', false);
      recordAuditLog(db, {
        actorId: user.id,
        actorEmail: user.email,
        action: 'LOGIN_SUCCESS',
        entityType: 'user',
        entityId: user.id,
        ipAddress: ip,
        severity: 'info',
      });

      setSessionCookie(req, res, STAFF_SESSION_COOKIE, rawToken, config.sessionTtlHours);
      res.json({
        mfaRequired: false,
        token: rawToken,
        expiresAt,
      });
    })
  );

  router.post(
    '/mfa/verify',
    authRateLimit,
    asyncHandler((req, res) => {
      const { challengeToken, code } = mfaVerifySchema.parse(req.body);
      const ip = extractClientIp(req);
      const ua = String(req.headers['user-agent'] || '');

      const challenge = db
        .prepare(
          `SELECT c.id as challenge_id, c.user_id, c.expires_at, c.consumed_at,
                  c.attempts, c.max_attempts,
                  u.email, u.mfa_secret_enc, u.mfa_backup_codes_hash, u.status
           FROM mfa_challenges c
           JOIN users u ON u.id = c.user_id
           WHERE c.challenge_token_hash = ?`
        )
        .get(hashToken(challengeToken)) as
        | {
            challenge_id: number;
            user_id: number;
            expires_at: string;
            consumed_at: string | null;
            attempts: number;
            max_attempts: number;
            email: string;
            mfa_secret_enc: string | null;
            mfa_backup_codes_hash: string | null;
            status: string;
          }
        | undefined;

      if (!challenge || challenge.consumed_at || new Date(challenge.expires_at).getTime() <= Date.now()) {
        throw new HttpError(401, 'MFA challenge expired or invalid.', 'MFA_CHALLENGE_INVALID');
      }

      if (challenge.attempts >= challenge.max_attempts) {
        db.prepare(`UPDATE mfa_challenges SET consumed_at = datetime('now') WHERE id = ?`).run(
          challenge.challenge_id
        );
        throw new HttpError(429, 'Too many MFA verification attempts. Please sign in again.', 'MFA_MAX_ATTEMPTS');
      }

      if (challenge.status !== 'active' || !challenge.mfa_secret_enc) {
        throw new HttpError(403, 'MFA verification unavailable for this account.', 'MFA_UNAVAILABLE');
      }

      const secret = decryptSensitive(challenge.mfa_secret_enc, config.mfaEncryptionKey);
      let verified = verifyTotpCode(secret, code);
      let usedBackupCode = false;

      if (!verified && challenge.mfa_backup_codes_hash) {
        const storedHashes = JSON.parse(challenge.mfa_backup_codes_hash) as string[];
        const candidateHash = hashToken(code.toUpperCase());
        const idx = storedHashes.findIndex((h) => safeTimingEqualHex(h, candidateHash));
        if (idx !== -1) {
          verified = true;
          usedBackupCode = true;
          storedHashes.splice(idx, 1);
          db.prepare('UPDATE users SET mfa_backup_codes_hash = ? WHERE id = ?').run(
            JSON.stringify(storedHashes),
            challenge.user_id
          );
        }
      }

      if (!verified) {
        const nextAttempts = challenge.attempts + 1;
        if (nextAttempts >= challenge.max_attempts) {
          db.prepare(`UPDATE mfa_challenges SET attempts = ?, consumed_at = datetime('now') WHERE id = ?`).run(
            nextAttempts,
            challenge.challenge_id
          );
        } else {
          db.prepare(`UPDATE mfa_challenges SET attempts = ? WHERE id = ?`).run(
            nextAttempts,
            challenge.challenge_id
          );
        }

        db.prepare(
          `INSERT INTO login_history (user_id, email_attempted, success, failure_reason, ip_address, user_agent, mfa_used)
           VALUES (?, ?, 0, 'Invalid MFA code', ?, ?, 1)`
        ).run(challenge.user_id, challenge.email, ip, ua.slice(0, 250));

        recordAuditLog(db, {
          actorId: challenge.user_id,
          actorEmail: challenge.email,
          action: 'MFA_VERIFICATION_FAILED',
          entityType: 'user',
          entityId: challenge.user_id,
          details: { attempts: nextAttempts },
          ipAddress: ip,
          severity: 'security',
        });

        throw new HttpError(401, 'Invalid authenticator or backup code.', 'INVALID_MFA_CODE');
      }

      const rawToken = generateOpaqueToken(32);
      const expiresAt = new Date(Date.now() + config.sessionTtlHours * 3600_000).toISOString();

      withTransaction(db, () => {
        db.prepare(`UPDATE mfa_challenges SET consumed_at = datetime('now') WHERE id = ?`).run(
          challenge.challenge_id
        );
        db.prepare(
          `INSERT INTO user_sessions (user_id, token_hash, device_label, ip_address, user_agent, mfa_verified, expires_at)
           VALUES (?, ?, ?, ?, ?, 1, ?)`
        ).run(challenge.user_id, hashToken(rawToken), parseUserAgentLabel(ua), ip, ua.slice(0, 250), expiresAt);
        db.prepare(`UPDATE users SET last_login_at = datetime('now') WHERE id = ?`).run(challenge.user_id);
        db.prepare(
          `INSERT INTO login_history (user_id, email_attempted, success, failure_reason, ip_address, user_agent, mfa_used)
           VALUES (?, ?, 1, '', ?, ?, 1)`
        ).run(challenge.user_id, challenge.email, ip, ua.slice(0, 250));
      });

      recordAuditLog(db, {
        actorId: challenge.user_id,
        actorEmail: challenge.email,
        action: 'MFA_LOGIN_SUCCESS',
        entityType: 'user',
        entityId: challenge.user_id,
        details: { usedBackupCode },
        ipAddress: ip,
        severity: 'info',
      });

      setSessionCookie(req, res, STAFF_SESSION_COOKIE, rawToken, config.sessionTtlHours);
      res.json({ token: rawToken, expiresAt });
    })
  );

  router.post(
    '/recovery/request',
    authRateLimit,
    asyncHandler(async (req, res) => {
      const { email } = recoveryRequestSchema.parse(req.body);
      const ip = extractClientIp(req);
      const user = db.prepare('SELECT id, full_name, email, status FROM users WHERE email = ?').get(email.toLowerCase()) as
        | { id: number; full_name: string; email: string; status: string }
        | undefined;

      const emailProvider = getMessagingProviderStatus().email;
      let dispatched = false;

      if (user && user.status === 'active') {
        const rawToken = generateOpaqueToken(24);
        const expiresAt = new Date(Date.now() + 30 * 60_000).toISOString();
        db.prepare(
          `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)`
        ).run(user.id, hashToken(rawToken), expiresAt);

        if (emailProvider.configured) {
          const emailRes = await sendEmail({
            to: user.email,
            subject: 'QPSTEMPC LINK — Staff Password Recovery Token',
            text: `Hello ${user.full_name},\n\nA password recovery request was submitted for your QPSTEMPC LINK staff account.\n\nOne-Time Recovery Token: ${rawToken}\nExpires: ${expiresAt} (30 minutes)\n\nEnter this token on the QPSTEMPC LINK password recovery screen to set a new password. Never share this token with anyone.\n\nIf you did not request a password reset, contact MIS / System Administration immediately.`,
          });
          dispatched = emailRes.ok;
        }

        recordAuditLog(db, {
          actorId: user.id,
          actorEmail: user.email,
          action: 'PASSWORD_RECOVERY_REQUESTED',
          entityType: 'user',
          entityId: user.id,
          details: {
            emailProvider: emailProvider.provider,
            emailDispatched: dispatched,
          },
          ipAddress: ip,
          severity: 'security',
        });
      }

      // Uniform anti-enumeration response regardless of whether the email matched an active account
      res.json({
        accepted: true,
        smtpConfigured: emailProvider.configured,
        emailConfigured: emailProvider.configured,
        emailProvider: emailProvider.provider,
        message: emailProvider.configured
          ? 'If an active staff account matches that email address, a one-time recovery token has been sent via the configured email service.'
          : 'Recovery request logged. Outbound email dispatch is not enabled in this deployment; contact your System Administrator to issue a one-time recovery token.',
      });
    })
  );

  router.post(
    '/recovery/reset',
    authRateLimit,
    asyncHandler(async (req, res) => {
      const { token, newPassword } = recoveryResetSchema.parse(req.body);
      const ip = extractClientIp(req);

      const record = db
        .prepare(
          `SELECT r.id, r.user_id, r.expires_at, r.used_at, u.email
           FROM password_reset_tokens r
           JOIN users u ON u.id = r.user_id
           WHERE r.token_hash = ?`
        )
        .get(hashToken(token)) as
        | { id: number; user_id: number; expires_at: string; used_at: string | null; email: string }
        | undefined;

      if (!record || record.used_at || new Date(record.expires_at).getTime() <= Date.now()) {
        throw new HttpError(400, 'Recovery token is invalid or expired.', 'INVALID_RESET_TOKEN');
      }

      const nextHash = await hashPasswordAsync(newPassword);

      withTransaction(db, () => {
        db.prepare(
          `UPDATE users SET password_hash = ?, must_change_password = 0, failed_login_attempts = 0, locked_until = NULL, updated_at = datetime('now') WHERE id = ?`
        ).run(nextHash, record.user_id);
        db.prepare(`UPDATE password_reset_tokens SET used_at = datetime('now') WHERE id = ?`).run(record.id);
        db.prepare(`UPDATE user_sessions SET revoked_at = datetime('now') WHERE user_id = ? AND revoked_at IS NULL`).run(
          record.user_id
        );
      });

      disconnectSocketsByAccount('staff', record.user_id);

      recordAuditLog(db, {
        actorId: record.user_id,
        actorEmail: record.email,
        action: 'PASSWORD_RESET_COMPLETED',
        entityType: 'user',
        entityId: record.user_id,
        ipAddress: ip,
        severity: 'security',
      });

      res.json({ success: true, message: 'Password updated. All prior sessions have been signed out.' });
    })
  );

  // Authenticated routes
  router.use(requireAuth(db));

  router.get(
    '/me',
    asyncHandler((req, res) => {
      const u = req.user!;
      const profile = db
        .prepare(
          `SELECT phone, office_location, last_login_at, created_at FROM users WHERE id = ?`
        )
        .get(u.id) as { phone: string; office_location: string; last_login_at: string | null; created_at: string };

      const rawPrefs = db.prepare('SELECT * FROM user_preferences WHERE user_id = ?').get(u.id) as
        | {
            email_notifications: number;
            in_app_notifications: number;
            digest_frequency: string;
            compact_tables: number;
            theme?: string;
          }
        | undefined;

      const prefs = {
        email_notifications: rawPrefs?.email_notifications ?? 1,
        in_app_notifications: rawPrefs?.in_app_notifications ?? 1,
        digest_frequency: rawPrefs?.digest_frequency ?? 'daily',
        compact_tables: rawPrefs?.compact_tables ?? 0,
        theme: rawPrefs?.theme ?? DEFAULT_STAFF_THEME_ID,
      };

      res.json({
        user: {
          id: u.id,
          employeeCode: u.employeeCode,
          fullName: u.fullName,
          email: u.email,
          roleId: u.roleId,
          roleCode: u.roleCode,
          roleName: u.roleName,
          primaryDepartmentId: u.primaryDepartmentId,
          departmentName: u.departmentName,
          departmentCode: u.departmentCode,
          positionId: u.positionId,
          positionTitle: u.positionTitle,
          status: u.status,
          mustChangePassword: u.mustChangePassword,
          mfaEnabled: u.mfaEnabled,
          permissions: Array.from(u.permissions),
          phone: profile.phone,
          officeLocation: profile.office_location,
          lastLoginAt: profile.last_login_at,
          createdAt: profile.created_at,
        },
        preferences: prefs,
      });
    })
  );

  router.patch(
    '/me/profile',
    asyncHandler((req, res) => {
      const schema = z.object({
        fullName: z.string().trim().min(2).max(120).optional(),
        phone: z.string().trim().max(40).optional(),
        officeLocation: z.string().trim().max(100).optional(),
      });
      const input = schema.parse(req.body);
      const u = req.user!;

      db.prepare(
        `UPDATE users
         SET full_name = COALESCE(?, full_name),
             phone = COALESCE(?, phone),
             office_location = COALESCE(?, office_location),
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(input.fullName ?? null, input.phone ?? null, input.officeLocation ?? null, u.id);

      recordAuditLog(db, {
        actorId: u.id,
        actorEmail: u.email,
        action: 'PROFILE_UPDATED',
        entityType: 'user',
        entityId: u.id,
        ipAddress: req.clientIp,
      });

      res.json({ success: true });
    })
  );

  router.post(
    '/change-password',
    asyncHandler(async (req, res) => {
      const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);
      const u = req.user!;

      const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(u.id) as {
        password_hash: string;
      };
      if (!(await verifyPasswordAsync(currentPassword, row.password_hash))) {
        throw new HttpError(400, 'Current password is incorrect.', 'INVALID_CURRENT_PASSWORD');
      }

      const nextHash = await hashPasswordAsync(newPassword);
      withTransaction(db, () => {
        db.prepare(
          `UPDATE users SET password_hash = ?, must_change_password = 0, updated_at = datetime('now') WHERE id = ?`
        ).run(nextHash, u.id);
        // Revoke all other active sessions so stolen tokens cannot survive password rotation
        db.prepare(
          `UPDATE user_sessions SET revoked_at = datetime('now') WHERE user_id = ? AND id != ? AND revoked_at IS NULL`
        ).run(u.id, u.sessionId);
      });

      disconnectSocketsByAccount('staff', u.id, u.sessionId);

      recordAuditLog(db, {
        actorId: u.id,
        actorEmail: u.email,
        action: 'PASSWORD_CHANGED',
        entityType: 'user',
        entityId: u.id,
        details: { otherSessionsRevoked: true },
        ipAddress: req.clientIp,
        severity: 'security',
      });

      res.json({ success: true, message: 'Password updated and other sessions signed out.' });
    })
  );

  router.post(
    '/mfa/setup',
    asyncHandler(async (req, res) => {
      const u = req.user!;
      if (u.mfaEnabled) {
        const body = z.object({ currentPassword: z.string().min(1) }).safeParse(req.body || {});
        if (!body.success) {
          throw new HttpError(
            400,
            'Current password is required to rotate an active MFA secret.',
            'CURRENT_PASSWORD_REQUIRED'
          );
        }
        const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(u.id) as {
          password_hash: string;
        };
        if (!(await verifyPasswordAsync(body.data.currentPassword, row.password_hash))) {
          throw new HttpError(400, 'Current password is incorrect.', 'INVALID_PASSWORD');
        }
      }

      const secret = generateTotpSecret();
      const otpauthUri = buildOtpAuthUri(u.email, secret);
      const qrDataUrl = await QRCode.toDataURL(otpauthUri);
      const encryptedSecret = encryptSensitive(secret, config.mfaEncryptionKey);

      // Store in mfa_pending_secret_enc so active MFA secret is never overwritten until verified
      db.prepare('UPDATE users SET mfa_pending_secret_enc = ? WHERE id = ?').run(encryptedSecret, u.id);

      res.json({
        secret,
        otpauthUri,
        qrDataUrl,
      });
    })
  );

  router.post(
    '/mfa/enable',
    asyncHandler((req, res) => {
      const { code } = z.object({ code: z.string().trim().length(6) }).parse(req.body);
      const u = req.user!;

      const row = db
        .prepare('SELECT mfa_pending_secret_enc, mfa_secret_enc FROM users WHERE id = ?')
        .get(u.id) as {
        mfa_pending_secret_enc: string | null;
        mfa_secret_enc: string | null;
      };
      const candidateEnc = row.mfa_pending_secret_enc || (!u.mfaEnabled ? row.mfa_secret_enc : null);
      if (!candidateEnc) {
        throw new HttpError(400, 'Run MFA setup before enabling.', 'MFA_NOT_INITIALIZED');
      }

      const secret = decryptSensitive(candidateEnc, config.mfaEncryptionKey);
      if (!verifyTotpCode(secret, code)) {
        throw new HttpError(400, 'Verification code did not match. Ensure device clock is synced.', 'INVALID_TOTP');
      }

      const backupCodes = generateBackupCodes(8);
      const backupHashes = backupCodes.map((c) => hashToken(c));

      db.prepare(
        `UPDATE users
         SET mfa_enabled = 1,
             mfa_secret_enc = ?,
             mfa_pending_secret_enc = NULL,
             mfa_backup_codes_hash = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(candidateEnc, JSON.stringify(backupHashes), u.id);

      recordAuditLog(db, {
        actorId: u.id,
        actorEmail: u.email,
        action: 'MFA_ENABLED',
        entityType: 'user',
        entityId: u.id,
        ipAddress: req.clientIp,
        severity: 'security',
      });

      res.json({ enabled: true, backupCodes });
    })
  );

  router.post(
    '/mfa/disable',
    asyncHandler(async (req, res) => {
      const { password } = z.object({ password: z.string().min(1) }).parse(req.body);
      const u = req.user!;
      const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(u.id) as {
        password_hash: string;
      };
      if (!(await verifyPasswordAsync(password, row.password_hash))) {
        throw new HttpError(400, 'Password verification failed.', 'INVALID_PASSWORD');
      }

      db.prepare(
        `UPDATE users
         SET mfa_enabled = 0,
             mfa_secret_enc = NULL,
             mfa_pending_secret_enc = NULL,
             mfa_backup_codes_hash = NULL,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(u.id);

      recordAuditLog(db, {
        actorId: u.id,
        actorEmail: u.email,
        action: 'MFA_DISABLED',
        entityType: 'user',
        entityId: u.id,
        ipAddress: req.clientIp,
        severity: 'security',
      });

      res.json({ enabled: false });
    })
  );

  router.post(
    '/logout',
    asyncHandler((req, res) => {
      const u = req.user!;
      db.prepare(`UPDATE user_sessions SET revoked_at = datetime('now') WHERE id = ?`).run(u.sessionId);
      disconnectSocketsBySession('staff', u.id, u.sessionId);
      recordAuditLog(db, {
        actorId: u.id,
        actorEmail: u.email,
        action: 'LOGOUT',
        entityType: 'session',
        entityId: u.sessionId,
        ipAddress: req.clientIp,
      });
      clearSessionCookie(req, res, STAFF_SESSION_COOKIE);
      res.json({ success: true });
    })
  );

  router.get(
    '/sessions',
    asyncHandler((req, res) => {
      const u = req.user!;
      const sessions = db
        .prepare(
          `SELECT id, device_label, ip_address, mfa_verified, expires_at, revoked_at, last_active_at, created_at
           FROM user_sessions
           WHERE user_id = ? AND revoked_at IS NULL
           ORDER BY last_active_at DESC`
        )
        .all(u.id) as Array<Record<string, unknown>>;

      res.json({
        sessions: sessions.map((s) => ({ ...s, isCurrent: s.id === u.sessionId })),
      });
    })
  );

  router.delete(
    '/sessions/:id',
    asyncHandler((req, res) => {
      const u = req.user!;
      const sessionId = Number(req.params.id);
      const info = db
        .prepare(`UPDATE user_sessions SET revoked_at = datetime('now') WHERE id = ? AND user_id = ? AND revoked_at IS NULL`)
        .run(sessionId, u.id);

      if (info.changes === 0) {
        throw new HttpError(404, 'Active session not found.', 'NOT_FOUND');
      }
      disconnectSocketsBySession('staff', u.id, sessionId);
      recordAuditLog(db, {
        actorId: u.id,
        actorEmail: u.email,
        action: 'SESSION_REVOKED',
        entityType: 'session',
        entityId: sessionId,
        ipAddress: req.clientIp,
        severity: 'security',
      });
      res.json({ success: true });
    })
  );

  router.get(
    '/login-history',
    asyncHandler((req, res) => {
      const rows = db
        .prepare(
          `SELECT id, email_attempted, success, failure_reason, ip_address, user_agent, mfa_used, created_at
           FROM login_history
           WHERE user_id = ?
           ORDER BY created_at DESC LIMIT 30`
        )
        .all(req.user!.id);
      res.json({ history: rows });
    })
  );

  router.put(
    '/preferences',
    asyncHandler((req, res) => {
      const schema = z.object({
        emailNotifications: z.boolean().optional(),
        inAppNotifications: z.boolean().optional(),
        digestFrequency: z.enum(['immediate', 'daily', 'weekly']).optional(),
        compactTables: z.boolean().optional(),
        theme: z.enum(STAFF_THEME_IDS).optional(),
      });
      const input = schema.parse(req.body);
      const u = req.user!;

      const existing = db.prepare('SELECT * FROM user_preferences WHERE user_id = ?').get(u.id) as
        | {
            email_notifications: number;
            in_app_notifications: number;
            digest_frequency: string;
            compact_tables: number;
            theme?: string;
          }
        | undefined;

      const nextEmail =
        input.emailNotifications === undefined
          ? (existing?.email_notifications ?? 1)
          : input.emailNotifications
            ? 1
            : 0;
      const nextInApp =
        input.inAppNotifications === undefined
          ? (existing?.in_app_notifications ?? 1)
          : input.inAppNotifications
            ? 1
            : 0;
      const nextDigest = input.digestFrequency ?? existing?.digest_frequency ?? 'daily';
      const nextCompact =
        input.compactTables === undefined
          ? (existing?.compact_tables ?? 0)
          : input.compactTables
            ? 1
            : 0;
      const nextTheme = input.theme ?? existing?.theme ?? DEFAULT_STAFF_THEME_ID;

      db.prepare(
        `INSERT INTO user_preferences (user_id, email_notifications, in_app_notifications, digest_frequency, compact_tables, theme)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(user_id) DO UPDATE SET
           email_notifications = excluded.email_notifications,
           in_app_notifications = excluded.in_app_notifications,
           digest_frequency = excluded.digest_frequency,
           compact_tables = excluded.compact_tables,
           theme = excluded.theme,
           updated_at = datetime('now')`
      ).run(u.id, nextEmail, nextInApp, nextDigest, nextCompact, nextTheme);

      res.json({
        success: true,
        preferences: {
          email_notifications: nextEmail,
          in_app_notifications: nextInApp,
          digest_frequency: nextDigest,
          compact_tables: nextCompact,
          theme: nextTheme,
        },
      });
    })
  );

  router.get(
    '/navigation-state',
    asyncHandler((req, res) => {
      const u = req.user!;
      const favorites = db
        .prepare('SELECT route_path, label, created_at FROM user_favorites WHERE user_id = ? ORDER BY created_at DESC')
        .all(u.id);
      const recent = db
        .prepare(
          `SELECT route_path, label, MAX(visited_at) as visited_at
           FROM user_recent_pages
           WHERE user_id = ?
           GROUP BY route_path, label
           ORDER BY visited_at DESC LIMIT 8`
        )
        .all(u.id);
      res.json({ favorites, recent });
    })
  );

  router.post(
    '/favorites',
    asyncHandler((req, res) => {
      const { routePath, label } = z
        .object({ routePath: z.string().min(1).max(120), label: z.string().min(1).max(80) })
        .parse(req.body);
      const u = req.user!;
      const existing = db
        .prepare('SELECT 1 FROM user_favorites WHERE user_id = ? AND route_path = ?')
        .get(u.id, routePath);
      if (existing) {
        db.prepare('DELETE FROM user_favorites WHERE user_id = ? AND route_path = ?').run(u.id, routePath);
        res.json({ favorited: false });
      } else {
        db.prepare('INSERT INTO user_favorites (user_id, route_path, label) VALUES (?, ?, ?)').run(
          u.id,
          routePath,
          label
        );
        res.json({ favorited: true });
      }
    })
  );

  router.post(
    '/recent-pages',
    asyncHandler((req, res) => {
      const { routePath, label } = z
        .object({ routePath: z.string().min(1).max(120), label: z.string().min(1).max(80) })
        .parse(req.body);
      db.prepare('INSERT INTO user_recent_pages (user_id, route_path, label) VALUES (?, ?, ?)').run(
        req.user!.id,
        routePath,
        label
      );
      res.json({ recorded: true });
    })
  );

  return router;
}
