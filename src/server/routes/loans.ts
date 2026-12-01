import { Router } from 'express';
import { z } from 'zod';
import {
  calculateLoanAssessment,
  createDefaultLoanProductConfiguration,
  formatAssessmentForChat,
  getTodayIsoDate,
  LOAN_CATALOG_SCHEMA_MARKER,
  normalizeLoanProductConfiguration,
  validateLoanProductConfiguration,
  type GeneralLoanRules,
  type LoanCalculationInputs,
  type LoanProductConfiguration,
  type LoanProductDefinition,
} from '../../lib/loanCalculatorEngine.ts';
import type { AppDb } from '../db/connection.ts';
import { checkpointDatabase, withTransaction } from '../db/connection.ts';
import { buildFtsMatchQuery } from '../db/fts.ts';
import {
  generateSequentialCode,
  recordAuditLog,
  requireAuth,
  requirePermission,
  type AuthenticatedUser,
} from '../middleware/auth.ts';
import { asyncHandler } from '../middleware/errorHandler.ts';
import { createIdempotencyGuard } from '../middleware/idempotency.ts';
import { createMemberNotification } from '../middleware/memberAuth.ts';
import { broadcastConversationUpdate } from '../realtime/wsHub.ts';
import { canAccessAllLoanData } from '../security/rbac.ts';

