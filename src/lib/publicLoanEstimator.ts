/**
 * QPSTEMPC LINK — Isolated Public Member Loan Estimator Engine
 *
 * Dedicated public-facing estimation logic decoupled from staff-side
 * assessment context (Personal Pay, Borrower Age, Existing Share Capital,
 * Existing Loan Payoff) and from non-signed-up / new-member share-capital
 * retention deductions.
 *
 * IMPORTANT:
 * - Staff-side Internal Loan Calculator (`src/lib/loanCalculatorEngine.ts`,
 *   `src/pages/internal/LoanCalculatorPage.tsx`, `src/server/routes/loans.ts`)
 *   MUST NOT be modified to achieve public estimator behavior.
 * - Preserves approved cooperative interest rates, repayment schedules,
 *   product ceilings/limits, and the 6% service-fee treatment already
 *   established for the public estimator.
 */

import {
  calculateLoanAssessment,
  DEPED_APDS_CEILINGS,
  formatPhp,
  generateRepaymentSchedule,
  getDepEdApdsRateCeiling,
  getEligibleTerms,
  getProductRateForTerm,
  getTodayIsoDate,
  normalizeLoanProductConfiguration,
  selectDefaultTermForProduct,
  type CalculationMethod,
  type DeductionLineItem,
  type LoanAssessmentResult,
  type LoanCalculationInputs,
  type LoanProductConfiguration,
  type LoanProductDefinition,
  type PolicyCheckItem,
  type ScheduleInstallmentRow,
} from './loanCalculatorEngine.ts';

export const PUBLIC_LOAN_ESTIMATOR_DISCLOSURE =
  'Please note that applicable loan charges and fees will be applied. Your final loan proceeds and repayment terms will be determined upon actual loan assessment and approval.';

export interface PublicLoanEstimateInputs {
  productId: string;
  grossAmount: number;
  termMonths: number;
  startDate?: string;
}

export interface PublicLoanEstimateResult {
  productId: string;
  productName: string;
  isApds: boolean;
  calculationMethod: CalculationMethod;
  eligibleTerms: number[];
  effectiveTermMonths: number;
  effectiveAnnualRatePercent: number;
  effectiveMonthlyRatePercent: number;
  grossAmount: number;
  /** Applicable proceeds-deducted product charges (e.g., 6% service fee); excludes non-signed-up/share-capital & OTC items */
  applicableCharges: DeductionLineItem[];
  totalApplicableCharges: number;
  estimatedNetProceeds: number;
  monthlyAmortization: number;
  monthlySurchargeAmount: number;
  totalMonthlyPayment: number;
  totalScheduledInterest: number;
  totalScheduledPayments: number;
  advanceInterestDeductedUpfront: boolean;
  decisionStatus: 'eligible' | 'review_required' | 'ineligible';
  decisionHeadline: string;
  decisionSummary: string;
  policyChecks: PolicyCheckItem[];
  disclosureText: string;
}

export interface PublicTermComparisonRow {
  termMonths: number;
  annualRatePercent: number;
  monthlyPayment: number;
  totalInterest: number;
  totalScheduledPayments: number;
  estimatedNetProceeds: number;
  isCurrentTerm: boolean;
}

function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/**
 * Returns eligible terms for the public estimator strictly from product rules
 * and requested gross amount (no borrower age dependency).
 */
export function getPublicEligibleTerms(
  product: LoanProductDefinition,
  grossAmount: number
): number[] {
  const safeGross = Number.isFinite(grossAmount) && grossAmount >= 0 ? grossAmount : 0;
  return getEligibleTerms(product, null, 'Member', safeGross);
}

/**
 * Selects the default public repayment term without any borrower age input.
 */
export function selectPublicDefaultTerm(
  product: LoanProductDefinition,
  grossAmount: number,
  currentTerm?: number
): number {
  const safeGross = Number.isFinite(grossAmount) && grossAmount >= 0 ? grossAmount : 0;
  return selectDefaultTermForProduct(product, null, 'Member', safeGross, currentTerm);
}

