# QPSTEMPC LINK — EXECUTIVE REPORTING ISOLATION REMEDIATION REPORT

**Document ID:** `32_EXECUTIVE_REPORTING_ISOLATION_REMEDIATION.md`  
**Workstream:** Wave 1 Final Gate — Additional Finding (`QA-FG-003`)  
**Date:** 2026-11-29  
**Defect ID:** `QA-FG-003` *(Refines `QA-FG-002` / `QA-C-004`)*  
**Severity / Priority:** High / P0  
**Final Verification Status:** **`PASS`** (Independently Reproduced, Narrowly Remediated, Full 23-Suite Regression Verified)  
**Production Deployment:** **NOT AUTHORIZED**  
**Database Schema:** Strictly **`v23`** (`src/server/db/migrations.ts` untouched; Migration v24 NOT applied)

---

## 1. ORIGINAL FINDING & AFFECTED ENDPOINTS

During independent GitHub source review following Wave 1 Final Gate revalidation, an authorization/data-exposure concern was flagged regarding users granted only the `dashboard.executive` permission (without `management`, `sys_admin`, `admin.system`, `auditor`, or `portal.admin`).

### Endpoints Investigated (Static Inspection + Runtime Reproduction)

| Endpoint / Surface | Exposure Confirmed Pre-Fix? | Findings Summary |
|---|---|---|
| `GET /api/reports/summary` (`workloadByEmployee`) | **YES — CONFIRMED (HIGH)** | Returned ALL active employees across ALL 12 departments (`id`, `employee_code`, `full_name`, `department_name`, `active_tasks`, `completed_tasks`, `overdue_tasks`) both on org-wide requests and when filtered with `?departmentId=<HRC>`. |
| `GET /api/reports/summary` (`exceptions`, `drilldownRows`) | **YES — CONFIRMED (MEDIUM)** | Returned assigned-department operational task/request titles and employee assignee names to pure executive-only viewers who held no operational read permissions (`tasks.read`, `requests.read`, `projects.read`, `research.read`). |
| `GET /api/reports/export` (`tasks`, `requests`, `member_services`) | **YES — CONFIRMED (HIGH/MEDIUM)** | Lacked explicit module-permission checks (`tasks.read`, `requests.read`, `portal.inbox.read`) for non-org-wide operational callers; a pure executive-only user with `reports.export` could export assigned-department tasks, requests, and member-service conversation PII (`member_code`, `member_name`, `subject`, `assigned_employee`) with `HTTP 200`. |
| `GET /api/reports/export` (`dormitel_bookings`, `service_applications`, `membership_applications`) | **NO** *(Already `403`)* | Already protected by `canExportOrgWideOperationalRecords()` + module guards (`canManageDormitel`, `getAllowedServiceTypesForStaff`, `canStaffAccessMembershipApps`). |
| `GET /api/reports/member-services` | **NO** *(Aggregate-only verified)* | All 9 queries return strictly aggregate `COUNT`/`SUM`/`AVG`/`GROUP BY` metrics (zero employee identities, individual conversations, member PII, Dormitel guest PII, or loan-level records). |
| `GET /api/dashboard` | **NO** *(Aggregate-only verified)* | `hasExecutiveDashboardVisibility()` gates strictly 8 integer `orgStats` counters and per-department aggregate `departmentBreakdown`; operational desk counters remain `null`. |
| Codebase-wide search (`hasExecutiveDashboardVisibility`, `dashboard.executive`, `canViewOrgWideReports`, `canExportOrgWideOperationalRecords`) | **NO additional routes affected** | Complete grep across `src/` and `server.ts` confirmed only `src/server/security/rbac.ts`, `src/server/routes/dashboard.ts`, and `src/server/routes/reports.ts` reference these helpers. |

---

## 2. EXACT ROOT CAUSE

