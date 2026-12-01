# QPSTEMPC LINK — DATABASE INCIDENT ROOT CAUSE & CONTROL ASSESSMENT

**Document ID:** `QA-40`  
**Incident ID:** `INC-DB-001` (Post-Wave 1 Database Baseline Integrity Incident)  
**Date:** 2026-11-29 *(Updated 2026-11-30 via `LINK-WP-41-R2` with Separately Attributed `WP-41` Container-Recycle Event)*  
**Workstream:** `WP-6` (Root Cause & Control Review — Strictly Read-Only)  
**Preservation Status:** **`PRESERVATION PENDING — ORGANIZATIONAL DESTINATION ACCESS NOT YET PROVISIONED.`**  
**Production Deployment Authorization:** **NOT AUTHORIZED**

---

## 1. FACTUAL SEPARATION: VERIFIED FACTS VS. INFERRED EVENTS VS. UNKNOWN CAUSES

### 1.1 Verified Facts (High Confidence — Direct Filesystem, SQLite & Source Evidence)
1. **Live Database Replacement (`16:16:37 UTC`):** `data/` mtime is `2026-11-29 16:16:37.568Z`, and `data/qpstempc_link.sqlite` (`1,228,800` B) has `schema_migrations` `v1–v23` all applied at `2026-11-29 16:16:37`, with `0` users and `0` members.
2. **Upload Directory Emptying (`16:16:34 UTC`):** `data/uploads/` and `data/uploads/portal/` have mtime `2026-11-29 16:16:34.145Z` and contain `0` files; all 8 synthetic fixtures referenced by `document_versions` and `member_conversation_attachments` are absent.
3. **Historical Automated Backups Verified on `2026-11-29` (`15:03`, `15:14`, `15:49 UTC`):** Three `1,302,528`-byte raw `.sqlite` auto-backups were verified intact in `data/backups/` on `2026-11-29`, passing `PRAGMA integrity_check = ok` and `0` FK violations with `131 / 133` tables logically identical. *(Subsequently reported absent from the sandbox in `WP-41` after the separate `2026-11-30` container recycle — see Section 1.4; status: **`HISTORICALLY VERIFIED — SUBSEQUENTLY REPORTED ABSENT FROM SANDBOX — EXTERNAL RECOVERY UNVERIFIED.`**)*
4. **Auto-Backup of Disposable DB (`16:16:43 UTC`):** Exactly ~5.4 seconds after `16:16:37`, `automationScheduler.ts` created `data/backups/qpstempc-link-auto-2026-11-29T16-16-42-995Z.sqlite` (`1,228,800` B) and inserted 1 `backup_records` row and 1 `audit_logs` row into `data/qpstempc_link.sqlite`.
5. **Post-Revision Restart Mutation (`16:35:36 UTC`):** Dev server PID `3716/3739` started at `16:35` and ran `openDatabase()` + `runMigrationsAndSeed()` + `checkpointDatabase(db, 'TRUNCATE')`, changing `data/qpstempc_link.sqlite` from `fbfc27f4...` to `6ba203fc...`.
6. **Code-Level Behavior Confirmed:**
   - `src/server/db/connection.ts:5–14`: `openDatabase(dbPath)` invokes `new DatabaseSync(dbPath)` unconditionally, which automatically creates an empty SQLite file if `dbPath` does not exist.
   - `server.ts:14–18`: `bootstrapServer()` immediately runs `openDatabase(config.databasePath)`, `runMigrationsAndSeed(db)`, and `checkpointDatabase(db, 'TRUNCATE')` with no check for whether an expected baseline DB disappeared.
   - `src/server/config.ts:44–58`: Defaults `DATABASE_PATH` to `./data/qpstempc_link.sqlite`, `STORAGE_ROOT` to `./data/uploads`, and `BACKUP_DIR` to `./data/backups`, auto-creating missing directories via `fs.mkdirSync(..., { recursive: true })`.
   - `src/server/services/automationScheduler.ts:317–341`: Automated backups call raw `backupDatabaseFile(db, destPath)` (`.sqlite` only, zero `uploads/`, zero manifest) rather than `backupService.ts`'s Wave 1 paired `.tar.gz` DR archive (`createPairedBackupArchive()`).
   - `.gitignore`: Properly ignores `data/*.sqlite`, `*.sqlite-wal`, `*.sqlite-shm`, `data/backups/`, and `data/uploads/` (prevents accidental Git commits, but means Git offers no versioned recovery of `data/`).

