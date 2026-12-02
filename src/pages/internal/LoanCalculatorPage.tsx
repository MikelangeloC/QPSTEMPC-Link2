import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Calculator,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Download,
  Eye,
  FileSpreadsheet,
  FileText,
  History,
  Lock,
  Maximize2,
  MessageSquare,
  Paperclip,
  Plus,
  Printer,
  RotateCcw,
  Save,
  Search,
  Send,
  Settings2,
  ShieldCheck,
  Sparkles,
  Trash2,
  User,
  X,
  XCircle,
} from 'lucide-react';
import { LoanProductAdminTab } from '../../components/loans/LoanProductAdminTab.tsx';
import {
  EmptyState,
  ErrorBanner,
  formatDateTime,
  inputClass,
  labelClass,
  LoadingRows,
  Modal,
  PageHeader,
  Panel,
  primaryBtnClass,
  secondaryBtnClass,
} from '../../components/ui/Primitives.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { useFeedback } from '../../context/FeedbackContext.tsx';
import { ApiError, apiDownloadBlob, apiGet, apiPost } from '../../lib/api.ts';
import {
  downloadAssessmentPdf,
  downloadScheduleCsv,
} from '../../lib/loanAssessmentExports.ts';
import {
  calculateLoanAssessment,
  computeAgeFromDob,
  computeExistingLoanItemSubtotal,
  computeExistingLoanItemsTotal,
  createDefaultLoanProductConfiguration,
  DEPED_APDS_CEILINGS,
  formatAssessmentForChat,
  formatPhp,
  generateRepaymentSchedule,
  generateTermComparison,
  getDepEdApdsRateCeiling,
  getProductRateForTerm,
  getTodayIsoDate,
  selectDefaultTermForProduct,
  type BorrowerCategory,
  type CustomDeductionItem,
  type ExistingLoanPayoffItem,
  type LoanCalculationInputs,
  type LoanProductConfiguration,
} from '../../lib/loanCalculatorEngine.ts';

interface MemberLookupResult {
  id: number;
  member_code: string;
  full_name: string;
  membership_number: string;
  date_of_birth: string;
  branch_or_office: string;
  occupation_or_agency: string;
  account_status: string;
  conversations: Array<{
    id: number;
    conversation_code: string;
    subject: string;
    status: string;
    last_activity_at: string;
  }>;
}

interface SavedAssessmentRow {
  id: number;
  assessment_code: string;
  member_id: number | null;
  conversation_id: number | null;
  posted_to_conversation_id: number | null;
  posted_message_id?: number | null;
  member_decision?: 'pending' | 'approved' | 'declined';
  member_decision_at?: string | null;
  member_decision_note?: string;
  member_name: string;
  borrower_category: BorrowerCategory;
  product_id: string;
  product_name: string;
  config_version: number;
  calculation_method: string;
  gross_amount: number;
  term_months: number;
  annual_rate_percent: number;
  net_proceeds: number;
  monthly_payment: number;
  decision_status: 'eligible' | 'review_required' | 'ineligible';
  created_by_name: string | null;
  created_at: string;
}

interface LoanCalculatorPageProps {
  onNavigate: (path: string) => void;
}

interface LinkedThreadAttachment {
  id: number;
  original_filename: string;
  mime_type: string;
  file_size: number;
  uploader_type: string;
  created_at: string;
}

interface LinkedThreadContext {
  conversationId: number;
  conversationCode: string;
  subject: string;
  categoryName: string;
  subcategoryName: string;
  employeeNumber: string;
  intakeData: Record<string, string>;
  attachments: LinkedThreadAttachment[];
}

