import fs from 'node:fs';
import path from 'node:path';
import type { AppConfig } from '../config.ts';
import { checkpointDatabase, type AppDb } from '../db/connection.ts';
import { createNotification, recordAuditLog } from '../middleware/auth.ts';
import { dispatchScheduledCampaign } from '../routes/broadcasts.ts';
import { spawnNextRecurringTask, type RecurringTaskRow } from '../routes/tasks.ts';
import { safeResolveInDir } from '../security/crypto.ts';
import { createPairedBackupArchive, verifyBackupArtifact } from './backupService.ts';

export interface AutomationRunSummary {
  startedAt: string;
  completedAt: string;
  scheduledBroadcastsDispatched: number;
  recurringTasksSpawned: number;
  taskDeadlineAlertsSent: number;
  requestDeadlineAlertsSent: number;
  documentsAutoExpired: number;
  documentExpiryAlertsSent: number;
  automatedBackupCreated: boolean;
  oldBackupsPruned: number;
  expiredTokensPurged: number;
  purgedMemberConversations: number;
  purgedMemberConversationFiles: number;
}

export interface AutomationStatusSnapshot {
  running: boolean;
  intervalMs: number;
  lastRunAt: string | null;
  totalRuns: number;
  lastSummary: AutomationRunSummary | null;
  lastError: string | null;
}

let schedulerTimer: ReturnType<typeof setInterval> | null = null;
let initialTimer: ReturnType<typeof setTimeout> | null = null;
let sweepInFlight = false;
let currentIntervalMs = 60_000;
let lastRunAt: string | null = null;
let totalRuns = 0;
let lastSummary: AutomationRunSummary | null = null;
let lastError: string | null = null;

function getNumericConfig(db: AppDb, key: string, fallback: number, min: number, max: number): number {
  const row = db.prepare('SELECT value FROM system_config WHERE key = ?').get(key) as { value: string } | undefined;
  const parsed = row ? Number(row.value) : NaN;
  if (!Number.isFinite(parsed)) return fallback;
  return Math.min(max, Math.max(min, parsed));
}

function sendDailyDedupedNotification(
  db: AppDb,
  params: { userId: number; title: string; body: string; category: string; linkPath: string }
): boolean {
  const existing = db
    .prepare(
      `SELECT id FROM notifications
       WHERE user_id = ?
         AND link_path = ?
         AND title = ?
         AND date(created_at) = date('now')
       LIMIT 1`
    )
    .get(params.userId, params.linkPath, params.title);
  if (existing) return false;
  createNotification(db, params);
  return true;
}

function getDepartmentHeadId(db: AppDb, departmentId: number | null): number | null {
  if (!departmentId) return null;
  const row = db
    .prepare('SELECT head_user_id FROM departments WHERE id = ?')
    .get(departmentId) as { head_user_id: number | null } | undefined;
  return row?.head_user_id ?? null;
}

async function dispatchDueScheduledBroadcasts(db: AppDb): Promise<number> {
  const dueRows = db
    .prepare(
      `SELECT id
       FROM broadcast_campaigns
       WHERE status = 'scheduled'
         AND scheduled_at IS NOT NULL
         AND datetime(scheduled_at) <= datetime('now')
       ORDER BY datetime(scheduled_at) ASC
       LIMIT 20`
    )
    .all() as Array<{ id: number }>;

  let dispatched = 0;
  for (const row of dueRows) {
    const res = await dispatchScheduledCampaign(db, row.id);
    if (res) dispatched += 1;
  }
  return dispatched;
}

function processRecurringTasksBacklog(db: AppDb): number {
  const completedRecurring = db
    .prepare(
      `SELECT t.*
       FROM tasks t
       WHERE t.deleted_at IS NULL
         AND t.is_recurring = 1
         AND t.status = 'completed'
         AND NOT EXISTS (
           SELECT 1 FROM tasks child
           WHERE child.parent_task_id = t.id AND child.deleted_at IS NULL
         )
       LIMIT 50`
    )
    .all() as unknown as RecurringTaskRow[];

  let spawned = 0;
  for (const task of completedRecurring) {
    const childId = spawnNextRecurringTask(db, task, null);
    if (childId) spawned += 1;
  }
  return spawned;
}

