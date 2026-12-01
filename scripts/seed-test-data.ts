import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getConfig } from '../src/server/config.ts';
import { openDatabase, withTransaction } from '../src/server/db/connection.ts';
import { runMigrationsAndSeed } from '../src/server/db/migrations.ts';
import { generateSequentialCode } from '../src/server/middleware/auth.ts';
import { hashPassword } from '../src/server/security/crypto.ts';

const STAFF_TEST_PASSWORD = 'QpstempcTest!2026';
const MEMBER_TEST_PASSWORD = 'MemberTest!2026';

// Minimal valid 1x1 emerald PNG buffer (68 bytes)
const SAMPLE_PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

function createValidPdfBuffer(title: string, bodyLines: string[]): Buffer {
  const safe = (s: string) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
  const lines = [
    'BT',
    '/F1 14 Tf',
    '50 750 Td',
    `(${safe(title)}) Tj`,
    '/F1 10 Tf',
    ...bodyLines.map((line, i) => `0 ${i === 0 ? -24 : -16} Td (${safe(line)}) Tj`),
    'ET',
  ].join('\n');
  const streamLen = Buffer.byteLength(lines, 'utf8');
  const pdf = [
    '%PDF-1.4',
    '1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj',
    '2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj',
    '3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj',
    `4 0 obj << /Length ${streamLen} >> stream\n${lines}\nendstream endobj`,
    '5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj',
    'xref',
    '0 6',
    '0000000000 65535 f ',
    '0000000009 00000 n ',
    '0000000058 00000 n ',
    '0000000115 00000 n ',
    '0000000241 00000 n ',
    `0000000${String(295 + streamLen).padStart(3, '0')} 00000 n `,
    'trailer << /Size 6 /Root 1 0 R >>',
    'startxref',
    String(365 + streamLen),
    '%%EOF',
  ].join('\n');
  return Buffer.from(pdf, 'utf8');
}

function isoOffsetDays(days: number, hours = 0): string {
  const d = new Date(Date.now() + (days * 24 + hours) * 3600 * 1000);
  return d.toISOString().slice(0, 19).replace('T', ' ');
}

function dateOffsetDays(days: number): string {
  const d = new Date(Date.now() + days * 24 * 3600 * 1000);
  return d.toISOString().slice(0, 10);
}

