import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRightLeft,
  Banknote,
  Calculator,
  Check,
  CheckCheck,
  CheckSquare,
  ChevronDown,
  Eye,
  FileSpreadsheet,
  FileText,
  Filter,
  Lock,
  MessageSquare,
  PanelRight,
  PanelRightClose,
  Paperclip,
  Plus,
  Search,
  Send,
  ShieldAlert,
  SlidersHorizontal,
  Star,
  Trash2,
  Upload,
  UserCheck,
  Users,
  X,
  Zap,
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
  MessageReactionBar,
  QuotedReplyPreview,
  RemittanceConfirmationCard,
  SlaBadge,
  type ConversationRating,
  type LoanAssessmentCardInfo,
  type MessageQuoteSnippet,
  type MessageReactionGroup,
  type RemittanceConfirmationCardInfo,
  type ReplyTarget,
  type SlaStatusSummary,
} from '../../components/chat/MessageEnhancements.tsx';
import {
  formatDayDivider,
  formatRelativeTime,
  formatTimeOnly,
  getAvatarInitials,
  getAvatarTone,
  getDayKey,
  humanizeStaffStatus,
  isNearScrollBottom,
  parseIsoUtc,
} from '../../components/chat/MessengerHelpers.ts';
import { renderHighlightedText, ThreadSearchBar } from '../../components/chat/ThreadSearchBar.tsx';
import {
  MemberCrmPanel,
  type CrmLabelChip,
  type MemberCrmData,
} from '../../components/comms/MemberCrmPanel.tsx';
import {
  BulkRemittanceModal,
  SingleRemittanceModal,
} from '../../components/comms/RemittanceModals.tsx';
import { useWebSocketMessaging } from '../../components/pwa/PWAComponents.tsx';
import { StaffPicker } from '../../components/ui/AsyncEntityPicker.tsx';
import {
  EmptyState,
  ErrorBanner,
  formatDateTime,
  inputClass,
  labelClass,
  LoadingRows,
  Modal,
  primaryBtnClass,
  secondaryBtnClass,
  StatusIndicator,
} from '../../components/ui/Primitives.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { useFeedback } from '../../context/FeedbackContext.tsx';
import { ApiError, apiDelete, apiDownloadBlob, apiGet, apiPatch, apiPost, apiPut } from '../../lib/api.ts';
import { useConversationPresence } from '../../lib/realtimeClient.ts';
import type { Department } from '../../types/domain.ts';

interface SavedReplyItem {
  id: number;
  shortcut: string;
  title: string;
  body: string;
  department_id: number | null;
  department_name?: string | null;
  usage_count: number;
}

interface InboxConversation {
  id: number;
  conversation_code: string;
  subject: string;
  category_name: string;
  department_name: string;
  department_code: string;
  assigned_department_id: number;
  assigned_employee_id: number | null;
  assigned_employee_name: string | null;
  member_id?: number;
  member_code: string;
  member_name: string;
  member_account_status: string;
  status: string;
  priority: string;
  unread_by_staff_count: number;
  last_message_preview: string | null;
  last_message_visibility?: 'public' | 'internal_note' | null;
  last_message_sender_type?: 'member' | 'staff' | 'system' | null;
  last_activity_at: string;
  labels?: CrmLabelChip[];
  sla?: SlaStatusSummary;
  csat_rating?: number | null;
  thread_count?: number;
  grouped_conversation_ids?: number[];
}

const INBOX_VIEWS = [
  { key: 'all', label: 'All Conversations', countKey: 'total' },
  { key: 'unread', label: 'Unread', countKey: 'unread' },
  { key: 'mine', label: 'Assigned to Me', countKey: 'mine' },
  { key: 'unassigned', label: 'Unassigned', countKey: 'unassigned' },
  { key: 'department', label: 'My Department', countKey: 'department' },
  { key: 'sla_risk', label: 'SLA At Risk', countKey: 'sla_risk' },
  { key: 'pending', label: 'Pending', countKey: 'pending' },
  { key: 'waiting_member', label: 'Waiting for Member', countKey: 'waiting_member' },
  { key: 'waiting_department', label: 'Waiting for Dept', countKey: 'waiting_department' },
  { key: 'resolved', label: 'Resolved', countKey: 'resolved' },
  { key: 'closed', label: 'Closed', countKey: 'closed' },
] as const;

const QUICK_VIEWS = [
  { key: 'all', label: 'All', countKey: 'total' },
  { key: 'mine', label: 'Mine', countKey: 'mine' },
  { key: 'unassigned', label: 'Unassigned', countKey: 'unassigned' },
  { key: 'sla_risk', label: 'SLA Risk', countKey: 'sla_risk' },
] as const;

