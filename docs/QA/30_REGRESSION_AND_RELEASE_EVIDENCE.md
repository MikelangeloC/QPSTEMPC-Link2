# QPSTEMPC LINK — WAVE 1 FINAL GATE REGRESSION & RELEASE EVIDENCE

**Document Version:** 1.0  
**Date:** 2026-11-29  
**Source Fingerprint (119 files):** `f3c0314d2076845d118b1810cbf38815943e1fd0f4a940e2968d8aa1d88a64d7`  
**Schema Version Verified:** **v23** (`schema_migrations`: `23` rows; Migration v24 NOT applied)  
**Isolated Test Artifact Directory:** `/tmp/qpstempc-qa-wave1-final-gate/`

---

## 1. BUILD, STATIC TYPECHECK & FULL SUITE SUMMARY

| Check | Command / Tool | Result | Details |
|---|---|---|---|
| **Production Build** | `compile_applet` (`npm run build`) | **`PASS`** | Vite + TypeScript production bundle compiled cleanly (`Build succeeded - the applet is compiled`). |
| **TypeScript Static Check** | `lint_applet` (`tsc --noEmit`) | **`PASS`** | Zero TypeScript errors across client, server, and shared modules (`exit code 0`). *(Caught and resolved 2 strict `Uint8Array<ArrayBuffer>` Web Crypto `BufferSource` typings in `src/lib/offlineQueue.ts` prior to final pass.)* |
| **Full Automated Test Suite** | `npx vitest run` | **`PASS`** | **22/22 test files PASSED, 126/126 individual tests PASSED, 0 failed, 0 skipped, 0 blocked (`100.0%` pass rate).** |

---

## 2. COMPLETE 22-SUITE VITEST EXECUTION MATRIX (`126 / 126 PASS`)

Captured verbatim from `/tmp/qpstempc-qa-wave1-final-gate/vitest_final_gate_pass.json`:

| # | Test Suite File | Category | Passed | Failed | Skipped | Final Gate Status |
|---:|---|---|---:|---:|---:|---|
| 1 | `tests/auth-and-security.test.ts` | Baseline | 6 | 0 | 0 | **`PASS`** |
| 2 | `tests/broadcasts.test.ts` | Baseline | 7 | 0 | 0 | **`PASS`** |
| 3 | `tests/dormitel-booking.test.ts` | Baseline | 5 | 0 | 0 | **`PASS`** |
| 4 | `tests/loan-calculator.test.ts` | Baseline | 13 | 0 | 0 | **`PASS`** |
| 5 | `tests/member-portal-e2e.test.ts` | Baseline (WP-4 Updated) | 9 | 0 | 0 | **`PASS`** |
| 6 | `tests/operations-workflows.test.ts` | Baseline (WP-4 Updated) | 7 | 0 | 0 | **`PASS`** |
| 7 | `tests/phase1-audit-hardening.test.ts` | Baseline | 5 | 0 | 0 | **`PASS`** |
| 8 | `tests/phase1-automation-and-preview.test.ts` | Baseline | 3 | 0 | 0 | **`PASS`** |
| 9 | `tests/phase2-messaging-and-ops.test.ts` | Baseline | 3 | 0 | 0 | **`PASS`** |
| 10 | `tests/phase2-realtime-bulk-and-offline.test.ts` | Baseline | 3 | 0 | 0 | **`PASS`** |
| 11 | `tests/priority1-gaps.test.ts` | Baseline | 3 | 0 | 0 | **`PASS`** |
| 12 | `tests/priority2-dormitel-ops.test.ts` | Baseline | 2 | 0 | 0 | **`PASS`** |
| 13 | `tests/priority3-estimator-and-cms-media.test.ts` | Baseline | 4 | 0 | 0 | **`PASS`** |
| 14 | `tests/security-remediation.test.ts` | Baseline | 11 | 0 | 0 | **`PASS`** |
| 15 | `tests/seo-aeo-geo.test.ts` | Baseline | 4 | 0 | 0 | **`PASS`** |
| 16 | `tests/service-applications-and-comakers.test.ts` | Baseline | 3 | 0 | 0 | **`PASS`** |
| 17 | `tests/web-content-manager.test.ts` | Baseline | 3 | 0 | 0 | **`PASS`** |
| 18 | `tests/wave1-wp01-security.test.ts` | Wave 1 (WP-01) | 7 | 0 | 0 | **`PASS`** |
| 19 | `tests/wave1-wp02-financial.test.ts` | Wave 1 (WP-02) | 5 | 0 | 0 | **`PASS`** |
| 20 | `tests/wave1-wp03-backup-dr.test.ts` | Wave 1 (WP-03, `DR-01`–`DR-09`) | 7 | 0 | 0 | **`PASS`** |
| 21 | `tests/wave1-final-gate-offline-queue.test.ts` | Final Gate (WP-1) | 10 | 0 | 0 | **`PASS`** |
| 22 | `tests/wave1-final-gate-exec-rbac.test.ts` | Final Gate (WP-2) | 6 | 0 | 0 | **`PASS`** |
| | **TOTAL** | **17 Baseline + 3 Wave 1 + 2 Final Gate** | **126** | **0** | **0** | **`PASS (100%)`** |

