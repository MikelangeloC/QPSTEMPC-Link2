import type { AuthenticatedUser } from '../middleware/auth.ts';

export type StaffServiceType = 'loan' | 'savings_withdrawal' | 'sukli_refund';

/**
 * Explicitly authorized organization-wide elevated operational/admin roles and permissions.
 * Department heads (`dept_head`), read-only `auditor`, and read-only `dashboard.executive`
 * holders are intentionally excluded from blanket operational authority.
 */
export function isOrgWideElevated(user: AuthenticatedUser): boolean {
  return (
    user.roleCode === 'sys_admin' ||
    user.roleCode === 'management' ||
    user.permissions.has('admin.system')
  );
}

/**
 * Read-only executive dashboard & aggregate cross-department KPI visibility (WP-2 / QA-FG-002).
 * Grants consolidated summary/dashboard visibility ONLY — never operational mutations,
 * cross-department record/inventory writes, WebSocket room takeover, or PII CSV exports.
 */
export function hasExecutiveDashboardVisibility(user: AuthenticatedUser): boolean {
  return isOrgWideElevated(user) || user.permissions.has('dashboard.executive');
}

/**
 * Organization-wide portal administration / cross-department Member Communications oversight.
 * Strictly excludes `dept_head`, read-only `auditor`, and read-only `dashboard.executive`.
 */
export function isCrossDeptPortalAdmin(user: AuthenticatedUser): boolean {
  if (user.roleCode === 'auditor') return false;
  return isOrgWideElevated(user) || user.permissions.has('portal.admin');
}

/**
 * Read-only audit role check — auditors may inspect reports/audit trails,
 * never mutate operational records, rates, bookings, or approvals.
 */
export function isReadOnlyRole(user: AuthenticatedUser): boolean {
  return user.roleCode === 'auditor';
}

/**
 * True when the user holds active operational staff write permissions
 * (excludes read-only auditors and custom roles without operational permissions).
 */
export function getUserDepartmentIds(user: AuthenticatedUser): number[] {
  if (Array.isArray(user.assignedDepartmentIds) && user.assignedDepartmentIds.length > 0) {
    return user.assignedDepartmentIds;
  }
  return user.primaryDepartmentId !== null ? [user.primaryDepartmentId] : [];
}

export function hasDepartmentCode(user: AuthenticatedUser, code: string): boolean {
  if (Array.isArray(user.assignedDepartmentCodes) && user.assignedDepartmentCodes.length > 0) {
    return user.assignedDepartmentCodes.includes(code);
  }
  return user.departmentCode === code;
}

export function hasAnyDepartmentCode(user: AuthenticatedUser, codes: string[]): boolean {
  return codes.some((code) => hasDepartmentCode(user, code));
}

export function hasOperationalStaffPermissions(user: AuthenticatedUser): boolean {
  if (isReadOnlyRole(user)) return false;
  return (
    user.permissions.has('tasks.write') ||
    user.permissions.has('requests.write') ||
    user.permissions.has('portal.inbox.manage') ||
    user.permissions.has('portal.inbox.reply') ||
    user.permissions.has('departments.manage_records')
  );
}

/**
 * Dormitel Desk management authorization (QA-C-001, QA-C-003).
 * - Read-only `auditor` is ALWAYS denied regardless of assigned department.
 * - Org-wide elevated roles (`sys_admin`, `management`, `portal.admin`, `admin.system`) are allowed.
 * - Explicit `dormitel.manage` permission grants access, except `dept_head` baseline role is
 *   department-scoped to Dormitel operations departments (`MNT`, `SAT`).
 * - Operational (non-auditor) staff assigned to Dormitel departments (`MNT`, `SAT`) are allowed.
 */
export function canManageDormitel(user: AuthenticatedUser): boolean {
  if (isReadOnlyRole(user)) return false;
  if (isCrossDeptPortalAdmin(user)) return true;

  const isDormitelDept = hasAnyDepartmentCode(user, ['MNT', 'SAT']);

  if (user.permissions.has('dormitel.manage')) {
    if (user.roleCode === 'dept_head') {
      return isDormitelDept;
    }
    return true;
  }

  return isDormitelDept && hasOperationalStaffPermissions(user);
}

/**
 * Membership Applications Desk authorization (QA-C-001, QA-C-003).
 * - Read-only `auditor` is ALWAYS denied regardless of department.
 * - Org-wide elevated roles are allowed.
 * - `dept_head` with baseline `portal.members.verify` is scoped strictly to `MEM`.
 * - Non-auditor operational staff in `MEM` (or custom non-dept_head roles explicitly granted
 *   `portal.members.verify`) are allowed.
 */
export function canStaffAccessMembershipApps(user: AuthenticatedUser): boolean {
  if (isReadOnlyRole(user)) return false;
  if (isCrossDeptPortalAdmin(user)) return true;

  const isMemDept = hasDepartmentCode(user, 'MEM');

  if (user.permissions.has('portal.members.verify')) {
    if (user.roleCode === 'dept_head') {
      return isMemDept;
    }
    return true;
  }

  return isMemDept && hasOperationalStaffPermissions(user);
}

