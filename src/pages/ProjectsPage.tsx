import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Plus, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { ApiError, apiGet, apiPatch, apiPost } from '../lib/api.ts';
import type { Department } from '../types/domain.ts';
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

interface ProjectSummary {
  id: number;
  project_code: string;
  title: string;
  status: string;
  manager_name: string;
  department_name: string;
  start_date: string | null;
  target_end_date: string | null;
  total_milestones: number;
  completed_milestones: number;
  open_risks_count: number;
}

export function ProjectsManagementPage({
  projectId,
  onNavigate,
}: {
  projectId?: number;
  onNavigate: (path: string) => void;
}) {
  const { hasPermission } = useAuth();
  const [projects, setProjects] = useState<ProjectSummary[]>([]);
  const [departments, setDepartments] = useState<Department[]>([]);
  const [detail, setDetail] = useState<{
    project: ProjectSummary & {
      charter_summary: string;
      objectives: string;
      deliverables: string;
      budget_reference: string;
      evaluation_notes: string;
      closure_notes: string;
    };
    members: Array<{ id: number; full_name: string; role_label: string }>;
    milestones: Array<{ id: number; title: string; description: string; due_date: string | null; status: string }>;
    risksAndIssues: Array<{
      id: number;
      entry_type: string;
      title: string;
      severity: string;
      mitigation_plan: string;
      status: string;
    }>;
  } | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [deptId, setDeptId] = useState('');
  const [charter, setCharter] = useState('');
  const [objectives, setObjectives] = useState('');
  const [deliverables, setDeliverables] = useState('');
  const [budgetRef, setBudgetRef] = useState('');

  const [msTitle, setMsTitle] = useState('');
  const [msDue, setMsDue] = useState('');
  const [riType, setRiType] = useState<'risk' | 'issue'>('risk');
  const [riTitle, setRiTitle] = useState('');
  const [riSeverity, setRiSeverity] = useState<'low' | 'medium' | 'high' | 'critical'>('medium');
  const [riMitigation, setRiMitigation] = useState('');
  const [evalNotes, setEvalNotes] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      if (projectId) {
        const res = await apiGet<NonNullable<typeof detail>>(`/api/projects/${projectId}`);
        setDetail(res);
        setEvalNotes(res.project.evaluation_notes || '');
      } else {
        const [pRes, dRes] = await Promise.all([
          apiGet<{ projects: ProjectSummary[] }>('/api/projects'),
          apiGet<{ departments: Department[] }>('/api/org/departments'),
        ]);
        setProjects(pRes.projects);
        setDepartments(dRes.departments);
        setDeptId((prev) => prev || String(dRes.departments[0]?.id || ''));
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to load projects.');
    } finally {
      setLoading(false);
    }
  }, [projectId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiPost<{ project: { id: number } }>('/api/projects', {
        title,
        departmentId: deptId ? Number(deptId) : undefined,
        charterSummary: charter,
        objectives,
        deliverables,
        budgetReference: budgetRef,
      });
      setCreateOpen(false);
      setTitle('');
      onNavigate(`/projects/${res.project.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to register project.');
    }
  };

  const handleAddMilestone = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId) return;
    await apiPost(`/api/projects/${projectId}/milestones`, { title: msTitle, dueDate: msDue || null });
    setMsTitle('');
    setMsDue('');
    await load();
  };

  const handleUpdateMilestone = async (msId: number, status: string) => {
    if (!projectId) return;
    await apiPatch(`/api/projects/${projectId}/milestones/${msId}`, { status });
    await load();
  };

  const handleAddRiskIssue = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projectId) return;
    await apiPost(`/api/projects/${projectId}/risks-issues`, {
      entryType: riType,
      title: riTitle,
      severity: riSeverity,
      mitigationPlan: riMitigation,
    });
    setRiTitle('');
    setRiMitigation('');
    await load();
  };

  const handleSaveEvaluation = async (status?: string) => {
    if (!projectId) return;
    await apiPatch(`/api/projects/${projectId}`, {
      ...(status ? { status } : {}),
      evaluationNotes: evalNotes,
    });
    await load();
  };

  const portfolioStats = useMemo(() => {
    let active = 0;
    let milestonesDone = 0;
    let milestonesTotal = 0;
    let openRisks = 0;
    for (const p of projects) {
      if (['active', 'in_progress', 'planning'].includes(p.status)) active += 1;
      milestonesDone += p.completed_milestones || 0;
      milestonesTotal += p.total_milestones || 0;
      openRisks += p.open_risks_count || 0;
    }
    return { active, milestonesDone, milestonesTotal, openRisks };
  }, [projects]);

  const canWriteProjects = hasPermission('projects.write');

  if (loading) return <LoadingRows rows={5} />;

  if (projectId && detail) {
    const p = detail.project;
    const completedMs = detail.milestones.filter((m) => m.status === 'completed').length;
    const totalMs = detail.milestones.length;
    const msPct = totalMs > 0 ? Math.round((completedMs / totalMs) * 100) : 0;
    const openRisks = detail.risksAndIssues.filter((r) => !['resolved', 'closed'].includes(r.status)).length;

    return (
      <div className="space-y-4">
        <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-3 border-b border-link-border">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-[12px] text-link-text-muted mb-1">
              <button
                type="button"
                onClick={() => onNavigate('/projects')}
                className="inline-flex items-center gap-1 hover:text-link-deep font-medium"
              >
                <ArrowLeft className="w-3.5 h-3.5" />
                <span>Projects</span>
              </button>
              <span>/</span>
              <span className="link-code text-link-deep font-semibold">{p.project_code}</span>
              <span>·</span>
              <span>{p.department_name}</span>
            </div>
            <h1 className="link-page-title">{p.title}</h1>
            <p className="link-meta mt-0.5">
              Manager: {p.manager_name} · Budget Ref:{' '}
              <span className="font-mono text-link-text-strong">{p.budget_reference || 'N/A'}</span>
            </p>
          </div>
          <div className="shrink-0">
            <StatusDot status={p.status} />
          </div>
        </header>

        {error && <ErrorBanner message={error} />}

        <MetricLedger
          ariaLabel="Project status metrics"
          items={[
            {
              id: 'milestones',
              label: 'Milestones Completed',
              value: `${completedMs}/${totalMs}`,
              hint: `${msPct}% complete`,
              tone: msPct === 100 && totalMs > 0 ? 'accent' : 'default',
            },
            {
              id: 'risks',
              label: 'Open Risks & Issues',
              value: openRisks,
              hint: openRisks > 0 ? 'Active tracking' : 'Clear',
              tone: openRisks > 0 ? 'warning' : 'default',
            },
            {
              id: 'team',
              label: 'Project Team',
              value: detail.members.length,
              hint: 'Assigned personnel',
            },
            {
              id: 'budget',
              label: 'Budget Reference',
              value: p.budget_reference || '—',
              hint: p.department_name,
            },
          ]}
        />

        <SplitWorkspace
          ratio="65-35"
          primary={
            <div className="divide-y divide-link-border">
              {/* Charter, Objectives & Deliverables */}
              <section className="p-5 space-y-4">
                <h2 className="link-section-title">Project Charter, Objectives &amp; Deliverables</h2>
                <div className="grid grid-cols-1 gap-4 text-[13px] text-link-text">
                  <div>
                    <p className="text-[12px] font-semibold text-link-text-muted mb-1">Charter Summary</p>
                    <p className="whitespace-pre-line leading-relaxed">{p.charter_summary || '—'}</p>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-3 border-t border-link-border-subtle">
                    <div>
                      <p className="text-[12px] font-semibold text-link-text-muted mb-1">Objectives</p>
                      <p className="whitespace-pre-line leading-relaxed">{p.objectives || '—'}</p>
                    </div>
                    <div>
                      <p className="text-[12px] font-semibold text-link-text-muted mb-1">Key Deliverables</p>
                      <p className="whitespace-pre-line leading-relaxed">{p.deliverables || '—'}</p>
                    </div>
                  </div>
                </div>
              </section>

              {/* Work Breakdown Milestones */}
              <section className="p-5 space-y-3.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="link-section-title">Work Breakdown Milestones</h2>
                  <span className="link-code text-link-text-muted">
                    {completedMs}/{totalMs} ({msPct}%)
                  </span>
                </div>
                {totalMs > 0 && (
                  <div className="h-1.5 rounded-sm bg-link-border-subtle overflow-hidden">
                    <div
                      className="h-full bg-link-accent-bg transition-[width] duration-300"
                      style={{ width: `${msPct}%` }}
                    />
                  </div>
                )}
                <div className="divide-y divide-link-border-subtle border border-link-border rounded-md">
                  {detail.milestones.length === 0 ? (
                    <p className="p-3.5 text-[12px] text-link-text-muted">No milestones defined yet.</p>
                  ) : (
                    detail.milestones.map((m) => (
                      <div key={m.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3 text-[13px]">
                        <div className="min-w-0">
                          <p className="font-medium text-link-text-strong">{m.title}</p>
                          <p className="text-[12px] text-link-text-muted font-mono tabular-nums mt-0.5">
                            Due: {formatDate(m.due_date)}
                          </p>
                        </div>
                        <select
                          value={m.status}
                          onChange={(e) => handleUpdateMilestone(m.id, e.target.value)}
                          aria-label={`Milestone status for ${m.title}`}
                          className="px-2.5 py-1.5 border border-link-border-strong rounded-md bg-link-surface text-[12px] text-link-text-strong shrink-0"
                        >
                          <option value="pending">Pending</option>
                          <option value="in_progress">In Progress</option>
                          <option value="completed">Completed</option>
                          <option value="delayed">Delayed</option>
                        </select>
                      </div>
                    ))
                  )}
                </div>
                {canWriteProjects && (
                  <form onSubmit={handleAddMilestone} className="flex flex-wrap items-center gap-2">
                    <div className="flex-1 min-w-[200px]">
                      <input
                        type="text"
                        required
                        value={msTitle}
                        onChange={(e) => setMsTitle(e.target.value)}
                        placeholder="New milestone deliverable..."
                        className={inputClass}
                      />
                    </div>
                    <div className="w-40 shrink-0">
                      <input
                        type="date"
                        value={msDue}
                        onChange={(e) => setMsDue(e.target.value)}
                        aria-label="Milestone due date"
                        className={inputClass}
                      />
                    </div>
                    <button type="submit" className={secondaryBtnClass}>Add Milestone</button>
                  </form>
                )}
              </section>

              {/* Risk & Issue Register */}
              <section className="p-5 space-y-3.5">
                <h2 className="link-section-title">Risk &amp; Issue Register</h2>
                <div className="divide-y divide-link-border-subtle border border-link-border rounded-md">
                  {detail.risksAndIssues.length === 0 ? (
                    <p className="p-3.5 text-[12px] text-link-text-muted">No risks or issues logged.</p>
                  ) : (
                    detail.risksAndIssues.map((ri) => (
                      <div key={ri.id} className="px-3.5 py-2.5 flex items-start justify-between gap-3 text-[13px]">
                        <div className="min-w-0">
                          <p className="font-medium text-link-text-strong">
                            <span className="link-code text-link-text-muted uppercase mr-1.5">[{ri.entry_type}]</span>
                            {ri.title}
                          </p>
                          {ri.mitigation_plan && (
                            <p className="text-[12px] text-link-text-muted mt-0.5 leading-snug">
                              Mitigation: {ri.mitigation_plan}
                            </p>
                          )}
                        </div>
                        <StatusDot status={ri.severity} />
                      </div>
                    ))
                  )}
                </div>
                {canWriteProjects && (
                  <form onSubmit={handleAddRiskIssue} className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <select value={riType} onChange={(e) => setRiType(e.target.value as 'risk' | 'issue')} className={inputClass}>
                      <option value="risk">Risk</option>
                      <option value="issue">Issue</option>
                    </select>
                    <input
                      type="text"
                      required
                      value={riTitle}
                      onChange={(e) => setRiTitle(e.target.value)}
                      placeholder="Risk or issue title..."
                      className={inputClass}
                    />
                    <select value={riSeverity} onChange={(e) => setRiSeverity(e.target.value as typeof riSeverity)} className={inputClass}>
                      <option value="low">Low</option>
                      <option value="medium">Medium</option>
                      <option value="high">High</option>
                      <option value="critical">Critical</option>
                    </select>
                    <button type="submit" className={secondaryBtnClass}>Log Entry</button>
                    <input
                      type="text"
                      value={riMitigation}
                      onChange={(e) => setRiMitigation(e.target.value)}
                      placeholder="Mitigation or resolution plan..."
                      className={`${inputClass} sm:col-span-4`}
                    />
                  </form>
                )}
              </section>
            </div>
          }
          secondary={
            <div className="divide-y divide-link-border text-[12px]">
              <section className="p-4 space-y-2.5">
                <h2 className="link-section-title">Project Team</h2>
                {detail.members.length === 0 ? (
                  <p className="text-link-text-muted">No additional team members listed.</p>
                ) : (
                  <div className="divide-y divide-link-border-subtle">
                    {detail.members.map((m) => (
                      <div key={m.id} className="py-2 flex items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 font-medium text-link-text-strong">
                          <Users className="w-3.5 h-3.5 text-link-text-muted" aria-hidden="true" />
                          {m.full_name}
                        </span>
                        <span className="text-link-text-muted">{m.role_label}</span>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="p-4 space-y-3">
                <div>
                  <h2 className="link-section-title">Evaluation &amp; Closure</h2>
                  <p className="link-meta mt-0.5">Governance sign-off &amp; lifecycle transition</p>
                </div>
                <div>
                  <label className={labelClass}>Accomplishment &amp; Evaluation Notes</label>
                  <textarea
                    rows={4}
                    value={evalNotes}
                    onChange={(e) => setEvalNotes(e.target.value)}
                    placeholder="Record project outcomes, variances, and handover notes..."
                    className={inputClass}
                  />
                </div>
                {canWriteProjects && (
                  <div className="space-y-2">
                    <button
                      type="button"
                      onClick={() => handleSaveEvaluation('completed')}
                      className={`${primaryBtnClass} w-full`}
                    >
                      Complete Project
                    </button>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => handleSaveEvaluation('active')}
                        className={secondaryBtnClass}
                      >
                        Mark Active
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveEvaluation('closed')}
                        className={secondaryBtnClass}
                      >
                        Close
                      </button>
                    </div>
                  </div>
                )}
              </section>
            </div>
          }
        />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-3 border-b border-link-border">
        <div className="min-w-0">
          <h1 className="link-page-title">Projects &amp; Programs</h1>
          <p className="link-meta mt-0.5">
            Cooperative project charters, milestone delivery tracking, team rosters, and risk registers.
          </p>
        </div>
        {canWriteProjects && (
          <button type="button" onClick={() => setCreateOpen(true)} className={primaryBtnClass}>
            <Plus className="w-4 h-4" />
            <span>Register Project</span>
          </button>
        )}
      </header>

      {error && <ErrorBanner message={error} onRetry={load} />}

      <MetricLedger
        ariaLabel="Project portfolio summary"
        items={[
          {
            id: 'total',
            label: 'Registered Projects',
            value: projects.length,
            hint: 'Portfolio ledger',
          },
          {
            id: 'active',
            label: 'Active / Planning',
            value: portfolioStats.active,
            hint: 'In delivery',
            tone: portfolioStats.active > 0 ? 'accent' : 'default',
          },
          {
            id: 'milestones',
            label: 'Milestones Done',
            value: `${portfolioStats.milestonesDone}/${portfolioStats.milestonesTotal}`,
            hint:
              portfolioStats.milestonesTotal > 0
                ? `${Math.round((portfolioStats.milestonesDone / portfolioStats.milestonesTotal) * 100)}% delivered`
                : 'No milestones',
          },
          {
            id: 'risks',
            label: 'Open Risks',
            value: portfolioStats.openRisks,
            hint: portfolioStats.openRisks > 0 ? 'Requires mitigation' : 'No open risks',
            tone: portfolioStats.openRisks > 0 ? 'warning' : 'default',
          },
        ]}
      />

      <section className="bg-link-surface border border-link-border rounded-md overflow-hidden">
        {projects.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No cooperative projects registered"
              description="Create a project charter to track deliverables, milestones, and risks."
              action={
                canWriteProjects && (
                  <button type="button" onClick={() => setCreateOpen(true)} className={primaryBtnClass}>
                    Register First Project
                  </button>
                )
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[13px] border-collapse">
              <thead>
                <tr className="border-b border-link-border bg-link-surface-alt text-[12px] text-link-text-muted">
                  <th className="py-2.5 pl-4 pr-3 font-medium">Code</th>
                  <th className="py-2.5 px-3 font-medium">Project Title</th>
                  <th className="py-2.5 px-3 font-medium">Department</th>
                  <th className="py-2.5 px-3 font-medium">Manager</th>
                  <th className="py-2.5 px-3 font-medium">Milestones</th>
                  <th className="py-2.5 px-3 font-medium text-right">Open Risks</th>
                  <th className="py-2.5 pl-3 pr-4 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-link-border-subtle">
                {projects.map((p) => {
                  const pct =
                    p.total_milestones > 0
                      ? Math.round((p.completed_milestones / p.total_milestones) * 100)
                      : 0;
                  return (
                    <tr key={p.id} className="hover:bg-link-surface-hover transition-colors">
                      <td className="py-2.5 pl-4 pr-3 link-code text-link-text-muted whitespace-nowrap">
                        {p.project_code}
                      </td>
                      <td className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => onNavigate(`/projects/${p.id}`)}
                          className="font-medium text-link-text-strong hover:text-link-deep hover:underline text-left"
                        >
                          {p.title}
                        </button>
                      </td>
                      <td className="py-2.5 px-3 text-[12px] text-link-text whitespace-nowrap">
                        {p.department_name}
                      </td>
                      <td className="py-2.5 px-3 text-[12px] text-link-text whitespace-nowrap">
                        {p.manager_name}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <div className="flex items-center gap-2.5">
                          <div className="w-20 h-1.5 rounded-sm bg-link-border-subtle overflow-hidden shrink-0">
                            <div className="h-full bg-link-accent-bg" style={{ width: `${pct}%` }} />
                          </div>
                          <span className="link-code text-link-text">
                            {p.completed_milestones}/{p.total_milestones}
                          </span>
                        </div>
                      </td>
                      <td
                        className={`py-2.5 px-3 text-right link-code ${
                          p.open_risks_count > 0 ? 'text-link-warning font-semibold' : 'text-link-text-muted'
                        }`}
                      >
                        {p.open_risks_count}
                      </td>
                      <td className="py-2.5 pl-3 pr-4">
                        <StatusDot status={p.status} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Register Project Charter" maxWidth="max-w-3xl">
        <form onSubmit={handleCreateProject} className="space-y-3.5">
          <div>
            <label className={labelClass}>Project Title</label>
            <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Lead Department</label>
              <select value={deptId} onChange={(e) => setDeptId(e.target.value)} className={inputClass}>
                {departments.map((d) => (
                  <option key={d.id} value={d.id}>{d.name}</option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Budget Reference Code</label>
              <input
                type="text"
                value={budgetRef}
                onChange={(e) => setBudgetRef(e.target.value)}
                className={inputClass}
                placeholder="e.g., CAPEX-2026-04"
              />
            </div>
          </div>
          <div>
            <label className={labelClass}>Charter Summary</label>
            <textarea rows={2} value={charter} onChange={(e) => setCharter(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Objectives</label>
            <textarea rows={2} value={objectives} onChange={(e) => setObjectives(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Key Deliverables</label>
            <textarea rows={2} value={deliverables} onChange={(e) => setDeliverables(e.target.value)} className={inputClass} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className={secondaryBtnClass}>Cancel</button>
            <button type="submit" className={primaryBtnClass}>Register Project</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
