# QPSTEMPC LINK — PHASE 8: DEPARTMENTAL WORKFLOWS & CORE OPERATIONS TEST REPORT

**Audit Stage:** Stage B — Core Quality Execution  
**Audit Date:** 2026-11-28  
**Departments Audited:** All 12 QPSTEMPC Cooperative Departments (`MKT`, `LON`, `COL`, `ACC`, `MEM`, `HRC`, `MIS`, `SAT`, `CRK`, `RNI`, `MNT`, `SUP`) + Core Cross-Department Modules (`MOD-03`–`MOD-14`, `MOD-24`)

---

## 1. BASELINE AUTOMATED SUITE + INDEPENDENT AUDIT COVERAGE

- **Existing Vitest Suites Executed (Isolated):**
  - `tests/operations-workflows.test.ts`: **7/7 PASS** (`329 ms`) — covers tasks, interdepartmental requests, multi-step approvals, documents/versioning, projects, meetings, knowledge base, collaboration channels, inquiries, and backup verify-restore.
  - `tests/phase1-automation-and-preview.test.ts`: **3/3 PASS** (`227 ms`) — covers SLA alerting, document expiration, scheduled backup, and document previews.
  - `tests/phase1-audit-hardening.test.ts`: **5/5 PASS** (`354 ms`) — covers audit immutability, request transitions, security headers, and backup WAL sidecar cleanup.
  - `tests/phase2-realtime-bulk-and-offline.test.ts`: **3/3 PASS** (`291 ms`) — covers bulk task/request updates and recurring task auto-spawn.
- **Independent Stage B Audit Script:** `/tmp/qpstempc-qa-stage-b/audit-b4-departments-workflows.ts` — exercises all 12 departments, cross-department boundaries, specialized `SUP`/`MIS`/`MNT` inventories, audit logging completeness, and `runAutomationSweep()` token-purge verification.

---

## 2. ALL 12 COOPERATIVE DEPARTMENTS VERIFICATION MATRIX

Every single one of the 12 seeded QPSTEMPC departments was tested independently via `GET /api/departments/:id/workspace`, `POST /api/departments/:id/records`, `PATCH /api/departments/:deptId/records/:recordId`, and post-write persistence check:

| # | Dept Code | Department Name | Workspace GET | Record Create POST | Record Update PATCH | Persisted Status Match | Specialized Module / Notes | Overall Status |
|---|---|---|---|---|---|---|---|---|
| 1 | `MKT` | Marketing & Communications | `200` | `201` | `200` | `1/1` (`in_progress`) | Cross-dept employee scoping verified (`isScopedOverview=true` on ACC; `403` on ACC write) | **PASS** |
| 2 | `LON` | Loans Department | `200` | `201` | `200` | `1/1` (`in_progress`) | Loan calculator & assessments audited in Report `11`; **`dept_head` cross-dept inventory defect (`QA-B-014`)** | **PASS** (workspace) / **FAIL** (scoping) |
| 3 | `COL` | Collection Department | `200` | `201` | `200` | `1/1` (`in_progress`) | Remittance parser negative-amount defect (`QA-B-008`) | **PASS** (workspace) |
| 4 | `ACC` | Accounting Department | `200` | `201` | `200` | `1/1` (`in_progress`) | Interdepartmental requests & financial reporting | **PASS** |
| 5 | `MEM` | Membership Department | `200` | `201` | `200` | `1/1` (`in_progress`) | Restart durability verified (`TC-PERSIST-001`) + member verification workflow verified | **PASS** |
| 6 | `HRC` | Human Resources & Compliance | `200` | `201` | `200` | `1/1` (`in_progress`) | **Cross-dept visibility leak to non-HRC `dept_head` (`QA-B-014`)** | **PASS** (workspace) / **FAIL** (scoping) |
| 7 | `MIS` | Management Information Systems | `200` | `201` | `200` | `1/1` (`in_progress`) | Specialized `mis_assets`: **`PATCH` writes 0 audit logs (`QA-B-013`)**; writable by non-MIS `dept_head` (`QA-B-014`) | **FAIL** (audit & scoping) |
| 8 | `SAT` | Satellite Office Operations | `200` | `201` | `200` | `1/1` (`in_progress`) | Workspace CRUD & persistence verified | **PASS** |
| 9 | `CRK` | Credit & Risk / Committee Desk | `200` | `201` | `200` | `1/1` (`in_progress`) | Workspace CRUD & persistence verified | **PASS** |
| 10 | `RNI` | Research & Insights | `200` | `201` | `200` | `1/1` (`in_progress`) | Workspace CRUD verified (surveys covered in baseline `operations-workflows.test.ts`) | **PASS** |
| 11 | `MNT` | Maintenance & Facilities | `200` | `201` | `200` | `1/1` (`in_progress`) | Specialized `maintenance_equipment`: **`POST` writes 0 audit logs & no `PATCH` update endpoint (`QA-B-013`)**; writable by non-MNT `dept_head` (`QA-B-014`) | **FAIL** (audit, CRUD & scoping) |
| 12 | `SUP` | Supplies & Procurement | `200` | `201` | `200` | `1/1` (`in_progress`) | Insufficient-stock rollback **PASS**; **`adjustment` cannot reduce stock (`QA-B-011`)**; writable by non-SUP `dept_head` (`QA-B-014`) | **FAIL** (adjustments & scoping) |

