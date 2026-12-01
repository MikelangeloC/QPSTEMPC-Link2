# QPSTEMPC LINK — STAGE D: USABILITY, COMPATIBILITY & PUBLIC LOAN CALCULATOR UX AUDIT REPORT

**Audit Stage:** Stage D — Operational Readiness Audit (Phase 17: Browser, Device & Usability + Section 4 Public Loan Calculator UX Audit)  
**Canonical Baseline Commit:** `920c118c06c3b51566e9602b92cc2ad147f32303` (`main`)  
**Source Tree SHA-256:** `ac4278f7d5cff69af01552ebdee9a91f6f505b265b7fbede805839e5ab6dbcbf`  
**Audit Mode:** Strictly Read-Only (No UI or Backend Code Modified)  
**Test Cases Covered:** `TC-UX-001`, `TC-UX-002`, `TC-UX-003`, plus all **8 Mandatory Public Loan Calculator UX Audit Tests**  
**Execution Evidence:** `/tmp/qpstempc-qa-stage-d/evidence-d4-ux-calc.json`  
**Date:** 2026-11-28

---

## 1. EXECUTIVE SUMMARY

| Test ID / Audit Area | Verdict | Summary of Findings |
|---|---|---|
| `TC-UX-001` (Responsive Layout & Public UX Compliance) | **FAIL** | Responsive Tailwind grid/breakpoint coverage (`44` files) and `overflow-x-auto` tables (`41`) are broadly present, **but** `/portal/loan-estimator` fails the simplified public UX requirement (`QA-D-002` — 7 inputs, internal deductions/notes, 25 products incl. `Special Benefit Loan`). |
| `TC-UX-002` (Accessibility, ARIA, Modals, States) | **FAIL** | **PASS** on zero `window.alert/confirm/prompt`, zero `<img alt>` misses, 215 ARIA attributes, 87 empty / 94 loading / 163 error states; **FAIL** (`QA-D-009`) due to **450 `<label>` elements lacking `htmlFor`** (`88.8%` unbound) and **9 clickable non-semantic `<div onClick>` controls**. |
| `TC-UX-003` (Physical Desktop & Mobile Compatibility) | **BLOCKED** | No physical Chrome, Edge, Firefox, iOS Safari, or Android Chrome devices/browsers exist in this headless Linux sandbox. A complete manual pre-pilot execution script is provided in Section 4 below. |
| **Section 4: Public Loan Calculator UX Audit (8 Tests)** | **6 FAIL / 1 PASS / 1 POLICY-DOC** | Current `/portal/loan-estimator` & `/api/portal/public/loan-config` do **not** satisfy the simplified 2-slider public visitor experience (`QA-D-002`, expanding `QA-B-018`). Backend authorization cannot be bypassed (`PASS`). |

---

## 2. NEW UX REQUIREMENT AUDIT: SIMPLIFIED PUBLIC LOAN CALCULATOR (8 REQUIRED TESTS)

### 2.1 Requirement Benchmark
Unauthenticated visitors must receive a **simplified, privacy-safe, non-internal loan estimator** containing:
- **ONLY 2 sliders** (Loan Amount + Repayment Term).
- **NO** age, monthly net take-home pay, existing share capital, existing loan payoff, or employment inputs.
- **NO** itemized deductions, internal fee formulas, or internal staff `product.notes`.
- **NO** `Special Benefit Loan` or restricted benefit products exposed publicly.
- Clear illustrative disclosure + sign-in / register conversion CTA.
- Clean separation between unauthenticated public estimator and authenticated member calculator, with unbypassable backend authorization.

### 2.2 Test-by-Test Runtime & Source Results

