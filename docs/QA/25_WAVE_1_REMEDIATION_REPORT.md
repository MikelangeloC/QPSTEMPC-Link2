# QPSTEMPC LINK — WAVE 1 P0 REMEDIATION REPORT

**Document Version:** 1.0  
**Date:** 2026-11-29  
**Repository / Canonical Audit Reference:** `MikelangeloC/QPSTEMPC-LINK` (`main` @ `920c118c06c3b51566e9602b92cc2ad147f32303`)  
**Execution Mode:** Controlled Wave 1 P0 Remediation Sprint (Synthetic Data Only)  
**Production Deployment Authorization:** **NOT AUTHORIZED** (Stop at Final Wave 1 Gate)  
**Companion Evidence:** `docs/QA/26_WAVE_1_REGRESSION_EVIDENCE.md`

---

## 1. EXECUTIVE SUMMARY & WAVE 1 GATE STATUS

Wave 1 P0 remediation has been executed strictly within the boundaries of the **Revised Controlled Implementation Directive** across four work packages:

| Work Package | Scope / Defect IDs | Authorization | Current Status |
|---|---|---|---|
| **WP-01** | Authorization & RBAC Security (`QA-C-001`–`QA-C-007`) | Authorized for Implementation | **`REGRESSION-TESTED`** (7/7 new security tests PASS; see §3.2 regarding 2 untouched pre-remediation legacy test fixtures) |
| **WP-02** | Financial & Loan Calculation Integrity (`QA-B-001`, `QA-B-002A`, `QA-B-002C`, `QA-B-003`) | Authorized for Implementation | **`REGRESSION-TESTED`** (5/5 new financial tests + 13/13 baseline `loan-calculator` + 5/5 baseline `dormitel-booking` PASS; APDS-only surcharge removal & Dual-Scenario EIR verified against independent NPV oracle) |
| **WP-03** | Backup & Disaster Recovery (`QA-D-001`) | Authorized for Implementation | **`REGRESSION-TESTED`** (7/7 new DR tests covering all 9 isolated DR scenarios + 3/3 baseline `phase2-messaging-and-ops` PASS) |
| **WP-04** | Privacy Consent Persistence (`QA-D-003`) | **Investigation & Proposal ONLY** | **`PENDING MANAGEMENT APPROVAL`** (Migration v24 SQL, SQLite `3.54.1` compatibility, zero-backfill `NULL` proof, and dual rollback verified strictly in isolated temp DB; `src/server/db/migrations.ts` untouched) |
| **Out of Scope** | Public Loan Calculator Redesign (`QA-D-002` / `QA-B-018`) | **Explicitly Out of Scope** | **`PENDING MANAGEMENT APPROVAL`** (Untouched in Wave 1 pending management sign-off on public UX & policy rules) |

### Build, Typecheck & Full Suite Summary
- **Production Build (`compile_applet` / `npm run build`):** **PASS** (0 errors).
- **TypeScript Static Check (`lint_applet` / `tsc --noEmit`):** **PASS** (0 errors).
- **Full Vitest Execution (`npx vitest run` — 20 files / 110 tests):**
  - **18/20 test files PASSED**, **106/110 tests PASSED**.
  - **3/3 new Wave 1 regression suites PASSED 100%** (`19/19` tests: WP-01 `7/7`, WP-02 `5/5`, WP-03 `7/7`).
  - **15/17 untouched baseline suites PASSED 100%**.
  - **2/17 untouched baseline suites (`tests/member-portal-e2e.test.ts`, `tests/operations-workflows.test.ts`)** produced **4 expected security-hardening test-fixture failures** because those pre-remediation tests explicitly invoked the now-closed `QA-C-003` cross-department `dept_head` bypass (detailed transparently in §3.2). Neither `QA-C-003` nor the baseline test files were altered.

---

## 2. BASELINE INTEGRITY & SOURCE FINGERPRINT MANIFEST

### 2.1 Source Tree Fingerprints
- **Initial Verified Baseline Source Fingerprint (Stage C/D Canonical, 117 files):**  
  `ac4278f7d5cff69af01552ebdee9a91f6f505b265b7fbede805839e5ab6dbcbf`
- **Final Wave 1 Source Fingerprint (119 files: `src/`, `server.ts`, `package.json`, `tsconfig.json`, `index.html`):**  
  `176f3af2ae78c0aca022a93557d7b535a3bc996b83488eb155cc430f2413bdbd`
- **New Source Modules Added (2):**
  1. `src/server/security/rbac.ts` (`cb1d101a5b598a0382790f7e75d27a9cfcf46aa51f0a8201ba21fcc1b7adae08`)
  2. `src/server/services/backupService.ts` (`1306626358e553bb9b64f6e8bb6d186d26e726b3193bcda212ed69e8d7b4fbae`)
