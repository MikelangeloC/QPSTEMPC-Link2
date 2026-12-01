# QPSTEMPC LINK — STAGE C AUDIT REPORT: PRIVACY & MEMBER DATA EXPOSURE

**Report ID:** `QA-STAGE-C-19`  
**Audit Date:** 2026-11-28  
**Audit Scope:** Public Application & Dormitel Status Trackers (`POST /api/applications/public/membership/track`, `POST /api/dormitel/bookings/track`), Cross-Department Report & Export PII Leakage (`GET /api/reports/export`), Member-Facing Internal Note & CRM Note Privacy Wall (REST, WS & RA 10173 Data Export), Cross-Member IDOR Isolation, Public Discovery Privacy Shield (`/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`, `/api/portal/public/overview`, `/api/portal/public/structured-data`, `/api/dormitel/rooms`), and Client `localStorage` PII Hygiene  
**Tested Source Snapshot SHA-256:** `ac4278f7d5cff69af01552ebdee9a91f6f505b265b7fbede805839e5ab6dbcbf`  
**Execution Environment:** Isolated temporary DBs under `/tmp/qpstempc-qa-stage-c/run-c3-api/` and `/tmp/qpstempc-qa-stage-c/run-c5-file-offline-audit/`  
**Evidence Harnesses:** `audit-c3-api-owasp.ts`, `audit-c4-websocket.ts`, `audit-c5-file-offline-audit.ts`, `audit-c5b-micro.ts`

---

## 1. EXECUTIVE SUMMARY

QPSTEMPC LINK enforces strong member-to-member isolation and internal-note segregation across its primary Member Portal APIs and public SEO/AI discovery endpoints (`TC-PRIV-004` **PASS**). Neither member conversation reads, WebSocket frames, nor RA 10173 member data exports leaked confidential `internal_note` or `member_crm_notes` entries (`leakedInternalContent: false`, `memberReceivedInternalNote: false`), and all public discovery artifacts (`/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`, `/structured-data`, `/api/dormitel/rooms`) contained zero member PII.

However, **two High-severity privacy/PII exposure vulnerabilities** and **one High-severity client storage exposure** were confirmed at runtime:
1. **`QA-C-006` (High — Confirmed Vulnerability):** **Public Tracker Weak Substring Verification Discloses Applicant & Guest PII.** Both `POST /api/applications/public/membership/track` (2-character substring match) and `POST /api/dormitel/bookings/track` (3-character substring match) pair predictable sequential reference codes (`MEM-YYYY-NNNN`, `DRM-YYYY-NNNN`) with trivial substring matching against full name, mobile number, or email — returning applicant full names and **full Dormitel guest PII (`guestName`, `mobileNumber`, `email`, `assignedRoomNumber`)** on 2–3 character guesses such as `"an"` or `"del"`.
2. **`QA-C-004` (High — Confirmed Vulnerability, cross-referenced in Report `14`):** **Unscoped Report Exports Expose Cross-Department Member & Guest PII.** A `LON` Department Head downloaded complete CSV exports of `dormitel_bookings` (`+639179991122`) and `membership_applications` (`+639178883344`) via `GET /api/reports/export` (`HTTP 200 OK`) despite holding zero authority over Dormitel or Membership processing.
3. **`QA-C-007` (High — Client Storage Portion, cross-referenced in Report `18`):** Queued offline mutations store plaintext PII in `localStorage`, and `MemberAuthContext.tsx` fails to clear the offline queue on member logout.
4. **Additional Cross-Department Privacy Impacts (`QA-C-002`, `QA-C-003`):** Demoted/transferred staff retain live WebSocket streams of `HRC` confidential `internal_note` messages (`QA-C-002`), and any `dept_head` can read `HRC` member inquiries and receive live `HRC` `internal_note` broadcasts (`QA-C-003`).

---

## 2. DETAILED RUNTIME TEST MATRIX

