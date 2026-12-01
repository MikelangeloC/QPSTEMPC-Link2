import React, { useEffect, useState } from 'react';
import {
  Award,
  CalendarDays,
  BedDouble,
  Bell,
  Building2,
  ClipboardCheck,
  Home,
  LogOut,
  MessageSquare,
  Shield,
  User,
  UserPlus,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useMemberAuth } from '../../context/MemberAuthContext.tsx';
import {
  getBrowserNotificationPermission,
  isSoundAlertsEnabled,
  playIncomingMessageChime,
  requestBrowserNotificationPermission,
  setSoundAlertsEnabled,
} from '../../lib/messengerAlerts.ts';
import { OfflineIndicator, PWAInstallButton } from '../pwa/PWAComponents.tsx';
import { ONLINE_SERVICES_TRANSACTIONS_DEFERRED } from '../../lib/onlineServicesStatus.ts';

export function MemberShell({
  currentPath,
  onNavigate,
  title,
  fullViewport = false,
  hideMobileBottomNav = false,
  children,
}: {
  currentPath: string;
  onNavigate: (path: string) => void;
  title?: string;
  fullViewport?: boolean;
  hideMobileBottomNav?: boolean;
  children: React.ReactNode;
}) {
  const { member, unreadNotifications, unreadReplies, pendingComakerCount, logoutMember } = useMemberAuth();
  const [soundOn, setSoundOn] = useState(() => isSoundAlertsEnabled());
  const [tourOpen, setTourOpen] = useState(false);
  const [tourStep, setTourStep] = useState(0);

  useEffect(() => {
    if (!member) return;
    const completed = window.localStorage.getItem(`qpstempc_member_tour_v1:${member.id}`);
    if (completed) return;
    const timer = window.setTimeout(() => setTourOpen(true), 900);
    return () => window.clearTimeout(timer);
  }, [member]);

  const handleToggleAlerts = async () => {
    const next = !soundOn;
    setSoundOn(next);
    setSoundAlertsEnabled(next);
    if (next) {
      playIncomingMessageChime();
      if (getBrowserNotificationPermission() === 'default') {
        await requestBrowserNotificationPermission();
      }
    }
  };

  const isAuthPage =
    currentPath === '/portal/login' ||
    currentPath === '/portal/register' ||
    currentPath === '/portal/recover';

  const visibleComakerBadge = ONLINE_SERVICES_TRANSACTIONS_DEFERRED ? 0 : pendingComakerCount;

  const tourSteps = [
    {
      title: 'Welcome to QPSTEMPC LINK',
      body: 'Your member portal brings services, conversations, appointments, and cooperative benefits together.',
    },
    {
      title: 'Find Cooperative Services',
      body: 'Use Online Services for membership, loan, savings, and Sukli-related requests.',
    },
    {
      title: 'Message the Cooperative',
      body: 'Start or continue a conversation and send secure documents directly to the right department.',
    },
    {
      title: 'Track Benefits & Appointments',
      body: 'Open Benefits for your account summary and Appointments to schedule a cooperative consultation.',
    },
  ];

  const finishTour = () => {
    if (member) {
      window.localStorage.setItem(`qpstempc_member_tour_v1:${member.id}`, 'completed');
    }
    setTourOpen(false);
  };

  const navItems = member
    ? [
        { path: '/portal', label: 'Home', icon: Home },
        { path: '/portal/services', label: 'Services', icon: ClipboardCheck, badge: visibleComakerBadge },
        { path: '/portal/conversations', label: 'Messages', icon: MessageSquare, badge: unreadReplies },
        { path: '/portal/notifications', label: 'Alerts', icon: Bell, badge: unreadNotifications },
        { path: '/portal/profile', label: 'Account', icon: User },
      ]
    : [
        { path: '/', label: 'Portal', icon: Home },
        { path: '/portal/dormitel', label: 'Dormitel', icon: BedDouble },
        { path: '/portal/apply-membership', label: 'Join Coop', icon: UserPlus },
        { path: '/portal/login', label: 'Sign In', icon: User },
      ];

  return (
    <div
      className={
        fullViewport
          ? 'h-[100dvh] flex flex-col bg-[#F5F5F5] text-[#424242] overflow-hidden'
          : 'min-h-screen flex flex-col bg-[#F5F5F5] text-[#424242]'
      }
    >
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[60] focus:px-4 focus:py-2 focus:rounded-md focus:bg-[#2E7D32] focus:text-white focus:text-sm focus:font-medium focus:shadow-md"
      >
        Skip to main content
      </a>
      <OfflineIndicator />

      {/* Compact Top App Bar (52px height — respects ≤15% mobile sticky cap alongside bottom bar) */}
      <header className="sticky top-0 z-30 h-[52px] bg-white border-b border-[#E2E5E2] px-4 sm:px-6 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <button
            type="button"
            onClick={() => onNavigate(member ? '/portal' : '/')}
            className="flex items-center gap-2.5 min-h-[44px] min-w-0 text-left"
          >
            <img
              src="/icon.svg"
              alt="QPSTEMPC Emblem"
              className="w-8 h-8 rounded-lg shrink-0"
            />
            <div className="min-w-0">
              <p className="font-display font-bold text-sm text-[#1E241E] truncate leading-tight">
                {title || 'QPSTEMPC LINK'}
              </p>
              <p className="text-[11px] text-[#6B726B] truncate leading-tight">Member Portal</p>
            </div>
          </button>
        </div>

        {/* Desktop primary navigation */}
        <nav aria-label="Member Portal navigation" className="hidden lg:flex items-center gap-1">
          {(member
            ? [
                { path: '/portal', label: 'Dashboard' },
                { path: '/portal/services', label: 'Online Services', badge: visibleComakerBadge },
                { path: '/portal/benefits', label: 'Benefits' },
                { path: '/portal/appointments', label: 'Appointments' },
                { path: '/portal/loan-estimator', label: 'Loan Estimator' },
                { path: '/portal/dormitel', label: 'Dormitel' },
                { path: '/portal/conversations', label: 'Messages', badge: unreadReplies },
                { path: '/portal/notifications', label: 'Notifications', badge: unreadNotifications },
              ]
            : [
                { path: '/', label: 'Home' },
                { path: '/portal/loan-estimator', label: 'Loan Estimator' },
                { path: '/portal/dormitel', label: 'Dormitel' },
                { path: '/portal/apply-membership', label: 'Join Coop' },
                { path: '/portal/help', label: 'Help Center' },
                { path: '/portal/announcements', label: 'Announcements' },
              ]
          ).map((item) => {
            const active =
              item.path === '/portal' || item.path === '/'
                ? currentPath === item.path
                : currentPath.startsWith(item.path);
            return (
              <button
                key={item.path}
                type="button"
                onClick={() => onNavigate(item.path)}
                aria-current={active ? 'page' : undefined}
                className={`min-h-[40px] px-3 py-1.5 rounded-lg text-sm font-medium transition-colors inline-flex items-center gap-1.5 whitespace-nowrap ${
                  active
                    ? 'bg-[#EEF7EA] text-[#2E7D32] font-semibold'
                    : 'text-[#424242] hover:bg-[#F5F5F5] hover:text-[#1E241E]'
                }`}
              >
                <span>{item.label}</span>
                {'badge' in item && Number(item.badge) > 0 && (
                  <span className="font-mono text-xs font-bold text-[#2E7D32] tabular-nums">
                    ({item.badge})
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex items-center gap-2 shrink-0">
          <PWAInstallButton compact />

          {member ? (
            <>
              <button
                type="button"
                onClick={() => void handleToggleAlerts()}
                title={soundOn ? 'Sound & desktop alerts on (click to mute)' : 'Alerts muted (click to enable)'}
                aria-label={soundOn ? 'Mute message alerts' : 'Enable message alerts'}
                className={`inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl transition-colors ${
                  soundOn
                    ? 'text-[#2E7D32] hover:bg-[#EEF7EA]'
                    : 'text-[#8A948A] hover:bg-[#F5F5F5]'
                }`}
              >
                {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('/portal/security')}
                aria-label="Account Security"
                className="hidden sm:inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-xl text-[#424242] hover:bg-[#F5F5F5]"
              >
                <Shield className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={async () => {
                  await logoutMember();
                  onNavigate('/');
                }}
                className="inline-flex items-center gap-1.5 min-h-[44px] px-3 py-1.5 rounded-xl border border-[#DCDCDC] bg-white text-xs font-medium text-[#424242] hover:bg-[#FEF2F2] hover:text-[#B91C1C]"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Sign Out</span>
              </button>
            </>
          ) : (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onNavigate('/internal')}
                className="hidden sm:inline-flex items-center gap-1.5 min-h-[44px] px-3 py-1.5 rounded-xl border border-[#DCDCDC] bg-white text-xs font-medium text-[#424242] hover:bg-[#F5F5F5] whitespace-nowrap"
              >
                <Building2 className="w-3.5 h-3.5 text-[#2E7D32]" />
                <span>Staff LINK Internal</span>
              </button>
              {!isAuthPage && (
                <button
                  type="button"
                  onClick={() => onNavigate('/portal/login')}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-[#2E7D32] text-white text-xs sm:text-sm font-semibold hover:bg-[#246628] whitespace-nowrap"
                >
                  Member Sign In
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      {/* Main Content */}
      <main
        id="main-content"
        tabIndex={-1}
        className={
          fullViewport
            ? `flex-1 min-h-0 w-full flex flex-col overflow-hidden focus:outline-none ${
                hideMobileBottomNav ? 'pb-0' : 'pb-14 lg:pb-0'
              }`
            : 'flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 py-5 pb-24 lg:pb-10 focus:outline-none'
        }
      >
        {children}
      </main>

      {/* Subtle footer on desktop (omitted in full-viewport Messenger mode) */}
      {!fullViewport && (
        <footer className="hidden lg:block border-t border-[#E2E5E2] bg-white py-4 px-6 text-xs text-[#6B726B]">
          <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
            <span>QPSTEMPC LINK Member Portal · Connected directly with LINK Internal Departments</span>
            <div className="flex items-center gap-4">
              <button type="button" onClick={() => onNavigate('/portal/loan-estimator')} className="hover:text-[#2E7D32]">
                Loan Estimator
              </button>
              <button type="button" onClick={() => onNavigate('/portal/help')} className="hover:text-[#2E7D32]">
                Help Center
              </button>
              <button type="button" onClick={() => onNavigate('/portal/privacy')} className="hover:text-[#2E7D32]">
                Data Privacy & Terms
              </button>
              <button type="button" onClick={() => onNavigate('/internal')} className="hover:text-[#2E7D32] font-medium">
                Staff LINK Internal Portal
              </button>
            </div>
          </div>
        </footer>
      )}

      {/* Mobile Bottom Tab Bar (56px height, 44px+ hitboxes, ≤15% aggregate sticky surface height) */}
      {!hideMobileBottomNav && (
        <nav
          aria-label="Mobile navigation"
          className={`lg:hidden fixed bottom-0 left-0 right-0 z-40 h-14 bg-white border-t border-[#E2E5E2] grid ${
            member ? 'grid-cols-5' : 'grid-cols-4'
          } items-center px-1`}
        >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active =
            item.path === '/portal' || item.path === '/'
              ? currentPath === item.path
              : currentPath.startsWith(item.path);
          return (
            <button
              key={item.path}
              type="button"
              onClick={() => onNavigate(item.path)}
              aria-current={active ? 'page' : undefined}
              className={`relative min-h-[44px] flex flex-col items-center justify-center rounded-xl transition-colors ${
                active ? 'text-[#2E7D32] font-semibold' : 'text-[#6B726B]'
              }`}
            >
              <div className="relative">
                <Icon className="w-5 h-5" />
                {'badge' in item && Number(item.badge) > 0 && (
                  <span className="absolute -top-1 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-[#2E7D32] text-white text-[10px] font-mono flex items-center justify-center">
                    {item.badge}
                  </span>
                )}
              </div>
              <span className="text-[11px] leading-tight mt-0.5">{item.label}</span>
            </button>
          );
        })}
        </nav>
      )}

      {tourOpen && member && (
        <div className="fixed inset-0 z-[70] bg-[#1E241E]/45 backdrop-blur-[1px] p-4 flex items-end sm:items-center justify-center">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Member portal walkthrough"
            className="w-full max-w-md rounded-3xl bg-white border border-[#DCDCDC] shadow-2xl p-5 sm:p-6"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[11px] uppercase tracking-wide font-semibold text-[#2E7D32]">
                  Quick Tour · {tourStep + 1} of {tourSteps.length}
                </p>
                <h2 className="font-display text-lg font-bold text-[#1E241E] mt-1">
                  {tourSteps[tourStep].title}
                </h2>
              </div>
              <button
                type="button"
                onClick={finishTour}
                aria-label="Close walkthrough"
                className="w-10 h-10 rounded-xl text-[#616961] hover:bg-[#F5F5F5] inline-flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-[#616961] leading-relaxed mt-3">
              {tourSteps[tourStep].body}
            </p>
            <div className="mt-5 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={finishTour}
                className="min-h-[44px] px-3 text-xs font-semibold text-[#616961]"
              >
                Skip Tour
              </button>
              <button
                type="button"
                onClick={() => {
                  if (tourStep === tourSteps.length - 1) {
                    finishTour();
                  } else {
                    setTourStep((step) => step + 1);
                  }
                }}
                className="min-h-[44px] px-5 rounded-xl bg-[#2E7D32] text-white text-sm font-semibold"
              >
                {tourStep === tourSteps.length - 1 ? 'Finish' : 'Next'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function MemberStatusNotice({
  status,
  onNavigate,
}: {
  status: string;
  onNavigate: (path: string) => void;
}) {
  if (status === 'verified_member') {
    return (
      <div className="rounded-2xl bg-[#EEF7EA] border border-[#C5E1B8] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-[#2E7D32]">Verified Cooperative Member</p>
          <p className="text-xs text-[#375A39] mt-0.5">
            Your cooperative membership is verified. You have full access to department conversations and member services.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('/portal/conversations/new')}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#2E7D32] text-white text-xs font-semibold hover:bg-[#246628] whitespace-nowrap shrink-0"
        >
          Start New Conversation
        </button>
      </div>
    );
  }

  if (status === 'registered') {
    return (
      <div className="rounded-2xl bg-[#FFFBEB] border border-[#FDE68A] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-[#92400E]">Step 2 Required: Verify Mobile or Email</p>
          <p className="text-xs text-[#78350F] mt-0.5">
            Complete your 6-digit OTP verification to unlock membership verification and inquiry updates.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('/portal/verify-contact')}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#2E7D32] text-white text-xs font-semibold whitespace-nowrap shrink-0"
        >
          Verify Contact Now
        </button>
      </div>
    );
  }

  if (status === 'contact_verified') {
    return (
      <div className="rounded-2xl bg-[#EFF6FF] border border-[#BFDBFE] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-[#1E40AF]">Next Step: Verify Cooperative Membership</p>
          <p className="text-xs text-[#1E3A8A] mt-0.5">
            You can submit general inquiries now, or submit your QPSTEMPC membership reference to access full member services.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onNavigate('/portal/verify-membership')}
          className="min-h-[44px] px-4 py-2 rounded-xl bg-[#2E7D32] text-white text-xs font-semibold whitespace-nowrap shrink-0"
        >
          Submit Membership Info
        </button>
      </div>
    );
  }

  if (status === 'verification_pending') {
    return (
      <div className="rounded-2xl bg-[#FFFBEB] border border-[#FDE68A] p-4">
        <p className="text-sm font-semibold text-[#92400E]">Membership Verification Pending Review</p>
        <p className="text-xs text-[#78350F] mt-0.5">
          Authorized Membership personnel are reviewing your submission. General inquiries remain available while waiting.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-2xl bg-[#FEF2F2] border border-[#FECACA] p-4">
      <p className="text-sm font-semibold text-[#991B1B]">Account Access {status === 'suspended' ? 'Suspended' : 'Restricted'}</p>
      <p className="text-xs text-[#7F1D1D] mt-0.5">
        Some actions are currently limited. Please reach out to QPSTEMPC Membership or view the Help Center.
      </p>
    </div>
  );
}
