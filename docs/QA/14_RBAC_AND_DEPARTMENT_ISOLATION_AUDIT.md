# QPSTEMPC LINK — STAGE C AUDIT REPORT: RBAC & DEPARTMENT ISOLATION

**Report ID:** `QA-STAGE-C-14`  
**Audit Date:** 2026-11-28  
**Audit Scope:** All 6 Baseline Roles (`sys_admin`, `management`, `dept_head`, `research_staff`, `employee`, `auditor`), All 12 Departments (`MKT`, `LON`, `COL`, `ACC`, `MEM`, `HRC`, `MIS`, `SAT`, `CRK`, `RNI`, `MNT`, `SUP`), Vertical & Horizontal Authorization, Cross-Department Isolation, Department-Code Fallback Logic, Temporary/Acting Assignments, Approval Separation of Duties (SoD), Dynamic Permission Revocation  
**Tested Source Snapshot SHA-256:** `ac4278f7d5cff69af01552ebdee9a91f6f505b265b7fbede805839e5ab6dbcbf`  
**Execution Environment:** Isolated temporary DBs under `/tmp/qpstempc-qa-stage-c/run-c2-rbac/` and `/tmp/qpstempc-qa-stage-c/run-c5-file-offline-audit/`  
**Evidence Harnesses:** `audit-c2-rbac.ts` (`evidence-c2-rbac.json`), `audit-c5-file-offline-audit.ts`, `audit-c5b-micro.ts`

---

## 1. EXECUTIVE SUMMARY

This domain uncovered the **most severe security defect in QPSTEMPC LINK (`QA-C-001` — Critical)** along with **three High-severity authorization/isolation failures (`QA-C-003`, `QA-C-004`, `QA-C-008`)** and **one Low-severity delegation defect (`QA-C-015`)**.

While core administrative endpoints (`/api/admin/*`), horizontal task reads/edits/deletes, REST role demotion enforcement, and Approval Separation of Duties (`SOD_VIOLATION`) enforce permissions properly, **department-level isolation and explicit RBAC enforcement break down in five distinct ways**:
1. **`QA-C-001` (Critical — Confirmed Vulnerability, `TC-RBAC-005`):** Department-code fallback checks in Dormitel (`dormitel.ts:287-296`), Service/Membership Applications (`serviceApplications.ts:158-189`), and Global Search (`org.ts:542-623`) **completely bypass explicit RBAC permissions**, allowing a **read-only `auditor`** (or standard `employee` lacking `dormitel.manage`) assigned to `MNT`, `MEM`, or `LON` to **modify room rates, confirm bookings, approve cooperative membership applications, and approve ₱50,000 loan applications (`HTTP 200 OK`)**.
2. **`QA-C-003` (High — Confirmed Vulnerability, Expansion of `QA-B-014`):** `dept_head` is hardcoded into org-wide cross-department allowlists across Workspaces (`departments.ts:37`), Department Records (`departments.ts:304-311, 367-375`), `SUP`/`MIS`/`MNT` specialized inventories (`departments.ts:416-635`), Member Communications Center (`internalMemberComms.ts:103-112`), Loan Assessments (`loans.ts:33-35`), and WebSockets (`wsHub.ts:199-207`). A `LON` Department Head can read `HRC` private tasks/MCC threads, inject and overwrite `HRC` records, write `MIS` assets, and receive live `HRC` internal notes over WebSocket.
3. **`QA-C-004` (High — Confirmed Vulnerability):** `/api/reports/summary`, `/api/reports/member-services`, and `/api/reports/export` do not bind `departmentId` to the caller's department or check module-specific ownership — letting a standard `MKT` employee view `HRC` reports and letting a `LON` Dept Head export **all Dormitel bookings and Membership Applications (including guest/applicant mobile numbers)** as CSV (`HTTP 200 OK`).
4. **`QA-C-008` (Medium — Confirmed Vulnerability):** Standard `MKT` employees with `tasks.write`, `requests.write`, or `documents.write` can inject tasks into `HRC`, spoof `ACC` as `originatingDepartmentId` on interdepartmental requests, and create document folders inside `HRC` (`HTTP 201 Created`).
5. **`QA-C-015` (Low — Confirmed Software Defect, `TC-RBAC-006`):** `user_department_assignments` (`acting`/`secondary` assignments) created via `/api/org/employees/:id/assignments` are ignored by `GET /api/departments/:id/workspace` (`departments.ts:36-37`), rendering temporary inter-department assistance delegation non-functional in workspaces.

---

## 2. SIX-ROLE VERTICAL AUTHORIZATION MATRIX (RUNTIME EVIDENCE)

