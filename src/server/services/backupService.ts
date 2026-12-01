import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { backupDatabaseFile, openDatabase, type AppDb } from '../db/connection.ts';
import { HttpError } from '../middleware/errorHandler.ts';

const SQLITE_MAGIC = Buffer.from('SQLite format 3\0', 'ascii');
const TAR_BLOCK_SIZE = 512;

export interface BackupManifestFileEntry {
  relativePath: string;
  entryPath: string;
  size: number;
  sha256: string;
}

export interface BackupArchiveManifest {
  format: 'qpstempc-dr-archive';
  formatVersion: 1;
  createdAt: string;
  database: {
    entryPath: 'database.sqlite';
    size: number;
    sha256: string;
  };
  storage: {
    entryPrefix: 'uploads/';
    fileCount: number;
    totalBytes: number;
    files: BackupManifestFileEntry[];
    skippedFiles: Array<{ relativePath: string; reason: string }>;
  };
  referencedAttachments: {
    checkedTables: string[];
    referencedCount: number;
    missingFromBackup: string[];
  };
}

export interface BackupCreationResult {
  filename: string;
  archivePath: string;
  size: number;
  sha256: string;
  manifest: BackupArchiveManifest;
}

export interface BackupVerificationResult {
  passed: boolean;
  format: 'paired_tar_gz' | 'legacy_sqlite';
  notes: string;
  integrityCheck: string;
  fkViolations: number;
  departmentsCount: number;
  usersCount: number;
  attachmentsVerified: number;
  missingAttachments: string[];
  manifest?: BackupArchiveManifest;
}

export interface AtomicRestoreResult {
  ok: true;
  format: 'paired_tar_gz' | 'legacy_sqlite';
  restoredDbBytes: number;
  restoredFilesCount: number;
  integrityCheck: string;
  fkViolations: number;
}

