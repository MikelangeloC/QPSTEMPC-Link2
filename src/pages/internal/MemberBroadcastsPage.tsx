import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Ban,
  BarChart3,
  Bell,
  CheckCircle2,
  Download,
  Eye,
  FileSpreadsheet,
  Filter,
  Mail,
  Megaphone,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  Smartphone,
  Trash2,
  Upload,
  Users,
  XCircle,
} from 'lucide-react';
import {
  EmptyState,
  ErrorBanner,
  LoadingRows,
  Modal,
  PageHeader,
  Panel,
  StatusIndicator,
  formatDate,
  formatDateTime,
  inputClass,
  labelClass,
  primaryBtnClass,
  secondaryBtnClass,
} from '../../components/ui/Primitives.tsx';
import {
  MemberContactPicker,
  type BroadcastContactOptionMeta,
} from '../../components/ui/AsyncEntityPicker.tsx';
import { PaginationBar } from '../../components/ui/PaginationBar.tsx';
import { useAuth } from '../../context/AuthContext.tsx';
import { useFeedback } from '../../context/FeedbackContext.tsx';
import { apiDelete, apiDownloadBlob, apiGet, apiPost } from '../../lib/api.ts';

const BroadcastReportsTab = lazy(() =>
  import('./broadcasts/BroadcastReportsTab.tsx').then((m) => ({ default: m.BroadcastReportsTab }))
);
const BroadcastImportModal = lazy(() =>
  import('./broadcasts/BroadcastImportModal.tsx').then((m) => ({ default: m.BroadcastImportModal }))
);
const BroadcastCampaignDetailModal = lazy(() =>
  import('./broadcasts/BroadcastCampaignDetailModal.tsx').then((m) => ({
    default: m.BroadcastCampaignDetailModal,
  }))
);

type TabKey = 'campaigns' | 'status_notices' | 'audiences' | 'roster' | 'opt_outs' | 'reports';
type ChannelKey = 'portal' | 'sms' | 'email';
type CategoryKey =
  | 'announcements'
  | 'promotions'
  | 'loan_advisories'
  | 'general_assembly'
  | 'status_notices';

interface AudienceRule {
  field:
    | 'membership_status'
    | 'area_municipality'
    | 'district'
    | 'branch'
    | 'joined_within_days'
    | 'min_years_membership'
    | 'has_valid_mobile'
    | 'has_valid_email'
    | 'has_portal_account';
  operator: 'equals' | 'contains' | 'gte' | 'lte';
  value: string | number | boolean;
}

interface OverviewResponse {
  stats: {
    totalContacts: number;
    activeContacts: number;
    validMobileContacts: number;
    validEmailContacts: number;
    portalLinkedContacts: number;
    permanentOptOuts: number;
    savedAudiences: number;
    totalCampaigns: number;
    pendingApprovalCampaigns: number;
    sentCampaigns: number;
    statusNoticesSent: number;
    portalDelivered: number;
    smsSegmentsSent: number;
    smsSpendPhp: number;
  };
  smsUnitCostPhp: number;
  providers: {
    portal: { status: string; label: string };
    sms: { status: string; label: string };
    email: { status: string; label: string };
  };
  filterOptions: {
    areas: string[];
    districts: string[];
    branches: string[];
  };
}

interface BroadcastContact {
  id: number;
  member_account_id: number | null;
  membership_number: string;
  full_name: string;
  mobile_number: string;
  email: string;
  membership_status: string;
  area_municipality: string;
  district: string;
  branch: string;
  admission_date: string;
  source: string;
  is_mobile_valid: number;
  is_email_valid: number;
  opt_out_count: number;
}

interface SavedAudience {
  id: number;
  name: string;
  description: string;
  logic_operator: 'AND' | 'OR';
  rules: AudienceRule[];
  created_by_name?: string;
  previewCounts: {
    deduplicatedCount: number;
    smsEligible: number;
    emailEligible: number;
    portalEligible: number;
    suppressedOptOut: number;
  };
}

interface AudiencePreview {
  totalMatched: number;
  deduplicatedCount: number;
  reachableCount: number;
  smsEligible: number;
  emailEligible: number;
  portalEligible: number;
  suppressedOptOut: number;
  sampleRecipients: Array<{
    id: number;
    full_name: string;
    membership_number: string;
    mobile_number: string;
    email: string;
    branch: string;
    district: string;
    area_municipality: string;
    membership_status: string;
    has_portal: boolean;
  }>;
  smsEstimate: {
    charCount: number;
    encoding: 'GSM-7' | 'Unicode';
    segments: number;
    maxPerSegment: number;
    unitCostPhp: number;
    estimatedCredits: number;
    estimatedCostPhp: number;
  };
}

interface BroadcastTemplate {
  id: number;
  code: string;
  name: string;
  category: CategoryKey;
  template_type: 'campaign' | 'status_notice';
  subject: string;
  sms_body: string;
  email_body: string;
  portal_body: string;
  is_approved: number;
}

interface BroadcastCampaign {
  id: number;
  campaign_code: string;
  title: string;
  category: CategoryKey;
  audience_id: number | null;
  audience_name: string | null;
  audience_logic: 'AND' | 'OR';
  audience_rules_json: string;
  channels_json: string;
  subject: string;
  sms_body: string;
  email_body: string;
  portal_body: string;
  status: string;
  scheduled_at: string | null;
  estimated_recipients: number;
  sms_segments_per_msg: number;
  estimated_sms_credits: number;
  estimated_sms_cost_php: number;
  sms_rate_php: number;
  creator_id: number;
  creator_name: string;
  approver_name: string | null;
  sent_by_name: string | null;
  rejection_reason: string;
  created_at: string;
  sent_at: string | null;
  delivered_count?: number;
  suppressed_count?: number;
  failed_or_unconfigured_count?: number;
}

interface CampaignDetailResponse {
  campaign: BroadcastCampaign;
  deliveries: Array<{
    id: number;
    recipient_name: string;
    recipient_target: string;
    channel: string;
    status: string;
    sms_segments: number;
    cost_php: number;
    failure_reason: string;
    is_test: number;
    sent_at: string;
  }>;
  channelBreakdown: Array<{
    channel: string;
    status: string;
    count: number;
    segments: number;
    cost_php: number;
  }>;
}

interface StatusNoticeRow {
  id: number;
  notice_code: string;
  member_name: string;
  membership_number: string;
  notice_label: string;
  channels_json: string;
  rendered_message: string;
  sent_by_name: string;
  created_at: string;
}

interface OptOutEntry {
  id: number;
  contact_id: number | null;
  contact_name: string | null;
  membership_number: string | null;
  mobile_number: string;
  email: string;
  category: string;
  channel: string;
  reason: string;
  recorded_by_name: string | null;
  created_at: string;
}

interface ImportRecord {
  id: number;
  import_code: string;
  filename: string;
  source_type: string;
  total_rows: number;
  imported_count: number;
  updated_count: number;
  duplicate_count: number;
  invalid_contact_count: number;
  skipped_opt_out_count: number;
  uploaded_by_name: string | null;
  created_at: string;
}

interface ReportResponse {
  period: string;
  totals: {
    campaignCount: number;
    portalDelivered: number;
    smsSent: number;
    emailSent: number;
    suppressedOptOut: number;
    actualSmsSegments: number;
    actualSmsCostPhp: number;
    statusNoticesCount: number;
  };
  campaigns: Array<Record<string, unknown>>;
  statusNotices: Array<Record<string, unknown>>;
}

const CATEGORY_LABELS: Record<string, string> = {
  all: 'All Categories',
  announcements: 'Announcements',
  promotions: 'Promotions & Programs',
  loan_advisories: 'Loan Advisories',
  general_assembly: 'General Assembly',
  status_notices: 'Status Notices',
};

const RULE_FIELD_OPTIONS: Array<{ value: AudienceRule['field']; label: string }> = [
  { value: 'membership_status', label: 'Membership Status' },
  { value: 'area_municipality', label: 'Area / Municipality' },
  { value: 'district', label: 'District' },
  { value: 'branch', label: 'Branch / Office' },
  { value: 'joined_within_days', label: 'Joined Within (Days)' },
  { value: 'min_years_membership', label: 'Completed Years (>=)' },
  { value: 'has_valid_mobile', label: 'Has Valid PH Mobile' },
  { value: 'has_valid_email', label: 'Has Valid Email' },
  { value: 'has_portal_account', label: 'Has Member Portal Account' },
];

