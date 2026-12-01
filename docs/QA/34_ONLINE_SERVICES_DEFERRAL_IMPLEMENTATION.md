# QPSTEMPC LINK — ONLINE SERVICES TEMPORARY DEFERRAL IMPLEMENTATION REPORT

**Document ID:** `QA-34`  
**Date:** 2026-11-29  
**Workstream:** Wave 1 Management Review Preparation & Member Online Services Deferral (`WP-1` & `WP-2`)  
**Feature Status (Internal Governance):** **`Deferred — Pending BMS Integration Capability`**  
**Database Schema Baseline:** SQLite **`v23`** (`src/server/db/migrations.ts` **UNTOUCHED**; Migration v24 **NOT AUTHORIZED**)  
**Production Deployment Authorization:** **NOT AUTHORIZED**  

---

## 1. EXECUTIVE SUMMARY

This report documents two controlled workstreams executed on the verified QPSTEMPC LINK Wave 1 Final Gate baseline:

1. **WP-1 — Executive Reporting Isolation (`QA-FG-003`) Closure Verification:** Independently inspected `src/server/security/rbac.ts`, `src/server/routes/reports.ts`, `tests/wave1-final-gate-reporting-isolation.test.ts`, `docs/QA/32_EXECUTIVE_REPORTING_ISOLATION_REMEDIATION.md`, and `docs/QA/33_EXECUTIVE_REPORTING_ISOLATION_REGRESSION.md`. Confirmed `QA-FG-003` is cleanly remediated, regression-verified (`7/7 PASS`, 11 assertions), and requires **zero** further code changes (`rbac.ts` and `reports.ts` SHA-256 hashes remain byte-identical).
2. **WP-2 — Member Online Services Temporary Deferral:** Implemented a clean, centralized, reversible, defense-in-depth temporary hold disabling all member-facing Online Services transaction workflows because BMS has advised that its existing system cannot currently accept data transmitted from QPSTEMPC LINK. This is a temporary business deferral—not a permanent cancellation—and **no** BMS integration or outbound transmission code was introduced.

### Scope of Deferred Member Transactions
1. **New online loan applications** (`POST /api/applications/me/loan`, plus member loan modal & apply actions)
2. **Co-maker approval, acceptance, decline, replacement, and lookup actions** (`GET /api/applications/me/comaker-lookup`, `POST /api/applications/me/comaker-requests/:comakerRowId/decide`, `POST /api/applications/me/:id/comakers/:comakerRowId/replace`, plus co-maker decision/replace modals & actionable alerts)
3. **Savings withdrawal applications** (`POST /api/applications/me/withdrawal`, plus savings withdrawal modal & apply actions)
4. **Sukli (excess payment) refund applications** (`POST /api/applications/me/sukli`, plus Sukli refund modal & apply actions)
5. **Member self-cancellation of existing records** (`POST /api/applications/me/:id/cancel` and Cancel button) — additionally blocked while deferred so pre-existing records remain strictly preserved and read-only.

### Exact Member-Facing Neutral Notice (Verbatim)
> `Online Services transactions are temporarily unavailable while system integration is being prepared. Existing transaction records remain preserved. For assistance, please contact QPSTEMPC through Member Communications.`

**Privacy & Vendor Confidentiality Rule:** Neither the member-facing UI nor any member-facing API error payload discloses `"BMS"` or confidential third-party vendor/integration constraints. The internal status label **`Deferred — Pending BMS Integration Capability`** appears strictly in internal code constants/comments and internal QA/management documentation.

---

## 2. WP-1 CLOSURE VERIFICATION (`QA-FG-003`)

