# QPSTEMPC LINK — STAGE C TEST EXECUTION SUMMARY & GATE C DECISION REPORT

**Report ID:** `QA-STAGE-C-21`  
**Audit Date:** 2026-11-28  
**Audit Stage:** Stage C — Security, Access Control, API, WebSocket, File Security, Offline Resilience, Privacy & Security Logging Audit  
**Execution Policy:** Strictly Read-Only Audit (Zero edits to application source code, schemas, migrations, or `./data/`; synthetic data only under `/tmp/qpstempc-qa-stage-c/`)  
**Pre-Test & Post-Test Source Snapshot SHA-256:** `ac4278f7d5cff69af01552ebdee9a91f6f505b265b7fbede805839e5ab6dbcbf` *(Git `.git` metadata unavailable; verified unchanged before and after execution)*  
**Stage C Companion Reports:** `13_AUTHENTICATION_SECURITY_AUDIT.md`, `14_RBAC_AND_DEPARTMENT_ISOLATION_AUDIT.md`, `15_API_SECURITY_AUDIT.md`, `16_WEBSOCKET_SECURITY_AUDIT.md`, `17_FILE_SECURITY_AUDIT.md`, `18_OFFLINE_RESILIENCE_SECURITY_AUDIT.md`, `19_PRIVACY_AND_DATA_EXPOSURE_AUDIT.md`, `20_SECURITY_LOGGING_AND_AUDIT_TRAIL.md`

---

## 1. EXECUTIVE SUMMARY

Stage C executed **5 dedicated, isolated runtime security harnesses** (plus 2 targeted verification micro-harnesses) covering **33 canonical Stage C catalog test cases** (32 newly executed from `NOT TESTED` + 1 expanded re-verification of `TC-OFFLINE-002`) and **>100 atomic security probes** across authentication, RBAC/department isolation, all 312 mounted Express routes, real-time WebSockets, all 4 file upload/download subsystems, client offline queue & PWA storage, member privacy, and security audit logging.

**Key Strengths Confirmed:**
- Strong cryptographic and session fundamentals (`scrypt`, SHA-256 opaque tokens, `HttpOnly`/`SameSite`/`Partitioned` cookies, CSRF protection, TOTP MFA with encrypted secrets, 5-attempt lockouts, staff-vs-member cross-domain token isolation).
- **Zero unauthenticated leaks** across 100% of all **276 protected API routes** (`TC-API-001` **PASS**).
- Strong SQL injection & FTS5 sanitization (`15/15` payloads safe), zero dangerous DOM XSS sinks in frontend code (`0` occurrences), clean production error hygiene, and zero PII leaks across all 7 public discovery endpoints (`/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`, `/structured-data`, `/overview`, `/dormitel/rooms`).
- Solid member-to-member isolation across REST, WebSocket, attachments, and RA 10173 data exports, plus immutable SQLite `audit_logs` triggers (`trg_audit_logs_no_update`, `trg_audit_logs_no_delete`).

**Critical & High Security Findings Requiring Remediation Before Any Pilot/Production Release:**
Stage C confirmed **15 security/resilience defects (`1 Critical`, `6 High`, `6 Medium`, `2 Low`)** and **4 potential risks**:
- **1 Critical (`QA-C-001`):** Department-code fallback in Dormitel, Membership Applications, Service Applications, and Search **completely bypasses RBAC**, allowing a read-only `auditor` assigned to `MNT`/`MEM`/`LON` to tamper with room rates, approve cooperative memberships, and approve ₱50,000 loans (`HTTP 200`).
- **6 High (`QA-C-002`–`QA-C-007`):**
  - `QA-C-002`: Stale WebSocket permissions/role/department persist after demotion, transfer, or role permission stripping, continuing to stream live `HRC` confidential `internal_note` messages.
  - `QA-C-003` *(expands `QA-B-014`)*: `dept_head` has org-wide cross-department access across Workspaces, Dept Records (inject/edit HRC records), Inventories, MCC conversations, live WebSocket `internal_note` broadcasts, and Loan Assessments.
  - `QA-C-004`: `/api/reports/summary`, `/member-services`, and `/export` lack department/module scoping — exposing cross-department reports to `MKT` employees and exporting Dormitel/Membership PII phone numbers to a `LON` Dept Head.
  - `QA-C-005`: SSRF bypass in `isSafeExternalUrl()` via IPv4-mapped IPv6 hex normalization (`[::ffff:127.0.0.1]`, `[::ffff:169.254.169.254]`), unchecked DNS (`127.0.0.1.nip.io` → `200 OK`), and default `redirect: 'follow'`.
  - `QA-C-006`: Weak 2-char (Membership) and 3-char (Dormitel) substring verification on sequential reference codes discloses applicant/guest PII (`fullName`, `mobileNumber`, `email`, `assignedRoomNumber`).
  - `QA-C-007` *(expands `QA-B-012`)*: `offlineQueue.ts` permanently drops queued actions on `429`/`500`/`503`/`401`/`AbortError`, loses mid-flush enqueued items, stores plaintext PII in `localStorage` without clearing on member logout, and lacks `X-Idempotency-Key` & cross-tab locking.

