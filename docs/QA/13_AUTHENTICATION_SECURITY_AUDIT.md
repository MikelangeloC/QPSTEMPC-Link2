# QPSTEMPC LINK — STAGE C AUDIT REPORT: AUTHENTICATION & ACCOUNT SECURITY

**Report ID:** `QA-STAGE-C-13`  
**Audit Date:** 2026-11-28  
**Audit Scope:** Staff Authentication (`/api/auth/*`), Member Portal Authentication (`/api/portal/auth/*`, `/api/portal/me/*`), Password Reset & Recovery, TOTP MFA, OTP Verification, Cookie/Session Flags, CSRF Protection, Account Lockout/Suspension, Cross-Domain Token Isolation  
**Tested Source Snapshot SHA-256:** `ac4278f7d5cff69af01552ebdee9a91f6f505b265b7fbede805839e5ab6dbcbf` *(Git metadata unavailable — `.git` absent)*  
**Execution Environment:** Isolated temporary SQLite DB, storage, and backup directories under `/tmp/qpstempc-qa-stage-c/run-c1-auth/` (zero writes to `./data/`; strictly read-only on source code)  
**Evidence Harness:** `/tmp/qpstempc-qa-stage-c/audit-c1-auth.ts` → `/tmp/qpstempc-qa-stage-c/evidence-c1-auth.json`

---

## 1. EXECUTIVE SUMMARY

| Metric | Value |
|---|---|
| Total Authentication Security Checks Executed | **22** |
| Passed | **18** |
| Failed (Confirmed Vulnerabilities / Defects) | **4** |
| Blocked / Environment Limitations | **1** *(Live SMS/SMTP provider delivery not executed in local sandbox; sandbox OTP & production suppression verified)* |

QPSTEMPC LINK implements a strong cryptographic and session foundation (`scrypt` password hashing, SHA-256 hashed opaque session tokens, `HttpOnly` cookies with `SameSite=Lax` on HTTP and `SameSite=None; Secure; Partitioned` on HTTPS, CSRF enforcement via `X-Requested-With` + `Origin` matching, TOTP MFA with AES-256-GCM encrypted secrets, single-use backup codes, 5-attempt MFA/OTP/login lockouts, immediate session revocation on password change/reset/deactivation/suspension, and strict staff-vs-member session table isolation).

However, **two confirmed security vulnerabilities** and **two hardening risks** were proven during runtime testing:
1. **`QA-C-009` (Medium — Confirmed Vulnerability):** Unauthenticated **account-state & identifier enumeration** across Staff Login (`403 ACCOUNT_INACTIVE` returned before password verification), Member Login (`403 ACCOUNT_SUSPENDED` returned before password verification), and Member Password Recovery Reset (`400 RESET_INVALID` vs `400 OTP_INVALID`).
2. **`QA-C-012` (Medium — Confirmed Vulnerability, cross-referenced in Report `20`):** Member failed login attempts and account lockouts are **never written to `audit_logs`** (`auditLogsMemberLoginFailures: 0` across 6 consecutive failed logins + lockout), leaving SOC/admin audit inspection blind to member brute-force attacks.
3. **`QA-C-R1` (Low — Potential Risk):** TOTP verification (`verifyTotpCode`) does not track `last_totp_step` to block same-window (30s) code reuse across separate MFA challenges.
4. **`QA-C-R2` (Low — Potential Risk):** Non-production deployments (`NODE_ENV !== 'production'`) with unconfigured SMS/Email providers return `otpChallenge.sandboxVerificationCode` in HTTP JSON (verified strictly suppressed when `NODE_ENV=production`).

---

## 2. DETAILED RUNTIME TEST MATRIX

