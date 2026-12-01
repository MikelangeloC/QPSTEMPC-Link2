# QPSTEMPC LINK — APDS CALCULATION & COMPLIANCE AUDIT REVALIDATION ADDENDUM

**Document ID:** `docs/QA/12_APDS_COMPLIANCE_REVALIDATION.md`  
**Audit Stage:** Stage B Addendum — APDS Calculation & Compliance Correction (Pre-Stage C)  
**Date:** 2026-11-28  
**Scope:** Revalidation of `QA-B-002`, `QA-B-003`, `QA-B-016`, Member Portal Loan Estimator (`src/pages/portal/PortalLoanEstimatorPage.tsx`), and Staff Loan Calculator (`src/lib/loanCalculatorEngine.ts`, `src/pages/internal/LoanCalculatorPage.tsx`, `src/server/routes/loans.ts`) under QPSTEMPC's confirmed operational collection arrangement and authoritative **DepEd Order No. 020, s. 2026** ceilings.  
**Execution Boundaries:** Strictly read-only audit & documentation addendum. Zero modifications to application source code, database schemas, migrations, or existing `data/` files. All runtime evidence generated in isolated temporary storage (`/tmp/qpstempc-qa-stage-b/audit-b5-apds-revalidation.ts`).  
**Companion Reports:** Preserves original Stage B baseline in `docs/QA/11_FINANCIAL_COMPUTATION_TEST_REPORT.md`; updates `docs/QA/03_TEST_CASE_CATALOG.md` (v1.2) and `docs/QA/23_DEFECT_REGISTER.md`.

---

## 1. CONFIRMED QPSTEMPC OPERATIONAL COLLECTION POLICY

QPSTEMPC management has confirmed the actual cooperative loan collection arrangement for APDS loans, correcting the assumption embedded in both the existing codebase and the original Stage B report:

| Charge / Item | Confirmed Collection Channel | Deducted from Loan Proceeds? | Timing | Regulatory Treatment Note |
|---|---|---|---|---|
| **Service Fee (6.00%)** | Deducted directly from approved loan proceeds at release | **YES** (e.g., ₱100,000 − ₱6,000 = ₱94,000 before any other approved deductions) | $t = 0$ (Release) | Included in One-Time Other Charges ceiling (`≤ 6.000%`) and EIR computation |
| **Filing Fee (`₱50` ≤ ₱50k / `₱100` > ₱50k)** | Paid separately by member **Over The Counter (OTC)** | **NO** | $t = 0$ (Counter) | Collection channel is OTC, **NOT** proceeds deduction; regulatory inclusion in 6% cap / EIR **cannot** be waived solely due to OTC collection — see Section 5 |
| **Mortgage Redemption Insurance (MRI, `0.60%/yr`)** | Paid separately by member **Over The Counter (OTC)** | **NO** | $t = 0$ (Counter) | Collection channel is OTC, **NOT** proceeds deduction; third-party pass-through vs. included finance charge treatment **requires formal verification** — see Section 5 |
| **Share Capital Build-Up (`2.00%` / new-member rule)** | Cooperative member equity retention (currently deducted from proceeds in engine) | **Pending confirmation** (equity asset, not a fee) | $t = 0$ | Member-owned equity contribution, not lender fee income; confirm whether collected via proceeds or OTC for APDS |
| **Monthly Payment Surcharge (`₱200.00/mo`)** | Currently hardcoded on `LEGACY-REGULAR-APDS` (`loanCalculatorEngine.ts:2254`) and added to monthly payroll amortization | N/A (monthly recurring) | $t = 1 \dots n$ | **Critical compliance risk:** directly raises monthly payroll deduction and borrower EIR above DepEd DO 020 s. 2026 EIR ceilings — see Sections 4 & 5 |

**Core Audit Principle:** Operational collection channel (proceeds deduction vs. separate OTC cash payment) determines **actual net loan proceeds disbursed** to the borrower, but does **not** automatically exempt a mandatory borrower cost from Truth-in-Lending Act (RA 3765) Effective Interest Rate (EIR) or DepEd APDS other-charge regulatory analysis.

---

## 2. CORRECTED MEMBER-FACING LOAN CALCULATOR & DISCLOSURE REQUIREMENTS

### 2.1 Approved Member-Facing Presentation Standard
The Member Portal loan estimator (`/portal/loan-estimator`) must adopt a **simplified member-facing presentation**:
- **MUST NOT display:**
  - Individual service fee amounts.
  - Individual filing fee amounts.
  - Individual MRI / insurance amounts.
  - Internal itemized deduction breakdowns (`Itemized Upfront Deductions`).
  - Internal staff-side collection channel mechanics.
- **MUST display:**
  - Requested loan amount.
  - Loan term.
  - Estimated interest.
  - Estimated monthly amortization.
  - Estimated loan proceeds (or approved member-facing summary figure—without falsely subtracting OTC collections as proceeds deductions).
  - Exact approved disclosure notice:
    > *“Please note that applicable loan charges and fees will be applied. Your final loan proceeds and repayment terms will be determined upon actual loan assessment and approval.”*
  - Must not imply that the displayed estimate is a final approved loan offer.

### 2.2 Confirmed Gaps in Current Implementation (`src/pages/portal/PortalLoanEstimatorPage.tsx`)
Direct inspection of `src/pages/portal/PortalLoanEstimatorPage.tsx` confirms **four deviations** from the approved member-facing policy (logged as **`QA-B-018`**, Medium — Confirmed Software Defect):