- **Existing Source Files Modified (19):** Listed with exact final SHA-256 hashes and symbol-level change descriptions in `docs/QA/26_WAVE_1_REGRESSION_EVIDENCE.md` §6.
- **New Regression Test Files Added (3):**
  1. `tests/wave1-wp01-security.test.ts` (`08cd8ac9b858a94cf1790b83855e3b33bb1b5bd0c06aa9952b93e752320e1952`)
  2. `tests/wave1-wp02-financial.test.ts` (`a8d3411e95cfe25ecfff641bf45602f109dbdeed35a3a973218b337fa492f988`)
  3. `tests/wave1-wp03-backup-dr.test.ts` (`7d27f1f656924b20492ef001b3fa4ac9f0e3996232a3db48bfd00e3acd92c5e2`)

### 2.2 Sandbox Environment & Integrity Transparency Notes
1. **No Git Metadata (`.git` absent):** As established prior to Wave 1, `.git` is not present in the sandbox container. No Git-level rollback, branch verification, or commit integrity is claimed.
2. **Container `/tmp` Reset Between Sessions:** An untouched copy of the 117-file baseline source tree and initial per-file hash table were created under `/tmp/qpstempc-wave1-baseline/` at Wave 1 start (2026-11-28). When the sandbox container was restarted before the final documentation pass (2026-11-29), the ephemeral `/tmp` filesystem was cleared by the runtime environment. Consequently, exact final SHA-256 hashes and a complete file- and symbol-level change manifest are provided in `docs/QA/26_WAVE_1_REGRESSION_EVIDENCE.md` §6, while a raw unified diff file from `/tmp` could not be regenerated after the container recycle; GitHub diffing against canonical commit `920c118c06c3b51566e9602b92cc2ad147f32303` should be used during independent verification.
3. **Database & Schema Preservation:**
   - `src/server/db/migrations.ts` was **NOT modified** (SHA-256 remains `67f36a5831df95ddcc085e379b19781bacb33f102e450dc6f327a91b3aa60ce8`; schema remains strictly at **v23**).
   - All 20 Vitest suites and the WP-04 Migration v24 validation executed exclusively on isolated `os.tmpdir()` databases/storage directories and never wrote to `./data/qpstempc_link.sqlite`.
   - *Transparent observation:* When the sandbox container restarted on 2026-11-29, the workspace dev server booted against `./data/qpstempc_link.sqlite` (opening SQLite WAL / baseline startup), causing the workspace file's SHA-256 to change from `a78f9c1f531ecdc35b35d236a285671a4161941765e82851c6bce974b78b09bd` to `23ae7ef621e643c84c306457586335a6e9509dfa3c8b411e6d928a75695e9d9d`. Read-only inspection confirmed `schema_migrations` remains at `v23` (`23` rows) and `users` remains at `19` rows with zero schema migrations executed.
4. **Baseline Test Preservation:** All 17 pre-existing baseline test files under `tests/` remain 100% untouched.

---

## 3. WP-01 — AUTHORIZATION & RBAC SECURITY (`QA-C-001`–`QA-C-007`)

### 3.1 Summary of Implemented Security Controls
A centralized server-side authorization helper module (`src/server/security/rbac.ts`) was created and wired across all affected routers and real-time hubs:

- **`QA-C-001` (Department-code fallback RBAC bypass — Critical P0):**
  - Removed unsafe department-code fallback authorization from `src/server/routes/dormitel.ts`, `src/server/routes/serviceApplications.ts`, and `src/server/routes/org.ts`.
  - Enforced strict server-side permission and explicit read-only `auditor` denial (`isReadOnlyAuditor(user)` returns `false` on all state-mutating operations regardless of assigned department).
  - Verified read-only `auditor` assigned to `MNT`, `MEM`, or `LON` is rejected with `HTTP 403` when attempting Dormitel room/booking mutations, Membership approvals, or Loan approvals.
- **`QA-C-002` (Stale WebSocket authorization — High P0):**
  - Updated `src/server/realtime/wsHub.ts` to re-evaluate live authorization on incoming events/dispatches and exposed immediate server-side socket eviction helpers (`disconnectStaffUserSockets`, `disconnectStaffSocketsByRole`).
  - Wired `src/server/routes/admin.ts` (user role/status updates & `PUT /api/admin/roles/:id/permissions`) and `src/server/routes/org.ts` (employee department/role updates) to immediately terminate/revalidate affected staff WebSocket sessions upon demotion, department transfer, deactivation, or role-permission changes.