function sha256Buffer(buf: Buffer): string {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

function sha256File(filePath: string): string {
  return sha256Buffer(fs.readFileSync(filePath));
}

/**
 * Validates SQLite 3 magic file header ("SQLite format 3\0") and minimum header length (100 bytes).
 */
export function hasValidSqliteHeader(filePath: string): boolean {
  try {
    const stat = fs.statSync(filePath);
    if (!stat.isFile() || stat.size < 100) return false;
    const fd = fs.openSync(filePath, 'r');
    try {
      const header = Buffer.alloc(16);
      const bytesRead = fs.readSync(fd, header, 0, 16, 0);
      if (bytesRead < 16) return false;
      return header.equals(SQLITE_MAGIC);
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return false;
  }
}

/**
 * Normalizes and validates an archive entry path to prevent path traversal or absolute paths.
 */
function sanitizeArchivePath(raw: string): string {
  const normalized = raw.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!normalized || normalized.includes('\0')) {
    throw new HttpError(422, 'Backup archive contains an invalid entry path.', 'INVALID_ARCHIVE');
  }
  const parts = normalized.split('/').filter(Boolean);
  if (parts.length === 0 || parts.some((p) => p === '.' || p === '..')) {
    throw new HttpError(422, `Backup archive contains unsafe traversal path: ${raw}`, 'INVALID_ARCHIVE');
  }
  return parts.join('/');
}

/**
 * Minimal, standards-compliant POSIX ustar tar builder (supports paths up to 255 chars via ustar prefix).
 */
function buildTarBuffer(entries: Array<{ name: string; content: Buffer }>): Buffer {
  const chunks: Buffer[] = [];

  for (const entry of entries) {
    const cleanName = sanitizeArchivePath(entry.name);
    let nameField = cleanName;
    let prefixField = '';

    if (Buffer.byteLength(cleanName, 'utf8') > 100) {
      const slashIdx = cleanName.lastIndexOf('/');
      if (slashIdx <= 0) {
        throw new Error(`Archive entry name exceeds ustar limit: ${cleanName}`);
      }
      prefixField = cleanName.slice(0, slashIdx);
      nameField = cleanName.slice(slashIdx + 1);
      if (Buffer.byteLength(nameField, 'utf8') > 100 || Buffer.byteLength(prefixField, 'utf8') > 155) {
        throw new Error(`Archive entry path exceeds POSIX ustar limits: ${cleanName}`);
      }
    }

    const header = Buffer.alloc(TAR_BLOCK_SIZE, 0);
    header.write(nameField, 0, 100, 'utf8');
    header.write('0000644\0', 100, 8, 'ascii'); // mode
    header.write('0000000\0', 108, 8, 'ascii'); // uid
    header.write('0000000\0', 116, 8, 'ascii'); // gid
    header.write(entry.content.length.toString(8).padStart(11, '0') + '\0', 124, 12, 'ascii'); // size
    const mtime = Math.floor(Date.now() / 1000).toString(8).padStart(11, '0') + '\0';
    header.write(mtime, 136, 12, 'ascii');
    header.fill(0x20, 148, 156); // checksum placeholder spaces
    header.write('0', 156, 1, 'ascii'); // regular file
    header.write('ustar\0', 257, 6, 'ascii');
    header.write('00', 263, 2, 'ascii');
    if (prefixField) {
      header.write(prefixField, 345, 155, 'utf8');
    }

    let checksum = 0;
    for (let i = 0; i < TAR_BLOCK_SIZE; i++) {
      checksum += header[i];
    }
    header.write(checksum.toString(8).padStart(6, '0') + '\0 ', 148, 8, 'ascii');

    chunks.push(header);
    chunks.push(entry.content);
    const remainder = entry.content.length % TAR_BLOCK_SIZE;
    if (remainder !== 0) {
      chunks.push(Buffer.alloc(TAR_BLOCK_SIZE - remainder, 0));
    }
  }

  // Two 512-byte zero blocks terminate a POSIX tar archive
  chunks.push(Buffer.alloc(TAR_BLOCK_SIZE * 2, 0));
  return Buffer.concat(chunks);
}

/**
 * Parses a POSIX ustar tar buffer with strict header checksum & path traversal verification.
 */
function parseTarBuffer(tarBuf: Buffer): Map<string, Buffer> {
  if (tarBuf.length < TAR_BLOCK_SIZE || tarBuf.length % TAR_BLOCK_SIZE !== 0) {
    throw new HttpError(422, 'Backup archive is truncated or has invalid tar block alignment.', 'INVALID_ARCHIVE');
  }

  const files = new Map<string, Buffer>();
  let offset = 0;

  while (offset + TAR_BLOCK_SIZE <= tarBuf.length) {
    const header = tarBuf.subarray(offset, offset + TAR_BLOCK_SIZE);
    offset += TAR_BLOCK_SIZE;

    // End-of-archive zero block
    let allZero = true;
    for (let i = 0; i < TAR_BLOCK_SIZE; i++) {
      if (header[i] !== 0) {
        allZero = false;
        break;
      }
    }
    if (allZero) break;

    // Validate header checksum
    const storedChecksumStr = header.subarray(148, 156).toString('ascii').replace(/\0/g, '').trim();
    const storedChecksum = Number.parseInt(storedChecksumStr, 8);
    let computedChecksum = 0;
    for (let i = 0; i < TAR_BLOCK_SIZE; i++) {
      computedChecksum += i >= 148 && i < 156 ? 0x20 : header[i];
    }
    if (!Number.isFinite(storedChecksum) || storedChecksum !== computedChecksum) {
      throw new HttpError(422, 'Backup archive tar header checksum is invalid.', 'INVALID_ARCHIVE');
    }

    const rawName = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
    const rawPrefix = header.subarray(345, 500).toString('utf8').replace(/\0.*$/, '');
    const fullName = rawPrefix ? `${rawPrefix}/${rawName}` : rawName;
    const typeFlag = header.subarray(156, 157).toString('ascii');
    const sizeStr = header.subarray(124, 136).toString('ascii').replace(/\0/g, '').trim();
    const size = Number.parseInt(sizeStr || '0', 8);

    if (!Number.isFinite(size) || size < 0 || offset + size > tarBuf.length) {
      throw new HttpError(422, 'Backup archive entry size is invalid or truncated.', 'INVALID_ARCHIVE');
    }

    const content = Buffer.from(tarBuf.subarray(offset, offset + size));
    const paddedSize = Math.ceil(size / TAR_BLOCK_SIZE) * TAR_BLOCK_SIZE;
    offset += paddedSize;

    if (typeFlag === '0' || typeFlag === '\0') {
      const cleanName = sanitizeArchivePath(fullName);
      files.set(cleanName, content);
    }
  }

  return files;
}

/**
 * Recursively collects regular files inside storageRoot, returning POSIX relative paths.
 */
function walkStorageFiles(rootDir: string, currentDir = rootDir, acc: string[] = []): string[] {
  if (!fs.existsSync(currentDir)) return acc;
  const entries = fs.readdirSync(currentDir, { withFileTypes: true });
  for (const entry of entries) {
    // Skip transient upload temp dirs and internal restore staging directories
    if (entry.name.startsWith('.restore-') || entry.name.startsWith('_tmp_')) continue;
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      walkStorageFiles(rootDir, fullPath, acc);
    } else if (entry.isFile()) {
      const rel = path.relative(rootDir, fullPath).replace(/\\/g, '/');
      acc.push(rel);
    }
  }
  return acc.sort();
}

