# QPSTEMPC LINK — Database & Upload Forensic Backup Inventory (`INC-DB-001`)

**Work Package Reference:** `LINK-WP-41-R2`  
**Preservation Status:** **`PRESERVATION PENDING — ORGANIZATIONAL DESTINATION ACCESS NOT YET PROVISIONED.`**  
**Evidence Boundary:** All hashes and SQLite verification results below are **historical forensic records** from `docs/QA/27`, `docs/QA/30`, `docs/QA/38`, `docs/QA/39`, and `WP-41`. No fresh database access or current filesystem verification was performed in `LINK-WP-41-R2`.

---

## 1. Original Protected Database Baseline

| Artifact | Documented Size | Documented SHA-256 | Current Status |
|---|---:|---|---|
| Original protected database (`data/qpstempc_link.sqlite`) | `1,302,528` bytes | `f2e4fdbda328bcdb95e03f7340fa1e168ca9fc83f91368ca278b47447ff2af4e` | **`NOT LOCATED`** |
| Original paired WAL (`data/qpstempc_link.sqlite-wal`) | `181,312` bytes | `c82ffb30f719a9ea03b01af59e5e0f108449f815706d647bc864d989cf26e46e` | **`NOT LOCATED`** |

*(Source: `docs/QA/27_WAVE_1_FINAL_GATE_REVALIDATION.md` line 39; `docs/QA/30_REGRESSION_AND_RELEASE_EVIDENCE.md` line 101.)*

---

## 2. Three Historical Recovery Candidates (`1,302,528` Bytes Each)

All three automated SQLite backup files below were verified read-only (`?mode=ro&immutable=1`) on November 29, 2026 (`docs/QA/38`, `docs/QA/39`) and subsequently reported absent from the sandbox in `WP-41` following the `2026-11-30` container recycle. They are **not** classified as permanently lost because external/off-sandbox or platform-held copies remain unverified.

| Filename | Size | SHA-256 | Historical Verification (`2026-11-29`) | Authoritative Status |
|---|---:|---|---|---|
| `qpstempc-link-auto-2026-11-29T15-03-53-954Z.sqlite` | `1,302,528` B | `4617be2a26f7b60a64859b02ca32dc6124a8a0cf7d5db168c810cce245575f1a` | Integrity (`ok`) and FK (`0` violations) checks passed; `v1–v23` | **`HISTORICALLY VERIFIED — SUBSEQUENTLY REPORTED ABSENT FROM SANDBOX — EXTERNAL RECOVERY UNVERIFIED.`** |
| `qpstempc-link-auto-2026-11-29T15-14-00-411Z.sqlite` | `1,302,528` B | `80337beb86baf95b6f9c7afda5cc5954f92bc7167c087ab9865c5bf488cc1625` | Integrity (`ok`) and FK (`0` violations) checks passed; `v1–v23` | **`HISTORICALLY VERIFIED — SUBSEQUENTLY REPORTED ABSENT FROM SANDBOX — EXTERNAL RECOVERY UNVERIFIED.`** |
| `qpstempc-link-auto-2026-11-29T15-49-38-183Z.sqlite` | `1,302,528` B | `21ed9815de6ebea792379814f71f75085a22af36d495eab1a75e9cbd639339de` | Integrity (`ok`) and FK (`0` violations) checks passed; `v1–v23`; **historical leading recovery candidate** (not byte-identical to original baseline) | **`HISTORICALLY VERIFIED — SUBSEQUENTLY REPORTED ABSENT FROM SANDBOX — EXTERNAL RECOVERY UNVERIFIED.`** |

### Historical 133-Table Logical Comparison (`2026-11-29`, `docs/QA/39`)
- **Schema Structure:** Identical 133-table `sqlite_master` DDL digest (`c6bef9e483711672f286da0f64390eae5f1f298a2000967fac8a89bac83ffe7a`) across all three backups (`318` pages × `4,096` B = `1,302,528` B, `journal_mode = delete`, `PRAGMA user_version = 0`, `schema_migrations = v1–v23`).
- **Logical Row Identity:** **`131 / 133` tables were identical row-for-row** across all three backups (including `19` staff users, `8` member accounts, `17` audit logs, `1` loan assessment, `11` member conversations, `24` conversation messages, `6` internal messages, `5` documents, `6` document versions, `2` conversation attachments, `9` requests, `8` tasks, `5` projects, `14` broadcast contacts, and `2` historical `backup_records`).
- **Exact Observed Differences (`2 / 133` tables):**
  1. `schema_migrations`: identical `v1–v20`; differed only in `applied_at` timestamps for `v21–v23` (`15:03:48` / `15:13:55` / `15:49:32`).
  2. `notifications`: identical `46` rows; differed only in `created_at` timestamps on `14` scheduler SLA alert rows (`id = 33..46`: `15:03:53` / `15:14:00` / `15:49:38`).
- **Byte-Level Identity Note:** None of the three historical candidates was byte-identical to each other or to the original protected baseline (`f2e4fdbd...`).

