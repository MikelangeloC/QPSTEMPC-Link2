# QPSTEMPC LINK — BACKUP INTEGRITY VERIFICATION & RECOVERY OPTIONS ANALYSIS

**Document ID:** `QA-39`  
**Incident ID:** `INC-DB-001` (Post-Wave 1 Database Baseline Integrity Incident)  
**Date:** 2026-11-29 *(Updated 2026-11-30 via `LINK-WP-41-R2` to reflect `WP-41` Sandbox Availability Change)*  
**Workstream:** `WP-3` (Read-Only Backup Integrity Verification) & `WP-5` (Management Recovery Options Analysis)  
**Execution Mode:** Strictly Read-Only (`file:<path>?mode=ro&immutable=1`; zero modifications to any backup or live DB; zero DB access performed during `LINK-WP-41-R2`)  
**Preservation Status:** **`PRESERVATION PENDING — ORGANIZATIONAL DESTINATION ACCESS NOT YET PROVISIONED.`**  
**Database Restoration Authorization:** **NOT AUTHORIZED**  
**Production Deployment Authorization:** **NOT AUTHORIZED**

---

## 1. WP-3 — HISTORICAL READ-ONLY BACKUP INTEGRITY & SCHEMA VERIFICATION (`2026-11-29`)

> **Historical Verification vs. Current Sandbox Availability Notice (`LINK-WP-41-R2`):** The SQLite integrity, foreign-key, and 133-table logical comparison results in Section 1 below are **historical verified results** directly captured on `2026-11-29`. Subsequently, **`WP-41` (`2026-11-30`) reported that all three `1,302,528`-byte backups were absent from `/app/applet/data/backups/` following a sandbox container recycle.** Their authoritative status is **`HISTORICALLY VERIFIED — SUBSEQUENTLY REPORTED ABSENT FROM SANDBOX — EXTERNAL RECOVERY UNVERIFIED.`** They are **not** classified as permanently lost because external or platform-held copies remain unverified.

On `2026-11-29`, all three `1,302,528`-byte backups were verified using SQLite immutable read-only URI mode (`mode=ro&immutable=1`). File SHA-256 and `mtime` were captured immediately before and after inspection and confirmed **100% unchanged** for all three files.

### 1.1 Structural & Integrity Matrix

| Verification Check | Backup #1 (`15-03-53-954Z`) | Backup #2 (`15-14-00-411Z`) | Backup #3 (`15-49-38-183Z`) |
|---|---|---|---|
| **File Size** | `1,302,528` B (`318` × `4,096` B) | `1,302,528` B (`318` × `4,096` B) | `1,302,528` B (`318` × `4,096` B) |
| **SHA-256** | `4617be2a26f7b60a64859b02ca32dc6124a8a0cf7d5db168c810cce245575f1a` | `80337beb86baf95b6f9c7afda5cc5954f92bc7167c087ab9865c5bf488cc1625` | `21ed9815de6ebea792379814f71f75085a22af36d495eab1a75e9cbd639339de` |
| **Read-Only Post-Check** | Hash & mtime unchanged (`true`) | Hash & mtime unchanged (`true`) | Hash & mtime unchanged (`true`) |
| **`PRAGMA integrity_check`** | **`ok`** | **`ok`** | **`ok`** |
| **`PRAGMA foreign_key_check`** | **`0` violations** | **`0` violations** | **`0` violations** |
| **`PRAGMA user_version`** | `0` *(app tracks versions in `schema_migrations`, not `user_version`)* | `0` | `0` |
| **`PRAGMA journal_mode`** | `delete` *(clean `node:sqlite` `backup()` snapshot)* | `delete` | `delete` |
| **User Tables (`sqlite_master`)** | `133` tables | `133` tables | `133` tables |
| **Full DDL Schema Digest (SHA-256)** | `c6bef9e483711672f286da0f64390eae5f1f298a2000967fac8a89bac83ffe7a` | **IDENTICAL** | **IDENTICAL** |
| **`schema_migrations` Versions** | `23` rows (`v1`–`v23` complete) | `23` rows (`v1`–`v23` complete) | `23` rows (`v1`–`v23` complete) |
| **`v1`–`v20` `applied_at` Range** | `2026-11-22 03:53:24` .. `2026-11-27 12:27:54` | **IDENTICAL** | **IDENTICAL** |
| **`v21`–`v23` `applied_at`** | `2026-11-29 15:03:48` | `2026-11-29 15:13:55` | `2026-11-29 15:49:32` |