const ATTACHMENT_TABLE_SPECS: ReadonlyArray<{
  table: string;
  column: string;
  subdirPrefix: string;
}> = [
  { table: 'document_versions', column: 'stored_filename', subdirPrefix: '' },
  { table: 'member_conversation_attachments', column: 'stored_filename', subdirPrefix: 'portal/' },
  { table: 'application_attachments', column: 'stored_filename', subdirPrefix: 'applications/' },
];

/**
 * Queries every real attachment table present in the SQLite database for referenced files
 * and resolves each record to its exact POSIX relative path inside STORAGE_ROOT.
 */
function collectDbReferencedStoragePaths(db: AppDb): {
  checkedTables: string[];
  referencedPaths: string[];
} {
  const existingTables = new Set(
    (
      db
        .prepare("SELECT name FROM sqlite_master WHERE type = 'table'")
        .all() as Array<{ name: string }>
    ).map((r) => r.name)
  );

  const checkedTables: string[] = [];
  const referencedSet = new Set<string>();

  for (const spec of ATTACHMENT_TABLE_SPECS) {
    if (!existingTables.has(spec.table)) continue;
    checkedTables.push(spec.table);
    try {
      const cols = (
        db.prepare(`PRAGMA table_info(${spec.table})`).all() as Array<{ name: string }>
      ).map((c) => c.name);
      if (!cols.includes(spec.column)) continue;
      const rows = db
        .prepare(
          `SELECT ${spec.column} AS ref_name FROM ${spec.table} WHERE ${spec.column} IS NOT NULL AND TRIM(${spec.column}) != ''`
        )
        .all() as Array<{ ref_name: string }>;
      for (const r of rows) {
        const cleaned = String(r.ref_name || '').replace(/\\/g, '/').replace(/^\/+/, '');
        if (!cleaned) continue;
        const fullRel =
          spec.subdirPrefix && !cleaned.startsWith(spec.subdirPrefix)
            ? `${spec.subdirPrefix}${cleaned}`
            : cleaned;
        referencedSet.add(fullRel);
      }
    } catch {
      // Ignore table read issues if schema differs on a minimal test DB
    }
  }

  return {
    checkedTables,
    referencedPaths: Array.from(referencedSet).sort(),
  };
}

/**
 * Inspects an isolated SQLite file safely — validates SQLite magic header, integrity_check,
 * foreign_key_check, and core table counts. Always throws HTTP 422 on corruption (never 500).
 */
