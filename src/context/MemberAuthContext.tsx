import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  getMemberAuthToken,
  memberApiGet,
  memberApiPost,
  setMemberAuthToken,
} from '../lib/api.ts';
import { playIncomingMessageChime, showDesktopMessageAlert } from '../lib/messengerAlerts.ts';
import { clearAllOfflineQueuesForPrefix, clearOfflineQueue } from '../lib/offlineQueue.ts';
import {
  disconnectRealtime,
  ensureRealtimeConnected,
  subscribeRealtime,
} from '../lib/realtimeClient.ts';

export type MemberStatus =
  | 'registered'
  | 'contact_verified'
  | 'verification_pending'
  | 'verified_member'
  | 'suspended'
  | 'restricted';

export interface MemberProfile {
  id: number;
  memberCode: string;
  mobileNumber: string;
  email: string | null;
  fullName: string;
  employeeNumber: string;
  membershipNumber: string;
  dateOfBirth: string;
  branchOrOffice: string;
  address: string;
  occupationOrAgency: string;
  accountStatus: MemberStatus;
  mobileVerified: boolean;
  emailVerified: boolean;
  mfaEnabled: boolean;
  storageUsedBytes: number;
  storageQuotaBytes: number;
  verificationSubmittedAt: string | null;
  verifiedAt: string | null;
  restrictionReason: string;
  lastLoginAt: string | null;
  createdAt: string;
}

interface MemberAuthContextValue {
  member: MemberProfile | null;
  token: string | null;
  unreadNotifications: number;
  unreadReplies: number;
  pendingComakerCount: number;
  activeApplicationCount: number;
  loading: boolean;
  completeMemberLogin: (token: string) => Promise<MemberProfile>;
  refreshMember: () => Promise<MemberProfile | null>;
  logoutMember: () => Promise<void>;
}

const MemberAuthContext = createContext<MemberAuthContextValue | null>(null);

interface MemberDashboardMetricsPayload {
  member: MemberProfile;
  metrics: {
    unreadNotifications: number;
    unreadReplies: number;
    pendingComakerCount?: number;
    activeApplicationCount?: number;
  };
}

