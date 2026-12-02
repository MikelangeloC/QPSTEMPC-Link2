import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react';
import { AppShell } from './components/layout/AppShell.tsx';
import { EmptyState, ErrorBoundary, LoadingRows } from './components/ui/Primitives.tsx';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { FeedbackProvider } from './context/FeedbackContext.tsx';
import { MemberAuthProvider, useMemberAuth } from './context/MemberAuthContext.tsx';
import { applyRouteSeoMetadata } from './lib/seoManager.ts';
import { applyStaffThemeToDocument } from './lib/staffThemes.ts';

const AdministrationHubPage = lazy(() =>
  import('./pages/AdminPages.tsx').then((m) => ({ default: m.AdministrationHubPage }))
);
const AuditTrailPage = lazy(() =>
  import('./pages/AdminPages.tsx').then((m) => ({ default: m.AuditTrailPage }))
);
const IntegrationSettingsPage = lazy(() =>
  import('./pages/AdminPages.tsx').then((m) => ({ default: m.IntegrationSettingsPage }))
);
const PermissionManagementPage = lazy(() =>
  import('./pages/AdminPages.tsx').then((m) => ({ default: m.PermissionManagementPage }))
);
const SystemHealthPage = lazy(() =>
  import('./pages/AdminPages.tsx').then((m) => ({ default: m.SystemHealthPage }))
);
const UserRoleManagementPage = lazy(() =>
  import('./pages/AdminPages.tsx').then((m) => ({ default: m.UserRoleManagementPage }))
);
const AuthScreens = lazy(() =>
  import('./pages/AuthScreens.tsx').then((m) => ({ default: m.AuthScreens }))
);
const CommunicationCenterPage = lazy(() =>
  import('./pages/CollaborationAndKnowledgePages.tsx').then((m) => ({ default: m.CommunicationCenterPage }))
);
const KnowledgeCenterPage = lazy(() =>
  import('./pages/CollaborationAndKnowledgePages.tsx').then((m) => ({ default: m.KnowledgeCenterPage }))
);
const MemberInquiriesPage = lazy(() =>
  import('./pages/CollaborationAndKnowledgePages.tsx').then((m) => ({ default: m.MemberInquiriesPage }))
);
const NotificationCenterPage = lazy(() =>
  import('./pages/CollaborationAndKnowledgePages.tsx').then((m) => ({ default: m.NotificationCenterPage }))
);
const DepartmentWorkspacePage = lazy(() =>
  import('./pages/DepartmentWorkspacePage.tsx').then((m) => ({ default: m.DepartmentWorkspacePage }))
);
const DocumentDetailPage = lazy(() =>
  import('./pages/DocumentsPages.tsx').then((m) => ({ default: m.DocumentDetailPage }))
);
const DocumentRepositoryPage = lazy(() =>
  import('./pages/DocumentsPages.tsx').then((m) => ({ default: m.DocumentRepositoryPage }))
);
const DormitelDeskPage = lazy(() =>
  import('./pages/DormitelDeskPage.tsx').then((m) => ({ default: m.DormitelDeskPage }))
);
const LoanCalculatorPage = lazy(() =>
  import('./pages/internal/LoanCalculatorPage.tsx').then((m) => ({ default: m.LoanCalculatorPage }))
);
const MemberApplicationsStaffPage = lazy(() =>
  import('./pages/internal/MemberApplicationsStaffPage.tsx').then((m) => ({ default: m.MemberApplicationsStaffPage }))
);
const MemberCommunicationsPage = lazy(() =>
  import('./pages/internal/MemberCommunicationsPage.tsx').then((m) => ({ default: m.MemberCommunicationsPage }))
);
const PortalGovernanceAdminPage = lazy(() =>
  import('./pages/internal/PortalAdminAndAnalyticsPages.tsx').then((m) => ({ default: m.PortalGovernanceAdminPage }))
);
const MainDashboardPage = lazy(() =>
  import('./pages/MainDashboardPage.tsx').then((m) => ({ default: m.MainDashboardPage }))
);
const ApprovalCenterPage = lazy(() =>
  import('./pages/MeetingsAndApprovalsPages.tsx').then((m) => ({ default: m.ApprovalCenterPage }))
);
const MeetingsManagementPage = lazy(() =>
  import('./pages/MeetingsAndApprovalsPages.tsx').then((m) => ({ default: m.MeetingsManagementPage }))
);
const DepartmentDirectoryPage = lazy(() =>
  import('./pages/OrganizationPages.tsx').then((m) => ({ default: m.DepartmentDirectoryPage }))
);
const EmployeeDirectoryPage = lazy(() =>
  import('./pages/OrganizationPages.tsx').then((m) => ({ default: m.EmployeeDirectoryPage }))
);
const EmployeeProfilePage = lazy(() =>
  import('./pages/OrganizationPages.tsx').then((m) => ({ default: m.EmployeeProfilePage }))
);
const OrganizationChartPage = lazy(() =>
  import('./pages/OrganizationPages.tsx').then((m) => ({ default: m.OrganizationChartPage }))
);
const PortalContactVerifyPage = lazy(() =>
  import('./pages/portal/PortalPublicAndAuthPages.tsx').then((m) => ({ default: m.PortalContactVerifyPage }))
);
const PortalLandingPage = lazy(() =>
  import('./pages/portal/PortalPublicAndAuthPages.tsx').then((m) => ({ default: m.PortalLandingPage }))
);
const PortalLoginPage = lazy(() =>
  import('./pages/portal/PortalPublicAndAuthPages.tsx').then((m) => ({ default: m.PortalLoginPage }))
);
const PortalMembershipVerifyPage = lazy(() =>
  import('./pages/portal/PortalPublicAndAuthPages.tsx').then((m) => ({ default: m.PortalMembershipVerifyPage }))
);
const PortalPrivacyTermsPage = lazy(() =>
  import('./pages/portal/PortalPublicAndAuthPages.tsx').then((m) => ({ default: m.PortalPrivacyTermsPage }))
);
const PortalRecoveryPage = lazy(() =>
  import('./pages/portal/PortalPublicAndAuthPages.tsx').then((m) => ({ default: m.PortalRecoveryPage }))
);
const PortalRegisterPage = lazy(() =>
  import('./pages/portal/PortalPublicAndAuthPages.tsx').then((m) => ({ default: m.PortalRegisterPage }))
);
const PortalAnnouncementsPage = lazy(() =>
  import('./pages/portal/PortalWorkspacePages.tsx').then((m) => ({ default: m.PortalAnnouncementsPage }))
);
const PortalConversationDetailPage = lazy(() =>
  import('./pages/portal/PortalMessagingPages.tsx').then((m) => ({ default: m.PortalConversationDetailPage }))
);
const PortalConversationsListPage = lazy(() =>
  import('./pages/portal/PortalMessagingPages.tsx').then((m) => ({ default: m.PortalConversationsListPage }))
);
const PortalDashboardPage = lazy(() =>
  import('./pages/portal/PortalWorkspacePages.tsx').then((m) => ({ default: m.PortalDashboardPage }))
);
const PortalHelpCenterPage = lazy(() =>
  import('./pages/portal/PortalWorkspacePages.tsx').then((m) => ({ default: m.PortalHelpCenterPage }))
);
const PortalNewConversationPage = lazy(() =>
  import('./pages/portal/PortalMessagingPages.tsx').then((m) => ({ default: m.PortalNewConversationPage }))
);
const PortalNotificationsPage = lazy(() =>
  import('./pages/portal/PortalWorkspacePages.tsx').then((m) => ({ default: m.PortalNotificationsPage }))
);
const PortalProfilePage = lazy(() =>
  import('./pages/portal/PortalWorkspacePages.tsx').then((m) => ({ default: m.PortalProfilePage }))
);
const PortalBenefitsPage = lazy(() =>
  import('./pages/portal/PortalWorkspacePages.tsx').then((m) => ({ default: m.PortalBenefitsPage }))
);
const PortalAppointmentsPage = lazy(() =>
  import('./pages/portal/PortalWorkspacePages.tsx').then((m) => ({ default: m.PortalAppointmentsPage }))
);
const PortalSecurityPage = lazy(() =>
  import('./pages/portal/PortalWorkspacePages.tsx').then((m) => ({ default: m.PortalSecurityPage }))
);
const PortalServicesHubPage = lazy(() =>
  import('./pages/portal/PortalServicesHubPage.tsx').then((m) => ({ default: m.PortalServicesHubPage }))
);
const PortalDormitelPage = lazy(() =>
  import('./pages/portal/PortalDormitelPage.tsx').then((m) => ({ default: m.PortalDormitelPage }))
);
const PortalLoanEstimatorPage = lazy(() =>
  import('./pages/portal/PortalLoanEstimatorPage.tsx').then((m) => ({ default: m.PortalLoanEstimatorPage }))
);
const PublicMembershipApplyPage = lazy(() =>
  import('./pages/portal/PublicMembershipApplyPage.tsx').then((m) => ({ default: m.PublicMembershipApplyPage }))
);
const ProfilePreferencesPage = lazy(() =>
  import('./pages/ProfilePreferencesPage.tsx').then((m) => ({ default: m.ProfilePreferencesPage }))
);
const ProjectsManagementPage = lazy(() =>
  import('./pages/ProjectsPage.tsx').then((m) => ({ default: m.ProjectsManagementPage }))
);
const ReportsAnalyticsPage = lazy(() =>
  import('./pages/ReportsPage.tsx').then((m) => ({ default: m.ReportsAnalyticsPage }))
);
const RequestDetailPage = lazy(() =>
  import('./pages/RequestsPages.tsx').then((m) => ({ default: m.RequestDetailPage }))
);
const RequestsManagementPage = lazy(() =>
  import('./pages/RequestsPages.tsx').then((m) => ({ default: m.RequestsManagementPage }))
);
const ResearchDetailPage = lazy(() =>
  import('./pages/ResearchPages.tsx').then((m) => ({ default: m.ResearchDetailPage }))
);
const ResearchManagementPage = lazy(() =>
  import('./pages/ResearchPages.tsx').then((m) => ({ default: m.ResearchManagementPage }))
);
const TaskDetailPage = lazy(() =>
  import('./pages/TasksPages.tsx').then((m) => ({ default: m.TaskDetailPage }))
);
const TasksManagementPage = lazy(() =>
  import('./pages/TasksPages.tsx').then((m) => ({ default: m.TasksManagementPage }))
);

