# QPSTEMPC LINK — STAGE C AUDIT REPORT: WEBSOCKET SECURITY

**Report ID:** `QA-STAGE-C-16`  
**Audit Date:** 2026-11-28  
**Audit Scope:** Real-Time WebSocket Hub (`/ws/messaging`, `src/server/realtime/wsHub.ts`) — Upgrade Handshake Auth, Query-String Token Rejection, Origin Enforcement, Unauthenticated Timeout, Cross-Member & Cross-Department Room Authorization, Internal-Note Privacy Wall, Dynamic Permission/Role/Department Change Propagation, Account Deactivation Disconnect, Frame Rate Limiting, Max Concurrent Sockets Cap  
**Tested Source Snapshot SHA-256:** `ac4278f7d5cff69af01552ebdee9a91f6f505b265b7fbede805839e5ab6dbcbf`  
**Execution Environment:** Isolated HTTP+WS server on ephemeral `127.0.0.1:0` with disposable DB under `/tmp/qpstempc-qa-stage-c/run-c4-ws/`  
**Evidence Harness:** `/tmp/qpstempc-qa-stage-c/audit-c4-websocket.ts` → `/tmp/qpstempc-qa-stage-c/evidence-c4-ws.json`

---

## 1. EXECUTIVE SUMMARY

The WebSocket transport layer implements strong perimeter and abuse controls: it blocks `?token=` in query strings (`HTTP 400`), rejects mismatched `Origin` headers (`HTTP 403`), terminates unauthenticated connections after 5 seconds (`4001 Authentication timeout`), isolates members from other members' rooms, preserves the staff-to-member `internal_note` privacy wall (`memberReceivedInternalNote: false`), disconnects sockets immediately on account deactivation (`4001 Session revoked`), enforces a 40 frames / 10 seconds rate limit (`RATE_LIMITED`), and evicts oldest connections past 10 sockets/account (`1008 Too many concurrent connections`).

However, **two High-severity authorization vulnerabilities** were conclusively proven at runtime:
1. **`QA-C-002` (High — Confirmed Vulnerability, `TC-WS-004` / `TC-RBAC-003`):** **Stale WebSocket Role, Department & Permission Retention.** `wsHub.ts` caches `roleCode`, `departmentId`, and `permissions` once at connection handshake and never re-validates them against SQLite. Furthermore, `PATCH /api/admin/users/:id` (role demotion or department reassignment), `PUT /api/admin/roles/:id/permissions` (role permission stripping), and `POST /api/org/employees/:id/assignments` **never call `disconnectSocketsByAccount()`**. Runtime testing proved that after demoting a `dept_head(HRC)` to `employee(MKT)`, their open WebSocket stayed connected and **continued receiving live confidential `HRC` `internal_note` messages**.
2. **`QA-C-003` (High — Confirmed Vulnerability, `TC-WS-002` / `TC-RBAC-002`):** **Cross-Department `dept_head` Live Broadcast Leak.** `isGlobalStaff()` (`wsHub.ts:199-207`) treats `meta.roleCode === 'dept_head'` as globally authorized across all 12 departments. Runtime testing proved that a **`LON` Department Head received `HRC`'s confidential `internal_note` message live over WebSocket** (`lonDeptHeadReceivedHrcInternalNoteLive: true`).

---

## 2. DETAILED RUNTIME TEST MATRIX (`evidence-c4-ws.json`)

