import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  Bell,
  BookOpen,
  Camera,
  CheckCheck,
  CheckCircle2,
  ChevronRight,
  Clock,
  Eye,
  FileText,
  HelpCircle,
  Info,
  Lock,
  Megaphone,
  MessageSquare,
  Paperclip,
  Plus,
  RefreshCw,
  Search,
  Send,
  Shield,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  clearChatDraft,
  createStagedFiles,
  InlineAttachmentCard,
  loadChatDraft,
  revokeStagedFiles,
  saveChatDraft,
  StagedFilesBar,
  type StagedFile,
} from '../../components/chat/InlineAttachmentCard.tsx';
import {
  ComposerReplyBanner,
  LoanAssessmentDecisionCard,
  MemberCsatCard,
  MessageReactionBar,
  QuotedReplyPreview,
  RemittanceConfirmationCard,
  type ConversationRating,
  type LoanAssessmentCardInfo,
  type MessageQuoteSnippet,
  type MessageReactionGroup,
  type RemittanceConfirmationCardInfo,
  type ReplyTarget,
} from '../../components/chat/MessageEnhancements.tsx';
import {
  formatDayDivider,
  formatRelativeTime,
  formatTimeOnly,
  getAvatarInitials,
  getAvatarTone,
  getDayKey,
  humanizeMemberStatus,
  isNearScrollBottom,
  parseIsoUtc,
} from '../../components/chat/MessengerHelpers.ts';
import { renderHighlightedText, ThreadSearchBar } from '../../components/chat/ThreadSearchBar.tsx';
import { MemberShell, MemberStatusNotice } from '../../components/portal/MemberShell.tsx';
import { useWebSocketMessaging } from '../../components/pwa/PWAComponents.tsx';
import { useConversationPresence } from '../../lib/realtimeClient.ts';
import {
  EmptyState,
  ErrorBanner,
  formatDate,
  formatDateTime,
  inputClass,
  labelClass,
  LoadingRows,
  Modal,
  StatusIndicator,
} from '../../components/ui/Primitives.tsx';
import { useMemberAuth } from '../../context/MemberAuthContext.tsx';
import {
  ApiError,
  memberApiDelete,
  memberApiDownloadBlob,
  memberApiGet,
  memberApiPatch,
  memberApiPost,
  memberApiPut,
} from '../../lib/api.ts';
import {
  buildAutoSubject,
  getSubcategoriesForCategory,
  isFieldVisible,
  type InquirySubcategoryDef,
} from '../../lib/inquirySubcategories.ts';

interface ConversationSummary {
  id: number;
  conversation_code: string;
  category_id: number;
  category_name: string;
  subject: string;
  department_name: string;
  status: string;
  priority: string;
  unread_count: number;
  last_message_preview: string | null;
  last_activity_at: string;
  created_at: string;
  allow_member_reopen?: number;
  reopen_window_days?: number;
}

interface OfficeHoursInfo {
  enabled: boolean;
  isOpen: boolean;
  scheduleLabel: string;
  timezone: string;
  awayMessage: string;
}

interface OpenTicketSummary {
  id: number;
  conversation_code: string;
  subject: string;
  status: string;
  assigned_department_id: number;
  department_name: string;
  last_activity_at: string;
}

interface TicketLimitsInfo {
  maxPerDepartment: number;
  maxTotal: number;
  totalOpenCount: number;
  openConversations: OpenTicketSummary[];
}


/* -------------------------------------------------------------------------- */
/* Screen 9: Start New Conversation                                           */
/* -------------------------------------------------------------------------- */

