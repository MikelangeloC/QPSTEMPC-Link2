# QPSTEMPC LINK — STAGE D: PRIVACY, COMPLIANCE & RA 10173 GOVERNANCE REVIEW

**Audit Stage:** Stage D — Operational Readiness Audit (Phase 20: Privacy, Compliance & Governance)  
**Regulatory Reference:** Republic Act No. 10173 (Philippine Data Privacy Act of 2012) & National Privacy Commission (NPC) Circulars  
**Canonical Baseline Commit:** `920c118c06c3b51566e9602b92cc2ad147f32303` (`main`)  
**Source Tree SHA-256:** `ac4278f7d5cff69af01552ebdee9a91f6f505b265b7fbede805839e5ab6dbcbf`  
**Audit Mode:** Strictly Read-Only (Synthetic Data Only)  
**Test Cases Covered:** `TC-PRIV-001`, `TC-PRIV-003` *(preserving Stage B `TC-PRIV-002` PASS and Stage C `TC-PRIV-004` PASS)*  
**Execution Evidence:** `/tmp/qpstempc-qa-stage-d/evidence-d3-dr-dep-priv.json`  
**Date:** 2026-11-28

---

## 1. EXECUTIVE SUMMARY

| Test ID | RA 10173 / Governance Control | Verdict | Key Finding / Defect ID |
|---|---|---|---|
| `TC-PRIV-001` | Privacy notice, explicit consent capture & Data Subject Rights (export + privacy request workflow) | **FAIL** | **`QA-D-003` (High — P0):** Member registration (`400` without consent, timestamps stored), data export (`200`), and DSR workflow (`201`/`200`) work, **but** public Dormitel bookings (`POST /api/dormitel/bookings`) accept PII with **zero consent check (`201`) and no consent column**, and `membership_applications` validates `privacyConsent` in Zod **without persisting any consent flag/timestamp in SQLite**. |
| `TC-PRIV-002` | Audit log immutability triggers *(Stage B)* | **PASS** | Preserved from Stage B (`UPDATE` and `DELETE` on `audit_logs` aborted by Migration v15 triggers). |
| `TC-PRIV-003` | Retention enforcement (`/api/admin/privacy/enforce-retention` vs scheduler) & broadcast opt-out honoring | **FAIL** | **`QA-D-007` (Medium — P1) + `QA-B-010`:** Broadcast SMS opt-out IS honored (`suppressedOptOut: 1`, `reachableCount: 1`), **but** automated retention leaves expired `password_reset_tokens` unpurged (`1` left due to `QA-B-010`) and neither manual nor automated retention purges historical `login_history` (`400d`-old row retained), uploaded attachments, or inactive applicants. |
| `TC-PRIV-004` | Public discovery privacy shield *(Stage C)* | **PASS** | Preserved from Stage C (zero PII in `robots.txt`, `sitemap.xml`, `llms.txt`, `llms-full.txt`, `/overview`, `/structured-data`). |

---

## 2. `TC-PRIV-001` — CONSENT CAPTURE & DATA SUBJECT RIGHTS (`FAIL` — `QA-D-003`)

### 2.1 Explicit Consent Enforcement Across All Public PII Intake Channels
| Public PII Intake Flow | Sensitive / Personal Data Collected | Rejects Missing Consent? | Persists Consent Timestamp in SQLite? | Verdict |
|---|---|---|---|---|
| **Member Portal Registration** (`POST /api/portal/auth/register`) | Full name, mobile number, email, password | **Yes** (`HTTP 400`) | **Yes** (`member_accounts.terms_accepted_at`, `privacy_accepted_at` populated: `"2026-11-28 14:21:40"`) | **PASS** |
| **Public Membership Application** (`POST /api/applications/public/membership`) | Full name, **date of birth**, civil status, mobile, email, **home address**, **employee number**, **monthly salary**, **beneficiaries JSON** | **Yes** (`HTTP 400`) | **NO** — `membership_applications` (`migrations.ts:1691-1722`) has **no consent column or timestamp**! | **FAIL (`QA-D-003`)** |
| **Public Dormitel Booking** (`POST /api/dormitel/bookings`) | Guest name, mobile number, email, school/organization, stay dates | **NO** — Returned **`HTTP 201 Created`** without any privacy consent field! | **NO** — `dormitel_bookings` (`migrations.ts:1840-1870`) has **no consent column** (`dormHasConsentColumn: false`). | **FAIL (`QA-D-003`)** |

### 2.2 Data Subject Rights (DSR) Verification (RA 10173 Sections 16–18)
- **Right to Data Portability / Access (`GET /api/portal/me/data-export`):** Returned **`HTTP 200`** with member profile, conversations, applications, and preferences JSON.
- **Right to Rectification / Erasure / Objection (`POST /api/portal/me/privacy-requests`):** Accepted synthetic `erasure` request with **`HTTP 201`** (`DSR-*` sequential reference code).
- **Admin DPO Processing (`GET /api/admin/privacy-requests` & `PATCH /api/admin/privacy-requests/:id`):** Listed (`200`) and transitioned status to `in_review` with DPO resolution notes (`200`).
- **Gap Note:** Actual erasure/anonymization execution remains manual (no automated cryptographic erasure/anonymization job when a `privacy_request` of type `erasure` is marked `completed`).

