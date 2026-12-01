# QPSTEMPC LINK — PUBLIC LOAN ESTIMATOR REVISION REGRESSION REPORT

**Document ID:** `QA-37`  
**Date:** 2026-11-29  
**Workstream:** Targeted Public Loan Estimator Revision (`WP-4` Verification & Regression Evidence)  
**Companion Implementation Report:** `docs/QA/36_PUBLIC_LOAN_ESTIMATOR_SIMPLIFICATION.md`  
**Database Schema Baseline:** SQLite **`v23`** (`src/server/db/migrations.ts` **UNTOUCHED**)  
**Staff-Side Internal Loan Calculator:** **100% UNCHANGED**  
**Production Deployment Authorization:** **NOT AUTHORIZED**

---

## 1. EXECUTIVE REGRESSION VERDICT

| Verification Gate | Result | Scope & Metrics |
|---|---|---|
| **WP-4 Dedicated Public Loan Estimator Suite** | **`PASS`** | `tests/public-loan-estimator-context-removal.test.ts` — **`6 / 6`** test cases (`TC-FG-032`–`TC-FG-037`), covering all 10 WP-4 verification requirements (`162 ms`) |
| **Full Vitest Regression Suite** | **`PASS`** | **`25 / 25`** test files, **`51 / 51`** suites, **`145 / 145`** tests passed (**0 failed, 0 skipped, 0 blocked**, total duration `63.86 s`, isolated `/tmp` databases) |
| **TypeScript Static Type-Check (`tsc --noEmit`)** | **`PASS`** | **0 errors** across `src/` and `tests/` |
| **Production Build (`npm run build`)** | **`PASS`** | Clean Vite client bundle + TypeScript check; zero warnings/errors blocking build |
| **Staff-Side Calculator & Schema v23 Integrity** | **`PASS`** | All protected staff calculation files, Member Online Services deferral files, and `src/server/db/migrations.ts` (`v23`) verified byte-identical via SHA-256 |
| **Overall Gate Verdict** | **`PASS — PUBLIC LOAN ESTIMATOR CODE REVISION ONLY`** | **Scoped strictly to the Public Loan Estimator code revision (`WP-4`). This verdict is NOT production-readiness or overall QPSTEMPC LINK release approval. Open Database Integrity Incident `INC-DB-001` / Gate `G-INC-01` and Production Deployment remain NOT AUTHORIZED.** |

---

## 2. WP-4 10-POINT VERIFICATION MATRIX (`tests/public-loan-estimator-context-removal.test.ts`)

