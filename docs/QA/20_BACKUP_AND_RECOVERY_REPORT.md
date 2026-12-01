# QPSTEMPC LINK — STAGE D: BACKUP & DISASTER RECOVERY AUDIT REPORT

**Audit Stage:** Stage D — Operational Readiness Audit (Phase 18: Backup & Disaster Recovery)  
**Canonical Baseline Commit:** `920c118c06c3b51566e9602b92cc2ad147f32303` (`main`)  
**Source Tree SHA-256:** `ac4278f7d5cff69af01552ebdee9a91f6f505b265b7fbede805839e5ab6dbcbf`  
**Audit Mode:** Strictly Read-Only (Isolated Temporary SQLite DB, Uploads & Backup Directories)  
**Test Cases Covered:** `TC-DR-001`, `TC-DR-002`, `TC-DR-003`  
**Execution Evidence:** `/tmp/qpstempc-qa-stage-d/evidence-d3-dr-dep-priv.json`  
**Date:** 2026-11-28

---

## 1. EXECUTIVE SUMMARY

| Test ID | Scope | Verdict | Primary Result / Defect |
|---|---|---|---|
| `TC-DR-001` | Manual SQLite backup, SHA-256 checksum, `verify-restore`, cold restore & RTO measurement | **PASS** | Backup created in `17.94 ms` (`1.23 MB`), verified in `39.25 ms`, cold-restored onto clean directory in **`6.96 ms` RTO** with `integrity_check = ok`, `fk_violations = 0`, 100% sentinel restoration, and working login (`200`). |
| `TC-DR-002` | Corrupted backup detection & uploaded-file backup completeness | **FAIL** | **`QA-D-001` (High — P0 Blocker):** (1) Backups capture **ONLY the SQLite database**, omitting `STORAGE_ROOT` uploaded documents/attachments/CMS media (restored document download returned **`404 FILE_MISSING`** on clean host); (2) Corrupted SQLite header with matching checksum crashed `verify-restore` with unhandled **`500 INTERNAL_ERROR`** instead of `422`. |
| `TC-DR-003` | Automated backup retention pruning & orphaned `-wal`/`-shm` sidecar cleanup | **PASS** | Retention policy (`auto_backup_retention_count = 3`) created new auto backup, pruned 2 oldest auto backups + their `-wal`/`-shm` sidecars (`orphanSidecarsRemaining: []`), and preserved manual backups untouched. |

---

## 2. DETAILED EXECUTION RESULTS

### 2.1 `TC-DR-001` — Backup Creation, Verification & Cold Restoration (`PASS`)
- **Pre-Backup Sentinel Seed:**
  - Task `DR-SENTINEL-TASK-9991` (`POST /api/tasks`)
  - Member account `DR Sentinel Member` + Conversation `DR-SENTINEL-CONV-8882` (`POST /api/portal/me/conversations`)
  - Uploaded Document `DR-SENTINEL-DOC-7773` (`POST /api/documents` with valid PDF in `STORAGE_ROOT`)
- **Live Execution Metrics (`evidence-d3-dr-dep-priv.json`):**
  1. `POST /api/admin/backups` → **`HTTP 201`** in **`17.94 ms`** (`backupSizeBytes: 1,228,800`, SHA-256 matched disk bytes `sha256Matches: true`).
  2. `POST /api/admin/backups/:id/verify-restore` → **`HTTP 200`** in **`39.25 ms`** (`verifyRestorePassed: true`, notes: `"integrity_check=ok; fk_violations=0; departments=12; users=1"`, `leakedVerifySidecars: []`).
  3. **Cold Restoration Drill:** Copied the backup `.sqlite` file into a brand-new isolated directory, booted a fresh Express instance, verified `PRAGMA integrity_check = ok`, `PRAGMA foreign_key_check = 0`, confirmed all 3 SQLite sentinel rows existed (`task: true`, `conversation: true`, `documentRow: true`), and verified live staff login returned `HTTP 200`.
  4. **Measured Cold-Restore RTO (DB-Only):** **`6.96 ms`** (for a `1.23 MB` database; scales linearly with disk copy speed on larger databases).

