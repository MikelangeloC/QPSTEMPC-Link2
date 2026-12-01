# QPSTEMPC LINK — PUBLIC LOAN ESTIMATOR SIMPLIFICATION IMPLEMENTATION REPORT

**Document ID:** `QA-36`  
**Date:** 2026-11-29  
**Workstream:** Targeted Public Loan Estimator Revision (`WP-1`–`WP-5`)  
**Scope:** Strictly limited to two authorized Public Loan Estimator changes:
1. Removal of the **Personal Pay & Share Capital Context** section, its inputs, displayed information, and calculation dependencies.
2. Removal of **non-signed-up-user deductions** from the Public Loan Estimator calculation and display.

**Database Schema Baseline:** SQLite **`v23`** (`src/server/db/migrations.ts` **UNTOUCHED**; zero schema or migration changes)  
**Staff-Side Internal Loan Calculator Status:** **100% UNCHANGED** (`src/lib/loanCalculatorEngine.ts`, `src/pages/internal/LoanCalculatorPage.tsx`, and `src/server/routes/loans.ts` verified byte-identical)  
**Production Deployment Authorization:** **NOT AUTHORIZED**  

---

## 1. WP-1 SOURCE INSPECTION FINDINGS

Before editing any code, the following source files, routes, and tests were inspected:
- `src/pages/portal/PortalLoanEstimatorPage.tsx`
- `src/lib/loanCalculatorEngine.ts`
- `src/lib/loanAssessmentExports.ts`
- `src/server/routes/portalPublicAndAuth.ts` (`GET /api/portal/public/loan-config`)
- `tests/priority3-estimator-and-cms-media.test.ts`, `tests/wave1-online-services-deferral.test.ts`
- `docs/QA/12_APDS_COMPLIANCE_REVALIDATION.md`, `docs/QA/19_USABILITY_AND_COMPATIBILITY_REPORT.md`

### Exact Dependencies Identified Prior to Modification
1. **Personal Pay & Share Capital Context (`PortalLoanEstimatorPage.tsx` lines 64–67, 110–195, 419–488):**
   - Maintained 4 React state fields with hardcoded hidden defaults (`monthlyNetPayInput = '24000'`, `borrowerAgeInput = '35'`, `existingShareCapitalInput = '20000'`, `existingPayoffInput = '0'`).
   - Passed these values into `getEligibleTerms(...)`, `getProductRateForTerm(...)` (triggering DP share-capital rate tiering), `calculateLoanAssessment(...)`, and `generateTermComparison(...)`.
   - Rendered derived personal-context UI elements: `"Net Pay Left"` column in Term Comparison, `"Est. Net Pay After Deduction (Floor: ₱5,000.00)"`, `"Indicative Max Loanable Capacity"`, `"Existing Loan Payoff"`, and raw internal `selectedProduct.notes` referencing `"₱5,000 GAA NTHP floor"`, `"offset min ₱35,000, max age 55"`, and `"existing share capital"`.
2. **Non-Signed-Up-User Deductions (`loanCalculatorEngine.ts` lines 1207–1262 & `PortalLoanEstimatorPage.tsx` lines 760–779):**
   - In the shared staff engine, when `existingShareCapital <= 0` (non-signed-up visitor / new member without existing share capital), `computeLoanDeductions()` automatically deducted **`Initial Share Capital Retention (New Member)`** (`max(2% of gross, ₱3,800 minimum)`), reducing estimated proceeds on a ₱50,000 APDS loan from `₱47,000` to `₱43,200` and on a ₱100,000 APDS loan from `₱94,000` to `₱90,200`.
   - Even with the old hidden default `existingShareCapital = 20000`, `RegularLoan` products deducted `Share Capital Build-Up (2.00%)` (₱2,000 on ₱100k) or `Share Capital Shortfall to ₱50,000` (`₱30,000` on ₱600k loans).
   - Additionally, `PortalLoanEstimatorPage.tsx` rendered an `"Itemized Upfront Deductions"` box listing `Initial Share Capital Retention (New Member)` / `Share Capital Build-Up` alongside separately paid OTC Filing Fee and MRI lines, and displayed non-standard disclosure copy instead of QPSTEMPC's approved disclosure.
