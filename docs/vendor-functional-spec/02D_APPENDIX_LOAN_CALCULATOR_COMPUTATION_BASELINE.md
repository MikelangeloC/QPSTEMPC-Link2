# Document 2 (Appendix): Loan Calculator Computation Rules, Formulas, and Reference Product Baseline

- **Project:** QPSTEMPC LINK (Member Communication and Support System)
- **Prepared for:** Quezon Public School Teachers and Employees Multi-Purpose Cooperative (QPSTEMPC)
- **Section:** Document 2 of 10 (Appendix to Module `C1` Loan Calculator and Module `C2` Loan Product Information)
- **Baseline Status:** **Reference Computation Baseline (Subject to Final Management & Board Validation)**

---

## Governance Note on Baseline Figures

All formulas, calculation methods, policy thresholds, fee rules, age-to-term limits, and the 25-product loan catalog in this Appendix serve as QPSTEMPC's **Reference Computation Baseline (Subject to Final Management & Board Validation)**.

- **Implementation Requirement:** Every computation method, fee rule, policy check, and public/internal separation rule documented below must be implemented as configurable parameters controlled through the Module `C2` approval workflow (Loans Department Draft -> Credit Risk Review -> Authorized Management Approval). Interest rates, loan caps, fee amounts, share capital percentages, and policy floors must not be hardcoded.
- **Policy Validation (`TBD-09`):** All numeric values and product entries listed here are reference baseline figures that require formal verification and sign-off against the official Board-approved QPSTEMPC Loan Policy prior to production rollout.

---

## 2D.1 Separation Between the Two Loan Calculation Tools

Module `C1` provides two separate calculators backed by one governed product catalog and shared mathematical engine:

1. **Internal Staff Loan Calculator** (Restricted to authorized Loans Department staff, Credit Risk, and Authorized Management)
   - Evaluates complete borrower scenarios using borrower age, borrower category, monthly net pay, existing share capital, existing loan payoffs (for renewals or reloans), and product-specific inputs (such as vehicle price/down payment or bonus base amounts).
   - Computes itemized release deductions, separate Over-the-Counter (OTC) charges, estimated net release proceeds, net cash after OTC charges, period-by-period amortization schedules, dual-scenario Effective Interest Rate (EIR) figures, DepEd APDS and GAA Net Take-Home Pay (NTHP) checks, share-capital offset guidance, reassessment timing estimates, and alternative loan suggestions.
   - Supports authorized staff deduction overrides (retaining the original system-computed amount alongside the override), custom ad-hoc deduction lines, side-by-side multi-term comparisons, and printable assessment worksheets.

2. **Public / Member Loan Estimator** (Open to Guests, Unverified Members, and Verified Kamay-ari)
   - Works strictly as a context-free estimator accepting only Selected Loan Product, Requested Loan Amount, Repayment Term, and an indicative start date.
   - Does not collect or apply monthly net pay, borrower age, existing share capital, or existing loan balances.
   - Displays indicative monthly amortization, indicative net proceeds under simplified public charge rules, an indicative repayment schedule, side-by-side term comparisons, and a mandatory non-binding disclosure notice.

---

## 2D.2 Statutory Ceilings and General Cooperative Loan Rules
*(Reference Computation Baseline, Subject to Final Management & Board Validation)*

### 2D.2.1 DepEd APDS and GAA Reference Ceilings

For loans processed under the Department of Education Automatic Payroll Deduction System (DepEd APDS), the reference baseline reflects **DepEd Order No. 020, s. 2026** and the annual General Appropriations Act (GAA) Net Take-Home Pay rule (configurable for future issuances):

| Statutory Parameter | Reference Baseline Value | Applicability |
| :--- | :---: | :--- |
| Maximum APDS Repayment Term | **84 months (7 years)** | All APDS loan products, all borrower categories |
| Mandatory GAA Net Take-Home Pay (NTHP) Floor | **₱5,000.00 / month** | Non-waivable residual monthly net pay after APDS amortization |
| Maximum Upfront Service / Other Charge Ceiling | **6.00% of Gross Loan** | APDS loan products |
| Maximum Annual Diminishing Interest Rate (Up to 12 Months) | **7.500% per annum** | APDS loans with term `<= 12` months |
| Maximum Annual Diminishing Interest Rate (13 to 24 Months) | **9.000% per annum** | APDS loans with term `13 to 24` months |
| Maximum Annual Diminishing Interest Rate (25 to 84 Months) | **9.660% per annum** | APDS loans with term `25 to 84` months |
| Operational Compliance Notices | Mandatory | No loan splitting to bypass ceilings; written Authority to Deduct and borrower loan-literacy briefing required prior to release |

### 2D.2.2 General Cooperative Policy Parameters
*(Reference Computation Baseline, Subject to Final Management & Board Validation)*

