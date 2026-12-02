import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/server/app.ts';
import { getConfig, type AppConfig } from '../src/server/config.ts';
import { openDatabase, type AppDb } from '../src/server/db/connection.ts';
import { getMigrationPreflight, runMigrationsAndSeed } from '../src/server/db/migrations.ts';
import { computeTotpCode } from '../src/server/security/crypto.ts';
import {
  exportRowsToCsv,
  exportRowsToXlsxBuffer,
  parseSpreadsheetBuffer,
} from '../src/server/security/spreadsheet.ts';

describe('Security, Integrity & Privacy Audit Remediations', () => {
  let tmpDir: string;
  let db: AppDb;
  let config: AppConfig;
  let app: ReturnType<typeof createApp>;

  let adminToken: string;
  let loansEmpToken: string;
  let loansEmpId: number;
  let misEmpToken: string;
  let misEmpId: number;
  let loansDeptId: number;
  let misDeptId: number;

  let memberToken: string;
  let memberMobile = '09171239988';

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qpstempc-remediation-'));
    config = getConfig({
      databasePath: path.join(tmpDir, 'test.sqlite'),
      storageRoot: path.join(tmpDir, 'uploads'),
      backupDir: path.join(tmpDir, 'backups'),
      allowSandboxRecoveryOtp: false,
    });
    db = openDatabase(config.databasePath);
    runMigrationsAndSeed(db);
    app = createApp(db, config);

    const claim = await request(app)
      .post('/api/auth/bootstrap')
      .send({
        fullName: 'Audit Admin',
        email: 'audit.admin@qpstempc.org',
        employeeCode: 'EMP-A001',
        password: 'StrongAdminPassword!2026',
      })
      .expect(201);
    adminToken = claim.body.token;

    const rolesRes = await request(app)
      .get('/api/admin/roles')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const employeeRole = rolesRes.body.roles.find((r: { code: string }) => r.code === 'employee');

    const deptsRes = await request(app)
      .get('/api/org/departments')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    loansDeptId = deptsRes.body.departments.find((d: { code: string }) => d.code === 'LON').id;
    misDeptId = deptsRes.body.departments.find((d: { code: string }) => d.code === 'MIS').id;

    const loansUser = await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        employeeCode: 'EMP-L01',
        fullName: 'Loans Officer',
        email: 'loans.officer@qpstempc.org',
        initialPassword: 'LoansPassword!2026',
        roleId: employeeRole.id,
        primaryDepartmentId: loansDeptId,
        mustChangePassword: false,
      })
      .expect(201);
    loansEmpId = loansUser.body.id;

    const misUser = await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        employeeCode: 'EMP-M01',
        fullName: 'MIS Analyst',
        email: 'mis.analyst@qpstempc.org',
        initialPassword: 'MisPassword!2026',
        roleId: employeeRole.id,
        primaryDepartmentId: misDeptId,
        mustChangePassword: false,
      })
      .expect(201);
    misEmpId = misUser.body.id;

    const loansLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'loans.officer@qpstempc.org', password: 'LoansPassword!2026' })
      .expect(200);
    loansEmpToken = loansLogin.body.token;

    const misLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'mis.analyst@qpstempc.org', password: 'MisPassword!2026' })
      .expect(200);
    misEmpToken = misLogin.body.token;

    // Register & verify a portal member directly through public APIs
    const reg = await request(app)
      .post('/api/portal/auth/register')
      .send({
        fullName: 'Juan Dela Cruz',
        mobileNumber: memberMobile,
        email: 'juan.delacruz@example.com',
        password: 'MemberPassword!2026',
        confirmPassword: 'MemberPassword!2026',
        acceptPrivacy: true,
        acceptTerms: true,
      })
      .expect(201);
    memberToken = reg.body.token;
    db.prepare(`UPDATE member_accounts SET mobile_verified = 1, account_status = 'verified_member' WHERE mobile_number = ?`).run(
      memberMobile
    );
  });

  afterAll(() => {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('fails fast in production when MFA_ENCRYPTION_KEY or SESSION_SIGNING_SECRET is missing', () => {
    const prevMfa = process.env.MFA_ENCRYPTION_KEY;
    const prevSession = process.env.SESSION_SIGNING_SECRET;
    delete process.env.MFA_ENCRYPTION_KEY;
    delete process.env.SESSION_SIGNING_SECRET;
    try {
      expect(() => getConfig({ nodeEnv: 'production' })).toThrow(/MFA_ENCRYPTION_KEY/);
    } finally {
      if (prevMfa !== undefined) process.env.MFA_ENCRYPTION_KEY = prevMfa;
      if (prevSession !== undefined) process.env.SESSION_SIGNING_SECRET = prevSession;
    }
  });

  it('reports a fully applied migration target and no unknown migration versions', () => {
    const preflight = getMigrationPreflight(db);
    expect(preflight.targetVersion).toBeGreaterThanOrEqual(25);
    expect(preflight.currentVersion).toBe(preflight.targetVersion);
    expect(preflight.pendingVersions).toEqual([]);
    expect(preflight.missingVersions).toEqual([]);
  });

  it('sends security headers, keeps /api/health lightweight, and gates /api/docs behind admin.system', async () => {
    const health = await request(app).get('/api/health').expect(200);
    expect(health.body.status).toBe('ok');
    const live = await request(app).get('/api/health/live').expect(200);
    expect(live.body.status).toBe('live');
    const ready = await request(app).get('/api/health/ready').expect(200);
    expect(ready.body.status).toBe('ready');
    expect(ready.body.database.ready).toBe(true);
    expect(ready.body.database.foreignKeyViolations).toBe(0);
    expect(ready.headers['x-request-id']).toMatch(/^[A-Za-z0-9_.:-]{8,128}$/);
    expect(health.headers['content-security-policy']).toContain("default-src 'self'");
    expect(health.headers['x-content-type-options']).toBe('nosniff');
    expect(health.headers['referrer-policy']).toBe('strict-origin-when-cross-origin');
    expect(health.headers['content-security-policy']).toContain("worker-src 'self' blob:");

    await request(app).get('/api/docs').expect(401);
    await request(app).get('/api/docs').set('Authorization', `Bearer ${loansEmpToken}`).expect(403);
    const adminDocs = await request(app).get('/api/docs').set('Authorization', `Bearer ${adminToken}`).expect(200);
    expect(adminDocs.body.title).toContain('QPSTEMPC LINK');
  });

  it('sets Secure, SameSite=None, Partitioned cookies behind HTTPS proxies even when inner proxy sets X-Forwarded-Proto=http', async () => {
    const proxiedLogin = await request(app)
      .post('/api/auth/login')
      .set('Origin', 'https://preview.example.run.app')
      .set('X-Forwarded-Host', 'preview.example.run.app')
      .set('X-Forwarded-Proto', 'http')
      .send({ email: 'loans.officer@qpstempc.org', password: 'LoansPassword!2026' })
      .expect(200);

    const setCookieHeader = String(proxiedLogin.headers['set-cookie']?.[0] || '');
    expect(setCookieHeader).toContain('HttpOnly');
    expect(setCookieHeader).toContain('Secure');
    expect(setCookieHeader).toContain('SameSite=None');
    expect(setCookieHeader).toContain('Partitioned');
  });

  it('blocks direct-message channel POST IDOR for non-participants', async () => {
    const dmRes = await request(app)
      .post('/api/collab/channels')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ name: 'Admin-Loans Direct', channelType: 'direct', memberIds: [loansEmpId] })
      .expect(201);
    const channelId = dmRes.body.channel.id;

    // MIS employee is NOT a participant in Admin <-> Loans Officer DM
    await request(app)
      .post(`/api/collab/channels/${channelId}/messages`)
      .set('Authorization', `Bearer ${misEmpToken}`)
      .send({ body: 'Unauthorized eavesdropping post' })
      .expect(403);

    // Participant CAN post
    await request(app)
      .post(`/api/collab/channels/${channelId}/messages`)
      .set('Authorization', `Bearer ${loansEmpToken}`)
      .send({ body: 'Legitimate direct message' })
      .expect(201);
  });

  it('never leaks password_hash or MFA secrets from PATCH /api/portal/me/profile', async () => {
    const patch = await request(app)
      .patch('/api/portal/me/profile')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ branchOrOffice: 'Lucena Main Office', occupationOrAgency: 'DepEd Quezon' })
      .expect(200);

    expect(patch.body.profile.full_name).toBe('Juan Dela Cruz');
    expect(patch.body.profile.password_hash).toBeUndefined();
    expect(patch.body.profile.mfa_secret_enc).toBeUndefined();
    expect(patch.body.profile.mfa_backup_codes_hash).toBeUndefined();
    expect(patch.body.profile.mfa_pending_secret_enc).toBeUndefined();
  });

  it('rejects disguised executable uploads and enforces document ownership on status & versions', async () => {
    // Disguised PE executable (MZ header) uploaded with .pdf extension
    const fakePdfWithMz = Buffer.concat([Buffer.from('MZ\x90\x00', 'binary'), Buffer.from('fake payload')]);
    await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${loansEmpToken}`)
      .field('title', 'Disguised Binary')
      .field('category', 'Policy')
      .field('accessLevel', 'restricted')
      .attach('file', fakePdfWithMz, { filename: 'malicious.pdf', contentType: 'application/pdf' })
      .expect(400);

    // Valid PDF upload by Loans officer (restricted)
    const validPdf = Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');
    const created = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${loansEmpToken}`)
      .field('title', 'Confidential Loans Ledger')
      .field('category', 'Policy')
      .field('accessLevel', 'restricted')
      .attach('file', validPdf, { filename: 'loans.pdf', contentType: 'application/pdf' })
      .expect(201);
    const docId = created.body.document.id;

    // MIS employee cannot upload a new version or change status of Loans Officer's restricted doc
    await request(app)
      .post(`/api/documents/${docId}/versions`)
      .set('Authorization', `Bearer ${misEmpToken}`)
      .field('changeNotes', 'Hijack attempt')
      .attach('file', validPdf, { filename: 'hijack.pdf', contentType: 'application/pdf' })
      .expect(403);

    await request(app)
      .patch(`/api/documents/${docId}/status`)
      .set('Authorization', `Bearer ${misEmpToken}`)
      .send({ status: 'archived' })
      .expect(403);

    // Department workspace for Loans hides restricted document from MIS employee
    const ws = await request(app)
      .get(`/api/departments/${loansDeptId}/workspace`)
      .set('Authorization', `Bearer ${misEmpToken}`)
      .expect(200);
    expect(ws.body.documents.some((d: { id: number }) => d.id === docId)).toBe(false);

    // Regular employee without departments.manage_records cannot mutate supplies catalog
    await request(app)
      .post('/api/departments/supplies/items')
      .set('Authorization', `Bearer ${loansEmpToken}`)
      .send({ itemCode: 'SUP-999', name: 'Unauthorized Item', unit: 'pcs', quantityOnHand: 5, reorderLevel: 2 })
      .expect(403);
  });

  it('prevents cross-department IDOR on tasks, requests, knowledge, search, and management announcements', async () => {
    // 1. Task in Loans dept -> MIS employee blocked from reading or patching
    const taskRes = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${loansEmpToken}`)
      .send({ title: 'Loans Confidential Audit', description: 'Internal loans review', departmentId: loansDeptId })
      .expect(201);
    const taskId = taskRes.body.task.id;

    await request(app).get(`/api/tasks/${taskId}`).set('Authorization', `Bearer ${misEmpToken}`).expect(403);
    await request(app)
      .patch(`/api/tasks/${taskId}`)
      .set('Authorization', `Bearer ${misEmpToken}`)
      .send({ status: 'in_progress' })
      .expect(403);

    // Global search for MIS employee must NOT return Loans task
    const searchRes = await request(app)
      .get('/api/org/search?q=Loans%20Confidential')
      .set('Authorization', `Bearer ${misEmpToken}`)
      .expect(200);
    expect(searchRes.body.results.some((r: { type: string; id: number }) => r.type === 'Task' && r.id === taskId)).toBe(
      false
    );

    // 2. Management-only announcement must not be creatable or readable by regular employee
    await request(app)
      .post('/api/dashboard/announcements')
      .set('Authorization', `Bearer ${loansEmpToken}`)
      .send({ title: 'Fake Exec Memo', body: 'Should be rejected', audience: 'management' })
      .expect(403);

    await request(app)
      .post('/api/dashboard/announcements')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ title: 'Executive Board Memo', body: 'Management eyes only', audience: 'management' })
      .expect(201);

    const empDash = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${loansEmpToken}`)
      .expect(200);
    expect(empDash.body.announcements.some((a: { title: string }) => a.title === 'Executive Board Memo')).toBe(false);

    // 3. Management-only knowledge article cannot be edited by regular employee
    const kbRes = await request(app)
      .post('/api/knowledge')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Board Governance Playbook',
        category: 'policy',
        accessLevel: 'management',
        contentMarkdown: 'Confidential cooperative board governance policy text.',
        publishImmediately: true,
      })
      .expect(201);
    await request(app)
      .patch(`/api/knowledge/${kbRes.body.article.id}`)
      .set('Authorization', `Bearer ${loansEmpToken}`)
      .send({ title: 'Tampered Governance Playbook' })
      .expect(403);
  });

  it('enforces stateful single-use member MFA challenges and never exposes recovery OTP when sandbox flag is off', async () => {
    // Recovery request must NOT expose OTP when allowSandboxRecoveryOtp is false
    const rec = await request(app)
      .post('/api/portal/auth/recovery/request')
      .send({ identifier: memberMobile })
      .expect(200);
    expect(rec.body.otpChallenge).toBeUndefined();
    expect(rec.body.sandboxVerificationCode).toBeUndefined();

    // Enroll MFA for member
    const setup = await request(app)
      .post('/api/portal/me/mfa/setup')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({})
      .expect(200);
    const secret = setup.body.secret as string;
    const validTotp = computeTotpCode(secret);

    await request(app)
      .post('/api/portal/me/mfa/enable')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ code: validTotp })
      .expect(200);

    // Malformed challenge token must return 401, never 500
    await request(app)
      .post('/api/portal/auth/mfa/verify')
      .send({ mfaChallengeToken: 'malformed-token-value', code: '123456' })
      .expect(401);

    // Start real login MFA challenge
    const mfaStart = await request(app)
      .post('/api/portal/auth/login')
      .send({ identifier: memberMobile, password: 'MemberPassword!2026' })
      .expect(200);
    expect(mfaStart.body.mfaRequired).toBe(true);
    const challengeToken = mfaStart.body.mfaChallengeToken as string;

    // Verify with valid TOTP succeeds once
    const verified = await request(app)
      .post('/api/portal/auth/mfa/verify')
      .send({ mfaChallengeToken: challengeToken, code: computeTotpCode(secret) })
      .expect(200);
    expect(verified.body.token).toBeTruthy();
    memberToken = verified.body.token;

    // Replaying the same challenge token must be rejected
    await request(app)
      .post('/api/portal/auth/mfa/verify')
      .send({ mfaChallengeToken: challengeToken, code: computeTotpCode(secret) })
      .expect(401);
  });

  it('revokes other active sessions when a staff user changes their password', async () => {
    const secondLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'mis.analyst@qpstempc.org', password: 'MisPassword!2026' })
      .expect(200);
    const secondToken = secondLogin.body.token as string;

    // Change password using first session
    await request(app)
      .post('/api/auth/change-password')
      .set('Authorization', `Bearer ${misEmpToken}`)
      .send({ currentPassword: 'MisPassword!2026', newPassword: 'MisNewPassword!2026' })
      .expect(200);

    // First session still works, second session is revoked
    await request(app).get('/api/auth/me').set('Authorization', `Bearer ${misEmpToken}`).expect(200);
    await request(app).get('/api/auth/me').set('Authorization', `Bearer ${secondToken}`).expect(401);
  });

  it('neutralizes spreadsheet formula injection in CSV and XLSX exports using exceljs', async () => {
    const rows = [
      { code: 'TSK-001', title: '=CMD|\' /C calc\'!A0', notes: '+SUM(1,2)', count: 42 },
      { code: 'TSK-002', title: 'Normal Task', notes: '@HYPERLINK("http://evil")', count: 7 },
    ];
    const csv = exportRowsToCsv(rows);
    expect(csv).toContain("'=CMD|");
    expect(csv).toContain("'+SUM(1,2)");
    expect(csv).toContain("'@HYPERLINK");

    const xlsxBuf = await exportRowsToXlsxBuffer(rows, 'SecurityCheck');
    const parsed = await parseSpreadsheetBuffer(xlsxBuf, 'SecurityCheck.xlsx');
    expect(parsed.length).toBe(2);
    expect(String(parsed[0].title).startsWith("'=")).toBe(true);
    expect(parsed[0].count).toBe(42);
  });

  it('supports RA 10173 member data portability export, privacy requests, and admin retention enforcement', async () => {
    const exportRes = await request(app)
      .get('/api/portal/me/data-export')
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);
    expect(exportRes.body.profile.full_name).toBe('Juan Dela Cruz');
    expect(exportRes.body.profile.password_hash).toBeUndefined();
    expect(Array.isArray(exportRes.body.conversations)).toBe(true);

    const reqCreate = await request(app)
      .post('/api/portal/me/privacy-requests')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ requestType: 'rectification', reason: 'Please update my mailing address on file.' })
      .expect(201);
    expect(reqCreate.body.request.status).toBe('submitted');

    const adminList = await request(app)
      .get('/api/admin/privacy-requests')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(adminList.body.requests.some((r: { id: number }) => r.id === reqCreate.body.request.id)).toBe(true);

    await request(app)
      .patch(`/api/admin/privacy-requests/${reqCreate.body.request.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'completed', resolutionNotes: 'Member record updated and verified by DPO.' })
      .expect(200);

    const retention = await request(app)
      .post('/api/admin/privacy/enforce-retention')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(retention.body.purged).toBeDefined();
    expect(typeof retention.body.purged.expiredMemberMfa).toBe('number');
  });
});
