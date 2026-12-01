# QPSTEMPC LINK — EXECUTIVE REPORTING ISOLATION REGRESSION EVIDENCE

**Document ID:** `33_EXECUTIVE_REPORTING_ISOLATION_REGRESSION.md`  
**Workstream:** Wave 1 Final Gate — Additional Finding (`QA-FG-003`)  
**Date:** 2026-11-29  
**Execution Environment:** Isolated temporary SQLite v23 databases & storage under `/tmp/qpstempc-qa-wave1-final-gate/` (100% synthetic data)  
**Test Runner Output Artifact:** `/tmp/qpstempc-qa-wave1-final-gate/vitest_fg3_pass.json`  
**Pre-Fix Reproduction Artifact:** `/tmp/qpstempc-qa-wave1-final-gate/repro_exec_reporting_pref.json`

---

## 1. EXECUTIVE REGRESSION SUMMARY

| Verification Check | Command / Tool | Total | Passed | Failed | Skipped | Blocked | Verdict |
|---|---|---:|---:|---:|---:|---:|---|
| **New Reporting Isolation Suite** | `npx vitest run tests/wave1-final-gate-reporting-isolation.test.ts` | 7 tests (11 assertions) | **7** | 0 | 0 | 0 | **`PASS`** |
| **Existing Wave 1 Final Gate Suites** | `wave1-final-gate-offline-queue`, `wave1-final-gate-exec-rbac` | 16 tests | **16** | 0 | 0 | 0 | **`PASS`** |
| **Existing Wave 1 P0 Suites** | `wave1-wp01-security`, `wave1-wp02-financial`, `wave1-wp03-backup-dr` | 19 tests | **19** | 0 | 0 | 0 | **`PASS`** |
| **Existing Baseline Suites (17 files)** | All 17 core Vitest suites | 91 tests | **91** | 0 | 0 | 0 | **`PASS`** |
| **Full Automated Regression Suite** | `npx vitest run` (**23 test files**) | **133 tests** | **133** | **0** | **0** | **0** | **`PASS`** |
| **Production Build** | `npm run build` (`compile_applet`) | 1 | **1** | 0 | 0 | 0 | **`PASS`** |
| **TypeScript Static Type Check** | `npx tsc --noEmit` (`lint_applet`) | 1 | **1** | 0 | 0 | 0 | **`PASS`** |

---

## 2. NEGATIVE-AUTHORIZATION MATRIX EXECUTION (`tests/wave1-final-gate-reporting-isolation.test.ts`)

All 4 required synthetic identities (Account A Executive-Only in `MKT`, Account B `dept_head` in `LON`, Account C `management` in `ACC`, Account D Regular Staff in `ACC`) plus synthetic employees and operational records across **6 departments (`HRC`, `LON`, `MKT`, `MIS`, `SUP`, `ACC`)** were seeded with unambiguous `SENTINEL_*` markers (employee names/codes, overdue tasks, escalated requests, projects, research projects, member conversations, Dormitel guest booking, membership application, and loan application). Every assertion inspected the **full response body payload** rather than HTTP status alone.

| Test Block | Assertions Covered | Verified Runtime Evidence | Status |
|---|---|---|---|
| **Test 1** | Assertions 1–5 (`/api/dashboard`, `/api/reports/summary` org-wide + all 6 `?departmentId` filters + all 4 `reportType`s) | Executive-only receives `orgStats`, `departmentBreakdown`, aggregate `kpis` (incl. `exceptionCount >= 9`), and `departmentComparison` (>=10 depts). `workloadByEmployee === []`, `exceptions === []`, `drilldownRows === []`. Zero occurrences of all 12 employee sentinels, 11 operational sentinels, and 9 member/PII sentinels across every response body. | **`PASS`** |
| **Test 2** | Assertion 6 (`/api/reports/member-services`) | Executive-only receives aggregate `memberCounts`, conversation KPIs, Dormitel booking totals, and service/membership application totals; zero occurrences of any employee, operational, member, Dormitel guest, or applicant PII sentinel in the JSON body. | **`PASS`** |
| **Test 3** | Assertion 7 (`/api/reports/export` CSV & XLSX + operational writes) | Executive-only exports `department_comparison` (`200 OK`, CSV & XLSX, zero sentinels) and is strictly denied (`403`) on `tasks`, `requests`, `member_services`, `dormitel_bookings`, `service_applications`, and `membership_applications` in both CSV and XLSX formats (with and without `?departmentId=HRC`), and denied (`403`) on `HRC` records, `SUP` inventory, and Dormitel room edits. | **`PASS`** |
| **Test 4** | Assertion 8 (`dept_head` `LON` isolation) | `LON` `dept_head` gets `403` on `?departmentId=HRC`, receives strictly `LON`-only `departmentComparison`, `workloadByEmployee` (`EMP-FG3-LON`), and `drilldownRows` (`SENTINEL_TASK_LON_SECRET`), with zero `HRC`/`MIS`/`SUP`/`ACC`/`MKT` sentinels; denied (`403`) on Dormitel, Membership, and cross-dept task exports. | **`PASS`** |
| **Test 5** | Assertion 9 (`management` org-wide access) | `management` receives all 6 seeded departments' employees in `workloadByEmployee`, sees cross-dept `exceptions` and `drilldownRows` (`SENTINEL_TASK_HRC_SECRET`, `SENTINEL_REQ_HRC_LON_SECRET`), and exports `tasks` and `dormitel_bookings` CSVs (`200 OK`). | **`PASS`** |
| **Test 6** | Assertion 10 (Regular `ACC` staff scoping) | `ACC` regular staff gets `403` on `?departmentId=HRC` and receives strictly `ACC`-only `workloadByEmployee` and `drilldownRows` (`SENTINEL_TASK_ACC_SECRET`), with zero cross-department sentinels. | **`PASS`** |
| **Test 7** | Assertion 11 (Wave 1 WebSocket & live revocation preservation) | Executive-only WebSocket cannot subscribe to `LON` conversation or receive live `SENTINEL_WS_INTERNAL_NOTE_FG3`; live `PUT /api/admin/roles/:id/permissions` revoking `dashboard.executive` immediately sets `/api/dashboard` `orgStats: null` and returns `403` on `/api/reports/summary?departmentId=HRC`. | **`PASS`** |

