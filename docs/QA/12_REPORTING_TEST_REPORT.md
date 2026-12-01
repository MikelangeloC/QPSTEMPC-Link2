# QPSTEMPC LINK — STAGE D: REPORTING, DASHBOARDS & REMAINING PERSISTENCE AUDIT REPORT

**Audit Stage:** Stage D — Operational Readiness Audit (Phases 3, 4 & 10 Remaining Cases)  
**Canonical Baseline Commit:** `920c118c06c3b51566e9602b92cc2ad147f32303` (`main`)  
**Source Tree SHA-256:** `ac4278f7d5cff69af01552ebdee9a91f6f505b265b7fbede805839e5ab6dbcbf` (Exact match to Stage C)  
**Audit Mode:** Strictly Read-Only (Synthetic Data Only; Isolated Temporary SQLite DB)  
**Test Cases Covered:** `TC-PERSIST-006`, `TC-PERSIST-009`, `TC-RPT-001`, `TC-RPT-002`, `TC-RPT-003`  
**Execution Evidence:** `/tmp/qpstempc-qa-stage-d/evidence-d1-persist-reporting.json`, `/tmp/qpstempc-qa-stage-d/evidence-d4-ux-calc.json`  
**Date:** 2026-11-28

---

## 1. EXECUTIVE SUMMARY

This report documents the runtime execution of the two remaining Persistence & Data Integrity test cases (`TC-PERSIST-006`, `TC-PERSIST-009`) and all three Reporting & Dashboard test cases (`TC-RPT-001`, `TC-RPT-002`, `TC-RPT-003`).

| Test ID | Scope | Verdict | Primary Finding / Defect ID |
|---|---|---|---|
| `TC-PERSIST-006` | Client 15s GET cache invalidation (`src/lib/api.ts`) | **FAIL** | **`QA-D-004` (Medium)** — In-flight `GET` mutation race poisons `staffCache` for 15s; staff CMS edits do not invalidate `memberCache`. |
| `TC-PERSIST-009` | 20-way concurrent sequence counter uniqueness across 5 domains | **PASS** | **100/100** concurrent `POST` creations succeeded (`201 Created`) with **100 unique codes**, **0 duplicates**, and **0 SQLite lock errors**. |
| `TC-RPT-001` | Dashboard & BI reconciliation vs direct SQLite oracles | **FAIL** | **`QA-D-005` (Medium)** — `/api/reports/summary?period=monthly` filters KPI totals by 30d (`2`) while `departmentComparison` (`SUM=3`) & `overdueTasks` ignore `period`. |
| `TC-RPT-002` | Report period/department filter accuracy & CSV/XLSX integrity | **FAIL** | **`QA-D-006` (Medium)** — `requests` CSV/XLSX export ignores `departmentId`; all 7 export types ignore `period`. *(Formula injection neutralization PASSED in CSV & XLSX.)* |
| `TC-RPT-003` | Reporting RBAC (`reports.read`/`reports.export`/auditor) & `QA-C-004` scoping | **FAIL** | **`QA-C-004` (High, Stage C)** — Base permission checks hold, but cross-department isolation is absent (`Employee MKT` reads `HRC`; `DeptHead LON` exports Dormitel & Membership PII). |

---

## 2. REMAINING PERSISTENCE & INTEGRITY VERIFICATION

### 2.1 `TC-PERSIST-006` — Client 15s GET Cache Invalidation (`FAIL` — `QA-D-004`)
- **Inspected Source:** `src/lib/api.ts:66-175` (also verified via workspace-wide grep that no React page bypasses `api.ts` for write mutations; the only external `fetch(` call is a read-only metadata request in `src/lib/seoManager.ts:105`).
- **Observed Passing Controls:**
  - Subsequent identical `GET` requests within 15s hit `staffCache` (`cacheHitWorked: true`).
  - `apiPost`, `apiPatch`, `apiPut`, and `apiDelete` invalidate `staffCache` (`invalidatedOnPost/Patch/Put/Delete: true`).
  - `memberApiPost` invalidates `memberCache` (`memberInvalidatedOnPost: true`).
  - `POST .../preview` skips clearing `staffCache` as designed (`previewSkippedClear: true`).
- **Confirmed Defects (`QA-D-004`):**
  1. **In-Flight GET Mutation Race (`src/lib/api.ts:125-155`):** `staffCache.clear()` clears only settled cache entries and does **not** discard or version-stamp `staffInFlight` promises. When a slow `GET` begins before a `POST`/`PATCH` mutation completes, the mutation clears `staffCache`, and when the slow pre-mutation `GET` subsequently resolves, it writes its stale `{ version: 1, label: "stale-v1" }` payload directly into `staffCache` (`inFlightRacePoisonedCache: true`). Subsequent reads receive stale pre-mutation state for up to 15 seconds.
  2. **Cross-Client Cache Desynchronization:** Staff CMS updates via `apiPut('/api/cms/...')` clear `staffCache` only; `memberCache` (e.g., `/api/portal/public/overview`) remains stale for up to 15 seconds in the same browser session (`crossCacheStaleAfterStaffCmsPut: true`).