function processSlaAndExpiryAlerts(db: AppDb): {
  taskDeadlineAlertsSent: number;
  requestDeadlineAlertsSent: number;
  documentsAutoExpired: number;
  documentExpiryAlertsSent: number;
} {
  let taskDeadlineAlertsSent = 0;
  let requestDeadlineAlertsSent = 0;
  let documentsAutoExpired = 0;
  let documentExpiryAlertsSent = 0;

  // 1. Overdue and due-soon tasks (within 24h)
  const urgentTasks = db
    .prepare(
      `SELECT id, task_code, title, due_date, assignee_id, department_id
       FROM tasks
       WHERE deleted_at IS NULL
         AND status NOT IN ('completed', 'cancelled')
         AND due_date IS NOT NULL
         AND date(due_date) <= date('now', '+1 day')
       LIMIT 100`
    )
    .all() as Array<{
    id: number;
    task_code: string;
    title: string;
    due_date: string;
    assignee_id: number | null;
    department_id: number | null;
  }>;

  const todayStr = new Date().toISOString().slice(0, 10);
  for (const t of urgentTasks) {
    const isOverdue = t.due_date.slice(0, 10) < todayStr;
    const title = isOverdue ? `Overdue Task Alert: ${t.task_code}` : `Task Due Soon: ${t.task_code}`;
    const body = isOverdue
      ? `"${t.title}" passed its due date (${t.due_date.slice(0, 10)}). Please update status or escalate.`
      : `"${t.title}" is due on ${t.due_date.slice(0, 10)}.`;
    const linkPath = `/tasks/${t.id}`;

    const recipients = new Set<number>();
    if (t.assignee_id) recipients.add(t.assignee_id);
    if (isOverdue) {
      const headId = getDepartmentHeadId(db, t.department_id);
      if (headId) recipients.add(headId);
    }
    for (const userId of recipients) {
      if (sendDailyDedupedNotification(db, { userId, title, body, category: 'task_sla', linkPath })) {
        taskDeadlineAlertsSent += 1;
      }
    }
  }

  // 2. Overdue and due-soon interdepartmental requests
  const urgentRequests = db
    .prepare(
      `SELECT id, request_code, title, deadline, assigned_to_id, receiving_department_id
       FROM requests
       WHERE status NOT IN ('completed', 'rejected', 'cancelled')
         AND deadline IS NOT NULL
         AND date(deadline) <= date('now', '+1 day')
       LIMIT 100`
    )
    .all() as Array<{
    id: number;
    request_code: string;
    title: string;
    deadline: string;
    assigned_to_id: number | null;
    receiving_department_id: number | null;
  }>;

  for (const r of urgentRequests) {
    const isOverdue = r.deadline.slice(0, 10) < todayStr;
    const title = isOverdue ? `Request SLA Breach: ${r.request_code}` : `Request Deadline Approaching: ${r.request_code}`;
    const body = isOverdue
      ? `Interdepartmental request "${r.title}" missed target deadline (${r.deadline.slice(0, 10)}).`
      : `Interdepartmental request "${r.title}" is due on ${r.deadline.slice(0, 10)}.`;
    const linkPath = `/requests/${r.id}`;

    const recipients = new Set<number>();
    if (r.assigned_to_id) recipients.add(r.assigned_to_id);
    const headId = getDepartmentHeadId(db, r.receiving_department_id);
    if (headId) recipients.add(headId);

    for (const userId of recipients) {
      if (sendDailyDedupedNotification(db, { userId, title, body, category: 'request_sla', linkPath })) {
        requestDeadlineAlertsSent += 1;
      }
    }
  }

  // 3. Controlled document expiry auto-transition & 14-day advance alerts
  const pastExpiryDocs = db
    .prepare(
      `SELECT id, doc_code, title, owner_id, expires_at
       FROM documents
       WHERE deleted_at IS NULL
         AND status NOT IN ('expired', 'archived')
         AND expires_at IS NOT NULL
         AND date(expires_at) < date('now')
       LIMIT 100`
    )
    .all() as Array<{ id: number; doc_code: string; title: string; owner_id: number; expires_at: string }>;

  for (const doc of pastExpiryDocs) {
    db.prepare(`UPDATE documents SET status = 'expired', updated_at = datetime('now') WHERE id = ?`).run(doc.id);
    documentsAutoExpired += 1;
    recordAuditLog(db, {
      actorId: null,
      actorEmail: 'scheduler@qpstempc.local',
      action: 'DOCUMENT_AUTO_EXPIRED',
      entityType: 'document',
      entityId: doc.id,
      details: { docCode: doc.doc_code, expiresAt: doc.expires_at },
      ipAddress: '127.0.0.1',
      severity: 'warning',
    });
    if (
      sendDailyDedupedNotification(db, {
        userId: doc.owner_id,
        title: `Document Expired: ${doc.doc_code}`,
        body: `"${doc.title}" reached its expiration date (${doc.expires_at.slice(0, 10)}) and was marked expired.`,
        category: 'document_expiry',
        linkPath: `/documents/${doc.id}`,
      })
    ) {
      documentExpiryAlertsSent += 1;
    }
  }

  const expiringSoonDocs = db
    .prepare(
      `SELECT id, doc_code, title, owner_id, expires_at
       FROM documents
       WHERE deleted_at IS NULL
         AND status NOT IN ('expired', 'archived')
         AND expires_at IS NOT NULL
         AND date(expires_at) >= date('now')
         AND date(expires_at) <= date('now', '+14 days')
       LIMIT 100`
    )
    .all() as Array<{ id: number; doc_code: string; title: string; owner_id: number; expires_at: string }>;

  for (const doc of expiringSoonDocs) {
    if (
      sendDailyDedupedNotification(db, {
        userId: doc.owner_id,
        title: `Document Expiring Soon: ${doc.doc_code}`,
        body: `"${doc.title}" is scheduled to expire on ${doc.expires_at.slice(0, 10)}. Please review or upload a renewed version.`,
        category: 'document_expiry',
        linkPath: `/documents/${doc.id}`,
      })
    ) {
      documentExpiryAlertsSent += 1;
    }
  }

  return {
    taskDeadlineAlertsSent,
    requestDeadlineAlertsSent,
    documentsAutoExpired,
    documentExpiryAlertsSent,
  };
}