---

## 3. CONFIRMED DEPARTMENTAL & OPERATIONAL WORKFLOW DEFECTS

### `QA-B-014` — Cross-Department Privilege Bleed for `dept_head` Role Across All Workspaces & Specialized Inventories (Medium — Confirmed Defect)
- **Source:** `src/server/routes/departments.ts:37, 417, 455, 527, 574, 601`
- **Reproduction Evidence (`audit-b4-departments-workflows.ts`):**
  1. Provisioned synthetic user `lon.head@qpstempc.test` with role `dept_head` assigned strictly to `LON` (Loans).
  2. `GET /api/departments/<HRC_ID>/workspace` as `lon.head` returned `isScopedOverview: false` and exposed HRC's full operational records (`records.length = 1`) — even though `HRC` handles sensitive employee/HR records.
  3. `POST /api/departments/mis/assets` as `lon.head` succeeded with **`HTTP 201`** (`assetTag: MIS-CROSS-DEPT-01`).
  4. `POST /api/departments/maintenance/equipment` as `lon.head` succeeded with **`HTTP 201`** (`equipmentCode: MNT-CROSS-01`).
- **Root Cause:** Line 37 grants `canViewOperational = isDeptMember || u.roleCode === 'dept_head'` globally across all 12 departments, and the `SUP`, `MIS`, and `MNT` mutation routes only check `requirePermission('departments.manage_records')` without verifying `primaryDepartmentId` belongs to `SUP`/`MIS`/`MNT` (or `sys_admin`/`management`).
- **Impact:** Violates least-privilege departmental segregation (especially concerning for `HRC` confidentiality and `SUP`/`MIS`/`MNT` asset custody). Full RBAC matrix verification will continue in Stage C Phase 7.

### `QA-B-013` — Missing Audit Logs on MIS/MNT Writes & Missing Update Endpoint for Maintenance Equipment (Low — Confirmed Defect)
- **Source:** `src/server/routes/departments.ts:573-635`
- **Reproduction Evidence:**
  - `PATCH /api/departments/mis/assets/:id` → `HTTP 200`, `audit_logs` row delta = **`0`**.
  - `POST /api/departments/maintenance/equipment` → `HTTP 201`, `audit_logs` row delta = **`0`**.
  - `PATCH /api/departments/maintenance/equipment/:id` → **`HTTP 404`** (endpoint not implemented; once equipment is created, its `condition_status` and service dates cannot be updated via API).

### `QA-B-011` — Supplies Inventory Adjustment Cannot Perform Downward Stock Reconciliation (Low — Confirmed Defect)
- **Source:** `src/server/routes/departments.ts:458-486`
- **Reproduction Evidence:** `POST /api/departments/supplies/movements` with `{ movementType: 'adjustment', quantity: -2 }` fails validation (`HTTP 400`, `.positive()` required), while `quantity: +2` unconditionally increments stock (`10 -> 12`). Downward stock corrections (shrinkage, expired/damaged stock) cannot be accurately recorded without misclassifying them as departmental `issuance`.

### `QA-B-010` — Automation Scheduler Token Purge Queries Nonexistent Tables (Medium — Confirmed Defect)
- **Source:** `src/server/services/automationScheduler.ts:396-403`
- **Reproduction Evidence:** Executed `runAutomationSweep(db, cfg)` after seeding a 48-hour-expired row in `password_reset_tokens`. Expired row count remained `1 -> 1` because scheduler runs `DELETE FROM password_recovery_tokens` and `DELETE FROM member_recovery_tokens` inside a silent `catch {}`, neither of which exists in the database schema (`sqlite_master` contains `password_reset_tokens` and `member_otp_challenges`).