/**
 * Resolves the approved cooperative annual interest rate for the selected
 * product and term without personal share-capital tiering dependency.
 */
export function getPublicProductRateForTerm(
  product: LoanProductDefinition,
  termMonths: number,
  grossAmount?: number
): number {
  return getProductRateForTerm(product, termMonths, grossAmount);
}

/**
 * Produces a concise, member-safe product summary without exposing internal
 * staff policy notes (age caps, net pay floor, offset rules, or internal fee formulas).
 */
export function formatPublicProductSummary(product: LoanProductDefinition): string {
  const methodLabel =
    product.calculationMethod === 'FlatRate'
      ? 'Flat rate'
      : product.calculationMethod === 'LumpSum'
        ? 'Lump-sum settlement'
        : product.calculationMethod === 'NoAmortization'
          ? 'Non-amortizing facility'
          : 'Diminishing balance';

  const ceilingLabel =
    !product.hasNoLoanableAmountLimit && product.maxAmount !== null
      ? `Up to ${formatPhp(product.maxAmount)}`
      : 'Subject to cooperative approval';

  return `${product.category || 'Cooperative Loans'} · ${methodLabel} · ${ceilingLabel}`;
}

/**
 * Computes a simplified public loan estimate:
 * - Strictly ignores Personal Pay, Borrower Age, Existing Share Capital,
 *   and Existing Loan Payoff inputs.
 * - Excludes non-signed-up-user / new-member share capital retention and
 *   all share-capital equity deductions from proceeds calculations.
 * - Preserves approved interest rates, repayment schedules, product ceilings,
 *   and standard product release charges (including the 6% service fee).
 */