- **`QA-C-003` (Cross-department `dept_head` privilege overreach — High P0):**
  - Restricted `dept_head` to their authorized department scope across `src/server/routes/departments.ts` (workspaces, departmental records, `SUP`/`MIS`/`MNT` inventories), `src/server/routes/internalMemberComms.ts` (MCC inbox, assignment, replies, transfers), `src/server/routes/loans.ts` (loan assessment scope), `src/server/routes/dashboard.ts`, `src/server/routes/dormitel.ts` (`MNT`/`SAT` scope for `dept_head`), `src/server/routes/serviceApplications.ts`, and `src/server/realtime/wsHub.ts` (department rooms & live `internal_note` broadcasts).
  - Preserved full executive/administrative cross-department scope exclusively for `sys_admin` and `management` (plus explicit `dashboard.executive` / `portal.admin` permissions).
- **`QA-C-004` (Unscoped report & CSV export PII exposure — High P0):**
  - Hardened `src/server/routes/reports.ts` (`/api/reports/summary`, `/api/reports/member-services`, `/api/reports/export`) so non-executive users (`employee`, `dept_head`) are strictly scoped to their authorized department and module ownership; cross-department `departmentId` override queries and unauthorized Dormitel/Membership CSV exports are blocked (`HTTP 403`).
- **`QA-C-005` (SSRF bypass via IPv4-mapped IPv6, DNS rebinding & redirects — High P0):**
  - Hardened `src/server/services/messagingService.ts` (`isSafeExternalUrl`, `assertSafeExternalUrlDns`, and outbound fetch wrapper):
    - Normalizes and blocks IPv4-mapped IPv6 addresses in both dotted (`::ffff:127.0.0.1`) and hex (`::ffff:7f00:1`, `::ffff:a9fe:a9fe`) notations, loopback, RFC 1918 private ranges, CGNAT (`100.64.0.0/10`), link-local/metadata (`169.254.169.254`), and IPv6 ULA/link-local.
    - Resolves hostnames via `dns.lookup(..., { all: true })` and rejects any host resolving to a private/loopback/metadata IP (`127.0.0.1.nip.io` blocked on both config save and dispatch).
    - Enforces `redirect: 'manual'` with hop-by-hop validation on outbound SMS/webhook requests.
- **`QA-C-006` (Public status tracker substring PII leak — High P0):**
  - Hardened `POST /api/services/public/membership/track` (`src/server/routes/serviceApplications.ts`) and `POST /api/dormitel/bookings/track` (`src/server/routes/dormitel.ts`):
    - Replaced weak 2-char/3-char substring matching with exact normalized surname OR exact last-4-digit mobile verification (requiring ≥4 non-empty surname characters when matching by name).
    - Masked returned PII (`maskPersonName`, `maskMobileNumber`, omitting raw email/room details) so public status responses expose only status progress and masked identifiers.
- **`QA-C-007` (Offline queue data loss, race condition & client PII retention — High P0):**
  - Hardened `src/lib/offlineQueue.ts`, `src/lib/api.ts`, `src/context/AuthContext.tsx`, `src/context/MemberAuthContext.tsx`, and `src/components/pwa/PWAComponents.tsx`:
    - Transient `HTTP 429`, `5xx`, `401`, network errors, and `AbortError` now retain items in queue with exponential retry metadata instead of silently dropping them.
    - Eliminated the mid-flush enqueue lost-update race by merging newly enqueued items atomically rather than overwriting storage with a stale pre-flush snapshot.
    - Added deterministic `X-Idempotency-Key` headers per queued mutation and cross-tab flush locking (`localStorage` lease lock).
    - Cleared scoped offline queue entries and sensitive cached payloads on both staff logout (`AuthContext.tsx`) and member logout (`MemberAuthContext.tsx`).

### 3.2 Governance Disclosure: Impact on 2 Untouched Pre-Remediation Baseline Test Files
Per Directive §1.3, all 17 pre-existing baseline test files were kept **100% untouched**. Under full `npx vitest run`, 2 legacy suites produced 4 failures directly caused by enforcing `QA-C-003`:
1. **`tests/member-portal-e2e.test.ts` (3 failures — 1 root cause + 2 downstream cascades):**
   - *Root Cause (Line 413):* Test fixture creates `deptHeadToken` (`teresa.mem@qpstempc.org`) as `dept_head` of **`MEM`** (Membership), then calls `POST /api/internal/member-comms/conversations/:id/assign` on a **`LON`** (Loans) conversation expecting `200 OK`. Post-WP-01, the server correctly enforces `QA-C-003` and returns **`403 Forbidden`**.
   - *Downstream Cascades (Lines 590 & 954):* Because test #2 aborted at line 413 before resolving/transferring the open `LON` conversation, subsequent test #3 hit the open-ticket-per-department cap (`409 Conflict` at line 590) and test #6 did not find the un-transferred conversation in the target inbox (line 954).