| Gap | Exact Code Location | Observed Current Behavior | Required Behavior |
|---|---|---|---|
| **Exposes Itemized Internal Fee Breakdown** | `PortalLoanEstimatorPage.tsx:761-779` | Renders `"Itemized Upfront Deductions"` listing exact peso amounts for `Service / Upfront Charge (6.00%)`, `Filing Fee`, `Credit Life Insurance / MRI (0.60%/yr)`, and `Share Capital Build-Up`. | Remove individual fee lines and internal deduction breakdown from the member-facing estimator. |
| **Falsely Deducts OTC Collections from Proceeds** | `PortalLoanEstimatorPage.tsx:199, 677, 715` + `loanCalculatorEngine.ts:920-1002` | Calls `calculateLoanAssessment()` which subtracts OTC Filing Fee and OTC MRI from `Est. Net Proceeds` (`₱91,300` instead of `₱92,000`/`₱94,000` on ₱100k 12m; `₱87,700` instead of `₱92,000`/`₱94,000` on ₱100k 84m). | Compute member-facing estimated proceeds without falsely representing OTC collections as proceeds deductions. |
| **Exposes Internal Product Policy Notes** | `PortalLoanEstimatorPage.tsx:337-341` + `loanCalculatorEngine.ts:2263` | Displays `selectedProduct.notes` directly below the dropdown, exposing internal fee formulas (`₱200 monthly surcharge; filing fee ₱50 ≤ ₱50k / ₱100 > ₱50k; 0.6% insurance`). | Replace with member-safe product summary text free of internal fee formulas. |
| **Non-Standard Disclosure Copy** | `PortalLoanEstimatorPage.tsx:821-826` | Shows generic copy mentioning *"insurance, and DepEd APDS verification"* rather than the approved member-facing disclosure. | Display the exact required disclosure wording verbatim. |

---

## 3. CORRECTED STAFF-SIDE ACTUAL LOAN CALCULATOR MODEL

### 3.1 Target Three-Bucket Staff Accounting Architecture
The Staff Loan Calculator (`LoanCalculatorPage.tsx` + `loanCalculatorEngine.ts` + `loans.ts`) must maintain full operational detail while cleanly separating **three distinct financial buckets** without double-counting in amortization schedules or cash flows:

1. **Bucket A — Deductions from Loan Proceeds ($t = 0$, subtracted from Gross Principal):**
   - Service Fee (`6.00%` of gross principal).
   - Approved share capital retention / build-up (if confirmed as proceeds-deducted equity).
   - Itemized existing loan payoff / renewal balances (when applicable).
   - Other deductions **only** when explicitly approved and applicable.
   - $\text{Net Loan Proceeds Disbursed} = \text{Gross Principal} - \sum \text{Bucket A}$.
2. **Bucket B — Separate Over-The-Counter (OTC) Collections ($t = 0$, paid separately at counter — NOT subtracted from proceeds):**
   - Filing Fee (`₱50` ≤ ₱50,000; `₱100` > ₱50,000).
   - Mortgage Redemption Insurance / MRI (`0.60%/yr × years`).
   - Other approved counter-collected charges.
   - Displayed separately as **Total OTC Cash Payable at Release** alongside Net Loan Proceeds so staff and borrowers see exact release-day liquidity without distorting net proceeds.
3. **Bucket C — Complete Regulatory Compliance & EIR Accounting (Channel-Agnostic):**
   - Independently tracks **all** borrower costs across Bucket A, Bucket B, and recurring monthly charges (e.g., any monthly surcharge) using explicit regulatory classification flags:
     - **Check 1 (Contractual Interest Ceiling):** Nominal diminishing annual rate vs. DO 020 s. 2026 term ceiling (`7.500%` 1yr / `9.000%` 2yr / `9.660%` 3–7yr).
     - **Check 2 (One-Time Other-Charge Ceiling):** Effective combined non-equity upfront charges (including manual overrides and custom fees, regardless of proceeds vs. OTC channel per regulatory classification) vs. `6.000%` ceiling.
     - **Check 3 (Effective Interest Rate Ceiling):** Annualized borrower EIR $(1 + r_m)^{12} - 1$ solved from actual borrower cash flows ($t = 0$ net cash flow after mandatory charges vs. $t = 1 \dots n$ actual monthly payments) vs. DO 020 s. 2026 term-specific EIR ceiling (`21.091%` down to `12.310%`).
     - **Check 4 (GAA NTHP Floor):** Monthly net take-home pay minus total monthly payroll deduction (base amortization + any monthly surcharge) $\ge ₱5,000.00$.

### 3.2 Confirmed Gaps in Current Staff Calculator Implementation
- `src/lib/loanCalculatorEngine.ts:920-1002`: Hardcodes `filing_fee` and `insurance` (MRI) as `category: 'release'`, mixing OTC collections into proceeds deductions and understating `netProceeds` by `₱350`–`₱12,700+`.
- `src/lib/loanCalculatorEngine.ts:67-81, 1419-1470`: Does **not** encode DepEd's term-specific EIR ceilings (`21.091%..12.310%`), does **not** compute borrower EIR at all, and checks only static `product.serviceFeePercent > 6.00`.
- `src/pages/internal/LoanCalculatorPage.tsx`: Displays only a single combined deductions section (`line 2221`) with zero OTC collection section, zero EIR calculation/display, and zero total borrower payment obligation reconciliation separating proceeds vs. OTC vs. payroll.

---

## 4. INDEPENDENT CASH-FLOW & EIR ORACLE CALCULATIONS

### 4.1 Verification of Authoritative DepEd Order No. 020, s. 2026 Ceilings
Authoritative reference verified: **DepEd Order No. 020, s. 2026** (*Revised Loan Terms of Payment under the DepEd APDS Program*, signed August 7, 2026, aligned with **BSP Circular No. 1239** extending maximum tenor to 7 years / 84 months).

Our independent oracle (`audit-b5-apds-revalidation.ts`) verified the exact mathematical derivation of DepEd's published EIR ceilings across all 7 terms using the standard BSP/Truth-in-Lending IRR formula:
$$\sum_{t=1}^{n} \frac{\text{PMT}}{(1 + r_m)^t} = P \cdot (1 - 0.06), \qquad \text{EIR}_{\text{annual}} = (1 + r_m)^{12} - 1$$

