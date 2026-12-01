# QPSTEMPC LINK — EXECUTIVE DASHBOARD PERMISSION ISOLATION VERIFICATION (WP-2)

**Document Version:** 1.0  
**Date:** 2026-11-29  
**Work Package:** WP-2 (P0) — Executive Dashboard Permission Isolation  
**Defect ID:** `QA-FG-002` *(Closes privilege-escalation gap introduced by `dashboard.executive` inside `isOrgWideElevated()`)*  
**Final Gate Status:** **`PASS`** *(Implemented, Independently Verified, Regression-Tested)*  
**Regression Test Suite:** `tests/wave1-final-gate-exec-rbac.test.ts` (`6/6 PASS`) + `tests/wave1-wp01-security.test.ts` (`7/7 PASS`)

---

## 1. PRE-FIX DEFECT AUDIT & REPRODUCTION EVIDENCE

Independent audit of `src/server/security/rbac.ts` and all authorization call sites identified a **P0 privilege-escalation defect (`QA-FG-002`)**:

1. **Over-Broad Elevation (`src/server/security/rbac.ts:14`):** `isOrgWideElevated(user)` returned `true` whenever `user.permissions.has('dashboard.executive')` was present. Because `isCrossDeptPortalAdmin`, `canManageDormitel`, `canStaffAccessMembershipApps`, `canStaffAccessServiceType`, `canAccessDepartmentOperations`, `canManageDepartmentRecords`, `canManageDepartmentInventory`, and `canAccessAllLoanData` all delegated to `isOrgWideElevated()`, assigning `dashboard.executive` to a non-management employee escalated them into a full org-wide operational administrator.
2. **Secondary Spread Across 6 Routers/Hubs:** `dashboard.executive` was also used to grant cross-department operational access in `internalMemberComms.ts` (`isCrossDeptViewer`), `wsHub.ts` (`isGlobalStaff`), `tasks.ts` (`canAccessTask`, `hasOrgWideScope`), `org.ts` (`/api/org/search`), and `reports.ts` (`/export` PII CSVs & `/summary` drilldown rows).
3. **Broken Intended Purpose (`src/server/routes/dashboard.ts:156,170`):** Ironically, `GET /api/dashboard` checked only `u.roleCode === 'management' || u.roleCode === 'sys_admin'`, so an employee granted `dashboard.executive` could tamper Dormitel room rates and create `HRC` records, yet received `orgStats: null` on the executive dashboard itself!

### Pre-Fix Reproduction Evidence (`/tmp/qpstempc-qa-wave1-final-gate/wp2_pref_repro.json`)
A synthetic employee assigned ONLY `dashboard.view`, `dashboard.executive`, `departments.workspace`, `reports.read`, `reports.export` achieved:
```json
{
  "hrcRecordCreateStatus": 201,
  "dormitelRoomTamperStatus": 200,
  "dormitelPiiCsvExportStatus": 200,
  "dashboardOrgStatsPresent": false,
  "defectConfirmed_execPermGrantsOperationalWrite": true
}
```

---

## 2. CALL-SITE AUDIT & REMEDIATION MANIFEST

Every reference to `dashboard.executive` and `isOrgWideElevated` across `src/` was audited and separated into **read-only aggregate executive visibility** vs. **operational/write/PII-export authority**:

| File Path | Final SHA-256 | Remediation Applied |
|---|---|---|
| `src/server/security/rbac.ts` | `ac71b75fb0f81adec205fb80e0c5ed21bb3720311c9fa7d090d68c866178412a` | Removed `dashboard.executive` from `isOrgWideElevated()`. Added `hasExecutiveDashboardVisibility(user)` strictly for consolidated dashboard/KPI overview, and separated `canViewOrgWideReports(user)` (aggregate KPIs) from `canExportOrgWideOperationalRecords(user)` (row-level operational/PII exports, strictly excluding `dashboard.executive`). |
| `src/server/routes/dashboard.ts` | `0ea0dd68aac57e301156a6e62d94728b7ac9f616f32a9287ebea324a3cef4849` | Switched aggregate `orgStats` and `departmentBreakdown` to `hasExecutiveDashboardVisibility(u)` while keeping operational desk counters (`pendingDormitelBookings`, `pendingMemberApplications`) gated on explicit operational permissions. |
| `src/server/routes/reports.ts` | `28c39204e2f6f8765257c0583af864fed8854b3dcbe2d5e5f2c898d97dc22204` | Kept aggregate KPIs & `department_comparison` available under `canViewOrgWideReports(u)`, while scoping `/summary` row-level `exceptions`/`drilldownRows` and ALL operational/PII `/export` types (`tasks`, `requests`, `member_services`, `dormitel_bookings`, `service_applications`, `membership_applications`) strictly via `canExportOrgWideOperationalRecords(u)` + department/module ownership. |
| `src/server/routes/internalMemberComms.ts` | `15642b368ac9d812570dc89ff99fe7b0ea042f63f49c7509c6ed7b446a249b7d` | Removed `dashboard.executive` from `isCrossDeptViewer()`. |
| `src/server/realtime/wsHub.ts` | `75c80d88e1155b71521412f549e274bf4870e2494172a5f55c7cd91e8eb53b97` | Removed `dashboard.executive` from `isGlobalStaff()` so reporting-only users cannot subscribe to unauthorized department rooms or receive confidential `internal_note` broadcasts. |
| `src/server/routes/tasks.ts` | `21fdebcf3d40768083562e469ece0fefb286ebfacf2f16e50e1a87ff38990e64` | Removed `dashboard.executive` from `canAccessTask()` and `hasOrgWideScope`. |
| `src/server/routes/org.ts` | `f9ce08dd0352fdbc3680e0a1733cc582157a8c9cdb6c7720ae1fa2a99709fd5c` | Removed `dashboard.executive` from `/api/org/search` global task query so unauthorized cross-department tasks are never returned. |

