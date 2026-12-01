import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/server/app.ts';
import { getConfig, type AppConfig } from '../src/server/config.ts';
import { backupDatabaseFile, openDatabase, type AppDb } from '../src/server/db/connection.ts';
import { runMigrationsAndSeed } from '../src/server/db/migrations.ts';
import { hashPassword } from '../src/server/security/crypto.ts';
import {
  hasValidSqliteHeader,
  restoreBackupArchiveAtomically,
  verifyBackupArtifact,
} from '../src/server/services/backupService.ts';

describe('Wave 1 WP-03 Backup & Disaster Recovery (QA-D-001 — 9 Isolated DR Scenarios)', () => {
  let tmpDir: string;
  let db: AppDb;
  let config: AppConfig;
  let app: ReturnType<typeof createApp>;

  let adminToken: string;
  let memberToken: string;
  let convId: number;
  let uploadedAttachmentId: number;
  let uploadedPdfBytes: Buffer;
  let uploadedStoragePath: string;
  let pairedBackupId: number;
  let pairedBackupPath: string;
  let pairedBackupSha: string;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qpstempc-w1-wp03-'));
    config = getConfig({
      databasePath: path.join(tmpDir, 'primary.sqlite'),
      storageRoot: path.join(tmpDir, 'primary_uploads'),
      backupDir: path.join(tmpDir, 'backups'),
    });
    fs.mkdirSync(config.storageRoot, { recursive: true });
    fs.mkdirSync(config.backupDir, { recursive: true });

    db = openDatabase(config.databasePath);
    runMigrationsAndSeed(db);
    app = createApp(db, config);

    const boot = await request(app)
      .post('/api/auth/bootstrap')
      .send({
        fullName: 'DR SysAdmin',
        email: 'dr.admin@qpstempc.org',
        employeeCode: 'EMP-DR01',
        password: 'DrAdminPassword!2026',
      })
      .expect(201);
    adminToken = boot.body.token;

    // Seed verified member and upload a real PDF attachment into STORAGE_ROOT
    const pwHash = hashPassword('DrMemberPass!2026');
    const insM = db
      .prepare(
        `INSERT INTO member_accounts (
          member_code, mobile_number, email, password_hash, full_name,
          membership_number, date_of_birth, branch_or_office, occupation_or_agency,
          account_status, mobile_verified, email_verified
        ) VALUES ('MBR-DR-0001', '+639179001122', 'dr.member@example.org', ?, 'DR Synthetic Member', 'QP-DR-0001', '1990-01-15', 'Lucena Main Office', 'DepEd Quezon', 'verified_member', 1, 1)`
      )
      .run(pwHash);
    const memberId = Number(insM.lastInsertRowid);

    const mLogin = await request(app)
      .post('/api/portal/auth/login')
      .send({ identifier: 'dr.member@example.org', password: 'DrMemberPass!2026' })
      .expect(200);
    memberToken = mLogin.body.token;

    const firstCat = db
      .prepare('SELECT id, default_department_id FROM portal_inquiry_categories LIMIT 1')
      .get() as { id: number; default_department_id: number };
    const insConv = db
      .prepare(
        `INSERT INTO member_conversations (
          conversation_code, member_id, category_id, assigned_department_id,
          subject, status, priority
        ) VALUES ('CONV-DR-0001', ?, ?, ?, 'DR Attachment Recovery Test', 'assigned', 'medium')`
      )
      .run(memberId, firstCat.id, firstCat.default_department_id);
    convId = Number(insConv.lastInsertRowid);

    uploadedPdfBytes = Buffer.from(
      '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /DRTest (QPSTEMPC_WP03_BYTE_EXACT_PAYLOAD) >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n'
    );
    const upRes = await request(app)
      .post(`/api/portal/me/conversations/${convId}/attachments`)
      .set('Authorization', `Bearer ${memberToken}`)
      .field('caption', 'DR Proof Document')
      .attach('file', uploadedPdfBytes, {
        filename: 'dr-proof.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);
    uploadedAttachmentId = upRes.body.attachment.id;

    const attRow = db
      .prepare('SELECT stored_filename FROM member_conversation_attachments WHERE id = ?')
      .get(uploadedAttachmentId) as { stored_filename: string };
    uploadedStoragePath = `portal/${attRow.stored_filename}`;
  });

  afterAll(() => {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('Scenarios 1 & 2: creates paired SQLite + STORAGE_ROOT archive with manifest SHA-256s and verifies uploaded attachments', async () => {
    const createRes = await request(app)
      .post('/api/admin/backups')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(201);

    expect(createRes.body.backup.backup_filename).toMatch(/\.tar\.gz$/);
    expect(createRes.body.manifest.format).toBe('qpstempc-dr-archive');
    expect(createRes.body.manifest.database.entryPath).toBe('database.sqlite');
    expect(createRes.body.manifest.storage.fileCount).toBeGreaterThanOrEqual(1);
    expect(createRes.body.manifest.referencedAttachments.missingFromBackup).toEqual([]);

    const backedUpEntry = createRes.body.manifest.storage.files.find(
      (f: { relativePath: string }) => f.relativePath === uploadedStoragePath
    );
    expect(backedUpEntry).toBeDefined();
    expect(backedUpEntry.size).toBe(uploadedPdfBytes.length);
    expect(backedUpEntry.sha256).toBe(
      crypto.createHash('sha256').update(uploadedPdfBytes).digest('hex')
    );

    pairedBackupId = createRes.body.backup.id;
    pairedBackupPath = path.join(config.backupDir, createRes.body.backup.backup_filename);
    pairedBackupSha = createRes.body.backup.sha256_hash;

    const verifyRes = await request(app)
      .post(`/api/admin/backups/${pairedBackupId}/verify-restore`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(verifyRes.body.passed).toBe(true);
    expect(verifyRes.body.format).toBe('paired_tar_gz');
    expect(verifyRes.body.attachmentsVerified).toBeGreaterThanOrEqual(1);
    expect(verifyRes.body.missingAttachments).toEqual([]);
    expect(verifyRes.body.notes).toContain('integrity_check=ok');
    expect(verifyRes.body.notes).toContain('fk_violations=0');
  });

  it('Scenarios 3 & 4: restores onto a clean isolated host and serves recovered attachments with HTTP 200 and exact byte-for-byte SHA-256 match', async () => {
    const cleanHostDir = path.join(tmpDir, 'clean-host');
    const cleanDbPath = path.join(cleanHostDir, 'restored.sqlite');
    const cleanStorageRoot = path.join(cleanHostDir, 'restored_uploads');
    const cleanBackupDir = path.join(cleanHostDir, 'restored_backups');
    fs.mkdirSync(cleanBackupDir, { recursive: true });

    const restoreResult = restoreBackupArchiveAtomically(pairedBackupPath, {
      targetDbPath: cleanDbPath,
      targetStorageRoot: cleanStorageRoot,
      expectedSha256: pairedBackupSha,
    });
    expect(restoreResult.ok).toBe(true);
    expect(restoreResult.format).toBe('paired_tar_gz');
    expect(restoreResult.restoredFilesCount).toBeGreaterThanOrEqual(1);
    expect(restoreResult.integrityCheck).toBe('ok');
    expect(restoreResult.fkViolations).toBe(0);

    // Boot a completely fresh Express app instance against the restored host DB + restored STORAGE_ROOT
    const cleanDb = openDatabase(cleanDbPath);
    try {
      const cleanConfig = getConfig({
        databasePath: cleanDbPath,
        storageRoot: cleanStorageRoot,
        backupDir: cleanBackupDir,
      });
      const cleanApp = createApp(cleanDb, cleanConfig);

      // Login as member on the clean restored host and download the recovered attachment
      const restoredLogin = await request(cleanApp)
        .post('/api/portal/auth/login')
        .send({ identifier: 'dr.member@example.org', password: 'DrMemberPass!2026' })
        .expect(200);

      const dlRes = await request(cleanApp)
        .get(`/api/portal/me/attachments/${uploadedAttachmentId}`)
        .set('Authorization', `Bearer ${restoredLogin.body.token}`)
        .buffer(true)
        .parse((res, cb) => {
          const chunks: Buffer[] = [];
          res.on('data', (c) => chunks.push(Buffer.isBuffer(c) ? c : Buffer.from(c)));
          res.on('end', () => cb(null, Buffer.concat(chunks)));
        })
        .expect(200);

      const recoveredBuf = dlRes.body as Buffer;
      expect(Buffer.compare(recoveredBuf, uploadedPdfBytes)).toBe(0);
      expect(crypto.createHash('sha256').update(recoveredBuf).digest('hex')).toBe(
        crypto.createHash('sha256').update(uploadedPdfBytes).digest('hex')
      );
    } finally {
      cleanDb.close();
    }
  });

  it('Scenario 5: rejects tampered archive checksum with HTTP 422 on both verify-restore and download', async () => {
    // Clone paired archive to a separate record and tamper 1 byte
    const tamperedName = 'tampered-backup.tar.gz';
    const tamperedPath = path.join(config.backupDir, tamperedName);
    fs.copyFileSync(pairedBackupPath, tamperedPath);
    fs.appendFileSync(tamperedPath, 'X');

    const ins = db
      .prepare(
        `INSERT INTO backup_records (backup_filename, file_size, sha256_hash, status, created_by)
         VALUES (?, ?, ?, 'completed', 1)`
      )
      .run(tamperedName, fs.statSync(tamperedPath).size, pairedBackupSha);
    const tamperedId = Number(ins.lastInsertRowid);

    await request(app)
      .post(`/api/admin/backups/${tamperedId}/verify-restore`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(422);

    await request(app)
      .get(`/api/admin/backups/${tamperedId}/download`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(422);

    const row = db.prepare('SELECT status FROM backup_records WHERE id = ?').get(tamperedId) as {
      status: string;
    };
    expect(row.status).toBe('failed');
  });

  it('Scenario 6: rejects corrupted SQLite header with controlled HTTP 422 (never unhandled 500)', async () => {
    const corruptName = 'corrupt-header-legacy.sqlite';
    const corruptPath = path.join(config.backupDir, corruptName);
    const garbage = Buffer.from('NOT_A_VALID_SQLITE_HEADER_'.repeat(16), 'utf8');
    fs.writeFileSync(corruptPath, garbage);
    const corruptSha = crypto.createHash('sha256').update(garbage).digest('hex');

    expect(hasValidSqliteHeader(corruptPath)).toBe(false);

    const ins = db
      .prepare(
        `INSERT INTO backup_records (backup_filename, file_size, sha256_hash, status, created_by)
         VALUES (?, ?, ?, 'completed', 1)`
      )
      .run(corruptName, garbage.length, corruptSha);
    const corruptId = Number(ins.lastInsertRowid);

    const res = await request(app)
      .post(`/api/admin/backups/${corruptId}/verify-restore`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(422);
    expect(res.body.code).toBe('CORRUPT_SQLITE_HEADER');

    const row = db.prepare('SELECT status, verification_notes FROM backup_records WHERE id = ?').get(corruptId) as {
      status: string;
      verification_notes: string;
    };
    expect(row.status).toBe('failed');
    expect(row.verification_notes.toLowerCase()).toContain('sqlite header');
  });

  it('Scenario 7: detects missing DB-referenced attachments and fails verification with HTTP 422', async () => {
    // Remove the uploaded file from STORAGE_ROOT temporarily, create backup, then restore file
    const liveFilePath = path.join(config.storageRoot, uploadedStoragePath);
    const savedCopy = fs.readFileSync(liveFilePath);
    fs.unlinkSync(liveFilePath);
    try {
      const missingRes = await request(app)
        .post('/api/admin/backups')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(201);
      expect(missingRes.body.manifest.referencedAttachments.missingFromBackup).toContain(
        uploadedStoragePath
      );

      const verifyMissing = await request(app)
        .post(`/api/admin/backups/${missingRes.body.backup.id}/verify-restore`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(422);
      expect(verifyMissing.body.code).toBe('MISSING_ATTACHMENT');
    } finally {
      fs.writeFileSync(liveFilePath, savedCopy);
    }
  });

  it('Scenario 8: rolls back target database and uploads completely when a mid-restore failure occurs', async () => {
    const rollbackHostDir = path.join(tmpDir, 'rollback-host');
    const targetDbPath = path.join(rollbackHostDir, 'existing.sqlite');
    const targetStorageRoot = path.join(rollbackHostDir, 'existing_uploads');
    fs.mkdirSync(targetStorageRoot, { recursive: true });

    // Seed prior state on rollback-host
    const priorDbContent = Buffer.from('PRIOR_HOST_DB_SENTINEL_CONTENT_V1');
    const priorUploadPath = path.join(targetStorageRoot, 'prior-doc.txt');
    const priorUploadContent = Buffer.from('PRIOR_HOST_UPLOAD_SENTINEL_V1');
    fs.writeFileSync(targetDbPath, priorDbContent);
    fs.writeFileSync(priorUploadPath, priorUploadContent);

    expect(() =>
      restoreBackupArchiveAtomically(pairedBackupPath, {
        targetDbPath,
        targetStorageRoot,
        expectedSha256: pairedBackupSha,
        onBeforeStorageSwap: () => {
          throw new Error('SIMULATED_DISK_FULL_MID_SWAP');
        },
      })
    ).toThrow('SIMULATED_DISK_FULL_MID_SWAP');

    // Verify BOTH prior DB and prior storage file were rolled back 100% intact!
    expect(Buffer.compare(fs.readFileSync(targetDbPath), priorDbContent)).toBe(0);
    expect(fs.existsSync(priorUploadPath)).toBe(true);
    expect(Buffer.compare(fs.readFileSync(priorUploadPath), priorUploadContent)).toBe(0);
    expect(fs.existsSync(path.join(targetStorageRoot, uploadedStoragePath))).toBe(false);
  });

  it('Scenario 9: preserves backward compatibility for verifying and downloading legacy single-file .sqlite backups', async () => {
    const legacyName = 'legacy-pre-wave1-backup.sqlite';
    const legacyPath = path.join(config.backupDir, legacyName);
    await backupDatabaseFile(db, legacyPath);
    const legacyBuf = fs.readFileSync(legacyPath);
    const legacySha = crypto.createHash('sha256').update(legacyBuf).digest('hex');

    const ins = db
      .prepare(
        `INSERT INTO backup_records (backup_filename, file_size, sha256_hash, status, created_by)
         VALUES (?, ?, ?, 'completed', 1)`
      )
      .run(legacyName, legacyBuf.length, legacySha);
    const legacyId = Number(ins.lastInsertRowid);

    const verifyLegacy = await request(app)
      .post(`/api/admin/backups/${legacyId}/verify-restore`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(verifyLegacy.body.passed).toBe(true);
    expect(verifyLegacy.body.format).toBe('legacy_sqlite');
    expect(verifyLegacy.body.notes).toContain('integrity_check=ok');
    expect(verifyLegacy.body.notes).toContain('fk_violations=0');

    // Direct service verification also confirms legacy format
    const directVerify = verifyBackupArtifact(legacyPath, legacySha);
    expect(directVerify.passed).toBe(true);
    expect(directVerify.format).toBe('legacy_sqlite');

    const dlLegacy = await request(app)
      .get(`/api/admin/backups/${legacyId}/download`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(String(dlLegacy.headers['content-type'])).toContain('application/octet-stream');
    expect(crypto.createHash('sha256').update(dlLegacy.body).digest('hex')).toBe(legacySha);
  });
});