2. **`tests/operations-workflows.test.ts` (1 failure):**
   - *Root Cause (Line 340):* Test fixture creates `deptHeadToken` (`head.loans@qpstempc.org`) as `dept_head` of **`LON`** (Loans), then calls `POST /api/departments/supplies/items` (`SUP` Supplies inventory) expecting `201 Created`. Post-WP-01, the server correctly enforces `QA-C-003` and returns **`403 Forbidden`**.

**Governance Decision:** `QA-C-003` was **NOT weakened** to appease legacy tests, and the baseline test files were **NOT modified** in Wave 1. `tests/wave1-wp01-security.test.ts` independently verifies both cross-department `403` blocking AND positive same-department operational flows for `dept_head` (`MEM`→`MEM`, `LON`→`LON`, `SUP`→`SUP`). Management approval is requested to update those two legacy test fixtures in Wave 2 so they authenticate as a `LON` / `SUP` `dept_head` (or `management`/`sys_admin`).

---

## 4. WP-02 — FINANCIAL & LOAN CALCULATION INTEGRITY (`QA-B-001`, `QA-B-002A`, `QA-B-002C`, `QA-B-003`)

### 4.1 Dormitel Per-Night Peak Occupancy (`QA-B-001`)
- Replaced naive `SUM(rooms_requested)` in `getReservedUnitsForRange()` (`src/server/routes/dormitel.ts`) with exact per-night occupancy iteration over `[checkInDate, checkOutDate)`.
- Confirmed non-overlapping consecutive stays (e.g., Guest A `Dec 1–3`, Guest B `Dec 3–5`) and split-window bookings against a 1-unit room no longer falsely trigger `HTTP 409 ROOM_UNAVAILABLE`, while true same-night double-bookings remain atomically blocked (`HTTP 409`).

### 4.2 OTC Charge Separation (`QA-B-002A`)
- Updated `src/lib/loanCalculatorEngine.ts`, `src/pages/internal/LoanCalculatorPage.tsx`, and `src/lib/loanAssessmentExports.ts` to strictly match QPSTEMPC's confirmed collection policy:
  - **6% Service Fee:** Deducted directly from approved loan proceeds (`collectionChannel: 'proceeds'`).
  - **Filing Fee (`₱50`/`₱100`) & MRI (`0.60%/yr`):** Tagged `category: 'otc'`, `collectionChannel: 'otc'`; **excluded** from `totalReleaseDeductions`, `totalDeductions`, and `netProceeds`.
  - Exposed explicit structured OTC fields (`otcCharges`, `otcFilingFee`, `otcMri`, `totalOtcCharges`, `totalCashDueOtc`, `netCashToBorrowerAfterOtc`) and separated "Proceeds Deductions" from "Separate Over-the-Counter (OTC) Charges" in the staff calculator UI, chat summary (`formatAssessmentForChat()`), and PDF/CSV exports.
  - **Public Loan Estimator (`src/pages/portal/PortalLoanEstimatorPage.tsx`) was NOT modified** (out of scope per directive).

### 4.3 APDS-Only Surcharge Removal (`QA-B-002C`) & VSATM/PDC Unchanged Proof
- Removed `monthlyPaymentSurcharge: 200` **exclusively** from `LEGACY-REGULAR-APDS` (now `0`) in `src/lib/loanCalculatorEngine.ts`, cleaned APDS product notes, added APDS surcharge rejection in `validateLoanProductConfiguration()`, and added an unmodified-v1 auto-upgrade guard in `src/server/routes/loans.ts` so persisted default v1 configs do not re-inject the `+₱200/mo` APDS surcharge.
- **Confirmed Unchanged Non-APDS Products (Direct Runtime Verification):**
  - `LEGACY-REGULAR-VSATM`: `monthlyPaymentSurcharge === 200` (₱100,000 / 24m → `monthlyAmortization = ₱5,166.67`, `netProceeds = ₱91,500.00`, `totalOtcCharges = ₱1,300.00`) — **100% UNCHANGED**.
  - `LEGACY-REGULAR-PDC`: `monthlyPaymentSurcharge === 200` (₱100,000 / 24m → `monthlyAmortization = ₱5,166.67`, `netProceeds = ₱91,500.00`, `totalOtcCharges = ₱1,300.00`) — **100% UNCHANGED**.

#### APDS Before (+₱200/mo) vs. After (₱0) Borrower Impact Table
*Basis: `LEGACY-REGULAR-APDS`, Principal = `₱100,000`, Regular Member (Age 35, Net Pay `₱25,000`, Existing Share Capital `₱40,000`), Service Fee = `6%` (`₱6,000`), Share Capital Build-Up = `2%` (`₱2,000`), OTC Filing Fee = `₱100`, OTC MRI = `0.60%/yr`.*

