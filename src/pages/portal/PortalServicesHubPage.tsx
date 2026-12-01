import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  BedDouble,
  Calculator,
  CheckCircle2,
  Coins,
  Download,
  FileUp,
  Handshake,
  Landmark,
  MessageSquare,
  RefreshCw,
  Search,
  UserCheck,
  UserX,
  Wallet,
  X,
} from 'lucide-react';
import { MemberShell } from '../../components/portal/MemberShell.tsx';
import { useWebSocketMessaging } from '../../components/pwa/PWAComponents.tsx';
import {
  EmptyState,
  ErrorBanner,
  formatDateTime,
  inputClass,
  labelClass,
  LoadingRows,
  StatusIndicator,
} from '../../components/ui/Primitives.tsx';
import { useMemberAuth } from '../../context/MemberAuthContext.tsx';
import {
  ApiError,
  memberApiDownloadBlob,
  memberApiGet,
  memberApiPost,
} from '../../lib/api.ts';
import {
  ONLINE_SERVICES_MEMBER_NOTICE,
  ONLINE_SERVICES_TRANSACTIONS_DEFERRED,
  resolvePortalServicesInitialModal,
} from '../../lib/onlineServicesStatus.ts';

interface LoanProductOption {
  productId: string;
  name: string;
  category: string;
  minAmount: number;
  maxAmount: number;
  allowedTermsMonths: number[];
  defaultRequiredComakers: number;
  comakerRuleNote: string;
}

interface CatalogResponse {
  loanProducts: LoanProductOption[];
  payoutMethods: string[];
  withdrawalSources: string[];
  branches: string[];
}

interface ComakerSlot {
  id: number;
  slotNumber: number;
  comakerMemberId: number;
  comakerName: string;
  comakerBranch: string;
  maskedMembershipNumber: string;
  status: string;
  consentAccepted: boolean;
  decisionNote: string;
  decidedAt: string | null;
  createdAt: string;
}

interface ServiceApplicationItem {
  id: number;
  referenceCode: string;
  serviceType: 'loan' | 'savings_withdrawal' | 'sukli_refund';
  departmentName: string;
  linkedConversationId: number | null;
  linkedConversationCode: string | null;
  productId: string;
  productName: string;
  requestedAmount: number;
  termMonths: number;
  payoutMethod: string;
  payoutDetails: string;
  payload: Record<string, unknown>;
  requiredComakerCount: number;
  approvedComakerCount: number;
  status: string;
  memberNotes: string;
  staffRemarks: string;
  createdAt: string;
  updatedAt: string;
  comakers: ComakerSlot[];
}

interface IncomingComakerRequest {
  comakerRowId: number;
  slotNumber: number;
  comakerStatus: string;
  consentAccepted: boolean;
  decisionNote: string;
  decidedAt: string | null;
  requestedAt: string;
  applicationId: number;
  referenceCode: string;
  productName: string;
  requestedAmount: number;
  termMonths: number;
  purpose: string;
  applicationStatus: string;
  requiredComakerCount: number;
  approvedComakerCount: number;
  appliedAt: string;
  borrowerName: string;
  borrowerBranch: string;
  borrowerMaskedMembershipNumber: string;
}

interface LookupMember {
  id: number;
  fullName: string;
  branchOrOffice: string;
  maskedMembershipNumber: string;
  maskedEmployeeNumber: string;
}

