import type { NextFunction, Request, Response } from 'express';
import type { AppDb } from '../db/connection.ts';
import { emitToStaffUser } from '../realtime/wsHub.ts';
import { hashToken } from '../security/crypto.ts';
import {
  extractAuthToken,
  STAFF_SESSION_COOKIE,
  verifyCookieCsrf,
} from '../security/sessionCookies.ts';

export interface AuthenticatedUser {
  id: number;
  employeeCode: string;
  fullName: string;
  email: string;
  roleId: number;
  roleCode: string;
  roleName: string;
  primaryDepartmentId: number | null;
  departmentName: string | null;
  departmentCode: string | null;
  assignedDepartmentIds: number[];
  assignedDepartmentCodes: string[];
  positionId: number | null;
  positionTitle: string | null;
  status: string;
  mustChangePassword: boolean;
  mfaEnabled: boolean;
  permissions: Set<string>;
  sessionId: number;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      clientIp?: string;
      _db?: AppDb;
    }
  }
}

export function extractClientIp(req: Request): string {
  // Rely on Express req.ip (governed by app.set('trust proxy', 1)) rather than
  // trusting raw spoofable X-Forwarded-For headers directly.
  if (typeof req.ip === 'string' && req.ip.trim()) {
    return req.ip.trim();
  }
  return req.socket?.remoteAddress || '127.0.0.1';
}

