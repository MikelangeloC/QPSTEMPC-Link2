# QPSTEMPC LINK — PHASE 6B: MEMBER PORTAL, SERVICE APPLICATIONS, DORMITEL & CMS TEST REPORT

**Audit Stage:** Stage B — Core Quality Execution  
**Audit Date:** 2026-11-28  
**Modules Covered:** `MOD-15` Public Portal & Auth, `MOD-16` Member Portal Dashboard & Self-Service, `MOD-18` Service Applications & Co-Maker Consent, `MOD-19` Dormitel Booking & Desk, `MOD-20` Web Content Manager (CMS) & Media, `MOD-21` SEO/AEO/GEO Discovery  

---

## 1. BASELINE AUTOMATED SUITE + INDEPENDENT AUDIT COVERAGE

- **Existing Vitest Suites Executed (Isolated):**
  - `tests/member-portal-e2e.test.ts`: **9/9 PASS** (`1589 ms`)
  - `tests/service-applications-and-comakers.test.ts`: **3/3 PASS** (`236 ms`)
  - `tests/dormitel-booking.test.ts`: **5/5 PASS** (`134 ms`)
  - `tests/priority2-dormitel-ops.test.ts`: **2/2 PASS** (`200 ms`)
  - `tests/priority3-estimator-and-cms-media.test.ts`: **4/4 PASS** (`110 ms`)
  - `tests/web-content-manager.test.ts`: **3/3 PASS** (`80 ms`)
  - `tests/seo-aeo-geo.test.ts`: **4/4 PASS** (`83 ms`)
- **Independent Stage B Audit Scripts:** `/tmp/qpstempc-qa-stage-b/audit-b2-persistence-integrity.ts` and `/tmp/qpstempc-qa-stage-b/audit-b3-portal-and-mcc.ts`.

---

## 2. MEMBER PORTAL & PUBLIC SUBSYSTEM EXECUTION MATRIX

| Test ID | Feature Area | Scenario Tested | Expected Behavior | Actual Runtime Result | Status | Related Defect |
|---|---|---|---|---|---|---|
| `TC-PORTAL-001` | Registration & OTP | Register member, verify 6-digit OTP (`channel: 'mobile'`), replay OTP, duplicate mobile | Register `201`, verify `200`, replay rejected, duplicate mobile rejected | `reg=201`, `ver=200`, `replay=400`, `dupMobile=409` | **PASS** | — |
| `TC-PORTAL-002` | Verification & Profile | Submit membership verification, staff approve, member `PATCH /profile`, verify post-restart | Verified status + profile updates persist across DB close/reopen | `verify=200`, `patch=200`, post-restart `branchOrOffice="Tayabas Extension"` | **PASS** | — |
| `TC-SVC-001` | Public Membership Application | Multipart apply, wrong last-4 tracker vs valid last-4 tracker, post-restart lookup | `201` create, `404` on wrong verification (anti-enumeration), `200` on valid verification pre & post-restart | `create=201`, `bad=404`, `good=200`, `postRestart=200` | **PASS** | — |
| `TC-SVC-002` | Member Loan, Withdrawal, Sukli & Co-Maker Workflow | Self-co-maker blocked, 2 verified co-makers consent accept/decline, replacement & payout dispatch | Verified end-to-end | Covered and **3/3 PASS** in `tests/service-applications-and-comakers.test.ts` (236 ms); self-co-maker independently re-confirmed `HTTP 400` in B3 | **PASS** | — |
| `TC-DORM-001` | Dormitel Public Booking & Slip Privacy | Public booking create, track lookup, post-restart durability, internal notes hidden from public slip | `201` create, `200` track post-restart, zero `internalNotes` leakage | `create=201`, `trackPostRestart=200`; internal note privacy verified in `tests/priority2-dormitel-ops.test.ts` (2/2 PASS) | **PASS** | — |
| `TC-DORM-002a` | Dormitel Multi-Night Peak Occupancy | 2-unit room with Booking A (`Jun 1–3`) + Booking B (`Jun 3–5`); Guest C books `Jun 1–5` (1 unit) | Accept (`HTTP 201`) because 1 unit is free every night | **Falsely rejected with `HTTP 409 Conflict`** while staff calendar reports `1` unit free every night | **FAIL** | **`QA-B-001`** |
| `TC-DORM-002b` | Dormitel Concurrent Last-Room Race | Simultaneous `POST /api/dormitel/bookings` for final room unit | Exactly 1 `201` and 1 `409` | `[201, 409]` — atomic anti-overbooking verified | **PASS** | — |
| `TC-DORM-003` | Dormitel Lifecycle State Transitions | Staff `PATCH /staff/bookings/:id` `pending -> checked_out -> confirmed` | Block illegal status jumps | Allowed `pending -> checked_out` (`200`) and `checked_out -> confirmed` (`200`) | **FAIL** | **`QA-B-007`** |
| `TC-CMS-001` | Web Content Manager Live Edits & Announcements | Publish announcement, verify `/api/portal/public/overview` pre- and post-restart; edit/reset homepage | Live updates persist cleanly across restart | Announcement persisted (`201`, present post-restart); `tests/web-content-manager.test.ts` 3/3 PASS | **PASS** | — |
| `TC-CMS-002` | CMS Media Library Upload, Serve & Hard Delete | Upload valid PNG, serve publicly, restart durability, delete removes physical disk file | `201` upload, `200` serve post-restart, `0` files left on disk after delete | `upload=201`, `postRestartServe=200`, `cms-media` dir files `1 -> 0` on delete | **PASS** | — |
| `TC-CMS-003` | Public Loan Estimator Discovery Consistency | Compare `/sitemap.xml` / `/robots.txt` against HTTP `X-Robots-Tag` on `/portal/loan-estimator` vs `/portal/help` | Public discoverable page must not emit `noindex, nofollow` | `/sitemap.xml` includes `/portal/loan-estimator`, **but** `GET /portal/loan-estimator` emits **`X-Robots-Tag: noindex, nofollow`** (whereas `/portal/help` omits `noindex`) | **FAIL** | **`QA-B-004`** |

