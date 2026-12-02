import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Info, Plus, Search, Upload } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { ApiError, apiGet, apiPatch, apiPost } from '../lib/api.ts';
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
  UnderlineTabs,
} from '../components/ui/Primitives.tsx';
import { WorkflowStepper } from '../components/ui/EnterpriseCharts.tsx';

interface ResearchSummary {
  id: number;
  project_code: string;
  title: string;
  category: 'research' | 'innovation';
  status: string;
  lead_researcher_name: string;
  department_name: string;
  survey_count: number;
  dataset_count: number;
  start_date: string | null;
  target_end_date: string | null;
}

type StageFilter = 'all' | 'proposal' | 'fieldwork' | 'analysis' | 'completed';
type CategoryFilter = 'all' | 'research' | 'innovation';

function matchesStage(status: string, filter: StageFilter): boolean {
  if (filter === 'all') return true;
  if (filter === 'proposal') return status === 'registered' || status === 'proposal';
  if (filter === 'fieldwork') return status === 'approved' || status === 'data_collection';
  if (filter === 'analysis') return status === 'analysis';
  return status === 'completed' || status === 'archived';
}

export function ResearchManagementPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const { hasPermission } = useAuth();
  const [projects, setProjects] = useState<ResearchSummary[]>([]);
  const [search, setSearch] = useState('');
  const [stageFilter, setStageFilter] = useState<StageFilter>('all');
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>('all');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [createOpen, setCreateOpen] = useState(false);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<'research' | 'innovation'>('research');
  const [objectives, setObjectives] = useState('');
  const [researchQuestions, setResearchQuestions] = useState('');
  const [scopeLimitations, setScopeLimitations] = useState('');
  const [methodology, setMethodology] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = search.trim() ? `?search=${encodeURIComponent(search.trim())}` : '';
      const res = await apiGet<{ projects: ResearchSummary[] }>(`/api/research${qs}`);
      setProjects(res.projects);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load research projects.');
    } finally {
      setLoading(false);
    }
  }, [search]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiPost<{ project: { id: number } }>('/api/research', {
        title,
        category,
        objectives,
        researchQuestions,
        scopeLimitations,
        methodology,
      });
      setCreateOpen(false);
      setTitle('');
      onNavigate(`/research/${res.project.id}`);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to register research.');
    }
  };

  const proposalCount = projects.filter((p) => matchesStage(p.status, 'proposal')).length;
  const fieldworkCount = projects.filter((p) => matchesStage(p.status, 'fieldwork')).length;
  const analysisCount = projects.filter((p) => matchesStage(p.status, 'analysis')).length;
  const completedCount = projects.filter((p) => matchesStage(p.status, 'completed')).length;

  const visibleProjects = useMemo(() => {
    return projects.filter((p) => {
      if (!matchesStage(p.status, stageFilter)) return false;
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      return true;
    });
  }, [projects, stageFilter, categoryFilter]);

  return (
    <div className="space-y-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-3 border-b border-link-border">
        <div className="min-w-0">
          <h1 className="link-page-title">Research &amp; Innovation Center</h1>
          <p className="link-meta mt-1">
            Cooperative research pipeline, structured study briefs, survey instruments, and descriptive dataset analysis.
          </p>
        </div>
        {hasPermission('research.write') && (
          <div className="flex items-center gap-2 shrink-0">
            <button type="button" onClick={() => setCreateOpen(true)} className={primaryBtnClass}>
              <Plus className="w-3.5 h-3.5" />
              <span>Register Study</span>
            </button>
          </div>
        )}
      </header>

      {error && <ErrorBanner message={error} onRetry={load} />}

      {/* 4-Stage Interactive Research Pipeline Strip */}
      <MetricLedger
        ariaLabel="Research pipeline stages"
        items={[
          {
            id: 'proposal',
            label: '01 · Proposal & Intake',
            value: proposalCount,
            hint: 'Registered & drafting',
            active: stageFilter === 'proposal',
            onClick: () => setStageFilter((cur) => (cur === 'proposal' ? 'all' : 'proposal')),
          },
          {
            id: 'fieldwork',
            label: '02 · Approved & Fieldwork',
            value: fieldworkCount,
            hint: 'Active data collection',
            tone: fieldworkCount > 0 ? 'accent' : 'default',
            active: stageFilter === 'fieldwork',
            onClick: () => setStageFilter((cur) => (cur === 'fieldwork' ? 'all' : 'fieldwork')),
          },
          {
            id: 'analysis',
            label: '03 · Statistical Analysis',
            value: analysisCount,
            hint: 'Validation & review',
            tone: analysisCount > 0 ? 'warning' : 'default',
            active: stageFilter === 'analysis',
            onClick: () => setStageFilter((cur) => (cur === 'analysis' ? 'all' : 'analysis')),
          },
          {
            id: 'completed',
            label: '04 · Completed & Archived',
            value: completedCount,
            hint: 'Published repository',
            active: stageFilter === 'completed',
            onClick: () => setStageFilter((cur) => (cur === 'completed' ? 'all' : 'completed')),
          },
        ]}
      />

      <section className="bg-link-surface border border-link-border rounded-md overflow-hidden">
        <div className="px-4 pt-1 bg-link-surface">
          <UnderlineTabs
            ariaLabel="Research category filter"
            activeTab={categoryFilter}
            onChange={setCategoryFilter}
            tabs={[
              { id: 'all', label: 'All Initiatives', count: projects.length },
              {
                id: 'research',
                label: 'Research Studies',
                count: projects.filter((p) => p.category === 'research').length,
              },
              {
                id: 'innovation',
                label: 'Innovation Proposals',
                count: projects.filter((p) => p.category === 'innovation').length,
              },
            ]}
            rightSlot={
              stageFilter !== 'all' ? (
                <button
                  type="button"
                  onClick={() => setStageFilter('all')}
                  className="text-[12px] font-medium text-link-deep hover:underline"
                >
                  Clear stage filter
                </button>
              ) : undefined
            }
          />
        </div>

        <div className="px-4 py-2.5 border-b border-link-border bg-link-surface-alt flex flex-wrap items-center justify-between gap-2.5">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-3.5 h-3.5 text-link-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search research projects or codes..."
              aria-label="Search research projects"
              className={`${inputClass} pl-8 py-1.5`}
            />
          </div>
          <span className="font-mono text-[12px] text-link-text-muted tabular-nums">
            {visibleProjects.length} of {projects.length} shown
          </span>
        </div>

        {loading ? (
          <div className="p-4">
            <LoadingRows rows={4} />
          </div>
        ) : visibleProjects.length === 0 ? (
          <div className="p-6">
            <EmptyState
              title="No matching research initiatives"
              description="Register a formal research study or innovation proposal, or adjust the active pipeline filter."
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-link-border bg-link-canvas text-[12px] font-medium text-link-text-muted">
                  <th className="py-2 pl-4 pr-3 font-medium">Code</th>
                  <th className="py-2 px-3 font-medium">Initiative &amp; Unit</th>
                  <th className="py-2 px-3 font-medium">Category</th>
                  <th className="py-2 px-3 font-medium">Lead Researcher</th>
                  <th className="py-2 px-3 font-medium text-right">Surveys</th>
                  <th className="py-2 px-3 font-medium text-right">Datasets</th>
                  <th className="py-2 px-3 font-medium">Timeline</th>
                  <th className="py-2 pl-3 pr-4 font-medium">Stage</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-link-border-subtle text-[13px]">
                {visibleProjects.map((p) => (
                  <tr
                    key={p.id}
                    onClick={() => onNavigate(`/research/${p.id}`)}
                    className="hover:bg-link-surface-hover cursor-pointer transition-colors"
                  >
                    <td className="py-2.5 pl-4 pr-3 font-mono text-[12px] text-link-text-muted whitespace-nowrap">
                      {p.project_code}
                    </td>
                    <td className="py-2.5 px-3 min-w-[220px]">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onNavigate(`/research/${p.id}`);
                        }}
                        className="font-medium text-link-text-strong hover:text-link-deep hover:underline text-left block leading-snug"
                      >
                        {p.title}
                      </button>
                      <span className="text-[12px] text-link-text-muted">{p.department_name}</span>
                    </td>
                    <td className="py-2.5 px-3 text-[12px] text-link-text capitalize whitespace-nowrap">
                      {p.category}
                    </td>
                    <td className="py-2.5 px-3 text-[13px] text-link-text whitespace-nowrap">
                      {p.lead_researcher_name}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[12px] text-link-text-strong tabular-nums">
                      {p.survey_count}
                    </td>
                    <td className="py-2.5 px-3 text-right font-mono text-[12px] text-link-text-strong tabular-nums">
                      {p.dataset_count}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-[12px] text-link-text-muted tabular-nums whitespace-nowrap">
                      {p.target_end_date ? formatDate(p.target_end_date) : '—'}
                    </td>
                    <td className="py-2.5 pl-3 pr-4 whitespace-nowrap">
                      <StatusDot status={p.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Register Research / Innovation Project" maxWidth="max-w-3xl">
        <form onSubmit={handleCreate} className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          <div className="md:col-span-2">
            <label className={labelClass}>Title</label>
            <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Category</label>
            <select value={category} onChange={(e) => setCategory(e.target.value as typeof category)} className={inputClass}>
              <option value="research">Cooperative Research Study</option>
              <option value="innovation">Innovation Proposal</option>
            </select>
          </div>
          <div>
            <label className={labelClass}>Research Objectives</label>
            <textarea rows={2} value={objectives} onChange={(e) => setObjectives(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Research Questions</label>
            <textarea rows={2} value={researchQuestions} onChange={(e) => setResearchQuestions(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Scope &amp; Limitations</label>
            <textarea rows={2} value={scopeLimitations} onChange={(e) => setScopeLimitations(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Methodology</label>
            <textarea rows={2} value={methodology} onChange={(e) => setMethodology(e.target.value)} className={inputClass} />
          </div>
          <div className="md:col-span-2 flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setCreateOpen(false)} className={secondaryBtnClass}>Cancel</button>
            <button type="submit" className={primaryBtnClass}>Register Project</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

interface DatasetStat {
  column: string;
  dataType: 'numeric' | 'categorical';
  nonNullCount: number;
  missingCount: number;
  mean?: number;
  median?: number;
  min?: number;
  max?: number;
  stdDev?: number;
  topValues?: Array<{ value: string; count: number }>;
}

export function ResearchDetailPage({
  researchId,
  onNavigate,
}: {
  researchId: number;
  onNavigate: (path: string) => void;
}) {
  const { hasPermission } = useAuth();
  const [data, setData] = useState<{
    project: {
      id: number;
      project_code: string;
      title: string;
      category: string;
      status: string;
      objectives: string;
      research_questions: string;
      scope_limitations: string;
      methodology: string;
      executive_summary: string;
      findings: string;
      recommendations: string;
      lead_researcher_name: string;
      department_name: string;
    };
    surveys: Array<{
      id: number;
      title: string;
      status: string;
      target_respondents: number;
      response_count: number;
      questions: Array<{ id: number; question_text: string; question_type: string; options_json: string }>;
    }>;
    datasets: Array<{
      id: number;
      name: string;
      source_type: string;
      row_count: number;
      validation_summary_json: string;
      created_at: string;
    }>;
    methodologicalNote: string;
  } | null>(null);

  const [tab, setTab] = useState<'proposal' | 'surveys' | 'datasets' | 'report'>('proposal');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Report / Findings edit state
  const [execSummary, setExecSummary] = useState('');
  const [findings, setFindings] = useState('');
  const [recommendations, setRecommendations] = useState('');
  const [statusVal, setStatusVal] = useState('');

  // Survey builder modal
  const [surveyOpen, setSurveyOpen] = useState(false);
  const [surveyTitle, setSurveyTitle] = useState('');
  const [surveyQuestionsText, setSurveyQuestionsText] = useState('Satisfaction Rating (1-5)\nPrimary Feedback');

  // Survey response modal
  const [respSurvey, setRespSurvey] = useState<NonNullable<typeof data>['surveys'][number] | null>(null);
  const [respondentRef, setRespondentRef] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});

  // Dataset upload
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [datasetName, setDatasetName] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiGet<NonNullable<typeof data>>(`/api/research/${researchId}`);
      setData(res);
      setExecSummary(res.project.executive_summary || '');
      setFindings(res.project.findings || '');
      setRecommendations(res.project.recommendations || '');
      setStatusVal(res.project.status);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load research project.');
    } finally {
      setLoading(false);
    }
  }, [researchId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleSaveReport = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiPatch(`/api/research/${researchId}`, {
        status: statusVal,
        executiveSummary: execSummary,
        findings,
        recommendations,
      });
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to save research report.');
    }
  };

  const handleCreateSurvey = async (e: React.FormEvent) => {
    e.preventDefault();
    const qs = surveyQuestionsText
      .split('\n')
      .map((q) => q.trim())
      .filter(Boolean)
      .map((q) => ({
        questionText: q,
        questionType: q.toLowerCase().includes('rating') ? 'rating' : 'text',
      }));
    await apiPost(`/api/research/${researchId}/surveys`, {
      title: surveyTitle,
      questions: qs,
    });
    setSurveyOpen(false);
    setSurveyTitle('');
    await load();
  };

  const handleSubmitSurveyResponse = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!respSurvey) return;
    await apiPost(`/api/research/surveys/${respSurvey.id}/responses`, {
      respondentRef,
      answers,
    });
    setRespSurvey(null);
    setRespondentRef('');
    setAnswers({});
    await load();
  };

  const handleMaterializeSurvey = async (surveyId: number) => {
    await apiPost(`/api/research/${researchId}/surveys/${surveyId}/materialize-dataset`, {});
    setTab('datasets');
    await load();
  };

  const handleUploadDataset = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile) return;
    const fd = new FormData();
    fd.append('file', uploadFile);
    fd.append('name', datasetName || uploadFile.name);
    await apiPost(`/api/research/${researchId}/datasets/upload`, fd);
    setUploadFile(null);
    setDatasetName('');
    await load();
  };

  if (loading) return <LoadingRows rows={6} />;
  if (error && !data) return <ErrorBanner message={error} onRetry={load} />;
  if (!data) return null;

  const p = data.project;

  const researchSteps = [
    { key: 'registered', label: 'Registered' },
    { key: 'proposal', label: 'Proposal' },
    { key: 'approved', label: 'Approved' },
    { key: 'data_collection', label: 'Data Collection' },
    { key: 'analysis', label: 'Analysis' },
    { key: 'completed', label: 'Completed' },
  ];
  const researchStepIdxMap: Record<string, number> = {
    registered: 0,
    proposal: 1,
    approved: 2,
    data_collection: 3,
    analysis: 4,
    completed: 5,
    archived: 5,
  };
  const researchStepIdx = researchStepIdxMap[p.status] ?? 0;

  return (
    <div className="space-y-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-3 border-b border-link-border">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-1.5 text-[12px] text-link-text-muted mb-1">
            <button
              type="button"
              onClick={() => onNavigate('/research')}
              className="inline-flex items-center gap-1 hover:text-link-text-strong transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Research</span>
            </button>
            <span aria-hidden="true">/</span>
            <span className="font-mono font-semibold text-link-deep">{p.project_code}</span>
            <span aria-hidden="true">·</span>
            <span>{p.department_name}</span>
            <span aria-hidden="true">·</span>
            <span className="capitalize">{p.category}</span>
          </div>
          <h1 className="link-page-title">{p.title}</h1>
          <p className="link-meta mt-0.5">Lead Researcher: {p.lead_researcher_name}</p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <StatusDot status={p.status} />
        </div>
      </header>

      {error && <ErrorBanner message={error} />}

      <div className="bg-link-surface border border-link-border rounded-md px-5 py-3">
        <WorkflowStepper steps={researchSteps} currentIndex={researchStepIdx} />
      </div>

      <div className="flex items-start gap-2.5 px-4 py-2.5 rounded-md bg-link-surface-alt border border-link-border text-[12px] text-link-text">
        <Info className="w-3.5 h-3.5 text-link-deep shrink-0 mt-0.5" />
        <span className="leading-relaxed">{data.methodologicalNote}</span>
      </div>

      <section className="bg-link-surface border border-link-border rounded-md overflow-hidden">
        <div className="px-4 pt-1 bg-link-surface">
          <UnderlineTabs
            ariaLabel="Research study sections"
            activeTab={tab}
            onChange={setTab}
            tabs={[
              { id: 'proposal', label: 'Proposal & Methodology' },
              { id: 'surveys', label: 'Surveys', count: data.surveys.length },
              { id: 'datasets', label: 'Datasets & Analysis', count: data.datasets.length },
              { id: 'report', label: 'Findings & Report' },
            ]}
          />
        </div>

        {tab === 'proposal' && (
          <SplitWorkspace
            ratio="65-35"
            className="border-0 rounded-none"
            primary={
              <div className="divide-y divide-link-border-subtle">
                <section className="p-5">
                  <h2 className="link-section-title mb-2">Research Objectives</h2>
                  <p className="text-[13px] text-link-text leading-relaxed whitespace-pre-line">
                    {p.objectives || 'Not specified.'}
                  </p>
                </section>
                <section className="p-5">
                  <h2 className="link-section-title mb-2">Research Questions</h2>
                  <p className="text-[13px] text-link-text leading-relaxed whitespace-pre-line">
                    {p.research_questions || 'Not specified.'}
                  </p>
                </section>
                <section className="p-5">
                  <h2 className="link-section-title mb-2">Methodology</h2>
                  <p className="text-[13px] text-link-text leading-relaxed whitespace-pre-line">
                    {p.methodology || 'Not specified.'}
                  </p>
                </section>
                <section className="p-5">
                  <h2 className="link-section-title mb-2">Scope &amp; Limitations</h2>
                  <p className="text-[13px] text-link-text leading-relaxed whitespace-pre-line">
                    {p.scope_limitations || 'Not specified.'}
                  </p>
                </section>
              </div>
            }
            secondary={
              <div className="p-5 space-y-4">
                <h2 className="link-section-title">Study Governance Sheet</h2>
                <dl className="space-y-2.5 text-[12px]">
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-link-text-muted">Code</dt>
                    <dd className="font-mono font-semibold text-link-text-strong">{p.project_code}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-link-text-muted">Stage</dt>
                    <dd><StatusDot status={p.status} /></dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-link-text-muted">Category</dt>
                    <dd className="capitalize text-link-text-strong font-medium">{p.category}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-link-text-muted">Lead Researcher</dt>
                    <dd className="text-link-text-strong text-right">{p.lead_researcher_name}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-link-text-muted">Unit</dt>
                    <dd className="text-link-text-strong text-right">{p.department_name}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-link-border">
                    <dt className="text-link-text-muted">Questionnaires</dt>
                    <dd className="font-mono text-link-text-strong tabular-nums">{data.surveys.length}</dd>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <dt className="text-link-text-muted">Datasets</dt>
                    <dd className="font-mono text-link-text-strong tabular-nums">{data.datasets.length}</dd>
                  </div>
                </dl>
              </div>
            }
          />
        )}

        {tab === 'surveys' && (
          <div>
            <div className="px-5 py-3 border-b border-link-border bg-link-surface-alt flex flex-wrap items-center justify-between gap-2">
              <h2 className="link-section-title">Questionnaires &amp; Respondent Tracking</h2>
              {hasPermission('research.write') && (
                <button type="button" onClick={() => setSurveyOpen(true)} className={primaryBtnClass}>
                  <Plus className="w-3.5 h-3.5" />
                  <span>Build Survey</span>
                </button>
              )}
            </div>
            {data.surveys.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No surveys created"
                  description="Build a structured questionnaire to collect and tabulate respondent data."
                />
              </div>
            ) : (
              <div className="divide-y divide-link-border-subtle">
                {data.surveys.map((s) => {
                  const respPct =
                    s.target_respondents > 0
                      ? Math.min(100, Math.round((s.response_count / s.target_respondents) * 100))
                      : 0;
                  return (
                    <div key={s.id} className="p-5 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div>
                          <h3 className="text-[14px] font-semibold text-link-text-strong">{s.title}</h3>
                          <p className="text-[12px] text-link-text-muted font-mono tabular-nums mt-0.5">
                            {s.response_count} / {s.target_respondents} responses ({respPct}%) · {s.questions.length} questions
                          </p>
                        </div>
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setRespSurvey(s);
                              setAnswers({});
                            }}
                            className={secondaryBtnClass}
                          >
                            Record Response
                          </button>
                          {s.response_count > 0 && hasPermission('research.write') && (
                            <button
                              type="button"
                              onClick={() => handleMaterializeSurvey(s.id)}
                              className={primaryBtnClass}
                            >
                              Compile to Dataset
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="h-1.5 rounded-full bg-link-border overflow-hidden max-w-xl">
                        <div
                          className="h-full bg-link-accent-bg transition-[width] duration-300"
                          style={{ width: `${respPct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {tab === 'datasets' && (
          <div className="divide-y divide-link-border">
            {hasPermission('research.write') && (
              <div className="p-5 bg-link-surface-alt">
                <h2 className="link-section-title mb-3">Import Spreadsheet Dataset (.csv, .xlsx)</h2>
                <form onSubmit={handleUploadDataset} className="flex flex-wrap items-end gap-3">
                  <div className="w-full sm:w-64">
                    <label className={labelClass}>Dataset Name</label>
                    <input
                      type="text"
                      value={datasetName}
                      onChange={(e) => setDatasetName(e.target.value)}
                      placeholder="Optional label..."
                      className={inputClass}
                    />
                  </div>
                  <div className="w-full sm:w-64">
                    <label className={labelClass}>Spreadsheet File</label>
                    <input
                      type="file"
                      accept=".csv,.xlsx,.xls"
                      required
                      onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                      className="text-xs w-full"
                    />
                  </div>
                  <button type="submit" className={primaryBtnClass}>
                    <Upload className="w-3.5 h-3.5" />
                    <span>Import &amp; Validate</span>
                  </button>
                </form>
              </div>
            )}

            {data.datasets.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No datasets imported"
                  description="Upload a CSV/Excel workbook or compile survey responses to compute descriptive statistics."
                />
              </div>
            ) : (
              data.datasets.map((ds) => {
                const summary = JSON.parse(ds.validation_summary_json || '{}') as {
                  totalRows?: number;
                  duplicateRows?: number;
                  columnsWithMissing?: number;
                  statistics?: DatasetStat[];
                };
                return (
                  <div key={ds.id} className="p-5 space-y-4">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 pb-2 border-b border-link-border-subtle">
                      <h3 className="link-section-title">{ds.name}</h3>
                      <p className="font-mono text-[12px] text-link-text-muted tabular-nums">
                        {ds.source_type.toUpperCase()} · {ds.row_count} rows · {summary.duplicateRows ?? 0} duplicates · {summary.columnsWithMissing ?? 0} cols w/ missing
                      </p>
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      {(summary.statistics || []).map((st) => (
                        <div key={st.column} className="p-3.5 rounded-md border border-link-border bg-link-surface-alt text-[12px] space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-link-text-strong">{st.column}</span>
                            <span className="font-mono text-[11px] text-link-text-muted tabular-nums">
                              {st.dataType} · n={st.nonNullCount} · missing={st.missingCount}
                            </span>
                          </div>
                          {st.dataType === 'numeric' ? (
                            <div className="grid grid-cols-5 gap-2 font-mono tabular-nums text-[12px] pt-1 border-t border-link-border-subtle">
                              <div><span className="text-[11px] font-sans text-link-text-muted block">Mean</span>{st.mean}</div>
                              <div><span className="text-[11px] font-sans text-link-text-muted block">Median</span>{st.median}</div>
                              <div><span className="text-[11px] font-sans text-link-text-muted block">Min</span>{st.min}</div>
                              <div><span className="text-[11px] font-sans text-link-text-muted block">Max</span>{st.max}</div>
                              <div><span className="text-[11px] font-sans text-link-text-muted block">StdDev</span>{st.stdDev}</div>
                            </div>
                          ) : (
                            <div className="space-y-1.5 pt-1 border-t border-link-border-subtle">
                              {(st.topValues || []).map((tv) => {
                                const pct = st.nonNullCount > 0 ? Math.round((tv.count / st.nonNullCount) * 100) : 0;
                                return (
                                  <div key={tv.value}>
                                    <div className="flex justify-between text-[12px]">
                                      <span className="truncate text-link-text">{tv.value}</span>
                                      <span className="font-mono tabular-nums text-link-text-strong">{tv.count} ({pct}%)</span>
                                    </div>
                                    <div className="h-1.5 bg-link-border rounded-full overflow-hidden mt-0.5">
                                      <div className="h-full bg-link-green" style={{ width: `${pct}%` }} />
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {tab === 'report' && (
          <form onSubmit={handleSaveReport} className="p-5 space-y-4 max-w-3xl">
            <div className="w-full sm:w-64">
              <label className={labelClass}>Project Stage</label>
              <select value={statusVal} onChange={(e) => setStatusVal(e.target.value)} className={inputClass}>
                <option value="registered">Registered</option>
                <option value="proposal">Proposal</option>
                {hasPermission('research.approve') && <option value="approved">Approved</option>}
                <option value="data_collection">Data Collection</option>
                <option value="analysis">Analysis</option>
                <option value="completed">Completed</option>
                <option value="archived">Archived</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Executive Summary</label>
              <textarea rows={3} value={execSummary} onChange={(e) => setExecSummary(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Validated Research Findings</label>
              <textarea rows={4} value={findings} onChange={(e) => setFindings(e.target.value)} className={inputClass} />
            </div>
            <div>
              <label className={labelClass}>Recommendations</label>
              <textarea rows={3} value={recommendations} onChange={(e) => setRecommendations(e.target.value)} className={inputClass} />
            </div>
            {hasPermission('research.write') && (
              <div className="pt-2 border-t border-link-border-subtle">
                <button type="submit" className={primaryBtnClass}>Save Research Report</button>
              </div>
            )}
          </form>
        )}
      </section>

      <Modal open={surveyOpen} onClose={() => setSurveyOpen(false)} title="Create Research Survey" maxWidth="max-w-2xl">
        <form onSubmit={handleCreateSurvey} className="space-y-3.5">
          <div>
            <label className={labelClass}>Survey Title</label>
            <input type="text" required value={surveyTitle} onChange={(e) => setSurveyTitle(e.target.value)} className={inputClass} />
          </div>
          <div>
            <label className={labelClass}>Questions (one per line)</label>
            <textarea rows={5} required value={surveyQuestionsText} onChange={(e) => setSurveyQuestionsText(e.target.value)} className={inputClass} />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setSurveyOpen(false)} className={secondaryBtnClass}>Cancel</button>
            <button type="submit" className={primaryBtnClass}>Create Survey</button>
          </div>
        </form>
      </Modal>

      <Modal
        open={Boolean(respSurvey)}
        onClose={() => setRespSurvey(null)}
        title={`Record Survey Response — ${respSurvey?.title || ''}`}
        maxWidth="max-w-3xl"
      >
        <form onSubmit={handleSubmitSurveyResponse} className="space-y-3.5">
          <div>
            <label className={labelClass}>Respondent Reference (Code / Anonymized ID)</label>
            <input type="text" required value={respondentRef} onChange={(e) => setRespondentRef(e.target.value)} className={inputClass} placeholder="RESP-001" />
          </div>
          {respSurvey?.questions.map((q) => (
            <div key={q.id}>
              <label className={labelClass}>{q.question_text}</label>
              <input
                type={q.question_type === 'rating' || q.question_type === 'number' ? 'number' : 'text'}
                required
                value={answers[String(q.id)] || ''}
                onChange={(e) => setAnswers((prev) => ({ ...prev, [String(q.id)]: e.target.value }))}
                className={inputClass}
              />
            </div>
          ))}
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setRespSurvey(null)} className={secondaryBtnClass}>Cancel</button>
            <button type="submit" className={primaryBtnClass}>Submit Response</button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