| Policy Parameter | Reference Baseline Value | Operational Meaning |
| :--- | :---: | :--- |
| Regular Loan Minimum Net Proceeds | **₱15,000.00** | Default minimum net release proceeds for Regular Loans (unless overridden per product) |
| Other Loan Minimum Net Proceeds | **₱3,000.00** | Default minimum net release proceeds for non-regular loans (Savings Deposit is exempt) |
| APDS Minimum Net Proceeds Floor | **₱5,000.00** | Product-level minimum net release proceeds for Regular Loan - APDS |
| Global Maximum Suggested Loan Cap | **₱3,000,000.00** | System-wide ceiling applied to suggested maximum loanable amounts |
| Initial Share Capital Retention Rate (New Member) | **2.00% of Gross Loan** | Applied when borrower existing share capital is `₱0.00` on applicable products |
| Initial Share Capital Minimum Deduction (New Member) | **₱3,800.00** | Floor for new-member share capital retention (greater of `2.00%` or `₱3,800.00`) |
| Regular Share Capital Build-Up Rate (Existing Member) | **2.00% of Gross Loan** | Default ongoing share capital retention for existing members on Regular Loans |
| Regular Share Capital Maximum Rate Cap | **6.00% of Gross Loan** | Upper limit on product-level regular share capital retention rate |
| High-Loan Share Capital Threshold | **₱500,000.00** | Gross loan threshold requiring minimum share capital standing |
| Minimum Required Share Capital at High-Loan Threshold | **₱50,000.00** | Required share capital when gross loan `>= ₱500,000.00`; shortfall is deducted if existing share capital is below this level |
| Default Share Capital Offset Retained Minimum | **₱35,000.00** | Minimum share capital that must remain intact when evaluating offset guidance |
| Default Maximum Borrower Age for Offset Guidance | **55 years old** | Maximum age at which share-capital offset guidance is displayed |
| Global Credit Life Insurance / MRI Rate | **0.60% of Gross Loan** | Charged once regardless of loan term and collected separately Over the Counter (OTC) |
| Global Car Loan Service Fee Add-On | **6.00% of Gross Loan** | Applied alongside the Car Loan product service fee (`5.00%`) |
| Default Processing / Notarial Fee | **₱500.00** | Default fallback amount when a fixed or threshold processing fee applies |
| Default Bonus Additional Deduction | **₱50.00** | Fixed additional deduction applied to eligible Bonus Loans |
| Default Suggested Loanable Allowance Buffer | **₱500.00** | Safety buffer subtracted from computed suggested loanable amount on applicable products |

---

## 2D.3 Rounding, Reconciliation, and Rate Lookup Rules

1. **Currency Rounding:** All monetary outputs (monthly payments, monthly interest, monthly principal, itemized deductions, net proceeds, and totals) round to two decimal places (`₱0.01`) using standard half-up rounding.
2. **Schedule Reconciliation:** For amortizing products, summary Total Interest and Total Repayment are summed directly from the rounded rows of the amortization schedule. On the final installment, principal adjusts to clear the exact remaining balance to `₱0.00` so the schedule and summary totals always match to the centavo.
3. **Installment Dates:** Scheduled due dates advance one calendar month per period from the selected start date (defaulting to the current date if not specified).
4. **Effective Annual Rate Resolution:** The engine resolves the annual interest rate in this order:
   - First, the product's term-specific annual rate for the selected number of months (if configured);
   - Otherwise, the product's default annual interest rate;
   - For **APDS Diminishing** products, if the resolved rate exceeds the DepEd APDS statutory cap for that term (`7.500%` for `<= 12m`, `9.000%` for `13 to 24m`, `9.660%` for `25 to 84m`), the system records a compliance warning and caps the computation rate at the statutory ceiling.

---

## 2D.4 Mathematical Formulas for the Six Calculation Methods
*(Reference Computation Baseline)*

Variables used below:
- `P` = Gross Loan Amount (in Philippine Pesos)
- `n` = Repayment Term in months
- `R` = Effective Annual Interest Rate as a percentage (for example, `9.66` for `9.66%`)
- `r` = Monthly Interest Rate = `(R / 100) / 12`
- `S_fixed` = Fixed Monthly Surcharge (in `₱`, default `₱0.00`)
- `S_pct` = Percentage Monthly Surcharge = `round(P * (Monthly Surcharge % / 100))`
- `S_total` = Total Monthly Surcharge = `S_fixed + S_pct` (applies to amortizing loans only)

### Method 1: APDS Diminishing Balance
Used by DepEd APDS loan products (such as *Regular Loan - APDS*). Annual rate `R` is validated and capped against DepEd DO 020, s. 2026 ceilings.

- **Monthly Amortization:**
  - If `r = 0`: `Monthly Amortization = round(P / n)`
  - If `r > 0`:
    ```
    Monthly Amortization = round( P * [ r * (1 + r)^n ] / [ (1 + r)^n - 1 ] )
    ```
- **Monthly Schedule Loop (for each month `t = 1` to `n`):**
  - `Interest_t = round(Remaining Balance * r)`
  - For months `t = 1` to `n - 1`: `Principal_t = round(Monthly Amortization - Interest_t)` and `Payment_t = round(Principal_t + Interest_t)`
  - For final month `t = n`: `Principal_n = Remaining Balance` and `Payment_n = round(Principal_n + Interest_n)`
  - `Ending Balance_t = max(0, round(Remaining Balance - Principal_t))`
- **Summary Totals:**
  - `Total Monthly Payment = round(Monthly Amortization + S_total)`
  - `Total Interest = sum of Interest_t for t = 1..n`
  - `Total Repayment = (sum of Payment_t for t = 1..n) + round(S_total * n)`

### Method 2: Standard Diminishing Balance
Uses the exact diminishing-balance formula and monthly schedule loop from Method 1, without applying DepEd APDS interest-rate or upfront-charge caps.

### Method 3: Tiered Share-Capital Diminishing Balance (Regular Loan - DP)
Uses the diminishing-balance formula from Method 1 with a two-tier annual rate based on the member's existing share capital:
- **Tier 1 Rate** (Reference Baseline: `8.00% p.a.`): Applies when `Existing Share Capital > 0` and `P <= Existing Share Capital`.
- **Tier 2 Rate** (Reference Baseline: `12.00% p.a.`): Applies when `Existing Share Capital = 0` or `P > Existing Share Capital`.

### Method 4: Flat Rate / Add-On Interest
Used by non-APDS amortizing loans (such as *Regular Loan - VSATM*, *Regular Loan - PDC*, *Emergency Loan*, *Housing Loan*, *Car Loan*, and *Motorcycle Loan*).

