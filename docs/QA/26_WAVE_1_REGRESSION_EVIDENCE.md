# QPSTEMPC LINK — WAVE 1 REGRESSION & VERIFICATION EVIDENCE

**Document Version:** 1.0  
**Date:** 2026-11-29  
**Canonical Audit Baseline Commit:** `920c118c06c3b51566e9602b92cc2ad147f32303`  
**Initial Verified Source Fingerprint (117 files):** `ac4278f7d5cff69af01552ebdee9a91f6f505b265b7fbede805839e5ab6dbcbf`  
**Final Wave 1 Source Fingerprint (119 files):** `176f3af2ae78c0aca022a93557d7b535a3bc996b83488eb155cc430f2413bdbd`  
**Companion Report:** `docs/QA/25_WAVE_1_REMEDIATION_REPORT.md`

---

## 1. BUILD & STATIC TYPECHECK VERIFICATION

| Verification Tool / Command | Result | Details |
|---|---|---|
| `compile_applet` (`npm run build`) | **PASS** | Production Vite + TypeScript bundle compiled cleanly (`Build succeeded - the applet is compiled`). |
| `lint_applet` (`tsc --noEmit`) | **PASS** | Zero TypeScript errors across client, server, and shared modules (`exit code 0`). |

---

## 2. FULL VITEST SUITE EXECUTION MATRIX (`npx vitest run`)

**Summary Counts:**
- **Test Files Discovered:** 20 (17 untouched pre-existing baseline suites + 3 new Wave 1 regression suites)
- **Test Files Executed:** 20
- **Test Files Passed:** **18** (`100%` of new Wave 1 suites: `3/3`; `15/17` untouched baseline suites)
- **Test Files Failed:** **2** (both untouched pre-remediation legacy suites failing solely due to enforced `QA-C-003` cross-department `dept_head` blocking)
- **Individual Tests:** **110 discovered, 110 executed, 106 PASSED, 4 FAILED, 0 skipped, 0 blocked**

### 2.1 Wave 1 New Regression Suites (3/3 Files, 19/19 Tests PASSED)

| Test Suite File | Work Package | Defect Coverage | Tests | Outcome |
|---|---|---|---:|---|
| `tests/wave1-wp01-security.test.ts` | WP-01 | `QA-C-001`, `QA-C-002`, `QA-C-003`, `QA-C-004`, `QA-C-005`, `QA-C-006`, `QA-C-007` | 7 / 7 | **PASS** |
| `tests/wave1-wp02-financial.test.ts` | WP-02 | `QA-B-001`, `QA-B-002A`, `QA-B-002C`, `QA-B-003` (+ VSATM/PDC unchanged & NPV oracle) | 5 / 5 | **PASS** |
| `tests/wave1-wp03-backup-dr.test.ts` | WP-03 | `QA-D-001` (all 9 isolated backup/verify/restore/tamper/legacy/rollback scenarios) | 7 / 7 | **PASS** |

### 2.2 Untouched Baseline Suites (15/17 Files PASSED; 2/17 Expected `QA-C-003` Fixture Mismatches)