### 2.2 `TC-PERSIST-009` — 20-Way Concurrent Sequence Counter Uniqueness (`PASS`)
- **Execution Design:** Fired 20 simultaneous HTTP `POST` requests via `Promise.all` against a live isolated Express + WAL SQLite instance (`127.0.0.1:0`) across all 5 sequential-code domains:
  1. **Tasks (`TSK-*`)** — 20 concurrent staff creations (`audit-d1`).
  2. **Dormitel Bookings (`DRM-*`)** — 20 concurrent bookings against a room with sufficient unit capacity (`audit-d1`).
  3. **Member Conversations (`CONV-*`)** — 20 concurrent creations by **20 distinct verified members** (`audit-d4`; note: when a single member fires 20 concurrent requests in `audit-d1`, 1 succeeds and 19 correctly return `409 OPEN_TICKET_LIMIT_PER_DEPARTMENT`, confirming race-safe enforcement of the 1-open-ticket-per-department rule as well!).
  4. **Public Membership Applications (`MEM-*`)** — 20 concurrent valid applications (`audit-d4`).
  5. **Savings Withdrawal Service Applications (`WD-*`)** — 20 concurrent valid requests by 20 distinct verified members (`audit-d4`).
- **Measured Results:**

| Domain | Concurrent Requests | `HTTP 201` | DB Rows Inserted | Unique Codes | Duplicates | SQLite Errors |
|---|---:|---:|---:|---:|---:|---:|
| Tasks (`POST /api/tasks`) | 20 | 20 | 20 | 20 | 0 | 0 |
| Dormitel Bookings (`POST /api/dormitel/bookings`) | 20 | 20 | 20 | 20 | 0 | 0 |
| Member Conversations (`POST /api/portal/me/conversations`) | 20 | 20 | 20 | 20 | 0 | 0 |
| Membership Applications (`POST /api/applications/public/membership`) | 20 | 20 | 20 | 20 | 0 | 0 |
| Savings Withdrawals (`POST /api/applications/me/withdrawal`) | 20 | 20 | 20 | 20 | 0 | 0 |
| **Total** | **100** | **100** | **100** | **100** | **0** | **0** |

- **Verdict:** **PASS** — `generateSequentialCode()` in `src/server/middleware/auth.ts` combined with SQLite WAL serialization and `UNIQUE` constraints produced 100% unique sequential codes with zero collisions or lock failures.

---

## 3. REPORTING & BI DASHBOARD AUDIT (`TC-RPT-001` – `TC-RPT-003`)

### 3.1 `TC-RPT-001` — Dashboard & BI Reconciliation vs Direct SQLite Oracles (`FAIL` — `QA-D-005`)
- **Deterministic Synthetic Seed:**
  - Tasks: `TSK-R1` (MKT, open, `-2d`, title `=CMD|' /C calc'!A0`), `TSK-R2` (MKT, completed, `-5d`), `TSK-R3` (HRC, overdue, `-45d`), `TSK-R4` (MKT, soft-deleted, `-1d`).
  - Requests: `REQ-R1` (MKT→MIS, completed, `-3d`), `REQ-R2` (LON→HRC, escalated, `-45d`).
  - Conversations: `CONV-R1` (LON, resolved, 5-star CSAT), `CONV-R2` (HRC, open).
  - Dormitel Bookings: `DRM-R1` (confirmed, paid, 2 nights, ₱2,000), `DRM-R2` (pending, unpaid, 1 night, ₱1,500), `DRM-R3` (cancelled, paid, 2 nights, ₱3,000 — must be excluded from revenue/nights).
  - Service Applications: `LN-R1` (loan, ₱50,000, released), `WD-R1` (withdrawal, ₱10,000, declined), `MEM-R1` (membership, submitted).
- **Reconciliation Results:**
  - **Passing Reconciliations:**
    - `GET /api/dashboard` open task count, soft-delete exclusion (`TSK-R4` excluded), and request counts matched direct SQLite queries (`dashMatchesSql: true`).
    - `GET /api/reports/member-services?period=monthly` accurately excluded cancelled booking `DRM-R3` from revenue and booked nights (`totalBookedNights: 2`, `paidRevenuePhp: 2000`, `projectedRevenuePhp: 2000`, `cancelledOrDeclinedBookings: 1`) and reconciled service application counts & amounts (`totalRequestedAmountPhp: 50000`, `totalReleasedAmountPhp: 50000`) (`memSvcMatchesSql: true`).
  - **Confirmed Reconciliation Defect (`QA-D-005`, `src/server/routes/reports.ts:44-84`):**
    - On `GET /api/reports/summary?period=monthly`:
      - `kpis.totalTasks` = **`2`** (correctly filters by `created_at >= datetime('now', '-30 days')`, excluding 45-day-old `TSK-R3`).
      - `SUM(departmentComparison[].total_tasks)` = **`3`** (ignores `period` completely and aggregates all-time rows, including `TSK-R3`!).
      - `kpis.overdueTasks` also omits the `period` filter (`monthlyKpiOverdueIncludesPrePeriod: true`), counting pre-period overdue tasks while `kpis.totalTasks` excludes them.
    - **Business Impact:** Management reviewing monthly/weekly/quarterly executive summaries sees headline KPI cards that do not sum to the Department Comparison table directly beneath them on the same page.

