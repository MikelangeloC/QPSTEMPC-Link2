import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  calculateLoanAssessment,
  getProductRateForTerm,
  getTodayIsoDate,
  selectDefaultTermForProduct,
} from '../src/lib/loanCalculatorEngine.ts';
import {
  ONLINE_SERVICES_DEFERRED_CODE,
  ONLINE_SERVICES_INTERNAL_STATUS,
  ONLINE_SERVICES_MEMBER_NOTICE,
  ONLINE_SERVICES_TRANSACTIONS_DEFERRED,
  resolvePortalServicesInitialModal,
} from '../src/lib/onlineServicesStatus.ts';
import { createApp } from '../src/server/app.ts';
import { getConfig, type AppConfig } from '../src/server/config.ts';
import { openDatabase, type AppDb } from '../src/server/db/connection.ts';
import { runMigrationsAndSeed } from '../src/server/db/migrations.ts';

async function registerMember(
  app: ReturnType<typeof createApp>,
  adminToken: string,
  info: {
    fullName: string;
    mobileNumber: string;
    email: string;
    membershipNumber: string;
    employeeNumber: string;
    branchOrOffice: string;
    verifyMembership?: boolean;
  }
): Promise<{ id: number; token: string }> {
  const reg = await request(app)
    .post('/api/portal/auth/register')
    .send({
      fullName: info.fullName,
      mobileNumber: info.mobileNumber,
      email: info.email,
      password: 'MemberPass!2026',
      confirmPassword: 'MemberPass!2026',
      acceptTerms: true,
      acceptPrivacy: true,
    })
    .expect(201);

  const token = reg.body.token as string;
  const memberId = Number(reg.body.member.id);
  const sandboxCode = reg.body.otpChallenge?.sandboxVerificationCode;

  if (sandboxCode) {
    await request(app)
      .post('/api/portal/auth/otp/verify')
      .set('Authorization', `Bearer ${token}`)
      .send({ code: sandboxCode })
      .expect(200);
  }

  if (info.verifyMembership !== false) {
    await request(app)
      .post('/api/portal/me/membership-verification')
      .set('Authorization', `Bearer ${token}`)
      .send({
        membershipNumber: info.membershipNumber,
        employeeNumber: info.employeeNumber,
        dateOfBirth: '1990-05-15',
        branchOrOffice: info.branchOrOffice,
        occupationOrAgency: 'DepEd Quezon',
        address: 'Lucena City, Quezon',
      })
      .expect(200);

    await request(app)
      .post(`/api/internal/portal-admin/members/${memberId}/verify`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'approve', notes: 'Verified in deferral regression setup' })
      .expect(200);
  }

  return { id: memberId, token };
}