| Baseline Test File (Untouched) | Outcome | Notes |
|---|---|---|
| `tests/auth-and-security.test.ts` | **PASS (6/6)** | Zero regressions |
| `tests/broadcasts.test.ts` | **PASS** | Zero regressions |
| `tests/dormitel-booking.test.ts` | **PASS (5/5)** | Zero regressions after WP-01 & WP-02 |
| `tests/loan-calculator.test.ts` | **PASS (13/13)** | Zero regressions after WP-02 APDS/OTC/EIR remediation |
| `tests/phase1-audit-hardening.test.ts` | **PASS** | Zero regressions |
| `tests/phase2-messaging-and-ops.test.ts` | **PASS (3/3)** | Zero regressions after WP-01 & WP-03 |
| `tests/phase2-realtime-bulk-and-offline.test.ts` | **PASS** | Zero regressions after WP-01 WS & offline queue hardening |
| `tests/priority1-gaps.test.ts` | **PASS** | Zero regressions |
| `tests/priority2-dormitel-ops.test.ts` | **PASS (2/2)** | Zero regressions |
| `tests/priority3-estimator-and-cms-media.test.ts` | **PASS (4/4)** | Zero regressions (public estimator untouched) |
| `tests/security-remediation.test.ts` | **PASS** | Zero regressions |
| `tests/seo-aeo-geo.test.ts` | **PASS (4/4)** | Zero regressions |
| `tests/service-applications-and-comakers.test.ts` | **PASS** | Zero regressions |
| `tests/web-content-manager.test.ts` | **PASS (3/3)** | Zero regressions |
| *(remaining passing baseline suite)* | **PASS** | Zero regressions |
| `tests/member-portal-e2e.test.ts` | **FAIL (3 assertions)** | **Expected `QA-C-003` fixture mismatch:** Line 413 (`teresa.mem@qpstempc.org`, `dept_head` in `MEM`) calls `POST /api/internal/member-comms/conversations/:id/assign` on a `LON` conversation → now properly returns `403 Forbidden`. Lines 590 (`409` open-ticket cap) & 954 (missing transferred thread) are direct cascades of line 413 aborting test #2. |
| `tests/operations-workflows.test.ts` | **FAIL (1 assertion)** | **Expected `QA-C-003` fixture mismatch:** Line 340 (`head.loans@qpstempc.org`, `dept_head` in `LON`) calls `POST /api/departments/supplies/items` (`SUP` inventory) → now properly returns `403 Forbidden`. |

---

## 3. WP-02 INDEPENDENT MATHEMATICAL ORACLE & PRODUCT VERIFICATION EVIDENCE

### 3.1 Product Surcharge Configuration Check (Direct Engine Output)
```json
{
  "APDS":  { "name": "Regular Loan - APDS",  "surcharge": 0   },
  "VSATM": { "name": "Regular Loan - VSATM", "surcharge": 200 },
  "PDC":   { "name": "Regular Loan - PDC",   "surcharge": 200 }
}
```

### 3.2 Non-APDS Preservation Verification (`LEGACY-REGULAR-VSATM` & `LEGACY-REGULAR-PDC`, ₱100,000 / 24m)
```json
{ "productId": "LEGACY-REGULAR-VSATM", "monthlyAmortization": 5166.67, "netProceeds": 91500, "totalOtcCharges": 1300 }
{ "productId": "LEGACY-REGULAR-PDC",   "monthlyAmortization": 5166.67, "netProceeds": 91500, "totalOtcCharges": 1300 }
```
*Confirmed: Both non-APDS products retain their `+₱200/month` surcharge (`monthlyAmortization = ₱5,166.67`) and properly separate OTC Filing Fee + MRI (`₱1,300`) from `netProceeds` (`₱91,500`).*

### 3.3 Exact APDS Calculation & Dual-Scenario EIR Outputs (`₱100,000` Principal)
Every solved monthly IRR $r_m$ was checked against an independent NPV oracle:
$$\text{NPV}(r_m) = C_0 - \sum_{t=1}^{n} \frac{P}{(1 + r_m)^t}, \quad |\text{NPV}(r_m)| < \text{₱}0.02$$

```json
{"term":12,"rate":7.5,"beforeM":8875.74,"afterM":8675.74,"beforeTot":106508.88,"afterTot":104108.88,"overchargeRemoved":2400,"netProceeds":92000,"otcFiling":100,"otcMri":600,"totalOtc":700,"netCashAfterOtc":91300,"scenA_t0":94000,"scenA_nom":19.2901,"scenA_ear":21.0904,"scenB_t0":91300,"scenB_nom":24.9595,"scenB_ear":28.0223}
{"term":24,"rate":9.0,"beforeM":4768.47,"afterM":4568.47,"beforeTot":114443.28,"afterTot":109643.28,"overchargeRemoved":4800,"netProceeds":92000,"otcFiling":100,"otcMri":1200,"totalOtc":1300,"netCashAfterOtc":90700,"scenA_t0":94000,"scenA_nom":15.24,"scenA_ear":16.3509,"scenB_t0":90700,"scenB_nom":18.9185,"scenB_ear":20.6482}
{"term":36,"rate":9.66,"beforeM":3410.78,"afterM":3210.78,"beforeTot":122788.08,"afterTot":115588.08,"overchargeRemoved":7200,"netProceeds":92000,"otcFiling":100,"otcMri":1800,"totalOtc":1900,"netCashAfterOtc":90100,"scenA_t0":94000,"scenA_nom":13.958,"scenA_ear":14.8865,"scenB_t0":90100,"scenB_nom":16.9659,"scenB_ear":18.3493}
{"term":48,"rate":9.66,"beforeM":2719.96,"afterM":2519.96,"beforeTot":130558.08,"afterTot":120958.08,"overchargeRemoved":9600,"netProceeds":92000,"otcFiling":100,"otcMri":2400,"totalOtc":2500,"netCashAfterOtc":89500,"scenA_t0":94000,"scenA_nom":12.9609,"scenA_ear":13.7592,"scenB_t0":89500,"scenB_nom":15.6395,"scenB_ear":16.8107}
{"term":60,"rate":9.66,"beforeM":2308.01,"afterM":2108.01,"beforeTot":138480.60,"afterTot":126480.60,"overchargeRemoved":12000,"netProceeds":92000,"otcFiling":100,"otcMri":3000,"totalOtc":3100,"netCashAfterOtc":88900,"scenA_t0":94000,"scenA_nom":12.3577,"scenA_ear":13.0823,"scenB_t0":88900,"scenB_nom":14.8517,"scenB_ear":15.9055}
```