| Verification Check | Artifact / File | Result | SHA-256 Confirmation |
|---|---|---|---|
| Executive-only viewer helper preserved | `src/server/security/rbac.ts` (`isExecutiveOnlyReportViewer`) | **CONFIRMED — UNTOUCHED** | `2c4c3298d439475e5b10a71dfa8ac7b2c65f7a3128506f3de749644de9cdfa4e` |
| Reporting summary suppression & export permission gates preserved | `src/server/routes/reports.ts` | **CONFIRMED — UNTOUCHED** | `34b011ec37d42422fbbd7757549049434a89fad1827104f276961533f8cd0b58` |
| Executive reporting isolation regression suite | `tests/wave1-final-gate-reporting-isolation.test.ts` | **CONFIRMED — 7/7 PASS** | Preserved intact; re-executed in full regression (`docs/QA/35_ONLINE_SERVICES_DEFERRAL_REGRESSION.md`) |
| Closure documentation alignment | `docs/QA/32_EXECUTIVE_REPORTING_ISOLATION_REMEDIATION.md`, `docs/QA/33_EXECUTIVE_REPORTING_ISOLATION_REGRESSION.md` | **CONFIRMED — COMPLETE** | Matches `23_DEFECT_REGISTER.md`, `31_FINAL_MANAGEMENT_GATE_CHECKLIST.md`, `03_TEST_CASE_CATALOG.md`, and `02_MASTER_TEST_PLAN.md` |

**WP-1 Verdict:** **`CLOSED — PASS`**. Zero modifications required.

---

## 3. WP-2 ARCHITECTURE & DEFENSE-IN-DEPTH IMPLEMENTATION

### 3.1 Central Reversible Deferral Configuration (`src/lib/onlineServicesStatus.ts`)
Created a single shared frontend/backend configuration module exporting:
- `ONLINE_SERVICES_TRANSACTIONS_DEFERRED = true` — single source of truth controlling both Express API guards and React UI gating (no runtime query/header bypass exists).
- `ONLINE_SERVICES_INTERNAL_STATUS = 'Deferred — Pending BMS Integration Capability'` — internal governance status constant (never exposed to member UI or member API responses).
- `ONLINE_SERVICES_DEFERRED_CODE = 'ONLINE_SERVICES_DEFERRED'` — machine-readable `503` response code.
- `ONLINE_SERVICES_MEMBER_NOTICE` — exact approved neutral member-facing notice string verbatim.
- `resolvePortalServicesInitialModal(actionParam, deferred)` — helper ensuring deep links such as `/portal/services?action=loan&productId=...&amount=...&term=...` (including from the untouched Public Loan Estimator) resolve cleanly to `null` (no submission modal opened) while landing safely on the notice and preserved read-only history.

### 3.2 Server-Side API Enforcement (`src/server/routes/serviceApplications.ts`)
Added middleware `requireOnlineServicesEnabled(transactionType)` returning **`HTTP 503 Service Unavailable`** with a clean, neutral JSON payload:
```json
{
  "error": "Online Services transactions are temporarily unavailable while system integration is being prepared. Existing transaction records remain preserved. For assistance, please contact QPSTEMPC through Member Communications.",
  "code": "ONLINE_SERVICES_DEFERRED",
  "deferred": true,
  "transactionType": "<loan_application|comaker_lookup|comaker_decision|comaker_replacement|savings_withdrawal|sukli_refund|application_cancellation>"
}
```

**Middleware Ordering & Upload Preemption:**
- Mounted **after** `requireMemberAuth` so unauthenticated calls continue to return `401 MEMBER_AUTH_REQUIRED` (preserving Wave 1 auth security boundaries).
- Mounted **before** `upload.array('attachments', 5)` on all multipart routes (`/me/loan`, `/me/withdrawal`, `/me/sukli`) so direct HTTP bypass attempts cannot write temporary or permanent files to `_tmp_apps/` or `applications/` and cannot create rows in `member_service_applications`, `loan_application_comakers`, `application_attachments`, or `conversations`.
- Also enriched `GET /api/applications/me/catalog` with read-only status metadata (`onlineServicesDeferred: true`, `onlineServicesNotice: ONLINE_SERVICES_MEMBER_NOTICE`) without breaking any existing catalog fields.

#### Complete Endpoint Disposition Matrix

