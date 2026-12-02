import React, { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  CheckCircle2,
  ExternalLink,
  Eye,
  EyeOff,
  Globe,
  Image as ImageIcon,
  LayoutTemplate,
  Megaphone,
  Pencil,
  Pin,
  Plus,
  RotateCcw,
  Save,
  Trash2,
  Upload,
} from 'lucide-react';
import heroCampusImg from '../../assets/images/qpstempc_hero_campus_1795779890451.jpg';
import dormitelSuiteImg from '../../assets/images/qpstempc_dormitel_suite_1795779889134.jpg';
import teachersCommunityImg from '../../assets/images/qpstempc_teachers_community_1795779891193.jpg';
import {
  EmptyState,
  ErrorBanner,
  formatDateTime,
  inputClass,
  labelClass,
  LoadingRows,
  Modal,
  Panel,
  primaryBtnClass,
  secondaryBtnClass,
  StatusIndicator,
} from '../../components/ui/Primitives.tsx';
import { ApiError, apiDelete, apiGet, apiPatch, apiPost, apiPut } from '../../lib/api.ts';
import { DEFAULT_SITE_CONTENT, type SiteContentConfig } from '../../lib/siteContent.ts';

interface AdminAnnouncement {
  id: number;
  title: string;
  summary: string;
  body: string;
  audience: 'all' | 'verified_members';
  priority: 'normal' | 'important' | 'urgent';
  is_pinned: number;
  approval_status: 'draft' | 'pending_approval' | 'published' | 'archived';
  published_at: string;
}

interface AdminHelpArticle {
  id: number;
  slug: string;
  title: string;
  category: string;
  article_type: 'faq' | 'guide';
  summary: string;
  content_markdown: string;
  is_public: number;
  approval_status: 'draft' | 'pending_approval' | 'published' | 'archived';
  sort_order: number;
}

interface CmsMediaItem {
  id: number;
  filename: string;
  url: string;
  originalFilename: string;
  mimeType: string;
  fileSize: number;
  altText: string;
  slotHint: string;
  uploadedByName: string;
  createdAt: string;
}

type MediaSlotKey = 'heroImageUrl' | 'dormitelImageUrl' | 'communityImageUrl';

const MEDIA_SLOTS: Array<{
  key: MediaSlotKey;
  slotHint: string;
  title: string;
  description: string;
  defaultSrc: string;
}> = [
  {
    key: 'heroImageUrl',
    slotHint: 'hero',
    title: 'Hero Headquarters Photo',
    description: 'Displayed on the right panel of the public homepage hero banner.',
    defaultSrc: heroCampusImg,
  },
  {
    key: 'dormitelImageUrl',
    slotHint: 'dormitel',
    title: 'Dormitel Hospitality Photo',
    description: 'Displayed on the Homepage Dormitel card and the Dormitel Room Booking hero.',
    defaultSrc: dormitelSuiteImg,
  },
  {
    key: 'communityImageUrl',
    slotHint: 'community',
    title: 'PMES & Educators Photo',
    description: 'Displayed on the Online PMES & Membership section of the public homepage.',
    defaultSrc: teachersCommunityImg,
  },
];

function formatFileSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

const HELP_CATEGORIES = ['Membership', 'Loans', 'Collection', 'Dormitel', 'WebTech', 'General'];