---

## 4. WP-03 BACKUP & DISASTER RECOVERY 9-SCENARIO EVIDENCE (`DR-01`–`DR-09`)

Executed via `npx vitest run tests/wave1-wp03-backup-dr.test.ts tests/phase2-messaging-and-ops.test.ts` (**2/2 suites, 10/10 Vitest `it()` cases PASS**, where `tests/wave1-wp03-backup-dr.test.ts` executes 7 `it()` cases covering all **9 canonical DR scenarios `DR-01`–`DR-09`**, reconciled 1:1 with `docs/QA/25_WAVE_1_REMEDIATION_REPORT.md` §5.2):

| Scenario ID | Vitest Test Case | Test Assertion | Expected | Observed | Verdict |
|---|---|---|---|---|---|
| **`DR-01`** | `wave1-wp03` Test 1 | Paired `.tar.gz` archive creation (`POST /api/admin/backups`) with live uploaded member PDF in `STORAGE_ROOT/portal/` | `.tar.gz` created, `manifest.json` + `database.sqlite` + `uploads/portal/...`, SHA-256 recorded | `201`, `.tar.gz` archive with valid manifest & 100% file entries | **PASS** |
| **`DR-02`** | `wave1-wp03` Test 1 | Restore verification (`POST /api/admin/backups/:id/verify-restore`) on paired archive | `200`, `integrity_check = ok`, `fk_violations = 0`, all attachments verified | `200`, `passed: true`, `attachmentsVerified >= 1`, `missingAttachments: []` | **PASS** |
| **`DR-03`** | `wave1-wp03` Test 1 | Atomic restore onto clean host (`restoreBackupArchiveAtomically`) | Fresh DB + empty `STORAGE_ROOT` populated atomically | `ok: true`, `format: 'paired_tar_gz'`, `restoredFilesCount >= 1` | **PASS** |
| **`DR-04`** | `wave1-wp03` Test 1 | End-to-end clean-host recovery login + binary attachment download (`GET /api/portal/me/attachments/:id`) | `200`, exact byte-for-byte & SHA-256 match with original uploaded PDF | `200`, `Buffer.compare === 0`, identical SHA-256 | **PASS** |
| **`DR-05`** | `wave1-wp03` Test 2 | Tampered outer archive checksum (`+1` byte appended) | `HTTP 422 CHECKSUM_MISMATCH` on both `verify-restore` and `download` | `422 CHECKSUM_MISMATCH` on both endpoints | **PASS** |
| **`DR-06`** | `wave1-wp03` Test 3 | Corrupt SQLite header with matching outer checksum | Controlled `HTTP 422` (never `500 INTERNAL_ERROR`) | `422` controlled error response | **PASS** |
| **`DR-07`** | `wave1-wp03` Test 4 | Missing referenced attachment file inside archive | Detected via 3-table DB cross-check & rejected with `HTTP 422` | `422` listing missing attachment | **PASS** |
| **`DR-08`** | `wave1-wp03` Tests 5–6 | Legacy single-file `.sqlite` backup backward compatibility | `verify-restore` & `download` succeed (`200`) with `format: 'legacy_sqlite'` | `200`, `passed: true`, legacy download intact | **PASS** |
| **`DR-09`** | `wave1-wp03` Test 7 | Mid-swap atomic restore failure rollback | Target DB and existing `STORAGE_ROOT` restored untouched on swap error | Original target DB & storage bytes 100% preserved | **PASS** |