| # | Required Public Calculator Test | Status | Measured Runtime / Source Evidence | Defect / Reference |
|---|---|---|---|---|
| **1** | **Public Access & Input Simplicity (2 Sliders Only)** | **FAIL** | `PortalLoanEstimatorPage.tsx` renders **7 interactive input controls** (`1` `<select>` product dropdown, `5` `<input type="number">` inputs, `1` `<input type="range">` slider for amount, and `1` button-pill group for term — **NOT a term slider**). Unauthenticated visitors are prompted for **Monthly Net Take-Home Pay (`est-netpay`)**, **Borrower Age (`est-age`)**, **Existing Share Capital (`est-sc`)**, and **Existing Loan Payoff (`est-payoff`)** (lines `420-488`). | **`QA-D-002`** |
| **2** | **No Sensitive / Internal Data Exposure** | **FAIL** | `GET /api/portal/public/loan-config` (`portalPublicAndAuth.ts:282-323`) returns full `generalRules`, service/filing/share-capital fee structures, and raw internal `product.notes` strings (e.g., `"6% service fee; ₱500 processing fee; filing fee ₱50 ≤ ₱50k / ₱100 > ₱50k; 0.6% insurance; ₱200 monthly surcharge; ₱500 allowance; offset min ₱35,000, max age 55"`). The UI renders `"Itemized Upfront Deductions"` (lines `760-779`), `"Total Release Deductions"` (lines `714-719`), `selectedProduct.notes` (lines `337-341`), DepEd ₱5,000 NTHP floor check (lines `734-749`), and CSV schedule downloads (line `598`) to guests. | **`QA-D-002`**, **`QA-B-018`** |
| **3** | **Product Restriction (No `Special Benefit Loan` or Restricted Benefit Products)** | **FAIL** | `GET /api/portal/public/loan-config` returns **all 25 active cooperative products** to unauthenticated visitors, explicitly exposing **`Special Benefit Loan`** (`LEGACY-SPECIAL-BENEFITS`, `NoAmortization`), **`Savings Deposit`** (`NoAmortization`), **`Emergency Loan`**, **`Hardship Loan`**, **`Chalk Allowance Loan`**, **`Cash Gift Loan`**, **`Clothing Loan`**, **`SRI Loan`**, **`PBB Loan`**, **`PEI Loan`**, and all 5 Bonus loans. | **`QA-D-002`** |
| **4** | **Calculation Accuracy (Independent Mathematical Oracle)** | **FAIL** *(Compound Impact)* | Tested 12 scenarios (`₱20k, ₱50k, ₱100k, ₱300k` × `12, 24, 36m`) on default `Regular Loan - APDS` (`7.50% / 9.00% / 9.66%` diminishing). Core PMT math matches standard formula $PMT = \frac{Pr}{1-(1+r)^{-n}}$ within `≤₱0.005`, **but** displayed `Est. Monthly Payment` is **`+₱200.00/mo` higher** on 12/12 scenarios due to hardcoded unvalidated `monthlyPaymentSurcharge` (`QA-B-002C`/`QA-B-C1`) — e.g., ₱100k/24m shows `₱4,768.47` vs pure PMT `₱4,568.47` — and `Est. Net Proceeds` (`₱90,700`) subtracts 4 deductions including OTC Filing Fee (`₱100`) & OTC MRI (`₱1,200`) (`QA-B-002A`). | **`QA-B-002A`**, **`QA-B-002C`** |
| **5** | **Clear Illustrative Disclosure & Conversion CTA** | **FAIL** | Unauthenticated view includes `"Member Sign In to Apply"` (`/portal/login`) and `"Not a Member Yet? Apply for Membership"` (`/portal/apply-membership`), **but** does **not** render QPSTEMPC's approved disclosure wording (`"Please note that applicable loan charges and fees will be applied. Your final loan proceeds and repayment terms will be determined upon actual loan assessment and approval."`) — instead showing a generic planning note mentioning `"insurance, and DepEd APDS verification"` (lines `821-826`) — and omits a direct member registration (`/portal/register`) CTA. | **`QA-D-002`**, **`QA-B-018`** |
| **6** | **Unauthenticated vs Authenticated Separation** | **FAIL** | `src/App.tsx` maps `/portal/loan-estimator` to a single shared component (`PortalLoanEstimatorPage.tsx`) for both guests and logged-in members. Authentication changes **only** the top-right helper link and bottom CTA button; personal inputs, itemized deductions, internal notes, and all 25 products are rendered identically to unauthenticated visitors. | **`QA-D-002`** |
| **7** | **Backend Authorization Cannot Be Bypassed** | **PASS** | Unauthenticated live HTTP probes against `/api/loans/config` (`GET`, `PUT`), `/api/loans/assessments` (`GET`, `POST`), `/api/applications/me/loan` (`POST`), `/api/applications/me/withdrawal` (`POST`), and `/api/portal/me/dashboard` (`GET`) all returned **`HTTP 401 Unauthorized`** (7/7 blocked). | None |
| **8** | **Unresolved Business Requirements (Not Invented)** | **DOCUMENTED** | See Section 2.3 below — formal management/product-owner decisions are required before implementing the 2-slider public calculator. | Policy Decisions Required |

### 2.3 Unresolved Business Requirements for Future Public Calculator Redesign *(Do Not Invent)*
Before any engineering team implements the simplified 2-slider public loan calculator, QPSTEMPC management and the Credit Committee must explicitly define and sign off on:
1. **Default Public Reference Rate Schedule:** Currently **25 active products** span diminishing balance (`7.50%–9.66%` APDS), flat-rate regular/special/asset loans, lump-sum bonus/allowance loans, and `NoAmortization` facilities. With the product dropdown removed for unauthenticated visitors, which **single illustrative interest-rate schedule** (or rate range) should drive the 2-slider public estimator?
2. **Public Slider Bounds & Steps:** Exact approved `min`, `max`, and `step` values for the **Loan Amount slider** (e.g., ₱5,000–₱300,000 vs ₱5,000–₱1,000,000) and **Repayment Term slider** (e.g., 6–60 months vs 12–84 months, and allowed increments).
3. **`₱200/mo` Surcharge Inclusion (`QA-B-C1`):** Confirm whether the public illustrative monthly payment should exclude or include any surcharge.
4. **Public Proceeds Figure Display (`QA-B-C5`):** Confirm whether the public estimator should display **only** Estimated Monthly Payment + Estimated Total Interest + Approved Disclosure (without showing an Estimated Net Proceeds figure), OR display an indicative proceeds figure alongside the required disclosure without itemizing individual fees.
5. **Authenticated Member Calculator Scope:** Confirm which subset of the 25 active products (excluding `Special Benefit Loan` or restricted benefit products if member-eligibility-gated) should be exposed to authenticated `registered` vs `verified_member` portal accounts.