async function runScheduledBackupAndPrune(
  db: AppDb,
  config: AppConfig,
  forceBackup = false
): Promise<{ created: boolean; pruned: number }> {
  const intervalHours = getNumericConfig(db, 'auto_backup_interval_hours', 24, 1, 720);
  const retentionCount = getNumericConfig(db, 'auto_backup_retention_count', 14, 2, 100);

  let needsBackup = forceBackup;
  if (!needsBackup) {
    const latest = db
      .prepare(
        `SELECT created_at
         FROM backup_records
         WHERE status IN ('completed', 'verified')
         ORDER BY id DESC
         LIMIT 1`
      )
      .get() as { created_at: string } | undefined;
    if (!latest) {
      needsBackup = true;
    } else {
      const latestMs = Date.parse(`${latest.created_at.replace(' ', 'T')}Z`);
      if (!Number.isFinite(latestMs) || Date.now() - latestMs >= intervalHours * 3_600_000) {
        needsBackup = true;
      }
    }
  }

  let created = false;
  if (needsBackup) {
    const archive = await createPairedBackupArchive(db, {
      backupDir: config.backupDir,
      storageRoot: config.storageRoot,
      filenamePrefix: 'qpstempc-link-auto',
    });

    // Post-write isolated verification (QA-D-011 / CTRL-01)
    let status: 'verified' | 'failed' = 'failed';
    let verificationNotes = 'Automated paired DR snapshot created';
    try {
      const verify = verifyBackupArtifact(archive.archivePath, archive.sha256);
      status = verify.passed ? 'verified' : 'failed';
      verificationNotes = verify.notes;
    } catch (verifyErr) {
      status = 'failed';
      verificationNotes = verifyErr instanceof Error ? verifyErr.message : 'Automated backup verification failed';
    }

    db.prepare(
      `INSERT INTO backup_records
       (backup_filename, file_size, sha256_hash, status, verified_restore_at, verification_notes, created_by)
       VALUES (?, ?, ?, ?, CASE WHEN ? = 'verified' THEN datetime('now') ELSE NULL END, ?, NULL)`
    ).run(archive.filename, archive.size, archive.sha256, status, status, verificationNotes);

    recordAuditLog(db, {
      actorId: null,
      actorEmail: 'scheduler@qpstempc.local',
      action: 'AUTOMATED_BACKUP_CREATED',
      entityType: 'backup',
      entityId: archive.filename,
      details: {
        filename: archive.filename,
        size: archive.size,
        sha256: archive.sha256,
        format: 'paired_tar_gz',
        status,
        attachmentsCount: archive.manifest.storage.fileCount,
      },
      ipAddress: '127.0.0.1',
      severity: status === 'verified' ? 'info' : 'warning',
    });
    created = true;
  }

  // Prune excess UNPROTECTED automated backups beyond retention count (CTRL-03)
  const autoBackups = db
    .prepare(
      `SELECT id, backup_filename
       FROM backup_records
       WHERE (backup_filename LIKE 'qpstempc-link-auto-%.tar.gz' OR backup_filename LIKE 'qpstempc-link-auto-%.sqlite')
         AND COALESCE(is_protected, 0) = 0
       ORDER BY id DESC`
    )
    .all() as Array<{ id: number; backup_filename: string }>;

  let pruned = 0;
  if (autoBackups.length > retentionCount) {
    const toRemove = autoBackups.slice(retentionCount);
    const deleteRow = db.prepare('DELETE FROM backup_records WHERE id = ?');
    for (const old of toRemove) {
      if (!/^qpstempc-link-auto-[\w-]+\.(?:tar\.gz|sqlite)$/.test(old.backup_filename)) continue;
      for (const suffix of ['', '.sha256', '-wal', '-shm']) {
        try {
          const target = safeResolveInDir(config.backupDir, `${old.backup_filename}${suffix}`);
          if (fs.existsSync(target)) {
            fs.rmSync(target, { force: true });
          }
        } catch {
          // Ignore individual filesystem unlink errors
        }
      }
      deleteRow.run(old.id);
      pruned += 1;
    }
  }

  // Sweep orphaned sidecar files whose parent backup archive/sqlite was already removed
  try {
    if (fs.existsSync(config.backupDir)) {
      const entries = fs.readdirSync(config.backupDir);
      for (const name of entries) {
        if (!/^qpstempc-link-auto-[\w-]+\.(?:sqlite-(?:wal|shm)|tar\.gz\.sha256)$/.test(name)) continue;
        const baseName = name.replace(/(?:-(?:wal|shm)|\.sha256)$/, '');
        const basePath = safeResolveInDir(config.backupDir, baseName);
        if (!fs.existsSync(basePath)) {
          fs.rmSync(safeResolveInDir(config.backupDir, name), { force: true });
        }
      }
    }
  } catch {
    // Ignore directory scan errors
  }

  return { created, pruned };
}