---

## 3. `TC-PRIV-003` — RETENTION ENFORCEMENT & BROADCAST OPT-OUT HONORING (`FAIL` — `QA-D-007`)

### 3.1 Broadcast Opt-Out Honoring (Verified Working)
- Imported 2 synthetic contacts (`OptOut Test Member` `09176000001` & `OptIn Test Member` `09176000002`) via `POST /api/broadcasts/contacts/import/commit` (`201`).
- Registered SMS opt-out for `09176000001` via `POST /api/broadcasts/opt-outs` (`201`, `channel: "sms"`, `category: "all"`).
- Executed `POST /api/broadcasts/audiences/preview` (`channels: ["sms"]`, `filter: { branch: "Lucena" }`):
  - `totalMatched: 2`, `smsEligible: 1`, `reachableCount: 1`, **`suppressedOptOut: 1`**.
  - `sampleRecipients` contained **ONLY** `OptIn Test Member` (`optOutHonored: true`).
- *(Governance reminder: `QA-B-009` remains open — `/api/broadcasts/*` is live across 29 API endpoints while `MemberBroadcastsPage.tsx` is unmounted in UI.)*

### 3.2 Retention Policy Enforcement (`admin.ts:962-1008` vs `automationScheduler.ts:396-403`)
- **Manual `POST /api/admin/privacy/enforce-retention` (`HTTP 200`):** Purged `expiredOtps: 1`, `expiredResetTokens: 1`, `purgedStaffSessions: 1`, `purgedMemberSessions: 1`.
- **Confirmed Gaps (`QA-D-007` + `QA-B-010`):**
  1. **Automated Retention Token Purge Broken (`QA-B-010`):** Scheduler queried nonexistent `password_recovery_tokens` / `member_recovery_tokens`, leaving `schedulerLeftExpiredResetTokens: 1` unpurged during automated maintenance runs.
  2. **Historical PII Tables Outside Retention Scope (`QA-D-007`):** A seeded 400-day-old `login_history` record survived both manual and automated retention (`oldLoginHistoryUnpurgedCount: 1`). Likewise, neither mechanism enforces configurable retention/disposal schedules for:
     - `login_history` (IP addresses, user agents, attempted emails)
     - Uploaded member documents & application attachments on disk (`STORAGE_ROOT`)
     - Declined or abandoned `membership_applications` (containing DOB, salary, home address, beneficiaries)
     - Completed `dormitel_bookings` guest PII.

---

## 4. CROSS-CUTTING RA 10173 PRIVACY RISKS FROM STAGES B–D

A formal Data Privacy Officer (DPO) sign-off cannot be issued until the following cross-stage privacy blockers are remediated:
1. **`QA-C-006` (High):** Public Membership (2-char) and Dormitel (3-char) trackers disclose applicant names and full guest PII (`guestName`, `mobileNumber`, `email`, `assignedRoomNumber`).
2. **`QA-C-004` (High):** Cross-department report exports allow non-owner staff (`DeptHead LON`) to export all Dormitel guest and Membership applicant PII CSVs.
3. **`QA-C-002` & `QA-C-003` (High):** Stale WebSockets and over-broad `dept_head` scoping leak confidential `HRC` records and `internal_note` member threads.
4. **`QA-C-007` (High):** Plaintext member PII queued in `localStorage` (`qpstempc_offline_queue_v1`) is not cleared on member logout.
5. **`QA-D-003` (High):** Missing Dormitel privacy consent and unpersisted Membership application consent timestamps.
6. **`QA-C-012` (Medium):** Member/staff attachment downloads write zero rows to `audit_logs` (impeding NPC breach-scope forensics).

---

## 5. MANDATORY DPO / LEGAL / NPC SIGN-OFF CHECKLIST (PRE-PILOT)

- [ ] Appoint and publish QPSTEMPC Data Protection Officer (DPO) official contact details inside the Member Portal Privacy Notice (`PortalLegalPage` / CMS).
- [ ] Register QPSTEMPC LINK's Data Processing System (DPS) and Privacy Impact Assessment (PIA) with the National Privacy Commission (NPC) per NPC Circular 2022-04.
- [ ] Execute Data Sharing Agreements (DSAs) / Data Processing Agreements (DPAs) with all external subprocessors before enabling live delivery (PhilSMS, M360, Resend/SMTP provider, cloud VPS host, off-site backup provider).
- [ ] Approve written retention periods (in months/years) for `login_history`, declined `membership_applications`, `dormitel_bookings`, `member_conversations`, and `STORAGE_ROOT` uploads so engineering can implement automated retention (`QA-D-007`).
- [ ] Establish a documented 72-hour NPC Personal Data Breach Notification runbook referencing immutable `audit_logs` + download access logs (once `QA-C-012` is fixed).
