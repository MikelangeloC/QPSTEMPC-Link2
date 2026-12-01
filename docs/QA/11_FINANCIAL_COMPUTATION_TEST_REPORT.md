# QPSTEMPC LINK — PHASE 9: FINANCIAL COMPUTATION & MATHEMATICAL ORACLE TEST REPORT

**Audit Stage:** Stage B — Core Quality Execution  
**Audit Date:** 2026-11-28  
**Engine Under Audit:** `src/lib/loanCalculatorEngine.ts`, `src/server/routes/loans.ts`, `src/server/services/remittanceParser.ts`  
**Methodology:** Independent mathematical oracles written from scratch in `/tmp/qpstempc-qa-stage-b/audit-b1-financial-oracle.ts` against documented QPSTEMPC cooperative schedules and DepEd Order No. 020, s. 2026 / GAA ₱5,000.00 Net Take-Home Pay (NTHP) statutory ceilings. **Zero reliance on the application's own calculation outputs as reference truth.**

---

## 1. EXECUTION SUMMARY & COVERAGE

- **Baseline Vitest Suite:** `tests/loan-calculator.test.ts` (**13/13 PASS**, `780 ms`) + `tests/priority3-estimator-and-cms-media.test.ts` (**4/4 PASS**, `110 ms`).
- **Independent Mathematical Oracle Suite (`audit-b1-financial-oracle.ts`):**
  - **Loan Products Audited:** All **25/25** default catalog products + 1 synthetic `Diminishing` product.
  - **Calculation Methods Audited:** All **6/6** methods (`ApdsDiminishing`, `Diminishing`, `FlatRate`, `LumpSum`, `Dp`, `NoAmortization`).
  - **Atomic Oracle Assertions Executed:** **113** (`111 PASS`, `2 FAIL` exposing confirmed defects, plus **7 additional confirmed/policy findings** surfaced via deep regulatory & boundary probes).

---

## 2. INDEPENDENT MATHEMATICAL ORACLE VERIFICATION BY METHOD

| Method | Oracle Formula Used | Products Verified | Base PMT / Principal Invariant | Schedule Zero-Out (`endingBalance === 0`) | Discrepancies / Findings |
|---|---|---|---|---|---|
| `ApdsDiminishing` | $M = \text{round}_2\!\left(\frac{P r (1+r)^n}{(1+r)^n - 1}\right)$, $r = R/1200$ + Newton-Raphson effective APR | `LEGACY-REGULAR-APDS` (12m–84m) | **PASS** (exact to ₱0.01) | **PASS** (`sumPrin === P`, `end = 0`) | **DEFECTS `QA-B-002`, `QA-B-003`, `QA-B-015`, `QA-B-016`** (see Section 3) |
| `Diminishing` | Standard textbook diminishing PMT (non-APDS) | Synthetic `QA-CUSTOM-DIMINISHING` (₱120k, 36m @ 10.5%) | **PASS** (exact to ₱0.01) | **PASS** | Same rounding reconciliation behavior as `ApdsDiminishing` |
| `FlatRate` | $M = \text{round}_2\!\left(\frac{P + P \cdot (R/100) \cdot (n/12)}{n}\right)$ | 11 default products (`VSATM`, `PDC`, `Share Capital`, `Emergency`, `Fast`, `Loyalty`, `Hardship`, `SRI`, `PBB`, `Housing`, `Car`, `Motorcycle`) | **PASS** (exact to ₱0.01) | **PASS** | Policy review items `QA-B-P1` (Car dual fee) & `QA-B-P2` (10m advance interest) |
| `Dp` | 2-tier rate switch (`<= SC` → 8.00%, `> SC` → 12.00%) + diminishing PMT | `LEGACY-REGULAR-DP` (tested at `₱50,000.00` vs `₱50,000.01` with `SC=₱50,000`) | **PASS** (tier switch & PMT exact) | **PASS** | **DEFECT `QA-B-015`** (`₱0.01` schedule-vs-summary delta) |
| `LumpSum` | Single-pay maturity ($P + I$ or upfront date-based $P \cdot R \cdot \text{days}/365$) | 9 default bonus/allowance products (`Extra`, `Extreme`, `Midyear`, `Year-End`, `Year-End+CashGift`, `Chalk`, `Cash Gift`, `Clothing`, `PEI`) | **PASS** (`monthly=0`, empty schedule) | N/A | Clean arithmetic invariants |
| `NoAmortization` | One-time interest $P \cdot (R/100) \cdot (n/12)$, `monthly=0` | `Savings Deposit`, `Special Benefit Loan` | **PASS** | N/A | Clean arithmetic invariants |