| Term | Contractual Diminishing Rate Ceiling | One-Time Other-Charge Ceiling | Published DepEd DO 020 s. 2026 EIR Ceiling (p.a.) | Independent Oracle Derived EIR (at exact rate + 6% charge) | Nominal Annualized ($12 \cdot r_m$) | Exact Match? |
|---:|---:|---:|---:|---:|---:|---|
| **12 mos (1 yr)** | `7.500%` (`0.625%/mo`) | `6.000%` | **`21.091%`** | **`21.091%`** | `19.295%` | **EXACT (`0.000%` Δ)** |
| **24 mos (2 yrs)** | `9.000%` (`0.750%/mo`) | `6.000%` | **`16.351%`** | **`16.351%`** | `15.240%` | **EXACT (`0.000%` Δ)** |
| **36 mos (3 yrs)** | `9.660%` (`0.805%/mo`) | `6.000%` | **`14.886%`** | **`14.886%`** | `13.958%` | **EXACT (`0.000%` Δ)** |
| **48 mos (4 yrs)** | `9.660%` (`0.805%/mo`) | `6.000%` | **`13.759%`** | **`13.759%`** | `12.961%` | **EXACT (`0.000%` Δ)** |
| **60 mos (5 yrs)** | `9.660%` (`0.805%/mo`) | `6.000%` | **`13.082%`** | **`13.082%`** | `12.358%` | **EXACT (`0.000%` Δ)** |
| **72 mos (6 yrs)** | `9.660%` (`0.805%/mo`) | `6.000%` | **`12.632%`** | **`12.632%`** | `11.954%` | **EXACT (`0.000%` Δ)** |
| **84 mos (7 yrs)** | `9.660%` (`0.805%/mo`) | `6.000%` | **`12.310%`** | **`12.310%`** | `11.666%` | **EXACT (`0.000%` Δ)** |

**Critical Mathematical Consequence:** DepEd's published EIR ceilings (`21.091%` down to `12.310%`) are **mathematically tight to 0.000% headroom** when a lender already prices at BOTH the maximum contractual diminishing rate (`7.500%`/`9.000%`/`9.660%`) AND the maximum `6.000%` upfront service fee. Consequently, **any additional mandatory credit charge** included in borrower EIR—whether collected monthly (such as the `₱200/mo` surcharge) or upfront OTC (if Filing Fee or MRI are legally classified as finance/other charges)—**immediately pushes borrower EIR above DepEd's statutory EIR ceiling**.

### 4.2 Borrower Cash-Flow Decomposition (Confirmed Collection Arrangement vs. Current App)
Test profile: Synthetic existing member (`SC = ₱50,000`, `Net Pay = ₱30,000`, `Age = 35`), `LEGACY-REGULAR-APDS` at configured DepEd ceiling rates (`7.500%` / `9.000%` / `9.660%`).

| Principal | Term | Contractual Base PMT | Current App Monthly PMT (incl. ₱200 surcharge) | Service Fee (6% Proceeds Deduction, $t=0$) | Filing Fee (OTC, $t=0$) | MRI (`0.60%/yr` OTC, $t=0$) | Total OTC Cash Due ($t=0$) | Confirmed Proceeds (Before 2% SC) | Confirmed Proceeds (After 2% SC Equity) | **Current App Reported Net Proceeds** | **App Proceeds Understatement** |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| ₱50,000 | 12m | ₱4,337.87 | ₱4,537.87 | ₱3,000.00 | ₱50.00 | ₱300.00 | **₱350.00** | ₱47,000.00 | ₱46,000.00 | ₱45,650.00 | **−₱350.00** |
| ₱50,000 | 60m | ₱1,054.01 | ₱1,254.01 | ₱3,000.00 | ₱50.00 | ₱1,500.00 | **₱1,550.00** | ₱47,000.00 | ₱46,000.00 | ₱44,450.00 | **−₱1,550.00** |
| ₱100,000 | 12m | ₱8,675.74 | ₱8,875.74 | ₱6,000.00 | ₱100.00 | ₱600.00 | **₱700.00** | ₱94,000.00 | ₱92,000.00 | ₱91,300.00 | **−₱700.00** |
| ₱100,000 | 24m | ₱4,568.47 | ₱4,768.47 | ₱6,000.00 | ₱100.00 | ₱1,200.00 | **₱1,300.00** | ₱94,000.00 | ₱92,000.00 | ₱90,700.00 | **−₱1,300.00** |
| ₱100,000 | 36m | ₱3,210.78 | ₱3,410.78 | ₱6,000.00 | ₱100.00 | ₱1,800.00 | **₱1,900.00** | ₱94,000.00 | ₱92,000.00 | ₱90,100.00 | **−₱1,900.00** |
| ₱100,000 | 48m | ₱2,519.96 | ₱2,719.96 | ₱6,000.00 | ₱100.00 | ₱2,400.00 | **₱2,500.00** | ₱94,000.00 | ₱92,000.00 | ₱89,500.00 | **−₱2,500.00** |
| ₱100,000 | 60m | ₱2,108.01 | ₱2,308.01 | ₱6,000.00 | ₱100.00 | ₱3,000.00 | **₱3,100.00** | ₱94,000.00 | ₱92,000.00 | ₱88,900.00 | **−₱3,100.00** |
| ₱100,000 | 72m | ₱1,835.48 | ₱2,035.48 | ₱6,000.00 | ₱100.00 | ₱3,600.00 | **₱3,700.00** | ₱94,000.00 | ₱92,000.00 | ₱88,300.00 | **−₱3,700.00** |
| ₱100,000 | 84m | ₱1,642.60 | ₱1,842.60 | ₱6,000.00 | ₱100.00 | ₱4,200.00 | **₱4,300.00** | ₱94,000.00 | ₱92,000.00 | ₱87,700.00 | **−₱4,300.00** |
| ₱300,000 | 36m | ₱9,632.34 | ₱9,832.34 | ₱18,000.00 | ₱100.00 | ₱5,400.00 | **₱5,500.00** | ₱282,000.00 | ₱276,000.00 | ₱270,500.00 | **−₱5,500.00** |
| ₱300,000 | 84m | ₱4,927.81 | ₱5,127.81 | ₱18,000.00 | ₱100.00 | ₱12,600.00 | **₱12,700.00** | ₱282,000.00 | ₱276,000.00 | ₱263,300.00 | **−₱12,700.00** |