```
Total Interest       = round( P * (R / 100) * (n / 12) )
Monthly Amortization = round( (P + Total Interest) / n )
Total Monthly Payment = round( Monthly Amortization + S_total )
```

- **Monthly Schedule Loop (`t = 1` to `n`):**
  - Base monthly principal = `round(P / n)`; base monthly interest = `round(Total Interest / n)`.
  - For months `1` to `n - 1`: `Principal_t = base monthly principal`, `Interest_t = base monthly interest`.
  - For final month `n`: `Principal_n = Remaining Balance`, `Interest_n = max(0, round(Total Interest - Cumulative Interest Paid))`, `Payment_n = round(Principal_n + Interest_n)`.

### Method 5: Lump-Sum Maturity Loan
Used by bonus, payroll, and allowance advance loans. Monthly Amortization is `₱0.00` (no monthly installment schedule).

- **Standard Lump-Sum (Maturity Interest):**
  ```
  Total Interest            = round( P * (R / 100) * (n / 12) )
  Total Payable at Maturity = round( P + Total Interest + Bonus Additional Deduction )
  ```
- **Date-Based Advance Interest (Pro-Rated to Cycle End Date):**
  - Used by bonus and allowance products with a scheduled payout cycle end date (for example, May 15 for Midyear Bonus, November 15 for Year-End Bonus / Cash Gift, April 15 for Clothing, June 15 for Chalk Allowance, December 15 for SRI / PEI).
  - If the cycle end date for the current year has already passed relative to the loan start date, the end date rolls forward to the following calendar year.
  - `Days = calendar days from Start Date to Resolved End Date` (minimum `1` day).
  ```
  Upfront Advance Interest  = round( P * (R / 100) * (Days / 365) )   [deducted from proceeds]
  Total Payable at Maturity = round( P + Bonus Additional Deduction )
  ```
  *(Advance interest deducted at release is not charged again at maturity.)*

### Method 6: Non-Amortizing / No Amortization
Used by *Special Benefit Loan* and *Savings Deposit*. Monthly Amortization is `₱0.00` (no monthly schedule).

```
Total Interest = round( P * (R / 100) * (n / 12) )
Total Payable  = round( P + Total Interest )
```

### Special Rule: 10-Month Upfront Advance Interest (Share Capital Loan)
When the **10-month term** is selected on *Share Capital Loan* (or any product enabled for 10-month advance interest):
- **Upfront Advance Interest:** `round(P * (R / 100))` is deducted upfront from loan release proceeds (for example, `8.00%` of gross loan).
- **Monthly Installments:** Principal-only repayment of `round(P / 10)` per month (final month clears any centavo remainder), plus any applicable monthly surcharge.
- **Scheduled Monthly Interest:** `₱0.00` on every monthly row so interest is not double-charged.

---

## 2D.5 Gross Amount Rules, Age-Based Term Caps, and Suggested Loanable Amounts

### 2D.5.1 Gross Loan Amount Input Rules

| Input Rule | Behavior | Example Products |
| :--- | :--- | :--- |
| User-Entered | Staff or member enters desired gross loan amount | Regular Loans, Share Capital Loan, Emergency, Housing, Motorcycle |
| Fixed Amount | Locked to the product's fixed gross amount | Chalk Allowance (`₱5,000`), Cash Gift (`₱5,000`), Clothing (`₱7,000`), PEI (`₱5,000`), SRI (`₱20,000`) |
| Vehicle / Car Financing | `Gross Loan = max(0, round(Vehicle Unit Price - Down Payment))`, default Down Payment `20%` (configurable `0% to 90%`) | Car Loan |
| Bonus + Cash Gift | `Gross Loan = Base Bonus Amount + Cash Gift Component` (Cash Gift default `₱5,000.00`) | Year-End Bonus + Cash Gift Loan |
| Bonus / PBB Entry | Staff enters eligible bonus or PBB gross amount with applicable bonus deduction | Extra/Extreme/Midyear/Year-End Bonus Loans, PBB Loan |

### 2D.5.2 Borrower Age and Eligible Term Limits (Internal Calculator)

1. **Minimum Age:** Borrowers under **18 years old** are ineligible; no terms are offered and a blocking validation message is shown.
2. **Age-Based Term Cap** (Applies to *Regular Loan - APDS*, *Regular Loan - VSATM*, and *Regular Loan - PDC*):

| Borrower Age (Years) | Maximum Eligible Term |
| :---: | :---: |
| 18 to 53 | Up to 84 months (subject to product and category rules) |
| 54 | Up to 72 months |
| 55 | Up to 60 months |
| 56 | Up to 48 months |
| 57 | Up to 36 months |
| 58 | Up to 24 months |
| 59 and above | Up to 12 months |

3. **Additional Term Rules:**
   - **72- and 84-Month Regular Loan Minimum:** Terms of 72 or 84 months on Regular Loans require a Gross Loan Amount of at least **₱100,000.00**.
   - **Share Capital Loan Cap:** Maximum term is strictly **60 months** (and always includes the 10-month advance-interest term).
   - **Extended Terms Above 84 Months (96, 108, 120 Months):**
     - APDS products are capped at **84 months** for all borrower categories.
     - *Savings Deposit* allows 1 to 120 months for all members.
     - All other products offering terms above 84 months (such as *Housing Loan*, *Regular Loan - VSATM*, and *Regular Loan - PDC*) restrict terms above 84 months to **Employee** and **Officer** borrower categories.

### 2D.5.3 Suggested Maximum Loanable Amount Formulas (Internal Calculator)