### 1.2 Logical Record Comparison Across All 3 Backups (vs. Empty Disposable Dev DB)

| Table | Backup #1 (`15-03`) | Backup #2 (`15-14`) | Backup #3 (`15-49`) | Logical Content Match Across #1/#2/#3 | Active Disposable DB (`16:35`) |
|---|---:|---:|---:|---|---:|
| `users` | `19` | `19` | `19` | **100% Row-Identical** *(1 `sys_admin`, 1 `management`, 1 `auditor`, 7 `dept_head`, 8 `employee`, 1 `research_staff`)* | `0` |
| `member_accounts` | `8` | `8` | `8` | **100% Row-Identical** *(2 `verified_member`, 2 `verification_pending`, 1 `contact_verified`, 1 `registered`, 1 `restricted`, 1 `suspended`)* | `0` |
| `audit_logs` | `17` | `17` | `17` | **100% Row-Identical** *(range `2026-11-22 03:54:46` to `2026-11-27 08:58:08`)* | `1` *(auto-backup only)* |
| `loan_assessments` | `1` | `1` | `1` | **100% Row-Identical** *(`LA-2026-0001`, `LEGACY-REGULAR-APDS`, `₱250,000` / `60m`, `2026-11-25 14:58:50`)* | `0` |
| `member_conversations` | `11` | `11` | `11` | **100% Row-Identical** | `0` |
| `member_conversation_messages` | `24` | `24` | `24` | **100% Row-Identical** | `0` |
| `messages` | `6` | `6` | `6` | **100% Row-Identical** | `0` |
| `documents` | `5` | `5` | `5` | **100% Row-Identical** *(`DOC-2026-0001`..`0005`)* | `0` |
| `document_versions` | `6` | `6` | `6` | **100% Row-Identical** *(references 6 missing PDFs)* | `0` |
| `member_conversation_attachments` | `2` | `2` | `2` | **100% Row-Identical** *(references 1 missing PDF, 1 missing PNG)* | `0` |
| `requests` | `9` | `9` | `9` | **100% Row-Identical** | `0` |
| `tasks` | `8` | `8` | `8` | **100% Row-Identical** | `0` |
| `projects` | `5` | `5` | `5` | **100% Row-Identical** | `0` |
| `broadcast_contacts` | `14` | `14` | `14` | **100% Row-Identical** | `0` |
| `backup_records` | `2` | `2` | `2` | **100% Row-Identical** *(Nov 25 & Nov 27 records)* | `1` *(16:16 record)* |
| `schema_migrations` | `23` | `23` | `23` | **DIFFERS ONLY in `applied_at` of `v21–v23`** (`15:03:48` / `15:13:55` / `15:49:32`) | `23` *(all `16:16:37`)* |
| `notifications` | `46` | `46` | `46` | **DIFFERS ONLY in `created_at` of 14 scheduler SLA/expiry rows (`id=33..46`)** (`15:03:53` / `15:14:00` / `15:49:38`) | `0` |
| **All other 116 tables** | Identical | Identical | Identical | **100% Row-Identical** (`131 / 133` tables identical overall) | Static seed only |

### 1.3 Logical Consistency vs. Byte-Level Identity (Explicit Distinction)

- **Byte-Level Identity:** The three surviving backups are **NOT byte-identical** to each other (`4617be2a...` vs. `80337beb...` vs. `21ed9815...`) and are **NOT byte-identical** to the previously documented live baseline (`f2e4fdbda328bcdb95e03f7340fa1e168ca9fc83f91368ca278b47447ff2af4e`).
- **Logical Consistency:** Full 133-table row-digest comparison proves that **131 of 133 tables** contain the exact same logical rows across all three backups, including `system_config` markers `test_data_seeded_v1 = true` and `test_data_broadcasts_seeded_v1 = true`. The **only** logical differences are expected boot-time timestamps on `schema_migrations` (`v21–v23` `applied_at`) and 14 daily SLA notifications (`notifications.id = 33..46` `created_at`) inserted by `processSlaAndExpiryAlerts()` inside `runAutomationSweep()` immediately before each auto-backup snapshot.
- **Privacy & Secret Redaction:** No passwords, password hashes, MFA secrets, session tokens, or unnecessary member PII were exported into this report.

---

## 2. WP-5 — MANAGEMENT RECOVERY OPTIONS ANALYSIS