| Method & Route | Transaction Category | Status While Deferred | Expected HTTP / Behavior |
|---|---|---|---|
| `POST /api/applications/me/loan` | Member Loan Application | **DISABLED** | `503 ONLINE_SERVICES_DEFERRED` (before Multer; 0 DB/file writes) |
| `GET /api/applications/me/comaker-lookup` | Member Co-Maker Lookup | **DISABLED** | `503 ONLINE_SERVICES_DEFERRED` |
| `POST /api/applications/me/comaker-requests/:comakerRowId/decide` | Co-Maker Accept / Decline | **DISABLED** | `503 ONLINE_SERVICES_DEFERRED` (existing co-maker row untouched) |
| `POST /api/applications/me/:id/comakers/:comakerRowId/replace` | Co-Maker Replacement | **DISABLED** | `503 ONLINE_SERVICES_DEFERRED` (existing co-maker row untouched) |
| `POST /api/applications/me/withdrawal` | Savings Withdrawal | **DISABLED** | `503 ONLINE_SERVICES_DEFERRED` (before Multer; 0 DB/file writes) |
| `POST /api/applications/me/sukli` | Sukli Refund | **DISABLED** | `503 ONLINE_SERVICES_DEFERRED` (before Multer; 0 DB/file writes) |
| `POST /api/applications/me/:id/cancel` | Member Self-Cancellation | **DISABLED** | `503 ONLINE_SERVICES_DEFERRED` (preserves existing records read-only) |
| `GET /api/applications/me/catalog` | Service Catalog & Status | **PRESERVED (Read-Only)** | `200 OK` (includes `onlineServicesDeferred` & neutral notice) |
| `GET /api/applications/me` | Member Application History | **PRESERVED (Read-Only)** | `200 OK` (all existing loan/withdrawal/sukli records visible) |
| `GET /api/applications/me/:id` | Single Application Detail | **PRESERVED (Read-Only)** | `200 OK` (co-maker list, status, attachments intact) |
| `GET /api/applications/me/comaker-requests` | Incoming Co-Maker History | **PRESERVED (Read-Only)** | `200 OK` (historical/existing requests viewable, no decision actions) |
| `GET /api/applications/me/attachments/:attId` | Member Attachment Download | **PRESERVED (Read-Only)** | `200 OK` (existing uploaded proofs remain downloadable) |
| `GET/PATCH/POST /api/applications/staff/*` | Staff Review, Co-Maker Gate & Remittance Dispatch | **PRESERVED** | `200`/`201`/`409` (existing staff workflows & RBAC intact) |
| `POST /api/applications/public/membership*` | Public Membership Apply & Tracker | **PRESERVED** | `201`/`200` (not part of deferral) |

### 3.3 Member-Facing UI Deferral (`PortalServicesHubPage.tsx`, `PortalWorkspacePages.tsx`, `MemberShell.tsx`)
1. **`src/pages/portal/PortalServicesHubPage.tsx`:**
   - Displays a prominent, accessible neutral notice banner with the exact required wording and a direct **`Open Member Communications`** CTA button linking to `/portal/messages`.
   - Resolves `activeModal` via `resolvePortalServicesInitialModal(searchParams.get('action'))`, neutralizing deep-link modal auto-opening (`?action=loan`, `?action=withdrawal`, `?action=sukli`) from the untouched `PortalLoanEstimatorPage.tsx` or bookmarked URLs.
   - Disables the **Apply for Loan**, **Request Withdrawal**, and **Request Sukli Refund** action cards/buttons with neutral **`Temporarily Unavailable`** states.
   - Suppresses **Review & Respond**, **Replace**, and **Cancel Application** buttons while keeping existing **My Applications** history, **Co-Maker Requests** history, status badges, and **Attachment Downloads** fully viewable in read-only mode.
   - Guards all client submission/decision/replace/cancel/lookup handlers and all 5 mutation modals so deferred transactions cannot be triggered even programmatically.
   - Keeps **Dormitel Room Booking** (`/portal/dormitel`) and **Loan Estimator** (`/portal/loan-estimator`) navigation links active and unbroken.