1. **APDS Capacity Rule (*Regular Loan - APDS*):**
   - `Available Monthly Capacity = Monthly Net Pay - ₱5,000.00 (GAA Floor) - S_fixed`
   - If `Available Monthly Capacity <= 0`, suggested amount is `₱0.00`.
   - Otherwise:
     ```
     If r > 0:  Factor = [ r * (1 + r)^n ] / [ (1 + r)^n - 1 ] + (Monthly Surcharge % / 100)
     If r = 0:  Factor = (1 / n) + (Monthly Surcharge % / 100)

     Raw Capacity      = Available Monthly Capacity / Factor
     Floored Capacity  = floor(Raw Capacity / 1,000) * 1,000
     Suggested Maximum = max(0, Floored Capacity - Product Allowance)
     ```
   - Bounded by the product maximum (if set) and the Global Maximum Cap (`₱3,000,000.00`).

2. **Share-Capital Multiplier Rule (*Regular Loan - DP*, *Share Capital Loan*):**
   - `Multiplier Cap = floor((Existing Share Capital * Multiplier) / 100) * 100`, using **3.0x** for *Regular Loan - DP* and **0.9x (90%)** for *Share Capital Loan*, minus any configured product allowance, bounded by the product maximum and Global Maximum Cap.

3. **Payment-Backed Suggestions Rule (*Regular Loan - VSATM*, *Regular Loan - PDC*, *Share Capital Loan*):**
   - Uses `(Monthly Net Pay - S_fixed)` divided by the product's per-peso monthly payment factor:
     - Flat Rate: `[1 + (R / 100) * (n / 12)] / n + (Monthly Surcharge % / 100)`
     - 10-Month Advance Interest: `(1 / 10) + (Monthly Surcharge % / 100)`
     - Diminishing Balance: standard PMT factor + `(Monthly Surcharge % / 100)`
   - Rounded down to the nearest `₱1,000.00`, minus product allowance (`₱500.00`), capped at the product maximum and Global Maximum Cap (and for *Share Capital Loan*, also capped at `0.9x` existing share capital).

4. **Fixed Cap / General Product Ceiling Rule (*Emergency*, *Fast*, *Loyalty*, *Hardship*, *Bonus*, *Allowance*, *Housing*, *Car*, *Motorcycle*, *Savings Deposit*):**
   - Uses the product's configured maximum or fixed amount rather than estimating from monthly net pay alone.

---

## 2D.6 Proceeds-Deducted Charges vs. Separate Over-the-Counter (OTC) Charges

The calculator separates charges deducted from loan proceeds from charges collected separately over the counter. OTC items must **not** be subtracted from loan proceeds or counted twice.

### 2D.6.1 Channel 1: Deducted from Loan Proceeds (Release and Payoff Items)

| Charge Item | Computation Rule (Reference Baseline) |
| :--- | :--- |
| **1. Service / Upfront Charge** | **Standard Percentage:** `round(P * Service Fee % / 100)` (APDS capped at `6.00%`).<br>**Fixed Service Fee:** Configured fixed amount (if set).<br>**Car Loan Dual Service Fee:** Product Car Service Fee (`5.00%` of gross) plus Global Car Service Fee (`6.00%` of gross). |
| **2. Processing / Notarial Fee** | **None:** `₱0.00`.<br>**Fixed:** Configured fixed amount (default `₱500.00`).<br>**Threshold:** `₱0.00` when `P < Threshold`; configured above-threshold fee (`₱500.00` baseline) when `P >= Threshold` (reference threshold `₱50,000.00`). |
| **3. Share Capital Retention / Build-Up** | Depends on product rule:<br>- **None:** `₱0.00`.<br>- **Fixed Rate:** `round(P * Product Retention % / 100)` (e.g., `1.00%` for Emergency, Fast, Loyalty, Motorcycle).<br>- **Regular Loan / Share Capital Loan:**<br>&nbsp;&nbsp;1. *New Member (`Existing Share Capital = ₱0`)*: `max(round(P * 2.00%), ₱3,800.00)`.<br>&nbsp;&nbsp;2. *High-Loan Standing (`P >= ₱500,000` and `Existing Share Capital < ₱50,000`)*: Exact shortfall `round(₱50,000.00 - Existing Share Capital)` (not capped by the `6.00%` regular build-up cap).<br>&nbsp;&nbsp;3. *Existing Member on Regular Loan*: `round(P * min(Product Retention %, 6.00%))` (baseline `2.00%`). Existing members on Share Capital Loan who already satisfy the high-loan rule incur `₱0.00` build-up. |
| **4. Upfront Advance Interest** | - **10-Month Share Capital Loan:** `round(P * (R / 100))`.<br>- **Date-Based Lump-Sum Loans:** `round(P * (R / 100) * (Days / 365))`. |
| **5. Outstanding Loan Payoffs (Renewals)** | Either itemized multi-loan payoff rows (summing `Principal + Accrued Interest + Penalty + Other Charges` per existing loan) or a single consolidated existing loan balance payoff. |
| **6. Staff Overrides and Custom Deductions (Internal Only)** | Authorized Loans staff may override any computed deduction (both the original system figure and the override remain visible) and add custom release or payoff lines with descriptions. |

### 2D.6.2 Channel 2: Collected Separately Over the Counter (Not Deducted from Proceeds)

| OTC Charge | Computation Rule (Reference Baseline) |
| :--- | :--- |
| **1. Filing Fee (OTC)** | - **None:** `₱0.00`.<br>- **Fixed:** Configured fixed amount (`₱1,000.00` for Housing, Car, and Motorcycle Loans).<br>- **Threshold (Default):** **`₱50.00`** when `P <= ₱50,000.00`; **`₱100.00`** when `P > ₱50,000.00`. |
| **2. Credit Life Insurance / MRI (OTC)** | - Fixed **`0.60%` of Gross Loan Amount** (`round(P * 0.006)`), charged once regardless of repayment term.<br>- Applies when product rule is **Always** (Regular APDS/VSATM/PDC, Housing, Car, Motorcycle) or **Above Minimum** with `P >= ₱20,000.00` (Regular Loan - DP, Share Capital Loan). |

