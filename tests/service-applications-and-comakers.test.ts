import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/server/app.ts';
import { getConfig, type AppConfig } from '../src/server/config.ts';
import { openDatabase, type AppDb } from '../src/server/db/connection.ts';
import { runMigrationsAndSeed } from '../src/server/db/migrations.ts';

async function registerAndVerifyMember(
  app: ReturnType<typeof createApp>,
  adminToken: string,
  info: {
    fullName: string;
    mobileNumber: string;
    email: string;
    membershipNumber: string;
    employeeNumber: string;
    branchOrOffice: string;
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
    .send({ decision: 'approve', notes: 'Verified in test setup' })
    .expect(200);

  return { id: memberId, token };
}

describe('Online Member Services, Public Membership & Digital Co-Maker Approvals E2E', () => {
  let tmpDir: string;
  let db: AppDb;
  let config: AppConfig;
  let app: ReturnType<typeof createApp>;

  let adminToken: string;
  let loansStaffToken: string;
  let collectionStaffToken: string;
  let membershipStaffToken: string;

  let borrower: { id: number; token: string };
  let comaker1: { id: number; token: string };
  let comaker2: { id: number; token: string };
  let comaker3: { id: number; token: string };

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qpstempc-services-test-'));
    config = getConfig({
      databasePath: path.join(tmpDir, 'services.sqlite'),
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
        fullName: 'Apps SysAdmin',
        email: 'apps.admin@qpstempc.org',
        employeeCode: 'EMP-7001',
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

    loansStaffToken = await createStaff('EMP-7002', 'Lina Loans', 'lina.loans@qpstempc.org', 'LON');
    collectionStaffToken = await createStaff(
      'EMP-7003',
      'Carlo Collection',
      'carlo.col@qpstempc.org',
      'COL'
    );
    membershipStaffToken = await createStaff(
      'EMP-7004',
      'Mina Membership',
      'mina.mem@qpstempc.org',
      'MEM'
    );

    borrower = await registerAndVerifyMember(app, adminToken, {
      fullName: 'Juan Dela Cruz',
      mobileNumber: '09171110001',
      email: 'juan.borrower@deped.gov.ph',
      membershipNumber: 'QPS-10001',
      employeeNumber: '4500001',
      branchOrOffice: 'Lucena Main Office',
    });
    comaker1 = await registerAndVerifyMember(app, adminToken, {
      fullName: 'Ana Reyes',
      mobileNumber: '09171110002',
      email: 'ana.comaker@deped.gov.ph',
      membershipNumber: 'QPS-10002',
      employeeNumber: '4500002',
      branchOrOffice: 'Tayabas',
    });
    comaker2 = await registerAndVerifyMember(app, adminToken, {
      fullName: 'Pedro Bautista',
      mobileNumber: '09171110003',
      email: 'pedro.comaker@deped.gov.ph',
      membershipNumber: 'QPS-10003',
      employeeNumber: '4500003',
      branchOrOffice: 'Sariaya',
    });
    comaker3 = await registerAndVerifyMember(app, adminToken, {
      fullName: 'Elena Villanueva',
      mobileNumber: '09171110004',
      email: 'elena.comaker@deped.gov.ph',
      membershipNumber: 'QPS-10004',
      employeeNumber: '4500004',
      branchOrOffice: 'Pagbilao',
    });
  });

  afterAll(() => {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('handles Public Membership Application, rejects disallowed uploads, enforces anti-enumeration tracker, and hides staff internal notes', async () => {
    // 1. Disallowed executable file must be rejected
    await request(app)
      .post('/api/applications/public/membership')
      .field('fullName', 'Clarissa Mendoza')
      .field('dateOfBirth', '1992-08-20')
      .field('civilStatus', 'Single')
      .field('mobileNumber', '09185559876')
      .field('homeAddress', 'Brgy. Gulang-Gulang, Lucena City')
      .field('employmentType', 'DepEd Teaching Personnel')
      .field('schoolOrAgency', 'Quezon National High School')
      .field('preferredBranch', 'Lucena Main Office')
      .field('privacyConsent', 'true')
      .attach('files', Buffer.from('MZfake-binary'), 'malware.exe')
      .expect(400);

    // 2. Valid PDF upload succeeds
    const validPdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF');
    const created = await request(app)
      .post('/api/applications/public/membership')
      .field('fullName', 'Clarissa Mendoza')
      .field('dateOfBirth', '1992-08-20')
      .field('civilStatus', 'Single')
      .field('mobileNumber', '09185559876')
      .field('email', 'clarissa.mendoza@deped.gov.ph')
      .field('homeAddress', 'Brgy. Gulang-Gulang, Lucena City')
      .field('employmentType', 'DepEd Teaching Personnel')
      .field('schoolOrAgency', 'Quezon National High School')
      .field('monthlySalary', '31000')
      .field('preferredBranch', 'Lucena Main Office')
      .field('pmesSchedulePref', 'Saturday Morning')
      .field('beneficiariesJson', JSON.stringify([{ name: 'Jose Mendoza', relationship: 'Parent' }]))
      .field('privacyConsent', 'true')
      .attach('files', validPdf, 'deped-id.pdf')
      .expect(201);

    const refCode = created.body.application.referenceCode as string;
    const appId = Number(created.body.application.id);
    expect(refCode).toMatch(/^MEM-\d{4}-\d{4}$/);
    expect(created.body.application.attachmentsUploaded).toBe(1);

    // 3. Wrong verification detail returns 404 (anti-enumeration)
    await request(app)
      .post('/api/applications/public/membership/track')
      .send({ referenceCode: refCode, verification: '0000' })
      .expect(404);

    // 4. Loans staff cannot access Membership applications (403)
    await request(app)
      .get('/api/applications/staff/membership')
      .set('Authorization', `Bearer ${loansStaffToken}`)
      .expect(403);

    // 5. Membership staff evaluates, adds private internal note, marks PMES done & approves with Membership Number
    await request(app)
      .patch(`/api/applications/staff/membership/${appId}`)
      .set('Authorization', `Bearer ${membershipStaffToken}`)
      .send({
        status: 'approved',
        pmesCompleted: true,
        issuedMembershipNumber: 'QPS-2026-8841',
        reviewerRemarks: 'Welcome to QPSTEMPC! Use your issued membership number to activate your account.',
        internalNotes: 'CONFIDENTIAL_STAFF_ONLY_CHECK_OK',
      })
      .expect(200);

    // 6. Public tracker with matching last-4 mobile digits returns approved status & issued number, NEVER internal notes
    const tracked = await request(app)
      .post('/api/applications/public/membership/track')
      .send({ referenceCode: refCode, verification: '9876' })
      .expect(200);

    expect(tracked.body.application.status).toBe('approved');
    expect(tracked.body.application.issuedMembershipNumber).toBe('QPS-2026-8841');
    expect(tracked.body.application.pmesCompleted).toBe(true);
    expect(JSON.stringify(tracked.body)).not.toContain('CONFIDENTIAL_STAFF_ONLY_CHECK_OK');
  });

  it('enforces member transaction deferral, staff digital co-maker approval gate, and internal notes privacy on existing Loan Applications', async () => {
    // 1. Member Online Services transaction routes are deferred (503 ONLINE_SERVICES_DEFERRED)
    const lookupDeferred = await request(app)
      .get('/api/applications/me/comaker-lookup?q=Ana')
      .set('Authorization', `Bearer ${borrower.token}`)
      .expect(503);
    expect(lookupDeferred.body.code).toBe('ONLINE_SERVICES_DEFERRED');

    const catalogRes = await request(app)
      .get('/api/applications/me/catalog')
      .set('Authorization', `Bearer ${borrower.token}`)
      .expect(200);
    expect(catalogRes.body.onlineServicesDeferred).toBe(true);
    const regularLoan = catalogRes.body.loanProducts.find(
      (p: { defaultRequiredComakers: number }) => p.defaultRequiredComakers === 2
    );
    expect(regularLoan).toBeTruthy();

    const loanDeferred = await request(app)
      .post('/api/applications/me/loan')
      .set('Authorization', `Bearer ${borrower.token}`)
      .send({
        productId: regularLoan.productId,
        requestedAmount: 50000,
        termMonths: regularLoan.allowedTermsMonths[0] || 12,
        purpose: 'Educational tuition assistance',
        payoutMethod: 'Bank Transfer (LandBank / BDO / BPI)',
        payoutDetails: 'LandBank Lucena — Juan Dela Cruz',
        comakerMemberIds: [comaker1.id, comaker2.id],
      })
      .expect(503);
    expect(loanDeferred.body.code).toBe('ONLINE_SERVICES_DEFERRED');

    // 2. Seed an existing pre-deferral Loan Application with 2 co-makers (0/2 approved)
    const lonDept = db.prepare(`SELECT id FROM departments WHERE code = 'LON' LIMIT 1`).get() as { id: number };
    const loanIns = db
      .prepare(
        `INSERT INTO member_service_applications
         (reference_code, service_type, member_id, department_id, product_id, product_name,
          requested_amount, term_months, payout_method, payout_details, payload_json,
          required_comaker_count, approved_comaker_count, status, member_notes)
         VALUES ('LON-2026-0101', 'loan', ?, ?, ?, ?,
                 50000, 12, 'Bank Transfer (LandBank / BDO / BPI)', 'LandBank Lucena — Juan Dela Cruz',
                 '{"purpose":"Educational tuition assistance"}', 2, 0, 'awaiting_comakers', 'Pre-deferral loan')`
      )
      .run(borrower.id, lonDept.id, regularLoan.productId, regularLoan.name);
    const loanId = Number(loanIns.lastInsertRowid);

    const cm1Ins = db
      .prepare(
        `INSERT INTO loan_application_comakers (application_id, slot_number, comaker_member_id, status)
         VALUES (?, 1, ?, 'pending')`
      )
      .run(loanId, comaker1.id);
    const cm1RowId = Number(cm1Ins.lastInsertRowid);

    const cm2Ins = db
      .prepare(
        `INSERT INTO loan_application_comakers (application_id, slot_number, comaker_member_id, status)
         VALUES (?, 2, ?, 'pending')`
      )
      .run(loanId, comaker2.id);
    const cm2RowId = Number(cm2Ins.lastInsertRowid);

    // 3. Loans staff CANNOT approve or dispatch remittance before both co-makers approve (409 COMAKERS_INCOMPLETE)
    const blockedApprove = await request(app)
      .patch(`/api/applications/staff/service/${loanId}`)
      .set('Authorization', `Bearer ${loansStaffToken}`)
      .send({ status: 'approved', staffRemarks: 'Attempting premature approval' })
      .expect(409);
    expect(blockedApprove.body.code).toBe('COMAKERS_INCOMPLETE');

    const blockedRemit = await request(app)
      .post(`/api/applications/staff/service/${loanId}/dispatch-remittance`)
      .set('Authorization', `Bearer ${loansStaffToken}`)
      .send({
        voucherNumber: 'CV-1',
        grossAmount: 50000,
        transactionFee: 0,
        referenceNumber: 'REF-1',
        recipientName: 'Juan Dela Cruz',
        senderName: 'QPSTEMPC',
      })
      .expect(409);
    expect(blockedRemit.body.code).toBe('COMAKERS_INCOMPLETE');

    // 4. Co-Maker 1 sees preserved read-only pending record, while decide/replace actions are deferred (503)
    const cm1Inbox = await request(app)
      .get('/api/applications/me/comaker-requests')
      .set('Authorization', `Bearer ${comaker1.token}`)
      .expect(200);
    expect(Number(cm1Inbox.body.requests[0].comakerRowId)).toBe(cm1RowId);

    await request(app)
      .post(`/api/applications/me/comaker-requests/${cm1RowId}/decide`)
      .set('Authorization', `Bearer ${comaker1.token}`)
      .send({ decision: 'approved', consentAccepted: true })
      .expect(503);

    await request(app)
      .post(`/api/applications/me/${loanId}/comakers/${cm1RowId}/replace`)
      .set('Authorization', `Bearer ${borrower.token}`)
      .send({ newComakerMemberId: comaker3.id })
      .expect(503);

    // 5. Simulate pre-existing completed co-maker approvals so staff approval & internal notes privacy stay verified
    db.prepare(`UPDATE loan_application_comakers SET status = 'approved', consent_accepted = 1, decided_at = datetime('now') WHERE id IN (?, ?)`).run(
      cm1RowId,
      cm2RowId
    );
    db.prepare(`UPDATE member_service_applications SET approved_comaker_count = 2, status = 'submitted' WHERE id = ?`).run(
      loanId
    );

    // 6. Now Loans staff can approve and attach private staff internal notes
    await request(app)
      .patch(`/api/applications/staff/service/${loanId}`)
      .set('Authorization', `Bearer ${loansStaffToken}`)
      .send({
        status: 'approved',
        staffRemarks: 'Loan approved after credit review. Ready for release.',
        internalNotes: 'SECRET_CREDIT_SCORE_NOTE_999',
      })
      .expect(200);

    // 7. Borrower's read-only detail API NEVER leaks internalNotes or visibility='internal' history
    const memberDetail = await request(app)
      .get(`/api/applications/me/${loanId}`)
      .set('Authorization', `Bearer ${borrower.token}`)
      .expect(200);
    expect(memberDetail.body.application.status).toBe('approved');
    expect(memberDetail.body.application).not.toHaveProperty('internalNotes');
    expect(memberDetail.body.application).not.toHaveProperty('internal_notes');
    expect(JSON.stringify(memberDetail.body)).not.toContain('SECRET_CREDIT_SCORE_NOTE_999');
  });

  it('defers member Savings Withdrawal & Sukli submissions while preserving staff departmental RBAC and one-click Remittance Dispatch sync on existing records', async () => {
    // 1. Direct member Savings Withdrawal & Sukli Refund submissions are deferred (503)
    const wdlDeferred = await request(app)
      .post('/api/applications/me/withdrawal')
      .set('Authorization', `Bearer ${borrower.token}`)
      .send({
        withdrawalSource: 'Savings Deposit',
        requestedAmount: 8500,
        payoutMethod: 'GCash / Maya',
        payoutDetails: 'GCash 09171110001 — Juan Dela Cruz',
        employeeNumber: '4500001',
      })
      .expect(503);
    expect(wdlDeferred.body.code).toBe('ONLINE_SERVICES_DEFERRED');

    const sukliDeferred = await request(app)
      .post('/api/applications/me/sukli')
      .set('Authorization', `Bearer ${borrower.token}`)
      .send({
        payrollPeriod: 'October 2026 DepEd Payroll',
        estimatedAmount: 1450,
        employeeNumber: '4500001',
        payoutMethod: 'GCash / Maya',
        payoutDetails: 'GCash 09171110001',
      })
      .expect(503);
    expect(sukliDeferred.body.code).toBe('ONLINE_SERVICES_DEFERRED');

    // 2. Seed pre-existing Withdrawal & Sukli records (with linked conversation) directly in test SQLite
    const colDept = db.prepare(`SELECT id FROM departments WHERE code = 'COL' LIMIT 1`).get() as { id: number };
    const colCat = db.prepare(`SELECT id FROM portal_inquiry_categories WHERE slug = 'collection' LIMIT 1`).get() as { id: number };

    const wdlIns = db
      .prepare(
        `INSERT INTO member_service_applications
         (reference_code, service_type, member_id, department_id, product_name,
          requested_amount, payout_method, payout_details, payload_json, status, member_notes)
         VALUES ('WDL-2026-0101', 'savings_withdrawal', ?, ?, 'Savings Deposit',
                 8500, 'GCash / Maya', 'GCash 09171110001 — Juan Dela Cruz', '{"withdrawalSource":"Savings Deposit"}', 'submitted', 'Pre-deferral withdrawal')`
      )
      .run(borrower.id, colDept.id);
    const wdlId = Number(wdlIns.lastInsertRowid);

    const convIns = db
      .prepare(
        `INSERT INTO member_conversations
         (conversation_code, member_id, category_id, subcategory_slug, subcategory_name, intake_data_json, subject, assigned_department_id, status, priority, last_member_read_at)
         VALUES ('CONV-2026-0101', ?, ?, 'excess-payment-refund', 'Sukli Refund (SKL-2026-0101)', '{}', 'Sukli Refund · October 2026 DepEd Payroll', ?, 'new', 'medium', datetime('now'))`
      )
      .run(borrower.id, colCat.id, colDept.id);
    const sukliConvId = Number(convIns.lastInsertRowid);

    const sukliIns = db
      .prepare(
        `INSERT INTO member_service_applications
         (reference_code, service_type, member_id, department_id, linked_conversation_id, product_name,
          requested_amount, payout_method, payout_details, payload_json, status, member_notes)
         VALUES ('SKL-2026-0101', 'sukli_refund', ?, ?, ?, 'Sukli · October 2026 DepEd Payroll',
                 1450, 'GCash / Maya', 'GCash 09171110001', '{"payrollPeriod":"October 2026 DepEd Payroll"}', 'submitted', 'Pre-deferral sukli')`
      )
      .run(borrower.id, colDept.id, sukliConvId);
    const sukliId = Number(sukliIns.lastInsertRowid);

    // 3. Departmental isolation: Loans staff cannot access Collection withdrawals (403)
    await request(app)
      .get(`/api/applications/staff/service/${wdlId}`)
      .set('Authorization', `Bearer ${loansStaffToken}`)
      .expect(403);

    // 4. Collection staff sees both in queue and dispatches remittance on Sukli
    const colQueue = await request(app)
      .get('/api/applications/staff/service?serviceType=sukli_refund')
      .set('Authorization', `Bearer ${collectionStaffToken}`)
      .expect(200);
    expect(colQueue.body.applications.some((a: { id: number }) => a.id === sukliId)).toBe(true);

    const dispatch = await request(app)
      .post(`/api/applications/staff/service/${sukliId}/dispatch-remittance`)
      .set('Authorization', `Bearer ${collectionStaffToken}`)
      .send({
        voucherNumber: 'CV-2026-501',
        grossAmount: 1450,
        transactionFee: 15,
        referenceNumber: 'GCASH-883219',
        recipientName: 'Juan Dela Cruz',
        senderName: 'QPSTEMPC Collection',
        remittanceChannel: 'GCash / Maya',
        notes: 'October Sukli excess refund credited.',
      })
      .expect(201);
    expect(dispatch.body.released).toBe(true);
    expect(dispatch.body.conversationId).toBe(sukliConvId);

    // 5. Verify Sukli application is now released AND linked member conversation contains the remittance confirmation
    const updatedSukli = await request(app)
      .get(`/api/applications/me/${sukliId}`)
      .set('Authorization', `Bearer ${borrower.token}`)
      .expect(200);
    expect(updatedSukli.body.application.status).toBe('released');

    const convDetail = await request(app)
      .get(`/api/portal/me/conversations/${sukliConvId}`)
      .set('Authorization', `Bearer ${borrower.token}`)
      .expect(200);
    expect(
      convDetail.body.messages.some((m: { body: string }) => m.body.includes('GCASH-883219'))
    ).toBe(true);
  });
});