---

## 3. COMPLETE 23-FILE VITEST EXECUTION LOG

| # | Test File | Status | Passed | Failed | Skipped |
|---:|---|---|---:|---:|---:|
| 1 | `tests/auth-and-security.test.ts` | `PASS` | 6 | 0 | 0 |
| 2 | `tests/broadcasts.test.ts` | `PASS` | 7 | 0 | 0 |
| 3 | `tests/dormitel-booking.test.ts` | `PASS` | 5 | 0 | 0 |
| 4 | `tests/loan-calculator.test.ts` | `PASS` | 13 | 0 | 0 |
| 5 | `tests/member-portal-e2e.test.ts` | `PASS` | 9 | 0 | 0 |
| 6 | `tests/operations-workflows.test.ts` | `PASS` | 7 | 0 | 0 |
| 7 | `tests/phase1-audit-hardening.test.ts` | `PASS` | 5 | 0 | 0 |
| 8 | `tests/phase1-automation-and-preview.test.ts` | `PASS` | 3 | 0 | 0 |
| 9 | `tests/phase2-messaging-and-ops.test.ts` | `PASS` | 3 | 0 | 0 |
| 10 | `tests/phase2-realtime-bulk-and-offline.test.ts` | `PASS` | 3 | 0 | 0 |
| 11 | `tests/priority1-gaps.test.ts` | `PASS` | 3 | 0 | 0 |
| 12 | `tests/priority2-dormitel-ops.test.ts` | `PASS` | 2 | 0 | 0 |
| 13 | `tests/priority3-estimator-and-cms-media.test.ts` | `PASS` | 4 | 0 | 0 |
| 14 | `tests/security-remediation.test.ts` | `PASS` | 11 | 0 | 0 |
| 15 | `tests/seo-aeo-geo.test.ts` | `PASS` | 4 | 0 | 0 |
| 16 | `tests/service-applications-and-comakers.test.ts` | `PASS` | 3 | 0 | 0 |
| 17 | `tests/wave1-final-gate-exec-rbac.test.ts` | `PASS` | 6 | 0 | 0 |
| 18 | `tests/wave1-final-gate-offline-queue.test.ts` | `PASS` | 10 | 0 | 0 |
| 19 | **`tests/wave1-final-gate-reporting-isolation.test.ts`** *(New)* | **`PASS`** | **7** | **0** | **0** |
| 20 | `tests/wave1-wp01-security.test.ts` | `PASS` | 7 | 0 | 0 |
| 21 | `tests/wave1-wp02-financial.test.ts` | `PASS` | 5 | 0 | 0 |
| 22 | `tests/wave1-wp03-backup-dr.test.ts` | `PASS` | 7 | 0 | 0 |
| 23 | `tests/web-content-manager.test.ts` | `PASS` | 3 | 0 | 0 |
| | **TOTAL (23 / 23 Files)** | **`PASS`** | **133** | **0** | **0** |

---

## 4. INTEGRITY & NON-REGRESSION ATTESTATION

- **Schema Version:** `SELECT MAX(version), COUNT(*) FROM schema_migrations` on `data/qpstempc_link.sqlite` confirmed `{"maxV": 23, "cnt": 23}`.
- **`src/server/db/migrations.ts`:** Byte-identical (`67f36a5831df95ddcc085e379b19781bacb33f102e450dc6f327a91b3aa60ce8`).
- **`data/qpstempc_link.sqlite`:** Byte-identical (`a493e54fdbf5ee3538b7a60accebfe1bebae6617f0de7b63fe0d35eb421e676b`, `1,302,528` bytes).
- **Existing Wave 1 Controls:** All `WP-01`–`WP-03` and `WP-1`–`WP-6` regression suites passed without weakening a single negative authorization assertion.
- **Production Deployment:** Remains **NOT AUTHORIZED**.