3. **Why UI-Only Removal Would Have Failed:**
   - Simply removing the 4 UI inputs while still calling `calculateLoanAssessment()` directly with `0` defaults would have caused `monthlyNetPay = 0` to trigger a blocking `APDS_NTHP_INPUT_LOW` (`decisionStatus: 'ineligible'`) error on every APDS loan AND would have caused `existingShareCapital = 0` to silently inject the `₱3,800` / `2%` `Initial Share Capital Retention (New Member)` deduction.

---

## 2. WP-2 IMPLEMENTATION ARCHITECTURE (STRICT ISOLATION FROM STAFF ENGINE)

To guarantee **zero modification** to staff-side loan calculations, all public estimation logic was cleanly isolated in a new dedicated module:

### 2.1 Isolated Public Estimator Module (`src/lib/publicLoanEstimator.ts`)
- **`PublicLoanEstimateInputs`**: Accepts strictly `{ productId, grossAmount, termMonths, startDate? }`. Personal Pay, Borrower Age, Existing Share Capital, and Existing Loan Payoff are structurally excluded at compile time and ignored even if injected at runtime.
- **`calculatePublicLoanEstimate()`**:
  - Uses canonical rate and repayment formulas (`getProductRateForTerm` without share-capital tiering, `getEligibleTerms` with `borrowerAge: null`, `calculateLoanAssessment` with sanitized context-free inputs).
  - Filters `applicableCharges` strictly to standard proceeds-deducted product charges (`d.category === 'release' && d.key !== 'share_capital' && d.amount > 0`), preserving the established **6.00% service fee** (and standard product processing/advance-interest charges where configured) while completely removing:
    - `Initial Share Capital Retention (New Member)` (`share_capital`, non-signed-up user deduction)
    - `Share Capital Shortfall to ₱50,000` and `Share Capital Build-Up / Retention` (`share_capital`)
    - `Existing Loan Payoff` (`outstanding`)
    - Separately paid OTC items (`filing_fee`, `insurance`)
  - Does **not** introduce any invented or substitute charges.
  - Recalculates `estimatedNetProceeds = roundCurrency(grossAmount - totalApplicableCharges)`.
  - Preserves product eligibility limits and ceilings (`DEPED_RATE_CEILING`, `DEPED_FEE_CEILING`, `GROSS_BELOW_PRODUCT_MIN`, `GROSS_ABOVE_PRODUCT_MAX`, `GROSS_ABOVE_GLOBAL_MAX`, `NET_PROCEEDS_BELOW_MIN`, and the `≥ ₱100,000` threshold for 72–84 month Regular Loan terms).
- **`generatePublicTermComparison()`**: Computes multi-term comparisons strictly from product schedules without net-pay columns or NTHP status flags.
- **`generatePublicRepaymentSchedule()`**: Generates full amortization schedules via the canonical `generateRepaymentSchedule()` helper using sanitized public inputs.
- **`formatPublicProductSummary()`**: Renders a clean product summary (`Category · Calculation Method · Ceiling`) instead of raw internal `product.notes`.
- **`PUBLIC_LOAN_ESTIMATOR_DISCLOSURE`**: Exports the exact verbatim approved disclosure wording:
  > `Please note that applicable loan charges and fees will be applied. Your final loan proceeds and repayment terms will be determined upon actual loan assessment and approval.`

