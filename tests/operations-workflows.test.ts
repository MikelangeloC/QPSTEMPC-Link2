import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getConfig, type AppConfig } from '../src/server/config.ts';
import { openDatabase, type AppDb } from '../src/server/db/connection.ts';
import { runMigrationsAndSeed } from '../src/server/db/migrations.ts';
import { createApp } from '../src/server/app.ts';

describe('Operational Workflows, Separation of Duties, Research Analytics, Reporting & Backup Restoration', () => {
  let tmpDir: string;
  let db: AppDb;
  let config: AppConfig;
  let app: ReturnType<typeof createApp>;

  let adminToken: string;
  let deptHeadToken: string;
  let supDeptHeadToken: string;
  let deptHeadId: number;
  let mgmtToken: string;
  let researchToken: string;
  let employeeToken: string;
  let employeeId: number;

  let loansDeptId: number;
  let misDeptId: number;
  let supDeptId: number;
  let rniDeptId: number;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qpstempc-ops-test-'));
    config = getConfig({
      databasePath: path.join(tmpDir, 'ops.sqlite'),
      storageRoot: path.join(tmpDir, 'uploads'),
      backupDir: path.join(tmpDir, 'backups'),
    });
    db = openDatabase(config.databasePath);
    runMigrationsAndSeed(db);
    app = createApp(db, config);

    // Bootstrap Admin
    const boot = await request(app)
      .post('/api/auth/bootstrap')
      .send({
        fullName: 'System Admin',
        email: 'sysadmin@qpstempc.org',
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
    loansDeptId = deptMap.get('LON')!;
    misDeptId = deptMap.get('MIS')!;
    supDeptId = deptMap.get('SUP')!;
    rniDeptId = deptMap.get('RNI')!;

    // Create Department Head (Loans), Management, Research Staff, and Employee
    const dhRes = await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        employeeCode: 'EMP-0010',
        fullName: 'Loans Dept Head',
        email: 'head.loans@qpstempc.org',
        initialPassword: 'HeadUserPass!2026',
        roleId: roleMap.get('dept_head'),
        primaryDepartmentId: loansDeptId,
        mustChangePassword: false,
      })
      .expect(201);
    deptHeadId = dhRes.body.id;

    // Assign dept head on Loans department
    await request(app)
      .patch(`/api/org/departments/${loansDeptId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ headUserId: deptHeadId })
      .expect(200);

    await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        employeeCode: 'EMP-0011',
        fullName: 'General Manager',
        email: 'gm@qpstempc.org',
        initialPassword: 'MgmtUserPass!2026',
        roleId: roleMap.get('management'),
        primaryDepartmentId: misDeptId,
        mustChangePassword: false,
      })
      .expect(201);

    await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        employeeCode: 'EMP-0012',
        fullName: 'Research Officer',
        email: 'research@qpstempc.org',
        initialPassword: 'ResearchUserPass!2026',
        roleId: roleMap.get('research_staff'),
        primaryDepartmentId: rniDeptId,
        mustChangePassword: false,
      })
      .expect(201);

    const empRes = await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        employeeCode: 'EMP-0013',
        fullName: 'Loans Associate',
        email: 'assoc.loans@qpstempc.org',
        initialPassword: 'EmployeeUserPass!2026',
        roleId: roleMap.get('employee'),
        primaryDepartmentId: loansDeptId,
        mustChangePassword: false,
      })
      .expect(201);
    employeeId = empRes.body.id;

    deptHeadToken = (await request(app).post('/api/auth/login').send({ email: 'head.loans@qpstempc.org', password: 'HeadUserPass!2026' })).body.token;
    mgmtToken = (await request(app).post('/api/auth/login').send({ email: 'gm@qpstempc.org', password: 'MgmtUserPass!2026' })).body.token;
    researchToken = (await request(app).post('/api/auth/login').send({ email: 'research@qpstempc.org', password: 'ResearchUserPass!2026' })).body.token;
    employeeToken = (await request(app).post('/api/auth/login').send({ email: 'assoc.loans@qpstempc.org', password: 'EmployeeUserPass!2026' })).body.token;
  });

  afterAll(() => {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('enforces task dependency blocking, checklists, completion verification, and escalation', async () => {
    const blockerRes = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${deptHeadToken}`)
      .send({
        title: 'Compile Q3 Loan Document Checklist',
        departmentId: loansDeptId,
        assigneeId: employeeId,
        priority: 'high',
        checklistItems: ['Verify application IDs', 'Confirm co-maker signatures'],
      })
      .expect(201);
    const blockerId = blockerRes.body.task.id;

    const dependentRes = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${deptHeadToken}`)
      .send({
        title: 'Archive Verified Loan Dossiers',
        departmentId: loansDeptId,
        assigneeId: employeeId,
        dependsOnTaskIds: [blockerId],
      })
      .expect(201);
    const dependentId = dependentRes.body.task.id;

    // Cannot mark dependent task completed while blocker is open
    await request(app)
      .patch(`/api/tasks/${dependentId}`)
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({ status: 'completed' })
      .expect(400);

    // Complete blocker
    await request(app)
      .patch(`/api/tasks/${blockerId}`)
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({ status: 'in_progress' })
      .expect(200);
    await request(app)
      .patch(`/api/tasks/${blockerId}`)
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({ status: 'completed' })
      .expect(200);

    // Dept Head verifies completion; Employee cannot verify
    await request(app)
      .post(`/api/tasks/${blockerId}/verify`)
      .set('Authorization', `Bearer ${employeeToken}`)
      .expect(403);
    await request(app)
      .post(`/api/tasks/${blockerId}/verify`)
      .set('Authorization', `Bearer ${deptHeadToken}`)
      .expect(200);

    // Now dependent task can transition and complete
    await request(app)
      .patch(`/api/tasks/${dependentId}`)
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({ status: 'in_progress' })
      .expect(200);
    await request(app)
      .patch(`/api/tasks/${dependentId}`)
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({ status: 'completed' })
      .expect(200);
  });

  it('executes interdepartmental request lifecycle with mandatory resolution notes', async () => {
    const reqCreate = await request(app)
      .post('/api/requests')
      .set('Authorization', `Bearer ${employeeToken}`)
      .send({
        title: 'Configure Scanner Workstation for Loans Desk',
        category: 'IT Support',
        description: 'Need MIS team to install cooperative scanner driver on Desk 2.',
        receivingDepartmentId: misDeptId,
        priority: 'high',
      })
      .expect(201);
    const reqId = reqCreate.body.request.id;

    // Accept incoming request
    await request(app)
      .post(`/api/requests/${reqId}/transition`)
      .set('Authorization', `Bearer ${mgmtToken}`)
      .send({ action: 'accept', notes: 'Assigned to MIS support queue' })
      .expect(200);

    // Completion without resolution notes rejected
    await request(app)
      .post(`/api/requests/${reqId}/transition`)
      .set('Authorization', `Bearer ${mgmtToken}`)
      .send({ action: 'complete', resolutionNotes: '' })
      .expect(400);

    // Completion with resolution notes succeeds
    await request(app)
      .post(`/api/requests/${reqId}/transition`)
      .set('Authorization', `Bearer ${mgmtToken}`)
      .send({
        action: 'complete',
        resolutionNotes: 'Installed scanner driver v4.2 and verified test PDF scan.',
      })
      .expect(200);
  });

  it('enforces Separation of Duties in multi-level approval engine', async () => {
    const routesRes = await request(app)
      .get('/api/approvals/routes')
      .set('Authorization', `Bearer ${deptHeadToken}`)
      .expect(200);
    const standardRoute = routesRes.body.routes[0];
    expect(standardRoute.steps.length).toBe(2);

    // Dept Head submits an approval request
    const subRes = await request(app)
      .post('/api/approvals')
      .set('Authorization', `Bearer ${deptHeadToken}`)
      .send({
        routeId: standardRoute.id,
        entityType: 'general',
        title: 'Loans Department Record Retention Schedule Update',
        summary: 'Align filing retention period to 7 years per audit advice.',
        departmentId: loansDeptId,
      })
      .expect(201);
    const approvalId = subRes.body.approval.id;

    // Same Dept Head is blocked by Separation of Duties from approving their own submission!
    await request(app)
      .post(`/api/approvals/${approvalId}/act`)
      .set('Authorization', `Bearer ${deptHeadToken}`)
      .send({ decision: 'approve', comments: 'Self-approving attempt' })
      .expect(403);

    // Create a second independent Dept Head to approve Step 1
    const rolesRes = await request(app)
      .get('/api/admin/roles')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const deptHeadRole = rolesRes.body.roles.find((r: { code: string }) => r.code === 'dept_head');
    await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        employeeCode: 'EMP-0019',
        fullName: 'Independent Dept Head',
        email: 'head.sup@qpstempc.org',
        initialPassword: 'IndependentHead!2026',
        roleId: deptHeadRole.id,
        primaryDepartmentId: supDeptId,
        mustChangePassword: false,
      })
      .expect(201);
    const otherHeadToken = (
      await request(app)
        .post('/api/auth/login')
        .send({ email: 'head.sup@qpstempc.org', password: 'IndependentHead!2026' })
    ).body.token;
    supDeptHeadToken = otherHeadToken;

    // Step 1 approved by independent Dept Head -> advances to Step 2
    const step1 = await request(app)
      .post(`/api/approvals/${approvalId}/act`)
      .set('Authorization', `Bearer ${otherHeadToken}`)
      .send({ decision: 'approve', comments: 'Concurred with compliance scope.' })
      .expect(200);
    expect(step1.body.status).toBe('in_review');

    // Step 2 approved by Management -> fully approved
    const step2 = await request(app)
      .post(`/api/approvals/${approvalId}/act`)
      .set('Authorization', `Bearer ${mgmtToken}`)
      .send({ decision: 'approve', comments: 'Final Management endorsement.' })
      .expect(200);
    expect(step2.body.status).toBe('approved');
  });

  it('prevents Supplies stock overdraft and records atomic issuance ledger', async () => {
    // Negative RBAC check (QA-C-003): Loans Dept Head must NOT manage Supplies inventory
    await request(app)
      .post('/api/departments/supplies/items')
      .set('Authorization', `Bearer ${deptHeadToken}`)
      .send({
        sku: 'SUP-UNAUTH-CHECK',
        name: 'Unauthorized Cross-Dept Item',
        category: 'Stationery',
        unit: 'ream',
        currentStock: 5,
        reorderLevel: 1,
      })
      .expect(403);

    // Authorized Supplies Dept Head creates item and records movements
    const itemRes = await request(app)
      .post('/api/departments/supplies/items')
      .set('Authorization', `Bearer ${supDeptHeadToken}`)
      .send({
        sku: 'SUP-PAPER-A4',
        name: 'A4 Bond Paper Ream',
        category: 'Stationery',
        unit: 'ream',
        currentStock: 10,
        reorderLevel: 3,
      })
      .expect(201);
    const itemId = itemRes.body.id;

    // Attempt to issue 15 when only 10 exist -> rejected atomically
    await request(app)
      .post('/api/departments/supplies/movements')
      .set('Authorization', `Bearer ${supDeptHeadToken}`)
      .send({ itemId, movementType: 'issuance', quantity: 15, departmentId: loansDeptId })
      .expect(400);

    // Issue 8 -> balance becomes 2 (low_stock)
    const movRes = await request(app)
      .post('/api/departments/supplies/movements')
      .set('Authorization', `Bearer ${supDeptHeadToken}`)
      .send({ itemId, movementType: 'issuance', quantity: 8, departmentId: loansDeptId })
      .expect(201);
    expect(movRes.body.currentStock).toBe(2);
  });

  it('computes accurate descriptive statistics from survey and CSV research datasets', async () => {
    const studyRes = await request(app)
      .post('/api/research')
      .set('Authorization', `Bearer ${researchToken}`)
      .send({
        title: 'Member Digital Adoption Study 2026',
        category: 'research',
        objectives: 'Measure member portal readiness.',
      })
      .expect(201);
    const studyId = studyRes.body.project.id;

    // Upload real CSV with known numbers: scores [10, 20, 30, 40] -> mean 25, median 25, min 10, max 40
    const csvContent = 'member_group,satisfaction_score\nRegular,10\nRegular,20\nAssociate,30\nRegular,40\n';
    const uploadRes = await request(app)
      .post(`/api/research/${studyId}/datasets/upload`)
      .set('Authorization', `Bearer ${researchToken}`)
      .field('name', 'Satisfaction Sample')
      .attach('file', Buffer.from(csvContent, 'utf8'), {
        filename: 'sample.csv',
        contentType: 'text/csv',
      })
      .expect(201);

    const scoreStat = uploadRes.body.analysis.statistics.find(
      (s: { column: string }) => s.column === 'satisfaction_score'
    );
    expect(scoreStat.mean).toBe(25);
    expect(scoreStat.median).toBe(25);
    expect(scoreStat.min).toBe(10);
    expect(scoreStat.max).toBe(40);
  });

  it('computes live KPI reports matching DB state and exports valid XLSX', async () => {
    const repRes = await request(app)
      .get('/api/reports/summary?period=monthly')
      .set('Authorization', `Bearer ${mgmtToken}`)
      .expect(200);
    expect(repRes.body.kpis.totalTasks).toBe(2);
    expect(repRes.body.kpis.completedTasks).toBe(2);
    expect(repRes.body.kpis.taskCompletionRate).toBe(100);
    expect(repRes.body.departmentComparison.length).toBe(12);

    const xlsxRes = await request(app)
      .get('/api/reports/export?format=xlsx&reportType=tasks')
      .set('Authorization', `Bearer ${mgmtToken}`)
      .buffer(true)
      .parse((res, cb) => {
        const chunks: Buffer[] = [];
        res.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
        res.on('end', () => cb(null, Buffer.concat(chunks)));
      })
      .expect(200);
    expect(xlsxRes.headers['content-type']).toContain('spreadsheetml');
    expect(Buffer.isBuffer(xlsxRes.body)).toBe(true);
    expect((xlsxRes.body as Buffer).length).toBeGreaterThan(100);
  });

  it('creates live SQLite backups, verifies isolated restoration integrity, and reports honest unconfigured integrations', async () => {
    const backupRes = await request(app)
      .post('/api/admin/backups')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);
    const backupId = backupRes.body.backup.id;

    const verifyRes = await request(app)
      .post(`/api/admin/backups/${backupId}/verify-restore`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(verifyRes.body.passed).toBe(true);
    expect(verifyRes.body.notes).toContain('integrity_check=ok');
    expect(verifyRes.body.notes).toContain('fk_violations=0');

    // External integration boundary check must never pretend unavailable services are operational
    const integList = await request(app)
      .get('/api/admin/integrations')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const mssql = integList.body.integrations.find((i: { code: string }) => i.code === 'mssql_core');
    expect(mssql).toBeTruthy();

    const testInteg = await request(app)
      .post(`/api/admin/integrations/${mssql.id}/test`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(testInteg.body.operational).toBe(false);
    expect(testInteg.body.status).toBe('unconfigured');
  });
});
