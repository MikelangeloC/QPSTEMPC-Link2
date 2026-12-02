import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  BedDouble,
  Bell,
  BookOpen,
  Building2,
  Calculator,
  Calendar,
  CheckSquare,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  FileText,
  FlaskConical,
  FolderKanban,
  Home,
  LogOut,
  Menu,
  MessageSquare,
  Network,
  Plus,
  Printer,
  Search,
  Settings,
  ShieldCheck,
  Star,
  UserCheck,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext.tsx';
import { apiGet } from '../../lib/api.ts';
import {
  getBrowserNotificationPermission,
  isSoundAlertsEnabled,
  playIncomingMessageChime,
  requestBrowserNotificationPermission,
  setSoundAlertsEnabled,
} from '../../lib/messengerAlerts.ts';
import { OfflineIndicator, PWAInstallButton } from '../pwa/PWAComponents.tsx';
import { StaffThemeHeaderMenu } from './StaffThemePicker.tsx';
import { STAFF_THEMES, getStaffTheme, type StaffThemeId } from '../../lib/staffThemes.ts';
import { useFeedback } from '../../context/FeedbackContext.tsx';
import emblemMarkImg from '../../assets/images/cooperative_emblem_mark_1795318307648.jpg';
import type { Department } from '../../types/domain.ts';

interface NavItem {
  path: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  permission?: string;
  anyPermissions?: string[];
}

interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
}

const PRIMARY_NAV_GROUPS: NavGroup[] = [
  {
    id: 'operations',
    label: 'Core Operations',
    items: [
      { path: '/', label: 'Command Center', icon: Home, permission: 'dashboard.view' },
      { path: '/tasks', label: 'Tasks & Workflows', icon: CheckSquare, permission: 'tasks.read' },
      { path: '/requests', label: 'Requests', icon: ArrowLeftRight, permission: 'requests.read' },
      { path: '/approvals', label: 'Approval Center', icon: UserCheck, permission: 'approvals.read' },
      { path: '/departments', label: 'Departments', icon: Building2, permission: 'departments.workspace' },
    ],
  },
  {
    id: 'member-services',
    label: 'Member Services',
    items: [
      { path: '/member-comms', label: 'Member Comms', icon: MessageSquare, permission: 'portal.inbox.read' },
      {
        path: '/member-applications',
        label: 'Applications',
        icon: ClipboardList,
        anyPermissions: ['portal.inbox.read', 'portal.members.verify', 'loan_calculator.use', 'portal.admin'],
      },
      { path: '/loan-calculator', label: 'Loan Calculator', icon: Calculator, permission: 'loan_calculator.use' },
      {
        path: '/dormitel-bookings',
        label: 'Dormitel Desk',
        icon: BedDouble,
      },
      { path: '/inquiries', label: 'Inquiry Log', icon: Users, permission: 'inquiries.read' },
    ],
  },
  {
    id: 'delivery',
    label: 'Workspaces & Delivery',
    items: [
      { path: '/projects', label: 'Projects', icon: FolderKanban, permission: 'projects.read' },
      { path: '/research', label: 'Research & Innovation', icon: FlaskConical, permission: 'research.read' },
      { path: '/meetings', label: 'Meetings', icon: Calendar, permission: 'meetings.read' },
      { path: '/communication', label: 'Internal Channels', icon: MessageSquare, permission: 'collab.use' },
      { path: '/documents', label: 'Documents', icon: FileText, permission: 'documents.read' },
    ],
  },
  {
    id: 'knowledge-org',
    label: 'Knowledge & Directory',
    items: [
      { path: '/reports', label: 'Reports & BI', icon: BarChart3, permission: 'reports.read' },
      { path: '/knowledge', label: 'Knowledge Center', icon: BookOpen, permission: 'knowledge.read' },
      { path: '/employees', label: 'Employee Directory', icon: Users, permission: 'org.view' },
      { path: '/org-chart', label: 'Organization Chart', icon: Network, permission: 'org.view' },
    ],
  },
];

const ADMIN_NAV: NavItem[] = [
  {
    path: '/portal-admin',
    label: 'Portal Governance',
    icon: UserCheck,
    anyPermissions: ['portal.members.verify', 'portal.admin', 'portal.content.manage'],
  },
  { path: '/admin', label: 'Administration', icon: Settings, permission: 'admin.system' },
  { path: '/admin/users', label: 'Users & Roles', icon: Users, permission: 'admin.users' },
  { path: '/admin/permissions', label: 'Permissions', icon: ShieldCheck, permission: 'admin.roles' },
  { path: '/admin/audit', label: 'Audit Trail', icon: ShieldCheck, permission: 'admin.audit' },
  { path: '/admin/integrations', label: 'Integrations', icon: Network, permission: 'admin.integrations' },
  { path: '/admin/health', label: 'System Health', icon: BarChart3, permission: 'admin.system' },
];

