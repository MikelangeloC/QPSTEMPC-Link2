import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildScheduleCsvContent } from '../src/lib/loanAssessmentExports.ts';
import {
  calculateLoanAssessment,
  createDefaultLoanProductConfiguration,
  DEPED_APDS_CEILINGS,
  generateRepaymentSchedule,
  generateTermComparison,
  getAgeBasedMaxTermMonths,
  getDepEdApdsRateCeiling,
  getEligibleTerms,
  validateLoanProductConfiguration,
  type LoanCalculationInputs,
} from '../src/lib/loanCalculatorEngine.ts';
import { createApp } from '../src/server/app.ts';
import { getConfig, type AppConfig } from '../src/server/config.ts';
import { openDatabase, type AppDb } from '../src/server/db/connection.ts';
import { runMigrationsAndSeed } from '../src/server/db/migrations.ts';
import { hashPassword } from '../src/server/security/crypto.ts';

describe('Loan Calculator Engine — QPSTEMPC 2025 & DepEd APDS DO 020, s. 2026 Rules', () => {
  const config = createDefaultLoanProductConfiguration();

  const makeInputs = (overrides: Partial<LoanCalculationInputs> = {}): LoanCalculationInputs => ({
    memberName: 'Maria Clara Santos',
    borrowerAge: 38,
    borrowerCategory: 'Member',
    productId: 'LEGACY-REGULAR-APDS',
    grossAmount: 150000,
    termMonths: 36,
    annualInterestRatePercent: 9.66,
    monthlyNetPay: 18500,
    existingShareCapital: 25000,
    outstandingLoanBalance: 0,
    startDate: '2026-11-25',
    ...overrides,
  });

  it('enforces DepEd APDS DO 020, s. 2026 rate ceilings (7.50% / 9.00% / 9.66%), 6% upfront cap, and P5,000 NTHP floor', () => {
    expect(getDepEdApdsRateCeiling(12)).toBe(7.5);
    expect(getDepEdApdsRateCeiling(24)).toBe(9.0);
    expect(getDepEdApdsRateCeiling(36)).toBe(9.66);
    expect(getDepEdApdsRateCeiling(84)).toBe(9.66);
    expect(DEPED_APDS_CEILINGS.minNetTakeHomePay).toBe(5000);
    expect(DEPED_APDS_CEILINGS.maxUpfrontChargePercent).toBe(6.0);

    // Passing APDS case with comfortable net pay
    const passing = calculateLoanAssessment(makeInputs(), config);
    expect(passing.decisionStatus).toBe('eligible');
    expect(passing.postDeductionNetPay).not.toBeNull();
    expect(passing.postDeductionNetPay!).toBeGreaterThanOrEqual(5000);
    expect(passing.policyChecks.some((c) => c.severity === 'block')).toBe(false);

    // Failing GAA P5,000 NTHP floor
    const lowNthp = calculateLoanAssessment(
      makeInputs({ monthlyNetPay: 7500, grossAmount: 150000, termMonths: 36 }),
      config
    );
    expect(lowNthp.decisionStatus).toBe('ineligible');
    expect(lowNthp.postDeductionNetPay!).toBeLessThan(5000);
    expect(
      lowNthp.policyChecks.some(
        (c) => c.severity === 'block' && c.code.toLowerCase().includes('nthp')
      )
    ).toBe(true);
  });

  it('applies exact age-based term limits, under-18 exclusion, P100,000 threshold for 72/84m, and >84m Employee/Officer restriction', () => {
    expect(getAgeBasedMaxTermMonths(17)).toBe(0);
    expect(getAgeBasedMaxTermMonths(59)).toBe(12);
    expect(getAgeBasedMaxTermMonths(58)).toBe(24);
    expect(getAgeBasedMaxTermMonths(57)).toBe(36);
    expect(getAgeBasedMaxTermMonths(56)).toBe(48);
    expect(getAgeBasedMaxTermMonths(55)).toBe(60);
    expect(getAgeBasedMaxTermMonths(54)).toBe(72);
    expect(getAgeBasedMaxTermMonths(53)).toBe(84);

    const regApds = config.products.find((p) => p.productId === 'LEGACY-REGULAR-APDS')!;
    expect(getEligibleTerms(regApds, 17, 'Member', 150000)).toEqual([]);
    expect(getEligibleTerms(regApds, 58, 'Member', 150000)).toEqual([12, 24]);
    expect(getEligibleTerms(regApds, 40, 'Member', 80000)).toEqual([12, 24, 36, 48, 60]);
    expect(getEligibleTerms(regApds, 40, 'Member', 100000)).toEqual([12, 24, 36, 48, 60, 72, 84]);

    // Housing Loan allows > 84m only for Employee or Officer
    const housing = config.products.find((p) => p.productId === 'LEGACY-HOUSING')!;
    const memberHousingTerms = getEligibleTerms(housing, 35, 'Member', 500000);
    const employeeHousingTerms = getEligibleTerms(housing, 35, 'Employee', 500000);
    const officerHousingTerms = getEligibleTerms(housing, 35, 'Officer', 500000);
    expect(Math.max(...memberHousingTerms)).toBeLessThanOrEqual(84);
    expect(Math.max(...employeeHousingTerms)).toBeGreaterThan(84);
    expect(Math.max(...officerHousingTerms)).toBeGreaterThan(84);
  });

  it('caps Share Capital Loan at 60 months and applies 10-month upfront advance-interest with 0% schedule interest', () => {
    const shareProduct = config.products.find((p) => p.productId === 'LEGACY-SHARE-CAPITAL')!;
    expect(Math.max(...getEligibleTerms(shareProduct, 35, 'Officer', 200000))).toBeLessThanOrEqual(60);
    expect(getEligibleTerms(shareProduct, 35, 'Member', 50000)).toContain(10);

    const inputs = makeInputs({
      productId: 'LEGACY-SHARE-CAPITAL',
      grossAmount: 50000,
      termMonths: 10,
      annualInterestRatePercent: 8.0,
      existingShareCapital: 80000,
    });
    const assessment = calculateLoanAssessment(inputs, config);
    expect(assessment.advanceInterestDeductedUpfront).toBe(true);
    expect(assessment.deductions.some((d) => d.key === 'advance_interest')).toBe(true);

    const schedule = generateRepaymentSchedule(inputs, shareProduct, assessment);
    expect(schedule).toHaveLength(10);
    expect(schedule.every((r) => r.interestPayment === 0)).toBe(true);
    expect(schedule[schedule.length - 1].endingBalance).toBe(0);
  });

  it('enforces Regular Loan P500,000 -> P50,000 share-capital shortfall (uncapped by 6%) and new-member initial share capital', () => {
    // High loan >= P500,000 with only P10,000 existing share capital -> P40,000 shortfall (> 6% = P30,000)
    const highLoan = calculateLoanAssessment(
      makeInputs({
        productId: 'LEGACY-REGULAR-PDC',
        grossAmount: 500000,
        termMonths: 60,
        annualInterestRatePercent: 12.0,
        existingShareCapital: 10000,
        monthlyNetPay: 30000,
      }),
      config
    );
    const scDeduction = highLoan.deductions.find((d) => d.key === 'share_capital');
    expect(scDeduction).toBeDefined();
    expect(scDeduction!.amount).toBe(40000);

    // New member (existingShareCapital = 0) -> initial share capital deduction >= P3,800 (LoansCalculator-v3 default)
    const newMemberLoan = calculateLoanAssessment(
      makeInputs({
        productId: 'LEGACY-REGULAR-VSATM',
        grossAmount: 30000,
        termMonths: 12,
        annualInterestRatePercent: 12.0,
        existingShareCapital: 0,
        monthlyNetPay: 15000,
      }),
      config
    );
    const initialSc = newMemberLoan.deductions.find((d) => d.key === 'share_capital');
    expect(initialSc).toBeDefined();
    expect(initialSc!.amount).toBe(3800);
    // Regular Loan - VSATM includes fixed ₱200 monthly payment surcharge
    expect(newMemberLoan.monthlySurchargeAmount).toBe(200);
  });

  it('evaluates alternative product eligibility rules (APDS > P5k, Emergency Loan suppression, Share Capital renewal exclusion)', () => {
    // Net pay === P5,000 triggers Emergency Loan consideration and excludes APDS alternatives
    const atFloor = calculateLoanAssessment(
      makeInputs({
        productId: 'LEGACY-REGULAR-VSATM',
        grossAmount: 20000,
        termMonths: 12,
        monthlyNetPay: 5000,
        outstandingLoanBalance: 5000, // renewal
      }),
      config
    );
    expect(atFloor.alternatives.some((a) => a.productId === 'LEGACY-EMERGENCY')).toBe(true);
    expect(atFloor.alternatives.some((a) => a.productId === 'LEGACY-REGULAR-APDS')).toBe(false);
    // Share Capital Loan is excluded for renewals
    expect(atFloor.alternatives.some((a) => a.productId === 'LEGACY-SHARE-CAPITAL')).toBe(false);

    // Emergency Loan suppressed when Emergency itself is selected with non-positive net proceeds
    const emergNeg = calculateLoanAssessment(
      makeInputs({
        productId: 'LEGACY-EMERGENCY',
        grossAmount: 10000,
        termMonths: 12,
        annualInterestRatePercent: 10.0,
        monthlyNetPay: 5000,
        outstandingLoanBalance: 12000,
      }),
      config
    );
    expect(emergNeg.netProceeds).toBeLessThanOrEqual(0);
    expect(emergNeg.alternatives.some((a) => a.productId === 'LEGACY-EMERGENCY')).toBe(false);
  });

  it('produces zero-balance final installment rounding, empty NoAmortization schedule, term comparisons, and formula-safe RFC-4180 CSV', () => {
    const apdsProduct = config.products.find((p) => p.productId === 'LEGACY-REGULAR-APDS')!;
    const apdsInputs = makeInputs({
      memberName: '=CMD("danger")',
      grossAmount: 123456.78,
      termMonths: 36,
    });
    const assessment = calculateLoanAssessment(apdsInputs, config);
    const schedule = generateRepaymentSchedule(apdsInputs, apdsProduct, assessment);
    expect(schedule).toHaveLength(36);
    expect(schedule[35].endingBalance).toBe(0);

    const comparison = generateTermComparison(apdsInputs, config);
    expect(comparison.length).toBeGreaterThanOrEqual(5);
    expect(comparison.find((c) => c.termMonths === 12)?.annualRatePercent).toBeLessThanOrEqual(7.5);
    expect(comparison.find((c) => c.termMonths === 24)?.annualRatePercent).toBeLessThanOrEqual(9.0);

    // NoAmortization (Special Benefit Loan) & LumpSum (Extreme Bonus Loan) produce empty schedules & comparisons
    const specBenProduct = config.products.find((p) => p.productId === 'LEGACY-SPECIAL-BENEFITS')!;
    const specBenInputs = makeInputs({ productId: 'LEGACY-SPECIAL-BENEFITS', grossAmount: 25000, termMonths: 12 });
    const specBenAssessment = calculateLoanAssessment(specBenInputs, config);
    expect(generateRepaymentSchedule(specBenInputs, specBenProduct, specBenAssessment)).toEqual([]);
    expect(generateTermComparison(specBenInputs, config)).toEqual([]);

    const extremeProduct = config.products.find((p) => p.productId === 'LEGACY-EXTREME-BONUS')!;
    const extremeInputs = makeInputs({
      productId: 'LEGACY-EXTREME-BONUS',
      grossAmount: 60000,
      termMonths: 6,
      annualInterestRatePercent: 3.0,
    });
    const extremeAssessment = calculateLoanAssessment(extremeInputs, config);
    expect(generateRepaymentSchedule(extremeInputs, extremeProduct, extremeAssessment)).toEqual([]);
    expect(generateTermComparison(extremeInputs, config)).toEqual([]);

    // CSV export uses ISO dates, invariant decimals, and neutralizes formula injection
    const csv = buildScheduleCsvContent(assessment, apdsInputs, schedule);
    expect(csv).toContain("'=CMD");
    expect(csv).toContain('2026-12-25');
    expect(csv).toContain('123456.78');
  });

  it('matches LoansCalculator-v3 Extreme Bonus worked example, Date-Based Bonus, and Fixed-Amount loans', () => {
    // Extreme Bonus Loan worked example: ₱60,000 gross, 3% p.a., 6 mos -> ₱900 interest, ₱50 bonus deduction, ₱1,800 service fee, ₱58,200 net proceeds
    const extreme = calculateLoanAssessment(
      makeInputs({
        productId: 'LEGACY-EXTREME-BONUS',
        grossAmount: 60000,
        termMonths: 6,
        annualInterestRatePercent: 3.0,
        existingShareCapital: 0,
      }),
      config
    );
    expect(extreme.calculationMethod).toBe('LumpSum');
    expect(extreme.totalScheduledInterest).toBe(900);
    expect(extreme.bonusAdditionalDeductionAmount).toBe(50);
    expect(extreme.deductions.find((d) => d.key === 'service_fee')?.amount).toBe(1800);
    expect(extreme.deductions.find((d) => d.key === 'share_capital')).toBeUndefined();
    expect(extreme.netProceeds).toBe(58200);
    expect(extreme.totalScheduledPayments).toBe(60950);
    expect(extreme.totalMonthlyPayment).toBe(0);
    expect(extreme.shareCapitalOffset.showNote).toBe(false);
    expect(extreme.lumpSumEndDate).toBeNull();
    expect(extreme.isEligibleForRenewal).toBe(true);

    // Date-based Midyear Bonus Loan deducts pro-rata advance interest upfront
    const midyear = calculateLoanAssessment(
      makeInputs({
        productId: 'LEGACY-MIDYEAR-BONUS',
        grossAmount: 60000,
        termMonths: 6,
        annualInterestRatePercent: 3.0,
        startDate: '2027-01-15',
      }),
      config
    );
    expect(midyear.advanceInterestDeductedUpfront).toBe(true);
    expect(midyear.lumpSumEndDate).toBe('2027-05-15');
    expect(midyear.deductions.some((d) => d.key === 'advance_interest')).toBe(true);
    expect(midyear.totalScheduledInterest).toBe(0); // Not double-charged

    // Fixed-amount loans enforce configured fixed gross amounts
    const chalk = calculateLoanAssessment(makeInputs({ productId: 'LEGACY-CHALK', grossAmount: 99999 }), config);
    expect(chalk.grossAmount).toBe(5000);
    const clothing = calculateLoanAssessment(makeInputs({ productId: 'LEGACY-CLOTHING', grossAmount: 1000 }), config);
    expect(clothing.grossAmount).toBe(7000);
    const sri = calculateLoanAssessment(makeInputs({ productId: 'LEGACY-SRI', grossAmount: 1000 }), config);
    expect(sri.grossAmount).toBe(20000);
  });

  it('implements Car Loan (20% DP, 5%+6% service fee, 0.6% ins, P1k filing), Motorcycle Loan, DP tiered rates, Savings Deposit, and Offset Age 55 limit', () => {
    // Car Loan: ₱1,000,000 unit price @ 20% DP -> ₱800,000 financed; 5% product + 6% global service fee; 0.6% ins; ₱1,000 filing
    const car = calculateLoanAssessment(
      makeInputs({
        productId: 'LEGACY-CAR',
        carUnitPrice: 1000000,
        carDownPaymentPercent: 20,
        grossAmount: 800000,
        termMonths: 60,
        annualInterestRatePercent: 10.5,
        existingShareCapital: 60000,
      }),
      config
    );
    expect(car.carDownPaymentAmount).toBe(200000);
    expect(car.grossAmount).toBe(800000);
    expect(car.deductions.find((d) => d.key === 'service_fee')?.amount).toBe(40000); // 5%
    expect(car.deductions.find((d) => d.key === 'global_car_service_fee')?.amount).toBe(48000); // 6%
    expect(car.deductions.find((d) => d.key === 'filing_fee')?.amount).toBe(1000);
    expect(car.deductions.find((d) => d.key === 'insurance')?.amount).toBe(4800); // 800k * 0.6% once

    // Motorcycle Loan: 7% service fee, 0.6% insurance, ₱1,000 filing fee, threshold processing fee (₱500 above ₱100k)
    const moto = calculateLoanAssessment(
      makeInputs({
        productId: 'LEGACY-MOTORCYCLE',
        grossAmount: 120000,
        termMonths: 24,
        annualInterestRatePercent: 11.0,
        existingShareCapital: 20000,
      }),
      config
    );
    expect(moto.deductions.find((d) => d.key === 'service_fee')?.amount).toBe(8400); // 7%
    expect(moto.deductions.find((d) => d.key === 'filing_fee')?.amount).toBe(1000);
    expect(moto.deductions.find((d) => d.key === 'fixed_fee')?.amount).toBe(500); // > 100k threshold
    expect(moto.deductions.find((d) => d.key === 'insurance')?.amount).toBe(720); // 120k * 0.6% once

    // Regular Loan - DP tiered interest rate: 8% when gross <= share capital, 12% when gross > share capital
    const dpTier1 = calculateLoanAssessment(
      makeInputs({
        productId: 'LEGACY-REGULAR-DP',
        grossAmount: 50000,
        existingShareCapital: 80000,
        termMonths: 24,
        annualInterestRatePercent: 12.0,
      }),
      config
    );
    expect(dpTier1.effectiveAnnualRatePercent).toBe(8.0);
    const dpTier2 = calculateLoanAssessment(
      makeInputs({
        productId: 'LEGACY-REGULAR-DP',
        grossAmount: 120000,
        existingShareCapital: 80000,
        termMonths: 24,
        annualInterestRatePercent: 8.0,
      }),
      config
    );
    expect(dpTier2.effectiveAnnualRatePercent).toBe(12.0);

    // Savings Deposit: 0% interest, NoAmortization, 1-120 months available for Member
    const savings = calculateLoanAssessment(
      makeInputs({
        productId: 'LEGACY-SAVINGS-DEPOSIT',
        grossAmount: 50000,
        termMonths: 108,
        annualInterestRatePercent: 0,
      }),
      config
    );
    expect(savings.calculationMethod).toBe('NoAmortization');
    expect(savings.effectiveTermMonths).toBe(108);
    expect(savings.totalScheduledInterest).toBe(0);
    expect(savings.netProceeds).toBe(50000);

    // Offset Rules: ₱35,000 minimum retained & Age 55 maximum
    const offsetEligible = calculateLoanAssessment(
      makeInputs({
        productId: 'LEGACY-REGULAR-VSATM',
        borrowerAge: 50,
        grossAmount: 100000,
        existingShareCapital: 60000,
      }),
      config
    );
    expect(offsetEligible.shareCapitalOffset.showNote).toBe(true);
    expect(offsetEligible.shareCapitalOffset.retainedMinimum).toBe(35000);
    expect(offsetEligible.shareCapitalOffset.availableForOffset).toBe(25000);

    const offsetOverAge = calculateLoanAssessment(
      makeInputs({
        productId: 'LEGACY-REGULAR-VSATM',
        borrowerAge: 56,
        grossAmount: 100000,
        existingShareCapital: 60000,
      }),
      config
    );
    expect(offsetOverAge.shareCapitalOffset.applicable).toBe(false);
    expect(offsetOverAge.shareCapitalOffset.availableForOffset).toBe(0);
  });

  it('validates DepEd APDS rate & upfront fee ceilings in configuration validator', () => {
    const validResult = validateLoanProductConfiguration(config);
    expect(validResult.valid).toBe(true);
    expect(config.products.length).toBeGreaterThanOrEqual(24);
    expect(config.generalRules.initialShareCapitalMinDeduction).toBe(3800);
    expect(config.generalRules.regularMinNetProceeds).toBe(15000);
    expect(config.generalRules.otherMinNetProceeds).toBe(3000);
    expect(config.generalRules.apdsMinNetPayFloor).toBe(5000);
    expect(config.generalRules.defaultOffsetMinShareCapital).toBe(35000);
    expect(config.generalRules.defaultOffsetMaxAge).toBe(55);

    const badConfig = structuredClone(config);
    const apds = badConfig.products.find((p) => p.productId === 'LEGACY-REGULAR-APDS')!;
    apds.termRatesAnnualPercent['12'] = 10.5; // Exceeds 7.50% DO 020 s. 2026 ceiling
    apds.serviceFeePercent = 7.5; // Exceeds 6.00% upfront charge ceiling

    const invalidResult = validateLoanProductConfiguration(badConfig);
    expect(invalidResult.valid).toBe(false);
    expect(invalidResult.errors.some((e) => e.includes('7.500%'))).toBe(true);
    expect(invalidResult.errors.some((e) => e.includes('6.00%'))).toBe(true);
  });

  it('implements Loan Suggestion Assessment Logic (Suggestions vs Apfs/Dp/General, P15k regular / P3k other / P5k APDS minimums, alternatives & Section 6 flags)', () => {
    // 1. LoanableAmountRule assignments & product caps
    const vsatm = config.products.find((p) => p.productId === 'LEGACY-REGULAR-VSATM')!;
    const pdc = config.products.find((p) => p.productId === 'LEGACY-REGULAR-PDC')!;
    const shareCap = config.products.find((p) => p.productId === 'LEGACY-SHARE-CAPITAL')!;
    const emergency = config.products.find((p) => p.productId === 'LEGACY-EMERGENCY')!;
    const fast = config.products.find((p) => p.productId === 'LEGACY-FAST')!;
    const dp = config.products.find((p) => p.productId === 'LEGACY-REGULAR-DP')!;

    expect(vsatm.amountRule).toBe('Suggestions');
    expect(vsatm.maxAmount).toBe(250000);
    expect(vsatm.loanableAmountAllowance).toBe(500);
    expect(vsatm.loanableAmountMessage).toBeTruthy();

    expect(pdc.amountRule).toBe('Suggestions');
    expect(pdc.maxAmount).toBeNull();
    expect(pdc.hasNoLoanableAmountLimit).toBe(true);
    expect(pdc.loanableAmountAllowance).toBe(500);

    expect(shareCap.amountRule).toBe('Suggestions');
    expect(shareCap.maxAmount).toBe(1000000);
    expect(shareCap.loanableAmountAllowance).toBe(500);

    expect(emergency.amountRule).toBe('Apfs');
    expect(fast.amountRule).toBe('Apfs');
    expect(dp.amountRule).toBe('Dp');

    // 2. Only Suggestions (VSATM, PDC, Share Capital) and APDS appear as net-pay-based alternatives
    const highNetNonRenewal = calculateLoanAssessment(
      makeInputs({
        productId: 'LEGACY-HOUSING',
        grossAmount: 200000,
        termMonths: 60,
        annualInterestRatePercent: 10.5,
        monthlyNetPay: 22000,
        monthlyBasicPay: 35000,
        existingShareCapital: 40000,
        outstandingLoanBalance: 0,
      }),
      config
    );
    const altIds = highNetNonRenewal.alternatives.map((a) => a.productId);
    expect(altIds).toContain('LEGACY-REGULAR-APDS');
    expect(altIds).toContain('LEGACY-REGULAR-VSATM');
    expect(altIds).toContain('LEGACY-REGULAR-PDC');
    expect(altIds).toContain('LEGACY-SHARE-CAPITAL');
    expect(altIds).not.toContain('LEGACY-FAST');
    expect(altIds).not.toContain('LEGACY-CAR');
    expect(altIds).not.toContain('LEGACY-MOTORCYCLE');
    expect(highNetNonRenewal.isRenewalCalculation).toBe(false);
    expect(highNetNonRenewal.shareCapitalRenewalExclusionNote).toBeNull();

    // 3. Regular Loan - VSATM computes maximum loanable amount up to full monthly net pay (no APDS P5,000 floor subtracted)
    const vsatmAt5000 = calculateLoanAssessment(
      makeInputs({
        productId: 'LEGACY-REGULAR-VSATM',
        grossAmount: 180000,
        termMonths: 60,
        annualInterestRatePercent: 12.0,
        monthlyNetPay: 5000,
        existingShareCapital: 40000,
        outstandingLoanBalance: 0,
      }),
      config
    );
    expect(vsatmAt5000.suggestedLoanableAmount).toBe(180000);
    expect(vsatmAt5000.totalMonthlyPayment).toBe(5000);

    const vsatmAt5830 = calculateLoanAssessment(
      makeInputs({
        productId: 'LEGACY-REGULAR-VSATM',
        grossAmount: 211000,
        termMonths: 60,
        annualInterestRatePercent: 12.0,
        monthlyNetPay: 5830,
        existingShareCapital: 40000,
        outstandingLoanBalance: 0,
      }),
      config
    );
    expect(vsatmAt5830.suggestedLoanableAmount).toBeGreaterThanOrEqual(211000);
    expect(vsatmAt5830.totalMonthlyPayment).toBeLessThanOrEqual(5830);
    expect(vsatmAt5830.totalMonthlyPayment).toBeGreaterThan(5800);

    // When monthly net pay is very low (e.g. P600), VSATM/PDC suggested net proceeds fall below P15,000 so they are excluded from alternatives
    const veryLowNet = calculateLoanAssessment(
      makeInputs({
        productId: 'LEGACY-HOUSING',
        grossAmount: 50000,
        termMonths: 24,
        annualInterestRatePercent: 10.5,
        monthlyNetPay: 600,
        existingShareCapital: 40000,
        outstandingLoanBalance: 0,
      }),
      config
    );
    const veryLowAltIds = veryLowNet.alternatives.map((a) => a.productId);
    expect(veryLowAltIds).not.toContain('LEGACY-REGULAR-APDS');
    expect(veryLowAltIds).not.toContain('LEGACY-REGULAR-VSATM');
    expect(veryLowAltIds).not.toContain('LEGACY-REGULAR-PDC');

    // 4. QA-B-017: Even when current product net proceeds < P5,000, viable APDS alternatives
    // whose OWN estimatedNetProceeds >= P5,000 remain eligible and are not erroneously suppressed
    const lowProceeds = calculateLoanAssessment(
      makeInputs({
        productId: 'LEGACY-FAST',
        grossAmount: 6000,
        termMonths: 6,
        annualInterestRatePercent: 10.0,
        monthlyNetPay: 20000,
        existingShareCapital: 40000,
        outstandingLoanBalance: 2000, // leaves current net proceeds < P5,000
      }),
      config
    );
    expect(lowProceeds.netProceeds).toBeLessThan(5000);
    const apdsAlt = lowProceeds.alternatives.find((a) => a.productId === 'LEGACY-REGULAR-APDS');
    expect(apdsAlt).toBeDefined();
    expect(apdsAlt!.estimatedNetProceeds).toBeGreaterThanOrEqual(5000);
    expect(lowProceeds.isRenewalCalculation).toBe(true);
    expect(lowProceeds.shareCapitalRenewalExclusionNote).toContain('Share Capital Loan is not suggested for a renewal calculation');

    // 5. Minimum net proceeds thresholds: Regular (P15,000), APDS (P5,000), Other (P3,000)
    const regBelow15k = calculateLoanAssessment(
      makeInputs({
        productId: 'LEGACY-REGULAR-VSATM',
        grossAmount: 12000,
        termMonths: 12,
        annualInterestRatePercent: 12.0,
        monthlyNetPay: 20000,
        existingShareCapital: 40000,
      }),
      config
    );
    const regMinFlag = regBelow15k.policyChecks.find((c) => c.code === 'NET_PROCEEDS_BELOW_MIN');
    expect(regMinFlag).toBeDefined();
    expect(regMinFlag!.detail).toContain('15,000.00');

    const apdsAbove5k = calculateLoanAssessment(
      makeInputs({
        productId: 'LEGACY-REGULAR-APDS',
        grossAmount: 12000,
        termMonths: 12,
        annualInterestRatePercent: 7.5,
        monthlyNetPay: 20000,
        existingShareCapital: 40000,
      }),
      config
    );
    expect(apdsAbove5k.policyChecks.some((c) => c.code === 'NET_PROCEEDS_OK')).toBe(true);

    const otherBelow3k = calculateLoanAssessment(
      makeInputs({
        productId: 'LEGACY-FAST',
        grossAmount: 2500,
        termMonths: 6,
        annualInterestRatePercent: 10.0,
        monthlyNetPay: 20000,
        existingShareCapital: 40000,
      }),
      config
    );
    const otherMinFlag = otherBelow3k.policyChecks.find((c) => c.code === 'NET_PROCEEDS_BELOW_MIN');
    expect(otherMinFlag).toBeDefined();
    expect(otherMinFlag!.detail).toContain('3,000.00');

    // 6. Share Capital Loan Step 2 rules: new member (0 SC) >= P3,800; >= P500,000 brings SC to P50,000
    const scNewMember = calculateLoanAssessment(
      makeInputs({
        productId: 'LEGACY-SHARE-CAPITAL',
        grossAmount: 30000,
        termMonths: 12,
        annualInterestRatePercent: 8.0,
        monthlyNetPay: 20000,
        existingShareCapital: 0,
      }),
      config
    );
    expect(scNewMember.deductions.find((d) => d.key === 'share_capital')?.amount).toBe(3800);
    expect(
      scNewMember.policyChecks.some(
        (c) =>
          c.code === 'NEW_MEMBER_SHARE_CAPITAL' &&
          c.detail.includes('Member with no entered share capital is treated as new member')
      )
    ).toBe(true);

    const scHighLoan = calculateLoanAssessment(
      makeInputs({
        productId: 'LEGACY-SHARE-CAPITAL',
        grossAmount: 500000,
        termMonths: 60,
        annualInterestRatePercent: 8.0,
        monthlyNetPay: 30000,
        existingShareCapital: 20000,
      }),
      config
    );
    expect(scHighLoan.deductions.find((d) => d.key === 'share_capital')?.amount).toBe(30000);
    expect(
      scHighLoan.policyChecks.some(
        (c) =>
          c.code === 'HIGH_LOAN_SC_THRESHOLD' &&
          c.detail.includes('50,000.00') &&
          c.detail.includes('500,000.00')
      )
    ).toBe(true);

    // 7. Section 6 flags: Under-18, Age-term limit exceeded, Gross exceeds suggestion
    const under18 = calculateLoanAssessment(
      makeInputs({ borrowerAge: 17, grossAmount: 50000 }),
      config
    );
    expect(under18.effectiveTermMonths).toBe(0);
    expect(
      under18.policyChecks.some(
        (c) =>
          c.code === 'AGE_UNDER_18' &&
          c.detail.includes('Borrowers under 18 are not eligible and no term is offered')
      )
    ).toBe(true);

    const ageCapExceeded = calculateLoanAssessment(
      makeInputs({ borrowerAge: 58, termMonths: 60, grossAmount: 100000 }),
      config
    );
    expect(ageCapExceeded.effectiveTermMonths).toBe(24);
    expect(
      ageCapExceeded.policyChecks.some(
        (c) =>
          c.code === 'AGE_TERM_CAP' &&
          c.detail.includes('Calculator selects longest configured term within age limit')
      )
    ).toBe(true);

    const overSuggestion = calculateLoanAssessment(
      makeInputs({
        productId: 'LEGACY-REGULAR-VSATM',
        grossAmount: 300000,
        termMonths: 36,
        annualInterestRatePercent: 12.0,
        monthlyNetPay: 16000,
        existingShareCapital: 40000,
      }),
      config
    );
    expect(
      overSuggestion.policyChecks.some(
        (c) =>
          c.code === 'GROSS_ABOVE_SUGGESTION' &&
          c.title === 'Entered gross amount exceeds configured suggestion for the selected product'
      )
    ).toBe(true);

    // 8. Deduction formula verification: 6% service fee, P50/P100 filing fee threshold at P50k, P500 processing fee, 0.6% insurance
    expect(vsatm.loanableAmountMessage).toBe('Maximum: ₱250,000 for Regular Loan - VSATM');
    const vsatm50k = calculateLoanAssessment(
      makeInputs({
        productId: 'LEGACY-REGULAR-VSATM',
        grossAmount: 50000,
        termMonths: 12,
        annualInterestRatePercent: 12.0,
        monthlyNetPay: 20000,
        existingShareCapital: 40000,
      }),
      config
    );
    expect(vsatm50k.deductions.find((d) => d.key === 'service_fee')?.amount).toBe(3000); // 6%
    expect(vsatm50k.deductions.find((d) => d.key === 'filing_fee')?.amount).toBe(50); // <= 50,000
    expect(vsatm50k.deductions.find((d) => d.key === 'fixed_fee')?.amount).toBe(500); // P500 processing fee
    expect(vsatm50k.deductions.find((d) => d.key === 'insurance')?.amount).toBe(300); // 0.6% once

    const vsatm100k = calculateLoanAssessment(
      makeInputs({
        productId: 'LEGACY-REGULAR-VSATM',
        grossAmount: 100000,
        termMonths: 12,
        annualInterestRatePercent: 12.0,
        monthlyNetPay: 20000,
        existingShareCapital: 40000,
      }),
      config
    );
    expect(vsatm100k.deductions.find((d) => d.key === 'filing_fee')?.amount).toBe(100); // > 50,000
    expect(vsatm100k.deductions.find((d) => d.key === 'insurance')?.amount).toBe(600); // 0.6% once

    // APDS filing fee threshold (P50 <= P50k, P100 > P50k) & DepEd ceilings intact
    const apds50k = calculateLoanAssessment(
      makeInputs({
        productId: 'LEGACY-REGULAR-APDS',
        grossAmount: 50000,
        termMonths: 12,
        annualInterestRatePercent: 7.5,
        monthlyNetPay: 20000,
        existingShareCapital: 40000,
      }),
      config
    );
    expect(apds50k.deductions.find((d) => d.key === 'filing_fee')?.amount).toBe(50);
    const apds100k = calculateLoanAssessment(
      makeInputs({
        productId: 'LEGACY-REGULAR-APDS',
        grossAmount: 100000,
        termMonths: 12,
        annualInterestRatePercent: 7.5,
        monthlyNetPay: 25000,
        existingShareCapital: 40000,
      }),
      config
    );
    expect(apds100k.deductions.find((d) => d.key === 'filing_fee')?.amount).toBe(100);

    // Share Capital Loan enforces P15,000 minimum net proceeds (Section 4)
    const scBelow15k = calculateLoanAssessment(
      makeInputs({
        productId: 'LEGACY-SHARE-CAPITAL',
        grossAmount: 15000,
        termMonths: 12,
        annualInterestRatePercent: 8.0,
        monthlyNetPay: 20000,
        existingShareCapital: 40000,
      }),
      config
    );
    expect(scBelow15k.netProceeds).toBeLessThan(15000);
    expect(
      scBelow15k.policyChecks.some(
        (c) => c.code === 'NET_PROCEEDS_BELOW_MIN' && c.detail.includes('15,000.00')
      )
    ).toBe(true);

    // Section 7.B & Section 9 AssessLoanSuggestions: Suggestions appear BEFORE APDS, with estimatedNetProceeds computed
    const firstApdsIdx = highNetNonRenewal.alternatives.findIndex((a) => a.group === 'apds');
    const lastSugIdx = highNetNonRenewal.alternatives.reduce(
      (idx, a, i) => (a.group === 'suggestions' ? i : idx),
      -1
    );
    expect(lastSugIdx).toBeGreaterThanOrEqual(0);
    expect(firstApdsIdx).toBeGreaterThan(lastSugIdx);
    for (const alt of highNetNonRenewal.alternatives) {
      expect(alt.estimatedNetProceeds).not.toBeNull();
      expect(alt.estimatedNetProceeds!).toBeGreaterThan(0);
    }
  });

  it('supports itemized existing loan payoffs (loan type + principal/interest/penalty/other), editable deductions, and per-term suggested loanable capacity comparison', () => {
    const config = createDefaultLoanProductConfiguration();

    // 1. Itemized existing loan payoff + editable deduction overrides + custom deduction
    const base = calculateLoanAssessment(
      makeInputs({
        productId: 'LEGACY-REGULAR-VSATM',
        grossAmount: 100000,
        termMonths: 36,
        annualInterestRatePercent: 12.0,
        monthlyNetPay: 15000,
        existingShareCapital: 30000,
        outstandingLoanItems: [
          {
            id: 'loan1',
            productId: 'LEGACY-EMERGENCY',
            loanTypeName: 'Emergency Loan',
            principal: 10000,
            interest: 500,
            penalty: 150,
            other: 50,
          },
        ],
      }),
      config
    );
    const payoffLine = base.deductions.find((d) => d.key === 'outstanding_item_loan1');
    expect(payoffLine).toBeDefined();
    expect(payoffLine!.label).toBe('Emergency Loan Payoff');
    expect(payoffLine!.amount).toBe(10700);
    expect(payoffLine!.note).toContain('Principal');
    expect(payoffLine!.note).toContain('Interest');
    expect(payoffLine!.note).toContain('Penalty');
    expect(payoffLine!.note).toContain('Other');
    expect(base.totalOutstandingDeductions).toBe(10700);
    expect(base.isRenewalCalculation).toBe(true);

    // 2. Editable deduction override & custom deduction recompute totals and net proceeds cleanly
    const edited = calculateLoanAssessment(
      makeInputs({
        productId: 'LEGACY-REGULAR-VSATM',
        grossAmount: 100000,
        termMonths: 36,
        annualInterestRatePercent: 12.0,
        monthlyNetPay: 15000,
        existingShareCapital: 30000,
        outstandingLoanItems: [
          {
            id: 'loan1',
            productId: 'LEGACY-EMERGENCY',
            loanTypeName: 'Emergency Loan',
            principal: 10000,
            interest: 500,
            penalty: 150,
            other: 50,
          },
        ],
        deductionOverrides: {
          service_fee: 4000, // overridden from 6000 (-2000)
        },
        customDeductions: [
          {
            id: 'doc1',
            label: 'Documentary Stamp',
            category: 'release',
            amount: 250,
          },
        ],
      }),
      config
    );
    const editedSvc = edited.deductions.find((d) => d.key === 'service_fee');
    expect(editedSvc?.amount).toBe(4000);
    expect(editedSvc?.computedAmount).toBe(6000);
    expect(editedSvc?.isOverridden).toBe(true);
    const customDoc = edited.deductions.find((d) => d.key === 'custom_doc1');
    expect(customDoc?.amount).toBe(250);
    expect(customDoc?.isCustom).toBe(true);
    expect(edited.totalDeductions).toBe(base.totalDeductions - 2000 + 250);
    expect(edited.netProceeds).toBe(base.netProceeds + 2000 - 250);

    // 3. Term & Loanable Capacity Comparison computes per-term suggestedLoanableAmount even when grossAmount is 0
    const comparison = generateTermComparison(
      makeInputs({
        productId: 'LEGACY-REGULAR-VSATM',
        grossAmount: 0,
        termMonths: 60,
        annualInterestRatePercent: 12.0,
        monthlyNetPay: 5830,
        existingShareCapital: 40000,
      }),
      config
    );
    expect(comparison.length).toBeGreaterThanOrEqual(5);
    const row12 = comparison.find((r) => r.termMonths === 12);
    const row60 = comparison.find((r) => r.termMonths === 60);
    expect(row12?.suggestedLoanableAmount).toBeGreaterThan(0);
    expect(row60?.suggestedLoanableAmount).toBeGreaterThanOrEqual(211000);
    expect(row60!.suggestedLoanableAmount!).toBeGreaterThan(row12!.suggestedLoanableAmount!);
  });
});

