import React, { useState } from 'react';
import {
  Banknote,
  Building2,
  Calculator,
  ChevronDown,
  ChevronRight,
  Clock,
  History,
  Lock,
  Mail,
  Phone,
  Plus,
  Save,
  StickyNote,
  Tag,
  X,
} from 'lucide-react';
import {
  getAvatarInitials,
  getAvatarTone,
  humanizeStaffStatus,
} from '../chat/MessengerHelpers.ts';
import {
  SlaBadge,
  StaffCsatSummaryCard,
  type ConversationRating,
  type SlaStatusSummary,
} from '../chat/MessageEnhancements.tsx';
import {
  EmptyState,
  formatDate,
  formatDateTime,
  inputClass,
  primaryBtnClass,
  StatusDot,
} from '../ui/Primitives.tsx';

export interface CrmLabelChip {
  id: number;
  slug: string;
  name: string;
  color: string;
  description?: string;
  usage_count?: number;
}

export interface MemberCrmData {
  member: {
    id: number;
    member_code: string;
    full_name: string;
    mobile_number: string;
    email: string | null;
    membership_number: string;
    employee_number?: string;
    date_of_birth: string;
    branch_or_office: string;
    address: string;
    occupation_or_agency: string;
    account_status: string;
    mobile_verified: number;
    email_verified: number;
    verified_at: string | null;
    last_login_at: string | null;
    created_at: string;
  } | null;
  privateNotes: string;
  notesUpdatedAt: string | null;
  notesUpdatedBy: string | null;
  recentConversations: Array<{
    id: number;
    conversation_code: string;
    subject: string;
    status: string;
    priority: string;
    department_name: string;
    department_code: string;
    category_name: string;
    created_at: string;
    last_activity_at: string;
  }>;
}

export interface CrmConversationSummary {
  id: number;
  conversation_code: string;
  member_id: number;
  member_code: string;
  member_name: string;
  member_account_status: string;
  member_mobile: string;
  member_email: string | null;
  membership_number: string;
  employee_number?: string;
  member_branch: string;
  department_name: string;
  department_code: string;
  category_name: string;
  assigned_employee_name: string | null;
  status: string;
  created_at: string;
}

export interface CrmAuditEntry {
  id: number;
  actor_name: string;
  action: string;
  from_status: string;
  to_status: string;
  notes: string;
  created_at: string;
}

const LABEL_COLOR_SWATCHES = [
  '#DC2626',
  '#D97706',
  '#2E7D32',
  '#0284C7',
  '#2563EB',
  '#7C3AED',
  '#DB2777',
  '#475569',
];