### 2.2 Public Estimator Page Revision (`src/pages/portal/PortalLoanEstimatorPage.tsx`)
- Completely removed Section 2 (**Personal Pay & Share Capital Context**), its 4 state variables (`monthlyNetPayInput`, `borrowerAgeInput`, `existingShareCapitalInput`, `existingPayoffInput`), its parsers, and its explanatory copy.
- Removed `"Net Pay Left"` from the Term Comparison table, removed `"Est. Net Pay After Deduction"`, `"Indicative Max Loanable Capacity"`, `"Existing Loan Payoff"`, `"Itemized Upfront Deductions"`, and raw `selectedProduct.notes`.
- Wired all calculations, term comparisons, and schedule CSV exports to `src/lib/publicLoanEstimator.ts`.
- Updated the disclosure footer to display `PUBLIC_LOAN_ESTIMATOR_DISCLOSURE` verbatim.
- Preserved Member Online Services deferral handoff (`/portal/services?action=loan&...`, safely locked by `resolvePortalServicesInitialModal`), member login/verify/membership CTAs, and all responsive layout styling.

---

## 3. BEFORE-AND-AFTER SYNTHETIC CALCULATION EXAMPLES

All values computed via live execution against `createDefaultLoanProductConfiguration()` (`startDate = 2026-11-29`):

| Product & Scenario (Synthetic) | Rate p.a. | Est. Monthly Payment *(Unchanged)* | Total Scheduled Interest *(Unchanged)* | Before — Non-Signed-Up (`SC=₱0`) Deductions / Proceeds | Before — Old Hidden Default (`SC=₱20k`) Deductions / Proceeds | **After — Revised Public Estimator Charges / Est. Proceeds** |
|---|---:|---:|---:|---|---|---|
| **Regular Loan - APDS** `₱50,000` / `12m` | `7.500%` | `₱4,337.87` | `₱2,054.44` | `₱6,800` (`6% SF + ₱3,800 New Member SC`) / **`₱43,200`** | `₱4,000` (`6% SF + 2% SC`) / **`₱46,000`** | **`₱3,000`** (`6% SF only`) / **`₱47,000.00`** |
| **Regular Loan - APDS** `₱100,000` / `24m` | `9.000%` | `₱4,568.47` | `₱9,643.28` | `₱9,800` (`6% SF + ₱3,800 New Member SC`) / **`₱90,200`** | `₱8,000` (`6% SF + 2% SC`) / **`₱92,000`** | **`₱6,000`** (`6% SF only`) / **`₱94,000.00`** |
| **Regular Loan - APDS** `₱200,000` / `60m` | `9.660%` | `₱4,216.03` | `₱52,961.80` | `₱16,000` (`6% SF + 2% New Member SC`) / **`₱184,000`** | `₱16,000` (`6% SF + 2% SC`) / **`₱184,000`** | **`₱12,000`** (`6% SF only`) / **`₱188,000.00`** |
| **Regular Loan - APDS** `₱600,000` / `60m` | `9.660%` | `₱12,648.08` | `₱158,884.80` | `₱48,000` (`6% SF + 2% New Member SC`) / **`₱552,000`** | `₱66,000` (`6% SF + ₱30,000 SC Shortfall`) / **`₱534,000`** | **`₱36,000`** (`6% SF only`) / **`₱564,000.00`** |
| **Regular Loan - VSATM** `₱100,000` / `24m` | `12.000%` | `₱5,366.67` | `₱24,000.00` | `₱10,300` (`6% SF + ₱500 Proc + ₱3,800 SC`) / **`₱89,700`** | `₱8,500` (`6% SF + ₱500 Proc + ₱2,000 SC`) / **`₱91,500`** | **`₱6,500`** (`6% SF + ₱500 Proc`) / **`₱93,500.00`** |
| **Share Capital Loan** `₱50,000` / `12m` | `8.000%` | `₱4,500.00` | `₱4,000.00` | `₱7,300` (`6% SF + ₱500 Proc + ₱3,800 SC`) / **`₱42,700`** | `₱3,500` (`6% SF + ₱500 Proc`) / **`₱46,500`** | **`₱3,500`** (`6% SF + ₱500 Proc`) / **`₱46,500.00`** |

---

## 4. FILE-LEVEL CHANGE MANIFEST & PROTECTED FILE VERIFICATION

