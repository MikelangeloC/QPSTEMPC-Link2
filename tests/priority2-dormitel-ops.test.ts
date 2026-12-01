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

describe('Priority 2: Dormitel Walk-In Booking, Occupancy Calendar & Slip Privacy Boundary', () => {
  let tmpDir: string;
  let db: AppDb;
  let config: AppConfig;
  let app: ReturnType<typeof createApp>;

  let adminToken: string;
  let unauthorizedStaffToken: string;

  const sentCalls: Array<{ url: string; body: Record<string, unknown> }> = [];
  const origPhilSms = process.env.PHILSMS_API_TOKEN;
  const origResend = process.env.RESEND_API_KEY;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qpstempc-p2-test-'));
    config = getConfig({
      databasePath: path.join(tmpDir, 'p2.sqlite'),
      storageRoot: path.join(tmpDir, 'uploads'),
      backupDir: path.join(tmpDir, 'backups'),
      nodeEnv: 'test',
    });
    db = openDatabase(config.databasePath);
    runMigrationsAndSeed(db);
    app = createApp(db, config);

    const boot = await request(app)
      .post('/api/auth/bootstrap')
      .send({
        fullName: 'P2 SysAdmin',
        email: 'p2.admin@qpstempc.org',
        employeeCode: 'EMP-9601',
        password: 'StrongAdminPass!2026',
      })
      .expect(201);
    adminToken = boot.body.token;

    // Create unauthorized staff (employee in LON without dormitel.manage)
    const rolesRes = await request(app)
      .get('/api/admin/roles')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const empRole = rolesRes.body.roles.find((r: { code: string }) => r.code === 'employee');

    const deptsRes = await request(app)
      .get('/api/org/departments')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const lonDept = deptsRes.body.departments.find((d: { code: string }) => d.code === 'LON');

    await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        employeeCode: 'EMP-9602',
        fullName: 'Loans Officer',
        email: 'loans.p2@qpstempc.org',
        initialPassword: 'StaffPassword!2026',
        roleId: empRole.id,
        primaryDepartmentId: lonDept.id,
        mustChangePassword: false,
      })
      .expect(201);

    const login = await request(app)
      .post('/api/auth/login')
      .send({ email: 'loans.p2@qpstempc.org', password: 'StaffPassword!2026' })
      .expect(200);
    unauthorizedStaffToken = login.body.token;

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
        JSON.stringify({ status: 'success', id: 'msg-p2-1', data: { uid: 'sms-p2-1' } }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }) as typeof fetch);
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

  it('enforces RBAC, creates walk-in bookings with anti-overbooking & SMS/Email toggle, and keeps internal notes private on public slip lookup', async () => {
    const roomsRes = await request(app).get('/api/dormitel/rooms').expect(200);
    const familyRoom = roomsRes.body.rooms.find((r: { roomCategory: string }) => r.roomCategory === 'family');
    expect(familyRoom).toBeDefined();

    const checkIn = futureIsoDate(2);
    const checkOut = futureIsoDate(4);

    // Unauthorized staff blocked from creating walk-in bookings & viewing calendar
    await request(app)
      .post('/api/dormitel/staff/bookings')
      .set('Authorization', `Bearer ${unauthorizedStaffToken}`)
      .send({
        roomId: familyRoom.id,
        checkInDate: checkIn,
        checkOutDate: checkOut,
        guestName: 'Blocked Walkin',
        mobileNumber: '09171234567',
      })
      .expect(403);

    await request(app)
      .get('/api/dormitel/staff/calendar')
      .set('Authorization', `Bearer ${unauthorizedStaffToken}`)
      .expect(403);

    // Authorized staff records a walk-in booking taking all available units of Family Suite
    sentCalls.length = 0;
    const createdRes = await request(app)
      .post('/api/dormitel/staff/bookings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        roomId: familyRoom.id,
        checkInDate: checkIn,
        checkOutDate: checkOut,
        roomsRequested: familyRoom.totalUnits,
        guestsCount: 4,
        rateTier: 'member',
        bookingChannel: 'walk_in',
        guestName: 'Elena Villanueva',
        mobileNumber: '09175558899',
        email: 'elena.villanueva@deped.gov.ph',
        schoolOrOrganization: 'Tayabas East NHS',
        purposeOfStay: 'DepEd Seminar / Training',
        initialStatus: 'checked_in',
        paymentStatus: 'paid',
        officialReceiptNumber: 'OR-2026-9901',
        assignedRoomNumber: 'Suite 301-303',
        staffRemarks: 'Key card issued; verified DepEd ID.',
        internalNotes: 'SECRET INTERNAL HOUSEKEEPING NOTE',
        sendNotification: true,
      })
      .expect(201);

    const walkIn = createdRes.body.booking;
    expect(walkIn.bookingCode).toMatch(/^DRM-\d{4}-\d{4}$/);
    expect(walkIn.status).toBe('checked_in');
    expect(walkIn.paymentStatus).toBe('paid');
    expect(walkIn.officialReceiptNumber).toBe('OR-2026-9901');
    expect(walkIn.assignedRoomNumber).toBe('Suite 301-303');
    expect(walkIn.guestType).toBe('verified_member');
    expect(walkIn.ratePerNightPhp).toBe(familyRoom.memberRatePhp);

    await waitForAsyncDispatch();
    expect(
      sentCalls.some(
        (c) => c.url.includes('philsms.com') && String(c.body.message || '').includes('OR-2026-9901')
      )
    ).toBe(true);
    expect(
      sentCalls.some(
        (c) => c.url.includes('resend.com') && String(c.body.subject || '').includes(walkIn.bookingCode)
      )
    ).toBe(true);

    // Overbooking the same dates must be blocked with 409 ROOM_UNAVAILABLE
    await request(app)
      .post('/api/dormitel/staff/bookings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        roomId: familyRoom.id,
        checkInDate: checkIn,
        checkOutDate: checkOut,
        roomsRequested: 1,
        guestsCount: 2,
        guestName: 'Overbook Attempt',
        mobileNumber: '09170009999',
        sendNotification: false,
      })
      .expect(409);

    // Public tracker (used for printable guest slip) returns OR# & room but NEVER leaks internalNotes
    const trackRes = await request(app)
      .post('/api/dormitel/bookings/track')
      .send({ bookingCode: walkIn.bookingCode, verification: '8899' })
      .expect(200);
    expect(trackRes.body.booking.officialReceiptNumber).toBe('OR-2026-9901');
    expect(trackRes.body.booking.assignedRoomNumber).toBe('Suite 301-303');
    expect(trackRes.body.booking.internalNotes).toBeUndefined();
    expect(JSON.stringify(trackRes.body)).not.toContain('SECRET INTERNAL HOUSEKEEPING NOTE');

    // Recording a walk-in with sendNotification: false suppresses SMS & Email
    const singleRoom = roomsRes.body.rooms.find((r: { roomCategory: string }) => r.roomCategory === 'single');
    sentCalls.length = 0;
    await request(app)
      .post('/api/dormitel/staff/bookings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        roomId: singleRoom.id,
        checkInDate: checkIn,
        checkOutDate: checkOut,
        roomsRequested: 1,
        guestsCount: 1,
        rateTier: 'guest',
        bookingChannel: 'phone',
        guestName: 'Silent Phone Guest',
        mobileNumber: '09172223344',
        email: 'silent@example.com',
        initialStatus: 'confirmed',
        sendNotification: false,
      })
      .expect(201);
    await waitForAsyncDispatch();
    expect(sentCalls.length).toBe(0);
  });

  it('returns accurate daily occupancy matrix, availability counts, and arrivals/departures in GET /api/dormitel/staff/calendar', async () => {
    const startDate = futureIsoDate(1);
    const occupiedDate = futureIsoDate(2);
    const secondNightDate = futureIsoDate(3);
    const departureDate = futureIsoDate(4);

    const calRes = await request(app)
      .get(`/api/dormitel/staff/calendar?startDate=${startDate}&days=14`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);

    expect(calRes.body.days).toHaveLength(14);
    expect(calRes.body.summary.arrivalsCount).toBeGreaterThanOrEqual(2);
    expect(calRes.body.summary.departuresCount).toBeGreaterThanOrEqual(2);
    expect(calRes.body.summary.averageOccupancyPct).toBeGreaterThan(0);

    const familyRow = calRes.body.matrix.find(
      (m: { room: { roomCategory: string } }) => m.room.roomCategory === 'family'
    );
    expect(familyRow).toBeDefined();

    const day1Cell = familyRow.cells.find((c: { date: string }) => c.date === occupiedDate);
    const day2Cell = familyRow.cells.find((c: { date: string }) => c.date === secondNightDate);
    const checkoutCell = familyRow.cells.find((c: { date: string }) => c.date === departureDate);

    expect(day1Cell.availableUnits).toBe(0);
    expect(day1Cell.occupancyPct).toBe(100);
    expect(day1Cell.checkedInUnits).toBe(familyRow.room.totalUnits);
    expect(day1Cell.arrivals).toBe(1);
    expect(day2Cell.availableUnits).toBe(0);
    // On check-out day, the units are released for incoming guests
    expect(checkoutCell.availableUnits).toBe(familyRow.room.totalUnits);
    expect(checkoutCell.departures).toBe(1);
  });
});