export function MemberCrmPanel({
  conversation,
  memberCrm,
  sla,
  rating,
  allLabels,
  activeLabelIds,
  history,
  memberOnline,
  memberViewing,
  canReply,
  canManage,
  canUseLoanCalculator,
  crmNotesDraft,
  crmNotesSaving,
  crmNotesSavedMsg,
  crmDirty,
  onChangeCrmNotes,
  onSaveCrmNotes,
  onToggleLabel,
  onCreateLabel,
  onSelectConversation,
  onOpenLoanCalculator,
  onOpenSingleRemittance,
  onClose,
}: {
  conversation: CrmConversationSummary | null;
  memberCrm?: MemberCrmData;
  sla?: SlaStatusSummary;
  rating?: ConversationRating | null;
  allLabels: CrmLabelChip[];
  activeLabelIds: Set<number>;
  history: CrmAuditEntry[];
  memberOnline: boolean;
  memberViewing: boolean;
  canReply: boolean;
  canManage: boolean;
  canUseLoanCalculator: boolean;
  crmNotesDraft: string;
  crmNotesSaving: boolean;
  crmNotesSavedMsg: string;
  crmDirty: boolean;
  onChangeCrmNotes: (value: string) => void;
  onSaveCrmNotes: () => void;
  onToggleLabel: (labelId: number) => void;
  onCreateLabel: (name: string, color: string) => Promise<boolean>;
  onSelectConversation: (conversationId: number) => void;
  onOpenLoanCalculator: () => void;
  onOpenSingleRemittance: () => void;
  onClose: () => void;
}) {
  const [newLabelOpen, setNewLabelOpen] = useState(false);
  const [newLabelName, setNewLabelName] = useState('');
  const [newLabelColor, setNewLabelColor] = useState('#2E7D32');
  const [auditExpanded, setAuditExpanded] = useState(false);

  const crmMember = memberCrm?.member;
  const displayName = crmMember?.full_name || conversation?.member_name || 'Member';
  const avatarTone = getAvatarTone(displayName);

  const handleLabelSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLabelName.trim()) return;
    const ok = await onCreateLabel(newLabelName.trim(), newLabelColor);
    if (ok) {
      setNewLabelName('');
      setNewLabelOpen(false);
    }
  };

  return (
    <div className="h-full flex flex-col bg-link-surface overflow-hidden">
      {/* Header aligned with Panes 1 & 2 */}
      <div className="shrink-0 min-h-[54px] px-4 py-2.5 border-b border-link-border flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-[13px] font-semibold text-link-text-strong truncate">Member Context</h2>
          <p className="text-[11px] text-link-text-muted truncate">CRM &amp; account dossier</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Collapse member CRM panel"
          title="Collapse CRM panel"
          className="inline-flex items-center justify-center min-h-[32px] min-w-[32px] rounded-md text-link-text-muted hover:text-link-text-strong hover:bg-link-surface-hover transition-colors shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Scrollable Body */}
      {!conversation ? (
        <div className="flex-1 flex items-center justify-center p-5">
          <EmptyState
            title="Member Context"
            description="Select a conversation from the inbox to inspect member records, labels, CRM notes, and history."
          />
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-link-border">
          {/* Section 1: Member Identity */}
          <section className="p-4 space-y-3">
            <div className="flex items-start gap-3">
              <div className="relative shrink-0">
                <div
                  className={`w-9 h-9 rounded-md font-display font-semibold text-[13px] flex items-center justify-center ${avatarTone}`}
                >
                  {getAvatarInitials(displayName)}
                </div>
                {memberOnline && (
                  <span
                    title={memberViewing ? 'Viewing this conversation now' : 'Online in Member Portal'}
                    className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-link-green ring-2 ring-link-surface"
                  />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-[14px] font-semibold text-link-text-strong truncate leading-snug">{displayName}</p>
                <p className="link-code text-link-text-muted mt-0.5">{conversation.member_code}</p>
                <div className="flex flex-wrap items-center gap-2 mt-1.5">
                  <StatusDot status={crmMember?.account_status || conversation.member_account_status} />
                  {memberOnline && (
                    <span className="text-[11px] font-medium text-link-deep">
                      · {memberViewing ? 'Viewing chat' : 'Online'}
                    </span>
                  )}
                </div>
              </div>
            </div>

            {(canUseLoanCalculator || canReply) && (
              <div className="grid grid-cols-2 gap-2">
                {canUseLoanCalculator && (
                  <button
                    type="button"
                    onClick={onOpenLoanCalculator}
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md border border-link-border-strong bg-link-surface text-[12px] font-medium text-link-text-strong hover:bg-link-tint hover:border-link-deep hover:text-link-deep transition-colors"
                  >
                    <Calculator className="w-3.5 h-3.5 shrink-0 text-link-deep" />
                    <span className="truncate">Assess Loan</span>
                  </button>
                )}
                {canReply && (
                  <button
                    type="button"
                    onClick={onOpenSingleRemittance}
                    className="inline-flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-md border border-link-border-strong bg-link-surface text-[12px] font-medium text-link-text-strong hover:bg-link-tint hover:border-link-deep hover:text-link-deep transition-colors"
                  >
                    <Banknote className="w-3.5 h-3.5 shrink-0 text-link-deep" />
                    <span className="truncate">Remittance</span>
                  </button>
                )}
              </div>
            )}
          </section>

          {/* Section 2: Membership & Contact Details */}
          <section className="p-4 space-y-2.5">
            <h3 className="text-[12px] font-semibold text-link-text-strong">Membership &amp; Contact</h3>
            <dl className="space-y-2 text-[12px]">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-link-text-muted">Membership No.</dt>
                <dd className="font-mono font-medium text-link-text-strong tabular-nums">
                  {crmMember?.membership_number || conversation.membership_number || 'Pending'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-link-text-muted">Employee No.</dt>
                <dd className="font-mono font-medium text-link-text-strong tabular-nums">
                  {crmMember?.employee_number || conversation.employee_number || '—'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-link-text-muted inline-flex items-center gap-1.5">
                  <Phone className="w-3 h-3 text-link-text-muted" /> Mobile
                </dt>
                <dd className="font-mono text-link-text-strong tabular-nums">
                  {crmMember?.mobile_number || conversation.member_mobile}
                </dd>
              </div>
              {(crmMember?.email || conversation.member_email) && (
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-link-text-muted inline-flex items-center gap-1.5 shrink-0">
                    <Mail className="w-3 h-3 text-link-text-muted" /> Email
                  </dt>
                  <dd
                    className="text-link-text-strong truncate max-w-[180px]"
                    title={crmMember?.email || conversation.member_email || ''}
                  >
                    {crmMember?.email || conversation.member_email}
                  </dd>
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <dt className="text-link-text-muted inline-flex items-center gap-1.5 shrink-0">
                  <Building2 className="w-3 h-3 text-link-text-muted" /> Branch
                </dt>
                <dd className="text-link-text-strong truncate max-w-[180px]">
                  {crmMember?.branch_or_office || conversation.member_branch || '—'}
                </dd>
              </div>
              {crmMember?.occupation_or_agency && (
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-link-text-muted shrink-0">Agency</dt>
                  <dd className="text-link-text-strong truncate max-w-[180px]">{crmMember.occupation_or_agency}</dd>
                </div>
              )}
              {crmMember?.created_at && (
                <div className="flex items-center justify-between gap-2">
                  <dt className="text-link-text-muted inline-flex items-center gap-1.5">
                    <Clock className="w-3 h-3 text-link-text-muted" /> Portal Since
                  </dt>
                  <dd className="font-mono text-link-text-strong tabular-nums">{formatDate(crmMember.created_at)}</dd>
                </div>
              )}
            </dl>
          </section>

          {/* Section 3: Department Context, Assignment & SLA */}
          <section className="p-4 space-y-2.5">
            <h3 className="text-[12px] font-semibold text-link-text-strong">Conversation Context</h3>
            <dl className="space-y-1.5 text-[12px]">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-link-text-muted">Department</dt>
                <dd className="font-medium text-link-text-strong truncate max-w-[180px]">
                  {conversation.department_name} ({conversation.department_code})
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-link-text-muted">Category</dt>
                <dd className="text-link-text-strong truncate max-w-[180px]">{conversation.category_name}</dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-link-text-muted">Assigned Staff</dt>
                <dd className="font-medium text-link-text-strong truncate max-w-[180px]">
                  {conversation.assigned_employee_name || 'Unassigned'}
                </dd>
              </div>
              <div className="flex items-center justify-between gap-2">
                <dt className="text-link-text-muted">Status</dt>
                <dd className="font-medium text-link-text-strong">{humanizeStaffStatus(conversation.status)}</dd>
              </div>
            </dl>
            {sla && (
              <div className="pt-1">
                <SlaBadge sla={sla} />
              </div>
            )}
            {rating && (
              <div className="pt-1.5">
                <StaffCsatSummaryCard rating={rating} />
              </div>
            )}
          </section>

          {/* Section 4: Internal Labels (Strictly Staff-Only) */}
          <section className="p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[12px] font-semibold text-link-text-strong inline-flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5 text-link-deep" />
                Internal Labels
              </h3>
              {canManage && (
                <button
                  type="button"
                  onClick={() => setNewLabelOpen((v) => !v)}
                  className="text-[12px] font-semibold text-link-deep hover:underline inline-flex items-center gap-0.5"
                >
                  <Plus className="w-3.5 h-3.5" /> New
                </button>
              )}
            </div>
            <p className="text-[11px] text-link-text-muted flex items-center gap-1">
              <Lock className="w-3 h-3 shrink-0 text-link-text-muted" />
              Staff-only tags — hidden from members.
            </p>
            <div className="flex flex-wrap gap-1.5">
              {allLabels.map((lbl) => {
                const attached = activeLabelIds.has(lbl.id);
                return (
                  <button
                    key={lbl.id}
                    type="button"
                    disabled={!canReply}
                    onClick={() => onToggleLabel(lbl.id)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[12px] font-medium border transition-colors ${
                      attached
                        ? 'bg-link-tint border-link-deep text-link-text-strong'
                        : 'bg-link-surface border-link-border-strong text-link-text hover:border-link-border-strong'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: lbl.color }}
                    />
                    <span>{lbl.name}</span>
                  </button>
                );
              })}
            </div>
            {newLabelOpen && canManage && (
              <form onSubmit={handleLabelSubmit} className="pt-2.5 border-t border-link-border space-y-2">
                <input
                  type="text"
                  required
                  maxLength={40}
                  value={newLabelName}
                  onChange={(e) => setNewLabelName(e.target.value)}
                  placeholder="New label name..."
                  className={inputClass}
                />
                <div className="flex items-center gap-1.5">
                  {LABEL_COLOR_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      onClick={() => setNewLabelColor(hex)}
                      aria-label={`Select color ${hex}`}
                      className={`w-5 h-5 rounded-full border-2 transition-transform ${
                        newLabelColor === hex ? 'border-[#1E241E] scale-110' : 'border-transparent'
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                </div>
                <div className="flex justify-end gap-1.5">
                  <button
                    type="button"
                    onClick={() => setNewLabelOpen(false)}
                    className="px-2.5 py-1 rounded-md text-[12px] text-link-text-muted hover:bg-link-surface-hover"
                  >
                    Cancel
                  </button>
                  <button type="submit" className={primaryBtnClass}>
                    Create &amp; Tag
                  </button>
                </div>
              </form>
            )}
          </section>

          {/* Section 5: Staff-Only Persistent CRM Notes */}
          <section className="p-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-[12px] font-semibold text-link-text-strong inline-flex items-center gap-1.5">
                <StickyNote className="w-3.5 h-3.5 text-link-warning" />
                Private Staff Notes
              </h3>
              <span className="text-[11px] font-medium text-link-warning">Staff only</span>
            </div>
            <textarea
              rows={3}
              disabled={!canReply}
              value={crmNotesDraft}
              onChange={(e) => onChangeCrmNotes(e.target.value)}
              placeholder="Record account context, verification reminders, preferred callback window..."
              className={`${inputClass} bg-[#FFFDF7] border-[#E7CF8E] focus:border-link-warning focus:ring-link-warning/20`}
            />
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] text-link-text-muted truncate">
                {crmNotesSavedMsg
                  ? crmNotesSavedMsg
                  : memberCrm?.notesUpdatedAt
                    ? `Updated by ${memberCrm.notesUpdatedBy || 'staff'}`
                    : 'Not yet recorded'}
              </span>
              {canReply && (
                <button
                  type="button"
                  disabled={crmNotesSaving || !crmDirty}
                  onClick={onSaveCrmNotes}
                  className="px-2.5 py-1 rounded-md bg-link-accent-bg text-white text-[12px] font-medium hover:bg-link-accent-hover disabled:opacity-45 inline-flex items-center gap-1 transition-colors"
                >
                  <Save className="w-3 h-3" />
                  <span>{crmNotesSaving ? 'Saving...' : 'Save'}</span>
                </button>
              )}
            </div>
          </section>

          {/* Section 6: Member Conversation History */}
          <section className="p-4 space-y-2">
            <h3 className="text-[12px] font-semibold text-link-text-strong">
              Member Conversations ({memberCrm?.recentConversations.length || 0})
            </h3>
            <div className="divide-y divide-link-border-subtle max-h-56 overflow-y-auto -mx-1">
              {(memberCrm?.recentConversations || []).map((rc) => {
                const isCurrent = rc.id === conversation.id;
                return (
                  <button
                    key={rc.id}
                    type="button"
                    onClick={() => onSelectConversation(rc.id)}
                    className={`w-full text-left px-2 py-2 rounded-md transition-colors ${
                      isCurrent ? 'bg-link-tint' : 'hover:bg-link-surface-hover'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5 text-[11px]">
                      <span className="link-code font-semibold text-link-deep">{rc.conversation_code}</span>
                      <StatusDot status={rc.status} />
                    </div>
                    <p className="text-[12px] font-medium text-link-text-strong truncate mt-0.5">{rc.subject}</p>
                    <p className="text-[11px] text-link-text-muted mt-0.5 tabular-nums">
                      {rc.department_code} · {formatDate(rc.last_activity_at)}
                    </p>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Section 7: Audit Trail (Collapsible) */}
          <section className="p-4">
            <button
              type="button"
              onClick={() => setAuditExpanded((v) => !v)}
              aria-expanded={auditExpanded}
              className="w-full flex items-center justify-between gap-2 text-[12px] font-semibold text-link-text-strong"
            >
              <span className="inline-flex items-center gap-1.5">
                <History className="w-3.5 h-3.5 text-link-text-muted" />
                Audit Trail ({history.length})
              </span>
              {auditExpanded ? (
                <ChevronDown className="w-4 h-4 text-link-text-muted" />
              ) : (
                <ChevronRight className="w-4 h-4 text-link-text-muted" />
              )}
            </button>
            {auditExpanded && (
              <div className="mt-2.5 space-y-2 max-h-60 overflow-y-auto text-[12px]">
                {history.map((h) => (
                  <div
                    key={h.id}
                    className="py-1.5 border-b border-link-border-subtle last:border-b-0 space-y-0.5"
                  >
                    <div>
                      <span className="font-semibold text-link-text-strong capitalize">
                        {h.action.replace(/_/g, ' ')}
                      </span>
                      {h.notes && <span className="text-link-text ml-1">— {h.notes}</span>}
                    </div>
                    <p className="text-[11px] text-link-text-muted tabular-nums">
                      {h.actor_name} · {formatDateTime(h.created_at)}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
