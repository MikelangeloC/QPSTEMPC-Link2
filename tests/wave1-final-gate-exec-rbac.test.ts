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

describe('WP-2: Executive Dashboard Permission Isolation & Role Matrix (QA-FG-002)', () => {
  const baseTmpRoot = '/tmp/qpstempc-qa-wave1-final-gate';
  let tmpDir: string;
  let db: AppDb;
  let config: AppConfig;
  let app: ReturnType<typeof createApp>;
  let server: http.Server;
  let wss: WebSocketServer;
  let wsPort: number;

  let adminToken: string;
  let mgmtToken: string;
  let auditorToken: string;
  let execViewerToken: string;
  let execViewerRoleId: number;
  let lonDeptHeadToken: string;
  let supDeptHeadToken: string;
  let regularStaffToken: string;
  let tempAssigneeToken: string;
  let tempAssigneeUserId: number;
  let multiPermToken: string;

  let accDeptId: number;
  let mktDeptId: number;
  let hrcDeptId: number;
  let lonDeptId: number;
  let supDeptId: number;
  let memDeptId: number;
  let mntDeptId: number;

  let hrcTaskId: number;
  let lonConvId: number;
  let lonMemberId: number;
  let dormitelRoomId: number;

  beforeAll(async () => {
    fs.mkdirSync(baseTmpRoot, { recursive: true });
    tmpDir = fs.mkdtempSync(path.join(baseTmpRoot, 'wp2-exec-rbac-'));
    config = getConfig({
      databasePath: path.join(tmpDir, 'wp2.sqlite'),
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
        fullName: 'WP2 Admin',
        email: 'wp2.admin@qpstempc.org',
        employeeCode: 'WP2-0001',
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
    accDeptId = deptMap.get('ACC')!;
    mktDeptId = deptMap.get('MKT')!;
    hrcDeptId = deptMap.get('HRC')!;
    lonDeptId = deptMap.get('LON')!;
    supDeptId = deptMap.get('SUP')!;
    memDeptId = deptMap.get('MEM')!;
    mntDeptId = deptMap.get('MNT')!;

    const rolesRes = await request(app)
      .get('/api/admin/roles')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const roleMap = new Map<string, number>(
      rolesRes.body.roles.map((r: { code: string; id: number }) => [r.code, r.id])
    );

    // Custom role 1: Executive Dashboard Viewer (ONLY reporting/dashboard visibility + basic staff read)
    const execRoleRes = await request(app)
      .post('/api/admin/roles')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'exec_dashboard_viewer',
        name: 'Executive Dashboard Viewer',
        description: 'Read-only consolidated KPI visibility without operational write or PII export privileges',
        permissionCodes: [
          'dashboard.view',
          'dashboard.executive',
          'departments.workspace',
          'reports.read',
          'reports.export',
          'tasks.read',
          'portal.inbox.read',
          'portal.inbox.reply',
        ],
      })
      .expect(201);
    execViewerRoleId = execRoleRes.body.id;

    // Custom role 2: Multi-permission hybrid user (dashboard.executive + dormitel.manage in MNT, NO loans/membership)
    const multiRoleRes = await request(app)
      .post('/api/admin/roles')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'dormitel_exec_viewer',
        name: 'Dormitel Executive Viewer',
        description: 'Dormitel operations plus executive KPI visibility only',
        permissionCodes: [
          'dashboard.view',
          'dashboard.executive',
          'dormitel.manage',
          'reports.read',
          'reports.export',
          'departments.workspace',
        ],
      })
      .expect(201);
    const multiRoleId = multiRoleRes.body.id;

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

    mgmtToken = (
      await createAndLogin({
        code: 'WP2-MGMT',
        name: 'General Manager',
        email: 'wp2.mgmt@qpstempc.org',
        roleId: roleMap.get('management')!,
        deptId: accDeptId,
      })
    ).token;

    auditorToken = (
      await createAndLogin({
        code: 'WP2-AUD',
        name: 'Internal Auditor',
        email: 'wp2.auditor@qpstempc.org',
        roleId: roleMap.get('auditor')!,
        deptId: accDeptId,
      })
    ).token;

    execViewerToken = (
      await createAndLogin({
        code: 'WP2-EXEC',
        name: 'MKT Executive Analyst',
        email: 'wp2.exec@qpstempc.org',
        roleId: execViewerRoleId,
        deptId: mktDeptId,
      })
    ).token;

    lonDeptHeadToken = (
      await createAndLogin({
        code: 'WP2-LONH',
        name: 'Loans Dept Head',
        email: 'wp2.lonhead@qpstempc.org',
        roleId: roleMap.get('dept_head')!,
        deptId: lonDeptId,
      })
    ).token;

    supDeptHeadToken = (
      await createAndLogin({
        code: 'WP2-SUPH',
        name: 'Supplies Dept Head',
        email: 'wp2.suphead@qpstempc.org',
        roleId: roleMap.get('dept_head')!,
        deptId: supDeptId,
      })
    ).token;

    regularStaffToken = (
      await createAndLogin({
        code: 'WP2-EMP',
        name: 'ACC Regular Staff',
        email: 'wp2.staff@qpstempc.org',
        roleId: roleMap.get('employee')!,
        deptId: accDeptId,
      })
    ).token;

    const tempUser = await createAndLogin({
      code: 'WP2-TEMP',
      name: 'Temp Cross-Dept Assignee',
      email: 'wp2.temp@qpstempc.org',
      roleId: roleMap.get('employee')!,
      deptId: accDeptId,
    });
    tempAssigneeToken = tempUser.token;
    tempAssigneeUserId = tempUser.id;

    // Insert temporary secondary department assignment in user_department_assignments (ACC user temporarily assigned to HRC)
    db.prepare(
      `INSERT INTO user_department_assignments (user_id, department_id, assignment_type, start_date, notes)
       VALUES (?, ?, 'acting', date('now'), 'Synthetic WP-2 cross-dept temporary assignment check')`
    ).run(tempAssigneeUserId, hrcDeptId);

    multiPermToken = (
      await createAndLogin({
        code: 'WP2-MULTI',
        name: 'Dormitel Exec Coordinator',
        email: 'wp2.multi@qpstempc.org',
        roleId: multiRoleId,
        deptId: mntDeptId,
      })
    ).token;

    // Seed cross-department operational fixtures (HRC task, LON member conversation, Dormitel room/booking)
    const hrcTaskRes = await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'CONFIDENTIAL_HRC_DISCIPLINARY_CASE_991',
        description: 'Sensitive HRC internal personnel case',
        departmentId: hrcDeptId,
        priority: 'high',
      })
      .expect(201);
    hrcTaskId = hrcTaskRes.body.task?.id ?? hrcTaskRes.body.id;
    expect(hrcTaskId).toBeGreaterThan(0);

    // Seed an MKT own-department task so scoped report/export returns own-dept data
    await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        title: 'MKT_CAMPAIGN_ANALYTICS_001',
        description: 'Own department marketing task',
        departmentId: mktDeptId,
        priority: 'medium',
      })
      .expect(201);

    // Seed verified member + LON conversation
    const reg = await request(app)
      .post('/api/portal/auth/register')
      .send({
        fullName: 'Maria Santos WP2',
        mobileNumber: '09178889900',
        email: 'maria.wp2@example.com',
        password: 'MemberPass!2026',
        confirmPassword: 'MemberPass!2026',
        acceptTerms: true,
        acceptPrivacy: true,
      })
      .expect(201);
    const memberToken = reg.body.token;
    lonMemberId = reg.body.member.id;
    await request(app)
      .post('/api/portal/auth/otp/verify')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ channel: 'mobile', code: reg.body.otpChallenge.sandboxVerificationCode })
      .expect(200);
    db.prepare(`UPDATE member_accounts SET account_status = 'verified_member' WHERE id = ?`).run(
      lonMemberId
    );

    const catsRes = await request(app).get('/api/portal/public/categories').expect(200);
    const loansCat = catsRes.body.categories.find((c: { slug: string }) => c.slug === 'loans');
    const convRes = await request(app)
      .post('/api/portal/me/conversations')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        categoryId: loansCat.id,
        subject: 'CONFIDENTIAL_LOAN_INQUIRY_WP2',
        message: 'Checking my salary loan balance.',
      })
      .expect(201);
    lonConvId = convRes.body.conversation.id;

    const roomsRes = await request(app).get('/api/dormitel/rooms').expect(200);
    dormitelRoomId = roomsRes.body.rooms[0].id;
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

  it('Scenario 1: employee with dashboard.executive sees aggregate executive dashboard & KPIs ONLY (no operational write or cross-dept PII)', async () => {
    // ALLOWED: consolidated aggregate orgStats & departmentBreakdown on /api/dashboard
    const dash = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${execViewerToken}`)
      .expect(200);
    expect(dash.body.orgStats).not.toBeNull();
    expect(dash.body.orgStats.totalActiveEmployees).toBeGreaterThanOrEqual(7);
    expect(dash.body.departmentBreakdown.length).toBeGreaterThanOrEqual(10);
    // Operational desk counters remain hidden (null) because user lacks Dormitel/Loans/Membership operational perms
    expect(dash.body.kpis.pendingDormitelBookings).toBeNull();
    expect(dash.body.kpis.pendingMemberApplications).toBeNull();

    // ALLOWED: aggregate org-wide KPI summary & department_comparison CSV
    const summary = await request(app)
      .get('/api/reports/summary?period=monthly&reportType=tasks')
      .set('Authorization', `Bearer ${execViewerToken}`)
      .expect(200);
    expect(summary.body.departmentComparison.length).toBeGreaterThanOrEqual(10);
    // Row-level drilldownRows MUST NOT leak HRC confidential tasks!
    const drilldownJson = JSON.stringify(summary.body.drilldownRows);
    expect(drilldownJson).not.toContain('CONFIDENTIAL_HRC_DISCIPLINARY_CASE_991');

    const deptCmpCsv = await request(app)
      .get('/api/reports/export?reportType=department_comparison&format=csv')
      .set('Authorization', `Bearer ${execViewerToken}`)
      .expect(200);
    expect(deptCmpCsv.text).toContain('Loans');

    // DENIED (403): cross-department record write (HRC)
    await request(app)
      .post(`/api/departments/${hrcDeptId}/records`)
      .set('Authorization', `Bearer ${execViewerToken}`)
      .send({ recordType: 'memo', title: 'Unauthorized HRC Record', status: 'active' })
      .expect(403);

    // DENIED (403): specialized inventory management (SUP)
    await request(app)
      .post('/api/departments/supplies/items')
      .set('Authorization', `Bearer ${execViewerToken}`)
      .send({ sku: 'EXEC-UNAUTH', name: 'Blocked Item', category: 'Test', unit: 'pcs', currentStock: 5, reorderLevel: 1 })
      .expect(403);

    // DENIED (403): Dormitel room rate tampering & booking desk read
    await request(app)
      .patch(`/api/dormitel/staff/rooms/${dormitelRoomId}`)
      .set('Authorization', `Bearer ${execViewerToken}`)
      .send({ memberRatePhp: 1 })
      .expect(403);

    await request(app)
      .get('/api/dormitel/staff/overview')
      .set('Authorization', `Bearer ${execViewerToken}`)
      .expect(403);

    // DENIED (403): Membership applications desk & Loan/Service applications desk
    await request(app)
      .get('/api/applications/staff/membership')
      .set('Authorization', `Bearer ${execViewerToken}`)
      .expect(403);

    await request(app)
      .get('/api/applications/staff/service')
      .set('Authorization', `Bearer ${execViewerToken}`)
      .expect(403);

    // DENIED (403): Cross-department Member Communications (LON thread) & CRM notes
    await request(app)
      .get(`/api/internal/member-comms/conversations/${lonConvId}`)
      .set('Authorization', `Bearer ${execViewerToken}`)
      .expect(403);

    await request(app)
      .put(`/api/internal/member-comms/members/${lonMemberId}/crm-notes`)
      .set('Authorization', `Bearer ${execViewerToken}`)
      .send({ notes: 'Unauthorized CRM edit by exec viewer' })
      .expect(403);

    // DENIED (403): Cross-department task read & /api/org/search must NOT leak HRC task
    await request(app)
      .get(`/api/tasks/${hrcTaskId}`)
      .set('Authorization', `Bearer ${execViewerToken}`)
      .expect(403);

    const searchRes = await request(app)
      .get('/api/org/search?q=CONFIDENTIAL_HRC')
      .set('Authorization', `Bearer ${execViewerToken}`)
      .expect(200);
    expect(searchRes.body.results).toHaveLength(0);

    // DENIED (403): Cross-department PII CSV exports (Dormitel, Membership, Service Apps, cross-dept tasks)
    await request(app)
      .get('/api/reports/export?reportType=dormitel_bookings&format=csv')
      .set('Authorization', `Bearer ${execViewerToken}`)
      .expect(403);

    await request(app)
      .get('/api/reports/export?reportType=membership_applications&format=csv')
      .set('Authorization', `Bearer ${execViewerToken}`)
      .expect(403);

    await request(app)
      .get('/api/reports/export?reportType=service_applications&format=csv')
      .set('Authorization', `Bearer ${execViewerToken}`)
      .expect(403);

    await request(app)
      .get(`/api/reports/export?reportType=tasks&format=csv&departmentId=${hrcDeptId}`)
      .set('Authorization', `Bearer ${execViewerToken}`)
      .expect(403);

    // Own-department task export succeeds and strictly excludes HRC task
    const ownTasksCsv = await request(app)
      .get('/api/reports/export?reportType=tasks&format=csv')
      .set('Authorization', `Bearer ${execViewerToken}`)
      .expect(200);
    expect(ownTasksCsv.text).toContain('MKT_CAMPAIGN_ANALYTICS_001');
    expect(ownTasksCsv.text).not.toContain('CONFIDENTIAL_HRC_DISCIPLINARY_CASE_991');

    // DENIED on WebSocket: cannot subscribe to or receive live internal_note broadcasts from unauthorized LON room
    const { ws, messages } = await connectStaffWs(wsPort, execViewerToken);
    try {
      ws.send(JSON.stringify({ type: 'conversation:join', conversationId: lonConvId }));
      await new Promise((r) => setTimeout(r, 80));
      // Authorized LON Dept Head posts confidential internal note; execViewer MUST NOT receive it over WS
      await request(app)
        .post(`/api/internal/member-comms/conversations/${lonConvId}/reply`)
        .set('Authorization', `Bearer ${lonDeptHeadToken}`)
        .send({ body: 'SECRET_LON_INTERNAL_NOTE_WP2', visibility: 'internal_note' })
        .expect(201);
      await new Promise((r) => setTimeout(r, 150));
      expect(JSON.stringify(messages)).not.toContain('SECRET_LON_INTERNAL_NOTE_WP2');
    } finally {
      ws.close();
    }
  });

  it('Scenario 2: department heads and regular staff remain strictly isolated to own department (QA-C-003 preserved)', async () => {
    // LON dept head CAN access LON conversation, CANNOT manage SUP inventory or HRC records or see orgStats
    await request(app)
      .get(`/api/internal/member-comms/conversations/${lonConvId}`)
      .set('Authorization', `Bearer ${lonDeptHeadToken}`)
      .expect(200);

    await request(app)
      .post('/api/departments/supplies/items')
      .set('Authorization', `Bearer ${lonDeptHeadToken}`)
      .send({ sku: 'LON-BLOCK', name: 'Blocked', category: 'Test', unit: 'pcs', currentStock: 1, reorderLevel: 1 })
      .expect(403);

    await request(app)
      .post(`/api/departments/${hrcDeptId}/records`)
      .set('Authorization', `Bearer ${lonDeptHeadToken}`)
      .send({ recordType: 'memo', title: 'Blocked HRC', status: 'active' })
      .expect(403);

    const lonDash = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${lonDeptHeadToken}`)
      .expect(200);
    expect(lonDash.body.orgStats).toBeNull();

    // SUP dept head CAN create SUP item
    await request(app)
      .post('/api/departments/supplies/items')
      .set('Authorization', `Bearer ${supDeptHeadToken}`)
      .send({ sku: 'SUP-OK-1', name: 'Valid Supply', category: 'Office', unit: 'box', currentStock: 5, reorderLevel: 1 })
      .expect(201);

    // Regular ACC staff CANNOT view HRC task, orgStats, or export HRC reports
    await request(app)
      .get(`/api/tasks/${hrcTaskId}`)
      .set('Authorization', `Bearer ${regularStaffToken}`)
      .expect(403);

    const staffDash = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${regularStaffToken}`)
      .expect(200);
    expect(staffDash.body.orgStats).toBeNull();
  });

  it('Scenario 3: multi-permission custom role grants ONLY explicitly assigned privileges (Dormitel + Exec KPIs, still blocked on HRC/Membership/Loans)', async () => {
    // ALLOWED: executive dashboard orgStats + Dormitel bookings read/export
    const dash = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${multiPermToken}`)
      .expect(200);
    expect(dash.body.orgStats).not.toBeNull();
    expect(dash.body.kpis.pendingDormitelBookings).not.toBeNull();

    await request(app)
      .get('/api/dormitel/staff/overview')
      .set('Authorization', `Bearer ${multiPermToken}`)
      .expect(200);

    await request(app)
      .get('/api/reports/export?reportType=dormitel_bookings&format=csv')
      .set('Authorization', `Bearer ${multiPermToken}`)
      .expect(200);

    // DENIED (403): HRC records, Membership applications, Loan/Service applications, LON MCC
    await request(app)
      .post(`/api/departments/${hrcDeptId}/records`)
      .set('Authorization', `Bearer ${multiPermToken}`)
      .send({ recordType: 'memo', title: 'Multi-perm HRC Blocked', status: 'active' })
      .expect(403);

    await request(app)
      .get('/api/applications/staff/membership')
      .set('Authorization', `Bearer ${multiPermToken}`)
      .expect(403);

    await request(app)
      .get('/api/applications/staff/service')
      .set('Authorization', `Bearer ${multiPermToken}`)
      .expect(403);

    await request(app)
      .get(`/api/internal/member-comms/conversations/${lonConvId}`)
      .set('Authorization', `Bearer ${multiPermToken}`)
      .expect(403);
  });

  it('Scenario 4: management retains legitimate org-wide access and auditor remains strictly read-only', async () => {
    // Management sees orgStats and can export operational reports
    const mgmtDash = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${mgmtToken}`)
      .expect(200);
    expect(mgmtDash.body.orgStats).not.toBeNull();

    await request(app)
      .get('/api/reports/export?reportType=dormitel_bookings&format=csv')
      .set('Authorization', `Bearer ${mgmtToken}`)
      .expect(200);

    // Auditor can read reports/export for audit trail, CANNOT mutate Dormitel or HRC records
    await request(app)
      .get('/api/reports/summary')
      .set('Authorization', `Bearer ${auditorToken}`)
      .expect(200);

    await request(app)
      .patch(`/api/dormitel/staff/rooms/${dormitelRoomId}`)
      .set('Authorization', `Bearer ${auditorToken}`)
      .send({ memberRatePhp: 1 })
      .expect(403);

    await request(app)
      .post(`/api/departments/${hrcDeptId}/records`)
      .set('Authorization', `Bearer ${auditorToken}`)
      .send({ recordType: 'memo', title: 'Auditor Write Blocked', status: 'active' })
      .expect(403);
  });

  it('Scenario 5: active cross-department temporary assignment (user_department_assignments) grants scoped access to assigned dept while remaining fail-closed elsewhere and upon deactivation (QA-C-015)', async () => {
    // Active assignment to HRC allows reading HRC task
    await request(app)
      .get(`/api/tasks/${hrcTaskId}`)
      .set('Authorization', `Bearer ${tempAssigneeToken}`)
      .expect(200);

    // Unassigned department (LON) remains strictly fail-closed (403)
    await request(app)
      .post(`/api/departments/${lonDeptId}/records`)
      .set('Authorization', `Bearer ${tempAssigneeToken}`)
      .send({ recordType: 'memo', title: 'Unauthorized LON Write', status: 'active' })
      .expect(403);

    // Deactivating the temporary assignment immediately revokes HRC access back to fail-closed 403
    db.prepare('UPDATE user_department_assignments SET is_active = 0 WHERE user_id = ? AND department_id = ?').run(
      tempAssigneeUserId,
      hrcDeptId
    );
    await request(app)
      .get(`/api/tasks/${hrcTaskId}`)
      .set('Authorization', `Bearer ${tempAssigneeToken}`)
      .expect(403);

    await request(app)
      .post(`/api/departments/${hrcDeptId}/records`)
      .set('Authorization', `Bearer ${tempAssigneeToken}`)
      .send({ recordType: 'memo', title: 'Revoked Temp Assignee HRC Write', status: 'active' })
      .expect(403);
  });

  it('Scenario 6: live session permission revocation takes effect immediately on the next HTTP request without re-login', async () => {
    // Before revocation: execViewerToken sees orgStats on /api/dashboard
    const before = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${execViewerToken}`)
      .expect(200);
    expect(before.body.orgStats).not.toBeNull();

    // Admin revokes dashboard.executive and reports.export from exec_dashboard_viewer role live
    await request(app)
      .put(`/api/admin/roles/${execViewerRoleId}/permissions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        permissionCodes: ['dashboard.view', 'departments.workspace', 'reports.read', 'tasks.read'],
      })
      .expect(200);

    // Next HTTP call using the EXACT SAME existing token immediately reflects revocation
    const afterDash = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${execViewerToken}`)
      .expect(200);
    expect(afterDash.body.orgStats).toBeNull();
    expect(afterDash.body.departmentBreakdown).toEqual([]);

    // reports.export immediately returns 403 on existing session
    await request(app)
      .get('/api/reports/export?reportType=department_comparison&format=csv')
      .set('Authorization', `Bearer ${execViewerToken}`)
      .expect(403);

    // Cross-department /api/reports/summary filter now rejected (403) because dashboard.executive was revoked
    await request(app)
      .get(`/api/reports/summary?departmentId=${hrcDeptId}`)
      .set('Authorization', `Bearer ${execViewerToken}`)
      .expect(403);
  });
});