> **No recovery option has been executed.** Management must select and authorize one option before any filesystem or database change occurs.

### Option A — Restore the Original Baseline from an External Archive

- **Applicability:** Possible **only** if an authorized off-sandbox copy of `data/qpstempc_link.sqlite` (`f2e4fdbda328bcdb95e03f7340fa1e168ca9fc83f91368ca278b47447ff2af4e`) and its paired `-wal` (`c82ffb30f719a9ea03b01af59e5e0f108449f815706d647bc864d989cf26e46e`) plus the 8 companion `data/uploads/` files exists externally (e.g., maintainer workstation or external backup).
- **Assessment:**
  - *Availability:* **Unavailable inside this sandbox**; depends entirely on external holdings.
  - *Authenticity & Byte-Level Verification:* Directly verifiable against the documented SHA-256 hashes in `docs/QA/27` and `docs/QA/30`.
  - *Schema v23 Compatibility:* Fully compatible (`v23` verified in QA-27/30).
  - *Upload Completeness:* Complete only if the external archive also captured `data/uploads/` and `data/uploads/portal/`.
  - *Restoration Risks:* Restoring a WAL-mode `.sqlite` without its matching `-wal` file risks rolling back uncheckpointed transactions or causing corruption; must be verified with `PRAGMA integrity_check` and `PRAGMA foreign_key_check` in isolation first.
- **Benefits:** Only option that achieves true byte-level continuity with the QA-27/30 baseline.
- **Risks:** Unavailable if no external copy was retained; must stop dev server before placing files to avoid immediate startup mutation.
- **Prerequisites & Management Decisions:** Confirm whether an external copy exists; authorize controlled offline import and pre-import SHA-256 verification.

### Option B — Controlled Restoration from Historical `15:49` Backup (`qpstempc-link-auto-2026-11-29T15-49-38-183Z.sqlite`)

- **Candidate:** `qpstempc-link-auto-2026-11-29T15-49-38-183Z.sqlite` (`1,302,528` B, SHA-256 `21ed9815de6ebea792379814f71f75085a22af36d495eab1a75e9cbd639339de`).
- **Authoritative Status:** **`HISTORICALLY VERIFIED — SUBSEQUENTLY REPORTED ABSENT FROM SANDBOX — EXTERNAL RECOVERY UNVERIFIED.`**
- **Current Sandbox Availability Constraint (`WP-41` / `LINK-WP-41-R2`):** **BLOCKED in the inspected sandbox.** Although this backup passed full read-only integrity and logical verification on `2026-11-29`, **`WP-41` (`2026-11-30`) reported that all three `1,302,528`-byte backups were absent from `/app/applet/data/backups/` after the sandbox container recycle.** Option B is therefore **unavailable from the current sandbox** and can only be executed if an external or platform-held copy is located and independently verified against `docs/incident-recovery/SHA256_MANIFEST.txt`.
- **Assessment:**
  - *Historical Database Integrity (`2026-11-29` Verified Result):* **`PASS`** (`PRAGMA integrity_check = ok`, `0` FK violations, clean `delete`-mode SQLite backup with no pending WAL dependency).
  - *Record Completeness:* Contained 100% of logical baseline records through `2026-11-27 12:27:54` (`19` staff users, `8` member accounts, `17` audit logs, `1` saved loan assessment, `11` conversations, `5` documents, `9` requests, `8` tasks, `5` projects, `14` broadcast contacts).
  - *Schema Compatibility:* Fully compatible with schema **`v23`** (`133` tables, `v1–v23` applied).
  - *Missing Uploads:* The `8` synthetic files referenced in `document_versions` (`6`) and `member_conversation_attachments` (`2`) remain **`UNRECOVERED`**; downloading those records would return `HTTP 404 FILE_MISSING` until handled.
  - *Synthetic Fixture Reconstruction:* Because all 8 missing files originated from `scripts/seed-test-data.ts`, controlled synthetic fixture regeneration (or explicit waiver for broken synthetic download links) would be required under separate authorization. Note that newly generated files would have new SHA-256 hashes unless deterministic bytes match, requiring explicit DB metadata reconciliation if download integrity checks are expected.
  - *Impact on Audit History & App Behavior:* Preserves the full Nov 22–27 audit trail (`17` rows) and bootstrapped admin/member accounts; records `v21–v23` as applied at `2026-11-29 15:49:32`.
