# QPSTEMPC LINK — STAGE C AUDIT REPORT: OFFLINE RESILIENCE & CLIENT STORAGE SECURITY

**Report ID:** `QA-STAGE-C-18`  
**Audit Date:** 2026-11-28  
**Audit Scope:** Client Offline Mutation Queue (`src/lib/offlineQueue.ts`), Staff & Member Auth Logout Cleanup (`src/context/AuthContext.tsx`, `src/context/MemberAuthContext.tsx`), PWA Workbox Service Worker Caching (`vite.config.ts`), Replay Ordering, Error Classification (`429`/`500`/`503`/`401`/`AbortError`), Concurrency & Lost-Update Races, Sensitive Data Persistence in `localStorage`, Corrupt Storage Handling, and Idempotency Replay Safety  
**Tested Source Snapshot SHA-256:** `ac4278f7d5cff69af01552ebdee9a91f6f505b265b7fbede805839e5ab6dbcbf`  
**Execution Environment:** Isolated TypeScript runtime harness executing the real `src/lib/offlineQueue.ts` module against an instrumented `window.localStorage` sandbox + static audit of `vite.config.ts` and auth contexts  
**Evidence Harnesses:** `audit-c5-file-offline-audit.ts` (`evidence-c5-file-offline-audit.json`), `audit-c5b-micro.ts` (`evidence-c5b-micro.json`)

---

## 1. EXECUTIVE SUMMARY

| Control Area | Catalog Ref | Verdict | Linked Defect / Risk |
|---|---|---|---|
| FIFO Replay Order & Account Scope Isolation (`staff:1` vs `staff:2`) | `TC-OFFLINE-001` | **PARTIAL / FAIL** *(Mid-flush race loses newly enqueued items)* | **`QA-C-007`** |
| Transient Server/Timeout/Auth Error Handling (`429`/`500`/`503`/`401`/`AbortError`) | `TC-OFFLINE-002` | **FAIL** *(Permanently drops queued mutations)* | **`QA-B-012`**, **`QA-C-007`** |
| PWA Workbox Service Worker Private API Cache Exclusion (`vite.config.ts`) | `TC-OFFLINE-003` | **PASS** *(Caches ONLY `/api/portal/public/*`)* | — |
| Client `localStorage` PII Exposure & Logout Queue Clearing | `TC-OFFLINE-003` | **FAIL** *(Plaintext PII persisted; `MemberAuthContext` never clears queue on logout)* | **`QA-C-007`**, `QA-C-R4` |
| Duplicate Retry Protection (`X-Idempotency-Key`) & Cross-Tab Locking | `TC-OFFLINE-001` | **FAIL** *(No `idempotencyKey` field; no cross-tab lock)* | **`QA-C-007`** |

While the PWA Workbox configuration (`vite.config.ts:52-66`) properly excludes `/api/` and `/ws/` from navigation fallback and restricts runtime caching strictly to `/api/portal/public/*` (never caching `/api/portal/me/*` or `/api/internal/*`), the client offline mutation queue (`src/lib/offlineQueue.ts`) exhibits **multiple High-severity data-loss and privacy defects**, expanding Stage B defect `QA-B-012` into consolidated Stage C defect **`QA-C-007` (High)**.

---

## 2. DETAILED RUNTIME TEST MATRIX

| Check | Catalog Ref | Test Scenario | Observed Runtime Evidence | Status | Defect |
|---|---|---|---|---|---|
| **FIFO & Scope Isolation** | `TC-OFFLINE-001` | Enqueue 2 items in `staff:1` and 1 item in `staff:2`; flush `staff:1` | Replayed in exact FIFO order `["/api/tasks/1", "/api/tasks/2"]`; `staff:2` untouched (`otherScopeIsolated: true`) | **PASS** *(Base FIFO)* | — |
| **Mid-Flush Enqueue Lost-Update Race** | `TC-OFFLINE-001` | While `flushOfflineQueue()` is awaiting `executor(item1)`, enqueue `item2` into the same scope | `flushOfflineQueue()` overwrites storage at line 176 with its stale `remaining = []`, **silently deleting `item2`** (`midFlushEnqueuedItemLost: true`) | **FAIL** | **`QA-C-007`** |
| **Transient Error Data Loss (`429`, `500`, `503`, `401`, `AbortError`)** | `TC-OFFLINE-002` | Flush queued mutation against simulated `HTTP 429`, `HTTP 500`, `HTTP 503`, `HTTP 401`, and `AbortError` timeout | **5/5 permanently dropped (`remainingAfterFlush: 0`, `droppedPermanently: true`)** because `isNetworkOfflineError()` only preserves `TypeError` / `navigator.onLine === false` | **FAIL** | **`QA-B-012`**, **`QA-C-007`** |
| **Corrupt `localStorage` Resilience** | `TC-OFFLINE-001` | Inject malformed JSON string (`"{corrupt"`) into `localStorage` | `getOfflineQueue()` catches parse failure safely and returns `[]` (`corruptStringHandled: true`) | **PASS** | — |
| **Plaintext PII Persistence in `localStorage`** | `TC-OFFLINE-003` | Enqueue mutation containing sensitive payload `CONFIDENTIAL_PII_09171234567` | Raw `localStorage` key `qpstempc_offline_queue:staff:1` stored full plaintext JSON `[{"method":"PATCH","path":"/api/tasks/1","body":{"remark":"CONFIDENTIAL_PII_09171234567"},...}]` | **FAIL** | **`QA-C-007`** |
| **Logout Queue Clearing Parity** | `TC-OFFLINE-003` | Inspect `AuthContext.tsx` vs `MemberAuthContext.tsx` logout flows | `src/context/AuthContext.tsx:120-122` calls `clearOfflineQueue(...)` on staff logout; **`src/context/MemberAuthContext.tsx` has 0 calls to `clearOfflineQueue`**, leaving queued member messages/PII in browser storage after logout | **FAIL** | **`QA-C-007`** |
| **Idempotency & Cross-Tab Concurrency** | `TC-OFFLINE-001` | Inspect `QueuedOfflineAction` schema and `flushOfflineQueue` locking | `hasIdempotencyKeySupport: false` (no `X-Idempotency-Key` generated/forwarded on replay); `flushInProgress` is module-local RAM boolean only (two open tabs can replay the same queue concurrently, duplicating mutations) | **FAIL** | **`QA-C-007`** |
| **Workbox Service Worker Cache Policy** | `TC-OFFLINE-003` | Inspect `vite.config.ts:52-66` | `navigateFallbackDenylist: [/^\/api\//, /^\/ws\//]`; `runtimeCaching` restricted solely to `/^\/api\/portal\/public\/.*/i` (`NetworkFirst`) | **PASS** | — |

