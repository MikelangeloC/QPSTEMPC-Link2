# QPSTEMPC LINK — PHASE 5: DATA INTEGRITY TEST MATRIX

**Audit Stage:** Stage B — Core Quality Execution  
**Audit Date:** 2026-11-28  
**Execution Mode:** Isolated Temporary SQLite DBs + Read-Only Live Baseline Integrity Verification  

---

## 1. SCHEMA & REFERENTIAL INTEGRITY INSPECTION

Fresh schema initialization (`runMigrationsAndSeed`) produced:
- **108 physical tables**, **5 FTS5 virtual tables**, **17 SQLite triggers** (`trg_audit_logs_no_update`, `trg_audit_logs_no_delete`, plus 15 FTS5 synchronization triggers).
- **`PRAGMA foreign_keys = ON`** verified active on connection open (`src/server/db/connection.ts`).
- **Pre-mutation & Post-mutation `PRAGMA integrity_check`**: `[{"integrity_check":"ok"}]`.
- **Pre-mutation & Post-mutation `PRAGMA foreign_key_check`**: `[]` (0 violations).

### Schema Columns Ending in `_id` Without Physical SQLite `FOREIGN KEY` Constraints
Static & runtime PRAGMA inspection (`PRAGMA table_info` vs `PRAGMA foreign_key_list`) identified **6 tables** with unlinked `*_id` reference columns:

| Table | Column(s) Without FK | Classification | Risk Assessment |
|---|---|---|---|
| `tasks` | `project_id`, `request_id` | **Confirmed Defect (`QA-B-006`)** | Runtime verified: `POST /api/tasks` accepts nonexistent `projectId: 999999` and `requestId: 888888` (`HTTP 201`) and stores dangling IDs. |
| `departments` | `head_user_id` | **Code-Level Integrity Risk** | Not constrained to `users(id)` at DB level; relies solely on route validation. |
| `application_attachments` | `application_id`, `uploaded_by_id` | Polymorphic Design Risk | Polymorphic across membership/service applications; parent deletions will not cascade at DB layer. |
| `application_status_history` | `application_id` | Polymorphic Design Risk | Same polymorphic orphan risk as above. |
| `message_reactions` | `actor_id` | Polymorphic Design Risk | Polymorphic across staff `users` and portal `members`. |
| `messages` | `linked_entity_id` | Polymorphic Design Risk | Polymorphic cross-module entity link. |

---

## 2. DATA INTEGRITY EXECUTION MATRIX

| Test ID | Integrity Scenario | Endpoint / Mechanism Tested | Expected Behavior | Actual Runtime Result | Status | Related Defect |
|---|---|---|---|---|---|---|
| `TC-PRIV-002` | Audit log immutability (`UPDATE` & `DELETE`) | Direct SQLite `UPDATE` and `DELETE` on `audit_logs` | Both aborted by Migration v15 triggers | Both aborted with immutability trigger exception (`updateBlocked=true, deleteBlocked=true`) | **PASS** | — |
| `TC-PERSIST-003` | Dangling reference rejection on `tasks` | `POST /api/tasks` with `projectId: 999999, requestId: 888888` | Reject with `HTTP 400/404` | Accepted with **`HTTP 201`**; SQLite row persisted `{ project_id: 999999, request_id: 888888 }` | **FAIL** | **`QA-B-006`** |
| `TC-DORM-002a` | Dormitel multi-night peak-occupancy availability | 2-unit room; Book A (`2027-06-01..03`, 1 room), Book B (`2027-06-03..05`, 1 room); attempt Book C (`2027-06-01..05`, 1 room) | Succeed (`HTTP 201`) since peak nightly occupancy is 1/2 | **Rejected with `HTTP 409 Conflict`** ("All units... are already reserved") while `GET /api/dormitel/staff/calendar` reports 1 unit free every single night | **FAIL** | **`QA-B-001`** |
| `TC-DORM-002b` | Dormitel concurrent last-room race condition | Two simultaneous `POST /api/dormitel/bookings` via `Promise.all` for 1-unit room on identical dates | Exactly one `201` and one `409` | `statuses=[201, 409]`; zero double-booking | **PASS** | — |
| `TC-DORM-003a` | Dormitel reactivation of cancelled booking into full room | Cancel winner -> new guest takes unit -> staff PATCHes cancelled booking back to `confirmed` | Reject with `409` (no overbooking) | Capacity re-check enforced; active booked remained `1/1` | **PASS** | — |
| `TC-DORM-003b` | Dormitel booking lifecycle state-machine enforcement | `PATCH /api/dormitel/staff/bookings/:id`: `pending -> checked_out` directly, then `checked_out -> confirmed` | Enforce valid FSM transitions (`pending -> confirmed -> checked_in -> checked_out`) | Both transitions succeeded with **`HTTP 200`** without lifecycle validation | **FAIL** | **`QA-B-007`** |
| `TC-PERSIST-004` | Supplies inventory transaction atomicity & rollback | `POST /api/departments/supplies/movements` issuing `25` units when stock is `10` | Reject `400`, rollback stock (`10`) & zero movement row | `HTTP 400`, `current_stock=10`, `movements=0` | **PASS** | — |
| `TC-DEPT-SUP-ADJ` | Supplies inventory negative stock adjustment (shrinkage) | `POST /api/departments/supplies/movements` (`movementType: 'adjustment', quantity: -2` vs `+2`) | Allow downward stock reconciliation without misclassifying as issuance | `-2` rejected (`HTTP 400`), `+2` unconditionally adds stock (`10 -> 12`) | **FAIL** | **`QA-B-011`** |
| `TC-PERSIST-006` | FTS5 query sanitization against special chars & SQLi strings | `GET /api/documents?q=...`, `/api/knowledge?q=...`, `/api/internal/member-comms/inbox?q=...` with `" OR * --; DROP TABLE users;` | Safe `HTTP 200` with zero 500/syntax errors | All 3 returned `HTTP 200` cleanly | **PASS** | — |
| `TC-PORTAL-001b` | Duplicate member mobile registration prevention | Second `POST /api/portal/auth/register` with existing mobile `09172223344` | Reject `409`/`400` | Rejected cleanly (`HTTP 409`) | **PASS** | — |
| `TC-PORTAL-001c` | OTP single-use replay prevention | Replay same verified 6-digit OTP code on `POST /api/portal/auth/otp/verify` | Reject `400`/`404` | Replay rejected cleanly (`HTTP 400`) | **PASS** | — |
| `TC-FIN-007` | Remittance spreadsheet arithmetic & sign integrity | CSV upload with negative `grossAmount: -5000`, `netAmount: -5050` | Reject or flag negative amounts | Parser accepted and returned negative amounts without error or warning | **FAIL** | **`QA-B-008`** |
| `TC-PERSIST-007` | Post-mutation DB structural & FK health | `PRAGMA integrity_check` and `PRAGMA foreign_key_check` after full Stage B write storm | `ok` and `0` violations | `ok`, `0` violations | **PASS** | — |

