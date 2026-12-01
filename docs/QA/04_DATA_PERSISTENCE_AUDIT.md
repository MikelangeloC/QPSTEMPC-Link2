# QPSTEMPC LINK — PHASE 4: DATA PERSISTENCE & RESTART DURABILITY AUDIT

**Audit Stage:** Stage B — Core Quality Execution  
**Audit Date:** 2026-11-28  
**Execution Mode:** Strictly Read-Only on Application Code & Live Storage (Isolated Temporary Directories Only)  

---

## 1. BASELINE REPOSITORY & ENVIRONMENT INTEGRITY RECORD

| Verification Item | Pre-Test Baseline | Post-Test Verification | Match |
|---|---|---|---|
| Git Repository Status | `fatal: not a git repository` (no `.git` directory in workspace `/app/applet`; Git SHA unavailable — recorded via cryptographic tree fingerprint) | Unchanged (no `.git` created or modified) | YES |
| Runtime Environment | Node.js `v22.23.5`, npm `10.9.9` | Unchanged | YES |
| Source Tree SHA-256 (`src/`, `server.ts`, `package.json`, `tsconfig.json`, `index.html`) | `ac4278f7d5cff69af01552ebdee9a91f6f505b265b7fbede805839e5ab6dbcbf` | `ac4278f7d5cff69af01552ebdee9a91f6f505b265b7fbede805839e5ab6dbcbf` | **IDENTICAL** |
| Existing DB (`data/qpstempc_link.sqlite`) SHA-256 | `bac2520c18b7a98a5a81de0244fba5d0cd5ac58747563135be05fc001252cfc7` | `bac2520c18b7a98a5a81de0244fba5d0cd5ac58747563135be05fc001252cfc7` | **IDENTICAL** |
| Existing WAL (`data/qpstempc_link.sqlite-wal`) SHA-256 | `629a0dd7ceb7c5aee0fdad17fca89300fc8213cf12e1d09a9083fb70f8679c47` | `629a0dd7ceb7c5aee0fdad17fca89300fc8213cf12e1d09a9083fb70f8679c47` | **IDENTICAL** |
| Existing Uploads & Backups (9 files under `data/`) | All 9 SHA-256 hashes captured | All 9 SHA-256 hashes identical | **IDENTICAL** |
| Existing Vitest Isolation Verification | All 17 test files under `tests/` audited prior to execution: 17/17 use `fs.mkdtempSync(path.join(os.tmpdir(), ...))` for `databasePath`, `storageRoot`, and `backupDir`, clean up in `afterAll`, and have 0 references to `./data/` or default `getConfig()` paths. | Confirmed | YES |

---

## 2. PERSISTENCE ARCHITECTURE SUMMARY

- **Database Engine:** Built-in experimental `node:sqlite` (`DatabaseSync`) configured with `journal_mode = WAL`, `foreign_keys = ON`, `busy_timeout = 5000`, `synchronous = NORMAL` (`src/server/db/connection.ts`).
- **Schema Management:** 23 sequential migrations (`runMigrationsAndSeed` in `src/server/db/migrations.ts`) yielding **108 physical tables**, **5 FTS5 virtual tables**, and **17 triggers** (`2` audit immutability triggers + `15` FTS5 sync triggers).
- **Binary File Storage:** Local filesystem under `config.storageRoot` (`documents`, `portal`, `applications`, `cms-media`), referenced by database metadata rows.
- **Volatile (Process-Local In-Memory) State Identified:**
  1. `src/server/middleware/idempotency.ts` — `completed` and `inFlight` `Map` stores (lost on restart).
  2. `src/server/services/backgroundJobs.ts` — `jobs` `Map` store (lost on restart).
  3. `src/server/middleware/auth.ts` — rate-limiter sliding windows (reset on restart).
  4. `src/lib/offlineQueue.ts` — client browser `localStorage` queue (unencrypted, per-browser, drops transient `429`/`5xx`).

---

## 3. RESTART DURABILITY VERIFICATION MATRIX (14-ENTITY TRACE)

**Methodology:** Using isolated temporary SQLite databases and upload directories (`/tmp/qpstempc-qa-stage-b/audit-b2-persistence-integrity.ts` and `audit-b3-portal-and-mcc.ts`), records were created via real Express HTTP endpoints (`supertest`), the SQLite handle was explicitly closed (`db.close()`), a brand-new `DatabaseSync` connection and fresh `createApp()` instance were constructed on the same database file and storage directory, and all entities were re-queried via HTTP GET/POST endpoints.