1. **Query-Order Scope Bug in `src/server/routes/reports.ts` (lines 114–127 pre-fix):**  
   `GET /api/reports/summary` resolved `departmentId` via `resolveAuthorizedDepartmentScope(req.user!, req.query.departmentId)` using `canViewOrgWideReports(user)` (which intentionally returns `true` for `dashboard.executive` so consolidated KPIs and `departmentComparison` can be computed). However, `workloadByEmployee` was queried **before** `canReadOrgWideRows` / `rowScopedDeptId` was evaluated, passing the org-wide `departmentId` (`null` or any requested department such as `HRC`) directly into `SELECT u.id, u.employee_code, u.full_name, d.name ... FROM users u`.
2. **Missing Executive-Only Row Suppression (`exceptions` / `drilldownRows`):**  
   Because `rowScopedDeptId` fell back to `req.user!.primaryDepartmentId` instead of suppressing row-level records for executive-only viewers, pure executive viewers still received task titles, request titles, and assignee names for their assigned department.
3. **Missing Module Read-Permission Gates on Operational CSV/XLSX Exports (`GET /api/reports/export`):**  
   While `dormitel_bookings`, `service_applications`, and `membership_applications` checked module ownership, `tasks`, `requests`, and `member_services` relied solely on `reports.export` + department scoping without verifying `tasks.read`, `requests.read`, or `portal.inbox.read` when `!canExportOrgWideOperationalRecords(u)`.

---

## 3. PRE-FIX RUNTIME REPRODUCTION EVIDENCE

Executed against an isolated synthetic SQLite v23 database (`/tmp/qpstempc-qa-wave1-final-gate/repro_exec_reporting_pref.json`) using synthetic Account A (`EMP-EXEC-900`, `MKT`, custom role `exec_only_repro` holding ONLY `dashboard.view`, `dashboard.executive`, `reports.read`, `reports.export`) and synthetic employees/records across `HRC`, `LON`, `MKT`, `MIS`, `SUP`, and `ACC`:

- `GET /api/reports/summary?period=monthly&reportType=tasks` → **`HTTP 200`**:
  - `workloadByEmployee` returned **8 employee rows**, leaking **6 cross-department employees**:
    - `EMP-HRC-901:SENTINEL_EMP_HRC_NAME:HR / Compliance`
    - `EMP-LON-902:SENTINEL_EMP_LON_HEAD:Loans`
    - `EMP-MIS-903:SENTINEL_EMP_MIS_NAME:MIS`
    - `EMP-SUP-904:SENTINEL_EMP_SUP_NAME:Supplies`
    - `EMP-ACC-905:SENTINEL_EMP_ACC_NAME:Accounting`
    - `REP-0001:Repro SysAdmin:MIS`
  - `exceptions` returned `["Marketing:SENTINEL_TASK_MKT_OWN"]`.
  - `drilldownRows` returned `["Marketing:SENTINEL_TASK_MKT_OWN:SENTINEL_EMP_MKT_NAME"]`.
- `GET /api/reports/summary?period=monthly&reportType=tasks&departmentId=<HRC_ID>` → **`HTTP 200`**:
  - `workloadByEmployee` leaked `["EMP-HRC-901:SENTINEL_EMP_HRC_NAME:HR / Compliance"]`.
- `GET /api/reports/export?reportType=tasks&format=csv` → **`HTTP 200`** with `TSK-MKT-906,SENTINEL_TASK_MKT_OWN,...,SENTINEL_EMP_MKT_NAME` despite lacking `tasks.read`.
- `GET /api/reports/export?reportType=requests&format=csv` → **`HTTP 200`** with `REQ-MKT-906,SENTINEL_REQ_MKT_OWN,...` despite lacking `requests.read`.
- `GET /api/reports/export?reportType=member_services&format=csv` → **`HTTP 200`** despite lacking `portal.inbox.read`.

---

## 4. SOURCE FILES CHANGED & SHA-256 INTEGRITY

Only two application source files were narrowly modified; zero schema migrations, zero frontend files, zero dependencies, and zero database files were touched.