| Endpoint | `sys_admin` (MIS) | `management` (ACC) | `dept_head` (LON) | `research_staff` (RNI) | `employee` (MKT) | `auditor` (ACC) | Verdict |
|---|---:|---:|---:|---:|---:|---:|---|
| `GET /api/admin/users` | `200` | `403` | `403` | `403` | `403` | `403` | **PASS** |
| `GET /api/admin/roles` | `200` | `403` | `403` | `403` | `403` | `403` | **PASS** |
| `GET /api/admin/audit-logs` | `200` | `403` | `403` | `403` | `403` | `200` | **PASS** |
| `GET /api/admin/backups` | `200` | `403` | `403` | `403` | `403` | `403` | **PASS** |
| `GET /api/admin/integrations` | `200` | `403` | `403` | `403` | `403` | `403` | **PASS** |
| `GET /api/internal/portal-admin/members` | `200` | `200` | `200` | `403` | `403` | `403` | **PASS** *(Note over-broad `dept_head` seed)* |
| `POST /api/broadcasts/audiences` | `400` *(authz ok)* | `400` *(authz ok)* | `400` *(authz ok)* | `403` | `400` *(authz ok)* | `403` | **PASS** |
| `GET /api/reports/summary?departmentId=HRC` | `200` | `200` | `200` | `200` | **`200`** | `200` | **FAIL (`QA-C-004`)** |
| `GET /api/reports/export?reportType=dormitel_bookings` | `200` | `200` | **`200`** *(PII)* | `200` | `403` | `200` | **FAIL (`QA-C-004`)** |
| `PATCH /api/dormitel/staff/rooms/:id` *(user in `MNT`)* | `200` | `200` | `200` | N/A | `200` | **`200`** *(Read-only Auditor!)* | **FAIL (`QA-C-001`)** |
| `PATCH /api/applications/staff/membership/:id` *(user in `MEM`)* | `200` | `200` | `200` | N/A | `200` | **`200`** *(Read-only Auditor!)* | **FAIL (`QA-C-001`)** |
| `PATCH /api/applications/staff/service/:id` *(user in `LON`)* | `200` | `200` | `200` | N/A | `200` | **`200`** *(Read-only Auditor!)* | **FAIL (`QA-C-001`)** |

---

## 3. CONFIRMED DEFECTS & RUNTIME EVIDENCE

### 3.1 `QA-C-001` — Department-Code Fallback Bypasses Explicit RBAC Permissions (Critical — Confirmed Vulnerability)
- **Source Paths:**
  - `src/server/routes/dormitel.ts:287-296` (`canManageDormitel`)
  - `src/server/routes/serviceApplications.ts:158-189` (`canStaffAccessMembershipApps`, `canStaffAccessServiceType`)
  - `src/server/routes/org.ts:542-546, 580-586, 619-623` (`GET /api/org/search`)
- **Root Cause:** Authorization helper functions return `true` if the caller's `departmentCode` matches hardcoded operational department codes (`MNT`, `SAT`, `MEM`, `ACC`, `LON`, `COL`) **without checking whether the caller holds write/management permissions or rejecting read-only roles (`auditor`)**.
- **Reproducible Runtime Proof (`evidence-c2-rbac.json`, Check `RBAC-DEPT-FALLBACK`):**
  1. Synthetic user `Auditor MNT` (`roleCode: 'auditor'`, permissions limited to `dashboard.view`, `org.view`, `reports.read`, `reports.export`, `knowledge.read`, `broadcasts.read`, `admin.audit`):
     - `PATCH /api/dormitel/staff/bookings/1` (`status: 'confirmed'`) → **`HTTP 200 OK`**
     - `PATCH /api/dormitel/staff/rooms/1` (`guestRatePhp: 1`) → **`HTTP 200 OK`** (room pricing tampered by read-only auditor!)
  2. Synthetic user `Auditor MEM` (`roleCode: 'auditor'`, `primaryDepartment: MEM`):
     - `GET /api/applications/staff/membership` → **`HTTP 200 OK`**
     - `PATCH /api/applications/staff/membership/1` (`status: 'approved', issuedMembershipNumber: 'QPS-AUDITOR-BYPASS'`) → **`HTTP 200 OK`** (cooperative membership approved by read-only auditor!)
  3. Synthetic user `Auditor LON` (`roleCode: 'auditor'`, `primaryDepartment: LON`):
     - `GET /api/applications/staff/service` → **`HTTP 200 OK`**
     - `PATCH /api/applications/staff/service/1` (`status: 'approved'`) → **`HTTP 200 OK`** (₱50,000 loan application approved by read-only auditor!)
- **Recommended Remediation (Post-Audit):** Require explicit RBAC permissions (`dormitel.manage`, `applications.membership.manage`, `applications.service.manage` or equivalent) for all mutations; enforce `roleCode !== 'auditor'` and combine permission checks with department scoping via logical `AND` rather than `OR`.