export function requireAuth(db: AppDb) {
  return (req: Request, res: Response, next: NextFunction): void => {
    req._db = db;
    const ip = extractClientIp(req);
    const extracted = extractAuthToken(req, STAFF_SESSION_COOKIE);
    if (!extracted) {
      res.status(401).json({ error: 'Authentication required', code: 'AUTH_REQUIRED' });
      return;
    }

    if (extracted.source === 'cookie' && !verifyCookieCsrf(req)) {
      try {
        recordAuditLog(db, {
          action: 'AUTH_DENIED',
          entityType: 'security',
          details: { reason: 'CSRF_CHECK_FAILED', method: req.method, path: `${req.baseUrl}${req.path}` },
          ipAddress: ip,
          severity: 'security',
        });
      } catch {
        // never block response on audit logging failure
      }
      res.status(403).json({ error: 'Cross-site request blocked', code: 'CSRF_CHECK_FAILED' });
      return;
    }

    const token = extracted.token;
    const tokenHash = hashToken(token);
    const session = db
      .prepare(
        `SELECT s.id as session_id, s.user_id, s.expires_at, s.revoked_at, s.mfa_verified,
                u.employee_code, u.full_name, u.email, u.role_id, u.primary_department_id,
                u.position_id, u.status, u.must_change_password, u.mfa_enabled,
                r.code as role_code, r.name as role_name,
                d.name as department_name, d.code as department_code,
                p.title as position_title
         FROM user_sessions s
         JOIN users u ON u.id = s.user_id
         JOIN roles r ON r.id = u.role_id
         LEFT JOIN departments d ON d.id = u.primary_department_id
         LEFT JOIN positions p ON p.id = u.position_id
         WHERE s.token_hash = ?`
      )
      .get(tokenHash) as
      | {
          session_id: number;
          user_id: number;
          expires_at: string;
          revoked_at: string | null;
          mfa_verified: number;
          employee_code: string;
          full_name: string;
          email: string;
          role_id: number;
          primary_department_id: number | null;
          position_id: number | null;
          status: string;
          must_change_password: number;
          mfa_enabled: number;
          role_code: string;
          role_name: string;
          department_name: string | null;
          department_code: string | null;
          position_title: string | null;
        }
      | undefined;

    if (!session) {
      try {
        recordAuditLog(db, {
          action: 'AUTH_DENIED',
          entityType: 'security',
          details: { reason: 'SESSION_INVALID', method: req.method, path: `${req.baseUrl}${req.path}` },
          ipAddress: ip,
          severity: 'security',
        });
      } catch {
        // non-blocking
      }
      res.status(401).json({ error: 'Session not found or expired', code: 'SESSION_INVALID' });
      return;
    }

    if (session.revoked_at) {
      try {
        recordAuditLog(db, {
          actorId: session.user_id,
          actorEmail: session.email,
          action: 'AUTH_DENIED',
          entityType: 'security',
          entityId: session.session_id,
          details: { reason: 'SESSION_REVOKED', method: req.method, path: `${req.baseUrl}${req.path}` },
          ipAddress: ip,
          severity: 'security',
        });
      } catch {
        // non-blocking
      }
      res.status(401).json({ error: 'Session has been revoked', code: 'SESSION_REVOKED' });
      return;
    }

    if (new Date(session.expires_at).getTime() <= Date.now()) {
      try {
        recordAuditLog(db, {
          actorId: session.user_id,
          actorEmail: session.email,
          action: 'AUTH_DENIED',
          entityType: 'security',
          entityId: session.session_id,
          details: { reason: 'SESSION_EXPIRED', method: req.method, path: `${req.baseUrl}${req.path}` },
          ipAddress: ip,
          severity: 'security',
        });
      } catch {
        // non-blocking
      }
      res.status(401).json({ error: 'Session expired. Please sign in again.', code: 'SESSION_EXPIRED' });
      return;
    }

    if (session.status !== 'active') {
      try {
        recordAuditLog(db, {
          actorId: session.user_id,
          actorEmail: session.email,
          action: 'AUTH_DENIED',
          entityType: 'security',
          entityId: session.user_id,
          details: { reason: 'ACCOUNT_INACTIVE', status: session.status, method: req.method, path: `${req.baseUrl}${req.path}` },
          ipAddress: ip,
          severity: 'security',
        });
      } catch {
        // non-blocking
      }
      res.status(403).json({
        error: `Account is ${session.status}. Contact your System Administrator.`,
        code: 'ACCOUNT_INACTIVE',
      });
      return;
    }

    const permRows = db
      .prepare(
        `SELECT p.code
         FROM role_permissions rp
         JOIN permissions p ON p.id = rp.permission_id
         WHERE rp.role_id = ?`
      )
      .all(session.role_id) as Array<{ code: string }>;

    const assignmentRows = db
      .prepare(
        `SELECT uda.department_id, d.code as department_code
         FROM user_department_assignments uda
         JOIN departments d ON d.id = uda.department_id
         WHERE uda.user_id = ?
           AND uda.is_active = 1
           AND (uda.start_date IS NULL OR uda.start_date = '' OR uda.start_date <= date('now'))
           AND (uda.end_date IS NULL OR uda.end_date = '' OR uda.end_date >= date('now'))`
      )
      .all(session.user_id) as Array<{ department_id: number; department_code: string }>;

    const deptIdSet = new Set<number>();
    const deptCodeSet = new Set<string>();
    if (session.primary_department_id !== null) {
      deptIdSet.add(session.primary_department_id);
    }
    if (session.department_code) {
      deptCodeSet.add(session.department_code);
    }
    for (const row of assignmentRows) {
      deptIdSet.add(row.department_id);
      if (row.department_code) deptCodeSet.add(row.department_code);
    }

    db.prepare(`UPDATE user_sessions SET last_active_at = datetime('now') WHERE id = ?`).run(
      session.session_id
    );

    req.clientIp = ip;
    req.user = {
      id: session.user_id,
      employeeCode: session.employee_code,
      fullName: session.full_name,
      email: session.email,
      roleId: session.role_id,
      roleCode: session.role_code,
      roleName: session.role_name,
      primaryDepartmentId: session.primary_department_id,
      departmentName: session.department_name,
      departmentCode: session.department_code,
      assignedDepartmentIds: Array.from(deptIdSet),
      assignedDepartmentCodes: Array.from(deptCodeSet),
      positionId: session.position_id,
      positionTitle: session.position_title,
      status: session.status,
      mustChangePassword: Boolean(session.must_change_password),
      mfaEnabled: Boolean(session.mfa_enabled),
      permissions: new Set(permRows.map((r) => r.code)),
      sessionId: session.session_id,
    };

    if (req.user.mustChangePassword) {
      const fullPath = `${req.baseUrl}${req.path}`.replace(/\/+$/, '');
      const allowedWhilePasswordChangeRequired = new Set([
        '/api/auth/me',
        '/api/auth/change-password',
        '/api/auth/logout',
        '/api/auth/navigation-state',
        '/api/auth/bootstrap-status',
      ]);
      if (!allowedWhilePasswordChangeRequired.has(fullPath)) {
        res.status(403).json({
          error: 'Password change required before accessing workspace resources.',
          code: 'PASSWORD_CHANGE_REQUIRED',
        });
        return;
      }
    }

    next();
  };
}

export function requirePermission(permissionCode: string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required', code: 'AUTH_REQUIRED' });
      return;
    }
    if (!req.user.permissions.has(permissionCode)) {
      if (req._db) {
        try {
          recordAuditLog(req._db, {
            actorId: req.user.id,
            actorEmail: req.user.email,
            action: 'PERMISSION_DENIED',
            entityType: 'security',
            details: {
              requiredPermission: permissionCode,
              method: req.method,
              path: `${req.baseUrl}${req.path}`,
            },
            ipAddress: req.clientIp ?? extractClientIp(req),
            severity: 'security',
          });
        } catch {
          // non-blocking
        }
      }
      res.status(403).json({
        error: `Permission denied: requires ${permissionCode}`,
        code: 'FORBIDDEN',
      });
      return;
    }
    next();
  };
}

export function requireAnyPermission(permissionCodes: string[]) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (!req.user) {
      res.status(401).json({ error: 'Authentication required', code: 'AUTH_REQUIRED' });
      return;
    }
    if (!permissionCodes.some((c) => req.user!.permissions.has(c))) {
      if (req._db) {
        try {
          recordAuditLog(req._db, {
            actorId: req.user.id,
            actorEmail: req.user.email,
            action: 'PERMISSION_DENIED',
            entityType: 'security',
            details: {
              requiredPermissions: permissionCodes,
              method: req.method,
              path: `${req.baseUrl}${req.path}`,
            },
            ipAddress: req.clientIp ?? extractClientIp(req),
            severity: 'security',
          });
        } catch {
          // non-blocking
        }
      }
      res.status(403).json({
        error: `Permission denied: requires one of ${permissionCodes.join(', ')}`,
        code: 'FORBIDDEN',
      });
      return;
    }
    next();
  };
}