function RouteLoadingFallback() {
  return (
    <div className="min-h-[40vh] flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-link-surface border border-link-border rounded-lg p-6">
        <LoadingRows rows={4} />
      </div>
    </div>
  );
}

function parsePathAndLabel(fullPath: string): {
  pathname: string;
  label: string;
  breadcrumbs: Array<{ label: string; path?: string }>;
  requiredPermission?: string;
  anyPermissions?: string[];
} {
  const pathname = fullPath.split('?')[0] || '/';

  if (pathname === '/' || pathname === '/internal') {
    return {
      pathname: '/',
      label: 'Main Dashboard',
      breadcrumbs: [{ label: 'QPSTEMPC LINK', path: '/' }, { label: 'Dashboard' }],
      requiredPermission: 'dashboard.view',
    };
  }
  if (pathname === '/tasks') {
    return {
      pathname,
      label: 'Tasks & Workflows',
      breadcrumbs: [{ label: 'Dashboard', path: '/' }, { label: 'Tasks & Workflows' }],
      requiredPermission: 'tasks.read',
    };
  }
  if (pathname.startsWith('/tasks/')) {
    return {
      pathname,
      label: `Task #${pathname.split('/')[2]}`,
      breadcrumbs: [
        { label: 'Dashboard', path: '/' },
        { label: 'Tasks', path: '/tasks' },
        { label: `Task #${pathname.split('/')[2]}` },
      ],
      requiredPermission: 'tasks.read',
    };
  }
  if (pathname === '/requests') {
    return {
      pathname,
      label: 'Interdepartmental Requests',
      breadcrumbs: [{ label: 'Dashboard', path: '/' }, { label: 'Requests' }],
      requiredPermission: 'requests.read',
    };
  }
  if (pathname.startsWith('/requests/')) {
    return {
      pathname,
      label: `Request #${pathname.split('/')[2]}`,
      breadcrumbs: [
        { label: 'Dashboard', path: '/' },
        { label: 'Requests', path: '/requests' },
        { label: `Request #${pathname.split('/')[2]}` },
      ],
      requiredPermission: 'requests.read',
    };
  }
  if (pathname === '/approvals') {
    return {
      pathname,
      label: 'Approval Center',
      breadcrumbs: [{ label: 'Dashboard', path: '/' }, { label: 'Approval Center' }],
      requiredPermission: 'approvals.read',
    };
  }
  if (pathname === '/departments') {
    return {
      pathname,
      label: 'Department Directory',
      breadcrumbs: [{ label: 'Dashboard', path: '/' }, { label: 'Departments' }],
      requiredPermission: 'departments.workspace',
    };
  }
  if (pathname.startsWith('/departments/')) {
    return {
      pathname,
      label: `Department #${pathname.split('/')[2]}`,
      breadcrumbs: [
        { label: 'Dashboard', path: '/' },
        { label: 'Departments', path: '/departments' },
        { label: 'Workspace' },
      ],
      requiredPermission: 'departments.workspace',
    };
  }
  if (pathname === '/employees') {
    return {
      pathname,
      label: 'Employee Directory',
      breadcrumbs: [{ label: 'Dashboard', path: '/' }, { label: 'Employee Directory' }],
      requiredPermission: 'org.view',
    };
  }
  if (pathname.startsWith('/employees/')) {
    return {
      pathname,
      label: `Employee #${pathname.split('/')[2]}`,
      breadcrumbs: [
        { label: 'Dashboard', path: '/' },
        { label: 'Employee Directory', path: '/employees' },
        { label: 'Profile' },
      ],
      requiredPermission: 'org.view',
    };
  }
  if (pathname === '/org-chart') {
    return {
      pathname,
      label: 'Organization Chart',
      breadcrumbs: [{ label: 'Dashboard', path: '/' }, { label: 'Organization Chart' }],
      requiredPermission: 'org.view',
    };
  }
  if (pathname === '/research') {
    return {
      pathname,
      label: 'Research & Innovation',
      breadcrumbs: [{ label: 'Dashboard', path: '/' }, { label: 'Research & Innovation' }],
      requiredPermission: 'research.read',
    };
  }
  if (pathname.startsWith('/research/')) {
    return {
      pathname,
      label: `Research Study #${pathname.split('/')[2]}`,
      breadcrumbs: [
        { label: 'Dashboard', path: '/' },
        { label: 'Research', path: '/research' },
        { label: 'Study Details' },
      ],
      requiredPermission: 'research.read',
    };
  }
  if (pathname === '/projects') {
    return {
      pathname,
      label: 'Projects & Programs',
      breadcrumbs: [{ label: 'Dashboard', path: '/' }, { label: 'Projects' }],
      requiredPermission: 'projects.read',
    };
  }
  if (pathname.startsWith('/projects/')) {
    return {
      pathname,
      label: `Project #${pathname.split('/')[2]}`,
      breadcrumbs: [
        { label: 'Dashboard', path: '/' },
        { label: 'Projects', path: '/projects' },
        { label: 'Project Details' },
      ],
      requiredPermission: 'projects.read',
    };
  }
  if (pathname === '/documents') {
    return {
      pathname,
      label: 'Document Repository',
      breadcrumbs: [{ label: 'Dashboard', path: '/' }, { label: 'Documents' }],
      requiredPermission: 'documents.read',
    };
  }
  if (pathname.startsWith('/documents/')) {
    return {
      pathname,
      label: `Document #${pathname.split('/')[2]}`,
      breadcrumbs: [
        { label: 'Dashboard', path: '/' },
        { label: 'Documents', path: '/documents' },
        { label: 'Document Details' },
      ],
      requiredPermission: 'documents.read',
    };
  }
  if (pathname === '/meetings') {
    return {
      pathname,
      label: 'Meetings & Governance',
      breadcrumbs: [{ label: 'Dashboard', path: '/' }, { label: 'Meetings' }],
      requiredPermission: 'meetings.read',
    };
  }
  if (pathname === '/communication') {
    return {
      pathname,
      label: 'Communication Center',
      breadcrumbs: [{ label: 'Dashboard', path: '/' }, { label: 'Communication' }],
      requiredPermission: 'collab.use',
    };
  }
  if (pathname === '/inquiries') {
    return {
      pathname,
      label: 'Inquiry Log',
      breadcrumbs: [{ label: 'Dashboard', path: '/' }, { label: 'Inquiry Log' }],
      requiredPermission: 'inquiries.read',
    };
  }
  if (pathname === '/member-comms') {
    return {
      pathname,
      label: 'Member Communications Center',
      breadcrumbs: [{ label: 'Dashboard', path: '/' }, { label: 'Member Communications Center' }],
      requiredPermission: 'portal.inbox.read',
    };
  }
  if (pathname === '/member-applications') {
    return {
      pathname,
      label: 'Member Applications Center',
      breadcrumbs: [{ label: 'Dashboard', path: '/' }, { label: 'Member Applications' }],
      anyPermissions: ['portal.inbox.read', 'portal.members.verify', 'loan_calculator.use', 'portal.admin'],
    };
  }
  if (pathname === '/loan-calculator') {
    return {
      pathname,
      label: 'Loan Calculator',
      breadcrumbs: [
        { label: 'Member Services', path: '/member-comms' },
        { label: 'Loan Calculator' },
      ],
      requiredPermission: 'loan_calculator.use',
    };
  }
  if (pathname === '/dormitel-bookings') {
    return {
      pathname,
      label: 'Dormitel Reservations Desk',
      breadcrumbs: [
        { label: 'Member Services', path: '/member-comms' },
        { label: 'Dormitel Desk' },
      ],
    };
  }
  if (pathname === '/portal-admin') {
    return {
      pathname,
      label: 'Portal Governance & Verification',
      breadcrumbs: [{ label: 'Dashboard', path: '/' }, { label: 'Portal Governance' }],
      anyPermissions: ['portal.members.verify', 'portal.admin', 'portal.content.manage'],
    };
  }
  if (pathname === '/reports') {
    return {
      pathname,
      label: 'Reports & BI',
      breadcrumbs: [{ label: 'Dashboard', path: '/' }, { label: 'Reports & Analytics' }],
      requiredPermission: 'reports.read',
    };
  }
  if (pathname === '/knowledge') {
    return {
      pathname,
      label: 'Knowledge Center',
      breadcrumbs: [{ label: 'Dashboard', path: '/' }, { label: 'Knowledge Center' }],
      requiredPermission: 'knowledge.read',
    };
  }
  if (pathname === '/notifications') {
    return {
      pathname,
      label: 'Notifications',
      breadcrumbs: [{ label: 'Dashboard', path: '/' }, { label: 'Notification Center' }],
    };
  }
  if (pathname === '/profile') {
    return {
      pathname,
      label: 'Profile & Preferences',
      breadcrumbs: [{ label: 'Dashboard', path: '/' }, { label: 'Profile & Security' }],
    };
  }
  if (pathname === '/admin') {
    return {
      pathname,
      label: 'Administration',
      breadcrumbs: [{ label: 'Dashboard', path: '/' }, { label: 'Administration' }],
      requiredPermission: 'admin.system',
    };
  }
  if (pathname === '/admin/users') {
    return {
      pathname,
      label: 'Users & Roles',
      breadcrumbs: [
        { label: 'Administration', path: '/admin' },
        { label: 'Users & Roles' },
      ],
      requiredPermission: 'admin.users',
    };
  }
  if (pathname === '/admin/permissions') {
    return {
      pathname,
      label: 'Permission Management',
      breadcrumbs: [
        { label: 'Administration', path: '/admin' },
        { label: 'Permissions' },
      ],
      requiredPermission: 'admin.roles',
    };
  }
  if (pathname === '/admin/audit') {
    return {
      pathname,
      label: 'Audit Trail',
      breadcrumbs: [
        { label: 'Administration', path: '/admin' },
        { label: 'Audit Trail' },
      ],
      requiredPermission: 'admin.audit',
    };
  }
  if (pathname === '/admin/integrations') {
    return {
      pathname,
      label: 'Integration Settings',
      breadcrumbs: [
        { label: 'Administration', path: '/admin' },
        { label: 'Integrations' },
      ],
      requiredPermission: 'admin.integrations',
    };
  }
  if (pathname === '/admin/health') {
    return {
      pathname,
      label: 'System Health',
      breadcrumbs: [
        { label: 'Administration', path: '/admin' },
        { label: 'System Health' },
      ],
      requiredPermission: 'admin.system',
    };
  }

  return {
    pathname,
    label: 'Page Not Found',
    breadcrumbs: [{ label: 'Dashboard', path: '/' }, { label: 'Not Found' }],
  };
}