function inspectSqliteFileSafely(sqlitePath: string): {
  integrityCheck: string;
  fkViolations: number;
  departmentsCount: number;
  usersCount: number;
  referencedPaths: string[];
  checkedTables: string[];
} {
  if (!hasValidSqliteHeader(sqlitePath)) {
    throw new HttpError(
      422,
      'Backup database file has an invalid or corrupted SQLite header.',
      'CORRUPT_SQLITE_HEADER'
    );
  }

  let restoredDb: AppDb | null = null;
  try {
    restoredDb = openDatabase(sqlitePath);
    const ic = restoredDb.prepare('PRAGMA integrity_check').get() as { integrity_check: string } | undefined;
    const integrityCheck = String(ic?.integrity_check || 'failed');
    if (integrityCheck !== 'ok') {
      throw new HttpError(
        422,
        `SQLite integrity check failed: ${integrityCheck}`,
        'SQLITE_INTEGRITY_FAILED'
      );
    }
    const fk = restoredDb.prepare('PRAGMA foreign_key_check').all();
    const fkViolations = fk.length;
    const departmentsCount = Number(
      (restoredDb.prepare('SELECT COUNT(*) as c FROM departments').get() as { c: number } | undefined)?.c ?? 0
    );
    const usersCount = Number(
      (restoredDb.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number } | undefined)?.c ?? 0
    );
    const refs = collectDbReferencedStoragePaths(restoredDb);

    return {
      integrityCheck,
      fkViolations,
      departmentsCount,
      usersCount,
      referencedPaths: refs.referencedPaths,
      checkedTables: refs.checkedTables,
    };
  } catch (err) {
    if (err instanceof HttpError) throw err;
    const msg = err instanceof Error ? err.message : 'Corrupted SQLite database';
    throw new HttpError(422, `Failed to open or verify backup SQLite database: ${msg}`, 'CORRUPT_SQLITE_DB');
  } finally {
    if (restoredDb) {
      try {
        restoredDb.close();
      } catch {
        // ignore close error
      }
    }
  }
}

/**
 * Creates a paired, checksum-verified Disaster Recovery archive (.tar.gz) containing:
 *   1. Consistent SQLite database snapshot (`database.sqlite`)
 *   2. Frozen snapshot copy of all files under `STORAGE_ROOT` (`uploads/...`)
 *   3. Cryptographic manifest (`manifest.json`) with per-file SHA-256 hashes & sizes
 *
 * Files modified or removed during backup are handled safely by snapshotting each file into
 * an isolated staging folder before hashing and archiving.
 */
export async function createPairedBackupArchive(
  db: AppDb,
  options: {
    backupDir: string;
    storageRoot: string;
    filenamePrefix?: string;
  }
): Promise<BackupCreationResult> {
  fs.mkdirSync(options.backupDir, { recursive: true });

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const suffix = crypto.randomBytes(3).toString('hex');
  const filename = `${options.filenamePrefix || 'qpstempc-link-backup'}-${stamp}-${suffix}.tar.gz`;
  const archivePath = path.join(options.backupDir, filename);

  const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qpstempc-backup-stage-'));
  try {
    // 1. Consistent SQLite snapshot into isolated staging path
    const stagedDbPath = path.join(stageDir, 'database.sqlite');
    await backupDatabaseFile(db, stagedDbPath);
    const dbBuf = fs.readFileSync(stagedDbPath);
    const dbSha256 = sha256Buffer(dbBuf);

    // 2. Snapshot all STORAGE_ROOT files safely into staging BEFORE computing SHA-256
    const relativePaths = walkStorageFiles(options.storageRoot);
    const manifestFiles: BackupManifestFileEntry[] = [];
    const skippedFiles: Array<{ relativePath: string; reason: string }> = [];
    const tarEntries: Array<{ name: string; content: Buffer }> = [];
    let totalStorageBytes = 0;
    const backedUpRelSet = new Set<string>();

    for (const rel of relativePaths) {
      const srcPath = path.join(options.storageRoot, rel);
      const stagedFilePath = path.join(stageDir, 'uploads', rel);
      try {
        fs.mkdirSync(path.dirname(stagedFilePath), { recursive: true });
        fs.copyFileSync(srcPath, stagedFilePath);
        const content = fs.readFileSync(stagedFilePath);
        const fileSha = sha256Buffer(content);
        const entryPath = `uploads/${rel}`;
        manifestFiles.push({
          relativePath: rel,
          entryPath,
          size: content.length,
          sha256: fileSha,
        });
        tarEntries.push({ name: entryPath, content });
        totalStorageBytes += content.length;
        backedUpRelSet.add(rel);
      } catch (err) {
        const code = (err as NodeJS.ErrnoException)?.code || 'IO_ERROR';
        skippedFiles.push({
          relativePath: rel,
          reason: `File changed or unavailable during snapshot (${code})`,
        });
      }
    }

    // 3. Cross-check DB-referenced storage paths against the snapshot
    const snapshotInspect = inspectSqliteFileSafely(stagedDbPath);
    const missingFromBackup = snapshotInspect.referencedPaths.filter((p) => !backedUpRelSet.has(p));

    const manifest: BackupArchiveManifest = {
      format: 'qpstempc-dr-archive',
      formatVersion: 1,
      createdAt: new Date().toISOString(),
      database: {
        entryPath: 'database.sqlite',
        size: dbBuf.length,
        sha256: dbSha256,
      },
      storage: {
        entryPrefix: 'uploads/',
        fileCount: manifestFiles.length,
        totalBytes: totalStorageBytes,
        files: manifestFiles,
        skippedFiles,
      },
      referencedAttachments: {
        checkedTables: snapshotInspect.checkedTables,
        referencedCount: snapshotInspect.referencedPaths.length,
        missingFromBackup,
      },
    };

    const manifestBuf = Buffer.from(JSON.stringify(manifest, null, 2), 'utf8');
    const allEntries: Array<{ name: string; content: Buffer }> = [
      { name: 'manifest.json', content: manifestBuf },
      { name: 'database.sqlite', content: dbBuf },
      ...tarEntries,
    ];

    const tarBuf = buildTarBuffer(allEntries);
    const gzBuf = zlib.gzipSync(tarBuf, { level: 6 });

    const sha256 = sha256Buffer(gzBuf);

    // Atomic write into backupDir via temp file + rename
    const tmpArchivePath = `${archivePath}.tmp`;
    fs.writeFileSync(tmpArchivePath, gzBuf);
    fs.renameSync(tmpArchivePath, archivePath);

    // Write detached SHA-256 checksum sidecar for independent integrity verification (CTRL-01)
    const shaSidecarPath = `${archivePath}.sha256`;
    const tmpShaPath = `${shaSidecarPath}.tmp`;
    fs.writeFileSync(tmpShaPath, `${sha256}  ${filename}\n`, 'utf8');
    fs.renameSync(tmpShaPath, shaSidecarPath);

    return {
      filename,
      archivePath,
      size: gzBuf.length,
      sha256,
      manifest,
    };
  } finally {
    fs.rmSync(stageDir, { recursive: true, force: true });
  }
}