---

## 3. WP-3 SQLITE SOURCE-CONTROL HYGIENE EVIDENCE

- **Audit Finding:** Runtime SQLite WAL/SHM sidecar files (`data/qpstempc_link.sqlite-shm`, `data/qpstempc_link.sqlite-wal`) were present alongside `data/qpstempc_link.sqlite` while `.gitignore` lacked SQLite sidecar and runtime data-directory exclusions.
- **Remediation Applied (`.gitignore`, SHA-256 `a6b9868e03ccc96e2e9cfc180870e79072ba96c67bd95b7a38ae87e745b2a6b5`):** Added explicit ignore patterns for `*.sqlite-shm`, `*.sqlite-wal`, `*.sqlite-journal`, `*.db-shm`, `*.db-wal`, `*.db-journal`, `*.sqlite.tmp`, `*.sqlite.bak`, `data/*.sqlite`, `data/backups/`, `data/uploads/`, and `tmp/`.
- **Non-Destructive Proof:** All existing workspace files under `data/` remained untouched (`data/qpstempc_link.sqlite` `1,302,528` bytes, `-wal` `181,312` bytes, `-shm` `32,768` bytes); zero database records altered; `.git` is absent in sandbox so repository maintainers must verify `git rm --cached` if sidecar files were previously committed upstream.

---

## 4. WP-4 LEGACY REGRESSION FIXTURE CORRECTION EVIDENCE

All 4 pre-remediation baseline test failures were confirmed to be obsolete cross-department `dept_head` test fixtures that violated `QA-C-003`. Zero production RBAC logic was relaxed:

| Legacy Test File | Prior Failure(s) | Fixture Correction Applied | Negative RBAC Preserved | Post-Fix Result |
|---|---|---|---|---|
| `tests/member-portal-e2e.test.ts` | 3 failures (root cause L413 `MEM` head assigning `LON` thread; cascades at L590 & L954) | Provisioned authorized `LON` (`lourdes.loans@qpstempc.org`) and `MIS` (`marco.mis@qpstempc.org`) department heads in `beforeAll` for `LON`/`MIS` conversation workflow steps. | Added explicit assertion proving `MEM` `deptHeadToken` receives **`403 Forbidden`** when attempting to assign the `LON` conversation. | **`PASS` (9/9)** |
| `tests/operations-workflows.test.ts` | 1 failure (L340 `LON` head creating `SUP` Supplies inventory item) | Reused existing `SUP` department head (`head.sup@qpstempc.org`, `supDeptHeadToken`) for Supplies item creation & overdraft/issuance ledger assertions. | Added explicit assertion proving `LON` `deptHeadToken` receives **`403 Forbidden`** on `POST /api/departments/supplies/items`. | **`PASS` (7/7)** |

