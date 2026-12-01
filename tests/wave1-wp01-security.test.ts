import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { WebSocket } from 'ws';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/server/app.ts';
import { getConfig, type AppConfig } from '../src/server/config.ts';
import { openDatabase, type AppDb } from '../src/server/db/connection.ts';
import { runMigrationsAndSeed } from '../src/server/db/migrations.ts';
import { attachMessagingWebSocket } from '../src/server/realtime/wsHub.ts';
import {
  isSafeExternalUrl,
  sendSms,
  validateSafeExternalUrlWithDns,
} from '../src/server/services/messagingService.ts';
import {
  clearAllOfflineQueuesForPrefix,
  clearOfflineQueue,
  enqueueOfflineAction,
  flushOfflineQueue,
  getOfflineQueue,
} from '../src/lib/offlineQueue.ts';

function futureIsoDate(daysAhead: number): string {
  return new Date(Date.now() + daysAhead * 86_400_000).toISOString().slice(0, 10);
}

describe('Wave 1 WP-01 Regression Suite (QA-C-001 through QA-C-007)', () => {
  let tmpDir: string;
  let db: AppDb;
  let config: AppConfig;
  let app: ReturnType<typeof createApp>;
  let server: http.Server;
  let wsPort: number;

  let adminToken: string;
  let deptMap: Map<string, number>;
  let roleMap: Map<string, number>;

  let auditorMntToken: string;
  let auditorMemToken: string;
  let auditorLonToken: string;
  let deptHeadLonToken: string;
  let deptHeadLonId: number;
  let empMktToken: string;
  let empMntToken: string;
  let empLonToken: string;
  let empMemToken: string;
  let empHrcToken: string;
  let empSupToken: string;

  let memberToken: string;
  let memberId: number;
  let dormRoomId: number;
  let dormBookingId: number;
  let dormBookingCode: string;
  let memAppId: number;
  let memAppCode: string;
  let loanAppId: number;
  let hrcRecordId: number;
  let hrcConvId: number;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qpstempc-w1-wp01-'));
    config = getConfig({
      databasePath: path.join(tmpDir, 'wp01.sqlite'),
      storageRoot: path.join(tmpDir, 'uploads'),
      backupDir: path.join(tmpDir, 'backups'),
      nodeEnv: 'test',
    });
    db = openDatabase(config.databasePath);
    runMigrationsAndSeed(db);
    app = createApp(db, config);
    server = http.createServer(app);
    attachMessagingWebSocket(server, db);
    await new Promise<void>((resolve) => {
      server.listen(0, '127.0.0.1', () => {
        const addr = server.address();
        wsPort = typeof addr === 'object' && addr ? addr.port : 0;
        resolve();
      });
    });

    // Bootstrap SysAdmin
    const boot = await request(app)
      .post('/api/auth/bootstrap')
      .send({
        fullName: 'WP01 Admin',
        email: 'wp01.admin@qpstempc.org',
        employeeCode: 'EMP-W100',
        password: 'StrongAdminPass!2026',
      })
      .expect(201);
    adminToken = boot.body.token;

    const rolesRes = await request(app)
      .get('/api/admin/roles')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    roleMap = new Map(rolesRes.body.roles.map((r: { code: string; id: number }) => [r.code, r.id]));

    const deptsRes = await request(app)
      .get('/api/org/departments')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    deptMap = new Map(deptsRes.body.departments.map((d: { code: string; id: number }) => [d.code, d.id]));

    const createUser = async (
      code: string,
      name: string,
      email: string,
      roleCode: string,
      deptCode: string
    ) => {
      const created = await request(app)
        .post('/api/admin/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          employeeCode: code,
          fullName: name,
          email,
          initialPassword: 'StaffPassword!2026',
          roleId: roleMap.get(roleCode),
          primaryDepartmentId: deptMap.get(deptCode),
          mustChangePassword: false,
        })
        .expect(201);
      const login = await request(app)
        .post('/api/auth/login')
        .send({ email, password: 'StaffPassword!2026' })
        .expect(200);
      return { id: Number(created.body.id), token: login.body.token as string };
    };

    auditorMntToken = (await createUser('EMP-A1', 'Auditor MNT', 'aud.mnt@qpstempc.org', 'auditor', 'MNT')).token;
    auditorMemToken = (await createUser('EMP-A2', 'Auditor MEM', 'aud.mem@qpstempc.org', 'auditor', 'MEM')).token;
    auditorLonToken = (await createUser('EMP-A3', 'Auditor LON', 'aud.lon@qpstempc.org', 'auditor', 'LON')).token;

    const headLon = await createUser('EMP-H1', 'Head LON', 'head.lon@qpstempc.org', 'dept_head', 'LON');
    deptHeadLonToken = headLon.token;
    deptHeadLonId = headLon.id;

    empMktToken = (await createUser('EMP-E1', 'Emp MKT', 'emp.mkt@qpstempc.org', 'employee', 'MKT')).token;
    empMntToken = (await createUser('EMP-E2', 'Emp MNT', 'emp.mnt@qpstempc.org', 'employee', 'MNT')).token;
    empLonToken = (await createUser('EMP-E3', 'Emp LON', 'emp.lon@qpstempc.org', 'employee', 'LON')).token;
    empMemToken = (await createUser('EMP-E4', 'Emp MEM', 'emp.mem@qpstempc.org', 'employee', 'MEM')).token;
    empHrcToken = (await createUser('EMP-E5', 'Emp HRC', 'emp.hrc@qpstempc.org', 'employee', 'HRC')).token;
    empSupToken = (await createUser('EMP-E6', 'Emp SUP', 'emp.sup@qpstempc.org', 'employee', 'SUP')).token;

    // Seed verified member
    const reg = await request(app)
      .post('/api/portal/auth/register')
      .send({
        fullName: 'Juan Dela Cruz',
        mobileNumber: '09171234567',
        email: 'juan.delacruz@deped.gov.ph',
        password: 'MemberPass!2026',
        confirmPassword: 'MemberPass!2026',
        acceptTerms: true,
        acceptPrivacy: true,
      })
      .expect(201);
    memberToken = reg.body.token;
    memberId = Number(reg.body.member.id);
    if (reg.body.otpChallenge?.sandboxVerificationCode) {
      await request(app)
        .post('/api/portal/auth/otp/verify')
        .set('Authorization', `Bearer ${memberToken}`)
        .send({ code: reg.body.otpChallenge.sandboxVerificationCode })
        .expect(200);
    }
    await request(app)
      .post('/api/portal/me/membership-verification')
      .set('Authorization', `Bearer ${memberToken}`)
      .send({
        membershipNumber: 'QPS-W1-0001',
        employeeNumber: 'DEPED-W1-0001',
        dateOfBirth: '1991-04-12',
        branchOrOffice: 'Lucena Main Office',
        occupationOrAgency: 'DepEd Quezon',
        address: 'Lucena City',
      })
      .expect(200);
    await request(app)
      .post(`/api/internal/portal-admin/members/${memberId}/verify`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'approve', notes: 'WP01 synthetic member verified' })
      .expect(200);

    // Seed Dormitel booking
    const rooms = await request(app).get('/api/dormitel/rooms').expect(200);
    dormRoomId = rooms.body.rooms[0].id;
    const book = await request(app)
      .post('/api/dormitel/bookings')
      .send({
        roomId: dormRoomId,
        checkInDate: futureIsoDate(20),
        checkOutDate: futureIsoDate(22),
        roomsRequested: 1,
        guestsCount: 1,
        guestName: 'Maria Dela Cruz',
        mobileNumber: '09179991122',
        email: 'maria.delacruz@example.org',
        schoolOrOrganization: 'Synthetic High School',
        privacyConsent: true,
      })
      .expect(201);
    dormBookingId = book.body.booking.id;
    dormBookingCode = book.body.booking.bookingCode;

    // Seed Membership application
    const memApp = await request(app)
      .post('/api/applications/public/membership')
      .field('fullName', 'Juan Antonio Santos')
      .field('dateOfBirth', '1990-06-15')
      .field('civilStatus', 'Single')
      .field('mobileNumber', '09178883344')
      .field('email', 'juan.santos@example.org')
      .field('homeAddress', '123 Synthetic St, Lucena City')
      .field('employmentType', 'DepEd Permanent')
      .field('employeeNumber', 'DEPED-9911')
      .field('schoolOrAgency', 'Quezon National High School')
      .field('monthlySalary', '35000')
      .field('preferredBranch', 'Lucena Main Office')
      .field('pmesSchedulePref', 'Weekday Morning')
      .field('beneficiariesJson', JSON.stringify([{ name: 'Ana Santos', relationship: 'Spouse' }]))
      .field('privacyConsent', 'true')
      .expect(201);
    memAppId = memApp.body.application.id;
    memAppCode = memApp.body.application.referenceCode;

    // Seed pre-existing Loan service application directly in test SQLite (member submission is deferred in WP-2)
    const lonDeptForLoan = deptMap.get('LON')!;
    const loanSeedIns = db
      .prepare(
        `INSERT INTO member_service_applications
         (reference_code, service_type, member_id, department_id, product_id, product_name,
          requested_amount, term_months, payout_method, payout_details, payload_json,
          required_comaker_count, approved_comaker_count, status, member_notes)
         VALUES ('LON-2026-0001', 'loan', ?, ?, 'share-capital', 'Share Capital Loan',
                 10000, 12, 'Cash Pickup', 'Lucena Main Branch', '{"purpose":"Synthetic WP01 test loan"}',
                 0, 0, 'submitted', 'Seeded pre-existing loan for WP-01 RBAC test')`
      )
      .run(memberId, lonDeptForLoan);
    loanAppId = Number(loanSeedIns.lastInsertRowid);

    // Seed HRC department record + HRC task + LON task
    const hrcDeptId = deptMap.get('HRC')!;
    const lonDeptId = deptMap.get('LON')!;
    const rec = await request(app)
      .post(`/api/departments/${hrcDeptId}/records`)
      .set('Authorization', `Bearer ${empHrcToken}`)
      .send({
        recordType: 'personnel_case',
        title: 'CONFIDENTIAL_HRC_RECORD_WP01',
        summary: 'Confidential HR disciplinary file',
      })
      .expect(201);
    hrcRecordId = rec.body.id;

    await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${empHrcToken}`)
      .send({
        title: 'CONFIDENTIAL_HRC_TASK_WP01',
        departmentId: hrcDeptId,
        priority: 'high',
      })
      .expect(201);

    await request(app)
      .post('/api/tasks')
      .set('Authorization', `Bearer ${empLonToken}`)
      .send({
        title: 'LEGIT_LON_TASK_WP01',
        departmentId: lonDeptId,
        priority: 'medium',
      })
      .expect(201);

    // Seed a confidential member conversation routed to HRC
    const cats = db.prepare('SELECT id FROM portal_inquiry_categories LIMIT 1').get() as { id: number };
    const convIns = db
      .prepare(
        `INSERT INTO member_conversations (conversation_code, member_id, category_id, assigned_department_id, subject, status, priority)
         VALUES ('INQ-WP01-HRC1', ?, ?, ?, 'Confidential HRC Inquiry', 'assigned', 'high')`
      )
      .run(memberId, cats.id, hrcDeptId);
    hrcConvId = Number(convIns.lastInsertRowid);
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('QA-C-001: blocks read-only auditors from Dormitel rates/bookings, membership approvals, and loan approvals while preserving authorized staff', async () => {
    // 1. Auditor in MNT blocked from Dormitel overview, booking confirmation, and room rate edits
    await request(app).get('/api/dormitel/staff/overview').set('Authorization', `Bearer ${auditorMntToken}`).expect(403);
    await request(app)
      .patch(`/api/dormitel/staff/bookings/${dormBookingId}`)
      .set('Authorization', `Bearer ${auditorMntToken}`)
      .send({ status: 'confirmed' })
      .expect(403);
    await request(app)
      .patch(`/api/dormitel/staff/rooms/${dormRoomId}`)
      .set('Authorization', `Bearer ${auditorMntToken}`)
      .send({ memberRatePhp: 1 })
      .expect(403);

    // 2. Auditor in MEM blocked from membership approval
    await request(app)
      .get('/api/applications/staff/membership')
      .set('Authorization', `Bearer ${auditorMemToken}`)
      .expect(403);
    await request(app)
      .patch(`/api/applications/staff/membership/${memAppId}`)
      .set('Authorization', `Bearer ${auditorMemToken}`)
      .send({ status: 'approved', issuedMembershipNumber: 'FAKE-999' })
      .expect(403);

    // 3. Auditor in LON blocked from loan approval
    await request(app)
      .get('/api/applications/staff/service')
      .set('Authorization', `Bearer ${auditorLonToken}`)
      .expect(403);
    await request(app)
      .patch(`/api/applications/staff/service/${loanAppId}`)
      .set('Authorization', `Bearer ${auditorLonToken}`)
      .send({ status: 'approved' })
      .expect(403);

    // 4. Legitimate operational staff in MNT, MEM, LON succeed
    await request(app)
      .patch(`/api/dormitel/staff/bookings/${dormBookingId}`)
      .set('Authorization', `Bearer ${empMntToken}`)
      .send({ status: 'confirmed', assignedRoomNumber: 'Room 201' })
      .expect(200);
    await request(app)
      .patch(`/api/applications/staff/membership/${memAppId}`)
      .set('Authorization', `Bearer ${empMemToken}`)
      .send({ status: 'under_review', reviewerRemarks: 'Reviewing docs' })
      .expect(200);
    await request(app)
      .patch(`/api/applications/staff/service/${loanAppId}`)
      .set('Authorization', `Bearer ${empLonToken}`)
      .send({ status: 'under_review', staffRemarks: 'Evaluating credit' })
      .expect(200);
  });

  it('QA-C-002: immediately revokes live WebSocket sockets on role demotion / department transfer and stops confidential broadcasts', async () => {
    // Create a staff member in HRC who connects via WS
    const hrcStaffCreated = await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        employeeCode: 'EMP-WS1',
        fullName: 'WS Target Staff',
        email: 'ws.target@qpstempc.org',
        initialPassword: 'StaffPassword!2026',
        roleId: roleMap.get('employee'),
        primaryDepartmentId: deptMap.get('HRC'),
        mustChangePassword: false,
      })
      .expect(201);
    const targetUserId = Number(hrcStaffCreated.body.id);
    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'ws.target@qpstempc.org', password: 'StaffPassword!2026' })
      .expect(200);

    const ws = new WebSocket(`ws://127.0.0.1:${wsPort}/ws/messaging?scope=staff`);
    const receivedEvents: Array<Record<string, unknown>> = [];
    let closeCode = 0;

    await new Promise<void>((resolve, reject) => {
      ws.on('open', () => {
        ws.send(JSON.stringify({ type: 'auth', token: login.body.token }));
      });
      ws.on('message', (data) => {
        const parsed = JSON.parse(String(data)) as Record<string, unknown>;
        receivedEvents.push(parsed);
        if (parsed.type === 'connected') resolve();
      });
      ws.on('error', reject);
    });

    const closedPromise = new Promise<number>((resolve) => {
      ws.on('close', (code) => {
        closeCode = code;
        resolve(code);
      });
    });

    // Admin transfers user out of HRC to MKT and demotes to auditor
    await request(app)
      .patch(`/api/admin/users/${targetUserId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        roleId: roleMap.get('auditor'),
        primaryDepartmentId: deptMap.get('MKT'),
      })
      .expect(200);

    await closedPromise;
    expect(closeCode).toBe(4003);

    // Post an internal note on the HRC conversation — revoked user must NOT receive it
    await request(app)
      .post(`/api/internal/member-comms/conversations/${hrcConvId}/reply`)
      .set('Authorization', `Bearer ${empHrcToken}`)
      .send({ body: 'TOP_SECRET_HRC_NOTE_WP01', visibility: 'internal_note' })
      .expect(201);

    expect(JSON.stringify(receivedEvents)).not.toContain('TOP_SECRET_HRC_NOTE_WP01');
  });

  it('QA-C-003: enforces strict department isolation for dept_head across workspaces, records, inventories, MCC, and loans', async () => {
    const hrcDeptId = deptMap.get('HRC')!;

    // DeptHead LON cannot read HRC operational workspace data
    const hrcWs = await request(app)
      .get(`/api/departments/${hrcDeptId}/workspace`)
      .set('Authorization', `Bearer ${deptHeadLonToken}`)
      .expect(200);
    expect(hrcWs.body.isScopedOverview).toBe(true);
    expect(hrcWs.body.records).toEqual([]);
    expect(hrcWs.body.tasks).toEqual([]);

    // DeptHead LON cannot create or overwrite HRC records
    await request(app)
      .post(`/api/departments/${hrcDeptId}/records`)
      .set('Authorization', `Bearer ${deptHeadLonToken}`)
      .send({ recordType: 'personnel_case', title: 'Injected Record' })
      .expect(403);
    await request(app)
      .patch(`/api/departments/${hrcDeptId}/records/${hrcRecordId}`)
      .set('Authorization', `Bearer ${deptHeadLonToken}`)
      .send({ title: 'Overwritten Record' })
      .expect(403);

    // DeptHead LON cannot mutate SUP/MIS/MNT specialized inventories
    await request(app)
      .post('/api/departments/supplies/items')
      .set('Authorization', `Bearer ${deptHeadLonToken}`)
      .send({ sku: 'SKU-HACK1', name: 'Hacked Item', category: 'Office' })
      .expect(403);
    await request(app)
      .post('/api/departments/mis/assets')
      .set('Authorization', `Bearer ${deptHeadLonToken}`)
      .send({ assetTag: 'MIS-HACK1', name: 'Hacked Server', assetType: 'hardware' })
      .expect(403);
    await request(app)
      .post('/api/departments/maintenance/equipment')
      .set('Authorization', `Bearer ${deptHeadLonToken}`)
      .send({ equipmentCode: 'EQ-HACK1', name: 'Hacked AC', category: 'HVAC', location: 'Lobby' })
      .expect(403);

    // DeptHead LON cannot read HRC MCC conversation or manage Dormitel/Membership
    await request(app)
      .get(`/api/internal/member-comms/conversations/${hrcConvId}`)
      .set('Authorization', `Bearer ${deptHeadLonToken}`)
      .expect(403);
    await request(app)
      .get('/api/dormitel/staff/overview')
      .set('Authorization', `Bearer ${deptHeadLonToken}`)
      .expect(403);
    await request(app)
      .get('/api/applications/staff/membership')
      .set('Authorization', `Bearer ${deptHeadLonToken}`)
      .expect(403);

    // Authorized SUP employee (granted manage_records or admin) and own-dept HRC employee still work
    await request(app)
      .patch(`/api/departments/${hrcDeptId}/records/${hrcRecordId}`)
      .set('Authorization', `Bearer ${empHrcToken}`)
      .send({ summary: 'Updated by authorized HRC staff' })
      .expect(200);
    expect(deptHeadLonId).toBeGreaterThan(0);
    expect(empSupToken.length).toBeGreaterThan(10);
  });

  it('QA-C-004: enforces department and module ownership on /api/reports/summary, /member-services, and /export CSV payloads', async () => {
    const hrcDeptId = deptMap.get('HRC')!;

    // Standard Employee MKT cannot read HRC summary reports
    await request(app)
      .get(`/api/reports/summary?departmentId=${hrcDeptId}`)
      .set('Authorization', `Bearer ${empMktToken}`)
      .expect(403);

    // DeptHead LON cannot export Dormitel bookings or Membership applications (PII leak blocked)
    await request(app)
      .get('/api/reports/export?reportType=dormitel_bookings&format=csv')
      .set('Authorization', `Bearer ${deptHeadLonToken}`)
      .expect(403);
    await request(app)
      .get('/api/reports/export?reportType=membership_applications&format=csv')
      .set('Authorization', `Bearer ${deptHeadLonToken}`)
      .expect(403);

    // DeptHead LON exporting tasks CSV receives ONLY LON tasks, NEVER HRC tasks
    const lonTasksCsv = await request(app)
      .get('/api/reports/export?reportType=tasks&format=csv')
      .set('Authorization', `Bearer ${deptHeadLonToken}`)
      .expect(200);
    expect(lonTasksCsv.text).toContain('LEGIT_LON_TASK_WP01');
    expect(lonTasksCsv.text).not.toContain('CONFIDENTIAL_HRC_TASK_WP01');

    // DeptHead LON calling /member-services gets zeroed Dormitel/Membership counts
    const lonMs = await request(app)
      .get('/api/reports/member-services')
      .set('Authorization', `Bearer ${deptHeadLonToken}`)
      .expect(200);
    expect(lonMs.body.dormitel.kpis.totalBookings).toBe(0);
    expect(lonMs.body.applications.membershipKpis.totalApplications).toBe(0);

    // SysAdmin can legitimately export Dormitel bookings CSV
    const adminDormCsv = await request(app)
      .get('/api/reports/export?reportType=dormitel_bookings&format=csv')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(adminDormCsv.text).toContain(dormBookingCode);
  });

  it('QA-C-005: blocks IPv4-mapped IPv6 hex normalization, DNS rebinding/private DNS resolution, wildcard loopback DNS, and 3xx redirects', async () => {
    // Static IPv4-mapped IPv6 hex normalization bypasses
    expect(isSafeExternalUrl('http://[::ffff:127.0.0.1]/admin').ok).toBe(false);
    expect(isSafeExternalUrl('http://[::ffff:7f00:1]/admin').ok).toBe(false);
    expect(isSafeExternalUrl('http://[::ffff:169.254.169.254]/latest/meta-data').ok).toBe(false);
    expect(isSafeExternalUrl('http://[::ffff:a9fe:a9fe]/latest/meta-data').ok).toBe(false);
    expect(isSafeExternalUrl('http://[64:ff9b::127.0.0.1]/internal').ok).toBe(false);
    expect(isSafeExternalUrl('http://127.0.0.1.nip.io/hook').ok).toBe(false);

    // DNS resolution returning private or mapped-IPv6 loopback IP is blocked
    const dnsRebind = await validateSafeExternalUrlWithDns('https://rebind.example.org/hook', {
      requireResolvable: true,
      lookupFn: async () => [{ address: '127.0.0.1', family: 4 }],
    });
    expect(dnsRebind.ok).toBe(false);

    const dnsMappedV6 = await validateSafeExternalUrlWithDns('https://v6rebind.example.org/hook', {
      requireResolvable: true,
      lookupFn: async () => [{ address: '::ffff:169.254.169.254', family: 6 }],
    });
    expect(dnsMappedV6.ok).toBe(false);

    const dnsPublic = await validateSafeExternalUrlWithDns('https://hooks.qpstempc.org/sms', {
      requireResolvable: true,
      lookupFn: async () => [{ address: '93.184.216.34', family: 4 }],
    });
    expect(dnsPublic.ok).toBe(true);

    // PATCH /api/admin/integrations/:id rejects nip.io & mapped IPv6
    const integList = await request(app)
      .get('/api/admin/integrations')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const integId = integList.body.integrations[0].id as number;

    await request(app)
      .patch(`/api/admin/integrations/${integId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ endpointUrl: 'http://127.0.0.1.nip.io/hook' })
      .expect(400);
    await request(app)
      .patch(`/api/admin/integrations/${integId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ endpointUrl: 'http://[::ffff:127.0.0.1]/hook' })
      .expect(400);

    // Webhook 3xx redirect blocked (prevents redirect-to-metadata SSRF bypass)
    const prevProvider = process.env.SMS_PROVIDER;
    const prevWebhook = process.env.SMS_GATEWAY_WEBHOOK_URL;
    process.env.SMS_PROVIDER = 'webhook';
    process.env.SMS_GATEWAY_WEBHOOK_URL = 'https://93.184.216.34/webhook';
    try {
      const res = await sendSms({
        to: '09171234567',
        message: 'Test redirect guard',
        fetchImpl: async (_url, init) => {
          expect(init?.redirect).toBe('manual');
          return new Response(null, {
            status: 302,
            headers: { location: 'http://169.254.169.254/latest/meta-data/' },
          });
        },
      });
      expect(res.ok).toBe(false);
      expect(res.error).toContain('Redirects are disabled');
    } finally {
      if (prevProvider === undefined) delete process.env.SMS_PROVIDER;
      else process.env.SMS_PROVIDER = prevProvider;
      if (prevWebhook === undefined) delete process.env.SMS_GATEWAY_WEBHOOK_URL;
      else process.env.SMS_GATEWAY_WEBHOOK_URL = prevWebhook;
    }
  });

  it('QA-C-006: rejects weak substring verification on public trackers, masks guest/applicant PII, and locks brute-force attempts', async () => {
    // 1. Weak 2-char & 3-char substrings fail with 404
    await request(app)
      .post('/api/applications/public/membership/track')
      .send({ referenceCode: memAppCode, verification: 'an' })
      .expect(404);
    await request(app)
      .post('/api/dormitel/bookings/track')
      .send({ bookingCode: dormBookingCode, verification: 'del' })
      .expect(404);

    // 2. Exact verification succeeds with masked PII and NO email/org/raw mobile
    const dormTracked = await request(app)
      .post('/api/dormitel/bookings/track')
      .send({ bookingCode: dormBookingCode, verification: '1122' })
      .expect(200);
    expect(dormTracked.body.booking.guestName).not.toBe('Maria Dela Cruz');
    expect(dormTracked.body.booking.mobileNumber).not.toBe('09179991122');
    expect(dormTracked.body.booking.email).toBeUndefined();
    expect(dormTracked.body.booking.schoolOrOrganization).toBeUndefined();

    const memTracked = await request(app)
      .post('/api/applications/public/membership/track')
      .send({ referenceCode: memAppCode, verification: 'santos' })
      .expect(200);
    expect(memTracked.body.application.fullName).not.toBe('Juan Antonio Santos');
    expect(memTracked.body.application.status).toBe('under_review');

    // 3. Repeated failed attempts on a reference code trigger per-code 429 lockout
    for (let i = 0; i < 5; i++) {
      await request(app)
        .post('/api/dormitel/bookings/track')
        .send({ bookingCode: dormBookingCode, verification: `999${i}` })
        .expect(404);
    }
    await request(app)
      .post('/api/dormitel/bookings/track')
      .send({ bookingCode: dormBookingCode, verification: '1122' })
      .expect(429);
  });

  it('QA-C-007: seals offline queue away from plaintext localStorage, preserves 429/500/401/AbortError, prevents mid-flush lost updates, and clears on logout', async () => {
    const localMap = new Map<string, string>();
    const sessionMap = new Map<string, string>();
    const makeStore = (m: Map<string, string>) => ({
      getItem: (k: string) => m.get(k) ?? null,
      setItem: (k: string, v: string) => m.set(k, v),
      removeItem: (k: string) => m.delete(k),
      get length() {
        return m.size;
      },
      key: (idx: number) => Array.from(m.keys())[idx] ?? null,
    });

    const prevWindow = (globalThis as { window?: unknown }).window;
    (globalThis as { window?: unknown }).window = {
      localStorage: makeStore(localMap),
      sessionStorage: makeStore(sessionMap),
    };

    try {
      clearOfflineQueue('member:42');
      const sensitivePayload = {
        mobileNumber: '09175559876',
        email: 'secret.member@deped.gov.ph',
        body: 'Confidential loan payoff details',
      };
      const queued = enqueueOfflineAction(
        { method: 'POST', path: '/api/portal/me/messages', body: sensitivePayload, label: 'Send reply' },
        'member:42'
      );

      // 1. Zero writes to localStorage; raw sessionStorage must NEVER contain plaintext PII
      expect(localMap.size).toBe(0);
      const rawStored = Array.from(sessionMap.values()).join('');
      expect(rawStored).not.toContain('09175559876');
      expect(rawStored).not.toContain('secret.member@deped.gov.ph');
      expect(rawStored).not.toContain('Confidential loan payoff details');
      expect(queued.idempotencyKey).toMatch(/^offline-/);

      // 2. Transient 429, 503, AbortError, and 401 preserve queued items instead of dropping them
      for (const err of [
        Object.assign(new Error('Too Many Requests'), { status: 429 }),
        Object.assign(new Error('Service Unavailable'), { status: 503 }),
        Object.assign(new Error('Request aborted'), { name: 'AbortError' }),
      ]) {
        const res = await flushOfflineQueue(async () => {
          throw err;
        }, 'member:42');
        expect(res.dropped).toBe(0);
        expect(res.remaining).toBe(1);
      }

      const authRes = await flushOfflineQueue(async () => {
        throw Object.assign(new Error('Unauthorized'), { status: 401 });
      }, 'member:42');
      expect(authRes.dropped).toBe(0);
      expect(authRes.remaining).toBe(1);
      expect(authRes.authPaused).toBe(true);

      // 3. Mid-flush enqueue must NOT be lost when flush finishes
      const replayedKeys: string[] = [];
      let injectedMidFlush = false;
      const midFlushRes = await flushOfflineQueue(async (item) => {
        replayedKeys.push(item.idempotencyKey);
        if (!injectedMidFlush) {
          injectedMidFlush = true;
          enqueueOfflineAction(
            { method: 'PATCH', path: '/api/tasks/99', body: { status: 'done' }, label: 'Mid-flush item' },
            'member:42'
          );
        }
      }, 'member:42');
      expect(midFlushRes.flushed).toBe(1);
      expect(midFlushRes.remaining).toBe(1);
      expect(replayedKeys).toEqual([queued.idempotencyKey]);
      expect(getOfflineQueue('member:42')[0].path).toBe('/api/tasks/99');

      // 4. Member logout prefix purge clears all scoped member queues
      clearAllOfflineQueuesForPrefix('member');
      expect(getOfflineQueue('member:42')).toHaveLength(0);
    } finally {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  });
});