| # | Entity / Subsystem | Write Endpoint Tested | Post-Restart Verification Endpoint | Result | Notes & Evidence |
|---|---|---|---|---|---|
| 1 | Staff Admin & Session Auth | `POST /api/auth/bootstrap` | Authenticated `GET` requests using issued Bearer token | **PASS** | Session hash in `sessions` table survives restart cleanly (`HTTP 200`). |
| 2 | Tasks | `POST /api/tasks` | `GET /api/tasks` | **PASS** | `QA Persist Task Alpha` persisted with exact title, department, priority, dueDate. |
| 3 | Interdepartmental Requests | `POST /api/requests` | `GET /api/requests` | **PASS** | `QA Persist Request MKT->ACC` survived restart intact. |
| 4 | Documents + Disk PDF Binary | `POST /api/documents` (multipart PDF) | `GET /api/documents/:id/download` | **PASS** | Both metadata row and physical PDF binary retrieved cleanly (`HTTP 200`). |
| 5 | Department Operational Records | `POST /api/departments/:id/records` | `GET /api/departments/:id/workspace` | **PASS** | Record `QA Batch Verification 2026` returned inside `MEM` workspace. |
| 6 | Projects | `POST /api/projects` | `GET /api/projects` | **PASS** | `QA Digitalization Project` survived restart intact. |
| 7 | Meetings | `POST /api/meetings` | `GET /api/meetings` | **PASS** | `QA Operations Sync` survived restart intact. |
| 8 | Member Account, OTP & Profile | `POST /api/portal/auth/register` + `otp/verify` + `PATCH /api/portal/me/profile` | `GET /api/portal/me/profile` | **PASS** | Profile update (`branchOrOffice = "Tayabas Extension"`) survived restart (`HTTP 200`). |
| 9 | Member Conversations & Attachments | `POST /api/portal/me/conversations` + `attachments` (PDF) | `GET /api/portal/me/conversations/:id` + `attachments/:id` | **PASS** | Thread messages and uploaded PDF attachment both retrieved (`HTTP 200`) post-restart. |
| 10 | Saved Loan Assessments | `POST /api/loans/assessments` | `GET /api/loans/assessments/:id` | **PASS** | Full input + computed assessment snapshot survived restart (`HTTP 200`). |
| 11 | Public Membership Applications | `POST /api/applications/public/membership` | `POST /api/applications/public/membership/track` | **PASS** | Application record + last-4-digit tracking lookup survived restart (`HTTP 200`). |
| 12 | Dormitel Bookings | `POST /api/dormitel/bookings` | `POST /api/dormitel/bookings/track` | **PASS** | Booking code & verification lookup survived restart (`HTTP 200`). |
| 13 | CMS Announcements & CMS Media | `POST /api/internal/portal-admin/announcements` & `cms/media` | `GET /api/portal/public/overview` & public media URL | **PASS** | Both published announcement and uploaded PNG binary served cleanly (`HTTP 200`) post-restart. |
| 14 | `X-Idempotency-Key` Deduplication | `POST /api/loans/assessments` with `X-Idempotency-Key` | Repeat `POST /api/loans/assessments` with identical key after restart | **FAIL** | **CONFIRMED DEFECT (`QA-B-005`):** Pre-restart replay returned original ID (`1 === 1`); post-restart created duplicate assessment (`id = 2`). |

---

## 4. FILE LIFECYCLE & STORAGE CLEANUP FINDINGS

| Storage Operation | Tested Endpoint | Observed Disk Behavior | Verdict |
|---|---|---|---|
| CMS Media Hard Delete | `DELETE /api/internal/portal-admin/cms/media/:id` | File count in `<storageRoot>/cms-media/` dropped from `1` to `0` upon `HTTP 200`. | **PASS** |
| Document Soft Delete | `DELETE /api/documents/:id` | Document soft-deleted (`deleted_at` set); underlying PDF retained on disk for audit/recovery. | **PASS** (by design; retention purge policy needed for RA 10173 — deferred to Stage D) |
| Portal & Application Uploads | `POST /api/portal/me/conversations/:id/attachments` | Physical file written cleanly and readable post-restart; `scan_status` remains `'scanner_unavailable'` (flagged for Stage C Phase 11). | **PASS** (persistence); **RISK** (AV scanning) |

---

## 5. CONFIRMED PERSISTENCE DEFECTS

### `QA-B-005` — Process-Local `X-Idempotency-Key` Lost on Server Restart (Medium — Confirmed Defect)
- **Source:** `src/server/middleware/idempotency.ts`
- **Observed Behavior:** Pre-restart duplicate `POST /api/loans/assessments` with `X-Idempotency-Key: qa-idem-restart-loan-001` accurately returned the cached response (`id = 1`). After closing and reopening the database and Express app (simulating a service restart or crash recovery), retrying the exact same request with the exact same `X-Idempotency-Key` created a second duplicate database record (`id = 2`, `HTTP 201`).
- **Operational Impact:** Retrying offline-queued or network-interrupted financial/admin mutations across a server restart creates duplicate loan assessments or duplicate operational records.

### `QA-B-010` — Automation Scheduler Token Purge Targets Nonexistent Tables (Medium — Confirmed Defect)
- **Source:** `src/server/services/automationScheduler.ts:396-403`
- **Observed Behavior:** Inserting a 48-hour-expired row into the actual schema table `password_reset_tokens` and executing `runAutomationSweep(db, cfg)` left the expired row untouched (`expiredTokensBefore = 1`, `expiredTokensAfter = 1`). Schema inspection (`sqlite_master`) confirmed `password_reset_tokens` exists while `password_recovery_tokens` and `member_recovery_tokens` do **not** exist; the SQLite error is silently swallowed by `catch {}`.
- **Operational Impact:** Expired staff password-reset token hashes accumulate indefinitely in SQLite without automated cleanup, undermining data minimization and hygiene.

---

## 6. STAGE B PERSISTENCE VERDICT

Core relational SQLite and filesystem persistence across all **13 primary domain entities** is solid and survives full database close/reopen cycles cleanly with zero `PRAGMA integrity_check` or `PRAGMA foreign_key_check` errors. However, **two confirmed persistence defects** (`QA-B-005` volatile in-memory idempotency and `QA-B-010` broken expired-token purge) and **one client-side offline save-loss defect** (`QA-B-012`, detailed in `06_SAVE_FAILURE_REGISTER.md`) require remediation prior to production scale-out.
