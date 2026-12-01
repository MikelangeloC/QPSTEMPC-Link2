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

describe('Phase 1: Automation Engine, Recurring Tasks, SLA/Expiry Alerts & Document Preview', () => {
  let tmpDir: string;
  let db: AppDb;
  let config: AppConfig;
  let app: ReturnType<typeof createApp>;

  let adminToken: string;
  let adminId: number;
  let staffToken: string;
  let staffId: number;
  let loansDeptId: number;
  let misDeptId: number;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qpstempc-phase1-test-'));
    config = getConfig({
      databasePath: path.join(tmpDir, 'phase1.sqlite'),
      storageRoot: path.join(tmpDir, 'uploads'),
      backupDir: path.join(tmpDir, 'backups'),
    });
    db = openDatabase(config.databasePath);
    runMigrationsAndSeed(db);
    app = createApp(db, config);

    const boot = await request(app)
      .post('/api/auth/bootstrap')
      .send({
        fullName: 'Phase1 SysAdmin',
        email: 'admin.phase1@qpstempc.org',
        employeeCode: 'EMP-9001',
        password: 'AdminBootstrapPass!2026',
      })
      .expect(201);
    adminToken = boot.body.token;
    const meRes = await request(app)
      .get('/api/auth/me')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    adminId = meRes.body.user.id;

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

    const staffRes = await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        employeeCode: 'EMP-9002',
        fullName: 'Phase1 Loans Officer',
        email: 'staff.phase1@qpstempc.org',
        initialPassword: 'StaffUserPass!2026',
        roleId: roleMap.get('employee'),
        primaryDepartmentId: loansDeptId,
        mustChangePassword: false,
      })
      .expect(201);
    staffId = staffRes.body.id;

    const staffLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'staff.phase1@qpstempc.org', password: 'StaffUserPass!2026' })
      .expect(200);
    staffToken = staffLogin.body.token;
  });

  afterAll(() => {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('auto-spawns the next recurring task occurrence with cloned checklists upon completion (and is idempotent)', async () => {
    const createRes = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Monthly Cooperative Liquidity Reconciliation',
        description: 'Reconcile branch cashbooks against main ledger.',
        taskScope: 'department',
        departmentId: loansDeptId,
        assigneeId: staffId,
        priority: 'high',
        startDate: '2026-03-01',
        dueDate: '2026-03-15',
        isRecurring: true,
        recurrenceRule: 'monthly',
        checklistItems: ['Verify cash counts', 'Sign variance sheet'],
      })
      .expect(201);

    const parentTaskId = createRes.body.task.id as number;

    // Valid workflow: todo -> in_progress -> completed
    await request(app)
      .patch(`/api/tasks/${parentTaskId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'in_progress' })
      .expect(200);

    const patchRes = await request(app)
      .patch(`/api/tasks/${parentTaskId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'completed' })
      .expect(200);

    expect(patchRes.body.nextRecurringTaskId).toBeTypeOf('number');
    const childTaskId = patchRes.body.nextRecurringTaskId as number;

    const childDetail = await request(app)
      .get(`/api/tasks/${childTaskId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(childDetail.body.task.parent_task_id).toBe(parentTaskId);
    expect(childDetail.body.task.status).toBe('todo');
    expect(childDetail.body.task.is_recurring).toBe(1);
    expect(childDetail.body.task.due_date).toBe('2026-04-15');
    expect(childDetail.body.checklists).toHaveLength(2);
    expect(childDetail.body.checklists.every((c: { is_completed: number }) => c.is_completed === 0)).toBe(true);

    // Triggering automation sweep must NOT spawn a duplicate child
    const sweepRes = await request(app)
      .post('/api/admin/automation/run')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(sweepRes.body.summary.recurringTasksSpawned).toBe(0);

    const childrenCount = (
      db
        .prepare('SELECT COUNT(*) as c FROM tasks WHERE parent_task_id = ? AND deleted_at IS NULL')
        .get(parentTaskId) as { c: number }
    ).c;
    expect(childrenCount).toBe(1);
  });

  it('auto-dispatches due scheduled broadcast campaigns while respecting RA 10173 opt-outs', async () => {
    const pwHash = hashPassword('MemberPass!2026');
    const m1 = db
      .prepare(
        `INSERT INTO member_accounts (
          member_code, mobile_number, email, password_hash, full_name,
          membership_number, branch_or_office, account_status, mobile_verified, email_verified
        ) VALUES ('MBR-P1-01', '+639171234561', 'elena.p1@example.com', ?, 'Elena Cruz', 'MEM-P1-01', 'Lucena Main Office', 'verified_member', 1, 1)`
      )
      .run(pwHash);
    const m2 = db
      .prepare(
        `INSERT INTO member_accounts (
          member_code, mobile_number, email, password_hash, full_name,
          membership_number, branch_or_office, account_status, mobile_verified, email_verified
        ) VALUES ('MBR-P1-02', '+639171234562', 'marco.p1@example.com', ?, 'Marco Reyes', 'MEM-P1-02', 'Lucena Main Office', 'verified_member', 1, 1)`
      )
      .run(pwHash);

    db.prepare(
      `INSERT INTO broadcast_contacts (member_account_id, membership_number, full_name, mobile_number, email, membership_status, area_municipality, branch, is_mobile_valid, is_email_valid)
       VALUES (?, 'MEM-P1-01', 'Elena Cruz', '+639171234561', 'elena.p1@example.com', 'active', 'Lucena City', 'Lucena Main Office', 1, 1)`
    ).run(Number(m1.lastInsertRowid));

    const c2 = db
      .prepare(
        `INSERT INTO broadcast_contacts (member_account_id, membership_number, full_name, mobile_number, email, membership_status, area_municipality, branch, is_mobile_valid, is_email_valid)
         VALUES (?, 'MEM-P1-02', 'Marco Reyes', '+639171234562', 'marco.p1@example.com', 'active', 'Lucena City', 'Lucena Main Office', 1, 1)`
      )
      .run(Number(m2.lastInsertRowid));

    // Opt out Marco from promotions across all channels via API
    await request(app)
      .post('/api/broadcasts/opt-outs')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        contactId: Number(c2.lastInsertRowid),
        mobileNumber: '09171234562',
        email: 'marco.p1@example.com',
        category: 'promotions',
        channel: 'all',
        reason: 'RA 10173 member opt-out',
      })
      .expect(201);

    // Create campaign via real API and mark it approved + scheduled in the past
    const cmpCreate = await request(app)
      .post('/api/broadcasts/campaigns')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        title: 'Scheduled Dividend Promo',
        category: 'promotions',
        audienceLogic: 'AND',
        audienceRules: [{ field: 'membership_status', operator: 'equals', value: 'active' }],
        channels: ['portal'],
        subject: 'Dividend Program Update',
        portalBody: 'Hello {{first_name}}, please review our latest program.',
        submitForApproval: true,
      })
      .expect(201);
    const campaignId = cmpCreate.body.id as number;

    await request(app)
      .post(`/api/broadcasts/campaigns/${campaignId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    db.prepare(
      `UPDATE broadcast_campaigns
       SET status = 'scheduled', scheduled_at = datetime('now', '-5 minutes')
       WHERE id = ?`
    ).run(campaignId);

    const sweepRes = await request(app)
      .post('/api/admin/automation/run')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(sweepRes.body.summary.scheduledBroadcastsDispatched).toBe(1);

    const campaignRow = db
      .prepare('SELECT status, sent_at FROM broadcast_campaigns WHERE id = ?')
      .get(campaignId) as { status: string; sent_at: string | null };
    expect(campaignRow.status).toBe('sent');
    expect(campaignRow.sent_at).toBeTruthy();

    const deliveredCount = (
      db
        .prepare(`SELECT COUNT(*) as c FROM broadcast_deliveries WHERE campaign_id = ? AND status = 'delivered'`)
        .get(campaignId) as { c: number }
    ).c;
    const suppressedCount = (
      db
        .prepare(`SELECT COUNT(*) as c FROM broadcast_deliveries WHERE campaign_id = ? AND status = 'suppressed_opt_out'`)
        .get(campaignId) as { c: number }
    ).c;
    expect(deliveredCount).toBe(1);
    expect(suppressedCount).toBe(1);

    const auditEntry = db
      .prepare(`SELECT action FROM audit_logs WHERE action = 'BROADCAST_CAMPAIGN_AUTO_DISPATCHED' AND entity_id = ?`)
      .get(String(campaignId));
    expect(auditEntry).toBeTruthy();
  });

  it('sends daily-deduplicated SLA alerts, auto-expires past-due documents, creates scheduled backups, and enforces RBAC', async () => {
    // Non-admin cannot manually run automation sweep
    await request(app)
      .post('/api/admin/automation/run')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(403);

    // Create an overdue task assigned to staff
    await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'Overdue Audit Evidence Pack',
        description: 'Past-due compliance pack.',
        taskScope: 'individual',
        departmentId: loansDeptId,
        assigneeId: staffId,
        priority: 'critical',
        dueDate: '2025-01-10',
      })
      .expect(201);

    // Create an overdue interdepartmental request
    await request(app)
      .post('/api/requests')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        title: 'Urgent Core Banking Patch',
        category: 'IT Support',
        receivingDepartmentId: misDeptId,
        priority: 'urgent',
        deadline: '2025-01-12',
        description: 'Apply urgent security update to core cooperative terminal.',
      })
      .expect(201);

    // Assign head on MIS dept so request SLA alert has a clear recipient
    db.prepare('UPDATE departments SET head_user_id = ? WHERE id = ?').run(adminId, misDeptId);

    // Upload a controlled document that is already past expiration
    const expiredDocRes = await request(app)
      .post('/api/documents')
      .set('Authorization', `Bearer ${adminToken}`)
      .field('title', 'Expired Compliance Permit')
      .field('category', 'Policy & Compliance')
      .field('accessLevel', 'restricted')
      .field('expiresAt', '2024-12-31')
      .attach('file', Buffer.from('permit_id,status\nPRM-01,valid\n', 'utf-8'), {
        filename: 'compliance-permit.csv',
        contentType: 'text/csv',
      })
      .expect(201);
    const expiredDocId = expiredDocRes.body.document.id as number;

    // First sweep: issues alerts, auto-expires doc, creates automated backup (none exists yet)
    const sweep1 = await request(app)
      .post('/api/admin/automation/run')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(sweep1.body.summary.taskDeadlineAlertsSent).toBeGreaterThanOrEqual(1);
    expect(sweep1.body.summary.requestDeadlineAlertsSent).toBeGreaterThanOrEqual(1);
    expect(sweep1.body.summary.documentsAutoExpired).toBe(1);
    expect(sweep1.body.summary.documentExpiryAlertsSent).toBeGreaterThanOrEqual(1);

    // Confirm an automated paired DR backup archive (.tar.gz) was created, verified, and recorded
    const autoBackups = db
      .prepare(`SELECT backup_filename, sha256_hash, status FROM backup_records WHERE backup_filename LIKE 'qpstempc-link-auto-%.tar.gz'`)
      .all() as Array<{ backup_filename: string; sha256_hash: string; status: string }>;
    expect(autoBackups.length).toBeGreaterThanOrEqual(1);
    expect(autoBackups[0].sha256_hash).toHaveLength(64);
    expect(autoBackups[0].status).toBe('verified');

    const docStatus = (
      db.prepare('SELECT status FROM documents WHERE id = ?').get(expiredDocId) as { status: string }
    ).status;
    expect(docStatus).toBe('expired');

    // Second sweep on the same day: alerts deduplicated, backup already fresh
    const sweep2 = await request(app)
      .post('/api/admin/automation/run')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(sweep2.body.summary.taskDeadlineAlertsSent).toBe(0);
    expect(sweep2.body.summary.requestDeadlineAlertsSent).toBe(0);
    expect(sweep2.body.summary.documentsAutoExpired).toBe(0);
    expect(sweep2.body.summary.automatedBackupCreated).toBe(false);

    // System health exposes automation telemetry
    const healthRes = await request(app)
      .get('/api/admin/system-health')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(healthRes.body.automation).toBeDefined();
    expect(healthRes.body.automation.totalRuns).toBeGreaterThanOrEqual(2);
    expect(healthRes.body.automation.lastSummary).toBeTruthy();

    // Document preview: safe inline headers + text/plain normalization + RBAC enforcement + CSP frame-src blob:
    await request(app)
      .get(`/api/documents/${expiredDocId}/download?preview=true`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(403);

    const previewRes = await request(app)
      .get(`/api/documents/${expiredDocId}/download?preview=true`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(previewRes.headers['content-disposition']).toMatch(/^inline;/);
    expect(previewRes.headers['content-type']).toMatch(/^text\/plain/);
    expect(previewRes.headers['x-content-type-options']).toBe('nosniff');
    expect(previewRes.headers['content-security-policy']).toContain("frame-src 'self' blob:");
    expect(previewRes.text).toContain('PRM-01');

    const previewAudit = db
      .prepare(`SELECT action FROM audit_logs WHERE action = 'DOCUMENT_PREVIEWED' AND entity_id = ?`)
      .get(String(expiredDocId));
    expect(previewAudit).toBeTruthy();
  });
});
