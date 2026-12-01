# QPSTEMPC LINK — Database Recovery Options (`INC-DB-001`)

**Work Package Reference:** `LINK-WP-41-R2`  
**Preservation Status:** **`PRESERVATION PENDING — ORGANIZATIONAL DESTINATION ACCESS NOT YET PROVISIONED.`**  
**Database Restoration Status:** **`NOT AUTHORIZED`**  
**Approval Notice:** **No recovery option (A, B, or C) is approved or executed by `LINK-WP-41-R2`.** Explicit, separate Project Owner authorization is required before any external recovery, restoration, or baseline re-initialization occurs.

---

## Option A — Original Baseline Recovery (External Search)

- **Description:** Search authorized holdings outside the development sandbox (Project Owner workstations, organizational cloud drive, independent secured storage, or off-host archives) for an independently retained copy of:
  - `data/qpstempc_link.sqlite` (`1,302,528` B, SHA-256 `f2e4fdbda328bcdb95e03f7340fa1e168ca9fc83f91368ca278b47447ff2af4e`),
  - paired `data/qpstempc_link.sqlite-wal` (`181,312` B, SHA-256 `c82ffb30f719a9ea03b01af59e5e0f108449f815706d647bc864d989cf26e46e`), and
  - the eight companion synthetic upload files from `data/uploads/` and `data/uploads/portal/`.
- **Conditions:** Verify exact SHA-256 hashes, `PRAGMA integrity_check`, and `PRAGMA foreign_key_check` in an isolated recovery environment before any restoration; preserve verified copies to organizational cloud drive and independent secured storage first.
- **Risks:** External availability is **UNVERIFIED**; restoring a WAL-mode `.sqlite` without its matching `-wal` sidecar risks losing uncheckpointed state or corrupting pages.

---

## Option B — Controlled Restoration from Historical `15:49` Backup

- **Candidate:** `qpstempc-link-auto-2026-11-29T15-49-38-183Z.sqlite` (`1,302,528` B, SHA-256 `21ed9815de6ebea792379814f71f75085a22af36d495eab1a75e9cbd639339de`).
- **Authoritative Status:** **`HISTORICALLY VERIFIED — SUBSEQUENTLY REPORTED ABSENT FROM SANDBOX — EXTERNAL RECOVERY UNVERIFIED.`**
- **Historical Verification (`2026-11-29`, `docs/QA/39`):** Passed `PRAGMA integrity_check = ok`, `0` FK violations, complete schema `v1–v23` (`133` tables), and `131/133` logical tables identical to the `15:03` and `15:14` snapshots (not byte-identical to the original baseline).
- **Current Sandbox Availability Constraint (CRITICAL):** **This option is currently BLOCKED from the inspected sandbox** because the `15:49` backup (along with the `15:03` and `15:14` backups) was subsequently reported absent in `WP-41` following the `2026-11-30` sandbox container recycle.
- **Feasibility Condition:** Option B becomes feasible **only** if an external or platform-held copy of `qpstempc-link-auto-2026-11-29T15-49-38-183Z.sqlite` (or either sibling `1,302,528`-byte backup) is located, independently verified against `SHA256_MANIFEST.txt`, preserved in organizational cloud drive and independent secured storage, and restored inside an isolated recovery environment under explicit authorization.
- **Additional Risks:** Eight synthetic companion upload fixtures (`document_versions` and `member_conversation_attachments`) remain **`UNRECOVERED`**; downloading those records would fail with `404` unless synthetic fixture reconstruction or explicit waiver is separately authorized.

---

## Option C — Retire Disposable Development Dataset & Establish a Clean Controlled Baseline

- **Description:** Retire the displaced November 22–27 synthetic development dataset (unrecovered in sandbox) **only after** a documented external search confirms no external recovery copy is needed or available and the Project Owner issues formal written authorization.
- **Conditions:**
  1. Complete and document the external search for Options A and B.
  2. Obtain explicit Project Owner authorization to retire the synthetic development dataset.
  3. Initialize a fresh controlled baseline in an isolated environment (not the ad-hoc disposable dev DB auto-created during container boot) with deterministic synthetic test-data setup (`scripts/seed-test-data.ts` or approved bootstrap).
  4. Immediately capture a **paired database-plus-uploads DR archive** (`.tar.gz` with `database.sqlite`, `uploads/`, and `manifest.json`), verify its SHA-256 manifest, and preserve independent copies in organizational cloud drive and independent secured storage.
  5. Separately authorize `QA-D-011` hardening (`CTRL-01`–`CTRL-04`: automated paired `.tar.gz` backups, fail-closed missing-DB startup guard, baseline isolation).
- **Risks:** Does not restore November 22–27 synthetic workspace audit logs into the active development database (acceptable if documented under `INC-DB-001` closure and approved by Project Owner).

---

## Summary Decision Gate

| Option | Current Sandbox Feasibility | External Recovery Required? | Restoration Authorized? |
|---|---|---|---|
| **Option A** (Original Baseline + WAL + Uploads) | Blocked in sandbox | Yes (unverified) | **NO** |
| **Option B** (Historical `15:49` Backup) | **Blocked in sandbox** *(reported absent in WP-41)* | Yes (external/platform copy, unverified) | **NO** |
| **Option C** (Clean Controlled Baseline + Paired Backup) | Requires Project Owner sign-off after external search | External search documentation required first | **NO** |