---

## 3. CONFIRMED DEFECT & ROOT CAUSE ANALYSIS

### 3.1 `QA-C-007` (Expands `QA-B-012`) — Offline Queue Permanent Data Loss, Mid-Flush Race, Missing Idempotency & Plaintext PII Persistence (High — Confirmed Software Defect & Security Risk)
- **Affected Source Paths:**
  - `src/lib/offlineQueue.ts:64-76` (`isNetworkOfflineError` excludes `429`, `5xx`, `401`, and `AbortError`)
  - `src/lib/offlineQueue.ts:136-181` (`flushOfflineQueue` snapshot-overwrite race & in-memory-only lock)
  - `src/lib/offlineQueue.ts:1-9, 90-102` (no `idempotencyKey`, plaintext `localStorage` persistence)
  - `src/context/MemberAuthContext.tsx` (omits `clearOfflineQueue` on member logout)
- **Root Cause Breakdown:**
  1. **Silent Data Loss on Recoverable Errors (`offlineQueue.ts:163-171`):** Any error that is not a `TypeError` or `navigator.onLine === false` falls directly into the `dropped += 1` branch — permanently discarding user work on rate limits (`429`), transient server restarts (`500`/`502`/`503`), request timeouts (`AbortError`), or expired sessions (`401`, where the user simply needs to re-authenticate).
  2. **Mid-Flush Lost-Update Race (`offlineQueue.ts:145, 176`):** `flushOfflineQueue` reads `initial = getOfflineQueue(scope)` at start and unconditionally executes `saveOfflineQueue(remaining, scope)` at completion, wiping out any new offline actions enqueued while async `executor()` calls were in flight.
  3. **Sensitive Data Persistence (`offlineQueue.ts:96`, `MemberAuthContext.tsx`):** Queued message bodies, task remarks, and member details are stored unencrypted in `localStorage` (surviving browser restarts and accessible to any script or subsequent user on a shared computer/kiosk), and member logout never invokes `clearOfflineQueue()`.
  4. **Duplicate Replay Risk:** Without a per-item `X-Idempotency-Key` (backed by persistent server-side idempotency, see `QA-B-005`) and cross-tab locking (e.g., `navigator.locks`), flaky connections or two open browser tabs can submit the same mutation twice.
- **Recommended Remediation (Post-Audit):**
  1. Retry (with exponential backoff & bounded retry ceiling) on `429`, `5xx`, `AbortError`, and network errors; pause queue on `401` until re-authentication rather than deleting user mutations; drop only permanent `400`/`403`/`404`/`422` errors with clear recovery UI.
  2. Re-read current storage and remove only processed item IDs (or merge newly appended IDs) inside `flushOfflineQueue()`, guarded by `navigator.locks` (with storage-lease fallback).
  3. Attach a deterministic UUID `idempotencyKey` to each `QueuedOfflineAction` sent via `X-Idempotency-Key`.
  4. Call `clearOfflineQueue()` in `MemberAuthContext.tsx` on logout and session expiration; consider moving sensitive queued payloads to `sessionStorage` or encrypting with a session-bound WebCrypto key on shared devices.

---

## 4. POTENTIAL RISKS
- **`QA-C-R4` (Potential Risk — Low):** Even though `AuthContext.tsx:120-122` clears staff offline queues upon explicit logout, closing a browser tab/window without clicking Logout leaves `qpstempc_offline_queue:staff:<id>` in persistent `localStorage` on shared cooperative desktop workstations until the next login/logout cycle.