export function PortalNewConversationPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { member } = useMemberAuth();
  const [categories, setCategories] = useState<
    Array<{
      id: number;
      slug: string;
      name: string;
      description: string;
      department_id: number;
      department_name: string;
      sla_first_response_hours: number;
      requires_verified_member: number;
      subcategories?: InquirySubcategoryDef[];
    }>
  >([]);
  const [ticketLimits, setTicketLimits] = useState<TicketLimitsInfo | null>(null);
  const [officeHours, setOfficeHours] = useState<OfficeHoursInfo | null>(null);
  const [conflictTicket, setConflictTicket] = useState<OpenTicketSummary | null>(null);
  const [categoryId, setCategoryId] = useState<number>(0);
  const [subcategorySlug, setSubcategorySlug] = useState<string>('');
  const [intakeValues, setIntakeValues] = useState<Record<string, string>>({});
  const [customSubjectOpen, setCustomSubjectOpen] = useState(false);
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [stagedFiles, setStagedFiles] = useState<StagedFile[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const buildPrefilledIntake = useCallback(
    (sub: InquirySubcategoryDef | null): Record<string, string> => {
      if (!sub) return {};
      const next: Record<string, string> = {};
      for (const field of sub.fields) {
        if (field.prefillFrom && member) {
          if (field.prefillFrom === 'fullName' && member.fullName) next[field.key] = member.fullName;
          if (field.prefillFrom === 'mobileNumber' && member.mobileNumber) next[field.key] = member.mobileNumber;
          if (field.prefillFrom === 'employeeNumber' && member.employeeNumber) next[field.key] = member.employeeNumber;
          if (field.prefillFrom === 'membershipNumber' && (member.employeeNumber || member.membershipNumber)) {
            next[field.key] = member.employeeNumber || member.membershipNumber;
          }
          if (field.prefillFrom === 'branchOrOffice' && member.branchOrOffice) next[field.key] = member.branchOrOffice;
        }
      }
      return next;
    },
    [member]
  );

  useEffect(() => {
    const requestedCatId = Number(new URLSearchParams(window.location.search).get('categoryId') || 0);
    Promise.all([
      memberApiGet<{ categories: typeof categories }>('/api/portal/public/categories'),
      memberApiGet<{ ticketLimits?: TicketLimitsInfo; officeHours?: OfficeHoursInfo }>('/api/portal/me/conversations').catch(() => ({
        ticketLimits: undefined,
        officeHours: undefined,
      })),
    ])
      .then(([catRes, convRes]) => {
        setCategories(catRes.categories);
        if (convRes.ticketLimits) {
          setTicketLimits(convRes.ticketLimits);
        }
        if (convRes.officeHours) {
          setOfficeHours(convRes.officeHours);
        }
        const isVerifiedMember = member?.accountStatus === 'verified_member';
        const isUnlocked = (c: (typeof catRes.categories)[number]) =>
          !c.requires_verified_member || isVerifiedMember;
        const requestedCat = requestedCatId ? catRes.categories.find((c) => c.id === requestedCatId) : null;
        const initialCat =
          (requestedCat && isUnlocked(requestedCat) ? requestedCat : null) ||
          catRes.categories.find(isUnlocked) ||
          catRes.categories[0] ||
          null;
        if (initialCat) {
          setCategoryId(initialCat.id);
          const subs = initialCat.subcategories?.length
            ? initialCat.subcategories
            : getSubcategoriesForCategory(initialCat.slug);
          const firstSub = subs[0] || null;
          setSubcategorySlug(firstSub?.slug || '');
          setIntakeValues(buildPrefilledIntake(firstSub));
        }
      })
      .catch(() => {});
  }, [buildPrefilledIntake, member?.accountStatus]);

  const stagedFilesRef = useRef<StagedFile[]>([]);
  stagedFilesRef.current = stagedFiles;

  useEffect(() => {
    return () => {
      revokeStagedFiles(stagedFilesRef.current);
    };
  }, []);

  const selectedCategory = categories.find((c) => c.id === categoryId) || null;
  const availableSubcategories = useMemo(() => {
    if (!selectedCategory) return [];
    return selectedCategory.subcategories?.length
      ? selectedCategory.subcategories
      : getSubcategoriesForCategory(selectedCategory.slug);
  }, [selectedCategory]);

  const selectedSubcategory = useMemo(
    () => availableSubcategories.find((s) => s.slug === subcategorySlug) || availableSubcategories[0] || null,
    [availableSubcategories, subcategorySlug]
  );

  // Sync member profile prefill once member finishes loading if fields are still blank
  useEffect(() => {
    if (!member || !selectedSubcategory) return;
    setIntakeValues((prev) => {
      const prefilled = buildPrefilledIntake(selectedSubcategory);
      let changed = false;
      const merged = { ...prev };
      for (const [k, v] of Object.entries(prefilled)) {
        if (!merged[k] && v) {
          merged[k] = v;
          changed = true;
        }
      }
      return changed ? merged : prev;
    });
  }, [member, selectedSubcategory, buildPrefilledIntake]);

  const selectCategory = (cat: (typeof categories)[number]) => {
    setCategoryId(cat.id);
    const subs = cat.subcategories?.length ? cat.subcategories : getSubcategoriesForCategory(cat.slug);
    const firstSub = subs[0] || null;
    setSubcategorySlug(firstSub?.slug || '');
    setIntakeValues(buildPrefilledIntake(firstSub));
    setSubject('');
    setCustomSubjectOpen(Boolean(firstSub?.allowCustomSubject));
    setError('');
    setConflictTicket(null);
  };

  const selectSubcategory = (sub: InquirySubcategoryDef) => {
    setSubcategorySlug(sub.slug);
    setIntakeValues((prev) => {
      const next = buildPrefilledIntake(sub);
      // Preserve common member-entered fields like employeeNumber across subcategory switches
      for (const field of sub.fields) {
        if (prev[field.key]) {
          next[field.key] = prev[field.key];
        }
      }
      return next;
    });
    setSubject('');
    setCustomSubjectOpen(Boolean(sub.allowCustomSubject));
    setError('');
  };

  const handleStageFiles = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const incoming = Array.from(fileList);
    const remainingSlots = Math.max(0, 5 - stagedFiles.length);
    if (remainingSlots === 0) {
      setError('You can attach up to 5 files per inquiry.');
      return;
    }
    const created = createStagedFiles(incoming.slice(0, remainingSlots));
    setStagedFiles((prev) => [...prev, ...created]);
    setError('');
  };

  const removeStagedFile = (id: string) => {
    setStagedFiles((prev) => {
      const target = prev.find((f) => f.id === id);
      if (target) revokeStagedFiles([target]);
      return prev.filter((f) => f.id !== id);
    });
  };

  const deptOpenTickets =
    selectedCategory && ticketLimits
      ? ticketLimits.openConversations.filter((o) => o.assigned_department_id === selectedCategory.department_id)
      : [];
  const atDeptLimit = Boolean(
    ticketLimits &&
      ticketLimits.maxPerDepartment > 0 &&
      deptOpenTickets.length >= ticketLimits.maxPerDepartment
  );
  const atTotalLimit = Boolean(
    ticketLimits &&
      ticketLimits.maxTotal > 0 &&
      ticketLimits.totalOpenCount >= ticketLimits.maxTotal
  );
  const blockingTicket = atDeptLimit
    ? deptOpenTickets[0]
    : atTotalLimit
      ? ticketLimits?.openConversations[0] || null
      : conflictTicket;

  const autoSubjectPreview =
    selectedCategory && selectedSubcategory
      ? buildAutoSubject(selectedCategory.name, selectedSubcategory, intakeValues, subject)
      : subject;

  const needsContactVerification = Boolean(member && !member.mobileVerified && !member.emailVerified);
  const selectedCategoryLocked = Boolean(
    selectedCategory?.requires_verified_member && member?.accountStatus !== 'verified_member'
  );
  const formDisabled = atDeptLimit || atTotalLimit || needsContactVerification || selectedCategoryLocked;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setConflictTicket(null);

    if (selectedSubcategory) {
      for (const field of selectedSubcategory.fields) {
        if (field.required && isFieldVisible(field, intakeValues) && !(intakeValues[field.key] || '').trim()) {
          setError(`Please fill in ${field.label}.`);
          return;
        }
      }
      if (selectedSubcategory.requiresAttachment && stagedFiles.length === 0) {
        setError(`Please attach your ${selectedSubcategory.attachmentLabel || 'required document'} before submitting.`);
        return;
      }
      if (!selectedSubcategory.messageOptional && selectedSubcategory.fields.length === 0 && message.trim().length < 2) {
        setError('Please enter your inquiry message.');
        return;
      }
    }

    setBusy(true);
    try {
      let res: { conversation: { id: number } };
      if (stagedFiles.length > 0) {
        const fd = new FormData();
        fd.append('categoryId', String(categoryId));
        if (selectedSubcategory) {
          fd.append('subcategorySlug', selectedSubcategory.slug);
          fd.append('intakeFields', JSON.stringify(intakeValues));
        }
        if (subject.trim()) {
          fd.append('subject', subject.trim());
        }
        if (message.trim()) {
          fd.append('message', message.trim());
        }
        for (const sf of stagedFiles) {
          fd.append('files', sf.file);
        }
        res = await memberApiPost<{ conversation: { id: number } }>('/api/portal/me/conversations', fd);
      } else {
        res = await memberApiPost<{ conversation: { id: number } }>('/api/portal/me/conversations', {
          categoryId,
          subcategorySlug: selectedSubcategory?.slug || '',
          subject: subject.trim(),
          message: message.trim(),
          intakeFields: selectedSubcategory ? intakeValues : {},
        });
      }
      revokeStagedFiles(stagedFiles);
      setStagedFiles([]);
      onNavigate(`/portal/conversations/${res.conversation.id}`);
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
        const details = err.details as { activeConversation?: OpenTicketSummary } | undefined;
        if (details?.activeConversation) {
          setConflictTicket(details.activeConversation);
        }
      } else {
        setError('Unable to start conversation.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <MemberShell currentPath="/portal/conversations/new" onNavigate={onNavigate} title="New Inquiry">
      <div className="max-w-3xl mx-auto rounded-3xl bg-white border border-[#E2E5E2] p-5 sm:p-7 space-y-5">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate('/portal/conversations')}
            aria-label="Back to conversations"
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-[#DCDCDC]"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="font-display text-xl font-bold text-[#1E241E]">Start New Conversation</h1>
            <p className="text-xs text-[#6B726B]">
              Select a category and topic below — we&apos;ll automatically set the subject and route your inquiry to the right QPSTEMPC team.
            </p>
          </div>
        </div>

        <div className="rounded-2xl bg-[#FFFBEB] border border-[#FDE68A] p-3.5 text-xs text-[#78350F] flex items-start gap-2.5">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#B45309]" />
          <span>
            Privacy Reminder: Never include account passwords, ATM PINs, card CVVs, or OTP verification codes in any inquiry or uploaded document.
          </span>
        </div>

        {needsContactVerification && (
          <div className="rounded-2xl bg-[#FFFBEB] border border-[#F59E0B] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-start gap-2.5 text-xs text-[#78350F]">
              <Shield className="w-4 h-4 shrink-0 mt-0.5 text-[#B45309]" />
              <div>
                <p className="font-semibold text-[#92400E]">Verify your mobile number or email first</p>
                <p className="mt-0.5">
                  OTP contact verification is required before starting a conversation or uploading attachments.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/portal/verify-contact')}
              className="min-h-[40px] px-4 py-2 rounded-xl bg-[#2E7D32] text-white text-xs font-semibold hover:bg-[#246628] shrink-0"
            >
              Verify Contact Now
            </button>
          </div>
        )}

        {officeHours?.enabled && !officeHours.isOpen && (
          <div className="rounded-2xl bg-[#F0F7FF] border border-[#BFDBFE] p-3.5 text-xs text-[#1E3A8A] flex items-start gap-2.5">
            <Clock className="w-4 h-4 shrink-0 mt-0.5 text-[#2563EB]" />
            <div>
              <p className="font-semibold">Currently outside cooperative office hours ({officeHours.scheduleLabel})</p>
              <p className="mt-0.5 text-[#1E40AF]">
                You can still submit your inquiry anytime — it will be queued for the next business day.
              </p>
            </div>
          </div>
        )}

        {(atDeptLimit || atTotalLimit) && blockingTicket && (
          <div className="rounded-2xl bg-[#FFFBEB] border border-[#F59E0B] p-4 space-y-3">
            <div className="flex items-start gap-2.5">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-[#B45309]" />
              <div className="text-xs text-[#78350F] space-y-1">
                <p className="font-semibold text-[#92400E]">
                  {atDeptLimit
                    ? `Active unresolved inquiry already open with ${selectedCategory?.department_name}`
                    : `Maximum unresolved inquiries reached (${ticketLimits?.totalOpenCount}/${ticketLimits?.maxTotal})`}
                </p>
                <p>
                  {atDeptLimit
                    ? `To keep your ${selectedCategory?.department_name} conversation organized and avoid duplicate tickets, please continue your existing thread (${blockingTicket.conversation_code}: "${blockingTicket.subject}") or wait until it is resolved.`
                    : `You currently have ${ticketLimits?.totalOpenCount} unresolved inquiries open. Please continue or resolve an existing conversation before starting a new ticket.`}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => onNavigate(`/portal/conversations/${blockingTicket.id}`)}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#2E7D32] text-white text-xs font-semibold hover:bg-[#246628]"
              >
                Continue Existing Conversation ({blockingTicket.conversation_code})
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/portal/conversations')}
                className="min-h-[40px] px-3.5 py-2 rounded-xl bg-white border border-[#D97706] text-[#92400E] text-xs font-semibold hover:bg-[#FEF3C7]"
              >
                View All Open Tickets
              </button>
            </div>
          </div>
        )}

        {error && (
          <div className="space-y-2">
            <ErrorBanner message={error} />
            {conflictTicket && !atDeptLimit && !atTotalLimit && (
              <button
                type="button"
                onClick={() => onNavigate(`/portal/conversations/${conflictTicket.id}`)}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#2E7D32] text-white text-xs font-semibold hover:bg-[#246628]"
              >
                Continue Existing Conversation ({conflictTicket.conversation_code})
              </button>
            )}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Step 1: Inquiry Category */}
          <div>
            <label className={labelClass}>1. Inquiry Category</label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {categories.map((cat) => {
                const locked = Boolean(cat.requires_verified_member) && member?.accountStatus !== 'verified_member';
                const selected = categoryId === cat.id;
                const openInDept = ticketLimits
                  ? ticketLimits.openConversations.filter((o) => o.assigned_department_id === cat.department_id)
                  : [];
                const deptFull = Boolean(
                  ticketLimits &&
                    ticketLimits.maxPerDepartment > 0 &&
                    openInDept.length >= ticketLimits.maxPerDepartment
                );
                return (
                  <button
                    key={cat.id}
                    type="button"
                    disabled={locked}
                    onClick={() => selectCategory(cat)}
                    className={`text-left p-3.5 rounded-2xl border transition-colors min-h-[68px] ${
                      selected
                        ? 'bg-[#EEF7EA] border-[#2E7D32] ring-1 ring-[#2E7D32]/20'
                        : 'bg-white border-[#DCDCDC] hover:border-[#6DBE45]'
                    } disabled:opacity-50`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-semibold text-[#1E241E]">{cat.name}</span>
                      <span className="text-[11px] text-[#2E7D32] font-medium">{cat.department_name}</span>
                    </div>
                    <p className="text-xs text-[#6B726B] mt-1 line-clamp-2">{cat.description}</p>
                    {locked && (
                      <p className="text-[11px] font-medium text-[#92400E] mt-1.5 inline-flex items-center gap-1">
                        <Lock className="w-3 h-3" /> Verified members only
                      </p>
                    )}
                    {!locked && deptFull && openInDept[0] && (
                      <p className="text-[11px] font-medium text-[#B45309] mt-1.5">
                        Open ticket active: {openInDept[0].conversation_code}
                      </p>
                    )}
                  </button>
                );
              })}
            </div>
            {member && member.accountStatus !== 'verified_member' && (
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[#6B726B]">
                <span>
                  Loans &amp; Collection chats unlock after Membership verifies your account. Unverified accounts may hold 1 active inquiry and 10 MB of uploads.
                </span>
                <button
                  type="button"
                  onClick={() =>
                    onNavigate(needsContactVerification ? '/portal/verify-contact' : '/portal/verify-membership')
                  }
                  className="text-[#2E7D32] font-semibold hover:underline"
                >
                  {needsContactVerification ? 'Verify Contact' : 'Verify Membership'}
                </button>
              </div>
            )}
          </div>

          {/* Step 2: Subcategory Selection (Auto-sets Subject) */}
          {selectedCategory && availableSubcategories.length > 0 && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <label className={`${labelClass} mb-0`}>2. Select {selectedCategory.name} Topic</label>
                <span className="text-[11px] text-[#6B726B]">No manual subject needed</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {availableSubcategories.map((sub) => {
                  const isSelected = selectedSubcategory?.slug === sub.slug;
                  return (
                    <button
                      key={sub.slug}
                      type="button"
                      disabled={formDisabled}
                      onClick={() => selectSubcategory(sub)}
                      className={`text-left px-3.5 py-3 rounded-xl border transition-colors ${
                        isSelected
                          ? 'bg-[#2E7D32] text-white border-[#2E7D32]'
                          : 'bg-[#FAFAFA] text-[#1E241E] border-[#E0E4E0] hover:border-[#6DBE45] hover:bg-white'
                      } disabled:opacity-50`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-semibold">{sub.name}</span>
                        {sub.requiresAttachment && (
                          <span
                            className={`text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                              isSelected ? 'bg-white/20 text-white' : 'bg-[#FEF3C7] text-[#92400E]'
                            }`}
                          >
                            Payslip Req.
                          </span>
                        )}
                      </div>
                      <p
                        className={`text-[11px] mt-0.5 line-clamp-2 ${
                          isSelected ? 'text-white/85' : 'text-[#6B726B]'
                        }`}
                      >
                        {sub.shortDescription}
                      </p>
                    </button>
                  );
                })}
              </div>

              {/* Subtle Auto-Subject Strip with optional edit */}
              <div className="rounded-xl bg-[#F7FAF6] border border-[#DCEAD7] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="min-w-0">
                  <span className="text-[#5B6B5B]">Subject: </span>
                  <span className="font-semibold text-[#1E241E] break-words">{autoSubjectPreview}</span>
                </div>
                <button
                  type="button"
                  disabled={formDisabled}
                  onClick={() => setCustomSubjectOpen((prev) => !prev)}
                  className="text-[11px] font-semibold text-[#2E7D32] hover:underline shrink-0"
                >
                  {customSubjectOpen ? 'Use auto-subject' : 'Customize subject (optional)'}
                </button>
              </div>

              {customSubjectOpen && (
                <div>
                  <input
                    type="text"
                    disabled={formDisabled}
                    value={subject}
                    onChange={(e) => setSubject(e.target.value)}
                    placeholder={`Leave blank to use "${autoSubjectPreview}"`}
                    className={`${inputClass} min-h-[42px] disabled:bg-[#F5F5F5] disabled:text-[#757575]`}
                  />
                </div>
              )}
            </div>
          )}

          {/* Step 3: Structured Intake Card (e.g. Sukli, Withdrawal, Loan Assessment, Payments, etc.) */}
          {selectedSubcategory && selectedSubcategory.fields.length > 0 && (
            <div className="rounded-2xl bg-[#F7FAF6] border border-[#CFE3C8] p-4 sm:p-5 space-y-3.5">
              <div>
                <h2 className="text-sm font-bold text-[#1E241E]">
                  {selectedSubcategory.cardTitle || `${selectedSubcategory.name} Details`}
                </h2>
                {selectedSubcategory.cardSubtitle && (
                  <p className="text-xs text-[#5B6B5B] mt-0.5">{selectedSubcategory.cardSubtitle}</p>
                )}
              </div>

              {selectedSubcategory.securityNote && (
                <div className="rounded-xl bg-white border border-[#FDE68A] px-3 py-2 text-[11px] text-[#78350F] flex items-start gap-2">
                  <Shield className="w-3.5 h-3.5 shrink-0 mt-0.5 text-[#B45309]" />
                  <span>{selectedSubcategory.securityNote}</span>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {selectedSubcategory.fields.map((field) => {
                  if (!isFieldVisible(field, intakeValues)) return null;
                  const val = intakeValues[field.key] ?? '';
                  return (
                    <div key={field.key} className={field.halfWidth ? '' : 'sm:col-span-2'}>
                      <label className="block text-xs font-semibold text-[#2E3A2E] mb-1">
                        {field.label}
                        {field.required && <span className="text-[#C62828] ml-0.5">*</span>}
                      </label>
                      {field.type === 'select' ? (
                        <select
                          required={field.required}
                          disabled={formDisabled}
                          value={val}
                          onChange={(e) =>
                            setIntakeValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                          }
                          className={`${inputClass} min-h-[42px] bg-white disabled:bg-[#F5F5F5]`}
                        >
                          <option value="">Select {field.label.toLowerCase()}...</option>
                          {(field.options || []).map((opt) => (
                            <option key={opt} value={opt}>
                              {opt}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input
                          type={field.type === 'number' ? 'text' : field.type}
                          required={field.required}
                          disabled={formDisabled}
                          value={val}
                          onChange={(e) =>
                            setIntakeValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                          }
                          placeholder={field.placeholder || ''}
                          className={`${inputClass} min-h-[42px] bg-white disabled:bg-[#F5F5F5]`}
                        />
                      )}
                      {field.helperText && (
                        <p className="text-[11px] text-[#6B726B] mt-1">{field.helperText}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Step 3b: Required Payslip or Optional Supporting Document Uploader */}
          {selectedSubcategory && (selectedSubcategory.requiresAttachment || selectedSubcategory.allowAttachment) && (
            <div
              className={`rounded-2xl border p-4 space-y-3 ${
                selectedSubcategory.requiresAttachment
                  ? 'bg-[#FFFDF5] border-[#EAB308]/60'
                  : 'bg-[#FAFAFA] border-[#E2E5E2]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <Paperclip className="w-4 h-4 text-[#2E7D32]" />
                    <span className="text-xs font-bold text-[#1E241E]">
                      {selectedSubcategory.attachmentLabel || 'Supporting Document'}
                    </span>
                    {selectedSubcategory.requiresAttachment ? (
                      <span className="text-[10px] font-bold uppercase tracking-wide px-2 py-0.5 rounded bg-[#FEF3C7] text-[#92400E]">
                        Required
                      </span>
                    ) : (
                      <span className="text-[10px] font-medium text-[#6B726B]">Optional</span>
                    )}
                  </div>
                  {selectedSubcategory.attachmentHint && (
                    <p className="text-[11px] text-[#6B726B] mt-1">{selectedSubcategory.attachmentHint}</p>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,application/pdf,.jpg,.jpeg,.png,.pdf"
                    multiple
                    className="hidden"
                    onChange={(e) => {
                      handleStageFiles(e.target.files);
                      e.target.value = '';
                    }}
                  />
                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/jpeg,image/png"
                    capture="environment"
                    className="hidden"
                    onChange={(e) => {
                      handleStageFiles(e.target.files);
                      e.target.value = '';
                    }}
                  />
                  <button
                    type="button"
                    disabled={formDisabled || stagedFiles.length >= 5}
                    onClick={() => fileInputRef.current?.click()}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-[#2E7D32] text-white text-xs font-semibold hover:bg-[#246628] inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>{selectedSubcategory.requiresAttachment ? 'Upload Payslip' : 'Attach File'}</span>
                  </button>
                  <button
                    type="button"
                    disabled={formDisabled || stagedFiles.length >= 5}
                    onClick={() => cameraInputRef.current?.click()}
                    className="min-h-[38px] px-3 py-1.5 rounded-xl bg-white border border-[#DCDCDC] text-[#1E241E] text-xs font-semibold hover:bg-[#F5F5F5] inline-flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Take Photo</span>
                  </button>
                </div>
              </div>

              {stagedFiles.length > 0 ? (
                <div className="space-y-2">
                  <StagedFilesBar
                    files={stagedFiles}
                    onRemove={(id) => {
                      if (!busy) removeStagedFile(id);
                    }}
                  />
                  <p className="text-[11px] text-[#2E7D32] font-medium flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>
                      {stagedFiles.length} file{stagedFiles.length > 1 ? 's' : ''} ready to submit securely with your inquiry.
                    </span>
                  </p>
                </div>
              ) : (
                <p className="text-[11px] text-[#757575]">
                  Accepted formats: JPG, PNG, or PDF (up to 10 MB per file).
                </p>
              )}
            </div>
          )}

          {/* Step 4: Additional Notes / Inquiry Message */}
          <div>
            <label className={labelClass}>
              {selectedSubcategory?.messageOptional ? 'Additional Notes (Optional)' : 'Message'}
              {!selectedSubcategory?.messageOptional && <span className="text-[#C62828] ml-0.5">*</span>}
            </label>
            <textarea
              rows={selectedSubcategory?.fields.length ? 3 : 5}
              required={!selectedSubcategory?.messageOptional}
              disabled={formDisabled}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder={
                selectedSubcategory?.messagePlaceholder ||
                'Write your concern clearly. You can also upload supporting JPG, PNG, or PDF files.'
              }
              className={`${inputClass} disabled:bg-[#F5F5F5] disabled:text-[#757575]`}
            />
          </div>

          <button
            type="submit"
            disabled={busy || !categoryId || formDisabled}
            className="w-full min-h-[48px] rounded-2xl bg-[#2E7D32] text-white text-sm font-semibold hover:bg-[#246628] disabled:opacity-50"
          >
            {busy
              ? stagedFiles.length > 0
                ? 'Uploading & Sending Inquiry...'
                : 'Creating Conversation...'
              : 'Send Inquiry'}
          </button>
        </form>
      </div>
    </MemberShell>
  );
}

/* -------------------------------------------------------------------------- */
/* Screens 10, 11, 12, 13: Messenger-Inspired Responsive Master-Detail Portal */
/* -------------------------------------------------------------------------- */

type MemberInboxFilter = 'all' | 'unread' | 'active' | 'resolved';

interface PortalConversationDetailPayload {
  conversation: ConversationSummary & {
    department_code: string;
    resolution_summary: string;
    resolved_at: string | null;
    closed_at: string | null;
    last_staff_read_at: string | null;
  };
  messages: Array<{
    id: number;
    sender_type: 'member' | 'staff' | 'system';
    sender_name: string;
    visibility: string;
    body: string;
    reply_to_message_id?: number | null;
    replyTo?: MessageQuoteSnippet | null;
    reactions?: MessageReactionGroup[];
    loanAssessment?: LoanAssessmentCardInfo | null;
    remittanceConfirmation?: RemittanceConfirmationCardInfo | null;
    created_at: string;
  }>;
  attachments: Array<{
    id: number;
    message_id?: number | null;
    original_filename: string;
    mime_type: string;
    file_size: number;
    uploader_type: string;
    scan_status: string;
    created_at: string;
  }>;
  history: Array<{
    id: number;
    actor_name: string;
    action: string;
    from_status: string;
    to_status: string;
    notes: string;
    created_at: string;
  }>;
  departmentTimeline?: {
    departmentId: number;
    departmentName: string;
    departmentCode: string;
    conversationCount: number;
    threads: Array<{
      conversation: ConversationSummary & {
        department_code: string;
        last_staff_read_at: string | null;
        allow_member_reopen?: number;
      };
      messages: Array<{
        id: number;
        conversation_id: number;
        sender_type: 'member' | 'staff' | 'system';
        sender_name: string;
        visibility: string;
        body: string;
        reply_to_message_id?: number | null;
        replyTo?: MessageQuoteSnippet | null;
        reactions?: MessageReactionGroup[];
        loanAssessment?: LoanAssessmentCardInfo | null;
        remittanceConfirmation?: RemittanceConfirmationCardInfo | null;
        created_at: string;
      }>;
      attachments: Array<{
        id: number;
        message_id?: number | null;
        original_filename: string;
        mime_type: string;
        file_size: number;
        uploader_type: string;
        scan_status: string;
        created_at: string;
      }>;
    }>;
  };
  officeHours?: OfficeHoursInfo;
  rating?: ConversationRating | null;
}

const INTERNAL_ONLY_HISTORY_ACTIONS = new Set([
  'internal_note_added',
  'assigned',
  'referred',
  'escalated',
]);

function PortalMessengerWorkspace({
  activeConversationId,
  onNavigate,
}: {
  activeConversationId: number | null;
  onNavigate: (path: string) => void;
}) {
  const { member, refreshMember } = useMemberAuth();

  // Master inbox state
  const [conversations, setConversations] = useState<ConversationSummary[]>([]);
  const [ticketLimits, setTicketLimits] = useState<TicketLimitsInfo | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [inboxFilter, setInboxFilter] = useState<MemberInboxFilter>('all');
  const [inboxLoading, setInboxLoading] = useState(true);

  // Detail thread state
  const draftKey = activeConversationId ? `member:${activeConversationId}` : '';
  const [detail, setDetail] = useState<PortalConversationDetailPayload | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [replyBody, setReplyBody] = useState(() =>
    activeConversationId ? loadChatDraft(`member:${activeConversationId}`) : ''
  );
  const [replyTarget, setReplyTarget] = useState<ReplyTarget | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState<number | null>(null);
  const [pendingMessages, setPendingMessages] = useState<
    Array<{ tempId: string; body: string; createdAt: string }>
  >([]);
  const [stagedFiles, setStagedFiles] = useState<StagedFile[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [infoDrawerOpen, setInfoDrawerOpen] = useState(false);
  const [continuousView, setContinuousView] = useState(true);
  const [searchOpen, setSearchOpen] = useState(false);
  const [threadSearch, setThreadSearch] = useState('');
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [showJumpToLatest, setShowJumpToLatest] = useState(false);
  const [previewState, setPreviewState] = useState<{
    filename: string;
    mimeType: string;
    url: string;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const activeThreadEndRef = useRef<HTMLDivElement | null>(null);
  const messageRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const stagedFilesRef = useRef<StagedFile[]>([]);
  const shouldStickToBottomRef = useRef(true);
  stagedFilesRef.current = stagedFiles;

  const { presence, notifyTyping, stopTyping } = useConversationPresence(
    'member',
    activeConversationId ?? 0,
    Boolean(member && activeConversationId)
  );

  // Load inbox list
  const loadInbox = useCallback(async (silent = false) => {
    if (!silent) setInboxLoading(true);
    try {
      const qs = new URLSearchParams();
      if (searchQuery.trim()) qs.set('q', searchQuery.trim());
      const res = await memberApiGet<{
        conversations: ConversationSummary[];
        ticketLimits?: TicketLimitsInfo;
      }>(`/api/portal/me/conversations${qs.toString() ? `?${qs}` : ''}`);
      setConversations(res.conversations);
      if (res.ticketLimits) {
        setTicketLimits(res.ticketLimits);
      }
    } catch {
      // Keep existing inbox list visible if transient error occurs
    } finally {
      if (!silent) setInboxLoading(false);
    }
  }, [searchQuery]);

  useEffect(() => {
    void loadInbox();
  }, [loadInbox]);

  // Load active conversation detail
  const loadDetail = useCallback(
    async (silent = false) => {
      if (!activeConversationId) {
        setDetail(null);
        setDetailLoading(false);
        return;
      }
      if (!silent) setDetailLoading(true);
      try {
        const res = await memberApiGet<PortalConversationDetailPayload>(
          `/api/portal/me/conversations/${activeConversationId}`
        );
        setDetail(res);
        setError('');
        void refreshMember();
        // Refresh inbox counts quietly so unread badge clears immediately
        void loadInbox(true);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Unable to load conversation.');
      } finally {
        if (!silent) setDetailLoading(false);
      }
    },
    [activeConversationId, refreshMember, loadInbox]
  );

  // Reset thread-local UI when switching conversations
  useEffect(() => {
    if (activeConversationId) {
      setReplyBody(loadChatDraft(`member:${activeConversationId}`));
    } else {
      setReplyBody('');
      setDetail(null);
    }
    setReplyTarget(null);
    setPendingMessages([]);
    setSearchOpen(false);
    setThreadSearch('');
    setActiveMatchIdx(0);
    setInfoDrawerOpen(false);
    setError('');
    setShowJumpToLatest(false);
    shouldStickToBottomRef.current = true;
    setStagedFiles((prev) => {
      revokeStagedFiles(prev);
      return [];
    });
  }, [activeConversationId]);

  useEffect(() => {
    return () => {
      revokeStagedFiles(stagedFilesRef.current);
    };
  }, []);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  // Live WebSocket updates for both inbox and active conversation
  useWebSocketMessaging('member', Boolean(member), (evt) => {
    if (
      activeConversationId &&
      Number(evt.conversationId) === activeConversationId &&
      evt.type === 'conversation:read' &&
      evt.reader === 'staff' &&
      typeof evt.readAt === 'string'
    ) {
      const readAt = evt.readAt;
      setDetail((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          conversation: { ...prev.conversation, last_staff_read_at: readAt },
          departmentTimeline: prev.departmentTimeline
            ? {
                ...prev.departmentTimeline,
                threads: prev.departmentTimeline.threads.map((t) =>
                  t.conversation.id === activeConversationId
                    ? { ...t, conversation: { ...t.conversation, last_staff_read_at: readAt } }
                    : t
                ),
              }
            : undefined,
        };
      });
      return;
    }

    if (
      evt.type === 'message:created' ||
      evt.type === 'attachment:uploaded' ||
      evt.type === 'conversation:updated' ||
      evt.type === 'reaction:updated'
    ) {
      void loadInbox(true);
      if (activeConversationId && Number(evt.conversationId) === activeConversationId) {
        void loadDetail(true);
      }
    }
  });

  // Filtered inbox list
  const totalUnreadCount = useMemo(
    () => conversations.reduce((sum, c) => sum + (c.unread_count || 0), 0),
    [conversations]
  );

  const filteredConversations = useMemo(() => {
    return conversations.filter((c) => {
      if (inboxFilter === 'unread') return c.unread_count > 0;
      if (inboxFilter === 'active') return !['resolved', 'closed'].includes(c.status);
      if (inboxFilter === 'resolved') return ['resolved', 'closed'].includes(c.status);
      return true;
    });
  }, [conversations, inboxFilter]);

  const atTotalLimit = Boolean(
    ticketLimits && ticketLimits.maxTotal > 0 && ticketLimits.totalOpenCount >= ticketLimits.maxTotal
  );

  // Thread messages & in-thread search
  const displayedThreads = useMemo(() => {
    if (!detail) return [];
    if (continuousView && detail.departmentTimeline && detail.departmentTimeline.threads.length > 0) {
      return detail.departmentTimeline.threads;
    }
    return [
      {
        conversation: detail.conversation,
        messages: detail.messages,
        attachments: detail.attachments,
      },
    ];
  }, [detail, continuousView]);

  const matchedMessageIds = useMemo(() => {
    const query = threadSearch.trim().toLowerCase();
    if (!query) return [];
    const ids: number[] = [];
    for (const thread of displayedThreads) {
      for (const msg of thread.messages) {
        if (msg.visibility === 'internal_note') continue;
        if (
          msg.body.toLowerCase().includes(query) ||
          (msg.sender_name || '').toLowerCase().includes(query)
        ) {
          ids.push(msg.id);
        }
      }
    }
    return ids;
  }, [displayedThreads, threadSearch]);

  useEffect(() => {
    if (matchedMessageIds.length === 0) {
      setActiveMatchIdx(0);
      return;
    }
    setActiveMatchIdx((prev) => (prev >= matchedMessageIds.length ? 0 : prev));
  }, [matchedMessageIds.length]);

  const activeMatchedMsgId = matchedMessageIds[activeMatchIdx] ?? null;

  useEffect(() => {
    if (activeMatchedMsgId !== null) {
      const el = messageRefs.current.get(activeMatchedMsgId);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }
  }, [activeMatchedMsgId, activeMatchIdx]);

  // Smart auto-scroll: follow new messages if near bottom, otherwise offer jump button
  const scrollToLatest = useCallback((behavior: ScrollBehavior = 'smooth') => {
    const container = scrollContainerRef.current;
    if (container) {
      container.scrollTo({ top: container.scrollHeight, behavior });
      shouldStickToBottomRef.current = true;
      setShowJumpToLatest(false);
    } else if (activeThreadEndRef.current) {
      activeThreadEndRef.current.scrollIntoView({ behavior, block: 'end' });
    }
  }, []);

  useEffect(() => {
    if (!activeConversationId || threadSearch.trim()) return;
    if (shouldStickToBottomRef.current) {
      const id = window.requestAnimationFrame(() => scrollToLatest('auto'));
      return () => window.cancelAnimationFrame(id);
    }
    setShowJumpToLatest(true);
  }, [
    activeConversationId,
    continuousView,
    detail?.messages.length,
    pendingMessages.length,
    presence.staffTyping.length,
    threadSearch,
    scrollToLatest,
  ]);

  const handleStreamScroll = () => {
    const near = isNearScrollBottom(scrollContainerRef.current, 140);
    shouldStickToBottomRef.current = near;
    if (near && showJumpToLatest) {
      setShowJumpToLatest(false);
    }
  };

  // Actions
  const stageIncomingFiles = (fileList: FileList | File[]) => {
    const incoming = Array.from(fileList).filter((f) => f.size > 0);
    if (incoming.length === 0) return;
    setError('');
    setStagedFiles((prev) => [...prev, ...createStagedFiles(incoming)].slice(0, 5));
  };

  const removeStagedFile = (id: string) => {
    setStagedFiles((prev) => {
      const target = prev.find((f) => f.id === id);
      if (target?.previewUrl) URL.revokeObjectURL(target.previewUrl);
      return prev.filter((f) => f.id !== id);
    });
  };

  const handleAssessmentDecision = async (
    assessmentId: number,
    decision: 'approved' | 'declined',
    note: string
  ) => {
    setError('');
    try {
      await memberApiPost(`/api/portal/me/assessments/${assessmentId}/decision`, {
        decision,
        note,
      });
      await loadDetail(true);
    } catch (err) {
      const msg = err instanceof ApiError ? err.message : 'Unable to submit your response.';
      setError(msg);
      throw new Error(msg);
    }
  };

  const submitMessageOrFiles = async () => {
    if (!activeConversationId) return;
    const trimmed = replyBody.trim();
    const filesToUpload = [...stagedFiles];
    if (!trimmed && filesToUpload.length === 0) return;

    stopTyping();
    setError('');
    shouldStickToBottomRef.current = true;

    if (filesToUpload.length > 0) {
      setUploading(true);
      setSending(true);
      try {
        for (let i = 0; i < filesToUpload.length; i += 1) {
          const form = new FormData();
          form.append('file', filesToUpload[i].file);
          if (i === 0 && trimmed) {
            form.append('caption', trimmed);
          }
          await memberApiPost(`/api/portal/me/conversations/${activeConversationId}/attachments`, form);
        }
        revokeStagedFiles(filesToUpload);
        setStagedFiles([]);
        setReplyBody('');
        if (draftKey) clearChatDraft(draftKey);
        await loadDetail(true);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Attachment upload failed.');
      } finally {
        setUploading(false);
        setSending(false);
      }
      return;
    }

    const tempId = `tmp-${Date.now()}`;
    const replyToId = replyTarget?.id ?? null;
    setPendingMessages((prev) => [
      ...prev,
      { tempId, body: trimmed, createdAt: new Date().toISOString() },
    ]);
    setReplyBody('');
    setReplyTarget(null);
    if (draftKey) clearChatDraft(draftKey);
    setSending(true);
    try {
      await memberApiPost(`/api/portal/me/conversations/${activeConversationId}/messages`, {
        body: trimmed,
        replyToMessageId: replyToId,
      });
      await loadDetail(true);
      setPendingMessages((prev) => prev.filter((m) => m.tempId !== tempId));
    } catch (err) {
      setPendingMessages((prev) => prev.filter((m) => m.tempId !== tempId));
      setReplyBody(trimmed);
      if (draftKey) saveChatDraft(draftKey, trimmed);
      setError(err instanceof ApiError ? err.message : 'Failed to send reply.');
    } finally {
      setSending(false);
    }
  };

  const jumpToMessage = (messageId: number) => {
    const el = messageRefs.current.get(messageId);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedMsgId(messageId);
    window.setTimeout(() => {
      setHighlightedMsgId((curr) => (curr === messageId ? null : curr));
    }, 1600);
  };

  const handleToggleReaction = async (messageId: number, emoji: string) => {
    setError('');
    try {
      await memberApiPost(`/api/portal/me/messages/${messageId}/reactions`, { emoji });
      await loadDetail(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update reaction.');
    }
  };

  const handleSubmitRating = async (rating: number, feedback: string) => {
    if (!activeConversationId) return;
    setError('');
    try {
      await memberApiPost(`/api/portal/me/conversations/${activeConversationId}/rating`, {
        rating,
        feedback,
      });
      await loadDetail(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to submit satisfaction rating.');
      throw err;
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitMessageOrFiles();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      stageIncomingFiles(e.target.files);
    }
    e.target.value = '';
  };

  const handleComposerPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    const pastedFiles: File[] = [];
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (item.kind === 'file') {
        const f = item.getAsFile();
        if (f) pastedFiles.push(f);
      }
    }
    if (pastedFiles.length > 0) {
      e.preventDefault();
      stageIncomingFiles(pastedFiles);
    }
  };

  const openAttachmentPreview = async (attId: number) => {
    setError('');
    try {
      const { blob, filename, mimeType } = await memberApiDownloadBlob(
        `/api/portal/me/attachments/${attId}`
      );
      const url = URL.createObjectURL(blob);
      setPreviewState({ filename, mimeType, url });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to preview attachment.');
    }
  };

  const closePreview = () => {
    if (previewState?.url) URL.revokeObjectURL(previewState.url);
    setPreviewState(null);
  };

  const handleResolve = async () => {
    if (!activeConversationId) return;
    setError('');
    try {
      await memberApiPost(`/api/portal/me/conversations/${activeConversationId}/resolve-request`);
      await loadDetail(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Action failed.');
    }
  };

  const handleReopen = async () => {
    if (!activeConversationId) return;
    setError('');
    try {
      await memberApiPost(`/api/portal/me/conversations/${activeConversationId}/reopen`, {
        reason: 'Follow-up requested by member via portal',
      });
      await loadDetail(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to reopen conversation.');
    }
  };

  const handleExportConversation = async () => {
    if (!activeConversationId) return;
    setError('');
    try {
      const { blob, filename } = await memberApiDownloadBlob(
        `/api/portal/me/conversations/${activeConversationId}/export.pdf`
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Conversation PDF export failed.');
    }
  };

  const conv = detail?.conversation || null;
  const unlinkedActiveAttachments = (detail?.attachments || []).filter((a) => !a.message_id);
  const memberSafeHistory = useMemo(
    () => (detail?.history || []).filter((h) => !INTERNAL_ONLY_HISTORY_ACTIONS.has(h.action)),
    [detail?.history]
  );

  const shellTitle = conv ? conv.department_name : 'Messages';

  return (
    <MemberShell
      currentPath="/portal/conversations"
      onNavigate={onNavigate}
      title={shellTitle}
      fullViewport
      hideMobileBottomNav={Boolean(activeConversationId)}
    >
      <div className="flex-1 min-h-0 w-full max-w-[1440px] mx-auto lg:p-3 flex overflow-hidden">
        <div className="flex-1 min-h-0 w-full flex bg-white lg:rounded-2xl lg:border lg:border-[#E2E5E2] lg:shadow-xs overflow-hidden relative">
          {/* ============================================================== */}
          {/* MASTER PANE: Messages Home (Inbox List)                        */}
          {/* Screen 1 on mobile; Persistent left pane on desktop (lg+)      */}
          {/* ============================================================== */}
          <section
            aria-label="Messages inbox"
            className={`${
              activeConversationId ? 'hidden lg:flex' : 'flex'
            } flex-col w-full lg:w-[340px] xl:w-[376px] lg:border-r lg:border-[#E2E5E2] bg-white min-h-0 shrink-0`}
          >
            {/* Inbox Header */}
            <div className="px-4 pt-3.5 pb-2.5 border-b border-[#ECEEEC] space-y-2.5 shrink-0">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <h1 className="font-display text-lg font-bold text-[#1E241E] truncate">Messages</h1>
                  {totalUnreadCount > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-[#EEF7EA] text-[#2E7D32] text-xs font-semibold tabular-nums">
                      {totalUnreadCount} unread
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('/portal/conversations/new')}
                  className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#2E7D32] hover:bg-[#246628] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>New Inquiry</span>
                </button>
              </div>

              {/* Search Input */}
              <div className="relative">
                <Search className="w-4 h-4 text-[#7A837A] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search departments, subjects, or codes..."
                  aria-label="Search conversations"
                  className="w-full min-h-[40px] pl-9 pr-8 py-2 rounded-xl bg-[#F5F5F5] border border-transparent focus:bg-white focus:border-[#6DBE45] focus:outline-none text-sm text-[#1E241E] placeholder:text-[#7A837A] transition-colors"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    aria-label="Clear search"
                    className="absolute right-2 top-1/2 -translate-y-1/2 p-1 text-[#7A837A] hover:text-[#1E241E]"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              {/* Quick Filter Tabs */}
              <div className="flex items-center gap-1 overflow-x-auto no-scrollbar">
                {(
                  [
                    { id: 'all', label: 'All' },
                    { id: 'unread', label: 'Unread', count: totalUnreadCount },
                    { id: 'active', label: 'Active' },
                    { id: 'resolved', label: 'Resolved' },
                  ] as Array<{ id: MemberInboxFilter; label: string; count?: number }>
                ).map((tab) => {
                  const active = inboxFilter === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setInboxFilter(tab.id)}
                      className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-medium whitespace-nowrap inline-flex items-center gap-1.5 transition-colors ${
                        active
                          ? 'bg-[#EEF7EA] text-[#2E7D32] font-semibold'
                          : 'text-[#616961] hover:bg-[#F5F5F5] hover:text-[#1E241E]'
                      }`}
                    >
                      <span>{tab.label}</span>
                      {typeof tab.count === 'number' && tab.count > 0 && (
                        <span className="font-mono text-[11px] font-bold tabular-nums">
                          {tab.count}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>

              {atTotalLimit && ticketLimits && (
                <p className="text-[11px] text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] rounded-lg px-2.5 py-1.5 leading-snug">
                  You have {ticketLimits.totalOpenCount} of {ticketLimits.maxTotal} active inquiries open. Continue an open thread or mark one resolved before starting another.
                </p>
              )}
            </div>

            {/* Conversation List */}
            <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-[#F0F2F0]">
              {inboxLoading && conversations.length === 0 ? (
                <div className="p-4">
                  <LoadingRows rows={6} />
                </div>
              ) : filteredConversations.length === 0 ? (
                <div className="px-6 py-12 text-center space-y-3">
                  <div className="w-12 h-12 rounded-2xl bg-[#EEF7EA] text-[#2E7D32] flex items-center justify-center mx-auto">
                    <MessageSquare className="w-6 h-6" />
                  </div>
                  <div className="space-y-1">
                    <p className="text-sm font-semibold text-[#1E241E]">
                      {searchQuery || inboxFilter !== 'all'
                        ? 'No matching conversations'
                        : 'No messages yet'}
                    </p>
                    <p className="text-xs text-[#6B726B] max-w-[240px] mx-auto">
                      {searchQuery || inboxFilter !== 'all'
                        ? 'Try a different search term or switch back to All messages.'
                        : 'Start a conversation with any QPSTEMPC department for loans, membership, or billing.'}
                    </p>
                  </div>
                  {searchQuery || inboxFilter !== 'all' ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchQuery('');
                        setInboxFilter('all');
                      }}
                      className="min-h-[40px] px-4 py-2 rounded-xl border border-[#DCDCDC] text-xs font-semibold text-[#424242] hover:bg-[#F5F5F5]"
                    >
                      Show All Messages
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onNavigate('/portal/conversations/new')}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-[#2E7D32] text-white text-xs font-semibold hover:bg-[#246628] inline-flex items-center gap-1.5"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Start New Inquiry</span>
                    </button>
                  )}
                </div>
              ) : (
                filteredConversations.map((c) => {
                  const isSelected = activeConversationId === c.id;
                  const isUnread = c.unread_count > 0;
                  const friendlyStatus = humanizeMemberStatus(c.status);
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => onNavigate(`/portal/conversations/${c.id}`)}
                      className={`w-full text-left px-3.5 py-3 flex items-start gap-3 transition-colors min-h-[78px] ${
                        isSelected
                          ? 'bg-[#EEF7EA]'
                          : isUnread
                            ? 'bg-[#F8FCF7] hover:bg-[#EEF7EA]/60'
                            : 'bg-white hover:bg-[#F8F9F8]'
                      }`}
                    >
                      {/* Department Monogram Avatar */}
                      <div className="relative shrink-0 mt-0.5">
                        <div
                          className={`w-11 h-11 rounded-full flex items-center justify-center font-display font-bold text-sm ${getAvatarTone(
                            c.department_name
                          )}`}
                        >
                          {getAvatarInitials(c.department_name, 'Q')}
                        </div>
                        {isUnread && (
                          <span
                            aria-hidden="true"
                            className="absolute -top-0.5 -right-0.5 w-3 h-3 rounded-full bg-[#2E7D32] ring-2 ring-white"
                          />
                        )}
                      </div>

                      {/* Messenger Row Body */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-baseline justify-between gap-2">
                          <p
                            className={`text-sm truncate ${
                              isUnread ? 'font-bold text-[#1E241E]' : 'font-semibold text-[#1E241E]'
                            }`}
                          >
                            {c.department_name}
                          </p>
                          <span
                            className={`text-[11px] tabular-nums shrink-0 ${
                              isUnread ? 'font-semibold text-[#2E7D32]' : 'text-[#8A948A]'
                            }`}
                          >
                            {formatRelativeTime(c.last_activity_at)}
                          </span>
                        </div>

                        <p
                          className={`text-xs truncate mt-0.5 ${
                            isUnread ? 'font-semibold text-[#2B342B]' : 'font-medium text-[#424242]'
                          }`}
                        >
                          {c.subject}
                        </p>

                        <div className="flex items-center justify-between gap-2 mt-0.5">
                          <p
                            className={`text-xs truncate ${
                              isUnread ? 'text-[#1E241E] font-medium' : 'text-[#6B726B]'
                            }`}
                          >
                            {c.last_message_preview || 'Tap to view conversation'}
                          </p>
                          {isUnread && (
                            <span className="shrink-0 min-w-[20px] h-5 px-1.5 rounded-full bg-[#2E7D32] text-white text-[11px] font-bold tabular-nums inline-flex items-center justify-center">
                              {c.unread_count}
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5 mt-1 text-[11px] text-[#7A837A]">
                          <span className="font-mono text-[10px]">{c.conversation_code}</span>
                          <span>·</span>
                          <span className={`font-medium ${friendlyStatus.toneClass}`}>
                            {friendlyStatus.label}
                          </span>
                        </div>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          </section>

          {/* ============================================================== */}
          {/* DETAIL PANE: Active Conversation View                          */}
          {/* Screen 2 on mobile (full-screen); Right split on desktop (lg+) */}
          {/* ============================================================== */}
          <section
            aria-label="Conversation view"
            onDragOver={(e) => {
              if (!conv || conv.status === 'closed') return;
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={(e) => {
              if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                setDragActive(false);
              }
            }}
            onDrop={(e) => {
              e.preventDefault();
              setDragActive(false);
              if (conv && conv.status !== 'closed' && e.dataTransfer?.files?.length) {
                stageIncomingFiles(e.dataTransfer.files);
              }
            }}
            className={`${
              activeConversationId ? 'flex' : 'hidden lg:flex'
            } flex-1 min-w-0 min-h-0 flex-col bg-[#F5F5F5] relative overflow-hidden`}
          >
            {!activeConversationId ? (
              /* Desktop Empty State when no conversation is selected */
              <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-[#FAFAFA]">
                <div className="w-16 h-16 rounded-2xl bg-[#EEF7EA] text-[#2E7D32] flex items-center justify-center mb-4">
                  <MessageSquare className="w-8 h-8" />
                </div>
                <h2 className="font-display text-lg font-bold text-[#1E241E]">
                  Your QPSTEMPC Messages
                </h2>
                <p className="text-sm text-[#6B726B] mt-1.5 max-w-sm leading-relaxed">
                  Select any conversation from your inbox to read replies and send attachments, or start a new inquiry with a cooperative department.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('/portal/conversations/new')}
                  className="mt-5 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#2E7D32] hover:bg-[#246628] text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>Start New Inquiry</span>
                </button>
              </div>
            ) : detailLoading && !conv ? (
              <div className="flex-1 p-6 bg-white">
                <LoadingRows rows={6} />
              </div>
            ) : !detail || !conv ? (
              <div className="flex-1 p-6 bg-white space-y-4">
                <button
                  type="button"
                  onClick={() => onNavigate('/portal/conversations')}
                  className="lg:hidden min-h-[44px] px-3 rounded-xl border border-[#DCDCDC] inline-flex items-center gap-2 text-sm font-medium text-[#424242]"
                >
                  <ArrowLeft className="w-4 h-4" />
                  <span>Back to Messages</span>
                </button>
                {error ? (
                  <ErrorBanner message={error} onRetry={() => void loadDetail()} />
                ) : (
                  <EmptyState
                    title="Conversation unavailable"
                    description="This conversation could not be found or is no longer accessible."
                  />
                )}
              </div>
            ) : (
              <>
                {dragActive && (
                  <div className="absolute inset-0 z-30 bg-[#EEF7EA]/95 border-2 border-dashed border-[#2E7D32] flex flex-col items-center justify-center gap-2 pointer-events-none">
                    <Upload className="w-8 h-8 text-[#2E7D32]" />
                    <p className="text-sm font-semibold text-[#1E241E]">
                      Drop photos or PDFs to attach
                    </p>
                    <p className="text-xs text-[#375A39]">JPG, PNG, or PDF files</p>
                  </div>
                )}

                {/* Pinned Conversation Header */}
                <header className="px-3 sm:px-5 py-2.5 bg-white border-b border-[#E2E5E2] flex items-center justify-between gap-2.5 shrink-0">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <button
                      type="button"
                      onClick={() => onNavigate('/portal/conversations')}
                      aria-label="Back to messages"
                      className="lg:hidden min-h-[44px] min-w-[44px] -ml-1 flex items-center justify-center rounded-xl text-[#424242] hover:bg-[#F5F5F5] shrink-0"
                    >
                      <ArrowLeft className="w-5 h-5" />
                    </button>
                    <div
                      className={`w-9 h-9 sm:w-10 sm:h-10 rounded-full flex items-center justify-center font-display font-bold text-xs sm:text-sm shrink-0 ${getAvatarTone(
                        conv.department_name
                      )}`}
                    >
                      {getAvatarInitials(conv.department_name, 'Q')}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <h2 className="text-sm sm:text-base font-bold text-[#1E241E] truncate leading-tight">
                          {conv.department_name}
                        </h2>
                        <span className="hidden sm:inline text-[#C5CCC5]">·</span>
                        <span
                          className={`hidden sm:inline text-xs font-medium shrink-0 ${
                            humanizeMemberStatus(conv.status).toneClass
                          }`}
                        >
                          {humanizeMemberStatus(conv.status).label}
                        </span>
                      </div>
                      <p className="text-xs text-[#6B726B] truncate leading-tight mt-0.5">
                        {conv.subject}
                        {presence.staffOnline && (
                          <span className="ml-2 text-[#2E7D32] font-medium">
                            · Support team online
                          </span>
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        setSearchOpen((v) => !v);
                        if (searchOpen) setThreadSearch('');
                      }}
                      aria-label="Search messages in conversation"
                      title="Search messages"
                      className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl transition-colors ${
                        searchOpen
                          ? 'bg-[#EEF7EA] text-[#2E7D32]'
                          : 'text-[#424242] hover:bg-[#F5F5F5]'
                      }`}
                    >
                      <Search className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setInfoDrawerOpen((v) => !v)}
                      aria-label="Conversation info"
                      title="Conversation details & actions"
                      className={`min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl transition-colors ${
                        infoDrawerOpen
                          ? 'bg-[#EEF7EA] text-[#2E7D32]'
                          : 'text-[#424242] hover:bg-[#F5F5F5]'
                      }`}
                    >
                      <Info className="w-4 h-4" />
                    </button>
                  </div>
                </header>

                {/* Error Banner */}
                {error && (
                  <div className="px-4 py-2 bg-white border-b border-[#E2E5E2] shrink-0">
                    <ErrorBanner message={error} onRetry={() => void loadDetail()} />
                  </div>
                )}

                {/* Office Hours Bar */}
                {detail.officeHours?.enabled && (
                  <div
                    className={`px-4 sm:px-5 py-1.5 border-b text-[11px] flex items-center gap-1.5 shrink-0 ${
                      detail.officeHours.isOpen
                        ? 'bg-[#F5FAF4] border-[#E2ECE0] text-[#2E7D32]'
                        : 'bg-[#F0F7FF] border-[#DBEAFE] text-[#1E40AF]'
                    }`}
                  >
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate font-medium">
                      {detail.officeHours.isOpen
                        ? `Cooperative Office Open (${detail.officeHours.scheduleLabel})`
                        : `Outside Office Hours (${detail.officeHours.scheduleLabel}) — your message will be answered next business day`}
                    </span>
                  </div>
                )}

                {/* In-Thread Search Bar */}
                {searchOpen && (
                  <ThreadSearchBar
                    query={threadSearch}
                    onQueryChange={(val) => {
                      setThreadSearch(val);
                      setActiveMatchIdx(0);
                    }}
                    matchCount={matchedMessageIds.length}
                    activeMatchIndex={activeMatchIdx}
                    onPrev={() =>
                      setActiveMatchIdx((prev) =>
                        matchedMessageIds.length === 0
                          ? 0
                          : (prev - 1 + matchedMessageIds.length) % matchedMessageIds.length
                      )
                    }
                    onNext={() =>
                      setActiveMatchIdx((prev) =>
                        matchedMessageIds.length === 0 ? 0 : (prev + 1) % matchedMessageIds.length
                      )
                    }
                    onClose={() => {
                      setSearchOpen(false);
                      setThreadSearch('');
                    }}
                  />
                )}

                {/* Continuous Department History Switcher */}
                {detail.departmentTimeline && detail.departmentTimeline.conversationCount > 1 && (
                  <div className="px-4 sm:px-5 py-2 bg-[#F8FAF7] border-b border-[#E5E9E5] flex flex-wrap items-center justify-between gap-2 shrink-0">
                    <p className="text-[11px] text-[#375A39]">
                      <span className="font-semibold">
                        {detail.departmentTimeline.departmentName}
                      </span>{' '}
                      · {detail.departmentTimeline.conversationCount} conversations
                    </p>
                    <div className="inline-flex rounded-lg border border-[#C5E1B8] bg-white p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => setContinuousView(true)}
                        className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                          continuousView
                            ? 'bg-[#2E7D32] text-white'
                            : 'text-[#424242] hover:bg-[#F5F5F5]'
                        }`}
                      >
                        Full History
                      </button>
                      <button
                        type="button"
                        onClick={() => setContinuousView(false)}
                        className={`px-2.5 py-1 rounded-md font-semibold transition-colors ${
                          !continuousView
                            ? 'bg-[#2E7D32] text-white'
                            : 'text-[#424242] hover:bg-[#F5F5F5]'
                        }`}
                      >
                        This Inquiry
                      </button>
                    </div>
                  </div>
                )}

                {/* Scrollable Messenger Stream */}
                <div
                  ref={scrollContainerRef}
                  onScroll={handleStreamScroll}
                  className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-5 py-4 space-y-5 bg-[#F5F5F5] relative"
                >
                  {displayedThreads.map((thread) => {
                    const isActiveThread = thread.conversation.id === conv.id;
                    const showDivider =
                      continuousView &&
                      detail.departmentTimeline &&
                      detail.departmentTimeline.conversationCount > 1;
                    const unlinkedThreadAttachments = thread.attachments.filter((a) => !a.message_id);
                    const publicMessages = thread.messages.filter(
                      (m) => m.visibility !== 'internal_note'
                    );

                    return (
                      <div
                        key={thread.conversation.id}
                        className={`space-y-3 ${showDivider && !isActiveThread ? 'opacity-90' : ''}`}
                      >
                        {showDivider && (
                          <div className="sticky top-0 z-10 flex items-center justify-center py-1">
                            <button
                              type="button"
                              onClick={() => {
                                if (!isActiveThread) {
                                  onNavigate(`/portal/conversations/${thread.conversation.id}`);
                                }
                              }}
                              className={`inline-flex flex-wrap items-center gap-1.5 px-3 py-1 rounded-full border text-[11px] shadow-xs transition-colors ${
                                isActiveThread
                                  ? 'bg-[#EEF7EA] border-[#6DBE45] text-[#1E241E]'
                                  : 'bg-white border-[#DCDCDC] text-[#424242] hover:border-[#2E7D32]'
                              }`}
                            >
                              <span className="font-mono font-semibold text-[#2E7D32]">
                                {thread.conversation.conversation_code}
                              </span>
                              <span className="font-medium truncate max-w-[180px]">
                                {thread.conversation.subject}
                              </span>
                              <span className="text-[#6B726B]">
                                · {formatDate(thread.conversation.created_at)}
                              </span>
                            </button>
                          </div>
                        )}

                        {publicMessages.map((msg, idx) => {
                          const prevMsg = idx > 0 ? publicMessages[idx - 1] : null;
                          const showDayDivider =
                            !prevMsg || getDayKey(prevMsg.created_at) !== getDayKey(msg.created_at);
                          const isSearchActive = activeMatchedMsgId === msg.id;
                          const registerRef = (el: HTMLDivElement | null) => {
                            if (el) messageRefs.current.set(msg.id, el);
                            else messageRefs.current.delete(msg.id);
                          };

                          if (msg.sender_type === 'system') {
                            return (
                              <React.Fragment key={msg.id}>
                                {showDayDivider && (
                                  <div className="flex items-center justify-center my-2">
                                    <span className="text-[11px] font-medium text-[#7A837A] bg-[#EAECEA] px-3 py-0.5 rounded-full">
                                      {formatDayDivider(msg.created_at)}
                                    </span>
                                  </div>
                                )}
                                <div ref={registerRef} className="text-center py-1">
                                  <span
                                    className={`inline-block px-3 py-1.5 rounded-xl bg-[#EEF7EA] border border-[#D4E8CE] text-[11px] text-[#375A39] max-w-md ${
                                      isSearchActive ? 'ring-2 ring-[#F59E0B]' : ''
                                    }`}
                                  >
                                    {renderHighlightedText(msg.body, threadSearch)}
                                  </span>
                                </div>
                              </React.Fragment>
                            );
                          }

                          const isMine = msg.sender_type === 'member';
                          const linkedAttachments = thread.attachments.filter(
                            (a) => a.message_id === msg.id
                          );
                          const staffReadDate = parseIsoUtc(thread.conversation.last_staff_read_at);
                          const msgDate = parseIsoUtc(msg.created_at);
                          const readByStaff = Boolean(
                            isMine &&
                              staffReadDate &&
                              msgDate &&
                              staffReadDate.getTime() >= msgDate.getTime()
                          );

                          return (
                            <React.Fragment key={msg.id}>
                              {showDayDivider && (
                                <div className="flex items-center justify-center my-2">
                                  <span className="text-[11px] font-medium text-[#7A837A] bg-[#EAECEA] px-3 py-0.5 rounded-full">
                                    {formatDayDivider(msg.created_at)}
                                  </span>
                                </div>
                              )}
                              <div
                                ref={registerRef}
                                className={`flex items-end gap-2 ${
                                  isMine ? 'justify-end' : 'justify-start'
                                }`}
                              >
                                {!isMine && (
                                  <div
                                    className={`w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 mb-5 ${getAvatarTone(
                                      thread.conversation.department_name
                                    )}`}
                                  >
                                    {getAvatarInitials(thread.conversation.department_name, 'Q')}
                                  </div>
                                )}

                                <div
                                  className={`flex flex-col max-w-[84%] sm:max-w-[72%] ${
                                    isMine ? 'items-end' : 'items-start'
                                  }`}
                                >
                                  {!isMine && (
                                    <span className="text-[11px] font-medium text-[#616961] ml-1 mb-0.5">
                                      {msg.sender_name || thread.conversation.department_name}
                                    </span>
                                  )}

                                  <div
                                    className={`rounded-2xl px-3.5 py-2.5 text-sm shadow-xs transition-shadow ${
                                      isMine
                                        ? 'bg-[#2E7D32] text-white rounded-br-sm'
                                        : 'bg-white border border-[#E5E8E5] text-[#1E241E] rounded-bl-sm'
                                    } ${
                                      isSearchActive || highlightedMsgId === msg.id
                                        ? 'ring-2 ring-[#F59E0B]'
                                        : ''
                                    }`}
                                  >
                                    {msg.replyTo && (
                                      <QuotedReplyPreview
                                        quote={msg.replyTo}
                                        tone={isMine ? 'dark' : 'light'}
                                        onJumpToMessage={jumpToMessage}
                                      />
                                    )}
                                    <p className="whitespace-pre-wrap break-words leading-relaxed">
                                      {renderHighlightedText(msg.body, threadSearch)}
                                    </p>
                                    {linkedAttachments.map((att) => (
                                      <InlineAttachmentCard
                                        key={att.id}
                                        attachment={att}
                                        scope="member"
                                        isMine={isMine}
                                        onOpenPreview={openAttachmentPreview}
                                      />
                                    ))}
                                    {msg.loanAssessment && !isMine && (
                                      <LoanAssessmentDecisionCard
                                        assessment={msg.loanAssessment}
                                        mode="member"
                                        disabled={thread.conversation.status === 'closed'}
                                        onSubmitDecision={handleAssessmentDecision}
                                      />
                                    )}
                                    {msg.remittanceConfirmation && !isMine && (
                                      <RemittanceConfirmationCard
                                        remittance={msg.remittanceConfirmation}
                                      />
                                    )}
                                  </div>

                                  <MessageReactionBar
                                    reactions={msg.reactions}
                                    align={isMine ? 'right' : 'left'}
                                    canReact
                                    canReply={isActiveThread && conv.status !== 'closed'}
                                    onToggleReaction={(emoji) =>
                                      void handleToggleReaction(msg.id, emoji)
                                    }
                                    onReply={() =>
                                      setReplyTarget({
                                        id: msg.id,
                                        sender_name:
                                          msg.sender_name ||
                                          (isMine ? 'You' : thread.conversation.department_name),
                                        body: msg.body,
                                        visibility: 'public',
                                      })
                                    }
                                  />

                                  <div className="flex items-center gap-1.5 mt-0.5 text-[10px] text-[#7A837A] px-1 tabular-nums">
                                    <span>{formatTimeOnly(msg.created_at)}</span>
                                    {readByStaff && (
                                      <span className="inline-flex items-center gap-0.5 text-[#2E7D32] font-medium">
                                        <CheckCheck className="w-3.5 h-3.5" aria-label="Seen" />
                                        Seen
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </React.Fragment>
                          );
                        })}

                        {/* Optimistic Pending Messages */}
                        {isActiveThread &&
                          pendingMessages.map((pm) => (
                            <div key={pm.tempId} className="flex flex-col items-end opacity-80">
                              <div className="max-w-[84%] sm:max-w-[72%] rounded-2xl rounded-br-sm px-3.5 py-2.5 text-sm bg-[#2E7D32] text-white shadow-xs">
                                <p className="whitespace-pre-wrap break-words leading-relaxed">
                                  {pm.body}
                                </p>
                              </div>
                              <span className="mt-0.5 text-[10px] text-[#7A837A] px-1">
                                Sending...
                              </span>
                            </div>
                          ))}

                        {/* Live Typing Indicator (strictly public replies only) */}
                        {isActiveThread && presence.staffTyping.length > 0 && (
                          <div className="flex items-center gap-2">
                            <div
                              className={`w-7 h-7 rounded-full flex items-center justify-center text-[10px] font-bold shrink-0 ${getAvatarTone(
                                conv.department_name
                              )}`}
                            >
                              {getAvatarInitials(conv.department_name, 'Q')}
                            </div>
                            <div className="inline-flex items-center gap-2 px-3.5 py-2 rounded-2xl rounded-bl-sm bg-white border border-[#E5E8E5] text-xs text-[#424242] shadow-xs">
                              <span className="flex items-center gap-1">
                                <span className="w-1.5 h-1.5 rounded-full bg-[#2E7D32] animate-bounce [animation-delay:-0.2s]" />
                                <span className="w-1.5 h-1.5 rounded-full bg-[#2E7D32] animate-bounce [animation-delay:-0.1s]" />
                                <span className="w-1.5 h-1.5 rounded-full bg-[#2E7D32] animate-bounce" />
                              </span>
                              <span>{conv.department_name} is typing...</span>
                            </div>
                          </div>
                        )}

                        {showDivider && !isActiveThread && unlinkedThreadAttachments.length > 0 && (
                          <div className="flex flex-wrap gap-1.5 pt-1">
                            {unlinkedThreadAttachments.map((att) => (
                              <button
                                key={att.id}
                                type="button"
                                onClick={() => openAttachmentPreview(att.id)}
                                className="min-h-[36px] px-2.5 py-1 rounded-xl bg-white border border-[#DCDCDC] hover:border-[#2E7D32] text-[11px] text-[#1E241E] inline-flex items-center gap-1.5"
                              >
                                <FileText className="w-3 h-3 text-[#2E7D32]" />
                                <span className="max-w-[140px] truncate">
                                  {att.original_filename}
                                </span>
                                <Eye className="w-3 h-3 text-[#6B726B]" />
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {/* Legacy unlinked attachments on active thread */}
                  {unlinkedActiveAttachments.length > 0 && (
                    <div className="flex flex-wrap gap-2 pt-2">
                      {unlinkedActiveAttachments.map((att) => (
                        <button
                          key={att.id}
                          type="button"
                          onClick={() => openAttachmentPreview(att.id)}
                          className="min-h-[40px] px-3 py-1.5 rounded-xl bg-white border border-[#DCDCDC] hover:border-[#2E7D32] text-xs text-[#1E241E] inline-flex items-center gap-1.5"
                        >
                          <FileText className="w-3.5 h-3.5 text-[#2E7D32]" />
                          <span className="max-w-[160px] truncate">{att.original_filename}</span>
                          <Eye className="w-3.5 h-3.5 text-[#6B726B]" />
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Post-Resolution Member Satisfaction Rating Card */}
                  {(conv.status === 'resolved' || conv.status === 'closed') && (
                    <div className="pt-2 max-w-lg mx-auto space-y-2">
                      <MemberCsatCard
                        existingRating={detail.rating}
                        onSubmit={handleSubmitRating}
                      />
                      <button
                        type="button"
                        onClick={() => void handleExportConversation()}
                        className="w-full min-h-[42px] px-4 py-2 rounded-xl border border-[#CBD2CB] text-[#424242] text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                      >
                        <FileText className="w-4 h-4" />
                        Download Conversation PDF
                      </button>
                    </div>
                  )}

                  <div ref={activeThreadEndRef} />
                </div>

                {/* Floating Jump-to-Latest Button */}
                {showJumpToLatest && (
                  <button
                    type="button"
                    onClick={() => scrollToLatest('smooth')}
                    className="absolute bottom-24 right-5 z-20 min-h-[36px] px-3.5 py-1.5 rounded-full bg-white border border-[#DCDCDC] shadow-md text-xs font-semibold text-[#2E7D32] hover:bg-[#EEF7EA] inline-flex items-center gap-1.5 transition-colors"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                    <span>Latest messages</span>
                  </button>
                )}

                {/* Fixed Bottom Composer */}
                <div className="px-3 sm:px-4 py-2.5 sm:py-3 border-t border-[#E2E5E2] bg-white shrink-0 space-y-2">
                  {conv.status === 'closed' ? (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#6B726B]">
                      <span>This conversation ({conv.conversation_code}) is closed.</span>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => void handleExportConversation()}
                          className="min-h-[42px] px-4 py-2 rounded-xl border border-[#CBD2CB] text-[#424242] font-semibold inline-flex items-center gap-1.5"
                        >
                          <FileText className="w-4 h-4" />
                          Export PDF
                        </button>
                        {conv.allow_member_reopen ? (
                          <button
                            type="button"
                            onClick={handleReopen}
                            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#2E7D32] text-white font-semibold"
                          >
                            Reopen Conversation
                          </button>
                        ) : null}
                        <button
                          type="button"
                          onClick={() =>
                            onNavigate(`/portal/conversations/new?categoryId=${conv.category_id}`)
                          }
                          className="min-h-[42px] px-4 py-2 rounded-xl border border-[#2E7D32] text-[#2E7D32] font-semibold hover:bg-[#EEF7EA]"
                        >
                          New Inquiry in {conv.department_name}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {replyTarget && (
                        <ComposerReplyBanner
                          target={replyTarget}
                          onClear={() => setReplyTarget(null)}
                        />
                      )}

                      <StagedFilesBar files={stagedFiles} onRemove={removeStagedFile} />

                      <form onSubmit={handleSend} className="flex items-end gap-2">
                        <input
                          ref={fileInputRef}
                          type="file"
                          multiple
                          accept=".jpg,.jpeg,.png,.pdf"
                          onChange={handleFileChange}
                          className="hidden"
                        />
                        <input
                          ref={cameraInputRef}
                          type="file"
                          accept="image/*"
                          capture="environment"
                          onChange={handleFileChange}
                          className="hidden"
                        />
                        <button
                          type="button"
                          disabled={uploading}
                          onClick={() => fileInputRef.current?.click()}
                          title="Attach photo or PDF"
                          aria-label="Attach photo or PDF"
                          className="min-h-[44px] min-w-[44px] rounded-xl text-[#424242] hover:bg-[#F5F5F5] border border-[#DCDCDC] flex items-center justify-center shrink-0 transition-colors"
                        >
                          <Paperclip className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          disabled={uploading}
                          onClick={() => cameraInputRef.current?.click()}
                          title="Take photo with camera"
                          aria-label="Take photo with camera"
                          className="sm:hidden min-h-[44px] min-w-[44px] rounded-xl text-[#424242] hover:bg-[#F5F5F5] border border-[#DCDCDC] flex items-center justify-center shrink-0 transition-colors"
                        >
                          <Camera className="w-4 h-4" />
                        </button>
                        <textarea
                          rows={1}
                          value={replyBody}
                          onChange={(e) => {
                            const next = e.target.value;
                            setReplyBody(next);
                            if (draftKey) saveChatDraft(draftKey, next);
                            if (next.trim()) {
                              notifyTyping(false);
                            } else {
                              stopTyping();
                            }
                          }}
                          onPaste={handleComposerPaste}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                              e.preventDefault();
                              void submitMessageOrFiles();
                            }
                          }}
                          placeholder={
                            uploading
                              ? 'Uploading attachment...'
                              : stagedFiles.length > 0
                                ? 'Add an optional caption...'
                                : 'Write a message...'
                          }
                          className="flex-1 min-h-[44px] max-h-32 px-3.5 py-2.5 rounded-2xl bg-[#F5F5F5] border border-[#E2E5E2] focus:bg-white focus:border-[#6DBE45] focus:outline-none text-sm text-[#1E241E] placeholder:text-[#7A837A] resize-none transition-colors"
                        />
                        <button
                          type="submit"
                          disabled={
                            sending || uploading || (!replyBody.trim() && stagedFiles.length === 0)
                          }
                          aria-label="Send message"
                          className="min-h-[44px] min-w-[46px] px-3.5 rounded-xl bg-[#2E7D32] text-white hover:bg-[#246628] flex items-center justify-center shrink-0 disabled:opacity-45 transition-colors"
                        >
                          <Send className="w-4 h-4" />
                        </button>
                      </form>

                      <div className="flex items-center justify-between gap-2 text-[11px] text-[#7A837A]">
                        <span>JPG, PNG, PDF supported · Never share passwords, PINs, or OTPs.</span>
                        <span className="hidden sm:inline">Enter to send · Shift+Enter for new line</span>
                      </div>
                    </>
                  )}
                </div>

                {/* Member-Safe Slide-Over Info Drawer (No internal notes, labels, or staff assignments) */}
                {infoDrawerOpen && (
                  <div className="absolute inset-0 z-30 flex justify-end">
                    <div
                      className="flex-1 bg-black/25 backdrop-blur-[1px]"
                      onClick={() => setInfoDrawerOpen(false)}
                    />
                    <aside
                      aria-label="Conversation details"
                      className="w-full max-w-[330px] bg-white border-l border-[#E2E5E2] shadow-xl flex flex-col min-h-0 overflow-hidden"
                    >
                      <div className="px-4 py-3 border-b border-[#ECEEEC] flex items-center justify-between">
                        <h3 className="font-display text-sm font-bold text-[#1E241E]">
                          Conversation Info
                        </h3>
                        <button
                          type="button"
                          onClick={() => setInfoDrawerOpen(false)}
                          aria-label="Close conversation info"
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#616961] hover:bg-[#F5F5F5]"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-5">
                        {/* Department Identity */}
                        <div className="text-center space-y-1.5 pb-4 border-b border-[#ECEEEC]">
                          <div
                            className={`w-14 h-14 rounded-full flex items-center justify-center font-display font-bold text-lg mx-auto ${getAvatarTone(
                              conv.department_name
                            )}`}
                          >
                            {getAvatarInitials(conv.department_name, 'Q')}
                          </div>
                          <p className="font-display text-sm font-bold text-[#1E241E]">
                            {conv.department_name}
                          </p>
                          <p className="text-xs text-[#6B726B]">{conv.subject}</p>
                        </div>

                        {/* Member-Safe Details */}
                        <dl className="space-y-2.5 text-xs">
                          <div className="flex justify-between gap-2">
                            <dt className="text-[#6B726B]">Reference</dt>
                            <dd className="font-mono font-semibold text-[#1E241E]">
                              {conv.conversation_code}
                            </dd>
                          </div>
                          <div className="flex justify-between gap-2">
                            <dt className="text-[#6B726B]">Category</dt>
                            <dd className="font-medium text-[#1E241E] text-right">
                              {conv.category_name}
                            </dd>
                          </div>
                          <div className="flex justify-between gap-2">
                            <dt className="text-[#6B726B]">Status</dt>
                            <dd
                              className={`font-semibold ${
                                humanizeMemberStatus(conv.status).toneClass
                              }`}
                            >
                              {humanizeMemberStatus(conv.status).label}
                            </dd>
                          </div>
                          <div className="flex justify-between gap-2">
                            <dt className="text-[#6B726B]">Started</dt>
                            <dd className="text-[#424242] tabular-nums">
                              {formatDateTime(conv.created_at)}
                            </dd>
                          </div>
                          {conv.resolution_summary && (
                            <div className="pt-2.5 border-t border-[#ECEEEC]">
                              <dt className="text-[#6B726B] font-medium">Resolution Summary</dt>
                              <dd className="text-[#1E241E] mt-1 leading-relaxed">
                                {conv.resolution_summary}
                              </dd>
                            </div>
                          )}
                        </dl>

                        {/* Member Actions */}
                        <div className="pt-3 border-t border-[#ECEEEC] flex flex-col gap-2">
                          {!['resolved', 'closed'].includes(conv.status) && (
                            <button
                              type="button"
                              onClick={() => void handleResolve()}
                              className="w-full min-h-[42px] px-4 py-2 rounded-xl border border-[#2E7D32] text-[#2E7D32] text-xs font-semibold hover:bg-[#EEF7EA] transition-colors"
                            >
                              Mark Issue Resolved
                            </button>
                          )}
                          {['resolved', 'closed'].includes(conv.status) &&
                            Boolean(conv.allow_member_reopen) && (
                              <button
                                type="button"
                                onClick={() => void handleReopen()}
                                className="w-full min-h-[42px] px-4 py-2 rounded-xl bg-[#2E7D32] text-white text-xs font-semibold flex items-center justify-center gap-1.5 hover:bg-[#246628] transition-colors"
                              >
                                <RefreshCw className="w-3.5 h-3.5" />
                                <span>Reopen Conversation</span>
                              </button>
                            )}
                          <button
                            type="button"
                            onClick={() =>
                              onNavigate(`/portal/conversations/new?categoryId=${conv.category_id}`)
                            }
                            className="w-full min-h-[42px] px-4 py-2 rounded-xl border border-[#DCDCDC] text-[#424242] text-xs font-semibold hover:bg-[#F5F5F5] transition-colors"
                          >
                            Start New Inquiry
                          </button>
                        </div>

                        {/* Member-Safe Updates */}
                        {memberSafeHistory.length > 0 && (
                          <div className="pt-3 border-t border-[#ECEEEC] space-y-2.5">
                            <h4 className="text-xs font-semibold text-[#1E241E]">
                              Conversation Updates
                            </h4>
                            <div className="space-y-2">
                              {memberSafeHistory.map((h) => (
                                <div
                                  key={h.id}
                                  className="text-xs border-b border-[#F0F2F0] pb-2 last:border-b-0"
                                >
                                  <p className="font-medium text-[#1E241E] capitalize">
                                    {h.action.replace(/_/g, ' ')}
                                  </p>
                                  {h.notes && <p className="text-[#6B726B] mt-0.5">{h.notes}</p>}
                                  <p className="text-[10px] text-[#8A948A] mt-0.5 tabular-nums">
                                    {formatDateTime(h.created_at)}
                                  </p>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </aside>
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      </div>

      {/* Secure Private Attachment Preview Modal */}
      <Modal
        open={Boolean(previewState)}
        onClose={closePreview}
        title={previewState?.filename || 'Attachment Preview'}
        maxWidth="max-w-3xl"
      >
        {previewState && (
          <div className="space-y-4">
            {previewState.mimeType.startsWith('image/') ? (
              <img
                src={previewState.url}
                alt={previewState.filename}
                className="max-h-[65vh] mx-auto rounded-lg border border-[#E2E5E2]"
              />
            ) : previewState.mimeType === 'application/pdf' ? (
              <iframe
                src={previewState.url}
                title={previewState.filename}
                className="w-full h-[65vh] rounded-lg border border-[#E2E5E2]"
              />
            ) : (
              <p className="text-xs text-[#6B726B]">
                Preview unavailable in browser for this format. Use download below.
              </p>
            )}
            <div className="flex justify-end gap-2">
              <a
                href={previewState.url}
                download={previewState.filename}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-[#2E7D32] text-white text-xs font-semibold inline-flex items-center"
              >
                Download Secure Copy
              </a>
            </div>
          </div>
        )}
      </Modal>
    </MemberShell>
  );
}

export function PortalConversationsListPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  return <PortalMessengerWorkspace activeConversationId={null} onNavigate={onNavigate} />;
}

export function PortalConversationDetailPage({
  conversationId,
  onNavigate,
}: {
  conversationId: number;
  onNavigate: (path: string) => void;
}) {
  return (
    <PortalMessengerWorkspace
      activeConversationId={Number.isFinite(conversationId) ? conversationId : null}
      onNavigate={onNavigate}
    />
  );
}