---

## 5. WP-04 MIGRATION v24 ISOLATED TEMPORARY-DATABASE EVIDENCE (PROPOSAL ONLY)

> **CRITICAL GOVERNANCE NOTICE (WP-5 CLARIFICATION):** The value `"DPO-APPROVED-v1.0"` appearing in the synthetic temp-DB output below is **strictly a SYNTHETIC TEST PLACEHOLDER STRING** used solely to verify `TEXT` column persistence in an ephemeral `/tmp` SQLite sandbox. **No actual Cooperative DPO review or approval has occurred**, no RA 10173 privacy notice text has been finalized, and Migration v24 has **NOT** been authorized or applied to the application codebase (`src/server/db/migrations.ts` remains at schema **v23**).

Executed strictly against ephemeral temp directory `/tmp/qpstempc-w1-wp04-test` (removed immediately after run; `src/server/db/migrations.ts` and `./data/qpstempc_link.sqlite` were NOT modified):

```text
SQLITE_VERSION: 3.54.1
SUPPORTS_DROP_COLUMN_3_35: true
PRE_MIGRATION_SCHEMA: {"v":23,"c":23}
PRE_MIGRATION_BACKUP: {"filename":"qpstempc-link-backup-2026-11-29T10-02-23-340Z-028343.tar.gz","size":56858,"sha256Prefix":"7efaa2a5731b7242"}
POST_MIGRATION_SCHEMA: {"v":24,"c":24}
EXISTING_MEM_ROW_NULL_PROOF: {"reference_code":"MEM-2026-0001","privacy_consent_at":null,"privacy_notice_version":null,"privacy_consent_ip":null,"privacy_consent_user_agent":null}
EXISTING_DRM_ROW_NULL_PROOF: {"booking_code":"DRM-2026-0001","privacy_consent_at":null,"privacy_notice_version":null,"privacy_consent_ip":null,"privacy_consent_user_agent":null}
NEW_MEM_ROW_POPULATED [SYNTHETIC TEST PLACEHOLDER — NOT ACTUAL DPO APPROVAL]: {"reference_code":"MEM-2026-0002","privacy_consent_at":"2026-11-28T15:30:00Z","privacy_notice_version":"DPO-APPROVED-v1.0 [SYNTHETIC_TEST_PLACEHOLDER]","privacy_consent_ip":"203.0.113.10","privacy_consent_user_agent":"Mozilla/5.0 Test"}
NEW_DRM_ROW_POPULATED [SYNTHETIC TEST PLACEHOLDER — NOT ACTUAL DPO APPROVAL]: {"booking_code":"DRM-2026-0002","privacy_consent_at":"2026-11-28T15:31:00Z","privacy_notice_version":"DPO-APPROVED-v1.0 [SYNTHETIC_TEST_PLACEHOLDER]","privacy_consent_ip":"203.0.113.11","privacy_consent_user_agent":"Mozilla/5.0 Test"}
POST_V24_INTEGRITY: {"integrityCheck":[{"integrity_check":"ok"}],"fkViolations":0}
POST_V24_BACKUP_VERIFY: {"passed":true,"integrityCheck":"ok","fkViolations":0}
ROLLBACK_A_DROP_COLUMN: {"schema":{"v":23,"c":23},"remainingPrivacyColsMem":0,"remainingPrivacyColsDrm":0,"integrityCheck":[{"integrity_check":"ok"}]}
ROLLBACK_B_BACKUP_RESTORE: {"ok":true,"schema":{"v":23,"c":23},"memRows":{"c":1},"drmRows":{"c":1}}
```

---

## 6. FILE-LEVEL CHANGE MANIFEST & FINAL SHA-256 HASHES

> *Note on Unified Diff Generation:* Because `.git` is absent in the sandbox and `/tmp/qpstempc-wave1-baseline/` was cleared during the 2026-11-29 container restart, every added/modified file's exact final SHA-256 hash and symbol-level summary of changes are recorded below for direct diffing against canonical GitHub commit `920c118c06c3b51566e9602b92cc2ad147f32303`.