---

## 2. STAGE C TEST EXECUTION STATISTICS

### 2.1 Canonical Catalog Progress (`03_TEST_CASE_CATALOG.md` v1.3)

| Scope | Total Cases | PASS | FAIL | BLOCKED | NOT TESTED |
|---|---:|---:|---:|---:|---:|
| **Stage B Executed** *(incl. APDS Revalidation; excl. `TC-OFFLINE-002` counted in Stage C)* | 54 | 40 | 14 | 0 | 0 |
| **Stage C Executed** *(32 newly executed + `TC-OFFLINE-002` expanded)* | **33** | **15** | **18** | **0** | **0** |
| **Stage D Remaining** *(Operational, Reporting Reconciliation, Perf/Load, UX, DR, Deployment, Privacy Gov)* | 18 | 0 | 0 | 0 | 18 |
| **Cumulative Total (Stages A–C)** | **105** | **55** | **32** | **0** | **18** |

### 2.2 Stage C Breakdown by Domain & Harness

| Harness | Report | Scope | Atomic Checks | Passed | Failed |
|---|---|---|---:|---:|---:|
| `audit-c1-auth.ts` | `13_AUTHENTICATION_SECURITY_AUDIT.md` | Auth, MFA, OTP, Lockout, CSRF, Cookies, Rate Limit | 22 | 18 | 4 |
| `audit-c2-rbac.ts` + `c5`/`c5b` | `14_RBAC_AND_DEPARTMENT_ISOLATION_AUDIT.md` | 6 Roles × 12 Depts, Fallback Bypass, Cross-Dept, SoD, Acting | 13 | 5 | 8 |
| `audit-c3-api-owasp.ts` | `15_API_SECURITY_AUDIT.md` | 312 Routes Unauth Sweep, SQLi/FTS5, XSS, Headers, SSRF, Errors, Docs | 10 | 5 | 5 |
| `audit-c4-websocket.ts` | `16_WEBSOCKET_SECURITY_AUDIT.md` | WS Upgrade, Origin, Timeout, Rooms, Internal Note, Stale Perms, Rate Limit | 9 | 7 | 2 |
| `audit-c5*` (Files) | `17_FILE_SECURITY_AUDIT.md` | Docs, CMS, Portal & Service App Uploads/Downloads, Magic Bytes, Traversal | 6 | 3 | 3 |
| `audit-c5*` (Offline) | `18_OFFLINE_RESILIENCE_SECURITY_AUDIT.md` | FIFO, Scope, `429`/`5xx`/`401`/`Abort`, Race, PII `localStorage`, Workbox | 8 | 3 | 5 |
| `audit-c5*` + `c3` (Privacy) | `19_PRIVACY_AND_DATA_EXPOSURE_AUDIT.md` | Trackers, Exports, Internal Privacy Wall, Public Discovery Shield | 7 | 3 | 4 |
| `audit-c5*` + `c1` (Audit) | `20_SECURITY_LOGGING_AND_AUDIT_TRAIL.md` | DB Triggers, Secret Hygiene, Denial/Lockout/Download/Grant Logging | 8 | 3 | 5 |

---

## 3. CONFIRMED STAGE C DEFECT REGISTER SUMMARY (`QA-C-001`–`QA-C-015`)