| File | Pre-Fix SHA-256 | Post-Fix SHA-256 | Summary of Change |
|---|---|---|---|
| `src/server/security/rbac.ts` | `ac71b75fb0f81adec205fb80e0c5ed21bb3720311c9fa7d090d68c866178412a` | `2c4c3298d439475e5b10a71dfa8ac7b2c65f7a3128506f3de749644de9cdfa4e` | Added `isExecutiveOnlyReportViewer(user)` returning `hasExecutiveDashboardVisibility(user) && !canExportOrgWideOperationalRecords(user)`. |
| `src/server/routes/reports.ts` | `28c39204e2f6f8765257c0583af864fed8854b3dcbe2d5e5f2c898d97dc22204` | `34b011ec37d42422fbbd7757549049434a89fad1827104f276961533f8cd0b58` | Suppressed `workloadByEmployee`, `exceptions`, and `drilldownRows` (`[]`) server-side for `isExecutiveOnlyReportViewer(u)` while preserving aggregate `kpis` (including pure aggregate `exceptionCount`) and `departmentComparison`; added explicit `tasks.read`, `requests.read`, and `portal.inbox.read` gates on non-elevated operational exports in `GET /api/reports/export`. |
| `tests/wave1-final-gate-reporting-isolation.test.ts` | *(New file)* | `0822fd0c3496ffe2ca5739e5616a64956903c9d3acb853597f92256fce5f0d29` | Added dedicated 7-test (11-assertion) negative-authorization & sentinel-leakage regression suite across 6 departments and 4 role archetypes. |

### Protected Baseline Verification (Byte-Identical)

- **Source Fingerprint (116 files under `src/` + `server.ts`):** `31a33deffc2489267eee54d23922ef6b820133a39faab3ff037bfb912fb4c94e` → `39976e47af7bd79c00ec1ee5c1800eab0db22a1c158cc2f00c69daf028d65df8` (delta confined strictly to `rbac.ts` and `reports.ts`).
- `src/server/db/migrations.ts`: **`67f36a5831df95ddcc085e379b19781bacb33f102e450dc6f327a91b3aa60ce8`** (**UNTOUCHED**; schema strictly `v23`).
- `src/pages/portal/PortalLoanEstimatorPage.tsx`: **`3dfab675ebcda6cdc1a576c0f35f257646cced4094383c06740ed0316665d22d`** (**UNTOUCHED**).
- `data/qpstempc_link.sqlite`: **`a493e54fdbf5ee3538b7a60accebfe1bebae6617f0de7b63fe0d35eb421e676b`** (`1,302,528` B, **UNTOUCHED**; `schema_migrations`: `maxV = 23, cnt = 23`).

---

## 5. AUTHORIZATION BEHAVIOR: BEFORE VS. AFTER REMEDIATION