| Check ID | Test Case | Expected Behavior | Observed Runtime Evidence (`evidence-c1-auth.json`) | Status | Defect / Ref |
|---|---|---|---|---|---|
| `AUTH-BOOT` | Initial Bootstrap (`POST /api/auth/bootstrap`) | Creates first `sys_admin` (`201`) with `HttpOnly` cookie & opaque token | `HTTP 201`, `hasToken: true`, `HttpOnly` cookie issued | **PASS** | — |
| `AUTH-01` | Valid Staff Login (`POST /api/auth/login`) | Returns `200` with session token & cookie | `HTTP 200`, `qpstempc_staff_session=...; Path=/; HttpOnly; Max-Age=43200; SameSite=Lax` | **PASS** | — |
| `AUTH-COOKIE` | Cookie Security Attributes (HTTP vs HTTPS Prod) | `HttpOnly` always; `SameSite=Lax` on HTTP; `Secure; SameSite=None; Partitioned` on HTTPS | HTTP: `HttpOnly; Max-Age=43200; SameSite=Lax`; HTTPS (`X-Forwarded-Proto: https`): `HttpOnly; Max-Age=43200; Secure; SameSite=None; Partitioned` | **PASS** | — |
| `AUTH-ENUM-STAFF` | Staff Pre-Password Account Enumeration | Wrong password on unknown vs deactivated account returns identical `401 INVALID_CREDENTIALS` | Unknown: `401 INVALID_CREDENTIALS`; Deactivated with WRONG password: **`403 ACCOUNT_INACTIVE`** (`"Account is currently deactivated..."`) | **FAIL** | **`QA-C-009`** |
| `AUTH-LOCKOUT-STAFF` | Staff Brute-Force Lockout (5 Failures) | Triggers `423 ACCOUNT_LOCKED` after 5 wrong attempts and blocks valid password | Attempts 1–6: `[401, 401, 401, 401, 401, 423]`; valid password while locked: `423 ACCOUNT_LOCKED` | **PASS** | — |
| `AUTH-LOGOUT-STAFF` | Staff Logout Invalidation | Token immediately rejected after `POST /api/auth/logout` | Logout `200`; subsequent `GET /api/auth/me` → `401 SESSION_REVOKED` | **PASS** | — |
| `AUTH-EXPIRE-STAFF` | Expired Staff Session | Backdated `expires_at` rejected immediately | `GET /api/auth/me` → `401 SESSION_EXPIRED` | **PASS** | — |
| `AUTH-SESS-IDOR` | Session Revocation IDOR (`DELETE /api/auth/sessions/:id`) | Employee cannot revoke SysAdmin's session ID | Employee `DELETE /api/auth/sessions/<adminSessId>` → `404`; Admin session stays `200` | **PASS** | — |
| `AUTH-PWCHANGE-STAFF` | Staff Password Change Session Revocation | Keeps current session, revokes all other sessions | `POST /api/auth/change-password` → `200`; current session `200`; other active session `401` | **PASS** | — |
| `AUTH-RESET-STAFF` | Staff Password Reset (`/api/auth/recovery/request` & `/reset`) | Uniform forgot-password response; rejects invalid/expired/replayed tokens; revokes all sessions | Uniform response `true`; invalid `400`, valid `200`, replay `400`, expired `400`, active session revoked `401` | **PASS** | — |
| `AUTH-MFA-STAFF` | Staff TOTP MFA Enrollment, Verification, Backup Reuse & Lockout | Enable `200`, login requires MFA, backup single-use, challenge replay `401`, 5 failures → `429` | Enable `200`, verify `200`, challenge replay `401`, backup reuse `401`, fail statuses `[401,401,401,401,401,429]` | **PASS** | `QA-C-R1` |
| `AUTH-CSRF` | Cookie-Auth CSRF Protection (`PUT /api/auth/preferences`) | Rejects missing `X-Requested-With` and foreign `Origin`; allows matching `Host`+`Origin`+XHR | Missing header: `403 CSRF_CHECK_FAILED`; Evil Origin: `403 CSRF_CHECK_FAILED`; Valid: `200` | **PASS** | — |
| `AUTH-DEACT-STAFF` | Deactivated Staff Immediate Rejection | Setting `status = 'deactivated'` immediately rejects active token | `PATCH /api/admin/users/:id` → `200`; next `GET /api/auth/me` → `401` | **PASS** | — |
| `AUTH-OTP-SANDBOX` | Sandbox OTP Code Suppression in Production | `sandboxVerificationCode` absent when `NODE_ENV=production` | `testEnvExposesSandboxOtp: true`, `prodEnvExposesSandboxOtp: false` | **PASS** | `QA-C-R2` |
| `AUTH-OTP-FLOW` | Member Contact OTP Verify (`/api/portal/auth/otp/verify`) | Accepts valid 6-digit OTP; rejects bad/reused/expired OTP | Bad `400`, Good `200`, Reused `400`, Expired `400` | **PASS** | — |
| `AUTH-ENUM-RECOVERY` | Member Recovery Reset Enumeration (`/api/portal/auth/recovery/reset`) | Unknown vs existing identifier with wrong OTP returns identical error code | Unknown: `400 RESET_INVALID`; Existing with wrong OTP: **`400 OTP_INVALID`** | **FAIL** | **`QA-C-009`** |
| `AUTH-OTP-MAXATTEMPTS` | Member Recovery OTP Max-Attempt Lockout | 5 wrong OTP attempts triggers `429 OTP_MAX_ATTEMPTS` | Attempts 1–4 `400 OTP_INVALID`; Attempt 5 **`429 OTP_MAX_ATTEMPTS`** | **PASS** | — |
| `AUTH-ENUM-MEMBER` | Member Pre-Password Suspended Enumeration | Wrong password on unknown vs suspended member returns identical `401` | Unknown: `401 INVALID_CREDENTIALS`; Suspended with WRONG password: **`403 ACCOUNT_SUSPENDED`** | **FAIL** | **`QA-C-009`** |
| `AUTH-LOCKOUT-MEMBER` | Member Lockout & Security Audit Trail Visibility | 5 failures trigger `423` AND log lockout to `audit_logs` | Attempts 1–6: `[401,401,401,401,401,423]`, `member_login_history: 5`, **`audit_logs: 0`** | **FAIL** | **`QA-C-012`** |
| `AUTH-CROSS-TOKEN` | Staff vs Member Cross-Domain Token Isolation | Member token rejected on `/api/auth/me`; Staff token rejected on `/api/portal/me/profile` | Member on staff: `401`; Staff on member: `401` | **PASS** | — |
| `AUTH-SUSPEND-MEMBER` | Suspended Member Immediate Session Revocation | `POST /api/internal/portal-admin/members/:id/status` (`suspended`) invalidates active session | Before: `200`; Suspend: `200`; After: `401` | **PASS** | — |
| `AUTH-RATELIMIT-PROD` | Production IP Brute-Force Throttling (`authLoginLimiter`) | Burst >30 requests from single IP returns `429` | Requests 1–30 processed; Requests 31–32 returned **`429`** (`first429Index: 30`) | **PASS** | — |

