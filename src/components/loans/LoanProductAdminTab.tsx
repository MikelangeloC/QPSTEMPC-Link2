import React, { useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Edit3,
  Plus,
  RotateCcw,
  Save,
  ShieldCheck,
  Sliders,
  Trash2,
} from 'lucide-react';
import {
  DEPED_APDS_CEILINGS,
  formatPhp,
  getDepEdApdsRateCeiling,
  type AdvanceInterestRule,
  type AmountRuleType,
  type CalculationMethod,
  type FilingFeeRule,
  type GeneralLoanRules,
  type GrossAmountRule,
  type InsuranceRule,
  type LoanProductConfiguration,
  type LoanProductDefinition,
  type ProcessingFeeRule,
  type ProductStatus,
  type ShareCapitalRuleType,
} from '../../lib/loanCalculatorEngine.ts';
import { ApiError, apiDelete, apiPatch, apiPost, apiPut } from '../../lib/api.ts';
import {
  ErrorBanner,
  inputClass,
  labelClass,
  Modal,
  Panel,
  primaryBtnClass,
  secondaryBtnClass,
  StatusIndicator,
} from '../ui/Primitives.tsx';
import { useFeedback } from '../../context/FeedbackContext.tsx';

interface LoanProductAdminTabProps {
  config: LoanProductConfiguration;
  usageCounts: Record<string, number>;
  onConfigUpdated: (nextConfig: LoanProductConfiguration, nextUsage: Record<string, number>) => void;
}

interface ProductFormState {
  productId?: string;
  name: string;
  shortCode: string;
  category: string;
  status: ProductStatus;
  isApds: boolean;
  calculationMethod: CalculationMethod;
  amountRule: AmountRuleType;
  grossAmountRule: GrossAmountRule;
  fixedGrossAmount: string;
  shareCapitalRule: ShareCapitalRuleType;
  useAgeBasedTermLimits: boolean;
  minAmount: string;
  maxAmount: string;
  hasNoLoanableAmountLimit: boolean;
  shareCapitalMultiplier: string;
  minNetPay: string;
  allowedTermsCsv: string;
  termRatesText: string;
  availableInterestRatesCsv: string;
  defaultAnnualRatePercent: string;
  serviceFeePercent: string;
  fixedFeeAmount: string;
  filingFeeRule: FilingFeeRule;
  fixedFilingFee: string;
  insuranceRule: InsuranceRule;
  insurancePercent: string;
  insuranceRatePerThousandPerYear: string;
  processingFeeRule: ProcessingFeeRule;
  advanceInterestRule: AdvanceInterestRule;
  endDate: string;
  bonusAdditionalDeduction: string;
  monthlySurchargePercent: string;
  monthlyPaymentSurcharge: string;
  loanableAmountAllowance: string;
  shareCapitalRetentionPercent: string;
  offsetMinShareCapital: string;
  offsetMaxAge: string;
  showOffsetNote: boolean;
  isEligibleForRenewal: boolean;
  allow10MonthAdvanceInterest: boolean;
  isRegularLoan: boolean;
  isShareCapitalLoan: boolean;
  isEmergencyLoan: boolean;
  showCarInputs: boolean;
  showExtraBonusInputs: boolean;
  loanableAmountMessage: string;
  notes: string;
}

