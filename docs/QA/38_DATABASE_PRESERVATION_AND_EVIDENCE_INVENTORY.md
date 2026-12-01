# QPSTEMPC LINK — DATABASE PRESERVATION & EVIDENCE INVENTORY

**Document ID:** `QA-38`  
**Incident ID:** `INC-DB-001` (Post-Wave 1 Database Baseline Integrity Incident)  
**Date:** 2026-11-29 *(Updated 2026-11-30 via `LINK-WP-41-R2` with `WP-41` Container-Recycle Addendum)*  
**Workstream:** `WP-1` (Environment Freeze & Evidence Inventory), `WP-2` (Preservation Plan & Manifest), `WP-4` (Companion Upload Recovery Investigation)  
**Execution Mode:** Strictly Read-Only Investigation & Preservation Preparation  
**Preservation Status:** **`PRESERVATION PENDING — ORGANIZATIONAL DESTINATION ACCESS NOT YET PROVISIONED.`** *(Organizational cloud drive and independent secured storage are designated destinations but are not accessible from the development environment; GitHub preserves non-sensitive incident documentation only and does not constitute database backup preservation.)*  
**Production Deployment Authorization:** **NOT AUTHORIZED**

---

## 1. WP-1 — ENVIRONMENT & PROCESS STATUS

### 1.1 Running Processes Snapshot (`ps -ef`, captured 2026-11-29 16:47 UTC)

| PID | PPID | User | Start (UTC) | Command | Role / Risk Assessment |
|---:|---:|---|---|---|---|
| `1` | `0` | `root` | `15:03` | `/bin/bash ./start.sh` | Container entrypoint |
| `5` | `1` | `root` | `15:03` | `nginx: master process nginx -g daemon off;` | Reverse proxy master |
| `6` | `1` | `root` | `15:03` | `/app/control-plane-api/control-plane-api --listen-addr=:8000 --app-dir=/app/applet --default-app-port=3000` | Sandbox control plane (manages dev server lifecycle) |
| `13`, `14` | `5` | `nobody` | `15:03` | `nginx: worker process` | Reverse proxy workers |
| `3716` | `6` | `root` | `16:35` | `npm run dev --port 3000 --host 0.0.0.0` | Dev server wrapper |
| `3727` | `3716` | `root` | `16:35` | `sh -c tsx server.ts --port 3000 --host 0.0.0.0` | Shell wrapper |
| `3728` | `3727` | `root` | `16:35` | `node /app/applet/node_modules/.bin/tsx server.ts --port 3000 --host 0.0.0.0` | `tsx` supervisor |
| **`3739`** | `3728` | `root` | `16:35` | `/usr/local/bin/node ... server.ts --port 3000 --host 0.0.0.0` | **Active QPSTEMPC LINK Express/Vite server + `automationScheduler` (`60s` interval)** |

*No processes were stopped, restarted, or killed. No startup commands or backup jobs were triggered.*

### 1.2 Active Pruning & Retention Risk Assessment (`automationScheduler.ts`)

Verified directly against `src/server/services/automationScheduler.ts` (lines 287–392) and read-only inspection of `data/qpstempc_link.sqlite` (`system_config` and `backup_records`):

- **Active Schedule:** `startAutomationScheduler(db, config, 60_000)` runs every `60` seconds (`server.ts:55`).
- **Configured Defaults:** `auto_backup_interval_hours = 24` (default fallback; not set in `system_config`), `auto_backup_retention_count = 14` (default fallback; not set in `system_config`).
- **Immediate Automated Pruning Risk to Surviving `1,302,528`-Byte Backups:** **LOW / NONE FROM CURRENT SCHEDULER LOOP**, because:
  1. `runScheduledBackupAndPrune()` (`automationScheduler.ts:344–372`) prunes **only** filenames listed in the live database's `backup_records` table (`WHERE backup_filename LIKE 'qpstempc-link-auto-%.sqlite'`).
  2. The current disposable live database (`data/qpstempc_link.sqlite`) contains only **1 row** in `backup_records` (`qpstempc-link-auto-2026-11-29T16-16-42-995Z.sqlite`, created `16:16:43 UTC`), far below `retentionCount = 14`, and does **not** track the three `15:03`, `15:14`, or `15:49` backup filenames.
  3. The orphan sidecar sweep (`automationScheduler.ts:374–389`) removes **only** `qpstempc-link-auto-*.sqlite-(wal|shm)` files whose parent `.sqlite` is absent — it never deletes `.sqlite` files.
