import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import type { AppDb } from '../db/connection.ts';
import { withTransaction } from '../db/connection.ts';
import { buildFtsMatchQuery } from '../db/fts.ts';
import {
  generateSequentialCode,
  recordAuditLog,
  requireAuth,
  requirePermission,
} from '../middleware/auth.ts';
import { asyncHandler, HttpError } from '../middleware/errorHandler.ts';
import {
  exportRowsToCsv,
  exportRowsToXlsxBuffer,
  parseSpreadsheetBuffer,
} from '../security/spreadsheet.ts';
import {
  getBackgroundJob,
  startBackgroundJob,
  yieldToEventLoop,
} from '../services/backgroundJobs.ts';
import {
  getMessagingProviderStatus,
  sendEmail,
  sendSms,
} from '../services/messagingService.ts';

const VALID_CATEGORIES = [
  'announcements',
  'promotions',
  'loan_advisories',
  'general_assembly',
  'status_notices',
] as const;

const VALID_CHANNELS = ['sms', 'email', 'portal'] as const;

const broadcastUploadDir = path.join(os.tmpdir(), 'qpstempc-broadcast-uploads');
fs.mkdirSync(broadcastUploadDir, { recursive: true });

const upload = multer({
  dest: broadcastUploadDir,
  limits: { fileSize: 5 * 1024 * 1024 },
});