const SIDEBAR_GROUPS_STORAGE_KEY = 'qpstempc_sidebar_collapsed_groups';

function loadCollapsedGroups(): Record<string, boolean> {
  try {
    const raw = window.localStorage.getItem(SIDEBAR_GROUPS_STORAGE_KEY);
    if (!raw) return { departments: true };
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : { departments: true };
  } catch {
    return { departments: true };
  }
}

export function AppShell({
  currentPath,
  onNavigate,
  breadcrumbs,
  children,
}: {
  currentPath: string;
  onNavigate: (path: string) => void;
  breadcrumbs: Array<{ label: string; path?: string }>;
  children: React.ReactNode;
}) {
  const {
    user,
    staffTheme,
    setStaffTheme,
    hasPermission,
    unreadNotifications,
    favorites,
    recentPages,
    toggleFavorite,
    logout,
  } = useAuth();
  const feedback = useFeedback();

  const handleSelectTheme = (themeId: StaffThemeId) => {
    const def = getStaffTheme(themeId);
    void setStaffTheme(themeId)
      .then(() => {
        feedback.success(`Workspace theme set to ${def.name}.`);
      })
      .catch(() => {
        feedback.error('Unable to save theme preference.');
      });
  };

  const [collapsed, setCollapsed] = useState(false);
  const [collapsedGroups, setCollapsedGroups] = useState<Record<string, boolean>>(loadCollapsedGroups);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<
    Array<{ type: string; id: number; code: string; title: string; subtitle: string; route: string }>
  >([]);
  const [searchActiveIdx, setSearchActiveIdx] = useState(0);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);
  const [soundOn, setSoundOn] = useState(() => isSoundAlertsEnabled());

  const profileMenuRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const toggleGroup = (groupId: string) => {
    setCollapsedGroups((prev) => {
      const next = { ...prev, [groupId]: !prev[groupId] };
      try {
        window.localStorage.setItem(SIDEBAR_GROUPS_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  };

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

  useEffect(() => {
    if (hasPermission('org.view')) {
      apiGet<{ departments: Department[] }>('/api/org/departments')
        .then((d) => setDepartments(d.departments))
        .catch(() => {});
    }
  }, [hasPermission]);

  // Global keyboard shortcuts: Ctrl+K / Cmd+K for Search, Escape to close overlays
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((open) => !open);
        setProfileMenuOpen(false);
        return;
      }
      if (e.key === 'Escape') {
        if (searchOpen) setSearchOpen(false);
        if (profileMenuOpen) setProfileMenuOpen(false);
        if (mobileOpen) setMobileOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [searchOpen, profileMenuOpen, mobileOpen]);

  // Close profile menu on outside click
  useEffect(() => {
    if (!profileMenuOpen) return;
    const onMouseDown = (e: MouseEvent) => {
      if (profileMenuRef.current && !profileMenuRef.current.contains(e.target as Node)) {
        setProfileMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', onMouseDown);
    return () => document.removeEventListener('mousedown', onMouseDown);
  }, [profileMenuOpen]);

  // Focus search input when opening
  useEffect(() => {
    if (searchOpen) {
      setSearchActiveIdx(0);
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [searchOpen]);

  useEffect(() => {
    if (!searchOpen || searchQuery.trim().length < 2) {
      setSearchResults([]);
      setSearchActiveIdx(0);
      return;
    }
    const timer = setTimeout(() => {
      apiGet<{ results: typeof searchResults }>(`/api/org/search?q=${encodeURIComponent(searchQuery.trim())}`)
        .then((d) => {
          setSearchResults(d.results);
          setSearchActiveIdx(0);
        })
        .catch(() => {});
    }, 180);
    return () => clearTimeout(timer);
  }, [searchOpen, searchQuery]);

  // Role-based filtering: strictly omit inaccessible modules
  const canSeeNav = (item: NavItem) => {
    if (item.path === '/dormitel-bookings') {
      if (!user) return false;
      return (
        hasPermission('dormitel.manage') ||
        hasPermission('portal.admin') ||
        hasPermission('admin.system') ||
        ['MNT', 'SAT', 'MEM', 'ACC'].includes(user.departmentCode || '')
      );
    }
    if (item.permission && !hasPermission(item.permission)) return false;
    if (item.anyPermissions && !item.anyPermissions.some((p) => hasPermission(p))) return false;
    return true;
  };

  const visibleGroups = PRIMARY_NAV_GROUPS.map((g) => ({
    ...g,
    items: g.items.filter(canSeeNav),
  })).filter((g) => g.items.length > 0);

  const visibleAdmin = ADMIN_NAV.filter(canSeeNav);

  const isNavItemActive = (itemPath: string) =>
    itemPath === '/'
      ? currentPath === '/'
      : currentPath === itemPath || currentPath.startsWith(itemPath + '/');

  const currentTitle = breadcrumbs[breadcrumbs.length - 1]?.label || 'QPSTEMPC LINK';
  const isFavorited = favorites.some((f) => f.route_path === currentPath);

  const handleNav = (path: string) => {
    onNavigate(path);
    setMobileOpen(false);
    setSearchOpen(false);
    setProfileMenuOpen(false);
  };

  interface PaletteEntry {
    key: string;
    section: 'Quick Actions' | 'Modules' | 'Records';
    title: string;
    subtitle: string;
    run: () => void;
  }

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const quickActionEntries: PaletteEntry[] = [
    ...(hasPermission('tasks.write')
      ? [
          {
            key: 'act-new-task',
            section: 'Quick Actions' as const,
            title: 'Create New Task',
            subtitle: 'Open Tasks & Workflows composer',
            run: () => handleNav('/tasks?new=1'),
          },
        ]
      : []),
    ...(hasPermission('requests.write')
      ? [
          {
            key: 'act-new-request',
            section: 'Quick Actions' as const,
            title: 'Submit Interdepartmental Request',
            subtitle: 'Route a new cross-department request',
            run: () => handleNav('/requests?new=1'),
          },
        ]
      : []),
    ...(hasPermission('documents.write')
      ? [
          {
            key: 'act-upload-doc',
            section: 'Quick Actions' as const,
            title: 'Upload Controlled Document',
            subtitle: 'Add a new file to Document Repository',
            run: () => handleNav('/documents?new=1'),
          },
        ]
      : []),
    ...(hasPermission('loan_calculator.use')
      ? [
          {
            key: 'act-loan-calc',
            section: 'Quick Actions' as const,
            title: 'Open Loan Calculator',
            subtitle: 'Run QPSTEMPC loan & DepEd APDS member assessment',
            run: () => handleNav('/loan-calculator'),
          },
        ]
      : []),
    {
      key: 'act-print',
      section: 'Quick Actions' as const,
      title: 'Print Current View',
      subtitle: 'Format current page cleanly for printing or PDF export',
      run: () => {
        setSearchOpen(false);
        window.setTimeout(() => window.print(), 120);
      },
    },
    ...STAFF_THEMES.map((theme) => ({
      key: `act-theme-${theme.id}`,
      section: 'Quick Actions' as const,
      title: `Switch Theme: ${theme.name}`,
      subtitle: `${theme.mode === 'dark' ? 'Dark' : 'Light'} workspace theme · ${theme.tagline}`,
      run: () => {
        setSearchOpen(false);
        handleSelectTheme(theme.id);
      },
    })),
  ].filter(
    (entry) =>
      !normalizedQuery ||
      entry.title.toLowerCase().includes(normalizedQuery) ||
      entry.subtitle.toLowerCase().includes(normalizedQuery)
  );

  const allAuthorizedModules = [
    ...visibleGroups.flatMap((g) => g.items.map((item) => ({ ...item, group: g.label }))),
    ...visibleAdmin.map((item) => ({ ...item, group: 'System Governance' })),
  ];

  const moduleEntries: PaletteEntry[] = allAuthorizedModules
    .filter(
      (m) =>
        !normalizedQuery ||
        m.label.toLowerCase().includes(normalizedQuery) ||
        m.group.toLowerCase().includes(normalizedQuery) ||
        m.path.toLowerCase().includes(normalizedQuery)
    )
    .slice(0, normalizedQuery ? 8 : 6)
    .map((m) => ({
      key: `mod-${m.path}`,
      section: 'Modules' as const,
      title: m.label,
      subtitle: m.group,
      run: () => handleNav(m.path),
    }));

  const recordEntries: PaletteEntry[] = searchResults.map((r, idx) => ({
    key: `rec-${r.type}-${r.id}-${idx}`,
    section: 'Records' as const,
    title: r.title,
    subtitle: `${r.type} · ${r.code} · ${r.subtitle}`,
    run: () => handleNav(r.route),
  }));

  const paletteEntries: PaletteEntry[] = [
    ...quickActionEntries,
    ...moduleEntries,
    ...recordEntries,
  ];

  const safeActiveIdx = paletteEntries.length > 0 ? Math.min(searchActiveIdx, paletteEntries.length - 1) : 0;

  const handleSearchKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (paletteEntries.length === 0) return;
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSearchActiveIdx((idx) => (idx + 1) % paletteEntries.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSearchActiveIdx((idx) => (idx - 1 + paletteEntries.length) % paletteEntries.length);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      const selected = paletteEntries[safeActiveIdx];
      if (selected) selected.run();
    }
  };

  const visibleFavorites = favorites.filter((f) => !f.route_path.startsWith('/broadcasts'));
  const visibleRecents = recentPages.filter((r) => !r.route_path.startsWith('/broadcasts'));

  const sidebarContent = (
    <div className="flex flex-col h-full bg-link-surface-alt border-r border-link-border">
      {/* Brand Header */}
      <div className="flex items-center justify-between h-[52px] px-3.5 border-b border-link-border bg-link-surface shrink-0">
        <button
          type="button"
          onClick={() => handleNav('/')}
          className="flex items-center gap-2.5 min-w-0 text-left group"
        >
          <img
            src={emblemMarkImg}
            alt="QPSTEMPC Emblem"
            referrerPolicy="no-referrer"
            className="w-7 h-7 rounded-md object-cover border border-link-border-strong shrink-0"
          />
          {!collapsed && (
            <div className="min-w-0 leading-tight">
              <span className="block font-display font-semibold text-[14px] tracking-[-0.01em] text-link-text-strong group-hover:text-link-deep transition-colors whitespace-nowrap truncate">
                QPSTEMPC LINK
              </span>
              <span className="block text-[11px] font-medium text-link-text-muted truncate">
                Cooperative Operations
              </span>
            </div>
          )}
        </button>
        <button
          type="button"
          onClick={() => setCollapsed((c) => !c)}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hidden lg:inline-flex items-center justify-center min-h-[32px] min-w-[32px] rounded-md text-link-text-muted hover:text-link-text-strong hover:bg-link-surface-hover transition-colors"
        >
          {collapsed ? <ChevronRight className="w-4 h-4" /> : <ChevronLeft className="w-4 h-4" />}
        </button>
      </div>

      {/* Scrollable Navigation */}
      <div className="flex-1 overflow-y-auto py-3 px-2 space-y-4">
        <nav aria-label="Primary modules" className="space-y-3.5">
          {visibleGroups.map((group, groupIdx) => {
            const hasActiveChild = group.items.some((item) => isNavItemActive(item.path));
            const isGroupCollapsed = !collapsed && Boolean(collapsedGroups[group.id]) && !hasActiveChild;

            return (
              <div
                key={group.id}
                className={collapsed && groupIdx > 0 ? 'pt-2.5 border-t border-link-border' : ''}
              >
                {!collapsed && (
                  <button
                    type="button"
                    onClick={() => toggleGroup(group.id)}
                    aria-expanded={!isGroupCollapsed}
                    className="w-full flex items-center justify-between px-2.5 py-1 mb-0.5 text-[12px] font-medium text-link-text-muted hover:text-link-text-strong rounded transition-colors"
                  >
                    <span>{group.label}</span>
                    {isGroupCollapsed ? (
                      <ChevronRight className="w-3.5 h-3.5 text-link-text-muted" />
                    ) : (
                      <ChevronDown className="w-3.5 h-3.5 text-link-text-muted" />
                    )}
                  </button>
                )}

                {!isGroupCollapsed && (
                  <div className="space-y-0.5">
                    {group.items.map((item) => {
                      const Icon = item.icon;
                      const active = isNavItemActive(item.path);
                      return (
                        <button
                          key={item.path}
                          type="button"
                          onClick={() => handleNav(item.path)}
                          title={collapsed ? item.label : undefined}
                          aria-current={active ? 'page' : undefined}
                          className={`relative w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-[13px] transition-colors ${
                            collapsed ? 'justify-center' : ''
                          } ${
                            active
                              ? 'bg-link-tint text-link-deep font-semibold before:content-[""] before:absolute before:left-0 before:top-1 before:bottom-1 before:w-[2.5px] before:rounded-r before:bg-link-deep'
                              : 'text-link-text font-medium hover:bg-link-surface-hover hover:text-link-text-strong'
                          }`}
                        >
                          <Icon
                            className={`w-4 h-4 shrink-0 ${
                              active ? 'text-link-deep' : 'text-link-text-muted'
                            }`}
                          />
                          {!collapsed && <span className="truncate">{item.label}</span>}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </nav>

        {!collapsed && departments.length > 0 && hasPermission('departments.workspace') && (
          <div className="pt-3 border-t border-link-border">
            <button
              type="button"
              onClick={() => toggleGroup('departments')}
              aria-expanded={!collapsedGroups.departments}
              className="w-full flex items-center justify-between px-2.5 py-1 mb-0.5 text-[12px] font-medium text-link-text-muted hover:text-link-text-strong rounded transition-colors"
            >
              <span>
                Department Workspaces{' '}
                <span className="font-mono text-[12px] text-link-text-muted tabular-nums">
                  ({departments.length})
                </span>
              </span>
              {collapsedGroups.departments ? (
                <ChevronRight className="w-3.5 h-3.5 text-link-text-muted" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 text-link-text-muted" />
              )}
            </button>
            {!collapsedGroups.departments && (
              <div className="space-y-0.5">
                {departments.map((d) => {
                  const path = `/departments/${d.id}`;
                  const active = currentPath === path;
                  return (
                    <button
                      key={d.id}
                      type="button"
                      onClick={() => handleNav(path)}
                      aria-current={active ? 'page' : undefined}
                      className={`relative w-full flex items-center justify-between px-2.5 py-1.5 rounded-md text-[13px] transition-colors ${
                        active
                          ? 'bg-link-tint text-link-deep font-semibold before:content-[""] before:absolute before:left-0 before:top-1 before:bottom-1 before:w-[2.5px] before:rounded-r before:bg-link-deep'
                          : 'text-link-text hover:bg-link-surface-hover hover:text-link-text-strong'
                      }`}
                    >
                      <span className="truncate">{d.name}</span>
                      <span
                        className={`font-mono text-[12px] ml-2 shrink-0 tabular-nums ${
                          active ? 'text-link-deep font-semibold' : 'text-link-text-muted'
                        }`}
                      >
                        {d.code}
                      </span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {visibleAdmin.length > 0 && (
          <div className="pt-3 border-t border-link-border">
            {!collapsed && (
              <button
                type="button"
                onClick={() => toggleGroup('governance')}
                aria-expanded={!collapsedGroups.governance}
                className="w-full flex items-center justify-between px-2.5 py-1 mb-0.5 text-[12px] font-medium text-link-text-muted hover:text-link-text-strong rounded transition-colors"
              >
                <span>System Governance</span>
                {collapsedGroups.governance ? (
                  <ChevronRight className="w-3.5 h-3.5 text-link-text-muted" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5 text-link-text-muted" />
                )}
              </button>
            )}
            {(collapsed || !collapsedGroups.governance || visibleAdmin.some((a) => currentPath === a.path)) && (
              <nav aria-label="Administration" className="space-y-0.5">
                {visibleAdmin.map((item) => {
                  const Icon = item.icon;
                  const active = currentPath === item.path;
                  return (
                    <button
                      key={item.path}
                      type="button"
                      onClick={() => handleNav(item.path)}
                      title={collapsed ? item.label : undefined}
                      aria-current={active ? 'page' : undefined}
                      className={`relative w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-[13px] transition-colors ${
                        collapsed ? 'justify-center' : ''
                      } ${
                        active
                          ? 'bg-link-tint text-link-deep font-semibold before:content-[""] before:absolute before:left-0 before:top-1 before:bottom-1 before:w-[2.5px] before:rounded-r before:bg-link-deep'
                          : 'text-link-text font-medium hover:bg-link-surface-hover hover:text-link-text-strong'
                      }`}
                    >
                      <Icon
                        className={`w-4 h-4 shrink-0 ${
                          active ? 'text-link-deep' : 'text-link-text-muted'
                        }`}
                      />
                      {!collapsed && <span className="truncate">{item.label}</span>}
                    </button>
                  );
                })}
              </nav>
            )}
          </div>
        )}

        {!collapsed && visibleFavorites.length > 0 && (
          <div className="pt-3 border-t border-link-border">
            <p className="px-2.5 mb-1 text-[12px] font-medium text-link-text-muted">
              Favorites
            </p>
            <div className="space-y-0.5">
              {visibleFavorites.slice(0, 5).map((fav) => (
                <button
                  key={fav.route_path}
                  type="button"
                  onClick={() => handleNav(fav.route_path)}
                  className="w-full flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[13px] text-link-text hover:bg-link-surface-hover hover:text-link-text-strong transition-colors truncate"
                >
                  <Star className="w-3.5 h-3.5 text-link-deep fill-link-green/35 shrink-0" />
                  <span className="truncate">{fav.label}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {!collapsed && visibleRecents.length > 0 && (
          <div className="pt-3 border-t border-link-border">
            <p className="px-2.5 mb-1 text-[12px] font-medium text-link-text-muted">
              Recent
            </p>
            <div className="space-y-0.5">
              {visibleRecents.slice(0, 4).map((rp) => (
                <button
                  key={rp.route_path}
                  type="button"
                  onClick={() => handleNav(rp.route_path)}
                  className="w-full text-left px-2.5 py-1.5 rounded-md text-[12px] text-link-text-muted hover:bg-link-surface-hover hover:text-link-text-strong transition-colors truncate"
                >
                  {rp.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* User Identity Footer */}
      {!collapsed && user && (
        <button
          type="button"
          onClick={() => handleNav('/profile')}
          className="px-3 py-2.5 border-t border-link-border bg-link-surface hover:bg-link-surface-hover transition-colors flex items-center gap-2.5 text-left"
        >
          <span className="w-7 h-7 rounded-md bg-link-accent-bg text-white text-[12px] font-semibold inline-flex items-center justify-center shrink-0">
            {user.fullName.slice(0, 1).toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <div className="text-[13px] font-semibold text-link-text-strong truncate leading-tight">{user.fullName}</div>
            <div className="text-[12px] text-link-text-muted truncate">
              {user.roleName} · <span className="font-mono">{user.departmentCode || 'HQ'}</span>
            </div>
          </div>
        </button>
      )}
    </div>
  );

  const basePath = currentPath.split('?')[0];
  const isFullViewportPage = basePath === '/member-comms';

  return (
    <div
      className={`min-h-screen flex bg-link-canvas text-link-text ${
        isFullViewportPage ? 'h-dvh overflow-hidden' : ''
      }`}
    >
      {/* Accessible Skip Link */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[60] focus:px-4 focus:py-2 focus:rounded-md focus:bg-link-accent-bg focus:text-white focus:text-sm focus:font-medium focus:shadow-md"
      >
        Skip to main content
      </a>

      {/* Desktop sidebar */}
      <aside
        className={`hidden lg:block shrink-0 transition-[width] duration-200 ease-out ${
          collapsed ? 'w-[68px]' : 'w-[264px]'
        }`}
      >
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
          className="fixed inset-0 z-50 lg:hidden flex"
        >
          <div className="qp-drawer-enter w-72 max-w-[85vw] h-full shadow-xl">{sidebarContent}</div>
          <div
            className="flex-1 bg-black/50 backdrop-blur-[1px]"
            onClick={() => setMobileOpen(false)}
            aria-hidden="true"
          />
        </div>
      )}

      {/* Main viewport */}
      <div
        className={`flex-1 min-w-0 flex flex-col ${
          isFullViewportPage ? 'h-full min-h-0 overflow-hidden' : ''
        }`}
      >
        <header className="sticky top-0 z-30 h-[52px] shrink-0 bg-link-surface border-b border-link-border px-4 sm:px-5 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden inline-flex items-center justify-center min-h-[36px] min-w-[36px] rounded-md text-link-text hover:bg-link-surface-hover transition-colors"
            >
              <Menu className="w-5 h-5" />
            </button>
            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[13px] min-w-0 overflow-hidden">
              {breadcrumbs.map((b, idx) => (
                <React.Fragment key={idx}>
                  {idx > 0 && (
                    <ChevronRight className="w-3.5 h-3.5 text-link-text-muted shrink-0" aria-hidden="true" />
                  )}
                  {b.path && idx < breadcrumbs.length - 1 ? (
                    <button
                      type="button"
                      onClick={() => handleNav(b.path!)}
                      className="text-link-text-muted hover:text-link-deep transition-colors truncate whitespace-nowrap"
                    >
                      {b.label}
                    </button>
                  ) : (
                    <span
                      aria-current="page"
                      className="font-semibold text-link-text-strong truncate whitespace-nowrap"
                    >
                      {b.label}
                    </span>
                  )}
                </React.Fragment>
              ))}
            </nav>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => toggleFavorite(currentPath, currentTitle)}
              title={isFavorited ? 'Remove from favorites' : 'Pin to favorites'}
              aria-label={isFavorited ? 'Remove page from favorites' : 'Pin page to favorites'}
              aria-pressed={isFavorited}
              className="inline-flex items-center justify-center min-h-[34px] min-w-[34px] rounded-md text-link-text-muted hover:bg-link-surface-hover hover:text-link-deep transition-colors"
            >
              <Star className={`w-4 h-4 ${isFavorited ? 'fill-link-green text-link-deep' : ''}`} />
            </button>

            <button
              type="button"
              onClick={() => setSearchOpen(true)}
              aria-label="Search workspace (Ctrl+K)"
              className="inline-flex items-center gap-2 min-h-[34px] px-2.5 py-1 text-[12px] font-medium rounded-md border border-link-border-strong bg-link-surface-alt text-link-text hover:bg-link-surface-hover transition-colors whitespace-nowrap shrink-0"
            >
              <Search className="w-3.5 h-3.5 text-link-text-muted" />
              <span className="hidden sm:inline text-link-text-muted">Search workspace…</span>
              <kbd className="hidden md:inline-block font-mono text-[11px] text-link-text-muted border border-link-border bg-link-surface rounded px-1.5 py-0.5 leading-none">
                Ctrl K
              </kbd>
            </button>

            <PWAInstallButton compact />

            <StaffThemeHeaderMenu
              activeTheme={staffTheme}
              onSelectTheme={handleSelectTheme}
              onOpenPreferences={() => handleNav('/profile')}
            />

            <button
              type="button"
              onClick={() => void handleToggleAlerts()}
              title={soundOn ? 'Sound & desktop alerts on (click to mute)' : 'Alerts muted (click to enable)'}
              aria-label={soundOn ? 'Mute message alerts' : 'Enable message alerts'}
              aria-pressed={soundOn}
              className={`inline-flex items-center justify-center min-h-[34px] min-w-[34px] rounded-md border border-transparent hover:border-link-border hover:bg-link-surface-hover transition-colors ${
                soundOn ? 'text-link-deep' : 'text-link-text-muted'
              }`}
            >
              {soundOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => handleNav('/notifications')}
              aria-label={unreadNotifications > 0 ? `Notifications (${unreadNotifications} unread)` : 'Notifications'}
              className={`relative inline-flex items-center gap-1.5 min-h-[34px] px-2 py-1 rounded-md border text-[12px] font-medium transition-colors whitespace-nowrap shrink-0 ${
                unreadNotifications > 0
                  ? 'border-link-tint-border bg-link-tint text-link-deep hover:opacity-90'
                  : 'border-transparent hover:border-link-border bg-link-surface hover:bg-link-surface-hover text-link-text'
              }`}
            >
              <Bell className="w-4 h-4" />
              {unreadNotifications > 0 && (
                <span className="font-mono tabular-nums font-semibold">
                  {unreadNotifications}
                </span>
              )}
            </button>

            <div className="relative" ref={profileMenuRef}>
              <button
                type="button"
                onClick={() => setProfileMenuOpen((o) => !o)}
                aria-expanded={profileMenuOpen}
                aria-haspopup="menu"
                aria-label="Account menu"
                className="inline-flex items-center gap-2 min-h-[34px] px-2 py-1 rounded-md border border-link-border bg-link-surface hover:bg-link-surface-hover text-[12px] font-medium text-link-text-strong transition-colors whitespace-nowrap shrink-0"
              >
                <span className="w-5 h-5 rounded bg-link-accent-bg text-white text-[11px] font-semibold inline-flex items-center justify-center">
                  {user?.fullName?.slice(0, 1).toUpperCase() || 'U'}
                </span>
                <span className="hidden md:inline max-w-[140px] truncate">{user?.fullName}</span>
                <ChevronDown className="w-3.5 h-3.5 text-link-text-muted hidden md:inline" />
              </button>

              {profileMenuOpen && (
                <div
                  role="menu"
                  aria-label="User profile actions"
                  className="qp-dropdown-enter absolute right-0 mt-1.5 w-60 bg-link-surface border border-link-border-strong rounded-lg shadow-[0_8px_24px_rgba(0,0,0,0.16)] py-1.5 z-50"
                >
                  <div className="px-3.5 py-2.5 border-b border-link-border">
                    <p className="text-[13px] font-semibold text-link-text-strong truncate">{user?.fullName}</p>
                    <p className="text-[12px] text-link-text-muted truncate">{user?.email}</p>
                    <p className="text-[12px] font-mono text-link-deep mt-0.5 truncate">
                      {user?.roleName}{user?.departmentCode ? ` · ${user.departmentCode}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleNav('/profile')}
                    className="w-full text-left px-3.5 py-2 text-[13px] text-link-text hover:bg-link-surface-hover hover:text-link-text-strong transition-colors"
                  >
                    Profile, Theme & Security
                  </button>
                  {user && (
                    <button
                      type="button"
                      role="menuitem"
                      onClick={() => handleNav(`/employees/${user.id}`)}
                      className="w-full text-left px-3.5 py-2 text-[13px] text-link-text hover:bg-link-surface-hover hover:text-link-text-strong transition-colors"
                    >
                      My Employee Record
                    </button>
                  )}
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => handleNav('/portal')}
                    className="w-full text-left px-3.5 py-2 text-[13px] text-link-deep font-medium hover:bg-link-tint transition-colors"
                  >
                    Open Member Portal View
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={logout}
                    className="w-full flex items-center gap-2 px-3.5 py-2 text-[13px] text-link-danger hover:bg-link-danger-bg border-t border-link-border mt-1 transition-colors"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        <OfflineIndicator />

        <main
          id="main-content"
          tabIndex={-1}
          className={`flex-1 w-full mx-auto focus:outline-none ${
            isFullViewportPage
              ? 'p-0 max-w-none min-h-0 flex flex-col overflow-hidden'
              : 'p-4 sm:p-6 max-w-[1440px]'
          }`}
        >
          {isFullViewportPage ? (
            children
          ) : (
            <div key={basePath} className="qp-page-enter">
              {children}
            </div>
          )}
        </main>
      </div>

      {/* Global Command Palette (Ctrl+K / Cmd+K) */}
      {searchOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Command palette and workspace search"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSearchOpen(false);
          }}
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[1px] flex items-start justify-center pt-16 sm:pt-20 p-4"
        >
          <div className="qp-modal-enter w-full max-w-xl bg-link-surface border border-link-border-strong rounded-xl shadow-2xl overflow-hidden">
            <div className="flex items-center gap-2.5 px-4 py-3.5 border-b border-link-border-subtle">
              <Search className="w-4 h-4 text-link-deep shrink-0" />
              <input
                ref={searchInputRef}
                type="text"
                role="combobox"
                aria-expanded={paletteEntries.length > 0}
                aria-controls="global-search-listbox"
                aria-activedescendant={
                  paletteEntries[safeActiveIdx] ? `global-search-opt-${safeActiveIdx}` : undefined
                }
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setSearchActiveIdx(0);
                }}
                onKeyDown={handleSearchKeyDown}
                placeholder="Jump to a module, switch theme, or search records..."
                className="flex-1 text-sm bg-transparent focus:outline-none text-link-text-strong placeholder:text-link-text-muted"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                aria-label="Close command palette"
                className="inline-flex items-center justify-center min-h-[32px] min-w-[32px] rounded-md text-link-text-muted hover:text-link-text-strong hover:bg-link-surface-hover transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div
              id="global-search-listbox"
              role="listbox"
              aria-label="Command palette results"
              className="max-h-96 overflow-y-auto divide-y divide-link-border-subtle"
            >
              {paletteEntries.length === 0 ? (
                <p className="p-5 text-xs text-link-text-muted text-center">
                  No matching actions, modules, or authorized records found.
                </p>
              ) : (
                paletteEntries.map((entry, idx) => {
                  const showHeader = idx === 0 || paletteEntries[idx - 1].section !== entry.section;
                  const isActive = idx === safeActiveIdx;
                  return (
                    <React.Fragment key={entry.key}>
                      {showHeader && (
                        <div className="px-4 py-1.5 bg-link-surface-alt text-[10.5px] font-semibold uppercase tracking-wider text-link-text-muted">
                          {entry.section}
                        </div>
                      )}
                      <button
                        id={`global-search-opt-${idx}`}
                        role="option"
                        aria-selected={isActive}
                        type="button"
                        onMouseEnter={() => setSearchActiveIdx(idx)}
                        onClick={entry.run}
                        className={`w-full text-left px-4 py-2.5 flex items-center justify-between gap-3 transition-colors ${
                          isActive ? 'bg-link-tint' : 'hover:bg-link-surface-hover'
                        }`}
                      >
                        <div className="min-w-0 flex items-center gap-2.5">
                          {entry.section === 'Quick Actions' && (
                            entry.key === 'act-print' ? (
                              <Printer className="w-3.5 h-3.5 text-link-deep shrink-0" />
                            ) : (
                              <Plus className="w-3.5 h-3.5 text-link-deep shrink-0" />
                            )
                          )}
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-link-text-strong truncate">{entry.title}</p>
                            <p className="text-xs text-link-text-muted truncate">{entry.subtitle}</p>
                          </div>
                        </div>
                        {isActive && (
                          <span className="text-[11px] font-mono text-link-deep shrink-0">Enter ↵</span>
                        )}
                      </button>
                    </React.Fragment>
                  );
                })
              )}
              {searchQuery.trim().length > 0 && searchQuery.trim().length < 2 && (
                <p className="px-4 py-2 text-[11px] text-link-text-muted bg-link-surface-alt">
                  Type at least 2 characters to also search tasks, requests, documents, employees, and knowledge records.
                </p>
              )}
            </div>
            <div className="px-4 py-2 bg-link-surface-alt border-t border-link-border-subtle flex items-center justify-between text-[11px] text-link-text-muted">
              <span>↑↓ Navigate · Enter Run / Open</span>
              <span>Esc Close</span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