/**
 * Member Service Applications authorization by service type (QA-C-001, QA-C-003).
 * - Read-only `auditor` is ALWAYS denied regardless of department.
 * - `loan`: `LON` department operational staff/loan officers or org-wide elevated roles.
 * - `savings_withdrawal` / `sukli_refund`: `COL` or `ACC` operational staff or org-wide elevated roles.
 */
export function canStaffAccessServiceType(
  user: AuthenticatedUser,
  serviceType: StaffServiceType
): boolean {
  if (isReadOnlyRole(user)) return false;
  if (isCrossDeptPortalAdmin(user)) return true;

  if (serviceType === 'loan') {
    return (
      hasDepartmentCode(user, 'LON') &&
      (hasOperationalStaffPermissions(user) ||
        user.permissions.has('loan_calculator.use') ||
        user.permissions.has('loan_calculator.admin'))
    );
  }

  return (
    hasAnyDepartmentCode(user, ['COL', 'ACC']) &&
    hasOperationalStaffPermissions(user)
  );
}

export function getAllowedServiceTypesForStaff(user: AuthenticatedUser): StaffServiceType[] {
  const types: StaffServiceType[] = [];
  for (const st of ['loan', 'savings_withdrawal', 'sukli_refund'] as const) {
    if (canStaffAccessServiceType(user, st)) types.push(st);
  }
  return types;
}

/**
 * Department workspace read isolation (QA-C-003, QA-C-015).
 * Only org-wide elevated roles (`sys_admin`, `management`) or members actively assigned
 * to `targetDeptId` (primary or active concurrent assignment) may read operational records.
 */
export function canAccessDepartmentOperations(user: AuthenticatedUser, targetDeptId: number): boolean {
  if (isOrgWideElevated(user)) return true;
  return getUserDepartmentIds(user).includes(targetDeptId);
}

/**
 * Department records write isolation (QA-C-003, QA-C-015).
 * Read-only roles are denied; `dept_head` and staff may only create/modify records inside
 * their assigned department(s) unless org-wide elevated.
 */
export function canManageDepartmentRecords(user: AuthenticatedUser, targetDeptId: number): boolean {
  if (isReadOnlyRole(user)) return false;
  if (isOrgWideElevated(user)) return true;
  if (!getUserDepartmentIds(user).includes(targetDeptId)) return false;
  return (
    user.permissions.has('departments.manage_records') ||
    user.permissions.has('departments.workspace')
  );
}

/**
 * Specialized departmental inventory write isolation (SUP, MIS, MNT) (QA-C-003, QA-C-015).
 */
export function canManageDepartmentInventory(
  user: AuthenticatedUser,
  ownerDeptCode: 'SUP' | 'MIS' | 'MNT'
): boolean {
  if (isReadOnlyRole(user)) return false;
  if (isOrgWideElevated(user)) return true;
  return user.permissions.has('departments.manage_records') && hasDepartmentCode(user, ownerDeptCode);
}

/**
 * Loan assessment cross-user visibility (QA-C-001, QA-C-003, QA-C-015).
 * Scoped to org-wide elevated roles or authorized `LON` department loan personnel.
 */
export function canAccessAllLoanData(user: AuthenticatedUser): boolean {
  if (isReadOnlyRole(user)) return false;
  if (isCrossDeptPortalAdmin(user)) return true;
  return (
    hasDepartmentCode(user, 'LON') &&
    (user.permissions.has('loan_calculator.use') || user.permissions.has('loan_calculator.admin'))
  );
}

/**
 * Org-wide aggregate reporting visibility (QA-C-004, WP-2 / QA-FG-002).
 * Includes explicitly elevated executive/admin roles, read-only `dashboard.executive`
 * holders (for aggregate KPI summaries & department comparisons ONLY), independent
 * read-only auditors, and portal administrators.
 * Standard employees, research staff, and department heads are strictly scoped to their own department.
 */
export function canViewOrgWideReports(user: AuthenticatedUser): boolean {
  return (
    hasExecutiveDashboardVisibility(user) ||
    user.roleCode === 'auditor' ||
    user.permissions.has('portal.admin')
  );
}

/**
 * Org-wide operational/PII row-level report & CSV/XLSX export authority (WP-2 / QA-FG-002).
 * Strictly excludes `dashboard.executive` so granting executive dashboard visibility
 * never unlocks cross-department PII exports (Dormitel bookings, membership/service applications,
 * or other departments' operational tasks/requests/inquiries).
 */
export function canExportOrgWideOperationalRecords(user: AuthenticatedUser): boolean {
  return (
    isOrgWideElevated(user) ||
    user.roleCode === 'auditor' ||
    user.permissions.has('portal.admin')
  );
}

/**
 * True when a user's org-wide reporting visibility derives SOLELY from `dashboard.executive`
 * (i.e., NOT `sys_admin`, `management`, `admin.system`, `auditor`, or `portal.admin`).
 * Executive-only viewers may access consolidated aggregate KPIs and department comparisons,
 * but must NEVER receive individual employee workload rows, employee identities,
 * cross-department operational exceptions/drilldowns, or unauthorized PII exports.
 */
export function isExecutiveOnlyReportViewer(user: AuthenticatedUser): boolean {
  return hasExecutiveDashboardVisibility(user) && !canExportOrgWideOperationalRecords(user);
}