describe('WP-2 Member Online Services Deferral — End-to-End Security, Continuity & Regression Suite', () => {
  let tmpDir: string;
  let db: AppDb;
  let config: AppConfig;
  let app: ReturnType<typeof createApp>;

  let adminToken: string;
  let loansStaffToken: string;
  let collectionStaffToken: string;
  let hrcStaffToken: string;

  let verifiedBorrower: { id: number; token: string };
  let verifiedComaker1: { id: number; token: string };
  let verifiedComaker2: { id: number; token: string };
  let unverifiedMember: { id: number; token: string };

  let seededLoanId: number;
  let seededLoanComakerPendingRowId: number;
  let seededLoanAttachmentId: number;
  let seededWithdrawalId: number;
  let seededSukliId: number;
  let seededSukliConvId: number;

  const samplePdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF');

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qpstempc-online-deferral-'));
    config = getConfig({
      databasePath: path.join(tmpDir, 'deferral.sqlite'),
      storageRoot: path.join(tmpDir, 'uploads'),
      backupDir: path.join(tmpDir, 'backups'),
      nodeEnv: 'test',
    });
    db = openDatabase(config.databasePath);
    runMigrationsAndSeed(db);
    app = createApp(db, config);

    const boot = await request(app)
      .post('/api/auth/bootstrap')
      .send({
        fullName: 'Deferral SysAdmin',
        email: 'deferral.admin@qpstempc.org',
        employeeCode: 'EMP-9101',
        password: 'StrongAdminPass!2026',
      })
      .expect(201);
    adminToken = boot.body.token;

    const rolesRes = await request(app)
      .get('/api/admin/roles')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const roleMap = new Map<string, number>(
      rolesRes.body.roles.map((r: { code: string; id: number }) => [r.code, r.id])
    );

    const deptsRes = await request(app)
      .get('/api/org/departments')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const deptMap = new Map<string, number>(
      deptsRes.body.departments.map((d: { code: string; id: number }) => [d.code, d.id])
    );

    const createStaff = async (code: string, name: string, email: string, deptCode: string) => {
      await request(app)
        .post('/api/admin/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          employeeCode: code,
          fullName: name,
          email,
          initialPassword: 'StaffPassword!2026',
          roleId: roleMap.get('employee'),
          primaryDepartmentId: deptMap.get(deptCode),
          mustChangePassword: false,
        })
        .expect(201);
      const login = await request(app)
        .post('/api/auth/login')
        .send({ email, password: 'StaffPassword!2026' })
        .expect(200);
      return login.body.token as string;
    };

    loansStaffToken = await createStaff('EMP-9102', 'Lina Loans', 'lina.deferral@qpstempc.org', 'LON');
    collectionStaffToken = await createStaff(
      'EMP-9103',
      'Carlo Collection',
      'carlo.deferral@qpstempc.org',
      'COL'
    );
    hrcStaffToken = await createStaff('EMP-9104', 'Hana HR', 'hana.deferral@qpstempc.org', 'HRC');

    verifiedBorrower = await registerMember(app, adminToken, {
      fullName: 'Maria Clara Santos',
      mobileNumber: '09172220001',
      email: 'maria.deferral@deped.gov.ph',
      membershipNumber: 'QPS-20001',
      employeeNumber: '4600001',
      branchOrOffice: 'Lucena Main Office',
    });
    verifiedComaker1 = await registerMember(app, adminToken, {
      fullName: 'Jose Rizalino Reyes',
      mobileNumber: '09172220002',
      email: 'jose.deferral@deped.gov.ph',
      membershipNumber: 'QPS-20002',
      employeeNumber: '4600002',
      branchOrOffice: 'Tayabas',
    });
    verifiedComaker2 = await registerMember(app, adminToken, {
      fullName: 'Teresa Magbanua Cruz',
      mobileNumber: '09172220003',
      email: 'teresa.deferral@deped.gov.ph',
      membershipNumber: 'QPS-20003',
      employeeNumber: '4600003',
      branchOrOffice: 'Sariaya',
    });
    unverifiedMember = await registerMember(app, adminToken, {
      fullName: 'Unverified Contact Member',
      mobileNumber: '09172220004',
      email: 'unverified.deferral@deped.gov.ph',
      membershipNumber: '',
      employeeNumber: '',
      branchOrOffice: 'Lucena Main Office',
      verifyMembership: false,
    });

    // Seed pre-existing historical records (simulating pre-deferral data preserved in SQLite)
    const lonDeptId = deptMap.get('LON')!;
    const colDeptId = deptMap.get('COL')!;
    const colCat = db
      .prepare(`SELECT id FROM portal_inquiry_categories WHERE slug = 'collection' LIMIT 1`)
      .get() as { id: number };

    // 1. Existing Loan Application (1/2 co-makers approved, 1 pending, plus real attachment + internal note)
    const loanIns = db
      .prepare(
        `INSERT INTO member_service_applications
         (reference_code, service_type, member_id, department_id, product_id, product_name,
          requested_amount, term_months, payout_method, payout_details, payload_json,
          required_comaker_count, approved_comaker_count, status, member_notes, staff_remarks, internal_notes)
         VALUES ('LON-2026-9001', 'loan', ?, ?, 'apds-regular', 'Regular Loan (APDS)',
                 50000, 24, 'Bank Transfer (LandBank / BDO / BPI)', 'LandBank Lucena', '{"purpose":"Pre-existing synthetic loan"}',
                 2, 1, 'awaiting_comakers', 'Submitted prior to deferral', 'Awaiting verification', 'CONFIDENTIAL_STAFF_INTERNAL_NOTE_42')`
      )
      .run(verifiedBorrower.id, lonDeptId);
    seededLoanId = Number(loanIns.lastInsertRowid);

    db.prepare(
      `INSERT INTO loan_application_comakers (application_id, slot_number, comaker_member_id, status, consent_accepted, decided_at)
       VALUES (?, 1, ?, 'approved', 1, datetime('now'))`
    ).run(seededLoanId, verifiedComaker2.id);

    const pendingCmIns = db
      .prepare(
        `INSERT INTO loan_application_comakers (application_id, slot_number, comaker_member_id, status)
         VALUES (?, 2, ?, 'pending')`
      )
      .run(seededLoanId, verifiedComaker1.id);
    seededLoanComakerPendingRowId = Number(pendingCmIns.lastInsertRowid);

    db.prepare(
      `INSERT INTO application_status_history
       (application_kind, application_id, visibility, actor_type, actor_name, action, to_status, notes)
       VALUES ('service', ?, 'public', 'member', 'Maria Clara Santos', 'submitted', 'awaiting_comakers', 'Pre-deferral submission'),
              ('service', ?, 'internal', 'staff', 'Lina Loans', 'internal_note', 'awaiting_comakers', 'SECRET_INTERNAL_HISTORY_99')`
    ).run(seededLoanId, seededLoanId);

    const appsDir = path.join(config.storageRoot, 'applications');
    fs.mkdirSync(appsDir, { recursive: true });
    const storedPdfName = `service_${seededLoanId}_existing_payslip.pdf`;
    fs.writeFileSync(path.join(appsDir, storedPdfName), samplePdf);
    const attIns = db
      .prepare(
        `INSERT INTO application_attachments
         (application_kind, application_id, document_label, uploaded_by_type, uploaded_by_id,
          original_filename, stored_filename, mime_type, file_size)
         VALUES ('service', ?, 'Latest Payslip', 'member', ?, 'payslip-2026.pdf', ?, 'application/pdf', ?)`
      )
      .run(seededLoanId, verifiedBorrower.id, storedPdfName, samplePdf.length);
    seededLoanAttachmentId = Number(attIns.lastInsertRowid);

    // 2. Existing Savings Withdrawal Application
    const wdlIns = db
      .prepare(
        `INSERT INTO member_service_applications
         (reference_code, service_type, member_id, department_id, product_name,
          requested_amount, payout_method, payout_details, payload_json, status, member_notes)
         VALUES ('WDL-2026-9001', 'savings_withdrawal', ?, ?, 'Savings Deposit',
                 7500, 'GCash / Maya', 'GCash 09172220001', '{"withdrawalSource":"Savings Deposit"}', 'submitted', 'Pre-existing withdrawal')`
      )
      .run(verifiedBorrower.id, colDeptId);
    seededWithdrawalId = Number(wdlIns.lastInsertRowid);

    // 3. Existing Sukli Refund Application with linked conversation
    const convIns = db
      .prepare(
        `INSERT INTO member_conversations
         (conversation_code, member_id, category_id, subcategory_slug, subcategory_name, intake_data_json, subject, assigned_department_id, status, priority, last_member_read_at)
         VALUES ('CONV-2026-9001', ?, ?, 'excess-payment-refund', 'Sukli Refund (SKL-2026-9001)', '{}', 'Sukli Refund · Pre-Existing', ?, 'new', 'medium', datetime('now'))`
      )
      .run(verifiedBorrower.id, colCat.id, colDeptId);
    seededSukliConvId = Number(convIns.lastInsertRowid);

    const sukliIns = db
      .prepare(
        `INSERT INTO member_service_applications
         (reference_code, service_type, member_id, department_id, linked_conversation_id, product_name,
          requested_amount, payout_method, payout_details, payload_json, status, member_notes)
         VALUES ('SKL-2026-9001', 'sukli_refund', ?, ?, ?, 'Sukli · October 2026 Payroll',
                 1850, 'GCash / Maya', 'GCash 09172220001', '{"payrollPeriod":"October 2026 Payroll"}', 'submitted', 'Pre-existing sukli')`
      )
      .run(verifiedBorrower.id, colDeptId, seededSukliConvId);
    seededSukliId = Number(sukliIns.lastInsertRowid);
  });

  afterAll(() => {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  // =========================================================================
  // SECTION A (A1–A6): Frontend Deferral, Deep-Link & Copy Neutrality Guards
  // =========================================================================
  it('Section A (A1–A6): locks member-facing UI launchers, deep links, and neutral wording without vendor disclosure', () => {
    expect(ONLINE_SERVICES_TRANSACTIONS_DEFERRED).toBe(true);
    expect(ONLINE_SERVICES_INTERNAL_STATUS).toBe('Deferred — Pending BMS Integration Capability');
    expect(ONLINE_SERVICES_DEFERRED_CODE).toBe('ONLINE_SERVICES_DEFERRED');

    // Exact required neutral wording — ZERO disclosure of BMS or vendor details
    expect(ONLINE_SERVICES_MEMBER_NOTICE).toBe(
      'Online Services transactions are temporarily unavailable while system integration is being prepared. Existing transaction records remain preserved. For assistance, please contact QPSTEMPC through Member Communications.'
    );
    expect(ONLINE_SERVICES_MEMBER_NOTICE).not.toMatch(/\bBMS\b/i);
    expect(ONLINE_SERVICES_MEMBER_NOTICE).not.toMatch(/vendor/i);

    // Query-string deep links (?action=loan|withdrawal|sukli) must never open modals when deferred
    expect(resolvePortalServicesInitialModal('verified_member', '?action=loan')).toBeNull();
    expect(
      resolvePortalServicesInitialModal('verified_member', '?action=loan&productId=apds-regular&amount=50000&term=24')
    ).toBeNull();
    expect(resolvePortalServicesInitialModal('verified_member', '?action=withdrawal')).toBeNull();
    expect(resolvePortalServicesInitialModal('verified_member', '?action=sukli')).toBeNull();

    // Reversibility check: when deferred=false, resolver restores modal parsing for verified members only
    expect(resolvePortalServicesInitialModal('verified_member', '?action=loan', false)).toBe('loan');
    expect(resolvePortalServicesInitialModal('contact_verified', '?action=loan', false)).toBeNull();

    // Verify frontend source files enforce deferral gates and contain no member-facing BMS disclosure
    const servicesHubSrc = fs.readFileSync(
      path.resolve('src/pages/portal/PortalServicesHubPage.tsx'),
      'utf8'
    );
    const workspaceSrc = fs.readFileSync(
      path.resolve('src/pages/portal/PortalWorkspacePages.tsx'),
      'utf8'
    );
    const shellSrc = fs.readFileSync(path.resolve('src/components/portal/MemberShell.tsx'), 'utf8');

    expect(servicesHubSrc).toContain('ONLINE_SERVICES_MEMBER_NOTICE');
    expect(servicesHubSrc).toContain('!ONLINE_SERVICES_TRANSACTIONS_DEFERRED && activeModal === \'loan\'');
    expect(servicesHubSrc).toContain('!ONLINE_SERVICES_TRANSACTIONS_DEFERRED && activeModal === \'withdrawal\'');
    expect(servicesHubSrc).toContain('!ONLINE_SERVICES_TRANSACTIONS_DEFERRED && activeModal === \'sukli\'');
    expect(servicesHubSrc).toContain('!ONLINE_SERVICES_TRANSACTIONS_DEFERRED && decideTarget');
    expect(servicesHubSrc).toContain('!ONLINE_SERVICES_TRANSACTIONS_DEFERRED && replaceTarget');
    expect(servicesHubSrc).toContain('disabled={ONLINE_SERVICES_TRANSACTIONS_DEFERRED || !isVerified}');
    expect(servicesHubSrc).not.toMatch(/\bBMS\b/);

    expect(workspaceSrc).toContain('ONLINE_SERVICES_MEMBER_NOTICE');
    expect(workspaceSrc).toContain('!ONLINE_SERVICES_TRANSACTIONS_DEFERRED && (data.metrics.pendingComakerCount ?? 0) > 0');
    expect(workspaceSrc).toContain('const txDisabled = ONLINE_SERVICES_TRANSACTIONS_DEFERRED || !isVerified;');
    expect(workspaceSrc).not.toMatch(/\bBMS\b/);

    expect(shellSrc).toContain('ONLINE_SERVICES_TRANSACTIONS_DEFERRED');
    expect(shellSrc).not.toMatch(/\bBMS\b/);
  });

  // =========================================================================
  // SECTION B (B7–B12): Server-Side Enforcement & Direct API / Upload Blocking
  // =========================================================================
  it('Section B (B7–B12): blocks all direct member transaction API calls and multipart uploads with 503 ONLINE_SERVICES_DEFERRED while preserving 401/403 auth gates', async () => {
    // 1. Auth & verification gates remain intact BEFORE deferral response
    await request(app).post('/api/applications/me/loan').send({}).expect(401);
    await request(app).post('/api/applications/me/withdrawal').send({}).expect(401);
    await request(app).post('/api/applications/me/sukli').send({}).expect(401);
    await request(app)
      .post(`/api/applications/me/comaker-requests/${seededLoanComakerPendingRowId}/decide`)
      .send({ decision: 'approved', consentAccepted: true })
      .expect(401);
    await request(app)
      .post(`/api/applications/me/${seededLoanId}/comakers/${seededLoanComakerPendingRowId}/replace`)
      .send({ newComakerMemberId: verifiedComaker2.id })
      .expect(401);
    await request(app).post(`/api/applications/me/${seededLoanId}/cancel`).send({}).expect(401);

    // Unverified contact-only member still gets 403 MEMBERSHIP_VERIFICATION_REQUIRED
    await request(app)
      .post('/api/applications/me/loan')
      .set('Authorization', `Bearer ${unverifiedMember.token}`)
      .send({ productId: 'apds-regular', requestedAmount: 10000 })
      .expect(403);

    const beforeApps = (db.prepare('SELECT COUNT(*) as c FROM member_service_applications').get() as { c: number }).c;
    const beforeAtts = (db.prepare('SELECT COUNT(*) as c FROM application_attachments').get() as { c: number }).c;
    const beforeHist = (db.prepare('SELECT COUNT(*) as c FROM application_status_history').get() as { c: number }).c;
    const beforeConvs = (db.prepare('SELECT COUNT(*) as c FROM member_conversations').get() as { c: number }).c;
    const beforeFiles = fs.readdirSync(path.join(config.storageRoot, 'applications')).length;
    const tmpDirPath = path.join(config.storageRoot, '_tmp_apps');
    const beforeTmpFiles = fs.existsSync(tmpDirPath) ? fs.readdirSync(tmpDirPath).length : 0;

    // 2. Direct Loan Application POST (multipart + PDF attachment) -> 503 ONLINE_SERVICES_DEFERRED
    const loanAttempt = await request(app)
      .post('/api/applications/me/loan')
      .set('Authorization', `Bearer ${verifiedBorrower.token}`)
      .field('productId', 'apds-regular')
      .field('requestedAmount', '50000')
      .field('termMonths', '24')
      .field('purpose', 'Bypass attempt')
      .field('payoutMethod', 'Cash Pickup')
      .field('comakerMemberIds', JSON.stringify([verifiedComaker1.id, verifiedComaker2.id]))
      .attach('files', samplePdf, 'attempt-loan.pdf')
      .expect(503);
    expect(loanAttempt.body.code).toBe(ONLINE_SERVICES_DEFERRED_CODE);
    expect(loanAttempt.body.deferred).toBe(true);
    expect(loanAttempt.body.transactionType).toBe('loan_application');
    expect(loanAttempt.body.error).toBe(ONLINE_SERVICES_MEMBER_NOTICE);
    expect(JSON.stringify(loanAttempt.body)).not.toMatch(/\bBMS\b/i);

    // 3. Direct Savings Withdrawal POST (multipart + PDF) -> 503 ONLINE_SERVICES_DEFERRED
    const wdlAttempt = await request(app)
      .post('/api/applications/me/withdrawal')
      .set('Authorization', `Bearer ${verifiedBorrower.token}`)
      .field('withdrawalSource', 'Savings Deposit')
      .field('requestedAmount', '5000')
      .field('payoutMethod', 'GCash / Maya')
      .attach('files', samplePdf, 'attempt-wdl.pdf')
      .expect(503);
    expect(wdlAttempt.body.code).toBe(ONLINE_SERVICES_DEFERRED_CODE);
    expect(wdlAttempt.body.transactionType).toBe('savings_withdrawal');
    expect(JSON.stringify(wdlAttempt.body)).not.toMatch(/\bBMS\b/i);

    // 4. Direct Sukli Refund POST (multipart + PDF) -> 503 ONLINE_SERVICES_DEFERRED
    const sukliAttempt = await request(app)
      .post('/api/applications/me/sukli')
      .set('Authorization', `Bearer ${verifiedBorrower.token}`)
      .field('payrollPeriod', 'November 2026 Payroll')
      .field('estimatedAmount', '1200')
      .field('employeeNumber', '4600001')
      .field('payoutMethod', 'GCash / Maya')
      .attach('files', samplePdf, 'attempt-sukli.pdf')
      .expect(503);
    expect(sukliAttempt.body.code).toBe(ONLINE_SERVICES_DEFERRED_CODE);
    expect(sukliAttempt.body.transactionType).toBe('sukli_refund');
    expect(JSON.stringify(sukliAttempt.body)).not.toMatch(/\bBMS\b/i);

    // 5. Direct Co-Maker Approve & Decline POST -> 503 ONLINE_SERVICES_DEFERRED
    const cmApproveAttempt = await request(app)
      .post(`/api/applications/me/comaker-requests/${seededLoanComakerPendingRowId}/decide`)
      .set('Authorization', `Bearer ${verifiedComaker1.token}`)
      .send({ decision: 'approved', consentAccepted: true, note: 'Bypass approve' })
      .expect(503);
    expect(cmApproveAttempt.body.code).toBe(ONLINE_SERVICES_DEFERRED_CODE);
    expect(cmApproveAttempt.body.transactionType).toBe('comaker_decision');

    const cmDeclineAttempt = await request(app)
      .post(`/api/applications/me/comaker-requests/${seededLoanComakerPendingRowId}/decide`)
      .set('Authorization', `Bearer ${verifiedComaker1.token}`)
      .send({ decision: 'declined', note: 'Bypass decline' })
      .expect(503);
    expect(cmDeclineAttempt.body.code).toBe(ONLINE_SERVICES_DEFERRED_CODE);

    // 6. Direct Co-Maker Replace POST -> 503 ONLINE_SERVICES_DEFERRED
    const cmReplaceAttempt = await request(app)
      .post(`/api/applications/me/${seededLoanId}/comakers/${seededLoanComakerPendingRowId}/replace`)
      .set('Authorization', `Bearer ${verifiedBorrower.token}`)
      .send({ newComakerMemberId: verifiedComaker2.id })
      .expect(503);
    expect(cmReplaceAttempt.body.code).toBe(ONLINE_SERVICES_DEFERRED_CODE);
    expect(cmReplaceAttempt.body.transactionType).toBe('comaker_replacement');

    // 7. Direct Member Cancel POST -> 503 ONLINE_SERVICES_DEFERRED
    const cancelAttempt = await request(app)
      .post(`/api/applications/me/${seededLoanId}/cancel`)
      .set('Authorization', `Bearer ${verifiedBorrower.token}`)
      .send({})
      .expect(503);
    expect(cancelAttempt.body.code).toBe(ONLINE_SERVICES_DEFERRED_CODE);
    expect(cancelAttempt.body.transactionType).toBe('application_cancel');

    // 8. Direct Co-Maker Lookup GET -> 503 ONLINE_SERVICES_DEFERRED
    const lookupAttempt = await request(app)
      .get('/api/applications/me/comaker-lookup?q=Jose')
      .set('Authorization', `Bearer ${verifiedBorrower.token}`)
      .expect(503);
    expect(lookupAttempt.body.code).toBe(ONLINE_SERVICES_DEFERRED_CODE);
    expect(lookupAttempt.body.transactionType).toBe('comaker_lookup');

    // Verify ZERO DB writes and ZERO persisted or orphan uploaded files
    expect((db.prepare('SELECT COUNT(*) as c FROM member_service_applications').get() as { c: number }).c).toBe(beforeApps);
    expect((db.prepare('SELECT COUNT(*) as c FROM application_attachments').get() as { c: number }).c).toBe(beforeAtts);
    expect((db.prepare('SELECT COUNT(*) as c FROM application_status_history').get() as { c: number }).c).toBe(beforeHist);
    expect((db.prepare('SELECT COUNT(*) as c FROM member_conversations').get() as { c: number }).c).toBe(beforeConvs);
    expect(fs.readdirSync(path.join(config.storageRoot, 'applications')).length).toBe(beforeFiles);
    expect(fs.existsSync(tmpDirPath) ? fs.readdirSync(tmpDirPath).length : 0).toBe(beforeTmpFiles);
  });

  // =========================================================================
  // SECTION C (C13–C18): Existing Transaction & Read-Only Member Continuity
  // =========================================================================
  it('Section C (C13–C18): preserves read-only member access to existing loan, withdrawal, sukli, co-maker history, and attachments while hiding staff internal notes', async () => {
    // Catalog reports deferred status & exact member notice
    const cat = await request(app)
      .get('/api/applications/me/catalog')
      .set('Authorization', `Bearer ${verifiedBorrower.token}`)
      .expect(200);
    expect(cat.body.onlineServicesDeferred).toBe(true);
    expect(cat.body.onlineServicesNotice).toBe(ONLINE_SERVICES_MEMBER_NOTICE);

    // Existing applications list (Loan + Withdrawal + Sukli all preserved)
    const list = await request(app)
      .get('/api/applications/me')
      .set('Authorization', `Bearer ${verifiedBorrower.token}`)
      .expect(200);
    expect(list.body.applications.length).toBe(3);
    const refs = list.body.applications.map((a: { referenceCode: string }) => a.referenceCode);
    expect(refs).toEqual(expect.arrayContaining(['LON-2026-9001', 'WDL-2026-9001', 'SKL-2026-9001']));

    // Existing Loan detail, timeline, attachments, and strict internal-notes privacy
    const detail = await request(app)
      .get(`/api/applications/me/${seededLoanId}`)
      .set('Authorization', `Bearer ${verifiedBorrower.token}`)
      .expect(200);
    expect(detail.body.application.referenceCode).toBe('LON-2026-9001');
    expect(detail.body.application.status).toBe('awaiting_comakers');
    expect(detail.body.application.comakers.length).toBe(2);
    expect(detail.body.attachments.length).toBe(1);
    expect(JSON.stringify(detail.body)).not.toContain('CONFIDENTIAL_STAFF_INTERNAL_NOTE_42');
    expect(JSON.stringify(detail.body)).not.toContain('SECRET_INTERNAL_HISTORY_99');

    // Cross-member isolation preserved (other member cannot view borrower's application)
    await request(app)
      .get(`/api/applications/me/${seededLoanId}`)
      .set('Authorization', `Bearer ${verifiedComaker1.token}`)
      .expect(404);

    // Nominated co-maker can still view preserved co-maker record in read-only inbox
    const cmInbox = await request(app)
      .get('/api/applications/me/comaker-requests')
      .set('Authorization', `Bearer ${verifiedComaker1.token}`)
      .expect(200);
    expect(cmInbox.body.requests.length).toBe(1);
    expect(cmInbox.body.requests[0].referenceCode).toBe('LON-2026-9001');
    expect(cmInbox.body.requests[0].comakerStatus).toBe('pending');

    // Existing attachment download works for owner and stays blocked for other members
    const download = await request(app)
      .get(`/api/applications/me/attachments/${seededLoanAttachmentId}`)
      .set('Authorization', `Bearer ${verifiedBorrower.token}`)
      .expect(200);
    expect(download.headers['content-type']).toContain('application/pdf');

    await request(app)
      .get(`/api/applications/me/attachments/${seededLoanAttachmentId}`)
      .set('Authorization', `Bearer ${verifiedComaker1.token}`)
      .expect(404);
  });

  // =========================================================================
  // SECTION D (D19–D23): Staff Processing & Departmental Isolation Preserved
  // =========================================================================
  it('Section D (D19–D23): preserves staff review, co-maker gate, remittance dispatch, and departmental isolation', async () => {
    // Staff overview works
    const overview = await request(app)
      .get('/api/applications/staff/overview')
      .set('Authorization', `Bearer ${loansStaffToken}`)
      .expect(200);
    expect(overview.body.counts.loansAwaitingComakers).toBeGreaterThanOrEqual(1);

    // Departmental isolation remains intact
    await request(app)
      .get(`/api/applications/staff/service/${seededWithdrawalId}`)
      .set('Authorization', `Bearer ${loansStaffToken}`)
      .expect(403);
    await request(app)
      .get(`/api/applications/staff/service/${seededLoanId}`)
      .set('Authorization', `Bearer ${collectionStaffToken}`)
      .expect(403);
    await request(app)
      .get('/api/applications/staff/service')
      .set('Authorization', `Bearer ${hrcStaffToken}`)
      .expect(403);

    // Loans staff can inspect existing loan & attachment, and co-maker approval gate still blocks premature approval
    await request(app)
      .get(`/api/applications/staff/service/${seededLoanId}`)
      .set('Authorization', `Bearer ${loansStaffToken}`)
      .expect(200);
    await request(app)
      .get(`/api/applications/staff/attachments/${seededLoanAttachmentId}`)
      .set('Authorization', `Bearer ${loansStaffToken}`)
      .expect(200);
    const premature = await request(app)
      .patch(`/api/applications/staff/service/${seededLoanId}`)
      .set('Authorization', `Bearer ${loansStaffToken}`)
      .send({ status: 'approved', staffRemarks: 'Testing co-maker gate' })
      .expect(409);
    expect(premature.body.code).toBe('COMAKERS_INCOMPLETE');

    // Collection staff can review and approve existing withdrawal
    await request(app)
      .patch(`/api/applications/staff/service/${seededWithdrawalId}`)
      .set('Authorization', `Bearer ${collectionStaffToken}`)
      .send({ status: 'under_review', staffRemarks: 'Verifying existing savings balance' })
      .expect(200);

    // Collection staff can dispatch remittance on existing Sukli application and sync to linked conversation
    const dispatch = await request(app)
      .post(`/api/applications/staff/service/${seededSukliId}/dispatch-remittance`)
      .set('Authorization', `Bearer ${collectionStaffToken}`)
      .send({
        voucherNumber: 'CV-2026-901',
        grossAmount: 1850,
        transactionFee: 15,
        referenceNumber: 'GCASH-990123',
        recipientName: 'Maria Clara Santos',
        senderName: 'QPSTEMPC Collection',
        remittanceChannel: 'GCash / Maya',
        notes: 'Existing pre-deferral Sukli released.',
      })
      .expect(201);
    expect(dispatch.body.released).toBe(true);
    expect(dispatch.body.conversationId).toBe(seededSukliConvId);
  });

  // =========================================================================
  // SECTION E (E24–E28): Preserved Non-Deferred Portal & Internal Workflows
  // =========================================================================
  it('Section E (E24–E28): preserves Loan Calculator, Public Loan Estimator, Public Membership, Dormitel, Member Communications, and Account/Profile', async () => {
    // 1. Internal Loan Calculator (/api/loans/config + /api/loans/assessments)
    const calcCfg = await request(app)
      .get('/api/loans/config')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(calcCfg.body.config.products.length).toBeGreaterThan(0);

    const saveAssess = await request(app)
      .post('/api/loans/assessments')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        memberId: verifiedBorrower.id,
        memberName: 'Maria Clara Santos',
        membershipNumber: 'QP-2021-1001',
        branchOrOffice: 'Lucena Main Office',
        borrowerAge: 36,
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
    expect(saveAssess.body.assessment_code).toMatch(/^LA-\d{4}-\d{4}$/);

    // 2. Public Member Loan Estimator (/api/portal/public/loan-config + client engine)
    const estCfg = await request(app).get('/api/portal/public/loan-config').expect(200);
    const loanConfig = estCfg.body.config;
    expect(loanConfig.products.length).toBeGreaterThan(0);
    const apdsProduct = loanConfig.products.find((p: { isApds?: boolean }) => p.isApds);
    expect(apdsProduct).toBeTruthy();
    const estTerm = selectDefaultTermForProduct(apdsProduct, 35, 'Member', 100000);
    const estRate = getProductRateForTerm(apdsProduct, estTerm, 100000, 20000);
    const estResult = calculateLoanAssessment(
      {
        memberName: 'Public Visitor',
        borrowerAge: 35,
        borrowerCategory: 'Member',
        productId: apdsProduct.productId,
        grossAmount: 100000,
        termMonths: estTerm,
        annualInterestRatePercent: estRate,
        monthlyNetPay: 25000,
        existingShareCapital: 20000,
        outstandingLoanBalance: 0,
        startDate: getTodayIsoDate(),
      },
      loanConfig
    );
    expect(estResult.totalMonthlyPayment).toBeGreaterThan(0);
    expect(estResult.netProceeds).toBeGreaterThan(0);

    // 3. Public Membership Application & Status Tracker (NOT deferred)
    const memApply = await request(app)
      .post('/api/applications/public/membership')
      .field('fullName', 'Lourdes Aquino')
      .field('dateOfBirth', '1991-04-12')
      .field('civilStatus', 'Single')
      .field('mobileNumber', '09184445566')
      .field('homeAddress', 'Brgy. Isabang, Lucena City')
      .field('employmentType', 'DepEd Teaching')
      .field('schoolOrAgency', 'Lucena East Elementary School')
      .field('preferredBranch', 'Lucena Main Office')
      .field('privacyConsent', 'true')
      .expect(201);
    expect(memApply.body.application.referenceCode).toMatch(/^MEM-\d{4}-\d{4}$/);

    await request(app)
      .post('/api/applications/public/membership/track')
      .send({ referenceCode: memApply.body.application.referenceCode, verification: '5566' })
      .expect(200);

    // 4. Dormitel public room catalog (NOT deferred)
    const rooms = await request(app).get('/api/dormitel/rooms').expect(200);
    expect(rooms.body.rooms.length).toBeGreaterThan(0);

    // 5. Member Communications Center (start new conversation & send message)
    const cats = await request(app).get('/api/portal/public/categories').expect(200);
    const generalCat = cats.body.categories[0];
    const convCreate = await request(app)
      .post('/api/portal/me/conversations')
      .set('Authorization', `Bearer ${verifiedBorrower.token}`)
      .send({
        categoryId: generalCat.id,
        subject: 'Assistance inquiry via Member Communications',
        message: 'Hello QPSTEMPC, requesting assistance regarding loan options.',
      })
      .expect(201);
    expect(convCreate.body.conversation.id).toBeGreaterThan(0);

    // 6. Member Dashboard, Profile, and Notifications
    await request(app)
      .get('/api/portal/me/dashboard')
      .set('Authorization', `Bearer ${verifiedBorrower.token}`)
      .expect(200);
    await request(app)
      .get('/api/portal/me/notifications')
      .set('Authorization', `Bearer ${verifiedBorrower.token}`)
      .expect(200);
  });

  // =========================================================================
  // SECTION F (F29–F32): Authorized Schema v24, Record Immutability & Zero BMS Transmission
  // =========================================================================
  it('Section F (F29–F32): confirms authorized SQLite schema v24, existing loan state intact, and zero BMS transmission exists', () => {
    // Authorized Wave 2 schema v24
    const maxVersion = (
      db.prepare('SELECT MAX(version) as v FROM schema_migrations').get() as { v: number }
    ).v;
    expect(maxVersion).toBe(25);

    // Existing loan and pending co-maker row remain untouched after all blocked member bypass attempts
    const loanRow = db
      .prepare('SELECT status, approved_comaker_count FROM member_service_applications WHERE id = ?')
      .get(seededLoanId) as { status: string; approved_comaker_count: number };
    expect(loanRow.status).toBe('awaiting_comakers');
    expect(loanRow.approved_comaker_count).toBe(1);

    const cmRow = db
      .prepare('SELECT status FROM loan_application_comakers WHERE id = ?')
      .get(seededLoanComakerPendingRowId) as { status: string };
    expect(cmRow.status).toBe('pending');
    // Confirm PortalLoanEstimatorPage deep-link target remains safely blocked when deferred
    const estimatorSrc = fs.readFileSync(
      path.resolve('src/pages/portal/PortalLoanEstimatorPage.tsx'),
      'utf8'
    );
    expect(estimatorSrc).toContain('/portal/services?');
    expect(resolvePortalServicesInitialModal('verified_member', '?action=loan')).toBeNull();

    // Confirm zero outbound BMS forwarding/integration code added to serviceApplications.ts
    const svcSrc = fs.readFileSync(
      path.resolve('src/server/routes/serviceApplications.ts'),
      'utf8'
    );
    expect(svcSrc).not.toMatch(/https?:\/\/.*bms/i);
    expect(svcSrc).not.toMatch(/fetch\s*\(/);
  });
});