function purgeExpiredMemberConversations(
  db: AppDb,
  config: AppConfig
): { conversations: number; attachmentFiles: number } {
  const retentionRow = db
    .prepare(`SELECT value FROM portal_settings WHERE key = 'retention_days'`)
    .get() as { value: string } | undefined;
  const retentionDays = Math.max(30, Number(retentionRow?.value || 1825));
  const cutoffModifier = `-${retentionDays} days`;
  const aged = db
    .prepare(
      `SELECT id FROM member_conversations
       WHERE status IN ('resolved', 'closed')
         AND last_activity_at < datetime('now', ?)`
    )
    .all(cutoffModifier) as Array<{ id: number }>;
  if (aged.length === 0) return { conversations: 0, attachmentFiles: 0 };

  const ids = aged.map((row) => row.id);
  const placeholders = ids.map(() => '?').join(', ');
  const attachments = db
    .prepare(
      `SELECT stored_filename FROM member_conversation_attachments
       WHERE conversation_id IN (${placeholders})`
    )
    .all(...ids) as Array<{ stored_filename: string }>;
  const portalFilesDir = path.join(config.storageRoot, 'portal');
  let attachmentFiles = 0;
  for (const attachment of attachments) {
    try {
      const target = safeResolveInDir(portalFilesDir, attachment.stored_filename);
      if (fs.existsSync(target)) {
        fs.rmSync(target, { force: true });
        attachmentFiles += 1;
      }
    } catch {
      // Ignore individual file removal errors
    }
  }
  const result = db.prepare(`DELETE FROM member_conversations WHERE id IN (${placeholders})`).run(...ids);
  return { conversations: Number(result.changes || 0), attachmentFiles };
}

