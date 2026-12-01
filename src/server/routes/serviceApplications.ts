import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { Router, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { z } from 'zod';
import {
  ONLINE_SERVICES_DEFERRED_CODE,
  ONLINE_SERVICES_MEMBER_NOTICE,
  ONLINE_SERVICES_TRANSACTIONS_DEFERRED,
  type DeferredOnlineServiceTransactionType,
} from '../../lib/onlineServicesStatus.ts';
import {
  createDefaultLoanProductConfiguration,
  normalizeLoanProductConfiguration,
  type GeneralLoanRules,
  type LoanProductConfiguration,
  type LoanProductDefinition,
} from '../../lib/loanCalculatorEngine.ts';
import { REMITTANCE_OPTIONS } from '../../lib/inquirySubcategories.ts';
import type { AppConfig } from '../config.ts';
import type { AppDb } from '../db/connection.ts';
import { checkpointDatabase, withTransaction } from '../db/connection.ts';
import {
  createRateLimiter,
  extractClientIp,
  generateSequentialCode,
  recordAuditLog,
  requireAuth,
  type AuthenticatedUser,
} from '../middleware/auth.ts';
import { asyncHandler } from '../middleware/errorHandler.ts';
import {
  createMemberNotification,
  getPortalSettings,
  requireMemberAuth,
  validatePortalAttachmentFile,
} from '../middleware/memberAuth.ts';
import {
  broadcastConversationUpdate,
  emitToMember,
  emitToStaffConversationWatchers,
} from '../realtime/wsHub.ts';
import {
  canStaffAccessMembershipApps,
  canStaffAccessServiceType,
  getAllowedServiceTypesForStaff,
} from '../security/rbac.ts';
import { dispatchTransactionalNotice } from '../services/transactionalNotifier.ts';

function maskApplicantName(fullName: string): string {
  return fullName
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => (part.length <= 1 ? '*' : `${part[0]}${'*'.repeat(Math.min(part.length - 1, 4))}`))
    .join(' ');
}

const membershipTrackFailures = new Map<string, { count: number; resetAt: number }>();
const MEMBERSHIP_TRACK_WINDOW_MS = 15 * 60_000;
const MEMBERSHIP_TRACK_MAX_FAILURES = 5;

function isMembershipTrackLocked(key: string): boolean {
  const entry = membershipTrackFailures.get(key);
  if (!entry) return false;
  if (Date.now() > entry.resetAt) {
    membershipTrackFailures.delete(key);
    return false;
  }
  return entry.count >= MEMBERSHIP_TRACK_MAX_FAILURES;
}

function recordMembershipTrackFailure(key: string): void {
  const now = Date.now();
  const existing = membershipTrackFailures.get(key);
  if (!existing || now > existing.resetAt) {
    membershipTrackFailures.set(key, { count: 1, resetAt: now + MEMBERSHIP_TRACK_WINDOW_MS });
  } else {
    existing.count += 1;
  }
}

export type ServiceApplicationType = 'loan' | 'savings_withdrawal' | 'sukli_refund';

const COOP_BRANCHES = [
  'Lucena Main Office',
  'Gumaca',
  'Candelaria',
  'San Pablo City',
  'Tayabas',
  'Sariaya',
  'Pagbilao',
] as const;

const WITHDRAWAL_SOURCES = [
  'Savings Deposit',
  'Share Capital',
  'Time Deposit',
  'Special Deposit',
] as const;

function containsProhibitedFinancialCredential(text: string): boolean {
  return /(atm\s*pin|cvv|cvc|otp\s*code|online\s*banking\s*password)/i.test(text);
}

function maskIdentifier(raw: string | null | undefined): string {
  const clean = String(raw || '').trim();
  if (!clean) return '—';
  if (clean.length <= 4) return '••••';
  return `${clean.slice(0, 2)}••••${clean.slice(-4)}`;
}

function deriveRequiredComakerCount(product: LoanProductDefinition, requestedAmount: number): number {
  const nameLower = `${product.productId} ${product.name}`.toLowerCase();
  if (nameLower.includes('share capital') || nameLower.includes('petty') || nameLower.includes('fast')) {
    return 0;
  }
  if (nameLower.includes('emergency') || nameLower.includes('bonus') || nameLower.includes('seasonal')) {
    return requestedAmount > 25000 ? 1 : 0;
  }
  if (nameLower.includes('housing') || nameLower.includes('car') || nameLower.includes('business')) {
    return 2;
  }
  // Regular Loans (APDS, VSATM, PDC) and standard loans require 2 co-makers
  return 2;
}

function loadActiveLoanCatalog(db: AppDb): LoanProductConfiguration {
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

  if (!row) return createDefaultLoanProductConfiguration();
  try {
    return normalizeLoanProductConfiguration({
      version: row.version,
      updatedAt: row.updated_at,
      generalRules: JSON.parse(row.general_rules_json) as Partial<GeneralLoanRules> as GeneralLoanRules,
      products: JSON.parse(row.products_json) as LoanProductDefinition[],
    });
  } catch {
    return createDefaultLoanProductConfiguration();
  }
}

function cleanupUploadedFiles(files: Express.Multer.File[] | undefined): void {
  if (!files) return;
  for (const f of files) {
    try {
      if (f.path && fs.existsSync(f.path)) fs.unlinkSync(f.path);
    } catch {
      // ignore cleanup errors
    }
  }
}