---

## 3. STATIC UI, RESPONSIVE & ACCESSIBILITY AUDIT (`TC-UX-001` & `TC-UX-002`)

Scanned all **107 TypeScript/TSX source files** under `src/` (`evidence-d4-ux-calc.json`):

| Check | Measured Count | Assessment |
|---|---:|---|
| `window.alert()` calls | **0** | **PASS** — Zero browser-blocking alert dialogs. |
| `window.confirm()` calls | **0** | **PASS** — Zero browser-blocking confirm dialogs. |
| `window.prompt()` calls | **0** | **PASS** — Zero browser-blocking prompt dialogs. |
| `<img>` tags missing `alt` attribute | **0** | **PASS** — All images have `alt` attributes. |
| Files with responsive Tailwind breakpoints (`sm:/md:/lg:/xl:`) | **44** | **PASS** — Responsive layout utilities applied across shells & pages. |
| Tables wrapped in `overflow-x-auto` | **41** | **PASS** — Horizontal scroll wrappers prevent table clipping on narrow viewports. |
| ARIA attributes (`aria-*`) | **215** | **PASS (Partial)** — Good baseline across shells and dialogs (`8` `role="dialog"` modals). |
| Empty / Loading / Error UI state usages | `87` / `94` / `163` | **PASS** — Consistent `EmptyState`, `LoadingRows`/spinners, and error banners. |
| **`<label>` elements WITHOUT `htmlFor`** | **450** *(vs `57` with `htmlFor`)* | **FAIL (`QA-D-009`)** — `88.8%` of `<label>` elements lack programmatic `htmlFor`/`id` association (WCAG 2.1 AA 1.3.1 & 3.3.2 failure). |
| **Clickable non-semantic `<div onClick=...>` elements** | **9** | **FAIL (`QA-D-009`)** — Interactive `<div>` handlers impede keyboard-only (`Tab`/`Enter`/`Space`) navigation (WCAG 2.1 AA 2.1.1). |

---

## 4. `TC-UX-003` — PHYSICAL DEVICE & CROSS-BROWSER COMPATIBILITY (`BLOCKED`)

- **Verdict:** **`BLOCKED`** — This automated Linux audit container has no installed desktop browsers (Chrome, Edge, Firefox) and no physical iOS or Android hardware. Visual rendering, touch-gesture smoothness, mobile Safari sticky-viewport behavior, and print-slip formatting could not be verified on physical devices.
- **Mandatory Manual Pre-Pilot Verification Script (Required Before Pilot Sign-Off):**

| # | Device / Browser Matrix | Viewports & Flows to Execute Manually | Pass Criteria |
|---|---|---|---|
| 1 | **Windows 11 — Google Chrome (Latest)** | Staff Login + MFA → MCC Live Inbox (WebSocket) → Staff Loan Calculator + Print/PDF → Reports CSV/XLSX Download | Zero layout overlap at `1440×900` & `1280×720`; clean print pagination; live WS message arrival `<1s`. |
| 2 | **Windows 11 — Microsoft Edge (Latest)** | Staff Approvals, Dormitel Staff Desk (Check-in/Check-out), Department Workspace Tables, CMS Media Upload | All tables scroll smoothly inside `overflow-x-auto`; modals trap Escape/focus cleanly; zero console errors. |
| 3 | **Desktop — Mozilla Firefox (Latest)** | Public Homepage, Simplified Public Loan Calculator (post-redesign), Dormitel Room Search & Booking, Membership Tracker | Range sliders drag smoothly; date pickers format `YYYY-MM-DD` cleanly; printable reservation slip aligns on A4. |
| 4 | **iOS Safari (Physical iPhone 375–390px)** | Member Portal Login/Register, OTP entry, Loan Calculator sliders, Member Inbox + Photo Upload from Camera Roll, Dormitel Booking | Touch targets `>=44px`; zero horizontal body overflow; fixed bottom navigation does not obscure form submit buttons when iOS keyboard opens. |
| 5 | **Android Chrome (Physical Android 360–412px)** | Member Portal Dashboard, Savings Withdrawal & Co-Maker Approval, Offline Banner (Airplane Mode toggle + reconnect), Document Viewer | Offline queue indicator displays clearly; file picker attaches PDF/JPEG cleanly; text contrast passes daylight legibility. |