function purgeExpiredAuthAndRetentionRecords(db: AppDb, config: AppConfig): number {
  let purged = 0;
  const loginRetentionDays = Math.max(30, config.retentionLoginHistoryDays || 365);
  const statements: Array<{ sql: string; params?: Array<string | number> }> = [
    { sql: `DELETE FROM member_otp_challenges WHERE expires_at < datetime('now', '-7 days')` },
    { sql: `DELETE FROM mfa_challenges WHERE expires_at < datetime('now', '-1 day') OR consumed_at IS NOT NULL` },
    { sql: `DELETE FROM member_mfa_challenges WHERE expires_at < datetime('now', '-1 day') OR consumed_at IS NOT NULL` },
    { sql: `DELETE FROM password_reset_tokens WHERE expires_at < datetime('now', '-7 days') OR used_at IS NOT NULL` },
    { sql: `DELETE FROM user_sessions WHERE (revoked_at IS NOT NULL OR expires_at < datetime('now')) AND created_at < datetime('now', '-90 days')` },
    { sql: `DELETE FROM member_sessions WHERE (revoked_at IS NOT NULL OR expires_at < datetime('now')) AND created_at < datetime('now', '-90 days')` },
    { sql: `DELETE FROM login_history WHERE created_at < datetime('now', ?)`, params: [`-${loginRetentionDays} days`] },
    { sql: `DELETE FROM member_login_history WHERE created_at < datetime('now', ?)`, params: [`-${loginRetentionDays} days`] },
    { sql: `DELETE FROM idempotency_keys WHERE expires_at <= ?`, params: [Date.now()] },
  ];
  for (const stmt of statements) {
    try {
      const res = stmt.params ? db.prepare(stmt.sql).run(...stmt.params) : db.prepare(stmt.sql).run();
      purged += Number(res.changes || 0);
    } catch {
      // Table may not exist in minimal environments
    }
  }
  return purged;
}

export async function runAutomationSweep(
  db: AppDb,
  config: AppConfig,
  options?: { forceBackup?: boolean; skipBackup?: boolean }
): Promise<AutomationRunSummary> {
  if (sweepInFlight && lastSummary) {
    return lastSummary;
  }
  sweepInFlight = true;
  const startedAt = new Date().toISOString();
  try {
    const scheduledBroadcastsDispatched = await dispatchDueScheduledBroadcasts(db);
    const recurringTasksSpawned = processRecurringTasksBacklog(db);
    const sla = processSlaAndExpiryAlerts(db);
    const expiredTokensPurged = purgeExpiredAuthAndRetentionRecords(db, config);
    const memberConversationRetention = purgeExpiredMemberConversations(db, config);
    const backupRes = options?.skipBackup
      ? { created: false, pruned: 0 }
      : await runScheduledBackupAndPrune(db, config, Boolean(options?.forceBackup));
    checkpointDatabase(db, 'PASSIVE');

    const summary: AutomationRunSummary = {
      startedAt,
      completedAt: new Date().toISOString(),
      scheduledBroadcastsDispatched,
      recurringTasksSpawned,
      taskDeadlineAlertsSent: sla.taskDeadlineAlertsSent,
      requestDeadlineAlertsSent: sla.requestDeadlineAlertsSent,
      documentsAutoExpired: sla.documentsAutoExpired,
      documentExpiryAlertsSent: sla.documentExpiryAlertsSent,
      automatedBackupCreated: backupRes.created,
      oldBackupsPruned: backupRes.pruned,
      expiredTokensPurged,
      purgedMemberConversations: memberConversationRetention.conversations,
      purgedMemberConversationFiles: memberConversationRetention.attachmentFiles,
    };

    lastRunAt = summary.completedAt;
    totalRuns += 1;
    lastSummary = summary;
    lastError = null;
    return summary;
  } catch (err) {
    lastError = err instanceof Error ? err.message : 'Automation sweep failed';
    throw err;
  } finally {
    sweepInFlight = false;
  }
}

export function getAutomationStatus(): AutomationStatusSnapshot {
  return {
    running: schedulerTimer !== null,
    intervalMs: currentIntervalMs,
    lastRunAt,
    totalRuns,
    lastSummary,
    lastError,
  };
}

export function startAutomationScheduler(
  db: AppDb,
  config: AppConfig,
  intervalMs = 60_000,
  initialDelayMs = 5_000
): void {
  if (schedulerTimer) return;
  currentIntervalMs = intervalMs;

  // Run an initial sweep shortly after boot so due scheduled broadcasts and alerts process promptly
  initialTimer = setTimeout(() => {
    void runAutomationSweep(db, config).catch((err) => {
      console.error('[QPSTEMPC LINK] Initial automation sweep error:', err);
    });
  }, initialDelayMs);
  initialTimer.unref();

  schedulerTimer = setInterval(() => {
    void runAutomationSweep(db, config).catch((err) => {
      console.error('[QPSTEMPC LINK] Scheduled automation sweep error:', err);
    });
  }, intervalMs);
  schedulerTimer.unref();
}

export function stopAutomationScheduler(): void {
  if (initialTimer) {
    clearTimeout(initialTimer);
    initialTimer = null;
  }
  if (schedulerTimer) {
    clearInterval(schedulerTimer);
    schedulerTimer = null;
  }
}