### 2D.6.3 Net Proceeds and Net Cash Summary Formulas

```
Total Proceeds Deductions = Total Release Deductions + Total Outstanding Payoffs
Estimated Net Proceeds    = round( Gross Loan Amount - Total Proceeds Deductions )
Total OTC Charges         = Filing Fee (OTC) + Credit Life Insurance / MRI (OTC)
Net Cash After OTC        = round( Estimated Net Proceeds - Total OTC Charges )
```

---

## 2D.7 Dual-Scenario Effective Interest Rate (EIR / IRR) Transparency

For amortizing loans in the Internal Staff Loan Calculator, the system calculates Effective Interest Rate (EIR) metrics to support management review and DepEd DO 020, s. 2026 transparency. It solves for the monthly internal rate of return `r_m` where the present value of scheduled monthly payments equals the initial net cash flow `CF_0`:

```
CF_0 - Sum[ Payment_t / (1 + r_m)^t  for t = 1..n ] = 0
```

From `r_m`, the worksheet displays:
- **Monthly IRR:** `r_m * 100%`
- **Nominal Annualized IRR:** `(12 * r_m) * 100%`
- **Effective Annual Rate (EAR):** `((1 + r_m)^12 - 1) * 100%`

Because regulatory treatment of separate OTC charges and member equity retention requires formal legal confirmation, two scenarios are displayed side by side:

| Scenario | Upfront Cash Flow Base (`CF_0`) | Purpose |
| :--- | :--- | :--- |
| **Scenario A (Proceeds Financing Charges Only)** | `Gross Loan - Proceeds-Deducted Financing Charges` (Service Fee, Processing Fee, Advance Interest; excludes OTC Filing Fee, OTC MRI, Share Capital Build-Up, and Renewal Payoffs) | Reflects financing charges withheld directly from proceeds |
| **Scenario B (All Mandatory Borrowing Costs)** | `Gross Loan - (Scenario A Charges + OTC Filing Fee + OTC MRI + Share Capital Build-Up)` (excludes Renewal Payoffs of prior loans) | Conservative upper-bound view including OTC charges and equity retention |

Both scenarios are displayed for transparency only. Final legal interpretation of statutory EIR inclusions remains **Pending Management / Legal Confirmation** and must not trigger an automated hard block.

---

## 2D.8 Internal Policy Checks and Counseling Guidance

### 2D.8.1 Policy Checks

| Check | Trigger Condition and Result |
| :--- | :--- |
| Borrower Minimum Age | **Block** if borrower age `< 18` years. |
| Age-Based Term Cap | **Block / Warning** if selected term exceeds the age cap table (§2D.5.2) on applicable Regular Loans. |
| Extended Term Category | **Block** if term `> 84` months on non-Savings Deposit products for non-Employee/Officer borrowers, or `> 84` months on any APDS product. |
| Product Amount Bounds | **Warning / Block** if Gross Loan `< Product Min` or `> Product Max` (or exceeds `₱3,000,000` global cap where applicable). |
| Regular Loan 72/84-Month Minimum | **Warning / Block** if Regular Loan term is `72` or `84` months and Gross Loan `< ₱100,000.00`. |
| DepEd APDS Rate and Fee Ceilings | **Compliance Flag** if an APDS product's rate exceeds `7.500% / 9.000% / 9.660%` or upfront service charge exceeds `6.00%`. |
| GAA Net Take-Home Pay (NTHP) | `Remaining Net Pay = Monthly Net Pay - Total Monthly Payment`. **Block / Warning** if `Remaining Net Pay < ₱5,000.00`, showing the exact monthly shortfall. |
| Minimum Net Proceeds | **Warning** if `Estimated Net Proceeds < Product Minimum Net Proceeds` (defaults: `₱5,000` APDS, `₱15,000` Regular Loans, `₱3,000` Other Loans; Savings Deposit exempt). |
| Non-Positive Net Proceeds | **Block / Alert** if `Estimated Net Proceeds <= ₱0.00` (for example, when renewal payoffs exceed gross loan). |

### 2D.8.2 Regular Loan Reassessment Timing Estimate

When a Regular Loan yields net proceeds below the product minimum (common during early renewals), the calculator estimates how many months of payments are needed before reapplying:

```
Shortfall                  = Minimum Net Proceeds - Estimated Net Proceeds
Monthly Paydown Proxy      = max( ₱500.00, round(Total Monthly Payment * 0.72) )
Estimated Months to Wait   = max( 1, ceiling(Shortfall / Monthly Paydown Proxy) )
```

### 2D.8.3 Share-Capital Offset Guidance

Shown only when **Offset Guidance** is enabled for the selected product and borrower age is **55 years old or younger** (configurable):
- **Retained Share Capital Minimum:** `₱50,000.00` if `Gross Loan >= ₱500,000.00`; otherwise `₱35,000.00`.
- **Indicative Available Offset:** `max(0, round(Existing Share Capital - Retained Share Capital Minimum))`.

### 2D.8.4 Alternative Product Suggestions and Emergency Loan Note

1. **Alternative Suggestions:** Evaluates active amortizing APDS and Suggestions products against the borrower's monthly net pay, age/term rules, and minimum net proceeds floor to list workable alternatives.
2. **Renewal Exclusion:** When calculating a renewal (`Existing Loan Payoff > ₱0.00` or `Net Proceeds <= ₱0.00`), *Share Capital Loan* is excluded from alternative suggestions.
3. **Emergency Loan Consideration:** When monthly net pay is at the `₱5,000.00` floor or net proceeds are `<= ₱0.00`, the panel displays an advisory noting *Emergency Loan* (`₱5,000.00 to ₱20,000.00` indicative short-term relief) as a possible option (omitted if Emergency Loan is already selected with non-positive proceeds).