| # | WP-4 Requirement | Test Case ID | Verification Method & Key Assertions | Status |
|---:|---|---|---|---|
| 1 | Public Loan Estimator no longer renders **Personal Pay & Share Capital Context** or its inputs | `TC-FG-032` | Source & runtime assertions confirm `PortalLoanEstimatorPage.tsx` has zero occurrences of `Personal Pay & Share Capital Context`, `monthlyNetPayInput`, `borrowerAgeInput`, `existingShareCapitalInput`, `existingPayoffInput`, `"Net Pay Left"`, `"Est. Net Pay After Deduction"`, `"Indicative Max Loanable Capacity"`, `"Existing Loan Payoff"`, or `"Itemized Upfront Deductions"`. | **`PASS`** |
| 2 | Public estimation succeeds cleanly using only remaining loan inputs (`productId`, `grossAmount`, `termMonths`) | `TC-FG-033` | `calculatePublicLoanEstimate()` executes across Regular Loan APDS (`₱50k/12m`, `₱100k/24m`, `₱200k/60m`, `₱600k/60m`), Regular Loan VSATM (`₱100k/24m`), and Share Capital Loan (`₱50k/12m`) with zero personal-pay, age, share-capital, or payoff fields required; `decisionStatus === 'eligible'`. | **`PASS`** |
| 3 | Non-signed-up-user deductions (`Initial Share Capital Retention (New Member)` / share capital deductions) are completely removed | `TC-FG-033` | Confirmed zero `share_capital`, `Initial Share Capital Retention`, `Share Capital Shortfall`, `Share Capital Build-Up`, `outstanding`, `filing_fee`, or `insurance` line items appear in `applicableCharges`; APDS `₱50k/12m` yields `₱3,000` (6% SF) / `₱47,000.00` proceeds; APDS `₱100k/24m` yields `₱6,000` (6% SF) / `₱94,000.00` proceeds; APDS `₱600k/60m` yields `₱36,000` (6% SF) / `₱564,000.00` proceeds. | **`PASS`** |
| 4 | No hidden defaults or runtime-injected personal context affect calculations | `TC-FG-034` | Runtime injection of `{ monthlyNetPay: 1000, borrowerAge: 62, existingShareCapital: 0, existingPayoff: 25000 }` produces byte-for-byte identical outputs (`rate`, `monthlyAmortization`, `totalInterest`, `totalApplicableCharges`, `estimatedNetProceeds`, `decisionStatus`) to clean inputs. | **`PASS`** |
| 5 | Approved cooperative rates, repayment formulas, schedules, and 6% service fee remain intact | `TC-FG-033` / `TC-FG-034` | Confirmed exact rates (`7.500%` 12m APDS, `9.000%` 24m APDS, `9.660%` 60m APDS, `12.000%` VSATM, `8.000%` Share Capital), monthly payments (`₱4,337.87`, `₱4,568.47`, `₱4,216.03`, `₱12,648.08`, `₱5,366.67`, `₱4,500.00`), amortization schedule totals, and 6.00% service-fee treatment without invented substitute charges. | **`PASS`** |
| 6 | Product eligibility limits, ceilings, and term thresholds remain enforced | `TC-FG-034` | Verified `GROSS_ABOVE_PRODUCT_MAX` triggers on `LEGACY-REGULAR-VSATM` (`₱300,000 > ₱250,000`), `GROSS_BELOW_PRODUCT_MIN` triggers below product minimum, and 72–84 month Regular Loan terms remain restricted to loans `≥ ₱100,000`. | **`PASS`** |
| 7 | Exact verbatim QPSTEMPC disclosure copy is displayed | `TC-FG-032` | Verified `PUBLIC_LOAN_ESTIMATOR_DISCLOSURE` matches verbatim: `"Please note that applicable loan charges and fees will be applied. Your final loan proceeds and repayment terms will be determined upon actual loan assessment and approval."` and is rendered by `PortalLoanEstimatorPage.tsx`. | **`PASS`** |
| 8 | Staff-side Internal Loan Calculator remains 100% unchanged | `TC-FG-035` | Verified byte-identical SHA-256 hashes for `src/lib/loanCalculatorEngine.ts`, `src/pages/internal/LoanCalculatorPage.tsx`, and `src/server/routes/loans.ts`, plus live execution confirming staff engine still evaluates NTHP `₱5,000` floor, age rules, OTC Filing Fee/MRI separation, and `Initial Share Capital Retention (New Member)` for internal assessment. | **`PASS`** |
| 9 | Public API config, Member Online Services deferral, and member/guest workflows remain intact | `TC-FG-036` | Live HTTP verification of `GET /api/portal/public/loan-config` (`200`), deferred Online Services mutation endpoints returning `503 ONLINE_SERVICES_DEFERRED`, `resolvePortalServicesInitialModal('verified_member', '?action=loan') === null`, and unaffected portal registration/auth/read-only history. | **`PASS`** |
| 10 | SQLite schema `v23` untouched and zero unintended workspace/database writes | `TC-FG-037` | Verified `src/server/db/migrations.ts` SHA-256 (`67f36a5831df95ddcc085e379b19781bacb33f102e450dc6f327a91b3aa60ce8`) unchanged at schema `v23`; all automated tests executed exclusively against isolated `/tmp` SQLite files. | **`PASS`** |

---

## 3. FULL VITEST REGRESSION SUITE RESULTS (`25 / 25` FILES, `145 / 145` TESTS)