function toProductFormState(p?: LoanProductDefinition): ProductFormState {
  if (!p) {
    return {
      name: '',
      shortCode: '',
      category: 'Special & Short-Term Loans',
      status: 'active',
      isApds: false,
      calculationMethod: 'FlatRate',
      amountRule: 'FixedCap',
      grossAmountRule: 'UserEntered',
      fixedGrossAmount: '',
      shareCapitalRule: 'FixedRate',
      useAgeBasedTermLimits: false,
      minAmount: '5000',
      maxAmount: '100000',
      hasNoLoanableAmountLimit: false,
      shareCapitalMultiplier: '',
      minNetPay: '',
      allowedTermsCsv: '12, 24, 36',
      termRatesText: '',
      availableInterestRatesCsv: '',
      defaultAnnualRatePercent: '10.0',
      serviceFeePercent: '2.0',
      fixedFeeAmount: '150',
      filingFeeRule: 'None',
      fixedFilingFee: '0',
      insuranceRule: 'Always',
      insurancePercent: '0.6',
      insuranceRatePerThousandPerYear: '6.0',
      processingFeeRule: 'Fixed',
      advanceInterestRule: 'None',
      endDate: '',
      bonusAdditionalDeduction: '0',
      monthlySurchargePercent: '0',
      monthlyPaymentSurcharge: '0',
      loanableAmountAllowance: '0',
      shareCapitalRetentionPercent: '1.0',
      offsetMinShareCapital: '35000',
      offsetMaxAge: '55',
      showOffsetNote: false,
      isEligibleForRenewal: true,
      allow10MonthAdvanceInterest: false,
      isRegularLoan: false,
      isShareCapitalLoan: false,
      isEmergencyLoan: false,
      showCarInputs: false,
      showExtraBonusInputs: false,
      loanableAmountMessage: '',
      notes: '',
    };
  }
  const termRatesLines = Object.entries(p.termRatesAnnualPercent || {})
    .sort((a, b) => Number(a[0]) - Number(b[0]))
    .map(([k, v]) => `${k}:${v}`)
    .join(', ');

  return {
    productId: p.productId,
    name: p.name,
    shortCode: p.shortCode,
    category: p.category,
    status: p.status,
    isApds: p.isApds,
    calculationMethod: p.calculationMethod,
    amountRule: p.amountRule,
    grossAmountRule: p.grossAmountRule ?? 'UserEntered',
    fixedGrossAmount: p.fixedGrossAmount ? String(p.fixedGrossAmount) : '',
    shareCapitalRule: p.shareCapitalRule,
    useAgeBasedTermLimits: p.useAgeBasedTermLimits,
    minAmount: String(p.minAmount),
    maxAmount: p.maxAmount === null ? '' : String(p.maxAmount),
    hasNoLoanableAmountLimit: Boolean(p.hasNoLoanableAmountLimit),
    shareCapitalMultiplier: p.shareCapitalMultiplier === null ? '' : String(p.shareCapitalMultiplier),
    minNetPay: p.minNetPay === null ? '' : String(p.minNetPay),
    allowedTermsCsv: p.allowedTermsMonths.join(', '),
    termRatesText: termRatesLines,
    availableInterestRatesCsv: (p.availableInterestRates || []).join(', '),
    defaultAnnualRatePercent: String(p.defaultAnnualRatePercent),
    serviceFeePercent: String(p.serviceFeePercent),
    fixedFeeAmount: String(p.fixedFeeAmount),
    filingFeeRule: p.filingFeeRule ?? 'None',
    fixedFilingFee: String(p.fixedFilingFee ?? p.carFilingFee ?? 0),
    insuranceRule: p.insuranceRule ?? (p.insuranceRatePerThousandPerYear > 0 ? 'Always' : 'None'),
    insurancePercent: String(p.insurancePercent ?? p.carInsurancePercent ?? (p.insuranceRatePerThousandPerYear / 10)),
    insuranceRatePerThousandPerYear: String(p.insuranceRatePerThousandPerYear),
    processingFeeRule: p.processingFeeRule ?? (p.fixedFeeAmount > 0 ? 'Fixed' : 'None'),
    advanceInterestRule: p.advanceInterestRule ?? 'None',
    endDate: p.endDate || '',
    bonusAdditionalDeduction: String(p.bonusAdditionalDeduction ?? 0),
    monthlySurchargePercent: String(p.monthlySurchargePercent),
    monthlyPaymentSurcharge: String(p.monthlyPaymentSurcharge ?? 0),
    loanableAmountAllowance: String(p.loanableAmountAllowance ?? 0),
    shareCapitalRetentionPercent: String(p.shareCapitalRetentionPercent),
    offsetMinShareCapital: String(p.offsetMinShareCapital),
    offsetMaxAge: String(p.offsetMaxAge ?? 55),
    showOffsetNote: Boolean(p.showOffsetNote),
    isEligibleForRenewal: Boolean(p.isEligibleForRenewal),
    allow10MonthAdvanceInterest: Boolean(p.allow10MonthAdvanceInterest),
    isRegularLoan: Boolean(p.isRegularLoan),
    isShareCapitalLoan: Boolean(p.isShareCapitalLoan),
    isEmergencyLoan: Boolean(p.isEmergencyLoan),
    showCarInputs: Boolean(p.showCarInputs),
    showExtraBonusInputs: Boolean(p.showExtraBonusInputs),
    loanableAmountMessage: p.loanableAmountMessage || '',
    notes: p.notes || '',
  };
}

function parseTermsCsv(csv: string): number[] {
  return Array.from(
    new Set(
      csv
        .split(/[,\s]+/)
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isInteger(n) && n > 0)
    )
  ).sort((a, b) => a - b);
}

function parseTermRates(text: string): Record<string, number> {
  const out: Record<string, number> = {};
  for (const part of text.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const [k, v] = trimmed.split(':').map((s) => s.trim());
    const numK = Number(k);
    const numV = Number(v);
    if (Number.isInteger(numK) && numK > 0 && Number.isFinite(numV) && numV >= 0) {
      out[String(numK)] = numV;
    }
  }
  return out;
}