- **Benefits (If External/Platform Copy Is Recovered):** Integrity-verified on `2026-11-29`, preserves bootstrapped accounts and all synthetic operational records without recreating data from scratch.
- **Risks:** Currently blocked in sandbox pending external/platform recovery; not byte-identical to `f2e4fdbd...`; 8 companion upload files remain missing unless reconstructed under a separate approved task; restoring directly to `data/qpstempc_link.sqlite` while the dev server runs will cause immediate startup/scheduler writes.
- **Prerequisites & Management Decisions:** (1) Search external/platform holdings for `qpstempc-link-auto-2026-11-29T15-49-38-183Z.sqlite` (or either sibling `1,302,528`-byte backup) and verify exact SHA-256 match; (2) complete independent preservation into organizational cloud drive and independent secured storage (`WP-2`) first; (3) authorize restoration in an isolated recovery environment; (4) decide whether to authorize synthetic reconstruction of the 8 missing fixture files or accept missing synthetic attachment downloads in dev/QA.

### Option C — Retire the Synthetic Development Database & Establish a Clean Controlled Baseline

- **Assessment:**
  - *Suitability of Existing Clean Dev DB (`data/qpstempc_link.sqlite`, `1,228,800` B — including post-recycle `2026-11-30` instance reported in `WP-41`):* **EXCLUDED / Not suitable as-is** for a formal baseline because it was created implicitly by an automated dev-server boot during an incident/container recycle and immediately mutated by scheduled auto-backup rows.
  - *Fresh Isolated Environment Preference:* **Strongly preferred** if retiring the displaced synthetic dataset — initialize in a clean, documented, controlled bootstrap procedure with a dedicated isolated `DATABASE_PATH` separate from ad-hoc dev runs.
  - *Synthetic Test-Data Setup:* Run controlled synthetic seeding (`scripts/seed-test-data.ts` or approved pre-production baseline bootstrap) so DB rows and companion `data/uploads/` files are generated atomically together with matching SHA-256 hashes.
  - *Paired Backup & Preservation Controls:* Immediately capture a verified **paired `.tar.gz` DR archive** (`backupService.ts` — containing `database.sqlite`, `uploads/`, and `manifest.json`), record its canonical SHA-256 manifest, and preserve independent immutable copies in organizational cloud drive and independent secured storage.
- **Benefits:** Eliminates orphaned attachment references (`8` missing files), eliminates historical hash drift ambiguity, and establishes a clean, auditable paired-archive baseline under Wave 1 DR standards.
- **Risks:** Retires the Nov 22–27 synthetic workspace history from the active dev database; requires re-bootstrapping the local admin account and synthetic QA records if manual QA testing is needed.
- **Prerequisites & Management Decisions:** (1) Complete and document external search for Options A and B first (and preserve any located copies externally under `WP-2`); (2) formally authorize retirement of the Nov 22–27 synthetic dev DB; (3) authorize creation of a fresh controlled baseline + paired `.tar.gz` archive; (4) separately authorize `QA-D-011` hardening (`CTRL-01`–`CTRL-04`).

---

### Summary Comparison Matrix *(Updated per `WP-41` / `LINK-WP-41-R2`)*

| Criterion | Option A (External Original) | Option B (Historical `15-49-38` Backup) | Option C (Retire & Clean Controlled Baseline) |
|---|---|---|---|
| **Available in Inspected Sandbox Now?** | **No** (requires external copy) | **No — BLOCKED in sandbox** *(reported absent in `WP-41`; requires external/platform copy)* | **Requires Project Owner sign-off after external search** |
| **Byte-Identical to `f2e4fdbd...`?** | Yes (if external DB + WAL exist) | No (historically verified logically consistent on `2026-11-29`, different boot timestamps) | No (new controlled baseline) |
| **Companion Uploads Intact?** | Depends on external archive | No (8 synthetic fixtures `UNRECOVERED`) | Yes (if freshly seeded + paired `.tar.gz`) |
| **Preserves Nov 22–27 Audit Trail?** | Yes | Yes (if external/platform copy recovered) | External archive only (if located) |
| **Restoration Authorized?** | **NO** | **NO** | **NO** |

---

**Preservation Gate Status:** **`PRESERVATION PENDING — ORGANIZATIONAL DESTINATION ACCESS NOT YET PROVISIONED.`**  
**Database Restoration Authorization:** **NOT AUTHORIZED**  
**Control Gap (`QA-D-011`):** **OPEN**  
**Production Deployment Authorization:** **NOT AUTHORIZED**