**Evidence Artifact:** `/tmp/qpstempc-qa-public-estimator/vitest-final-v2.json`  
**Execution Command:** `npx vitest run --reporter=verbose --reporter=json --outputFile=/tmp/qpstempc-qa-public-estimator/vitest-final-v2.json`  
**Total Wall-Clock Duration:** `63.86 s` (25 isolated worker processes, synthetic data only)

| # | Test File | Passed / Total | Duration | Verdict | Coverage Area |
|---:|---|---:|---:|:---:|---|
| 1 | `tests/auth-and-security.test.ts` | `6 / 6` | `1,097 ms` | **`PASS`** | Staff auth, JWT/session security, RBAC baseline |
| 2 | `tests/broadcasts.test.ts` | `7 / 7` | `285 ms` | **`PASS`** | Targeted & department broadcast workflows |
| 3 | `tests/dormitel-booking.test.ts` | `5 / 5` | `159 ms` | **`PASS`** | Public & member Dormitel booking + slip lookup |
| 4 | `tests/loan-calculator.test.ts` | `13 / 13` | `790 ms` | **`PASS`** | **Staff-side Internal Loan Calculator** (unchanged) |
| 5 | `tests/member-portal-e2e.test.ts` | `9 / 9` | `3,033 ms` | **`PASS`** | End-to-end member portal onboarding, messaging & profile |
| 6 | `tests/operations-workflows.test.ts` | `7 / 7` | `444 ms` | **`PASS`** | Ticket routing, SLAs, internal department workflows |
| 7 | `tests/phase1-audit-hardening.test.ts` | `5 / 5` | `418 ms` | **`PASS`** | Audit trail hardening & tamper controls |
| 8 | `tests/phase1-automation-and-preview.test.ts` | `3 / 3` | `230 ms` | **`PASS`** | Workflow automation & preview routes |
| 9 | `tests/phase2-messaging-and-ops.test.ts` | `3 / 3` | `747 ms` | **`PASS`** | Member Communications & staff inbox operations |
| 10 | `tests/phase2-realtime-bulk-and-offline.test.ts` | `3 / 3` | `295 ms` | **`PASS`** | Real-time WebSocket updates, bulk actions & offline replay |
| 11 | `tests/priority1-gaps.test.ts` | `3 / 3` | `621 ms` | **`PASS`** | Staff remittance dispatch & receipt chat flow |
| 12 | `tests/priority2-dormitel-ops.test.ts` | `2 / 2` | `225 ms` | **`PASS`** | Dormitel walk-in ops, occupancy calendar & privacy |
| 13 | `tests/priority3-estimator-and-cms-media.test.ts` | `4 / 4` | `124 ms` | **`PASS`** | Public loan config API & CMS media workflows |
| 14 | **`tests/public-loan-estimator-context-removal.test.ts`** | **`6 / 6`** | **`162 ms`** | **`PASS`** | **NEW — WP-4 Public Loan Estimator revision (`TC-FG-032`–`037`)** |
| 15 | `tests/security-remediation.test.ts` | `11 / 11` | `775 ms` | **`PASS`** | Core security controls, headers & upload sanitization |
| 16 | `tests/seo-aeo-geo.test.ts` | `4 / 4` | `91 ms` | **`PASS`** | Public SEO/AEO/GEO endpoints & private route shield |
| 17 | `tests/service-applications-and-comakers.test.ts` | `3 / 3` | `219 ms` | **`PASS`** | Deferred member API `503` checks + staff co-maker gate |
| 18 | `tests/wave1-final-gate-exec-rbac.test.ts` | `6 / 6` | `449 ms` | **`PASS`** | Executive permission isolation (`QA-FG-002`) |
| 19 | `tests/wave1-final-gate-offline-queue.test.ts` | `10 / 10` | `75 ms` | **`PASS`** | Offline queue AES-256-GCM encryption & replay (`QA-FG-001`) |
| 20 | `tests/wave1-final-gate-reporting-isolation.test.ts` | `7 / 7` | `559 ms` | **`PASS`** | Executive reporting isolation (`QA-FG-003`) |
| 21 | `tests/wave1-online-services-deferral.test.ts` | `6 / 6` | `233 ms` | **`PASS`** | Member Online Services deferral & deep-link safety (`TC-FG-026`–`031`) |
| 22 | `tests/wave1-wp01-security.test.ts` | `7 / 7` | `421 ms` | **`PASS`** | Wave 1 WP-01 RBAC/WS/SSRF/Tracker/Queue (`QA-C-001`..`007`) |
| 23 | `tests/wave1-wp02-financial.test.ts` | `5 / 5` | `181 ms` | **`PASS`** | Wave 1 WP-02 APDS 6% SF / OTC / Dual-Scenario EIR (`QA-B-001`..`003`) |
| 24 | `tests/wave1-wp03-backup-dr.test.ts` | `7 / 7` | `387 ms` | **`PASS`** | Wave 1 WP-03 Paired `.tar.gz` DR (`QA-D-001`, `DR-01`–`09`) |
| 25 | `tests/web-content-manager.test.ts` | `3 / 3` | `94 ms` | **`PASS`** | CMS RBAC, announcements & FAQs |
| **TOTAL** | **25 Test Files** | **`145 / 145`** | **`63.86 s`** | **`PASS`** | **100.0% pass rate (0 failed, 0 skipped, 0 blocked)** |