---

## 5. FINAL GATE FILE CHANGE MANIFEST & SHA-256 HASHES

### 5.1 Source Files Modified During Final Gate Revalidation (9)
| File Path | Work Package | Final SHA-256 |
|---|---|---|
| `src/lib/offlineQueue.ts` | WP-1 | `aa7cf49b09716c61a9fd7ef750bf979e87db7cfbe8ca12cf26dc73fd97b3cfce` |
| `src/components/pwa/PWAComponents.tsx` | WP-1 | `212821c7def4839e4306c4484ae01958c183f6b9261f3ce22c554f659e1b524f` |
| `src/server/security/rbac.ts` | WP-2 | `ac71b75fb0f81adec205fb80e0c5ed21bb3720311c9fa7d090d68c866178412a` |
| `src/server/routes/dashboard.ts` | WP-2 | `0ea0dd68aac57e301156a6e62d94728b7ac9f616f32a9287ebea324a3cef4849` |
| `src/server/routes/reports.ts` | WP-2 | `28c39204e2f6f8765257c0583af864fed8854b3dcbe2d5e5f2c898d97dc22204` |
| `src/server/routes/internalMemberComms.ts` | WP-2 | `15642b368ac9d812570dc89ff99fe7b0ea042f63f49c7509c6ed7b446a249b7d` |
| `src/server/realtime/wsHub.ts` | WP-2 | `75c80d88e1155b71521412f549e274bf4870e2494172a5f55c7cd91e8eb53b97` |
| `src/server/routes/tasks.ts` | WP-2 | `21fdebcf3d40768083562e469ece0fefb286ebfacf2f16e50e1a87ff38990e64` |
| `src/server/routes/org.ts` | WP-2 | `f9ce08dd0352fdbc3680e0a1733cc582157a8c9cdb6c7720ae1fa2a99709fd5c` |

### 5.2 Config & Test Files Added / Updated During Final Gate Revalidation (5)
| File Path | Work Package | Final SHA-256 |
|---|---|---|
| `.gitignore` | WP-3 | `a6b9868e03ccc96e2e9cfc180870e79072ba96c67bd95b7a38ae87e745b2a6b5` |
| `tests/member-portal-e2e.test.ts` | WP-4 | `b1b31d9a83f346c9522797aed68dbdb55ba8a025cd8606104e242d2c753455cb` |
| `tests/operations-workflows.test.ts` | WP-4 | `666f94ca0f21f89a347bb401dc944a628891efbf01e1b9c8287d8a7b86e97726` |
| `tests/wave1-final-gate-offline-queue.test.ts` | WP-1 (New) | `c822b21ea3252f02ae29e796d3dbe141f1dae5e1788ed607df36a52bc2adca22` |
| `tests/wave1-final-gate-exec-rbac.test.ts` | WP-2 (New) | `b6a6655a5d4018df6aeed54e7dd25809bc03da5cdffc43d3022831d7e9716da8` |

### 5.3 Protected Files Verified Unchanged
| Protected File | Verified SHA-256 | Status |
|---|---|---|
| `src/server/db/migrations.ts` | `67f36a5831df95ddcc085e379b19781bacb33f102e450dc6f327a91b3aa60ce8` | **UNTOUCHED (Schema v23)** |
| `src/pages/portal/PortalLoanEstimatorPage.tsx` | `3dfab675ebcda6cdc1a576c0f35f257646cced4094383c06740ed0316665d22d` | **UNTOUCHED** |
| `data/qpstempc_link.sqlite` | `f2e4fdbda328bcdb95e03f7340fa1e168ca9fc83f91368ca278b47447ff2af4e` | **UNTOUCHED (`1,302,528` B)** |