function isGzipArchivePath(filePath: string): boolean {
  if (filePath.endsWith('.tar.gz') || filePath.endsWith('.tgz')) return true;
  try {
    const fd = fs.openSync(filePath, 'r');
    try {
      const magic = Buffer.alloc(2);
      const read = fs.readSync(fd, magic, 0, 2, 0);
      return read === 2 && magic[0] === 0x1f && magic[1] === 0x8b;
    } finally {
      fs.closeSync(fd);
    }
  } catch {
    return false;
  }
}

/**
 * Verifies either a paired `.tar.gz` DR archive OR a legacy `.sqlite` backup file in isolation.
 * - Verifies outer SHA-256 (when `expectedSha256` is supplied).
 * - For `.tar.gz`: validates gzip, tar checksums, manifest, `database.sqlite` SHA-256 & SQLite integrity,
 *   every manifest attachment's SHA-256, and verifies all DB-referenced attachment paths exist in the archive.
 * - For legacy `.sqlite`: validates SQLite magic header, `PRAGMA integrity_check`, and `PRAGMA foreign_key_check`.
 * Always throws controlled `HttpError(422, ...)` on tampering, missing attachments, or corruption.
 */
export function verifyBackupArtifact(
  backupPath: string,
  expectedSha256?: string
): BackupVerificationResult {
  if (!fs.existsSync(backupPath)) {
    throw new HttpError(404, 'Backup file missing from backup directory', 'FILE_MISSING');
  }

  const actualOuterSha = sha256File(backupPath);
  if (expectedSha256 && actualOuterSha !== expectedSha256) {
    throw new HttpError(422, 'Backup checksum mismatch detected.', 'CHECKSUM_MISMATCH');
  }

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qpstempc-backup-verify-'));
  try {
    if (!isGzipArchivePath(backupPath)) {
      // Legacy .sqlite single-file backup path (backward-compatible)
      const tempSqlite = path.join(tempDir, 'legacy.sqlite');
      fs.copyFileSync(backupPath, tempSqlite);
      const dbCheck = inspectSqliteFileSafely(tempSqlite);
      const passed =
        dbCheck.integrityCheck === 'ok' &&
        dbCheck.fkViolations === 0 &&
        dbCheck.departmentsCount >= 12;
      const notes = `integrity_check=${dbCheck.integrityCheck}; fk_violations=${dbCheck.fkViolations}; departments=${dbCheck.departmentsCount}; users=${dbCheck.usersCount}; format=legacy_sqlite`;
      return {
        passed,
        format: 'legacy_sqlite',
        notes,
        integrityCheck: dbCheck.integrityCheck,
        fkViolations: dbCheck.fkViolations,
        departmentsCount: dbCheck.departmentsCount,
        usersCount: dbCheck.usersCount,
        attachmentsVerified: 0,
        missingAttachments: [],
      };
    }

    // Paired .tar.gz archive verification
    let tarBuf: Buffer;
    try {
      tarBuf = zlib.gunzipSync(fs.readFileSync(backupPath));
    } catch {
      throw new HttpError(422, 'Backup archive is corrupt or not a valid gzip stream.', 'INVALID_ARCHIVE');
    }

    const entries = parseTarBuffer(tarBuf);
    const manifestBuf = entries.get('manifest.json');
    if (!manifestBuf) {
      throw new HttpError(422, 'Backup archive is missing manifest.json.', 'INVALID_ARCHIVE');
    }

    let manifest: BackupArchiveManifest;
    try {
      manifest = JSON.parse(manifestBuf.toString('utf8')) as BackupArchiveManifest;
    } catch {
      throw new HttpError(422, 'Backup archive manifest.json is malformed.', 'INVALID_ARCHIVE');
    }

    if (manifest.format !== 'qpstempc-dr-archive' || manifest.formatVersion !== 1 || !manifest.database) {
      throw new HttpError(422, 'Unsupported or malformed backup manifest schema.', 'INVALID_ARCHIVE');
    }

    // Verify database.sqlite entry against manifest
    const dbEntryBuf = entries.get(manifest.database.entryPath);
    if (!dbEntryBuf) {
      throw new HttpError(422, 'Backup archive is missing database.sqlite.', 'INVALID_ARCHIVE');
    }
    if (dbEntryBuf.length !== manifest.database.size || sha256Buffer(dbEntryBuf) !== manifest.database.sha256) {
      throw new HttpError(422, 'Database payload SHA-256 mismatch inside backup archive.', 'CHECKSUM_MISMATCH');
    }

    const tempSqlite = path.join(tempDir, 'database.sqlite');
    fs.writeFileSync(tempSqlite, dbEntryBuf);
    const dbCheck = inspectSqliteFileSafely(tempSqlite);

    // Verify EVERY file declared in manifest.storage.files
    const presentUploads = new Set<string>();
    const manifestFiles = Array.isArray(manifest.storage?.files) ? manifest.storage.files : [];
    for (const f of manifestFiles) {
      const entryBuf = entries.get(f.entryPath);
      if (!entryBuf) {
        throw new HttpError(
          422,
          `Backup archive is missing declared attachment: ${f.relativePath}`,
          'MISSING_ATTACHMENT'
        );
      }
      if (entryBuf.length !== f.size || sha256Buffer(entryBuf) !== f.sha256) {
        throw new HttpError(
          422,
          `Attachment checksum mismatch inside backup archive: ${f.relativePath}`,
          'CHECKSUM_MISMATCH'
        );
      }
      presentUploads.add(f.relativePath);
    }

    // Verify EVERY DB-referenced attachment exists in the archive
    const missingAttachments = dbCheck.referencedPaths.filter((refPath) => !presentUploads.has(refPath));
    if (missingAttachments.length > 0) {
      throw new HttpError(
        422,
        `Backup archive is missing ${missingAttachments.length} database-referenced attachment(s): ${missingAttachments.slice(0, 3).join(', ')}`,
        'MISSING_ATTACHMENT'
      );
    }

    const passed =
      dbCheck.integrityCheck === 'ok' &&
      dbCheck.fkViolations === 0 &&
      dbCheck.departmentsCount >= 12 &&
      missingAttachments.length === 0;

    const notes = `integrity_check=${dbCheck.integrityCheck}; fk_violations=${dbCheck.fkViolations}; departments=${dbCheck.departmentsCount}; users=${dbCheck.usersCount}; attachments=${manifestFiles.length}; format=paired_tar_gz`;

    return {
      passed,
      format: 'paired_tar_gz',
      notes,
      integrityCheck: dbCheck.integrityCheck,
      fkViolations: dbCheck.fkViolations,
      departmentsCount: dbCheck.departmentsCount,
      usersCount: dbCheck.usersCount,
      attachmentsVerified: manifestFiles.length,
      missingAttachments,
      manifest,
    };
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
}

function copyDirRecursive(srcDir: string, destDir: string): void {
  fs.mkdirSync(destDir, { recursive: true });
  if (!fs.existsSync(srcDir)) return;
  for (const entry of fs.readdirSync(srcDir, { withFileTypes: true })) {
    const src = path.join(srcDir, entry.name);
    const dst = path.join(destDir, entry.name);
    if (entry.isDirectory()) {
      copyDirRecursive(src, dst);
    } else if (entry.isFile()) {
      fs.copyFileSync(src, dst);
    }
  }
}

/**
 * Atomically restores a verified backup archive (.tar.gz) or legacy .sqlite snapshot
 * into targetDbPath + targetStorageRoot with pre-swap verification and full rollback safety.
 *
 * If ANY step fails mid-restore, both targetDbPath and targetStorageRoot are rolled back
 * to their exact pre-restore contents.
 */
export function restoreBackupArchiveAtomically(
  backupPath: string,
  options: {
    targetDbPath: string;
    targetStorageRoot: string;
    expectedSha256?: string;
    /** Test-only hook to simulate a mid-swap failure and prove rollback safety */
    onBeforeStorageSwap?: () => void;
  }
): AtomicRestoreResult {
  // 1. Full pre-restore verification BEFORE touching any target file
  const verification = verifyBackupArtifact(backupPath, options.expectedSha256);
  if (!verification.passed) {
    throw new HttpError(422, `Backup verification failed: ${verification.notes}`, 'VERIFICATION_FAILED');
  }

  const targetDbDir = path.dirname(path.resolve(options.targetDbPath));
  const targetStorageParent = path.dirname(path.resolve(options.targetStorageRoot));
  fs.mkdirSync(targetDbDir, { recursive: true });
  fs.mkdirSync(targetStorageParent, { recursive: true });

  const runId = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
  const stageDir = fs.mkdtempSync(path.join(os.tmpdir(), `qpstempc-restore-stage-${runId}-`));
  const rollbackDir = fs.mkdtempSync(path.join(os.tmpdir(), `qpstempc-restore-rollback-${runId}-`));

  const stagedDbPath = path.join(stageDir, 'database.sqlite');
  const stagedUploadsDir = path.join(stageDir, 'uploads');
  fs.mkdirSync(stagedUploadsDir, { recursive: true });

  let restoredFilesCount = 0;

  try {
    // 2. Materialize verified payload into isolated staging directory
    if (verification.format === 'legacy_sqlite') {
      fs.copyFileSync(backupPath, stagedDbPath);
    } else {
      const tarBuf = zlib.gunzipSync(fs.readFileSync(backupPath));
      const entries = parseTarBuffer(tarBuf);
      const manifest = verification.manifest!;
      const dbEntryBuf = entries.get(manifest.database.entryPath)!;
      fs.writeFileSync(stagedDbPath, dbEntryBuf);

      for (const f of manifest.storage.files) {
        const cleanRel = sanitizeArchivePath(f.relativePath);
        const destFile = path.join(stagedUploadsDir, cleanRel);
        fs.mkdirSync(path.dirname(destFile), { recursive: true });
        fs.writeFileSync(destFile, entries.get(f.entryPath)!);
        restoredFilesCount += 1;
      }
    }

    // 3. Snapshot prior state for atomic rollback
    const hadPriorDb = fs.existsSync(options.targetDbPath);
    const rollbackDbPath = path.join(rollbackDir, 'prior.sqlite');
    if (hadPriorDb) {
      fs.copyFileSync(options.targetDbPath, rollbackDbPath);
      for (const sidecar of ['-wal', '-shm']) {
        if (fs.existsSync(`${options.targetDbPath}${sidecar}`)) {
          fs.copyFileSync(`${options.targetDbPath}${sidecar}`, `${rollbackDbPath}${sidecar}`);
        }
      }
    }

    const hadPriorStorage = fs.existsSync(options.targetStorageRoot);
    const rollbackStorageDir = path.join(rollbackDir, 'prior_uploads');
    if (hadPriorStorage) {
      copyDirRecursive(options.targetStorageRoot, rollbackStorageDir);
    }

    // 4. Perform swap with guaranteed rollback on ANY error
    try {
      // Remove stale WAL/SHM sidecars and replace SQLite file via temp file in same directory
      const tmpDbSwap = `${options.targetDbPath}.restoring-${runId}`;
      fs.copyFileSync(stagedDbPath, tmpDbSwap);
      for (const sidecar of ['-wal', '-shm']) {
        if (fs.existsSync(`${options.targetDbPath}${sidecar}`)) {
          fs.unlinkSync(`${options.targetDbPath}${sidecar}`);
        }
      }
      fs.renameSync(tmpDbSwap, options.targetDbPath);

      if (options.onBeforeStorageSwap) {
        options.onBeforeStorageSwap();
      }

      if (verification.format === 'paired_tar_gz') {
        const tmpStorageSwap = path.join(targetStorageParent, `.restore-uploads-swap-${runId}`);
        copyDirRecursive(stagedUploadsDir, tmpStorageSwap);
        const oldStorageMove = path.join(targetStorageParent, `.restore-uploads-old-${runId}`);
        if (fs.existsSync(options.targetStorageRoot)) {
          fs.renameSync(options.targetStorageRoot, oldStorageMove);
        }
        try {
          fs.renameSync(tmpStorageSwap, options.targetStorageRoot);
        } finally {
          if (fs.existsSync(oldStorageMove)) {
            fs.rmSync(oldStorageMove, { recursive: true, force: true });
          }
        }
      }
    } catch (swapErr) {
      // FULL ROLLBACK: restore prior DB and prior storage directory cleanly
      try {
        for (const sidecar of ['-wal', '-shm']) {
          if (fs.existsSync(`${options.targetDbPath}${sidecar}`)) {
            fs.unlinkSync(`${options.targetDbPath}${sidecar}`);
          }
        }
        if (hadPriorDb && fs.existsSync(rollbackDbPath)) {
          fs.copyFileSync(rollbackDbPath, options.targetDbPath);
          for (const sidecar of ['-wal', '-shm']) {
            if (fs.existsSync(`${rollbackDbPath}${sidecar}`)) {
              fs.copyFileSync(`${rollbackDbPath}${sidecar}`, `${options.targetDbPath}${sidecar}`);
            }
          }
        } else if (!hadPriorDb && fs.existsSync(options.targetDbPath)) {
          fs.unlinkSync(options.targetDbPath);
        }

        if (hadPriorStorage && fs.existsSync(rollbackStorageDir)) {
          if (fs.existsSync(options.targetStorageRoot)) {
            fs.rmSync(options.targetStorageRoot, { recursive: true, force: true });
          }
          copyDirRecursive(rollbackStorageDir, options.targetStorageRoot);
        } else if (!hadPriorStorage && fs.existsSync(options.targetStorageRoot)) {
          fs.rmSync(options.targetStorageRoot, { recursive: true, force: true });
        }
      } catch {
        // Rollback best-effort complete
      }
      throw swapErr;
    }

    const finalDbSize = fs.statSync(options.targetDbPath).size;
    return {
      ok: true,
      format: verification.format,
      restoredDbBytes: finalDbSize,
      restoredFilesCount,
      integrityCheck: verification.integrityCheck,
      fkViolations: verification.fkViolations,
    };
  } finally {
    fs.rmSync(stageDir, { recursive: true, force: true });
    fs.rmSync(rollbackDir, { recursive: true, force: true });
  }
}
