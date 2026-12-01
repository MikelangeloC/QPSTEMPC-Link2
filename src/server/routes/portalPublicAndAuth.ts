import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router } from 'express';
import { z } from 'zod';
import { getSubcategoriesForCategory } from '../../lib/inquirySubcategories.ts';
import {
  createDefaultLoanProductConfiguration,
  normalizeLoanProductConfiguration,
  type GeneralLoanRules,
  type LoanProductDefinition,
} from '../../lib/loanCalculatorEngine.ts';
import { mergeSiteContent } from '../../lib/siteContent.ts';
import type { AppConfig } from '../config.ts';
import type { AppDb } from '../db/connection.ts';
import { createRateLimiter, extractClientIp, generateSequentialCode, recordAuditLog } from '../middleware/auth.ts';
import { asyncHandler } from '../middleware/errorHandler.ts';
import {
  createMemberNotification,
  recordMemberAccountHistory,
  recordMemberLoginEvent,
  requireMemberAuth,
} from '../middleware/memberAuth.ts';
import {
  disconnectSocketsByAccount,
  disconnectSocketsBySession,
} from '../realtime/wsHub.ts';
import {
  decryptSensitive,
  generateOpaqueToken,
  hashPasswordAsync,
  hashToken,
  safeResolveInDir,
  safeTimingEqualHex,
  verifyPasswordAsync,
  verifyTotpCode,
} from '../security/crypto.ts';
import {
  clearSessionCookie,
  extractAuthToken,
  MEMBER_SESSION_COOKIE,
  setSessionCookie,
} from '../security/sessionCookies.ts';
import {
  getMessagingProviderStatus,
  sendEmail,
  sendSms,
} from '../services/messagingService.ts';

const DUMMY_MEMBER_PW_HASH =
  'scrypt$00112233445566778899aabbccddeeff$' + '00'.repeat(64);

function normalizeMobile(raw: string): string {
  const cleaned = raw.replace(/[\s()-]/g, '').trim();
  if (/^09\d{9}$/.test(cleaned)) {
    return '+63' + cleaned.slice(1);
  }
  if (/^639\d{9}$/.test(cleaned)) {
    return '+' + cleaned;
  }
  return cleaned;
}

function getChannelConfigState(channel: 'mobile' | 'email') {
  const providers = getMessagingProviderStatus();
  if (channel === 'mobile') {
    return {
      integrationCode: 'sms_gateway',
      configured: providers.sms.configured,
      provider: providers.sms.provider,
      status: providers.sms.configured ? 'active' : 'unconfigured',
      notice: providers.sms.summary,
    };
  }
  return {
    integrationCode: 'smtp_mail',
    configured: providers.email.configured,
    provider: providers.email.provider,
    status: providers.email.configured ? 'active' : 'unconfigured',
    notice: providers.email.summary,
  };
}