---

## 3. CONFIRMED DATA INTEGRITY DEFECT DETAILS

### `QA-B-001` — Dormitel False Overbooking Due to Naive Overlap Sum (High — Confirmed Defect)
- **Source:** `src/server/routes/dormitel.ts:130-155` (`getReservedUnitsForRange`)
- **Root Cause:** The query runs `SELECT COALESCE(SUM(rooms_requested), 0) ... WHERE check_in_date < ? AND check_out_date > ?`. It sums **all** bookings overlapping any part of `[checkIn, checkOut]` rather than calculating the **maximum concurrent occupancy on any single night** within `[checkIn, checkOut)`.
- **Reproduction Evidence:**
  1. Set Room #4 (`Seminar / Group Dormitory Room`) to `totalUnits = 2`.
  2. Create Booking A: `2027-06-01` to `2027-06-03` (`1` room) → `HTTP 201`.
  3. Create Booking B: `2027-06-03` to `2027-06-05` (`1` room) → `HTTP 201`.
  4. Query `GET /api/dormitel/staff/calendar?startDate=2027-06-01&days=5`: every single night (`June 1, 2, 3, 4`) shows `1` booked, `1` available.
  5. Attempt Booking C: `2027-06-01` to `2027-06-05` (`1` room) → **`HTTP 409 Conflict`**: *"All units of Seminar / Group Dormitory Room are already reserved for 2027-06-01 to 2027-06-05."*
- **Business Impact:** Cooperative members and seminar guests attempting multi-night stays are falsely turned away during consecutive turnovers even though physical rooms sit empty every night, directly losing Dormitel revenue and contradicting the staff occupancy calendar.

### `QA-B-006` — Dangling Foreign References Accepted in `tasks.project_id` and `tasks.request_id` (Medium — Confirmed Defect)
- **Source:** `src/server/db/migrations.ts` (`tasks` DDL lacks FK clauses for `project_id`/`request_id`) and `src/server/routes/tasks.ts` (no existence lookup before `INSERT`).
- **Reproduction Evidence:** `POST /api/tasks` with `{ title: "Task With Nonexistent Project & Request", departmentId: 2, projectId: 999999, requestId: 888888 }` returned **`HTTP 201`** and saved `{ project_id: 999999, request_id: 888888 }` directly into `tasks`.

### `QA-B-007` — Missing Lifecycle State Machine on Dormitel Booking Status Updates (Medium — Confirmed Defect)
- **Source:** `src/server/routes/dormitel.ts` (`PATCH /staff/bookings/:id`)
- **Reproduction Evidence:** A `pending` booking transitioned directly to `checked_out` (`HTTP 200`), and then from `checked_out` back to `confirmed` (`HTTP 200`). While capacity checks prevent physical overbooking when reactivating into a completely full room, arbitrary state jumps corrupt operational check-in/check-out records and revenue/occupancy audit trails.