### 4.1 Files Created / Modified

| File Path | Action | Pre-Edit SHA-256 | Post-Edit SHA-256 |
|---|---|---|---|
| `src/lib/publicLoanEstimator.ts` | **Created** | *(New file)* | `6aabb8ce0550954bd9e7842d819cd024036d23b4cb9b718e0e805c83f387b7e9` |
| `src/pages/portal/PortalLoanEstimatorPage.tsx` | **Modified** | `3dfab675ebcda6cdc1a576c0f35f257646cced4094383c06740ed0316665d22d` | `80022fbe5fbaaff4e6c20897134c9da1a337ece40abafb8559334cfbf5daa8b0` |
| `tests/public-loan-estimator-context-removal.test.ts` | **Created** | *(New file)* | `ea0d13033a6b3280ce76acdcfea5ee03e418f22c1013e1f8aae459b392fdbab9` |
| `tests/wave1-online-services-deferral.test.ts` | **Modified** | `cd3c9ac6e993125fff40c5d59ba7d87c490239a03e258ce8bde89a9f9a9e25b2` | `9fe2ae8b6abf8c1f2ae297181f3241960a4c2e19459eb66020f316614837a3b4` *(replaced stale pre-revision hash check on `PortalLoanEstimatorPage.tsx` with deferral deep-link safety check)* |

### 4.2 Strictly Protected Files Verified Byte-Identical

| Protected File | SHA-256 (Pre = Post) | Status |
|---|---|---|
| `src/lib/loanCalculatorEngine.ts` | `4073305f11850a52b2132ed73a8f6fd5d3101e6d6a63a4445adf68ca32a86877` | **UNTOUCHED** |
| `src/pages/internal/LoanCalculatorPage.tsx` | `aa4e95e3b86c03ca21d3d7a3acd26496cba6400e1b98d3d64b6212c7467ed7d6` | **UNTOUCHED** |
| `src/server/routes/loans.ts` | `1bf01488a2758fda1641698216d338aca1f2838099b81e2278c21eadea7c7ea4` | **UNTOUCHED** |
| `src/server/routes/portalPublicAndAuth.ts` | `da614893cb7320b0bae1f791f05f3aa3d2ae514b869bfd326bed17b4c9091a18` | **UNTOUCHED** |
| `src/lib/onlineServicesStatus.ts` | `bc6cb4b6b9f6b3fff3ec8f7fca9319b5b623b03f69f41407bc9d77c265cda449` | **UNTOUCHED** |
| `src/server/routes/serviceApplications.ts` | `c5ae2490eb2ba363a5b3dadc9257224f2c4bbc389a0bae4a27fe345d1e35732a` | **UNTOUCHED** |
| `src/server/db/migrations.ts` | `67f36a5831df95ddcc085e379b19781bacb33f102e450dc6f327a91b3aa60ce8` | **UNTOUCHED (Schema strictly `v23`)** |

**Source Tree Fingerprint (`src/`):**
- **Pre-Edit (`116` files):** `45f3b30aca487f12a7a6970377a0203e40c36986de391e9d10c4568e2a981d64`
- **Post-Edit (`117` files):** `c0bb3d4b95b69790069eae950aca74fedcdc9106bde7cd4f1c9d38201caeff71`

---

## 5. REVERSIBILITY & GOVERNANCE BOUNDARY

- The change is completely isolated to `src/lib/publicLoanEstimator.ts` and `src/pages/portal/PortalLoanEstimatorPage.tsx` without altering any database schema, migration, backend route, or staff-side calculation module.
- Remaining Wave 2 Public Loan Calculator items (`QA-D-002` — e.g., potential 2-slider public simplification, product-subset restriction such as `Special Benefit Loan`, and separate guest vs. member views) remain formally **`PENDING APPROVAL`** under Management Gate **`G-GOV-03`**.
- **Production Deployment Authorization:** **REMAINS NOT AUTHORIZED.**
