import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Calendar, CheckCircle2, MapPin, Plus, ShieldCheck, Users } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { ApiError, apiGet, apiPatch, apiPost } from '../lib/api.ts';
import {
  EmptyState,
  ErrorBanner,
  formatDateTime,
  inputClass,
  labelClass,
  LoadingRows,
  MetricLedger,
  Modal,
  primaryBtnClass,
  secondaryBtnClass,
  StatusDot,
  UnderlineTabs,
} from '../components/ui/Primitives.tsx';
import { AccountabilityTimeline, WorkflowStepper } from '../components/ui/EnterpriseCharts.tsx';
import { StaffPicker } from '../components/ui/AsyncEntityPicker.tsx';

export function MeetingsManagementPage() {
  const { hasPermission } = useAuth();
  const [meetings, setMeetings] = useState<
    Array<{
      id: number;
      meeting_code: string;
      title: string;
      meeting_type: string;
      scheduled_start: string;
      location_or_link: string;
      organizer_name: string;
      status: string;
      participant_count: number;
      action_items_count: number;
    }>
  >([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [detail, setDetail] = useState<{
    meeting: {
      id: number;
      meeting_code: string;
      title: string;
      scheduled_start: string;
      scheduled_end: string;
      location_or_link: string;
      agenda: string;
      minutes: string;
      decisions: string;
      resolutions: string;
      status: string;
    };
    participants: Array<{ user_id: number; full_name: string; rsvp_status: string; attended: number }>;
    actionItems: Array<{
      id: number;
      description: string;
      assignee_name?: string;
      due_date?: string;
      task_code?: string;
      status: string;
    }>;
  } | null>(null);
  const [activeTab, setActiveTab] = useState<'minutes' | 'actions' | 'participants'>('minutes');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [location, setLocation] = useState('Main Boardroom');
  const [agenda, setAgenda] = useState('');

  const [minutes, setMinutes] = useState('');
  const [decisions, setDecisions] = useState('');
  const [resolutions, setResolutions] = useState('');
  const [actionDesc, setActionDesc] = useState('');
  const [actionAssignee, setActionAssignee] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const mRes = await apiGet<{ meetings: typeof meetings }>('/api/meetings');
      setMeetings(mRes.meetings);
      const targetId = selectedId ?? mRes.meetings[0]?.id ?? null;
      if (targetId) {
        const dRes = await apiGet<NonNullable<typeof detail>>(`/api/meetings/${targetId}`);
        setSelectedId(targetId);
        setDetail(dRes);
        setMinutes(dRes.meeting.minutes || '');
        setDecisions(dRes.meeting.decisions || '');
        setResolutions(dRes.meeting.resolutions || '');
      }
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load meetings.');
    } finally {
      setLoading(false);
    }
  }, [selectedId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSchedule = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await apiPost<{ meeting: { id: number } }>('/api/meetings', {
      title,
      scheduledStart: start,
      scheduledEnd: end,
      locationOrLink: location,
      agenda,
    });
    setCreateOpen(false);
    setTitle('');
    setStart('');
    setEnd('');
    setAgenda('');
    setSelectedId(res.meeting.id);
    await load();
  };

  const handleSaveMinutes = async () => {
    if (!detail) return;
    await apiPatch(`/api/meetings/${detail.meeting.id}`, {
      minutes,
      decisions,
      resolutions,
      status: 'completed',
    });
    await load();
  };

  const handleAddActionItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!detail) return;
    await apiPost(`/api/meetings/${detail.meeting.id}/action-items`, {
      description: actionDesc,
      assigneeId: actionAssignee ? Number(actionAssignee) : null,
      createLinkedTask: true,
    });
    setActionDesc('');
    setActionAssignee('');
    await load();
  };

  const handleRsvp = async (rsvpStatus: 'accepted' | 'declined') => {
    if (!detail) return;
    await apiPost(`/api/meetings/${detail.meeting.id}/rsvp`, { rsvpStatus });
    await load();
  };

  const canWriteMeetings = hasPermission('meetings.write');

  return (
    <div className="space-y-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-3 border-b border-link-border">
        <div className="min-w-0">
          <h1 className="link-page-title">Meetings &amp; Resolutions</h1>
          <p className="link-meta mt-0.5">
            Committee and operational schedules, agendas, formal minutes, resolutions, and task-linked action items.
          </p>
        </div>
        {canWriteMeetings && (
          <button type="button" onClick={() => setCreateOpen(true)} className={primaryBtnClass}>
            <Plus className="w-4 h-4" />
            <span>Schedule Meeting</span>
          </button>
        )}
      </header>

      {error && <ErrorBanner message={error} onRetry={load} />}

      {loading ? (
        <LoadingRows rows={5} />
      ) : meetings.length === 0 ? (
        <EmptyState
          title="No meetings scheduled"
          description="Schedule an operational, departmental, or committee meeting to record agendas, minutes, and action items."
          action={
            canWriteMeetings && (
              <button type="button" onClick={() => setCreateOpen(true)} className={primaryBtnClass}>
                Schedule First Meeting
              </button>
            )
          }
        />
      ) : (
        <div className="bg-link-surface border border-link-border rounded-md overflow-hidden grid grid-cols-1 lg:grid-cols-[minmax(280px,33%)_1fr] divide-y lg:divide-y-0 lg:divide-x divide-link-border">
          {/* Left Schedule Rail */}
          <aside className="bg-link-surface-alt flex flex-col min-w-0">
            <div className="px-4 py-3 border-b border-link-border bg-link-surface flex items-center justify-between gap-2">
              <h2 className="link-section-title">Meeting Schedule</h2>
              <span className="link-code text-link-text-muted">{meetings.length}</span>
            </div>
            <div className="divide-y divide-link-border-subtle max-h-[680px] overflow-y-auto">
              {meetings.map((m) => {
                const active = selectedId === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedId(m.id)}
                    className={`relative w-full text-left px-4 py-3 transition-colors ${
                      active
                        ? 'bg-link-tint before:content-[""] before:absolute before:inset-y-0 before:left-0 before:w-[2.5px] before:bg-link-accent-bg'
                        : 'bg-link-surface-alt hover:bg-link-surface'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="link-code text-link-deep font-semibold">{m.meeting_code}</span>
                      <StatusDot status={m.status} />
                    </div>
                    <p className="text-[13px] font-semibold text-link-text-strong truncate mt-1">{m.title}</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[12px] text-link-text-muted">
                      <span className="font-mono tabular-nums">{formatDateTime(m.scheduled_start)}</span>
                      {m.action_items_count > 0 && (
                        <span>· {m.action_items_count} action{m.action_items_count === 1 ? '' : 's'}</span>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>

          {/* Right Meeting Desk */}
          <div className="min-w-0 bg-link-surface flex flex-col">
            {detail ? (
              <>
                <div className="px-5 py-4 border-b border-link-border flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="link-code text-link-deep font-semibold">
                        {detail.meeting.meeting_code}
                      </span>
                      <StatusDot status={detail.meeting.status} />
                    </div>
                    <h2 className="text-[16px] font-semibold text-link-text-strong tracking-tight leading-snug">
                      {detail.meeting.title}
                    </h2>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-link-text-muted">
                      <span className="inline-flex items-center gap-1.5 font-mono tabular-nums">
                        <Calendar className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        {formatDateTime(detail.meeting.scheduled_start)}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                        {detail.meeting.location_or_link}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleRsvp('accepted')}
                      className={secondaryBtnClass}
                    >
                      <CheckCircle2 className="w-3.5 h-3.5 text-link-deep" />
                      <span>Accept RSVP</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleRsvp('declined')}
                      className={secondaryBtnClass}
                    >
                      Decline
                    </button>
                  </div>
                </div>

                <div className="px-5 pt-1">
                  <UnderlineTabs
                    ariaLabel="Meeting workspace sections"
                    activeTab={activeTab}
                    onChange={setActiveTab}
                    tabs={[
                      { id: 'minutes', label: 'Agenda & Minutes' },
                      { id: 'actions', label: 'Action Items', count: detail.actionItems.length },
                      { id: 'participants', label: 'Participants', count: detail.participants.length },
                    ]}
                  />
                </div>

                {activeTab === 'minutes' && (
                  <div className="p-5 space-y-4">
                    <div className="p-3.5 rounded-md bg-link-surface-alt border border-link-border">
                      <p className="text-[12px] font-semibold text-link-text-strong mb-1">Published Agenda</p>
                      <p className="text-[13px] text-link-text whitespace-pre-line leading-relaxed">
                        {detail.meeting.agenda || 'No formal agenda recorded.'}
                      </p>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div>
                        <label className={labelClass}>Formal Minutes</label>
                        <textarea
                          rows={6}
                          value={minutes}
                          onChange={(e) => setMinutes(e.target.value)}
                          placeholder="Record key discussion points, attendance quorum, and motion summaries..."
                          className={inputClass}
                        />
                      </div>
                      <div className="space-y-3">
                        <div>
                          <label className={labelClass}>Decisions</label>
                          <textarea
                            rows={2}
                            value={decisions}
                            onChange={(e) => setDecisions(e.target.value)}
                            placeholder="Operational decisions ratified..."
                            className={inputClass}
                          />
                        </div>
                        <div>
                          <label className={labelClass}>Resolutions</label>
                          <textarea
                            rows={3}
                            value={resolutions}
                            onChange={(e) => setResolutions(e.target.value)}
                            placeholder="Board or committee resolution numbers and text..."
                            className={inputClass}
                          />
                        </div>
                      </div>
                    </div>

                    {canWriteMeetings && (
                      <div className="pt-2 border-t border-link-border-subtle flex justify-end">
                        <button type="button" onClick={handleSaveMinutes} className={primaryBtnClass}>
                          Save Minutes &amp; Mark Completed
                        </button>
                      </div>
                    )}
                  </div>
                )}

                {activeTab === 'actions' && (
                  <div className="p-5 space-y-4">
                    <p className="text-[12px] text-link-text-muted">
                      Action items added here automatically spawn accountable tasks linked to the assigned staff member.
                    </p>
                    <div className="divide-y divide-link-border-subtle border border-link-border rounded-md">
                      {detail.actionItems.length === 0 ? (
                        <p className="p-4 text-[12px] text-link-text-muted">No action items assigned yet.</p>
                      ) : (
                        detail.actionItems.map((ai) => (
                          <div key={ai.id} className="px-4 py-3 flex items-center justify-between gap-3 text-[13px]">
                            <div className="min-w-0">
                              <p className="font-medium text-link-text-strong">{ai.description}</p>
                              <p className="text-[12px] text-link-text-muted mt-0.5">
                                {ai.assignee_name || 'Unassigned'}
                                {ai.task_code && (
                                  <span className="ml-2 link-code text-link-deep">{ai.task_code}</span>
                                )}
                              </p>
                            </div>
                            <StatusDot status={ai.status} />
                          </div>
                        ))
                      )}
                    </div>

                    {canWriteMeetings && (
                      <form
                        onSubmit={handleAddActionItem}
                        className="p-3.5 rounded-md bg-link-surface-alt border border-link-border flex flex-wrap gap-2 items-center"
                      >
                        <div className="flex-1 min-w-[200px]">
                          <input
                            type="text"
                            required
                            value={actionDesc}
                            onChange={(e) => setActionDesc(e.target.value)}
                            placeholder="Action item deliverable description..."
                            className={inputClass}
                          />
                        </div>
                        <StaffPicker
                          value={actionAssignee}
                          onChange={(staff) => setActionAssignee(staff ? String(staff.id) : '')}
                          placeholder="Search staff to assign..."
                          emptyOptionLabel="Unassigned"
                          className="w-56 shrink-0"
                        />
                        <button type="submit" className={primaryBtnClass}>
                          Assign Action Item
                        </button>
                      </form>
                    )}
                  </div>
                )}

                {activeTab === 'participants' && (
                  <div className="p-5">
                    {detail.participants.length === 0 ? (
                      <p className="text-[12px] text-link-text-muted">No participants recorded yet.</p>
                    ) : (
                      <div className="divide-y divide-link-border-subtle border border-link-border rounded-md">
                        {detail.participants.map((p) => (
                          <div
                            key={p.user_id}
                            className="px-4 py-2.5 flex items-center justify-between gap-3 text-[13px]"
                          >
                            <span className="inline-flex items-center gap-2 font-medium text-link-text-strong">
                              <Users className="w-3.5 h-3.5 text-link-text-muted" aria-hidden="true" />
                              {p.full_name}
                            </span>
                            <div className="flex items-center gap-3 text-[12px]">
                              <StatusDot status={p.rsvp_status} />
                              {p.attended ? (
                                <span className="text-link-deep font-medium">Attended</span>
                              ) : null}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </>
            ) : (
              <div className="p-8">
                <EmptyState
                  title="Select a meeting"
                  description="Choose a scheduled meeting on the left to review its agenda, minutes, and action items."
                />
              </div>
            )}
          </div>
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Schedule Meeting">
        <form onSubmit={handleSchedule} className="space-y-3.5">
          <div>
            <label className={labelClass}>Meeting Title</label>
            <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Start Date &amp; Time</label>
              <input type="datetime-local" required value={start} onChange={(e) => setStart(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>End Date &amp; Time</label>
              <input type="datetime-local" required value={end} onChange={(e) => setEnd(e.target.value)} className={inputClass} />
            </div>
          </div>
          <div>
            <label className={labelClass}>Location / Meeting Room</label>
            <input type="text" required value={location} onChange={(e) => setLocation(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Agenda</label>
            <textarea rows={3} value={agenda} onChange={(e) => setAgenda(e.target.value)} className={inputClass} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className={secondaryBtnClass}>Cancel</button>
            <button type="submit" className={primaryBtnClass}>Schedule</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

export function ApprovalCenterPage() {
  const { hasPermission } = useAuth();
  const [approvals, setApprovals] = useState<
    Array<{
      id: number;
      approval_code: string;
      title: string;
      summary: string;
      entity_type: string;
      route_name: string;
      requester_name: string;
      current_step_order: number;
      total_steps: number;
      current_step_name: string;
      status: string;
      canAct: boolean;
      sodBlocked: boolean;
      actions: Array<{
        id: number;
        actor_name: string;
        step_order: number;
        decision: string;
        comments: string;
        created_at: string;
      }>;
    }>
  >([]);
  const [routes, setRoutes] = useState<
    Array<{
      id: number;
      name: string;
      entity_type: string;
      steps: Array<{ step_order: number; step_name: string; role_name?: string }>;
    }>
  >([]);
  const [tab, setTab] = useState<'all' | 'inbox' | 'submitted' | 'routes'>('all');
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [submitOpen, setSubmitOpen] = useState(false);
  const [routeId, setRouteId] = useState('');
  const [subTitle, setSubTitle] = useState('');
  const [subSummary, setSubSummary] = useState('');

  const [decision, setDecision] = useState<'approve' | 'recommend' | 'return' | 'reject' | 'escalate'>('approve');
  const [comments, setComments] = useState('');
  const [submittingDecision, setSubmittingDecision] = useState(false);

  const apiTab = tab === 'routes' ? 'all' : tab;

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [aRes, rRes] = await Promise.all([
        apiGet<{ approvals: typeof approvals }>(`/api/approvals?tab=${apiTab}`),
        apiGet<{ routes: typeof routes }>('/api/approvals/routes'),
      ]);
      setApprovals(aRes.approvals);
      setRoutes(rRes.routes);
      setRouteId((prev) => prev || String(rRes.routes[0]?.id || ''));
      setSelectedId((prev) => {
        if (prev && aRes.approvals.some((a) => a.id === prev)) return prev;
        const firstActionable = aRes.approvals.find((a) => a.canAct);
        return firstActionable?.id ?? aRes.approvals[0]?.id ?? null;
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load approval queue.');
    } finally {
      setLoading(false);
    }
  }, [apiTab]);

  useEffect(() => {
    load();
  }, [load]);

  const selectedApproval = useMemo(
    () => approvals.find((a) => a.id === selectedId) ?? approvals[0] ?? null,
    [approvals, selectedId]
  );

  useEffect(() => {
    setDecision('approve');
    setComments('');
  }, [selectedApproval?.id]);

  const metrics = useMemo(() => {
    let awaitingMe = 0;
    let inQueue = 0;
    let approved = 0;
    let returnedOrRejected = 0;
    for (const a of approvals) {
      if (a.canAct) awaitingMe += 1;
      if (['pending', 'in_review', 'submitted', 'escalated'].includes(a.status)) inQueue += 1;
      else if (a.status === 'approved') approved += 1;
      else if (['rejected', 'returned'].includes(a.status)) returnedOrRejected += 1;
    }
    return { awaitingMe, inQueue, approved, returnedOrRejected };
  }, [approvals]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiPost('/api/approvals', {
        routeId: Number(routeId),
        title: subTitle,
        summary: subSummary,
      });
      setSubmitOpen(false);
      setSubTitle('');
      setSubSummary('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Submission failed.');
    }
  };

  const handleInlineDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedApproval) return;
    setSubmittingDecision(true);
    setError('');
    try {
      await apiPost(`/api/approvals/${selectedApproval.id}/act`, { decision, comments });
      setComments('');
      setDecision('approve');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Approval action failed.');
    } finally {
      setSubmittingDecision(false);
    }
  };

  const selectedSteps = useMemo(() => {
    if (!selectedApproval) return [];
    const matchedRoute = routes.find((r) => r.name === selectedApproval.route_name);
    if (matchedRoute && matchedRoute.steps.length > 0) {
      return matchedRoute.steps.map((s) => ({
        key: `step-${s.step_order}`,
        label: s.step_name,
      }));
    }
    return Array.from({ length: Math.max(1, selectedApproval.total_steps) }).map((_, i) => ({
      key: `step-${i + 1}`,
      label:
        i + 1 === selectedApproval.current_step_order && selectedApproval.current_step_name
          ? selectedApproval.current_step_name
          : `Step ${i + 1}`,
    }));
  }, [selectedApproval, routes]);

  const selectedStepIdx = selectedApproval
    ? selectedApproval.status === 'approved'
      ? selectedSteps.length
      : Math.max(0, Math.min(selectedSteps.length - 1, selectedApproval.current_step_order - 1))
    : 0;

  return (
    <div className="space-y-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-3 border-b border-link-border">
        <div className="min-w-0">
          <h1 className="link-page-title">Approval &amp; Decision Center</h1>
          <p className="link-meta mt-0.5">
            Multi-level institutional sign-off queue with separation-of-duties enforcement and complete audit trails.
          </p>
        </div>
        {hasPermission('approvals.submit') && (
          <button type="button" onClick={() => setSubmitOpen(true)} className={primaryBtnClass}>
            <Plus className="w-4 h-4" />
            <span>Submit for Approval</span>
          </button>
        )}
      </header>

      {error && <ErrorBanner message={error} onRetry={load} />}

      <MetricLedger
        ariaLabel="Approval queue summary"
        items={[
          {
            id: 'awaiting',
            label: 'Awaiting My Decision',
            value: metrics.awaitingMe,
            hint: metrics.awaitingMe > 0 ? 'Action required' : 'Inbox clear',
            tone: metrics.awaitingMe > 0 ? 'warning' : 'default',
            active: tab === 'inbox',
            onClick: () => setTab('inbox'),
          },
          {
            id: 'in-queue',
            label: 'Active in Queue',
            value: metrics.inQueue,
            hint: `${approvals.length} total visible`,
            active: tab === 'all',
            onClick: () => setTab('all'),
          },
          {
            id: 'approved',
            label: 'Approved',
            value: metrics.approved,
            hint: 'Completed sign-off',
            tone: metrics.approved > 0 ? 'accent' : 'default',
          },
          {
            id: 'exceptions',
            label: 'Returned / Rejected',
            value: metrics.returnedOrRejected,
            hint: `${routes.length} configured route${routes.length === 1 ? '' : 's'}`,
            tone: metrics.returnedOrRejected > 0 ? 'danger' : 'default',
          },
        ]}
      />

      <section className="bg-link-surface border border-link-border rounded-md overflow-hidden">
        <div className="px-4 pt-1">
          <UnderlineTabs
            ariaLabel="Approval views"
            activeTab={tab}
            onChange={setTab}
            tabs={[
              { id: 'all', label: 'All Approvals', count: tab === 'all' ? approvals.length : undefined },
              {
                id: 'inbox',
                label: 'Awaiting My Decision',
                count: metrics.awaitingMe,
                tone: metrics.awaitingMe > 0 ? 'warning' : 'default',
              },
              { id: 'submitted', label: 'Submitted by Me' },
              { id: 'routes', label: 'Configured Routes', count: routes.length },
            ]}
          />
        </div>

        {tab === 'routes' ? (
          <div className="overflow-x-auto">
            {routes.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No approval routes configured"
                  description="Approval routes define the multi-level sign-off chain for cooperative governance."
                />
              </div>
            ) : (
              <table className="w-full text-left text-[13px] border-collapse">
                <thead>
                  <tr className="border-b border-link-border bg-link-surface-alt text-[12px] text-link-text-muted">
                    <th className="py-2.5 pl-5 pr-3 font-medium">Route Name</th>
                    <th className="py-2.5 px-3 font-medium">Category</th>
                    <th className="py-2.5 px-3 font-medium">Sign-Off Sequence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-link-border-subtle">
                  {routes.map((r) => (
                    <tr key={r.id} className="hover:bg-link-surface-hover">
                      <td className="py-3 pl-5 pr-3 font-semibold text-link-text-strong whitespace-nowrap">
                        {r.name}
                      </td>
                      <td className="py-3 px-3 text-[12px] text-link-text-muted capitalize whitespace-nowrap">
                        {r.entity_type}
                      </td>
                      <td className="py-3 px-3 text-[12px] text-link-text">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          {r.steps.map((s, idx) => (
                            <span key={s.step_order} className="inline-flex items-center gap-1.5">
                              {idx > 0 && <span className="text-[#CBD2CB]">→</span>}
                              <span className="link-code text-link-deep font-semibold">{s.step_order}.</span>
                              <span className="font-medium text-link-text-strong">{s.step_name}</span>
                              <span className="text-link-text-muted">({s.role_name || 'Assigned'})</span>
                            </span>
                          ))}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        ) : loading ? (
          <div className="p-4">
            <LoadingRows rows={5} />
          </div>
        ) : approvals.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No approval items in this view"
              description="Submit a document, request, or general decision item into an approval route."
              action={
                hasPermission('approvals.submit') && (
                  <button type="button" onClick={() => setSubmitOpen(true)} className={primaryBtnClass}>
                    Submit for Approval
                  </button>
                )
              }
            />
          </div>
        ) : (
          /* Master-Detail Decision Desk */
          <div className="grid grid-cols-1 lg:grid-cols-[minmax(300px,36%)_1fr] divide-y lg:divide-y-0 lg:divide-x divide-link-border">
            {/* Left Decision Queue */}
            <div className="bg-link-surface-alt divide-y divide-link-border-subtle max-h-[700px] overflow-y-auto">
              {approvals.map((a) => {
                const isSelected = selectedApproval?.id === a.id;
                return (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => setSelectedId(a.id)}
                    className={`relative w-full text-left px-4 py-3 transition-colors ${
                      isSelected
                        ? 'bg-link-tint before:content-[""] before:absolute before:inset-y-0 before:left-0 before:w-[2.5px] before:bg-link-accent-bg'
                        : 'bg-link-surface-alt hover:bg-link-surface'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="link-code text-link-deep font-semibold">{a.approval_code}</span>
                      <StatusDot status={a.status} />
                    </div>
                    <p className="text-[13px] font-semibold text-link-text-strong truncate mt-1">{a.title}</p>
                    <div className="mt-1 flex items-center justify-between gap-2 text-[12px] text-link-text-muted">
                      <span className="truncate">{a.requester_name}</span>
                      <span className="link-code shrink-0">
                        Step {a.current_step_order}/{a.total_steps}
                      </span>
                    </div>
                    {a.canAct && (
                      <p className="mt-1.5 text-[11px] font-semibold text-link-deep">
                        ● Your sign-off required
                      </p>
                    )}
                  </button>
                );
              })}
            </div>

            {/* Right Active Decision & Audit Desk */}
            {selectedApproval && (
              <div className="bg-link-surface min-w-0 divide-y divide-link-border">
                {/* Header */}
                <div className="p-5 space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5">
                      <span className="link-code text-link-deep font-semibold">
                        {selectedApproval.approval_code}
                      </span>
                      <span className="text-[12px] text-link-text-muted">· {selectedApproval.route_name}</span>
                    </div>
                    <StatusDot status={selectedApproval.status} />
                  </div>
                  <h2 className="text-[16px] font-semibold text-link-text-strong leading-snug">
                    {selectedApproval.title}
                  </h2>
                  <p className="text-[12px] text-link-text-muted">
                    Submitted by <span className="font-medium text-link-text-strong">{selectedApproval.requester_name}</span> · Step{' '}
                    <span className="font-mono tabular-nums">{selectedApproval.current_step_order}</span> of{' '}
                    <span className="font-mono tabular-nums">{selectedApproval.total_steps}</span> (
                    {selectedApproval.current_step_name || 'Completed'})
                  </p>
                </div>

                {/* Route Stepper */}
                <div className="px-5 py-3.5 bg-link-surface-alt">
                  <WorkflowStepper
                    steps={selectedSteps}
                    currentIndex={selectedStepIdx}
                    isBlockedOrRejected={['rejected', 'returned', 'escalated'].includes(selectedApproval.status)}
                  />
                </div>

                {/* Justification & SoD */}
                <div className="p-5 space-y-3">
                  <div>
                    <h3 className="text-[12px] font-semibold text-link-text-muted mb-1">
                      Justification &amp; Supporting Context
                    </h3>
                    <p className="text-[13px] text-link-text whitespace-pre-line leading-relaxed">
                      {selectedApproval.summary || 'No justification details provided.'}
                    </p>
                  </div>

                  {selectedApproval.sodBlocked && (
                    <div className="px-3.5 py-2.5 rounded-md bg-link-warning-bg border border-link-warning-border text-[12px] text-link-warning">
                      Separation of duties enforced: You submitted this approval item and cannot act as its approver.
                    </div>
                  )}
                </div>

                {/* Inline Decision Workbench when actionable */}
                {selectedApproval.canAct && (
                  <form onSubmit={handleInlineDecision} className="p-5 bg-link-surface-alt space-y-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="link-section-title inline-flex items-center gap-1.5">
                        <ShieldCheck className="w-4 h-4 text-link-deep" aria-hidden="true" />
                        <span>Record Governance Decision</span>
                      </h3>
                      <span className="text-[12px] text-link-text-muted">
                        Current Step: <strong className="text-link-text-strong">{selectedApproval.current_step_name}</strong>
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className={labelClass}>Decision</label>
                        <select
                          value={decision}
                          onChange={(e) => setDecision(e.target.value as typeof decision)}
                          className={inputClass}
                        >
                          <option value="approve">Approve Step</option>
                          <option value="recommend">Recommend for Next Step</option>
                          <option value="return">Return for Revision</option>
                          <option value="reject">Reject</option>
                          <option value="escalate">Escalate</option>
                        </select>
                      </div>
                      <div className="sm:col-span-2">
                        <label className={labelClass}>
                          Decision Remarks{' '}
                          <span className="text-link-text-muted font-normal">
                            (required when returning or rejecting)
                          </span>
                        </label>
                        <textarea
                          rows={2}
                          required={decision === 'return' || decision === 'reject'}
                          value={comments}
                          onChange={(e) => setComments(e.target.value)}
                          placeholder="Record audit remarks, conditions, or revision requirements..."
                          className={inputClass}
                        />
                      </div>
                    </div>

                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="submit"
                        disabled={submittingDecision}
                        className={
                          decision === 'reject'
                            ? 'inline-flex items-center justify-center gap-1.5 px-3.5 py-2 text-[13px] font-medium rounded-md bg-[#B91C1C] text-white hover:bg-[#991B1B] transition-colors whitespace-nowrap disabled:opacity-50'
                            : primaryBtnClass
                        }
                      >
                        <ShieldCheck className="w-4 h-4" />
                        <span>{submittingDecision ? 'Recording...' : 'Submit Decision'}</span>
                      </button>
                    </div>
                  </form>
                )}

                {/* Decision Audit Trail */}
                <div className="p-5 space-y-3">
                  <h3 className="link-section-title">Decision Audit Trail</h3>
                  <AccountabilityTimeline
                    emptyText="No approval decisions recorded yet."
                    items={selectedApproval.actions.map((act) => ({
                      id: act.id,
                      actor: act.actor_name,
                      summary: `recorded "${act.decision}" on Step ${act.step_order}`,
                      detail: act.comments ? `"${act.comments}"` : undefined,
                      timestamp: formatDateTime(act.created_at),
                      tone:
                        act.decision === 'approve' || act.decision === 'recommend'
                          ? 'success'
                          : act.decision === 'reject' || act.decision === 'escalate'
                            ? 'danger'
                            : 'warning',
                    }))}
                  />
                </div>
              </div>
            )}
          </div>
        )}
      </section>

      <Modal open={submitOpen} onClose={() => setSubmitOpen(false)} title="Submit Item for Approval">
        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className={labelClass}>Approval Route</label>
            <select value={routeId} onChange={(e) => setRouteId(e.target.value)} className={inputClass}>
              {routes.map((r) => (
                <option key={r.id} value={r.id}>{r.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className={labelClass}>Subject / Title</label>
            <input type="text" required value={subTitle} onChange={(e) => setSubTitle(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Justification / Details</label>
            <textarea rows={3} required value={subSummary} onChange={(e) => setSubSummary(e.target.value)} className={inputClass} />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setSubmitOpen(false)} className={secondaryBtnClass}>Cancel</button>
            <button type="submit" className={primaryBtnClass}>Submit Approval</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
