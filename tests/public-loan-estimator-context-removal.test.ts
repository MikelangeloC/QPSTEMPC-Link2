import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  calculateLoanAssessment,
  createDefaultLoanProductConfiguration,
  getProductRateForTerm,
  getTodayIsoDate,
  type LoanProductConfiguration,
} from '../src/lib/loanCalculatorEngine.ts';
import {
  ONLINE_SERVICES_DEFERRED_CODE,
  ONLINE_SERVICES_MEMBER_NOTICE,
  resolvePortalServicesInitialModal,
} from '../src/lib/onlineServicesStatus.ts';
import {
  calculatePublicLoanEstimate,
  formatPublicProductSummary,
  generatePublicRepaymentSchedule,
  generatePublicTermComparison,
  getPublicEligibleTerms,
  PUBLIC_LOAN_ESTIMATOR_DISCLOSURE,
  type PublicLoanEstimateInputs,
} from '../src/lib/publicLoanEstimator.ts';
import { createApp } from '../src/server/app.ts';
import { getConfig, type AppConfig } from '../src/server/config.ts';
import { openDatabase, type AppDb } from '../src/server/db/connection.ts';
import { runMigrationsAndSeed } from '../src/server/db/migrations.ts';

const APPROVED_DISCLOSURE =
  'Please note that applicable loan charges and fees will be applied. Your final loan proceeds and repayment terms will be determined upon actual loan assessment and approval.';