function formatPhp(amount: number): string {
  return `₱${Number(amount || 0).toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function computeRequiredComakersClient(product: LoanProductOption | undefined, amount: number): number {
  if (!product) return 0;
  const lower = `${product.productId} ${product.name}`.toLowerCase();
  if (lower.includes('share capital') || lower.includes('petty') || lower.includes('fast')) return 0;
  if (lower.includes('emergency') || lower.includes('bonus') || lower.includes('seasonal')) {
    return amount > 25000 ? 1 : 0;
  }
  return product.defaultRequiredComakers;
}

export function PortalServicesHubPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { member, refreshMember } = useMemberAuth();
  const isVerified = member?.accountStatus === 'verified_member';

  const [tab, setTab] = useState<'applications' | 'comakers'>(() => {
    const t = new URLSearchParams(window.location.search).get('tab');
    return t === 'comakers' ? 'comakers' : 'applications';
  });
  const [typeFilter, setTypeFilter] = useState<string>('all');

  const [catalog, setCatalog] = useState<CatalogResponse | null>(null);
  const [applications, setApplications] = useState<ServiceApplicationItem[]>([]);
  const [comakerRequests, setComakerRequests] = useState<IncomingComakerRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [bannerMessage, setBannerMessage] = useState('');

  // Active modals (locked to null while Online Services transactions are deferred)
  const [activeModal, setActiveModal] = useState<'loan' | 'withdrawal' | 'sukli' | null>(() =>
    resolvePortalServicesInitialModal(
      member?.accountStatus,
      window.location.search,
      ONLINE_SERVICES_TRANSACTIONS_DEFERRED
    )
  );

  // Detail inspector
  const [detailId, setDetailId] = useState<number | null>(null);
  const [detailData, setDetailData] = useState<{
    application: ServiceApplicationItem;
    history: Array<{ id: number; actor_name: string; action: string; notes: string; created_at: string }>;
    attachments: Array<{ id: number; document_label: string; original_filename: string; file_size: number }>;
  } | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Replace co-maker modal
  const [replaceTarget, setReplaceTarget] = useState<{
    applicationId: number;
    referenceCode: string;
    comakerRowId: number;
    slotNumber: number;
  } | null>(null);
  const [replaceQuery, setReplaceQuery] = useState('');
  const [replaceResults, setReplaceResults] = useState<LookupMember[]>([]);
  const [replaceBusy, setReplaceBusy] = useState(false);

  // Co-maker decision modal
  const [decideTarget, setDecideTarget] = useState<IncomingComakerRequest | null>(null);
  const [decideConsent, setDecideConsent] = useState(false);
  const [decideNote, setDecideNote] = useState('');
  const [decideBusy, setDecideBusy] = useState(false);
  const [decideError, setDecideError] = useState('');

  // Loan form state
  const [loanProductId, setLoanProductId] = useState('');
  const [loanAmount, setLoanAmount] = useState('50000');
  const [loanTerm, setLoanTerm] = useState('24');
  const [loanPurpose, setLoanPurpose] = useState('');
  const [loanPayoutMethod, setLoanPayoutMethod] = useState('');
  const [loanPayoutDetails, setLoanPayoutDetails] = useState('');
  const [loanEmpNo, setLoanEmpNo] = useState(member?.employeeNumber || '');
  const [loanNotes, setLoanNotes] = useState('');
  const [loanFiles, setLoanFiles] = useState<File[]>([]);
  const [comakerSearch, setComakerSearch] = useState('');
  const [comakerSearchResults, setComakerSearchResults] = useState<LookupMember[]>([]);
  const [selectedComakers, setSelectedComakers] = useState<LookupMember[]>([]);

  // Withdrawal form state
  const [wdlSource, setWdlSource] = useState('Savings Deposit');
  const [wdlAmount, setWdlAmount] = useState('');
  const [wdlPayoutMethod, setWdlPayoutMethod] = useState('');
  const [wdlPayoutDetails, setWdlPayoutDetails] = useState('');
  const [wdlBranch, setWdlBranch] = useState('Lucena Main Office');
  const [wdlEmpNo, setWdlEmpNo] = useState(member?.employeeNumber || '');
  const [wdlNotes, setWdlNotes] = useState('');
  const [wdlFiles, setWdlFiles] = useState<File[]>([]);

  // Sukli form state
  const [sukliPeriod, setSukliPeriod] = useState('');
  const [sukliAmount, setSukliAmount] = useState('');
  const [sukliEmpNo, setSukliEmpNo] = useState(member?.employeeNumber || '');
  const [sukliPayoutMethod, setSukliPayoutMethod] = useState('');
  const [sukliPayoutDetails, setSukliPayoutDetails] = useState('');
  const [sukliBranch, setSukliBranch] = useState('Lucena Main Office');
  const [sukliNotes, setSukliNotes] = useState('');
  const [sukliFiles, setSukliFiles] = useState<File[]>([]);

  const [formError, setFormError] = useState('');
  const [formBusy, setFormBusy] = useState(false);

  const prefillAppliedRef = useRef(false);

  const loadAll = useCallback(async () => {
    try {
      const [catRes, appsRes, cmRes] = await Promise.all([
        memberApiGet<CatalogResponse>('/api/applications/me/catalog'),
        memberApiGet<{ applications: ServiceApplicationItem[] }>('/api/applications/me', { fresh: true }),
        memberApiGet<{ requests: IncomingComakerRequest[] }>('/api/applications/me/comaker-requests', { fresh: true }),
      ]);
      setCatalog(catRes);
      setApplications(appsRes.applications);
      setComakerRequests(cmRes.requests);

      if (!prefillAppliedRef.current && catRes.loanProducts.length > 0) {
        prefillAppliedRef.current = true;
        const params = new URLSearchParams(window.location.search);
        const paramProd = params.get('productId');
        const paramAmt = Number(params.get('amount'));
        const paramTerm = Number(params.get('term'));

        const matchedProduct =
          (paramProd && catRes.loanProducts.find((p) => p.productId === paramProd)) ||
          catRes.loanProducts[0];
        setLoanProductId(matchedProduct.productId);

        if (Number.isFinite(paramAmt) && paramAmt >= 1000) {
          setLoanAmount(String(Math.round(paramAmt)));
        }

        if (
          Number.isFinite(paramTerm) &&
          matchedProduct.allowedTermsMonths.includes(paramTerm)
        ) {
          setLoanTerm(String(paramTerm));
        } else {
          setLoanTerm(String(matchedProduct.allowedTermsMonths[0] || 12));
        }
      } else if (!loanProductId && catRes.loanProducts.length > 0) {
        setLoanProductId(catRes.loanProducts[0].productId);
        setLoanTerm(String(catRes.loanProducts[0].allowedTermsMonths[0] || 12));
      }
      if (!loanPayoutMethod && catRes.payoutMethods.length > 0) {
        setLoanPayoutMethod(catRes.payoutMethods[0]);
      }
      if (!wdlPayoutMethod && catRes.payoutMethods.length > 0) {
        setWdlPayoutMethod(catRes.payoutMethods[0]);
      }
      if (!sukliPayoutMethod && catRes.payoutMethods.length > 0) {
        setSukliPayoutMethod(catRes.payoutMethods[0]);
      }
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load Online Services.');
    } finally {
      setLoading(false);
    }
  }, [loanProductId, loanPayoutMethod, wdlPayoutMethod, sukliPayoutMethod]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useWebSocketMessaging('member', Boolean(member), (evt) => {
    if (evt.type === 'application:updated' || evt.type === 'comaker:requested') {
      void loadAll();
      void refreshMember();
    }
  });

  // Load application detail when opened
  useEffect(() => {
    if (!detailId) {
      setDetailData(null);
      return;
    }
    setDetailLoading(true);
    memberApiGet<NonNullable<typeof detailData>>(`/api/applications/me/${detailId}`, { fresh: true })
      .then(setDetailData)
      .catch(() => setDetailData(null))
      .finally(() => setDetailLoading(false));
  }, [detailId]);

  // Privacy-safe co-maker search (Loan form)
  useEffect(() => {
    if (ONLINE_SERVICES_TRANSACTIONS_DEFERRED || !isVerified || comakerSearch.trim().length < 2) {
      setComakerSearchResults([]);
      return;
    }
    const timer = setTimeout(() => {
      memberApiGet<{ members: LookupMember[] }>(
        `/api/applications/me/comaker-lookup?q=${encodeURIComponent(comakerSearch.trim())}`,
        { fresh: true }
      )
        .then((res) => setComakerSearchResults(res.members))
        .catch(() => setComakerSearchResults([]));
    }, 250);
    return () => clearTimeout(timer);
  }, [comakerSearch, isVerified]);

  // Privacy-safe co-maker search (Replace modal)
  useEffect(() => {
    if (ONLINE_SERVICES_TRANSACTIONS_DEFERRED || !isVerified || replaceQuery.trim().length < 2) {
      setReplaceResults([]);
      return;
    }
    const timer = setTimeout(() => {
      memberApiGet<{ members: LookupMember[] }>(
        `/api/applications/me/comaker-lookup?q=${encodeURIComponent(replaceQuery.trim())}`,
        { fresh: true }
      )
        .then((res) => setReplaceResults(res.members))
        .catch(() => setReplaceResults([]));
    }, 250);
    return () => clearTimeout(timer);
  }, [replaceQuery, isVerified]);

  const selectedLoanProduct = useMemo(
    () => catalog?.loanProducts.find((p) => p.productId === loanProductId),
    [catalog, loanProductId]
  );

  const requiredComakers = useMemo(
    () => computeRequiredComakersClient(selectedLoanProduct, Number(loanAmount) || 0),
    [selectedLoanProduct, loanAmount]
  );

  const pendingComakers = useMemo(
    () => comakerRequests.filter((r) => r.comakerStatus === 'pending'),
    [comakerRequests]
  );

  const filteredApplications = useMemo(
    () =>
      typeFilter === 'all'
        ? applications
        : applications.filter((a) => a.serviceType === typeFilter),
    [applications, typeFilter]
  );

  useEffect(() => {
    if ((ONLINE_SERVICES_TRANSACTIONS_DEFERRED || !isVerified) && activeModal) {
      setActiveModal(null);
    }
  }, [isVerified, activeModal]);

  const openModal = (kind: 'loan' | 'withdrawal' | 'sukli') => {
    if (ONLINE_SERVICES_TRANSACTIONS_DEFERRED || !isVerified) return;
    setFormError('');
    setActiveModal(kind);
  };

  const handleSubmitLoan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ONLINE_SERVICES_TRANSACTIONS_DEFERRED) {
      setFormError(ONLINE_SERVICES_MEMBER_NOTICE);
      return;
    }
    setFormError('');
    if (selectedComakers.length < requiredComakers) {
      setFormError(`Please select ${requiredComakers} verified active co-maker(s) for this loan product.`);
      return;
    }
    setFormBusy(true);
    try {
      const fd = new FormData();
      fd.append('productId', loanProductId);
      fd.append('requestedAmount', String(Number(loanAmount) || 0));
      fd.append('termMonths', String(Number(loanTerm) || 12));
      fd.append('purpose', loanPurpose.trim());
      fd.append('payoutMethod', loanPayoutMethod);
      fd.append('payoutDetails', loanPayoutDetails.trim());
      fd.append('employeeNumber', loanEmpNo.trim());
      fd.append('memberNotes', loanNotes.trim());
      fd.append(
        'comakerMemberIds',
        JSON.stringify(selectedComakers.slice(0, requiredComakers).map((c) => c.id))
      );
      for (const f of loanFiles) fd.append('files', f);

      const res = await memberApiPost<{ application: { referenceCode: string } }>(
        '/api/applications/me/loan',
        fd
      );
      setActiveModal(null);
      setLoanPurpose('');
      setLoanNotes('');
      setLoanFiles([]);
      setSelectedComakers([]);
      setComakerSearch('');
      setBannerMessage(
        requiredComakers > 0
          ? `Loan application ${res.application.referenceCode} submitted! Your selected co-maker(s) have been notified inside their QPSTEMPC LINK accounts.`
          : `Loan application ${res.application.referenceCode} submitted and routed to the Loans Department.`
      );
      await loadAll();
      await refreshMember();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Unable to submit loan application.');
    } finally {
      setFormBusy(false);
    }
  };

  const handleSubmitWithdrawal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ONLINE_SERVICES_TRANSACTIONS_DEFERRED) {
      setFormError(ONLINE_SERVICES_MEMBER_NOTICE);
      return;
    }
    setFormError('');
    setFormBusy(true);
    try {
      const fd = new FormData();
      fd.append('withdrawalSource', wdlSource);
      fd.append('requestedAmount', String(Number(wdlAmount) || 0));
      fd.append('payoutMethod', wdlPayoutMethod);
      fd.append('payoutDetails', wdlPayoutDetails.trim());
      fd.append('pickupBranch', wdlBranch);
      fd.append('employeeNumber', wdlEmpNo.trim());
      fd.append('memberNotes', wdlNotes.trim());
      for (const f of wdlFiles) fd.append('files', f);

      const res = await memberApiPost<{ application: { referenceCode: string } }>(
        '/api/applications/me/withdrawal',
        fd
      );
      setActiveModal(null);
      setWdlAmount('');
      setWdlNotes('');
      setWdlFiles([]);
      setBannerMessage(
        `Savings withdrawal request ${res.application.referenceCode} submitted and linked to Collection.`
      );
      await loadAll();
      await refreshMember();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Unable to submit withdrawal request.');
    } finally {
      setFormBusy(false);
    }
  };

  const handleSubmitSukli = async (e: React.FormEvent) => {
    e.preventDefault();
    if (ONLINE_SERVICES_TRANSACTIONS_DEFERRED) {
      setFormError(ONLINE_SERVICES_MEMBER_NOTICE);
      return;
    }
    setFormError('');
    setFormBusy(true);
    try {
      const fd = new FormData();
      fd.append('payrollPeriod', sukliPeriod.trim());
      fd.append('estimatedAmount', String(Number(sukliAmount) || 0));
      fd.append('employeeNumber', sukliEmpNo.trim());
      fd.append('payoutMethod', sukliPayoutMethod);
      fd.append('payoutDetails', sukliPayoutDetails.trim());
      fd.append('pickupBranch', sukliBranch);
      fd.append('memberNotes', sukliNotes.trim());
      for (const f of sukliFiles) fd.append('files', f);

      const res = await memberApiPost<{ application: { referenceCode: string } }>(
        '/api/applications/me/sukli',
        fd
      );
      setActiveModal(null);
      setSukliPeriod('');
      setSukliAmount('');
      setSukliNotes('');
      setSukliFiles([]);
      setBannerMessage(
        `Sukli refund request ${res.application.referenceCode} submitted and routed to Collection.`
      );
      await loadAll();
      await refreshMember();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Unable to submit Sukli request.');
    } finally {
      setFormBusy(false);
    }
  };

  const handleComakerDecision = async (decision: 'approved' | 'declined') => {
    if (ONLINE_SERVICES_TRANSACTIONS_DEFERRED || !decideTarget) return;
    setDecideError('');
    if (decision === 'approved' && !decideConsent) {
      setDecideError('Please check the Co-Maker Undertaking acknowledgement before approving.');
      return;
    }
    setDecideBusy(true);
    try {
      await memberApiPost(
        `/api/applications/me/comaker-requests/${decideTarget.comakerRowId}/decide`,
        {
          decision,
          consentAccepted: decision === 'approved' ? decideConsent : false,
          note: decideNote.trim(),
        }
      );
      setBannerMessage(
        decision === 'approved'
          ? `You approved as Co-Maker #${decideTarget.slotNumber} for ${decideTarget.referenceCode}.`
          : `You declined the co-maker request for ${decideTarget.referenceCode}. The borrower has been notified.`
      );
      setDecideTarget(null);
      setDecideConsent(false);
      setDecideNote('');
      await loadAll();
      await refreshMember();
    } catch (err) {
      setDecideError(err instanceof ApiError ? err.message : 'Unable to record co-maker decision.');
    } finally {
      setDecideBusy(false);
    }
  };

  const handleReplaceComaker = async (replacement: LookupMember) => {
    if (ONLINE_SERVICES_TRANSACTIONS_DEFERRED || !replaceTarget) return;
    setReplaceBusy(true);
    try {
      await memberApiPost(
        `/api/applications/me/${replaceTarget.applicationId}/comakers/${replaceTarget.comakerRowId}/replace`,
        { newComakerMemberId: replacement.id }
      );
      setBannerMessage(
        `Co-Maker #${replaceTarget.slotNumber} on ${replaceTarget.referenceCode} updated to ${replacement.fullName}.`
      );
      setReplaceTarget(null);
      setReplaceQuery('');
      setReplaceResults([]);
      await loadAll();
      if (detailId === replaceTarget.applicationId) {
        const freshDetail = await memberApiGet<NonNullable<typeof detailData>>(
          `/api/applications/me/${detailId}`,
          { fresh: true }
        );
        setDetailData(freshDetail);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to replace co-maker.');
    } finally {
      setReplaceBusy(false);
    }
  };

  const handleCancelApp = async (appId: number) => {
    if (ONLINE_SERVICES_TRANSACTIONS_DEFERRED) return;
    try {
      await memberApiPost(`/api/applications/me/${appId}/cancel`);
      setDetailId(null);
      setBannerMessage('Application cancelled.');
      await loadAll();
      await refreshMember();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to cancel application.');
    }
  };

  const handleDownloadAttachment = async (attId: number) => {
    try {
      const { blob, filename } = await memberApiDownloadBlob(`/api/applications/me/attachments/${attId}`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to download attachment.');
    }
  };

  return (
    <MemberShell currentPath="/portal/services" onNavigate={onNavigate} title="Online Services">
      <div className="space-y-5">
        {/* Header & Service Launchers */}
        <section className="rounded-3xl bg-white border border-[#E2E5E2] p-5 sm:p-6 shadow-sm space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-[#2E7D32]">
                QPSTEMPC Member Self-Service
              </p>
              <h1 className="font-display text-xl sm:text-2xl font-bold text-[#1E241E]">
                Online Services &amp; Co-Maker Approvals
              </h1>
              <p className="text-xs sm:text-sm text-[#6B726B] mt-0.5">
                {ONLINE_SERVICES_TRANSACTIONS_DEFERRED
                  ? 'Review your saved application records, use the Loan Estimator, or book QPSTEMPC Dormitel rooms.'
                  : 'Submit loan applications with digital co-maker approval, request savings withdrawals, or claim Sukli refunds.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 self-start">
              <button
                type="button"
                onClick={() => onNavigate('/portal/loan-estimator')}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#C5E1B8] bg-[#EEF7EA] text-xs font-semibold text-[#2E7D32] hover:bg-[#E1F1DA] inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <Calculator className="w-3.5 h-3.5" />
                <span>Loan Estimator</span>
              </button>
              <button
                type="button"
                onClick={() => void loadAll()}
                className="min-h-[40px] px-3.5 py-2 rounded-xl border border-[#DCDCDC] bg-white text-xs font-medium text-[#424242] hover:bg-[#F5F5F5] inline-flex items-center gap-1.5 whitespace-nowrap"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          {ONLINE_SERVICES_TRANSACTIONS_DEFERRED && (
            <div
              role="status"
              data-testid="online-services-deferred-notice"
              className="rounded-2xl bg-[#FFFBEB] border border-[#FDE68A] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-[#B45309] mt-0.5 shrink-0" />
                <div className="space-y-1">
                  <p className="text-xs sm:text-sm font-semibold text-[#92400E]">
                    Online Services Transactions Temporarily Unavailable
                  </p>
                  <p className="text-xs text-[#78350F] leading-relaxed">
                    {ONLINE_SERVICES_MEMBER_NOTICE}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('/portal/conversations/new')}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#2E7D32] text-white text-xs font-semibold hover:bg-[#246628] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
              >
                <MessageSquare className="w-3.5 h-3.5" />
                <span>Member Communications</span>
              </button>
            </div>
          )}

          {!ONLINE_SERVICES_TRANSACTIONS_DEFERRED && !isVerified && (
            <div className="rounded-2xl bg-[#FFFBEB] border border-[#FDE68A] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-[#B45309] mt-0.5 shrink-0" />
                <p className="text-xs text-[#78350F]">
                  Financial applications (Loans, Savings Withdrawals, Sukli Refunds, and Co-Maker Approvals) require a{' '}
                  <strong>Verified Cooperative Member</strong> account.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onNavigate(
                    member && !member.mobileVerified && !member.emailVerified
                      ? '/portal/verify-contact'
                      : '/portal/verify-membership'
                  )
                }
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#2E7D32] text-white text-xs font-semibold whitespace-nowrap shrink-0"
              >
                {member && !member.mobileVerified && !member.emailVerified ? 'Verify Contact' : 'Verify Membership'}
              </button>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <button
              type="button"
              disabled={ONLINE_SERVICES_TRANSACTIONS_DEFERRED || !isVerified}
              onClick={() => openModal('loan')}
              aria-disabled={ONLINE_SERVICES_TRANSACTIONS_DEFERRED || !isVerified}
              className="text-left rounded-2xl border border-[#C5E1B8] bg-[#EEF7EA] hover:bg-[#E1F1DA] disabled:opacity-55 disabled:hover:bg-[#FAFAFA] disabled:bg-[#FAFAFA] disabled:border-[#E2E5E2] disabled:cursor-not-allowed p-4 transition-colors space-y-2"
            >
              <div className="flex items-center justify-between">
                <Landmark className="w-5 h-5 text-[#2E7D32]" />
                <span className="text-[11px] font-semibold text-[#6B726B]">
                  {ONLINE_SERVICES_TRANSACTIONS_DEFERRED ? 'Unavailable' : 'Loans Dept'}
                </span>
              </div>
              <div>
                <p className="text-sm font-bold text-[#1E241E]">Apply for Loan</p>
                <p className="text-xs text-[#6B726B] mt-0.5">
                  {ONLINE_SERVICES_TRANSACTIONS_DEFERRED
                    ? 'Temporarily unavailable. Use Member Communications for loan inquiries.'
                    : 'Choose a loan product & nominate co-makers to approve inside their accounts.'}
                </p>
              </div>
            </button>

            <button
              type="button"
              disabled={ONLINE_SERVICES_TRANSACTIONS_DEFERRED || !isVerified}
              onClick={() => openModal('withdrawal')}
              aria-disabled={ONLINE_SERVICES_TRANSACTIONS_DEFERRED || !isVerified}
              className="text-left rounded-2xl border border-[#E2E5E2] bg-[#FAFAFA] hover:bg-[#EEF7EA] hover:border-[#6DBE45] disabled:opacity-55 disabled:hover:bg-[#FAFAFA] disabled:hover:border-[#E2E5E2] disabled:cursor-not-allowed p-4 transition-colors space-y-2"
            >
              <div className="flex items-center justify-between">
                <Wallet className="w-5 h-5 text-[#2E7D32]" />
                <span className="text-[11px] font-semibold text-[#6B726B]">
                  {ONLINE_SERVICES_TRANSACTIONS_DEFERRED ? 'Unavailable' : 'Collection'}
                </span>
              </div>
              <div>
                <p className="text-sm font-bold text-[#1E241E]">Savings Withdrawal</p>
                <p className="text-xs text-[#6B726B] mt-0.5">
                  {ONLINE_SERVICES_TRANSACTIONS_DEFERRED
                    ? 'Temporarily unavailable. Contact Collection via Member Communications.'
                    : 'Withdraw from Savings, Share Capital, or Time Deposit with remittance tracking.'}
                </p>
              </div>
            </button>

            <button
              type="button"
              disabled={ONLINE_SERVICES_TRANSACTIONS_DEFERRED || !isVerified}
              onClick={() => openModal('sukli')}
              aria-disabled={ONLINE_SERVICES_TRANSACTIONS_DEFERRED || !isVerified}
              className="text-left rounded-2xl border border-[#E2E5E2] bg-[#FAFAFA] hover:bg-[#EEF7EA] hover:border-[#6DBE45] disabled:opacity-55 disabled:hover:bg-[#FAFAFA] disabled:hover:border-[#E2E5E2] disabled:cursor-not-allowed p-4 transition-colors space-y-2"
            >
              <div className="flex items-center justify-between">
                <Coins className="w-5 h-5 text-[#2E7D32]" />
                <span className="text-[11px] font-semibold text-[#6B726B]">
                  {ONLINE_SERVICES_TRANSACTIONS_DEFERRED ? 'Unavailable' : 'Collection'}
                </span>
              </div>
              <div>
                <p className="text-sm font-bold text-[#1E241E]">Sukli / Excess Refund</p>
                <p className="text-xs text-[#6B726B] mt-0.5">
                  {ONLINE_SERVICES_TRANSACTIONS_DEFERRED
                    ? 'Temporarily unavailable. Contact Collection via Member Communications.'
                    : 'Request your excess payroll deduction refund and receive confirmation in chat.'}
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('/portal/dormitel')}
              className="text-left rounded-2xl border border-[#E2E5E2] bg-[#FAFAFA] hover:bg-[#EEF7EA] hover:border-[#6DBE45] p-4 transition-colors space-y-2"
            >
              <div className="flex items-center justify-between">
                <BedDouble className="w-5 h-5 text-[#2E7D32]" />
                <span className="text-[11px] font-semibold text-[#2E7D32]">
                  {isVerified ? 'Member Rate' : 'Hospitality'}
                </span>
              </div>
              <div>
                <p className="text-sm font-bold text-[#1E241E]">QPSTEMPC Dormitel</p>
                <p className="text-xs text-[#6B726B] mt-0.5">
                  Reserve Lucena City rooms for seminars, trainings, or cooperative visits.
                </p>
              </div>
            </button>
          </div>
        </section>

        {bannerMessage && (
          <div className="rounded-2xl bg-[#EEF7EA] border border-[#C5E1B8] p-4 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-medium text-[#1E241E]">
              <CheckCircle2 className="w-4 h-4 text-[#2E7D32] shrink-0" />
              <span>{bannerMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setBannerMessage('')}
              aria-label="Dismiss notice"
              className="text-[#375A39] hover:text-[#1E241E]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {error && <ErrorBanner message={error} onRetry={loadAll} />}

        {/* Tabs: My Applications | Co-Maker Approvals */}
        <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-white border border-[#E2E5E2]">
          <button
            type="button"
            onClick={() => setTab('applications')}
            className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
              tab === 'applications'
                ? 'bg-[#EEF7EA] text-[#2E7D32]'
                : 'text-[#6B726B] hover:text-[#1E241E]'
            }`}
          >
            <span>My Applications</span>
            <span className="font-mono text-xs tabular-nums">({applications.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('comakers')}
            className={`min-h-[44px] rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-2 transition-colors ${
              tab === 'comakers'
                ? 'bg-[#EEF7EA] text-[#2E7D32]'
                : 'text-[#6B726B] hover:text-[#1E241E]'
            }`}
          >
            <Handshake className="w-4 h-4" />
            <span>Co-Maker Approvals</span>
            {pendingComakers.length > 0 && (
              <span className="font-mono text-xs font-bold text-[#B45309] tabular-nums">
                ({pendingComakers.length} pending)
              </span>
            )}
          </button>
        </div>

        {loading ? (
          <LoadingRows rows={4} />
        ) : tab === 'comakers' ? (
          /* CO-MAKER APPROVALS INBOX */
          <section className="space-y-3">
            {comakerRequests.length === 0 ? (
              <div className="rounded-2xl bg-white border border-[#E2E5E2] p-6">
                <EmptyState
                  title="No co-maker records"
                  description={
                    ONLINE_SERVICES_TRANSACTIONS_DEFERRED
                      ? 'Existing co-maker records remain preserved here for reference. Online co-maker actions are temporarily unavailable.'
                      : 'When a fellow verified QPSTEMPC member selects you as a co-maker on a loan application, it will appear here for your digital approval or decline.'
                  }
                />
              </div>
            ) : (
              comakerRequests.map((req) => (
                <div
                  key={req.comakerRowId}
                  className="rounded-2xl bg-white border border-[#E2E5E2] p-5 space-y-4 shadow-sm"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div>
                      <div className="flex items-center gap-2 text-xs text-[#6B726B]">
                        <span className="font-mono font-semibold text-[#2E7D32]">{req.referenceCode}</span>
                        <span>·</span>
                        <span>Co-Maker Slot #{req.slotNumber}</span>
                        <span>·</span>
                        <span>{formatDateTime(req.requestedAt)}</span>
                      </div>
                      <h3 className="font-display text-base font-bold text-[#1E241E] mt-1">
                        {req.borrowerName}
                      </h3>
                      <p className="text-xs text-[#6B726B]">
                        {req.borrowerBranch} · Membership Ref:{' '}
                        <span className="font-mono">{req.borrowerMaskedMembershipNumber}</span>
                      </p>
                    </div>
                    <StatusIndicator status={req.comakerStatus} />
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 rounded-xl bg-[#FAFAFA] border border-[#ECEEEC] p-3.5 text-xs">
                    <div>
                      <p className="text-[#6B726B]">Loan Product</p>
                      <p className="font-semibold text-[#1E241E] mt-0.5">{req.productName}</p>
                    </div>
                    <div>
                      <p className="text-[#6B726B]">Requested Amount</p>
                      <p className="font-mono font-bold text-[#1E241E] tabular-nums mt-0.5">
                        {formatPhp(req.requestedAmount)}
                      </p>
                    </div>
                    <div>
                      <p className="text-[#6B726B]">Term</p>
                      <p className="font-mono font-semibold text-[#1E241E] mt-0.5">
                        {req.termMonths} months
                      </p>
                    </div>
                    <div>
                      <p className="text-[#6B726B]">Co-Makers</p>
                      <p className="font-mono font-semibold text-[#1E241E] mt-0.5">
                        {req.approvedComakerCount}/{req.requiredComakerCount} approved
                      </p>
                    </div>
                  </div>

                  {req.purpose && (
                    <p className="text-xs text-[#424242]">
                      <span className="font-semibold text-[#1E241E]">Purpose:</span> {req.purpose}
                    </p>
                  )}

                  {req.comakerStatus === 'pending' ? (
                    ONLINE_SERVICES_TRANSACTIONS_DEFERRED ? (
                      <p className="text-xs text-[#78350F] bg-[#FFFBEB] border border-[#FDE68A] rounded-xl px-3.5 py-2.5">
                        Co-maker approval actions are temporarily unavailable. This existing record remains preserved; contact QPSTEMPC through Member Communications for assistance.
                      </p>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2.5 pt-1">
                        <button
                          type="button"
                          onClick={() => {
                            setDecideTarget(req);
                            setDecideConsent(false);
                            setDecideNote('');
                            setDecideError('');
                          }}
                          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#2E7D32] text-white text-xs font-semibold hover:bg-[#246628] inline-flex items-center gap-1.5"
                        >
                          <UserCheck className="w-4 h-4" />
                          <span>Review &amp; Respond</span>
                        </button>
                      </div>
                    )
                  ) : (
                    <p className="text-xs text-[#6B726B]">
                      Responded {req.decidedAt ? formatDateTime(req.decidedAt) : ''}
                      {req.decisionNote ? ` · Note: "${req.decisionNote}"` : ''}
                    </p>
                  )}
                </div>
              ))
            )}
          </section>
        ) : (
          /* MY APPLICATIONS TRACKER */
          <section className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              {[
                { id: 'all', label: 'All' },
                { id: 'loan', label: 'Loans' },
                { id: 'savings_withdrawal', label: 'Withdrawals' },
                { id: 'sukli_refund', label: 'Sukli Refunds' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setTypeFilter(f.id)}
                  className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    typeFilter === f.id
                      ? 'bg-[#2E7D32] text-white'
                      : 'bg-white border border-[#E2E5E2] text-[#424242] hover:bg-[#F5F5F5]'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            {filteredApplications.length === 0 ? (
              <div className="rounded-2xl bg-white border border-[#E2E5E2] p-6">
                <EmptyState
                  title="No saved application records"
                  description={
                    ONLINE_SERVICES_TRANSACTIONS_DEFERRED
                      ? 'Existing transaction records remain preserved here for read-only reference. For new assistance, please contact QPSTEMPC through Member Communications.'
                      : 'Choose Apply for Loan, Savings Withdrawal, or Sukli Refund above to submit your first tracked request.'
                  }
                />
              </div>
            ) : (
              filteredApplications.map((app) => {
                const activeComakers = app.comakers.filter((c) => c.status !== 'replaced');
                return (
                  <div
                    key={app.id}
                    className="rounded-2xl bg-white border border-[#E2E5E2] p-5 space-y-3.5 shadow-sm"
                  >
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#6B726B]">
                          <span className="font-mono font-bold text-[#2E7D32]">{app.referenceCode}</span>
                          <span>·</span>
                          <span>{app.departmentName}</span>
                          <span>·</span>
                          <span>{formatDateTime(app.createdAt)}</span>
                        </div>
                        <h3 className="font-display text-base font-bold text-[#1E241E] mt-1">
                          {app.productName}
                        </h3>
                        <p className="text-xs text-[#424242] mt-0.5">
                          {app.requestedAmount > 0 && (
                            <span className="font-mono font-semibold tabular-nums text-[#1E241E]">
                              {formatPhp(app.requestedAmount)}
                            </span>
                          )}
                          {app.termMonths > 0 && ` · ${app.termMonths} mos`}
                          {app.payoutMethod && ` · ${app.payoutMethod}`}
                        </p>
                      </div>
                      <StatusIndicator status={app.status} />
                    </div>

                    {/* Co-maker progress bar for loans */}
                    {app.serviceType === 'loan' && app.requiredComakerCount > 0 && (
                      <div className="rounded-xl bg-[#FAFAFA] border border-[#ECEEEC] p-3.5 space-y-2.5">
                        <div className="flex items-center justify-between text-xs">
                          <span className="font-semibold text-[#1E241E]">
                            Digital Co-Maker Approvals
                          </span>
                          <span className="font-mono font-semibold tabular-nums text-[#2E7D32]">
                            {app.approvedComakerCount} / {app.requiredComakerCount} Approved
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {activeComakers.map((cm) => (
                            <div
                              key={cm.id}
                              className="rounded-lg bg-white border border-[#E2E5E2] p-2.5 flex items-center justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <p className="text-xs font-semibold text-[#1E241E] truncate">
                                  #{cm.slotNumber} · {cm.comakerName}
                                </p>
                                <p className="text-[11px] text-[#6B726B] truncate">
                                  {cm.comakerBranch}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <StatusIndicator status={cm.status} />
                                {!ONLINE_SERVICES_TRANSACTIONS_DEFERRED &&
                                  ['pending', 'declined'].includes(cm.status) &&
                                  ['awaiting_comakers', 'submitted', 'needs_documents'].includes(app.status) && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setReplaceTarget({
                                          applicationId: app.id,
                                          referenceCode: app.referenceCode,
                                          comakerRowId: cm.id,
                                          slotNumber: cm.slotNumber,
                                        })
                                      }
                                      className="px-2 py-1 rounded-md border border-[#DCDCDC] text-[11px] font-semibold text-[#2E7D32] hover:bg-[#EEF7EA]"
                                    >
                                      Replace
                                    </button>
                                  )}
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {app.staffRemarks && (
                      <p className="text-xs text-[#375A39] bg-[#EEF7EA] border border-[#C5E1B8] rounded-xl px-3.5 py-2.5">
                        <span className="font-semibold">Staff Update:</span> {app.staffRemarks}
                      </p>
                    )}

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => setDetailId(app.id)}
                        className="min-h-[40px] px-3.5 py-1.5 rounded-xl border border-[#DCDCDC] bg-white text-xs font-semibold text-[#1E241E] hover:bg-[#F5F5F5]"
                      >
                        View Details &amp; Timeline
                      </button>
                      {app.linkedConversationId && (
                        <button
                          type="button"
                          onClick={() => onNavigate(`/portal/conversations/${app.linkedConversationId}`)}
                          className="min-h-[40px] px-3.5 py-1.5 rounded-xl bg-[#EEF7EA] text-[#2E7D32] text-xs font-semibold hover:bg-[#E1F1DA] inline-flex items-center gap-1.5"
                        >
                          <MessageSquare className="w-3.5 h-3.5" />
                          <span>Open Linked Chat</span>
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </section>
        )}
      </div>

      {/* ===================================================================== */}
      {/* MODAL 1: LOAN APPLICATION + CO-MAKER PICKER                           */}
      {/* ===================================================================== */}
      {!ONLINE_SERVICES_TRANSACTIONS_DEFERRED && activeModal === 'loan' && catalog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Apply for a Cooperative Loan"
          className="fixed inset-0 z-50 bg-black/45 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
        >
          <div className="w-full sm:max-w-xl bg-white rounded-t-3xl sm:rounded-3xl border border-[#E2E5E2] max-h-[92vh] overflow-y-auto shadow-xl">
            <div className="sticky top-0 bg-white border-b border-[#ECEEEC] px-5 py-4 flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-bold text-[#1E241E]">Apply for a Cooperative Loan</h2>
                <p className="text-xs text-[#6B726B]">Routed directly to QPSTEMPC Loans Department</p>
              </div>
              <button
                type="button"
                aria-label="Close loan application dialog"
                onClick={() => setActiveModal(null)}
                className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-[#F5F5F5] flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmitLoan} className="p-5 space-y-4">
              {formError && <ErrorBanner message={formError} />}

              <div>
                <label className={labelClass}>Loan Product *</label>
                <select
                  value={loanProductId}
                  onChange={(e) => {
                    const nextId = e.target.value;
                    setLoanProductId(nextId);
                    const prod = catalog.loanProducts.find((p) => p.productId === nextId);
                    if (prod?.allowedTermsMonths?.length) {
                      setLoanTerm(String(prod.allowedTermsMonths[0]));
                    }
                  }}
                  className={inputClass}
                >
                  {catalog.loanProducts.map((p) => (
                    <option key={p.productId} value={p.productId}>
                      {p.name}
                    </option>
                  ))}
                </select>
                {selectedLoanProduct && (
                  <p className="text-[11px] text-[#375A39] mt-1">
                    {selectedLoanProduct.comakerRuleNote} (Range: {formatPhp(selectedLoanProduct.minAmount)} –{' '}
                    {formatPhp(selectedLoanProduct.maxAmount)})
                  </p>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className={labelClass}>Requested Loan Amount (PHP) *</label>
                  <input
                    type="number"
                    required
                    min={selectedLoanProduct?.minAmount || 1000}
                    max={selectedLoanProduct?.maxAmount || 1000000}
                    step="500"
                    value={loanAmount}
                    onChange={(e) => setLoanAmount(e.target.value)}
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className={labelClass}>Repayment Term (Months) *</label>
                  <select
                    value={loanTerm}
                    onChange={(e) => setLoanTerm(e.target.value)}
                    className={inputClass}
                  >
                    {(selectedLoanProduct?.allowedTermsMonths || [6, 12, 24, 36]).map((m) => (
                      <option key={m} value={m}>
                        {m} months
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className={labelClass}>Loan Purpose *</label>
                <input
                  type="text"
                  required
                  value={loanPurpose}
                  onChange={(e) => setLoanPurpose(e.target.value)}
                  placeholder="e.g., Tuition fees, home repair, medical assistance"
                  className={inputClass}
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className={labelClass}>Preferred Release Channel *</label>
                  <select
                    value={loanPayoutMethod}
                    onChange={(e) => setLoanPayoutMethod(e.target.value)}
                    className={inputClass}
                  >
                    {catalog.payoutMethods.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Employee Number</label>
                  <input
                    type="text"
                    value={loanEmpNo}
                    onChange={(e) => setLoanEmpNo(e.target.value)}
                    placeholder="Optional DepEd Employee No."
                    className={inputClass}
                  />
                </div>
              </div>

              <div>
                <label className={labelClass}>Account Name / Release Details (Never enter PINs)</label>
                <input
                  type="text"
                  value={loanPayoutDetails}
                  onChange={(e) => setLoanPayoutDetails(e.target.value)}
                  placeholder="e.g., LandBank Account Name & Number or Preferred Branch"
                  className={inputClass}
                />
              </div>

              {/* Privacy-Safe Co-Maker Selector */}
              {requiredComakers > 0 && (
                <div className="rounded-2xl bg-[#FAFAFA] border border-[#E2E5E2] p-4 space-y-3">
                  <div className="flex items-center justify-between">
                    <p className="text-xs font-bold text-[#1E241E]">
                      Select {requiredComakers} Verified Co-Maker(s) *
                    </p>
                    <span className="font-mono text-xs text-[#2E7D32] font-semibold">
                      {selectedComakers.length} / {requiredComakers} selected
                    </span>
                  </div>
                  <p className="text-[11px] text-[#6B726B]">
                    Search active verified QPSTEMPC members by name or membership number. Each selected co-maker will receive an approval prompt inside their account.
                  </p>

                  {selectedComakers.length > 0 && (
                    <div className="space-y-1.5">
                      {selectedComakers.map((cm, idx) => (
                        <div
                          key={cm.id}
                          className="flex items-center justify-between rounded-xl bg-[#EEF7EA] border border-[#C5E1B8] px-3 py-2 text-xs"
                        >
                          <div>
                            <span className="font-semibold text-[#1E241E]">
                              Co-Maker #{idx + 1}: {cm.fullName}
                            </span>
                            <span className="text-[#375A39] ml-2">
                              {cm.branchOrOffice} · {cm.maskedMembershipNumber}
                            </span>
                          </div>
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedComakers((prev) => prev.filter((item) => item.id !== cm.id))
                            }
                            className="text-[#B91C1C] font-semibold hover:underline ml-2"
                          >
                            Remove
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  {selectedComakers.length < requiredComakers && (
                    <div className="space-y-2">
                      <div className="relative">
                        <Search className="w-4 h-4 text-[#8A948A] absolute left-3 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={comakerSearch}
                          onChange={(e) => setComakerSearch(e.target.value)}
                          placeholder="Type at least 2 characters of co-maker name or member ref..."
                          className={`${inputClass} pl-9`}
                        />
                      </div>
                      {comakerSearchResults.length > 0 && (
                        <div className="rounded-xl border border-[#E2E5E2] bg-white divide-y divide-[#ECEEEC] max-h-44 overflow-y-auto">
                          {comakerSearchResults
                            .filter((r) => !selectedComakers.some((s) => s.id === r.id))
                            .map((r) => (
                              <button
                                key={r.id}
                                type="button"
                                onClick={() => {
                                  setSelectedComakers((prev) => [...prev, r]);
                                  setComakerSearch('');
                                  setComakerSearchResults([]);
                                }}
                                className="w-full text-left px-3 py-2.5 hover:bg-[#EEF7EA] flex items-center justify-between text-xs"
                              >
                                <div>
                                  <p className="font-semibold text-[#1E241E]">{r.fullName}</p>
                                  <p className="text-[11px] text-[#6B726B]">
                                    {r.branchOrOffice} · {r.maskedMembershipNumber}
                                  </p>
                                </div>
                                <span className="text-[#2E7D32] font-semibold">Select</span>
                              </button>
                            ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className={labelClass}>Supporting Documents (Latest Payslip / Valid ID)</label>
                <label className="mt-1 flex items-center justify-center gap-2 rounded-xl border border-dashed border-[#C5E1B8] bg-[#F7FCF5] px-4 py-3 text-xs font-semibold text-[#2E7D32] cursor-pointer hover:bg-[#EEF7EA]">
                  <FileUp className="w-4 h-4" />
                  <span>Attach PDF / JPG / PNG ({loanFiles.length}/4)</span>
                  <input
                    type="file"
                    multiple
                    accept=".pdf,.png,.jpg,.jpeg"
                    onChange={(e) => {
                      const picked = Array.from(e.target.files || []);
                      setLoanFiles((prev) => [...prev, ...picked].slice(0, 4));
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </label>
                {loanFiles.length > 0 && (
                  <div className="mt-2 space-y-1">
                    {loanFiles.map((f, i) => (
                      <div key={i} className="flex items-center justify-between text-xs text-[#424242]">
                        <span className="truncate">{f.name}</span>
                        <button
                          type="button"
                          onClick={() => setLoanFiles((prev) => prev.filter((_, idx) => idx !== i))}
                          className="text-[#B91C1C] ml-2"
                        >
                          Remove
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div>
                <label className={labelClass}>Additional Notes (Optional)</label>
                <textarea
                  rows={2}
                  value={loanNotes}
                  onChange={(e) => setLoanNotes(e.target.value)}
                  className={inputClass}
                />
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-[#ECEEEC]">
                <button
                  type="button"
                  onClick={() => setActiveModal(null)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[#DCDCDC] text-xs font-semibold text-[#424242]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formBusy}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#2E7D32] text-white text-xs font-semibold hover:bg-[#246628] disabled:opacity-60"
                >
                  {formBusy ? 'Submitting...' : 'Submit Loan Application'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 2: SAVINGS WITHDRAWAL                                           */}
      {/* ===================================================================== */}
      {!ONLINE_SERVICES_TRANSACTIONS_DEFERRED && activeModal === 'withdrawal' && catalog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Savings Withdrawal Request"
          className="fixed inset-0 z-50 bg-black/45 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
        >
          <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl border border-[#E2E5E2] max-h-[92vh] overflow-y-auto shadow-xl">
            <div className="sticky top-0 bg-white border-b border-[#ECEEEC] px-5 py-4 flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-bold text-[#1E241E]">Savings Withdrawal Request</h2>
                <p className="text-xs text-[#6B726B]">Routed to Collection with one-click remittance confirmation</p>
              </div>
              <button
                type="button"
                aria-label="Close savings withdrawal dialog"
                onClick={() => setActiveModal(null)}
                className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-[#F5F5F5] flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitWithdrawal} className="p-5 space-y-4">
              {formError && <ErrorBanner message={formError} />}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className={labelClass}>Source Account *</label>
                  <select
                    value={wdlSource}
                    onChange={(e) => setWdlSource(e.target.value)}
                    className={inputClass}
                  >
                    {catalog.withdrawalSources.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Withdrawal Amount (PHP) *</label>
                  <input
                    type="number"
                    required
                    min={100}
                    step="50"
                    value={wdlAmount}
                    onChange={(e) => setWdlAmount(e.target.value)}
                    placeholder="e.g., 5000"
                    className={`${inputClass} font-mono`}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className={labelClass}>Payout Option *</label>
                  <select
                    value={wdlPayoutMethod}
                    onChange={(e) => setWdlPayoutMethod(e.target.value)}
                    className={inputClass}
                  >
                    {catalog.payoutMethods.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Branch (if Pickup)</label>
                  <select
                    value={wdlBranch}
                    onChange={(e) => setWdlBranch(e.target.value)}
                    className={inputClass}
                  >
                    {catalog.branches.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className={labelClass}>Recipient / Account Details (Never enter PINs)</label>
                <input
                  type="text"
                  value={wdlPayoutDetails}
                  onChange={(e) => setWdlPayoutDetails(e.target.value)}
                  placeholder="e.g., GCash 0917-xxx-xxxx / LandBank Account Name & Number"
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Employee Number</label>
                <input
                  type="text"
                  value={wdlEmpNo}
                  onChange={(e) => setWdlEmpNo(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Valid ID / Passbook Photo (Optional)</label>
                <label className="mt-1 flex items-center justify-center gap-2 rounded-xl border border-dashed border-[#C5E1B8] bg-[#F7FCF5] px-4 py-3 text-xs font-semibold text-[#2E7D32] cursor-pointer">
                  <FileUp className="w-4 h-4" />
                  <span>Attach File ({wdlFiles.length}/3)</span>
                  <input
                    type="file"
                    multiple
                    accept=".pdf,.png,.jpg,.jpeg"
                    onChange={(e) => {
                      setWdlFiles((prev) => [...prev, ...Array.from(e.target.files || [])].slice(0, 3));
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </label>
              </div>
              <div>
                <label className={labelClass}>Notes (Optional)</label>
                <textarea
                  rows={2}
                  value={wdlNotes}
                  onChange={(e) => setWdlNotes(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-[#ECEEEC]">
                <button
                  type="button"
                  onClick={() => setActiveModal(null)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[#DCDCDC] text-xs font-semibold text-[#424242]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formBusy}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#2E7D32] text-white text-xs font-semibold hover:bg-[#246628] disabled:opacity-60"
                >
                  {formBusy ? 'Submitting...' : 'Submit Withdrawal Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 3: SUKLI REFUND                                                 */}
      {/* ===================================================================== */}
      {!ONLINE_SERVICES_TRANSACTIONS_DEFERRED && activeModal === 'sukli' && catalog && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Excess Payment Refund (Sukli)"
          className="fixed inset-0 z-50 bg-black/45 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
        >
          <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl border border-[#E2E5E2] max-h-[92vh] overflow-y-auto shadow-xl">
            <div className="sticky top-0 bg-white border-b border-[#ECEEEC] px-5 py-4 flex items-center justify-between">
              <div>
                <h2 className="font-display text-lg font-bold text-[#1E241E]">
                  Excess Payment Refund (Sukli)
                </h2>
                <p className="text-xs text-[#6B726B]">Tracked directly with QPSTEMPC Collection</p>
              </div>
              <button
                type="button"
                aria-label="Close Sukli refund dialog"
                onClick={() => setActiveModal(null)}
                className="min-h-[40px] min-w-[40px] rounded-xl hover:bg-[#F5F5F5] flex items-center justify-center"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleSubmitSukli} className="p-5 space-y-4">
              {formError && <ErrorBanner message={formError} />}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className={labelClass}>Payroll Month / Period *</label>
                  <input
                    type="text"
                    required
                    value={sukliPeriod}
                    onChange={(e) => setSukliPeriod(e.target.value)}
                    placeholder="e.g., October 2026 Payroll"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Employee Number *</label>
                  <input
                    type="text"
                    required
                    value={sukliEmpNo}
                    onChange={(e) => setSukliEmpNo(e.target.value)}
                    placeholder="DepEd Employee No."
                    className={inputClass}
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className={labelClass}>Estimated Excess (PHP, Optional)</label>
                  <input
                    type="number"
                    min={0}
                    step="10"
                    value={sukliAmount}
                    onChange={(e) => setSukliAmount(e.target.value)}
                    placeholder="0.00"
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className={labelClass}>Remittance Option *</label>
                  <select
                    value={sukliPayoutMethod}
                    onChange={(e) => setSukliPayoutMethod(e.target.value)}
                    className={inputClass}
                  >
                    {catalog.payoutMethods.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className={labelClass}>Account / Remittance Details</label>
                  <input
                    type="text"
                    value={sukliPayoutDetails}
                    onChange={(e) => setSukliPayoutDetails(e.target.value)}
                    placeholder="Recipient Name / Account No."
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Pickup Branch (if Cash)</label>
                  <select
                    value={sukliBranch}
                    onChange={(e) => setSukliBranch(e.target.value)}
                    className={inputClass}
                  >
                    {catalog.branches.map((b) => (
                      <option key={b} value={b}>
                        {b}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <label className={labelClass}>Payslip / Deduction Proof (Optional)</label>
                <label className="mt-1 flex items-center justify-center gap-2 rounded-xl border border-dashed border-[#C5E1B8] bg-[#F7FCF5] px-4 py-3 text-xs font-semibold text-[#2E7D32] cursor-pointer">
                  <FileUp className="w-4 h-4" />
                  <span>Attach Payslip ({sukliFiles.length}/3)</span>
                  <input
                    type="file"
                    multiple
                    accept=".pdf,.png,.jpg,.jpeg"
                    onChange={(e) => {
                      setSukliFiles((prev) => [...prev, ...Array.from(e.target.files || [])].slice(0, 3));
                      e.target.value = '';
                    }}
                    className="hidden"
                  />
                </label>
              </div>
              <div>
                <label className={labelClass}>Notes (Optional)</label>
                <textarea
                  rows={2}
                  value={sukliNotes}
                  onChange={(e) => setSukliNotes(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-[#ECEEEC]">
                <button
                  type="button"
                  onClick={() => setActiveModal(null)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[#DCDCDC] text-xs font-semibold text-[#424242]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={formBusy}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#2E7D32] text-white text-xs font-semibold hover:bg-[#246628] disabled:opacity-60"
                >
                  {formBusy ? 'Submitting...' : 'Submit Sukli Request'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 4: CO-MAKER APPROVAL / DECLINE WITH DIGITAL UNDERTAKING         */}
      {/* ===================================================================== */}
      {!ONLINE_SERVICES_TRANSACTIONS_DEFERRED && decideTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Co-Maker Decision"
          className="fixed inset-0 z-50 bg-black/45 flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-lg bg-white rounded-t-3xl sm:rounded-3xl border border-[#E2E5E2] p-5 sm:p-6 space-y-4 shadow-xl">
            <div className="flex items-start justify-between">
              <div>
                <p className="font-mono text-xs font-semibold text-[#2E7D32]">
                  {decideTarget.referenceCode} · Slot #{decideTarget.slotNumber}
                </p>
                <h2 className="font-display text-lg font-bold text-[#1E241E]">
                  Co-Maker Decision for {decideTarget.borrowerName}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close co-maker decision dialog"
                onClick={() => setDecideTarget(null)}
                className="min-h-[36px] min-w-[36px] rounded-xl hover:bg-[#F5F5F5] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {decideError && <ErrorBanner message={decideError} />}

            <div className="rounded-2xl bg-[#FAFAFA] border border-[#E2E5E2] p-4 text-xs space-y-1.5">
              <p>
                <span className="text-[#6B726B]">Loan Product:</span>{' '}
                <strong className="text-[#1E241E]">{decideTarget.productName}</strong>
              </p>
              <p>
                <span className="text-[#6B726B]">Requested Amount:</span>{' '}
                <strong className="font-mono text-[#1E241E]">
                  {formatPhp(decideTarget.requestedAmount)}
                </strong>{' '}
                for <strong className="font-mono">{decideTarget.termMonths} months</strong>
              </p>
              {decideTarget.purpose && (
                <p>
                  <span className="text-[#6B726B]">Purpose:</span> {decideTarget.purpose}
                </p>
              )}
            </div>

            <label className="flex items-start gap-3 rounded-2xl bg-[#EEF7EA] border border-[#C5E1B8] p-4 cursor-pointer">
              <input
                type="checkbox"
                checked={decideConsent}
                onChange={(e) => setDecideConsent(e.target.checked)}
                className="mt-0.5 w-4 h-4 accent-[#2E7D32]"
              />
              <span className="text-xs text-[#1E241E] leading-relaxed">
                <strong>Co-Maker Undertaking:</strong> I voluntarily agree to serve as Co-Maker #
                {decideTarget.slotNumber} for {decideTarget.borrowerName}&apos;s loan application (
                {formatPhp(decideTarget.requestedAmount)}). I understand my joint and solidary obligation under QPSTEMPC credit policies, and this digital confirmation is permanently audited.
              </span>
            </label>

            <div>
              <label className={labelClass}>Optional Remarks / Reason (if declining)</label>
              <input
                type="text"
                value={decideNote}
                onChange={(e) => setDecideNote(e.target.value)}
                placeholder="Optional short note..."
                className={inputClass}
              />
            </div>

            <div className="flex flex-col sm:flex-row justify-end gap-2 pt-2 border-t border-[#ECEEEC]">
              <button
                type="button"
                disabled={decideBusy}
                onClick={() => void handleComakerDecision('declined')}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-[#FECACA] bg-[#FEF2F2] text-[#B91C1C] text-xs font-semibold hover:bg-[#FEE2E2] inline-flex items-center justify-center gap-1.5"
              >
                <UserX className="w-4 h-4" />
                <span>Decline Request</span>
              </button>
              <button
                type="button"
                disabled={decideBusy}
                onClick={() => void handleComakerDecision('approved')}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[#2E7D32] text-white text-xs font-semibold hover:bg-[#246628] disabled:opacity-60 inline-flex items-center justify-center gap-1.5"
              >
                <UserCheck className="w-4 h-4" />
                <span>{decideBusy ? 'Recording...' : 'Approve as Co-Maker'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 5: REPLACE CO-MAKER                                             */}
      {/* ===================================================================== */}
      {!ONLINE_SERVICES_TRANSACTIONS_DEFERRED && replaceTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Select Replacement Co-Maker"
          className="fixed inset-0 z-50 bg-black/45 flex items-end sm:items-center justify-center p-0 sm:p-4"
        >
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl border border-[#E2E5E2] p-5 space-y-4 shadow-xl">
            <div className="flex items-start justify-between">
              <div>
                <p className="font-mono text-xs text-[#2E7D32] font-semibold">
                  {replaceTarget.referenceCode} · Slot #{replaceTarget.slotNumber}
                </p>
                <h2 className="font-display text-base font-bold text-[#1E241E]">
                  Select Replacement Co-Maker
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close replacement co-maker dialog"
                onClick={() => setReplaceTarget(null)}
                className="min-h-[36px] min-w-[36px] rounded-xl hover:bg-[#F5F5F5] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="relative">
              <Search className="w-4 h-4 text-[#8A948A] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={replaceQuery}
                onChange={(e) => setReplaceQuery(e.target.value)}
                placeholder="Search verified member by name or ref..."
                className={`${inputClass} pl-9`}
              />
            </div>
            <div className="max-h-56 overflow-y-auto divide-y divide-[#ECEEEC] rounded-xl border border-[#E2E5E2]">
              {replaceResults.length === 0 ? (
                <p className="p-4 text-xs text-[#6B726B] text-center">
                  Type at least 2 characters to find an active verified co-maker.
                </p>
              ) : (
                replaceResults.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    disabled={replaceBusy}
                    onClick={() => void handleReplaceComaker(m)}
                    className="w-full text-left px-3.5 py-3 hover:bg-[#EEF7EA] flex items-center justify-between text-xs"
                  >
                    <div>
                      <p className="font-semibold text-[#1E241E]">{m.fullName}</p>
                      <p className="text-[11px] text-[#6B726B]">
                        {m.branchOrOffice} · {m.maskedMembershipNumber}
                      </p>
                    </div>
                    <span className="font-semibold text-[#2E7D32]">Assign</span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* MODAL 6: APPLICATION DETAIL & TIMELINE                                */}
      {/* ===================================================================== */}
      {detailId !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Application Details"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDetailId(null);
          }}
          className="fixed inset-0 z-50 bg-black/45 flex items-end sm:items-center justify-center p-0 sm:p-4 overflow-y-auto"
        >
          <div className="w-full sm:max-w-xl bg-white rounded-t-3xl sm:rounded-3xl border border-[#E2E5E2] max-h-[90vh] overflow-y-auto shadow-xl p-5 sm:p-6 space-y-4">
            <div className="flex items-start justify-between">
              <div>
                <p className="font-mono text-xs font-semibold text-[#2E7D32]">
                  {detailData?.application.referenceCode || 'Loading...'}
                </p>
                <h2 className="font-display text-lg font-bold text-[#1E241E]">
                  {detailData?.application.productName || 'Application Details'}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close application details dialog"
                onClick={() => setDetailId(null)}
                className="min-h-[36px] min-w-[36px] rounded-xl hover:bg-[#F5F5F5] flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {detailLoading || !detailData ? (
              <LoadingRows rows={4} />
            ) : (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-[#FAFAFA] border border-[#E2E5E2] p-4">
                  <div>
                    <p className="text-xs text-[#6B726B]">Amount / Terms</p>
                    <p className="font-mono text-base font-bold text-[#1E241E] tabular-nums">
                      {detailData.application.requestedAmount > 0
                        ? formatPhp(detailData.application.requestedAmount)
                        : 'Pending verification'}
                      {detailData.application.termMonths > 0
                        ? ` · ${detailData.application.termMonths} mos`
                        : ''}
                    </p>
                    <p className="text-xs text-[#6B726B] mt-0.5">
                      {detailData.application.payoutMethod}
                      {detailData.application.payoutDetails
                        ? ` · ${detailData.application.payoutDetails}`
                        : ''}
                    </p>
                  </div>
                  <StatusIndicator status={detailData.application.status} />
                </div>

                {detailData.attachments.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-[#1E241E]">Uploaded Documents</p>
                    {detailData.attachments.map((att) => (
                      <div
                        key={att.id}
                        className="flex items-center justify-between rounded-xl border border-[#E2E5E2] px-3 py-2 text-xs"
                      >
                        <span className="truncate text-[#1E241E]">
                          {att.document_label}: {att.original_filename}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleDownloadAttachment(att.id)}
                          className="text-[#2E7D32] font-semibold inline-flex items-center gap-1 ml-2 shrink-0"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Download</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[#1E241E]">Status History</p>
                  <div className="divide-y divide-[#ECEEEC] rounded-xl border border-[#E2E5E2] bg-[#FAFAFA] px-3.5">
                    {detailData.history.map((h) => (
                      <div key={h.id} className="py-2.5 text-xs">
                        <p className="text-[#1E241E]">{h.notes}</p>
                        <p className="text-[11px] text-[#6B726B] mt-0.5">
                          {h.actor_name} · {formatDateTime(h.created_at)}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#ECEEEC]">
                  {!ONLINE_SERVICES_TRANSACTIONS_DEFERRED &&
                  ['awaiting_comakers', 'submitted', 'needs_documents'].includes(
                    detailData.application.status
                  ) ? (
                    <button
                      type="button"
                      onClick={() => void handleCancelApp(detailData.application.id)}
                      className="min-h-[40px] px-3.5 py-2 rounded-xl text-xs font-semibold text-[#B91C1C] hover:bg-[#FEF2F2]"
                    >
                      Cancel Application
                    </button>
                  ) : (
                    <span />
                  )}
                  {detailData.application.linkedConversationId && (
                    <button
                      type="button"
                      onClick={() =>
                        onNavigate(`/portal/conversations/${detailData.application.linkedConversationId}`)
                      }
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-[#2E7D32] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Open Department Chat</span>
                    </button>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </MemberShell>
  );
}
