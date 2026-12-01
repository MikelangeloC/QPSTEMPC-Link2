import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export interface AppConfig {
  port: number;
  nodeEnv: string;
  databasePath: string;
  storageRoot: string;
  backupDir: string;
  adminBootstrapPasscode: string;
  sessionSecret: Buffer;
  mfaEncryptionKey: Buffer;
  sessionTtlHours: number;
  maxUploadBytes: number;
  allowSandboxRecoveryOtp: boolean;
  requireExistingDatabase: boolean;
  disableAutoBackup: boolean;
  quarantineUnscannedUploads: boolean;
  retentionLoginHistoryDays: number;
  retentionDeclinedApplicationsDays: number;
}

const fallbackSessionKey = crypto.randomBytes(32);
const fallbackMfaKey = crypto.randomBytes(32);

function parsePositiveIntEnv(raw: string | undefined, fallback: number, min: number, max: number): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.floor(n)));
}

export function getConfig(overrides?: Partial<AppConfig>): AppConfig {
  const cwd = process.cwd();
  const dataRoot = path.resolve(cwd, 'data');
  const nodeEnv = overrides?.nodeEnv ?? (process.env.NODE_ENV || 'development');
  const isProduction = nodeEnv === 'production';

  const rawSessionSecret = (process.env.SESSION_SIGNING_SECRET || '').trim();
  const rawMfaKey = (process.env.MFA_ENCRYPTION_KEY || '').trim();

  if (isProduction) {
    if (!overrides?.mfaEncryptionKey && !rawMfaKey) {
      throw new Error(
        'FATAL: MFA_ENCRYPTION_KEY must be set in production so encrypted MFA secrets survive restarts.'
      );
    }
    if (!overrides?.sessionSecret && !rawSessionSecret) {
      throw new Error(
        'FATAL: SESSION_SIGNING_SECRET must be set in production.'
      );
    }
  }

  const databasePath = path.resolve(
    overrides?.databasePath || process.env.DATABASE_PATH || path.join(dataRoot, 'qpstempc_link.sqlite')
  );
  const storageRoot = path.resolve(
    overrides?.storageRoot || process.env.STORAGE_ROOT || path.join(dataRoot, 'uploads')
  );
  const backupDir = path.resolve(
    overrides?.backupDir || process.env.BACKUP_DIR || path.join(dataRoot, 'backups')
  );

  for (const dir of [path.dirname(databasePath), storageRoot, backupDir]) {
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const sessionSecret =
    overrides?.sessionSecret ??
    (rawSessionSecret
      ? crypto.createHash('sha256').update(rawSessionSecret).digest()
      : fallbackSessionKey);

  const mfaEncryptionKey =
    overrides?.mfaEncryptionKey ??
    (rawMfaKey
      ? crypto.createHash('sha256').update(rawMfaKey).digest()
      : fallbackMfaKey);

  const allowSandboxRecoveryOtp =
    overrides?.allowSandboxRecoveryOtp ??
    (!isProduction &&
      (nodeEnv === 'test' || process.env.ALLOW_SANDBOX_RECOVERY_OTP === 'true'));

  const requireExistingDatabase =
    overrides?.requireExistingDatabase ??
    process.env.REQUIRE_EXISTING_DATABASE === 'true';

  const disableAutoBackup =
    overrides?.disableAutoBackup ??
    process.env.DISABLE_AUTO_BACKUP === 'true';

  const rawQuarantine = (process.env.QUARANTINE_UNSCANNED_UPLOADS || '').trim().toLowerCase();
  const quarantineUnscannedUploads =
    overrides?.quarantineUnscannedUploads ??
    (rawQuarantine === 'true'
      ? true
      : rawQuarantine === 'false'
        ? false
        : isProduction);

  const retentionLoginHistoryDays =
    overrides?.retentionLoginHistoryDays ??
    parsePositiveIntEnv(process.env.RETENTION_LOGIN_HISTORY_DAYS, 365, 30, 3650);

  const retentionDeclinedApplicationsDays =
    overrides?.retentionDeclinedApplicationsDays ??
    parsePositiveIntEnv(process.env.RETENTION_DECLINED_APPLICATIONS_DAYS, 365, 30, 3650);

  return {
    port: overrides?.port ?? Number(process.env.PORT || 3000),
    nodeEnv,
    databasePath,
    storageRoot,
    backupDir,
    adminBootstrapPasscode: (process.env.ADMIN_BOOTSTRAP_PASSCODE || '').trim(),
    sessionSecret,
    mfaEncryptionKey,
    sessionTtlHours: overrides?.sessionTtlHours ?? 12,
    maxUploadBytes: overrides?.maxUploadBytes ?? 25 * 1024 * 1024,
    allowSandboxRecoveryOtp,
    requireExistingDatabase,
    disableAutoBackup,
    quarantineUnscannedUploads,
    retentionLoginHistoryDays,
    retentionDeclinedApplicationsDays,
  };
}