function sha256(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function writeUploadFile(dir: string, filename: string, buf: Buffer): { fileSize: number; hash: string } {
  fs.mkdirSync(dir, { recursive: true });
  const fullPath = path.join(dir, filename);
  if (!fs.existsSync(fullPath)) {
    fs.writeFileSync(fullPath, buf);
  }
  return { fileSize: buf.length, hash: sha256(buf) };
}

function main(): void {
  const config = getConfig();
  const db = openDatabase(config.databasePath);
  runMigrationsAndSeed(db);

  // Check if comprehensive test seed already ran
  const alreadySeeded = db
    .prepare(`SELECT value FROM system_config WHERE key = 'test_data_seeded_v1'`)
    .get() as { value: string } | undefined;

  const staffHash = hashPassword(STAFF_TEST_PASSWORD);
  const memberHash = hashPassword(MEMBER_TEST_PASSWORD);

  if (alreadySeeded) {
    console.log('Comprehensive test data (v1) is already populated in', config.databasePath);
    seedBroadcastTestData(db, staffHash);
    db.close();
    return;
  }

  const deptRows = db.prepare('SELECT id, code, name FROM departments').all() as Array<{
    id: number;
    code: string;
    name: string;
  }>;
  const deptByCode = new Map(deptRows.map((d) => [d.code, d.id]));

  const roleRows = db.prepare('SELECT id, code FROM roles').all() as Array<{ id: number; code: string }>;
  const roleByCode = new Map(roleRows.map((r) => [r.code, r.id]));

  const posRows = db.prepare('SELECT id, code FROM positions').all() as Array<{ id: number; code: string }>;
  const posByCode = new Map(posRows.map((p) => [p.code, p.id]));

  const catRows = db.prepare('SELECT id, slug, default_department_id FROM portal_inquiry_categories').all() as Array<{
    id: number;
    slug: string;
    default_department_id: number;
  }>;
  const catBySlug = new Map(catRows.map((c) => [c.slug, c]));

  const labelRows = db.prepare('SELECT id, slug FROM conversation_labels').all() as Array<{
    id: number;
    slug: string;
  }>;
  const labelBySlug = new Map(labelRows.map((l) => [l.slug, l.id]));

  const routeRows = db.prepare('SELECT id, entity_type FROM approval_routes').all() as Array<{
    id: number;
    entity_type: string;
  }>;
  const routeByEntity = new Map(routeRows.map((r) => [r.entity_type, r.id]));

  const existingAdmin = db
    .prepare(`SELECT id, email, full_name FROM users ORDER BY id ASC LIMIT 1`)
    .get() as { id: number; email: string; full_name: string } | undefined;

  const portalFilesDir = path.join(config.storageRoot, 'portal');
  fs.mkdirSync(portalFilesDir, { recursive: true });

  withTransaction(db, () => {
    // -----------------------------------------------------------------------
    // 1. STAFF USERS (All 5 roles, all 12 departments, all lifecycle states)
    // -----------------------------------------------------------------------
    const ensureStaff = (spec: {
      code: string;
      name: string;
      email: string;
      role: string;
      dept: string;
      posSuffix: 'HEAD' | 'SPEC' | 'ASSOC';
      phone: string;
      office: string;
      status?: 'active' | 'pending' | 'suspended' | 'deactivated';
      mustChangePassword?: number;
      failedAttempts?: number;
      lockedUntil?: string | null;
      supervisorId?: number | null;
      isDeptHead?: boolean;
    }): number => {
      const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(spec.email) as { id: number } | undefined;
      if (existing) return existing.id;

      const deptId = deptByCode.get(spec.dept)!;
      const roleId = roleByCode.get(spec.role)!;
      const posId = posByCode.get(`${spec.dept}-${spec.posSuffix}`) ?? null;
      const res = db
        .prepare(
          `INSERT INTO users (
            employee_code, full_name, email, password_hash, role_id,
            primary_department_id, position_id, supervisor_id, phone, office_location,
            status, must_change_password, failed_login_attempts, locked_until, last_login_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          spec.code,
          spec.name,
          spec.email,
          staffHash,
          roleId,
          deptId,
          posId,
          spec.supervisorId ?? null,
          spec.phone,
          spec.office,
          spec.status ?? 'active',
          spec.mustChangePassword ?? 0,
          spec.failedAttempts ?? 0,
          spec.lockedUntil ?? null,
          (spec.status ?? 'active') === 'active' ? isoOffsetDays(-1, 2) : null
        );
      const userId = Number(res.lastInsertRowid);

      db.prepare(
        `INSERT OR IGNORE INTO user_preferences (user_id, email_notifications, in_app_notifications, digest_frequency)
         VALUES (?, 1, 1, 'daily')`
      ).run(userId);

      db.prepare(
        `INSERT INTO user_department_assignments (user_id, department_id, position_id, assignment_type, start_date, is_active, assigned_by, notes)
         VALUES (?, ?, ?, 'primary', ?, 1, ?, 'Primary departmental assignment')`
      ).run(userId, deptId, posId, dateOffsetDays(-180), existingAdmin?.id ?? userId);

      if (spec.isDeptHead) {
        db.prepare('UPDATE departments SET head_user_id = ? WHERE id = ?').run(userId, deptId);
      }

      return userId;
    };

    const adminId =
      existingAdmin?.id ??
      ensureStaff({
        code: 'EMP-0001',
        name: 'System Administrator',
        email: 'admin@qpstempc.test',
        role: 'sys_admin',
        dept: 'MIS',
        posSuffix: 'HEAD',
        phone: '+639170000001',
        office: 'Main Office — 3F',
      });

    const mgmtId = ensureStaff({
      code: 'EMP-0002',
      name: 'Elena Mendoza',
      email: 'mgmt@qpstempc.test',
      role: 'management',
      dept: 'HRC',
      posSuffix: 'HEAD',
      phone: '+639170000002',
      office: 'Executive Wing — 3F',
      supervisorId: adminId,
    });

    const loansHeadId = ensureStaff({
      code: 'EMP-0003',
      name: 'Roberto Villanueva',
      email: 'loans.head@qpstempc.test',
      role: 'dept_head',
      dept: 'LON',
      posSuffix: 'HEAD',
      phone: '+639170000003',
      office: 'Main Office — 2F Loans',
      supervisorId: mgmtId,
      isDeptHead: true,
    });

    const loansStaffId = ensureStaff({
      code: 'EMP-0004',
      name: 'Clarissa Bautista',
      email: 'loans.staff@qpstempc.test',
      role: 'employee',
      dept: 'LON',
      posSuffix: 'SPEC',
      phone: '+639170000004',
      office: 'Main Office — 2F Loans',
      supervisorId: loansHeadId,
    });

    const accHeadId = ensureStaff({
      code: 'EMP-0005',
      name: 'Danilo Reyes',
      email: 'savings.head@qpstempc.test',
      role: 'dept_head',
      dept: 'ACC',
      posSuffix: 'HEAD',
      phone: '+639170000005',
      office: 'Main Office — 2F Accounting',
      supervisorId: mgmtId,
      isDeptHead: true,
    });

    const memHeadId = ensureStaff({
      code: 'EMP-0006',
      name: 'Marisol Aquino',
      email: 'membership.head@qpstempc.test',
      role: 'dept_head',
      dept: 'MEM',
      posSuffix: 'HEAD',
      phone: '+639170000006',
      office: 'Main Office — 1F Member Desk',
      supervisorId: mgmtId,
      isDeptHead: true,
    });

    const memStaffId = ensureStaff({
      code: 'EMP-0007',
      name: 'Carlo Fernandez',
      email: 'membership.staff@qpstempc.test',
      role: 'employee',
      dept: 'MEM',
      posSuffix: 'ASSOC',
      phone: '+639170000007',
      office: 'Main Office — 1F Member Desk',
      supervisorId: memHeadId,
    });

    const misHeadId = ensureStaff({
      code: 'EMP-0008',
      name: 'Patricia Lim',
      email: 'mis.head@qpstempc.test',
      role: 'dept_head',
      dept: 'MIS',
      posSuffix: 'HEAD',
      phone: '+639170000008',
      office: 'Main Office — 3F Server Room',
      supervisorId: mgmtId,
      isDeptHead: true,
    });

    const researchLeadId = ensureStaff({
      code: 'EMP-0009',
      name: 'Dr. Teresa Navarro',
      email: 'research.lead@qpstempc.test',
      role: 'research_staff',
      dept: 'RNI',
      posSuffix: 'HEAD',
      phone: '+639170000009',
      office: 'Main Office — 3F R&I Unit',
      supervisorId: mgmtId,
      isDeptHead: true,
    });

    const mntHeadId = ensureStaff({
      code: 'EMP-0010',
      name: 'Arnel Pascual',
      email: 'maintenance.head@qpstempc.test',
      role: 'dept_head',
      dept: 'MNT',
      posSuffix: 'HEAD',
      phone: '+639170000010',
      office: 'QPSTEMPC Dormitel Wing',
      supervisorId: mgmtId,
      isDeptHead: true,
    });

    const supHeadId = ensureStaff({
      code: 'EMP-0011',
      name: 'Grace Tolentino',
      email: 'supplies.head@qpstempc.test',
      role: 'dept_head',
      dept: 'SUP',
      posSuffix: 'HEAD',
      phone: '+639170000011',
      office: 'Main Stockroom — GF',
      supervisorId: mgmtId,
      isDeptHead: true,
    });

    const colStaffId = ensureStaff({
      code: 'EMP-0012',
      name: 'Victor Ocampo',
      email: 'collection.staff@qpstempc.test',
      role: 'employee',
      dept: 'COL',
      posSuffix: 'SPEC',
      phone: '+639170000012',
      office: 'Main Office — 2F Collection',
      supervisorId: mgmtId,
      isDeptHead: true,
    });

    const hrHeadId = ensureStaff({
      code: 'EMP-0013',
      name: 'Lorna Castillo',
      email: 'hr.head@qpstempc.test',
      role: 'dept_head',
      dept: 'HRC',
      posSuffix: 'HEAD',
      phone: '+639170000013',
      office: 'Main Office — 3F HR/Compliance',
      supervisorId: mgmtId,
      isDeptHead: true,
    });

    const mktStaffId = ensureStaff({
      code: 'EMP-0014',
      name: 'Kevin Soriano',
      email: 'marketing.staff@qpstempc.test',
      role: 'employee',
      dept: 'MKT',
      posSuffix: 'SPEC',
      phone: '+639170000014',
      office: 'Main Office — 1F Outreach',
      supervisorId: mgmtId,
      mustChangePassword: 1,
      isDeptHead: true,
    });

    // Edge-case staff statuses
    ensureStaff({
      code: 'EMP-0015',
      name: 'Jessa Mae Dizon',
      email: 'pending.staff@qpstempc.test',
      role: 'employee',
      dept: 'SAT',
      posSuffix: 'ASSOC',
      phone: '+639170000015',
      office: 'Lucena Satellite Branch',
      supervisorId: mgmtId,
      status: 'pending',
    });

    ensureStaff({
      code: 'EMP-0016',
      name: 'Ramon Morales',
      email: 'suspended.staff@qpstempc.test',
      role: 'employee',
      dept: 'CRK',
      posSuffix: 'SPEC',
      phone: '+639170000016',
      office: 'Main Office — 2F Risk',
      supervisorId: mgmtId,
      status: 'suspended',
    });

    const lockedStaffId = ensureStaff({
      code: 'EMP-0017',
      name: 'Bianca Evangelista',
      email: 'locked.staff@qpstempc.test',
      role: 'employee',
      dept: 'ACC',
      posSuffix: 'ASSOC',
      phone: '+639170000017',
      office: 'Main Office — 2F Accounting',
      supervisorId: accHeadId,
      status: 'active',
      failedAttempts: 5,
      lockedUntil: isoOffsetDays(0, 1),
    });

    ensureStaff({
      code: 'EMP-0018',
      name: 'Edgar Salcedo',
      email: 'deactivated.staff@qpstempc.test',
      role: 'employee',
      dept: 'SUP',
      posSuffix: 'ASSOC',
      phone: '+639170000018',
      office: 'Former Staff',
      supervisorId: supHeadId,
      status: 'deactivated',
    });

    // Secondary / acting cross-department assignments
    db.prepare(
      `INSERT INTO user_department_assignments (user_id, department_id, position_id, assignment_type, start_date, is_active, assigned_by, notes)
       VALUES (?, ?, ?, 'acting', ?, 1, ?, 'Acting Credit Risk Liaison')`
    ).run(colStaffId, deptByCode.get('CRK')!, posByCode.get('CRK-SPEC') ?? null, dateOffsetDays(-45), mgmtId);

    db.prepare(
      `INSERT INTO user_department_assignments (user_id, department_id, position_id, assignment_type, start_date, is_active, assigned_by, notes)
       VALUES (?, ?, ?, 'secondary', ?, 1, ?, 'Satellite Office Digital Support')`
    ).run(misHeadId, deptByCode.get('SAT')!, posByCode.get('SAT-SPEC') ?? null, dateOffsetDays(-60), mgmtId);

    // -----------------------------------------------------------------------
    // 2. MEMBER ACCOUNTS (All 6 portal lifecycle states)
    // -----------------------------------------------------------------------
    const ensureMember = (spec: {
      fullName: string;
      mobile: string;
      email: string;
      membershipNo: string;
      dob: string;
      branch: string;
      address: string;
      agency: string;
      status: 'registered' | 'contact_verified' | 'verification_pending' | 'verified_member' | 'suspended' | 'restricted';
      mobileVerified: number;
      emailVerified: number;
      verifiedBy?: number | null;
      notes?: string;
      restrictionReason?: string;
    }): number => {
      const existing = db.prepare('SELECT id FROM member_accounts WHERE email = ?').get(spec.email) as
        | { id: number }
        | undefined;
      if (existing) return existing.id;

      const memberCode = generateSequentialCode(db, 'MBR', 'member_accounts', 'member_code');
      const now = isoOffsetDays(-14);
      const res = db
        .prepare(
          `INSERT INTO member_accounts (
            member_code, mobile_number, email, password_hash, full_name,
            membership_number, date_of_birth, branch_or_office, address, occupation_or_agency,
            account_status, mobile_verified, email_verified, terms_accepted_at, privacy_accepted_at,
            verification_submitted_at, verification_notes, verified_by, verified_at, restriction_reason,
            last_login_at, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          memberCode,
          spec.mobile,
          spec.email,
          memberHash,
          spec.fullName,
          spec.membershipNo,
          spec.dob,
          spec.branch,
          spec.address,
          spec.agency,
          spec.status,
          spec.mobileVerified,
          spec.emailVerified,
          now,
          now,
          spec.status === 'verification_pending' || spec.status === 'verified_member' ? isoOffsetDays(-10) : null,
          spec.notes ?? '',
          spec.verifiedBy ?? null,
          spec.status === 'verified_member' ? isoOffsetDays(-9) : null,
          spec.restrictionReason ?? '',
          spec.status === 'verified_member' ? isoOffsetDays(0, -3) : isoOffsetDays(-5),
          now
        );
      const memberId = Number(res.lastInsertRowid);

      db.prepare(
        `INSERT OR IGNORE INTO member_notification_preferences (member_id) VALUES (?)`
      ).run(memberId);

      db.prepare(
        `INSERT INTO member_account_history (member_id, actor_type, actor_name, action, summary, created_at)
         VALUES (?, 'system', 'QPSTEMPC Portal', 'ACCOUNT_REGISTERED', ?, ?)`
      ).run(memberId, `Account created with status ${spec.status}.`, now);

      if (spec.status === 'verified_member') {
        db.prepare(
          `INSERT INTO member_account_history (member_id, actor_type, actor_name, action, summary, created_at)
           VALUES (?, 'staff', 'Marisol Aquino', 'MEMBER_VERIFIED', 'Membership reference matched against cooperative masterlist.', ?)`
        ).run(memberId, isoOffsetDays(-9));
      }

      db.prepare(
        `INSERT INTO member_login_history (member_id, event_type, ip_address, user_agent, risk_flag, details, created_at)
         VALUES (?, 'login_success', '127.0.0.1', 'Mozilla/5.0 QPSTEMPC Test Browser', 0, 'Standard password login', ?)`
      ).run(memberId, isoOffsetDays(-1));

      return memberId;
    };

    const member1Id = ensureMember({
      fullName: 'Maria Clara Santos',
      mobile: '+639171000001',
      email: 'member1@qpstempc.test',
      membershipNo: 'QP-2019-0412',
      dob: '1986-05-14',
      branch: 'Lucena Main Office',
      address: 'Brgy. Ibabang Dupay, Lucena City, Quezon',
      agency: 'DepEd Quezon — Lucena West National High School',
      status: 'verified_member',
      mobileVerified: 1,
      emailVerified: 1,
      verifiedBy: memHeadId,
      notes: 'Verified active teacher-member in good standing.',
    });

    const member2Id = ensureMember({
      fullName: 'Jose Rizalino Mercado',
      mobile: '+639171000002',
      email: 'member2@qpstempc.test',
      membershipNo: 'QP-2021-1189',
      dob: '1982-06-19',
      branch: 'Tayabas Satellite Office',
      address: 'Brgy. Wakas, Tayabas City, Quezon',
      agency: 'DepEd Quezon — Luis Palad Integrated High School',
      status: 'verified_member',
      mobileVerified: 1,
      emailVerified: 1,
      verifiedBy: memHeadId,
      notes: 'Verified member with active Loans, Savings, and WebTech tickets.',
    });

    const member3Id = ensureMember({
      fullName: 'Angelica Dela Vega',
      mobile: '+639171000003',
      email: 'member3@qpstempc.test',
      membershipNo: 'QP-2024-8821',
      dob: '1993-11-03',
      branch: 'Sariaya Branch',
      address: 'Poblacion 3, Sariaya, Quezon',
      agency: 'DepEd Quezon — Lutucan Integrated National High School',
      status: 'verification_pending',
      mobileVerified: 1,
      emailVerified: 1,
      notes: 'Submitted membership reference QP-2024-8821 for Membership Department verification.',
    });

    const member4Id = ensureMember({
      fullName: 'Mark Anthony Cruz',
      mobile: '+639171000004',
      email: 'member4@qpstempc.test',
      membershipNo: '',
      dob: '1991-02-22',
      branch: 'Pagbilao District',
      address: 'Brgy. Mapagong, Pagbilao, Quezon',
      agency: 'DepEd Quezon — Pagbilao National High School',
      status: 'contact_verified',
      mobileVerified: 1,
      emailVerified: 0,
    });

    const member5Id = ensureMember({
      fullName: 'Sofia Ramirez',
      mobile: '+639171000005',
      email: 'member5@qpstempc.test',
      membershipNo: '',
      dob: '1995-08-09',
      branch: 'Candelaria District',
      address: 'Brgy. Malabanban Norte, Candelaria, Quezon',
      agency: 'DepEd Quezon — Manuel S. Enverga Memorial School',
      status: 'registered',
      mobileVerified: 0,
      emailVerified: 0,
    });

    const member6Id = ensureMember({
      fullName: 'Ricardo Dalisay',
      mobile: '+639171000006',
      email: 'member6@qpstempc.test',
      membershipNo: 'QP-2020-3304',
      dob: '1984-09-17',
      branch: 'Gumaca Branch',
      address: 'Brgy. Peñafrancia, Gumaca, Quezon',
      agency: 'DepEd Quezon — Gumaca National High School',
      status: 'restricted',
      mobileVerified: 1,
      emailVerified: 1,
      restrictionReason: 'Temporary restriction pending clarification of mismatched beneficiary records.',
    });

    ensureMember({
      fullName: 'Nadine Alcantara',
      mobile: '+639171000007',
      email: 'member7@qpstempc.test',
      membershipNo: 'QP-2018-0912',
      dob: '1980-03-30',
      branch: 'Lucena Main Office',
      address: 'Brgy. Gulang-Gulang, Lucena City',
      agency: 'Retired Member',
      status: 'suspended',
      mobileVerified: 1,
      emailVerified: 1,
      restrictionReason: 'Account suspended at member request after lost mobile device.',
    });

    // Member CRM Notes
    const upsertCrmNote = db.prepare(
      `INSERT OR REPLACE INTO member_crm_notes (member_id, notes, updated_by, updated_at)
       VALUES (?, ?, ?, datetime('now'))`
    );
    upsertCrmNote.run(
      member1Id,
      'Long-time cooperative member (since 2019). Prefers digital PDF copies of amortization schedules; rapid responder.',
      loansHeadId
    );
    upsertCrmNote.run(
      member2Id,
      'Active across Loans, Savings, and WebTech. Remind member about 3-open-ticket limit when submitting additional inquiries.',
      memHeadId
    );
    upsertCrmNote.run(
      member3Id,
      'Awaiting physical masterlist cross-check with Sariaya branch officer before approving verification.',
      memStaffId
    );

    // -----------------------------------------------------------------------
    // 3. MEMBER PORTAL CONVERSATIONS (Continuous history + All 9 statuses +
    //    Attachments + Reactions + Quote Replies + Internal Notes + Labels + CSAT + SLA)
    // -----------------------------------------------------------------------
    const createConversation = (spec: {
      memberId: number;
      categorySlug: string;
      subject: string;
      deptCode?: string;
      assigneeId?: number | null;
      status:
        | 'new'
        | 'pending_assignment'
        | 'assigned'
        | 'in_progress'
        | 'waiting_for_member'
        | 'waiting_for_department'
        | 'resolved'
        | 'closed'
        | 'reopened';
      priority: 'low' | 'medium' | 'high' | 'urgent';
      createdOffsetDays: number;
      lastActivityOffsetDays: number;
      firstResponseOffsetDays?: number | null;
      resolvedOffsetDays?: number | null;
      closedOffsetDays?: number | null;
      reopenCount?: number;
      escalationLevel?: number;
      escalationReason?: string;
      resolutionSummary?: string;
      labels?: string[];
    }): { id: number; code: string } => {
      const cat = catBySlug.get(spec.categorySlug)!;
      const code = generateSequentialCode(db, 'CONV', 'member_conversations', 'conversation_code');
      const deptId = spec.deptCode ? deptByCode.get(spec.deptCode)! : cat.default_department_id;
      const createdAt = isoOffsetDays(spec.createdOffsetDays);
      const lastActivity = isoOffsetDays(spec.lastActivityOffsetDays);
      const res = db
        .prepare(
          `INSERT INTO member_conversations (
            conversation_code, member_id, category_id, subject, assigned_department_id,
            assigned_employee_id, status, priority, escalation_level, escalation_reason,
            resolution_summary, resolved_by, first_staff_response_at, resolved_at, closed_at,
            reopened_at, reopen_count, last_activity_at, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          code,
          spec.memberId,
          cat.id,
          spec.subject,
          deptId,
          spec.assigneeId ?? null,
          spec.status,
          spec.priority,
          spec.escalationLevel ?? 0,
          spec.escalationReason ?? '',
          spec.resolutionSummary ?? '',
          spec.resolvedOffsetDays != null ? (spec.assigneeId ?? loansHeadId) : null,
          spec.firstResponseOffsetDays != null ? isoOffsetDays(spec.firstResponseOffsetDays) : null,
          spec.resolvedOffsetDays != null ? isoOffsetDays(spec.resolvedOffsetDays) : null,
          spec.closedOffsetDays != null ? isoOffsetDays(spec.closedOffsetDays) : null,
          spec.status === 'reopened' ? isoOffsetDays(spec.lastActivityOffsetDays) : null,
          spec.reopenCount ?? 0,
          lastActivity,
          createdAt,
          lastActivity
        );
      const convId = Number(res.lastInsertRowid);

      for (const lblSlug of spec.labels ?? []) {
        const lid = labelBySlug.get(lblSlug);
        if (lid) {
          db.prepare(
            `INSERT OR IGNORE INTO conversation_label_links (conversation_id, label_id, added_by)
             VALUES (?, ?, ?)`
          ).run(convId, lid, spec.assigneeId ?? loansHeadId);
        }
      }
      return { id: convId, code };
    };

    const addConvMsg = (spec: {
      convId: number;
      senderType: 'member' | 'staff' | 'system';
      memberId?: number | null;
      userId?: number | null;
      visibility?: 'public' | 'internal_note';
      body: string;
      replyToId?: number | null;
      offsetDays: number;
      offsetHours?: number;
    }): number => {
      const res = db
        .prepare(
          `INSERT INTO member_conversation_messages (
            conversation_id, sender_type, sender_member_id, sender_user_id,
            visibility, body, reply_to_message_id, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          spec.convId,
          spec.senderType,
          spec.memberId ?? null,
          spec.userId ?? null,
          spec.visibility ?? 'public',
          spec.body,
          spec.replyToId ?? null,
          isoOffsetDays(spec.offsetDays, spec.offsetHours ?? 0)
        );
      return Number(res.lastInsertRowid);
    };

    // 3A. Maria Clara — Continuous Multi-Ticket Loans History (Closed -> Resolved -> Active In-Progress)
    const convLoanClosed = createConversation({
      memberId: member1Id,
      categorySlug: 'loans',
      subject: '2025 Mid-Year Emergency Loan Balance Inquiry',
      assigneeId: loansStaffId,
      status: 'closed',
      priority: 'medium',
      createdOffsetDays: -45,
      firstResponseOffsetDays: -45,
      resolvedOffsetDays: -44,
      closedOffsetDays: -42,
      lastActivityOffsetDays: -42,
      resolutionSummary: 'Provided verified loan balance summary and remaining 3 payroll deduction schedule.',
      labels: ['loan-processing'],
    });
    addConvMsg({
      convId: convLoanClosed.id,
      senderType: 'member',
      memberId: member1Id,
      body: 'Good morning! May I check how many payroll deductions remain on my 2025 Mid-Year Emergency Loan?',
      offsetDays: -45,
    });
    addConvMsg({
      convId: convLoanClosed.id,
      senderType: 'staff',
      userId: loansStaffId,
      body: 'Good day, Maria Clara! Per our Loans coordination record, you have 3 remaining monthly amortizations ending next quarter. Please let us know if you need an updated clearance letter.',
      offsetDays: -45,
      offsetHours: 2,
    });
    addConvMsg({
      convId: convLoanClosed.id,
      senderType: 'member',
      memberId: member1Id,
      body: 'Thank you so much, that answers my question completely!',
      offsetDays: -44,
    });
    db.prepare(
      `INSERT INTO conversation_ratings (conversation_id, member_id, rating, feedback, created_at)
       VALUES (?, ?, 5, 'Very fast and polite response from the Loans team!', ?)`
    ).run(convLoanClosed.id, member1Id, isoOffsetDays(-42));

    const convLoanResolved = createConversation({
      memberId: member1Id,
      categorySlug: 'loans',
      subject: 'Salary Loan Renewal Eligibility Check',
      assigneeId: loansHeadId,
      status: 'resolved',
      priority: 'medium',
      createdOffsetDays: -5,
      firstResponseOffsetDays: -5,
      resolvedOffsetDays: -2,
      lastActivityOffsetDays: -2,
      resolutionSummary: 'Confirmed eligibility for Salary Loan renewal after 50% principal payment threshold.',
      labels: ['loan-processing'],
    });
    addConvMsg({
      convId: convLoanResolved.id,
      senderType: 'member',
      memberId: member1Id,
      body: 'Hello Loans team, am I eligible to apply for a Salary Loan renewal this month?',
      offsetDays: -5,
    });
    addConvMsg({
      convId: convLoanResolved.id,
      senderType: 'staff',
      userId: loansHeadId,
      body: 'Hi Maria Clara! Yes, you have passed the 50% principal repayment requirement. You may open a fresh renewal application once your latest payslip and DepEd ID are ready.',
      offsetDays: -4,
    });
    // Left unrated & resolved within 7 days so user can test BOTH rating AND reopening!

    const convLoanActive = createConversation({
      memberId: member1Id,
      categorySlug: 'loans',
      subject: 'Multi-Purpose Loan Application & Document Submission',
      assigneeId: loansStaffId,
      status: 'in_progress',
      priority: 'high',
      createdOffsetDays: -1,
      firstResponseOffsetDays: -1,
      lastActivityOffsetDays: 0,
      labels: ['loan-processing', 'needs-document'],
    });
    const m1 = addConvMsg({
      convId: convLoanActive.id,
      senderType: 'member',
      memberId: member1Id,
      body: 'Good day! I am submitting my Multi-Purpose Loan supporting documents (latest payslip PDF and ID photo). Could you confirm if anything else is needed?',
      offsetDays: -1,
      offsetHours: 0,
    });
    addConvMsg({
      convId: convLoanActive.id,
      senderType: 'staff',
      userId: loansStaffId,
      visibility: 'internal_note',
      body: 'Internal check: Verified Payslip net take-home pay meets DepEd statutory threshold. Waiting for Loans Head final computation check.',
      offsetDays: -1,
      offsetHours: 3,
    });
    const m2 = addConvMsg({
      convId: convLoanActive.id,
      senderType: 'staff',
      userId: loansStaffId,
      body: 'Thank you, Maria Clara! We received your payslip PDF and valid ID photo. Our Loans Officer is completing the amortization computation and will post the signed schedule here shortly.',
      replyToId: m1,
      offsetDays: -1,
      offsetHours: 4,
    });
    addConvMsg({
      convId: convLoanActive.id,
      senderType: 'member',
      memberId: member1Id,
      body: 'Noted with thanks! I also attached the co-maker consent slip just in case.',
      replyToId: m2,
      offsetDays: 0,
      offsetHours: -2,
    });

    // Emoji reactions on active thread
    db.prepare(
      `INSERT OR IGNORE INTO message_reactions (message_id, actor_type, actor_id, actor_name, emoji)
       VALUES (?, 'member', ?, 'Maria Clara Santos', '👍'),
              (?, 'staff', ?, 'Clarissa Bautista', '✅')`
    ).run(m2, member1Id, m1, loansStaffId);

    // Real downloadable PDF & PNG attachments for the active Loans thread
    const loanPdfBuf = createValidPdfBuffer('QPSTEMPC Sample Member Payslip Summary', [
      'Member: Maria Clara Santos (QP-2019-0412)',
      'Station: Lucena West National High School',
      'Document Type: Sample Test Payslip Attachment for Portal Verification',
      'Status: Verified Test File — Safe for Preview & Download',
    ]);
    const loanPdfStored = `test-portal-payslip-${convLoanActive.code}.pdf`;
    const loanPdfInfo = writeUploadFile(portalFilesDir, loanPdfStored, loanPdfBuf);

    const pngBuf = Buffer.from(SAMPLE_PNG_BASE64, 'base64');
    const loanImgStored = `test-portal-id-sample-${convLoanActive.code}.png`;
    const loanImgInfo = writeUploadFile(portalFilesDir, loanImgStored, pngBuf);

    db.prepare(
      `INSERT INTO member_conversation_attachments (
        conversation_id, message_id, uploader_type, uploader_member_id,
        original_filename, stored_filename, mime_type, file_size, sha256_hash, scan_status, created_at
      ) VALUES (?, ?, 'member', ?, ?, ?, 'application/pdf', ?, ?, 'scanner_unavailable', ?)`
    ).run(
      convLoanActive.id,
      m1,
      member1Id,
      'Santos_MariaClara_Payslip_Oct2026.pdf',
      loanPdfStored,
      loanPdfInfo.fileSize,
      loanPdfInfo.hash,
      isoOffsetDays(-1)
    );

    db.prepare(
      `INSERT INTO member_conversation_attachments (
        conversation_id, message_id, uploader_type, uploader_member_id,
        original_filename, stored_filename, mime_type, file_size, sha256_hash, scan_status, created_at
      ) VALUES (?, ?, 'member', ?, ?, ?, 'image/png', ?, ?, 'scanner_unavailable', ?)`
    ).run(
      convLoanActive.id,
      m1,
      member1Id,
      'DepEd_ID_Sample.png',
      loanImgStored,
      loanImgInfo.fileSize,
      loanImgInfo.hash,
      isoOffsetDays(-1)
    );

    db.prepare('UPDATE member_accounts SET storage_used_bytes = ? WHERE id = ?').run(
      loanPdfInfo.fileSize + loanImgInfo.fileSize,
      member1Id
    );

    // 3B. Maria Clara — Dormitel thread (pending_assignment)
    const convDormitel = createConversation({
      memberId: member1Id,
      categorySlug: 'dormitel',
      subject: 'QPSTEMPC Dormitel Weekend Room Reservation (2 Nights)',
      assigneeId: null,
      status: 'pending_assignment',
      priority: 'medium',
      createdOffsetDays: -1,
      lastActivityOffsetDays: -1,
      labels: ['callback-requested'],
    });
    addConvMsg({
      convId: convDormitel.id,
      senderType: 'member',
      memberId: member1Id,
      body: 'Hello Dormitel team! Are there twin-sharing rooms available next Friday to Sunday for our regional seminar in Lucena?',
      offsetDays: -1,
    });

    // 3C. Jose Rizalino (member2) — 3 OPEN tickets across 3 departments (Tests Ticket Limit = 3 total & 1 per dept!)
    const convM2Loan = createConversation({
      memberId: member2Id,
      categorySlug: 'loans',
      subject: 'Loan Restructuring Computation Request (SLA Breached)',
      assigneeId: loansHeadId,
      status: 'waiting_for_department',
      priority: 'urgent',
      createdOffsetDays: -4,
      firstResponseOffsetDays: -3,
      lastActivityOffsetDays: -3,
      escalationLevel: 1,
      escalationReason: 'Awaiting Accounting remittance posting confirmation prior to restructuring.',
      labels: ['urgent-follow-up', 'loan-processing'],
    });
    addConvMsg({
      convId: convM2Loan.id,
      senderType: 'member',
      memberId: member2Id,
      body: 'Good day, I would like to request a restructuring calculation for my existing Regular Loan.',
      offsetDays: -4,
    });
    addConvMsg({
      convId: convM2Loan.id,
      senderType: 'staff',
      userId: loansHeadId,
      body: 'We have coordinated with Accounting to verify your latest remittance posting before finalizing your restructuring table.',
      offsetDays: -3,
    });

    const convM2Savings = createConversation({
      memberId: member2Id,
      categorySlug: 'savings',
      subject: 'Share Capital Dividend Posting Verification',
      assigneeId: null,
      status: 'new',
      priority: 'high',
      createdOffsetDays: -2, // Intentionally > 8h SLA first response breach!
      lastActivityOffsetDays: -2,
      labels: ['payment-reconcile'],
    });
    addConvMsg({
      convId: convM2Savings.id,
      senderType: 'member',
      memberId: member2Id,
      body: 'Hello Accounting/Savings team, may I verify when the annual share capital dividend certificate will be posted for Tayabas members?',
      offsetDays: -2,
    });

    const convM2Webtech = createConversation({
      memberId: member2Id,
      categorySlug: 'webtech',
      subject: 'Authenticator App Setup Question for Member Portal',
      assigneeId: misHeadId,
      status: 'assigned',
      priority: 'medium',
      createdOffsetDays: 0,
      lastActivityOffsetDays: 0,
    });
    addConvMsg({
      convId: convM2Webtech.id,
      senderType: 'member',
      memberId: member2Id,
      body: 'Hi WebTech! Can I use Google Authenticator on Android for Member Portal 2FA, and what happens if I change phones?',
      offsetDays: 0,
      offsetHours: -4,
    });

    // 3D. Waiting for member + Reopened + Closed CSAT conversations
    const convM3Mem = createConversation({
      memberId: member3Id,
      categorySlug: 'membership',
      subject: 'Follow-up on Membership Verification Reference QP-2024-8821',
      assigneeId: memStaffId,
      status: 'waiting_for_member',
      priority: 'medium',
      createdOffsetDays: -3,
      firstResponseOffsetDays: -3,
      lastActivityOffsetDays: -1,
      labels: ['needs-document'],
    });
    addConvMsg({
      convId: convM3Mem.id,
      senderType: 'member',
      memberId: member3Id,
      body: 'Hello Membership team, I submitted my reference number QP-2024-8821. Do you need my school assignment letter?',
      offsetDays: -3,
    });
    addConvMsg({
      convId: convM3Mem.id,
      senderType: 'staff',
      userId: memStaffId,
      body: 'Hi Angelica! Yes, please attach a clear photo of your valid DepEd ID or latest appointment/payslip so we can complete your verification right away.',
      offsetDays: -1,
    });

    const convM1Reopened = createConversation({
      memberId: member1Id,
      categorySlug: 'savings',
      subject: 'Passbook Update Schedule at Lucena Main Office',
      assigneeId: accHeadId,
      status: 'reopened',
      priority: 'low',
      createdOffsetDays: -8,
      firstResponseOffsetDays: -8,
      resolvedOffsetDays: -6,
      lastActivityOffsetDays: -1,
      reopenCount: 1,
      labels: ['payment-reconcile'],
    });
    addConvMsg({
      convId: convM1Reopened.id,
      senderType: 'member',
      memberId: member1Id,
      body: 'What hours can I bring my savings passbook for physical printing?',
      offsetDays: -8,
    });
    addConvMsg({
      convId: convM1Reopened.id,
      senderType: 'staff',
      userId: accHeadId,
      body: 'Passbook printing is open Monday to Friday, 8:00 AM to 4:30 PM at Window 2.',
      offsetDays: -8,
      offsetHours: 2,
    });
    addConvMsg({
      convId: convM1Reopened.id,
      senderType: 'member',
      memberId: member1Id,
      body: 'Reopening briefly — can an authorized representative bring my passbook with a signed authorization letter?',
      offsetDays: -1,
    });

    const convM2Closed = createConversation({
      memberId: member2Id,
      categorySlug: 'general-inquiries',
      subject: 'General Assembly Registration Dates',
      assigneeId: memHeadId,
      status: 'closed',
      priority: 'low',
      createdOffsetDays: -20,
      firstResponseOffsetDays: -20,
      resolvedOffsetDays: -19,
      closedOffsetDays: -18,
      lastActivityOffsetDays: -18,
      resolutionSummary: 'Shared General Assembly registration window and proxy guidelines.',
    });
    addConvMsg({
      convId: convM2Closed.id,
      senderType: 'member',
      memberId: member2Id,
      body: 'When does General Assembly pre-registration open for Tayabas members?',
      offsetDays: -20,
    });
    addConvMsg({
      convId: convM2Closed.id,
      senderType: 'staff',
      userId: memHeadId,
      body: 'Pre-registration opens 30 days prior to the assembly date via your Satellite Office and the Member Portal Announcements board.',
      offsetDays: -20,
      offsetHours: 1,
    });
    db.prepare(
      `INSERT INTO conversation_ratings (conversation_id, member_id, rating, feedback, created_at)
       VALUES (?, ?, 4, 'Clear schedule information, thank you!', ?)`
    ).run(convM2Closed.id, member2Id, isoOffsetDays(-18));

    // Conversation audit histories
    const insertConvHist = db.prepare(
      `INSERT INTO member_conversation_history (conversation_id, actor_type, actor_name, action, from_status, to_status, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insertConvHist.run(convLoanActive.id, 'member', 'Maria Clara Santos', 'CREATED', '', 'new', 'Conversation opened under Loans.', isoOffsetDays(-1));
    insertConvHist.run(convLoanActive.id, 'staff', 'Clarissa Bautista', 'STATUS_CHANGED', 'new', 'in_progress', 'Assigned and reviewing uploaded loan documents.', isoOffsetDays(-1, 3));
    insertConvHist.run(convM2Loan.id, 'staff', 'Roberto Villanueva', 'ESCALATED', 'in_progress', 'waiting_for_department', 'Waiting for Accounting remittance verification.', isoOffsetDays(-3));

    // Member Notifications
    const insertMemberNotif = db.prepare(
      `INSERT INTO member_notifications (member_id, title, body, category, link_path, is_read, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    insertMemberNotif.run(member1Id, 'New reply in Loans conversation', `Clarissa Bautista replied to ${convLoanActive.code}.`, 'conversation', `/portal/conversations/${convLoanActive.id}`, 0, isoOffsetDays(0, -1));
    insertMemberNotif.run(member1Id, 'Conversation resolved — Share your feedback', `Rate your experience on ${convLoanResolved.code}.`, 'csat', `/portal/conversations/${convLoanResolved.id}`, 0, isoOffsetDays(-2));
    insertMemberNotif.run(member2Id, 'Loans ticket escalated for coordination', `${convM2Loan.code} is under joint review with Accounting.`, 'conversation', `/portal/conversations/${convM2Loan.id}`, 0, isoOffsetDays(-3));
    insertMemberNotif.run(member3Id, 'Membership verification follow-up', 'Please attach a clear ID photo to complete your membership verification.', 'verification', `/portal/conversations/${convM3Mem.id}`, 0, isoOffsetDays(-1));

    // RA 10173 Privacy Requests (All active review states)
    const dsr1 = generateSequentialCode(db, 'DSR', 'member_privacy_requests', 'request_code');
    const dsr2 = generateSequentialCode(db, 'DSR', 'member_privacy_requests', 'request_code');
    const dsr3 = generateSequentialCode(db, 'DSR', 'member_privacy_requests', 'request_code');
    const insertDsr = db.prepare(
      `INSERT INTO member_privacy_requests (request_code, member_id, request_type, reason, status, handled_by, resolution_notes, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insertDsr.run(dsr1, member1Id, 'rectification', 'Requesting update of school station address after transfer to Lucena West NHS.', 'submitted', null, '', isoOffsetDays(-1), isoOffsetDays(-1));
    insertDsr.run(dsr2, member2Id, 'data_export', 'Requesting certified copy of 2025–2026 portal inquiry history for personal records.', 'in_review', hrHeadId, 'Reviewing member identity and preparing export summary.', isoOffsetDays(-3), isoOffsetDays(-2));
    insertDsr.run(dsr3, member6Id, 'objection', 'Opt-out of non-essential promotional SMS advisories.', 'completed', hrHeadId, 'Updated marketing preference; transactional security alerts remain active.', isoOffsetDays(-10), isoOffsetDays(-8));

    // Extra Portal Announcements (Pinned urgent, Verified-only, Draft)
    db.prepare(
      `INSERT INTO portal_announcements (title, summary, body, audience, priority, is_pinned, approval_status, author_id, approved_by, published_at, created_at)
       VALUES
       ('Year-End Loan Application Cut-Off Advisory', 'Submit complete loan documentation by December 15 for year-end release.', 'Members planning to file Multi-Purpose or Emergency Loan applications before year-end are advised to submit complete documentary requirements via the Member Portal Loans channel on or before December 15.', 'verified_members', 'urgent', 1, 'published', ?, ?, ?, ?),
       ('Scheduled Saturday Portal Maintenance Window', 'Brief 30-minute maintenance window this Saturday at 11:00 PM PHT.', 'MIS will perform routine encrypted database backup verification and security patching on Saturday from 11:00 PM to 11:30 PM PHT.', 'all', 'normal', 0, 'published', ?, ?, ?, ?),
       ('Draft: 2027 Annual General Assembly Notice', 'Pending Management approval before publication.', 'Draft advisory detailing tentative assembly venue, quorum guidelines, and election timeline.', 'all', 'important', 0, 'pending_approval', ?, NULL, NULL, ?)`
    ).run(
      loansHeadId, mgmtId, isoOffsetDays(-2), isoOffsetDays(-2),
      misHeadId, mgmtId, isoOffsetDays(-1), isoOffsetDays(-1),
      memHeadId, isoOffsetDays(0)
    );

    // -----------------------------------------------------------------------
    // 4. TASKS (All 6 statuses, 4 priorities, 3 scopes, overdue, recurring,
    //    verified, escalated, checklists, dependencies, comments, history)
    // -----------------------------------------------------------------------
    const createTask = (spec: {
      title: string;
      desc: string;
      scope: 'individual' | 'team' | 'department';
      dept: string;
      creatorId: number;
      assigneeId: number | null;
      status: 'todo' | 'in_progress' | 'in_review' | 'blocked' | 'completed' | 'cancelled';
      priority: 'low' | 'medium' | 'high' | 'critical';
      startOffset: number;
      dueOffset: number;
      isRecurring?: number;
      recurrenceRule?: string;
      verifiedBy?: number | null;
      escalationLevel?: number;
    }): number => {
      const code = generateSequentialCode(db, 'TSK', 'tasks', 'task_code');
      const res = db
        .prepare(
          `INSERT INTO tasks (
            task_code, title, description, task_scope, department_id, creator_id, assignee_id,
            status, priority, start_date, due_date, completed_at, verified_by, verified_at,
            is_recurring, recurrence_rule, escalation_level, escalated_at, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          code,
          spec.title,
          spec.desc,
          spec.scope,
          deptByCode.get(spec.dept)!,
          spec.creatorId,
          spec.assigneeId,
          spec.status,
          spec.priority,
          dateOffsetDays(spec.startOffset),
          dateOffsetDays(spec.dueOffset),
          spec.status === 'completed' ? isoOffsetDays(-1) : null,
          spec.verifiedBy ?? null,
          spec.verifiedBy ? isoOffsetDays(-1) : null,
          spec.isRecurring ?? 0,
          spec.recurrenceRule ?? '',
          spec.escalationLevel ?? 0,
          spec.escalationLevel ? isoOffsetDays(-1) : null,
          isoOffsetDays(spec.startOffset)
        );
      const id = Number(res.lastInsertRowid);
      db.prepare(
        `INSERT INTO task_history (task_id, actor_id, action, field_name, old_value, new_value, created_at)
         VALUES (?, ?, 'CREATED', 'status', '', ?, ?)`
      ).run(id, spec.creatorId, spec.status, isoOffsetDays(spec.startOffset));
      return id;
    };

    const tsk1 = createTask({
      title: 'Reconcile Q4 DepEd Payroll Remittance Batch #42',
      desc: 'Cross-check district payroll remittance schedules against Loans and Savings posting logs.',
      scope: 'department',
      dept: 'ACC',
      creatorId: accHeadId,
      assigneeId: accHeadId,
      status: 'in_progress',
      priority: 'critical',
      startOffset: -6,
      dueOffset: -2, // Overdue!
      escalationLevel: 1,
    });
    const tsk2 = createTask({
      title: 'Verify Pending Member Portal Registrations (Sariaya & Tayabas)',
      desc: 'Validate submitted membership reference numbers against official masterlist records.',
      scope: 'team',
      dept: 'MEM',
      creatorId: memHeadId,
      assigneeId: memStaffId,
      status: 'todo',
      priority: 'high',
      startOffset: -2,
      dueOffset: 3,
      isRecurring: 1,
      recurrenceRule: 'WEEKLY_MON',
    });
    const tsk3 = createTask({
      title: 'Prepare Monthly Loan Delinquency Watchlist Summary',
      desc: 'Compile 30/60/90-day past-due accounts for Collection & Credit Risk coordination.',
      scope: 'team',
      dept: 'LON',
      creatorId: loansHeadId,
      assigneeId: loansStaffId,
      status: 'in_review',
      priority: 'high',
      startOffset: -5,
      dueOffset: 1,
    });
    const tsk4 = createTask({
      title: 'Deploy Automated Encrypted SQLite Off-Site Backup Cron',
      desc: 'Configure encrypted nightly snapshot transfer and test restore checksum validation.',
      scope: 'individual',
      dept: 'MIS',
      creatorId: misHeadId,
      assigneeId: misHeadId,
      status: 'blocked',
      priority: 'critical',
      startOffset: -7,
      dueOffset: -1, // Overdue & blocked
    });
    const tsk5 = createTask({
      title: 'Quarterly Dormitel Fire Extinguisher & Emergency Lighting Inspection',
      desc: 'Inspect all 3 floors of QPSTEMPC Dormitel and update compliance tags.',
      scope: 'department',
      dept: 'MNT',
      creatorId: mntHeadId,
      assigneeId: mntHeadId,
      status: 'completed',
      priority: 'medium',
      startOffset: -12,
      dueOffset: -4,
      verifiedBy: mgmtId,
    });
    const tsk6 = createTask({
      title: 'Consolidate Q4 Branch Office Supplies Requisitions',
      desc: 'Aggregate bond paper, toner, and passbook stock requirements across Main and Satellite offices.',
      scope: 'department',
      dept: 'SUP',
      creatorId: supHeadId,
      assigneeId: supHeadId,
      status: 'in_progress',
      priority: 'medium',
      startOffset: -3,
      dueOffset: 5,
    });
    createTask({
      title: 'Draft Legacy Paper Form Printing Order (Superseded by Portal)',
      desc: 'Cancelled after shifting member inquiry forms to QPSTEMPC LINK Member Portal.',
      scope: 'individual',
      dept: 'MKT',
      creatorId: mktStaffId,
      assigneeId: mktStaffId,
      status: 'cancelled',
      priority: 'low',
      startOffset: -15,
      dueOffset: -5,
    });
    const tsk8 = createTask({
      title: 'Audit RA 10173 Privacy Consent Logs & Retention Schedule',
      desc: 'Review member consent timestamps and pending Data Subject Requests.',
      scope: 'department',
      dept: 'HRC',
      creatorId: hrHeadId,
      assigneeId: hrHeadId,
      status: 'in_progress',
      priority: 'high',
      startOffset: -4,
      dueOffset: 4,
    });

    // Checklists, Dependencies, Comments
    db.prepare(
      `INSERT INTO task_checklists (task_id, label, is_completed, completed_by, completed_at, sort_order) VALUES
       (?, 'Download DepEd Region IV-A remittance file', 1, ?, ?, 1),
       (?, 'Match Loans amortization deductions', 1, ?, ?, 2),
       (?, 'Reconcile 4 unposted district variance entries', 0, NULL, NULL, 3),
       (?, 'Check Sariaya branch reference QP-2024-8821', 0, NULL, NULL, 1),
       (?, 'Update verified status & notify member', 0, NULL, NULL, 2)`
    ).run(tsk1, accHeadId, isoOffsetDays(-3), tsk1, accHeadId, isoOffsetDays(-2), tsk1, tsk2, tsk2);

    db.prepare(
      `INSERT INTO task_dependencies (task_id, depends_on_task_id, dependency_type) VALUES
       (?, ?, 'blocks'),
       (?, ?, 'relates_to')`
    ).run(tsk3, tsk1, tsk8, tsk2);

    db.prepare(
      `INSERT INTO task_comments (task_id, user_id, body, created_at) VALUES
       (?, ?, 'Waiting on final variance breakdown from Lucena West payroll liaison.', ?),
       (?, ?, 'Draft watchlist uploaded for Loans Head verification before Friday committee meeting.', ?),
       (?, ?, 'Blocked pending procurement approval for external encrypted NAS target.', ?)`
    ).run(
      tsk1, accHeadId, isoOffsetDays(-1),
      tsk3, loansStaffId, isoOffsetDays(-1),
      tsk4, misHeadId, isoOffsetDays(-2)
    );

    // -----------------------------------------------------------------------
    // 5. INTERDEPARTMENTAL REQUESTS (All 9 statuses + comments + history)
    // -----------------------------------------------------------------------
    const createReq = (spec: {
      title: string;
      category: string;
      desc: string;
      fromDept: string;
      toDept: string;
      requesterId: number;
      assignedToId?: number | null;
      priority: 'low' | 'medium' | 'high' | 'urgent';
      status:
        | 'submitted'
        | 'under_review'
        | 'clarification_needed'
        | 'accepted'
        | 'in_progress'
        | 'rejected'
        | 'escalated'
        | 'completed'
        | 'closed';
      deadlineOffset: number;
      resolutionNotes?: string;
    }): number => {
      const code = generateSequentialCode(db, 'REQ', 'requests', 'request_code');
      const res = db
        .prepare(
          `INSERT INTO requests (
            request_code, title, category, description, originating_department_id,
            receiving_department_id, requester_id, assigned_to_id, priority, status,
            deadline, resolution_notes, escalated_at, completed_at, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          code,
          spec.title,
          spec.category,
          spec.desc,
          deptByCode.get(spec.fromDept)!,
          deptByCode.get(spec.toDept)!,
          spec.requesterId,
          spec.assignedToId ?? null,
          spec.priority,
          spec.status,
          dateOffsetDays(spec.deadlineOffset),
          spec.resolutionNotes ?? '',
          spec.status === 'escalated' ? isoOffsetDays(-1) : null,
          spec.status === 'completed' || spec.status === 'closed' ? isoOffsetDays(-2) : null,
          isoOffsetDays(-5)
        );
      const id = Number(res.lastInsertRowid);
      db.prepare(
        `INSERT INTO request_history (request_id, actor_id, from_status, to_status, notes, created_at)
         VALUES (?, ?, '', ?, 'Initial interdepartmental request routing.', ?)`
      ).run(id, spec.requesterId, spec.status, isoOffsetDays(-5));
      return id;
    };

    const req1 = createReq({
      title: 'Verify Remittance Posting for Member QP-2021-1189',
      category: 'Financial Coordination',
      desc: 'Loans requires Accounting confirmation of Oct 2026 payroll deduction before computing restructuring.',
      fromDept: 'LON',
      toDept: 'ACC',
      requesterId: loansHeadId,
      assignedToId: accHeadId,
      priority: 'urgent',
      status: 'in_progress',
      deadlineOffset: 1,
    });
    createReq({
      title: 'Provision Workstation & VPN Access for New Satellite Clerk',
      category: 'IT Service Request',
      desc: 'Prepare desktop, email credential, and restricted LINK account for incoming Lucena/Tayabas support staff.',
      fromDept: 'HRC',
      toDept: 'MIS',
      requesterId: hrHeadId,
      assignedToId: misHeadId,
      priority: 'high',
      status: 'submitted',
      deadlineOffset: 4,
    });
    const req3 = createReq({
      title: 'Clarify Beneficiary Change Documentation for Restricted Member',
      category: 'Membership Verification',
      desc: 'Requesting HR/Compliance guidance on notarized affidavit requirement for beneficiary update.',
      fromDept: 'MEM',
      toDept: 'HRC',
      requesterId: memHeadId,
      assignedToId: hrHeadId,
      priority: 'medium',
      status: 'clarification_needed',
      deadlineOffset: 3,
    });
    createReq({
      title: 'Replenish 500 Passbook Booklets for Main & Satellite Windows',
      category: 'Supplies Issuance',
      desc: 'Low passbook stock ahead of dividend posting season.',
      fromDept: 'ACC',
      toDept: 'SUP',
      requesterId: accHeadId,
      assignedToId: supHeadId,
      priority: 'high',
      status: 'accepted',
      deadlineOffset: 5,
    });
    createReq({
      title: 'Repair Air-Conditioning Unit in Dormitel Room 204',
      category: 'Facility Maintenance',
      desc: 'Compressor noise reported by guest; requires technician check before weekend booking.',
      fromDept: 'MEM',
      toDept: 'MNT',
      requesterId: memStaffId,
      assignedToId: mntHeadId,
      priority: 'urgent',
      status: 'escalated',
      deadlineOffset: -1,
    });
    createReq({
      title: 'Provide 3-Year Past-Due Aging Data for Credit Risk Scoring Model',
      category: 'Data & Analytics',
      desc: 'Anonymized delinquency cohort summary needed for R&I / Credit Risk study.',
      fromDept: 'RNI',
      toDept: 'COL',
      requesterId: researchLeadId,
      assignedToId: colStaffId,
      priority: 'medium',
      status: 'under_review',
      deadlineOffset: 7,
    });
    createReq({
      title: 'Print 2,000 Promotional Flyers (Unbudgeted Rush Request)',
      category: 'Procurement',
      desc: 'Rush print request outside approved Q4 Marketing budget.',
      fromDept: 'MKT',
      toDept: 'SUP',
      requesterId: mktStaffId,
      assignedToId: supHeadId,
      priority: 'low',
      status: 'rejected',
      deadlineOffset: -3,
      resolutionNotes: 'Rejected: Outside Q4 approved supplies budget; resubmit with Management budget clearance.',
    });
    createReq({
      title: 'Update Member Portal Help Center FAQ for Loan Restructuring',
      category: 'Content Coordination',
      desc: 'Publish revised Loans FAQ text reviewed by Loans Head.',
      fromDept: 'LON',
      toDept: 'MIS',
      requesterId: loansStaffId,
      assignedToId: misHeadId,
      priority: 'medium',
      status: 'completed',
      deadlineOffset: -2,
      resolutionNotes: 'Updated Help Center article and verified display on mobile & desktop.',
    });
    createReq({
      title: 'Annual Fire Safety Drill Schedule Coordination',
      category: 'Compliance',
      desc: 'Coordinate Lucena Main Office evacuation drill with HR/Compliance and Maintenance.',
      fromDept: 'HRC',
      toDept: 'MNT',
      requesterId: hrHeadId,
      assignedToId: mntHeadId,
      priority: 'medium',
      status: 'closed',
      deadlineOffset: -10,
      resolutionNotes: 'Completed drill with 100% staff attendance and signed logbook.',
    });

    db.prepare(
      `INSERT INTO request_comments (request_id, user_id, comment_type, body, created_at) VALUES
       (?, ?, 'comment', 'Pulling October Tayabas remittance ledger now; will post verified total today.', ?),
       (?, ?, 'clarification', 'Please confirm if original signed membership form is on file at Gumaca branch.', ?)`
    ).run(req1, accHeadId, isoOffsetDays(-1), req3, hrHeadId, isoOffsetDays(-2));

    // -----------------------------------------------------------------------
    // 6. DEPARTMENT WORKSPACES, ANNOUNCEMENTS, SUPPLIES, MIS ASSETS, MAINTENANCE
    // -----------------------------------------------------------------------
    const insertDeptRec = (dept: string, type: string, title: string, summary: string, status: string, priority: 'low' | 'medium' | 'high' | 'critical', ownerId: number, dueOffset: number) => {
      const code = generateSequentialCode(db, dept, 'department_records', 'record_code');
      db.prepare(
        `INSERT INTO department_records (record_code, department_id, record_type, title, summary, status, priority, owner_id, due_date, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(code, deptByCode.get(dept)!, type, title, summary, status, priority, ownerId, dateOffsetDays(dueOffset), isoOffsetDays(-4));
    };

    insertDeptRec('LON', 'loan_tracking', 'Batch 2026-11 Salary Loan Applications (18 files)', 'Tracking documentary completeness prior to core cooperative loan committee.', 'in_progress', 'high', loansHeadId, 3);
    insertDeptRec('ACC', 'reconciliation', 'October 2026 Bank & Remittance Reconciliation', 'Monthly reconciliation pack for Lucena Main and Satellite deposit accounts.', 'open', 'critical', accHeadId, 2);
    insertDeptRec('MEM', 'verification_batch', 'Q4 New Teacher-Member Orientation Cohort', '42 new public school teachers scheduled for cooperative orientation.', 'open', 'medium', memHeadId, 7);
    insertDeptRec('COL', 'remittance_followup', 'District 3 Collection Follow-Up Schedule', 'Field coordination with school disbursing officers for overdue remittances.', 'in_progress', 'high', colStaffId, 4);
    insertDeptRec('HRC', 'compliance_filing', 'CDA Annual Mandatory Compliance Report Preparation', 'Gathering cooperative governance certificates and officer training records.', 'in_progress', 'high', hrHeadId, 14);
    insertDeptRec('CRK', 'risk_register', 'Q4 Portfolio Concentration Review', 'Monitoring loan exposure across school districts and term lengths.', 'open', 'medium', colStaffId, 10);
    insertDeptRec('MKT', 'campaign', 'QPSTEMPC LINK Member Portal Adoption Campaign', 'Posters and school orientation deck introducing direct digital messaging.', 'completed', 'medium', mktStaffId, -2);
    insertDeptRec('SAT', 'branch_report', 'Tayabas & Sariaya Monthly Accomplishment Summary', 'Consolidated satellite walk-in, remittance, and inquiry volume report.', 'open', 'low', mgmtId, 5);

    // Department Announcements (all 3 audience levels to test RBAC scoping!)
    db.prepare(
      `INSERT INTO department_announcements (title, body, department_id, author_id, is_pinned, audience, created_at) VALUES
       ('Q4 Cooperative All-Hands Operational Briefing', 'All twelve departments are reminded to finalize monthly task verifications and interdepartmental requests before Friday 5:00 PM.', NULL, ?, 1, 'all', ?),
       ('Loans Department — Updated Co-Maker Verification Checklist', 'Effective immediately, verify co-maker active standing before forwarding applications to the Credit Committee.', ?, ?, 1, 'department', ?),
       ('Executive Committee — Confidential 2027 Dividend Projection Draft', 'Management-only preliminary review notes for upcoming Board strategic planning session.', NULL, ?, 0, 'management', ?)`
    ).run(
      mgmtId, isoOffsetDays(-2),
      deptByCode.get('LON')!, loansHeadId, isoOffsetDays(-1),
      mgmtId, isoOffsetDays(-1)
    );

    // Supplies Inventory (in_stock, low_stock, out_of_stock) + Movements (separation of duties!)
    const insSupply = db.prepare(
      `INSERT OR IGNORE INTO supplies_items (sku, name, category, unit, current_stock, reorder_level, location, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insSupply.run('SUP-PBK-001', 'QPSTEMPC Official Savings Passbook', 'Member Forms', 'booklets', 45, 100, 'Main Vault Stockroom', 'low_stock');
    insSupply.run('SUP-PPR-002', 'A4 Substance 20 Bond Paper (Ream)', 'Office Paper', 'reams', 140, 40, 'Main Stockroom — Rack A', 'in_stock');
    insSupply.run('SUP-TNR-003', 'LaserJet 76A Black Toner Cartridge', 'Printer Consumables', 'cartridges', 0, 5, 'MIS / Supplies Cabinet', 'out_of_stock');
    insSupply.run('SUP-IDP-004', 'PVC Member ID Blank Cards', 'Identification', 'packs', 28, 10, 'Membership Desk Stock', 'in_stock');

    const supPassbook = db.prepare('SELECT id FROM supplies_items WHERE sku = ?').get('SUP-PBK-001') as { id: number };
    const supPaper = db.prepare('SELECT id FROM supplies_items WHERE sku = ?').get('SUP-PPR-002') as { id: number };
    db.prepare(
      `INSERT INTO supplies_movements (item_id, movement_type, quantity, department_id, requested_by, approved_by, reference_code, notes, created_at) VALUES
       (?, 'issuance', 55, ?, ?, ?, 'ISS-2026-014', 'Issued to Accounting Member Window 2', ?),
       (?, 'replenishment', 100, ?, ?, ?, 'PO-2026-089', 'Quarterly stationery replenishment delivered', ?)`
    ).run(
      supPassbook.id, deptByCode.get('ACC')!, accHeadId, supHeadId, isoOffsetDays(-4),
      supPaper.id, deptByCode.get('SUP')!, supHeadId, mgmtId, isoOffsetDays(-7)
    );

    // MIS Assets (operational, maintenance, degraded, retired)
    const insMis = db.prepare(
      `INSERT OR IGNORE INTO mis_assets (asset_tag, name, asset_type, department_id, assigned_to, serial_or_license, status, uptime_pct, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insMis.run('MIS-SRV-01', 'QPSTEMPC LINK Application Server', 'service', deptByCode.get('MIS')!, misHeadId, 'NODE-PROD-01', 'operational', 99.94, 'Primary internal & member portal host.');
    insMis.run('MIS-NET-02', 'Main Office Core Fiber Firewall', 'network', deptByCode.get('MIS')!, misHeadId, 'FW-LUCENA-882', 'operational', 99.85, 'Dual-ISP failover active.');
    insMis.run('MIS-NET-03', 'Tayabas Satellite VPN Gateway', 'network', deptByCode.get('SAT')!, misHeadId, 'VPN-TAYABAS-14', 'degraded', 94.2, 'Intermittent packet loss reported with local ISP.');
    insMis.run('MIS-HW-04', 'Loans Document Scanner Station #2', 'hardware', deptByCode.get('LON')!, loansStaffId, 'SCN-FUJ-7712', 'maintenance', 97.0, 'Roller assembly replacement scheduled.');
    insMis.run('MIS-SW-05', 'Legacy On-Premise Filing Tool v1', 'software', deptByCode.get('MIS')!, misHeadId, 'LIC-OLD-2018', 'retired', 0.0, 'Decommissioned after migration to QPSTEMPC LINK.');

    // Maintenance Equipment (good, needs_service, out_of_service)
    const insEquip = db.prepare(
      `INSERT OR IGNORE INTO maintenance_equipment (equipment_code, name, category, location, condition_status, last_service_date, next_service_date, maintenance_interval_days, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    insEquip.run('EQP-GEN-01', '60kVA Standby Diesel Generator', 'Power Backup', 'Main Office Rear Utility Pad', 'good', dateOffsetDays(-30), dateOffsetDays(60), 90, 'Load-tested monthly; fuel tank 90%.');
    insEquip.run('EQP-AC-204', 'Dormitel Room 204 Split-Type Inverter AC', 'HVAC', 'QPSTEMPC Dormitel — 2F Room 204', 'needs_service', dateOffsetDays(-110), dateOffsetDays(-5), 90, 'Compressor vibration reported; technician booked.');
    insEquip.run('EQP-PMP-02', 'Auxiliary Water Booster Pump #2', 'Plumbing', 'Dormitel Roof Deck', 'out_of_service', dateOffsetDays(-180), dateOffsetDays(-10), 120, 'Awaiting replacement pressure switch.');

    // -----------------------------------------------------------------------
    // 7. PROJECTS (All 5 statuses + members + milestones + risks & issues)
    // -----------------------------------------------------------------------
    const createProject = (spec: {
      title: string;
      charter: string;
      objectives: string;
      deliverables: string;
      pmId: number;
      dept: string;
      status: 'planning' | 'active' | 'on_hold' | 'completed' | 'closed';
      startOffset: number;
      endOffset: number;
      budgetRef: string;
    }): number => {
      const code = generateSequentialCode(db, 'PRJ', 'projects', 'project_code');
      const res = db
        .prepare(
          `INSERT INTO projects (
            project_code, title, charter_summary, objectives, deliverables,
            project_manager_id, department_id, status, start_date, target_end_date, budget_reference, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          code,
          spec.title,
          spec.charter,
          spec.objectives,
          spec.deliverables,
          spec.pmId,
          deptByCode.get(spec.dept)!,
          spec.status,
          dateOffsetDays(spec.startOffset),
          dateOffsetDays(spec.endOffset),
          spec.budgetRef,
          isoOffsetDays(spec.startOffset)
        );
      return Number(res.lastInsertRowid);
    };

    const prj1 = createProject({
      title: 'QPSTEMPC Member Portal Phase 2 Rollout',
      charter: 'Expand two-way digital messaging, continuous history, and SLA tracking across all 6 member service categories.',
      objectives: 'Reduce walk-in inquiry queue times by 40% and reach 2,500 verified member portal accounts.',
      deliverables: 'Staff Inbox Playbook, Member Onboarding Guide, Live SLA Dashboard, SMS OTP Cutover.',
      pmId: misHeadId,
      dept: 'MIS',
      status: 'active',
      startOffset: -45,
      endOffset: 45,
      budgetRef: 'CAPEX-2026-MIS-04',
    });
    const prj2 = createProject({
      title: 'Dormitel Wing Solar Power & Energy Efficiency Upgrade',
      charter: 'Install rooftop solar panels and LED retrofits at QPSTEMPC Dormitel to cut utility overhead.',
      objectives: 'Lower monthly electricity expense by 25% while improving backup power reliability.',
      deliverables: 'Vendor Bid Evaluation, Structural Roof Audit, 20kW Solar Installation.',
      pmId: mntHeadId,
      dept: 'MNT',
      status: 'planning',
      startOffset: -5,
      endOffset: 90,
      budgetRef: 'CAPEX-2027-MNT-01',
    });
    createProject({
      title: 'Core Loan System API Bridge Feasibility',
      charter: 'Evaluate read-only API synchronization between core cooperative ledger and LINK.',
      objectives: 'Eliminate manual re-encoding of loan balances while preserving financial system isolation.',
      deliverables: 'Security Architecture Review, Vendor API Assessment.',
      pmId: loansHeadId,
      dept: 'LON',
      status: 'on_hold',
      startOffset: -60,
      endOffset: 60,
      budgetRef: 'OPEX-2026-LON-09',
    });
    createProject({
      title: 'RA 10173 Data Privacy Readiness & Staff Training',
      charter: 'Institution-wide privacy audit, updated consent notices, and employee certification.',
      objectives: '100% staff completion of Data Privacy training and formalized DSAR procedures.',
      deliverables: 'Privacy Manual v2, Consent Templates, Staff Completion Certificates.',
      pmId: hrHeadId,
      dept: 'HRC',
      status: 'completed',
      startOffset: -90,
      endOffset: -10,
      budgetRef: 'OPEX-2026-HRC-02',
    });
    createProject({
      title: '2025 Satellite Office Digitization Archive',
      charter: 'Scan and index legacy paper membership ledgers from Sariaya and Tayabas branches.',
      objectives: 'Digitize 100% of active member folders for rapid verification.',
      deliverables: 'Indexed PDF Vault, Retention Sign-Off.',
      pmId: memHeadId,
      dept: 'MEM',
      status: 'closed',
      startOffset: -180,
      endOffset: -60,
      budgetRef: 'OPEX-2025-MEM-07',
    });

    db.prepare(
      `INSERT INTO project_members (project_id, user_id, role_label) VALUES
       (?, ?, 'Project Manager'), (?, ?, 'Loans Coordinator'), (?, ?, 'Membership Lead'),
       (?, ?, 'Project Manager'), (?, ?, 'Executive Sponsor')`
    ).run(prj1, misHeadId, prj1, loansHeadId, prj1, memHeadId, prj2, mntHeadId, prj2, mgmtId);

    const ms1 = Number(
      db
        .prepare(
          `INSERT INTO project_milestones (project_id, title, description, due_date, status, sort_order)
           VALUES (?, 'Security & Privacy Remediation Audit', 'Complete all security and RA 10173 hardening fixes.', ?, 'completed', 1)`
        )
        .run(prj1, dateOffsetDays(-3)).lastInsertRowid
    );
    db.prepare(
      `INSERT INTO project_milestones (project_id, title, description, due_date, status, dependency_milestone_id, sort_order) VALUES
       (?, 'Pilot Onboarding of 500 Lucena Teachers', 'Verify member accounts and collect CSAT feedback.', ?, 'in_progress', ?, 2),
       (?, 'Production SMS OTP Gateway Cutover', 'Connect licensed Philippine SMS gateway and run load checks.', ?, 'delayed', ?, 3),
       (?, 'Roof Structural Load Assessment', 'Licensed engineer sign-off for solar panel mounting.', ?, 'pending', NULL, 1)`
    ).run(prj1, dateOffsetDays(12), ms1, prj1, dateOffsetDays(-2), ms1, prj2, dateOffsetDays(20));

    db.prepare(
      `INSERT INTO project_risks_issues (project_id, entry_type, title, description, severity, mitigation_plan, owner_id, status) VALUES
       (?, 'risk', 'SMS Gateway Sender ID Approval Delay', 'Telco sender ID registration may take 3–4 weeks.', 'high', 'Use email OTP fallback during pilot while NTC/telco registration completes.', ?, 'mitigating'),
       (?, 'issue', 'Intermittent VPN Link at Tayabas Satellite', 'Affects staff inbox latency during peak morning hours.', 'medium', 'MIS escalating ticket with local fiber ISP; backup LTE router deployed.', ?, 'open'),
       (?, 'risk', 'Solar Panel Hardware Lead Time', 'Imported inverter units may face customs delay.', 'low', 'Lock vendor pricing early with 30-day buffer.', ?, 'open')`
    ).run(prj1, misHeadId, prj1, misHeadId, prj2, mntHeadId);

    // -----------------------------------------------------------------------
    // 8. RESEARCH & INNOVATION (Projects, Surveys, Responses, Datasets)
    // -----------------------------------------------------------------------
    const createResProj = (spec: {
      title: string;
      category: 'research' | 'innovation';
      objectives: string;
      questions: string;
      methodology: string;
      status: 'registered' | 'proposal' | 'approved' | 'data_collection' | 'analysis' | 'completed' | 'archived';
      startOffset: number;
      endOffset: number;
      summary?: string;
      findings?: string;
      recs?: string;
    }): number => {
      const code = generateSequentialCode(db, 'RES', 'research_projects', 'project_code');
      const res = db
        .prepare(
          `INSERT INTO research_projects (
            project_code, title, category, objectives, research_questions, methodology,
            lead_researcher_id, department_id, status, start_date, target_end_date,
            executive_summary, findings, recommendations, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          code,
          spec.title,
          spec.category,
          spec.objectives,
          spec.questions,
          spec.methodology,
          researchLeadId,
          deptByCode.get('RNI')!,
          spec.status,
          dateOffsetDays(spec.startOffset),
          dateOffsetDays(spec.endOffset),
          spec.summary ?? '',
          spec.findings ?? '',
          spec.recs ?? '',
          isoOffsetDays(spec.startOffset)
        );
      return Number(res.lastInsertRowid);
    };

    const res1 = createResProj({
      title: '2026 Member Digital Financial Services Satisfaction Study',
      category: 'research',
      objectives: 'Measure teacher-member adoption and satisfaction with digital inquiry channels and loan turnaround times.',
      questions: '1. What barriers limit portal usage? 2. Which loan products require faster processing?',
      methodology: 'Stratified random survey across 6 Quezon school districts plus quantitative dataset analysis.',
      status: 'data_collection',
      startOffset: -30,
      endOffset: 30,
    });
    const res2 = createResProj({
      title: 'Automated Micro-Savings Incentive Pilot for New Teachers',
      category: 'innovation',
      objectives: 'Design tiered voluntary savings habit nudges for DepEd teachers within their first 3 years.',
      questions: 'Does quarterly dividend projection visibility increase voluntary share capital deposits?',
      methodology: 'Controlled cohort pilot across Lucena and Pagbilao districts.',
      status: 'proposal',
      startOffset: -10,
      endOffset: 75,
    });
    createResProj({
      title: 'Dormitel Occupancy & Seasonal Demand Forecasting (2024–2026)',
      category: 'research',
      objectives: 'Identify peak DepEd seminar months to optimize Dormitel pricing and maintenance scheduling.',
      questions: 'Which quarters experience >85% room occupancy?',
      methodology: 'Time-series historical booking analysis.',
      status: 'completed',
      startOffset: -120,
      endOffset: -15,
      summary: 'Occupancy peaks in May, August, and November during DepEd regional trainings.',
      findings: 'Average weekend occupancy reached 88% in Q4 vs. 54% in January.',
      recs: 'Schedule preventive HVAC maintenance during January and June troughs.',
    });

    db.prepare(
      `INSERT INTO research_team_members (research_project_id, user_id, role_in_team) VALUES
       (?, ?, 'Lead Researcher'), (?, ?, 'Loans Domain Advisor'), (?, ?, 'Digital Analytics Support')`
    ).run(res1, researchLeadId, res1, loansHeadId, res1, misHeadId);

    const srvId = Number(
      db
        .prepare(
          `INSERT INTO research_surveys (research_project_id, title, description, status, target_respondents, created_by)
           VALUES (?, 'QPSTEMPC Member Portal & Service Experience Survey', 'Anonymous 4-question pulse check on cooperative services.', 'active', 100, ?)`
        )
        .run(res1, researchLeadId).lastInsertRowid
    );
    const q1 = Number(
      db
        .prepare(
          `INSERT INTO research_survey_questions (survey_id, question_text, question_type, options_json, is_required, sort_order)
           VALUES (?, 'How satisfied are you with response speed on QPSTEMPC LINK?', 'rating', '["1","2","3","4","5"]', 1, 1)`
        )
        .run(srvId).lastInsertRowid
    );
    const q2 = Number(
      db
        .prepare(
          `INSERT INTO research_survey_questions (survey_id, question_text, question_type, options_json, is_required, sort_order)
           VALUES (?, 'Which cooperative service do you use most often?', 'single_choice', '["Loans","Savings & Share Capital","Membership","Dormitel","WebTech"]', 1, 2)`
        )
        .run(srvId).lastInsertRowid
    );
    const q3 = Number(
      db
        .prepare(
          `INSERT INTO research_survey_questions (survey_id, question_text, question_type, options_json, is_required, sort_order)
           VALUES (?, 'How many minutes did it take to resolve your last inquiry?', 'number', '[]', 1, 3)`
        )
        .run(srvId).lastInsertRowid
    );
    const q4 = Number(
      db
        .prepare(
          `INSERT INTO research_survey_questions (survey_id, question_text, question_type, options_json, is_required, sort_order)
           VALUES (?, 'Suggestions for improving cooperative digital services', 'text', '[]', 0, 4)`
        )
        .run(srvId).lastInsertRowid
    );

    const insResp = db.prepare(
      `INSERT INTO research_survey_responses (survey_id, respondent_ref, submitted_by, answers_json, submitted_at)
       VALUES (?, ?, ?, ?, ?)`
    );
    const sampleResponses = [
      { ref: 'RESP-001', r: 5, svc: 'Loans', mins: 35, txt: 'Love seeing my previous Loans messages in one continuous thread.' },
      { ref: 'RESP-002', r: 4, svc: 'Savings & Share Capital', mins: 50, txt: 'Please add SMS alerts when dividend certificates are ready.' },
      { ref: 'RESP-003', r: 5, svc: 'Membership', mins: 20, txt: 'Fast verification once I uploaded my DepEd ID.' },
      { ref: 'RESP-004', r: 3, svc: 'Dormitel', mins: 120, txt: 'Weekend booking reply took half a day, hope it gets faster.' },
      { ref: 'RESP-005', r: 5, svc: 'Loans', mins: 28, txt: 'Saved me a trip from Sariaya to Lucena!' },
    ];
    sampleResponses.forEach((sr, idx) => {
      insResp.run(
        srvId,
        sr.ref,
        researchLeadId,
        JSON.stringify({ [q1]: sr.r, [q2]: sr.svc, [q3]: sr.mins, [q4]: sr.txt }),
        isoOffsetDays(-5 + idx)
      );
    });

    const datasetRows = [
      { district: 'Lucena', active_members: 620, portal_enrolled: 410, avg_response_hrs: 2.4, csat_score: 4.8 },
      { district: 'Tayabas', active_members: 340, portal_enrolled: 215, avg_response_hrs: 3.1, csat_score: 4.6 },
      { district: 'Sariaya', active_members: 410, portal_enrolled: 245, avg_response_hrs: 2.9, csat_score: 4.7 },
      { district: 'Pagbilao', active_members: 280, portal_enrolled: 168, avg_response_hrs: 3.5, csat_score: 4.5 },
      { district: 'Candelaria', active_members: 390, portal_enrolled: 230, avg_response_hrs: 2.8, csat_score: 4.6 },
      { district: 'Gumaca', active_members: 295, portal_enrolled: 152, avg_response_hrs: 4.2, csat_score: 4.3 },
    ];
    db.prepare(
      `INSERT INTO research_datasets (
        research_project_id, name, source_type, row_count, columns_json,
        validation_summary_json, data_json, uploaded_by
      ) VALUES (?, ?, 'csv', ?, ?, ?, ?, ?)`
    ).run(
      res1,
      'District_Portal_Adoption_Q4_2026.csv',
      datasetRows.length,
      JSON.stringify(['district', 'active_members', 'portal_enrolled', 'avg_response_hrs', 'csat_score']),
      JSON.stringify({ validRows: datasetRows.length, missingValues: 0, duplicateRows: 0 }),
      JSON.stringify(datasetRows),
      researchLeadId
    );

    // -----------------------------------------------------------------------
    // 9. CONTROLLED DOCUMENTS (Folders, All 5 statuses, All 3 access levels,
    //    Multi-version + Explicit Access Grants + Real Files on Disk)
    // -----------------------------------------------------------------------
    const fPublic = Number(
      db
        .prepare(
          `INSERT INTO document_folders (name, department_id, access_level, created_by)
           VALUES ('Cooperative Governance & Policies', NULL, 'public_internal', ?)`
        )
        .run(mgmtId).lastInsertRowid
    );
    const fLoans = Number(
      db
        .prepare(
          `INSERT INTO document_folders (name, department_id, access_level, created_by)
           VALUES ('Loans Procedures & Templates', ?, 'department', ?)`
        )
        .run(deptByCode.get('LON')!, loansHeadId).lastInsertRowid
    );
    const fRestricted = Number(
      db
        .prepare(
          `INSERT INTO document_folders (name, department_id, access_level, created_by)
           VALUES ('Executive & Compliance Confidential', ?, 'restricted', ?)`
        )
        .run(deptByCode.get('HRC')!, hrHeadId).lastInsertRowid
    );

    const createDocWithFile = (spec: {
      title: string;
      desc: string;
      category: string;
      folderId: number;
      deptCode: string | null;
      ownerId: number;
      accessLevel: 'public_internal' | 'department' | 'restricted';
      status: 'draft' | 'in_review' | 'approved' | 'archived' | 'expired';
      tags: string[];
      filename: string;
      pdfLines: string[];
      expiresOffsetDays?: number | null;
      addSecondVersion?: boolean;
    }): number => {
      const docCode = generateSequentialCode(db, 'DOC', 'documents', 'doc_code');
      const v1Buf = createValidPdfBuffer(spec.title, spec.pdfLines);
      const v1Stored = `test-${docCode}-v1.pdf`;
      const v1Meta = writeUploadFile(config.storageRoot, v1Stored, v1Buf);

      const docId = Number(
        db
          .prepare(
            `INSERT INTO documents (
              doc_code, title, description, category, folder_id, department_id, owner_id,
              access_level, status, tags_json, retention_policy, expires_at, current_version, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '5 Years Standard', ?, ?, ?)`
          )
          .run(
            docCode,
            spec.title,
            spec.desc,
            spec.category,
            spec.folderId,
            spec.deptCode ? deptByCode.get(spec.deptCode)! : null,
            spec.ownerId,
            spec.accessLevel,
            spec.status,
            JSON.stringify(spec.tags),
            spec.expiresOffsetDays != null ? dateOffsetDays(spec.expiresOffsetDays) : null,
            spec.addSecondVersion ? 2 : 1,
            isoOffsetDays(-14)
          ).lastInsertRowid
      );

      db.prepare(
        `INSERT INTO document_versions (
          document_id, version_number, original_filename, stored_filename, mime_type,
          file_size, sha256_hash, uploaded_by, change_notes, created_at
        ) VALUES (?, 1, ?, ?, 'application/pdf', ?, ?, ?, 'Initial controlled release', ?)`
      ).run(docId, spec.filename, v1Stored, v1Meta.fileSize, v1Meta.hash, spec.ownerId, isoOffsetDays(-14));

      if (spec.addSecondVersion) {
        const v2Buf = createValidPdfBuffer(`${spec.title} (Rev 2)`, [...spec.pdfLines, 'Revision 2: Updated SLA and compliance wording.']);
        const v2Stored = `test-${docCode}-v2.pdf`;
        const v2Meta = writeUploadFile(config.storageRoot, v2Stored, v2Buf);
        db.prepare(
          `INSERT INTO document_versions (
            document_id, version_number, original_filename, stored_filename, mime_type,
            file_size, sha256_hash, uploaded_by, change_notes, created_at
          ) VALUES (?, 2, ?, ?, 'application/pdf', ?, ?, ?, 'Revision 2: Added updated RA 10173 clauses and checklist.', ?)`
        ).run(docId, spec.filename.replace('.pdf', '_v2.pdf'), v2Stored, v2Meta.fileSize, v2Meta.hash, spec.ownerId, isoOffsetDays(-3));
      }

      return docId;
    };

    const doc1 = createDocWithFile({
      title: 'QPSTEMPC Employee Code of Conduct & Digital Security Policy',
      desc: 'Approved institution-wide security, confidentiality, and workspace standards.',
      category: 'Policy',
      folderId: fPublic,
      deptCode: 'HRC',
      ownerId: hrHeadId,
      accessLevel: 'public_internal',
      status: 'approved',
      tags: ['policy', 'security', 'onboarding'],
      filename: 'QPSTEMPC_Digital_Security_Policy.pdf',
      pdfLines: ['Approved by Management & HR/Compliance', 'Covers password hygiene, MFA, and RA 10173 handling.'],
      expiresOffsetDays: 365,
      addSecondVersion: true,
    });

    const doc2 = createDocWithFile({
      title: 'Loans Documentary Checklist & Amortization SOP',
      desc: 'Departmental standard operating procedure for verifying salary & multi-purpose loan packets.',
      category: 'SOP',
      folderId: fLoans,
      deptCode: 'LON',
      ownerId: loansHeadId,
      accessLevel: 'department',
      status: 'in_review',
      tags: ['loans', 'sop', 'checklist'],
      filename: 'Loans_Checklist_SOP.pdf',
      pdfLines: ['Loans Department Internal SOP', 'Includes net take-home pay verification & co-maker steps.'],
      expiresOffsetDays: 180,
    });

    const doc3 = createDocWithFile({
      title: 'Confidential RA 10173 Data Privacy Impact Assessment (2026)',
      desc: 'Restricted assessment for Management, HR/Compliance, and MIS Head only.',
      category: 'Compliance',
      folderId: fRestricted,
      deptCode: 'HRC',
      ownerId: hrHeadId,
      accessLevel: 'restricted',
      status: 'approved',
      tags: ['ra-10173', 'pia', 'confidential'],
      filename: 'RA10173_PIA_2026_Restricted.pdf',
      pdfLines: ['RESTRICTED DOCUMENT — Authorized Access Only', 'Evaluates Member Portal personal data flows and safeguards.'],
      expiresOffsetDays: 365,
    });

    createDocWithFile({
      title: 'Draft 2027 Dormitel Tariff & Preventive Maintenance Manual',
      desc: 'Working draft for upcoming budget cycle.',
      category: 'Manual',
      folderId: fPublic,
      deptCode: 'MNT',
      ownerId: mntHeadId,
      accessLevel: 'department',
      status: 'draft',
      tags: ['dormitel', 'draft'],
      filename: 'Dormitel_Manual_2027_Draft.pdf',
      pdfLines: ['Working Draft — Not yet approved for publication.'],
    });

    createDocWithFile({
      title: '2024 Legacy Manual Inquiry Logbook Template (Expired)',
      desc: 'Superseded by QPSTEMPC LINK digital portal.',
      category: 'Template',
      folderId: fPublic,
      deptCode: 'MEM',
      ownerId: memHeadId,
      accessLevel: 'public_internal',
      status: 'expired',
      tags: ['legacy', 'expired'],
      filename: 'Legacy_Inquiry_Logbook_2024.pdf',
      pdfLines: ['Expired Template — Retained for 5-year archival compliance.'],
      expiresOffsetDays: -30,
    });

    // Explicit grants on restricted PIA document (misHead view-only, mgmt edit)
    db.prepare(
      `INSERT OR IGNORE INTO document_access_grants (document_id, user_id, can_edit) VALUES
       (?, ?, 0), (?, ?, 1)`
    ).run(doc3, misHeadId, doc3, mgmtId);

    // -----------------------------------------------------------------------
    // 10. MEETINGS (All 4 statuses + Participants + Linked Action Items)
    // -----------------------------------------------------------------------
    const createMeeting = (spec: {
      title: string;
      type: string;
      dept: string | null;
      organizerId: number;
      startOffsetDays: number;
      durationHrs: number;
      location: string;
      agenda: string;
      minutes?: string;
      decisions?: string;
      resolutions?: string;
      status: 'scheduled' | 'in_progress' | 'completed' | 'cancelled';
    }): number => {
      const code = generateSequentialCode(db, 'MTG', 'meetings', 'meeting_code');
      const res = db
        .prepare(
          `INSERT INTO meetings (
            meeting_code, title, meeting_type, department_id, organizer_id,
            scheduled_start, scheduled_end, location_or_link, agenda, minutes,
            decisions, resolutions, status, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          code,
          spec.title,
          spec.type,
          spec.dept ? deptByCode.get(spec.dept)! : null,
          spec.organizerId,
          isoOffsetDays(spec.startOffsetDays, 0),
          isoOffsetDays(spec.startOffsetDays, spec.durationHrs),
          spec.location,
          spec.agenda,
          spec.minutes ?? '',
          spec.decisions ?? '',
          spec.resolutions ?? '',
          spec.status,
          isoOffsetDays(-7)
        );
      return Number(res.lastInsertRowid);
    };

    const mtg1 = createMeeting({
      title: 'Monthly Interdepartmental Operations & SLA Review',
      type: 'Management',
      dept: null,
      organizerId: mgmtId,
      startOffsetDays: 2,
      durationHrs: 2,
      location: 'Main Boardroom A / Google Meet',
      agenda: '1. Member Portal SLA metrics\n2. Overdue remittance reconciliation\n3. Year-end loan cut-off readiness',
      status: 'scheduled',
    });
    const mtg2 = createMeeting({
      title: 'Loans & Accounting Remittance Sync',
      type: 'Operational',
      dept: 'LON',
      organizerId: loansHeadId,
      startOffsetDays: 0,
      durationHrs: 1,
      location: '2F Conference Room',
      agenda: 'Resolve Batch #42 payroll variance and restructuring cases.',
      minutes: 'In progress: Reviewing 4 unposted entries from Lucena West district.',
      status: 'in_progress',
    });
    const mtg3 = createMeeting({
      title: 'Security & Data Privacy Hardening Sign-Off Meeting',
      type: 'Governance',
      dept: 'MIS',
      organizerId: misHeadId,
      startOffsetDays: -4,
      durationHrs: 2,
      location: 'Main Boardroom A',
      agenda: 'Review audit remediation items, spreadsheet security migration, and RA 10173 DSAR workflow.',
      minutes: 'All critical and high security findings were demonstrated and confirmed passing regression tests.',
      decisions: 'Approved move to pilot production once SMS gateway credentials and DPO contact are finalized.',
      resolutions: 'RES-2026-11: Mandate MFA for all sys_admin and management accounts prior to public launch.',
      status: 'completed',
    });
    createMeeting({
      title: 'Legacy Paper Forms Vendor Briefing',
      type: 'Vendor',
      dept: 'SUP',
      organizerId: supHeadId,
      startOffsetDays: -6,
      durationHrs: 1,
      location: 'Cancelled',
      agenda: 'Discuss paper inquiry form printing.',
      status: 'cancelled',
    });

    db.prepare(
      `INSERT INTO meeting_participants (meeting_id, user_id, rsvp_status, attended) VALUES
       (?, ?, 'accepted', 0), (?, ?, 'accepted', 0), (?, ?, 'invited', 0), (?, ?, 'declined', 0),
       (?, ?, 'accepted', 1), (?, ?, 'accepted', 1),
       (?, ?, 'accepted', 1), (?, ?, 'accepted', 1), (?, ?, 'accepted', 1)`
    ).run(
      mtg1, mgmtId, mtg1, loansHeadId, mtg1, accHeadId, mtg1, mktStaffId,
      mtg2, loansHeadId, mtg2, accHeadId,
      mtg3, misHeadId, mtg3, hrHeadId, mtg3, adminId
    );

    db.prepare(
      `INSERT INTO meeting_action_items (meeting_id, description, assignee_id, due_date, linked_task_id, status) VALUES
       (?, 'Finalize Batch #42 variance sheet and share with Loans Head', ?, ?, ?, 'open'),
       (?, 'Publish updated RA 10173 Privacy Notice with official DPO email', ?, ?, ?, 'completed')`
    ).run(mtg2, accHeadId, dateOffsetDays(1), tsk1, mtg3, hrHeadId, dateOffsetDays(-1), tsk8);

    // -----------------------------------------------------------------------
    // 11. MULTI-LEVEL APPROVALS (All 6 statuses + Actions + Separation of Duties)
    // -----------------------------------------------------------------------
    const genRouteId = routeByEntity.get('general')!;
    const docRouteId = routeByEntity.get('document')!;
    const resRouteId = routeByEntity.get('research')!;

    const createApproval = (spec: {
      routeId: number;
      entityType: string;
      entityId: number | null;
      title: string;
      summary: string;
      requesterId: number;
      dept: string;
      step: number;
      status: 'pending' | 'in_review' | 'returned' | 'approved' | 'rejected' | 'escalated';
      deadlineOffset: number;
    }): number => {
      const code = generateSequentialCode(db, 'APR', 'approval_requests', 'approval_code');
      const res = db
        .prepare(
          `INSERT INTO approval_requests (
            approval_code, route_id, entity_type, entity_id, title, summary,
            requester_id, department_id, current_step_order, status, deadline, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          code,
          spec.routeId,
          spec.entityType,
          spec.entityId,
          spec.title,
          spec.summary,
          spec.requesterId,
          deptByCode.get(spec.dept)!,
          spec.step,
          spec.status,
          dateOffsetDays(spec.deadlineOffset),
          isoOffsetDays(-4)
        );
      return Number(res.lastInsertRowid);
    };

    createApproval({
      routeId: docRouteId,
      entityType: 'document',
      entityId: doc2,
      title: 'Publish Loans Documentary Checklist & Amortization SOP',
      summary: 'Submitting revised Loans SOP for Department & Management sign-off.',
      requesterId: loansStaffId,
      dept: 'LON',
      step: 1,
      status: 'pending',
      deadlineOffset: 2,
    });
    const apr2 = createApproval({
      routeId: resRouteId,
      entityType: 'research',
      entityId: res2,
      title: 'Endorse Automated Micro-Savings Incentive Pilot Proposal',
      summary: 'Step 1 reviewed; awaiting Management endorsement for pilot launch.',
      requesterId: researchLeadId,
      dept: 'RNI',
      step: 2,
      status: 'in_review',
      deadlineOffset: 4,
    });
    const apr3 = createApproval({
      routeId: genRouteId,
      entityType: 'general',
      entityId: null,
      title: 'Emergency Supplies Purchase — LaserJet 76A Toners (10 units)',
      summary: 'Returned to Supplies for second vendor price quotation.',
      requesterId: supHeadId,
      dept: 'SUP',
      step: 1,
      status: 'returned',
      deadlineOffset: 3,
    });
    const apr4 = createApproval({
      routeId: docRouteId,
      entityType: 'document',
      entityId: doc1,
      title: 'Approve Employee Digital Security Policy Rev 2',
      summary: 'Fully approved by HR/Compliance and Management.',
      requesterId: misHeadId,
      dept: 'HRC',
      step: 2,
      status: 'approved',
      deadlineOffset: -2,
    });
    const apr5 = createApproval({
      routeId: genRouteId,
      entityType: 'general',
      entityId: null,
      title: 'Unbudgeted Rush Print Job — 2,000 Paper Flyers',
      summary: 'Declined due to digital-first shift and Q4 budget cap.',
      requesterId: mktStaffId,
      dept: 'MKT',
      step: 1,
      status: 'rejected',
      deadlineOffset: -3,
    });
    const apr6 = createApproval({
      routeId: genRouteId,
      entityType: 'general',
      entityId: null,
      title: 'Urgent Dormitel Booster Pump Replacement PO',
      summary: 'Escalated after 48-hour SLA elapsed to avoid water pressure outage.',
      requesterId: mntHeadId,
      dept: 'MNT',
      step: 2,
      status: 'escalated',
      deadlineOffset: -1,
    });

    db.prepare(
      `INSERT INTO approval_actions (approval_request_id, step_order, actor_id, decision, comments, created_at) VALUES
       (?, 1, ?, 'recommend', 'Research design is sound and aligns with 2026 cooperative savings goals.', ?),
       (?, 1, ?, 'return', 'Please attach at least two comparative supplier quotations per procurement rules.', ?),
       (?, 1, ?, 'recommend', 'Reviewed all RA 10173 clauses.', ?),
       (?, 2, ?, 'approve', 'Approved for immediate institutional publication.', ?),
       (?, 1, ?, 'reject', 'Use Member Portal Announcements instead of paper flyers.', ?),
       (?, 1, ?, 'escalate', 'Escalated to Management due to urgent Dormitel facility impact.', ?)`
    ).run(
      apr2, loansHeadId, isoOffsetDays(-2),
      apr3, mgmtId, isoOffsetDays(-1),
      apr4, hrHeadId, isoOffsetDays(-5),
      apr4, mgmtId, isoOffsetDays(-4),
      apr5, mgmtId, isoOffsetDays(-3),
      apr6, adminId, isoOffsetDays(-1)
    );

    // -----------------------------------------------------------------------
    // 12. KNOWLEDGE BASE (Multiple categories, statuses, and access levels)
    // -----------------------------------------------------------------------
    const createKb = (spec: {
      title: string;
      category: 'policy' | 'procedure' | 'manual' | 'work_instruction' | 'faq' | 'training' | 'template' | 'decision' | 'lesson_learned' | 'best_practice';
      dept: string | null;
      authorId: number;
      approvedBy: number | null;
      status: 'draft' | 'published' | 'archived';
      access: 'all' | 'department' | 'management';
      md: string;
      tags: string[];
    }) => {
      const code = generateSequentialCode(db, 'KB', 'knowledge_articles', 'article_code');
      db.prepare(
        `INSERT INTO knowledge_articles (
          article_code, title, category, department_id, author_id, approved_by,
          status, version, access_level, content_markdown, tags_json, created_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?)`
      ).run(
        code,
        spec.title,
        spec.category,
        spec.dept ? deptByCode.get(spec.dept)! : null,
        spec.authorId,
        spec.approvedBy,
        spec.status,
        spec.access,
        spec.md,
        JSON.stringify(spec.tags),
        isoOffsetDays(-8)
      );
    };

    createKb({
      title: 'Staff Inbox Playbook: Saved Replies, Internal Notes & Escalations',
      category: 'work_instruction',
      dept: 'MEM',
      authorId: memHeadId,
      approvedBy: mgmtId,
      status: 'published',
      access: 'all',
      md: '# Staff Inbox Playbook\n\n- Type `/` in the composer to trigger **Saved Replies** with `{{member_name}}` and `{{conversation_code}}` merge fields.\n- Use **Internal Notes** (yellow mode) for confidential staff-to-staff coordination — never visible to members.\n- Apply color-coded **Labels** and update status promptly so SLA metrics stay accurate.',
      tags: ['inbox', 'messenger', 'playbook'],
    });
    createKb({
      title: 'Loans Department Restructuring & Co-Maker Verification Guide',
      category: 'manual',
      dept: 'LON',
      authorId: loansHeadId,
      approvedBy: mgmtId,
      status: 'published',
      access: 'department',
      md: '# Loans Department Guide\n\n1. Confirm latest payroll remittance with Accounting before computing restructuring.\n2. Verify net take-home pay compliance.\n3. Never approve a request you originated.',
      tags: ['loans', 'restructuring'],
    });
    createKb({
      title: 'Executive Governance Brief: 2027 Strategic Risk Appetite',
      category: 'decision',
      dept: null,
      authorId: mgmtId,
      approvedBy: mgmtId,
      status: 'published',
      access: 'management',
      md: '# Management-Only Brief\n\nConfidential board guidance on liquidity buffers, branch digitization targets, and SLA thresholds.',
      tags: ['management', 'strategy', 'confidential'],
    });
    createKb({
      title: 'Draft: Satellite Branch Emergency Offline Continuity Checklist',
      category: 'template',
      dept: 'MIS',
      authorId: misHeadId,
      approvedBy: null,
      status: 'draft',
      access: 'department',
      md: '# Draft Continuity Checklist\n\nSteps for handling member walk-ins if fiber internet is temporarily down at Tayabas or Sariaya.',
      tags: ['mis', 'bcp', 'draft'],
    });
    createKb({
      title: 'Archived: 2024 Pre-Portal Email Intake Instructions',
      category: 'procedure',
      dept: 'MEM',
      authorId: memHeadId,
      approvedBy: mgmtId,
      status: 'archived',
      access: 'all',
      md: '# Archived Procedure\n\nReplaced by the QPSTEMPC LINK Member Portal.',
      tags: ['archived', 'legacy'],
    });

    // -----------------------------------------------------------------------
    // 13. INTERNAL COLLABORATION (Department, Group, Project & Direct Channels + Notifications)
    // -----------------------------------------------------------------------
    const allHandsCh = db
      .prepare(`SELECT id FROM channels WHERE channel_type = 'group' ORDER BY id ASC LIMIT 1`)
      .get() as { id: number } | undefined;
    const loansCh = db
      .prepare(`SELECT id FROM channels WHERE channel_type = 'department' AND department_id = ? LIMIT 1`)
      .get(deptByCode.get('LON')!) as { id: number } | undefined;

    if (allHandsCh) {
      db.prepare(
        `INSERT INTO messages (channel_id, sender_id, body, created_at) VALUES
         (?, ?, 'Welcome everyone! All 12 department workspaces and the Member Communications Center are live for testing.', ?),
         (?, ?, 'Loans team is onboarded — please tag @Roberto for any urgent restructuring escalations.', ?)`
      ).run(allHandsCh.id, mgmtId, isoOffsetDays(-3), allHandsCh.id, loansHeadId, isoOffsetDays(-2));
    }
    if (loansCh) {
      db.prepare(
        `INSERT INTO messages (channel_id, sender_id, body, attachment_doc_id, created_at) VALUES
         (?, ?, 'Uploaded the revised Loans Checklist SOP for team review before Management approval.', ?, ?)`
      ).run(loansCh.id, loansHeadId, doc2, isoOffsetDays(-1));
    }

    // Project channel
    const prjChId = Number(
      db
        .prepare(`INSERT INTO channels (name, channel_type, project_id, created_by) VALUES ('Member Portal Phase 2 Team', 'project', ?, ?)`)
        .run(prj1, misHeadId).lastInsertRowid
    );
    db.prepare(`INSERT OR IGNORE INTO channel_members (channel_id, user_id) VALUES (?, ?), (?, ?), (?, ?)`).run(
      prjChId, misHeadId, prjChId, loansHeadId, prjChId, memHeadId
    );
    db.prepare(`INSERT INTO messages (channel_id, sender_id, body, created_at) VALUES (?, ?, 'All 29 security & E2E tests passed. Ready for UAT walkthrough.', ?)`).run(
      prjChId, misHeadId, isoOffsetDays(0, -3)
    );

    // Direct Message channel (Loans Head <-> Accounting Head) — great for verifying DM isolation!
    const dmChId = Number(
      db
        .prepare(`INSERT INTO channels (name, channel_type, created_by) VALUES ('DM: Roberto & Danilo', 'direct', ?)`)
        .run(loansHeadId).lastInsertRowid
    );
    db.prepare(`INSERT OR IGNORE INTO channel_members (channel_id, user_id) VALUES (?, ?), (?, ?)`).run(
      dmChId, loansHeadId, dmChId, accHeadId
    );
    db.prepare(
      `INSERT INTO messages (channel_id, sender_id, body, created_at) VALUES
       (?, ?, 'Hi Danilo, could you double-check Jose Rizalino Mercado''s Oct remittance posting today?', ?),
       (?, ?, 'On it, Roberto — will update REQ and ping you in 30 minutes.', ?)`
    ).run(dmChId, loansHeadId, isoOffsetDays(-1), dmChId, accHeadId, isoOffsetDays(-1, 1));

    // Staff Notifications
    const insNotif = db.prepare(
      `INSERT INTO notifications (user_id, title, body, category, link_path, is_read, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    );
    insNotif.run(adminId, 'New RA 10173 Privacy Request Submitted', `${dsr1} submitted by Maria Clara Santos for review.`, 'privacy', '/admin', 0, isoOffsetDays(-1));
    insNotif.run(adminId, 'Staff Account Locked After 5 Failed Attempts', 'Bianca Evangelista (locked.staff@qpstempc.test) is temporarily locked.', 'security', '/admin', 0, isoOffsetDays(0, -1));
    insNotif.run(mgmtId, 'Approval Escalated: Dormitel Booster Pump PO', 'Approval exceeded 48h SLA and was escalated to Management.', 'approval', '/approvals', 0, isoOffsetDays(-1));
    insNotif.run(loansHeadId, 'Pending Document Approval', 'Clarissa Bautista submitted Loans Checklist SOP for Step 1 review.', 'approval', '/approvals', 0, isoOffsetDays(-2));
    insNotif.run(memHeadId, 'Member Verification Queue: 2 Pending', 'Angelica Dela Vega and Juan dela Cruz are awaiting membership verification.', 'portal', '/member-comms', 0, isoOffsetDays(-1));
    insNotif.run(accHeadId, 'SLA Alert: Unassigned Savings Conversation', `${convM2Savings.code} has exceeded the 8-hour first-response target.`, 'portal', '/member-comms', 0, isoOffsetDays(-1));

    // -----------------------------------------------------------------------
    // 14. LEGACY / OFFLINE MEMBER INQUIRIES (All 5 sources + All 6 statuses)
    // -----------------------------------------------------------------------
    const createInq = (spec: {
      memberRef: string;
      memberName: string;
      source: 'walk_in' | 'manual_phone' | 'manual_email' | 'manual_social' | 'csv_import';
      category: string;
      subject: string;
      desc: string;
      dept: string;
      assigneeId: number | null;
      status: 'open' | 'assigned' | 'in_progress' | 'escalated' | 'resolved' | 'closed';
      priority: 'low' | 'medium' | 'high' | 'urgent';
      responseNotes?: string;
    }) => {
      const code = generateSequentialCode(db, 'INQ', 'member_inquiries', 'inquiry_code');
      const id = Number(
        db
          .prepare(
            `INSERT INTO member_inquiries (
              inquiry_code, member_ref, member_name, channel_source, category, subject,
              description, assigned_department_id, assigned_to_id, status, priority,
              response_notes, follow_up_date, resolved_at, created_by, created_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
          )
          .run(
            code,
            spec.memberRef,
            spec.memberName,
            spec.source,
            spec.category,
            spec.subject,
            spec.desc,
            deptByCode.get(spec.dept)!,
            spec.assigneeId,
            spec.status,
            spec.priority,
            spec.responseNotes ?? '',
            dateOffsetDays(3),
            spec.status === 'resolved' || spec.status === 'closed' ? isoOffsetDays(-1) : null,
            memStaffId,
            isoOffsetDays(-4)
          ).lastInsertRowid
      );
      db.prepare(
        `INSERT INTO member_inquiry_logs (inquiry_id, actor_id, action, notes, created_at)
         VALUES (?, ?, 'REGISTERED', 'Logged in Member Inquiries register.', ?)`
      ).run(id, memStaffId, isoOffsetDays(-4));
    };

    createInq({
      memberRef: 'QP-2017-0199',
      memberName: 'Teresita Mendoza',
      source: 'walk_in',
      category: 'Savings',
      subject: 'Passbook Replacement for Damaged Cover',
      desc: 'Walk-in member at Lucena Main requested replacement passbook booklet.',
      dept: 'ACC',
      assigneeId: accHeadId,
      status: 'in_progress',
      priority: 'medium',
    });
    createInq({
      memberRef: 'QP-2020-2104',
      memberName: 'Fernando Magtanggol',
      source: 'manual_phone',
      category: 'Loans',
      subject: 'Phone Follow-up on Calamity Loan Check Release',
      desc: 'Called landline asking if check is ready for pickup at Tayabas.',
      dept: 'LON',
      assigneeId: loansStaffId,
      status: 'assigned',
      priority: 'high',
    });
    createInq({
      memberRef: 'QP-2022-4510',
      memberName: 'Rowena Macatangay',
      source: 'manual_email',
      category: 'Membership',
      subject: 'Request for Certificate of Good Standing',
      desc: 'Emailed cooperative address requesting official certificate for school transfer.',
      dept: 'MEM',
      assigneeId: memStaffId,
      status: 'resolved',
      priority: 'medium',
      responseNotes: 'Issued signed PDF certificate and encouraged portal signup.',
    });
    createInq({
      memberRef: '',
      memberName: 'Paolo Villanueva',
      source: 'manual_social',
      category: 'Dormitel',
      subject: 'Facebook Page Message — Group Seminar Room Rate',
      desc: 'Asked about discounted cooperative member rates for 10 rooms.',
      dept: 'MNT',
      assigneeId: mntHeadId,
      status: 'open',
      priority: 'low',
    });
    createInq({
      memberRef: 'QP-2016-0088',
      memberName: 'Lourdes Panganiban',
      source: 'csv_import',
      category: 'Collection',
      subject: 'Imported Remittance Discrepancy Ticket (Oct Batch)',
      desc: 'Imported from district liaison spreadsheet; deduction not reflected on statement.',
      dept: 'COL',
      assigneeId: colStaffId,
      status: 'escalated',
      priority: 'urgent',
    });
    createInq({
      memberRef: 'QP-2019-1042',
      memberName: 'Arturo De Leon',
      source: 'walk_in',
      category: 'General Inquiries',
      subject: 'Annual General Assembly Proxy Form Inquiry',
      desc: 'Collected proxy form and received instructions.',
      dept: 'MEM',
      assigneeId: memHeadId,
      status: 'closed',
      priority: 'low',
      responseNotes: 'Completed at front desk.',
    });

    // -----------------------------------------------------------------------
    // 15. AUDIT LOGS & LOGIN HISTORY (Info, Warning, Security Events)
    // -----------------------------------------------------------------------
    db.prepare(
      `INSERT INTO login_history (user_id, email_attempted, success, failure_reason, ip_address, user_agent, mfa_used, created_at) VALUES
       (?, 'mgmt@qpstempc.test', 1, '', '127.0.0.1', 'Test Browser', 0, ?),
       (?, 'loans.head@qpstempc.test', 1, '', '127.0.0.1', 'Test Browser', 0, ?),
       (?, 'locked.staff@qpstempc.test', 0, 'invalid_password', '127.0.0.1', 'Test Browser', 0, ?),
       (?, 'locked.staff@qpstempc.test', 0, 'account_locked', '127.0.0.1', 'Test Browser', 0, ?)`
    ).run(
      mgmtId, isoOffsetDays(-1),
      loansHeadId, isoOffsetDays(-1),
      lockedStaffId, isoOffsetDays(0, -2),
      lockedStaffId, isoOffsetDays(0, -1)
    );

    db.prepare(
      `INSERT INTO audit_logs (actor_id, actor_email, action, entity_type, entity_id, details_json, ip_address, severity, created_at) VALUES
       (?, 'hr.head@qpstempc.test', 'DOCUMENT_APPROVED', 'document', ?, '{"accessLevel":"restricted","version":1}', '127.0.0.1', 'info', ?),
       (?, 'loans.head@qpstempc.test', 'CONVERSATION_ESCALATED', 'member_conversation', ?, '{"reason":"Awaiting Accounting remittance verification"}', '127.0.0.1', 'warning', ?),
       (NULL, 'locked.staff@qpstempc.test', 'ACCOUNT_LOCKED_BRUTE_FORCE', 'user', ?, '{"failedAttempts":5,"lockoutMinutes":60}', '127.0.0.1', 'security', ?),
       (?, 'hr.head@qpstempc.test', 'PRIVACY_REQUEST_UPDATED', 'member_privacy_request', '3', '{"requestType":"objection","status":"completed"}', '127.0.0.1', 'security', ?)`
    ).run(
      hrHeadId, String(doc3), isoOffsetDays(-5),
      loansHeadId, String(convM2Loan.id), isoOffsetDays(-3),
      String(lockedStaffId), isoOffsetDays(0, -1),
      hrHeadId, isoOffsetDays(-8)
    );

    // Mark idempotent seed flag
    db.prepare(
      `INSERT OR REPLACE INTO system_config (key, value, updated_by, updated_at)
       VALUES ('test_data_seeded_v1', 'true', ?, datetime('now'))`
    ).run(adminId);
  });

  // Print summary counts
  const summary = {
    users: (db.prepare('SELECT COUNT(*) c FROM users').get() as { c: number }).c,
    member_accounts: (db.prepare('SELECT COUNT(*) c FROM member_accounts').get() as { c: number }).c,
    member_conversations: (db.prepare('SELECT COUNT(*) c FROM member_conversations').get() as { c: number }).c,
    member_messages: (db.prepare('SELECT COUNT(*) c FROM member_conversation_messages').get() as { c: number }).c,
    member_attachments: (db.prepare('SELECT COUNT(*) c FROM member_conversation_attachments').get() as { c: number }).c,
    member_privacy_requests: (db.prepare('SELECT COUNT(*) c FROM member_privacy_requests').get() as { c: number }).c,
    tasks: (db.prepare('SELECT COUNT(*) c FROM tasks').get() as { c: number }).c,
    requests: (db.prepare('SELECT COUNT(*) c FROM requests').get() as { c: number }).c,
    department_records: (db.prepare('SELECT COUNT(*) c FROM department_records').get() as { c: number }).c,
    supplies_items: (db.prepare('SELECT COUNT(*) c FROM supplies_items').get() as { c: number }).c,
    mis_assets: (db.prepare('SELECT COUNT(*) c FROM mis_assets').get() as { c: number }).c,
    maintenance_equipment: (db.prepare('SELECT COUNT(*) c FROM maintenance_equipment').get() as { c: number }).c,
    projects: (db.prepare('SELECT COUNT(*) c FROM projects').get() as { c: number }).c,
    research_projects: (db.prepare('SELECT COUNT(*) c FROM research_projects').get() as { c: number }).c,
    research_survey_responses: (db.prepare('SELECT COUNT(*) c FROM research_survey_responses').get() as { c: number }).c,
    documents: (db.prepare('SELECT COUNT(*) c FROM documents').get() as { c: number }).c,
    meetings: (db.prepare('SELECT COUNT(*) c FROM meetings').get() as { c: number }).c,
    approval_requests: (db.prepare('SELECT COUNT(*) c FROM approval_requests').get() as { c: number }).c,
    knowledge_articles: (db.prepare('SELECT COUNT(*) c FROM knowledge_articles').get() as { c: number }).c,
    member_inquiries: (db.prepare('SELECT COUNT(*) c FROM member_inquiries').get() as { c: number }).c,
    channels: (db.prepare('SELECT COUNT(*) c FROM channels').get() as { c: number }).c,
    messages: (db.prepare('SELECT COUNT(*) c FROM messages').get() as { c: number }).c,
  };

  console.log('Successfully populated comprehensive QPSTEMPC LINK test data:');
  console.table(summary);

  seedBroadcastTestData(db, staffHash);
  db.close();
}

function seedBroadcastTestData(
  db: ReturnType<typeof openDatabase>,
  staffHash: string
): void {
  const done = db
    .prepare(`SELECT value FROM system_config WHERE key = 'test_data_broadcasts_seeded_v1'`)
    .get() as { value: string } | undefined;

  if (done) {
    console.log('Broadcasts & Auditor test data (v1) is already populated.');
    return;
  }

  const adminRow = db.prepare(`SELECT id FROM users ORDER BY id ASC LIMIT 1`).get() as { id: number } | undefined;
  const adminId = adminRow?.id ?? null;

  const userByEmail = (email: string): number | null => {
    const row = db.prepare('SELECT id FROM users WHERE email = ?').get(email) as { id: number } | undefined;
    return row?.id ?? adminId;
  };

  const deptByCode = (code: string): number | null => {
    const row = db.prepare('SELECT id FROM departments WHERE code = ?').get(code) as { id: number } | undefined;
    return row?.id ?? null;
  };

  const roleByCode = (code: string): number | null => {
    const row = db.prepare('SELECT id FROM roles WHERE code = ?').get(code) as { id: number } | undefined;
    return row?.id ?? null;
  };

  withTransaction(db, () => {
    // 1. Ensure Auditor (Read-Only) staff account (EMP-0019)
    const auditorRoleId = roleByCode('auditor');
    const hrcDeptId = deptByCode('HRC');
    const existingAuditor = db
      .prepare('SELECT id FROM users WHERE email = ?')
      .get('auditor@qpstempc.test') as { id: number } | undefined;

    if (!existingAuditor && auditorRoleId && hrcDeptId) {
      const audRes = db
        .prepare(
          `INSERT INTO users (
            employee_code, full_name, email, password_hash, role_id,
            primary_department_id, phone, office_location, status, must_change_password, last_login_at
          ) VALUES ('EMP-0019', 'Atty. Rowena Pangilinan', 'auditor@qpstempc.test', ?, ?, ?, '+639170000019', 'Internal Audit & Compliance Unit — 3F', 'active', 0, ?)`
        )
        .run(staffHash, auditorRoleId, hrcDeptId, isoOffsetDays(-1));
      const auditorId = Number(audRes.lastInsertRowid);
      db.prepare(
        `INSERT OR IGNORE INTO user_preferences (user_id, email_notifications, in_app_notifications, digest_frequency)
         VALUES (?, 1, 1, 'weekly')`
      ).run(auditorId);
      db.prepare(
        `INSERT INTO user_department_assignments (user_id, department_id, assignment_type, start_date, is_active, assigned_by, notes)
         VALUES (?, ?, 'primary', ?, 1, ?, 'Internal Cooperative Auditor (Read-Only)')`
      ).run(auditorId, hrcDeptId, dateOffsetDays(-120), adminId ?? auditorId);
    }

    // 2. Sync existing portal member_accounts into broadcast_contacts
    const portalMembers = db
      .prepare(
        `SELECT id, member_code, full_name, membership_number, mobile_number, email, branch_or_office, account_status, created_at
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
      account_status: string;
      created_at: string;
    }>;

    for (const m of portalMembers) {
      const exists = db
        .prepare('SELECT id FROM broadcast_contacts WHERE member_account_id = ?')
        .get(m.id) as { id: number } | undefined;
      if (exists) continue;
      const branch = m.branch_or_office || 'Lucena Main Office';
      const area = branch.includes('Tayabas')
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
      const status =
        m.account_status === 'verified_member'
          ? 'active'
          : m.account_status === 'suspended'
            ? 'inactive'
            : 'pending';
      const joinedYear = m.membership_number.match(/20\d{2}/)?.[0];
      const admissionDate = joinedYear ? `${joinedYear}-06-15` : (m.created_at || dateOffsetDays(-30)).slice(0, 10);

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
        m.mobile_number || '',
        m.email || '',
        status,
        area,
        `${area} District`,
        branch,
        admissionDate,
        /^\+639\d{9}$/.test(m.mobile_number || '') ? 1 : 0,
        m.email && m.email.includes('@') ? 1 : 0
      );
    }

    // 3. Seed realistic imported Quezon teacher-member roster rows covering all audience criteria
    const extraRoster: Array<{
      membershipNo: string;
      name: string;
      mobile: string;
      email: string;
      status: 'active' | 'inactive' | 'pending' | 'retired';
      area: string;
      district: string;
      branch: string;
      admissionDate: string;
      mobileValid: number;
      emailValid: number;
    }> = [
      {
        membershipNo: 'QP-2015-0192',
        name: 'Rosario Magtanggol',
        mobile: '+639175550101',
        email: 'rosario.magtanggol@deped-quezon.test',
        status: 'active',
        area: 'Lucena City',
        district: 'Lucena North District',
        branch: 'Lucena Main Office',
        admissionDate: '2015-07-01',
        mobileValid: 1,
        emailValid: 1,
      },
      {
        membershipNo: 'QP-2017-0844',
        name: 'Ferdinand Almazan',
        mobile: '+639185550102',
        email: 'ferdinand.almazan@deped-quezon.test',
        status: 'active',
        area: 'Tayabas City',
        district: 'Tayabas West District',
        branch: 'Tayabas Satellite Office',
        admissionDate: '2017-03-20',
        mobileValid: 1,
        emailValid: 1,
      },
      {
        membershipNo: 'QP-2026-9012',
        name: 'Camille Joy Enriquez',
        mobile: '+639195550103',
        email: 'camille.enriquez@deped-quezon.test',
        status: 'active',
        area: 'Sariaya',
        district: 'Sariaya East District',
        branch: 'Sariaya Branch',
        admissionDate: dateOffsetDays(-28),
        mobileValid: 1,
        emailValid: 1,
      },
      {
        membershipNo: 'QP-2026-9045',
        name: 'Jerome Villareal',
        mobile: '+639205550104',
        email: 'jerome.villareal@deped-quezon.test',
        status: 'active',
        area: 'Pagbilao',
        district: 'Pagbilao District',
        branch: 'Lucena Main Office',
        admissionDate: dateOffsetDays(-12),
        mobileValid: 1,
        emailValid: 1,
      },
      {
        membershipNo: 'QP-2014-0077',
        name: 'Teresita Cabangon',
        mobile: '+639175550105',
        email: 'teresita.cabangon@deped-quezon.test',
        status: 'retired',
        area: 'Atimonan',
        district: 'Atimonan District',
        branch: 'Gumaca Branch',
        admissionDate: '2014-01-10',
        mobileValid: 1,
        emailValid: 1,
      },
      {
        membershipNo: 'QP-2022-4410',
        name: 'Dennis Marasigan',
        mobile: '0917-INVALID',
        email: 'dennis.marasigan@deped-quezon.test',
        status: 'active',
        area: 'Candelaria',
        district: 'Candelaria West District',
        branch: 'Sariaya Branch',
        admissionDate: '2022-08-18',
        mobileValid: 0,
        emailValid: 1,
      },
    ];

    for (const r of extraRoster) {
      const exists = db
        .prepare('SELECT id FROM broadcast_contacts WHERE membership_number = ?')
        .get(r.membershipNo) as { id: number } | undefined;
      if (exists) continue;
      db.prepare(
        `INSERT INTO broadcast_contacts (
          membership_number, full_name, mobile_number, email, membership_status,
          area_municipality, district, branch, admission_date, source, is_mobile_valid, is_email_valid
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'xlsx_import', ?, ?)`
      ).run(
        r.membershipNo,
        r.name,
        r.mobile,
        r.email,
        r.status,
        r.area,
        r.district,
        r.branch,
        r.admissionDate,
        r.mobileValid,
        r.emailValid
      );
    }

    const memStaffId = userByEmail('membership.staff@qpstempc.test') ?? adminId!;
    const mktStaffId = userByEmail('marketing.staff@qpstempc.test') ?? adminId!;
    const mgmtId = userByEmail('mgmt@qpstempc.test') ?? adminId!;
    const loansHeadId = userByEmail('loans.head@qpstempc.test') ?? adminId!;

    // 4. Sample Import History Record
    const impCode = generateSequentialCode(db, 'IMP', 'broadcast_imports', 'import_code');
    db.prepare(
      `INSERT INTO broadcast_imports (
        import_code, filename, source_type, field_mapping_json, total_rows,
        imported_count, updated_count, duplicate_count, invalid_contact_count,
        skipped_opt_out_count, uploaded_by, created_at
      ) VALUES (?, 'QPSTEMPC_Quezon_Roster_Q4_2026.xlsx', 'xlsx', ?, 8, 6, 1, 1, 1, 0, ?, ?)`
    ).run(
      impCode,
      JSON.stringify({
        full_name: 'Member Name',
        membership_number: 'Membership No',
        mobile_number: 'Mobile',
        email: 'Email',
        area_municipality: 'Municipality',
        district: 'District',
        branch: 'Branch',
        admission_date: 'Date Joined',
      }),
      memStaffId,
      isoOffsetDays(-6)
    );

    // 5. Sample Permanent RA 10173 Opt-Out (Ricardo Dalisay opted out of promotions)
    const ricardo = db
      .prepare(`SELECT id, member_account_id, mobile_number, email FROM broadcast_contacts WHERE membership_number = 'QP-2020-3304' LIMIT 1`)
      .get() as { id: number; member_account_id: number | null; mobile_number: string; email: string } | undefined;

    if (ricardo) {
      db.prepare(
        `INSERT INTO broadcast_opt_outs (
          contact_id, member_account_id, mobile_number, email, category, channel, reason, recorded_by, created_at
        ) VALUES (?, ?, ?, ?, 'promotions', 'all', 'Member requested permanent exclusion from promotional campaigns via Gumaca Branch desk (RA 10173).', ?, ?)`
      ).run(ricardo.id, ricardo.member_account_id, ricardo.mobile_number, ricardo.email, memStaffId, isoOffsetDays(-5));
    }

    // 6. Sample Broadcast Campaigns (1 Sent + 1 Pending Maker-Checker Approval)
    const allActiveAud = db
      .prepare(`SELECT id FROM broadcast_audiences WHERE name = 'All Active Members' LIMIT 1`)
      .get() as { id: number } | undefined;

    const cmpSentCode = generateSequentialCode(db, 'CMP', 'broadcast_campaigns', 'campaign_code');
    const cmpSentRes = db
      .prepare(
        `INSERT INTO broadcast_campaigns (
          campaign_code, title, category, audience_id, audience_logic, audience_rules_json,
          channels_json, subject, sms_body, email_body, portal_body, status,
          estimated_recipients, sms_segments_per_msg, estimated_sms_credits, estimated_sms_cost_php,
          sms_rate_php, creator_id, approver_id, approved_at, sent_at, sent_by, created_at
        ) VALUES (?, ?, 'general_assembly', ?, 'AND', ?, ?, ?, ?, ?, ?, 'sent', 9, 1, 8, 4.48, 0.56, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        cmpSentCode,
        'Q4 Cooperative General Assembly & Share Capital Advisory',
        allActiveAud?.id ?? null,
        JSON.stringify([{ field: 'membership_status', operator: 'equals', value: 'active' }]),
        JSON.stringify(['portal', 'sms']),
        'QPSTEMPC Q4 General Assembly Pre-Registration Open',
        'QPSTEMPC Advisory: Pre-registration for our Annual General Assembly is now open at Lucena Main & Satellite Offices or via Member Portal.',
        '',
        'Dear Cooperative Member, pre-registration for our Annual General Assembly is now open. Review the schedule, venue guidelines, and proxy forms inside your Member Portal.',
        memStaffId,
        mgmtId,
        isoOffsetDays(-4),
        isoOffsetDays(-4, 1),
        mgmtId,
        isoOffsetDays(-5)
      );
    const cmpSentId = Number(cmpSentRes.lastInsertRowid);

    // Delivery audit rows for the sent campaign
    const portalLinked = db
      .prepare(`SELECT id, member_account_id, full_name, mobile_number FROM broadcast_contacts WHERE member_account_id IS NOT NULL AND membership_status = 'active'`)
      .all() as Array<{ id: number; member_account_id: number; full_name: string; mobile_number: string }>;

    for (const c of portalLinked) {
      db.prepare(
        `INSERT INTO broadcast_deliveries (
          campaign_id, contact_id, member_account_id, recipient_name, recipient_target,
          channel, status, sms_segments, cost_php, sent_at
        ) VALUES (?, ?, ?, ?, ?, 'portal', 'delivered', 0, 0, ?)`
      ).run(cmpSentId, c.id, c.member_account_id, c.full_name, `Portal #${c.member_account_id}`, isoOffsetDays(-4, 1));
    }

    const cmpPendingCode = generateSequentialCode(db, 'CMP', 'broadcast_campaigns', 'campaign_code');
    db.prepare(
      `INSERT INTO broadcast_campaigns (
        campaign_code, title, category, audience_id, audience_logic, audience_rules_json,
        channels_json, subject, sms_body, email_body, portal_body, status,
        estimated_recipients, sms_segments_per_msg, estimated_sms_credits, estimated_sms_cost_php,
        sms_rate_php, creator_id, created_at
      ) VALUES (?, ?, 'loan_advisories', NULL, 'OR', ?, ?, ?, ?, ?, ?, 'pending_approval', 5, 1, 5, 2.80, 0.56, ?, ?)`
    ).run(
      cmpPendingCode,
      'Holiday Multi-Purpose Loan Express Window — Lucena & Tayabas',
      JSON.stringify([
        { field: 'area_municipality', operator: 'equals', value: 'Lucena City' },
        { field: 'area_municipality', operator: 'equals', value: 'Tayabas City' },
      ]),
      JSON.stringify(['portal', 'sms', 'email']),
      'QPSTEMPC Holiday Multi-Purpose Loan Express Processing',
      'QPSTEMPC Loans: Express Multi-Purpose Loan processing for Lucena & Tayabas members is open this week. Visit your branch or message Loans in Portal.',
      'Dear QPSTEMPC Member,\n\nExpress Multi-Purpose Loan processing is now open for Lucena and Tayabas members. Prepare your latest payslip and DepEd ID and message our Loans desk via QPSTEMPC LINK.',
      'Express Multi-Purpose Loan processing for Lucena & Tayabas members is now open. Submit supporting documents securely through your Member Portal Loans thread.',
      mktStaffId,
      isoOffsetDays(-1)
    );

    // 7. Sample Pre-Approved Individual Status Notice
    const maria = db
      .prepare(`SELECT id, member_account_id, full_name FROM broadcast_contacts WHERE membership_number = 'QP-2019-0412' LIMIT 1`)
      .get() as { id: number; member_account_id: number | null; full_name: string } | undefined;
    const releaseTpl = db
      .prepare(`SELECT id, name, portal_body FROM broadcast_templates WHERE code = 'TPL-NTC-001' LIMIT 1`)
      .get() as { id: number; name: string; portal_body: string } | undefined;

    if (maria && releaseTpl) {
      const ntcCode = generateSequentialCode(db, 'NTC', 'broadcast_status_notices', 'notice_code');
      const rendered = releaseTpl.portal_body.replace(/\{\{member_name\}\}/g, maria.full_name);
      const ntcRes = db
        .prepare(
          `INSERT INTO broadcast_status_notices (
            notice_code, contact_id, member_account_id, template_id, notice_label,
            channels_json, rendered_message, sent_by, created_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          ntcCode,
          maria.id,
          maria.member_account_id,
          releaseTpl.id,
          releaseTpl.name,
          JSON.stringify(['portal', 'sms']),
          rendered,
          loansHeadId,
          isoOffsetDays(-2)
        );
      const ntcId = Number(ntcRes.lastInsertRowid);
      if (maria.member_account_id) {
        db.prepare(
          `INSERT INTO broadcast_deliveries (
            status_notice_id, contact_id, member_account_id, recipient_name, recipient_target,
            channel, status, sent_at
          ) VALUES (?, ?, ?, ?, ?, 'portal', 'delivered', ?)`
        ).run(ntcId, maria.id, maria.member_account_id, maria.full_name, `Portal #${maria.member_account_id}`, isoOffsetDays(-2));
      }
    }

    db.prepare(
      `INSERT OR REPLACE INTO system_config (key, value, updated_by, updated_at)
       VALUES ('test_data_broadcasts_seeded_v1', 'true', ?, datetime('now'))`
    ).run(adminId);
  });

  console.log('Successfully populated Member Broadcasts & Auditor (EMP-0019) test data.');
}

main();