export function MemberCommunicationsPage({ onNavigate }: { onNavigate?: (path: string) => void } = {}) {
  const { user, hasPermission } = useAuth();
  const feedback = useFeedback();

  // Inbox filters & view state
  const [view, setView] = useState<string>('all');
  const [q, setQ] = useState('');
  const [departmentFilterId, setDepartmentFilterId] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [labelFilterId, setLabelFilterId] = useState('');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [groupByThread, setGroupByThread] = useState<boolean>(true);
  const [bulkMode, setBulkMode] = useState(false);

  // Catalogs & list data
  const [conversations, setConversations] = useState<InboxConversation[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [categories, setCategories] = useState<Array<{ id: number; name: string }>>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [allLabels, setAllLabels] = useState<CrmLabelChip[]>([]);
  const [savedReplies, setSavedReplies] = useState<SavedReplyItem[]>([]);

  // Inbox-first selection: only pre-select if ?conv=ID deep-link is present
  const [selectedId, setSelectedId] = useState<number | null>(() => {
    const param = new URLSearchParams(window.location.search).get('conv');
    const parsed = param ? Number(param) : NaN;
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  });

  // Responsive CRM panel: open by default on wide desktop (>= 1280px) when a chat is active,
  // collapsed on tablet/mobile (opens as contextual slide-over drawer)
  const [showCrmPanel, setShowCrmPanel] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1280 : true
  );
  const [showGovernanceBar, setShowGovernanceBar] = useState(false);

  const [detail, setDetail] = useState<{
    conversation: InboxConversation & {
      member_id: number;
      member_mobile: string;
      member_email: string | null;
      membership_number: string;
      employee_number?: string;
      intake_data_json?: string | null;
      member_branch: string;
      escalation_level: number;
      escalation_reason: string;
      resolution_summary: string;
      last_member_read_at?: string | null;
      created_at: string;
    };
    messages: Array<{
      id: number;
      sender_type: string;
      sender_name: string;
      visibility: 'public' | 'internal_note';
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
      uploader_name: string;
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
    labels?: CrmLabelChip[];
    memberCrm?: MemberCrmData;
    sla?: SlaStatusSummary;
    rating?: ConversationRating | null;
    departmentTimeline?: {
      departmentId: number;
      departmentName: string;
      departmentCode: string;
      conversationCount: number;
      threads: Array<{
        conversation: InboxConversation & {
          last_member_read_at?: string | null;
          created_at: string;
        };
        messages: Array<{
          id: number;
          conversation_id: number;
          sender_type: string;
          sender_name: string;
          visibility: 'public' | 'internal_note';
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
          uploader_name: string;
          scan_status: string;
          created_at: string;
        }>;
      }>;
    };
  } | null>(null);

  const [loadingList, setLoadingList] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [continuousView, setContinuousView] = useState(true);
  const [replyBody, setReplyBody] = useState('');
  const [replyVisibility, setReplyVisibility] = useState<'public' | 'internal_note'>('public');
  const [pendingMessages, setPendingMessages] = useState<
    Array<{ tempId: string; body: string; visibility: 'public' | 'internal_note' }>
  >([]);
  const [stagedFiles, setStagedFiles] = useState<StagedFile[]>([]);
  const [dragActive, setDragActive] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // In-thread search
  const [searchOpen, setSearchOpen] = useState(false);
  const [threadSearch, setThreadSearch] = useState('');
  const [activeMatchIdx, setActiveMatchIdx] = useState(0);
  const messageRefs = useRef<Map<number, HTMLDivElement>>(new Map());

  // Smart scroll state
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const isAtBottomRef = useRef(true);
  const [showJumpToBottom, setShowJumpToBottom] = useState(false);
  const lastConvScrolledRef = useRef<number | null>(null);

  // Saved Replies (/ slash popover + picker + CRUD modal)
  const [macroPickerOpen, setMacroPickerOpen] = useState(false);
  const [slashSelectedIdx, setSlashSelectedIdx] = useState(0);
  const [manageMacrosOpen, setManageMacrosOpen] = useState(false);
  const [newMacroShortcut, setNewMacroShortcut] = useState('');
  const [newMacroTitle, setNewMacroTitle] = useState('');
  const [newMacroBody, setNewMacroBody] = useState('');

  // CRM notes draft
  const [crmNotesDraft, setCrmNotesDraft] = useState('');
  const [crmNotesSaving, setCrmNotesSaving] = useState(false);
  const [crmNotesSavedMsg, setCrmNotesSavedMsg] = useState('');

  // Quote-reply, jump highlight & bulk inbox actions
  const [replyTarget, setReplyTarget] = useState<ReplyTarget | null>(null);
  const [highlightedMsgId, setHighlightedMsgId] = useState<number | null>(null);
  const [selectedBulkIds, setSelectedBulkIds] = useState<number[]>([]);
  const [bulkActionBusy, setBulkActionBusy] = useState(false);
  const [bulkAssignEmpId, setBulkAssignEmpId] = useState('');
  const [bulkStatus, setBulkStatus] = useState('');
  const [bulkLabelId, setBulkLabelId] = useState('');
  const [appointmentsOpen, setAppointmentsOpen] = useState(false);
  const [appointments, setAppointments] = useState<
    Array<{
      id: number;
      appointment_code: string;
      appointment_type: string;
      subject: string;
      appointment_date: string;
      appointment_time: string;
      status: string;
      member_id: number;
      member_code: string;
      full_name: string;
      mobile_number: string;
      department_name: string;
      staff_name: string | null;
      staff_notes: string;
    }>
  >([]);

  // Action modals
  const [referOpen, setReferOpen] = useState(false);
  const [referDeptId, setReferDeptId] = useState('');
  const [referEmpId, setReferEmpId] = useState('');
  const [referNotes, setReferNotes] = useState('');

  const [escalateOpen, setEscalateOpen] = useState(false);
  const [escalateReason, setEscalateReason] = useState('');

  const [resolveOpen, setResolveOpen] = useState(false);
  const [resolveSummary, setResolveSummary] = useState('');
  const [startConversationOpen, setStartConversationOpen] = useState(false);
  const [startMemberQuery, setStartMemberQuery] = useState('');
  const [startMemberResults, setStartMemberResults] = useState<
    Array<{
      id: number;
      member_code: string;
      full_name: string;
      mobile_number: string;
      email: string | null;
      membership_number: string;
      employee_number: string;
      account_status: string;
      branch_or_office: string;
      conversation_count: number;
    }>
  >([]);
  const [selectedStartMemberId, setSelectedStartMemberId] = useState<number | null>(null);
  const [startCategoryId, setStartCategoryId] = useState('');
  const [startSubject, setStartSubject] = useState('');
  const [startMessage, setStartMessage] = useState('');
  const [startingConversation, setStartingConversation] = useState(false);
  const [singleRemitOpen, setSingleRemitOpen] = useState(false);
  const [bulkRemitOpen, setBulkRemitOpen] = useState(false);

  const [previewState, setPreviewState] = useState<{ filename: string; mimeType: string; url: string } | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const stagedFilesRef = useRef<StagedFile[]>([]);
  stagedFilesRef.current = stagedFiles;

  const { presence, notifyTyping, stopTyping } = useConversationPresence(
    'staff',
    selectedId,
    Boolean(user)
  );

  // Sync URL ?conv= smoothly when selecting/deselecting
  const handleSelectConversation = useCallback((id: number | null) => {
    setSelectedId(id);
    const url = new URL(window.location.href);
    if (id) {
      url.searchParams.set('conv', String(id));
    } else {
      url.searchParams.delete('conv');
    }
    window.history.replaceState({}, '', url.pathname + url.search);
  }, []);

  // Restore saved unsent draft when switching selected conversation & clean up staged files
  useEffect(() => {
    setReplyBody(selectedId ? loadChatDraft(`staff:${selectedId}`) : '');
    setReplyVisibility('public');
    setReplyTarget(null);
    setPendingMessages([]);
    setMacroPickerOpen(false);
    setSearchOpen(false);
    setThreadSearch('');
    setActiveMatchIdx(0);
    setCrmNotesSavedMsg('');
    setShowJumpToBottom(false);
    isAtBottomRef.current = true;
    setStagedFiles((prev) => {
      revokeStagedFiles(prev);
      return [];
    });
  }, [selectedId]);

  useEffect(() => {
    setSelectedBulkIds([]);
  }, [view, departmentFilterId, categoryId, labelFilterId]);

  useEffect(() => {
    if (!appointmentsOpen) return;
    void apiGet<{ appointments: typeof appointments }>(
      '/api/internal/member-comms/appointments'
    )
      .then((res) => setAppointments(res.appointments))
      .catch((err) => setError(err instanceof ApiError ? err.message : 'Unable to load appointments.'));
  }, [appointmentsOpen]);

  useEffect(() => {
    setCrmNotesDraft(detail?.memberCrm?.privateNotes ?? '');
  }, [detail?.conversation.member_id, detail?.memberCrm?.privateNotes]);

  useEffect(() => {
    return () => {
      revokeStagedFiles(stagedFilesRef.current);
    };
  }, []);

  const isHistoricalView = view === 'resolved' || view === 'closed';
  const effectiveGroupByThread = isHistoricalView ? false : groupByThread;

  const loadInbox = useCallback(async () => {
    setLoadingList(true);
    try {
      const qs = new URLSearchParams({
        view,
        groupByThread: effectiveGroupByThread ? 'true' : 'false',
      });
      if (q.trim()) qs.set('q', q.trim());
      if (departmentFilterId) qs.set('departmentId', departmentFilterId);
      if (categoryId) qs.set('categoryId', categoryId);
      if (labelFilterId) qs.set('labelId', labelFilterId);

      const res = await apiGet<{
        conversations: InboxConversation[];
        counts: Record<string, number>;
      }>(`/api/internal/member-comms/inbox?${qs}`);
      setConversations(res.conversations);
      setCounts(res.counts || {});
      setError('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load Member Communications inbox.');
    } finally {
      setLoadingList(false);
    }
  }, [view, q, departmentFilterId, categoryId, labelFilterId, effectiveGroupByThread]);

  const loadDetail = useCallback(async (id: number, showSpinner = false) => {
    if (showSpinner) setLoadingDetail(true);
    try {
      const res = await apiGet<NonNullable<typeof detail>>(`/api/internal/member-comms/conversations/${id}`);
      setDetail(res);
      // Update unread badge immediately in inbox list once opened
      setConversations((prev) =>
        prev.map((c) =>
          c.id === id || c.grouped_conversation_ids?.includes(id)
            ? { ...c, unread_by_staff_count: 0 }
            : c
        )
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load conversation thread.');
    } finally {
      if (showSpinner) setLoadingDetail(false);
    }
  }, []);

  const loadProductivityCatalogs = useCallback(async () => {
    try {
      const [labelsRes, repliesRes] = await Promise.all([
        apiGet<{ labels: CrmLabelChip[] }>('/api/internal/member-comms/labels'),
        apiGet<{ savedReplies: SavedReplyItem[] }>('/api/internal/member-comms/saved-replies'),
      ]);
      setAllLabels(labelsRes.labels);
      setSavedReplies(repliesRes.savedReplies);
    } catch {
      // Non-fatal catalog load
    }
  }, []);

  useEffect(() => {
    void loadInbox();
  }, [loadInbox]);

  useEffect(() => {
    Promise.all([
      apiGet<{ categories: Array<{ id: number; name: string }> }>('/api/internal/member-comms/categories'),
      apiGet<{ departments: Department[] }>('/api/org/departments'),
    ])
      .then(([cRes, dRes]) => {
        setCategories(cRes.categories);
        setDepartments(dRes.departments);
      })
      .catch(() => {});
    void loadProductivityCatalogs();
  }, [loadProductivityCatalogs]);

  useEffect(() => {
    if (selectedId) {
      const isDifferent = detail?.conversation.id !== selectedId;
      void loadDetail(selectedId, isDifferent);
    } else {
      setDetail(null);
    }
  }, [selectedId, loadDetail]);

  // Sensible Messenger auto-scroll behavior
  const scrollToBottom = useCallback((behavior: ScrollBehavior = 'smooth') => {
    if (messagesEndRef.current) {
      messagesEndRef.current.scrollIntoView({ behavior, block: 'end' });
    }
    isAtBottomRef.current = true;
    setShowJumpToBottom(false);
  }, []);

  useEffect(() => {
    if (!startConversationOpen) return;
    const query = startMemberQuery.trim();
    if (query.length < 2) {
      setStartMemberResults([]);
      return;
    }
    const timer = window.setTimeout(() => {
      apiGet<{ members: typeof startMemberResults }>(
        `/api/internal/member-comms/members/search?q=${encodeURIComponent(query)}`
      )
        .then((res) => setStartMemberResults(res.members))
        .catch(() => setStartMemberResults([]));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [startConversationOpen, startMemberQuery]);

  useEffect(() => {
    if (!selectedId || !detail || threadSearch.trim()) return;
    const isInitialLoadForConv = lastConvScrolledRef.current !== selectedId;
    if (isInitialLoadForConv) {
      lastConvScrolledRef.current = selectedId;
      scrollToBottom('auto');
      return;
    }
    if (isAtBottomRef.current) {
      scrollToBottom('smooth');
    } else {
      setShowJumpToBottom(true);
    }
  }, [
    selectedId,
    continuousView,
    detail?.messages.length,
    pendingMessages.length,
    presence.memberTyping,
    threadSearch,
    scrollToBottom,
  ]);

  const handleMessageScroll = () => {
    const near = isNearScrollBottom(scrollContainerRef.current, 120);
    isAtBottomRef.current = near;
    if (near) setShowJumpToBottom(false);
  };

  useWebSocketMessaging('staff', Boolean(user), (evt) => {
    if (
      evt.type === 'conversation:read' &&
      evt.reader === 'member' &&
      selectedId &&
      Number(evt.conversationId) === selectedId &&
      typeof evt.readAt === 'string'
    ) {
      const readAt = evt.readAt;
      setDetail((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          conversation: { ...prev.conversation, last_member_read_at: readAt },
          departmentTimeline: prev.departmentTimeline
            ? {
                ...prev.departmentTimeline,
                threads: prev.departmentTimeline.threads.map((t) =>
                  t.conversation.id === selectedId
                    ? { ...t, conversation: { ...t.conversation, last_member_read_at: readAt } }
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
      evt.type === 'conversation:created' ||
      evt.type === 'conversation:updated' ||
      evt.type === 'attachment:uploaded' ||
      evt.type === 'reaction:updated'
    ) {
      if (evt.type !== 'reaction:updated') {
        void loadInbox();
      }
      if (selectedId && Number(evt.conversationId) === selectedId) {
        void loadDetail(selectedId);
      }
    }
  });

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

  // In-thread search matches
  const matchedMessageIds = useMemo(() => {
    const query = threadSearch.trim().toLowerCase();
    if (!query) return [];
    const ids: number[] = [];
    for (const thread of displayedThreads) {
      for (const m of thread.messages) {
        if (m.body.toLowerCase().includes(query) || m.sender_name.toLowerCase().includes(query)) {
          ids.push(m.id);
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
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  }, [activeMatchedMsgId, activeMatchIdx]);

  // Saved Replies slash-command filter (only active in public reply mode or explicit picker)
  const slashQuery = useMemo(() => {
    if (!replyBody.startsWith('/')) return null;
    if (replyBody.includes('\n') || replyBody.includes(' ')) return null;
    return replyBody.slice(1).toLowerCase();
  }, [replyBody]);

  const filteredSavedReplies = useMemo(() => {
    const needle = slashQuery ?? '';
    return savedReplies.filter((r) => {
      if (!needle) return true;
      return (
        r.shortcut.toLowerCase().includes(needle) ||
        r.title.toLowerCase().includes(needle) ||
        r.body.toLowerCase().includes(needle)
      );
    });
  }, [savedReplies, slashQuery]);

  const showSlashPopover = (slashQuery !== null || macroPickerOpen) && filteredSavedReplies.length > 0;

  useEffect(() => {
    setSlashSelectedIdx(0);
  }, [slashQuery, macroPickerOpen]);

  const interpolateMacro = (body: string) => {
    const memberName = detail?.conversation.member_name || 'Member';
    const department = detail?.conversation.department_name || 'QPSTEMPC';
    const code = detail?.conversation.conversation_code || '';
    return body
      .replace(/\{\{\s*member_name\s*\}\}/gi, memberName)
      .replace(/\{\{\s*department\s*\}\}/gi, department)
      .replace(/\{\{\s*conversation_code\s*\}\}/gi, code);
  };

  const applySavedReply = (macro: SavedReplyItem) => {
    const rendered = interpolateMacro(macro.body);
    const nextValue =
      slashQuery !== null ? rendered : replyBody.trim() ? `${replyBody.trimEnd()}\n\n${rendered}` : rendered;
    setReplyBody(nextValue);
    if (selectedId) saveChatDraft(`staff:${selectedId}`, nextValue);
    setMacroPickerOpen(false);
    void apiPost(`/api/internal/member-comms/saved-replies/${macro.id}/use`).catch(() => {});
    setSavedReplies((prev) =>
      prev.map((r) => (r.id === macro.id ? { ...r, usage_count: r.usage_count + 1 } : r))
    );
    window.setTimeout(() => composerRef.current?.focus(), 0);
  };

  const handleToggleLabel = async (labelId: number) => {
    if (!selectedId) return;
    setError('');
    try {
      const res = await apiPost<{ labels: CrmLabelChip[] }>(
        `/api/internal/member-comms/conversations/${selectedId}/labels`,
        { labelId, action: 'toggle' }
      );
      setDetail((prev) => (prev ? { ...prev, labels: res.labels } : prev));
      setConversations((prev) =>
        prev.map((c) => (c.id === selectedId ? { ...c, labels: res.labels } : c))
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update label.');
    }
  };

  const handleCreateLabel = async (name: string, color: string): Promise<boolean> => {
    setError('');
    try {
      const res = await apiPost<{ label: CrmLabelChip }>('/api/internal/member-comms/labels', {
        name,
        color,
      });
      setAllLabels((prev) => [...prev, res.label].sort((a, b) => a.name.localeCompare(b.name)));
      if (selectedId) {
        await handleToggleLabel(res.label.id);
      }
      return true;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create label.');
      return false;
    }
  };

  const handleSaveCrmNotes = async () => {
    const memberId = detail?.memberCrm?.member?.id ?? detail?.conversation.member_id;
    if (!memberId) return;
    setCrmNotesSaving(true);
    setCrmNotesSavedMsg('');
    setError('');
    try {
      const res = await apiPut<{ notes: string; updatedAt: string; updatedBy: string | null }>(
        `/api/internal/member-comms/members/${memberId}/crm-notes`,
        { notes: crmNotesDraft }
      );
      setDetail((prev) =>
        prev && prev.memberCrm
          ? {
              ...prev,
              memberCrm: {
                ...prev.memberCrm,
                privateNotes: res.notes,
                notesUpdatedAt: res.updatedAt,
                notesUpdatedBy: res.updatedBy,
              },
            }
          : prev
      );
      setCrmNotesSavedMsg('Saved');
      window.setTimeout(() => setCrmNotesSavedMsg(''), 2500);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save member CRM notes.');
    } finally {
      setCrmNotesSaving(false);
    }
  };

  const stageIncomingFiles = (fileList: FileList | File[]) => {
    // Safety guard: never allow file staging while in Internal Note mode to prevent accidental public delivery
    if (replyVisibility === 'internal_note') {
      feedback.notify(
        'Switch to Member Reply mode to attach files. Attachments are always member-visible.',
        'info'
      );
      return;
    }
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

  const submitReplyOrFiles = async () => {
    if (!selectedId) return;
    const trimmed = replyBody.trim();
    const filesToUpload = replyVisibility === 'public' ? [...stagedFiles] : [];
    if (!trimmed && filesToUpload.length === 0) return;

    const draftKey = `staff:${selectedId}`;
    stopTyping();
    setError('');
    isAtBottomRef.current = true;

    if (filesToUpload.length > 0) {
      setBusy(true);
      try {
        for (let i = 0; i < filesToUpload.length; i += 1) {
          const form = new FormData();
          form.append('file', filesToUpload[i].file);
          if (i === 0 && trimmed) {
            form.append('caption', trimmed);
          }
          await apiPost(`/api/internal/member-comms/conversations/${selectedId}/attachments`, form);
        }
        revokeStagedFiles(filesToUpload);
        setStagedFiles([]);
        setReplyBody('');
        clearChatDraft(draftKey);
        await Promise.all([loadDetail(selectedId), loadInbox()]);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Attachment upload failed.');
      } finally {
        setBusy(false);
      }
      return;
    }

    const tempId = `tmp-${Date.now()}`;
    const vis = replyVisibility;
    const activeReplyToId =
      replyTarget && (vis === 'internal_note' || replyTarget.visibility === 'public')
        ? replyTarget.id
        : null;
    setPendingMessages((prev) => [...prev, { tempId, body: trimmed, visibility: vis }]);
    setReplyBody('');
    setReplyTarget(null);
    clearChatDraft(draftKey);
    setBusy(true);
    try {
      await apiPost(`/api/internal/member-comms/conversations/${selectedId}/reply`, {
        body: trimmed,
        visibility: vis,
        replyToMessageId: activeReplyToId,
      });
      await Promise.all([loadDetail(selectedId), loadInbox()]);
      setPendingMessages((prev) => prev.filter((m) => m.tempId !== tempId));
    } catch (err) {
      setPendingMessages((prev) => prev.filter((m) => m.tempId !== tempId));
      setReplyBody(trimmed);
      saveChatDraft(draftKey, trimmed);
      setError(err instanceof ApiError ? err.message : 'Failed to send reply.');
    } finally {
      setBusy(false);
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
    if (!selectedId) return;
    setError('');
    try {
      await apiPost(`/api/internal/member-comms/messages/${messageId}/reactions`, { emoji });
      await loadDetail(selectedId);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update reaction.');
    }
  };

  const toggleBulkSelect = (id: number) => {
    setSelectedBulkIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleBulkAction = async (payload: {
    action: 'assign' | 'status' | 'add_label' | 'remove_label';
    employeeId?: number | null;
    status?: string;
    labelId?: number;
  }) => {
    if (selectedBulkIds.length === 0) return;
    setBulkActionBusy(true);
    setError('');
    try {
      await apiPost('/api/internal/member-comms/bulk-action', {
        conversationIds: selectedBulkIds,
        ...payload,
      });
      setSelectedBulkIds([]);
      setBulkAssignEmpId('');
      setBulkStatus('');
      setBulkLabelId('');
      await Promise.all([loadInbox(), selectedId ? loadDetail(selectedId) : Promise.resolve()]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Bulk action failed.');
    } finally {
      setBulkActionBusy(false);
    }
  };

  const handleSendReply = async (e: React.FormEvent) => {
    e.preventDefault();
    await submitReplyOrFiles();
  };

  const handleUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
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

  const handleAssign = async (empId: string) => {
    if (!selectedId) return;
    setError('');
    try {
      await apiPost(`/api/internal/member-comms/conversations/${selectedId}/assign`, {
        employeeId: empId ? Number(empId) : null,
      });
      await Promise.all([loadDetail(selectedId), loadInbox()]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Assignment failed.');
    }
  };

  const handleStatusChange = async (nextStatus: string, summary?: string) => {
    if (!selectedId) return;
    setError('');
    try {
      await apiPost(`/api/internal/member-comms/conversations/${selectedId}/status`, {
        status: nextStatus,
        resolutionSummary: summary,
      });
      await Promise.all([loadDetail(selectedId), loadInbox()]);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Status update failed.');
    }
  };

  const handleStartConversation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedStartMemberId || !startCategoryId) {
      setError('Select a member and inquiry service.');
      return;
    }
    setStartingConversation(true);
    setError('');
    try {
      const res = await apiPost<{ conversationId: number; conversationCode: string }>(
        '/api/internal/member-comms/conversations/start',
        {
          memberId: selectedStartMemberId,
          categoryId: Number(startCategoryId),
          subject: startSubject.trim() || undefined,
          message: startMessage.trim(),
        }
      );
      setStartConversationOpen(false);
      setStartMemberQuery('');
      setStartMemberResults([]);
      setSelectedStartMemberId(null);
      setStartCategoryId('');
      setStartSubject('');
      setStartMessage('');
      await loadInbox();
      handleSelectConversation(res.conversationId);
      await loadDetail(res.conversationId, true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to start member conversation.');
    } finally {
      setStartingConversation(false);
    }
  };

  const handleExportConversation = async () => {
    if (!selectedId) return;
    setError('');
    try {
      const { blob, filename } = await apiDownloadBlob(
        `/api/internal/member-comms/conversations/${selectedId}/export.pdf`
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

  const openAttachmentPreview = async (attId: number) => {
    try {
      const { blob, filename, mimeType } = await apiDownloadBlob(`/api/internal/member-comms/attachments/${attId}`);
      setPreviewState({ filename, mimeType, url: URL.createObjectURL(blob) });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Preview failed.');
    }
  };

  const canReply = hasPermission('portal.inbox.reply');
  const canManage = hasPermission('portal.inbox.manage');
  const canUseLoanCalculator = hasPermission('loan_calculator.use');
  const conv = detail?.conversation || null;

  const openLoanCalculatorForMember = () => {
    if (!conv) return;
    const memberId = detail?.memberCrm?.member?.id ?? conv.member_id;
    const params = new URLSearchParams();
    if (memberId) params.set('memberId', String(memberId));
    params.set('convId', String(conv.id));
    const target = `/loan-calculator?${params.toString()}`;
    if (onNavigate) onNavigate(target);
    else window.location.href = target;
  };

  const activeLabels = detail?.labels || [];
  const activeLabelIds = useMemo(() => new Set(activeLabels.map((l) => l.id)), [activeLabels]);
  const crmMember = detail?.memberCrm?.member;
  const crmDirty = crmNotesDraft !== (detail?.memberCrm?.privateNotes ?? '');

  const defaultRemittanceChannel = useMemo(() => {
    if (!conv?.intake_data_json) return '';
    try {
      const parsed = JSON.parse(conv.intake_data_json) as Record<string, unknown>;
      return typeof parsed.remittanceOption === 'string' ? parsed.remittanceOption : '';
    } catch {
      return '';
    }
  }, [conv?.intake_data_json]);

  const activeExtraFilterCount =
    (departmentFilterId ? 1 : 0) +
    (categoryId ? 1 : 0) +
    (labelFilterId ? 1 : 0) +
    (!QUICK_VIEWS.some((qv) => qv.key === view) ? 1 : 0);

  const resetAllFilters = () => {
    setView('all');
    setQ('');
    setDepartmentFilterId('');
    setCategoryId('');
    setLabelFilterId('');
  };

  const isInternalNoteMode = replyVisibility === 'internal_note';

  const crmPanelContent = (
    <MemberCrmPanel
      conversation={conv}
      memberCrm={detail?.memberCrm}
      sla={detail?.sla}
      rating={detail?.rating}
      allLabels={allLabels}
      activeLabelIds={activeLabelIds}
      history={detail?.history || []}
      memberOnline={presence.memberOnline}
      memberViewing={presence.memberViewing}
      canReply={canReply}
      canManage={canManage}
      canUseLoanCalculator={canUseLoanCalculator}
      crmNotesDraft={crmNotesDraft}
      crmNotesSaving={crmNotesSaving}
      crmNotesSavedMsg={crmNotesSavedMsg}
      crmDirty={crmDirty}
      onChangeCrmNotes={setCrmNotesDraft}
      onSaveCrmNotes={() => void handleSaveCrmNotes()}
      onToggleLabel={(labelId) => void handleToggleLabel(labelId)}
      onCreateLabel={handleCreateLabel}
      onSelectConversation={(id) => handleSelectConversation(id)}
      onOpenLoanCalculator={openLoanCalculatorForMember}
      onOpenSingleRemittance={() => setSingleRemitOpen(true)}
      onClose={() => setShowCrmPanel(false)}
    />
  );

  return (
    <div className="flex-1 min-h-0 flex flex-col overflow-hidden bg-link-surface">
      {error && (
        <div className="shrink-0 px-4 py-2 border-b border-link-border bg-link-surface">
          <ErrorBanner message={error} onRetry={loadInbox} />
        </div>
      )}

      {/* Bulk Inbox Action Bar (Visible when multi-selecting) */}
      {canManage && selectedBulkIds.length > 0 && (
        <div className="shrink-0 bg-link-tint border-b border-link-tint-border px-4 py-2 flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-link-text-strong tabular-nums">
            {selectedBulkIds.length} selected
          </span>

          <div className="flex items-center gap-1.5">
            <StaffPicker
              compact
              value={bulkAssignEmpId}
              onChange={(staff) => setBulkAssignEmpId(staff ? String(staff.id) : '')}
              placeholder="Assign staff..."
              emptyOptionLabel=""
              className="w-44"
            />
            <button
              type="button"
              disabled={bulkActionBusy || !bulkAssignEmpId}
              onClick={() =>
                void handleBulkAction({
                  action: 'assign',
                  employeeId: Number(bulkAssignEmpId),
                })
              }
              className="px-2.5 py-1.5 rounded-lg bg-link-accent-bg text-white font-semibold disabled:opacity-45"
            >
              Assign
            </button>
            <button
              type="button"
              disabled={bulkActionBusy}
              onClick={() =>
                void handleBulkAction({
                  action: 'assign',
                  employeeId: null,
                })
              }
              className="px-2.5 py-1.5 rounded-lg border border-link-tint-border bg-link-surface text-link-text hover:bg-link-surface-hover font-medium disabled:opacity-45"
            >
              Unassign
            </button>
          </div>

          <div className="flex items-center gap-1">
            <select
              value={bulkStatus}
              onChange={(e) => setBulkStatus(e.target.value)}
              className="rounded-lg border border-link-tint-border bg-link-surface px-2 py-1.5 text-xs"
            >
              <option value="">Set status...</option>
              {[
                'assigned',
                'in_progress',
                'waiting_for_member',
                'waiting_for_department',
                'resolved',
                'closed',
              ].map((st) => (
                <option key={st} value={st}>
                  {humanizeStaffStatus(st)}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={bulkActionBusy || !bulkStatus}
              onClick={() => void handleBulkAction({ action: 'status', status: bulkStatus })}
              className="px-2.5 py-1.5 rounded-lg bg-link-accent-bg text-white font-semibold disabled:opacity-45"
            >
              Apply
            </button>
          </div>

          {allLabels.length > 0 && (
            <div className="flex items-center gap-1">
              <select
                value={bulkLabelId}
                onChange={(e) => setBulkLabelId(e.target.value)}
                className="rounded-lg border border-link-tint-border bg-link-surface px-2 py-1.5 text-xs"
              >
                <option value="">Tag label...</option>
                {allLabels.map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                disabled={bulkActionBusy || !bulkLabelId}
                onClick={() =>
                  void handleBulkAction({ action: 'add_label', labelId: Number(bulkLabelId) })
                }
                className="px-2.5 py-1.5 rounded-lg bg-link-accent-bg text-white font-semibold disabled:opacity-45"
              >
                Add Tag
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => {
              setSelectedBulkIds([]);
              setBulkMode(false);
            }}
            className="ml-auto text-link-text hover:text-link-text-strong font-medium underline"
          >
            Done
          </button>
        </div>
      )}

      {/* Full-Bleed Three-Pane Cooperative Service Workspace */}
      {/* Mobile (<md): 2-screen model | Tablet (md..xl): 2-panel + CRM drawer | Desktop (xl+): ~26% / 48% / 26% */}
      <div className="flex-1 min-h-0 flex bg-link-surface overflow-hidden">
        {/* ==================== LEFT PANEL / MOBILE SCREEN 1: TRIAGE INBOX (~26%) ==================== */}
        <section
          aria-label="Member Conversations Inbox"
          className={`${
            selectedId ? 'hidden md:flex' : 'flex'
          } w-full md:w-[300px] xl:w-[26%] xl:min-w-[300px] xl:max-w-[360px] shrink-0 flex-col h-full min-h-0 bg-link-surface md:border-r md:border-link-border overflow-hidden`}
        >
          {/* Inbox Top Header & Triage Controls */}
          <div className="shrink-0 px-3.5 pt-3 pb-0 space-y-2.5 border-b border-link-border bg-link-surface">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-baseline gap-2 min-w-0">
                <h1 className="font-display text-[15px] font-semibold tracking-tight text-link-text-strong whitespace-nowrap shrink-0">
                  Inbox
                </h1>
                {(counts.unread ?? 0) > 0 && (
                  <button
                    type="button"
                    onClick={() => setView(view === 'unread' ? 'all' : 'unread')}
                    title={view === 'unread' ? 'Show all conversations' : 'Filter to unread conversations'}
                    className={`font-mono text-[11px] font-semibold tabular-nums whitespace-nowrap shrink-0 transition-colors ${
                      view === 'unread'
                        ? 'text-link-text-strong underline decoration-[#2E7D32]'
                        : 'text-link-deep hover:underline'
                    }`}
                  >
                    {counts.unread} unread
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                {canManage && (
                  <button
                    type="button"
                    onClick={() => setStartConversationOpen(true)}
                    className="inline-flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-md border border-link-deep bg-link-accent-bg text-white hover:bg-link-accent-hover text-[12px] font-semibold transition-colors whitespace-nowrap"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span className="hidden 2xl:inline">New Member Chat</span>
                  </button>
                )}
                {canManage && (
                  <button
                    type="button"
                    onClick={() => setAppointmentsOpen(true)}
                    className="inline-flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-md border border-link-border-strong bg-link-surface text-link-text-strong hover:bg-link-surface-hover text-[12px] font-medium transition-colors whitespace-nowrap"
                  >
                    Appointments
                  </button>
                )}
                {canReply && (
                  <button
                    type="button"
                    onClick={() => setBulkRemitOpen(true)}
                    title="Bulk Remittance Upload"
                    aria-label="Bulk Remittance Upload"
                    className="inline-flex items-center justify-center gap-1.5 h-8 px-2 2xl:px-2.5 rounded-md border border-link-border-strong bg-link-surface text-link-text-strong hover:bg-link-surface-hover hover:border-link-border-strong text-[12px] font-medium transition-colors whitespace-nowrap"
                  >
                    <FileSpreadsheet className="w-3.5 h-3.5 text-link-deep shrink-0" />
                    <span className="hidden 2xl:inline">Remittance</span>
                  </button>
                )}
                {canManage && conversations.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setBulkMode((v) => {
                        if (v) setSelectedBulkIds([]);
                        return !v;
                      });
                    }}
                    title={bulkMode ? 'Exit multi-select' : 'Select multiple conversations'}
                    aria-label={bulkMode ? 'Exit multi-select' : 'Select multiple conversations'}
                    className={`inline-flex items-center justify-center h-8 w-8 rounded-md border transition-colors ${
                      bulkMode
                        ? 'bg-link-tint border-link-deep text-link-deep'
                        : 'bg-link-surface border-link-border-strong text-link-text-muted hover:bg-link-surface-hover hover:text-link-text-strong'
                    }`}
                  >
                    <CheckSquare className="w-3.5 h-3.5" />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setFiltersOpen((v) => !v)}
                  aria-expanded={filtersOpen}
                  title="Filter by queue, department, category, or label"
                  aria-label="More inbox filters"
                  className={`relative inline-flex items-center justify-center h-8 w-8 rounded-md border transition-colors ${
                    filtersOpen || activeExtraFilterCount > 0
                      ? 'bg-link-tint border-link-deep text-link-deep'
                      : 'bg-link-surface border-link-border-strong text-link-text-muted hover:bg-link-surface-hover hover:text-link-text-strong'
                  }`}
                >
                  <SlidersHorizontal className="w-3.5 h-3.5" />
                  {activeExtraFilterCount > 0 && (
                    <span className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-link-accent-bg text-white text-[10px] font-mono font-bold flex items-center justify-center tabular-nums">
                      {activeExtraFilterCount}
                    </span>
                  )}
                </button>
              </div>
            </div>

            {/* Institutional Search Input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-link-text-muted absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search member, subject, or CONV code..."
                aria-label="Search conversations"
                className="w-full h-8 pl-8 pr-7 rounded-md bg-link-surface border border-link-border-strong text-[12.5px] text-link-text-strong placeholder:text-link-text-muted hover:border-link-border-strong focus:outline-none focus:border-link-deep focus:ring-2 focus:ring-link-deep/15 transition-colors"
              />
              {q && (
                <button
                  type="button"
                  onClick={() => setQ('')}
                  aria-label="Clear search"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-link-text-muted hover:text-link-text-strong"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

            {/* Hairline-Underlined Triage Filter Tabs */}
            <div role="tablist" aria-label="Quick triage queues" className="flex items-center gap-0.5 -mx-1">
              {QUICK_VIEWS.map((tab) => {
                const active = view === tab.key;
                const cnt = counts[tab.countKey] ?? 0;
                const isSlaRisk = tab.key === 'sla_risk' && cnt > 0;
                return (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setView(tab.key)}
                    className={`flex-1 py-2 px-1.5 text-[12px] border-b-2 transition-colors flex items-center justify-center gap-1 whitespace-nowrap ${
                      active
                        ? 'border-link-deep text-link-text-strong font-semibold'
                        : 'border-transparent text-link-text-muted font-medium hover:text-link-text-strong hover:border-link-border-strong'
                    }`}
                  >
                    <span>{tab.label}</span>
                    {cnt > 0 && (
                      <span
                        className={`font-mono text-[11px] tabular-nums ${
                          isSlaRisk
                            ? 'text-link-danger font-semibold'
                            : active
                              ? 'text-link-deep font-semibold'
                              : 'text-link-text-muted'
                        }`}
                      >
                        {cnt}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Expandable Advanced Filters (All Inbox Views, Department, Category, Label) */}
            {filtersOpen && (
              <div className="qp-dropdown-enter rounded-xl bg-link-surface-alt border border-link-border p-3 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-link-text-strong inline-flex items-center gap-1.5">
                    <Filter className="w-3.5 h-3.5 text-link-deep" />
                    Filter Inbox
                  </span>
                  {(view !== 'all' || departmentFilterId || categoryId || labelFilterId || q) && (
                    <button
                      type="button"
                      onClick={resetAllFilters}
                      className="text-[11px] font-semibold text-link-deep hover:underline"
                    >
                      Reset all
                    </button>
                  )}
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-link-text-muted mb-1">Inbox Queue</label>
                  <select
                    value={view}
                    onChange={(e) => setView(e.target.value)}
                    aria-label="Filter by inbox view"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-link-border-strong bg-link-surface text-xs text-link-text-strong focus:outline-none focus:border-link-deep"
                  >
                    {INBOX_VIEWS.map((v) => (
                      <option key={v.key} value={v.key}>
                        {v.label} ({counts[v.countKey] ?? 0})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 gap-2">
                  <div>
                    <label className="block text-[11px] font-medium text-link-text-muted mb-1">Department</label>
                    <select
                      value={departmentFilterId}
                      onChange={(e) => setDepartmentFilterId(e.target.value)}
                      aria-label="Filter by department"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-link-border-strong bg-link-surface text-xs text-link-text-strong focus:outline-none focus:border-link-deep"
                    >
                      <option value="">All Departments</option>
                      {departments.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name} ({d.code})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-link-text-muted mb-1">Category</label>
                    <select
                      value={categoryId}
                      onChange={(e) => setCategoryId(e.target.value)}
                      aria-label="Filter by category"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-link-border-strong bg-link-surface text-xs text-link-text-strong focus:outline-none focus:border-link-deep"
                    >
                      <option value="">All Categories</option>
                      {categories.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-link-text-muted mb-1">Internal Label</label>
                    <select
                      value={labelFilterId}
                      onChange={(e) => setLabelFilterId(e.target.value)}
                      aria-label="Filter by internal label"
                      className="w-full px-2.5 py-1.5 rounded-lg border border-link-border-strong bg-link-surface text-xs text-link-text-strong focus:outline-none focus:border-link-deep"
                    >
                      <option value="">All Internal Labels</option>
                      {allLabels.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {!isHistoricalView && (
                  <div className="pt-1.5 border-t border-link-border-subtle flex items-center justify-between">
                    <span className="text-[11px] text-link-text-muted">Thread grouping</span>
                    <button
                      type="button"
                      onClick={() => setGroupByThread((v) => !v)}
                      className="text-[11px] font-semibold text-link-deep hover:underline"
                    >
                      {groupByThread ? 'Grouped by member · Show all' : 'All tickets · Group threads'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Active Non-Quick Filter Indicator */}
            {!filtersOpen && activeExtraFilterCount > 0 && (
              <div className="flex items-center justify-between gap-2 text-[11px] text-link-deep bg-link-tint px-2.5 py-1 rounded-lg">
                <span className="truncate font-medium">
                  {INBOX_VIEWS.find((v) => v.key === view)?.label}
                  {departmentFilterId
                    ? ` · ${departments.find((d) => String(d.id) === departmentFilterId)?.code || 'Dept'}`
                    : ''}
                  {categoryId ? ` · ${categories.find((c) => String(c.id) === categoryId)?.name || 'Category'}` : ''}
                  {labelFilterId ? ` · ${allLabels.find((l) => String(l.id) === labelFilterId)?.name || 'Label'}` : ''}
                </span>
                <button
                  type="button"
                  onClick={resetAllFilters}
                  className="font-semibold hover:underline shrink-0"
                >
                  Clear
                </button>
              </div>
            )}

            {bulkMode && canManage && conversations.length > 0 && (
              <div className="flex items-center justify-between text-[11px] pt-0.5">
                <span className="text-link-text-muted tabular-nums">
                  {selectedBulkIds.length} of {conversations.length} selected
                </span>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedBulkIds((prev) =>
                      prev.length === conversations.length ? [] : conversations.map((c) => c.id)
                    )
                  }
                  className="font-semibold text-link-deep hover:underline"
                >
                  {selectedBulkIds.length === conversations.length ? 'Clear All' : 'Select All'}
                </button>
              </div>
            )}
          </div>

          {/* Scrollable Hairline-Divided Conversation Queue */}
          <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-link-border">
            {loadingList ? (
              <div className="p-3">
                <LoadingRows rows={6} />
              </div>
            ) : conversations.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  title="Inbox is clear"
                  description="No member conversations match your current search or filter."
                  action={
                    activeExtraFilterCount > 0 || q || view !== 'all' ? (
                      <button type="button" onClick={resetAllFilters} className={secondaryBtnClass}>
                        Show All Conversations
                      </button>
                    ) : undefined
                  }
                />
              </div>
            ) : (
              conversations.map((c) => {
                const selected =
                  c.id === selectedId ||
                  (selectedId !== null && Boolean(c.grouped_conversation_ids?.includes(selectedId)));
                const unread = c.unread_by_staff_count > 0;
                const bulkChecked = selectedBulkIds.includes(c.id);
                const avatarTone = getAvatarTone(c.member_name);
                const isLastNote = c.last_message_visibility === 'internal_note';
                const isBreached = c.sla?.state === 'breached' || c.priority === 'urgent';
                const isAtRisk = c.sla?.state === 'at_risk' || c.priority === 'high';
                const previewPrefix = isLastNote
                  ? 'Internal note: '
                  : c.last_message_sender_type === 'staff'
                    ? 'Staff: '
                    : '';

                return (
                  <div
                    key={c.id}
                    onClick={() => handleSelectConversation(c.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        handleSelectConversation(c.id);
                      }
                    }}
                    className={`group relative w-full text-left px-3.5 py-2.5 transition-colors cursor-pointer flex items-start gap-2.5 ${
                      selected
                        ? 'bg-link-tint'
                        : unread
                          ? 'bg-[#FAFCFA] hover:bg-link-surface-hover'
                          : 'bg-link-surface hover:bg-link-surface-hover'
                    }`}
                  >
                    {(selected || isBreached || isAtRisk) && (
                      <span
                        aria-hidden="true"
                        className={`absolute left-0 top-0 bottom-0 w-[2.5px] ${
                          isBreached
                            ? 'bg-[#B91C1C]'
                            : isAtRisk
                              ? 'bg-[#A16207]'
                              : 'bg-link-accent-bg'
                        }`}
                      />
                    )}

                    {bulkMode && canManage && (
                      <input
                        type="checkbox"
                        checked={bulkChecked}
                        onChange={() => toggleBulkSelect(c.id)}
                        onClick={(e) => e.stopPropagation()}
                        aria-label={`Select ${c.conversation_code}`}
                        className="mt-2 rounded border-link-border-strong text-link-deep focus:ring-link-deep shrink-0"
                      />
                    )}

                    {/* Compact Institutional Member Initials */}
                    <div className="relative shrink-0 mt-0.5">
                      <div
                        className={`w-8 h-8 rounded-md font-display font-semibold text-[11px] flex items-center justify-center ${avatarTone}`}
                      >
                        {getAvatarInitials(c.member_name)}
                      </div>
                    </div>

                    {/* Scannable Triage Row Content */}
                    <div className="min-w-0 flex-1">
                      {/* Line 1: Member name + relative timestamp */}
                      <div className="flex items-baseline justify-between gap-2">
                        <p
                          className={`text-[13px] leading-snug truncate ${
                            unread ? 'font-bold text-link-text-strong' : 'font-semibold text-link-text-strong'
                          }`}
                        >
                          {c.member_name}
                        </p>
                        <span
                          className={`text-[11px] font-mono shrink-0 tabular-nums ${
                            unread ? 'font-semibold text-link-deep' : 'text-link-text-muted'
                          }`}
                        >
                          {formatRelativeTime(c.last_activity_at)}
                        </span>
                      </div>

                      {/* Line 2: Last message preview + unread numeric indicator */}
                      <div className="flex items-center justify-between gap-2 mt-0.5">
                        <p
                          className={`text-[12px] leading-snug truncate ${
                            isLastNote
                              ? 'text-link-warning italic'
                              : unread
                                ? 'font-medium text-link-text-strong'
                                : 'text-link-text-muted'
                          }`}
                        >
                          {isLastNote && <Lock className="w-3 h-3 inline mr-1 -mt-0.5" />}
                          {previewPrefix}
                          {c.last_message_preview || c.subject}
                        </p>
                        {unread && (
                          <span className="shrink-0 min-w-[18px] h-[18px] px-1 rounded bg-link-accent-bg text-white text-[10.5px] font-mono font-semibold inline-flex items-center justify-center tabular-nums">
                            {c.unread_by_staff_count}
                          </span>
                        )}
                      </div>

                      {/* Line 3: Quiet unboxed metadata with typographic separators */}
                      <div className="flex items-center flex-wrap gap-x-1.5 gap-y-0.5 mt-1 text-[11.5px] text-link-text-muted">
                        <span className="font-mono text-[11px] font-semibold text-link-deep">
                          {c.department_code}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate max-w-[110px]">
                          {c.assigned_employee_name ? c.assigned_employee_name.split(' ')[0] : 'Unassigned'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span className="truncate">{humanizeStaffStatus(c.status)}</span>
                        {(c.priority === 'urgent' || c.priority === 'high') && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span
                              className={`font-semibold ${
                                c.priority === 'urgent' ? 'text-link-danger' : 'text-link-warning'
                              }`}
                            >
                              {c.priority === 'urgent' ? 'Urgent' : 'High'}
                            </span>
                          </>
                        )}
                        {effectiveGroupByThread && (c.thread_count ?? 1) > 1 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="font-mono text-[11px] tabular-nums text-link-text-muted">
                              {c.thread_count} threads
                            </span>
                          </>
                        )}
                      </div>

                      {/* Compact SLA / CSAT / Internal Labels row when present */}
                      {((c.sla && (c.sla.state === 'breached' || c.sla.state === 'at_risk')) ||
                        c.csat_rating ||
                        (c.labels && c.labels.length > 0)) && (
                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                          {c.sla && (c.sla.state === 'breached' || c.sla.state === 'at_risk') && (
                            <SlaBadge sla={c.sla} compact />
                          )}
                          {c.csat_rating ? (
                            <span className="inline-flex items-center gap-0.5 text-[11px] font-mono font-semibold text-link-warning tabular-nums">
                              <Star className="w-3 h-3 fill-[#F59E0B] text-link-warning" />
                              {c.csat_rating}
                            </span>
                          ) : null}
                          {c.labels &&
                            c.labels.slice(0, 3).map((lbl) => (
                              <span
                                key={lbl.id}
                                className="inline-flex items-center gap-1 text-[11px] text-link-text"
                              >
                                <span
                                  className="w-1.5 h-1.5 rounded-full shrink-0"
                                  style={{ backgroundColor: lbl.color }}
                                />
                                <span className="truncate max-w-[78px]">{lbl.name}</span>
                              </span>
                            ))}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </section>

        {/* ==================== CENTER PANEL / MOBILE SCREEN 2: ACTIVE CHAT ==================== */}
        <section
          aria-label="Active Conversation"
          className={`${
            selectedId ? 'flex' : 'hidden md:flex'
          } flex-1 min-w-0 flex-col h-full min-h-0 bg-link-surface overflow-hidden`}
        >
          {!selectedId ? (
            /* Clean Inbox-First Empty State on Desktop / Tablet before selecting a chat */
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center bg-[#FAFBFA]">
              <div className="w-16 h-16 rounded-2xl bg-link-tint text-link-deep flex items-center justify-center mb-4">
                <MessageSquare className="w-8 h-8" />
              </div>
              <h2 className="font-display text-lg font-bold text-link-text-strong">
                QPSTEMPC Member Communications
              </h2>
              <p className="text-sm text-link-text-muted max-w-md mt-1.5 leading-relaxed">
                Select a conversation from the inbox on the left to read messages, send member replies, add private internal notes, or dispatch remittances.
              </p>
              <div className="mt-5 flex flex-wrap items-center justify-center gap-4 text-xs text-link-text-muted tabular-nums">
                <span>
                  <strong className="text-link-text-strong">{counts.total ?? conversations.length}</strong> conversations
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong className="text-link-deep">{counts.unread ?? 0}</strong> unread
                </span>
                <span aria-hidden="true">·</span>
                <span>
                  <strong className="text-link-text-strong">{counts.unassigned ?? 0}</strong> unassigned
                </span>
              </div>
            </div>
          ) : loadingDetail && !conv ? (
            <div className="flex-1 p-6">
              <LoadingRows rows={6} />
            </div>
          ) : !conv || !detail ? (
            <div className="flex-1 flex items-center justify-center p-6">
              <EmptyState
                title="Conversation unavailable"
                description="This conversation could not be loaded or you may not have access."
                action={
                  <button
                    type="button"
                    onClick={() => handleSelectConversation(null)}
                    className={secondaryBtnClass}
                  >
                    Back to Inbox
                  </button>
                }
              />
            </div>
          ) : (
            <>
              {/* Pinned Institutional Thread Header */}
              <header className="shrink-0 min-h-[54px] px-3.5 sm:px-4 py-2 border-b border-link-border bg-link-surface flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5 min-w-0">
                  {/* Back Button on Mobile (Screen 2 -> Screen 1) */}
                  <button
                    type="button"
                    onClick={() => handleSelectConversation(null)}
                    aria-label="Back to inbox"
                    className="md:hidden inline-flex items-center justify-center min-h-[38px] min-w-[38px] -ml-1 rounded-md text-link-text-strong hover:bg-link-surface-hover transition-colors shrink-0"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>

                  {/* Member Initials + Live Presence + Thread Identity */}
                  <button
                    type="button"
                    onClick={() => setShowCrmPanel((v) => !v)}
                    className="flex items-center gap-2.5 min-w-0 text-left group"
                    title="Toggle Member Context Inspector"
                  >
                    <div className="relative shrink-0">
                      <div
                        className={`w-8 h-8 rounded-md font-display font-semibold text-[11px] flex items-center justify-center ${getAvatarTone(
                          conv.member_name
                        )}`}
                      >
                        {getAvatarInitials(conv.member_name)}
                      </div>
                      {presence.memberOnline && (
                        <span
                          aria-label="Member online"
                          className="absolute -bottom-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-link-green ring-2 ring-link-surface"
                        />
                      )}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 min-w-0">
                        <h2 className="text-[13.5px] font-semibold text-link-text-strong group-hover:text-link-deep transition-colors truncate">
                          {conv.member_name}
                        </h2>
                        <span className="hidden sm:inline font-mono text-[11.5px] font-semibold text-link-deep shrink-0">
                          {conv.conversation_code}
                        </span>
                      </div>
                      <p className="text-[12px] text-link-text-muted truncate">
                        {conv.subject} · {conv.department_name}
                      </p>
                    </div>
                  </button>
                </div>

                {/* Contextual Action Controls */}
                <div className="flex items-center gap-1.5 shrink-0">
                  {canUseLoanCalculator && (
                    <button
                      type="button"
                      onClick={openLoanCalculatorForMember}
                      title="Open Loan Calculator for this member"
                      className="hidden sm:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md border border-link-tint-border bg-link-tint text-[12px] font-medium text-link-deep hover:bg-[#E4F0DF] transition-colors whitespace-nowrap"
                    >
                      <Calculator className="w-3.5 h-3.5" />
                      <span className="hidden 2xl:inline">Assess Loan</span>
                    </button>
                  )}
                  {canReply && (
                    <button
                      type="button"
                      onClick={() => setSingleRemitOpen(true)}
                      title="Send verified Remittance Released confirmation"
                      className="hidden sm:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-md border border-link-border-strong bg-link-surface text-[12px] font-medium text-link-text-strong hover:bg-link-surface-hover hover:border-link-border-strong transition-colors whitespace-nowrap"
                    >
                      <Banknote className="w-3.5 h-3.5 text-link-deep" />
                      <span className="hidden 2xl:inline">Remittance</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setSearchOpen((v) => !v);
                      if (searchOpen) setThreadSearch('');
                    }}
                    title="Search messages in thread"
                    aria-label="Search messages in thread"
                    className={`inline-flex items-center justify-center h-8 w-8 rounded-md border transition-colors ${
                      searchOpen
                        ? 'bg-link-tint border-link-deep text-link-deep'
                        : 'bg-link-surface border-link-border-strong text-link-text hover:bg-link-surface-hover'
                    }`}
                  >
                    <Search className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowGovernanceBar((v) => !v)}
                    title="Assignment & workflow controls"
                    aria-label="Toggle assignment and workflow controls"
                    aria-expanded={showGovernanceBar}
                    className={`sm:hidden inline-flex items-center justify-center h-8 w-8 rounded-md border transition-colors ${
                      showGovernanceBar
                        ? 'bg-link-tint border-link-deep text-link-deep'
                        : 'bg-link-surface border-link-border-strong text-link-text hover:bg-link-surface-hover'
                    }`}
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowCrmPanel((v) => !v)}
                    aria-expanded={showCrmPanel}
                    title={showCrmPanel ? 'Hide Member Inspector' : 'Show Member Inspector'}
                    aria-label={showCrmPanel ? 'Hide Member Inspector' : 'Show Member Inspector'}
                    className={`inline-flex items-center justify-center gap-1.5 h-8 px-2.5 rounded-md border text-[12px] font-medium transition-colors whitespace-nowrap ${
                      showCrmPanel
                        ? 'bg-link-tint border-link-deep text-link-deep font-semibold'
                        : 'bg-link-surface border-link-border-strong text-link-text hover:bg-link-surface-hover'
                    }`}
                  >
                    {showCrmPanel ? (
                      <PanelRightClose className="w-3.5 h-3.5" />
                    ) : (
                      <PanelRight className="w-3.5 h-3.5" />
                    )}
                    <span className="hidden lg:inline">Inspector</span>
                  </button>
                </div>
              </header>

              {/* Docked Non-Shifting Governance Bar (Always docked on sm+; expandable on mobile) */}
              <div
                className={`${
                  showGovernanceBar ? 'flex' : 'hidden sm:flex'
                } shrink-0 flex-wrap items-center gap-2 px-3.5 sm:px-4 py-2 bg-link-surface-alt border-b border-link-border text-[12px]`}
              >
                <div className="w-full sm:w-44 min-w-0">
                  <StaffPicker
                    compact
                    disabled={!canManage}
                    value={conv.assigned_employee_id || ''}
                    selectedLabel={conv.assigned_employee_name || ''}
                    onChange={(staff) => handleAssign(staff ? String(staff.id) : '')}
                    placeholder="Assign staff..."
                    emptyOptionLabel="Unassigned"
                  />
                </div>

                <select
                  disabled={!canManage}
                  aria-label="Conversation status"
                  value={conv.status}
                  onChange={(e) => {
                    if (e.target.value === 'resolved') {
                      setResolveOpen(true);
                    } else {
                      void handleStatusChange(e.target.value);
                    }
                  }}
                  className="h-8 px-2.5 text-[12px] font-medium bg-link-surface border border-link-border-strong rounded-md text-link-text-strong focus:outline-none focus:border-link-deep disabled:bg-link-canvas"
                >
                  {[
                    'new',
                    'pending_assignment',
                    'assigned',
                    'in_progress',
                    'waiting_for_member',
                    'waiting_for_department',
                    'resolved',
                    'closed',
                    'reopened',
                  ].map((st) => (
                    <option key={st} value={st}>
                      {humanizeStaffStatus(st)}
                    </option>
                  ))}
                </select>

                {canManage && (
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <button
                      type="button"
                      onClick={() => void handleExportConversation()}
                      className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md bg-link-surface text-link-text border border-link-border-strong hover:bg-link-surface-hover hover:text-link-text-strong font-medium transition-colors whitespace-nowrap"
                    >
                      <FileText className="w-3.5 h-3.5" />
                      <span>Export PDF</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setReferOpen(true)}
                      className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md bg-link-surface text-link-text border border-link-border-strong hover:bg-link-surface-hover hover:text-link-text-strong font-medium transition-colors whitespace-nowrap"
                    >
                      <ArrowRightLeft className="w-3.5 h-3.5" />
                      <span>Refer</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEscalateOpen(true)}
                      className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md bg-link-surface text-link-text border border-link-border-strong hover:bg-link-surface-hover hover:text-link-text-strong font-medium transition-colors whitespace-nowrap"
                    >
                      <ShieldAlert className="w-3.5 h-3.5 text-link-warning" />
                      <span>Escalate</span>
                    </button>
                    {!['resolved', 'closed'].includes(conv.status) && (
                      <button
                        type="button"
                        onClick={() => setResolveOpen(true)}
                        className="inline-flex items-center gap-1 h-8 px-2.5 rounded-md bg-link-accent-bg text-white hover:bg-link-accent-hover font-medium transition-colors whitespace-nowrap"
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>Resolve</span>
                      </button>
                    )}
                  </div>
                )}

                {detail.sla && (
                  <div className="ml-auto hidden lg:block">
                    <SlaBadge sla={detail.sla} compact />
                  </div>
                )}
              </div>

              {/* Contextual Banners (Staff Collision, Continuous Dept History, Thread Search) */}
              {(presence.staffViewers.length > 0 ||
                presence.staffTyping.length > 0 ||
                (detail.departmentTimeline && detail.departmentTimeline.conversationCount > 1) ||
                searchOpen) && (
                <div className="shrink-0 px-3 sm:px-4 pt-2 space-y-1.5 bg-link-surface-alt">
                  {(presence.staffViewers.length > 0 || presence.staffTyping.length > 0) && (
                    <div className="px-3 py-1.5 rounded-lg bg-link-info-bg border border-link-info-border text-xs text-link-info flex flex-wrap items-center gap-2">
                      <Users className="w-3.5 h-3.5 shrink-0" />
                      <span>
                        {presence.staffTyping.length > 0
                          ? presence.staffTyping
                              .map((s) =>
                                s.isInternalNote
                                  ? `${s.name} is writing an internal note...`
                                  : `${s.name} is typing a reply...`
                              )
                              .join(' · ')
                          : `${presence.staffViewers.map((s) => s.name).join(', ')} ${
                              presence.staffViewers.length === 1 ? 'is' : 'are'
                            } viewing this conversation`}
                      </span>
                    </div>
                  )}

                  {detail.departmentTimeline && detail.departmentTimeline.conversationCount > 1 && (
                    <div className="px-3 py-1.5 rounded-lg bg-link-surface border border-link-tint-border flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs text-link-text">
                        <strong className="text-link-deep">{detail.departmentTimeline.departmentName}</strong> ·{' '}
                        {detail.departmentTimeline.conversationCount} linked conversations
                      </span>
                      <div className="inline-flex rounded-lg bg-[#F3F5F3] p-0.5 text-[11px]">
                        <button
                          type="button"
                          onClick={() => setContinuousView(true)}
                          className={`px-2 py-0.5 rounded-md font-semibold transition-colors ${
                            continuousView ? 'bg-link-surface text-link-deep shadow-xs' : 'text-link-text-muted'
                          }`}
                        >
                          Continuous
                        </button>
                        <button
                          type="button"
                          onClick={() => setContinuousView(false)}
                          className={`px-2 py-0.5 rounded-md font-semibold transition-colors ${
                            !continuousView ? 'bg-link-surface text-link-deep shadow-xs' : 'text-link-text-muted'
                          }`}
                        >
                          Current Only
                        </button>
                      </div>
                    </div>
                  )}

                  {searchOpen && (
                    <div className="rounded-lg overflow-hidden border border-link-tint-border">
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
                    </div>
                  )}
                </div>
              )}

              {/* Chronological Message Stream (Internally Scrollable + Drag & Drop Zone) */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  if (canReply && !isInternalNoteMode) setDragActive(true);
                }}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) {
                    setDragActive(false);
                  }
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragActive(false);
                  if (canReply && e.dataTransfer?.files?.length) {
                    stageIncomingFiles(e.dataTransfer.files);
                  }
                }}
                className="relative flex-1 min-h-0 flex flex-col bg-link-surface-alt"
              >
                {dragActive && (
                  <div className="absolute inset-3 z-20 bg-link-tint/95 border-2 border-dashed border-link-deep rounded-2xl flex flex-col items-center justify-center gap-2 pointer-events-none">
                    <Upload className="w-7 h-7 text-link-deep" />
                    <p className="text-sm font-semibold text-link-text-strong">Drop photos or PDFs to attach</p>
                    <p className="text-xs text-link-deep">Files will be staged as a member-visible reply</p>
                  </div>
                )}

                <div
                  ref={scrollContainerRef}
                  onScroll={handleMessageScroll}
                  className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-5 py-4 space-y-4"
                >
                  {displayedThreads.map((thread) => {
                    const isActiveThread = thread.conversation.id === conv.id;
                    const showDivider =
                      continuousView &&
                      detail.departmentTimeline &&
                      detail.departmentTimeline.conversationCount > 1;
                    const unlinkedThreadAttachments = thread.attachments.filter((a) => !a.message_id);
                    let lastRenderedDayKey = '';

                    return (
                      <div key={thread.conversation.id} className="space-y-3">
                        {showDivider && (
                          <div className="sticky top-0 z-10 flex items-center justify-center py-1">
                            <button
                              type="button"
                              onClick={() => handleSelectConversation(thread.conversation.id)}
                              className={`inline-flex flex-wrap items-center gap-2 px-3 py-1 rounded-full border text-[11px] shadow-xs transition-colors ${
                                isActiveThread
                                  ? 'bg-link-tint border-link-deep text-link-text-strong'
                                  : 'bg-link-surface border-link-border-strong text-link-text hover:border-link-deep'
                              }`}
                            >
                              <span className="font-mono font-semibold text-link-deep">
                                {thread.conversation.conversation_code}
                              </span>
                              <span className="font-medium truncate max-w-[180px]">
                                {thread.conversation.subject}
                              </span>
                              <StatusIndicator status={thread.conversation.status} />
                            </button>
                          </div>
                        )}

                        {thread.messages.map((m) => {
                          const dayKey = getDayKey(m.created_at);
                          const showDaySeparator = dayKey && dayKey !== lastRenderedDayKey;
                          if (dayKey) lastRenderedDayKey = dayKey;

                          const isNote = m.visibility === 'internal_note';
                          const isMember = m.sender_type === 'member';
                          const isSystem = m.sender_type === 'system';
                          const isSearchActive = activeMatchedMsgId === m.id;
                          const linkedAttachments = thread.attachments.filter((a) => a.message_id === m.id);
                          const memberReadDate = parseIsoUtc(thread.conversation.last_member_read_at);
                          const msgDate = parseIsoUtc(m.created_at);
                          const readByMember = Boolean(
                            !isMember &&
                              !isNote &&
                              !isSystem &&
                              memberReadDate &&
                              msgDate &&
                              memberReadDate.getTime() >= msgDate.getTime()
                          );

                          const registerRef = (el: HTMLDivElement | null) => {
                            if (el) messageRefs.current.set(m.id, el);
                            else messageRefs.current.delete(m.id);
                          };

                          return (
                            <React.Fragment key={m.id}>
                              {showDaySeparator && (
                                <div className="flex items-center gap-3 py-2">
                                  <span className="h-px flex-1 bg-link-border" aria-hidden="true" />
                                  <span className="text-[11px] font-medium text-link-text-muted tabular-nums whitespace-nowrap">
                                    {formatDayDivider(m.created_at)}
                                  </span>
                                  <span className="h-px flex-1 bg-link-border" aria-hidden="true" />
                                </div>
                              )}

                              {isNote ? (
                                /* STRICTLY SEGREGATED INTERNAL STAFF NOTE */
                                <div
                                  ref={registerRef}
                                  className={`mx-auto max-w-2xl rounded-md bg-link-warning-bg border border-link-warning-border overflow-hidden text-xs transition-shadow ${
                                    isSearchActive || highlightedMsgId === m.id ? 'ring-2 ring-link-warning' : ''
                                  }`}
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 bg-link-warning-bg/60 border-b border-[#F3D89B]">
                                    <span className="inline-flex items-center gap-1.5 font-semibold text-link-warning">
                                      <Lock className="w-3.5 h-3.5 shrink-0" />
                                      <span>Internal Note</span>
                                      <span className="font-normal text-link-warning">· Hidden from member</span>
                                    </span>
                                    <span className="text-[11px] font-mono text-link-warning tabular-nums">
                                      {m.sender_name} · {formatTimeOnly(m.created_at)}
                                    </span>
                                  </div>
                                  <div className="p-3.5">
                                    {m.replyTo && (
                                      <QuotedReplyPreview
                                        quote={m.replyTo}
                                        tone="note"
                                        onJumpToMessage={jumpToMessage}
                                      />
                                    )}
                                    <p className="text-link-warning whitespace-pre-wrap break-words leading-relaxed text-[13px]">
                                      {renderHighlightedText(m.body, threadSearch)}
                                    </p>
                                    <MessageReactionBar
                                      reactions={m.reactions}
                                      align="left"
                                      canReact={canReply}
                                      canReply={canReply && isActiveThread}
                                      onToggleReaction={(emoji) => void handleToggleReaction(m.id, emoji)}
                                      onReply={() => {
                                        setReplyVisibility('internal_note');
                                        setReplyTarget({
                                          id: m.id,
                                          sender_name: m.sender_name,
                                          body: m.body,
                                          visibility: 'internal_note',
                                        });
                                        composerRef.current?.focus();
                                      }}
                                    />
                                  </div>
                                </div>
                              ) : isSystem ? (
                                <div
                                  ref={registerRef}
                                  className={`text-center py-1 ${
                                    isSearchActive || highlightedMsgId === m.id ? 'bg-[#FEF9C3] rounded-md' : ''
                                  }`}
                                >
                                  <span className="inline-block text-[11.5px] text-link-text-muted px-2 py-0.5">
                                    {renderHighlightedText(m.body, threadSearch)}
                                  </span>
                                </div>
                              ) : (
                                /* INSTITUTIONAL MESSAGE SURFACE (Member Left / Staff Right) */
                                <div
                                  ref={registerRef}
                                  className={`flex items-end gap-2 ${isMember ? 'justify-start' : 'justify-end'}`}
                                >
                                  {isMember && (
                                    <div
                                      className={`w-7 h-7 rounded-md font-display font-semibold text-[10px] flex items-center justify-center shrink-0 mb-5 ${getAvatarTone(
                                        m.sender_name
                                      )}`}
                                    >
                                      {getAvatarInitials(m.sender_name)}
                                    </div>
                                  )}

                                  <div
                                    className={`flex flex-col max-w-[82%] sm:max-w-[72%] ${
                                      isMember ? 'items-start' : 'items-end'
                                    }`}
                                  >
                                    <div
                                      className={`rounded-lg px-3.5 py-2.5 text-[13.5px] leading-relaxed transition-shadow ${
                                        isMember
                                          ? 'bg-link-surface border border-link-border text-link-text-strong'
                                          : 'bg-link-accent-bg text-white'
                                      } ${
                                        isSearchActive || highlightedMsgId === m.id ? 'ring-2 ring-link-warning' : ''
                                      }`}
                                    >
                                      <p
                                        className={`text-[11.5px] font-semibold mb-1 ${
                                          isMember ? 'text-link-deep' : 'text-[#D7F0D4]'
                                        }`}
                                      >
                                        {m.sender_name}
                                      </p>
                                      {m.replyTo && (
                                        <QuotedReplyPreview
                                          quote={m.replyTo}
                                          tone={isMember ? 'light' : 'dark'}
                                          onJumpToMessage={jumpToMessage}
                                        />
                                      )}
                                      <p className="whitespace-pre-wrap break-words">
                                        {renderHighlightedText(m.body, threadSearch)}
                                      </p>
                                      {linkedAttachments.map((att) => (
                                        <InlineAttachmentCard
                                          key={att.id}
                                          attachment={att}
                                          scope="staff"
                                          isMine={!isMember}
                                          onOpenPreview={openAttachmentPreview}
                                        />
                                      ))}
                                      {m.loanAssessment && (
                                        <LoanAssessmentDecisionCard assessment={m.loanAssessment} mode="staff" />
                                      )}
                                      {m.remittanceConfirmation && (
                                        <RemittanceConfirmationCard remittance={m.remittanceConfirmation} />
                                      )}
                                    </div>

                                    <MessageReactionBar
                                      reactions={m.reactions}
                                      align={isMember ? 'left' : 'right'}
                                      canReact={canReply}
                                      canReply={canReply && isActiveThread}
                                      onToggleReaction={(emoji) => void handleToggleReaction(m.id, emoji)}
                                      onReply={() => {
                                        setReplyTarget({
                                          id: m.id,
                                          sender_name: m.sender_name,
                                          body: m.body,
                                          visibility: 'public',
                                        });
                                        composerRef.current?.focus();
                                      }}
                                    />

                                    <div
                                      className="flex items-center gap-1.5 mt-0.5 px-1 text-[11px] font-mono text-link-text-muted tabular-nums"
                                      title={formatDateTime(m.created_at)}
                                    >
                                      <span>{formatTimeOnly(m.created_at)}</span>
                                      {!isMember && readByMember && (
                                        <span className="inline-flex items-center gap-0.5 font-sans text-link-deep font-medium">
                                          <CheckCheck className="w-3.5 h-3.5" aria-label="Seen by member" />
                                          Seen
                                        </span>
                                      )}
                                    </div>
                                  </div>
                                </div>
                              )}
                            </React.Fragment>
                          );
                        })}

                        {/* Optimistic Pending Messages */}
                        {isActiveThread &&
                          pendingMessages.map((pm) =>
                            pm.visibility === 'internal_note' ? (
                              <div
                                key={pm.tempId}
                                className="mx-auto max-w-2xl rounded-md bg-link-warning-bg border border-link-warning-border p-3.5 text-xs opacity-75"
                              >
                                <div className="flex items-center justify-between text-link-warning font-semibold mb-1">
                                  <span className="inline-flex items-center gap-1.5">
                                    <Lock className="w-3.5 h-3.5" />
                                    Internal Note · {user?.fullName || 'You'}
                                  </span>
                                  <span>Saving...</span>
                                </div>
                                <p className="text-link-warning whitespace-pre-wrap">{pm.body}</p>
                              </div>
                            ) : (
                              <div key={pm.tempId} className="flex justify-end opacity-75">
                                <div className="flex flex-col items-end max-w-[75%]">
                                  <div className="rounded-lg px-3.5 py-2.5 text-[13.5px] bg-link-accent-bg text-white">
                                    <p className="whitespace-pre-wrap break-words">{pm.body}</p>
                                  </div>
                                  <span className="text-[11px] text-link-text-muted mt-0.5 px-1">Sending...</span>
                                </div>
                              </div>
                            )
                          )}

                        {/* Live Member Typing Indicator */}
                        {isActiveThread && presence.memberTyping && (
                          <div className="flex items-end gap-2 justify-start">
                            <div
                              className={`w-7 h-7 rounded-md font-display font-semibold text-[10px] flex items-center justify-center shrink-0 ${getAvatarTone(
                                conv.member_name
                              )}`}
                            >
                              {getAvatarInitials(conv.member_name)}
                            </div>
                            <div className="inline-flex items-center gap-2 px-3 py-2 rounded-lg bg-link-surface border border-link-border text-xs text-link-text">
                              <span className="flex items-center gap-1">
                                <span className="w-1.5 h-1.5 rounded-full bg-link-green animate-bounce [animation-delay:-0.2s]" />
                                <span className="w-1.5 h-1.5 rounded-full bg-link-green animate-bounce [animation-delay:-0.1s]" />
                                <span className="w-1.5 h-1.5 rounded-full bg-link-green animate-bounce" />
                              </span>
                              <span>{presence.memberTyping.name || conv.member_name} is typing...</span>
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
                                className="px-2.5 py-1 rounded-lg border border-link-border-strong bg-link-surface hover:border-link-deep text-[11px] inline-flex items-center gap-1.5"
                              >
                                <FileText className="w-3 h-3 text-link-deep" />
                                <span>{att.original_filename}</span>
                                <Eye className="w-3 h-3 text-link-text-muted" />
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  <div ref={messagesEndRef} />
                </div>

                {/* Floating Jump-to-Latest Button when scrolled up */}
                {showJumpToBottom && (
                  <button
                    type="button"
                    onClick={() => scrollToBottom('smooth')}
                    className="absolute bottom-3 right-4 z-10 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-link-accent-bg text-white text-xs font-semibold shadow-md hover:bg-link-accent-hover transition-colors"
                  >
                    <ArrowDown className="w-3.5 h-3.5" />
                    <span>Latest messages</span>
                  </button>
                )}
              </div>

              {/* Legacy Unlinked Attachments Bar */}
              {detail.attachments.filter((a) => !a.message_id).length > 0 && (
                <div className="shrink-0 px-4 py-2 border-t border-link-border-subtle bg-link-surface flex flex-wrap gap-2">
                  {detail.attachments
                    .filter((a) => !a.message_id)
                    .map((att) => (
                      <button
                        key={att.id}
                        type="button"
                        onClick={() => openAttachmentPreview(att.id)}
                        className="px-2.5 py-1 rounded-lg border border-link-border-strong bg-link-surface hover:border-link-deep text-xs inline-flex items-center gap-1.5"
                      >
                        <FileText className="w-3.5 h-3.5 text-link-deep" />
                        <span>{att.original_filename}</span>
                        <span className="text-link-text-muted tabular-nums">
                          ({Math.ceil(att.file_size / 1024)} KB)
                        </span>
                        <Eye className="w-3.5 h-3.5 text-link-text-muted" />
                      </button>
                    ))}
                </div>
              )}

              {/* Fixed Bottom Composer with Explicit Public Reply vs Internal Note Segregation */}
              {canReply && (
                <form
                  onSubmit={handleSendReply}
                  className={`shrink-0 px-3 sm:px-4 py-2.5 border-t space-y-2 relative transition-colors ${
                    isInternalNoteMode
                      ? 'bg-link-warning-bg border-link-warning'
                      : 'bg-link-surface border-link-border-subtle'
                  }`}
                >
                  {/* Floating Saved Replies / Slash-Command Popover */}
                  {showSlashPopover && (
                    <div className="qp-dropdown-enter absolute left-3 right-3 sm:left-4 sm:right-4 bottom-full mb-1.5 z-30 rounded-xl border border-link-tint-border bg-link-surface shadow-xl overflow-hidden">
                      <div className="px-3 py-2 bg-link-tint border-b border-link-tint-border flex items-center justify-between text-[11px] text-link-deep">
                        <span className="font-semibold inline-flex items-center gap-1">
                          <Zap className="w-3.5 h-3.5 text-link-deep" />
                          Saved Replies {slashQuery !== null ? `(/${slashQuery})` : ''}
                        </span>
                        <div className="flex items-center gap-2.5">
                          <button
                            type="button"
                            onClick={() => {
                              setMacroPickerOpen(false);
                              setManageMacrosOpen(true);
                            }}
                            className="text-link-deep hover:underline font-semibold"
                          >
                            Manage
                          </button>
                          <button
                            type="button"
                            onClick={() => setMacroPickerOpen(false)}
                            className="text-link-text-muted hover:text-link-text-strong"
                          >
                            Close
                          </button>
                        </div>
                      </div>
                      <div className="max-h-52 overflow-y-auto divide-y divide-link-border-subtle">
                        {filteredSavedReplies.map((macro, idx) => (
                          <button
                            key={macro.id}
                            type="button"
                            onClick={() => applySavedReply(macro)}
                            className={`w-full text-left px-3 py-2 text-xs transition-colors ${
                              idx === slashSelectedIdx ? 'bg-link-tint' : 'hover:bg-link-surface-hover'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-semibold text-link-text-strong">{macro.title}</span>
                              <span className="font-mono text-[11px] text-link-deep">/{macro.shortcut}</span>
                            </div>
                            <p className="text-[11px] text-link-text-muted truncate mt-0.5">{macro.body}</p>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Explicit Mode Switcher + Saved Replies */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div
                      role="tablist"
                      aria-label="Composer privacy mode"
                      className="inline-flex items-center rounded-md border border-link-border-strong bg-link-canvas p-0.5"
                    >
                      <button
                        type="button"
                        role="tab"
                        aria-selected={!isInternalNoteMode}
                        onClick={() => {
                          stopTyping();
                          setReplyVisibility('public');
                          if (replyTarget?.visibility === 'internal_note') {
                            setReplyTarget(null);
                          }
                        }}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[12px] font-medium transition-colors whitespace-nowrap ${
                          !isInternalNoteMode
                            ? 'bg-link-accent-bg text-white font-semibold'
                            : 'text-link-text-muted hover:text-link-text-strong'
                        }`}
                      >
                        <MessageSquare className="w-3.5 h-3.5" />
                        <span>Reply to Member</span>
                      </button>
                      <button
                        type="button"
                        role="tab"
                        aria-selected={isInternalNoteMode}
                        onClick={() => {
                          stopTyping();
                          setReplyVisibility('internal_note');
                          // Clear any staged public files so nothing member-visible uploads in note mode
                          if (stagedFiles.length > 0) {
                            revokeStagedFiles(stagedFiles);
                            setStagedFiles([]);
                          }
                        }}
                        className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[12px] font-medium transition-colors whitespace-nowrap ${
                          isInternalNoteMode
                            ? 'bg-[#A16207] text-white font-semibold'
                            : 'text-link-text-muted hover:text-link-warning'
                        }`}
                      >
                        <Lock className="w-3.5 h-3.5" />
                        <span>Internal Note</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {!isInternalNoteMode && (
                        <button
                          type="button"
                          onClick={() => setMacroPickerOpen((v) => !v)}
                          className={`inline-flex items-center gap-1 h-7 px-2.5 rounded-md text-[12px] font-medium border transition-colors whitespace-nowrap ${
                            macroPickerOpen
                              ? 'bg-link-tint border-link-deep text-link-deep'
                              : 'bg-link-surface border-link-border-strong text-link-text hover:bg-link-surface-hover'
                          }`}
                        >
                          <Zap className="w-3.5 h-3.5 text-link-deep" />
                          <span>Saved Replies</span>
                        </button>
                      )}
                      {isInternalNoteMode && (
                        <span className="inline-flex items-center gap-1 text-[11.5px] font-semibold text-link-warning">
                          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                          <span>Staff-only · Never visible to member</span>
                        </span>
                      )}
                    </div>
                  </div>

                  {replyTarget && (
                    <ComposerReplyBanner target={replyTarget} onClear={() => setReplyTarget(null)} />
                  )}

                  {!isInternalNoteMode && (
                    <StagedFilesBar files={stagedFiles} onRemove={removeStagedFile} />
                  )}

                  {/* Institutional Docked Composer Input Row */}
                  <div className="flex items-end gap-2">
                    {!isInternalNoteMode && (
                      <>
                        <input
                          ref={fileRef}
                          type="file"
                          multiple
                          accept=".jpg,.jpeg,.png,.pdf"
                          onChange={handleUpload}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => fileRef.current?.click()}
                          title="Attach photo or PDF"
                          aria-label="Attach photo or PDF"
                          className="inline-flex items-center justify-center h-[40px] w-[40px] rounded-md border border-link-border-strong bg-link-surface text-link-text hover:bg-link-tint hover:text-link-deep hover:border-link-deep transition-colors shrink-0"
                        >
                          <Paperclip className="w-4 h-4" />
                        </button>
                      </>
                    )}

                    <textarea
                      ref={composerRef}
                      rows={1}
                      value={replyBody}
                      onChange={(e) => {
                        const next = e.target.value;
                        setReplyBody(next);
                        if (selectedId) saveChatDraft(`staff:${selectedId}`, next);
                        if (next.trim()) {
                          notifyTyping(isInternalNoteMode);
                        } else {
                          stopTyping();
                        }
                      }}
                      onPaste={handleComposerPaste}
                      onKeyDown={(e) => {
                        if (showSlashPopover) {
                          if (e.key === 'ArrowDown') {
                            e.preventDefault();
                            setSlashSelectedIdx((i) => (i + 1) % filteredSavedReplies.length);
                            return;
                          }
                          if (e.key === 'ArrowUp') {
                            e.preventDefault();
                            setSlashSelectedIdx(
                              (i) => (i - 1 + filteredSavedReplies.length) % filteredSavedReplies.length
                            );
                            return;
                          }
                          if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey) {
                            e.preventDefault();
                            const pick = filteredSavedReplies[slashSelectedIdx];
                            if (pick) applySavedReply(pick);
                            return;
                          }
                          if (e.key === 'Escape') {
                            e.preventDefault();
                            setMacroPickerOpen(false);
                            return;
                          }
                        }
                        if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                          e.preventDefault();
                          void submitReplyOrFiles();
                        }
                      }}
                      placeholder={
                        isInternalNoteMode
                          ? 'Write private internal staff note (hidden from member)...'
                          : stagedFiles.length > 0
                            ? 'Add an optional caption for your attachment...'
                            : 'Type a reply to member (or / for saved replies)...'
                      }
                      className={`flex-1 min-h-[40px] max-h-28 px-3 py-2 text-[13.5px] rounded-md border resize-none focus:outline-none transition-colors ${
                        isInternalNoteMode
                          ? 'bg-link-surface border-link-warning text-link-warning placeholder:text-link-warning/75 focus:ring-2 focus:ring-[#D97706]/25'
                          : 'bg-link-surface border-link-border-strong text-link-text-strong placeholder:text-link-text-muted focus:border-link-deep focus:ring-2 focus:ring-link-deep/15'
                      }`}
                    />

                    <button
                      type="submit"
                      disabled={
                        busy ||
                        (!replyBody.trim() && (isInternalNoteMode || stagedFiles.length === 0))
                      }
                      className={`inline-flex items-center justify-center gap-1.5 h-[40px] px-3.5 rounded-md text-[12.5px] font-medium text-white transition-colors shrink-0 disabled:opacity-45 ${
                        isInternalNoteMode
                          ? 'bg-[#A16207] hover:bg-[#854D0E]'
                          : 'bg-link-accent-bg hover:bg-link-accent-hover'
                      }`}
                    >
                      {isInternalNoteMode ? (
                        <>
                          <Lock className="w-3.5 h-3.5" />
                          <span>Save Note</span>
                        </>
                      ) : (
                        <>
                          <Send className="w-3.5 h-3.5" />
                          <span className="hidden sm:inline">Send</span>
                        </>
                      )}
                    </button>
                  </div>
                </form>
              )}
            </>
          )}
        </section>

        {/* ==================== RIGHT PANEL (DESKTOP xl+ COLLAPSIBLE MEMBER INSPECTOR ~26%) ==================== */}
        {showCrmPanel && selectedId && (
          <aside
            aria-label="Member CRM Profile"
            className="hidden xl:block xl:w-[26%] xl:min-w-[300px] xl:max-w-[360px] shrink-0 h-full min-h-0 border-l border-link-border overflow-hidden bg-link-surface-alt"
          >
            {crmPanelContent}
          </aside>
        )}
      </div>

      {/* ==================== TABLET & MOBILE CRM SLIDE-OVER DRAWER (< xl) ==================== */}
      {showCrmPanel && selectedId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Member CRM Profile Drawer"
          className="xl:hidden fixed inset-0 z-50 flex justify-end"
        >
          <div
            className="flex-1 bg-[#1E241E]/40 backdrop-blur-[1px]"
            onClick={() => setShowCrmPanel(false)}
            aria-hidden="true"
          />
          <div className="qp-drawer-enter w-full max-w-[360px] h-full bg-link-surface shadow-2xl border-l border-link-border">
            {crmPanelContent}
          </div>
        </div>
      )}

      {/* ==================== MODALS (ALL EXISTING OPERATIONS PRESERVED) ==================== */}
      <Modal
        open={manageMacrosOpen}
        onClose={() => setManageMacrosOpen(false)}
        title="Saved Replies & Quick Macros"
        maxWidth="max-w-2xl"
      >
        <div className="space-y-4">
          <p className="text-xs text-link-text-muted">
            Type <code className="px-1 bg-link-canvas rounded font-mono">/shortcut</code> in the reply composer to insert a template. Supports{' '}
            <code className="px-1 bg-link-canvas rounded font-mono">{'{{member_name}}'}</code>,{' '}
            <code className="px-1 bg-link-canvas rounded font-mono">{'{{department}}'}</code>, and{' '}
            <code className="px-1 bg-link-canvas rounded font-mono">{'{{conversation_code}}'}</code>.
          </p>

          {canReply && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setError('');
                try {
                  await apiPost('/api/internal/member-comms/saved-replies', {
                    shortcut: newMacroShortcut,
                    title: newMacroTitle,
                    body: newMacroBody,
                  });
                  setNewMacroShortcut('');
                  setNewMacroTitle('');
                  setNewMacroBody('');
                  await loadProductivityCatalogs();
                } catch (err) {
                  setError(err instanceof ApiError ? err.message : 'Unable to create saved reply.');
                }
              }}
              className="p-3.5 rounded-lg bg-link-tint border border-link-tint-border space-y-2.5"
            >
              <p className="text-xs font-semibold text-link-text-strong">Create New Saved Reply</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className={labelClass}>Shortcut (without /)</label>
                  <input
                    type="text"
                    required
                    value={newMacroShortcut}
                    onChange={(e) => setNewMacroShortcut(e.target.value)}
                    placeholder="e.g. dividend-info"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Title</label>
                  <input
                    type="text"
                    required
                    value={newMacroTitle}
                    onChange={(e) => setNewMacroTitle(e.target.value)}
                    placeholder="e.g. Dividend Distribution Guide"
                    className={inputClass}
                  />
                </div>
              </div>
              <div>
                <label className={labelClass}>Message Body</label>
                <textarea
                  rows={3}
                  required
                  value={newMacroBody}
                  onChange={(e) => setNewMacroBody(e.target.value)}
                  placeholder="Good day {{member_name}}! ..."
                  className={inputClass}
                />
              </div>
              <div className="flex justify-end">
                <button type="submit" className={primaryBtnClass}>
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Saved Reply</span>
                </button>
              </div>
            </form>
          )}

          <div className="divide-y divide-link-border-subtle max-h-64 overflow-y-auto">
            {savedReplies.map((r) => (
              <div key={r.id} className="py-2.5 flex items-start justify-between gap-3 text-xs">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-link-deep">/{r.shortcut}</span>
                    <span className="font-semibold text-link-text-strong">{r.title}</span>
                    <span className="text-[11px] text-link-text-muted tabular-nums">({r.usage_count} uses)</span>
                  </div>
                  <p className="text-link-text mt-0.5 whitespace-pre-wrap">{r.body}</p>
                </div>
                {canManage && (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await feedback.confirm({
                        title: 'Delete Saved Reply',
                        message: `Remove the "/${r.shortcut}" (${r.title}) saved reply template?`,
                        confirmLabel: 'Delete Saved Reply',
                        tone: 'danger',
                      });
                      if (!ok) return;
                      try {
                        await apiDelete(`/api/internal/member-comms/saved-replies/${r.id}`);
                        await loadProductivityCatalogs();
                        feedback.success(`Saved reply "/${r.shortcut}" deleted.`);
                      } catch (err) {
                        feedback.error(err instanceof Error ? err.message : 'Unable to delete saved reply.');
                      }
                    }}
                    title="Delete saved reply"
                    aria-label={`Delete saved reply ${r.title}`}
                    className="inline-flex items-center justify-center min-h-[32px] min-w-[32px] rounded text-link-danger hover:bg-link-danger-bg shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      </Modal>

      <Modal open={referOpen} onClose={() => setReferOpen(false)} title="Refer Conversation to Another Department">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!selectedId) return;
            await apiPost(`/api/internal/member-comms/conversations/${selectedId}/refer`, {
              departmentId: Number(referDeptId),
              employeeId: referEmpId ? Number(referEmpId) : null,
              notes: referNotes,
            });
            setReferOpen(false);
            setReferNotes('');
            await Promise.all([loadDetail(selectedId), loadInbox()]);
          }}
          className="space-y-4"
        >
          <div>
            <label className={labelClass}>Receiving Department</label>
            <select
              required
              value={referDeptId}
              onChange={(e) => {
                setReferDeptId(e.target.value);
                setReferEmpId('');
              }}
              className={inputClass}
            >
              <option value="">Select department...</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} ({d.code})
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>Target Assignee (Optional)</label>
            <StaffPicker
              value={referEmpId}
              departmentId={referDeptId ? Number(referDeptId) : undefined}
              onChange={(staff) => setReferEmpId(staff ? String(staff.id) : '')}
              placeholder="Search staff in target department..."
              emptyOptionLabel="Department Queue"
            />
          </div>
          <div>
            <label className={labelClass}>Referral Notes</label>
            <textarea required rows={3} value={referNotes} onChange={(e) => setReferNotes(e.target.value)} className={inputClass} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setReferOpen(false)} className={secondaryBtnClass}>Cancel</button>
            <button type="submit" className={primaryBtnClass}>Confirm Referral</button>
          </div>
        </form>
      </Modal>

      <Modal open={escalateOpen} onClose={() => setEscalateOpen(false)} title="Escalate Conversation">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (!selectedId) return;
            await apiPost(`/api/internal/member-comms/conversations/${selectedId}/escalate`, {
              reason: escalateReason,
              priority: 'urgent',
            });
            setEscalateOpen(false);
            setEscalateReason('');
            await Promise.all([loadDetail(selectedId), loadInbox()]);
          }}
          className="space-y-4"
        >
          <div>
            <label className={labelClass}>Escalation Reason</label>
            <textarea required rows={3} value={escalateReason} onChange={(e) => setEscalateReason(e.target.value)} className={inputClass} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEscalateOpen(false)} className={secondaryBtnClass}>Cancel</button>
            <button type="submit" className={primaryBtnClass}>Escalate to Urgent</button>
          </div>
        </form>
      </Modal>

      <Modal
        open={startConversationOpen}
        onClose={() => setStartConversationOpen(false)}
        title="Start Member Conversation"
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleStartConversation} className="space-y-4">
          <div>
            <label className={labelClass}>Find Member</label>
            <input
              type="search"
              value={startMemberQuery}
              onChange={(e) => {
                setStartMemberQuery(e.target.value);
                setSelectedStartMemberId(null);
              }}
              className={inputClass}
              placeholder="Name, member code, employee number, mobile, or email"
            />
            {startMemberQuery.trim().length >= 2 && (
              <div className="mt-2 max-h-52 overflow-y-auto rounded-lg border border-link-border divide-y divide-link-border-subtle bg-link-surface">
                {startMemberResults.length === 0 ? (
                  <p className="px-3 py-3 text-xs text-link-text-muted">No matching member accounts.</p>
                ) : (
                  startMemberResults.map((member) => (
                    <button
                      key={member.id}
                      type="button"
                      onClick={() => {
                        setSelectedStartMemberId(member.id);
                        setStartMemberQuery(`${member.full_name} · ${member.member_code}`);
                      }}
                      className={`w-full text-left px-3 py-2.5 transition-colors ${
                        selectedStartMemberId === member.id
                          ? 'bg-link-tint'
                          : 'hover:bg-link-surface-hover'
                      }`}
                    >
                      <p className="text-xs font-semibold text-link-text-strong">{member.full_name}</p>
                      <p className="text-[11px] text-link-text-muted mt-0.5">
                        {member.member_code} · {member.mobile_number}
                        {member.conversation_count > 0 ? ` · ${member.conversation_count} prior chat${member.conversation_count === 1 ? '' : 's'}` : ''}
                      </p>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          <div>
            <label className={labelClass}>Inquiry Service</label>
            <select
              value={startCategoryId}
              onChange={(e) => setStartCategoryId(e.target.value)}
              className={inputClass}
            >
              <option value="">Select service</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelClass}>Subject</label>
            <input
              type="text"
              value={startSubject}
              onChange={(e) => setStartSubject(e.target.value)}
              className={inputClass}
              placeholder="Optional inquiry subject"
            />
          </div>

          <div>
            <label className={labelClass}>Opening Message</label>
            <textarea
              required
              rows={4}
              value={startMessage}
              onChange={(e) => setStartMessage(e.target.value)}
              className={inputClass}
              placeholder="Write the staff-initiated opening message..."
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setStartConversationOpen(false)}
              className={secondaryBtnClass}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={startingConversation || !selectedStartMemberId || !startCategoryId || !startMessage.trim()}
              className={primaryBtnClass}
            >
              {startingConversation ? 'Starting...' : 'Start Conversation'}
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={appointmentsOpen} onClose={() => setAppointmentsOpen(false)} title="Member Appointments">
        <div className="space-y-3">
          {appointments.length === 0 ? (
            <EmptyState title="No appointments" description="No member appointments are scheduled." />
          ) : (
            appointments.map((appointment) => (
              <div key={appointment.id} className="rounded-xl border border-[#DDE2DD] bg-link-surface p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="font-semibold text-link-text-strong">{appointment.subject}</div>
                    <div className="mt-1 text-xs text-link-text-muted">
                      {appointment.appointment_code} · {appointment.full_name} · {appointment.department_name}
                    </div>
                    <div className="mt-1 text-xs text-link-text-muted">
                      {appointment.appointment_date} at {appointment.appointment_time}
                    </div>
                  </div>
                  <select
                    value={appointment.status}
                    onChange={async (event) => {
                      const status = event.target.value as 'requested' | 'confirmed' | 'completed' | 'cancelled' | 'declined';
                      try {
                        await apiPatch(`/api/internal/member-comms/appointments/${appointment.id}`, { status });
                        setAppointments((prev) =>
                          prev.map((item) => (item.id === appointment.id ? { ...item, status } : item))
                        );
                        feedback.notify(`Appointment marked ${status}.`);
                      } catch (err) {
                        setError(err instanceof ApiError ? err.message : 'Unable to update appointment.');
                      }
                    }}
                    className="rounded-lg border border-link-border-strong bg-link-surface px-2.5 py-2 text-sm"
                  >
                    <option value="requested">Requested</option>
                    <option value="confirmed">Confirmed</option>
                    <option value="completed">Completed</option>
                    <option value="cancelled">Cancelled</option>
                    <option value="declined">Declined</option>
                  </select>
                </div>
              </div>
            ))
          )}
        </div>
      </Modal>

      <Modal open={resolveOpen} onClose={() => setResolveOpen(false)} title="Resolve Member Conversation">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            await handleStatusChange('resolved', resolveSummary);
            setResolveOpen(false);
            setResolveSummary('');
          }}
          className="space-y-4"
        >
          <div>
            <label className={labelClass}>Resolution Summary</label>
            <textarea required rows={3} value={resolveSummary} onChange={(e) => setResolveSummary(e.target.value)} className={inputClass} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setResolveOpen(false)} className={secondaryBtnClass}>Cancel</button>
            <button type="submit" className={primaryBtnClass}>Mark Resolved</button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(previewState)}
        onClose={() => {
          if (previewState?.url) URL.revokeObjectURL(previewState.url);
          setPreviewState(null);
        }}
        title={previewState?.filename || 'Attachment'}
        maxWidth="max-w-3xl"
      >
        {previewState && (
          <div className="space-y-3">
            {previewState.mimeType.startsWith('image/') ? (
              <img src={previewState.url} alt={previewState.filename} className="max-h-[65vh] mx-auto rounded" />
            ) : previewState.mimeType === 'application/pdf' ? (
              <iframe src={previewState.url} title={previewState.filename} className="w-full h-[65vh] rounded border" />
            ) : (
              <p className="text-xs text-link-text-muted">Download to inspect this attachment.</p>
            )}
            <div className="flex justify-end">
              <a href={previewState.url} download={previewState.filename} className={primaryBtnClass}>Download</a>
            </div>
          </div>
        )}
      </Modal>

      {conv && (
        <SingleRemittanceModal
          open={singleRemitOpen}
          onClose={() => setSingleRemitOpen(false)}
          conversationId={conv.id}
          conversationCode={conv.conversation_code}
          defaultRecipientName={crmMember?.full_name || conv.member_name}
          defaultSenderName={user?.fullName || 'QPSTEMPC Collection'}
          defaultChannel={defaultRemittanceChannel}
          onSent={async () => {
            feedback.notify('Remittance confirmation sent to member.', 'success');
            if (selectedId) {
              await Promise.all([loadDetail(selectedId), loadInbox()]);
            } else {
              await loadInbox();
            }
          }}
        />
      )}

      <BulkRemittanceModal
        open={bulkRemitOpen}
        onClose={() => setBulkRemitOpen(false)}
        onDispatched={async (summary) => {
          feedback.notify(
            `Batch ${summary.batchCode}: sent ${summary.sentCount} remittance confirmation${summary.sentCount === 1 ? '' : 's'}.`,
            'success'
          );
          if (selectedId) {
            await Promise.all([loadDetail(selectedId), loadInbox()]);
          } else {
            await loadInbox();
          }
        }}
      />
    </div>
  );
}