export function calculatePublicLoanEstimate(
  rawInputs: PublicLoanEstimateInputs,
  rawConfig: LoanProductConfiguration
): PublicLoanEstimateResult {
  const config = normalizeLoanProductConfiguration(rawConfig);
  const product =
    config.products.find((p) => p.productId === rawInputs.productId && p.status === 'active') ??
    config.products.find((p) => p.productId === rawInputs.productId) ??
    config.products.find((p) => p.status === 'active') ??
    config.products[0];

  const grossInput =
    Number.isFinite(rawInputs.grossAmount) && rawInputs.grossAmount >= 0
      ? roundCurrency(rawInputs.grossAmount)
      : 0;
  const startDate = rawInputs.startDate || getTodayIsoDate();

  const eligibleTerms = getPublicEligibleTerms(product, grossInput);
  const effectiveTermMonths =
    product.allowAnyTermInRange &&
    rawInputs.termMonths >= product.allowAnyTermInRange.min &&
    rawInputs.termMonths <= product.allowAnyTermInRange.max
      ? rawInputs.termMonths
      : eligibleTerms.length === 0
        ? 0
        : eligibleTerms.includes(rawInputs.termMonths)
          ? rawInputs.termMonths
          : eligibleTerms[eligibleTerms.length - 1];

  const effectiveAnnualRatePercent = getPublicProductRateForTerm(
    product,
    effectiveTermMonths || 12,
    grossInput
  );

  // Delegate core repayment & product-fee formulas to the canonical engine
  // with strictly sanitized, context-free inputs.
  const baseInputs: LoanCalculationInputs = {
    memberName: 'Public Estimator',
    borrowerAge: null,
    borrowerCategory: 'Member',
    productId: product.productId,
    grossAmount: grossInput,
    termMonths: effectiveTermMonths,
    annualInterestRatePercent: effectiveAnnualRatePercent,
    monthlyNetPay: 0,
    existingShareCapital: 0,
    outstandingLoanBalance: 0,
    startDate,
  };

  const base = calculateLoanAssessment(baseInputs, config);

  let applicableCharges: DeductionLineItem[] = [];
  if (product.productId === 'LEGACY-REGULAR-APDS') {
    applicableCharges = base.deductions.filter(
      (d) => d.key === 'service_fee' && d.amount > 0
    );
  } else if (product.productId === 'LEGACY-REGULAR-VSATM') {
    applicableCharges = base.deductions.filter(
      (d) =>
        ['service_fee', 'filing_fee', 'insurance', 'share_capital', 'fixed_fee'].includes(d.key) &&
        d.amount > 0
    );
    applicableCharges = applicableCharges.map((charge) =>
      charge.key === 'share_capital'
        ? {
            ...charge,
            label: 'Share Capital (10% of Gross Loan)',
            amount: roundCurrency(grossInput * 0.10),
            computedAmount: roundCurrency(grossInput * 0.10),
            note: 'Public estimator share-capital charge: 10% of the gross loan amount.',
          }
        : charge
    );
  } else {
    applicableCharges = base.deductions.filter(
      (d) => d.category === 'release' && d.key !== 'share_capital' && d.amount > 0
    );
  }
  const totalApplicableCharges = roundCurrency(
    applicableCharges.reduce((sum, d) => sum + d.amount, 0)
  );
  const estimatedNetProceeds = roundCurrency(base.grossAmount - totalApplicableCharges);

  // Evaluate ONLY public product eligibility limits & ceilings (no NTHP, age, or share-capital checks)
  const rules = config.generalRules;
  const policyChecks: PolicyCheckItem[] = [];

  if (product.isApds) {
    const rateCeiling = getDepEdApdsRateCeiling(effectiveTermMonths || 12);
    if (base.effectiveAnnualRatePercent > rateCeiling + 0.0001) {
      policyChecks.push({
        code: 'DEPED_RATE_CEILING',
        severity: 'block',
        title: 'DepEd APDS Interest Rate Ceiling Exceeded',
        detail: `Selected rate (${base.effectiveAnnualRatePercent.toFixed(3)}% p.a.) exceeds the ${rateCeiling.toFixed(3)}% p.a. ceiling for a ${effectiveTermMonths}-month APDS loan.`,
      });
    } else {
      policyChecks.push({
        code: 'DEPED_RATE_OK',
        severity: 'pass',
        title: `Approved APDS Rate (${base.effectiveAnnualRatePercent.toFixed(3)}% p.a.)`,
        detail: `Within the ${DEPED_APDS_CEILINGS.orderReference} rate ceiling (${rateCeiling.toFixed(3)}% p.a.).`,
      });
    }

    const effectiveFeePct =
      product.serviceFeePercent;
    if (
      product.serviceFeePercent > DEPED_APDS_CEILINGS.maxUpfrontChargePercent + 0.0001 ||
      (base.grossAmount > 0 && effectiveFeePct > DEPED_APDS_CEILINGS.maxUpfrontChargePercent + 0.0001)
    ) {
      policyChecks.push({
        code: 'DEPED_FEE_CEILING',
        severity: 'block',
        title: 'DepEd Upfront Charge Ceiling Exceeded',
        detail: `Effective upfront charge (${effectiveFeePct.toFixed(2)}%) exceeds the 6.00% APDS statutory cap.`,
      });
    }
  }

  if (base.grossAmount > 0 && product.minAmount > 0 && base.grossAmount < product.minAmount) {
    policyChecks.push({
      code: 'GROSS_BELOW_PRODUCT_MIN',
      severity: 'warning',
      title: 'Amount Below Product Minimum',
      detail: `Entered gross amount (${formatPhp(base.grossAmount)}) is below the standard ${product.name} minimum of ${formatPhp(product.minAmount)}.`,
    });
  }

  if (
    base.grossAmount > 0 &&
    !product.hasNoLoanableAmountLimit &&
    product.maxAmount !== null &&
    base.grossAmount > product.maxAmount
  ) {
    policyChecks.push({
      code: 'GROSS_ABOVE_PRODUCT_MAX',
      severity: 'warning',
      title: 'Gross Amount Exceeds Product Schedule Limit',
      detail: `Entered gross amount (${formatPhp(base.grossAmount)}) exceeds the configured ${product.name} ceiling of ${formatPhp(product.maxAmount)}. Amounts above listed limits remain subject to cooperative approval.`,
    });
  }

  if (
    base.grossAmount > 0 &&
    !product.hasNoLoanableAmountLimit &&
    base.grossAmount > rules.globalMaxSuggestedLoan
  ) {
    policyChecks.push({
      code: 'GROSS_ABOVE_GLOBAL_MAX',
      severity: 'warning',
      title: 'Gross Amount Exceeds Global Suggested Maximum',
      detail: `Entered gross amount (${formatPhp(base.grossAmount)}) exceeds the global suggested ceiling of ${formatPhp(rules.globalMaxSuggestedLoan)}.`,
    });
  }

  const isSavingsDeposit = product.productId === 'LEGACY-SAVINGS-DEPOSIT';
  const minNetProceedsThreshold =
    product.loanableAmountMinimumNet ??
    (product.isApds
      ? rules.apdsMinNetPayFloor
      : product.isRegularLoan
        ? rules.regularMinNetProceeds
        : rules.otherMinNetProceeds);

  if (!isSavingsDeposit && base.grossAmount > 0 && estimatedNetProceeds < minNetProceedsThreshold) {
    policyChecks.push({
      code: 'NET_PROCEEDS_BELOW_MIN',
      severity: estimatedNetProceeds <= 0 ? 'block' : 'warning',
      title: `Estimated Proceeds Below ${formatPhp(minNetProceedsThreshold)} Minimum`,
      detail: `Estimated loan proceeds (${formatPhp(estimatedNetProceeds)}) are below the configured ${formatPhp(minNetProceedsThreshold)} minimum for this facility.`,
    });
  } else if (!isSavingsDeposit && base.grossAmount > 0) {
    policyChecks.push({
      code: 'NET_PROCEEDS_OK',
      severity: 'pass',
      title: 'Within Standard Facility Limits',
      detail: `Estimated loan proceeds (${formatPhp(estimatedNetProceeds)}) meet the ${formatPhp(minNetProceedsThreshold)} minimum for this facility.`,
    });
  }

  const hasBlocks = policyChecks.some((c) => c.severity === 'block');
  const hasWarnings = policyChecks.some((c) => c.severity === 'warning');
  let decisionStatus: 'eligible' | 'review_required' | 'ineligible' = 'eligible';
  let decisionHeadline = 'Illustrative Estimate Ready';
  let decisionSummary =
    'Your requested amount and repayment term fall within standard QPSTEMPC product guidelines. Final eligibility will be confirmed during loan assessment.';

  if (base.grossAmount <= 0) {
    decisionStatus = hasBlocks ? 'ineligible' : 'review_required';
    decisionHeadline = 'Enter Loan Amount';
    decisionSummary = 'Enter a desired loan amount to preview your estimated monthly repayment and proceeds.';
  } else if (hasBlocks) {
    decisionStatus = 'ineligible';
    decisionHeadline = 'Outside Product Guidelines';
    decisionSummary =
      'One or more mandatory product limits were not met. Adjust the loan amount, term, or facility to preview an eligible estimate.';
  } else if (hasWarnings) {
    decisionStatus = 'review_required';
    decisionHeadline = 'Subject to Cooperative Review';
    decisionSummary =
      policyChecks.find((c) => c.severity === 'warning')?.detail ||
      'This estimate exceeds a standard product guideline and will require formal cooperative review.';
  }

  return {
    productId: base.productId,
    productName: base.productName,
    isApds: base.isApds,
    calculationMethod: base.calculationMethod,
    eligibleTerms,
    effectiveTermMonths: base.effectiveTermMonths,
    effectiveAnnualRatePercent: base.effectiveAnnualRatePercent,
    effectiveMonthlyRatePercent: base.effectiveMonthlyRatePercent,
    grossAmount: base.grossAmount,
    applicableCharges,
    totalApplicableCharges,
    estimatedNetProceeds,
    monthlyAmortization: base.monthlyAmortization,
    monthlySurchargeAmount: base.monthlySurchargeAmount,
    totalMonthlyPayment: base.totalMonthlyPayment,
    totalScheduledInterest: base.totalScheduledInterest,
    totalScheduledPayments: base.totalScheduledPayments,
    advanceInterestDeductedUpfront: base.advanceInterestDeductedUpfront,
    decisionStatus,
    decisionHeadline,
    decisionSummary,
    policyChecks,
    disclosureText: PUBLIC_LOAN_ESTIMATOR_DISCLOSURE,
  };
}