---

## 3. ROLE & PERMISSION ISOLATION VERIFICATION MATRIX

Verified in `tests/wave1-final-gate-exec-rbac.test.ts` (**6/6 PASS**) using isolated SQLite & live HTTP/WebSocket server:

| Persona / Scenario | Aggregate Dashboard (`orgStats`) & KPIs | Cross-Dept Record / Inventory Write | Dormitel Rate / Booking Desk | Membership & Loan/Service Desks | Cross-Dept MCC & WebSocket `internal_note` | Cross-Dept Task / Search & PII CSV Exports | Verdict |
|---|---|---|---|---|---|---|---|
| **Employee with `dashboard.executive` only** (`MKT`) | **ALLOWED (`200`)** — sees `orgStats`, `departmentBreakdown`, aggregate `/reports/summary` & `department_comparison` CSV; operational desk counters remain `null` | **DENIED (`403`)** (`HRC` records, `SUP` inventory) | **DENIED (`403`)** (room rate tamper & staff overview) | **DENIED (`403`)** (`/staff/membership`, `/staff/service`) | **DENIED (`403` / 0 WS leaks)** (LON thread, CRM notes, WS `internal_note`) | **DENIED (`403` / scoped)** (HRC task `403`, `/org/search` `0` results, Dormitel/Membership/Service/HRC CSVs `403`, own `MKT` CSV `200`) | **PASS** |
| **Department Head (`LON` / `SUP`)** (`QA-C-003`) | `orgStats: null` (scoped) | Own dept **ALLOWED (`201`)**; cross-dept **DENIED (`403`)** | Cross-dept **DENIED (`403`)** | Own dept **ALLOWED**; cross-dept **DENIED (`403`)** | Own dept **ALLOWED (`200`)**; cross-dept **DENIED (`403`)** | Strictly own-department scoped | **PASS** |
| **Regular Staff (`ACC`)** | `orgStats: null` | Cross-dept **DENIED (`403`)** | **DENIED (`403`)** | Scoped strictly to own desk | Cross-dept **DENIED (`403`)** | Cross-dept task **DENIED (`403`)** | **PASS** |
| **Multi-Permission Custom Role** (`dashboard.executive` + `dormitel.manage` in `MNT`) | **ALLOWED (`200`)** (`orgStats` + `pendingDormitelBookings`) | `HRC` record **DENIED (`403`)** | **ALLOWED (`200`)** (overview & `dormitel_bookings` CSV) | Membership & Service desks **DENIED (`403`)** | `LON` MCC **DENIED (`403`)** | Only explicitly granted modules accessible | **PASS** |
| **Management & SysAdmin** | **ALLOWED (`200`)** | **ALLOWED** | **ALLOWED (`200`)** | **ALLOWED** | **ALLOWED** | **ALLOWED (`200`)** | **PASS** |
| **Read-Only `auditor`** | Aggregate reports **ALLOWED (`200`)** | **DENIED (`403`)** (`HRC` record) | Rate tamper **DENIED (`403`)** | Mutations **DENIED (`403`)** (`QA-C-001`) | Mutations **DENIED (`403`)** | Read-only audit reports **ALLOWED (`200`)** | **PASS** |
| **Cross-Dept Temporary Assignee** (`user_department_assignments` `acting` in `HRC`) | `orgStats: null` | `HRC` record **DENIED (`403`)** | **DENIED (`403`)** | **DENIED (`403`)** | **DENIED (`403`)** | `HRC` task **DENIED (`403`)** *(Fail-closed; open P2 `QA-C-015` transparently documented)* | **PASS** |
| **Live Session Permission Revocation** (`PUT /api/admin/roles/:id/permissions`) | Immediately drops to `orgStats: null`, `departmentBreakdown: []` on existing Bearer token | Remains `403` | Remains `403` | Remains `403` | WS eviction active (`QA-C-002`) | `reports.export` & cross-dept `/reports/summary` immediately return **`403`** without re-login | **PASS** |

---

## 4. TRANSPARENT NOTE ON TEMPORARY DEPARTMENT ASSIGNMENTS (`QA-C-015`)

Scenario 5 verified that an employee assigned a secondary `acting` record in `user_department_assignments` currently remains **fail-closed** to their `primaryDepartmentId` across operational endpoints (`HRC` task `403`, `HRC` record `403`). No unauthorized cross-department leak exists; implementing explicit temporary-assignment delegation remains tracked transparently as open P2 defect **`QA-C-015`** for post-Wave-1 planning.