export function LoanCalculatorPage({ onNavigate }: LoanCalculatorPageProps) {
  const { user, hasPermission } = useAuth();
  const feedback = useFeedback();

  const canAdmin = hasPermission('loan_calculator.admin');
  const canReplyComms = hasPermission('portal.inbox.reply');
  const canReadComms = hasPermission('portal.inbox.read');

  const [activeTab, setActiveTab] = useState<'calculator' | 'history' | 'admin'>('calculator');
  const [liveConfig, setLiveConfig] = useState<LoanProductConfiguration>(() =>
    createDefaultLoanProductConfiguration()
  );
  const [restoredSnapshot, setRestoredSnapshot] = useState<{
    assessmentCode: string;
    config: LoanProductConfiguration;
  } | null>(null);
  const [usageCounts, setUsageCounts] = useState<Record<string, number>>({});
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [error, setError] = useState('');

  // Effective config used for all computations (either restored snapshot or live active config)
  const activeConfig = restoredSnapshot?.config ?? liveConfig;

  // Member lookup & Member Comms context
  const [linkedMember, setLinkedMember] = useState<MemberLookupResult | null>(null);
  const [linkedConversationId, setLinkedConversationId] = useState<number | null>(() => {
    const convParam = new URLSearchParams(window.location.search).get('convId');
    return convParam && Number.isFinite(Number(convParam)) ? Number(convParam) : null;
  });
  const [memberSearchQuery, setMemberSearchQuery] = useState('');
  const [memberSearchResults, setMemberSearchResults] = useState<MemberLookupResult[]>([]);
  const [memberDropdownOpen, setMemberDropdownOpen] = useState(false);

  // Side-by-side Payslip & Request Context viewer (when launched from Member Comms)
  const [threadContext, setThreadContext] = useState<LinkedThreadContext | null>(null);
  const [loadingThreadContext, setLoadingThreadContext] = useState(false);
  const [showPayslipPanel, setShowPayslipPanel] = useState(false);
  const [selectedAttId, setSelectedAttId] = useState<number | null>(null);
  const [payslipPreview, setPayslipPreview] = useState<{
    attId: number;
    url: string;
    mimeType: string;
    filename: string;
  } | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [payslipZoomOpen, setPayslipZoomOpen] = useState(false);
  const payslipUrlRef = useRef<string | null>(null);

  // Calculator inputs
  const [inputs, setInputs] = useState<LoanCalculationInputs>(() => {
    const defCfg = createDefaultLoanProductConfiguration();
    const firstProd = defCfg.products[0];
    return {
      memberId: null,
      memberCode: '',
      memberName: '',
      membershipNumber: '',
      branchOrOffice: '',
      borrowerAge: 35,
      borrowerCategory: 'Member',
      productId: firstProd.productId,
      grossAmount: 100000,
      termMonths: 60,
      annualInterestRatePercent: getProductRateForTerm(firstProd, 60),
      monthlyNetPay: 18000,
      monthlyBasicPay: 0,
      existingShareCapital: 25000,
      outstandingLoanBalance: 0,
      outstandingLoanItems: [],
      deductionOverrides: {},
      customDeductions: [],
      startDate: getTodayIsoDate(),
    };
  });

  // Inline custom deduction form state
  const [addingCustomDeduction, setAddingCustomDeduction] = useState(false);
  const [newDeductionLabel, setNewDeductionLabel] = useState('');
  const [newDeductionCategory, setNewDeductionCategory] = useState<'release' | 'outstanding'>('release');
  const [newDeductionAmount, setNewDeductionAmount] = useState('');

  // Lazy collapsible panels (collapsed & uncomputed until expanded!)
  const [alternativesExpanded, setAlternativesExpanded] = useState(false);
  const [comparisonExpanded, setComparisonExpanded] = useState(false);
  const [scheduleExpanded, setScheduleExpanded] = useState(false);

  // Save / History / Modals state
  const [saving, setSaving] = useState(false);
  const [lastSaved, setLastSaved] = useState<{ id: number; code: string } | null>(null);
  const [historyRows, setHistoryRows] = useState<SavedAssessmentRow[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historySearch, setHistorySearch] = useState('');
  const [historyProductFilter, setHistoryProductFilter] = useState('');

  // Print preview & Send to Member Comms modals
  const [printOpen, setPrintOpen] = useState(false);
  const [chatModalOpen, setChatModalOpen] = useState(false);
  const [chatTargetConvId, setChatTargetConvId] = useState<number | ''>('');
  const [chatVisibility, setChatVisibility] = useState<'public' | 'internal_note'>('public');
  const [chatMessageDraft, setChatMessageDraft] = useState('');
  const [chatAssessmentId, setChatAssessmentId] = useState<number | null>(null);
  const [postingChat, setPostingChat] = useState(false);

  // Load live configuration on mount
  const loadConfig = useCallback(async () => {
    setLoadingConfig(true);
    setError('');
    try {
      const res = await apiGet<{
        config: LoanProductConfiguration;
        usageCounts: Record<string, number>;
      }>('/api/loans/config');
      setLiveConfig(res.config);
      setUsageCounts(res.usageCounts || {});
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load loan product configuration.');
    } finally {
      setLoadingConfig(false);
    }
  }, []);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  // Prefill from ?memberId=...&convId=... when quick-launched from Member Comms
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const memberIdParam = params.get('memberId');
    const convIdParam = params.get('convId');
    if (convIdParam && Number.isFinite(Number(convIdParam))) {
      setLinkedConversationId(Number(convIdParam));
    }
    if (memberIdParam && Number.isFinite(Number(memberIdParam))) {
      apiGet<{ members: MemberLookupResult[] }>(`/api/loans/members/search?memberId=${encodeURIComponent(memberIdParam)}`)
        .then((res) => {
          const m = res.members[0];
          if (!m) return;
          setLinkedMember(m);
          const computedAge = computeAgeFromDob(m.date_of_birth);
          setInputs((prev) => ({
            ...prev,
            memberId: m.id,
            memberCode: m.member_code,
            memberName: m.full_name,
            membershipNumber: m.membership_number || '',
            branchOrOffice: m.branch_or_office || '',
            borrowerAge: computedAge ?? prev.borrowerAge,
          }));
          if (!convIdParam && m.conversations.length > 0) {
            setLinkedConversationId(m.conversations[0].id);
          }
        })
        .catch(() => {});
    }
  }, []);

  // Load linked Member Comms thread intake details & uploaded payslips
  useEffect(() => {
    let cancelled = false;
    if (!linkedConversationId || !canReadComms) {
      setThreadContext(null);
      setShowPayslipPanel(false);
      setSelectedAttId(null);
      if (payslipUrlRef.current) {
        URL.revokeObjectURL(payslipUrlRef.current);
        payslipUrlRef.current = null;
      }
      setPayslipPreview(null);
      return;
    }

    setLoadingThreadContext(true);
    apiGet<{
      conversation: {
        id: number;
        conversation_code: string;
        subject: string;
        category_name?: string;
        subcategory_name?: string;
        employee_number?: string;
        intake_data_json?: string | null;
      };
      attachments: LinkedThreadAttachment[];
    }>(`/api/internal/member-comms/conversations/${linkedConversationId}`)
      .then((res) => {
        if (cancelled) return;
        let intakeData: Record<string, string> = {};
        if (res.conversation.intake_data_json) {
          try {
            const parsed = JSON.parse(res.conversation.intake_data_json) as Record<string, unknown>;
            for (const [k, v] of Object.entries(parsed)) {
              if (typeof v === 'string' && v.trim()) {
                intakeData[k] = v.trim();
              }
            }
          } catch {
            intakeData = {};
          }
        }
        // Sort member-uploaded files (e.g. Latest Payslip) first
        const sortedAtts = [...(res.attachments || [])].sort((a, b) => {
          const aMember = a.uploader_type === 'member' ? 0 : 1;
          const bMember = b.uploader_type === 'member' ? 0 : 1;
          if (aMember !== bMember) return aMember - bMember;
          return a.id - b.id;
        });
        const ctx: LinkedThreadContext = {
          conversationId: res.conversation.id,
          conversationCode: res.conversation.conversation_code,
          subject: res.conversation.subject,
          categoryName: res.conversation.category_name || '',
          subcategoryName: res.conversation.subcategory_name || '',
          employeeNumber: res.conversation.employee_number || intakeData.employeeNumber || '',
          intakeData,
          attachments: sortedAtts,
        };
        setThreadContext(ctx);
        const firstPreviewable =
          sortedAtts.find((a) => a.mime_type.startsWith('image/') || a.mime_type === 'application/pdf') ??
          sortedAtts[0] ??
          null;
        setSelectedAttId(firstPreviewable ? firstPreviewable.id : null);
        if (sortedAtts.length > 0 || Object.keys(intakeData).length > 0) {
          setShowPayslipPanel(true);
        }
      })
      .catch(() => {
        if (!cancelled) setThreadContext(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingThreadContext(false);
      });

    return () => {
      cancelled = true;
    };
  }, [linkedConversationId, canReadComms]);

  // Authenticated blob loader for selected payslip / attachment preview
  useEffect(() => {
    let cancelled = false;
    if (!showPayslipPanel || !selectedAttId) {
      return;
    }
    if (payslipPreview?.attId === selectedAttId) {
      return;
    }

    setLoadingPreview(true);
    apiDownloadBlob(`/api/internal/member-comms/attachments/${selectedAttId}`)
      .then(({ blob, filename, mimeType }) => {
        if (cancelled) return;
        const url = URL.createObjectURL(blob);
        if (payslipUrlRef.current) {
          URL.revokeObjectURL(payslipUrlRef.current);
        }
        payslipUrlRef.current = url;
        setPayslipPreview({ attId: selectedAttId, url, mimeType, filename });
      })
      .catch(() => {
        if (!cancelled) setPayslipPreview(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingPreview(false);
      });

    return () => {
      cancelled = true;
    };
  }, [showPayslipPanel, selectedAttId, payslipPreview?.attId]);

  useEffect(() => {
    return () => {
      if (payslipUrlRef.current) {
        URL.revokeObjectURL(payslipUrlRef.current);
        payslipUrlRef.current = null;
      }
    };
  }, []);

  // Debounced member lookup search
  useEffect(() => {
    if (!memberDropdownOpen) return;
    const timer = setTimeout(() => {
      apiGet<{ members: MemberLookupResult[] }>(
        `/api/loans/members/search?q=${encodeURIComponent(memberSearchQuery.trim())}`
      )
        .then((res) => setMemberSearchResults(res.members))
        .catch(() => {});
    }, 180);
    return () => clearTimeout(timer);
  }, [memberSearchQuery, memberDropdownOpen]);

  // Load saved history when switching to History tab or filtering
  const loadHistory = useCallback(async () => {
    setLoadingHistory(true);
    try {
      const qs = new URLSearchParams();
      if (historySearch.trim()) qs.set('q', historySearch.trim());
      if (historyProductFilter) qs.set('productId', historyProductFilter);
      const res = await apiGet<{ assessments: SavedAssessmentRow[] }>(
        `/api/loans/assessments?${qs.toString()}`
      );
      setHistoryRows(res.assessments);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load assessment history.');
    } finally {
      setLoadingHistory(false);
    }
  }, [historySearch, historyProductFilter]);

  useEffect(() => {
    if (activeTab === 'history') {
      void loadHistory();
    }
  }, [activeTab, loadHistory]);

  // Available products in calculator dropdown (active products, plus current product if restored snapshot)
  const selectableProducts = useMemo(() => {
    return activeConfig.products.filter(
      (p) => p.status === 'active' || p.productId === inputs.productId
    );
  }, [activeConfig.products, inputs.productId]);

  const currentProduct = useMemo(() => {
    return (
      activeConfig.products.find((p) => p.productId === inputs.productId) ??
      selectableProducts[0] ??
      activeConfig.products[0]
    );
  }, [activeConfig.products, inputs.productId, selectableProducts]);

  // Live assessment calculation (instant, pure)
  const assessment = useMemo(() => {
    return calculateLoanAssessment(inputs, activeConfig);
  }, [inputs, activeConfig]);

  // Keep selected term & rate synchronized when product, age, category, or amount threshold changes
  const handleProductChange = (nextProductId: string) => {
    const nextProd = activeConfig.products.find((p) => p.productId === nextProductId);
    if (!nextProd) return;
    const nextGross =
      nextProd.grossAmountRule === 'Fixed' && nextProd.fixedGrossAmount
        ? nextProd.fixedGrossAmount
        : inputs.grossAmount;
    const nextTerm = selectDefaultTermForProduct(
      nextProd,
      inputs.borrowerAge,
      inputs.borrowerCategory,
      nextGross
    );
    const nextRate = getProductRateForTerm(
      nextProd,
      nextTerm || 12,
      nextGross,
      inputs.existingShareCapital
    );
    setLastSaved(null);
    setInputs((prev) => ({
      ...prev,
      productId: nextProd.productId,
      grossAmount: nextGross,
      termMonths: nextTerm,
      annualInterestRatePercent: nextRate,
      deductionOverrides: {},
      carUnitPrice: nextProd.showCarInputs ? prev.carUnitPrice || 800000 : undefined,
      carDownPaymentPercent: nextProd.showCarInputs
        ? nextProd.carDownPaymentPercent ?? 20
        : undefined,
      extraBonusBaseAmount:
        nextProd.grossAmountRule === 'BonusPlusCashGift' ? prev.extraBonusBaseAmount || 50000 : undefined,
      cashGiftComponentAmount:
        nextProd.grossAmountRule === 'BonusPlusCashGift' ? prev.cashGiftComponentAmount ?? 5000 : undefined,
      customEndDate: nextProd.advanceInterestRule === 'DateBased' ? nextProd.endDate || '' : '',
    }));
  };

  // Existing loan balance (renewal payoff) helpers
  const existingLoanItems = inputs.outstandingLoanItems ?? [];
  const updateExistingLoanItems = (updater: (prev: ExistingLoanPayoffItem[]) => ExistingLoanPayoffItem[]) => {
    setLastSaved(null);
    setInputs((prev) => {
      const nextItems = updater(prev.outstandingLoanItems ?? []);
      return {
        ...prev,
        outstandingLoanItems: nextItems,
        outstandingLoanBalance: computeExistingLoanItemsTotal(nextItems),
      };
    });
  };

  const handleAddExistingLoanItem = () => {
    const defaultProd = selectableProducts[0] ?? activeConfig.products[0];
    const newItem: ExistingLoanPayoffItem = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      productId: defaultProd?.productId || 'OTHER',
      loanTypeName: defaultProd?.name || 'Other Loan',
      principal: 0,
      interest: 0,
      penalty: 0,
      other: 0,
    };
    updateExistingLoanItems((prev) => [...prev, newItem]);
  };

  const handleUpdateExistingLoanItem = (
    id: string,
    patch: Partial<ExistingLoanPayoffItem>
  ) => {
    updateExistingLoanItems((prev) =>
      prev.map((item) => (item.id === id ? { ...item, ...patch } : item))
    );
  };

  const handleRemoveExistingLoanItem = (id: string) => {
    updateExistingLoanItems((prev) => prev.filter((item) => item.id !== id));
    setInputs((prev) => {
      if (!prev.deductionOverrides) return prev;
      const nextOverrides = { ...prev.deductionOverrides };
      delete nextOverrides[`outstanding_item_${id}`];
      return { ...prev, deductionOverrides: nextOverrides };
    });
  };

  // Editable deduction helpers
  const handleDeductionAmountChange = (key: string, value: number, isCustom?: boolean) => {
    const safeVal = Math.max(0, Number.isFinite(value) ? value : 0);
    setLastSaved(null);
    if (isCustom && key.startsWith('custom_')) {
      const customId = key.slice('custom_'.length);
      setInputs((prev) => ({
        ...prev,
        customDeductions: (prev.customDeductions ?? []).map((c) =>
          c.id === customId ? { ...c, amount: safeVal } : c
        ),
      }));
      return;
    }
    setInputs((prev) => ({
      ...prev,
      deductionOverrides: {
        ...(prev.deductionOverrides ?? {}),
        [key]: safeVal,
      },
    }));
  };

  const handleResetSingleDeduction = (key: string) => {
    setLastSaved(null);
    setInputs((prev) => {
      const next = { ...(prev.deductionOverrides ?? {}) };
      delete next[key];
      return { ...prev, deductionOverrides: next };
    });
  };

  const handleRemoveCustomDeduction = (key: string) => {
    const customId = key.startsWith('custom_') ? key.slice('custom_'.length) : key;
    setLastSaved(null);
    setInputs((prev) => ({
      ...prev,
      customDeductions: (prev.customDeductions ?? []).filter((c) => c.id !== customId),
    }));
  };

  const handleAddCustomDeduction = () => {
    const label = newDeductionLabel.trim();
    const amount = Math.max(0, Number(newDeductionAmount) || 0);
    if (!label) return;
    const item: CustomDeductionItem = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      label,
      category: newDeductionCategory,
      amount,
    };
    setLastSaved(null);
    setInputs((prev) => ({
      ...prev,
      customDeductions: [...(prev.customDeductions ?? []), item],
    }));
    setNewDeductionLabel('');
    setNewDeductionAmount('');
    setAddingCustomDeduction(false);
  };

  const hasCustomOrOverriddenDeductions =
    Object.keys(inputs.deductionOverrides ?? {}).length > 0 ||
    (inputs.customDeductions?.length ?? 0) > 0;

  const handleResetAllDeductions = () => {
    setLastSaved(null);
    setInputs((prev) => ({
      ...prev,
      deductionOverrides: {},
      customDeductions: [],
    }));
  };

  const handleTermChange = (nextTerm: number) => {
    setLastSaved(null);
    setInputs((prev) => ({
      ...prev,
      termMonths: nextTerm,
      annualInterestRatePercent: currentProduct.isApds
        ? getProductRateForTerm(currentProduct, nextTerm)
        : prev.annualInterestRatePercent,
    }));
  };

  const handleAgeOrCategoryOrGrossChange = (
    patch: Partial<Pick<LoanCalculationInputs, 'borrowerAge' | 'borrowerCategory' | 'grossAmount'>>
  ) => {
    setLastSaved(null);
    setInputs((prev) => {
      const merged = { ...prev, ...patch };
      const nextTerm = selectDefaultTermForProduct(
        currentProduct,
        merged.borrowerAge,
        merged.borrowerCategory,
        merged.grossAmount,
        merged.termMonths
      );
      const nextRate =
        nextTerm !== prev.termMonths && currentProduct.isApds
          ? getProductRateForTerm(currentProduct, nextTerm || 12)
          : merged.annualInterestRatePercent;
      return {
        ...merged,
        termMonths: nextTerm,
        annualInterestRatePercent: nextRate,
      };
    });
  };

  // Lazy-computed Term Comparison (computed ONLY when expanded or Print/PDF requested)
  const termComparison = useMemo(() => {
    if (!comparisonExpanded && !printOpen) return [];
    return generateTermComparison(
      {
        ...inputs,
        termMonths: assessment.effectiveTermMonths,
        annualInterestRatePercent: assessment.effectiveAnnualRatePercent,
      },
      activeConfig
    );
  }, [comparisonExpanded, printOpen, inputs, assessment, activeConfig]);

  // Lazy-computed Repayment Schedule (computed ONLY when expanded)
  const repaymentSchedule = useMemo(() => {
    if (!scheduleExpanded) return [];
    return generateRepaymentSchedule(inputs, currentProduct, assessment);
  }, [scheduleExpanded, inputs, currentProduct, assessment]);

  const handleSelectMember = (m: MemberLookupResult) => {
    setLinkedMember(m);
    setMemberDropdownOpen(false);
    setMemberSearchQuery('');
    const computedAge = computeAgeFromDob(m.date_of_birth);
    setLastSaved(null);
    setInputs((prev) => {
      const nextAge = computedAge ?? prev.borrowerAge;
      const nextTerm = selectDefaultTermForProduct(
        currentProduct,
        nextAge,
        prev.borrowerCategory,
        prev.grossAmount,
        prev.termMonths
      );
      return {
        ...prev,
        memberId: m.id,
        memberCode: m.member_code,
        memberName: m.full_name,
        membershipNumber: m.membership_number || '',
        branchOrOffice: m.branch_or_office || '',
        borrowerAge: nextAge,
        termMonths: nextTerm,
      };
    });
    if (m.conversations.length > 0) {
      setLinkedConversationId(m.conversations[0].id);
    } else {
      setLinkedConversationId(null);
    }
  };

  const handleSaveAssessment = async (): Promise<{ id: number; code: string; chatSummary: string } | null> => {
    if (!inputs.memberName.trim()) {
      setError('Enter or select a member/borrower name before saving the assessment.');
      return null;
    }
    setError('');
    setSaving(true);
    try {
      const res = await apiPost<{
        id: number;
        assessment_code: string;
        chatSummary: string;
      }>('/api/loans/assessments', {
        ...inputs,
        memberId: linkedMember?.id ?? inputs.memberId ?? null,
        conversationId: linkedConversationId ?? null,
        termMonths: assessment.effectiveTermMonths,
        annualInterestRatePercent: assessment.effectiveAnnualRatePercent,
      });
      setLastSaved({ id: res.id, code: res.assessment_code });
      feedback.success(`Saved assessment ${res.assessment_code} with configuration snapshot.`);
      return { id: res.id, code: res.assessment_code, chatSummary: res.chatSummary };
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save assessment.');
      return null;
    } finally {
      setSaving(false);
    }
  };

  const handleOpenSendToChat = async () => {
    if (!canReplyComms) {
      setError('Your account does not have permission to post replies in Member Communications.');
      return;
    }
    if (!inputs.memberName.trim()) {
      setError('Select or enter a member name before sending an assessment summary.');
      return;
    }
    // Ensure assessment is persisted first so it gets an official LA-YYYY-NNNN code & snapshot
    let saved = lastSaved;
    let draft = formatAssessmentForChat(assessment, inputs, lastSaved?.code);
    if (!saved) {
      const created = await handleSaveAssessment();
      if (!created) return;
      saved = { id: created.id, code: created.code };
      draft = created.chatSummary;
    }

    setChatAssessmentId(saved.id);
    setChatMessageDraft(draft);
    setChatVisibility('public');
    setChatTargetConvId(
      linkedConversationId ??
        (linkedMember?.conversations[0]?.id ?? '')
    );
    setChatModalOpen(true);
  };

  const handlePostToChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!chatAssessmentId || !chatTargetConvId) {
      setError('Select a target Member Comms conversation first.');
      return;
    }
    setPostingChat(true);
    setError('');
    try {
      const res = await apiPost<{
        ok: boolean;
        conversationId: number;
        conversationCode: string;
        assessmentCode: string;
      }>(`/api/loans/assessments/${chatAssessmentId}/post-to-chat`, {
        conversationId: Number(chatTargetConvId),
        visibility: chatVisibility,
        messageBody: chatMessageDraft,
      });
      setChatModalOpen(false);
      feedback.success(
        `Posted ${res.assessmentCode} summary to ${res.conversationCode} (${chatVisibility === 'public' ? 'Member Reply' : 'Internal Note'}).`
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to post assessment summary to chat.');
    } finally {
      setPostingChat(false);
    }
  };

  const handleRestoreAssessment = async (row: SavedAssessmentRow) => {
    setError('');
    try {
      const res = await apiGet<{
        assessment: {
          id: number;
          assessment_code: string;
          member_id: number | null;
          conversation_id: number | null;
          inputs: LoanCalculationInputs;
          configSnapshot: LoanProductConfiguration;
        };
      }>(`/api/loans/assessments/${row.id}`);
      const snap = res.assessment.configSnapshot;
      if (snap && Array.isArray(snap.products) && snap.products.length > 0) {
        setRestoredSnapshot({
          assessmentCode: res.assessment.assessment_code,
          config: snap,
        });
      }
      setInputs({
        ...res.assessment.inputs,
        borrowerCategory: res.assessment.inputs.borrowerCategory || 'Member',
        outstandingLoanItems: res.assessment.inputs.outstandingLoanItems ?? [],
        deductionOverrides: res.assessment.inputs.deductionOverrides ?? {},
        customDeductions: res.assessment.inputs.customDeductions ?? [],
      });
      setLastSaved({ id: res.assessment.id, code: res.assessment.assessment_code });
      setLinkedConversationId(res.assessment.conversation_id ?? null);

      if (res.assessment.member_id) {
        apiGet<{ members: MemberLookupResult[] }>(
          `/api/loans/members/search?memberId=${res.assessment.member_id}`
        )
          .then((mRes) => setLinkedMember(mRes.members[0] ?? null))
          .catch(() => {});
      } else {
        setLinkedMember(null);
      }

      setActiveTab('calculator');
      feedback.notify(
        `Restored ${res.assessment.assessment_code} using captured Config v${snap?.version ?? row.config_version}.`,
        'info'
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to restore saved calculation.');
    }
  };

  const handleExportPdf = () => {
    const cmp = generateTermComparison(
      {
        ...inputs,
        termMonths: assessment.effectiveTermMonths,
        annualInterestRatePercent: assessment.effectiveAnnualRatePercent,
      },
      activeConfig
    );
    const sched = generateRepaymentSchedule(inputs, currentProduct, assessment);
    downloadAssessmentPdf({
      assessment,
      inputs,
      product: currentProduct,
      comparison: cmp,
      schedule: sched,
      assessorName: user?.fullName || 'QPSTEMPC Staff',
      assessmentCode: lastSaved?.code,
      configVersion: activeConfig.version,
    });
    feedback.success('Landscape PDF assessment exported.');
  };

  const handleExportCsv = () => {
    const sched = generateRepaymentSchedule(inputs, currentProduct, assessment);
    if (sched.length === 0) {
      feedback.notify(
        'This product uses Lump-Sum or No Amortization and has no scheduled monthly installments to export.',
        'info'
      );
      return;
    }
    downloadScheduleCsv(assessment, inputs, sched, lastSaved?.code);
    feedback.success('Repayment schedule CSV exported.');
  };

  const apdsRateCeiling = currentProduct.isApds
    ? getDepEdApdsRateCeiling(assessment.effectiveTermMonths || 12)
    : null;

  const decisionBadgeClasses =
    assessment.decisionStatus === 'eligible'
      ? 'bg-link-tint border-link-tint-border text-link-deep'
      : assessment.decisionStatus === 'ineligible'
        ? 'bg-link-danger-bg border-link-danger-border text-link-danger'
        : 'bg-link-warning-bg border-link-warning-border text-link-warning';

  return (
    <div className="space-y-4">
      <PageHeader
        title="Member Services Loan Calculator"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            {linkedConversationId && (
              <button
                type="button"
                onClick={() => onNavigate(`/member-comms?conv=${linkedConversationId}`)}
                className={secondaryBtnClass}
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Back to Member Comms</span>
              </button>
            )}
            {linkedConversationId && threadContext && activeTab === 'calculator' && (
              <button
                type="button"
                onClick={() => setShowPayslipPanel((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md border text-xs font-semibold transition-colors whitespace-nowrap ${
                  showPayslipPanel
                    ? 'bg-link-tint border-link-deep text-link-deep'
                    : 'bg-link-surface border-link-border-strong text-link-text-strong hover:bg-link-surface-hover'
                }`}
              >
                <Eye className="w-4 h-4" />
                <span>
                  {showPayslipPanel ? 'Hide' : 'Show'} Payslip &amp; Request
                  {threadContext.attachments.length > 0 ? ` (${threadContext.attachments.length})` : ''}
                </span>
              </button>
            )}
            <div className="inline-flex items-center gap-1 p-1 bg-link-canvas rounded-lg">
              <button
                type="button"
                onClick={() => setActiveTab('calculator')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                  activeTab === 'calculator'
                    ? 'bg-link-surface text-link-text-strong shadow-xs font-semibold'
                    : 'text-link-text hover:text-link-text-strong'
                }`}
              >
                <Calculator className="w-3.5 h-3.5 text-link-deep" />
                <span>Calculator</span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('history')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                  activeTab === 'history'
                    ? 'bg-link-surface text-link-text-strong shadow-xs font-semibold'
                    : 'text-link-text hover:text-link-text-strong'
                }`}
              >
                <History className="w-3.5 h-3.5 text-link-deep" />
                <span>Saved History</span>
              </button>
              {canAdmin && (
                <button
                  type="button"
                  onClick={() => setActiveTab('admin')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                    activeTab === 'admin'
                      ? 'bg-link-surface text-link-text-strong shadow-xs font-semibold'
                      : 'text-link-text hover:text-link-text-strong'
                  }`}
                >
                  <Settings2 className="w-3.5 h-3.5 text-link-deep" />
                  <span>Product Admin</span>
                </button>
              )}
            </div>
          </div>
        }
      />

      {error && <ErrorBanner message={error} onRetry={loadConfig} />}

      {/* Snapshot Restored Notice */}
      {restoredSnapshot && activeTab === 'calculator' && (
        <div className="bg-link-warning-bg border border-link-warning-border rounded-lg px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-link-warning">
          <span>
            Viewing restored calculation <strong className="font-mono">{restoredSnapshot.assessmentCode}</strong> using its captured{' '}
            <strong>Config v{restoredSnapshot.config.version}</strong> snapshot (later rate changes do not affect this calculation).
          </span>
          <button
            type="button"
            onClick={() => {
              setRestoredSnapshot(null);
              feedback.notify(`Switched back to live Config v${liveConfig.version}.`, 'info');
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-link-surface border border-link-warning-border font-semibold text-link-warning hover:bg-link-warning-bg"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Return to Live Config (v{liveConfig.version})</span>
          </button>
        </div>
      )}

      {loadingConfig ? (
        <Panel>
          <LoadingRows rows={6} />
        </Panel>
      ) : activeTab === 'admin' && canAdmin ? (
        <LoanProductAdminTab
          config={liveConfig}
          usageCounts={usageCounts}
          onConfigUpdated={(nextCfg, nextUsage) => {
            setLiveConfig(nextCfg);
            setUsageCounts(nextUsage);
          }}
        />
      ) : activeTab === 'history' ? (
        <Panel
          title="Saved Loan Assessment History"
          subtitle="Each saved record preserves a complete configuration snapshot so historical calculations remain reproducible."
          action={
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-link-text-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={historySearch}
                  onChange={(e) => setHistorySearch(e.target.value)}
                  placeholder="Search code, member, product..."
                  className="pl-8 pr-3 py-1.5 text-xs bg-link-surface border border-link-border-strong rounded-md text-link-text-strong w-52"
                />
              </div>
              <select
                value={historyProductFilter}
                onChange={(e) => setHistoryProductFilter(e.target.value)}
                aria-label="Filter history by loan product"
                className="px-2.5 py-1.5 text-xs bg-link-surface border border-link-border-strong rounded-md text-link-text-strong"
              >
                <option value="">All Products</option>
                {liveConfig.products.map((p) => (
                  <option key={p.productId} value={p.productId}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>
          }
        >
          {loadingHistory ? (
            <LoadingRows rows={5} />
          ) : historyRows.length === 0 ? (
            <EmptyState
              title="No saved loan assessments yet"
              description="Run a member assessment on the Calculator tab and click Save Assessment to retain an immutable snapshot."
              action={
                <button
                  type="button"
                  onClick={() => setActiveTab('calculator')}
                  className={primaryBtnClass}
                >
                  Open Calculator
                </button>
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead>
                  <tr className="border-b border-link-border-subtle text-link-text-muted">
                    <th className="py-2 pr-3 font-medium">Code</th>
                    <th className="py-2 px-2 font-medium">Member / Category</th>
                    <th className="py-2 px-2 font-medium">Product (Snapshot)</th>
                    <th className="py-2 px-2 font-medium text-right">Gross Loan</th>
                    <th className="py-2 px-2 font-medium text-right">Net Proceeds</th>
                    <th className="py-2 px-2 font-medium text-right">Monthly</th>
                    <th className="py-2 px-2 font-medium">Decision</th>
                    <th className="py-2 px-2 font-medium">Assessed By</th>
                    <th className="py-2 pl-2 font-medium text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-link-border-subtle">
                  {historyRows.map((row) => (
                    <tr key={row.id} className="hover:bg-link-surface-hover">
                      <td className="py-2.5 pr-3 font-mono font-semibold text-link-deep whitespace-nowrap">
                        {row.assessment_code}
                      </td>
                      <td className="py-2.5 px-2">
                        <div className="font-medium text-link-text-strong">{row.member_name}</div>
                        <div className="text-[11px] text-link-text-muted">{row.borrower_category}</div>
                      </td>
                      <td className="py-2.5 px-2">
                        <div className="font-medium text-link-text-strong">{row.product_name}</div>
                        <div className="text-[11px] font-mono text-link-text-muted">
                          {row.term_months}m @ {row.annual_rate_percent.toFixed(2)}% · Config v{row.config_version}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-link-text-strong">
                        {formatPhp(row.gross_amount)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold text-link-deep">
                        {formatPhp(row.net_proceeds)}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono tabular-nums text-link-text-strong">
                        {row.monthly_payment > 0 ? formatPhp(row.monthly_payment) : '—'}
                      </td>
                      <td className="py-2.5 px-2">
                        <div className="flex flex-col gap-1 items-start">
                          <span
                            className={`inline-flex items-center px-2 py-0.5 rounded text-[11px] font-medium border ${
                              row.decision_status === 'eligible'
                                ? 'bg-link-tint border-link-tint-border text-link-deep'
                                : row.decision_status === 'ineligible'
                                  ? 'bg-link-danger-bg border-link-danger-border text-link-danger'
                                  : 'bg-link-warning-bg border-link-warning-border text-link-warning'
                            }`}
                          >
                            {row.decision_status === 'eligible'
                              ? 'Eligible'
                              : row.decision_status === 'ineligible'
                                ? 'Ineligible'
                                : 'Review'}
                          </span>
                          {row.posted_message_id && (
                            <span
                              className={`inline-flex items-center px-1.5 py-0.5 rounded text-[10px] font-semibold border ${
                                row.member_decision === 'approved'
                                  ? 'bg-link-tint border-link-tint-border text-link-deep'
                                  : row.member_decision === 'declined'
                                    ? 'bg-link-danger-bg border-link-danger-border text-link-danger'
                                    : 'bg-link-canvas border-link-border-strong text-link-text-muted'
                              }`}
                            >
                              Member:{' '}
                              {row.member_decision === 'approved'
                                ? 'Approved'
                                : row.member_decision === 'declined'
                                  ? 'Denied'
                                  : 'Pending'}
                            </span>
                          )}
                        </div>
                      </td>
                      <td className="py-2.5 px-2 text-link-text-muted">
                        <div>{row.created_by_name || 'Staff'}</div>
                        <div className="text-[10px]">{formatDateTime(row.created_at)}</div>
                      </td>
                      <td className="py-2.5 pl-2 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => void handleRestoreAssessment(row)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-link-tint-border bg-link-tint text-link-deep font-semibold hover:bg-link-tint"
                        >
                          <RotateCcw className="w-3 h-3" />
                          <span>Restore</span>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      ) : (
        /* Main Calculator Workspace (+ optional Sticky Side-by-Side Payslip & Request Viewer) */
        <div
          className={
            showPayslipPanel && threadContext
              ? 'grid grid-cols-1 xl:grid-cols-12 gap-4 items-start'
              : ''
          }
        >
          {showPayslipPanel && threadContext && (
            <aside className="xl:col-span-4 xl:sticky xl:top-4 space-y-3">
              <div className="bg-link-surface border border-link-tint-border rounded-xl shadow-xs overflow-hidden">
                <div className="px-4 py-3 bg-[#F6FBF4] border-b border-[#DCEFD4] flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-link-deep">
                      <Paperclip className="w-3.5 h-3.5 shrink-0" />
                      <span>Linked Request &amp; Payslip</span>
                    </div>
                    <p className="text-xs font-semibold text-link-text-strong truncate mt-0.5">
                      {threadContext.conversationCode} · {threadContext.subject}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowPayslipPanel(false)}
                    title="Hide Payslip Panel"
                    className="p-1 rounded text-link-text-muted hover:text-link-text-strong hover:bg-link-surface"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Member Intake Summary + One-Click Apply */}
                {(threadContext.employeeNumber || Object.keys(threadContext.intakeData).length > 0) && (
                  <div className="px-4 py-3 border-b border-link-border-subtle space-y-2 text-xs">
                    <div className="flex flex-wrap gap-1.5">
                      {threadContext.employeeNumber && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-link-canvas border border-[#E0E0E0] text-link-text-strong font-mono text-[11px]">
                          Emp #: {threadContext.employeeNumber}
                        </span>
                      )}
                      {(threadContext.intakeData.preferredLoanType ||
                        threadContext.intakeData.existingLoanType ||
                        threadContext.intakeData.loanType) && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-link-tint border border-link-tint-border text-link-deep font-medium text-[11px]">
                          Product:{' '}
                          {threadContext.intakeData.preferredLoanType ||
                            threadContext.intakeData.existingLoanType ||
                            threadContext.intakeData.loanType}
                        </span>
                      )}
                      {threadContext.intakeData.desiredAmount && (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-link-info-bg border border-link-info-border text-link-info font-medium text-[11px]">
                          Target: {threadContext.intakeData.desiredAmount}
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(() => {
                        const rawTarget = threadContext.intakeData.desiredAmount || '';
                        const numeric = Number(rawTarget.replace(/[^0-9.]/g, ''));
                        if (!Number.isFinite(numeric) || numeric <= 0) return null;
                        return (
                          <button
                            type="button"
                            onClick={() => {
                              setLastSaved(null);
                              setInputs((prev) => ({ ...prev, grossAmount: numeric }));
                              feedback.notify(`Applied target amount ${formatPhp(numeric)}.`, 'info');
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-link-info-border bg-link-info-bg text-[11px] font-semibold text-link-info hover:bg-[#DBEAFE]"
                          >
                            Apply Target ({formatPhp(numeric)})
                          </button>
                        );
                      })()}
                      {(() => {
                        const pref = (
                          threadContext.intakeData.preferredLoanType ||
                          threadContext.intakeData.existingLoanType ||
                          threadContext.intakeData.loanType ||
                          ''
                        ).toLowerCase();
                        if (!pref) return null;
                        const matched = selectableProducts.find((p) => {
                          const pName = p.name.toLowerCase();
                          return pName === pref || pName.includes(pref) || pref.includes(pName);
                        });
                        if (!matched || matched.productId === inputs.productId) return null;
                        return (
                          <button
                            type="button"
                            onClick={() => {
                              handleProductChange(matched.productId);
                              feedback.notify(`Selected ${matched.name}.`, 'info');
                            }}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded border border-link-tint-border bg-link-tint text-[11px] font-semibold text-link-deep hover:bg-link-tint"
                          >
                            Use {matched.name}
                          </button>
                        );
                      })()}
                    </div>
                  </div>
                )}

                {/* Uploaded Payslip / Attachment Viewer */}
                <div className="p-3 space-y-2.5">
                  {loadingThreadContext ? (
                    <LoadingRows rows={3} />
                  ) : threadContext.attachments.length === 0 ? (
                    <div className="p-4 rounded-lg bg-link-surface-alt border border-dashed border-link-border-strong text-center text-xs text-link-text-muted">
                      No payslip or document attachments found on this thread yet.
                    </div>
                  ) : (
                    <>
                      {threadContext.attachments.length > 1 && (
                        <div className="flex flex-wrap gap-1.5">
                          {threadContext.attachments.map((att, idx) => {
                            const active = att.id === selectedAttId;
                            return (
                              <button
                                key={att.id}
                                type="button"
                                onClick={() => setSelectedAttId(att.id)}
                                className={`px-2 py-1 rounded text-[11px] font-medium border truncate max-w-[180px] transition-colors ${
                                  active
                                    ? 'bg-link-accent-bg text-white border-link-deep'
                                    : 'bg-link-surface text-link-text border-link-border-strong hover:bg-link-surface-hover'
                                }`}
                                title={att.original_filename}
                              >
                                {idx + 1}. {att.original_filename}
                              </button>
                            );
                          })}
                        </div>
                      )}

                      <div className="rounded-lg border border-link-border-subtle bg-link-surface-alt overflow-hidden">
                        {loadingPreview ? (
                          <div className="p-6 text-center text-xs text-link-text-muted">Loading payslip preview...</div>
                        ) : payslipPreview ? (
                          payslipPreview.mimeType.startsWith('image/') ? (
                            <img
                              src={payslipPreview.url}
                              alt={payslipPreview.filename}
                              onClick={() => setPayslipZoomOpen(true)}
                              className="w-full max-h-[58vh] object-contain cursor-zoom-in bg-[#1E241E]/5"
                            />
                          ) : payslipPreview.mimeType === 'application/pdf' ? (
                            <iframe
                              src={payslipPreview.url}
                              title={payslipPreview.filename}
                              className="w-full h-[58vh] bg-link-surface"
                            />
                          ) : (
                            <div className="p-5 text-center text-xs text-link-text-muted">
                              Preview unavailable for this file type. Use Download below to inspect.
                            </div>
                          )
                        ) : (
                          <div className="p-5 text-center text-xs text-link-text-muted">
                            Unable to load attachment preview.
                          </div>
                        )}
                      </div>

                      {payslipPreview && (
                        <div className="flex items-center justify-between gap-2 text-[11px] text-link-text-muted">
                          <span className="truncate font-medium text-link-text-strong" title={payslipPreview.filename}>
                            {payslipPreview.filename}
                          </span>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {(payslipPreview.mimeType.startsWith('image/') ||
                              payslipPreview.mimeType === 'application/pdf') && (
                              <button
                                type="button"
                                onClick={() => setPayslipZoomOpen(true)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded border border-link-border-strong bg-link-surface text-link-text-strong hover:bg-link-surface-hover font-medium"
                              >
                                <Maximize2 className="w-3 h-3" />
                                <span>Expand</span>
                              </button>
                            )}
                            <a
                              href={payslipPreview.url}
                              download={payslipPreview.filename}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded border border-link-tint-border bg-link-tint text-link-deep hover:bg-link-tint font-semibold"
                            >
                              <Download className="w-3 h-3" />
                              <span>Download</span>
                            </a>
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </div>
            </aside>
          )}

          <div
            className={
              showPayslipPanel && threadContext
                ? 'xl:col-span-8 grid grid-cols-1 2xl:grid-cols-12 gap-4 items-start'
                : 'grid grid-cols-1 lg:grid-cols-12 gap-4 items-start'
            }
          >
            {/* Left Column: Borrower & Loan Computation Inputs */}
            <div className={showPayslipPanel && threadContext ? '2xl:col-span-5 space-y-4' : 'lg:col-span-5 space-y-4'}>
            {/* Member Context & Borrower Details */}
            <Panel
              title="1. Member & Borrower Context"
              action={
                linkedMember ? (
                  <button
                    type="button"
                    onClick={() => {
                      setLinkedMember(null);
                      setLinkedConversationId(null);
                      setInputs((prev) => ({
                        ...prev,
                        memberId: null,
                        memberCode: '',
                        membershipNumber: '',
                      }));
                    }}
                    className="text-xs text-link-text-muted hover:text-link-text-strong inline-flex items-center gap-1"
                  >
                    <X className="w-3.5 h-3.5" />
                    Unlink
                  </button>
                ) : undefined
              }
            >
              <div className="space-y-3">
                {/* Member Quick-Search Lookup */}
                <div className="relative">
                  <label className={labelClass}>Link Registered Member (Optional)</label>
                  <div className="relative">
                    <Search className="w-4 h-4 text-link-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                    <input
                      type="text"
                      value={memberSearchQuery}
                      onFocus={() => setMemberDropdownOpen(true)}
                      onChange={(e) => {
                        setMemberSearchQuery(e.target.value);
                        setMemberDropdownOpen(true);
                      }}
                      placeholder="Search member name, code, or membership #..."
                      className={`${inputClass} pl-9`}
                    />
                  </div>
                  {memberDropdownOpen && (
                    <div className="absolute left-0 right-0 mt-1 bg-link-surface border border-link-border-strong rounded-lg shadow-lg z-30 max-h-56 overflow-y-auto divide-y divide-link-border-subtle">
                      <div className="flex items-center justify-between px-3 py-1.5 bg-link-surface-alt text-[11px] text-link-text-muted">
                        <span>Select a member to prefill age &amp; link conversations</span>
                        <button
                          type="button"
                          onClick={() => setMemberDropdownOpen(false)}
                          className="text-link-text hover:underline"
                        >
                          Close
                        </button>
                      </div>
                      {memberSearchResults.length === 0 ? (
                        <div className="px-3 py-3 text-xs text-link-text-muted">
                          No matching portal members found. You may enter walk-in borrower details below.
                        </div>
                      ) : (
                        memberSearchResults.map((m) => (
                          <button
                            key={m.id}
                            type="button"
                            onClick={() => handleSelectMember(m)}
                            className="w-full text-left px-3 py-2 hover:bg-link-tint transition-colors"
                          >
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-semibold text-link-text-strong">{m.full_name}</span>
                              <span className="font-mono text-[11px] text-link-deep">{m.member_code}</span>
                            </div>
                            <p className="text-[11px] text-link-text-muted mt-0.5">
                              {m.membership_number || 'Pending Mem#'} · {m.branch_or_office || 'Main'} ·{' '}
                              {m.conversations.length} thread{m.conversations.length === 1 ? '' : 's'}
                            </p>
                          </button>
                        ))
                      )}
                    </div>
                  )}
                </div>

                {linkedMember && (
                  <div className="px-3 py-2 rounded-md bg-link-tint border border-link-tint-border text-xs flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <User className="w-4 h-4 text-link-deep shrink-0" />
                      <div className="min-w-0">
                        <p className="font-semibold text-link-text-strong truncate">
                          {linkedMember.full_name}{' '}
                          <span className="font-mono font-normal text-link-deep">
                            ({linkedMember.member_code})
                          </span>
                        </p>
                        <p className="text-[11px] text-link-deep truncate">
                          {linkedMember.branch_or_office || 'Main Office'} ·{' '}
                          {linkedMember.conversations.length} linked chat thread
                          {linkedMember.conversations.length === 1 ? '' : 's'}
                        </p>
                      </div>
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="sm:col-span-2">
                    <label className={labelClass}>Borrower Full Name</label>
                    <input
                      type="text"
                      value={inputs.memberName}
                      onChange={(e) => {
                        setLastSaved(null);
                        setInputs((p) => ({ ...p, memberName: e.target.value }));
                      }}
                      placeholder="e.g. Maria Clara Santos"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Borrower Category</label>
                    <select
                      value={inputs.borrowerCategory}
                      onChange={(e) =>
                        handleAgeOrCategoryOrGrossChange({
                          borrowerCategory: e.target.value as BorrowerCategory,
                        })
                      }
                      className={inputClass}
                    >
                      <option value="Member">Member (Default)</option>
                      <option value="Employee">Employee</option>
                      <option value="Officer">Officer</option>
                    </select>
                  </div>
                  <div>
                    <label className={labelClass}>Borrower Age (Years)</label>
                    <input
                      type="number"
                      min={1}
                      max={100}
                      value={inputs.borrowerAge ?? ''}
                      onChange={(e) =>
                        handleAgeOrCategoryOrGrossChange({
                          borrowerAge: e.target.value === '' ? null : Number(e.target.value),
                        })
                      }
                      placeholder="e.g. 38"
                      className={`${inputClass} font-mono tabular-nums`}
                    />
                  </div>
                </div>

                {/* Member Pay & Share Capital Inputs (moved into Member & Borrower Context) */}
                <div className="pt-3 border-t border-link-border-subtle grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={labelClass}>
                      Monthly Net Pay (₱)
                      {currentProduct.isApds && <span className="text-link-deep"> *</span>}
                    </label>
                    <input
                      type="number"
                      step="500"
                      min={0}
                      value={inputs.monthlyNetPay || ''}
                      onChange={(e) => {
                        setLastSaved(null);
                        setInputs((p) => ({
                          ...p,
                          monthlyNetPay: e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)),
                        }));
                      }}
                      placeholder="e.g. 18000"
                      className={`${inputClass} font-mono tabular-nums`}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Monthly Basic Pay (₱, optional)</label>
                    <input
                      type="number"
                      step="500"
                      min={0}
                      value={inputs.monthlyBasicPay || ''}
                      onChange={(e) => {
                        setLastSaved(null);
                        setInputs((p) => ({
                          ...p,
                          monthlyBasicPay:
                            e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)),
                        }));
                      }}
                      placeholder="For bonus / basic-pay products"
                      className={`${inputClass} font-mono tabular-nums`}
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={labelClass}>Existing Share Capital (₱)</label>
                    <input
                      type="number"
                      step="1000"
                      min={0}
                      value={inputs.existingShareCapital || ''}
                      onChange={(e) => {
                        setLastSaved(null);
                        setInputs((p) => ({
                          ...p,
                          existingShareCapital:
                            e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)),
                        }));
                      }}
                      placeholder="0 = New Member"
                      className={`${inputClass} font-mono tabular-nums`}
                    />
                  </div>
                </div>
              </div>
            </Panel>

            {/* Loan Product & Computation Parameters */}
            <Panel
              title="2. Loan Product & Terms"
              action={
                currentProduct.isApds ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-link-tint border border-link-tint-border text-[11px] font-semibold text-link-deep">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    DepEd APDS
                  </span>
                ) : (
                  <span className="text-[11px] font-mono text-link-text-muted">{currentProduct.shortCode}</span>
                )
              }
            >
              <div className="space-y-3">
                <div>
                  <label className={labelClass}>Loan Product</label>
                  <select
                    value={inputs.productId}
                    onChange={(e) => handleProductChange(e.target.value)}
                    className={inputClass}
                  >
                    {selectableProducts.map((p) => (
                      <option key={p.productId} value={p.productId}>
                        {p.name}
                        {p.maxAmount !== null ? ` (up to ${formatPhp(p.maxAmount)})` : ' (Advisory)'}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Conditional Car Loan Inputs */}
                {currentProduct.showCarInputs && (
                  <div className="p-3 rounded-md bg-link-tint border border-link-tint-border grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={labelClass}>Vehicle Unit Price (₱)</label>
                      <input
                        type="number"
                        step="10000"
                        min={0}
                        value={inputs.carUnitPrice ?? ''}
                        onChange={(e) => {
                          const price = e.target.value === '' ? 0 : Math.max(0, Number(e.target.value));
                          const dpPct = inputs.carDownPaymentPercent ?? currentProduct.carDownPaymentPercent ?? 20;
                          const financed = Math.max(0, Math.round(price * (1 - dpPct / 100)));
                          setLastSaved(null);
                          setInputs((p) => ({ ...p, carUnitPrice: price, grossAmount: financed }));
                        }}
                        placeholder="e.g. 900000"
                        className={`${inputClass} font-mono tabular-nums`}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Down Payment (%)</label>
                      <input
                        type="number"
                        step="1"
                        min={0}
                        max={90}
                        value={inputs.carDownPaymentPercent ?? currentProduct.carDownPaymentPercent ?? 20}
                        onChange={(e) => {
                          const dpPct = Math.min(90, Math.max(0, Number(e.target.value) || 0));
                          const price = inputs.carUnitPrice ?? 0;
                          const financed = price > 0 ? Math.max(0, Math.round(price * (1 - dpPct / 100))) : inputs.grossAmount;
                          setLastSaved(null);
                          setInputs((p) => ({ ...p, carDownPaymentPercent: dpPct, grossAmount: financed }));
                        }}
                        className={`${inputClass} font-mono tabular-nums`}
                      />
                    </div>
                    {assessment.carDownPaymentAmount !== null && (
                      <p className="sm:col-span-2 text-[11px] text-link-deep">
                        Computed Down Payment: <strong className="font-mono">{formatPhp(assessment.carDownPaymentAmount)}</strong> · Financed Principal: <strong className="font-mono">{formatPhp(assessment.grossAmount)}</strong> · Fees: {currentProduct.carServiceFeePercent ?? currentProduct.serviceFeePercent}% product + {activeConfig.generalRules.globalCarServiceFeePercent}% global service fee, {currentProduct.carInsurancePercent ?? 0.6}% insurance, {formatPhp(currentProduct.carFilingFee ?? 1000)} filing fee.
                      </p>
                    )}
                  </div>
                )}

                {/* Conditional Bonus / Extra / Extreme Bonus Inputs & Guidance */}
                {currentProduct.showExtraBonusInputs && (
                  <div className="p-3 rounded-md bg-link-tint border border-link-tint-border space-y-2 text-[11px] text-link-deep">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-link-text-strong">{currentProduct.name} Rules</span>
                      <span className="font-mono text-link-deep">
                        {currentProduct.allowedTermsMonths[0] ?? 6}m Lump Sum · {currentProduct.defaultAnnualRatePercent}% p.a. · +{formatPhp(currentProduct.bonusAdditionalDeduction ?? 50)} deduction
                      </span>
                    </div>
                    <p>
                      Max {currentProduct.maxAmount ? formatPhp(currentProduct.maxAmount) : 'Advisory'} · Service fee {currentProduct.serviceFeePercent}% · No share capital deduction ·{' '}
                      {currentProduct.advanceInterestRule === 'DateBased'
                        ? 'Date-based advance interest applies up to configured End Date.'
                        : 'No fixed end date (lump-sum settlement due at end of 6 months).'}
                    </p>
                    {currentProduct.grossAmountRule === 'BonusPlusCashGift' && (
                      <div className="grid grid-cols-2 gap-2 pt-1">
                        <div>
                          <label className={labelClass}>Year-End Bonus Portion (₱)</label>
                          <input
                            type="number"
                            step="1000"
                            min={0}
                            value={inputs.extraBonusBaseAmount ?? ''}
                            onChange={(e) => {
                              const base = e.target.value === '' ? 0 : Math.max(0, Number(e.target.value));
                              const gift = inputs.cashGiftComponentAmount ?? 5000;
                              setLastSaved(null);
                              setInputs((p) => ({
                                ...p,
                                extraBonusBaseAmount: base,
                                grossAmount: base + gift,
                              }));
                            }}
                            placeholder="e.g. 55000"
                            className={`${inputClass} font-mono tabular-nums`}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>Cash Gift Component (₱)</label>
                          <input
                            type="number"
                            step="500"
                            min={0}
                            value={inputs.cashGiftComponentAmount ?? 5000}
                            onChange={(e) => {
                              const gift = e.target.value === '' ? 0 : Math.max(0, Number(e.target.value));
                              const base = inputs.extraBonusBaseAmount ?? 0;
                              setLastSaved(null);
                              setInputs((p) => ({
                                ...p,
                                cashGiftComponentAmount: gift,
                                grossAmount: base > 0 ? base + gift : p.grossAmount,
                              }));
                            }}
                            className={`${inputClass} font-mono tabular-nums`}
                          />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <div className="flex items-center justify-between gap-1 mb-1">
                      <label className="text-xs font-medium text-link-text">
                        Gross Loan Amount (₱)
                        {currentProduct.grossAmountRule === 'Fixed' && (
                          <span className="ml-1 text-[10px] font-mono text-link-deep">(Fixed)</span>
                        )}
                      </label>
                      {currentProduct.grossAmountRule !== 'Fixed' &&
                        assessment.suggestedLoanableAmount !== null &&
                        assessment.suggestedLoanableAmount > 0 && (
                          <button
                            type="button"
                            onClick={() =>
                              handleAgeOrCategoryOrGrossChange({
                                grossAmount: assessment.suggestedLoanableAmount || 0,
                              })
                            }
                            className="text-[11px] font-semibold text-link-deep hover:underline"
                          >
                            Use Max ({formatPhp(assessment.suggestedLoanableAmount)})
                          </button>
                        )}
                    </div>
                    <input
                      type="number"
                      step="1000"
                      min={0}
                      readOnly={currentProduct.grossAmountRule === 'Fixed'}
                      title={currentProduct.loanableAmountMessage || undefined}
                      value={
                        currentProduct.grossAmountRule === 'Fixed' && currentProduct.fixedGrossAmount
                          ? currentProduct.fixedGrossAmount
                          : inputs.grossAmount || ''
                      }
                      onChange={(e) =>
                        handleAgeOrCategoryOrGrossChange({
                          grossAmount: e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)),
                        })
                      }
                      placeholder="0.00"
                      className={`${inputClass} font-mono tabular-nums ${
                        currentProduct.grossAmountRule === 'Fixed' ? 'bg-link-canvas text-link-text' : ''
                      }`}
                    />
                    {currentProduct.loanableAmountMessage && (
                      <p className="text-[11px] text-link-text-muted mt-1 leading-snug">
                        {currentProduct.loanableAmountMessage}
                      </p>
                    )}
                  </div>

                  <div>
                    <label className={labelClass}>
                      {currentProduct.allowAnyTermInRange
                        ? `Term (${currentProduct.allowAnyTermInRange.min}–${currentProduct.allowAnyTermInRange.max} months)`
                        : `Repayment Term (${assessment.eligibleTerms.length} eligible)`}
                    </label>
                    {currentProduct.allowAnyTermInRange ? (
                      <input
                        type="number"
                        min={currentProduct.allowAnyTermInRange.min}
                        max={currentProduct.allowAnyTermInRange.max}
                        value={inputs.termMonths || ''}
                        onChange={(e) => {
                          const val = Math.max(
                            currentProduct.allowAnyTermInRange!.min,
                            Math.min(
                              currentProduct.allowAnyTermInRange!.max,
                              Number(e.target.value) || currentProduct.allowAnyTermInRange!.min
                            )
                          );
                          handleTermChange(val);
                        }}
                        className={`${inputClass} font-mono tabular-nums`}
                      />
                    ) : (
                      <select
                        disabled={assessment.eligibleTerms.length === 0}
                        value={assessment.effectiveTermMonths}
                        onChange={(e) => handleTermChange(Number(e.target.value))}
                        className={`${inputClass} font-mono tabular-nums disabled:bg-link-canvas`}
                      >
                        {assessment.eligibleTerms.length === 0 ? (
                          <option value={0}>Ineligible (No Terms Available)</option>
                        ) : (
                          assessment.eligibleTerms.map((t) => (
                            <option key={t} value={t}>
                              {t} months
                              {currentProduct.isShareCapitalLoan && t === 10
                                ? ' (Advance Interest)'
                                : t >= 12 && t % 12 === 0
                                  ? ` (${t / 12} yr${t === 12 ? '' : 's'})`
                                  : ''}
                            </option>
                          ))
                        )}
                      </select>
                    )}
                  </div>

                  <div>
                    <label className={labelClass}>
                      Annual Interest Rate (%){' '}
                      {apdsRateCeiling !== null && (
                        <span className="font-mono text-link-deep">
                          (Cap ≤ {apdsRateCeiling.toFixed(3)}%)
                        </span>
                      )}
                    </label>
                    {currentProduct.availableInterestRates && currentProduct.availableInterestRates.length > 0 ? (
                      <select
                        value={inputs.annualInterestRatePercent}
                        onChange={(e) => {
                          setLastSaved(null);
                          setInputs((p) => ({
                            ...p,
                            annualInterestRatePercent: Math.max(0, Number(e.target.value) || 0),
                          }));
                        }}
                        className={`${inputClass} font-mono tabular-nums`}
                      >
                        {Array.from(
                          new Set([
                            ...currentProduct.availableInterestRates,
                            inputs.annualInterestRatePercent,
                          ])
                        )
                          .sort((a, b) => a - b)
                          .map((r) => (
                            <option key={r} value={r}>
                              {r}% p.a.
                            </option>
                          ))}
                      </select>
                    ) : (
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        max={100}
                        value={inputs.annualInterestRatePercent}
                        onChange={(e) => {
                          setLastSaved(null);
                          setInputs((p) => ({
                            ...p,
                            annualInterestRatePercent: Math.max(0, Number(e.target.value) || 0),
                          }));
                        }}
                        className={`${inputClass} font-mono tabular-nums`}
                      />
                    )}
                  </div>

                  <div>
                    <label className={labelClass}>First Payment / Start Date</label>
                    <input
                      type="date"
                      value={inputs.startDate}
                      onChange={(e) => {
                        setLastSaved(null);
                        setInputs((p) => ({ ...p, startDate: e.target.value }));
                      }}
                      className={`${inputClass} font-mono`}
                    />
                  </div>

                  {currentProduct.advanceInterestRule === 'DateBased' && (
                    <div className="sm:col-span-2">
                      <label className={labelClass}>
                        Cycle End / Due Date (Date-Based Advance Interest)
                      </label>
                      <input
                        type="date"
                        value={inputs.customEndDate || currentProduct.endDate || ''}
                        onChange={(e) => {
                          setLastSaved(null);
                          setInputs((p) => ({ ...p, customEndDate: e.target.value }));
                        }}
                        className={`${inputClass} font-mono`}
                      />
                    </div>
                  )}
                </div>

                {/* Structured Existing Loan Balance (Renewal Payoff by Loan Type) */}
                <div className="pt-3 border-t border-link-border-subtle space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <p className="text-xs font-semibold text-link-text-strong">
                        Existing Loan Balance (Renewal Payoff)
                      </p>
                      <p className="text-[11px] text-link-text-muted">
                        Select loan type and enter principal, interest, penalty, and other balances.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleAddExistingLoanItem}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-link-tint-border bg-link-tint text-link-deep text-xs font-semibold hover:bg-link-tint shrink-0"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Loan</span>
                    </button>
                  </div>

                  {existingLoanItems.length === 0 ? (
                    inputs.outstandingLoanBalance > 0 ? (
                      <div className="p-2.5 rounded-md bg-link-surface-alt border border-link-border flex items-center justify-between gap-2 text-xs">
                        <span className="text-link-text">
                          Legacy Existing Loan Balance:{' '}
                          <strong className="font-mono">{formatPhp(inputs.outstandingLoanBalance)}</strong>
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setLastSaved(null);
                            setInputs((p) => ({ ...p, outstandingLoanBalance: 0 }));
                          }}
                          className="text-[11px] text-link-danger hover:underline"
                        >
                          Clear
                        </button>
                      </div>
                    ) : (
                      <p className="text-[11px] text-link-text-muted italic">
                        No existing loan payoffs added. Click &ldquo;Add Loan&rdquo; for renewals or payoffs.
                      </p>
                    )
                  ) : (
                    <div className="space-y-2.5">
                      {existingLoanItems.map((item, idx) => {
                        const subtotal = computeExistingLoanItemSubtotal(item);
                        return (
                          <div
                            key={item.id}
                            className="p-2.5 rounded-md bg-link-surface-alt border border-link-border space-y-2"
                          >
                            <div className="flex items-center gap-2">
                              <div className="flex-1 min-w-0">
                                <label className="block text-[11px] font-medium text-link-text mb-0.5">
                                  Existing Loan #{idx + 1} — Loan Type
                                </label>
                                <select
                                  value={item.productId}
                                  onChange={(e) => {
                                    const pid = e.target.value;
                                    const found = activeConfig.products.find((p) => p.productId === pid);
                                    handleUpdateExistingLoanItem(item.id, {
                                      productId: pid,
                                      loanTypeName: found ? found.name : 'Other Existing Loan',
                                    });
                                  }}
                                  className="w-full px-2.5 py-1.5 text-xs bg-link-surface border border-link-border-strong rounded-md text-link-text-strong"
                                >
                                  {activeConfig.products.map((p) => (
                                    <option key={p.productId} value={p.productId}>
                                      {p.name}
                                    </option>
                                  ))}
                                  <option value="OTHER">Other Existing Loan</option>
                                </select>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleRemoveExistingLoanItem(item.id)}
                                title="Remove existing loan"
                                aria-label="Remove existing loan"
                                className="mt-4 p-1.5 rounded-md text-link-text-muted hover:text-link-danger hover:bg-link-danger-bg"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>

                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                              <div>
                                <label className="block text-[10px] font-medium text-link-text-muted mb-0.5">
                                  Principal (₱)
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  step="0.01"
                                  value={item.principal || ''}
                                  onChange={(e) =>
                                    handleUpdateExistingLoanItem(item.id, {
                                      principal: e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)),
                                    })
                                  }
                                  placeholder="0.00"
                                  className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-link-surface border border-link-border-strong rounded text-link-text-strong"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-medium text-link-text-muted mb-0.5">
                                  Interest (₱)
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  step="0.01"
                                  value={item.interest || ''}
                                  onChange={(e) =>
                                    handleUpdateExistingLoanItem(item.id, {
                                      interest: e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)),
                                    })
                                  }
                                  placeholder="0.00"
                                  className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-link-surface border border-link-border-strong rounded text-link-text-strong"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-medium text-link-text-muted mb-0.5">
                                  Penalty (₱)
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  step="0.01"
                                  value={item.penalty || ''}
                                  onChange={(e) =>
                                    handleUpdateExistingLoanItem(item.id, {
                                      penalty: e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)),
                                    })
                                  }
                                  placeholder="0.00"
                                  className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-link-surface border border-link-border-strong rounded text-link-text-strong"
                                />
                              </div>
                              <div>
                                <label className="block text-[10px] font-medium text-link-text-muted mb-0.5">
                                  Other (₱)
                                </label>
                                <input
                                  type="number"
                                  min={0}
                                  step="0.01"
                                  value={item.other || ''}
                                  onChange={(e) =>
                                    handleUpdateExistingLoanItem(item.id, {
                                      other: e.target.value === '' ? 0 : Math.max(0, Number(e.target.value)),
                                    })
                                  }
                                  placeholder="0.00"
                                  className="w-full px-2 py-1 text-xs font-mono tabular-nums bg-link-surface border border-link-border-strong rounded text-link-text-strong"
                                />
                              </div>
                            </div>

                            <div className="flex items-center justify-between text-[11px] pt-1 border-t border-link-border-subtle">
                              <span className="text-link-text-muted">Payoff Subtotal</span>
                              <span className="font-mono font-semibold text-link-text-strong">
                                {formatPhp(subtotal)}
                              </span>
                            </div>
                          </div>
                        );
                      })}
                      <div className="flex items-center justify-between px-2.5 py-1.5 rounded bg-link-tint border border-link-tint-border text-xs">
                        <span className="font-semibold text-link-deep">Total Existing Loan Payoff</span>
                        <span className="font-mono font-bold text-link-deep">
                          {formatPhp(computeExistingLoanItemsTotal(existingLoanItems))}
                        </span>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </Panel>
          </div>

          {/* Right Column: Editable Deductions FIRST, then Loan Summary, Decision Support & Lazy Tables */}
          <div className={showPayslipPanel && threadContext ? '2xl:col-span-7 space-y-4' : 'lg:col-span-7 space-y-4'}>
            {/* Editable Release & Outstanding Deductions Ledger (Positioned ABOVE Loan Summary) */}
            <Panel
              title="Release & Outstanding Deductions"
              subtitle="All amounts auto-calculate from product rules and can be edited inline before saving or sending."
              action={
                <div className="flex items-center gap-1.5">
                  {hasCustomOrOverriddenDeductions && (
                    <button
                      type="button"
                      onClick={handleResetAllDeductions}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-link-border-strong bg-link-surface text-[11px] font-medium text-link-text hover:bg-link-surface-hover"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Reset All</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setAddingCustomDeduction((v) => !v)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded border border-link-tint-border bg-link-tint text-[11px] font-semibold text-link-deep hover:bg-link-tint"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add Deduction</span>
                  </button>
                </div>
              }
            >
              <div className="space-y-3">
                {addingCustomDeduction && (
                  <div className="p-2.5 rounded-md bg-link-tint border border-link-tint-border grid grid-cols-1 sm:grid-cols-12 gap-2 items-end text-xs">
                    <div className="sm:col-span-5">
                      <label className="block text-[10px] font-medium text-link-text mb-0.5">
                        Deduction Label
                      </label>
                      <input
                        type="text"
                        value={newDeductionLabel}
                        onChange={(e) => setNewDeductionLabel(e.target.value)}
                        placeholder="e.g. Notarial / Documentary Stamp"
                        className="w-full px-2.5 py-1.5 text-xs bg-link-surface border border-link-border-strong rounded text-link-text-strong"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <label className="block text-[10px] font-medium text-link-text mb-0.5">
                        Category
                      </label>
                      <select
                        value={newDeductionCategory}
                        onChange={(e) =>
                          setNewDeductionCategory(e.target.value as 'release' | 'outstanding')
                        }
                        className="w-full px-2 py-1.5 text-xs bg-link-surface border border-link-border-strong rounded text-link-text-strong"
                      >
                        <option value="release">Release Charge</option>
                        <option value="outstanding">Outstanding Payoff</option>
                      </select>
                    </div>
                    <div className="sm:col-span-2">
                      <label className="block text-[10px] font-medium text-link-text mb-0.5">
                        Amount (₱)
                      </label>
                      <input
                        type="number"
                        min={0}
                        step="0.01"
                        value={newDeductionAmount}
                        onChange={(e) => setNewDeductionAmount(e.target.value)}
                        placeholder="0.00"
                        className="w-full px-2 py-1.5 text-xs font-mono tabular-nums bg-link-surface border border-link-border-strong rounded text-link-text-strong"
                      />
                    </div>
                    <div className="sm:col-span-2 flex items-center gap-1">
                      <button
                        type="button"
                        disabled={!newDeductionLabel.trim()}
                        onClick={handleAddCustomDeduction}
                        className="flex-1 px-2.5 py-1.5 rounded bg-link-accent-bg text-white text-xs font-semibold hover:bg-link-accent-hover disabled:opacity-50"
                      >
                        Add
                      </button>
                      <button
                        type="button"
                        onClick={() => setAddingCustomDeduction(false)}
                        className="p-1.5 rounded border border-link-border-strong bg-link-surface text-link-text-muted hover:text-link-text-strong"
                        aria-label="Cancel custom deduction"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                )}

                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-link-border-subtle text-link-text-muted">
                        <th className="py-1.5 pr-3 font-medium">Deduction Item</th>
                        <th className="py-1.5 px-2 font-medium">Category</th>
                        <th className="py-1.5 pl-2 font-medium text-right w-44">Amount (₱)</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-link-border-subtle">
                      {assessment.deductions.length === 0 ? (
                        <tr>
                          <td colSpan={3} className="py-3 text-link-text-muted">
                            No release or outstanding deductions from loan proceeds for the current inputs.
                          </td>
                        </tr>
                      ) : (
                        assessment.deductions.map((d) => (
                            <tr key={d.key}>
                              <td className="py-2 pr-3">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="font-medium text-link-text-strong">{d.label}</span>
                                  {d.isOverridden && (
                                    <span className="px-1.5 py-0.5 rounded bg-link-warning-bg border border-link-warning-border text-[10px] font-semibold text-link-warning">
                                      Edited (Auto: {formatPhp(d.computedAmount ?? d.amount)})
                                    </span>
                                  )}
                                  {d.isCustom && (
                                    <span className="px-1.5 py-0.5 rounded bg-link-tint border border-link-tint-border text-[10px] font-semibold text-link-deep">
                                      Custom
                                    </span>
                                  )}
                                </div>
                              </td>
                              <td className="py-2 px-2 text-link-text-muted whitespace-nowrap">
                                {d.category === 'outstanding'
                                  ? 'Outstanding Payoff'
                                  : d.category === 'otc'
                                    ? 'Additional Charge'
                                    : 'Proceeds Deduction'}
                              </td>
                              <td className="py-2 pl-2 text-right">
                                <div className="inline-flex items-center justify-end gap-1">
                                  <input
                                    type="number"
                                    min={0}
                                    step="0.01"
                                    aria-label={`Edit amount for ${d.label}`}
                                    value={Number.isFinite(d.amount) ? d.amount : 0}
                                    onChange={(e) =>
                                      handleDeductionAmountChange(
                                        d.key,
                                        e.target.value === '' ? 0 : Number(e.target.value),
                                        d.isCustom
                                      )
                                    }
                                    className={`w-28 px-2 py-1 text-right font-mono tabular-nums text-xs rounded border focus:outline-none focus:border-link-deep ${
                                      d.isOverridden
                                        ? 'bg-link-warning-bg border-link-warning text-link-warning font-semibold'
                                        : 'bg-link-surface border-link-border-strong text-link-text-strong'
                                    }`}
                                  />
                                  {d.isOverridden && (
                                    <button
                                      type="button"
                                      onClick={() => handleResetSingleDeduction(d.key)}
                                      title="Reset to auto-calculated amount"
                                      aria-label={`Reset ${d.label}`}
                                      className="p-1 rounded text-link-text-muted hover:text-link-deep hover:bg-link-tint"
                                    >
                                      <RotateCcw className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                  {d.isCustom && (
                                    <button
                                      type="button"
                                      onClick={() => handleRemoveCustomDeduction(d.key)}
                                      title="Remove custom deduction"
                                      aria-label={`Remove ${d.label}`}
                                      className="p-1 rounded text-link-text-muted hover:text-link-danger hover:bg-link-danger-bg"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          ))
                      )}
                      <tr className="bg-link-surface-alt font-semibold">
                        <td colSpan={2} className="py-2 pr-3 text-link-text">
                          Total Proceeds Deductions
                        </td>
                        <td className="py-2 pl-2 text-right font-mono tabular-nums text-link-warning">
                          {formatPhp(assessment.totalDeductions)}
                        </td>
                      </tr>
                      <tr className="bg-link-tint font-bold">
                        <td colSpan={2} className="py-2.5 pr-3 text-link-text-strong">
                          Estimated Net Cash Proceeds
                        </td>
                        <td
                          className={`py-2.5 pl-2 text-right font-mono tabular-nums ${
                            assessment.netProceeds <= 0 ? 'text-link-danger' : 'text-link-deep'
                          }`}
                        >
                          {formatPhp(assessment.netProceeds)}
                        </td>
                      </tr>
                    </tbody>
                  </table>
                </div>

              </div>
            </Panel>

            {/* Hero Financial Summary Strip + Action Bar */}
            <section className="bg-link-surface border border-link-border rounded-lg overflow-hidden">
              <div className="grid grid-cols-2 sm:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-link-border-subtle">
                <div className="p-4">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-link-text-muted">
                    Gross Loan
                  </p>
                  <p className="text-lg font-bold font-mono tabular-nums text-link-text-strong mt-1">
                    {formatPhp(assessment.grossAmount)}
                  </p>
                  <p className="text-[11px] text-link-text-muted mt-0.5 font-mono">
                    {assessment.effectiveTermMonths}m @ {assessment.effectiveAnnualRatePercent.toFixed(2)}%
                  </p>
                </div>
                <div className="p-4">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-link-text-muted">
                    Proceeds Deductions
                  </p>
                  <p className="text-lg font-bold font-mono tabular-nums text-link-warning mt-1">
                    {formatPhp(assessment.totalDeductions)}
                  </p>
                  <p className="text-[11px] text-link-text-muted mt-0.5">
                    {assessment.deductions.length} line item{assessment.deductions.length === 1 ? '' : 's'}
                  </p>
                </div>
                <div className="p-4 bg-link-tint/60">
                  <p className="text-[11px] font-semibold uppercase tracking-wide text-link-deep">
                    Est. Net Proceeds
                  </p>
                  <p
                    className={`text-lg font-bold font-mono tabular-nums mt-1 ${
                      assessment.netProceeds <= 0 ? 'text-link-danger' : 'text-link-deep'
                    }`}
                  >
                    {formatPhp(assessment.netProceeds)}
                  </p>
                  <p className="text-[11px] text-link-deep mt-0.5">Cash release estimate</p>
                </div>
                <div className="p-4">
                  <p className="text-[11px] font-medium uppercase tracking-wide text-link-text-muted">
                    {assessment.calculationMethod === 'LumpSum'
                      ? 'Total Due at End'
                      : assessment.calculationMethod === 'NoAmortization'
                        ? 'Settlement Total'
                        : 'Monthly Payment'}
                  </p>
                  <p className="text-lg font-bold font-mono tabular-nums text-link-text-strong mt-1">
                    {assessment.calculationMethod === 'LumpSum' ||
                    assessment.calculationMethod === 'NoAmortization'
                      ? formatPhp(assessment.totalScheduledPayments)
                      : formatPhp(assessment.totalMonthlyPayment)}
                  </p>
                  {assessment.isApds && assessment.postDeductionNetPay !== null ? (
                    <p
                      className={`text-[11px] font-mono mt-0.5 ${
                        assessment.postDeductionNetPay < DEPED_APDS_CEILINGS.minNetTakeHomePay
                          ? 'text-link-danger font-semibold'
                          : 'text-link-deep'
                      }`}
                    >
                      NTHP: {formatPhp(assessment.postDeductionNetPay)}
                      {assessment.monthlySurchargeAmount > 0
                        ? ` (+${formatPhp(assessment.monthlySurchargeAmount)} surch.)`
                        : ''}
                    </p>
                  ) : assessment.calculationMethod === 'LumpSum' ? (
                    <p className="text-[11px] text-link-text-muted mt-0.5 font-mono">
                      {assessment.lumpSumEndDate
                        ? `Due ${assessment.lumpSumEndDate}`
                        : `Int ${formatPhp(assessment.totalScheduledInterest)}${assessment.bonusAdditionalDeductionAmount > 0 ? ` + ${formatPhp(assessment.bonusAdditionalDeductionAmount)}` : ''}`}
                    </p>
                  ) : (
                    <p className="text-[11px] text-link-text-muted mt-0.5">
                      {assessment.advanceInterestDeductedUpfront
                        ? 'Principal only (0% sched.)'
                        : assessment.monthlySurchargeAmount > 0
                          ? `${assessment.calculationMethod} (+${formatPhp(assessment.monthlySurchargeAmount)} surch.)`
                          : assessment.calculationMethod}
                    </p>
                  )}
                </div>
              </div>

              {/* Action Toolbar */}
              <div className="px-4 py-2.5 bg-link-surface-alt border-t border-link-border-subtle flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveAssessment()}
                  className={primaryBtnClass}
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{saving ? 'Saving...' : lastSaved ? `Saved (${lastSaved.code})` : 'Save Assessment'}</span>
                </button>
                {canReplyComms && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleOpenSendToChat()}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-md bg-link-tint text-link-deep border border-link-tint-border hover:bg-link-tint transition-colors whitespace-nowrap"
                  >
                    <MessageSquare className="w-3.5 h-3.5" />
                    <span>Send Summary to Chat</span>
                  </button>
                )}
                <div className="flex flex-wrap items-center gap-1.5 ml-auto">
                  <button
                    type="button"
                    onClick={() => setPrintOpen(true)}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-link-surface text-link-text border border-link-border-strong hover:bg-link-surface-hover"
                  >
                    <Printer className="w-3.5 h-3.5" />
                    <span>Print Preview</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportPdf}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-link-surface text-link-text border border-link-border-strong hover:bg-link-surface-hover"
                  >
                    <FileText className="w-3.5 h-3.5 text-link-deep" />
                    <span>Export PDF</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium rounded-md bg-link-surface text-link-text border border-link-border-strong hover:bg-link-surface-hover"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-link-deep" />
                    <span>Export CSV</span>
                  </button>
                </div>
              </div>
            </section>

            {/* Unified Decision Support & Policy Guidance Panel */}
            <Panel
              title="Loan Decision Support & Policy Guidance"
              action={
                <span
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-xs font-semibold ${decisionBadgeClasses}`}
                >
                  {assessment.decisionStatus === 'eligible' ? (
                    <CheckCircle2 className="w-3.5 h-3.5" />
                  ) : assessment.decisionStatus === 'ineligible' ? (
                    <XCircle className="w-3.5 h-3.5" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5" />
                  )}
                  <span>{assessment.decisionHeadline}</span>
                </span>
              }
            >
              <div className="space-y-3">
                {/* Current product's loanable-amount suggestion appears FIRST */}
                <div className="p-3 rounded-md bg-link-tint border border-link-tint-border flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <p className="text-xs font-semibold text-link-text-strong">
                      {assessment.productName} — Suggested Loanable Amount:{' '}
                      <span className="font-mono text-link-deep">
                        {assessment.suggestedLoanableAmount !== null
                          ? formatPhp(assessment.suggestedLoanableAmount)
                          : 'Manual / Cooperative Review'}
                      </span>
                    </p>
                    <p className="text-[11px] text-link-text-muted mt-0.5">{assessment.suggestedLoanableReason}</p>
                  </div>
                </div>

                {/* Policy Checks List */}
                <div className="space-y-1.5">
                  {assessment.policyChecks.map((check) => (
                    <div
                      key={check.code}
                      className={`px-3 py-2 rounded-md border text-xs flex items-start gap-2 ${
                        check.severity === 'block'
                          ? 'bg-link-danger-bg border-link-danger-border text-link-danger'
                          : check.severity === 'warning'
                            ? 'bg-link-warning-bg border-link-warning-border text-link-warning'
                            : 'bg-link-surface-alt border-link-border-subtle text-link-text'
                      }`}
                    >
                      {check.severity === 'block' ? (
                        <XCircle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-link-danger" />
                      ) : check.severity === 'warning' ? (
                        <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-link-warning" />
                      ) : (
                        <CheckCircle2 className="w-3.5 h-3.5 shrink-0 mt-0.5 text-link-deep" />
                      )}
                      <div>
                        <span className="font-semibold">{check.title}:</span>{' '}
                        <span>{check.detail}</span>
                      </div>
                    </div>
                  ))}
                </div>

                {assessment.reassessmentEstimate && (
                  <div className="px-3 py-2 rounded-md bg-link-info-bg border border-link-info-border text-xs text-link-info">
                    <strong>Reassessment Timing Advisory:</strong> {assessment.reassessmentEstimate.note}
                  </div>
                )}

                {assessment.depedComplianceNote && (
                  <div className="px-3 py-2 rounded-md bg-link-tint border border-link-tint-border text-[11px] text-link-deep leading-relaxed">
                    {assessment.depedComplianceNote}
                  </div>
                )}

                {/* Collapsed Share-Capital Offset & Alternative Products Group */}
                <div className="border border-link-border rounded-md overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setAlternativesExpanded((v) => !v)}
                    className="w-full flex items-center justify-between gap-2 px-3 py-2 bg-link-surface-alt hover:bg-link-canvas text-xs font-semibold text-link-text-strong"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      {alternativesExpanded ? (
                        <ChevronDown className="w-4 h-4 text-link-deep" />
                      ) : (
                        <ChevronRight className="w-4 h-4 text-link-text-muted" />
                      )}
                      <Sparkles className="w-3.5 h-3.5 text-link-deep" />
                      <span>
                        Share-Capital Offset &amp; Alternative Product Estimates (
                        {assessment.alternatives.length})
                      </span>
                    </span>
                    <span className="text-[11px] font-normal text-link-text-muted">Advisory estimates</span>
                  </button>

                  {alternativesExpanded && (
                    <div className="p-3 space-y-3 border-t border-link-border-subtle bg-link-surface text-xs">
                      {assessment.alternatives.length === 0 ? (
                        <p className="text-link-text-muted">
                          No additional net-pay-based alternative products qualify under the current inputs.
                        </p>
                      ) : (
                        <div className="space-y-2.5">
                          {(
                            [
                              {
                                key: 'suggestions',
                                label: 'Net-Pay-Based Product Suggestions',
                                items: assessment.alternatives.filter((a) => a.group === 'suggestions'),
                              },
                              {
                                key: 'apds',
                                label: 'DepEd APDS Alternatives (Net Pay > ₱5,000)',
                                items: assessment.alternatives.filter((a) => a.group === 'apds'),
                              },
                              {
                                key: 'emergency',
                                label: 'Emergency Loan Consideration',
                                items: assessment.alternatives.filter((a) => a.group === 'emergency'),
                              },
                            ] as const
                          )
                            .filter((grp) => grp.items.length > 0)
                            .map((grp) => (
                              <div key={grp.key} className="space-y-1">
                                <p className="text-[11px] font-semibold uppercase tracking-wide text-link-text-muted">
                                  {grp.label}
                                </p>
                                <div className="divide-y divide-link-border-subtle border border-link-border-subtle rounded-md">
                                  {grp.items.map((alt) => (
                                    <div
                                      key={alt.productId}
                                      className="p-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                                    >
                                      <div className="min-w-0">
                                        <p className="font-semibold text-link-text-strong">{alt.productName}</p>
                                        <p className="text-[11px] text-link-text-muted mt-0.5">{alt.reason}</p>
                                      </div>
                                      <div className="text-right shrink-0">
                                        <p className="font-mono font-bold text-link-deep tabular-nums">
                                          {alt.rangeLabel ?? formatPhp(alt.estimatedMaxAmount || 0)}
                                        </p>
                                        {alt.estimatedNetProceeds !== null && (
                                          <p className="text-[11px] font-mono text-link-deep tabular-nums">
                                            Est. Net: {formatPhp(alt.estimatedNetProceeds)}
                                          </p>
                                        )}
                                        {alt.estimatedMonthlyAmortization !== null && (
                                          <p className="text-[11px] font-mono text-link-text-muted tabular-nums">
                                            ~{formatPhp(alt.estimatedMonthlyAmortization)}/mo ({alt.termMonths}m)
                                          </p>
                                        )}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            ))}
                        </div>
                      )}

                      {assessment.shareCapitalOffset.showNote && (
                        <div className="p-2.5 rounded bg-link-surface-alt border border-link-border-subtle">
                          <p className="font-semibold text-link-text-strong">
                            Share-Capital Offset Guidance (Min {formatPhp(assessment.shareCapitalOffset.retainedMinimum)} · Max Age {assessment.shareCapitalOffset.maxEligibleAge})
                          </p>
                          <p className="text-link-text mt-0.5">{assessment.shareCapitalOffset.note}</p>
                        </div>
                      )}

                      {assessment.shareCapitalRenewalExclusionNote && (
                        <div className="p-2.5 rounded bg-link-warning-bg border border-link-warning-border text-link-warning">
                          <p className="font-semibold">Share Capital Loan Renewal Note</p>
                          <p className="mt-0.5">{assessment.shareCapitalRenewalExclusionNote}</p>
                        </div>
                      )}
                      <p className="text-[11px] text-link-text-muted italic">
                        Alternative figures are advisory estimates only, not loan approval decisions.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            </Panel>

            {/* Collapsed-by-Default Term & Loanable Capacity Comparison Section */}
            <section className="bg-link-surface border border-link-border rounded-lg overflow-hidden">
              <button
                type="button"
                onClick={() => setComparisonExpanded((v) => !v)}
                className="w-full flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-link-surface-hover transition-colors text-left"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {comparisonExpanded ? (
                    <ChevronDown className="w-4 h-4 text-link-deep shrink-0" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-link-text-muted shrink-0" />
                  )}
                  <div>
                    <h2 className="text-sm font-semibold text-link-text-strong">
                      Term &amp; Loanable Capacity Comparison
                    </h2>
                    <p className="text-[11px] text-link-text-muted">
                      Compares maximum suggested loanable amount and scheduled payments across every eligible term
                    </p>
                  </div>
                </div>
                <span className="text-xs font-medium text-link-deep shrink-0">
                  {comparisonExpanded ? 'Hide' : 'Expand'}
                </span>
              </button>

              {comparisonExpanded && (
                <div className="px-5 pb-4 pt-1 border-t border-link-border-subtle">
                  {termComparison.length === 0 ? (
                    <p className="text-xs text-link-text-muted py-3">
                      {currentProduct.calculationMethod === 'NoAmortization' ||
                      currentProduct.calculationMethod === 'LumpSum'
                        ? 'Term & loanable capacity comparison is not applicable to Lump-Sum or NoAmortization products.'
                        : 'No eligible terms available under the current borrower age or category.'}
                    </p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead>
                          <tr className="border-b border-link-border-subtle text-link-text-muted">
                            <th className="py-2 pr-2 font-medium">Term</th>
                            <th className="py-2 px-2 font-medium text-right">Rate</th>
                            <th className="py-2 px-2 font-medium text-right">Suggested Max Loanable</th>
                            <th className="py-2 px-2 font-medium text-right">
                              {assessment.grossAmount > 0 ? 'Monthly Payment' : 'Est. Monthly (at Max)'}
                            </th>
                            <th className="py-2 px-2 font-medium text-right">Total Interest</th>
                            <th className="py-2 px-2 font-medium text-right">Total Scheduled</th>
                            {assessment.isApds && (
                              <th className="py-2 pl-2 font-medium text-right">Post-NTHP</th>
                            )}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-link-border-subtle">
                          {termComparison.map((row) => (
                            <tr
                              key={row.termMonths}
                              onClick={() => handleTermChange(row.termMonths)}
                              className={`cursor-pointer transition-colors ${
                                row.isCurrentTerm ? 'bg-link-tint font-semibold' : 'hover:bg-link-surface-hover'
                              }`}
                            >
                              <td className="py-2 pr-2 font-mono text-link-text-strong whitespace-nowrap">
                                {row.termMonths} mos{row.isCurrentTerm ? ' ✓' : ''}
                              </td>
                              <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                                {row.annualRatePercent.toFixed(2)}%
                              </td>
                              <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                                {row.suggestedLoanableAmount !== null ? (
                                  <div className="inline-flex items-center justify-end gap-1.5">
                                    <span className="font-semibold text-link-deep">
                                      {formatPhp(row.suggestedLoanableAmount)}
                                    </span>
                                    {currentProduct.grossAmountRule !== 'Fixed' &&
                                      row.suggestedLoanableAmount > 0 && (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setLastSaved(null);
                                            setInputs((prev) => ({
                                              ...prev,
                                              termMonths: row.termMonths,
                                              grossAmount: row.suggestedLoanableAmount || prev.grossAmount,
                                              annualInterestRatePercent: currentProduct.isApds
                                                ? getProductRateForTerm(currentProduct, row.termMonths)
                                                : prev.annualInterestRatePercent,
                                            }));
                                          }}
                                          className="px-1.5 py-0.5 rounded bg-link-surface border border-link-tint-border text-[10px] font-sans font-semibold text-link-deep hover:bg-link-tint"
                                        >
                                          Apply
                                        </button>
                                      )}
                                  </div>
                                ) : (
                                  <span className="text-link-text-muted">—</span>
                                )}
                              </td>
                              <td className="py-2 px-2 text-right font-mono tabular-nums text-link-text-strong whitespace-nowrap">
                                {formatPhp(row.monthlyPayment)}
                              </td>
                              <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                                {formatPhp(row.totalInterest)}
                              </td>
                              <td className="py-2 px-2 text-right font-mono tabular-nums whitespace-nowrap">
                                {formatPhp(row.totalScheduledPayments)}
                              </td>
                              {assessment.isApds && (
                                <td
                                  className={`py-2 pl-2 text-right font-mono tabular-nums whitespace-nowrap ${
                                    row.meetsNthpFloor ? 'text-link-deep' : 'text-link-danger'
                                  }`}
                                >
                                  {row.postDeductionNetPay !== null
                                    ? formatPhp(row.postDeductionNetPay)
                                    : '—'}
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* Collapsed-by-Default Detailed Repayment Schedule Section */}
            <section className="bg-link-surface border border-link-border rounded-lg overflow-hidden">
              <button
                type="button"
                onClick={() => setScheduleExpanded((v) => !v)}
                className="w-full flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-link-surface-hover transition-colors text-left"
              >
                <div className="flex items-center gap-2 min-w-0">
                  {scheduleExpanded ? (
                    <ChevronDown className="w-4 h-4 text-link-deep shrink-0" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-link-text-muted shrink-0" />
                  )}
                  <div>
                    <h2 className="text-sm font-semibold text-link-text-strong">Repayment Schedule</h2>
                    <p className="text-[11px] text-link-text-muted">
                      Installment-by-installment breakdown with final-installment rounding adjustment
                    </p>
                  </div>
                </div>
                <span className="text-xs font-medium text-link-deep shrink-0">
                  {scheduleExpanded ? 'Hide' : 'Expand'}
                </span>
              </button>

              {scheduleExpanded && (
                <div className="px-5 pb-4 pt-1 border-t border-link-border-subtle">
                  {repaymentSchedule.length === 0 ? (
                    <p className="text-xs text-link-text-muted py-3">
                      {currentProduct.calculationMethod === 'NoAmortization' ||
                      currentProduct.calculationMethod === 'LumpSum'
                        ? `This product uses ${currentProduct.calculationMethod} (single settlement) and does not generate a monthly installment schedule.`
                        : 'Enter a positive gross amount and select an eligible term to generate the repayment schedule.'}
                    </p>
                  ) : (
                    <div className="overflow-x-auto max-h-96 overflow-y-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="sticky top-0 bg-link-surface z-10">
                          <tr className="border-b border-link-border-subtle text-link-text-muted">
                            <th className="py-2 pr-2 font-medium">#</th>
                            <th className="py-2 px-2 font-medium">Due Date</th>
                            <th className="py-2 px-2 font-medium text-right">Beginning</th>
                            <th className="py-2 px-2 font-medium text-right">Principal</th>
                            <th className="py-2 px-2 font-medium text-right">Interest</th>
                            <th className="py-2 px-2 font-medium text-right">Payment</th>
                            <th className="py-2 pl-2 font-medium text-right">Ending</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-link-border-subtle font-mono tabular-nums">
                          {repaymentSchedule.map((row) => (
                            <tr key={row.installmentNumber} className="hover:bg-link-surface-hover">
                              <td className="py-1.5 pr-2 text-link-text-muted">{row.installmentNumber}</td>
                              <td className="py-1.5 px-2 text-link-text">{row.dueDate}</td>
                              <td className="py-1.5 px-2 text-right">{formatPhp(row.beginningBalance)}</td>
                              <td className="py-1.5 px-2 text-right">{formatPhp(row.principalPayment)}</td>
                              <td className="py-1.5 px-2 text-right">{formatPhp(row.interestPayment)}</td>
                              <td className="py-1.5 px-2 text-right font-semibold text-link-text-strong">
                                {formatPhp(row.totalPayment)}
                              </td>
                              <td className="py-1.5 pl-2 text-right text-link-deep">
                                {formatPhp(row.endingBalance)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </section>
          </div>
        </div>
        </div>
      )}

      {/* Print Preview Modal (Includes Term Comparison, Omits Detailed Schedule per spec) */}
      <Modal
        open={printOpen}
        onClose={() => setPrintOpen(false)}
        title="Assessment Print Preview (Term Comparison Included; Schedule Omitted)"
        maxWidth="max-w-4xl"
      >
        <div className="space-y-4 text-xs text-link-text-strong">
          <div className="flex items-center justify-between pb-3 border-b-2 border-link-deep">
            <div>
              <h3 className="text-base font-bold text-link-text-strong">
                QPSTEMPC — Member Loan Assessment Sheet
              </h3>
              <p className="text-[11px] text-link-text-muted">
                Prepared by {user?.fullName || 'QPSTEMPC Staff'} · Config v{activeConfig.version}
                {lastSaved ? ` · Ref ${lastSaved.code}` : ''}
              </p>
            </div>
            <div className="flex items-center gap-2 print:hidden">
              <button type="button" onClick={handleExportPdf} className={secondaryBtnClass}>
                <Download className="w-3.5 h-3.5" />
                <span>Full PDF w/ Schedule</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className={primaryBtnClass}
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-link-surface-alt p-3 rounded border border-link-border">
            <div>
              <span className="text-link-text-muted block">Member</span>
              <span className="font-semibold">{inputs.memberName || 'Walk-in Member'}</span>
            </div>
            <div>
              <span className="text-link-text-muted block">Category / Age</span>
              <span className="font-semibold">
                {assessment.borrowerCategory}
                {inputs.borrowerAge !== null ? ` · Age ${inputs.borrowerAge}` : ''}
              </span>
            </div>
            <div>
              <span className="text-link-text-muted block">Loan Product</span>
              <span className="font-semibold">{assessment.productName}</span>
            </div>
            <div>
              <span className="text-link-text-muted block">Term &amp; Rate</span>
              <span className="font-mono font-semibold">
                {assessment.effectiveTermMonths}m @ {assessment.effectiveAnnualRatePercent.toFixed(3)}%
              </span>
            </div>
            <div>
              <span className="text-link-text-muted block">Gross Loan</span>
              <span className="font-mono font-bold">{formatPhp(assessment.grossAmount)}</span>
            </div>
            <div>
              <span className="text-link-text-muted block">Total Deductions</span>
              <span className="font-mono font-bold text-link-warning">
                {formatPhp(assessment.totalDeductions)}
              </span>
            </div>
            <div>
              <span className="text-link-text-muted block">Estimated Net Proceeds</span>
              <span className="font-mono font-bold text-link-deep">
                {formatPhp(assessment.netProceeds)}
              </span>
            </div>
            <div>
              <span className="text-link-text-muted block">
                {assessment.calculationMethod === 'LumpSum'
                  ? 'Total Due at Term End'
                  : assessment.calculationMethod === 'NoAmortization'
                    ? 'Settlement Total'
                    : 'Monthly Amortization'}
              </span>
              <span className="font-mono font-bold">
                {assessment.calculationMethod === 'LumpSum' ||
                assessment.calculationMethod === 'NoAmortization'
                  ? formatPhp(assessment.totalScheduledPayments)
                  : formatPhp(assessment.totalMonthlyPayment)}
              </span>
            </div>
          </div>

          {termComparison.length > 0 && (
            <div>
              <p className="font-semibold mb-1.5">
                Term &amp; Loanable Capacity Comparison (Scheduled Payments Only — Excludes Release Deductions)
              </p>
              <table className="w-full text-left border border-link-border">
                <thead className="bg-link-surface-alt">
                  <tr>
                    <th className="p-2 border-b border-link-border">Term</th>
                    <th className="p-2 border-b border-link-border text-right">Rate</th>
                    <th className="p-2 border-b border-link-border text-right">Suggested Max</th>
                    <th className="p-2 border-b border-link-border text-right">Monthly Payment</th>
                    <th className="p-2 border-b border-link-border text-right">Total Interest</th>
                    <th className="p-2 border-b border-link-border text-right">Total Scheduled</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-link-border-subtle font-mono tabular-nums">
                  {termComparison.map((row) => (
                    <tr key={row.termMonths} className={row.isCurrentTerm ? 'bg-link-tint font-semibold' : ''}>
                      <td className="p-2">{row.termMonths} mos</td>
                      <td className="p-2 text-right">{row.annualRatePercent.toFixed(3)}%</td>
                      <td className="p-2 text-right text-link-deep">
                        {row.suggestedLoanableAmount !== null ? formatPhp(row.suggestedLoanableAmount) : '—'}
                      </td>
                      <td className="p-2 text-right">{formatPhp(row.monthlyPayment)}</td>
                      <td className="p-2 text-right">{formatPhp(row.totalInterest)}</td>
                      <td className="p-2 text-right">{formatPhp(row.totalScheduledPayments)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <p className="text-[11px] text-link-text-muted pt-2 border-t border-link-border-subtle">
            Advisory Estimate Only: Final loan eligibility, deduction verification, and approval remain subject
            to formal QPSTEMPC credit evaluation{assessment.isApds ? ' and DepEd APDS NTHP compliance verification' : ''}.
          </p>
        </div>
      </Modal>

      {/* Send Assessment Summary to Member Comms Modal */}
      <Modal
        open={chatModalOpen}
        onClose={() => setChatModalOpen(false)}
        title="Send Loan Assessment Summary to Member Comms"
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handlePostToChat} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Target Conversation</label>
              {linkedMember && linkedMember.conversations.length > 0 ? (
                <select
                  required
                  value={chatTargetConvId}
                  onChange={(e) => setChatTargetConvId(e.target.value ? Number(e.target.value) : '')}
                  className={inputClass}
                >
                  <option value="">Select conversation...</option>
                  {linkedMember.conversations.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.conversation_code} — {c.subject}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="number"
                  required
                  min={1}
                  value={chatTargetConvId}
                  onChange={(e) => setChatTargetConvId(e.target.value ? Number(e.target.value) : '')}
                  placeholder="Enter Conversation ID (link a member first)"
                  className={`${inputClass} font-mono`}
                />
              )}
            </div>
            <div>
              <label className={labelClass}>Message Visibility</label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setChatVisibility('public')}
                  className={`flex-1 px-3 py-2 rounded-md text-xs font-semibold border inline-flex items-center justify-center gap-1.5 ${
                    chatVisibility === 'public'
                      ? 'bg-link-accent-bg text-white border-link-deep'
                      : 'bg-link-surface text-link-text border-link-border-strong'
                  }`}
                >
                  <MessageSquare className="w-3.5 h-3.5" />
                  <span>Member Reply</span>
                </button>
                <button
                  type="button"
                  onClick={() => setChatVisibility('internal_note')}
                  className={`flex-1 px-3 py-2 rounded-md text-xs font-semibold border inline-flex items-center justify-center gap-1.5 ${
                    chatVisibility === 'internal_note'
                      ? 'bg-[#B45309] text-white border-[#B45309]'
                      : 'bg-link-surface text-link-text border-link-border-strong'
                  }`}
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Internal Note</span>
                </button>
              </div>
            </div>
          </div>

          <div>
            <label className={labelClass}>Assessment Summary Message (Review / Edit Before Posting)</label>
            <textarea
              rows={11}
              required
              value={chatMessageDraft}
              onChange={(e) => setChatMessageDraft(e.target.value)}
              className={`${inputClass} font-mono text-xs leading-relaxed`}
            />
          </div>

          <div className="flex justify-end gap-2 pt-2 border-t border-link-border-subtle">
            <button type="button" onClick={() => setChatModalOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button
              type="submit"
              disabled={postingChat || !chatTargetConvId || !chatMessageDraft.trim()}
              className={primaryBtnClass}
            >
              <Send className="w-4 h-4" />
              <span>
                {postingChat
                  ? 'Posting...'
                  : chatVisibility === 'public'
                    ? 'Send to Member Chat'
                    : 'Save as Internal Note'}
              </span>
            </button>
          </div>
        </form>
      </Modal>

      {/* Full-Size Payslip Zoom Modal */}
      <Modal
        open={payslipZoomOpen && Boolean(payslipPreview)}
        onClose={() => setPayslipZoomOpen(false)}
        title={payslipPreview?.filename || 'Payslip Preview'}
        maxWidth="max-w-5xl"
      >
        {payslipPreview && (
          <div className="space-y-3">
            {payslipPreview.mimeType.startsWith('image/') ? (
              <img
                src={payslipPreview.url}
                alt={payslipPreview.filename}
                className="max-h-[75vh] mx-auto rounded border border-link-border-subtle"
              />
            ) : payslipPreview.mimeType === 'application/pdf' ? (
              <iframe
                src={payslipPreview.url}
                title={payslipPreview.filename}
                className="w-full h-[75vh] rounded border border-link-border-subtle"
              />
            ) : (
              <p className="text-xs text-link-text-muted">Download to inspect this attachment.</p>
            )}
            <div className="flex justify-end gap-2">
              <a
                href={payslipPreview.url}
                download={payslipPreview.filename}
                className={primaryBtnClass}
              >
                <Download className="w-4 h-4" />
                <span>Download</span>
              </a>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