### 3.2 `TC-RPT-002` — Export Filters & CSV/XLSX Formula-Injection Integrity (`FAIL` — `QA-D-006`)
- **Passing Controls (Formula Injection Neutralization — Verified Runtime):**
  - CSV exports of `tasks`, `requests`, and `dormitel_bookings` properly prefixed leading formula characters (`=`, `+`, `@`, `-`) with a single quote (`'`):
    - `csvEscapesCmdFormula: true` (`'=CMD|' /C calc'!A0`)
    - `csvEscapesPlusFormula: true` (`'+SUM(1,2) Completed MKT`)
    - `csvEscapesAtFormula: true` (`'@HYPERLINK("http://evil") Request`)
    - `csvEscapesMinusFormula: true` (`'-2+3 Guest Paid`)
  - XLSX export generated a valid ExcelJS workbook (`xlsxValidWorkbook: true`, `xlsxRowCount: 3`) with formula-escaped cell value `"'=CMD|' /C calc'!A0"` (`xlsxEscapesFormula: true`).
  - `GET /api/reports/export?reportType=tasks&departmentId=<MKT>` properly filtered tasks to `MKT` (`tasksDeptFilterWorked: true`).
- **Confirmed Filter Defects (`QA-D-006`, `src/server/routes/reports.ts:505-630`):**
  1. **Department Filter Ignored on `requests` Export:** `GET /api/reports/export?reportType=requests&departmentId=<MKT>` returned `REQ-R2` (`LON -> HRC`) (`requestsExportIgnoresDeptFilter: true`). Code inspection confirms `dormitel_bookings`, `membership_applications`, and `department_comparison` also ignore `departmentId`.
  2. **Period / Date-Range Filter Ignored Across All 7 Export Types:** `GET /api/reports/export?reportType=tasks&period=monthly` exported 45-day-old `TSK-R3` (`tasksExportIgnoresPeriodFilter: true`). None of the 7 export branches parse or apply `period`, `dateFrom`, or `dateTo`.

### 3.3 `TC-RPT-003` — Reporting RBAC & Cross-Department Scoping (`FAIL` — `QA-C-004`)
- **Base Permission Gating (Verified Working):**
  - `Employee MKT` (has `reports.read`, no `reports.export`) → `GET /api/reports/export` returns `403` (`mktExportStatus: 403`).
  - `Auditor` (has `reports.read` & `reports.export`) → summary `200`, export `200`.
  - Custom `no_rpt` role (lacks `reports.read`/`reports.export`) → summary `403`, export `403`.
- **Confirmed Cross-Department & PII Exposure (`QA-C-004` Reconfirmed in Stage D):**
  - `Employee MKT` queried `GET /api/reports/summary?departmentId=<HRC>` and received `HTTP 200` with `HRC` metrics (`mktReadsHrcSummaryStatus: 200`).
  - `DeptHead LON` exported both `dormitel_bookings` (`lonHeadExportsDormitelPii: true`) and `membership_applications` (`lonHeadExportsMembershipPii: true`) CSVs containing full guest/applicant names and mobile numbers outside Loans jurisdiction.

---

## 4. REMEDIATION RECOMMENDATIONS

1. **Fix `QA-D-004` (`src/lib/api.ts`):** Introduce a monotonic `cacheEpoch` counter incremented on every mutating call (`POST`/`PATCH`/`PUT`/`DELETE` except `/preview`); only store a settled `GET` response in `staffCache`/`memberCache` if its starting `epoch === currentEpoch`, and clear `memberCache` on staff CMS mutations.
2. **Fix `QA-D-005` & `QA-D-006` (`src/server/routes/reports.ts`):** Apply consistent `period` (and optional `dateFrom`/`dateTo`) SQL filters uniformly across `kpis`, `departmentComparison`, `overdueTasks`, and all 7 `/api/reports/export` branches; enforce `departmentId` filtering on `requests` (`originating_department_id = ? OR receiving_department_id = ?`).
3. **Fix `QA-C-004` (`src/server/routes/reports.ts`):** Bind non-admin/non-auditor reporting and export queries to the caller's authorized department(s) and module ownership (`MNT` for Dormitel, `MEM` for Membership Applications).
