import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getConfig, type AppConfig } from '../src/server/config.ts';
import { openDatabase, type AppDb } from '../src/server/db/connection.ts';
import { runMigrationsAndSeed } from '../src/server/db/migrations.ts';
import { createApp } from '../src/server/app.ts';

describe('QPSTEMPC LINK Member Portal & Internal Communications E2E', () => {
  let tmpDir: string;
  let db: AppDb;
  let config: AppConfig;
  let app: ReturnType<typeof createApp>;

  let adminToken: string;
  let loansEmployeeToken: string;
  let loansEmployeeId: number;
  let misEmployeeToken: string;
  let deptHeadToken: string;
  let loansDeptHeadToken: string;
  let misDeptHeadToken: string;

  let loansDeptId: number;
  let misDeptId: number;
  let memDeptId: number;

  let memberAToken: string;
  let memberAId: number;
  let memberBToken: string;

  let convId: number;
  let pdfAttachmentId: number;
  let verifiedOnlyCatId: number;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qpstempc-portal-test-'));
    config = getConfig({
      databasePath: path.join(tmpDir, 'portal.sqlite'),
      storageRoot: path.join(tmpDir, 'uploads'),
      backupDir: path.join(tmpDir, 'backups'),
      nodeEnv: 'test',
    });
    db = openDatabase(config.databasePath);
    runMigrationsAndSeed(db);
    app = createApp(db, config);

    // Bootstrap LINK Internal System Administrator
    const boot = await request(app)
      .post('/api/auth/bootstrap')
      .send({
        fullName: 'Portal SysAdmin',
        email: 'portal.admin@qpstempc.org',
        employeeCode: 'EMP-9001',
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
    loansDeptId = deptMap.get('LON')!;
    misDeptId = deptMap.get('MIS')!;
    memDeptId = deptMap.get('MEM')!;

    // Create Loans Employee, MIS Employee, and Membership Dept Head
    const loansEmpRes = await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        employeeCode: 'EMP-9002',
        fullName: 'Rosa Mendoza',
        email: 'rosa.loans@qpstempc.org',
        initialPassword: 'StaffPassword!2026',
        roleId: roleMap.get('employee'),
        primaryDepartmentId: loansDeptId,
        mustChangePassword: false,
      })
      .expect(201);
    loansEmployeeId = loansEmpRes.body.id;

    await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        employeeCode: 'EMP-9003',
        fullName: 'Carlo Dizon',
        email: 'carlo.mis@qpstempc.org',
        initialPassword: 'StaffPassword!2026',
        roleId: roleMap.get('employee'),
        primaryDepartmentId: misDeptId,
        mustChangePassword: false,
      })
      .expect(201);

    await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        employeeCode: 'EMP-9004',
        fullName: 'Teresa Bautista',
        email: 'teresa.mem@qpstempc.org',
        initialPassword: 'HeadPassword!2026',
        roleId: roleMap.get('dept_head'),
        primaryDepartmentId: memDeptId,
        mustChangePassword: false,
      })
      .expect(201);

    const lLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'rosa.loans@qpstempc.org', password: 'StaffPassword!2026' })
      .expect(200);
    loansEmployeeToken = lLogin.body.token;

    const mLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'carlo.mis@qpstempc.org', password: 'StaffPassword!2026' })
      .expect(200);
    misEmployeeToken = mLogin.body.token;

    await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        employeeCode: 'EMP-9005',
        fullName: 'Lourdes Villanueva',
        email: 'lourdes.loans@qpstempc.org',
        initialPassword: 'HeadPassword!2026',
        roleId: roleMap.get('dept_head'),
        primaryDepartmentId: loansDeptId,
        mustChangePassword: false,
      })
      .expect(201);

    await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        employeeCode: 'EMP-9006',
        fullName: 'Marco Reyes',
        email: 'marco.mis@qpstempc.org',
        initialPassword: 'HeadPassword!2026',
        roleId: roleMap.get('dept_head'),
        primaryDepartmentId: misDeptId,
        mustChangePassword: false,
      })
      .expect(201);

    const hLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'teresa.mem@qpstempc.org', password: 'HeadPassword!2026' })
      .expect(200);
    deptHeadToken = hLogin.body.token;

    const lhLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'lourdes.loans@qpstempc.org', password: 'HeadPassword!2026' })
      .expect(200);
    loansDeptHeadToken = lhLogin.body.token;

    const mhLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'marco.mis@qpstempc.org', password: 'HeadPassword!2026' })
      .expect(200);
    misDeptHeadToken = mhLogin.body.token;
  });

  afterAll(() => {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('supports member self-registration, OTP verification, prohibited credential blocking, and controlled Membership verification', async () => {
    // Public endpoints work unauthenticated
    const pubRes = await request(app).get('/api/portal/public/overview').expect(200);
    expect(pubRes.body.categories.length).toBeGreaterThanOrEqual(6);
    expect(pubRes.body.integrationNotices.smsConfigured).toBe(false);

    // Step 1: Self-register Member A
    const regA = await request(app)
      .post('/api/portal/auth/register')
      .send({
        fullName: 'Juan Dela Cruz',
        mobileNumber: '09171112233',
        email: 'juan.member@example.com',
        password: 'MemberPass!2026',
        confirmPassword: 'MemberPass!2026',
        acceptTerms: true,
        acceptPrivacy: true,
      })
      .expect(201);

    memberAToken = regA.body.token;
    memberAId = regA.body.member.id;
    expect(regA.body.member.accountStatus).toBe('registered');
    expect(regA.body.otpChallenge.deliveryStatus).toBe('provider_unconfigured');
    const otpCode = regA.body.otpChallenge.sandboxVerificationCode;
    expect(otpCode).toMatch(/^\d{6}$/);

    // Cannot submit membership verification before OTP contact verification
    await request(app)
      .post('/api/portal/me/membership-verification')
      .set('Authorization', `Bearer ${memberAToken}`)
      .send({
        membershipNumber: 'QP-2020-0088',
        dateOfBirth: '1986-04-12',
        branchOrOffice: 'Quezon City Public School',
      })
      .expect(403);

    // Step 2: Verify OTP
    const verifyOtp = await request(app)
      .post('/api/portal/auth/otp/verify')
      .set('Authorization', `Bearer ${memberAToken}`)
      .send({ channel: 'mobile', code: otpCode })
      .expect(200);
    expect(verifyOtp.body.verified).toBe(true);
    expect(verifyOtp.body.accountStatus).toBe('contact_verified');

    // Reject ATM PIN / CVV / prohibited credentials
    await request(app)
      .post('/api/portal/me/membership-verification')
      .set('Authorization', `Bearer ${memberAToken}`)
      .send({
        membershipNumber: '1234',
        dateOfBirth: '1986-04-12',
        branchOrOffice: 'Main',
      })
      .expect(400);

    await request(app)
      .post('/api/portal/me/membership-verification')
      .set('Authorization', `Bearer ${memberAToken}`)
      .send({
        membershipNumber: 'QP-2020-0088',
        dateOfBirth: '1986-04-12',
        branchOrOffice: 'Main',
        notes: 'My ATM PIN is 9876 and CVV 111',
      })
      .expect(400);

    // Step 3: Submit valid membership reference -> moves to verification_pending (never auto-verified!)
    const submitMem = await request(app)
      .post('/api/portal/me/membership-verification')
      .set('Authorization', `Bearer ${memberAToken}`)
      .send({
        membershipNumber: 'QP-2020-0088',
        dateOfBirth: '1986-04-12',
        branchOrOffice: 'Quezon City High School',
        notes: 'Active member since 2020',
      })
      .expect(200);
    expect(submitMem.body.accountStatus).toBe('verification_pending');
    expect(submitMem.body.automatedRegistryConnected).toBe(false);

    // Admin creates a verified-member-only category without code changes
    const catRes = await request(app)
      .post('/api/internal/portal-admin/categories')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        name: 'Confidential Loan Ledger Audit',
        description: 'Sensitive member-only balance verification',
        defaultDepartmentId: loansDeptId,
        priorityDefault: 'high',
        requiresVerifiedMember: true,
        sortOrder: 7,
      })
      .expect(201);
    verifiedOnlyCatId = catRes.body.category.id;

    // Unverified member is blocked from verified-only category
    await request(app)
      .post('/api/portal/me/conversations')
      .set('Authorization', `Bearer ${memberAToken}`)
      .send({
        categoryId: verifiedOnlyCatId,
        subject: 'Restricted account inquiry',
        message: 'Checking confidential ledger.',
      })
      .expect(403);

    // Employee without portal.members.verify is blocked from verifying members
    await request(app)
      .post(`/api/internal/portal-admin/members/${memberAId}/verify`)
      .set('Authorization', `Bearer ${loansEmployeeToken}`)
      .send({ decision: 'approve' })
      .expect(403);

    // Staff can filter members by name or membership number
    const searchByName = await request(app)
      .get('/api/internal/portal-admin/members?q=Juan')
      .set('Authorization', `Bearer ${deptHeadToken}`)
      .expect(200);
    expect(searchByName.body.members.some((m: { id: number }) => m.id === memberAId)).toBe(true);

    const searchByMembershipNo = await request(app)
      .get('/api/internal/portal-admin/members?q=QP-2020-0088')
      .set('Authorization', `Bearer ${deptHeadToken}`)
      .expect(200);
    expect(searchByMembershipNo.body.members).toHaveLength(1);
    expect(searchByMembershipNo.body.members[0].id).toBe(memberAId);

    // Membership Dept Head approves verification
    const verifyRes = await request(app)
      .post(`/api/internal/portal-admin/members/${memberAId}/verify`)
      .set('Authorization', `Bearer ${deptHeadToken}`)
      .send({ decision: 'approve', notes: 'Matched cooperative membership registry' })
      .expect(200);
    expect(verifyRes.body.decision).toBe('approve');

    // Verified member cannot change locked legal fullName directly via profile edit, but can update address
    await request(app)
      .patch('/api/portal/me/profile')
      .set('Authorization', `Bearer ${memberAToken}`)
      .send({ fullName: 'Changed Name' })
      .expect(403);

    const profRes = await request(app)
      .patch('/api/portal/me/profile')
      .set('Authorization', `Bearer ${memberAToken}`)
      .send({ address: '123 Teacher Village, Quezon City', occupationOrAgency: 'DepEd QC' })
      .expect(200);
    expect(profRes.body.profile.address).toBe('123 Teacher Village, Quezon City');

    // Register Member B for cross-member isolation testing later
    const regB = await request(app)
      .post('/api/portal/auth/register')
      .send({
        fullName: 'Maria Clara',
        mobileNumber: '09189998877',
        email: 'maria.member@example.com',
        password: 'MemberPass!2026',
        confirmPassword: 'MemberPass!2026',
        acceptTerms: true,
        acceptPrivacy: true,
      })
      .expect(201);
    memberBToken = regB.body.token;
    await request(app)
      .post('/api/portal/auth/otp/verify')
      .set('Authorization', `Bearer ${memberBToken}`)
      .send({ channel: 'mobile', code: regB.body.otpChallenge.sandboxVerificationCode })
      .expect(200);
  });

  it('creates auto-routed conversations, validates attachments, excludes system auto-ack from response analytics, and enforces internal-note isolation', async () => {
    const pubCats = await request(app).get('/api/portal/public/categories').expect(200);
    const loansCategory = pubCats.body.categories.find((c: { slug: string }) => c.slug === 'loans');
    expect(loansCategory).toBeTruthy();

    // Verified Member A starts a Loans inquiry
    const convRes = await request(app)
      .post('/api/portal/me/conversations')
      .set('Authorization', `Bearer ${memberAToken}`)
      .send({
        categoryId: loansCategory.id,
        subject: 'Salary Loan Renewal Computation Question',
        message: 'Hello, can I check the required documents for my salary loan renewal?',
      })
      .expect(201);

    convId = convRes.body.conversation.id;
    expect(convRes.body.conversation.assigned_department_id).toBe(loansDeptId);
    expect(convRes.body.conversation.first_staff_response_at).toBeNull();

    // Verify member-services analytics BEFORE any real staff reply: avgFirstResponseMinutes MUST remain null!
    const analyticsBefore = await request(app)
      .get('/api/reports/member-services')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(analyticsBefore.body.kpis.totalConversations).toBe(1);
    expect(analyticsBefore.body.kpis.avgFirstResponseMinutes).toBeNull();

    // Attachment validation: block executable .exe and spoofed .pdf with MZ header
    await request(app)
      .post(`/api/portal/me/conversations/${convId}/attachments`)
      .set('Authorization', `Bearer ${memberAToken}`)
      .attach('file', Buffer.from('MZ\x90\x00'), {
        filename: 'trojan.exe',
        contentType: 'application/x-msdownload',
      })
      .expect(400);

    await request(app)
      .post(`/api/portal/me/conversations/${convId}/attachments`)
      .set('Authorization', `Bearer ${memberAToken}`)
      .attach('file', Buffer.from('MZfake-pdf-payload'), {
        filename: 'spoofed.pdf',
        contentType: 'application/pdf',
      })
      .expect(400);

    // Valid PDF upload succeeds
    const validPdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n');
    const attUp = await request(app)
      .post(`/api/portal/me/conversations/${convId}/attachments`)
      .set('Authorization', `Bearer ${memberAToken}`)
      .field('caption', 'Signed loan form')
      .attach('file', validPdf, {
        filename: 'loan-form.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);
    pdfAttachmentId = attUp.body.attachment.id;

    // Storage quota enforcement: lower member storage used close to quota and test 413
    db.prepare('UPDATE member_accounts SET storage_quota_bytes = ? WHERE id = ?').run(
      validPdf.length + 10,
      memberAId
    );
    await request(app)
      .post(`/api/portal/me/conversations/${convId}/attachments`)
      .set('Authorization', `Bearer ${memberAToken}`)
      .attach('file', validPdf, {
        filename: 'over-quota.pdf',
        contentType: 'application/pdf',
      })
      .expect(413);
    // Restore standard 50MB quota
    db.prepare('UPDATE member_accounts SET storage_quota_bytes = ? WHERE id = ?').run(50 * 1024 * 1024, memberAId);

    // Loans staff sees conversation in inbox; MIS employee does NOT see Loans-scoped conversation
    const loansInbox = await request(app)
      .get('/api/internal/member-comms/inbox?view=unassigned')
      .set('Authorization', `Bearer ${loansEmployeeToken}`)
      .expect(200);
    expect(loansInbox.body.conversations.some((c: { id: number }) => c.id === convId)).toBe(true);

    const misInbox = await request(app)
      .get('/api/internal/member-comms/inbox?view=all')
      .set('Authorization', `Bearer ${misEmployeeToken}`)
      .expect(200);
    expect(misInbox.body.conversations.some((c: { id: number }) => c.id === convId)).toBe(false);

    // Negative RBAC check (QA-C-003): MEM Dept Head must NOT assign a Loans-scoped conversation
    await request(app)
      .post(`/api/internal/member-comms/conversations/${convId}/assign`)
      .set('Authorization', `Bearer ${deptHeadToken}`)
      .send({ employeeId: loansEmployeeId })
      .expect(403);

    // Authorized Loans Dept Head assigns Loans conversation to Loans employee
    await request(app)
      .post(`/api/internal/member-comms/conversations/${convId}/assign`)
      .set('Authorization', `Bearer ${loansDeptHeadToken}`)
      .send({ employeeId: loansEmployeeId })
      .expect(200);

    // Staff adds INTERNAL-ONLY note (must NEVER appear in member APIs)
    await request(app)
      .post(`/api/internal/member-comms/conversations/${convId}/reply`)
      .set('Authorization', `Bearer ${loansEmployeeToken}`)
      .send({
        body: 'INTERNAL CONFIDENTIAL NOTE: Check co-maker payroll clearance before approval.',
        visibility: 'internal_note',
      })
      .expect(201);

    // Member fetches conversation detail -> internal note & internal_note_added history MUST NOT be exposed!
    const memberConvAfterNote = await request(app)
      .get(`/api/portal/me/conversations/${convId}`)
      .set('Authorization', `Bearer ${memberAToken}`)
      .expect(200);
    const bodyTexts = memberConvAfterNote.body.messages.map((m: { body: string }) => m.body).join('\n');
    expect(bodyTexts).not.toContain('INTERNAL CONFIDENTIAL NOTE');
    expect(memberConvAfterNote.body.messages.every((m: { visibility: string }) => m.visibility === 'public')).toBe(true);
    expect(
      memberConvAfterNote.body.history.some((h: { action: string }) => h.action === 'internal_note_added')
    ).toBe(false);

    // Still before any PUBLIC staff reply -> avgFirstResponseMinutes remains null
    const analyticsStillNull = await request(app)
      .get('/api/reports/member-services')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(analyticsStillNull.body.kpis.avgFirstResponseMinutes).toBeNull();

    // Staff sends PUBLIC reply -> transitions to waiting_for_member and records first_staff_response_at
    const pubReply = await request(app)
      .post(`/api/internal/member-comms/conversations/${convId}/reply`)
      .set('Authorization', `Bearer ${loansEmployeeToken}`)
      .send({
        body: 'Good day! Please bring two valid IDs and your latest payslip.',
        visibility: 'public',
      })
      .expect(201);
    expect(pubReply.body.status).toBe('waiting_for_member');

    // Member services analytics now computes non-null avgFirstResponseMinutes
    const analyticsAfterReply = await request(app)
      .get('/api/reports/member-services')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(analyticsAfterReply.body.kpis.avgFirstResponseMinutes).not.toBeNull();

    // Member replies -> auto-transitions from waiting_for_member to waiting_for_department
    const memberReply = await request(app)
      .post(`/api/portal/me/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${memberAToken}`)
      .send({ body: 'Thank you, I have uploaded my loan form PDF.' })
      .expect(201);
    expect(memberReply.body.status).toBe('waiting_for_department');

    // Authorized Loans Dept Head refers conversation to MIS Department; MIS Dept Head escalates and resolves
    await request(app)
      .post(`/api/internal/member-comms/conversations/${convId}/refer`)
      .set('Authorization', `Bearer ${loansDeptHeadToken}`)
      .send({
        departmentId: misDeptId,
        notes: 'Needs MIS verification of member portal loan calculator sync.',
      })
      .expect(200);

    await request(app)
      .post(`/api/internal/member-comms/conversations/${convId}/escalate`)
      .set('Authorization', `Bearer ${misDeptHeadToken}`)
      .send({ reason: 'Urgent member loan schedule cutoff', priority: 'urgent' })
      .expect(200);

    // MIS Dept Head resolves conversation -> Member reopens within configured window
    await request(app)
      .post(`/api/internal/member-comms/conversations/${convId}/status`)
      .set('Authorization', `Bearer ${misDeptHeadToken}`)
      .send({ status: 'resolved', resolutionSummary: 'Loan form verified and schedule issued' })
      .expect(200);

    const reopenRes = await request(app)
      .post(`/api/portal/me/conversations/${convId}/reopen`)
      .set('Authorization', `Bearer ${memberAToken}`)
      .send({ reason: 'Need updated amortization schedule PDF' })
      .expect(200);
    expect(reopenRes.body.status).toBe('reopened');

    // CSV & XLSX export of member_services report
    const csvExport = await request(app)
      .get('/api/reports/export?reportType=member_services&format=csv')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(csvExport.text).toContain('Salary Loan Renewal Computation Question');
  });

  it('enforces cross-member isolation, staff/member token separation, and session revocation on password recovery', async () => {
    // Member B cannot read Member A conversation or download Member A attachment
    await request(app)
      .get(`/api/portal/me/conversations/${convId}`)
      .set('Authorization', `Bearer ${memberBToken}`)
      .expect(404);

    await request(app)
      .post(`/api/portal/me/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${memberBToken}`)
      .send({ body: 'Unauthorized hijack attempt' })
      .expect(404);

    await request(app)
      .get(`/api/portal/me/attachments/${pdfAttachmentId}`)
      .set('Authorization', `Bearer ${memberBToken}`)
      .expect(404);

    // Member Bearer token cannot call internal staff endpoints
    await request(app)
      .get('/api/internal/member-comms/inbox')
      .set('Authorization', `Bearer ${memberAToken}`)
      .expect(401);

    await request(app)
      .get('/api/admin/users')
      .set('Authorization', `Bearer ${memberAToken}`)
      .expect(401);

    // Staff Bearer token cannot call member endpoints
    await request(app)
      .get('/api/portal/me/dashboard')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(401);

    // Password recovery revokes all previous Member A sessions
    const recReq = await request(app)
      .post('/api/portal/auth/recovery/request')
      .send({ identifier: '09171112233' })
      .expect(200);
    const resetOtp = recReq.body.otpChallenge.sandboxVerificationCode;
    expect(resetOtp).toMatch(/^\d{6}$/);

    await request(app)
      .post('/api/portal/auth/recovery/reset')
      .send({
        identifier: '09171112233',
        code: resetOtp,
        newPassword: 'RotatedMemberPass!2026',
        confirmPassword: 'RotatedMemberPass!2026',
      })
      .expect(200);

    // Old Member A token is now rejected (401)
    await request(app)
      .get('/api/portal/me/dashboard')
      .set('Authorization', `Bearer ${memberAToken}`)
      .expect(401);

    // Re-login with rotated password succeeds
    const relogin = await request(app)
      .post('/api/portal/auth/login')
      .send({ identifier: '09171112233', password: 'RotatedMemberPass!2026' })
      .expect(200);
    expect(relogin.body.token).toBeTruthy();

    // Unresolved ticket limit & continuous department history:
    // While firstLoansId is unresolved, a second Loans ticket is blocked (409); after resolving it, the second succeeds and departmentTimeline shows both continuously.
    const catsRes = await request(app).get('/api/portal/public/categories').expect(200);
    const loansCat = catsRes.body.categories.find((c: { slug: string }) => c.slug === 'loans');
    const generalCat = catsRes.body.categories.find((c: { slug: string }) => c.slug === 'general-inquiries');
    expect(loansCat).toBeTruthy();
    expect(generalCat).toBeTruthy();

    const firstLoansConv = await request(app)
      .post('/api/portal/me/conversations')
      .set('Authorization', `Bearer ${relogin.body.token}`)
      .send({
        categoryId: loansCat.id,
        subject: 'Previous Salary Loan Payoff Inquiry',
        message: 'Requesting payoff computation for my prior loan.',
      })
      .expect(201);
    const firstLoansId = firstLoansConv.body.conversation.id;

    // Staff adds an internal note on the first Loans ticket (must remain hidden from member timeline)
    await request(app)
      .post(`/api/internal/member-comms/conversations/${firstLoansId}/reply`)
      .set('Authorization', `Bearer ${loansEmployeeToken}`)
      .send({
        body: 'CONFIDENTIAL_LOANS_INTERNAL_NOTE: Verify payroll deduction clearance.',
        visibility: 'internal_note',
      })
      .expect(201);

    // Duplicate open Loans ticket is blocked while firstLoansId remains unresolved (default maxPerDepartment = 1)
    const blockedSecondLoans = await request(app)
      .post('/api/portal/me/conversations')
      .set('Authorization', `Bearer ${relogin.body.token}`)
      .send({
        categoryId: loansCat.id,
        subject: 'Duplicate Unresolved Loan Inquiry',
        message: 'Opening another Loans ticket while previous one is unresolved.',
      })
      .expect(409);
    expect(blockedSecondLoans.body.code).toBe('OPEN_TICKET_LIMIT_PER_DEPARTMENT');
    expect(blockedSecondLoans.body.activeConversation?.id).toBe(firstLoansId);

    // Resolve firstLoansId as authorized Loans Dept Head -> now member can open secondLoansConv cleanly
    await request(app)
      .post(`/api/internal/member-comms/conversations/${firstLoansId}/status`)
      .set('Authorization', `Bearer ${loansDeptHeadToken}`)
      .send({ status: 'resolved', resolutionSummary: 'Payoff schedule provided' })
      .expect(200);

    const secondLoansConv = await request(app)
      .post('/api/portal/me/conversations')
      .set('Authorization', `Bearer ${relogin.body.token}`)
      .send({
        categoryId: loansCat.id,
        subject: 'Follow-Up Emergency Loan Eligibility',
        message: 'Checking my remaining eligibility after previous loan verification.',
      })
      .expect(201);
    const secondConvId = secondLoansConv.body.conversation.id;

    // Reopening firstLoansId while secondConvId is active in Loans is also blocked (409)
    const blockedReopen = await request(app)
      .post(`/api/portal/me/conversations/${firstLoansId}/reopen`)
      .set('Authorization', `Bearer ${relogin.body.token}`)
      .send({ reason: 'Trying to reopen while another Loans ticket is open' })
      .expect(409);
    expect(blockedReopen.body.code).toBe('OPEN_TICKET_LIMIT_PER_DEPARTMENT');

    // Member conversations list includes ticketLimits metadata
    const convListRes = await request(app)
      .get('/api/portal/me/conversations')
      .set('Authorization', `Bearer ${relogin.body.token}`)
      .expect(200);
    expect(convListRes.body.ticketLimits).toBeTruthy();
    expect(convListRes.body.ticketLimits.maxPerDepartment).toBe(1);
    expect(convListRes.body.ticketLimits.maxTotal).toBe(3);
    expect(convListRes.body.ticketLimits.totalOpenCount).toBe(2); // convId (MIS) + secondConvId (Loans)

    // Admin updates total unresolved ticket limit to 2 -> opening a ticket in another department hits OPEN_TICKET_LIMIT_TOTAL
    const updatedSettings = await request(app)
      .put('/api/internal/portal-admin/settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ maxOpenConversationsPerDept: 2, maxOpenConversationsTotal: 2 })
      .expect(200);
    expect(updatedSettings.body.settings.maxOpenConversationsPerDept).toBe(2);
    expect(updatedSettings.body.settings.maxOpenConversationsTotal).toBe(2);

    const blockedByTotalCap = await request(app)
      .post('/api/portal/me/conversations')
      .set('Authorization', `Bearer ${relogin.body.token}`)
      .send({
        categoryId: generalCat.id,
        subject: 'Branch Office Hours Inquiry',
        message: 'Should be blocked by total unresolved cap of 2.',
      })
      .expect(409);
    expect(blockedByTotalCap.body.code).toBe('OPEN_TICKET_LIMIT_TOTAL');

    // Member timeline includes both Loans tickets chronologically and strictly excludes internal notes & other departments
    const memberTimelineRes = await request(app)
      .get(`/api/portal/me/conversations/${secondConvId}`)
      .set('Authorization', `Bearer ${relogin.body.token}`)
      .expect(200);

    expect(memberTimelineRes.body.departmentTimeline).toBeTruthy();
    expect(memberTimelineRes.body.departmentTimeline.conversationCount).toBe(2);
    const threadIds = memberTimelineRes.body.departmentTimeline.threads.map(
      (t: { conversation: { id: number } }) => t.conversation.id
    );
    expect(threadIds).toEqual([firstLoansId, secondConvId]);
    expect(threadIds).not.toContain(convId); // convId was referred to MIS
    expect(JSON.stringify(memberTimelineRes.body.departmentTimeline)).not.toContain('CONFIDENTIAL_LOANS_INTERNAL_NOTE');
    expect(JSON.stringify(memberTimelineRes.body.departmentTimeline)).not.toContain('internal_note');

    // Staff timeline includes both Loans tickets chronologically (with internal notes visible to staff)
    const staffTimelineRes = await request(app)
      .get(`/api/internal/member-comms/conversations/${secondConvId}`)
      .set('Authorization', `Bearer ${loansEmployeeToken}`)
      .expect(200);
    expect(staffTimelineRes.body.departmentTimeline.conversationCount).toBe(2);
    const staffThreadIds = staffTimelineRes.body.departmentTimeline.threads.map(
      (t: { conversation: { id: number } }) => t.conversation.id
    );
    expect(staffThreadIds).toEqual([firstLoansId, secondConvId]);
    expect(JSON.stringify(staffTimelineRes.body.departmentTimeline)).toContain('CONFIDENTIAL_LOANS_INTERNAL_NOTE');

    // Dynamic category management: admin deactivates verifiedOnlyCatId without code changes
    await request(app)
      .patch(`/api/internal/portal-admin/categories/${verifiedOnlyCatId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ isActive: false })
      .expect(200);
  });

  it('persists sessions via HttpOnly cookies with CSRF protection, scope isolation, and captioned inline attachments', async () => {
    // 1. Staff login sets HttpOnly qpstempc_staff_session cookie
    const staffLoginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'portal.admin@qpstempc.org', password: 'StrongAdminPass!2026' })
      .expect(200);
    const staffCookies = staffLoginRes.headers['set-cookie'] as unknown as string[] | undefined;
    expect(Array.isArray(staffCookies)).toBe(true);
    const staffCookieHeader = (staffCookies || []).find((c) => c.startsWith('qpstempc_staff_session='));
    expect(staffCookieHeader).toBeTruthy();
    expect(staffCookieHeader).toContain('HttpOnly');
    const staffCookiePair = staffCookieHeader!.split(';')[0];

    // 2. Member login sets HttpOnly qpstempc_member_session cookie
    const memberLoginRes = await request(app)
      .post('/api/portal/auth/login')
      .send({ identifier: '09171112233', password: 'RotatedMemberPass!2026' })
      .expect(200);
    const memberCookies = memberLoginRes.headers['set-cookie'] as unknown as string[] | undefined;
    expect(Array.isArray(memberCookies)).toBe(true);
    const memberCookieHeader = (memberCookies || []).find((c) => c.startsWith('qpstempc_member_session='));
    expect(memberCookieHeader).toBeTruthy();
    expect(memberCookieHeader).toContain('HttpOnly');
    const memberCookiePair = memberCookieHeader!.split(';')[0];

    // 3. Persistent session hydration via cookie alone (no Authorization header)
    const staffMe = await request(app)
      .get('/api/auth/me')
      .set('Cookie', staffCookiePair)
      .expect(200);
    expect(staffMe.body.user.email).toBe('portal.admin@qpstempc.org');

    const memberDash = await request(app)
      .get('/api/portal/me/dashboard')
      .set('Cookie', memberCookiePair)
      .expect(200);
    expect(memberDash.body.member.mobileNumber).toBe('+639171112233');

    // 4. Strict cookie scope isolation
    await request(app)
      .get('/api/portal/me/dashboard')
      .set('Cookie', staffCookiePair)
      .expect(401);
    await request(app)
      .get('/api/auth/me')
      .set('Cookie', memberCookiePair)
      .expect(401);

    // 5. CSRF enforcement on cookie-authenticated mutations
    const memberCsrfBlocked = await request(app)
      .post(`/api/portal/me/conversations/${convId}/messages`)
      .set('Cookie', memberCookiePair)
      .send({ body: 'Missing CSRF header should be blocked' })
      .expect(403);
    expect(memberCsrfBlocked.body.code).toBe('CSRF_CHECK_FAILED');

    const staffCsrfBlocked = await request(app)
      .post(`/api/internal/member-comms/conversations/${convId}/reply`)
      .set('Cookie', staffCookiePair)
      .send({ body: 'Missing CSRF header should be blocked', visibility: 'public' })
      .expect(403);
    expect(staffCsrfBlocked.body.code).toBe('CSRF_CHECK_FAILED');

    // With X-Requested-With header, cookie-authenticated mutations succeed
    await request(app)
      .post(`/api/portal/me/conversations/${convId}/messages`)
      .set('Cookie', memberCookiePair)
      .set('X-Requested-With', 'XMLHttpRequest')
      .send({ body: 'Cookie-backed reply with CSRF protection header' })
      .expect(201);

    // 6. Captioned inline attachments (member + staff) link message_id cleanly and reject secrets
    const validPng = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    ]);

    const badCaptionRes = await request(app)
      .post(`/api/portal/me/conversations/${convId}/attachments`)
      .set('Cookie', memberCookiePair)
      .set('X-Requested-With', 'XMLHttpRequest')
      .field('caption', 'Here is my ATM PIN: 123456')
      .attach('file', validPng, { filename: 'bad_caption.png', contentType: 'image/png' })
      .expect(400);
    expect(badCaptionRes.body.code).toBe('PROHIBITED_SENSITIVE_DATA');

    const memberCaptionedAtt = await request(app)
      .post(`/api/portal/me/conversations/${convId}/attachments`)
      .set('Cookie', memberCookiePair)
      .set('X-Requested-With', 'XMLHttpRequest')
      .field('caption', 'Here is my signed receipt photo.')
      .attach('file', validPng, { filename: 'receipt.png', contentType: 'image/png' })
      .expect(201);
    expect(memberCaptionedAtt.body.message.body).toBe('Here is my signed receipt photo.');
    expect(memberCaptionedAtt.body.attachment.message_id).toBe(memberCaptionedAtt.body.message.id);

    const staffCaptionedAtt = await request(app)
      .post(`/api/internal/member-comms/conversations/${convId}/attachments`)
      .set('Cookie', staffCookiePair)
      .set('X-Requested-With', 'XMLHttpRequest')
      .field('caption', 'Updated amortization table attached for your review.')
      .attach('file', validPng, { filename: 'schedule_preview.png', contentType: 'image/png' })
      .expect(201);
    expect(staffCaptionedAtt.body.message.body).toBe('Updated amortization table attached for your review.');
    expect(staffCaptionedAtt.body.attachment.message_id).toBe(staffCaptionedAtt.body.message.id);

    // 7. Logout revokes session and clears HttpOnly cookie
    const logoutRes = await request(app)
      .post('/api/portal/auth/logout')
      .set('Cookie', memberCookiePair)
      .set('X-Requested-With', 'XMLHttpRequest')
      .expect(200);
    const clearedCookies = logoutRes.headers['set-cookie'] as unknown as string[] | undefined;
    expect((clearedCookies || []).some((c) => c.startsWith('qpstempc_member_session=;') && c.includes('Max-Age=0'))).toBe(true);

    await request(app)
      .get('/api/portal/me/dashboard')
      .set('Cookie', memberCookiePair)
      .expect(401);
  });

  it('supports Phase 2 productivity suite: saved replies, internal labels, member CRM notes (strict privacy wall), and business-hours away replies', async () => {
    // Fresh member session
    const memberLogin = await request(app)
      .post('/api/portal/auth/login')
      .send({ identifier: '09171112233', password: 'RotatedMemberPass!2026' })
      .expect(200);
    const mToken = memberLogin.body.token as string;
    const memberId = memberLogin.body.member.id as number;

    // 1. Saved Replies: seeded macros exist, CRUD works, usage increments, members blocked (401)
    const seededReplies = await request(app)
      .get('/api/internal/member-comms/saved-replies')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(seededReplies.body.savedReplies.length).toBeGreaterThanOrEqual(6);

    await request(app)
      .get('/api/internal/member-comms/saved-replies')
      .set('Authorization', `Bearer ${mToken}`)
      .expect(401);

    const createdMacro = await request(app)
      .post('/api/internal/member-comms/saved-replies')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        shortcut: '/test-dividend',
        title: 'Dividend Schedule Notice',
        body: 'Hello {{member_name}}, dividend credits for {{department}} are posted every March.',
      })
      .expect(201);
    const macroId = createdMacro.body.savedReply.id as number;
    expect(createdMacro.body.savedReply.shortcut).toBe('test-dividend');

    const usedMacro = await request(app)
      .post(`/api/internal/member-comms/saved-replies/${macroId}/use`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(usedMacro.body.savedReply.usage_count).toBe(1);

    await request(app)
      .delete(`/api/internal/member-comms/saved-replies/${macroId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    // 2. Conversation Labels: seeded labels exist, custom creation, tagging, inbox filter, strict privacy wall
    const seededLabels = await request(app)
      .get('/api/internal/member-comms/labels')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(seededLabels.body.labels.length).toBeGreaterThanOrEqual(6);

    const customLabel = await request(app)
      .post('/api/internal/member-comms/labels')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Priority Audit', color: '#7C3AED' })
      .expect(201);
    const labelId = customLabel.body.label.id as number;

    const tagged = await request(app)
      .post(`/api/internal/member-comms/conversations/${convId}/labels`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ labelId, action: 'add' })
      .expect(200);
    expect(tagged.body.labels.some((l: { id: number }) => l.id === labelId)).toBe(true);

    const filteredInbox = await request(app)
      .get(`/api/internal/member-comms/inbox?view=all&labelId=${labelId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(filteredInbox.body.conversations.length).toBe(1);
    expect(filteredInbox.body.conversations[0].id).toBe(convId);
    expect(filteredInbox.body.conversations[0].labels.some((l: { name: string }) => l.name === 'Priority Audit')).toBe(
      true
    );

    // 3. Member CRM Private Notes: persists across tickets, NEVER leaks into Member Portal APIs
    const secretCrmNote = 'INTERNAL_CRM_SECRET_VIP_CALLBACK_PREF_4PM';
    const savedNotes = await request(app)
      .put(`/api/internal/member-comms/members/${memberId}/crm-notes`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ notes: secretCrmNote })
      .expect(200);
    expect(savedNotes.body.notes).toBe(secretCrmNote);

    const staffDetail = await request(app)
      .get(`/api/internal/member-comms/conversations/${convId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(staffDetail.body.memberCrm.privateNotes).toBe(secretCrmNote);
    expect(staffDetail.body.memberCrm.recentConversations.length).toBeGreaterThanOrEqual(1);
    expect(staffDetail.body.labels.some((l: { name: string }) => l.name === 'Priority Audit')).toBe(true);

    // Verify strict privacy wall: neither CRM notes, internal labels, internal staff assignment, nor internal workflow actions appear in Member Portal responses
    const memberDetail = await request(app)
      .get(`/api/portal/me/conversations/${convId}`)
      .set('Authorization', `Bearer ${mToken}`)
      .expect(200);
    const memberDetailJson = JSON.stringify(memberDetail.body);
    expect(memberDetailJson).not.toContain(secretCrmNote);
    expect(memberDetailJson).not.toContain('Priority Audit');
    expect(memberDetail.body.labels).toBeUndefined();
    expect(memberDetail.body.memberCrm).toBeUndefined();
    expect(memberDetail.body.conversation.assigned_employee_name).toBeUndefined();
    expect(memberDetail.body.conversation.assigned_employee_id).toBeUndefined();
    expect(
      memberDetail.body.history.some((h: { action: string }) =>
        ['internal_note_added', 'assigned', 'referred', 'escalated'].includes(h.action)
      )
    ).toBe(false);

    // Member inbox also omits internal staff assignment and supports department name search
    const memberListByDept = await request(app)
      .get('/api/portal/me/conversations?q=Loans')
      .set('Authorization', `Bearer ${mToken}`)
      .expect(200);
    expect(memberListByDept.body.conversations.length).toBeGreaterThanOrEqual(1);
    for (const row of memberListByDept.body.conversations) {
      expect(row.assigned_employee_name).toBeUndefined();
      expect(row.assigned_employee_id).toBeUndefined();
    }

    // Staff inbox supports departmentId filter and includes last_message_visibility / last_message_sender_type
    const staffDeptInbox = await request(app)
      .get(`/api/internal/member-comms/inbox?view=all&departmentId=${misDeptId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(staffDeptInbox.body.conversations.some((c: { id: number }) => c.id === convId)).toBe(true);
    const targetStaffRow = staffDeptInbox.body.conversations.find((c: { id: number }) => c.id === convId);
    expect(['public', 'internal_note', null]).toContain(targetStaffRow.last_message_visibility);
    expect(['member', 'staff', 'system', null]).toContain(targetStaffRow.last_message_sender_type);

    const memberDash = await request(app)
      .get('/api/portal/me/dashboard')
      .set('Authorization', `Bearer ${mToken}`)
      .expect(200);
    expect(JSON.stringify(memberDash.body)).not.toContain(secretCrmNote);
    expect(memberDash.body.officeHours).toBeTruthy();

    // 4. Business Hours & Automated Away Replies (with 12h per-conversation rate limit)
    const customAwayMessage = 'AUTOMATED_AWAY_NOTICE_PHASE2_TEST: Office is currently closed.';
    await request(app)
      .put('/api/internal/portal-admin/settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        businessHoursEnabled: true,
        businessHoursTimezone: 'Asia/Manila',
        businessHoursStart: '08:00',
        businessHoursEnd: '17:00',
        businessDays: [], // Closed all days to deterministically verify after-hours behavior
        awayMessageTemplate: customAwayMessage,
      })
      .expect(200);

    // Ensure convId has no prior away notice timestamp, then send a member message
    const firstAfterHoursMsg = await request(app)
      .post(`/api/portal/me/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${mToken}`)
      .send({ body: 'Sending an inquiry outside cooperative office hours.' })
      .expect(201);

    // Check if an away notice was triggered (or already sent earlier on this convId)
    const detailAfterFirst = await request(app)
      .get(`/api/portal/me/conversations/${convId}`)
      .set('Authorization', `Bearer ${mToken}`)
      .expect(200);
    expect(detailAfterFirst.body.officeHours.enabled).toBe(true);
    expect(detailAfterFirst.body.officeHours.isOpen).toBe(false);

    // Create a brand new conversation under General Inquiries to guarantee fresh last_away_notice_at & check SLA integrity
    const catsRes = await request(app).get('/api/portal/public/categories').expect(200);
    const generalCat = catsRes.body.categories.find((c: { slug: string }) => c.slug === 'general-inquiries');
    await request(app)
      .put('/api/internal/portal-admin/settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ maxOpenConversationsPerDept: 5, maxOpenConversationsTotal: 10 })
      .expect(200);

    const afterHoursConv = await request(app)
      .post('/api/portal/me/conversations')
      .set('Authorization', `Bearer ${mToken}`)
      .send({
        categoryId: generalCat.id,
        subject: 'After-Hours Away Notice Verification',
        message: 'Checking automated after-hours reply behavior.',
      })
      .expect(201);
    const awayConvId = afterHoursConv.body.conversation.id as number;
    expect(afterHoursConv.body.conversation.first_staff_response_at).toBeNull();

    const awayDetail1 = await request(app)
      .get(`/api/portal/me/conversations/${awayConvId}`)
      .set('Authorization', `Bearer ${mToken}`)
      .expect(200);
    const awayNotices1 = awayDetail1.body.messages.filter(
      (m: { sender_type: string; body: string }) => m.sender_type === 'system' && m.body === customAwayMessage
    );
    expect(awayNotices1.length).toBe(1);

    // Immediate second message within 12h must NOT duplicate the away notice
    const secondAfterHoursMsg = await request(app)
      .post(`/api/portal/me/conversations/${awayConvId}/messages`)
      .set('Authorization', `Bearer ${mToken}`)
      .send({ body: 'Follow-up message within 12 hours should not trigger duplicate away notice.' })
      .expect(201);
    expect(secondAfterHoursMsg.body.awayNotice).toBeNull();
    expect(firstAfterHoursMsg.status).toBe(201);

    const awayDetail2 = await request(app)
      .get(`/api/portal/me/conversations/${awayConvId}`)
      .set('Authorization', `Bearer ${mToken}`)
      .expect(200);
    const awayNotices2 = awayDetail2.body.messages.filter(
      (m: { sender_type: string; body: string }) => m.sender_type === 'system' && m.body === customAwayMessage
    );
    expect(awayNotices2.length).toBe(1);
    expect(awayDetail2.body.conversation.first_staff_response_at).toBeNull();
  });

  it('supports Phase 3 messenger delight, SLA badges, CSAT ratings/analytics, and bulk inbox actions with strict privacy walls', async () => {
    const memberLogin = await request(app)
      .post('/api/portal/auth/login')
      .send({ identifier: '09171112233', password: 'RotatedMemberPass!2026' })
      .expect(200);
    const mToken = memberLogin.body.token as string;

    // Fetch existing conversation messages (includes both public messages and internal_note)
    const staffBefore = await request(app)
      .get(`/api/internal/member-comms/conversations/${convId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(staffBefore.body.sla).toBeTruthy();
    expect(['on_track', 'at_risk', 'breached', 'met']).toContain(staffBefore.body.sla.state);

    // Ensure there is an internal_note and a public message
    const internalNoteRes = await request(app)
      .post(`/api/internal/member-comms/conversations/${convId}/reply`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        body: 'CONFIDENTIAL_PHASE3_INTERNAL_NOTE',
        visibility: 'internal_note',
      })
      .expect(201);
    const internalNoteId = internalNoteRes.body.message.id as number;

    const staffPublicRes = await request(app)
      .post(`/api/internal/member-comms/conversations/${convId}/reply`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        body: 'We have prepared your loan clearance voucher.',
        visibility: 'public',
      })
      .expect(201);
    const staffPublicMsgId = staffPublicRes.body.message.id as number;

    // 1. Quote-Reply + Privacy Wall:
    // Staff public reply MUST NOT quote an internal_note (400 CANNOT_QUOTE_INTERNAL_NOTE)
    const blockedPublicQuote = await request(app)
      .post(`/api/internal/member-comms/conversations/${convId}/reply`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        body: 'Attempt to leak internal note via quote',
        visibility: 'public',
        replyToMessageId: internalNoteId,
      })
      .expect(400);
    expect(blockedPublicQuote.body.code).toBe('CANNOT_QUOTE_INTERNAL_NOTE');

    // Member MUST NOT quote an internal_note (404)
    await request(app)
      .post(`/api/portal/me/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${mToken}`)
      .send({
        body: 'Trying to quote staff internal note',
        replyToMessageId: internalNoteId,
      })
      .expect(404);

    // Member quoting a public staff message succeeds & hydrates replyTo
    const memberQuoteRes = await request(app)
      .post(`/api/portal/me/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${mToken}`)
      .send({
        body: 'Thank you! Where can I pick up the clearance voucher?',
        replyToMessageId: staffPublicMsgId,
      })
      .expect(201);
    const memberQuoteMsgId = memberQuoteRes.body.message.id as number;

    // 2. Emoji Reactions + Privacy Wall:
    // Member reacting to internal_note is rejected (404)
    await request(app)
      .post(`/api/portal/me/messages/${internalNoteId}/reactions`)
      .set('Authorization', `Bearer ${mToken}`)
      .send({ emoji: '👍' })
      .expect(404);

    // Member reacts 👍 on staff public message
    const memberReactRes = await request(app)
      .post(`/api/portal/me/messages/${staffPublicMsgId}/reactions`)
      .set('Authorization', `Bearer ${mToken}`)
      .send({ emoji: '👍' })
      .expect(200);
    expect(memberReactRes.body.action).toBe('added');

    // Staff reacts ❤️ on member's quoted message
    const staffReactRes = await request(app)
      .post(`/api/internal/member-comms/messages/${memberQuoteMsgId}/reactions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ emoji: '❤️' })
      .expect(200);
    expect(staffReactRes.body.action).toBe('added');

    // Verify hydrated replyTo & reactions in Member Portal detail
    const memberDetail = await request(app)
      .get(`/api/portal/me/conversations/${convId}`)
      .set('Authorization', `Bearer ${mToken}`)
      .expect(200);
    const hydratedMemberQuote = memberDetail.body.messages.find(
      (m: { id: number }) => m.id === memberQuoteMsgId
    );
    expect(hydratedMemberQuote.replyTo).toBeTruthy();
    expect(hydratedMemberQuote.replyTo.id).toBe(staffPublicMsgId);
    expect(hydratedMemberQuote.reactions.some((r: { emoji: string; count: number }) => r.emoji === '❤️' && r.count === 1)).toBe(true);
    expect(JSON.stringify(memberDetail.body)).not.toContain('CONFIDENTIAL_PHASE3_INTERNAL_NOTE');

    // Toggling the same reaction removes it
    const memberUnreact = await request(app)
      .post(`/api/portal/me/messages/${staffPublicMsgId}/reactions`)
      .set('Authorization', `Bearer ${mToken}`)
      .send({ emoji: '👍' })
      .expect(200);
    expect(memberUnreact.body.action).toBe('removed');

    // 3. Post-Resolution CSAT Rating + Analytics:
    // Create a fresh open ticket and verify rating is blocked while open (409)
    const catsRes = await request(app).get('/api/portal/public/categories').expect(200);
    const generalCat = catsRes.body.categories.find((c: { slug: string }) => c.slug === 'general-inquiries');
    const csatConvRes = await request(app)
      .post('/api/portal/me/conversations')
      .set('Authorization', `Bearer ${mToken}`)
      .send({
        categoryId: generalCat.id,
        subject: 'CSAT & Bulk Action Verification Ticket',
        message: 'Testing post-resolution satisfaction rating and bulk inbox actions.',
      })
      .expect(201);
    const csatConvId = csatConvRes.body.conversation.id as number;

    const blockedCsat = await request(app)
      .post(`/api/portal/me/conversations/${csatConvId}/rating`)
      .set('Authorization', `Bearer ${mToken}`)
      .send({ rating: 5, feedback: 'Too early to rate' })
      .expect(409);
    expect(blockedCsat.body.code).toBe('CONVERSATION_NOT_RESOLVED');

    // Staff resolves the ticket
    await request(app)
      .post(`/api/internal/member-comms/conversations/${csatConvId}/status`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'resolved', resolutionSummary: 'Issue completely addressed.' })
      .expect(200);

    // Member submits 5-star rating with feedback
    const csatSubmit = await request(app)
      .post(`/api/portal/me/conversations/${csatConvId}/rating`)
      .set('Authorization', `Bearer ${mToken}`)
      .send({ rating: 5, feedback: 'Fast, clear, and courteous cooperative service!' })
      .expect(200);
    expect(csatSubmit.body.rating.rating).toBe(5);

    // Staff detail shows the CSAT rating & SLA 'met'
    const staffCsatDetail = await request(app)
      .get(`/api/internal/member-comms/conversations/${csatConvId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(staffCsatDetail.body.rating.rating).toBe(5);
    expect(staffCsatDetail.body.rating.feedback).toContain('courteous cooperative service');
    expect(staffCsatDetail.body.sla.state).toBe('met');

    // Member Services Analytics report includes CSAT metrics
    const analyticsRes = await request(app)
      .get('/api/reports/member-services?period=monthly')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(analyticsRes.body.csat).toBeTruthy();
    expect(analyticsRes.body.csat.totalRatings).toBeGreaterThanOrEqual(1);
    expect(analyticsRes.body.csat.averageRating).toBe(5);
    expect(analyticsRes.body.csat.distribution['5']).toBeGreaterThanOrEqual(1);

    // 4. Live SLA Inbox View + Bulk Inbox Actions
    const inboxRes = await request(app)
      .get('/api/internal/member-comms/inbox?view=all')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(typeof inboxRes.body.counts.sla_risk).toBe('number');
    expect(inboxRes.body.conversations.every((c: { sla?: unknown }) => Boolean(c.sla))).toBe(true);

    const labelsRes = await request(app)
      .get('/api/internal/member-comms/labels')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const bulkLabelId = labelsRes.body.labels[0].id as number;

    const bulkTagRes = await request(app)
      .post('/api/internal/member-comms/bulk-action')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        conversationIds: [convId, csatConvId],
        action: 'add_label',
        labelId: bulkLabelId,
      })
      .expect(200);
    expect(bulkTagRes.body.updatedCount).toBe(2);

    const bulkUnassignRes = await request(app)
      .post('/api/internal/member-comms/bulk-action')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        conversationIds: [convId, csatConvId],
        action: 'assign',
        employeeId: null,
      })
      .expect(200);
    expect(bulkUnassignRes.body.updatedCount).toBe(2);

    const checkTagged = await request(app)
      .get(`/api/internal/member-comms/conversations/${csatConvId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(checkTagged.body.labels.some((l: { id: number }) => l.id === bulkLabelId)).toBe(true);
    expect(checkTagged.body.history.some((h: { notes: string }) => h.notes.includes('Bulk returned to department queue'))).toBe(true);
  });

  it('replaces Savings with Collection, supports subcategory auto-subjects, Sukli remittance intake card, and Loan Assessment required payslip upload', async () => {
    const catsRes = await request(app).get('/api/portal/public/categories').expect(200);
    const categories = catsRes.body.categories as Array<{
      id: number;
      slug: string;
      name: string;
      department_name: string;
      subcategories?: Array<{ slug: string; name: string; requiresAttachment?: boolean }>;
    }>;

    // Savings category is replaced by Collection routed to Collection department
    expect(categories.some((c) => c.slug === 'savings')).toBe(false);
    const collectionCat = categories.find((c) => c.slug === 'collection');
    expect(collectionCat).toBeTruthy();
    expect(collectionCat!.name).toBe('Collection');
    expect(collectionCat!.department_name).toBe('Collection');

    const collectionSubSlugs = (collectionCat!.subcategories || []).map((s) => s.slug);
    expect(collectionSubSlugs).toEqual(
      expect.arrayContaining([
        'excess-payment-refund',
        'withdrawal',
        'share-capital',
        'savings',
        'payments',
        'loan-balance',
        'atm-card',
        'special-benefits',
      ])
    );

    const loansCat = categories.find((c) => c.slug === 'loans');
    expect(loansCat).toBeTruthy();
    const loanAssessSub = (loansCat!.subcategories || []).find((s) => s.slug === 'loan-assessment');
    expect(loanAssessSub?.requiresAttachment).toBe(true);

    // Register a fresh member for clean open-ticket quota
    const reg = await request(app)
      .post('/api/portal/auth/register')
      .send({
        fullName: 'Elena Ramos',
        mobileNumber: '09178889911',
        email: 'elena.ramos@example.com',
        password: 'StrongMemberPass!2026',
        confirmPassword: 'StrongMemberPass!2026',
        acceptTerms: true,
        acceptPrivacy: true,
      })
      .expect(201);
    const mToken = reg.body.token as string;
    await request(app)
      .post('/api/portal/auth/otp/verify')
      .set('Authorization', `Bearer ${mToken}`)
      .send({ channel: 'mobile', code: reg.body.otpChallenge.sandboxVerificationCode })
      .expect(200);
    await request(app)
      .post('/api/portal/me/membership-verification')
      .set('Authorization', `Bearer ${mToken}`)
      .send({
        membershipNumber: 'QP-2021-8841',
        dateOfBirth: '1988-05-15',
        branchOrOffice: 'Lucena Main Office',
      })
      .expect(200);
    await request(app)
      .post(`/api/internal/portal-admin/members/${reg.body.member.id}/verify`)
      .set('Authorization', `Bearer ${deptHeadToken}`)
      .send({ decision: 'approve', notes: 'Verified member for Collection and Loans chat testing' })
      .expect(200);

    // 1. Prohibited financial credential inside remittance card is rejected
    const badCredRes = await request(app)
      .post('/api/portal/me/conversations')
      .set('Authorization', `Bearer ${mToken}`)
      .send({
        categoryId: collectionCat!.id,
        subcategorySlug: 'excess-payment-refund',
        intakeFields: {
          fullName: 'Elena Ramos',
          employeeNumber: 'EMP-2026-8841',
          contactNumber: '09178889911',
          remittanceOption: 'GCash',
          remittanceDetails: '09178889911 ATM PIN 1234',
        },
      })
      .expect(400);
    expect(badCredRes.body.code).toBe('PROHIBITED_SENSITIVE_DATA');

    // 2. Excess Payment Refund (Sukli) succeeds WITHOUT manual subject or message
    const sukliRes = await request(app)
      .post('/api/portal/me/conversations')
      .set('Authorization', `Bearer ${mToken}`)
      .send({
        categoryId: collectionCat!.id,
        subcategorySlug: 'excess-payment-refund',
        intakeFields: {
          fullName: 'Elena Ramos',
          employeeNumber: 'EMP-2026-8841',
          contactNumber: '09178889911',
          remittanceOption: 'GCash',
          remittanceDetails: 'Elena Ramos - 09178889911',
          payrollPeriod: 'March 2026',
        },
      })
      .expect(201);

    expect(sukliRes.body.conversation.subject).toBe('Excess Payment Refund (Sukli)');
    expect(sukliRes.body.conversation.subcategory_slug).toBe('excess-payment-refund');
    expect(sukliRes.body.conversation.department_name).toBe('Collection');

    const sukliDetail = await request(app)
      .get(`/api/portal/me/conversations/${sukliRes.body.conversation.id}`)
      .set('Authorization', `Bearer ${mToken}`)
      .expect(200);
    const openingBody = String(sukliDetail.body.messages[0]?.body || '');
    expect(openingBody).toContain('EMP-2026-8841');
    expect(openingBody).toContain('GCash');
    expect(openingBody).toContain('March 2026');

    // 3. Loan Assessment without payslip attachment is blocked with ATTACHMENT_REQUIRED
    const missingPayslip = await request(app)
      .post('/api/portal/me/conversations')
      .set('Authorization', `Bearer ${mToken}`)
      .send({
        categoryId: loansCat!.id,
        subcategorySlug: 'loan-assessment',
        intakeFields: {
          fullName: 'Elena Ramos',
          employeeNumber: 'EMP-2026-8841',
          preferredLoanType: 'Regular Loan - VSATM',
        },
      })
      .expect(400);
    expect(missingPayslip.body.code).toBe('ATTACHMENT_REQUIRED');

    // 4. Loan Assessment WITH valid PDF latest payslip succeeds atomically and auto-generates subject
    const pdfPayload = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');
    const loanAssessRes = await request(app)
      .post('/api/portal/me/conversations')
      .set('Authorization', `Bearer ${mToken}`)
      .field('categoryId', String(loansCat!.id))
      .field('subcategorySlug', 'loan-assessment')
      .field(
        'intakeFields',
        JSON.stringify({
          fullName: 'Elena Ramos',
          employeeNumber: 'EMP-2026-8841',
          preferredLoanType: 'Regular Loan - VSATM',
          desiredAmount: '200,000',
        })
      )
      .attach('files', pdfPayload, { filename: 'latest-payslip-march.pdf', contentType: 'application/pdf' })
      .expect(201);

    expect(loanAssessRes.body.conversation.subject).toBe('Loan Assessment — Regular Loan - VSATM');
    expect(loanAssessRes.body.conversation.subcategory_slug).toBe('loan-assessment');
    expect(loanAssessRes.body.attachments).toHaveLength(1);
    expect(loanAssessRes.body.attachments[0].original_filename).toBe('latest-payslip-march.pdf');

    const loanDetail = await request(app)
      .get(`/api/portal/me/conversations/${loanAssessRes.body.conversation.id}`)
      .set('Authorization', `Bearer ${mToken}`)
      .expect(200);
    expect(loanDetail.body.attachments).toHaveLength(1);
    expect(String(loanDetail.body.messages[0]?.body || '')).toContain('latest-payslip-march.pdf');
  });

  it('saves Employee Number on member profile, posts single-thread Remittance Released cards, and bulk-dispatches CSV remittances per member', async () => {
    // 1. Login as Elena Ramos (created in previous test) and confirm auto-captured Employee Number
    const elenaLogin = await request(app)
      .post('/api/portal/auth/login')
      .send({ identifier: '09178889911', password: 'StrongMemberPass!2026' })
      .expect(200);
    const elenaToken = elenaLogin.body.token as string;
    const elenaMemberId = elenaLogin.body.member.id as number;

    const elenaProfileBefore = await request(app)
      .get('/api/portal/me/profile')
      .set('Authorization', `Bearer ${elenaToken}`)
      .expect(200);
    expect(elenaProfileBefore.body.member.employeeNumber).toBe('EMP-2026-8841');

    // Update Employee Number via PATCH /profile + ensure prohibited credential is rejected
    const badEmpNo = await request(app)
      .patch('/api/portal/me/profile')
      .set('Authorization', `Bearer ${elenaToken}`)
      .send({ employeeNumber: 'ATM PIN 9988' })
      .expect(400);
    expect(badEmpNo.body.code).toBe('PROHIBITED_SENSITIVE_DATA');

    const updatedProfile = await request(app)
      .patch('/api/portal/me/profile')
      .set('Authorization', `Bearer ${elenaToken}`)
      .send({ employeeNumber: 'EMP-2026-9901' })
      .expect(200);
    expect(updatedProfile.body.profile.employee_number).toBe('EMP-2026-9901');

    // Register a second verified member for multi-member bulk remittance dispatch
    const marcoReg = await request(app)
      .post('/api/portal/auth/register')
      .send({
        fullName: 'Marco Villanueva',
        mobileNumber: '09175554433',
        email: 'marco.villanueva@example.com',
        password: 'StrongMemberPass!2026',
        confirmPassword: 'StrongMemberPass!2026',
        acceptTerms: true,
        acceptPrivacy: true,
      })
      .expect(201);
    const marcoToken = marcoReg.body.token as string;
    const marcoMemberId = marcoReg.body.member.id as number;
    await request(app)
      .post('/api/portal/auth/otp/verify')
      .set('Authorization', `Bearer ${marcoToken}`)
      .send({ channel: 'mobile', code: marcoReg.body.otpChallenge.sandboxVerificationCode })
      .expect(200);

    // Locate Elena's open Sukli & Loan Assessment conversations
    const elenaConvsRes = await request(app)
      .get('/api/portal/me/conversations')
      .set('Authorization', `Bearer ${elenaToken}`)
      .expect(200);
    const elenaConvs = elenaConvsRes.body.conversations as Array<{ id: number; subcategory_slug?: string; subject: string }>;
    const sukliConv = elenaConvs.find((c) => c.subcategory_slug === 'excess-payment-refund' || c.subject.includes('Sukli'));
    const loanConv = elenaConvs.find((c) => c.subcategory_slug === 'loan-assessment' || c.subject.includes('Loan Assessment'));
    expect(sukliConv).toBeTruthy();
    expect(loanConv).toBeTruthy();

    // Verify staff thread detail exposes employee_number, intake_data_json, and payslip attachment for Loan Calculator viewer
    const staffLoanThread = await request(app)
      .get(`/api/internal/member-comms/conversations/${loanConv!.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(staffLoanThread.body.conversation.employee_number).toBe('EMP-2026-9901');
    expect(staffLoanThread.body.conversation.intake_data_json).toContain('Regular Loan - VSATM');
    expect(staffLoanThread.body.attachments.length).toBe(1);
    const payslipAttId = staffLoanThread.body.attachments[0].id as number;
    const payslipDownload = await request(app)
      .get(`/api/internal/member-comms/attachments/${payslipAttId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(payslipDownload.headers['content-type']).toContain('application/pdf');

    // 2. Single-Thread Remittance Released Confirmation Card
    const singleRemitRes = await request(app)
      .post(`/api/internal/member-comms/conversations/${sukliConv!.id}/remittance-confirmation`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        voucherNumber: 'CV-2026-101',
        grossAmount: 5500,
        transactionFee: 150,
        netAmount: 5350,
        referenceNumber: 'REF-SINGLE-001',
        recipientName: 'Elena Ramos',
        senderName: 'QPSTEMPC Collection Desk',
        remittanceChannel: 'Palawan Express',
        notes: 'Present one valid government ID when claiming.',
        markResolved: false,
      })
      .expect(201);
    expect(singleRemitRes.body.remittance.voucher_number).toBe('CV-2026-101');
    expect(singleRemitRes.body.remittance.net_amount).toBe(5350);

    // Verify member sees the structured RemittanceConfirmationCard on the thread + notification
    const elenaSukliDetail = await request(app)
      .get(`/api/portal/me/conversations/${sukliConv!.id}`)
      .set('Authorization', `Bearer ${elenaToken}`)
      .expect(200);
    const remitMsg = (elenaSukliDetail.body.messages as Array<{ remittanceConfirmation?: { voucher_number: string; gross_amount: number; transaction_fee: number; net_amount: number; reference_number: string; sender_name: string } | null }>).find(
      (m) => Boolean(m.remittanceConfirmation)
    );
    expect(remitMsg?.remittanceConfirmation).toBeTruthy();
    expect(remitMsg!.remittanceConfirmation!.voucher_number).toBe('CV-2026-101');
    expect(remitMsg!.remittanceConfirmation!.gross_amount).toBe(5500);
    expect(remitMsg!.remittanceConfirmation!.transaction_fee).toBe(150);
    expect(remitMsg!.remittanceConfirmation!.net_amount).toBe(5350);
    expect(remitMsg!.remittanceConfirmation!.reference_number).toBe('REF-SINGLE-001');
    expect(remitMsg!.remittanceConfirmation!.sender_name).toBe('QPSTEMPC Collection Desk');

    const elenaNotifs = await request(app)
      .get('/api/portal/me/notifications')
      .set('Authorization', `Bearer ${elenaToken}`)
      .expect(200);
    expect(
      (elenaNotifs.body.notifications as Array<{ title: string; body: string }>).some(
        (n) => n.title.includes('Remittance Released') && n.body.includes('REF-SINGLE-001')
      )
    ).toBe(true);

    // 3. Bulk Remittance CSV Upload Preview (exact column headers: voucher,GROSS AMOUNT,Transaction Fee,reference number,NAME,AMOUNT,sender)
    const csvContent = [
      'voucher,GROSS AMOUNT,Transaction Fee,reference number,NAME,AMOUNT,sender',
      'CV-2026-201,5000,100,REF-SINGLE-001,"Ramos, Elena",4900,QPSTEMPC Treasury',
      'CV-2026-202,3200,50,REF-BULK-002,Marco Villanueva,3150,QPSTEMPC Treasury',
      'CV-2026-203,1500,25,REF-BULK-003,Unmatched Person,1475,QPSTEMPC Treasury',
    ].join('\n');

    const previewRes = await request(app)
      .post('/api/internal/member-comms/remittances/bulk-preview')
      .set('Authorization', `Bearer ${adminToken}`)
      .attach('file', Buffer.from(csvContent, 'utf8'), {
        filename: 'remittance-release-april.csv',
        contentType: 'text/csv',
      })
      .expect(200);

    expect(previewRes.body.summary.totalRows).toBe(3);
    expect(previewRes.body.summary.matchedCount).toBe(2);
    expect(previewRes.body.summary.unmatchedCount).toBe(1);
    expect(previewRes.body.summary.duplicateCount).toBe(1);

    const previewRows = previewRes.body.rows as Array<{
      rowNumber: number;
      voucherNumber: string;
      grossAmount: number;
      transactionFee: number;
      netAmount: number;
      referenceNumber: string;
      matchStatus: string;
      matchedMemberId: number | null;
      activeCollectionConvId: number | null;
      duplicateReference: boolean;
    }>;
    const elenaRow = previewRows[0];
    const marcoRow = previewRows[1];
    const unmatchedRow = previewRows[2];

    expect(elenaRow.matchStatus).toBe('matched');
    expect(elenaRow.matchedMemberId).toBe(elenaMemberId);
    expect(elenaRow.activeCollectionConvId).toBe(sukliConv!.id);
    expect(elenaRow.duplicateReference).toBe(true);

    expect(marcoRow.matchStatus).toBe('matched');
    expect(marcoRow.matchedMemberId).toBe(marcoMemberId);
    expect(marcoRow.activeCollectionConvId).toBeNull();
    expect(marcoRow.duplicateReference).toBe(false);
    expect(marcoRow.netAmount).toBe(3150);

    expect(unmatchedRow.matchStatus).toBe('unmatched');

    // 4. Bulk Dispatch to matched members (reusing Elena's open Collection thread & auto-opening Marco's Collection thread)
    const sendRes = await request(app)
      .post('/api/internal/member-comms/remittances/bulk-send')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        filename: 'remittance-release-april.csv',
        totalUploadedRows: 3,
        autoResolveOpenThread: false,
        rows: [
          {
            memberId: elenaMemberId,
            voucherNumber: 'CV-2026-201',
            grossAmount: 5000,
            transactionFee: 100,
            netAmount: 4900,
            referenceNumber: 'REF-BULK-001',
            recipientName: 'Elena Ramos',
            senderName: 'QPSTEMPC Treasury',
          },
          {
            memberId: marcoMemberId,
            voucherNumber: 'CV-2026-202',
            grossAmount: 3200,
            transactionFee: 50,
            netAmount: 3150,
            referenceNumber: 'REF-BULK-002',
            recipientName: 'Marco Villanueva',
            senderName: 'QPSTEMPC Treasury',
          },
        ],
      })
      .expect(201);

    expect(sendRes.body.batchCode).toMatch(/^REMB-/);
    expect(sendRes.body.sentCount).toBe(2);
    expect(sendRes.body.skippedCount).toBe(1);

    // Marco automatically received a new Collection thread containing his structured Remittance Released card
    const marcoConvsRes = await request(app)
      .get('/api/portal/me/conversations')
      .set('Authorization', `Bearer ${marcoToken}`)
      .expect(200);
    expect(marcoConvsRes.body.conversations.length).toBe(1);
    const marcoConvId = marcoConvsRes.body.conversations[0].id as number;
    expect(marcoConvsRes.body.conversations[0].department_name).toBe('Collection');

    const marcoThread = await request(app)
      .get(`/api/portal/me/conversations/${marcoConvId}`)
      .set('Authorization', `Bearer ${marcoToken}`)
      .expect(200);
    const marcoCard = marcoThread.body.messages[0]?.remittanceConfirmation;
    expect(marcoCard).toBeTruthy();
    expect(marcoCard.voucher_number).toBe('CV-2026-202');
    expect(marcoCard.gross_amount).toBe(3200);
    expect(marcoCard.transaction_fee).toBe(50);
    expect(marcoCard.net_amount).toBe(3150);
    expect(marcoCard.reference_number).toBe('REF-BULK-002');
    expect(marcoCard.sender_name).toBe('QPSTEMPC Treasury');

    // Batch history endpoint lists the dispatched batch
    const batchesRes = await request(app)
      .get('/api/internal/member-comms/remittances/batches')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(
      (batchesRes.body.batches as Array<{ batch_code: string; sent_count: number }>).some(
        (b) => b.batch_code === sendRes.body.batchCode && b.sent_count === 2
      )
    ).toBe(true);
  });

  it('enforces tightened restrictions for unverified accounts (pre-OTP gate, Loans/Collection lock, 1-ticket cap, and 10 MB storage cap)', async () => {
    const pubCats = await request(app).get('/api/portal/public/categories').expect(200);
    const cats = pubCats.body.categories as Array<{ id: number; slug: string; requires_verified_member: number }>;
    const loansCat = cats.find((c) => c.slug === 'loans')!;
    const collectionCat = cats.find((c) => c.slug === 'collection')!;
    const membershipCat = cats.find((c) => c.slug === 'membership')!;
    const webtechCat = cats.find((c) => c.slug === 'webtech')!;

    expect(loansCat.requires_verified_member).toBe(1);
    expect(collectionCat.requires_verified_member).toBe(1);
    expect(membershipCat.requires_verified_member).toBe(0);
    expect(webtechCat.requires_verified_member).toBe(0);

    // Register a fresh pre-OTP account ('registered')
    const regUnv = await request(app)
      .post('/api/portal/auth/register')
      .send({
        fullName: 'Rosa Pendiente',
        mobileNumber: '09176667788',
        email: 'rosa.pending@example.com',
        password: 'MemberPass!2026',
        confirmPassword: 'MemberPass!2026',
        acceptTerms: true,
        acceptPrivacy: true,
      })
      .expect(201);
    const unvToken = regUnv.body.token as string;
    const unvId = regUnv.body.member.id as number;
    const unvOtp = regUnv.body.otpChallenge.sandboxVerificationCode as string;

    // 1. Pre-OTP ('registered') user is blocked from starting conversations, messaging, or uploading files
    const preOtpConv = await request(app)
      .post('/api/portal/me/conversations')
      .set('Authorization', `Bearer ${unvToken}`)
      .send({
        categoryId: membershipCat.id,
        subject: 'Help verifying',
        message: 'Can I message before OTP?',
      })
      .expect(403);
    expect(preOtpConv.body.code).toBe('CONTACT_VERIFICATION_REQUIRED');

    const preOtpMsg = await request(app)
      .post(`/api/portal/me/conversations/${convId}/messages`)
      .set('Authorization', `Bearer ${unvToken}`)
      .send({ body: 'Pre-OTP reply attempt' })
      .expect(403);
    expect(preOtpMsg.body.code).toBe('CONTACT_VERIFICATION_REQUIRED');

    const validPdf = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n');
    const preOtpAtt = await request(app)
      .post(`/api/portal/me/conversations/${convId}/attachments`)
      .set('Authorization', `Bearer ${unvToken}`)
      .attach('file', validPdf, { filename: 'pre-otp.pdf', contentType: 'application/pdf' })
      .expect(403);
    expect(preOtpAtt.body.code).toBe('CONTACT_VERIFICATION_REQUIRED');

    // Verify OTP -> now 'contact_verified' (still unverified member)
    await request(app)
      .post('/api/portal/auth/otp/verify')
      .set('Authorization', `Bearer ${unvToken}`)
      .send({ channel: 'mobile', code: unvOtp })
      .expect(200);

    // Dashboard & Conversations report effective unverified caps (1 active ticket, 10 MB quota)
    const dashUnv = await request(app)
      .get('/api/portal/me/dashboard')
      .set('Authorization', `Bearer ${unvToken}`)
      .expect(200);
    expect(dashUnv.body.policy.storageQuotaBytes).toBe(10 * 1024 * 1024);
    expect(dashUnv.body.policy.maxOpenConversationsTotal).toBe(1);
    expect(dashUnv.body.policy.isUnverifiedCap).toBe(true);

    // 2. Contact-verified but unverified member is blocked from Loans and Collection chats
    const loansBlocked = await request(app)
      .post('/api/portal/me/conversations')
      .set('Authorization', `Bearer ${unvToken}`)
      .send({
        categoryId: loansCat.id,
        subject: 'Loan inquiry',
        message: 'Checking loan rates',
      })
      .expect(403);
    expect(loansBlocked.body.code).toBe('MEMBERSHIP_VERIFICATION_REQUIRED');

    const collectionBlocked = await request(app)
      .post('/api/portal/me/conversations')
      .set('Authorization', `Bearer ${unvToken}`)
      .send({
        categoryId: collectionCat.id,
        subject: 'Sukli inquiry',
        message: 'Checking sukli',
      })
      .expect(403);
    expect(collectionBlocked.body.code).toBe('MEMBERSHIP_VERIFICATION_REQUIRED');

    // Allowed to open 1 Membership inquiry
    const memConvRes = await request(app)
      .post('/api/portal/me/conversations')
      .set('Authorization', `Bearer ${unvToken}`)
      .send({
        categoryId: membershipCat.id,
        subject: 'Verification assistance',
        message: 'How do I verify my DepEd membership?',
      })
      .expect(201);
    const unvConvId = memConvRes.body.conversation.id as number;

    // 3a. Unverified 1-active-conversation cap blocks a 2nd conversation even in a different open department (WebTech)
    const secondBlocked = await request(app)
      .post('/api/portal/me/conversations')
      .set('Authorization', `Bearer ${unvToken}`)
      .send({
        categoryId: webtechCat.id,
        subject: 'Second open ticket',
        message: 'Opening another thread while unverified',
      })
      .expect(409);
    expect(secondBlocked.body.code).toBe('OPEN_TICKET_LIMIT_TOTAL');
    expect(secondBlocked.body.limit).toBe(1);

    // 3b. Unverified 10 MB storage cap enforced (simulate 10 MB already used, even though raw DB quota is 50 MB)
    db.prepare('UPDATE member_accounts SET storage_used_bytes = ? WHERE id = ?').run(
      10 * 1024 * 1024 - 10,
      unvId
    );
    const quotaBlocked = await request(app)
      .post(`/api/portal/me/conversations/${unvConvId}/attachments`)
      .set('Authorization', `Bearer ${unvToken}`)
      .attach('file', validPdf, { filename: 'over-unverified-cap.pdf', contentType: 'application/pdf' })
      .expect(413);
    expect(quotaBlocked.body.code).toBe('QUOTA_EXCEEDED');

    // Once Rosa submits membership verification and Membership approves, full 50 MB quota, multi-ticket limits, and Loans/Collection unlock automatically
    await request(app)
      .post('/api/portal/me/membership-verification')
      .set('Authorization', `Bearer ${unvToken}`)
      .send({
        membershipNumber: 'QP-2024-5433',
        dateOfBirth: '1991-09-20',
        branchOrOffice: 'Lucena Main Office',
      })
      .expect(200);
    await request(app)
      .post(`/api/internal/portal-admin/members/${unvId}/verify`)
      .set('Authorization', `Bearer ${deptHeadToken}`)
      .send({ decision: 'approve', notes: 'Verified in cooperative registry' })
      .expect(200);

    const dashVerified = await request(app)
      .get('/api/portal/me/dashboard')
      .set('Authorization', `Bearer ${unvToken}`)
      .expect(200);
    expect(dashVerified.body.policy.storageQuotaBytes).toBe(50 * 1024 * 1024);
    expect(dashVerified.body.policy.isUnverifiedCap).toBe(false);

    // Same attachment upload now succeeds under the unlocked 50 MB verified quota
    await request(app)
      .post(`/api/portal/me/conversations/${unvConvId}/attachments`)
      .set('Authorization', `Bearer ${unvToken}`)
      .attach('file', validPdf, { filename: 'verified-upload.pdf', contentType: 'application/pdf' })
      .expect(201);

    // Loans inquiry now succeeds for the verified member
    await request(app)
      .post('/api/portal/me/conversations')
      .set('Authorization', `Bearer ${unvToken}`)
      .send({
        categoryId: loansCat.id,
        subject: 'Verified Loan Inquiry',
        message: 'Now verified and inquiring about salary loan.',
      })
      .expect(201);
  });
});