| Term | Nominal Rate | Before Monthly (+₱200) | After Monthly (₱0) | Before Total Payable | After Total Payable | Overcharge Removed | Net Proceeds (after SF & SC) | Separate OTC (Filing + MRI) | Net Cash After OTC |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **12 mo** | 7.50% | ₱8,875.74 | **₱8,675.74** | ₱106,508.88 | **₱104,108.88** | **₱2,400.00** | ₱92,000.00 | ₱700.00 (₱100 + ₱600) | ₱91,300.00 |
| **24 mo** | 9.00% | ₱4,768.47 | **₱4,568.47** | ₱114,443.28 | **₱109,643.28** | **₱4,800.00** | ₱92,000.00 | ₱1,300.00 (₱100 + ₱1,200) | ₱90,700.00 |
| **36 mo** | 9.66% | ₱3,410.78 | **₱3,210.78** | ₱122,788.08 | **₱115,588.08** | **₱7,200.00** | ₱92,000.00 | ₱1,900.00 (₱100 + ₱1,800) | ₱90,100.00 |
| **48 mo** | 9.66% | ₱2,719.96 | **₱2,519.96** | ₱130,558.08 | **₱120,958.08** | **₱9,600.00** | ₱92,000.00 | ₱2,500.00 (₱100 + ₱2,400) | ₱89,500.00 |
| **60 mo** | 9.66% | ₱2,308.01 | **₱2,108.01** | ₱138,480.60 | **₱126,480.60** | **₱12,000.00** | ₱92,000.00 | ₱3,100.00 (₱100 + ₱3,000) | ₱88,900.00 |

### 4.4 Exact Dual-Scenario EIR Engine (`QA-B-002C`)
Implemented bracketed-bisection IRR solver (`solveEffectiveInterestRate` & `computeDualScenarioEir` in `src/lib/loanCalculatorEngine.ts`) verified against an independent NPV oracle (`|NPV(r_m)| < ₱0.02` across all terms).

**Regulatory Neutrality Statement:** Both scenarios are computed and surfaced strictly for management and legal/compliance review under DepEd DO 020, s. 2026 (`legalInterpretationStatus: 'pending_management_legal_confirmation'`). **Neither interpretation is declared legally compliant nor activates an automated unapproved blocking rule.**

| Term | Monthly Payment | Scenario A $t=0$ Cash *(Excl. OTC & SC)* | Scenario A Nominal Ann. IRR | Scenario A Effective Annual Rate (EAR) | Scenario B $t=0$ Cash *(Incl. OTC & SC)* | Scenario B Nominal Ann. IRR | Scenario B Effective Annual Rate (EAR) |
|---:|---:|---:|---:|---:|---:|---:|---:|
| **12 mo** | ₱8,675.74 | ₱94,000.00 | 19.2901% | **21.0904%** | ₱91,300.00 | 24.9595% | **28.0223%** |
| **24 mo** | ₱4,568.47 | ₱94,000.00 | 15.2400% | **16.3509%** | ₱90,700.00 | 18.9185% | **20.6482%** |
| **36 mo** | ₱3,210.78 | ₱94,000.00 | 13.9580% | **14.8865%** | ₱90,100.00 | 16.9659% | **18.3493%** |
| **48 mo** | ₱2,519.96 | ₱94,000.00 | 12.9609% | **13.7592%** | ₱89,500.00 | 15.6395% | **16.8107%** |
| **60 mo** | ₱2,108.01 | ₱94,000.00 | 12.3577% | **13.0823%** | ₱88,900.00 | 14.8517% | **15.9055%** |

### 4.5 Server-Side Override & Ceiling Enforcement (`QA-B-003`)
- Updated `calculateLoanAssessment()` to evaluate actual upfront proceeds-deducted financing fees (including `deductionOverrides` and `customDeductions` release items) against the DepEd 6.00% ceiling (`DEPED_FEE_CEILING` hard fail).
- Hardened `POST /api/loans/assessments` (`src/server/routes/loans.ts`) to reject APDS assessments whose overrides or custom release deductions breach DepEd fee or rate ceilings (`HTTP 400`, `APDS_POLICY_OVERRIDE_BLOCKED` / `APDS_RATE_CEILING_EXCEEDED`) and write immutable `audit_logs` entries (`loan_assessment.override_rejected` on rejection; `loan_assessment.override_recorded` whenever permitted overrides are saved).

---

## 5. WP-03 — BACKUP & DISASTER RECOVERY (`QA-D-001`)

