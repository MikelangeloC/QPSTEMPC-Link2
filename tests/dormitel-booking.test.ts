import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/server/app.ts';
import { getConfig, type AppConfig } from '../src/server/config.ts';
import { openDatabase, type AppDb } from '../src/server/db/connection.ts';
import { runMigrationsAndSeed } from '../src/server/db/migrations.ts';

function futureIsoDate(daysAhead: number): string {
  const dt = new Date(Date.now() + daysAhead * 86_400_000);
  return dt.toISOString().slice(0, 10);
}

describe('QPSTEMPC Dormitel Booking & Staff Reservations Desk E2E', () => {
  let tmpDir: string;
  let db: AppDb;
  let config: AppConfig;
  let app: ReturnType<typeof createApp>;

  let adminToken: string;
  let mntStaffToken: string;
  let loansStaffToken: string;
  let verifiedMemberToken: string;
  let verifiedMemberId: number;

  let seminarDormId: number;
  let singleRoomId: number;
  let publicBookingCode: string;
  let publicBookingId: number;
  let memberBookingId: number;

  const checkInA = futureIsoDate(10);
  const checkOutA = futureIsoDate(12); // 2 nights
  const checkInB = futureIsoDate(12); // back-to-back with checkOutA
  const checkOutB = futureIsoDate(14); // 2 nights

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qpstempc-dormitel-test-'));
    config = getConfig({
      databasePath: path.join(tmpDir, 'dormitel.sqlite'),
      storageRoot: path.join(tmpDir, 'uploads'),
      backupDir: path.join(tmpDir, 'backups'),
      nodeEnv: 'test',
    });
    db = openDatabase(config.databasePath);
    runMigrationsAndSeed(db);
    app = createApp(db, config);

    // 1. Bootstrap SysAdmin
    const boot = await request(app)
      .post('/api/auth/bootstrap')
      .send({
        fullName: 'Dormitel SysAdmin',
        email: 'dorm.admin@qpstempc.org',
        employeeCode: 'EMP-9001',
        password: 'StrongAdminPass!2026',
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

    const createStaff = async (code: string, name: string, email: string, deptCode: string) => {
      await request(app)
        .post('/api/admin/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          employeeCode: code,
          fullName: name,
          email,
          initialPassword: 'StaffPassword!2026',
          roleId: roleMap.get('employee'),
          primaryDepartmentId: deptMap.get(deptCode),
          mustChangePassword: false,
        })
        .expect(201);
      const login = await request(app)
        .post('/api/auth/login')
        .send({ email, password: 'StaffPassword!2026' })
        .expect(200);
      return login.body.token as string;
    };

    mntStaffToken = await createStaff('EMP-9002', 'Marco Maintenance', 'marco.mnt@qpstempc.org', 'MNT');
    loansStaffToken = await createStaff('EMP-9003', 'Liza Loans', 'liza.lon@qpstempc.org', 'LON');

    // 2. Register and verify a cooperative member
    const reg = await request(app)
      .post('/api/portal/auth/register')
      .send({
        fullName: 'Elena Villanueva',
        mobileNumber: '09178819201',
        email: 'elena.villanueva@deped.gov.ph',
        password: 'MemberPass!2026',
        confirmPassword: 'MemberPass!2026',
        acceptTerms: true,
        acceptPrivacy: true,
      })
      .expect(201);
    verifiedMemberToken = reg.body.token;
    verifiedMemberId = Number(reg.body.member.id);

    if (reg.body.otpChallenge?.sandboxVerificationCode) {
      await request(app)
        .post('/api/portal/auth/otp/verify')
        .set('Authorization', `Bearer ${verifiedMemberToken}`)
        .send({ code: reg.body.otpChallenge.sandboxVerificationCode })
        .expect(200);
    }

    await request(app)
      .post('/api/portal/me/membership-verification')
      .set('Authorization', `Bearer ${verifiedMemberToken}`)
      .send({
        membershipNumber: 'QP-2026-9101',
        employeeNumber: 'DEPED-9101',
        dateOfBirth: '1988-08-22',
        branchOrOffice: 'Lucena Main Office',
        occupationOrAgency: 'DepEd Quezon',
        address: 'Lucena City, Quezon',
      })
      .expect(200);

    await request(app)
      .post(`/api/internal/portal-admin/members/${verifiedMemberId}/verify`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'approve', notes: 'Approved for Dormitel E2E' })
      .expect(200);
  });

  afterAll(() => {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('lists seeded QPSTEMPC Dormitel room types with live date-range availability', async () => {
    const res = await request(app)
      .get(`/api/dormitel/rooms?checkIn=${checkInA}&checkOut=${checkOutA}`)
      .expect(200);

    expect(res.body.rooms.length).toBeGreaterThanOrEqual(4);
    expect(res.body.query.nights).toBe(2);
    expect(res.body.policy.dormitelMobile).toBe('0998-889-2849');

    const single = res.body.rooms.find((r: { slug: string }) => r.slug === 'standard-single');
    const dorm = res.body.rooms.find((r: { slug: string }) => r.slug === 'seminar-dorm');
    expect(single).toBeDefined();
    expect(dorm).toBeDefined();
    expect(dorm.totalUnits).toBe(3);
    expect(dorm.availableUnits).toBe(3);

    singleRoomId = single.id;
    seminarDormId = dorm.id;
  });

  it('applies Guest Rate to public bookings and Verified Member Rate to verified members', async () => {
    // Public guest books 2 units of Seminar Dormitory (total_units = 3)
    const pubRes = await request(app)
      .post('/api/dormitel/bookings')
      .send({
        roomId: seminarDormId,
        checkInDate: checkInA,
        checkOutDate: checkOutA,
        roomsRequested: 2,
        guestsCount: 8,
        guestName: 'Roberto Mendoza',
        mobileNumber: '09184423399',
        email: 'roberto.mendoza@example.com',
        schoolOrOrganization: 'Tayabas City NHS',
        purposeOfStay: 'DepEd Seminar / Training',
        specialRequests: 'Late arrival around 6 PM',
        privacyConsent: true,
      })
      .expect(201);

    expect(pubRes.body.booking.bookingCode).toMatch(/^DRM-\d{4}-\d{4}$/);
    expect(pubRes.body.booking.guestType).toBe('public_guest');
    expect(pubRes.body.booking.ratePerNightPhp).toBe(2800);
    expect(pubRes.body.booking.estimatedTotalPhp).toBe(2800 * 2 * 2);
    publicBookingCode = pubRes.body.booking.bookingCode;
    publicBookingId = pubRes.body.booking.id;

    // Verified member books the last remaining unit (1 unit) of Seminar Dormitory -> gets Member Rate
    const memRes = await request(app)
      .post('/api/dormitel/bookings')
      .set('Authorization', `Bearer ${verifiedMemberToken}`)
      .send({
        roomId: seminarDormId,
        checkInDate: checkInA,
        checkOutDate: checkOutA,
        roomsRequested: 1,
        guestsCount: 4,
        guestName: 'Elena Villanueva',
        mobileNumber: '09178819201',
        email: 'elena.villanueva@deped.gov.ph',
        schoolOrOrganization: 'DepEd Quezon',
        purposeOfStay: 'Cooperative Business / Loan Transaction',
        privacyConsent: true,
      })
      .expect(201);

    expect(memRes.body.booking.guestType).toBe('verified_member');
    expect(memRes.body.booking.ratePerNightPhp).toBe(2400);
    expect(memRes.body.booking.estimatedTotalPhp).toBe(2400 * 2 * 1);
    memberBookingId = memRes.body.booking.id;

    // Trying to book another unit for the same overlapping dates MUST be blocked with 409 ROOM_UNAVAILABLE
    const conflict = await request(app)
      .post('/api/dormitel/bookings')
      .send({
        roomId: seminarDormId,
        checkInDate: checkInA,
        checkOutDate: checkOutA,
        roomsRequested: 1,
        guestsCount: 2,
        guestName: 'Overflow Guest',
        mobileNumber: '09195550001',
        privacyConsent: true,
      })
      .expect(409);
    expect(conflict.body.code).toBe('ROOM_UNAVAILABLE');

    // Back-to-back booking starting on checkOutA MUST see full availability (3 units)
    const nextRange = await request(app)
      .get(`/api/dormitel/rooms?checkIn=${checkInB}&checkOut=${checkOutB}`)
      .expect(200);
    const dormNext = nextRange.body.rooms.find((r: { id: number }) => r.id === seminarDormId);
    expect(dormNext.availableUnits).toBe(3);
  });

  it('enforces Staff Dormitel Desk RBAC, room assignment, private internal notes, and anti-enumeration tracking', async () => {
    // Non-Dormitel Loans employee should be blocked with 403
    await request(app)
      .get('/api/dormitel/staff/overview')
      .set('Authorization', `Bearer ${loansStaffToken}`)
      .expect(403);

    // Maintenance (MNT) staff can access Dormitel Desk overview
    const overview = await request(app)
      .get('/api/dormitel/staff/overview')
      .set('Authorization', `Bearer ${mntStaffToken}`)
      .expect(200);
    expect(overview.body.kpis.pendingCount).toBe(2);

    // MNT staff confirms public booking, assigns room numbers, records payment & OR, adds public remark + private internal note
    const SECRET_NOTE = 'INTERNAL ONLY: VIP delegation special arrangement';
    const patchRes = await request(app)
      .patch(`/api/dormitel/staff/bookings/${publicBookingId}`)
      .set('Authorization', `Bearer ${mntStaffToken}`)
      .send({
        status: 'confirmed',
        paymentStatus: 'paid',
        officialReceiptNumber: 'OR-2026-5501',
        assignedRoomNumber: 'Dorm A & Dorm B',
        staffRemarks: 'Confirmed. Please present your DepEd ID at the front desk.',
        internalNotes: SECRET_NOTE,
      })
      .expect(200);

    expect(patchRes.body.booking.status).toBe('confirmed');
    expect(patchRes.body.booking.paymentStatus).toBe('paid');
    expect(patchRes.body.booking.officialReceiptNumber).toBe('OR-2026-5501');
    expect(patchRes.body.booking.assignedRoomNumber).toBe('Dorm A & Dorm B');
    expect(patchRes.body.booking.internalNotes).toBe(SECRET_NOTE);

    // Wrong verification on tracker returns 404 (anti-enumeration)
    await request(app)
      .post('/api/dormitel/bookings/track')
      .send({ bookingCode: publicBookingCode, verification: 'WrongName' })
      .expect(404);

    // Correct verification (last 4 digits) returns public fields including payment/OR & NEVER leaks internalNotes
    const tracked = await request(app)
      .post('/api/dormitel/bookings/track')
      .send({ bookingCode: publicBookingCode, verification: '3399' })
      .expect(200);

    expect(tracked.body.booking.status).toBe('confirmed');
    expect(tracked.body.booking.paymentStatus).toBe('paid');
    expect(tracked.body.booking.officialReceiptNumber).toBe('OR-2026-5501');
    expect(tracked.body.booking.assignedRoomNumber).toBe('Dorm A & Dorm B');
    expect(tracked.body.booking.staffRemarks).toContain('present your DepEd ID');
    expect(tracked.body.booking.internalNotes).toBeUndefined();
    expect(JSON.stringify(tracked.body)).not.toContain(SECRET_NOTE);
  });

  it('notifies sys_admin & MNT staff, scopes global search & dashboard KPIs, and enforces SEO crawler boundaries', async () => {
    // SysAdmin receives internal notification for new Dormitel bookings (canonical sys_admin role)
    const adminNotifs = await request(app)
      .get('/api/collab/notifications')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const hasDormitelAlert = (adminNotifs.body.notifications || []).some(
      (n: { title?: string; body?: string }) =>
        `${n.title || ''} ${n.body || ''}`.includes(publicBookingCode)
    );
    expect(hasDormitelAlert).toBe(true);

    // Global search returns Dormitel booking for MNT staff and SysAdmin, but omits it for Loans employee
    const mntSearch = await request(app)
      .get(`/api/org/search?q=${encodeURIComponent(publicBookingCode)}`)
      .set('Authorization', `Bearer ${mntStaffToken}`)
      .expect(200);
    expect(
      (mntSearch.body.results || []).some(
        (r: { type: string; code: string; route: string }) =>
          r.type === 'Dormitel' &&
          r.code === publicBookingCode &&
          r.route.startsWith('/dormitel-bookings?q=')
      )
    ).toBe(true);

    const loansSearch = await request(app)
      .get(`/api/org/search?q=${encodeURIComponent(publicBookingCode)}`)
      .set('Authorization', `Bearer ${loansStaffToken}`)
      .expect(200);
    expect(
      (loansSearch.body.results || []).some((r: { type: string }) => r.type === 'Dormitel')
    ).toBe(false);

    // Dashboard KPIs expose pendingDormitelBookings to MNT/Admin and null to Loans employee
    const mntDash = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${mntStaffToken}`)
      .expect(200);
    expect(typeof mntDash.body.kpis.pendingDormitelBookings).toBe('number');

    const loansDash = await request(app)
      .get('/api/dashboard')
      .set('Authorization', `Bearer ${loansStaffToken}`)
      .expect(200);
    expect(loansDash.body.kpis.pendingDormitelBookings).toBeNull();

    // SEO crawler boundaries: allow public Dormitel & Membership Apply, disallow internal staff desks
    const robots = await request(app).get('/robots.txt').expect(200);
    expect(robots.text).toContain('Allow: /portal/dormitel');
    expect(robots.text).toContain('Allow: /portal/apply-membership');
    expect(robots.text).toContain('Disallow: /dormitel-bookings');
    expect(robots.text).toContain('Disallow: /member-applications');
    expect(robots.text).toContain('Disallow: /loan-calculator');
    expect(robots.text).toContain('Disallow: /portal/services');

    const sitemap = await request(app).get('/sitemap.xml').expect(200);
    expect(sitemap.text).toContain('/portal/dormitel');
    expect(sitemap.text).toContain('/portal/apply-membership');
  });

  it('allows staff to update Dormitel room rates and lets members cancel bookings to release inventory', async () => {
    // Update single room member rate
    const roomPatch = await request(app)
      .patch(`/api/dormitel/staff/rooms/${singleRoomId}`)
      .set('Authorization', `Bearer ${mntStaffToken}`)
      .send({ memberRatePhp: 800, guestRatePhp: 1000, totalUnits: 7 })
      .expect(200);
    expect(roomPatch.body.room.memberRatePhp).toBe(800);
    expect(roomPatch.body.room.totalUnits).toBe(7);

    // Verified member sees their own booking
    const myRes = await request(app)
      .get('/api/dormitel/me/bookings')
      .set('Authorization', `Bearer ${verifiedMemberToken}`)
      .expect(200);
    expect(myRes.body.bookings.length).toBe(1);
    expect(myRes.body.bookings[0].id).toBe(memberBookingId);

    // Member cancels booking -> releases the 1 unit of Seminar Dormitory for checkInA..checkOutA
    await request(app)
      .post(`/api/dormitel/me/bookings/${memberBookingId}/cancel`)
      .set('Authorization', `Bearer ${verifiedMemberToken}`)
      .send({ reason: 'Training moved online' })
      .expect(200);

    const availAfter = await request(app)
      .get(`/api/dormitel/rooms?checkIn=${checkInA}&checkOut=${checkOutA}`)
      .expect(200);
    const dormAfter = availAfter.body.rooms.find((r: { id: number }) => r.id === seminarDormId);
    expect(dormAfter.availableUnits).toBe(1);
  });
});