---

## 4. PROTECTED FILES, DATABASE & FINAL SOURCE FINGERPRINT VERIFICATION

### 4.1 Strictly Protected Files Verified Byte-Identical
- `src/lib/loanCalculatorEngine.ts`: `4073305f11850a52b2132ed73a8f6fd5d3101e6d6a63a4445adf68ca32a86877` (**UNTOUCHED**)
- `src/pages/internal/LoanCalculatorPage.tsx`: `aa4e95e3b86c03ca21d3d7a3acd26496cba6400e1b98d3d64b6212c7467ed7d6` (**UNTOUCHED**)
- `src/server/routes/loans.ts`: `1bf01488a2758fda1641698216d338aca1f2838099b81e2278c21eadea7c7ea4` (**UNTOUCHED**)
- `src/server/routes/portalPublicAndAuth.ts`: `da614893cb7320b0bae1f791f05f3aa3d2ae514b869bfd326bed17b4c9091a18` (**UNTOUCHED**)
- `src/lib/onlineServicesStatus.ts`: `bc6cb4b6b9f6b3fff3ec8f7fca9319b5b623b03f69f41407bc9d77c265cda449` (**UNTOUCHED**)
- `src/server/routes/serviceApplications.ts`: `c5ae2490eb2ba363a5b3dadc9257224f2c4bbc389a0bae4a27fe345d1e35732a` (**UNTOUCHED**)
- `src/server/db/migrations.ts`: `67f36a5831df95ddcc085e379b19781bacb33f102e450dc6f327a91b3aa60ce8` (**UNTOUCHED — Schema strictly `v23`**)

