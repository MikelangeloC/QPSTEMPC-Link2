import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  Info,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import { MemberShell } from '../../components/portal/MemberShell.tsx';
import {
  inputClass,
  labelClass,
  LoadingRows,
} from '../../components/ui/Primitives.tsx';
import { useMemberAuth } from '../../context/MemberAuthContext.tsx';
import { memberApiGet } from '../../lib/api.ts';
import { downloadScheduleCsv } from '../../lib/loanAssessmentExports.ts';
import {
  createDefaultLoanProductConfiguration,
  formatPhp,
  getTodayIsoDate,
  normalizeLoanProductConfiguration,
  type LoanAssessmentResult,
  type LoanCalculationInputs,
  type LoanProductConfiguration,
} from '../../lib/loanCalculatorEngine.ts';
import {
  calculatePublicLoanEstimate,
  formatPublicProductSummary,
  generatePublicRepaymentSchedule,
  generatePublicTermComparison,
  getPublicEligibleTerms,
  getPublicProductRateForTerm,
  PUBLIC_LOAN_ESTIMATOR_DISCLOSURE,
  selectPublicDefaultTerm,
} from '../../lib/publicLoanEstimator.ts';

interface PublicLoanConfigResponse {
  config: LoanProductConfiguration;
}

export function PortalLoanEstimatorPage({
  onNavigate,
}: {
  onNavigate: (path: string) => void;
}) {
  const { member } = useMemberAuth();
  const isVerified = member?.accountStatus === 'verified_member';

  const [config, setConfig] = useState<LoanProductConfiguration>(() =>
    createDefaultLoanProductConfiguration()
  );
  const [loadingConfig, setLoadingConfig] = useState(true);

  const activeProducts = useMemo(
    () => config.products.filter((p) => p.status === 'active'),
    [config.products]
  );
  const selectableProducts = useMemo(() => {
    if (member) return activeProducts;
    return activeProducts.filter((p) =>
      p.productId === 'LEGACY-REGULAR-APDS' ||
      p.productId === 'LEGACY-REGULAR-VSATM'
    );
  }, [activeProducts, member]);

  const [productId, setProductId] = useState<string>('');
  const [grossAmountInput, setGrossAmountInput] = useState<string>('50000');
  const [termMonths, setTermMonths] = useState<number>(24);

  const [showTermComparison, setShowTermComparison] = useState(false);
  const [showSchedule, setShowSchedule] = useState(false);

  useEffect(() => {
    let mounted = true;
    memberApiGet<PublicLoanConfigResponse>('/api/portal/public/loan-config')
      .then((res) => {
        if (!mounted || !res?.config) return;
        const normalized = normalizeLoanProductConfiguration(res.config);
        setConfig(normalized);
      })
      .catch(() => {
        // Fallback smoothly to bundled default cooperative configuration
      })
      .finally(() => {
        if (mounted) setLoadingConfig(false);
      });
    return () => {
      mounted = false;
    };
  }, []);

  // Initialize default product once active products are available
  useEffect(() => {
    if (selectableProducts.length === 0) return;
    if (!productId || !selectableProducts.some((p) => p.productId === productId)) {
      const preferred =
        selectableProducts.find((p) => p.isApds) ||
        selectableProducts.find((p) => p.isRegularLoan) ||
        selectableProducts[0];
      setProductId(preferred.productId);
      const defaultTerm = selectPublicDefaultTerm(preferred, 50000);
      if (defaultTerm > 0) setTermMonths(defaultTerm);
    }
  }, [selectableProducts, productId]);

  const selectedProduct = useMemo(
    () => selectableProducts.find((p) => p.productId === productId) || selectableProducts[0],
    [selectableProducts, productId]
  );

  const parsedGross = useMemo(() => {
    const n = Number(grossAmountInput);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  }, [grossAmountInput]);

  const eligibleTerms = useMemo(() => {
    if (!selectedProduct) return [];
    return getPublicEligibleTerms(selectedProduct, parsedGross);
  }, [selectedProduct, parsedGross]);

  // Keep selected term within eligible terms whenever product or gross changes
  useEffect(() => {
    if (!selectedProduct) return;
    if (eligibleTerms.length > 0 && !eligibleTerms.includes(termMonths)) {
      const next = selectPublicDefaultTerm(selectedProduct, parsedGross, termMonths);
      if (next > 0) setTermMonths(next);
    }
  }, [selectedProduct, eligibleTerms, termMonths, parsedGross]);

  const effectiveTerm = useMemo(() => {
    if (eligibleTerms.includes(termMonths)) return termMonths;
    return eligibleTerms[0] || selectedProduct?.defaultTermMonths || 12;
  }, [eligibleTerms, termMonths, selectedProduct]);

  const effectiveAnnualRate = useMemo(() => {
    if (!selectedProduct) return 9.0;
    return getPublicProductRateForTerm(selectedProduct, effectiveTerm, parsedGross);
  }, [selectedProduct, effectiveTerm, parsedGross]);

  const startDate = useMemo(() => getTodayIsoDate(), []);

  const estimateInputs = useMemo(
    () => ({
      productId: selectedProduct?.productId || '',
      grossAmount: parsedGross,
      termMonths: effectiveTerm,
      startDate,
    }),
    [selectedProduct?.productId, parsedGross, effectiveTerm, startDate]
  );

  const estimate = useMemo(() => {
    if (!selectedProduct) return null;
    return calculatePublicLoanEstimate(estimateInputs, config);
  }, [estimateInputs, config, selectedProduct]);

  const termComparison = useMemo(() => {
    if (!showTermComparison || !selectedProduct) return [];
    return generatePublicTermComparison(estimateInputs, config);
  }, [showTermComparison, estimateInputs, config, selectedProduct]);

  const schedule = useMemo(() => {
    if (!showSchedule || !selectedProduct || !estimate) return [];
    return generatePublicRepaymentSchedule(estimate, selectedProduct, startDate);
  }, [showSchedule, selectedProduct, estimate, startDate]);

  const productsByCategory = useMemo(() => {
    const groups = new Map<string, typeof activeProducts>();
    for (const p of selectableProducts) {
      const cat = p.category || 'Cooperative Loans';
      const list = groups.get(cat) || [];
      list.push(p);
      groups.set(cat, list);
    }
    return Array.from(groups.entries());
  }, [selectableProducts]);

  const sliderMin = Math.max(1000, selectedProduct?.minAmount || 5000);
  const sliderMax = Math.min(
    Math.max(sliderMin + 50000, selectedProduct?.maxAmount || 1000000),
    1500000
  );

  const handleApplyOnline = () => {
    if (!selectedProduct || !estimate) return;
    const params = new URLSearchParams({
      action: 'loan',
      productId: selectedProduct.productId,
      amount: String(Math.max(1000, Math.round(estimate.grossAmount))),
      term: String(estimate.effectiveTermMonths || effectiveTerm),
    });
    onNavigate(`/portal/services?${params.toString()}`);
  };

  const handleDownloadCsv = () => {
    if (!selectedProduct || !estimate) return;
    const rows =
      schedule.length > 0
        ? schedule
        : generatePublicRepaymentSchedule(estimate, selectedProduct, startDate);
    if (rows.length === 0) return;

    const exportAssessment = {
      productName: estimate.productName,
      borrowerCategory: 'Member',
    } as LoanAssessmentResult;
    const exportInputs = {
      memberName: member?.fullName || 'Prospective Borrower',
    } as LoanCalculationInputs;

    downloadScheduleCsv(
      exportAssessment,
      exportInputs,
      rows,
      `QPSTEMPC_Estimate_${selectedProduct.shortCode}`
    );
  };

  return (
    <MemberShell
      currentPath="/portal/loan-estimator"
      onNavigate={onNavigate}
      title="QPSTEMPC Loan Estimator"
    >
      <div className="space-y-6 pb-6">
        {/* Clean Editorial Header */}
        <section className="rounded-3xl bg-white border border-[#E2E5E2] p-6 sm:p-8 flex flex-col lg:flex-row lg:items-end justify-between gap-5">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs font-semibold text-[#2E7D32] inline-flex items-center gap-1.5">
              <Calculator className="w-3.5 h-3.5" />
              <span>Official QPSTEMPC Cooperative Loan Estimator</span>
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1E241E] tracking-tight text-balance">
              Estimate Monthly Amortization &amp; Loan Proceeds
            </h1>
            <p className="text-sm text-[#424242] leading-relaxed">
              Preview estimated monthly payments, total interest, and estimated loan proceeds using active cooperative rates and repayment terms.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate(member ? '/portal/services' : '/portal/help')}
              className="min-h-[42px] px-4 py-2 rounded-xl border border-[#DCDCDC] bg-white text-xs font-semibold text-[#1E241E] hover:bg-[#F5F7F5] transition-colors whitespace-nowrap"
            >
              {member ? 'Go to Online Services' : 'Read Loan FAQs'}
            </button>
          </div>
        </section>

        {loadingConfig && !estimate ? (
          <div className="rounded-2xl bg-white border border-[#E2E5E2] p-6">
            <LoadingRows rows={5} />
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* LEFT COLUMN: Loan Facility, Amount & Term */}
            <div className="lg:col-span-7 space-y-5">
              <section className="rounded-2xl bg-white border border-[#E2E5E2] p-5 sm:p-6 space-y-5">
                <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#ECEEEC]">
                  <div>
                    <h2 className="text-sm font-bold text-[#1E241E]">
                      Choose Loan Facility, Amount &amp; Term
                    </h2>
                    <p className="text-xs text-[#6B726B] mt-0.5">
                      Rates and terms update automatically from active QPSTEMPC loan schedules.
                    </p>
                  </div>
                </div>

                {/* Loan Product Selector */}
                <div>
                  <label htmlFor="est-product" className={labelClass}>
                    Cooperative Loan Product
                  </label>
                  <select
                    id="est-product"
                    value={selectedProduct?.productId || ''}
                    onChange={(e) => {
                      const nextProd = selectableProducts.find((p) => p.productId === e.target.value);
                      if (!nextProd) return;
                      setProductId(nextProd.productId);
                      const nextTerm = selectPublicDefaultTerm(nextProd, parsedGross);
                      if (nextTerm > 0) setTermMonths(nextTerm);
                      if (nextProd.minAmount && parsedGross < nextProd.minAmount) {
                        setGrossAmountInput(String(nextProd.minAmount));
                      } else if (nextProd.maxAmount && parsedGross > nextProd.maxAmount) {
                        setGrossAmountInput(String(nextProd.maxAmount));
                      }
                    }}
                    className={inputClass}
                  >
                    {productsByCategory.map(([cat, list]) => (
                      <optgroup key={cat} label={cat}>
                        {list.map((p) => (
                          <option key={p.productId} value={p.productId}>
                            {p.name}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                  {selectedProduct && (
                    <p className="text-[11px] text-[#6B726B] mt-1.5 leading-relaxed">
                      {formatPublicProductSummary(selectedProduct)}
                    </p>
                  )}
                </div>

                {/* Gross Loan Amount Input + Range Slider */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="est-amount" className={labelClass}>
                      Desired Gross Loan Amount (PHP)
                    </label>
                    <span className="text-xs font-mono text-[#6B726B] tabular-nums">
                      Range: {formatPhp(sliderMin)} – {formatPhp(sliderMax)}
                    </span>
                  </div>
                  <div className="relative">
                    <span className="absolute left-3.5 top-1/2 -translate-y-1/2 text-sm font-semibold text-[#6B726B]">
                      ₱
                    </span>
                    <input
                      id="est-amount"
                      type="number"
                      min={1000}
                      max={5000000}
                      step={1000}
                      value={grossAmountInput}
                      onChange={(e) => setGrossAmountInput(e.target.value)}
                      className={`${inputClass} pl-8 font-mono tabular-nums text-base font-semibold`}
                    />
                  </div>
                  <input
                    type="range"
                    aria-label="Adjust desired gross loan amount"
                    min={sliderMin}
                    max={sliderMax}
                    step={5000}
                    value={Math.min(sliderMax, Math.max(sliderMin, parsedGross))}
                    onChange={(e) => setGrossAmountInput(e.target.value)}
                    className="w-full accent-[#2E7D32] cursor-pointer"
                  />
                </div>

                {/* Repayment Term Selector */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className={labelClass}>Repayment Term</span>
                    {selectedProduct && (
                      <span className="text-xs text-[#6B726B] font-mono tabular-nums">
                        {effectiveAnnualRate.toFixed(3)}% p.a. (
                        {selectedProduct.calculationMethod === 'FlatRate' ? 'Flat' : 'Diminishing'})
                      </span>
                    )}
                  </div>
                  {eligibleTerms.length > 0 ? (
                    <div className="space-y-2">
                      <div className="flex items-center justify-between gap-3">
                        <span className="text-xs text-[#6B726B]">
                          {eligibleTerms[0]} mo
                        </span>
                        <span className="min-w-[84px] text-center rounded-md bg-[#EEF7EA] border border-[#C5E1B8] px-2.5 py-1 text-sm font-bold text-[#2E7D32] font-mono tabular-nums">
                          {effectiveTerm} mo
                          {effectiveTerm >= 12 && effectiveTerm % 12 === 0
                            ? ` (${effectiveTerm / 12} yr${effectiveTerm / 12 > 1 ? 's' : ''})`
                            : ''}
                        </span>
                        <span className="text-xs text-[#6B726B]">
                          {eligibleTerms[eligibleTerms.length - 1]} mo
                        </span>
                      </div>
                      <input
                        id="est-term"
                        aria-label="Repayment term"
                        type="range"
                        min={0}
                        max={eligibleTerms.length - 1}
                        step={1}
                        value={Math.max(
                          0,
                          eligibleTerms.indexOf(effectiveTerm) >= 0
                            ? eligibleTerms.indexOf(effectiveTerm)
                            : 0
                        )}
                        onChange={(e) => {
                          const index = Number(e.target.value);
                          const nextTerm = eligibleTerms[index];
                          if (nextTerm) setTermMonths(nextTerm);
                        }}
                        className="w-full accent-[#2E7D32] cursor-pointer"
                      />
                    </div>
                  ) : (
                    <p className="text-xs text-[#991B1B] bg-[#FEF2F2] border border-[#FECACA] rounded-xl px-3.5 py-2.5">
                      No standard repayment terms are eligible for the entered amount. Adjust the loan amount or select another cooperative loan product.
                    </p>
                  )}
                </div>
              </section>

              {/* Expandable Term Comparison */}
              {selectedProduct &&
                selectedProduct.calculationMethod !== 'LumpSum' &&
                selectedProduct.calculationMethod !== 'NoAmortization' && (
                  <section className="rounded-2xl bg-white border border-[#E2E5E2] overflow-hidden">
                    <button
                      type="button"
                      onClick={() => setShowTermComparison((prev) => !prev)}
                      className="w-full px-5 sm:px-6 py-4 flex items-center justify-between gap-3 text-left hover:bg-[#FAFBF9] transition-colors"
                    >
                      <div>
                        <p className="text-sm font-bold text-[#1E241E]">Compare Repayment Terms</p>
                        <p className="text-xs text-[#6B726B] mt-0.5">
                          View monthly payments and total interest across all available terms for this facility.
                        </p>
                      </div>
                      {showTermComparison ? (
                        <ChevronUp className="w-4 h-4 text-[#6B726B] shrink-0" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-[#6B726B] shrink-0" />
                      )}
                    </button>

                    {showTermComparison && (
                      <div className="border-t border-[#ECEEEC] overflow-x-auto">
                        {termComparison.length === 0 ? (
                          <p className="p-5 text-xs text-[#6B726B]">
                            No multi-term comparison available for this facility.
                          </p>
                        ) : (
                          <table className="w-full text-xs text-left">
                            <thead className="bg-[#F8FAF7] text-[#616961] border-b border-[#ECEEEC]">
                              <tr>
                                <th className="py-2.5 px-4 font-semibold">Term</th>
                                <th className="py-2.5 px-4 font-semibold">Rate p.a.</th>
                                <th className="py-2.5 px-4 font-semibold text-right">
                                  Monthly Payment
                                </th>
                                <th className="py-2.5 px-4 font-semibold text-right">
                                  Total Interest
                                </th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#ECEEEC]">
                              {termComparison.map((row) => (
                                <tr
                                  key={row.termMonths}
                                  onClick={() => setTermMonths(row.termMonths)}
                                  className={`cursor-pointer transition-colors ${
                                    row.isCurrentTerm
                                      ? 'bg-[#EEF7EA] font-semibold text-[#1E241E]'
                                      : 'hover:bg-[#FAFBF9] text-[#424242]'
                                  }`}
                                >
                                  <td className="py-2.5 px-4 font-mono tabular-nums">
                                    {row.termMonths} mos
                                  </td>
                                  <td className="py-2.5 px-4 font-mono tabular-nums">
                                    {row.annualRatePercent.toFixed(3)}%
                                  </td>
                                  <td className="py-2.5 px-4 font-mono tabular-nums text-right">
                                    {formatPhp(row.monthlyPayment)}
                                  </td>
                                  <td className="py-2.5 px-4 font-mono tabular-nums text-right">
                                    {formatPhp(row.totalInterest)}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        )}
                      </div>
                    )}
                  </section>
                )}

              {/* Expandable Full Monthly Amortization Schedule */}
              {selectedProduct &&
                estimate &&
                selectedProduct.calculationMethod !== 'LumpSum' &&
                selectedProduct.calculationMethod !== 'NoAmortization' && (
                  <section className="rounded-2xl bg-white border border-[#E2E5E2] overflow-hidden">
                    <div className="px-5 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
                      <button
                        type="button"
                        onClick={() => setShowSchedule((prev) => !prev)}
                        className="flex-1 min-w-[200px] flex items-center justify-between gap-3 text-left"
                      >
                        <div>
                          <p className="text-sm font-bold text-[#1E241E]">
                            Full Monthly Amortization Schedule
                          </p>
                          <p className="text-xs text-[#6B726B] mt-0.5">
                            Inspect principal, interest, and remaining balance for every installment.
                          </p>
                        </div>
                        {showSchedule ? (
                          <ChevronUp className="w-4 h-4 text-[#6B726B] shrink-0" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-[#6B726B] shrink-0" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={handleDownloadCsv}
                        className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[#DCDCDC] bg-white text-xs font-semibold text-[#1E241E] hover:border-[#2E7D32] hover:text-[#2E7D32] inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>Download CSV</span>
                      </button>
                    </div>

                    {showSchedule && (
                      <div className="border-t border-[#ECEEEC] max-h-[380px] overflow-auto">
                        <table className="w-full text-xs text-left">
                          <thead className="sticky top-0 bg-[#F8FAF7] text-[#616961] border-b border-[#ECEEEC]">
                            <tr>
                              <th className="py-2.5 px-3 font-semibold">#</th>
                              <th className="py-2.5 px-3 font-semibold">Due Date</th>
                              <th className="py-2.5 px-3 font-semibold text-right">Principal</th>
                              <th className="py-2.5 px-3 font-semibold text-right">Interest</th>
                              <th className="py-2.5 px-3 font-semibold text-right">
                                Total Payment
                              </th>
                              <th className="py-2.5 px-3 font-semibold text-right">
                                Ending Balance
                              </th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#ECEEEC] text-[#424242]">
                            {schedule.map((row) => (
                              <tr key={row.installmentNumber} className="hover:bg-[#FAFBF9]">
                                <td className="py-2 px-3 font-mono tabular-nums text-[#6B726B]">
                                  {row.installmentNumber}
                                </td>
                                <td className="py-2 px-3 font-mono tabular-nums">{row.dueDate}</td>
                                <td className="py-2 px-3 font-mono tabular-nums text-right">
                                  {formatPhp(row.principalPayment)}
                                </td>
                                <td className="py-2 px-3 font-mono tabular-nums text-right">
                                  {formatPhp(row.interestPayment)}
                                </td>
                                <td className="py-2 px-3 font-mono tabular-nums text-right font-semibold text-[#1E241E]">
                                  {formatPhp(row.totalPayment)}
                                </td>
                                <td className="py-2 px-3 font-mono tabular-nums text-right">
                                  {formatPhp(row.endingBalance)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </section>
                )}
            </div>

            {/* RIGHT COLUMN: Live Results & Apply CTA */}
            {estimate && (
              <aside className="lg:col-span-5 space-y-4 lg:sticky lg:top-[68px]">
                <section className="rounded-2xl bg-white border border-[#E2E5E2] overflow-hidden">
                  {/* Primary Result Banner */}
                  <div className="bg-[#1E241E] text-white p-6 space-y-4">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-xs text-[#A5D6A7] font-medium">
                          {estimate.productName}
                        </p>
                        <p className="text-[11px] text-white/70 mt-0.5 font-mono tabular-nums">
                          {estimate.effectiveTermMonths} months ·{' '}
                          {estimate.effectiveAnnualRatePercent.toFixed(3)}% p.a.
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4 pt-3 border-t border-white/15">
                      <div>
                        <p className="text-[11px] text-white/75">Est. Monthly Payment</p>
                        <p className="font-mono text-2xl font-bold text-white tabular-nums mt-0.5">
                          {formatPhp(estimate.totalMonthlyPayment)}
                        </p>
                      </div>
                      <div>
                        <p className="text-[11px] text-white/75">Est. Loan Proceeds</p>
                        <p className="font-mono text-2xl font-bold text-[#A5D6A7] tabular-nums mt-0.5">
                          {formatPhp(estimate.estimatedNetProceeds)}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Summary Breakdown */}
                  <div className="p-5 sm:p-6 space-y-5">
                    {/* Product Guideline Status Note */}
                    <div
                      className={`rounded-xl px-4 py-3 text-xs flex items-start gap-2.5 border ${
                        estimate.decisionStatus === 'eligible'
                          ? 'bg-[#EEF7EA] border-[#C5E1B8] text-[#245927]'
                          : estimate.decisionStatus === 'review_required'
                            ? 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E]'
                            : 'bg-[#FEF2F2] border-[#FECACA] text-[#991B1B]'
                      }`}
                    >
                      {estimate.decisionStatus === 'eligible' ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                      )}
                      <div>
                        <p className="font-semibold">{estimate.decisionHeadline}</p>
                        <p className="mt-0.5 leading-relaxed opacity-90">
                          {estimate.decisionSummary}
                        </p>
                      </div>
                    </div>

                    {/* Key Figures */}
                    <div className="space-y-2 text-xs">
                      <div className="flex items-center justify-between py-1.5 border-b border-[#ECEEEC]">
                        <span className="text-[#6B726B]">Requested Loan Amount</span>
                        <span className="font-mono font-semibold text-[#1E241E] tabular-nums">
                          {formatPhp(estimate.grossAmount)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between py-1.5 border-b border-[#ECEEEC]">
                        <span className="text-[#6B726B]">Estimated Applicable Charges</span>
                        <span className="font-mono font-semibold text-[#1E241E] tabular-nums">
                          − {formatPhp(estimate.totalApplicableCharges)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between py-1.5 border-b border-[#ECEEEC]">
                        <span className="text-[#6B726B]">Estimated Loan Proceeds</span>
                        <span className="font-mono font-semibold text-[#2E7D32] tabular-nums">
                          {formatPhp(estimate.estimatedNetProceeds)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between py-1.5 border-b border-[#ECEEEC]">
                        <span className="text-[#6B726B]">Total Scheduled Interest</span>
                        <span className="font-mono font-medium text-[#424242] tabular-nums">
                          {formatPhp(estimate.totalScheduledInterest)}
                        </span>
                      </div>
                      <div className="flex items-center justify-between py-1.5">
                        <span className="text-[#6B726B]">Total Scheduled Payments</span>
                        <span className="font-mono font-semibold text-[#1E241E] tabular-nums">
                          {formatPhp(estimate.totalScheduledPayments)}
                        </span>
                      </div>
                    </div>

                    {/* Context-aware Application CTA */}
                    <div className="pt-2 space-y-2.5">
                      {isVerified ? (
                        <button
                          type="button"
                          onClick={handleApplyOnline}
                          className="w-full min-h-[46px] px-5 py-3 rounded-xl bg-[#2E7D32] hover:bg-[#246628] text-white text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2"
                        >
                          <span>Apply for This Loan Online</span>
                          <ArrowRight className="w-4 h-4" />
                        </button>
                      ) : member ? (
                        <button
                          type="button"
                          onClick={() => onNavigate('/portal/verify-membership')}
                          className="w-full min-h-[46px] px-5 py-3 rounded-xl bg-[#2E7D32] hover:bg-[#246628] text-white text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2"
                        >
                          <ShieldCheck className="w-4 h-4" />
                          <span>Verify Membership to Apply</span>
                        </button>
                      ) : (
                        <div className="space-y-2">
                          <button
                            type="button"
                            onClick={() => onNavigate('/portal/login')}
                            className="w-full min-h-[46px] px-5 py-3 rounded-xl bg-[#2E7D32] hover:bg-[#246628] text-white text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2"
                          >
                            <span>Member Sign In to Apply</span>
                            <ArrowRight className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onNavigate('/portal/apply-membership')}
                            className="w-full min-h-[42px] px-4 py-2 rounded-xl border border-[#C5E1B8] bg-[#EEF7EA] hover:bg-[#E1F1DA] text-[#2E7D32] text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            <span>Not a Member Yet? Apply for Membership</span>
                          </button>
                        </div>
                      )}
                      <p className="text-[11px] text-[#6B726B] leading-relaxed flex items-start gap-1.5 pt-1">
                        <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#2E7D32]" />
                        <span>{PUBLIC_LOAN_ESTIMATOR_DISCLOSURE}</span>
                      </p>
                    </div>
                  </div>
                </section>
              </aside>
            )}
          </div>
        )}
      </div>
    </MemberShell>
  );
}