### 5.1 Paired Archive Architecture (`src/server/services/backupService.ts`, `src/server/routes/admin.ts`)
- Implemented pure-Node POSIX ustar `.tar.gz` paired DR archive format (`qpstempc-dr-archive` v1, zero new npm dependencies) bundling:
  1. `manifest.json` (archive format metadata, DB SHA-256 & size, full file-by-file `uploads/` SHA-256 inventory, and 3-table DB attachment cross-check results),
  2. `database.sqlite` (consistent SQLite backup snapshot), and
  3. `uploads/...` (every file in `STORAGE_ROOT`, staged-to-temp before hashing to prevent mid-backup mutation/deletion races, skipping transient `_tmp_*` / `.restore-*` files).
- Cross-checks all 3 real attachment tables and directory prefixes:
  - `document_versions.stored_filename` → `STORAGE_ROOT/<file>`
  - `member_conversation_attachments.stored_filename` → `STORAGE_ROOT/portal/<file>`
  - `application_attachments.stored_filename` → `STORAGE_ROOT/applications/<file>`
- Hardened `verifyBackupArtifact()` to validate outer SHA-256, archive manifest integrity, SQLite 3 magic header (`SQLite format 3\0`), `PRAGMA integrity_check`, `PRAGMA foreign_key_check`, and every extracted upload file SHA-256 inside strict `try/catch`, always returning controlled **`HTTP 422`** (never unhandled `500`) on corruption, tampering, or missing attachments.
- Preserved 100% backward compatibility with legacy single-file `.sqlite` backups on verify-restore and download.
- Implemented `restoreBackupArchiveAtomically()` with full pre-swap verification and automatic DB + `STORAGE_ROOT` rollback if a mid-swap failure occurs.

### 5.2 Nine-Scenario Isolated DR Verification Summary (`DR-01`–`DR-09`)
All 9 required DR scenarios passed inside `tests/wave1-wp03-backup-dr.test.ts` (organized into **7 Vitest `it()` blocks** where `DR-01`–`DR-04` execute sequentially as a single end-to-end clean-host lifecycle test and `DR-05`–`DR-09` execute as 5 dedicated negative/compatibility/rollback tests — totaling 9 distinct verified scenarios; numbers match `docs/QA/26_WAVE_1_REGRESSION_EVIDENCE.md` §4 1:1):
- **`DR-01`** *(Test 1)*: Paired `.tar.gz` creation with live uploaded files & valid manifest (`PASS`).
- **`DR-02`** *(Test 1)*: `verify-restore` verification of paired archive, DB integrity, FK integrity, and all attachment SHA-256s (`PASS`).
- **`DR-03`** *(Test 1)*: Clean-host full restore (`restoreBackupArchiveAtomically`) to fresh DB + empty `STORAGE_ROOT` (`PASS`).
- **`DR-04`** *(Test 1)*: Booting fresh Express instance on clean restored host, member login, and binary-identical attachment download (`GET /api/portal/me/attachments/:id` → `200`, exact SHA-256 match) (`PASS`).
- **`DR-05`** *(Test 2)*: Outer archive checksum tampering rejected with `HTTP 422 CHECKSUM_MISMATCH` on both `verify-restore` and `download` (`PASS`).
- **`DR-06`** *(Test 3)*: Corrupt SQLite header inside matching-checksum artifact rejected cleanly with controlled `HTTP 422` (no `500` crash) (`PASS`).
- **`DR-07`** *(Test 4)*: Missing referenced attachment inside archive detected & rejected with `HTTP 422` (`PASS`).
- **`DR-08`** *(Tests 5–6)*: Backward-compatible verification & download of legacy `.sqlite` backup file (`PASS`).
- **`DR-09`** *(Test 7)*: Atomic restore mid-swap failure rollback leaving pre-existing target DB and `STORAGE_ROOT` 100% intact (`PASS`).

---

## 6. WP-04 — PRIVACY CONSENT PERSISTENCE (`QA-D-003` — INVESTIGATION & PROPOSAL ONLY)

> **STRICT GOVERNANCE CONFIRMATION:** Per the Revised Controlled Implementation Directive, **Migration v24 was NOT executed on the application database, and `src/server/db/migrations.ts` was NOT modified during Wave 1.** All testing below was executed exclusively on an isolated temporary SQLite database in `/tmp/qpstempc-w1-wp04-test/` which was deleted immediately upon completion.

### 6.1 Current-State Code & Schema Findings
1. **`membership_applications` (`src/server/db/migrations.ts:1691-1718`, `src/server/routes/serviceApplications.ts:410-507`):**
   - `PublicMembershipApplyPage.tsx` requires a checked `privacyConsent` checkbox and sends `privacyConsent=true`.
   - `POST /api/services/public/membership` validates `d.privacyConsent` via Zod (`400 CONSENT_REQUIRED` if false), **but discards the value before `INSERT INTO membership_applications`**, leaving zero persisted evidence of consent timestamp, notice version, IP address, or user agent.