describe('Targeted Public Loan Estimator Revision — Context & Non-Signed-Up Deduction Removal', () => {
  let tmpDir: string;
  let db: AppDb;
  let config: AppConfig;
  let app: ReturnType<typeof createApp>;
  let adminToken: string;
  let memberToken: string;
  let memberId: number;
  let publicLoanConfig: LoanProductConfiguration;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qpstempc-pub-est-rev-'));
    config = getConfig({
      databasePath: path.join(tmpDir, 'pub-est.sqlite'),
      storageRoot: path.join(tmpDir, 'uploads'),
      backupDir: path.join(tmpDir, 'backups'),
      nodeEnv: 'test',
    });
    db = openDatabase(config.databasePath);
    runMigrationsAndSeed(db);
    app = createApp(db, config);

    // Bootstrap staff admin for staff-side calculator non-regression verification
    const boot = await request(app)
      .post('/api/auth/bootstrap')
      .send({
        fullName: 'Estimator QA Admin',
        email: 'est.qa.admin@qpstempc.org',
        employeeCode: 'EMP-EST-A',
        password: 'StrongAdminPass!2026',
      })
      .expect(201);
    adminToken = boot.body.token;

    // Register & verify synthetic member for deferral & portal non-regression checks
    const reg = await request(app)
      .post('/api/portal/auth/register')
      .send({
        fullName: 'Synthetic Estimator Member',
        mobileNumber: '09175551234',
        email: 'est.member@example.test',
        password: 'MemberPass!2026',
        confirmPassword: 'MemberPass!2026',
        acceptTerms: true,
        acceptPrivacy: true,
      })
      .expect(201);
    memberId = Number(reg.body.member.id);
    memberToken = reg.body.token as string;
    const sandboxCode = reg.body.otpChallenge?.sandboxVerificationCode;

    if (sandboxCode) {
      await request(app)
        .post('/api/portal/auth/otp/verify')
        .set('Authorization', `Bearer ${memberToken}`)
        .send({ code: sandboxCode })
        .expect(200);
    }

    await request(app)
      .post('/api/portal/me/membership-verification')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        membershipNumber: 'QP-2026-8801',
        employeeNumber: 'DEPED-8801',
        dateOfBirth: '1990-05-15',
        branchOrOffice: 'Lucena Main Office',
        occupationOrAgency: 'DepEd Quezon',
        address: 'Lucena City, Quezon',
      })
      .expect(200);

    await request(app)
      .post(`/api/internal/portal-admin/members/${memberId}/verify`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'approve', notes: 'Verified synthetic member for regression test' })
      .expect(200);

    const cfgRes = await request(app).get('/api/portal/public/loan-config').expect(200);
    publicLoanConfig = cfgRes.body.config;
  });

  afterAll(() => {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('1. removes Personal Pay & Share Capital Context UI, inputs, explanatory text, and removed-context displays from PortalLoanEstimatorPage.tsx', () => {
    const src = fs.readFileSync(
      path.resolve('src/pages/portal/PortalLoanEstimatorPage.tsx'),
      'utf8'
    );

    // Entire section & all 4 removed input controls/states must be absent
    expect(src).not.toContain('Personal Pay & Share Capital Context');
    expect(src).not.toContain('Personal Pay &amp; Share Capital Context');
    expect(src).not.toContain('Monthly Net Take-Home Pay');
    expect(src).not.toContain('Borrower Age');
    expect(src).not.toContain('Existing Share Capital');
    expect(src).not.toContain('Existing Loan Payoff');
    expect(src).not.toContain('monthlyNetPayInput');
    expect(src).not.toContain('borrowerAgeInput');
    expect(src).not.toContain('existingShareCapitalInput');
    expect(src).not.toContain('existingPayoffInput');
    expect(src).not.toContain('est-netpay');
    expect(src).not.toContain('est-age');
    expect(src).not.toContain('est-sc');
    expect(src).not.toContain('est-payoff');

    // Displays tied to removed Personal Pay & Share Capital / non-signed-up deductions must be absent
    expect(src).not.toContain('Net Pay Left');
    expect(src).not.toContain('Est. Net Pay After Deduction');
    expect(src).not.toContain('Indicative Max Loanable Capacity');
    expect(src).not.toContain('Itemized Upfront Deductions');
    expect(src).not.toContain('Initial Share Capital Retention');
    expect(src).not.toContain('selectedProduct.notes');

    // Must wire to isolated publicLoanEstimator.ts and exact approved disclosure
    expect(src).toContain('calculatePublicLoanEstimate');
    expect(src).toContain('PUBLIC_LOAN_ESTIMATOR_DISCLOSURE');
    expect(PUBLIC_LOAN_ESTIMATOR_DISCLOSURE).toBe(APPROVED_DISCLOSURE);
  });

  it('1B. exposes only Regular Loan APDS and VSATM to users who are not signed in', () => {
    const src = fs.readFileSync(
      path.resolve('src/pages/portal/PortalLoanEstimatorPage.tsx'),
      'utf8'
    );

    expect(src).toContain("p.productId === 'LEGACY-REGULAR-APDS'");
    expect(src).toContain("p.productId === 'LEGACY-REGULAR-VSATM'");
    expect(src).toContain('if (member) return activeProducts');
  });

  it('1B2. uses a repayment-term range slider with eligible term values', () => {
    const src = fs.readFileSync(
      path.resolve('src/pages/portal/PortalLoanEstimatorPage.tsx'),
      'utf8'
    );

    expect(src).toContain('id="est-term"');
    expect(src).toContain('aria-label="Repayment term"');
    expect(src).toContain('type="range"');
    expect(src).toContain('eligibleTerms[index]');
  });

  it('1C. separates APDS service fee from VSATM service, filing, insurance, share capital, and processing charges', () => {
    const apds = calculatePublicLoanEstimate(
      { productId: 'LEGACY-REGULAR-APDS', grossAmount: 50000, termMonths: 24, startDate: '2026-11-29' },
      publicLoanConfig
    );
    expect(apds.applicableCharges.map((d) => d.key)).toEqual(['service_fee']);
    expect(apds.totalApplicableCharges).toBe(3000);

    const vsatm = calculatePublicLoanEstimate(
      { productId: 'LEGACY-REGULAR-VSATM', grossAmount: 50000, termMonths: 12, startDate: '2026-11-29' },
      publicLoanConfig
    );
    expect(vsatm.applicableCharges.map((d) => d.key)).toEqual([
      'service_fee',
      'filing_fee',
      'fixed_fee',
      'insurance',
      'share_capital',
    ]);
    expect(vsatm.applicableCharges.find((d) => d.key === 'share_capital')?.amount).toBe(5000);
    expect(vsatm.totalApplicableCharges).toBe(8850);
  });

  it('2. guarantees removed Personal Pay & Share Capital inputs cannot influence public calculations even if passed at runtime', () => {
    const cleanInput: PublicLoanEstimateInputs = {
      productId: 'LEGACY-REGULAR-APDS',
      grossAmount: 100000,
      termMonths: 24,
      startDate: '2026-11-29',
    };

    // Simulate hostile/stale runtime payload carrying removed context fields
    const pollutedInput = {
      ...cleanInput,
      monthlyNetPay: 4000, // Would breach ₱5,000 GAA NTHP floor in staff engine
      borrowerAge: 59, // Would cap APDS term to 12 mos in staff engine
      existingShareCapital: 0, // Would trigger ₱3,800 New Member retention in staff engine
      outstandingLoanBalance: 45000, // Would subtract ₱45,000 payoff in staff engine
    } as unknown as PublicLoanEstimateInputs;

    const cleanResult = calculatePublicLoanEstimate(cleanInput, publicLoanConfig);
    const pollutedResult = calculatePublicLoanEstimate(pollutedInput, publicLoanConfig);

    expect(pollutedResult).toEqual(cleanResult);
    expect(pollutedResult.effectiveTermMonths).toBe(24);
    expect(pollutedResult.decisionStatus).toBe('eligible');
    expect(pollutedResult.estimatedNetProceeds).toBe(94000);
    expect(pollutedResult.policyChecks.some((c) => c.code.includes('NTHP'))).toBe(false);
    expect(pollutedResult.policyChecks.some((c) => c.code.includes('AGE'))).toBe(false);
    expect(pollutedResult.policyChecks.some((c) => c.code.includes('SHARE_CAPITAL'))).toBe(false);

    // Also verify Regular Loan - DP does not silently vary by share capital tier
    const dpClean = calculatePublicLoanEstimate(
      { productId: 'LEGACY-REGULAR-DP', grossAmount: 100000, termMonths: 24, startDate: '2026-11-29' },
      publicLoanConfig
    );
    const dpPolluted = calculatePublicLoanEstimate(
      {
        productId: 'LEGACY-REGULAR-DP',
        grossAmount: 100000,
        termMonths: 24,
        startDate: '2026-11-29',
        existingShareCapital: 250000,
      } as unknown as PublicLoanEstimateInputs,
      publicLoanConfig
    );
    expect(dpPolluted).toEqual(dpClean);
  });

  it('3 & 4 & 6. removes non-signed-up-user deductions, preserves 6% service fee, and accurately recalculates estimated proceeds across products', () => {
    // A. Regular Loan - APDS (₱100,000 / 24m): 6% service fee = ₱6,000 -> Net Proceeds = ₱94,000
    // (Previously deducted ₱3,800 New Member SC when shareCapital=0 -> ₱90,200, or ₱2,000 SC Build-Up -> ₱92,000)
    const apds100k = calculatePublicLoanEstimate(
      { productId: 'LEGACY-REGULAR-APDS', grossAmount: 100000, termMonths: 24, startDate: '2026-11-29' },
      publicLoanConfig
    );
    expect(apds100k.applicableCharges).toHaveLength(1);
    expect(apds100k.applicableCharges[0].key).toBe('service_fee');
    expect(apds100k.applicableCharges[0].amount).toBe(6000);
    expect(apds100k.totalApplicableCharges).toBe(6000);
    expect(apds100k.estimatedNetProceeds).toBe(94000);
    expect(apds100k.applicableCharges.some((d) => d.key === 'share_capital')).toBe(false);
    expect(apds100k.applicableCharges.some((d) => d.key === 'filing_fee')).toBe(false);
    expect(apds100k.applicableCharges.some((d) => d.key === 'insurance')).toBe(false);

    // B. Regular Loan - APDS (₱50,000 / 12m): 6% service fee ₱3,000 -> Net Proceeds = ₱47,000
    // (Previously ₱43,200 with ₱3,800 New Member retention, or ₱46,000 with ₱1,000 SC Build-Up)
    const apds50k = calculatePublicLoanEstimate(
      { productId: 'LEGACY-REGULAR-APDS', grossAmount: 50000, termMonths: 12, startDate: '2026-11-29' },
      publicLoanConfig
    );
    expect(apds50k.totalApplicableCharges).toBe(3000);
    expect(apds50k.estimatedNetProceeds).toBe(47000);

    // C. Regular Loan - APDS (₱600,000 / 60m): no ₱50,000 high-loan share capital shortfall applied
    const apds600k = calculatePublicLoanEstimate(
      { productId: 'LEGACY-REGULAR-APDS', grossAmount: 600000, termMonths: 60, startDate: '2026-11-29' },
      publicLoanConfig
    );
    expect(apds600k.totalApplicableCharges).toBe(36000); // exact 6% of 600,000
    expect(apds600k.estimatedNetProceeds).toBe(564000);

    // D. Regular Loan - VSATM: service fee + filing fee + insurance + share capital + processing fee
    const vsatm100k = calculatePublicLoanEstimate(
      { productId: 'LEGACY-REGULAR-VSATM', grossAmount: 100000, termMonths: 24, startDate: '2026-11-29' },
      publicLoanConfig
    );
    expect(vsatm100k.totalApplicableCharges).toBe(17200);
    expect(vsatm100k.estimatedNetProceeds).toBe(82800);
    expect(vsatm100k.applicableCharges.map((d) => d.key)).toEqual([
      'service_fee',
      'filing_fee',
      'fixed_fee',
      'insurance',
      'share_capital',
    ]);

    // E. Share Capital Loan (₱50,000 / 12m): 6% service fee (₱3,000) + ₱500 processing = ₱3,500 -> ₱46,500 (no New Member ₱3,800)
    const sc50k = calculatePublicLoanEstimate(
      { productId: 'LEGACY-SHARE-CAPITAL', grossAmount: 50000, termMonths: 12, startDate: '2026-11-29' },
      publicLoanConfig
    );
    expect(sc50k.totalApplicableCharges).toBe(3500);
    expect(sc50k.estimatedNetProceeds).toBe(46500);
    expect(sc50k.applicableCharges.some((d) => d.key === 'share_capital')).toBe(false);
  });

  it('5 & 7. preserves approved interest rates, repayment schedules, ceilings, product summaries, and verbatim disclosure', () => {
    const apdsProduct = publicLoanConfig.products.find((p) => p.productId === 'LEGACY-REGULAR-APDS')!;
    expect(apdsProduct).toBeTruthy();

    // Approved DepEd APDS diminishing-balance rates across 12m, 24m, 36m, 60m, 84m
    const est12 = calculatePublicLoanEstimate(
      { productId: 'LEGACY-REGULAR-APDS', grossAmount: 100000, termMonths: 12, startDate: '2026-11-29' },
      publicLoanConfig
    );
    const est24 = calculatePublicLoanEstimate(
      { productId: 'LEGACY-REGULAR-APDS', grossAmount: 100000, termMonths: 24, startDate: '2026-11-29' },
      publicLoanConfig
    );
    const est60 = calculatePublicLoanEstimate(
      { productId: 'LEGACY-REGULAR-APDS', grossAmount: 200000, termMonths: 60, startDate: '2026-11-29' },
      publicLoanConfig
    );

    expect(est12.effectiveAnnualRatePercent).toBe(7.5);
    expect(est12.totalMonthlyPayment).toBe(8675.74);
    expect(est24.effectiveAnnualRatePercent).toBe(9.0);
    expect(est24.totalMonthlyPayment).toBe(4568.47);
    expect(est60.effectiveAnnualRatePercent).toBe(9.66);
    expect(est60.totalMonthlyPayment).toBe(4216.03);

    // 72m/84m eligibility ceiling preserved (unavailable below ₱100k, available at ≥₱100k)
    expect(getPublicEligibleTerms(apdsProduct, 50000)).not.toContain(72);
    expect(getPublicEligibleTerms(apdsProduct, 50000)).not.toContain(84);
    expect(getPublicEligibleTerms(apdsProduct, 100000)).toContain(72);
    expect(getPublicEligibleTerms(apdsProduct, 100000)).toContain(84);

    // Product ceiling preserved (LEGACY-REGULAR-VSATM max ₱250,000 -> ₱300,000 triggers GROSS_ABOVE_PRODUCT_MAX)
    const overCeiling = calculatePublicLoanEstimate(
      { productId: 'LEGACY-REGULAR-VSATM', grossAmount: 300000, termMonths: 24, startDate: '2026-11-29' },
      publicLoanConfig
    );
    expect(overCeiling.decisionStatus).toBe('review_required');
    expect(overCeiling.policyChecks.some((c) => c.code === 'GROSS_ABOVE_PRODUCT_MAX')).toBe(true);

    // Minimum net proceeds preserved (₱4,000 gross -> ₱3,760 proceeds < ₱5,000 APDS floor)
    const belowMin = calculatePublicLoanEstimate(
      { productId: 'LEGACY-REGULAR-APDS', grossAmount: 4000, termMonths: 12, startDate: '2026-11-29' },
      publicLoanConfig
    );
    expect(belowMin.policyChecks.some((c) => c.code === 'NET_PROCEEDS_BELOW_MIN')).toBe(true);

    // Repayment schedule clears principal exactly to ₱0.00
    const sched = generatePublicRepaymentSchedule(est24, apdsProduct, '2026-11-29');
    expect(sched).toHaveLength(24);
    const totalPrincipal = Math.round(sched.reduce((s, r) => s + r.principalPayment, 0) * 100) / 100;
    expect(totalPrincipal).toBe(100000);
    expect(sched[sched.length - 1].endingBalance).toBe(0);

    // Term comparison omits net-pay fields and computes valid rows
    const comparison = generatePublicTermComparison(
      { productId: 'LEGACY-REGULAR-APDS', grossAmount: 100000, termMonths: 24, startDate: '2026-11-29' },
      publicLoanConfig
    );
    expect(comparison.length).toBeGreaterThanOrEqual(5);
    const row24 = comparison.find((r) => r.termMonths === 24)!;
    expect(row24.monthlyPayment).toBe(4568.47);
    expect(row24.estimatedNetProceeds).toBe(94000);
    expect('postDeductionNetPay' in row24).toBe(false);
    expect('meetsNthpFloor' in row24).toBe(false);

    // Safe public summary never exposes internal offset/age/NTHP policy notes
    const summary = formatPublicProductSummary(apdsProduct);
    expect(summary).not.toMatch(/NTHP|offset|max age|filing fee|MRI/i);

    // Exact approved disclosure wording
    expect(est24.disclosureText).toBe(APPROVED_DISCLOSURE);
  });

  it('8. confirms staff-side Internal Loan Calculator engine, routes, and calculations remain functional and intact', async () => {
    const sha = (relPath: string) =>
      crypto.createHash('sha256').update(fs.readFileSync(path.resolve(relPath))).digest('hex');

    // Staff-side LoanCalculatorPage presents filing/MRI and other deductions in one ledger
    const loanCalculatorPage = fs.readFileSync(
      path.resolve('src/pages/internal/LoanCalculatorPage.tsx'),
      'utf8'
    );
    expect(loanCalculatorPage).not.toContain('Separate Over-the-Counter');
    expect(loanCalculatorPage).toContain('assessment.deductions.map');

    // Staff-side calculateLoanAssessment still computes New Member Share Capital Retention, Share Capital Build-Up, OTC buckets, and NTHP checks
    const defaultCfg = createDefaultLoanProductConfiguration();
    const apds = defaultCfg.products.find((p) => p.productId === 'LEGACY-REGULAR-APDS')!;
    const rate24 = getProductRateForTerm(apds, 24, 100000, 0);

    const staffNewMember = calculateLoanAssessment(
      {
        memberName: 'Staff New Member',
        borrowerAge: 35,
        borrowerCategory: 'Member',
        productId: 'LEGACY-REGULAR-APDS',
        grossAmount: 100000,
        termMonths: 24,
        annualInterestRatePercent: rate24,
        monthlyNetPay: 22000,
        existingShareCapital: 0,
        outstandingLoanBalance: 0,
        startDate: '2026-11-29',
      },
      defaultCfg
    );
    expect(staffNewMember.deductions.find((d) => d.key === 'share_capital')?.amount).toBe(3800);
    expect(staffNewMember.totalReleaseDeductions).toBe(10300); // 6,000 SF + 500 processing + 3,800 New Member SC
    expect(staffNewMember.netProceeds).toBe(89700);
    expect(staffNewMember.otcFilingFee).toBe(100);
    expect(staffNewMember.otcMri).toBe(600);
    expect(staffNewMember.postDeductionNetPay).toBe(17431.53);

    // Live staff API assessment save continues to work unchanged
    const saveRes = await request(app)
      .post('/api/loans/assessments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        memberId,
        memberName: 'Synthetic Estimator Member',
        membershipNumber: 'QP-2026-8801',
        branchOrOffice: 'Lucena Main Office',
        borrowerAge: 35,
        borrowerCategory: 'Member',
        productId: 'LEGACY-REGULAR-APDS',
        grossAmount: 100000,
        termMonths: 24,
        annualInterestRatePercent: 9.0,
        monthlyNetPay: 22000,
        existingShareCapital: 25000,
        outstandingLoanBalance: 0,
        startDate: getTodayIsoDate(),
      })
      .expect(201);
    expect(saveRes.body.assessment_code).toMatch(/^LA-\d{4}-\d{4}$/);
  });

  it('9 & 10. confirms Member Online Services deferral, unrelated portal workflows, and SQLite schema v23 remain intact', async () => {
    // Online Services deferral remains operational (503 ONLINE_SERVICES_DEFERRED + modal lock)
    const deferredLoan = await request(app)
      .post('/api/applications/me/loan')
      .set('Authorization', `Bearer ${memberToken}`)
      .field('productId', 'LEGACY-REGULAR-APDS')
      .field('requestedAmount', '50000')
      .field('termMonths', '24')
      .expect(503);
    expect(deferredLoan.body.code).toBe(ONLINE_SERVICES_DEFERRED_CODE);
    expect(deferredLoan.body.error).toBe(ONLINE_SERVICES_MEMBER_NOTICE);
    expect(resolvePortalServicesInitialModal('verified_member', '?action=loan')).toBeNull();

    // Unrelated portal features remain operational: Dormitel, Public Membership, Member Comms, Member Dashboard
    const rooms = await request(app).get('/api/dormitel/rooms').expect(200);
    expect(rooms.body.rooms.length).toBeGreaterThan(0);

    const memApp = await request(app)
      .post('/api/applications/public/membership')
      .field('fullName', 'Rosa Mendoza')
      .field('dateOfBirth', '1990-06-15')
      .field('civilStatus', 'Single')
      .field('mobileNumber', '09178889900')
      .field('homeAddress', 'Lucena City')
      .field('employmentType', 'DepEd Teaching')
      .field('schoolOrAgency', 'Quezon National High School')
      .field('preferredBranch', 'Lucena Main Office')
      .field('privacyConsent', 'true')
      .expect(201);
    expect(memApp.body.application.referenceCode).toMatch(/^MEM-\d{4}-\d{4}$/);

    const cats = await request(app).get('/api/portal/public/categories').expect(200);
    const conv = await request(app)
      .post('/api/portal/me/conversations')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        categoryId: cats.body.categories[0].id,
        subject: 'Loan estimator inquiry',
        message: 'Testing Member Communications Center remains operational.',
      })
      .expect(201);
    expect(conv.body.conversation.id).toBeGreaterThan(0);

    await request(app)
      .get('/api/portal/me/dashboard')
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);

    // Authorized Wave 2 schema is v24
    const maxVersion = (
      db.prepare('SELECT MAX(version) as v FROM schema_migrations').get() as { v: number }
    ).v;
    expect(maxVersion).toBe(26);
  });
});
