# QPSTEMPC LINK — Database Baseline Integrity Incident (INC-DB-001)

**Incident ID:** `INC-DB-001`  
**Work Package Reference:** `LINK-WP-41-R2` (Forensic Documentation Correction & Controlled GitHub Publication)  
**Target Repository:** `MikelangeloC/QPSTEMPC-LINK` (Private; target branch `main` via Pull Request only)  
**Project Owner:** Michael Angelo S. Cabangon  

---

## 1. Incident Overview & Documentation Scope

This directory holds the consolidated, **non-sensitive** forensic documentation package for Post-Wave 1 Database Baseline Integrity Incident **`INC-DB-001`**, recording the disappearance of the previously documented `1,302,528`-byte baseline SQLite database (`data/qpstempc_link.sqlite`) and eight companion synthetic upload fixtures, the November 29, 2026 read-only integrity verification of three surviving automated database backups, and the subsequent November 30, 2026 WP-41 report that those three backups were absent from the sandbox following a container recycle.

- **Scope of This Package:** Non-sensitive forensic documentation, historical SHA-256 verification manifests, recovery options analysis, and preservation status tracking only.
- **Explicit Prohibition Against Binary Database Storage in GitHub:** **No SQLite database files (`.sqlite`), WAL/SHM sidecars (`-wal`, `-shm`), companion upload binaries, or backup archives (`.tar.gz`, `.zip`) may ever be committed, uploaded, or stored in GitHub.** GitHub documentation preservation does **not** constitute database backup preservation. Designated destinations for actual database backup binaries remain the organizational cloud drive and independent secured storage.
- **Non-Resolution Notice:** This documentation package corrects inconsistencies and preserves forensic records only. It does **not** resolve `INC-DB-001`, does **not** recover any database or attachment, and does **not** remediate `QA-D-011`.

---

## 2. Authoritative Status Summary

| Governance Dimension | Authoritative Status |
|---|---|
| **Database Preservation Status** | **`PRESERVATION PENDING — ORGANIZATIONAL DESTINATION ACCESS NOT YET PROVISIONED.`** |
| **Database Restoration Status** | **`NOT AUTHORIZED`** *(No recovery option A, B, or C has been approved or executed)* |
| **Control Gap (`QA-D-011`)** | **`OPEN`** *(Unremediated; requires separate source-code authorization)* |
| **Wave 1 Closure** | **`PENDING`** |
| **Wave 2 Execution** | **`NOT STARTED`** |
| **Production Deployment Status** | **`NOT AUTHORIZED`** |

### Separation of Independent Verification & Recovery Activities
Passing or documenting one stage below does **not** establish completion of any other stage:
1. **Backup Integrity Verification** — Historical read-only SQLite `PRAGMA integrity_check` and `PRAGMA foreign_key_check` (`COMPLETE` on `2026-11-29` for the three `1,302,528`-byte backups; see `docs/QA/39`).
2. **Logical Consistency Verification** — Historical 133-table schema DDL and row-digest comparison (`COMPLETE` on `2026-11-29`; `131/133` tables identical row-for-row; NOT byte-identical to original baseline).
3. **Independent Preservation** — Verified copy of backup binaries into organizational cloud drive and independent secured storage (`NOT COMPLETE` — `PRESERVATION PENDING — ORGANIZATIONAL DESTINATION ACCESS NOT YET PROVISIONED.`).
4. **Actual Database Restoration** — Controlled execution of Option A, B, or C in an isolated recovery environment (`NOT EXECUTED / NOT AUTHORIZED`).
5. **Application Recovery Validation** — End-to-end functional, attachment, and audit verification post-restoration (`NOT EXECUTED / NOT AUTHORIZED`).

---

## 3. Incident-Recovery Document Index

| File | Purpose |
|---|---|
| [`README.md`](./README.md) | Incident overview, scope, binary storage prohibition, authoritative status, and cross-reference index |
| [`BACKUP_INVENTORY.md`](./BACKUP_INVENTORY.md) | Original baseline hashes, three historical `1,302,528`-byte recovery candidates, 133-table historical comparison, eight unrecovered synthetic uploads, and excluded disposable development databases |
| [`SHA256_MANIFEST.txt`](./SHA256_MANIFEST.txt) | Historical forensic SHA-256 reference manifest (NOT a current filesystem verification manifest) |
| [`RECOVERY_OPTIONS.md`](./RECOVERY_OPTIONS.md) | Management recovery Options A, B, and C, current feasibility constraints, risks, and approval prerequisites |
| [`PRESERVATION_STATUS.md`](./PRESERVATION_STATUS.md) | Current preservation status, historical-vs-current evidence distinction, and remaining actions |

---

## 4. Authoritative QA Cross-References

- [`docs/QA/37_PUBLIC_LOAN_ESTIMATOR_REGRESSION.md`](../QA/37_PUBLIC_LOAN_ESTIMATOR_REGRESSION.md) — Public Loan Estimator Revision Regression (`PASS — PUBLIC LOAN ESTIMATOR CODE REVISION ONLY`; §4.2 corrected for `INC-DB-001`)
- [`docs/QA/38_DATABASE_PRESERVATION_AND_EVIDENCE_INVENTORY.md`](../QA/38_DATABASE_PRESERVATION_AND_EVIDENCE_INVENTORY.md) — Database Preservation & Evidence Inventory (with `2026-11-30` WP-41 container-recycle addendum)
- [`docs/QA/39_BACKUP_INTEGRITY_AND_RECOVERY_OPTIONS.md`](../QA/39_BACKUP_INTEGRITY_AND_RECOVERY_OPTIONS.md) — Backup Integrity Verification & Recovery Options Analysis
- [`docs/QA/40_DATABASE_INCIDENT_ROOT_CAUSE_ASSESSMENT.md`](../QA/40_DATABASE_INCIDENT_ROOT_CAUSE_ASSESSMENT.md) — Database Incident Root Cause & Control Assessment (`QA-D-011`)
- [`docs/QA/23_DEFECT_REGISTER.md`](../QA/23_DEFECT_REGISTER.md) — Consolidated Defect & Compliance Register (`v2.0`, `INC-DB-001`, `QA-D-011`)
- [`docs/QA/31_FINAL_MANAGEMENT_GATE_CHECKLIST.md`](../QA/31_FINAL_MANAGEMENT_GATE_CHECKLIST.md) — Final Management Gate Checklist (`v1.5`, Gate `G-INC-01`)