function parseChannels(raw: string): ChannelKey[] {
  try {
    return JSON.parse(raw || '["portal"]') as ChannelKey[];
  } catch {
    return ['portal'];
  }
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function defaultRuleForField(
  field: AudienceRule['field'],
  filterOptions?: OverviewResponse['filterOptions']
): AudienceRule {
  switch (field) {
    case 'membership_status':
      return { field, operator: 'equals', value: 'active' };
    case 'area_municipality':
      return { field, operator: 'equals', value: filterOptions?.areas[0] || 'Lucena City' };
    case 'district':
      return { field, operator: 'equals', value: filterOptions?.districts[0] || '' };
    case 'branch':
      return { field, operator: 'equals', value: filterOptions?.branches[0] || 'Lucena Main Office' };
    case 'joined_within_days':
      return { field, operator: 'lte', value: 90 };
    case 'min_years_membership':
      return { field, operator: 'gte', value: 5 };
    case 'has_valid_mobile':
    case 'has_valid_email':
    case 'has_portal_account':
      return { field, operator: 'equals', value: true };
  }
}

export function MemberBroadcastsPage() {
  const { user, hasPermission } = useAuth();
  const feedback = useFeedback();
  const canWrite = hasPermission('broadcasts.write');
  const canApprove = hasPermission('broadcasts.approve');
  const canExport = hasPermission('reports.export');

  const [activeTab, setActiveTab] = useState<TabKey>('campaigns');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [banner, setBanner] = useState<string | null>(null);

  const [overview, setOverview] = useState<OverviewResponse | null>(null);
  const [campaigns, setCampaigns] = useState<BroadcastCampaign[]>([]);
  const [campaignStatusFilter, setCampaignStatusFilter] = useState<string>('');
  const [audiences, setAudiences] = useState<SavedAudience[]>([]);
  const [templates, setTemplates] = useState<BroadcastTemplate[]>([]);
  const ROSTER_PAGE_SIZE = 50;
  const [contacts, setContacts] = useState<BroadcastContact[]>([]);
  const [contactsTotal, setContactsTotal] = useState(0);
  const [contactPage, setContactPage] = useState(0);
  const [contactSearch, setContactSearch] = useState('');
  const [contactStatusFilter, setContactStatusFilter] = useState('');
  const [contactBranchFilter, setContactBranchFilter] = useState('');
  const [imports, setImports] = useState<ImportRecord[]>([]);
  const [optOuts, setOptOuts] = useState<OptOutEntry[]>([]);
  const [statusNotices, setStatusNotices] = useState<StatusNoticeRow[]>([]);
  const [reportPeriod, setReportPeriod] = useState<'all' | 'monthly' | 'yearly'>('all');
  const [reportData, setReportData] = useState<ReportResponse | null>(null);

  // Campaign Composer Modal state
  const [composerOpen, setComposerOpen] = useState(false);

  useEffect(() => {
    if (!canWrite) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get('new') === '1') {
      setActiveTab('campaigns');
      setComposerOpen(true);
      params.delete('new');
      const next = params.toString();
      window.history.replaceState(null, '', `${window.location.pathname}${next ? `?${next}` : ''}`);
    }
  }, [canWrite]);
  const [cmpTitle, setCmpTitle] = useState('');
  const [cmpCategory, setCmpCategory] = useState<CategoryKey>('announcements');
  const [cmpChannels, setCmpChannels] = useState<ChannelKey[]>(['portal', 'sms']);
  const [cmpAudienceMode, setCmpAudienceMode] = useState<'saved' | 'custom'>('saved');
  const [cmpAudienceId, setCmpAudienceId] = useState<number | ''>('');
  const [cmpLogic, setCmpLogic] = useState<'AND' | 'OR'>('AND');
  const [cmpRules, setCmpRules] = useState<AudienceRule[]>([
    { field: 'membership_status', operator: 'equals', value: 'active' },
  ]);
  const [cmpSubject, setCmpSubject] = useState('');
  const [cmpPortalBody, setCmpPortalBody] = useState('');
  const [cmpSmsBody, setCmpSmsBody] = useState('');
  const [cmpEmailBody, setCmpEmailBody] = useState('');
  const [cmpScheduledAt, setCmpScheduledAt] = useState('');
  const [cmpPreview, setCmpPreview] = useState<AudiencePreview | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Campaign Detail / Test Send / Reject Modals
  const [detailCampaign, setDetailCampaign] = useState<CampaignDetailResponse | null>(null);
  const [testSendTarget, setTestSendTarget] = useState<BroadcastCampaign | null>(null);
  const [testMobile, setTestMobile] = useState('+639171234567');
  const [testEmail, setTestEmail] = useState(user?.email || '');
  const [testSendResults, setTestSendResults] = useState<
    Array<{ channel: string; target: string; status: string; note: string }>
  >([]);
  const [rejectTarget, setRejectTarget] = useState<BroadcastCampaign | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Status Notice form
  const [noticeContactId, setNoticeContactId] = useState<number | ''>('');
  const [pickedNoticeContact, setPickedNoticeContact] = useState<BroadcastContactOptionMeta | null>(null);
  const [noticeTemplateId, setNoticeTemplateId] = useState<number | ''>('');
  const [noticeChannels, setNoticeChannels] = useState<ChannelKey[]>(['portal', 'sms']);

  // Audience Builder state
  const [builderLogic, setBuilderLogic] = useState<'AND' | 'OR'>('AND');
  const [builderRules, setBuilderRules] = useState<AudienceRule[]>([
    { field: 'membership_status', operator: 'equals', value: 'active' },
  ]);
  const [builderPreview, setBuilderPreview] = useState<AudiencePreview | null>(null);
  const [newAudienceName, setNewAudienceName] = useState('');
  const [newAudienceDesc, setNewAudienceDesc] = useState('');

  // CSV / Excel Import Wizard state
  const [importOpen, setImportOpen] = useState(false);
  const [importFile, setImportFile] = useState<File | null>(null);
  const [importPreview, setImportPreview] = useState<{
    filename: string;
    totalRows: number;
    headers: string[];
    suggestedMapping: Record<string, string>;
    sampleRows: Array<Record<string, unknown>>;
  } | null>(null);
  const [importMapping, setImportMapping] = useState<Record<string, string>>({});
  const [activeJob, setActiveJob] = useState<{
    id: string;
    label: string;
    processed: number;
    total: number;
    percent: number;
    status: 'queued' | 'running' | 'completed' | 'failed';
  } | null>(null);

  // Permanent Opt-Out form state
  const [optContactId, setOptContactId] = useState<number | ''>('');
  const [optMobile, setOptMobile] = useState('');
  const [optEmail, setOptEmail] = useState('');
  const [optCategory, setOptCategory] = useState<string>('promotions');
  const [optChannel, setOptChannel] = useState<string>('all');
  const [optReason, setOptReason] = useState('');

  const loadCoreData = useCallback(async () => {
    setError(null);
    try {
      const [ov, cmpRes, audRes, tplRes] = await Promise.all([
        apiGet<OverviewResponse>('/api/broadcasts/overview'),
        apiGet<{ campaigns: BroadcastCampaign[] }>(
          `/api/broadcasts/campaigns${campaignStatusFilter ? `?status=${encodeURIComponent(campaignStatusFilter)}` : ''}`
        ),
        apiGet<{ audiences: SavedAudience[] }>('/api/broadcasts/audiences'),
        apiGet<{ templates: BroadcastTemplate[] }>('/api/broadcasts/templates'),
      ]);
      setOverview(ov);
      setCampaigns(cmpRes.campaigns);
      setAudiences(audRes.audiences);
      setTemplates(tplRes.templates);

      if (audRes.audiences.length > 0 && cmpAudienceId === '') {
        setCmpAudienceId(audRes.audiences[0].id);
      }
      const noticeTpls = tplRes.templates.filter((t) => t.template_type === 'status_notice' && t.is_approved === 1);
      if (noticeTpls.length > 0 && noticeTemplateId === '') {
        setNoticeTemplateId(noticeTpls[0].id);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load Member Broadcasts module.');
    } finally {
      setLoading(false);
    }
  }, [campaignStatusFilter, cmpAudienceId, noticeTemplateId]);

  useEffect(() => {
    void loadCoreData();
  }, [loadCoreData]);

  // Reset roster pagination whenever filters change
  useEffect(() => {
    setContactPage(0);
  }, [contactSearch, contactStatusFilter, contactBranchFilter]);

  // Paginated server-backed roster loader (50 per page)
  const loadFilteredContacts = useCallback(async () => {
    const params = new URLSearchParams();
    params.set('limit', String(ROSTER_PAGE_SIZE));
    params.set('offset', String(contactPage * ROSTER_PAGE_SIZE));
    if (contactSearch.trim()) params.set('q', contactSearch.trim());
    if (contactStatusFilter) params.set('status', contactStatusFilter);
    if (contactBranchFilter) params.set('branch', contactBranchFilter);
    try {
      const res = await apiGet<{ contacts: BroadcastContact[]; total: number }>(
        `/api/broadcasts/contacts?${params.toString()}`
      );
      setContacts(res.contacts);
      setContactsTotal(res.total);
    } catch {
      // keep existing
    }
  }, [contactPage, contactSearch, contactStatusFilter, contactBranchFilter]);

  const loadImports = useCallback(async () => {
    try {
      const impRes = await apiGet<{ imports: ImportRecord[] }>('/api/broadcasts/imports');
      setImports(impRes.imports);
    } catch {
      // keep existing
    }
  }, []);

  const loadOptOuts = useCallback(async () => {
    try {
      const optRes = await apiGet<{ optOuts: OptOutEntry[] }>('/api/broadcasts/opt-outs');
      setOptOuts(optRes.optOuts);
    } catch {
      // keep existing
    }
  }, []);

  const loadStatusNotices = useCallback(async () => {
    try {
      const snRes = await apiGet<{ notices: StatusNoticeRow[] }>('/api/broadcasts/status-notices');
      setStatusNotices(snRes.notices);
    } catch {
      // keep existing
    }
  }, []);

  // Lazy-load tab datasets only when their tab is active
  useEffect(() => {
    if (activeTab === 'roster') {
      const timer = window.setTimeout(() => {
        void loadFilteredContacts();
      }, 160);
      return () => window.clearTimeout(timer);
    }
  }, [activeTab, loadFilteredContacts]);

  useEffect(() => {
    if (activeTab === 'roster') void loadImports();
    if (activeTab === 'opt_outs') void loadOptOuts();
    if (activeTab === 'status_notices') void loadStatusNotices();
  }, [activeTab, loadImports, loadOptOuts, loadStatusNotices]);

  // Load reports when Reports tab or period changes
  const loadReports = useCallback(async () => {
    try {
      const res = await apiGet<ReportResponse>(`/api/broadcasts/reports?period=${encodeURIComponent(reportPeriod)}`);
      setReportData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load broadcast reports.');
    }
  }, [reportPeriod]);

  useEffect(() => {
    if (activeTab === 'reports') {
      void loadReports();
    }
  }, [activeTab, loadReports]);

  // Live preview for Audience Builder tab
  useEffect(() => {
    if (activeTab !== 'audiences') return;
    const timer = window.setTimeout(() => {
      apiPost<AudiencePreview>('/api/broadcasts/audiences/preview', {
        logic: builderLogic,
        rules: builderRules,
        category: 'announcements',
        channels: ['portal', 'sms', 'email'],
      })
        .then(setBuilderPreview)
        .catch(() => {});
    }, 180);
    return () => window.clearTimeout(timer);
  }, [activeTab, builderLogic, builderRules]);

  // Live preview inside Campaign Composer modal
  useEffect(() => {
    if (!composerOpen) return;
    const selectedSaved =
      cmpAudienceMode === 'saved' ? audiences.find((a) => a.id === cmpAudienceId) : undefined;
    const logic = selectedSaved ? selectedSaved.logic_operator : cmpLogic;
    const rules = selectedSaved ? selectedSaved.rules : cmpRules;
    const channels = cmpChannels.length > 0 ? cmpChannels : (['portal'] as ChannelKey[]);

    const timer = window.setTimeout(() => {
      apiPost<AudiencePreview>('/api/broadcasts/audiences/preview', {
        logic,
        rules,
        category: cmpCategory,
        channels,
        smsBody: cmpSmsBody,
      })
        .then(setCmpPreview)
        .catch(() => {});
    }, 180);
    return () => window.clearTimeout(timer);
  }, [
    composerOpen,
    cmpAudienceMode,
    cmpAudienceId,
    cmpLogic,
    cmpRules,
    cmpCategory,
    cmpChannels,
    cmpSmsBody,
    audiences,
  ]);

  const campaignTemplates = useMemo(
    () => templates.filter((t) => t.template_type === 'campaign'),
    [templates]
  );
  const statusNoticeTemplates = useMemo(
    () => templates.filter((t) => t.template_type === 'status_notice' && t.is_approved === 1),
    [templates]
  );

  const selectedNoticeContact = useMemo(
    () => pickedNoticeContact || contacts.find((c) => c.id === noticeContactId) || null,
    [pickedNoticeContact, contacts, noticeContactId]
  );
  const selectedNoticeTemplate = useMemo(
    () => statusNoticeTemplates.find((t) => t.id === noticeTemplateId) || null,
    [statusNoticeTemplates, noticeTemplateId]
  );

  const toggleChannel = (
    list: ChannelKey[],
    setter: React.Dispatch<React.SetStateAction<ChannelKey[]>>,
    ch: ChannelKey
  ) => {
    if (list.includes(ch)) {
      if (list.length === 1) return; // keep at least 1
      setter(list.filter((c) => c !== ch));
    } else {
      setter([...list, ch]);
    }
  };

  const applyCampaignTemplate = (tplIdStr: string) => {
    const tpl = campaignTemplates.find((t) => t.id === Number(tplIdStr));
    if (!tpl) return;
    setCmpCategory(tpl.category);
    setCmpSubject(tpl.subject);
    setCmpSmsBody(tpl.sms_body);
    setCmpEmailBody(tpl.email_body);
    setCmpPortalBody(tpl.portal_body);
    if (!cmpTitle.trim()) setCmpTitle(tpl.name);
  };

  const handleCreateCampaign = async (submitForApproval: boolean) => {
    setError(null);
    setBanner(null);
    setSubmitting(true);
    try {
      const payload = {
        title: cmpTitle.trim(),
        category: cmpCategory,
        audienceId: cmpAudienceMode === 'saved' && cmpAudienceId ? Number(cmpAudienceId) : null,
        audienceLogic: cmpLogic,
        audienceRules: cmpAudienceMode === 'custom' ? cmpRules : [],
        channels: cmpChannels,
        subject: cmpSubject.trim(),
        smsBody: cmpSmsBody.trim(),
        emailBody: cmpEmailBody.trim(),
        portalBody: cmpPortalBody.trim(),
        scheduledAt: cmpScheduledAt.trim() || null,
        submitForApproval,
      };
      const res = await apiPost<{ campaignCode: string; status: string }>('/api/broadcasts/campaigns', payload);
      setComposerOpen(false);
      setCmpTitle('');
      setCmpSubject('');
      setCmpSmsBody('');
      setCmpEmailBody('');
      setCmpPortalBody('');
      setCmpScheduledAt('');
      setBanner(
        `Campaign ${res.campaignCode} saved with status "${res.status.replace(/_/g, ' ')}".`
      );
      await loadCoreData();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to create campaign.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleInspectCampaign = async (id: number) => {
    setError(null);
    try {
      const data = await apiGet<CampaignDetailResponse>(`/api/broadcasts/campaigns/${id}`);
      setDetailCampaign(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Unable to load campaign details.');
    }
  };

  const pollBackgroundJob = useCallback(
    async <T,>(jobId: string, label: string, initialTotal: number): Promise<T> => {
      setActiveJob({
        id: jobId,
        label,
        processed: 0,
        total: initialTotal,
        percent: initialTotal === 0 ? 100 : 0,
        status: 'queued',
      });
      while (true) {
        const res = await apiGet<{
          job: {
            id: string;
            status: 'queued' | 'running' | 'completed' | 'failed';
            processed: number;
            total: number;
            percent: number;
            result?: T;
            error?: string;
          };
        }>(`/api/broadcasts/jobs/${encodeURIComponent(jobId)}`, { fresh: true });
        const job = res.job;
        setActiveJob({
          id: job.id,
          label,
          processed: job.processed,
          total: job.total,
          percent: job.percent,
          status: job.status,
        });
        if (job.status === 'completed') {
          window.setTimeout(() => {
            setActiveJob((curr) => (curr?.id === job.id ? null : curr));
          }, 900);
          return job.result as T;
        }
        if (job.status === 'failed') {
          setActiveJob(null);
          throw new Error(job.error || `${label} failed.`);
        }
        await new Promise((resolve) => window.setTimeout(resolve, 250));
      }
    },
    []
  );

  const handleCampaignAction = async (
    campaign: BroadcastCampaign,
    action: 'submit' | 'approve' | 'send'
  ) => {
    setError(null);
    setBanner(null);
    try {
      if (action === 'submit') {
        await apiPost(`/api/broadcasts/campaigns/${campaign.id}/submit`);
        setBanner(`Campaign ${campaign.campaign_code} submitted for maker-checker approval.`);
      } else if (action === 'approve') {
        const res = await apiPost<{ status: string }>(`/api/broadcasts/campaigns/${campaign.id}/approve`);
        setBanner(`Campaign ${campaign.campaign_code} approved (${res.status}).`);
      } else if (action === 'send') {
        const startRes = await apiPost<{
          jobId: string;
          totalRecipients: number;
        }>(`/api/broadcasts/campaigns/${campaign.id}/send?async=1`);
        const completed = await pollBackgroundJob<{
          summary: {
            portalDelivered: number;
            smsSent: number;
            smsUnconfigured: number;
            emailSent: number;
            emailUnconfigured: number;
            suppressedOptOut: number;
          };
        }>(startRes.jobId, `Dispatching ${campaign.campaign_code}`, startRes.totalRecipients);
        const s = completed.summary;
        setBanner(
          `Campaign ${campaign.campaign_code} dispatched: ${s.portalDelivered} Portal delivered, ${s.smsSent} SMS sent (${s.smsUnconfigured} awaiting SMS gateway), ${s.emailSent} Email sent (${s.emailUnconfigured} awaiting Email provider), ${s.suppressedOptOut} opt-outs suppressed.`
        );
      }
      await loadCoreData();
    } catch (e) {
      setError(e instanceof Error ? e.message : `Campaign ${action} failed.`);
    }
  };

  const handleRejectCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rejectTarget) return;
    setError(null);
    try {
      await apiPost(`/api/broadcasts/campaigns/${rejectTarget.id}/reject`, {
        reason: rejectReason.trim(),
      });
      setBanner(`Campaign ${rejectTarget.campaign_code} returned to creator with feedback.`);
      setRejectTarget(null);
      setRejectReason('');
      await loadCoreData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reject campaign.');
    }
  };

  const handleTestSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testSendTarget) return;
    setError(null);
    try {
      const res = await apiPost<{
        results: Array<{ channel: string; target: string; status: string; note: string }>;
      }>(`/api/broadcasts/campaigns/${testSendTarget.id}/test-send`, {
        testMobile: testMobile.trim(),
        testEmail: testEmail.trim(),
      });
      setTestSendResults(res.results);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Test send failed.');
    }
  };

  const handleSendStatusNotice = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!noticeContactId || !noticeTemplateId) return;
    setError(null);
    setBanner(null);
    setSubmitting(true);
    try {
      const res = await apiPost<{
        noticeCode: string;
        deliveryResults: Array<{ channel: string; status: string }>;
      }>('/api/broadcasts/status-notices', {
        contactId: Number(noticeContactId),
        templateId: Number(noticeTemplateId),
        channels: noticeChannels,
      });
      const summaryText = res.deliveryResults.map((r) => `${r.channel}: ${r.status}`).join(', ');
      setBanner(`Status Notice ${res.noticeCode} logged (${summaryText}).`);
      await Promise.all([loadCoreData(), loadStatusNotices()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to send status notice.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveAudience = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBanner(null);
    try {
      await apiPost('/api/broadcasts/audiences', {
        name: newAudienceName.trim(),
        description: newAudienceDesc.trim(),
        logic: builderLogic,
        rules: builderRules,
      });
      setNewAudienceName('');
      setNewAudienceDesc('');
      setBanner('Saved audience segment created and ready for campaign targeting.');
      await loadCoreData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save audience.');
    }
  };

  const handleDeleteAudience = async (id: number) => {
    const target = audiences.find((a) => a.id === id);
    const ok = await feedback.confirm({
      title: 'Delete Saved Audience',
      message: `Permanently delete saved audience segment${target ? ` "${target.name}"` : ''}? Existing campaigns already created will keep their snapshot, but this segment will no longer be selectable.`,
      confirmLabel: 'Delete Audience',
      tone: 'danger',
    });
    if (!ok) return;
    setError(null);
    try {
      await apiDelete(`/api/broadcasts/audiences/${id}`);
      setBanner('Saved audience deleted.');
      feedback.success('Saved audience segment deleted.');
      await loadCoreData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete audience.');
      feedback.error(err instanceof Error ? err.message : 'Unable to delete audience.');
    }
  };

  const handleSyncPortal = async () => {
    setError(null);
    setBanner(null);
    try {
      const res = await apiPost<{ inserted: number; updated: number }>('/api/broadcasts/contacts/sync-portal');
      setBanner(`Member Portal sync complete: ${res.inserted} newly linked, ${res.updated} updated.`);
      await Promise.all([loadCoreData(), loadFilteredContacts()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Portal sync failed.');
    }
  };

  const handleSelectImportFile = async (file: File) => {
    setError(null);
    setImportFile(file);
    const fd = new FormData();
    fd.append('file', file);
    try {
      const preview = await apiPost<{
        filename: string;
        totalRows: number;
        headers: string[];
        suggestedMapping: Record<string, string>;
        sampleRows: Array<Record<string, unknown>>;
      }>('/api/broadcasts/contacts/import/preview', fd);
      setImportPreview(preview);
      setImportMapping(preview.suggestedMapping || {});
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to inspect uploaded spreadsheet.');
      setImportFile(null);
      setImportPreview(null);
    }
  };

  const handleCommitImport = async () => {
    if (!importFile) return;
    setError(null);
    setBanner(null);
    setSubmitting(true);
    try {
      const filename = importFile.name;
      const fd = new FormData();
      fd.append('file', importFile);
      fd.append('fieldMapping', JSON.stringify(importMapping));
      const startRes = await apiPost<{ jobId: string; totalRows: number }>(
        '/api/broadcasts/contacts/import/commit?async=1',
        fd
      );
      setImportOpen(false);
      setImportFile(null);
      setImportPreview(null);
      setImportMapping({});
      const res = await pollBackgroundJob<{
        importCode: string;
        totalRows: number;
        importedCount: number;
        updatedCount: number;
        duplicateCount: number;
        invalidContactCount: number;
        permanentOptOutMatchesPreserved: number;
      }>(startRes.jobId, `Importing ${filename}`, startRes.totalRows);
      setBanner(
        `Import ${res.importCode} complete: ${res.importedCount} added, ${res.updatedCount} updated, ${res.duplicateCount} duplicates skipped, ${res.invalidContactCount} invalid contacts flagged, ${res.permanentOptOutMatchesPreserved} permanent opt-outs preserved.`
      );
      await Promise.all([loadCoreData(), loadFilteredContacts(), loadImports()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to commit member roster import.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRecordOptOut = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setBanner(null);
    try {
      await apiPost('/api/broadcasts/opt-outs', {
        contactId: optContactId ? Number(optContactId) : null,
        mobileNumber: optMobile.trim(),
        email: optEmail.trim(),
        category: optCategory,
        channel: optChannel,
        reason: optReason.trim(),
      });
      setOptContactId('');
      setOptMobile('');
      setOptEmail('');
      setOptReason('');
      setBanner('Permanent RA 10173 opt-out recorded. This suppression survives all future roster imports.');
      await Promise.all([loadCoreData(), loadOptOuts()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record opt-out.');
    }
  };

  const handleRemoveOptOut = async (id: number) => {
    const target = optOuts.find((o) => o.id === id);
    const label = target?.contact_name || target?.mobile_number || target?.email;
    const ok = await feedback.confirm({
      title: 'Remove Permanent RA 10173 Opt-Out',
      message: `Remove the permanent opt-out suppression${label ? ` for ${label}` : ''}? Only remove an opt-out when the member has provided verifiable re-consent.`,
      confirmLabel: 'Remove Opt-Out',
      tone: 'danger',
    });
    if (!ok) return;
    setError(null);
    try {
      await apiDelete(`/api/broadcasts/opt-outs/${id}`);
      setBanner('Opt-out entry removed by authorized approver.');
      feedback.success('Permanent opt-out entry removed.');
      await Promise.all([loadCoreData(), loadOptOuts()]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to remove opt-out.');
      feedback.error(err instanceof Error ? err.message : 'Unable to remove opt-out.');
    }
  };

  const handleExport = async (path: string) => {
    setError(null);
    try {
      const { blob, filename } = await apiDownloadBlob(path);
      triggerBlobDownload(blob, filename);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Export download failed.');
    }
  };

  const renderRuleRow = (
    rule: AudienceRule,
    index: number,
    rulesList: AudienceRule[],
    setRulesList: React.Dispatch<React.SetStateAction<AudienceRule[]>>
  ) => {
    const updateRule = (patch: Partial<AudienceRule>) => {
      setRulesList(rulesList.map((r, i) => (i === index ? { ...r, ...patch } : r)));
    };
    const removeRule = () => {
      if (rulesList.length <= 1) return;
      setRulesList(rulesList.filter((_, i) => i !== index));
    };

    return (
      <div
        key={index}
        className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2.5 rounded-md bg-link-surface-alt border border-link-border"
      >
        <div className="sm:col-span-4">
          <select
            className={inputClass}
            value={rule.field}
            onChange={(e) => {
              const nextField = e.target.value as AudienceRule['field'];
              setRulesList(
                rulesList.map((r, i) =>
                  i === index ? defaultRuleForField(nextField, overview?.filterOptions) : r
                )
              );
            }}
          >
            {RULE_FIELD_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="sm:col-span-7">
          {rule.field === 'membership_status' ? (
            <select
              className={inputClass}
              value={String(rule.value)}
              onChange={(e) => updateRule({ operator: 'equals', value: e.target.value })}
            >
              <option value="active">Active</option>
              <option value="pending">Pending</option>
              <option value="inactive">Inactive</option>
              <option value="retired">Retired</option>
              <option value="terminated">Terminated</option>
            </select>
          ) : rule.field === 'has_valid_mobile' ||
            rule.field === 'has_valid_email' ||
            rule.field === 'has_portal_account' ? (
            <select
              className={inputClass}
              value={String(rule.value)}
              onChange={(e) => updateRule({ operator: 'equals', value: e.target.value === 'true' })}
            >
              <option value="true">Yes (Available & Valid)</option>
              <option value="false">No (Missing / Invalid)</option>
            </select>
          ) : rule.field === 'joined_within_days' || rule.field === 'min_years_membership' ? (
            <input
              type="number"
              min={0}
              className={inputClass}
              value={Number(rule.value)}
              onChange={(e) =>
                updateRule({
                  operator: rule.field === 'joined_within_days' ? 'lte' : 'gte',
                  value: Number(e.target.value) || 0,
                })
              }
              placeholder={rule.field === 'joined_within_days' ? 'Days (e.g. 90)' : 'Years (e.g. 5)'}
            />
          ) : (
            <>
              <input
                type="text"
                list={`broadcast-rule-list-${rule.field}`}
                className={inputClass}
                value={String(rule.value)}
                onChange={(e) => updateRule({ operator: 'contains', value: e.target.value })}
                placeholder={`Enter ${rule.field.replace(/_/g, ' ')}...`}
              />
              <datalist id={`broadcast-rule-list-${rule.field}`}>
                {(rule.field === 'area_municipality'
                  ? overview?.filterOptions.areas || []
                  : rule.field === 'district'
                    ? overview?.filterOptions.districts || []
                    : overview?.filterOptions.branches || []
                ).map((item) => (
                  <option key={item} value={item} />
                ))}
              </datalist>
            </>
          )}
        </div>

        <div className="sm:col-span-1 flex justify-end">
          <button
            type="button"
            onClick={removeRule}
            disabled={rulesList.length <= 1}
            title="Remove rule"
            className="p-2 rounded text-link-text-muted hover:text-link-danger hover:bg-link-danger-bg disabled:opacity-30"
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  };

  if (loading) {
    return (
      <div className="space-y-5">
        <PageHeader
          title="Member Broadcasts & Targeted Campaigns"
          subtitle="Loading outbound campaigns, audience segments, and RA 10173 suppression registry..."
        />
        <Panel>
          <LoadingRows rows={6} />
        </Panel>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Member Broadcasts & Targeted Campaigns"
        subtitle="Multi-channel cooperative outreach across Member Portal, SMS (PhilSMS / M360), and Email with AND/OR audience targeting, maker-checker approval, and permanent RA 10173 opt-out compliance."
        actions={
          <>
            {canWrite && (
              <button
                type="button"
                onClick={() => {
                  setImportOpen(true);
                  setImportFile(null);
                  setImportPreview(null);
                }}
                className={secondaryBtnClass}
              >
                <Upload className="w-4 h-4" />
                Import Roster
              </button>
            )}
            {canWrite && (
              <button
                type="button"
                onClick={() => setComposerOpen(true)}
                className={primaryBtnClass}
              >
                <Plus className="w-4 h-4" />
                New Broadcast Campaign
              </button>
            )}
          </>
        }
      />

      {error && <ErrorBanner message={error} onRetry={() => void loadCoreData()} />}
      {banner && (
        <div className="px-4 py-3 rounded-lg bg-link-tint border border-link-tint-border text-sm text-link-deep flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0 text-link-deep" />
            <span>{banner}</span>
          </div>
          <button
            type="button"
            onClick={() => setBanner(null)}
            className="text-xs font-medium text-link-deep hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}
      {activeJob && (
        <div className="px-4 py-3 rounded-lg bg-link-surface border border-link-tint-border space-y-2">
          <div className="flex items-center justify-between gap-3 text-xs">
            <span className="font-medium text-link-text-strong">
              {activeJob.label} —{' '}
              <span className="text-link-deep">
                {activeJob.status === 'completed' ? 'Completed' : 'Processing in background'}
              </span>
            </span>
            <span className="font-mono tabular-nums text-link-text-muted">
              {activeJob.processed.toLocaleString()} / {activeJob.total.toLocaleString()} ({activeJob.percent}%)
            </span>
          </div>
          <div className="h-2 rounded-full bg-link-border-subtle overflow-hidden">
            <div
              className="h-full rounded-full bg-link-accent-bg transition-all duration-200"
              style={{ width: `${activeJob.percent}%` }}
            />
          </div>
        </div>
      )}

      {/* KPI Summary Strip */}
      {overview && (
        <>
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
            <div className="bg-link-surface border border-link-border rounded-lg p-3.5">
              <p className="text-xs text-link-text-muted">Member Roster</p>
              <p className="text-2xl font-semibold text-link-text-strong tabular-nums mt-1">
                {overview.stats.totalContacts}
              </p>
              <p className="text-[11px] text-link-text-muted mt-0.5">
                {overview.stats.activeContacts} active · {overview.stats.portalLinkedContacts} Portal
              </p>
            </div>
            <div className="bg-link-surface border border-link-border rounded-lg p-3.5">
              <p className="text-xs text-link-text-muted">Pending Approval</p>
              <p className="text-2xl font-semibold text-link-warning tabular-nums mt-1">
                {overview.stats.pendingApprovalCampaigns}
              </p>
              <p className="text-[11px] text-link-text-muted mt-0.5">Maker-checker queue</p>
            </div>
            <div className="bg-link-surface border border-link-border rounded-lg p-3.5">
              <p className="text-xs text-link-text-muted">Dispatched Campaigns</p>
              <p className="text-2xl font-semibold text-link-deep tabular-nums mt-1">
                {overview.stats.sentCampaigns}
              </p>
              <p className="text-[11px] text-link-text-muted mt-0.5">
                {overview.stats.totalCampaigns} total created
              </p>
            </div>
            <div className="bg-link-surface border border-link-border rounded-lg p-3.5">
              <p className="text-xs text-link-text-muted">Portal Delivered</p>
              <p className="text-2xl font-semibold text-link-text-strong tabular-nums mt-1">
                {overview.stats.portalDelivered}
              </p>
              <p className="text-[11px] text-link-text-muted mt-0.5">Zero SMS fee · Instant</p>
            </div>
            <div className="bg-link-surface border border-link-border rounded-lg p-3.5">
              <p className="text-xs text-link-text-muted">SMS Spend Tracked</p>
              <p className="text-2xl font-semibold text-link-text-strong tabular-nums mt-1">
                ₱{Number(overview.stats.smsSpendPhp || 0).toFixed(2)}
              </p>
              <p className="text-[11px] text-link-text-muted mt-0.5">
                {overview.stats.smsSegmentsSent} seg · ₱{overview.smsUnitCostPhp.toFixed(2)}/seg
              </p>
            </div>
            <div className="bg-link-surface border border-link-border rounded-lg p-3.5">
              <p className="text-xs text-link-text-muted">Permanent Opt-Outs</p>
              <p className="text-2xl font-semibold text-link-danger tabular-nums mt-1">
                {overview.stats.permanentOptOuts}
              </p>
              <p className="text-[11px] text-link-text-muted mt-0.5">RA 10173 protected</p>
            </div>
          </div>

          {/* Honest Channel Readiness Strip */}
          <div className="bg-link-surface border border-link-border rounded-lg px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex flex-wrap items-center gap-4">
              <span className="inline-flex items-center gap-1.5 text-link-text-strong">
                <Bell className="w-3.5 h-3.5 text-link-deep" />
                <strong>Portal:</strong>
                <span className="text-link-deep font-medium">{overview.providers.portal.label}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 text-link-text">
                <Smartphone className="w-3.5 h-3.5 text-link-text-muted" />
                <strong>SMS:</strong>
                <span>{overview.providers.sms.label}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 text-link-text">
                <Mail className="w-3.5 h-3.5 text-link-text-muted" />
                <strong>Email:</strong>
                <span>{overview.providers.email.label}</span>
              </span>
            </div>
            {!canWrite && (
              <span className="text-[11px] font-medium text-link-text-muted">
                Read-Only Auditor View
              </span>
            )}
          </div>
        </>
      )}

      {/* Navigation Tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-link-border pb-2">
        {(
          [
            { key: 'campaigns', label: 'Campaigns', icon: Megaphone, count: campaigns.length },
            {
              key: 'status_notices',
              label: 'Status Notices',
              icon: Bell,
              count: statusNotices.length || overview?.stats.statusNoticesSent || 0,
            },
            { key: 'audiences', label: 'Audience Builder', icon: Filter, count: audiences.length },
            {
              key: 'roster',
              label: 'Member Roster & Import',
              icon: Users,
              count: contactsTotal || overview?.stats.totalContacts || 0,
            },
            {
              key: 'opt_outs',
              label: 'Opt-Out & Suppression',
              icon: Ban,
              count: optOuts.length || overview?.stats.permanentOptOuts || 0,
            },
            { key: 'reports', label: 'Reports & SMS Cost', icon: BarChart3 },
          ] as Array<{
            key: TabKey;
            label: string;
            icon: React.ComponentType<{ className?: string }>;
            count?: number;
          }>
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              onClick={() => setActiveTab(tab.key)}
              className={`inline-flex items-center gap-2 px-3.5 py-2 text-xs font-medium rounded-md transition-colors ${
                active
                  ? 'bg-link-accent-bg text-white'
                  : 'bg-link-surface text-link-text border border-link-border hover:bg-link-surface-hover'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{tab.label}</span>
              {tab.count !== undefined && (
                <span
                  className={`font-mono text-[11px] px-1.5 py-0.5 rounded ${
                    active ? 'bg-white/20 text-white' : 'bg-link-canvas text-link-text'
                  }`}
                >
                  {tab.count}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* ===================== TAB 1: CAMPAIGNS ===================== */}
      {activeTab === 'campaigns' && (
        <Panel
          title="Outbound Broadcast Campaigns"
          subtitle="Draft, test-send, approve (separate maker & checker), schedule, and dispatch member announcements."
          action={
            <select
              value={campaignStatusFilter}
              onChange={(e) => setCampaignStatusFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-link-surface border border-link-border-strong rounded-md text-link-text-strong"
            >
              <option value="">All Statuses</option>
              <option value="draft">Draft</option>
              <option value="pending_approval">Pending Approval</option>
              <option value="approved">Approved</option>
              <option value="scheduled">Scheduled</option>
              <option value="sent">Sent</option>
              <option value="rejected">Rejected</option>
            </select>
          }
        >
          {campaigns.length === 0 ? (
            <EmptyState
              title="No Broadcast Campaigns Yet"
              description="Create your first targeted campaign with live SMS cost estimation, mobile preview, and maker-checker approval."
              action={
                canWrite ? (
                  <button
                    type="button"
                    onClick={() => setComposerOpen(true)}
                    className={primaryBtnClass}
                  >
                    <Plus className="w-4 h-4" />
                    New Broadcast Campaign
                  </button>
                ) : undefined
              }
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-link-border text-link-text-muted font-semibold">
                    <th className="py-2.5 pr-3">Campaign</th>
                    <th className="py-2.5 px-3">Channels</th>
                    <th className="py-2.5 px-3">Audience & Est. Cost</th>
                    <th className="py-2.5 px-3">Maker / Checker</th>
                    <th className="py-2.5 px-3">Status</th>
                    <th className="py-2.5 pl-3 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-link-border-subtle">
                  {campaigns.map((c) => {
                    const chs = parseChannels(c.channels_json);
                    const isSelfCreator = user?.id === c.creator_id;
                    return (
                      <tr key={c.id} className="hover:bg-link-surface-hover align-top">
                        <td className="py-3 pr-3">
                          <div className="font-mono text-[11px] text-link-text-muted">{c.campaign_code}</div>
                          <div className="font-semibold text-link-text-strong mt-0.5">{c.title}</div>
                          <div className="text-[11px] text-link-text-muted mt-0.5">
                            {CATEGORY_LABELS[c.category] || c.category}
                            {c.scheduled_at ? ` · Scheduled ${formatDateTime(c.scheduled_at)}` : ''}
                          </div>
                          {c.rejection_reason && (
                            <p className="text-[11px] text-link-danger mt-1">
                              Returned: {c.rejection_reason}
                            </p>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <div className="flex flex-wrap gap-1">
                            {chs.map((ch) => (
                              <span
                                key={ch}
                                className="px-2 py-0.5 rounded bg-link-canvas border border-link-border-strong text-[11px] font-medium uppercase text-link-text"
                              >
                                {ch}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <div className="font-medium text-link-text-strong">
                            {c.audience_name || `Custom (${c.audience_logic})`}
                          </div>
                          <div className="text-[11px] text-link-text-muted tabular-nums mt-0.5">
                            Est. {c.estimated_recipients} recipients · SMS est. ₱
                            {Number(c.estimated_sms_cost_php || 0).toFixed(2)}
                          </div>
                          {c.status === 'sent' && (
                            <div className="text-[11px] text-link-deep tabular-nums mt-0.5">
                              {c.delivered_count || 0} delivered · {c.suppressed_count || 0} opt-out suppressed
                            </div>
                          )}
                        </td>
                        <td className="py-3 px-3">
                          <div className="text-link-text-strong">Maker: {c.creator_name}</div>
                          <div className="text-[11px] text-link-text-muted mt-0.5">
                            Checker: {c.approver_name || 'Pending'}
                          </div>
                        </td>
                        <td className="py-3 px-3">
                          <StatusIndicator status={c.status} />
                        </td>
                        <td className="py-3 pl-3 text-right">
                          <div className="flex flex-wrap justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleInspectCampaign(c.id)}
                              className="px-2.5 py-1 rounded border border-link-border-strong bg-link-surface hover:bg-link-surface-hover text-link-text inline-flex items-center gap-1"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              Inspect
                            </button>
                            {canWrite && c.status !== 'sent' && (
                              <button
                                type="button"
                                onClick={() => {
                                  setTestSendTarget(c);
                                  setTestSendResults([]);
                                }}
                                className="px-2.5 py-1 rounded border border-link-border-strong bg-link-surface hover:bg-link-surface-hover text-link-text"
                              >
                                Test Send
                              </button>
                            )}
                            {canWrite && (c.status === 'draft' || c.status === 'rejected') && (
                              <button
                                type="button"
                                onClick={() => void handleCampaignAction(c, 'submit')}
                                className="px-2.5 py-1 rounded bg-link-accent-bg text-white hover:bg-link-accent-hover"
                              >
                                Submit
                              </button>
                            )}
                            {canApprove && c.status === 'pending_approval' && (
                              <>
                                <button
                                  type="button"
                                  disabled={isSelfCreator}
                                  title={
                                    isSelfCreator
                                      ? 'Separation of duties: another approver must review your campaign'
                                      : 'Approve campaign'
                                  }
                                  onClick={() => void handleCampaignAction(c, 'approve')}
                                  className="px-2.5 py-1 rounded bg-link-accent-bg text-white hover:bg-link-accent-hover disabled:opacity-40"
                                >
                                  Approve
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setRejectTarget(c);
                                    setRejectReason('');
                                  }}
                                  className="px-2.5 py-1 rounded border border-link-danger-border bg-link-danger-bg text-link-danger hover:bg-link-danger-bg"
                                >
                                  Reject
                                </button>
                              </>
                            )}
                            {canApprove && (c.status === 'approved' || c.status === 'scheduled') && (
                              <button
                                type="button"
                                onClick={() => void handleCampaignAction(c, 'send')}
                                className="px-2.5 py-1 rounded bg-[#1D4ED8] text-white hover:bg-[#1E40AF] inline-flex items-center gap-1"
                              >
                                <Send className="w-3.5 h-3.5" />
                                Dispatch Now
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Panel>
      )}

      {/* ===================== TAB 2: INDIVIDUAL STATUS NOTICES ===================== */}
      {activeTab === 'status_notices' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5">
            <Panel
              title="Send Pre-Approved Status Notice"
              subtitle="Privacy-safe member alerts with zero sensitive loan balances or financial figures exposed."
            >
              {!canWrite ? (
                <p className="text-xs text-link-text-muted">
                  Your role has read-only access to status notice audit logs.
                </p>
              ) : (
                <form onSubmit={(e) => void handleSendStatusNotice(e)} className="space-y-4">
                  <div>
                    <label className={labelClass}>Member Recipient</label>
                    <MemberContactPicker
                      required
                      value={noticeContactId}
                      selectedLabel={
                        selectedNoticeContact
                          ? `${selectedNoticeContact.full_name}${selectedNoticeContact.membership_number ? ` (${selectedNoticeContact.membership_number})` : ''}`
                          : ''
                      }
                      onChange={(contact) => {
                        setNoticeContactId(contact ? contact.id : '');
                        setPickedNoticeContact(contact);
                      }}
                      placeholder="Search member by name, ref #, mobile, or branch..."
                    />
                  </div>

                  <div>
                    <label className={labelClass}>Pre-Approved Template</label>
                    <select
                      required
                      className={inputClass}
                      value={noticeTemplateId}
                      onChange={(e) => setNoticeTemplateId(Number(e.target.value))}
                    >
                      {statusNoticeTemplates.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name} ({t.code})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className={labelClass}>Delivery Channels</label>
                    <div className="flex flex-wrap gap-3 text-xs">
                      {(['portal', 'sms', 'email'] as ChannelKey[]).map((ch) => (
                        <label
                          key={ch}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border border-link-border-strong bg-link-surface-alt cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={noticeChannels.includes(ch)}
                            onChange={() => toggleChannel(noticeChannels, setNoticeChannels, ch)}
                          />
                          <span className="uppercase font-medium">{ch}</span>
                        </label>
                      ))}
                    </div>
                  </div>

                  {selectedNoticeTemplate && (
                    <div className="p-3 rounded-md bg-link-tint border border-link-tint-border space-y-1.5">
                      <p className="text-[11px] font-semibold text-link-deep">
                        Rendered Privacy-Safe Message Preview
                      </p>
                      <p className="text-xs text-link-text-strong leading-relaxed">
                        {(selectedNoticeTemplate.portal_body || selectedNoticeTemplate.sms_body).replace(
                          /\{\{member_name\}\}/g,
                          selectedNoticeContact?.full_name || 'Member'
                        )}
                      </p>
                    </div>
                  )}

                  <button
                    type="submit"
                    disabled={submitting || !noticeContactId || !noticeTemplateId}
                    className={`${primaryBtnClass} w-full`}
                  >
                    <Send className="w-4 h-4" />
                    Send Pre-Approved Status Notice
                  </button>
                </form>
              )}
            </Panel>
          </div>

          <div className="lg:col-span-7">
            <Panel
              title="Individual Status Notice Audit Log"
              subtitle="Every status notice sent is permanently logged by staff sender, template, channel, and timestamp."
            >
              {statusNotices.length === 0 ? (
                <EmptyState
                  title="No Status Notices Logged"
                  description="Send a pre-approved privacy-safe notice to notify a member about loan release, document pickup, or membership updates."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-link-border text-link-text-muted font-semibold">
                        <th className="py-2 pr-3">Code & Date</th>
                        <th className="py-2 px-3">Member</th>
                        <th className="py-2 px-3">Notice & Channels</th>
                        <th className="py-2 pl-3">Sent By</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-link-border-subtle">
                      {statusNotices.map((sn) => (
                        <tr key={sn.id} className="align-top">
                          <td className="py-2.5 pr-3">
                            <div className="font-mono text-[11px] font-medium text-link-text-strong">
                              {sn.notice_code}
                            </div>
                            <div className="text-[11px] text-link-text-muted">
                              {formatDateTime(sn.created_at)}
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-medium text-link-text-strong">{sn.member_name}</div>
                            <div className="font-mono text-[11px] text-link-text-muted">
                              {sn.membership_number || '—'}
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-medium text-link-text-strong">{sn.notice_label}</div>
                            <div className="flex flex-wrap gap-1 mt-1">
                              {parseChannels(sn.channels_json).map((ch) => (
                                <span
                                  key={ch}
                                  className="px-1.5 py-0.5 rounded bg-link-canvas text-[10px] uppercase font-medium"
                                >
                                  {ch}
                                </span>
                              ))}
                            </div>
                          </td>
                          <td className="py-2.5 pl-3 text-link-text">{sn.sent_by_name}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          </div>
        </div>
      )}

      {/* ===================== TAB 3: AUDIENCE BUILDER ===================== */}
      {activeTab === 'audiences' && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <div className="lg:col-span-7">
              <Panel
                title="Flexible AND / OR Audience Segment Builder"
                subtitle="Filter members by status, municipality, district, branch, tenure, and contact readiness with automatic deduplication."
                action={
                  <div className="inline-flex rounded-md border border-link-border-strong overflow-hidden text-xs">
                    <button
                      type="button"
                      onClick={() => setBuilderLogic('AND')}
                      className={`px-3 py-1 font-medium ${
                        builderLogic === 'AND' ? 'bg-link-accent-bg text-white' : 'bg-link-surface text-link-text'
                      }`}
                    >
                      Match ALL (AND)
                    </button>
                    <button
                      type="button"
                      onClick={() => setBuilderLogic('OR')}
                      className={`px-3 py-1 font-medium ${
                        builderLogic === 'OR' ? 'bg-link-accent-bg text-white' : 'bg-link-surface text-link-text'
                      }`}
                    >
                      Match ANY (OR)
                    </button>
                  </div>
                }
              >
                <div className="space-y-2.5">
                  {builderRules.map((rule, idx) =>
                    renderRuleRow(rule, idx, builderRules, setBuilderRules)
                  )}
                  <button
                    type="button"
                    onClick={() =>
                      setBuilderRules([
                        ...builderRules,
                        defaultRuleForField('branch', overview?.filterOptions),
                      ])
                    }
                    className={secondaryBtnClass}
                  >
                    <Plus className="w-4 h-4" />
                    Add Filter Rule
                  </button>
                </div>

                {canWrite && (
                  <form
                    onSubmit={(e) => void handleSaveAudience(e)}
                    className="mt-5 pt-4 border-t border-link-border-subtle grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
                  >
                    <div className="sm:col-span-5">
                      <label className={labelClass}>Save Segment Name</label>
                      <input
                        required
                        className={inputClass}
                        value={newAudienceName}
                        onChange={(e) => setNewAudienceName(e.target.value)}
                        placeholder="e.g., Lucena Active Teachers 5+ Yrs"
                      />
                    </div>
                    <div className="sm:col-span-4">
                      <label className={labelClass}>Description</label>
                      <input
                        className={inputClass}
                        value={newAudienceDesc}
                        onChange={(e) => setNewAudienceDesc(e.target.value)}
                        placeholder="Optional targeting note"
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <button type="submit" className={`${primaryBtnClass} w-full`}>
                        Save Audience
                      </button>
                    </div>
                  </form>
                )}
              </Panel>
            </div>

            <div className="lg:col-span-5">
              <Panel
                title="Live Deduplicated Recipient Preview"
                subtitle="Automatically excludes duplicates and permanent RA 10173 opt-outs."
              >
                {builderPreview ? (
                  <div className="space-y-4">
                    <div className="grid grid-cols-2 gap-2.5">
                      <div className="p-3 rounded-md bg-link-tint border border-link-tint-border">
                        <p className="text-[11px] text-link-deep font-medium">Deduplicated Members</p>
                        <p className="text-2xl font-semibold text-link-text-strong tabular-nums">
                          {builderPreview.deduplicatedCount}
                        </p>
                      </div>
                      <div className="p-3 rounded-md bg-link-surface-alt border border-link-border">
                        <p className="text-[11px] text-link-text-muted font-medium">Opt-Outs Suppressed</p>
                        <p className="text-2xl font-semibold text-link-danger tabular-nums">
                          {builderPreview.suppressedOptOut}
                        </p>
                      </div>
                    </div>
                    <div className="grid grid-cols-3 gap-2 text-center text-xs">
                      <div className="p-2 rounded border border-link-border">
                        <div className="font-semibold text-link-text-strong tabular-nums">
                          {builderPreview.portalEligible}
                        </div>
                        <div className="text-[11px] text-link-text-muted">Portal Ready</div>
                      </div>
                      <div className="p-2 rounded border border-link-border">
                        <div className="font-semibold text-link-text-strong tabular-nums">
                          {builderPreview.smsEligible}
                        </div>
                        <div className="text-[11px] text-link-text-muted">SMS Valid</div>
                      </div>
                      <div className="p-2 rounded border border-link-border">
                        <div className="font-semibold text-link-text-strong tabular-nums">
                          {builderPreview.emailEligible}
                        </div>
                        <div className="text-[11px] text-link-text-muted">Email Valid</div>
                      </div>
                    </div>

                    {builderPreview.sampleRecipients.length > 0 && (
                      <div>
                        <p className="text-xs font-semibold text-link-text-strong mb-2">
                          Sample Matched Members (up to 12)
                        </p>
                        <div className="max-h-56 overflow-y-auto divide-y divide-link-border-subtle border border-link-border-subtle rounded-md">
                          {builderPreview.sampleRecipients.map((r) => (
                            <div key={r.id} className="px-3 py-2 text-xs flex justify-between gap-2">
                              <div className="min-w-0">
                                <div className="font-medium text-link-text-strong truncate">
                                  {r.full_name}
                                </div>
                                <div className="text-[11px] text-link-text-muted truncate">
                                  {r.branch || r.area_municipality || 'No branch'} ·{' '}
                                  {r.mobile_number || 'No mobile'}
                                </div>
                              </div>
                              <StatusIndicator status={r.membership_status} />
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <LoadingRows rows={3} />
                )}
              </Panel>
            </div>
          </div>

          <Panel
            title="Saved Audience Segments"
            subtitle="Reusable segments available inside the Campaign Composer."
          >
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
              {audiences.map((a) => (
                <div
                  key={a.id}
                  className="p-4 rounded-lg border border-link-border bg-link-surface-alt flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-sm font-semibold text-link-text-strong">{a.name}</h3>
                      <span className="px-1.5 py-0.5 rounded bg-link-surface border border-link-border-strong font-mono text-[10px]">
                        {a.logic_operator}
                      </span>
                    </div>
                    {a.description && (
                      <p className="text-xs text-link-text-muted mt-1">{a.description}</p>
                    )}
                    <div className="mt-2.5 flex flex-wrap gap-2 text-[11px] text-link-text tabular-nums">
                      <span>
                        <strong>{a.previewCounts.deduplicatedCount}</strong> members
                      </span>
                      <span>·</span>
                      <span>{a.previewCounts.portalEligible} Portal</span>
                      <span>·</span>
                      <span>{a.previewCounts.smsEligible} SMS</span>
                    </div>
                  </div>
                  {canWrite && (
                    <div className="flex justify-end pt-2 border-t border-link-border-subtle">
                      <button
                        type="button"
                        onClick={() => void handleDeleteAudience(a.id)}
                        className="text-xs text-link-danger hover:underline inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </Panel>
        </div>
      )}

      {/* ===================== TAB 4: MEMBER ROSTER & IMPORT ===================== */}
      {activeTab === 'roster' && (
        <div className="space-y-5">
          <Panel
            title="Member Broadcast Directory"
            subtitle="Unified contact directory combining synced Member Portal accounts and imported cooperative CSV/Excel rosters."
            action={
              <div className="flex flex-wrap gap-2">
                {canWrite && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleSyncPortal()}
                      className={secondaryBtnClass}
                    >
                      <RefreshCw className="w-4 h-4" />
                      Sync Portal Members
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setImportOpen(true);
                        setImportFile(null);
                        setImportPreview(null);
                      }}
                      className={primaryBtnClass}
                    >
                      <Upload className="w-4 h-4" />
                      Import CSV / Excel
                    </button>
                  </>
                )}
                {canExport && (
                  <>
                    <button
                      type="button"
                      onClick={() => void handleExport('/api/broadcasts/contacts/export?format=csv')}
                      className={secondaryBtnClass}
                    >
                      <Download className="w-4 h-4" />
                      CSV
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleExport('/api/broadcasts/contacts/export?format=xlsx')}
                      className={secondaryBtnClass}
                    >
                      <FileSpreadsheet className="w-4 h-4" />
                      Excel
                    </button>
                  </>
                )}
              </div>
            }
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
              <input
                type="text"
                value={contactSearch}
                onChange={(e) => setContactSearch(e.target.value)}
                placeholder="Search name, membership no., mobile, email, municipality..."
                className={inputClass}
              />
              <select
                value={contactStatusFilter}
                onChange={(e) => setContactStatusFilter(e.target.value)}
                className={inputClass}
              >
                <option value="">All Membership Statuses</option>
                <option value="active">Active</option>
                <option value="pending">Pending</option>
                <option value="inactive">Inactive</option>
                <option value="retired">Retired</option>
                <option value="terminated">Terminated</option>
              </select>
              <select
                value={contactBranchFilter}
                onChange={(e) => setContactBranchFilter(e.target.value)}
                className={inputClass}
              >
                <option value="">All Branches</option>
                {(overview?.filterOptions.branches || []).map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
              </select>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-link-border text-link-text-muted font-semibold">
                    <th className="py-2 pr-3">Member</th>
                    <th className="py-2 px-3">Status</th>
                    <th className="py-2 px-3">Area / District / Branch</th>
                    <th className="py-2 px-3">Joined</th>
                    <th className="py-2 px-3">Mobile & Email Validation</th>
                    <th className="py-2 pl-3">Portal / Opt-Out</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-link-border-subtle">
                  {contacts.map((c) => (
                    <tr key={c.id} className="hover:bg-link-surface-hover">
                      <td className="py-2.5 pr-3">
                        <div className="font-medium text-link-text-strong">{c.full_name}</div>
                        <div className="font-mono text-[11px] text-link-text-muted">
                          {c.membership_number || 'No Ref #'} · {c.source.replace(/_/g, ' ')}
                        </div>
                      </td>
                      <td className="py-2.5 px-3">
                        <StatusIndicator status={c.membership_status} />
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="text-link-text-strong">{c.branch || '—'}</div>
                        <div className="text-[11px] text-link-text-muted">
                          {[c.area_municipality, c.district].filter(Boolean).join(' · ') || '—'}
                        </div>
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap text-link-text">
                        {c.admission_date ? formatDate(c.admission_date) : '—'}
                      </td>
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono">{c.mobile_number || '—'}</span>
                          {c.mobile_number && (
                            <span
                              className={`text-[10px] font-medium ${
                                c.is_mobile_valid ? 'text-link-deep' : 'text-link-danger'
                              }`}
                            >
                              {c.is_mobile_valid ? 'Valid PH' : 'Invalid'}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-link-text-muted">
                          {c.email || 'No email'}{' '}
                          {c.email && !c.is_email_valid ? (
                            <span className="text-link-danger font-medium">(Invalid)</span>
                          ) : null}
                        </div>
                      </td>
                      <td className="py-2.5 pl-3">
                        <div className="flex flex-wrap gap-1.5">
                          {c.member_account_id ? (
                            <span className="px-2 py-0.5 rounded bg-link-tint border border-link-tint-border text-link-deep text-[11px] font-medium">
                              Portal Linked
                            </span>
                          ) : (
                            <span className="px-2 py-0.5 rounded bg-link-canvas border border-link-border-strong text-link-text-muted text-[11px]">
                              Roster Only
                            </span>
                          )}
                          {c.opt_out_count > 0 && (
                            <span className="px-2 py-0.5 rounded bg-link-danger-bg border border-link-danger-border text-link-danger text-[11px] font-medium">
                              Opted Out ({c.opt_out_count})
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <PaginationBar
              page={contactPage}
              pageSize={ROSTER_PAGE_SIZE}
              total={contactsTotal}
              itemLabel="members"
              onPageChange={setContactPage}
            />
          </Panel>

          <Panel
            title="CSV / Excel Import Audit History"
            subtitle="Tracks every roster upload, duplicate detection, invalid contact flags, and preserved permanent opt-outs."
          >
            {imports.length === 0 ? (
              <EmptyState
                title="No Spreadsheet Imports Yet"
                description="Use Import CSV / Excel above to upload a cooperative masterlist with interactive column mapping."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-link-border text-link-text-muted font-semibold">
                      <th className="py-2 pr-3">Batch</th>
                      <th className="py-2 px-3">File</th>
                      <th className="py-2 px-3">Rows</th>
                      <th className="py-2 px-3">Added / Updated</th>
                      <th className="py-2 px-3">Duplicates / Invalid</th>
                      <th className="py-2 px-3">Opt-Outs Preserved</th>
                      <th className="py-2 pl-3">Uploaded By</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-link-border-subtle">
                    {imports.map((imp) => (
                      <tr key={imp.id}>
                        <td className="py-2.5 pr-3 font-mono font-medium text-link-text-strong">
                          {imp.import_code}
                        </td>
                        <td className="py-2.5 px-3">
                          <div className="font-medium text-link-text-strong">{imp.filename}</div>
                          <div className="text-[11px] text-link-text-muted">
                            {formatDateTime(imp.created_at)}
                          </div>
                        </td>
                        <td className="py-2.5 px-3 tabular-nums">{imp.total_rows}</td>
                        <td className="py-2.5 px-3 tabular-nums text-link-deep">
                          +{imp.imported_count} / {imp.updated_count} upd
                        </td>
                        <td className="py-2.5 px-3 tabular-nums text-link-warning">
                          {imp.duplicate_count} dup · {imp.invalid_contact_count} invalid
                        </td>
                        <td className="py-2.5 px-3 tabular-nums">{imp.skipped_opt_out_count}</td>
                        <td className="py-2.5 pl-3">{imp.uploaded_by_name || 'System'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </div>
      )}

      {/* ===================== TAB 5: OPT-OUT & SUPPRESSION ===================== */}
      {activeTab === 'opt_outs' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5">
            <Panel
              title="Record Permanent Opt-Out (RA 10173)"
              subtitle="Suppression entries persist permanently across future CSV/Excel re-imports and portal syncs."
            >
              {!canWrite ? (
                <p className="text-xs text-link-text-muted">Read-only access.</p>
              ) : (
                <form onSubmit={(e) => void handleRecordOptOut(e)} className="space-y-3.5">
                  <div>
                    <label className={labelClass}>Link to Roster Member (Optional)</label>
                    <MemberContactPicker
                      value={optContactId}
                      onChange={(contact) => {
                        setOptContactId(contact ? contact.id : '');
                        if (contact) {
                          if (!optMobile && contact.mobile_number) setOptMobile(contact.mobile_number);
                          if (!optEmail && contact.email) setOptEmail(contact.email);
                        }
                      }}
                      emptyOptionLabel="No linked member — enter raw mobile / email below"
                      placeholder="Search roster member by name, mobile, or email..."
                    />
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={labelClass}>Mobile Number</label>
                      <input
                        className={inputClass}
                        value={optMobile}
                        onChange={(e) => setOptMobile(e.target.value)}
                        placeholder="+63917..."
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Email Address</label>
                      <input
                        type="email"
                        className={inputClass}
                        value={optEmail}
                        onChange={(e) => setOptEmail(e.target.value)}
                        placeholder="member@example.com"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className={labelClass}>Suppressed Category</label>
                      <select
                        className={inputClass}
                        value={optCategory}
                        onChange={(e) => setOptCategory(e.target.value)}
                      >
                        {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className={labelClass}>Suppressed Channel</label>
                      <select
                        className={inputClass}
                        value={optChannel}
                        onChange={(e) => setOptChannel(e.target.value)}
                      >
                        <option value="all">All Channels</option>
                        <option value="sms">SMS Only</option>
                        <option value="email">Email Only</option>
                        <option value="portal">Member Portal Only</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label className={labelClass}>Compliance / Member Request Reason</label>
                    <textarea
                      required
                      rows={2}
                      className={inputClass}
                      value={optReason}
                      onChange={(e) => setOptReason(e.target.value)}
                      placeholder="e.g., Member requested exclusion from promotional SMS via Lucena desk."
                    />
                  </div>
                  <button type="submit" className={`${primaryBtnClass} w-full`}>
                    <Ban className="w-4 h-4" />
                    Record Permanent Suppression
                  </button>
                </form>
              )}
            </Panel>
          </div>

          <div className="lg:col-span-7">
            <Panel
              title="Permanent Opt-Out & Suppression Registry"
              subtitle="Checked automatically before every campaign dispatch and individual status notice."
            >
              {optOuts.length === 0 ? (
                <EmptyState
                  title="No Suppression Entries"
                  description="All member contacts are currently eligible for cooperative announcements."
                />
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="border-b border-link-border text-link-text-muted font-semibold">
                        <th className="py-2 pr-3">Member / Target</th>
                        <th className="py-2 px-3">Scope</th>
                        <th className="py-2 px-3">Reason & Audit</th>
                        {canApprove && <th className="py-2 pl-3 text-right">Action</th>}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-link-border-subtle">
                      {optOuts.map((o) => (
                        <tr key={o.id} className="align-top">
                          <td className="py-2.5 pr-3">
                            <div className="font-medium text-link-text-strong">
                              {o.contact_name || 'Direct Number / Email'}
                            </div>
                            <div className="font-mono text-[11px] text-link-text-muted">
                              {[o.mobile_number, o.email].filter(Boolean).join(' · ')}
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="font-medium text-link-danger">
                              {CATEGORY_LABELS[o.category] || o.category}
                            </div>
                            <div className="text-[11px] text-link-text-muted uppercase">
                              Channel: {o.channel}
                            </div>
                          </td>
                          <td className="py-2.5 px-3">
                            <div className="text-link-text">{o.reason}</div>
                            <div className="text-[11px] text-link-text-muted mt-0.5">
                              Recorded by {o.recorded_by_name || 'Staff'} ·{' '}
                              {formatDateTime(o.created_at)}
                            </div>
                          </td>
                          {canApprove && (
                            <td className="py-2.5 pl-3 text-right">
                              <button
                                type="button"
                                onClick={() => void handleRemoveOptOut(o.id)}
                                className="text-link-danger hover:underline text-xs"
                              >
                                Remove
                              </button>
                            </td>
                          )}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Panel>
          </div>
        </div>
      )}

      {/* ===================== TAB 6: REPORTS & SMS COST ===================== */}
      {activeTab === 'reports' && (
        <Suspense fallback={<LoadingRows rows={4} />}>
          <BroadcastReportsTab
            reportPeriod={reportPeriod}
            onPeriodChange={setReportPeriod}
            reportData={reportData}
            canExport={canExport}
            onExport={(path) => void handleExport(path)}
          />
        </Suspense>
      )}

      {/* ===================== MODAL: NEW CAMPAIGN COMPOSER ===================== */}
      <Modal
        open={composerOpen}
        onClose={() => setComposerOpen(false)}
        title="New Multi-Channel Broadcast Campaign"
        maxWidth="max-w-5xl"
        isDirty={Boolean(
          cmpTitle.trim() ||
            cmpSubject.trim() ||
            cmpPortalBody.trim() ||
            cmpSmsBody.trim() ||
            cmpEmailBody.trim()
        )}
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-7 space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>Load Reusable Template (Optional)</label>
                <select
                  className={inputClass}
                  defaultValue=""
                  onChange={(e) => applyCampaignTemplate(e.target.value)}
                >
                  <option value="">-- Start from scratch --</option>
                  {campaignTemplates.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className={labelClass}>Campaign Category</label>
                <select
                  className={inputClass}
                  value={cmpCategory}
                  onChange={(e) => setCmpCategory(e.target.value as CategoryKey)}
                >
                  <option value="announcements">Announcements</option>
                  <option value="general_assembly">General Assembly</option>
                  <option value="loan_advisories">Loan Advisories</option>
                  <option value="promotions">Promotions & Programs</option>
                </select>
              </div>
            </div>

            <div>
              <label className={labelClass}>Campaign Title</label>
              <input
                required
                className={inputClass}
                value={cmpTitle}
                onChange={(e) => setCmpTitle(e.target.value)}
                placeholder="e.g., 2026 Annual General Assembly Advisory — Quezon Chapters"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className={labelClass}>Target Channels</label>
                <div className="flex flex-wrap gap-2 text-xs">
                  {(['portal', 'sms', 'email'] as ChannelKey[]).map((ch) => (
                    <label
                      key={ch}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded border cursor-pointer ${
                        cmpChannels.includes(ch)
                          ? 'bg-link-tint border-link-deep text-link-deep font-medium'
                          : 'bg-link-surface border-link-border-strong text-link-text'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={cmpChannels.includes(ch)}
                        onChange={() => toggleChannel(cmpChannels, setCmpChannels, ch)}
                      />
                      <span className="uppercase">{ch}</span>
                    </label>
                  ))}
                </div>
              </div>
              <div>
                <label className={labelClass}>Optional Schedule Date & Time</label>
                <input
                  type="datetime-local"
                  className={inputClass}
                  value={cmpScheduledAt}
                  onChange={(e) => setCmpScheduledAt(e.target.value)}
                />
              </div>
            </div>

            <div className="p-3 rounded-md bg-link-surface-alt border border-link-border space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-link-text-strong">Target Audience</span>
                <div className="inline-flex rounded border border-link-border-strong overflow-hidden text-[11px]">
                  <button
                    type="button"
                    onClick={() => setCmpAudienceMode('saved')}
                    className={`px-2.5 py-1 ${
                      cmpAudienceMode === 'saved' ? 'bg-link-accent-bg text-white' : 'bg-link-surface'
                    }`}
                  >
                    Saved Audience
                  </button>
                  <button
                    type="button"
                    onClick={() => setCmpAudienceMode('custom')}
                    className={`px-2.5 py-1 ${
                      cmpAudienceMode === 'custom' ? 'bg-link-accent-bg text-white' : 'bg-link-surface'
                    }`}
                  >
                    Custom AND/OR Rules
                  </button>
                </div>
              </div>

              {cmpAudienceMode === 'saved' ? (
                <select
                  className={inputClass}
                  value={cmpAudienceId}
                  onChange={(e) => setCmpAudienceId(Number(e.target.value))}
                >
                  {audiences.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.name} ({a.previewCounts.deduplicatedCount} members)
                    </option>
                  ))}
                </select>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center gap-2 text-xs">
                    <span>Combine rules with:</span>
                    <button
                      type="button"
                      onClick={() => setCmpLogic('AND')}
                      className={`px-2 py-0.5 rounded border ${
                        cmpLogic === 'AND' ? 'bg-link-accent-bg text-white border-link-deep' : 'bg-link-surface'
                      }`}
                    >
                      AND
                    </button>
                    <button
                      type="button"
                      onClick={() => setCmpLogic('OR')}
                      className={`px-2 py-0.5 rounded border ${
                        cmpLogic === 'OR' ? 'bg-link-accent-bg text-white border-link-deep' : 'bg-link-surface'
                      }`}
                    >
                      OR
                    </button>
                  </div>
                  {cmpRules.map((r, i) => renderRuleRow(r, i, cmpRules, setCmpRules))}
                  <button
                    type="button"
                    onClick={() =>
                      setCmpRules([
                        ...cmpRules,
                        defaultRuleForField('area_municipality', overview?.filterOptions),
                      ])
                    }
                    className="text-xs font-medium text-link-deep hover:underline"
                  >
                    + Add Filter Rule
                  </button>
                </div>
              )}
            </div>

            <div>
              <label className={labelClass}>Subject / Notice Headline</label>
              <input
                className={inputClass}
                value={cmpSubject}
                onChange={(e) => setCmpSubject(e.target.value)}
                placeholder="Official QPSTEMPC Advisory Headline"
              />
            </div>

            {cmpChannels.includes('portal') && (
              <div>
                <label className={labelClass}>Member Portal Notice Body</label>
                <textarea
                  rows={3}
                  className={inputClass}
                  value={cmpPortalBody}
                  onChange={(e) => setCmpPortalBody(e.target.value)}
                  placeholder="Instant zero-fee notice delivered directly to members' Portal bell & announcements."
                />
              </div>
            )}

            {cmpChannels.includes('sms') && (
              <div>
                <label className={labelClass}>SMS Message Body (PhilSMS / M360 Ready)</label>
                <textarea
                  rows={3}
                  className={inputClass}
                  value={cmpSmsBody}
                  onChange={(e) => setCmpSmsBody(e.target.value)}
                  placeholder="QPSTEMPC Advisory: Keep concise (<=160 GSM-7 chars = 1 SMS segment at ₱0.56)."
                />
              </div>
            )}

            {cmpChannels.includes('email') && (
              <div>
                <label className={labelClass}>Email Body</label>
                <textarea
                  rows={3}
                  className={inputClass}
                  value={cmpEmailBody}
                  onChange={(e) => setCmpEmailBody(e.target.value)}
                  placeholder="Formal cooperative email body..."
                />
              </div>
            )}

            <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-link-border-subtle">
              <button
                type="button"
                onClick={() => setComposerOpen(false)}
                className={secondaryBtnClass}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={submitting || !cmpTitle.trim()}
                onClick={() => void handleCreateCampaign(false)}
                className={secondaryBtnClass}
              >
                Save as Draft
              </button>
              <button
                type="button"
                disabled={submitting || !cmpTitle.trim()}
                onClick={() => void handleCreateCampaign(true)}
                className={primaryBtnClass}
              >
                Create & Submit for Approval
              </button>
            </div>
          </div>

          {/* Right Live Preview & SMS Cost Estimator */}
          <div className="lg:col-span-5 space-y-4">
            <div className="p-4 rounded-lg border border-link-border bg-link-surface-alt space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-semibold text-link-text-strong">
                  Live Reach & SMS Cost Estimator
                </h4>
                <span className="text-[11px] font-mono text-link-text-muted">
                  ₱{(cmpPreview?.smsEstimate.unitCostPhp ?? overview?.smsUnitCostPhp ?? 0.56).toFixed(2)}/seg
                </span>
              </div>
              {cmpPreview ? (
                <>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="p-2.5 rounded bg-link-surface border border-link-border">
                      <div className="text-link-text-muted text-[11px]">Deduplicated Reach</div>
                      <div className="text-lg font-semibold text-link-text-strong tabular-nums">
                        {cmpPreview.reachableCount}
                      </div>
                    </div>
                    <div className="p-2.5 rounded bg-link-tint border border-link-tint-border">
                      <div className="text-link-deep text-[11px]">Est. SMS Spend</div>
                      <div className="text-lg font-semibold text-link-text-strong tabular-nums">
                        ₱{cmpPreview.smsEstimate.estimatedCostPhp.toFixed(2)}
                      </div>
                    </div>
                  </div>
                  <div className="text-[11px] text-link-text space-y-1">
                    <div className="flex justify-between">
                      <span>Portal Eligible (Free Instant):</span>
                      <strong className="tabular-nums">{cmpPreview.portalEligible}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Valid PH Mobile (SMS):</span>
                      <strong className="tabular-nums">{cmpPreview.smsEligible}</strong>
                    </div>
                    <div className="flex justify-between">
                      <span>Valid Email:</span>
                      <strong className="tabular-nums">{cmpPreview.emailEligible}</strong>
                    </div>
                    <div className="flex justify-between text-link-danger">
                      <span>Permanent Opt-Outs Suppressed:</span>
                      <strong className="tabular-nums">{cmpPreview.suppressedOptOut}</strong>
                    </div>
                    <div className="flex justify-between pt-1 border-t border-link-border">
                      <span>SMS Encoding & Segments:</span>
                      <strong className="font-mono">
                        {cmpPreview.smsEstimate.encoding} · {cmpPreview.smsEstimate.charCount} chars ·{' '}
                        {cmpPreview.smsEstimate.segments} seg
                      </strong>
                    </div>
                  </div>
                </>
              ) : (
                <LoadingRows rows={2} />
              )}
            </div>

            {/* Live Mobile Phone SMS Preview */}
            <div className="p-4 rounded-xl border-2 border-[#2A332A] bg-[#1E241E] text-white shadow-sm">
              <div className="flex items-center justify-between text-[11px] text-[#B8C4B8] pb-2 border-b border-white/10">
                <span className="font-semibold text-white">QPSTEMPC</span>
                <span>Live Mobile SMS Preview</span>
              </div>
              <div className="mt-3 min-h-[92px]">
                <div className="inline-block max-w-full rounded-xl rounded-tl-sm bg-link-accent-bg text-white px-3.5 py-2.5 text-xs leading-relaxed whitespace-pre-wrap break-words">
                  {cmpSmsBody.trim() ||
                    'Type an SMS message on the left to preview how members will see it on their mobile phone.'}
                </div>
              </div>
              <div className="mt-3 pt-2 border-t border-white/10 flex items-center justify-between text-[11px] text-[#B8C4B8]">
                <span>
                  {cmpPreview?.smsEstimate.encoding === 'Unicode'
                    ? 'Unicode detected (70/67 chars per segment)'
                    : 'Standard GSM-7 (160/153 chars per segment)'}
                </span>
                <span className="font-mono text-white">
                  {cmpPreview?.smsEstimate.segments ?? 0} seg
                </span>
              </div>
            </div>

            <div className="p-3 rounded-md bg-link-warning-bg border border-link-warning-border text-[11px] text-link-warning flex items-start gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
              <span>
                RA 10173 Safeguard: Never include ATM PINs, passwords, OTPs, or private loan balances in bulk broadcasts. Maker-checker approval is strictly enforced before dispatch.
              </span>
            </div>
          </div>
        </div>
      </Modal>

      {/* ===================== MODAL: CAMPAIGN DETAIL & AUDIT LOG ===================== */}
      {detailCampaign && (
        <Suspense fallback={null}>
          <BroadcastCampaignDetailModal
            detailCampaign={detailCampaign}
            onClose={() => setDetailCampaign(null)}
          />
        </Suspense>
      )}

      {/* ===================== MODAL: TEST SEND ===================== */}
      <Modal
        open={Boolean(testSendTarget)}
        onClose={() => setTestSendTarget(null)}
        title={testSendTarget ? `Test Send — ${testSendTarget.campaign_code}` : 'Test Send'}
      >
        <form onSubmit={(e) => void handleTestSend(e)} className="space-y-4">
          <p className="text-xs text-link-text-muted">
            Verify message rendering and channel validation on your own test contact before submitting for approval.
          </p>
          <div>
            <label className={labelClass}>Test Philippine Mobile Number</label>
            <input
              className={inputClass}
              value={testMobile}
              onChange={(e) => setTestMobile(e.target.value)}
              placeholder="+639171234567"
            />
          </div>
          <div>
            <label className={labelClass}>Test Email Address</label>
            <input
              type="email"
              className={inputClass}
              value={testEmail}
              onChange={(e) => setTestEmail(e.target.value)}
            />
          </div>
          {testSendResults.length > 0 && (
            <div className="p-3 rounded-md bg-link-surface-alt border border-link-border space-y-2 text-xs">
              {testSendResults.map((r, idx) => (
                <div key={idx} className="flex items-start justify-between gap-2">
                  <div>
                    <strong className="uppercase">{r.channel}</strong> ({r.target}): {r.note}
                  </div>
                  <StatusIndicator status={r.status} />
                </div>
              ))}
            </div>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setTestSendTarget(null)}
              className={secondaryBtnClass}
            >
              Close
            </button>
            <button type="submit" className={primaryBtnClass}>
              <MessageSquare className="w-4 h-4" />
              Run Test Send
            </button>
          </div>
        </form>
      </Modal>

      {/* ===================== MODAL: REJECT CAMPAIGN ===================== */}
      <Modal
        open={Boolean(rejectTarget)}
        onClose={() => setRejectTarget(null)}
        title={rejectTarget ? `Return Campaign ${rejectTarget.campaign_code}` : 'Return Campaign'}
      >
        <form onSubmit={(e) => void handleRejectCampaign(e)} className="space-y-4">
          <div>
            <label className={labelClass}>Reason for Returning / Rejection Feedback</label>
            <textarea
              required
              rows={3}
              className={inputClass}
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              placeholder="Explain what wording, audience filter, or schedule needs adjustment..."
            />
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setRejectTarget(null)}
              className={secondaryBtnClass}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 text-sm font-medium rounded-md bg-[#B91C1C] text-white hover:bg-[#991B1B] inline-flex items-center gap-1.5"
            >
              <XCircle className="w-4 h-4" />
              Return to Creator
            </button>
          </div>
        </form>
      </Modal>

      {/* ===================== MODAL: 2-STEP CSV / EXCEL IMPORT WIZARD ===================== */}
      {importOpen && (
        <Suspense fallback={null}>
          <BroadcastImportModal
            open={importOpen}
            onClose={() => setImportOpen(false)}
            importFile={importFile}
            importPreview={importPreview}
            importMapping={importMapping}
            submitting={submitting}
            onSelectFile={(f) => void handleSelectImportFile(f)}
            onChangeMapping={setImportMapping}
            onCommit={() => void handleCommitImport()}
          />
        </Suspense>
      )}
    </div>
  );
}