async function issueOtpChallenge(
  db: AppDb,
  config: AppConfig,
  memberId: number,
  channel: 'mobile' | 'email',
  target: string,
  purpose: 'contact_verify' | 'password_reset' | 'mfa_step_up'
) {
  const rawCode = String(crypto.randomInt(100000, 1000000));
  const codeHash = hashToken(`${purpose}:${target}:${rawCode}`);
  const expiresAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
  const chanState = getChannelConfigState(channel);

  const purposeText =
    purpose === 'password_reset'
      ? 'password recovery'
      : purpose === 'mfa_step_up'
        ? 'account security verification'
        : 'contact verification';

  let deliveryStatus: 'sent' | 'failed' | 'provider_unconfigured' = 'provider_unconfigured';
  let deliveryNotice = chanState.notice;
  let providerName: string = chanState.provider;

  if (chanState.configured) {
    if (channel === 'mobile') {
      const smsRes = await sendSms({
        to: target,
        purpose: 'otp',
        message: `QPSTEMPC LINK: Your ${purposeText} code is ${rawCode}. Valid for 15 minutes. Never share this code with anyone, including cooperative staff.`,
      });
      deliveryStatus = smsRes.status;
      providerName = smsRes.provider;
      deliveryNotice = smsRes.ok
        ? `Verification code sent via ${chanState.provider.toUpperCase()}.`
        : `SMS delivery error (${smsRes.error || 'gateway error'}). Please retry or contact Member Services.`;
    } else {
      const emailRes = await sendEmail({
        to: target,
        subject: `QPSTEMPC LINK — Your ${purposeText} code`,
        text: `Your QPSTEMPC LINK ${purposeText} code is: ${rawCode}\n\nThis code expires in 15 minutes. Never share this code with anyone, including cooperative staff.\n\nIf you did not request this code, you may safely ignore this message.`,
      });
      deliveryStatus = emailRes.status;
      providerName = emailRes.provider;
      deliveryNotice = emailRes.ok
        ? `Verification code sent via ${chanState.provider.toUpperCase()}.`
        : `Email delivery error (${emailRes.error || 'transport error'}). Please retry or use mobile OTP.`;
    }
  }

  db.prepare(
    `UPDATE member_otp_challenges
     SET consumed_at = datetime('now')
     WHERE member_id = ? AND purpose = ? AND consumed_at IS NULL`
  ).run(memberId, purpose);

  const res = db
    .prepare(
      `INSERT INTO member_otp_challenges
       (member_id, channel, target, purpose, code_hash, expires_at, delivery_status)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    )
    .run(memberId, channel, target, purpose, codeHash, expiresAt, deliveryStatus);

  // Never expose password_reset OTP codes in HTTP responses unless explicitly opted in
  // (e.g., isolated automated tests or ALLOW_SANDBOX_RECOVERY_OTP=true in non-production).
  const allowSandboxCode =
    purpose === 'password_reset'
      ? deliveryStatus === 'provider_unconfigured' && config.allowSandboxRecoveryOtp
      : deliveryStatus === 'provider_unconfigured' && config.nodeEnv !== 'production';

  return {
    challengeId: Number(res.lastInsertRowid),
    expiresAt,
    channel,
    provider: providerName,
    deliveryStatus,
    deliveryNotice,
    sandboxVerificationCode: allowSandboxCode ? rawCode : undefined,
  };
}

export function createPortalPublicAndAuthRouter(db: AppDb, config: AppConfig): Router {
  const router = Router();
  const authLimiter = createRateLimiter(15 * 60 * 1000, 60);

  /* ------------------------- PUBLIC PORTAL ENDPOINTS ------------------------- */

  router.get(
    '/public/overview',
    asyncHandler((_req, res) => {
      const categories = (
        db
          .prepare(
            `SELECT c.id, c.slug, c.name, c.description, c.priority_default,
                    c.sla_first_response_hours, c.sla_resolution_hours, c.requires_verified_member,
                    d.name as department_name
             FROM portal_inquiry_categories c
             JOIN departments d ON d.id = c.default_department_id
             WHERE c.is_active = 1
             ORDER BY c.sort_order ASC, c.id ASC`
          )
          .all() as Array<Record<string, unknown> & { slug: string }>
      ).map((cat) => ({
        ...cat,
        subcategories: getSubcategoriesForCategory(cat.slug),
      }));

      const announcements = db
        .prepare(
          `SELECT id, title, summary, body, audience, priority, is_pinned, published_at
           FROM portal_announcements
           WHERE approval_status = 'published'
             AND audience = 'all'
             AND (expires_at IS NULL OR expires_at > datetime('now'))
           ORDER BY is_pinned DESC, published_at DESC
           LIMIT 5`
        )
        .all();

      const helpArticles = db
        .prepare(
          `SELECT id, slug, title, category, article_type, summary, content_markdown
           FROM portal_help_articles
           WHERE approval_status = 'published' AND is_public = 1
           ORDER BY sort_order ASC, id ASC
           LIMIT 6`
        )
        .all();

      const smsState = getChannelConfigState('mobile');
      const smtpState = getChannelConfigState('email');

      const siteContentRow = db
        .prepare(`SELECT content_json, updated_at FROM portal_site_content WHERE section_key = 'homepage'`)
        .get() as { content_json: string; updated_at: string } | undefined;
      let parsedSiteContent: unknown = null;
      if (siteContentRow?.content_json) {
        try {
          parsedSiteContent = JSON.parse(siteContentRow.content_json);
        } catch {
          parsedSiteContent = null;
        }
      }

      res.json({
        cooperativeName: 'QPSTEMPC',
        portalTitle: 'QPSTEMPC LINK Member Portal',
        siteContent: mergeSiteContent(parsedSiteContent),
        siteContentUpdatedAt: siteContentRow?.updated_at ?? null,
        categories,
        announcements,
        helpArticles,
        integrationNotices: {
          smsConfigured: smsState.configured,
          smsProvider: smsState.provider,
          emailConfigured: smtpState.configured,
          emailProvider: smtpState.provider,
        },
      });
    })
  );

  // Public read-only CMS image serving (strict random filename + DB metadata check + nosniff)
  const SAFE_CMS_FILENAME_RE = /^cms-[a-f0-9]{24}\.(jpg|png|webp)$/;
  router.get(
    '/public/cms-media/:filename',
    asyncHandler((req, res) => {
      const filename = String(req.params.filename || '').trim();
      if (!SAFE_CMS_FILENAME_RE.test(filename)) {
        res.status(404).json({ error: 'Media asset not found.', code: 'NOT_FOUND' });
        return;
      }

      const row = db
        .prepare('SELECT filename, mime_type FROM portal_cms_media WHERE filename = ?')
        .get(filename) as { filename: string; mime_type: string } | undefined;
      if (!row) {
        res.status(404).json({ error: 'Media asset not found.', code: 'NOT_FOUND' });
        return;
      }

      const cmsMediaDir = path.join(config.storageRoot, 'cms-media');
      const fullPath = safeResolveInDir(cmsMediaDir, row.filename);
      if (!fullPath || !fs.existsSync(fullPath)) {
        res.status(404).json({ error: 'Media asset file not found.', code: 'NOT_FOUND' });
        return;
      }

      res.setHeader('Content-Type', row.mime_type);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'public, max-age=86400');
      res.sendFile(fullPath);
    })
  );

  // Public read-only active loan product catalog & rules for Self-Service Member/Public Loan Estimator
  router.get(
    '/public/loan-config',
    asyncHandler((_req, res) => {
      const row = db
        .prepare(
          `SELECT version, general_rules_json, products_json, updated_at
           FROM loan_product_configs
           ORDER BY version DESC
           LIMIT 1`
        )
        .get() as
        | {
            version: number;
            general_rules_json: string;
            products_json: string;
            updated_at: string;
          }
        | undefined;

      let cfg = createDefaultLoanProductConfiguration();
      if (row) {
        try {
          const parsedRules = JSON.parse(row.general_rules_json) as GeneralLoanRules;
          const parsedProducts = JSON.parse(row.products_json) as LoanProductDefinition[];
          cfg = normalizeLoanProductConfiguration({
            version: row.version,
            updatedAt: row.updated_at,
            generalRules: parsedRules,
            products: parsedProducts,
          });
        } catch {
          cfg = createDefaultLoanProductConfiguration();
        }
      }

      res.json({
        config: {
          ...cfg,
          products: cfg.products.filter((p) => p.status === 'active'),
        },
      });
    })
  );

  router.get(
    '/public/categories',
    asyncHandler((_req, res) => {
      const categories = (
        db
          .prepare(
            `SELECT c.id, c.slug, c.name, c.description, c.priority_default,
                    c.sla_first_response_hours, c.sla_resolution_hours,
                    c.allow_member_reopen, c.reopen_window_days, c.requires_verified_member,
                    d.id as department_id, d.name as department_name
             FROM portal_inquiry_categories c
             JOIN departments d ON d.id = c.default_department_id
             WHERE c.is_active = 1
             ORDER BY c.sort_order ASC, c.id ASC`
          )
          .all() as Array<Record<string, unknown> & { slug: string }>
      ).map((cat) => ({
        ...cat,
        subcategories: getSubcategoriesForCategory(cat.slug),
      }));
      res.json({ categories });
    })
  );

  router.get(
    '/public/help',
    asyncHandler((req, res) => {
      const q = String(req.query.q || '').trim().toLowerCase();
      const category = String(req.query.category || '').trim();
      const where: string[] = ["approval_status = 'published'", 'is_public = 1'];
      const params: Array<string> = [];

      if (category) {
        where.push('category = ?');
        params.push(category);
      }
      if (q) {
        where.push('(lower(title) LIKE ? OR lower(summary) LIKE ? OR lower(content_markdown) LIKE ?)');
        params.push(`%${q}%`, `%${q}%`, `%${q}%`);
      }

      const articles = db
        .prepare(
          `SELECT id, slug, title, category, article_type, summary, content_markdown, updated_at
           FROM portal_help_articles
           WHERE ${where.join(' AND ')}
           ORDER BY sort_order ASC, id ASC`
        )
        .all(...params);

      res.json({ articles });
    })
  );

  router.get(
    '/public/announcements',
    asyncHandler((req, res) => {
      // Optionally allow verified member session (Bearer header or HttpOnly cookie) to also view verified_members announcements
      let includeVerifiedOnly = false;
      const extracted = extractAuthToken(req, MEMBER_SESSION_COOKIE);
      if (extracted) {
        const tokenHash = hashToken(extracted.token);
        const m = db
          .prepare(
            `SELECT m.account_status
             FROM member_sessions s
             JOIN member_accounts m ON m.id = s.member_id
             WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > datetime('now')`
          )
          .get(tokenHash) as { account_status: string } | undefined;
        if (m?.account_status === 'verified_member') {
          includeVerifiedOnly = true;
        }
      }

      const rows = db
        .prepare(
          `SELECT id, title, summary, body, audience, priority, is_pinned, published_at, expires_at
           FROM portal_announcements
           WHERE approval_status = 'published'
             ${includeVerifiedOnly ? '' : "AND audience = 'all'"}
             AND (expires_at IS NULL OR expires_at > datetime('now'))
           ORDER BY is_pinned DESC, published_at DESC`
        )
        .all();

      res.json({ announcements: rows });
    })
  );

  /* -------------------------- MEMBER AUTH ENDPOINTS -------------------------- */

  const registerSchema = z
    .object({
      fullName: z.string().trim().min(2, 'Full name is required').max(150),
      mobileNumber: z.string().trim().min(10, 'Enter a valid mobile number').max(25),
      email: z.string().trim().email('Invalid email address').optional().or(z.literal('')),
      password: z
        .string()
        .min(10, 'Password must be at least 10 characters')
        .max(128)
        .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), 'Password must include letters and numbers'),
      confirmPassword: z.string(),
      acceptTerms: z.literal(true, { message: 'You must accept the Member Portal Terms of Use' }),
      acceptPrivacy: z.literal(true, { message: 'You must acknowledge the Data Privacy Notice (RA 10173)' }),
    })
    .refine((d) => d.password === d.confirmPassword, {
      message: 'Password and confirmation do not match',
      path: ['confirmPassword'],
    });

  router.post(
    '/auth/register',
    authLimiter,
    asyncHandler(async (req, res) => {
      const parsed = registerSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid registration details',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      const data = parsed.data;
      const mobile = normalizeMobile(data.mobileNumber);
      if (!/^\+?\d{10,15}$/.test(mobile)) {
        res.status(400).json({
          error: 'Please enter a valid 10- to 15-digit mobile number (e.g., 09171234567).',
          code: 'INVALID_MOBILE',
        });
        return;
      }
      const email = data.email ? data.email.toLowerCase() : null;

      const existingMobile = db
        .prepare('SELECT id FROM member_accounts WHERE mobile_number = ?')
        .get(mobile);
      if (existingMobile) {
        res.status(409).json({ error: 'An account with this mobile number already exists.', code: 'MOBILE_EXISTS' });
        return;
      }

      if (email) {
        const existingEmail = db.prepare('SELECT id FROM member_accounts WHERE email = ?').get(email);
        if (existingEmail) {
          res.status(409).json({ error: 'An account with this email address already exists.', code: 'EMAIL_EXISTS' });
          return;
        }
      }

      const memberCode = generateSequentialCode(db, 'MBR', 'member_accounts', 'member_code');
      const pwHash = await hashPasswordAsync(data.password);
      const quotaBytesRow = db
        .prepare("SELECT value FROM portal_settings WHERE key = 'member_storage_quota_mb'")
        .get() as { value: string } | undefined;
      const quotaBytes = Math.max(5, Number(quotaBytesRow?.value || 50)) * 1024 * 1024;

      const insert = db
        .prepare(
          `INSERT INTO member_accounts
           (member_code, mobile_number, email, password_hash, full_name, account_status,
            terms_accepted_at, privacy_accepted_at, storage_quota_bytes)
           VALUES (?, ?, ?, ?, ?, 'registered', datetime('now'), datetime('now'), ?)`
        )
        .run(memberCode, mobile, email, pwHash, data.fullName, quotaBytes);

      const memberId = Number(insert.lastInsertRowid);

      db.prepare('INSERT INTO member_notification_preferences (member_id) VALUES (?)').run(memberId);

      // Issue initial session token so member goes straight into Step 2 (OTP Contact Verification)
      const token = generateOpaqueToken(32);
      const expiresAt = new Date(Date.now() + config.sessionTtlHours * 3600 * 1000).toISOString();
      const ip = extractClientIp(req);
      const ua = String(req.headers['user-agent'] || '');

      db.prepare(
        `INSERT INTO member_sessions (member_id, token_hash, ip_address, user_agent, expires_at)
         VALUES (?, ?, ?, ?, ?)`
      ).run(memberId, hashToken(token), ip, ua, expiresAt);

      const otp = await issueOtpChallenge(db, config, memberId, 'mobile', mobile, 'contact_verify');

      createMemberNotification(db, {
        memberId,
        title: 'Welcome to QPSTEMPC LINK Member Portal',
        body: 'Your account has been created. Please verify your mobile number via OTP and submit your membership details.',
        category: 'registration',
        linkPath: '/portal/verify-contact',
      });

      recordMemberAccountHistory(db, {
        memberId,
        actorType: 'member',
        actorName: data.fullName,
        action: 'ACCOUNT_REGISTERED',
        summary: 'Self-service member portal account created and Privacy/Terms accepted.',
      });

      recordAuditLog(db, {
        actorEmail: email || mobile,
        action: 'MEMBER_REGISTERED',
        entityType: 'member_account',
        entityId: memberId,
        details: { memberCode, mobile },
        ipAddress: ip,
      });

      setSessionCookie(req, res, MEMBER_SESSION_COOKIE, token, config.sessionTtlHours);
      res.status(201).json({
        token,
        expiresAt,
        member: {
          id: memberId,
          memberCode,
          fullName: data.fullName,
          mobileNumber: mobile,
          email,
          accountStatus: 'registered',
          mobileVerified: false,
          emailVerified: false,
        },
        otpChallenge: otp,
      });
    })
  );

  router.post(
    '/auth/otp/send',
    authLimiter,
    requireMemberAuth(db),
    asyncHandler(async (req, res) => {
      const schema = z.object({ channel: z.enum(['mobile', 'email']).default('mobile') });
      const parsed = schema.safeParse(req.body || {});
      if (!parsed.success) {
        res.status(400).json({ error: 'Invalid OTP channel', code: 'VALIDATION_ERROR' });
        return;
      }

      const channel = parsed.data.channel;
      const target = channel === 'mobile' ? req.member!.mobileNumber : req.member!.email;
      if (!target) {
        res.status(400).json({
          error: 'No email address is registered on this account. Use mobile OTP verification.',
          code: 'NO_EMAIL_TARGET',
        });
        return;
      }

      const challenge = await issueOtpChallenge(db, config, req.member!.id, channel, target, 'contact_verify');
      res.json({ otpChallenge: challenge });
    })
  );

  router.post(
    '/auth/otp/verify',
    authLimiter,
    requireMemberAuth(db),
    asyncHandler((req, res) => {
      const schema = z.object({
        channel: z.enum(['mobile', 'email']).default('mobile'),
        code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit verification code'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid verification code format',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      const { channel, code } = parsed.data;
      const target = channel === 'mobile' ? req.member!.mobileNumber : req.member!.email;
      if (!target) {
        res.status(400).json({ error: 'Verification target missing', code: 'NO_TARGET' });
        return;
      }

      const challenge = db
        .prepare(
          `SELECT * FROM member_otp_challenges
           WHERE member_id = ? AND channel = ? AND purpose = 'contact_verify' AND consumed_at IS NULL
           ORDER BY id DESC LIMIT 1`
        )
        .get(req.member!.id, channel) as
        | { id: number; code_hash: string; attempts: number; max_attempts: number; expires_at: string }
        | undefined;

      if (!challenge) {
        res.status(400).json({ error: 'No active verification code found. Please request a new OTP.', code: 'OTP_NOT_FOUND' });
        return;
      }

      if (new Date(challenge.expires_at).getTime() <= Date.now()) {
        res.status(400).json({ error: 'Verification code has expired. Please request a new OTP.', code: 'OTP_EXPIRED' });
        return;
      }

      if (challenge.attempts >= challenge.max_attempts) {
        res.status(429).json({ error: 'Too many incorrect OTP attempts. Request a new code.', code: 'OTP_MAX_ATTEMPTS' });
        return;
      }

      const candidateHash = hashToken(`contact_verify:${target}:${code}`);
      if (!safeTimingEqualHex(candidateHash, challenge.code_hash)) {
        db.prepare('UPDATE member_otp_challenges SET attempts = attempts + 1 WHERE id = ?').run(challenge.id);
        res.status(400).json({ error: 'Incorrect verification code.', code: 'OTP_INVALID' });
        return;
      }

      db.prepare(`UPDATE member_otp_challenges SET consumed_at = datetime('now') WHERE id = ?`).run(challenge.id);

      const newStatus =
        req.member!.accountStatus === 'registered' ? 'contact_verified' : req.member!.accountStatus;

      db.prepare(
        `UPDATE member_accounts
         SET ${channel === 'mobile' ? 'mobile_verified = 1' : 'email_verified = 1'},
             account_status = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(newStatus, req.member!.id);

      recordMemberAccountHistory(db, {
        memberId: req.member!.id,
        actorType: 'member',
        actorName: req.member!.fullName,
        action: 'CONTACT_VERIFIED',
        summary: `${channel === 'mobile' ? 'Mobile number' : 'Email address'} verified via OTP.`,
      });

      createMemberNotification(db, {
        memberId: req.member!.id,
        title: 'Contact Verification Completed',
        body: 'Your contact details are verified. Next step: submit your QPSTEMPC membership reference for verification.',
        category: 'verification',
        linkPath: '/portal/verify-membership',
      });

      res.json({
        verified: true,
        channel,
        accountStatus: newStatus,
      });
    })
  );

  router.post(
    '/auth/login',
    authLimiter,
    asyncHandler(async (req, res) => {
      const schema = z.object({
        identifier: z.string().trim().min(3, 'Enter your mobile number, email, or member code'),
        password: z.string().min(1, 'Password is required'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Credentials required', code: 'VALIDATION_ERROR' });
        return;
      }

      const rawId = parsed.data.identifier;
      const normMobile = normalizeMobile(rawId);
      const lowerId = rawId.toLowerCase();
      const upperCode = rawId.toUpperCase();

      const member = db
        .prepare(
          `SELECT id, member_code, mobile_number, email, full_name, password_hash,
                  account_status, mfa_enabled, failed_login_attempts, locked_until
           FROM member_accounts
           WHERE mobile_number = ? OR lower(email) = ? OR member_code = ?`
        )
        .get(normMobile, lowerId, upperCode) as
        | {
            id: number;
            member_code: string;
            mobile_number: string;
            email: string | null;
            full_name: string;
            password_hash: string;
            account_status: string;
            mfa_enabled: number;
            failed_login_attempts: number;
            locked_until: string | null;
          }
        | undefined;

      const ip = extractClientIp(req);
      const ua = String(req.headers['user-agent'] || '');

      if (!member) {
        await verifyPasswordAsync(parsed.data.password, DUMMY_MEMBER_PW_HASH);
        recordAuditLog(db, {
          actorEmail: rawId.slice(0, 120),
          action: 'MEMBER_LOGIN_FAILED',
          entityType: 'member_auth',
          details: { reason: 'Unknown identifier' },
          ipAddress: ip,
          severity: 'security',
        });
        res.status(401).json({ error: 'Invalid credentials.', code: 'INVALID_CREDENTIALS' });
        return;
      }

      if (member.locked_until && new Date(member.locked_until).getTime() > Date.now()) {
        recordAuditLog(db, {
          actorEmail: member.email || member.member_code,
          action: 'MEMBER_LOGIN_BLOCKED_LOCKED',
          entityType: 'member_account',
          entityId: member.id,
          details: { memberCode: member.member_code },
          ipAddress: ip,
          severity: 'security',
        });
        res.status(423).json({
          error: 'Account temporarily locked after repeated failed sign-in attempts. Try again later or reset your password.',
          code: 'ACCOUNT_LOCKED',
        });
        return;
      }

      const passwordValid = await verifyPasswordAsync(parsed.data.password, member.password_hash);
      if (!passwordValid) {
        const attempts = member.failed_login_attempts + 1;
        const lockUntil = attempts >= 5 ? new Date(Date.now() + 15 * 60 * 1000).toISOString() : null;
        db.prepare(
          `UPDATE member_accounts
           SET failed_login_attempts = ?, locked_until = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(attempts, lockUntil, member.id);

        recordMemberLoginEvent(db, {
          memberId: member.id,
          eventType: lockUntil ? 'locked' : 'login_failed',
          ipAddress: ip,
          userAgent: ua,
          riskFlag: attempts >= 3,
          details: lockUntil ? 'Account locked for 15 minutes after 5 failed attempts' : 'Invalid password attempt',
        });

        recordAuditLog(db, {
          actorEmail: member.email || member.member_code,
          action: lockUntil ? 'MEMBER_ACCOUNT_LOCKED' : 'MEMBER_LOGIN_FAILED',
          entityType: 'member_account',
          entityId: member.id,
          details: { memberCode: member.member_code, attempts, locked: Boolean(lockUntil) },
          ipAddress: ip,
          severity: 'security',
        });

        res.status(401).json({ error: 'Invalid credentials.', code: 'INVALID_CREDENTIALS' });
        return;
      }

      if (member.account_status === 'suspended') {
        recordAuditLog(db, {
          actorEmail: member.email || member.member_code,
          action: 'MEMBER_LOGIN_BLOCKED_SUSPENDED',
          entityType: 'member_account',
          entityId: member.id,
          details: { memberCode: member.member_code },
          ipAddress: ip,
          severity: 'security',
        });
        res.status(403).json({
          error: 'This account has been suspended. Please contact QPSTEMPC Membership.',
          code: 'ACCOUNT_SUSPENDED',
        });
        return;
      }

      db.prepare(
        `UPDATE member_accounts SET failed_login_attempts = 0, locked_until = NULL WHERE id = ?`
      ).run(member.id);

      if (member.mfa_enabled) {
        // Stateful, single-use, attempt-limited MFA challenge
        const challengeToken = generateOpaqueToken(24);
        const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
        db.prepare(
          `INSERT INTO member_mfa_challenges (member_id, challenge_token_hash, expires_at)
           VALUES (?, ?, ?)`
        ).run(member.id, hashToken(challengeToken), expiresAt);
        res.json({
          mfaRequired: true,
          mfaChallengeToken: challengeToken,
          expiresAt,
        });
        return;
      }

      const token = generateOpaqueToken(32);
      const expiresAt = new Date(Date.now() + config.sessionTtlHours * 3600 * 1000).toISOString();
      db.prepare(
        `INSERT INTO member_sessions (member_id, token_hash, mfa_verified, ip_address, user_agent, expires_at)
         VALUES (?, ?, 1, ?, ?, ?)`
      ).run(member.id, hashToken(token), ip, ua, expiresAt);

      db.prepare(`UPDATE member_accounts SET last_login_at = datetime('now') WHERE id = ?`).run(member.id);

      recordMemberLoginEvent(db, {
        memberId: member.id,
        eventType: 'login_success',
        ipAddress: ip,
        userAgent: ua,
        details: 'Standard member password authentication',
      });

      setSessionCookie(req, res, MEMBER_SESSION_COOKIE, token, config.sessionTtlHours);
      res.json({
        mfaRequired: false,
        token,
        expiresAt,
        member: {
          id: member.id,
          memberCode: member.member_code,
          fullName: member.full_name,
          accountStatus: member.account_status,
        },
      });
    })
  );

  router.post(
    '/auth/mfa/verify',
    authLimiter,
    asyncHandler((req, res) => {
      const schema = z.object({
        mfaChallengeToken: z.string().min(10).max(256),
        code: z.string().trim().min(6).max(16),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Verification code is required', code: 'VALIDATION_ERROR' });
        return;
      }

      const challenge = db
        .prepare(
          `SELECT c.id as challenge_id, c.member_id, c.attempts, c.max_attempts, c.expires_at, c.consumed_at,
                  m.member_code, m.full_name, m.account_status, m.mfa_enabled, m.mfa_secret_enc, m.mfa_backup_codes_hash
           FROM member_mfa_challenges c
           JOIN member_accounts m ON m.id = c.member_id
           WHERE c.challenge_token_hash = ?`
        )
        .get(hashToken(parsed.data.mfaChallengeToken)) as
        | {
            challenge_id: number;
            member_id: number;
            attempts: number;
            max_attempts: number;
            expires_at: string;
            consumed_at: string | null;
            member_code: string;
            full_name: string;
            account_status: string;
            mfa_enabled: number;
            mfa_secret_enc: string;
            mfa_backup_codes_hash: string;
          }
        | undefined;

      if (!challenge || challenge.consumed_at || new Date(challenge.expires_at).getTime() <= Date.now()) {
        res.status(401).json({ error: 'MFA challenge expired or invalid. Please sign in again.', code: 'MFA_CHALLENGE_EXPIRED' });
        return;
      }

      if (challenge.attempts >= challenge.max_attempts) {
        db.prepare(`UPDATE member_mfa_challenges SET consumed_at = datetime('now') WHERE id = ?`).run(
          challenge.challenge_id
        );
        res.status(429).json({ error: 'Too many MFA verification attempts. Please sign in again.', code: 'MFA_MAX_ATTEMPTS' });
        return;
      }

      if (!challenge.mfa_enabled || !challenge.mfa_secret_enc || challenge.account_status === 'suspended') {
        res.status(401).json({ error: 'MFA not active for account', code: 'MFA_NOT_ACTIVE' });
        return;
      }

      const secret = decryptSensitive(challenge.mfa_secret_enc, config.mfaEncryptionKey);
      let verified = verifyTotpCode(secret, parsed.data.code);

      if (!verified) {
        const backupHashes = JSON.parse(challenge.mfa_backup_codes_hash || '[]') as string[];
        const candidateHash = hashToken(parsed.data.code.toUpperCase());
        const idx = backupHashes.findIndex((h) => safeTimingEqualHex(h, candidateHash));
        if (idx !== -1) {
          verified = true;
          backupHashes.splice(idx, 1);
          db.prepare('UPDATE member_accounts SET mfa_backup_codes_hash = ? WHERE id = ?').run(
            JSON.stringify(backupHashes),
            challenge.member_id
          );
        }
      }

      if (!verified) {
        const nextAttempts = challenge.attempts + 1;
        if (nextAttempts >= challenge.max_attempts) {
          db.prepare(`UPDATE member_mfa_challenges SET attempts = ?, consumed_at = datetime('now') WHERE id = ?`).run(
            nextAttempts,
            challenge.challenge_id
          );
        } else {
          db.prepare(`UPDATE member_mfa_challenges SET attempts = ? WHERE id = ?`).run(
            nextAttempts,
            challenge.challenge_id
          );
        }
        res.status(401).json({ error: 'Invalid authenticator or backup code.', code: 'INVALID_MFA_CODE' });
        return;
      }

      db.prepare(`UPDATE member_mfa_challenges SET consumed_at = datetime('now') WHERE id = ?`).run(
        challenge.challenge_id
      );

      const token = generateOpaqueToken(32);
      const expiresAt = new Date(Date.now() + config.sessionTtlHours * 3600 * 1000).toISOString();
      const ip = extractClientIp(req);
      const ua = String(req.headers['user-agent'] || '');

      db.prepare(
        `INSERT INTO member_sessions (member_id, token_hash, mfa_verified, ip_address, user_agent, expires_at)
         VALUES (?, ?, 1, ?, ?, ?)`
      ).run(challenge.member_id, hashToken(token), ip, ua, expiresAt);

      db.prepare(`UPDATE member_accounts SET last_login_at = datetime('now') WHERE id = ?`).run(challenge.member_id);

      recordMemberLoginEvent(db, {
        memberId: challenge.member_id,
        eventType: 'mfa_verified',
        ipAddress: ip,
        userAgent: ua,
        details: 'Member signed in with TOTP MFA',
      });

      setSessionCookie(req, res, MEMBER_SESSION_COOKIE, token, config.sessionTtlHours);
      res.json({
        token,
        expiresAt,
        member: {
          id: challenge.member_id,
          memberCode: challenge.member_code,
          fullName: challenge.full_name,
          accountStatus: challenge.account_status,
        },
      });
    })
  );

  router.post(
    '/auth/recovery/request',
    authLimiter,
    asyncHandler(async (req, res) => {
      const schema = z.object({ identifier: z.string().trim().min(3) });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Enter your registered mobile number or email', code: 'VALIDATION_ERROR' });
        return;
      }

      const rawId = parsed.data.identifier;
      const member = db
        .prepare(
          `SELECT id, mobile_number, email, full_name FROM member_accounts
           WHERE mobile_number = ? OR lower(email) = ? OR member_code = ?`
        )
        .get(normalizeMobile(rawId), rawId.toLowerCase(), rawId.toUpperCase()) as
        | { id: number; mobile_number: string; email: string | null; full_name: string }
        | undefined;

      const genericMessage =
        'If an account matches that contact, a password recovery OTP has been prepared via the configured delivery channel.';

      if (!member) {
        res.json({
          accepted: true,
          message: genericMessage,
        });
        return;
      }

      const useEmail = rawId.includes('@') && member.email;
      const channel = useEmail ? 'email' : 'mobile';
      const target = useEmail ? member.email! : member.mobile_number;
      const otp = await issueOtpChallenge(db, config, member.id, channel, target, 'password_reset');

      createMemberNotification(db, {
        memberId: member.id,
        title: 'Password Recovery Requested',
        body: 'A password recovery OTP was requested for your Member Portal account.',
        category: 'security',
        linkPath: '/portal/security',
      });

      // Only include otpChallenge when explicit sandbox testing is opted in; otherwise return uniform anti-enumeration response
      if (otp.sandboxVerificationCode) {
        res.json({
          accepted: true,
          message: genericMessage,
          otpChallenge: otp,
        });
      } else {
        res.json({
          accepted: true,
          message: genericMessage,
        });
      }
    })
  );

  router.post(
    '/auth/recovery/reset',
    authLimiter,
    asyncHandler(async (req, res) => {
      const schema = z
        .object({
          identifier: z.string().trim().min(3),
          code: z.string().trim().regex(/^\d{6}$/, 'Enter the 6-digit recovery code'),
          newPassword: z
            .string()
            .min(10, 'Password must be at least 10 characters')
            .refine((v) => /[A-Za-z]/.test(v) && /\d/.test(v), 'Password must include letters and numbers'),
          confirmPassword: z.string(),
        })
        .refine((d) => d.newPassword === d.confirmPassword, {
          message: 'Password confirmation does not match',
          path: ['confirmPassword'],
        });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reset request', code: 'VALIDATION_ERROR' });
        return;
      }

      const rawId = parsed.data.identifier;
      const member = db
        .prepare(
          `SELECT id, mobile_number, email, full_name FROM member_accounts
           WHERE mobile_number = ? OR lower(email) = ? OR member_code = ?`
        )
        .get(normalizeMobile(rawId), rawId.toLowerCase(), rawId.toUpperCase()) as
        | { id: number; mobile_number: string; email: string | null; full_name: string }
        | undefined;

      const uniformResetError = 'Invalid or expired recovery code or account identifier.';
      if (!member) {
        res.status(400).json({ error: uniformResetError, code: 'RESET_INVALID' });
        return;
      }

      const challenge = db
        .prepare(
          `SELECT * FROM member_otp_challenges
           WHERE member_id = ? AND purpose = 'password_reset' AND consumed_at IS NULL
           ORDER BY id DESC LIMIT 1`
        )
        .get(member.id) as
        | { id: number; target: string; code_hash: string; attempts: number; max_attempts: number; expires_at: string }
        | undefined;

      if (!challenge || new Date(challenge.expires_at).getTime() <= Date.now()) {
        res.status(400).json({ error: uniformResetError, code: 'RESET_INVALID' });
        return;
      }
      if (challenge.attempts >= challenge.max_attempts) {
        res.status(429).json({ error: 'Maximum recovery attempts reached. Request a new OTP.', code: 'OTP_MAX_ATTEMPTS' });
        return;
      }

      const expectedHash = hashToken(`password_reset:${challenge.target}:${parsed.data.code}`);
      if (!safeTimingEqualHex(expectedHash, challenge.code_hash)) {
        db.prepare('UPDATE member_otp_challenges SET attempts = attempts + 1 WHERE id = ?').run(challenge.id);
        res.status(400).json({ error: uniformResetError, code: 'RESET_INVALID' });
        return;
      }

      const nextHash = await hashPasswordAsync(parsed.data.newPassword);

      db.prepare(`UPDATE member_otp_challenges SET consumed_at = datetime('now') WHERE id = ?`).run(challenge.id);
      db.prepare(
        `UPDATE member_accounts
         SET password_hash = ?, failed_login_attempts = 0, locked_until = NULL, updated_at = datetime('now')
         WHERE id = ?`
      ).run(nextHash, member.id);

      // Revoke ALL active sessions across devices and close active WebSockets for security
      db.prepare(`UPDATE member_sessions SET revoked_at = datetime('now') WHERE member_id = ? AND revoked_at IS NULL`).run(
        member.id
      );
      disconnectSocketsByAccount('member', member.id);

      recordMemberLoginEvent(db, {
        memberId: member.id,
        eventType: 'password_reset',
        ipAddress: extractClientIp(req),
        userAgent: String(req.headers['user-agent'] || ''),
        details: 'Password reset via OTP; all active sessions revoked',
      });

      recordMemberAccountHistory(db, {
        memberId: member.id,
        actorType: 'member',
        actorName: member.full_name,
        action: 'PASSWORD_RESET',
        summary: 'Password recovered and all previous sessions revoked.',
      });

      createMemberNotification(db, {
        memberId: member.id,
        title: 'Password Changed & Sessions Revoked',
        body: 'Your password was reset and previous sessions were signed out for your security.',
        category: 'security',
        linkPath: '/portal/login',
      });

      clearSessionCookie(req, res, MEMBER_SESSION_COOKIE);
      res.json({ reset: true, message: 'Password reset successfully. All previous sessions were signed out.' });
    })
  );

  router.post(
    '/auth/logout',
    requireMemberAuth(db),
    asyncHandler((req, res) => {
      db.prepare(`UPDATE member_sessions SET revoked_at = datetime('now') WHERE id = ?`).run(req.member!.sessionId);
      disconnectSocketsBySession('member', req.member!.id, req.member!.sessionId);
      recordMemberLoginEvent(db, {
        memberId: req.member!.id,
        eventType: 'logout',
        ipAddress: extractClientIp(req),
        userAgent: String(req.headers['user-agent'] || ''),
        details: 'Member signed out cleanly',
      });
      clearSessionCookie(req, res, MEMBER_SESSION_COOKIE);
      res.json({ loggedOut: true });
    })
  );

  return router;
}