### 6.1 Added Source Files (2)

| File Path | Work Package | Final SHA-256 | Summary of Changes |
|---|---|---|---|
| `src/server/security/rbac.ts` | WP-01 | `cb1d101a5b598a0382790f7e75d27a9cfcf46aa51f0a8201ba21fcc1b7adae08` | Centralized strict server-side RBAC helpers (`isExecutiveOrAdmin`, `isReadOnlyAuditor`, `canManageDormitel`, `canManageMembershipApplications`, `canManageServiceApplication`, `canAccessDepartmentScope`, `canManageDepartmentRecords`, `canAccessMccDepartment`). |
| `src/server/services/backupService.ts` | WP-03 | `1306626358e553bb9b64f6e8bb6d186d26e726b3193bcda212ed69e8d7b4fbae` | Pure-Node POSIX ustar `.tar.gz` paired backup builder (`createPairedBackupArchive`), 3-table attachment verifier (`verifyBackupArtifact` with controlled `422` + legacy `.sqlite` support), and `restoreBackupArchiveAtomically` with rollback. |

### 6.2 Modified Source Files (19)

| File Path | Work Package | Final SHA-256 | Defect IDs & Key Modifications |
|---|---|---|---|
| `src/server/realtime/wsHub.ts` | WP-01 | `109aee80e9160bce9196e4c152e6b6e412c776933bf27f33cf1daa0763e88387` | `QA-C-002`, `QA-C-003`: Immediate socket eviction on role/dept/permission change; strict dept scoping on `dept_head` WS room subscriptions & `internal_note` delivery. |
| `src/server/services/messagingService.ts` | WP-01 | `79b1fee382e1afc84debd2d95b14cdfac67f765ccef42cefddad372277818567` | `QA-C-005`: IPv4-mapped IPv6 hex/dotted blocking, `dns.lookup({ all: true })` SSRF verification, `redirect: 'manual'` hop validation. |
| `src/server/routes/admin.ts` | WP-01, WP-03 | `c4939e6d2fc90491f5c9344396d435395b4c9fabc3575eba55773cab35237f3b` | `QA-C-002` (WS disconnect hooks on user/role/permission updates), `QA-C-005` (DNS-validated integration URL save), `QA-D-001` (paired backup creation, `verify-restore` `422` handling, download). |
| `src/server/routes/dormitel.ts` | WP-01, WP-02 | `40a167e259fb163aa401fbc4e91738b32c5c53a6eb2659d1731885fc8f055dd7` | `QA-C-001`/`003` (RBAC helper, auditor block, `dept_head` MNT/SAT scope), `QA-C-006` (exact surname/last-4 tracker verification + PII masking), `QA-B-001` (per-night peak occupancy). |
| `src/server/routes/serviceApplications.ts` | WP-01 | `79323ac930c009bb0d5a0da1f8a9fd4ec3fb655f9c1ec3d740a25a52e45984df` | `QA-C-001`/`003` (removed dept-code fallbacks, auditor block, dept scoping), `QA-C-006` (hardened membership public tracker verification & masking). |
| `src/server/routes/departments.ts` | WP-01 | `7b0b76e18b7e45c55040320f350070c845db8de68de6ee454b7416dd5510b6b6` | `QA-C-003`: Strict department scoping for `dept_head` across workspaces, dept records, and `SUP`/`MIS`/`MNT` inventories. |
| `src/server/routes/internalMemberComms.ts` | WP-01 | `010e69e97efe767b88ee7e8bccef97b4bf1a89166907008fc8f2fabd9cfadc3c` | `QA-C-003`: Enforced department ownership scoping on MCC inbox, assignment, reply, transfer, and status endpoints. |
| `src/server/routes/loans.ts` | WP-01, WP-02 | `1bf01488a2758fda1641698216d338aca1f2838099b81e2278c21eadea7c7ea4` | `QA-C-003` (assessment scoping), `QA-B-002C` (unmodified v1 APDS surcharge auto-upgrade), `QA-B-003` (`400` server-side APDS ceiling/override enforcement + immutable audit logging). |
| `src/server/routes/org.ts` | WP-01 | `312e5f7efe776cfaaed5515fb0ec77503798a52206673b99a4db1ed58bba5fb9` | `QA-C-001` (removed dept fallback), `QA-C-002` (WS eviction on employee dept/role update). |
| `src/server/routes/dashboard.ts` | WP-01 | `80f984aa0f35a9925eecd8742b6b819ad483eb22400a0bba81d7fa1934ac9631` | `QA-C-003`: Scoped non-executive dashboard queries to user's department. |
| `src/server/routes/reports.ts` | WP-01 | `38f20a6ba83cba64ecbc27a6c14a10d8623dd84645d46c97cb096bbe1828ecbe` | `QA-C-004`: Strict department and module ownership scoping on `/summary`, `/member-services`, and `/export` CSVs. |
| `src/lib/loanCalculatorEngine.ts` | WP-02 | `4073305f11850a52b2132ed73a8f6fd5d3101e6d6a63a4445adf68ca32a86877` | `QA-B-002A` (OTC Filing Fee & MRI channel separation), `QA-B-002C` (APDS-only surcharge removal, VSATM/PDC unchanged at `200`, Dual-Scenario EIR bisection solver), `QA-B-003` (actual upfront fee ceiling check including overrides/custom deductions). |
| `src/lib/loanAssessmentExports.ts` | WP-02 | `31dc4b64b72d54f9defcb7c4e0fbda029bbef081420fa1e06a214f9aa20dfd77` | `QA-B-002A`/`002C`: Separated Proceeds Deductions vs Separate OTC Charges & included Dual-Scenario EIR section in staff PDF/print exports. |
| `src/pages/internal/LoanCalculatorPage.tsx` | WP-02 | `aa4e95e3b86c03ca21d3d7a3acd26496cba6400e1b98d3d64b6212c7467ed7d6` | `QA-B-002A`/`002C`: Staff-only UI separation of Proceeds Deductions vs OTC Charges + neutral Dual-Scenario EIR summary panel. |
| `src/lib/offlineQueue.ts` | WP-01 | `58a58bcbca31a59c9efc761406166f38b967d0ccb72c5350f7bb87ae8b8a2d70` | `QA-C-007`: Retry retention on `429`/`5xx`/`401`/`AbortError`, atomic mid-flush merge, `X-Idempotency-Key`, cross-tab lock, scoped purge on logout. |
| `src/lib/api.ts` | WP-01 | `54b7632e192ad732bf3f4f3cbde7cbe0c10f7af8f2732cdbcfbe1907556560e1` | `QA-C-007`: Propagated retryable status metadata & `X-Idempotency-Key` support for queued mutations. |
| `src/context/AuthContext.tsx` | WP-01 | `8836013842c8259e83503db06ad751f6c57d2e90990c6d3c9ad7b20d329e7bbe` | `QA-C-007`: Purge staff offline queue & sensitive client state on logout. |
| `src/context/MemberAuthContext.tsx` | WP-01 | `486e8a54b1a07a8081fa358d28941194a6256c0767e65a4cf81b9ffae040a52a` | `QA-C-007`: Purge member offline queue & cached PII on member logout. |
| `src/components/pwa/PWAComponents.tsx` | WP-01 | `788255b4b005b81cc916e5542d065034fe7ac11a39c7cfe516277c07ded00688` | `QA-C-007`: Updated PWA offline queue flush banner/status for retained retries. |

### 6.3 Explicitly Untouched Protected Files (Verified)

| Protected Asset | Final SHA-256 / Verification | Status |
|---|---|---|
| `src/server/db/migrations.ts` | `67f36a5831df95ddcc085e379b19781bacb33f102e450dc6f327a91b3aa60ce8` | **UNTOUCHED** (Schema remains v23; WP-04 proposal only) |
| `src/pages/portal/PortalLoanEstimatorPage.tsx` | `3dfab675ebcda6cdc1a576c0f35f257646cced4094383c06740ed0316665d22d` | **UNTOUCHED** (`QA-D-002` explicitly out of scope for Wave 1) |
| All 17 pre-existing baseline test files (`tests/*.test.ts`) | Verified preserved intact (no edits performed) | **UNTOUCHED** |
| New Wave 1 Test Files (`tests/wave1-wp01-security.test.ts`, `wave1-wp02-financial.test.ts`, `wave1-wp03-backup-dr.test.ts`) | `08cd8ac9...`, `a8d3411e...`, `7d27f1f6...` | **ADDED (19/19 PASS)** |
