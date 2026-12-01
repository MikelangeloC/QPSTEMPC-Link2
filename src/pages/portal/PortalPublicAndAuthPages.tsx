import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  Building2,
  Calculator,
  CheckCircle2,
  Clock,
  KeyRound,
  Lock,
  MapPin,
  Megaphone,
  Phone,
  ShieldCheck,
  UserPlus,
} from 'lucide-react';
import heroCampusImg from '../../assets/images/qpstempc_hero_campus_1795779890451.jpg';
import dormitelSuiteImg from '../../assets/images/qpstempc_dormitel_suite_1795779889134.jpg';
import teachersCommunityImg from '../../assets/images/qpstempc_teachers_community_1795779891193.jpg';
import { useMemberAuth } from '../../context/MemberAuthContext.tsx';
import { ApiError, memberApiGet, memberApiPost } from '../../lib/api.ts';
import { DEFAULT_SITE_CONTENT, type SiteContentConfig } from '../../lib/siteContent.ts';
import { ErrorBanner, formatDate, inputClass, labelClass, LoadingRows } from '../../components/ui/Primitives.tsx';
import { MemberShell } from '../../components/portal/MemberShell.tsx';

const COOPERATIVE_PRINCIPLES = [
  { num: '01', name: 'Voluntary and Open Membership' },
  { num: '02', name: 'Democratic Member Control' },
  { num: '03', name: 'Economic Participation of Members' },
  { num: '04', name: 'Autonomy and Independence' },
  { num: '05', name: 'Education, Training, and Information' },
  { num: '06', name: 'Cooperation among Cooperatives' },
  { num: '07', name: 'Concern for Community' },
];

/* -------------------------------------------------------------------------- */
/* Screen 1: Public Member Portal Landing Page                                */
/* -------------------------------------------------------------------------- */

