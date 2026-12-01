/**
 * QPSTEMPC LINK — Shared Loan Calculator & Policy Engine
 * Pure TypeScript module executed identically on client (instant calculation)
 * and server (validation, snapshot persistence, and DepEd APDS compliance).
 *
 * Incorporates:
 * - LoansCalculator-v3 Product Catalog, Computation Methods (FlatRate, ApdsDiminishing,
 *   Diminishing, LumpSum, Dp, NoAmortization), Deduction & Fee Rules, and Policy Checks
 * - QPSTEMPC 2025 Schedule of Loan Products Offered
 * - DepEd Order No. 020, s. 2026 APDS Ceilings (1yr <=7.500%, 2yr <=9.000%,
 *   3–7yr <=9.660% diminishing balance; <=6.00% upfront service/other charges;
 *   <=84 months max term) & GAA ₱5,000.00 mandatory Net Take-Home Pay (NTHP) floor.
 */

export type BorrowerCategory = 'Member' | 'Employee' | 'Officer';

export type CalculationMethod =
  | 'ApdsDiminishing'
  | 'Diminishing'
  | 'FlatRate'
  | 'LumpSum'
  | 'Dp'
  | 'NoAmortization';

export type AmountRuleType =
  | 'Apds'
  | 'Apfs'
  | 'Suggestions'
  | 'ShareCapitalMultiplier'
  | 'FixedCap'
  | 'General'
  | 'EmergencyFast'
  | 'Dp';

export type GrossAmountRule =
  | 'UserEntered'
  | 'Fixed'
  | 'Car'
  | 'ExtraBonus'
  | 'BonusPlusCashGift'
  | 'Pbb';

export type ShareCapitalRuleType = 'RegularLoan' | 'ShareCapitalLoan' | 'FixedRate' | 'None';

export type FilingFeeRule = 'None' | 'Fixed' | 'Threshold';

export type InsuranceRule = 'None' | 'Always' | 'AboveMinimum';

export type ProcessingFeeRule = 'None' | 'Fixed' | 'Threshold';

export type AdvanceInterestRule = 'None' | 'DateBased';

export type ProductStatus = 'active' | 'inactive' | 'archived';

export type PolicySeverity = 'pass' | 'warning' | 'block';

export interface DepEdApdsStatutoryCeilings {
  readonly orderReference: string;
  readonly maxTermMonths: number;
  readonly minNetTakeHomePay: number;
  readonly maxUpfrontChargePercent: number;
  readonly maxAnnualRate1Yr: number;
  readonly maxAnnualRate2Yr: number;
  readonly maxAnnualRate3To7Yr: number;
}

export const DEPED_APDS_CEILINGS: DepEdApdsStatutoryCeilings = {
  orderReference: 'DepEd Order No. 020, s. 2026 & GAA NTHP Mandate',
  maxTermMonths: 84,
  minNetTakeHomePay: 5000,
  maxUpfrontChargePercent: 6.0,
  maxAnnualRate1Yr: 7.5,
  maxAnnualRate2Yr: 9.0,
  maxAnnualRate3To7Yr: 9.66,
} as const;

export function getDepEdApdsRateCeiling(termMonths: number): number {
  if (termMonths <= 12) return DEPED_APDS_CEILINGS.maxAnnualRate1Yr;
  if (termMonths <= 24) return DEPED_APDS_CEILINGS.maxAnnualRate2Yr;
  return DEPED_APDS_CEILINGS.maxAnnualRate3To7Yr;
}

export interface GeneralLoanRules {
  regularMinNetProceeds: number;
  otherMinNetProceeds: number;
  globalMaxSuggestedLoan: number;
  initialShareCapitalRatePercent: number;
  initialShareCapitalMinDeduction: number;
  regularShareCapitalRatePercent: number;
  regularShareCapitalMaxRatePercent: number;
  highLoanThreshold: number;
  highLoanMinShareCapital: number;
  defaultOffsetMinShareCapital: number;
  defaultOffsetMaxAge: number;
  apdsMinNetPayFloor: number;
  defaultInsuranceRatePerThousandPerYear: number;
  globalInsurancePercent: number;
  globalCarServiceFeePercent: number;
  defaultProcessingFee: number;
  bonusAdditionalDeductionDefault: number;
  defaultLoanableAllowance: number;
}

export interface LoanProductDefinition {
  productId: string;
  name: string;
  shortCode: string;
  category: string;
  status: ProductStatus;
  isApds: boolean;
  calculationMethod: CalculationMethod;
  amountRule: AmountRuleType;
  grossAmountRule?: GrossAmountRule;
  fixedGrossAmount?: number | null;
  shareCapitalRule: ShareCapitalRuleType;
  useAgeBasedTermLimits: boolean;
  minAmount: number;
  maxAmount: number | null;
  hasNoLoanableAmountLimit?: boolean;
  loanableAmountMinimumNet?: number | null;
  loanableAmountMessage?: string;
  shareCapitalMultiplier: number | null;
  minNetPay: number | null;
  allowedTermsMonths: number[];
  defaultTermMonths?: number;
  allowAnyTermInRange?: { min: number; max: number } | null;
  termRatesAnnualPercent: Record<string, number>;
  availableInterestRates?: number[];
  defaultAnnualRatePercent: number;
  dpTierRateWithinShareCapital?: number;
  dpTierRateAboveShareCapital?: number;
  serviceFeePercent: number;
  fixedServiceFee?: number;
  fixedFeeAmount: number;
  filingFeeRule?: FilingFeeRule;
  fixedFilingFee?: number;
  filingFeeThreshold?: number;
  filingFeeAtOrBelowThreshold?: number;
  filingFeeAboveThreshold?: number;
  insuranceRule?: InsuranceRule;
  insuranceMinimumAmount?: number;
  insurancePercent?: number;
  insuranceRatePerThousandPerYear: number;
  processingFeeRule?: ProcessingFeeRule;
  processingFeeAmount?: number;
  processingFeeThreshold?: number;
  processingFeeAboveThreshold?: number;
  advanceInterestRule?: AdvanceInterestRule;
  endDate?: string | null;
  isLumpSum?: boolean;
  bonusAdditionalDeduction?: number;
  monthlySurchargePercent: number;
  monthlyPaymentSurcharge?: number;
  loanableAmountAllowance?: number;
  shareCapitalRetentionPercent: number;
  offsetMinShareCapital: number;
  offsetMaxAge?: number;
  showOffsetNote?: boolean;
  isEligibleForRenewal?: boolean;
  allow10MonthAdvanceInterest?: boolean;
  isEmergencyLoan?: boolean;
  isShareCapitalLoan?: boolean;
  isRegularLoan?: boolean;
  showCarInputs?: boolean;
  carDownPaymentPercent?: number;
  carProcessingBaseAmount?: number;
  carServiceFeePercent?: number;
  carInsurancePercent?: number;
  carFilingFee?: number;
  showEmergencyInputs?: boolean;
  showExtraBonusInputs?: boolean;
  notes: string;
}

export interface LoanProductConfiguration {
  version: number;
  updatedAt: string;
  generalRules: GeneralLoanRules;
  products: LoanProductDefinition[];
}

export interface ExistingLoanPayoffItem {
  id: string;
  productId: string;
  loanTypeName: string;
  principal: number;
  interest: number;
  penalty: number;
  other: number;
}

export interface CustomDeductionItem {
  id: string;
  label: string;
  category: 'release' | 'outstanding';
  amount: number;
}

export interface LoanCalculationInputs {
  memberId?: number | null;
  memberCode?: string;
  memberName: string;
  membershipNumber?: string;
  branchOrOffice?: string;
  borrowerAge: number | null;
  borrowerCategory: BorrowerCategory;
  productId: string;
  grossAmount: number;
  termMonths: number;
  annualInterestRatePercent: number;
  monthlyNetPay: number;
  monthlyBasicPay?: number;
  existingShareCapital: number;
  outstandingLoanBalance: number;
  outstandingLoanItems?: ExistingLoanPayoffItem[];
  deductionOverrides?: Record<string, number>;
  customDeductions?: CustomDeductionItem[];
  startDate: string; // YYYY-MM-DD
  // Optional LoansCalculator-v3 product-specific inputs
  carUnitPrice?: number;
  carDownPaymentPercent?: number;
  extraBonusBaseAmount?: number;
  cashGiftComponentAmount?: number;
  customEndDate?: string;
}

export interface DeductionLineItem {
  key: string;
  label: string;
  category: 'release' | 'outstanding' | 'otc';
  collectionChannel?: 'proceeds' | 'otc';
  amount: number;
  computedAmount?: number;
  isOverridden?: boolean;
  isCustom?: boolean;
  note?: string;
}

export interface EirScenarioResult {
  scenarioCode: 'A' | 'B';
  label: string;
  assumptions: string;
  grossAmount: number;
  upfrontChargesIncluded: number;
  upfrontChargePercentOfGross: number;
  netCashInflowT0: number;
  monthlyPayment: number;
  termMonths: number;
  monthlyIrrPercent: number | null;
  nominalAnnualizedIrrPercent: number | null;
  effectiveAnnualRatePercent: number | null;
  includedChargeKeys: string[];
}

export interface DualScenarioEirAnalysis {
  scenarioA: EirScenarioResult;
  scenarioB: EirScenarioResult;
  legalInterpretationStatus: 'pending_management_legal_confirmation';
  regulatoryDisclosure: string;
}

export interface PolicyCheckItem {
  code: string;
  severity: PolicySeverity;
  title: string;
  detail: string;
}

export interface AlternativeLoanEstimate {
  productId: string;
  productName: string;
  group: 'suggestions' | 'apds' | 'emergency';
  estimatedMaxAmount: number | null;
  estimatedNetProceeds: number | null;
  rangeLabel?: string;
  termMonths: number;
  annualRatePercent: number;
  estimatedMonthlyAmortization: number | null;
  reason: string;
}

export interface ShareCapitalOffsetGuidance {
  applicable: boolean;
  showNote: boolean;
  retainedMinimum: number;
  maxEligibleAge: number;
  availableForOffset: number;
  note: string;
}

export interface ReassessmentEstimate {
  estimatedMonthsToWait: number;
  shortfallAmount: number;
  note: string;
}

export interface LoanAssessmentResult {
  productId: string;
  productName: string;
  isApds: boolean;
  calculationMethod: CalculationMethod;
  grossAmountRule: GrossAmountRule;
  borrowerCategory: BorrowerCategory;
  eligibleTerms: number[];
  effectiveTermMonths: number;
  effectiveAnnualRatePercent: number;
  effectiveMonthlyRatePercent: number;
  grossAmount: number;
  carUnitPrice: number | null;
  carDownPaymentAmount: number | null;
  suggestedLoanableAmount: number | null;
  suggestedLoanableReason: string;
  deductions: DeductionLineItem[];
  otcCharges: DeductionLineItem[];
  otcFilingFee: number;
  otcMri: number;
  totalOtcCharges: number;
  totalCashDueOtc: number;
  totalReleaseDeductions: number;
  totalOutstandingDeductions: number;
  totalDeductions: number;
  netProceeds: number;
  netCashToBorrowerAfterOtc: number;
  eirAnalysis: DualScenarioEirAnalysis | null;
  monthlyAmortization: number;
  monthlySurchargeAmount: number;
  totalMonthlyPayment: number;
  bonusAdditionalDeductionAmount: number;
  totalScheduledPayments: number;
  totalScheduledInterest: number;
  postDeductionNetPay: number | null;
  advanceInterestDeductedUpfront: boolean;
  lumpSumEndDate: string | null;
  isEligibleForRenewal: boolean;
  isRenewalCalculation: boolean;
  shareCapitalRenewalExclusionNote: string | null;
  dpAppliedTierNote: string | null;
  decisionStatus: 'eligible' | 'review_required' | 'ineligible';
  decisionHeadline: string;
  decisionSummary: string;
  policyChecks: PolicyCheckItem[];
  shareCapitalOffset: ShareCapitalOffsetGuidance;
  alternatives: AlternativeLoanEstimate[];
  reassessmentEstimate: ReassessmentEstimate | null;
  depedComplianceNote: string | null;
}

export interface ScheduleInstallmentRow {
  installmentNumber: number;
  dueDate: string; // ISO YYYY-MM-DD
  beginningBalance: number;
  principalPayment: number;
  interestPayment: number;
  surchargePayment: number;
  totalPayment: number;
  endingBalance: number;
}

export interface TermComparisonRow {
  termMonths: number;
  annualRatePercent: number;
  suggestedLoanableAmount: number | null;
  suggestedMonthlyPayment: number | null;
  monthlyPayment: number;
  totalInterest: number;
  totalScheduledPayments: number;
  postDeductionNetPay: number | null;
  isCurrentTerm: boolean;
  meetsNthpFloor: boolean;
}

export const LOAN_CATALOG_SCHEMA_MARKER = 'LEGACY-EXTREME-BONUS';