| Check ID | Catalog Ref | Test Scenario | Observed Runtime Result | Status | Defect |
|---|---|---|---|---|---|
| `WS-NO-QUERY-TOKEN` | `TC-WS-001` | Upgrade with `?token=<valid>` in URL | Rejected at HTTP upgrade: `400 Bad Request` | **PASS** | — |
| `WS-ORIGIN-CHECK` | `TC-WS-001` | Upgrade with `Origin: https://evil-attacker.example` | Rejected at HTTP upgrade: `403 Forbidden` | **PASS** | — |
| `WS-UNAUTH-TIMEOUT` | `TC-WS-001` | Connect without cookie or auth frame; wait 5s | Closed by server: `code: 4001`, `reason: "Authentication timeout"` | **PASS** | — |
| `WS-INVALID-TOKEN` | `TC-WS-001` | Send `{ type: "auth", token: "completely-invalid-token" }` | Never received `connected`; closed immediately by server (`closed: true`) | **PASS** | — |
| `WS-CROSS-MEMBER` | `TC-WS-002` | Member B sends `conversation:join` for Member A's conversation; staff replies | `memBAuthed: true`, `memBReceivedMemberAMessage: false` | **PASS** | — |
| `WS-DEPT-HEAD-LEAK` / `WS-INTERNAL-NOTE-PRIVACY` | `TC-WS-002`, `TC-WS-003` | HRC staff posts `visibility: 'internal_note'` while Member A and LON Dept Head are connected | Member A: **`memberReceivedInternalNote: false`** (PASS); LON Dept Head: **`lonDeptHeadReceivedHrcInternalNoteLive: true`** (FAIL — cross-dept leak!) | **FAIL** *(Cross-Dept)* / **PASS** *(Member Privacy)* | **`QA-C-003`** |
| `WS-STALE-PERMS-RETENTION` | `TC-WS-004`, `TC-RBAC-003` | 1. Demote `dept_head(HRC)` → `employee(MKT)` via `PATCH /api/admin/users/:id`. 2. Strip `portal.inbox.*` via `PUT /api/admin/roles/:id/permissions`. 3. Post HRC `internal_note`. | 1. `stillOpenAfterRoleDemoteAndDeptMove: true` AND **`staleReceivedHrcInternalMsgAfterDemote: true`**! 2. `rolePermStripStatus: 200`, **`stillOpenAfterRolePermStrip: true`**! | **FAIL** | **`QA-C-002`** |
| `WS-DEACT-DISCONNECT` | `TC-WS-004`, `TC-RBAC-004` | Deactivate staff via `PATCH /api/admin/users/:id` (`status: 'deactivated'`) & try reconnect | Active socket immediately closed: `code: 4001`, `reason: "Session revoked"`; reconnect rejected (`reconnectReply: null`) | **PASS** | — |
| `WS-RATELIMIT-AND-CAP` | `TC-WS-003`, `TC-WS-005` | Send 45 rapid `ping` frames (<10s); open 11 concurrent sockets for 1 account | Frame 41+ received `{"type":"error","code":"RATE_LIMITED"}`; 11th socket evicted oldest socket with `code: 1008`, `reason: "Too many concurrent connections"` | **PASS** | — |

---

## 3. CONFIRMED DEFECTS & ROOT CAUSE ANALYSIS

### 3.1 `QA-C-002` — Stale WebSocket Authorization After Role Demotion, Department Move & Role Permission Revocation (High — Confirmed Vulnerability)
- **Affected Source Paths:**
  - `src/server/realtime/wsHub.ts:180-196, 209-249, 466-495, 651-674`
  - `src/server/routes/admin.ts:244-246` (`PATCH /api/admin/users/:id` disconnects sockets ONLY when `status !== 'active'`, not when `roleId` or `primaryDepartmentId` changes)
  - `src/server/routes/admin.ts:345-384` (`PUT /api/admin/roles/:id/permissions` never disconnects affected users' sockets)
  - `src/server/routes/org.ts:304-369` (`POST /api/org/employees/:id/assignments` never disconnects sockets when primary department changes)
- **Impact:** A staff member demoted from `sys_admin`/`management`/`dept_head`, transferred out of a sensitive department (`HRC`, `LON`, `ACC`), or stripped of `portal.inbox.read` retains full real-time read visibility over confidential member communications and internal staff notes for the entire lifetime of their open WebSocket connection (up to 12 hours until session TTL or manual disconnect).
- **Recommended Remediation (Post-Audit):**
  1. Call `disconnectSocketsByAccount('staff', userId)` whenever `roleId` or `primaryDepartmentId` changes in `admin.ts` / `org.ts`, and disconnect all active sockets of users holding a modified `roleId` inside `PUT /api/admin/roles/:id/permissions` (forcing immediate client reconnect & fresh DB authorization).
  2. Additionally, re-verify session status, role, department, and `portal.inbox.read` on `conversation:join` and periodic heartbeat/refresh in `wsHub.ts`.

### 3.2 `QA-C-003` (WebSocket Portion) — `dept_head` Treated as Global Cross-Department Staff in `wsHub.ts` (High — Confirmed Vulnerability)
- **Affected Source Path:** `src/server/realtime/wsHub.ts:199-207`
- **Root Cause:** `isGlobalStaff(meta)` returns `true` for `meta.roleCode === 'dept_head'`, causing `broadcastConversationUpdate()` to push confidential `internal_note` and public conversation messages from ANY department (`HRC`, `COL`, `ACC`) to ANY Department Head across all 12 departments.
- **Recommended Remediation (Post-Audit):** Restrict `isGlobalStaff()` strictly to `sys_admin` and `management` (or an explicit `portal.inbox.cross_department` permission), matching department-scoped access rules for `dept_head`.
