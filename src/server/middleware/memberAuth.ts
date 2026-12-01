import fs from 'node:fs';
import path from 'node:path';
import type { NextFunction, Request, Response } from 'express';
import type { AppDb } from '../db/connection.ts';
import { extractClientIp } from './auth.ts';
import { hashToken } from '../security/crypto.ts';
import {
  extractAuthToken,
  MEMBER_SESSION_COOKIE,
  verifyCookieCsrf,
} from '../security/sessionCookies.ts';

export type MemberAccountStatus =
  | 'registered'
  | 'contact_verified'
  | 'verification_pending'
  | 'verified_member'
  | 'suspended'
  | 'restricted';

export interface AuthenticatedMember {
  id: number;
  memberCode: string;
  mobileNumber: string;
  email: string | null;
  fullName: string;
  employeeNumber: string;
  membershipNumber: string;
  dateOfBirth: string;
  branchOrOffice: string;
  address: string;
  occupationOrAgency: string;
  accountStatus: MemberAccountStatus;
  mobileVerified: boolean;
  emailVerified: boolean;
  mfaEnabled: boolean;
  storageUsedBytes: number;
  storageQuotaBytes: number;
  verificationSubmittedAt: string | null;
  verifiedAt: string | null;
  restrictionReason: string;
  lastLoginAt: string | null;
  createdAt: string;
  sessionId: number;
}

declare global {
  namespace Express {
    interface Request {
      member?: AuthenticatedMember;
    }
  }
}

export function requireMemberAuth(
  db: AppDb,
  options?: { allowRestricted?: boolean; requireContactVerified?: boolean; requireVerifiedMember?: boolean }
) {
  return (req: Request, res: Response, next: NextFunction): void => {
    const extracted = extractAuthToken(req, MEMBER_SESSION_COOKIE);
    if (!extracted) {
      res.status(401).json({ error: 'Member authentication required', code: 'MEMBER_AUTH_REQUIRED' });
      return;
    }

    if (extracted.source === 'cookie' && !verifyCookieCsrf(req)) {
      res.status(403).json({ error: 'Cross-site request blocked', code: 'CSRF_CHECK_FAILED' });
      return;
    }

    const token = extracted.token;
    const tokenHash = hashToken(token);
    const session = db
      .prepare(
        `SELECT s.id as session_id, s.member_id, s.expires_at, s.revoked_at,
                m.member_code, m.mobile_number, m.email, m.full_name, m.employee_number, m.membership_number,
                m.date_of_birth, m.branch_or_office, m.address, m.occupation_or_agency,
                m.account_status, m.mobile_verified, m.email_verified, m.mfa_enabled,
                m.storage_used_bytes, m.storage_quota_bytes, m.verification_submitted_at,
                m.verified_at, m.restriction_reason, m.last_login_at, m.created_at
         FROM member_sessions s
         JOIN member_accounts m ON m.id = s.member_id
         WHERE s.token_hash = ?`
      )
      .get(tokenHash) as
      | {
          session_id: number;
          member_id: number;
          expires_at: string;
          revoked_at: string | null;
          member_code: string;
          mobile_number: string;
          email: string | null;
          full_name: string;
          employee_number: string;
          membership_number: string;
          date_of_birth: string;
          branch_or_office: string;
          address: string;
          occupation_or_agency: string;
          account_status: MemberAccountStatus;
          mobile_verified: number;
          email_verified: number;
          mfa_enabled: number;
          storage_used_bytes: number;
          storage_quota_bytes: number;
          verification_submitted_at: string | null;
          verified_at: string | null;
          restriction_reason: string;
          last_login_at: string | null;
          created_at: string;
        }
      | undefined;

    if (!session) {
      res.status(401).json({ error: 'Member session not found or expired', code: 'MEMBER_SESSION_INVALID' });
      return;
    }

    if (session.revoked_at) {
      res.status(401).json({ error: 'Member session has been revoked', code: 'MEMBER_SESSION_REVOKED' });
      return;
    }

    if (new Date(session.expires_at).getTime() <= Date.now()) {
      res.status(401).json({ error: 'Member session expired. Please sign in again.', code: 'MEMBER_SESSION_EXPIRED' });
      return;
    }

    if (session.account_status === 'suspended') {
      res.status(403).json({
        error: 'Your member portal account is currently suspended. Please contact QPSTEMPC Membership.',
        code: 'ACCOUNT_SUSPENDED',
      });
      return;
    }

    if (options?.allowRestricted === false && session.account_status === 'restricted') {
      res.status(403).json({
        error: 'This action is restricted on your account. Please contact QPSTEMPC Membership.',
        code: 'ACCOUNT_RESTRICTED',
      });
      return;
    }

    if (options?.requireContactVerified && !session.mobile_verified && !session.email_verified) {
      res.status(403).json({
        error: 'Please verify your mobile number or email via OTP before continuing.',
        code: 'CONTACT_VERIFICATION_REQUIRED',
      });
      return;
    }

    if (options?.requireVerifiedMember && session.account_status !== 'verified_member') {
      res.status(403).json({
        error: 'Verified cooperative membership is required for this service.',
        code: 'MEMBERSHIP_VERIFICATION_REQUIRED',
      });
      return;
    }

    db.prepare(`UPDATE member_sessions SET last_active_at = datetime('now') WHERE id = ?`).run(
      session.session_id
    );

    req.clientIp = extractClientIp(req);
    req.member = {
      id: session.member_id,
      memberCode: session.member_code,
      mobileNumber: session.mobile_number,
      email: session.email,
      fullName: session.full_name,
      employeeNumber: session.employee_number || '',
      membershipNumber: session.membership_number,
      dateOfBirth: session.date_of_birth,
      branchOrOffice: session.branch_or_office,
      address: session.address,
      occupationOrAgency: session.occupation_or_agency,
      accountStatus: session.account_status,
      mobileVerified: Boolean(session.mobile_verified),
      emailVerified: Boolean(session.email_verified),
      mfaEnabled: Boolean(session.mfa_enabled),
      storageUsedBytes: session.storage_used_bytes,
      storageQuotaBytes: session.storage_quota_bytes,
      verificationSubmittedAt: session.verification_submitted_at,
      verifiedAt: session.verified_at,
      restrictionReason: session.restriction_reason,
      lastLoginAt: session.last_login_at,
      createdAt: session.created_at,
      sessionId: session.session_id,
    };

    next();
  };
}

