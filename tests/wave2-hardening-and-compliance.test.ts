import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/server/app.ts';
import { getConfig, type AppConfig } from '../src/server/config.ts';
import { openDatabase, type AppDb } from '../src/server/db/connection.ts';
import { runMigrationsAndSeed } from '../src/server/db/migrations.ts';
import { createPairedBackupArchive } from '../src/server/services/backupService.ts';
import { parseRemittanceSpreadsheetFile } from '../src/server/services/remittanceParser.ts';
import { hashPassword } from '../src/server/security/crypto.ts';
import {
  calculateLoanAssessment,
  createDefaultLoanProductConfiguration,
  generateRepaymentSchedule,
  type LoanCalculationInputs,
} from '../src/lib/loanCalculatorEngine.ts';

function buildTestConfig(tmpDir: string, overrides?: Partial<AppConfig>): AppConfig {
  return getConfig({
    nodeEnv: 'test',
    databasePath: path.join(tmpDir, 'wave2-test.sqlite'),
    storageRoot: path.join(tmpDir, 'uploads'),
    backupDir: path.join(tmpDir, 'backups'),
    requireExistingDatabase: false,
    disableAutoBackup: true,
    quarantineUnscannedUploads: false,
    retentionLoginHistoryDays: 365,
    retentionDeclinedApplicationsDays: 365,
    ...overrides,
  });
}

function futureIsoDate(daysFromToday: number): string {
  const d = new Date(Date.now() + daysFromToday * 86400_000);
  return d.toISOString().slice(0, 10);
}