| Check ID | Catalog Ref | Test Scenario | Observed Runtime Evidence | Status | Defect / Risk |
|---|---|---|---|---|---|
| `PRIV-TRACKER-SUBSTRING` (Membership) | Privacy Audit | `POST /api/applications/public/membership/track` with `referenceCode: "MEM-2026-0001"` and 2-char guess `verification: "an"` | Returned **`HTTP 200 OK`**: `{"fullName":"Maria Clara Santos","status":"under_review",...}` | **FAIL** | **`QA-C-006`**, `QA-C-R3` |
| `PRIV-TRACKER-SUBSTRING` (Dormitel) | Privacy Audit | `POST /api/dormitel/bookings/track` with `referenceCode: "DRM-2026-0001"` and 3-char guess `verification: "del"` | Returned **`HTTP 200 OK`**: `{"guestName":"Juan Dela Cruz","mobileNumber":"+639179991122","email":"juan.secret@example.test","assignedRoomNumber":"Room 204",...}` | **FAIL** | **`QA-C-006`**, `QA-C-R3` |
| `PRIV-REPORTS-EXPORT-EXACT` | `TC-RBAC-001` / Privacy | `DeptHead LON` calls `GET /api/reports/export` for `dormitel_bookings` & `membership_applications` (CSV) | Both returned **`HTTP 200 OK`** containing raw guest/applicant phone numbers (`dormLeaksGuestPhone: true`, `memAppsLeaksPhone: true`) | **FAIL** | **`QA-C-004`** |
| `PRIV-MEMBER-INTERNAL-ISOLATION` | `TC-MCC-003`, `TC-PORTAL-007` | Fetch Member A conversation detail (`GET /api/portal/me/conversations/:id`) and RA 10173 export (`GET /api/portal/me/data-export`) after staff posts `internal_note` & `member_crm_notes` | Both `200 OK`; **`leakedInternalContent: false`** (0 internal notes, 0 CRM notes exposed) | **PASS** | — |
| `WS-INTERNAL-NOTE-PRIVACY` | `TC-WS-003` | Staff posts `internal_note` while Member A is connected over WebSocket | **`memberReceivedInternalNote: false`** | **PASS** | — |
| `PRIV-PUBLIC-DISCOVERY` | `TC-PRIV-004` | Seed private member/conversation/CRM PII; fetch `/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`, `/api/portal/public/overview`, `/api/portal/public/structured-data`, `/api/dormitel/rooms`; inspect `/dashboard` `X-Robots-Tag` | Zero PII across all 7 public discovery endpoints; `/dashboard` emits `X-Robots-Tag: noindex, nofollow` | **PASS** | — |
| `OFFLINE-PII-STORAGE` | `TC-OFFLINE-003` | Inspect raw `localStorage` entry after enqueueing mutation containing PII + verify member logout cleanup | Plaintext PII persisted under `qpstempc_offline_queue:staff:1`; `MemberAuthContext.tsx` omits `clearOfflineQueue` on logout | **FAIL** | **`QA-C-007`** |

---

## 3. CONFIRMED DEFECTS & ROOT CAUSE ANALYSIS

### 3.1 `QA-C-006` — Weak 2-Char / 3-Char Substring Verification on Sequential Public Trackers Discloses PII (High — Confirmed Vulnerability)
- **Affected Source Paths:**
  - `src/server/routes/serviceApplications.ts:627-629` (`POST /api/applications/public/membership/track`)
  - `src/server/routes/dormitel.ts:652-653` (`POST /api/dormitel/bookings/track`)
- **Root Cause:**
  1. Both endpoints accept sequential, predictable reference codes (`MEM-YYYY-NNNN` and `DRM-YYYY-NNNN`).
  2. Verification checks whether a short, case-insensitive substring (`>=2` chars for Membership, `>=3` chars for Dormitel) occurs *anywhere* inside the applicant's/guest's full name, email address, or mobile number (`fullName.includes(v) || email.includes(v) || mobile.includes(v)`). Because common 2–3 character substrings such as `"09"`, `"an"`, `"ma"`, `"com"`, `"del"`, or `"@gm"` match the vast majority of Philippine names, mobile numbers, and emails, an unauthenticated attacker can systematically enumerate `DRM-2026-0001..NNNN` and `MEM-2026-0001..NNNN` to harvest real guest names, mobile numbers, email addresses, check-in/check-out dates, and room numbers (posing both a Data Privacy Act RA 10173 breach and a physical guest-safety risk at QPSTEMPC Dormitel).
- **Recommended Remediation (Post-Audit):**
  1. Replace sequential reference codes with high-entropy random alphanumeric tracking codes (or issue a separate random 8+ character tracking PIN/secret at submission).
  2. Require **exact normalized match** on registered mobile number or email (never substring `.includes()` matching), apply strict per-IP and per-code rate limiting, and mask returned PII (`J*** D***`, `+63917***1122`, omit `email` and `assignedRoomNumber` from unauthenticated status trackers).

---

## 4. POTENTIAL RISKS
- **`QA-C-R3` (Potential Risk — Medium, coupled with `QA-C-006`):** Sequential numbering (`MEM-YYYY-NNNN`, `DRM-YYYY-NNNN`) exposes cooperative operational volume (exact application/booking counts per year) and simplifies automated enumeration even after verification matching is hardened.
- **Note on Stage D Privacy Governance (`TC-PRIV-001`, `TC-PRIV-003`):** Formal RA 10173 consent capture, retention sweep enforcement (`POST /api/admin/privacy/enforce-retention`), and Data Protection Officer (DPO) governance compliance remain scheduled for Stage D.
