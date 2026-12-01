import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/server/app.ts';
import { getConfig, type AppConfig } from '../src/server/config.ts';
import { openDatabase, type AppDb } from '../src/server/db/connection.ts';
import { runMigrationsAndSeed } from '../src/server/db/migrations.ts';
import { setMessagingFetchForTesting } from '../src/server/services/messagingService.ts';

function futureIsoDate(daysAhead: number): string {
  const dt = new Date(Date.now() + daysAhead * 86_400_000);
  return dt.toISOString().slice(0, 10);
}

async function waitForAsyncDispatch() {
  await new Promise((resolve) => setTimeout(resolve, 60));
}

describe('Priority 1 Fixes: dormitel.manage RBAC, Transactional SMS/Email Alerts, Reports BI & Preview Boundary', () => {
  let tmpDir: string;
  let db: AppDb;
  let config: AppConfig;
  let app: ReturnType<typeof createApp>;

  let adminToken: string;
  let customDeskToken: string;
  let customRoleId: number;
  let dormitelPermId: number;
  let verifiedMemberToken: string;
  let verifiedMemberId: number;

  const sentCalls: Array<{ url: string; body: Record<string, unknown> }> = [];
  const origPhilSms = process.env.PHILSMS_API_TOKEN;
  const origResend = process.env.RESEND_API_KEY;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qpstempc-p1-test-'));
    config = getConfig({
      databasePath: path.join(tmpDir, 'p1.sqlite'),
      storageRoot: path.join(tmpDir, 'uploads'),
      backupDir: path.join(tmpDir, 'backups'),
      nodeEnv: 'test',
    });
    db = openDatabase(config.databasePath);
    runMigrationsAndSeed(db);
    app = createApp(db, config);

    // Bootstrap SysAdmin
    const boot = await request(app)
      .post('/api/auth/bootstrap')
      .send({
        fullName: 'P1 SysAdmin',
        email: 'p1.admin@qpstempc.org',
        employeeCode: 'EMP-9501',
        password: 'StrongAdminPass!2026',
      })
      .expect(201);
    adminToken = boot.body.token;

    // Register and verify a cooperative member (with sandbox OTP before enabling mock live providers)
    delete process.env.PHILSMS_API_TOKEN;
    delete process.env.RESEND_API_KEY;
    const reg = await request(app)
      .post('/api/portal/auth/register')
      .send({
        fullName: 'Marisol Castro',
        mobileNumber: '09179901122',
        email: 'marisol.castro@deped.gov.ph',
        password: 'MemberPass!2026',
        confirmPassword: 'MemberPass!2026',
        acceptTerms: true,
        acceptPrivacy: true,
      })
      .expect(201);
    verifiedMemberToken = reg.body.token;
    verifiedMemberId = Number(reg.body.member.id);

    expect(reg.body.otpChallenge?.sandboxVerificationCode).toBeTruthy();
    await request(app)
      .post('/api/portal/auth/otp/verify')
      .set('Authorization', `Bearer ${verifiedMemberToken}`)
      .send({ code: reg.body.otpChallenge.sandboxVerificationCode })
      .expect(200);

    await request(app)
      .post('/api/portal/me/membership-verification')
      .set('Authorization', `Bearer ${verifiedMemberToken}`)
      .send({
        membershipNumber: 'QP-2026-9501',
        employeeNumber: 'DEPED-9501',
        dateOfBirth: '1986-04-14',
        branchOrOffice: 'Lucena Main Office',
        occupationOrAgency: 'DepEd Quezon',
        address: 'Lucena City',
      })
      .expect(200);

    await request(app)
      .post(`/api/internal/portal-admin/members/${verifiedMemberId}/verify`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'approve', notes: 'Verified for P1 tests' })
      .expect(200);

    // Enable mock PhilSMS & Resend providers to capture transactional alerts
    process.env.PHILSMS_API_TOKEN = 'test-philsms-token';
    process.env.RESEND_API_KEY = 'test-resend-key';
    setMessagingFetchForTesting((async (input: string | URL | Request, init?: RequestInit) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
      let parsedBody: Record<string, unknown> = {};
      if (init?.body && typeof init.body === 'string') {
        try {
          parsedBody = JSON.parse(init.body) as Record<string, unknown>;
        } catch {
          parsedBody = {};
        }
      }
      sentCalls.push({ url, body: parsedBody });
      return new Response(
        JSON.stringify({ status: 'success', id: 'msg-test-1', data: { uid: 'sms-test-1' } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch);

    sentCalls.length = 0;
  });

  afterAll(() => {
    setMessagingFetchForTesting(null);
    if (origPhilSms === undefined) delete process.env.PHILSMS_API_TOKEN;
    else process.env.PHILSMS_API_TOKEN = origPhilSms;
    if (origResend === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = origResend;
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('exposes dormitel.manage in Admin Permissions and dynamically grants/revokes Dormitel Desk access', async () => {
    const rolesRes = await request(app)
      .get('/api/admin/roles')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    const permissions: Array<{ id: number; code: string }> = rolesRes.body.permissions;
    const dormPerm = permissions.find((p) => p.code === 'dormitel.manage');
    const dashPerm = permissions.find((p) => p.code === 'dashboard.view');
    const orgPerm = permissions.find((p) => p.code === 'org.view');
    expect(dormPerm).toBeDefined();
    expect(dashPerm).toBeDefined();
    expect(orgPerm).toBeDefined();
    dormitelPermId = dormPerm!.id;

    // Create custom role with dormitel.manage
    const createRole = await request(app)
      .post('/api/admin/roles')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        code: 'dormitel_front_desk',
        name: 'Dormitel Front Desk',
        description: 'Custom role for managing Dormitel bookings only',
      })
      .expect(201);
    customRoleId = Number(createRole.body.id);

    await request(app)
      .put(`/api/admin/roles/${customRoleId}/permissions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ permissionCodes: ['dashboard.view', 'org.view', 'dormitel.manage'] })
      .expect(200);

    const deptsRes = await request(app)
      .get('/api/org/departments')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const lonDept = deptsRes.body.departments.find((d: { code: string }) => d.code === 'LON');

    await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        employeeCode: 'EMP-9502',
        fullName: 'Front Desk Staff',
        email: 'frontdesk@qpstempc.org',
        initialPassword: 'StaffPassword!2026',
        roleId: customRoleId,
        primaryDepartmentId: lonDept.id,
        mustChangePassword: false,
      })
      .expect(201);

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'frontdesk@qpstempc.org', password: 'StaffPassword!2026' })
      .expect(200);
    customDeskToken = login.body.token;

    // Custom role WITH dormitel.manage in LON department CAN access Dormitel Desk & dashboard KPI
    await request(app)
      .get('/api/dormitel/staff/overview')
      .set('Authorization', `Bearer ${customDeskToken}`)
      .expect(200);

    const dashAllowed = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${customDeskToken}`)
      .expect(200);
    expect(typeof dashAllowed.body.kpis.pendingDormitelBookings).toBe('number');

    // Revoking dormitel.manage immediately blocks access (403) & hides dashboard KPI
    await request(app)
      .put(`/api/admin/roles/${customRoleId}/permissions`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ permissionCodes: ['dashboard.view', 'org.view'] })
      .expect(200);

    await request(app)
      .get('/api/dormitel/staff/overview')
      .set('Authorization', `Bearer ${customDeskToken}`)
      .expect(403);

    const dashRevoked = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${customDeskToken}`)
      .expect(200);
    expect(dashRevoked.body.kpis.pendingDormitelBookings).toBeNull();
  });

  it('dispatches outbound SMS and Email alerts on Dormitel, Membership, and Service updates while respecting member preferences', async () => {
    const roomsRes = await request(app).get('/api/dormitel/rooms').expect(200);
    const roomId = roomsRes.body.rooms[0].id;

    // 1. Public Dormitel Booking -> triggers SMS + Email confirmation
    const bookRes = await request(app)
      .post('/api/dormitel/bookings')
      .send({
        roomId,
        checkInDate: futureIsoDate(5),
        checkOutDate: futureIsoDate(7),
        roomsRequested: 1,
        guestsCount: 1,
        guestName: 'Carlos Dizon',
        mobileNumber: '09185554433',
        email: 'carlos.dizon@example.com',
        schoolOrOrganization: 'SDO Quezon',
        purposeOfStay: 'DepEd Regional Training',
        privacyConsent: true,
      })
      .expect(201);
    const bookingId = bookRes.body.booking.id;
    const bookingCode = bookRes.body.booking.bookingCode;

    await waitForAsyncDispatch();
    expect(
      sentCalls.some(
        (c) => c.url.includes('philsms.com') && String(c.body.message || '').includes(bookingCode)
      )
    ).toBe(true);
    expect(
      sentCalls.some(
        (c) => c.url.includes('resend.com') && String(c.body.subject || '').includes(bookingCode)
      )
    ).toBe(true);

    // 2. Staff confirms booking + records paid OR# -> triggers status update SMS + Email
    sentCalls.length = 0;
    await request(app)
      .patch(`/api/dormitel/staff/bookings/${bookingId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        status: 'confirmed',
        paymentStatus: 'paid',
        officialReceiptNumber: 'OR-2026-7701',
        assignedRoomNumber: 'Room 204',
        staffRemarks: 'Welcome to QPSTEMPC Dormitel!',
      })
      .expect(200);

    await waitForAsyncDispatch();
    expect(
      sentCalls.some(
        (c) =>
          c.url.includes('philsms.com') &&
          String(c.body.message || '').includes('Room 204') &&
          String(c.body.message || '').includes('OR-2026-7701')
      )
    ).toBe(true);
    expect(
      sentCalls.some(
        (c) =>
          c.url.includes('resend.com') &&
          String(c.body.text || '').includes('OR-2026-7701')
      )
    ).toBe(true);

    // 3. Public Membership Application + Staff Approval -> triggers SMS + Email
    sentCalls.length = 0;
    const memAppRes = await request(app)
      .post('/api/applications/public/membership')
      .field('fullName', 'Lourdes Reyes')
      .field('dateOfBirth', '1990-06-15')
      .field('civilStatus', 'Single')
      .field('mobileNumber', '09171112233')
      .field('email', 'lourdes.reyes@deped.gov.ph')
      .field('homeAddress', 'Brgy. 5, Lucena City, Quezon')
      .field('employmentType', 'DepEd Teacher')
      .field('employeeNumber', 'DEPED-7788')
      .field('schoolOrAgency', 'Quezon NHS')
      .field('monthlySalary', '29000')
      .field('preferredBranch', 'Lucena Main Office')
      .field('pmesSchedulePref', 'Saturday Morning Online')
      .field('privacyConsent', 'true')
      .expect(201);
    const memAppId = memAppRes.body.application.id;
    const memRefCode = memAppRes.body.application.referenceCode;

    await waitForAsyncDispatch();
    expect(
      sentCalls.some(
        (c) => c.url.includes('philsms.com') && String(c.body.message || '').includes(memRefCode)
      )
    ).toBe(true);

    sentCalls.length = 0;
    await request(app)
      .patch(`/api/applications/staff/membership/${memAppId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        status: 'approved',
        pmesCompleted: true,
        issuedMembershipNumber: 'QP-2026-8888',
        reviewerRemarks: 'Welcome to QPSTEMPC!',
      })
      .expect(200);

    await waitForAsyncDispatch();
    expect(
      sentCalls.some(
        (c) =>
          c.url.includes('philsms.com') && String(c.body.message || '').includes('QP-2026-8888')
      )
    ).toBe(true);
    expect(
      sentCalls.some(
        (c) =>
          c.url.includes('resend.com') && String(c.body.text || '').includes('QP-2026-8888')
      )
    ).toBe(true);

    // 4. Member turns OFF SMS preference, keeps Email ON -> Service update respects preference!
    await request(app)
      .put('/api/portal/me/notification-preferences')
      .set('Authorization', `Bearer ${verifiedMemberToken}`)
      .send({ inAppEnabled: true, smsEnabled: false, emailEnabled: true })
      .expect(200);

    // Seed pre-existing Savings Withdrawal directly in test SQLite (member submission is deferred in WP-2)
    const colDept = db.prepare(`SELECT id FROM departments WHERE code = 'COL' LIMIT 1`).get() as { id: number };
    const wdlRef = 'WDL-2026-0001';
    const wdlIns = db
      .prepare(
        `INSERT INTO member_service_applications
         (reference_code, service_type, member_id, department_id, product_name,
          requested_amount, payout_method, payout_details, payload_json, status, member_notes)
         VALUES (?, 'savings_withdrawal', ?, ?, 'Savings Deposit',
                 5000, 'LandBank Transfer', 'Acct ending 4412', '{"withdrawalSource":"Savings Deposit","employeeNumber":"DEPED-9501"}', 'submitted', 'Pre-existing withdrawal')`
      )
      .run(wdlRef, verifiedMemberId, colDept.id);
    const wdlId = Number(wdlIns.lastInsertRowid);

    sentCalls.length = 0;
    await request(app)
      .patch(`/api/applications/staff/service/${wdlId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ status: 'approved', staffRemarks: 'Approved for release.' })
      .expect(200);

    await waitForAsyncDispatch();
    // SMS must be suppressed due to smsEnabled: false
    expect(sentCalls.some((c) => c.url.includes('philsms.com'))).toBe(false);
    // Email must still fire
    expect(
      sentCalls.some(
        (c) => c.url.includes('resend.com') && String(c.body.subject || '').includes(wdlRef)
      )
    ).toBe(true);
  });

  it('includes Dormitel & Online Applications in Reports & BI analytics and CSV exports, and disallows /portal/home in robots.txt', async () => {
    const biRes = await request(app)
      .get('/api/reports/member-services?period=monthly')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(biRes.body.dormitel.kpis.totalBookings).toBeGreaterThanOrEqual(1);
    expect(biRes.body.dormitel.kpis.paidRevenuePhp).toBeGreaterThan(0);
    expect(biRes.body.dormitel.byRoom.length).toBeGreaterThanOrEqual(4);
    expect(biRes.body.applications.serviceKpis.totalApplications).toBeGreaterThanOrEqual(1);
    expect(biRes.body.applications.serviceKpis.withdrawalCount).toBeGreaterThanOrEqual(1);
    expect(biRes.body.applications.membershipKpis.totalApplications).toBeGreaterThanOrEqual(1);
    expect(biRes.body.applications.membershipKpis.approvedCount).toBeGreaterThanOrEqual(1);

    const dormCsv = await request(app)
      .get('/api/reports/export?reportType=dormitel_bookings&format=csv')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(dormCsv.text).toContain('OR-2026-7701');
    expect(dormCsv.text).toContain('Carlos Dizon');

    const appsCsv = await request(app)
      .get('/api/reports/export?reportType=service_applications&format=csv')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(appsCsv.text).toContain('savings_withdrawal');
    expect(appsCsv.text).toContain('Marisol Castro');

    const memCsv = await request(app)
      .get('/api/reports/export?reportType=membership_applications&format=csv')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(memCsv.text).toContain('Lourdes Reyes');
    expect(memCsv.text).toContain('QP-2026-8888');

    const robots = await request(app).get('/robots.txt').expect(200);
    expect(robots.text).toContain('Disallow: /portal/home');
  });
});
