import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { apiGet, apiPatch, apiPost, apiPut, getAuthToken, setAuthToken } from '../lib/api.ts';
import { playIncomingMessageChime, showDesktopMessageAlert } from '../lib/messengerAlerts.ts';
import {
  clearAllOfflineQueuesForPrefix,
  clearOfflineQueue,
  flushOfflineQueue,
  setActiveOfflineScope,
} from '../lib/offlineQueue.ts';
import {
  disconnectRealtime,
  ensureRealtimeConnected,
  subscribeRealtime,
} from '../lib/realtimeClient.ts';
import type { NavFavorite, NavRecentPage, UserSessionProfile } from '../types/domain.ts';
import {
  DEFAULT_STAFF_THEME_ID,
  getCachedStaffTheme,
  normalizeStaffThemeId,
  setCachedStaffTheme,
  type StaffThemeId,
} from '../lib/staffThemes.ts';

interface BootstrapStatus {
  needsInitialSetup: boolean;
  requiresBootstrapPasscode: boolean;
  totalUsers: number;
  defaultDepartmentId: number | null;
}

interface AuthContextValue {
  user: UserSessionProfile | null;
  preferences: {
    email_notifications: number;
    in_app_notifications: number;
    digest_frequency: string;
    compact_tables: number;
    theme?: StaffThemeId;
  } | null;
  staffTheme: StaffThemeId;
  setStaffTheme: (themeId: StaffThemeId) => Promise<void>;
  bootstrapStatus: BootstrapStatus | null;
  loading: boolean;
  unreadNotifications: number;
  favorites: NavFavorite[];
  recentPages: NavRecentPage[];
  hasPermission: (perm: string) => boolean;
  refreshProfile: () => Promise<void>;
  refreshBootstrapStatus: () => Promise<void>;
  refreshNavigationState: () => Promise<void>;
  refreshUnreadCount: () => Promise<void>;
  recordRecentPage: (routePath: string, label: string) => Promise<void>;
  toggleFavorite: (routePath: string, label: string) => Promise<void>;
  completeLoginWithToken: (token: string) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserSessionProfile | null>(null);
  const [preferences, setPreferences] = useState<AuthContextValue['preferences']>(null);
  const [staffTheme, setStaffThemeState] = useState<StaffThemeId>(DEFAULT_STAFF_THEME_ID);
  const [bootstrapStatus, setBootstrapStatus] = useState<BootstrapStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [favorites, setFavorites] = useState<NavFavorite[]>([]);
  const [recentPages, setRecentPages] = useState<NavRecentPage[]>([]);

  const applyLoadedPreferences = useCallback(
    (loadedUser: UserSessionProfile, loadedPrefs: AuthContextValue['preferences']) => {
      const resolvedTheme = normalizeStaffThemeId(
        loadedPrefs?.theme ?? getCachedStaffTheme(loadedUser.id) ?? DEFAULT_STAFF_THEME_ID
      );
      setPreferences(loadedPrefs ? { ...loadedPrefs, theme: resolvedTheme } : null);
      setStaffThemeState(resolvedTheme);
      setCachedStaffTheme(loadedUser.id, resolvedTheme);
    },
    []
  );

  const refreshBootstrapStatus = useCallback(async () => {
    const status = await apiGet<BootstrapStatus>('/api/auth/bootstrap-status');
    setBootstrapStatus(status);
  }, []);

  const refreshUnreadCount = useCallback(async () => {
    try {
      const data = await apiGet<{ unreadCount: number }>('/api/collab/notifications');
      setUnreadNotifications(data.unreadCount);
    } catch {
      // ignore if user lacks session
    }
  }, []);

  const refreshNavigationState = useCallback(async () => {
    try {
      const data = await apiGet<{ favorites: NavFavorite[]; recent: NavRecentPage[] }>(
        '/api/auth/navigation-state'
      );
      setFavorites(data.favorites);
      setRecentPages(data.recent);
    } catch {
      // ignore
    }
  }, []);