export function LoanProductAdminTab({
  config,
  usageCounts,
  onConfigUpdated,
}: LoanProductAdminTabProps) {
  const feedback = useFeedback();
  const [subTab, setSubTab] = useState<'products' | 'general'>('products');
  const [statusFilter, setStatusFilter] = useState<'all' | ProductStatus>('all');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // Product modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [editingProductId, setEditingProductId] = useState<string | null>(null);
  const [form, setForm] = useState<ProductFormState>(() => toProductFormState());

  // General rules state
  const [rulesDraft, setRulesDraft] = useState<GeneralLoanRules>({ ...config.generalRules });

  const openCreateModal = () => {
    setError('');
    setEditingProductId(null);
    setForm(toProductFormState());
    setModalOpen(true);
  };

  const openEditModal = (product: LoanProductDefinition) => {
    setError('');
    setEditingProductId(product.productId);
    setForm(toProductFormState(product));
    setModalOpen(true);
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const allowedTermsMonths = parseTermsCsv(form.allowedTermsCsv);
    if (allowedTermsMonths.length === 0) {
      setError('Specify at least one valid repayment term in months (e.g. 12, 24, 36).');
      return;
    }

    const availableRatesParsed = form.availableInterestRatesCsv
      .split(/[,\s]+/)
      .map((s) => Number(s.trim()))
      .filter((n) => Number.isFinite(n) && n >= 0 && n <= 100);

    const payload = {
      name: form.name.trim(),
      shortCode: form.shortCode.trim().toUpperCase(),
      category: form.category.trim(),
      status: form.status,
      isApds: form.isApds,
      calculationMethod: form.calculationMethod,
      amountRule: form.amountRule,
      grossAmountRule: form.grossAmountRule,
      fixedGrossAmount: form.fixedGrossAmount.trim() === '' ? null : Number(form.fixedGrossAmount),
      shareCapitalRule: form.shareCapitalRule,
      useAgeBasedTermLimits: form.useAgeBasedTermLimits,
      minAmount: Number(form.minAmount) || 0,
      maxAmount: form.maxAmount.trim() === '' ? null : Number(form.maxAmount),
      hasNoLoanableAmountLimit: form.hasNoLoanableAmountLimit,
      shareCapitalMultiplier:
        form.shareCapitalMultiplier.trim() === '' ? null : Number(form.shareCapitalMultiplier),
      minNetPay: form.minNetPay.trim() === '' ? null : Number(form.minNetPay),
      allowedTermsMonths,
      termRatesAnnualPercent: parseTermRates(form.termRatesText),
      availableInterestRates: availableRatesParsed.length > 0 ? availableRatesParsed : undefined,
      defaultAnnualRatePercent: Number(form.defaultAnnualRatePercent) || 0,
      serviceFeePercent: Number(form.serviceFeePercent) || 0,
      fixedFeeAmount: Number(form.fixedFeeAmount) || 0,
      filingFeeRule: form.filingFeeRule,
      fixedFilingFee: Number(form.fixedFilingFee) || 0,
      insuranceRule: form.insuranceRule,
      insurancePercent: Number(form.insurancePercent) || 0,
      insuranceRatePerThousandPerYear: Number(form.insuranceRatePerThousandPerYear) || 0,
      processingFeeRule: form.processingFeeRule,
      processingFeeAmount: Number(form.fixedFeeAmount) || 0,
      advanceInterestRule: form.advanceInterestRule,
      endDate: form.endDate.trim() === '' ? null : form.endDate.trim(),
      isLumpSum: form.calculationMethod === 'LumpSum',
      bonusAdditionalDeduction: Number(form.bonusAdditionalDeduction) || 0,
      monthlySurchargePercent: Number(form.monthlySurchargePercent) || 0,
      monthlyPaymentSurcharge: Number(form.monthlyPaymentSurcharge) || 0,
      loanableAmountAllowance: Number(form.loanableAmountAllowance) || 0,
      shareCapitalRetentionPercent: Number(form.shareCapitalRetentionPercent) || 0,
      offsetMinShareCapital: Number(form.offsetMinShareCapital) || 35000,
      offsetMaxAge: Number(form.offsetMaxAge) || 55,
      showOffsetNote: form.showOffsetNote,
      isEligibleForRenewal: form.isEligibleForRenewal,
      allow10MonthAdvanceInterest: form.allow10MonthAdvanceInterest,
      isRegularLoan: form.isRegularLoan,
      isShareCapitalLoan: form.isShareCapitalLoan,
      isEmergencyLoan: form.isEmergencyLoan,
      showCarInputs: form.showCarInputs,
      showExtraBonusInputs: form.showExtraBonusInputs,
      loanableAmountMessage: form.loanableAmountMessage.trim() || undefined,
      notes: form.notes.trim(),
    };

    setBusy(true);
    try {
      if (editingProductId) {
        const res = await apiPatch<{
          config: LoanProductConfiguration;
          usageCounts: Record<string, number>;
        }>(`/api/loans/products/${encodeURIComponent(editingProductId)}`, payload);
        onConfigUpdated(res.config, res.usageCounts);
        feedback.success(`Updated ${payload.name} (Config v${res.config.version}).`);
      } else {
        const res = await apiPost<{
          config: LoanProductConfiguration;
          usageCounts: Record<string, number>;
        }>('/api/loans/products', payload);
        onConfigUpdated(res.config, res.usageCounts);
        feedback.success(`Created ${payload.name} (Config v${res.config.version}).`);
      }
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save loan product.');
    } finally {
      setBusy(false);
    }
  };

  const handleLifecycleChange = async (product: LoanProductDefinition, nextStatus: ProductStatus) => {
    setError('');
    setBusy(true);
    try {
      const res = await apiPatch<{
        config: LoanProductConfiguration;
        usageCounts: Record<string, number>;
      }>(`/api/loans/products/${encodeURIComponent(product.productId)}`, {
        status: nextStatus,
      });
      onConfigUpdated(res.config, res.usageCounts);
      feedback.success(`${product.name} marked as ${nextStatus}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update product status.');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteProduct = async (product: LoanProductDefinition) => {
    setError('');
    setBusy(true);
    try {
      const res = await apiDelete<{
        config: LoanProductConfiguration;
        usageCounts: Record<string, number>;
      }>(`/api/loans/products/${encodeURIComponent(product.productId)}`);
      onConfigUpdated(res.config, res.usageCounts);
      feedback.success(`Deleted ${product.name}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete loan product.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveGeneralRules = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await apiPut<{
        config: LoanProductConfiguration;
        usageCounts: Record<string, number>;
      }>('/api/loans/config/general-rules', rulesDraft);
      onConfigUpdated(res.config, res.usageCounts);
      setRulesDraft({ ...res.config.generalRules });
      feedback.success(`General loan rules saved (Config v${res.config.version}).`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save general loan rules.');
    } finally {
      setBusy(false);
    }
  };

  const handleResetDefaults = async () => {
    setError('');
    setBusy(true);
    try {
      const res = await apiPost<{
        config: LoanProductConfiguration;
        usageCounts: Record<string, number>;
      }>('/api/loans/config/reset-defaults', {});
      onConfigUpdated(res.config, res.usageCounts);
      setRulesDraft({ ...res.config.generalRules });
      feedback.success(`Restored default catalog & rules (Config v${res.config.version}).`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to reset loan product defaults.');
    } finally {
      setBusy(false);
    }
  };

  const filteredProducts = config.products.filter((p) =>
    statusFilter === 'all' ? true : p.status === statusFilter
  );

  // Live DepEd APDS guardrail preview inside modal
  const liveApdsWarnings: string[] = [];
  if (form.isApds) {
    const terms = parseTermsCsv(form.allowedTermsCsv);
    const termRates = parseTermRates(form.termRatesText);
    const defRate = Number(form.defaultAnnualRatePercent) || 0;
    const svcFee = Number(form.serviceFeePercent) || 0;
    const minPay = form.minNetPay.trim() === '' ? 5000 : Number(form.minNetPay);

    if (svcFee > DEPED_APDS_CEILINGS.maxUpfrontChargePercent) {
      liveApdsWarnings.push(
        `Upfront service fee (${svcFee.toFixed(2)}%) exceeds DepEd APDS 6.00% statutory cap.`
      );
    }
    if (minPay < DEPED_APDS_CEILINGS.minNetTakeHomePay) {
      liveApdsWarnings.push(
        `Minimum net pay (${formatPhp(minPay)}) cannot be below ₱5,000.00 GAA floor.`
      );
    }
    const overTerms = terms.filter((t) => t > DEPED_APDS_CEILINGS.maxTermMonths);
    if (overTerms.length > 0) {
      liveApdsWarnings.push(`Terms (${overTerms.join(', ')} mos) exceed 84-month DepEd maximum.`);
    }
    for (const t of terms) {
      const r = termRates[String(t)] ?? defRate;
      const ceiling = getDepEdApdsRateCeiling(t);
      if (r > ceiling + 0.0001) {
        liveApdsWarnings.push(
          `${t}-month rate (${r.toFixed(3)}%) exceeds DepEd ceiling of ${ceiling.toFixed(3)}% p.a.`
        );
      }
    }
  }

  return (
    <div className="space-y-4">
      {error && <ErrorBanner message={error} />}

      {/* DepEd Regulatory Guardrails Banner */}
      <div className="bg-link-tint border border-link-tint-border rounded-lg px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-link-text-strong">
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 text-link-deep shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">
              DepEd APDS Guardrails Active ({DEPED_APDS_CEILINGS.orderReference}) · Config Version{' '}
              <span className="font-mono">v{config.version}</span>
            </p>
            <p className="text-link-deep mt-0.5">
              APDS products enforce diminishing-balance ceilings (1 yr ≤ 7.500%, 2 yrs ≤ 9.000%, 3–7 yrs ≤ 9.660%),
              upfront charges ≤ 6.00%, max 84-month term, and mandatory ₱5,000.00 GAA Net Take-Home Pay floor.
              Cooperative rates at or below these ceilings remain fully editable.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-1 p-1 bg-link-surface border border-link-tint-border rounded-md shrink-0">
          <button
            type="button"
            onClick={() => setSubTab('products')}
            className={`px-3 py-1 rounded text-xs font-medium whitespace-nowrap ${
              subTab === 'products' ? 'bg-link-accent-bg text-white' : 'text-link-text hover:bg-link-surface-hover'
            }`}
          >
            Loan Products ({config.products.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setRulesDraft({ ...config.generalRules });
              setSubTab('general');
            }}
            className={`px-3 py-1 rounded text-xs font-medium whitespace-nowrap inline-flex items-center gap-1 ${
              subTab === 'general' ? 'bg-link-accent-bg text-white' : 'text-link-text hover:bg-link-surface-hover'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            General Loan Rules
          </button>
        </div>
      </div>

      {subTab === 'products' ? (
        <Panel
          title="QPSTEMPC Loan Product Catalog"
          subtitle="Products referenced by saved history cannot be permanently deleted; deactivate or archive them to preserve snapshots."
          action={
            <div className="flex items-center gap-2">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value as 'all' | ProductStatus)}
                aria-label="Filter products by status"
                className="px-2.5 py-1.5 text-xs bg-link-surface border border-link-border-strong rounded-md text-link-text-strong"
              >
                <option value="all">All Statuses</option>
                <option value="active">Active</option>
                <option value="inactive">Inactive</option>
                <option value="archived">Archived</option>
              </select>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleResetDefaults()}
                className={secondaryBtnClass}
                title="Creates a new config version with bundled defaults while keeping saved snapshots intact"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Restore Defaults</span>
              </button>
              <button type="button" onClick={openCreateModal} className={primaryBtnClass}>
                <Plus className="w-4 h-4" />
                <span>Add Product</span>
              </button>
            </div>
          }
        >
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-link-border-subtle text-link-text-muted">
                  <th className="py-2 pr-3 font-medium">Product</th>
                  <th className="py-2 px-2 font-medium">Method / Rule</th>
                  <th className="py-2 px-2 font-medium text-right">Max Limit</th>
                  <th className="py-2 px-2 font-medium text-right">Rate / Fee</th>
                  <th className="py-2 px-2 font-medium">Terms (mos)</th>
                  <th className="py-2 px-2 font-medium text-right">Saved Refs</th>
                  <th className="py-2 px-2 font-medium">Status</th>
                  <th className="py-2 pl-2 font-medium text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-link-border-subtle">
                {filteredProducts.map((p) => {
                  const refs = usageCounts[p.productId] ?? 0;
                  return (
                    <tr key={p.productId} className="hover:bg-link-surface-hover">
                      <td className="py-2.5 pr-3">
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-link-text-strong">{p.name}</span>
                          {p.isApds && (
                            <span className="px-1.5 py-0.5 rounded bg-link-tint border border-link-tint-border text-[10px] font-semibold text-link-deep">
                              DepEd APDS
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] font-mono text-link-text-muted mt-0.5">
                          {p.productId} · {p.category}
                        </p>
                      </td>
                      <td className="py-2.5 px-2 text-link-text">
                        <div>{p.calculationMethod}</div>
                        <div className="text-[11px] text-link-text-muted">{p.amountRule}</div>
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-link-text-strong">
                        {p.maxAmount !== null ? formatPhp(p.maxAmount) : 'Advisory (Uncapped)'}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-link-text-strong">
                        <div>{p.defaultAnnualRatePercent.toFixed(2)}% p.a.</div>
                        <div className="text-[11px] text-link-text-muted">{p.serviceFeePercent.toFixed(2)}% fee</div>
                      </td>
                      <td className="py-2.5 px-2 font-mono text-[11px] text-link-text">
                        {p.allowedTermsMonths.join(', ')}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-link-text">
                        {refs}
                      </td>
                      <td className="py-2.5 px-2">
                        <StatusIndicator status={p.status} />
                      </td>
                      <td className="py-2.5 pl-2 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => openEditModal(p)}
                            title="Edit product"
                            className="p-1.5 rounded border border-link-border-strong bg-link-surface hover:bg-link-surface-hover text-link-text"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          {p.status === 'active' ? (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleLifecycleChange(p, 'archived')}
                              title="Archive product (preserves history)"
                              className="p-1.5 rounded border border-link-border-strong bg-link-surface hover:bg-link-warning-bg text-link-warning"
                            >
                              <Archive className="w-3.5 h-3.5" />
                            </button>
                          ) : (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleLifecycleChange(p, 'active')}
                              title="Reactivate product"
                              className="p-1.5 rounded border border-link-tint-border bg-link-tint hover:bg-link-tint text-link-deep"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busy || refs > 0}
                            onClick={() => void handleDeleteProduct(p)}
                            title={
                              refs > 0
                                ? `Protected: ${refs} saved assessments reference this product. Archive instead.`
                                : 'Delete unreferenced product'
                            }
                            className="p-1.5 rounded border border-link-border-strong bg-link-surface hover:bg-link-danger-bg text-link-danger disabled:opacity-35 disabled:cursor-not-allowed"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : (
        <Panel
          title="General Loan Rules & Shared Thresholds"
          subtitle="Shared policy values feeding share-capital retention, minimum net proceeds, offset minimums, and DepEd APDS NTHP checks."
        >
          <form onSubmit={handleSaveGeneralRules} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <div>
                <label className={labelClass}>Regular Loan Min. Net Proceeds (₱)</label>
                <input
                  type="number"
                  step="100"
                  min={0}
                  value={rulesDraft.regularMinNetProceeds}
                  onChange={(e) =>
                    setRulesDraft((r) => ({ ...r, regularMinNetProceeds: Number(e.target.value) || 0 }))
                  }
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className={labelClass}>Other Products Min. Net Proceeds (₱)</label>
                <input
                  type="number"
                  step="100"
                  min={0}
                  value={rulesDraft.otherMinNetProceeds}
                  onChange={(e) =>
                    setRulesDraft((r) => ({ ...r, otherMinNetProceeds: Number(e.target.value) || 0 }))
                  }
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className={labelClass}>Global Max Suggested Loan (₱)</label>
                <input
                  type="number"
                  step="50000"
                  min={1000}
                  value={rulesDraft.globalMaxSuggestedLoan}
                  onChange={(e) =>
                    setRulesDraft((r) => ({ ...r, globalMaxSuggestedLoan: Number(e.target.value) || 0 }))
                  }
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className={labelClass}>New Member Initial Share Capital (%)</label>
                <input
                  type="number"
                  step="0.25"
                  min={0}
                  max={50}
                  value={rulesDraft.initialShareCapitalRatePercent}
                  onChange={(e) =>
                    setRulesDraft((r) => ({ ...r, initialShareCapitalRatePercent: Number(e.target.value) || 0 }))
                  }
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className={labelClass}>New Member Min. Share Capital Deduction (₱)</label>
                <input
                  type="number"
                  step="100"
                  min={0}
                  value={rulesDraft.initialShareCapitalMinDeduction}
                  onChange={(e) =>
                    setRulesDraft((r) => ({ ...r, initialShareCapitalMinDeduction: Number(e.target.value) || 0 }))
                  }
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className={labelClass}>Regular Loan Share Capital Build-Up (%)</label>
                <input
                  type="number"
                  step="0.25"
                  min={0}
                  max={50}
                  value={rulesDraft.regularShareCapitalRatePercent}
                  onChange={(e) =>
                    setRulesDraft((r) => ({ ...r, regularShareCapitalRatePercent: Number(e.target.value) || 0 }))
                  }
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className={labelClass}>Regular Loan Share Capital Cap (%)</label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  max={50}
                  value={rulesDraft.regularShareCapitalMaxRatePercent}
                  onChange={(e) =>
                    setRulesDraft((r) => ({
                      ...r,
                      regularShareCapitalMaxRatePercent: Number(e.target.value) || 0,
                    }))
                  }
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className={labelClass}>High-Loan Share Capital Threshold (₱)</label>
                <input
                  type="number"
                  step="10000"
                  min={1000}
                  value={rulesDraft.highLoanThreshold}
                  onChange={(e) =>
                    setRulesDraft((r) => ({ ...r, highLoanThreshold: Number(e.target.value) || 0 }))
                  }
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className={labelClass}>Required Min. Share Capital at High Loan (₱)</label>
                <input
                  type="number"
                  step="1000"
                  min={0}
                  value={rulesDraft.highLoanMinShareCapital}
                  onChange={(e) =>
                    setRulesDraft((r) => ({ ...r, highLoanMinShareCapital: Number(e.target.value) || 0 }))
                  }
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className={labelClass}>Default Offset Retained Minimum (₱)</label>
                <input
                  type="number"
                  step="500"
                  min={0}
                  value={rulesDraft.defaultOffsetMinShareCapital}
                  onChange={(e) =>
                    setRulesDraft((r) => ({ ...r, defaultOffsetMinShareCapital: Number(e.target.value) || 0 }))
                  }
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className={labelClass}>APDS Mandatory NTHP Floor (₱, GAA ≥ ₱5,000)</label>
                <input
                  type="number"
                  step="100"
                  min={5000}
                  value={rulesDraft.apdsMinNetPayFloor}
                  onChange={(e) =>
                    setRulesDraft((r) => ({ ...r, apdsMinNetPayFloor: Number(e.target.value) || 5000 }))
                  }
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className={labelClass}>Credit Life Insurance / MRI (fixed 0.60% of gross)</label>
                <input
                  type="number"
                  step="0.5"
                  min={0}
                  value={rulesDraft.defaultInsuranceRatePerThousandPerYear}
                  onChange={(e) =>
                    setRulesDraft((r) => ({
                      ...r,
                      defaultInsuranceRatePerThousandPerYear: Number(e.target.value) || 0,
                    }))
                  }
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className={labelClass}>Default Offset Max Age (Years)</label>
                <input
                  type="number"
                  step="1"
                  min={18}
                  max={100}
                  value={rulesDraft.defaultOffsetMaxAge ?? 55}
                  onChange={(e) =>
                    setRulesDraft((r) => ({ ...r, defaultOffsetMaxAge: Number(e.target.value) || 55 }))
                  }
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className={labelClass}>Global Car Service Fee (%)</label>
                <input
                  type="number"
                  step="0.25"
                  min={0}
                  max={50}
                  value={rulesDraft.globalCarServiceFeePercent ?? 6.0}
                  onChange={(e) =>
                    setRulesDraft((r) => ({
                      ...r,
                      globalCarServiceFeePercent: Number(e.target.value) || 0,
                    }))
                  }
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className={labelClass}>Global Insurance Rate (fixed 0.60% of gross)</label>
                <input
                  type="number"
                  step="0.05"
                  min={0}
                  max={20}
                  value={rulesDraft.globalInsurancePercent ?? 0.6}
                  onChange={(e) =>
                    setRulesDraft((r) => ({
                      ...r,
                      globalInsurancePercent: Number(e.target.value) || 0,
                    }))
                  }
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className={labelClass}>Bonus Additional Deduction Default (₱)</label>
                <input
                  type="number"
                  step="10"
                  min={0}
                  value={rulesDraft.bonusAdditionalDeductionDefault ?? 50}
                  onChange={(e) =>
                    setRulesDraft((r) => ({
                      ...r,
                      bonusAdditionalDeductionDefault: Number(e.target.value) || 0,
                    }))
                  }
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>
              <div>
                <label className={labelClass}>Default Loanable Allowance (₱)</label>
                <input
                  type="number"
                  step="100"
                  min={0}
                  value={rulesDraft.defaultLoanableAllowance ?? 500}
                  onChange={(e) =>
                    setRulesDraft((r) => ({
                      ...r,
                      defaultLoanableAllowance: Number(e.target.value) || 0,
                    }))
                  }
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>
            </div>

            <div className="flex justify-end pt-2 border-t border-link-border-subtle">
              <button type="submit" disabled={busy} className={primaryBtnClass}>
                <Save className="w-4 h-4" />
                <span>{busy ? 'Saving Rules...' : 'Save General Loan Rules'}</span>
              </button>
            </div>
          </form>
        </Panel>
      )}

      {/* Create / Edit Loan Product Modal */}
      <Modal
        open={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editingProductId ? `Edit Loan Product (${editingProductId})` : 'Add Loan Product'}
        maxWidth="max-w-3xl"
      >
        <form onSubmit={handleSaveProduct} className="space-y-4">
          {liveApdsWarnings.length > 0 && (
            <div className="p-3 rounded-md bg-link-danger-bg border border-link-danger-border text-xs text-link-danger space-y-1">
              <p className="font-semibold">DepEd APDS Statutory Ceiling Guardrail Triggered:</p>
              <ul className="list-disc pl-4 space-y-0.5">
                {liveApdsWarnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2">
              <label className={labelClass}>Product Name</label>
              <input
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Short Code</label>
              <input
                type="text"
                required
                value={form.shortCode}
                onChange={(e) => setForm((f) => ({ ...f, shortCode: e.target.value }))}
                className={`${inputClass} font-mono uppercase`}
              />
            </div>

            <div>
              <label className={labelClass}>Category</label>
              <input
                type="text"
                required
                value={form.category}
                onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Calculation Method</label>
              <select
                value={form.calculationMethod}
                onChange={(e) =>
                  setForm((f) => ({ ...f, calculationMethod: e.target.value as CalculationMethod }))
                }
                className={inputClass}
              >
                <option value="ApdsDiminishing">APDS Diminishing Balance</option>
                <option value="FlatRate">Flat Rate</option>
                <option value="LumpSum">Lump Sum (Single Settlement)</option>
                <option value="Dp">DP (Tiered Share-Capital Rate)</option>
                <option value="Diminishing">Diminishing Balance</option>
                <option value="NoAmortization">No Amortization</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Amount / Loanable Rule</label>
              <select
                value={form.amountRule}
                onChange={(e) => setForm((f) => ({ ...f, amountRule: e.target.value as AmountRuleType }))}
                className={inputClass}
              >
                <option value="Apds">APDS Net-Pay Capacity</option>
                <option value="Suggestions">Net-Pay Suggestions</option>
                <option value="Apfs">APFS (Emergency / Fast Loan)</option>
                <option value="ShareCapitalMultiplier">Share-Capital Multiplier</option>
                <option value="Dp">DP Tiered Rule</option>
                <option value="EmergencyFast">Emergency / Fast Loan (Legacy)</option>
                <option value="General">General</option>
                <option value="FixedCap">Fixed Cap</option>
              </select>
            </div>

            <div>
              <label className={labelClass}>Gross Amount Rule</label>
              <select
                value={form.grossAmountRule}
                onChange={(e) =>
                  setForm((f) => ({ ...f, grossAmountRule: e.target.value as GrossAmountRule }))
                }
                className={inputClass}
              >
                <option value="UserEntered">User Entered</option>
                <option value="Fixed">Fixed Gross Amount</option>
                <option value="Car">Car (Unit Price - Down Payment)</option>
                <option value="ExtraBonus">Extra / Extreme Bonus</option>
                <option value="BonusPlusCashGift">Bonus + Cash Gift</option>
                <option value="Pbb">PBB (Uncapped)</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Fixed Gross Amount (₱, if Fixed)</label>
              <input
                type="number"
                min={0}
                value={form.fixedGrossAmount}
                onChange={(e) => setForm((f) => ({ ...f, fixedGrossAmount: e.target.value }))}
                placeholder="e.g. 5000, 7000, 20000"
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label className={labelClass}>Share Capital Rule</label>
              <select
                value={form.shareCapitalRule}
                onChange={(e) =>
                  setForm((f) => ({ ...f, shareCapitalRule: e.target.value as ShareCapitalRuleType }))
                }
                className={inputClass}
              >
                <option value="RegularLoan">Regular Loan (New ₱3,800 / 500k / 6%)</option>
                <option value="ShareCapitalLoan">Share Capital Loan</option>
                <option value="FixedRate">Fixed Rate Retention</option>
                <option value="None">None</option>
              </select>
            </div>

            <div>
              <label className={labelClass}>Min Amount (₱)</label>
              <input
                type="number"
                min={0}
                value={form.minAmount}
                onChange={(e) => setForm((f) => ({ ...f, minAmount: e.target.value }))}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label className={labelClass}>Max Amount (₱, blank = uncapped)</label>
              <input
                type="number"
                min={0}
                value={form.maxAmount}
                onChange={(e) => setForm((f) => ({ ...f, maxAmount: e.target.value }))}
                placeholder="Uncapped"
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label className={labelClass}>Monthly Payment Surcharge (₱)</label>
              <input
                type="number"
                min={0}
                step="50"
                value={form.monthlyPaymentSurcharge}
                onChange={(e) => setForm((f) => ({ ...f, monthlyPaymentSurcharge: e.target.value }))}
                placeholder="e.g. 200"
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>

            <div>
              <label className={labelClass}>Default Annual Rate (%)</label>
              <input
                type="number"
                step="0.01"
                min={0}
                max={100}
                value={form.defaultAnnualRatePercent}
                onChange={(e) => setForm((f) => ({ ...f, defaultAnnualRatePercent: e.target.value }))}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label className={labelClass}>Upfront Service Fee (%)</label>
              <input
                type="number"
                step="0.05"
                min={0}
                max={50}
                value={form.serviceFeePercent}
                onChange={(e) => setForm((f) => ({ ...f, serviceFeePercent: e.target.value }))}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label className={labelClass}>Fixed Fee (₱)</label>
              <input
                type="number"
                step="10"
                min={0}
                value={form.fixedFeeAmount}
                onChange={(e) => setForm((f) => ({ ...f, fixedFeeAmount: e.target.value }))}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>

            <div>
              <label className={labelClass}>Insurance / MRI (fixed 0.60% of gross)</label>
              <input
                type="number"
                step="0.1"
                min={0}
                value={form.insuranceRatePerThousandPerYear}
                onChange={(e) =>
                  setForm((f) => ({ ...f, insuranceRatePerThousandPerYear: e.target.value }))
                }
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label className={labelClass}>Min Net Pay (₱, optional)</label>
              <input
                type="number"
                min={0}
                value={form.minNetPay}
                onChange={(e) => setForm((f) => ({ ...f, minNetPay: e.target.value }))}
                placeholder="e.g. 5000"
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label className={labelClass}>Share Capital Multiplier</label>
              <input
                type="number"
                step="0.1"
                min={0}
                value={form.shareCapitalMultiplier}
                onChange={(e) => setForm((f) => ({ ...f, shareCapitalMultiplier: e.target.value }))}
                placeholder="e.g. 0.9 or 3.0"
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>

            <div className="sm:col-span-3">
              <label className={labelClass}>Allowed Terms in Months (comma-separated)</label>
              <input
                type="text"
                required
                value={form.allowedTermsCsv}
                onChange={(e) => setForm((f) => ({ ...f, allowedTermsCsv: e.target.value }))}
                placeholder="12, 24, 36, 48, 60, 72, 84"
                className={`${inputClass} font-mono`}
              />
            </div>
            <div className="sm:col-span-3">
              <label className={labelClass}>
                Term-Specific Annual Rates (optional, format: <code className="font-mono">12:7.5, 24:9.0, 36:9.66</code>)
              </label>
              <input
                type="text"
                value={form.termRatesText}
                onChange={(e) => setForm((f) => ({ ...f, termRatesText: e.target.value }))}
                placeholder="12:7.5, 24:9.0, 36:9.66, 48:9.66, 60:9.66, 72:9.66, 84:9.66"
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <label className={labelClass}>Filing Fee Rule / Fixed (₱)</label>
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={form.filingFeeRule}
                  onChange={(e) => setForm((f) => ({ ...f, filingFeeRule: e.target.value as FilingFeeRule }))}
                  className={inputClass}
                >
                  <option value="None">None</option>
                  <option value="Fixed">Fixed</option>
                  <option value="Threshold">Threshold</option>
                </select>
                <input
                  type="number"
                  min={0}
                  value={form.fixedFilingFee}
                  onChange={(e) => setForm((f) => ({ ...f, fixedFilingFee: e.target.value }))}
                  placeholder="₱"
                  className={`${inputClass} font-mono tabular-nums`}
                />
              </div>
            </div>
            <div>
              <label className={labelClass}>Advance Interest / End Date</label>
              <div className="grid grid-cols-2 gap-1.5">
                <select
                  value={form.advanceInterestRule}
                  onChange={(e) =>
                    setForm((f) => ({ ...f, advanceInterestRule: e.target.value as AdvanceInterestRule }))
                  }
                  className={inputClass}
                >
                  <option value="None">None</option>
                  <option value="DateBased">Date-Based</option>
                </select>
                <input
                  type="date"
                  value={form.endDate}
                  onChange={(e) => setForm((f) => ({ ...f, endDate: e.target.value }))}
                  className={`${inputClass} font-mono`}
                />
              </div>
            </div>
            <div>
              <label className={labelClass}>Bonus Additional Deduction (₱)</label>
              <input
                type="number"
                min={0}
                step="10"
                value={form.bonusAdditionalDeduction}
                onChange={(e) => setForm((f) => ({ ...f, bonusAdditionalDeduction: e.target.value }))}
                placeholder="e.g. 50"
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>

            <div>
              <label className={labelClass}>Offset Min. Share Capital (₱)</label>
              <input
                type="number"
                min={0}
                step="1000"
                value={form.offsetMinShareCapital}
                onChange={(e) => setForm((f) => ({ ...f, offsetMinShareCapital: e.target.value }))}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label className={labelClass}>Offset Max Age (Years)</label>
              <input
                type="number"
                min={18}
                max={100}
                value={form.offsetMaxAge}
                onChange={(e) => setForm((f) => ({ ...f, offsetMaxAge: e.target.value }))}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label className={labelClass}>Loanable Allowance (₱)</label>
              <input
                type="number"
                min={0}
                step="100"
                value={form.loanableAmountAllowance}
                onChange={(e) => setForm((f) => ({ ...f, loanableAmountAllowance: e.target.value }))}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>

            <div className="sm:col-span-3">
              <label className={labelClass}>
                Available Interest Rate Choices (optional CSV, e.g. <code className="font-mono">3, 5, 6, 7.5, 8, 9, 9.66, 12</code>)
              </label>
              <input
                type="text"
                value={form.availableInterestRatesCsv}
                onChange={(e) => setForm((f) => ({ ...f, availableInterestRatesCsv: e.target.value }))}
                placeholder="Leave blank for free numeric rate entry"
                className={`${inputClass} font-mono`}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5 pt-2 border-t border-link-border-subtle text-xs">
            <label className="inline-flex items-center gap-2 text-link-text-strong">
              <input
                type="checkbox"
                checked={form.isApds}
                onChange={(e) => setForm((f) => ({ ...f, isApds: e.target.checked }))}
                className="rounded border-link-border-strong text-link-deep"
              />
              <span>DepEd APDS Product</span>
            </label>
            <label className="inline-flex items-center gap-2 text-link-text-strong">
              <input
                type="checkbox"
                checked={form.useAgeBasedTermLimits}
                onChange={(e) => setForm((f) => ({ ...f, useAgeBasedTermLimits: e.target.checked }))}
                className="rounded border-link-border-strong text-link-deep"
              />
              <span>Age-Based Term Limits</span>
            </label>
            <label className="inline-flex items-center gap-2 text-link-text-strong">
              <input
                type="checkbox"
                checked={form.isRegularLoan}
                onChange={(e) => setForm((f) => ({ ...f, isRegularLoan: e.target.checked }))}
                className="rounded border-link-border-strong text-link-deep"
              />
              <span>Regular Loan Rules</span>
            </label>
            <label className="inline-flex items-center gap-2 text-link-text-strong">
              <input
                type="checkbox"
                checked={form.allow10MonthAdvanceInterest}
                onChange={(e) =>
                  setForm((f) => ({ ...f, allow10MonthAdvanceInterest: e.target.checked }))
                }
                className="rounded border-link-border-strong text-link-deep"
              />
              <span>10-Mo Advance Interest</span>
            </label>
            <label className="inline-flex items-center gap-2 text-link-text-strong">
              <input
                type="checkbox"
                checked={form.isShareCapitalLoan}
                onChange={(e) => setForm((f) => ({ ...f, isShareCapitalLoan: e.target.checked }))}
                className="rounded border-link-border-strong text-link-deep"
              />
              <span>Share Capital Loan (60m cap)</span>
            </label>
            <label className="inline-flex items-center gap-2 text-link-text-strong">
              <input
                type="checkbox"
                checked={form.isEmergencyLoan}
                onChange={(e) => setForm((f) => ({ ...f, isEmergencyLoan: e.target.checked }))}
                className="rounded border-link-border-strong text-link-deep"
              />
              <span>Emergency Loan Product</span>
            </label>
            <label className="inline-flex items-center gap-2 text-link-text-strong">
              <input
                type="checkbox"
                checked={form.showOffsetNote}
                onChange={(e) => setForm((f) => ({ ...f, showOffsetNote: e.target.checked }))}
                className="rounded border-link-border-strong text-link-deep"
              />
              <span>Show Offset Note</span>
            </label>
            <label className="inline-flex items-center gap-2 text-link-text-strong">
              <input
                type="checkbox"
                checked={form.isEligibleForRenewal}
                onChange={(e) => setForm((f) => ({ ...f, isEligibleForRenewal: e.target.checked }))}
                className="rounded border-link-border-strong text-link-deep"
              />
              <span>Eligible for Renewal</span>
            </label>
            <label className="inline-flex items-center gap-2 text-link-text-strong">
              <input
                type="checkbox"
                checked={form.hasNoLoanableAmountLimit}
                onChange={(e) => setForm((f) => ({ ...f, hasNoLoanableAmountLimit: e.target.checked }))}
                className="rounded border-link-border-strong text-link-deep"
              />
              <span>No Loanable Amount Limit</span>
            </label>
          </div>

          <div>
            <label className={labelClass}>Loanable Amount Tooltip / Guidance Message (optional)</label>
            <input
              type="text"
              value={form.loanableAmountMessage}
              onChange={(e) => setForm((f) => ({ ...f, loanableAmountMessage: e.target.value }))}
              placeholder="e.g. Maximum: ₱250,000 for VSATM (net-pay-based suggestion with ₱500 allowance)"
              className={inputClass}
            />
          </div>

          <div>
            <label className={labelClass}>Policy Notes</label>
            <textarea
              rows={2}
              value={form.notes}
              onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              className={inputClass}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-link-border-subtle">
            <button type="button" onClick={() => setModalOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || liveApdsWarnings.length > 0}
              className={primaryBtnClass}
            >
              <Save className="w-4 h-4" />
              <span>{busy ? 'Saving...' : 'Save Product'}</span>
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