### 3.2 `QA-C-003` — Systemic `dept_head` Cross-Department Isolation Breakdown (High — Confirmed Vulnerability, Expands `QA-B-014`)
- **Source Paths:**
  - `src/server/routes/departments.ts:37, 304-311, 367-375, 416-635`
  - `src/server/routes/internalMemberComms.ts:103-112` (`isCrossDeptViewer`)
  - `src/server/routes/loans.ts:33-35` (`isCrossDept`)
  - `src/server/realtime/wsHub.ts:199-207` (`isGlobalStaff`)
  - `src/server/db/migrations.ts:2105-2118` (`BASELINE_ROLES` grants every `dept_head` global `dormitel.manage`, `loan_calculator.admin`, `portal.members.verify`, `portal.content.manage`, `broadcasts.approve`)
- **Reproducible Runtime Proof (`evidence-c2-rbac.json` + `evidence-c4-ws.json`):**
  - `DeptHead LON` → `GET /api/departments/<HRC>/workspace` → **`200 OK`** (`tasksCount: 1` exposing confidential HRC task).
  - `DeptHead LON` → `POST /api/departments/<HRC>/records` → **`201 Created`** (injected record into HRC!).
  - `DeptHead LON` → `PATCH /api/departments/<HRC>/records/<hrcRecId>` → **`200 OK`** (tampered with HRC personnel case!).
  - `DeptHead LON` → `GET /api/internal/member-comms/conversations/<hrcConvId>` → **`200 OK`** (read confidential HRC member inquiry, while `Employee LON` received `403`).
  - `DeptHead LON` → WebSocket live broadcast of HRC `internal_note` → **`lonDeptHeadReceivedHrcInternalNoteLive: true`**.
  - `DeptHead HRC` → `GET /api/loans/assessments` → **`200 OK`**.

### 3.3 `QA-C-004` — Unscoped Reports & Exports Cross-Department PII Extraction (High — Confirmed Vulnerability)
- **Source Path:** `src/server/routes/reports.ts:27-630`
- **Reproducible Runtime Proof (`evidence-c2-rbac.json`, `evidence-c5-file-offline-audit.json`):**
  - `Employee MKT` → `GET /api/reports/summary?departmentId=<HRC>` → **`200 OK`**; `GET /api/reports/member-services` → **`200 OK`**.
  - `DeptHead LON` → `GET /api/reports/export?reportType=dormitel_bookings&format=csv` → **`200 OK`** (`dormLeaksGuestPhone: true`, exporting `+639179991122`).
  - `DeptHead LON` → `GET /api/reports/export?reportType=membership_applications&format=csv` → **`200 OK`** (`memAppsLeaksPhone: true`, exporting `+639178883344`).

### 3.4 `QA-C-008` — Cross-Department Write Injection in Tasks, Requests & Document Folders (Medium — Confirmed Vulnerability)
- **Source Paths:** `src/server/routes/tasks.ts:283`, `src/server/routes/requests.ts:121`, `src/server/routes/documents.ts:204, 344`
- **Reproducible Runtime Proof (`evidence-c2-rbac.json`, Check `RBAC-CROSS-DEPT-INJECT`):**
  - Standard `Employee MKT` → `POST /api/tasks` with `departmentId: <HRC>` → **`201 Created`**.
  - Standard `Employee MKT` → `POST /api/requests` with `originatingDepartmentId: <ACC>` → **`201 Created`** (originating department spoofed as Accounting).
  - Standard `Employee MKT` → `POST /api/documents/folders` with `departmentId: <HRC>` → **`201 Created`**.

### 3.5 `QA-C-015` — Secondary / Acting Assignments Ignored by Department Workspace Access (Low — Confirmed Software Defect, `TC-RBAC-006`)
- **Source Path:** `src/server/routes/departments.ts:36-37`
- **Reproducible Runtime Proof (`evidence-c5b-micro.json`):**
  - `POST /api/org/employees/<empMkt>/assignments` with `{ departmentId: <HRC>, assignmentType: 'acting', startDate: '2026-01-01' }` → `HTTP 201`.
  - Subsequent `GET /api/departments/<HRC>/workspace` by `empMkt` returned `tasks: []` (0 tasks visible despite seeded HRC task `TSK-M-HRC`) because `departments.ts` checks only `u.primaryDepartmentId === deptId` and never queries `user_department_assignments`.

---

## 4. VERIFIED PASSING CONTROLS
- **Horizontal Task IDOR (`RBAC-HORIZONTAL-TASK`):** `Employee MKT` attempting `GET`/`PATCH`/`DELETE /api/tasks/<hrcTaskId>` → **`403` / `403` / `403` (PASS)**.
- **Immediate REST Revocation (`RBAC-REST-REVOKE`):** Demoting `sys_admin` → `employee` immediately changes `GET /api/admin/users` from `200` to **`403` (PASS)**. *(Contrast with WebSocket stale permission retention in Report `16` / `QA-C-002`.)*
- **Approval Separation of Duties (`RBAC-SOD-VERIFIED`):** Submitter attempting to approve own request via `POST /api/approvals/:id/act` (`decision: 'approve'`) → **`403 SOD_VIOLATION` (PASS)**.
