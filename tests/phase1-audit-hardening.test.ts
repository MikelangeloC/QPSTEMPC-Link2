import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/server/app.ts';
import { getConfig, type AppConfig } from '../src/server/config.ts';
import { openDatabase, type AppDb } from '../src/server/db/connection.ts';
import { runMigrationsAndSeed } from '../src/server/db/migrations.ts';
import { hashPassword } from '../src/server/security/crypto.ts';
import { runAutomationSweep } from '../src/server/services/automationScheduler.ts';

describe('Phase 1 Audit Remediation & Security Hardening', () => {
  let tmpDir: string;
  let db: AppDb;
  let config: AppConfig;
  let app: ReturnType<typeof createApp>;

  let adminToken: string;
  let loansEmpToken: string;
  let misEmpToken: string;
  let colEmpToken: string;
  let forceResetToken: string;

  let loansDeptId: number;
  let misDeptId: number;
  let colDeptId: number;

  let memberAId: number;
  let memberBId: number;
  let memberAConvId: number;
  let memberBConvId: number;
  let memberAToken: string;
  let memberACookie: string;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qpstempc-phase1-audit-'));
    config = getConfig({
      nodeEnv: 'test',
      databasePath: path.join(tmpDir, 'test.sqlite'),
      storageRoot: path.join(tmpDir, 'uploads'),
      backupDir: path.join(tmpDir, 'backups'),
      allowSandboxRecoveryOtp: false,
    });
    db = openDatabase(config.databasePath);
    runMigrationsAndSeed(db);
    app = createApp(db, config);

    // 1. Bootstrap Sys Admin
    const claim = await request(app)
      .post('/api/auth/bootstrap')
      .send({
        fullName: 'Phase1 Admin',
        email: 'phase1.admin@qpstempc.org',
        employeeCode: 'EMP-P001',
        password: 'StrongAdminPassword!2026',
      })
      .expect(201);
    adminToken = claim.body.token;

    const rolesRes = await request(app)
      .get('/api/admin/roles')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const employeeRoleId = rolesRes.body.roles.find((r: { code: string }) => r.code === 'employee').id;

    const deptsRes = await request(app)
      .get('/api/org/departments')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    loansDeptId = deptsRes.body.departments.find((d: { code: string }) => d.code === 'LON').id;
    misDeptId = deptsRes.body.departments.find((d: { code: string }) => d.code === 'MIS').id;
    colDeptId = deptsRes.body.departments.find((d: { code: string }) => d.code === 'COL').id;

    // 2. Provision Loans, MIS, Collection, and mustChangePassword staff users
    const createUser = async (payload: {
      employeeCode: string;
      fullName: string;
      email: string;
      initialPassword: string;
      primaryDepartmentId: number;
      mustChangePassword: boolean;
    }) => {
      await request(app)
        .post('/api/admin/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ ...payload, roleId: employeeRoleId })
        .expect(201);
      const login = await request(app)
        .post('/api/auth/login')
        .send({ email: payload.email, password: payload.initialPassword })
        .expect(200);
      return login.body.token as string;
    };

    loansEmpToken = await createUser({
      employeeCode: 'EMP-LON-1',
      fullName: 'Loans Staff One',
      email: 'lon1@qpstempc.org',
      initialPassword: 'LoansPassword!2026',
      primaryDepartmentId: loansDeptId,
      mustChangePassword: false,
    });

    misEmpToken = await createUser({
      employeeCode: 'EMP-MIS-1',
      fullName: 'MIS Staff One',
      email: 'mis1@qpstempc.org',
      initialPassword: 'MisPassword!2026',
      primaryDepartmentId: misDeptId,
      mustChangePassword: false,
    });

    colEmpToken = await createUser({
      employeeCode: 'EMP-COL-1',
      fullName: 'Collection Staff One',
      email: 'col1@qpstempc.org',
      initialPassword: 'ColPassword!2026',
      primaryDepartmentId: colDeptId,
      mustChangePassword: false,
    });

    forceResetToken = await createUser({
      employeeCode: 'EMP-RST-1',
      fullName: 'New Staff Pending Reset',
      email: 'reset1@qpstempc.org',
      initialPassword: 'TempPassword!2026',
      primaryDepartmentId: misDeptId,
      mustChangePassword: true,
    });

    // 3. Seed two verified members + conversations
    const pwHash = hashPassword('MemberPass!2026');
    const insA = db
      .prepare(
        `INSERT INTO member_accounts (
          member_code, mobile_number, email, password_hash, full_name,
          membership_number, date_of_birth, branch_or_office, occupation_or_agency,
          account_status, mobile_verified, email_verified
        ) VALUES ('MBR-2026-9101', '+639179990101', 'member.a@deped.gov.ph', ?, 'Elena Ramos', 'QP-2020-9101', '1988-03-10', 'Lucena Main', 'DepEd Quezon', 'verified_member', 1, 1)`
      )
      .run(pwHash);
    memberAId = Number(insA.lastInsertRowid);

    const insB = db
      .prepare(
        `INSERT INTO member_accounts (
          member_code, mobile_number, email, password_hash, full_name,
          membership_number, date_of_birth, branch_or_office, occupation_or_agency,
          account_status, mobile_verified, email_verified
        ) VALUES ('MBR-2026-9102', '+639179990102', 'member.b@deped.gov.ph', ?, 'Marco Villanueva', 'QP-2020-9102', '1990-07-22', 'Tayabas Branch', 'DepEd Quezon', 'verified_member', 1, 1)`
      )
      .run(pwHash);
    memberBId = Number(insB.lastInsertRowid);

    const loansCat = db
      .prepare("SELECT id, default_department_id FROM portal_inquiry_categories WHERE slug = 'loans'")
      .get() as { id: number; default_department_id: number };

    memberAConvId = Number(
      db
        .prepare(
          `INSERT INTO member_conversations (conversation_code, member_id, category_id, assigned_department_id, subject, status, priority)
           VALUES ('CONV-2026-9101', ?, ?, ?, 'Member A Loan Inquiry', 'assigned', 'medium')`
        )
        .run(memberAId, loansCat.id, loansCat.default_department_id).lastInsertRowid
    );

    memberBConvId = Number(
      db
        .prepare(
          `INSERT INTO member_conversations (conversation_code, member_id, category_id, assigned_department_id, subject, status, priority)
           VALUES ('CONV-2026-9102', ?, ?, ?, 'Member B Loan Inquiry', 'assigned', 'medium')`
        )
        .run(memberBId, loansCat.id, loansCat.default_department_id).lastInsertRowid
    );

    const mLogin = await request(app)
      .post('/api/portal/auth/login')
      .send({ identifier: 'member.a@deped.gov.ph', password: 'MemberPass!2026' })
      .expect(200);
    memberAToken = mLogin.body.token;
    const rawCookies = mLogin.headers['set-cookie'] as unknown as string[] | undefined;
    memberACookie = (rawCookies || []).map((c) => c.split(';')[0]).join('; ');
  });

  afterAll(() => {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('enforces mustChangePassword server-side and unlocks access after password rotation', async () => {
    // Blocked on operational APIs while mustChangePassword is true
    const blocked = await request(app)
      .get('/api/tasks')
      .set('Authorization', `Bearer ${forceResetToken}`)
      .expect(403);
    expect(blocked.body.code).toBe('PASSWORD_CHANGE_REQUIRED');

    // Allowed on /api/auth/me and /api/auth/change-password
    const me = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${forceResetToken}`)
      .expect(200);
    expect(me.body.user.mustChangePassword).toBe(true);

    await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${forceResetToken}`)
      .send({ currentPassword: 'TempPassword!2026', newPassword: 'RotatedStrongPassword!2026' })
      .expect(200);

    // Re-login after rotation and verify full API access is restored
    const relogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'reset1@qpstempc.org', password: 'RotatedStrongPassword!2026' })
      .expect(200);
    await request(app)
      .get('/api/tasks')
      .set('Authorization', `Bearer ${relogin.body.token}`)
      .expect(200);
  });

  it('prevents cross-member loan assessment posting and scopes assessment history & DOB visibility', async () => {
    // Loans officer saves an assessment for Member A
    const saveRes = await request(app)
      .post('/api/loans/assessments')
      .set('Authorization', `Bearer ${loansEmpToken}`)
      .send({
        memberId: memberAId,
        conversationId: memberAConvId,
        memberCode: 'MBR-2026-9101',
        memberName: 'Elena Ramos',
        borrowerAge: 38,
        borrowerCategory: 'Member',
        productId: 'LEGACY-REGULAR-APDS',
        grossAmount: 100000,
        termMonths: 36,
        annualInterestRatePercent: 9.66,
        monthlyNetPay: 22000,
        existingShareCapital: 30000,
        outstandingLoanBalance: 0,
      })
      .expect(201);
    const assessmentId = saveRes.body.id as number;

    // Loans officer CANNOT post Member A's assessment into Member B's conversation
    const mismatch = await request(app)
      .post(`/api/loans/assessments/${assessmentId}/post-to-chat`)
      .set('Authorization', `Bearer ${loansEmpToken}`)
      .send({
        conversationId: memberBConvId,
        visibility: 'public',
        messageBody: saveRes.body.chatSummary,
      })
      .expect(403);
    expect(mismatch.body.code).toBe('MEMBER_MISMATCH');

    // MIS employee CANNOT read Loans officer's assessment detail
    await request(app)
      .get(`/api/loans/assessments/${assessmentId}`)
      .set('Authorization', `Bearer ${misEmpToken}`)
      .expect(403);

    // MIS employee searching member does NOT receive raw date_of_birth
    const misSearch = await request(app)
      .get(`/api/loans/members/search?memberId=${memberAId}`)
      .set('Authorization', `Bearer ${misEmpToken}`)
      .expect(200);
    expect(misSearch.body.members[0].date_of_birth).toBe('');

    // Loans officer CAN post Member A's assessment to Member A's conversation
    await request(app)
      .post(`/api/loans/assessments/${assessmentId}/post-to-chat`)
      .set('Authorization', `Bearer ${loansEmpToken}`)
      .send({
        conversationId: memberAConvId,
        visibility: 'public',
        messageBody: saveRes.body.chatSummary,
      })
      .expect(201);

    // Member A's RA 10173 data export now includes loanAssessments
    const exportRes = await request(app)
      .get('/api/portal/me/data-export')
      .set('Authorization', `Bearer ${memberAToken}`)
      .expect(200);
    expect(Array.isArray(exportRes.body.loanAssessments)).toBe(true);
    expect(exportRes.body.loanAssessments.some((a: { id: number }) => a.id === assessmentId)).toBe(true);
  });

  it('restricts bulk remittances to authorized finance/leadership staff and omits bulk memberDirectory PII dump', async () => {
    const csv = [
      'voucher,GROSS AMOUNT,Transaction Fee,reference number,NAME,AMOUNT,sender',
      'CV-2026-881,4000,50,REF-P1-001,Elena Ramos,3950,QPSTEMPC Treasury',
    ].join('\n');

    // MIS employee is blocked from bulk remittance preview, search, and batches
    await request(app)
      .post('/api/internal/member-comms/remittances/bulk-preview')
      .set('Authorization', `Bearer ${misEmpToken}`)
      .attach('file', Buffer.from(csv, 'utf8'), { filename: 'remit.csv', contentType: 'text/csv' })
      .expect(403);

    await request(app)
      .get('/api/internal/member-comms/remittances/member-search?q=Elena')
      .set('Authorization', `Bearer ${misEmpToken}`)
      .expect(403);

    // Collection staff IS authorized, receives matched preview WITHOUT full memberDirectory dump, and masked mobile
    const preview = await request(app)
      .post('/api/internal/member-comms/remittances/bulk-preview')
      .set('Authorization', `Bearer ${colEmpToken}`)
      .attach('file', Buffer.from(csv, 'utf8'), { filename: 'remit.csv', contentType: 'text/csv' })
      .expect(200);
    expect(preview.body.memberDirectory).toBeUndefined();
    expect(preview.body.rows[0].matchedMemberId).toBe(memberAId);
    expect(preview.body.rows[0].candidates[0].mobileNumber).toContain('****');

    const search = await request(app)
      .get('/api/internal/member-comms/remittances/member-search?q=Marco')
      .set('Authorization', `Bearer ${colEmpToken}`)
      .expect(200);
    expect(search.body.members).toHaveLength(1);
    expect(search.body.members[0].fullName).toBe('Marco Villanueva');
    expect(search.body.members[0].mobileNumber).toContain('****');
  });

  it('isolates department/project channels and scopes cross-department workspace operational data', async () => {
    const loansChannel = db
      .prepare("SELECT id FROM channels WHERE department_id = ? AND channel_type = 'department' LIMIT 1")
      .get(loansDeptId) as { id: number };

    // MIS employee CANNOT read or post in Loans department channel
    await request(app)
      .get(`/api/collab/channels/${loansChannel.id}/messages`)
      .set('Authorization', `Bearer ${misEmpToken}`)
      .expect(403);
    await request(app)
      .post(`/api/collab/channels/${loansChannel.id}/messages`)
      .set('Authorization', `Bearer ${misEmpToken}`)
      .send({ body: 'Unauthorized cross-dept post' })
      .expect(403);

    // Loans employee CAN read and post in Loans department channel
    await request(app)
      .post(`/api/collab/channels/${loansChannel.id}/messages`)
      .set('Authorization', `Bearer ${loansEmpToken}`)
      .send({ body: 'Authorized Loans workspace message' })
      .expect(201);

    // Create a Loans task and verify MIS viewing Loans workspace gets scoped empty operational arrays
    await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${loansEmpToken}`)
      .send({ title: 'Loans Private Queue Task', departmentId: loansDeptId })
      .expect(201);

    const misWs = await request(app)
      .get(`/api/departments/${loansDeptId}/workspace`)
      .set('Authorization', `Bearer ${misEmpToken}`)
      .expect(200);
    expect(misWs.body.isScopedOverview).toBe(true);
    expect(misWs.body.tasks).toEqual([]);
    expect(misWs.body.records).toEqual([]);
    expect(misWs.body.meetings).toEqual([]);

    const loansWs = await request(app)
      .get(`/api/departments/${loansDeptId}/workspace`)
      .set('Authorization', `Bearer ${loansEmpToken}`)
      .expect(200);
    expect(loansWs.body.isScopedOverview).toBe(false);
    expect(loansWs.body.tasks.length).toBeGreaterThanOrEqual(1);
  });

  it('serves verified_members announcements to cookie-authenticated members, enforces audit_logs immutability, and hardens downloads & SEO host headers', async () => {
    // 1. Verified-only announcement visible via HttpOnly member cookie (without Bearer header)
    await request(app)
      .post('/api/internal/portal-admin/announcements')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Verified Dividend Schedule 2026',
        summary: 'Verified members only notice',
        body: 'Dividend schedule details for verified cooperative members.',
        audience: 'verified_members',
        priority: 'important',
        approvalStatus: 'published',
      })
      .expect(201);

    const anonAnns = await request(app).get('/api/portal/public/announcements').expect(200);
    expect(
      anonAnns.body.announcements.some((a: { title: string }) => a.title === 'Verified Dividend Schedule 2026')
    ).toBe(false);

    const cookieAnns = await request(app)
      .get('/api/portal/public/announcements')
      .set('Cookie', memberACookie)
      .expect(200);
    expect(
      cookieAnns.body.announcements.some((a: { title: string }) => a.title === 'Verified Dividend Schedule 2026')
    ).toBe(true);

    // 2. audit_logs immutability triggers reject UPDATE and DELETE at the SQLite layer
    const anyAudit = db.prepare('SELECT id FROM audit_logs LIMIT 1').get() as { id: number };
    expect(() => db.prepare('UPDATE audit_logs SET action = ? WHERE id = ?').run('TAMPERED', anyAudit.id)).toThrow(
      /append-only/i
    );
    expect(() => db.prepare('DELETE FROM audit_logs WHERE id = ?').run(anyAudit.id)).toThrow(/append-only/i);

    // 3. Soft-deleted document rejects POST /:id/grants with 404, and PDF downloads default to attachment
    const validPdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');
    const docRes = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${adminToken}`)
      .field('title', 'Phase1 PDF Policy')
      .field('category', 'Policy')
      .field('accessLevel', 'restricted')
      .attach('file', validPdf, { filename: 'policy.pdf', contentType: 'application/pdf' })
      .expect(201);
    const docId = docRes.body.document.id as number;

    const dlRes = await request(app)
      .get(`/api/documents/${docId}/download?preview=true`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(String(dlRes.headers['content-disposition'])).toContain('attachment;');

    // Reject fake .doc without OLE2 magic header
    await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${adminToken}`)
      .field('title', 'Fake Legacy Word')
      .field('category', 'Policy')
      .attach('file', Buffer.from('NOT AN OLE2 BINARY'), {
        filename: 'fake.doc',
        contentType: 'application/msword',
      })
      .expect(400);

    // Soft delete doc and ensure grants endpoint returns 404
    db.prepare(`UPDATE documents SET deleted_at = datetime('now') WHERE id = ?`).run(docId);
    await request(app)
      .post(`/api/documents/${docId}/grants`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ userId: 2, canEdit: false })
      .expect(404);

    // 4. SEO robots.txt ignores poisoned X-Forwarded-Host and uses private cache when APP_URL is unset
    const prevAppUrl = process.env.APP_URL;
    delete process.env.APP_URL;
    try {
      const robots = await request(app)
        .get('/robots.txt')
        .set('X-Forwarded-Host', 'evil-attacker.example.com')
        .expect(200);
      expect(robots.text).not.toContain('evil-attacker.example.com');
      expect(String(robots.headers['cache-control'])).toContain('private');
    } finally {
      if (prevAppUrl !== undefined) {
        process.env.APP_URL = prevAppUrl;
      }
    }

    // 5. Automation sweep purges expired OTPs & orphaned backup sidecars
    db.prepare(
      `INSERT INTO member_otp_challenges (member_id, purpose, channel, target, code_hash, expires_at)
       VALUES (?, 'password_reset', 'mobile', '+639179990101', 'deadbeef', datetime('now', '-14 days'))`
    ).run(memberAId);
    fs.mkdirSync(config.backupDir, { recursive: true });
    const orphanWal = path.join(config.backupDir, 'qpstempc-link-auto-2025-01-01.sqlite-wal');
    fs.writeFileSync(orphanWal, 'orphan');

    const sweep = await runAutomationSweep(db, config, { skipBackup: false, forceBackup: false });
    expect(sweep.expiredTokensPurged).toBeGreaterThanOrEqual(1);
    expect(fs.existsSync(orphanWal)).toBe(false);
  });
});