export function WebContentManagerPanel({
  onNavigate,
}: {
  onNavigate?: (path: string) => void;
}) {
  const [subTab, setSubTab] = useState<'homepage' | 'media' | 'announcements' | 'help' | 'seo'>('homepage');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [announcements, setAnnouncements] = useState<AdminAnnouncement[]>([]);
  const [helpArticles, setHelpArticles] = useState<AdminHelpArticle[]>([]);
  const [mediaItems, setMediaItems] = useState<CmsMediaItem[]>([]);
  const [siteContent, setSiteContent] = useState<SiteContentConfig>(DEFAULT_SITE_CONTENT);
  const [siteUpdatedAt, setSiteUpdatedAt] = useState<string | null>(null);
  const [savingSite, setSavingSite] = useState(false);
  const [confirmResetSite, setConfirmResetSite] = useState(false);
  const [uploadingSlot, setUploadingSlot] = useState<string | null>(null);
  const [libraryAltText, setLibraryAltText] = useState('');
  const [confirmDeleteMediaId, setConfirmDeleteMediaId] = useState<number | null>(null);

  // Announcement Create / Edit modal state
  const [annModalOpen, setAnnModalOpen] = useState(false);
  const [editingAnnId, setEditingAnnId] = useState<number | null>(null);
  const [annTitle, setAnnTitle] = useState('');
  const [annSummary, setAnnSummary] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annAudience, setAnnAudience] = useState<'all' | 'verified_members'>('all');
  const [annPriority, setAnnPriority] = useState<'normal' | 'important' | 'urgent'>('normal');
  const [annPinned, setAnnPinned] = useState(false);
  const [annStatus, setAnnStatus] = useState<'draft' | 'published' | 'archived'>('published');
  const [savingAnn, setSavingAnn] = useState(false);
  const [confirmDeleteAnnId, setConfirmDeleteAnnId] = useState<number | null>(null);

  // Help Article Create / Edit modal state
  const [helpModalOpen, setHelpModalOpen] = useState(false);
  const [editingHelpId, setEditingHelpId] = useState<number | null>(null);
  const [helpTitle, setHelpTitle] = useState('');
  const [helpCat, setHelpCat] = useState('Membership');
  const [helpType, setHelpType] = useState<'faq' | 'guide'>('faq');
  const [helpSummary, setHelpSummary] = useState('');
  const [helpBody, setHelpBody] = useState('');
  const [helpPublic, setHelpPublic] = useState(true);
  const [helpSortOrder, setHelpSortOrder] = useState(10);
  const [helpStatus, setHelpStatus] = useState<'draft' | 'published' | 'archived'>('published');
  const [savingHelp, setSavingHelp] = useState(false);
  const [confirmDeleteHelpId, setConfirmDeleteHelpId] = useState<number | null>(null);

  const [busyRowKey, setBusyRowKey] = useState<string | null>(null);

  const loadContent = useCallback(async () => {
    setError('');
    try {
      const res = await apiGet<{
        announcements: AdminAnnouncement[];
        helpArticles: AdminHelpArticle[];
        siteContent: SiteContentConfig;
        siteContentUpdatedAt: string | null;
        mediaItems?: CmsMediaItem[];
      }>('/api/internal/portal-admin/content', { fresh: true });
      setAnnouncements(res.announcements);
      setHelpArticles(res.helpArticles);
      setMediaItems(res.mediaItems ?? []);
      setSiteContent(res.siteContent ?? DEFAULT_SITE_CONTENT);
      setSiteUpdatedAt(res.siteContentUpdatedAt ?? null);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load web content.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadContent();
  }, [loadContent]);

  /* -------------------------- Homepage CMS Actions -------------------------- */

  const handleSaveSiteContent = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingSite(true);
    setError('');
    setNotice('');
    try {
      const res = await apiPut<{ siteContent: SiteContentConfig; siteContentUpdatedAt: string }>(
        '/api/internal/portal-admin/site-content',
        siteContent
      );
      setSiteContent(res.siteContent);
      setSiteUpdatedAt(res.siteContentUpdatedAt);
      setNotice('Homepage content published. Visitors immediately see your updates.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save homepage content.');
    } finally {
      setSavingSite(false);
    }
  };

  const handleResetSiteContent = async () => {
    setSavingSite(true);
    setError('');
    setNotice('');
    try {
      const res = await apiPost<{ siteContent: SiteContentConfig; siteContentUpdatedAt: string | null }>(
        '/api/internal/portal-admin/site-content/reset'
      );
      setSiteContent(res.siteContent);
      setSiteUpdatedAt(res.siteContentUpdatedAt);
      setConfirmResetSite(false);
      setNotice('Homepage restored to official QPSTEMPC default content.');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to reset homepage content.');
    } finally {
      setSavingSite(false);
    }
  };

  /* --------------------------- CMS Media Actions ---------------------------- */

  const handleUploadCmsMedia = async (file: File | null, targetSlot?: MediaSlotKey) => {
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setError('Image must be 5 MB or smaller (JPG, PNG, or WebP).');
      return;
    }
    const slotKey = targetSlot || 'library';
    setUploadingSlot(slotKey);
    setError('');
    setNotice('');
    try {
      const fd = new FormData();
      fd.append('image', file);
      const slotMeta = MEDIA_SLOTS.find((s) => s.key === targetSlot);
      fd.append('slotHint', slotMeta?.slotHint || 'general');
      fd.append('altText', targetSlot ? slotMeta?.title || '' : libraryAltText.trim());

      const res = await apiPost<{ media: CmsMediaItem }>('/api/internal/portal-admin/cms/media', fd);
      setMediaItems((prev) => [res.media, ...prev]);

      if (targetSlot) {
        const updatedSite: SiteContentConfig = {
          ...siteContent,
          media: {
            ...siteContent.media,
            [targetSlot]: res.media.url,
          },
        };
        setSiteContent(updatedSite);
        // Immediately persist slot assignment so staff see it live right away
        const saved = await apiPut<{ siteContent: SiteContentConfig; siteContentUpdatedAt: string }>(
          '/api/internal/portal-admin/site-content',
          updatedSite
        );
        setSiteContent(saved.siteContent);
        setSiteUpdatedAt(saved.siteContentUpdatedAt);
        setNotice(`Uploaded "${res.media.originalFilename}" and published it to ${slotMeta?.title || 'the homepage'}.`);
      } else {
        setLibraryAltText('');
        setNotice(`Uploaded "${res.media.originalFilename}" to the Media Library.`);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to upload image. Only JPG, PNG, and WebP up to 5 MB are allowed.');
    } finally {
      setUploadingSlot(null);
    }
  };

  const handleAssignMediaToSlot = async (url: string, targetSlot: MediaSlotKey, slotTitle: string) => {
    setSavingSite(true);
    setError('');
    setNotice('');
    try {
      const updatedSite: SiteContentConfig = {
        ...siteContent,
        media: {
          ...siteContent.media,
          [targetSlot]: url,
        },
      };
      const saved = await apiPut<{ siteContent: SiteContentConfig; siteContentUpdatedAt: string }>(
        '/api/internal/portal-admin/site-content',
        updatedSite
      );
      setSiteContent(saved.siteContent);
      setSiteUpdatedAt(saved.siteContentUpdatedAt);
      setNotice(
        url
          ? `Assigned photo to ${slotTitle} and published live.`
          : `Restored ${slotTitle} to the official QPSTEMPC default photo.`
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update homepage photo slot.');
    } finally {
      setSavingSite(false);
    }
  };

  const handleDeleteCmsMedia = async (assetId: number) => {
    setBusyRowKey(`media-del-${assetId}`);
    setError('');
    setNotice('');
    try {
      const res = await apiDelete<{ deleted: boolean; clearedSiteContent: boolean }>(
        `/api/internal/portal-admin/cms/media/${assetId}`
      );
      setConfirmDeleteMediaId(null);
      setNotice(
        res.clearedSiteContent
          ? 'Image deleted and affected homepage slot restored to its default photo.'
          : 'Image deleted from the Media Library.'
      );
      await loadContent();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete image.');
    } finally {
      setBusyRowKey(null);
    }
  };

  /* -------------------------- Announcement Actions -------------------------- */

  const openCreateAnnouncement = () => {
    setEditingAnnId(null);
    setAnnTitle('');
    setAnnSummary('');
    setAnnBody('');
    setAnnAudience('all');
    setAnnPriority('normal');
    setAnnPinned(false);
    setAnnStatus('published');
    setAnnModalOpen(true);
  };

  const openEditAnnouncement = (a: AdminAnnouncement) => {
    setEditingAnnId(a.id);
    setAnnTitle(a.title);
    setAnnSummary(a.summary || '');
    setAnnBody(a.body || '');
    setAnnAudience(a.audience === 'verified_members' ? 'verified_members' : 'all');
    setAnnPriority(a.priority || 'normal');
    setAnnPinned(Boolean(a.is_pinned));
    setAnnStatus(a.approval_status === 'draft' || a.approval_status === 'archived' ? a.approval_status : 'published');
    setAnnModalOpen(true);
  };

  const handleSaveAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingAnn(true);
    setError('');
    setNotice('');
    try {
      const payload = {
        title: annTitle,
        summary: annSummary,
        body: annBody,
        audience: annAudience,
        priority: annPriority,
        isPinned: annPinned,
        approvalStatus: annStatus,
      };
      if (editingAnnId) {
        await apiPatch(`/api/internal/portal-admin/announcements/${editingAnnId}`, payload);
        setNotice('Announcement updated.');
      } else {
        await apiPost('/api/internal/portal-admin/announcements', payload);
        setNotice('Announcement created.');
      }
      setAnnModalOpen(false);
      await loadContent();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save announcement.');
    } finally {
      setSavingAnn(false);
    }
  };

  const handleToggleAnnouncementStatus = async (a: AdminAnnouncement) => {
    const nextStatus = a.approval_status === 'published' ? 'archived' : 'published';
    setBusyRowKey(`ann-${a.id}`);
    setError('');
    try {
      await apiPatch(`/api/internal/portal-admin/announcements/${a.id}`, {
        approvalStatus: nextStatus,
      });
      setNotice(nextStatus === 'published' ? `Published "${a.title}".` : `Unpublished "${a.title}".`);
      await loadContent();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update announcement status.');
    } finally {
      setBusyRowKey(null);
    }
  };

  const handleDeleteAnnouncement = async (id: number) => {
    setBusyRowKey(`ann-del-${id}`);
    setError('');
    try {
      await apiDelete(`/api/internal/portal-admin/announcements/${id}`);
      setConfirmDeleteAnnId(null);
      setNotice('Announcement deleted.');
      await loadContent();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete announcement.');
    } finally {
      setBusyRowKey(null);
    }
  };

  /* -------------------------- Help Article Actions -------------------------- */

  const openCreateHelp = () => {
    setEditingHelpId(null);
    setHelpTitle('');
    setHelpCat('Membership');
    setHelpType('faq');
    setHelpSummary('');
    setHelpBody('');
    setHelpPublic(true);
    setHelpSortOrder(helpArticles.length + 1);
    setHelpStatus('published');
    setHelpModalOpen(true);
  };

  const openEditHelp = (h: AdminHelpArticle) => {
    setEditingHelpId(h.id);
    setHelpTitle(h.title);
    setHelpCat(h.category || 'Membership');
    setHelpType(h.article_type === 'guide' ? 'guide' : 'faq');
    setHelpSummary(h.summary || '');
    setHelpBody(h.content_markdown || '');
    setHelpPublic(Boolean(h.is_public));
    setHelpSortOrder(Number(h.sort_order || 10));
    setHelpStatus(h.approval_status === 'draft' || h.approval_status === 'archived' ? h.approval_status : 'published');
    setHelpModalOpen(true);
  };

  const handleSaveHelp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingHelp(true);
    setError('');
    setNotice('');
    try {
      const payload = {
        title: helpTitle,
        category: helpCat,
        articleType: helpType,
        summary: helpSummary,
        contentMarkdown: helpBody,
        isPublic: helpPublic,
        sortOrder: Number(helpSortOrder) || 10,
        approvalStatus: helpStatus,
      };
      if (editingHelpId) {
        await apiPatch(`/api/internal/portal-admin/help-articles/${editingHelpId}`, payload);
        setNotice('Help Center article updated.');
      } else {
        await apiPost('/api/internal/portal-admin/help-articles', payload);
        setNotice('Help Center article created.');
      }
      setHelpModalOpen(false);
      await loadContent();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to save Help Center article.');
    } finally {
      setSavingHelp(false);
    }
  };

  const handleToggleHelpStatus = async (h: AdminHelpArticle) => {
    const nextStatus = h.approval_status === 'published' ? 'archived' : 'published';
    setBusyRowKey(`help-${h.id}`);
    setError('');
    try {
      await apiPatch(`/api/internal/portal-admin/help-articles/${h.id}`, {
        approvalStatus: nextStatus,
      });
      setNotice(nextStatus === 'published' ? `Published "${h.title}".` : `Unpublished "${h.title}".`);
      await loadContent();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update article status.');
    } finally {
      setBusyRowKey(null);
    }
  };

  const handleDeleteHelp = async (id: number) => {
    setBusyRowKey(`help-del-${id}`);
    setError('');
    try {
      await apiDelete(`/api/internal/portal-admin/help-articles/${id}`);
      setConfirmDeleteHelpId(null);
      setNotice('Help Center article deleted.');
      await loadContent();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to delete Help Center article.');
    } finally {
      setBusyRowKey(null);
    }
  };

  if (loading) {
    return <LoadingRows rows={5} />;
  }

  return (
    <div className="space-y-5">
      {error && <ErrorBanner message={error} onRetry={loadContent} />}
      {notice && (
        <div className="rounded-xl bg-link-tint border border-link-tint-border px-4 py-3 text-xs text-link-deep flex items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </span>
          <button
            type="button"
            onClick={() => setNotice('')}
            className="text-link-deep hover:underline whitespace-nowrap"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Sub-navigation inside Web Content Manager */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-link-surface border border-link-border">
          <button
            type="button"
            onClick={() => setSubTab('homepage')}
            className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              subTab === 'homepage'
                ? 'bg-link-accent-bg text-white'
                : 'text-link-text hover:bg-link-surface-hover'
            }`}
          >
            <LayoutTemplate className="w-3.5 h-3.5" />
            <span>Homepage Editor</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('media')}
            className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              subTab === 'media'
                ? 'bg-link-accent-bg text-white'
                : 'text-link-text hover:bg-link-surface-hover'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            <span>Media Library</span>
            <span className="font-mono text-[11px] opacity-80 tabular-nums">({mediaItems.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('announcements')}
            className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              subTab === 'announcements'
                ? 'bg-link-accent-bg text-white'
                : 'text-link-text hover:bg-link-surface-hover'
            }`}
          >
            <Megaphone className="w-3.5 h-3.5" />
            <span>Announcements</span>
            <span className="font-mono text-[11px] opacity-80 tabular-nums">({announcements.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('help')}
            className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              subTab === 'help'
                ? 'bg-link-accent-bg text-white'
                : 'text-link-text hover:bg-link-surface-hover'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>Help Center FAQs</span>
            <span className="font-mono text-[11px] opacity-80 tabular-nums">({helpArticles.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('seo')}
            className={`min-h-[36px] px-3.5 py-1.5 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              subTab === 'seo'
                ? 'bg-link-accent-bg text-white'
                : 'text-link-text hover:bg-link-surface-hover'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>SEO &amp; Discovery</span>
          </button>
        </div>

        {onNavigate ? (
          <button
            type="button"
            onClick={() => onNavigate('/portal/home')}
            className={secondaryBtnClass}
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Preview Public Homepage</span>
          </button>
        ) : (
          <a
            href="/portal/home"
            className={secondaryBtnClass}
          >
            <ExternalLink className="w-3.5 h-3.5" />
            <span>Preview Public Homepage</span>
          </a>
        )}
      </div>

      {/* SUB-TAB 1: HOMEPAGE VISUAL CONTENT EDITOR */}
      {subTab === 'homepage' && (
        <form onSubmit={handleSaveSiteContent} className="space-y-5">
          <div className="rounded-xl bg-link-surface border border-link-border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="text-xs text-link-text-muted">
              <p className="font-semibold text-link-text-strong">Public Portal Homepage Content</p>
              <p className="mt-0.5">
                {siteUpdatedAt
                  ? `Last published ${formatDateTime(siteUpdatedAt)}`
                  : 'Currently using official QPSTEMPC default content.'}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {!confirmResetSite ? (
                <button
                  type="button"
                  onClick={() => setConfirmResetSite(true)}
                  className={secondaryBtnClass}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset Defaults</span>
                </button>
              ) : (
                <div className="inline-flex items-center gap-1.5 bg-link-danger-bg border border-link-danger-border rounded-lg px-2.5 py-1 text-xs">
                  <span className="text-link-danger font-medium">Restore defaults?</span>
                  <button
                    type="button"
                    disabled={savingSite}
                    onClick={() => void handleResetSiteContent()}
                    className="px-2 py-1 rounded bg-[#DC2626] text-white font-semibold hover:bg-[#B91C1C]"
                  >
                    Confirm
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmResetSite(false)}
                    className="px-2 py-1 rounded text-link-text hover:bg-link-surface"
                  >
                    Cancel
                  </button>
                </div>
              )}
              <button type="submit" disabled={savingSite} className={primaryBtnClass}>
                <Save className="w-3.5 h-3.5" />
                <span>{savingSite ? 'Publishing...' : 'Save & Publish Homepage'}</span>
              </button>
            </div>
          </div>

          {/* 1. Hero Banner & Main Office Caption */}
          <Panel
            title="1. Hero Banner & Headquarters Caption"
            subtitle="Primary headline, cooperative motto, intro text, and headquarters photo overlay shown at the top of the public portal."
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <label className={labelClass}>Top Eyebrow Line</label>
                <input
                  type="text"
                  required
                  value={siteContent.hero.eyebrow}
                  onChange={(e) =>
                    setSiteContent((prev) => ({ ...prev, hero: { ...prev.hero, eyebrow: e.target.value } }))
                  }
                  className={inputClass}
                />
              </div>
              <div className="md:col-span-2">
                <label className={labelClass}>Main Headline</label>
                <input
                  type="text"
                  required
                  value={siteContent.hero.headline}
                  onChange={(e) =>
                    setSiteContent((prev) => ({ ...prev, hero: { ...prev.hero, headline: e.target.value } }))
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Cooperative Tagline / Motto</label>
                <input
                  type="text"
                  value={siteContent.hero.tagline}
                  onChange={(e) =>
                    setSiteContent((prev) => ({ ...prev, hero: { ...prev.hero, tagline: e.target.value } }))
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Hero Photo Office Label</label>
                <input
                  type="text"
                  required
                  value={siteContent.hero.officeBadge}
                  onChange={(e) =>
                    setSiteContent((prev) => ({ ...prev, hero: { ...prev.hero, officeBadge: e.target.value } }))
                  }
                  className={inputClass}
                />
              </div>
              <div className="md:col-span-2">
                <label className={labelClass}>Hero Introduction Paragraph</label>
                <textarea
                  rows={3}
                  required
                  value={siteContent.hero.subtitle}
                  onChange={(e) =>
                    setSiteContent((prev) => ({ ...prev, hero: { ...prev.hero, subtitle: e.target.value } }))
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Hero Photo Address Caption</label>
                <input
                  type="text"
                  required
                  value={siteContent.hero.officeAddress}
                  onChange={(e) =>
                    setSiteContent((prev) => ({ ...prev, hero: { ...prev.hero, officeAddress: e.target.value } }))
                  }
                  className={inputClass}
                />
              </div>
              <div>
                <label className={labelClass}>Service Coverage Line</label>
                <input
                  type="text"
                  value={siteContent.hero.serviceCoverage}
                  onChange={(e) =>
                    setSiteContent((prev) => ({ ...prev, hero: { ...prev.hero, serviceCoverage: e.target.value } }))
                  }
                  className={inputClass}
                />
              </div>
            </div>
          </Panel>

          {/* 2. Products & Services Cards + Membership Requirements Checklist */}
          <Panel
            title="2. Cooperative Products, Dormitel & Membership Checklist"
            subtitle="Edit the four featured service cards and the official new-member documentary checklist."
          >
            <div className="space-y-5">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className={labelClass}>Section Eyebrow</label>
                  <input
                    type="text"
                    required
                    value={siteContent.services.sectionEyebrow}
                    onChange={(e) =>
                      setSiteContent((prev) => ({
                        ...prev,
                        services: { ...prev.services, sectionEyebrow: e.target.value },
                      }))
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Section Heading</label>
                  <input
                    type="text"
                    required
                    value={siteContent.services.sectionTitle}
                    onChange={(e) =>
                      setSiteContent((prev) => ({
                        ...prev,
                        services: { ...prev.services, sectionTitle: e.target.value },
                      }))
                    }
                    className={inputClass}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 pt-3 border-t border-link-border-subtle">
                {/* Loans Card */}
                <div className="space-y-3 rounded-xl bg-link-surface-alt border border-link-border-subtle p-4">
                  <p className="text-xs font-semibold text-link-deep">Card 01 · Credit &amp; Loans</p>
                  <div>
                    <label className={labelClass}>Title</label>
                    <input
                      type="text"
                      required
                      value={siteContent.services.loansTitle}
                      onChange={(e) =>
                        setSiteContent((prev) => ({
                          ...prev,
                          services: { ...prev.services, loansTitle: e.target.value },
                        }))
                      }
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Description</label>
                    <textarea
                      rows={3}
                      required
                      value={siteContent.services.loansDescription}
                      onChange={(e) =>
                        setSiteContent((prev) => ({
                          ...prev,
                          services: { ...prev.services, loansDescription: e.target.value },
                        }))
                      }
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Footer Note</label>
                    <input
                      type="text"
                      value={siteContent.services.loansMeta}
                      onChange={(e) =>
                        setSiteContent((prev) => ({
                          ...prev,
                          services: { ...prev.services, loansMeta: e.target.value },
                        }))
                      }
                      className={inputClass}
                    />
                  </div>
                </div>

                {/* Savings Card */}
                <div className="space-y-3 rounded-xl bg-link-surface-alt border border-link-border-subtle p-4">
                  <p className="text-xs font-semibold text-link-deep">Card 02 · Savings &amp; Equity</p>
                  <div>
                    <label className={labelClass}>Title</label>
                    <input
                      type="text"
                      required
                      value={siteContent.services.savingsTitle}
                      onChange={(e) =>
                        setSiteContent((prev) => ({
                          ...prev,
                          services: { ...prev.services, savingsTitle: e.target.value },
                        }))
                      }
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Description</label>
                    <textarea
                      rows={3}
                      required
                      value={siteContent.services.savingsDescription}
                      onChange={(e) =>
                        setSiteContent((prev) => ({
                          ...prev,
                          services: { ...prev.services, savingsDescription: e.target.value },
                        }))
                      }
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Footer Note</label>
                    <input
                      type="text"
                      value={siteContent.services.savingsMeta}
                      onChange={(e) =>
                        setSiteContent((prev) => ({
                          ...prev,
                          services: { ...prev.services, savingsMeta: e.target.value },
                        }))
                      }
                      className={inputClass}
                    />
                  </div>
                </div>

                {/* Dormitel Card */}
                <div className="space-y-3 rounded-xl bg-link-surface-alt border border-link-border-subtle p-4">
                  <p className="text-xs font-semibold text-link-deep">Card 03 · Dormitel Hospitality</p>
                  <div>
                    <label className={labelClass}>Title</label>
                    <input
                      type="text"
                      required
                      value={siteContent.services.dormitelTitle}
                      onChange={(e) =>
                        setSiteContent((prev) => ({
                          ...prev,
                          services: { ...prev.services, dormitelTitle: e.target.value },
                        }))
                      }
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Description</label>
                    <textarea
                      rows={3}
                      required
                      value={siteContent.services.dormitelDescription}
                      onChange={(e) =>
                        setSiteContent((prev) => ({
                          ...prev,
                          services: { ...prev.services, dormitelDescription: e.target.value },
                        }))
                      }
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Footer Note</label>
                    <input
                      type="text"
                      value={siteContent.services.dormitelMeta}
                      onChange={(e) =>
                        setSiteContent((prev) => ({
                          ...prev,
                          services: { ...prev.services, dormitelMeta: e.target.value },
                        }))
                      }
                      className={inputClass}
                    />
                  </div>
                </div>
              </div>

              {/* Card 04: Membership Requirements Checklist */}
              <div className="pt-4 border-t border-link-border-subtle space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-link-deep">Card 04 · PMES &amp; Membership Requirements Checklist</p>
                  <button
                    type="button"
                    disabled={siteContent.services.membershipRequirements.length >= 12}
                    onClick={() =>
                      setSiteContent((prev) => ({
                        ...prev,
                        services: {
                          ...prev.services,
                          membershipRequirements: [
                            ...prev.services.membershipRequirements,
                            { title: '', detail: '' },
                          ],
                        },
                      }))
                    }
                    className={secondaryBtnClass}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add Requirement</span>
                  </button>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div>
                    <label className={labelClass}>Checklist Heading</label>
                    <input
                      type="text"
                      required
                      value={siteContent.services.pmesTitle}
                      onChange={(e) =>
                        setSiteContent((prev) => ({
                          ...prev,
                          services: { ...prev.services, pmesTitle: e.target.value },
                        }))
                      }
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Checklist Intro</label>
                    <input
                      type="text"
                      required
                      value={siteContent.services.pmesDescription}
                      onChange={(e) =>
                        setSiteContent((prev) => ({
                          ...prev,
                          services: { ...prev.services, pmesDescription: e.target.value },
                        }))
                      }
                      className={inputClass}
                    />
                  </div>
                </div>
                <div className="space-y-2">
                  {siteContent.services.membershipRequirements.map((req, idx) => (
                    <div
                      key={idx}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center rounded-lg bg-link-surface-alt border border-link-border-subtle p-2.5"
                    >
                      <div className="sm:col-span-5">
                        <input
                          type="text"
                          required
                          placeholder="Requirement title (e.g., DepEd ID)"
                          value={req.title}
                          onChange={(e) =>
                            setSiteContent((prev) => {
                              const next = [...prev.services.membershipRequirements];
                              next[idx] = { ...next[idx], title: e.target.value };
                              return { ...prev, services: { ...prev.services, membershipRequirements: next } };
                            })
                          }
                          className={inputClass}
                        />
                      </div>
                      <div className="sm:col-span-6">
                        <input
                          type="text"
                          placeholder="Brief helper note"
                          value={req.detail}
                          onChange={(e) =>
                            setSiteContent((prev) => {
                              const next = [...prev.services.membershipRequirements];
                              next[idx] = { ...next[idx], detail: e.target.value };
                              return { ...prev, services: { ...prev.services, membershipRequirements: next } };
                            })
                          }
                          className={inputClass}
                        />
                      </div>
                      <div className="sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          disabled={siteContent.services.membershipRequirements.length <= 1}
                          onClick={() =>
                            setSiteContent((prev) => ({
                              ...prev,
                              services: {
                                ...prev.services,
                                membershipRequirements: prev.services.membershipRequirements.filter(
                                  (_, i) => i !== idx
                                ),
                              },
                            }))
                          }
                          aria-label="Remove requirement"
                          className="p-2 rounded-lg text-link-danger hover:bg-link-danger-bg disabled:opacity-35"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </Panel>

          {/* 3. About QPSTEMPC & 4. Branches Directory */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <Panel
              title="3. About QPSTEMPC (Vision & Mission)"
              subtitle="Institutional purpose statement displayed in the About section."
            >
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={labelClass}>Eyebrow</label>
                    <input
                      type="text"
                      required
                      value={siteContent.about.eyebrow}
                      onChange={(e) =>
                        setSiteContent((prev) => ({ ...prev, about: { ...prev.about, eyebrow: e.target.value } }))
                      }
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Section Title</label>
                    <input
                      type="text"
                      required
                      value={siteContent.about.title}
                      onChange={(e) =>
                        setSiteContent((prev) => ({ ...prev, about: { ...prev.about, title: e.target.value } }))
                      }
                      className={inputClass}
                    />
                  </div>
                </div>
                <div>
                  <label className={labelClass}>Vision Statement</label>
                  <textarea
                    rows={3}
                    required
                    value={siteContent.about.vision}
                    onChange={(e) =>
                      setSiteContent((prev) => ({ ...prev, about: { ...prev.about, vision: e.target.value } }))
                    }
                    className={inputClass}
                  />
                </div>
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className={labelClass}>Mission Statements</label>
                    <button
                      type="button"
                      disabled={siteContent.about.mission.length >= 10}
                      onClick={() =>
                        setSiteContent((prev) => ({
                          ...prev,
                          about: { ...prev.about, mission: [...prev.about.mission, ''] },
                        }))
                      }
                      className="text-xs font-semibold text-link-deep hover:underline inline-flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Mission Line</span>
                    </button>
                  </div>
                  {siteContent.about.mission.map((item, idx) => (
                    <div key={idx} className="flex items-start gap-2">
                      <input
                        type="text"
                        required
                        value={item}
                        onChange={(e) =>
                          setSiteContent((prev) => {
                            const next = [...prev.about.mission];
                            next[idx] = e.target.value;
                            return { ...prev, about: { ...prev.about, mission: next } };
                          })
                        }
                        className={inputClass}
                      />
                      <button
                        type="button"
                        disabled={siteContent.about.mission.length <= 1}
                        onClick={() =>
                          setSiteContent((prev) => ({
                            ...prev,
                            about: {
                              ...prev.about,
                              mission: prev.about.mission.filter((_, i) => i !== idx),
                            },
                          }))
                        }
                        aria-label="Remove mission statement"
                        className="p-2 rounded-lg text-link-danger hover:bg-link-danger-bg disabled:opacity-35 shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            </Panel>

            <Panel
              title="4. Branches & Contact Directory"
              subtitle="Main Office address, hotline numbers, office hours, and satellite offices."
            >
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className={labelClass}>Main Office Label</label>
                    <input
                      type="text"
                      required
                      value={siteContent.directory.mainOfficeLabel}
                      onChange={(e) =>
                        setSiteContent((prev) => ({
                          ...prev,
                          directory: { ...prev.directory, mainOfficeLabel: e.target.value },
                        }))
                      }
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className={labelClass}>Main Office Phone(s)</label>
                    <input
                      type="text"
                      required
                      value={siteContent.directory.mainOfficePhone}
                      onChange={(e) =>
                        setSiteContent((prev) => ({
                          ...prev,
                          directory: { ...prev.directory, mainOfficePhone: e.target.value },
                        }))
                      }
                      className={`${inputClass} font-mono`}
                    />
                  </div>
                </div>
                <div>
                  <label className={labelClass}>Main Office Full Address</label>
                  <input
                    type="text"
                    required
                    value={siteContent.directory.mainOfficeAddress}
                    onChange={(e) =>
                      setSiteContent((prev) => ({
                        ...prev,
                        directory: { ...prev.directory, mainOfficeAddress: e.target.value },
                      }))
                    }
                    className={inputClass}
                  />
                </div>
                <div>
                  <label className={labelClass}>Office Hours</label>
                  <input
                    type="text"
                    required
                    value={siteContent.directory.officeHours}
                    onChange={(e) =>
                      setSiteContent((prev) => ({
                        ...prev,
                        directory: { ...prev.directory, officeHours: e.target.value },
                      }))
                    }
                    className={inputClass}
                  />
                </div>
                <div className="space-y-2 pt-2 border-t border-link-border-subtle">
                  <div className="flex items-center justify-between">
                    <label className={labelClass}>Satellite Offices</label>
                    <button
                      type="button"
                      disabled={siteContent.directory.satelliteOffices.length >= 20}
                      onClick={() =>
                        setSiteContent((prev) => ({
                          ...prev,
                          directory: {
                            ...prev.directory,
                            satelliteOffices: [...prev.directory.satelliteOffices, { name: '', area: '' }],
                          },
                        }))
                      }
                      className="text-xs font-semibold text-link-deep hover:underline inline-flex items-center gap-1"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Satellite Office</span>
                    </button>
                  </div>
                  {siteContent.directory.satelliteOffices.map((branch, idx) => (
                    <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                      <div className="sm:col-span-6">
                        <input
                          type="text"
                          required
                          placeholder="Branch name"
                          value={branch.name}
                          onChange={(e) =>
                            setSiteContent((prev) => {
                              const next = [...prev.directory.satelliteOffices];
                              next[idx] = { ...next[idx], name: e.target.value };
                              return { ...prev, directory: { ...prev.directory, satelliteOffices: next } };
                            })
                          }
                          className={inputClass}
                        />
                      </div>
                      <div className="sm:col-span-5">
                        <input
                          type="text"
                          placeholder="Coverage area"
                          value={branch.area}
                          onChange={(e) =>
                            setSiteContent((prev) => {
                              const next = [...prev.directory.satelliteOffices];
                              next[idx] = { ...next[idx], area: e.target.value };
                              return { ...prev, directory: { ...prev.directory, satelliteOffices: next } };
                            })
                          }
                          className={inputClass}
                        />
                      </div>
                      <div className="sm:col-span-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() =>
                            setSiteContent((prev) => ({
                              ...prev,
                              directory: {
                                ...prev.directory,
                                satelliteOffices: prev.directory.satelliteOffices.filter((_, i) => i !== idx),
                              },
                            }))
                          }
                          aria-label="Remove satellite office"
                          className="p-2 rounded-lg text-link-danger hover:bg-link-danger-bg"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
                <div>
                  <label className={labelClass}>Directory Footer Note</label>
                  <textarea
                    rows={2}
                    value={siteContent.directory.coverageNote}
                    onChange={(e) =>
                      setSiteContent((prev) => ({
                        ...prev,
                        directory: { ...prev.directory, coverageNote: e.target.value },
                      }))
                    }
                    className={inputClass}
                  />
                </div>
              </div>
            </Panel>

            {/* 5. Homepage Photos & Visuals */}
            <Panel
              title="5. Homepage Photos & Visuals"
              subtitle="Upload fresh JPG, PNG, or WebP photos (up to 5 MB) to replace the public homepage and Dormitel visuals instantly, or revert to official defaults anytime."
              className="lg:col-span-2"
            >
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {MEDIA_SLOTS.map((slot) => {
                  const currentUrl = siteContent.media?.[slot.key] || '';
                  const previewSrc = currentUrl || slot.defaultSrc;
                  const isUploading = uploadingSlot === slot.key;

                  return (
                    <div
                      key={slot.key}
                      className="rounded-xl border border-link-border bg-[#FAFBF9] overflow-hidden flex flex-col justify-between"
                    >
                      <div className="aspect-[16/10] w-full bg-link-border-subtle relative overflow-hidden">
                        <img
                          src={previewSrc}
                          alt={slot.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="p-3.5 space-y-3 flex-1 flex flex-col justify-between">
                        <div>
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs font-bold text-link-text-strong">{slot.title}</p>
                            <span
                              className={`text-[11px] font-medium ${
                                currentUrl ? 'text-link-deep' : 'text-link-text-muted'
                              }`}
                            >
                              {currentUrl ? 'Custom Photo' : 'Default'}
                            </span>
                          </div>
                          <p className="text-[11px] text-link-text-muted mt-1 leading-relaxed">
                            {slot.description}
                          </p>
                        </div>

                        <div className="space-y-2 pt-2 border-t border-link-border-subtle">
                          <div className="flex flex-wrap items-center gap-2">
                            <label
                              className={`min-h-[34px] px-3 py-1.5 rounded-lg bg-link-accent-bg hover:bg-link-accent-hover text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                                isUploading ? 'opacity-60 pointer-events-none' : ''
                              }`}
                            >
                              <Upload className="w-3.5 h-3.5" />
                              <span>{isUploading ? 'Uploading...' : 'Upload Photo'}</span>
                              <input
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                className="sr-only"
                                disabled={isUploading}
                                onChange={(e) => {
                                  const f = e.target.files?.[0] || null;
                                  e.target.value = '';
                                  void handleUploadCmsMedia(f, slot.key);
                                }}
                              />
                            </label>
                            {currentUrl && (
                              <button
                                type="button"
                                disabled={savingSite}
                                onClick={() => void handleAssignMediaToSlot('', slot.key, slot.title)}
                                className="min-h-[34px] px-2.5 py-1.5 rounded-lg border border-link-border-strong bg-link-surface text-xs font-medium text-link-text hover:bg-link-surface-hover"
                              >
                                Use Default
                              </button>
                            )}
                          </div>

                          {mediaItems.length > 0 && (
                            <select
                              aria-label={`Choose uploaded photo for ${slot.title}`}
                              value={currentUrl}
                              disabled={savingSite}
                              onChange={(e) =>
                                void handleAssignMediaToSlot(e.target.value, slot.key, slot.title)
                              }
                              className="w-full rounded-lg border border-link-border-strong bg-link-surface px-2.5 py-1.5 text-[11px] text-link-text-strong focus:outline-none focus:ring-2 focus:ring-link-deep"
                            >
                              <option value="">Official Default Photo</option>
                              {mediaItems.map((m) => (
                                <option key={m.id} value={m.url}>
                                  {m.originalFilename} ({formatFileSize(m.fileSize)})
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </Panel>
          </div>
        </form>
      )}

      {/* SUB-TAB 1B: MEDIA LIBRARY */}
      {subTab === 'media' && (
        <div className="space-y-4">
          <Panel
            title="CMS Media Library"
            subtitle="Upload verified JPG, PNG, or WebP photos (max 5 MB) for the QPSTEMPC public homepage and Dormitel showcase."
          >
            <div className="flex flex-col sm:flex-row sm:items-end gap-3 pb-4 mb-4 border-b border-link-border-subtle">
              <div className="flex-1">
                <label className={labelClass}>Image Description / Alt Text (Optional)</label>
                <input
                  type="text"
                  maxLength={240}
                  placeholder="e.g., QPSTEMPC Annual General Assembly or Renovated Dormitel Room"
                  value={libraryAltText}
                  onChange={(e) => setLibraryAltText(e.target.value)}
                  className={inputClass}
                />
              </div>
              <label
                className={`${primaryBtnClass} cursor-pointer whitespace-nowrap shrink-0 ${
                  uploadingSlot === 'library' ? 'opacity-60 pointer-events-none' : ''
                }`}
              >
                <Upload className="w-4 h-4" />
                <span>{uploadingSlot === 'library' ? 'Uploading...' : 'Upload Image'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="sr-only"
                  disabled={uploadingSlot === 'library'}
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null;
                    e.target.value = '';
                    void handleUploadCmsMedia(f);
                  }}
                />
              </label>
            </div>

            {mediaItems.length === 0 ? (
              <EmptyState
                title="No uploaded media assets yet"
                description="Upload cooperative event photos, branch exteriors, or Dormitel room images here, then assign them to any homepage visual slot in one click."
              />
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {mediaItems.map((asset) => {
                  const isDeleting = confirmDeleteMediaId === asset.id;
                  const activeSlots = MEDIA_SLOTS.filter(
                    (s) => siteContent.media?.[s.key] === asset.url
                  );
                  return (
                    <div
                      key={asset.id}
                      className="rounded-xl border border-link-border bg-link-surface overflow-hidden flex flex-col justify-between"
                    >
                      <div className="aspect-[16/10] w-full bg-link-border-subtle relative overflow-hidden">
                        <img
                          src={asset.url}
                          alt={asset.altText || asset.originalFilename}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="p-3.5 space-y-2.5 text-xs flex-1 flex flex-col justify-between">
                        <div className="space-y-1">
                          <p className="font-semibold text-link-text-strong truncate" title={asset.originalFilename}>
                            {asset.originalFilename}
                          </p>
                          {asset.altText && (
                            <p className="text-[11px] text-link-text line-clamp-2">{asset.altText}</p>
                          )}
                          <p className="text-[11px] text-link-text-muted font-mono tabular-nums">
                            {formatFileSize(asset.fileSize)} · {formatDateTime(asset.createdAt)}
                          </p>
                          {activeSlots.length > 0 && (
                            <p className="text-[11px] font-semibold text-link-deep">
                              Active on: {activeSlots.map((s) => s.title.replace(' Photo', '')).join(', ')}
                            </p>
                          )}
                        </div>

                        <div className="pt-2.5 border-t border-link-border-subtle space-y-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            {MEDIA_SLOTS.map((slot) => {
                              const assigned = siteContent.media?.[slot.key] === asset.url;
                              const shortLabel =
                                slot.slotHint === 'hero'
                                  ? 'Set Hero'
                                  : slot.slotHint === 'dormitel'
                                    ? 'Set Dormitel'
                                    : 'Set PMES';
                              return (
                                <button
                                  key={slot.key}
                                  type="button"
                                  disabled={savingSite || assigned}
                                  onClick={() =>
                                    void handleAssignMediaToSlot(asset.url, slot.key, slot.title)
                                  }
                                  className={`px-2 py-1 rounded-md border text-[11px] font-semibold transition-colors ${
                                    assigned
                                      ? 'bg-link-tint border-link-tint-border text-link-deep'
                                      : 'bg-link-surface border-link-border-strong text-link-text hover:border-link-deep hover:text-link-deep'
                                  }`}
                                >
                                  {assigned ? `Active: ${shortLabel.replace('Set ', '')}` : shortLabel}
                                </button>
                              );
                            })}
                          </div>

                          <div className="flex items-center justify-end">
                            {!isDeleting ? (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteMediaId(asset.id)}
                                className="px-2.5 py-1 rounded-lg border border-link-danger-border bg-link-surface text-[11px] font-medium text-link-danger hover:bg-link-danger-bg inline-flex items-center gap-1"
                              >
                                <Trash2 className="w-3 h-3" />
                                <span>Delete</span>
                              </button>
                            ) : (
                              <div className="inline-flex items-center gap-1 bg-link-danger-bg border border-link-danger-border rounded-lg px-2 py-1">
                                <button
                                  type="button"
                                  disabled={busyRowKey === `media-del-${asset.id}`}
                                  onClick={() => void handleDeleteCmsMedia(asset.id)}
                                  className="px-2 py-0.5 rounded bg-[#DC2626] text-white font-semibold"
                                >
                                  Confirm
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setConfirmDeleteMediaId(null)}
                                  className="px-1.5 py-0.5 text-link-text"
                                >
                                  Cancel
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </Panel>
        </div>
      )}

      {/* SUB-TAB 2: COOPERATIVE ANNOUNCEMENTS */}
      {subTab === 'announcements' && (
        <Panel
          title="Cooperative Announcements"
          subtitle="Create, edit, pin, unpublish, or remove official bulletins shown on the public homepage and Member Portal."
          action={
            <button type="button" onClick={openCreateAnnouncement} className={primaryBtnClass}>
              <Plus className="w-4 h-4" />
              <span>Publish Announcement</span>
            </button>
          }
        >
          {announcements.length === 0 ? (
            <EmptyState
              title="No announcements yet"
              description="Publish your first cooperative bulletin to notify members and display it on the public homepage."
            />
          ) : (
            <div className="divide-y divide-link-border-subtle text-xs">
              {announcements.map((a) => {
                const isPublished = a.approval_status === 'published';
                const isDeleting = confirmDeleteAnnId === a.id;
                return (
                  <div
                    key={a.id}
                    className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {Boolean(a.is_pinned) && (
                          <Pin className="w-3.5 h-3.5 text-link-deep shrink-0" aria-label="Pinned" />
                        )}
                        <p className="text-sm font-semibold text-link-text-strong">{a.title}</p>
                        <StatusIndicator status={a.approval_status} />
                      </div>
                      {a.summary && <p className="text-link-text leading-relaxed">{a.summary}</p>}
                      <p className="text-[11px] text-link-text-muted">
                        Priority: <span className="capitalize font-medium">{a.priority}</span> · Audience:{' '}
                        <span className="font-medium">
                          {a.audience === 'verified_members' ? 'Verified Members Only' : 'All Visitors & Members'}
                        </span>{' '}
                        · <span className="font-mono tabular-nums">{formatDateTime(a.published_at)}</span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busyRowKey === `ann-${a.id}`}
                        onClick={() => void handleToggleAnnouncementStatus(a)}
                        className="px-2.5 py-1.5 rounded-lg border border-link-border-strong bg-link-surface text-link-text hover:bg-link-surface-hover inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        {isPublished ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        <span>{isPublished ? 'Unpublish' : 'Publish'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditAnnouncement(a)}
                        className="px-2.5 py-1.5 rounded-lg border border-link-border-strong bg-link-surface text-link-text-strong hover:border-link-deep hover:text-link-deep inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                      {!isDeleting ? (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteAnnId(a.id)}
                          className="px-2.5 py-1.5 rounded-lg border border-link-danger-border bg-link-surface text-link-danger hover:bg-link-danger-bg inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      ) : (
                        <div className="inline-flex items-center gap-1 bg-link-danger-bg border border-link-danger-border rounded-lg px-2 py-1">
                          <button
                            type="button"
                            disabled={busyRowKey === `ann-del-${a.id}`}
                            onClick={() => void handleDeleteAnnouncement(a.id)}
                            className="px-2 py-0.5 rounded bg-[#DC2626] text-white font-semibold"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteAnnId(null)}
                            className="px-1.5 py-0.5 text-link-text"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      )}

      {/* SUB-TAB 3: HELP CENTER FAQS & GUIDES */}
      {subTab === 'help' && (
        <Panel
          title="Help Center FAQs & Guides"
          subtitle="Manage member self-help answers and step-by-step guides synced automatically to the Help Center and search FAQ schema."
          action={
            <button type="button" onClick={openCreateHelp} className={primaryBtnClass}>
              <Plus className="w-4 h-4" />
              <span>New FAQ / Guide</span>
            </button>
          }
        >
          {helpArticles.length === 0 ? (
            <EmptyState
              title="No Help Center articles yet"
              description="Add FAQs and member guides to answer common questions about loans, collections, membership, and Dormitel stays."
            />
          ) : (
            <div className="divide-y divide-link-border-subtle text-xs">
              {helpArticles.map((h) => {
                const isPublished = h.approval_status === 'published';
                const isDeleting = confirmDeleteHelpId === h.id;
                return (
                  <div
                    key={h.id}
                    className="py-3.5 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-sm font-semibold text-link-text-strong">{h.title}</p>
                        <StatusIndicator status={h.approval_status} />
                      </div>
                      {h.summary && <p className="text-link-text leading-relaxed">{h.summary}</p>}
                      <p className="text-[11px] text-link-text-muted">
                        Topic: <span className="font-medium text-link-text-strong">{h.category}</span> · Type:{' '}
                        <span className="uppercase font-medium">{h.article_type}</span> · Order:{' '}
                        <span className="font-mono tabular-nums">#{h.sort_order}</span> ·{' '}
                        <span>{h.is_public ? 'Public' : 'Signed-in Members Only'}</span>
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        disabled={busyRowKey === `help-${h.id}`}
                        onClick={() => void handleToggleHelpStatus(h)}
                        className="px-2.5 py-1.5 rounded-lg border border-link-border-strong bg-link-surface text-link-text hover:bg-link-surface-hover inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        {isPublished ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                        <span>{isPublished ? 'Unpublish' : 'Publish'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditHelp(h)}
                        className="px-2.5 py-1.5 rounded-lg border border-link-border-strong bg-link-surface text-link-text-strong hover:border-link-deep hover:text-link-deep inline-flex items-center gap-1 whitespace-nowrap"
                      >
                        <Pencil className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                      {!isDeleting ? (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteHelpId(h.id)}
                          className="px-2.5 py-1.5 rounded-lg border border-link-danger-border bg-link-surface text-link-danger hover:bg-link-danger-bg inline-flex items-center gap-1 whitespace-nowrap"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      ) : (
                        <div className="inline-flex items-center gap-1 bg-link-danger-bg border border-link-danger-border rounded-lg px-2 py-1">
                          <button
                            type="button"
                            disabled={busyRowKey === `help-del-${h.id}`}
                            onClick={() => void handleDeleteHelp(h.id)}
                            className="px-2 py-0.5 rounded bg-[#DC2626] text-white font-semibold"
                          >
                            Confirm Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteHelpId(null)}
                            className="px-1.5 py-0.5 text-link-text"
                          >
                            Cancel
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </Panel>
      )}

      {/* SUB-TAB 4: SEO & AI DISCOVERY */}
      {subTab === 'seo' && (
        <Panel
          title="Search (SEO), Answer Engine (AEO) & AI Discovery (GEO)"
          subtitle="Automatically synced from published public FAQs and announcements. All private internal pages, member messages, and APIs are blocked from indexing."
        >
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 mb-4 text-xs">
            <div className="p-3 rounded-md bg-link-tint border border-link-tint-border">
              <p className="text-link-deep font-medium">AEO FAQ Schema</p>
              <p className="text-lg font-semibold text-link-text-strong tabular-nums mt-0.5">
                {helpArticles.filter((h) => h.approval_status === 'published').length} published
              </p>
            </div>
            <div className="p-3 rounded-md bg-link-surface-alt border border-link-border">
              <p className="text-link-text-muted font-medium">GEO Announcements</p>
              <p className="text-lg font-semibold text-link-text-strong tabular-nums mt-0.5">
                {announcements.filter((a) => a.approval_status === 'published').length} public
              </p>
            </div>
            <div className="p-3 rounded-md bg-link-surface-alt border border-link-border">
              <p className="text-link-text-muted font-medium">AI Discovery Files</p>
              <p className="text-sm font-semibold text-link-deep mt-1">
                /llms.txt &amp; JSON-LD Active
              </p>
            </div>
            <div className="p-3 rounded-md bg-link-surface-alt border border-link-border">
              <p className="text-link-text-muted font-medium">Private Route Shield</p>
              <p className="text-sm font-semibold text-link-deep mt-1">
                noindex + robots.txt Active
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <a href="/llms.txt" target="_blank" rel="noopener noreferrer" className={secondaryBtnClass}>
              <Globe className="w-3.5 h-3.5" />
              Inspect /llms.txt (GEO)
            </a>
            <a href="/llms-full.txt" target="_blank" rel="noopener noreferrer" className={secondaryBtnClass}>
              Inspect /llms-full.txt
            </a>
            <a href="/sitemap.xml" target="_blank" rel="noopener noreferrer" className={secondaryBtnClass}>
              Inspect /sitemap.xml
            </a>
            <a href="/robots.txt" target="_blank" rel="noopener noreferrer" className={secondaryBtnClass}>
              Inspect /robots.txt
            </a>
            <a
              href="/api/portal/public/structured-data"
              target="_blank"
              rel="noopener noreferrer"
              className={secondaryBtnClass}
            >
              Inspect Live JSON-LD (AEO)
            </a>
          </div>
        </Panel>
      )}

      {/* Announcement Create / Edit Modal */}
      <Modal
        open={annModalOpen}
        onClose={() => !savingAnn && setAnnModalOpen(false)}
        title={editingAnnId ? 'Edit Portal Announcement' : 'Publish Portal Announcement'}
      >
        <form onSubmit={handleSaveAnnouncement} className="space-y-3.5">
          <div>
            <label className={labelClass}>Title *</label>
            <input
              required
              type="text"
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Short Summary</label>
            <input
              type="text"
              value={annSummary}
              onChange={(e) => setAnnSummary(e.target.value)}
              className={inputClass}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelClass}>Priority</label>
              <select
                value={annPriority}
                onChange={(e) => setAnnPriority(e.target.value as 'normal' | 'important' | 'urgent')}
                className={inputClass}
              >
                <option value="normal">Normal</option>
                <option value="important">Important</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Audience</label>
              <select
                value={annAudience}
                onChange={(e) => setAnnAudience(e.target.value as 'all' | 'verified_members')}
                className={inputClass}
              >
                <option value="all">Public &amp; All Members</option>
                <option value="verified_members">Verified Members Only</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Status</label>
              <select
                value={annStatus}
                onChange={(e) => setAnnStatus(e.target.value as 'draft' | 'published' | 'archived')}
                className={inputClass}
              >
                <option value="published">Published</option>
                <option value="draft">Draft (Hidden)</option>
                <option value="archived">Archived (Hidden)</option>
              </select>
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-link-text-strong cursor-pointer">
            <input
              type="checkbox"
              checked={annPinned}
              onChange={(e) => setAnnPinned(e.target.checked)}
              className="rounded border-link-border-strong text-link-deep focus:ring-link-deep"
            />
            <span>Pin announcement to the top of the board</span>
          </label>
          <div>
            <label className={labelClass}>Announcement Body *</label>
            <textarea
              required
              rows={4}
              value={annBody}
              onChange={(e) => setAnnBody(e.target.value)}
              className={inputClass}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-link-border-subtle">
            <button
              type="button"
              disabled={savingAnn}
              onClick={() => setAnnModalOpen(false)}
              className={secondaryBtnClass}
            >
              Cancel
            </button>
            <button type="submit" disabled={savingAnn} className={primaryBtnClass}>
              {savingAnn ? 'Saving...' : editingAnnId ? 'Save Changes' : 'Publish'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Help Center Article Create / Edit Modal */}
      <Modal
        open={helpModalOpen}
        onClose={() => !savingHelp && setHelpModalOpen(false)}
        title={editingHelpId ? 'Edit Help Center FAQ / Guide' : 'Create Help Center FAQ / Guide'}
      >
        <form onSubmit={handleSaveHelp} className="space-y-3.5">
          <div>
            <label className={labelClass}>Title *</label>
            <input
              required
              type="text"
              value={helpTitle}
              onChange={(e) => setHelpTitle(e.target.value)}
              className={inputClass}
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelClass}>Topic Category</label>
              <select value={helpCat} onChange={(e) => setHelpCat(e.target.value)} className={inputClass}>
                {HELP_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Article Type</label>
              <select
                value={helpType}
                onChange={(e) => setHelpType(e.target.value as 'faq' | 'guide')}
                className={inputClass}
              >
                <option value="faq">FAQ</option>
                <option value="guide">Step-by-Step Guide</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Status</label>
              <select
                value={helpStatus}
                onChange={(e) => setHelpStatus(e.target.value as 'draft' | 'published' | 'archived')}
                className={inputClass}
              >
                <option value="published">Published</option>
                <option value="draft">Draft (Hidden)</option>
                <option value="archived">Archived (Hidden)</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div className="sm:col-span-2">
              <label className={labelClass}>Summary</label>
              <input
                type="text"
                value={helpSummary}
                onChange={(e) => setHelpSummary(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Display Order</label>
              <input
                type="number"
                min={1}
                max={999}
                value={helpSortOrder}
                onChange={(e) => setHelpSortOrder(Number(e.target.value))}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-link-text-strong cursor-pointer">
            <input
              type="checkbox"
              checked={helpPublic}
              onChange={(e) => setHelpPublic(e.target.checked)}
              className="rounded border-link-border-strong text-link-deep focus:ring-link-deep"
            />
            <span>Visible to public visitors (uncheck for signed-in members only)</span>
          </label>
          <div>
            <label className={labelClass}>Content *</label>
            <textarea
              required
              rows={5}
              value={helpBody}
              onChange={(e) => setHelpBody(e.target.value)}
              className={inputClass}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-link-border-subtle">
            <button
              type="button"
              disabled={savingHelp}
              onClick={() => setHelpModalOpen(false)}
              className={secondaryBtnClass}
            >
              Cancel
            </button>
            <button type="submit" disabled={savingHelp} className={primaryBtnClass}>
              {savingHelp ? 'Saving...' : editingHelpId ? 'Save Changes' : 'Publish FAQ'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