---

## 3. CONFIRMED PORTAL, DORMITEL & CMS DEFECTS

### `QA-B-001` — Dormitel False Overbooking on Multi-Night Consecutive Stays (High — Confirmed Defect)
- **Source:** `src/server/routes/dormitel.ts:130-155`
- **Summary:** `getReservedUnitsForRange` sums all bookings overlapping any day of `[checkIn, checkOut)` instead of taking the maximum nightly occupancy across the requested dates. Two back-to-back 1-unit stays (`2027-06-01..03` and `2027-06-03..05`) on a 2-unit room falsely consume both units (`1 + 1 = 2`), blocking a valid `2027-06-01..05` booking with `HTTP 409` despite `GET /api/dormitel/staff/calendar` showing `1` available room every single night.

### `QA-B-004` — `/portal/loan-estimator` Emits Contradictory `X-Robots-Tag: noindex, nofollow` Header (Medium — Confirmed Defect)
- **Source:** `src/server/app.ts:65-83` (`isPublicDiscoverable` route whitelist)
- **Reproduction Evidence:**
  1. `GET /sitemap.xml` → contains `/portal/loan-estimator` (`inSitemap = true`).
  2. `GET /portal/help` → `X-Robots-Tag` header absent (indexable).
  3. `GET /portal/loan-estimator` → returns header **`X-Robots-Tag: noindex, nofollow`**.
- **Impact:** Search engines and AI/answer-engine crawlers receive contradictory directives (`sitemap.xml` and `robots.txt` invite indexing while the HTTP response header explicitly forbids indexing), preventing the public Loan Amortization Estimator from appearing in search results.

### `QA-B-007` — Dormitel Staff Booking Status Updates Lack Lifecycle State-Machine Validation (Medium — Confirmed Defect)
- **Source:** `src/server/routes/dormitel.ts` (`PATCH /staff/bookings/:id`)
- **Summary:** Permits direct `pending -> checked_out` and `checked_out -> confirmed` transitions (`HTTP 200`), risking corrupted check-in/out audit trails.

---

## 4. OPERATIONAL / PRODUCT OBSERVATION (NON-DEFECT GAP NOTE)
- **Dormitel Room Catalog Creation Endpoint:** `dormitel.ts` exposes `PATCH /api/dormitel/staff/rooms/:id` for editing the 4 seeded rooms (`Standard Solo`, `Twin-Sharing`, `Family Suite`, `Seminar Dorm`), but has **no `POST /api/dormitel/staff/rooms`** endpoint to add new room types (e.g., aligning with QPSTEMPC's official 5-room-type rate card). Logged as a functional completeness observation for product planning.
- **Browser UI Rendering Verification:** Headless browser E2E rendering & responsive layout verification is scheduled for Stage D (Phase 17) — not executed in Stage B API/engine tests.