| Defect ID | Severity | Priority | Domain | Summary | Report |
|---|---|---|---|---|---|
| **`QA-C-001`** | **Critical** | **P0** | RBAC | Dept-code fallback (`dormitel.ts`, `serviceApplications.ts`, `org.ts`) lets read-only `auditor` tamper room rates & approve membership/₱50k loans (`200`) | `14` |
| **`QA-C-002`** | **High** | **P0** | WebSocket / RBAC | Active WS retains stale role/dept/perms after demotion, dept transfer, or role permission strip — streams live `HRC` `internal_note` | `16` |
| **`QA-C-003`** | **High** | **P0** | RBAC / Isolation | `dept_head` granted org-wide cross-dept access across Workspaces, Dept Records, Inventories, MCC, WS live notes, Loan Assessments *(expands `QA-B-014`)* | `14`, `16` |
| **`QA-C-004`** | **High** | **P0** | RBAC / Privacy | `/api/reports/summary`, `/member-services`, `/export` lack dept/module scoping; `LON` Dept Head exports Dormitel & Membership PII CSVs | `14`, `19` |
| **`QA-C-005`** | **High** | **P0** | API / OWASP | SSRF bypass in `isSafeExternalUrl()` via `[::ffff:127.0.0.1]`, `[::ffff:169.254.169.254]`, unchecked DNS (`127.0.0.1.nip.io` → `200`), and `redirect: 'follow'` | `15` |
| **`QA-C-006`** | **High** | **P0** | Privacy | Public Membership (2-char) & Dormitel (3-char) trackers disclose applicant/guest PII (`mobileNumber`, `email`, `assignedRoomNumber`) on trivial substring guesses | `19` |
| **`QA-C-007`** | **High** | **P0** | Offline / Privacy | `offlineQueue.ts` drops `429`/`500`/`503`/`401`/`AbortError`, loses mid-flush enqueued items, stores plaintext PII without member logout wipe, lacks idempotency & cross-tab lock *(expands `QA-B-012`)* | `18` |
| **`QA-C-008`** | **Medium** | **P1** | RBAC / Isolation | Cross-department write injection: `Emp MKT` creates tasks in `HRC`, spoofs `ACC` as request originator, creates doc folders in `HRC` (`201`) | `14` |
| **`QA-C-009`** | **Medium** | **P1** | Auth | Pre-password account-state enumeration (`403 ACCOUNT_INACTIVE` / `ACCOUNT_SUSPENDED`) & recovery identifier enumeration (`RESET_INVALID` vs `OTP_INVALID`) | `13` |
| **`QA-C-010`** | **Medium** | **P1** | File Security | Portal attachments with `scan_status='scanner_unavailable'` served `200 OK` without AV quarantine; app attachments lack `scan_status`/`sha256_hash` | `17` |
| **`QA-C-011`** | **Medium** | **P1** | File Security | Service Application attachment downloads serve `Content-Disposition: inline` with client-supplied `Content-Type` & incomplete filename sanitization | `17` |
| **`QA-C-012`** | **Medium** | **P1** | Security Logging | `401`/`403` denials, member failed logins/lockouts, portal & app attachment downloads, and doc grants write `0` rows to `audit_logs` | `13`, `17`, `20` |
| **`QA-C-013`** | **Medium** | **P1** | API / Headers | Production responses omit `X-Frame-Options` and CSP `frame-ancestors` (no clickjacking defense) and expose `X-Powered-By: Express` | `15` |
| **`QA-C-014`** | **Low** | **P2** | API Validation | Malformed JSON (`entity.parse.failed`) and unexpected Multer fields (`LIMIT_UNEXPECTED_FILE`) return `HTTP 500` instead of `400` | `15` |
| **`QA-C-015`** | **Low** | **P2** | RBAC / Delegation | Active `acting`/`secondary` entries in `user_department_assignments` are ignored by `GET /api/departments/:id/workspace` (`0` tasks shown) | `14` |

### 3.1 Potential Risks & Environment Limitations
- **`QA-C-R1` (Low):** TOTP `verifyTotpCode()` does not record `last_totp_step` to block same-30s-window code replay across concurrent MFA challenges (`src/server/security/crypto.ts:161-173`).
- **`QA-C-R2` (Low):** Non-production environments (`NODE_ENV !== 'production'`) expose `sandboxVerificationCode` in HTTP JSON when SMS/Email providers are unconfigured (verified strictly suppressed in `NODE_ENV=production`).
- **`QA-C-R3` (Medium):** Sequential public reference codes (`MEM-YYYY-NNNN`, `DRM-YYYY-NNNN`) reveal volume and facilitate automated enumeration alongside `QA-C-006`.
- **`QA-C-R4` (Low):** Staff `localStorage` offline queue persists across browser closes if the user does not explicitly click Logout on a shared workstation.
- **Blocked / Environment Limitations (Stage C):** Live outbound SMS/SMTP OTP delivery and live antivirus daemon (ClamAV) scanning are unavailable in this local isolated audit sandbox (no real external services invoked per read-only Stage C boundary).
- **Untested Cases Deferred to Stage D (18 Catalog Cases):** `TC-PERSIST-006`, `TC-PERSIST-009`, `TC-RPT-001`–`003`, `TC-PERF-001`–`003`, `TC-UX-001`–`003`, `TC-DR-001`–`003`, `TC-DEP-001`–`002`, `TC-PRIV-001`, `TC-PRIV-003`.