- **Residual Environmental Preservation Risk (MATERIAL — SUBSEQUENTLY MATERIALIZED IN `WP-41`):** As documented on `2026-11-29`, although the running scheduler would not prune the three `.sqlite` backups on its own, `/app/applet/data/backups/` is an ephemeral container workspace directory excluded from Git (`.gitignore`) and exposed to sandbox container resets. As recorded in Section 5 below, `WP-41` subsequently reported on `2026-11-30` that all three `1,302,528`-byte backups were absent from `/app/applet/data/backups/` following a container recycle.
- **Historical Isolation Check (`2026-11-29`):** At the time of the November 29 inspection, all three backups were static closed files (`journal_mode = delete`, zero `-wal`/`-shm` sidecars).

---

## 2. COMPLETE EVIDENCE INVENTORY *(HISTORICAL `2026-11-29` SNAPSHOT — SEE SECTION 5 FOR `2026-11-30` `WP-41` ADDENDUM)*

### 2.1 Historical Workspace `data/` Files & SQLite Sidecars *(Captured `2026-11-29 16:47 UTC`; NOT Current Filesystem State)*

| Path | Size (Bytes) | Modified (UTC) | Mode | SHA-256 | Historical (`2026-11-29`) & Authoritative Status |
|---|---:|---|---|---|---|
| `data/backups/qpstempc-link-auto-2026-11-29T15-03-53-954Z.sqlite` | `1,302,528` | `2026-11-29 15:03:53.966Z` | `-rw-r--r--` | `4617be2a26f7b60a64859b02ca32dc6124a8a0cf7d5db168c810cce245575f1a` | Historical Backup #1 — **`HISTORICALLY VERIFIED — SUBSEQUENTLY REPORTED ABSENT FROM SANDBOX — EXTERNAL RECOVERY UNVERIFIED.`** |
| `data/backups/qpstempc-link-auto-2026-11-29T15-14-00-411Z.sqlite` | `1,302,528` | `2026-11-29 15:14:00.422Z` | `-rw-r--r--` | `80337beb86baf95b6f9c7afda5cc5954f92bc7167c087ab9865c5bf488cc1625` | Historical Backup #2 — **`HISTORICALLY VERIFIED — SUBSEQUENTLY REPORTED ABSENT FROM SANDBOX — EXTERNAL RECOVERY UNVERIFIED.`** |
| `data/backups/qpstempc-link-auto-2026-11-29T15-49-38-183Z.sqlite` | `1,302,528` | `2026-11-29 15:49:38.191Z` | `-rw-r--r--` | `21ed9815de6ebea792379814f71f75085a22af36d495eab1a75e9cbd639339de` | Historical Backup #3 (Latest Historical Candidate) — **`HISTORICALLY VERIFIED — SUBSEQUENTLY REPORTED ABSENT FROM SANDBOX — EXTERNAL RECOVERY UNVERIFIED.`** |
| `data/backups/qpstempc-link-auto-2026-11-29T16-16-42-995Z.sqlite` | `1,228,800` | `2026-11-29 16:16:43.000Z` | `-rw-r--r--` | `2074431da39fa179603085a02db9444ae7e130872c8d80093d0ffb77f6fb94d5` | Empty Disposable Dev DB Snapshot (**EXCLUDED — NOT A RECOVERY SOURCE**) |
| `data/qpstempc_link.sqlite` | `1,228,800` | `2026-11-29 16:35:36.689Z` | `-rw-r--r--` | `6ba203fc4cb76dd31bfbef65a3ad98093404aa0b5074a7bb29b2dd067a792317` | Active Disposable Dev DB (**EXCLUDED — NOT A RECOVERY SOURCE**) |
| `data/qpstempc_link.sqlite-wal` | `0` | `2026-11-29 16:35:36.689Z` | `-rw-r--r--` | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` | Active SQLite WAL Sidecar (empty / truncated) |
| `data/qpstempc_link.sqlite-shm` | `32,768` | `2026-11-29 16:35:36.684Z` | `-rw-r--r--` | `848105b4f216e7d7969232935d6a0f50c33464c3c4d8aaac4b991d1bc2b71bc3` | Active SQLite SHM Sidecar (WAL index mmap) |

### 2.2 Directory Timestamps & Upload Tree State

| Directory Path | Modified (UTC) | Contents |
|---|---|---|
| `data/` | `2026-11-29 16:16:37.568Z` | `qpstempc_link.sqlite`, `-wal`, `-shm`, `backups/`, `uploads/` |
| `data/backups/` | `2026-11-29 16:16:43.000Z` | 4 `.sqlite` files listed above; **0 `.tar.gz` archives** |
| `data/uploads/` | `2026-11-29 16:16:34.145Z` | 6 subdirectories only; **0 files** |
| `data/uploads/portal/` | `2026-11-29 16:16:34.145Z` | **Empty (0 files)** |
| `data/uploads/applications/`, `cms-media/`, `_tmp_apps/`, `_tmp_portal/`, `_tmp_uploads/` | `2026-11-29 15:03:48Z` | **All empty (0 files)** |

### 2.3 Extended Search Outside `data/` (`/app`, `/tmp`, `/var/tmp`)

- **Original Byte-Identical Baseline (`f2e4fdbda328bcdb95e03f7340fa1e168ca9fc83f91368ca278b47447ff2af4e`) & Paired WAL (`c82ffb30...`):** **NOT LOCATED.**
- **Paired `.tar.gz` / `.tgz` / `.zip` Backup Archives:** **NONE FOUND.**
- **Additional SQLite Files Located Outside `data/`:** Only two unrelated Wave 1 Final Gate synthetic test reproduction databases in `/tmp/qpstempc-qa-wave1-final-gate/` (`repro-pref-tQEvdN/repro.sqlite` and `repro-pref-QAkJBq/repro.sqlite`, created `15:18 UTC`, `4,096` B base + ~3 MB `-wal`). Neither is a baseline copy.
- **Repository History (`.git`):** Absent in sandbox; `.gitignore` excludes `data/*.sqlite`, `data/backups/`, and `data/uploads/`.

---

## 3. WP-2 — PRESERVATION PLAN & SHA-256 MANIFEST (PENDING AUTHORIZATION)

### 3.1 Current Preservation Disposition

- **Status:** **`PRESERVATION PENDING — ORGANIZATIONAL DESTINATION ACCESS NOT YET PROVISIONED.`**
- **Reason:** Organizational cloud drive and independent secured storage are designated destinations for actual database backup binaries, but neither destination is accessible from this development environment. GitHub preserves **non-sensitive incident documentation only** and does **not** constitute database backup preservation. Furthermore, as recorded in Section 5 (`WP-41`), the three historically verified `1,302,528`-byte backups were subsequently reported absent from `/app/applet/data/backups/` after the `2026-11-30` sandbox container recycle; any preservation copy must now come from verified external or platform-held recovery sources (currently **unverified**).

### 3.2 Historical Forensic Reference Manifest (Target Files — NOT a Current Filesystem Manifest)

```text
# QPSTEMPC LINK INC-DB-001 — HISTORICAL BASELINE BACKUP REFERENCE MANIFEST (CAPTURED 2026-11-29; NOT CURRENT FILESYSTEM STATE)
# Format: <SHA-256>  <SIZE_BYTES>  <SOURCE_PATH>
4617be2a26f7b60a64859b02ca32dc6124a8a0cf7d5db168c810cce245575f1a  1302528  data/backups/qpstempc-link-auto-2026-11-29T15-03-53-954Z.sqlite
80337beb86baf95b6f9c7afda5cc5954f92bc7167c087ab9865c5bf488cc1625  1302528  data/backups/qpstempc-link-auto-2026-11-29T15-14-00-411Z.sqlite
21ed9815de6ebea792379814f71f75085a22af36d495eab1a75e9cbd639339de  1302528  data/backups/qpstempc-link-auto-2026-11-29T15-49-38-183Z.sqlite
```

### 3.3 Controlled Preservation Procedure (Execute ONLY After Management Destination Approval)

1. Provision an access-controlled, read-only/WORM-capable destination directory outside `/app/applet`, outside `data/backups/`, and outside `/tmp` (e.g., an authorized cooperative off-host archive bucket or restricted governance server path `<AUTH_ARCHIVE_DIR>/INC-DB-001/`).
2. Copy (never move, rename, or modify) all three original files preserving timestamps (`cp -p`):
   - `qpstempc-link-auto-2026-11-29T15-03-53-954Z.sqlite`
   - `qpstempc-link-auto-2026-11-29T15-14-00-411Z.sqlite`
   - `qpstempc-link-auto-2026-11-29T15-49-38-183Z.sqlite`
3. Compute `sha256sum` on every copied destination file and verify 100% exact match against the manifest above (and verify source hashes remain unchanged).
4. Write the verified manifest + transfer log (source path, destination path, sizes, UTC timestamps, SHA-256 verification results) alongside the copies and apply read-only permissions (`chmod 444` / immutable object lock) per management authorization.
5. Verify the destination is excluded from any application backup retention or temporary cleanup jobs.

---

## 4. WP-4 — COMPANION UPLOAD RECOVERY INVESTIGATION

Read-only searches across the workspace application directory, `data/uploads/`, `data/backups/`, `/tmp`, and `/var/tmp` returned **zero matching files** for all eight companion upload fixtures referenced inside the surviving baseline backups. No replacement PDFs or PNGs were generated or fabricated.

| # | Expected Stored Filename | Referencing Table & Record | Expected Directory | Expected Size | Expected SHA-256 (from DB) | Copy Found? | Classification |
|---:|---|---|---|---:|---|---|---|
| 1 | `test-DOC-2026-0001-v1.pdf` | `document_versions.id=1` (`DOC-2026-0001` v1) | `data/uploads/` | `764` B | `e8c344cd1c143acb3d47a1f22fe8debaeb0886bf99f30d414c0aec3fc99ae190` | **No** | **`UNRECOVERED`** |
| 2 | `test-DOC-2026-0001-v2.pdf` | `document_versions.id=2` (`DOC-2026-0001` v2) | `data/uploads/` | `836` B | `9b981065b859fa8463e45033c81ce8be57fa7b9966d30b890835731201832651` | **No** | **`UNRECOVERED`** |
| 3 | `test-DOC-2026-0002-v1.pdf` | `document_versions.id=3` (`DOC-2026-0002` v1) | `data/uploads/` | `747` B | `9ced6a74dc03985195734582370b68fa8733ed7244df889bc60659a0573b9f01` | **No** | **`UNRECOVERED`** |
| 4 | `test-DOC-2026-0003-v1.pdf` | `document_versions.id=4` (`DOC-2026-0003` v1) | `data/uploads/` | `781` B | `bc9556d9df1b2f5a64c847b2613c1881c0a2adf0f62d0dd1c9ce514e1a3a7cca` | **No** | **`UNRECOVERED`** |
| 5 | `test-DOC-2026-0004-v1.pdf` | `document_versions.id=5` (`DOC-2026-0004` v1) | `data/uploads/` | `709` B | `db1938c9b4615736a3d584c193fa348eaaa747bfaaea2d8ee7573556502cbcb3` | **No** | **`UNRECOVERED`** |
| 6 | `test-DOC-2026-0005-v1.pdf` | `document_versions.id=6` (`DOC-2026-0005` v1) | `data/uploads/` | `716` B | `288c655ca187e1ba8d9307f4853ecbcbb362301b3a635ded97a5a435732340b1` | **No** | **`UNRECOVERED`** |
| 7 | `test-portal-payslip-CONV-2026-0004.pdf` | `member_conversation_attachments.id=1` (`CONV-2026-0004`) | `data/uploads/portal/` | `894` B | `848a9e777ad4f70f0bbb6d5aab4de8f2603ffa8c84f598ab74c7490a6aa5a2e6` | **No** | **`UNRECOVERED`** |
| 8 | `test-portal-id-sample-CONV-2026-0004.png` | `member_conversation_attachments.id=2` (`CONV-2026-0004`) | `data/uploads/portal/` | `70` B | `6b7fa434f92a8b80aab02d9bf1a12e49ffcae424e4013a1c4f68b67e3d2bbcd0` | **No** | **`UNRECOVERED`** |

- **Origin Note (Verified Fact):** Code inspection of `scripts/seed-test-data.ts` (e.g., line 910) confirms these eight files were synthetic test fixtures created by the synthetic seed script, not real member documents. However, their binary files were removed from `data/uploads/` and `data/uploads/portal/` at `2026-11-29 16:16:34 UTC` and remain **`UNRECOVERED`** in this sandbox.

---

## 5. 2026-11-30 INCIDENT ADDENDUM (REPORTED IN `WP-41` — `LINK-WP-41-R2` CORRECTION)

Following the November 29, 2026 forensic inventory recorded in Sections 1–4 above, **`WP-41`** (`2026-11-30`) reported the following subsequent sandbox state change (retained with explicit attribution; no fresh database reads or writes were performed during `LINK-WP-41-R2`):

1. **Sandbox Container Recycle (`2026-11-30 00:05–00:08 UTC`, reported in `WP-41`):** The ephemeral sandbox container recycled after the November 29 session.
2. **Three Historically Verified Backups Reported Absent from Sandbox:** All three `1,302,528`-byte automated backups documented in Section 2.1 (`qpstempc-link-auto-2026-11-29T15-03-53-954Z.sqlite`, `15-14-00-411Z`, and `15-49-38-183Z`) were subsequently reported **absent** from `/app/applet/data/backups/`. Their authoritative status is **`HISTORICALLY VERIFIED — SUBSEQUENTLY REPORTED ABSENT FROM SANDBOX — EXTERNAL RECOVERY UNVERIFIED.`** They are **not** classified as permanently lost because external/off-sandbox or platform-held copies remain unverified.
3. **Post-Recycle Disposable Development Database Created:** During post-recycle server startup, a fresh empty `1,228,800`-byte disposable development database (`00:07:59 UTC`) and an empty automated backup `qpstempc-link-auto-2026-11-30T00-08-04-476Z.sqlite` (`00:08:04 UTC`) were created. Both are strictly **EXCLUDED — NOT A RECOVERY SOURCE**.
4. **Unchanged Unrecovered Artifacts:**
   - Original protected baseline DB (`1,302,528` B, SHA-256 `f2e4fdbda328bcdb95e03f7340fa1e168ca9fc83f91368ca278b47447ff2af4e`) and paired WAL (`181,312` B, SHA-256 `c82ffb30f719a9ea03b01af59e5e0f108449f815706d647bc864d989cf26e46e`) remain **`NOT LOCATED`**.
   - All eight synthetic companion upload fixtures in Section 4 remain **`UNRECOVERED`**.
   - **No external backup copy has been verified** (`External copies exist: UNVERIFIED`).
5. **Consolidated Reference Package:** See [`docs/incident-recovery/README.md`](../incident-recovery/README.md), [`BACKUP_INVENTORY.md`](../incident-recovery/BACKUP_INVENTORY.md), [`SHA256_MANIFEST.txt`](../incident-recovery/SHA256_MANIFEST.txt), [`RECOVERY_OPTIONS.md`](../incident-recovery/RECOVERY_OPTIONS.md), and [`PRESERVATION_STATUS.md`](../incident-recovery/PRESERVATION_STATUS.md).

---

**Preservation Gate Status:** **`PRESERVATION PENDING — ORGANIZATIONAL DESTINATION ACCESS NOT YET PROVISIONED.`**  
**Database Restoration Authorization:** **NOT AUTHORIZED**  
**Control Gap (`QA-D-011`):** **OPEN**  
**Production Deployment Authorization:** **NOT AUTHORIZED**
