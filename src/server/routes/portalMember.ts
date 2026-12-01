import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import QRCode from 'qrcode';
import { jsPDF } from 'jspdf';
import { z } from 'zod';
import {
  buildAutoSubject,
  formatOpeningMessageWithIntake,
  getSubcategoryBySlug,
  isFieldVisible,
} from '../../lib/inquirySubcategories.ts';
import type { AppConfig } from '../config.ts';
import type { AppDb } from '../db/connection.ts';
import { withTransaction } from '../db/connection.ts';
import { createNotification, extractClientIp, generateSequentialCode, recordAuditLog } from '../middleware/auth.ts';
import { asyncHandler } from '../middleware/errorHandler.ts';
import {
  ALLOWED_REACTION_EMOJIS,
  createMemberNotification,
  enrichMessagesWithQuotesAndReactions,
  evaluateBusinessHours,
  getEffectiveMemberStorageQuotaBytes,
  getEffectiveOpenTicketLimits,
  getOpenMemberConversations,
  getPortalSettings,
  recordMemberAccountHistory,
  recordMemberLoginEvent,
  requireMemberAuth,
  validatePortalAttachmentFile,
  type MemberAccountStatus,
  type PortalSettingsMap,
} from '../middleware/memberAuth.ts';
import {
  broadcastConversationUpdate,
  disconnectSocketsByAccount,
  disconnectSocketsBySession,
} from '../realtime/wsHub.ts';
import {
  buildOtpAuthUri,
  decryptSensitive,
  encryptSensitive,
  generateBackupCodes,
  generateTotpSecret,
  hashPasswordAsync,
  hashToken,
  safeResolveInDir,
  verifyPasswordAsync,
  verifyTotpCode,
} from '../security/crypto.ts';

function containsProhibitedFinancialCredential(text: string): boolean {
  const lower = text.toLowerCase();
  if (/(atm\s*pin|cvv|cvc|otp\s*code|online\s*banking\s*password)/i.test(lower)) {
    return true;
  }
  return false;
}

function checkOpenTicketLimitViolation(
  db: AppDb,
  member: { id: number; accountStatus: MemberAccountStatus },
  departmentId: number,
  settings: PortalSettingsMap,
  excludeConversationId?: number
) {
  const limits = getEffectiveOpenTicketLimits(member, settings);
  const openConversations = getOpenMemberConversations(db, member.id, excludeConversationId);
  const deptOpen = openConversations.filter((c) => c.assigned_department_id === departmentId);

  if (limits.maxPerDepartment > 0 && deptOpen.length >= limits.maxPerDepartment) {
    const first = deptOpen[0];
    const message = limits.isUnverifiedCap
      ? `Unverified accounts are limited to ${limits.maxTotal} active inquiry at a time. Please continue your existing conversation (${first.conversation_code}) or complete membership verification.`
      : limits.maxPerDepartment === 1
        ? `You already have an unresolved inquiry with ${first.department_name} (${first.conversation_code}). Please continue that conversation or wait until it is resolved before opening another.`
        : `You have reached the limit of ${limits.maxPerDepartment} unresolved inquiries with ${first.department_name}. Please continue or resolve an existing inquiry first.`;
    return {
      status: 409 as const,
      code: 'OPEN_TICKET_LIMIT_PER_DEPARTMENT' as const,
      error: message,
      limit: limits.maxPerDepartment,
      currentOpenCount: deptOpen.length,
      activeConversation: first,
      activeConversations: deptOpen,
    };
  }

  if (limits.maxTotal > 0 && openConversations.length >= limits.maxTotal) {
    const first = openConversations[0];
    const message = limits.isUnverifiedCap
      ? `Unverified accounts are limited to ${limits.maxTotal} active inquiry at a time. Please continue your existing conversation (${first.conversation_code}) or complete membership verification to unlock full cooperative messaging.`
      : `You currently have ${openConversations.length} unresolved inquiries (maximum ${limits.maxTotal} allowed at a time). Please continue or resolve an existing conversation before opening a new one.`;
    return {
      status: 409 as const,
      code: 'OPEN_TICKET_LIMIT_TOTAL' as const,
      error: message,
      limit: limits.maxTotal,
      currentOpenCount: openConversations.length,
      activeConversation: first,
      activeConversations: openConversations,
    };
  }

  return null;
}

function maybeSendAwayNotice(
  db: AppDb,
  convId: number,
  settings: PortalSettingsMap,
  memberId: number,
  departmentId: number,
  assignedEmployeeId: number | null
) {
  const status = evaluateBusinessHours(settings);
  if (!status.enabled || status.isOpen) return null;

  const row = db
    .prepare('SELECT last_away_notice_at FROM member_conversations WHERE id = ?')
    .get(convId) as { last_away_notice_at: string | null } | undefined;

  if (row?.last_away_notice_at) {
    const normalized = row.last_away_notice_at.includes('T')
      ? row.last_away_notice_at
      : `${row.last_away_notice_at.replace(' ', 'T')}Z`;
    const elapsedMs = Date.now() - new Date(normalized).getTime();
    if (!Number.isNaN(elapsedMs) && elapsedMs < 12 * 60 * 60 * 1000) {
      return null;
    }
  }

  const ins = db
    .prepare(
      `INSERT INTO member_conversation_messages
       (conversation_id, sender_type, visibility, body)
       VALUES (?, 'system', 'public', ?)`
    )
    .run(convId, status.awayMessage);

  db.prepare(`UPDATE member_conversations SET last_away_notice_at = datetime('now') WHERE id = ?`).run(convId);

  const awayMsg = {
    id: Number(ins.lastInsertRowid),
    conversation_id: convId,
    sender_type: 'system',
    sender_name: 'QPSTEMPC LINK',
    visibility: 'public',
    body: status.awayMessage,
    created_at: new Date().toISOString(),
  };

  broadcastConversationUpdate({
    memberId,
    departmentId,
    assignedEmployeeId,
    type: 'message:created',
    conversationId: convId,
    visibility: 'public',
    payload: { message: awayMsg },
  });

  return awayMsg;
}