*Cash-Flow Timing:* At $t = 0$, the borrower receives **Confirmed Proceeds** from QPSTEMPC and separately pays **Total OTC Cash Due** (`Filing Fee + MRI`) over the counter. From $t = 1$ through $t = n$, DepEd deducts the monthly amortization via APDS payroll. (If 2% Share Capital Build-Up is confirmed as member equity retained at release, it is credited to the member's own capital share ledger rather than consumed as a non-equity fee.)

### 4.3 Independent EIR & Other-Charge Matrix Across Regulatory Inclusion Scopes
Because the regulatory classification of OTC Filing Fee and OTC MRI requires formal compliance confirmation (Section 5), the independent oracle evaluated **all three upfront charge scopes**, both **without** and **with** the current engine's `₱200/mo` surcharge, against DepEd Order No. 020, s. 2026's exact **EIR ceilings** (never against the contractual rate ceiling):

| Scenario | DepEd EIR Ceiling (p.a.) | **Scope 1: SF 6% Only (No ₱200 Surcharge)** | **Scope 2: SF 6% + OTC Filing (No ₱200 Surcharge)** | **Scope 3: SF 6% + OTC Filing + OTC MRI (No ₱200 Surcharge)** | **Scope 1W: SF 6% Only + ₱200/mo Surcharge** | **Scope 2W: SF 6% + OTC Filing + ₱200/mo Surcharge** | **Scope 3W: All Charges + ₱200/mo Surcharge** | Current App Verdict |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| ₱100k · 12m | **`21.091%`** | `21.090%` (**PASS**) | `21.336%` (+0.245%) | `22.826%` (+1.735%) | **`26.473%`** (+5.382%) | **`26.731%`** (+5.640%) | **`28.298%`** (+7.207%) | `eligible` |
| ₱100k · 24m | **`16.351%`** | `16.351%` (**PASS**) | `16.476%` (+0.125%) | `18.001%` (+1.650%) | **`21.528%`** (+5.177%) | **`21.661%`** (+5.310%) | **`23.277%`** (+6.926%) | `eligible` |
| ₱100k · 36m | **`14.886%`** | `14.886%` (**PASS**) | `14.972%` (+0.086%) | `16.536%` (+1.650%) | **`19.873%`** (+4.987%) | **`19.964%`** (+5.078%) | **`21.633%`** (+6.747%) | `eligible` |
| ₱100k · 48m | **`13.759%`** | `13.759%` (**PASS**) | `13.824%` (+0.065%) | `15.419%` (+1.660%) | **`18.571%`** (+4.812%) | **`18.641%`** (+4.882%) | **`20.354%`** (+6.595%) | `eligible` |
| ₱100k · 60m | **`13.082%`** | `13.082%` (**PASS**) | `13.135%` (+0.053%) | `14.764%` (+1.682%) | **`17.739%`** (+4.657%) | **`17.796%`** (+4.714%) | **`19.556%`** (+6.474%) | `eligible` |
| ₱100k · 72m | **`12.632%`** | `12.631%` (**PASS**) | `12.676%` (+0.044%) | `14.341%` (+1.709%) | **`17.148%`** (+4.516%) | **`17.196%`** (+4.564%) | **`19.006%`** (+6.374%) | `eligible` |
| ₱100k · 84m | **`12.310%`** | `12.310%` (**PASS**) | `12.349%` (+0.039%) | `14.052%` (+1.742%) | **`16.698%`** (+4.388%) | **`16.741%`** (+4.431%) | **`18.603%`** (+6.293%) | `eligible` |
| ₱50k · 12m | **`21.091%`** | `21.090%` (**PASS**) | `21.336%` (+0.245%) | `22.826%` (+1.735%) | **`32.005%`** (+10.914%) | **`32.276%`** (+11.185%) | **`33.923%`** (+12.832%) | `eligible` |
| ₱50k · 60m | **`13.082%`** | `13.082%` (**PASS**) | `13.135%` (+0.053%) | `14.764%` (+1.682%) | **`22.342%`** (+9.260%) | **`22.404%`** (+9.322%) | **`24.300%`** (+11.218%) | `eligible` |
| ₱300k · 36m | **`14.886%`** | `14.886%` (**PASS**) | `14.915%` (+0.029%) | `16.477%` (+1.591%) | **`16.546%`** (+1.660%) | **`16.575%`** (+1.689%) | **`18.172%`** (+3.286%) | `eligible` |
| ₱300k · 84m | **`12.310%`** | `12.310%` (**PASS**) | `12.323%` (+0.013%) | `14.024%` (+1.714%) | **`13.786%`** (+1.476%) | **`13.800%`** (+1.490%) | **`15.553%`** (+3.243%) | `eligible` |

*One-Time Upfront Charge Ratios (as % of Principal):*
- **Scope 1 (Service Fee only):** `6.000%` across all terms (**within** `6.000%` cap).
- **Scope 2 (Service Fee + OTC Filing Fee):** `6.033%` (₱300k) to `6.100%` (₱50k–₱100k) (**exceeds** `6.000%` cap if Filing Fee is classified under one-time other charges).
- **Scope 3 (Service Fee + OTC Filing Fee + OTC MRI):** `6.700%` (12m) to `10.300%` (84m) (**exceeds** `6.000%` cap if MRI is classified under one-time other charges).

---

## 5. CHARGE CLASSIFICATION & REGULATORY ANALYSIS

| Charge / Parameter | Operational Channel | Affects Monthly NTHP? | Regulatory Measurement Applicability | Regulatory Classification Status |
|---|---|---|---|---|
| **Contractual Diminishing Interest (`7.500%` / `9.000%` / `9.660%`)** | Monthly APDS payroll | **YES** | Contractual Interest Ceiling + EIR | **COMPLIANT** — matches DO 020 s. 2026 contractual diminishing ceilings (`7.500%`, `9.000%`, `9.660%`) across 1–7 years. |
| **Service Fee (`6.00%`)** | Proceeds deduction ($t=0$) | **NO** | One-Time Other Charges Ceiling (`≤ 6.000%`) + EIR | **COMPLIANT ALONE** — sits at exact `6.000%` ceiling (0.000% remaining headroom for additional included upfront fees). |
| **Monthly Payment Surcharge (`₱200.00/mo`)** | Monthly APDS payroll (currently hardcoded on `LEGACY-REGULAR-APDS`) | **YES** | **EIR Ceiling** (and APDS unauthorized-charge rules) | **HIGH POTENTIAL REGULATORY VIOLATION & REQUIRES COMPLIANCE/LEGAL CONFIRMATION** — Even excluding Filing Fee and MRI completely (Scope 1W), `₱200/mo` drives EIR to **`13.786%`–`32.005%`**, breaching DepEd DO 020 s. 2026 EIR ceilings on **every single term and loan size**. Must confirm whether `₱200/mo` is an actual QPSTEMPC APDS charge (and if so, whether DepEd accreditation permits it) or a legacy configuration artifact carried over from non-APDS VSATM/PDC products. |
| **Filing Fee (`₱50` / `₱100`)** | Paid separately OTC ($t=0$) | **NO** | One-Time Other Charges Ceiling (`≤ 6.000%`) + EIR | **REQUIRES COMPLIANCE/LEGAL CONFIRMATION** — Under RA 3765 (Truth in Lending Act), mandatory lender-retained processing/filing fees are ordinarily part of finance/other charges regardless of OTC collection. Because Service Fee already consumes 100% of the `6.000%` cap, adding `₱50`/`₱100` Filing Fee pushes total upfront charges to `6.033%`–`6.100%` and EIR `+0.013%`–`+0.245%` over DepEd ceilings if Filing Fee is not separately exempted by DepEd's APDS Terms & Conditions / Accreditation Annex. |
| **Mortgage Redemption Insurance / MRI (`0.60%/yr`)** | Paid separately OTC ($t=0$) | **NO** | One-Time Other Charges Ceiling (`≤ 6.000%`) + EIR | **REQUIRES COMPLIANCE/LEGAL CONFIRMATION** — Public summaries of DO 020 s. 2026 do not publish the full Annex ruling on third-party/cooperative credit life insurance (MRI). Under BSP/RA 3765 rules, bona fide third-party pass-through credit insurance vs. lender-retained insurance can receive different cap treatment, though mandatory insurance must always be disclosed in the Truth-in-Lending Disclosure Statement. If MRI is legally included in DepEd's 6% cap / EIR ceiling, total charges reach `6.70%`–`10.30%` and EIR breaches by `+1.59%`–`+1.74%` even at ₱0 surcharge. |
| **Share Capital Build-Up (`2.00%` / new-member minimum)** | Cooperative equity retention ($t=0$) | **NO** | Member Equity vs. Financing Charge | **REQUIRES COMPLIANCE/LEGAL CONFIRMATION** — Cooperative share capital is member-owned equity (earning dividends/refundable upon termination), not lender fee revenue; however, Credit Committee/Compliance must confirm whether DepEd APDS Terms & Conditions permit retaining share capital from APDS loan proceeds or require separate OTC capital contribution, and confirm whether it affects disclosed net proceeds. |

---

## 6. REASSESSMENT OF `QA-B-002`

### 6.1 Preservation of Original Stage B Finding & Methodological Corrections
- **Original Stage B Finding (Preserved):** Report `11` (`QA-B-002`, High) flagged `LEGACY-REGULAR-APDS` for charging `6.70%`–`10.30%` upfront fees and `11.805%`–`13.429%` effective APR while reporting `eligible` / `DEPED_RATE_OK: pass`.
- **Two Methodological Corrections Applied in This Addendum:**
  1. **Collection Channel Correction:** Filing Fee and MRI are paid separately OTC by QPSTEMPC members, **not** deducted from loan proceeds. Treating them as proceeds deductions in the original Stage B baseline mirrored the app's own buggy code rather than actual QPSTEMPC operations.
  2. **Regulatory Ceiling Separation Correction:** Original Stage B erroneously compared an effective APR (`11.805%`–`13.429%`, computed on full principal `P`) against the **contractual interest ceiling** (`7.500%`–`9.660%`). Under authoritative **DepEd Order No. 020, s. 2026**, the three ceilings are strictly separate: Contractual Diminishing Rate (`7.500%` / `9.000%` / `9.660%`), One-Time Other Charges (`6.000%`), and Term-Specific Annualized EIR (`21.091%` / `16.351%` / `14.886%` / `13.759%` / `13.082%` / `12.632%` / `12.310%`).

### 6.2 Revalidated Status & Disaggregated Classification of `QA-B-002`
Revalidation **does NOT clear `QA-B-002`**; rather, it clarifies and splits the finding into **three precise sub-findings** so remediation targets the exact root causes without weakening compliance controls:

1. **`QA-B-002A` (High — Confirmed Software Defect: Proceeds vs. OTC Misclassification):** `loanCalculatorEngine.ts:920-1002` erroneously deducts OTC Filing Fee and OTC MRI from `netProceeds`, understating actual member proceeds by `₱350`–`₱12,700+` across tested scenarios.
2. **`QA-B-002B` / `QA-B-018` (Medium — Confirmed Software Defect: Member-Facing Estimator Exposure & Disclosure Non-Compliance):** `PortalLoanEstimatorPage.tsx:337-341, 677, 761-779, 821-826` displays internal itemized fee breakdowns (Service Fee, Filing Fee, MRI, Share Capital), deducts OTC collections from estimated proceeds, and omits the approved simplified member disclosure.
3. **`QA-B-002C` (High — Confirmed Software Defect + Potential Regulatory Violation: Missing EIR Computation/Ceiling Check & Unvalidated `₱200/mo` Surcharge):**
   - **Confirmed Software Defect:** The engine completely omits EIR calculation and DepEd DO 020 s. 2026's term-specific EIR ceilings (`21.091%`–`12.310%`), and never evaluates non-service-fee charges or monthly surcharges in compliance validation.
   - **Potential Regulatory Violation (High):** Under the current `LEGACY-REGULAR-APDS` default (`monthlyPaymentSurcharge = ₱200`), borrower EIR breaches DepEd's authoritative EIR ceiling on **11/11 tested scenarios** (`13.786%`–`32.005%` vs `12.310%`–`21.091%`) **even if OTC Filing Fee and OTC MRI are completely excluded** (Scope 1W).
   - **Conditional Regulatory Compliance (Pending Legal/Compliance Confirmation):** If the `₱200/mo` surcharge is removed (Scope 1), `6.00%` Service Fee + contractual diminishing rate (`7.500%`/`9.000%`/`9.660%`) **passes all three DepEd ceilings cleanly** (`21.090%`–`12.310%`). Whether OTC Filing Fee (`+0.013%`–`+0.245%` EIR) and OTC MRI (`+1.59%`–`+1.74%` EIR) remain compliant depends on formal Compliance/Legal confirmation of their regulatory inclusion/exemption under DepEd Order No. 020, s. 2026's implementing Annex.

---

## 7. REASSESSMENT OF `QA-B-003` — MANUAL DEDUCTION OVERRIDE VALIDATION

**Verdict:** **UPHELD & EXPANDED (High — Confirmed Software Defect).**  
Tested against `LEGACY-REGULAR-APDS` (`₱100,000`, `24m @ 9.00%`, `Net Pay = ₱30,000`, `SC = ₱50,000`, DepEd 24m EIR ceiling = `16.351%`) across **all** applicable `deductionOverrides` keys and `customDeductions` in `audit-b5-apds-revalidation.ts`:

| # | Override / Custom Deduction Probe | Effective Non-Equity Upfront Charges | Effective Non-Equity Fee % | Oracle EIR (No ₱200 Sur.) | Oracle EIR (With ₱200 Sur.) | App Net Proceeds | `DEPED_FEE_CEILING` Triggered? | **App `decisionStatus`** |
|---:|---|---:|---:|---:|---:|---:|---|---|
| 1 | `service_fee = ₱15,000` (15.0%) | ₱16,300.00 | `16.300%` | `31.112%` *(>16.351%)* | `37.197%` *(>16.351%)* | ₱81,700.00 | **NO** | **`eligible`** (FAIL) |
| 2 | `service_fee = ₱6,001` (6.001%) | ₱7,301.00 | `7.301%` | `18.002%` *(>16.351%)* | `23.279%` *(>16.351%)* | ₱90,699.00 | **NO** | **`eligible`** (FAIL) |
| 3 | `filing_fee = ₱10,000` (10.0%) | ₱17,200.00 | `17.200%` | `32.613%` *(>16.351%)* | `38.792%` *(>16.351%)* | ₱80,800.00 | **NO** | **`eligible`** (FAIL) |
| 4 | `insurance = ₱20,000` (20.0%) | ₱26,100.00 | `26.100%` | `49.895%` *(>16.351%)* | `57.197%` *(>16.351%)* | ₱71,900.00 | **NO** | **`eligible`** (FAIL) |
| 5 | `share_capital = ₱50,000` (50.0%) | ₱7,300.00 *(+₱50k SC)* | `7.300%` | `18.001%` *(ex-SC)* | `23.277%` *(ex-SC)* | ₱42,700.00 | **NO** | **`eligible`** (Note: unchecked equity retention) |
| 6 | Combined `service_fee=15k + filing_fee=5k + insurance=5k` | ₱25,000.00 | `25.000%` | `47.484%` *(>16.351%)* | `54.626%` *(>16.351%)* | ₱73,000.00 | **NO** | **`eligible`** (FAIL) |
| 7 | `customDeductions`: `[{ label: 'Extra Cooperative Fee', category: 'release', amount: 15000 }]` | ₱22,300.00 | `22.300%` | `41.921%` *(>16.351%)* | `48.698%` *(>16.351%)* | ₱75,700.00 | **NO** | **`eligible`** (FAIL) |
| 8 | `outstanding_balance = ₱96,000` (pushes `netProceeds` negative) | ₱7,300.00 | `7.300%` | `18.001%` | `23.277%` | −₱5,300.00 | **NO** | `ineligible` *(only via `NET_PROCEEDS_BELOW_MIN:block`, not fee/EIR guard)* |

**Live REST API & SQLite Persistence Proof (`POST /api/loans/assessments` in isolated temp DB):**
- Sending `deductionOverrides: { service_fee: 15000 }` on `LEGACY-REGULAR-APDS` (`₱100,000`, 24m) returned **`HTTP 201`**, persisted SQLite row `{ id: 1, assessment_code: "LA-2026-0001", gross_amount: 100000, net_proceeds: 81700, decision_status: "eligible" }`, and logged `policyChecks: ["AGE_TERM_CAP:pass", "DEPED_RATE_OK:pass", "APDS_NTHP_PASS:pass", "NET_PROCEEDS_OK:pass"]`.
- **Root Cause (`src/lib/loanCalculatorEngine.ts:1439`):** Validator inspects static `product.serviceFeePercent > 6.0` instead of effective overridden/custom charges and computed borrower EIR. Every overrideable fee key (`service_fee`, `filing_fee`, `insurance`, `fixed_fee`) and every ad-hoc `customDeductions` release fee bypasses compliance validation entirely.

---

## 8. REASSESSMENT OF `QA-B-016` — TAKE-HOME-PAY & LOANABLE-AMOUNT VALIDATION

**Verdict:** **UPHELD & REFINED (Medium — Confirmed Software Defect).**

### 8.1 Confirmed Calculation Sequence for DepEd ₱5,000 GAA NTHP Floor
- **Deducted from Monthly DepEd Payroll (MUST be counted against ₱5,000 NTHP floor):**
  - Contractual monthly amortization (`basePmt`).
  - Any mandatory monthly surcharge (`monthlyPaymentSurcharge` AND `monthlySurchargePercent`, if retained by cooperative/DepEd policy).
  - $\text{Post-Deduction NTHP} = \text{Monthly Net Pay} - (\text{Base Monthly Amortization} + \text{Fixed Monthly Surcharge} + \text{Percent Monthly Surcharge}) \ge ₱5,000.00$.
- **NOT Deducted from Monthly DepEd Payroll (MUST NOT reduce NTHP capacity, MUST be displayed separately as $t=0$ OTC cash requirement):**
  - Filing Fee (`₱50`/`₱100`, one-time OTC at release).
  - MRI (`0.60%/yr × years`, one-time OTC at release).
  - Service Fee (`6.00%`, deducted from $t=0$ proceeds).

### 8.2 Independent Oracle Verification Matrix (`audit-b5-apds-revalidation.ts`)

| Scenario | App Suggested Loanable Amount | Independent Oracle Max Loanable Amount | App Monthly Payment at Suggestion | App Post-Deduction NTHP | App Decision at Own Suggestion | Separate $t=0$ OTC Cash Needed (Filing + MRI) | Result |
|---|---:|---:|---:|---:|---|---:|---|
| Default APDS (`₱200` fix), Net Pay `₱5,000`, 12m | ₱0 | ₱0 | ₱0.00 | ₱5,000.00 | N/A | ₱0 | **PASS** |
| Default APDS (`₱200` fix), Net Pay `₱5,200`, 12m | ₱0 | ₱0 | ₱0.00 | ₱5,200.00 | N/A | ₱0 | **PASS** |
| Default APDS (`₱200` fix), Net Pay `₱10,000`, 12m | ₱55,000 | ₱55,000 | ₱4,971.66 | ₱5,028.34 | `eligible` | ₱430 (`₱100` + `₱330`) | **PASS** (NTHP math; OTC hidden) |
| Default APDS (`₱200` fix), Net Pay `₱15,000`, 12m | ₱112,000 | ₱112,000 | ₱9,916.83 | ₱5,083.17 | `eligible` | ₱772 (`₱100` + `₱672`) | **PASS** (NTHP math; OTC hidden) |
| Default APDS (`₱200` fix), Net Pay `₱15,000`, 84m | ₱596,000 | ₱596,000 | ₱9,989.92 | ₱5,010.08 | `eligible` | **₱25,132** (`₱100` + `₱25,032`) | **PASS** (NTHP math; high OTC liquidity not shown separately!) |
| APDS (`₱0` surcharge), Net Pay `₱15,000`, 12m | ₱115,000 | ₱115,000 | ₱9,977.10 | ₱5,022.90 | `eligible` | ₱790 (`₱100` + `₱690`) | **PASS** |
| **APDS (`monthlySurchargePercent = 1.0%`, `₱0` fix), Net Pay `₱15,000`, 12m** | **₱115,000** | **₱103,000** | **₱11,127.10** | **₱3,872.90** *(−₱1,127.10 below floor!)* | **`ineligible`** (`APDS_NTHP_BREACH`) | ₱718 (`₱100` + `₱618`) | **FAIL (`QA-B-016`)** |
| **APDS (`monthlySurchargePercent = 0.5%` + `₱200` fix), Net Pay `₱20,000`, 36m** | **₱460,000** | **₱398,000** | **₱17,269.59** | **₱2,730.41** *(−₱2,269.59 below floor!)* | **`ineligible`** (`APDS_NTHP_BREACH`) | ₱7,264 (`₱100` + `₱7,164`) | **FAIL (`QA-B-016`)** |

**Key Observations:**
1. Fixed `monthlyPaymentSurcharge` (`₱200/mo`) **is** properly subtracted in `computeSuggestedLoanableAmount()` (`line 717`), so default APDS suggestions do not breach the ₱5,000 NTHP floor.
2. However, `monthlySurchargePercent` **is completely ignored** in `computeSuggestedLoanableAmount()` (`lines 709-729`), producing invalid loanable suggestions that immediately fail `APDS_NTHP_BREACH` (`₱3,872.90` and `₱2,730.41` remaining NTHP).
3. On long-term loans (e.g., `₱596,000` over 84 months), separate $t=0$ OTC cash required (`₱25,132.00` for MRI + Filing Fee) is substantial; because the app currently subtracts MRI/Filing Fee from proceeds rather than presenting them as separate OTC cash due, staff cannot accurately advise borrowers on counter cash needed at release.

---

## 9. REMAINING COMPLIANCE QUESTIONS REQUIRING MANAGEMENT / CREDIT COMMITTEE CONFIRMATION

| Ref ID | Open Compliance / Policy Question | Financial / Regulatory Impact | Required Decision Owner |
|---|---|---|---|
| **`QA-B-C1`** | **Is the `₱200.00/mo` `monthlyPaymentSurcharge` on `LEGACY-REGULAR-APDS` an active QPSTEMPC APDS policy charge, or a legacy config error?** | If active, it pushes borrower EIR to `13.79%`–`32.01%`, breaching DepEd DO 020 s. 2026 EIR ceilings (`12.310%`–`21.091%`) on every term and loan size even with Filing Fee & MRI excluded. | Credit Committee + Compliance / Legal |
| **`QA-B-C2`** | **Under DepEd Order No. 020, s. 2026 and QPSTEMPC's APDS Terms & Conditions / Accreditation Agreement, is the OTC Filing Fee (`₱50`/`₱100`) included in the `6.000%` one-time other-charge cap & EIR, or separately exempted?** | Because the `6.000%` Service Fee uses 100% of the cap, including Filing Fee pushes upfront charges to `6.033%`–`6.100%` and EIR `+0.013%`–`+0.245%` over DepEd ceilings (requiring either lowering Service Fee slightly, waiving Filing Fee on APDS, or documenting written DepEd exemption). | Legal / Compliance Officer |
| **`QA-B-C3`** | **Under DepEd Order No. 020, s. 2026 and BSP/RA 3765 Truth-in-Lending rules, is OTC MRI (`0.60%/yr`) treated as exempt third-party pass-through insurance or included in the `6.000%` other-charge / EIR ceiling?** | If included, total charges reach `6.70%`–`10.30%` and EIR rises `+1.59%`–`+1.74%` above ceiling. Even if excluded from the 6% lender fee cap as third-party pass-through insurance, confirm Truth-in-Lending disclosure formatting. | Legal / Compliance Officer + Insurer Partner |
| **`QA-B-C4`** | **For APDS loans, is the `2.00%` Share Capital Build-Up (and new-member / ≥₱500k share-capital shortfall) deducted from loan proceeds or collected separately OTC, and how should it appear in the Member Portal estimator?** | Determines whether Member Portal "Estimated Loan Proceeds" on a `₱100,000` APDS loan shows `₱94,000` (after 6% SF only) or `₱92,000` (after 6% SF + 2% member equity retention), and confirms APDS compliance with DepEd rules on non-loan deductions from proceeds. | Credit Committee + Management |
| **`QA-B-C5`** | **Should the Member Portal Loan Estimator retain "Est. Net Proceeds" after Service Fee (without showing the 6% line item) or show "Estimated Proceeds Before Applicable Charges" alongside the approved disclosure?** | Ensures member-facing UI neither exposes internal fee formulas nor misleads members about net disbursement. | Management + Product Owner |

*(Prior Stage B policy items `QA-B-P1` Car Loan dual service fee, `QA-B-P2` 10-month Share Capital advance interest, and `QA-B-P3` persisting `ineligible` loan assessments remain open for Credit Committee confirmation.)*

---

## 10. FINAL CLASSIFICATION SUMMARY OF APDS AUDIT ISSUES

| Classification Category | Issue ID(s) | Exact Determination |
|---|---|---|
| **Confirmed Software Defects** | **`QA-B-002A` (High)**, **`QA-B-002C` (High — engine gap)**, **`QA-B-003` (High)**, **`QA-B-018` / `QA-B-002B` (Medium)**, **`QA-B-016` (Medium)**, **`QA-B-015` (Medium)**, **`QA-B-017` (Low)** | (1) `loanCalculatorEngine.ts` falsely deducts OTC Filing Fee & MRI from loan proceeds (`QA-B-002A`); (2) Engine omits EIR computation and DO 020 s. 2026 term-specific EIR ceiling enforcement (`QA-B-002C`); (3) Manual `deductionOverrides` (`service_fee`, `filing_fee`, `insurance`, `share_capital`) and `customDeductions` completely bypass APDS fee & EIR validation, persisting `decisionStatus: "eligible"` in SQLite (`QA-B-003`); (4) `PortalLoanEstimatorPage.tsx` exposes itemized internal fee breakdown, falsely deducts OTC fees from proceeds, and omits approved disclosure text (`QA-B-018`); (5) `computeSuggestedLoanableAmount()` ignores `monthlySurchargePercent`, producing ineligible NTHP-breaching suggestions (`QA-B-016`); (6) Diminishing schedule-vs-summary `₱0.01–₱0.02` drift (`QA-B-015`) & APDS alternative suppression (`QA-B-017`). |
| **Confirmed Mathematical Errors** | **`QA-B-015` (Medium)**, **`QA-B-016` (Medium)**, **`QA-B-002A` (High — net proceeds equation)** | (1) `netProceeds` equation subtracts OTC items (`Filing Fee`, `MRI`) that are not proceeds deductions; (2) `computeSuggestedLoanableAmount()` omits `monthlySurchargePercent` term from denominator `(pmtFactor + pctSurcharge/100)`; (3) Diminishing `totalScheduledInterest` uses `PMT * n - P` instead of `SUM(schedule.interestPayment)`, causing `₱0.01`–`₱0.02` discrepancy. *(Core diminishing PMT formula itself is mathematically exact.)* |
| **Potential Regulatory Violations** | **`QA-B-002C` — `₱200/mo` APDS Surcharge (High)**; **Conditional:** OTC Filing Fee & OTC MRI if non-exempt | Hardcoded `monthlyPaymentSurcharge: ₱200` on `LEGACY-REGULAR-APDS` raises borrower EIR to `13.79%`–`32.01%`, exceeding DepEd Order No. 020, s. 2026's statutory EIR ceilings (`12.310%`–`21.091%`) across every term and principal tested, even before considering Filing Fee or MRI. |
| **Policy Ambiguities** | **`QA-B-C4`**, **`QA-B-C5`**, **`QA-B-P1`**, **`QA-B-P2`**, **`QA-B-P3`** | Share capital build-up collection channel on APDS (`QA-B-C4`), exact member-facing proceeds figure definition (`QA-B-C5`), Car Loan dual service fee (`QA-B-P1`), 10-month Share Capital advance interest (`QA-B-P2`), and persistence policy for `ineligible` assessments (`QA-B-P3`). |
| **Items Requiring Legal / Compliance Confirmation** | **`QA-B-C1`**, **`QA-B-C2`**, **`QA-B-C3`**, **`QA-B-C4`** | Authoritative legal/DepEd-annex confirmation of: (1) permissibility/removal of `₱200/mo` APDS surcharge; (2) inclusion vs. exemption of OTC Filing Fee (`₱50`/`₱100`) in DepEd's `6.000%` other-charge & EIR ceilings; (3) inclusion vs. third-party pass-through exemption of OTC MRI (`0.60%/yr`) in DepEd's `6.000%` / EIR ceilings; (4) permissibility of deducting 2% share capital retention from APDS proceeds. |
