# QPSTEMPC LINK — STAGE C AUDIT REPORT: SECURITY LOGGING & AUDIT TRAIL

**Report ID:** `QA-STAGE-C-20`  
**Audit Date:** 2026-11-28  
**Audit Scope:** Append-Only `audit_logs` Immutability (`trg_audit_logs_no_update`, `trg_audit_logs_no_delete`), Secret & Credential Hygiene in Logs, Security Event Coverage Across Authentication Failures/Lockouts (Staff vs Member), Authorization Denials (`401`/`403`), Sensitive Attachment Downloads, Document Access Grants, Role/Permission Modifications, and Administrative Actions  
**Tested Source Snapshot SHA-256:** `ac4278f7d5cff69af01552ebdee9a91f6f505b265b7fbede805839e5ab6dbcbf`  
**Execution Environment:** Isolated temporary DBs under `/tmp/qpstempc-qa-stage-c/run-c1-auth/` and `/tmp/qpstempc-qa-stage-c/run-c5-file-offline-audit/`  
**Evidence Harnesses:** `audit-c1-auth.ts`, `audit-c5-file-offline-audit.ts`, `audit-c5b-micro.ts`, `audit-c5c-app-att.ts`

---

## 1. EXECUTIVE SUMMARY

QPSTEMPC LINK provides a strong **integrity foundation** for its security audit table (`audit_logs`):
- **Database-Level Append-Only Immutability (`AUDIT-IMMUTABILITY` — PASS):** Migration v15 SQLite triggers (`trg_audit_logs_no_update`, `trg_audit_logs_no_delete`) abort direct SQL `UPDATE` and `DELETE` attempts (`updateBlocked: true`, `deleteBlocked: true`).
- **Zero Secret Leakage (`AUDIT-COVERAGE-AND-HYGIENE` — PASS on hygiene):** Scanning `audit_logs` across all authentication, password-reset, MFA, and administrative operations confirmed **zero plaintext passwords, password hashes, raw session tokens, reset tokens, OTP codes, or TOTP secrets** (`secretLeakDetected: false`).
- **Admin Audit Viewer Access (`RBAC-ADMIN` — PASS):** `GET /api/admin/audit-logs` is strictly restricted to `sys_admin` and `auditor` (returning `403` for `management`, `dept_head`, `research_staff`, and `employee`).

However, **audit coverage contains major blind spots (`QA-C-012` — Medium, Confirmed Vulnerability)** across high-value security events: **zero authorization denials (`401`/`403`)**, **zero member failed logins/lockouts**, **zero portal or service-application attachment downloads**, and **zero document access grants** are written to `audit_logs`.

---

## 2. SECURITY EVENT AUDIT COVERAGE MATRIX (RUNTIME EVIDENCE)

| Security Event | Expected Audit Trail | Observed Runtime Evidence | Status | Defect |
|---|---|---|---|---|
| **SQLite `audit_logs` Tamper Resistance** | Direct `UPDATE`/`DELETE` aborted by DB triggers | `updateBlocked: true`, `deleteBlocked: true` | **PASS** | — |
| **Credential / Token / Secret Redaction** | No passwords, hashes, raw tokens, OTPs, or MFA secrets in `audit_logs` | `secretLeakDetected: false` across all Stage C runs | **PASS** | — |
| **Staff Login, Lockout, Password Change, MFA, Admin Role Edits** | Logged in `audit_logs` with actor, action, target, IP | Recorded in `audit_logs` (verified across C1 & C2) | **PASS** | — |
| **Member Failed Logins & Account Lockout** (`POST /api/portal/auth/login`) | Failed attempts & 5-failure `423` lockout visible in central `audit_logs` | 5 rows added to `member_login_history`, **`auditLogsMemberLoginFailures: 0`** (unknown accounts logged nowhere) | **FAIL** | **`QA-C-012`** |
| **Authorization Denials (`401`/`403` Middleware & Route Guards)** | Repeated `401`/`403` privilege-escalation / IDOR probes recorded in `audit_logs` | Fired 4 unauthorized probes (`403` admin users, `403` task IDOR, `403` document download, `401` unauth); `auditLogsBeforeDenials: 14` → **`auditLogsAfterFourDenials: 14` (`denialsLoggedCount: 0`)** | **FAIL** | **`QA-C-012`** |
| **Portal & MCC Attachment Downloads** | Sensitive member file access logged with actor + attachment ID | 2 authenticated downloads (Member A + Staff) → **`auditLogsAddedOnTwoDownloads: 0`** | **FAIL** | **`QA-C-012`** |
| **Service Application Attachment Downloads** | ID proof / payslip / financial attachment access logged | 2 authenticated downloads (Member A + Admin) → **`auditLogsAdded: 0`** | **FAIL** | **`QA-C-012`** |
| **Document Access Grants & Denied Document Reads** | `POST /api/documents/:id/grants` and `403` document download attempts logged | Zero `audit_logs` rows written on access grant or denied download (`documents.ts`) | **FAIL** | **`QA-C-012`** |
| **MIS Asset Patch & Maintenance Equipment Create** *(Stage B Cross-Ref)* | Operational asset mutations logged | Confirmed in Stage B (`QA-B-013`): `PATCH /mis/assets/:id` & `POST /maintenance/equipment` wrote `0` audit rows | **FAIL** | `QA-B-013` |

---

## 3. CONFIRMED DEFECT & ROOT CAUSE ANALYSIS

### 3.1 `QA-C-012` — Incomplete Security Audit Logging for Authorization Denials, Member Brute-Force Lockouts, Attachment Downloads & Document Grants (Medium — Confirmed Vulnerability)
- **Affected Source Paths:**
  - `src/server/middleware/auth.ts` (`requireAuth`, `requirePermission`, `requireAnyPermission` — return `401`/`403` without emitting audit events)
  - `src/server/routes/portalPublicAndAuth.ts:718-761` (member login failures/lockouts skip `recordAuditLog`)
  - `src/server/routes/portalMember.ts:2310-2355`, `src/server/routes/internalMemberComms.ts:930-969`, `src/server/routes/serviceApplications.ts:1985-2012, 2840-2868` (attachment downloads omit `recordAuditLog`)
  - `src/server/routes/documents.ts` (access grant creation and `403` read denials omit `recordAuditLog`)
- **Security & Compliance Impact:** Under OWASP ASVS V7 / A09 (Security Logging and Monitoring Failures) and RA 10173 (Philippine Data Privacy Act security incident traceability), administrators and cooperative auditors inspecting `/api/admin/audit-logs` cannot detect active privilege-escalation attempts, credential-stuffing attacks against member accounts, unauthorized attachment harvesting, or covert document access grants.
- **Recommended Remediation (Post-Audit):**
  1. Emit structured `audit_logs` entries (with rate-limited aggregation if needed to prevent log flooding) inside `requirePermission`/`requireAnyPermission` on `403` denials and on repeated `401` auth failures.
  2. Emit `recordAuditLog` events for member account lockouts (and optionally every failed login attempt) in `portalPublicAndAuth.ts`.
  3. Log actor, IP, attachment/document ID, and resource owner on every sensitive attachment download (`portalMember.ts`, `internalMemberComms.ts`, `serviceApplications.ts`) and on `POST /api/documents/:id/grants`.
