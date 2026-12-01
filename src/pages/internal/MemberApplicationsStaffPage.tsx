import React, { useCallback, useEffect, useState } from 'react';
import {
  Calculator,
  CheckCircle2,
  Coins,
  Download,
  ExternalLink,
  Handshake,
  Landmark,
  Lock,
  MessageSquare,
  RefreshCw,
  Search,
  Send,
  UserPlus,
  Wallet,
  X,
} from 'lucide-react';
import {
  EmptyState,
  ErrorBanner,
  formatDateTime,
  inputClass,
  labelClass,
  LoadingRows,
  StatusIndicator,
} from '../../components/ui/Primitives.tsx';
import { apiDownloadBlob, ApiError, apiGet, apiPatch, apiPost } from '../../lib/api.ts';

interface StaffOverview {
  permissions: {
    canViewMembership: boolean;
    allowedServiceTypes: Array<'loan' | 'savings_withdrawal' | 'sukli_refund'>;
  };
  counts: {
    loansAwaitingComakers: number;
    loansReadyForReview: number;
    withdrawalsPending: number;
    sukliPending: number;
    membershipPending: number;
  };
}

interface StaffComakerSlot {
  id: number;
  slotNumber: number;
  comakerName: string;
  comakerBranch: string;
  maskedMembershipNumber: string;
  status: string;
  consentAccepted: boolean;
  decisionNote: string;
  decidedAt: string | null;
}

interface StaffServiceAppRow {
  id: number;
  reference_code: string;
  service_type: 'loan' | 'savings_withdrawal' | 'sukli_refund';
  member_id: number;
  member_name: string;
  member_code: string;
  membership_number: string;
  member_employee_number: string;
  member_branch: string;
  member_mobile: string;
  department_name: string;
  linked_conversation_id: number | null;
  linked_conversation_code: string | null;
  linked_remittance_id: number | null;
  product_name: string;
  requested_amount: number;
  term_months: number;
  payout_method: string;
  payout_details: string;
  payload: Record<string, unknown>;
  required_comaker_count: number;
  approved_comaker_count: number;
  status: string;
  member_notes: string;
  staff_remarks: string;
  internal_notes: string;
  assigned_user_name: string | null;
  attachment_count?: number;
  created_at: string;
  updated_at: string;
  comakers: StaffComakerSlot[];
}

interface StaffMembershipAppRow {
  id: number;
  reference_code: string;
  full_name: string;
  date_of_birth: string;
  civil_status: string;
  mobile_number: string;
  email: string;
  home_address: string;
  employment_type: string;
  employee_number: string;
  school_or_agency: string;
  monthly_salary: number;
  preferred_branch: string;
  pmes_schedule_pref: string;
  pmes_completed: number;
  beneficiaries_json: string;
  status: string;
  issued_membership_number: string;
  reviewer_remarks: string;
  internal_notes: string;
  assigned_user_name: string | null;
  attachment_count?: number;
  created_at: string;
  updated_at: string;
}

interface AttachmentRow {
  id: number;
  document_label: string;
  original_filename: string;
  mime_type: string;
  file_size: number;
  created_at: string;
}

interface HistoryRow {
  id: number;
  visibility: 'public' | 'internal';
  actor_type: string;
  actor_name: string;
  action: string;
  notes: string;
  created_at: string;
}