### 2D.8.5 Side-by-Side Multi-Term Comparison

Both calculators produce a multi-term comparison table across eligible terms for the chosen product and loan amount, showing Term, Effective Annual Rate, Monthly Payment, Total Interest, Total Deductions, Estimated Net Proceeds, and Total Repayment. The Internal Calculator also includes Remaining Net Pay and NTHP Pass/Fail status.

---

## 2D.9 Public / Member Loan Estimator Isolation Rules

To keep external loan estimates simple, non-binding, and separate from internal underwriting:

1. **Inputs:** Accepts only Loan Product, Requested Loan Amount, Repayment Term, and indicative Start Date. Monthly net pay, borrower age, existing share capital, and existing loan balances are never requested or defaulted.
2. **Public Charge Rules:**
   - **Regular Loan - APDS:** Includes Service / Upfront Charge only (`6.00%`).
   - **Regular Loan - VSATM:** Includes Service Fee (`6.00%`), Filing Fee, Insurance (`0.60%`), Processing/Fixed Fee, and indicative Share Capital Retention at `10.00%` of gross loan.
   - **All Other Products:** Includes proceeds-deducted release charges (service fee, processing fee, advance interest as applicable), excluding borrower-specific share capital standing and separate OTC charges.
3. **Public Checks:** Enforces only product min/max bounds, global cap, minimum net proceeds floor, and DepEd APDS rate/upfront-charge ceilings. NTHP, age caps, share-capital shortfall, and renewal offset checks do not run publicly.
4. **Shared Amortization Math:** Uses the same amortization formulas (§2D.4) and centavo-reconciled schedule rules as the Internal Calculator.
5. **Mandatory Disclosure Text:** Every public estimate, term comparison, schedule, and attached Loan Inquiry estimate (`C8`) must display:
   > *"Please note that applicable loan charges and fees will be applied. Your final loan proceeds and repayment terms will be determined upon actual loan assessment and approval."*

---

## 2D.10 Reference Loan Product Catalog (25 Products)
*(Reference Computation Baseline, Subject to Final Management & Board Validation under `TBD-09`)*

### Category 1: Regular Loans

| # | Product Name | Calculation Method | Amount Range (Min - Max) | Allowed Terms (Months) | Reference Annual Rate(s) | Upfront Release Charges | OTC Charges (Paid Separately) | Share Capital Rule | Key Flags |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | **Regular Loan - APDS** | APDS Diminishing | `₱10,000` - No Fixed Cap (capacity-driven) | `12, 24, 36, 48, 60, 72, 84` (def: 60) | `12m`: **7.50%**<br>`24m`: **9.00%**<br>`36-84m`: **9.66%** | Service Fee: `6.00%`<br>Processing: `₱500` if `>= ₱50k` | Filing: `₱50` (`<= ₱50k`) / `₱100` (`> ₱50k`)<br>MRI: `0.60%` (Always) | Regular Loan (`2.00%` build-up; new-member and `>= ₱500k` rules) | DepEd APDS; `₱5,000` GAA NTHP floor; Min Net `₱5,000`; Age term cap; `72/84m` needs `>= ₱100k`; Renewal and Offset eligible |
| 2 | **Regular Loan - VSATM** | Flat Rate / Add-On | `₱10,000` - `₱250,000` | `12-120` (12m steps; def: 60) | **12.00%** p.a. | Service Fee: `6.00%`<br>Processing: `₱500` if `>= ₱50k` | Filing: `₱50` / `₱100`<br>MRI: `0.60%` (Always) | Regular Loan (`2.00%` + new-member / `>= ₱500k` rules) | Fixed Monthly Surcharge `₱200.00`; Age term cap; `> 84m` Employee/Officer only; `₱500` capacity buffer; Renewal and Offset eligible |
| 3 | **Regular Loan - PDC** | Flat Rate / Add-On | `₱10,000` - No Fixed Cap | `12-120` (12m steps; def: 60) | **12.00%** p.a. | Service Fee: `6.00%`<br>Processing: `₱500` if `>= ₱50k` | Filing: `₱50` / `₱100`<br>MRI: `0.60%` (Always) | Regular Loan (`2.00%` + new-member / `>= ₱500k` rules) | Fixed Monthly Surcharge `₱200.00`; Age term cap; `> 84m` Employee/Officer only; `₱500` capacity buffer; Renewal and Offset eligible |
| 4 | **Regular Loan - DP** | Tiered Share-Capital Diminishing | `₱10,000` - `₱250,000` | `10, 12` (def: 10) | Tier 1 (`<= SC`): **8.00%**<br>Tier 2 (`> SC`): **12.00%** | Service Fee: `6.00%`<br>Processing: `₱500` if `>= ₱50k` | Filing: `₱50` / `₱100`<br>MRI: `0.60%` if `>= ₱20,000` | Regular Loan (`2.00%` + new-member / `>= ₱500k` rules) | Suggested limit up to `3.0x` Existing Share Capital; Renewal and Offset eligible |

### Category 2: Member Equity Loans