function UnifiedRouterWorkspace() {
  const { user, staffTheme, loading, hasPermission, recordRecentPage } = useAuth();
  const { member, loading: memberLoading } = useMemberAuth();
  const [route, setRoute] = useState<string>(() => {
    const p = window.location.pathname + window.location.search;
    return p || '/';
  });
  const [otpHint, setOtpHint] = useState<{ code?: string; notice?: string }>({});

  useEffect(() => {
    const onPopState = () => {
      setRoute(window.location.pathname + window.location.search);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigate = useCallback((path: string) => {
    if (path !== window.location.pathname + window.location.search) {
      window.history.pushState({}, '', path);
    }
    setRoute(path);
    window.scrollTo(0, 0);
  }, []);

  const pathname = route.split('?')[0] || '/';
  const meta = useMemo(() => parsePathAndLabel(route), [route]);

  const isPortalRoute =
    pathname.startsWith('/portal') && !pathname.startsWith('/portal-admin');
  const isDefaultPublicEntry = pathname === '/' && !user;
  const isPublicPortalView =
    (pathname === '/' && !user && !member) ||
    pathname === '/portal/help' ||
    pathname === '/portal/announcements' ||
    pathname === '/portal/privacy' ||
    pathname === '/portal/register' ||
    pathname === '/portal/login' ||
    pathname === '/portal/apply-membership' ||
    pathname === '/portal/dormitel' ||
    pathname === '/portal/loan-estimator';

  useEffect(() => {
    applyRouteSeoMetadata(pathname, {
      isPublicPortalView,
      fallbackLabel: meta.label,
    });
  }, [pathname, isPublicPortalView, meta.label]);

  // Apply chosen staff theme exclusively inside authenticated internal LINK screens
  useEffect(() => {
    const isStaffWorkspaceRoute = Boolean(user) && !isPortalRoute && !isDefaultPublicEntry;
    applyStaffThemeToDocument(isStaffWorkspaceRoute ? staffTheme : null);
  }, [user, staffTheme, isPortalRoute, isDefaultPublicEntry]);

  useEffect(() => {
    if (user && !isPortalRoute && meta.label !== 'Page Not Found') {
      recordRecentPage(meta.pathname, meta.label);
    }
  }, [user, isPortalRoute, meta.pathname, meta.label, recordRecentPage]);

  if ((loading && !isPortalRoute) || (pathname === '/' && memberLoading)) {
    return (
      <div className="min-h-screen bg-link-canvas flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-link-surface border border-link-border rounded-lg p-6">
          <LoadingRows rows={4} />
        </div>
      </div>
    );
  }

  // 1. Member Portal Environment (/portal/* or / when not signed into LINK Internal)
  if (isPortalRoute || isDefaultPublicEntry) {
    if (pathname === '/' && member) {
      return <PortalDashboardPage onNavigate={navigate} />;
    }
    if (pathname === '/') {
      return <PortalLandingPage onNavigate={navigate} />;
    }
    if (pathname === '/portal/home') {
      return <PortalLandingPage onNavigate={navigate} staffPreview={Boolean(user)} />;
    }
    if (pathname === '/portal/register') {
      return (
        <PortalRegisterPage
          onNavigate={navigate}
          onOtpIssued={(code, notice) => setOtpHint({ code, notice })}
        />
      );
    }
    if (pathname === '/portal/verify-contact') {
      return (
        <PortalContactVerifyPage
          onNavigate={navigate}
          initialSandboxCode={otpHint.code}
          initialDeliveryNotice={otpHint.notice}
        />
      );
    }
    if (pathname === '/portal/verify-membership') {
      return <PortalMembershipVerifyPage onNavigate={navigate} />;
    }
    if (pathname === '/portal/login') {
      return <PortalLoginPage onNavigate={navigate} />;
    }
    if (pathname === '/portal/recover') {
      return <PortalRecoveryPage onNavigate={navigate} />;
    }
    if (pathname === '/portal/help') {
      return <PortalHelpCenterPage onNavigate={navigate} />;
    }
    if (pathname === '/portal/announcements') {
      return <PortalAnnouncementsPage onNavigate={navigate} />;
    }
    if (pathname === '/portal/privacy') {
      return <PortalPrivacyTermsPage onNavigate={navigate} />;
    }
    if (pathname === '/portal/apply-membership') {
      return <PublicMembershipApplyPage onNavigate={navigate} />;
    }
    if (pathname === '/portal/dormitel') {
      return <PortalDormitelPage onNavigate={navigate} currentRoute={route} />;
    }
    if (pathname === '/portal/loan-estimator') {
      return <PortalLoanEstimatorPage onNavigate={navigate} />;
    }

    // Authenticated Member Portal screens
    if (memberLoading) {
      return (
        <div className="min-h-screen bg-[#F5F5F5] flex items-center justify-center p-6">
          <div className="w-full max-w-md bg-white border border-[#E2E5E2] rounded-lg p-6">
            <LoadingRows rows={4} />
          </div>
        </div>
      );
    }
    if (!member) {
      return <PortalLoginPage onNavigate={navigate} />;
    }
    if (pathname === '/portal') {
      return <PortalDashboardPage onNavigate={navigate} />;
    }
    if (pathname === '/portal/services') {
      return <PortalServicesHubPage onNavigate={navigate} />;
    }
    if (pathname === '/portal/profile') {
      return <PortalProfilePage onNavigate={navigate} />;
    }
    if (pathname === '/portal/benefits') {
      return <PortalBenefitsPage onNavigate={navigate} />;
    }
    if (pathname === '/portal/appointments') {
      return <PortalAppointmentsPage onNavigate={navigate} />;
    }
    if (pathname === '/portal/conversations') {
      return <PortalConversationsListPage onNavigate={navigate} />;
    }
    if (pathname === '/portal/conversations/new') {
      return <PortalNewConversationPage onNavigate={navigate} />;
    }
    if (pathname.startsWith('/portal/conversations/')) {
      return (
        <PortalConversationDetailPage
          conversationId={Number(pathname.split('/')[3])}
          onNavigate={navigate}
        />
      );
    }
    if (pathname === '/portal/notifications') {
      return <PortalNotificationsPage onNavigate={navigate} />;
    }
    if (pathname === '/portal/security') {
      return <PortalSecurityPage onNavigate={navigate} />;
    }
    return <PortalDashboardPage onNavigate={navigate} />;
  }

  // 2. LINK Internal Environment (Employees, Dept Heads, Management, Admins)
  if (!user) {
    return <AuthScreens onGoToMemberPortal={() => navigate('/')} />;
  }

  const renderInternalPage = () => {
    const lacksSinglePerm = meta.requiredPermission && !hasPermission(meta.requiredPermission);
    const lacksAnyPerm =
      meta.anyPermissions && !meta.anyPermissions.some((perm) => hasPermission(perm));
    const lacksDormitelAccess =
      meta.pathname === '/dormitel-bookings' &&
      !(
        hasPermission('dormitel.manage') ||
        hasPermission('portal.admin') ||
        hasPermission('admin.system') ||
        ['MNT', 'SAT', 'MEM', 'ACC'].includes(user.departmentCode || '')
      );

    if (lacksSinglePerm || lacksAnyPerm || lacksDormitelAccess) {
      return (
        <EmptyState
          title="Access Restricted"
          description={`Your role (${user.roleName}) does not have the required permission to view this module.`}
          action={
            <button
              type="button"
              onClick={() => navigate('/')}
              className="px-4 py-2 text-sm font-medium rounded-md bg-[#2E7D32] text-white"
            >
              Return to Dashboard
            </button>
          }
        />
      );
    }

    const p = meta.pathname;
    if (p === '/' || p === '/internal') return <MainDashboardPage onNavigate={navigate} />;
    if (p === '/tasks') return <TasksManagementPage onNavigate={navigate} />;
    if (p.startsWith('/tasks/')) return <TaskDetailPage taskId={Number(p.split('/')[2])} onNavigate={navigate} />;
    if (p === '/requests') return <RequestsManagementPage onNavigate={navigate} />;
    if (p.startsWith('/requests/')) return <RequestDetailPage requestId={Number(p.split('/')[2])} onNavigate={navigate} />;
    if (p === '/approvals') return <ApprovalCenterPage />;
    if (p === '/departments') return <DepartmentDirectoryPage onNavigate={navigate} />;
    if (p.startsWith('/departments/')) {
      return <DepartmentWorkspacePage departmentId={Number(p.split('/')[2])} onNavigate={navigate} />;
    }
    if (p === '/member-comms') return <MemberCommunicationsPage onNavigate={navigate} />;
    if (p === '/member-applications') return <MemberApplicationsStaffPage onNavigate={navigate} />;
    if (p === '/loan-calculator') return <LoanCalculatorPage onNavigate={navigate} />;
    if (p === '/dormitel-bookings') return <DormitelDeskPage currentRoute={route} />;
    if (p === '/portal-admin') return <PortalGovernanceAdminPage onNavigate={navigate} />;
    if (p === '/employees') return <EmployeeDirectoryPage onNavigate={navigate} />;
    if (p.startsWith('/employees/')) {
      return <EmployeeProfilePage employeeId={Number(p.split('/')[2])} onNavigate={navigate} />;
    }
    if (p === '/org-chart') return <OrganizationChartPage onNavigate={navigate} />;
    if (p === '/research') return <ResearchManagementPage onNavigate={navigate} />;
    if (p.startsWith('/research/')) {
      return <ResearchDetailPage researchId={Number(p.split('/')[2])} onNavigate={navigate} />;
    }
    if (p === '/projects') return <ProjectsManagementPage onNavigate={navigate} />;
    if (p.startsWith('/projects/')) {
      return <ProjectsManagementPage projectId={Number(p.split('/')[2])} onNavigate={navigate} />;
    }
    if (p === '/documents') return <DocumentRepositoryPage onNavigate={navigate} />;
    if (p.startsWith('/documents/')) {
      return <DocumentDetailPage docId={Number(p.split('/')[2])} onNavigate={navigate} />;
    }
    if (p === '/meetings') return <MeetingsManagementPage />;
    if (p === '/communication') return <CommunicationCenterPage onNavigate={navigate} />;
    if (p === '/inquiries') return <MemberInquiriesPage />;
    if (p === '/reports') return <ReportsAnalyticsPage />;
    if (p === '/knowledge') return <KnowledgeCenterPage />;
    if (p === '/notifications') return <NotificationCenterPage onNavigate={navigate} />;
    if (p === '/profile') return <ProfilePreferencesPage />;
    if (p === '/admin') return <AdministrationHubPage onNavigate={navigate} />;
    if (p === '/admin/users') return <UserRoleManagementPage />;
    if (p === '/admin/permissions') return <PermissionManagementPage />;
    if (p === '/admin/audit') return <AuditTrailPage />;
    if (p === '/admin/integrations') return <IntegrationSettingsPage />;
    if (p === '/admin/health') return <SystemHealthPage />;

    return (
      <EmptyState
        title="Screen Not Found"
        description={`The route "${p}" is not mapped in QPSTEMPC LINK.`}
        action={
          <button
            type="button"
            onClick={() => navigate('/')}
            className="px-4 py-2 text-sm font-medium rounded-md bg-[#2E7D32] text-white"
          >
            Go to Dashboard
          </button>
        }
      />
    );
  };

  return (
    <AppShell currentPath={meta.pathname} onNavigate={navigate} breadcrumbs={meta.breadcrumbs}>
      {user.mustChangePassword && meta.pathname !== '/profile' && (
        <div className="mb-5 px-4 py-3 rounded-lg bg-[#FFFBEB] border border-[#FDE68A] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs text-[#92400E]">
            <strong>Security Action Required:</strong> Your temporary initial password must be rotated before normal operations.
          </p>
          <button
            type="button"
            onClick={() => navigate('/profile')}
            className="px-3 py-1.5 text-xs font-medium rounded bg-[#2E7D32] text-white whitespace-nowrap shrink-0"
          >
            Change Password Now
          </button>
        </div>
      )}
      {renderInternalPage()}
    </AppShell>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FeedbackProvider>
        <MemberAuthProvider>
          <AuthProvider>
            <Suspense fallback={<RouteLoadingFallback />}>
              <UnifiedRouterWorkspace />
            </Suspense>
          </AuthProvider>
        </MemberAuthProvider>
      </FeedbackProvider>
    </ErrorBoundary>
  );
}