  const refreshProfile = useCallback(async () => {
    const data = await apiGet<{
      user: UserSessionProfile;
      preferences: AuthContextValue['preferences'];
    }>('/api/auth/me');
    setUser(data.user);
    applyLoadedPreferences(data.user, data.preferences);
  }, [applyLoadedPreferences]);

  const setStaffTheme = useCallback(
    async (themeId: StaffThemeId) => {
      const normalized = normalizeStaffThemeId(themeId);
      setStaffThemeState(normalized);
      setPreferences((prev) =>
        prev
          ? { ...prev, theme: normalized }
          : {
              email_notifications: 1,
              in_app_notifications: 1,
              digest_frequency: 'daily',
              compact_tables: 0,
              theme: normalized,
            }
      );
      if (user?.id) {
        setCachedStaffTheme(user.id, normalized);
        await apiPut('/api/auth/preferences', { theme: normalized });
      }
    },
    [user?.id]
  );

  const completeLoginWithToken = useCallback(
    async (token: string) => {
      setAuthToken(token);
      await refreshProfile();
      await Promise.all([refreshBootstrapStatus(), refreshNavigationState(), refreshUnreadCount()]);
    },
    [refreshProfile, refreshBootstrapStatus, refreshNavigationState, refreshUnreadCount]
  );