---

## 3. CONFIRMED DEFECTS & ROOT CAUSE ANALYSIS

### 3.1 `QA-C-009` — Unauthenticated Account-State & Identifier Enumeration (Medium — Confirmed Vulnerability)
- **Affected Source Paths:**
  - `src/server/routes/auth.ts:278-294` (Staff Login)
  - `src/server/routes/portalPublicAndAuth.ts:724-738` (Member Login)
  - `src/server/routes/portalPublicAndAuth.ts:1040-1068` (Member Password Recovery Reset)
- **Root Cause:** Both login handlers check `locked_until` (`423`) and `status !== 'active'` / `account_status === 'suspended'` (`403`) **before** executing `verifyPasswordAsync()`, returning distinct status codes and messages even when an attacker supplies a completely wrong password. Similarly, `/api/portal/auth/recovery/reset` returns `code: "RESET_INVALID"` when the identifier is not found, `code: "OTP_EXPIRED"` when no active OTP exists, and `code: "OTP_INVALID"` when the account exists and has an active OTP.
- **Reproducible HTTP Evidence:**
  - `POST /api/auth/login` (`audit.inactive@qpstempc.test` + wrong password) → `HTTP 403 {"code":"ACCOUNT_INACTIVE"}` vs nonexistent email → `HTTP 401 {"code":"INVALID_CREDENTIALS"}`.
  - `POST /api/portal/auth/login` (`09171234568` suspended + wrong password) → `HTTP 403 {"code":"ACCOUNT_SUSPENDED"}` vs nonexistent mobile → `HTTP 401 {"code":"INVALID_CREDENTIALS"}`.
  - `POST /api/portal/auth/recovery/reset` (`09990000000` + `000000`) → `HTTP 400 {"code":"RESET_INVALID"}` vs existing `09171234567` → `HTTP 400 {"code":"OTP_INVALID"}`.
- **Recommended Remediation (Post-Audit):** Verify the password hash first (or run constant-time dummy verification for unknown accounts) and return a generic `401 INVALID_CREDENTIALS` when the password does not match; return a single uniform `400 INVALID_RECOVERY_CODE` across unknown identifier, missing/expired OTP, and wrong OTP on `/api/portal/auth/recovery/reset`.

### 3.2 `QA-C-012` (Auth Logging Portion) — Member Failed Logins & Lockouts Absent from `audit_logs` (Medium — Confirmed Vulnerability)
- **Affected Source Path:** `src/server/routes/portalPublicAndAuth.ts:718-761`
- **Root Cause:** Failed member login attempts write only to `member_login_history` (and unknown identifiers are not logged anywhere). Unlike staff login lockouts (`auth.ts`), neither member brute-force failures nor member lockouts emit `recordAuditLog(...)` entries, so `/api/admin/audit-logs` displays `0` alerts during member credential-stuffing attacks.

---

## 4. POTENTIAL RISKS & ENVIRONMENT LIMITATIONS
- **`QA-C-R1` (Potential Risk — Low):** `verifyTotpCode` in `src/server/security/crypto.ts:161-173` accepts a ±1 time-step window (`±30s`) without persisting the last consumed time-step (`last_totp_step`) to prevent reusing the same 6-digit TOTP code across two concurrent login challenges within 30 seconds.
- **`QA-C-R2` (Potential Risk — Low):** `issueOtpChallenge` (`src/server/routes/portalPublicAndAuth.ts:150-154`) returns `sandboxVerificationCode` whenever `nodeEnv !== 'production'` and SMS/Email providers are unconfigured. Operators must ensure production deployments strictly set `NODE_ENV=production` (verified safe when `NODE_ENV=production`).
- **Environment Limitation (Blocked):** Live outbound delivery of OTPs and password recovery tokens via PhilSMS/M360/Resend/SMTP was intentionally not executed against live third-party carriers per read-only Stage C boundaries.