### 1.2 Inferred Events (Medium–High Confidence)
- **Why three `15:03` / `15:14` / `15:49` backups all re-applied `v21–v23` from a `v20` base (High Confidence):** Each time the sandbox workspace booted or reloaded the prior `v20` snapshot before `16:16`, `server.ts` re-applied `v21–v23`, and 5 seconds later `startAutomationScheduler()` ran `processSlaAndExpiryAlerts()` (inserting 14 daily notifications) and created a new `qpstempc-link-auto-*.sqlite` snapshot because the latest recorded backup inside the snapshot was `2026-11-27 08:58:08` (> 24 hours old).
- **Why `data/qpstempc_link.sqlite` was recreated at `16:16:37` (High Confidence):** Between `16:16:34` and `16:16:37`, `data/qpstempc_link.sqlite` (plus its WAL/SHM sidecars) and the files inside `data/uploads/` and `data/uploads/portal/` were deleted; the subsequent dev-server startup at `16:16:37` silently auto-created a blank database via `new DatabaseSync(dbPath)` and seeded schema `v1–v23`.

### 1.3 Unknown Causes (Low Confidence / Unrecoverable in Sandbox)
- **Exact Actor/Trigger of the `2026-11-29 16:16:34–16:16:37 UTC` Deletions:** **UNKNOWN.** Because `.git`, shell command history, and host/control-plane audit logs are absent from the workspace, it cannot be forensically proven whether the `16:16:34–16:16:37` deletions were triggered by manual cleanup, an external workspace process, or another mechanism. **This earlier `2026-11-29` disappearance must NOT be conflated with the separate `2026-11-30` container recycle event recorded in Section 1.4.**
- **Location of Any Off-Sandbox Copy of `f2e4fdbd...` (or of the three `2026-11-29` historical backups):** **UNKNOWN / UNVERIFIED** from inside this container.

### 1.4 Subsequent Sandbox Container Recycle Event (`2026-11-30` — Reported in `WP-41`; Distinct from `2026-11-29 16:16` Event)
- **Attribution:** Reported finding from **`WP-41`** (`2026-11-30 00:05–00:15 UTC`); retained with explicit attribution (no fresh DB inspection performed in `LINK-WP-41-R2`).
- **Reported Sequence (`2026-11-30 00:05–00:08 UTC`):**
  1. Following a sandbox container recycle between `00:05` and `00:08 UTC`, the three `1,302,528`-byte automated backups previously verified in `/app/applet/data/backups/` on `2026-11-29` (`15-03-53`, `15-14-00`, `15-49-38`) were reported **absent** from the sandbox (`HISTORICALLY VERIFIED — SUBSEQUENTLY REPORTED ABSENT FROM SANDBOX — EXTERNAL RECOVERY UNVERIFIED.`).
  2. At `2026-11-30 00:07:59 UTC`, automatic dev-server startup (`server.ts:14–18` → `openDatabase()` → `runMigrationsAndSeed()`) initialized a fresh empty `1,228,800`-byte disposable database at `data/qpstempc_link.sqlite`.
  3. Five seconds later, at `2026-11-30 00:08:04 UTC`, `automationScheduler.ts` created an empty automated backup `data/backups/qpstempc-link-auto-2026-11-30T00-08-04-476Z.sqlite` (`1,228,800` B; strictly excluded as a non-recovery disposable file).
- **Non-Conflation Rule:** This `2026-11-30` container recycle explains the reported absence of the three `2026-11-29` backups from the sandbox after `2026-11-29`, **not** the earlier `2026-11-29 16:16:34–16:16:37 UTC` disappearance of the original protected baseline DB and eight uploads — whose root trigger remains **`UNKNOWN`**.
- **Control Significance:** This subsequent container recycle confirms the ephemeral workspace risk documented in `docs/QA/38` §1.2 and underscores why `QA-D-011` (`CTRL-01`–`CTRL-04`: off-host preservation, paired `.tar.gz` automated backups, and fail-closed startup guard) remains **`OPEN`** and mandatory prior to production.

---

## 2. WP-6 — SIX-POINT CONTROL REVIEW

### 2.1 Why Application Startup Initialized a Fresh Database When the Original Was Absent
- `server.ts:15–18` calls `openDatabase(config.databasePath)` → `runMigrationsAndSeed(db)` unconditionally. Because `node:sqlite`'s `new DatabaseSync(dbPath)` defaults to `SQLITE_OPEN_READWRITE | SQLITE_OPEN_CREATE`, a missing file at `data/qpstempc_link.sqlite` is silently treated as a first-time install and populated with an empty `v23` schema rather than raising an alert.

### 2.2 Should Startup Fail Closed When an Expected Baseline Database Is Missing?
- **YES (for staging/production and protected-baseline modes).** In production or protected-baseline environments, silent auto-creation of an empty database masks catastrophic storage mount failures, accidental deletions, or path misconfigurations — and even resets authentication (`users = 0`, re-opening `/api/auth/bootstrap` admin claim!). Startup should fail closed when `REQUIRE_EXISTING_DATABASE=true` (or in `NODE_ENV=production` once bootstrapped) unless an explicit one-time initialization flag/command is invoked.