const GSM7_BASIC_RE =
  /^[@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&'()*+,\-./0-9:;<=>?¡A-ZÄÖÑÜ§¿a-zäöñüà^{}\\[~\]|€]*$/;

const SENSITIVE_BULK_RE =
  /\b(atm\s*pin|cvv|cvc|one[- ]time\s*(?:pin|passcode|password)|otp\s*[:#]?\s*\d{4,6}|password\s*[:=])\b/i;

export interface AudienceRule {
  field:
    | 'membership_status'
    | 'area_municipality'
    | 'district'
    | 'branch'
    | 'joined_within_days'
    | 'min_years_membership'
    | 'has_valid_mobile'
    | 'has_valid_email'
    | 'has_portal_account';
  operator: 'equals' | 'contains' | 'gte' | 'lte';
  value: string | number | boolean;
}

const audienceRuleSchema = z.object({
  field: z.enum([
    'membership_status',
    'area_municipality',
    'district',
    'branch',
    'joined_within_days',
    'min_years_membership',
    'has_valid_mobile',
    'has_valid_email',
    'has_portal_account',
  ]),
  operator: z.enum(['equals', 'contains', 'gte', 'lte']).default('equals'),
  value: z.union([z.string(), z.number(), z.boolean()]),
});

export function normalizePhilippineMobile(raw: string): { normalized: string; valid: boolean } {
  const trimmed = raw.trim();
  if (!trimmed) return { normalized: '', valid: false };
  const digits = trimmed.replace(/[^\d+]/g, '');
  if (/^\+639\d{9}$/.test(digits)) {
    return { normalized: digits, valid: true };
  }
  if (/^639\d{9}$/.test(digits)) {
    return { normalized: `+${digits}`, valid: true };
  }
  if (/^09\d{9}$/.test(digits)) {
    return { normalized: `+63${digits.slice(1)}`, valid: true };
  }
  if (/^9\d{9}$/.test(digits)) {
    return { normalized: `+63${digits}`, valid: true };
  }
  return { normalized: trimmed, valid: false };
}

export function normalizeEmail(raw: string): { normalized: string; valid: boolean } {
  const trimmed = raw.trim().toLowerCase();
  if (!trimmed) return { normalized: '', valid: false };
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
  return { normalized: trimmed, valid };
}

export function calculateSmsMetrics(text: string): {
  charCount: number;
  encoding: 'GSM-7' | 'Unicode';
  segments: number;
  maxPerSegment: number;
} {
  const body = text || '';
  if (!body.trim()) {
    return { charCount: 0, encoding: 'GSM-7', segments: 0, maxPerSegment: 160 };
  }
  const isGsm = GSM7_BASIC_RE.test(body);
  const charCount = body.length;
  if (isGsm) {
    const segments = charCount <= 160 ? 1 : Math.ceil(charCount / 153);
    return { charCount, encoding: 'GSM-7', segments, maxPerSegment: charCount <= 160 ? 160 : 153 };
  }
  const segments = charCount <= 70 ? 1 : Math.ceil(charCount / 67);
  return { charCount, encoding: 'Unicode', segments, maxPerSegment: charCount <= 70 ? 70 : 67 };
}

function getSmsUnitCost(db: AppDb): number {
  const row = db
    .prepare(`SELECT value FROM system_config WHERE key = 'sms_unit_cost_php'`)
    .get() as { value: string } | undefined;
  const parsed = Number(row?.value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0.56;
}

interface BroadcastContactRow {
  id: number;
  member_account_id: number | null;
  membership_number: string;
  full_name: string;
  mobile_number: string;
  email: string;
  membership_status: string;
  area_municipality: string;
  district: string;
  branch: string;
  admission_date: string;
  source: string;
  is_mobile_valid: number;
  is_email_valid: number;
}

interface OptOutRow {
  contact_id: number | null;
  member_account_id: number | null;
  mobile_number: string;
  email: string;
  category: string;
  channel: string;
}

function completedYearsSince(dateStr: string): number | null {
  if (!dateStr) return null;
  const parsed = Date.parse(dateStr);
  if (Number.isNaN(parsed)) return null;
  const start = new Date(parsed);
  const now = new Date();
  let years = now.getUTCFullYear() - start.getUTCFullYear();
  const monthDiff = now.getUTCMonth() - start.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && now.getUTCDate() < start.getUTCDate())) {
    years -= 1;
  }
  return Math.max(0, years);
}

function daysSince(dateStr: string): number | null {
  if (!dateStr) return null;
  const parsed = Date.parse(dateStr);
  if (Number.isNaN(parsed)) return null;
  return Math.floor((Date.now() - parsed) / (24 * 3600 * 1000));
}

function contactMatchesRule(c: BroadcastContactRow, rule: AudienceRule): boolean {
  const valStr = String(rule.value ?? '').trim().toLowerCase();
  switch (rule.field) {
    case 'membership_status':
      return c.membership_status.toLowerCase() === valStr;
    case 'area_municipality':
      return rule.operator === 'contains'
        ? c.area_municipality.toLowerCase().includes(valStr)
        : c.area_municipality.toLowerCase() === valStr;
    case 'district':
      return rule.operator === 'contains'
        ? c.district.toLowerCase().includes(valStr)
        : c.district.toLowerCase() === valStr;
    case 'branch':
      return rule.operator === 'contains'
        ? c.branch.toLowerCase().includes(valStr)
        : c.branch.toLowerCase() === valStr;
    case 'joined_within_days': {
      const days = daysSince(c.admission_date);
      const maxDays = Number(rule.value);
      return days !== null && Number.isFinite(maxDays) && days >= 0 && days <= maxDays;
    }
    case 'min_years_membership': {
      const yrs = completedYearsSince(c.admission_date);
      const minYrs = Number(rule.value);
      return yrs !== null && Number.isFinite(minYrs) && yrs >= minYrs;
    }
    case 'has_valid_mobile':
      return Boolean(c.is_mobile_valid) === (rule.value === true || valStr === 'true' || valStr === '1');
    case 'has_valid_email':
      return Boolean(c.is_email_valid) === (rule.value === true || valStr === 'true' || valStr === '1');
    case 'has_portal_account':
      return Boolean(c.member_account_id) === (rule.value === true || valStr === 'true' || valStr === '1');
    default:
      return false;
  }
}

interface ChannelOptOutSets {
  contactIds: Set<number>;
  memberAccountIds: Set<number>;
  mobiles: Set<string>;
  emails: Set<string>;
}

function emptyChannelOptOutSets(): ChannelOptOutSets {
  return {
    contactIds: new Set<number>(),
    memberAccountIds: new Set<number>(),
    mobiles: new Set<string>(),
    emails: new Set<string>(),
  };
}

function buildOptOutChecker(optOuts: OptOutRow[], category: string) {
  const byChannel: Record<'sms' | 'email' | 'portal', ChannelOptOutSets> = {
    sms: emptyChannelOptOutSets(),
    email: emptyChannelOptOutSets(),
    portal: emptyChannelOptOutSets(),
  };

  const addToSet = (target: ChannelOptOutSets, o: OptOutRow) => {
    if (o.contact_id) target.contactIds.add(o.contact_id);
    if (o.member_account_id) target.memberAccountIds.add(o.member_account_id);
    const mob = (o.mobile_number || '').trim();
    if (mob) target.mobiles.add(mob);
    const eml = (o.email || '').trim().toLowerCase();
    if (eml) target.emails.add(eml);
  };

  for (const o of optOuts) {
    if (o.category !== 'all' && o.category !== category) continue;
    if (o.channel === 'all') {
      addToSet(byChannel.sms, o);
      addToSet(byChannel.email, o);
      addToSet(byChannel.portal, o);
    } else if (o.channel === 'sms' || o.channel === 'email' || o.channel === 'portal') {
      addToSet(byChannel[o.channel], o);
    }
  }

  return (contact: BroadcastContactRow, channel: 'sms' | 'email' | 'portal'): boolean => {
    const sets = byChannel[channel];
    if (sets.contactIds.has(contact.id)) return true;
    if (contact.member_account_id && sets.memberAccountIds.has(contact.member_account_id)) return true;
    const mobile = contact.mobile_number.trim();
    if (mobile && sets.mobiles.has(mobile)) return true;
    const email = contact.email.trim().toLowerCase();
    if (email && sets.emails.has(email)) return true;
    return false;
  };
}

function isContactOptedOut(
  contact: BroadcastContactRow,
  optOuts: OptOutRow[],
  category: string,
  channel: 'sms' | 'email' | 'portal'
): boolean {
  const mobile = contact.mobile_number.trim();
  const email = contact.email.trim().toLowerCase();
  for (const o of optOuts) {
    const catMatch = o.category === 'all' || o.category === category;
    const chMatch = o.channel === 'all' || o.channel === channel;
    if (!catMatch || !chMatch) continue;
    if (o.contact_id && o.contact_id === contact.id) return true;
    if (o.member_account_id && contact.member_account_id && o.member_account_id === contact.member_account_id) {
      return true;
    }
    if (o.mobile_number && mobile && o.mobile_number === mobile) return true;
    if (o.email && email && o.email.toLowerCase() === email) return true;
  }
  return false;
}

function buildSqlRuleClause(
  rule: AudienceRule
): { clause: string; params: Array<string | number>; needsJsDateCheck?: boolean } {
  const valStr = String(rule.value ?? '').trim().toLowerCase();
  switch (rule.field) {
    case 'membership_status':
      return { clause: 'LOWER(membership_status) = ?', params: [valStr] };
    case 'area_municipality':
      return rule.operator === 'contains'
        ? { clause: 'LOWER(area_municipality) LIKE ?', params: [`%${valStr}%`] }
        : { clause: 'LOWER(area_municipality) = ?', params: [valStr] };
    case 'district':
      return rule.operator === 'contains'
        ? { clause: 'LOWER(district) LIKE ?', params: [`%${valStr}%`] }
        : { clause: 'LOWER(district) = ?', params: [valStr] };
    case 'branch':
      return rule.operator === 'contains'
        ? { clause: 'LOWER(branch) LIKE ?', params: [`%${valStr}%`] }
        : { clause: 'LOWER(branch) = ?', params: [valStr] };
    case 'has_valid_mobile': {
      const truthy = rule.value === true || valStr === 'true' || valStr === '1';
      return { clause: 'is_mobile_valid = ?', params: [truthy ? 1 : 0] };
    }
    case 'has_valid_email': {
      const truthy = rule.value === true || valStr === 'true' || valStr === '1';
      return { clause: 'is_email_valid = ?', params: [truthy ? 1 : 0] };
    }
    case 'has_portal_account': {
      const truthy = rule.value === true || valStr === 'true' || valStr === '1';
      return { clause: truthy ? 'member_account_id IS NOT NULL' : 'member_account_id IS NULL', params: [] };
    }
    case 'joined_within_days':
    case 'min_years_membership':
      // Pre-prune empty admission dates in SQL, then apply exact UTC anniversary/day check in JS
      return { clause: "admission_date != ''", params: [], needsJsDateCheck: true };
    default:
      return { clause: '1 = 0', params: [] };
  }
}

function evaluateAudience(
  db: AppDb,
  logic: 'AND' | 'OR',
  rules: AudienceRule[],
  category: string,
  channels: Array<'sms' | 'email' | 'portal'>
) {
  let candidates: BroadcastContactRow[];
  let needsJsDateCheck = false;

  if (rules.length === 0) {
    candidates = db
      .prepare(`SELECT * FROM broadcast_contacts ORDER BY full_name ASC`)
      .all() as unknown as BroadcastContactRow[];
  } else {
    const built = rules.map(buildSqlRuleClause);
    needsJsDateCheck = built.some((b) => b.needsJsDateCheck);
    const joiner = logic === 'OR' ? ' OR ' : ' AND ';
    const whereSql = built.map((b) => `(${b.clause})`).join(joiner);
    const params = built.flatMap((b) => b.params);
    candidates = db
      .prepare(`SELECT * FROM broadcast_contacts WHERE ${whereSql} ORDER BY full_name ASC`)
      .all(...params) as unknown as BroadcastContactRow[];
  }

  const matched =
    rules.length === 0 || !needsJsDateCheck
      ? candidates
      : candidates.filter((c) =>
          logic === 'OR'
            ? rules.some((r) => contactMatchesRule(c, r))
            : rules.every((r) => contactMatchesRule(c, r))
        );

  const optOuts = db
    .prepare(
      `SELECT contact_id, member_account_id, mobile_number, email, category, channel
       FROM broadcast_opt_outs
       WHERE category IN ('all', ?)`
    )
    .all(category) as unknown as OptOutRow[];

  const isOptedOut = buildOptOutChecker(optOuts, category);

  // Deduplicate by membership_number / member_account_id / mobile / email so a member receives at most once
  const seenKeys = new Set<string>();
  const deduplicated: BroadcastContactRow[] = [];
  for (const c of matched) {
    const dedupKey =
      (c.member_account_id ? `acct:${c.member_account_id}` : '') ||
      (c.membership_number ? `mem:${c.membership_number.toLowerCase()}` : '') ||
      (c.mobile_number ? `mob:${c.mobile_number}` : '') ||
      (c.email ? `eml:${c.email.toLowerCase()}` : '') ||
      `id:${c.id}`;
    if (seenKeys.has(dedupKey)) continue;
    seenKeys.add(dedupKey);
    deduplicated.push(c);
  }

  const wantsSms = channels.includes('sms');
  const wantsEmail = channels.includes('email');
  const wantsPortal = channels.includes('portal');

  let smsEligible = 0;
  let emailEligible = 0;
  let portalEligible = 0;
  let suppressedOptOut = 0;
  const reachableRecipients: BroadcastContactRow[] = [];

  for (const c of deduplicated) {
    const smsOptOut = wantsSms && Boolean(c.is_mobile_valid) && isOptedOut(c, 'sms');
    const emailOptOut = wantsEmail && Boolean(c.is_email_valid) && isOptedOut(c, 'email');
    const portalOptOut = wantsPortal && Boolean(c.member_account_id) && isOptedOut(c, 'portal');

    const canSms = wantsSms && Boolean(c.is_mobile_valid) && !smsOptOut;
    const canEmail = wantsEmail && Boolean(c.is_email_valid) && !emailOptOut;
    const canPortal = wantsPortal && Boolean(c.member_account_id) && !portalOptOut;

    if (canSms) smsEligible += 1;
    if (canEmail) emailEligible += 1;
    if (canPortal) portalEligible += 1;
    if ((smsOptOut || emailOptOut || portalOptOut) && !canSms && !canEmail && !canPortal) {
      suppressedOptOut += 1;
    }
    if (canSms || canEmail || canPortal) reachableRecipients.push(c);
  }

  return {
    totalMatched: matched.length,
    deduplicatedCount: deduplicated.length,
    reachableCount: reachableRecipients.length,
    smsEligible,
    emailEligible,
    portalEligible,
    suppressedOptOut,
    contacts: deduplicated,
    optOuts,
    isOptedOut,
    sampleRecipients: reachableRecipients.slice(0, 12).map((c) => ({
      id: c.id,
      full_name: c.full_name,
      membership_number: c.membership_number,
      mobile_number: c.mobile_number,
      email: c.email,
      branch: c.branch,
      district: c.district,
      area_municipality: c.area_municipality,
      membership_status: c.membership_status,
      has_portal: Boolean(c.member_account_id),
    })),
  };
}

function suggestMapping(headers: string[]): Record<string, string> {
  const mapping: Record<string, string> = {};
  const matchers: Array<[string, RegExp]> = [
    ['full_name', /^(full[_\s-]?name|member[_\s-]?name|name)$/i],
    ['membership_number', /^(membership[_\s-]?(no|num|number)|member[_\s-]?(id|no|code)|mem_?no)$/i],
    ['mobile_number', /^(mobile|mobile[_\s-]?(no|number)|phone|cell|contact[_\s-]?no)$/i],
    ['email', /^(email|e-?mail|email[_\s-]?address)$/i],
    ['membership_status', /^(status|membership[_\s-]?status|member[_\s-]?status)$/i],
    ['area_municipality', /^(area|municipality|city|town|location)$/i],
    ['district', /^(district|school[_\s-]?district|division)$/i],
    ['branch', /^(branch|office|branch[_\s-]?office|satellite)$/i],
    ['admission_date', /^(admission[_\s-]?date|joined[_\s-]?date|date[_\s-]?joined|membership[_\s-]?date)$/i],
  ];
  for (const [target, re] of matchers) {
    const found = headers.find((h) => re.test(h.trim()));
    if (found) mapping[target] = found;
  }
  return mapping;
}

function syncPortalMembersToBroadcastContacts(db: AppDb): { inserted: number; updated: number } {
  const members = db
    .prepare(
      `SELECT id, member_code, full_name, membership_number, mobile_number, email,
              branch_or_office, address, account_status, created_at
       FROM member_accounts`
    )
    .all() as Array<{
    id: number;
    member_code: string;
    full_name: string;
    membership_number: string;
    mobile_number: string;
    email: string | null;
    branch_or_office: string;
    address: string;
    account_status: string;
    created_at: string;
  }>;

  let inserted = 0;
  let updated = 0;

  withTransaction(db, () => {
    for (const m of members) {
      const mob = normalizePhilippineMobile(m.mobile_number || '');
      const eml = normalizeEmail(m.email || '');
      const status =
        m.account_status === 'verified_member'
          ? 'active'
          : m.account_status === 'suspended'
            ? 'inactive'
            : 'pending';
      const admissionDate = (m.created_at || '').slice(0, 10);
      // Extract municipality/area hint from branch or address
      const branch = m.branch_or_office || 'Lucena Main Office';
      const area =
        branch.includes('Tayabas')
          ? 'Tayabas City'
          : branch.includes('Sariaya')
            ? 'Sariaya'
            : branch.includes('Pagbilao')
              ? 'Pagbilao'
              : branch.includes('Candelaria')
                ? 'Candelaria'
                : branch.includes('Gumaca')
                  ? 'Gumaca'
                  : 'Lucena City';
      const district = branch.includes('District') ? branch : `${area} District`;

      const existing = db
        .prepare(
          `SELECT id FROM broadcast_contacts
           WHERE member_account_id = ?
              OR (? != '' AND lower(membership_number) = lower(?))
              OR (? != '' AND mobile_number = ?)
           LIMIT 1`
        )
        .get(m.id, m.membership_number, m.membership_number, mob.normalized, mob.normalized) as
        | { id: number }
        | undefined;

      if (existing) {
        db.prepare(
          `UPDATE broadcast_contacts
           SET member_account_id = ?,
               membership_number = CASE WHEN ? != '' THEN ? ELSE membership_number END,
               full_name = ?,
               mobile_number = CASE WHEN ? != '' THEN ? ELSE mobile_number END,
               email = CASE WHEN ? != '' THEN ? ELSE email END,
               membership_status = ?,
               branch = CASE WHEN branch = '' THEN ? ELSE branch END,
               area_municipality = CASE WHEN area_municipality = '' THEN ? ELSE area_municipality END,
               district = CASE WHEN district = '' THEN ? ELSE district END,
               admission_date = CASE WHEN admission_date = '' THEN ? ELSE admission_date END,
               is_mobile_valid = CASE WHEN ? != '' THEN ? ELSE is_mobile_valid END,
               is_email_valid = CASE WHEN ? != '' THEN ? ELSE is_email_valid END,
               updated_at = datetime('now')
           WHERE id = ?`
        ).run(
          m.id,
          m.membership_number,
          m.membership_number,
          m.full_name,
          mob.normalized,
          mob.normalized,
          eml.normalized,
          eml.normalized,
          status,
          branch,
          area,
          district,
          admissionDate,
          mob.normalized,
          mob.valid ? 1 : 0,
          eml.normalized,
          eml.valid ? 1 : 0,
          existing.id
        );
        updated += 1;
      } else {
        db.prepare(
          `INSERT INTO broadcast_contacts (
            member_account_id, membership_number, full_name, mobile_number, email,
            membership_status, area_municipality, district, branch, admission_date,
            source, is_mobile_valid, is_email_valid
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'portal_sync', ?, ?)`
        ).run(
          m.id,
          m.membership_number || m.member_code,
          m.full_name,
          mob.normalized,
          eml.normalized,
          status,
          area,
          district,
          branch,
          admissionDate,
          mob.valid ? 1 : 0,
          eml.valid ? 1 : 0
        );
        inserted += 1;
      }
    }
  });

  return { inserted, updated };
}

export interface BroadcastDispatchSummary {
  portalDelivered: number;
  smsSent: number;
  smsFailed?: number;
  smsUnconfigured: number;
  emailSent: number;
  emailFailed?: number;
  emailUnconfigured: number;
  suppressedOptOut: number;
  totalSegments: number;
  totalCostPhp: number;
}

interface PreparedCampaignDispatch {
  id: number;
  campaign: Record<string, unknown>;
  prevStatus: string;
  channels: Array<'sms' | 'email' | 'portal'>;
  category: string;
  evalRes: ReturnType<typeof evaluateAudience>;
  smsMetrics: ReturnType<typeof calculateSmsMetrics>;
  unitCost: number;
}

function prepareCampaignDispatch(db: AppDb, id: number): PreparedCampaignDispatch {
  const campaign = db
    .prepare('SELECT * FROM broadcast_campaigns WHERE id = ?')
    .get(id) as Record<string, unknown> | undefined;
  if (!campaign) throw new HttpError(404, 'Campaign not found.', 'NOT_FOUND');
  const prevStatus = String(campaign.status);
  if (!['approved', 'scheduled'].includes(prevStatus)) {
    throw new HttpError(
      400,
      'Campaign must be approved (or scheduled) by an authorized approver before dispatching.',
      'APPROVAL_REQUIRED'
    );
  }

  const channels = JSON.parse(String(campaign.channels_json || '["portal"]')) as Array<'sms' | 'email' | 'portal'>;
  const rules = JSON.parse(String(campaign.audience_rules_json || '[]')) as AudienceRule[];
  const logic = campaign.audience_logic === 'OR' ? 'OR' : 'AND';
  const category = String(campaign.category || 'announcements');

  const evalRes = evaluateAudience(db, logic, rules, category, channels);
  const smsMetrics = calculateSmsMetrics(String(campaign.sms_body || ''));
  const unitCost = Number(campaign.sms_rate_php || getSmsUnitCost(db));

  return { id, campaign, prevStatus, channels, category, evalRes, smsMetrics, unitCost };
}

async function executePreparedCampaignDispatch(
  db: AppDb,
  prepared: PreparedCampaignDispatch,
  actor: { actorId: number | null; actorEmail: string; clientIp: string },
  options: { runAsync: boolean; auditAction?: string; onProgress?: (processed: number, total: number) => void }
): Promise<BroadcastDispatchSummary> {
  const { id, campaign, prevStatus, channels, category, evalRes, smsMetrics, unitCost } = prepared;
  const providerStatus = getMessagingProviderStatus();
  const smsConfigured = providerStatus.sms.configured;
  const emailConfigured = providerStatus.email.configured;

  const counts: BroadcastDispatchSummary = {
    portalDelivered: 0,
    smsSent: 0,
    smsFailed: 0,
    smsUnconfigured: 0,
    emailSent: 0,
    emailFailed: 0,
    emailUnconfigured: 0,
    suppressedOptOut: 0,
    totalSegments: 0,
    totalCostPhp: 0,
  };

  const insertDelivery = db.prepare(
    `INSERT INTO broadcast_deliveries (
      campaign_id, contact_id, member_account_id, recipient_name, recipient_target,
      channel, status, sms_segments, cost_php, failure_reason, is_test
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
  );
  const insertPortalNotif = db.prepare(
    `INSERT INTO member_notifications (member_id, title, body, category, link_path, is_read)
     VALUES (?, ?, ?, ?, '/portal/announcements', 0)`
  );

  const totalRecipients = evalRes.contacts.length;
  const CHUNK_SIZE = 150;
  const smsText = String(campaign.sms_body || '');
  const emailSubject = String(campaign.subject || campaign.title || 'QPSTEMPC Notice');
  const emailText = String(campaign.email_body || campaign.portal_body || smsText);

  try {
    for (let start = 0; start < totalRecipients; start += CHUNK_SIZE) {
      const chunk = evalRes.contacts.slice(start, start + CHUNK_SIZE);

      // Dispatch outbound SMS/Email network calls OUTSIDE the synchronous SQLite transaction
      const smsOutcomes = new Map<number, { status: 'sent' | 'failed' | 'provider_unconfigured'; error: string }>();
      const emailOutcomes = new Map<number, { status: 'sent' | 'failed' | 'provider_unconfigured'; error: string }>();

      if (channels.includes('sms') && smsConfigured) {
        for (const c of chunk) {
          if (c.is_mobile_valid && !evalRes.isOptedOut(c, 'sms')) {
            const res = await sendSms({
              to: c.mobile_number,
              message: smsText,
              purpose: 'broadcast',
            });
            smsOutcomes.set(c.id, { status: res.status, error: res.error || '' });
          }
        }
      }

      if (channels.includes('email') && emailConfigured) {
        for (const c of chunk) {
          if (c.is_email_valid && !evalRes.isOptedOut(c, 'email')) {
            const res = await sendEmail({
              to: c.email,
              subject: emailSubject,
              text: emailText,
            });
            emailOutcomes.set(c.id, { status: res.status, error: res.error || '' });
          }
        }
      }

      withTransaction(db, () => {
        for (const c of chunk) {
          if (channels.includes('portal') && c.member_account_id) {
            if (evalRes.isOptedOut(c, 'portal')) {
              insertDelivery.run(
                id,
                c.id,
                c.member_account_id,
                c.full_name,
                `Portal #${c.member_account_id}`,
                'portal',
                'suppressed_opt_out',
                0,
                0,
                'Member opted out of this category'
              );
              counts.suppressedOptOut += 1;
            } else {
              insertPortalNotif.run(
                c.member_account_id,
                String(campaign.subject || campaign.title),
                String(campaign.portal_body),
                category
              );
              insertDelivery.run(
                id,
                c.id,
                c.member_account_id,
                c.full_name,
                `Portal #${c.member_account_id}`,
                'portal',
                'delivered',
                0,
                0,
                ''
              );
              counts.portalDelivered += 1;
            }
          }

          if (channels.includes('sms') && c.is_mobile_valid) {
            if (evalRes.isOptedOut(c, 'sms')) {
              insertDelivery.run(
                id,
                c.id,
                c.member_account_id,
                c.full_name,
                c.mobile_number,
                'sms',
                'suppressed_opt_out',
                0,
                0,
                'Member opted out of SMS'
              );
              counts.suppressedOptOut += 1;
            } else if (smsConfigured) {
              const out = smsOutcomes.get(c.id) ?? { status: 'failed', error: 'Dispatch skipped' };
              const cost = out.status === 'sent' ? Number((smsMetrics.segments * unitCost).toFixed(2)) : 0;
              insertDelivery.run(
                id,
                c.id,
                c.member_account_id,
                c.full_name,
                c.mobile_number,
                'sms',
                out.status,
                smsMetrics.segments,
                cost,
                out.error
              );
              if (out.status === 'sent') {
                counts.smsSent += 1;
                counts.totalSegments += smsMetrics.segments;
                counts.totalCostPhp = Number((counts.totalCostPhp + cost).toFixed(2));
              } else {
                counts.smsFailed = (counts.smsFailed || 0) + 1;
              }
            } else {
              insertDelivery.run(
                id,
                c.id,
                c.member_account_id,
                c.full_name,
                c.mobile_number,
                'sms',
                'provider_unconfigured',
                smsMetrics.segments,
                0,
                'SMS gateway not configured (set PHILSMS_API_TOKEN or M360_APP_KEY)'
              );
              counts.smsUnconfigured += 1;
            }
          }

          if (channels.includes('email') && c.is_email_valid) {
            if (evalRes.isOptedOut(c, 'email')) {
              insertDelivery.run(
                id,
                c.id,
                c.member_account_id,
                c.full_name,
                c.email,
                'email',
                'suppressed_opt_out',
                0,
                0,
                'Member opted out of email'
              );
              counts.suppressedOptOut += 1;
            } else if (emailConfigured) {
              const out = emailOutcomes.get(c.id) ?? { status: 'failed', error: 'Dispatch skipped' };
              insertDelivery.run(
                id,
                c.id,
                c.member_account_id,
                c.full_name,
                c.email,
                'email',
                out.status,
                0,
                0,
                out.error
              );
              if (out.status === 'sent') {
                counts.emailSent += 1;
              } else {
                counts.emailFailed = (counts.emailFailed || 0) + 1;
              }
            } else {
              insertDelivery.run(
                id,
                c.id,
                c.member_account_id,
                c.full_name,
                c.email,
                'email',
                'provider_unconfigured',
                0,
                0,
                'Email provider not configured (set RESEND_API_KEY or SMTP_HOST)'
              );
              counts.emailUnconfigured += 1;
            }
          }
        }
      });

      const processedSoFar = Math.min(start + chunk.length, totalRecipients);
      if (options.onProgress) {
        options.onProgress(processedSoFar, totalRecipients);
      }
      if (options.runAsync && processedSoFar < totalRecipients) {
        await yieldToEventLoop();
      }
    }

    db.prepare(
      `UPDATE broadcast_campaigns
       SET status = 'sent', sent_at = datetime('now'), sent_by = ?, updated_at = datetime('now')
       WHERE id = ?`
    ).run(actor.actorId, id);
  } catch (err) {
    if (options.runAsync) {
      db.prepare(
        `UPDATE broadcast_campaigns SET status = ?, updated_at = datetime('now') WHERE id = ?`
      ).run(prevStatus, id);
    }
    throw err;
  }

  recordAuditLog(db, {
    actorId: actor.actorId,
    actorEmail: actor.actorEmail,
    action: options.auditAction || 'BROADCAST_CAMPAIGN_DISPATCHED',
    entityType: 'broadcast_campaign',
    entityId: id,
    details: { campaignCode: campaign.campaign_code, ...counts },
    ipAddress: actor.clientIp,
    severity: 'security',
  });

  return counts;
}

