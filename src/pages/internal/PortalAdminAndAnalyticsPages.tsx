import React, { useCallback, useEffect, useState } from 'react';
import {
  CheckCircle2,
  FolderCog,
  Megaphone,
  Plus,
  Search,
  Settings,
  UserCheck,
  X,
  XCircle,
} from 'lucide-react';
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
  StatusIndicator,
} from '../../components/ui/Primitives.tsx';
import { StaffPicker } from '../../components/ui/AsyncEntityPicker.tsx';
import { PaginationBar } from '../../components/ui/PaginationBar.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { ApiError, apiGet, apiPatch, apiPost, apiPut } from '../../lib/api.ts';
import type { Department } from '../../types/domain.ts';
import { WebContentManagerPanel } from './WebContentManagerPanel.tsx';

export function PortalGovernanceAdminPage({
  onNavigate,
}: {
  onNavigate?: (path: string) => void;
}) {
  const { hasPermission } = useAuth();
  const canVerify = hasPermission('portal.members.verify');
  const canAdmin = hasPermission('portal.admin');
  const canContent = hasPermission('portal.content.manage') || canAdmin;

  const [tab, setTab] = useState<'verifications' | 'routing' | 'policies' | 'content'>(() => {
    const t = new URLSearchParams(window.location.search).get('tab');
    if (t === 'routing' || t === 'policies' || t === 'content') return t;
    return canVerify ? 'verifications' : canAdmin ? 'routing' : 'content';
  });

  const [members, setMembers] = useState<
    Array<{
      id: number;
      member_code: string;
      full_name: string;
      mobile_number: string;
      email: string | null;
      membership_number: string;
      date_of_birth: string;
      branch_or_office: string;
      account_status: string;
      verification_notes: string;
      verification_submitted_at: string | null;
      conversation_count: number;
    }>
  >([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [memberSearch, setMemberSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [categories, setCategories] = useState<
    Array<{
      id: number;
      name: string;
      description: string;
      default_department_id: number;
      department_name: string;
      default_assignee_id: number | null;
      default_assignee_name: string | null;
      priority_default: string;
      sla_first_response_hours: number;
      sla_resolution_hours: number;
      is_active: number;
      sort_order: number;
    }>
  >([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [settings, setSettings] = useState({
    maxAttachmentMb: 10,
    memberStorageQuotaMb: 50,
    allowedExtensions: 'jpg,jpeg,png,pdf',
    allowMemberReopenDays: 7,
    retentionDays: 1825,
    maxOpenConversationsPerDept: 1,
    maxOpenConversationsTotal: 3,
    autoAcknowledgeMessage: '',
    businessHoursEnabled: true,
    businessHoursTimezone: 'Asia/Manila',
    businessHoursStart: '08:00',
    businessHoursEnd: '17:00',
    businessDays: [1, 2, 3, 4, 5] as number[],
    awayMessageTemplate: '',
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Category modal
  const [catOpen, setCatOpen] = useState(false);
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catDeptId, setCatDeptId] = useState('');
  const [catSlaFirst, setCatSlaFirst] = useState('8');
  const [catSlaRes, setCatSlaRes] = useState('48');

  const [membersLoading, setMembersLoading] = useState(false);
  const [memberPage, setMemberPage] = useState(0);
  const [membersTotal, setMembersTotal] = useState(0);
  const MEMBERS_PAGE_SIZE = 25;

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(memberSearch.trim());
    }, 200);
    return () => window.clearTimeout(timer);
  }, [memberSearch]);

  useEffect(() => {
    setMemberPage(0);
  }, [statusFilter, debouncedSearch]);

  const loadMembers = useCallback(async () => {
    if (!canVerify && !canAdmin) return;
    setMembersLoading(true);
    try {
      const params = new URLSearchParams({
        limit: String(MEMBERS_PAGE_SIZE),
        offset: String(memberPage * MEMBERS_PAGE_SIZE),
      });
      if (statusFilter) params.set('status', statusFilter);
      if (debouncedSearch) params.set('q', debouncedSearch);
      const r = await apiGet<{ members: typeof members; total?: number }>(
        `/api/internal/portal-admin/members?${params.toString()}`
      );
      setMembers(r.members);
      setMembersTotal(r.total ?? r.members.length);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load member accounts.');
    } finally {
      setMembersLoading(false);
    }
  }, [canVerify, canAdmin, statusFilter, debouncedSearch, memberPage]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const promises: Promise<void>[] = [];
      if (canVerify || canAdmin) {
        const params = new URLSearchParams({
          limit: String(MEMBERS_PAGE_SIZE),
          offset: '0',
        });
        if (statusFilter) params.set('status', statusFilter);
        if (debouncedSearch) params.set('q', debouncedSearch);
        promises.push(
          apiGet<{ members: typeof members; total?: number }>(
            `/api/internal/portal-admin/members?${params.toString()}`
          ).then((r) => {
            setMembers(r.members);
            setMembersTotal(r.total ?? r.members.length);
          })
        );
      }
      if (canAdmin) {
        promises.push(
          apiGet<{ categories: typeof categories }>('/api/internal/portal-admin/categories').then((r) =>
            setCategories(r.categories)
          ),
          apiGet<{
            settings: {
              maxAttachmentMb: number;
              memberStorageQuotaMb: number;
              allowedExtensions: string[];
              allowMemberReopenDays: number;
              retentionDays: number;
              maxOpenConversationsPerDept: number;
              maxOpenConversationsTotal: number;
              autoAcknowledgeMessage: string;
              businessHoursEnabled: boolean;
              businessHoursTimezone: string;
              businessHoursStart: string;
              businessHoursEnd: string;
              businessDays: number[];
              awayMessageTemplate: string;
            };
          }>('/api/internal/portal-admin/settings').then((r) =>
            setSettings({
              ...r.settings,
              allowedExtensions: r.settings.allowedExtensions.join(','),
            })
          ),
          apiGet<{ departments: Department[] }>('/api/org/departments').then((r) => setDepartments(r.departments))
        );
      }
      await Promise.all(promises);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load portal administration data.');
    } finally {
      setLoading(false);
    }
  }, [canVerify, canAdmin]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!loading) {
      void loadMembers();
    }
  }, [loadMembers]);

  const handleVerifyDecision = async (memberId: number, decision: 'approve' | 'reject') => {
    setError('');
    try {
      await apiPost(`/api/internal/portal-admin/members/${memberId}/verify`, {
        decision,
        notes: decision === 'approve' ? 'Verified via LINK Internal Membership Review' : 'Membership reference did not match cooperative records',
      });
      setNotice(`Member verification ${decision === 'approve' ? 'approved' : 'declined'}.`);
      await loadMembers();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Verification update failed.');
    }
  };

  const handleAccountStatus = async (memberId: number, accountStatus: string) => {
    setError('');
    try {
      await apiPost(`/api/internal/portal-admin/members/${memberId}/status`, {
        accountStatus,
        reason: `Status updated by authorized staff to ${accountStatus}`,
      });
      setNotice(`Updated member account status to ${accountStatus}.`);
      await loadMembers();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Account status update failed.');
    }
  };

  const normalizedQuery = memberSearch.trim().toLowerCase();
  const visibleMembers = normalizedQuery
    ? members.filter(
        (m) =>
          m.full_name.toLowerCase().includes(normalizedQuery) ||
          (m.membership_number || '').toLowerCase().includes(normalizedQuery) ||
          (m.member_code || '').toLowerCase().includes(normalizedQuery) ||
          (m.mobile_number || '').toLowerCase().includes(normalizedQuery)
      )
    : members;

  return (
    <div className="space-y-6">
      <PageHeader
        title="Member Portal Administration & Verification"
        subtitle="Review cooperative membership verifications, configure dynamic department inquiry routing, manage document policies, and publish Help Center content."
      />

      {error && <ErrorBanner message={error} onRetry={loadAll} />}
      {notice && (
        <div className="px-4 py-2.5 rounded-lg bg-link-tint border border-link-tint-border text-xs text-link-deep">
          {notice}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {(canVerify || canAdmin) && (
          <button
            type="button"
            onClick={() => setTab('verifications')}
            className={tab === 'verifications' ? primaryBtnClass : secondaryBtnClass}
          >
            <UserCheck className="w-4 h-4" />
            <span>Membership Verification & Accounts</span>
          </button>
        )}
        {canAdmin && (
          <button
            type="button"
            onClick={() => setTab('routing')}
            className={tab === 'routing' ? primaryBtnClass : secondaryBtnClass}
          >
            <FolderCog className="w-4 h-4" />
            <span>Categories & Department Routing</span>
          </button>
        )}
        {canAdmin && (
          <button
            type="button"
            onClick={() => setTab('policies')}
            className={tab === 'policies' ? primaryBtnClass : secondaryBtnClass}
          >
            <Settings className="w-4 h-4" />
            <span>Attachments & SLA Policies</span>
          </button>
        )}
        {canContent && (
          <button
            type="button"
            onClick={() => setTab('content')}
            className={tab === 'content' ? primaryBtnClass : secondaryBtnClass}
          >
            <Megaphone className="w-4 h-4" />
            <span>Help Center & Announcements</span>
          </button>
        )}
      </div>

      {loading ? (
        <LoadingRows rows={5} />
      ) : tab === 'verifications' ? (
        <Panel
          title="Member Accounts & Verification Queue"
          action={
            <span className="text-xs text-link-text-muted font-medium">
              {membersTotal.toLocaleString()} {membersTotal === 1 ? 'member' : 'members'}
            </span>
          }
        >
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 mb-4">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-link-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="Search by member name, membership number, member code, or mobile..."
                aria-label="Search members by name or membership number"
                className={`${inputClass} pl-9 pr-8`}
              />
              {memberSearch && (
                <button
                  type="button"
                  onClick={() => setMemberSearch('')}
                  aria-label="Clear member search"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-link-text-muted hover:text-link-text-strong"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by account status"
              className={`${inputClass} sm:w-56`}
            >
              <option value="">All Account States</option>
              <option value="verification_pending">Pending Verification</option>
              <option value="verified_member">Verified Members</option>
              <option value="contact_verified">Contact Verified</option>
              <option value="registered">Registered</option>
              <option value="restricted">Restricted</option>
              <option value="suspended">Suspended</option>
            </select>
          </div>

          {membersLoading && visibleMembers.length === 0 ? (
            <LoadingRows rows={4} />
          ) : visibleMembers.length === 0 ? (
            <EmptyState
              title={memberSearch || statusFilter ? 'No matching members found' : 'No member portal accounts yet'}
              description={
                memberSearch || statusFilter
                  ? 'Try another name, membership number, or clear the active search and status filters.'
                  : 'Self-registered cooperative members appear here for verification and governance.'
              }
              action={
                memberSearch || statusFilter ? (
                  <button
                    type="button"
                    onClick={() => {
                      setMemberSearch('');
                      setStatusFilter('');
                    }}
                    className={secondaryBtnClass}
                  >
                    Clear Filters
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead>
                  <tr className="border-b border-link-border-subtle text-link-text-muted">
                    <th className="py-2 pr-3 font-medium">Member</th>
                    <th className="py-2 pr-3 font-medium">Membership Ref</th>
                    <th className="py-2 pr-3 font-medium">Branch / DOB</th>
                    <th className="py-2 pr-3 font-medium">Status</th>
                    <th className="py-2 font-medium text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-link-border-subtle">
                  {visibleMembers.map((m) => (
                    <tr key={m.id}>
                      <td className="py-2.5 pr-3">
                        <div className="font-semibold text-link-text-strong">{m.full_name}</div>
                        <div className="text-link-text-muted font-mono">{m.member_code} · {m.mobile_number}</div>
                      </td>
                      <td className="py-2.5 pr-3 font-mono">{m.membership_number || '—'}</td>
                      <td className="py-2.5 pr-3">
                        <div>{m.branch_or_office || '—'}</div>
                        <div className="text-link-text-muted">{m.date_of_birth || ''}</div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <StatusIndicator status={m.account_status} />
                      </td>
                      <td className="py-2.5 text-right space-x-2 whitespace-nowrap">
                        {canVerify && m.account_status === 'verification_pending' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleVerifyDecision(m.id, 'approve')}
                              className="px-2.5 py-1 rounded bg-link-accent-bg text-white font-medium inline-flex items-center gap-1"
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              <span>Approve</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => handleVerifyDecision(m.id, 'reject')}
                              className="px-2.5 py-1 rounded border border-[#B91C1C] text-link-danger font-medium inline-flex items-center gap-1"
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              <span>Decline</span>
                            </button>
                          </>
                        )}
                        {m.account_status !== 'suspended' ? (
                          <button
                            type="button"
                            onClick={() => handleAccountStatus(m.id, 'suspended')}
                            className="px-2.5 py-1 rounded border border-link-border-strong text-link-text hover:bg-link-danger-bg"
                          >
                            Suspend
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleAccountStatus(m.id, 'verified_member')}
                            className="px-2.5 py-1 rounded border border-link-deep text-link-deep"
                          >
                            Reactivate
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <PaginationBar
            page={memberPage}
            pageSize={MEMBERS_PAGE_SIZE}
            total={membersTotal}
            itemLabel="members"
            onPageChange={setMemberPage}
          />
        </Panel>
      ) : tab === 'routing' ? (
        <Panel
          title="Configurable Inquiry Categories & Department Routing"
          subtitle="Create, edit, reorder, or toggle inquiry channels without code changes."
          action={
            <button type="button" onClick={() => setCatOpen(true)} className={primaryBtnClass}>
              <Plus className="w-4 h-4" />
              <span>Add Category</span>
            </button>
          }
        >
          <div className="overflow-x-auto pb-24 lg:overflow-visible lg:pb-0">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-link-border-subtle text-link-text-muted">
                  <th className="py-2 pr-3 font-medium">Order</th>
                  <th className="py-2 pr-3 font-medium">Category</th>
                  <th className="py-2 pr-3 font-medium">Target Department</th>
                  <th className="py-2 pr-3 font-medium">Default Assignee</th>
                  <th className="py-2 pr-3 font-medium">SLA (1st / Res)</th>
                  <th className="py-2 font-medium text-right">Active</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-link-border-subtle">
                {categories.map((c) => (
                  <tr key={c.id}>
                    <td className="py-2.5 pr-3 font-mono">{c.sort_order}</td>
                    <td className="py-2.5 pr-3 font-semibold text-link-text-strong">{c.name}</td>
                    <td className="py-2.5 pr-3">
                      <select
                        value={c.default_department_id}
                        onChange={async (e) => {
                          await apiPatch(`/api/internal/portal-admin/categories/${c.id}`, {
                            defaultDepartmentId: Number(e.target.value),
                          });
                          await loadAll();
                        }}
                        className={inputClass}
                      >
                        {departments.map((d) => (
                          <option key={d.id} value={d.id}>
                            {d.name} ({d.code})
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="py-2.5 pr-3 min-w-[210px]">
                      <StaffPicker
                        compact
                        departmentId={c.default_department_id}
                        value={c.default_assignee_id || ''}
                        selectedLabel={c.default_assignee_name || ''}
                        onChange={async (staff) => {
                          await apiPatch(`/api/internal/portal-admin/categories/${c.id}`, {
                            defaultAssigneeId: staff ? staff.id : null,
                          });
                          await loadAll();
                        }}
                        placeholder="Search staff..."
                        emptyOptionLabel="Department Queue"
                      />
                    </td>
                    <td className="py-2.5 pr-3 font-mono">
                      {c.sla_first_response_hours}h / {c.sla_resolution_hours}h
                    </td>
                    <td className="py-2.5 text-right">
                      <button
                        type="button"
                        onClick={async () => {
                          await apiPatch(`/api/internal/portal-admin/categories/${c.id}`, {
                            isActive: !c.is_active,
                          });
                          await loadAll();
                        }}
                        className={`px-2.5 py-1 rounded text-xs font-medium border ${
                          c.is_active
                            ? 'bg-link-tint border-link-tint-border text-link-deep'
                            : 'bg-link-canvas border-link-border-strong text-link-text-muted'
                        }`}
                      >
                        {c.is_active ? 'Active' : 'Inactive'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      ) : tab === 'policies' ? (
        <Panel title="Attachment, Quota & Ticket Limit Policies">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setError('');
              try {
                await apiPut('/api/internal/portal-admin/settings', settings);
                setNotice('Portal policies saved.');
                await loadAll();
              } catch (err) {
                setError(err instanceof ApiError ? err.message : 'Failed to save portal policies.');
              }
            }}
            className="grid grid-cols-1 md:grid-cols-2 gap-4 max-w-3xl"
          >
            <div>
              <label className={labelClass}>Max Attachment Size (MB)</label>
              <input
                type="number"
                min={1}
                max={25}
                value={settings.maxAttachmentMb}
                onChange={(e) => setSettings({ ...settings, maxAttachmentMb: Number(e.target.value) })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Per-Member Storage Quota (MB)</label>
              <input
                type="number"
                min={5}
                max={500}
                value={settings.memberStorageQuotaMb}
                onChange={(e) => setSettings({ ...settings, memberStorageQuotaMb: Number(e.target.value) })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Allowed File Extensions (comma-separated)</label>
              <input
                type="text"
                value={settings.allowedExtensions}
                onChange={(e) => setSettings({ ...settings, allowedExtensions: e.target.value })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Member Reopen Window (Days)</label>
              <input
                type="number"
                min={0}
                max={90}
                value={settings.allowMemberReopenDays}
                onChange={(e) => setSettings({ ...settings, allowMemberReopenDays: Number(e.target.value) })}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Conversation & Attachment Retention (Days)</label>
              <input
                type="number"
                min={30}
                max={3650}
                value={settings.retentionDays}
                onChange={(e) => setSettings({ ...settings, retentionDays: Number(e.target.value) })}
                className={inputClass}
              />
              <p className="text-[11px] text-link-text-muted mt-1">
                Resolved or closed conversations older than this period are eligible for automated retention cleanup.
              </p>
            </div>
            <div>
              <label className={labelClass}>Max Unresolved Tickets per Department (0 = unlimited)</label>
              <input
                type="number"
                min={0}
                max={20}
                value={settings.maxOpenConversationsPerDept}
                onChange={(e) => setSettings({ ...settings, maxOpenConversationsPerDept: Number(e.target.value) })}
                className={inputClass}
              />
              <p className="text-[11px] text-link-text-muted mt-1">
                Prevents duplicate open threads per department until existing inquiries are resolved.
              </p>
            </div>
            <div>
              <label className={labelClass}>Max Total Unresolved Tickets per Member (0 = unlimited)</label>
              <input
                type="number"
                min={0}
                max={50}
                value={settings.maxOpenConversationsTotal}
                onChange={(e) => setSettings({ ...settings, maxOpenConversationsTotal: Number(e.target.value) })}
                className={inputClass}
              />
              <p className="text-[11px] text-link-text-muted mt-1">
                Caps simultaneous open tickets across all departments per member.
              </p>
            </div>
            <div className="md:col-span-2">
              <label className={labelClass}>Automated Inquiry Acknowledgement Message</label>
              <textarea
                rows={3}
                value={settings.autoAcknowledgeMessage}
                onChange={(e) => setSettings({ ...settings, autoAcknowledgeMessage: e.target.value })}
                className={inputClass}
              />
            </div>

            <div className="md:col-span-2 pt-4 mt-2 border-t border-[#E6ECE5]">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <div>
                  <h3 className="text-sm font-semibold text-link-text-strong">
                    Cooperative Office Hours & Automated Away Reply
                  </h3>
                  <p className="text-xs text-link-text-muted">
                    When members write outside office hours, the portal sends an automated system notice (max once per 12h per thread) without affecting staff response SLA.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 text-xs font-medium text-link-text-strong cursor-pointer">
                  <input
                    type="checkbox"
                    checked={settings.businessHoursEnabled}
                    onChange={(e) => setSettings({ ...settings, businessHoursEnabled: e.target.checked })}
                    className="rounded border-[#C8D2C6] text-link-deep focus:ring-link-deep"
                  />
                  <span>Enable automated away replies</span>
                </label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-3">
                <div>
                  <label className={labelClass}>Timezone</label>
                  <select
                    value={settings.businessHoursTimezone}
                    onChange={(e) => setSettings({ ...settings, businessHoursTimezone: e.target.value })}
                    className={inputClass}
                  >
                    <option value="Asia/Manila">Asia/Manila (PHT, UTC+8)</option>
                    <option value="Asia/Singapore">Asia/Singapore (SGT, UTC+8)</option>
                    <option value="UTC">UTC</option>
                  </select>
                </div>
                <div>
                  <label className={labelClass}>Opening Time</label>
                  <input
                    type="time"
                    value={settings.businessHoursStart}
                    onChange={(e) => setSettings({ ...settings, businessHoursStart: e.target.value })}
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Closing Time</label>
                  <input
                    type="time"
                    value={settings.businessHoursEnd}
                    onChange={(e) => setSettings({ ...settings, businessHoursEnd: e.target.value })}
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="mb-3">
                <label className={labelClass}>Operating Days</label>
                <div className="flex flex-wrap gap-1.5 mt-1">
                  {[
                    { day: 0, label: 'Sun' },
                    { day: 1, label: 'Mon' },
                    { day: 2, label: 'Tue' },
                    { day: 3, label: 'Wed' },
                    { day: 4, label: 'Thu' },
                    { day: 5, label: 'Fri' },
                    { day: 6, label: 'Sat' },
                  ].map((item) => {
                    const active = settings.businessDays.includes(item.day);
                    return (
                      <button
                        key={item.day}
                        type="button"
                        onClick={() => {
                          const next = active
                            ? settings.businessDays.filter((d) => d !== item.day)
                            : [...settings.businessDays, item.day].sort((a, b) => a - b);
                          setSettings({ ...settings, businessDays: next });
                        }}
                        className={`px-3 py-1.5 rounded text-xs font-medium border transition-colors ${
                          active
                            ? 'bg-link-accent-bg text-white border-link-deep'
                            : 'bg-link-surface text-link-text-muted border-[#D5DDD3] hover:bg-link-tint'
                        }`}
                      >
                        {item.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className={labelClass}>After-Hours Automated Away Message</label>
                <textarea
                  rows={3}
                  value={settings.awayMessageTemplate}
                  onChange={(e) => setSettings({ ...settings, awayMessageTemplate: e.target.value })}
                  className={inputClass}
                />
              </div>
            </div>

            <div className="md:col-span-2">
              <button type="submit" className={primaryBtnClass}>Save Portal Policies</button>
            </div>
          </form>
        </Panel>
      ) : (
        <WebContentManagerPanel onNavigate={onNavigate} />
      )}

      {/* Create Category Modal */}
      <Modal open={catOpen} onClose={() => setCatOpen(false)} title="Create Inquiry Category & Routing Rule">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await apiPost('/api/internal/portal-admin/categories', {
              name: catName,
              description: catDesc,
              defaultDepartmentId: Number(catDeptId),
              slaFirstResponseHours: Number(catSlaFirst),
              slaResolutionHours: Number(catSlaRes),
            });
            setCatOpen(false);
            setCatName('');
            setCatDesc('');
            await loadAll();
          }}
          className="space-y-3.5"
        >
          <div>
            <label className={labelClass}>Category Name</label>
            <input required type="text" value={catName} onChange={(e) => setCatName(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Description</label>
            <textarea rows={2} value={catDesc} onChange={(e) => setCatDesc(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Routed Department</label>
            <select required value={catDeptId} onChange={(e) => setCatDeptId(e.target.value)} className={inputClass}>
              <option value="">Select department...</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.name} ({d.code})</option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>First Response SLA (hrs)</label>
              <input type="number" min={1} value={catSlaFirst} onChange={(e) => setCatSlaFirst(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Resolution SLA (hrs)</label>
              <input type="number" min={1} value={catSlaRes} onChange={(e) => setCatSlaRes(e.target.value)} className={inputClass} />
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCatOpen(false)} className={secondaryBtnClass}>Cancel</button>
            <button type="submit" className={primaryBtnClass}>Create Category</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