function ensureActiveConfig(db: AppDb): LoanProductConfiguration {
  const row = db
    .prepare(
      `SELECT id, version, general_rules_json, products_json, updated_by, updated_at
       FROM loan_product_configs
       ORDER BY version DESC
       LIMIT 1`
    )
    .get() as
    | {
        id: number;
        version: number;
        general_rules_json: string;
        products_json: string;
        updated_by: number | null;
        updated_at: string;
      }
    | undefined;

  if (!row) {
    const def = createDefaultLoanProductConfiguration();
    db.prepare(
      `INSERT INTO loan_product_configs (version, general_rules_json, products_json, updated_at)
       VALUES (?, ?, ?, datetime('now'))`
    ).run(1, JSON.stringify(def.generalRules), JSON.stringify(def.products));
    return def;
  }

  try {
    const parsedProducts = JSON.parse(row.products_json) as LoanProductDefinition[];
    const parsedRules = JSON.parse(row.general_rules_json) as Partial<GeneralLoanRules>;

    // Upgrade unmodified auto-seeded v1 default catalog cleanly to latest defaults (including QA-B-002C APDS surcharge removal)
    const apdsProd = parsedProducts.find((p) => p.productId === 'LEGACY-REGULAR-APDS');
    const pdcProd = parsedProducts.find((p) => p.productId === 'LEGACY-REGULAR-PDC');
    const vsatmProd = parsedProducts.find((p) => p.productId === 'LEGACY-REGULAR-VSATM');
    if (
      row.version === 1 &&
      row.updated_by === null &&
      (!parsedProducts.some((p) => p.productId === LOAN_CATALOG_SCHEMA_MARKER) ||
        parsedRules.regularMinNetProceeds !== 15000 ||
        parsedRules.defaultProcessingFee !== 500 ||
        !pdcProd?.hasNoLoanableAmountLimit ||
        vsatmProd?.filingFeeRule !== 'Threshold' ||
        vsatmProd?.processingFeeRule !== 'Fixed' ||
        apdsProd?.processingFeeRule !== 'None' ||
        (apdsProd?.monthlyPaymentSurcharge ?? 0) > 0)
    ) {
      const upgraded = createDefaultLoanProductConfiguration();
      db.prepare(
        `UPDATE loan_product_configs
         SET general_rules_json = ?, products_json = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(JSON.stringify(upgraded.generalRules), JSON.stringify(upgraded.products), row.id);
      checkpointDatabase(db, 'PASSIVE');
      return upgraded;
    }

    return normalizeLoanProductConfiguration({
      version: row.version,
      updatedAt: row.updated_at,
      generalRules: parsedRules as GeneralLoanRules,
      products: parsedProducts,
    });
  } catch {
    return createDefaultLoanProductConfiguration();
  }
}

function saveNewConfigVersion(
  db: AppDb,
  nextConfig: LoanProductConfiguration,
  userId: number
): LoanProductConfiguration {
  const currentMax = db
    .prepare('SELECT COALESCE(MAX(version), 0) as v FROM loan_product_configs')
    .get() as { v: number };
  const nextVersion = currentMax.v + 1;
  const nowIso = new Date().toISOString();
  db.prepare(
    `INSERT INTO loan_product_configs (version, general_rules_json, products_json, updated_by, updated_at)
     VALUES (?, ?, ?, ?, ?)`
  ).run(
    nextVersion,
    JSON.stringify(nextConfig.generalRules),
    JSON.stringify(nextConfig.products),
    userId,
    nowIso
  );
  return {
    ...nextConfig,
    version: nextVersion,
    updatedAt: nowIso,
  };
}

function getProductUsageCounts(db: AppDb): Record<string, number> {
  const rows = db
    .prepare('SELECT product_id, COUNT(*) as cnt FROM loan_assessments GROUP BY product_id')
    .all() as Array<{ product_id: string; cnt: number }>;
  const map: Record<string, number> = {};
  for (const r of rows) {
    map[r.product_id] = r.cnt;
  }
  return map;
}

const generalRulesSchema = z.object({
  regularMinNetProceeds: z.number().min(0),
  otherMinNetProceeds: z.number().min(0),
  globalMaxSuggestedLoan: z.number().positive(),
  initialShareCapitalRatePercent: z.number().min(0).max(50),
  initialShareCapitalMinDeduction: z.number().min(0),
  regularShareCapitalRatePercent: z.number().min(0).max(50),
  regularShareCapitalMaxRatePercent: z.number().min(0).max(50),
  highLoanThreshold: z.number().positive(),
  highLoanMinShareCapital: z.number().min(0),
  defaultOffsetMinShareCapital: z.number().min(0),
  defaultOffsetMaxAge: z.number().int().min(18).max(100).default(55),
  apdsMinNetPayFloor: z
    .number()
    .min(5000, 'GAA mandatory APDS Net Take-Home Pay floor cannot be below ₱5,000.00.'),
  defaultInsuranceRatePerThousandPerYear: z.number().min(0).max(100),
  globalInsurancePercent: z.number().min(0).max(20).default(0.6),
  globalCarServiceFeePercent: z.number().min(0).max(50).default(6.0),
  defaultProcessingFee: z.number().min(0),
  bonusAdditionalDeductionDefault: z.number().min(0).default(50),
  defaultLoanableAllowance: z.number().min(0).default(500),
});

const productSchema = z.object({
  productId: z.string().trim().min(2).max(80).optional(),
  name: z.string().trim().min(2).max(120),
  shortCode: z.string().trim().min(2).max(24),
  category: z.string().trim().min(2).max(80),
  status: z.enum(['active', 'inactive', 'archived']).default('active'),
  isApds: z.boolean().default(false),
  calculationMethod: z.enum(['ApdsDiminishing', 'Diminishing', 'FlatRate', 'LumpSum', 'Dp', 'NoAmortization']),
  amountRule: z.enum([
    'Apds',
    'Apfs',
    'Suggestions',
    'ShareCapitalMultiplier',
    'FixedCap',
    'General',
    'EmergencyFast',
    'Dp',
  ]),
  grossAmountRule: z
    .enum(['UserEntered', 'Fixed', 'Car', 'ExtraBonus', 'BonusPlusCashGift', 'Pbb'])
    .optional()
    .default('UserEntered'),
  fixedGrossAmount: z.number().positive().nullable().optional().default(null),
  shareCapitalRule: z.enum(['RegularLoan', 'ShareCapitalLoan', 'FixedRate', 'None']),
  useAgeBasedTermLimits: z.boolean().default(false),
  minAmount: z.number().min(0),
  maxAmount: z.number().positive().nullable(),
  hasNoLoanableAmountLimit: z.boolean().optional(),
  loanableAmountMinimumNet: z.number().min(0).nullable().optional().default(null),
  loanableAmountMessage: z.string().max(300).optional(),
  shareCapitalMultiplier: z.number().positive().nullable().default(null),
  minNetPay: z.number().min(0).nullable().default(null),
  allowedTermsMonths: z.array(z.number().int().positive()).min(1),
  defaultTermMonths: z.number().int().positive().optional(),
  allowAnyTermInRange: z
    .object({ min: z.number().int().positive(), max: z.number().int().positive() })
    .nullable()
    .optional(),
  termRatesAnnualPercent: z.record(z.string(), z.number().min(0).max(100)).default({}),
  availableInterestRates: z.array(z.number().min(0).max(100)).optional(),
  defaultAnnualRatePercent: z.number().min(0).max(100),
  dpTierRateWithinShareCapital: z.number().min(0).max(100).optional(),
  dpTierRateAboveShareCapital: z.number().min(0).max(100).optional(),
  serviceFeePercent: z.number().min(0).max(50),
  fixedServiceFee: z.number().min(0).optional().default(0),
  fixedFeeAmount: z.number().min(0),
  filingFeeRule: z.enum(['None', 'Fixed', 'Threshold']).optional().default('None'),
  fixedFilingFee: z.number().min(0).optional().default(0),
  filingFeeThreshold: z.number().min(0).optional(),
  filingFeeAtOrBelowThreshold: z.number().min(0).optional(),
  filingFeeAboveThreshold: z.number().min(0).optional(),
  insuranceRule: z.enum(['None', 'Always', 'AboveMinimum']).optional().default('None'),
  insuranceMinimumAmount: z.number().min(0).optional(),
  insurancePercent: z.number().min(0).max(20).optional(),
  insuranceRatePerThousandPerYear: z.number().min(0).max(100),
  processingFeeRule: z.enum(['None', 'Fixed', 'Threshold']).optional().default('None'),
  processingFeeAmount: z.number().min(0).optional(),
  processingFeeThreshold: z.number().min(0).optional(),
  processingFeeAboveThreshold: z.number().min(0).optional(),
  advanceInterestRule: z.enum(['None', 'DateBased']).optional().default('None'),
  endDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .optional()
    .default(null),
  isLumpSum: z.boolean().optional(),
  bonusAdditionalDeduction: z.number().min(0).optional().default(0),
  monthlySurchargePercent: z.number().min(0).max(20).default(0),
  monthlyPaymentSurcharge: z.number().min(0).optional().default(0),
  loanableAmountAllowance: z.number().min(0).optional().default(0),
  shareCapitalRetentionPercent: z.number().min(0).max(50).default(0),
  offsetMinShareCapital: z.number().min(0).default(35000),
  offsetMaxAge: z.number().int().min(18).max(100).optional().default(55),
  showOffsetNote: z.boolean().optional(),
  isEligibleForRenewal: z.boolean().optional(),
  allow10MonthAdvanceInterest: z.boolean().optional(),
  isEmergencyLoan: z.boolean().optional(),
  isShareCapitalLoan: z.boolean().optional(),
  isRegularLoan: z.boolean().optional(),
  showCarInputs: z.boolean().optional(),
  carDownPaymentPercent: z.number().min(0).max(90).optional(),
  carProcessingBaseAmount: z.number().min(0).optional(),
  carServiceFeePercent: z.number().min(0).max(50).optional(),
  carInsurancePercent: z.number().min(0).max(20).optional(),
  carFilingFee: z.number().min(0).optional(),
  showEmergencyInputs: z.boolean().optional(),
  showExtraBonusInputs: z.boolean().optional(),
  notes: z.string().max(600).default(''),
});

const assessmentCreateSchema = z.object({
  memberId: z.number().int().positive().nullable().optional(),
  conversationId: z.number().int().positive().nullable().optional(),
  memberCode: z.string().max(60).optional().default(''),
  memberName: z.string().trim().min(1, 'Member or borrower name is required').max(140),
  membershipNumber: z.string().max(60).optional().default(''),
  branchOrOffice: z.string().max(120).optional().default(''),
  borrowerAge: z.number().int().min(1).max(120).nullable().optional().default(null),
  borrowerCategory: z.enum(['Member', 'Employee', 'Officer']).default('Member'),
  productId: z.string().trim().min(1),
  grossAmount: z.number().min(0),
  termMonths: z.number().int().min(0),
  annualInterestRatePercent: z.number().min(0).max(100),
  monthlyNetPay: z.number().min(0).default(0),
  monthlyBasicPay: z.number().min(0).optional(),
  existingShareCapital: z.number().min(0).default(0),
  outstandingLoanBalance: z.number().min(0).default(0),
  outstandingLoanItems: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(60),
        productId: z.string().max(80).default(''),
        loanTypeName: z.string().trim().min(1).max(120),
        principal: z.number().min(0).default(0),
        interest: z.number().min(0).default(0),
        penalty: z.number().min(0).default(0),
        other: z.number().min(0).default(0),
      })
    )
    .max(20)
    .optional(),
  deductionOverrides: z.record(z.string().max(120), z.number().min(0)).optional(),
  customDeductions: z
    .array(
      z.object({
        id: z.string().trim().min(1).max(60),
        label: z.string().trim().max(120),
        category: z.enum(['release', 'outstanding']).default('release'),
        amount: z.number().min(0).default(0),
      })
    )
    .max(20)
    .optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().default(getTodayIsoDate()),
  carUnitPrice: z.number().min(0).optional(),
  carDownPaymentPercent: z.number().min(0).max(90).optional(),
  extraBonusBaseAmount: z.number().min(0).optional(),
  cashGiftComponentAmount: z.number().min(0).optional(),
  customEndDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .or(z.literal(''))
    .optional(),
});

export function createLoansRouter(db: AppDb): Router {
  const router = Router();
  const idempotency = createIdempotencyGuard(db);
  router.use(requireAuth(db));

  // GET /api/loans/config — Active versioned product catalog & general rules
  router.get(
    '/config',
    requirePermission('loan_calculator.use'),
    asyncHandler((_req, res) => {
      const config = ensureActiveConfig(db);
      const usageCounts = getProductUsageCounts(db);
      res.json({ config, usageCounts });
    })
  );

  // PUT /api/loans/config/general-rules — Update shared rules (RBAC admin)
  router.put(
    '/config/general-rules',
    requirePermission('loan_calculator.admin'),
    asyncHandler((req, res) => {
      const parsed = generalRulesSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid general loan rules payload.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      const current = ensureActiveConfig(db);
      const candidate: LoanProductConfiguration = {
        ...current,
        generalRules: parsed.data,
      };
      const validation = validateLoanProductConfiguration(candidate);
      if (!validation.valid) {
        res.status(400).json({
          error: validation.errors[0],
          errors: validation.errors,
          code: 'POLICY_VALIDATION_ERROR',
        });
        return;
      }

      const saved = withTransaction(db, () => {
        const next = saveNewConfigVersion(db, candidate, req.user!.id);
        recordAuditLog(db, {
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          action: 'loan_config.general_rules_updated',
          entityType: 'loan_product_config',
          entityId: String(next.version),
          details: {
            module: 'Loan Calculator',
            summary: `Updated general loan rules (Config v${next.version})`,
          },
          ipAddress: req.ip,
        });
        return next;
      });
      checkpointDatabase(db, 'PASSIVE');

      res.json({ config: saved, usageCounts: getProductUsageCounts(db) });
    })
  );

  // POST /api/loans/config/reset-defaults — Restore bundled LoansCalculator-v3 defaults as a new version (RBAC admin)
  router.post(
    '/config/reset-defaults',
    requirePermission('loan_calculator.admin'),
    asyncHandler((req, res) => {
      const defaults = createDefaultLoanProductConfiguration();
      const saved = withTransaction(db, () => {
        const next = saveNewConfigVersion(db, defaults, req.user!.id);
        recordAuditLog(db, {
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          action: 'loan_config.reset_to_defaults',
          entityType: 'loan_product_config',
          entityId: String(next.version),
          details: {
            module: 'Loan Calculator',
            summary: `Reset loan product catalog & rules to bundled defaults (Config v${next.version})`,
          },
          ipAddress: req.ip,
        });
        return next;
      });
      checkpointDatabase(db, 'PASSIVE');

      res.json({ config: saved, usageCounts: getProductUsageCounts(db) });
    })
  );

  // POST /api/loans/products — Create new loan product (RBAC admin)
  router.post(
    '/products',
    requirePermission('loan_calculator.admin'),
    asyncHandler((req, res) => {
      const parsed = productSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid loan product payload.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      const current = ensureActiveConfig(db);
      const slug = parsed.data.shortCode
        .toUpperCase()
        .replace(/[^A-Z0-9]+/g, '-')
        .replace(/^-+|-+$/g, '');
      const productId = parsed.data.productId || `PROD-${slug || 'LOAN'}-${Date.now().toString(36).toUpperCase()}`;

      if (current.products.some((p) => p.productId === productId)) {
        res.status(409).json({
          error: `A loan product with ID "${productId}" already exists.`,
          code: 'DUPLICATE_PRODUCT_ID',
        });
        return;
      }

      const newProduct: LoanProductDefinition = {
        ...parsed.data,
        productId,
        allowedTermsMonths: Array.from(new Set(parsed.data.allowedTermsMonths)).sort((a, b) => a - b),
      };

      const candidate: LoanProductConfiguration = {
        ...current,
        products: [...current.products, newProduct],
      };

      const validation = validateLoanProductConfiguration(candidate);
      if (!validation.valid) {
        res.status(400).json({
          error: validation.errors[0],
          errors: validation.errors,
          code: 'DEPED_OR_POLICY_VALIDATION_ERROR',
        });
        return;
      }

      const saved = withTransaction(db, () => {
        const next = saveNewConfigVersion(db, candidate, req.user!.id);
        recordAuditLog(db, {
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          action: 'loan_product.created',
          entityType: 'loan_product',
          entityId: productId,
          details: {
            module: 'Loan Calculator',
            summary: `Created loan product "${newProduct.name}" (${productId}) in Config v${next.version}`,
          },
          ipAddress: req.ip,
        });
        return next;
      });

      res.status(201).json({ product: newProduct, config: saved, usageCounts: getProductUsageCounts(db) });
    })
  );

  // PATCH /api/loans/products/:productId — Edit or change lifecycle status (RBAC admin)
  router.patch(
    '/products/:productId',
    requirePermission('loan_calculator.admin'),
    asyncHandler((req, res) => {
      const productId = String(req.params.productId || '').trim();
      const current = ensureActiveConfig(db);
      const idx = current.products.findIndex((p) => p.productId === productId);
      if (idx === -1) {
        res.status(404).json({ error: 'Loan product not found.', code: 'NOT_FOUND' });
        return;
      }

      const mergedRaw = { ...current.products[idx], ...req.body, productId };
      const parsed = productSchema.safeParse(mergedRaw);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid loan product update.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      const updatedProduct: LoanProductDefinition = {
        ...parsed.data,
        productId,
        allowedTermsMonths: Array.from(new Set(parsed.data.allowedTermsMonths)).sort((a, b) => a - b),
      };

      const nextProducts = [...current.products];
      nextProducts[idx] = updatedProduct;

      const candidate: LoanProductConfiguration = {
        ...current,
        products: nextProducts,
      };
      const validation = validateLoanProductConfiguration(candidate);
      if (!validation.valid) {
        res.status(400).json({
          error: validation.errors[0],
          errors: validation.errors,
          code: 'DEPED_OR_POLICY_VALIDATION_ERROR',
        });
        return;
      }

      const saved = withTransaction(db, () => {
        const next = saveNewConfigVersion(db, candidate, req.user!.id);
        recordAuditLog(db, {
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          action: 'loan_product.updated',
          entityType: 'loan_product',
          entityId: productId,
          details: {
            module: 'Loan Calculator',
            summary: `Updated loan product "${updatedProduct.name}" (status: ${updatedProduct.status}) in Config v${next.version}`,
          },
          ipAddress: req.ip,
        });
        return next;
      });

      res.json({ product: updatedProduct, config: saved, usageCounts: getProductUsageCounts(db) });
    })
  );

  // DELETE /api/loans/products/:productId — Blocks deletion if referenced by history
  router.delete(
    '/products/:productId',
    requirePermission('loan_calculator.admin'),
    asyncHandler((req, res) => {
      const productId = String(req.params.productId || '').trim();
      const current = ensureActiveConfig(db);
      const existing = current.products.find((p) => p.productId === productId);
      if (!existing) {
        res.status(404).json({ error: 'Loan product not found.', code: 'NOT_FOUND' });
        return;
      }

      const refCount = (
        db
          .prepare('SELECT COUNT(*) as c FROM loan_assessments WHERE product_id = ?')
          .get(productId) as { c: number }
      ).c;

      if (refCount > 0) {
        res.status(409).json({
          error: `Cannot permanently delete "${existing.name}" because ${refCount} saved assessment${refCount === 1 ? '' : 's'} reference it. Deactivate or archive the product instead to preserve history.`,
          code: 'PRODUCT_REFERENCED_BY_HISTORY',
          referencedCount: refCount,
        });
        return;
      }

      const remaining = current.products.filter((p) => p.productId !== productId);
      if (remaining.length === 0) {
        res.status(400).json({
          error: 'At least one loan product must remain configured.',
          code: 'LAST_PRODUCT_PROTECTED',
        });
        return;
      }

      const saved = withTransaction(db, () => {
        const next = saveNewConfigVersion(db, { ...current, products: remaining }, req.user!.id);
        recordAuditLog(db, {
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          action: 'loan_product.deleted',
          entityType: 'loan_product',
          entityId: productId,
          details: {
            module: 'Loan Calculator',
            summary: `Deleted unreferenced loan product "${existing.name}" (${productId})`,
          },
          ipAddress: req.ip,
        });
        return next;
      });

      res.json({ config: saved, usageCounts: getProductUsageCounts(db) });
    })
  );

  // GET /api/loans/members/search — Quick member lookup for prefilling assessments & linking conversations
  router.get(
    '/members/search',
    requirePermission('loan_calculator.use'),
    asyncHandler((req, res) => {
      const q = String(req.query.q || '').trim();
      const memberIdParam = req.query.memberId ? Number(req.query.memberId) : null;

      let members: Array<{
        id: number;
        member_code: string;
        full_name: string;
        membership_number: string;
        date_of_birth: string;
        branch_or_office: string;
        occupation_or_agency: string;
        account_status: string;
      }> = [];

      if (memberIdParam && Number.isFinite(memberIdParam)) {
        members = db
          .prepare(
            `SELECT id, member_code, full_name, membership_number, date_of_birth,
                    branch_or_office, occupation_or_agency, account_status
             FROM member_accounts
             WHERE id = ?
             LIMIT 1`
          )
          .all(memberIdParam) as typeof members;
      } else if (q.length >= 1) {
        const fts = buildFtsMatchQuery(q);
        if (fts) {
          members = db
            .prepare(
              `SELECT m.id, m.member_code, m.full_name, m.membership_number, m.date_of_birth,
                      m.branch_or_office, m.occupation_or_agency, m.account_status
               FROM member_accounts m
               JOIN member_accounts_fts f ON f.rowid = m.id
               WHERE member_accounts_fts MATCH ?
               ORDER BY m.full_name ASC
               LIMIT 15`
            )
            .all(fts) as typeof members;
        }
        if (members.length === 0) {
          const like = `%${q}%`;
          members = db
            .prepare(
              `SELECT id, member_code, full_name, membership_number, date_of_birth,
                      branch_or_office, occupation_or_agency, account_status
               FROM member_accounts
               WHERE full_name LIKE ? OR member_code LIKE ? OR membership_number LIKE ?
               ORDER BY full_name ASC
               LIMIT 15`
            )
            .all(like, like, like) as typeof members;
        }
      } else {
        members = db
          .prepare(
            `SELECT id, member_code, full_name, membership_number, date_of_birth,
                    branch_or_office, occupation_or_agency, account_status
             FROM member_accounts
             ORDER BY updated_at DESC
             LIMIT 12`
          )
          .all() as typeof members;
      }

      const u = req.user!;
      const canSeeDob = canAccessAllLoanData(u) || u.permissions.has('portal.members.verify');
      const canReadInbox = u.permissions.has('portal.inbox.read');
      const isGlobalLoans = canAccessAllLoanData(u);

      const convStmt = isGlobalLoans
        ? db.prepare(
            `SELECT id, conversation_code, subject, status, last_activity_at
             FROM member_conversations
             WHERE member_id = ?
             ORDER BY last_activity_at DESC
             LIMIT 5`
          )
        : db.prepare(
            `SELECT mc.id, mc.conversation_code, mc.subject, mc.status, mc.last_activity_at
             FROM member_conversations mc
             LEFT JOIN portal_inquiry_categories pc ON pc.id = mc.category_id
             WHERE mc.member_id = ?
               AND (
                 mc.assigned_employee_id = ?
                 OR mc.assigned_department_id = ?
                 OR pc.slug = 'loans'
               )
             ORDER BY mc.last_activity_at DESC
             LIMIT 5`
          );

      const enriched = members.map((m) => ({
        ...m,
        date_of_birth: canSeeDob ? m.date_of_birth : '',
        conversations: !canReadInbox
          ? []
          : ((isGlobalLoans
              ? convStmt.all(m.id)
              : convStmt.all(m.id, u.id, u.primaryDepartmentId ?? -1)) as Array<{
              id: number;
              conversation_code: string;
              subject: string;
              status: string;
              last_activity_at: string;
            }>),
      }));

      res.json({ members: enriched });
    })
  );

  // GET /api/loans/assessments — List saved calculation history
  router.get(
    '/assessments',
    requirePermission('loan_calculator.use'),
    asyncHandler((req, res) => {
      const q = String(req.query.q || '').trim();
      const productId = String(req.query.productId || '').trim();
      const memberId = req.query.memberId ? Number(req.query.memberId) : null;
      const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));

      const where: string[] = ['1 = 1'];
      const params: Array<string | number> = [];

      if (q) {
        const like = `%${q}%`;
        where.push(
          '(a.assessment_code LIKE ? OR a.member_name LIKE ? OR a.product_name LIKE ? OR u.full_name LIKE ?)'
        );
        params.push(like, like, like, like);
      }
      if (productId) {
        where.push('a.product_id = ?');
        params.push(productId);
      }
      if (memberId && Number.isFinite(memberId)) {
        where.push('a.member_id = ?');
        params.push(memberId);
      }

      const u = req.user!;
      if (!canAccessAllLoanData(u)) {
        if (u.primaryDepartmentId) {
          where.push('(a.created_by = ? OR u.primary_department_id = ?)');
          params.push(u.id, u.primaryDepartmentId);
        } else {
          where.push('a.created_by = ?');
          params.push(u.id);
        }
      }

      const rows = db
        .prepare(
          `SELECT a.id, a.assessment_code, a.member_id, a.conversation_id, a.posted_to_conversation_id,
                  a.posted_message_id, a.member_decision, a.member_decision_at, a.member_decision_note,
                  a.member_name, a.borrower_category, a.product_id, a.product_name,
                  a.config_version, a.calculation_method, a.gross_amount, a.term_months,
                  a.annual_rate_percent, a.net_proceeds, a.monthly_payment, a.decision_status,
                  a.created_by, u.full_name AS created_by_name, a.created_at
           FROM loan_assessments a
           LEFT JOIN users u ON u.id = a.created_by
           WHERE ${where.join(' AND ')}
           ORDER BY a.created_at DESC, a.id DESC
           LIMIT ?`
        )
        .all(...params, limit);

      res.json({ assessments: rows });
    })
  );

  // GET /api/loans/assessments/:id — Fetch full record with immutable config snapshot for restore
  router.get(
    '/assessments/:id',
    requirePermission('loan_calculator.use'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      if (!Number.isFinite(id)) {
        res.status(400).json({ error: 'Invalid assessment ID.' });
        return;
      }

      const row = db
        .prepare(
          `SELECT a.*, u.full_name AS created_by_name, u.primary_department_id AS created_by_department_id
           FROM loan_assessments a
           LEFT JOIN users u ON u.id = a.created_by
           WHERE a.id = ?`
        )
        .get(id) as Record<string, unknown> | undefined;

      if (!row) {
        res.status(404).json({ error: 'Loan assessment not found.' });
        return;
      }

      const u = req.user!;
      const canView =
        canAccessAllLoanData(u) ||
        Number(row.created_by) === u.id ||
        (u.primaryDepartmentId !== null && Number(row.created_by_department_id) === u.primaryDepartmentId);
      if (!canView) {
        res.status(403).json({
          error: 'Not authorized to view this loan assessment.',
          code: 'FORBIDDEN',
        });
        return;
      }

      res.json({
        assessment: {
          ...row,
          inputs: JSON.parse(String(row.inputs_json || '{}')),
          resultSummary: JSON.parse(String(row.result_summary_json || '{}')),
          configSnapshot: JSON.parse(String(row.config_snapshot_json || '{}')),
        },
      });
    })
  );

  // POST /api/loans/assessments — Recompute server-side & save with full configuration snapshot
  router.post(
    '/assessments',
    requirePermission('loan_calculator.use'),
    idempotency,
    asyncHandler((req, res) => {
      const parsed = assessmentCreateSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid loan assessment payload.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      const config = ensureActiveConfig(db);
      const product = config.products.find((p) => p.productId === parsed.data.productId);
      if (!product) {
        res.status(404).json({ error: 'Selected loan product not found in active configuration.' });
        return;
      }

      const inputs: LoanCalculationInputs = {
        memberId: parsed.data.memberId ?? null,
        memberCode: parsed.data.memberCode,
        memberName: parsed.data.memberName,
        membershipNumber: parsed.data.membershipNumber,
        branchOrOffice: parsed.data.branchOrOffice,
        borrowerAge: parsed.data.borrowerAge ?? null,
        borrowerCategory: parsed.data.borrowerCategory,
        productId: parsed.data.productId,
        grossAmount: parsed.data.grossAmount,
        termMonths: parsed.data.termMonths,
        annualInterestRatePercent: parsed.data.annualInterestRatePercent,
        monthlyNetPay: parsed.data.monthlyNetPay,
        monthlyBasicPay: parsed.data.monthlyBasicPay,
        existingShareCapital: parsed.data.existingShareCapital,
        outstandingLoanBalance: parsed.data.outstandingLoanBalance,
        outstandingLoanItems: parsed.data.outstandingLoanItems,
        deductionOverrides: parsed.data.deductionOverrides,
        customDeductions: parsed.data.customDeductions,
        startDate: parsed.data.startDate,
        carUnitPrice: parsed.data.carUnitPrice,
        carDownPaymentPercent: parsed.data.carDownPaymentPercent,
        extraBonusBaseAmount: parsed.data.extraBonusBaseAmount,
        cashGiftComponentAmount: parsed.data.cashGiftComponentAmount,
        customEndDate: parsed.data.customEndDate || undefined,
      };

      const result = calculateLoanAssessment(inputs, config);

      // QA-B-003: Server-side enforcement preventing client overrides or custom deductions
      // from bypassing approved APDS 6.00% upfront-fee or DepEd DO 020 rate ceilings.
      const overriddenItems = result.deductions
        .filter((d) => d.isOverridden)
        .map((d) => ({
          key: d.key,
          label: d.label,
          category: d.category,
          computedAmount: d.computedAmount ?? d.amount,
          overriddenAmount: d.amount,
        }));
      const appliedCustomDeductions = result.deductions
        .filter((d) => d.isCustom && d.amount > 0)
        .map((d) => ({
          key: d.key,
          label: d.label,
          category: d.category,
          amount: d.amount,
        }));

      if (product.isApds) {
        const feeCeilingBlock = result.policyChecks.find(
          (c) => c.code === 'DEPED_FEE_CEILING' && c.severity === 'block'
        );
        if (feeCeilingBlock) {
          recordAuditLog(db, {
            actorId: req.user!.id,
            actorEmail: req.user!.email,
            action: 'loan_assessment.override_rejected',
            entityType: 'loan_product',
            entityId: product.productId,
            details: {
              module: 'Loan Calculator',
              reason: feeCeilingBlock.detail,
              overriddenItems,
              customDeductions: appliedCustomDeductions,
            },
            ipAddress: req.ip,
          });
          res.status(400).json({
            error: feeCeilingBlock.detail,
            code: 'APDS_POLICY_OVERRIDE_BLOCKED',
          });
          return;
        }

        const rateCeilingBlock = result.policyChecks.find(
          (c) => c.code === 'DEPED_RATE_CEILING' && c.severity === 'block'
        );
        if (rateCeilingBlock) {
          recordAuditLog(db, {
            actorId: req.user!.id,
            actorEmail: req.user!.email,
            action: 'loan_assessment.override_rejected',
            entityType: 'loan_product',
            entityId: product.productId,
            details: {
              module: 'Loan Calculator',
              reason: rateCeilingBlock.detail,
              requestedAnnualRatePercent: inputs.annualInterestRatePercent,
            },
            ipAddress: req.ip,
          });
          res.status(400).json({
            error: rateCeilingBlock.detail,
            code: 'APDS_RATE_CEILING_EXCEEDED',
          });
          return;
        }
      }

      const savedRecord = withTransaction(db, () => {
        const code = generateSequentialCode(db, 'LA', 'loan_assessments', 'assessment_code');

        const ins = db
          .prepare(
            `INSERT INTO loan_assessments (
               assessment_code, member_id, conversation_id, member_name, borrower_category,
               product_id, product_name, config_version, calculation_method,
               gross_amount, term_months, annual_rate_percent, net_proceeds, monthly_payment,
               decision_status, inputs_json, result_summary_json, config_snapshot_json, created_by
             ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            code,
            parsed.data.memberId ?? null,
            parsed.data.conversationId ?? null,
            inputs.memberName,
            result.borrowerCategory,
            product.productId,
            product.name,
            config.version,
            result.calculationMethod,
            result.grossAmount,
            result.effectiveTermMonths,
            result.effectiveAnnualRatePercent,
            result.netProceeds,
            result.totalMonthlyPayment,
            result.decisionStatus,
            JSON.stringify(inputs),
            JSON.stringify(result),
            JSON.stringify(config),
            req.user!.id
          );

        const insertedId = Number(ins.lastInsertRowid);
        recordAuditLog(db, {
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          action: 'loan_assessment.saved',
          entityType: 'loan_assessment',
          entityId: String(insertedId),
          details: {
            module: 'Loan Calculator',
            summary: `Saved ${code} for ${inputs.memberName} (${product.name}, Gross ₱${result.grossAmount.toFixed(2)}, Net ₱${result.netProceeds.toFixed(2)})`,
          },
          ipAddress: req.ip,
        });

        if (overriddenItems.length > 0 || appliedCustomDeductions.length > 0) {
          recordAuditLog(db, {
            actorId: req.user!.id,
            actorEmail: req.user!.email,
            action: 'loan_assessment.override_recorded',
            entityType: 'loan_assessment',
            entityId: String(insertedId),
            details: {
              module: 'Loan Calculator',
              assessmentCode: code,
              productId: product.productId,
              overriddenItems,
              customDeductions: appliedCustomDeductions,
            },
            ipAddress: req.ip,
          });
        }

        return {
          id: insertedId,
          assessment_code: code,
          config_version: config.version,
          result,
          chatSummary: formatAssessmentForChat(result, inputs, code),
        };
      });

      checkpointDatabase(db, 'PASSIVE');
      res.status(201).json(savedRecord);
    })
  );

  // POST /api/loans/assessments/:id/post-to-chat — Send assessment summary to Member Comms thread
  router.post(
    '/assessments/:id/post-to-chat',
    requirePermission('loan_calculator.use'),
    requirePermission('portal.inbox.reply'),
    asyncHandler((req, res) => {
      const assessmentId = Number(req.params.id);
      const schema = z.object({
        conversationId: z.number().int().positive(),
        visibility: z.enum(['public', 'internal_note']).default('public'),
        messageBody: z.string().trim().min(10, 'Summary message cannot be empty').max(5000),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid chat post payload.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      const assessment = db
        .prepare(
          `SELECT a.id, a.assessment_code, a.member_id, a.conversation_id, a.created_by,
                  a.member_name, a.product_name, a.gross_amount, a.term_months,
                  a.annual_rate_percent, a.net_proceeds, a.monthly_payment, a.decision_status,
                  u.primary_department_id AS created_by_department_id
           FROM loan_assessments a
           LEFT JOIN users u ON u.id = a.created_by
           WHERE a.id = ?`
        )
        .get(assessmentId) as
        | {
            id: number;
            assessment_code: string;
            member_id: number | null;
            conversation_id: number | null;
            created_by: number | null;
            created_by_department_id: number | null;
            member_name: string;
            product_name: string;
            gross_amount: number;
            term_months: number;
            annual_rate_percent: number;
            net_proceeds: number;
            monthly_payment: number;
            decision_status: string;
          }
        | undefined;
      if (!assessment) {
        res.status(404).json({ error: 'Loan assessment not found.' });
        return;
      }

      const u = req.user!;
      const canUseAssessment =
        canAccessAllLoanData(u) ||
        assessment.created_by === u.id ||
        (u.primaryDepartmentId !== null && assessment.created_by_department_id === u.primaryDepartmentId);
      if (!canUseAssessment) {
        res.status(403).json({
          error: 'Not authorized to share this loan assessment.',
          code: 'FORBIDDEN',
        });
        return;
      }

      const conv = db
        .prepare('SELECT * FROM member_conversations WHERE id = ?')
        .get(parsed.data.conversationId) as Record<string, unknown> | undefined;
      if (!conv) {
        res.status(404).json({ error: 'Target member conversation not found.' });
        return;
      }

      // Prevent cross-member financial data disclosure: assessment member must match conversation member
      if (assessment.member_id !== null && Number(assessment.member_id) !== Number(conv.member_id)) {
        res.status(403).json({
          error: 'Loan assessment belongs to a different member than the target conversation.',
          code: 'MEMBER_MISMATCH',
        });
        return;
      }

      const isAuthorizedForConv =
        canAccessAllLoanData(u) ||
        (conv.assigned_department_id !== null && Number(conv.assigned_department_id) === u.primaryDepartmentId) ||
        (conv.assigned_employee_id !== null && Number(conv.assigned_employee_id) === u.id) ||
        (assessment.created_by === u.id && assessment.conversation_id === parsed.data.conversationId);
      if (!isAuthorizedForConv) {
        res.status(403).json({
          error: 'Not authorized to post loan assessments to this department conversation.',
          code: 'FORBIDDEN',
        });
        return;
      }

      const { conversationId, visibility, messageBody } = parsed.data;
      const assignedId = Number(conv.assigned_employee_id ?? req.user!.id);

      const messageId = withTransaction(db, () => {
        const ins = db
          .prepare(
            `INSERT INTO member_conversation_messages
             (conversation_id, sender_type, sender_user_id, visibility, body)
             VALUES (?, 'staff', ?, ?, ?)`
          )
          .run(conversationId, req.user!.id, visibility, messageBody);

        if (visibility === 'public') {
          const nextStatus = ['new', 'pending_assignment', 'assigned', 'waiting_for_department', 'reopened'].includes(
            String(conv.status)
          )
            ? 'waiting_for_member'
            : String(conv.status);
          db.prepare(
            `UPDATE member_conversations
             SET status = ?,
                 assigned_employee_id = COALESCE(assigned_employee_id, ?),
                 first_staff_response_at = COALESCE(first_staff_response_at, datetime('now')),
                 last_activity_at = datetime('now'),
                 last_staff_read_at = datetime('now'),
                 updated_at = datetime('now')
             WHERE id = ?`
          ).run(nextStatus, assignedId, conversationId);

          createMemberNotification(db, {
            memberId: Number(conv.member_id),
            title: `Loan Assessment Sent (${assessment.assessment_code})`,
            body: `${req.user!.fullName} shared a ${assessment.product_name} assessment on "${String(conv.subject)}".`,
            category: 'reply',
            linkPath: `/portal/conversations/${conversationId}`,
          });
        } else {
          db.prepare(
            `UPDATE member_conversations
             SET last_staff_read_at = datetime('now'), updated_at = datetime('now')
             WHERE id = ?`
          ).run(conversationId);
        }

        db.prepare(
          `INSERT INTO member_conversation_history
           (conversation_id, actor_type, actor_name, action, notes)
           VALUES (?, 'staff', ?, ?, ?)`
        ).run(
          conversationId,
          req.user!.fullName,
          visibility === 'public' ? 'loan_assessment_shared' : 'internal_note_added',
          `Posted loan assessment ${assessment.assessment_code} (${assessment.product_name})`
        );

        const insertedMessageId = Number(ins.lastInsertRowid);

        if (visibility === 'public') {
          db.prepare(
            `UPDATE loan_assessments
             SET conversation_id = COALESCE(conversation_id, ?),
                 posted_to_conversation_id = ?,
                 posted_message_id = ?,
                 member_decision = 'pending',
                 member_decision_at = NULL,
                 member_decision_note = ''
             WHERE id = ?`
          ).run(conversationId, conversationId, insertedMessageId, assessmentId);
        } else {
          db.prepare(
            `UPDATE loan_assessments
             SET conversation_id = COALESCE(conversation_id, ?),
                 posted_to_conversation_id = ?
             WHERE id = ?`
          ).run(conversationId, conversationId, assessmentId);
        }

        recordAuditLog(db, {
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          action: 'loan_assessment.posted_to_chat',
          entityType: 'member_conversation',
          entityId: String(conversationId),
          details: {
            module: 'Loan Calculator',
            summary: `Posted ${assessment.assessment_code} to conversation ${String(conv.conversation_code)} (${visibility})`,
          },
          ipAddress: req.ip,
        });

        return insertedMessageId;
      });

      broadcastConversationUpdate({
        memberId: Number(conv.member_id),
        departmentId: Number(conv.assigned_department_id),
        assignedEmployeeId: assignedId,
        type: 'message:created',
        conversationId,
        visibility,
        payload: {
          message: {
            id: messageId,
            conversation_id: conversationId,
            sender_type: 'staff',
            sender_name: req.user!.fullName,
            visibility,
            body: messageBody,
            created_at: new Date().toISOString(),
            loanAssessment:
              visibility === 'public'
                ? {
                    id: assessment.id,
                    assessment_code: assessment.assessment_code,
                    product_name: assessment.product_name,
                    gross_amount: assessment.gross_amount,
                    term_months: assessment.term_months,
                    annual_rate_percent: assessment.annual_rate_percent,
                    net_proceeds: assessment.net_proceeds,
                    monthly_payment: assessment.monthly_payment,
                    decision_status: assessment.decision_status,
                    member_decision: 'pending',
                    member_decision_at: null,
                    member_decision_note: '',
                  }
                : null,
          },
        },
      });

      res.status(201).json({
        ok: true,
        messageId,
        conversationId,
        conversationCode: String(conv.conversation_code),
        assessmentCode: assessment.assessment_code,
      });
    })
  );

  return router;
}
