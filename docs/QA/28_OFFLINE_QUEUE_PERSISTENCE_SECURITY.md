# QPSTEMPC LINK — OFFLINE QUEUE PERSISTENCE & SECURITY VERIFICATION (WP-1)

**Document Version:** 1.0  
**Date:** 2026-11-29  
**Work Package:** WP-1 (P0) — Offline Queue Security & Persistence  
**Defect ID:** `QA-FG-001` *(Refines & closes residual `QA-C-007` reload/crypto weakness)*  
**Final Gate Status:** **`PASS`** *(Implemented, Independently Verified, Regression-Tested)*  
**Primary Source Files:**
- `src/lib/offlineQueue.ts` (`aa7cf49b09716c61a9fd7ef750bf979e87db7cfbe8ca12cf26dc73fd97b3cfce`)
- `src/components/pwa/PWAComponents.tsx` (`212821c7def4839e4306c4484ae01958c183f6b9261f3ce22c554f659e1b524f`)
- `tests/wave1-final-gate-offline-queue.test.ts` (`c822b21ea3252f02ae29e796d3dbe141f1dae5e1788ed607df36a52bc2adca22`)

---

## 1. PRE-FIX ROOT-CAUSE AUDIT & REPRODUCTION EVIDENCE

Independent audit of the initial Wave 1 `src/lib/offlineQueue.ts` implementation identified a **P0 silent data-loss and weak-obfuscation defect (`QA-FG-001`)**:

1. **In-Memory Ephemeral Key Reload Data Loss:** The prior implementation generated a random module-scoped `ephemeralKeyBytes` in JavaScript memory and sealed payloads using a custom XOR routine (`qps_sealed_v1:`). Any full page refresh (`F5`), PWA relaunch, or module reload generated a brand-new `ephemeralKeyBytes`, rendering all persisted queue entries permanently unreadable.
2. **Silent Overwrite on Subsequent Enqueue:** Because unreadable entries returned `[]` silently, the next queued mutation overwrote the persisted ciphertext without warning, causing permanent silent data loss.
3. **Custom Non-Standard Cipher:** Custom XOR obfuscation lacked authenticated encryption (no integrity tag, no scope-bound AAD, vulnerable to silent bit-flipping/tampering).
4. **Same-Tab Concurrent Flush Race (Discovered During Revalidation):** While writing Scenario 9, automated testing also revealed a same-tab async race where `activeFlushesByScope.add(scopeKey)` executed *after* `await getOfflineQueueAsync(scopeKey)`, allowing two simultaneous `flushOfflineQueue()` calls in the same tab (e.g., `online` event + manual "Sync Now") to double-deliver an item.

### Pre-Fix Reproduction Evidence (`/tmp/qpstempc-qa-wave1-final-gate/wp1_pref_repro.json`)
```json
{
  "beforeReloadCount": 1,
  "rawCipherPresentBeforeReload": true,
  "rawCipherPrefix": "qps_sealed_v1:",
  "afterReloadRecoveredCount": 0,
  "rawCipherRemainingAfterRead": true,
  "defectConfirmed_dataLossOnReload": true
}
```

---

## 2. REMEDIATED ARCHITECTURE & KEY LIFECYCLE

`src/lib/offlineQueue.ts` was redesigned using standard browser-native **Web Crypto API (`SubtleCrypto`)** with zero external dependencies:

| Security / Persistence Property | Remediated Design |
|---|---|
| **Cipher & Envelope** | Standard **AES-256-GCM** (`qps_aesgcm_v2:<base64(12B IV)>.<base64(ciphertext+16B GCM tag)>`). Fresh 96-bit CSPRNG IV generated via `crypto.getRandomValues()` on every write. |
| **Authenticated Additional Data (AAD)** | Scope-bound AAD (`qpstempc-offline-v2:<scope>`) prevents cross-scope ciphertext transplantation between staff/member scopes. |
| **Key Storage & Lifecycle** | Per-scope 256-bit random key generated via `crypto.getRandomValues(new Uint8Array(32))` and stored in tab-scoped `sessionStorage` (`qpstempc_offline_key_v2:<scope>`). |
| **Page Refresh / Reload Survival** | Both ciphertext (`qpstempc_offline_queue:<scope>`) and key reside in `sessionStorage`, surviving page refresh and JS module reloads within the active tab. `PWAComponents.tsx` invokes `void hydrateOfflineQueue()` on mount, and pre-hydration enqueues merge atomically with persisted items via `enqueueSerializedOp()`. |
| **Tab Closure (Shared Workstation Safety)** | Because `sessionStorage` is tab-scoped, closing the browser tab automatically discards both ciphertext and key material. Sensitive payloads are **never** written to `localStorage`. |
| **Logout Destruction** | `clearOfflineQueue()` and `clearAllOfflineQueuesForPrefix()` purge ciphertext, key (`qpstempc_offline_key_v2:*`), quarantine blobs, and in-memory caches immediately upon staff (`AuthContext.tsx`) or member (`MemberAuthContext.tsx`) logout. |
| **Tamper / Corruption Quarantine** | Any AES-GCM authentication failure, truncated ciphertext, malformed envelope, or missing key moves the raw payload to `qpstempc_offline_quarantine:<scope>` and surfaces a visible corruption state via `getOfflineQueueCorruptionError()` instead of silently deleting queued work. |
| **Replay & Concurrency Safety** | `activeFlushesByScope.add(scopeKey)` executes synchronously *before* any `await`, combined with a cross-tab lease lock (`qpstempc_offline_lock:<scope>`) and deterministic per-action `X-Idempotency-Key`. |