---

## 4. PRIORITIZED REMEDIATION ROADMAP (POST-AUDIT)

1. **Immediate Blockers (P0 — Must Fix Before Any Controlled Pilot):**
   - **`QA-C-001`** (Remove department-code RBAC bypasses; enforce explicit permissions + `roleCode !== 'auditor'`).
   - **`QA-C-002` & `QA-C-003`** (Disconnect WS on role/dept/permission changes; restrict `dept_head` scoping across Workspaces, Records, Inventories, MCC, WS, Loans, and `BASELINE_ROLES`).
   - **`QA-C-004` & `QA-C-006`** (Scope `/api/reports/*` by department/module ownership; replace 2–3 char substring trackers with exact verification + high-entropy PIN/codes + masked PII).
   - **`QA-C-005`** (Block `::ffff:` IPv4-mapped IPv6, add DNS resolution IP validation, set `redirect: 'error'` in `messagingService.ts`).
   - **`QA-C-007`** (Fix `offlineQueue.ts` `429`/`5xx`/`401`/`AbortError` drops, mid-flush lost-update race, idempotency keys, cross-tab locks, and `MemberAuthContext` logout wipe).
2. **Pre-Production Security Hardening (P1):**
   - **`QA-C-008`** (Validate target/originating `departmentId` on task, request, and folder writes).
   - **`QA-C-009`** (Unify login/recovery error codes after constant-time password verification).
   - **`QA-C-010` & `QA-C-011`** (Enforce `Content-Disposition: attachment` on non-image app attachments; integrate ClamAV/quarantine for `scanner_unavailable`).
   - **`QA-C-012`** (Add `audit_logs` instrumentation for `401`/`403` denials, member failed logins/lockouts, sensitive downloads, and document grants).
   - **`QA-C-013`** (Disable `X-Powered-By`, add `frame-ancestors 'self'` and `X-Frame-Options: SAMEORIGIN`).
3. **Polish & Maintenance (P2):** **`QA-C-014`** (`400` mapping for malformed JSON / `MulterError`), **`QA-C-015`** (honor `user_department_assignments` in workspaces), `TC-API-004` (`/api/docs` parity), and `QA-C-R1` (`last_totp_step`).

---

## 5. GATE C RECOMMENDATION — SHOULD WE PROCEED TO STAGE D?

- **Security Readiness Verdict:** **NOT READY FOR PILOT OR PRODUCTION.** Due to **1 Critical (`QA-C-001`)** and **6 High (`QA-C-002`–`QA-C-007`)** confirmed security/data-loss vulnerabilities (alongside Stage B High defects `QA-B-001`, `QA-B-002A/C`, `QA-B-003`), the application **must not** be exposed to real cooperative members or production data until P0 remediation is completed and re-verified.
- **Recommendation on Proceeding to Stage D (Read-Only Operational Readiness Audit):** **CONDITIONAL PROCEED TO STAGE D (AUDIT ONLY) — OR PAUSE FOR P0 REMEDIATION FIRST.**
  - **Option 1 (Recommended if completing the full read-only audit baseline first):** Approve **Stage D** strictly in isolated synthetic mode so performance/SQLite concurrency limits, backup/DR, reporting reconciliation, deployment guardrails, and RA 10173 governance gaps are identified in a single consolidated remediation backlog (Stage E) before opening the code for fixes.
  - **Option 2 (Remediation-First Gate):** Hold Stage D and execute a targeted remediation sprint for all Stage B + Stage C P0/P1 defects first, followed by regression verification and Stage D operational benchmarking on the hardened build.

**GATE C STOP:** Execution is paused here. No source code has been modified, and Stage D will **not** begin without separate explicit approval.