/**
 * Generates the public multi-term repayment comparison strictly from product
 * schedules and gross amount (zero net-pay or share-capital columns).
 */
export function generatePublicTermComparison(
  rawInputs: PublicLoanEstimateInputs,
  rawConfig: LoanProductConfiguration
): PublicTermComparisonRow[] {
  const config = normalizeLoanProductConfiguration(rawConfig);
  const product = config.products.find((p) => p.productId === rawInputs.productId);
  if (
    !product ||
    product.calculationMethod === 'NoAmortization' ||
    product.calculationMethod === 'LumpSum'
  ) {
    return [];
  }

  const gross =
    Number.isFinite(rawInputs.grossAmount) && rawInputs.grossAmount >= 0
      ? roundCurrency(rawInputs.grossAmount)
      : 0;
  const candidateTerms = getPublicEligibleTerms(product, gross);
  if (candidateTerms.length === 0) return [];

  return candidateTerms.map((term) => {
    const est = calculatePublicLoanEstimate(
      {
        productId: product.productId,
        grossAmount: gross,
        termMonths: term,
        startDate: rawInputs.startDate,
      },
      config
    );
    return {
      termMonths: term,
      annualRatePercent: est.effectiveAnnualRatePercent,
      monthlyPayment: est.totalMonthlyPayment,
      totalInterest: est.totalScheduledInterest,
      totalScheduledPayments: est.totalScheduledPayments,
      estimatedNetProceeds: est.estimatedNetProceeds,
      isCurrentTerm: term === rawInputs.termMonths,
    };
  });
}