export function createPortalMemberRouter(db: AppDb, config: AppConfig): Router {
  const router = Router();
  router.use(requireMemberAuth(db));

  const tempDir = path.join(config.storageRoot, '_tmp_portal');
  const portalFilesDir = path.join(config.storageRoot, 'portal');
  for (const dir of [tempDir, portalFilesDir]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const upload = multer({
    dest: tempDir,
    limits: { fileSize: config.maxUploadBytes },
  });

  /* ---------------------------- MEMBER DASHBOARD ---------------------------- */

  router.get(
    '/dashboard',
    asyncHandler((req, res) => {
      const m = req.member!;
      const settings = getPortalSettings(db);

      const conversations = db
        .prepare(
          `SELECT c.*, cat.name as category_name, cat.slug as category_slug,
                  d.name as department_name, u.full_name as assigned_employee_name,
                  (SELECT COUNT(*) FROM member_conversation_messages msg
                   WHERE msg.conversation_id = c.id
                     AND msg.visibility = 'public'
                     AND msg.sender_type = 'staff'
                     AND (c.last_member_read_at IS NULL OR msg.created_at > c.last_member_read_at)
                  ) as unread_count,
                  (SELECT body FROM member_conversation_messages msg
                   WHERE msg.conversation_id = c.id AND msg.visibility = 'public'
                   ORDER BY msg.id DESC LIMIT 1) as last_message_preview
           FROM member_conversations c
           JOIN portal_inquiry_categories cat ON cat.id = c.category_id
           JOIN departments d ON d.id = c.assigned_department_id
           LEFT JOIN users u ON u.id = c.assigned_employee_id
           WHERE c.member_id = ?
           ORDER BY c.last_activity_at DESC`
        )
        .all(m.id) as Array<Record<string, unknown>>;

      const activeConversations = conversations.filter(
        (c) => !['resolved', 'closed'].includes(String(c.status))
      );
      const unreadReplies = conversations.reduce((sum, c) => sum + Number(c.unread_count || 0), 0);

      const unreadNotifications = (
        db
          .prepare('SELECT COUNT(*) as c FROM member_notifications WHERE member_id = ? AND is_read = 0')
          .get(m.id) as { c: number }
      ).c;

      const notifications = db
        .prepare(
          `SELECT id, title, body, category, link_path, is_read, created_at
           FROM member_notifications
           WHERE member_id = ?
           ORDER BY created_at DESC LIMIT 6`
        )
        .all(m.id);

      const announcements = db
        .prepare(
          `SELECT id, title, summary, body, audience, priority, is_pinned, published_at
           FROM portal_announcements
           WHERE approval_status = 'published'
             ${m.accountStatus === 'verified_member' ? '' : "AND audience = 'all'"}
             AND (expires_at IS NULL OR expires_at > datetime('now'))
           ORDER BY is_pinned DESC, published_at DESC
           LIMIT 4`
        )
        .all();

      const faqs = db
        .prepare(
          `SELECT id, slug, title, category, summary
           FROM portal_help_articles
           WHERE approval_status = 'published' AND is_public = 1
           ORDER BY sort_order ASC, id ASC
           LIMIT 5`
        )
        .all();

      const pendingComakerCount = (
        db
          .prepare(
            `SELECT COUNT(*) as c
             FROM loan_application_comakers c
             JOIN member_service_applications a ON a.id = c.application_id
             WHERE c.comaker_member_id = ?
               AND c.status = 'pending'
               AND a.status NOT IN ('cancelled', 'declined', 'released')`
          )
          .get(m.id) as { c: number }
      ).c;

      const activeApplicationCount = (
        db
          .prepare(
            `SELECT COUNT(*) as c
             FROM member_service_applications
             WHERE member_id = ?
               AND status NOT IN ('released', 'declined', 'cancelled')`
          )
          .get(m.id) as { c: number }
      ).c;

      const benefitApplications = db
        .prepare(
          `SELECT service_type, status, COUNT(*) as total
           FROM member_service_applications
           WHERE member_id = ?
           GROUP BY service_type, status
           ORDER BY service_type, status`
        )
        .all(m.id) as Array<{ service_type: string; status: string; total: number }>;
      const latestRemittance = db
        .prepare(
          `SELECT reference_number, net_amount, gross_amount, remittance_channel, created_at
           FROM remittance_confirmations
           WHERE member_id = ?
           ORDER BY created_at DESC
           LIMIT 1`
        )
        .get(m.id) as
        | { reference_number: string; net_amount: number; gross_amount: number; remittance_channel: string; created_at: string }
        | undefined;

      const effectiveQuotaBytes = getEffectiveMemberStorageQuotaBytes(m, settings);
      const effectiveLimits = getEffectiveOpenTicketLimits(m, settings);

      res.json({
        member: m,
        metrics: {
          activeConversationCount: activeConversations.length,
          totalConversationCount: conversations.length,
          unreadReplies,
          unreadNotifications,
          pendingComakerCount,
          activeApplicationCount,
        },
        activeConversations: activeConversations.slice(0, 5),
        recentConversations: conversations.slice(0, 5),
        notifications,
        announcements,
        faqs,
        benefitSnapshot: {
          membershipStatus: m.accountStatus,
          applicationSummary: benefitApplications,
          latestRemittance: latestRemittance || null,
          activeApplicationCount,
        },
        policy: {
          maxAttachmentMb: settings.maxAttachmentMb,
          allowedExtensions: settings.allowedExtensions,
          storageUsedBytes: m.storageUsedBytes,
          storageQuotaBytes: effectiveQuotaBytes,
          maxOpenConversationsPerDept: effectiveLimits.maxPerDepartment,
          maxOpenConversationsTotal: effectiveLimits.maxTotal,
          isUnverifiedCap: effectiveLimits.isUnverifiedCap,
        },
        officeHours: evaluateBusinessHours(settings),
      });
    })
  );

  /* ------------------------- PROFILE & VERIFICATION ------------------------- */

  router.get(
    '/profile',
    asyncHandler((req, res) => {
      const history = db
        .prepare(
          `SELECT id, actor_type, actor_name, action, summary, created_at
           FROM member_account_history
           WHERE member_id = ?
           ORDER BY id DESC LIMIT 40`
        )
        .all(req.member!.id);
      res.json({ member: req.member, history });
    })
  );

  router.patch(
    '/profile',
    asyncHandler((req, res) => {
      const schema = z.object({
        fullName: z.string().trim().min(2).max(150).optional(),
        email: z.string().trim().email().optional().or(z.literal('')),
        employeeNumber: z.string().trim().max(60).optional(),
        address: z.string().trim().max(300).optional(),
        occupationOrAgency: z.string().trim().max(150).optional(),
        branchOrOffice: z.string().trim().max(150).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid profile fields', code: 'VALIDATION_ERROR' });
        return;
      }

      const d = parsed.data;
      const m = req.member!;

      if (d.employeeNumber && containsProhibitedFinancialCredential(d.employeeNumber)) {
        res.status(400).json({
          error: 'For your protection, never enter ATM PINs, CVVs, banking passwords, or OTPs.',
          code: 'PROHIBITED_SENSITIVE_DATA',
        });
        return;
      }

      // Verified members cannot silently alter official identity name without Membership review
      if (d.fullName && d.fullName !== m.fullName && m.accountStatus === 'verified_member') {
        res.status(403).json({
          error: 'Verified legal names are locked. Please submit a Membership inquiry to request an official name change.',
          code: 'VERIFIED_ATTRIBUTE_LOCKED',
        });
        return;
      }

      let nextEmail = m.email;
      let nextEmailVerified = m.emailVerified ? 1 : 0;
      if (d.email !== undefined) {
        const cleanedEmail = d.email ? d.email.toLowerCase() : null;
        if (cleanedEmail !== m.email) {
          if (cleanedEmail) {
            const dup = db
              .prepare('SELECT id FROM member_accounts WHERE email = ? AND id != ?')
              .get(cleanedEmail, m.id);
            if (dup) {
              res.status(409).json({ error: 'This email address is already linked to another account.', code: 'EMAIL_EXISTS' });
              return;
            }
          }
          nextEmail = cleanedEmail;
          nextEmailVerified = 0;
        }
      }

      db.prepare(
        `UPDATE member_accounts
         SET full_name = ?,
             email = ?,
             email_verified = ?,
             employee_number = ?,
             address = ?,
             occupation_or_agency = ?,
             branch_or_office = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        d.fullName ?? m.fullName,
        nextEmail,
        nextEmailVerified,
        d.employeeNumber !== undefined ? d.employeeNumber : m.employeeNumber,
        d.address ?? m.address,
        d.occupationOrAgency ?? m.occupationOrAgency,
        d.branchOrOffice ?? m.branchOrOffice,
        m.id
      );

      recordMemberAccountHistory(db, {
        memberId: m.id,
        actorType: 'member',
        actorName: m.fullName,
        action: 'PROFILE_UPDATED',
        summary: 'Member updated contact or profile details.',
      });

      const updated = db
        .prepare(
          `SELECT id, member_code, mobile_number, email, full_name, employee_number, membership_number,
                  date_of_birth, address, occupation_or_agency, branch_or_office,
                  account_status, mobile_verified, email_verified, mfa_enabled,
                  storage_used_bytes, storage_quota_bytes, created_at, updated_at
           FROM member_accounts WHERE id = ?`
        )
        .get(m.id);
      res.json({ updated: true, profile: updated });
    })
  );

  router.post(
    '/membership-verification',
    asyncHandler((req, res) => {
      const m = req.member!;
      if (!m.mobileVerified && !m.emailVerified) {
        res.status(403).json({
          error: 'Complete Contact Verification (OTP) before submitting membership verification.',
          code: 'CONTACT_VERIFICATION_REQUIRED',
        });
        return;
      }

      if (m.accountStatus === 'verified_member') {
        res.status(409).json({
          error: 'Your cooperative membership is already verified.',
          code: 'ALREADY_VERIFIED',
        });
        return;
      }

      const schema = z.object({
        membershipNumber: z.string().trim().min(3, 'Enter your cooperative membership number or reference').max(60),
        dateOfBirth: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format for date of birth'),
        branchOrOffice: z.string().trim().min(2, 'Enter your branch, school, or agency').max(150),
        notes: z.string().trim().max(500).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid membership details', code: 'VALIDATION_ERROR' });
        return;
      }

      const d = parsed.data;
      if (
        /^\d{4}$/.test(d.membershipNumber) ||
        containsProhibitedFinancialCredential(d.membershipNumber) ||
        containsProhibitedFinancialCredential(d.notes || '')
      ) {
        res.status(400).json({
          error: 'Never submit ATM PINs, CVVs, banking passwords, or OTPs as membership verification.',
          code: 'PROHIBITED_CREDENTIAL_INPUT',
        });
        return;
      }

      // Check core_membership_registry integration honestly; never auto-verify on pattern alone
      const regInteg = db
        .prepare("SELECT status FROM integrations WHERE code = 'core_membership_registry'")
        .get() as { status: string } | undefined;

      db.prepare(
        `UPDATE member_accounts
         SET membership_number = ?,
             date_of_birth = ?,
             branch_or_office = ?,
             verification_notes = ?,
             verification_submitted_at = datetime('now'),
             account_status = 'verification_pending',
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(d.membershipNumber, d.dateOfBirth, d.branchOrOffice, d.notes || '', m.id);

      recordMemberAccountHistory(db, {
        memberId: m.id,
        actorType: 'member',
        actorName: m.fullName,
        action: 'MEMBERSHIP_VERIFICATION_SUBMITTED',
        summary: `Submitted membership reference ${d.membershipNumber} (${d.branchOrOffice}) for Membership review.`,
      });

      createMemberNotification(db, {
        memberId: m.id,
        title: 'Membership Verification Submitted',
        body: 'Your membership reference has been queued for controlled verification by QPSTEMPC Membership personnel.',
        category: 'verification',
        linkPath: '/portal',
      });

      // Notify internal staff with portal.members.verify permission
      const verifiers = db
        .prepare(
          `SELECT DISTINCT u.id
           FROM users u
           JOIN role_permissions rp ON rp.role_id = u.role_id
           JOIN permissions p ON p.id = rp.permission_id
           WHERE p.code = 'portal.members.verify' AND u.status = 'active'`
        )
        .all() as Array<{ id: number }>;
      for (const staff of verifiers) {
        createNotification(db, {
          userId: staff.id,
          title: `Membership Verification Pending: ${m.fullName}`,
          body: `${m.memberCode} submitted membership ref ${d.membershipNumber} for review.`,
          category: 'member_verification',
          linkPath: '/portal-admin?tab=verifications',
        });
      }

      res.json({
        accountStatus: 'verification_pending',
        automatedRegistryConnected: Boolean(regInteg && regInteg.status !== 'unconfigured' && regInteg.status !== 'unavailable'),
        message: 'Membership details submitted for authorized Membership Department verification.',
      });
    })
  );

  /* -------------------------- SECURITY & SESSIONS -------------------------- */

  router.get(
    '/security',
    asyncHandler((req, res) => {
      const sessions = db
        .prepare(
          `SELECT id, ip_address, user_agent, created_at, last_active_at, expires_at
           FROM member_sessions
           WHERE member_id = ? AND revoked_at IS NULL AND expires_at > datetime('now')
           ORDER BY last_active_at DESC`
        )
        .all(req.member!.id) as Array<{ id: number; [k: string]: unknown }>;

      const loginHistory = db
        .prepare(
          `SELECT id, event_type, ip_address, user_agent, risk_flag, details, created_at
           FROM member_login_history
           WHERE member_id = ?
           ORDER BY id DESC LIMIT 30`
        )
        .all(req.member!.id);

      const accountHistory = db
        .prepare(
          `SELECT id, actor_type, actor_name, action, summary, created_at
           FROM member_account_history
           WHERE member_id = ?
           ORDER BY id DESC LIMIT 30`
        )
        .all(req.member!.id);

      res.json({
        mfaEnabled: req.member!.mfaEnabled,
        sessions: sessions.map((s) => ({ ...s, isCurrent: s.id === req.member!.sessionId })),
        loginHistory,
        accountHistory,
      });
    })
  );

  router.delete(
    '/sessions/:sessionId',
    asyncHandler((req, res) => {
      const sid = Number(req.params.sessionId);
      const owned = db
        .prepare('SELECT id FROM member_sessions WHERE id = ? AND member_id = ?')
        .get(sid, req.member!.id);
      if (!owned) {
        res.status(404).json({ error: 'Session not found', code: 'NOT_FOUND' });
        return;
      }
      db.prepare(`UPDATE member_sessions SET revoked_at = datetime('now') WHERE id = ?`).run(sid);
      disconnectSocketsBySession('member', req.member!.id, sid);
      res.json({ revoked: true });
    })
  );

  router.post(
    '/change-password',
    asyncHandler(async (req, res) => {
      const schema = z
        .object({
          currentPassword: z.string().min(1),
          newPassword: z
            .string()
            .min(10, 'New password must be at least 10 characters')
            .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), 'Include letters and numbers'),
          confirmPassword: z.string(),
        })
        .refine((d) => d.newPassword === d.confirmPassword, {
          message: 'Password confirmation does not match',
          path: ['confirmPassword'],
        });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid password input', code: 'VALIDATION_ERROR' });
        return;
      }

      const row = db
        .prepare('SELECT password_hash FROM member_accounts WHERE id = ?')
        .get(req.member!.id) as { password_hash: string };

      if (!(await verifyPasswordAsync(parsed.data.currentPassword, row.password_hash))) {
        res.status(400).json({ error: 'Current password is incorrect.', code: 'INVALID_CURRENT_PASSWORD' });
        return;
      }

      const nextHash = await hashPasswordAsync(parsed.data.newPassword);

      withTransaction(db, () => {
        db.prepare(`UPDATE member_accounts SET password_hash = ?, updated_at = datetime('now') WHERE id = ?`).run(
          nextHash,
          req.member!.id
        );
        db.prepare(
          `UPDATE member_sessions SET revoked_at = datetime('now') WHERE member_id = ? AND id != ? AND revoked_at IS NULL`
        ).run(req.member!.id, req.member!.sessionId);
      });

      disconnectSocketsByAccount('member', req.member!.id, req.member!.sessionId);

      recordMemberLoginEvent(db, {
        memberId: req.member!.id,
        eventType: 'password_changed',
        ipAddress: req.clientIp,
        userAgent: String(req.headers['user-agent'] || ''),
        details: 'Member rotated account password; other sessions signed out',
      });

      createMemberNotification(db, {
        memberId: req.member!.id,
        title: 'Password Updated',
        body: 'Your account password was changed and other active sessions were signed out.',
        category: 'security',
        linkPath: '/portal/security',
      });

      res.json({ changed: true });
    })
  );

  router.post(
    '/mfa/setup',
    asyncHandler(async (req, res) => {
      if (req.member!.mfaEnabled) {
        const body = z.object({ currentPassword: z.string().min(1) }).safeParse(req.body || {});
        if (!body.success) {
          res.status(400).json({
            error: 'Current password is required to rotate an active MFA secret.',
            code: 'CURRENT_PASSWORD_REQUIRED',
          });
          return;
        }
        const row = db
          .prepare('SELECT password_hash FROM member_accounts WHERE id = ?')
          .get(req.member!.id) as { password_hash: string };
        if (!(await verifyPasswordAsync(body.data.currentPassword, row.password_hash))) {
          res.status(400).json({ error: 'Current password is incorrect.', code: 'INVALID_PASSWORD' });
          return;
        }
      }

      const secret = generateTotpSecret();
      const label = req.member!.email || req.member!.mobileNumber;
      const otpAuthUri = buildOtpAuthUri(label, secret);
      const qrDataUrl = await QRCode.toDataURL(otpAuthUri);

      // Write to pending column so an already active MFA secret cannot be silently overwritten
      db.prepare(`UPDATE member_accounts SET mfa_pending_secret_enc = ?, updated_at = datetime('now') WHERE id = ?`).run(
        encryptSensitive(secret, config.mfaEncryptionKey),
        req.member!.id
      );

      res.json({ secret, otpAuthUri, qrDataUrl });
    })
  );

  router.post(
    '/mfa/enable',
    asyncHandler((req, res) => {
      const schema = z.object({ code: z.string().trim().regex(/^\d{6}$/) });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Enter the 6-digit authenticator code', code: 'VALIDATION_ERROR' });
        return;
      }

      const row = db
        .prepare('SELECT mfa_pending_secret_enc, mfa_secret_enc FROM member_accounts WHERE id = ?')
        .get(req.member!.id) as { mfa_pending_secret_enc: string; mfa_secret_enc: string };
      const candidateEnc =
        row.mfa_pending_secret_enc || (!req.member!.mfaEnabled ? row.mfa_secret_enc : '');
      if (!candidateEnc) {
        res.status(400).json({ error: 'Run MFA setup first.', code: 'MFA_NOT_INITIALIZED' });
        return;
      }

      const secret = decryptSensitive(candidateEnc, config.mfaEncryptionKey);
      if (!verifyTotpCode(secret, parsed.data.code)) {
        res.status(400).json({ error: 'Invalid TOTP verification code.', code: 'INVALID_MFA_CODE' });
        return;
      }

      const backupCodes = generateBackupCodes(6);
      const hashes = backupCodes.map((c) => hashToken(c));

      db.prepare(
        `UPDATE member_accounts
         SET mfa_enabled = 1,
             mfa_secret_enc = ?,
             mfa_pending_secret_enc = '',
             mfa_backup_codes_hash = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(candidateEnc, JSON.stringify(hashes), req.member!.id);

      recordMemberAccountHistory(db, {
        memberId: req.member!.id,
        actorType: 'member',
        actorName: req.member!.fullName,
        action: 'MFA_ENABLED',
        summary: 'Enabled Two-Factor Authentication (TOTP).',
      });

      res.json({ enabled: true, backupCodes });
    })
  );

  router.post(
    '/mfa/disable',
    asyncHandler(async (req, res) => {
      const schema = z.object({ password: z.string().min(1) });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Current password required to disable MFA', code: 'VALIDATION_ERROR' });
        return;
      }

      const row = db
        .prepare('SELECT password_hash FROM member_accounts WHERE id = ?')
        .get(req.member!.id) as { password_hash: string };
      if (!(await verifyPasswordAsync(parsed.data.password, row.password_hash))) {
        res.status(400).json({ error: 'Password verification failed.', code: 'INVALID_PASSWORD' });
        return;
      }

      db.prepare(
        `UPDATE member_accounts
         SET mfa_enabled = 0,
             mfa_secret_enc = '',
             mfa_pending_secret_enc = '',
             mfa_backup_codes_hash = '[]',
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(req.member!.id);

      recordMemberAccountHistory(db, {
        memberId: req.member!.id,
        actorType: 'member',
        actorName: req.member!.fullName,
        action: 'MFA_DISABLED',
        summary: 'Disabled Two-Factor Authentication.',
      });

      res.json({ disabled: true });
    })
  );

  /* --------------------- NOTIFICATIONS & PREFERENCES --------------------- */

  router.get(
    '/notifications',
    asyncHandler((req, res) => {
      const notifications = db
        .prepare(
          `SELECT id, title, body, category, link_path, is_read, created_at
           FROM member_notifications
           WHERE member_id = ?
           ORDER BY created_at DESC LIMIT 60`
        )
        .all(req.member!.id);
      const unreadCount = (
        db
          .prepare('SELECT COUNT(*) as c FROM member_notifications WHERE member_id = ? AND is_read = 0')
          .get(req.member!.id) as { c: number }
      ).c;
      const preferences = db
        .prepare('SELECT * FROM member_notification_preferences WHERE member_id = ?')
        .get(req.member!.id);

      res.json({ notifications, unreadCount, preferences });
    })
  );

  router.patch(
    '/notifications/:id/read',
    asyncHandler((req, res) => {
      db.prepare('UPDATE member_notifications SET is_read = 1 WHERE id = ? AND member_id = ?').run(
        Number(req.params.id),
        req.member!.id
      );
      res.json({ read: true });
    })
  );

  router.post(
    '/notifications/read-all',
    asyncHandler((req, res) => {
      db.prepare('UPDATE member_notifications SET is_read = 1 WHERE member_id = ?').run(req.member!.id);
      res.json({ readAll: true });
    })
  );

  router.put(
    '/notification-preferences',
    asyncHandler((req, res) => {
      const schema = z.object({
        inAppEnabled: z.boolean().optional(),
        emailEnabled: z.boolean().optional(),
        smsEnabled: z.boolean().optional(),
        announcementsEnabled: z.boolean().optional(),
        securityAlertsEnabled: z.boolean().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid preference settings', code: 'VALIDATION_ERROR' });
        return;
      }

      const d = parsed.data;
      const current = db
        .prepare('SELECT * FROM member_notification_preferences WHERE member_id = ?')
        .get(req.member!.id) as Record<string, number> | undefined;

      db.prepare(
        `INSERT INTO member_notification_preferences
         (member_id, in_app_enabled, email_enabled, sms_enabled, announcements_enabled, security_alerts_enabled, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, datetime('now'))
         ON CONFLICT(member_id) DO UPDATE SET
           in_app_enabled = excluded.in_app_enabled,
           email_enabled = excluded.email_enabled,
           sms_enabled = excluded.sms_enabled,
           announcements_enabled = excluded.announcements_enabled,
           security_alerts_enabled = excluded.security_alerts_enabled,
           updated_at = datetime('now')`
      ).run(
        req.member!.id,
        d.inAppEnabled !== undefined ? (d.inAppEnabled ? 1 : 0) : (current?.in_app_enabled ?? 1),
        d.emailEnabled !== undefined ? (d.emailEnabled ? 1 : 0) : (current?.email_enabled ?? 1),
        d.smsEnabled !== undefined ? (d.smsEnabled ? 1 : 0) : (current?.sms_enabled ?? 1),
        d.announcementsEnabled !== undefined ? (d.announcementsEnabled ? 1 : 0) : (current?.announcements_enabled ?? 1),
        d.securityAlertsEnabled !== undefined ? (d.securityAlertsEnabled ? 1 : 0) : (current?.security_alerts_enabled ?? 1)
      );

      const updated = db
        .prepare('SELECT * FROM member_notification_preferences WHERE member_id = ?')
        .get(req.member!.id);
      res.json({ preferences: updated });
    })
  );

  /* ----------------------- TWO-WAY CONVERSATION CENTER ---------------------- */

  router.get(
    '/conversations',
    asyncHandler((req, res) => {
      const status = String(req.query.status || '').trim();
      const categoryId = req.query.categoryId ? Number(req.query.categoryId) : null;
      const q = String(req.query.q || '').trim().toLowerCase();

      const where: string[] = ['c.member_id = ?'];
      const params: Array<string | number> = [req.member!.id];

      if (status) {
        where.push('c.status = ?');
        params.push(status);
      }
      if (categoryId) {
        where.push('c.category_id = ?');
        params.push(categoryId);
      }
      if (q) {
        where.push('(lower(c.subject) LIKE ? OR lower(c.conversation_code) LIKE ? OR lower(cat.name) LIKE ? OR lower(d.name) LIKE ?)');
        params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
      }

      const conversations = db
        .prepare(
          `SELECT c.id, c.conversation_code, c.member_id, c.category_id, c.subcategory_slug, c.subcategory_name,
                  c.subject, c.assigned_department_id, c.status, c.resolution_summary,
                  c.last_activity_at, c.last_member_read_at, c.last_staff_read_at,
                  c.resolved_at, c.closed_at, c.created_at, c.updated_at,
                  cat.name as category_name, cat.slug as category_slug,
                  cat.allow_member_reopen, cat.reopen_window_days,
                  d.name as department_name, d.code as department_code,
                  (SELECT COUNT(*) FROM member_conversation_messages msg
                   WHERE msg.conversation_id = c.id
                     AND msg.visibility = 'public'
                     AND msg.sender_type = 'staff'
                     AND (c.last_member_read_at IS NULL OR msg.created_at > c.last_member_read_at)
                  ) as unread_count,
                  (SELECT body FROM member_conversation_messages msg
                   WHERE msg.conversation_id = c.id AND msg.visibility = 'public'
                   ORDER BY msg.id DESC LIMIT 1) as last_message_preview
           FROM member_conversations c
           JOIN portal_inquiry_categories cat ON cat.id = c.category_id
           JOIN departments d ON d.id = c.assigned_department_id
           WHERE ${where.join(' AND ')}
           ORDER BY c.last_activity_at DESC`
        )
        .all(...params);

      const settings = getPortalSettings(db);
      const openConversations = getOpenMemberConversations(db, req.member!.id);
      const effectiveLimits = getEffectiveOpenTicketLimits(req.member!, settings);

      res.json({
        conversations,
        ticketLimits: {
          maxPerDepartment: effectiveLimits.maxPerDepartment,
          maxTotal: effectiveLimits.maxTotal,
          isUnverifiedCap: effectiveLimits.isUnverifiedCap,
          totalOpenCount: openConversations.length,
          openConversations,
        },
        officeHours: evaluateBusinessHours(settings),
      });
    })
  );

  const maybeUploadConversationFiles = (req: Request, res: Response, next: NextFunction) => {
    if (req.is('multipart/form-data')) {
      upload.array('files', 5)(req, res, next);
      return;
    }
    next();
  };

  router.post(
    '/conversations',
    requireMemberAuth(db, { allowRestricted: false, requireContactVerified: true }),
    maybeUploadConversationFiles,
    asyncHandler((req, res) => {
      const uploadedFiles = Array.isArray(req.files) ? (req.files as Express.Multer.File[]) : [];
      const cleanupTempFiles = () => {
        for (const f of uploadedFiles) {
          if (f?.path && fs.existsSync(f.path)) {
            fs.rmSync(f.path, { force: true });
          }
        }
      };

      try {
        const rawBody = (req.body || {}) as Record<string, unknown>;
        let parsedIntakeFields: Record<string, string> = {};
        if (typeof rawBody.intakeFields === 'string' && rawBody.intakeFields.trim()) {
          try {
            const obj = JSON.parse(rawBody.intakeFields) as unknown;
            if (obj && typeof obj === 'object' && !Array.isArray(obj)) {
              for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
                if (typeof v === 'string' || typeof v === 'number') {
                  parsedIntakeFields[k] = String(v).trim().slice(0, 300);
                }
              }
            }
          } catch {
            cleanupTempFiles();
            res.status(400).json({ error: 'Invalid intake form payload.', code: 'VALIDATION_ERROR' });
            return;
          }
        } else if (rawBody.intakeFields && typeof rawBody.intakeFields === 'object' && !Array.isArray(rawBody.intakeFields)) {
          for (const [k, v] of Object.entries(rawBody.intakeFields as Record<string, unknown>)) {
            if (typeof v === 'string' || typeof v === 'number') {
              parsedIntakeFields[k] = String(v).trim().slice(0, 300);
            }
          }
        }

        const schema = z.object({
          categoryId: z.coerce.number().int().positive(),
          subcategorySlug: z.string().trim().max(80).optional().default(''),
          subject: z.string().trim().max(200).optional().default(''),
          message: z.string().trim().max(5000).optional().default(''),
        });

        const parsed = schema.safeParse({
          categoryId: rawBody.categoryId,
          subcategorySlug: rawBody.subcategorySlug,
          subject: rawBody.subject,
          message: rawBody.message,
        });
        if (!parsed.success) {
          cleanupTempFiles();
          res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid conversation details', code: 'VALIDATION_ERROR' });
          return;
        }

        const d = parsed.data;

        const cat = db
          .prepare('SELECT * FROM portal_inquiry_categories WHERE id = ? AND is_active = 1')
          .get(d.categoryId) as
          | {
              id: number;
              slug: string;
              name: string;
              default_department_id: number;
              default_assignee_id: number | null;
              priority_default: string;
              requires_verified_member: number;
            }
          | undefined;

        if (!cat) {
          cleanupTempFiles();
          res.status(404).json({ error: 'Selected inquiry category is unavailable.', code: 'CATEGORY_NOT_FOUND' });
          return;
        }

        if (cat.requires_verified_member && req.member!.accountStatus !== 'verified_member') {
          cleanupTempFiles();
          res.status(403).json({
            error: `Verified cooperative membership is required before opening "${cat.name}" inquiries.`,
            code: 'MEMBERSHIP_VERIFICATION_REQUIRED',
          });
          return;
        }

        const subcategory = d.subcategorySlug ? getSubcategoryBySlug(cat.slug, d.subcategorySlug) : null;
        if (d.subcategorySlug && !subcategory) {
          cleanupTempFiles();
          res.status(400).json({ error: 'Selected inquiry subcategory is not valid for this category.', code: 'INVALID_SUBCATEGORY' });
          return;
        }

        // Sanitize intakeFields against known subcategory schema keys
        const cleanIntake: Record<string, string> = {};
        if (subcategory) {
          for (const field of subcategory.fields) {
            const val = (parsedIntakeFields[field.key] || '').trim().slice(0, 300);
            if (val) {
              cleanIntake[field.key] = val;
            }
          }
          for (const field of subcategory.fields) {
            if (field.required && isFieldVisible(field, cleanIntake) && !cleanIntake[field.key]) {
              cleanupTempFiles();
              res.status(400).json({
                error: `Please enter ${field.label} to submit your ${subcategory.name} inquiry.`,
                code: 'VALIDATION_ERROR',
              });
              return;
            }
          }
          if (subcategory.requiresAttachment && uploadedFiles.length === 0) {
            cleanupTempFiles();
            res.status(400).json({
              error: `Please attach your ${subcategory.attachmentLabel || 'required document'} before submitting.`,
              code: 'ATTACHMENT_REQUIRED',
            });
            return;
          }
        }

        const resolvedSubject = subcategory
          ? buildAutoSubject(cat.name, subcategory, cleanIntake, d.subject)
          : d.subject.trim();

        if (resolvedSubject.length < 3) {
          cleanupTempFiles();
          res.status(400).json({ error: 'Enter a clear subject or choose a subcategory.', code: 'VALIDATION_ERROR' });
          return;
        }

        const hasStructuredIntake = Object.keys(cleanIntake).length > 0;
        const requiresTextMessage = !subcategory || (!subcategory.messageOptional && !hasStructuredIntake && uploadedFiles.length === 0);
        if (requiresTextMessage && d.message.trim().length < 2) {
          cleanupTempFiles();
          res.status(400).json({ error: 'Enter your inquiry message', code: 'VALIDATION_ERROR' });
          return;
        }

        // Security check across subject, message, and all intake card values
        const allUserText = [resolvedSubject, d.message, ...Object.values(cleanIntake)];
        if (allUserText.some((txt) => containsProhibitedFinancialCredential(txt))) {
          cleanupTempFiles();
          res.status(400).json({
            error: 'For your protection, never share ATM PINs, CVVs, banking passwords, or OTPs inside inquiries.',
            code: 'PROHIBITED_SENSITIVE_DATA',
          });
          return;
        }

        const settings = getPortalSettings(db);
        const limitViolation = checkOpenTicketLimitViolation(
          db,
          req.member!,
          cat.default_department_id,
          settings
        );
        if (limitViolation) {
          cleanupTempFiles();
          res.status(limitViolation.status).json({
            error: limitViolation.error,
            code: limitViolation.code,
            limit: limitViolation.limit,
            currentOpenCount: limitViolation.currentOpenCount,
            activeConversation: limitViolation.activeConversation,
            activeConversations: limitViolation.activeConversations,
            details: {
              limit: limitViolation.limit,
              currentOpenCount: limitViolation.currentOpenCount,
              activeConversation: limitViolation.activeConversation,
              activeConversations: limitViolation.activeConversations,
            },
          });
          return;
        }

        // Validate all uploaded files & total storage quota BEFORE creating any database records
        const maxBytes = settings.maxAttachmentMb * 1024 * 1024;
        const validatedFiles: Array<{
          file: Express.Multer.File;
          ext: string;
          safeOriginalName: string;
        }> = [];
        let totalUploadBytes = 0;

        for (const f of uploadedFiles) {
          const validation = validatePortalAttachmentFile(
            f.path,
            f.originalname,
            f.mimetype,
            f.size,
            settings.allowedExtensions,
            maxBytes
          );
          if (!validation.ok) {
            cleanupTempFiles();
            recordAuditLog(db, {
              actorEmail: req.member!.email || req.member!.mobileNumber,
              action: 'PORTAL_ATTACHMENT_REJECTED',
              entityType: 'member_conversation',
              details: { reason: validation.code, filename: f.originalname },
              ipAddress: req.clientIp,
              severity: 'warning',
            });
            res.status(400).json({ error: validation.error, code: validation.code });
            return;
          }
          totalUploadBytes += f.size;
          validatedFiles.push({
            file: f,
            ext: validation.ext,
            safeOriginalName: path.basename(f.originalname),
          });
        }

        const effectiveQuotaBytes = getEffectiveMemberStorageQuotaBytes(req.member!, settings);
        if (totalUploadBytes > 0 && req.member!.storageUsedBytes + totalUploadBytes > effectiveQuotaBytes) {
          cleanupTempFiles();
          const isUnverified = req.member!.accountStatus !== 'verified_member';
          res.status(413).json({
            error: isUnverified
              ? `Unverified accounts are limited to ${Math.round(effectiveQuotaBytes / (1024 * 1024))} MB of attachment storage. Complete membership verification to unlock the full ${settings.memberStorageQuotaMb} MB quota.`
              : 'Account attachment storage quota exceeded. Contact support if you need additional allowance.',
            code: 'QUOTA_EXCEEDED',
          });
          return;
        }

        const openingMessageBody = subcategory
          ? formatOpeningMessageWithIntake(
              subcategory,
              cleanIntake,
              d.message,
              validatedFiles.map((vf) => vf.safeOriginalName)
            )
          : d.message.trim();

        // Persist validated files to private portal storage directory
        const writtenFiles: Array<{
          storedFilename: string;
          destPath: string;
          safeOriginalName: string;
          mimeType: string;
          fileSize: number;
          sha256Hash: string;
        }> = [];

        try {
          for (const vf of validatedFiles) {
            const storedFilename = `${crypto.randomUUID()}.${vf.ext}`;
            const destPath = safeResolveInDir(portalFilesDir, storedFilename);
            const fileBuf = fs.readFileSync(vf.file.path);
            const sha256Hash = crypto.createHash('sha256').update(fileBuf).digest('hex');
            fs.writeFileSync(destPath, fileBuf);
            writtenFiles.push({
              storedFilename,
              destPath,
              safeOriginalName: vf.safeOriginalName,
              mimeType: vf.file.mimetype || 'application/octet-stream',
              fileSize: vf.file.size,
              sha256Hash,
            });
          }
        } catch (ioErr) {
          for (const wf of writtenFiles) {
            if (fs.existsSync(wf.destPath)) fs.rmSync(wf.destPath, { force: true });
          }
          cleanupTempFiles();
          throw ioErr;
        }
        cleanupTempFiles();

        const code = generateSequentialCode(db, 'CONV', 'member_conversations', 'conversation_code');
        const initialStatus = cat.default_assignee_id ? 'assigned' : 'new';

        let convId = 0;
        let openingMessageId = 0;
        const createdAttachmentIds: number[] = [];

        try {
          withTransaction(db, () => {
            const ins = db
              .prepare(
                `INSERT INTO member_conversations
                 (conversation_code, member_id, category_id, subcategory_slug, subcategory_name, intake_data_json,
                  subject, assigned_department_id, assigned_employee_id, status, priority, last_member_read_at)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))`
              )
              .run(
                code,
                req.member!.id,
                cat.id,
                subcategory?.slug || '',
                subcategory?.name || '',
                JSON.stringify(cleanIntake),
                resolvedSubject,
                cat.default_department_id,
                cat.default_assignee_id,
                initialStatus,
                cat.priority_default
              );

            convId = Number(ins.lastInsertRowid);

            const msgIns = db
              .prepare(
                `INSERT INTO member_conversation_messages
                 (conversation_id, sender_type, sender_member_id, visibility, body)
                 VALUES (?, 'member', ?, 'public', ?)`
              )
              .run(convId, req.member!.id, openingMessageBody);
            openingMessageId = Number(msgIns.lastInsertRowid);

            for (const wf of writtenFiles) {
              const attIns = db
                .prepare(
                  `INSERT INTO member_conversation_attachments
                   (conversation_id, message_id, uploader_type, uploader_member_id, original_filename,
                    stored_filename, mime_type, file_size, sha256_hash, scan_status)
                   VALUES (?, ?, 'member', ?, ?, ?, ?, ?, ?, 'scanner_unavailable')`
                )
                .run(
                  convId,
                  openingMessageId,
                  req.member!.id,
                  wf.safeOriginalName,
                  wf.storedFilename,
                  wf.mimeType,
                  wf.fileSize,
                  wf.sha256Hash
                );
              createdAttachmentIds.push(Number(attIns.lastInsertRowid));
            }

            if (totalUploadBytes > 0) {
              db.prepare('UPDATE member_accounts SET storage_used_bytes = storage_used_bytes + ? WHERE id = ?').run(
                totalUploadBytes,
                req.member!.id
              );
            }

            // Auto-save member's Employee Number onto their profile if not yet saved
            const submittedEmpNo = (cleanIntake.employeeNumber || '').trim().slice(0, 60);
            if (submittedEmpNo && !req.member!.employeeNumber) {
              db.prepare(
                `UPDATE member_accounts SET employee_number = ?, updated_at = datetime('now') WHERE id = ? AND employee_number = ''`
              ).run(submittedEmpNo, req.member!.id);
            }

            // Automated system acknowledgement (marked sender_type='system' so response metrics ignore it)
            db.prepare(
              `INSERT INTO member_conversation_messages
               (conversation_id, sender_type, visibility, body)
               VALUES (?, 'system', 'public', ?)`
            ).run(convId, settings.autoAcknowledgeMessage);

            db.prepare(
              `INSERT INTO member_conversation_history
               (conversation_id, actor_type, actor_name, action, from_status, to_status, notes)
               VALUES (?, 'member', ?, 'created', '', ?, ?)`
            ).run(
              convId,
              req.member!.fullName,
              initialStatus,
              subcategory
                ? `Submitted under ${cat.name} → ${subcategory.name}${writtenFiles.length > 0 ? ` (${writtenFiles.length} attachment${writtenFiles.length > 1 ? 's' : ''})` : ''}`
                : `Submitted under category "${cat.name}"`
            );
          });
        } catch (dbErr) {
          for (const wf of writtenFiles) {
            if (fs.existsSync(wf.destPath)) fs.rmSync(wf.destPath, { force: true });
          }
          throw dbErr;
        }

        // Automated after-hours away notice if outside cooperative business hours
        maybeSendAwayNotice(
          db,
          convId,
          settings,
          req.member!.id,
          cat.default_department_id,
          cat.default_assignee_id
        );

        // Notify assigned department personnel
        const deptStaff = db
          .prepare(
            `SELECT u.id
             FROM users u
             JOIN role_permissions rp ON rp.role_id = u.role_id
             JOIN permissions p ON p.id = rp.permission_id
             WHERE p.code = 'portal.inbox.read'
               AND u.status = 'active'
               AND (u.primary_department_id = ? OR u.id = ?)`
          )
          .all(cat.default_department_id, cat.default_assignee_id ?? -1) as Array<{ id: number }>;

        for (const s of deptStaff) {
          createNotification(db, {
            userId: s.id,
            title: `New Member Inquiry (${code})`,
            body: `${req.member!.fullName} opened "${resolvedSubject}" in ${cat.name}.`,
            category: 'member_comms',
            linkPath: `/member-comms?conv=${convId}`,
          });
        }

        broadcastConversationUpdate({
          memberId: req.member!.id,
          departmentId: cat.default_department_id,
          assignedEmployeeId: cat.default_assignee_id,
          type: 'conversation:created',
          conversationId: convId,
          visibility: 'public',
          payload: { conversationCode: code, messageId: openingMessageId },
        });

        const created = db
          .prepare(
            `SELECT c.*, cat.name as category_name, cat.slug as category_slug, d.name as department_name
             FROM member_conversations c
             JOIN portal_inquiry_categories cat ON cat.id = c.category_id
             JOIN departments d ON d.id = c.assigned_department_id
             WHERE c.id = ?`
          )
          .get(convId);

        const attachments =
          createdAttachmentIds.length > 0
            ? db
                .prepare(
                  `SELECT id, conversation_id, message_id, original_filename, mime_type, file_size, scan_status, created_at
                   FROM member_conversation_attachments
                   WHERE conversation_id = ?
                   ORDER BY id ASC`
                )
                .all(convId)
            : [];

        res.status(201).json({ conversation: created, attachments });
      } catch (err) {
        cleanupTempFiles();
        throw err;
      }
    })
  );

  router.get(
    '/conversations/:id',
    asyncHandler((req, res) => {
      const convId = Number(req.params.id);
      const rawConv = db
        .prepare(
          `SELECT c.id, c.conversation_code, c.member_id, c.category_id, c.subcategory_slug, c.subcategory_name,
                  c.subject, c.assigned_department_id, c.assigned_employee_id, c.status, c.resolution_summary,
                  c.last_activity_at, c.first_staff_response_at, c.last_member_read_at, c.last_staff_read_at,
                  c.resolved_at, c.closed_at, c.created_at, c.updated_at,
                  cat.name as category_name, cat.slug as category_slug,
                  cat.allow_member_reopen, cat.reopen_window_days,
                  d.name as department_name, d.code as department_code
           FROM member_conversations c
           JOIN portal_inquiry_categories cat ON cat.id = c.category_id
           JOIN departments d ON d.id = c.assigned_department_id
           WHERE c.id = ? AND c.member_id = ?`
        )
        .get(convId, req.member!.id) as Record<string, unknown> | undefined;

      if (!rawConv) {
        res.status(404).json({ error: 'Conversation not found.', code: 'NOT_FOUND' });
        return;
      }

      // Omit internal staff assignment ID before returning to member client
      const { assigned_employee_id: internalAssignedEmployeeId, ...conv } = rawConv;

      db.prepare(`UPDATE member_conversations SET last_member_read_at = datetime('now') WHERE id = ?`).run(convId);

      broadcastConversationUpdate({
        memberId: req.member!.id,
        departmentId: Number(rawConv.assigned_department_id),
        assignedEmployeeId: internalAssignedEmployeeId ? Number(internalAssignedEmployeeId) : null,
        type: 'conversation:read',
        conversationId: convId,
        visibility: 'public',
        payload: { reader: 'member', readAt: new Date().toISOString() },
      });

      // CRITICAL: STRICTLY exclude visibility = 'internal_note' from member API responses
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
           WHERE m.conversation_id = ? AND m.visibility = 'public'
           ORDER BY m.id ASC`
        )
        .all(convId) as Array<Record<string, unknown>>;

      const messages = enrichMessagesWithQuotesAndReactions(db, rawMessages, {
        type: 'member',
        id: req.member!.id,
      });

      const attachments = db
        .prepare(
          `SELECT id, conversation_id, message_id, uploader_type, original_filename, mime_type, file_size, scan_status, created_at
           FROM member_conversation_attachments
           WHERE conversation_id = ?
           ORDER BY id ASC`
        )
        .all(convId);

      // Exclude internal staff notes, assignments, referrals, and escalations from member-facing history
      const history = db
        .prepare(
          `SELECT id, actor_type, actor_name, action, from_status, to_status, notes, created_at
           FROM member_conversation_history
           WHERE conversation_id = ?
             AND action NOT IN ('internal_note_added', 'assigned', 'referred', 'escalated')
           ORDER BY id ASC`
        )
        .all(convId);

      // Continuous department history across all conversation IDs for this member & department
      const deptId = Number(rawConv.assigned_department_id);
      const deptConvs = db
        .prepare(
          `SELECT c.id, c.conversation_code, c.subject, c.category_id, c.status,
                  c.created_at, c.last_activity_at, c.last_staff_read_at,
                  cat.name as category_name, cat.allow_member_reopen,
                  d.name as department_name, d.code as department_code
           FROM member_conversations c
           JOIN portal_inquiry_categories cat ON cat.id = c.category_id
           JOIN departments d ON d.id = c.assigned_department_id
           WHERE c.member_id = ? AND c.assigned_department_id = ?
           ORDER BY c.id ASC`
        )
        .all(req.member!.id, deptId) as Array<Record<string, unknown>>;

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
           WHERE c.member_id = ? AND c.assigned_department_id = ? AND m.visibility = 'public'
           ORDER BY c.id ASC, m.id ASC`
        )
        .all(req.member!.id, deptId) as Array<Record<string, unknown>>;

      const deptMessages = enrichMessagesWithQuotesAndReactions(db, rawDeptMessages, {
        type: 'member',
        id: req.member!.id,
      });

      const deptAttachments = db
        .prepare(
          `SELECT a.id, a.conversation_id, a.message_id, a.uploader_type, a.original_filename,
                  a.mime_type, a.file_size, a.scan_status, a.created_at
           FROM member_conversation_attachments a
           JOIN member_conversations c ON c.id = a.conversation_id
           WHERE c.member_id = ? AND c.assigned_department_id = ?
           ORDER BY a.id ASC`
        )
        .all(req.member!.id, deptId) as Array<Record<string, unknown>>;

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
        departmentName: String((conv as { department_name: string }).department_name),
        departmentCode: String((conv as { department_code: string }).department_code),
        conversationCount: deptConvs.length,
        threads: deptConvs.map((c) => ({
          conversation: c,
          messages: messagesByConv.get(Number(c.id)) || [],
          attachments: attachmentsByConv.get(Number(c.id)) || [],
        })),
      };

      const rating = db
        .prepare(
          `SELECT rating, feedback, created_at, updated_at
           FROM conversation_ratings
           WHERE conversation_id = ?`
        )
        .get(convId) as { rating: number; feedback: string; created_at: string; updated_at: string } | undefined;

      const settings = getPortalSettings(db);
      res.json({
        conversation: conv,
        messages,
        attachments,
        history,
        departmentTimeline,
        officeHours: evaluateBusinessHours(settings),
        rating: rating || null,
      });
    })
  );

  router.post(
    '/conversations/:id/messages',
    requireMemberAuth(db, { allowRestricted: false, requireContactVerified: true }),
    asyncHandler((req, res) => {
      const convId = Number(req.params.id);
      const schema = z.object({
        body: z.string().trim().min(1, 'Message cannot be empty').max(5000),
        replyToMessageId: z.number().int().positive().nullable().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid message', code: 'VALIDATION_ERROR' });
        return;
      }

      if (containsProhibitedFinancialCredential(parsed.data.body)) {
        res.status(400).json({
          error: 'Never send ATM PINs, CVVs, banking passwords, or OTPs in messages.',
          code: 'PROHIBITED_SENSITIVE_DATA',
        });
        return;
      }

      const conv = db
        .prepare('SELECT * FROM member_conversations WHERE id = ? AND member_id = ?')
        .get(convId, req.member!.id) as
        | {
            id: number;
            conversation_code: string;
            subject: string;
            status: string;
            assigned_department_id: number;
            assigned_employee_id: number | null;
          }
        | undefined;

      if (!conv) {
        res.status(404).json({ error: 'Conversation not found.', code: 'NOT_FOUND' });
        return;
      }

      if (conv.status === 'closed') {
        res.status(409).json({
          error: 'This conversation is closed. Reopen it before sending additional messages.',
          code: 'CONVERSATION_CLOSED',
        });
        return;
      }

      let validatedReplyToId: number | null = null;
      if (parsed.data.replyToMessageId) {
        const refMsg = db
          .prepare(
            `SELECT id FROM member_conversation_messages
             WHERE id = ? AND conversation_id = ? AND visibility = 'public'`
          )
          .get(parsed.data.replyToMessageId, convId) as { id: number } | undefined;
        if (!refMsg) {
          res.status(404).json({ error: 'Quoted message is unavailable.', code: 'QUOTE_NOT_FOUND' });
          return;
        }
        validatedReplyToId = refMsg.id;
      }

      const msgIns = db
        .prepare(
          `INSERT INTO member_conversation_messages
           (conversation_id, sender_type, sender_member_id, visibility, body, reply_to_message_id)
           VALUES (?, 'member', ?, 'public', ?, ?)`
        )
        .run(convId, req.member!.id, parsed.data.body, validatedReplyToId);

      const nextStatus =
        conv.status === 'waiting_for_member' ? 'waiting_for_department' : conv.status;

      db.prepare(
        `UPDATE member_conversations
         SET status = ?,
             last_activity_at = datetime('now'),
             last_member_read_at = datetime('now'),
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(nextStatus, convId);

      if (nextStatus !== conv.status) {
        db.prepare(
          `INSERT INTO member_conversation_history
           (conversation_id, actor_type, actor_name, action, from_status, to_status, notes)
           VALUES (?, 'member', ?, 'status_changed', ?, ?, 'Member replied to inquiry')`
        ).run(convId, req.member!.fullName, conv.status, nextStatus);
      }

      // Notify assigned employee or department
      if (conv.assigned_employee_id) {
        createNotification(db, {
          userId: conv.assigned_employee_id,
          title: `New Member Reply (${conv.conversation_code})`,
          body: `${req.member!.fullName} replied on "${conv.subject}".`,
          category: 'member_comms',
          linkPath: `/member-comms?conv=${convId}`,
        });
      }

      broadcastConversationUpdate({
        memberId: req.member!.id,
        departmentId: conv.assigned_department_id,
        assignedEmployeeId: conv.assigned_employee_id,
        type: 'message:created',
        conversationId: convId,
        visibility: 'public',
        payload: {
          message: {
            id: Number(msgIns.lastInsertRowid),
            conversation_id: convId,
            sender_type: 'member',
            sender_name: req.member!.fullName,
            visibility: 'public',
            body: parsed.data.body,
            reply_to_message_id: validatedReplyToId,
            created_at: new Date().toISOString(),
          },
          status: nextStatus,
        },
      });

      const settings = getPortalSettings(db);
      const awayNotice = maybeSendAwayNotice(
        db,
        convId,
        settings,
        req.member!.id,
        conv.assigned_department_id,
        conv.assigned_employee_id
      );

      const message = db
        .prepare(
          `SELECT id, conversation_id, sender_type, visibility, body, reply_to_message_id, created_at
           FROM member_conversation_messages WHERE id = ?`
        )
        .get(msgIns.lastInsertRowid);

      res.status(201).json({ message, status: nextStatus, awayNotice });
    })
  );

  // POST /api/portal/me/assessments/:id/decision — Member Approve / Deny button on posted Loan Assessment Summary
  router.post(
    '/assessments/:id/decision',
    requireMemberAuth(db, { allowRestricted: false, requireContactVerified: true }),
    asyncHandler((req, res) => {
      const assessmentId = Number(req.params.id);
      if (!Number.isInteger(assessmentId) || assessmentId <= 0) {
        res.status(400).json({ error: 'Invalid loan assessment ID.', code: 'VALIDATION_ERROR' });
        return;
      }

      const schema = z.object({
        decision: z.enum(['approved', 'declined']),
        note: z.string().trim().max(500).optional().default(''),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid assessment response.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      if (parsed.data.note && containsProhibitedFinancialCredential(parsed.data.note)) {
        res.status(400).json({
          error: 'Never include ATM PINs, CVVs, banking passwords, or OTPs in your remarks.',
          code: 'PROHIBITED_SENSITIVE_DATA',
        });
        return;
      }

      const row = db
        .prepare(
          `SELECT a.id, a.assessment_code, a.product_name, a.gross_amount, a.term_months,
                  a.annual_rate_percent, a.net_proceeds, a.monthly_payment, a.decision_status,
                  a.posted_to_conversation_id, a.posted_message_id, a.member_decision,
                  c.id AS conv_id, c.conversation_code, c.subject, c.status AS conv_status,
                  c.member_id AS conv_member_id, c.assigned_department_id, c.assigned_employee_id
           FROM loan_assessments a
           JOIN member_conversations c ON c.id = a.posted_to_conversation_id
           WHERE a.id = ? AND a.posted_message_id IS NOT NULL AND c.member_id = ?`
        )
        .get(assessmentId, req.member!.id) as
        | {
            id: number;
            assessment_code: string;
            product_name: string;
            gross_amount: number;
            term_months: number;
            annual_rate_percent: number;
            net_proceeds: number;
            monthly_payment: number;
            decision_status: string;
            posted_to_conversation_id: number;
            posted_message_id: number;
            member_decision: 'pending' | 'approved' | 'declined';
            conv_id: number;
            conversation_code: string;
            subject: string;
            conv_status: string;
            conv_member_id: number;
            assigned_department_id: number;
            assigned_employee_id: number | null;
          }
        | undefined;

      if (!row) {
        res.status(404).json({
          error: 'Loan assessment not found in your conversations.',
          code: 'NOT_FOUND',
        });
        return;
      }

      if (row.conv_status === 'closed') {
        res.status(409).json({
          error: 'This conversation is closed. Reopen it before submitting a response.',
          code: 'CONVERSATION_CLOSED',
        });
        return;
      }

      if (row.member_decision !== 'pending') {
        res.status(409).json({
          error: `You have already ${row.member_decision === 'approved' ? 'approved' : 'denied'} loan assessment ${row.assessment_code}.`,
          code: 'ALREADY_DECIDED',
        });
        return;
      }

      const { decision, note } = parsed.data;
      const decisionLabel = decision === 'approved' ? 'APPROVED' : 'DENIED';
      const formatMoney = (v: number) =>
        `₱${(Number.isFinite(v) ? v : 0).toLocaleString('en-PH', {
          minimumFractionDigits: 2,
          maximumFractionDigits: 2,
        })}`;

      const confirmLines = [
        `Loan Assessment ${row.assessment_code} — ${decisionLabel} by member.`,
        `Product: ${row.product_name} · Gross: ${formatMoney(row.gross_amount)} · Est. Net Proceeds: ${formatMoney(row.net_proceeds)}`,
      ];
      if (note) {
        confirmLines.push(`Member Note: ${note}`);
      }
      const confirmBody = confirmLines.join('\n');

      const nextStatus =
        row.conv_status === 'waiting_for_member' ? 'waiting_for_department' : row.conv_status;

      const { decisionAt, messageId } = withTransaction(db, () => {
        const nowRow = db.prepare(`SELECT datetime('now') AS now`).get() as { now: string };
        const nowTs = nowRow.now;

        db.prepare(
          `UPDATE loan_assessments
           SET member_decision = ?,
               member_decision_at = ?,
               member_decision_note = ?
           WHERE id = ?`
        ).run(decision, nowTs, note, assessmentId);

        const msgIns = db
          .prepare(
            `INSERT INTO member_conversation_messages
             (conversation_id, sender_type, sender_member_id, visibility, body, reply_to_message_id)
             VALUES (?, 'member', ?, 'public', ?, ?)`
          )
          .run(row.conv_id, req.member!.id, confirmBody, row.posted_message_id);

        db.prepare(
          `UPDATE member_conversations
           SET status = ?,
               last_activity_at = datetime('now'),
               last_member_read_at = datetime('now'),
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(nextStatus, row.conv_id);

        db.prepare(
          `INSERT INTO member_conversation_history
           (conversation_id, actor_type, actor_name, action, from_status, to_status, notes)
           VALUES (?, 'member', ?, ?, ?, ?, ?)`
        ).run(
          row.conv_id,
          req.member!.fullName,
          decision === 'approved' ? 'loan_assessment_approved' : 'loan_assessment_declined',
          row.conv_status,
          nextStatus,
          `Member clicked ${decisionLabel} on loan assessment ${row.assessment_code}${note ? ` — ${note}` : ''}`
        );

        if (row.assigned_employee_id) {
          createNotification(db, {
            userId: row.assigned_employee_id,
            title: `Loan Assessment ${decisionLabel} (${row.assessment_code})`,
            body: `${req.member!.fullName} clicked ${decisionLabel} for ${row.product_name} on "${row.subject}".`,
            category: 'member_comms',
            linkPath: `/member-comms?conv=${row.conv_id}`,
          });
        }

        return { decisionAt: nowTs, messageId: Number(msgIns.lastInsertRowid) };
      });

      const updatedAssessment = {
        id: row.id,
        assessment_code: row.assessment_code,
        product_name: row.product_name,
        gross_amount: row.gross_amount,
        term_months: row.term_months,
        annual_rate_percent: row.annual_rate_percent,
        net_proceeds: row.net_proceeds,
        monthly_payment: row.monthly_payment,
        decision_status: row.decision_status,
        member_decision: decision,
        member_decision_at: decisionAt,
        member_decision_note: note,
      };

      broadcastConversationUpdate({
        memberId: req.member!.id,
        departmentId: row.assigned_department_id,
        assignedEmployeeId: row.assigned_employee_id,
        type: 'message:created',
        conversationId: row.conv_id,
        visibility: 'public',
        payload: {
          message: {
            id: messageId,
            conversation_id: row.conv_id,
            sender_type: 'member',
            sender_name: req.member!.fullName,
            visibility: 'public',
            body: confirmBody,
            reply_to_message_id: row.posted_message_id,
            created_at: new Date().toISOString(),
          },
          assessmentDecision: updatedAssessment,
          status: nextStatus,
        },
      });

      res.json({
        ok: true,
        assessment: updatedAssessment,
        messageId,
        status: nextStatus,
      });
    })
  );

  router.post(
    '/messages/:messageId/reactions',
    requireMemberAuth(db, { allowRestricted: false }),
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
        .prepare(
          `SELECT m.id, m.conversation_id, m.visibility, c.assigned_department_id, c.assigned_employee_id
           FROM member_conversation_messages m
           JOIN member_conversations c ON c.id = m.conversation_id
           WHERE m.id = ? AND c.member_id = ? AND m.visibility = 'public'`
        )
        .get(messageId, req.member!.id) as
        | {
            id: number;
            conversation_id: number;
            visibility: 'public';
            assigned_department_id: number;
            assigned_employee_id: number | null;
          }
        | undefined;

      if (!msg) {
        res.status(404).json({ error: 'Message not found.', code: 'NOT_FOUND' });
        return;
      }

      const existing = db
        .prepare(
          `SELECT id FROM message_reactions
           WHERE message_id = ? AND actor_type = 'member' AND actor_id = ? AND emoji = ?`
        )
        .get(messageId, req.member!.id, parsed.data.emoji) as { id: number } | undefined;

      if (existing) {
        db.prepare('DELETE FROM message_reactions WHERE id = ?').run(existing.id);
      } else {
        db.prepare(
          `INSERT INTO message_reactions (message_id, actor_type, actor_id, actor_name, emoji)
           VALUES (?, 'member', ?, ?, ?)`
        ).run(messageId, req.member!.id, req.member!.fullName, parsed.data.emoji);
      }

      const enriched = enrichMessagesWithQuotesAndReactions(db, [{ id: messageId }], {
        type: 'member',
        id: req.member!.id,
      })[0];

      broadcastConversationUpdate({
        memberId: req.member!.id,
        departmentId: msg.assigned_department_id,
        assignedEmployeeId: msg.assigned_employee_id,
        type: 'reaction:updated',
        conversationId: msg.conversation_id,
        visibility: 'public',
        payload: { messageId, emoji: parsed.data.emoji },
      });

      res.json({ messageId, action: existing ? 'removed' : 'added', reactions: enriched?.reactions || [] });
    })
  );

  router.post(
    '/conversations/:id/rating',
    requireMemberAuth(db, { allowRestricted: false }),
    asyncHandler((req, res) => {
      const convId = Number(req.params.id);
      const schema = z.object({
        rating: z.number().int().min(1).max(5),
        feedback: z.string().trim().max(1000).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Select a rating from 1 to 5 stars.', code: 'VALIDATION_ERROR' });
        return;
      }

      const conv = db
        .prepare('SELECT * FROM member_conversations WHERE id = ? AND member_id = ?')
        .get(convId, req.member!.id) as
        | {
            id: number;
            status: string;
            assigned_department_id: number;
            assigned_employee_id: number | null;
          }
        | undefined;

      if (!conv) {
        res.status(404).json({ error: 'Conversation not found.', code: 'NOT_FOUND' });
        return;
      }

      if (!['resolved', 'closed'].includes(conv.status)) {
        res.status(409).json({
          error: 'Service ratings can be submitted once an inquiry has been resolved or closed.',
          code: 'CONVERSATION_NOT_RESOLVED',
        });
        return;
      }

      const feedback = parsed.data.feedback || '';
      db.prepare(
        `INSERT INTO conversation_ratings (conversation_id, member_id, rating, feedback, created_at, updated_at)
         VALUES (?, ?, ?, ?, datetime('now'), datetime('now'))
         ON CONFLICT(conversation_id) DO UPDATE SET
           rating = excluded.rating,
           feedback = excluded.feedback,
           updated_at = datetime('now')`
      ).run(convId, req.member!.id, parsed.data.rating, feedback);

      db.prepare(
        `INSERT INTO member_conversation_history
         (conversation_id, actor_type, actor_name, action, notes)
         VALUES (?, 'member', ?, 'rating_submitted', ?)`
      ).run(convId, req.member!.fullName, `Member rated service ${parsed.data.rating}/5 stars`);

      broadcastConversationUpdate({
        memberId: req.member!.id,
        departmentId: conv.assigned_department_id,
        assignedEmployeeId: conv.assigned_employee_id,
        type: 'conversation:updated',
        conversationId: convId,
        visibility: 'public',
        payload: { rating: parsed.data.rating },
      });

      const saved = db
        .prepare('SELECT rating, feedback, created_at, updated_at FROM conversation_ratings WHERE conversation_id = ?')
        .get(convId);

      res.json({ rating: saved });
    })
  );

  router.get(
    '/conversations/:id/export.pdf',
    requireMemberAuth(db, { allowRestricted: false }),
    asyncHandler((req, res) => {
      const convId = Number(req.params.id);
      const conv = db
        .prepare(
          `SELECT c.*, cat.name AS category_name, d.name AS department_name
           FROM member_conversations c
           JOIN portal_inquiry_categories cat ON cat.id = c.category_id
           JOIN departments d ON d.id = c.assigned_department_id
           WHERE c.id = ? AND c.member_id = ?`
        )
        .get(convId, req.member!.id) as
        | {
            conversation_code: string;
            subject: string;
            status: string;
            resolution_summary: string;
            created_at: string;
            category_name: string;
            department_name: string;
          }
        | undefined;
      if (!conv) {
        res.status(404).json({ error: 'Conversation not found.', code: 'NOT_FOUND' });
        return;
      }

      const messages = db
        .prepare(
          `SELECT m.sender_type, m.body, m.created_at,
                  CASE
                    WHEN m.sender_type = 'member' THEN ma.full_name
                    WHEN m.sender_type = 'staff' THEN u.full_name
                    ELSE 'QPSTEMPC LINK'
                  END AS sender_name
           FROM member_conversation_messages m
           LEFT JOIN member_accounts ma ON ma.id = m.sender_member_id
           LEFT JOIN users u ON u.id = m.sender_user_id
           WHERE m.conversation_id = ? AND m.visibility = 'public'
           ORDER BY m.created_at ASC, m.id ASC`
        )
        .all(convId) as Array<{ sender_type: string; body: string; created_at: string; sender_name: string }>;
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
        `Conversation: ${conv.conversation_code}`,
        `Member: ${req.member!.fullName}`,
        `Department: ${conv.department_name}`,
        `Service: ${conv.category_name}`,
        `Subject: ${conv.subject}`,
        `Status: ${conv.status}`,
        `Created: ${conv.created_at}`,
      ];
      for (const line of headerLines) {
        doc.text(doc.splitTextToSize(line, pageWidth - left * 2), left, y);
        y += 15;
      }
      if (conv.resolution_summary) {
        doc.text(doc.splitTextToSize(`Resolution: ${conv.resolution_summary}`, pageWidth - left * 2), left, y);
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
        const lines = doc.splitTextToSize(
          `${message.created_at} — ${message.sender_name}: ${message.body}`,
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
          const lines = doc.splitTextToSize(
            `${attachment.created_at} — ${attachment.original_filename} (${attachment.mime_type}, ${attachment.file_size} bytes)`,
            pageWidth - left * 2
          );
          if (y + lines.length * 12 > doc.internal.pageSize.getHeight() - 42) {
            doc.addPage();
            y = 48;
          }
          doc.text(lines, left, y);
          y += lines.length * 12 + 6;
        }
      }

      recordMemberAccountHistory(db, {
        memberId: req.member!.id,
        actorType: 'member',
        actorName: req.member!.fullName,
        action: 'conversation_exported',
        summary: `Exported PDF for ${conv.conversation_code}`,
      });
      const pdfBuffer = Buffer.from(doc.output('arraybuffer'));
      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${conv.conversation_code.replace(/[^A-Za-z0-9_-]/g, '_')}-conversation.pdf"`);
      res.setHeader('Content-Length', String(pdfBuffer.length));
      res.send(pdfBuffer);
    })
  );

  router.post(
    '/conversations/:id/attachments',
    requireMemberAuth(db, { allowRestricted: false, requireContactVerified: true }),
    upload.single('file'),
    asyncHandler((req, res) => {
      const convId = Number(req.params.id);
      const uploadedFile = req.file;
      if (!uploadedFile) {
        res.status(400).json({ error: 'Please select a file to upload.', code: 'FILE_REQUIRED' });
        return;
      }

      const cleanupTemp = () => {
        if (fs.existsSync(uploadedFile.path)) {
          fs.rmSync(uploadedFile.path, { force: true });
        }
      };

      try {
        const conv = db
          .prepare('SELECT * FROM member_conversations WHERE id = ? AND member_id = ?')
          .get(convId, req.member!.id) as
          | {
              id: number;
              status: string;
              assigned_department_id: number;
              assigned_employee_id: number | null;
            }
          | undefined;

        if (!conv) {
          cleanupTemp();
          res.status(404).json({ error: 'Conversation not found.', code: 'NOT_FOUND' });
          return;
        }
        if (conv.status === 'closed') {
          cleanupTemp();
          res.status(409).json({ error: 'Reopen closed conversations before uploading attachments.', code: 'CONVERSATION_CLOSED' });
          return;
        }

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
          recordAuditLog(db, {
            actorEmail: req.member!.email || req.member!.mobileNumber,
            action: 'PORTAL_ATTACHMENT_REJECTED',
            entityType: 'member_conversation',
            entityId: convId,
            details: { reason: validation.code, filename: uploadedFile.originalname },
            ipAddress: req.clientIp,
            severity: 'warning',
          });
          res.status(400).json({ error: validation.error, code: validation.code });
          return;
        }

        // Enforce per-member effective storage quota (lower cap until membership is verified)
        const effectiveQuotaBytes = getEffectiveMemberStorageQuotaBytes(req.member!, settings);
        if (req.member!.storageUsedBytes + uploadedFile.size > effectiveQuotaBytes) {
          cleanupTemp();
          const isUnverified = req.member!.accountStatus !== 'verified_member';
          res.status(413).json({
            error: isUnverified
              ? `Unverified accounts are limited to ${Math.round(effectiveQuotaBytes / (1024 * 1024))} MB of attachment storage. Complete membership verification to unlock the full ${settings.memberStorageQuotaMb} MB quota.`
              : 'Account attachment storage quota exceeded. Contact support if you need additional allowance.',
            code: 'QUOTA_EXCEEDED',
          });
          return;
        }

        const caption = String(req.body?.caption || '').trim().slice(0, 2000);
        if (caption && containsProhibitedFinancialCredential(caption)) {
          cleanupTemp();
          res.status(400).json({
            error: 'For your protection, never share ATM PINs, CVVs, banking passwords, or OTPs in captions.',
            code: 'PROHIBITED_SENSITIVE_DATA',
          });
          return;
        }

        const storedFilename = `${crypto.randomUUID()}.${validation.ext}`;
        const destPath = safeResolveInDir(portalFilesDir, storedFilename);
        const fileBuf = fs.readFileSync(uploadedFile.path);
        const sha256Hash = crypto.createHash('sha256').update(fileBuf).digest('hex');
        fs.writeFileSync(destPath, fileBuf);
        cleanupTemp();

        // Honest AV scan status: never fabricate 'clean' without an active malware-scanning daemon
        const scanStatus = 'scanner_unavailable';
        const safeOriginalName = path.basename(uploadedFile.originalname);
        const msgBody = caption || `Shared attachment: ${safeOriginalName}`;

        let messageId = 0;
        let attId = 0;
        try {
          const txRes = withTransaction(db, () => {
            const mIns = db
              .prepare(
                `INSERT INTO member_conversation_messages
                 (conversation_id, sender_type, sender_member_id, visibility, body)
                 VALUES (?, 'member', ?, 'public', ?)`
              )
              .run(convId, req.member!.id, msgBody);
            const mId = Number(mIns.lastInsertRowid);

            const attIns = db
              .prepare(
                `INSERT INTO member_conversation_attachments
                 (conversation_id, message_id, uploader_type, uploader_member_id, original_filename,
                  stored_filename, mime_type, file_size, sha256_hash, scan_status)
                 VALUES (?, ?, 'member', ?, ?, ?, ?, ?, ?, ?)`
              )
              .run(
                convId,
                mId,
                req.member!.id,
                safeOriginalName,
                storedFilename,
                uploadedFile.mimetype || 'application/octet-stream',
                uploadedFile.size,
                sha256Hash,
                scanStatus
              );

            db.prepare('UPDATE member_accounts SET storage_used_bytes = storage_used_bytes + ? WHERE id = ?').run(
              uploadedFile.size,
              req.member!.id
            );
            db.prepare(
              `UPDATE member_conversations
               SET last_activity_at = datetime('now'),
                   last_member_read_at = datetime('now'),
                   updated_at = datetime('now')
               WHERE id = ?`
            ).run(convId);

            db.prepare(
              `INSERT INTO member_conversation_history
               (conversation_id, actor_type, actor_name, action, notes)
               VALUES (?, 'member', ?, 'attachment_uploaded', ?)`
            ).run(convId, req.member!.fullName, `Uploaded ${safeOriginalName}`);

            return { mId, aId: Number(attIns.lastInsertRowid) };
          });
          messageId = txRes.mId;
          attId = txRes.aId;
        } catch (dbErr) {
          if (fs.existsSync(destPath)) {
            fs.rmSync(destPath, { force: true });
          }
          throw dbErr;
        }

        recordAuditLog(db, {
          actorEmail: req.member!.email || req.member!.mobileNumber,
          action: 'PORTAL_ATTACHMENT_UPLOADED',
          entityType: 'member_conversation_attachment',
          entityId: attId,
          details: { convId, filename: safeOriginalName, size: uploadedFile.size, sha256Hash, scanStatus },
          ipAddress: req.clientIp,
        });

        broadcastConversationUpdate({
          memberId: req.member!.id,
          departmentId: conv.assigned_department_id,
          assignedEmployeeId: conv.assigned_employee_id,
          type: 'attachment:uploaded',
          conversationId: convId,
          visibility: 'public',
          payload: {
            sender_type: 'member',
            sender_name: req.member!.fullName,
            filename: safeOriginalName,
            messageId,
          },
        });

        const attachment = db
          .prepare(
            `SELECT id, conversation_id, message_id, uploader_type, original_filename, mime_type, file_size, scan_status, created_at
             FROM member_conversation_attachments WHERE id = ?`
          )
          .get(attId);
        const message = db
          .prepare(
            `SELECT id, conversation_id, sender_type, visibility, body, created_at
             FROM member_conversation_messages WHERE id = ?`
          )
          .get(messageId);

        res.status(201).json({ attachment, message });
      } catch (err) {
        cleanupTemp();
        throw err;
      }
    })
  );

  router.get(
    '/attachments/:attachmentId',
    asyncHandler((req, res) => {
      const attId = Number(req.params.attachmentId);
      const row = db
        .prepare(
          `SELECT a.*, c.member_id
           FROM member_conversation_attachments a
           JOIN member_conversations c ON c.id = a.conversation_id
           WHERE a.id = ?`
        )
        .get(attId) as
        | {
            id: number;
            member_id: number;
            original_filename: string;
            stored_filename: string;
            mime_type: string;
          }
        | undefined;

      if (!row || row.member_id !== req.member!.id) {
        res.status(404).json({ error: 'Attachment not found or unauthorized.', code: 'NOT_FOUND' });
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
        res.status(404).json({ error: 'Attachment file missing on server.', code: 'FILE_MISSING' });
        return;
      }

      recordAuditLog(db, {
        actorEmail: req.member!.email || req.member!.memberCode,
        action: 'PORTAL_ATTACHMENT_DOWNLOADED',
        entityType: 'member_conversation_attachment',
        entityId: row.id,
        details: { memberId: req.member!.id, filename: row.original_filename },
        ipAddress: extractClientIp(req),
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
    '/conversations/:id/resolve-request',
    asyncHandler((req, res) => {
      const convId = Number(req.params.id);
      const conv = db
        .prepare('SELECT * FROM member_conversations WHERE id = ? AND member_id = ?')
        .get(convId, req.member!.id) as
        | { id: number; status: string; assigned_department_id: number; assigned_employee_id: number | null }
        | undefined;

      if (!conv) {
        res.status(404).json({ error: 'Conversation not found.', code: 'NOT_FOUND' });
        return;
      }
      if (conv.status === 'resolved' || conv.status === 'closed') {
        res.status(409).json({ error: 'Conversation is already resolved or closed.', code: 'ALREADY_RESOLVED' });
        return;
      }

      db.prepare(
        `UPDATE member_conversations
         SET status = 'resolved', resolved_at = datetime('now'),
             resolution_summary = 'Marked resolved by cooperative member',
             last_activity_at = datetime('now'), updated_at = datetime('now')
         WHERE id = ?`
      ).run(convId);

      db.prepare(
        `INSERT INTO member_conversation_history
         (conversation_id, actor_type, actor_name, action, from_status, to_status, notes)
         VALUES (?, 'member', ?, 'resolved', ?, 'resolved', 'Member confirmed resolution')`
      ).run(convId, req.member!.fullName, conv.status);

      broadcastConversationUpdate({
        memberId: req.member!.id,
        departmentId: conv.assigned_department_id,
        assignedEmployeeId: conv.assigned_employee_id,
        type: 'conversation:updated',
        conversationId: convId,
        visibility: 'public',
        payload: { status: 'resolved' },
      });

      res.json({ status: 'resolved' });
    })
  );

  router.post(
    '/conversations/:id/reopen',
    requireMemberAuth(db, { allowRestricted: false, requireContactVerified: true }),
    asyncHandler((req, res) => {
      const convId = Number(req.params.id);
      const reason = String(req.body?.reason || '').trim() || 'Follow-up requested by member';

      const conv = db
        .prepare(
          `SELECT c.*, cat.allow_member_reopen, cat.reopen_window_days, cat.requires_verified_member, cat.name as category_name
           FROM member_conversations c
           JOIN portal_inquiry_categories cat ON cat.id = c.category_id
           WHERE c.id = ? AND c.member_id = ?`
        )
        .get(convId, req.member!.id) as
        | {
            id: number;
            conversation_code: string;
            status: string;
            resolved_at: string | null;
            closed_at: string | null;
            allow_member_reopen: number;
            reopen_window_days: number;
            requires_verified_member: number;
            category_name: string;
            assigned_department_id: number;
            assigned_employee_id: number | null;
          }
        | undefined;

      if (!conv) {
        res.status(404).json({ error: 'Conversation not found.', code: 'NOT_FOUND' });
        return;
      }
      if (conv.requires_verified_member && req.member!.accountStatus !== 'verified_member') {
        res.status(403).json({
          error: `Verified cooperative membership is required before reopening "${conv.category_name}" inquiries.`,
          code: 'MEMBERSHIP_VERIFICATION_REQUIRED',
        });
        return;
      }
      if (!['resolved', 'closed'].includes(conv.status)) {
        res.status(409).json({ error: 'Only resolved or closed conversations can be reopened.', code: 'INVALID_STATUS' });
        return;
      }
      if (!conv.allow_member_reopen) {
        res.status(403).json({ error: 'This inquiry category does not permit self-service reopening. Start a new conversation.', code: 'REOPEN_DISABLED' });
        return;
      }

      const referenceTs = conv.closed_at || conv.resolved_at;
      if (referenceTs && conv.reopen_window_days > 0) {
        const refMs = new Date(referenceTs.includes('T') ? referenceTs : referenceTs.replace(' ', 'T') + 'Z').getTime();
        const ageDays = (Date.now() - refMs) / (1000 * 60 * 60 * 24);
        if (ageDays > conv.reopen_window_days) {
          res.status(403).json({
            error: `Reopen window (${conv.reopen_window_days} days) has elapsed. Please start a new conversation.`,
            code: 'REOPEN_WINDOW_EXPIRED',
          });
          return;
        }
      }

      const settings = getPortalSettings(db);
      const limitViolation = checkOpenTicketLimitViolation(
        db,
        req.member!,
        conv.assigned_department_id,
        settings,
        convId
      );
      if (limitViolation) {
        res.status(limitViolation.status).json({
          error: limitViolation.error,
          code: limitViolation.code,
          limit: limitViolation.limit,
          currentOpenCount: limitViolation.currentOpenCount,
          activeConversation: limitViolation.activeConversation,
          activeConversations: limitViolation.activeConversations,
          details: {
            limit: limitViolation.limit,
            currentOpenCount: limitViolation.currentOpenCount,
            activeConversation: limitViolation.activeConversation,
            activeConversations: limitViolation.activeConversations,
          },
        });
        return;
      }

      db.prepare(
        `UPDATE member_conversations
         SET status = 'reopened', reopened_at = datetime('now'),
             reopen_count = reopen_count + 1,
             last_activity_at = datetime('now'), updated_at = datetime('now')
         WHERE id = ?`
      ).run(convId);

      db.prepare(
        `INSERT INTO member_conversation_messages
         (conversation_id, sender_type, sender_member_id, visibility, body)
         VALUES (?, 'member', ?, 'public', ?)`
      ).run(convId, req.member!.id, `Reopened conversation: ${reason}`);

      db.prepare(
        `INSERT INTO member_conversation_history
         (conversation_id, actor_type, actor_name, action, from_status, to_status, notes)
         VALUES (?, 'member', ?, 'reopened', ?, 'reopened', ?)`
      ).run(convId, req.member!.fullName, conv.status, reason);

      broadcastConversationUpdate({
        memberId: req.member!.id,
        departmentId: conv.assigned_department_id,
        assignedEmployeeId: conv.assigned_employee_id,
        type: 'conversation:updated',
        conversationId: convId,
        visibility: 'public',
        payload: { status: 'reopened' },
      });

      res.json({ status: 'reopened' });
    })
  );

  /* ------------- RA 10173 DATA SUBJECT RIGHTS (ACCESS / PORTABILITY / ERASURE) ------------- */

  router.get(
    '/data-export',
    asyncHandler((req, res) => {
      const m = req.member!;
      const profile = db
        .prepare(
          `SELECT id, member_code, mobile_number, email, full_name, membership_number,
                  date_of_birth, address, occupation_or_agency, branch_or_office,
                  account_status, mobile_verified, email_verified, mfa_enabled,
                  terms_accepted_at, privacy_accepted_at, created_at, updated_at
           FROM member_accounts WHERE id = ?`
        )
        .get(m.id);

      const conversations = db
        .prepare(
          `SELECT id, conversation_code, subject, status, priority, created_at, resolved_at, closed_at
           FROM member_conversations WHERE member_id = ? ORDER BY id ASC`
        )
        .all(m.id);

      // Strictly export ONLY public messages (never internal staff coordination notes)
      const messages = db
        .prepare(
          `SELECT msg.id, msg.conversation_id, msg.sender_type, msg.body, msg.created_at
           FROM member_conversation_messages msg
           JOIN member_conversations c ON c.id = msg.conversation_id
           WHERE c.member_id = ? AND msg.visibility = 'public'
           ORDER BY msg.id ASC`
        )
        .all(m.id);

      const attachments = db
        .prepare(
          `SELECT a.id, a.conversation_id, a.original_filename, a.mime_type, a.file_size, a.sha256_hash, a.created_at
           FROM member_conversation_attachments a
           JOIN member_conversations c ON c.id = a.conversation_id
           WHERE c.member_id = ?
           ORDER BY a.id ASC`
        )
        .all(m.id);

      const notifications = db
        .prepare(
          `SELECT id, title, body, category, is_read, created_at
           FROM member_notifications WHERE member_id = ? ORDER BY id DESC LIMIT 200`
        )
        .all(m.id);

      const loginHistory = db
        .prepare(
          `SELECT id, event_type, ip_address, user_agent, created_at
           FROM member_login_history WHERE member_id = ? ORDER BY id DESC LIMIT 100`
        )
        .all(m.id);

      const privacyRequests = db
        .prepare(
          `SELECT id, request_code, request_type, reason, status, resolution_notes, created_at, updated_at
           FROM member_privacy_requests WHERE member_id = ? ORDER BY id DESC`
        )
        .all(m.id);

      const loanAssessments = db
        .prepare(
          `SELECT id, assessment_code, product_id, product_name, borrower_category, gross_amount,
                  term_months, annual_rate_percent, net_proceeds, monthly_payment, decision_status,
                  member_decision, member_decision_at, member_decision_note, created_at
           FROM loan_assessments
           WHERE member_id = ?
           ORDER BY id DESC`
        )
        .all(m.id);

      const remittanceConfirmations = db
        .prepare(
          `SELECT id, conversation_id, voucher_number, gross_amount, transaction_fee, net_amount,
                  reference_number, recipient_name, sender_name, remittance_channel, notes, created_at
           FROM remittance_confirmations
           WHERE member_id = ?
           ORDER BY id DESC`
        )
        .all(m.id);

      const broadcastContacts = db
        .prepare(
          `SELECT id, full_name, membership_number, mobile_number, email, area_municipality, branch, district,
                  membership_status, source, created_at, updated_at
           FROM broadcast_contacts
           WHERE member_account_id = ?
              OR (mobile_number != '' AND mobile_number = ?)
              OR (? != '' AND LOWER(email) = LOWER(?))
              OR (? != '' AND membership_number = ?)`
        )
        .all(
          m.id,
          m.mobileNumber || '',
          m.email || '',
          m.email || '',
          m.membershipNumber || '',
          m.membershipNumber || ''
        );

      const broadcastOptOuts = db
        .prepare(
          `SELECT id, category, channel, mobile_number, email, reason, created_at
           FROM broadcast_opt_outs
           WHERE member_account_id = ?
              OR (mobile_number != '' AND mobile_number = ?)
              OR (? != '' AND LOWER(email) = LOWER(?))`
        )
        .all(m.id, m.mobileNumber || '', m.email || '', m.email || '');

      recordAuditLog(db, {
        actorEmail: m.email || m.mobileNumber,
        action: 'MEMBER_DSAR_DATA_EXPORTED',
        entityType: 'member_account',
        entityId: m.id,
        ipAddress: req.clientIp,
      });

      res.setHeader('Content-Disposition', `attachment; filename="qpstempc-member-data-${m.memberCode}.json"`);
      res.json({
        exportedAt: new Date().toISOString(),
        framework: 'Philippine Data Privacy Act of 2012 (Republic Act No. 10173)',
        profile,
        conversations,
        messages,
        attachments,
        loanAssessments,
        remittanceConfirmations,
        broadcastContacts,
        broadcastOptOuts,
        notifications,
        loginHistory,
        privacyRequests,
      });
    })
  );

  router.get(
    '/privacy-requests',
    asyncHandler((req, res) => {
      const requests = db
        .prepare(
          `SELECT id, request_code, request_type, reason, status, resolution_notes, created_at, updated_at
           FROM member_privacy_requests WHERE member_id = ? ORDER BY id DESC`
        )
        .all(req.member!.id);
      res.json({ requests });
    })
  );

  router.post(
    '/privacy-requests',
    asyncHandler((req, res) => {
      const schema = z.object({
        requestType: z.enum(['data_export', 'rectification', 'erasure', 'objection']),
        reason: z.string().trim().min(5, 'Describe your privacy request').max(1500),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid privacy request', code: 'VALIDATION_ERROR' });
        return;
      }

      const m = req.member!;
      const requestCode = generateSequentialCode(db, 'DSR', 'member_privacy_requests', 'request_code');
      const ins = db
        .prepare(
          `INSERT INTO member_privacy_requests (request_code, member_id, request_type, reason)
           VALUES (?, ?, ?, ?)`
        )
        .run(requestCode, m.id, parsed.data.requestType, parsed.data.reason);

      recordMemberAccountHistory(db, {
        memberId: m.id,
        actorType: 'member',
        actorName: m.fullName,
        action: 'PRIVACY_REQUEST_SUBMITTED',
        summary: `Submitted RA 10173 ${parsed.data.requestType} request (${requestCode}).`,
      });

      recordAuditLog(db, {
        actorEmail: m.email || m.mobileNumber,
        action: 'MEMBER_PRIVACY_REQUEST_SUBMITTED',
        entityType: 'member_privacy_request',
        entityId: Number(ins.lastInsertRowid),
        details: { requestCode, requestType: parsed.data.requestType },
        ipAddress: req.clientIp,
        severity: 'security',
      });

      res.status(201).json({
        request: db
          .prepare('SELECT * FROM member_privacy_requests WHERE id = ?')
          .get(ins.lastInsertRowid),
      });
    })
  );

  router.post(
    '/announcements/:id/acknowledge',
    asyncHandler((req, res) => {
      const announcementId = Number(req.params.id);
      const announcement = db
        .prepare(
          `SELECT id, title FROM portal_announcements
           WHERE id = ? AND approval_status = 'published'`
        )
        .get(announcementId) as { id: number; title: string } | undefined;
      if (!announcement) {
        res.status(404).json({ error: 'Announcement not found.', code: 'NOT_FOUND' });
        return;
      }
      db.prepare(
        `INSERT INTO member_announcement_acknowledgments
         (announcement_id, member_id, acknowledged_at)
         VALUES (?, ?, datetime('now'))
         ON CONFLICT(announcement_id, member_id) DO UPDATE SET
           acknowledged_at = excluded.acknowledged_at`
      ).run(announcementId, req.member!.id);
      res.json({ acknowledged: true, announcementId, title: announcement.title });
    })
  );

  router.get(
    '/announcements/acknowledgments',
    asyncHandler((req, res) => {
      const rows = db
        .prepare(
          `SELECT announcement_id, acknowledged_at
           FROM member_announcement_acknowledgments
           WHERE member_id = ?
           ORDER BY acknowledged_at DESC`
        )
        .all(req.member!.id);
      res.json({ acknowledgments: rows });
    })
  );

  router.get(
    '/appointments',
    asyncHandler((req, res) => {
      const appointments = db
        .prepare(
          `SELECT a.id, a.appointment_code, a.appointment_type, a.subject, a.notes,
                  a.appointment_date, a.appointment_time, a.status, a.staff_notes,
                  a.created_at, a.updated_at,
                  d.name AS department_name, d.code AS department_code,
                  u.full_name AS staff_name
           FROM member_appointments a
           JOIN departments d ON d.id = a.department_id
           LEFT JOIN users u ON u.id = a.staff_user_id
           WHERE a.member_id = ?
           ORDER BY a.appointment_date DESC, a.appointment_time DESC`
        )
        .all(req.member!.id);
      const departments = db
        .prepare(
          `SELECT id, code, name
           FROM departments
           WHERE status = 'active'
           ORDER BY name ASC`
        )
        .all();
      res.json({ appointments, departments });
    })
  );

  router.post(
    '/appointments',
    asyncHandler((req, res) => {
      const schema = z.object({
        departmentId: z.number().int().positive(),
        appointmentType: z.enum(['consultation', 'verification', 'payment', 'loan', 'dormitel', 'other']).default('consultation'),
        subject: z.string().trim().min(3).max(240),
        notes: z.string().trim().max(1500).optional(),
        appointmentDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        appointmentTime: z.string().regex(/^\d{2}:\d{2}$/),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid appointment details.', code: 'VALIDATION_ERROR' });
        return;
      }
      const department = db
        .prepare('SELECT id, name, code FROM departments WHERE id = ? AND status = ?')
        .get(parsed.data.departmentId, 'active') as { id: number; name: string; code: string } | undefined;
      if (!department) {
        res.status(404).json({ error: 'Department not found.', code: 'DEPARTMENT_NOT_FOUND' });
        return;
      }
      const appointmentCode = generateSequentialCode(db, 'APT', 'member_appointments', 'appointment_code');
      const ins = db
        .prepare(
          `INSERT INTO member_appointments
           (appointment_code, member_id, department_id, appointment_type, subject, notes, appointment_date, appointment_time)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          appointmentCode,
          req.member!.id,
          department.id,
          parsed.data.appointmentType,
          parsed.data.subject,
          parsed.data.notes || '',
          parsed.data.appointmentDate,
          parsed.data.appointmentTime
        );
      const appointment = db
        .prepare(
          `SELECT a.*, d.name AS department_name, d.code AS department_code
           FROM member_appointments a
           JOIN departments d ON d.id = a.department_id
           WHERE a.id = ?`
        )
        .get(ins.lastInsertRowid);
      res.status(201).json({ appointment });
    })
  );

  return router;
}
