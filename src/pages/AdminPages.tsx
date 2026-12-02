import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  Database,
  Download,
  HardDrive,
  KeyRound,
  Link2,
  Mail,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  Users,
} from 'lucide-react';
import { useFeedback } from '../context/FeedbackContext.tsx';
import { useDebouncedValue, useUrlPageState, useUrlQueryState } from '../hooks/useUiState.ts';
import { ApiError, apiDelete, apiDownloadBlob, apiGet, apiPatch, apiPost, apiPut } from '../lib/api.ts';
import type { Department } from '../types/domain.ts';
import {
  EmptyState,
  ErrorBanner,
  formatDateTime,
  inputClass,
  labelClass,
  LoadingRows,
  Modal,
  PageHeader,
  Panel,
  primaryBtnClass,
  secondaryBtnClass,
  StatusIndicator,
} from '../components/ui/Primitives.tsx';
import { PaginationBar } from '../components/ui/PaginationBar.tsx';

/* -------------------------------------------------------------------------- */
/* Screen 26: Administration Hub                                              */
/* -------------------------------------------------------------------------- */

export function AdministrationHubPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [health, setHealth] = useState<{
    status: string;
    counts: Record<string, number>;
    systemConfig: Array<{ key: string; value: string; updated_at: string }>;
  } | null>(null);
  const [configKey, setConfigKey] = useState('');
  const [configVal, setConfigVal] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await apiGet<NonNullable<typeof health>>('/api/admin/system-health');
      setHealth(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load administration overview.');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const saveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    await apiPut('/api/admin/system-config', { key: configKey, value: configVal });
    setNotice(`Configuration key "${configKey}" updated.`);
    setConfigKey('');
    setConfigVal('');
    await load();
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="System Administration"
        subtitle="Centralized governance hub for user provisioning, RBAC matrix, immutable security audit logs, external integration boundaries, and backup verification."
      />

      {error && <ErrorBanner message={error} onRetry={load} />}
      {notice && (
        <div className="px-4 py-2.5 rounded-md bg-link-tint border border-link-tint-border text-sm text-link-deep">
          {notice}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {[
          { path: '/admin/users', title: 'User & Role Management', desc: 'Onboard staff, manage status, unlock lockouts, and issue recovery tokens.', icon: Users },
          { path: '/admin/permissions', title: 'Permission Matrix', desc: 'Inspect and configure granular RBAC permissions across roles.', icon: ShieldCheck },
          { path: '/admin/audit', title: 'Immutable Audit Trail', desc: 'Review security events, failed logins, and revoke active sessions.', icon: ShieldAlert },
          { path: '/admin/integrations', title: 'Integration Boundaries', desc: 'Configure external endpoints, inspect status, and view SQL Server DDL.', icon: Link2 },
          { path: '/admin/health', title: 'System Health & Backups', desc: 'Run live SQLite backups and execute isolated restoration integrity tests.', icon: Database },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <button
              key={card.path}
              type="button"
              onClick={() => onNavigate(card.path)}
              className="text-left bg-link-surface border border-link-border hover:border-link-deep rounded-lg p-5 transition-colors"
            >
              <Icon className="w-5 h-5 text-link-deep mb-2.5" />
              <h2 className="text-sm font-semibold text-link-text-strong">{card.title}</h2>
              <p className="text-xs text-link-text-muted mt-1">{card.desc}</p>
            </button>
          );
        })}
      </div>

      {health && (
        <Panel title="System Governance Configuration">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="divide-y divide-link-border-subtle">
              {health.systemConfig.map((cfg) => (
                <div key={cfg.key} className="py-2.5 flex items-center justify-between gap-4 text-xs">
                  <div>
                    <div className="font-mono font-medium text-link-text-strong">{cfg.key}</div>
                    <div className="text-link-text-muted">Updated {formatDateTime(cfg.updated_at)}</div>
                  </div>
                  <div className="font-mono text-link-deep">{cfg.value}</div>
                </div>
              ))}
            </div>
            <form onSubmit={saveConfig} className="space-y-3 bg-link-surface-alt border border-link-border-subtle rounded-lg p-4">
              <h3 className="text-xs font-semibold text-link-text-strong">Update or Add Configuration Key</h3>
              <div>
                <label className={labelClass}>Config Key</label>
                <input type="text" value={configKey} onChange={(e) => setConfigKey(e.target.value)} className={inputClass} placeholder="e.g., cooperative_name" required />
              </div>
              <div>
                <label className={labelClass}>Value</label>
                <input type="text" value={configVal} onChange={(e) => setConfigVal(e.target.value)} className={inputClass} required />
              </div>
              <button type="submit" className={primaryBtnClass}>Save Parameter</button>
            </form>
          </div>
        </Panel>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Screen 27: User & Role Management                                          */
/* -------------------------------------------------------------------------- */

interface AdminUserRow {
  id: number;
  employee_code: string;
  full_name: string;
  email: string;
  role_id: number;
  role_name: string;
  role_code: string;
  primary_department_id: number | null;
  department_name: string | null;
  status: 'active' | 'pending' | 'suspended' | 'deactivated';
  mfa_enabled: number;
  failed_login_attempts: number;
  locked_until: string | null;
  last_login_at: string | null;
}

export function UserRoleManagementPage() {
  const [users, setUsers] = useState<AdminUserRow[]>([]);
  const [roles, setRoles] = useState<Array<{ id: number; code: string; name: string }>>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [positions, setPositions] = useState<Array<{ id: number; department_id: number; title: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [empCode, setEmpCode] = useState('');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [initialPassword, setInitialPassword] = useState('');
  const [roleId, setRoleId] = useState('');
  const [deptId, setDeptId] = useState('');
  const [posId, setPosId] = useState('');

  const [issuedToken, setIssuedToken] = useState<{ resetToken: string; expiresAt: string; userEmail: string } | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [uRes, rRes, dRes, pRes] = await Promise.all([
        apiGet<{ users: AdminUserRow[] }>('/api/admin/users'),
        apiGet<{ roles: Array<{ id: number; code: string; name: string }> }>('/api/admin/roles'),
        apiGet<{ departments: Department[] }>('/api/org/departments'),
        apiGet<{ positions: Array<{ id: number; department_id: number; title: string }> }>('/api/org/positions'),
      ]);
      setUsers(uRes.users);
      setRoles(rRes.roles);
      setDepartments(dRes.departments);
      setPositions(pRes.positions);
      if (!roleId && rRes.roles[0]) {
        const empRole = rRes.roles.find((r) => r.code === 'employee') || rRes.roles[0];
        setRoleId(String(empRole.id));
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load users.');
    } finally {
      setLoading(false);
    }
  }, [roleId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiPost('/api/admin/users', {
        employeeCode: empCode,
        fullName,
        email,
        initialPassword,
        roleId: Number(roleId),
        primaryDepartmentId: deptId ? Number(deptId) : null,
        positionId: posId ? Number(posId) : null,
      });
      setCreateOpen(false);
      setEmpCode('');
      setFullName('');
      setEmail('');
      setInitialPassword('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create user.');
    }
  };

  const handleUpdateUser = async (id: number, patch: Record<string, unknown>) => {
    setError('');
    try {
      await apiPatch(`/api/admin/users/${id}`, patch);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update user.');
    }
  };

  const handleIssueResetToken = async (id: number) => {
    setError('');
    try {
      const res = await apiPost<NonNullable<typeof issuedToken>>(`/api/admin/users/${id}/reset-token`);
      setIssuedToken(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to issue recovery token.');
    }
  };

  const filteredPositions = deptId ? positions.filter((p) => p.department_id === Number(deptId)) : positions;

  return (
    <div className="space-y-6">
      <PageHeader
        title="User & Role Management"
        subtitle="Provision cooperative staff accounts, assign RBAC roles and primary departments, unlock failed login lockouts, and issue offline recovery tokens."
        actions={
          <button type="button" onClick={() => setCreateOpen(true)} className={primaryBtnClass}>
            <Plus className="w-4 h-4" />
            <span>Provision Staff User</span>
          </button>
        }
      />

      {error && <ErrorBanner message={error} onRetry={load} />}

      <Panel title={`Registered Personnel (${users.length})`}>
        {loading ? (
          <LoadingRows rows={5} />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm text-left">
              <thead>
                <tr className="border-b border-link-border-subtle text-xs text-link-text-muted">
                  <th className="py-2.5 pr-4 font-medium">Employee</th>
                  <th className="py-2.5 pr-4 font-medium">Role</th>
                  <th className="py-2.5 pr-4 font-medium">Department</th>
                  <th className="py-2.5 pr-4 font-medium">MFA</th>
                  <th className="py-2.5 pr-4 font-medium">Status</th>
                  <th className="py-2.5 font-medium text-right">Controls</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-link-border-subtle">
                {users.map((u) => {
                  const isLocked = Boolean(u.locked_until && new Date(u.locked_until).getTime() > Date.now());
                  return (
                    <tr key={u.id} className="hover:bg-link-surface-hover">
                      <td className="py-3 pr-4">
                        <div className="font-medium text-link-text-strong">{u.full_name}</div>
                        <div className="text-xs text-link-text-muted">
                          <span className="font-mono">{u.employee_code}</span> · {u.email}
                        </div>
                      </td>
                      <td className="py-3 pr-4">
                        <select
                          aria-label={`Role for ${u.full_name}`}
                          value={u.role_id}
                          onChange={(e) => handleUpdateUser(u.id, { roleId: Number(e.target.value) })}
                          className="text-xs border border-link-border-strong rounded px-2 py-1 bg-link-surface"
                        >
                          {roles.map((r) => (
                            <option key={r.id} value={r.id}>
                              {r.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3 pr-4 text-xs text-link-text">{u.department_name || 'Unassigned'}</td>
                      <td className="py-3 pr-4 text-xs font-mono">
                        {u.mfa_enabled ? 'Enabled' : 'Off'}
                      </td>
                      <td className="py-3 pr-4">
                        <div className="flex items-center gap-1.5">
                          <StatusIndicator status={u.status} />
                          {isLocked && (
                            <span className="text-[11px] font-medium text-link-danger">(Locked)</span>
                          )}
                        </div>
                      </td>
                      <td className="py-3 text-right">
                        <div className="inline-flex items-center gap-2">
                          {isLocked && (
                            <button
                              type="button"
                              onClick={() => handleUpdateUser(u.id, { unlockAccount: true })}
                              className="inline-flex items-center gap-1 text-xs font-medium text-link-deep hover:underline"
                            >
                              <Unlock className="w-3.5 h-3.5" />
                              <span>Unlock</span>
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleIssueResetToken(u.id)}
                            className="inline-flex items-center gap-1 text-xs font-medium text-link-text hover:text-link-deep"
                            title="Generate one-time password recovery token"
                          >
                            <KeyRound className="w-3.5 h-3.5" />
                            <span>Reset Token</span>
                          </button>
                          <select
                            aria-label={`Account status for ${u.full_name}`}
                            value={u.status}
                            onChange={(e) => handleUpdateUser(u.id, { status: e.target.value })}
                            className="text-xs border border-link-border-strong rounded px-2 py-1 bg-link-surface"
                          >
                            <option value="active">Active</option>
                            <option value="suspended">Suspended</option>
                            <option value="deactivated">Deactivated</option>
                          </select>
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

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Provision Staff User">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Employee Code</label>
              <input type="text" value={empCode} onChange={(e) => setEmpCode(e.target.value)} className={inputClass} placeholder="EMP-0024" required />
            </div>
            <div>
              <label className={labelClass}>Full Name</label>
              <input type="text" value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputClass} required />
            </div>
          </div>
          <div>
            <label className={labelClass}>Institutional Email</label>
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={inputClass} required />
          </div>
          <div>
            <label className={labelClass}>Temporary Initial Password (min 10 characters)</label>
            <input type="password" minLength={10} value={initialPassword} onChange={(e) => setInitialPassword(e.target.value)} className={inputClass} required />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelClass}>Role</label>
              <select value={roleId} onChange={(e) => setRoleId(e.target.value)} className={inputClass} required>
                {roles.map((r) => (
                  <option key={r.id} value={r.id}>{r.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Department</label>
              <select value={deptId} onChange={(e) => { setDeptId(e.target.value); setPosId(''); }} className={inputClass}>
                <option value="">Select Department</option>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Position</label>
              <select value={posId} onChange={(e) => setPosId(e.target.value)} className={inputClass}>
                <option value="">Select Position</option>
                {filteredPositions.map((p) => (
                  <option key={p.id} value={p.id}>{p.title}</option>
                ))}
              </select>
            </div>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className={secondaryBtnClass}>Cancel</button>
            <button type="submit" className={primaryBtnClass}>Create User</button>
          </div>
        </form>
      </Modal>

      <Modal open={Boolean(issuedToken)} onClose={() => setIssuedToken(null)} title="One-Time Password Recovery Token">
        {issuedToken && (
          <div className="space-y-3 text-sm">
            <p className="text-link-text">
              Share this single-use token securely with <span className="font-semibold">{issuedToken.userEmail}</span>. It expires at{' '}
              <span className="font-mono">{formatDateTime(issuedToken.expiresAt)}</span>.
            </p>
            <div className="p-3 rounded bg-link-canvas border border-link-border-strong font-mono text-xs break-all select-all">
              {issuedToken.resetToken}
            </div>
            <div className="flex justify-end">
              <button type="button" onClick={() => setIssuedToken(null)} className={primaryBtnClass}>Close</button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Screen 28: Permission Management (RBAC Matrix)                             */
/* -------------------------------------------------------------------------- */

export function PermissionManagementPage() {
  const [roles, setRoles] = useState<Array<{ id: number; code: string; name: string; description: string; permissionCodes: string[] }>>([]);
  const [permissions, setPermissions] = useState<Array<{ id: number; code: string; module: string; description: string }>>([]);
  const [selectedRoleId, setSelectedRoleId] = useState<number | null>(null);
  const [draftPerms, setDraftPerms] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [newRoleOpen, setNewRoleOpen] = useState(false);
  const [newCode, setNewCode] = useState('');
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiGet<{ roles: typeof roles; permissions: typeof permissions }>('/api/admin/roles');
      setRoles(res.roles);
      setPermissions(res.permissions);
      const target = res.roles.find((r) => r.id === selectedRoleId) || res.roles[0];
      if (target) {
        setSelectedRoleId(target.id);
        setDraftPerms(target.permissionCodes);
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load RBAC permission matrix.');
    } finally {
      setLoading(false);
    }
  }, [selectedRoleId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSelectRole = (id: number) => {
    setSelectedRoleId(id);
    const r = roles.find((item) => item.id === id);
    if (r) setDraftPerms(r.permissionCodes);
    setNotice('');
  };

  const handleSave = async () => {
    if (!selectedRoleId) return;
    setSaving(true);
    setError('');
    setNotice('');
    try {
      await apiPut(`/api/admin/roles/${selectedRoleId}/permissions`, { permissionCodes: draftPerms });
      setNotice('Role permissions updated and logged to immutable audit trail.');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update permissions.');
    } finally {
      setSaving(false);
    }
  };

  const handleCreateRole = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiPost<{ id: number }>('/api/admin/roles', {
        code: newCode,
        name: newName,
        description: newDesc,
        permissionCodes: ['dashboard.view', 'org.view'],
      });
      setNewRoleOpen(false);
      setNewCode('');
      setNewName('');
      setNewDesc('');
      setSelectedRoleId(res.id);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to create custom role.');
    }
  };

  const modules = Array.from(new Set(permissions.map((p) => p.module)));
  const activeRole = roles.find((r) => r.id === selectedRoleId);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Permission Management (RBAC)"
        subtitle="Configure module-level access and action permissions per role. Enforced server-side on every API route."
        actions={
          <button type="button" onClick={() => setNewRoleOpen(true)} className={secondaryBtnClass}>
            <Plus className="w-4 h-4" />
            <span>Create Custom Role</span>
          </button>
        }
      />

      {error && <ErrorBanner message={error} onRetry={load} />}
      {notice && (
        <div className="px-4 py-2.5 rounded-md bg-link-tint border border-link-tint-border text-sm text-link-deep">
          {notice}
        </div>
      )}

      {loading ? (
        <LoadingRows rows={6} />
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-4 space-y-2">
            {roles.map((r) => (
              <button
                key={r.id}
                type="button"
                onClick={() => handleSelectRole(r.id)}
                className={`w-full text-left p-4 rounded-lg border transition-colors ${
                  r.id === selectedRoleId
                    ? 'bg-link-tint border-link-deep'
                    : 'bg-link-surface border-link-border hover:border-link-border-strong'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-link-text-strong">{r.name}</span>
                  <span className="font-mono text-xs text-link-deep">{r.permissionCodes.length} perms</span>
                </div>
                <p className="text-xs text-link-text-muted mt-1">{r.description || r.code}</p>
              </button>
            ))}
          </div>

          <div className="lg:col-span-8">
            {activeRole && (
              <Panel
                title={`Permissions for ${activeRole.name}`}
                subtitle={`Role code: ${activeRole.code}`}
                action={
                  <button type="button" disabled={saving} onClick={handleSave} className={primaryBtnClass}>
                    {saving ? 'Saving...' : 'Save Permissions'}
                  </button>
                }
              >
                <div className="space-y-5">
                  {modules.map((mod) => (
                    <div key={mod} className="border border-link-border-subtle rounded-lg p-3.5">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-link-deep mb-2.5">
                        {mod}
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {permissions
                          .filter((p) => p.module === mod)
                          .map((p) => {
                            const checked = draftPerms.includes(p.code);
                            return (
                              <label
                                key={p.code}
                                className="flex items-start gap-2.5 p-2 rounded hover:bg-link-surface-hover cursor-pointer"
                              >
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) =>
                                    setDraftPerms((prev) =>
                                      e.target.checked
                                        ? [...prev, p.code]
                                        : prev.filter((c) => c !== p.code)
                                    )
                                  }
                                  className="mt-0.5"
                                />
                                <div className="min-w-0">
                                  <div className="text-xs font-mono font-medium text-link-text-strong">{p.code}</div>
                                  <div className="text-[11px] text-link-text-muted">{p.description}</div>
                                </div>
                              </label>
                            );
                          })}
                      </div>
                    </div>
                  ))}
                </div>
              </Panel>
            )}
          </div>
        </div>
      )}

      <Modal open={newRoleOpen} onClose={() => setNewRoleOpen(false)} title="Create Custom Role">
        <form onSubmit={handleCreateRole} className="space-y-4">
          <div>
            <label className={labelClass}>Role Code</label>
            <input type="text" value={newCode} onChange={(e) => setNewCode(e.target.value)} className={inputClass} placeholder="e.g., internal_auditor" required />
          </div>
          <div>
            <label className={labelClass}>Role Name</label>
            <input type="text" value={newName} onChange={(e) => setNewName(e.target.value)} className={inputClass} placeholder="e.g., Internal Auditor" required />
          </div>
          <div>
            <label className={labelClass}>Description</label>
            <textarea rows={2} value={newDesc} onChange={(e) => setNewDesc(e.target.value)} className={inputClass} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setNewRoleOpen(false)} className={secondaryBtnClass}>Cancel</button>
            <button type="submit" className={primaryBtnClass}>Create Role</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Screen 29: Audit Trail & Security Monitoring                               */
/* -------------------------------------------------------------------------- */

export function AuditTrailPage() {
  const feedback = useFeedback();
  const [logs, setLogs] = useState<Array<{ id: number; actor_email: string; action: string; entity_type: string; entity_id: string; details_json: string; ip_address: string; severity: string; created_at: string }>>([]);
  const [failedLogins, setFailedLogins] = useState<Array<{ id: number; email_attempted: string; failure_reason: string; ip_address: string; created_at: string }>>([]);
  const [sessions, setSessions] = useState<Array<{ id: number; full_name: string; email: string; device_label: string; ip_address: string; last_active_at: string; expires_at: string }>>([]);
  const [severity, setSeverity] = useUrlQueryState('severity', '');
  const [search, setSearch] = useUrlQueryState('q', '');
  const debouncedSearch = useDebouncedValue(search, 250);
  const [logPage, setLogPage] = useUrlPageState('page');
  const [logsTotal, setLogsTotal] = useState(0);
  const LOG_PAGE_SIZE = 50;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams({
        limit: String(LOG_PAGE_SIZE),
        offset: String(logPage * LOG_PAGE_SIZE),
      });
      if (severity) qs.set('severity', severity);
      if (debouncedSearch.trim()) qs.set('search', debouncedSearch.trim());
      const res = await apiGet<{
        logs: typeof logs;
        total?: number;
        recentFailedLogins: typeof failedLogins;
        activeSessions: typeof sessions;
      }>(`/api/admin/audit-logs?${qs.toString()}`);
      setLogs(res.logs);
      setLogsTotal(res.total ?? res.logs.length);
      setFailedLogins(res.recentFailedLogins);
      setSessions(res.activeSessions);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load audit trail.');
    } finally {
      setLoading(false);
    }
  }, [severity, debouncedSearch, logPage]);

  useEffect(() => {
    load();
  }, [load]);

  const revokeSession = async (sessionId: number, label: string) => {
    const ok = await feedback.confirm({
      title: 'Revoke Active User Session',
      message: `Immediately revoke active session for ${label}? That user will be signed out on their next request.`,
      confirmLabel: 'Revoke Session',
      tone: 'danger',
    });
    if (!ok) return;
    try {
      await apiDelete(`/api/admin/sessions/${sessionId}`);
      feedback.success('User session revoked.');
      await load();
    } catch (err) {
      feedback.error(err instanceof ApiError ? err.message : 'Unable to revoke session.');
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="Audit Trail & Security Monitoring"
        subtitle="Append-only record of authentication events, permission modifications, approvals, document access denials, and system administration actions."
      />

      {error && <ErrorBanner message={error} onRetry={load} />}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Panel title={`Active User Sessions (${sessions.length})`}>
          {sessions.length === 0 ? (
            <EmptyState title="No active sessions" description="Authenticated user sessions appear here." />
          ) : (
            <div className="divide-y divide-link-border-subtle max-h-64 overflow-y-auto">
              {sessions.map((s) => (
                <div key={s.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium text-link-text-strong truncate">{s.full_name} ({s.email})</div>
                    <div className="text-link-text-muted truncate">
                      {s.device_label} · IP {s.ip_address} · Active {formatDateTime(s.last_active_at)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void revokeSession(s.id, `${s.full_name} (${s.device_label})`)}
                    className="text-xs font-medium text-link-danger hover:underline shrink-0"
                  >
                    Revoke
                  </button>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel title={`Recent Failed Login Attempts (${failedLogins.length})`}>
          {failedLogins.length === 0 ? (
            <EmptyState title="No failed login attempts" description="Failed password or MFA verification events are recorded here." />
          ) : (
            <div className="divide-y divide-link-border-subtle max-h-64 overflow-y-auto">
              {failedLogins.map((f) => (
                <div key={f.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                  <div className="min-w-0">
                    <div className="font-medium text-link-danger truncate">{f.email_attempted}</div>
                    <div className="text-link-text-muted truncate">{f.failure_reason} · IP {f.ip_address}</div>
                  </div>
                  <span className="text-[11px] text-link-text-muted shrink-0">{formatDateTime(f.created_at)}</span>
                </div>
              ))}
            </div>
          )}
        </Panel>
      </div>

      <Panel
        title="Immutable Audit Events"
        action={
          <div className="flex flex-wrap gap-2">
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setLogPage(0);
              }}
              placeholder="Search action or actor..."
              aria-label="Search audit events"
              className={`${inputClass} w-44 py-1.5 text-xs`}
            />
            <select
              value={severity}
              onChange={(e) => {
                setSeverity(e.target.value);
                setLogPage(0);
              }}
              aria-label="Filter audit events by severity"
              className={`${inputClass} w-36 py-1.5 text-xs`}
            >
              <option value="">All Severities</option>
              <option value="info">Info</option>
              <option value="warning">Warning</option>
              <option value="security">Security</option>
            </select>
          </div>
        }
      >
        {loading ? (
          <LoadingRows rows={6} />
        ) : logs.length === 0 ? (
          <EmptyState title="No audit events match" description="Adjust search or severity filters." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-link-border-subtle text-link-text-muted">
                  <th className="py-2 pr-3 font-medium">Timestamp</th>
                  <th className="py-2 pr-3 font-medium">Actor</th>
                  <th className="py-2 pr-3 font-medium">Action</th>
                  <th className="py-2 pr-3 font-medium">Entity</th>
                  <th className="py-2 pr-3 font-medium">Severity</th>
                  <th className="py-2 pr-3 font-medium">IP</th>
                  <th className="py-2 font-medium">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-link-border-subtle">
                {logs.map((l) => (
                  <tr key={l.id} className="hover:bg-link-surface-hover">
                    <td className="py-2.5 pr-3 whitespace-nowrap tabular-nums text-link-text-muted">
                      {formatDateTime(l.created_at)}
                    </td>
                    <td className="py-2.5 pr-3 font-medium text-link-text-strong">{l.actor_email}</td>
                    <td className="py-2.5 pr-3 font-mono text-link-deep">{l.action}</td>
                    <td className="py-2.5 pr-3 font-mono text-link-text">
                      {l.entity_type}#{l.entity_id || '—'}
                    </td>
                    <td className="py-2.5 pr-3">
                      <StatusIndicator status={l.severity === 'security' ? 'critical' : l.severity === 'warning' ? 'pending' : 'active'} />
                    </td>
                    <td className="py-2.5 pr-3 font-mono text-link-text-muted">{l.ip_address || '—'}</td>
                    <td className="py-2.5 font-mono text-[11px] text-link-text-muted max-w-xs truncate">
                      {l.details_json}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <PaginationBar
          page={logPage}
          pageSize={LOG_PAGE_SIZE}
          total={logsTotal}
          itemLabel="audit events"
          onPageChange={setLogPage}
        />
      </Panel>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Screen 30: Integration Settings & Boundaries                               */
/* -------------------------------------------------------------------------- */

export function IntegrationSettingsPage() {
  const [integrations, setIntegrations] = useState<
    Array<{ id: number; code: string; name: string; category: string; endpoint_url: string; status: string; last_checked_at: string | null; last_error: string }>
  >([]);
  const [messagingProviders, setMessagingProviders] = useState<{
    sms: { configured: boolean; provider: string; providerLabel: string; senderId: string; summary: string };
    email: { configured: boolean; provider: string; providerLabel: string; fromAddress: string; summary: string };
  } | null>(null);
  const [logs, setLogs] = useState<Array<{ id: number; integration_name: string; event_type: string; status: string; message: string; created_at: string }>>([]);
  const [ddl, setDdl] = useState('');
  const [editing, setEditing] = useState<{ id: number; name: string; endpointUrl: string } | null>(null);
  const [testSendOpen, setTestSendOpen] = useState<'sms' | 'email' | null>(null);
  const [testRecipient, setTestRecipient] = useState('');
  const [testMessage, setTestMessage] = useState('');
  const [testSending, setTestSending] = useState(false);
  const [testResult, setTestResult] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiGet<{
        integrations: typeof integrations;
        logs: typeof logs;
        messagingProviders?: NonNullable<typeof messagingProviders>;
        sqlServerDdlReference: string;
      }>('/api/admin/integrations', { fresh: true });
      setIntegrations(res.integrations);
      setLogs(res.logs);
      if (res.messagingProviders) setMessagingProviders(res.messagingProviders);
      setDdl(res.sqlServerDdlReference);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load integration settings.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleSaveEndpoint = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editing) return;
    setError('');
    try {
      await apiPatch(`/api/admin/integrations/${editing.id}`, { endpointUrl: editing.endpointUrl });
      setEditing(null);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update integration endpoint.');
    }
  };

  const handleTest = async (id: number) => {
    setError('');
    setTestResult(null);
    try {
      const res = await apiPost<{ operational: boolean; status: string; message: string }>(
        `/api/admin/integrations/${id}/test`
      );
      setTestResult({ tone: res.operational ? 'ok' : 'warn', text: res.message });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Integration check failed.');
    }
  };

  const handleLiveTestSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!testSendOpen || !testRecipient.trim()) return;
    setTestSending(true);
    setError('');
    setTestResult(null);
    try {
      const res = await apiPost<{
        ok: boolean;
        status: string;
        provider: string;
        providerMessageId?: string;
        error?: string;
      }>('/api/admin/integrations/messaging/test-send', {
        channel: testSendOpen,
        recipient: testRecipient.trim(),
        message: testMessage.trim() || undefined,
      });
      setTestResult({
        tone: res.ok ? 'ok' : 'warn',
        text: res.ok
          ? `Test ${testSendOpen.toUpperCase()} dispatched via ${res.provider}${res.providerMessageId ? ` (Ref: ${res.providerMessageId})` : ''}.`
          : `Test ${testSendOpen.toUpperCase()} (${res.provider}): ${res.error || res.status}`,
      });
      setTestSendOpen(null);
      setTestRecipient('');
      setTestMessage('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Test message dispatch failed.');
    } finally {
      setTestSending(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="External Integration Settings & Boundaries"
        subtitle="Explicit boundary management for cooperative SMS/Email gateways and external bridges. Credentials remain strictly server-side."
      />

      {error && <ErrorBanner message={error} onRetry={load} />}
      {testResult && (
        <div
          className={`px-4 py-2.5 rounded-md border text-sm ${
            testResult.tone === 'ok'
              ? 'bg-link-tint border-link-tint-border text-link-deep'
              : 'bg-link-warning-bg border-link-warning-border text-link-warning'
          }`}
        >
          {testResult.text}
        </div>
      )}

      {messagingProviders && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="bg-link-surface border border-link-border rounded-lg p-4 flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <MessageSquare className="w-4 h-4 text-link-deep" />
                  <h3 className="text-sm font-semibold text-link-text-strong">Philippine SMS Gateway</h3>
                </div>
                <StatusIndicator status={messagingProviders.sms.configured ? 'active' : 'unconfigured'} />
              </div>
              <p className="text-xs font-medium text-link-text mt-2">{messagingProviders.sms.providerLabel}</p>
              <p className="text-xs text-link-text-muted mt-1">{messagingProviders.sms.summary}</p>
              <p className="text-[11px] text-link-text-muted mt-1.5 font-mono">
                Sender ID: {messagingProviders.sms.senderId} · Supported: PhilSMS (default), M360, or SMS webhook
              </p>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setTestSendOpen('sms');
                  setTestRecipient('');
                  setTestMessage('');
                }}
                className={secondaryBtnClass}
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send Test SMS</span>
              </button>
            </div>
          </div>

          <div className="bg-link-surface border border-link-border rounded-lg p-4 flex flex-col justify-between gap-3">
            <div>
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Mail className="w-4 h-4 text-link-deep" />
                  <h3 className="text-sm font-semibold text-link-text-strong">Transactional Email Transport</h3>
                </div>
                <StatusIndicator status={messagingProviders.email.configured ? 'active' : 'unconfigured'} />
              </div>
              <p className="text-xs font-medium text-link-text mt-2">{messagingProviders.email.providerLabel}</p>
              <p className="text-xs text-link-text-muted mt-1">{messagingProviders.email.summary}</p>
              <p className="text-[11px] text-link-text-muted mt-1.5 font-mono">
                From: {messagingProviders.email.fromAddress} · Supported: Resend API, SMTP Relay
              </p>
            </div>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setTestSendOpen('email');
                  setTestRecipient('');
                  setTestMessage('');
                }}
                className={secondaryBtnClass}
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send Test Email</span>
              </button>
            </div>
          </div>
        </div>
      )}

      <Panel title="External Connector Registry">
        {loading ? (
          <LoadingRows rows={5} />
        ) : (
          <div className="divide-y divide-link-border-subtle">
            {integrations.map((integ) => (
              <div key={integ.id} className="py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="min-w-0">
                  <div className="flex items-center gap-2.5">
                    <span className="text-sm font-semibold text-link-text-strong">{integ.name}</span>
                    <StatusIndicator status={integ.status} />
                  </div>
                  <p className="text-xs text-link-text-muted mt-1">
                    Code: <span className="font-mono">{integ.code}</span> · Category: {integ.category}
                  </p>
                  <p className="text-xs text-link-text mt-1">
                    Endpoint: <span className="font-mono">{integ.endpoint_url || 'Server-configured provider'}</span>
                  </p>
                  {integ.last_error && (
                    <p className={`text-xs mt-1 ${integ.status === 'active' ? 'text-link-deep' : 'text-link-warning'}`}>
                      {integ.last_error}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setEditing({ id: integ.id, name: integ.name, endpointUrl: integ.endpoint_url || '' })}
                    className={secondaryBtnClass}
                  >
                    Configure URL
                  </button>
                  <button
                    type="button"
                    onClick={() => handleTest(integ.id)}
                    className={primaryBtnClass}
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>Check Connectivity</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Panel>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Panel title="Integration Check Log">
          {logs.length === 0 ? (
            <EmptyState title="No integration events yet" description="Connectivity checks and configuration edits appear here." />
          ) : (
            <div className="divide-y divide-link-border-subtle max-h-72 overflow-y-auto">
              {logs.map((l) => (
                <div key={l.id} className="py-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-link-text-strong">{l.integration_name}</span>
                    <span className="text-link-text-muted">{formatDateTime(l.created_at)}</span>
                  </div>
                  <p className="text-link-text mt-0.5">{l.event_type}: {l.message}</p>
                </div>
              ))}
            </div>
          )}
        </Panel>

        <Panel title="SQL Server (T-SQL) Migration Schema Reference" subtitle="Deployment parity DDL for institutional SQL Server environments">
          <pre className="p-3 rounded bg-link-canvas border border-link-border-strong text-[11px] font-mono text-link-text-strong overflow-auto max-h-72">
            {ddl}
          </pre>
        </Panel>
      </div>

      <Modal open={Boolean(editing)} onClose={() => setEditing(null)} title={`Configure ${editing?.name || 'Integration'}`}>
        <form onSubmit={handleSaveEndpoint} className="space-y-4">
          <div>
            <label className={labelClass}>Endpoint URL (HTTP/HTTPS)</label>
            <input
              type="url"
              value={editing?.endpointUrl || ''}
              onChange={(e) => setEditing((prev) => (prev ? { ...prev, endpointUrl: e.target.value } : null))}
              className={inputClass}
              placeholder="https://bridge.qpstempc.org/api"
            />
            <p className="text-[11px] text-link-text-muted mt-1">
              Secrets and credentials must be supplied via server environment variables—never stored in browser state. Loopback and private network URLs are blocked.
            </p>
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditing(null)} className={secondaryBtnClass}>Cancel</button>
            <button type="submit" className={primaryBtnClass}>Save Endpoint</button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(testSendOpen)}
        onClose={() => setTestSendOpen(null)}
        title={testSendOpen === 'sms' ? 'Send Live Test SMS' : 'Send Live Test Email'}
      >
        <form onSubmit={handleLiveTestSend} className="space-y-4">
          <div>
            <label className={labelClass}>
              {testSendOpen === 'sms' ? 'Philippine Mobile Number' : 'Recipient Email Address'}
            </label>
            <input
              type={testSendOpen === 'sms' ? 'tel' : 'email'}
              required
              value={testRecipient}
              onChange={(e) => setTestRecipient(e.target.value)}
              className={inputClass}
              placeholder={testSendOpen === 'sms' ? '09171234567 or +639171234567' : 'admin@qpstempc.org'}
            />
          </div>
          <div>
            <label className={labelClass}>Optional Test Message</label>
            <textarea
              rows={3}
              value={testMessage}
              onChange={(e) => setTestMessage(e.target.value)}
              className={inputClass}
              placeholder="Leave blank to use the default QPSTEMPC LINK connectivity verification message."
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setTestSendOpen(null)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" disabled={testSending} className={primaryBtnClass}>
              <Send className="w-3.5 h-3.5" />
              <span>{testSending ? 'Sending...' : 'Send Test'}</span>
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Screen 31: System Health & Backup Verification                             */
/* -------------------------------------------------------------------------- */

export function SystemHealthPage() {
  const feedback = useFeedback();
  const [health, setHealth] = useState<{
    status: string;
    uptimeSeconds: number;
    nodeVersion: string;
    database: {
      engine: string;
      integrityCheck: string;
      foreignKeyViolations: number;
      sizeBytes: number;
      sqlServerMigrationReady: boolean;
    };
    counts: Record<string, number>;
    automation?: {
      running: boolean;
      intervalMs: number;
      lastRunAt: string | null;
      totalRuns: number;
      lastError: string | null;
      lastSummary: {
        scheduledBroadcastsDispatched: number;
        recurringTasksSpawned: number;
        taskDeadlineAlertsSent: number;
        requestDeadlineAlertsSent: number;
        documentsAutoExpired: number;
        documentExpiryAlertsSent: number;
        automatedBackupCreated: boolean;
        oldBackupsPruned: number;
      } | null;
    };
  } | null>(null);
  const [backups, setBackups] = useState<
    Array<{ id: number; backup_filename: string; file_size: number; sha256_hash: string; status: string; verified_restore_at: string | null; verification_notes: string; created_by_name?: string; created_at: string }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [sweepBusy, setSweepBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [hRes, bRes] = await Promise.all([
        apiGet<NonNullable<typeof health>>('/api/admin/system-health'),
        apiGet<{ backups: typeof backups }>('/api/admin/backups'),
      ]);
      setHealth(hRes);
      setBackups(bRes.backups);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load system health diagnostics.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreateBackup = async () => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await apiPost('/api/admin/backups');
      setNotice('Consistent database snapshot created with SHA-256 verification digest.');
      feedback.notify('Consistent database snapshot created.', 'success');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Backup creation failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyRestore = async (id: number) => {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await apiPost<{ passed: boolean; notes: string }>(`/api/admin/backups/${id}/verify-restore`);
      setNotice(`Restore Verification ${res.passed ? 'PASSED' : 'FAILED'}: ${res.notes}`);
      feedback.notify(`Restore verification ${res.passed ? 'passed' : 'failed'}.`, res.passed ? 'success' : 'error');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Backup restore verification failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadBackup = async (id: number, fallbackFilename: string) => {
    setBusy(true);
    setError('');
    try {
      const { blob, filename } = await apiDownloadBlob(`/api/admin/backups/${id}/download`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename || fallbackFilename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      feedback.notify('Checksum-verified backup downloaded.', 'success');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Backup download failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleRunAutomationSweep = async () => {
    setSweepBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await apiPost<{
        summary: {
          scheduledBroadcastsDispatched: number;
          recurringTasksSpawned: number;
          taskDeadlineAlertsSent: number;
          requestDeadlineAlertsSent: number;
          documentsAutoExpired: number;
          documentExpiryAlertsSent: number;
          automatedBackupCreated: boolean;
          oldBackupsPruned: number;
        };
      }>('/api/admin/automation/run');
      const s = res.summary;
      const msg = `Automation sweep completed: ${s.scheduledBroadcastsDispatched} broadcast(s) sent, ${s.recurringTasksSpawned} recurring task(s) spawned, ${s.taskDeadlineAlertsSent + s.requestDeadlineAlertsSent + s.documentExpiryAlertsSent} alert(s) issued, ${s.documentsAutoExpired} document(s) expired.`;
      setNotice(msg);
      feedback.notify('Automation sweep completed.', 'success');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to execute background automation sweep.');
    } finally {
      setSweepBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <PageHeader
        title="System Health & Database Backups"
        subtitle="Live relational integrity diagnostics, table telemetry, and cryptographic backup snapshots with isolated temporary restoration verification."
        actions={
          <button type="button" disabled={busy} onClick={handleCreateBackup} className={primaryBtnClass}>
            <HardDrive className="w-4 h-4" />
            <span>{busy ? 'Working...' : 'Create Live Backup'}</span>
          </button>
        }
      />

      {error && <ErrorBanner message={error} onRetry={load} />}
      {notice && (
        <div className="px-4 py-2.5 rounded-md bg-link-tint border border-link-tint-border text-sm text-link-deep flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {loading || !health ? (
        <LoadingRows rows={5} />
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="bg-link-surface border border-link-border rounded-lg p-4">
              <p className="text-xs text-link-text-muted">System Status</p>
              <div className="mt-2"><StatusIndicator status={health.status} /></div>
              <p className="text-xs text-link-text-muted mt-2 font-mono">Node {health.nodeVersion}</p>
            </div>
            <div className="bg-link-surface border border-link-border rounded-lg p-4">
              <p className="text-xs text-link-text-muted">SQLite Integrity Check</p>
              <p className="text-lg font-semibold text-link-deep mt-1 font-mono uppercase">{health.database.integrityCheck}</p>
              <p className="text-xs text-link-text-muted mt-1">FK violations: {health.database.foreignKeyViolations}</p>
            </div>
            <div className="bg-link-surface border border-link-border rounded-lg p-4">
              <p className="text-xs text-link-text-muted">Database Size</p>
              <p className="text-lg font-semibold text-link-text-strong mt-1 font-mono tabular-nums">
                {(health.database.sizeBytes / 1024).toFixed(1)} KB
              </p>
              <p className="text-xs text-link-text-muted mt-1">{health.database.engine}</p>
            </div>
            <div className="bg-link-surface border border-link-border rounded-lg p-4">
              <p className="text-xs text-link-text-muted">Process Uptime</p>
              <p className="text-lg font-semibold text-link-text-strong mt-1 font-mono tabular-nums">
                {health.uptimeSeconds}s
              </p>
              <p className="text-xs text-link-text-muted mt-1">
                Verified backups: {health.counts.backupsVerified}
              </p>
            </div>
          </div>

          <Panel title="Relational Table Counts">
            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
              {Object.entries(health.counts).map(([key, val]) => (
                <div key={key} className="p-3 rounded bg-link-surface-alt border border-link-border-subtle">
                  <p className="text-[11px] text-link-text-muted capitalize">{key.replace(/([A-Z])/g, ' $1')}</p>
                  <p className="text-lg font-semibold text-link-text-strong font-mono tabular-nums mt-0.5">{val}</p>
                </div>
              ))}
            </div>
          </Panel>

          {health.automation && (
            <Panel
              title="Background Automation Engine"
              action={
                <button
                  type="button"
                  disabled={sweepBusy}
                  onClick={handleRunAutomationSweep}
                  className={secondaryBtnClass}
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${sweepBusy ? 'animate-spin' : ''}`} />
                  <span>{sweepBusy ? 'Running Sweep...' : 'Run Automation Sweep'}</span>
                </button>
              }
            >
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 text-xs">
                  <div className="p-3 rounded bg-link-surface-alt border border-link-border-subtle">
                    <p className="text-[11px] text-link-text-muted">Scheduler Worker</p>
                    <div className="mt-1">
                      <StatusIndicator status={health.automation.running ? 'active' : 'inactive'} />
                    </div>
                  </div>
                  <div className="p-3 rounded bg-link-surface-alt border border-link-border-subtle">
                    <p className="text-[11px] text-link-text-muted">Polling Cadence</p>
                    <p className="text-sm font-semibold text-link-text-strong font-mono tabular-nums mt-1">
                      Every {Math.round(health.automation.intervalMs / 1000)}s
                    </p>
                  </div>
                  <div className="p-3 rounded bg-link-surface-alt border border-link-border-subtle">
                    <p className="text-[11px] text-link-text-muted">Total Sweeps</p>
                    <p className="text-sm font-semibold text-link-text-strong font-mono tabular-nums mt-1">
                      {health.automation.totalRuns}
                    </p>
                  </div>
                  <div className="p-3 rounded bg-link-surface-alt border border-link-border-subtle">
                    <p className="text-[11px] text-link-text-muted">Last Completed Sweep</p>
                    <p className="text-xs font-medium text-link-text-strong font-mono mt-1">
                      {health.automation.lastRunAt ? formatDateTime(health.automation.lastRunAt) : 'Pending first cycle'}
                    </p>
                  </div>
                </div>

                {health.automation.lastError && (
                  <div className="px-3 py-2 rounded bg-[#FFF3F3] border border-[#F5C6CB] text-xs text-link-danger">
                    Last sweep error: {health.automation.lastError}
                  </div>
                )}

                {health.automation.lastSummary && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                    <div className="p-2.5 rounded border border-link-border-subtle">
                      <p className="text-[11px] text-link-text-muted">Broadcasts Dispatched</p>
                      <p className="text-base font-semibold font-mono tabular-nums text-link-text-strong">
                        {health.automation.lastSummary.scheduledBroadcastsDispatched}
                      </p>
                    </div>
                    <div className="p-2.5 rounded border border-link-border-subtle">
                      <p className="text-[11px] text-link-text-muted">Recurring Tasks Spawned</p>
                      <p className="text-base font-semibold font-mono tabular-nums text-link-text-strong">
                        {health.automation.lastSummary.recurringTasksSpawned}
                      </p>
                    </div>
                    <div className="p-2.5 rounded border border-link-border-subtle">
                      <p className="text-[11px] text-link-text-muted">SLA & Expiry Alerts</p>
                      <p className="text-base font-semibold font-mono tabular-nums text-link-text-strong">
                        {health.automation.lastSummary.taskDeadlineAlertsSent +
                          health.automation.lastSummary.requestDeadlineAlertsSent +
                          health.automation.lastSummary.documentExpiryAlertsSent}
                      </p>
                    </div>
                    <div className="p-2.5 rounded border border-link-border-subtle">
                      <p className="text-[11px] text-link-text-muted">Docs Auto-Expired / Auto-Backup</p>
                      <p className="text-base font-semibold font-mono tabular-nums text-link-text-strong">
                        {health.automation.lastSummary.documentsAutoExpired} /{' '}
                        {health.automation.lastSummary.automatedBackupCreated ? 'Created' : 'Up-to-date'}
                      </p>
                    </div>
                  </div>
                )}
                <p className="text-[11px] text-link-text-muted">
                  Automated workers process due scheduled broadcasts, recurring task generation, daily-deduplicated task/request SLA alerts, 14-day controlled document expiry reminders, and scheduled SQLite backup retention.
                </p>
              </div>
            </Panel>
          )}

          <Panel title="Backup Snapshots & Restore Verification">
            {backups.length === 0 ? (
              <EmptyState
                title="No backups recorded yet"
                description="Click Create Live Backup to capture a consistent WAL snapshot and verify restoration integrity."
              />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead>
                    <tr className="border-b border-link-border-subtle text-link-text-muted">
                      <th className="py-2 pr-3 font-medium">Backup File</th>
                      <th className="py-2 pr-3 font-medium">Size</th>
                      <th className="py-2 pr-3 font-medium">SHA-256 Digest</th>
                      <th className="py-2 pr-3 font-medium">Status</th>
                      <th className="py-2 pr-3 font-medium">Verification Result</th>
                      <th className="py-2 font-medium text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-link-border-subtle">
                    {backups.map((b) => (
                      <tr key={b.id} className="hover:bg-link-surface-hover">
                        <td className="py-2.5 pr-3 font-mono text-link-text-strong">
                          <div>{b.backup_filename}</div>
                          <div className="text-[11px] text-link-text-muted">{formatDateTime(b.created_at)}</div>
                        </td>
                        <td className="py-2.5 pr-3 font-mono tabular-nums">
                          {(b.file_size / 1024).toFixed(1)} KB
                        </td>
                        <td className="py-2.5 pr-3 font-mono text-[11px] text-link-text-muted max-w-[160px] truncate">
                          {b.sha256_hash}
                        </td>
                        <td className="py-2.5 pr-3">
                          <StatusIndicator status={b.status} />
                        </td>
                        <td className="py-2.5 pr-3 text-link-text">
                          {b.verification_notes || 'Not yet restore-tested'}
                        </td>
                        <td className="py-2.5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-3">
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleVerifyRestore(b.id)}
                              className="inline-flex items-center gap-1 font-medium text-link-deep hover:underline"
                            >
                              <Activity className="w-3.5 h-3.5" />
                              <span>Verify Restore</span>
                            </button>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleDownloadBackup(b.id, b.backup_filename)}
                              className="inline-flex items-center gap-1 font-medium text-link-text-strong hover:underline"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>Download</span>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>
        </>
      )}
    </div>
  );
}