/**
 * Generates the installment repayment schedule for a public loan estimate
 * using the canonical amortization formula with zero personal context inputs.
 */
export function generatePublicRepaymentSchedule(
  estimate: PublicLoanEstimateResult,
  product: LoanProductDefinition,
  startDate?: string
): ScheduleInstallmentRow[] {
  const resolvedStart = startDate || getTodayIsoDate();
  const scheduleInputs: LoanCalculationInputs = {
    memberName: 'Public Estimator',
    borrowerAge: null,
    borrowerCategory: 'Member',
    productId: product.productId,
    grossAmount: estimate.grossAmount,
    termMonths: estimate.effectiveTermMonths,
    annualInterestRatePercent: estimate.effectiveAnnualRatePercent,
    monthlyNetPay: 0,
    existingShareCapital: 0,
    outstandingLoanBalance: 0,
    startDate: resolvedStart,
  };

  // Construct minimal assessment projection consumed by generateRepaymentSchedule
  const scheduleAssessment = {
    grossAmount: estimate.grossAmount,
    effectiveTermMonths: estimate.effectiveTermMonths,
    effectiveAnnualRatePercent: estimate.effectiveAnnualRatePercent,
    monthlyAmortization: estimate.monthlyAmortization,
    monthlySurchargeAmount: estimate.monthlySurchargeAmount,
    advanceInterestDeductedUpfront: estimate.advanceInterestDeductedUpfront,
  } as LoanAssessmentResult;

  return generateRepaymentSchedule(scheduleInputs, product, scheduleAssessment);
}