function formatPhp(amount: number): string {
  return `₱${Number(amount || 0).toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function MemberApplicationsStaffPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [overview, setOverview] = useState<StaffOverview | null>(null);
  const [activeTab, setActiveTab] = useState<'loan' | 'savings_withdrawal' | 'sukli_refund' | 'membership'>('loan');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');

  const [serviceApps, setServiceApps] = useState<StaffServiceAppRow[]>([]);
  const [membershipApps, setMembershipApps] = useState<StaffMembershipAppRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');

  // Slide-over inspector (Service Application)
  const [selectedServiceId, setSelectedServiceId] = useState<number | null>(null);
  const [serviceDetail, setServiceDetail] = useState<{
    application: StaffServiceAppRow;
    attachments: AttachmentRow[];
    history: HistoryRow[];
  } | null>(null);
  const [svcStatus, setSvcStatus] = useState('');
  const [svcRemarks, setSvcRemarks] = useState('');
  const [svcInternal, setSvcInternal] = useState('');
  const [savingService, setSavingService] = useState(false);

  // One-click Remittance Dispatch Modal
  const [remitOpen, setRemitOpen] = useState(false);
  const [remitVoucher, setRemitVoucher] = useState('');
  const [remitGross, setRemitGross] = useState('');
  const [remitFee, setRemitFee] = useState('0');
  const [remitRefNo, setRemitRefNo] = useState('');
  const [remitRecipient, setRemitRecipient] = useState('');
  const [remitSender, setRemitSender] = useState('QPSTEMPC Treasury / Collection');
  const [remitChannel, setRemitChannel] = useState('');
  const [remitNotes, setRemitNotes] = useState('');
  const [remitBusy, setRemitBusy] = useState(false);

  // Slide-over inspector (Membership Application)
  const [selectedMemId, setSelectedMemId] = useState<number | null>(null);
  const [memDetail, setMemDetail] = useState<{
    application: StaffMembershipAppRow;
    attachments: AttachmentRow[];
    history: HistoryRow[];
  } | null>(null);
  const [memStatus, setMemStatus] = useState('');
  const [memPmesDone, setMemPmesDone] = useState(false);
  const [memIssuedNo, setMemIssuedNo] = useState('');
  const [memRemarks, setMemRemarks] = useState('');
  const [memInternal, setMemInternal] = useState('');
  const [savingMem, setSavingMem] = useState(false);

  const loadOverviewAndQueue = useCallback(async () => {
    setLoading(true);
    try {
      const ov = await apiGet<StaffOverview>('/api/applications/staff/overview', { fresh: true });
      setOverview(ov);

      // Auto-select first permitted tab if current tab isn't allowed
      let resolvedTab = activeTab;
      if (resolvedTab === 'membership' && !ov.permissions.canViewMembership) {
        resolvedTab = ov.permissions.allowedServiceTypes[0] || 'loan';
        setActiveTab(resolvedTab);
      } else if (
        resolvedTab !== 'membership' &&
        !ov.permissions.allowedServiceTypes.includes(resolvedTab)
      ) {
        if (ov.permissions.allowedServiceTypes.length > 0) {
          resolvedTab = ov.permissions.allowedServiceTypes[0];
          setActiveTab(resolvedTab);
        } else if (ov.permissions.canViewMembership) {
          resolvedTab = 'membership';
          setActiveTab('membership');
        }
      }

      const qs = new URLSearchParams();
      if (statusFilter) qs.set('status', statusFilter);
      if (search.trim()) qs.set('q', search.trim());

      if (resolvedTab === 'membership' && ov.permissions.canViewMembership) {
        const res = await apiGet<{ applications: StaffMembershipAppRow[] }>(
          `/api/applications/staff/membership?${qs.toString()}`,
          { fresh: true }
        );
        setMembershipApps(res.applications);
      } else if (ov.permissions.allowedServiceTypes.includes(resolvedTab as 'loan')) {
        qs.set('serviceType', resolvedTab);
        const res = await apiGet<{ applications: StaffServiceAppRow[] }>(
          `/api/applications/staff/service?${qs.toString()}`,
          { fresh: true }
        );
        setServiceApps(res.applications);
      }
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load applications queue.');
    } finally {
      setLoading(false);
    }
  }, [activeTab, search, statusFilter]);

  useEffect(() => {
    void loadOverviewAndQueue();
  }, [loadOverviewAndQueue]);

  const openServiceInspector = async (id: number) => {
    setSelectedServiceId(id);
    setSelectedMemId(null);
    setServiceDetail(null);
    try {
      const res = await apiGet<NonNullable<typeof serviceDetail>>(
        `/api/applications/staff/service/${id}`,
        { fresh: true }
      );
      setServiceDetail(res);
      setSvcStatus(res.application.status);
      setSvcRemarks(res.application.staff_remarks || '');
      setSvcInternal(res.application.internal_notes || '');
      setRemitGross(String(res.application.requested_amount || ''));
      setRemitRecipient(res.application.member_name);
      setRemitChannel(res.application.payout_method || '');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to open application.');
      setSelectedServiceId(null);
    }
  };

  const openMembershipInspector = async (id: number) => {
    setSelectedMemId(id);
    setSelectedServiceId(null);
    setMemDetail(null);
    try {
      const res = await apiGet<NonNullable<typeof memDetail>>(
        `/api/applications/staff/membership/${id}`,
        { fresh: true }
      );
      setMemDetail(res);
      setMemStatus(res.application.status);
      setMemPmesDone(Boolean(res.application.pmes_completed));
      setMemIssuedNo(res.application.issued_membership_number || '');
      setMemRemarks(res.application.reviewer_remarks || '');
      setMemInternal(res.application.internal_notes || '');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to open membership application.');
      setSelectedMemId(null);
    }
  };

  const handleSaveServiceStatus = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedServiceId) return;
    setSavingService(true);
    setError('');
    try {
      await apiPatch(`/api/applications/staff/service/${selectedServiceId}`, {
        status: svcStatus,
        staffRemarks: svcRemarks,
        internalNotes: svcInternal,
      });
      setToast('Application updated and member notified.');
      await openServiceInspector(selectedServiceId);
      await loadOverviewAndQueue();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update application.');
    } finally {
      setSavingService(false);
    }
  };

  const handleDispatchRemittance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedServiceId) return;
    setRemitBusy(true);
    setError('');
    try {
      await apiPost(`/api/applications/staff/service/${selectedServiceId}/dispatch-remittance`, {
        voucherNumber: remitVoucher.trim(),
        grossAmount: Number(remitGross) || 0,
        transactionFee: Number(remitFee) || 0,
        referenceNumber: remitRefNo.trim(),
        recipientName: remitRecipient.trim(),
        senderName: remitSender.trim(),
        remittanceChannel: remitChannel.trim(),
        notes: remitNotes.trim(),
      });
      setRemitOpen(false);
      setRemitVoucher('');
      setRemitRefNo('');
      setRemitNotes('');
      setToast('Remittance confirmation dispatched to member chat and status set to Released.');
      await openServiceInspector(selectedServiceId);
      await loadOverviewAndQueue();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to dispatch remittance.');
    } finally {
      setRemitBusy(false);
    }
  };

  const handleSaveMembership = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMemId) return;
    setSavingMem(true);
    setError('');
    try {
      await apiPatch(`/api/applications/staff/membership/${selectedMemId}`, {
        status: memStatus,
        pmesCompleted: memPmesDone,
        issuedMembershipNumber: memIssuedNo.trim(),
        reviewerRemarks: memRemarks,
        internalNotes: memInternal,
      });
      setToast('Membership application updated.');
      await openMembershipInspector(selectedMemId);
      await loadOverviewAndQueue();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update membership application.');
    } finally {
      setSavingMem(false);
    }
  };

  const handleDownloadAttachment = async (attId: number) => {
    try {
      const { blob, filename } = await apiDownloadBlob(`/api/applications/staff/attachments/${attId}`);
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

  const tabs: Array<{
    id: 'loan' | 'savings_withdrawal' | 'sukli_refund' | 'membership';
    label: string;
    icon: React.ComponentType<{ className?: string }>;
    count: number;
    visible: boolean;
  }> = [
    {
      id: 'loan',
      label: 'Loan Applications',
      icon: Landmark,
      count:
        (overview?.counts.loansReadyForReview ?? 0) + (overview?.counts.loansAwaitingComakers ?? 0),
      visible: overview?.permissions.allowedServiceTypes.includes('loan') ?? false,
    },
    {
      id: 'savings_withdrawal',
      label: 'Savings Withdrawals',
      icon: Wallet,
      count: overview?.counts.withdrawalsPending ?? 0,
      visible: overview?.permissions.allowedServiceTypes.includes('savings_withdrawal') ?? false,
    },
    {
      id: 'sukli_refund',
      label: 'Sukli Refunds',
      icon: Coins,
      count: overview?.counts.sukliPending ?? 0,
      visible: overview?.permissions.allowedServiceTypes.includes('sukli_refund') ?? false,
    },
    {
      id: 'membership',
      label: 'New Membership',
      icon: UserPlus,
      count: overview?.counts.membershipPending ?? 0,
      visible: overview?.permissions.canViewMembership ?? false,
    },
  ];

  const visibleTabs = tabs.filter((t) => t.visible);

  const loanGateLocked =
    serviceDetail?.application.service_type === 'loan' &&
    serviceDetail.application.approved_comaker_count <
      serviceDetail.application.required_comaker_count;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-xl sm:text-2xl font-bold text-[#1E241E]">
            Member Applications Center
          </h1>
          <p className="text-xs sm:text-sm text-[#6B726B] mt-0.5">
            Process online loan applications with verified co-makers, savings withdrawals, Sukli refunds, and new membership requests.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void loadOverviewAndQueue()}
          className="px-3.5 py-2 rounded-lg border border-[#DCDCDC] bg-white text-xs font-semibold text-[#424242] hover:bg-[#F5F5F5] inline-flex items-center gap-1.5 self-start"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh Queue</span>
        </button>
      </div>

      {/* KPI Cards */}
      {overview && (
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          {overview.permissions.allowedServiceTypes.includes('loan') && (
            <>
              <div className="rounded-xl bg-white border border-[#E2E5E2] p-4">
                <p className="text-xs text-[#6B726B]">Loans Ready for Review</p>
                <p className="font-mono text-2xl font-bold tabular-nums text-[#2E7D32] mt-1">
                  {overview.counts.loansReadyForReview}
                </p>
              </div>
              <div className="rounded-xl bg-white border border-[#E2E5E2] p-4">
                <p className="text-xs text-[#6B726B]">Awaiting Co-Makers</p>
                <p className="font-mono text-2xl font-bold tabular-nums text-[#B45309] mt-1">
                  {overview.counts.loansAwaitingComakers}
                </p>
              </div>
            </>
          )}
          {overview.permissions.allowedServiceTypes.includes('savings_withdrawal') && (
            <div className="rounded-xl bg-white border border-[#E2E5E2] p-4">
              <p className="text-xs text-[#6B726B]">Withdrawals Active</p>
              <p className="font-mono text-2xl font-bold tabular-nums text-[#1E241E] mt-1">
                {overview.counts.withdrawalsPending}
              </p>
            </div>
          )}
          {overview.permissions.allowedServiceTypes.includes('sukli_refund') && (
            <div className="rounded-xl bg-white border border-[#E2E5E2] p-4">
              <p className="text-xs text-[#6B726B]">Sukli Refunds Active</p>
              <p className="font-mono text-2xl font-bold tabular-nums text-[#1E241E] mt-1">
                {overview.counts.sukliPending}
              </p>
            </div>
          )}
          {overview.permissions.canViewMembership && (
            <div className="rounded-xl bg-white border border-[#E2E5E2] p-4">
              <p className="text-xs text-[#6B726B]">New Membership Queue</p>
              <p className="font-mono text-2xl font-bold tabular-nums text-[#1E241E] mt-1">
                {overview.counts.membershipPending}
              </p>
            </div>
          )}
        </div>
      )}

      {toast && (
        <div className="rounded-xl bg-[#EEF7EA] border border-[#C5E1B8] px-4 py-3 flex items-center justify-between text-xs font-medium text-[#1E241E]">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-[#2E7D32]" />
            {toast}
          </span>
          <button type="button" onClick={() => setToast('')}>
            <X className="w-4 h-4 text-[#375A39]" />
          </button>
        </div>
      )}

      {error && <ErrorBanner message={error} onRetry={loadOverviewAndQueue} />}

      {/* Department Tabs + Filters */}
      <div className="rounded-xl bg-white border border-[#E2E5E2] overflow-hidden">
        <div className="border-b border-[#ECEEEC] px-4 pt-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-1">
            {visibleTabs.map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(t.id);
                    setStatusFilter('');
                  }}
                  className={`px-3.5 py-2.5 text-xs font-semibold border-b-2 inline-flex items-center gap-1.5 transition-colors ${
                    active
                      ? 'border-[#2E7D32] text-[#2E7D32]'
                      : 'border-transparent text-[#6B726B] hover:text-[#1E241E]'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span>{t.label}</span>
                  <span className="font-mono text-[11px] tabular-nums">({t.count})</span>
                </button>
              );
            })}
          </div>

          <div className="flex flex-wrap items-center gap-2 pb-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#8A948A] absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search ref code, member, ID..."
                className="pl-8 pr-3 py-1.5 text-xs rounded-lg border border-[#DCDCDC] bg-[#FAFAFA] focus:bg-white focus:outline-none focus:border-[#2E7D32] w-52"
              />
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs rounded-lg border border-[#DCDCDC] bg-white text-[#424242]"
            >
              <option value="">All Statuses</option>
              {activeTab === 'membership' ? (
                <>
                  <option value="submitted">Submitted</option>
                  <option value="under_review">Under Review</option>
                  <option value="needs_documents">Needs Documents</option>
                  <option value="pmes_scheduled">PMES Scheduled</option>
                  <option value="approved">Approved</option>
                  <option value="declined">Declined</option>
                </>
              ) : (
                <>
                  {activeTab === 'loan' && <option value="awaiting_comakers">Awaiting Co-Makers</option>}
                  <option value="submitted">Submitted</option>
                  <option value="under_review">Under Review</option>
                  <option value="needs_documents">Needs Documents</option>
                  <option value="approved">Approved</option>
                  <option value="for_release">For Release</option>
                  <option value="released">Released</option>
                  <option value="declined">Declined</option>
                </>
              )}
            </select>
          </div>
        </div>

        {/* Queue Table */}
        {loading ? (
          <div className="p-5">
            <LoadingRows rows={5} />
          </div>
        ) : visibleTabs.length === 0 ? (
          <div className="p-8">
            <EmptyState
              title="No Departmental Application Queues Assigned"
              description="Your current department role does not oversee Loans, Collection, Accounting, or Membership application queues."
            />
          </div>
        ) : activeTab === 'membership' ? (
          membershipApps.length === 0 ? (
            <div className="p-8">
              <EmptyState
                title="No membership applications match"
                description="New online applications submitted via the public portal will appear here automatically."
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-[#FAFAFA] border-b border-[#ECEEEC] text-[#6B726B] font-semibold">
                    <th className="py-3 px-4">Reference</th>
                    <th className="py-3 px-4">Applicant</th>
                    <th className="py-3 px-4">Agency / Branch</th>
                    <th className="py-3 px-4">PMES</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4 text-right">Submitted</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#ECEEEC]">
                  {membershipApps.map((m) => (
                    <tr
                      key={m.id}
                      onClick={() => void openMembershipInspector(m.id)}
                      className="hover:bg-[#F7FCF5] cursor-pointer transition-colors"
                    >
                      <td className="py-3 px-4 font-mono font-semibold text-[#2E7D32]">
                        {m.reference_code}
                      </td>
                      <td className="py-3 px-4">
                        <p className="font-semibold text-[#1E241E]">{m.full_name}</p>
                        <p className="text-[11px] text-[#6B726B]">{m.mobile_number}</p>
                      </td>
                      <td className="py-3 px-4">
                        <p className="text-[#1E241E]">{m.school_or_agency}</p>
                        <p className="text-[11px] text-[#6B726B]">{m.preferred_branch}</p>
                      </td>
                      <td className="py-3 px-4">
                        <span className={m.pmes_completed ? 'text-[#2E7D32] font-semibold' : 'text-[#6B726B]'}>
                          {m.pmes_completed ? 'Completed' : 'Pending'}
                        </span>
                      </td>
                      <td className="py-3 px-4">
                        <StatusIndicator status={m.status} />
                      </td>
                      <td className="py-3 px-4 text-right font-mono text-[#6B726B]">
                        {formatDateTime(m.created_at)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )
        ) : serviceApps.length === 0 ? (
          <div className="p-8">
            <EmptyState
              title="Queue is clear"
              description="Member applications submitted through Online Services will appear here in real time."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#FAFAFA] border-b border-[#ECEEEC] text-[#6B726B] font-semibold">
                  <th className="py-3 px-4">Reference</th>
                  <th className="py-3 px-4">Member</th>
                  <th className="py-3 px-4">Product / Details</th>
                  <th className="py-3 px-4 text-right">Amount</th>
                  {activeTab === 'loan' && <th className="py-3 px-4">Co-Makers</th>}
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Submitted</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEEEC]">
                {serviceApps.map((app) => (
                  <tr
                    key={app.id}
                    onClick={() => void openServiceInspector(app.id)}
                    className="hover:bg-[#F7FCF5] cursor-pointer transition-colors"
                  >
                    <td className="py-3 px-4 font-mono font-semibold text-[#2E7D32]">
                      {app.reference_code}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[#1E241E]">{app.member_name}</p>
                      <p className="text-[11px] text-[#6B726B] font-mono">
                        {app.membership_number || app.member_code}
                      </p>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-medium text-[#1E241E]">{app.product_name}</p>
                      <p className="text-[11px] text-[#6B726B]">{app.payout_method}</p>
                    </td>
                    <td className="py-3 px-4 text-right font-mono font-semibold tabular-nums text-[#1E241E]">
                      {app.requested_amount > 0 ? formatPhp(app.requested_amount) : '—'}
                    </td>
                    {activeTab === 'loan' && (
                      <td className="py-3 px-4">
                        {app.required_comaker_count === 0 ? (
                          <span className="text-[#6B726B]">Not required</span>
                        ) : (
                          <span
                            className={`font-mono font-semibold tabular-nums ${
                              app.approved_comaker_count >= app.required_comaker_count
                                ? 'text-[#2E7D32]'
                                : 'text-[#B45309]'
                            }`}
                          >
                            {app.approved_comaker_count}/{app.required_comaker_count} Approved
                          </span>
                        )}
                      </td>
                    )}
                    <td className="py-3 px-4">
                      <StatusIndicator status={app.status} />
                    </td>
                    <td className="py-3 px-4 text-right font-mono text-[#6B726B]">
                      {formatDateTime(app.created_at)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ===================================================================== */}
      {/* SLIDE-OVER INSPECTOR: SERVICE APPLICATION                             */}
      {/* ===================================================================== */}
      {selectedServiceId !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Service application inspector"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedServiceId(null);
          }}
          className="fixed inset-0 z-50 bg-black/40 flex justify-end"
        >
          <div className="w-full max-w-2xl bg-white h-full overflow-y-auto shadow-2xl border-l border-[#E2E5E2] flex flex-col">
            <div className="sticky top-0 z-10 bg-white border-b border-[#ECEEEC] px-6 py-4 flex items-center justify-between">
              <div>
                <p className="font-mono text-xs font-bold text-[#2E7D32]">
                  {serviceDetail?.application.reference_code || 'Loading...'}
                </p>
                <h2 className="font-display text-lg font-bold text-[#1E241E]">
                  {serviceDetail?.application.product_name || 'Application Inspector'}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close application inspector"
                onClick={() => setSelectedServiceId(null)}
                className="p-2 rounded-lg hover:bg-[#F5F5F5]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!serviceDetail ? (
              <div className="p-6">
                <LoadingRows rows={6} />
              </div>
            ) : (
              <div className="p-6 space-y-5 flex-1">
                {/* Quick Operational Handoff Bar */}
                <div className="flex flex-wrap gap-2">
                  {serviceDetail.application.linked_conversation_id && (
                    <button
                      type="button"
                      onClick={() =>
                        onNavigate(
                          `/member-comms?conv=${serviceDetail.application.linked_conversation_id}`
                        )
                      }
                      className="px-3.5 py-2 rounded-lg bg-[#EEF7EA] text-[#2E7D32] text-xs font-semibold hover:bg-[#E1F1DA] inline-flex items-center gap-1.5"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Open Linked Chat ({serviceDetail.application.linked_conversation_code})</span>
                    </button>
                  )}
                  {serviceDetail.application.service_type === 'loan' && (
                    <button
                      type="button"
                      onClick={() =>
                        onNavigate(
                          `/loan-calculator?memberId=${serviceDetail.application.member_id}${
                            serviceDetail.application.linked_conversation_id
                              ? `&conversationId=${serviceDetail.application.linked_conversation_id}`
                              : ''
                          }`
                        )
                      }
                      className="px-3.5 py-2 rounded-lg border border-[#C5E1B8] bg-white text-[#2E7D32] text-xs font-semibold hover:bg-[#F7FCF5] inline-flex items-center gap-1.5"
                    >
                      <Calculator className="w-3.5 h-3.5" />
                      <span>Open in Loan Calculator</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>
                  )}
                  {serviceDetail.application.status !== 'released' && !loanGateLocked && (
                    <button
                      type="button"
                      onClick={() => setRemitOpen(true)}
                      className="px-3.5 py-2 rounded-lg bg-[#2E7D32] text-white text-xs font-semibold hover:bg-[#246628] inline-flex items-center gap-1.5"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Release &amp; Dispatch Remittance</span>
                    </button>
                  )}
                </div>

                {/* Member & Request Summary */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 rounded-xl bg-[#FAFAFA] border border-[#E2E5E2] p-4 text-xs">
                  <div>
                    <p className="text-[#6B726B]">Member</p>
                    <p className="font-semibold text-[#1E241E] mt-0.5">{serviceDetail.application.member_name}</p>
                    <p className="text-[11px] font-mono text-[#6B726B]">
                      {serviceDetail.application.membership_number || serviceDetail.application.member_code}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#6B726B]">Employee / Mobile</p>
                    <p className="font-mono text-[#1E241E] mt-0.5">
                      {serviceDetail.application.member_employee_number || '—'}
                    </p>
                    <p className="text-[11px] text-[#6B726B]">{serviceDetail.application.member_mobile}</p>
                  </div>
                  <div>
                    <p className="text-[#6B726B]">Requested Amount</p>
                    <p className="font-mono text-base font-bold tabular-nums text-[#1E241E] mt-0.5">
                      {serviceDetail.application.requested_amount > 0
                        ? formatPhp(serviceDetail.application.requested_amount)
                        : 'Pending'}
                    </p>
                    {serviceDetail.application.term_months > 0 && (
                      <p className="text-[11px] text-[#6B726B]">
                        {serviceDetail.application.term_months} months
                      </p>
                    )}
                  </div>
                  <div className="col-span-2 sm:col-span-3 pt-2 border-t border-[#ECEEEC]">
                    <p className="text-[#6B726B]">Payout / Remittance Preference</p>
                    <p className="font-medium text-[#1E241E] mt-0.5">
                      {serviceDetail.application.payout_method}
                      {serviceDetail.application.payout_details
                        ? ` · ${serviceDetail.application.payout_details}`
                        : ''}
                    </p>
                    {serviceDetail.application.member_notes && (
                      <p className="text-[#424242] mt-1">Notes: {serviceDetail.application.member_notes}</p>
                    )}
                  </div>
                </div>

                {/* Co-Maker Approval Gate Card (Loans) */}
                {serviceDetail.application.service_type === 'loan' &&
                  serviceDetail.application.required_comaker_count > 0 && (
                    <div
                      className={`rounded-xl border p-4 space-y-3 ${
                        loanGateLocked
                          ? 'bg-[#FFFBEB] border-[#F59E0B]/40'
                          : 'bg-[#EEF7EA] border-[#C5E1B8]'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <p className="text-xs font-bold text-[#1E241E] inline-flex items-center gap-1.5">
                          <Handshake className="w-4 h-4 text-[#2E7D32]" />
                          <span>Co-Maker Digital Verification Gate</span>
                        </p>
                        <span className="font-mono text-xs font-bold tabular-nums">
                          {serviceDetail.application.approved_comaker_count} /{' '}
                          {serviceDetail.application.required_comaker_count} Approved
                        </span>
                      </div>
                      {loanGateLocked && (
                        <p className="text-xs text-[#92400E] inline-flex items-center gap-1.5">
                          <Lock className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            Final Loan Approval and Release are locked until all required co-makers digitally approve inside their Member Portal accounts.
                          </span>
                        </p>
                      )}
                      <div className="space-y-2">
                        {serviceDetail.application.comakers.map((cm) => (
                          <div
                            key={cm.id}
                            className="rounded-lg bg-white border border-[#E2E5E2] px-3 py-2 flex items-center justify-between text-xs"
                          >
                            <div>
                              <p className="font-semibold text-[#1E241E]">
                                Slot #{cm.slotNumber}: {cm.comakerName}
                              </p>
                              <p className="text-[11px] text-[#6B726B]">
                                {cm.comakerBranch} · {cm.maskedMembershipNumber}
                                {cm.decidedAt ? ` · Decided ${formatDateTime(cm.decidedAt)}` : ''}
                              </p>
                            </div>
                            <StatusIndicator status={cm.status} />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                {/* Attachments */}
                {serviceDetail.attachments.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-[#1E241E]">Uploaded Supporting Files</p>
                    {serviceDetail.attachments.map((att) => (
                      <div
                        key={att.id}
                        className="flex items-center justify-between rounded-lg border border-[#E2E5E2] px-3 py-2 text-xs"
                      >
                        <span className="truncate">
                          {att.document_label} — {att.original_filename}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleDownloadAttachment(att.id)}
                          className="text-[#2E7D32] font-semibold inline-flex items-center gap-1 ml-2 shrink-0"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Open</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {/* Status & Remarks Form */}
                <form
                  onSubmit={handleSaveServiceStatus}
                  className="rounded-xl border border-[#E2E5E2] p-4 space-y-3.5"
                >
                  <p className="text-xs font-bold text-[#1E241E]">Update Workflow Status</p>
                  <div>
                    <label className={labelClass}>Application Status</label>
                    <select
                      value={svcStatus}
                      onChange={(e) => setSvcStatus(e.target.value)}
                      className={inputClass}
                    >
                      {serviceDetail.application.service_type === 'loan' && (
                        <option value="awaiting_comakers">Awaiting Co-Makers</option>
                      )}
                      <option value="submitted">Submitted</option>
                      <option value="under_review">Under Review</option>
                      <option value="needs_documents">Needs Documents</option>
                      <option value="approved" disabled={loanGateLocked}>
                        Approved {loanGateLocked ? '(Locked — awaiting co-makers)' : ''}
                      </option>
                      <option value="for_release" disabled={loanGateLocked}>
                        For Release {loanGateLocked ? '(Locked — awaiting co-makers)' : ''}
                      </option>
                      <option value="released" disabled={loanGateLocked}>
                        Released {loanGateLocked ? '(Locked — awaiting co-makers)' : ''}
                      </option>
                      <option value="declined">Declined</option>
                    </select>
                  </div>

                  <div>
                    <label className={labelClass}>Member-Visible Remarks (Posted to Member)</label>
                    <textarea
                      rows={2}
                      value={svcRemarks}
                      onChange={(e) => setSvcRemarks(e.target.value)}
                      placeholder="Clear status guidance visible to the member..."
                      className={inputClass}
                    />
                  </div>

                  <div className="rounded-xl bg-[#FFFBEB] border border-[#F59E0B]/40 p-3 space-y-1.5">
                    <label className="text-xs font-semibold text-[#92400E] block">
                      Staff-Only Internal Notes (Never Visible to Member)
                    </label>
                    <textarea
                      rows={2}
                      value={svcInternal}
                      onChange={(e) => setSvcInternal(e.target.value)}
                      placeholder="Internal credit / verification notes restricted to authorized cooperative staff..."
                      className="w-full rounded-lg border border-[#FDE68A] bg-white px-3 py-2 text-xs text-[#1E241E] focus:outline-none focus:border-[#B45309]"
                    />
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={savingService}
                      className="px-4 py-2 rounded-lg bg-[#2E7D32] text-white text-xs font-semibold hover:bg-[#246628] disabled:opacity-60"
                    >
                      {savingService ? 'Saving...' : 'Save Status Update'}
                    </button>
                  </div>
                </form>

                {/* Audit History */}
                <div className="space-y-1.5">
                  <p className="text-xs font-semibold text-[#1E241E]">Audit Timeline</p>
                  <div className="divide-y divide-[#ECEEEC] rounded-xl border border-[#E2E5E2] px-3.5">
                    {serviceDetail.history.map((h) => (
                      <div key={h.id} className="py-2.5 text-xs">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-medium text-[#1E241E]">
                            {h.visibility === 'internal' && (
                              <span className="text-[#92400E] font-bold mr-1.5">[INTERNAL]</span>
                            )}
                            {h.notes}
                          </span>
                        </div>
                        <p className="text-[11px] text-[#6B726B] mt-0.5">
                          {h.actor_name} · {formatDateTime(h.created_at)}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* ONE-CLICK REMITTANCE DISPATCH MODAL                                   */}
      {/* ===================================================================== */}
      {remitOpen && serviceDetail && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Release and dispatch remittance confirmation"
          onClick={(e) => {
            if (e.target === e.currentTarget && !remitBusy) setRemitOpen(false);
          }}
          className="fixed inset-0 z-[60] bg-black/50 flex items-center justify-center p-4"
        >
          <div className="w-full max-w-lg bg-white rounded-2xl border border-[#E2E5E2] p-6 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between">
              <div>
                <p className="font-mono text-xs text-[#2E7D32] font-semibold">
                  {serviceDetail.application.reference_code}
                </p>
                <h3 className="font-display text-base font-bold text-[#1E241E]">
                  Release &amp; Dispatch Remittance Confirmation
                </h3>
              </div>
              <button
                type="button"
                aria-label="Close remittance confirmation dialog"
                onClick={() => setRemitOpen(false)}
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[#6B726B]">
              This posts an official Remittance Confirmation Card directly into the member&apos;s Messenger thread and marks the application as <strong>Released</strong>.
            </p>
            <form onSubmit={handleDispatchRemittance} className="space-y-3">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelClass}>Voucher Number *</label>
                  <input
                    type="text"
                    required
                    value={remitVoucher}
                    onChange={(e) => setRemitVoucher(e.target.value)}
                    placeholder="CV-2026-0041"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Reference Number *</label>
                  <input
                    type="text"
                    required
                    value={remitRefNo}
                    onChange={(e) => setRemitRefNo(e.target.value)}
                    placeholder="REF-9928172"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Gross Amount (PHP) *</label>
                  <input
                    type="number"
                    required
                    step="0.01"
                    value={remitGross}
                    onChange={(e) => setRemitGross(e.target.value)}
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className={labelClass}>Transaction Fee (PHP)</label>
                  <input
                    type="number"
                    min={0}
                    step="0.01"
                    value={remitFee}
                    onChange={(e) => setRemitFee(e.target.value)}
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label className={labelClass}>Recipient Name *</label>
                  <input
                    type="text"
                    required
                    value={remitRecipient}
                    onChange={(e) => setRemitRecipient(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Sender Name *</label>
                  <input
                    type="text"
                    required
                    value={remitSender}
                    onChange={(e) => setRemitSender(e.target.value)}
                    className={inputClass}
                  />
                </div>
              </div>
              <div>
                <label className={labelClass}>Remittance Channel</label>
                <input
                  type="text"
                  value={remitChannel}
                  onChange={(e) => setRemitChannel(e.target.value)}
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Optional Notes</label>
                <input
                  type="text"
                  value={remitNotes}
                  onChange={(e) => setRemitNotes(e.target.value)}
                  placeholder="Optional claim instructions..."
                  className={inputClass}
                />
              </div>
              <div className="flex justify-end gap-2 pt-2 border-t border-[#ECEEEC]">
                <button
                  type="button"
                  onClick={() => setRemitOpen(false)}
                  className="px-4 py-2 rounded-lg border border-[#DCDCDC] text-xs font-semibold text-[#424242]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={remitBusy}
                  className="px-4 py-2 rounded-lg bg-[#2E7D32] text-white text-xs font-semibold hover:bg-[#246628] disabled:opacity-60"
                >
                  {remitBusy ? 'Dispatching...' : 'Dispatch & Mark Released'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ===================================================================== */}
      {/* SLIDE-OVER INSPECTOR: NEW MEMBERSHIP APPLICATION                      */}
      {/* ===================================================================== */}
      {selectedMemId !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Membership application inspector"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelectedMemId(null);
          }}
          className="fixed inset-0 z-50 bg-black/40 flex justify-end"
        >
          <div className="w-full max-w-2xl bg-white h-full overflow-y-auto shadow-2xl border-l border-[#E2E5E2] flex flex-col">
            <div className="sticky top-0 z-10 bg-white border-b border-[#ECEEEC] px-6 py-4 flex items-center justify-between">
              <div>
                <p className="font-mono text-xs font-bold text-[#2E7D32]">
                  {memDetail?.application.reference_code || 'Loading...'}
                </p>
                <h2 className="font-display text-lg font-bold text-[#1E241E]">
                  {memDetail?.application.full_name || 'Membership Application'}
                </h2>
              </div>
              <button
                type="button"
                aria-label="Close membership application inspector"
                onClick={() => setSelectedMemId(null)}
                className="p-2 rounded-lg hover:bg-[#F5F5F5]"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {!memDetail ? (
              <div className="p-6">
                <LoadingRows rows={6} />
              </div>
            ) : (
              <div className="p-6 space-y-5 flex-1">
                <div className="grid grid-cols-2 gap-3 rounded-xl bg-[#FAFAFA] border border-[#E2E5E2] p-4 text-xs">
                  <div>
                    <p className="text-[#6B726B]">Mobile / Email</p>
                    <p className="font-semibold text-[#1E241E] mt-0.5">{memDetail.application.mobile_number}</p>
                    <p className="text-[11px] text-[#6B726B]">{memDetail.application.email || '—'}</p>
                  </div>
                  <div>
                    <p className="text-[#6B726B]">DOB / Civil Status</p>
                    <p className="font-semibold text-[#1E241E] mt-0.5">
                      {memDetail.application.date_of_birth} · {memDetail.application.civil_status}
                    </p>
                  </div>
                  <div className="col-span-2">
                    <p className="text-[#6B726B]">Home Address</p>
                    <p className="text-[#1E241E] mt-0.5">{memDetail.application.home_address}</p>
                  </div>
                  <div>
                    <p className="text-[#6B726B]">Employment / School</p>
                    <p className="font-semibold text-[#1E241E] mt-0.5">{memDetail.application.school_or_agency}</p>
                    <p className="text-[11px] text-[#6B726B]">
                      {memDetail.application.employment_type}
                      {memDetail.application.employee_number ? ` · Emp #${memDetail.application.employee_number}` : ''}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#6B726B]">Preferred Branch / PMES</p>
                    <p className="font-semibold text-[#1E241E] mt-0.5">{memDetail.application.preferred_branch}</p>
                    <p className="text-[11px] text-[#6B726B]">{memDetail.application.pmes_schedule_pref || '—'}</p>
                  </div>
                </div>

                {memDetail.attachments.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-[#1E241E]">Uploaded IDs &amp; Documents</p>
                    {memDetail.attachments.map((att) => (
                      <div
                        key={att.id}
                        className="flex items-center justify-between rounded-lg border border-[#E2E5E2] px-3 py-2 text-xs"
                      >
                        <span className="truncate">
                          {att.document_label}: {att.original_filename}
                        </span>
                        <button
                          type="button"
                          onClick={() => void handleDownloadAttachment(att.id)}
                          className="text-[#2E7D32] font-semibold inline-flex items-center gap-1 ml-2 shrink-0"
                        >
                          <Download className="w-3.5 h-3.5" />
                          <span>Open</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                <form
                  onSubmit={handleSaveMembership}
                  className="rounded-xl border border-[#E2E5E2] p-4 space-y-3.5"
                >
                  <p className="text-xs font-bold text-[#1E241E]">Membership Committee Evaluation</p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={labelClass}>Status</label>
                      <select
                        value={memStatus}
                        onChange={(e) => setMemStatus(e.target.value)}
                        className={inputClass}
                      >
                        <option value="submitted">Submitted</option>
                        <option value="under_review">Under Review</option>
                        <option value="needs_documents">Needs Documents</option>
                        <option value="pmes_scheduled">PMES Scheduled</option>
                        <option value="approved">Approved</option>
                        <option value="declined">Declined</option>
                      </select>
                    </div>
                    <div>
                      <label className={labelClass}>Issued Membership Number (on Approval)</label>
                      <input
                        type="text"
                        value={memIssuedNo}
                        onChange={(e) => setMemIssuedNo(e.target.value)}
                        placeholder="e.g., QPS-2026-1042"
                        className={`${inputClass} font-mono`}
                      />
                    </div>
                  </div>
                  <label className="flex items-center gap-2 text-xs font-medium text-[#1E241E] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={memPmesDone}
                      onChange={(e) => setMemPmesDone(e.target.checked)}
                      className="w-4 h-4 accent-[#2E7D32]"
                    />
                    <span>Pre-Membership Education Seminar (PMES) Completed</span>
                  </label>
                  <div>
                    <label className={labelClass}>Applicant-Visible Remarks (Shown in Public Tracker)</label>
                    <textarea
                      rows={2}
                      value={memRemarks}
                      onChange={(e) => setMemRemarks(e.target.value)}
                      placeholder="PMES schedule details or next steps visible to applicant..."
                      className={inputClass}
                    />
                  </div>
                  <div className="rounded-xl bg-[#FFFBEB] border border-[#F59E0B]/40 p-3 space-y-1.5">
                    <label className="text-xs font-semibold text-[#92400E] block">
                      Staff-Only Internal Notes (Never Shown in Public Tracker)
                    </label>
                    <textarea
                      rows={2}
                      value={memInternal}
                      onChange={(e) => setMemInternal(e.target.value)}
                      className="w-full rounded-lg border border-[#FDE68A] bg-white px-3 py-2 text-xs text-[#1E241E]"
                    />
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={savingMem}
                      className="px-4 py-2 rounded-lg bg-[#2E7D32] text-white text-xs font-semibold hover:bg-[#246628] disabled:opacity-60"
                    >
                      {savingMem ? 'Saving...' : 'Save Evaluation'}
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
