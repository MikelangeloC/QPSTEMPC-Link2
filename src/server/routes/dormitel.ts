import { Router, type Request } from 'express';
import { z } from 'zod';
import type { AppConfig } from '../config.ts';
import type { AppDb } from '../db/connection.ts';
import { withTransaction } from '../db/connection.ts';
import {
  createNotification,
  createRateLimiter,
  extractClientIp,
  generateSequentialCode,
  recordAuditLog,
  requireAuth,
  type AuthenticatedUser,
} from '../middleware/auth.ts';
import { asyncHandler } from '../middleware/errorHandler.ts';
import {
  createMemberNotification,
  requireMemberAuth,
  type MemberAccountStatus,
} from '../middleware/memberAuth.ts';
import { hashToken } from '../security/crypto.ts';
import { canManageDormitel as checkCanManageDormitel } from '../security/rbac.ts';
import { emitToMember, emitToStaffUsers } from '../realtime/wsHub.ts';
import {
  extractAuthToken,
  MEMBER_SESSION_COOKIE,
  verifyCookieCsrf,
} from '../security/sessionCookies.ts';
import { dispatchTransactionalNotice } from '../services/transactionalNotifier.ts';

function maskPersonName(fullName: string): string {
  return fullName
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((part) => (part.length <= 1 ? '*' : `${part[0]}${'*'.repeat(Math.min(part.length - 1, 4))}`))
    .join(' ');
}

