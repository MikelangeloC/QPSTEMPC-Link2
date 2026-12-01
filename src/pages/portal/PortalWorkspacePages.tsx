import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Award,
  BedDouble,
  Bell,
  BookOpen,
  CheckCheck,
  CheckCircle2,
  CalendarDays,
  ChevronRight,
  Clock,
  Coins,
  FileText,
  Handshake,
  HelpCircle,
  Landmark,
  Lock,
  Megaphone,
  Plus,
  RefreshCw,
  Search,
  Shield,
  Trash2,
  Wallet,
} from 'lucide-react';
import { MemberShell, MemberStatusNotice } from '../../components/portal/MemberShell.tsx';
import { useWebSocketMessaging } from '../../components/pwa/PWAComponents.tsx';
import {
  EmptyState,
  ErrorBanner,
  formatDate,
  formatDateTime,
  inputClass,
  labelClass,
  LoadingRows,
  StatusIndicator,
} from '../../components/ui/Primitives.tsx';
import { useMemberAuth } from '../../context/MemberAuthContext.tsx';
import {
  ApiError,
  memberApiDelete,
  memberApiGet,
  memberApiPatch,
  memberApiPost,
  memberApiPut,
} from '../../lib/api.ts';
import {
  ONLINE_SERVICES_MEMBER_NOTICE,
  ONLINE_SERVICES_TRANSACTIONS_DEFERRED,
} from '../../lib/onlineServicesStatus.ts';

interface ConversationSummary {
  id: number;
  conversation_code: string;
  category_id: number;
  category_name: string;
  subject: string;
  department_name: string;
  assigned_employee_name: string | null;
  status: string;
  priority: string;
  unread_count: number;
  last_message_preview: string | null;
  last_activity_at: string;
  created_at: string;
  allow_member_reopen?: number;
  reopen_window_days?: number;
}

/* -------------------------------------------------------------------------- */
/* Member Benefits & Cooperative Summary                                      */
/* -------------------------------------------------------------------------- */

export function PortalBenefitsPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { member } = useMemberAuth();
  const [benefits, setBenefits] = useState<{
    benefitSnapshot: {
      membershipStatus: string;
      applicationSummary: Array<{ service_type: string; status: string; total: number }>;
      latestRemittance: {
        reference_number: string;
        net_amount: number;
        gross_amount: number;
        remittance_channel: string;
        created_at: string;
      } | null;
      activeApplicationCount: number;
    };
  } | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    memberApiGet<NonNullable<typeof benefits>>('/api/portal/me/dashboard', { fresh: true })
      .then(setBenefits)
      .finally(() => setLoading(false));
  }, []);

  if (!member) return null;

  return (
    <MemberShell currentPath="/portal/benefits" onNavigate={onNavigate} title="My Benefits">
      <div className="space-y-5">
        <section className="rounded-3xl bg-white border border-[#E2E5E2] p-5 sm:p-6">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#EEF7EA] text-[#2E7D32] flex items-center justify-center shrink-0">
              <Award className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-semibold text-[#2E7D32]">Cooperative Benefits</p>
              <h1 className="font-display text-xl sm:text-2xl font-bold text-[#1E241E] mt-0.5">
                Membership & Service Summary
              </h1>
              <p className="text-xs text-[#6B726B] mt-1">
                A secure overview of your cooperative account status and recent service activity.
              </p>
            </div>
          </div>
        </section>

        {loading ? (
          <LoadingRows rows={4} />
        ) : (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              <article className="rounded-2xl bg-white border border-[#E2E5E2] p-4">
                <p className="text-[11px] uppercase tracking-wide font-semibold text-[#6B726B]">Membership Status</p>
                <p className="text-lg font-bold text-[#1E241E] mt-1 capitalize">
                  {member.accountStatus.replace(/_/g, ' ')}
                </p>
                <p className="text-xs text-[#6B726B] mt-1 font-mono">{member.memberCode}</p>
              </article>
              <article className="rounded-2xl bg-white border border-[#E2E5E2] p-4">
                <p className="text-[11px] uppercase tracking-wide font-semibold text-[#6B726B]">Active Applications</p>
                <p className="text-lg font-bold text-[#1E241E] mt-1">
                  {benefits?.benefitSnapshot.activeApplicationCount ?? 0}
                </p>
                <button type="button" onClick={() => onNavigate('/portal/services')} className="text-xs font-semibold text-[#2E7D32] mt-2">
                  View online services
                </button>
              </article>
              <article className="rounded-2xl bg-white border border-[#E2E5E2] p-4">
                <p className="text-[11px] uppercase tracking-wide font-semibold text-[#6B726B]">Latest Remittance</p>
                {benefits?.benefitSnapshot.latestRemittance ? (
                  <>
                    <p className="text-lg font-bold text-[#1E241E] mt-1 font-mono">
                      ₱{Number(benefits.benefitSnapshot.latestRemittance.net_amount || 0).toLocaleString()}
                    </p>
                    <p className="text-xs text-[#6B726B] mt-1">
                      Ref {benefits.benefitSnapshot.latestRemittance.reference_number}
                    </p>
                  </>
                ) : (
                  <p className="text-sm text-[#6B726B] mt-2">No remittance confirmation posted.</p>
                )}
              </article>
            </div>

            <section className="rounded-2xl bg-white border border-[#E2E5E2] p-5">
              <h2 className="font-semibold text-[#1E241E]">Service Activity</h2>
              <div className="mt-3 space-y-2">
                {(benefits?.benefitSnapshot.applicationSummary || []).length === 0 ? (
                  <p className="text-sm text-[#6B726B]">No recent service applications.</p>
                ) : (
                  benefits?.benefitSnapshot.applicationSummary.map((row) => (
                    <div key={`${row.service_type}-${row.status}`} className="flex items-center justify-between gap-3 rounded-xl border border-[#ECEEEC] px-3 py-2.5">
                      <div>
                        <p className="text-xs font-semibold text-[#1E241E] capitalize">
                          {row.service_type.replace(/_/g, ' ')}
                        </p>
                        <p className="text-[11px] text-[#6B726B] capitalize">{row.status.replace(/_/g, ' ')}</p>
                      </div>
                      <span className="text-sm font-bold font-mono text-[#2E7D32]">{row.total}</span>
                    </div>
                  ))
                )}
              </div>
            </section>

            <section className="rounded-2xl bg-[#F1F7EE] border border-[#C5E1B8] p-5">
              <h2 className="font-semibold text-[#1E241E]">Share Capital & Savings Balances</h2>
              <p className="text-sm text-[#616961] mt-1 leading-relaxed">
                Live share capital, savings, dividends and patronage refund balances require connection to the cooperative financial system.
                Until that integration is enabled, this page shows verified membership and documented service activity only.
              </p>
            </section>
          </>
        )}
      </div>
    </MemberShell>
  );
}

/* -------------------------------------------------------------------------- */
/* Member Appointments                                                        */
/* -------------------------------------------------------------------------- */