### 4.2 Local Database & Baseline State *(Corrected per Incident `INC-DB-001` — Reports `38`, `39`, `40`, `docs/incident-recovery/`, and `LINK-WP-41-R2`)*
- **Schema Baseline:** Strictly SQLite **`v23`** (`migrations.ts` untouched; zero migrations added or modified).
- **Correction to Prior Narrative (Forensically Verified on `2026-11-29` & Updated per `WP-41` / `LINK-WP-41-R2`):**
  - **Three `1,302,528`-byte automated database backups (`qpstempc-link-auto-2026-11-29T15-03-53-954Z.sqlite`, `15-14-00-411Z`, and `15-49-38-183Z`):** Directly verified read-only on `2026-11-29` (`PRAGMA integrity_check = ok`, `0` FK violations, `131/133` tables logically identical; `docs/QA/38`, `docs/QA/39`). Subsequently reported absent from the sandbox in `WP-41` following the `2026-11-30` container recycle (which also created a fresh empty `1,228,800`-byte disposable DB and `qpstempc-link-auto-2026-11-30T00-08-04-476Z.sqlite`). Authoritative status: **`HISTORICALLY VERIFIED — SUBSEQUENTLY REPORTED ABSENT FROM SANDBOX — EXTERNAL RECOVERY UNVERIFIED.`**
  - **The original byte-identical protected baseline database** (`1,302,528` B, SHA-256 `f2e4fdbda328bcdb95e03f7340fa1e168ca9fc83f91368ca278b47447ff2af4e`, plus paired `-wal` `181,312` B, SHA-256 `c82ffb30f719a9ea03b01af59e5e0f108449f815706d647bc864d989cf26e46e`) remains **`NOT LOCATED`**.
  - **Eight synthetic upload fixtures** referenced by the baseline database remain **`UNRECOVERED`** from `data/uploads/` (`6` PDFs) and `data/uploads/portal/` (`1` PDF, `1` PNG), emptied at `2026-11-29 16:16:34 UTC`.
  - **The `16:16` development database** (`data/qpstempc_link.sqlite`, `1,228,800` B, SHA-256 `fbfc27f40422ac24dd6a7bcf0995cd1e153dadae4ea534d56f65ec6467f0604c`), its `16:16:42` auto-backup (`2074431da39fa179603085a02db9444ae7e130872c8d80093d0ffb77f6fb94d5`), its `16:35:36` post-restart state (`6ba203fc4cb76dd31bfbef65a3ad98093404aa0b5074a7bb29b2dd067a792317`), and the post-recycle `2026-11-30` empty DB / auto-backup reported in `WP-41` are **clean, disposable development databases** (`0` users, `0` members), strictly **EXCLUDED — NOT A RECOVERY SOURCE**.
  - **Preservation & Recovery Status:** **`PRESERVATION PENDING — ORGANIZATIONAL DESTINATION ACCESS NOT YET PROVISIONED.`** External copies remain **unverified**. Recovery has **NOT** been executed (`DATABASE RESTORATION: NOT AUTHORIZED`), `QA-D-011` remains **`OPEN`**, and see `docs/QA/38`–`40` and `docs/incident-recovery/` for full incident governance.
  - This estimator revision performed **zero writes** to `data/qpstempc_link.sqlite`; all 145 automated tests executed exclusively against isolated `/tmp` databases.

### 4.3 Final Source Tree Fingerprint (`src/`, 117 Files)
- **Pre-Edit (`116` files, QA-34/35 continuity hash):** `45f3b30aca487f12a7a6970377a0203e40c36986de391e9d10c4568e2a981d64`
- **Post-Edit (`117` files, QA-36 continuity hash):** `c0bb3d4b95b69790069eae950aca74fedcdc9106bde7cd4f1c9d38201caeff71`
- **Post-Edit (`117` files, reproducible shell `LC_ALL=C find src -type f | sort | xargs sha256sum | sha256sum`):** `98589a0b21f5827dc3ec844f48d935f386838158942ba67d991e2838caa50c49`

---

## 5. FINAL GATE STATEMENT

- **Public Loan Estimator Revision Status:** **`PASS — PUBLIC LOAN ESTIMATOR CODE REVISION ONLY`** *(Scoped strictly to the targeted Public Loan Estimator code revision; does NOT represent production readiness or overall QPSTEMPC LINK release approval.)*
- **Open Database Incident Gate (`INC-DB-001` / `G-INC-01`):** **`PRESERVATION PENDING — ORGANIZATIONAL DESTINATION ACCESS NOT YET PROVISIONED.`** *(Database restoration **NOT AUTHORIZED**; `QA-D-011` **OPEN**; see `docs/QA/38`–`40` and `docs/incident-recovery/`.)*
- **Member Online Services Status:** **`Deferred — Pending BMS Integration Capability`**
- **Production Deployment Authorization:** **NOT AUTHORIZED**