2. **`src/pages/portal/PortalWorkspacePages.tsx` (Member Dashboard):**
   - Suppresses the urgent actionable Co-Maker Approval alert banner while deferred.
   - Renders the exact neutral Online Services notice banner with direct links to **Member Communications** (`/portal/messages`) and **View Saved Records** (`/portal/services`).
   - Disables the 4 transaction shortcut tiles (**Apply for Loan**, **Savings Withdrawal**, **Request Sukli**, **Co-Maker Approvals**) while preserving **Dormitel Room Booking**, **Loan Estimator**, **Member Communications**, **Active Applications** count, and member account/profile/notifications widgets.
3. **`src/components/portal/MemberShell.tsx`:**
   - Suppresses the actionable `pendingComakerCount` notification badge on the Online Services sidebar/mobile nav item while deferred so members are not prompted to perform disabled co-maker approvals, while keeping `/portal/services` reachable for read-only history and the official notice.

---

## 4. FILE-LEVEL CHANGE MANIFEST & PROTECTED BASELINE INTEGRITY

### 4.1 Source & Test Files Added / Modified in WP-2

| File Path | Action | Pre-Edit SHA-256 | Post-Edit SHA-256 | Purpose |
|---|---|---|---|---|
| `src/lib/onlineServicesStatus.ts` | **Created** | *(New file)* | `bc6cb4b6b9f6b3fff3ec8f7fca9319b5b623b03f69f41407bc9d77c265cda449` | Central deferral flag, internal status constant, exact neutral member notice, and deep-link resolver |
| `src/server/routes/serviceApplications.ts` | **Modified** | `79323ac930c009bb0d5a0da1f8a9fd4ec3fb655f9c1ec3d740a25a52e45984df` | `c5ae2490eb2ba363a5b3dadc9257224f2c4bbc389a0bae4a27fe345d1e35732a` | Added `requireOnlineServicesEnabled` (`503 ONLINE_SERVICES_DEFERRED`) across all 7 member mutation/lookup routes before Multer + catalog status flags |
| `src/pages/portal/PortalServicesHubPage.tsx` | **Modified** | `ee1a2690a453f4db47a76227ab720e32b543f4ad8ef48951c061f55bd5f26e91` | `dd5443b9566206a701bbbd9b111cc743baabfa2570af4fed4318ebe4017b521c` | Neutral notice banner + Member Comms CTA, deep-link lock, disabled transaction forms/modals/buttons, preserved read-only history & downloads |
| `src/pages/portal/PortalWorkspacePages.tsx` | **Modified** | `aa1c1c3e8a0e6ebb29c6ca9632b16bdd143b81c61ac7562fb9f882dd2c680daa` | `e3e13de33f91a831987522555e1834d0a7a47115378b1a12a64add2495ae593c` | Suppressed urgent co-maker banner, disabled 4 dashboard transaction tiles, added neutral notice + Member Comms & Saved Records CTAs |
| `src/components/portal/MemberShell.tsx` | **Modified** | `33ce6df756d7a245cff154907a36249fb7f191e8c95ab7c95d1ad6f8ed7809e0` | `df894c4095d893e914fcf5b686de06550dcebad89573182b006da7122f7f887a` | Suppressed actionable `pendingComakerCount` nav badge while deferred |
| `tests/wave1-online-services-deferral.test.ts` | **Created** | *(New file)* | `cd3c9ac6e993125fff40c5d59ba7d87c490239a03e258ce8bde89a9f9a9e25b2` | Dedicated 6-section (32-check) regression suite verifying UI/config, API `503` blocking, read-only history, staff workflows, preserved portal/loan workflows, schema v23 & zero BMS transmission |
| `tests/service-applications-and-comakers.test.ts` | **Modified** | *(Existing test)* | `12ad4e26a10c37c475709a7cabe43591ecf91f21c002a789f145a8868255a8c6` | Reconciled member submission steps to assert `503 ONLINE_SERVICES_DEFERRED` and direct-seeded existing records in temp SQLite so staff co-maker gate, RBAC, and remittance dispatch tests remain 100% active |
| `tests/wave1-wp01-security.test.ts` | **Modified** | *(Existing test)* | `d25ec7bfc085adfd65f91726b158d82ba8d00f3520c6785ff850ef290f7898a4` | Direct-seeded pre-existing loan record in isolated temp SQLite for read-only `auditor` `QA-C-001` staff mutation block test |
| `tests/priority1-gaps.test.ts` | **Modified** | *(Existing test)* | `1f064cf32612c5080f310d1861bc0dd3427090c32e185d36bace8e5dcded521d` | Direct-seeded pre-existing withdrawal record in isolated temp SQLite for staff remittance dispatch & chat receipt test |