2. **`dormitel_bookings` (`src/server/db/migrations.ts:1840-1870`, `src/server/routes/dormitel.ts:540-637`):**
   - Neither `PortalDormitelPage.tsx` nor `POST /api/dormitel/bookings` collects, validates, or persists RA 10173 privacy consent despite collecting guest PII (`guest_name`, `mobile_number`, `email`, `school_or_organization`, stay dates).
3. **Comparison with Existing Compliant Tables:**
   - `member_accounts` already persists `terms_accepted_at TEXT` and `privacy_accepted_at TEXT` (`migrations.ts:825-826`).
   - `loan_application_comakers` already persists `consent_accepted INTEGER`, `consent_ip TEXT`, and `decided_at TEXT` (`migrations.ts:1763-1766`).

### 6.2 Proposed Migration v24 DDL (Pending Formal Approval)
```sql
-- Proposed Migration v24: privacy_consent_persistence_membership_dormitel
-- Strictly additive nullable columns; ZERO backfill of historical rows.

ALTER TABLE membership_applications ADD COLUMN privacy_consent_at TEXT;
ALTER TABLE membership_applications ADD COLUMN privacy_notice_version TEXT;
ALTER TABLE membership_applications ADD COLUMN privacy_consent_ip TEXT;
ALTER TABLE membership_applications ADD COLUMN privacy_consent_user_agent TEXT;

ALTER TABLE dormitel_bookings ADD COLUMN privacy_consent_at TEXT;
ALTER TABLE dormitel_bookings ADD COLUMN privacy_notice_version TEXT;
ALTER TABLE dormitel_bookings ADD COLUMN privacy_consent_ip TEXT;
ALTER TABLE dormitel_bookings ADD COLUMN privacy_consent_user_agent TEXT;
```

### 6.3 Compatibility, Existing-Row Preservation & Rollback Assessment
- **Bundled SQLite Engine Version:** **`3.54.1`** (via `node:sqlite` on Node.js `v22.23.5`).
- **Migration Framework Compatibility:** `runMigrationsAndSeed()` (`src/server/db/migrations.ts:2160-2182`) executes each migration atomically inside `withTransaction(db, ...)` and records `(24, 'privacy_consent_persistence_membership_dormitel')` in `schema_migrations`. No existing views, triggers, indexes, or `SELECT *` queries break.
- **Historical Row Integrity (Zero Fabricated Consent):** Existing rows in `membership_applications` and `dormitel_bookings` retain strict SQL **`NULL`** on all 4 columns (`privacy_consent_at = NULL`, `privacy_notice_version = NULL`, `privacy_consent_ip = NULL`, `privacy_consent_user_agent = NULL`). No historical consent timestamp is ever synthesized or backfilled.
- **Dual Rollback Strategy (Both Tested in Isolated Temp DB):**
  - *Option A (In-Place Transactional `DROP COLUMN`):* Supported natively because bundled SQLite is `3.54.1` (`>= 3.35.0`). Transactional `ALTER TABLE ... DROP COLUMN ...` + `DELETE FROM schema_migrations WHERE version = 24` cleanly reverted schema to v23 with `0` remaining privacy columns and `PRAGMA integrity_check = ok`.
  - *Option B (Pre-Migration Paired Backup Restore — Recommended Production Rollback):* Capture a WP-03 paired `.tar.gz` backup immediately before applying v24; if rollback is needed, invoke `restoreBackupArchiveAtomically()`. Verified clean restore back to v23 preserving all pre-migration rows.

### 6.4 Mandatory DPO & Management Prerequisites Before Executing WP-04
WP-04 implementation remains **`PENDING MANAGEMENT APPROVAL`** until management and the Cooperative Data Protection Officer (DPO) approve:
1. **DPO-Approved Privacy Notice Text & Version Identifier** for both Membership Application and Dormitel Booking intake forms. *(Governance Clarification — WP-5: Any string such as `DPO-APPROVED-v1.0` shown in `docs/QA/26_WAVE_1_REGRESSION_EVIDENCE.md` §5 is strictly a **SYNTHETIC TEST PLACEHOLDER** used during isolated temporary-DB schema validation and MUST NOT be construed as actual Cooperative DPO approval or an approved RA 10173 privacy notice.)*
2. **Written Authorization to Execute Migration v24** against `src/server/db/migrations.ts` and target databases.
3. **Retention & Disclosure Policy** for storing `privacy_consent_ip` and `privacy_consent_user_agent` (including masking/truncation rules in staff views and DSR JSON exports) and whether pre-v24 `NULL` rows require a separate retrospective notice workflow.

---

## 7. WAVE 1 DEFECT STATUS MATRIX

*Status vocabulary strictly limited to: `IMPLEMENTED`, `REGRESSION-TESTED`, `INDEPENDENTLY-VERIFIED`, `BLOCKED`, `PENDING MANAGEMENT APPROVAL`.*