  const logout = useCallback(async () => {
    try {
      await apiPost('/api/auth/logout');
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
    disconnectRealtime('staff');
    if (user?.id) {
      clearOfflineQueue(`staff:${user.id}`);
    }
    clearOfflineQueue('staff');
    clearAllOfflineQueuesForPrefix('staff');
    setActiveOfflineScope('staff');
    setAuthToken(null);
    setUser(null);
    setPreferences(null);
    setStaffThemeState(DEFAULT_STAFF_THEME_ID);
    setFavorites([]);
    setRecentPages([]);
    setUnreadNotifications(0);
    await refreshBootstrapStatus();
  }, [refreshBootstrapStatus, user?.id]);

  const lastRecordedRouteRef = useRef<string | null>(null);

  const recordRecentPage = useCallback(
    async (routePath: string, label: string) => {
      if (!user) return;
      if (lastRecordedRouteRef.current === routePath) return;
      lastRecordedRouteRef.current = routePath;
      setRecentPages((prev) => {
        const filtered = prev.filter((item) => item.route_path !== routePath);
        return [
          {
            route_path: routePath,
            label,
            visited_at: new Date().toISOString(),
          },
          ...filtered,
        ].slice(0, 12);
      });
      try {
        await apiPost('/api/auth/recent-pages', { routePath, label });
      } catch {
        // non-blocking
      }
    },
    [user]
  );

  const toggleFavorite = useCallback(
    async (routePath: string, label: string) => {
      if (!user) return;
      await apiPost('/api/auth/favorites', { routePath, label });
      await refreshNavigationState();
    },
    [user, refreshNavigationState]
  );

  const hasPermission = useCallback(
    (perm: string) => {
      if (!user) return false;
      return user.permissions.includes(perm);
    },
    [user]
  );

  // Hydrate staff session automatically from HttpOnly session cookie on page reload
  useEffect(() => {
    let active = true;
    (async () => {
      await Promise.all([
        refreshBootstrapStatus().catch(() => {}),
        (async () => {
          try {
            const data = await apiGet<{
              user: UserSessionProfile;
              preferences: AuthContextValue['preferences'];
            }>('/api/auth/me');
            if (!active) return;
            setUser(data.user);
            applyLoadedPreferences(data.user, data.preferences);
            await Promise.all([refreshNavigationState(), refreshUnreadCount()]);
          } catch {
            // No active staff cookie session
          }
        })(),
      ]);
      if (active) setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [applyLoadedPreferences, refreshBootstrapStatus, refreshNavigationState, refreshUnreadCount]);

  // Apply user table density preference globally across all operational views
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.dataset.density = preferences?.compact_tables ? 'compact' : 'comfortable';
  }, [preferences?.compact_tables]);

  // Global real-time WebSocket sync + audio/desktop alerts while staff user is signed in
  useEffect(() => {
    if (!user) {
      disconnectRealtime('staff');
      return;
    }

    ensureRealtimeConnected('staff', getAuthToken());
    const unsub = subscribeRealtime('staff', (evt) => {
      if (evt.type === 'message:created') {
        const msg = evt.message as { sender_type?: string; sender_name?: string; body?: string } | undefined;
        if (msg?.sender_type === 'member') {
          void refreshUnreadCount();
          playIncomingMessageChime();
          showDesktopMessageAlert(
            `New Member Message${msg.sender_name ? ` from ${msg.sender_name}` : ''}`,
            msg.body || 'A cooperative member sent a message.',
            '/member-comms'
          );
        }
      } else if (evt.type === 'conversation:created') {
        void refreshUnreadCount();
        playIncomingMessageChime();
        showDesktopMessageAlert(
          'New Member Inquiry',
          String(evt.subject || 'A new member conversation has arrived in the inbox.'),
          '/member-comms'
        );
      } else if (evt.type === 'attachment:uploaded' && evt.sender_type === 'member') {
        void refreshUnreadCount();
        playIncomingMessageChime();
        showDesktopMessageAlert(
          `Member Attachment${evt.sender_name ? ` from ${String(evt.sender_name)}` : ''}`,
          `Uploaded ${String(evt.filename || 'a file')}`,
          '/member-comms'
        );
      } else if (evt.type === 'notification:created') {
        if (typeof evt.unreadCount === 'number') {
          setUnreadNotifications(evt.unreadCount);
        } else {
          setUnreadNotifications((c) => c + 1);
        }
        const notif = evt.notification as { title?: string; body?: string; link_path?: string } | undefined;
        if (notif && preferences?.in_app_notifications !== 0) {
          playIncomingMessageChime();
          showDesktopMessageAlert(
            notif.title || 'QPSTEMPC LINK Notification',
            notif.body || 'You have a new operational update.',
            notif.link_path || '/notifications'
          );
        }
      }
    });

    const userScope = `staff:${user.id}`;
    setActiveOfflineScope(userScope);

    const replayOfflineActions = () => {
      void flushOfflineQueue(async (item) => {
        const headers = item.idempotencyKey ? { 'X-Idempotency-Key': item.idempotencyKey } : undefined;
        if (item.method === 'POST') {
          await apiPost(item.path, item.body, headers);
        } else if (item.method === 'PATCH') {
          await apiPatch(item.path, item.body, headers);
        } else if (item.method === 'PUT') {
          await apiPut(item.path, item.body, headers);
        }
      }, userScope);
    };

    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      replayOfflineActions();
    }
    window.addEventListener('online', replayOfflineActions);

    return () => {
      unsub();
      window.removeEventListener('online', replayOfflineActions);
    };
  }, [user, preferences?.in_app_notifications, refreshUnreadCount]);

  const contextValue = useMemo<AuthContextValue>(
    () => ({
      user,
      preferences,
      staffTheme,
      setStaffTheme,
      bootstrapStatus,
      loading,
      unreadNotifications,
      favorites,
      recentPages,
      hasPermission,
      refreshProfile,
      refreshBootstrapStatus,
      refreshNavigationState,
      refreshUnreadCount,
      recordRecentPage,
      toggleFavorite,
      completeLoginWithToken,
      logout,
    }),
    [
      user,
      preferences,
      staffTheme,
      setStaffTheme,
      bootstrapStatus,
      loading,
      unreadNotifications,
      favorites,
      recentPages,
      hasPermission,
      refreshProfile,
      refreshBootstrapStatus,
      refreshNavigationState,
      refreshUnreadCount,
      recordRecentPage,
      toggleFavorite,
      completeLoginWithToken,
      logout,
    ]
  );

  return <AuthContext.Provider value={contextValue}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