export function roundCurrency(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function formatPhp(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `₱${safe.toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function computeAgeFromDob(dob?: string | null, asOfDate: Date = new Date()): number | null {
  if (!dob || !/^\d{4}-\d{2}-\d{2}/.test(dob)) return null;
  const [y, m, d] = dob.slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return null;
  let age = asOfDate.getFullYear() - y;
  const monthDiff = asOfDate.getMonth() + 1 - m;
  if (monthDiff < 0 || (monthDiff === 0 && asOfDate.getDate() < d)) {
    age -= 1;
  }
  return age >= 0 && age <= 120 ? age : null;
}

export function getTodayIsoDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function addMonthsIso(startIso: string, monthsToAdd: number): string {
  const base = /^\d{4}-\d{2}-\d{2}$/.test(startIso) ? startIso : getTodayIsoDate();
  const [y, m, d] = base.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + monthsToAdd, 1));
  const lastDayOfTargetMonth = new Date(
    Date.UTC(dt.getUTCFullYear(), dt.getUTCMonth() + 1, 0)
  ).getUTCDate();
  const clampedDay = Math.min(d, lastDayOfTargetMonth);
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, '0');
  const dd = String(clampedDay).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function parseIsoUtcMs(iso: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return null;
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d);
}

function resolveDaysUntilEndDate(startIso: string, endIso: string): { days: number; resolvedEndDate: string } | null {
  const startMs = parseIsoUtcMs(startIso);
  let endMs = parseIsoUtcMs(endIso);
  if (startMs === null || endMs === null) return null;
  let resolvedEnd = endIso;
  // If configured seasonal endDate is already in the past relative to startDate, roll forward year-by-year
  if (endMs <= startMs) {
    const [sy] = startIso.split('-').map(Number);
    const [, em, ed] = endIso.split('-').map(Number);
    let candidateYear = sy;
    let candidateMs = Date.UTC(candidateYear, em - 1, ed);
    if (candidateMs <= startMs) {
      candidateYear += 1;
      candidateMs = Date.UTC(candidateYear, em - 1, ed);
    }
    endMs = candidateMs;
    resolvedEnd = `${candidateYear}-${String(em).padStart(2, '0')}-${String(ed).padStart(2, '0')}`;
  }
  const diffDays = Math.max(1, Math.round((endMs - startMs) / (1000 * 60 * 60 * 24)));
  return { days: diffDays, resolvedEndDate: resolvedEnd };
}

/**
 * Normalizes any persisted LoanProductConfiguration (including older v1 snapshots)
 * so new LoansCalculator-v3 fields always have safe defaults.
 */
export function normalizeLoanProductConfiguration(
  raw: Partial<LoanProductConfiguration> | null | undefined
): LoanProductConfiguration {
  const defaults = createDefaultLoanProductConfiguration();
  if (!raw || !Array.isArray(raw.products) || raw.products.length === 0) {
    return defaults;
  }

  const gr: GeneralLoanRules = {
    ...defaults.generalRules,
    ...(raw.generalRules || {}),
  };

  const products: LoanProductDefinition[] = raw.products.map((p) => {
    const isLump = p.calculationMethod === 'LumpSum' || Boolean(p.isLumpSum);
    const noLimit = p.hasNoLoanableAmountLimit ?? (p.maxAmount === null);
    const defaultTooltip =
      !noLimit && p.maxAmount !== null
        ? `Maximum: ₱${p.maxAmount.toLocaleString('en-PH')} for ${p.name}`
        : undefined;
    return {
      ...p,
      grossAmountRule: p.grossAmountRule ?? 'UserEntered',
      fixedGrossAmount: p.fixedGrossAmount ?? null,
      hasNoLoanableAmountLimit: noLimit,
      loanableAmountMinimumNet: p.loanableAmountMinimumNet ?? null,
      loanableAmountMessage: p.loanableAmountMessage || defaultTooltip,
      fixedServiceFee: p.fixedServiceFee ?? 0,
      filingFeeRule: p.filingFeeRule ?? 'None',
      fixedFilingFee: p.fixedFilingFee ?? 0,
      insuranceRule:
        p.insuranceRule ??
        (p.insuranceRatePerThousandPerYear > 0 || (p.insurancePercent ?? 0) > 0 ? 'Always' : 'None'),
      processingFeeRule:
        p.processingFeeRule ?? (p.fixedFeeAmount > 0 ? 'Fixed' : 'None'),
      processingFeeAmount: p.processingFeeAmount ?? p.fixedFeeAmount ?? 0,
      advanceInterestRule: p.advanceInterestRule ?? 'None',
      endDate: p.endDate ?? null,
      isLumpSum: isLump,
      bonusAdditionalDeduction: p.bonusAdditionalDeduction ?? 0,
      monthlyPaymentSurcharge: p.monthlyPaymentSurcharge ?? 0,
      loanableAmountAllowance: p.loanableAmountAllowance ?? 0,
      offsetMaxAge: p.offsetMaxAge ?? gr.defaultOffsetMaxAge,
      showOffsetNote:
        p.showOffsetNote ??
        Boolean(p.isRegularLoan || p.isShareCapitalLoan || p.shareCapitalRule === 'RegularLoan'),
      isEligibleForRenewal: p.isEligibleForRenewal ?? Boolean(p.isRegularLoan || p.isEmergencyLoan || p.isShareCapitalLoan),
    };
  });

  return {
    version: Number.isFinite(raw.version) ? Number(raw.version) : 1,
    updatedAt: raw.updatedAt || new Date().toISOString(),
    generalRules: gr,
    products,
  };
}

/**
 * Exact age-based maximum term table for Regular Loan - VSATM, APDS, and PDC.
 */
export function getAgeBasedMaxTermMonths(age: number | null): number | null {
  if (age === null || !Number.isFinite(age)) return 84;
  if (age < 18) return 0;
  if (age >= 59) return 12;
  if (age === 58) return 24;
  if (age === 57) return 36;
  if (age === 56) return 48;
  if (age === 55) return 60;
  if (age === 54) return 72;
  return 84;
}

export function getProductRateForTerm(
  product: LoanProductDefinition,
  termMonths: number,
  grossAmount?: number,
  existingShareCapital?: number
): number {
  if (product.calculationMethod === 'Dp') {
    const withinRate = product.dpTierRateWithinShareCapital ?? 8.0;
    const aboveRate = product.dpTierRateAboveShareCapital ?? product.defaultAnnualRatePercent;
    if (
      typeof grossAmount === 'number' &&
      grossAmount > 0 &&
      typeof existingShareCapital === 'number' &&
      existingShareCapital > 0 &&
      grossAmount <= existingShareCapital
    ) {
      return withinRate;
    }
    return aboveRate;
  }

  const exact = product.termRatesAnnualPercent[String(termMonths)];
  if (typeof exact === 'number' && Number.isFinite(exact)) {
    return product.isApds ? Math.min(exact, getDepEdApdsRateCeiling(termMonths)) : exact;
  }
  if (product.isApds) {
    const ceiling = getDepEdApdsRateCeiling(termMonths);
    return Math.min(product.defaultAnnualRatePercent, ceiling);
  }
  return product.defaultAnnualRatePercent;
}

/**
 * Computes eligible terms for a product given borrower age, borrower category, and gross amount.
 */
export function getEligibleTerms(
  product: LoanProductDefinition,
  borrowerAge: number | null,
  borrowerCategory: BorrowerCategory,
  grossAmount: number
): number[] {
  const baseTermsSet = new Set<number>(
    product.allowedTermsMonths.filter((t) => Number.isFinite(t) && t > 0)
  );
  // Share Capital Loan always offers a 10-month advance-interest term even on legacy configs
  if (product.isShareCapitalLoan || product.allow10MonthAdvanceInterest) {
    baseTermsSet.add(10);
  }
  let terms = Array.from(baseTermsSet).sort((a, b) => a - b);

  // Share Capital Loan is strictly capped at 60 months for every borrower category
  if (product.isShareCapitalLoan) {
    terms = terms.filter((t) => t <= 60);
  }

  // Savings Deposit allows 1–120 months for all members; other loans restrict >84m to Employee/Officer
  const isSavingsDeposit = product.productId === 'LEGACY-SAVINGS-DEPOSIT' || product.allowAnyTermInRange;
  if (!isSavingsDeposit && borrowerCategory !== 'Employee' && borrowerCategory !== 'Officer') {
    terms = terms.filter((t) => t <= 84);
  }

  // APDS regulatory ceiling: max 84 months (DO 020, s. 2026)
  if (product.isApds) {
    terms = terms.filter((t) => t <= DEPED_APDS_CEILINGS.maxTermMonths);
  }

  // Age-based term limits for Regular Loan - VSATM, APDS, and PDC
  if (product.useAgeBasedTermLimits) {
    const ageCap = getAgeBasedMaxTermMonths(borrowerAge);
    if (ageCap === 0) {
      return [];
    }
    if (ageCap !== null) {
      terms = terms.filter((t) => t <= ageCap);
    }
    // 72- and 84-month terms require entered gross amount >= 100,000 (when positive amount entered)
    if (grossAmount > 0 && grossAmount < 100000) {
      terms = terms.filter((t) => t < 72);
    }
  }

  return terms;
}

export function selectDefaultTermForProduct(
  product: LoanProductDefinition,
  borrowerAge: number | null,
  borrowerCategory: BorrowerCategory,
  grossAmount: number,
  currentTerm?: number
): number {
  const eligible = getEligibleTerms(product, borrowerAge, borrowerCategory, grossAmount);
  if (eligible.length === 0) return 0;
  if (currentTerm && eligible.includes(currentTerm)) return currentTerm;
  if (product.defaultTermMonths && eligible.includes(product.defaultTermMonths)) {
    return product.defaultTermMonths;
  }
  return eligible[eligible.length - 1];
}

/**
 * Standard diminishing-balance PMT formula.
 */
export function computeDiminishingMonthlyPayment(
  principal: number,
  annualRatePercent: number,
  termMonths: number
): number {
  if (principal <= 0 || termMonths <= 0) return 0;
  const r = annualRatePercent / 100 / 12;
  if (r <= 0) return roundCurrency(principal / termMonths);
  const factor = Math.pow(1 + r, termMonths);
  return roundCurrency((principal * r * factor) / (factor - 1));
}

/**
 * Inverse diminishing-balance PV formula: max principal affordable from a monthly payment capacity.
 */
export function computeMaxPrincipalFromMonthlyPayment(
  monthlyCapacity: number,
  annualRatePercent: number,
  termMonths: number
): number {
  if (monthlyCapacity <= 0 || termMonths <= 0) return 0;
  const r = annualRatePercent / 100 / 12;
  if (r <= 0) return Math.floor((monthlyCapacity * termMonths) / 1000) * 1000;
  const factor = Math.pow(1 + r, termMonths);
  const pv = (monthlyCapacity * (factor - 1)) / (r * factor);
  return Math.max(0, Math.floor(pv / 1000) * 1000);
}

/**
 * Exact monthly Internal Rate of Return (IRR) solver for borrower cash flows:
 *   NPV(r_m) = cashFlow0 - sum_{t=1..n} (payments[t-1] / (1 + r_m)^t) = 0
 * Uses bracketed bisection with Newton-Raphson refinement to < 1e-12 precision.
 */
export function solveEffectiveInterestRate(
  cashFlow0: number,
  monthlyPayments: number[]
): {
  monthlyIrrPercent: number | null;
  nominalAnnualizedIrrPercent: number | null;
  effectiveAnnualRatePercent: number | null;
} {
  if (
    !Number.isFinite(cashFlow0) ||
    cashFlow0 <= 0 ||
    !Array.isArray(monthlyPayments) ||
    monthlyPayments.length === 0
  ) {
    return {
      monthlyIrrPercent: null,
      nominalAnnualizedIrrPercent: null,
      effectiveAnnualRatePercent: null,
    };
  }
  const totalOutflow = monthlyPayments.reduce((s, p) => s + (Number.isFinite(p) ? p : 0), 0);
  if (totalOutflow <= 0) {
    return {
      monthlyIrrPercent: null,
      nominalAnnualizedIrrPercent: null,
      effectiveAnnualRatePercent: null,
    };
  }

  const npv = (r: number): number => {
    let pv = 0;
    let discount = 1;
    const base = 1 + r;
    for (let i = 0; i < monthlyPayments.length; i++) {
      discount *= base;
      pv += monthlyPayments[i] / discount;
    }
    return cashFlow0 - pv;
  };

  // Since cashFlow0 > 0 and payments >= 0, pv(r) is strictly decreasing in r > -1,
  // so npv(r) = cashFlow0 - pv(r) is strictly INCREASING in r.
  let lo = -0.95;
  let hi = 2.0; // 200% monthly upper bound
  while (npv(hi) < 0 && hi < 50) {
    hi *= 2;
  }
  if (npv(lo) > 0 || npv(hi) < 0) {
    return {
      monthlyIrrPercent: null,
      nominalAnnualizedIrrPercent: null,
      effectiveAnnualRatePercent: null,
    };
  }

  for (let iter = 0; iter < 120; iter++) {
    const mid = (lo + hi) / 2;
    const val = npv(mid);
    if (Math.abs(val) < 1e-11 || hi - lo < 1e-13) {
      lo = mid;
      hi = mid;
      break;
    }
    if (val < 0) {
      lo = mid;
    } else {
      hi = mid;
    }
  }

  const rMonth = (lo + hi) / 2;
  const ear = Math.pow(1 + rMonth, 12) - 1;
  const nominalAnnual = rMonth * 12;

  return {
    monthlyIrrPercent: Math.round(rMonth * 100 * 1_000_000) / 1_000_000,
    nominalAnnualizedIrrPercent: Math.round(nominalAnnual * 100 * 10_000) / 10_000,
    effectiveAnnualRatePercent: Math.round(ear * 100 * 10_000) / 10_000,
  };
}

/**
 * Dual-Scenario EIR computation for DepEd DO 020, s. 2026 transparency (QA-B-002C):
 * - Scenario A: Excludes OTC Filing Fee, OTC MRI, and Share Capital Build-Up/Retention from upfront financing charges.
 * - Scenario B: Includes OTC Filing Fee, OTC MRI, and Share Capital Build-Up/Retention in upfront charges.
 * Neither scenario is declared legally compliant nor activates an unapproved blocking rule.
 */
export function computeDualScenarioEir(params: {
  gross: number;
  termMonths: number;
  monthlyPayment: number;
  deductions: DeductionLineItem[];
}): DualScenarioEirAnalysis | null {
  const { gross, termMonths, monthlyPayment, deductions } = params;
  if (gross <= 0 || termMonths <= 0 || monthlyPayment <= 0) {
    return null;
  }

  const payments = Array.from({ length: termMonths }, () => monthlyPayment);

  // Scenario A: proceeds financing charges ONLY (excludes share_capital, OTC filing_fee, OTC insurance, outstanding payoffs)
  const scenarioAItems = deductions.filter(
    (d) =>
      d.category === 'release' &&
      d.key !== 'share_capital' &&
      d.amount > 0
  );
  const scenarioACharges = roundCurrency(scenarioAItems.reduce((s, d) => s + d.amount, 0));
  const scenarioACashFlow0 = roundCurrency(gross - scenarioACharges);
  const solvedA = solveEffectiveInterestRate(scenarioACashFlow0, payments);

  // Scenario B: Scenario A financing charges + OTC Filing Fee + OTC MRI + Share Capital Build-Up/Retention
  const scenarioBExtra = deductions.filter(
    (d) =>
      (d.category === 'otc' || d.key === 'share_capital') &&
      d.amount > 0
  );
  const scenarioBItems = [...scenarioAItems, ...scenarioBExtra];
  const scenarioBCharges = roundCurrency(scenarioBItems.reduce((s, d) => s + d.amount, 0));
  const scenarioBCashFlow0 = roundCurrency(gross - scenarioBCharges);
  const solvedB = solveEffectiveInterestRate(scenarioBCashFlow0, payments);

  return {
    scenarioA: {
      scenarioCode: 'A',
      label: 'Scenario A — Excl. OTC Filing Fee, OTC MRI & Share Capital',
      assumptions:
        'Includes proceeds-deducted financing charges (e.g., 6% service fee, processing/advance interest) only; excludes separately paid OTC Filing Fee, OTC MRI, and member equity Share Capital Build-Up.',
      grossAmount: gross,
      upfrontChargesIncluded: scenarioACharges,
      upfrontChargePercentOfGross: Math.round((scenarioACharges / gross) * 100 * 10_000) / 10_000,
      netCashInflowT0: scenarioACashFlow0,
      monthlyPayment,
      termMonths,
      monthlyIrrPercent: solvedA.monthlyIrrPercent,
      nominalAnnualizedIrrPercent: solvedA.nominalAnnualizedIrrPercent,
      effectiveAnnualRatePercent: solvedA.effectiveAnnualRatePercent,
      includedChargeKeys: scenarioAItems.map((d) => d.key),
    },
    scenarioB: {
      scenarioCode: 'B',
      label: 'Scenario B — Incl. OTC Filing Fee, OTC MRI & Share Capital',
      assumptions:
        'Includes proceeds-deducted financing charges PLUS separately paid OTC Filing Fee, OTC MRI, and Share Capital Build-Up/Retention in the upfront borrower cash-outflow basis.',
      grossAmount: gross,
      upfrontChargesIncluded: scenarioBCharges,
      upfrontChargePercentOfGross: Math.round((scenarioBCharges / gross) * 100 * 10_000) / 10_000,
      netCashInflowT0: scenarioBCashFlow0,
      monthlyPayment,
      termMonths,
      monthlyIrrPercent: solvedB.monthlyIrrPercent,
      nominalAnnualizedIrrPercent: solvedB.nominalAnnualizedIrrPercent,
      effectiveAnnualRatePercent: solvedB.effectiveAnnualRatePercent,
      includedChargeKeys: scenarioBItems.map((d) => d.key),
    },
    legalInterpretationStatus: 'pending_management_legal_confirmation',
    regulatoryDisclosure:
      'Dual-scenario EIR figures are reported for management and regulatory review under DepEd DO 020, s. 2026. Neither interpretation is declared legally compliant nor activates an automated blocking rule pending formal management/legal confirmation of which OTC and equity items enter the statutory EIR basis.',
  };
}

/**
 * Flat-rate monthly payment formula.
 */
export function computeFlatMonthlyPayment(
  principal: number,
  annualRatePercent: number,
  termMonths: number
): number {
  if (principal <= 0 || termMonths <= 0) return 0;
  const totalInterest = principal * (annualRatePercent / 100) * (termMonths / 12);
  return roundCurrency((principal + totalInterest) / termMonths);
}

function isAdvanceInterest10Mo(product: LoanProductDefinition, termMonths: number): boolean {
  return Boolean((product.isShareCapitalLoan || product.allow10MonthAdvanceInterest) && termMonths === 10);
}

export function computeEffectiveGrossAmount(
  product: LoanProductDefinition,
  inputs: Pick<
    LoanCalculationInputs,
    'grossAmount' | 'carUnitPrice' | 'carDownPaymentPercent' | 'extraBonusBaseAmount' | 'cashGiftComponentAmount'
  >
): {
  grossAmount: number;
  carUnitPrice: number | null;
  carDownPaymentAmount: number | null;
} {
  const rule = product.grossAmountRule ?? 'UserEntered';

  if (rule === 'Fixed' && typeof product.fixedGrossAmount === 'number' && product.fixedGrossAmount > 0) {
    return {
      grossAmount: roundCurrency(product.fixedGrossAmount),
      carUnitPrice: null,
      carDownPaymentAmount: null,
    };
  }

  if (rule === 'Car' && inputs.carUnitPrice && inputs.carUnitPrice > 0) {
    const dpPct = inputs.carDownPaymentPercent ?? product.carDownPaymentPercent ?? 20;
    const clampedPct = Math.min(90, Math.max(0, dpPct));
    const downPayment = roundCurrency(inputs.carUnitPrice * (clampedPct / 100));
    const financed = roundCurrency(Math.max(0, inputs.carUnitPrice - downPayment));
    return {
      grossAmount: financed,
      carUnitPrice: roundCurrency(inputs.carUnitPrice),
      carDownPaymentAmount: downPayment,
    };
  }

  if (rule === 'BonusPlusCashGift' && inputs.extraBonusBaseAmount !== undefined && inputs.extraBonusBaseAmount > 0) {
    const gift = inputs.cashGiftComponentAmount ?? 5000;
    return {
      grossAmount: roundCurrency(Math.max(0, inputs.extraBonusBaseAmount) + Math.max(0, gift)),
      carUnitPrice: null,
      carDownPaymentAmount: null,
    };
  }

  return {
    grossAmount: Math.max(0, roundCurrency(inputs.grossAmount || 0)),
    carUnitPrice: inputs.carUnitPrice && inputs.carUnitPrice > 0 ? roundCurrency(inputs.carUnitPrice) : null,
    carDownPaymentAmount: null,
  };
}

export function computeSuggestedLoanableAmount(
  product: LoanProductDefinition,
  inputs: Pick<LoanCalculationInputs, 'monthlyNetPay' | 'existingShareCapital' | 'borrowerAge' | 'borrowerCategory'>,
  termMonths: number,
  annualRatePercent: number,
  rules: GeneralLoanRules
): { amount: number | null; reason: string } {
  const allowance = Math.max(0, product.loanableAmountAllowance ?? 0);
  const fixedMonthlySurcharge = Math.max(0, product.monthlyPaymentSurcharge ?? 0);
  const pctMonthlySurcharge = Math.max(0, product.monthlySurchargePercent ?? 0);

  const computeMaxDiminishingWithPctSurcharge = (
    capacity: number,
    ratePct: number,
    n: number
  ): number => {
    if (pctMonthlySurcharge <= 0) {
      return computeMaxPrincipalFromMonthlyPayment(capacity, ratePct, n);
    }
    if (capacity <= 0 || n <= 0) return 0;
    const r = ratePct / 100 / 12;
    const annuityFactor =
      r === 0 ? 1 / n : (r * Math.pow(1 + r, n)) / (Math.pow(1 + r, n) - 1);
    const totalMonthlyFactor = annuityFactor + pctMonthlySurcharge / 100;
    if (totalMonthlyFactor <= 0) return 0;
    return Math.max(0, Math.floor((capacity / totalMonthlyFactor + 1e-6) / 1000) * 1000);
  };

  if (product.grossAmountRule === 'Fixed' && product.fixedGrossAmount) {
    return {
      amount: roundCurrency(product.fixedGrossAmount),
      reason: `Fixed gross loan amount (${formatPhp(product.fixedGrossAmount)}) configured for ${product.name}.`,
    };
  }

  if (product.amountRule === 'Apds') {
    const floor = Math.max(DEPED_APDS_CEILINGS.minNetTakeHomePay, product.minNetPay ?? rules.apdsMinNetPayFloor);
    if (inputs.monthlyNetPay <= floor) {
      return {
        amount: 0,
        reason: `Monthly net pay (${formatPhp(inputs.monthlyNetPay)}) must exceed the ${formatPhp(floor)} APDS minimum take-home pay floor.`,
      };
    }
    const disposableCapacity = Math.max(0, inputs.monthlyNetPay - floor - fixedMonthlySurcharge);
    const effectiveTerm = termMonths > 0 ? termMonths : 12;
    const maxFromPay = computeMaxDiminishingWithPctSurcharge(
      disposableCapacity,
      annualRatePercent,
      effectiveTerm
    );
    const afterAllowance = allowance > 0 ? Math.max(0, maxFromPay - allowance) : maxFromPay;
    const capped =
      !product.hasNoLoanableAmountLimit && product.maxAmount !== null
        ? Math.min(afterAllowance, product.maxAmount)
        : afterAllowance;
    const surchargeLabel =
      fixedMonthlySurcharge > 0 || pctMonthlySurcharge > 0
        ? ` (after ${[
            fixedMonthlySurcharge > 0 ? `${formatPhp(fixedMonthlySurcharge)}/mo` : '',
            pctMonthlySurcharge > 0 ? `${pctMonthlySurcharge}%/mo` : '',
          ]
            .filter(Boolean)
            .join(' + ')} surcharge)`
        : '';
    return {
      amount: capped,
      reason: `Based on ${formatPhp(disposableCapacity)}/mo payroll capacity above the ${formatPhp(floor)} GAA NTHP floor${surchargeLabel} at ${annualRatePercent.toFixed(3)}% p.a. over ${effectiveTerm} mos.`,
    };
  }

  if (product.amountRule === 'ShareCapitalMultiplier' || product.amountRule === 'Dp') {
    const mult = product.shareCapitalMultiplier ?? (product.amountRule === 'Dp' ? 3.0 : 0.9);
    if (inputs.existingShareCapital <= 0) {
      return {
        amount: product.amountRule === 'Dp' && product.maxAmount !== null ? product.maxAmount : null,
        reason: `Enter existing share capital to compute the ${mult}× loanable limit${product.amountRule === 'Dp' ? ' and DP tiered interest rate' : ''}.`,
      };
    }
    const raw = Math.floor((inputs.existingShareCapital * mult) / 100) * 100;
    const adjusted = allowance > 0 ? Math.max(0, raw - allowance) : raw;
    const capped =
      !product.hasNoLoanableAmountLimit && product.maxAmount !== null
        ? Math.min(adjusted, product.maxAmount)
        : adjusted;
    return {
      amount: capped,
      reason: `${mult}× existing share capital (${formatPhp(inputs.existingShareCapital)})${allowance > 0 ? ` less ${formatPhp(allowance)} allowance` : ''}${product.maxAmount !== null ? `, capped at ${formatPhp(product.maxAmount)}` : ''}.`,
    };
  }

  if (product.amountRule === 'Suggestions') {
    if (inputs.monthlyNetPay <= 0) {
      return {
        amount: null,
        reason: 'Enter monthly net pay to compute the maximum payment-backed loanable amount.',
      };
    }
    const capacity = Math.max(0, roundCurrency(inputs.monthlyNetPay - fixedMonthlySurcharge));
    if (capacity <= 0) {
      return {
        amount: 0,
        reason: `Monthly net pay (${formatPhp(inputs.monthlyNetPay)}) must exceed the ${formatPhp(fixedMonthlySurcharge)}/mo payment surcharge.`,
      };
    }
    const effectiveTerm =
      termMonths > 0
        ? termMonths
        : product.defaultTermMonths ?? product.allowedTermsMonths[product.allowedTermsMonths.length - 1] ?? 12;

    let est: number;
    if (isAdvanceInterest10Mo(product, effectiveTerm)) {
      const monthlyFactor = 1 / effectiveTerm + pctMonthlySurcharge / 100;
      est = Math.floor((capacity / monthlyFactor + 1e-6) / 1000) * 1000;
    } else if (product.calculationMethod === 'FlatRate') {
      const monthlyFactor =
        (1 + (annualRatePercent / 100) * (effectiveTerm / 12)) / effectiveTerm +
        pctMonthlySurcharge / 100;
      const rawPrincipal = capacity / monthlyFactor;
      est = Math.floor((rawPrincipal + 1e-6) / 1000) * 1000;
    } else {
      est = computeMaxDiminishingWithPctSurcharge(capacity, annualRatePercent, effectiveTerm);
    }

    if (!product.hasNoLoanableAmountLimit && product.maxAmount !== null) {
      est = Math.min(est, product.maxAmount);
    }
    est = Math.min(est, rules.globalMaxSuggestedLoan);

    const estBasePmt = isAdvanceInterest10Mo(product, effectiveTerm)
      ? roundCurrency(est / effectiveTerm)
      : product.calculationMethod === 'FlatRate'
        ? computeFlatMonthlyPayment(est, annualRatePercent, effectiveTerm)
        : computeDiminishingMonthlyPayment(est, annualRatePercent, effectiveTerm);
    const estPctSurcharge = pctMonthlySurcharge > 0 ? roundCurrency(est * (pctMonthlySurcharge / 100)) : 0;
    const estTotalPmt = roundCurrency(estBasePmt + fixedMonthlySurcharge + estPctSurcharge);
    const surchargeDesc =
      fixedMonthlySurcharge > 0 || pctMonthlySurcharge > 0
        ? `, incl. ${[
            fixedMonthlySurcharge > 0 ? formatPhp(fixedMonthlySurcharge) : '',
            pctMonthlySurcharge > 0 ? `${pctMonthlySurcharge}% (${formatPhp(estPctSurcharge)})` : '',
          ]
            .filter(Boolean)
            .join(' + ')} surcharge`
        : '';

    return {
      amount: Math.max(0, est),
      reason: `Max loanable amount fitting ${formatPhp(inputs.monthlyNetPay)}/mo net pay (~${formatPhp(estTotalPmt)}/mo over ${effectiveTerm} mos at ${annualRatePercent.toFixed(2)}% p.a.${surchargeDesc})${!product.hasNoLoanableAmountLimit && product.maxAmount !== null ? ` · max ${formatPhp(product.maxAmount)}` : ' · no fixed limit (subject to cooperative approval)'}.`,
    };
  }

  // Apfs (Emergency / Fast), EmergencyFast, General, FixedCap
  if (!product.hasNoLoanableAmountLimit && product.maxAmount !== null) {
    return {
      amount: product.maxAmount,
      reason:
        product.amountRule === 'Apfs' || product.amountRule === 'EmergencyFast'
          ? `Emergency/Fast loan schedule limit (${formatPhp(product.maxAmount)}); not estimated from net pay alone.`
          : `Configured QPSTEMPC product ceiling (${formatPhp(product.maxAmount)}).`,
    };
  }
  return {
    amount: null,
    reason: product.hasNoLoanableAmountLimit
      ? 'No fixed maximum loanable limit configured (subject to cooperative verification).'
      : 'Subject to cooperative verification and eligibility assessment.',
  };
}

export function computeExistingLoanItemSubtotal(
  item: Pick<ExistingLoanPayoffItem, 'principal' | 'interest' | 'penalty' | 'other'>
): number {
  return roundCurrency(
    Math.max(0, Number(item.principal) || 0) +
      Math.max(0, Number(item.interest) || 0) +
      Math.max(0, Number(item.penalty) || 0) +
      Math.max(0, Number(item.other) || 0)
  );
}

export function computeExistingLoanItemsTotal(items?: ExistingLoanPayoffItem[]): number {
  if (!Array.isArray(items) || items.length === 0) return 0;
  return roundCurrency(items.reduce((sum, item) => sum + computeExistingLoanItemSubtotal(item), 0));
}

/**
 * Reusable deduction computation used by both the primary loan assessment
 * and the AssessLoanSuggestions alternative-product net-proceeds check.
 */
export function computeLoanDeductions(params: {
  product: LoanProductDefinition;
  gross: number;
  effectiveTermMonths: number;
  effectiveAnnualRatePercent: number;
  shareCapital: number;
  outstanding: number;
  outstandingLoanItems?: ExistingLoanPayoffItem[];
  deductionOverrides?: Record<string, number>;
  customDeductions?: CustomDeductionItem[];
  advanceInterest10Mo: boolean;
  advanceInterestDateBased: boolean;
  dateBasedInfo: { days: number; resolvedEndDate: string } | null;
  rules: GeneralLoanRules;
}): {
  deductions: DeductionLineItem[];
  totalReleaseDeductions: number;
  totalOutstandingDeductions: number;
  totalDeductions: number;
  otcCharges: DeductionLineItem[];
  otcFilingFee: number;
  otcMri: number;
  totalOtcCharges: number;
} {
  const {
    product,
    gross,
    effectiveTermMonths,
    effectiveAnnualRatePercent,
    shareCapital,
    outstanding,
    outstandingLoanItems,
    deductionOverrides,
    customDeductions,
    advanceInterest10Mo,
    advanceInterestDateBased,
    dateBasedInfo,
    rules,
  } = params;

  const deductions: DeductionLineItem[] = [];

  // A. Service / upfront charge (Car Loan dual service fee, FixedServiceFee, or standard %)
  if (gross > 0) {
    if (product.grossAmountRule === 'Car' || product.showCarInputs) {
      const carProdPct = product.carServiceFeePercent ?? product.serviceFeePercent;
      const carGlobalPct = rules.globalCarServiceFeePercent;
      const prodFeeAmt = roundCurrency(gross * (carProdPct / 100));
      const globalFeeAmt = roundCurrency(gross * (carGlobalPct / 100));
      if (prodFeeAmt > 0) {
        deductions.push({
          key: 'service_fee',
          label: `Car Loan Service Fee (${carProdPct.toFixed(2)}% product)`,
          category: 'release',
          amount: prodFeeAmt,
        });
      }
      if (globalFeeAmt > 0) {
        deductions.push({
          key: 'global_car_service_fee',
          label: `Global Car Service Fee (${carGlobalPct.toFixed(2)}% global)`,
          category: 'release',
          amount: globalFeeAmt,
        });
      }
    } else if (product.fixedServiceFee && product.fixedServiceFee > 0) {
      deductions.push({
        key: 'service_fee',
        label: 'Fixed Service Fee',
        category: 'release',
        amount: roundCurrency(product.fixedServiceFee),
      });
    } else if (product.serviceFeePercent > 0) {
      const serviceFeeAmt = roundCurrency(gross * (product.serviceFeePercent / 100));
      deductions.push({
        key: 'service_fee',
        label: `Service / Upfront Charge (${product.serviceFeePercent.toFixed(2)}%)`,
        category: 'release',
        amount: serviceFeeAmt,
        note: product.isApds
          ? `Within DepEd ${DEPED_APDS_CEILINGS.maxUpfrontChargePercent.toFixed(2)}% upfront charge ceiling`
          : undefined,
      });
    }
  }

  // B. Filing Fee Rule (None / Fixed / Threshold — default ₱100 above ₱50,000, ₱50 at/below ₱50,000)
  if (gross > 0) {
    const filingRule = product.filingFeeRule ?? 'None';
    let filingAmt = 0;
    let filingNote: string | undefined;
    if (filingRule === 'Fixed') {
      filingAmt = roundCurrency(product.carFilingFee ?? product.fixedFilingFee ?? 0);
    } else if (filingRule === 'Threshold') {
      const thresh = product.filingFeeThreshold ?? 50000;
      if (gross > thresh) {
        filingAmt = roundCurrency(product.filingFeeAboveThreshold ?? 100);
        filingNote = `Gross exceeds ${formatPhp(thresh)} filing threshold`;
      } else {
        filingAmt = roundCurrency(product.filingFeeAtOrBelowThreshold ?? 50);
        filingNote = `Gross at or below ${formatPhp(thresh)} filing threshold`;
      }
    }
    if (filingAmt > 0) {
      deductions.push({
        key: 'filing_fee',
        label: 'Filing Fee (Paid Separately OTC)',
        category: 'otc',
        collectionChannel: 'otc',
        amount: filingAmt,
        note: `${filingNote ? `${filingNote} · ` : ''}Paid separately over the counter; not deducted from loan proceeds.`,
      });
    }
  }

  // C. Processing Fee Rule (None / Fixed / Threshold)
  if (gross > 0) {
    const procRule = product.processingFeeRule ?? (product.fixedFeeAmount > 0 ? 'Fixed' : 'None');
    let procAmt = 0;
    let procNote: string | undefined;
    if (procRule === 'Fixed') {
      procAmt = roundCurrency(
        product.processingFeeAmount ?? product.fixedFeeAmount ?? rules.defaultProcessingFee ?? 0
      );
    } else if (procRule === 'Threshold') {
      const thresh = product.processingFeeThreshold ?? 100000;
      if (gross >= thresh) {
        procAmt = roundCurrency(product.processingFeeAboveThreshold ?? product.processingFeeAmount ?? 0);
        procNote = `Threshold tier (₱${thresh.toLocaleString('en-PH')} and above)`;
      } else {
        procAmt = 0;
        procNote = `Below ${formatPhp(thresh)} processing-fee threshold`;
      }
    }
    if (procAmt > 0) {
      deductions.push({
        key: 'fixed_fee',
        label: 'Processing / Notarial Fee',
        category: 'release',
        amount: procAmt,
        note: procNote,
      });
    }
  }

  // D. Credit Life Insurance / MRI (fixed 0.60% of gross once; independent of term)
  if (gross > 0) {
    const insRule = product.insuranceRule ?? (product.insuranceRatePerThousandPerYear > 0 ? 'Always' : 'None');
    const qualifiesIns =
      insRule === 'Always' ||
      (insRule === 'AboveMinimum' && gross >= (product.insuranceMinimumAmount ?? 0));
    if (qualifiesIns) {
      const pct = 0.6;
      const insuranceAmt = roundCurrency(gross * (pct / 100));
      if (insuranceAmt > 0) {
        deductions.push({
          key: 'insurance',
          label: `Credit Life Insurance / MRI (${pct.toFixed(2)}% of gross · Paid Separately OTC)`,
          category: 'otc',
          collectionChannel: 'otc',
          amount: insuranceAmt,
          note: `0.60% of gross loan amount, charged once and paid separately over the counter; not deducted from loan proceeds.`,
        });
      }
    }
  }

  // E. Share Capital Deduction Rules (RegularLoan, ShareCapitalLoan, FixedRate)
  if (
    gross > 0 &&
    (product.shareCapitalRule === 'RegularLoan' || product.shareCapitalRule === 'ShareCapitalLoan')
  ) {
    if (shareCapital <= 0) {
      const pctAmt = roundCurrency(gross * (rules.initialShareCapitalRatePercent / 100));
      const scDeduction = Math.max(pctAmt, rules.initialShareCapitalMinDeduction);
      deductions.push({
        key: 'share_capital',
        label: 'Initial Share Capital Retention (New Member)',
        category: 'release',
        amount: roundCurrency(scDeduction),
        note: `Greater of ${rules.initialShareCapitalRatePercent}% of gross (${formatPhp(pctAmt)}) and ${formatPhp(rules.initialShareCapitalMinDeduction)} minimum.`,
      });
    } else if (gross >= rules.highLoanThreshold && shareCapital < rules.highLoanMinShareCapital) {
      const shortfall = roundCurrency(rules.highLoanMinShareCapital - shareCapital);
      deductions.push({
        key: 'share_capital',
        label: `Share Capital Shortfall to ${formatPhp(rules.highLoanMinShareCapital)}`,
        category: 'release',
        amount: shortfall,
        note: `Gross loan ≥ ${formatPhp(rules.highLoanThreshold)} requires at least ${formatPhp(rules.highLoanMinShareCapital)} share capital (uncapped by 6% regular-loan cap).`,
      });
    } else if (product.shareCapitalRule === 'RegularLoan') {
      const ratePct = Math.min(
        product.shareCapitalRetentionPercent > 0
          ? product.shareCapitalRetentionPercent
          : rules.regularShareCapitalRatePercent,
        rules.regularShareCapitalMaxRatePercent
      );
      const scDeduction = roundCurrency(gross * (ratePct / 100));
      if (scDeduction > 0) {
        deductions.push({
          key: 'share_capital',
          label: `Share Capital Build-Up (${ratePct.toFixed(2)}%)`,
          category: 'release',
          amount: scDeduction,
          note:
            gross >= rules.highLoanThreshold
              ? `Existing share capital (${formatPhp(shareCapital)}) already meets ${formatPhp(rules.highLoanMinShareCapital)} requirement.`
              : undefined,
        });
      }
    }
  } else if (gross > 0 && product.shareCapitalRule === 'FixedRate' && product.shareCapitalRetentionPercent > 0) {
    const scDeduction = roundCurrency(gross * (product.shareCapitalRetentionPercent / 100));
    if (scDeduction > 0) {
      deductions.push({
        key: 'share_capital',
        label: `Share Capital Retention (${product.shareCapitalRetentionPercent.toFixed(2)}%)`,
        category: 'release',
        amount: scDeduction,
      });
    }
  }

  // F. Advance Interest (Share Capital Loan 10-month OR Date-Based LumpSum)
  if (advanceInterest10Mo && gross > 0) {
    const advanceInt = roundCurrency(gross * (effectiveAnnualRatePercent / 100));
    deductions.push({
      key: 'advance_interest',
      label: `Upfront Advance Interest (10-Month Term @ ${effectiveAnnualRatePercent.toFixed(2)}%)`,
      category: 'release',
      amount: advanceInt,
      note: 'Deducted upfront; scheduled installments do not charge interest a second time.',
    });
  } else if (advanceInterestDateBased && dateBasedInfo && gross > 0) {
    const advanceInt = roundCurrency(
      gross * (effectiveAnnualRatePercent / 100) * (dateBasedInfo.days / 365)
    );
    if (advanceInt > 0) {
      deductions.push({
        key: 'advance_interest',
        label: `Date-Based Advance Interest (${dateBasedInfo.days} days to ${dateBasedInfo.resolvedEndDate})`,
        category: 'release',
        amount: advanceInt,
        note: `Pro-rated at ${effectiveAnnualRatePercent.toFixed(2)}% p.a. (${dateBasedInfo.days}/365 days) and deducted upfront.`,
      });
    }
  }

  // G. Outstanding balance payoff (itemized by loan type if provided, otherwise single legacy balance)
  const validItems = Array.isArray(outstandingLoanItems)
    ? outstandingLoanItems.filter((item) => computeExistingLoanItemSubtotal(item) > 0)
    : [];

  if (validItems.length > 0) {
    for (const item of validItems) {
      const principal = Math.max(0, roundCurrency(item.principal || 0));
      const interest = Math.max(0, roundCurrency(item.interest || 0));
      const penalty = Math.max(0, roundCurrency(item.penalty || 0));
      const other = Math.max(0, roundCurrency(item.other || 0));
      const subtotal = roundCurrency(principal + interest + penalty + other);
      const parts: string[] = [];
      if (principal > 0) parts.push(`Principal ${formatPhp(principal)}`);
      if (interest > 0) parts.push(`Interest ${formatPhp(interest)}`);
      if (penalty > 0) parts.push(`Penalty ${formatPhp(penalty)}`);
      if (other > 0) parts.push(`Other ${formatPhp(other)}`);
      deductions.push({
        key: `outstanding_item_${item.id}`,
        label: `${item.loanTypeName?.trim() || 'Existing Loan'} Payoff`,
        category: 'outstanding',
        amount: subtotal,
        note: parts.join(' · '),
      });
    }
  } else if (outstanding > 0) {
    deductions.push({
      key: 'outstanding_balance',
      label: 'Outstanding Loan Balance Payoff',
      category: 'outstanding',
      amount: outstanding,
    });
  }

  // H. Apply editable staff overrides cleanly while preserving computed defaults
  for (const item of deductions) {
    item.computedAmount = item.amount;
    if (
      deductionOverrides &&
      Object.prototype.hasOwnProperty.call(deductionOverrides, item.key) &&
      typeof deductionOverrides[item.key] === 'number' &&
      Number.isFinite(deductionOverrides[item.key]) &&
      deductionOverrides[item.key] >= 0
    ) {
      const overrideVal = roundCurrency(deductionOverrides[item.key]);
      item.isOverridden = Math.abs(overrideVal - item.amount) > 0.001;
      item.amount = overrideVal;
    } else {
      item.isOverridden = false;
    }
  }

  // I. Append custom ad-hoc staff deductions
  if (Array.isArray(customDeductions)) {
    for (const custom of customDeductions) {
      const amt = Math.max(0, roundCurrency(Number(custom.amount) || 0));
      const lbl = (custom.label || '').trim();
      if (!lbl && amt <= 0) continue;
      deductions.push({
        key: `custom_${custom.id}`,
        label: lbl || 'Custom Deduction',
        category: custom.category === 'outstanding' ? 'outstanding' : 'release',
        amount: amt,
        computedAmount: amt,
        isOverridden: false,
        isCustom: true,
        note: 'Custom staff-entered deduction',
      });
    }
  }

  // Tag collection channels consistently on proceeds-deducted items
  for (const item of deductions) {
    if (!item.collectionChannel) {
      item.collectionChannel = item.category === 'otc' ? 'otc' : 'proceeds';
    }
  }

  const otcCharges = deductions.filter((d) => d.category === 'otc');
  const otcFilingFee = roundCurrency(
    otcCharges.filter((d) => d.key === 'filing_fee').reduce((acc, d) => acc + d.amount, 0)
  );
  const otcMri = roundCurrency(
    otcCharges.filter((d) => d.key === 'insurance').reduce((acc, d) => acc + d.amount, 0)
  );
  const totalOtcCharges = roundCurrency(otcCharges.reduce((acc, d) => acc + d.amount, 0));

  const totalReleaseDeductions = roundCurrency(
    deductions.filter((d) => d.category === 'release').reduce((acc, d) => acc + d.amount, 0)
  );
  const totalOutstandingDeductions = roundCurrency(
    deductions.filter((d) => d.category === 'outstanding').reduce((acc, d) => acc + d.amount, 0)
  );
  // Proceeds deductions ONLY — OTC charges (Filing Fee, MRI) are paid separately over the counter
  // and NEVER deducted from loan proceeds or double-counted (QA-B-002A).
  const totalDeductions = roundCurrency(totalReleaseDeductions + totalOutstandingDeductions);

  return {
    deductions,
    otcCharges,
    otcFilingFee,
    otcMri,
    totalOtcCharges,
    totalReleaseDeductions,
    totalOutstandingDeductions,
    totalDeductions,
  };
}

/**
 * Computes full assessment, deductions, decision support, policy guidance,
 * share-capital offset, and alternative product suggestions.
 */
export function calculateLoanAssessment(
  inputs: LoanCalculationInputs,
  rawConfig: LoanProductConfiguration
): LoanAssessmentResult {
  const config = normalizeLoanProductConfiguration(rawConfig);
  const product =
    config.products.find((p) => p.productId === inputs.productId) ??
    config.products.find((p) => p.status === 'active') ??
    config.products[0];

  const rules = config.generalRules;
  const effectiveGrossInfo = computeEffectiveGrossAmount(product, inputs);
  const gross = effectiveGrossInfo.grossAmount;
  const netPay = Math.max(0, roundCurrency(inputs.monthlyNetPay || 0));
  const shareCapital = Math.max(0, roundCurrency(inputs.existingShareCapital || 0));
  const itemizedOutstandingTotal = computeExistingLoanItemsTotal(inputs.outstandingLoanItems);
  const outstanding =
    inputs.outstandingLoanItems && inputs.outstandingLoanItems.length > 0
      ? itemizedOutstandingTotal
      : Math.max(0, roundCurrency(inputs.outstandingLoanBalance || 0));
  const age = inputs.borrowerAge;
  const category = inputs.borrowerCategory || 'Member';
  const startDate = inputs.startDate || getTodayIsoDate();

  const eligibleTerms = getEligibleTerms(product, age, category, gross);
  const effectiveTermMonths =
    product.allowAnyTermInRange &&
    inputs.termMonths >= product.allowAnyTermInRange.min &&
    inputs.termMonths <= product.allowAnyTermInRange.max
      ? inputs.termMonths
      : eligibleTerms.length === 0
        ? 0
        : eligibleTerms.includes(inputs.termMonths)
          ? inputs.termMonths
          : eligibleTerms[eligibleTerms.length - 1];

  // Determine effective interest rate (DP tiering auto-resolves unless manually customized away from both tiers)
  let dpAppliedTierNote: string | null = null;
  let effectiveAnnualRatePercent: number;
  if (product.calculationMethod === 'Dp') {
    const withinRate = product.dpTierRateWithinShareCapital ?? 8.0;
    const aboveRate = product.dpTierRateAboveShareCapital ?? product.defaultAnnualRatePercent;
    const withinShareCap = shareCapital > 0 && gross > 0 && gross <= shareCapital;
    const tierRate = withinShareCap ? withinRate : aboveRate;
    const userEnteredCustom =
      Number.isFinite(inputs.annualInterestRatePercent) &&
      inputs.annualInterestRatePercent >= 0 &&
      Math.abs(inputs.annualInterestRatePercent - withinRate) > 0.001 &&
      Math.abs(inputs.annualInterestRatePercent - aboveRate) > 0.001 &&
      Math.abs(inputs.annualInterestRatePercent - product.defaultAnnualRatePercent) > 0.001;
    effectiveAnnualRatePercent = userEnteredCustom ? inputs.annualInterestRatePercent : tierRate;
    dpAppliedTierNote = withinShareCap
      ? `DP Tier 1 (${withinRate.toFixed(2)}% p.a.): Gross loan (${formatPhp(gross)}) is within existing share capital (${formatPhp(shareCapital)}).`
      : `DP Tier 2 (${aboveRate.toFixed(2)}% p.a.): Gross loan (${formatPhp(gross)}) exceeds existing share capital (${formatPhp(shareCapital)}).`;
  } else {
    const defaultRateForTerm = getProductRateForTerm(product, effectiveTermMonths || 12, gross, shareCapital);
    effectiveAnnualRatePercent =
      Number.isFinite(inputs.annualInterestRatePercent) && inputs.annualInterestRatePercent >= 0
        ? inputs.annualInterestRatePercent
        : defaultRateForTerm;
  }
  const effectiveMonthlyRatePercent = roundCurrency((effectiveAnnualRatePercent / 12) * 1000) / 1000;

  const advanceInterest10Mo = isAdvanceInterest10Mo(product, effectiveTermMonths);
  const configuredEndDate = inputs.customEndDate?.trim() || product.endDate || null;
  const dateBasedInfo =
    product.advanceInterestRule === 'DateBased' && configuredEndDate
      ? resolveDaysUntilEndDate(startDate, configuredEndDate)
      : null;
  const advanceInterestDateBased = Boolean(dateBasedInfo && gross > 0);
  const advanceInterestDeductedUpfront = advanceInterest10Mo || advanceInterestDateBased;

  // 1. Suggested loanable amount for selected product
  const suggestion = computeSuggestedLoanableAmount(
    product,
    { monthlyNetPay: netPay, existingShareCapital: shareCapital, borrowerAge: age, borrowerCategory: category },
    effectiveTermMonths,
    effectiveAnnualRatePercent,
    rules
  );

  // 2. Compute itemized proceeds deductions & separate OTC charges using shared formula helper
  const {
    deductions,
    otcCharges,
    otcFilingFee,
    otcMri,
    totalOtcCharges,
    totalReleaseDeductions,
    totalOutstandingDeductions,
    totalDeductions,
  } = computeLoanDeductions({
    product,
    gross,
    effectiveTermMonths,
    effectiveAnnualRatePercent,
    shareCapital,
    outstanding,
    outstandingLoanItems: inputs.outstandingLoanItems,
    deductionOverrides: inputs.deductionOverrides,
    customDeductions: inputs.customDeductions,
    advanceInterest10Mo,
    advanceInterestDateBased,
    dateBasedInfo,
    rules,
  });
  const netProceeds = roundCurrency(gross - totalDeductions);
  const netCashToBorrowerAfterOtc = roundCurrency(netProceeds - totalOtcCharges);

  // 3. Scheduled Payment / Lump-Sum Computation
  let monthlyAmortization = 0;
  let totalScheduledInterest = 0;
  let totalScheduledPayments = 0;
  const isNonAmortizing =
    product.calculationMethod === 'NoAmortization' || product.calculationMethod === 'LumpSum';
  const bonusAdditionalDeductionAmount =
    product.calculationMethod === 'LumpSum' && gross > 0
      ? roundCurrency(product.bonusAdditionalDeduction ?? 0)
      : 0;

  const pctSurcharge =
    !isNonAmortizing && product.monthlySurchargePercent > 0 && gross > 0
      ? roundCurrency(gross * (product.monthlySurchargePercent / 100))
      : 0;
  const fixedSurcharge =
    !isNonAmortizing && (product.monthlyPaymentSurcharge ?? 0) > 0 && gross > 0
      ? roundCurrency(product.monthlyPaymentSurcharge ?? 0)
      : 0;
  const monthlySurchargeAmount = roundCurrency(pctSurcharge + fixedSurcharge);

  if (gross > 0 && effectiveTermMonths > 0) {
    if (product.calculationMethod === 'LumpSum') {
      monthlyAmortization = 0;
      if (advanceInterestDateBased) {
        // Interest was already deducted upfront from net proceeds
        totalScheduledInterest = 0;
        totalScheduledPayments = roundCurrency(gross + bonusAdditionalDeductionAmount);
      } else {
        const lumpInterest = roundCurrency(
          gross * (effectiveAnnualRatePercent / 100) * (effectiveTermMonths / 12)
        );
        totalScheduledInterest = lumpInterest;
        totalScheduledPayments = roundCurrency(gross + lumpInterest + bonusAdditionalDeductionAmount);
      }
    } else if (product.calculationMethod === 'NoAmortization') {
      const oneTimeInterest = roundCurrency(
        gross * (effectiveAnnualRatePercent / 100) * (effectiveTermMonths / 12)
      );
      monthlyAmortization = 0;
      totalScheduledInterest = oneTimeInterest;
      totalScheduledPayments = roundCurrency(gross + oneTimeInterest);
    } else if (advanceInterestDeductedUpfront) {
      monthlyAmortization = roundCurrency(gross / effectiveTermMonths);
      totalScheduledInterest = 0;
      totalScheduledPayments = roundCurrency(gross + monthlySurchargeAmount * effectiveTermMonths);
    } else if (
      product.calculationMethod === 'ApdsDiminishing' ||
      product.calculationMethod === 'Diminishing' ||
      product.calculationMethod === 'Dp'
    ) {
      monthlyAmortization = computeDiminishingMonthlyPayment(
        gross,
        effectiveAnnualRatePercent,
        effectiveTermMonths
      );
      // Reconcile summary totals directly from the exact rounded installment loop so summary
      // interest & total payments match SUM(generateRepaymentSchedule) to the centavo (QA-B-015).
      const monthlyRate = effectiveAnnualRatePercent / 100 / 12;
      let bal = gross;
      let sumInt = 0;
      let sumPay = 0;
      for (let i = 1; i <= effectiveTermMonths; i += 1) {
        const intr = roundCurrency(bal * monthlyRate);
        let prin = i === effectiveTermMonths ? roundCurrency(bal) : roundCurrency(monthlyAmortization - intr);
        if (prin < 0) prin = 0;
        if (prin > bal) prin = roundCurrency(bal);
        bal = roundCurrency(Math.max(0, bal - prin));
        sumInt = roundCurrency(sumInt + intr);
        sumPay = roundCurrency(sumPay + roundCurrency(prin + intr + monthlySurchargeAmount));
      }
      totalScheduledInterest = sumInt;
      totalScheduledPayments = sumPay;
    } else {
      // FlatRate
      monthlyAmortization = computeFlatMonthlyPayment(gross, effectiveAnnualRatePercent, effectiveTermMonths);
      totalScheduledInterest = roundCurrency(
        gross * (effectiveAnnualRatePercent / 100) * (effectiveTermMonths / 12)
      );
      totalScheduledPayments = roundCurrency(
        gross + totalScheduledInterest + monthlySurchargeAmount * effectiveTermMonths
      );
    }
  }

  const totalMonthlyPayment = isNonAmortizing
    ? 0
    : roundCurrency(monthlyAmortization + monthlySurchargeAmount);

  const postDeductionNetPay =
    netPay > 0 && !isNonAmortizing ? roundCurrency(netPay - totalMonthlyPayment) : null;

  // 4. Policy Checks & Decision Support
  const policyChecks: PolicyCheckItem[] = [];

  // Age >= 18 check & Age-Based Term Limit Flagging (Section 6)
  if (age !== null && age < 18) {
    policyChecks.push({
      code: 'AGE_UNDER_18',
      severity: 'block',
      title: 'Borrower Under Legal Age (18)',
      detail: `Borrowers under 18 are not eligible and no term is offered (entered age: ${age}).`,
    });
  } else if (age !== null && product.useAgeBasedTermLimits) {
    const cap = getAgeBasedMaxTermMonths(age);
    const termExceededAgeCap = cap !== null && inputs.termMonths > cap;
    policyChecks.push({
      code: 'AGE_TERM_CAP',
      severity: termExceededAgeCap ? 'warning' : 'pass',
      title: `Age-Based Term Limit (${cap} mos max)`,
      detail: `${termExceededAgeCap ? 'Calculator selects longest configured term within age limit. ' : ''}Borrower age ${age} permits up to ${cap} months under Regular Loan age rules.${gross > 0 && gross < 100000 && (cap ?? 0) >= 72 ? ' Terms of 72–84 months require a gross loan of at least ₱100,000.00.' : ''}`,
    });
  }

  // New-member share capital advisory & ₱500,000 total borrowing retention rule (Section 6)
  if (
    gross > 0 &&
    shareCapital <= 0 &&
    (product.shareCapitalRule === 'RegularLoan' || product.shareCapitalRule === 'ShareCapitalLoan')
  ) {
    policyChecks.push({
      code: 'NEW_MEMBER_SHARE_CAPITAL',
      severity: 'warning',
      title: 'Share Capital Below Recommended Level',
      detail: `Member with no entered share capital is treated as new member (initial retention of at least ${formatPhp(rules.initialShareCapitalMinDeduction)} applied).`,
    });
  }

  if (gross >= rules.highLoanThreshold && product.shareCapitalRule !== 'None') {
    policyChecks.push({
      code: 'HIGH_LOAN_SC_THRESHOLD',
      severity: shareCapital < rules.highLoanMinShareCapital ? 'warning' : 'pass',
      title: `₱${rules.highLoanMinShareCapital.toLocaleString('en-PH')} Share Capital Threshold Reached`,
      detail: `${formatPhp(rules.highLoanMinShareCapital)} minimum applies if total borrowing reaches ${formatPhp(rules.highLoanThreshold)}. Verify aggregate cooperative loans across all accounts.`,
    });
  }

  // DP Tier info check
  if (dpAppliedTierNote) {
    policyChecks.push({
      code: 'DP_RATE_TIER',
      severity: 'pass',
      title: 'Regular Loan - DP Tiered Interest Rate Applied',
      detail: dpAppliedTierNote,
    });
  }

  // DepEd APDS Regulatory Checks (DO 020, s. 2026 & GAA)
  if (product.isApds) {
    const apdsFloor = Math.max(DEPED_APDS_CEILINGS.minNetTakeHomePay, product.minNetPay ?? rules.apdsMinNetPayFloor);
    const rateCeiling = getDepEdApdsRateCeiling(effectiveTermMonths || 12);

    if (effectiveAnnualRatePercent > rateCeiling + 0.0001) {
      policyChecks.push({
        code: 'DEPED_RATE_CEILING',
        severity: 'block',
        title: 'DepEd APDS Interest Rate Ceiling Exceeded',
        detail: `Selected rate (${effectiveAnnualRatePercent.toFixed(3)}% p.a.) exceeds the DepEd Order No. 020, s. 2026 ceiling of ${rateCeiling.toFixed(3)}% p.a. for a ${effectiveTermMonths}-month APDS loan.`,
      });
    } else {
      policyChecks.push({
        code: 'DEPED_RATE_OK',
        severity: 'pass',
        title: `DepEd APDS Rate Compliant (${effectiveAnnualRatePercent.toFixed(3)}% ≤ ${rateCeiling.toFixed(3)}%)`,
        detail: `Diminishing-balance rate complies with ${DEPED_APDS_CEILINGS.orderReference}.`,
      });
    }

    const actualUpfrontFeeTotal = roundCurrency(
      deductions
        .filter((d) => d.category === 'release' && d.key !== 'share_capital' && d.key !== 'fixed_fee')
        .reduce((acc, d) => acc + d.amount, 0)
    );
    const actualUpfrontFeePercent = gross > 0 ? (actualUpfrontFeeTotal / gross) * 100 : product.serviceFeePercent;

    if (
      product.serviceFeePercent > DEPED_APDS_CEILINGS.maxUpfrontChargePercent + 0.0001 ||
      (gross > 0 && actualUpfrontFeePercent > DEPED_APDS_CEILINGS.maxUpfrontChargePercent + 0.0001)
    ) {
      policyChecks.push({
        code: 'DEPED_FEE_CEILING',
        severity: 'block',
        title: 'DepEd Upfront Charge Ceiling Exceeded',
        detail: `Effective upfront release charge (${actualUpfrontFeePercent.toFixed(2)}% / ${formatPhp(actualUpfrontFeeTotal)}) exceeds the 6.00% DepEd APDS statutory cap.`,
      });
    }

    if (netPay <= apdsFloor) {
      policyChecks.push({
        code: 'APDS_NTHP_INPUT_LOW',
        severity: 'block',
        title: 'APDS Net Pay Does Not Exceed Minimum Floor',
        detail: `Entered monthly net pay (${formatPhp(netPay)}) must exceed the mandatory ${formatPhp(apdsFloor)} GAA Net Take-Home Pay (NTHP) floor.`,
      });
    } else if (postDeductionNetPay !== null && postDeductionNetPay < apdsFloor) {
      policyChecks.push({
        code: 'APDS_NTHP_BREACH',
        severity: 'block',
        title: 'Post-Deduction NTHP Breaches ₱5,000.00 GAA Floor',
        detail: `Monthly net pay (${formatPhp(netPay)}) minus monthly amortization (${formatPhp(totalMonthlyPayment)}) leaves ${formatPhp(postDeductionNetPay)}, which is below the non-waivable ${formatPhp(apdsFloor)} GAA minimum.`,
      });
    } else if (postDeductionNetPay !== null) {
      policyChecks.push({
        code: 'APDS_NTHP_PASS',
        severity: 'pass',
        title: `GAA NTHP Safeguard Met (${formatPhp(postDeductionNetPay)} remaining)`,
        detail: `Remaining take-home pay exceeds the mandatory ${formatPhp(apdsFloor)} floor after ${formatPhp(totalMonthlyPayment)}/mo APDS deduction.`,
      });
    }
  }

  // Minimum Net Proceeds Check (Section 4 & 6: ₱15,000 Regular Loans, ₱5,000 APDS, ₱3,000 Other Loans)
  const isSavingsDeposit = product.productId === 'LEGACY-SAVINGS-DEPOSIT';
  const minNetProceedsThreshold =
    product.loanableAmountMinimumNet ??
    (product.isApds
      ? rules.apdsMinNetPayFloor
      : product.isRegularLoan
        ? rules.regularMinNetProceeds
        : rules.otherMinNetProceeds);
  const minNetLabel = product.isApds
    ? 'APDS'
    : product.isRegularLoan
      ? 'regular-loan'
      : 'other-loan';
  if (!isSavingsDeposit && gross > 0 && netProceeds < minNetProceedsThreshold) {
    policyChecks.push({
      code: 'NET_PROCEEDS_BELOW_MIN',
      severity: netProceeds <= 0 ? 'block' : 'warning',
      title: `Net Proceeds Below ${formatPhp(minNetProceedsThreshold)} Minimum`,
      detail: `Computed net proceeds (${formatPhp(netProceeds)}) are below the configured ${minNetLabel} minimum of ${formatPhp(minNetProceedsThreshold)}.`,
    });
  } else if (!isSavingsDeposit && gross > 0) {
    policyChecks.push({
      code: 'NET_PROCEEDS_OK',
      severity: 'pass',
      title: 'Minimum Net Proceeds Met',
      detail: `Net proceeds (${formatPhp(netProceeds)}) meet the ${formatPhp(minNetProceedsThreshold)} ${minNetLabel} minimum.`,
    });
  }

  // Gross amount vs Product Max / Global Max / Suggestion (Section 5 & 6)
  if (gross > 0 && !product.hasNoLoanableAmountLimit && product.maxAmount !== null && gross > product.maxAmount) {
    policyChecks.push({
      code: 'GROSS_ABOVE_PRODUCT_MAX',
      severity: 'warning',
      title: 'Gross Amount Exceeds Product Schedule Limit',
      detail: `Entered gross amount (${formatPhp(gross)}) exceeds the configured ${product.name} limit of ${formatPhp(product.maxAmount)}. Amounts above listed limits remain subject to cooperative approval.`,
    });
  }

  if (gross > 0 && !product.hasNoLoanableAmountLimit && gross > rules.globalMaxSuggestedLoan) {
    policyChecks.push({
      code: 'GROSS_ABOVE_GLOBAL_MAX',
      severity: 'warning',
      title: 'Gross Amount Exceeds Global Suggested Maximum',
      detail: `Entered gross amount (${formatPhp(gross)}) exceeds the global suggested cap of ${formatPhp(rules.globalMaxSuggestedLoan)}.`,
    });
  }

  if (
    gross > 0 &&
    (product.amountRule === 'ShareCapitalMultiplier' ||
      product.amountRule === 'Dp' ||
      (product.isShareCapitalLoan && product.shareCapitalMultiplier !== null)) &&
    product.shareCapitalMultiplier !== null &&
    shareCapital > 0
  ) {
    const multLimit = roundCurrency(shareCapital * product.shareCapitalMultiplier);
    if (gross > multLimit) {
      policyChecks.push({
        code: 'SC_MULTIPLIER_EXCEEDED',
        severity: 'warning',
        title: 'Amount Exceeds Share-Capital Multiplier Limit',
        detail: `Entered gross (${formatPhp(gross)}) exceeds ${product.shareCapitalMultiplier}× existing share capital (${formatPhp(multLimit)}).`,
      });
    }
  }

  if (gross > 0 && suggestion.amount !== null && suggestion.amount > 0 && gross > suggestion.amount) {
    policyChecks.push({
      code: 'GROSS_ABOVE_SUGGESTION',
      severity: 'warning',
      title: 'Entered gross amount exceeds configured suggestion for the selected product',
      detail: `Entered gross (${formatPhp(gross)}) exceeds the configured suggestion (${formatPhp(suggestion.amount)}) for ${product.name}. Subject to cooperative approval.`,
    });
  }

  // 5. Reassessment timing estimate when regular-loan net proceeds are below minimum
  let reassessmentEstimate: ReassessmentEstimate | null = null;
  if (product.isRegularLoan && gross > 0 && netProceeds < minNetProceedsThreshold) {
    const shortfall = roundCurrency(minNetProceedsThreshold - netProceeds);
    const monthlyPaydownProxy =
      totalMonthlyPayment > 0
        ? totalMonthlyPayment * 0.72
        : Math.max(1000, (netPay - DEPED_APDS_CEILINGS.minNetTakeHomePay) * 0.72);
    const estMonths = Math.max(1, Math.ceil(shortfall / Math.max(500, monthlyPaydownProxy)));
    reassessmentEstimate = {
      estimatedMonthsToWait: estMonths,
      shortfallAmount: shortfall,
      note: `Advisory estimate: Reassess after approximately ${estMonths} successful monthly payment${estMonths === 1 ? '' : 's'} (estimated shortfall ${formatPhp(shortfall)}). Final eligibility remains subject to cooperative review.`,
    };
  }

  // 6. Share-Capital Offset Guidance (respects ₱35,000 minimum, Age 55 maximum, and ShowOffsetNote)
  const offsetMaxAge = product.offsetMaxAge ?? rules.defaultOffsetMaxAge;
  const offsetRetainedMinimum =
    gross >= rules.highLoanThreshold
      ? rules.highLoanMinShareCapital
      : product.offsetMinShareCapital || rules.defaultOffsetMinShareCapital;
  const ageExceedsOffsetMax = age !== null && age > offsetMaxAge;
  const showOffsetNote = Boolean(product.showOffsetNote);
  const availableForOffset =
    ageExceedsOffsetMax || !showOffsetNote
      ? 0
      : Math.max(0, roundCurrency(shareCapital - offsetRetainedMinimum));

  let offsetNote: string;
  if (!showOffsetNote) {
    offsetNote = `Share-capital offset note is not applicable to ${product.name}.`;
  } else if (ageExceedsOffsetMax) {
    offsetNote = `Share-capital offset is not eligible because borrower age (${age}) exceeds the maximum offset age of ${offsetMaxAge} years.`;
  } else if (gross >= rules.highLoanThreshold) {
    offsetNote = `Gross loan is ${formatPhp(rules.highLoanThreshold)} or more: at least ${formatPhp(rules.highLoanMinShareCapital)} share capital must be retained (max age ${offsetMaxAge}). Available offset: ${formatPhp(availableForOffset)}.`;
  } else {
    offsetNote = `Retains configured minimum of ${formatPhp(offsetRetainedMinimum)} (max offset age: ${offsetMaxAge} years; available offset: ${formatPhp(availableForOffset)}). Reminder: ${formatPhp(rules.highLoanMinShareCapital)} minimum applies if total borrowing reaches ${formatPhp(rules.highLoanThreshold)}.`;
  }

  const shareCapitalOffset: ShareCapitalOffsetGuidance = {
    applicable: showOffsetNote && shareCapital > 0 && !ageExceedsOffsetMax,
    showNote: showOffsetNote,
    retainedMinimum: offsetRetainedMinimum,
    maxEligibleAge: offsetMaxAge,
    availableForOffset,
    note: offsetNote,
  };

  // 7. Alternative Product Estimates (AssessLoanSuggestions flow — Sections 7 & 9)
  const isRenewal = totalOutstandingDeductions > 0 || outstanding > 0 || (gross > 0 && netProceeds <= 0);
  const isEligibleForRenewal = Boolean(product.isEligibleForRenewal) && !(product.isShareCapitalLoan && isRenewal);
  const shareCapitalRenewalExclusionNote = isRenewal
    ? 'Share Capital Loan is not suggested for a renewal calculation, defined here as having an outstanding-balance deduction or zero/negative net proceeds.'
    : null;
  const suggestionAlts: AlternativeLoanEstimate[] = [];
  const apdsAlts: AlternativeLoanEstimate[] = [];

  for (const other of config.products) {
    if (other.status !== 'active' || other.productId === product.productId) continue;
    // Share Capital Loan is not suggested for renewal calculations
    if (other.isShareCapitalLoan && isRenewal) continue;

    // Net-pay-based estimates ONLY for enabled products with Suggestions or Apds rules
    if (other.amountRule !== 'Suggestions' && other.amountRule !== 'Apds') continue;

    const isOtherApds = other.isApds || other.amountRule === 'Apds';

    // Check minimum net pay thresholds
    if (isOtherApds) {
      const otherApdsMin = Math.max(DEPED_APDS_CEILINGS.minNetTakeHomePay, other.minNetPay ?? rules.apdsMinNetPayFloor);
      if (netPay <= DEPED_APDS_CEILINGS.minNetTakeHomePay || netPay <= otherApdsMin) {
        continue;
      }
    } else {
      const otherSurcharge = Math.max(0, other.monthlyPaymentSurcharge ?? 0);
      if (netPay <= otherSurcharge) {
        continue;
      }
    }

    // Age-term compatibility check
    const otherTerms = getEligibleTerms(other, age, category, 0);
    if (otherTerms.length === 0) continue;
    const altTerm =
      other.defaultTermMonths && otherTerms.includes(other.defaultTermMonths)
        ? other.defaultTermMonths
        : otherTerms[otherTerms.length - 1];
    const altRate = getProductRateForTerm(other, altTerm);
    const altSug = computeSuggestedLoanableAmount(
      other,
      { monthlyNetPay: netPay, existingShareCapital: shareCapital, borrowerAge: age, borrowerCategory: category },
      altTerm,
      altRate,
      rules
    );
    if (!altSug.amount || altSug.amount < other.minAmount) continue;

    // Compute exact deductions & net proceeds for the candidate alternative (Section 9 AssessLoanSuggestions)
    const altDed = computeLoanDeductions({
      product: other,
      gross: altSug.amount,
      effectiveTermMonths: altTerm,
      effectiveAnnualRatePercent: altRate,
      shareCapital,
      outstanding,
      advanceInterest10Mo: isAdvanceInterest10Mo(other, altTerm),
      advanceInterestDateBased: false,
      dateBasedInfo: null,
      rules,
    });
    const altNetProceeds = roundCurrency(altSug.amount - altDed.totalDeductions);
    const otherMinNetRequired =
      other.loanableAmountMinimumNet ??
      (isOtherApds
        ? rules.apdsMinNetPayFloor
        : other.isRegularLoan
          ? rules.regularMinNetProceeds
          : rules.otherMinNetProceeds);

    if (altNetProceeds < otherMinNetRequired) {
      continue;
    }

    const altBase =
      other.calculationMethod === 'FlatRate'
        ? computeFlatMonthlyPayment(altSug.amount, altRate, altTerm)
        : computeDiminishingMonthlyPayment(altSug.amount, altRate, altTerm);
    const altPctSurcharge = other.monthlySurchargePercent
      ? roundCurrency(altSug.amount * (other.monthlySurchargePercent / 100))
      : 0;
    const altMonthly = roundCurrency(altBase + (other.monthlyPaymentSurcharge ?? 0) + altPctSurcharge);
    const entry: AlternativeLoanEstimate = {
      productId: other.productId,
      productName: other.name,
      group: isOtherApds ? 'apds' : 'suggestions',
      estimatedMaxAmount: altSug.amount,
      estimatedNetProceeds: altNetProceeds,
      termMonths: altTerm,
      annualRatePercent: altRate,
      estimatedMonthlyAmortization: altMonthly,
      reason: altSug.reason,
    };
    if (isOtherApds) {
      apdsAlts.push(entry);
    } else {
      suggestionAlts.push(entry);
    }
  }

  // Section 7.B Display Order: 1. Suggestions-rule products, 2. APDS alternatives, 3. Emergency consideration
  const alternatives: AlternativeLoanEstimate[] = [...suggestionAlts, ...apdsAlts];

  // Emergency Loan consideration when net pay === 5,000 or current calculation has no net proceeds
  // Suppressed if Emergency Loan itself is selected and has no net proceeds
  const needsEmergencyConsideration = netPay === 5000 || (gross > 0 && netProceeds <= 0);
  const emergencyProduct = config.products.find((p) => p.isEmergencyLoan && p.status === 'active');
  const suppressEmergency = Boolean(product.isEmergencyLoan && gross > 0 && netProceeds <= 0);
  if (
    needsEmergencyConsideration &&
    !suppressEmergency &&
    emergencyProduct &&
    !alternatives.some((a) => a.productId === emergencyProduct.productId)
  ) {
    alternatives.push({
      productId: emergencyProduct.productId,
      productName: emergencyProduct.name,
      group: 'emergency',
      estimatedMaxAmount: null,
      estimatedNetProceeds: null,
      rangeLabel: '₱5,000.00 – ₱20,000.00',
      termMonths: emergencyProduct.allowedTermsMonths[0] || 12,
      annualRatePercent: emergencyProduct.defaultAnnualRatePercent,
      estimatedMonthlyAmortization: null,
      reason:
        'Listed for consideration in the ₱5,000–₱20,000 range when net pay is at ₱5,000 or net proceeds are non-positive, subject to product and account eligibility.',
    });
  }

  // 8. Overall Decision Status
  const hasBlocks = policyChecks.some((c) => c.severity === 'block');
  const hasWarnings = policyChecks.some((c) => c.severity === 'warning');
  let decisionStatus: 'eligible' | 'review_required' | 'ineligible' = 'eligible';
  let decisionHeadline = 'May Apply / Renew Now';
  let decisionSummary =
    'All configured policy checks pass. Final approval remains subject to QPSTEMPC credit verification.';

  if (gross <= 0) {
    decisionStatus = hasBlocks ? 'ineligible' : 'review_required';
    decisionHeadline = hasBlocks ? 'Policy Block Detected' : 'Enter Gross Loan Amount';
    decisionSummary = hasBlocks
      ? 'One or more mandatory eligibility or DepEd APDS policy checks require resolution.'
      : 'Enter a gross loan amount (or apply the suggested loanable amount) to complete the assessment.';
  } else if (hasBlocks) {
    decisionStatus = 'ineligible';
    decisionHeadline = 'Not Eligible Under Current Inputs';
    decisionSummary =
      'One or more mandatory rules (age, GAA ₱5,000 NTHP floor, DepEd APDS ceilings, or positive net proceeds) failed. Review the highlighted policy checks.';
  } else if (hasWarnings) {
    decisionStatus = 'review_required';
    decisionHeadline = 'Policy Checks Need Cooperative Review';
    decisionSummary =
      'Calculation completed with advisory policy flags. Adjustments or committee approval may be required before release.';
  }

  const depedComplianceNote = product.isApds
    ? `DepEd APDS Compliance (${DEPED_APDS_CEILINGS.orderReference}): Diminishing-balance ceiling ≤ 7.500% (1 yr), ≤ 9.000% (2 yrs), ≤ 9.660% (3–7 yrs); upfront charges ≤ 6.00%; mandatory ₱5,000.00/mo GAA NTHP floor; no loan splitting; written Authority to Deduct and borrower loan-literacy briefing required prior to release.`
    : null;

  const eirAnalysis =
    !isNonAmortizing && gross > 0 && effectiveTermMonths > 0 && totalMonthlyPayment > 0
      ? computeDualScenarioEir({
          gross,
          termMonths: effectiveTermMonths,
          monthlyPayment: totalMonthlyPayment,
          deductions,
        })
      : null;

  return {
    productId: product.productId,
    productName: product.name,
    isApds: product.isApds,
    calculationMethod: product.calculationMethod,
    grossAmountRule: product.grossAmountRule ?? 'UserEntered',
    borrowerCategory: category,
    eligibleTerms,
    effectiveTermMonths,
    effectiveAnnualRatePercent,
    effectiveMonthlyRatePercent,
    grossAmount: gross,
    carUnitPrice: effectiveGrossInfo.carUnitPrice,
    carDownPaymentAmount: effectiveGrossInfo.carDownPaymentAmount,
    suggestedLoanableAmount: suggestion.amount,
    suggestedLoanableReason: suggestion.reason,
    deductions,
    otcCharges,
    otcFilingFee,
    otcMri,
    totalOtcCharges,
    totalCashDueOtc: totalOtcCharges,
    totalReleaseDeductions,
    totalOutstandingDeductions,
    totalDeductions,
    netProceeds,
    netCashToBorrowerAfterOtc,
    eirAnalysis,
    monthlyAmortization,
    monthlySurchargeAmount,
    totalMonthlyPayment,
    bonusAdditionalDeductionAmount,
    totalScheduledPayments,
    totalScheduledInterest,
    postDeductionNetPay,
    advanceInterestDeductedUpfront,
    lumpSumEndDate: dateBasedInfo?.resolvedEndDate ?? null,
    isEligibleForRenewal,
    isRenewalCalculation: isRenewal,
    shareCapitalRenewalExclusionNote,
    dpAppliedTierNote,
    decisionStatus,
    decisionHeadline,
    decisionSummary,
    policyChecks,
    shareCapitalOffset,
    alternatives,
    reassessmentEstimate,
    depedComplianceNote,
  };
}

/**
 * Lazy-computed installment schedule.
 * Products with `NoAmortization` or `LumpSum` return an empty schedule.
 * Final installment is adjusted to clear rounding cleanly to ₱0.00.
 */
export function generateRepaymentSchedule(
  inputs: LoanCalculationInputs,
  product: LoanProductDefinition,
  assessment: LoanAssessmentResult
): ScheduleInstallmentRow[] {
  if (
    product.calculationMethod === 'NoAmortization' ||
    product.calculationMethod === 'LumpSum' ||
    assessment.grossAmount <= 0 ||
    assessment.effectiveTermMonths <= 0
  ) {
    return [];
  }

  const n = assessment.effectiveTermMonths;
  const principal = assessment.grossAmount;
  const startDate = inputs.startDate || getTodayIsoDate();
  const monthlyRate = assessment.effectiveAnnualRatePercent / 100 / 12;
  const surcharge = assessment.monthlySurchargeAmount;
  const rows: ScheduleInstallmentRow[] = [];

  let balance = principal;

  if (assessment.advanceInterestDeductedUpfront) {
    const basePrincipal = roundCurrency(principal / n);
    for (let i = 1; i <= n; i += 1) {
      const begin = balance;
      const prin = i === n ? roundCurrency(begin) : Math.min(basePrincipal, begin);
      const end = roundCurrency(Math.max(0, begin - prin));
      rows.push({
        installmentNumber: i,
        dueDate: addMonthsIso(startDate, i),
        beginningBalance: begin,
        principalPayment: prin,
        interestPayment: 0,
        surchargePayment: surcharge,
        totalPayment: roundCurrency(prin + surcharge),
        endingBalance: end,
      });
      balance = end;
    }
    return rows;
  }

  if (product.calculationMethod === 'FlatRate') {
    const totalInt = roundCurrency(principal * (assessment.effectiveAnnualRatePercent / 100) * (n / 12));
    const basePrincipal = roundCurrency(principal / n);
    const baseInterest = roundCurrency(totalInt / n);
    let interestRemaining = totalInt;

    for (let i = 1; i <= n; i += 1) {
      const begin = balance;
      const prin = i === n ? roundCurrency(begin) : Math.min(basePrincipal, begin);
      const intr = i === n ? roundCurrency(Math.max(0, interestRemaining)) : baseInterest;
      const end = roundCurrency(Math.max(0, begin - prin));
      interestRemaining = roundCurrency(interestRemaining - intr);
      rows.push({
        installmentNumber: i,
        dueDate: addMonthsIso(startDate, i),
        beginningBalance: begin,
        principalPayment: prin,
        interestPayment: intr,
        surchargePayment: surcharge,
        totalPayment: roundCurrency(prin + intr + surcharge),
        endingBalance: end,
      });
      balance = end;
    }
    return rows;
  }

  // Diminishing / APDS Diminishing / Dp
  const basePmt = assessment.monthlyAmortization;
  for (let i = 1; i <= n; i += 1) {
    const begin = balance;
    const intr = roundCurrency(begin * monthlyRate);
    let prin = i === n ? roundCurrency(begin) : roundCurrency(basePmt - intr);
    if (prin < 0) prin = 0;
    if (prin > begin) prin = roundCurrency(begin);
    const end = roundCurrency(Math.max(0, begin - prin));
    rows.push({
      installmentNumber: i,
      dueDate: addMonthsIso(startDate, i),
      beginningBalance: begin,
      principalPayment: prin,
      interestPayment: intr,
      surchargePayment: surcharge,
      totalPayment: roundCurrency(prin + intr + surcharge),
      endingBalance: end,
    });
    balance = end;
  }

  return rows;
}

/**
 * Lazy-computed term & loanable capacity comparison across all eligible terms for the selected product.
 * Compares both the suggested maximum loanable amount per term and scheduled payment figures.
 * LumpSum & NoAmortization return an empty comparison.
 */
export function generateTermComparison(
  inputs: LoanCalculationInputs,
  rawConfig: LoanProductConfiguration
): TermComparisonRow[] {
  const config = normalizeLoanProductConfiguration(rawConfig);
  const product = config.products.find((p) => p.productId === inputs.productId);
  if (
    !product ||
    product.calculationMethod === 'NoAmortization' ||
    product.calculationMethod === 'LumpSum'
  ) {
    return [];
  }

  const effectiveGross = computeEffectiveGrossAmount(product, inputs).grossAmount;
  const candidateTerms = getEligibleTerms(
    product,
    inputs.borrowerAge,
    inputs.borrowerCategory,
    0
  );
  if (candidateTerms.length === 0) {
    return [];
  }

  const apdsFloor = Math.max(
    DEPED_APDS_CEILINGS.minNetTakeHomePay,
    product.minNetPay ?? config.generalRules.apdsMinNetPayFloor
  );
  const fixedSurcharge = Math.max(0, product.monthlyPaymentSurcharge ?? 0);

  const rows: TermComparisonRow[] = [];
  for (const term of candidateTerms) {
    const rateForTerm = product.isApds
      ? getProductRateForTerm(product, term)
      : inputs.annualInterestRatePercent;

    const sug = computeSuggestedLoanableAmount(
      product,
      {
        monthlyNetPay: inputs.monthlyNetPay,
        existingShareCapital: inputs.existingShareCapital,
        borrowerAge: inputs.borrowerAge,
        borrowerCategory: inputs.borrowerCategory,
      },
      term,
      rateForTerm,
      config.generalRules
    );

    const suggestedAmt = sug.amount;

    // For age-based Regular Loans, 72m and 84m require >= ₱100,000 gross OR suggested capacity >= ₱100,000
    if (
      product.useAgeBasedTermLimits &&
      term >= 72 &&
      effectiveGross < 100000 &&
      (suggestedAmt === null || suggestedAmt < 100000)
    ) {
      continue;
    }

    const scenarioGross = effectiveGross > 0 ? effectiveGross : Math.max(0, suggestedAmt ?? 0);
    const scenarioAssessment = calculateLoanAssessment(
      {
        ...inputs,
        grossAmount: scenarioGross,
        termMonths: term,
        annualInterestRatePercent: rateForTerm,
      },
      config
    );

    let suggestedMonthlyPayment: number | null = null;
    if (suggestedAmt !== null && suggestedAmt > 0) {
      const pctSurcharge =
        product.monthlySurchargePercent > 0
          ? roundCurrency(suggestedAmt * (product.monthlySurchargePercent / 100))
          : 0;
      const basePmt = isAdvanceInterest10Mo(product, term)
        ? roundCurrency(suggestedAmt / term)
        : product.calculationMethod === 'FlatRate'
          ? computeFlatMonthlyPayment(suggestedAmt, rateForTerm, term)
          : computeDiminishingMonthlyPayment(suggestedAmt, rateForTerm, term);
      suggestedMonthlyPayment = roundCurrency(basePmt + pctSurcharge + fixedSurcharge);
    }

    const postNthp = scenarioAssessment.postDeductionNetPay;
    const meetsNthpFloor =
      !product.isApds || (postNthp !== null && postNthp >= apdsFloor && inputs.monthlyNetPay > apdsFloor);

    rows.push({
      termMonths: term,
      annualRatePercent: scenarioAssessment.effectiveAnnualRatePercent,
      suggestedLoanableAmount: suggestedAmt,
      suggestedMonthlyPayment,
      monthlyPayment: scenarioAssessment.totalMonthlyPayment,
      totalInterest: scenarioAssessment.totalScheduledInterest,
      totalScheduledPayments: scenarioAssessment.totalScheduledPayments,
      postDeductionNetPay: postNthp,
      isCurrentTerm: term === inputs.termMonths,
      meetsNthpFloor,
    });
  }

  return rows;
}

/**
 * Validates LoanProductConfiguration against structural invariants and DepEd APDS statutory ceilings.
 */
export function validateLoanProductConfiguration(
  config: LoanProductConfiguration
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  const gr = config.generalRules;

  if (!gr) {
    errors.push('General loan rules are required.');
    return { valid: false, errors };
  }

  if (gr.apdsMinNetPayFloor < DEPED_APDS_CEILINGS.minNetTakeHomePay) {
    errors.push(
      `APDS minimum net take-home pay floor (${formatPhp(gr.apdsMinNetPayFloor)}) cannot be set below the mandatory ₱5,000.00 GAA floor.`
    );
  }
  if (gr.regularMinNetProceeds < 0 || gr.otherMinNetProceeds < 0) {
    errors.push('Minimum net proceeds thresholds cannot be negative.');
  }
  if (gr.highLoanThreshold <= 0 || gr.highLoanMinShareCapital < 0) {
    errors.push('High-loan share-capital thresholds must be valid positive values.');
  }

  const seenIds = new Set<string>();
  for (const p of config.products) {
    if (!p.productId || !p.name.trim()) {
      errors.push('Every loan product must have a stable product ID and non-empty name.');
      continue;
    }
    if (seenIds.has(p.productId)) {
      errors.push(`Duplicate product ID detected: ${p.productId}`);
    }
    seenIds.add(p.productId);

    if (p.minAmount < 0) {
      errors.push(`${p.name}: minimum amount cannot be negative.`);
    }
    if (p.maxAmount !== null && p.maxAmount < p.minAmount) {
      errors.push(`${p.name}: maximum amount cannot be less than minimum amount.`);
    }
    if (p.allowedTermsMonths.length === 0) {
      errors.push(`${p.name}: at least one allowed repayment term is required.`);
    }

    if (p.isApds) {
      if (p.serviceFeePercent > DEPED_APDS_CEILINGS.maxUpfrontChargePercent + 0.0001) {
        errors.push(
          `${p.name}: Upfront service/other charge (${p.serviceFeePercent.toFixed(2)}%) exceeds the DepEd APDS 6.00% statutory ceiling (${DEPED_APDS_CEILINGS.orderReference}).`
        );
      }
      if ((p.monthlyPaymentSurcharge ?? 0) > 0 || (p.monthlySurchargePercent ?? 0) > 0) {
        errors.push(
          `${p.name}: Monthly payment surcharges are prohibited on DepEd APDS products (management-approved removal under QA-B-002C).`
        );
      }
      if ((p.minNetPay ?? DEPED_APDS_CEILINGS.minNetTakeHomePay) < DEPED_APDS_CEILINGS.minNetTakeHomePay) {
        errors.push(
          `${p.name}: Minimum net pay cannot be below the ₱5,000.00 GAA Net Take-Home Pay floor.`
        );
      }
      const overMaxTerm = p.allowedTermsMonths.filter((t) => t > DEPED_APDS_CEILINGS.maxTermMonths);
      if (overMaxTerm.length > 0) {
        errors.push(
          `${p.name}: APDS terms (${overMaxTerm.join(', ')} mos) exceed the 84-month (7-year) DepEd APDS maximum.`
        );
      }
      for (const term of p.allowedTermsMonths) {
        const rate = p.termRatesAnnualPercent[String(term)] ?? p.defaultAnnualRatePercent;
        const ceiling = getDepEdApdsRateCeiling(term);
        if (rate > ceiling + 0.0001) {
          errors.push(
            `${p.name}: ${term}-month annual rate (${rate.toFixed(3)}%) exceeds DepEd APDS ceiling of ${ceiling.toFixed(3)}% p.a.`
          );
        }
      }
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Formats a clear, structured assessment summary for sending in Member Communications.
 */
export function formatAssessmentForChat(
  assessment: LoanAssessmentResult,
  inputs: LoanCalculationInputs,
  assessmentCode?: string
): string {
  const lines: string[] = [
    `QPSTEMPC Loan Assessment Summary${assessmentCode ? ` (${assessmentCode})` : ''}`,
    `Member: ${inputs.memberName || 'Walk-in Member'}${inputs.membershipNumber ? ` · Mem# ${inputs.membershipNumber}` : ''}`,
    `Loan Product: ${assessment.productName} (${assessment.borrowerCategory})`,
  ];

  if (assessment.carUnitPrice && assessment.carDownPaymentAmount !== null) {
    lines.push(
      `Vehicle Unit Price: ${formatPhp(assessment.carUnitPrice)} (Down Payment: ${formatPhp(assessment.carDownPaymentAmount)})`
    );
  }

  lines.push(`Gross Loan Amount: ${formatPhp(assessment.grossAmount)}`);
  lines.push(
    `Repayment Term: ${assessment.effectiveTermMonths} months @ ${assessment.effectiveAnnualRatePercent.toFixed(3)}% p.a. (${assessment.calculationMethod})`
  );

  if (assessment.calculationMethod === 'LumpSum') {
    if (assessment.totalScheduledInterest > 0) {
      lines.push(`Lump-Sum Interest (${assessment.effectiveTermMonths} mos): ${formatPhp(assessment.totalScheduledInterest)}`);
    }
    if (assessment.bonusAdditionalDeductionAmount > 0) {
      lines.push(`Bonus Additional Deduction: ${formatPhp(assessment.bonusAdditionalDeductionAmount)}`);
    }
    lines.push(
      `Total Due at Term End${assessment.lumpSumEndDate ? ` (${assessment.lumpSumEndDate})` : ''}: ${formatPhp(assessment.totalScheduledPayments)}`
    );
  } else if (assessment.calculationMethod !== 'NoAmortization') {
    lines.push(
      `Estimated Monthly Amortization: ${formatPhp(assessment.totalMonthlyPayment)} / month${assessment.monthlySurchargeAmount > 0 ? ` (includes ${formatPhp(assessment.monthlySurchargeAmount)}/mo surcharge)` : ''}`
    );
  }

  const proceedsDeductions = assessment.deductions.filter((d) => d.category !== 'otc');
  if (proceedsDeductions.length > 0) {
    lines.push('');
    lines.push('Estimated Deductions from Loan Proceeds:');
    for (const d of proceedsDeductions) {
      lines.push(`• ${d.label}: ${formatPhp(d.amount)}`);
    }
  }

  lines.push(`Total Proceeds Deductions: ${formatPhp(assessment.totalDeductions)}`);
  lines.push(`Estimated Net Proceeds: ${formatPhp(assessment.netProceeds)}`);

  if (assessment.otcCharges && assessment.otcCharges.length > 0) {
    lines.push('');
    lines.push('Separate Over-the-Counter (OTC) Charges (Paid Separately — Not Deducted from Proceeds):');
    for (const otc of assessment.otcCharges) {
      lines.push(`• ${otc.label}: ${formatPhp(otc.amount)}`);
    }
    lines.push(`Total Cash Due OTC: ${formatPhp(assessment.totalOtcCharges)}`);
  }

  if (assessment.isApds && assessment.postDeductionNetPay !== null) {
    lines.push(`Estimated Remaining Net Take-Home Pay (NTHP): ${formatPhp(assessment.postDeductionNetPay)} / month`);
  }

  if (assessment.shareCapitalOffset.showNote) {
    lines.push(`Share-Capital Offset: ${assessment.shareCapitalOffset.note}`);
  }

  lines.push('');
  lines.push(`Assessment Status: ${assessment.decisionHeadline}`);

  const flagged = assessment.policyChecks.filter((c) => c.severity !== 'pass');
  if (flagged.length > 0) {
    lines.push('Advisory Notes:');
    for (const f of flagged) {
      lines.push(`• ${f.title}: ${f.detail}`);
    }
  }

  if (assessment.isApds) {
    lines.push('');
    lines.push(
      'Note (DepEd APDS): Subject to mandatory ₱5,000.00/mo GAA Net Take-Home Pay verification, written Authority to Deduct, loan literacy briefing, and formal QPSTEMPC credit approval.'
    );
  } else {
    lines.push('');
    lines.push(
      'Note: This assessment is an advisory estimate only and does not constitute final loan approval.'
    );
  }

  return lines.join('\n');
}

/**
 * Bundled default LoansCalculator-v3 + QPSTEMPC 2025 Loan Products + DepEd APDS DO 020, s. 2026 rules.
 */
export function createDefaultLoanProductConfiguration(): LoanProductConfiguration {
  return {
    version: 1,
    updatedAt: new Date().toISOString(),
    generalRules: {
      regularMinNetProceeds: 15000,
      otherMinNetProceeds: 3000,
      globalMaxSuggestedLoan: 3000000,
      initialShareCapitalRatePercent: 2.0,
      initialShareCapitalMinDeduction: 3800,
      regularShareCapitalRatePercent: 2.0,
      regularShareCapitalMaxRatePercent: 6.0,
      highLoanThreshold: 500000,
      highLoanMinShareCapital: 50000,
      defaultOffsetMinShareCapital: 35000,
      defaultOffsetMaxAge: 55,
      apdsMinNetPayFloor: 5000,
      defaultInsuranceRatePerThousandPerYear: 6.0,
      globalInsurancePercent: 0.6,
      globalCarServiceFeePercent: 6.0,
      defaultProcessingFee: 500,
      bonusAdditionalDeductionDefault: 50,
      defaultLoanableAllowance: 500,
    },
    products: [
      // 1. Regular Loan - APDS (DepEd DO 020, s. 2026 enforced)
      {
        productId: 'LEGACY-REGULAR-APDS',
        name: 'Regular Loan - APDS',
        shortCode: 'REG-APDS',
        category: 'Regular Loans',
        status: 'active',
        isApds: true,
        calculationMethod: 'ApdsDiminishing',
        amountRule: 'Apds',
        grossAmountRule: 'UserEntered',
        shareCapitalRule: 'RegularLoan',
        useAgeBasedTermLimits: true,
        minAmount: 10000,
        maxAmount: null,
        hasNoLoanableAmountLimit: true,
        loanableAmountMinimumNet: 5000,
        loanableAmountMessage: 'APDS: Requires net pay > ₱5,000 GAA floor (subject to DepEd DO 020, s. 2026 ceilings)',
        shareCapitalMultiplier: null,
        minNetPay: 5000,
        allowedTermsMonths: [12, 24, 36, 48, 60, 72, 84],
        defaultTermMonths: 60,
        termRatesAnnualPercent: {
          '12': 7.5,
          '24': 9.0,
          '36': 9.66,
          '48': 9.66,
          '60': 9.66,
          '72': 9.66,
          '84': 9.66,
        },
        defaultAnnualRatePercent: 9.66,
        serviceFeePercent: 6.0,
        fixedFeeAmount: 0,
        filingFeeRule: 'Threshold',
        filingFeeThreshold: 50000,
        filingFeeAtOrBelowThreshold: 50,
        filingFeeAboveThreshold: 100,
        insuranceRule: 'Always',
        insurancePercent: 0.6,
        insuranceRatePerThousandPerYear: 6.0,
        processingFeeRule: 'Threshold',
        processingFeeAmount: 500,
        processingFeeThreshold: 50000,
        processingFeeAboveThreshold: 500,
        advanceInterestRule: 'None',
        monthlySurchargePercent: 0,
        monthlyPaymentSurcharge: 0,
        loanableAmountAllowance: 0,
        shareCapitalRetentionPercent: 2.0,
        offsetMinShareCapital: 35000,
        offsetMaxAge: 55,
        showOffsetNote: true,
        isEligibleForRenewal: true,
        isRegularLoan: true,
        notes:
          'DepEd Automatic Payroll Deduction System (DO 020, s. 2026 ceilings: 7.50% 1yr, 9.00% 2yr, 9.66% 3–7yr diminishing balance; 6.00% service fee deducted from proceeds; ₱5,000 GAA NTHP floor; filing fee ₱50 ≤ ₱50k / ₱100 > ₱50k & 0.6% MRI paid separately OTC; offset min ₱35,000, max age 55).',
      },
      // 2. Regular Loan - VSATM
      {
        productId: 'LEGACY-REGULAR-VSATM',
        name: 'Regular Loan - VSATM',
        shortCode: 'REG-VSATM',
        category: 'Regular Loans',
        status: 'active',
        isApds: false,
        calculationMethod: 'FlatRate',
        amountRule: 'Suggestions',
        grossAmountRule: 'UserEntered',
        shareCapitalRule: 'RegularLoan',
        useAgeBasedTermLimits: true,
        minAmount: 10000,
        maxAmount: 250000,
        hasNoLoanableAmountLimit: false,
        loanableAmountMessage: 'Maximum: ₱250,000 for Regular Loan - VSATM',
        shareCapitalMultiplier: null,
        minNetPay: 5000,
        allowedTermsMonths: [12, 24, 36, 48, 60, 72, 84, 96, 108, 120],
        defaultTermMonths: 60,
        termRatesAnnualPercent: {
          '12': 12.0,
          '24': 12.0,
          '36': 12.0,
          '48': 12.0,
          '60': 12.0,
          '72': 12.0,
          '84': 12.0,
        },
        defaultAnnualRatePercent: 12.0,
        serviceFeePercent: 6.0,
        fixedFeeAmount: 500,
        filingFeeRule: 'Threshold',
        filingFeeThreshold: 50000,
        filingFeeAtOrBelowThreshold: 50,
        filingFeeAboveThreshold: 100,
        insuranceRule: 'Always',
        insurancePercent: 0.6,
        insuranceRatePerThousandPerYear: 6.0,
        processingFeeRule: 'Threshold',
        processingFeeAmount: 500,
        processingFeeThreshold: 50000,
        processingFeeAboveThreshold: 500,
        advanceInterestRule: 'None',
        monthlySurchargePercent: 0,
        monthlyPaymentSurcharge: 200,
        loanableAmountAllowance: 500,
        shareCapitalRetentionPercent: 2.0,
        offsetMinShareCapital: 35000,
        offsetMaxAge: 55,
        showOffsetNote: true,
        isEligibleForRenewal: true,
        isRegularLoan: true,
        notes:
          'Flat-rate regular loan via ATM payroll deduction; max ₱250,000; 6% service fee; ₱500 processing fee; filing fee ₱50 ≤ ₱50k / ₱100 > ₱50k; 0.6% insurance; ₱200 monthly surcharge; ₱500 allowance; age-based terms up to 84 months (72–84 mos require ≥₱100,000); offset min ₱35,000, max age 55.',
      },
      // 3. Regular Loan - PDC (Suggestions rule, HasNoLoanableAmountLimit: true, ₱500 allowance)
      {
        productId: 'LEGACY-REGULAR-PDC',
        name: 'Regular Loan - PDC',
        shortCode: 'REG-PDC',
        category: 'Regular Loans',
        status: 'active',
        isApds: false,
        calculationMethod: 'FlatRate',
        amountRule: 'Suggestions',
        grossAmountRule: 'UserEntered',
        shareCapitalRule: 'RegularLoan',
        useAgeBasedTermLimits: true,
        minAmount: 10000,
        maxAmount: null,
        hasNoLoanableAmountLimit: true,
        loanableAmountMessage: 'No fixed maximum limit for Regular Loan - PDC (subject to cooperative approval)',
        shareCapitalMultiplier: null,
        minNetPay: 5000,
        allowedTermsMonths: [12, 24, 36, 48, 60, 72, 84, 96, 108, 120],
        defaultTermMonths: 60,
        termRatesAnnualPercent: {
          '12': 12.0,
          '24': 12.0,
          '36': 12.0,
          '48': 12.0,
          '60': 12.0,
          '72': 12.0,
          '84': 12.0,
        },
        defaultAnnualRatePercent: 12.0,
        serviceFeePercent: 6.0,
        fixedFeeAmount: 500,
        filingFeeRule: 'Threshold',
        filingFeeThreshold: 50000,
        filingFeeAtOrBelowThreshold: 50,
        filingFeeAboveThreshold: 100,
        insuranceRule: 'Always',
        insurancePercent: 0.6,
        insuranceRatePerThousandPerYear: 6.0,
        processingFeeRule: 'Threshold',
        processingFeeAmount: 500,
        processingFeeThreshold: 50000,
        processingFeeAboveThreshold: 500,
        advanceInterestRule: 'None',
        monthlySurchargePercent: 0,
        monthlyPaymentSurcharge: 200,
        loanableAmountAllowance: 500,
        shareCapitalRetentionPercent: 2.0,
        offsetMinShareCapital: 35000,
        offsetMaxAge: 55,
        showOffsetNote: true,
        isEligibleForRenewal: true,
        isRegularLoan: true,
        notes:
          'Post-dated check regular loan (FlatRate); no fixed maximum loanable limit (HasNoLoanableAmountLimit); 6% service fee; ₱500 processing fee; filing fee ₱50 ≤ ₱50k / ₱100 > ₱50k; 0.6% insurance; ₱200 monthly surcharge; ₱500 allowance; age-based term caps apply; offset min ₱35,000, max age 55.',
      },
      // 4. Regular Loan - DP (Tiered interest rate comparing Gross vs. Share Capital)
      {
        productId: 'LEGACY-REGULAR-DP',
        name: 'Regular Loan - DP',
        shortCode: 'REG-DP',
        category: 'Regular Loans',
        status: 'active',
        isApds: false,
        calculationMethod: 'Dp',
        amountRule: 'Dp',
        grossAmountRule: 'UserEntered',
        shareCapitalRule: 'RegularLoan',
        useAgeBasedTermLimits: false,
        minAmount: 10000,
        maxAmount: 250000,
        hasNoLoanableAmountLimit: false,
        shareCapitalMultiplier: 3.0,
        minNetPay: null,
        allowedTermsMonths: [10, 12],
        defaultTermMonths: 10,
        termRatesAnnualPercent: {},
        defaultAnnualRatePercent: 12.0,
        dpTierRateWithinShareCapital: 8.0,
        dpTierRateAboveShareCapital: 12.0,
        serviceFeePercent: 6.0,
        fixedFeeAmount: 500,
        filingFeeRule: 'Threshold',
        filingFeeThreshold: 50000,
        filingFeeAtOrBelowThreshold: 50,
        filingFeeAboveThreshold: 100,
        insuranceRule: 'AboveMinimum',
        insuranceMinimumAmount: 20000,
        insurancePercent: 0.6,
        insuranceRatePerThousandPerYear: 6.0,
        processingFeeRule: 'Threshold',
        processingFeeAmount: 500,
        processingFeeThreshold: 50000,
        processingFeeAboveThreshold: 500,
        advanceInterestRule: 'None',
        monthlySurchargePercent: 0,
        monthlyPaymentSurcharge: 0,
        shareCapitalRetentionPercent: 2.0,
        offsetMinShareCapital: 35000,
        offsetMaxAge: 55,
        showOffsetNote: true,
        isEligibleForRenewal: true,
        isRegularLoan: true,
        notes:
          'Direct Payment regular loan with tiered interest rates based on gross loan vs. existing share capital (8.00% p.a. when gross ≤ share capital; 12.00% p.a. when gross > share capital; ceiling ₱250,000).',
      },
      // 5. Share Capital Loan (LoanableAmountRule: Suggestions, max ₱1,000,000, ₱500 allowance)
      {
        productId: 'LEGACY-SHARE-CAPITAL',
        name: 'Share Capital Loan',
        shortCode: 'SC-LOAN',
        category: 'Member Equity Loans',
        status: 'active',
        isApds: false,
        calculationMethod: 'FlatRate',
        amountRule: 'Suggestions',
        grossAmountRule: 'UserEntered',
        shareCapitalRule: 'ShareCapitalLoan',
        useAgeBasedTermLimits: false,
        minAmount: 5000,
        maxAmount: 1000000,
        hasNoLoanableAmountLimit: false,
        loanableAmountMinimumNet: 15000,
        loanableAmountMessage: 'Maximum: ₱1,000,000 for Share Capital Loan',
        shareCapitalMultiplier: 0.9,
        minNetPay: 5000,
        allowedTermsMonths: [10, 12, 24, 36, 48, 60],
        defaultTermMonths: 24,
        termRatesAnnualPercent: {
          '10': 8.0,
          '12': 8.0,
          '24': 8.0,
          '36': 8.0,
          '48': 8.0,
          '60': 8.0,
        },
        defaultAnnualRatePercent: 8.0,
        serviceFeePercent: 6.0,
        fixedFeeAmount: 500,
        filingFeeRule: 'Threshold',
        filingFeeThreshold: 50000,
        filingFeeAtOrBelowThreshold: 50,
        filingFeeAboveThreshold: 100,
        insuranceRule: 'AboveMinimum',
        insuranceMinimumAmount: 20000,
        insurancePercent: 0.6,
        insuranceRatePerThousandPerYear: 6.0,
        processingFeeRule: 'Threshold',
        processingFeeAmount: 500,
        processingFeeThreshold: 50000,
        processingFeeAboveThreshold: 500,
        advanceInterestRule: 'None',
        monthlySurchargePercent: 0,
        monthlyPaymentSurcharge: 0,
        loanableAmountAllowance: 500,
        shareCapitalRetentionPercent: 0,
        offsetMinShareCapital: 35000,
        offsetMaxAge: 55,
        showOffsetNote: true,
        isEligibleForRenewal: true,
        allow10MonthAdvanceInterest: true,
        isShareCapitalLoan: true,
        notes:
          'Max ₱1,000,000; capped at 60 months for all categories; 10-month term deducts advance interest upfront (0% schedule interest); 6% service fee; ₱500 processing fee; filing fee ₱50 ≤ ₱50k / ₱100 > ₱50k; ₱15,000 min net proceeds; ₱500 allowance; offset min ₱35,000, max age 55; not suggested for renewals.',
      },
      // 6. Savings Deposit (NoAmortization, 0% interest, 1–120 months)
      {
        productId: 'LEGACY-SAVINGS-DEPOSIT',
        name: 'Savings Deposit',
        shortCode: 'SAV-DEP',
        category: 'Member Equity Loans',
        status: 'active',
        isApds: false,
        calculationMethod: 'NoAmortization',
        amountRule: 'General',
        grossAmountRule: 'UserEntered',
        shareCapitalRule: 'None',
        useAgeBasedTermLimits: false,
        minAmount: 500,
        maxAmount: null,
        hasNoLoanableAmountLimit: true,
        loanableAmountMessage: 'User-entered savings deposit amount (0% interest, 1–120 months)',
        shareCapitalMultiplier: null,
        minNetPay: null,
        allowedTermsMonths: [1, 3, 6, 12, 18, 24, 36, 48, 60, 72, 84, 96, 108, 120],
        defaultTermMonths: 12,
        allowAnyTermInRange: { min: 1, max: 120 },
        termRatesAnnualPercent: {},
        defaultAnnualRatePercent: 0,
        serviceFeePercent: 0,
        fixedFeeAmount: 0,
        filingFeeRule: 'Threshold',
        filingFeeThreshold: 50000,
        filingFeeAtOrBelowThreshold: 50,
        filingFeeAboveThreshold: 100,
        insuranceRule: 'None',
        insuranceRatePerThousandPerYear: 0,
        processingFeeRule: 'None',
        advanceInterestRule: 'None',
        monthlySurchargePercent: 0,
        monthlyPaymentSurcharge: 0,
        shareCapitalRetentionPercent: 0,
        offsetMinShareCapital: 35000,
        offsetMaxAge: 55,
        showOffsetNote: false,
        isEligibleForRenewal: false,
        notes: '0% interest, NoAmortization member savings deposit assessment; supports flexible terms from 1 to 120 months.',
      },
      // 7. Emergency Loan (LoanableAmountRule: Apfs)
      {
        productId: 'LEGACY-EMERGENCY',
        name: 'Emergency Loan',
        shortCode: 'EMERG',
        category: 'Special & Short-Term Loans',
        status: 'active',
        isApds: false,
        calculationMethod: 'FlatRate',
        amountRule: 'Apfs',
        grossAmountRule: 'UserEntered',
        shareCapitalRule: 'FixedRate',
        useAgeBasedTermLimits: false,
        minAmount: 5000,
        maxAmount: 50000,
        hasNoLoanableAmountLimit: false,
        loanableAmountMessage: 'Maximum: ₱50,000 for Emergency Loan',
        shareCapitalMultiplier: null,
        minNetPay: null,
        allowedTermsMonths: [1, 2, 3, 4, 5, 6, 10, 12, 18, 24, 36, 48, 60, 72, 84, 96, 108, 120],
        defaultTermMonths: 10,
        termRatesAnnualPercent: {},
        availableInterestRates: [3, 5, 6, 7.5, 8, 9, 9.66, 12],
        defaultAnnualRatePercent: 10.0,
        serviceFeePercent: 6.0,
        fixedFeeAmount: 100,
        filingFeeRule: 'Threshold',
        filingFeeThreshold: 50000,
        filingFeeAtOrBelowThreshold: 50,
        filingFeeAboveThreshold: 100,
        insuranceRule: 'None',
        insuranceRatePerThousandPerYear: 0,
        processingFeeRule: 'None',
        advanceInterestRule: 'None',
        monthlySurchargePercent: 0,
        monthlyPaymentSurcharge: 0,
        shareCapitalRetentionPercent: 1.0,
        offsetMinShareCapital: 35000,
        offsetMaxAge: 55,
        showOffsetNote: false,
        isEligibleForRenewal: true,
        isEmergencyLoan: true,
        showEmergencyInputs: true,
        notes:
          'Max ₱50,000; configurable interest rates (3%, 5%, 6%, 7.5%, 8%, 9%, 9.66%, 12%); eligible for renewal; listed as ₱5,000–₱20,000 alternative when net pay is ₱5,000 or net proceeds ≤ ₱0.',
      },
      // 8. Fast Loan (LoanableAmountRule: Apfs — not estimated from net pay alone)
      {
        productId: 'LEGACY-FAST',
        name: 'Fast Loan',
        shortCode: 'FAST',
        category: 'Special & Short-Term Loans',
        status: 'active',
        isApds: false,
        calculationMethod: 'FlatRate',
        amountRule: 'Apfs',
        grossAmountRule: 'UserEntered',
        shareCapitalRule: 'FixedRate',
        useAgeBasedTermLimits: false,
        minAmount: 5000,
        maxAmount: 50000,
        hasNoLoanableAmountLimit: false,
        loanableAmountMessage: 'Maximum: ₱50,000 for Fast Loan',
        shareCapitalMultiplier: null,
        minNetPay: 5000,
        allowedTermsMonths: [1, 2, 3, 4, 5, 6, 10, 12, 18, 24, 36, 48, 60, 72, 84, 96, 108, 120],
        defaultTermMonths: 12,
        termRatesAnnualPercent: {},
        defaultAnnualRatePercent: 12.0,
        serviceFeePercent: 3.0,
        fixedFeeAmount: 100,
        filingFeeRule: 'Threshold',
        filingFeeThreshold: 50000,
        filingFeeAtOrBelowThreshold: 50,
        filingFeeAboveThreshold: 100,
        insuranceRule: 'None',
        insuranceRatePerThousandPerYear: 0,
        processingFeeRule: 'None',
        advanceInterestRule: 'None',
        monthlySurchargePercent: 0,
        monthlyPaymentSurcharge: 0,
        shareCapitalRetentionPercent: 1.0,
        offsetMinShareCapital: 35000,
        offsetMaxAge: 55,
        showOffsetNote: false,
        isEligibleForRenewal: true,
        notes: 'Quick-release flat-rate cooperative loan (Apfs rule); max ₱50,000.',
      },
      // 9. Loyalty Loan (New from LoansCalculator-v3)
      {
        productId: 'LEGACY-LOYALTY',
        name: 'Loyalty Loan',
        shortCode: 'LOYALTY',
        category: 'Special & Short-Term Loans',
        status: 'active',
        isApds: false,
        calculationMethod: 'FlatRate',
        amountRule: 'General',
        grossAmountRule: 'UserEntered',
        shareCapitalRule: 'FixedRate',
        useAgeBasedTermLimits: false,
        minAmount: 5000,
        maxAmount: 100000,
        hasNoLoanableAmountLimit: false,
        shareCapitalMultiplier: null,
        minNetPay: null,
        allowedTermsMonths: [1, 2, 3, 4, 5, 6, 10, 12, 18, 24, 36, 48, 60, 72, 84, 96, 108, 120],
        defaultTermMonths: 24,
        termRatesAnnualPercent: {},
        defaultAnnualRatePercent: 10.0,
        serviceFeePercent: 6.0,
        fixedFeeAmount: 150,
        filingFeeRule: 'Threshold',
        filingFeeThreshold: 50000,
        filingFeeAtOrBelowThreshold: 50,
        filingFeeAboveThreshold: 100,
        insuranceRule: 'None',
        insuranceRatePerThousandPerYear: 0,
        processingFeeRule: 'None',
        advanceInterestRule: 'None',
        monthlySurchargePercent: 0,
        monthlyPaymentSurcharge: 0,
        shareCapitalRetentionPercent: 1.0,
        offsetMinShareCapital: 35000,
        offsetMaxAge: 55,
        showOffsetNote: false,
        isEligibleForRenewal: true,
        notes: 'Flat-rate cooperative loyalty loan for tenured members in good standing.',
      },
      // 10. Hardship Loan (New from LoansCalculator-v3)
      {
        productId: 'LEGACY-HARDSHIP',
        name: 'Hardship Loan',
        shortCode: 'HARDSHIP',
        category: 'Special & Short-Term Loans',
        status: 'active',
        isApds: false,
        calculationMethod: 'FlatRate',
        amountRule: 'General',
        grossAmountRule: 'UserEntered',
        shareCapitalRule: 'None',
        useAgeBasedTermLimits: false,
        minAmount: 5000,
        maxAmount: 50000,
        hasNoLoanableAmountLimit: false,
        shareCapitalMultiplier: null,
        minNetPay: null,
        allowedTermsMonths: [1, 2, 3, 4, 5, 6, 10, 12, 18, 24, 36, 48, 60, 72, 84, 96, 108, 120],
        defaultTermMonths: 12,
        termRatesAnnualPercent: {},
        defaultAnnualRatePercent: 8.0,
        serviceFeePercent: 6.0,
        fixedFeeAmount: 100,
        filingFeeRule: 'Threshold',
        filingFeeThreshold: 50000,
        filingFeeAtOrBelowThreshold: 50,
        filingFeeAboveThreshold: 100,
        insuranceRule: 'None',
        insuranceRatePerThousandPerYear: 0,
        processingFeeRule: 'None',
        advanceInterestRule: 'None',
        monthlySurchargePercent: 0,
        monthlyPaymentSurcharge: 0,
        shareCapitalRetentionPercent: 0,
        offsetMinShareCapital: 35000,
        offsetMaxAge: 55,
        showOffsetNote: false,
        isEligibleForRenewal: true,
        notes: 'Calamity / financial hardship relief flat-rate loan; max ₱50,000.',
      },
      // 11. Extra Bonus Loan (LumpSum)
      {
        productId: 'LEGACY-EXTRA-BONUS',
        name: 'Extra Bonus Loan',
        shortCode: 'EX-BONUS',
        category: 'Bonus & Payroll Loans',
        status: 'active',
        isApds: false,
        calculationMethod: 'LumpSum',
        amountRule: 'General',
        grossAmountRule: 'ExtraBonus',
        shareCapitalRule: 'None',
        useAgeBasedTermLimits: false,
        minAmount: 5000,
        maxAmount: 80000,
        hasNoLoanableAmountLimit: false,
        shareCapitalMultiplier: null,
        minNetPay: null,
        allowedTermsMonths: [6],
        defaultTermMonths: 6,
        termRatesAnnualPercent: { '6': 3.0 },
        defaultAnnualRatePercent: 3.0,
        serviceFeePercent: 3.0,
        fixedFeeAmount: 0,
        filingFeeRule: 'Threshold',
        filingFeeThreshold: 50000,
        filingFeeAtOrBelowThreshold: 50,
        filingFeeAboveThreshold: 100,
        insuranceRule: 'None',
        insuranceRatePerThousandPerYear: 0,
        processingFeeRule: 'None',
        advanceInterestRule: 'None',
        endDate: null,
        isLumpSum: true,
        bonusAdditionalDeduction: 50,
        monthlySurchargePercent: 0,
        monthlyPaymentSurcharge: 0,
        shareCapitalRetentionPercent: 0,
        offsetMinShareCapital: 35000,
        offsetMaxAge: 55,
        showOffsetNote: false,
        isEligibleForRenewal: true,
        showExtraBonusInputs: true,
        notes:
          'Extra Bonus Loan — 6-month lump-sum term, 3% annual interest, 3% service fee, ₱50 additional bonus deduction, max ₱80,000, no share capital deduction.',
      },
      // 12. Extreme Bonus Loan (LumpSum)
      {
        productId: 'LEGACY-EXTREME-BONUS',
        name: 'Extreme Bonus Loan',
        shortCode: 'EXTREME-B',
        category: 'Bonus & Payroll Loans',
        status: 'active',
        isApds: false,
        calculationMethod: 'LumpSum',
        amountRule: 'General',
        grossAmountRule: 'ExtraBonus',
        shareCapitalRule: 'None',
        useAgeBasedTermLimits: false,
        minAmount: 5000,
        maxAmount: 80000,
        hasNoLoanableAmountLimit: false,
        shareCapitalMultiplier: null,
        minNetPay: null,
        allowedTermsMonths: [6],
        defaultTermMonths: 6,
        termRatesAnnualPercent: { '6': 3.0 },
        defaultAnnualRatePercent: 3.0,
        serviceFeePercent: 3.0,
        fixedFeeAmount: 0,
        filingFeeRule: 'Threshold',
        filingFeeThreshold: 50000,
        filingFeeAtOrBelowThreshold: 50,
        filingFeeAboveThreshold: 100,
        insuranceRule: 'None',
        insuranceRatePerThousandPerYear: 0,
        processingFeeRule: 'None',
        advanceInterestRule: 'None',
        endDate: null,
        isLumpSum: true,
        bonusAdditionalDeduction: 50,
        monthlySurchargePercent: 0,
        monthlyPaymentSurcharge: 0,
        shareCapitalRetentionPercent: 0,
        offsetMinShareCapital: 35000,
        offsetMaxAge: 55,
        showOffsetNote: false,
        isEligibleForRenewal: true,
        showExtraBonusInputs: true,
        notes:
          'Extreme Bonus Loan — 6-month lump-sum term, 3% annual interest, 3% service fee, ₱50 additional bonus deduction, max ₱80,000, no share capital deduction, no fixed end date.',
      },
      // 13. Midyear Bonus Loan (LumpSum, DateBased)
      {
        productId: 'LEGACY-MIDYEAR-BONUS',
        name: 'Midyear Bonus Loan',
        shortCode: 'MY-BONUS',
        category: 'Bonus & Payroll Loans',
        status: 'active',
        isApds: false,
        calculationMethod: 'LumpSum',
        amountRule: 'General',
        grossAmountRule: 'ExtraBonus',
        shareCapitalRule: 'None',
        useAgeBasedTermLimits: false,
        minAmount: 5000,
        maxAmount: 80000,
        hasNoLoanableAmountLimit: false,
        shareCapitalMultiplier: null,
        minNetPay: null,
        allowedTermsMonths: [6],
        defaultTermMonths: 6,
        termRatesAnnualPercent: { '6': 3.0 },
        defaultAnnualRatePercent: 3.0,
        serviceFeePercent: 3.0,
        fixedFeeAmount: 0,
        filingFeeRule: 'Threshold',
        filingFeeThreshold: 50000,
        filingFeeAtOrBelowThreshold: 50,
        filingFeeAboveThreshold: 100,
        insuranceRule: 'None',
        insuranceRatePerThousandPerYear: 0,
        processingFeeRule: 'None',
        advanceInterestRule: 'DateBased',
        endDate: '2027-05-15',
        isLumpSum: true,
        bonusAdditionalDeduction: 50,
        monthlySurchargePercent: 0,
        monthlyPaymentSurcharge: 0,
        shareCapitalRetentionPercent: 0,
        offsetMinShareCapital: 35000,
        offsetMaxAge: 55,
        showOffsetNote: false,
        isEligibleForRenewal: true,
        showExtraBonusInputs: true,
        notes:
          'Midyear Bonus Loan — 6-month lump-sum term, 3% p.a. date-based advance interest to May 15 cycle end date, ₱50 bonus deduction, max ₱80,000.',
      },
      // 14. Year-End Bonus Loan (LumpSum, DateBased)
      {
        productId: 'LEGACY-YEAREND-BONUS',
        name: 'Year-End Bonus Loan',
        shortCode: 'YE-BONUS',
        category: 'Bonus & Payroll Loans',
        status: 'active',
        isApds: false,
        calculationMethod: 'LumpSum',
        amountRule: 'General',
        grossAmountRule: 'ExtraBonus',
        shareCapitalRule: 'None',
        useAgeBasedTermLimits: false,
        minAmount: 5000,
        maxAmount: 80000,
        hasNoLoanableAmountLimit: false,
        shareCapitalMultiplier: null,
        minNetPay: null,
        allowedTermsMonths: [6],
        defaultTermMonths: 6,
        termRatesAnnualPercent: { '6': 3.0 },
        defaultAnnualRatePercent: 3.0,
        serviceFeePercent: 3.0,
        fixedFeeAmount: 0,
        filingFeeRule: 'Threshold',
        filingFeeThreshold: 50000,
        filingFeeAtOrBelowThreshold: 50,
        filingFeeAboveThreshold: 100,
        insuranceRule: 'None',
        insuranceRatePerThousandPerYear: 0,
        processingFeeRule: 'None',
        advanceInterestRule: 'DateBased',
        endDate: '2026-11-15',
        isLumpSum: true,
        bonusAdditionalDeduction: 50,
        monthlySurchargePercent: 0,
        monthlyPaymentSurcharge: 0,
        shareCapitalRetentionPercent: 0,
        offsetMinShareCapital: 35000,
        offsetMaxAge: 55,
        showOffsetNote: false,
        isEligibleForRenewal: true,
        showExtraBonusInputs: true,
        notes:
          'Year-End Bonus Loan — 6-month lump-sum term, 3% p.a. date-based advance interest to Nov 15 cycle end date, ₱50 bonus deduction, max ₱80,000.',
      },
      // 15. Year-End Bonus + Cash Gift Loan (LumpSum, BonusPlusCashGift, DateBased)
      {
        productId: 'LEGACY-YEAREND-CASHGIFT',
        name: 'Year-End Bonus + Cash Gift Loan',
        shortCode: 'YE-BCG',
        category: 'Bonus & Payroll Loans',
        status: 'active',
        isApds: false,
        calculationMethod: 'LumpSum',
        amountRule: 'General',
        grossAmountRule: 'BonusPlusCashGift',
        shareCapitalRule: 'None',
        useAgeBasedTermLimits: false,
        minAmount: 5000,
        maxAmount: 85000,
        hasNoLoanableAmountLimit: false,
        shareCapitalMultiplier: null,
        minNetPay: null,
        allowedTermsMonths: [6],
        defaultTermMonths: 6,
        termRatesAnnualPercent: { '6': 3.0 },
        defaultAnnualRatePercent: 3.0,
        serviceFeePercent: 3.0,
        fixedFeeAmount: 0,
        filingFeeRule: 'Threshold',
        filingFeeThreshold: 50000,
        filingFeeAtOrBelowThreshold: 50,
        filingFeeAboveThreshold: 100,
        insuranceRule: 'None',
        insuranceRatePerThousandPerYear: 0,
        processingFeeRule: 'None',
        advanceInterestRule: 'DateBased',
        endDate: '2026-11-15',
        isLumpSum: true,
        bonusAdditionalDeduction: 50,
        monthlySurchargePercent: 0,
        monthlyPaymentSurcharge: 0,
        shareCapitalRetentionPercent: 0,
        offsetMinShareCapital: 35000,
        offsetMaxAge: 55,
        showOffsetNote: false,
        isEligibleForRenewal: true,
        showExtraBonusInputs: true,
        notes:
          'Combined Year-End Bonus + ₱5,000 Cash Gift lump-sum advance; 6-month term, 3% p.a. date-based advance interest, ₱50 bonus deduction, max ₱85,000.',
      },
      // 16. Chalk Allowance Loan (Fixed ₱5,000, LumpSum, DateBased)
      {
        productId: 'LEGACY-CHALK',
        name: 'Chalk Allowance Loan',
        shortCode: 'CHALK',
        category: 'Allowance & Benefit Loans',
        status: 'active',
        isApds: false,
        calculationMethod: 'LumpSum',
        amountRule: 'FixedCap',
        grossAmountRule: 'Fixed',
        fixedGrossAmount: 5000,
        shareCapitalRule: 'None',
        useAgeBasedTermLimits: false,
        minAmount: 5000,
        maxAmount: 5000,
        hasNoLoanableAmountLimit: false,
        shareCapitalMultiplier: null,
        minNetPay: null,
        allowedTermsMonths: [6],
        defaultTermMonths: 6,
        termRatesAnnualPercent: {},
        defaultAnnualRatePercent: 8.0,
        serviceFeePercent: 3.0,
        fixedFeeAmount: 0,
        filingFeeRule: 'Threshold',
        filingFeeThreshold: 50000,
        filingFeeAtOrBelowThreshold: 50,
        filingFeeAboveThreshold: 100,
        insuranceRule: 'None',
        insuranceRatePerThousandPerYear: 0,
        processingFeeRule: 'None',
        advanceInterestRule: 'DateBased',
        endDate: '2027-06-15',
        isLumpSum: true,
        bonusAdditionalDeduction: 0,
        monthlySurchargePercent: 0,
        monthlyPaymentSurcharge: 0,
        shareCapitalRetentionPercent: 0,
        offsetMinShareCapital: 35000,
        offsetMaxAge: 55,
        showOffsetNote: false,
        isEligibleForRenewal: false,
        notes: 'Fixed ₱5,000 Teaching Supplies / Chalk Allowance lump-sum loan with date-based advance interest.',
      },
      // 17. Cash Gift Loan (Fixed ₱5,000, LumpSum, DateBased)
      {
        productId: 'LEGACY-CASH-GIFT',
        name: 'Cash Gift Loan',
        shortCode: 'CASHGIFT',
        category: 'Allowance & Benefit Loans',
        status: 'active',
        isApds: false,
        calculationMethod: 'LumpSum',
        amountRule: 'FixedCap',
        grossAmountRule: 'Fixed',
        fixedGrossAmount: 5000,
        shareCapitalRule: 'None',
        useAgeBasedTermLimits: false,
        minAmount: 5000,
        maxAmount: 5000,
        hasNoLoanableAmountLimit: false,
        shareCapitalMultiplier: null,
        minNetPay: null,
        allowedTermsMonths: [6],
        defaultTermMonths: 6,
        termRatesAnnualPercent: {},
        defaultAnnualRatePercent: 8.0,
        serviceFeePercent: 3.0,
        fixedFeeAmount: 0,
        filingFeeRule: 'Threshold',
        filingFeeThreshold: 50000,
        filingFeeAtOrBelowThreshold: 50,
        filingFeeAboveThreshold: 100,
        insuranceRule: 'None',
        insuranceRatePerThousandPerYear: 0,
        processingFeeRule: 'None',
        advanceInterestRule: 'DateBased',
        endDate: '2026-11-15',
        isLumpSum: true,
        bonusAdditionalDeduction: 0,
        monthlySurchargePercent: 0,
        monthlyPaymentSurcharge: 0,
        shareCapitalRetentionPercent: 0,
        offsetMinShareCapital: 35000,
        offsetMaxAge: 55,
        showOffsetNote: false,
        isEligibleForRenewal: false,
        notes: 'Fixed ₱5,000 Year-End Cash Gift lump-sum loan with date-based advance interest.',
      },
      // 18. Clothing Loan (Fixed ₱7,000, LumpSum, DateBased)
      {
        productId: 'LEGACY-CLOTHING',
        name: 'Clothing Loan',
        shortCode: 'CLOTHING',
        category: 'Allowance & Benefit Loans',
        status: 'active',
        isApds: false,
        calculationMethod: 'LumpSum',
        amountRule: 'FixedCap',
        grossAmountRule: 'Fixed',
        fixedGrossAmount: 7000,
        shareCapitalRule: 'None',
        useAgeBasedTermLimits: false,
        minAmount: 7000,
        maxAmount: 7000,
        hasNoLoanableAmountLimit: false,
        shareCapitalMultiplier: null,
        minNetPay: null,
        allowedTermsMonths: [6],
        defaultTermMonths: 6,
        termRatesAnnualPercent: {},
        defaultAnnualRatePercent: 8.0,
        serviceFeePercent: 3.0,
        fixedFeeAmount: 0,
        filingFeeRule: 'Threshold',
        filingFeeThreshold: 50000,
        filingFeeAtOrBelowThreshold: 50,
        filingFeeAboveThreshold: 100,
        insuranceRule: 'None',
        insuranceRatePerThousandPerYear: 0,
        processingFeeRule: 'None',
        advanceInterestRule: 'DateBased',
        endDate: '2027-04-15',
        isLumpSum: true,
        bonusAdditionalDeduction: 0,
        monthlySurchargePercent: 0,
        monthlyPaymentSurcharge: 0,
        shareCapitalRetentionPercent: 0,
        offsetMinShareCapital: 35000,
        offsetMaxAge: 55,
        showOffsetNote: false,
        isEligibleForRenewal: false,
        notes: 'Fixed ₱7,000 Uniform / Clothing Allowance lump-sum loan with date-based advance interest.',
      },
      // 19. SRI Loan (Fixed ₱20,000, FlatRate, DateBased)
      {
        productId: 'LEGACY-SRI',
        name: 'SRI Loan',
        shortCode: 'SRI',
        category: 'Allowance & Benefit Loans',
        status: 'active',
        isApds: false,
        calculationMethod: 'LumpSum',
        amountRule: 'FixedCap',
        grossAmountRule: 'Fixed',
        fixedGrossAmount: 20000,
        shareCapitalRule: 'None',
        useAgeBasedTermLimits: false,
        minAmount: 20000,
        maxAmount: 20000,
        hasNoLoanableAmountLimit: false,
        shareCapitalMultiplier: null,
        minNetPay: null,
        allowedTermsMonths: [6],
        defaultTermMonths: 6,
        termRatesAnnualPercent: {},
        defaultAnnualRatePercent: 10.0,
        serviceFeePercent: 3.0,
        fixedFeeAmount: 100,
        filingFeeRule: 'Threshold',
        filingFeeThreshold: 50000,
        filingFeeAtOrBelowThreshold: 50,
        filingFeeAboveThreshold: 100,
        insuranceRule: 'None',
        insuranceRatePerThousandPerYear: 0,
        processingFeeRule: 'None',
        advanceInterestRule: 'DateBased',
        endDate: '2026-12-15',
        monthlySurchargePercent: 0,
        monthlyPaymentSurcharge: 0,
        shareCapitalRetentionPercent: 0,
        offsetMinShareCapital: 35000,
        offsetMaxAge: 55,
        showOffsetNote: false,
        isEligibleForRenewal: false,
        notes: 'Fixed ₱20,000 Service Recognition Incentive loan with date-based advance interest.',
      },
      // 20. PBB Loan (FlatRate, Pbb rule, No Loanable Limit)
      {
        productId: 'LEGACY-PBB',
        name: 'PBB Loan',
        shortCode: 'PBB',
        category: 'Allowance & Benefit Loans',
        status: 'active',
        isApds: false,
        calculationMethod: 'LumpSum',
        amountRule: 'General',
        grossAmountRule: 'Pbb',
        shareCapitalRule: 'None',
        useAgeBasedTermLimits: false,
        minAmount: 5000,
        maxAmount: null,
        hasNoLoanableAmountLimit: true,
        shareCapitalMultiplier: null,
        minNetPay: null,
        allowedTermsMonths: [1, 2, 3, 4, 5, 6, 10, 12, 18, 24, 36, 48, 60, 72, 84, 96, 108, 120],
        defaultTermMonths: 6,
        termRatesAnnualPercent: {},
        defaultAnnualRatePercent: 10.0,
        serviceFeePercent: 6.0,
        fixedFeeAmount: 100,
        filingFeeRule: 'Threshold',
        filingFeeThreshold: 50000,
        filingFeeAtOrBelowThreshold: 50,
        filingFeeAboveThreshold: 100,
        insuranceRule: 'None',
        insuranceRatePerThousandPerYear: 0,
        processingFeeRule: 'None',
        advanceInterestRule: 'None',
        monthlySurchargePercent: 0,
        monthlyPaymentSurcharge: 0,
        shareCapitalRetentionPercent: 0,
        offsetMinShareCapital: 35000,
        offsetMaxAge: 55,
        showOffsetNote: false,
        isEligibleForRenewal: false,
        notes: 'Performance-Based Bonus loan; no fixed maximum loanable limit (HasNoLoanableAmountLimit).',
      },
      // 21. Special Benefit Loan (NoAmortization, max ₱50,000, ShareCapitalRule: None)
      {
        productId: 'LEGACY-SPECIAL-BENEFITS',
        name: 'Special Benefit Loan',
        shortCode: 'SPEC-BEN',
        category: 'Allowance & Benefit Loans',
        status: 'active',
        isApds: false,
        calculationMethod: 'NoAmortization',
        amountRule: 'FixedCap',
        grossAmountRule: 'UserEntered',
        shareCapitalRule: 'None',
        useAgeBasedTermLimits: false,
        minAmount: 5000,
        maxAmount: 50000,
        hasNoLoanableAmountLimit: false,
        shareCapitalMultiplier: null,
        minNetPay: null,
        allowedTermsMonths: [1, 2, 3, 4, 5, 6, 10, 12, 18, 24, 36, 48, 60, 72, 84, 96, 108, 120],
        defaultTermMonths: 12,
        termRatesAnnualPercent: {},
        defaultAnnualRatePercent: 10.0,
        serviceFeePercent: 6.0,
        fixedFeeAmount: 100,
        filingFeeRule: 'Threshold',
        filingFeeThreshold: 50000,
        filingFeeAtOrBelowThreshold: 50,
        filingFeeAboveThreshold: 100,
        insuranceRule: 'None',
        insuranceRatePerThousandPerYear: 0,
        processingFeeRule: 'None',
        advanceInterestRule: 'None',
        monthlySurchargePercent: 0,
        monthlyPaymentSurcharge: 0,
        shareCapitalRetentionPercent: 0,
        offsetMinShareCapital: 35000,
        offsetMaxAge: 55,
        showOffsetNote: false,
        isEligibleForRenewal: false,
        notes: 'NoAmortization special benefit loan; max ₱50,000; user-entered gross amount; no share capital deduction.',
      },
      // 22. PEI Loan (Retained for QPSTEMPC 2025 Schedule compatibility)
      {
        productId: 'LEGACY-PEI',
        name: 'PEI Loan',
        shortCode: 'PEI',
        category: 'Allowance & Benefit Loans',
        status: 'active',
        isApds: false,
        calculationMethod: 'LumpSum',
        amountRule: 'FixedCap',
        grossAmountRule: 'Fixed',
        fixedGrossAmount: 5000,
        shareCapitalRule: 'None',
        useAgeBasedTermLimits: false,
        minAmount: 5000,
        maxAmount: 5000,
        hasNoLoanableAmountLimit: false,
        shareCapitalMultiplier: null,
        minNetPay: null,
        allowedTermsMonths: [6],
        defaultTermMonths: 6,
        termRatesAnnualPercent: {},
        defaultAnnualRatePercent: 8.0,
        serviceFeePercent: 3.0,
        fixedFeeAmount: 0,
        filingFeeRule: 'Threshold',
        filingFeeThreshold: 50000,
        filingFeeAtOrBelowThreshold: 50,
        filingFeeAboveThreshold: 100,
        insuranceRule: 'None',
        insuranceRatePerThousandPerYear: 0,
        processingFeeRule: 'None',
        advanceInterestRule: 'DateBased',
        endDate: '2026-12-15',
        isLumpSum: true,
        bonusAdditionalDeduction: 0,
        monthlySurchargePercent: 0,
        monthlyPaymentSurcharge: 0,
        shareCapitalRetentionPercent: 0,
        offsetMinShareCapital: 35000,
        offsetMaxAge: 55,
        showOffsetNote: false,
        isEligibleForRenewal: false,
        notes: 'Fixed ₱5,000 Productivity Enhancement Incentive lump-sum advance.',
      },
      // 23. Housing Loan (FlatRate, max ₱3,000,000, >84m for Employee/Officer)
      {
        productId: 'LEGACY-HOUSING',
        name: 'Housing Loan',
        shortCode: 'HOUSING',
        category: 'Asset & Major Loans',
        status: 'active',
        isApds: false,
        calculationMethod: 'FlatRate',
        amountRule: 'FixedCap',
        grossAmountRule: 'UserEntered',
        shareCapitalRule: 'RegularLoan',
        useAgeBasedTermLimits: false,
        minAmount: 100000,
        maxAmount: 3000000,
        hasNoLoanableAmountLimit: false,
        shareCapitalMultiplier: null,
        minNetPay: null,
        allowedTermsMonths: [12, 24, 36, 48, 60, 72, 84, 96, 108, 120],
        defaultTermMonths: 60,
        termRatesAnnualPercent: {},
        defaultAnnualRatePercent: 10.5,
        serviceFeePercent: 7.0,
        fixedFeeAmount: 500,
        filingFeeRule: 'Fixed',
        fixedFilingFee: 1000,
        insuranceRule: 'Always',
        insurancePercent: 0.6,
        insuranceRatePerThousandPerYear: 6.0,
        processingFeeRule: 'None',
        advanceInterestRule: 'None',
        monthlySurchargePercent: 0,
        monthlyPaymentSurcharge: 0,
        shareCapitalRetentionPercent: 2.0,
        offsetMinShareCapital: 50000,
        offsetMaxAge: 55,
        showOffsetNote: true,
        isEligibleForRenewal: false,
        notes:
          'Flat-rate housing loan; ceiling ₱3,000,000; terms above 84 months available only to Employee or Officer categories.',
      },
      // 24. Car Loan (FlatRate, 20% DP, 5% + 6% service fee, 0.6% insurance, ₱1,000 filing fee)
      {
        productId: 'LEGACY-CAR',
        name: 'Car Loan',
        shortCode: 'CAR',
        category: 'Asset & Major Loans',
        status: 'active',
        isApds: false,
        calculationMethod: 'FlatRate',
        amountRule: 'FixedCap',
        grossAmountRule: 'Car',
        shareCapitalRule: 'RegularLoan',
        useAgeBasedTermLimits: false,
        minAmount: 100000,
        maxAmount: 3000000,
        hasNoLoanableAmountLimit: false,
        shareCapitalMultiplier: null,
        minNetPay: null,
        allowedTermsMonths: [24, 36, 48, 60, 72, 84],
        defaultTermMonths: 60,
        termRatesAnnualPercent: {},
        defaultAnnualRatePercent: 10.5,
        serviceFeePercent: 5.0,
        fixedFeeAmount: 0,
        filingFeeRule: 'Fixed',
        fixedFilingFee: 1000,
        insuranceRule: 'Always',
        insurancePercent: 0.6,
        insuranceRatePerThousandPerYear: 6.0,
        processingFeeRule: 'None',
        advanceInterestRule: 'None',
        monthlySurchargePercent: 0,
        monthlyPaymentSurcharge: 0,
        shareCapitalRetentionPercent: 2.0,
        offsetMinShareCapital: 50000,
        offsetMaxAge: 55,
        showOffsetNote: true,
        isEligibleForRenewal: false,
        showCarInputs: true,
        carDownPaymentPercent: 20,
        carProcessingBaseAmount: 1000,
        carServiceFeePercent: 5.0,
        carInsurancePercent: 0.6,
        carFilingFee: 1000,
        notes:
          'Vehicle financing (FlatRate); 20% configurable down payment; 5% product + 6% global service fee; 0.6% insurance; fixed ₱1,000 filing fee; ceiling ₱3,000,000.',
      },
      // 25. Motorcycle Loan (FlatRate, max ₱150k, 7% service fee, 0.6% insurance, ₱1,000 filing fee, threshold processing fee)
      {
        productId: 'LEGACY-MOTORCYCLE',
        name: 'Motorcycle Loan',
        shortCode: 'MOTO',
        category: 'Asset & Major Loans',
        status: 'active',
        isApds: false,
        calculationMethod: 'FlatRate',
        amountRule: 'FixedCap',
        grossAmountRule: 'UserEntered',
        shareCapitalRule: 'FixedRate',
        useAgeBasedTermLimits: false,
        minAmount: 20000,
        maxAmount: 150000,
        hasNoLoanableAmountLimit: false,
        shareCapitalMultiplier: null,
        minNetPay: null,
        allowedTermsMonths: [12, 24, 36],
        defaultTermMonths: 36,
        termRatesAnnualPercent: {},
        defaultAnnualRatePercent: 11.0,
        serviceFeePercent: 7.0,
        fixedFeeAmount: 300,
        filingFeeRule: 'Fixed',
        fixedFilingFee: 1000,
        insuranceRule: 'Always',
        insurancePercent: 0.6,
        insuranceRatePerThousandPerYear: 6.0,
        processingFeeRule: 'Threshold',
        processingFeeAmount: 500,
        processingFeeThreshold: 50000,
        processingFeeAboveThreshold: 500,
        advanceInterestRule: 'None',
        monthlySurchargePercent: 0,
        monthlyPaymentSurcharge: 0,
        shareCapitalRetentionPercent: 1.0,
        offsetMinShareCapital: 35000,
        offsetMaxAge: 55,
        showOffsetNote: false,
        isEligibleForRenewal: false,
        notes:
          'Motorcycle financing (FlatRate); max ₱150,000; 7% service fee; 0.6% insurance; fixed ₱1,000 filing fee; threshold-based processing fee (₱300 ≤ ₱100k / ₱500 > ₱100k).',
      },
    ],
  };
}
