# QPSTEMPC LINK — Database Preservation Status (`INC-DB-001`)

**Work Package Reference:** `LINK-WP-41-R2`  
**Authoritative Preservation Status:**

> **`PRESERVATION PENDING — ORGANIZATIONAL DESTINATION ACCESS NOT YET PROVISIONED.`**

---

## 1. Current Verified Governance & Storage Status

- **Organizational Cloud Drive:** Exists as a designated backup destination, but is **not accessible** from the development environment.
- **Independent Secured Storage:** Exists as a designated backup destination, but is **not accessible** from the development environment.
- **GitHub Role Boundary:** GitHub preserves **non-sensitive incident documentation only**. It does **not** store SQLite database binaries, WAL/SHM sidecars, or backup archives, and **GitHub documentation preservation does not constitute database backup preservation**.
- **External Backup Verification:** **No external backup copy has been verified** (`External copies exist: UNVERIFIED`).
- **Original Baseline (`f2e4fdbd...` + `-wal` `c82ffb30...`):** Remains **`NOT LOCATED`**.
- **Eight Synthetic Companion Uploads:** Remain **`UNRECOVERED`**.
- **Database Restoration:** **`NOT AUTHORIZED`** (not executed).
- **Control Gap (`QA-D-011`):** **`OPEN`** (unremediated).
- **Production Deployment:** **`NOT AUTHORIZED`**.

---

## 2. Explicit Distinction: Historical Evidence vs. Current State

| Evidence Category | Timeframe / Attribution | Status Classification |
|---|---|---|
| Read-only SQLite integrity (`ok`), FK (`0` violations), and 133-table logical comparison (`131/133` identical) on the three `1,302,528`-byte backups (`15-03-53`, `15-14-00`, `15-49-38`) | Directly verified on `2026-11-29` (`docs/QA/38`, `docs/QA/39`) | **Historical Verified Result** |
| Absence of the three `1,302,528`-byte backups from `/app/applet/data/backups/` and creation of a fresh `1,228,800`-byte empty DB (`00:07:59 UTC`) + empty auto-backup (`00:08:04 UTC`) after container recycle | Reported finding from `WP-41` (`2026-11-30 00:05–00:15 UTC`) | **Reported Finding from WP-41 (Attribution Retained)** |
| Existence of off-sandbox copies of the original DB, paired WAL, three `2026-11-29` backups, or eight synthetic uploads | Outside development environment | **Unverified** |
| Exact root trigger of the initial `2026-11-29 16:16:34–16:16:37 UTC` database and upload disappearance | Prior to `WP-41` (`docs/QA/40`) | **UNKNOWN** *(not conflated with the separate `2026-11-30` container recycle)* |

---

## 3. Outstanding Actions Required Before Incident Closure (`G-INC-01`)

1. **External Search (Project Owner / MIS):** Search organizational cloud drive, independent secured storage, maintainer workstations, and platform infrastructure snapshots for the original baseline (`f2e4fdbd...` + `-wal` `c82ffb30...`) or any of the three historical `1,302,528`-byte backups (`4617be2a...`, `80337beb...`, `21ed9815...`).
2. **Independent Preservation (If Found Externally):** Verify SHA-256 hashes against [`SHA256_MANIFEST.txt`](./SHA256_MANIFEST.txt) and preserve immutable copies in both organizational cloud drive and independent secured storage.
3. **Recovery Option Authorization:** Project Owner to formally select and authorize Option A, Option B (only if an external/platform copy is recovered), or Option C (`RECOVERY_OPTIONS.md`).
4. **Control Hardening Authorization (`QA-D-011`):** Separately authorize `CTRL-01`–`CTRL-04` (`docs/QA/40`) to migrate automated backups to paired `.tar.gz` archives (`database + uploads + manifest`) and enforce fail-closed startup when an expected database is missing.