| # | Product Name | Calculation Method | Amount Range (Min - Max) | Allowed Terms (Months) | Reference Annual Rate(s) | Upfront Release Charges | OTC Charges (Paid Separately) | Share Capital Rule | Key Flags |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 5 | **Share Capital Loan** | Flat Rate (`10m` = Advance Interest) | `₱5,000` - `₱1,000,000` | `10, 12, 24, 36, 48, 60` (def: 24) | **8.00%** p.a. | Service Fee: `6.00%`<br>Processing: `₱500` if `>= ₱50k`<br>`10m`: `8.00%` upfront advance interest | Filing: `₱50` / `₱100`<br>MRI: `0.60%` if `>= ₱20,000` | Share Capital Loan (new-member and `>= ₱500k` shortfall; `0%` regular build-up) | Suggested limit up to `0.9x` Existing Share Capital; Min Net `₱15,000`; Max term `60m`; Renewal and Offset eligible (excluded from renewal alternatives) |
| 6 | **Savings Deposit** | No Amortization | `₱500` - No Fixed Cap | `1, 3, 6, 12, 18, 24-120` (def: 12) | **0.00%** p.a. | None (`0%`) | Filing: `₱50` / `₱100`<br>MRI: None | None | Exempt from minimum net proceeds check; up to `120m` for all members; Non-renewable |

### Category 3: Special and Short-Term Loans

| # | Product Name | Calculation Method | Amount Range (Min - Max) | Allowed Terms (Months) | Reference Annual Rate(s) | Upfront Release Charges | OTC Charges (Paid Separately) | Share Capital Rule | Key Flags |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 7 | **Emergency Loan** | Flat Rate / Add-On | `₱5,000` - `₱50,000` | `1-6, 10, 12, 18, 24-120` (def: 10) | **10.00%** p.a. | Service Fee: `6.00%` | Filing: `₱50` / `₱100`<br>MRI: None | Fixed Rate (`1.00%`) | `> 84m` Employee/Officer only; Renewal eligible; Referenced in low-NTHP counseling advisory |
| 8 | **Fast Loan** | Flat Rate / Add-On | `₱5,000` - `₱50,000` | `1-6, 10, 12, 18, 24-120` (def: 12) | **12.00%** p.a. | Service Fee: `3.00%` | Filing: `₱50` / `₱100`<br>MRI: None | Fixed Rate (`1.00%`) | `> 84m` Employee/Officer only; Renewal eligible |
| 9 | **Loyalty Loan** | Flat Rate / Add-On | `₱5,000` - `₱100,000` | `1-6, 10, 12, 18, 24-120` (def: 24) | **10.00%** p.a. | Service Fee: `6.00%` | Filing: `₱50` / `₱100`<br>MRI: None | Fixed Rate (`1.00%`) | `> 84m` Employee/Officer only; Renewal eligible |
| 10 | **Hardship Loan** | Flat Rate / Add-On | `₱5,000` - `₱50,000` | `1-6, 10, 12, 18, 24-120` (def: 12) | **8.00%** p.a. | Service Fee: `6.00%` | Filing: `₱50` / `₱100`<br>MRI: None | None | `> 84m` Employee/Officer only; Renewal eligible |

### Category 4: Bonus and Payroll Loans

| # | Product Name | Calculation Method | Amount Range (Min - Max) | Allowed Terms (Months) | Reference Annual Rate(s) | Upfront Release Charges | OTC Charges (Paid Separately) | Share Capital Rule | Key Flags |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 11 | **Extra Bonus Loan** | Lump Sum | `₱5,000` - `₱80,000` | `6` | **3.00%** p.a. | Service Fee: `3.00%` | Filing: `₱50` / `₱100`<br>MRI: None | None | Bonus input mode; `₱50` bonus deduction; Renewal eligible |
| 12 | **Extreme Bonus Loan** | Lump Sum | `₱5,000` - `₱80,000` | `6` | **3.00%** p.a. | Service Fee: `3.00%` | Filing: `₱50` / `₱100`<br>MRI: None | None | Bonus input mode; `₱50` bonus deduction; No fixed cycle end date; Renewal eligible |
| 13 | **Midyear Bonus Loan** | Lump Sum (Date-Based Advance Interest) | `₱5,000` - `₱80,000` | `6` | **3.00%** p.a. (pro-rated to May 15) | Service Fee: `3.00%`<br>Date-Based Advance Interest (`days / 365`) | Filing: `₱50` / `₱100`<br>MRI: None | None | Cycle end date: **May 15**; `₱50` bonus deduction; Renewal eligible |
| 14 | **Year-End Bonus Loan** | Lump Sum (Date-Based Advance Interest) | `₱5,000` - `₱80,000` | `6` | **3.00%** p.a. (pro-rated to Nov 15) | Service Fee: `3.00%`<br>Date-Based Advance Interest (`days / 365`) | Filing: `₱50` / `₱100`<br>MRI: None | None | Cycle end date: **November 15**; `₱50` bonus deduction; Renewal eligible |
| 15 | **Year-End Bonus + Cash Gift Loan** | Lump Sum (Date-Based Advance Interest) | `₱5,000` - `₱85,000` | `6` | **3.00%** p.a. (pro-rated to Nov 15) | Service Fee: `3.00%`<br>Date-Based Advance Interest (`days / 365`) | Filing: `₱50` / `₱100`<br>MRI: None | None | Gross = Base Bonus + `₱5,000` Cash Gift; Cycle end date: **November 15**; `₱50` bonus deduction; Renewal eligible |

### Category 5: Allowance and Benefit Loans

