# QPSTEMPC LINK — PHASE 6A: MEMBER COMMUNICATIONS CENTER (MCC) TEST REPORT

**Audit Stage:** Stage B — Core Quality Execution  
**Audit Date:** 2026-11-28  
**Modules Covered:** `MOD-17` Member Communications Center (`internalMemberComms.ts`), `MOD-16` Member Portal Messaging (`portalMember.ts`), `MOD-23` Member Broadcasts (`broadcasts.ts`)  

---

## 1. BASELINE AUTOMATED SUITE + INDEPENDENT AUDIT COVERAGE

- **Existing Vitest Suites Executed (Isolated):**
  - `tests/member-portal-e2e.test.ts`: **9/9 PASS** (`1589 ms`)
  - `tests/broadcasts.test.ts`: **7/7 PASS** (`243 ms`)
  - `tests/priority1-gaps.test.ts`: **3/3 PASS** (`607 ms`)
  - `tests/phase2-messaging-and-ops.test.ts`: **3/3 PASS** (`665 ms`)
  - `tests/phase2-realtime-bulk-and-offline.test.ts`: **3/3 PASS** (`291 ms`)
- **Independent Stage B Audit Script:** `/tmp/qpstempc-qa-stage-b/audit-b3-portal-and-mcc.ts` (isolated temp DB & uploads, including post-restart durability and adversarial privacy/IDOR checks).

---

## 2. MCC FUNCTIONAL & PRIVACY TEST RESULTS

| Test ID | Scenario | Expected Behavior | Actual Runtime Result | Status | Defect / Note |
|---|---|---|---|---|---|
| `TC-MCC-001` | Member conversation creation & category auto-routing | Thread created (`201`) and routed to mapped department (`LON` for Loan Inquiry) | Created (`HTTP 201`), routed cleanly; survived DB close/reopen restart (`HTTP 200`) | **PASS** | — |
| `TC-MCC-002` | Member PDF attachment upload & post-restart retrieval | Attachment stored on disk, metadata persisted, downloadable by owner after restart | Upload `HTTP 201`, post-restart owner download `HTTP 200` | **PASS** | Note: `scan_status` is `'scanner_unavailable'` (verified in Stage C Phase 11) |
| `TC-MCC-003` | Internal Staff Notes Privacy Wall (`visibility: 'internal_note'`) | Confidential staff notes hidden from member thread GET **and** RA 10173 `GET /api/portal/me/data-export`; public replies cannot quote internal notes | Public reply `201`, internal note `201`; `SECRET_STAFF_NOTE` absent from both `/api/portal/me/conversations/:id` and `/api/portal/me/data-export` (`leakInConv=false, leakInExport=false`) | **PASS** | Also verified contract note: `POST .../reply` expects `visibility: 'internal_note'` (defaults to `'public'` if omitted). |
| `TC-MCC-004` | Cross-Member IDOR Isolation | Member B blocked from reading, replying to, or downloading attachments of Member A's thread | Read `HTTP 404/403`, reply `HTTP 404/403`, attachment download `HTTP 403/404` | **PASS** | — |
| `TC-MCC-005` | Thread Lifecycle (Resolve → Rate → Reopen) | Staff resolves thread, member submits 5-star CSAT rating, member reopens with follow-up reason | `resolve=200`, `rate=200/201`, `reopen=200` | **PASS** | — |
| `TC-MCC-006` | Broadcasts Module (`MOD-23`) Backend-to-Frontend Parity | Mounted backend feature should be intentionally routed or intentionally disabled consistently | `GET /api/broadcasts/overview` returned **`HTTP 200`** with full 29-endpoint backend & scheduler job active, while `MemberBroadcastsPage.tsx` is unmounted from `src/App.tsx` and hidden in `AppShell.tsx` | **FAIL** | **`QA-B-009`** |
| `TC-MCC-007` | Bulk Remittance Dispatch & MCC Confirmation Slip (Baseline + Arithmetic Check) | Preview & match members, prevent duplicate references, reject negative figures | Baseline workflow passes (`tests/priority1-gaps.test.ts` & `tests/member-portal-e2e.test.ts`), **but** `remittanceParser.ts` accepts negative `grossAmount`/`netAmount` (`-5000`, `-5050`) without rejection or warning | **FAIL** | **`QA-B-008`** |
| `TC-MCC-008` | FTS5 Inbox Search Injection Resilience | Special chars/FTS operators (`***"test" OR 1=1`) do not cause `HTTP 500` | `GET /api/internal/member-comms/inbox?q=...` returned `HTTP 200` | **PASS** | — |

---

## 3. CONFIRMED DEFECTS & POTENTIAL RISKS IN MCC

### Confirmed Defects
1. **`QA-B-009` — Unrouted Live Broadcasts Backend (`MOD-23`) (Medium — Confirmed Defect)**
   - **Evidence:** `GET /api/broadcasts/overview` responds `HTTP 200` on the mounted Express app (`src/server/app.ts:182`), backed by 29 endpoints (`src/server/routes/broadcasts.ts`), 8 database tables, and scheduled dispatch execution. Yet `src/App.tsx` does not mount `MemberBroadcastsPage.tsx` and `src/components/layout/AppShell.tsx:434-435` explicitly excludes it from staff navigation.
   - **Impact:** Either staff cannot access a completed cooperative broadcast capability (if intended to be live), or 29 unmonitored API endpoints and a live SMS/email dispatch scheduler remain exposed on the backend attack surface without UI visibility or governance (if intended to be retired).

2. **`QA-B-008` — Remittance Parser Accepts Negative Monetary Amounts (Medium — Confirmed Defect)**
   - **Source:** `src/server/services/remittanceParser.ts:51-62`
   - **Evidence:** Passing a CSV containing `grossAmount = -5000`, `transactionFee = 50`, `netAmount = -5050` parsed cleanly (`ok: true`) with negative currency values preserved and zero validation errors or warnings.

### Potential Risks Deferred to Stage C (Security & Realtime)
- **WebSocket Permission Caching & `dept_head` Global Scope (`src/server/realtime/wsHub.ts`):** Flagged in Stage A; scheduled for runtime verification in Stage C (Phase 13 — WebSockets & Real-Time + Phase 7 — RBAC).
- **Attachment Antivirus Posture (`scan_status = 'scanner_unavailable'`):** Scheduled for runtime verification in Stage C (Phase 11 — File & Attachment Security).
- **SMS/Email Gateway Live Delivery:** Tested in sandbox/mocked-fetch mode (`tests/phase2-messaging-and-ops.test.ts`); live PhilSMS / M360 / Resend / SMTP external delivery is **BLOCKED** by absence of production gateway credentials in the audit environment.