### Additional Policy & Boundary Oracles Verified **PASS**
- **Net Proceeds & Deduction Sum Invariants:** `netProceeds === round2(gross - totalDeductions)` and `SUM(deductions) === totalDeductions` verified **PASS** across all **25/25** products.
- **GAA ₱5,000.00 NTHP Boundary:** Exact remaining take-home pay `₱5,000.00` → passes (`eligible`/`review_required`); `₱4,999.99` → strictly blocked (`ineligible`, `APDS_NTHP_BREACH:block`).
- **Age-Based Term Limits (Regular Loans):** All 10 boundary ages (`17→0m`, `18→84m`, `53→84m`, `54→72m`, `55→60m`, `56→48m`, `57→36m`, `58→24m`, `59→12m`, `65→12m`) verified **10/10 PASS**.
- **Leap-Year & Month-End Date Clamping:** Start date `2028-01-31` (leap year) accurately clamped installment #1 to `2028-02-29` and installment #2 to `2028-03-31` (**PASS**).
- **Public vs Internal Loan Config Parity:** `GET /api/portal/public/loan-config` returns the exact active product set from `GET /api/loans/config` (**PASS**).

---

## 3. CONFIRMED FINANCIAL COMPUTATION & REGULATORY DEFECTS

### `QA-B-002` — Default APDS Configuration Breaches DepEd Order No. 020, s. 2026 Upfront Fee (6.00%) & Effective Interest Rate Ceilings While Reporting `eligible` / `DEPED_RATE_OK` (High — Confirmed Defect)
- **Source:** `src/lib/loanCalculatorEngine.ts:1419-1446` & `createDefaultLoanProductConfiguration()` (`LEGACY-REGULAR-APDS`)
- **Regulatory Reference Cited by App:** DepEd Order No. 020, s. 2026 (`≤ 7.500%` 1-yr, `≤ 9.000%` 2-yr, `≤ 9.660%` 3–7 yr diminishing balance; `≤ 6.00%` upfront service/other charges).
- **Independent Oracle Runtime Evidence (`₱100,000.00` Gross APDS Loan, `SC=₱50,000`, `Net Pay=₱25,000`):**

| Term | Nominal Rate | DepEd Rate Ceiling | Base Monthly PMT | Added Monthly Surcharge | Total Monthly Payment | **Oracle Effective Annual APR** | Upfront Non-Equity Fees (Service + Filing + MRI) | **Actual Upfront Fee %** | DepEd Upfront Ceiling | App Policy Verdict |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| 12 mos | `7.500%` | `7.500%` | `₱8,675.74` | `+₱200.00` | `₱8,875.74` | **`11.805%`** *(+4.305% over cap!)* | `₱6,700.00` | **`6.70%`** *(over 6.00% cap)* | `6.00%` | **`eligible` (`DEPED_RATE_OK:pass`)** |
| 84 mos | `9.660%` | `9.660%` | `₱1,642.60` | `+₱200.00` | `₱1,842.60` | **`13.429%`** *(+3.769% over cap!)* | `₱10,300.00` | **`10.30%`** *(over 6.00% cap)* | `6.00%` | **`eligible` (`DEPED_RATE_OK:pass`)** |

- **Root Cause:**
  1. `DEPED_FEE_CEILING` checks only `product.serviceFeePercent > 6.00` (which is `6.00`, passing by `0.00%`), ignoring the simultaneous `filing_fee` (`₱100`) and `insurance` (`0.60%/yr` = `0.60%`–`4.20%`) also deducted upfront.
  2. `LEGACY-REGULAR-APDS` adds a mandatory `monthlyPaymentSurcharge: ₱200.00/mo` on top of the statutory-ceiling diminishing amortization, driving the true borrower effective APR to **`11.805%`–`13.429%`** while `DEPED_RATE_OK` validates only the nominal rate before the surcharge.
- **Compliance Impact:** High regulatory risk for DepEd APDS accreditation renewal and borrower Truth-in-Lending disclosure accuracy. (Requires formal review by QPSTEMPC Compliance/Credit Committee on whether MRI/filing/₱200 surcharge are separately exempted under DO 020 s. 2026 or must be removed/capped.)