| Endpoint / Property | Account A: Executive-Only (`dashboard.executive`) — BEFORE | Account A: Executive-Only (`dashboard.executive`) — AFTER | Account B: `dept_head` (`LON`) | Account C: `management` | Account D: Regular Staff (`ACC`) |
|---|---|---|---|---|---|
| `GET /api/dashboard` | Aggregate `orgStats` & `departmentBreakdown`; null desk counters | **Unchanged (Verified clean):** Aggregate `orgStats` & `departmentBreakdown`; null desk counters | `orgStats: null`, `LON`-only | Full org-wide `orgStats` & desk counters | `orgStats: null`, `ACC`-only |
| `GET /api/reports/summary` → `kpis` & `departmentComparison` | Aggregate KPIs + 12-dept comparison | **Aggregate KPIs (incl. aggregate `exceptionCount`) + 12-dept comparison** | `LON`-only (`403` on other dept) | Full org-wide (or filtered dept) | `ACC`-only (`403` on other dept) |
| `GET /api/reports/summary` → `workloadByEmployee` | **LEAKED all 12 departments' employees & HRC employees** | **`[]` (empty array; zero employee IDs, codes, names, or workload rows)** | `LON` employees ONLY | All active employees org-wide | `ACC` employees ONLY |
| `GET /api/reports/summary` → `exceptions` | Returned own-dept overdue task/request titles | **`[]` (empty array; zero task/request titles or codes)** | `LON` exceptions ONLY | Org-wide exceptions | `ACC` exceptions ONLY |
| `GET /api/reports/summary` → `drilldownRows` (`tasks`/`requests`/`projects`/`research`) | Returned own-dept task/request/project/research titles & assignee names | **`[]` (empty array across all 4 report types & all dept filters)** | `LON` rows ONLY | Org-wide drilldowns | `ACC` rows ONLY |
| `GET /api/reports/member-services` | Pure aggregate KPIs | **Pure aggregate KPIs (zero employee/member/CRM/Dormitel PII)** | `LON`-scoped aggregate + `loan` service KPIs | Full org-wide aggregate KPIs | `ACC`-scoped aggregate + `ACC` service KPIs |
| `GET /api/reports/export?reportType=department_comparison` | `200 OK` aggregate CSV/XLSX | **`200 OK` aggregate CSV/XLSX (zero sentinels)** | `200 OK` (`LON` row only) | `200 OK` (all departments) | `403` (lacks `reports.export`) |
| `GET /api/reports/export` (`tasks`, `requests`, `member_services`) | **`200 OK` even without `tasks.read` / `requests.read` / `portal.inbox.read`** | **`403 FORBIDDEN` without explicit module read permission (and strictly own-dept if separately held; `403` on cross-dept)** | `200 OK` own `LON` dept ONLY (`403` cross-dept) | `200 OK` org-wide | `403` (lacks `reports.export`) |
| `GET /api/reports/export` (`dormitel_bookings`, `service_applications`, `membership_applications`) | `403 FORBIDDEN` | **`403 FORBIDDEN` (CSV & XLSX)** | `403` (except `LON` `loan` service apps) | `200 OK` org-wide | `403` |

---

## 6. RESIDUAL RISKS & LIMITATIONS

1. **Hybrid Custom Roles:** If an administrator intentionally creates a custom role combining `dashboard.executive` + `reports.export` + `tasks.read`, that user can still export operational tasks for their **own assigned department only** (never cross-department, which remains `403`), while `GET /api/reports/summary` continues to withhold `workloadByEmployee`/`exceptions`/`drilldownRows` unless elevated to `management`/`sys_admin`/`auditor`/`portal.admin`.
2. **Pre-Existing Wave 2 Backlog Unchanged:** Reporting period-vs-comparison alignment (`QA-D-005`), export period filter parity (`QA-D-006`), and temporary `acting` assignment scoping (`QA-C-015`) remain outside this targeted P0 patch and queued for Wave 2.
3. **Governance Gates Remain Active:** WP-04 / Migration v24 (`QA-D-003`), DepEd DO 020 EIR legal basis (`QA-B-C2`/`C3`/`C4`), Public Loan Calculator redesign (`QA-D-002`), and physical device verification (`TC-UX-003`) remain `PENDING APPROVAL` / `BLOCKED`. Production deployment remains **NOT AUTHORIZED**.

---

## 7. FINAL RELEASE RECOMMENDATION

**`READY FOR MANAGEMENT FINAL REVIEW`**

The executive reporting isolation defect (`QA-FG-003`) was independently reproduced, narrowly remediated server-side without altering schema v23 or weakening any Wave 1 control, and verified by **23/23 Vitest test files (`133/133` tests `PASS`)**, clean `npm run build`, and clean `npx tsc --noEmit`. Production deployment remains **NOT AUTHORIZED** pending Management, DPO, and Legal sign-offs (`docs/QA/31_FINAL_MANAGEMENT_GATE_CHECKLIST.md`).