| # | Product Name | Calculation Method | Amount Range (Min - Max) | Allowed Terms (Months) | Reference Annual Rate(s) | Upfront Release Charges | OTC Charges (Paid Separately) | Share Capital Rule | Key Flags |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 16 | **Chalk Allowance Loan** | Lump Sum (Date-Based Advance Interest) | Fixed **`₱5,000`** | `6` | **8.00%** p.a. (pro-rated to Jun 15) | Service Fee: `3.00%`<br>Date-Based Advance Interest (`days / 365`) | Filing: `₱50`<br>MRI: None | None | Fixed gross amount; Cycle end date: **June 15**; Non-renewable |
| 17 | **Cash Gift Loan** | Lump Sum (Date-Based Advance Interest) | Fixed **`₱5,000`** | `6` | **8.00%** p.a. (pro-rated to Nov 15) | Service Fee: `3.00%`<br>Date-Based Advance Interest (`days / 365`) | Filing: `₱50`<br>MRI: None | None | Fixed gross amount; Cycle end date: **November 15**; Non-renewable |
| 18 | **Clothing Loan** | Lump Sum (Date-Based Advance Interest) | Fixed **`₱7,000`** | `6` | **8.00%** p.a. (pro-rated to Apr 15) | Service Fee: `3.00%`<br>Date-Based Advance Interest (`days / 365`) | Filing: `₱50`<br>MRI: None | None | Fixed gross amount; Cycle end date: **April 15**; Non-renewable |
| 19 | **SRI Loan** | Lump Sum (Date-Based Advance Interest) | Fixed **`₱20,000`** | `6` | **10.00%** p.a. (pro-rated to Dec 15) | Service Fee: `3.00%`<br>Date-Based Advance Interest (`days / 365`) | Filing: `₱50`<br>MRI: None | None | Fixed gross amount (Service Recognition Incentive); Cycle end date: **December 15**; Non-renewable |
| 20 | **PBB Loan** | Lump Sum | `₱5,000` - No Fixed Cap | `1-6, 10, 12, 18, 24-120` (def: 6) | **10.00%** p.a. | Service Fee: `6.00%` | Filing: `₱50` / `₱100`<br>MRI: None | None | Performance-Based Bonus advance; No fixed maximum limit; Non-renewable |
| 21 | **Special Benefit Loan** | No Amortization | `₱5,000` - `₱50,000` | `1-6, 10, 12, 18, 24-120` (def: 12) | **10.00%** p.a. | Service Fee: `6.00%` | Filing: `₱50` / `₱100`<br>MRI: None | None | User-entered gross amount; Non-amortizing one-time interest; Non-renewable |
| 22 | **PEI Loan** | Lump Sum (Date-Based Advance Interest) | Fixed **`₱5,000`** | `6` | **8.00%** p.a. (pro-rated to Dec 15) | Service Fee: `3.00%`<br>Date-Based Advance Interest (`days / 365`) | Filing: `₱50`<br>MRI: None | None | Fixed gross amount (Productivity Enhancement Incentive); Cycle end date: **December 15**; Non-renewable |

### Category 6: Asset and Major Loans

| # | Product Name | Calculation Method | Amount Range (Min - Max) | Allowed Terms (Months) | Reference Annual Rate(s) | Upfront Release Charges | OTC Charges (Paid Separately) | Share Capital Rule | Key Flags |
| :---: | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 23 | **Housing Loan** | Flat Rate / Add-On | `₱100,000` - `₱3,000,000` | `12-120` (12m steps; def: 60) | **10.50%** p.a. | Service Fee: `7.00%` | Filing: Fixed `₱1,000`<br>MRI: `0.60%` (Always) | Regular Loan (`2.00%` + new-member / `>= ₱500k` rules) | `> 84m` Employee/Officer only; Offset eligible; Non-renewable |
| 24 | **Car Loan** | Flat Rate / Add-On | `₱100,000` - `₱3,000,000` | `24, 36, 48, 60, 72, 84` (def: 60) | **10.50%** p.a. | Product Service Fee: `5.00%` + Global Car Service Fee: `6.00%` | Filing: Fixed `₱1,000`<br>MRI: `0.60%` (Always) | Regular Loan (`2.00%` + new-member / `>= ₱500k` rules) | Gross = Unit Price minus Down Payment (default `20%`, configurable `0%-90%`); Offset eligible; Non-renewable |
| 25 | **Motorcycle Loan** | Flat Rate / Add-On | `₱20,000` - `₱150,000` | `12, 24, 36` (def: 36) | **11.00%** p.a. | Service Fee: `7.00%`<br>Processing: `₱500` if `>= ₱50k` | Filing: Fixed `₱1,000`<br>MRI: `0.60%` (Always) | Fixed Rate (`1.00%`) | Non-renewable |

---

## 2D.11 Verification Checklist for UAT (`TC-021` to `TC-024`)

Before signing off on the Loan Calculator engine during UAT, the Loans and Credit Risk teams will confirm:

1. **Schedule Reconciliation:** For every amortizing method (APDS Diminishing, Standard Diminishing, Tiered DP, Flat Rate, and 10-Month Advance Interest), total monthly principal equals the Gross Loan Amount to the centavo, the final ending balance is `₱0.00`, and summary totals match the sum of schedule rows.
2. **No Double-Charging of Advance Interest:** On 10-Month Share Capital Loans and Date-Based Advance-Interest Bonus/Allowance Loans, advance interest deducted from proceeds is never added again to monthly payments or maturity principal.
3. **OTC Separation:** Filing Fees and Credit Life Insurance / MRI (`0.60%`) appear strictly in the Over-the-Counter section and are never deducted from Estimated Net Proceeds; Net Cash After OTC equals `Estimated Net Proceeds - Total OTC Charges`.
4. **Public Estimator Isolation:** The Public / Member Loan Estimator never asks for or applies personal net pay, age, share capital, or existing balances, uses the simplified public charge rules, and always shows the mandatory non-binding disclosure.
5. **Policy Configurability:** Authorized Loans, Credit Risk, and Management reviewers (`C2`) can revise product rates, terms, limits, fees, or general rules through the approval workflow without code changes, with approved updates applying only to new calculations.