### `QA-B-003` — Manual `deductionOverrides` on APDS `service_fee` Completely Bypasses `DEPED_FEE_CEILING` Policy Block (High — Confirmed Defect)
- **Source:** `src/lib/loanCalculatorEngine.ts:1439-1446`
- **Reproduction Evidence:** Submitting `LEGACY-REGULAR-APDS`, `grossAmount = ₱100,000`, `termMonths = 24`, `annualInterestRatePercent = 9.0%`, with `deductionOverrides: { service_fee: 15000 }` (**15.00% upfront service fee**) produced:
  - `decisionStatus: "eligible"`
  - `policyChecks: ["AGE_TERM_CAP:pass", "DEPED_RATE_OK:pass", "APDS_NTHP_PASS:pass", "NET_PROCEEDS_OK:pass"]`
  - **`DEPED_FEE_CEILING` was NOT triggered** because line 1439 inspects static `product.serviceFeePercent` instead of the actual computed/overridden upfront charge ratio.

### `QA-B-015` — Assessment Summary Totals Disagree with Repayment Schedule Sum on Diminishing Loans (Medium — Confirmed Defect)
- **Source:** `src/lib/loanCalculatorEngine.ts:1332-1343` vs `1879-1899`
- **Reproduction Evidence:**
  - `LEGACY-REGULAR-APDS` (`₱150,000`, 24m @ `9.00%`): `assessment.totalScheduledInterest = ₱14,465.04` vs `SUM(schedule.interestPayment) = ₱14,465.06` (**Δ `+₱0.02`**); `assessment.totalScheduledPayments = ₱169,265.04` vs `SUM(schedule.totalPayment) = ₱169,265.06` (**Δ `+₱0.02`**).
  - `LEGACY-REGULAR-DP` (`₱150,000`, 24m @ `12.00%`): `assessment.totalScheduledInterest = ₱19,464.48` vs `SUM(schedule.interestPayment) = ₱19,464.49` (**Δ `+₱0.01`**); `assessment.totalScheduledPayments = ₱169,464.48` vs `SUM(schedule.totalPayment) = ₱169,464.49` (**Δ `+₱0.01`**).
- **Root Cause:** `calculateLoanAssessment` estimates `totalScheduledPayments = (monthlyAmortization + surcharge) * n`, whereas `generateRepaymentSchedule` recalculates each month's rounded interest and adjusts the final installment to zero out the balance. Printed borrower disclosure statements and promissory schedules can disagree by centavos.

### `QA-B-016` — `computeSuggestedLoanableAmount` Ignores `monthlySurchargePercent`, Producing an Ineligible APDS Suggestion (Medium — Confirmed Defect)
- **Source:** `src/lib/loanCalculatorEngine.ts:709-729`
- **Reproduction Evidence:** On an APDS product configured with `monthlySurchargePercent = 1.0%` (`monthlyPaymentSurcharge = 0`) and `monthlyNetPay = ₱15,000` (`₱10,000` disposable above GAA floor), `computeSuggestedLoanableAmount` recommends **`₱115,000.00`**. Applying that exact recommendation yields `totalMonthlyPayment = ₱11,127.10`, `postDeductionNetPay = ₱3,872.90` (**breaches ₱5,000 GAA floor → `decisionStatus: "ineligible"`**).

### `QA-B-008` — Remittance Parser Accepts Negative Monetary Values Without Error or Warning (Medium — Confirmed Defect)
- **Source:** `src/server/services/remittanceParser.ts:51-62`
- **Reproduction Evidence:** CSV row `CV-002, -5000, 50, REF-002, Maria Clara, -5050, QPSTEMPC Treasury` parsed with `ok: true` and returned `grossAmount: -5000`, `netAmount: -5050` with zero validation errors. Additionally, row `CV-001` (`gross=10000, fee=100, net=9500`, where `10000 - 100 = 9900 ≠ 9500`) produced no arithmetic reconciliation warning at parse time.

### `QA-B-017` — Alternative APDS Recommendations Suppressed When Current Loan Net Proceeds < ₱5,000 (Low — Confirmed Defect)
- **Source:** `src/lib/loanCalculatorEngine.ts:1623`
- **Reproduction Evidence:** A borrower with `monthlyNetPay = ₱30,000` and `existingShareCapital = ₱50,000` evaluating a small `₱5,000` `Emergency Loan` (`netProceeds = ₱4,755`) receives **zero APDS alternative recommendations** because line 1623 checks the *currently selected* loan's `netProceeds < 5000` rather than the candidate APDS alternative's net proceeds.

---