| Defect ID | Work Package | Wave 1 Status | Verification Basis |
|---|---|---|---|
| `QA-C-001` | WP-01 | **`REGRESSION-TESTED`** | `tests/wave1-wp01-security.test.ts` (PASS); awaiting independent Stage E / reviewer sign-off for `INDEPENDENTLY-VERIFIED` |
| `QA-C-002` | WP-01 | **`REGRESSION-TESTED`** | `tests/wave1-wp01-security.test.ts` (PASS) |
| `QA-C-003` | WP-01 | **`REGRESSION-TESTED`** | `tests/wave1-wp01-security.test.ts` (PASS); 2 untouched legacy test fixtures require management-approved update in Wave 2 |
| `QA-C-004` | WP-01 | **`REGRESSION-TESTED`** | `tests/wave1-wp01-security.test.ts` (PASS) |
| `QA-C-005` | WP-01 | **`REGRESSION-TESTED`** | `tests/wave1-wp01-security.test.ts` (PASS) |
| `QA-C-006` | WP-01 | **`REGRESSION-TESTED`** | `tests/wave1-wp01-security.test.ts` (PASS) |
| `QA-C-007` | WP-01 | **`REGRESSION-TESTED`** | `tests/wave1-wp01-security.test.ts` (PASS) |
| `QA-B-001` | WP-02 | **`REGRESSION-TESTED`** | `tests/wave1-wp02-financial.test.ts` + `tests/dormitel-booking.test.ts` (PASS) |
| `QA-B-002A` | WP-02 | **`REGRESSION-TESTED`** | `tests/wave1-wp02-financial.test.ts` + `tests/loan-calculator.test.ts` (PASS) |
| `QA-B-002C` | WP-02 | **`REGRESSION-TESTED`** | `tests/wave1-wp02-financial.test.ts` (PASS); legal EIR basis confirmation (`QA-B-C2`/`C3`/`C4`) remains **`PENDING MANAGEMENT APPROVAL`** |
| `QA-B-003` | WP-02 | **`REGRESSION-TESTED`** | `tests/wave1-wp02-financial.test.ts` (PASS) |
| `QA-D-001` | WP-03 | **`REGRESSION-TESTED`** | `tests/wave1-wp03-backup-dr.test.ts` (9 scenarios, 7/7 PASS) + `tests/phase2-messaging-and-ops.test.ts` (3/3 PASS) |
| `QA-D-003` | WP-04 | **`PENDING MANAGEMENT APPROVAL`** | Investigation & Migration v24 proposal validated in isolated temp DB; schema migration & DPO notice text await formal sign-off |
| `QA-D-002` / `QA-B-018` | Out of Scope | **`PENDING MANAGEMENT APPROVAL`** | Public Loan Calculator redesign explicitly excluded from Wave 1 |

---

## 8. UNRESOLVED POLICY / GOVERNANCE QUESTIONS & REMAINING RISKS

1. **DepEd DO 020 s. 2026 Legal EIR Basis (`QA-B-C2`, `QA-B-C3`, `QA-B-C4`):** Legal/Compliance must formally determine whether separately paid OTC Filing Fee, OTC MRI, and Share Capital Build-Up are included in or excluded from the statutory EIR ceiling basis before any automated EIR blocking rule is activated.
2. **DPO Privacy Notice & Migration v24 Authorization (`QA-D-003`):** Formal DPO sign-off on notice wording/version ID, IP/User-Agent retention policy, and authorization to execute Migration v24 in Wave 2.
3. **Public Loan Calculator Business Rules (`QA-D-002` / `QA-B-018` / `QA-B-C5`):** Management sign-off required before Wave 2 public estimator redesign.
4. **Legacy Baseline Test Fixture Authorization (`QA-C-003`):** Authorization required to update `tests/member-portal-e2e.test.ts` and `tests/operations-workflows.test.ts` so they test `dept_head` within their own department rather than relying on the removed cross-department bypass.
5. **Remaining Open P1/P2 Defects:** All non-Wave-1 P1 and P2 defects (`QA-B-004`–`011`, `013`, `015`–`017`, `QA-C-008`–`015`, `QA-D-004`–`010`) remain open for Wave 2 / Wave 3 remediation planning.
6. **Production Deployment Blocker:** Application remains **NOT AUTHORIZED FOR PRODUCTION DEPLOYMENT** pending completion of WP-04, `QA-D-002`, P1 operational/deployment controls (`QA-D-008`), independent verification, and formal Stage E readiness sign-off.

---

## 9. FINAL WAVE 1 STOP GATE

Execution stops here at the **Final Wave 1 Gate**. No Wave 2/3 implementation, Stage E sign-off, production schema migration, or deployment action has been performed.