export function PortalLandingPage({
  onNavigate,
  staffPreview = false,
}: {
  onNavigate: (path: string) => void;
  staffPreview?: boolean;
}) {
  const [overview, setOverview] = useState<{
    siteContent?: SiteContentConfig;
    categories: Array<{
      id: number;
      name: string;
      description: string;
      department_name: string;
      sla_first_response_hours: number;
    }>;
    announcements: Array<{
      id: number;
      title: string;
      summary: string;
      published_at: string;
      priority: string;
    }>;
    helpArticles: Array<{ id: number; title: string; category: string; summary: string }>;
  } | null>(null);
  const [loading, setLoading] = useState(true);
  const [aboutTab, setAboutTab] = useState<'vision' | 'principles'>('vision');
  const [imgFailed, setImgFailed] = useState<Record<string, boolean>>({});
  const [customImgFailed, setCustomImgFailed] = useState<Record<string, boolean>>({});

  useEffect(() => {
    memberApiGet<NonNullable<typeof overview>>('/api/portal/public/overview')
      .then(setOverview)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  const content = overview?.siteContent ?? DEFAULT_SITE_CONTENT;
  const heroPhotoSrc =
    (!customImgFailed.hero && content.media?.heroImageUrl) || heroCampusImg;
  const dormitelPhotoSrc =
    (!customImgFailed.dormitel && content.media?.dormitelImageUrl) || dormitelSuiteImg;
  const communityPhotoSrc =
    (!customImgFailed.pmes && content.media?.communityImageUrl) || teachersCommunityImg;

  const handlePhotoError = (key: 'hero' | 'dormitel' | 'pmes', hasCustom: boolean) => {
    if (hasCustom && !customImgFailed[key]) {
      setCustomImgFailed((prev) => ({ ...prev, [key]: true }));
      return;
    }
    setImgFailed((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
  };

  return (
    <MemberShell currentPath="/" onNavigate={onNavigate} title="QPSTEMPC LINK">
      <div className="space-y-12 pb-6">
        {staffPreview && (
          <div className="rounded-2xl bg-[#1E241E] text-white px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-sm">
            <div className="text-xs">
              <p className="font-semibold text-[#A5D6A7]">Live Public Homepage Preview</p>
              <p className="text-white/80 mt-0.5">
                Viewing the published public homepage exactly as visitors see it while keeping your staff session active.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => onNavigate('/portal-admin?tab=content')}
                className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-[#2E7D32] hover:bg-[#246628] text-white text-xs font-semibold transition-colors whitespace-nowrap"
              >
                Back to Content Manager
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/')}
                className="min-h-[36px] px-3.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white text-xs font-medium transition-colors whitespace-nowrap"
              >
                Staff Dashboard
              </button>
            </div>
          </div>
        )}
        {/* 1. Editorial Hero — Balanced 2-Column Split */}
        <section className="rounded-3xl bg-white border border-[#E2E5E2] overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
            <div className="lg:col-span-7 p-6 sm:p-9 lg:p-11 flex flex-col justify-between gap-7">
              <div className="space-y-4">
                <p className="text-xs font-medium text-[#2E7D32]">
                  {content.hero.eyebrow}
                </p>
                <h1 className="font-display text-3xl sm:text-4xl lg:text-[2.65rem] font-bold text-[#1E241E] leading-[1.12] tracking-tight text-balance">
                  {content.hero.headline}
                </h1>
                {content.hero.tagline && (
                  <p className="font-display text-base sm:text-lg italic text-[#2E7D32]">
                    {content.hero.tagline}
                  </p>
                )}
                <p className="text-sm sm:text-[15px] text-[#424242] leading-relaxed max-w-2xl">
                  {content.hero.subtitle}
                </p>
              </div>

              <div className="space-y-4">
                <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onNavigate('/portal/login')}
                    className="min-h-[48px] px-6 py-3 rounded-xl bg-[#2E7D32] text-white text-sm font-semibold hover:bg-[#246628] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
                  >
                    <span>Member Sign In</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('/portal/apply-membership')}
                    className="min-h-[48px] px-5 py-3 rounded-xl bg-white border border-[#C5E1B8] text-[#2E7D32] text-sm font-semibold hover:bg-[#EEF7EA] transition-colors inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>Apply for Membership</span>
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 border-t border-[#ECEEEC] text-xs text-[#6B726B]">
                  <button
                    type="button"
                    onClick={() => onNavigate('/portal/register')}
                    className="font-medium text-[#1E241E] hover:text-[#2E7D32] hover:underline py-1 whitespace-nowrap"
                  >
                    Activate Existing Member Account
                  </button>
                  <span aria-hidden="true" className="text-[#C8CEC8]">·</span>
                  <button
                    type="button"
                    onClick={() => onNavigate('/portal/apply-membership?tab=track')}
                    className="font-medium text-[#1E241E] hover:text-[#2E7D32] hover:underline py-1 whitespace-nowrap"
                  >
                    Track Membership Application
                  </button>
                  <span aria-hidden="true" className="text-[#C8CEC8]">·</span>
                  <button
                    type="button"
                    onClick={() => onNavigate('/internal')}
                    className="font-medium text-[#2E7D32] hover:underline py-1 inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Building2 className="w-3.5 h-3.5" />
                    <span>LINK Internal Staff Portal</span>
                  </button>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 relative min-h-[260px] lg:min-h-full bg-[#244126]">
              {!imgFailed.hero ? (
                <img
                  src={heroPhotoSrc}
                  alt="QPSTEMPC cooperative headquarters courtyard and sunlit lobby in Lucena City"
                  referrerPolicy="no-referrer"
                  decoding="async"
                  fetchPriority="high"
                  onError={() => handlePhotoError('hero', Boolean(content.media?.heroImageUrl))}
                  className="w-full h-full object-cover absolute inset-0"
                />
              ) : (
                <div className="w-full h-full absolute inset-0 bg-gradient-to-br from-[#2E7D32] to-[#1B4D1E] flex items-center justify-center p-8">
                  <Building2 className="w-12 h-12 text-white/30" />
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
              <div className="relative h-full flex flex-col justify-end p-6 sm:p-7 text-white">
                <p className="text-xs font-medium text-white/80">
                  {content.hero.officeBadge}
                </p>
                <p className="text-sm sm:text-base font-semibold mt-1 leading-snug">
                  {content.hero.officeAddress}
                </p>
                {content.hero.serviceCoverage && (
                  <p className="text-xs text-white/80 mt-2">
                    {content.hero.serviceCoverage}
                  </p>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* 2. Products & Services — Asymmetric Editorial Bento Grid */}
        <section className="space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-[#2E7D32]">{content.services.sectionEyebrow}</p>
              <h2 className="font-display text-2xl sm:text-[1.75rem] font-bold text-[#1E241E] tracking-tight mt-0.5 text-balance">
                {content.services.sectionTitle}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/portal/help')}
              className="text-xs font-semibold text-[#2E7D32] hover:underline py-2 whitespace-nowrap self-start sm:self-auto"
            >
              Browse Help Center
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            {/* 01. Credit & Loan Facilities (Featured 7-col) */}
            <article className="lg:col-span-7 rounded-2xl bg-white border border-[#E2E5E2] p-6 sm:p-7 flex flex-col justify-between gap-5">
              <div className="space-y-3">
                <p className="text-xs font-mono text-[#6B726B] tabular-nums">01 · Credit &amp; Loans</p>
                <h3 className="font-display text-xl font-bold text-[#1E241E] tracking-tight">
                  {content.services.loansTitle}
                </h3>
                <p className="text-sm text-[#424242] leading-relaxed">
                  {content.services.loansDescription}
                </p>
              </div>
              <div className="pt-4 border-t border-[#ECEEEC] flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-[#6B726B]">
                  {content.services.loansMeta}
                </p>
                <div className="flex flex-wrap items-center gap-4">
                  <button
                    type="button"
                    onClick={() => onNavigate('/portal/loan-estimator')}
                    className="text-xs font-semibold text-[#1E241E] hover:text-[#2E7D32] hover:underline inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <Calculator className="w-3.5 h-3.5 text-[#2E7D32]" />
                    <span>Estimate Loan Payments</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onNavigate('/portal/login')}
                    className="text-xs font-semibold text-[#2E7D32] hover:underline inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <span>Sign In to Apply</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </article>

            {/* 02. Savings, Share Capital & Benefits (5-col tinted surface) */}
            <article className="lg:col-span-5 rounded-2xl bg-[#F4F8F2] border border-[#DCE8D7] p-6 sm:p-7 flex flex-col justify-between gap-5">
              <div className="space-y-3">
                <p className="text-xs font-mono text-[#375A39] tabular-nums">02 · Savings &amp; Equity</p>
                <h3 className="font-display text-xl font-bold text-[#1E241E] tracking-tight">
                  {content.services.savingsTitle}
                </h3>
                <p className="text-sm text-[#375A39] leading-relaxed">
                  {content.services.savingsDescription}
                </p>
              </div>
              <div className="pt-4 border-t border-[#DCE8D7] flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-[#375A39]">
                  {content.services.savingsMeta}
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('/portal/login')}
                  className="text-xs font-semibold text-[#2E7D32] hover:underline inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <span>Open Member Portal</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </article>

            {/* 03. QPSTEMPC Dormitel (5-col with editorial photo) */}
            <article className="lg:col-span-5 rounded-2xl bg-white border border-[#E2E5E2] overflow-hidden flex flex-col justify-between">
              <div className="aspect-[4/3] w-full bg-[#ECEEEC] relative overflow-hidden">
                {!imgFailed.dormitel ? (
                  <img
                    src={dormitelPhotoSrc}
                    alt="Bright modern guest room at QPSTEMPC Dormitel in Lucena City"
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    decoding="async"
                    onError={() => handlePhotoError('dormitel', Boolean(content.media?.dormitelImageUrl))}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-[#EEF7EA] to-[#DCE8D7] flex items-center justify-center">
                    <Building2 className="w-10 h-10 text-[#2E7D32]/40" />
                  </div>
                )}
              </div>
              <div className="p-6 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <p className="text-xs font-mono text-[#6B726B] tabular-nums">03 · Hospitality</p>
                  <h3 className="font-display text-lg font-bold text-[#1E241E]">
                    {content.services.dormitelTitle}
                  </h3>
                  <p className="text-sm text-[#424242] leading-relaxed">
                    {content.services.dormitelDescription}
                  </p>
                </div>
                <div className="pt-3 border-t border-[#ECEEEC] flex items-center justify-between gap-2">
                  <span className="text-xs text-[#6B726B]">{content.services.dormitelMeta}</span>
                  <button
                    type="button"
                    onClick={() => onNavigate('/portal/dormitel')}
                    className="text-xs font-semibold text-[#2E7D32] hover:underline inline-flex items-center gap-1.5 whitespace-nowrap"
                  >
                    <span>Book Dormitel Room</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </article>

            {/* 04. Online PMES & Official Membership Checklist (7-col split) */}
            <article className="lg:col-span-7 rounded-2xl bg-white border border-[#E2E5E2] overflow-hidden flex flex-col justify-between">
              <div className="grid grid-cols-1 md:grid-cols-12 flex-1">
                <div className="md:col-span-5 relative min-h-[210px] bg-[#ECEEEC]">
                  {!imgFailed.pmes ? (
                    <img
                      src={communityPhotoSrc}
                      alt="Filipino public school educators participating in a cooperative PMES orientation seminar"
                      referrerPolicy="no-referrer"
                      loading="lazy"
                      decoding="async"
                      onError={() => handlePhotoError('pmes', Boolean(content.media?.communityImageUrl))}
                      className="w-full h-full object-cover absolute inset-0"
                    />
                  ) : (
                    <div className="w-full h-full absolute inset-0 bg-gradient-to-br from-[#EEF7EA] to-[#DCE8D7] flex items-center justify-center">
                      <UserPlus className="w-10 h-10 text-[#2E7D32]/40" />
                    </div>
                  )}
                </div>
                <div className="md:col-span-7 p-6 flex flex-col justify-between gap-4">
                  <div className="space-y-3">
                    <p className="text-xs font-mono text-[#6B726B] tabular-nums">04 · Online PMES &amp; Membership</p>
                    <h3 className="font-display text-lg font-bold text-[#1E241E]">
                      {content.services.pmesTitle}
                    </h3>
                    <p className="text-xs text-[#6B726B] leading-relaxed">
                      {content.services.pmesDescription}
                    </p>
                    <ol className="divide-y divide-[#ECEEEC] text-xs">
                      {content.services.membershipRequirements.map((req, index) => (
                        <li key={`${req.title}-${index}`} className="py-2 first:pt-0 last:pb-0 flex items-start gap-2.5">
                          <span className="font-mono text-[#2E7D32] font-semibold tabular-nums shrink-0">
                            {String(index + 1).padStart(2, '0')}
                          </span>
                          <div>
                            <p className="font-semibold text-[#1E241E]">{req.title}</p>
                            {req.detail && <p className="text-[#6B726B]">{req.detail}</p>}
                          </div>
                        </li>
                      ))}
                    </ol>
                  </div>
                  <div className="pt-3 border-t border-[#ECEEEC] flex flex-wrap items-center gap-4">
                    <button
                      type="button"
                      onClick={() => onNavigate('/portal/apply-membership')}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-[#2E7D32] text-white text-xs font-semibold hover:bg-[#246628] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <span>Start Membership Application</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onNavigate('/portal/apply-membership?tab=track')}
                      className="text-xs font-semibold text-[#2E7D32] hover:underline whitespace-nowrap"
                    >
                      Track Existing Code
                    </button>
                  </div>
                </div>
              </div>
            </article>
          </div>
        </section>

        {/* 3. About QPSTEMPC & Official Branches Directory */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Vision, Mission & 7 Cooperative Principles */}
          <div className="lg:col-span-7 rounded-2xl bg-white border border-[#E2E5E2] p-6 sm:p-7 space-y-5">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-medium text-[#2E7D32]">{content.about.eyebrow}</p>
                <h2 className="font-display text-xl font-bold text-[#1E241E] mt-0.5">
                  {content.about.title}
                </h2>
              </div>
              <div
                role="tablist"
                aria-label="About QPSTEMPC sections"
                className="inline-flex items-center gap-1 p-1 rounded-xl bg-[#F5F5F5] border border-[#E2E5E2] self-start"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={aboutTab === 'vision'}
                  onClick={() => setAboutTab('vision')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                    aboutTab === 'vision'
                      ? 'bg-white text-[#1E241E] shadow-xs'
                      : 'text-[#6B726B] hover:text-[#1E241E]'
                  }`}
                >
                  Vision &amp; Mission
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={aboutTab === 'principles'}
                  onClick={() => setAboutTab('principles')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                    aboutTab === 'principles'
                      ? 'bg-white text-[#1E241E] shadow-xs'
                      : 'text-[#6B726B] hover:text-[#1E241E]'
                  }`}
                >
                  7 Principles
                </button>
              </div>
            </div>

            {aboutTab === 'vision' ? (
              <div className="space-y-5">
                <div className="rounded-xl bg-[#F7FAF6] border border-[#E2ECE0] p-5 space-y-1.5">
                  <p className="text-xs font-semibold text-[#2E7D32]">Our Vision</p>
                  <p className="font-display text-base sm:text-[17px] text-[#1E241E] leading-relaxed">
                    {content.about.vision}
                  </p>
                </div>

                <div className="space-y-2.5">
                  <p className="text-xs font-semibold text-[#6B726B]">Our Mission</p>
                  <ul className="divide-y divide-[#ECEEEC]">
                    {content.about.mission.map((item, i) => (
                      <li key={`${item}-${i}`} className="py-2.5 first:pt-0 last:pb-0 flex items-start gap-3 text-sm text-[#424242]">
                        <span className="font-mono text-xs font-semibold text-[#2E7D32] tabular-nums mt-0.5">
                          {String(i + 1).padStart(2, '0')}
                        </span>
                        <span className="leading-relaxed">{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-[#424242]">
                  As a CDA-registered multipurpose cooperative, QPSTEMPC operates under the seven universally recognized cooperative principles:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 divide-y sm:divide-y-0 divide-[#ECEEEC]">
                  {COOPERATIVE_PRINCIPLES.map((p) => (
                    <div
                      key={p.num}
                      className="py-3 sm:border-b sm:border-[#ECEEEC] flex items-baseline gap-3"
                    >
                      <span className="font-mono text-xs font-semibold text-[#2E7D32] tabular-nums">
                        {p.num}.
                      </span>
                      <span className="text-sm font-medium text-[#1E241E]">{p.name}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right: Official Branches & Contact Directory */}
          <aside className="lg:col-span-5 rounded-2xl bg-white border border-[#E2E5E2] p-6 sm:p-7 space-y-5">
            <div>
              <p className="text-xs font-medium text-[#2E7D32]">Branches &amp; Contact Directory</p>
              <h2 className="font-display text-xl font-bold text-[#1E241E] mt-0.5">
                Main Office &amp; Satellite Branches
              </h2>
            </div>

            <div className="space-y-3 pb-4 border-b border-[#ECEEEC]">
              <p className="text-xs font-semibold text-[#1E241E]">{content.directory.mainOfficeLabel}</p>
              <div className="space-y-2 text-sm text-[#424242]">
                <p className="flex items-start gap-2.5">
                  <MapPin className="w-4 h-4 text-[#2E7D32] shrink-0 mt-0.5" />
                  <span>{content.directory.mainOfficeAddress}</span>
                </p>
                <p className="flex items-center gap-2.5 font-mono text-xs text-[#1E241E] tabular-nums">
                  <Phone className="w-4 h-4 text-[#2E7D32] shrink-0" />
                  <span>{content.directory.mainOfficePhone}</span>
                </p>
                <p className="flex items-center gap-2.5 text-xs text-[#6B726B]">
                  <Clock className="w-4 h-4 text-[#2E7D32] shrink-0" />
                  <span>{content.directory.officeHours}</span>
                </p>
              </div>
            </div>

            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-[#1E241E]">Satellite Offices</p>
              <div className="divide-y divide-[#ECEEEC]">
                {content.directory.satelliteOffices.map((branch, idx) => (
                  <div key={`${branch.name}-${idx}`} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3">
                    <span className="text-sm font-medium text-[#1E241E]">{branch.name}</span>
                    <span className="text-xs text-[#6B726B] text-right">{branch.area}</span>
                  </div>
                ))}
              </div>
              {content.directory.coverageNote && (
                <p className="text-xs text-[#6B726B] pt-2">
                  {content.directory.coverageNote}
                </p>
              )}
            </div>
          </aside>
        </section>

        {/* 4. Direct Support Channels (Live from Database) */}
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <p className="text-xs font-medium text-[#2E7D32]">Direct Digital Support</p>
              <h2 className="font-display text-xl font-bold text-[#1E241E] mt-0.5">
                Member Service Channels
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/portal/login')}
              className="text-xs font-semibold text-[#2E7D32] hover:underline py-2 whitespace-nowrap"
            >
              Sign In to Message a Team
            </button>
          </div>
          {loading ? (
            <LoadingRows rows={3} />
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {(overview?.categories || []).map((cat) => (
                <div
                  key={cat.id}
                  className="rounded-2xl bg-white border border-[#E2E5E2] p-5 flex flex-col justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-semibold text-[#1E241E]">{cat.name}</p>
                    <p className="text-xs text-[#6B726B] mt-1 leading-relaxed">{cat.description}</p>
                  </div>
                  <div className="pt-3 border-t border-[#ECEEEC] flex items-center justify-between text-[11px] text-[#6B726B]">
                    <span>{cat.department_name}</span>
                    <span className="font-mono tabular-nums">Target: {cat.sla_first_response_hours}h</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* 5. Cooperative Bulletin & Frequently Asked Questions */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="rounded-2xl bg-white border border-[#E2E5E2] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-[#1E241E] flex items-center gap-2">
                <Megaphone className="w-4 h-4 text-[#2E7D32]" />
                <span>Cooperative Bulletin &amp; Announcements</span>
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('/portal/announcements')}
                className="text-xs font-semibold text-[#2E7D32] hover:underline whitespace-nowrap"
              >
                View All
              </button>
            </div>
            <div className="divide-y divide-[#ECEEEC]">
              {(overview?.announcements || []).map((a) => (
                <div key={a.id} className="py-3.5 first:pt-0 last:pb-0">
                  <p className="text-sm font-semibold text-[#1E241E]">{a.title}</p>
                  <p className="text-xs text-[#424242] mt-1 leading-relaxed">{a.summary}</p>
                  <p className="text-[11px] text-[#6B726B] mt-1.5 font-mono tabular-nums">
                    {formatDate(a.published_at)}
                  </p>
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-2xl bg-white border border-[#E2E5E2] p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-bold text-[#1E241E] flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-[#2E7D32]" />
                <span>Frequently Asked Questions</span>
              </h2>
              <button
                type="button"
                onClick={() => onNavigate('/portal/help')}
                className="text-xs font-semibold text-[#2E7D32] hover:underline whitespace-nowrap"
              >
                Search FAQs
              </button>
            </div>
            <div className="divide-y divide-[#ECEEEC]">
              {(overview?.helpArticles || []).map((art) => (
                <button
                  key={art.id}
                  type="button"
                  onClick={() => onNavigate('/portal/help')}
                  className="w-full text-left py-3.5 first:pt-0 last:pb-0 hover:bg-[#FAFAFA] transition-colors"
                >
                  <p className="text-sm font-semibold text-[#1E241E]">{art.title}</p>
                  <p className="text-xs text-[#6B726B] mt-1 leading-relaxed">{art.summary}</p>
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>
    </MemberShell>
  );
}

/* -------------------------------------------------------------------------- */
/* Screen 2: Member Registration                                              */
/* -------------------------------------------------------------------------- */

export function PortalRegisterPage({
  onNavigate,
  onOtpIssued,
}: {
  onNavigate: (path: string) => void;
  onOtpIssued: (sandboxCode?: string, deliveryNotice?: string) => void;
}) {
  const { completeMemberLogin } = useMemberAuth();
  const [fullName, setFullName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [acceptTerms, setAcceptTerms] = useState(false);
  const [acceptPrivacy, setAcceptPrivacy] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await memberApiPost<{
        token: string;
        otpChallenge: { sandboxVerificationCode?: string; deliveryNotice?: string };
      }>('/api/portal/auth/register', {
        fullName,
        mobileNumber,
        email,
        password,
        confirmPassword,
        acceptTerms,
        acceptPrivacy,
      });
      await completeMemberLogin(res.token);
      onOtpIssued(res.otpChallenge?.sandboxVerificationCode, res.otpChallenge?.deliveryNotice);
      onNavigate('/portal/verify-contact');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create member account.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <MemberShell currentPath="/portal/register" onNavigate={onNavigate} title="Create Account">
      <div className="max-w-lg mx-auto rounded-3xl bg-white border border-[#E2E5E2] p-6 sm:p-7 shadow-sm space-y-5">
        <div>
          <p className="text-xs font-semibold text-[#2E7D32]">Step 1 of 5 · Account Registration</p>
          <h1 className="font-display text-xl font-bold text-[#1E241E] mt-1">
            Register Your Member Portal Account
          </h1>
          <p className="text-xs text-[#6B726B] mt-1">
            Use your active mobile number. Email is optional if unavailable.
          </p>
        </div>

        {error && <ErrorBanner message={error} />}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className={labelClass}>Full Name</label>
            <input
              type="text"
              required
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              placeholder="e.g., Juan Dela Cruz"
              className={`${inputClass} min-h-[44px]`}
            />
          </div>

          <div>
            <label className={labelClass}>Mobile Number</label>
            <input
              type="tel"
              required
              value={mobileNumber}
              onChange={(e) => setMobileNumber(e.target.value)}
              placeholder="e.g., 09171234567"
              className={`${inputClass} min-h-[44px]`}
            />
          </div>

          <div>
            <label className={labelClass}>Email Address (Optional)</label>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="juan.delacruz@example.com"
              className={`${inputClass} min-h-[44px]`}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Password (10+ chars, letter + number)</label>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={`${inputClass} min-h-[44px]`}
              />
            </div>
            <div>
              <label className={labelClass}>Confirm Password</label>
              <input
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className={`${inputClass} min-h-[44px]`}
              />
            </div>
          </div>

          <div className="space-y-2.5 pt-1">
            <label className="flex items-start gap-2.5 text-xs text-[#424242] cursor-pointer min-h-[44px]">
              <input
                type="checkbox"
                checked={acceptTerms}
                onChange={(e) => setAcceptTerms(e.target.checked)}
                className="mt-1 w-4 h-4 accent-[#2E7D32]"
              />
              <span>
                I accept the{' '}
                <button
                  type="button"
                  onClick={() => onNavigate('/portal/privacy')}
                  className="text-[#2E7D32] font-semibold underline"
                >
                  QPSTEMPC LINK Member Portal Terms of Use
                </button>
                .
              </span>
            </label>
            <label className="flex items-start gap-2.5 text-xs text-[#424242] cursor-pointer min-h-[44px]">
              <input
                type="checkbox"
                checked={acceptPrivacy}
                onChange={(e) => setAcceptPrivacy(e.target.checked)}
                className="mt-1 w-4 h-4 accent-[#2E7D32]"
              />
              <span>
                I acknowledge the Data Privacy Notice (RA 10173) governing cooperative inquiry coordination.
              </span>
            </label>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[48px] rounded-xl bg-[#2E7D32] text-white text-sm font-semibold hover:bg-[#246628] disabled:opacity-50"
          >
            {busy ? 'Creating Account...' : 'Create Account & Send Verification OTP'}
          </button>
        </form>

        <div className="pt-3 border-t border-[#ECEEEC] text-center text-xs text-[#6B726B]">
          Already registered?{' '}
          <button
            type="button"
            onClick={() => onNavigate('/portal/login')}
            className="font-semibold text-[#2E7D32] hover:underline"
          >
            Sign in to your account
          </button>
        </div>
      </div>
    </MemberShell>
  );
}

/* -------------------------------------------------------------------------- */
/* Screen 3: Contact Verification (OTP)                                       */
/* -------------------------------------------------------------------------- */

export function PortalContactVerifyPage({
  onNavigate,
  initialSandboxCode,
  initialDeliveryNotice,
}: {
  onNavigate: (path: string) => void;
  initialSandboxCode?: string;
  initialDeliveryNotice?: string;
}) {
  const { member, refreshMember } = useMemberAuth();
  const [channel, setChannel] = useState<'mobile' | 'email'>('mobile');
  const [code, setCode] = useState('');
  const [sandboxCode, setSandboxCode] = useState(initialSandboxCode || '');
  const [deliveryNotice, setDeliveryNotice] = useState(initialDeliveryNotice || '');
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);

  const sendOtp = async (chosenChannel: 'mobile' | 'email') => {
    setError('');
    setInfo('');
    setBusy(true);
    try {
      const res = await memberApiPost<{
        otpChallenge: { sandboxVerificationCode?: string; deliveryNotice?: string };
      }>('/api/portal/auth/otp/send', { channel: chosenChannel });
      setSandboxCode(res.otpChallenge?.sandboxVerificationCode || '');
      setDeliveryNotice(res.otpChallenge?.deliveryNotice || '');
      setInfo(`New 6-digit OTP issued for ${chosenChannel}.`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to send verification OTP.');
    } finally {
      setBusy(false);
    }
  };

  const verifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await memberApiPost('/api/portal/auth/otp/verify', { channel, code });
      await refreshMember();
      onNavigate('/portal/verify-membership');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Verification failed.');
    } finally {
      setBusy(false);
    }
  };

  if (!member) {
    return (
      <MemberShell currentPath="/portal/verify-contact" onNavigate={onNavigate}>
        <div className="max-w-md mx-auto rounded-2xl bg-white border border-[#E2E5E2] p-6 text-center space-y-3">
          <p className="text-sm font-medium text-[#1E241E]">Sign in required to verify your contact.</p>
          <button
            type="button"
            onClick={() => onNavigate('/portal/login')}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#2E7D32] text-white text-sm font-semibold"
          >
            Member Sign In
          </button>
        </div>
      </MemberShell>
    );
  }

  return (
    <MemberShell currentPath="/portal/verify-contact" onNavigate={onNavigate} title="Verify Contact">
      <div className="max-w-lg mx-auto rounded-3xl bg-white border border-[#E2E5E2] p-6 sm:p-7 shadow-sm space-y-5">
        <div>
          <p className="text-xs font-semibold text-[#2E7D32]">Step 2 of 5 · Contact Verification</p>
          <h1 className="font-display text-xl font-bold text-[#1E241E] mt-1">
            Verify Your Mobile Number or Email
          </h1>
          <p className="text-xs text-[#6B726B] mt-1">
            Registered Mobile: <span className="font-mono font-medium text-[#1E241E]">{member.mobileNumber}</span>
            {member.email ? ` · Email: ${member.email}` : ''}
          </p>
        </div>

        {(deliveryNotice || sandboxCode) && (
          <div className="rounded-2xl bg-[#FFFBEB] border border-[#FDE68A] p-3.5 text-xs text-[#78350F] space-y-1">
            <p className="font-semibold">Gateway Disclosure</p>
            <p>{deliveryNotice || 'External SMS/SMTP gateway is not configured in this sandbox.'}</p>
            {sandboxCode && (
              <p className="font-mono font-bold text-sm text-[#1E241E] pt-1">
                Sandbox Verification Code: {sandboxCode}
              </p>
            )}
          </div>
        )}

        {error && <ErrorBanner message={error} />}
        {info && (
          <div className="rounded-xl bg-[#EEF7EA] border border-[#C5E1B8] px-3.5 py-2.5 text-xs text-[#2E7D32]">
            {info}
          </div>
        )}

        {member.email && (
          <div className="grid grid-cols-2 gap-2">
            {(['mobile', 'email'] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setChannel(c)}
                className={`min-h-[44px] rounded-xl border text-xs font-semibold capitalize ${
                  channel === c
                    ? 'bg-[#EEF7EA] border-[#2E7D32] text-[#2E7D32]'
                    : 'bg-white border-[#DCDCDC] text-[#424242]'
                }`}
              >
                Verify via {c}
              </button>
            ))}
          </div>
        )}

        <form onSubmit={verifyOtp} className="space-y-4">
          <div>
            <label className={labelClass}>6-Digit OTP Verification Code</label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              required
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              placeholder="000000"
              className={`${inputClass} min-h-[48px] text-center font-mono text-lg tracking-widest`}
            />
          </div>

          <button
            type="submit"
            disabled={busy || code.length !== 6}
            className="w-full min-h-[48px] rounded-xl bg-[#2E7D32] text-white text-sm font-semibold hover:bg-[#246628] disabled:opacity-50"
          >
            {busy ? 'Verifying...' : 'Verify Contact & Continue'}
          </button>
        </form>

        <div className="flex items-center justify-between pt-2 border-t border-[#ECEEEC] text-xs">
          <button
            type="button"
            onClick={() => sendOtp(channel)}
            disabled={busy}
            className="min-h-[44px] text-[#2E7D32] font-semibold hover:underline"
          >
            Resend OTP Code
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/portal')}
            className="min-h-[44px] text-[#6B726B] hover:text-[#1E241E]"
          >
            Go to Dashboard
          </button>
        </div>
      </div>
    </MemberShell>
  );
}

/* -------------------------------------------------------------------------- */
/* Screen 4: Membership Verification Submission                               */
/* -------------------------------------------------------------------------- */

export function PortalMembershipVerifyPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { member, refreshMember } = useMemberAuth();
  const [membershipNumber, setMembershipNumber] = useState(member?.membershipNumber || '');
  const [dateOfBirth, setDateOfBirth] = useState(member?.dateOfBirth || '');
  const [branchOrOffice, setBranchOrOffice] = useState(member?.branchOrOffice || '');
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await memberApiPost('/api/portal/me/membership-verification', {
        membershipNumber,
        dateOfBirth,
        branchOrOffice,
        notes,
      });
      await refreshMember();
      onNavigate('/portal');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to submit verification details.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <MemberShell currentPath="/portal/verify-membership" onNavigate={onNavigate} title="Verify Membership">
      <div className="max-w-lg mx-auto rounded-3xl bg-white border border-[#E2E5E2] p-6 sm:p-7 shadow-sm space-y-5">
        <div>
          <p className="text-xs font-semibold text-[#2E7D32]">Step 3 & 4 of 5 · Cooperative Membership Verification</p>
          <h1 className="font-display text-xl font-bold text-[#1E241E] mt-1">
            Submit Your Membership Reference
          </h1>
          <p className="text-xs text-[#6B726B] mt-1">
            Authorized Membership Department staff verify your cooperative records before enabling full member-specific services.
          </p>
        </div>

        <div className="rounded-2xl bg-[#EFF6FF] border border-[#BFDBFE] p-3.5 text-xs text-[#1E3A8A] flex items-start gap-2.5">
          <ShieldCheck className="w-4 h-4 shrink-0 mt-0.5 text-[#1D4ED8]" />
          <span>
            Security Notice: QPSTEMPC never accepts or requests ATM PINs, CVVs, banking passwords, or OTPs for identity verification.
          </span>
        </div>

        {error && <ErrorBanner message={error} />}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className={labelClass}>Cooperative Membership Number / Reference</label>
            <input
              type="text"
              required
              value={membershipNumber}
              onChange={(e) => setMembershipNumber(e.target.value)}
              placeholder="e.g., QP-MEM-10492"
              className={`${inputClass} min-h-[44px]`}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Date of Birth</label>
              <input
                type="date"
                required
                value={dateOfBirth}
                onChange={(e) => setDateOfBirth(e.target.value)}
                className={`${inputClass} min-h-[44px]`}
              />
            </div>
            <div>
              <label className={labelClass}>Branch / School / Office</label>
              <input
                type="text"
                required
                value={branchOrOffice}
                onChange={(e) => setBranchOrOffice(e.target.value)}
                placeholder="e.g., Lucena Main / DepEd Quezon"
                className={`${inputClass} min-h-[44px]`}
              />
            </div>
          </div>

          <div>
            <label className={labelClass}>Additional Notes for Membership Team (Optional)</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Optional reference remarks..."
              className={inputClass}
            />
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full min-h-[48px] rounded-xl bg-[#2E7D32] text-white text-sm font-semibold hover:bg-[#246628] disabled:opacity-50"
          >
            {busy ? 'Submitting...' : 'Submit for Membership Verification'}
          </button>
        </form>

        <button
          type="button"
          onClick={() => onNavigate('/portal')}
          className="w-full min-h-[44px] text-xs font-medium text-[#6B726B] hover:text-[#1E241E]"
        >
          Skip for now — Continue with General Inquiries
        </button>
      </div>
    </MemberShell>
  );
}

/* -------------------------------------------------------------------------- */
/* Screen 5: Member Login                                                     */
/* -------------------------------------------------------------------------- */

export function PortalLoginPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { completeMemberLogin } = useMemberAuth();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [mfaChallengeToken, setMfaChallengeToken] = useState('');
  const [mfaCode, setMfaCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await memberApiPost<{
        mfaRequired?: boolean;
        mfaChallengeToken?: string;
        token?: string;
      }>('/api/portal/auth/login', { identifier, password });

      if (res.mfaRequired && res.mfaChallengeToken) {
        setMfaChallengeToken(res.mfaChallengeToken);
      } else if (res.token) {
        await completeMemberLogin(res.token);
        onNavigate('/portal');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to sign in.');
    } finally {
      setBusy(false);
    }
  };

  const handleMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await memberApiPost<{ token: string }>('/api/portal/auth/mfa/verify', {
        mfaChallengeToken,
        code: mfaCode,
      });
      await completeMemberLogin(res.token);
      onNavigate('/portal');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Invalid verification code.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <MemberShell currentPath="/portal/login" onNavigate={onNavigate} title="Member Sign In">
      <div className="max-w-md mx-auto rounded-3xl bg-white border border-[#E2E5E2] p-6 sm:p-7 shadow-sm space-y-5">
        <div className="grid grid-cols-2 p-1 rounded-xl bg-[#F3F5F3] border border-[#E2E5E2] text-xs font-semibold">
          <div className="py-2 px-3 rounded-lg bg-white text-[#2E7D32] shadow-xs text-center">
            Member Portal
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/internal')}
            className="py-2 px-3 rounded-lg text-[#5F665F] hover:text-[#1E241E] text-center transition-colors"
          >
            Staff (LINK Internal)
          </button>
        </div>

        <div>
          <h1 className="font-display text-xl font-bold text-[#1E241E]">
            {mfaChallengeToken ? 'Two-Factor Verification' : 'Member Portal Sign In'}
          </h1>
          <p className="text-xs text-[#6B726B] mt-1">
            {mfaChallengeToken
              ? 'Enter the 6-digit code from your authenticator app or a backup code.'
              : 'For cooperative members only. Sign in with your mobile number, email address, or member code.'}
          </p>
        </div>

        {error && <ErrorBanner message={error} />}

        {!mfaChallengeToken ? (
          <form onSubmit={handleLogin} className="space-y-4">
            <div>
              <label className={labelClass}>Mobile Number, Email, or Member Code</label>
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="09171234567 or MBR-2026-0001"
                className={`${inputClass} min-h-[44px]`}
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-xs font-medium text-[#424242]">Password</label>
                <button
                  type="button"
                  onClick={() => onNavigate('/portal/recover')}
                  className="text-xs font-semibold text-[#2E7D32] hover:underline"
                >
                  Forgot password?
                </button>
              </div>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={`${inputClass} min-h-[44px]`}
              />
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[48px] rounded-xl bg-[#2E7D32] text-white text-sm font-semibold hover:bg-[#246628] disabled:opacity-50"
            >
              {busy ? 'Signing in...' : 'Sign In'}
            </button>
          </form>
        ) : (
          <form onSubmit={handleMfa} className="space-y-4">
            <div>
              <label className={labelClass}>Authenticator or Backup Code</label>
              <input
                type="text"
                required
                value={mfaCode}
                onChange={(e) => setMfaCode(e.target.value)}
                placeholder="123456"
                className={`${inputClass} min-h-[48px] font-mono text-center text-lg tracking-widest`}
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[48px] rounded-xl bg-[#2E7D32] text-white text-sm font-semibold hover:bg-[#246628]"
            >
              {busy ? 'Verifying...' : 'Verify & Continue'}
            </button>
          </form>
        )}

        <div className="pt-3 border-t border-[#ECEEEC] flex flex-col gap-2 text-center text-xs text-[#6B726B]">
          <div>
            New to QPSTEMPC LINK?{' '}
            <button
              type="button"
              onClick={() => onNavigate('/portal/register')}
              className="font-semibold text-[#2E7D32] hover:underline"
            >
              Create Member Account
            </button>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/internal')}
            className="text-[#424242] hover:text-[#2E7D32] font-medium"
          >
            Cooperative Staff? Sign in to LINK Internal
          </button>
        </div>
      </div>
    </MemberShell>
  );
}

/* -------------------------------------------------------------------------- */
/* Screen 6: Password Recovery                                                */
/* -------------------------------------------------------------------------- */

export function PortalRecoveryPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [identifier, setIdentifier] = useState('');
  const [step, setStep] = useState<'request' | 'reset' | 'done'>('request');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [sandboxNotice, setSandboxNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await memberApiPost<{
        otpChallenge?: { sandboxVerificationCode?: string; deliveryNotice?: string };
      }>('/api/portal/auth/recovery/request', { identifier });
      if (res.otpChallenge?.sandboxVerificationCode) {
        setSandboxNotice(
          `${res.otpChallenge.deliveryNotice || ''} Sandbox Recovery Code: ${res.otpChallenge.sandboxVerificationCode}`
        );
      }
      setStep('reset');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to process recovery request.');
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      await memberApiPost('/api/portal/auth/recovery/reset', {
        identifier,
        code,
        newPassword,
        confirmPassword,
      });
      setStep('done');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Password reset failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <MemberShell currentPath="/portal/recover" onNavigate={onNavigate} title="Password Recovery">
      <div className="max-w-md mx-auto rounded-3xl bg-white border border-[#E2E5E2] p-6 sm:p-7 shadow-sm space-y-5">
        <div className="flex items-center gap-2.5">
          <KeyRound className="w-5 h-5 text-[#2E7D32]" />
          <h1 className="font-display text-xl font-bold text-[#1E241E]">Password Recovery</h1>
        </div>

        {error && <ErrorBanner message={error} />}

        {step === 'request' && (
          <form onSubmit={handleRequest} className="space-y-4">
            <p className="text-xs text-[#6B726B]">
              Enter your registered mobile number or email address to receive a 6-digit password reset code.
            </p>
            <div>
              <label className={labelClass}>Mobile Number or Email</label>
              <input
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                className={`${inputClass} min-h-[44px]`}
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[48px] rounded-xl bg-[#2E7D32] text-white text-sm font-semibold hover:bg-[#246628]"
            >
              {busy ? 'Sending Code...' : 'Send Recovery OTP'}
            </button>
          </form>
        )}

        {step === 'reset' && (
          <form onSubmit={handleReset} className="space-y-4">
            {sandboxNotice && (
              <div className="rounded-xl bg-[#FFFBEB] border border-[#FDE68A] p-3 text-xs text-[#78350F] font-mono">
                {sandboxNotice}
              </div>
            )}
            <div>
              <label className={labelClass}>6-Digit Recovery Code</label>
              <input
                type="text"
                required
                maxLength={6}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
                className={`${inputClass} min-h-[44px] font-mono text-center tracking-widest`}
              />
            </div>
            <div>
              <label className={labelClass}>New Password</label>
              <input
                type="password"
                required
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className={`${inputClass} min-h-[44px]`}
              />
            </div>
            <div>
              <label className={labelClass}>Confirm New Password</label>
              <input
                type="password"
                required
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className={`${inputClass} min-h-[44px]`}
              />
            </div>
            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[48px] rounded-xl bg-[#2E7D32] text-white text-sm font-semibold hover:bg-[#246628]"
            >
              {busy ? 'Resetting...' : 'Reset Password & Sign Out Other Devices'}
            </button>
          </form>
        )}

        {step === 'done' && (
          <div className="space-y-4 text-center">
            <CheckCircle2 className="w-10 h-10 text-[#2E7D32] mx-auto" />
            <p className="text-sm font-semibold text-[#1E241E]">Password Reset Successfully</p>
            <p className="text-xs text-[#6B726B]">
              All previous sessions were revoked for your security. Sign in with your new password.
            </p>
            <button
              type="button"
              onClick={() => onNavigate('/portal/login')}
              className="w-full min-h-[48px] rounded-xl bg-[#2E7D32] text-white text-sm font-semibold"
            >
              Return to Sign In
            </button>
          </div>
        )}
      </div>
    </MemberShell>
  );
}

/* -------------------------------------------------------------------------- */
/* Screen 18: Privacy & Terms                                                 */
/* -------------------------------------------------------------------------- */

export function PortalPrivacyTermsPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  return (
    <MemberShell currentPath="/portal/privacy" onNavigate={onNavigate} title="Privacy & Terms">
      <div className="max-w-3xl mx-auto rounded-3xl bg-white border border-[#E2E5E2] p-6 sm:p-8 space-y-5">
        <div className="flex items-center gap-2.5">
          <Lock className="w-5 h-5 text-[#2E7D32]" />
          <h1 className="font-display text-2xl font-bold text-[#1E241E]">
            Data Privacy Notice (RA 10173) & Portal Terms
          </h1>
        </div>
        <div className="space-y-4 text-sm text-[#424242] leading-relaxed">
          <section>
            <h2 className="font-semibold text-[#1E241E] mb-1">1. Purpose &amp; Lawful Basis for Collection</h2>
            <p>
              Quezon Public School Teachers and Employees Multi-Purpose Cooperative (QPSTEMPC) collects your full name, mobile number, optional email address, cooperative membership reference, office/branch affiliation, and inquiry records solely to verify your cooperative membership, route service requests to the responsible department, and maintain an auditable service history in accordance with Republic Act No. 10173 (Philippine Data Privacy Act of 2012) and Cooperative Development Authority (CDA) governance rules.
            </p>
          </section>
          <section>
            <h2 className="font-semibold text-[#1E241E] mb-1">2. Prohibited Credential Rule</h2>
            <p>
              QPSTEMPC staff and this Member Portal will never ask for your account password, ATM PIN, card CVV/CVC, or authentication OTP codes inside a conversation or membership verification form.
            </p>
          </section>
          <section>
            <h2 className="font-semibold text-[#1E241E] mb-1">3. Confidentiality &amp; Document Exchange</h2>
            <p>
              Uploaded supporting documents (JPG, JPEG, PNG, PDF) are stored privately and served only over authenticated connections to you and authorized cooperative staff handling your inquiry. Internal staff coordination notes remain strictly separated from member-facing channels.
            </p>
          </section>
          <section>
            <h2 className="font-semibold text-[#1E241E] mb-1">4. Data Retention &amp; Secure Disposal</h2>
            <p>
              Active member profiles and service conversations are retained for the duration of your cooperative membership and for statutory audit periods required under Philippine cooperative and tax regulations. Expired verification codes and revoked session tokens are periodically purged from the database. Upon approved erasure or account closure (subject to statutory cooperative record obligations), personal records are securely disposed of or anonymized.
            </p>
          </section>
          <section>
            <h2 className="font-semibold text-[#1E241E] mb-1">5. Your Rights as a Data Subject (RA 10173)</h2>
            <p>
              Under the Data Privacy Act of 2012, you have the right to be informed, to access and obtain a portable copy of your personal data, to request rectification of inaccurate details, to object to or restrict non-essential processing, and to request erasure or blocking of your data where legally permitted. Signed-in members may download a portable JSON copy of their portal records or submit a formal privacy request through their account settings or the Cooperative Data Protection Officer.
            </p>
          </section>
          <section>
            <h2 className="font-semibold text-[#1E241E] mb-1">6. Data Protection Officer &amp; National Privacy Commission</h2>
            <p>
              For privacy inquiries, data subject requests, or security incident reports, contact the QPSTEMPC Data Protection Officer (DPO) at the QPSTEMPC Main Office, Lucena City, Quezon (or via the designated Cooperative DPO email published in official cooperative advisories). You also have the right to lodge a complaint with the National Privacy Commission (NPC) at <span className="font-medium text-[#1E241E]">privacy.gov.ph</span>.
            </p>
          </section>
        </div>
        <div className="pt-3 border-t border-[#ECEEEC] flex gap-3">
          <button
            type="button"
            onClick={() => onNavigate('/portal/register')}
            className="min-h-[44px] px-4 py-2 rounded-xl bg-[#2E7D32] text-white text-xs font-semibold"
          >
            Proceed to Registration
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="min-h-[44px] px-4 py-2 rounded-xl border border-[#BDBDBD] bg-white text-xs font-semibold"
          >
            Back to Home
          </button>
        </div>
      </div>
    </MemberShell>
  );
}