## 4. POLICY & PRODUCT-CONFIGURATION RISKS REQUIRING QPSTEMPC MANAGEMENT CONFIRMATION

*(Classified as **Policy Compliance Risks** rather than confirmed coding bugs pending written confirmation from QPSTEMPC Credit Committee / Board policies:)*

1. **`QA-B-P1` — Car Loan Dual Service Fee (`11.00%` Combined Upfront):** `LEGACY-CAR` charges **both** `Car Loan Service Fee (5.00% product)` (`₱32,000` on `₱640,000` financed) **and** `Global Car Service Fee (6.00% global)` (`₱38,400`), totaling **`₱70,400` (`11.00%`)** upfront (`loanCalculatorEngine.ts:877-897`). Confirm whether charging both product and global service fees simultaneously is intended cooperative policy or an accidental double-charge.
2. **`QA-B-P2` — Share Capital Loan 10-Month Advance Interest Full-Year Charge:** For `LEGACY-SHARE-CAPITAL` at `termMonths = 10` (`8.00%` p.a., `₱100,000` gross), upfront advance interest deducts `₱8,000.00` (`gross * 8%`) rather than 10/12 pro-rata `₱6,666.67` (`loanCalculatorEngine.ts:1062-1070`). Confirm with Credit Committee whether 10-month advance interest is intentionally a flat 8% fee for 10 months.
3. **`QA-B-P3` — Server Allows Saving `ineligible` / APDS-Breaching Loan Assessments:** `POST /api/loans/assessments` returns `HTTP 201` and persists assessments flagged `ineligible` (e.g., 18% rate & NTHP breach). Confirm whether persisting ineligible assessments is intentionally desired for advisory counseling history (with visual warning banners) or should be blocked from formal loan application conversion.

---

## 5. STAGE B ADDENDUM CROSS-REFERENCE (APDS REVALIDATION — 2026-11-28)

> **Preservation Notice:** Sections 1–4 above are preserved verbatim as the original Stage B execution baseline. Following confirmation of QPSTEMPC's actual operational collection policy (**6% Service Fee deducted from proceeds; Filing Fee & MRI paid separately OTC**) and authoritative verification of **DepEd Order No. 020, s. 2026** term-specific EIR ceilings (`21.091%` 1yr down to `12.310%` 7yr), a formal revalidation addendum has been published in **`docs/QA/12_APDS_COMPLIANCE_REVALIDATION.md`** and consolidated into **`docs/QA/23_DEFECT_REGISTER.md`**.
>
> **Summary of Revalidation Updates (Read `12_APDS_COMPLIANCE_REVALIDATION.md` for full independent cash-flow & EIR tables):**
> - **`QA-B-002` (Corrected & Disaggregated into `QA-B-002A` / `QA-B-002C` + `QA-B-018`):** Corrects the original Stage B comparison of effective APR against contractual interest ceilings and updates cash flows to QPSTEMPC's confirmed OTC arrangement. Confirms `6.00%` Service Fee + contractual diminishing rate (without `₱200/mo` surcharge) passes all three DO 020 ceilings (`21.090%–12.310%`), **but confirms** (a) `loanCalculatorEngine.ts` falsely subtracts OTC Filing Fee & MRI from `netProceeds` (`QA-B-002A`, High), (b) the engine omits EIR calculation/validation and its hardcoded `₱200/mo` surcharge breaches authoritative DO 020 EIR ceilings (`13.79%–32.01%`, `QA-B-002C`, High), and (c) `PortalLoanEstimatorPage.tsx` exposes itemized internal fee breakdowns & omits required member-facing disclosure (`QA-B-018`, Medium). Regulatory inclusion/exemption of OTC Filing Fee & OTC MRI is marked **`REQUIRES COMPLIANCE/LEGAL CONFIRMATION`** (`QA-B-C2`, `QA-B-C3`).
> - **`QA-B-003` (Upheld & Expanded — High):** Confirmed across **all 7 non-equity override & `customDeductions` probes** plus live `POST /api/loans/assessments` persistence (`HTTP 201`, stored `decision_status = "eligible"`).
> - **`QA-B-016` (Upheld & Refined — Medium):** Confirmed default fixed `₱200/mo` surcharge IS subtracted in `computeSuggestedLoanableAmount()`, while `monthlySurchargePercent` is ignored (breaching the ₱5,000 NTHP floor); separate $t=0$ OTC cash requirements (e.g., `₱25,132` on a `₱596,000` 84m loan) do not reduce monthly payroll NTHP and must be shown separately.