describe('Wave 2 — Comprehensive Security, Persistence, Compliance, Financial & Operational Hardening', () => {
  let tmpDir: string;
  let db: AppDb;
  let config: AppConfig;
  let app: ReturnType<typeof createApp>;

  let adminToken: string;
  let loansUserToken: string;
  let loansUserId: number;
  let mntUserToken: string;
  let execOnlyToken: string;
  let memberToken: string;
  let memberId: number;

  let lonDeptId: number;
  let colDeptId: number;
  let mntDeptId: number;
  let misDeptId: number;
  let dormRoomId: number;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qpstempc-wave2-'));
    fs.mkdirSync(path.join(tmpDir, 'uploads'), { recursive: true });
    fs.mkdirSync(path.join(tmpDir, 'backups'), { recursive: true });

    config = buildTestConfig(tmpDir);
    db = openDatabase(config.databasePath);
    runMigrationsAndSeed(db);
    app = createApp(db, config);

    // Bootstrap SysAdmin
    const boot = await request(app)
      .post('/api/auth/bootstrap')
      .send({
        fullName: 'Wave 2 Admin',
        email: 'admin@qpstempc.test',
        employeeCode: 'W2-ADM-01',
        password: 'Wave2AdminPassword!2026',
      })
      .expect(201);
    adminToken = boot.body.token;

    // Resolve departments and roles
    const depts = db.prepare('SELECT id, code FROM departments').all() as Array<{ id: number; code: string }>;
    lonDeptId = depts.find((d) => d.code === 'LON')!.id;
    colDeptId = depts.find((d) => d.code === 'COL')!.id;
    mntDeptId = depts.find((d) => d.code === 'MNT')!.id;
    misDeptId = depts.find((d) => d.code === 'MIS')!.id;

    const roles = db.prepare('SELECT id, code FROM roles').all() as Array<{ id: number; code: string }>;
    const employeeRoleId = roles.find((r) => r.code === 'employee')!.id;

    // Create Loans staff user
    const createLon = await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        employeeCode: 'W2-LON-01',
        fullName: 'Wave2 Loans Officer',
        email: 'loans.wave2@qpstempc.test',
        initialPassword: 'Wave2UserPass!2026',
        roleId: employeeRoleId,
        primaryDepartmentId: lonDeptId,
        positionTitle: 'Loans Specialist',
        mustChangePassword: false,
      })
      .expect(201);
    loansUserId = createLon.body.id;

    const lonLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'loans.wave2@qpstempc.test', password: 'Wave2UserPass!2026' })
      .expect(200);
    loansUserToken = lonLogin.body.token;

    // Create Maintenance staff user (for Dormitel + equipment tests)
    await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        employeeCode: 'W2-MNT-01',
        fullName: 'Wave2 Maintenance Officer',
        email: 'mnt.wave2@qpstempc.test',
        initialPassword: 'Wave2UserPass!2026',
        roleId: employeeRoleId,
        primaryDepartmentId: mntDeptId,
        positionTitle: 'Facilities & Dormitel Officer',
        mustChangePassword: false,
      })
      .expect(201);

    const mntLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'mnt.wave2@qpstempc.test', password: 'Wave2UserPass!2026' })
      .expect(200);
    mntUserToken = mntLogin.body.token;

    // Create Executive-only role & user (verify QA-FG-003 remains strictly enforced with QA-D-006 date filters)
    const execRoleId = Number(
      db
        .prepare("INSERT INTO roles (code, name, description, is_system) VALUES ('exec_w2', 'Executive W2', 'Executive KPI only', 0)")
        .run().lastInsertRowid
    );
    const execPermId = (db.prepare("SELECT id FROM permissions WHERE code = 'dashboard.executive'").get() as { id: number }).id;
    const repReadPermId = (db.prepare("SELECT id FROM permissions WHERE code = 'reports.read'").get() as { id: number }).id;
    db.prepare('INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?)').run(execRoleId, execPermId);
    db.prepare('INSERT INTO role_permissions (role_id, permission_id) VALUES (?, ?)').run(execRoleId, repReadPermId);

    await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        employeeCode: 'W2-EXEC-01',
        fullName: 'Wave2 Executive',
        email: 'exec.wave2@qpstempc.test',
        initialPassword: 'Wave2UserPass!2026',
        roleId: execRoleId,
        primaryDepartmentId: null,
        positionTitle: 'Board Member',
        mustChangePassword: false,
      })
      .expect(201);

    const execLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'exec.wave2@qpstempc.test', password: 'Wave2UserPass!2026' })
      .expect(200);
    execOnlyToken = execLogin.body.token;

    // Register synthetic member for member auth / privacy / retention checks
    const reg = await request(app)
      .post('/api/portal/auth/register')
      .send({
        fullName: 'Wave2 Synthetic Member',
        mobileNumber: '09171234567',
        email: 'member.wave2@example.org',
        password: 'MemberWave2Pass!2026',
        confirmPassword: 'MemberWave2Pass!2026',
        branchOrOffice: 'Lucena Main Office',
        acceptTerms: true,
        acceptPrivacy: true,
      })
      .expect(201);
    memberToken = reg.body.token;
    memberId = reg.body.member.id;

    // Fetch a Dormitel room id
    const roomsRes = await request(app).get('/api/dormitel/rooms').expect(200);
    dormRoomId = roomsRes.body.rooms[0].id;
  });

  afterAll(() => {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('Migration v24: provisions privacy consent columns, backup protection flag, scan metadata, idempotency_keys, and tasks_fts', () => {
    const maxVersion = (db.prepare('SELECT MAX(version) as v FROM schema_migrations').get() as { v: number }).v;
    expect(maxVersion).toBe(26);

    const dormCols = (db.prepare('PRAGMA table_info(dormitel_bookings)').all() as Array<{ name: string }>).map((c) => c.name);
    expect(dormCols).toContain('privacy_accepted_at');
    expect(dormCols).toContain('privacy_notice_version');
    expect(dormCols).toContain('privacy_consent_ip');

    const memCols = (db.prepare('PRAGMA table_info(membership_applications)').all() as Array<{ name: string }>).map((c) => c.name);
    expect(memCols).toContain('privacy_accepted_at');
    expect(memCols).toContain('privacy_notice_version');

    const bakCols = (db.prepare('PRAGMA table_info(backup_records)').all() as Array<{ name: string }>).map((c) => c.name);
    expect(bakCols).toContain('is_protected');

    const attCols = (db.prepare('PRAGMA table_info(application_attachments)').all() as Array<{ name: string }>).map((c) => c.name);
    expect(attCols).toContain('sha256_hash');
    expect(attCols).toContain('scan_status');

    const tables = (
      db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as Array<{ name: string }>
    ).map((t) => t.name);
    expect(tables).toContain('idempotency_keys');
    expect(tables).toContain('tasks_fts');
  });

  it('QA-D-011 / CTRL-01..03: fails closed when requireExisting is true on missing DB, emits detached .sha256 backup sidecar, and protects backups from pruning', async () => {
    const missingDbPath = path.join(tmpDir, 'nonexistent-prod.sqlite');
    expect(() => openDatabase(missingDbPath, { requireExisting: true })).toThrow(/REQUIRE_EXISTING_DATABASE/i);
    expect(fs.existsSync(missingDbPath)).toBe(false);

    // Paired backup creates detached .sha256 sidecar
    const created = await createPairedBackupArchive(db, {
      backupDir: config.backupDir,
      storageRoot: config.storageRoot,
      filenamePrefix: 'wave2-test-backup',
    });
    const sidecarPath = `${created.archivePath}.sha256`;
    expect(fs.existsSync(sidecarPath)).toBe(true);
    const sidecarContent = fs.readFileSync(sidecarPath, 'utf8').trim();
    expect(sidecarContent).toBe(`${created.sha256}  ${created.filename}`);

    // Admin backup endpoint + protection toggle
    const apiBak = await request(app)
      .post('/api/admin/backups')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ notes: 'Protected baseline test' })
      .expect(201);
    const backupId = apiBak.body.backup.id;
    expect(fs.existsSync(path.join(config.backupDir, `${apiBak.body.backup.backup_filename}.sha256`))).toBe(true);

    const protectRes = await request(app)
      .patch(`/api/admin/backups/${backupId}/protect`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ protected: true })
      .expect(200);
    expect(protectRes.body.isProtected).toBe(true);

    const row = db.prepare('SELECT is_protected FROM backup_records WHERE id = ?').get(backupId) as { is_protected: number };
    expect(row.is_protected).toBe(1);
  });

  it('QA-D-003 & QA-B-007: enforces RA 10173 consent on Dormitel & Membership and enforces Dormitel booking status FSM', async () => {
    // Reject Dormitel booking when privacyConsent is explicitly false -> 400 CONSENT_REQUIRED
    const noConsent = await request(app)
      .post('/api/dormitel/bookings')
      .send({
        roomId: dormRoomId,
        checkInDate: futureIsoDate(30),
        checkOutDate: futureIsoDate(32),
        roomsRequested: 1,
        guestsCount: 1,
        guestName: 'No Consent Guest',
        mobileNumber: '09170001122',
        privacyConsent: false,
      })
      .expect(400);
    expect(noConsent.body.code).toBe('CONSENT_REQUIRED');

    // Succeed with explicit privacyConsent and persist RA 10173 proof
    const okBook = await request(app)
      .post('/api/dormitel/bookings')
      .send({
        roomId: dormRoomId,
        checkInDate: futureIsoDate(30),
        checkOutDate: futureIsoDate(32),
        roomsRequested: 1,
        guestsCount: 1,
        guestName: 'Consent Verified Guest',
        mobileNumber: '09170001133',
        privacyConsent: true,
      })
      .expect(201);
    const bookingId = okBook.body.booking.id;

    const consentRow = db
      .prepare('SELECT privacy_accepted_at, privacy_notice_version, privacy_consent_ip FROM dormitel_bookings WHERE id = ?')
      .get(bookingId) as { privacy_accepted_at: string | null; privacy_notice_version: string | null; privacy_consent_ip: string | null };
    expect(consentRow.privacy_accepted_at).toBeTruthy();
    expect(consentRow.privacy_notice_version).toBe('RA10173-v1.0');
    expect(consentRow.privacy_consent_ip).toBeTruthy();

    // QA-B-007: Invalid jump pending -> checked_out must return 409 INVALID_STATUS_TRANSITION
    const badJump = await request(app)
      .patch(`/api/dormitel/staff/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${mntUserToken}`)
      .send({ status: 'checked_out' })
      .expect(409);
    expect(badJump.body.code).toBe('INVALID_STATUS_TRANSITION');

    // Valid FSM progression: pending -> confirmed -> checked_in -> checked_out
    await request(app)
      .patch(`/api/dormitel/staff/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${mntUserToken}`)
      .send({ status: 'confirmed' })
      .expect(200);
    await request(app)
      .patch(`/api/dormitel/staff/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${mntUserToken}`)
      .send({ status: 'checked_in' })
      .expect(200);
    await request(app)
      .patch(`/api/dormitel/staff/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${mntUserToken}`)
      .send({ status: 'checked_out' })
      .expect(200);

    // Terminal state checked_out cannot transition back to confirmed
    const terminalErr = await request(app)
      .patch(`/api/dormitel/staff/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${mntUserToken}`)
      .send({ status: 'confirmed' })
      .expect(409);
    expect(terminalErr.body.code).toBe('INVALID_STATUS_TRANSITION');

    // Public Membership persists RA 10173 consent proof
    const memApp = await request(app)
      .post('/api/applications/public/membership')
      .field('fullName', 'Consent Proof Applicant')
      .field('dateOfBirth', '1992-03-10')
      .field('civilStatus', 'Single')
      .field('mobileNumber', '09172223344')
      .field('homeAddress', 'Lucena City')
      .field('employmentType', 'DepEd Teaching')
      .field('schoolOrAgency', 'Quezon NHS')
      .field('preferredBranch', 'Lucena Main Office')
      .field('privacyConsent', 'true')
      .expect(201);
    const memConsent = db
      .prepare('SELECT privacy_accepted_at, privacy_notice_version FROM membership_applications WHERE id = ?')
      .get(memApp.body.application.id) as { privacy_accepted_at: string | null; privacy_notice_version: string | null };
    expect(memConsent.privacy_accepted_at).toBeTruthy();
    expect(memConsent.privacy_notice_version).toBe('RA10173-v1.0');
  });

  it('QA-C-008 & QA-B-006: enforces department write scope on tasks/requests/documents and validates foreign references', async () => {
    // Loans user cannot create a task for Collection department
    await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${loansUserToken}`)
      .send({ title: 'Cross-dept spoof task', departmentId: colDeptId })
      .expect(403);

    // Loans user cannot create a request originating from Collection department
    await request(app)
      .post('/api/requests')
      .set('Authorization', `Bearer ${loansUserToken}`)
      .send({
        title: 'Cross-dept spoof request',
        category: 'Operational Support',
        description: 'Attempting to originate a request from another department.',
        originatingDepartmentId: colDeptId,
        receivingDepartmentId: lonDeptId,
      })
      .expect(403);

    // Loans user cannot create a folder or document for Collection department
    await request(app)
      .post('/api/documents/folders')
      .set('Authorization', `Bearer ${loansUserToken}`)
      .send({ name: 'Unauthorized Folder', departmentId: colDeptId })
      .expect(403);

    // QA-B-006: Invalid projectId/requestId/parentTaskId returns 400 REFERENCE_ERROR (not 500)
    const badRef = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${loansUserToken}`)
      .send({ title: 'Bad Ref Task', departmentId: lonDeptId, projectId: 999999 })
      .expect(400);
    expect(badRef.body.code).toBe('REFERENCE_ERROR');
  });

  it('QA-C-015: honors active secondary user_department_assignments across tasks and department workspaces', async () => {
    // Assign Loans user a secondary active assignment to Maintenance (MNT)
    db.prepare(
      `INSERT INTO user_department_assignments (user_id, department_id, assignment_type, start_date, is_active)
       VALUES (?, ?, 'secondary', date('now'), 1)`
    ).run(loansUserId, mntDeptId);

    // Loans user can now create a task in MNT and read MNT workspace
    const taskRes = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${loansUserToken}`)
      .send({ title: 'Cross-assigned MNT checklist task', departmentId: mntDeptId })
      .expect(201);
    expect(taskRes.body.task.department_id).toBe(mntDeptId);

    await request(app)
      .get(`/api/departments/${mntDeptId}/workspace`)
      .set('Authorization', `Bearer ${loansUserToken}`)
      .expect(200);
  });

  it('QA-C-009: prevents unauthenticated account-status enumeration on staff/member login and normalizes OTP reset errors', async () => {
    // Create suspended staff user
    const roles = db.prepare("SELECT id FROM roles WHERE code = 'employee'").get() as { id: number };
    db.prepare(
      `INSERT INTO users (employee_code, full_name, email, password_hash, role_id, primary_department_id, status)
       VALUES ('EMP-INACT', 'Inactive Staff', 'inactive.wave2@qpstempc.test', ?, ?, ?, 'suspended')`
    ).run(hashPassword('CorrectInactivePass!2026'), roles.id, lonDeptId);

    // Wrong password against inactive staff MUST return 401 INVALID_CREDENTIALS (not 403)
    const wrongStaff = await request(app)
      .post('/api/auth/login')
      .send({ email: 'inactive.wave2@qpstempc.test', password: 'WrongPassword!123' })
      .expect(401);
    expect(wrongStaff.body.code).toBe('INVALID_CREDENTIALS');

    // Correct password against inactive staff still blocks login with 403 ACCOUNT_INACTIVE
    const rightStaff = await request(app)
      .post('/api/auth/login')
      .send({ email: 'inactive.wave2@qpstempc.test', password: 'CorrectInactivePass!2026' })
      .expect(403);
    expect(rightStaff.body.code).toBe('ACCOUNT_INACTIVE');

    // Suspend synthetic member temporarily and verify wrong password returns 401 INVALID_CREDENTIALS (not 403)
    db.prepare("UPDATE member_accounts SET account_status = 'suspended' WHERE id = ?").run(memberId);
    const wrongMember = await request(app)
      .post('/api/portal/auth/login')
      .send({ identifier: 'member.wave2@example.org', password: 'WrongMemberPassword!' })
      .expect(401);
    expect(wrongMember.body.code).toBe('INVALID_CREDENTIALS');
    db.prepare("UPDATE member_accounts SET account_status = 'registered' WHERE id = ?").run(memberId);

    // Member OTP reset errors normalized to uniform 400 RESET_INVALID for unknown vs known accounts
    const resetUnknown = await request(app)
      .post('/api/portal/auth/recovery/reset')
      .send({
        identifier: 'nobody@example.org',
        code: '000000',
        newPassword: 'NewStrongPassword!2026',
        confirmPassword: 'NewStrongPassword!2026',
      })
      .expect(400);
    const resetKnown = await request(app)
      .post('/api/portal/auth/recovery/reset')
      .send({
        identifier: 'member.wave2@example.org',
        code: '000000',
        newPassword: 'NewStrongPassword!2026',
        confirmPassword: 'NewStrongPassword!2026',
      })
      .expect(400);
    expect(resetUnknown.body.code).toBe('RESET_INVALID');
    expect(resetKnown.body.code).toBe('RESET_INVALID');
    expect(resetUnknown.body.error).toBe(resetKnown.body.error);
  });

  it('QA-C-010 & QA-C-011 & QA-C-012: hashes/tags application uploads, forces attachment download headers, gates quarantined downloads, and writes security audit logs', async () => {
    // Upload minimal valid PNG to public membership application
    const pngBytes = Buffer.from(
      '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
      'hex'
    );
    const memWithFile = await request(app)
      .post('/api/applications/public/membership')
      .field('fullName', 'Attachment Security Member')
      .field('dateOfBirth', '1993-07-22')
      .field('civilStatus', 'Single')
      .field('mobileNumber', '09173334455')
      .field('homeAddress', 'Lucena City')
      .field('employmentType', 'DepEd Teaching')
      .field('schoolOrAgency', 'Quezon NHS')
      .field('preferredBranch', 'Lucena Main Office')
      .field('privacyConsent', 'true')
      .attach('files', pngBytes, { filename: 'id-proof.png', contentType: 'image/png' })
      .expect(201);

    const att = db
      .prepare(
        `SELECT id, sha256_hash, scan_status FROM application_attachments
         WHERE application_kind = 'membership' AND application_id = ?`
      )
      .get(memWithFile.body.application.id) as { id: number; sha256_hash: string | null; scan_status: string };
    expect(att.sha256_hash).toMatch(/^[a-f0-9]{64}$/);
    expect(att.scan_status).toBe('scanner_unavailable');

    // Download forces Content-Disposition: attachment and X-Content-Type-Options: nosniff
    const dlRes = await request(app)
      .get(`/api/applications/staff/attachments/${att.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(dlRes.headers['content-disposition']).toMatch(/^attachment;/i);
    expect(dlRes.headers['x-content-type-options']).toBe('nosniff');

    // Verify APPLICATION_ATTACHMENT_DOWNLOADED audit log recorded
    const dlAudit = db
      .prepare("SELECT COUNT(*) as c FROM audit_logs WHERE action = 'APPLICATION_ATTACHMENT_DOWNLOADED' AND entity_id = ?")
      .get(String(att.id)) as { c: number };
    expect(dlAudit.c).toBeGreaterThanOrEqual(1);

    // When quarantineUnscannedUploads = true, download returns 423 ATTACHMENT_QUARANTINED
    const quarantinedApp = createApp(db, buildTestConfig(tmpDir, { quarantineUnscannedUploads: true }));
    const qRes = await request(quarantinedApp)
      .get(`/api/applications/staff/attachments/${att.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(423);
    expect(qRes.body.code).toBe('ATTACHMENT_QUARANTINED');

    // Trigger a missing-permission 403 and verify PERMISSION_DENIED audit log is recorded
    await request(app)
      .get('/api/admin/backups')
      .set('Authorization', `Bearer ${loansUserToken}`)
      .expect(403);
    const permAudit = db
      .prepare("SELECT COUNT(*) as c FROM audit_logs WHERE action = 'PERMISSION_DENIED'")
      .get() as { c: number };
    expect(permAudit.c).toBeGreaterThanOrEqual(1);
  });

  it('QA-C-013, QA-C-014 & QA-B-004: strips X-Powered-By, sets frame-ancestors in production only, returns 400 on malformed JSON, and allows /portal/loan-estimator indexing', async () => {
    const devHealth = await request(app).get('/api/health').expect(200);
    expect(devHealth.headers['x-powered-by']).toBeUndefined();
    expect(devHealth.headers['x-frame-options']).toBeUndefined();

    const prodApp = createApp(
      db,
      buildTestConfig(tmpDir, {
        nodeEnv: 'production',
        mfaEncryptionKey: Buffer.alloc(32, 1),
        sessionSecret: Buffer.alloc(32, 2),
      })
    );
    const prodHealth = await request(prodApp).get('/api/health').expect(200);
    expect(prodHealth.headers['x-powered-by']).toBeUndefined();
    expect(prodHealth.headers['x-frame-options']).toBe('DENY');
    expect(prodHealth.headers['content-security-policy']).toContain("frame-ancestors 'none'");

    // QA-B-004: /portal/loan-estimator is public-discoverable (no X-Robots-Tag: noindex)
    const estHeaders = await request(app).get('/portal/loan-estimator');
    expect(estHeaders.headers['x-robots-tag']).toBeUndefined();

    // QA-C-014: Malformed JSON returns clean 400 INVALID_JSON instead of 500
    const badJson = await request(app)
      .post('/api/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email": "broken"')
      .expect(400);
    expect(badJson.body.code).toBe('INVALID_JSON');
  });

  it('QA-B-005: persists X-Idempotency-Key responses in SQLite so replays survive router/process restart', async () => {
    const idemKey = `wave2-idem-${Date.now()}`;
    const first = await request(app)
      .post('/api/admin/backups')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Idempotency-Key', idemKey)
      .send({ notes: 'Idempotency restart test' })
      .expect(201);

    // Mount a completely fresh Express app instance against the same SQLite database (simulating restart)
    const restartedApp = createApp(db, config);
    const replay = await request(restartedApp)
      .post('/api/admin/backups')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('X-Idempotency-Key', idemKey)
      .send({ notes: 'Idempotency restart test' })
      .expect(201);

    expect(replay.headers['x-idempotency-replayed']).toBe('true');
    expect(replay.body.backup.id).toBe(first.body.backup.id);
    expect(replay.body.backup.filename).toBe(first.body.backup.filename);
  });

  it('QA-B-008: remittance parser rejects negative amounts and gross-minus-fee reconciliation mismatches', async () => {
    const negCsvPath = path.join(tmpDir, 'bad-neg.csv');
    fs.writeFileSync(
      negCsvPath,
      'voucher,GROSS AMOUNT,Transaction Fee,reference number,NAME,AMOUNT,sender\nCV-1,-500,10,REF-1,Juan Cruz,-510,Treasury\n',
      'utf8'
    );
    const negResult = await parseRemittanceSpreadsheetFile(negCsvPath, 'bad-neg.csv');
    expect(negResult.ok).toBe(false);
    if (!negResult.ok) expect(negResult.error).toMatch(/negative monetary amount/i);

    const mismatchCsvPath = path.join(tmpDir, 'bad-mismatch.csv');
    fs.writeFileSync(
      mismatchCsvPath,
      'voucher,GROSS AMOUNT,Transaction Fee,reference number,NAME,AMOUNT,sender\nCV-2,1000,25,REF-2,Juan Cruz,900,Treasury\n',
      'utf8'
    );
    const mismatchResult = await parseRemittanceSpreadsheetFile(mismatchCsvPath, 'bad-mismatch.csv');
    expect(mismatchResult.ok).toBe(false);
    if (!mismatchResult.ok) expect(mismatchResult.error).toMatch(/reconciliation/i);

    const okCsvPath = path.join(tmpDir, 'ok-remit.csv');
    fs.writeFileSync(
      okCsvPath,
      'voucher,GROSS AMOUNT,Transaction Fee,reference number,NAME,AMOUNT,sender\nCV-3,1000,25,REF-3,Juan Cruz,975,Treasury\n',
      'utf8'
    );
    const okResult = await parseRemittanceSpreadsheetFile(okCsvPath, 'ok-remit.csv');
    expect(okResult.ok).toBe(true);
  });

  it('QA-B-011 & QA-B-013: supports signed stock adjustments with non-negative floor and equipment PATCH + audit logging', async () => {
    const item = await request(app)
      .post('/api/departments/supplies/items')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        sku: 'W2-SKU-001',
        name: 'Bond Paper Ream',
        category: 'Supplies',
        unit: 'ream',
        currentStock: 10,
        reorderLevel: 3,
      })
      .expect(201);
    const itemId = item.body.id;

    // Negative adjustment reduces stock by 4 -> 6
    const adjOk = await request(app)
      .post('/api/departments/supplies/movements')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ itemId, movementType: 'adjustment', quantity: -4, notes: 'Physical count correction' })
      .expect(201);
    expect(adjOk.body.currentStock).toBe(6);

    // Negative adjustment below 0 is rejected
    await request(app)
      .post('/api/departments/supplies/movements')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ itemId, movementType: 'adjustment', quantity: -10, notes: 'Impossible write-off' })
      .expect(400);

    // Create & update maintenance equipment + verify audit logs
    const eqCreate = await request(app)
      .post('/api/departments/maintenance/equipment')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        equipmentCode: 'EQ-W2-01',
        name: 'Backup Generator',
        category: 'Power',
        location: 'Lucena Annex',
        conditionStatus: 'good',
      })
      .expect(201);
    const eqId = eqCreate.body.id;

    const eqPatch = await request(app)
      .patch(`/api/departments/maintenance/equipment/${eqId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ conditionStatus: 'needs_service', notes: 'Scheduled oil change' })
      .expect(200);
    expect(eqPatch.body.success).toBe(true);

    const eqRow = db.prepare('SELECT condition_status FROM maintenance_equipment WHERE id = ?').get(eqId) as {
      condition_status: string;
    };
    expect(eqRow.condition_status).toBe('needs_service');

    const eqAudits = db
      .prepare("SELECT action FROM audit_logs WHERE action IN ('MAINTENANCE_EQUIPMENT_CREATED', 'MAINTENANCE_EQUIPMENT_UPDATED')")
      .all() as Array<{ action: string }>;
    expect(eqAudits.map((a) => a.action)).toContain('MAINTENANCE_EQUIPMENT_CREATED');
    expect(eqAudits.map((a) => a.action)).toContain('MAINTENANCE_EQUIPMENT_UPDATED');
  });

  it('QA-B-015, QA-B-016 & QA-B-017: reconciles diminishing totals to exact schedule sum, accounts for monthlySurchargePercent, and does not suppress APDS alternatives on low net proceeds', () => {
    const catalog = createDefaultLoanProductConfiguration();
    const baseInput = (overrides: Partial<LoanCalculationInputs>): LoanCalculationInputs => ({
      memberName: 'Financial Accuracy Member',
      borrowerAge: 38,
      borrowerCategory: 'Member',
      productId: 'LEGACY-REGULAR-APDS',
      grossAmount: 100000,
      termMonths: 24,
      annualInterestRatePercent: 9.0,
      monthlyNetPay: 22000,
      existingShareCapital: 25000,
      outstandingLoanBalance: 0,
      startDate: '2026-12-01',
      ...overrides,
    });

    // QA-B-015: Diminishing summary totals match SUM(schedule) to the exact centavo
    const dimInput = baseInput({ grossAmount: 123456, termMonths: 36, annualInterestRatePercent: 9.5 });
    const dim = calculateLoanAssessment(dimInput, catalog);
    const dimProduct = catalog.products.find((p) => p.productId === dimInput.productId)!;
    const schedule = generateRepaymentSchedule(dimInput, dimProduct, dim);
    const sumInterest = Math.round(schedule.reduce((s, r) => s + r.interestPayment, 0) * 100) / 100;
    const sumPayments = Math.round(schedule.reduce((s, r) => s + r.totalPayment, 0) * 100) / 100;
    expect(dim.totalScheduledInterest).toBe(sumInterest);
    expect(dim.totalScheduledPayments).toBe(sumPayments);

    // QA-B-016: Product with monthlySurchargePercent produces suggestedLoanableAmount whose total monthly payment fits NTHP disposable capacity
    const surchargeCatalog = createDefaultLoanProductConfiguration();
    const surchargeProduct = {
      ...surchargeCatalog.products.find((p) => p.productId === 'LEGACY-REGULAR-APDS')!,
      productId: 'TEST-SURCHARGE-PRODUCT',
      name: 'Test Surcharge Loan',
      monthlySurchargePercent: 1.5,
      isApds: true,
    };
    surchargeCatalog.products.push(surchargeProduct);
    const surResult = calculateLoanAssessment(
      baseInput({
        productId: 'TEST-SURCHARGE-PRODUCT',
        grossAmount: 200000,
        termMonths: 12,
        monthlyNetPay: 14000,
      }),
      surchargeCatalog
    );
    expect(surResult.suggestedLoanableAmount).not.toBeNull();
    if (surResult.suggestedLoanableAmount && surResult.suggestedLoanableAmount > 0) {
      const recheck = calculateLoanAssessment(
        baseInput({
          productId: 'TEST-SURCHARGE-PRODUCT',
          grossAmount: surResult.suggestedLoanableAmount,
          termMonths: 12,
          monthlyNetPay: 14000,
        }),
        surchargeCatalog
      );
      // Disposable APDS capacity for 14,000 net pay above 5,000 GAA NTHP floor = 9,000
      expect(recheck.totalMonthlyPayment).toBeLessThanOrEqual(9000 + 1);
    }

    // QA-B-017: Even when current product's netProceeds < 5000 (e.g., short-term Fast Loan with offset),
    // viable APDS alternatives whose own estimatedNetProceeds >= 5000 are NOT suppressed
    const lowCurrentNet = calculateLoanAssessment(
      baseInput({
        productId: 'LEGACY-FAST',
        grossAmount: 6000,
        termMonths: 6,
        annualInterestRatePercent: 10.0,
        monthlyNetPay: 20000,
        existingShareCapital: 40000,
        outstandingLoanBalance: 2000,
      }),
      catalog
    );
    expect(lowCurrentNet.netProceeds).toBeLessThan(5000);
    const apdsAlts = lowCurrentNet.alternatives.filter((a) => a.group === 'apds');
    expect(apdsAlts.length).toBeGreaterThan(0);
    expect(apdsAlts.every((a) => (a.estimatedNetProceeds ?? 0) >= 5000)).toBe(true);
  });

  it('QA-D-005, QA-D-006 & QA-D-010: applies date filters consistently to reports summary & export (preserving QA-FG-003) and uses tasks_fts search', async () => {
    // Seed a unique searchable task in LON for FTS verification
    const ftsToken = 'XylophoneAuditLedgerToken';
    await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: `Verify ${ftsToken} reconciliation`,
        description: 'Wave 2 FTS5 full-text search verification task',
        departmentId: lonDeptId,
      })
      .expect(201);

    const searchRes = await request(app)
      .get(`/api/tasks?search=${ftsToken}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(searchRes.body.tasks.some((t: { title: string }) => t.title.includes(ftsToken))).toBe(true);

    // Date-range filtering on reports/summary & reports/export for an empty historical window returns 0 tasks
    const emptySummary = await request(app)
      .get('/api/reports/summary?dateFrom=2010-01-01&dateTo=2010-01-31')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(emptySummary.body.kpis.totalTasks).toBe(0);
    expect(emptySummary.body.kpis.overdueTasks).toBe(0);
    expect(emptySummary.body.departmentComparison.every((d: { total_tasks: number }) => d.total_tasks === 0)).toBe(true);

    const emptyExport = await request(app)
      .get('/api/reports/export?reportType=tasks&format=csv&dateFrom=2010-01-01&dateTo=2010-01-31')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(emptyExport.text).toContain('No records matching filters');

    // QA-FG-003 preserved: Executive-only user receives aggregate KPIs with date filters, still blocked from operational CSV export
    const execSummary = await request(app)
      .get('/api/reports/summary?dateFrom=2010-01-01&dateTo=2010-01-31')
      .set('Authorization', `Bearer ${execOnlyToken}`)
      .expect(200);
    expect(execSummary.body.kpis.totalTasks).toBe(0);
    expect(execSummary.body.workloadByEmployee).toEqual([]);
    expect(execSummary.body.drilldownRows).toEqual([]);

    await request(app)
      .get('/api/reports/export?reportType=tasks&format=csv&dateFrom=2010-01-01&dateTo=2010-01-31')
      .set('Authorization', `Bearer ${execOnlyToken}`)
      .expect(403);
  });

  it('QA-D-007: retention enforcement purges aged login history, expired idempotency keys, and aged declined membership applications', async () => {
    // Seed aged login history, expired idempotency key, and aged declined membership application
    db.prepare(
      `INSERT INTO login_history (user_id, email_attempted, success, created_at)
       VALUES (?, 'old@qpstempc.test', 1, datetime('now', '-500 days'))`
    ).run(loansUserId);
    db.prepare(
      `INSERT INTO idempotency_keys (composite_key, status_code, body_json, expires_at)
       VALUES ('expired-key-test', 200, '{}', ?)`
    ).run(Date.now() - 10_000);
    const oldDeclinedId = Number(
      db
        .prepare(
          `INSERT INTO membership_applications (
             reference_code, full_name, date_of_birth, home_address, mobile_number,
             employment_type, school_or_agency, preferred_branch, status, updated_at
           ) VALUES ('MEM-OLD-0001', 'Aged Declined Applicant', '1988-01-01', 'Old Addr', '09170000001',
                     'DepEd Teaching', 'Old School', 'Lucena Main', 'declined', datetime('now', '-500 days'))`
        )
        .run().lastInsertRowid
    );

    const retRes = await request(app)
      .post('/api/admin/privacy/enforce-retention')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(retRes.body.purged.purgedLoginHistory).toBeGreaterThanOrEqual(1);
    expect(retRes.body.purged.purgedIdempotencyKeys).toBeGreaterThanOrEqual(1);
    expect(retRes.body.purged.purgedDeclinedMembership).toBeGreaterThanOrEqual(1);

    const stillThere = db.prepare('SELECT id FROM membership_applications WHERE id = ?').get(oldDeclinedId);
    expect(stillThere).toBeUndefined();
  });
});