const MAX_RATE_LIMIT_BUCKETS = 10_000;

export function createRateLimiter(
  windowMs: number,
  maxRequests: number,
  keyGenerator?: (req: Request) => string
) {
  const buckets = new Map<string, number[]>();
  let lastPruneAt = Date.now();

  const pruneStale = (now: number) => {
    for (const [k, timestamps] of buckets.entries()) {
      const active = timestamps.filter((ts) => now - ts < windowMs);
      if (active.length === 0) {
        buckets.delete(k);
      } else {
        buckets.set(k, active);
      }
    }
    // Enforce hard memory cap even under IP-flooding DoS
    while (buckets.size > MAX_RATE_LIMIT_BUCKETS) {
      const oldestKey = buckets.keys().next().value;
      if (oldestKey === undefined) break;
      buckets.delete(oldestKey);
    }
    lastPruneAt = now;
  };

  return (req: Request, res: Response, next: NextFunction): void => {
    const key = keyGenerator ? keyGenerator(req) : extractClientIp(req);
    const now = Date.now();
    if (now - lastPruneAt > windowMs || buckets.size > MAX_RATE_LIMIT_BUCKETS) {
      pruneStale(now);
    }
    const recent = (buckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxRequests) {
      res.status(429).json({
        error: 'Too many requests. Please wait before trying again.',
        code: 'RATE_LIMITED',
      });
      return;
    }
    recent.push(now);
    buckets.set(key, recent);
    next();
  };
}

export function recordAuditLog(
  db: AppDb,
  entry: {
    actorId?: number | null;
    actorEmail?: string;
    action: string;
    entityType: string;
    entityId?: string | number;
    details?: Record<string, unknown>;
    ipAddress?: string;
    severity?: 'info' | 'warning' | 'security';
  }
): void {
  db.prepare(
    `INSERT INTO audit_logs (actor_id, actor_email, action, entity_type, entity_id, details_json, ip_address, severity)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    entry.actorId ?? null,
    entry.actorEmail ?? '',
    entry.action,
    entry.entityType,
    String(entry.entityId ?? ''),
    JSON.stringify(entry.details ?? {}),
    entry.ipAddress ?? '',
    entry.severity ?? 'info'
  );
}

export function createNotification(
  db: AppDb,
  entry: {
    userId: number;
    title: string;
    body: string;
    category?: string;
    linkPath?: string;
  }
): void {
  const category = entry.category ?? 'system';
  const linkPath = entry.linkPath ?? '/';
  const info = db
    .prepare(
      `INSERT INTO notifications (user_id, title, body, category, link_path)
       VALUES (?, ?, ?, ?, ?)`
    )
    .run(entry.userId, entry.title, entry.body, category, linkPath);

  const notificationId = Number(info.lastInsertRowid);
  const unreadCount = (
    db
      .prepare('SELECT COUNT(*) as c FROM notifications WHERE user_id = ? AND is_read = 0')
      .get(entry.userId) as { c: number }
  ).c;

  emitToStaffUser(entry.userId, {
    type: 'notification:created',
    unreadCount,
    notification: {
      id: notificationId,
      user_id: entry.userId,
      title: entry.title,
      body: entry.body,
      category,
      link_path: linkPath,
      is_read: 0,
      created_at: new Date().toISOString(),
    },
  });
}

export function generateSequentialCode(
  db: AppDb,
  prefix: string,
  tableName: string,
  columnName: string
): string {
  const year = new Date().getFullYear();
  const pattern = `${prefix}-${year}-%`;

  // Compute current max from the target table as a floor in case rows were seeded directly
  const row = db
    .prepare(
      `SELECT ${columnName} as code FROM ${tableName} WHERE ${columnName} LIKE ? ORDER BY id DESC LIMIT 1`
    )
    .get(pattern) as { code?: string } | undefined;

  let tableMax = 0;
  if (row?.code) {
    const parts = row.code.split('-');
    const tail = Number(parts[parts.length - 1]);
    if (Number.isFinite(tail) && tail >= 1) {
      tableMax = tail;
    }
  }

  const counterRow = db
    .prepare(
      `INSERT INTO sequence_counters (prefix, year, last_value)
       VALUES (?, ?, ?)
       ON CONFLICT(prefix, year) DO UPDATE
       SET last_value = CASE
         WHEN sequence_counters.last_value >= excluded.last_value THEN sequence_counters.last_value + 1
         ELSE excluded.last_value
       END
       RETURNING last_value`
    )
    .get(prefix, year, tableMax + 1) as { last_value: number };

  return `${prefix}-${year}-${String(counterRow.last_value).padStart(4, '0')}`;
}
