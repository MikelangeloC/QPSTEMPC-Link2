import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import request from 'supertest';
import { WebSocket, type WebSocketServer } from 'ws';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { getConfig, type AppConfig } from '../src/server/config.ts';
import { openDatabase, type AppDb } from '../src/server/db/connection.ts';
import { runMigrationsAndSeed } from '../src/server/db/migrations.ts';
import { createApp } from '../src/server/app.ts';
import { attachMessagingWebSocket } from '../src/server/realtime/wsHub.ts';

function connectStaffWs(
  port: number,
  token: string
): Promise<{ ws: WebSocket; messages: Array<Record<string, unknown>> }> {
  return new Promise((resolve, reject) => {
    const messages: Array<Record<string, unknown>> = [];
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws/messaging?scope=staff`);
    ws.on('open', () => {
      ws.send(JSON.stringify({ type: 'auth', token }));
    });
    ws.on('message', (raw) => {
      try {
        const parsed = JSON.parse(raw.toString()) as Record<string, unknown>;
        messages.push(parsed);
        if (parsed.type === 'connected') {
          resolve({ ws, messages });
        }
      } catch {
        // ignore non-JSON
      }
    });
    ws.once('error', reject);
  });
}

describe('Wave 1 Final Gate — Executive Reporting Isolation Regression Suite (QA-FG-003)', () => {
  const baseTmpRoot = '/tmp/qpstempc-qa-wave1-final-gate';
  let tmpDir: string;
  let db: AppDb;
  let config: AppConfig;
  let app: ReturnType<typeof createApp>;
  let server: http.Server;
  let wss: WebSocketServer;
  let wsPort: number;

  let adminToken: string;
  let execOnlyToken: string;
  let execOnlyRoleId: number;
  let lonDeptHeadToken: string;
  let mgmtToken: string;
  let accStaffToken: string;

  let hrcDeptId: number;
  let lonDeptId: number;
  let mktDeptId: number;
  let misDeptId: number;
  let supDeptId: number;
  let accDeptId: number;

  let lonConvId: number;
  let dormitelRoomId: number;

  const CROSS_DEPT_EMPLOYEE_SENTINELS = [
    'SENTINEL_EMP_HRC_NAME',
    'EMP-FG3-HRC',
    'SENTINEL_EMP_LON_HEAD',
    'EMP-FG3-LON',
    'SENTINEL_EMP_MIS_NAME',
    'EMP-FG3-MIS',
    'SENTINEL_EMP_SUP_NAME',
    'EMP-FG3-SUP',
    'SENTINEL_EMP_ACC_STAFF',
    'EMP-FG3-ACC',
    'SENTINEL_EMP_MKT_STAFF',
    'EMP-FG3-MKT',
  ];

  const OPERATIONAL_RECORD_SENTINELS = [
    'SENTINEL_TASK_HRC_SECRET',
    'SENTINEL_TASK_LON_SECRET',
    'SENTINEL_TASK_MIS_SECRET',
    'SENTINEL_TASK_SUP_SECRET',
    'SENTINEL_TASK_ACC_SECRET',
    'SENTINEL_TASK_MKT_SECRET',
    'SENTINEL_REQ_HRC_LON_SECRET',
    'SENTINEL_REQ_MIS_SUP_SECRET',
    'SENTINEL_REQ_MKT_ACC_SECRET',
    'SENTINEL_PROJ_HRC_SECRET',
    'SENTINEL_RNI_MIS_SECRET',
  ];

  const MEMBER_AND_PII_SENTINELS = [
    'SENTINEL_MEMBER_PII_FULLNAME',
    '09176667788',
    'sentinel.fg3.member@example.com',
    'SENTINEL_CONV_LON_SUBJECT',
    'SENTINEL_DORMITEL_GUEST_PII',
    '09175554433',
    'SENTINEL_MEM_APP_PII',
    '09172221100',
    'SENTINEL_SVC_LOAN_PURPOSE',
  ];

  beforeAll(async () => {
    fs.mkdirSync(baseTmpRoot, { recursive: true });
    tmpDir = fs.mkdtempSync(path.join(baseTmpRoot, 'fg3-reporting-isolation-'));
    config = getConfig({
      databasePath: path.join(tmpDir, 'fg3.sqlite'),
      storageRoot: path.join(tmpDir, 'uploads'),
      backupDir: path.join(tmpDir, 'backups'),
      nodeEnv: 'test',
    });
    db = openDatabase(config.databasePath);
    runMigrationsAndSeed(db);
    app = createApp(db, config);
    server = http.createServer(app);
    wss = attachMessagingWebSocket(server, db);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = server.address();
    wsPort = typeof addr === 'object' && addr ? addr.port : 0;

    // Bootstrap SysAdmin
    const boot = await request(app)
      .post('/api/auth/bootstrap')
      .send({
        fullName: 'FG3 Admin Bootstrap',
        email: 'fg3.admin@qpstempc.org',
        employeeCode: 'FG3-0001',
        password: 'StrongAdminPass!2026',
      })
      .expect(201);
    adminToken = boot.body.token;

    const deptsRes = await request(app)
      .get('/api/org/departments')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const deptMap = new Map<string, number>(
      deptsRes.body.departments.map((d: { code: string; id: number }) => [d.code, d.id])
    );
    hrcDeptId = deptMap.get('HRC')!;
    lonDeptId = deptMap.get('LON')!;
    mktDeptId = deptMap.get('MKT')!;
    misDeptId = deptMap.get('MIS')!;
    supDeptId = deptMap.get('SUP')!;
    accDeptId = deptMap.get('ACC')!;

    const rolesRes = await request(app)
      .get('/api/admin/roles')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const roleMap = new Map<string, number>(
      rolesRes.body.roles.map((r: { code: string; id: number }) => [r.code, r.id])
    );

    // Account A role: Executive-only viewer (dashboard.executive + reports.read + reports.export ONLY)
    const execRoleRes = await request(app)
      .post('/api/admin/roles')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'fg3_executive_only',
        name: 'FG3 Executive Aggregate Viewer',
        description: 'Consolidated KPI and department comparison viewer without operational permissions',
        permissionCodes: ['dashboard.view', 'dashboard.executive', 'reports.read', 'reports.export'],
      })
      .expect(201);
    execOnlyRoleId = execRoleRes.body.id;

    const createAndLogin = async (opts: {
      code: string;
      name: string;
      email: string;
      roleId: number;
      deptId: number;
    }) => {
      const created = await request(app)
        .post('/api/admin/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          employeeCode: opts.code,
          fullName: opts.name,
          email: opts.email,
          initialPassword: 'SecureUserPass!2026',
          roleId: opts.roleId,
          primaryDepartmentId: opts.deptId,
          mustChangePassword: false,
        })
        .expect(201);
      const login = await request(app)
        .post('/api/auth/login')
        .send({ email: opts.email, password: 'SecureUserPass!2026' })
        .expect(200);
      return { id: created.body.id as number, token: login.body.token as string };
    };

    // Account A — Executive-only viewer (MKT)
    execOnlyToken = (
      await createAndLogin({
        code: 'EMP-FG3-EXEC',
        name: 'FG3 Executive Viewer',
        email: 'fg3.exec@qpstempc.org',
        roleId: execOnlyRoleId,
        deptId: mktDeptId,
      })
    ).token;

    // Account B — Department head (LON)
    const lonHead = await createAndLogin({
      code: 'EMP-FG3-LON',
      name: 'SENTINEL_EMP_LON_HEAD',
      email: 'fg3.lonhead@qpstempc.org',
      roleId: roleMap.get('dept_head')!,
      deptId: lonDeptId,
    });
    lonDeptHeadToken = lonHead.token;

    // Account C — Management (ACC)
    const mgmt = await createAndLogin({
      code: 'EMP-FG3-MGMT',
      name: 'FG3 General Manager',
      email: 'fg3.mgmt@qpstempc.org',
      roleId: roleMap.get('management')!,
      deptId: accDeptId,
    });
    mgmtToken = mgmt.token;

    // Account D — Regular staff (ACC)
    const accStaff = await createAndLogin({
      code: 'EMP-FG3-ACC',
      name: 'SENTINEL_EMP_ACC_STAFF',
      email: 'fg3.acc@qpstempc.org',
      roleId: roleMap.get('employee')!,
      deptId: accDeptId,
    });
    accStaffToken = accStaff.token;

    // Additional synthetic employees across HRC, MIS, SUP, MKT
    const hrcEmp = await createAndLogin({
      code: 'EMP-FG3-HRC',
      name: 'SENTINEL_EMP_HRC_NAME',
      email: 'fg3.hrc@qpstempc.org',
      roleId: roleMap.get('employee')!,
      deptId: hrcDeptId,
    });
    const misEmp = await createAndLogin({
      code: 'EMP-FG3-MIS',
      name: 'SENTINEL_EMP_MIS_NAME',
      email: 'fg3.mis@qpstempc.org',
      roleId: roleMap.get('employee')!,
      deptId: misDeptId,
    });
    const supEmp = await createAndLogin({
      code: 'EMP-FG3-SUP',
      name: 'SENTINEL_EMP_SUP_NAME',
      email: 'fg3.sup@qpstempc.org',
      roleId: roleMap.get('employee')!,
      deptId: supDeptId,
    });
    const mktEmp = await createAndLogin({
      code: 'EMP-FG3-MKT',
      name: 'SENTINEL_EMP_MKT_STAFF',
      email: 'fg3.mkt@qpstempc.org',
      roleId: roleMap.get('employee')!,
      deptId: mktDeptId,
    });

    // Seed overdue tasks across all 6 departments
    const insertTask = db.prepare(
      `INSERT INTO tasks (task_code, title, description, department_id, creator_id, assignee_id, status, priority, due_date)
       VALUES (?, ?, ?, ?, ?, ?, 'in_progress', 'high', datetime('now', '-2 days'))`
    );
    insertTask.run('TSK-FG3-HRC', 'SENTINEL_TASK_HRC_SECRET', 'Confidential HRC dossier', hrcDeptId, hrcEmp.id, hrcEmp.id);
    insertTask.run('TSK-FG3-LON', 'SENTINEL_TASK_LON_SECRET', 'Confidential Loan review', lonDeptId, lonHead.id, lonHead.id);
    insertTask.run('TSK-FG3-MIS', 'SENTINEL_TASK_MIS_SECRET', 'Server audit credential rotation', misDeptId, misEmp.id, misEmp.id);
    insertTask.run('TSK-FG3-SUP', 'SENTINEL_TASK_SUP_SECRET', 'Supplies audit discrepancy', supDeptId, supEmp.id, supEmp.id);
    insertTask.run('TSK-FG3-ACC', 'SENTINEL_TASK_ACC_SECRET', 'Accounting ledger reconciliation', accDeptId, accStaff.id, accStaff.id);
    insertTask.run('TSK-FG3-MKT', 'SENTINEL_TASK_MKT_SECRET', 'Marketing campaign draft', mktDeptId, mktEmp.id, mktEmp.id);

    // Seed escalated requests across departments
    const insertReq = db.prepare(
      `INSERT INTO requests (request_code, title, description, category, originating_department_id, receiving_department_id, requester_id, status, priority, deadline)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'escalated', 'high', datetime('now', '-1 day'))`
    );
    insertReq.run('REQ-FG3-HRC', 'SENTINEL_REQ_HRC_LON_SECRET', 'Confidential personnel loan hold', 'HR', hrcDeptId, lonDeptId, hrcEmp.id);
    insertReq.run('REQ-FG3-MIS', 'SENTINEL_REQ_MIS_SUP_SECRET', 'Hardware procurement escalation', 'IT', misDeptId, supDeptId, misEmp.id);
    insertReq.run('REQ-FG3-MKT', 'SENTINEL_REQ_MKT_ACC_SECRET', 'Budget release escalation', 'Finance', mktDeptId, accDeptId, mktEmp.id);

    // Seed project & research project for drilldown verification
    db.prepare(
      `INSERT INTO projects (project_code, title, charter_summary, department_id, project_manager_id, status, start_date, target_end_date)
       VALUES ('PRJ-FG3-HRC', 'SENTINEL_PROJ_HRC_SECRET', 'Internal HRIS upgrade', ?, ?, 'active', date('now'), date('now', '+30 days'))`
    ).run(hrcDeptId, hrcEmp.id);

    db.prepare(
      `INSERT INTO research_projects (project_code, title, category, objectives, department_id, lead_researcher_id, status)
       VALUES ('RNI-FG3-MIS', 'SENTINEL_RNI_MIS_SECRET', 'research', 'MIS telemetry study', ?, ?, 'registered')`
    ).run(misDeptId, misEmp.id);

    // Seed verified member + LON conversation + Loan service application
    const reg = await request(app)
      .post('/api/portal/auth/register')
      .send({
        fullName: 'SENTINEL_MEMBER_PII_FULLNAME',
        mobileNumber: '09176667788',
        email: 'sentinel.fg3.member@example.com',
        password: 'MemberPass!2026',
        confirmPassword: 'MemberPass!2026',
        acceptTerms: true,
        acceptPrivacy: true,
      })
      .expect(201);
    const memberToken = reg.body.token;
    const memberId = reg.body.member.id as number;
    await request(app)
      .post('/api/portal/auth/otp/verify')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ channel: 'mobile', code: reg.body.otpChallenge.sandboxVerificationCode })
      .expect(200);
    db.prepare(`UPDATE member_accounts SET account_status = 'verified_member' WHERE id = ?`).run(memberId);

    const catsRes = await request(app).get('/api/portal/public/categories').expect(200);
    const loansCat = catsRes.body.categories.find((c: { slug: string }) => c.slug === 'loans');
    const convRes = await request(app)
      .post('/api/portal/me/conversations')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        categoryId: loansCat.id,
        subject: 'SENTINEL_CONV_LON_SUBJECT',
        message: 'Private loan status question',
      })
      .expect(201);
    lonConvId = convRes.body.conversation.id;

    // Seed loan service application directly with synthetic sentinel
    db.prepare(
      `INSERT INTO member_service_applications (
         reference_code, service_type, member_id, department_id, product_id, product_name,
         requested_amount, term_months, member_notes, payout_method, status
       ) VALUES ('LN-FG3-0001', 'loan', ?, ?, 'LEGACY-REGULAR-APDS', 'Regular Loan APDS', 50000, 12, 'SENTINEL_SVC_LOAN_PURPOSE', 'check', 'submitted')`
    ).run(memberId, lonDeptId);

    // Seed Dormitel booking PII
    const roomsRes = await request(app).get('/api/dormitel/rooms').expect(200);
    dormitelRoomId = roomsRes.body.rooms[0].id;
    await request(app)
      .post('/api/dormitel/bookings')
      .send({
        roomId: dormitelRoomId,
        guestType: 'guest',
        guestName: 'SENTINEL_DORMITEL_GUEST_PII',
        mobileNumber: '09175554433',
        email: 'dorm.fg3@example.com',
        checkInDate: '2027-04-10',
        checkOutDate: '2027-04-12',
        roomsRequested: 1,
        guestsCount: 2,
        privacyConsent: true,
      })
      .expect(201);

    // Seed public Membership application PII
    await request(app)
      .post('/api/applications/public/membership')
      .send({
        fullName: 'SENTINEL_MEM_APP_PII',
        dateOfBirth: '1990-05-15',
        homeAddress: '123 Synthetic Ave, Lucena City',
        mobileNumber: '09172221100',
        email: 'memapp.fg3@example.com',
        employmentType: 'DepEd Teaching',
        schoolOrAgency: 'Quezon National High School',
        preferredBranch: 'Lucena Main',
        pmesSchedulePref: 'Weekday Morning',
        privacyConsent: true,
      })
      .expect(201);
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => {
      if (wss) {
        wss.close(() => server.close(() => resolve()));
      } else if (server) {
        server.close(() => resolve());
      } else {
        resolve();
      }
    });
    db?.close();
    if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('Assertions 1-5: Executive-only user receives aggregate KPIs & department comparisons ONLY (zero employee workload rows, exceptions, or drilldowns across all filters/types)', async () => {
    // 1. /api/dashboard returns aggregate orgStats & departmentBreakdown without operational desk counts or cross-dept records
    const dash = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${execOnlyToken}`)
      .expect(200);
    expect(dash.body.orgStats).not.toBeNull();
    expect(dash.body.orgStats.totalOpenTasks).toBeGreaterThanOrEqual(6);
    expect(dash.body.departmentBreakdown.length).toBeGreaterThanOrEqual(10);
    expect(dash.body.kpis.pendingDormitelBookings).toBeNull();
    expect(dash.body.kpis.pendingMemberApplications).toBeNull();
    const dashJson = JSON.stringify(dash.body);
    for (const s of [...CROSS_DEPT_EMPLOYEE_SENTINELS, ...MEMBER_AND_PII_SENTINELS]) {
      expect(dashJson).not.toContain(s);
    }

    // 2-5. /api/reports/summary (org-wide) returns aggregate KPIs + departmentComparison, and EMPTY workloadByEmployee, exceptions, drilldownRows
    for (const reportType of ['tasks', 'requests', 'projects', 'research'] as const) {
      const sum = await request(app)
        .get(`/api/reports/summary?period=monthly&reportType=${reportType}`)
        .set('Authorization', `Bearer ${execOnlyToken}`)
        .expect(200);

      // Consolidated aggregate KPIs permitted
      expect(sum.body.kpis.totalTasks).toBeGreaterThanOrEqual(6);
      expect(sum.body.kpis.overdueTasks).toBeGreaterThanOrEqual(6);
      expect(sum.body.kpis.totalRequests).toBeGreaterThanOrEqual(3);
      expect(sum.body.kpis.exceptionCount).toBeGreaterThanOrEqual(9); // 6 overdue tasks + 3 escalated requests

      // Aggregate departmentComparison permitted without employee identities
      expect(sum.body.departmentComparison.length).toBeGreaterThanOrEqual(10);
      expect(sum.body.departmentComparison[0]).toHaveProperty('code');
      expect(sum.body.departmentComparison[0]).toHaveProperty('total_tasks');

      // Strictly empty employee workload, exceptions, and drilldowns
      expect(sum.body.workloadByEmployee).toEqual([]);
      expect(sum.body.exceptions).toEqual([]);
      expect(sum.body.drilldownRows).toEqual([]);

      // Sentinel sweep across ENTIRE response body
      const bodyStr = JSON.stringify(sum.body);
      for (const s of [
        ...CROSS_DEPT_EMPLOYEE_SENTINELS,
        ...OPERATIONAL_RECORD_SENTINELS,
        ...MEMBER_AND_PII_SENTINELS,
      ]) {
        expect(bodyStr).not.toContain(s);
      }
    }

    // Explicit cross-department ?departmentId filters MUST STILL return zero employee workload, exceptions, or drilldowns
    for (const targetDeptId of [hrcDeptId, lonDeptId, misDeptId, supDeptId, accDeptId, mktDeptId]) {
      const filtered = await request(app)
        .get(`/api/reports/summary?period=monthly&reportType=tasks&departmentId=${targetDeptId}`)
        .set('Authorization', `Bearer ${execOnlyToken}`)
        .expect(200);

      expect(filtered.body.departmentComparison).toHaveLength(1);
      expect(filtered.body.workloadByEmployee).toEqual([]);
      expect(filtered.body.exceptions).toEqual([]);
      expect(filtered.body.drilldownRows).toEqual([]);

      const filteredStr = JSON.stringify(filtered.body);
      for (const s of [
        ...CROSS_DEPT_EMPLOYEE_SENTINELS,
        ...OPERATIONAL_RECORD_SENTINELS,
        ...MEMBER_AND_PII_SENTINELS,
      ]) {
        expect(filteredStr).not.toContain(s);
      }
    }
  });

  it('Assertion 6: Executive-only user receives ONLY aggregate metrics on /api/reports/member-services with zero employee/member/CRM/Dormitel PII', async () => {
    const res = await request(app)
      .get('/api/reports/member-services?period=monthly')
      .set('Authorization', `Bearer ${execOnlyToken}`)
      .expect(200);

    // Aggregate metrics present
    expect(res.body.memberCounts.totalRegistered).toBeGreaterThanOrEqual(1);
    expect(res.body.kpis.totalConversations).toBeGreaterThanOrEqual(1);
    expect(res.body.dormitel.kpis.totalBookings).toBeGreaterThanOrEqual(1);
    expect(res.body.applications.serviceKpis.totalApplications).toBeGreaterThanOrEqual(1);
    expect(res.body.applications.membershipKpis.totalApplications).toBeGreaterThanOrEqual(1);

    // Zero employee, operational, or member/guest/applicant PII anywhere in payload
    const bodyStr = JSON.stringify(res.body);
    for (const s of [
      ...CROSS_DEPT_EMPLOYEE_SENTINELS,
      ...OPERATIONAL_RECORD_SENTINELS,
      ...MEMBER_AND_PII_SENTINELS,
    ]) {
      expect(bodyStr).not.toContain(s);
    }
  });

  it('Assertion 7: Executive-only user may export approved aggregate department_comparison ONLY and is denied (403) on all operational/PII exports and write endpoints', async () => {
    // Approved aggregate export (CSV & XLSX)
    const csvOk = await request(app)
      .get('/api/reports/export?reportType=department_comparison&format=csv')
      .set('Authorization', `Bearer ${execOnlyToken}`)
      .expect(200);
    expect(csvOk.text).toContain('HR / Compliance');
    expect(csvOk.text).toContain('Loans');
    for (const s of [
      ...CROSS_DEPT_EMPLOYEE_SENTINELS,
      ...OPERATIONAL_RECORD_SENTINELS,
      ...MEMBER_AND_PII_SENTINELS,
    ]) {
      expect(csvOk.text).not.toContain(s);
    }

    await request(app)
      .get('/api/reports/export?reportType=department_comparison&format=xlsx')
      .set('Authorization', `Bearer ${execOnlyToken}`)
      .expect(200);

    // ALL operational and PII export types MUST be denied (403) in both CSV and XLSX formats
    const forbiddenExportTypes = [
      'tasks',
      'requests',
      'member_services',
      'dormitel_bookings',
      'service_applications',
      'membership_applications',
    ];
    for (const rt of forbiddenExportTypes) {
      for (const fmt of ['csv', 'xlsx'] as const) {
        const denied = await request(app)
          .get(`/api/reports/export?reportType=${rt}&format=${fmt}`)
          .set('Authorization', `Bearer ${execOnlyToken}`)
          .expect(403);
        const deniedStr = JSON.stringify(denied.body);
        for (const s of [...CROSS_DEPT_EMPLOYEE_SENTINELS, ...OPERATIONAL_RECORD_SENTINELS, ...MEMBER_AND_PII_SENTINELS]) {
          expect(deniedStr).not.toContain(s);
        }
      }
      // Also explicitly denied when passing cross-department filter
      await request(app)
        .get(`/api/reports/export?reportType=${rt}&format=csv&departmentId=${hrcDeptId}`)
        .set('Authorization', `Bearer ${execOnlyToken}`)
        .expect(403);
    }

    // Operational write endpoints remain strictly denied (403)
    await request(app)
      .post(`/api/departments/${hrcDeptId}/records`)
      .set('Authorization', `Bearer ${execOnlyToken}`)
      .send({ recordType: 'memo', title: 'Blocked Exec HRC Write', status: 'active' })
      .expect(403);

    await request(app)
      .post('/api/departments/supplies/items')
      .set('Authorization', `Bearer ${execOnlyToken}`)
      .send({ sku: 'FG3-BLOCK', name: 'Blocked Supply', category: 'Office', unit: 'pcs', currentStock: 1, reorderLevel: 1 })
      .expect(403);

    await request(app)
      .patch(`/api/dormitel/staff/rooms/${dormitelRoomId}`)
      .set('Authorization', `Bearer ${execOnlyToken}`)
      .send({ guestRatePhp: 1 })
      .expect(403);
  });

  it('Assertion 8: Department head (LON) remains strictly scoped to LON across reporting endpoints (zero HRC/MIS/SUP/ACC/MKT leakage)', async () => {
    // Requesting another department returns 403
    await request(app)
      .get(`/api/reports/summary?departmentId=${hrcDeptId}`)
      .set('Authorization', `Bearer ${lonDeptHeadToken}`)
      .expect(403);

    // Default summary returns LON-only employee workload, exceptions, and drilldowns
    const lonSum = await request(app)
      .get('/api/reports/summary?period=monthly&reportType=tasks')
      .set('Authorization', `Bearer ${lonDeptHeadToken}`)
      .expect(200);

    expect(lonSum.body.departmentComparison).toHaveLength(1);
    expect(lonSum.body.departmentComparison[0].code).toBe('LON');
    expect(lonSum.body.workloadByEmployee.some((w: { employee_code: string }) => w.employee_code === 'EMP-FG3-LON')).toBe(true);
    expect(lonSum.body.workloadByEmployee.every((w: { department_name: string }) => w.department_name === 'Loans')).toBe(true);
    expect(JSON.stringify(lonSum.body.drilldownRows)).toContain('SENTINEL_TASK_LON_SECRET');

    const lonStr = JSON.stringify(lonSum.body);
    for (const forbidden of [
      'SENTINEL_EMP_HRC_NAME',
      'SENTINEL_EMP_MIS_NAME',
      'SENTINEL_EMP_SUP_NAME',
      'SENTINEL_EMP_ACC_STAFF',
      'SENTINEL_EMP_MKT_STAFF',
      'SENTINEL_TASK_HRC_SECRET',
      'SENTINEL_TASK_MIS_SECRET',
      'SENTINEL_TASK_SUP_SECRET',
      'SENTINEL_TASK_ACC_SECRET',
      'SENTINEL_TASK_MKT_SECRET',
    ]) {
      expect(lonStr).not.toContain(forbidden);
    }

    // LON dept head cannot export Dormitel or Membership PII or HRC tasks
    await request(app)
      .get('/api/reports/export?reportType=dormitel_bookings&format=csv')
      .set('Authorization', `Bearer ${lonDeptHeadToken}`)
      .expect(403);
    await request(app)
      .get('/api/reports/export?reportType=membership_applications&format=csv')
      .set('Authorization', `Bearer ${lonDeptHeadToken}`)
      .expect(403);
    await request(app)
      .get(`/api/reports/export?reportType=tasks&format=csv&departmentId=${hrcDeptId}`)
      .set('Authorization', `Bearer ${lonDeptHeadToken}`)
      .expect(403);
  });

  it('Assertion 9: Management retains legitimate organization-wide reporting, workload, exception, drilldown, and export access', async () => {
    const mgmtSum = await request(app)
      .get('/api/reports/summary?period=monthly&reportType=tasks')
      .set('Authorization', `Bearer ${mgmtToken}`)
      .expect(200);

    const workloadCodes = mgmtSum.body.workloadByEmployee.map((w: { employee_code: string }) => w.employee_code);
    expect(workloadCodes).toContain('EMP-FG3-HRC');
    expect(workloadCodes).toContain('EMP-FG3-LON');
    expect(workloadCodes).toContain('EMP-FG3-MIS');
    expect(workloadCodes).toContain('EMP-FG3-SUP');
    expect(workloadCodes).toContain('EMP-FG3-ACC');
    expect(workloadCodes).toContain('EMP-FG3-MKT');

    const excJson = JSON.stringify(mgmtSum.body.exceptions);
    expect(excJson).toContain('SENTINEL_TASK_HRC_SECRET');
    expect(excJson).toContain('SENTINEL_REQ_HRC_LON_SECRET');

    const drillJson = JSON.stringify(mgmtSum.body.drilldownRows);
    expect(drillJson).toContain('SENTINEL_TASK_HRC_SECRET');
    expect(drillJson).toContain('SENTINEL_TASK_LON_SECRET');

    // Management retains operational and PII exports
    const mgmtTasksCsv = await request(app)
      .get('/api/reports/export?reportType=tasks&format=csv')
      .set('Authorization', `Bearer ${mgmtToken}`)
      .expect(200);
    expect(mgmtTasksCsv.text).toContain('SENTINEL_TASK_HRC_SECRET');

    const mgmtDormCsv = await request(app)
      .get('/api/reports/export?reportType=dormitel_bookings&format=csv')
      .set('Authorization', `Bearer ${mgmtToken}`)
      .expect(200);
    expect(mgmtDormCsv.text).toContain('SENTINEL_DORMITEL_GUEST_PII');
  });

  it('Assertion 10: Regular staff (ACC) retains legitimate own-department reporting access without cross-department exposure', async () => {
    await request(app)
      .get(`/api/reports/summary?departmentId=${hrcDeptId}`)
      .set('Authorization', `Bearer ${accStaffToken}`)
      .expect(403);

    const accSum = await request(app)
      .get('/api/reports/summary?period=monthly&reportType=tasks')
      .set('Authorization', `Bearer ${accStaffToken}`)
      .expect(200);

    expect(accSum.body.departmentComparison).toHaveLength(1);
    expect(accSum.body.departmentComparison[0].code).toBe('ACC');
    expect(accSum.body.workloadByEmployee.every((w: { department_name: string }) => w.department_name === 'Accounting')).toBe(true);
    expect(JSON.stringify(accSum.body.drilldownRows)).toContain('SENTINEL_TASK_ACC_SECRET');

    const accStr = JSON.stringify(accSum.body);
    for (const forbidden of [
      'SENTINEL_EMP_HRC_NAME',
      'SENTINEL_EMP_LON_HEAD',
      'SENTINEL_EMP_MIS_NAME',
      'SENTINEL_EMP_SUP_NAME',
      'SENTINEL_TASK_HRC_SECRET',
      'SENTINEL_TASK_LON_SECRET',
    ]) {
      expect(accStr).not.toContain(forbidden);
    }
  });

  it('Assertion 11: Existing Wave 1 WebSocket isolation and live role-permission revocation remain intact', async () => {
    const { ws, messages } = await connectStaffWs(wsPort, execOnlyToken);
    try {
      ws.send(JSON.stringify({ type: 'conversation:join', conversationId: lonConvId }));
      await new Promise((r) => setTimeout(r, 80));

      await request(app)
        .post(`/api/internal/member-comms/conversations/${lonConvId}/reply`)
        .set('Authorization', `Bearer ${lonDeptHeadToken}`)
        .send({ body: 'SENTINEL_WS_INTERNAL_NOTE_FG3', visibility: 'internal_note' })
        .expect(201);
      await new Promise((r) => setTimeout(r, 150));

      expect(JSON.stringify(messages)).not.toContain('SENTINEL_WS_INTERNAL_NOTE_FG3');
    } finally {
      ws.close();
    }

    // Revoking dashboard.executive live immediately drops executive org-wide reporting visibility
    await request(app)
      .put(`/api/admin/roles/${execOnlyRoleId}/permissions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ permissionCodes: ['dashboard.view', 'reports.read'] })
      .expect(200);

    const postRevokeDash = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${execOnlyToken}`)
      .expect(200);
    expect(postRevokeDash.body.orgStats).toBeNull();
    expect(postRevokeDash.body.departmentBreakdown).toEqual([]);

    await request(app)
      .get(`/api/reports/summary?departmentId=${hrcDeptId}`)
      .set('Authorization', `Bearer ${execOnlyToken}`)
      .expect(403);
  });
});