export async function dispatchScheduledCampaign(
  db: AppDb,
  campaignId: number
): Promise<BroadcastDispatchSummary | null> {
  const prepared = prepareCampaignDispatch(db, campaignId);
  if (prepared.prevStatus !== 'scheduled') return null;

  // Atomically claim the scheduled campaign so concurrent sweeps cannot double-send
  const claim = db
    .prepare(
      `UPDATE broadcast_campaigns
       SET status = 'sending', updated_at = datetime('now')
       WHERE id = ? AND status = 'scheduled'`
    )
    .run(campaignId);
  if (claim.changes === 0) return null;

  const approverId = prepared.campaign.approver_id ? Number(prepared.campaign.approver_id) : null;
  return executePreparedCampaignDispatch(
    db,
    prepared,
    {
      actorId: approverId,
      actorEmail: 'scheduler@qpstempc.local',
      clientIp: '127.0.0.1',
    },
    { runAsync: true, auditAction: 'BROADCAST_CAMPAIGN_AUTO_DISPATCHED' }
  );
}

export function createBroadcastsRouter(db: AppDb): Router {
  const router = Router();
  router.use(requireAuth(db));

  /* ===================== OVERVIEW & PROVIDER STATUS ===================== */

  router.get(
    '/overview',
    requirePermission('broadcasts.read'),
    asyncHandler((_req, res) => {
      // Auto-sync portal accounts into broadcast directory on first view if empty
      const contactCount = (
        db.prepare('SELECT COUNT(*) as c FROM broadcast_contacts').get() as { c: number }
      ).c;
      if (contactCount === 0) {
        syncPortalMembersToBroadcastContacts(db);
      }

      const smsUnitCostPhp = getSmsUnitCost(db);
      const stats = db
        .prepare(
          `SELECT
             (SELECT COUNT(*) FROM broadcast_contacts) as totalContacts,
             (SELECT COUNT(*) FROM broadcast_contacts WHERE membership_status = 'active') as activeContacts,
             (SELECT COUNT(*) FROM broadcast_contacts WHERE is_mobile_valid = 1) as validMobileContacts,
             (SELECT COUNT(*) FROM broadcast_contacts WHERE is_email_valid = 1) as validEmailContacts,
             (SELECT COUNT(*) FROM broadcast_contacts WHERE member_account_id IS NOT NULL) as portalLinkedContacts,
             (SELECT COUNT(*) FROM broadcast_opt_outs) as permanentOptOuts,
             (SELECT COUNT(*) FROM broadcast_audiences) as savedAudiences,
             (SELECT COUNT(*) FROM broadcast_campaigns) as totalCampaigns,
             (SELECT COUNT(*) FROM broadcast_campaigns WHERE status = 'pending_approval') as pendingApprovalCampaigns,
             (SELECT COUNT(*) FROM broadcast_campaigns WHERE status = 'sent') as sentCampaigns,
             (SELECT COUNT(*) FROM broadcast_status_notices) as statusNoticesSent,
             (SELECT COUNT(*) FROM broadcast_deliveries WHERE channel = 'portal' AND status = 'delivered' AND is_test = 0) as portalDelivered,
             (SELECT COALESCE(SUM(sms_segments), 0) FROM broadcast_deliveries WHERE channel = 'sms' AND is_test = 0 AND status IN ('sent', 'delivered')) as smsSegmentsSent,
             (SELECT COALESCE(SUM(cost_php), 0) FROM broadcast_deliveries WHERE channel = 'sms' AND is_test = 0 AND status IN ('sent', 'delivered')) as smsSpendPhp`
        )
        .get() as Record<string, number>;

      const distinctAreas = db
        .prepare(`SELECT DISTINCT area_municipality FROM broadcast_contacts WHERE area_municipality != '' ORDER BY area_municipality ASC`)
        .all() as Array<{ area_municipality: string }>;
      const distinctDistricts = db
        .prepare(`SELECT DISTINCT district FROM broadcast_contacts WHERE district != '' ORDER BY district ASC`)
        .all() as Array<{ district: string }>;
      const distinctBranches = db
        .prepare(`SELECT DISTINCT branch FROM broadcast_contacts WHERE branch != '' ORDER BY branch ASC`)
        .all() as Array<{ branch: string }>;

      const messagingProviders = getMessagingProviderStatus();
      res.json({
        stats,
        smsUnitCostPhp,
        providers: {
          portal: { status: 'active', label: 'QPSTEMPC LINK Member Portal (Built-In Instant Delivery)' },
          sms: {
            status: messagingProviders.sms.configured ? 'configured' : 'unconfigured',
            provider: messagingProviders.sms.provider,
            label: messagingProviders.sms.configured
              ? `${messagingProviders.sms.providerLabel} Connected`
              : 'SMS Gateway Ready (Set PHILSMS_API_TOKEN or M360_APP_KEY to enable live SMS)',
          },
          email: {
            status: messagingProviders.email.configured ? 'configured' : 'unconfigured',
            provider: messagingProviders.email.provider,
            label: messagingProviders.email.configured
              ? `${messagingProviders.email.providerLabel} Connected`
              : 'Email Adapter Ready (Set RESEND_API_KEY or SMTP_HOST to enable live Email)',
          },
        },
        filterOptions: {
          areas: distinctAreas.map((r) => r.area_municipality),
          districts: distinctDistricts.map((r) => r.district),
          branches: distinctBranches.map((r) => r.branch),
        },
      });
    })
  );

  /* ===================== CONTACTS DIRECTORY, SYNC & CSV/XLSX IMPORT ===================== */

  router.post(
    '/contacts/sync-portal',
    requirePermission('broadcasts.write'),
    asyncHandler((req, res) => {
      const result = syncPortalMembersToBroadcastContacts(db);
      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'BROADCAST_PORTAL_SYNC',
        entityType: 'broadcast_contact',
        details: result,
        ipAddress: req.clientIp,
      });
      res.json(result);
    })
  );

  router.get(
    '/jobs/:jobId',
    requirePermission('broadcasts.read'),
    asyncHandler((req, res) => {
      const job = getBackgroundJob(String(req.params.jobId || ''));
      if (!job) {
        throw new HttpError(404, 'Background job not found or expired.', 'JOB_NOT_FOUND');
      }
      if (job.createdBy !== req.user!.id && req.user!.roleCode !== 'sys_admin') {
        throw new HttpError(403, 'You do not have access to this background job.', 'FORBIDDEN');
      }
      res.json({ job });
    })
  );

  router.get(
    '/contacts',
    requirePermission('broadcasts.read'),
    asyncHandler((req, res) => {
      const q = String(req.query.q || '').trim().toLowerCase();
      const status = String(req.query.status || '').trim();
      const branch = String(req.query.branch || '').trim();
      const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 500);
      const offset = Math.max(Number(req.query.offset) || 0, 0);

      const where: string[] = ['1 = 1'];
      const params: Array<string | number> = [];
      if (q) {
        const ftsQuery = buildFtsMatchQuery(q);
        if (ftsQuery) {
          where.push(
            `(bc.id IN (SELECT rowid FROM broadcast_contacts_fts WHERE broadcast_contacts_fts MATCH ?)
              OR lower(bc.mobile_number) LIKE ?
              OR lower(bc.membership_number) LIKE ?)`
          );
          params.push(ftsQuery, `%${q}%`, `%${q}%`);
        } else {
          where.push(
            '(lower(bc.full_name) LIKE ? OR lower(bc.membership_number) LIKE ? OR lower(bc.mobile_number) LIKE ? OR lower(bc.email) LIKE ? OR lower(bc.area_municipality) LIKE ? OR lower(bc.district) LIKE ?)'
          );
          params.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
        }
      }
      if (status) {
        where.push('bc.membership_status = ?');
        params.push(status);
      }
      if (branch) {
        where.push('bc.branch = ?');
        params.push(branch);
      }

      const total = (
        db
          .prepare(`SELECT COUNT(*) as c FROM broadcast_contacts bc WHERE ${where.join(' AND ')}`)
          .get(...params) as { c: number }
      ).c;

      const contacts = db
        .prepare(
          `SELECT bc.*,
                  (SELECT COUNT(*) FROM broadcast_opt_outs o
                   WHERE o.contact_id = bc.id
                      OR (o.mobile_number != '' AND o.mobile_number = bc.mobile_number)
                      OR (o.email != '' AND lower(o.email) = lower(bc.email))) as opt_out_count
           FROM broadcast_contacts bc
           WHERE ${where.join(' AND ')}
           ORDER BY bc.full_name ASC
           LIMIT ? OFFSET ?`
        )
        .all(...params, limit, offset);

      res.json({ contacts, total, limit, offset });
    })
  );

  router.get(
    '/contacts/export',
    requirePermission('broadcasts.read'),
    requirePermission('reports.export'),
    asyncHandler(async (req, res) => {
      const format = String(req.query.format || 'csv').toLowerCase();
      const rows = db
        .prepare(
          `SELECT membership_number, full_name, membership_status, area_municipality, district, branch,
                  admission_date, mobile_number, is_mobile_valid, email, is_email_valid, source, updated_at
           FROM broadcast_contacts
           ORDER BY full_name ASC`
        )
        .all() as Array<Record<string, unknown>>;

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'BROADCAST_CONTACTS_EXPORTED',
        entityType: 'broadcast_contact',
        details: { format, rowCount: rows.length },
        ipAddress: req.clientIp,
        severity: 'security',
      });

      if (format === 'xlsx') {
        const buf = await exportRowsToXlsxBuffer(rows, 'Member Contacts');
        res.setHeader(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        );
        res.setHeader('Content-Disposition', 'attachment; filename="qpstempc_broadcast_contacts.xlsx"');
        res.send(buf);
        return;
      }
      const csv = exportRowsToCsv(rows);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="qpstempc_broadcast_contacts.csv"');
      res.send(csv);
    })
  );

  router.post(
    '/contacts/import/preview',
    requirePermission('broadcasts.write'),
    upload.single('file'),
    asyncHandler(async (req, res) => {
      const uploadedFile = req.file;
      if (!uploadedFile) throw new HttpError(400, 'Please upload a .csv or .xlsx member roster file.', 'FILE_REQUIRED');
      let rows: Array<Record<string, unknown>>;
      try {
        const buf = fs.readFileSync(uploadedFile.path);
        rows = await parseSpreadsheetBuffer(buf, uploadedFile.originalname, 10_000);
      } finally {
        fs.rmSync(uploadedFile.path, { force: true });
      }
      if (rows.length === 0) {
        throw new HttpError(400, 'No data rows found in the uploaded spreadsheet.', 'EMPTY_FILE');
      }
      const headers = Object.keys(rows[0]);
      res.json({
        filename: uploadedFile.originalname,
        totalRows: rows.length,
        headers,
        suggestedMapping: suggestMapping(headers),
        sampleRows: rows.slice(0, 5),
      });
    })
  );

  router.post(
    '/contacts/import/commit',
    requirePermission('broadcasts.write'),
    upload.single('file'),
    asyncHandler(async (req, res) => {
      const uploadedFile = req.file;
      if (!uploadedFile) throw new HttpError(400, 'Please upload a .csv or .xlsx member roster file.', 'FILE_REQUIRED');
      let mapping: Record<string, string> = {};
      let rows: Array<Record<string, unknown>>;
      try {
        if (req.body.fieldMapping) {
          try {
            mapping = JSON.parse(String(req.body.fieldMapping)) as Record<string, string>;
          } catch {
            throw new HttpError(400, 'Invalid fieldMapping JSON.', 'INVALID_MAPPING');
          }
        }
        const buf = fs.readFileSync(uploadedFile.path);
        rows = await parseSpreadsheetBuffer(buf, uploadedFile.originalname, 10_000);
      } finally {
        fs.rmSync(uploadedFile.path, { force: true });
      }
      if (rows.length === 0) {
        throw new HttpError(400, 'No data rows found in the uploaded spreadsheet.', 'EMPTY_FILE');
      }

      const headers = Object.keys(rows[0]);
      if (Object.keys(mapping).length === 0) {
        mapping = suggestMapping(headers);
      }

      const sourceType = uploadedFile.originalname.toLowerCase().endsWith('.xlsx') ? 'xlsx' : 'csv';
      const sourceLabel = sourceType === 'xlsx' ? 'xlsx_import' : 'csv_import';

      const getVal = (row: Record<string, unknown>, key: string): string => {
        const col = mapping[key];
        if (!col) return '';
        return String(row[col] ?? '').trim();
      };

      const originalFilename = uploadedFile.originalname;
      const actorId = req.user!.id;
      const actorEmail = req.user!.email;
      const clientIp = req.clientIp;
      const runAsync = req.query.async === '1' || req.query.async === 'true';

      const processImport = async (onProgress?: (processed: number, total: number) => void) => {
        const seenInBatch = new Set<string>();
        const existingOptOuts = db
          .prepare(`SELECT mobile_number, email FROM broadcast_opt_outs`)
          .all() as Array<{ mobile_number: string; email: string }>;
        const optedOutMobiles = new Set(existingOptOuts.map((o) => o.mobile_number).filter(Boolean));
        const optedOutEmails = new Set(existingOptOuts.map((o) => o.email.toLowerCase()).filter(Boolean));

        let importedCount = 0;
        let updatedCount = 0;
        let duplicateCount = 0;
        let invalidContactCount = 0;
        let skippedOptOutCount = 0;

        const findPortalAcctStmt = db.prepare(
          `SELECT id FROM member_accounts
           WHERE (? != '' AND lower(membership_number) = lower(?))
              OR (? != '' AND mobile_number = ?)
              OR (? != '' AND lower(email) = lower(?))
           LIMIT 1`
        );
        const findContactStmt = db.prepare(
          `SELECT id FROM broadcast_contacts
           WHERE (? != '' AND lower(membership_number) = lower(?))
              OR (? != '' AND mobile_number = ?)
              OR (? != '' AND lower(email) = lower(?))
           LIMIT 1`
        );
        const updateContactStmt = db.prepare(
          `UPDATE broadcast_contacts
           SET member_account_id = COALESCE(member_account_id, ?),
               membership_number = CASE WHEN ? != '' THEN ? ELSE membership_number END,
               full_name = ?,
               mobile_number = CASE WHEN ? != '' THEN ? ELSE mobile_number END,
               email = CASE WHEN ? != '' THEN ? ELSE email END,
               membership_status = ?,
               area_municipality = CASE WHEN ? != '' THEN ? ELSE area_municipality END,
               district = CASE WHEN ? != '' THEN ? ELSE district END,
               branch = CASE WHEN ? != '' THEN ? ELSE branch END,
               admission_date = CASE WHEN ? != '' THEN ? ELSE admission_date END,
               is_mobile_valid = CASE WHEN ? != '' THEN ? ELSE is_mobile_valid END,
               is_email_valid = CASE WHEN ? != '' THEN ? ELSE is_email_valid END,
               updated_at = datetime('now')
           WHERE id = ?`
        );
        const insertContactStmt = db.prepare(
          `INSERT INTO broadcast_contacts (
            member_account_id, membership_number, full_name, mobile_number, email,
            membership_status, area_municipality, district, branch, admission_date,
            source, is_mobile_valid, is_email_valid
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        );

        const CHUNK_SIZE = 150;
        for (let start = 0; start < rows.length; start += CHUNK_SIZE) {
          const chunk = rows.slice(start, start + CHUNK_SIZE);
          withTransaction(db, () => {
            for (const row of chunk) {
              const fullName = getVal(row, 'full_name');
              if (!fullName) continue;

              const membershipNumber = getVal(row, 'membership_number');
              const mob = normalizePhilippineMobile(getVal(row, 'mobile_number'));
              const eml = normalizeEmail(getVal(row, 'email'));

              if ((getVal(row, 'mobile_number') && !mob.valid) || (getVal(row, 'email') && !eml.valid)) {
                invalidContactCount += 1;
              }

              if (
                (mob.normalized && optedOutMobiles.has(mob.normalized)) ||
                (eml.normalized && optedOutEmails.has(eml.normalized))
              ) {
                skippedOptOutCount += 1;
              }

              const batchKey =
                (membershipNumber ? `mem:${membershipNumber.toLowerCase()}` : '') ||
                (mob.normalized ? `mob:${mob.normalized}` : '') ||
                (eml.normalized ? `eml:${eml.normalized}` : '') ||
                `name:${fullName.toLowerCase()}`;

              if (seenInBatch.has(batchKey)) {
                duplicateCount += 1;
                continue;
              }
              seenInBatch.add(batchKey);

              const rawStatus = getVal(row, 'membership_status').toLowerCase();
              const membershipStatus = ['active', 'inactive', 'pending', 'retired', 'terminated'].includes(rawStatus)
                ? rawStatus
                : 'active';
              const areaMunicipality = getVal(row, 'area_municipality');
              const district = getVal(row, 'district');
              const branch = getVal(row, 'branch');
              const admissionDate = getVal(row, 'admission_date').slice(0, 10);

              const portalAcct = findPortalAcctStmt.get(
                membershipNumber,
                membershipNumber,
                mob.normalized,
                mob.normalized,
                eml.normalized,
                eml.normalized
              ) as { id: number } | undefined;

              const existing = findContactStmt.get(
                membershipNumber,
                membershipNumber,
                mob.normalized,
                mob.normalized,
                eml.normalized,
                eml.normalized
              ) as { id: number } | undefined;

              if (existing) {
                updateContactStmt.run(
                  portalAcct?.id ?? null,
                  membershipNumber,
                  membershipNumber,
                  fullName,
                  mob.normalized,
                  mob.normalized,
                  eml.normalized,
                  eml.normalized,
                  membershipStatus,
                  areaMunicipality,
                  areaMunicipality,
                  district,
                  district,
                  branch,
                  branch,
                  admissionDate,
                  admissionDate,
                  mob.normalized,
                  mob.valid ? 1 : 0,
                  eml.normalized,
                  eml.valid ? 1 : 0,
                  existing.id
                );
                updatedCount += 1;
              } else {
                insertContactStmt.run(
                  portalAcct?.id ?? null,
                  membershipNumber,
                  fullName,
                  mob.normalized,
                  eml.normalized,
                  membershipStatus,
                  areaMunicipality,
                  district,
                  branch,
                  admissionDate,
                  sourceLabel,
                  mob.valid ? 1 : 0,
                  eml.valid ? 1 : 0
                );
                importedCount += 1;
              }
            }
          });

          const processedSoFar = Math.min(start + chunk.length, rows.length);
          if (onProgress) {
            onProgress(processedSoFar, rows.length);
          }
          if (runAsync && processedSoFar < rows.length) {
            await yieldToEventLoop();
          }
        }

        const importCode = withTransaction(db, () => {
          const code = generateSequentialCode(db, 'IMP', 'broadcast_imports', 'import_code');
          db.prepare(
            `INSERT INTO broadcast_imports (
              import_code, filename, source_type, field_mapping_json, total_rows,
              imported_count, updated_count, duplicate_count, invalid_contact_count,
              skipped_opt_out_count, uploaded_by
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          ).run(
            code,
            originalFilename,
            sourceType,
            JSON.stringify(mapping),
            rows.length,
            importedCount,
            updatedCount,
            duplicateCount,
            invalidContactCount,
            skippedOptOutCount,
            actorId
          );
          return code;
        });

        const summary = {
          importCode,
          totalRows: rows.length,
          importedCount,
          updatedCount,
          duplicateCount,
          invalidContactCount,
          permanentOptOutMatchesPreserved: skippedOptOutCount,
        };

        recordAuditLog(db, {
          actorId,
          actorEmail,
          action: 'BROADCAST_ROSTER_IMPORTED',
          entityType: 'broadcast_import',
          entityId: summary.importCode,
          details: summary,
          ipAddress: clientIp,
        });

        return summary;
      };

      if (runAsync) {
        const job = startBackgroundJob({
          type: 'broadcast_import',
          total: rows.length,
          createdBy: actorId,
          runner: (updateProgress) => processImport((done, total) => updateProgress(done, total)),
        });
        res.status(202).json({
          jobId: job.id,
          status: job.status,
          totalRows: rows.length,
        });
        return;
      }

      const summary = await processImport();
      res.status(201).json(summary);
    })
  );

  router.get(
    '/imports',
    requirePermission('broadcasts.read'),
    asyncHandler((_req, res) => {
      const imports = db
        .prepare(
          `SELECT bi.*, u.full_name as uploaded_by_name
           FROM broadcast_imports bi
           LEFT JOIN users u ON u.id = bi.uploaded_by
           ORDER BY bi.created_at DESC
           LIMIT 50`
        )
        .all();
      res.json({ imports });
    })
  );

  /* ===================== AUDIENCE BUILDER & SAVED AUDIENCES ===================== */

  router.get(
    '/audiences',
    requirePermission('broadcasts.read'),
    asyncHandler((_req, res) => {
      const rows = db
        .prepare(
          `SELECT a.*, u.full_name as created_by_name
           FROM broadcast_audiences a
           LEFT JOIN users u ON u.id = a.created_by
           ORDER BY a.name ASC`
        )
        .all() as Array<Record<string, unknown>>;

      const audiences = rows.map((row) => {
        let rules: AudienceRule[] = [];
        try {
          rules = JSON.parse(String(row.rules_json || '[]')) as AudienceRule[];
        } catch {
          rules = [];
        }
        const logic = row.logic_operator === 'OR' ? 'OR' : 'AND';
        const evalRes = evaluateAudience(db, logic, rules, 'announcements', ['sms', 'email', 'portal']);
        return {
          ...row,
          rules,
          previewCounts: {
            deduplicatedCount: evalRes.deduplicatedCount,
            smsEligible: evalRes.smsEligible,
            emailEligible: evalRes.emailEligible,
            portalEligible: evalRes.portalEligible,
            suppressedOptOut: evalRes.suppressedOptOut,
          },
        };
      });

      res.json({ audiences });
    })
  );

  router.post(
    '/audiences/preview',
    requirePermission('broadcasts.read'),
    asyncHandler((req, res) => {
      const schema = z.object({
        logic: z.enum(['AND', 'OR']).default('AND'),
        rules: z.array(audienceRuleSchema).default([]),
        category: z.enum(VALID_CATEGORIES).default('announcements'),
        channels: z.array(z.enum(VALID_CHANNELS)).min(1).default(['portal', 'sms', 'email']),
        smsBody: z.string().max(1000).optional(),
      });
      const input = schema.parse(req.body);
      const evalRes = evaluateAudience(db, input.logic, input.rules, input.category, input.channels);
      const smsMetrics = calculateSmsMetrics(input.smsBody || '');
      const unitCost = getSmsUnitCost(db);
      const estimatedSmsCredits = input.channels.includes('sms')
        ? evalRes.smsEligible * smsMetrics.segments
        : 0;
      const estimatedSmsCostPhp = Number((estimatedSmsCredits * unitCost).toFixed(2));

      res.json({
        totalMatched: evalRes.totalMatched,
        deduplicatedCount: evalRes.deduplicatedCount,
        reachableCount: evalRes.reachableCount,
        smsEligible: evalRes.smsEligible,
        emailEligible: evalRes.emailEligible,
        portalEligible: evalRes.portalEligible,
        suppressedOptOut: evalRes.suppressedOptOut,
        sampleRecipients: evalRes.sampleRecipients,
        smsEstimate: {
          ...smsMetrics,
          unitCostPhp: unitCost,
          estimatedCredits: estimatedSmsCredits,
          estimatedCostPhp: estimatedSmsCostPhp,
        },
      });
    })
  );

  router.post(
    '/audiences',
    requirePermission('broadcasts.write'),
    asyncHandler((req, res) => {
      const schema = z.object({
        name: z.string().trim().min(2).max(120),
        description: z.string().trim().max(400).default(''),
        logic: z.enum(['AND', 'OR']).default('AND'),
        rules: z.array(audienceRuleSchema).min(1),
      });
      const input = schema.parse(req.body);

      const dup = db.prepare('SELECT id FROM broadcast_audiences WHERE lower(name) = lower(?)').get(input.name);
      if (dup) throw new HttpError(409, 'A saved audience with this name already exists.', 'DUPLICATE_AUDIENCE');

      const result = db
        .prepare(
          `INSERT INTO broadcast_audiences (name, description, logic_operator, rules_json, created_by)
           VALUES (?, ?, ?, ?, ?)`
        )
        .run(input.name, input.description, input.logic, JSON.stringify(input.rules), req.user!.id);

      const id = Number(result.lastInsertRowid);
      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'BROADCAST_AUDIENCE_CREATED',
        entityType: 'broadcast_audience',
        entityId: id,
        details: { name: input.name, logic: input.logic, ruleCount: input.rules.length },
        ipAddress: req.clientIp,
      });

      res.status(201).json({ id, name: input.name });
    })
  );

  router.delete(
    '/audiences/:id',
    requirePermission('broadcasts.write'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const deleted = db.prepare('DELETE FROM broadcast_audiences WHERE id = ?').run(id).changes;
      if (!deleted) throw new HttpError(404, 'Saved audience not found.', 'NOT_FOUND');
      res.json({ deleted: true });
    })
  );

  /* ===================== TEMPLATES ===================== */

  router.get(
    '/templates',
    requirePermission('broadcasts.read'),
    asyncHandler((req, res) => {
      const type = req.query.type ? String(req.query.type) : null;
      const templates = type
        ? db
            .prepare(`SELECT * FROM broadcast_templates WHERE template_type = ? ORDER BY name ASC`)
            .all(type)
        : db.prepare(`SELECT * FROM broadcast_templates ORDER BY template_type ASC, name ASC`).all();
      res.json({ templates });
    })
  );

  router.post(
    '/templates',
    requirePermission('broadcasts.write'),
    asyncHandler((req, res) => {
      const schema = z.object({
        name: z.string().trim().min(3).max(120),
        category: z.enum(VALID_CATEGORIES),
        templateType: z.enum(['campaign', 'status_notice']).default('campaign'),
        subject: z.string().trim().max(180).default(''),
        smsBody: z.string().trim().max(640).default(''),
        emailBody: z.string().trim().max(4000).default(''),
        portalBody: z.string().trim().max(2000).default(''),
      });
      const input = schema.parse(req.body);

      const combined = `${input.subject} ${input.smsBody} ${input.emailBody} ${input.portalBody}`;
      if (SENSITIVE_BULK_RE.test(combined)) {
        throw new HttpError(
          400,
          'Templates must not request or contain sensitive credentials (ATM PIN, CVV, OTP, or passwords).',
          'SENSITIVE_CONTENT_BLOCKED'
        );
      }

      const code = generateSequentialCode(db, 'TPL', 'broadcast_templates', 'code');
      const isApproved = req.user!.permissions.has('broadcasts.approve') ? 1 : 0;
      const resInsert = db
        .prepare(
          `INSERT INTO broadcast_templates
           (code, name, category, template_type, subject, sms_body, email_body, portal_body, is_approved, approved_by, created_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          code,
          input.name,
          input.category,
          input.templateType,
          input.subject,
          input.smsBody,
          input.emailBody,
          input.portalBody,
          isApproved,
          isApproved ? req.user!.id : null,
          req.user!.id
        );

      res.status(201).json({ id: Number(resInsert.lastInsertRowid), code, isApproved: Boolean(isApproved) });
    })
  );

  /* ===================== CAMPAIGNS (MAKER-CHECKER, TEST SEND, DISPATCH) ===================== */

  router.get(
    '/campaigns',
    requirePermission('broadcasts.read'),
    asyncHandler((req, res) => {
      const status = req.query.status ? String(req.query.status) : null;
      const where = status ? 'WHERE c.status = ?' : '';
      const params = status ? [status] : [];
      const campaigns = db
        .prepare(
          `SELECT c.*,
                  a.name as audience_name,
                  u1.full_name as creator_name,
                  u2.full_name as approver_name,
                  u3.full_name as sent_by_name,
                  (SELECT COUNT(*) FROM broadcast_deliveries d WHERE d.campaign_id = c.id AND d.is_test = 0 AND d.status IN ('sent', 'delivered')) as delivered_count,
                  (SELECT COUNT(*) FROM broadcast_deliveries d WHERE d.campaign_id = c.id AND d.is_test = 0 AND d.status = 'suppressed_opt_out') as suppressed_count,
                  (SELECT COUNT(*) FROM broadcast_deliveries d WHERE d.campaign_id = c.id AND d.is_test = 0 AND d.status IN ('failed', 'provider_unconfigured')) as failed_or_unconfigured_count
           FROM broadcast_campaigns c
           LEFT JOIN broadcast_audiences a ON a.id = c.audience_id
           JOIN users u1 ON u1.id = c.creator_id
           LEFT JOIN users u2 ON u2.id = c.approver_id
           LEFT JOIN users u3 ON u3.id = c.sent_by
           ${where}
           ORDER BY c.created_at DESC
           LIMIT 100`
        )
        .all(...params);
      res.json({ campaigns });
    })
  );

  router.post(
    '/campaigns',
    requirePermission('broadcasts.write'),
    asyncHandler((req, res) => {
      const schema = z.object({
        title: z.string().trim().min(3).max(160),
        category: z.enum(VALID_CATEGORIES),
        audienceId: z.number().int().positive().nullable().optional(),
        audienceLogic: z.enum(['AND', 'OR']).default('AND'),
        audienceRules: z.array(audienceRuleSchema).default([]),
        channels: z.array(z.enum(VALID_CHANNELS)).min(1),
        subject: z.string().trim().max(180).default(''),
        smsBody: z.string().trim().max(640).default(''),
        emailBody: z.string().trim().max(5000).default(''),
        portalBody: z.string().trim().max(2500).default(''),
        scheduledAt: z.string().trim().nullable().optional(),
        submitForApproval: z.boolean().default(false),
      });
      const input = schema.parse(req.body);

      if (input.channels.includes('sms') && !input.smsBody.trim()) {
        throw new HttpError(400, 'SMS body is required when SMS channel is enabled.', 'SMS_BODY_REQUIRED');
      }
      if (input.channels.includes('email') && (!input.subject.trim() || !input.emailBody.trim())) {
        throw new HttpError(400, 'Subject and Email body are required when Email channel is enabled.', 'EMAIL_BODY_REQUIRED');
      }
      if (input.channels.includes('portal') && !input.portalBody.trim()) {
        throw new HttpError(400, 'Portal notice body is required when Portal channel is enabled.', 'PORTAL_BODY_REQUIRED');
      }

      const combined = `${input.subject} ${input.smsBody} ${input.emailBody} ${input.portalBody}`;
      if (SENSITIVE_BULK_RE.test(combined)) {
        throw new HttpError(
          400,
          'Bulk campaigns cannot include sensitive credentials or account secrets (RA 10173 data minimization).',
          'SENSITIVE_CONTENT_BLOCKED'
        );
      }

      let resolvedLogic = input.audienceLogic;
      let resolvedRules = input.audienceRules;
      if (input.audienceId) {
        const aud = db
          .prepare('SELECT logic_operator, rules_json FROM broadcast_audiences WHERE id = ?')
          .get(input.audienceId) as { logic_operator: 'AND' | 'OR'; rules_json: string } | undefined;
        if (!aud) throw new HttpError(404, 'Selected saved audience not found.', 'AUDIENCE_NOT_FOUND');
        resolvedLogic = aud.logic_operator;
        resolvedRules = JSON.parse(aud.rules_json || '[]') as AudienceRule[];
      }

      const evalRes = evaluateAudience(db, resolvedLogic, resolvedRules, input.category, input.channels);
      const smsMetrics = calculateSmsMetrics(input.smsBody);
      const unitCost = getSmsUnitCost(db);
      const estSmsCredits = input.channels.includes('sms') ? evalRes.smsEligible * smsMetrics.segments : 0;
      const estSmsCost = Number((estSmsCredits * unitCost).toFixed(2));

      const campaignCode = generateSequentialCode(db, 'CMP', 'broadcast_campaigns', 'campaign_code');
      const initialStatus = input.submitForApproval ? 'pending_approval' : 'draft';

      const result = db
        .prepare(
          `INSERT INTO broadcast_campaigns (
            campaign_code, title, category, audience_id, audience_logic, audience_rules_json,
            channels_json, subject, sms_body, email_body, portal_body, status, scheduled_at,
            estimated_recipients, sms_segments_per_msg, estimated_sms_credits, estimated_sms_cost_php,
            sms_rate_php, creator_id
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          campaignCode,
          input.title,
          input.category,
          input.audienceId ?? null,
          resolvedLogic,
          JSON.stringify(resolvedRules),
          JSON.stringify(input.channels),
          input.subject,
          input.smsBody,
          input.emailBody,
          input.portalBody,
          initialStatus,
          input.scheduledAt || null,
          evalRes.reachableCount,
          smsMetrics.segments,
          estSmsCredits,
          estSmsCost,
          unitCost,
          req.user!.id
        );

      const id = Number(result.lastInsertRowid);
      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'BROADCAST_CAMPAIGN_CREATED',
        entityType: 'broadcast_campaign',
        entityId: id,
        details: { campaignCode, title: input.title, channels: input.channels, status: initialStatus },
        ipAddress: req.clientIp,
      });

      res.status(201).json({
        id,
        campaignCode,
        status: initialStatus,
        estimatedRecipients: evalRes.reachableCount,
        estimatedSmsCredits: estSmsCredits,
        estimatedSmsCostPhp: estSmsCost,
      });
    })
  );

  router.get(
    '/campaigns/:id',
    requirePermission('broadcasts.read'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const campaign = db
        .prepare(
          `SELECT c.*, a.name as audience_name,
                  u1.full_name as creator_name, u2.full_name as approver_name, u3.full_name as sent_by_name
           FROM broadcast_campaigns c
           LEFT JOIN broadcast_audiences a ON a.id = c.audience_id
           JOIN users u1 ON u1.id = c.creator_id
           LEFT JOIN users u2 ON u2.id = c.approver_id
           LEFT JOIN users u3 ON u3.id = c.sent_by
           WHERE c.id = ?`
        )
        .get(id);
      if (!campaign) throw new HttpError(404, 'Campaign not found.', 'NOT_FOUND');

      const deliveries = db
        .prepare(
          `SELECT * FROM broadcast_deliveries
           WHERE campaign_id = ?
           ORDER BY is_test DESC, id DESC
           LIMIT 200`
        )
        .all(id);

      const channelBreakdown = db
        .prepare(
          `SELECT channel, status, COUNT(*) as count, COALESCE(SUM(sms_segments), 0) as segments, COALESCE(SUM(cost_php), 0) as cost_php
           FROM broadcast_deliveries
           WHERE campaign_id = ? AND is_test = 0
           GROUP BY channel, status`
        )
        .all(id);

      res.json({ campaign, deliveries, channelBreakdown });
    })
  );

  router.post(
    '/campaigns/:id/test-send',
    requirePermission('broadcasts.write'),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const schema = z.object({
        testMobile: z.string().trim().optional(),
        testEmail: z.string().trim().optional(),
      });
      const input = schema.parse(req.body || {});
      const campaign = db
        .prepare('SELECT * FROM broadcast_campaigns WHERE id = ?')
        .get(id) as Record<string, unknown> | undefined;
      if (!campaign) throw new HttpError(404, 'Campaign not found.', 'NOT_FOUND');

      const channels = JSON.parse(String(campaign.channels_json || '["portal"]')) as Array<'sms' | 'email' | 'portal'>;
      const smsMetrics = calculateSmsMetrics(String(campaign.sms_body || ''));
      const results: Array<{ channel: string; target: string; status: string; note: string }> = [];

      let smsStatus: 'sent' | 'failed' | 'provider_unconfigured' = 'provider_unconfigured';
      let smsTarget = '(test mobile not provided)';
      let smsFailure = '';
      if (channels.includes('sms')) {
        const mob = normalizePhilippineMobile(input.testMobile || '');
        smsTarget = mob.normalized || '(test mobile not provided)';
        if (!mob.valid) {
          smsStatus = 'failed';
          smsFailure = 'Invalid Philippine mobile number';
        } else {
          const smsRes = await sendSms({
            to: mob.normalized,
            message: `[TEST] ${String(campaign.sms_body || '')}`,
            purpose: 'test',
          });
          smsStatus = smsRes.status;
          smsFailure = smsRes.ok ? '' : smsRes.error || 'SMS delivery failed';
        }
      }

      let emailStatus: 'sent' | 'failed' | 'provider_unconfigured' = 'provider_unconfigured';
      let emailTarget = req.user!.email;
      let emailFailure = '';
      if (channels.includes('email')) {
        const eml = normalizeEmail(input.testEmail || req.user!.email);
        emailTarget = eml.normalized || req.user!.email;
        if (!eml.valid) {
          emailStatus = 'failed';
          emailFailure = 'Invalid email address';
        } else {
          const emailRes = await sendEmail({
            to: emailTarget,
            subject: `[TEST] ${String(campaign.subject || campaign.title || 'QPSTEMPC Notice')}`,
            text: String(campaign.email_body || campaign.portal_body || campaign.sms_body || ''),
          });
          emailStatus = emailRes.status;
          emailFailure = emailRes.ok ? '' : emailRes.error || 'Email delivery failed';
        }
      }

      withTransaction(db, () => {
        if (channels.includes('sms')) {
          db.prepare(
            `INSERT INTO broadcast_deliveries (
              campaign_id, recipient_name, recipient_target, channel, status,
              sms_segments, cost_php, failure_reason, is_test
            ) VALUES (?, ?, ?, 'sms', ?, ?, 0, ?, 1)`
          ).run(
            id,
            `[TEST] ${req.user!.fullName}`,
            smsTarget,
            smsStatus,
            smsMetrics.segments,
            smsFailure
          );
          results.push({
            channel: 'sms',
            target: smsTarget,
            status: smsStatus,
            note:
              smsStatus === 'provider_unconfigured'
                ? 'Preview validated (SMS gateway not configured yet).'
                : smsStatus === 'failed'
                  ? smsFailure || 'Provide a valid PH mobile number (+639XXXXXXXXX).'
                  : 'Test SMS dispatched via configured gateway.',
          });
        }

        if (channels.includes('email')) {
          db.prepare(
            `INSERT INTO broadcast_deliveries (
              campaign_id, recipient_name, recipient_target, channel, status, failure_reason, is_test
            ) VALUES (?, ?, ?, 'email', ?, ?, 1)`
          ).run(
            id,
            `[TEST] ${req.user!.fullName}`,
            emailTarget,
            emailStatus,
            emailFailure
          );
          results.push({
            channel: 'email',
            target: emailTarget,
            status: emailStatus,
            note:
              emailStatus === 'provider_unconfigured'
                ? 'Email preview validated (Email transport not configured yet).'
                : emailStatus === 'failed'
                  ? emailFailure
                  : 'Test email dispatched via configured transport.',
          });
        }

        if (channels.includes('portal')) {
          db.prepare(
            `INSERT INTO broadcast_deliveries (
              campaign_id, recipient_name, recipient_target, channel, status, is_test
            ) VALUES (?, ?, ?, 'portal', 'delivered', 1)`
          ).run(id, `[TEST] ${req.user!.fullName}`, `Staff Preview (${req.user!.email})`);
          results.push({
            channel: 'portal',
            target: req.user!.email,
            status: 'delivered',
            note: 'Member Portal notice rendering verified.',
          });
        }
      });

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'BROADCAST_CAMPAIGN_TEST_SENT',
        entityType: 'broadcast_campaign',
        entityId: id,
        details: { results },
        ipAddress: req.clientIp,
      });

      res.json({ tested: true, results });
    })
  );

  router.post(
    '/campaigns/:id/submit',
    requirePermission('broadcasts.write'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const campaign = db
        .prepare('SELECT id, status, campaign_code FROM broadcast_campaigns WHERE id = ?')
        .get(id) as { id: number; status: string; campaign_code: string } | undefined;
      if (!campaign) throw new HttpError(404, 'Campaign not found.', 'NOT_FOUND');
      if (!['draft', 'rejected'].includes(campaign.status)) {
        throw new HttpError(400, 'Only draft or rejected campaigns can be submitted for approval.', 'INVALID_STATUS');
      }

      db.prepare(
        `UPDATE broadcast_campaigns
         SET status = 'pending_approval', rejection_reason = '', updated_at = datetime('now')
         WHERE id = ?`
      ).run(id);

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'BROADCAST_CAMPAIGN_SUBMITTED',
        entityType: 'broadcast_campaign',
        entityId: id,
        details: { campaignCode: campaign.campaign_code },
        ipAddress: req.clientIp,
      });

      res.json({ updated: true, status: 'pending_approval' });
    })
  );

  router.post(
    '/campaigns/:id/approve',
    requirePermission('broadcasts.approve'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const campaign = db
        .prepare('SELECT id, status, creator_id, scheduled_at, campaign_code FROM broadcast_campaigns WHERE id = ?')
        .get(id) as
        | { id: number; status: string; creator_id: number; scheduled_at: string | null; campaign_code: string }
        | undefined;
      if (!campaign) throw new HttpError(404, 'Campaign not found.', 'NOT_FOUND');
      if (campaign.status !== 'pending_approval') {
        throw new HttpError(400, 'Campaign must be pending approval before it can be approved.', 'INVALID_STATUS');
      }
      if (campaign.creator_id === req.user!.id) {
        throw new HttpError(
          403,
          'Separation of duties: the campaign creator cannot approve their own broadcast campaign.',
          'SEPARATION_OF_DUTIES'
        );
      }

      const nextStatus = campaign.scheduled_at ? 'scheduled' : 'approved';
      db.prepare(
        `UPDATE broadcast_campaigns
         SET status = ?, approver_id = ?, approved_at = datetime('now'), rejection_reason = '', updated_at = datetime('now')
         WHERE id = ?`
      ).run(nextStatus, req.user!.id, id);

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'BROADCAST_CAMPAIGN_APPROVED',
        entityType: 'broadcast_campaign',
        entityId: id,
        details: { campaignCode: campaign.campaign_code, nextStatus },
        ipAddress: req.clientIp,
        severity: 'security',
      });

      res.json({ updated: true, status: nextStatus });
    })
  );

  router.post(
    '/campaigns/:id/reject',
    requirePermission('broadcasts.approve'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const schema = z.object({ reason: z.string().trim().min(3).max(500) });
      const { reason } = schema.parse(req.body);
      const campaign = db
        .prepare('SELECT id, status, campaign_code FROM broadcast_campaigns WHERE id = ?')
        .get(id) as { id: number; status: string; campaign_code: string } | undefined;
      if (!campaign) throw new HttpError(404, 'Campaign not found.', 'NOT_FOUND');
      if (campaign.status !== 'pending_approval') {
        throw new HttpError(400, 'Only pending campaigns can be rejected.', 'INVALID_STATUS');
      }

      db.prepare(
        `UPDATE broadcast_campaigns
         SET status = 'rejected', approver_id = ?, rejection_reason = ?, updated_at = datetime('now')
         WHERE id = ?`
      ).run(req.user!.id, reason, id);

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'BROADCAST_CAMPAIGN_REJECTED',
        entityType: 'broadcast_campaign',
        entityId: id,
        details: { campaignCode: campaign.campaign_code, reason },
        ipAddress: req.clientIp,
      });

      res.json({ updated: true, status: 'rejected' });
    })
  );

  router.post(
    '/campaigns/:id/send',
    requirePermission('broadcasts.approve'),
    asyncHandler(async (req, res) => {
      const id = Number(req.params.id);
      const runAsync = req.query.async === '1' || req.query.async === 'true';

      const prepared = prepareCampaignDispatch(db, id);

      if (runAsync) {
        db.prepare(
          `UPDATE broadcast_campaigns SET status = 'sending', updated_at = datetime('now') WHERE id = ?`
        ).run(id);
        const job = startBackgroundJob({
          type: 'broadcast_send',
          total: prepared.evalRes.contacts.length,
          createdBy: req.user!.id,
          runner: async (updateProgress) => {
            const summary = await executePreparedCampaignDispatch(
              db,
              prepared,
              {
                actorId: req.user!.id,
                actorEmail: req.user!.email,
                clientIp: req.clientIp || 'unknown',
              },
              { runAsync: true, onProgress: (done, total) => updateProgress(done, total) }
            );
            return { dispatched: true, campaignId: id, summary };
          },
        });
        res.status(202).json({
          jobId: job.id,
          status: job.status,
          totalRecipients: prepared.evalRes.contacts.length,
        });
        return;
      }

      const dispatchSummary = await executePreparedCampaignDispatch(
        db,
        prepared,
        {
          actorId: req.user!.id,
          actorEmail: req.user!.email,
          clientIp: req.clientIp || 'unknown',
        },
        { runAsync: false }
      );
      res.json({ dispatched: true, summary: dispatchSummary });
    })
  );

  /* ===================== INDIVIDUAL PRE-APPROVED STATUS NOTICES ===================== */

  router.get(
    '/status-notices',
    requirePermission('broadcasts.read'),
    asyncHandler((_req, res) => {
      const notices = db
        .prepare(
          `SELECT sn.*, bc.full_name as member_name, bc.membership_number, bc.mobile_number, bc.email,
                  u.full_name as sent_by_name, t.name as template_name
           FROM broadcast_status_notices sn
           JOIN broadcast_contacts bc ON bc.id = sn.contact_id
           JOIN users u ON u.id = sn.sent_by
           LEFT JOIN broadcast_templates t ON t.id = sn.template_id
           ORDER BY sn.created_at DESC
           LIMIT 100`
        )
        .all();
      res.json({ notices });
    })
  );

  router.post(
    '/status-notices',
    requirePermission('broadcasts.write'),
    asyncHandler(async (req, res) => {
      const schema = z.object({
        contactId: z.number().int().positive(),
        templateId: z.number().int().positive(),
        channels: z.array(z.enum(VALID_CHANNELS)).min(1),
      });
      const input = schema.parse(req.body);

      const contact = db
        .prepare('SELECT * FROM broadcast_contacts WHERE id = ?')
        .get(input.contactId) as unknown as BroadcastContactRow | undefined;
      if (!contact) throw new HttpError(404, 'Member contact not found.', 'CONTACT_NOT_FOUND');

      const template = db
        .prepare(
          `SELECT * FROM broadcast_templates
           WHERE id = ? AND template_type = 'status_notice' AND is_approved = 1`
        )
        .get(input.templateId) as Record<string, unknown> | undefined;
      if (!template) {
        throw new HttpError(
          400,
          'Only pre-approved status notice templates may be used for individual status alerts.',
          'APPROVED_TEMPLATE_REQUIRED'
        );
      }

      const optOuts = db
        .prepare(
          `SELECT contact_id, member_account_id, mobile_number, email, category, channel
           FROM broadcast_opt_outs`
        )
        .all() as unknown as OptOutRow[];

      const render = (raw: string) => raw.replace(/\{\{member_name\}\}/g, contact.full_name);
      const renderedPortal = render(String(template.portal_body || template.sms_body));
      const renderedSms = render(String(template.sms_body));
      const renderedEmail = render(String(template.email_body || template.portal_body || template.sms_body));
      const smsMetrics = calculateSmsMetrics(renderedSms);
      const unitCost = getSmsUnitCost(db);
      const providerStatus = getMessagingProviderStatus();
      const smsConfigured = providerStatus.sms.configured;
      const emailConfigured = providerStatus.email.configured;

      // Perform external SMS/Email dispatches before opening SQLite transaction
      const smsOptedOut = input.channels.includes('sms') && contact.is_mobile_valid && isContactOptedOut(contact, optOuts, 'status_notices', 'sms');
      const emailOptedOut = input.channels.includes('email') && contact.is_email_valid && isContactOptedOut(contact, optOuts, 'status_notices', 'email');

      const smsDispatch =
        input.channels.includes('sms') && contact.is_mobile_valid && !smsOptedOut && smsConfigured
          ? await sendSms({ to: contact.mobile_number, message: renderedSms, purpose: 'notice' })
          : null;
      const emailDispatch =
        input.channels.includes('email') && contact.is_email_valid && !emailOptedOut && emailConfigured
          ? await sendEmail({
              to: contact.email,
              subject: String(template.subject || template.name),
              text: renderedEmail,
            })
          : null;

      const outcome = withTransaction(db, () => {
        const noticeCode = generateSequentialCode(db, 'NTC', 'broadcast_status_notices', 'notice_code');
        const ins = db
          .prepare(
            `INSERT INTO broadcast_status_notices (
              notice_code, contact_id, member_account_id, template_id, notice_label,
              channels_json, rendered_message, sent_by
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            noticeCode,
            contact.id,
            contact.member_account_id,
            input.templateId,
            String(template.name),
            JSON.stringify(input.channels),
            renderedPortal,
            req.user!.id
          );
        const noticeId = Number(ins.lastInsertRowid);

        const deliveryResults: Array<{ channel: string; status: string }> = [];
        const insertDel = db.prepare(
          `INSERT INTO broadcast_deliveries (
            status_notice_id, contact_id, member_account_id, recipient_name, recipient_target,
            channel, status, sms_segments, cost_php, failure_reason, is_test
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0)`
        );

        if (input.channels.includes('portal') && contact.member_account_id) {
          if (isContactOptedOut(contact, optOuts, 'status_notices', 'portal')) {
            insertDel.run(noticeId, contact.id, contact.member_account_id, contact.full_name, `Portal #${contact.member_account_id}`, 'portal', 'suppressed_opt_out', 0, 0, 'Opted out');
            deliveryResults.push({ channel: 'portal', status: 'suppressed_opt_out' });
          } else {
            db.prepare(
              `INSERT INTO member_notifications (member_id, title, body, category, link_path, is_read)
               VALUES (?, ?, ?, 'status_notices', '/portal/conversations', 0)`
            ).run(contact.member_account_id, String(template.subject || template.name), renderedPortal);
            insertDel.run(noticeId, contact.id, contact.member_account_id, contact.full_name, `Portal #${contact.member_account_id}`, 'portal', 'delivered', 0, 0, '');
            deliveryResults.push({ channel: 'portal', status: 'delivered' });
          }
        }

        if (input.channels.includes('sms') && contact.is_mobile_valid) {
          if (smsOptedOut) {
            insertDel.run(noticeId, contact.id, contact.member_account_id, contact.full_name, contact.mobile_number, 'sms', 'suppressed_opt_out', 0, 0, 'Opted out');
            deliveryResults.push({ channel: 'sms', status: 'suppressed_opt_out' });
          } else if (smsDispatch) {
            const cost = smsDispatch.ok ? Number((smsMetrics.segments * unitCost).toFixed(2)) : 0;
            insertDel.run(noticeId, contact.id, contact.member_account_id, contact.full_name, contact.mobile_number, 'sms', smsDispatch.status, smsMetrics.segments, cost, smsDispatch.error || '');
            deliveryResults.push({ channel: 'sms', status: smsDispatch.status });
          } else {
            insertDel.run(noticeId, contact.id, contact.member_account_id, contact.full_name, contact.mobile_number, 'sms', 'provider_unconfigured', smsMetrics.segments, 0, 'SMS gateway not configured');
            deliveryResults.push({ channel: 'sms', status: 'provider_unconfigured' });
          }
        }

        if (input.channels.includes('email') && contact.is_email_valid) {
          if (emailOptedOut) {
            insertDel.run(noticeId, contact.id, contact.member_account_id, contact.full_name, contact.email, 'email', 'suppressed_opt_out', 0, 0, 'Opted out');
            deliveryResults.push({ channel: 'email', status: 'suppressed_opt_out' });
          } else if (emailDispatch) {
            insertDel.run(noticeId, contact.id, contact.member_account_id, contact.full_name, contact.email, 'email', emailDispatch.status, 0, 0, emailDispatch.error || '');
            deliveryResults.push({ channel: 'email', status: emailDispatch.status });
          } else {
            insertDel.run(noticeId, contact.id, contact.member_account_id, contact.full_name, contact.email, 'email', 'provider_unconfigured', 0, 0, 'Email provider not configured');
            deliveryResults.push({ channel: 'email', status: 'provider_unconfigured' });
          }
        }

        return { id: noticeId, noticeCode, deliveryResults };
      });

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'BROADCAST_STATUS_NOTICE_SENT',
        entityType: 'broadcast_status_notice',
        entityId: outcome.id,
        details: {
          noticeCode: outcome.noticeCode,
          contactId: contact.id,
          templateName: template.name,
          deliveryResults: outcome.deliveryResults,
        },
        ipAddress: req.clientIp,
      });

      res.status(201).json(outcome);
    })
  );

  /* ===================== PERMANENT OPT-OUT & SUPPRESSION REGISTRY ===================== */

  router.get(
    '/opt-outs',
    requirePermission('broadcasts.read'),
    asyncHandler((_req, res) => {
      const optOuts = db
        .prepare(
          `SELECT o.*, bc.full_name as contact_name, bc.membership_number, u.full_name as recorded_by_name
           FROM broadcast_opt_outs o
           LEFT JOIN broadcast_contacts bc ON bc.id = o.contact_id
           LEFT JOIN users u ON u.id = o.recorded_by
           ORDER BY o.created_at DESC`
        )
        .all();
      res.json({ optOuts });
    })
  );

  router.post(
    '/opt-outs',
    requirePermission('broadcasts.write'),
    asyncHandler((req, res) => {
      const schema = z.object({
        contactId: z.number().int().positive().nullable().optional(),
        mobileNumber: z.string().trim().default(''),
        email: z.string().trim().default(''),
        category: z.enum(['all', ...VALID_CATEGORIES]).default('all'),
        channel: z.enum(['all', ...VALID_CHANNELS]).default('all'),
        reason: z.string().trim().min(3).max(400),
      });
      const input = schema.parse(req.body);

      let mobile = normalizePhilippineMobile(input.mobileNumber).normalized;
      let email = normalizeEmail(input.email).normalized;
      let memberAccountId: number | null = null;

      if (input.contactId) {
        const c = db
          .prepare('SELECT member_account_id, mobile_number, email FROM broadcast_contacts WHERE id = ?')
          .get(input.contactId) as
          | { member_account_id: number | null; mobile_number: string; email: string }
          | undefined;
        if (!c) throw new HttpError(404, 'Contact not found.', 'CONTACT_NOT_FOUND');
        memberAccountId = c.member_account_id;
        if (!mobile) mobile = c.mobile_number;
        if (!email) email = c.email;
      }

      if (!input.contactId && !mobile && !email) {
        throw new HttpError(400, 'Select a contact or provide a mobile number or email address to suppress.', 'TARGET_REQUIRED');
      }

      const resInsert = db
        .prepare(
          `INSERT INTO broadcast_opt_outs (contact_id, member_account_id, mobile_number, email, category, channel, reason, recorded_by)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          input.contactId ?? null,
          memberAccountId,
          mobile,
          email,
          input.category,
          input.channel,
          input.reason,
          req.user!.id
        );

      const id = Number(resInsert.lastInsertRowid);
      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'BROADCAST_OPT_OUT_RECORDED',
        entityType: 'broadcast_opt_out',
        entityId: id,
        details: { category: input.category, channel: input.channel, hasMobile: Boolean(mobile), hasEmail: Boolean(email) },
        ipAddress: req.clientIp,
        severity: 'security',
      });

      res.status(201).json({ id, persistedPermanently: true });
    })
  );

  router.delete(
    '/opt-outs/:id',
    requirePermission('broadcasts.approve'),
    asyncHandler((req, res) => {
      const id = Number(req.params.id);
      const changes = db.prepare('DELETE FROM broadcast_opt_outs WHERE id = ?').run(id).changes;
      if (!changes) throw new HttpError(404, 'Opt-out record not found.', 'NOT_FOUND');
      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'BROADCAST_OPT_OUT_REMOVED',
        entityType: 'broadcast_opt_out',
        entityId: id,
        ipAddress: req.clientIp,
        severity: 'security',
      });
      res.json({ deleted: true });
    })
  );

  /* ===================== CAMPAIGN & COST REPORTS (EXPORTABLE) ===================== */

  const buildReportRows = (period: string) => {
    const dateFilter =
      period === 'yearly'
        ? `c.created_at >= datetime('now', '-365 days')`
        : period === 'monthly'
          ? `c.created_at >= datetime('now', '-30 days')`
          : '1 = 1';

    const campaigns = db
      .prepare(
        `SELECT c.id, c.campaign_code, c.title, c.category, c.status, c.channels_json,
                a.name as audience_name, u1.full_name as creator_name, u2.full_name as approver_name,
                c.estimated_recipients, c.sms_segments_per_msg, c.estimated_sms_credits, c.estimated_sms_cost_php,
                c.created_at, c.sent_at,
                (SELECT COUNT(*) FROM broadcast_deliveries d WHERE d.campaign_id = c.id AND d.is_test = 0 AND d.channel = 'portal' AND d.status = 'delivered') as portal_delivered,
                (SELECT COUNT(*) FROM broadcast_deliveries d WHERE d.campaign_id = c.id AND d.is_test = 0 AND d.channel = 'sms' AND d.status IN ('sent', 'delivered')) as sms_sent,
                (SELECT COUNT(*) FROM broadcast_deliveries d WHERE d.campaign_id = c.id AND d.is_test = 0 AND d.channel = 'email' AND d.status IN ('sent', 'delivered')) as email_sent,
                (SELECT COUNT(*) FROM broadcast_deliveries d WHERE d.campaign_id = c.id AND d.is_test = 0 AND d.status = 'suppressed_opt_out') as suppressed_opt_out,
                (SELECT COUNT(*) FROM broadcast_deliveries d WHERE d.campaign_id = c.id AND d.is_test = 0 AND d.status IN ('failed', 'provider_unconfigured')) as failed_or_unconfigured,
                (SELECT COALESCE(SUM(d.sms_segments), 0) FROM broadcast_deliveries d WHERE d.campaign_id = c.id AND d.is_test = 0 AND d.channel = 'sms' AND d.status IN ('sent', 'delivered')) as actual_sms_segments,
                (SELECT COALESCE(SUM(d.cost_php), 0) FROM broadcast_deliveries d WHERE d.campaign_id = c.id AND d.is_test = 0 AND d.channel = 'sms' AND d.status IN ('sent', 'delivered')) as actual_sms_cost_php
         FROM broadcast_campaigns c
         LEFT JOIN broadcast_audiences a ON a.id = c.audience_id
         JOIN users u1 ON u1.id = c.creator_id
         LEFT JOIN users u2 ON u2.id = c.approver_id
         WHERE ${dateFilter}
         ORDER BY c.created_at DESC`
      )
      .all() as Array<Record<string, unknown>>;

    const noticeFilter =
      period === 'yearly'
        ? `sn.created_at >= datetime('now', '-365 days')`
        : period === 'monthly'
          ? `sn.created_at >= datetime('now', '-30 days')`
          : '1 = 1';

    const statusNotices = db
      .prepare(
        `SELECT sn.notice_code, sn.notice_label, bc.full_name as member_name, bc.membership_number,
                sn.channels_json, u.full_name as sent_by_name, sn.created_at
         FROM broadcast_status_notices sn
         JOIN broadcast_contacts bc ON bc.id = sn.contact_id
         JOIN users u ON u.id = sn.sent_by
         WHERE ${noticeFilter}
         ORDER BY sn.created_at DESC`
      )
      .all() as Array<Record<string, unknown>>;

    return { campaigns, statusNotices };
  };

  router.get(
    '/reports',
    requirePermission('broadcasts.read'),
    asyncHandler((req, res) => {
      const period = String(req.query.period || 'all');
      const { campaigns, statusNotices } = buildReportRows(period);

      const totals = {
        campaignCount: campaigns.length,
        portalDelivered: campaigns.reduce((s, r) => s + Number(r.portal_delivered || 0), 0),
        smsSent: campaigns.reduce((s, r) => s + Number(r.sms_sent || 0), 0),
        emailSent: campaigns.reduce((s, r) => s + Number(r.email_sent || 0), 0),
        suppressedOptOut: campaigns.reduce((s, r) => s + Number(r.suppressed_opt_out || 0), 0),
        actualSmsSegments: campaigns.reduce((s, r) => s + Number(r.actual_sms_segments || 0), 0),
        actualSmsCostPhp: Number(
          campaigns.reduce((s, r) => s + Number(r.actual_sms_cost_php || 0), 0).toFixed(2)
        ),
        statusNoticesCount: statusNotices.length,
      };

      res.json({ period, totals, campaigns, statusNotices });
    })
  );

  router.get(
    '/reports/export',
    requirePermission('broadcasts.read'),
    requirePermission('reports.export'),
    asyncHandler(async (req, res) => {
      const format = String(req.query.format || 'csv').toLowerCase();
      const period = String(req.query.period || 'all');
      const { campaigns } = buildReportRows(period);

      recordAuditLog(db, {
        actorId: req.user!.id,
        actorEmail: req.user!.email,
        action: 'BROADCAST_REPORT_EXPORTED',
        entityType: 'broadcast_report',
        details: { format, period, rowCount: campaigns.length },
        ipAddress: req.clientIp,
      });

      if (format === 'xlsx') {
        const buf = await exportRowsToXlsxBuffer(campaigns, 'Broadcast Campaigns');
        res.setHeader(
          'Content-Type',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        );
        res.setHeader('Content-Disposition', `attachment; filename="qpstempc_broadcast_report_${period}.xlsx"`);
        res.send(buf);
        return;
      }

      const csv = exportRowsToCsv(campaigns);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="qpstempc_broadcast_report_${period}.csv"`);
      res.send(csv);
    })
  );

  return router;
}