### 2.3 Could Automated Backup Retention Remove Surviving Recovery Candidates?
- **Historically NO for the 3 orphaned files under the `2026-11-29` disposable DB; YES in general under normal operation — and ephemeral container storage poses an even higher risk.**
  - Under the `2026-11-29` disposable DB, `automationScheduler.ts:344–372` pruned strictly by querying `backup_records` in the active DB (`1` row vs. `retentionCount = 14`), so the 3 orphaned `1,302,528`-byte files were not targeted by the scheduler loop (and lines 374–389 only delete orphaned `-wal`/`-shm` sidecars).
  - **However**, (a) if a database with >14 `backup_records` rows is active (default `auto_backup_retention_count = 14`), `runScheduledBackupAndPrune()` **automatically deletes** older `qpstempc-link-auto-*.sqlite` files via `fs.rmSync(..., { force: true })` without any "protected/pinned baseline" flag or off-host copy confirmation; and (b) as subsequently reported in `WP-41` (`2026-11-30`), storing backups exclusively inside ephemeral local container directories leaves them exposed to container recycles.

### 2.4 Should Database and Uploads Be Backed Up as One Atomic / Coordinated Recovery Unit?
- **YES — CRITICAL CONTROL GAP IDENTIFIED (`QA-D-011`).**
  - Wave 1 WP-03 (`QA-D-001`) implemented paired `.tar.gz` DR archives (`database.sqlite` + `uploads/` + `manifest.json`) in `src/server/services/backupService.ts` for **manual/API backups**, **but** `src/server/services/automationScheduler.ts:317–341` was never migrated from legacy `backupDatabaseFile()`!
  - As a direct consequence of this gap, the three automated backups captured `database.sqlite` only and failed to preserve the `8` companion upload files in `data/uploads/` and `data/uploads/portal/`.

### 2.5 Can Development Startup Be Safely Isolated from Protected Baselines?
- **YES.** `src/server/config.ts:44–52` already supports `DATABASE_PATH`, `STORAGE_ROOT`, and `BACKUP_DIR` environment overrides. However, because `npm run dev` runs `tsx server.ts` against the default `./data/qpstempc_link.sqlite` path, every dev server boot executes `runMigrationsAndSeed()`, `checkpointDatabase()`, and `startAutomationScheduler()`, continuously mutating the default database file and its SHA-256 hash. Protected baselines must **never** reside at the live default dev server path; they should live in an external read-only archive, and local dev runs should use a clearly segregated dev path (or disable auto-backup/auto-seed via explicit dev flags).

### 2.6 Should Future Backups Include Immutable Manifests and Independent Integrity Verification?
- **YES.** Every automated and manual backup should:
  1. Produce a single paired `.tar.gz` archive containing `database.sqlite`, `uploads/`, and a canonical `manifest.json` with per-file SHA-256 digests and DB attachment cross-check counts.
  2. Emit a companion detached `.sha256` checksum / immutable manifest log stored outside `data/backups/`.
  3. Run automated post-creation read-only verification (`PRAGMA integrity_check`, `PRAGMA foreign_key_check`, tar header checksum, and attachment completeness check) before marking `status = 'verified'`.
  4. Replicate verified archives off-host with object-lock/WORM retention independent of local application pruning.

---

## 3. PROPOSED FUTURE CONTROLS (NOT IMPLEMENTED — REQUIRES SEPARATE APPROVAL)

| Control ID | Proposed Engineering / Operational Control | Target File(s) / Ops Area | Priority |
|---|---|---|---|
| **CTRL-01** | Migrate `automationScheduler.ts` from raw `backupDatabaseFile()` to paired `.tar.gz` archive creation (`createPairedBackupArchive()`) with post-write integrity verification. | `src/server/services/automationScheduler.ts`, `src/server/services/backupService.ts` | **P0 / High** |
| **CTRL-02** | Add fail-closed startup guard (`REQUIRE_EXISTING_DATABASE=true` / production sentinel check) in `server.ts` so a missing DB halts startup instead of creating a blank DB that re-opens admin bootstrap. | `server.ts`, `src/server/config.ts`, `src/server/db/connection.ts` | **P0 / High** |
| **CTRL-03** | Isolate protected baselines outside `data/`; add backup pinning (`is_protected` flag) so retention pruning never deletes pinned snapshots, and disable automatic startup sweeps/backups in non-prod unless explicitly enabled. | `src/server/services/automationScheduler.ts`, Ops Runbook | **P1 / Medium** |
| **CTRL-04** | Establish off-host immutable backup replication with detached SHA-256 manifests and periodic restore drills. | Deployment / Ops Governance (`G-OPS-01`) | **P0 / High (Pre-Prod)** |

---

**Assessment Status:** **`COMPLETE (READ-ONLY)` — Zero source or configuration files modified.**  
**Preservation Status:** **`PRESERVATION PENDING — ORGANIZATIONAL DESTINATION ACCESS NOT YET PROVISIONED.`**  
**Control Gap (`QA-D-011`):** **OPEN** *(Not remediated; requires separate authorization)*  
**Production Deployment Authorization:** **NOT AUTHORIZED**
