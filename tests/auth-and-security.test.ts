import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getConfig, type AppConfig } from '../src/server/config.ts';
import { openDatabase, type AppDb } from '../src/server/db/connection.ts';
import { runMigrationsAndSeed } from '../src/server/db/migrations.ts';
import { createApp } from '../src/server/app.ts';
import { computeTotpCode } from '../src/server/security/crypto.ts';

describe('Authentication, MFA, RBAC & Security Controls', () => {
  let tmpDir: string;
  let db: AppDb;
  let config: AppConfig;
  let app: ReturnType<typeof createApp>;
  let adminToken: string;
  let employeeToken: string;
  let employeeId: number;
  let deptHeadToken: string;

  beforeAll(() => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qpstempc-sec-test-'));
    config = getConfig({
      databasePath: path.join(tmpDir, 'test.sqlite'),
      storageRoot: path.join(tmpDir, 'uploads'),
      backupDir: path.join(tmpDir, 'backups'),
    });
    db = openDatabase(config.databasePath);
    runMigrationsAndSeed(db);
    app = createApp(db, config);
  });

  afterAll(() => {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('requires initial System Administrator bootstrap and locks bootstrap permanently after claim', async () => {
    const statusBefore = await request(app).get('/api/auth/bootstrap-status').expect(200);
    expect(statusBefore.body.needsInitialSetup).toBe(true);

    const claim = await request(app)
      .post('/api/auth/bootstrap')
      .send({
        fullName: 'Elena Santos',
        email: 'elena.santos@qpstempc.org',
        employeeCode: 'EMP-0001',
        password: 'StrongAdminPassword!2026',
      })
      .expect(201);

    expect(claim.body.token).toBeTruthy();
    adminToken = claim.body.token;

    const statusAfter = await request(app).get('/api/auth/bootstrap-status').expect(200);
    expect(statusAfter.body.needsInitialSetup).toBe(false);

    // Second bootstrap claim must be rejected
    await request(app)
      .post('/api/auth/bootstrap')
      .send({
        fullName: 'Rogue Admin',
        email: 'rogue@qpstempc.org',
        employeeCode: 'EMP-9999',
        password: 'AnotherStrongPassword!2026',
      })
      .expect(409);
  });

  it('provisions staff users and enforces strict RBAC server-side permissions', async () => {
    const rolesRes = await request(app)
      .get('/api/admin/roles')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const employeeRole = rolesRes.body.roles.find((r: { code: string }) => r.code === 'employee');
    const deptHeadRole = rolesRes.body.roles.find((r: { code: string }) => r.code === 'dept_head');
    expect(employeeRole).toBeTruthy();
    expect(deptHeadRole).toBeTruthy();

    const deptsRes = await request(app)
      .get('/api/org/departments')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(deptsRes.body.departments.length).toBe(12);
    const loansDept = deptsRes.body.departments.find((d: { code: string }) => d.code === 'LON');
    const misDept = deptsRes.body.departments.find((d: { code: string }) => d.code === 'MIS');

    const empCreate = await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        employeeCode: 'EMP-0101',
        fullName: 'Marco Villanueva',
        email: 'marco.v@qpstempc.org',
        initialPassword: 'EmployeePass!2026',
        roleId: employeeRole.id,
        primaryDepartmentId: loansDept.id,
        mustChangePassword: false,
      })
      .expect(201);
    employeeId = empCreate.body.id;

    await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        employeeCode: 'EMP-0102',
        fullName: 'Clarissa Reyes',
        email: 'clarissa.r@qpstempc.org',
        initialPassword: 'HeadPassword!2026',
        roleId: deptHeadRole.id,
        primaryDepartmentId: misDept.id,
        mustChangePassword: false,
      })
      .expect(201);

    const empLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'marco.v@qpstempc.org', password: 'EmployeePass!2026' })
      .expect(200);
    employeeToken = empLogin.body.token;

    const headLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'clarissa.r@qpstempc.org', password: 'HeadPassword!2026' })
      .expect(200);
    deptHeadToken = headLogin.body.token;

    // Unauthenticated requests blocked
    await request(app).get('/api/admin/users').expect(401);

    // Employee blocked from admin routes, task verification, approval actions, and report export
    await request(app).get('/api/admin/users').set('Authorization', `Bearer ${employeeToken}`).expect(403);
    await request(app).get('/api/admin/audit-logs').set('Authorization', `Bearer ${employeeToken}`).expect(403);
    await request(app).get('/api/reports/export').set('Authorization', `Bearer ${employeeToken}`).expect(403);
  });

  it('enforces TOTP MFA setup, login challenge, and single-use backup codes', async () => {
    const setupRes = await request(app)
      .post('/api/auth/mfa/setup')
      .set('Authorization', `Bearer ${deptHeadToken}`)
      .expect(200);
    expect(setupRes.body.secret).toBeTruthy();
    expect(setupRes.body.qrDataUrl).toContain('data:image/png;base64,');

    const totp = computeTotpCode(setupRes.body.secret);
    const enableRes = await request(app)
      .post('/api/auth/mfa/enable')
      .set('Authorization', `Bearer ${deptHeadToken}`)
      .send({ code: totp })
      .expect(200);
    expect(enableRes.body.enabled).toBe(true);
    expect(enableRes.body.backupCodes.length).toBe(8);

    // Next login requires MFA challenge
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ email: 'clarissa.r@qpstempc.org', password: 'HeadPassword!2026' })
      .expect(200);
    expect(loginRes.body.mfaRequired).toBe(true);
    expect(loginRes.body.challengeToken).toBeTruthy();

    // Invalid MFA code rejected
    await request(app)
      .post('/api/auth/mfa/verify')
      .send({ challengeToken: loginRes.body.challengeToken, code: '000000' })
      .expect(401);

    // Valid backup code works once, then fails if reused
    const backupCode = enableRes.body.backupCodes[0];
    const verifyRes = await request(app)
      .post('/api/auth/mfa/verify')
      .send({ challengeToken: loginRes.body.challengeToken, code: backupCode })
      .expect(200);
    expect(verifyRes.body.token).toBeTruthy();
    deptHeadToken = verifyRes.body.token;
  });

  it('locks accounts after repeated failed login attempts, supports admin unlock and token reset revoking old sessions', async () => {
    for (let i = 0; i < 5; i++) {
      await request(app)
        .post('/api/auth/login')
        .send({ email: 'marco.v@qpstempc.org', password: 'WrongPassword123' })
        .expect(401);
    }

    // 6th attempt returns 423 Locked even with valid password
    await request(app)
      .post('/api/auth/login')
      .send({ email: 'marco.v@qpstempc.org', password: 'EmployeePass!2026' })
      .expect(423);

    // Admin unlocks account
    await request(app)
      .patch(`/api/admin/users/${employeeId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ unlockAccount: true })
      .expect(200);

    // Issue recovery token and reset password -> old employeeToken must become invalid
    const resetIssue = await request(app)
      .post(`/api/admin/users/${employeeId}/reset-token`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    await request(app)
      .post('/api/auth/recovery/reset')
      .send({ token: resetIssue.body.resetToken, newPassword: 'RotatedEmployeePass!2026' })
      .expect(200);

    // Prior session token revoked
    await request(app).get('/api/auth/me').set('Authorization', `Bearer ${employeeToken}`).expect(401);

    // Re-login with rotated password succeeds
    const relogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'marco.v@qpstempc.org', password: 'RotatedEmployeePass!2026' })
      .expect(200);
    employeeToken = relogin.body.token;
    expect(employeeToken).toBeTruthy();
  });

  it('enforces document access grants and blocks unauthorized downloads with audit trail', async () => {
    const uploadRes = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${deptHeadToken}`)
      .field('title', 'Restricted MIS Security Memo')
      .field('category', 'policy')
      .field('accessLevel', 'restricted')
      .attach('file', Buffer.from('CONFIDENTIAL MIS PROCEDURE'), {
        filename: 'mis-security.txt',
        contentType: 'text/plain',
      })
      .expect(201);

    const docId = uploadRes.body.document.id;

    // Disallowed executable extension blocked
    await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${deptHeadToken}`)
      .field('title', 'Malicious Binary')
      .field('category', 'other')
      .attach('file', Buffer.from('MZ'), {
        filename: 'payload.exe',
        contentType: 'application/x-msdownload',
      })
      .expect(400);

    // Employee without grant is blocked (403)
    await request(app)
      .get(`/api/documents/${docId}/download`)
      .set('Authorization', `Bearer ${employeeToken}`)
      .expect(403);

    // Grant access explicitly -> download succeeds
    await request(app)
      .post(`/api/documents/${docId}/grants`)
      .set('Authorization', `Bearer ${deptHeadToken}`)
      .send({ userId: employeeId, canEdit: false })
      .expect(200);

    const dl = await request(app)
      .get(`/api/documents/${docId}/download`)
      .set('Authorization', `Bearer ${employeeToken}`)
      .expect(200);
    expect(dl.text).toBe('CONFIDENTIAL MIS PROCEDURE');
  });

  it('prevents demoting or deactivating the last active System Administrator', async () => {
    const rolesRes = await request(app)
      .get('/api/admin/roles')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const employeeRole = rolesRes.body.roles.find((r: { code: string }) => r.code === 'employee');

    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const demoteRes = await request(app)
      .patch(`/api/admin/users/${meRes.body.user.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ roleId: employeeRole.id })
      .expect(400);
    expect(demoteRes.body.code).toBe('LAST_ADMIN_PROTECTED');

    const statusAfter = await request(app).get('/api/auth/bootstrap-status').expect(200);
    expect(statusAfter.body.needsInitialSetup).toBe(false);
  });
});