function recordAppHistory(
  db: AppDb,
  entry: {
    applicationKind: 'membership' | 'service';
    applicationId: number;
    visibility?: 'public' | 'internal';
    actorType: 'applicant' | 'member' | 'comaker' | 'staff' | 'system';
    actorName: string;
    action: string;
    fromStatus?: string;
    toStatus?: string;
    notes?: string;
  }
): void {
  db.prepare(
    `INSERT INTO application_status_history
     (application_kind, application_id, visibility, actor_type, actor_name, action, from_status, to_status, notes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    entry.applicationKind,
    entry.applicationId,
    entry.visibility ?? 'public',
    entry.actorType,
    entry.actorName,
    entry.action,
    entry.fromStatus ?? '',
    entry.toStatus ?? '',
    entry.notes ?? ''
  );
}


// Staff authorization helpers imported centrally from ../security/rbac.ts (QA-C-001, QA-C-003)

function createLinkedConversationForApplication(
  db: AppDb,
  params: {
    memberId: number;
    categorySlug: 'loans' | 'collection' | 'membership';
    subcategorySlug: string;
    subcategoryName: string;
    subject: string;
    openingMessage: string;
    intakePayload: Record<string, unknown>;
  }
): { conversationId: number; conversationCode: string; departmentId: number } {
  const cat = db
    .prepare(
      `SELECT id, default_department_id, priority_default
       FROM portal_inquiry_categories
       WHERE slug = ?
       LIMIT 1`
    )
    .get(params.categorySlug) as
    | { id: number; default_department_id: number; priority_default: string }
    | undefined;

  const fallbackDeptCode =
    params.categorySlug === 'loans' ? 'LON' : params.categorySlug === 'collection' ? 'COL' : 'MEM';
  const fallbackDept = db
    .prepare('SELECT id FROM departments WHERE code = ? LIMIT 1')
    .get(fallbackDeptCode) as { id: number } | undefined;

  const firstCat = cat
    ? cat
    : (db
        .prepare('SELECT id, default_department_id, priority_default FROM portal_inquiry_categories ORDER BY id ASC LIMIT 1')
        .get() as { id: number; default_department_id: number; priority_default: string });

  const departmentId = cat?.default_department_id ?? fallbackDept?.id ?? firstCat.default_department_id;
  const conversationCode = generateSequentialCode(db, 'CONV', 'member_conversations', 'conversation_code');

  const convIns = db
    .prepare(
      `INSERT INTO member_conversations
       (conversation_code, member_id, category_id, subcategory_slug, subcategory_name, intake_data_json, subject, assigned_department_id, status, priority, last_member_read_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'new', ?, datetime('now'))`
    )
    .run(
      conversationCode,
      params.memberId,
      firstCat.id,
      params.subcategorySlug,
      params.subcategoryName,
      JSON.stringify(params.intakePayload),
      params.subject.slice(0, 200),
      departmentId,
      firstCat.priority_default || 'medium'
    );
  const conversationId = Number(convIns.lastInsertRowid);

  db.prepare(
    `INSERT INTO member_conversation_messages
     (conversation_id, sender_type, sender_member_id, visibility, body)
     VALUES (?, 'member', ?, 'public', ?)`
  ).run(conversationId, params.memberId, params.openingMessage.slice(0, 5000));

  db.prepare(
    `INSERT INTO member_conversation_history
     (conversation_id, actor_type, actor_name, action, from_status, to_status, notes)
     VALUES (?, 'member', (SELECT full_name FROM member_accounts WHERE id = ?), 'created', '', 'new', ?)`
  ).run(conversationId, params.memberId, `Linked to ${params.subcategoryName}`);

  return { conversationId, conversationCode, departmentId };
}

function hydrateServiceApplicationComakers(db: AppDb, applicationId: number) {
  return db
    .prepare(
      `SELECT c.id, c.application_id, c.slot_number, c.comaker_member_id, c.status,
              c.consent_accepted, c.decision_note, c.decided_at, c.created_at,
              m.full_name as comaker_name, m.branch_or_office as comaker_branch,
              m.membership_number as comaker_membership_number
       FROM loan_application_comakers c
       JOIN member_accounts m ON m.id = c.comaker_member_id
       WHERE c.application_id = ?
       ORDER BY c.slot_number ASC, c.id DESC`
    )
    .all(applicationId)
    .map((row) => {
      const r = row as Record<string, unknown>;
      return {
        id: Number(r.id),
        slotNumber: Number(r.slot_number),
        comakerMemberId: Number(r.comaker_member_id),
        comakerName: String(r.comaker_name || ''),
        comakerBranch: String(r.comaker_branch || ''),
        maskedMembershipNumber: maskIdentifier(String(r.comaker_membership_number || '')),
        status: String(r.status || 'pending'),
        consentAccepted: Boolean(r.consent_accepted),
        decisionNote: String(r.decision_note || ''),
        decidedAt: r.decided_at ? String(r.decided_at) : null,
        createdAt: String(r.created_at || ''),
      };
    });
}

export function createServiceApplicationsRouter(db: AppDb, config: AppConfig): Router {
  const router = Router();
  const isTestEnv = config.nodeEnv === 'test';

  const tempDir = path.join(config.storageRoot, '_tmp_apps');
  const appsFilesDir = path.join(config.storageRoot, 'applications');
  for (const dir of [tempDir, appsFilesDir]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const upload = multer({
    dest: tempDir,
    limits: { fileSize: 15 * 1024 * 1024, files: 5 },
  });

  const publicApplyLimiter = createRateLimiter(60_000, isTestEnv ? 200 : 12);
  const publicTrackLimiter = createRateLimiter(60_000, isTestEnv ? 300 : 25);
  const comakerSearchLimiter = createRateLimiter(60_000, isTestEnv ? 500 : 40);

  // Server-side enforcement for temporary Member Online Services deferral
  // (Status: Deferred — Pending BMS Integration Capability).
  // Placed AFTER requireMemberAuth so authentication/RBAC remains intact, and
  // BEFORE multer uploads so no files are persisted when deferred.
  function requireOnlineServicesEnabled(transactionType: DeferredOnlineServiceTransactionType) {
    return (_req: Request, res: Response, next: NextFunction) => {
      if (ONLINE_SERVICES_TRANSACTIONS_DEFERRED) {
        res.status(503).json({
          error: ONLINE_SERVICES_MEMBER_NOTICE,
          code: ONLINE_SERVICES_DEFERRED_CODE,
          deferred: true,
          transactionType,
        });
        return;
      }
      next();
    };
  }

  function saveValidatedAttachments(
    files: Express.Multer.File[] | undefined,
    params: {
      applicationKind: 'membership' | 'service';
      applicationId: number;
      uploadedByType: 'applicant' | 'member' | 'staff';
      uploadedById: number | null;
      labels?: string[];
    }
  ): { ok: true; count: number } | { ok: false; error: string; code: string } {
    if (!files || files.length === 0) return { ok: true, count: 0 };
    const settings = getPortalSettings(db);
    const maxBytes = settings.maxAttachmentMb * 1024 * 1024;
    const validated: Array<{ file: Express.Multer.File; ext: string; label: string }> = [];

    for (let i = 0; i < files.length; i += 1) {
      const f = files[i];
      const check = validatePortalAttachmentFile(
        f.path,
        f.originalname,
        f.mimetype,
        f.size,
        settings.allowedExtensions,
        maxBytes
      );
      if (!check.ok) {
        cleanupUploadedFiles(files);
        return { ok: false, error: check.error, code: check.code };
      }
      validated.push({
        file: f,
        ext: check.ext,
        label: params.labels?.[i] || 'Supporting Document',
      });
    }

    for (const item of validated) {
      const storedFilename = `${params.applicationKind}_${params.applicationId}_${crypto.randomBytes(12).toString('hex')}.${item.ext}`;
      const destPath = path.resolve(appsFilesDir, storedFilename);
      if (!destPath.startsWith(path.resolve(appsFilesDir) + path.sep)) {
        cleanupUploadedFiles(files);
        return { ok: false, error: 'Invalid file destination.', code: 'INVALID_STORAGE_PATH' };
      }
      fs.renameSync(item.file.path, destPath);
      const fileHash = crypto.createHash('sha256').update(fs.readFileSync(destPath)).digest('hex');
      db.prepare(
        `INSERT INTO application_attachments
         (application_kind, application_id, document_label, uploaded_by_type, uploaded_by_id, original_filename, stored_filename, mime_type, file_size, sha256_hash, scan_status)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'scanner_unavailable')`
      ).run(
        params.applicationKind,
        params.applicationId,
        item.label,
        params.uploadedByType,
        params.uploadedById,
        item.file.originalname,
        storedFilename,
        item.file.mimetype || 'application/octet-stream',
        item.file.size,
        fileHash
      );
    }

    return { ok: true, count: validated.length };
  }

  /* ======================================================================== */
  /* 1. PUBLIC MEMBERSHIP APPLICATION & STATUS TRACKER                        */
  /* ======================================================================== */

  router.post(
    '/public/membership',
    publicApplyLimiter,
    upload.array('files', 5),
    asyncHandler((req, res) => {
      const files = (req.files as Express.Multer.File[] | undefined) || [];
      const schema = z.object({
        fullName: z.string().trim().min(3, 'Full name is required').max(150),
        dateOfBirth: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, 'Valid date of birth is required').refine((value) => {
          const parsed = new Date(`${value}T00:00:00Z`);
          const now = new Date();
          const earliest = new Date(Date.UTC(now.getUTCFullYear() - 120, now.getUTCMonth(), now.getUTCDate()));
          return !Number.isNaN(parsed.getTime()) &&
            parsed < new Date() &&
            parsed >= earliest &&
            parsed.toISOString().slice(0, 10) === value;
        }, 'Valid date of birth is required'),
        civilStatus: z.string().trim().min(2).max(40).default('Single'),
        mobileNumber: z.string().trim().min(10, 'Valid mobile number is required').max(25),
        email: z.string().trim().email('Valid email required').optional().or(z.literal('')),
        homeAddress: z.string().trim().min(5, 'Home address is required').max(300),
        employmentType: z.string().trim().min(2).max(80).default('DepEd Teaching'),
        employeeNumber: z.string().trim().max(60).optional().default(''),
        schoolOrAgency: z.string().trim().min(2, 'School or office/agency is required').max(180),
        monthlySalary: z.coerce.number().min(0).max(5_000_000).optional().default(0),
        preferredBranch: z.string().trim().min(2).max(100).default('Lucena Main Office'),
        pmesSchedulePref: z.string().trim().max(120).optional().default(''),
        beneficiariesJson: z.string().max(4000).optional().default('[]'),
        privacyConsent: z.union([z.boolean(), z.string()]).transform((v) => v === true || v === 'true' || v === '1'),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        cleanupUploadedFiles(files);
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Please complete all required application fields.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      const d = parsed.data;
      if (!d.privacyConsent) {
        cleanupUploadedFiles(files);
        res.status(400).json({
          error: 'Data Privacy consent is required to submit a membership application.',
          code: 'CONSENT_REQUIRED',
        });
        return;
      }

      if (
        containsProhibitedFinancialCredential(
          `${d.homeAddress} ${d.schoolOrAgency} ${d.pmesSchedulePref} ${d.beneficiariesJson}`
        )
      ) {
        cleanupUploadedFiles(files);
        res.status(400).json({
          error: 'Never enter ATM PINs, CVVs, banking passwords, or OTP codes.',
          code: 'PROHIBITED_SENSITIVE_DATA',
        });
        return;
      }

      let safeBeneficiaries: Array<{ name: string; relationship: string }> = [];
      try {
        const rawBen = JSON.parse(d.beneficiariesJson);
        if (Array.isArray(rawBen)) {
          safeBeneficiaries = rawBen
            .filter((b) => b && typeof b === 'object' && typeof b.name === 'string' && b.name.trim())
            .slice(0, 5)
            .map((b) => ({
              name: String(b.name).trim().slice(0, 120),
              relationship: String(b.relationship || 'Dependent').trim().slice(0, 60),
            }));
        }
      } catch {
        safeBeneficiaries = [];
      }

      // Pre-validate attachments before inserting row
      const settings = getPortalSettings(db);
      const maxBytes = settings.maxAttachmentMb * 1024 * 1024;
      for (const f of files) {
        const check = validatePortalAttachmentFile(
          f.path,
          f.originalname,
          f.mimetype,
          f.size,
          settings.allowedExtensions,
          maxBytes
        );
        if (!check.ok) {
          cleanupUploadedFiles(files);
          res.status(400).json({ error: check.error, code: check.code });
          return;
        }
      }

      const consentIp = extractClientIp(req);
      const consentUa = String(req.headers['user-agent'] || '').slice(0, 250);
      const referenceCode = generateSequentialCode(db, 'MEM', 'membership_applications', 'reference_code');
      const createdId = withTransaction(db, () => {
        const ins = db
          .prepare(
            `INSERT INTO membership_applications
             (reference_code, full_name, date_of_birth, civil_status, mobile_number, email, home_address,
              employment_type, employee_number, school_or_agency, monthly_salary, preferred_branch,
              pmes_schedule_pref, beneficiaries_json, status,
              privacy_accepted_at, privacy_notice_version, privacy_consent_ip, privacy_consent_user_agent)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', datetime('now'), 'RA10173-v1.0', ?, ?)`
          )
          .run(
            referenceCode,
            d.fullName,
            d.dateOfBirth,
            d.civilStatus,
            d.mobileNumber,
            d.email || '',
            d.homeAddress,
            d.employmentType,
            d.employeeNumber,
            d.schoolOrAgency,
            d.monthlySalary,
            d.preferredBranch,
            d.pmesSchedulePref,
            JSON.stringify(safeBeneficiaries),
            consentIp,
            consentUa
          );
        const id = Number(ins.lastInsertRowid);
        recordAppHistory(db, {
          applicationKind: 'membership',
          applicationId: id,
          visibility: 'public',
          actorType: 'applicant',
          actorName: d.fullName,
          action: 'submitted',
          toStatus: 'submitted',
          notes: `Submitted online membership application for ${d.preferredBranch}.`,
        });
        return id;
      });

      const attResult = saveValidatedAttachments(files, {
        applicationKind: 'membership',
        applicationId: createdId,
        uploadedByType: 'applicant',
        uploadedById: null,
        labels: ['Valid ID / Photo', 'Proof of Employment', 'Supporting Document', 'Additional Document'],
      });
      if (!attResult.ok) {
        res.status(400).json({ error: attResult.error, code: attResult.code });
        return;
      }

      const memDept = db.prepare(`SELECT id FROM departments WHERE code = 'MEM' LIMIT 1`).get() as
        | { id: number }
        | undefined;
      if (memDept) {
        emitToStaffConversationWatchers(memDept.id, null, {
          type: 'application:updated',
          applicationKind: 'membership',
          applicationId: createdId,
          referenceCode,
        });
      }

      void dispatchTransactionalNotice(db, {
        mobileNumber: d.mobileNumber,
        email: d.email || null,
        eventType: 'membership_application_submitted',
        entityType: 'membership_application',
        entityId: createdId,
        smsText: `QPSTEMPC Membership: Your application (${referenceCode}) for ${d.preferredBranch} has been received. Track your status online using ${referenceCode} and your surname or mobile last 4 digits.`,
        emailSubject: `QPSTEMPC Membership Application Received (${referenceCode})`,
        emailBody: `Dear ${d.fullName},\n\nThank you for applying for membership with QPSTEMPC (Quezon Public School Teachers and Employees Multipurpose Cooperative).\n\nReference Code: ${referenceCode}\nPreferred Branch: ${d.preferredBranch}\nStatus: Submitted (For Membership Review)\n\nYou may track your application and PMES schedule anytime at QPSTEMPC LINK → Track Membership Application using your Reference Code (${referenceCode}) and your surname or the last 4 digits of your mobile number.`,
      });

      checkpointDatabase(db, 'PASSIVE');
      res.status(201).json({
        application: {
          id: createdId,
          referenceCode,
          fullName: d.fullName,
          preferredBranch: d.preferredBranch,
          status: 'submitted',
          attachmentsUploaded: attResult.count,
        },
      });
    })
  );

  router.post(
    '/public/membership/track',
    publicTrackLimiter,
    asyncHandler((req, res) => {
      const schema = z.object({
        referenceCode: z.string().trim().min(5).max(40),
        verification: z.string().trim().min(2).max(120),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Enter both your Reference Code and Surname (or last 4 digits of your mobile number).',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      const refUpper = parsed.data.referenceCode.trim().toUpperCase();
      const verifyClean = parsed.data.verification.trim().toLowerCase();
      const verifyDigits = verifyClean.replace(/\D/g, '');
      const lockKey = `${extractClientIp(req)}:${refUpper}`;

      if (isMembershipTrackLocked(lockKey)) {
        res.status(429).json({
          error: 'Too many failed verification attempts for this reference code. Please try again later.',
          code: 'RATE_LIMITED',
        });
        return;
      }

      const row = db
        .prepare(
          `SELECT id, reference_code, full_name, mobile_number, email, preferred_branch, pmes_schedule_pref,
                  pmes_completed, status, issued_membership_number, reviewer_remarks, created_at, updated_at
           FROM membership_applications
           WHERE UPPER(reference_code) = ?`
        )
        .get(refUpper) as
        | {
            id: number;
            reference_code: string;
            full_name: string;
            mobile_number: string;
            email: string;
            preferred_branch: string;
            pmes_schedule_pref: string;
            pmes_completed: number;
            status: string;
            issued_membership_number: string;
            reviewer_remarks: string;
            created_at: string;
            updated_at: string;
          }
        | undefined;

      if (!row) {
        recordMembershipTrackFailure(lockKey);
        res.status(404).json({
          error: 'No matching membership application found. Check your reference code and verification details.',
          code: 'NOT_FOUND',
        });
        return;
      }

      const mobileDigits = row.mobile_number.replace(/\D/g, '');
      // Strong exact verification only — never allow 2-char/substring matching (QA-C-006)
      const fullMobileMatches =
        verifyDigits.length >= 10 &&
        mobileDigits.length >= 10 &&
        mobileDigits.slice(-10) === verifyDigits.slice(-10);
      const exactLast4Matches =
        /^\d{4}$/.test(verifyClean) && mobileDigits.length >= 4 && mobileDigits.endsWith(verifyClean);
      const exactEmailMatches =
        Boolean(row.email) && verifyClean.includes('@') && row.email.trim().toLowerCase() === verifyClean;
      const nameParts = row.full_name.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const surname = nameParts.length > 0 ? nameParts[nameParts.length - 1] : '';
      const exactSurnameMatches = surname.length >= 4 && verifyClean === surname;

      if (!fullMobileMatches && !exactLast4Matches && !exactEmailMatches && !exactSurnameMatches) {
        recordMembershipTrackFailure(lockKey);
        res.status(404).json({
          error: 'No matching membership application found. Check your reference code and verification details.',
          code: 'NOT_FOUND',
        });
        return;
      }

      membershipTrackFailures.delete(lockKey);

      const history = db
        .prepare(
          `SELECT id, action, from_status, to_status, notes, created_at
           FROM application_status_history
           WHERE application_kind = 'membership' AND application_id = ? AND visibility = 'public'
           ORDER BY id ASC`
        )
        .all(row.id);

      res.json({
        application: {
          referenceCode: row.reference_code,
          fullName: maskApplicantName(row.full_name),
          preferredBranch: row.preferred_branch,
          pmesSchedulePref: row.pmes_schedule_pref,
          pmesCompleted: Boolean(row.pmes_completed),
          status: row.status,
          issuedMembershipNumber: row.status === 'approved' ? row.issued_membership_number : '',
          reviewerRemarks: row.reviewer_remarks,
          createdAt: row.created_at,
          updatedAt: row.updated_at,
        },
        history,
      });
    })
  );

  /* ======================================================================== */
  /* 2. MEMBER PORTAL SERVICES & CO-MAKER APPROVALS                           */
  /* ======================================================================== */

  router.get(
    '/me/catalog',
    requireMemberAuth(db),
    asyncHandler((_req, res) => {
      const cfg = loadActiveLoanCatalog(db);
      const activeProducts = cfg.products
        .filter((p) => p.status === 'active')
        .map((p) => ({
          productId: p.productId,
          name: p.name,
          category: p.category,
          minAmount: p.minAmount ?? 5000,
          maxAmount: p.hasNoLoanableAmountLimit ? 1_000_000 : p.maxAmount ?? 500_000,
          allowedTermsMonths: p.allowedTermsMonths?.length ? p.allowedTermsMonths : [6, 12, 24, 36],
          defaultRequiredComakers: deriveRequiredComakerCount(p, 50_000),
          comakerRuleNote:
            deriveRequiredComakerCount(p, 50_000) === 0
              ? 'No co-maker required for this loan product.'
              : deriveRequiredComakerCount(p, 50_000) === 1
                ? 'Requires 1 verified active member co-maker (for amounts above ₱25,000).'
                : 'Requires 2 verified active QPSTEMPC member co-makers.',
        }));

      res.json({
        onlineServicesDeferred: ONLINE_SERVICES_TRANSACTIONS_DEFERRED,
        onlineServicesNotice: ONLINE_SERVICES_TRANSACTIONS_DEFERRED
          ? ONLINE_SERVICES_MEMBER_NOTICE
          : '',
        loanProducts: activeProducts,
        payoutMethods: [...REMITTANCE_OPTIONS],
        withdrawalSources: [...WITHDRAWAL_SOURCES],
        branches: [...COOP_BRANCHES],
      });
    })
  );

  // Privacy-masked active verified member lookup for choosing co-makers
  router.get(
    '/me/comaker-lookup',
    requireMemberAuth(db, { requireVerifiedMember: true }),
    requireOnlineServicesEnabled('comaker_lookup'),
    comakerSearchLimiter,
    asyncHandler((req, res) => {
      const q = String(req.query.q || '').trim();
      if (q.length < 2) {
        res.json({ members: [] });
        return;
      }

      const like = `%${q.toLowerCase()}%`;
      const rows = db
        .prepare(
          `SELECT id, full_name, branch_or_office, membership_number, employee_number
           FROM member_accounts
           WHERE account_status = 'verified_member'
             AND id != ?
             AND (
               lower(full_name) LIKE ?
               OR lower(membership_number) LIKE ?
               OR lower(employee_number) LIKE ?
               OR lower(member_code) LIKE ?
             )
           ORDER BY full_name ASC
           LIMIT 10`
        )
        .all(req.member!.id, like, like, like, like) as Array<{
        id: number;
        full_name: string;
        branch_or_office: string;
        membership_number: string;
        employee_number: string;
      }>;

      res.json({
        members: rows.map((m) => ({
          id: m.id,
          fullName: m.full_name,
          branchOrOffice: m.branch_or_office || 'QPSTEMPC Member',
          maskedMembershipNumber: maskIdentifier(m.membership_number),
          maskedEmployeeNumber: maskIdentifier(m.employee_number),
        })),
      });
    })
  );

  // Member's own service applications list
  router.get(
    '/me',
    requireMemberAuth(db),
    asyncHandler((req, res) => {
      const serviceType = String(req.query.serviceType || '').trim();
      const whereParts = ['a.member_id = ?'];
      const params: Array<string | number> = [req.member!.id];
      if (['loan', 'savings_withdrawal', 'sukli_refund'].includes(serviceType)) {
        whereParts.push('a.service_type = ?');
        params.push(serviceType);
      }

      const rows = db
        .prepare(
          `SELECT a.id, a.reference_code, a.service_type, a.department_id, d.name as department_name,
                  a.linked_conversation_id, conv.conversation_code as linked_conversation_code,
                  a.product_id, a.product_name, a.requested_amount, a.term_months,
                  a.payout_method, a.payout_details, a.payload_json,
                  a.required_comaker_count, a.approved_comaker_count, a.status,
                  a.member_notes, a.staff_remarks, a.created_at, a.updated_at
           FROM member_service_applications a
           JOIN departments d ON d.id = a.department_id
           LEFT JOIN member_conversations conv ON conv.id = a.linked_conversation_id
           WHERE ${whereParts.join(' AND ')}
           ORDER BY a.updated_at DESC, a.id DESC`
        )
        .all(...params) as Array<Record<string, unknown>>;

      const applications = rows.map((r) => ({
        id: Number(r.id),
        referenceCode: String(r.reference_code),
        serviceType: String(r.service_type) as ServiceApplicationType,
        departmentName: String(r.department_name),
        linkedConversationId: r.linked_conversation_id ? Number(r.linked_conversation_id) : null,
        linkedConversationCode: r.linked_conversation_code ? String(r.linked_conversation_code) : null,
        productId: String(r.product_id || ''),
        productName: String(r.product_name || ''),
        requestedAmount: Number(r.requested_amount || 0),
        termMonths: Number(r.term_months || 0),
        payoutMethod: String(r.payout_method || ''),
        payoutDetails: String(r.payout_details || ''),
        payload: (() => {
          try {
            return JSON.parse(String(r.payload_json || '{}'));
          } catch {
            return {};
          }
        })(),
        requiredComakerCount: Number(r.required_comaker_count || 0),
        approvedComakerCount: Number(r.approved_comaker_count || 0),
        status: String(r.status),
        memberNotes: String(r.member_notes || ''),
        staffRemarks: String(r.staff_remarks || ''),
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
        comakers:
          r.service_type === 'loan' ? hydrateServiceApplicationComakers(db, Number(r.id)) : [],
      }));

      res.json({ applications });
    })
  );

  // Member's Co-Maker Approval Inbox (requests where signed-in member is nominated as co-maker)
  router.get(
    '/me/comaker-requests',
    requireMemberAuth(db),
    asyncHandler((req, res) => {
      const rows = db
        .prepare(
          `SELECT c.id as comaker_row_id, c.slot_number, c.status as comaker_status,
                  c.consent_accepted, c.decision_note, c.decided_at, c.created_at as requested_at,
                  a.id as application_id, a.reference_code, a.product_name, a.requested_amount,
                  a.term_months, a.status as application_status, a.required_comaker_count,
                  a.approved_comaker_count, a.payload_json, a.created_at as applied_at,
                  borrower.full_name as borrower_name, borrower.branch_or_office as borrower_branch,
                  borrower.membership_number as borrower_membership_number
           FROM loan_application_comakers c
           JOIN member_service_applications a ON a.id = c.application_id
           JOIN member_accounts borrower ON borrower.id = a.member_id
           WHERE c.comaker_member_id = ?
             AND c.status != 'replaced'
           ORDER BY CASE WHEN c.status = 'pending' THEN 0 ELSE 1 END ASC, c.created_at DESC`
        )
        .all(req.member!.id) as Array<Record<string, unknown>>;

      const requests = rows.map((r) => {
        let purpose = '';
        try {
          const p = JSON.parse(String(r.payload_json || '{}'));
          purpose = String(p.purpose || '');
        } catch {
          purpose = '';
        }
        return {
          comakerRowId: Number(r.comaker_row_id),
          slotNumber: Number(r.slot_number),
          comakerStatus: String(r.comaker_status),
          consentAccepted: Boolean(r.consent_accepted),
          decisionNote: String(r.decision_note || ''),
          decidedAt: r.decided_at ? String(r.decided_at) : null,
          requestedAt: String(r.requested_at),
          applicationId: Number(r.application_id),
          referenceCode: String(r.reference_code),
          productName: String(r.product_name),
          requestedAmount: Number(r.requested_amount || 0),
          termMonths: Number(r.term_months || 0),
          purpose,
          applicationStatus: String(r.application_status),
          requiredComakerCount: Number(r.required_comaker_count || 0),
          approvedComakerCount: Number(r.approved_comaker_count || 0),
          appliedAt: String(r.applied_at),
          borrowerName: String(r.borrower_name),
          borrowerBranch: String(r.borrower_branch || 'QPSTEMPC Member'),
          borrowerMaskedMembershipNumber: maskIdentifier(String(r.borrower_membership_number || '')),
        };
      });

      res.json({ requests });
    })
  );

  // Co-maker approves or declines a pending co-maker request
  router.post(
    '/me/comaker-requests/:comakerRowId/decide',
    requireMemberAuth(db, { requireVerifiedMember: true, allowRestricted: false }),
    requireOnlineServicesEnabled('comaker_decision'),
    asyncHandler((req, res) => {
      const comakerRowId = Number(req.params.comakerRowId);
      const schema = z.object({
        decision: z.enum(['approved', 'declined']),
        consentAccepted: z.boolean().optional().default(false),
        note: z.string().trim().max(400).optional().default(''),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid decision.', code: 'VALIDATION_ERROR' });
        return;
      }

      const { decision, consentAccepted, note } = parsed.data;
      if (decision === 'approved' && !consentAccepted) {
        res.status(400).json({
          error: 'You must confirm the Co-Maker Undertaking acknowledgement before approving.',
          code: 'CONSENT_REQUIRED',
        });
        return;
      }
      if (containsProhibitedFinancialCredential(note)) {
        res.status(400).json({
          error: 'Never enter ATM PINs, CVVs, banking passwords, or OTP codes.',
          code: 'PROHIBITED_SENSITIVE_DATA',
        });
        return;
      }

      const comakerRow = db
        .prepare(
          `SELECT c.id, c.application_id, c.slot_number, c.comaker_member_id, c.status,
                  a.reference_code, a.member_id as borrower_id, a.department_id,
                  a.linked_conversation_id, a.product_name, a.requested_amount,
                  a.required_comaker_count, a.status as app_status
           FROM loan_application_comakers c
           JOIN member_service_applications a ON a.id = c.application_id
           WHERE c.id = ?`
        )
        .get(comakerRowId) as
        | {
            id: number;
            application_id: number;
            slot_number: number;
            comaker_member_id: number;
            status: string;
            reference_code: string;
            borrower_id: number;
            department_id: number;
            linked_conversation_id: number | null;
            product_name: string;
            requested_amount: number;
            required_comaker_count: number;
            app_status: string;
          }
        | undefined;

      if (!comakerRow || comakerRow.comaker_member_id !== req.member!.id) {
        res.status(404).json({ error: 'Co-maker request not found.', code: 'NOT_FOUND' });
        return;
      }
      if (comakerRow.status !== 'pending') {
        res.status(409).json({
          error: `This co-maker request has already been ${comakerRow.status}.`,
          code: 'ALREADY_DECIDED',
        });
        return;
      }
      if (['cancelled', 'declined', 'released'].includes(comakerRow.app_status)) {
        res.status(409).json({
          error: 'This loan application is no longer accepting co-maker decisions.',
          code: 'APPLICATION_CLOSED',
        });
        return;
      }

      const clientIp = extractClientIp(req);
      const outcome = withTransaction(db, () => {
        db.prepare(
          `UPDATE loan_application_comakers
           SET status = ?, consent_accepted = ?, decision_note = ?, consent_ip = ?, decided_at = datetime('now')
           WHERE id = ?`
        ).run(decision, decision === 'approved' ? 1 : 0, note, clientIp, comakerRowId);

        const approvedCount = (
          db
            .prepare(
              `SELECT COUNT(*) as c
               FROM loan_application_comakers
               WHERE application_id = ? AND status = 'approved'`
            )
            .get(comakerRow.application_id) as { c: number }
        ).c;

        let nextAppStatus = comakerRow.app_status;
        const allApproved = approvedCount >= comakerRow.required_comaker_count;
        if (decision === 'approved' && allApproved && comakerRow.app_status === 'awaiting_comakers') {
          nextAppStatus = 'submitted';
        }

        db.prepare(
          `UPDATE member_service_applications
           SET approved_comaker_count = ?, status = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(approvedCount, nextAppStatus, comakerRow.application_id);

        recordAppHistory(db, {
          applicationKind: 'service',
          applicationId: comakerRow.application_id,
          visibility: 'public',
          actorType: 'comaker',
          actorName: req.member!.fullName,
          action: decision === 'approved' ? 'comaker_approved' : 'comaker_declined',
          fromStatus: comakerRow.app_status,
          toStatus: nextAppStatus,
          notes:
            decision === 'approved'
              ? `Co-Maker #${comakerRow.slot_number} (${req.member!.fullName}) approved the loan application.${allApproved ? ' All required co-makers have approved; forwarded to Loans Department for assessment.' : ''}`
              : `Co-Maker #${comakerRow.slot_number} (${req.member!.fullName}) declined.${note ? ` Reason: ${note}` : ''} You may select a replacement co-maker.`,
        });

        // Post milestone into linked Messenger conversation
        if (comakerRow.linked_conversation_id) {
          const msgBody =
            decision === 'approved'
              ? `[Co-Maker Update · ${comakerRow.reference_code}] ${req.member!.fullName} approved as Co-Maker #${comakerRow.slot_number} (${approvedCount}/${comakerRow.required_comaker_count} approved).${allApproved ? ' All required co-makers are complete — ready for Loans review.' : ''}`
              : `[Co-Maker Update · ${comakerRow.reference_code}] ${req.member!.fullName} declined as Co-Maker #${comakerRow.slot_number}.${note ? ` Reason: ${note}` : ''} Open Services to assign a replacement co-maker.`;

          const msgIns = db
            .prepare(
              `INSERT INTO member_conversation_messages
               (conversation_id, sender_type, visibility, body)
               VALUES (?, 'system', 'public', ?)`
            )
            .run(comakerRow.linked_conversation_id, msgBody);

          db.prepare(
            `UPDATE member_conversations SET last_activity_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`
          ).run(comakerRow.linked_conversation_id);

          broadcastConversationUpdate({
            memberId: comakerRow.borrower_id,
            departmentId: comakerRow.department_id,
            assignedEmployeeId: null,
            type: 'message:created',
            conversationId: comakerRow.linked_conversation_id,
            visibility: 'public',
            payload: {
              message: {
                id: Number(msgIns.lastInsertRowid),
                conversation_id: comakerRow.linked_conversation_id,
                sender_type: 'system',
                sender_name: 'QPSTEMPC LINK',
                visibility: 'public',
                body: msgBody,
                created_at: new Date().toISOString(),
              },
            },
          });
        }

        // Notify borrower
        createMemberNotification(db, {
          memberId: comakerRow.borrower_id,
          title:
            decision === 'approved'
              ? allApproved
                ? `All Co-Makers Approved (${comakerRow.reference_code})`
                : `Co-Maker Approved (${comakerRow.reference_code})`
              : `Co-Maker Declined (${comakerRow.reference_code})`,
          body:
            decision === 'approved'
              ? allApproved
                ? `${req.member!.fullName} approved your ${comakerRow.product_name} application. All required co-makers are complete and your loan is now queued for Loans review.`
                : `${req.member!.fullName} approved as Co-Maker #${comakerRow.slot_number} (${approvedCount}/${comakerRow.required_comaker_count}).`
              : `${req.member!.fullName} declined your co-maker request. Open Services to replace this co-maker without re-applying.`,
          category: 'applications',
          linkPath: '/portal/services',
        });

        return { approvedCount, nextAppStatus, allApproved };
      });

      emitToMember(comakerRow.borrower_id, {
        type: 'application:updated',
        applicationId: comakerRow.application_id,
        referenceCode: comakerRow.reference_code,
        status: outcome.nextAppStatus,
      });
      emitToMember(req.member!.id, {
        type: 'application:updated',
        applicationId: comakerRow.application_id,
      });
      emitToStaffConversationWatchers(comakerRow.department_id, null, {
        type: 'application:updated',
        applicationKind: 'service',
        applicationId: comakerRow.application_id,
      });

      void dispatchTransactionalNotice(db, {
        memberId: comakerRow.borrower_id,
        eventType: decision === 'approved' ? 'comaker_approved' : 'comaker_declined',
        entityType: 'member_service_application',
        entityId: comakerRow.application_id,
        smsText:
          decision === 'approved'
            ? outcome.allApproved
              ? `QPSTEMPC LINK (${comakerRow.reference_code}): All required co-makers have approved your ${comakerRow.product_name} application. It is now queued for Loans review.`
              : `QPSTEMPC LINK (${comakerRow.reference_code}): ${req.member!.fullName} approved as Co-Maker #${comakerRow.slot_number} (${outcome.approvedCount}/${comakerRow.required_comaker_count}).`
            : `QPSTEMPC LINK (${comakerRow.reference_code}): Co-Maker #${comakerRow.slot_number} declined your nomination. Sign in to Online Services to nominate a replacement without re-applying.`,
        emailSubject:
          decision === 'approved'
            ? `QPSTEMPC Co-Maker Approved (${comakerRow.reference_code})`
            : `QPSTEMPC Co-Maker Action Needed (${comakerRow.reference_code})`,
        emailBody:
          decision === 'approved'
            ? `Dear QPSTEMPC Member,\n\n${req.member!.fullName} approved your co-maker nomination for ${comakerRow.product_name} (${comakerRow.reference_code}).${outcome.allApproved ? '\n\nAll required co-makers are now complete, and your loan application has been routed to the Loans Department for review.' : `\n\nCo-Maker Progress: ${outcome.approvedCount} of ${comakerRow.required_comaker_count} approved.`}\n\nSign in to QPSTEMPC LINK → Online Services to track your application.`
            : `Dear QPSTEMPC Member,\n\n${req.member!.fullName} declined your co-maker nomination on ${comakerRow.product_name} (${comakerRow.reference_code}).\n\nYou can select a replacement co-maker directly inside QPSTEMPC LINK → Online Services without re-submitting your loan application.`,
      });

      checkpointDatabase(db, 'PASSIVE');
      res.json({
        decided: true,
        decision,
        approvedComakerCount: outcome.approvedCount,
        applicationStatus: outcome.nextAppStatus,
      });
    })
  );

  // Submit Loan Application (Verified Member + optional attachments + co-maker slots)
  router.post(
    '/me/loan',
    requireMemberAuth(db, { requireVerifiedMember: true, allowRestricted: false }),
    requireOnlineServicesEnabled('loan_application'),
    upload.array('files', 4),
    asyncHandler((req, res) => {
      const files = (req.files as Express.Multer.File[] | undefined) || [];
      const schema = z.object({
        productId: z.string().trim().min(1, 'Select a loan product'),
        requestedAmount: z.coerce.number().min(1000, 'Loan amount must be at least ₱1,000').max(10_000_000),
        termMonths: z.coerce.number().int().min(1).max(120),
        purpose: z.string().trim().min(3, 'Loan purpose is required').max(300),
        payoutMethod: z.string().trim().min(2, 'Select a preferred payout method').max(120),
        payoutDetails: z.string().trim().max(240).optional().default(''),
        employeeNumber: z.string().trim().max(60).optional().default(''),
        memberNotes: z.string().trim().max(1000).optional().default(''),
        comakerMemberIds: z.union([z.string(), z.array(z.coerce.number().int().positive())]).optional(),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        cleanupUploadedFiles(files);
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Please complete all required loan fields.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      const d = parsed.data;
      if (containsProhibitedFinancialCredential(`${d.purpose} ${d.payoutDetails} ${d.memberNotes}`)) {
        cleanupUploadedFiles(files);
        res.status(400).json({
          error: 'Never enter ATM PINs, CVVs, banking passwords, or OTP codes.',
          code: 'PROHIBITED_SENSITIVE_DATA',
        });
        return;
      }

      // Resolve loan product from live catalog
      const catalog = loadActiveLoanCatalog(db);
      const product = catalog.products.find((p) => p.productId === d.productId && p.status === 'active');
      if (!product) {
        cleanupUploadedFiles(files);
        res.status(400).json({ error: 'Selected loan product is not currently active.', code: 'INVALID_PRODUCT' });
        return;
      }

      let comakerIds: number[] = [];
      if (Array.isArray(d.comakerMemberIds)) {
        comakerIds = d.comakerMemberIds.map(Number).filter((n) => Number.isInteger(n) && n > 0);
      } else if (typeof d.comakerMemberIds === 'string' && d.comakerMemberIds.trim()) {
        try {
          const parsedIds = JSON.parse(d.comakerMemberIds);
          if (Array.isArray(parsedIds)) {
            comakerIds = parsedIds.map(Number).filter((n) => Number.isInteger(n) && n > 0);
          }
        } catch {
          comakerIds = d.comakerMemberIds
            .split(',')
            .map((x) => Number(x.trim()))
            .filter((n) => Number.isInteger(n) && n > 0);
        }
      }

      const requiredComakers = deriveRequiredComakerCount(product, d.requestedAmount);
      const uniqueComakerIds = Array.from(new Set(comakerIds));
      if (uniqueComakerIds.includes(req.member!.id)) {
        cleanupUploadedFiles(files);
        res.status(400).json({ error: 'You cannot select yourself as a co-maker.', code: 'SELF_COMAKER_FORBIDDEN' });
        return;
      }
      if (uniqueComakerIds.length < requiredComakers) {
        cleanupUploadedFiles(files);
        res.status(400).json({
          error: `${product.name} requires ${requiredComakers} verified active co-maker${requiredComakers > 1 ? 's' : ''}.`,
          code: 'COMAKERS_REQUIRED',
        });
        return;
      }

      const selectedIds = uniqueComakerIds.slice(0, Math.max(requiredComakers, 3));
      const verifiedComakers: Array<{ id: number; full_name: string }> = [];
      for (const cid of selectedIds) {
        const cm = db
          .prepare(`SELECT id, full_name FROM member_accounts WHERE id = ? AND account_status = 'verified_member'`)
          .get(cid) as { id: number; full_name: string } | undefined;
        if (!cm) {
          cleanupUploadedFiles(files);
          res.status(400).json({
            error: 'Every nominated co-maker must be an active verified QPSTEMPC member.',
            code: 'INVALID_COMAKER',
          });
          return;
        }
        verifiedComakers.push(cm);
      }

      // Pre-validate attachments before transaction
      const settings = getPortalSettings(db);
      const maxBytes = settings.maxAttachmentMb * 1024 * 1024;
      for (const f of files) {
        const check = validatePortalAttachmentFile(
          f.path,
          f.originalname,
          f.mimetype,
          f.size,
          settings.allowedExtensions,
          maxBytes
        );
        if (!check.ok) {
          cleanupUploadedFiles(files);
          res.status(400).json({ error: check.error, code: check.code });
          return;
        }
      }

      const referenceCode = generateSequentialCode(db, 'LON', 'member_service_applications', 'reference_code');
      const initialStatus = requiredComakers > 0 ? 'awaiting_comakers' : 'submitted';
      const empNo = d.employeeNumber || req.member!.employeeNumber || '';

      const created = withTransaction(db, () => {
        if (empNo && empNo !== req.member!.employeeNumber) {
          db.prepare(`UPDATE member_accounts SET employee_number = ?, updated_at = datetime('now') WHERE id = ?`).run(
            empNo,
            req.member!.id
          );
        }

        const openingLines = [
          `[Online Loan Application · ${referenceCode}]`,
          `• Loan Product: ${product.name}`,
          `• Requested Amount: ₱${d.requestedAmount.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
          `• Preferred Term: ${d.termMonths} months`,
          `• Purpose: ${d.purpose}`,
          `• Payout Preference: ${d.payoutMethod}${d.payoutDetails ? ` (${d.payoutDetails})` : ''}`,
          ...(requiredComakers > 0
            ? [`• Co-Makers Nominated: ${verifiedComakers.map((c) => c.full_name).join(', ')} (0/${requiredComakers} approved)`]
            : ['• Co-Makers: Not required for this product']),
          ...(d.memberNotes ? ['', `Member Notes: ${d.memberNotes}`] : []),
        ].join('\n');

        const linked = createLinkedConversationForApplication(db, {
          memberId: req.member!.id,
          categorySlug: 'loans',
          subcategorySlug: 'loan-application',
          subcategoryName: `Loan Application (${referenceCode})`,
          subject: `Loan Application · ${product.name} (${referenceCode})`,
          openingMessage: openingLines,
          intakePayload: {
            referenceCode,
            productId: product.productId,
            productName: product.name,
            requestedAmount: d.requestedAmount,
            termMonths: d.termMonths,
            purpose: d.purpose,
            employeeNumber: empNo,
          },
        });

        const ins = db
          .prepare(
            `INSERT INTO member_service_applications
             (reference_code, service_type, member_id, department_id, linked_conversation_id,
              product_id, product_name, requested_amount, term_months, payout_method, payout_details,
              payload_json, required_comaker_count, approved_comaker_count, status, member_notes)
             VALUES (?, 'loan', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`
          )
          .run(
            referenceCode,
            req.member!.id,
            linked.departmentId,
            linked.conversationId,
            product.productId,
            product.name,
            d.requestedAmount,
            d.termMonths,
            d.payoutMethod,
            d.payoutDetails,
            JSON.stringify({ purpose: d.purpose, employeeNumber: empNo }),
            requiredComakers,
            initialStatus,
            d.memberNotes
          );
        const appId = Number(ins.lastInsertRowid);

        for (let i = 0; i < verifiedComakers.length; i += 1) {
          const cm = verifiedComakers[i];
          db.prepare(
            `INSERT INTO loan_application_comakers
             (application_id, slot_number, comaker_member_id, status)
             VALUES (?, ?, ?, 'pending')`
          ).run(appId, i + 1, cm.id);

          createMemberNotification(db, {
            memberId: cm.id,
            title: `Co-Maker Approval Requested (${referenceCode})`,
            body: `${req.member!.fullName} selected you as Co-Maker #${i + 1} for a ${product.name} (₱${d.requestedAmount.toLocaleString('en-PH')}). Open Services → Co-Maker Approvals to review and respond.`,
            category: 'comaker',
            linkPath: '/portal/services?tab=comakers',
          });
        }

        recordAppHistory(db, {
          applicationKind: 'service',
          applicationId: appId,
          visibility: 'public',
          actorType: 'member',
          actorName: req.member!.fullName,
          action: 'submitted',
          toStatus: initialStatus,
          notes:
            requiredComakers > 0
              ? `Submitted ${product.name} application for ₱${d.requestedAmount.toLocaleString('en-PH')}. Waiting for ${requiredComakers} co-maker approval(s).`
              : `Submitted ${product.name} application for ₱${d.requestedAmount.toLocaleString('en-PH')}. Routed to Loans Department.`,
        });

        return { appId, linked };
      });

      const attResult = saveValidatedAttachments(files, {
        applicationKind: 'service',
        applicationId: created.appId,
        uploadedByType: 'member',
        uploadedById: req.member!.id,
        labels: ['Latest Payslip', 'Valid ID', 'Supporting Document', 'Additional Document'],
      });
      if (!attResult.ok) {
        res.status(400).json({ error: attResult.error, code: attResult.code });
        return;
      }

      for (let i = 0; i < verifiedComakers.length; i += 1) {
        const cm = verifiedComakers[i];
        emitToMember(cm.id, {
          type: 'comaker:requested',
          applicationId: created.appId,
          referenceCode,
        });
        void dispatchTransactionalNotice(db, {
          memberId: cm.id,
          eventType: 'comaker_nominated',
          entityType: 'member_service_application',
          entityId: created.appId,
          smsText: `QPSTEMPC LINK: ${req.member!.fullName} nominated you as Co-Maker #${i + 1} for ${product.name} (${referenceCode}). Sign in to QPSTEMPC LINK → Online Services to review and approve or decline.`,
          emailSubject: `QPSTEMPC Co-Maker Approval Requested (${referenceCode})`,
          emailBody: `Dear ${cm.full_name},\n\nFellow verified member ${req.member!.fullName} selected you as Co-Maker #${i + 1} for their ${product.name} application (${referenceCode}).\n\nPlease sign in to QPSTEMPC LINK → Online Services → Co-Maker Approvals to review the loan summary and approve or decline.\n\nNote: QPSTEMPC never asks for passwords, OTPs, or ATM PINs via email or SMS.`,
        });
      }
      emitToStaffConversationWatchers(created.linked.departmentId, null, {
        type: 'application:updated',
        applicationKind: 'service',
        applicationId: created.appId,
        referenceCode,
      });

      checkpointDatabase(db, 'PASSIVE');
      res.status(201).json({
        application: {
          id: created.appId,
          referenceCode,
          serviceType: 'loan',
          status: initialStatus,
          requiredComakerCount: requiredComakers,
          approvedComakerCount: 0,
          linkedConversationId: created.linked.conversationId,
          linkedConversationCode: created.linked.conversationCode,
          comakers: hydrateServiceApplicationComakers(db, created.appId),
        },
      });
    })
  );

  // Replace a declined or pending co-maker slot without re-applying
  router.post(
    '/me/:id/comakers/:comakerRowId/replace',
    requireMemberAuth(db, { requireVerifiedMember: true, allowRestricted: false }),
    requireOnlineServicesEnabled('comaker_replacement'),
    asyncHandler((req, res) => {
      const appId = Number(req.params.id);
      const comakerRowId = Number(req.params.comakerRowId);
      const schema = z.object({
        newComakerMemberId: z.coerce.number().int().positive(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: 'Select a valid replacement co-maker.', code: 'VALIDATION_ERROR' });
        return;
      }

      const newComakerId = parsed.data.newComakerMemberId;
      if (newComakerId === req.member!.id) {
        res.status(400).json({ error: 'You cannot select yourself as a co-maker.', code: 'SELF_COMAKER_FORBIDDEN' });
        return;
      }

      const appRow = db
        .prepare(
          `SELECT id, reference_code, member_id, service_type, product_name, requested_amount, status,
                  required_comaker_count, linked_conversation_id, department_id
           FROM member_service_applications
           WHERE id = ? AND member_id = ? AND service_type = 'loan'`
        )
        .get(appId, req.member!.id) as
        | {
            id: number;
            reference_code: string;
            member_id: number;
            service_type: string;
            product_name: string;
            requested_amount: number;
            status: string;
            required_comaker_count: number;
            linked_conversation_id: number | null;
            department_id: number;
          }
        | undefined;

      if (!appRow) {
        res.status(404).json({ error: 'Loan application not found.', code: 'NOT_FOUND' });
        return;
      }
      if (['approved', 'for_release', 'released', 'declined', 'cancelled'].includes(appRow.status)) {
        res.status(409).json({
          error: 'Co-makers can no longer be changed at this stage.',
          code: 'APPLICATION_LOCKED',
        });
        return;
      }

      const oldSlot = db
        .prepare(
          `SELECT id, slot_number, status, comaker_member_id
           FROM loan_application_comakers
           WHERE id = ? AND application_id = ?`
        )
        .get(comakerRowId, appId) as
        | { id: number; slot_number: number; status: string; comaker_member_id: number }
        | undefined;

      if (!oldSlot || !['pending', 'declined'].includes(oldSlot.status)) {
        res.status(409).json({
          error: 'Only a pending or declined co-maker slot can be replaced.',
          code: 'SLOT_NOT_REPLACEABLE',
        });
        return;
      }

      const newComaker = db
        .prepare(`SELECT id, full_name FROM member_accounts WHERE id = ? AND account_status = 'verified_member'`)
        .get(newComakerId) as { id: number; full_name: string } | undefined;
      if (!newComaker) {
        res.status(400).json({ error: 'Replacement co-maker must be an active verified member.', code: 'INVALID_COMAKER' });
        return;
      }

      const duplicate = db
        .prepare(
          `SELECT id FROM loan_application_comakers
           WHERE application_id = ? AND comaker_member_id = ? AND status IN ('pending', 'approved')`
        )
        .get(appId, newComakerId);
      if (duplicate) {
        res.status(409).json({
          error: 'This member is already an active co-maker on your application.',
          code: 'DUPLICATE_COMAKER',
        });
        return;
      }

      withTransaction(db, () => {
        db.prepare(`UPDATE loan_application_comakers SET status = 'replaced' WHERE id = ?`).run(oldSlot.id);
        db.prepare(
          `INSERT INTO loan_application_comakers
           (application_id, slot_number, comaker_member_id, status)
           VALUES (?, ?, ?, 'pending')`
        ).run(appId, oldSlot.slot_number, newComaker.id);

        db.prepare(
          `UPDATE member_service_applications
           SET status = 'awaiting_comakers', updated_at = datetime('now')
           WHERE id = ?`
        ).run(appId);

        recordAppHistory(db, {
          applicationKind: 'service',
          applicationId: appId,
          visibility: 'public',
          actorType: 'member',
          actorName: req.member!.fullName,
          action: 'comaker_replaced',
          fromStatus: appRow.status,
          toStatus: 'awaiting_comakers',
          notes: `Replaced Co-Maker #${oldSlot.slot_number} with ${newComaker.full_name}.`,
        });

        createMemberNotification(db, {
          memberId: newComaker.id,
          title: `Co-Maker Approval Requested (${appRow.reference_code})`,
          body: `${req.member!.fullName} selected you as Co-Maker #${oldSlot.slot_number} for a ${appRow.product_name} (₱${appRow.requested_amount.toLocaleString('en-PH')}). Open Services → Co-Maker Approvals to respond.`,
          category: 'comaker',
          linkPath: '/portal/services?tab=comakers',
        });
      });

      emitToMember(newComaker.id, {
        type: 'comaker:requested',
        applicationId: appId,
        referenceCode: appRow.reference_code,
      });

      void dispatchTransactionalNotice(db, {
        memberId: newComaker.id,
        eventType: 'comaker_nominated_replacement',
        entityType: 'member_service_application',
        entityId: appId,
        smsText: `QPSTEMPC LINK: ${req.member!.fullName} nominated you as Co-Maker #${oldSlot.slot_number} for ${appRow.product_name} (${appRow.reference_code}). Sign in to Online Services to respond.`,
        emailSubject: `QPSTEMPC Co-Maker Approval Requested (${appRow.reference_code})`,
        emailBody: `Dear ${newComaker.full_name},\n\n${req.member!.fullName} selected you as Co-Maker #${oldSlot.slot_number} for their ${appRow.product_name} application (${appRow.reference_code}).\n\nPlease sign in to QPSTEMPC LINK → Online Services → Co-Maker Approvals to review and respond.`,
      });

      checkpointDatabase(db, 'PASSIVE');
      res.json({
        replaced: true,
        comakers: hydrateServiceApplicationComakers(db, appId),
      });
    })
  );

  // Submit Savings Withdrawal Request
  router.post(
    '/me/withdrawal',
    requireMemberAuth(db, { requireVerifiedMember: true, allowRestricted: false }),
    requireOnlineServicesEnabled('savings_withdrawal'),
    upload.array('files', 3),
    asyncHandler((req, res) => {
      const files = (req.files as Express.Multer.File[] | undefined) || [];
      const schema = z.object({
        withdrawalSource: z.string().trim().min(2, 'Select withdrawal source').max(80),
        requestedAmount: z.coerce.number().min(100, 'Minimum withdrawal amount is ₱100').max(10_000_000),
        payoutMethod: z.string().trim().min(2, 'Select payout method').max(120),
        payoutDetails: z.string().trim().max(240).optional().default(''),
        pickupBranch: z.string().trim().max(100).optional().default(''),
        employeeNumber: z.string().trim().max(60).optional().default(''),
        memberNotes: z.string().trim().max(1000).optional().default(''),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        cleanupUploadedFiles(files);
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid withdrawal details.', code: 'VALIDATION_ERROR' });
        return;
      }

      const d = parsed.data;
      if (containsProhibitedFinancialCredential(`${d.payoutDetails} ${d.memberNotes}`)) {
        cleanupUploadedFiles(files);
        res.status(400).json({
          error: 'Never enter ATM PINs, CVVs, banking passwords, or OTP codes.',
          code: 'PROHIBITED_SENSITIVE_DATA',
        });
        return;
      }

      const settings = getPortalSettings(db);
      const maxBytes = settings.maxAttachmentMb * 1024 * 1024;
      for (const f of files) {
        const check = validatePortalAttachmentFile(f.path, f.originalname, f.mimetype, f.size, settings.allowedExtensions, maxBytes);
        if (!check.ok) {
          cleanupUploadedFiles(files);
          res.status(400).json({ error: check.error, code: check.code });
          return;
        }
      }

      const referenceCode = generateSequentialCode(db, 'WDL', 'member_service_applications', 'reference_code');
      const empNo = d.employeeNumber || req.member!.employeeNumber || '';

      const created = withTransaction(db, () => {
        if (empNo && empNo !== req.member!.employeeNumber) {
          db.prepare(`UPDATE member_accounts SET employee_number = ?, updated_at = datetime('now') WHERE id = ?`).run(
            empNo,
            req.member!.id
          );
        }

        const openingLines = [
          `[Savings Withdrawal Request · ${referenceCode}]`,
          `• Source Account: ${d.withdrawalSource}`,
          `• Requested Amount: ₱${d.requestedAmount.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
          `• Employee Number: ${empNo || 'Not provided'}`,
          `• Payout Option: ${d.payoutMethod}`,
          ...(d.payoutDetails ? [`• Account / Recipient Details: ${d.payoutDetails}`] : []),
          ...(d.pickupBranch ? [`• Pickup Branch: ${d.pickupBranch}`] : []),
          ...(d.memberNotes ? ['', `Member Notes: ${d.memberNotes}`] : []),
        ].join('\n');

        const linked = createLinkedConversationForApplication(db, {
          memberId: req.member!.id,
          categorySlug: 'collection',
          subcategorySlug: 'withdrawal',
          subcategoryName: `Withdrawal Request (${referenceCode})`,
          subject: `Savings Withdrawal · ${d.withdrawalSource} (${referenceCode})`,
          openingMessage: openingLines,
          intakePayload: {
            referenceCode,
            withdrawalSource: d.withdrawalSource,
            requestedAmount: d.requestedAmount,
            payoutMethod: d.payoutMethod,
            payoutDetails: d.payoutDetails,
            pickupBranch: d.pickupBranch,
            employeeNumber: empNo,
          },
        });

        const ins = db
          .prepare(
            `INSERT INTO member_service_applications
             (reference_code, service_type, member_id, department_id, linked_conversation_id,
              product_name, requested_amount, payout_method, payout_details, payload_json, status, member_notes)
             VALUES (?, 'savings_withdrawal', ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', ?)`
          )
          .run(
            referenceCode,
            req.member!.id,
            linked.departmentId,
            linked.conversationId,
            d.withdrawalSource,
            d.requestedAmount,
            d.payoutMethod,
            d.payoutDetails,
            JSON.stringify({
              withdrawalSource: d.withdrawalSource,
              pickupBranch: d.pickupBranch,
              employeeNumber: empNo,
            }),
            d.memberNotes
          );
        const appId = Number(ins.lastInsertRowid);

        recordAppHistory(db, {
          applicationKind: 'service',
          applicationId: appId,
          visibility: 'public',
          actorType: 'member',
          actorName: req.member!.fullName,
          action: 'submitted',
          toStatus: 'submitted',
          notes: `Submitted ${d.withdrawalSource} withdrawal request for ₱${d.requestedAmount.toLocaleString('en-PH')}.`,
        });

        return { appId, linked };
      });

      const attResult = saveValidatedAttachments(files, {
        applicationKind: 'service',
        applicationId: created.appId,
        uploadedByType: 'member',
        uploadedById: req.member!.id,
        labels: ['Valid ID / Passbook', 'Supporting Document', 'Additional Document'],
      });
      if (!attResult.ok) {
        res.status(400).json({ error: attResult.error, code: attResult.code });
        return;
      }

      emitToStaffConversationWatchers(created.linked.departmentId, null, {
        type: 'application:updated',
        applicationKind: 'service',
        applicationId: created.appId,
        referenceCode,
      });

      checkpointDatabase(db, 'PASSIVE');
      res.status(201).json({
        application: {
          id: created.appId,
          referenceCode,
          serviceType: 'savings_withdrawal',
          status: 'submitted',
          linkedConversationId: created.linked.conversationId,
          linkedConversationCode: created.linked.conversationCode,
        },
      });
    })
  );

  // Submit Excess Payment Refund (Sukli) Request
  router.post(
    '/me/sukli',
    requireMemberAuth(db, { requireVerifiedMember: true, allowRestricted: false }),
    requireOnlineServicesEnabled('sukli_refund'),
    upload.array('files', 3),
    asyncHandler((req, res) => {
      const files = (req.files as Express.Multer.File[] | undefined) || [];
      const schema = z.object({
        payrollPeriod: z.string().trim().min(2, 'Specify the applicable payroll month or period').max(120),
        estimatedAmount: z.coerce.number().min(0).max(5_000_000).optional().default(0),
        payoutMethod: z.string().trim().min(2, 'Select remittance option').max(120),
        payoutDetails: z.string().trim().max(240).optional().default(''),
        pickupBranch: z.string().trim().max(100).optional().default(''),
        employeeNumber: z.string().trim().min(2, 'Employee number is required for payroll matching').max(60),
        memberNotes: z.string().trim().max(1000).optional().default(''),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        cleanupUploadedFiles(files);
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid Sukli request details.', code: 'VALIDATION_ERROR' });
        return;
      }

      const d = parsed.data;
      if (containsProhibitedFinancialCredential(`${d.payoutDetails} ${d.memberNotes} ${d.payrollPeriod}`)) {
        cleanupUploadedFiles(files);
        res.status(400).json({
          error: 'Never enter ATM PINs, CVVs, banking passwords, or OTP codes.',
          code: 'PROHIBITED_SENSITIVE_DATA',
        });
        return;
      }

      const settings = getPortalSettings(db);
      const maxBytes = settings.maxAttachmentMb * 1024 * 1024;
      for (const f of files) {
        const check = validatePortalAttachmentFile(f.path, f.originalname, f.mimetype, f.size, settings.allowedExtensions, maxBytes);
        if (!check.ok) {
          cleanupUploadedFiles(files);
          res.status(400).json({ error: check.error, code: check.code });
          return;
        }
      }

      const referenceCode = generateSequentialCode(db, 'SKL', 'member_service_applications', 'reference_code');

      const created = withTransaction(db, () => {
        if (d.employeeNumber && d.employeeNumber !== req.member!.employeeNumber) {
          db.prepare(`UPDATE member_accounts SET employee_number = ?, updated_at = datetime('now') WHERE id = ?`).run(
            d.employeeNumber,
            req.member!.id
          );
        }

        const openingLines = [
          `[Excess Payment Refund (Sukli) Request · ${referenceCode}]`,
          `• Payroll Period: ${d.payrollPeriod}`,
          `• Employee Number: ${d.employeeNumber}`,
          ...(d.estimatedAmount > 0 ? [`• Estimated Excess Amount: ₱${d.estimatedAmount.toLocaleString('en-PH', { minimumFractionDigits: 2 })}`] : []),
          `• Remittance Option: ${d.payoutMethod}`,
          ...(d.payoutDetails ? [`• Account / Recipient Details: ${d.payoutDetails}`] : []),
          ...(d.pickupBranch ? [`• Pickup Branch: ${d.pickupBranch}`] : []),
          ...(d.memberNotes ? ['', `Member Notes: ${d.memberNotes}`] : []),
        ].join('\n');

        const linked = createLinkedConversationForApplication(db, {
          memberId: req.member!.id,
          categorySlug: 'collection',
          subcategorySlug: 'excess-payment-refund',
          subcategoryName: `Sukli Refund (${referenceCode})`,
          subject: `Sukli Refund · ${d.payrollPeriod} (${referenceCode})`,
          openingMessage: openingLines,
          intakePayload: {
            referenceCode,
            payrollPeriod: d.payrollPeriod,
            estimatedAmount: d.estimatedAmount,
            payoutMethod: d.payoutMethod,
            payoutDetails: d.payoutDetails,
            employeeNumber: d.employeeNumber,
          },
        });

        const ins = db
          .prepare(
            `INSERT INTO member_service_applications
             (reference_code, service_type, member_id, department_id, linked_conversation_id,
              product_name, requested_amount, payout_method, payout_details, payload_json, status, member_notes)
             VALUES (?, 'sukli_refund', ?, ?, ?, ?, ?, ?, ?, ?, 'submitted', ?)`
          )
          .run(
            referenceCode,
            req.member!.id,
            linked.departmentId,
            linked.conversationId,
            `Sukli · ${d.payrollPeriod}`,
            d.estimatedAmount,
            d.payoutMethod,
            d.payoutDetails,
            JSON.stringify({
              payrollPeriod: d.payrollPeriod,
              pickupBranch: d.pickupBranch,
              employeeNumber: d.employeeNumber,
            }),
            d.memberNotes
          );
        const appId = Number(ins.lastInsertRowid);

        recordAppHistory(db, {
          applicationKind: 'service',
          applicationId: appId,
          visibility: 'public',
          actorType: 'member',
          actorName: req.member!.fullName,
          action: 'submitted',
          toStatus: 'submitted',
          notes: `Submitted Sukli refund request for ${d.payrollPeriod}.`,
        });

        return { appId, linked };
      });

      const attResult = saveValidatedAttachments(files, {
        applicationKind: 'service',
        applicationId: created.appId,
        uploadedByType: 'member',
        uploadedById: req.member!.id,
        labels: ['Payslip / Deduction Notice', 'Valid ID', 'Supporting Document'],
      });
      if (!attResult.ok) {
        res.status(400).json({ error: attResult.error, code: attResult.code });
        return;
      }

      emitToStaffConversationWatchers(created.linked.departmentId, null, {
        type: 'application:updated',
        applicationKind: 'service',
        applicationId: created.appId,
        referenceCode,
      });

      checkpointDatabase(db, 'PASSIVE');
      res.status(201).json({
        application: {
          id: created.appId,
          referenceCode,
          serviceType: 'sukli_refund',
          status: 'submitted',
          linkedConversationId: created.linked.conversationId,
          linkedConversationCode: created.linked.conversationCode,
        },
      });
    })
  );

  // Member application detail (strictly member-safe: omits internal_notes & visibility='internal')
  router.get(
    '/me/:id',
    requireMemberAuth(db),
    asyncHandler((req, res) => {
      const appId = Number(req.params.id);
      const row = db
        .prepare(
          `SELECT a.id, a.reference_code, a.service_type, a.department_id, d.name as department_name,
                  a.linked_conversation_id, conv.conversation_code as linked_conversation_code,
                  a.linked_remittance_id, a.product_id, a.product_name, a.requested_amount, a.term_months,
                  a.payout_method, a.payout_details, a.payload_json,
                  a.required_comaker_count, a.approved_comaker_count, a.status,
                  a.member_notes, a.staff_remarks, a.created_at, a.updated_at
           FROM member_service_applications a
           JOIN departments d ON d.id = a.department_id
           LEFT JOIN member_conversations conv ON conv.id = a.linked_conversation_id
           WHERE a.id = ? AND a.member_id = ?`
        )
        .get(appId, req.member!.id) as Record<string, unknown> | undefined;

      if (!row) {
        res.status(404).json({ error: 'Application not found.', code: 'NOT_FOUND' });
        return;
      }

      const history = db
        .prepare(
          `SELECT id, actor_type, actor_name, action, from_status, to_status, notes, created_at
           FROM application_status_history
           WHERE application_kind = 'service' AND application_id = ? AND visibility = 'public'
           ORDER BY id ASC`
        )
        .all(appId);

      const attachments = db
        .prepare(
          `SELECT id, document_label, original_filename, mime_type, file_size, created_at
           FROM application_attachments
           WHERE application_kind = 'service' AND application_id = ?
           ORDER BY id ASC`
        )
        .all(appId);

      res.json({
        application: {
          id: Number(row.id),
          referenceCode: String(row.reference_code),
          serviceType: String(row.service_type),
          departmentName: String(row.department_name),
          linkedConversationId: row.linked_conversation_id ? Number(row.linked_conversation_id) : null,
          linkedConversationCode: row.linked_conversation_code ? String(row.linked_conversation_code) : null,
          productId: String(row.product_id || ''),
          productName: String(row.product_name || ''),
          requestedAmount: Number(row.requested_amount || 0),
          termMonths: Number(row.term_months || 0),
          payoutMethod: String(row.payout_method || ''),
          payoutDetails: String(row.payout_details || ''),
          payload: (() => {
            try {
              return JSON.parse(String(row.payload_json || '{}'));
            } catch {
              return {};
            }
          })(),
          requiredComakerCount: Number(row.required_comaker_count || 0),
          approvedComakerCount: Number(row.approved_comaker_count || 0),
          status: String(row.status),
          memberNotes: String(row.member_notes || ''),
          staffRemarks: String(row.staff_remarks || ''),
          createdAt: String(row.created_at),
          updatedAt: String(row.updated_at),
          comakers: row.service_type === 'loan' ? hydrateServiceApplicationComakers(db, appId) : [],
        },
        history,
        attachments,
      });
    })
  );

  // Member cancels their own early-stage application
  router.post(
    '/me/:id/cancel',
    requireMemberAuth(db),
    requireOnlineServicesEnabled('application_cancel'),
    asyncHandler((req, res) => {
      const appId = Number(req.params.id);
      const row = db
        .prepare(
          `SELECT id, reference_code, status, department_id
           FROM member_service_applications
           WHERE id = ? AND member_id = ?`
        )
        .get(appId, req.member!.id) as
        | { id: number; reference_code: string; status: string; department_id: number }
        | undefined;

      if (!row) {
        res.status(404).json({ error: 'Application not found.', code: 'NOT_FOUND' });
        return;
      }
      if (!['awaiting_comakers', 'submitted', 'needs_documents'].includes(row.status)) {
        res.status(409).json({
          error: 'This application is already under final processing and cannot be cancelled here.',
          code: 'CANNOT_CANCEL',
        });
        return;
      }

      withTransaction(db, () => {
        db.prepare(
          `UPDATE member_service_applications SET status = 'cancelled', updated_at = datetime('now') WHERE id = ?`
        ).run(appId);
        recordAppHistory(db, {
          applicationKind: 'service',
          applicationId: appId,
          visibility: 'public',
          actorType: 'member',
          actorName: req.member!.fullName,
          action: 'cancelled',
          fromStatus: row.status,
          toStatus: 'cancelled',
          notes: 'Cancelled by member via Member Portal.',
        });
      });

      emitToStaffConversationWatchers(row.department_id, null, {
        type: 'application:updated',
        applicationKind: 'service',
        applicationId: appId,
      });
      res.json({ cancelled: true, status: 'cancelled' });
    })
  );

  // Secure attachment download for authenticated applicant
  router.get(
    '/me/attachments/:attId',
    requireMemberAuth(db),
    asyncHandler((req, res) => {
      const attId = Number(req.params.attId);
      const att = db
        .prepare(
          `SELECT att.id, att.original_filename, att.stored_filename, att.mime_type, att.scan_status, a.member_id
           FROM application_attachments att
           JOIN member_service_applications a
             ON att.application_kind = 'service' AND a.id = att.application_id
           WHERE att.id = ? AND a.member_id = ?`
        )
        .get(attId, req.member!.id) as
        | { id: number; original_filename: string; stored_filename: string; mime_type: string; scan_status: string }
        | undefined;

      if (!att) {
        res.status(404).json({ error: 'Attachment not found.', code: 'NOT_FOUND' });
        return;
      }

      if (config.quarantineUnscannedUploads && att.scan_status !== 'clean') {
        res.status(423).json({
          error: 'Attachment is quarantined pending malware scan clearance.',
          code: 'ATTACHMENT_QUARANTINED',
        });
        return;
      }

      const fullPath = path.resolve(appsFilesDir, att.stored_filename);
      if (!fullPath.startsWith(path.resolve(appsFilesDir) + path.sep) || !fs.existsSync(fullPath)) {
        res.status(404).json({ error: 'Attachment file unavailable.', code: 'FILE_MISSING' });
        return;
      }

      recordAuditLog(db, {
        actorEmail: req.member!.email || req.member!.memberCode,
        action: 'APPLICATION_ATTACHMENT_DOWNLOADED',
        entityType: 'application_attachment',
        entityId: att.id,
        details: { memberId: req.member!.id, filename: att.original_filename },
        ipAddress: extractClientIp(req),
      });

      const ext = path.extname(att.stored_filename).toLowerCase().replace(/^\./, '');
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
      const safeName = path.basename(att.original_filename).replace(/["\\\r\n;]/g, '_');
      res.setHeader('Content-Type', safeMimeByExt[ext] || 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.sendFile(fullPath);
    })
  );

  /* ======================================================================== */
  /* 3. STAFF MEMBER APPLICATIONS CENTER (DEPARTMENT-SCOPED RBAC)             */
  /* ======================================================================== */

  router.get(
    '/staff/overview',
    requireAuth(db),
    asyncHandler((req, res) => {
      const user = req.user!;
      const allowedTypes = getAllowedServiceTypesForStaff(user);
      const canSeeMembership = canStaffAccessMembershipApps(user);

      const countService = (st: ServiceApplicationType, statuses: string[]) => {
        if (!allowedTypes.includes(st)) return 0;
        const ph = statuses.map(() => '?').join(', ');
        return (
          db
            .prepare(`SELECT COUNT(*) as c FROM member_service_applications WHERE service_type = ? AND status IN (${ph})`)
            .get(st, ...statuses) as { c: number }
        ).c;
      };

      const membershipPending = canSeeMembership
        ? (
            db
              .prepare(
                `SELECT COUNT(*) as c FROM membership_applications WHERE status IN ('submitted', 'under_review', 'needs_documents', 'pmes_scheduled')`
              )
              .get() as { c: number }
          ).c
        : 0;

      res.json({
        permissions: {
          canViewMembership: canSeeMembership,
          allowedServiceTypes: allowedTypes,
        },
        counts: {
          loansAwaitingComakers: countService('loan', ['awaiting_comakers']),
          loansReadyForReview: countService('loan', ['submitted', 'under_review', 'needs_documents', 'approved', 'for_release']),
          withdrawalsPending: countService('savings_withdrawal', ['submitted', 'under_review', 'needs_documents', 'approved', 'for_release']),
          sukliPending: countService('sukli_refund', ['submitted', 'under_review', 'needs_documents', 'approved', 'for_release']),
          membershipPending,
        },
      });
    })
  );

  router.get(
    '/staff/membership',
    requireAuth(db),
    asyncHandler((req, res) => {
      if (!canStaffAccessMembershipApps(req.user!)) {
        res.status(403).json({ error: 'Membership department access required.', code: 'FORBIDDEN' });
        return;
      }

      const status = String(req.query.status || '').trim();
      const q = String(req.query.q || '').trim().toLowerCase();
      const where: string[] = [];
      const params: Array<string | number> = [];

      if (status) {
        where.push('m.status = ?');
        params.push(status);
      }
      if (q) {
        where.push(
          '(lower(m.reference_code) LIKE ? OR lower(m.full_name) LIKE ? OR lower(m.mobile_number) LIKE ? OR lower(m.school_or_agency) LIKE ?)'
        );
        const like = `%${q}%`;
        params.push(like, like, like, like);
      }

      const rows = db
        .prepare(
          `SELECT m.*, u.full_name as assigned_user_name,
                  (SELECT COUNT(*) FROM application_attachments att WHERE att.application_kind = 'membership' AND att.application_id = m.id) as attachment_count
           FROM membership_applications m
           LEFT JOIN users u ON u.id = m.assigned_user_id
           ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
           ORDER BY m.created_at DESC
           LIMIT 150`
        )
        .all(...params);

      res.json({ applications: rows });
    })
  );

  router.get(
    '/staff/membership/:id',
    requireAuth(db),
    asyncHandler((req, res) => {
      if (!canStaffAccessMembershipApps(req.user!)) {
        res.status(403).json({ error: 'Membership department access required.', code: 'FORBIDDEN' });
        return;
      }
      const id = Number(req.params.id);
      const appRow = db
        .prepare(
          `SELECT m.*, u.full_name as assigned_user_name
           FROM membership_applications m
           LEFT JOIN users u ON u.id = m.assigned_user_id
           WHERE m.id = ?`
        )
        .get(id);
      if (!appRow) {
        res.status(404).json({ error: 'Membership application not found.', code: 'NOT_FOUND' });
        return;
      }
      const attachments = db
        .prepare(
          `SELECT id, document_label, original_filename, mime_type, file_size, created_at
           FROM application_attachments
           WHERE application_kind = 'membership' AND application_id = ?
           ORDER BY id ASC`
        )
        .all(id);
      const history = db
        .prepare(
          `SELECT * FROM application_status_history
           WHERE application_kind = 'membership' AND application_id = ?
           ORDER BY id ASC`
        )
        .all(id);

      res.json({ application: appRow, attachments, history });
    })
  );

  router.patch(
    '/staff/membership/:id',
    requireAuth(db),
    asyncHandler((req, res) => {
      if (!canStaffAccessMembershipApps(req.user!)) {
        res.status(403).json({ error: 'Membership department access required.', code: 'FORBIDDEN' });
        return;
      }
      const id = Number(req.params.id);
      const schema = z.object({
        status: z.enum(['submitted', 'under_review', 'needs_documents', 'pmes_scheduled', 'approved', 'declined']),
        pmesCompleted: z.boolean().optional(),
        issuedMembershipNumber: z.string().trim().max(60).optional(),
        reviewerRemarks: z.string().trim().max(1000).optional(),
        internalNotes: z.string().trim().max(2000).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update payload.', code: 'VALIDATION_ERROR' });
        return;
      }

      const existing = db
        .prepare('SELECT * FROM membership_applications WHERE id = ?')
        .get(id) as
        | {
            id: number;
            reference_code: string;
            full_name: string;
            mobile_number: string;
            email: string;
            status: string;
            pmes_completed: number;
            issued_membership_number: string;
            reviewer_remarks: string;
            internal_notes: string;
          }
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Membership application not found.', code: 'NOT_FOUND' });
        return;
      }

      const d = parsed.data;
      const nextPmes = d.pmesCompleted !== undefined ? (d.pmesCompleted ? 1 : 0) : existing.pmes_completed;
      const nextIssuedNo =
        d.issuedMembershipNumber !== undefined ? d.issuedMembershipNumber : existing.issued_membership_number;
      const nextRemarks = d.reviewerRemarks !== undefined ? d.reviewerRemarks : existing.reviewer_remarks;
      const nextInternal = d.internalNotes !== undefined ? d.internalNotes : existing.internal_notes;

      withTransaction(db, () => {
        db.prepare(
          `UPDATE membership_applications
           SET status = ?, pmes_completed = ?, issued_membership_number = ?,
               reviewer_remarks = ?, internal_notes = ?, assigned_user_id = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(d.status, nextPmes, nextIssuedNo, nextRemarks, nextInternal, req.user!.id, id);

        recordAppHistory(db, {
          applicationKind: 'membership',
          applicationId: id,
          visibility: 'public',
          actorType: 'staff',
          actorName: req.user!.fullName,
          action: `status_${d.status}`,
          fromStatus: existing.status,
          toStatus: d.status,
          notes:
            nextRemarks ||
            `Updated status to ${d.status.replace(/_/g, ' ')}${nextIssuedNo ? ` (Membership No: ${nextIssuedNo})` : ''}.`,
        });

        recordAuditLog(db, {
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          action: 'MEMBERSHIP_APPLICATION_UPDATED',
          entityType: 'membership_application',
          entityId: id,
          details: {
            referenceCode: existing.reference_code,
            fromStatus: existing.status,
            toStatus: d.status,
            issuedMembershipNumber: nextIssuedNo,
          },
          ipAddress: extractClientIp(req),
        });
      });

      if (d.status !== existing.status || (nextIssuedNo && nextIssuedNo !== existing.issued_membership_number)) {
        const niceStatus = d.status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
        const memBit = nextIssuedNo ? ` Membership No: ${nextIssuedNo}.` : '';
        const remBit = nextRemarks ? ` Note: ${nextRemarks}` : '';
        void dispatchTransactionalNotice(db, {
          mobileNumber: existing.mobile_number,
          email: existing.email || null,
          eventType: `membership_application_${d.status}`,
          entityType: 'membership_application',
          entityId: id,
          smsText: `QPSTEMPC Membership (${existing.reference_code}): Status updated to ${niceStatus}.${memBit}${remBit}`.slice(0, 300),
          emailSubject: `QPSTEMPC Membership Application Update: ${niceStatus} (${existing.reference_code})`,
          emailBody: `Dear ${existing.full_name},\n\nThere is an update on your QPSTEMPC membership application (${existing.reference_code}).\n\nNew Status: ${niceStatus}${nextIssuedNo ? `\nIssued Membership Number: ${nextIssuedNo}` : ''}${nextRemarks ? `\nMembership Desk Remarks: ${nextRemarks}` : ''}\n\nCheck full details using your Reference Code at QPSTEMPC LINK → Track Membership Application.`,
        });
      }

      checkpointDatabase(db, 'PASSIVE');
      res.json({ updated: true, status: d.status, issuedMembershipNumber: nextIssuedNo });
    })
  );

  // Staff Service Applications Queue (Loans, Savings Withdrawals, Sukli Refunds)
  router.get(
    '/staff/service',
    requireAuth(db),
    asyncHandler((req, res) => {
      const allowedTypes = getAllowedServiceTypesForStaff(req.user!);
      if (allowedTypes.length === 0) {
        res.status(403).json({ error: 'Departmental access required to view member applications.', code: 'FORBIDDEN' });
        return;
      }

      const requestedType = String(req.query.serviceType || '').trim() as ServiceApplicationType | '';
      const status = String(req.query.status || '').trim();
      const q = String(req.query.q || '').trim().toLowerCase();

      const where: string[] = [];
      const params: Array<string | number> = [];

      if (requestedType && allowedTypes.includes(requestedType)) {
        where.push('a.service_type = ?');
        params.push(requestedType);
      } else {
        where.push(`a.service_type IN (${allowedTypes.map(() => '?').join(', ')})`);
        params.push(...allowedTypes);
      }

      if (status) {
        where.push('a.status = ?');
        params.push(status);
      }

      if (q) {
        where.push(
          '(lower(a.reference_code) LIKE ? OR lower(m.full_name) LIKE ? OR lower(m.membership_number) LIKE ? OR lower(m.employee_number) LIKE ? OR lower(a.product_name) LIKE ?)'
        );
        const like = `%${q}%`;
        params.push(like, like, like, like, like);
      }

      const rows = db
        .prepare(
          `SELECT a.*, d.name as department_name, d.code as department_code,
                  m.full_name as member_name, m.member_code, m.membership_number,
                  m.employee_number as member_employee_number, m.branch_or_office as member_branch,
                  m.mobile_number as member_mobile,
                  conv.conversation_code as linked_conversation_code,
                  u.full_name as assigned_user_name,
                  (SELECT COUNT(*) FROM application_attachments att WHERE att.application_kind = 'service' AND att.application_id = a.id) as attachment_count
           FROM member_service_applications a
           JOIN departments d ON d.id = a.department_id
           JOIN member_accounts m ON m.id = a.member_id
           LEFT JOIN member_conversations conv ON conv.id = a.linked_conversation_id
           LEFT JOIN users u ON u.id = a.assigned_user_id
           ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
           ORDER BY
             CASE a.status
               WHEN 'submitted' THEN 0
               WHEN 'under_review' THEN 1
               WHEN 'awaiting_comakers' THEN 2
               WHEN 'approved' THEN 3
               WHEN 'for_release' THEN 4
               ELSE 5
             END ASC,
             a.created_at DESC
           LIMIT 200`
        )
        .all(...params) as Array<Record<string, unknown>>;

      const applications = rows.map((r) => ({
        ...r,
        payload: (() => {
          try {
            return JSON.parse(String(r.payload_json || '{}'));
          } catch {
            return {};
          }
        })(),
        comakers: r.service_type === 'loan' ? hydrateServiceApplicationComakers(db, Number(r.id)) : [],
      }));

      res.json({ applications });
    })
  );

  router.get(
    '/staff/service/:id',
    requireAuth(db),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const row = db
        .prepare(
          `SELECT a.*, d.name as department_name, d.code as department_code,
                  m.full_name as member_name, m.member_code, m.membership_number,
                  m.employee_number as member_employee_number, m.branch_or_office as member_branch,
                  m.mobile_number as member_mobile, m.email as member_email, m.date_of_birth as member_dob,
                  conv.conversation_code as linked_conversation_code,
                  u.full_name as assigned_user_name
           FROM member_service_applications a
           JOIN departments d ON d.id = a.department_id
           JOIN member_accounts m ON m.id = a.member_id
           LEFT JOIN member_conversations conv ON conv.id = a.linked_conversation_id
           LEFT JOIN users u ON u.id = a.assigned_user_id
           WHERE a.id = ?`
        )
        .get(id) as Record<string, unknown> | undefined;

      if (!row) {
        res.status(404).json({ error: 'Application not found.', code: 'NOT_FOUND' });
        return;
      }
      if (!canStaffAccessServiceType(req.user!, String(row.service_type) as ServiceApplicationType)) {
        res.status(403).json({ error: 'You do not have departmental access to this application.', code: 'FORBIDDEN' });
        return;
      }

      const attachments = db
        .prepare(
          `SELECT id, document_label, original_filename, mime_type, file_size, created_at
           FROM application_attachments
           WHERE application_kind = 'service' AND application_id = ?
           ORDER BY id ASC`
        )
        .all(id);

      const history = db
        .prepare(
          `SELECT * FROM application_status_history
           WHERE application_kind = 'service' AND application_id = ?
           ORDER BY id ASC`
        )
        .all(id);

      res.json({
        application: {
          ...row,
          payload: (() => {
            try {
              return JSON.parse(String(row.payload_json || '{}'));
            } catch {
              return {};
            }
          })(),
          comakers: row.service_type === 'loan' ? hydrateServiceApplicationComakers(db, id) : [],
        },
        attachments,
        history,
      });
    })
  );

  // Staff updates status & remarks (enforcing co-maker approval gate on Loans!)
  router.patch(
    '/staff/service/:id',
    requireAuth(db),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const schema = z.object({
        status: z.enum([
          'awaiting_comakers',
          'submitted',
          'under_review',
          'needs_documents',
          'approved',
          'for_release',
          'released',
          'declined',
          'cancelled',
        ]),
        staffRemarks: z.string().trim().max(1000).optional(),
        internalNotes: z.string().trim().max(2000).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid status update.', code: 'VALIDATION_ERROR' });
        return;
      }

      const existing = db
        .prepare('SELECT * FROM member_service_applications WHERE id = ?')
        .get(id) as
        | {
            id: number;
            reference_code: string;
            service_type: ServiceApplicationType;
            member_id: number;
            department_id: number;
            linked_conversation_id: number | null;
            product_name: string;
            required_comaker_count: number;
            approved_comaker_count: number;
            status: string;
            staff_remarks: string;
            internal_notes: string;
          }
        | undefined;

      if (!existing) {
        res.status(404).json({ error: 'Application not found.', code: 'NOT_FOUND' });
        return;
      }
      if (!canStaffAccessServiceType(req.user!, existing.service_type)) {
        res.status(403).json({ error: 'Departmental access denied for this application.', code: 'FORBIDDEN' });
        return;
      }

      const d = parsed.data;
      // Enforce Co-Maker Gate: cannot approve/release a loan until all required co-makers have approved!
      if (
        existing.service_type === 'loan' &&
        ['approved', 'for_release', 'released'].includes(d.status) &&
        existing.approved_comaker_count < existing.required_comaker_count
      ) {
        res.status(409).json({
          error: `Co-maker approval gate: ${existing.approved_comaker_count} of ${existing.required_comaker_count} required co-makers have approved. Final approval is locked until all co-makers approve.`,
          code: 'COMAKERS_INCOMPLETE',
        });
        return;
      }

      const nextRemarks = d.staffRemarks !== undefined ? d.staffRemarks : existing.staff_remarks;
      const nextInternal = d.internalNotes !== undefined ? d.internalNotes : existing.internal_notes;

      withTransaction(db, () => {
        db.prepare(
          `UPDATE member_service_applications
           SET status = ?, staff_remarks = ?, internal_notes = ?, assigned_user_id = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(d.status, nextRemarks, nextInternal, req.user!.id, id);

        recordAppHistory(db, {
          applicationKind: 'service',
          applicationId: id,
          visibility: 'public',
          actorType: 'staff',
          actorName: req.user!.fullName,
          action: `status_${d.status}`,
          fromStatus: existing.status,
          toStatus: d.status,
          notes: nextRemarks || `Status updated to ${d.status.replace(/_/g, ' ')}.`,
        });

        if (d.internalNotes && d.internalNotes.trim() && d.internalNotes !== existing.internal_notes) {
          recordAppHistory(db, {
            applicationKind: 'service',
            applicationId: id,
            visibility: 'internal',
            actorType: 'staff',
            actorName: req.user!.fullName,
            action: 'internal_note_updated',
            fromStatus: existing.status,
            toStatus: d.status,
            notes: d.internalNotes.trim(),
          });
        }

        // Post member-safe status update into linked conversation
        if (existing.linked_conversation_id && d.status !== existing.status) {
          const niceStatus = d.status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
          const body = `[Application Update · ${existing.reference_code}] Status changed to ${niceStatus}.${nextRemarks ? ` Note: ${nextRemarks}` : ''}`;
          const msgIns = db
            .prepare(
              `INSERT INTO member_conversation_messages
               (conversation_id, sender_type, visibility, body)
               VALUES (?, 'system', 'public', ?)`
            )
            .run(existing.linked_conversation_id, body);

          db.prepare(
            `UPDATE member_conversations SET last_activity_at = datetime('now'), updated_at = datetime('now') WHERE id = ?`
          ).run(existing.linked_conversation_id);

          broadcastConversationUpdate({
            memberId: existing.member_id,
            departmentId: existing.department_id,
            assignedEmployeeId: req.user!.id,
            type: 'message:created',
            conversationId: existing.linked_conversation_id,
            visibility: 'public',
            payload: {
              message: {
                id: Number(msgIns.lastInsertRowid),
                conversation_id: existing.linked_conversation_id,
                sender_type: 'system',
                sender_name: 'QPSTEMPC LINK',
                visibility: 'public',
                body,
                created_at: new Date().toISOString(),
              },
            },
          });
        }

        createMemberNotification(db, {
          memberId: existing.member_id,
          title: `Application Update (${existing.reference_code})`,
          body: `Your ${existing.product_name || existing.service_type.replace(/_/g, ' ')} status is now ${d.status.replace(/_/g, ' ')}.${nextRemarks ? ` ${nextRemarks}` : ''}`,
          category: 'applications',
          linkPath: '/portal/services',
        });

        recordAuditLog(db, {
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          action: 'SERVICE_APPLICATION_UPDATED',
          entityType: 'member_service_application',
          entityId: id,
          details: {
            referenceCode: existing.reference_code,
            serviceType: existing.service_type,
            fromStatus: existing.status,
            toStatus: d.status,
          },
          ipAddress: extractClientIp(req),
        });
      });

      emitToMember(existing.member_id, {
        type: 'application:updated',
        applicationId: id,
        referenceCode: existing.reference_code,
        status: d.status,
      });

      if (d.status !== existing.status) {
        const niceStatus = d.status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
        const serviceLabel = existing.product_name || existing.service_type.replace(/_/g, ' ');
        void dispatchTransactionalNotice(db, {
          memberId: existing.member_id,
          eventType: `service_application_${d.status}`,
          entityType: 'member_service_application',
          entityId: id,
          smsText: `QPSTEMPC LINK (${existing.reference_code}): Your ${serviceLabel} status is now ${niceStatus}. Sign in to QPSTEMPC Member Portal for details.`,
          emailSubject: `QPSTEMPC Application Update: ${niceStatus} (${existing.reference_code})`,
          emailBody: `Dear QPSTEMPC Member,\n\nYour ${serviceLabel} application (${existing.reference_code}) has been updated to: ${niceStatus}.${nextRemarks ? `\n\nStaff Note: ${nextRemarks}` : ''}\n\nFor your privacy, full financial details remain inside your authenticated QPSTEMPC LINK Member Portal → Online Services.`,
        });
      }

      checkpointDatabase(db, 'PASSIVE');
      res.json({ updated: true, status: d.status });
    })
  );

  // One-click Release & Remittance Dispatch directly from a Withdrawal or Sukli Application
  router.post(
    '/staff/service/:id/dispatch-remittance',
    requireAuth(db),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const schema = z.object({
        voucherNumber: z.string().trim().min(1, 'Voucher number is required').max(80),
        grossAmount: z.coerce.number().positive('Gross amount must be positive'),
        transactionFee: z.coerce.number().min(0).default(0),
        referenceNumber: z.string().trim().min(1, 'Reference number is required').max(120),
        recipientName: z.string().trim().min(2).max(160),
        senderName: z.string().trim().min(2).max(160),
        remittanceChannel: z.string().trim().max(120).optional().default(''),
        notes: z.string().trim().max(600).optional().default(''),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid remittance details.', code: 'VALIDATION_ERROR' });
        return;
      }

      const existing = db
        .prepare('SELECT * FROM member_service_applications WHERE id = ?')
        .get(id) as
        | {
            id: number;
            reference_code: string;
            service_type: ServiceApplicationType;
            member_id: number;
            department_id: number;
            linked_conversation_id: number | null;
            product_name: string;
            payout_method: string;
            required_comaker_count: number;
            approved_comaker_count: number;
            status: string;
          }
        | undefined;

      if (!existing) {
        res.status(404).json({ error: 'Application not found.', code: 'NOT_FOUND' });
        return;
      }
      if (!canStaffAccessServiceType(req.user!, existing.service_type)) {
        res.status(403).json({ error: 'Departmental access denied.', code: 'FORBIDDEN' });
        return;
      }
      if (
        existing.service_type === 'loan' &&
        existing.approved_comaker_count < existing.required_comaker_count
      ) {
        res.status(409).json({
          error: `Co-maker approval gate: ${existing.approved_comaker_count} of ${existing.required_comaker_count} required co-makers have approved.`,
          code: 'COMAKERS_INCOMPLETE',
        });
        return;
      }

      const d = parsed.data;
      const netAmount = Math.max(0, Number((d.grossAmount - d.transactionFee).toFixed(2)));
      const channel = d.remittanceChannel || existing.payout_method || 'Remittance';

      const result = withTransaction(db, () => {
        let convId = existing.linked_conversation_id;
        if (!convId) {
          const linked = createLinkedConversationForApplication(db, {
            memberId: existing.member_id,
            categorySlug: existing.service_type === 'loan' ? 'loans' : 'collection',
            subcategorySlug: existing.service_type,
            subcategoryName: existing.reference_code,
            subject: `Remittance Release · ${existing.reference_code}`,
            openingMessage: `Remittance confirmation thread for ${existing.reference_code}.`,
            intakePayload: { referenceCode: existing.reference_code },
          });
          convId = linked.conversationId;
        }

        const msgBody = `Remittance Released for ${existing.reference_code} — Voucher #${d.voucherNumber}, Ref #${d.referenceNumber}, Net Amount ₱${netAmount.toLocaleString('en-PH', { minimumFractionDigits: 2 })}.${d.notes ? ` ${d.notes}` : ''}`;
        const msgIns = db
          .prepare(
            `INSERT INTO member_conversation_messages
             (conversation_id, sender_type, sender_user_id, visibility, body)
             VALUES (?, 'staff', ?, 'public', ?)`
          )
          .run(convId, req.user!.id, msgBody);
        const messageId = Number(msgIns.lastInsertRowid);

        const remIns = db
          .prepare(
            `INSERT INTO remittance_confirmations
             (conversation_id, message_id, member_id, voucher_number, gross_amount, transaction_fee,
              net_amount, reference_number, recipient_name, sender_name, remittance_channel, notes, sent_by)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            convId,
            messageId,
            existing.member_id,
            d.voucherNumber,
            d.grossAmount,
            d.transactionFee,
            netAmount,
            d.referenceNumber,
            d.recipientName,
            d.senderName,
            channel,
            d.notes,
            req.user!.id
          );
        const remittanceId = Number(remIns.lastInsertRowid);

        db.prepare(
          `UPDATE member_conversations
           SET last_activity_at = datetime('now'),
               first_staff_response_at = COALESCE(first_staff_response_at, datetime('now')),
               status = 'waiting_for_member',
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(convId);

        db.prepare(
          `UPDATE member_service_applications
           SET linked_conversation_id = ?, linked_remittance_id = ?, status = 'released',
               staff_remarks = ?, assigned_user_id = ?, updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          convId,
          remittanceId,
          `Released via ${channel} (Voucher #${d.voucherNumber}, Ref #${d.referenceNumber}).`,
          req.user!.id,
          id
        );

        recordAppHistory(db, {
          applicationKind: 'service',
          applicationId: id,
          visibility: 'public',
          actorType: 'staff',
          actorName: req.user!.fullName,
          action: 'remittance_released',
          fromStatus: existing.status,
          toStatus: 'released',
          notes: `Dispatched remittance (Voucher #${d.voucherNumber}, Ref #${d.referenceNumber}, Net ₱${netAmount.toLocaleString('en-PH', { minimumFractionDigits: 2 })}).`,
        });

        createMemberNotification(db, {
          memberId: existing.member_id,
          title: `Funds Released (${existing.reference_code})`,
          body: `Your remittance (Voucher #${d.voucherNumber}, Ref #${d.referenceNumber}) has been released. Open Messages to view your confirmation card.`,
          category: 'applications',
          linkPath: `/portal/conversations/${convId}`,
        });

        recordAuditLog(db, {
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          action: 'APPLICATION_REMITTANCE_DISPATCHED',
          entityType: 'member_service_application',
          entityId: id,
          details: {
            referenceCode: existing.reference_code,
            remittanceId,
            voucherNumber: d.voucherNumber,
            referenceNumber: d.referenceNumber,
            netAmount,
          },
          ipAddress: extractClientIp(req),
        });

        return { convId, messageId, remittanceId, msgBody };
      });

      broadcastConversationUpdate({
        memberId: existing.member_id,
        departmentId: existing.department_id,
        assignedEmployeeId: req.user!.id,
        type: 'message:created',
        conversationId: result.convId,
        visibility: 'public',
        payload: {
          message: {
            id: result.messageId,
            conversation_id: result.convId,
            sender_type: 'staff',
            sender_name: req.user!.fullName,
            visibility: 'public',
            body: result.msgBody,
            created_at: new Date().toISOString(),
          },
        },
      });
      emitToMember(existing.member_id, {
        type: 'application:updated',
        applicationId: id,
        referenceCode: existing.reference_code,
        status: 'released',
      });

      void dispatchTransactionalNotice(db, {
        memberId: existing.member_id,
        eventType: 'service_application_remittance_released',
        entityType: 'member_service_application',
        entityId: id,
        smsText: `QPSTEMPC LINK (${existing.reference_code}): Your proceeds have been released via ${channel} (Voucher #${d.voucherNumber}, Ref #${d.referenceNumber}). Check your Member Portal Messages for the confirmation card.`,
        emailSubject: `QPSTEMPC Remittance Released (${existing.reference_code})`,
        emailBody: `Dear QPSTEMPC Member,\n\nYour proceeds for ${existing.reference_code} have been released via ${channel}.\n\nVoucher Number: ${d.voucherNumber}\nReference Number: ${d.referenceNumber}\n\nPlease sign in to QPSTEMPC LINK Member Portal → Messages to view your official remittance confirmation card and claim instructions.`,
      });

      checkpointDatabase(db, 'PASSIVE');
      res.status(201).json({
        released: true,
        remittanceId: result.remittanceId,
        conversationId: result.convId,
      });
    })
  );

  // Secure attachment download for authorized staff
  router.get(
    '/staff/attachments/:attId',
    requireAuth(db),
    asyncHandler((req, res) => {
      const attId = Number(req.params.attId);
      const att = db
        .prepare(
          `SELECT id, application_kind, application_id, original_filename, stored_filename, mime_type, scan_status
           FROM application_attachments
           WHERE id = ?`
        )
        .get(attId) as
        | {
            id: number;
            application_kind: 'membership' | 'service';
            application_id: number;
            original_filename: string;
            stored_filename: string;
            mime_type: string;
            scan_status: string;
          }
        | undefined;

      if (!att) {
        res.status(404).json({ error: 'Attachment not found.', code: 'NOT_FOUND' });
        return;
      }

      if (att.application_kind === 'membership') {
        if (!canStaffAccessMembershipApps(req.user!)) {
          res.status(403).json({ error: 'Membership access required.', code: 'FORBIDDEN' });
          return;
        }
      } else {
        const svc = db
          .prepare('SELECT service_type FROM member_service_applications WHERE id = ?')
          .get(att.application_id) as { service_type: ServiceApplicationType } | undefined;
        if (!svc || !canStaffAccessServiceType(req.user!, svc.service_type)) {
          res.status(403).json({ error: 'Departmental access required.', code: 'FORBIDDEN' });
          return;
        }
      }

      if (config.quarantineUnscannedUploads && att.scan_status !== 'clean') {
        res.status(423).json({
          error: 'Attachment is quarantined pending malware scan clearance.',
          code: 'ATTACHMENT_QUARANTINED',
        });
        return;
      }

      const fullPath = path.resolve(appsFilesDir, att.stored_filename);
      if (!fullPath.startsWith(path.resolve(appsFilesDir) + path.sep) || !fs.existsSync(fullPath)) {
        res.status(404).json({ error: 'Attachment file unavailable.', code: 'FILE_MISSING' });
        return;
      }

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'APPLICATION_ATTACHMENT_DOWNLOADED',
        entityType: 'application_attachment',
        entityId: att.id,
        details: { applicationKind: att.application_kind, applicationId: att.application_id, filename: att.original_filename },
        ipAddress: req.clientIp,
      });

      const ext = path.extname(att.stored_filename).toLowerCase().replace(/^\./, '');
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
      const safeName = path.basename(att.original_filename).replace(/["\\\r\n;]/g, '_');
      res.setHeader('Content-Type', safeMimeByExt[ext] || 'application/octet-stream');
      res.setHeader('Content-Disposition', `attachment; filename="${safeName}"`);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.sendFile(fullPath);
    })
  );

  return router;
}