export function PortalAppointmentsPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [departments, setDepartments] = useState<Array<{ id: number; code: string; name: string }>>([]);
  const [appointments, setAppointments] = useState<
    Array<{
      id: number;
      appointment_code: string;
      appointment_type: string;
      subject: string;
      notes: string;
      appointment_date: string;
      appointment_time: string;
      status: string;
      staff_notes: string;
      department_name: string;
      staff_name: string | null;
    }>
  >([]);
  const [departmentId, setDepartmentId] = useState('');
  const [appointmentType, setAppointmentType] = useState('consultation');
  const [subject, setSubject] = useState('');
  const [notes, setNotes] = useState('');
  const [appointmentDate, setAppointmentDate] = useState('');
  const [appointmentTime, setAppointmentTime] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const res = await memberApiGet<{ appointments: typeof appointments; departments: typeof departments }>(
      '/api/portal/me/appointments'
    );
    setAppointments(res.appointments);
    setDepartments(res.departments);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <MemberShell currentPath="/portal/appointments" onNavigate={onNavigate} title="Appointments">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-5 rounded-3xl bg-white border border-[#E2E5E2] p-5 space-y-4">
          <div>
            <p className="text-xs font-semibold text-[#2E7D32]">Schedule a Visit</p>
            <h1 className="font-display text-xl font-bold text-[#1E241E] mt-0.5">Request an Appointment</h1>
          </div>
          {error && <ErrorBanner message={error} />}
          {notice && (
            <div className="rounded-xl border border-[#C5E1B8] bg-[#EEF7EA] px-3 py-2 text-xs font-semibold text-[#2E7D32]">
              {notice}
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setError('');
              setNotice('');
              if (!departmentId || !appointmentDate || !appointmentTime || !subject.trim()) {
                setError('Complete the department, date, time, and subject fields.');
                return;
              }
              setBusy(true);
              memberApiPost('/api/portal/me/appointments', {
                departmentId: Number(departmentId),
                appointmentType,
                subject: subject.trim(),
                notes: notes.trim(),
                appointmentDate,
                appointmentTime,
              })
                .then(() => {
                  setNotice('Appointment request submitted.');
                  setSubject('');
                  setNotes('');
                  setAppointmentDate('');
                  setAppointmentTime('');
                  void load();
                })
                .catch((err) => setError(err instanceof ApiError ? err.message : 'Unable to request appointment.'))
                .finally(() => setBusy(false));
            }}
            className="space-y-3"
          >
            <div>
              <label className={labelClass}>Department</label>
              <select value={departmentId} onChange={(e) => setDepartmentId(e.target.value)} className={inputClass}>
                <option value="">Select department</option>
                {departments.map((department) => (
                  <option key={department.id} value={department.id}>
                    {department.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Appointment Type</label>
              <select value={appointmentType} onChange={(e) => setAppointmentType(e.target.value)} className={inputClass}>
                <option value="consultation">General Consultation</option>
                <option value="verification">Membership Verification</option>
                <option value="payment">Payment / Collection</option>
                <option value="loan">Loan Consultation</option>
                <option value="dormitel">Dormitel Booking</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>Date</label>
                <input type="date" value={appointmentDate} onChange={(e) => setAppointmentDate(e.target.value)} className={inputClass} />
              </div>
              <div>
                <label className={labelClass}>Time</label>
                <input type="time" value={appointmentTime} onChange={(e) => setAppointmentTime(e.target.value)} className={inputClass} />
              </div>
            </div>
            <div>
              <label className={labelClass}>Subject</label>
              <input type="text" value={subject} onChange={(e) => setSubject(e.target.value)} className={inputClass} placeholder="What will you discuss?" />
            </div>
            <div>
              <label className={labelClass}>Notes</label>
              <textarea rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} placeholder="Optional details for staff" />
            </div>
            <button type="submit" disabled={busy} className="w-full min-h-[44px] rounded-xl bg-[#2E7D32] text-white text-sm font-semibold disabled:opacity-60">
              {busy ? 'Submitting...' : 'Request Appointment'}
            </button>
          </form>
        </section>

        <section className="lg:col-span-7 rounded-3xl bg-white border border-[#E2E5E2] p-5">
          <h2 className="font-semibold text-[#1E241E]">My Appointments</h2>
          <div className="mt-3 space-y-2">
            {appointments.length === 0 ? (
              <p className="text-sm text-[#6B726B] py-6 text-center">No appointment requests yet.</p>
            ) : (
              appointments.map((appointment) => (
                <article key={appointment.id} className="rounded-xl border border-[#ECEEEC] p-3.5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold text-[#1E241E]">{appointment.subject}</p>
                      <p className="text-[11px] text-[#6B726B] mt-0.5">
                        {appointment.department_name} · {appointment.appointment_date} · {appointment.appointment_time}
                      </p>
                    </div>
                    <span className="text-[11px] font-semibold uppercase text-[#2E7D32]">{appointment.status}</span>
                  </div>
                  {appointment.staff_notes && (
                    <p className="text-xs text-[#616961] mt-2 whitespace-pre-wrap">{appointment.staff_notes}</p>
                  )}
                </article>
              ))
            )}
          </div>
        </section>
      </div>
    </MemberShell>
  );
}

/* -------------------------------------------------------------------------- */
/* Screen 7: Mobile-First Member Dashboard                                    */
/* -------------------------------------------------------------------------- */

export function PortalDashboardPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { member, refreshMember } = useMemberAuth();
  const [data, setData] = useState<{
    metrics: {
      activeConversationCount: number;
      totalConversationCount: number;
      unreadReplies: number;
      unreadNotifications: number;
      pendingComakerCount?: number;
      activeApplicationCount?: number;
    };
    activeConversations: ConversationSummary[];
    recentConversations: ConversationSummary[];
    notifications: Array<{ id: number; title: string; body: string; is_read: number; created_at: string; link_path: string }>;
    announcements: Array<{ id: number; title: string; summary: string; published_at: string }>;
    faqs: Array<{ id: number; title: string; category: string; summary: string }>;
    benefitSnapshot?: {
      membershipStatus: string;
      applicationSummary: Array<{ service_type: string; status: string; total: number }>;
      latestRemittance: {
        reference_number: string;
        net_amount: number;
        gross_amount: number;
        remittance_channel: string;
        created_at: string;
      } | null;
      activeApplicationCount: number;
    };
    policy: { maxAttachmentMb: number; allowedExtensions: string[]; storageUsedBytes: number; storageQuotaBytes: number };
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await memberApiGet<NonNullable<typeof data>>('/api/portal/me/dashboard', { fresh: true });
      setData(res);
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load dashboard.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useWebSocketMessaging('member', Boolean(member), (evt) => {
    if (
      evt.type === 'message:created' ||
      evt.type === 'conversation:updated' ||
      evt.type === 'attachment:uploaded' ||
      evt.type === 'application:updated' ||
      evt.type === 'comaker:requested'
    ) {
      void load();
      void refreshMember();
    }
  });

  if (!member) {
    return null;
  }

  return (
    <MemberShell currentPath="/portal" onNavigate={onNavigate} title="Member Dashboard">
      <div className="space-y-5">
        {/* Welcome Hero Card */}
        <section className="rounded-3xl bg-white border border-[#E2E5E2] p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#2E7D32]">
              Welcome back, <span className="font-mono">{member.memberCode}</span>
            </p>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-[#1E241E] mt-0.5 truncate">
              {member.fullName}
            </h1>
            <p className="text-xs text-[#6B726B] mt-1">
              Status: <span className="font-semibold capitalize text-[#1E241E]">{member.accountStatus.replace(/_/g, ' ')}</span>
              {member.membershipNumber ? ` · Membership Ref: ${member.membershipNumber}` : ''}
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/portal/conversations/new')}
            className="min-h-[48px] px-5 py-3 rounded-2xl bg-[#2E7D32] text-white text-sm font-semibold hover:bg-[#246628] inline-flex items-center justify-center gap-2 shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Start New Conversation</span>
          </button>
        </section>

        <MemberStatusNotice status={member.accountStatus} onNavigate={onNavigate} />

        {data?.benefitSnapshot && (
          <section className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <button
              type="button"
              onClick={() => onNavigate('/portal/benefits')}
              className="text-left rounded-2xl bg-white border border-[#E2E5E2] p-4 hover:border-[#C5E1B8] transition-colors"
            >
              <p className="text-[11px] uppercase tracking-wide font-semibold text-[#6B726B]">Membership</p>
              <p className="text-sm font-bold text-[#1E241E] mt-1 capitalize">
                {data.benefitSnapshot.membershipStatus.replace(/_/g, ' ')}
              </p>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/portal/services')}
              className="text-left rounded-2xl bg-white border border-[#E2E5E2] p-4 hover:border-[#C5E1B8] transition-colors"
            >
              <p className="text-[11px] uppercase tracking-wide font-semibold text-[#6B726B]">Active Applications</p>
              <p className="text-lg font-bold text-[#2E7D32] mt-1">
                {data.benefitSnapshot.activeApplicationCount}
              </p>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/portal/appointments')}
              className="text-left rounded-2xl bg-white border border-[#E2E5E2] p-4 hover:border-[#C5E1B8] transition-colors"
            >
              <p className="text-[11px] uppercase tracking-wide font-semibold text-[#6B726B]">Appointments</p>
              <p className="text-sm font-bold text-[#1E241E] mt-1">Schedule a visit</p>
            </button>
          </section>
        )}

        {error && <ErrorBanner message={error} onRetry={load} />}

        {loading || !data ? (
          <LoadingRows rows={5} />
        ) : (
          <>
            {/* Urgent Co-Maker Approval Banner (suppressed while Online Services transactions are deferred) */}
            {!ONLINE_SERVICES_TRANSACTIONS_DEFERRED && (data.metrics.pendingComakerCount ?? 0) > 0 && (
              <section className="rounded-2xl bg-[#FFFBEB] border border-[#F59E0B]/40 p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <div className="w-10 h-10 rounded-xl bg-[#FEF3C7] text-[#B45309] flex items-center justify-center shrink-0">
                    <Handshake className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-sm font-semibold text-[#92400E]">
                      Co-Maker Approval Needed ({data.metrics.pendingComakerCount})
                    </p>
                    <p className="text-xs text-[#78350F] mt-0.5">
                      A fellow QPSTEMPC member nominated you as a co-maker on their loan application. Review the loan terms and approve or decline inside Online Services.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('/portal/services?tab=comakers')}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#B45309] text-white text-xs font-semibold hover:bg-[#92400E] whitespace-nowrap shrink-0"
                >
                  Review Co-Maker Requests
                </button>
              </section>
            )}

            {/* Quick Online Services Hub Strip */}
            {(() => {
              const isVerified = member.accountStatus === 'verified_member';
              const txDisabled = ONLINE_SERVICES_TRANSACTIONS_DEFERRED || !isVerified;
              const verifyPath =
                !member.mobileVerified && !member.emailVerified
                  ? '/portal/verify-contact'
                  : '/portal/verify-membership';
              return (
                <section className="rounded-2xl bg-white border border-[#E2E5E2] p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h2 className="font-display text-base font-semibold text-[#1E241E]">
                        Online Cooperative Services
                      </h2>
                      <p className="text-xs text-[#6B726B] mt-0.5">
                        {ONLINE_SERVICES_TRANSACTIONS_DEFERRED
                          ? 'Online transaction submissions are temporarily unavailable. Existing records remain preserved.'
                          : isVerified
                            ? 'Apply directly and track real-time approvals with QPSTEMPC departments'
                            : 'Complete cooperative membership verification to unlock Loans, Withdrawals, Sukli, and Co-Maker approvals'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        onNavigate(
                          ONLINE_SERVICES_TRANSACTIONS_DEFERRED || isVerified
                            ? '/portal/services'
                            : verifyPath
                        )
                      }
                      className="text-xs font-semibold text-[#2E7D32] hover:underline min-h-[40px] px-2 whitespace-nowrap"
                    >
                      {ONLINE_SERVICES_TRANSACTIONS_DEFERRED
                        ? 'View Saved Records'
                        : isVerified
                          ? 'Open Services Hub'
                          : 'Verify to Unlock'}
                    </button>
                  </div>

                  {ONLINE_SERVICES_TRANSACTIONS_DEFERRED && (
                    <div
                      role="status"
                      className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] px-3.5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                    >
                      <p className="text-xs text-[#78350F] leading-relaxed">
                        {ONLINE_SERVICES_MEMBER_NOTICE}
                      </p>
                      <button
                        type="button"
                        onClick={() => onNavigate('/portal/conversations/new')}
                        className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[#2E7D32] text-white text-xs font-semibold hover:bg-[#246628] whitespace-nowrap shrink-0"
                      >
                        Member Communications
                      </button>
                    </div>
                  )}

                  <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                    <button
                      type="button"
                      disabled={txDisabled}
                      onClick={() => {
                        if (!txDisabled) onNavigate('/portal/services?action=loan');
                      }}
                      className="text-left rounded-2xl border border-[#E2E5E2] bg-[#FAFAFA] hover:bg-[#EEF7EA] hover:border-[#6DBE45] disabled:opacity-55 disabled:hover:bg-[#FAFAFA] disabled:hover:border-[#E2E5E2] disabled:cursor-not-allowed p-3.5 transition-colors min-h-[88px] flex flex-col justify-between"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Landmark className="w-5 h-5 text-[#2E7D32]" />
                        {txDisabled && <Lock className="w-3.5 h-3.5 text-[#92400E]" />}
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-[#1E241E]">Apply for Loan</p>
                        <p className="text-[11px] text-[#6B726B]">
                          {ONLINE_SERVICES_TRANSACTIONS_DEFERRED
                            ? 'Temporarily unavailable'
                            : isVerified
                              ? 'With digital co-makers'
                              : 'Verified members only'}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      disabled={txDisabled}
                      onClick={() => {
                        if (!txDisabled) onNavigate('/portal/services?action=withdrawal');
                      }}
                      className="text-left rounded-2xl border border-[#E2E5E2] bg-[#FAFAFA] hover:bg-[#EEF7EA] hover:border-[#6DBE45] disabled:opacity-55 disabled:hover:bg-[#FAFAFA] disabled:hover:border-[#E2E5E2] disabled:cursor-not-allowed p-3.5 transition-colors min-h-[88px] flex flex-col justify-between"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Wallet className="w-5 h-5 text-[#2E7D32]" />
                        {txDisabled && <Lock className="w-3.5 h-3.5 text-[#92400E]" />}
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-[#1E241E]">Savings Withdrawal</p>
                        <p className="text-[11px] text-[#6B726B]">
                          {ONLINE_SERVICES_TRANSACTIONS_DEFERRED
                            ? 'Temporarily unavailable'
                            : isVerified
                              ? 'Bank, e-wallet, or pickup'
                              : 'Verified members only'}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      disabled={txDisabled}
                      onClick={() => {
                        if (!txDisabled) onNavigate('/portal/services?action=sukli');
                      }}
                      className="text-left rounded-2xl border border-[#E2E5E2] bg-[#FAFAFA] hover:bg-[#EEF7EA] hover:border-[#6DBE45] disabled:opacity-55 disabled:hover:bg-[#FAFAFA] disabled:hover:border-[#E2E5E2] disabled:cursor-not-allowed p-3.5 transition-colors min-h-[88px] flex flex-col justify-between"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Coins className="w-5 h-5 text-[#2E7D32]" />
                        {txDisabled && <Lock className="w-3.5 h-3.5 text-[#92400E]" />}
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-[#1E241E]">Request Sukli</p>
                        <p className="text-[11px] text-[#6B726B]">
                          {ONLINE_SERVICES_TRANSACTIONS_DEFERRED
                            ? 'Temporarily unavailable'
                            : isVerified
                              ? 'Excess payment refund'
                              : 'Verified members only'}
                        </p>
                      </div>
                    </button>
                    <button
                      type="button"
                      disabled={txDisabled}
                      onClick={() => {
                        if (!txDisabled) onNavigate('/portal/services?tab=comakers');
                      }}
                      className="text-left rounded-2xl border border-[#E2E5E2] bg-[#FAFAFA] hover:bg-[#EEF7EA] hover:border-[#6DBE45] disabled:opacity-55 disabled:hover:bg-[#FAFAFA] disabled:hover:border-[#E2E5E2] disabled:cursor-not-allowed p-3.5 transition-colors min-h-[88px] flex flex-col justify-between"
                    >
                      <div className="flex items-center justify-between">
                        <Handshake className="w-5 h-5 text-[#2E7D32]" />
                        {txDisabled ? (
                          <Lock className="w-3.5 h-3.5 text-[#92400E]" />
                        ) : (
                          (data.metrics.pendingComakerCount ?? 0) > 0 && (
                            <span className="font-mono text-xs font-bold text-[#B45309] tabular-nums">
                              {data.metrics.pendingComakerCount} pending
                            </span>
                          )
                        )}
                      </div>
                      <div>
                        <p className="text-sm font-semibold text-[#1E241E]">Co-Maker Approvals</p>
                        <p className="text-[11px] text-[#6B726B]">
                          {ONLINE_SERVICES_TRANSACTIONS_DEFERRED
                            ? 'Temporarily unavailable'
                            : isVerified
                              ? 'Approve fellow members'
                              : 'Verified members only'}
                        </p>
                      </div>
                    </button>
                  </div>

                  {/* QPSTEMPC Dormitel Booking Shortcut (Open to All Members; Verified Member Rate Highlighted) */}
                  <button
                    type="button"
                    onClick={() => onNavigate('/portal/dormitel')}
                    className="w-full text-left rounded-2xl border border-[#DCE8D7] bg-[#F4F8F2] hover:bg-[#EEF7EA] hover:border-[#6DBE45] p-3.5 sm:p-4 transition-colors flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-white border border-[#DCE8D7] text-[#2E7D32] flex items-center justify-center shrink-0">
                        <BedDouble className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#1E241E]">
                          QPSTEMPC Dormitel Room Booking
                        </p>
                        <p className="text-xs text-[#375A39] truncate">
                          {isVerified
                            ? 'Verified Member Rate active · Check Lucena City room availability & manage stays'
                            : 'Check live Lucena City room availability · Verify membership for Member Rates'}
                        </p>
                      </div>
                    </div>
                    <ChevronRight className="w-4 h-4 text-[#2E7D32] shrink-0" />
                  </button>
                </section>
              );
            })()}

            {/* Compact 2x2 Summary Metrics */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <button
                type="button"
                onClick={() => onNavigate('/portal/services')}
                className="text-left rounded-2xl bg-white border border-[#E2E5E2] p-4 hover:border-[#6DBE45] transition-colors min-h-[84px]"
              >
                <p className="text-xs text-[#6B726B]">Active Applications</p>
                <p className="text-2xl font-bold font-mono tabular-nums text-[#1E241E] mt-1">
                  {data.metrics.activeApplicationCount ?? 0}
                </p>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/portal/conversations')}
                className="text-left rounded-2xl bg-white border border-[#E2E5E2] p-4 hover:border-[#6DBE45] transition-colors min-h-[84px]"
              >
                <p className="text-xs text-[#6B726B]">Unread Staff Replies</p>
                <p className={`text-2xl font-bold font-mono tabular-nums mt-1 ${data.metrics.unreadReplies > 0 ? 'text-[#2E7D32]' : 'text-[#1E241E]'}`}>
                  {data.metrics.unreadReplies}
                </p>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/portal/notifications')}
                className="text-left rounded-2xl bg-white border border-[#E2E5E2] p-4 hover:border-[#6DBE45] transition-colors min-h-[84px]"
              >
                <p className="text-xs text-[#6B726B]">Unread Notifications</p>
                <p className="text-2xl font-bold font-mono tabular-nums text-[#1E241E] mt-1">
                  {data.metrics.unreadNotifications}
                </p>
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/portal/profile')}
                className="text-left rounded-2xl bg-white border border-[#E2E5E2] p-4 hover:border-[#6DBE45] transition-colors min-h-[84px]"
              >
                <p className="text-xs text-[#6B726B]">Document Quota Used</p>
                <p className="text-lg font-bold font-mono tabular-nums text-[#1E241E] mt-1">
                  {(data.policy.storageUsedBytes / (1024 * 1024)).toFixed(1)} / {Math.round(data.policy.storageQuotaBytes / (1024 * 1024))} MB
                </p>
              </button>
            </div>

            {/* Active Conversations & Recent History */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
              <section className="lg:col-span-7 rounded-2xl bg-white border border-[#E2E5E2] p-5 space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-semibold text-[#1E241E]">
                    Active & Recent Conversations
                  </h2>
                  <button
                    type="button"
                    onClick={() => onNavigate('/portal/conversations')}
                    className="text-xs font-semibold text-[#2E7D32] hover:underline min-h-[40px] px-2"
                  >
                    View All ({data.metrics.totalConversationCount})
                  </button>
                </div>

                {data.recentConversations.length === 0 ? (
                  <EmptyState
                    title="No conversations yet"
                    description="Start a conversation to message Loans, Collection, Membership, Dormitel, WebTech, or General Inquiries."
                    action={
                      <button
                        type="button"
                        onClick={() => onNavigate('/portal/conversations/new')}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-[#2E7D32] text-white text-xs font-semibold"
                      >
                        Start First Conversation
                      </button>
                    }
                  />
                ) : (
                  <div className="divide-y divide-[#ECEEEC]">
                    {data.recentConversations.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => onNavigate(`/portal/conversations/${c.id}`)}
                        className="w-full text-left py-3.5 px-2 -mx-2 rounded-xl hover:bg-[#FAFAFA] flex items-center justify-between gap-3 min-h-[64px]"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-2 text-xs text-[#6B726B]">
                            <span className="font-mono text-[#2E7D32] font-semibold">{c.conversation_code}</span>
                            <span>·</span>
                            <span>{c.category_name}</span>
                            {c.unread_count > 0 && (
                              <span className="font-semibold text-[#2E7D32]">
                                · {c.unread_count} new reply
                              </span>
                            )}
                          </div>
                          <p className="text-sm font-semibold text-[#1E241E] truncate mt-0.5">{c.subject}</p>
                          <p className="text-xs text-[#6B726B] truncate mt-0.5">
                            {c.department_name} · {c.last_message_preview || 'No messages'}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <StatusIndicator status={c.status} />
                          <ChevronRight className="w-4 h-4 text-[#9E9E9E]" />
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </section>

              <div className="lg:col-span-5 space-y-5">
                {/* Announcements */}
                <section className="rounded-2xl bg-white border border-[#E2E5E2] p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-base font-semibold text-[#1E241E] flex items-center gap-2">
                      <Megaphone className="w-4 h-4 text-[#2E7D32]" />
                      <span>Announcements</span>
                    </h2>
                    <button
                      type="button"
                      onClick={() => onNavigate('/portal/announcements')}
                      className="text-xs font-semibold text-[#2E7D32]"
                    >
                      See All
                    </button>
                  </div>
                  <div className="space-y-2.5">
                    {data.announcements.map((a) => (
                      <div key={a.id} className="p-3 rounded-xl bg-[#FAFAFA] border border-[#ECEEEC]">
                        <p className="text-xs font-semibold text-[#1E241E]">{a.title}</p>
                        <p className="text-xs text-[#6B726B] mt-0.5">{a.summary}</p>
                      </div>
                    ))}
                  </div>
                </section>

                {/* Quick Help & FAQs */}
                <section className="rounded-2xl bg-white border border-[#E2E5E2] p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-base font-semibold text-[#1E241E] flex items-center gap-2">
                      <HelpCircle className="w-4 h-4 text-[#2E7D32]" />
                      <span>Help & Support</span>
                    </h2>
                    <button
                      type="button"
                      onClick={() => onNavigate('/portal/help')}
                      className="text-xs font-semibold text-[#2E7D32]"
                    >
                      Help Center
                    </button>
                  </div>
                  <div className="space-y-2">
                    {data.faqs.slice(0, 3).map((faq) => (
                      <button
                        key={faq.id}
                        type="button"
                        onClick={() => onNavigate('/portal/help')}
                        className="w-full text-left p-2.5 rounded-xl hover:bg-[#FAFAFA] border border-[#ECEEEC] flex items-center justify-between gap-2 min-h-[44px]"
                      >
                        <span className="text-xs font-medium text-[#1E241E] truncate">{faq.title}</span>
                        <ChevronRight className="w-4 h-4 text-[#9E9E9E] shrink-0" />
                      </button>
                    ))}
                  </div>
                </section>
              </div>
            </div>
          </>
        )}
      </div>
    </MemberShell>
  );
}

/* -------------------------------------------------------------------------- */
/* Screen 8: Member Profile                                                   */
/* -------------------------------------------------------------------------- */

export function PortalProfilePage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { member, refreshMember } = useMemberAuth();
  const [fullName, setFullName] = useState(member?.fullName || '');
  const [email, setEmail] = useState(member?.email || '');
  const [employeeNumber, setEmployeeNumber] = useState(member?.employeeNumber || '');
  const [address, setAddress] = useState(member?.address || '');
  const [branchOrOffice, setBranchOrOffice] = useState(member?.branchOrOffice || '');
  const [occupationOrAgency, setOccupationOrAgency] = useState(member?.occupationOrAgency || '');
  const [history, setHistory] = useState<Array<{ id: number; action: string; summary: string; actor_name: string; created_at: string }>>([]);
  const [error, setError] = useState('');
  const [savedMsg, setSavedMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    memberApiGet<{
      member: NonNullable<typeof member>;
      history: typeof history;
    }>('/api/portal/me/profile')
      .then((res) => {
        setFullName(res.member.fullName);
        setEmail(res.member.email || '');
        setEmployeeNumber(res.member.employeeNumber || '');
        setAddress(res.member.address || '');
        setBranchOrOffice(res.member.branchOrOffice || '');
        setOccupationOrAgency(res.member.occupationOrAgency || '');
        setHistory(res.history);
      })
      .catch(() => {});
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSavedMsg('');
    setBusy(true);
    try {
      await memberApiPatch('/api/portal/me/profile', {
        fullName: member?.accountStatus === 'verified_member' ? undefined : fullName,
        email,
        employeeNumber,
        address,
        branchOrOffice,
        occupationOrAgency,
      });
      await refreshMember();
      setSavedMsg('Profile updated successfully.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save profile.');
    } finally {
      setBusy(false);
    }
  };

  if (!member) return null;

  return (
    <MemberShell currentPath="/portal/profile" onNavigate={onNavigate} title="My Profile">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 rounded-3xl bg-white border border-[#E2E5E2] p-6 space-y-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="font-display text-xl font-bold text-[#1E241E]">Member Profile</h1>
              <p className="text-xs text-[#6B726B] mt-0.5 font-mono">
                {member.memberCode} · Mobile: {member.mobileNumber}
              </p>
            </div>
            <StatusIndicator status={member.accountStatus} />
          </div>

          {error && <ErrorBanner message={error} />}
          {savedMsg && (
            <div className="rounded-xl bg-[#EEF7EA] border border-[#C5E1B8] px-3.5 py-2.5 text-xs text-[#2E7D32]">
              {savedMsg}
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-4">
            <div>
              <label className={labelClass}>
                Full Name {member.accountStatus === 'verified_member' && '(Verified — Locked)'}
              </label>
              <input
                type="text"
                disabled={member.accountStatus === 'verified_member'}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                className={`${inputClass} min-h-[44px] disabled:bg-[#F5F5F5]`}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>Mobile Number</label>
                <input
                  type="text"
                  disabled
                  value={`${member.mobileNumber} (${member.mobileVerified ? 'Verified' : 'Unverified'})`}
                  className={`${inputClass} min-h-[44px] bg-[#F5F5F5]`}
                />
              </div>
              <div>
                <label className={labelClass}>Email Address</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className={`${inputClass} min-h-[44px]`}
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>Employee Number</label>
                <input
                  type="text"
                  maxLength={60}
                  value={employeeNumber}
                  onChange={(e) => setEmployeeNumber(e.target.value)}
                  placeholder="DepEd / Agency Employee No."
                  className={`${inputClass} min-h-[44px]`}
                />
                <p className="text-[11px] text-[#6B726B] mt-1">
                  Auto-fills Sukli, Withdrawal, Loan Assessment, and Collection forms.
                </p>
              </div>
              <div>
                <label className={labelClass}>Membership Reference</label>
                <input
                  type="text"
                  disabled
                  value={member.membershipNumber || 'Not yet submitted'}
                  className={`${inputClass} min-h-[44px] bg-[#F5F5F5]`}
                />
              </div>
            </div>

            <div>
              <label className={labelClass}>Branch / School / Office</label>
              <input
                type="text"
                value={branchOrOffice}
                onChange={(e) => setBranchOrOffice(e.target.value)}
                className={`${inputClass} min-h-[44px]`}
              />
            </div>

            <div>
              <label className={labelClass}>Address</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                className={`${inputClass} min-h-[44px]`}
              />
            </div>

            <div>
              <label className={labelClass}>Occupation / Agency</label>
              <input
                type="text"
                value={occupationOrAgency}
                onChange={(e) => setOccupationOrAgency(e.target.value)}
                className={`${inputClass} min-h-[44px]`}
              />
            </div>

            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="submit"
                disabled={busy}
                className="min-h-[44px] px-5 py-2 rounded-xl bg-[#2E7D32] text-white text-sm font-semibold hover:bg-[#246628]"
              >
                {busy ? 'Saving...' : 'Save Permitted Updates'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/portal/security')}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-[#BDBDBD] bg-white text-xs font-semibold text-[#1E241E]"
              >
                Security & MFA Settings
              </button>
            </div>
          </form>
        </div>

        <div className="lg:col-span-5 rounded-3xl bg-white border border-[#E2E5E2] p-6 space-y-3">
          <h2 className="font-display text-base font-semibold text-[#1E241E]">Account Change History</h2>
          <div className="divide-y divide-[#ECEEEC] max-h-[460px] overflow-y-auto">
            {history.map((h) => (
              <div key={h.id} className="py-2.5 text-xs">
                <p className="font-semibold text-[#1E241E]">{h.action.replace(/_/g, ' ')}</p>
                <p className="text-[#424242] mt-0.5">{h.summary}</p>
                <p className="text-[11px] text-[#6B726B] mt-0.5">
                  {h.actor_name} · {formatDateTime(h.created_at)}
                </p>
              </div>
            ))}
          </div>
        </div>
      </div>
    </MemberShell>
  );
}

/* -------------------------------------------------------------------------- */
/* Screen 14: Notifications & Preferences                                     */
/* -------------------------------------------------------------------------- */

export function PortalNotificationsPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { refreshMember } = useMemberAuth();
  const [notifications, setNotifications] = useState<
    Array<{ id: number; title: string; body: string; category: string; link_path: string; is_read: number; created_at: string }>
  >([]);
  const [prefs, setPrefs] = useState({
    in_app_enabled: 1,
    email_enabled: 1,
    sms_enabled: 1,
    announcements_enabled: 1,
    security_alerts_enabled: 1,
  });
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await memberApiGet<{
        notifications: typeof notifications;
        preferences: typeof prefs | null;
      }>('/api/portal/me/notifications');
      setNotifications(res.notifications);
      if (res.preferences) setPrefs(res.preferences);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const markAllRead = async () => {
    await memberApiPost('/api/portal/me/notifications/read-all');
    await Promise.all([load(), refreshMember()]);
  };

  const togglePref = async (key: keyof typeof prefs) => {
    const next = { ...prefs, [key]: prefs[key] ? 0 : 1 };
    setPrefs(next);
    await memberApiPut('/api/portal/me/notification-preferences', {
      inAppEnabled: Boolean(next.in_app_enabled),
      emailEnabled: Boolean(next.email_enabled),
      smsEnabled: Boolean(next.sms_enabled),
      announcementsEnabled: Boolean(next.announcements_enabled),
      securityAlertsEnabled: Boolean(next.security_alerts_enabled),
    });
  };

  return (
    <MemberShell currentPath="/portal/notifications" onNavigate={onNavigate} title="Notifications">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 rounded-3xl bg-white border border-[#E2E5E2] p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h1 className="font-display text-xl font-bold text-[#1E241E] flex items-center gap-2">
              <Bell className="w-5 h-5 text-[#2E7D32]" />
              <span>Notifications</span>
            </h1>
            <button
              type="button"
              onClick={markAllRead}
              className="min-h-[40px] px-3 py-1.5 rounded-xl border border-[#DCDCDC] text-xs font-semibold text-[#2E7D32]"
            >
              Mark All Read
            </button>
          </div>
          {loading ? (
            <LoadingRows rows={4} />
          ) : notifications.length === 0 ? (
            <EmptyState title="No notifications yet" description="Replies, verification updates, and cooperative announcements appear here." />
          ) : (
            <div className="divide-y divide-[#ECEEEC]">
              {notifications.map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={async () => {
                    await memberApiPatch(`/api/portal/me/notifications/${n.id}/read`);
                    void refreshMember();
                    onNavigate(n.link_path || '/portal');
                  }}
                  className={`w-full text-left py-3 px-2 rounded-xl hover:bg-[#FAFAFA] ${n.is_read ? 'opacity-75' : ''}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-sm font-semibold text-[#1E241E]">{n.title}</p>
                    <span className="text-[11px] text-[#6B726B]">{formatDateTime(n.created_at)}</span>
                  </div>
                  <p className="text-xs text-[#424242] mt-0.5">{n.body}</p>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="lg:col-span-4 rounded-3xl bg-white border border-[#E2E5E2] p-5 space-y-3 h-fit">
          <h2 className="font-display text-base font-semibold text-[#1E241E]">Notification Channels</h2>
          <p className="text-xs text-[#6B726B]">
            SMS & Email alerts dispatch automatically when cooperative gateways are configured; in-app notifications are always instant.
          </p>
          {[
            { key: 'in_app_enabled' as const, label: 'In-App Notifications' },
            { key: 'email_enabled' as const, label: 'Email Alerts' },
            { key: 'sms_enabled' as const, label: 'SMS Alerts' },
            { key: 'announcements_enabled' as const, label: 'Cooperative Announcements' },
            { key: 'security_alerts_enabled' as const, label: 'Security Alerts' },
          ].map((item) => (
            <label
              key={item.key}
              className="flex items-center justify-between min-h-[44px] text-xs font-medium text-[#1E241E] cursor-pointer"
            >
              <span>{item.label}</span>
              <input
                type="checkbox"
                checked={Boolean(prefs[item.key])}
                onChange={() => togglePref(item.key)}
                className="w-4 h-4 accent-[#2E7D32]"
              />
            </label>
          ))}
        </div>
      </div>
    </MemberShell>
  );
}

/* -------------------------------------------------------------------------- */
/* Screen 15 & 16: Help Center & Cooperative Announcements                    */
/* -------------------------------------------------------------------------- */

export function PortalHelpCenterPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [articles, setArticles] = useState<
    Array<{ id: number; title: string; category: string; article_type: string; summary: string; content_markdown: string }>
  >([]);
  const [q, setQ] = useState('');
  const [category, setCategory] = useState('');

  useEffect(() => {
    const qs = new URLSearchParams();
    if (q.trim()) qs.set('q', q.trim());
    if (category) qs.set('category', category);
    memberApiGet<{ articles: typeof articles }>(`/api/portal/public/help?${qs}`)
      .then((res) => setArticles(res.articles))
      .catch(() => {});
  }, [q, category]);

  return (
    <MemberShell currentPath="/portal/help" onNavigate={onNavigate} title="Help Center">
      <div className="space-y-5">
        <div className="rounded-3xl bg-white border border-[#E2E5E2] p-6 space-y-4">
          <h1 className="font-display text-2xl font-bold text-[#1E241E] flex items-center gap-2">
            <BookOpen className="w-5 h-5 text-[#2E7D32]" />
            <span>QPSTEMPC Member Help Center & FAQs</span>
          </h1>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search FAQs and guides..."
              className={`${inputClass} sm:col-span-2 min-h-[44px]`}
            />
            <select value={category} onChange={(e) => setCategory(e.target.value)} className={`${inputClass} min-h-[44px]`}>
              <option value="">All Topics</option>
              <option value="Membership">Membership</option>
              <option value="Loans">Loans</option>
              <option value="Collection">Collection</option>
              <option value="Dormitel">Dormitel</option>
              <option value="WebTech">WebTech</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {articles.map((art) => (
            <article key={art.id} className="rounded-2xl bg-white border border-[#E2E5E2] p-5 space-y-2">
              <div className="flex items-center justify-between text-xs text-[#2E7D32] font-semibold">
                <span>{art.category}</span>
                <span className="uppercase">{art.article_type}</span>
              </div>
              <h2 className="font-display text-base font-bold text-[#1E241E]">{art.title}</h2>
              <p className="text-xs text-[#6B726B]">{art.summary}</p>
              <div className="pt-2 border-t border-[#ECEEEC] text-xs text-[#424242] whitespace-pre-wrap leading-relaxed">
                {art.content_markdown}
              </div>
            </article>
          ))}
        </div>
      </div>
    </MemberShell>
  );
}

export function PortalAnnouncementsPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { member } = useMemberAuth();
  const [announcements, setAnnouncements] = useState<
    Array<{ id: number; title: string; summary: string; body: string; priority: string; is_pinned: number; published_at: string }>
  >([]);
  const [acknowledged, setAcknowledged] = useState<Set<number>>(new Set());
  const [ackError, setAckError] = useState('');

  useEffect(() => {
    memberApiGet<{ announcements: typeof announcements }>('/api/portal/public/announcements')
      .then((res) => setAnnouncements(res.announcements))
      .catch(() => {});
    if (member) {
      memberApiGet<{ acknowledgments: Array<{ announcement_id: number }> }>(
        '/api/portal/me/announcements/acknowledgments'
      )
        .then((res) => setAcknowledged(new Set(res.acknowledgments.map((row) => row.announcement_id))))
        .catch(() => {});
    }
  }, [member]);

  const acknowledge = async (announcementId: number) => {
    setAckError('');
    try {
      await memberApiPost(`/api/portal/me/announcements/${announcementId}/acknowledge`);
      setAcknowledged((prev) => new Set([...prev, announcementId]));
    } catch (err) {
      setAckError(err instanceof ApiError ? err.message : 'Unable to acknowledge announcement.');
    }
  };

  return (
    <MemberShell currentPath="/portal/announcements" onNavigate={onNavigate} title="Announcements">
      <div className="max-w-3xl mx-auto space-y-4">
        <h1 className="font-display text-2xl font-bold text-[#1E241E] flex items-center gap-2">
          <Megaphone className="w-5 h-5 text-[#2E7D32]" />
          <span>Cooperative Announcements</span>
        </h1>
        {ackError && <ErrorBanner message={ackError} />}
        {announcements.map((a) => (
          <article key={a.id} className="rounded-3xl bg-white border border-[#E2E5E2] p-6 space-y-2">
            <div className="flex items-center justify-between gap-2 text-xs text-[#6B726B]">
              <span className="font-semibold text-[#2E7D32] uppercase">{a.priority}</span>
              <span>{formatDateTime(a.published_at)}</span>
            </div>
            <h2 className="font-display text-lg font-bold text-[#1E241E]">{a.title}</h2>
            {a.summary && <p className="text-sm font-medium text-[#424242]">{a.summary}</p>}
            <p className="text-sm text-[#424242] whitespace-pre-wrap leading-relaxed pt-1">{a.body}</p>
            {member && (
              <div className="pt-3">
                {acknowledged.has(a.id) ? (
                  <span className="inline-flex items-center gap-1.5 rounded-xl bg-[#EEF7EA] border border-[#C5E1B8] px-3 py-2 text-xs font-semibold text-[#2E7D32]">
                    <CheckCircle2 className="w-4 h-4" />
                    Acknowledged
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={() => void acknowledge(a.id)}
                    className="min-h-[44px] px-4 py-2 rounded-xl bg-[#2E7D32] text-white text-xs font-semibold"
                  >
                    Acknowledge Notice
                  </button>
                )}
              </div>
            )}
          </article>
        ))}
      </div>
    </MemberShell>
  );
}

/* -------------------------------------------------------------------------- */
/* Screen 17: Account Security (Password Change, MFA, Sessions, Login History)*/
/* -------------------------------------------------------------------------- */

export function PortalSecurityPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { member, refreshMember } = useMemberAuth();
  const [sec, setSec] = useState<{
    mfaEnabled: boolean;
    sessions: Array<{ id: number; ip_address: string; user_agent: string; last_active_at: string; isCurrent: boolean }>;
    loginHistory: Array<{ id: number; event_type: string; ip_address: string; risk_flag: number; details: string; created_at: string }>;
  } | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [mfaSetup, setMfaSetup] = useState<{ qrDataUrl: string; secret: string } | null>(null);
  const [mfaVerifyCode, setMfaVerifyCode] = useState('');
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [disablePw, setDisablePw] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    const res = await memberApiGet<NonNullable<typeof sec>>('/api/portal/me/security');
    setSec(res);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handlePasswordChange = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      await memberApiPost('/api/portal/me/change-password', {
        currentPassword,
        newPassword,
        confirmPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setNotice('Password updated and other sessions revoked.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update password.');
    }
  };

  const startMfaSetup = async () => {
    setError('');
    const res = await memberApiPost<{ qrDataUrl: string; secret: string }>('/api/portal/me/mfa/setup');
    setMfaSetup(res);
  };

  const confirmMfaEnable = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const res = await memberApiPost<{ backupCodes: string[] }>('/api/portal/me/mfa/enable', {
        code: mfaVerifyCode,
      });
      setBackupCodes(res.backupCodes);
      setMfaSetup(null);
      setMfaVerifyCode('');
      await Promise.all([load(), refreshMember()]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Invalid TOTP code.');
    }
  };

  const handleDisableMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await memberApiPost('/api/portal/me/mfa/disable', { password: disablePw });
      setDisablePw('');
      await Promise.all([load(), refreshMember()]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to disable MFA.');
    }
  };

  if (!member || !sec) {
    return (
      <MemberShell currentPath="/portal/security" onNavigate={onNavigate} title="Account Security">
        <LoadingRows rows={5} />
      </MemberShell>
    );
  }

  return (
    <MemberShell currentPath="/portal/security" onNavigate={onNavigate} title="Account Security">
      <div className="space-y-5">
        {error && <ErrorBanner message={error} />}
        {notice && (
          <div className="rounded-xl bg-[#EEF7EA] border border-[#C5E1B8] px-4 py-3 text-xs text-[#2E7D32]">
            {notice}
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Password Rotation */}
          <section className="rounded-3xl bg-white border border-[#E2E5E2] p-6 space-y-4">
            <h1 className="font-display text-lg font-bold text-[#1E241E] flex items-center gap-2">
              <Lock className="w-4 h-4 text-[#2E7D32]" />
              <span>Change Password</span>
            </h1>
            <form onSubmit={handlePasswordChange} className="space-y-3">
              <div>
                <label className={labelClass}>Current Password</label>
                <input type="password" required value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)} className={`${inputClass} min-h-[44px]`} />
              </div>
              <div>
                <label className={labelClass}>New Password (10+ chars, letter + number)</label>
                <input type="password" required value={newPassword} onChange={(e) => setNewPassword(e.target.value)} className={`${inputClass} min-h-[44px]`} />
              </div>
              <div>
                <label className={labelClass}>Confirm New Password</label>
                <input type="password" required value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className={`${inputClass} min-h-[44px]`} />
              </div>
              <button type="submit" className="min-h-[44px] px-4 py-2 rounded-xl bg-[#2E7D32] text-white text-xs font-semibold">
                Update Password
              </button>
            </form>
          </section>

          {/* Two-Factor Authentication */}
          <section className="rounded-3xl bg-white border border-[#E2E5E2] p-6 space-y-4">
            <h2 className="font-display text-lg font-bold text-[#1E241E] flex items-center gap-2">
              <Shield className="w-4 h-4 text-[#2E7D32]" />
              <span>Multi-Factor Authentication (TOTP)</span>
            </h2>
            {backupCodes.length > 0 && (
              <div className="rounded-xl bg-[#EEF7EA] border border-[#C5E1B8] p-3 text-xs space-y-1">
                <p className="font-semibold text-[#2E7D32]">Save your one-time backup codes:</p>
                <p className="font-mono text-[#1E241E]">{backupCodes.join('  ·  ')}</p>
              </div>
            )}

            {sec.mfaEnabled ? (
              <form onSubmit={handleDisableMfa} className="space-y-3">
                <p className="text-xs text-[#2E7D32] font-semibold flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" /> TOTP MFA is Active
                </p>
                <input
                  type="password"
                  required
                  value={disablePw}
                  onChange={(e) => setDisablePw(e.target.value)}
                  placeholder="Enter password to disable MFA"
                  className={`${inputClass} min-h-[44px]`}
                />
                <button type="submit" className="min-h-[44px] px-4 py-2 rounded-xl border border-[#B91C1C] text-[#B91C1C] text-xs font-semibold">
                  Disable MFA
                </button>
              </form>
            ) : mfaSetup ? (
              <form onSubmit={confirmMfaEnable} className="space-y-3">
                <img src={mfaSetup.qrDataUrl} alt="MFA QR Code" className="w-36 h-36 border rounded-xl" />
                <p className="text-xs font-mono text-[#6B726B] break-all">Secret: {mfaSetup.secret}</p>
                <input
                  type="text"
                  required
                  maxLength={6}
                  value={mfaVerifyCode}
                  onChange={(e) => setMfaVerifyCode(e.target.value)}
                  placeholder="Enter 6-digit code"
                  className={`${inputClass} min-h-[44px]`}
                />
                <button type="submit" className="min-h-[44px] px-4 py-2 rounded-xl bg-[#2E7D32] text-white text-xs font-semibold">
                  Verify & Activate MFA
                </button>
              </form>
            ) : (
              <div className="space-y-3">
                <p className="text-xs text-[#6B726B]">
                  Protect your cooperative account with an authenticator app in addition to your password.
                </p>
                <button type="button" onClick={startMfaSetup} className="min-h-[44px] px-4 py-2 rounded-xl bg-[#2E7D32] text-white text-xs font-semibold">
                  Set Up Authenticator MFA
                </button>
              </div>
            )}
          </section>
        </div>

        {/* Active Sessions & Login History */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="rounded-3xl bg-white border border-[#E2E5E2] p-6 space-y-3">
            <h2 className="font-display text-base font-bold text-[#1E241E]">Active Sessions</h2>
            <div className="divide-y divide-[#ECEEEC]">
              {sec.sessions.map((s) => (
                <div key={s.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-[#1E241E] truncate">
                      {s.isCurrent ? 'Current Device' : 'Signed-In Device'} · <span className="font-mono">{s.ip_address}</span>
                    </p>
                    <p className="text-[#6B726B] truncate">{s.user_agent || 'Web Client'}</p>
                  </div>
                  {!s.isCurrent && (
                    <button
                      type="button"
                      onClick={async () => {
                        await memberApiDelete(`/api/portal/me/sessions/${s.id}`);
                        await load();
                      }}
                      className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-[#B91C1C] hover:bg-[#FEF2F2]"
                      aria-label="Revoke session"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-3xl bg-white border border-[#E2E5E2] p-6 space-y-3">
            <h2 className="font-display text-base font-bold text-[#1E241E]">Recent Login History</h2>
            <div className="divide-y divide-[#ECEEEC] max-h-64 overflow-y-auto">
              {sec.loginHistory.map((h) => (
                <div key={h.id} className="py-2 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="font-semibold text-[#1E241E] capitalize">{h.event_type.replace(/_/g, ' ')}</span>
                    <span className="font-mono text-[#6B726B]">{h.ip_address}</span>
                  </div>
                  <p className="text-[#6B726B] mt-0.5">{h.details}</p>
                  <p className="text-[10px] text-[#8E948E]">{formatDateTime(h.created_at)}</p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </MemberShell>
  );
}