---

## 3. Excluded Disposable Development Databases (**NOT A RECOVERY SOURCE**)

The following empty `1,228,800`-byte development databases (`0` users, `0` members, static schema seed only) are strictly **excluded** from recovery candidates:

| Artifact | Size | Documented SHA-256 | Classification |
|---|---:|---|---|
| `qpstempc-link-auto-2026-11-29T16-16-42-995Z.sqlite` | `1,228,800` B | `2074431da39fa179603085a02db9444ae7e130872c8d80093d0ffb77f6fb94d5` | **EXCLUDED — NOT A RECOVERY SOURCE** *(Empty disposable dev DB auto-backup)* |
| Active `data/qpstempc_link.sqlite` (`2026-11-29 16:16:43 UTC` state) | `1,228,800` B | `fbfc27f40422ac24dd6a7bcf0995cd1e153dadae4ea534d56f65ec6467f0604c` | **EXCLUDED — NOT A RECOVERY SOURCE** *(Clean disposable dev DB)* |
| Active `data/qpstempc_link.sqlite` (`2026-11-29 16:35:36 UTC` post-restart state) | `1,228,800` B | `6ba203fc4cb76dd31bfbef65a3ad98093404aa0b5074a7bb29b2dd067a792317` | **EXCLUDED — NOT A RECOVERY SOURCE** *(Post-restart checkpointed disposable dev DB)* |
| Post-recycle `data/qpstempc_link.sqlite` & `qpstempc-link-auto-2026-11-30T00-08-04-476Z.sqlite` *(reported in WP-41)* | `1,228,800` B | *(Not hashed in WP-41 / WP-41-R2 — no DB access performed)* | **EXCLUDED — NOT A RECOVERY SOURCE** *(Post-recycle empty disposable dev DB)* |

---

## 4. Missing Companion Upload Fixtures (`8 / 8 UNRECOVERED`)

Based on the November 29 forensic inventory (`docs/QA/38` §4), all eight synthetic QA upload fixtures referenced inside the `1,302,528`-byte backups were absent from `data/uploads/` and `data/uploads/portal/` and remain **`UNRECOVERED`**:

| # | Expected Stored Filename | Referencing Table & Record | Expected Directory | Expected Size | Expected SHA-256 (from DB Metadata) | Status |
|---:|---|---|---|---:|---|---|
| 1 | `test-DOC-2026-0001-v1.pdf` | `document_versions.id=1` (`DOC-2026-0001` v1) | `data/uploads/` | `764` B | `e8c344cd1c143acb3d47a1f22fe8debaeb0886bf99f30d414c0aec3fc99ae190` | **`UNRECOVERED`** |
| 2 | `test-DOC-2026-0001-v2.pdf` | `document_versions.id=2` (`DOC-2026-0001` v2) | `data/uploads/` | `836` B | `9b981065b859fa8463e45033c81ce8be57fa7b9966d30b890835731201832651` | **`UNRECOVERED`** |
| 3 | `test-DOC-2026-0002-v1.pdf` | `document_versions.id=3` (`DOC-2026-0002` v1) | `data/uploads/` | `747` B | `9ced6a74dc03985195734582370b68fa8733ed7244df889bc60659a0573b9f01` | **`UNRECOVERED`** |
| 4 | `test-DOC-2026-0003-v1.pdf` | `document_versions.id=4` (`DOC-2026-0003` v1) | `data/uploads/` | `781` B | `bc9556d9df1b2f5a64c847b2613c1881c0a2adf0f62d0dd1c9ce514e1a3a7cca` | **`UNRECOVERED`** |
| 5 | `test-DOC-2026-0004-v1.pdf` | `document_versions.id=5` (`DOC-2026-0004` v1) | `data/uploads/` | `709` B | `db1938c9b4615736a3d584c193fa348eaaa747bfaaea2d8ee7573556502cbcb3` | **`UNRECOVERED`** |
| 6 | `test-DOC-2026-0005-v1.pdf` | `document_versions.id=6` (`DOC-2026-0005` v1) | `data/uploads/` | `716` B | `288c655ca187e1ba8d9307f4853ecbcbb362301b3a635ded97a5a435732340b1` | **`UNRECOVERED`** |
| 7 | `test-portal-payslip-CONV-2026-0004.pdf` | `member_conversation_attachments.id=1` (`CONV-2026-0004`) | `data/uploads/portal/` | `894` B | `848a9e777ad4f70f0bbb6d5aab4de8f2603ffa8c84f598ab74c7490a6aa5a2e6` | **`UNRECOVERED`** |
| 8 | `test-portal-id-sample-CONV-2026-0004.png` | `member_conversation_attachments.id=2` (`CONV-2026-0004`) | `data/uploads/portal/` | `70` B | `6b7fa434f92a8b80aab02d9bf1a12e49ffcae424e4013a1c4f68b67e3d2bbcd0` | **`UNRECOVERED`** |
