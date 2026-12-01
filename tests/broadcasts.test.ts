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

describe('Member Broadcasts, Targeted Campaigns, RA 10173 Opt-Outs & Auditor Governance', () => {
  let tmpDir: string;
  let db: AppDb;
  let config: AppConfig;
  let app: ReturnType<typeof createApp>;

  let adminToken: string;
  let staffToken: string;
  let approverToken: string;
  let auditorToken: string;
  let portalMember1Id: number;
  let portalMember2Id: number;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qpstempc-broadcasts-test-'));
    config = getConfig({
      databasePath: path.join(tmpDir, 'broadcasts.sqlite'),
      storageRoot: path.join(tmpDir, 'uploads'),
      backupDir: path.join(tmpDir, 'backups'),
    });
    db = openDatabase(config.databasePath);
    runMigrationsAndSeed(db);
    app = createApp(db, config);

    // 1. Bootstrap System Admin
    const boot = await request(app)
      .post('/api/auth/bootstrap')
      .send({
        fullName: 'System Admin',
        email: 'admin@qpstempc.org',
        employeeCode: 'EMP-0001',
        password: 'AdminBootstrapPass!2026',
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

    const createAndLoginStaff = async (spec: {
      code: string;
      name: string;
      email: string;
      role: string;
      dept: string;
    }): Promise<string> => {
      const password = 'StaffPassword!2026';
      await request(app)
        .post('/api/admin/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          employeeCode: spec.code,
          fullName: spec.name,
          email: spec.email,
          initialPassword: password,
          roleId: roleMap.get(spec.role)!,
          primaryDepartmentId: deptMap.get(spec.dept)!,
          mustChangePassword: false,
        })
        .expect(201);

      const login = await request(app)
        .post('/api/auth/login')
        .send({ email: spec.email, password })
        .expect(200);
      return login.body.token as string;
    };

    staffToken = await createAndLoginStaff({
      code: 'EMP-0020',
      name: 'Marketing Coordinator',
      email: 'mkt@qpstempc.org',
      role: 'employee',
      dept: 'MKT',
    });

    approverToken = await createAndLoginStaff({
      code: 'EMP-0021',
      name: 'General Manager',
      email: 'gm@qpstempc.org',
      role: 'management',
      dept: 'HRC',
    });

    auditorToken = await createAndLoginStaff({
      code: 'EMP-0022',
      name: 'Internal Auditor',
      email: 'auditor@qpstempc.org',
      role: 'auditor',
      dept: 'HRC',
    });

    // Seed 2 verified Member Portal accounts so Portal broadcast delivery can be verified end-to-end
    const pwHash = hashPassword('MemberPass!2026');
    const ins1 = db
      .prepare(
        `INSERT INTO member_accounts (
          member_code, mobile_number, email, password_hash, full_name,
          membership_number, branch_or_office, account_status, mobile_verified, email_verified
        ) VALUES ('MBR-2026-0101', '+639171110001', 'alice@deped.test', ?, 'Alice Santos', 'QP-2018-0101', 'Lucena Main Office', 'verified_member', 1, 1)`
      )
      .run(pwHash);
    portalMember1Id = Number(ins1.lastInsertRowid);

    const ins2 = db
      .prepare(
        `INSERT INTO member_accounts (
          member_code, mobile_number, email, password_hash, full_name,
          membership_number, branch_or_office, account_status, mobile_verified, email_verified
        ) VALUES ('MBR-2026-0102', '+639171110002', 'bruno@deped.test', ?, 'Bruno Reyes', 'QP-2020-0102', 'Tayabas Satellite Office', 'verified_member', 1, 1)`
      )
      .run(pwHash);
    portalMember2Id = Number(ins2.lastInsertRowid);
  });

  afterAll(() => {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('imports CSV member rosters with column mapping, deduplication, PH mobile normalization, and permanent opt-out persistence', async () => {
    // Sync portal accounts first
    const syncRes = await request(app)
      .post('/api/broadcasts/contacts/sync-portal')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);
    expect(syncRes.body.inserted).toBe(2);

    // Record a permanent RA 10173 opt-out for Bruno Reyes BEFORE re-import
    await request(app)
      .post('/api/broadcasts/opt-outs')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        mobileNumber: '09171110002',
        category: 'promotions',
        channel: 'all',
        reason: 'Member declined promotional notices under RA 10173.',
      })
      .expect(201);

    const csvContent = [
      'Member Name,Ref No,Phone,Email Addr,Status,Town,School District,Office,Joined',
      'Bruno Reyes,QP-2020-0102,09171110002,bruno@deped.test,active,Tayabas City,Tayabas West,Tayabas Satellite Office,2020-04-10',
      'Clara Mendoza,QP-2015-0500,09182223333,clara@deped.test,active,Lucena City,Lucena South,Lucena Main Office,2015-05-01',
      'Clara Mendoza Duplicate,QP-2015-0500,09182223333,clara@deped.test,active,Lucena City,Lucena South,Lucena Main Office,2015-05-01',
      'Invalid Mobile Member,QP-2026-0999,0917-BAD-NUM,bad@deped.test,active,Sariaya,Sariaya East,Sariaya Branch,2026-11-01',
    ].join('\n');

    // Step 1: Preview CSV headers & suggested mapping
    const previewRes = await request(app)
      .post('/api/broadcasts/contacts/import/preview')
      .set('Authorization', `Bearer ${staffToken}`)
      .attach('file', Buffer.from(csvContent, 'utf8'), 'roster.csv')
      .expect(200);
    expect(previewRes.body.totalRows).toBe(4);
    expect(previewRes.body.headers).toContain('Member Name');

    // Step 2: Commit with explicit custom column mapping
    const mapping = {
      full_name: 'Member Name',
      membership_number: 'Ref No',
      mobile_number: 'Phone',
      email: 'Email Addr',
      membership_status: 'Status',
      area_municipality: 'Town',
      district: 'School District',
      branch: 'Office',
      admission_date: 'Joined',
    };
    const commitRes = await request(app)
      .post('/api/broadcasts/contacts/import/commit')
      .set('Authorization', `Bearer ${staffToken}`)
      .field('fieldMapping', JSON.stringify(mapping))
      .attach('file', Buffer.from(csvContent, 'utf8'), 'roster.csv')
      .expect(201);

    expect(commitRes.body.importedCount).toBe(2); // Clara + Invalid Mobile Member
    expect(commitRes.body.updatedCount).toBe(1); // Bruno updated
    expect(commitRes.body.duplicateCount).toBe(1); // Duplicate Clara skipped
    expect(commitRes.body.invalidContactCount).toBe(1); // Invalid mobile flagged
    expect(commitRes.body.permanentOptOutMatchesPreserved).toBe(1); // Bruno's opt-out survived re-import!

    // Verify normalization of Clara's phone to +639182223333
    const contactsRes = await request(app)
      .get('/api/broadcasts/contacts?q=Clara')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);
    expect(contactsRes.body.contacts[0].mobile_number).toBe('+639182223333');
    expect(contactsRes.body.contacts[0].is_mobile_valid).toBe(1);
  });

  it('evaluates AND/OR audiences accurately and calculates GSM-7/Unicode SMS segments & PHP cost', async () => {
    // OR rule: Lucena City OR Tayabas City
    const orPreview = await request(app)
      .post('/api/broadcasts/audiences/preview')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        logic: 'OR',
        rules: [
          { field: 'area_municipality', operator: 'equals', value: 'Lucena City' },
          { field: 'area_municipality', operator: 'equals', value: 'Tayabas City' },
        ],
        category: 'promotions',
        channels: ['portal', 'sms'],
        smsBody: 'QPSTEMPC Advisory: Annual Coop Promo is live!',
      })
      .expect(200);

    // Alice (Lucena), Clara (Lucena), Bruno (Tayabas — opted out of promotions!)
    expect(orPreview.body.deduplicatedCount).toBe(3);
    expect(orPreview.body.suppressedOptOut).toBe(1);
    expect(orPreview.body.smsEligible).toBe(2);
    expect(orPreview.body.smsEstimate.encoding).toBe('GSM-7');
    expect(orPreview.body.smsEstimate.segments).toBe(1);
    expect(orPreview.body.smsEstimate.estimatedCostPhp).toBeCloseTo(1.12, 2);

    // AND rule: Lucena City AND 5+ completed years
    const andPreview = await request(app)
      .post('/api/broadcasts/audiences/preview')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        logic: 'AND',
        rules: [
          { field: 'area_municipality', operator: 'equals', value: 'Lucena City' },
          { field: 'min_years_membership', operator: 'gte', value: 5 },
        ],
        category: 'announcements',
        channels: ['sms'],
        smsBody: '🎉 Unicode emoji alert for tenured Lucena members!',
      })
      .expect(200);

    expect(andPreview.body.smsEstimate.encoding).toBe('Unicode');
    expect(andPreview.body.deduplicatedCount).toBeGreaterThanOrEqual(1);
  });

  it('enforces maker-checker separation of duties, blocks sensitive credentials, suppresses opt-outs, and delivers Portal notices', async () => {
    // Sensitive content blocked under RA 10173 data minimization
    await request(app)
      .post('/api/broadcasts/campaigns')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        title: 'Bad Security Broadcast',
        category: 'announcements',
        channels: ['sms'],
        smsBody: 'Please reply with your ATM PIN to verify your cooperative account.',
      })
      .expect(400);

    // Approver creates a campaign — verify they CANNOT self-approve!
    const selfCmp = await request(app)
      .post('/api/broadcasts/campaigns')
      .set('Authorization', `Bearer ${approverToken}`)
      .send({
        title: 'Self-Approval Guard Test',
        category: 'announcements',
        channels: ['portal'],
        subject: 'Guard Check',
        portalBody: 'Testing maker-checker enforcement.',
        submitForApproval: true,
      })
      .expect(201);

    const selfApproveRes = await request(app)
      .post(`/api/broadcasts/campaigns/${selfCmp.body.id}/approve`)
      .set('Authorization', `Bearer ${approverToken}`)
      .expect(403);
    expect(selfApproveRes.body.code).toBe('SEPARATION_OF_DUTIES');

    // Staff creates a real promotions campaign -> Test Send -> Submit -> Approver approves & dispatches
    const cmpRes = await request(app)
      .post('/api/broadcasts/campaigns')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        title: 'Holiday Cooperative Promo Advisory',
        category: 'promotions',
        audienceLogic: 'AND',
        audienceRules: [{ field: 'membership_status', operator: 'equals', value: 'active' }],
        channels: ['portal', 'sms'],
        subject: 'QPSTEMPC Holiday Member Promo',
        portalBody: 'Enjoy special member cooperative benefits this holiday season.',
        smsBody: 'QPSTEMPC: Special member promo open now at Lucena & Satellite offices.',
        submitForApproval: false,
      })
      .expect(201);

    const cmpId = cmpRes.body.id as number;

    // Test Send before approval
    const testRes = await request(app)
      .post(`/api/broadcasts/campaigns/${cmpId}/test-send`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ testMobile: '09171234567' })
      .expect(200);
    expect(testRes.body.tested).toBe(true);
    expect(testRes.body.results).toHaveLength(2);

    // Submit -> Approve -> Dispatch
    await request(app)
      .post(`/api/broadcasts/campaigns/${cmpId}/submit`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);

    await request(app)
      .post(`/api/broadcasts/campaigns/${cmpId}/approve`)
      .set('Authorization', `Bearer ${approverToken}`)
      .expect(200);

    const sendRes = await request(app)
      .post(`/api/broadcasts/campaigns/${cmpId}/send`)
      .set('Authorization', `Bearer ${approverToken}`)
      .expect(200);

    // Alice received Portal notice; Bruno was suppressed on BOTH portal & sms because of permanent promotions opt-out!
    expect(sendRes.body.summary.portalDelivered).toBe(1);
    expect(sendRes.body.summary.suppressedOptOut).toBeGreaterThanOrEqual(2);

    const aliceNotifs = db
      .prepare(`SELECT * FROM member_notifications WHERE member_id = ? AND category = 'promotions'`)
      .all(portalMember1Id);
    const brunoNotifs = db
      .prepare(`SELECT * FROM member_notifications WHERE member_id = ? AND category = 'promotions'`)
      .all(portalMember2Id);
    expect(aliceNotifs.length).toBe(1);
    expect(brunoNotifs.length).toBe(0);
  });

  it('sends pre-approved individual status notices and blocks non-status-notice templates', async () => {
    const tplsRes = await request(app)
      .get('/api/broadcasts/templates')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);
    const statusTpl = tplsRes.body.templates.find(
      (t: { template_type: string; is_approved: number }) => t.template_type === 'status_notice' && t.is_approved === 1
    );
    const campaignTpl = tplsRes.body.templates.find(
      (t: { template_type: string }) => t.template_type === 'campaign'
    );
    const aliceContact = db
      .prepare(`SELECT id FROM broadcast_contacts WHERE member_account_id = ?`)
      .get(portalMember1Id) as { id: number };

    // Campaign template rejected for individual status notices
    await request(app)
      .post('/api/broadcasts/status-notices')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        contactId: aliceContact.id,
        templateId: campaignTpl.id,
        channels: ['portal'],
      })
      .expect(400);

    // Pre-approved status notice succeeds and logs Portal delivery
    const ntcRes = await request(app)
      .post('/api/broadcasts/status-notices')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        contactId: aliceContact.id,
        templateId: statusTpl.id,
        channels: ['portal', 'sms'],
      })
      .expect(201);
    expect(ntcRes.body.noticeCode).toMatch(/^NTC-/);
    expect(ntcRes.body.deliveryResults).toEqual(
      expect.arrayContaining([{ channel: 'portal', status: 'delivered' }])
    );
  });

  it('grants read-only Auditor full report/export/audit access while blocking all mutations', async () => {
    // Allowed read & export operations
    await request(app)
      .get('/api/broadcasts/overview')
      .set('Authorization', `Bearer ${auditorToken}`)
      .expect(200);

    const reportRes = await request(app)
      .get('/api/broadcasts/reports?period=all')
      .set('Authorization', `Bearer ${auditorToken}`)
      .expect(200);
    expect(reportRes.body.totals.campaignCount).toBeGreaterThanOrEqual(2);
    expect(reportRes.body.totals.portalDelivered).toBeGreaterThanOrEqual(1);

    const csvRes = await request(app)
      .get('/api/broadcasts/reports/export?format=csv&period=all')
      .set('Authorization', `Bearer ${auditorToken}`)
      .expect(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');

    const xlsxRes = await request(app)
      .get('/api/broadcasts/reports/export?format=xlsx&period=all')
      .set('Authorization', `Bearer ${auditorToken}`)
      .expect(200);
    expect(xlsxRes.headers['content-type']).toContain('spreadsheetml.sheet');

    await request(app)
      .get('/api/admin/audit-logs')
      .set('Authorization', `Bearer ${auditorToken}`)
      .expect(200);

    // Strictly blocked write / approval mutations
    await request(app)
      .post('/api/broadcasts/campaigns')
      .set('Authorization', `Bearer ${auditorToken}`)
      .send({
        title: 'Auditor Unauthorized Campaign',
        category: 'announcements',
        channels: ['portal'],
        portalBody: 'Should be rejected.',
      })
      .expect(403);

    await request(app)
      .post('/api/broadcasts/opt-outs')
      .set('Authorization', `Bearer ${auditorToken}`)
      .send({
        mobileNumber: '+639179999999',
        category: 'all',
        channel: 'all',
        reason: 'Unauthorized mutation attempt',
      })
      .expect(403);
  });

  it('supports bounded server-backed search pagination for staff and member pickers', async () => {
    const staffSearch = await request(app)
      .get('/api/org/employees?status=active&limit=2')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);
    expect(staffSearch.body.employees.length).toBeLessThanOrEqual(2);
    expect(staffSearch.body.total).toBeGreaterThanOrEqual(staffSearch.body.employees.length);
    expect(staffSearch.body.total).toBeGreaterThanOrEqual(3);

    const contactPage1 = await request(app)
      .get('/api/broadcasts/contacts?q=Lucena&limit=1&offset=0')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);
    expect(contactPage1.body.contacts.length).toBe(1);
    expect(contactPage1.body.total).toBeGreaterThanOrEqual(2);

    const contactPage2 = await request(app)
      .get('/api/broadcasts/contacts?q=Lucena&limit=1&offset=1')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);
    expect(contactPage2.body.contacts.length).toBe(1);
    expect(contactPage2.body.contacts[0].id).not.toBe(contactPage1.body.contacts[0].id);

    // Verify gzip compression kicks in on responses above the 1KB threshold
    const compressedRes = await request(app)
      .get('/llms-full.txt')
      .set('Accept-Encoding', 'gzip')
      .expect(200);
    expect(compressedRes.headers['content-encoding']).toBe('gzip');
  });

  it('supports SQLite FTS5 search, server-side pagination totals, and async background import jobs', async () => {
    // 1. Async background CSV import returning 202 + jobId, then polling to completion
    const asyncCsv = [
      'Full Name,Membership No,Mobile,Email,Status,Municipality,District,Branch',
      'Zenaida FTS5 Member,MEM-2026-9901,09185550101,zenaida@qpstempc.test,active,Sariaya,District II,Lucena Main Office',
      'Yolanda Async Member,MEM-2026-9902,09185550102,yolanda@qpstempc.test,active,Tayabas,District I,Lucena Main Office',
    ].join('\n');

    const startRes = await request(app)
      .post('/api/broadcasts/contacts/import/commit?async=1')
      .set('Authorization', `Bearer ${staffToken}`)
      .attach('file', Buffer.from(asyncCsv, 'utf8'), 'async_roster.csv')
      .expect(202);

    expect(startRes.body.jobId).toMatch(/^job_/);
    expect(startRes.body.totalRows).toBe(2);

    let jobStatus = startRes.body.status as string;
    let jobResult: Record<string, unknown> | undefined;
    for (let attempt = 0; attempt < 30; attempt++) {
      const pollRes = await request(app)
        .get(`/api/broadcasts/jobs/${startRes.body.jobId}`)
        .set('Authorization', `Bearer ${staffToken}`)
        .expect(200);
      jobStatus = pollRes.body.job.status;
      jobResult = pollRes.body.job.result;
      if (jobStatus === 'completed' || jobStatus === 'failed') break;
      await new Promise((resolve) => setTimeout(resolve, 25));
    }

    expect(jobStatus).toBe('completed');
    expect(jobResult?.importedCount).toBe(2);

    // 2. Verify FTS5 trigger automatically indexed the newly inserted contact
    const ftsContactRes = await request(app)
      .get('/api/broadcasts/contacts?q=Zenaida')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);
    expect(ftsContactRes.body.total).toBe(1);
    expect(ftsContactRes.body.contacts[0].full_name).toBe('Zenaida FTS5 Member');

    // Verify FTS5 search on staff directory & knowledge center
    const ftsStaffRes = await request(app)
      .get('/api/org/employees?search=Broadcast')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);
    expect(ftsStaffRes.body.total).toBeGreaterThanOrEqual(1);

    const kbRes = await request(app)
      .get('/api/knowledge?limit=5&offset=0')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);
    expect(typeof kbRes.body.total).toBe('number');

    // 3. Verify server-side pagination totals on Tasks, Inquiries, Documents, and Audit Logs
    const tasksRes = await request(app)
      .get('/api/tasks?scope=all&limit=5&offset=0')
      .set('Authorization', `Bearer ${approverToken}`)
      .expect(200);
    expect(typeof tasksRes.body.total).toBe('number');
    expect(tasksRes.body.pagination?.limit).toBe(5);

    const inquiriesRes = await request(app)
      .get('/api/inquiries?limit=5&offset=0')
      .set('Authorization', `Bearer ${approverToken}`)
      .expect(200);
    expect(typeof inquiriesRes.body.total).toBe('number');
    expect(inquiriesRes.body.pagination?.limit).toBe(5);

    const docsRes = await request(app)
      .get('/api/documents?limit=5&offset=0')
      .set('Authorization', `Bearer ${approverToken}`)
      .expect(200);
    expect(typeof docsRes.body.total).toBe('number');
    expect(docsRes.body.pagination?.limit).toBe(5);

    const auditPage1 = await request(app)
      .get('/api/admin/audit-logs?limit=2&offset=0')
      .set('Authorization', `Bearer ${auditorToken}`)
      .expect(200);
    expect(auditPage1.body.logs.length).toBe(2);
    expect(auditPage1.body.total).toBeGreaterThanOrEqual(4);

    const auditPage2 = await request(app)
      .get('/api/admin/audit-logs?limit=2&offset=2')
      .set('Authorization', `Bearer ${auditorToken}`)
      .expect(200);
    expect(auditPage2.body.logs.length).toBe(2);
    expect(auditPage2.body.logs[0].id).not.toBe(auditPage1.body.logs[0].id);
  });
});
