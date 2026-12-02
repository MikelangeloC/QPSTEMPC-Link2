import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, ArrowUpRight, Plus, Search, UserPlus } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { ApiError, apiGet, apiPatch, apiPost } from '../lib/api.ts';
import type { Department, EmployeeSummary } from '../types/domain.ts';
import {
  EmptyState,
  ErrorBanner,
  formatDate,
  inputClass,
  labelClass,
  LoadingRows,
  MetricLedger,
  Modal,
  primaryBtnClass,
  secondaryBtnClass,
  SplitWorkspace,
  StatusDot,
} from '../components/ui/Primitives.tsx';
import { StaffPicker } from '../components/ui/AsyncEntityPicker.tsx';

export function DepartmentDirectoryPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { hasPermission } = useAuth();
  const [departments, setDepartments] = useState<Department[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [responsibilities, setResponsibilities] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiGet<{ departments: Department[] }>('/api/org/departments');
      setDepartments(res.departments);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load departments.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiPost('/api/org/departments', { code, name, description, responsibilities });
      setCreateOpen(false);
      setCode('');
      setName('');
      setDescription('');
      setResponsibilities('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create department.');
    }
  };

  const totalStaff = departments.reduce((acc, d) => acc + Number(d.member_count || 0), 0);
  const totalOpenTasks = departments.reduce((acc, d) => acc + Number(d.open_task_count || 0), 0);
  const totalIncomingReqs = departments.reduce((acc, d) => acc + Number(d.incoming_request_count || 0), 0);

  const visibleDepartments = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return departments;
    return departments.filter(
      (d) =>
        d.code.toLowerCase().includes(q) ||
        d.name.toLowerCase().includes(q) ||
        (d.head_name || '').toLowerCase().includes(q) ||
        (d.description || '').toLowerCase().includes(q)
    );
  }, [departments, search]);

  return (
    <div className="space-y-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-3 border-b border-link-border">
        <div className="min-w-0">
          <h1 className="link-page-title">Department Workspaces Directory</h1>
          <p className="link-meta mt-1">
            Institutional index of all QPSTEMPC operating units with unit heads, staffing, open task queues, and incoming requests.
          </p>
        </div>
        {hasPermission('org.manage') && (
          <div className="flex items-center gap-2 shrink-0">
            <button type="button" onClick={() => setCreateOpen(true)} className={primaryBtnClass}>
              <Plus className="w-3.5 h-3.5" />
              <span>Add Department</span>
            </button>
          </div>
        )}
      </header>

      {error && <ErrorBanner message={error} onRetry={load} />}

      {loading ? (
        <LoadingRows rows={6} />
      ) : (
        <>
          <MetricLedger
            ariaLabel="Cooperative organizational totals"
            items={[
              {
                id: 'units',
                label: 'Active Cooperative Units',
                value: departments.length,
                tone: 'accent',
                hint: 'Operating workspaces',
              },
              {
                id: 'staff',
                label: 'Assigned Personnel',
                value: totalStaff,
                hint: 'Across all units',
              },
              {
                id: 'tasks',
                label: 'Open Unit Tasks',
                value: totalOpenTasks,
                hint: 'Active operational load',
              },
              {
                id: 'requests',
                label: 'Active Unit Requests',
                value: totalIncomingReqs,
                tone: totalIncomingReqs > 0 ? 'warning' : 'default',
                hint: 'Interdepartmental queue',
              },
            ]}
          />

          <section className="bg-link-surface border border-link-border rounded-md overflow-hidden">
            <div className="px-4 py-2.5 border-b border-link-border bg-link-surface-alt flex flex-wrap items-center justify-between gap-2.5">
              <div className="relative flex-1 min-w-[200px] max-w-sm">
                <Search className="w-3.5 h-3.5 text-link-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter by code, department, or head..."
                  aria-label="Filter departments"
                  className={`${inputClass} pl-8 py-1.5`}
                />
              </div>
              <span className="font-mono text-[12px] text-link-text-muted tabular-nums">
                {visibleDepartments.length} of {departments.length} units
              </span>
            </div>

            {visibleDepartments.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No matching departments"
                  description="Clear the search filter to view all cooperative operating units."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-link-border bg-link-canvas text-[12px] font-medium text-link-text-muted">
                      <th className="py-2 pl-4 pr-3 font-medium">Code</th>
                      <th className="py-2 px-3 font-medium">Department &amp; Mandate</th>
                      <th className="py-2 px-3 font-medium">Department Head</th>
                      <th className="py-2 px-3 font-medium text-right">Staff</th>
                      <th className="py-2 px-3 font-medium text-right">Open Tasks</th>
                      <th className="py-2 px-3 font-medium text-right">Requests</th>
                      <th className="py-2 px-3 font-medium">Status</th>
                      <th className="py-2 pl-3 pr-4 font-medium text-right">Workspace</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-link-border-subtle text-[13px]">
                    {visibleDepartments.map((d) => (
                      <tr
                        key={d.id}
                        onClick={() => onNavigate(`/departments/${d.id}`)}
                        className="hover:bg-link-surface-hover cursor-pointer transition-colors"
                      >
                        <td className="py-2.5 pl-4 pr-3 font-mono text-[12px] font-semibold text-link-deep whitespace-nowrap">
                          {d.code}
                        </td>
                        <td className="py-2.5 px-3 min-w-[240px]">
                          <p className="font-medium text-link-text-strong leading-snug">{d.name}</p>
                          {d.description && (
                            <p className="text-[12px] text-link-text-muted line-clamp-1 mt-0.5 max-w-xl">
                              {d.description}
                            </p>
                          )}
                        </td>
                        <td className="py-2.5 px-3 text-[13px] text-link-text whitespace-nowrap">
                          {d.head_name || <span className="text-link-text-muted">Unassigned</span>}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-[12px] text-link-text-strong tabular-nums">
                          {d.member_count ?? 0}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-[12px] text-link-text-strong tabular-nums">
                          {d.open_task_count ?? 0}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono text-[12px] text-link-deep tabular-nums">
                          {d.incoming_request_count ?? 0}
                        </td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <StatusDot status={d.status} />
                        </td>
                        <td className="py-2.5 pl-3 pr-4 text-right whitespace-nowrap">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onNavigate(`/departments/${d.id}`);
                            }}
                            className="inline-flex items-center gap-1 text-[12px] font-medium text-link-deep hover:underline"
                          >
                            <span>Open</span>
                            <ArrowUpRight className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Department">
        <form onSubmit={handleCreate} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className={labelClass}>Code</label>
              <input type="text" required maxLength={12} value={code} onChange={(e) => setCode(e.target.value)} className={inputClass} placeholder="e.g., AUD" />
            </div>
            <div className="sm:col-span-2">
              <label className={labelClass}>Department Name</label>
              <input type="text" required value={name} onChange={(e) => setName(e.target.value)} className={inputClass} />
            </div>
          </div>
          <div>
            <label className={labelClass}>Description</label>
            <textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Key Responsibilities</label>
            <textarea rows={3} value={responsibilities} onChange={(e) => setResponsibilities(e.target.value)} className={inputClass} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className={secondaryBtnClass}>Cancel</button>
            <button type="submit" className={primaryBtnClass}>Create Department</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function EmployeeDirectoryPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [employees, setEmployees] = useState<EmployeeSummary[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [search, setSearch] = useState('');
  const [deptFilter, setDeptFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('q', search.trim());
      if (deptFilter) qs.set('departmentId', deptFilter);
      if (statusFilter) qs.set('status', statusFilter);
      const [empRes, deptRes] = await Promise.all([
        apiGet<{ employees: EmployeeSummary[] }>(`/api/org/employees?${qs.toString()}`),
        apiGet<{ departments: Department[] }>('/api/org/departments'),
      ]);
      setEmployees(empRes.employees);
      setDepartments(deptRes.departments);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load directory.');
    } finally {
      setLoading(false);
    }
  }, [search, deptFilter, statusFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const activeCount = employees.filter((e) => e.status === 'active').length;
  const pendingOrRestricted = employees.filter((e) => e.status !== 'active').length;
  const representedDepts = new Set(employees.map((e) => e.primary_department_id).filter(Boolean)).size;

  return (
    <div className="space-y-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-3 border-b border-link-border">
        <div className="min-w-0">
          <h1 className="link-page-title">Employee Directory</h1>
          <p className="link-meta mt-1">
            Organizational personnel ledger, department assignments, roles, and reporting lines.
          </p>
        </div>
      </header>

      <MetricLedger
        ariaLabel="Personnel summary"
        items={[
          { id: 'visible', label: 'Visible Personnel', value: employees.length, hint: 'Matching active filters' },
          { id: 'active', label: 'Active Accounts', value: activeCount, tone: 'accent', hint: 'Enabled for operations' },
          { id: 'depts', label: 'Units Represented', value: representedDepts, hint: `of ${departments.length} departments` },
          {
            id: 'other',
            label: 'Pending / Inactive',
            value: pendingOrRestricted,
            tone: pendingOrRestricted > 0 ? 'warning' : 'default',
            hint: 'Pending, suspended, deactivated',
          },
        ]}
      />

      <section className="bg-link-surface border border-link-border rounded-md overflow-hidden">
        <div className="px-4 py-2.5 border-b border-link-border bg-link-surface-alt flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-link-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email, employee code..."
              aria-label="Search employees"
              className={`${inputClass} pl-8 py-1.5`}
            />
          </div>
          <div className="w-full sm:w-56 shrink-0">
            <select
              value={deptFilter}
              onChange={(e) => setDeptFilter(e.target.value)}
              aria-label="Filter by department"
              className={`${inputClass} py-1.5`}
            >
              <option value="">All Departments</option>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </div>
          <div className="w-full sm:w-44 shrink-0">
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              aria-label="Filter by account status"
              className={`${inputClass} py-1.5`}
            >
              <option value="">All Statuses</option>
              <option value="active">Active</option>
              <option value="pending">Pending</option>
              <option value="suspended">Suspended</option>
              <option value="deactivated">Deactivated</option>
            </select>
          </div>
        </div>

        {error && (
          <div className="p-4">
            <ErrorBanner message={error} onRetry={load} />
          </div>
        )}
        {loading ? (
          <div className="p-4">
            <LoadingRows rows={5} />
          </div>
        ) : employees.length === 0 ? (
          <div className="p-6">
            <EmptyState title="No employees found" description="Adjust your search or department filters." />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-link-border bg-link-canvas text-[12px] font-medium text-link-text-muted">
                  <th className="py-2 pl-4 pr-3 font-medium">Code</th>
                  <th className="py-2 px-3 font-medium">Employee</th>
                  <th className="py-2 px-3 font-medium">Department</th>
                  <th className="py-2 px-3 font-medium">Position &amp; Role</th>
                  <th className="py-2 px-3 font-medium">Supervisor</th>
                  <th className="py-2 pl-3 pr-4 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-link-border-subtle text-[13px]">
                {employees.map((e) => (
                  <tr
                    key={e.id}
                    onClick={() => onNavigate(`/employees/${e.id}`)}
                    className="hover:bg-link-surface-hover cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 pl-4 pr-3 font-mono text-[12px] text-link-text-muted whitespace-nowrap">
                      {e.employee_code}
                    </td>
                    <td className="py-2.5 px-3">
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.stopPropagation();
                          onNavigate(`/employees/${e.id}`);
                        }}
                        className="font-medium text-link-text-strong hover:text-link-deep hover:underline text-left block leading-snug"
                      >
                        {e.full_name}
                      </button>
                      <span className="text-[12px] text-link-text-muted">{e.email}</span>
                    </td>
                    <td className="py-2.5 px-3 text-link-text whitespace-nowrap">
                      {e.department_name || 'Unassigned'}
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="text-link-text-strong">{e.position_title || '—'}</div>
                      <div className="text-[12px] text-link-text-muted">{e.role_name}</div>
                    </td>
                    <td className="py-2.5 px-3 text-link-text whitespace-nowrap">
                      {e.supervisor_name || '—'}
                    </td>
                    <td className="py-2.5 pl-3 pr-4 whitespace-nowrap">
                      <StatusDot status={e.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export function EmployeeProfilePage({
  employeeId,
  onNavigate,
}: {
  employeeId: number;
  onNavigate: (path: string) => void;
}) {
  const { hasPermission } = useAuth();
  const [data, setData] = useState<{
    employee: EmployeeSummary;
    assignments: Array<{
      id: number;
      department_name: string;
      position_title?: string;
      assignment_type: string;
      start_date: string;
      end_date?: string;
      is_active: number;
      notes: string;
    }>;
    directReports: Array<{ id: number; employee_code: string; full_name: string; email: string; status: string }>;
  } | null>(null);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [positions, setPositions] = useState<Array<{ id: number; title: string; department_id: number }>>([]);
  const [assignOpen, setAssignOpen] = useState(false);
  const [deptId, setDeptId] = useState('');
  const [posId, setPosId] = useState('');
  const [supId, setSupId] = useState('');
  const [assignType, setAssignType] = useState<'primary' | 'secondary' | 'acting'>('primary');
  const [notes, setNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [empData, deptRes, posRes] = await Promise.all([
        apiGet<NonNullable<typeof data>>(`/api/org/employees/${employeeId}`),
        apiGet<{ departments: Department[] }>('/api/org/departments'),
        apiGet<{ positions: Array<{ id: number; title: string; department_id: number }> }>('/api/org/positions'),
      ]);
      setData(empData);
      setDepartments(deptRes.departments);
      setPositions(posRes.positions);
      setDeptId(String(empData.employee.primary_department_id || deptRes.departments[0]?.id || ''));
      setSupId(empData.employee.supervisor_id ? String(empData.employee.supervisor_id) : '');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load employee profile.');
    } finally {
      setLoading(false);
    }
  }, [employeeId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleAssign = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiPost(`/api/org/employees/${employeeId}/assignments`, {
        departmentId: Number(deptId),
        positionId: posId ? Number(posId) : null,
        supervisorId: supId ? Number(supId) : null,
        assignmentType: assignType,
        startDate: new Date().toISOString().slice(0, 10),
        notes,
      });
      setAssignOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update assignment.');
    }
  };

  if (loading) return <LoadingRows rows={5} />;
  if (error && !data) return <ErrorBanner message={error} onRetry={load} />;
  if (!data) return null;

  const emp = data.employee;

  return (
    <div className="space-y-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-3 border-b border-link-border">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-link-text-muted mb-1">
            <button
              type="button"
              onClick={() => onNavigate('/employees')}
              className="inline-flex items-center gap-1 hover:text-link-text-strong transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Employees</span>
            </button>
            <span aria-hidden="true">/</span>
            <span className="font-mono font-semibold text-link-deep">{emp.employee_code}</span>
          </div>
          <h1 className="link-page-title">{emp.full_name}</h1>
          <p className="link-meta mt-0.5">
            {emp.position_title || emp.role_name} · {emp.department_name || 'No Primary Department'}
          </p>
        </div>
        {hasPermission('org.manage') && (
          <div className="flex items-center gap-2 shrink-0">
            <button type="button" onClick={() => setAssignOpen(true)} className={primaryBtnClass}>
              <UserPlus className="w-3.5 h-3.5" />
              <span>Assign Department / Supervisor</span>
            </button>
          </div>
        )}
      </header>

      {error && <ErrorBanner message={error} />}

      <SplitWorkspace
        ratio="65-35"
        primary={
          <div className="divide-y divide-link-border">
            <section className="p-5">
              <div className="flex items-center justify-between mb-3">
                <h2 className="link-section-title">Assignment History</h2>
                <span className="font-mono text-[12px] text-link-text-muted tabular-nums">
                  {data.assignments.length} record{data.assignments.length === 1 ? '' : 's'}
                </span>
              </div>
              {data.assignments.length === 0 ? (
                <EmptyState title="No recorded assignments" description="Department assignments will appear here." />
              ) : (
                <div className="divide-y divide-link-border-subtle">
                  {data.assignments.map((a) => (
                    <div key={a.id} className="py-3 flex items-center justify-between gap-4 text-[13px]">
                      <div>
                        <p className="font-medium text-link-text-strong">
                          {a.department_name}
                          {a.position_title ? ` · ${a.position_title}` : ''}
                        </p>
                        <p className="text-[12px] text-link-text-muted mt-0.5">
                          <span className="capitalize">{a.assignment_type}</span> · Start{' '}
                          <span className="font-mono tabular-nums">{formatDate(a.start_date)}</span>
                          {a.end_date ? ` · End ${formatDate(a.end_date)}` : ''}
                          {a.notes ? ` · ${a.notes}` : ''}
                        </p>
                      </div>
                      <StatusDot status={a.is_active ? 'active' : 'closed'} />
                    </div>
                  ))}
                </div>
              )}
            </section>

            {data.directReports.length > 0 && (
              <section className="p-5">
                <div className="flex items-center justify-between mb-3">
                  <h2 className="link-section-title">Direct Reports</h2>
                  <span className="font-mono text-[12px] text-link-text-muted tabular-nums">
                    {data.directReports.length}
                  </span>
                </div>
                <div className="divide-y divide-link-border-subtle border border-link-border rounded-md">
                  {data.directReports.map((dr) => (
                    <button
                      key={dr.id}
                      type="button"
                      onClick={() => onNavigate(`/employees/${dr.id}`)}
                      className="w-full text-left px-3.5 py-2.5 hover:bg-link-surface-hover flex items-center justify-between gap-3 text-[13px] transition-colors"
                    >
                      <span className="font-medium text-link-text-strong">{dr.full_name}</span>
                      <span className="font-mono text-[12px] text-link-text-muted">{dr.employee_code}</span>
                    </button>
                  ))}
                </div>
              </section>
            )}
          </div>
        }
        secondary={
          <div className="p-5 space-y-4">
            <h2 className="link-section-title">Employee Record</h2>
            <dl className="space-y-2.5 text-[12px]">
              <div className="flex items-center justify-between gap-2">
                <dt className="text-link-text-muted">Status</dt>
                <dd><StatusDot status={emp.status} /></dd>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-link-text-muted">Email</dt>
                <dd className="text-link-text-strong font-medium text-right break-all">{emp.email}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-link-text-muted">Primary Unit</dt>
                <dd className="text-link-text-strong text-right">{emp.department_name || 'Unassigned'}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-link-text-muted">Role</dt>
                <dd className="text-link-text-strong text-right">{emp.role_name}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-link-text-muted">Reporting To</dt>
                <dd className="text-link-text-strong text-right">{emp.supervisor_name || 'Not configured'}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-link-text-muted">Office</dt>
                <dd className="text-link-text-strong text-right">{emp.office_location}</dd>
              </div>
              <div className="flex items-baseline justify-between gap-2">
                <dt className="text-link-text-muted">Phone</dt>
                <dd className="text-link-text-strong font-mono tabular-nums text-right">{emp.phone || '—'}</dd>
              </div>
            </dl>
          </div>
        }
      />

      <Modal open={assignOpen} onClose={() => setAssignOpen(false)} title="Assign Department & Reporting Line">
        <form onSubmit={handleAssign} className="space-y-4">
          <div>
            <label className={labelClass}>Assignment Type</label>
            <select value={assignType} onChange={(e) => setAssignType(e.target.value as 'primary' | 'secondary' | 'acting')} className={inputClass}>
              <option value="primary">Primary Assignment</option>
              <option value="secondary">Secondary Assignment</option>
              <option value="acting">Acting / OIC</option>
            </select>
          </div>
          <div>
            <label className={labelClass}>Department</label>
            <select value={deptId} onChange={(e) => setDeptId(e.target.value)} className={inputClass}>
              {departments.map((d) => (
                <option key={d.id} value={d.id}>{d.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>Position</label>
            <select value={posId} onChange={(e) => setPosId(e.target.value)} className={inputClass}>
              <option value="">Select position...</option>
              {positions
                .filter((p) => !deptId || p.department_id === Number(deptId))
                .map((p) => (
                  <option key={p.id} value={p.id}>{p.title}</option>
                ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>Supervisor (Validated Reporting Line)</label>
            <StaffPicker
              value={supId}
              excludeUserId={employeeId}
              selectedLabel={
                emp.supervisor_id && String(emp.supervisor_id) === supId
                  ? emp.supervisor_name || ''
                  : ''
              }
              onChange={(staff) => setSupId(staff ? String(staff.id) : '')}
              placeholder="Search supervisor by name or code..."
              emptyOptionLabel="None / Unassigned"
            />
          </div>
          <div>
            <label className={labelClass}>Assignment Notes</label>
            <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} className={inputClass} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAssignOpen(false)} className={secondaryBtnClass}>Cancel</button>
            <button type="submit" className={primaryBtnClass}>Save Assignment</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function OrganizationChartPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { hasPermission } = useAuth();
  const [departments, setDepartments] = useState<
    Array<{ id: number; code: string; name: string; head_user_id: number | null; head_name?: string; head_position?: string }>
  >([]);
  const [members, setMembers] = useState<
    Array<{ id: number; employee_code: string; full_name: string; primary_department_id: number | null; supervisor_id: number | null; position_title?: string; role_name: string }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [assignHeadDept, setAssignHeadDept] = useState<{
    id: number;
    name: string;
    head_user_id?: number | null;
    head_name?: string;
  } | null>(null);
  const [selectedHeadId, setSelectedHeadId] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await apiGet<{ departments: typeof departments; members: typeof members }>('/api/org/chart');
      setDepartments(res.departments);
      setMembers(res.members);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleAssignHead = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assignHeadDept) return;
    await apiPatch(`/api/org/departments/${assignHeadDept.id}`, {
      headUserId: selectedHeadId ? Number(selectedHeadId) : null,
    });
    setAssignHeadDept(null);
    await load();
  };

  const assignedHeadsCount = departments.filter((d) => Boolean(d.head_user_id)).length;

  return (
    <div className="space-y-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-3 border-b border-link-border">
        <div className="min-w-0">
          <h1 className="link-page-title">Organization Chart</h1>
          <p className="link-meta mt-1">
            Validated QPSTEMPC departmental hierarchy, appointed unit heads, and assigned personnel rosters.
          </p>
        </div>
      </header>

      {loading ? (
        <LoadingRows rows={6} />
      ) : (
        <>
          <MetricLedger
            ariaLabel="Organization structure summary"
            items={[
              { id: 'depts', label: 'Operational Departments', value: departments.length, tone: 'accent', hint: 'Institutional baseline' },
              { id: 'personnel', label: 'Active Personnel', value: members.length, hint: 'Assigned roster' },
              { id: 'heads', label: 'Unit Heads Appointed', value: `${assignedHeadsCount} / ${departments.length}`, hint: 'Departmental oversight' },
            ]}
          />

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {departments.map((d) => {
              const deptMembers = members.filter((m) => m.primary_department_id === d.id);
              return (
                <section key={d.id} className="bg-link-surface border border-link-border rounded-md overflow-hidden flex flex-col">
                  <div className="px-4 py-3 border-b border-link-border bg-link-surface-alt flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="font-mono text-[11px] font-semibold text-link-deep">{d.code}</span>
                        <span className="font-mono text-[11px] text-link-text-muted tabular-nums">
                          {deptMembers.length} staff
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => onNavigate(`/departments/${d.id}`)}
                        className="text-[14px] font-semibold text-link-text-strong hover:text-link-deep text-left leading-snug mt-0.5 block"
                      >
                        {d.name}
                      </button>
                      <p className="text-[12px] text-link-text-muted mt-0.5">
                        Head: <span className="text-link-text-strong font-medium">{d.head_name || 'Unassigned'}</span>
                      </p>
                    </div>
                    {hasPermission('org.manage') && (
                      <button
                        type="button"
                        onClick={() => {
                          setAssignHeadDept({
                            id: d.id,
                            name: d.name,
                            head_user_id: d.head_user_id,
                            head_name: d.head_name,
                          });
                          setSelectedHeadId(d.head_user_id ? String(d.head_user_id) : '');
                        }}
                        className="text-[12px] font-medium text-link-deep hover:underline shrink-0"
                      >
                        Set Head
                      </button>
                    )}
                  </div>
                  <div className="divide-y divide-link-border-subtle flex-1">
                    {deptMembers.length === 0 ? (
                      <p className="px-4 py-3 text-[12px] text-link-text-muted">No personnel assigned to this unit yet.</p>
                    ) : (
                      deptMembers.map((m) => (
                        <button
                          key={m.id}
                          type="button"
                          onClick={() => onNavigate(`/employees/${m.id}`)}
                          className="w-full flex items-center justify-between text-left px-4 py-2 hover:bg-link-surface-hover text-[12px] transition-colors"
                        >
                          <span className="font-medium text-link-text-strong truncate">{m.full_name}</span>
                          <span className="text-link-text-muted truncate ml-2">{m.position_title || m.role_name}</span>
                        </button>
                      ))
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        </>
      )}

      <Modal
        open={Boolean(assignHeadDept)}
        onClose={() => setAssignHeadDept(null)}
        title={`Assign Department Head — ${assignHeadDept?.name || ''}`}
      >
        <form onSubmit={handleAssignHead} className="space-y-4">
          <div>
            <label className={labelClass}>Department Head</label>
            <StaffPicker
              value={selectedHeadId}
              selectedLabel={
                assignHeadDept?.head_user_id && String(assignHeadDept.head_user_id) === selectedHeadId
                  ? assignHeadDept.head_name ||
                    members.find((m) => m.id === assignHeadDept.head_user_id)?.full_name ||
                    ''
                  : ''
              }
              onChange={(staff) => setSelectedHeadId(staff ? String(staff.id) : '')}
              placeholder="Search personnel by name or code..."
              emptyOptionLabel="Unassigned"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setAssignHeadDept(null)} className={secondaryBtnClass}>Cancel</button>
            <button type="submit" className={primaryBtnClass}>Save Head</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
