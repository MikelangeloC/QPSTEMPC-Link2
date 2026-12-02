import fs from 'node:fs';
import { DatabaseSync, backup } from 'node:sqlite';

export type AppDb = DatabaseSync;

export function openDatabase(dbPath: string, options?: { requireExisting?: boolean }): AppDb {
  if (options?.requireExisting && dbPath !== ':memory:' && !fs.existsSync(dbPath)) {
    throw new Error(
      `FATAL: Database file does not exist at "${dbPath}" while REQUIRE_EXISTING_DATABASE is enabled. Refusing to initialize an empty replacement database.`
    );
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');
  db.exec('PRAGMA synchronous = NORMAL;');
  db.exec('PRAGMA cache_size = -64000;');
  db.exec('PRAGMA temp_store = MEMORY;');
  db.exec('PRAGMA busy_timeout = 5000;');

  const integrityRows = db.prepare('PRAGMA integrity_check').all() as Array<{ integrity_check: string }>;
  if (integrityRows.length !== 1 || integrityRows[0]?.integrity_check !== 'ok') {
    throw new Error(`FATAL: SQLite integrity_check failed for "${dbPath}".`);
  }
  const foreignKeyViolations = db.prepare('PRAGMA foreign_key_check').all();
  if (foreignKeyViolations.length > 0) {
    throw new Error(
      `FATAL: SQLite foreign_key_check found ${foreignKeyViolations.length} violation(s) in "${dbPath}".`
    );
  }
  return db;
}

export function withTransaction<T>(db: AppDb, fn: () => T): T {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    db.exec('ROLLBACK;');
    throw err;
  }
}

export function checkpointDatabase(db: AppDb, mode: 'PASSIVE' | 'TRUNCATE' = 'PASSIVE'): void {
  try {
    db.exec(`PRAGMA wal_checkpoint(${mode});`);
  } catch {
    // Non-fatal if another reader temporarily holds a lock during checkpoint
  }
}

export interface DatabaseReadiness {
  ready: boolean;
  integrityCheck: string;
  foreignKeyViolations: number;
  schemaVersion: number | null;
  error?: string;
}

export function validateDatabaseReadiness(db: AppDb): DatabaseReadiness {
  try {
    const integrityRows = db.prepare('PRAGMA integrity_check').all() as Array<{ integrity_check: string }>;
    const integrityCheck = integrityRows.length === 1 ? integrityRows[0]?.integrity_check : 'failed';
    const foreignKeyViolations = db.prepare('PRAGMA foreign_key_check').all().length;
    let schemaVersion: number | null = null;
    try {
      const row = db.prepare('SELECT MAX(version) AS version FROM schema_migrations').get() as
        | { version: number | null }
        | undefined;
      schemaVersion = row?.version ?? null;
    } catch {
      schemaVersion = null;
    }
    return {
      ready: integrityCheck === 'ok' && foreignKeyViolations === 0,
      integrityCheck,
      foreignKeyViolations,
      schemaVersion,
    };
  } catch (err) {
    return {
      ready: false,
      integrityCheck: 'failed',
      foreignKeyViolations: -1,
      schemaVersion: null,
      error: err instanceof Error ? err.message : 'Unknown database readiness failure',
    };
  }
}

export async function backupDatabaseFile(db: AppDb, destinationPath: string): Promise<void> {
  checkpointDatabase(db, 'PASSIVE');
  await backup(db, destinationPath);
}