export function MemberAuthProvider({ children }: { children: React.ReactNode }) {
  const [member, setMember] = useState<MemberProfile | null>(null);
  const [token, setToken] = useState<string | null>(() => getMemberAuthToken());
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [unreadReplies, setUnreadReplies] = useState(0);
  const [pendingComakerCount, setPendingComakerCount] = useState(0);
  const [activeApplicationCount, setActiveApplicationCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const applyDashboardSnapshot = useCallback((dash: MemberDashboardMetricsPayload) => {
    setMember(dash.member);
    setUnreadNotifications(dash.metrics.unreadNotifications);
    setUnreadReplies(dash.metrics.unreadReplies);
    setPendingComakerCount(dash.metrics.pendingComakerCount ?? 0);
    setActiveApplicationCount(dash.metrics.activeApplicationCount ?? 0);
  }, []);

  const refreshMember = useCallback(async (): Promise<MemberProfile | null> => {
    try {
      const dash = await memberApiGet<MemberDashboardMetricsPayload>('/api/portal/me/dashboard', { fresh: true });
      applyDashboardSnapshot(dash);
      return dash.member;
    } catch {
      return null;
    }
  }, [applyDashboardSnapshot]);

  const completeMemberLogin = useCallback(
    async (newToken: string): Promise<MemberProfile> => {
      setLoading(true);
      try {
        setMemberAuthToken(newToken);
        setToken(newToken);
        const dash = await memberApiGet<MemberDashboardMetricsPayload>('/api/portal/me/dashboard', { fresh: true });
        applyDashboardSnapshot(dash);
        return dash.member;
      } finally {
        setLoading(false);
      }
    },
    [applyDashboardSnapshot]
  );

  const logoutMember = useCallback(async () => {
    try {
      await memberApiPost('/api/portal/auth/logout');
    } catch {
      // session may already be expired
    }
    try {
      const keysToClear: string[] = [];
      for (let i = 0; i < window.sessionStorage.length; i++) {
        const k = window.sessionStorage.key(i);
        if (k && k.startsWith('qpstempc_draft:')) keysToClear.push(k);
      }
      for (const k of keysToClear) window.sessionStorage.removeItem(k);
    } catch {
      // ignore storage restrictions
    }
    disconnectRealtime('member');
    if (member?.id) {
      clearOfflineQueue(`member:${member.id}`);
    }
    clearOfflineQueue('member');
    clearAllOfflineQueuesForPrefix('member');
    setMemberAuthToken(null);
    setToken(null);
    setMember(null);
    setUnreadNotifications(0);
    setUnreadReplies(0);
    setPendingComakerCount(0);
    setActiveApplicationCount(0);
  }, [member?.id]);

  // Hydrate member session automatically from HttpOnly cookie on page load / PWA relaunch
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const dash = await memberApiGet<MemberDashboardMetricsPayload>('/api/portal/me/dashboard');
        if (!active) return;
        applyDashboardSnapshot(dash);
      } catch {
        // Not signed in as a member
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [applyDashboardSnapshot]);

  // Global real-time WebSocket sync + audio/desktop alerts while member is signed in
  useEffect(() => {
    if (!member) {
      disconnectRealtime('member');
      return;
    }

    ensureRealtimeConnected('member', getMemberAuthToken());
    const unsub = subscribeRealtime('member', (evt) => {
      if (evt.type === 'message:created') {
        const msg = evt.message as { sender_type?: string; sender_name?: string; body?: string } | undefined;
        if (msg?.sender_type === 'staff') {
          void refreshMember();
          playIncomingMessageChime();
          const convPath = evt.conversationId
            ? `/portal/conversations/${Number(evt.conversationId)}`
            : '/portal/conversations';
          showDesktopMessageAlert(
            `QPSTEMPC Reply${msg.sender_name ? ` · ${msg.sender_name}` : ''}`,
            msg.body || 'Cooperative staff replied to your conversation.',
            convPath
          );
        }
      } else if (evt.type === 'attachment:uploaded' && evt.sender_type === 'staff') {
        void refreshMember();
        playIncomingMessageChime();
        const convPath = evt.conversationId
          ? `/portal/conversations/${Number(evt.conversationId)}`
          : '/portal/conversations';
        showDesktopMessageAlert(
          'New File from QPSTEMPC Staff',
          `Shared ${String(evt.filename || 'an attachment')}`,
          convPath
        );
      } else if (evt.type === 'comaker:requested') {
        void refreshMember();
        playIncomingMessageChime();
        showDesktopMessageAlert(
          'Co-Maker Approval Requested',
          `A fellow QPSTEMPC member nominated you as a co-maker${evt.referenceCode ? ` (${String(evt.referenceCode)})` : ''}.`,
          '/portal/services?tab=comakers'
        );
      } else if (
        evt.type === 'application:updated' ||
        evt.type === 'conversation:updated' ||
        evt.type === 'dormitel:updated'
      ) {
        void refreshMember();
      }
    });

    return () => {
      unsub();
    };
  }, [member, refreshMember]);

  const contextValue = useMemo<MemberAuthContextValue>(
    () => ({
      member,
      token,
      unreadNotifications,
      unreadReplies,
      pendingComakerCount,
      activeApplicationCount,
      loading,
      completeMemberLogin,
      refreshMember,
      logoutMember,
    }),
    [
      member,
      token,
      unreadNotifications,
      unreadReplies,
      pendingComakerCount,
      activeApplicationCount,
      loading,
      completeMemberLogin,
      refreshMember,
      logoutMember,
    ]
  );

  return <MemberAuthContext.Provider value={contextValue}>{children}</MemberAuthContext.Provider>;
}

export function useMemberAuth(): MemberAuthContextValue {
  const ctx = useContext(MemberAuthContext);
  if (!ctx) throw new Error('useMemberAuth must be used inside MemberAuthProvider');
  return ctx;
}