---

## 3. HONEST SECURITY BOUNDARY & THREAT MODEL DISCLOSURE

> **EXPLICIT NON-CLAIM:** Client-side AES-256-GCM encryption with a `sessionStorage`-held key **DOES NOT protect against malicious JavaScript executing within the same application origin (Same-Origin XSS)**, because same-origin scripts have direct access to `sessionStorage` and `window.crypto.subtle`.

What this control **DOES** enforce:
- Prevents casual plaintext PII inspection in DevTools / raw storage dumps.
- Prevents cross-tab and post-tab-close PII persistence on shared cooperative workstations.
- Guarantees full key + ciphertext destruction on logout.
- Enforces integrity/authenticity (GCM tag + scope-bound AAD) so corrupted or tampered entries are detected and quarantined rather than silently replayed or deleted.

Defense against XSS remains enforced by server-side CSP (`script-src 'self'`), zero unsafe HTML sinks (`0` `dangerouslySetInnerHTML`/`innerHTML` occurrences), and `HttpOnly` session cookies.

---

## 4. TEN-SCENARIO AUTOMATED VERIFICATION MATRIX

Executed via `npx vitest run tests/wave1-final-gate-offline-queue.test.ts` (**10/10 PASS**):

| Scenario # | Test Case | Expected Behavior | Verified Outcome | Status |
|---:|---|---|---|---|
| **1** | AES-256-GCM encryption & normal replay | `qps_aesgcm_v2:` prefix in `sessionStorage`, zero plaintext PII, `localStorage.length === 0`, replays with stable `X-Idempotency-Key` | Verified ciphertext prefix, zero PII leak, key present, `flushed: 1` | **PASS** |
| **2** | Full page refresh / module reload (`vi.resetModules()`) | `hydrateOfflineQueue()` recovers 100% of queued items with identical IDs & idempotency keys and replays in FIFO order | Recovered `2/2` items post-reload and replayed both cleanly | **PASS** |
| **3** | Enqueue immediately after reload before explicit hydration | Serialized async pipeline merges pre-reload persisted entries with newly enqueued entry without overwriting | `getOfflineQueueAsync()` returned `['Pre-reload Task', 'Post-reload Task']` | **PASS** |
| **4** | Browser tab closure (fresh empty `sessionStorage`) | Queue and key automatically expire; zero residual data or false corruption error | `hydrateOfflineQueue()` returned `[]`, corruption error `null` | **PASS** |
| **5** | Staff/member logout destruction | Both ciphertext and `qpstempc_offline_key_v2:*` deleted; subsequent login in same tab sees `0` items | Both storage keys `null`; post-reload login recovered `0` items | **PASS** |
| **6** | Session expiration (`HTTP 401`) | Replay pauses (`authPaused: true`), retry budget (`attempts: 0`) NOT consumed; succeeds with same idempotency key after re-auth | `authPaused: true`, `attempts === 0`, subsequent flush `flushed: 1` | **PASS** |
| **7** | Network drop (`TypeError`) & transient `HTTP 503` | Items retained in FIFO order across retries and replayed in exact order once server recovers | Retained across `TypeError` + `503` (`attempts: 2`), replayed FIFO `['First Action', 'Second Action']` | **PASS** |
| **8** | Permanent validation (`400`) & revoked permission (`403`) | Invalid/unauthorized actions dropped cleanly with user-visible `getLastDroppedOfflineLabels()`, valid action still flushes | `flushed: 1`, `dropped: 2`, dropped labels recorded accurately | **PASS** |
| **9** | Concurrent `flushOfflineQueue()` calls | Synchronous in-tab lock + cross-tab lock prevent duplicate replay | `deliveryCount === 1`, `resA.flushed + resB.flushed === 1` | **PASS** |
| **10** | Tampered / corrupted AES-GCM ciphertext | GCM tag verification fails, raw payload preserved in `qpstempc_offline_quarantine:<scope>`, explicit corruption state surfaced | `AES-GCM authentication failed` surfaced; quarantine blob preserved; dismissable cleanly | **PASS** |