### 2.2 `TC-DR-002` — Corrupted Backup Detection & Attachment Backup Completeness (`FAIL` — `QA-D-001`)
1. **Tampered Backup Checksum Detection (Working):**
   - Mutated bytes inside the backed-up `.sqlite` file without updating `backup_runs.sha256`.
   - `POST /api/admin/backups/:id/verify-restore` → **`HTTP 422`** (`code: "CHECKSUM_MISMATCH"`).
   - `GET /api/admin/backups/:id/download` → **`HTTP 422`** (blocked corrupted download).
2. **Corrupted SQLite Header With Matching Checksum (Confirmed Defect — `QA-D-001`):**
   - Wrote non-SQLite garbage bytes to a backup file and updated `backup_runs.sha256` to match (simulating corrupt snapshot capture or pre-checksum corruption).
   - `POST /api/admin/backups/:id/verify-restore` (`src/server/routes/admin.ts:553`) threw an unhandled `ERR_SQLITE_ERROR: file is not a database` from `openDatabase()` and returned **`HTTP 500 INTERNAL_ERROR`** instead of recording `verify_status = 'failed'` and returning a controlled `422` validation response.
3. **CRITICAL DISASTER RECOVERY GAP — Uploaded File Attachments Omitted From Backups (`QA-D-001`):**
   - Inspected `backupDatabaseFile()` (`src/server/db/connection.ts`) and `POST /api/admin/backups` (`src/server/routes/admin.ts:535-566`): the backup subsystem copies **only the single SQLite file** (`VACUUM INTO`). It does **not** archive `STORAGE_ROOT` (`data/uploads/`), which holds:
     - Cooperative official documents (`documents` / `document_versions`)
     - Member Portal & MCC attachments (`member_attachments`)
     - Online membership & loan/withdrawal application proofs (`service_application_attachments`)
     - CMS Media Library images/assets (`cms_media`)
   - **Runtime Proof on Clean Host:** After restoring the verified SQLite backup onto a fresh directory (`STORAGE_ROOT` empty, simulating host/disk loss), querying the restored database showed the document metadata row (`documentRow: true`), **but** attempting to download the document via `GET /api/documents/:id/download` failed with **`HTTP 404`** (`code: "FILE_MISSING"`).
   - **RPO Impact:** Under host/storage loss, **Database RPO** is bounded by the automated backup interval (default daily), whereas **Uploaded File / Document RPO is INFINITE (100% permanent data loss)** unless external host-level volume snapshots are configured and tested separately.

### 2.3 `TC-DR-003` — Automated Retention Pruning & Sidecar Cleanup (`PASS`)
- Seeded 4 historical automated backups (with simulated `-wal` and `-shm` sidecar files on disk) plus 1 manual backup (`qpstempc-link-backup-manual.sqlite`) with `auto_backup_retention_count = 3`.
- Triggered the automated scheduler backup/prune cycle (`automationScheduler.ts`):
  - New automated backup created (`automatedBackupCreated: true`).
  - Oldest 2 automated backups pruned (`oldBackupsPruned: 2`, `remainingAutoRowCount: 3`).
  - Pruned backup files and their `-wal`/`-shm` sidecars were completely removed (`prunedOldestFilesStillOnDisk: []`, `orphanSidecarsRemaining: []`).
  - Manual backup remained intact (`manualPreserved: true`).

---

## 3. REMEDIATION RECOMMENDATIONS (`QA-D-001`)

1. **Bundle or Pair `STORAGE_ROOT` Backups:** Extend backup orchestration to produce a verified paired archive (SQLite snapshot + `STORAGE_ROOT` tar/zip or incremental rsync manifest with SHA-256 inventory) OR require documented external encrypted off-host replication of both `DATABASE_PATH` and `STORAGE_ROOT` verified via periodic full-host restore drills before production go-live.
2. **Graceful Corruption Handling in `verify-restore` (`src/server/routes/admin.ts:545-566`):** Wrap `openDatabase(tempRestorePath)` inside a `try/catch` that updates `backup_runs.verify_status = 'failed'`, logs a security/system audit event, cleans up temp files (including any `-wal`/`-shm`), and returns `HTTP 422 BACKUP_CORRUPT` instead of `500`.
3. **Add Built-In Restore Runbook & Off-Site Replication Verification:** Document step-by-step cold-restore procedures (stopping server, restoring both DB + `STORAGE_ROOT`, verifying SHA-256, running `integrity_check`, validating login + file download).