**Source Tree Fingerprint (`src/`):**
- **Pre-Edit (`115` files):** `4a1689fd19fd34dc683da943d2444366a134ff615e39ce27e81c034e4ddb6564`
- **Post-Edit (`116` files):** `45f3b30aca487f12a7a6970377a0203e40c36986de391e9d10c4568e2a981d64`

### 4.2 Protected Baseline Files (Verified Byte-Identical)

| Protected File | Pre-Edit SHA-256 | Post-Edit SHA-256 | Status |
|---|---|---|---|
| `src/server/db/migrations.ts` | `67f36a5831df95ddcc085e379b19781bacb33f102e450dc6f327a91b3aa60ce8` | `67f36a5831df95ddcc085e379b19781bacb33f102e450dc6f327a91b3aa60ce8` | **UNTOUCHED (Schema strictly `v23`)** |
| `src/pages/portal/PortalLoanEstimatorPage.tsx` | `3dfab675ebcda6cdc1a576c0f35f257646cced4094383c06740ed0316665d22d` | `3dfab675ebcda6cdc1a576c0f35f257646cced4094383c06740ed0316665d22d` | **UNTOUCHED** |
| `src/server/security/rbac.ts` | `2c4c3298d439475e5b10a71dfa8ac7b2c65f7a3128506f3de749644de9cdfa4e` | `2c4c3298d439475e5b10a71dfa8ac7b2c65f7a3128506f3de749644de9cdfa4e` | **UNTOUCHED** |
| `src/server/routes/reports.ts` | `34b011ec37d42422fbbd7757549049434a89fad1827104f276961533f8cd0b58` | `34b011ec37d42422fbbd7757549049434a89fad1827104f276961533f8cd0b58` | **UNTOUCHED** |
| `data/qpstempc_link.sqlite` (`1,302,528` B) | `4e4b6d37ae151b26b94bdc72dc29fbce596fd1ac54ac829a1e336b81250ff9ca` | `4e4b6d37ae151b26b94bdc72dc29fbce596fd1ac54ac829a1e336b81250ff9ca` | **UNTOUCHED** |

---

## 5. REVERSIBILITY & FUTURE REACTIVATION GOVERNANCE

All underlying database tables (`member_service_applications`, `loan_application_comakers`, `application_attachments`, `service_application_remittances`), backend handlers, Multer validation logic, co-maker workflow rules, and frontend submission forms/modals remain intact in the codebase.

**Prerequisites Before Future Reactivation (Blocking Gate `G-GOV-05`):**
1. Formal written confirmation from BMS that its system supports secure, auditable data ingestion from QPSTEMPC LINK, accompanied by an approved technical interface specification.
2. Separate authorized implementation & security/QA verification of the BMS integration layer (no runtime toggle or bypass header exists in this release).
3. Formal Management sign-off authorizing flipping `ONLINE_SERVICES_TRANSACTIONS_DEFERRED` from `true` to `false` in `src/lib/onlineServicesStatus.ts` and executing full end-to-end UAT & regression testing.

---

## 6. RELEASE & DEPLOYMENT AUTHORIZATION STATEMENT

- **Feature Status:** `Deferred — Pending BMS Integration Capability`
- **Technical Deferral Implementation:** **COMPLETE** (verified in `docs/QA/35_ONLINE_SERVICES_DEFERRAL_REGRESSION.md`)
- **Production Deployment Authorization:** **NOT AUTHORIZED** (all Wave 1 management, DPO, legal, and operational gates in `docs/QA/31_FINAL_MANAGEMENT_GATE_CHECKLIST.md` remain mandatory prerequisites).