function maskMobileNumber(mobile: string): string {
  const digits = mobile.replace(/\D/g, '');
  if (digits.length < 4) return '****';
  return `${'*'.repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
}

// Per-(IP, bookingCode) failed tracker lookup guard against brute-force enumeration (QA-C-006)
const dormitelTrackFailures = new Map<string, { count: number; resetAt: number }>();
const TRACK_FAIL_WINDOW_MS = 15 * 60_000;
const TRACK_FAIL_MAX = 5;

function isDormitelTrackLocked(key: string): boolean {
  const entry = dormitelTrackFailures.get(key);
  if (!entry) return false;
  if (Date.now() > entry.resetAt) {
    dormitelTrackFailures.delete(key);
    return false;
  }
  return entry.count >= TRACK_FAIL_MAX;
}

function recordDormitelTrackFailure(key: string): void {
  const now = Date.now();
  const existing = dormitelTrackFailures.get(key);
  if (!existing || now > existing.resetAt) {
    dormitelTrackFailures.set(key, { count: 1, resetAt: now + TRACK_FAIL_WINDOW_MS });
  } else {
    existing.count += 1;
  }
}

function clearDormitelTrackFailure(key: string): void {
  dormitelTrackFailures.delete(key);
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const DORMITEL_POLICY = {
  propertyName: 'QPSTEMPC Dormitel',
  address: 'QPSTA Building, M.L. Tagarao St. cor. Elias St., Barangay 5, Lucena City, Quezon',
  dormitelMobile: '0998-889-2849',
  mainOfficeLandline: '(042) 373-0066 / (042) 719-2759',
  checkInTime: '2:00 PM',
  checkOutTime: '12:00 NN',
  maxNightsPerBooking: 30,
  rateNote: 'Verified QPSTEMPC members automatically receive the Member Rate. Rates are configurable by Dormitel Desk and finalized upon confirmation.',
};

interface DormitelRoomRow {
  id: number;
  slug: string;
  name: string;
  room_category: 'single' | 'twin' | 'family' | 'dormitory';
  description: string;
  max_guests: number;
  total_units: number;
  member_rate_php: number;
  guest_rate_php: number;
  amenities_json: string;
  is_active: number;
  sort_order: number;
  created_at: string;
  updated_at: string;
}

interface DormitelBookingRow {
  id: number;
  booking_code: string;
  room_id: number;
  room_name?: string;
  room_category?: string;
  member_id: number | null;
  guest_type: 'verified_member' | 'member_portal' | 'public_guest';
  guest_name: string;
  mobile_number: string;
  email: string;
  school_or_organization: string;
  check_in_date: string;
  check_out_date: string;
  nights: number;
  rooms_requested: number;
  guests_count: number;
  rate_per_night_php: number;
  estimated_total_php: number;
  purpose_of_stay: string;
  special_requests: string;
  status: 'pending' | 'confirmed' | 'checked_in' | 'checked_out' | 'cancelled' | 'declined';
  payment_status: 'unpaid' | 'deposit_paid' | 'paid' | 'refunded';
  official_receipt_number: string;
  assigned_room_number: string;
  staff_remarks: string;
  internal_notes: string;
  assigned_user_id: number | null;
  assigned_staff_name?: string | null;
  created_at: string;
  updated_at: string;
}

function parseIsoDateUtcMs(dateStr: string): number | null {
  if (!ISO_DATE_RE.test(dateStr)) return null;
  const [y, m, d] = dateStr.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) {
    return null;
  }
  return dt.getTime();
}

function todayManilaIsoDate(): string {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Manila',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const d = parts.find((p) => p.type === 'day')?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // fallback to UTC
  }
  return new Date().toISOString().slice(0, 10);
}

function computeNights(checkIn: string, checkOut: string): number | null {
  const inMs = parseIsoDateUtcMs(checkIn);
  const outMs = parseIsoDateUtcMs(checkOut);
  if (inMs === null || outMs === null) return null;
  const diffDays = Math.round((outMs - inMs) / (24 * 60 * 60 * 1000));
  if (diffDays <= 0 || diffDays > DORMITEL_POLICY.maxNightsPerBooking) return null;
  return diffDays;
}

function getReservedUnitsForRange(
  db: AppDb,
  roomId: number,
  checkIn: string,
  checkOut: string,
  excludeBookingId?: number
): number {
  const startMs = parseIsoDateUtcMs(checkIn);
  const endMs = parseIsoDateUtcMs(checkOut);
  if (startMs === null || endMs === null || endMs <= startMs) {
    return 0;
  }

  const params: Array<number | string> = [roomId, checkOut, checkIn];
  let excludeClause = '';
  if (excludeBookingId !== undefined) {
    excludeClause = 'AND id != ?';
    params.push(excludeBookingId);
  }

  const overlapping = db
    .prepare(
      `SELECT check_in_date, check_out_date, rooms_requested
       FROM dormitel_bookings
       WHERE room_id = ?
         AND status IN ('pending', 'confirmed', 'checked_in')
         AND check_in_date < ?
         AND check_out_date > ?
         ${excludeClause}`
    )
    .all(...params) as Array<{
    check_in_date: string;
    check_out_date: string;
    rooms_requested: number;
  }>;

  if (overlapping.length === 0) return 0;

  const parsedBookings = overlapping
    .map((b) => ({
      inMs: parseIsoDateUtcMs(b.check_in_date),
      outMs: parseIsoDateUtcMs(b.check_out_date),
      units: Math.max(0, Number(b.rooms_requested || 0)),
    }))
    .filter((b): b is { inMs: number; outMs: number; units: number } => b.inMs !== null && b.outMs !== null && b.units > 0);

  const DAY_MS = 24 * 60 * 60 * 1000;
  let peakReserved = 0;
  for (let nightMs = startMs; nightMs < endMs; nightMs += DAY_MS) {
    let nightUnits = 0;
    for (const b of parsedBookings) {
      if (b.inMs <= nightMs && nightMs < b.outMs) {
        nightUnits += b.units;
      }
    }
    if (nightUnits > peakReserved) {
      peakReserved = nightUnits;
    }
  }
  return peakReserved;
}

function parseAmenities(raw: string): string[] {
  try {
    const arr = JSON.parse(raw);
    return Array.isArray(arr) ? arr.map((x) => String(x)).filter(Boolean) : [];
  } catch {
    return [];
  }
}

function formatRoomPublic(
  room: DormitelRoomRow,
  reservedUnits?: number
) {
  const availableUnits =
    reservedUnits !== undefined ? Math.max(0, room.total_units - reservedUnits) : room.total_units;
  return {
    id: room.id,
    slug: room.slug,
    name: room.name,
    roomCategory: room.room_category,
    description: room.description,
    maxGuests: room.max_guests,
    totalUnits: room.total_units,
    availableUnits,
    memberRatePhp: room.member_rate_php,
    guestRatePhp: room.guest_rate_php,
    amenities: parseAmenities(room.amenities_json),
    isActive: Boolean(room.is_active),
    sortOrder: room.sort_order,
  };
}

function formatBookingPublic(b: DormitelBookingRow) {
  return {
    id: b.id,
    bookingCode: b.booking_code,
    roomId: b.room_id,
    roomName: b.room_name || '',
    roomCategory: b.room_category || '',
    guestType: b.guest_type,
    guestName: b.guest_name,
    mobileNumber: b.mobile_number,
    email: b.email,
    schoolOrOrganization: b.school_or_organization,
    checkInDate: b.check_in_date,
    checkOutDate: b.check_out_date,
    nights: b.nights,
    roomsRequested: b.rooms_requested,
    guestsCount: b.guests_count,
    ratePerNightPhp: b.rate_per_night_php,
    estimatedTotalPhp: b.estimated_total_php,
    purposeOfStay: b.purpose_of_stay,
    specialRequests: b.special_requests,
    status: b.status,
    paymentStatus: b.payment_status || 'unpaid',
    officialReceiptNumber: b.official_receipt_number || '',
    assignedRoomNumber: b.assigned_room_number,
    staffRemarks: b.staff_remarks,
    createdAt: b.created_at,
    updatedAt: b.updated_at,
  };
}

/**
 * Privacy-minimized public tracker payload (QA-C-006):
 * Masks guest name and mobile number, omits email, organization, special requests,
 * and internal notes to prevent PII disclosure on unauthenticated lookups.
 */
function formatBookingTrackerSafe(b: DormitelBookingRow) {
  return {
    bookingCode: b.booking_code,
    roomId: b.room_id,
    roomName: b.room_name || '',
    roomCategory: b.room_category || '',
    guestType: b.guest_type,
    guestName: maskPersonName(b.guest_name),
    mobileNumber: maskMobileNumber(b.mobile_number),
    checkInDate: b.check_in_date,
    checkOutDate: b.check_out_date,
    nights: b.nights,
    roomsRequested: b.rooms_requested,
    guestsCount: b.guests_count,
    ratePerNightPhp: b.rate_per_night_php,
    estimatedTotalPhp: b.estimated_total_php,
    status: b.status,
    paymentStatus: b.payment_status || 'unpaid',
    officialReceiptNumber: b.official_receipt_number || '',
    assignedRoomNumber: b.assigned_room_number,
    staffRemarks: b.staff_remarks,
    createdAt: b.created_at,
    updatedAt: b.updated_at,
  };
}

function formatBookingStaff(b: DormitelBookingRow) {
  return {
    ...formatBookingPublic(b),
    memberId: b.member_id,
    internalNotes: b.internal_notes,
    assignedUserId: b.assigned_user_id,
    assignedStaffName: b.assigned_staff_name || null,
  };
}

function tryResolveOptionalMember(
  db: AppDb,
  req: Request
): {
  id: number;
  fullName: string;
  mobileNumber: string;
  email: string;
  branchOrOffice: string;
  occupationOrAgency: string;
  accountStatus: MemberAccountStatus;
} | null {
  const extracted = extractAuthToken(req, MEMBER_SESSION_COOKIE);
  if (!extracted) return null;
  if (extracted.source === 'cookie' && !verifyCookieCsrf(req)) return null;

  const tokenHash = hashToken(extracted.token);
  const row = db
    .prepare(
      `SELECT s.expires_at, s.revoked_at,
              m.id, m.full_name, m.mobile_number, m.email, m.branch_or_office, m.occupation_or_agency, m.account_status
       FROM member_sessions s
       JOIN member_accounts m ON m.id = s.member_id
       WHERE s.token_hash = ?`
    )
    .get(tokenHash) as
    | {
        expires_at: string;
        revoked_at: string | null;
        id: number;
        full_name: string;
        mobile_number: string;
        email: string | null;
        branch_or_office: string;
        occupation_or_agency: string;
        account_status: MemberAccountStatus;
      }
    | undefined;

  if (!row || row.revoked_at || new Date(row.expires_at).getTime() <= Date.now()) {
    return null;
  }
  if (row.account_status === 'suspended' || row.account_status === 'restricted') {
    return null;
  }

  return {
    id: row.id,
    fullName: row.full_name,
    mobileNumber: row.mobile_number,
    email: row.email || '',
    branchOrOffice: row.branch_or_office || '',
    occupationOrAgency: row.occupation_or_agency || '',
    accountStatus: row.account_status,
  };
}

function canManageDormitel(_db: AppDb, user: AuthenticatedUser): boolean {
  return checkCanManageDormitel(user);
}

function getDormitelStaffTargetIds(db: AppDb): number[] {
  const targets = db
    .prepare(
      `SELECT DISTINCT u.id
       FROM users u
       JOIN roles r ON r.id = u.role_id
       LEFT JOIN departments d ON d.id = u.primary_department_id
       LEFT JOIN role_permissions rp ON rp.role_id = u.role_id
       LEFT JOIN permissions p ON p.id = rp.permission_id
       WHERE u.status = 'active'
         AND r.code != 'auditor'
         AND (
           d.code IN ('MNT', 'SAT')
           OR (p.code = 'dormitel.manage' AND (r.code != 'dept_head' OR d.code IN ('MNT', 'SAT')))
           OR p.code IN ('portal.admin', 'admin.system')
         )
       LIMIT 40`
    )
    .all() as Array<{ id: number }>;
  return targets.map((t) => t.id);
}

function notifyDormitelStaff(
  db: AppDb,
  title: string,
  body: string,
  wsEvent?: Record<string, unknown>
): void {
  const targetIds = getDormitelStaffTargetIds(db);

  for (const userId of targetIds) {
    createNotification(db, {
      userId,
      title,
      body,
      category: 'dormitel',
      linkPath: '/dormitel-bookings',
    });
  }

  if (wsEvent && targetIds.length > 0) {
    emitToStaffUsers(targetIds, wsEvent);
  }
}

export function createDormitelRouter(db: AppDb, config: AppConfig): Router {
  const router = Router();
  const isTest = config.nodeEnv === 'test';
  const publicBookingLimiter = createRateLimiter(10 * 60_000, isTest ? 200 : 12);
  const publicTrackLimiter = createRateLimiter(5 * 60_000, isTest ? 200 : 20);

  /* ======================================================================== */
  /* PUBLIC & MEMBER DORMITEL CATALOG / AVAILABILITY                          */
  /* ======================================================================== */

  router.get(
    '/rooms',
    asyncHandler((req, res) => {
      const checkIn = String(req.query.checkIn || '').trim();
      const checkOut = String(req.query.checkOut || '').trim();

      let validRange = false;
      let nights: number | null = null;
      if (checkIn && checkOut) {
        nights = computeNights(checkIn, checkOut);
        if (nights === null) {
          res.status(400).json({
            error: `Check-out date must be after check-in date (maximum ${DORMITEL_POLICY.maxNightsPerBooking} nights).`,
            code: 'INVALID_DATE_RANGE',
          });
          return;
        }
        validRange = true;
      }

      const rooms = db
        .prepare(
          `SELECT * FROM dormitel_rooms
           WHERE is_active = 1
           ORDER BY sort_order ASC, id ASC`
        )
        .all() as unknown as DormitelRoomRow[];

      const formatted = rooms.map((r) => {
        const reserved = validRange ? getReservedUnitsForRange(db, r.id, checkIn, checkOut) : undefined;
        return formatRoomPublic(r, reserved);
      });

      res.json({
        rooms: formatted,
        policy: DORMITEL_POLICY,
        query: validRange ? { checkIn, checkOut, nights } : null,
      });
    })
  );

  /* ======================================================================== */
  /* CREATE DORMITEL RESERVATION (PUBLIC GUEST OR AUTHENTICATED MEMBER)       */
  /* ======================================================================== */

  router.post(
    '/bookings',
    publicBookingLimiter,
    asyncHandler((req, res) => {
      const authMember = tryResolveOptionalMember(db, req);

      const schema = z.object({
        roomId: z.coerce.number().int().positive(),
        checkInDate: z.string().trim().regex(ISO_DATE_RE, 'Select a valid check-in date (YYYY-MM-DD).'),
        checkOutDate: z.string().trim().regex(ISO_DATE_RE, 'Select a valid check-out date (YYYY-MM-DD).'),
        roomsRequested: z.coerce.number().int().min(1).max(5).default(1),
        guestsCount: z.coerce.number().int().min(1).max(30).default(1),
        guestName: z.string().trim().min(3, 'Enter guest full name.').max(160),
        mobileNumber: z.string().trim().min(10, 'Enter a valid mobile number.').max(25),
        email: z.string().trim().max(160).optional().default(''),
        schoolOrOrganization: z.string().trim().max(200).optional().default(''),
        purposeOfStay: z.string().trim().min(2).max(160).optional().default('DepEd Seminar / Training'),
        specialRequests: z.string().trim().max(1000).optional().default(''),
        privacyConsent: z.union([z.boolean(), z.string()]).transform((v) => v === true || v === 'true' || v === '1'),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid reservation details.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      const d = parsed.data;
      if (!d.privacyConsent) {
        res.status(400).json({
          error: 'Data Privacy consent (RA 10173) is required to submit a Dormitel reservation.',
          code: 'CONSENT_REQUIRED',
        });
        return;
      }
      const consentIp = extractClientIp(req);
      const consentUa = String(req.headers['user-agent'] || '').slice(0, 250);
      const today = todayManilaIsoDate();
      if (d.checkInDate < today) {
        res.status(400).json({
          error: 'Check-in date cannot be in the past.',
          code: 'PAST_CHECK_IN_DATE',
        });
        return;
      }

      const nights = computeNights(d.checkInDate, d.checkOutDate);
      if (nights === null) {
        res.status(400).json({
          error: `Check-out date must be after check-in date (up to ${DORMITEL_POLICY.maxNightsPerBooking} nights).`,
          code: 'INVALID_DATE_RANGE',
        });
        return;
      }

      const room = db
        .prepare('SELECT * FROM dormitel_rooms WHERE id = ? AND is_active = 1')
        .get(d.roomId) as DormitelRoomRow | undefined;
      if (!room) {
        res.status(404).json({ error: 'Selected Dormitel room type is unavailable.', code: 'ROOM_NOT_FOUND' });
        return;
      }

      const maxAllowedGuests = room.max_guests * d.roomsRequested;
      if (d.guestsCount > maxAllowedGuests) {
        res.status(400).json({
          error: `${room.name} accommodates up to ${room.max_guests} guests per room (${maxAllowedGuests} max for ${d.roomsRequested} room${d.roomsRequested > 1 ? 's' : ''}).`,
          code: 'GUEST_CAPACITY_EXCEEDED',
        });
        return;
      }

      const isVerifiedMember = authMember?.accountStatus === 'verified_member';
      const guestType: DormitelBookingRow['guest_type'] = isVerifiedMember
        ? 'verified_member'
        : authMember
          ? 'member_portal'
          : 'public_guest';
      const ratePerNight = isVerifiedMember ? room.member_rate_php : room.guest_rate_php;
      const estimatedTotal = Math.round(ratePerNight * nights * d.roomsRequested * 100) / 100;

      const result = withTransaction(db, () => {
        const reserved = getReservedUnitsForRange(db, room.id, d.checkInDate, d.checkOutDate);
        const available = Math.max(0, room.total_units - reserved);
        if (d.roomsRequested > available) {
          return {
            ok: false as const,
            available,
          };
        }

        const bookingCode = generateSequentialCode(db, 'DRM', 'dormitel_bookings', 'booking_code');
        const ins = db
          .prepare(
            `INSERT INTO dormitel_bookings
             (booking_code, room_id, member_id, guest_type, guest_name, mobile_number, email,
              school_or_organization, check_in_date, check_out_date, nights, rooms_requested,
              guests_count, rate_per_night_php, estimated_total_php, purpose_of_stay, special_requests, status,
              privacy_accepted_at, privacy_notice_version, privacy_consent_ip, privacy_consent_user_agent)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', datetime('now'), 'RA10173-v1.0', ?, ?)`
          )
          .run(
            bookingCode,
            room.id,
            authMember?.id ?? null,
            guestType,
            d.guestName,
            d.mobileNumber,
            d.email,
            d.schoolOrOrganization,
            d.checkInDate,
            d.checkOutDate,
            nights,
            d.roomsRequested,
            d.guestsCount,
            ratePerNight,
            estimatedTotal,
            d.purposeOfStay,
            d.specialRequests,
            consentIp,
            consentUa
          );

        const bookingId = Number(ins.lastInsertRowid);
        db.prepare(
          `INSERT INTO dormitel_booking_history
           (booking_id, visibility, actor_type, actor_name, action, from_status, to_status, notes)
           VALUES (?, 'public', ?, ?, 'booking_submitted', '', 'pending', ?)`
        ).run(
          bookingId,
          authMember ? 'member' : 'guest',
          d.guestName,
          `Requested ${d.roomsRequested} × ${room.name} (${d.checkInDate} to ${d.checkOutDate}, ${nights} night${nights > 1 ? 's' : ''}).`
        );

        const created = db
          .prepare(
            `SELECT b.*, r.name as room_name, r.room_category
             FROM dormitel_bookings b
             JOIN dormitel_rooms r ON r.id = b.room_id
             WHERE b.id = ?`
          )
          .get(bookingId) as unknown as DormitelBookingRow;

        return { ok: true as const, booking: created };
      });

      if (!result.ok) {
        res.status(409).json({
          error:
            result.available === 0
              ? `All units of ${room.name} are already reserved for ${d.checkInDate} to ${d.checkOutDate}. Please choose different dates or another room type.`
              : `Only ${result.available} unit${result.available > 1 ? 's' : ''} of ${room.name} remain available for the selected dates.`,
          code: 'ROOM_UNAVAILABLE',
          availableUnits: result.available,
        });
        return;
      }

      notifyDormitelStaff(
        db,
        `New Dormitel Booking (${result.booking.booking_code})`,
        `${d.guestName} requested ${d.roomsRequested} × ${room.name} for ${d.checkInDate} to ${d.checkOutDate}.`,
        {
          type: 'dormitel:updated',
          action: 'created',
          bookingId: result.booking.id,
          bookingCode: result.booking.booking_code,
          status: result.booking.status,
        }
      );

      if (authMember) {
        createMemberNotification(db, {
          memberId: authMember.id,
          title: `Dormitel Request Received (${result.booking.booking_code})`,
          body: `Your booking for ${room.name} (${d.checkInDate} – ${d.checkOutDate}) is pending Dormitel Desk confirmation.`,
          category: 'dormitel',
          linkPath: '/portal/dormitel?tab=my-bookings',
        });
        emitToMember(authMember.id, {
          type: 'dormitel:updated',
          action: 'created',
          bookingId: result.booking.id,
          bookingCode: result.booking.booking_code,
          status: result.booking.status,
        });
      }

      recordAuditLog(db, {
        actorEmail: d.email || d.mobileNumber,
        action: 'DORMITEL_BOOKING_CREATED',
        entityType: 'dormitel_booking',
        entityId: result.booking.id,
        details: {
          bookingCode: result.booking.booking_code,
          roomId: room.id,
          checkInDate: d.checkInDate,
          checkOutDate: d.checkOutDate,
          guestType,
          estimatedTotal,
        },
        ipAddress: extractClientIp(req),
      });

      void dispatchTransactionalNotice(db, {
        memberId: authMember?.id ?? null,
        mobileNumber: d.mobileNumber,
        email: d.email || null,
        eventType: 'dormitel_booking_created',
        entityType: 'dormitel_booking',
        entityId: result.booking.id,
        smsText: `QPSTEMPC Dormitel: Booking ${result.booking.booking_code} received for ${d.roomsRequested}x ${room.name} (${d.checkInDate} to ${d.checkOutDate}). Est. total PHP ${estimatedTotal.toLocaleString('en-PH')}. Status: Pending confirmation. Desk: ${DORMITEL_POLICY.dormitelMobile}.`,
        emailSubject: `QPSTEMPC Dormitel Reservation Received (${result.booking.booking_code})`,
        emailBody: `Dear ${d.guestName},\n\nWe received your QPSTEMPC Dormitel reservation request.\n\nReference Code: ${result.booking.booking_code}\nRoom Type: ${room.name} (${d.roomsRequested} room${d.roomsRequested > 1 ? 's' : ''}, ${d.guestsCount} guest${d.guestsCount > 1 ? 's' : ''})\nCheck-In: ${d.checkInDate} (${DORMITEL_POLICY.checkInTime})\nCheck-Out: ${d.checkOutDate} (${DORMITEL_POLICY.checkOutTime})\nNights: ${nights}\nEstimated Total: PHP ${estimatedTotal.toLocaleString('en-PH', { minimumFractionDigits: 2 })}\nStatus: Pending Dormitel Desk confirmation\n\nTrack your booking anytime at QPSTEMPC LINK Dormitel using your Reference Code and surname or mobile last 4 digits.\nDormitel Desk: ${DORMITEL_POLICY.dormitelMobile}\n${DORMITEL_POLICY.address}`,
      });

      res.status(201).json({
        booking: formatBookingPublic(result.booking),
      });
    })
  );

  /* ======================================================================== */
  /* PUBLIC ANTI-ENUMERATION RESERVATION TRACKER                              */
  /* ======================================================================== */

  router.post(
    '/bookings/track',
    publicTrackLimiter,
    asyncHandler((req, res) => {
      const schema = z.object({
        bookingCode: z.string().trim().min(5).max(40),
        verification: z.string().trim().min(2).max(100),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Enter your Booking Reference Code and either your surname or the last 4 digits of your mobile number.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      const code = parsed.data.bookingCode.toUpperCase();
      const verify = parsed.data.verification.trim().toLowerCase();
      const digitsOnly = verify.replace(/\D/g, '');
      const lockKey = `${extractClientIp(req)}:${code}`;

      if (isDormitelTrackLocked(lockKey)) {
        res.status(429).json({
          error: 'Too many failed verification attempts for this reservation code. Please try again later.',
          code: 'RATE_LIMITED',
        });
        return;
      }

      const booking = db
        .prepare(
          `SELECT b.*, r.name as room_name, r.room_category
           FROM dormitel_bookings b
           JOIN dormitel_rooms r ON r.id = b.room_id
           WHERE UPPER(b.booking_code) = ?`
        )
        .get(code) as DormitelBookingRow | undefined;

      if (!booking) {
        recordDormitelTrackFailure(lockKey);
        res.status(404).json({
          error: 'No matching Dormitel reservation found. Check your Reference Code and verification details.',
          code: 'NOT_FOUND',
        });
        return;
      }

      const mobileDigits = booking.mobile_number.replace(/\D/g, '');
      // Strong exact verification only — never allow 2-3 char partial substring matching (QA-C-006)
      const fullMobileMatches =
        digitsOnly.length >= 10 &&
        mobileDigits.length >= 10 &&
        mobileDigits.slice(-10) === digitsOnly.slice(-10);
      const exactLast4Matches =
        /^\d{4}$/.test(verify) && mobileDigits.length >= 4 && mobileDigits.endsWith(verify);
      const exactEmailMatches =
        Boolean(booking.email) && verify.includes('@') && booking.email.trim().toLowerCase() === verify;
      const nameTokens = booking.guest_name.trim().toLowerCase().split(/\s+/).filter(Boolean);
      const surname = nameTokens.length > 0 ? nameTokens[nameTokens.length - 1] : '';
      const exactSurnameMatches =
        surname.length >= 4 && verify === surname;

      if (!fullMobileMatches && !exactLast4Matches && !exactEmailMatches && !exactSurnameMatches) {
        recordDormitelTrackFailure(lockKey);
        res.status(404).json({
          error: 'No matching Dormitel reservation found. Check your Reference Code and verification details.',
          code: 'NOT_FOUND',
        });
        return;
      }

      clearDormitelTrackFailure(lockKey);

      // Strictly public timeline only — internal staff notes NEVER exposed
      const history = db
        .prepare(
          `SELECT id, actor_type, action, from_status, to_status, notes, created_at
           FROM dormitel_booking_history
           WHERE booking_id = ? AND visibility = 'public'
           ORDER BY id ASC`
        )
        .all(booking.id);

      res.json({
        booking: formatBookingTrackerSafe(booking),
        history,
      });
    })
  );

  /* ======================================================================== */
  /* AUTHENTICATED MEMBER'S OWN DORMITEL BOOKINGS                             */
  /* ======================================================================== */

  router.get(
    '/me/bookings',
    requireMemberAuth(db),
    asyncHandler((req, res) => {
      const rows = db
        .prepare(
          `SELECT b.*, r.name as room_name, r.room_category
           FROM dormitel_bookings b
           JOIN dormitel_rooms r ON r.id = b.room_id
           WHERE b.member_id = ?
           ORDER BY b.created_at DESC, b.id DESC`
        )
        .all(req.member!.id) as unknown as DormitelBookingRow[];

      const bookings = rows.map((b) => {
        const history = db
          .prepare(
            `SELECT id, actor_type, actor_name, action, from_status, to_status, notes, created_at
             FROM dormitel_booking_history
             WHERE booking_id = ? AND visibility = 'public'
             ORDER BY id ASC`
          )
          .all(b.id);
        return {
          ...formatBookingPublic(b),
          history,
        };
      });

      res.json({ bookings });
    })
  );

  router.post(
    '/me/bookings/:id/cancel',
    requireMemberAuth(db),
    asyncHandler((req, res) => {
      const bookingId = Number(req.params.id);
      if (!Number.isInteger(bookingId) || bookingId <= 0) {
        res.status(400).json({ error: 'Invalid booking ID.', code: 'VALIDATION_ERROR' });
        return;
      }
      const reason = String(req.body?.reason || '').trim().slice(0, 400) || 'Cancelled by member';

      const booking = db
        .prepare(
          `SELECT b.*, r.name as room_name, r.room_category
           FROM dormitel_bookings b
           JOIN dormitel_rooms r ON r.id = b.room_id
           WHERE b.id = ? AND b.member_id = ?`
        )
        .get(bookingId, req.member!.id) as DormitelBookingRow | undefined;

      if (!booking) {
        res.status(404).json({ error: 'Dormitel reservation not found.', code: 'NOT_FOUND' });
        return;
      }

      if (!['pending', 'confirmed'].includes(booking.status)) {
        res.status(409).json({
          error: `Reservations with status "${booking.status}" cannot be cancelled self-service. Please contact the Dormitel Desk.`,
          code: 'CANNOT_CANCEL',
        });
        return;
      }

      withTransaction(db, () => {
        db.prepare(
          `UPDATE dormitel_bookings
           SET status = 'cancelled', updated_at = datetime('now')
           WHERE id = ?`
        ).run(bookingId);

        db.prepare(
          `INSERT INTO dormitel_booking_history
           (booking_id, visibility, actor_type, actor_name, action, from_status, to_status, notes)
           VALUES (?, 'public', 'member', ?, 'booking_cancelled', ?, 'cancelled', ?)`
        ).run(bookingId, req.member!.fullName, booking.status, reason);
      });

      notifyDormitelStaff(
        db,
        `Dormitel Booking Cancelled (${booking.booking_code})`,
        `${req.member!.fullName} cancelled their reservation for ${booking.room_name} (${booking.check_in_date} – ${booking.check_out_date}).`,
        {
          type: 'dormitel:updated',
          action: 'cancelled',
          bookingId,
          bookingCode: booking.booking_code,
          status: 'cancelled',
        }
      );
      emitToMember(req.member!.id, {
        type: 'dormitel:updated',
        action: 'cancelled',
        bookingId,
        bookingCode: booking.booking_code,
        status: 'cancelled',
      });

      void dispatchTransactionalNotice(db, {
        memberId: req.member!.id,
        mobileNumber: booking.mobile_number,
        email: booking.email || null,
        eventType: 'dormitel_booking_cancelled',
        entityType: 'dormitel_booking',
        entityId: bookingId,
        smsText: `QPSTEMPC Dormitel: Your reservation ${booking.booking_code} (${booking.check_in_date} to ${booking.check_out_date}) has been cancelled. Desk: ${DORMITEL_POLICY.dormitelMobile}.`,
        emailSubject: `QPSTEMPC Dormitel Reservation Cancelled (${booking.booking_code})`,
        emailBody: `Dear ${booking.guest_name},\n\nYour QPSTEMPC Dormitel reservation ${booking.booking_code} for ${booking.room_name} (${booking.check_in_date} to ${booking.check_out_date}) has been cancelled as requested.\n\nIf you need to rebook, visit QPSTEMPC LINK Dormitel or call ${DORMITEL_POLICY.dormitelMobile}.`,
      });

      res.json({ status: 'cancelled', bookingCode: booking.booking_code });
    })
  );

  /* ======================================================================== */
  /* STAFF DORMITEL RESERVATIONS & INVENTORY DESK                             */
  /* ======================================================================== */

  router.get(
    '/staff/overview',
    requireAuth(db),
    asyncHandler((req, res) => {
      if (!canManageDormitel(db, req.user!)) {
        res.status(403).json({
          error: 'You do not have permission to access the Dormitel Reservations Desk.',
          code: 'FORBIDDEN',
        });
        return;
      }

      const statusFilter = String(req.query.status || '').trim();
      const search = String(req.query.q || '').trim().toLowerCase();

      const where: string[] = ['1 = 1'];
      const params: Array<string | number> = [];
      if (statusFilter && statusFilter !== 'all') {
        where.push('b.status = ?');
        params.push(statusFilter);
      }
      if (search) {
        where.push(
          `(LOWER(b.booking_code) LIKE ? OR LOWER(b.guest_name) LIKE ? OR LOWER(b.mobile_number) LIKE ? OR LOWER(b.school_or_organization) LIKE ? OR LOWER(r.name) LIKE ?)`
        );
        const like = `%${search}%`;
        params.push(like, like, like, like, like);
      }

      const bookings = db
        .prepare(
          `SELECT b.*, r.name as room_name, r.room_category, u.full_name as assigned_staff_name
           FROM dormitel_bookings b
           JOIN dormitel_rooms r ON r.id = b.room_id
           LEFT JOIN users u ON u.id = b.assigned_user_id
           WHERE ${where.join(' AND ')}
           ORDER BY
             CASE b.status
               WHEN 'pending' THEN 1
               WHEN 'confirmed' THEN 2
               WHEN 'checked_in' THEN 3
               ELSE 4
             END ASC,
             b.check_in_date ASC,
             b.id DESC`
        )
        .all(...params) as unknown as DormitelBookingRow[];

      const today = todayManilaIsoDate();
      const rooms = db
        .prepare('SELECT * FROM dormitel_rooms ORDER BY sort_order ASC, id ASC')
        .all() as unknown as DormitelRoomRow[];

      const roomsWithToday = rooms.map((r) => {
        // Active stays occupying a room tonight: check_in <= today < check_out
        const occupiedRow = db
          .prepare(
            `SELECT COALESCE(SUM(rooms_requested), 0) as occ
             FROM dormitel_bookings
             WHERE room_id = ?
               AND status IN ('confirmed', 'checked_in')
               AND check_in_date <= ?
               AND check_out_date > ?`
          )
          .get(r.id, today, today) as { occ: number };
        const occupiedTonight = Number(occupiedRow?.occ || 0);
        return {
          ...formatRoomPublic(r, occupiedTonight),
          occupiedTonight,
        };
      });

      const counts = db
        .prepare(
          `SELECT
             SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) as pendingCount,
             SUM(CASE WHEN status = 'confirmed' AND check_out_date >= ? THEN 1 ELSE 0 END) as confirmedCount,
             SUM(CASE WHEN status = 'checked_in' THEN 1 ELSE 0 END) as checkedInCount,
             SUM(CASE WHEN status IN ('confirmed', 'checked_in', 'checked_out') THEN estimated_total_php ELSE 0 END) as projectedRevenuePhp
           FROM dormitel_bookings`
        )
        .get(today) as {
        pendingCount: number | null;
        confirmedCount: number | null;
        checkedInCount: number | null;
        projectedRevenuePhp: number | null;
      };

      const totalActiveUnits = rooms
        .filter((r) => r.is_active === 1)
        .reduce((sum, r) => sum + r.total_units, 0);

      res.json({
        kpis: {
          pendingCount: Number(counts?.pendingCount || 0),
          confirmedCount: Number(counts?.confirmedCount || 0),
          checkedInCount: Number(counts?.checkedInCount || 0),
          totalActiveUnits,
          projectedRevenuePhp: Number(counts?.projectedRevenuePhp || 0),
        },
        rooms: roomsWithToday,
        bookings: bookings.map(formatBookingStaff),
        policy: DORMITEL_POLICY,
      });
    })
  );

  router.get(
    '/staff/bookings/:id',
    requireAuth(db),
    asyncHandler((req, res) => {
      if (!canManageDormitel(db, req.user!)) {
        res.status(403).json({ error: 'Forbidden', code: 'FORBIDDEN' });
        return;
      }
      const id = Number(req.params.id);
      const booking = db
        .prepare(
          `SELECT b.*, r.name as room_name, r.room_category, u.full_name as assigned_staff_name
           FROM dormitel_bookings b
           JOIN dormitel_rooms r ON r.id = b.room_id
           LEFT JOIN users u ON u.id = b.assigned_user_id
           WHERE b.id = ?`
        )
        .get(id) as DormitelBookingRow | undefined;

      if (!booking) {
        res.status(404).json({ error: 'Reservation not found.', code: 'NOT_FOUND' });
        return;
      }

      const history = db
        .prepare(
          `SELECT id, visibility, actor_type, actor_name, action, from_status, to_status, notes, created_at
           FROM dormitel_booking_history
           WHERE booking_id = ?
           ORDER BY id ASC`
        )
        .all(id);

      res.json({
        booking: formatBookingStaff(booking),
        history,
      });
    })
  );

  router.patch(
    '/staff/bookings/:id',
    requireAuth(db),
    asyncHandler((req, res) => {
      if (!canManageDormitel(db, req.user!)) {
        res.status(403).json({ error: 'You do not have permission to update Dormitel reservations.', code: 'FORBIDDEN' });
        return;
      }

      const bookingId = Number(req.params.id);
      const schema = z.object({
        status: z.enum(['pending', 'confirmed', 'checked_in', 'checked_out', 'cancelled', 'declined']).optional(),
        paymentStatus: z.enum(['unpaid', 'deposit_paid', 'paid', 'refunded']).optional(),
        officialReceiptNumber: z.string().trim().max(60).optional(),
        assignedRoomNumber: z.string().trim().max(40).optional(),
        staffRemarks: z.string().trim().max(1000).optional(),
        internalNotes: z.string().trim().max(2000).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid update.', code: 'VALIDATION_ERROR' });
        return;
      }

      const existing = db
        .prepare(
          `SELECT b.*, r.name as room_name, r.room_category, r.total_units
           FROM dormitel_bookings b
           JOIN dormitel_rooms r ON r.id = b.room_id
           WHERE b.id = ?`
        )
        .get(bookingId) as (DormitelBookingRow & { total_units: number }) | undefined;

      if (!existing) {
        res.status(404).json({ error: 'Reservation not found.', code: 'NOT_FOUND' });
        return;
      }

      const nextStatus = parsed.data.status ?? existing.status;
      const VALID_BOOKING_TRANSITIONS: Record<string, string[]> = {
        pending: ['confirmed', 'declined', 'cancelled'],
        confirmed: ['checked_in', 'cancelled'],
        checked_in: ['checked_out'],
        checked_out: [],
        cancelled: [],
        declined: [],
      };
      if (nextStatus !== existing.status) {
        const allowedNext = VALID_BOOKING_TRANSITIONS[existing.status] || [];
        if (!allowedNext.includes(nextStatus)) {
          res.status(409).json({
            error: `Invalid Dormitel booking transition from "${existing.status}" to "${nextStatus}".`,
            code: 'INVALID_STATUS_TRANSITION',
          });
          return;
        }
      }
      const nextPaymentStatus = parsed.data.paymentStatus ?? (existing.payment_status || 'unpaid');
      const nextOrNo =
        parsed.data.officialReceiptNumber !== undefined
          ? parsed.data.officialReceiptNumber
          : existing.official_receipt_number || '';
      const nextRoomNo =
        parsed.data.assignedRoomNumber !== undefined
          ? parsed.data.assignedRoomNumber
          : existing.assigned_room_number;
      const nextRemarks =
        parsed.data.staffRemarks !== undefined ? parsed.data.staffRemarks : existing.staff_remarks;
      const nextInternal =
        parsed.data.internalNotes !== undefined ? parsed.data.internalNotes : existing.internal_notes;

      const activatingStatuses = new Set(['pending', 'confirmed', 'checked_in']);

      const txOutcome = withTransaction(db, () => {
        if (activatingStatuses.has(nextStatus)) {
          const reservedOthers = getReservedUnitsForRange(
            db,
            existing.room_id,
            existing.check_in_date,
            existing.check_out_date,
            existing.id
          );
          if (reservedOthers + existing.rooms_requested > existing.total_units) {
            return { ok: false as const, available: Math.max(0, existing.total_units - reservedOthers) };
          }
        }

        db.prepare(
          `UPDATE dormitel_bookings
           SET status = ?,
               payment_status = ?,
               official_receipt_number = ?,
               assigned_room_number = ?,
               staff_remarks = ?,
               internal_notes = ?,
               assigned_user_id = ?,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          nextStatus,
          nextPaymentStatus,
          nextOrNo,
          nextRoomNo,
          nextRemarks,
          nextInternal,
          req.user!.id,
          bookingId
        );

        const publicChanged =
          nextStatus !== existing.status ||
          nextPaymentStatus !== (existing.payment_status || 'unpaid') ||
          nextOrNo !== (existing.official_receipt_number || '') ||
          (parsed.data.staffRemarks !== undefined && nextRemarks !== existing.staff_remarks) ||
          (parsed.data.assignedRoomNumber !== undefined && nextRoomNo !== existing.assigned_room_number);

        if (publicChanged) {
          const summaryParts: string[] = [];
          if (nextStatus !== existing.status) summaryParts.push(`Status updated to ${nextStatus.replace(/_/g, ' ')}`);
          if (nextRoomNo && nextRoomNo !== existing.assigned_room_number) summaryParts.push(`Assigned ${nextRoomNo}`);
          if (nextPaymentStatus !== (existing.payment_status || 'unpaid')) {
            summaryParts.push(`Payment marked ${nextPaymentStatus.replace(/_/g, ' ')}`);
          }
          if (nextOrNo && nextOrNo !== (existing.official_receipt_number || '')) {
            summaryParts.push(`OR #${nextOrNo}`);
          }
          if (nextRemarks && nextRemarks !== existing.staff_remarks) summaryParts.push(nextRemarks);
          db.prepare(
            `INSERT INTO dormitel_booking_history
             (booking_id, visibility, actor_type, actor_name, action, from_status, to_status, notes)
             VALUES (?, 'public', 'staff', ?, 'status_updated', ?, ?, ?)`
          ).run(
            bookingId,
            req.user!.fullName,
            existing.status,
            nextStatus,
            summaryParts.join(' · ') || 'Reservation updated by Dormitel Desk'
          );
        }

        if (parsed.data.internalNotes !== undefined && parsed.data.internalNotes !== existing.internal_notes) {
          db.prepare(
            `INSERT INTO dormitel_booking_history
             (booking_id, visibility, actor_type, actor_name, action, from_status, to_status, notes)
             VALUES (?, 'internal', 'staff', ?, 'internal_note_updated', ?, ?, ?)`
          ).run(bookingId, req.user!.fullName, existing.status, nextStatus, nextInternal);
        }

        const updated = db
          .prepare(
            `SELECT b.*, r.name as room_name, r.room_category, u.full_name as assigned_staff_name
             FROM dormitel_bookings b
             JOIN dormitel_rooms r ON r.id = b.room_id
             LEFT JOIN users u ON u.id = b.assigned_user_id
             WHERE b.id = ?`
          )
          .get(bookingId) as unknown as DormitelBookingRow;

        return { ok: true as const, booking: updated };
      });

      if (!txOutcome.ok) {
        res.status(409).json({
          error: `Cannot mark reservation as ${nextStatus}: only ${txOutcome.available} unit(s) available for those dates.`,
          code: 'ROOM_OVERBOOKING_BLOCKED',
        });
        return;
      }

      const staffIds = getDormitelStaffTargetIds(db);
      if (staffIds.length > 0) {
        emitToStaffUsers(staffIds, {
          type: 'dormitel:updated',
          action: 'updated',
          bookingId,
          bookingCode: existing.booking_code,
          status: nextStatus,
        });
      }

      if (existing.member_id) {
        if (nextStatus !== existing.status || nextPaymentStatus !== (existing.payment_status || 'unpaid')) {
          createMemberNotification(db, {
            memberId: existing.member_id,
            title: `Dormitel Reservation ${nextStatus.replace(/_/g, ' ')} (${existing.booking_code})`,
            body: `${existing.room_name} (${existing.check_in_date} – ${existing.check_out_date})${nextRoomNo ? ` · ${nextRoomNo}` : ''}.${nextRemarks ? ` ${nextRemarks}` : ''}`,
            category: 'dormitel',
            linkPath: '/portal/dormitel?tab=my-bookings',
          });
        }
        emitToMember(existing.member_id, {
          type: 'dormitel:updated',
          action: 'updated',
          bookingId,
          bookingCode: existing.booking_code,
          status: nextStatus,
        });
      }

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'DORMITEL_BOOKING_UPDATED',
        entityType: 'dormitel_booking',
        entityId: bookingId,
        details: {
          bookingCode: existing.booking_code,
          fromStatus: existing.status,
          toStatus: nextStatus,
          paymentStatus: nextPaymentStatus,
          officialReceiptNumber: nextOrNo,
          assignedRoomNumber: nextRoomNo,
        },
        ipAddress: req.clientIp,
      });

      const shouldNotifyGuest =
        nextStatus !== existing.status ||
        nextPaymentStatus !== (existing.payment_status || 'unpaid') ||
        (nextOrNo && nextOrNo !== (existing.official_receipt_number || '')) ||
        (nextRoomNo && nextRoomNo !== existing.assigned_room_number);

      if (shouldNotifyGuest) {
        const niceStatus = nextStatus.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
        const roomBit = nextRoomNo ? ` Room: ${nextRoomNo}.` : '';
        const payBit =
          nextPaymentStatus !== 'unpaid'
            ? ` Payment: ${nextPaymentStatus.replace(/_/g, ' ')}${nextOrNo ? ` (OR #${nextOrNo})` : ''}.`
            : '';
        const remarkBit = nextRemarks ? ` Note: ${nextRemarks}` : '';
        void dispatchTransactionalNotice(db, {
          memberId: existing.member_id,
          mobileNumber: existing.mobile_number,
          email: existing.email || null,
          eventType: `dormitel_booking_${nextStatus}`,
          entityType: 'dormitel_booking',
          entityId: bookingId,
          smsText: `QPSTEMPC Dormitel (${existing.booking_code}): Status is now ${niceStatus} for ${existing.check_in_date}–${existing.check_out_date}.${roomBit}${payBit}${remarkBit}`.slice(0, 300),
          emailSubject: `QPSTEMPC Dormitel Update: ${niceStatus} (${existing.booking_code})`,
          emailBody: `Dear ${existing.guest_name},\n\nThere is an update on your QPSTEMPC Dormitel reservation.\n\nReference Code: ${existing.booking_code}\nRoom Type: ${existing.room_name}\nStay Dates: ${existing.check_in_date} to ${existing.check_out_date}\nStatus: ${niceStatus}${nextRoomNo ? `\nAssigned Room: ${nextRoomNo}` : ''}\nPayment Status: ${nextPaymentStatus.replace(/_/g, ' ')}${nextOrNo ? `\nOfficial Receipt #: ${nextOrNo}` : ''}${nextRemarks ? `\nDormitel Desk Note: ${nextRemarks}` : ''}\n\nDormitel Desk: ${DORMITEL_POLICY.dormitelMobile}\n${DORMITEL_POLICY.address}`,
        });
      }

      res.json({ booking: formatBookingStaff(txOutcome.booking) });
    })
  );

  /* ======================================================================== */
  /* STAFF WALK-IN / PHONE BOOKING CREATION                                   */
  /* ======================================================================== */

  router.post(
    '/staff/bookings',
    requireAuth(db),
    asyncHandler((req, res) => {
      if (!canManageDormitel(db, req.user!)) {
        res.status(403).json({
          error: 'You do not have permission to create walk-in Dormitel reservations.',
          code: 'FORBIDDEN',
        });
        return;
      }

      const schema = z.object({
        roomId: z.coerce.number().int().positive(),
        checkInDate: z.string().trim().regex(ISO_DATE_RE, 'Select a valid check-in date (YYYY-MM-DD).'),
        checkOutDate: z.string().trim().regex(ISO_DATE_RE, 'Select a valid check-out date (YYYY-MM-DD).'),
        roomsRequested: z.coerce.number().int().min(1).max(20).default(1),
        guestsCount: z.coerce.number().int().min(1).max(100).default(1),
        rateTier: z.enum(['member', 'guest']).default('guest'),
        memberId: z.coerce.number().int().positive().nullable().optional(),
        bookingChannel: z.enum(['walk_in', 'phone', 'email_referral']).default('walk_in'),
        guestName: z.string().trim().min(3, 'Enter guest full name.').max(160),
        mobileNumber: z.string().trim().min(7, 'Enter a valid contact number.').max(25),
        email: z.string().trim().max(160).optional().default(''),
        schoolOrOrganization: z.string().trim().max(200).optional().default(''),
        purposeOfStay: z.string().trim().min(2).max(160).optional().default('Walk-In / Front Desk Stay'),
        specialRequests: z.string().trim().max(1000).optional().default(''),
        initialStatus: z.enum(['pending', 'confirmed', 'checked_in']).default('confirmed'),
        paymentStatus: z.enum(['unpaid', 'deposit_paid', 'paid']).default('unpaid'),
        officialReceiptNumber: z.string().trim().max(60).optional().default(''),
        assignedRoomNumber: z.string().trim().max(40).optional().default(''),
        staffRemarks: z.string().trim().max(1000).optional().default(''),
        internalNotes: z.string().trim().max(2000).optional().default(''),
        sendNotification: z.boolean().optional().default(true),
      });

      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: parsed.error.issues[0]?.message || 'Invalid walk-in reservation details.',
          code: 'VALIDATION_ERROR',
        });
        return;
      }

      const d = parsed.data;
      const nights = computeNights(d.checkInDate, d.checkOutDate);
      if (nights === null) {
        res.status(400).json({
          error: `Check-out date must be after check-in date (up to ${DORMITEL_POLICY.maxNightsPerBooking} nights).`,
          code: 'INVALID_DATE_RANGE',
        });
        return;
      }

      const room = db
        .prepare('SELECT * FROM dormitel_rooms WHERE id = ?')
        .get(d.roomId) as DormitelRoomRow | undefined;
      if (!room) {
        res.status(404).json({ error: 'Selected Dormitel room type was not found.', code: 'ROOM_NOT_FOUND' });
        return;
      }

      const maxAllowedGuests = room.max_guests * d.roomsRequested;
      if (d.guestsCount > maxAllowedGuests) {
        res.status(400).json({
          error: `${room.name} accommodates up to ${room.max_guests} guests per room (${maxAllowedGuests} max for ${d.roomsRequested} room${d.roomsRequested > 1 ? 's' : ''}).`,
          code: 'GUEST_CAPACITY_EXCEEDED',
        });
        return;
      }

      const guestType: DormitelBookingRow['guest_type'] =
        d.rateTier === 'member' ? 'verified_member' : 'public_guest';
      const ratePerNight = d.rateTier === 'member' ? room.member_rate_php : room.guest_rate_php;
      const estimatedTotal = Math.round(ratePerNight * nights * d.roomsRequested * 100) / 100;
      const channelLabel =
        d.bookingChannel === 'walk_in'
          ? 'Walk-In'
          : d.bookingChannel === 'phone'
            ? 'Phone Reservation'
            : 'Desk Referral';

      let linkedMemberId: number | null = null;
      if (d.memberId) {
        const memRow = db.prepare('SELECT id FROM member_accounts WHERE id = ?').get(d.memberId) as
          | { id: number }
          | undefined;
        if (memRow) linkedMemberId = memRow.id;
      }

      const txOutcome = withTransaction(db, () => {
        const reserved = getReservedUnitsForRange(db, room.id, d.checkInDate, d.checkOutDate);
        const available = Math.max(0, room.total_units - reserved);
        if (d.roomsRequested > available) {
          return { ok: false as const, available };
        }

        const bookingCode = generateSequentialCode(db, 'DRM', 'dormitel_bookings', 'booking_code');
        const ins = db
          .prepare(
            `INSERT INTO dormitel_bookings
             (booking_code, room_id, member_id, guest_type, guest_name, mobile_number, email,
              school_or_organization, check_in_date, check_out_date, nights, rooms_requested,
              guests_count, rate_per_night_php, estimated_total_php, purpose_of_stay, special_requests,
              status, payment_status, official_receipt_number, assigned_room_number,
              staff_remarks, internal_notes, assigned_user_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            bookingCode,
            room.id,
            linkedMemberId,
            guestType,
            d.guestName,
            d.mobileNumber,
            d.email,
            d.schoolOrOrganization,
            d.checkInDate,
            d.checkOutDate,
            nights,
            d.roomsRequested,
            d.guestsCount,
            ratePerNight,
            estimatedTotal,
            d.purposeOfStay,
            d.specialRequests,
            d.initialStatus,
            d.paymentStatus,
            d.officialReceiptNumber,
            d.assignedRoomNumber,
            d.staffRemarks,
            d.internalNotes,
            req.user!.id
          );

        const bookingId = Number(ins.lastInsertRowid);
        const summaryParts = [
          `${channelLabel} booking recorded by Dormitel Desk for ${d.roomsRequested} × ${room.name} (${d.checkInDate} to ${d.checkOutDate}, ${nights}n).`,
        ];
        if (d.assignedRoomNumber) summaryParts.push(`Assigned ${d.assignedRoomNumber}.`);
        if (d.paymentStatus !== 'unpaid') {
          summaryParts.push(
            `Payment: ${d.paymentStatus.replace(/_/g, ' ')}${d.officialReceiptNumber ? ` (OR #${d.officialReceiptNumber})` : ''}.`
          );
        }

        db.prepare(
          `INSERT INTO dormitel_booking_history
           (booking_id, visibility, actor_type, actor_name, action, from_status, to_status, notes)
           VALUES (?, 'public', 'staff', ?, 'walkin_booking_created', '', ?, ?)`
        ).run(bookingId, req.user!.fullName, d.initialStatus, summaryParts.join(' '));

        if (d.internalNotes) {
          db.prepare(
            `INSERT INTO dormitel_booking_history
             (booking_id, visibility, actor_type, actor_name, action, from_status, to_status, notes)
             VALUES (?, 'internal', 'staff', ?, 'internal_note_updated', '', ?, ?)`
          ).run(bookingId, req.user!.fullName, d.initialStatus, d.internalNotes);
        }

        const created = db
          .prepare(
            `SELECT b.*, r.name as room_name, r.room_category, u.full_name as assigned_staff_name
             FROM dormitel_bookings b
             JOIN dormitel_rooms r ON r.id = b.room_id
             LEFT JOIN users u ON u.id = b.assigned_user_id
             WHERE b.id = ?`
          )
          .get(bookingId) as unknown as DormitelBookingRow;

        return { ok: true as const, booking: created };
      });

      if (!txOutcome.ok) {
        res.status(409).json({
          error:
            txOutcome.available === 0
              ? `All units of ${room.name} are already occupied or reserved for ${d.checkInDate} to ${d.checkOutDate}.`
              : `Only ${txOutcome.available} unit${txOutcome.available > 1 ? 's' : ''} of ${room.name} remain available for those dates.`,
          code: 'ROOM_UNAVAILABLE',
          availableUnits: txOutcome.available,
        });
        return;
      }

      const staffIds = getDormitelStaffTargetIds(db);
      if (staffIds.length > 0) {
        emitToStaffUsers(staffIds, {
          type: 'dormitel:updated',
          action: 'created',
          bookingId: txOutcome.booking.id,
          bookingCode: txOutcome.booking.booking_code,
          status: txOutcome.booking.status,
        });
      }

      if (linkedMemberId) {
        createMemberNotification(db, {
          memberId: linkedMemberId,
          title: `Dormitel Reservation Recorded (${txOutcome.booking.booking_code})`,
          body: `${room.name} (${d.checkInDate} – ${d.checkOutDate})${d.assignedRoomNumber ? ` · ${d.assignedRoomNumber}` : ''} recorded by Dormitel Desk.`,
          category: 'dormitel',
          linkPath: '/portal/dormitel?tab=my-bookings',
        });
        emitToMember(linkedMemberId, {
          type: 'dormitel:updated',
          action: 'created',
          bookingId: txOutcome.booking.id,
          bookingCode: txOutcome.booking.booking_code,
          status: txOutcome.booking.status,
        });
      }

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'DORMITEL_WALKIN_CREATED',
        entityType: 'dormitel_booking',
        entityId: txOutcome.booking.id,
        details: {
          bookingCode: txOutcome.booking.booking_code,
          bookingChannel: d.bookingChannel,
          roomId: room.id,
          checkInDate: d.checkInDate,
          checkOutDate: d.checkOutDate,
          initialStatus: d.initialStatus,
          paymentStatus: d.paymentStatus,
          officialReceiptNumber: d.officialReceiptNumber,
          estimatedTotal,
        },
        ipAddress: req.clientIp,
      });

      if (d.sendNotification) {
        const niceStatus = d.initialStatus.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
        const roomBit = d.assignedRoomNumber ? ` Room: ${d.assignedRoomNumber}.` : '';
        const payBit =
          d.paymentStatus !== 'unpaid'
            ? ` Payment: ${d.paymentStatus.replace(/_/g, ' ')}${d.officialReceiptNumber ? ` (OR #${d.officialReceiptNumber})` : ''}.`
            : '';
        void dispatchTransactionalNotice(db, {
          memberId: linkedMemberId,
          mobileNumber: d.mobileNumber,
          email: d.email || null,
          eventType: 'dormitel_walkin_created',
          entityType: 'dormitel_booking',
          entityId: txOutcome.booking.id,
          smsText: `QPSTEMPC Dormitel (${txOutcome.booking.booking_code}): ${niceStatus} for ${d.roomsRequested}x ${room.name} (${d.checkInDate}–${d.checkOutDate}). Total PHP ${estimatedTotal.toLocaleString('en-PH')}.${roomBit}${payBit}`.slice(0, 300),
          emailSubject: `QPSTEMPC Dormitel Confirmation (${txOutcome.booking.booking_code})`,
          emailBody: `Dear ${d.guestName},\n\nYour QPSTEMPC Dormitel reservation has been recorded at the Dormitel Desk.\n\nReference Code: ${txOutcome.booking.booking_code}\nStatus: ${niceStatus}\nRoom Type: ${room.name} (${d.roomsRequested} room${d.roomsRequested > 1 ? 's' : ''}, ${d.guestsCount} guest${d.guestsCount > 1 ? 's' : ''})${d.assignedRoomNumber ? `\nAssigned Room: ${d.assignedRoomNumber}` : ''}\nCheck-In: ${d.checkInDate} (${DORMITEL_POLICY.checkInTime})\nCheck-Out: ${d.checkOutDate} (${DORMITEL_POLICY.checkOutTime})\nTotal: PHP ${estimatedTotal.toLocaleString('en-PH', { minimumFractionDigits: 2 })}\nPayment Status: ${d.paymentStatus.replace(/_/g, ' ')}${d.officialReceiptNumber ? `\nOfficial Receipt #: ${d.officialReceiptNumber}` : ''}${d.staffRemarks ? `\nRemarks: ${d.staffRemarks}` : ''}\n\nDormitel Desk: ${DORMITEL_POLICY.dormitelMobile}\n${DORMITEL_POLICY.address}`,
        });
      }

      res.status(201).json({ booking: formatBookingStaff(txOutcome.booking) });
    })
  );

  /* ======================================================================== */
  /* STAFF INTERACTIVE OCCUPANCY CALENDAR MATRIX                              */
  /* ======================================================================== */

  router.get(
    '/staff/calendar',
    requireAuth(db),
    asyncHandler((req, res) => {
      if (!canManageDormitel(db, req.user!)) {
        res.status(403).json({
          error: 'You do not have permission to view the Dormitel occupancy calendar.',
          code: 'FORBIDDEN',
        });
        return;
      }

      const today = todayManilaIsoDate();
      const requestedStart = String(req.query.startDate || '').trim();
      const startDate = requestedStart && parseIsoDateUtcMs(requestedStart) !== null ? requestedStart : today;
      const rawDays = Number(req.query.days || 14);
      const dayCount = Number.isInteger(rawDays) ? Math.min(45, Math.max(7, rawDays)) : 14;

      const startMs = parseIsoDateUtcMs(startDate)!;
      const days: Array<{
        date: string;
        dayOfWeek: number;
        weekdayShort: string;
        dayNumber: number;
        monthShort: string;
        isWeekend: boolean;
        isToday: boolean;
      }> = [];

      const weekdayLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
      const monthLabels = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

      for (let i = 0; i < dayCount; i++) {
        const dt = new Date(startMs + i * 86_400_000);
        const iso = dt.toISOString().slice(0, 10);
        const dow = dt.getUTCDay();
        days.push({
          date: iso,
          dayOfWeek: dow,
          weekdayShort: weekdayLabels[dow],
          dayNumber: dt.getUTCDate(),
          monthShort: monthLabels[dt.getUTCMonth()],
          isWeekend: dow === 0 || dow === 6,
          isToday: iso === today,
        });
      }

      const endDateExclusive = new Date(startMs + dayCount * 86_400_000).toISOString().slice(0, 10);
      const lastDayIso = days[days.length - 1].date;

      const rooms = db
        .prepare('SELECT * FROM dormitel_rooms ORDER BY sort_order ASC, id ASC')
        .all() as unknown as DormitelRoomRow[];

      const bookings = db
        .prepare(
          `SELECT b.*, r.name as room_name, r.room_category, u.full_name as assigned_staff_name
           FROM dormitel_bookings b
           JOIN dormitel_rooms r ON r.id = b.room_id
           LEFT JOIN users u ON u.id = b.assigned_user_id
           WHERE b.status IN ('pending', 'confirmed', 'checked_in', 'checked_out')
             AND b.check_in_date < ?
             AND b.check_out_date > ?
           ORDER BY b.check_in_date ASC, b.id ASC`
        )
        .all(endDateExclusive, startDate) as unknown as DormitelBookingRow[];

      const activeStatuses = new Set(['pending', 'confirmed', 'checked_in']);

      let totalRoomNightsCapacity = 0;
      let totalBookedRoomNights = 0;
      const dailyTotalsByDate: Record<string, { booked: number; capacity: number }> = {};
      for (const day of days) {
        dailyTotalsByDate[day.date] = { booked: 0, capacity: 0 };
      }

      const matrix = rooms.map((room) => {
        const cells = days.map((day) => {
          let bookedUnits = 0;
          let pendingUnits = 0;
          let confirmedUnits = 0;
          let checkedInUnits = 0;
          let arrivals = 0;
          let departures = 0;
          const bookingIds: number[] = [];

          for (const b of bookings) {
            if (b.room_id !== room.id) continue;
            const occupiesDay = b.check_in_date <= day.date && b.check_out_date > day.date;
            const isDepartureDay = b.check_out_date === day.date;

            if (occupiesDay && activeStatuses.has(b.status)) {
              bookedUnits += b.rooms_requested;
              bookingIds.push(b.id);
              if (b.status === 'pending') pendingUnits += b.rooms_requested;
              else if (b.status === 'confirmed') confirmedUnits += b.rooms_requested;
              else if (b.status === 'checked_in') checkedInUnits += b.rooms_requested;
              if (b.check_in_date === day.date) arrivals += 1;
            } else if (occupiesDay && b.status === 'checked_out') {
              bookingIds.push(b.id);
            }

            if (isDepartureDay && (activeStatuses.has(b.status) || b.status === 'checked_out')) {
              departures += 1;
            }
          }

          if (room.is_active === 1) {
            totalRoomNightsCapacity += room.total_units;
            totalBookedRoomNights += Math.min(bookedUnits, room.total_units);
            dailyTotalsByDate[day.date].capacity += room.total_units;
            dailyTotalsByDate[day.date].booked += Math.min(bookedUnits, room.total_units);
          }

          const availableUnits = Math.max(0, room.total_units - bookedUnits);
          const occupancyPct =
            room.total_units > 0 ? Math.min(100, Math.round((bookedUnits / room.total_units) * 100)) : 0;

          return {
            date: day.date,
            bookedUnits,
            pendingUnits,
            confirmedUnits,
            checkedInUnits,
            availableUnits,
            occupancyPct,
            arrivals,
            departures,
            bookingIds,
          };
        });

        return {
          room: formatRoomPublic(room),
          cells,
        };
      });

      let peakOccupancyDate: string | null = null;
      let peakPct = -1;
      for (const day of days) {
        const dt = dailyTotalsByDate[day.date];
        const pct = dt.capacity > 0 ? Math.round((dt.booked / dt.capacity) * 100) : 0;
        if (pct > peakPct && dt.booked > 0) {
          peakPct = pct;
          peakOccupancyDate = day.date;
        }
      }

      const arrivalsCount = bookings.filter(
        (b) => activeStatuses.has(b.status) && b.check_in_date >= startDate && b.check_in_date <= lastDayIso
      ).length;
      const departuresCount = bookings.filter(
        (b) => b.check_out_date >= startDate && b.check_out_date <= lastDayIso
      ).length;

      res.json({
        startDate,
        endDate: lastDayIso,
        today,
        days,
        matrix,
        bookings: bookings.map(formatBookingStaff),
        summary: {
          totalRoomNightsCapacity,
          totalBookedRoomNights,
          averageOccupancyPct:
            totalRoomNightsCapacity > 0
              ? Math.round((totalBookedRoomNights / totalRoomNightsCapacity) * 100)
              : 0,
          peakOccupancyDate,
          peakOccupancyPct: peakPct > 0 ? peakPct : 0,
          arrivalsCount,
          departuresCount,
        },
      });
    })
  );

  router.patch(
    '/staff/rooms/:id',
    requireAuth(db),
    asyncHandler((req, res) => {
      if (!canManageDormitel(db, req.user!)) {
        res.status(403).json({ error: 'You do not have permission to update Dormitel rooms.', code: 'FORBIDDEN' });
        return;
      }

      const roomId = Number(req.params.id);
      const schema = z.object({
        name: z.string().trim().min(3).max(120).optional(),
        description: z.string().trim().max(600).optional(),
        maxGuests: z.coerce.number().int().min(1).max(20).optional(),
        totalUnits: z.coerce.number().int().min(1).max(100).optional(),
        memberRatePhp: z.coerce.number().min(0).max(100000).optional(),
        guestRatePhp: z.coerce.number().min(0).max(100000).optional(),
        isActive: z.boolean().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid room settings.', code: 'VALIDATION_ERROR' });
        return;
      }

      const existing = db.prepare('SELECT * FROM dormitel_rooms WHERE id = ?').get(roomId) as
        | DormitelRoomRow
        | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Room type not found.', code: 'ROOM_NOT_FOUND' });
        return;
      }

      const d = parsed.data;
      db.prepare(
        `UPDATE dormitel_rooms
         SET name = ?,
             description = ?,
             max_guests = ?,
             total_units = ?,
             member_rate_php = ?,
             guest_rate_php = ?,
             is_active = ?,
             updated_at = datetime('now')
         WHERE id = ?`
      ).run(
        d.name ?? existing.name,
        d.description ?? existing.description,
        d.maxGuests ?? existing.max_guests,
        d.totalUnits ?? existing.total_units,
        d.memberRatePhp ?? existing.member_rate_php,
        d.guestRatePhp ?? existing.guest_rate_php,
        d.isActive !== undefined ? (d.isActive ? 1 : 0) : existing.is_active,
        roomId
      );

      const updated = db
        .prepare('SELECT * FROM dormitel_rooms WHERE id = ?')
        .get(roomId) as unknown as DormitelRoomRow;

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'DORMITEL_ROOM_UPDATED',
        entityType: 'dormitel_room',
        entityId: roomId,
        details: {
          slug: updated.slug,
          memberRatePhp: updated.member_rate_php,
          guestRatePhp: updated.guest_rate_php,
          totalUnits: updated.total_units,
          isActive: Boolean(updated.is_active),
        },
        ipAddress: req.clientIp,
      });

      res.json({ room: formatRoomPublic(updated) });
    })
  );

  return router;
}