export function recordMemberAccountHistory(
  db: AppDb,
  entry: {
    memberId: number;
    actorType: 'member' | 'staff' | 'system';
    actorName: string;
    action: string;
    summary: string;
    metadata?: Record<string, unknown>;
  }
): void {
  db.prepare(
    `INSERT INTO member_account_history (member_id, actor_type, actor_name, action, summary, metadata_json)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    entry.memberId,
    entry.actorType,
    entry.actorName,
    entry.action,
    entry.summary,
    JSON.stringify(entry.metadata ?? {})
  );
}

export function createMemberNotification(
  db: AppDb,
  entry: {
    memberId: number;
    title: string;
    body: string;
    category?: string;
    linkPath?: string;
  }
): void {
  const prefs = db
    .prepare('SELECT in_app_enabled FROM member_notification_preferences WHERE member_id = ?')
    .get(entry.memberId) as { in_app_enabled: number } | undefined;
  if (prefs && prefs.in_app_enabled === 0 && entry.category !== 'security') {
    return;
  }
  db.prepare(
    `INSERT INTO member_notifications (member_id, title, body, category, link_path)
     VALUES (?, ?, ?, ?, ?)`
  ).run(
    entry.memberId,
    entry.title,
    entry.body,
    entry.category ?? 'general',
    entry.linkPath ?? '/portal'
  );
}

export function recordMemberLoginEvent(
  db: AppDb,
  entry: {
    memberId: number;
    eventType: string;
    ipAddress?: string;
    userAgent?: string;
    riskFlag?: boolean;
    details?: string;
  }
): void {
  db.prepare(
    `INSERT INTO member_login_history (member_id, event_type, ip_address, user_agent, risk_flag, details)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(
    entry.memberId,
    entry.eventType,
    entry.ipAddress ?? '',
    entry.userAgent ?? '',
    entry.riskFlag ? 1 : 0,
    entry.details ?? ''
  );
}

export interface PortalSettingsMap {
  maxAttachmentMb: number;
  memberStorageQuotaMb: number;
  unverifiedStorageQuotaMb: number;
  allowedExtensions: string[];
  allowMemberReopenDays: number;
  retentionDays: number;
  maxOpenConversationsPerDept: number;
  maxOpenConversationsTotal: number;
  unverifiedMaxOpenConversations: number;
  autoAcknowledgeMessage: string;
  businessHoursEnabled: boolean;
  businessHoursTimezone: string;
  businessHoursStart: string;
  businessHoursEnd: string;
  businessDays: number[];
  awayMessageTemplate: string;
}

export interface BusinessHoursStatus {
  enabled: boolean;
  isOpen: boolean;
  timezone: string;
  start: string;
  end: string;
  days: number[];
  scheduleLabel: string;
  awayMessage: string;
}

function parseNonNegativeIntSetting(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(0, Math.floor(parsed));
}

function parseBusinessDays(raw: string | undefined): number[] {
  if (raw === undefined) return [1, 2, 3, 4, 5];
  if (!raw.trim()) return [];
  const parsed = raw
    .split(',')
    .map((s) => Number(s.trim()))
    .filter((n) => Number.isInteger(n) && n >= 0 && n <= 6);
  return Array.from(new Set(parsed)).sort((a, b) => a - b);
}

function isValidTimeHHMM(val: string | undefined): boolean {
  return Boolean(val && /^([01]\d|2[0-3]):[0-5]\d$/.test(val.trim()));
}

function formatHHMM12(hhmm: string): string {
  const [hRaw, mRaw] = hhmm.split(':');
  const h = Number(hRaw || 0);
  const m = Number(mRaw || 0);
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${period}`;
}

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function evaluateBusinessHours(
  settings: PortalSettingsMap,
  now: Date = new Date()
): BusinessHoursStatus {
  const days = settings.businessDays;
  const dayLabel =
    days.length === 0
      ? 'Closed'
      : days.join(',') === '1,2,3,4,5'
        ? 'Mon–Fri'
        : days.join(',') === '1,2,3,4,5,6'
          ? 'Mon–Sat'
          : days.map((d) => DAY_NAMES[d] || '').filter(Boolean).join(', ');
  const scheduleLabel =
    days.length === 0
      ? 'Temporarily Closed'
      : `${dayLabel}, ${formatHHMM12(settings.businessHoursStart)} – ${formatHHMM12(settings.businessHoursEnd)}`;

  if (!settings.businessHoursEnabled) {
    return {
      enabled: false,
      isOpen: true,
      timezone: settings.businessHoursTimezone,
      start: settings.businessHoursStart,
      end: settings.businessHoursEnd,
      days,
      scheduleLabel,
      awayMessage: settings.awayMessageTemplate,
    };
  }

  let tz = settings.businessHoursTimezone || 'Asia/Manila';
  let weekdayIndex = now.getDay();
  let currentMinutes = now.getHours() * 60 + now.getMinutes();

  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      weekday: 'short',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(now);

    const wdStr = parts.find((p) => p.type === 'weekday')?.value || '';
    const hourVal = Number(parts.find((p) => p.type === 'hour')?.value || 0);
    const minVal = Number(parts.find((p) => p.type === 'minute')?.value || 0);
    const idx = DAY_NAMES.findIndex((d) => d.toLowerCase() === wdStr.slice(0, 3).toLowerCase());
    if (idx >= 0) weekdayIndex = idx;
    currentMinutes = (hourVal === 24 ? 0 : hourVal) * 60 + minVal;
  } catch {
    tz = 'UTC';
    weekdayIndex = now.getUTCDay();
    currentMinutes = now.getUTCHours() * 60 + now.getUTCMinutes();
  }

  const [sh, sm] = settings.businessHoursStart.split(':').map(Number);
  const [eh, em] = settings.businessHoursEnd.split(':').map(Number);
  const startMinutes = (Number.isFinite(sh) ? sh : 8) * 60 + (Number.isFinite(sm) ? sm : 0);
  const endMinutes = (Number.isFinite(eh) ? eh : 17) * 60 + (Number.isFinite(em) ? em : 0);

  const isDayOpen = days.includes(weekdayIndex);
  const isTimeOpen =
    startMinutes === endMinutes
      ? false
      : startMinutes < endMinutes
        ? currentMinutes >= startMinutes && currentMinutes < endMinutes
        : currentMinutes >= startMinutes || currentMinutes < endMinutes;

  return {
    enabled: true,
    isOpen: isDayOpen && isTimeOpen,
    timezone: tz,
    start: settings.businessHoursStart,
    end: settings.businessHoursEnd,
    days,
    scheduleLabel,
    awayMessage: settings.awayMessageTemplate,
  };
}

export function getPortalSettings(db: AppDb): PortalSettingsMap {
  const rows = db.prepare('SELECT key, value FROM portal_settings').all() as Array<{ key: string; value: string }>;
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const rawExts = (map.get('allowed_extensions') || 'jpg,jpeg,png,pdf')
    .split(',')
    .map((e) => e.trim().toLowerCase().replace(/^\./, ''))
    .filter(Boolean);

  const startRaw = map.get('business_hours_start');
  const endRaw = map.get('business_hours_end');

  return {
    maxAttachmentMb: Math.max(1, Number(map.get('max_attachment_mb') || 10)),
    memberStorageQuotaMb: Math.max(5, Number(map.get('member_storage_quota_mb') || 50)),
    unverifiedStorageQuotaMb: Math.max(1, Number(map.get('unverified_storage_quota_mb') || 10)),
    allowedExtensions: rawExts.length ? rawExts : ['jpg', 'jpeg', 'png', 'pdf'],
    allowMemberReopenDays: parseNonNegativeIntSetting(map.get('allow_member_reopen_days'), 7),
    retentionDays: Math.max(30, Number(map.get('retention_days') || 1825)),
    maxOpenConversationsPerDept: parseNonNegativeIntSetting(map.get('max_open_conversations_per_dept'), 1),
    maxOpenConversationsTotal: parseNonNegativeIntSetting(map.get('max_open_conversations_total'), 3),
    unverifiedMaxOpenConversations: parseNonNegativeIntSetting(map.get('unverified_max_open_conversations'), 1),
    autoAcknowledgeMessage:
      map.get('auto_acknowledge_message') ||
      'Thank you for contacting QPSTEMPC. Your inquiry has been routed to the designated cooperative team.',
    businessHoursEnabled: map.get('business_hours_enabled') !== '0',
    businessHoursTimezone: map.get('business_hours_timezone') || 'Asia/Manila',
    businessHoursStart: isValidTimeHHMM(startRaw) ? startRaw!.trim() : '08:00',
    businessHoursEnd: isValidTimeHHMM(endRaw) ? endRaw!.trim() : '17:00',
    businessDays: parseBusinessDays(map.get('business_days')),
    awayMessageTemplate:
      map.get('away_message_template') ||
      'Thank you for messaging QPSTEMPC! Our office hours are Mon–Fri, 8:00 AM – 5:00 PM (PHT). We have received your message and a cooperative staff member will reply as soon as we reopen.',
  };
}

export function getEffectiveMemberStorageQuotaBytes(
  member: { accountStatus: MemberAccountStatus; storageQuotaBytes: number },
  settings: PortalSettingsMap
): number {
  if (member.accountStatus === 'verified_member') {
    return member.storageQuotaBytes;
  }
  const unverifiedCapBytes = Math.max(1, settings.unverifiedStorageQuotaMb) * 1024 * 1024;
  return Math.min(member.storageQuotaBytes, unverifiedCapBytes);
}

export function getEffectiveOpenTicketLimits(
  member: { accountStatus: MemberAccountStatus },
  settings: PortalSettingsMap
): { maxPerDepartment: number; maxTotal: number; isUnverifiedCap: boolean } {
  if (member.accountStatus === 'verified_member') {
    return {
      maxPerDepartment: settings.maxOpenConversationsPerDept,
      maxTotal: settings.maxOpenConversationsTotal,
      isUnverifiedCap: false,
    };
  }
  const cap = settings.unverifiedMaxOpenConversations;
  if (cap <= 0) {
    return {
      maxPerDepartment: settings.maxOpenConversationsPerDept,
      maxTotal: settings.maxOpenConversationsTotal,
      isUnverifiedCap: false,
    };
  }
  const maxTotal =
    settings.maxOpenConversationsTotal > 0 ? Math.min(settings.maxOpenConversationsTotal, cap) : cap;
  const maxPerDepartment =
    settings.maxOpenConversationsPerDept > 0 ? Math.min(settings.maxOpenConversationsPerDept, cap) : cap;
  return {
    maxPerDepartment,
    maxTotal,
    isUnverifiedCap: true,
  };
}

export interface OpenMemberConversationSummary {
  id: number;
  conversation_code: string;
  subject: string;
  status: string;
  assigned_department_id: number;
  department_name: string;
  last_activity_at: string;
}

export function getOpenMemberConversations(
  db: AppDb,
  memberId: number,
  excludeConversationId?: number
): OpenMemberConversationSummary[] {
  const params: Array<number> = [memberId];
  let excludeClause = '';
  if (excludeConversationId !== undefined) {
    excludeClause = 'AND c.id != ?';
    params.push(excludeConversationId);
  }
  return db
    .prepare(
      `SELECT c.id, c.conversation_code, c.subject, c.status, c.assigned_department_id,
              d.name as department_name, c.last_activity_at
       FROM member_conversations c
       JOIN departments d ON d.id = c.assigned_department_id
       WHERE c.member_id = ?
         AND c.status NOT IN ('resolved', 'closed')
         ${excludeClause}
       ORDER BY c.last_activity_at DESC, c.id DESC`
    )
    .all(...params) as unknown as OpenMemberConversationSummary[];
}

const MIME_BY_EXT: Record<string, string[]> = {
  jpg: ['image/jpeg', 'image/pjpeg'],
  jpeg: ['image/jpeg', 'image/pjpeg'],
  png: ['image/png'],
  pdf: ['application/pdf'],
  doc: ['application/msword'],
  docx: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  xls: ['application/vnd.ms-excel'],
  xlsx: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  txt: ['text/plain'],
  csv: ['text/csv', 'text/plain', 'application/csv'],
};

const EXECUTABLE_OR_ACTIVE_EXTS = new Set([
  'exe', 'bat', 'cmd', 'sh', 'ps1', 'vbs', 'js', 'mjs', 'cjs', 'svg', 'html', 'htm', 'php', 'py', 'dll', 'msi', 'jar', 'scr',
]);

export function validatePortalAttachmentFile(
  filePath: string,
  originalName: string,
  mimeType: string,
  fileSize: number,
  allowedExtensions: string[],
  maxBytes: number
): { ok: true; ext: string } | { ok: false; error: string; code: string } {
  if (fileSize <= 0) {
    return { ok: false, error: 'Uploaded file cannot be empty.', code: 'EMPTY_FILE' };
  }
  if (fileSize > maxBytes) {
    return {
      ok: false,
      error: `File exceeds the maximum permitted size of ${Math.round(maxBytes / (1024 * 1024))} MB.`,
      code: 'FILE_TOO_LARGE',
    };
  }

  const ext = path.extname(originalName).toLowerCase().replace(/^\./, '');
  if (!ext || EXECUTABLE_OR_ACTIVE_EXTS.has(ext) || !allowedExtensions.includes(ext)) {
    return {
      ok: false,
      error: `File type ".${ext || 'unknown'}" is not permitted. Allowed types: ${allowedExtensions.map((e) => e.toUpperCase()).join(', ')}.`,
      code: 'UNSAFE_OR_DISALLOWED_FILE_TYPE',
    };
  }

  const normalizedMime = (mimeType || '').toLowerCase().split(';')[0].trim();
  const expectedMimes = MIME_BY_EXT[ext];
  if (expectedMimes && normalizedMime && !expectedMimes.includes(normalizedMime) && normalizedMime !== 'application/octet-stream') {
    return {
      ok: false,
      error: `File MIME type (${normalizedMime}) does not match extension .${ext}.`,
      code: 'MIME_MISMATCH',
    };
  }

  // Magic-byte verification for common permitted types
  const fd = fs.openSync(filePath, 'r');
  try {
    const header = Buffer.alloc(16);
    const bytesRead = fs.readSync(fd, header, 0, 16, 0);
    if (
      (bytesRead >= 2 && header[0] === 0x4d && header[1] === 0x5a) ||
      (bytesRead >= 4 && header[0] === 0x7f && header[1] === 0x45 && header[2] === 0x4c && header[3] === 0x46)
    ) {
      return { ok: false, error: 'Executable file signatures are strictly blocked.', code: 'EXECUTABLE_BLOCKED' };
    }
    if (ext === 'pdf' && header.subarray(0, 4).toString('ascii') !== '%PDF') {
      return { ok: false, error: 'File content is not a valid PDF document.', code: 'INVALID_PDF_SIGNATURE' };
    }
    if ((ext === 'jpg' || ext === 'jpeg') && !(header[0] === 0xff && header[1] === 0xd8 && header[2] === 0xff)) {
      return { ok: false, error: 'File content is not a valid JPEG image.', code: 'INVALID_JPEG_SIGNATURE' };
    }
    if (
      ext === 'png' &&
      !(header[0] === 0x89 && header[1] === 0x50 && header[2] === 0x4e && header[3] === 0x47)
    ) {
      return { ok: false, error: 'File content is not a valid PNG image.', code: 'INVALID_PNG_SIGNATURE' };
    }
    if (
      (ext === 'doc' || ext === 'xls') &&
      (bytesRead < 4 || header[0] !== 0xd0 || header[1] !== 0xcf || header[2] !== 0x11 || header[3] !== 0xe0)
    ) {
      return { ok: false, error: `File content is not a valid legacy .${ext} Office document.`, code: 'INVALID_OFFICE_SIGNATURE' };
    }
    if ((ext === 'docx' || ext === 'xlsx') && (bytesRead < 2 || header[0] !== 0x50 || header[1] !== 0x4b)) {
      return { ok: false, error: `File content is not a valid .${ext} Office archive.`, code: 'INVALID_OFFICE_SIGNATURE' };
    }
  } finally {
    fs.closeSync(fd);
  }

  return { ok: true, ext };
}

export const CONVERSATION_STATUSES = [
  'new',
  'pending_assignment',
  'assigned',
  'in_progress',
  'waiting_for_member',
  'waiting_for_department',
  'resolved',
  'closed',
  'reopened',
] as const;

export type ConversationStatus = (typeof CONVERSATION_STATUSES)[number];

const STAFF_TRANSITIONS: Record<ConversationStatus, ConversationStatus[]> = {
  new: ['pending_assignment', 'assigned', 'in_progress', 'waiting_for_member', 'waiting_for_department', 'resolved', 'closed'],
  pending_assignment: ['assigned', 'in_progress', 'waiting_for_member', 'waiting_for_department', 'resolved', 'closed'],
  assigned: ['pending_assignment', 'in_progress', 'waiting_for_member', 'waiting_for_department', 'resolved', 'closed'],
  in_progress: ['assigned', 'waiting_for_member', 'waiting_for_department', 'resolved', 'closed'],
  waiting_for_member: ['in_progress', 'waiting_for_department', 'resolved', 'closed'],
  waiting_for_department: ['assigned', 'in_progress', 'waiting_for_member', 'resolved', 'closed'],
  resolved: ['closed', 'reopened', 'in_progress'],
  closed: ['reopened'],
  reopened: ['assigned', 'in_progress', 'waiting_for_member', 'waiting_for_department', 'resolved', 'closed'],
};

export function isValidStaffStatusTransition(from: ConversationStatus, to: ConversationStatus): boolean {
  if (from === to) return true;
  return (STAFF_TRANSITIONS[from] || []).includes(to);
}

export const ALLOWED_REACTION_EMOJIS = ['👍', '❤️', '🙏', '✅', '👀'] as const;
export type AllowedReactionEmoji = (typeof ALLOWED_REACTION_EMOJIS)[number];

export interface SlaStatusSummary {
  stage: 'first_response' | 'resolution' | 'completed';
  state: 'on_track' | 'at_risk' | 'breached' | 'met';
  dueAt: string | null;
  remainingMinutes: number | null;
  label: string;
}

function parseSqliteUtcDate(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const iso = raw.includes('T') ? raw : `${raw.replace(' ', 'T')}Z`;
  const ts = new Date(iso).getTime();
  return Number.isNaN(ts) ? null : ts;
}

function formatDurationCompact(totalMinutes: number): string {
  const abs = Math.max(1, Math.round(Math.abs(totalMinutes)));
  const days = Math.floor(abs / 1440);
  const hours = Math.floor((abs % 1440) / 60);
  const mins = abs % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${mins}m`;
  return `${mins}m`;
}

export function computeConversationSla(conv: {
  status: unknown;
  created_at: unknown;
  first_staff_response_at?: unknown;
  resolved_at?: unknown;
  sla_first_response_hours?: unknown;
  sla_resolution_hours?: unknown;
}): SlaStatusSummary {
  const status = String(conv.status || 'new');
  const createdMs = parseSqliteUtcDate(String(conv.created_at || ''));
  const firstRespHrs = Math.max(1, Number(conv.sla_first_response_hours || 8));
  const resHrs = Math.max(1, Number(conv.sla_resolution_hours || 48));

  if (status === 'resolved' || status === 'closed') {
    const resolvedMs = parseSqliteUtcDate(conv.resolved_at ? String(conv.resolved_at) : null);
    if (createdMs && resolvedMs) {
      const targetMs = createdMs + resHrs * 3600 * 1000;
      const met = resolvedMs <= targetMs;
      return {
        stage: 'completed',
        state: met ? 'met' : 'breached',
        dueAt: new Date(targetMs).toISOString(),
        remainingMinutes: Math.round((targetMs - resolvedMs) / 60000),
        label: met ? 'SLA Met' : 'Resolved Over SLA',
      };
    }
    return { stage: 'completed', state: 'met', dueAt: null, remainingMinutes: null, label: 'Completed' };
  }

  if (!createdMs) {
    return { stage: 'first_response', state: 'on_track', dueAt: null, remainingMinutes: null, label: 'On Track' };
  }

  const awaitingFirstResponse = !conv.first_staff_response_at;
  const stage: 'first_response' | 'resolution' = awaitingFirstResponse ? 'first_response' : 'resolution';
  const targetHours = awaitingFirstResponse ? firstRespHrs : resHrs;
  const dueMs = createdMs + targetHours * 3600 * 1000;
  const remainingMinutes = Math.round((dueMs - Date.now()) / 60000);
  const atRiskThreshold = Math.min(120, Math.max(30, Math.round(targetHours * 60 * 0.25)));
  const prefix = awaitingFirstResponse ? '1st Reply' : 'Resolve';

  if (remainingMinutes < 0) {
    return {
      stage,
      state: 'breached',
      dueAt: new Date(dueMs).toISOString(),
      remainingMinutes,
      label: `${prefix} overdue ${formatDurationCompact(remainingMinutes)}`,
    };
  }
  if (remainingMinutes <= atRiskThreshold) {
    return {
      stage,
      state: 'at_risk',
      dueAt: new Date(dueMs).toISOString(),
      remainingMinutes,
      label: `${prefix} due in ${formatDurationCompact(remainingMinutes)}`,
    };
  }
  return {
    stage,
    state: 'on_track',
    dueAt: new Date(dueMs).toISOString(),
    remainingMinutes,
    label: `${prefix} · ${formatDurationCompact(remainingMinutes)} left`,
  };
}

export interface MessageReactionGroup {
  emoji: string;
  count: number;
  reactedByMe: boolean;
  actors: string[];
}

export interface MessageQuoteSnippet {
  id: number;
  sender_type: string;
  sender_name: string;
  body: string;
  visibility: string;
  created_at: string;
}

export interface LoanAssessmentMessageCard {
  id: number;
  assessment_code: string;
  product_name: string;
  gross_amount: number;
  term_months: number;
  annual_rate_percent: number;
  net_proceeds: number;
  monthly_payment: number;
  decision_status: string;
  member_decision: 'pending' | 'approved' | 'declined';
  member_decision_at: string | null;
  member_decision_note: string;
}

export interface RemittanceConfirmationMessageCard {
  id: number;
  batch_id: number | null;
  voucher_number: string;
  gross_amount: number;
  transaction_fee: number;
  net_amount: number;
  reference_number: string;
  recipient_name: string;
  sender_name: string;
  remittance_channel: string;
  notes: string;
  created_at: string;
}

export function enrichMessagesWithQuotesAndReactions<T extends Record<string, unknown>>(
  db: AppDb,
  messages: T[],
  viewer: { type: 'member' | 'staff'; id: number }
): Array<
  T & {
    replyTo: MessageQuoteSnippet | null;
    reactions: MessageReactionGroup[];
    loanAssessment: LoanAssessmentMessageCard | null;
    remittanceConfirmation: RemittanceConfirmationMessageCard | null;
  }
> {
  if (messages.length === 0) return [];

  const msgIds = messages.map((m) => Number(m.id)).filter((id) => Number.isInteger(id) && id > 0);
  const quoteIds = Array.from(
    new Set(
      messages
        .map((m) => (m.reply_to_message_id ? Number(m.reply_to_message_id) : null))
        .filter((id): id is number => id !== null && Number.isInteger(id) && id > 0)
    )
  );

  // Batch load quoted messages
  const quoteMap = new Map<number, MessageQuoteSnippet>();
  if (quoteIds.length > 0) {
    const ph = quoteIds.map(() => '?').join(', ');
    const rows = db
      .prepare(
        `SELECT m.id, m.sender_type, m.visibility, m.body, m.created_at,
                CASE
                  WHEN m.sender_type = 'member' THEN ma.full_name
                  WHEN m.sender_type = 'staff' THEN u.full_name
                  ELSE 'QPSTEMPC LINK'
                END as sender_name
         FROM member_conversation_messages m
         LEFT JOIN member_accounts ma ON ma.id = m.sender_member_id
         LEFT JOIN users u ON u.id = m.sender_user_id
         WHERE m.id IN (${ph})`
      )
      .all(...quoteIds) as unknown as MessageQuoteSnippet[];
    for (const r of rows) {
      // Strict privacy wall: members can never see quoted internal notes
      if (viewer.type === 'member' && r.visibility !== 'public') continue;
      quoteMap.set(r.id, {
        ...r,
        body: r.body.length > 160 ? `${r.body.slice(0, 160)}…` : r.body,
      });
    }
  }

  // Batch load grouped reactions, loan assessments, and remittance confirmations
  const reactionsByMsg = new Map<number, Map<string, { count: number; reactedByMe: boolean; actors: string[] }>>();
  const assessmentByMsg = new Map<number, LoanAssessmentMessageCard>();
  const remittanceByMsg = new Map<number, RemittanceConfirmationMessageCard>();
  if (msgIds.length > 0) {
    const ph = msgIds.map(() => '?').join(', ');
    const rows = db
      .prepare(
        `SELECT message_id, actor_type, actor_id, actor_name, emoji
         FROM message_reactions
         WHERE message_id IN (${ph})
         ORDER BY id ASC`
      )
      .all(...msgIds) as unknown as Array<{
      message_id: number;
      actor_type: string;
      actor_id: number;
      actor_name: string;
      emoji: string;
    }>;

    for (const r of rows) {
      let emojiMap = reactionsByMsg.get(r.message_id);
      if (!emojiMap) {
        emojiMap = new Map();
        reactionsByMsg.set(r.message_id, emojiMap);
      }
      const existing = emojiMap.get(r.emoji) || { count: 0, reactedByMe: false, actors: [] };
      existing.count += 1;
      if (r.actor_name && !existing.actors.includes(r.actor_name)) {
        existing.actors.push(r.actor_name);
      }
      if (r.actor_type === viewer.type && r.actor_id === viewer.id) {
        existing.reactedByMe = true;
      }
      emojiMap.set(r.emoji, existing);
    }

    // Batch load linked loan assessment cards for messages posted from Loan Calculator
    const assessRows = db
      .prepare(
        `SELECT id, posted_message_id, assessment_code, product_name, gross_amount,
                term_months, annual_rate_percent, net_proceeds, monthly_payment,
                decision_status, member_decision, member_decision_at, member_decision_note
         FROM loan_assessments
         WHERE posted_message_id IN (${ph})`
      )
      .all(...msgIds) as unknown as Array<LoanAssessmentMessageCard & { posted_message_id: number }>;

    for (const a of assessRows) {
      assessmentByMsg.set(Number(a.posted_message_id), {
        id: Number(a.id),
        assessment_code: String(a.assessment_code),
        product_name: String(a.product_name),
        gross_amount: Number(a.gross_amount),
        term_months: Number(a.term_months),
        annual_rate_percent: Number(a.annual_rate_percent),
        net_proceeds: Number(a.net_proceeds),
        monthly_payment: Number(a.monthly_payment),
        decision_status: String(a.decision_status),
        member_decision: (a.member_decision || 'pending') as 'pending' | 'approved' | 'declined',
        member_decision_at: a.member_decision_at ?? null,
        member_decision_note: String(a.member_decision_note || ''),
      });
    }

    // Batch load linked remittance release confirmation cards
    const remRows = db
      .prepare(
        `SELECT id, batch_id, message_id, voucher_number, gross_amount, transaction_fee,
                net_amount, reference_number, recipient_name, sender_name, remittance_channel,
                notes, created_at
         FROM remittance_confirmations
         WHERE message_id IN (${ph})`
      )
      .all(...msgIds) as unknown as Array<RemittanceConfirmationMessageCard & { message_id: number }>;

    for (const r of remRows) {
      remittanceByMsg.set(Number(r.message_id), {
        id: Number(r.id),
        batch_id: r.batch_id ? Number(r.batch_id) : null,
        voucher_number: String(r.voucher_number || ''),
        gross_amount: Number(r.gross_amount || 0),
        transaction_fee: Number(r.transaction_fee || 0),
        net_amount: Number(r.net_amount || 0),
        reference_number: String(r.reference_number || ''),
        recipient_name: String(r.recipient_name || ''),
        sender_name: String(r.sender_name || ''),
        remittance_channel: String(r.remittance_channel || ''),
        notes: String(r.notes || ''),
        created_at: String(r.created_at || ''),
      });
    }
  }

  return messages.map((m) => {
    const id = Number(m.id);
    const quoteId = m.reply_to_message_id ? Number(m.reply_to_message_id) : null;
    const emojiMap = reactionsByMsg.get(id);
    const reactions: MessageReactionGroup[] = emojiMap
      ? Array.from(emojiMap.entries()).map(([emoji, info]) => ({
          emoji,
          count: info.count,
          reactedByMe: info.reactedByMe,
          actors: info.actors,
        }))
      : [];
    return {
      ...m,
      replyTo: quoteId ? quoteMap.get(quoteId) || null : null,
      reactions,
      loanAssessment: assessmentByMsg.get(id) ?? null,
      remittanceConfirmation: remittanceByMsg.get(id) ?? null,
    };
  });
}