describe('Loan Calculator API — Config Guardrails, Immutable Snapshots, Delete Protection & Member Comms Chat', () => {
  let tmpDir: string;
  let db: AppDb;
  let config: AppConfig;
  let app: ReturnType<typeof createApp>;

  let adminToken: string;
  let staffToken: string;
  let memberId: number;
  let conversationId: number;

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'qpstempc-loans-test-'));
    config = getConfig({
      databasePath: path.join(tmpDir, 'loans.sqlite'),
      storageRoot: path.join(tmpDir, 'uploads'),
      backupDir: path.join(tmpDir, 'backups'),
    });
    db = openDatabase(config.databasePath);
    runMigrationsAndSeed(db);
    app = createApp(db, config);

    const boot = await request(app)
      .post('/api/auth/bootstrap')
      .send({
        fullName: 'Loan System Admin',
        email: 'loanadmin@qpstempc.org',
        employeeCode: 'EMP-9001',
        password: 'AdminBootstrapPass!2026',
      })
      .expect(201);
    adminToken = boot.body.token;

    const rolesRes = await request(app)
      .get('/api/admin/roles')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const roleMap = new Map<string, number>(
      rolesRes.body.roles.map((r: { code: string; id: number }) => [r.code, r.id])
    );

    const deptsRes = await request(app)
      .get('/api/org/departments')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const deptMap = new Map<string, number>(
      deptsRes.body.departments.map((d: { code: string; id: number }) => [d.code, d.id])
    );

    await request(app)
      .post('/api/admin/users')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        employeeCode: 'EMP-9002',
        fullName: 'Member Services Officer',
        email: 'mso@qpstempc.org',
        initialPassword: 'StaffPassword!2026',
        roleId: roleMap.get('employee')!,
        primaryDepartmentId: deptMap.get('CRD') || Array.from(deptMap.values())[0],
        mustChangePassword: false,
      })
      .expect(201);

    const staffLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'mso@qpstempc.org', password: 'StaffPassword!2026' })
      .expect(200);
    staffToken = staffLogin.body.token;

    // Seed a verified member & active conversation for quick-launch & post-to-chat tests
    const pwHash = hashPassword('MemberPass!2026');
    const insMember = db
      .prepare(
        `INSERT INTO member_accounts (
          member_code, mobile_number, email, password_hash, full_name,
          membership_number, date_of_birth, branch_or_office, occupation_or_agency,
          account_status, mobile_verified, email_verified
        ) VALUES ('MBR-2026-7701', '+639178880001', 'teacher@deped.gov.ph', ?, 'Elena Villanueva', 'QP-2019-7701', '1986-05-14', 'Lucena Main Office', 'DepEd Quezon', 'verified_member', 1, 1)`
      )
      .run(pwHash);
    memberId = Number(insMember.lastInsertRowid);

    const firstCat = db
      .prepare('SELECT id, default_department_id FROM portal_inquiry_categories LIMIT 1')
      .get() as {
      id: number;
      default_department_id: number;
    };
    const insConv = db
      .prepare(
        `INSERT INTO member_conversations (
          conversation_code, member_id, category_id, assigned_department_id,
          subject, status, priority
        ) VALUES ('CONV-2026-7701', ?, ?, ?, 'APDS Regular Loan Inquiry', 'assigned', 'medium')`
      )
      .run(memberId, firstCat.id, firstCat.default_department_id);
    conversationId = Number(insConv.lastInsertRowid);
  });

  afterAll(() => {
    db.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('auto-seeds QPSTEMPC 2025 catalog and enforces DepEd APDS ceilings while allowing lower cooperative rates', async () => {
    const cfgRes = await request(app)
      .get('/api/loans/config')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);
    expect(cfgRes.body.config.version).toBe(1);
    expect(cfgRes.body.config.products.length).toBeGreaterThanOrEqual(15);

    // Regular employee without loan_calculator.admin cannot edit products
    await request(app)
      .patch('/api/loans/products/LEGACY-REGULAR-APDS')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ defaultAnnualRatePercent: 8.5 })
      .expect(403);

    // Admin CANNOT set APDS rate above DepEd DO 020, s. 2026 ceiling (e.g., 1yr > 7.50%)
    await request(app)
      .patch('/api/loans/products/LEGACY-REGULAR-APDS')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        termRatesAnnualPercent: {
          '12': 8.5,
          '24': 9.0,
          '36': 9.66,
          '48': 9.66,
          '60': 9.66,
          '72': 9.66,
          '84': 9.66,
        },
      })
      .expect(400);

    // Admin CANNOT set APDS service fee above 6.00%
    await request(app)
      .patch('/api/loans/products/LEGACY-REGULAR-APDS')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ serviceFeePercent: 6.5 })
      .expect(400);

    // Admin CAN set a lower cooperative APDS rate (e.g., 7.00% 1yr, 8.50% 2yr, 9.25% 3-7yr)
    const lowerRes = await request(app)
      .patch('/api/loans/products/LEGACY-REGULAR-APDS')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        defaultAnnualRatePercent: 9.25,
        termRatesAnnualPercent: {
          '12': 7.0,
          '24': 8.5,
          '36': 9.25,
          '48': 9.25,
          '60': 9.25,
          '72': 9.25,
          '84': 9.25,
        },
      })
      .expect(200);
    expect(lowerRes.body.config.version).toBe(2);
    expect(lowerRes.body.product.defaultAnnualRatePercent).toBe(9.25);
  });

  it('saves assessments with immutable config snapshots, blocks hard delete of referenced products, and posts to Member Comms chat', async () => {
    // Member search returns member + active conversations
    const searchRes = await request(app)
      .get(`/api/loans/members/search?memberId=${memberId}`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);
    expect(searchRes.body.members).toHaveLength(1);
    expect(searchRes.body.members[0].full_name).toBe('Elena Villanueva');
    expect(searchRes.body.members[0].conversations[0].id).toBe(conversationId);

    // Save assessment under Config v2 (9.25% rate)
    const saveRes = await request(app)
      .post('/api/loans/assessments')
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        memberId,
        conversationId,
        memberCode: 'MBR-2026-7701',
        memberName: 'Elena Villanueva',
        membershipNumber: 'QP-2019-7701',
        branchOrOffice: 'Lucena Main Office',
        borrowerAge: 40,
        borrowerCategory: 'Member',
        productId: 'LEGACY-REGULAR-APDS',
        grossAmount: 150000,
        termMonths: 36,
        annualInterestRatePercent: 9.25,
        monthlyNetPay: 22000,
        existingShareCapital: 30000,
        outstandingLoanBalance: 0,
        startDate: '2026-11-25',
      })
      .expect(201);

    const assessmentId = saveRes.body.id as number;
    expect(saveRes.body.assessment_code).toMatch(/^LA-\d{4}-\d{4}$/);
    expect(saveRes.body.config_version).toBe(2);
    expect(saveRes.body.chatSummary).toContain('Elena Villanueva');

    // Now admin edits LEGACY-REGULAR-APDS to Config v3 (9.66%)
    await request(app)
      .patch('/api/loans/products/LEGACY-REGULAR-APDS')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        defaultAnnualRatePercent: 9.66,
        termRatesAnnualPercent: {
          '12': 7.5,
          '24': 9.0,
          '36': 9.66,
          '48': 9.66,
          '60': 9.66,
          '72': 9.66,
          '84': 9.66,
        },
      })
      .expect(200);

    // Fetching saved assessment restores the original immutable Config v2 snapshot!
    const detailRes = await request(app)
      .get(`/api/loans/assessments/${assessmentId}`)
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);
    expect(detailRes.body.assessment.configSnapshot.version).toBe(2);
    const snapApds = detailRes.body.assessment.configSnapshot.products.find(
      (p: { productId: string }) => p.productId === 'LEGACY-REGULAR-APDS'
    );
    expect(snapApds.defaultAnnualRatePercent).toBe(9.25);

    // Deleting LEGACY-REGULAR-APDS is blocked with 409 PRODUCT_REFERENCED_BY_HISTORY
    const delRes = await request(app)
      .delete('/api/loans/products/LEGACY-REGULAR-APDS')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(409);
    expect(delRes.body.code).toBe('PRODUCT_REFERENCED_BY_HISTORY');
    expect(delRes.body.referencedCount).toBe(1);

    // Post formatted loan assessment summary directly to Member Comms conversation
    const postChatRes = await request(app)
      .post(`/api/loans/assessments/${assessmentId}/post-to-chat`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        conversationId,
        visibility: 'public',
        messageBody: saveRes.body.chatSummary,
      })
      .expect(201);
    expect(postChatRes.body.ok).toBe(true);
    expect(postChatRes.body.conversationId).toBe(conversationId);

    // Confirm message, history entry, and member notification were persisted
    const msgRow = db
      .prepare('SELECT body, visibility FROM member_conversation_messages WHERE id = ?')
      .get(postChatRes.body.messageId) as { body: string; visibility: string };
    expect(msgRow.visibility).toBe('public');
    expect(msgRow.body).toContain(saveRes.body.assessment_code);

    const notifRow = db
      .prepare('SELECT title FROM member_notifications WHERE member_id = ? ORDER BY id DESC LIMIT 1')
      .get(memberId) as { title: string };
    expect(notifRow.title).toContain(saveRes.body.assessment_code);

    // Member logs into Portal, sees loanAssessment attached to message with pending status, and clicks Approved
    const memberLogin = await request(app)
      .post('/api/portal/auth/login')
      .send({ identifier: 'teacher@deped.gov.ph', password: 'MemberPass!2026' })
      .expect(200);
    const memberToken = memberLogin.body.token as string;

    const memberConvRes = await request(app)
      .get(`/api/portal/me/conversations/${conversationId}`)
      .set('Authorization', `Bearer ${memberToken}`)
      .expect(200);

    const postedMsg = (memberConvRes.body.messages as Array<{ id: number; loanAssessment: { id: number; member_decision: string } | null }>).find(
      (m) => m.id === postChatRes.body.messageId
    );
    expect(postedMsg?.loanAssessment).toBeDefined();
    expect(postedMsg?.loanAssessment?.id).toBe(assessmentId);
    expect(postedMsg?.loanAssessment?.member_decision).toBe('pending');

    // Member submits Approved decision via button endpoint
    const decisionRes = await request(app)
      .post(`/api/portal/me/assessments/${assessmentId}/decision`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ decision: 'approved', note: 'Proceed with processing please.' })
      .expect(200);
    expect(decisionRes.body.ok).toBe(true);
    expect(decisionRes.body.assessment.member_decision).toBe('approved');
    expect(decisionRes.body.assessment.member_decision_note).toBe('Proceed with processing please.');

    // Duplicate submission is cleanly blocked with 409 ALREADY_DECIDED
    const dupRes = await request(app)
      .post(`/api/portal/me/assessments/${assessmentId}/decision`)
      .set('Authorization', `Bearer ${memberToken}`)
      .send({ decision: 'declined' })
      .expect(409);
    expect(dupRes.body.code).toBe('ALREADY_DECIDED');

    // Staff Member Comms & Saved History both immediately reflect member's Approved decision
    const staffConvRes = await request(app)
      .get(`/api/internal/member-comms/conversations/${conversationId}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const staffMsg = (staffConvRes.body.messages as Array<{ id: number; loanAssessment: { member_decision: string } | null }>).find(
      (m) => m.id === postChatRes.body.messageId
    );
    expect(staffMsg?.loanAssessment?.member_decision).toBe('approved');

    const historyRes = await request(app)
      .get('/api/loans/assessments')
      .set('Authorization', `Bearer ${staffToken}`)
      .expect(200);
    const savedRow = (historyRes.body.assessments as Array<{ id: number; member_decision: string }>).find(
      (a) => a.id === assessmentId
    );
    expect(savedRow?.member_decision).toBe('approved');
  });
});
