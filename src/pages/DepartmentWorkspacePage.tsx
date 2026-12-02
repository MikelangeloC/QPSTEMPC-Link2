import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowLeftRight,
  ArrowUpRight,
  BookOpen,
  Building2,
  Calendar,
  CheckSquare,
  ClipboardList,
  FileText,
  FlaskConical,
  HardDrive,
  Info,
  Landmark,
  Megaphone,
  MessageSquare,
  Package,
  Plus,
  ShieldAlert,
  Users,
  Wallet,
  Wrench,
} from 'lucide-react';
import { ApiError, apiGet, apiPatch, apiPost } from '../lib/api.ts';
import { useAuth } from '../context/AuthContext.tsx';
import type { Department, InterdeptRequest, TaskItem } from '../types/domain.ts';
import {
  DeadlineLabel,
  EmptyState,
  ErrorBanner,
  formatDate,
  formatDateTime,
  inputClass,
  labelClass,
  LoadingRows,
  MetricLedger,
  type MetricLedgerItem,
  Modal,
  primaryBtnClass,
  PriorityText,
  secondaryBtnClass,
  SlideOverInspector,
  SplitWorkspace,
  StatusDot,
  UnderlineTabs,
} from '../components/ui/Primitives.tsx';

interface DeptProfile {
  icon: React.ComponentType<{ className?: string }>;
  focusLabel: string;
  primaryTabLabel: string;
  boundaryNote?: string;
  recordTypes: string[];
}

const DEPT_RECORD_TEMPLATES: Record<string, DeptProfile> = {
  MKT: {
    icon: Megaphone,
    focusLabel: 'Member Outreach, Campaigns & Brand Communications',
    primaryTabLabel: 'Campaigns & Records',
    recordTypes: ['Campaign', 'Promotion', 'Content Plan', 'Member Outreach Activity'],
  },
  LON: {
    icon: Landmark,
    focusLabel: 'Loan Documentation Coordination & Follow-up',
    primaryTabLabel: 'Coordination Queue',
    boundaryNote:
      'Boundary Notice: QPSTEMPC LINK coordinates internal loan documentation and follow-ups without duplicating or replacing the cooperative core loan-processing engine.',
    recordTypes: ['Loan Application Coordination', 'Document Follow-up', 'Collateral Verification Coordination'],
  },
  COL: {
    icon: Wallet,
    focusLabel: 'Collections, Remittance Coordination & Reconciliation',
    primaryTabLabel: 'Collections Queue',
    recordTypes: ['Collection Assignment', 'Remittance Coordination', 'Reconciliation Request', 'Unresolved Concern'],
  },
  ACC: {
    icon: ClipboardList,
    focusLabel: 'Financial Document Coordination & Audit Support',
    primaryTabLabel: 'Financial Coordination',
    boundaryNote:
      'Boundary Notice: Accounting workspace tracks internal financial document coordination and reconciliation tasks without altering core general ledger authority.',
    recordTypes: ['Financial Document Coordination', 'Reconciliation Assignment', 'Audit Schedule Support'],
  },
  MEM: {
    icon: Users,
    focusLabel: 'Membership Registration, Records & Member Support',
    primaryTabLabel: 'Membership Queue',
    recordTypes: ['Registration Request', 'Member Record Update', 'Member Concern Coordination'],
  },
  HRC: {
    icon: BookOpen,
    focusLabel: 'Human Resources, Training & Institutional Compliance',
    primaryTabLabel: 'HR & Compliance',
    boundaryNote:
      'Boundary Notice: Respects HR’s established performance assessment process and does not silently duplicate formal appraisal records.',
    recordTypes: ['Training Record', 'Compliance Activity', 'Policy Coordination', 'Personnel Workflow'],
  },
  MIS: {
    icon: HardDrive,
    focusLabel: 'IT Infrastructure, Service Desk & Systems Reliability',
    primaryTabLabel: 'IT Systems & Tickets',
    recordTypes: ['IT Service Ticket', 'Technical Incident', 'System Maintenance Log'],
  },
  SAT: {
    icon: Building2,
    focusLabel: 'Satellite Branch Operations & Headquarters Coordination',
    primaryTabLabel: 'Branch Operations',
    recordTypes: ['Branch Operational Log', 'Branch Accomplishment Report', 'HQ Coordination'],
  },
  CRK: {
    icon: ShieldAlert,
    focusLabel: 'Credit Risk Registers & Assessment Research',
    primaryTabLabel: 'Risk Registers',
    boundaryNote:
      'Boundary Notice: Credit Risk workspace supports risk registers and assessment research without automating or overriding formal credit approval authority.',
    recordTypes: ['Risk Register Entry', 'Credit Risk Research Coordination', 'Assessment Assignment'],
  },
  RNI: {
    icon: FlaskConical,
    focusLabel: 'Institutional Research, Surveys & Cooperative Innovation',
    primaryTabLabel: 'Research & Records',
    recordTypes: ['Innovation Proposal', 'Research Assignment', 'Survey Fieldwork'],
  },
  MNT: {
    icon: Wrench,
    focusLabel: 'Facility Maintenance, Work Orders & Equipment Care',
    primaryTabLabel: 'Equipment & Work Orders',
    recordTypes: ['Work Order', 'Facility Inspection', 'Preventive Maintenance'],
  },
  SUP: {
    icon: Package,
    focusLabel: 'Supplies Inventory, Procurement & Departmental Issuance',
    primaryTabLabel: 'Supplies Inventory',
    recordTypes: ['Procurement Coordination', 'Replenishment Request', 'Stock Audit'],
  },
};

interface DeptRecordRow {
  id: number;
  record_code: string;
  record_type: string;
  title: string;
  summary: string;
  status: string;
  priority: string;
  owner_name: string;
  due_date?: string;
  reference_code?: string;
  updated_at: string;
}

interface WorkspaceData {
  department: Department;
  isScopedOverview?: boolean;
  kpis: {
    memberCount: number;
    openTasksCount: number;
    completedTasksCount: number;
    overdueTasksCount: number;
    pendingIncomingCount: number;
    recordsCount: number;
  };
  members: Array<{
    id: number;
    employee_code: string;
    full_name: string;
    position_title?: string;
    role_name: string;
  }>;
  tasks: TaskItem[];
  incomingRequests: InterdeptRequest[];
  outgoingRequests: InterdeptRequest[];
  records: DeptRecordRow[];
  documents: Array<{
    id: number;
    doc_code: string;
    title: string;
    category: string;
    status: string;
    owner_name: string;
  }>;
  meetings: Array<{
    id: number;
    meeting_code: string;
    title: string;
    scheduled_start: string;
    status: string;
  }>;
  channel?: { id: number; name: string };
  discussions: Array<{ id: number; sender_name: string; body: string; created_at: string }>;
  specialized: {
    suppliesItems: Array<{
      id: number;
      sku: string;
      name: string;
      category: string;
      unit: string;
      current_stock: number;
      reorder_level: number;
      status: string;
    }>;
    suppliesMovements: Array<{
      id: number;
      sku: string;
      item_name: string;
      movement_type: string;
      quantity: number;
      department_name?: string;
      created_at: string;
    }>;
    misAssets: Array<{
      id: number;
      asset_tag: string;
      name: string;
      asset_type: string;
      status: string;
      uptime_pct: number;
      department_name?: string;
    }>;
    maintenanceEquipment: Array<{
      id: number;
      equipment_code: string;
      name: string;
      category: string;
      location: string;
      condition_status: string;
      next_service_date?: string;
    }>;
  };
}

type WorkspaceTab = 'operations' | 'tasks' | 'requests' | 'docs_channel' | 'team';

export function DepartmentWorkspacePage({
  departmentId,
  onNavigate,
}: {
  departmentId: number;
  onNavigate: (path: string) => void;
}) {
  const { hasPermission } = useAuth();
  const [data, setData] = useState<WorkspaceData | null>(null);
  const [allDepartments, setAllDepartments] = useState<Department[]>([]);
  const [tab, setTab] = useState<WorkspaceTab>('operations');
  const [recordTypeFilter, setRecordTypeFilter] = useState<string>('all');
  const [inspectedRecord, setInspectedRecord] = useState<DeptRecordRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Create operational record modal
  const [recOpen, setRecOpen] = useState(false);
  const [recType, setRecType] = useState('');
  const [recTitle, setRecTitle] = useState('');
  const [recSummary, setRecSummary] = useState('');
  const [recPriority, setRecPriority] = useState<'low' | 'medium' | 'high' | 'critical'>('medium');
  const [recRef, setRecRef] = useState('');

  // Quick discussion message
  const [msgText, setMsgText] = useState('');

  // Specialized modals
  const [supplyItemOpen, setSupplyItemOpen] = useState(false);
  const [supplySku, setSupplySku] = useState('');
  const [supplyName, setSupplyName] = useState('');
  const [supplyCat, setSupplyCat] = useState('Office Supplies');
  const [supplyStock, setSupplyStock] = useState('25');

  const [moveOpen, setMoveOpen] = useState(false);
  const [moveItemId, setMoveItemId] = useState('');
  const [moveType, setMoveType] = useState<'issuance' | 'replenishment'>('issuance');
  const [moveQty, setMoveQty] = useState('1');

  const [misAssetOpen, setMisAssetOpen] = useState(false);
  const [assetTag, setAssetTag] = useState('');
  const [assetName, setAssetName] = useState('');
  const [assetType, setAssetType] = useState<'hardware' | 'software' | 'network' | 'service'>('hardware');

  const [equipOpen, setEquipOpen] = useState(false);
  const [equipCode, setEquipCode] = useState('');
  const [equipName, setEquipName] = useState('');
  const [equipLoc, setEquipLoc] = useState('Main Office');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiGet<WorkspaceData>(`/api/departments/${departmentId}/workspace`);
      setData(res);
      const tmpl = DEPT_RECORD_TEMPLATES[res.department.code];
      setRecType(tmpl?.recordTypes[0] || 'Operational Record');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load department workspace.');
    } finally {
      setLoading(false);
    }
  }, [departmentId]);

  useEffect(() => {
    setTab('operations');
    setRecordTypeFilter('all');
    setInspectedRecord(null);
    load();
  }, [load]);

  // Load authorized department directory for inline Unit Switcher
  useEffect(() => {
    if (!hasPermission('org.view')) return;
    let active = true;
    apiGet<{ departments: Department[] }>('/api/org/departments')
      .then((res) => {
        if (active) setAllDepartments(res.departments || []);
      })
      .catch(() => {
        // Silently ignore if user does not have full directory access
      });
    return () => {
      active = false;
    };
  }, [hasPermission]);

  const handleCreateRecord = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiPost(`/api/departments/${departmentId}/records`, {
        recordType: recType,
        title: recTitle,
        summary: recSummary,
        priority: recPriority,
        referenceCode: recRef,
      });
      setRecOpen(false);
      setRecTitle('');
      setRecSummary('');
      setRecRef('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create record.');
    }
  };

  const handleUpdateRecordStatus = async (recordId: number, status: string) => {
    try {
      await apiPatch(`/api/departments/${departmentId}/records/${recordId}`, { status });
      setInspectedRecord((prev) => (prev && prev.id === recordId ? { ...prev, status } : prev));
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update record status.');
    }
  };

  const handleSendDiscussion = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!data?.channel || !msgText.trim()) return;
    try {
      await apiPost(`/api/collab/channels/${data.channel.id}/messages`, { body: msgText.trim() });
      setMsgText('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to post channel message.');
    }
  };

  const handleCreateSupplyItem = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiPost('/api/departments/supplies/items', {
        sku: supplySku,
        name: supplyName,
        category: supplyCat,
        currentStock: Number(supplyStock),
      });
      setSupplyItemOpen(false);
      setSupplySku('');
      setSupplyName('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to create supply item.');
    }
  };

  const handleSupplyMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiPost('/api/departments/supplies/movements', {
        itemId: Number(moveItemId),
        movementType: moveType,
        quantity: Number(moveQty),
      });
      setMoveOpen(false);
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to record inventory movement.');
    }
  };

  const handleCreateMisAsset = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiPost('/api/departments/mis/assets', {
        assetTag,
        name: assetName,
        assetType,
        departmentId,
      });
      setMisAssetOpen(false);
      setAssetTag('');
      setAssetName('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to register IT asset.');
    }
  };

  const handleCreateEquipment = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiPost('/api/departments/maintenance/equipment', {
        equipmentCode: equipCode,
        name: equipName,
        category: 'Facility Equipment',
        location: equipLoc,
        nextServiceDate: new Date(Date.now() + 90 * 86400_000).toISOString().slice(0, 10),
      });
      setEquipOpen(false);
      setEquipCode('');
      setEquipName('');
      await load();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to register equipment.');
    }
  };

  const openTaskCountByEmployee = useMemo(() => {
    const map = new Map<number, number>();
    if (!data) return map;
    for (const t of data.tasks) {
      if (t.assignee_id && !['completed', 'cancelled', 'closed'].includes(t.status)) {
        map.set(t.assignee_id, (map.get(t.assignee_id) || 0) + 1);
      }
    }
    return map;
  }, [data]);

  if (loading) return <LoadingRows variant="dashboard" />;
  if (error && !data) return <ErrorBanner message={error} onRetry={load} />;
  if (!data) return null;

  const dept = data.department;
  const tmpl: DeptProfile = DEPT_RECORD_TEMPLATES[dept.code] || {
    icon: Building2,
    focusLabel: 'Cooperative Operational Unit',
    primaryTabLabel: 'Operations',
    recordTypes: ['Operational Record', 'Coordination Log'],
  };

  const filteredRecords =
    recordTypeFilter === 'all'
      ? data.records
      : data.records.filter((r) => r.record_type === recordTypeFilter);

  // Tailored 4-metric unit health strip (derived strictly from real backend payload)
  const unitMetrics: MetricLedgerItem[] = (() => {
    if (dept.code === 'SUP') {
      const lowStockCount = data.specialized.suppliesItems.filter(
        (it) =>
          it.status === 'low_stock' ||
          it.status === 'out_of_stock' ||
          it.current_stock <= it.reorder_level
      ).length;
      return [
        {
          id: 'skus',
          label: 'Tracked SKUs',
          value: data.specialized.suppliesItems.length,
          hint: `${data.specialized.suppliesMovements.length} recent moves`,
          onClick: () => setTab('operations'),
          active: tab === 'operations',
        },
        {
          id: 'low_stock',
          label: 'Low / Out of Stock',
          value: lowStockCount,
          tone: lowStockCount > 0 ? 'danger' : 'accent',
          hint: lowStockCount > 0 ? 'Reorder needed' : 'Healthy stock',
          onClick: () => setTab('operations'),
        },
        {
          id: 'incoming',
          label: 'Pending Requests',
          value: data.kpis.pendingIncomingCount,
          tone: data.kpis.pendingIncomingCount > 0 ? 'warning' : 'default',
          hint: `${data.incomingRequests.length} incoming`,
          onClick: () => setTab('requests'),
          active: tab === 'requests',
        },
        {
          id: 'open_tasks',
          label: 'Open Unit Tasks',
          value: data.kpis.openTasksCount,
          hint: `${data.kpis.completedTasksCount} closed`,
          onClick: () => setTab('tasks'),
          active: tab === 'tasks',
        },
      ];
    }

    if (dept.code === 'MIS') {
      const degradedCount = data.specialized.misAssets.filter(
        (a) => a.status !== 'operational' || a.uptime_pct < 99
      ).length;
      return [
        {
          id: 'assets',
          label: 'Registered IT Assets',
          value: data.specialized.misAssets.length,
          hint: 'Hardware & services',
          onClick: () => setTab('operations'),
          active: tab === 'operations',
        },
        {
          id: 'degraded',
          label: 'Attention / Degraded',
          value: degradedCount,
          tone: degradedCount > 0 ? 'danger' : 'accent',
          hint: degradedCount > 0 ? 'Check availability' : 'All nominal',
          onClick: () => setTab('operations'),
        },
        {
          id: 'tickets',
          label: 'IT Tickets & Logs',
          value: data.kpis.recordsCount,
          hint: 'Unit records',
          onClick: () => setTab('operations'),
        },
        {
          id: 'open_tasks',
          label: 'Open Tasks',
          value: data.kpis.openTasksCount,
          tone: data.kpis.overdueTasksCount > 0 ? 'warning' : 'default',
          hint:
            data.kpis.overdueTasksCount > 0
              ? `${data.kpis.overdueTasksCount} overdue`
              : `${data.kpis.pendingIncomingCount} incoming req`,
          onClick: () => setTab('tasks'),
          active: tab === 'tasks',
        },
      ];
    }

    if (dept.code === 'MNT') {
      const needsServiceCount = data.specialized.maintenanceEquipment.filter((eq) =>
        ['needs_service', 'out_of_service', 'degraded', 'fair', 'poor'].includes(
          (eq.condition_status || '').toLowerCase()
        )
      ).length;
      return [
        {
          id: 'equipment',
          label: 'Tracked Equipment',
          value: data.specialized.maintenanceEquipment.length,
          hint: 'Facility schedule',
          onClick: () => setTab('operations'),
          active: tab === 'operations',
        },
        {
          id: 'needs_service',
          label: 'Needs Service',
          value: needsServiceCount,
          tone: needsServiceCount > 0 ? 'warning' : 'accent',
          hint: needsServiceCount > 0 ? 'Review condition' : 'Good standing',
          onClick: () => setTab('operations'),
        },
        {
          id: 'work_orders',
          label: 'Work Orders & Logs',
          value: data.kpis.recordsCount,
          hint: 'Unit records',
          onClick: () => setTab('operations'),
        },
        {
          id: 'open_tasks',
          label: 'Open Tasks',
          value: data.kpis.openTasksCount,
          tone: data.kpis.overdueTasksCount > 0 ? 'danger' : 'default',
          hint: `${data.kpis.completedTasksCount} completed`,
          onClick: () => setTab('tasks'),
          active: tab === 'tasks',
        },
      ];
    }

    return [
      {
        id: 'records',
        label: 'Operational Records',
        value: data.kpis.recordsCount,
        hint: `${tmpl.recordTypes.length} unit types`,
        onClick: () => setTab('operations'),
        active: tab === 'operations',
      },
      {
        id: 'open_tasks',
        label: 'Open Tasks',
        value: data.kpis.openTasksCount,
        hint: `${data.kpis.completedTasksCount} completed`,
        onClick: () => setTab('tasks'),
        active: tab === 'tasks',
      },
      {
        id: 'overdue',
        label: 'Overdue Tasks',
        value: data.kpis.overdueTasksCount,
        tone: data.kpis.overdueTasksCount > 0 ? 'danger' : 'accent',
        hint: data.kpis.overdueTasksCount > 0 ? 'Immediate follow-up' : 'On schedule',
        onClick: () => setTab('tasks'),
      },
      {
        id: 'incoming',
        label: 'Pending Incoming',
        value: data.kpis.pendingIncomingCount,
        tone: data.kpis.pendingIncomingCount > 0 ? 'warning' : 'default',
        hint: `${data.outgoingRequests.length} outgoing`,
        onClick: () => setTab('requests'),
        active: tab === 'requests',
      },
    ];
  })();

  const renderRecordsLedger = (title: string, subtitle: string, showLogButton = true) => (
    <div>
      <div className="px-4 py-3 border-b border-link-border flex flex-wrap md:flex-nowrap items-center justify-between gap-3 bg-link-surface-alt">
        <div className="min-w-0 flex-1">
          <h2 className="link-section-title">{title}</h2>
          <p className="link-meta mt-0.5 truncate">{subtitle}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <select
            aria-label="Filter records by type"
            value={recordTypeFilter}
            onChange={(e) => setRecordTypeFilter(e.target.value)}
            className="h-8 px-2.5 text-[12px] bg-link-surface border border-link-border-strong rounded-md text-link-text-strong focus:outline-none focus:border-link-deep"
          >
            <option value="all">All Types ({data.records.length})</option>
            {tmpl.recordTypes.map((rt) => (
              <option key={rt} value={rt}>
                {rt}
              </option>
            ))}
          </select>
          {showLogButton && (
            <button type="button" onClick={() => setRecOpen(true)} className={secondaryBtnClass}>
              <Plus className="w-3.5 h-3.5" />
              <span>Log Record</span>
            </button>
          )}
        </div>
      </div>

      {filteredRecords.length === 0 ? (
        <div className="p-6">
          <EmptyState
            title="No operational records logged"
            description={`Track ${tmpl.recordTypes.join(', ')} entries for ${dept.name}.`}
            action={
              <button type="button" onClick={() => setRecOpen(true)} className={primaryBtnClass}>
                <Plus className="w-3.5 h-3.5" />
                <span>Log First Record</span>
              </button>
            }
          />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[12.5px]">
            <thead>
              <tr className="border-b border-link-border bg-link-surface text-[12px] text-link-text-muted">
                <th className="py-2.5 pl-4 pr-3 font-medium whitespace-nowrap">Code</th>
                <th className="py-2.5 px-3 font-medium whitespace-nowrap">Record & Type</th>
                <th className="py-2.5 px-3 font-medium whitespace-nowrap">Owner</th>
                <th className="py-2.5 px-3 font-medium whitespace-nowrap">Status</th>
                <th className="py-2.5 pl-3 pr-4 font-medium text-right whitespace-nowrap">Update</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-link-border">
              {filteredRecords.map((r) => (
                <tr key={r.id} className="hover:bg-link-surface-hover transition-colors">
                  <td className="py-2.5 pl-4 pr-3 font-mono text-[12px] text-link-text-muted whitespace-nowrap align-top">
                    {r.record_code}
                  </td>
                  <td className="py-2.5 px-3 align-top min-w-[220px]">
                    <button
                      type="button"
                      onClick={() => setInspectedRecord(r)}
                      className="font-medium text-link-text-strong hover:text-link-deep text-left transition-colors"
                    >
                      {r.title}
                    </button>
                    <div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[12px] text-link-text-muted">
                      <span>{r.record_type}</span>
                      {r.reference_code && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono text-[11.5px]">Ref: {r.reference_code}</span>
                        </>
                      )}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap text-link-text align-top">
                    {r.owner_name}
                  </td>
                  <td className="py-2.5 px-3 whitespace-nowrap align-top">
                    <StatusDot status={r.status} />
                  </td>
                  <td className="py-2.5 pl-3 pr-4 text-right whitespace-nowrap align-top">
                    <select
                      aria-label={`Change status for ${r.record_code}`}
                      value={r.status}
                      onChange={(e) => handleUpdateRecordStatus(r.id, e.target.value)}
                      className="h-7 px-2 text-[12px] border border-link-border-strong rounded-md bg-link-surface text-link-text-strong focus:border-link-deep focus:outline-none"
                    >
                      <option value="open">Open</option>
                      <option value="in_progress">In Progress</option>
                      <option value="completed">Completed</option>
                      <option value="archived">Archived</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );

  // Department-Specific Primary Workbench (Left 70% of SplitWorkspace)
  const renderPrimaryOperations = () => {
    if (dept.code === 'SUP') {
      return (
        <div className="divide-y divide-link-border">
          {/* Supplies Stock Inventory Ledger */}
          <div>
            <div className="px-4 py-3 border-b border-link-border flex flex-wrap items-center justify-between gap-2 bg-link-surface-alt">
              <div className="min-w-0">
                <h2 className="link-section-title">Supplies Stock Ledger</h2>
                <p className="link-meta mt-0.5">
                  Real-time SKU stock balances, reorder thresholds, and replenishment state
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setSupplyItemOpen(true)}
                  className={secondaryBtnClass}
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Item</span>
                </button>
              </div>
            </div>

            {data.specialized.suppliesItems.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No supply items registered"
                  description="Add office or operational supply SKUs to track stock balances and issuances."
                  icon={Package}
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[12.5px]">
                  <thead>
                    <tr className="border-b border-link-border bg-link-surface text-[12px] text-link-text-muted">
                      <th className="py-2.5 pl-4 pr-3 font-medium">SKU</th>
                      <th className="py-2.5 px-3 font-medium">Item Name</th>
                      <th className="py-2.5 px-3 font-medium">Category</th>
                      <th className="py-2.5 px-3 font-medium text-right">Stock</th>
                      <th className="py-2.5 px-3 font-medium text-right">Reorder At</th>
                      <th className="py-2.5 pl-3 pr-4 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-link-border">
                    {data.specialized.suppliesItems.map((it) => (
                      <tr key={it.id} className="hover:bg-link-surface-hover transition-colors">
                        <td className="py-2.5 pl-4 pr-3 font-mono text-[12px] text-link-text-muted whitespace-nowrap">
                          {it.sku}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-link-text-strong">{it.name}</td>
                        <td className="py-2.5 px-3 text-link-text">{it.category}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-link-text-strong whitespace-nowrap">
                          {it.current_stock} {it.unit}
                        </td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums text-link-text-muted whitespace-nowrap">
                          {it.reorder_level}
                        </td>
                        <td className="py-2.5 pl-3 pr-4 whitespace-nowrap">
                          <StatusDot status={it.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Recent Stock Movements */}
          {data.specialized.suppliesMovements.length > 0 && (
            <div>
              <div className="px-4 py-2.5 border-b border-link-border bg-link-surface-alt flex items-center justify-between">
                <h3 className="text-[13px] font-semibold text-link-text-strong">Recent Stock Movements</h3>
                <span className="link-meta font-mono tabular-nums">
                  {data.specialized.suppliesMovements.length} logged
                </span>
              </div>
              <div className="divide-y divide-link-border">
                {data.specialized.suppliesMovements.slice(0, 6).map((mv) => (
                  <div
                    key={mv.id}
                    className="px-4 py-2.5 flex items-center justify-between gap-3 text-[12.5px]"
                  >
                    <div className="min-w-0">
                      <span className="font-mono text-[11.5px] text-link-text-muted mr-2">{mv.sku}</span>
                      <span className="font-medium text-link-text-strong">{mv.item_name}</span>
                      {mv.department_name && (
                        <span className="text-link-text-muted"> · {mv.department_name}</span>
                      )}
                    </div>
                    <div className="flex items-center gap-3 shrink-0 font-mono text-[12px] tabular-nums">
                      <span
                        className={
                          mv.movement_type === 'replenishment'
                            ? 'text-link-deep font-semibold'
                            : 'text-link-warning font-semibold'
                        }
                      >
                        {mv.movement_type === 'replenishment' ? '+' : '-'}
                        {mv.quantity}
                      </span>
                      <span className="text-link-text-muted">{formatDate(mv.created_at)}</span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Procurement & Stock Audit Records */}
          {renderRecordsLedger(
            'Procurement & Stock Audit Records',
            tmpl.recordTypes.join(' · ')
          )}
        </div>
      );
    }

    if (dept.code === 'MIS') {
      return (
        <div className="divide-y divide-link-border">
          <div>
            <div className="px-4 py-3 border-b border-link-border flex flex-wrap items-center justify-between gap-2 bg-link-surface-alt">
              <div className="min-w-0">
                <h2 className="link-section-title">IT Infrastructure & Service Availability</h2>
                <p className="link-meta mt-0.5">
                  Cooperative servers, workstations, network hardware, and uptime targets
                </p>
              </div>
              <button
                type="button"
                onClick={() => setMisAssetOpen(true)}
                className={secondaryBtnClass}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Register Asset</span>
              </button>
            </div>

            {data.specialized.misAssets.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No IT assets registered"
                  description="Register cooperative workstations, servers, software licenses, and network services."
                  icon={HardDrive}
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[12.5px]">
                  <thead>
                    <tr className="border-b border-link-border bg-link-surface text-[12px] text-link-text-muted">
                      <th className="py-2.5 pl-4 pr-3 font-medium">Asset Tag</th>
                      <th className="py-2.5 px-3 font-medium">Asset / Service</th>
                      <th className="py-2.5 px-3 font-medium">Type</th>
                      <th className="py-2.5 px-3 font-medium text-right">Availability</th>
                      <th className="py-2.5 pl-3 pr-4 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-link-border">
                    {data.specialized.misAssets.map((a) => (
                      <tr key={a.id} className="hover:bg-link-surface-hover transition-colors">
                        <td className="py-2.5 pl-4 pr-3 font-mono text-[12px] text-link-text-muted whitespace-nowrap">
                          {a.asset_tag}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-link-text-strong">{a.name}</td>
                        <td className="py-2.5 px-3 capitalize text-link-text">{a.asset_type}</td>
                        <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                          <div className="inline-flex items-center gap-2 justify-end">
                            <div className="w-16 h-1.5 rounded-full bg-link-border overflow-hidden hidden sm:block">
                              <div
                                className={`h-full rounded-full ${
                                  a.uptime_pct < 98 ? 'bg-[#B91C1C]' : 'bg-link-accent-bg'
                                }`}
                                style={{ width: `${Math.min(100, Math.max(0, a.uptime_pct))}%` }}
                              />
                            </div>
                            <span className="text-link-text-strong font-medium">{a.uptime_pct}%</span>
                          </div>
                        </td>
                        <td className="py-2.5 pl-3 pr-4 whitespace-nowrap">
                          <StatusDot status={a.status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {renderRecordsLedger(
            'IT Service Tickets & Technical Incidents',
            tmpl.recordTypes.join(' · ')
          )}
        </div>
      );
    }

    if (dept.code === 'MNT') {
      return (
        <div className="divide-y divide-link-border">
          <div>
            <div className="px-4 py-3 border-b border-link-border flex flex-wrap items-center justify-between gap-2 bg-link-surface-alt">
              <div className="min-w-0">
                <h2 className="link-section-title">Facility Equipment & Preventive Schedule</h2>
                <p className="link-meta mt-0.5">
                  Tracked cooperative equipment, physical locations, and next service due dates
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEquipOpen(true)}
                className={secondaryBtnClass}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Register Equipment</span>
              </button>
            </div>

            {data.specialized.maintenanceEquipment.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No equipment registered"
                  description="Track cooperative facility equipment and preventive maintenance due dates."
                  icon={Wrench}
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-[12.5px]">
                  <thead>
                    <tr className="border-b border-link-border bg-link-surface text-[12px] text-link-text-muted">
                      <th className="py-2.5 pl-4 pr-3 font-medium">Code</th>
                      <th className="py-2.5 px-3 font-medium">Equipment</th>
                      <th className="py-2.5 px-3 font-medium">Location</th>
                      <th className="py-2.5 px-3 font-medium">Next Service</th>
                      <th className="py-2.5 pl-3 pr-4 font-medium">Condition</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-link-border">
                    {data.specialized.maintenanceEquipment.map((eq) => (
                      <tr key={eq.id} className="hover:bg-link-surface-hover transition-colors">
                        <td className="py-2.5 pl-4 pr-3 font-mono text-[12px] text-link-text-muted whitespace-nowrap">
                          {eq.equipment_code}
                        </td>
                        <td className="py-2.5 px-3 font-medium text-link-text-strong">{eq.name}</td>
                        <td className="py-2.5 px-3 text-link-text">{eq.location}</td>
                        <td className="py-2.5 px-3 whitespace-nowrap">
                          <DeadlineLabel date={eq.next_service_date} />
                        </td>
                        <td className="py-2.5 pl-3 pr-4 whitespace-nowrap">
                          <StatusDot status={eq.condition_status} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {renderRecordsLedger(
            'Facility Work Orders & Inspections',
            tmpl.recordTypes.join(' · ')
          )}
        </div>
      );
    }

    return (
      <div className="divide-y divide-link-border">
        {dept.code === 'RNI' && (
          <div className="px-4 py-3.5 bg-link-tint flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[13px] font-semibold text-link-text-strong">
                Research &amp; Innovation Center Integration
              </p>
              <p className="text-[12px] text-link-text mt-0.5">
                Access formal research registrations, survey questionnaires, dataset imports, and statistical summaries.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('/research')}
              className={primaryBtnClass}
            >
              <span>Open Research Center</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Primary Department Operational Records Queue */}
        {renderRecordsLedger(
          `${dept.name} Operational Records`,
          `Supported workflows: ${tmpl.recordTypes.join(' · ')}`,
          false
        )}

        {/* Compact Active Unit Tasks Preview */}
        <div>
          <div className="px-4 py-2.5 border-b border-link-border bg-link-surface-alt flex items-center justify-between gap-2">
            <h3 className="text-[13px] font-semibold text-link-text-strong">
              Active Unit Tasks{' '}
              <span className="font-mono text-[12px] font-normal text-link-text-muted tabular-nums">
                ({data.tasks.length})
              </span>
            </h3>
            <button
              type="button"
              onClick={() => setTab('tasks')}
              className="text-[12px] font-medium text-link-deep hover:underline whitespace-nowrap"
            >
              View all tasks
            </button>
          </div>

          {data.tasks.length === 0 ? (
            <div className="px-4 py-5 text-[12.5px] text-link-text-muted">
              No active tasks currently assigned within {dept.name}.
            </div>
          ) : (
            <div className="divide-y divide-link-border">
              {data.tasks.slice(0, 6).map((t) => (
                <div
                  key={t.id}
                  className="px-4 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 hover:bg-link-surface-hover transition-colors"
                >
                  <div className="min-w-0">
                    <button
                      type="button"
                      onClick={() => onNavigate(`/tasks/${t.id}`)}
                      className="text-[13px] font-medium text-link-text-strong hover:text-link-deep truncate block text-left"
                    >
                      {t.title}
                    </button>
                    <div className="flex flex-wrap items-center gap-x-2 text-[12px] text-link-text-muted mt-0.5">
                      <span className="font-mono text-[11.5px]">{t.task_code}</span>
                      <span aria-hidden="true">·</span>
                      <span>{t.assignee_name || 'Unassigned'}</span>
                      <span aria-hidden="true">·</span>
                      <DeadlineLabel date={t.due_date} status={t.status} />
                    </div>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <PriorityText priority={t.priority} />
                    <StatusDot status={t.status} />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  };

  // Contextual Right Rail (Right 30% of SplitWorkspace)
  const renderContextualRail = () => (
    <div className="divide-y divide-link-border">
      {/* Section 1: Team Roster & Active Task Load */}
      <div className="p-4">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <h3 className="text-[13px] font-semibold text-link-text-strong">
            Unit Personnel{' '}
            <span className="font-mono text-[12px] font-normal text-link-text-muted tabular-nums">
              ({data.members.length})
            </span>
          </h3>
          {data.members.length > 6 && (
            <button
              type="button"
              onClick={() => setTab('team')}
              className="text-[12px] font-medium text-link-deep hover:underline"
            >
              All
            </button>
          )}
        </div>
        {data.members.length === 0 ? (
          <p className="link-meta">No active staff assigned.</p>
        ) : (
          <div className="divide-y divide-link-border">
            {data.members.slice(0, 6).map((m) => {
              const openLoad = openTaskCountByEmployee.get(m.id) || 0;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => onNavigate(`/employees/${m.id}`)}
                  className="w-full text-left py-2 first:pt-0 last:pb-0 flex items-center justify-between gap-2 group"
                >
                  <div className="min-w-0">
                    <p className="text-[12.5px] font-medium text-link-text-strong group-hover:text-link-deep truncate transition-colors">
                      {m.full_name}
                    </p>
                    <p className="text-[11.5px] text-link-text-muted truncate">
                      {m.position_title || m.role_name}
                    </p>
                  </div>
                  <span className="font-mono text-[11.5px] text-link-text-muted tabular-nums shrink-0">
                    {openLoad > 0 ? `${openLoad} open` : m.employee_code}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Section 2: Controlled Documents & SOPs */}
      <div className="p-4">
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <h3 className="text-[13px] font-semibold text-link-text-strong">
            Controlled Documents{' '}
            <span className="font-mono text-[12px] font-normal text-link-text-muted tabular-nums">
              ({data.documents.length})
            </span>
          </h3>
          <button
            type="button"
            onClick={() => setTab('docs_channel')}
            className="text-[12px] font-medium text-link-deep hover:underline"
          >
            Browse
          </button>
        </div>
        {data.documents.length === 0 ? (
          <p className="link-meta">No controlled documents linked to this unit.</p>
        ) : (
          <div className="divide-y divide-link-border">
            {data.documents.slice(0, 5).map((doc) => (
              <button
                key={doc.id}
                type="button"
                onClick={() => onNavigate(`/documents/${doc.id}`)}
                className="w-full text-left py-2 first:pt-0 last:pb-0 group"
              >
                <p className="text-[12.5px] font-medium text-link-text-strong group-hover:text-link-deep truncate">
                  {doc.title}
                </p>
                <p className="text-[11.5px] text-link-text-muted mt-0.5 truncate">
                  <span className="font-mono">{doc.doc_code}</span> · {doc.category}
                </p>
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Section 3: Scheduled Meetings & Recent Handoff Notes */}
      <div className="p-4 space-y-4">
        <div>
          <h3 className="text-[13px] font-semibold text-link-text-strong mb-2">
            Scheduled Meetings{' '}
            <span className="font-mono text-[12px] font-normal text-link-text-muted tabular-nums">
              ({data.meetings.length})
            </span>
          </h3>
          {data.meetings.length === 0 ? (
            <p className="link-meta">No upcoming unit meetings.</p>
          ) : (
            <div className="divide-y divide-link-border">
              {data.meetings.slice(0, 4).map((m) => (
                <div
                  key={m.id}
                  className="py-1.5 first:pt-0 last:pb-0 flex items-center justify-between gap-2 text-[12px]"
                >
                  <span className="truncate text-link-text-strong inline-flex items-center gap-1.5 min-w-0">
                    <Calendar className="w-3.5 h-3.5 text-link-deep shrink-0" />
                    <span className="truncate">{m.title}</span>
                  </span>
                  <span className="font-mono text-[11.5px] text-link-text-muted shrink-0 tabular-nums">
                    {formatDate(m.scheduled_start)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="pt-3 border-t border-link-border">
          <div className="flex items-center justify-between gap-2 mb-2">
            <h3 className="text-[13px] font-semibold text-link-text-strong">Unit Handoff Channel</h3>
            <button
              type="button"
              onClick={() => setTab('docs_channel')}
              className="text-[12px] font-medium text-link-deep hover:underline"
            >
              Open
            </button>
          </div>
          {data.discussions.length === 0 ? (
            <p className="link-meta">No recent channel messages.</p>
          ) : (
            <div className="space-y-2">
              {data.discussions.slice(-3).map((d) => (
                <div key={d.id} className="text-[12px] leading-snug">
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-semibold text-link-text-strong truncate">{d.sender_name}</span>
                    <span className="font-mono text-[11px] text-link-text-muted shrink-0 tabular-nums">
                      {formatDate(d.created_at)}
                    </span>
                  </div>
                  <p className="text-link-text line-clamp-2 mt-0.5">{d.body}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-5">
      {/* Compact Institutional Unit Header + Inline Unit Switcher */}
      <header className="pb-4 border-b border-link-border flex flex-col lg:flex-row lg:items-end justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-[12px] text-link-text-muted">
            <button
              type="button"
              onClick={() => onNavigate('/departments')}
              className="inline-flex items-center gap-1 text-link-text-muted hover:text-link-text-strong transition-colors"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>Departments</span>
            </button>
            <span aria-hidden="true">/</span>
            <span className="font-mono font-semibold text-link-deep">{dept.code}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate">{tmpl.focusLabel}</span>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <h1 className="link-page-title">{dept.name}</h1>
            {allDepartments.length > 1 && (
              <select
                aria-label="Switch department workspace"
                value={dept.id}
                onChange={(e) => onNavigate(`/departments/${e.target.value}`)}
                className="h-8 px-2.5 text-[12px] font-medium bg-link-surface border border-link-border-strong rounded-md text-link-text-strong hover:border-link-border-strong focus:outline-none focus:border-link-deep"
              >
                {allDepartments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.code} — {d.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <p className="link-meta">
            Unit Head: <span className="text-link-text-strong font-medium">{dept.head_name || 'Unassigned'}</span>
            {dept.responsibilities ? ` · ${dept.responsibilities}` : ''}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {dept.code === 'SUP' ? (
            <>
              <button type="button" onClick={() => setRecOpen(true)} className={secondaryBtnClass}>
                <Plus className="w-3.5 h-3.5" />
                <span>Log Record</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMoveItemId(String(data.specialized.suppliesItems[0]?.id || ''));
                  setMoveOpen(true);
                }}
                disabled={data.specialized.suppliesItems.length === 0}
                className={primaryBtnClass}
              >
                <span>Record Movement</span>
              </button>
            </>
          ) : dept.code === 'MIS' ? (
            <>
              <button type="button" onClick={() => setRecOpen(true)} className={secondaryBtnClass}>
                <Plus className="w-3.5 h-3.5" />
                <span>Log Ticket</span>
              </button>
              <button
                type="button"
                onClick={() => setMisAssetOpen(true)}
                className={primaryBtnClass}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Register Asset</span>
              </button>
            </>
          ) : dept.code === 'MNT' ? (
            <>
              <button type="button" onClick={() => setRecOpen(true)} className={secondaryBtnClass}>
                <Plus className="w-3.5 h-3.5" />
                <span>Log Work Order</span>
              </button>
              <button
                type="button"
                onClick={() => setEquipOpen(true)}
                className={primaryBtnClass}
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Register Equipment</span>
              </button>
            </>
          ) : (
            <button type="button" onClick={() => setRecOpen(true)} className={primaryBtnClass}>
              <Plus className="w-3.5 h-3.5" />
              <span>Log Record</span>
            </button>
          )}
        </div>
      </header>

      {error && <ErrorBanner message={error} onRetry={load} />}

      {tmpl.boundaryNote && (
        <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-md bg-link-surface-alt border border-link-border-strong text-[12.5px] text-link-text">
          <Info className="w-4 h-4 text-link-deep shrink-0 mt-0.5" />
          <span className="leading-relaxed">{tmpl.boundaryNote}</span>
        </div>
      )}

      {data.isScopedOverview && (
        <div className="flex items-start gap-2.5 px-3.5 py-2.5 rounded-md bg-link-surface-alt border border-link-border text-[12.5px] text-link-text-muted">
          <Info className="w-4 h-4 text-link-text-muted shrink-0 mt-0.5" />
          <span>
            Scoped overview: showing unit profile and records authorized for your current role.
          </span>
        </div>
      )}

      {/* Tailored 4-Metric Unit Health Strip */}
      <MetricLedger items={unitMetrics} ariaLabel={`${dept.name} operational health`} />

      {/* Hairline Underlined Workspace Navigation */}
      <UnderlineTabs
        ariaLabel="Department workspace views"
        activeTab={tab}
        onChange={setTab}
        tabs={[
          { id: 'operations', label: tmpl.primaryTabLabel },
          {
            id: 'tasks',
            label: 'Tasks',
            count: data.tasks.length,
            tone: data.kpis.overdueTasksCount > 0 ? 'danger' : 'default',
          },
          {
            id: 'requests',
            label: 'Requests',
            count: data.incomingRequests.length + data.outgoingRequests.length,
            tone: data.kpis.pendingIncomingCount > 0 ? 'warning' : 'default',
          },
          {
            id: 'docs_channel',
            label: 'Documents & Channel',
            count: data.documents.length + data.discussions.length,
          },
          { id: 'team', label: 'Team', count: data.members.length },
        ]}
      />

      {/* TAB 1: Department-Native Operations Workbench (70/30 SplitWorkspace) */}
      {tab === 'operations' && (
        <SplitWorkspace
          ratio="70-30"
          primary={renderPrimaryOperations()}
          secondary={renderContextualRail()}
        />
      )}

      {/* TAB 2: Full Unit Tasks Table */}
      {tab === 'tasks' && (
        <section className="bg-link-surface border border-link-border rounded-md overflow-hidden">
          <div className="px-4 py-3 border-b border-link-border bg-link-surface-alt flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="link-section-title">{dept.name} Tasks</h2>
              <p className="link-meta mt-0.5">
                {data.kpis.openTasksCount} open · {data.kpis.completedTasksCount} completed
                {data.kpis.overdueTasksCount > 0 ? ` · ${data.kpis.overdueTasksCount} overdue` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate(`/tasks?dept=${dept.id}`)}
              className={secondaryBtnClass}
            >
              <span>Open Full Task Board</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
          {data.tasks.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No tasks in this department"
                description="Tasks assigned to this unit will appear here."
                icon={CheckSquare}
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[12.5px]">
                <thead>
                  <tr className="border-b border-link-border bg-link-surface text-[12px] text-link-text-muted">
                    <th className="py-2.5 pl-4 pr-3 font-medium">Code</th>
                    <th className="py-2.5 px-3 font-medium">Task</th>
                    <th className="py-2.5 px-3 font-medium">Assignee</th>
                    <th className="py-2.5 px-3 font-medium">Due</th>
                    <th className="py-2.5 px-3 font-medium">Priority</th>
                    <th className="py-2.5 pl-3 pr-4 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-link-border">
                  {data.tasks.map((t) => (
                    <tr key={t.id} className="hover:bg-link-surface-hover transition-colors">
                      <td className="py-2.5 pl-4 pr-3 font-mono text-[12px] text-link-text-muted whitespace-nowrap">
                        {t.task_code}
                      </td>
                      <td className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => onNavigate(`/tasks/${t.id}`)}
                          className="font-medium text-link-text-strong hover:text-link-deep text-left"
                        >
                          {t.title}
                        </button>
                      </td>
                      <td className="py-2.5 px-3 text-link-text whitespace-nowrap">
                        {t.assignee_name || 'Unassigned'}
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <DeadlineLabel date={t.due_date} status={t.status} />
                      </td>
                      <td className="py-2.5 px-3 whitespace-nowrap">
                        <PriorityText priority={t.priority} />
                      </td>
                      <td className="py-2.5 pl-3 pr-4 whitespace-nowrap">
                        <StatusDot status={t.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* TAB 3: Interdepartmental Requests (Incoming / Outgoing Split) */}
      {tab === 'requests' && (
        <div className="bg-link-surface border border-link-border rounded-md overflow-hidden grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-link-border">
          <div>
            <div className="px-4 py-3 border-b border-link-border bg-link-surface-alt flex items-center justify-between">
              <div>
                <h2 className="link-section-title">Incoming Requests</h2>
                <p className="link-meta mt-0.5">Routed to {dept.name} for fulfillment</p>
              </div>
              <span className="font-mono text-[12px] text-link-text-muted tabular-nums">
                {data.incomingRequests.length}
              </span>
            </div>
            {data.incomingRequests.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No incoming requests"
                  description="Interdepartmental requests routed to this unit appear here."
                  icon={ArrowLeftRight}
                />
              </div>
            ) : (
              <div className="divide-y divide-link-border">
                {data.incomingRequests.map((r) => (
                  <div
                    key={r.id}
                    className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-link-surface-hover transition-colors"
                  >
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onNavigate(`/requests/${r.id}`)}
                        className="text-[13px] font-medium text-link-text-strong hover:text-link-deep truncate block text-left"
                      >
                        {r.title}
                      </button>
                      <p className="text-[12px] text-link-text-muted mt-0.5">
                        <span className="font-mono">{r.request_code}</span> · From{' '}
                        {r.originating_department_name}
                      </p>
                    </div>
                    <StatusDot status={r.status} />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="px-4 py-3 border-b border-link-border bg-link-surface-alt flex items-center justify-between">
              <div>
                <h2 className="link-section-title">Outgoing Requests</h2>
                <p className="link-meta mt-0.5">Submitted by {dept.name} to peer units</p>
              </div>
              <span className="font-mono text-[12px] text-link-text-muted tabular-nums">
                {data.outgoingRequests.length}
              </span>
            </div>
            {data.outgoingRequests.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No outgoing requests"
                  description="Requests initiated by this department to peer units appear here."
                  icon={ArrowLeftRight}
                />
              </div>
            ) : (
              <div className="divide-y divide-link-border">
                {data.outgoingRequests.map((r) => (
                  <div
                    key={r.id}
                    className="px-4 py-3 flex items-center justify-between gap-3 hover:bg-link-surface-hover transition-colors"
                  >
                    <div className="min-w-0">
                      <button
                        type="button"
                        onClick={() => onNavigate(`/requests/${r.id}`)}
                        className="text-[13px] font-medium text-link-text-strong hover:text-link-deep truncate block text-left"
                      >
                        {r.title}
                      </button>
                      <p className="text-[12px] text-link-text-muted mt-0.5">
                        <span className="font-mono">{r.request_code}</span> · To{' '}
                        {r.receiving_department_name}
                      </p>
                    </div>
                    <StatusDot status={r.status} />
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 4: Controlled Documents & Internal Unit Channel */}
      {tab === 'docs_channel' && (
        <SplitWorkspace
          ratio="65-35"
          primary={
            <div className="flex flex-col h-full">
              <div className="px-4 py-3 border-b border-link-border bg-link-surface-alt">
                <h2 className="link-section-title">{dept.name} Internal Channel</h2>
                <p className="link-meta mt-0.5">
                  Departmental coordination notes preserved with timestamps
                </p>
              </div>
              <div className="p-4 space-y-2.5 max-h-[420px] overflow-y-auto flex-1">
                {data.discussions.length === 0 ? (
                  <EmptyState
                    title="No channel messages yet"
                    description="Start a departmental discussion or shift handoff note below."
                    icon={MessageSquare}
                  />
                ) : (
                  data.discussions.map((m) => (
                    <div
                      key={m.id}
                      className="p-3 rounded-md border border-link-border bg-link-surface-alt text-[12.5px]"
                    >
                      <div className="flex justify-between gap-2 text-link-text-muted mb-1">
                        <span className="font-semibold text-link-text-strong">{m.sender_name}</span>
                        <span className="font-mono text-[11px] tabular-nums">
                          {formatDateTime(m.created_at)}
                        </span>
                      </div>
                      <p className="text-link-text whitespace-pre-line leading-relaxed">{m.body}</p>
                    </div>
                  ))
                )}
              </div>
              <form
                onSubmit={handleSendDiscussion}
                className="p-3.5 border-t border-link-border bg-link-surface flex gap-2"
              >
                <input
                  type="text"
                  value={msgText}
                  onChange={(e) => setMsgText(e.target.value)}
                  placeholder={`Post update to ${dept.name}...`}
                  className={inputClass}
                />
                <button type="submit" className={primaryBtnClass}>
                  Send
                </button>
              </form>
            </div>
          }
          secondary={
            <div className="p-4">
              <div className="flex items-center justify-between gap-2 mb-3">
                <h3 className="text-[13px] font-semibold text-link-text-strong">
                  Controlled Documents ({data.documents.length})
                </h3>
                <button
                  type="button"
                  onClick={() => onNavigate('/documents')}
                  className="text-[12px] font-medium text-link-deep hover:underline"
                >
                  Repository
                </button>
              </div>
              {data.documents.length === 0 ? (
                <EmptyState
                  title="No documents"
                  description="Department SOPs and controlled documents appear here."
                  icon={FileText}
                />
              ) : (
                <div className="divide-y divide-link-border">
                  {data.documents.map((doc) => (
                    <button
                      key={doc.id}
                      type="button"
                      onClick={() => onNavigate(`/documents/${doc.id}`)}
                      className="w-full text-left py-2.5 first:pt-0 last:pb-0 group"
                    >
                      <p className="text-[12.5px] font-medium text-link-text-strong group-hover:text-link-deep truncate">
                        {doc.title}
                      </p>
                      <p className="text-[11.5px] text-link-text-muted mt-0.5">
                        <span className="font-mono">{doc.doc_code}</span> · {doc.category} ·{' '}
                        {doc.owner_name}
                      </p>
                    </button>
                  ))}
                </div>
              )}
            </div>
          }
        />
      )}

      {/* TAB 5: Full Unit Team Roster */}
      {tab === 'team' && (
        <section className="bg-link-surface border border-link-border rounded-md overflow-hidden">
          <div className="px-4 py-3 border-b border-link-border bg-link-surface-alt flex items-center justify-between">
            <div>
              <h2 className="link-section-title">{dept.name} Personnel</h2>
              <p className="link-meta mt-0.5">
                {data.members.length} assigned unit staff and active open task load
              </p>
            </div>
          </div>
          {data.members.length === 0 ? (
            <div className="p-6">
              <EmptyState
                title="No active members assigned"
                description="Staff assigned to this department appear here."
                icon={Users}
              />
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[12.5px]">
                <thead>
                  <tr className="border-b border-link-border bg-link-surface text-[12px] text-link-text-muted">
                    <th className="py-2.5 pl-4 pr-3 font-medium">Employee Code</th>
                    <th className="py-2.5 px-3 font-medium">Full Name</th>
                    <th className="py-2.5 px-3 font-medium">Position / Role</th>
                    <th className="py-2.5 pl-3 pr-4 font-medium text-right">Open Tasks</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-link-border">
                  {data.members.map((m) => (
                    <tr key={m.id} className="hover:bg-link-surface-hover transition-colors">
                      <td className="py-2.5 pl-4 pr-3 font-mono text-[12px] text-link-text-muted whitespace-nowrap">
                        {m.employee_code}
                      </td>
                      <td className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => onNavigate(`/employees/${m.id}`)}
                          className="font-medium text-link-text-strong hover:text-link-deep text-left"
                        >
                          {m.full_name}
                        </button>
                      </td>
                      <td className="py-2.5 px-3 text-link-text">
                        {m.position_title || m.role_name}
                      </td>
                      <td className="py-2.5 pl-3 pr-4 text-right font-mono tabular-nums font-medium text-link-text-strong">
                        {openTaskCountByEmployee.get(m.id) || 0}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}

      {/* Slide-Over Detail Inspector for Operational Records */}
      <SlideOverInspector
        open={Boolean(inspectedRecord)}
        onClose={() => setInspectedRecord(null)}
        code={inspectedRecord?.record_code}
        title={inspectedRecord?.title || ''}
        subtitle={inspectedRecord ? `${dept.name} · ${inspectedRecord.record_type}` : undefined}
        footer={
          <button
            type="button"
            onClick={() => setInspectedRecord(null)}
            className={secondaryBtnClass}
          >
            Close
          </button>
        }
      >
        {inspectedRecord && (
          <div className="space-y-4 text-[13px]">
            <div className="grid grid-cols-2 gap-3 pb-4 border-b border-link-border">
              <div>
                <p className="link-meta">Status</p>
                <div className="mt-1">
                  <StatusDot status={inspectedRecord.status} />
                </div>
              </div>
              <div>
                <p className="link-meta">Priority</p>
                <div className="mt-1">
                  <PriorityText priority={inspectedRecord.priority} />
                </div>
              </div>
              <div>
                <p className="link-meta">Owner</p>
                <p className="mt-1 font-medium text-link-text-strong">{inspectedRecord.owner_name}</p>
              </div>
              <div>
                <p className="link-meta">Updated</p>
                <p className="mt-1 font-mono text-[12px] text-link-text tabular-nums">
                  {formatDateTime(inspectedRecord.updated_at)}
                </p>
              </div>
              {inspectedRecord.reference_code && (
                <div className="col-span-2">
                  <p className="link-meta">External / System Reference</p>
                  <p className="mt-1 font-mono text-[12.5px] text-link-text-strong">
                    {inspectedRecord.reference_code}
                  </p>
                </div>
              )}
              {inspectedRecord.due_date && (
                <div className="col-span-2">
                  <p className="link-meta">Due Date</p>
                  <div className="mt-1">
                    <DeadlineLabel date={inspectedRecord.due_date} status={inspectedRecord.status} />
                  </div>
                </div>
              )}
            </div>

            <div>
              <p className="link-meta mb-1.5">Summary &amp; Notes</p>
              <p className="text-link-text leading-relaxed whitespace-pre-line">
                {inspectedRecord.summary || 'No summary details logged for this record.'}
              </p>
            </div>

            <div className="pt-3 border-t border-link-border">
              <label htmlFor="inspector-record-status" className={labelClass}>
                Update Record Status
              </label>
              <select
                id="inspector-record-status"
                value={inspectedRecord.status}
                onChange={(e) => handleUpdateRecordStatus(inspectedRecord.id, e.target.value)}
                className={inputClass}
              >
                <option value="open">Open</option>
                <option value="in_progress">In Progress</option>
                <option value="completed">Completed</option>
                <option value="archived">Archived</option>
              </select>
            </div>
          </div>
        )}
      </SlideOverInspector>

      {/* Modals (All Existing Workflows Preserved) */}
      <Modal open={recOpen} onClose={() => setRecOpen(false)} title={`New ${dept.name} Record`}>
        <form onSubmit={handleCreateRecord} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Record Type</label>
              <select value={recType} onChange={(e) => setRecType(e.target.value)} className={inputClass}>
                {tmpl.recordTypes.map((rt) => (
                  <option key={rt} value={rt}>
                    {rt}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Priority</label>
              <select
                value={recPriority}
                onChange={(e) =>
                  setRecPriority(e.target.value as 'low' | 'medium' | 'high' | 'critical')
                }
                className={inputClass}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="critical">Critical</option>
              </select>
            </div>
          </div>
          <div>
            <label className={labelClass}>Title</label>
            <input
              type="text"
              required
              value={recTitle}
              onChange={(e) => setRecTitle(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>External / System Reference Code (Optional)</label>
            <input
              type="text"
              value={recRef}
              onChange={(e) => setRecRef(e.target.value)}
              className={inputClass}
              placeholder="e.g., Core Loan Ref or Ticket #"
            />
          </div>
          <div>
            <label className={labelClass}>Summary</label>
            <textarea
              rows={3}
              value={recSummary}
              onChange={(e) => setRecSummary(e.target.value)}
              className={inputClass}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-link-border">
            <button type="button" onClick={() => setRecOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" className={primaryBtnClass}>
              Save Record
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={supplyItemOpen} onClose={() => setSupplyItemOpen(false)} title="Add Supply Item">
        <form onSubmit={handleCreateSupplyItem} className="space-y-3">
          <div>
            <label className={labelClass}>SKU</label>
            <input
              type="text"
              required
              value={supplySku}
              onChange={(e) => setSupplySku(e.target.value)}
              className={inputClass}
              placeholder="SUP-001"
            />
          </div>
          <div>
            <label className={labelClass}>Item Name</label>
            <input
              type="text"
              required
              value={supplyName}
              onChange={(e) => setSupplyName(e.target.value)}
              className={inputClass}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Category</label>
              <input
                type="text"
                required
                value={supplyCat}
                onChange={(e) => setSupplyCat(e.target.value)}
                className={inputClass}
              />
            </div>
            <div>
              <label className={labelClass}>Initial Stock</label>
              <input
                type="number"
                min="0"
                required
                value={supplyStock}
                onChange={(e) => setSupplyStock(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-link-border">
            <button
              type="button"
              onClick={() => setSupplyItemOpen(false)}
              className={secondaryBtnClass}
            >
              Cancel
            </button>
            <button type="submit" className={primaryBtnClass}>
              Save Item
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={moveOpen} onClose={() => setMoveOpen(false)} title="Record Supply Movement">
        <form onSubmit={handleSupplyMovement} className="space-y-3">
          <div>
            <label className={labelClass}>Item</label>
            <select
              value={moveItemId}
              onChange={(e) => setMoveItemId(e.target.value)}
              className={inputClass}
            >
              {data.specialized.suppliesItems.map((it) => (
                <option key={it.id} value={it.id}>
                  {it.sku} — {it.name} (Avail: {it.current_stock})
                </option>
              ))}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelClass}>Movement Type</label>
              <select
                value={moveType}
                onChange={(e) => setMoveType(e.target.value as 'issuance' | 'replenishment')}
                className={inputClass}
              >
                <option value="issuance">Issuance (Deduct)</option>
                <option value="replenishment">Replenishment (Add)</option>
              </select>
            </div>
            <div>
              <label className={labelClass}>Quantity</label>
              <input
                type="number"
                min="1"
                required
                value={moveQty}
                onChange={(e) => setMoveQty(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-link-border">
            <button type="button" onClick={() => setMoveOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" className={primaryBtnClass}>
              Commit Movement
            </button>
          </div>
        </form>
      </Modal>

      <Modal open={misAssetOpen} onClose={() => setMisAssetOpen(false)} title="Register MIS Asset">
        <form onSubmit={handleCreateMisAsset} className="space-y-3">
          <div>
            <label className={labelClass}>Asset Tag</label>
            <input
              type="text"
              required
              value={assetTag}
              onChange={(e) => setAssetTag(e.target.value)}
              className={inputClass}
              placeholder="IT-SRV-01"
            />
          </div>
          <div>
            <label className={labelClass}>Asset / Service Name</label>
            <input
              type="text"
              required
              value={assetName}
              onChange={(e) => setAssetName(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Asset Type</label>
            <select
              value={assetType}
              onChange={(e) =>
                setAssetType(e.target.value as 'hardware' | 'software' | 'network' | 'service')
              }
              className={inputClass}
            >
              <option value="hardware">Hardware</option>
              <option value="software">Software</option>
              <option value="network">Network</option>
              <option value="service">Service</option>
            </select>
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-link-border">
            <button
              type="button"
              onClick={() => setMisAssetOpen(false)}
              className={secondaryBtnClass}
            >
              Cancel
            </button>
            <button type="submit" className={primaryBtnClass}>
              Save Asset
            </button>
          </div>
        </form>
      </Modal>

      <Modal
        open={equipOpen}
        onClose={() => setEquipOpen(false)}
        title="Register Maintenance Equipment"
      >
        <form onSubmit={handleCreateEquipment} className="space-y-3">
          <div>
            <label className={labelClass}>Equipment Code</label>
            <input
              type="text"
              required
              value={equipCode}
              onChange={(e) => setEquipCode(e.target.value)}
              className={inputClass}
              placeholder="EQP-001"
            />
          </div>
          <div>
            <label className={labelClass}>Equipment Name</label>
            <input
              type="text"
              required
              value={equipName}
              onChange={(e) => setEquipName(e.target.value)}
              className={inputClass}
            />
          </div>
          <div>
            <label className={labelClass}>Location</label>
            <input
              type="text"
              required
              value={equipLoc}
              onChange={(e) => setEquipLoc(e.target.value)}
              className={inputClass}
            />
          </div>
          <div className="flex justify-end gap-2 pt-2 border-t border-link-border">
            <button type="button" onClick={() => setEquipOpen(false)} className={secondaryBtnClass}>
              Cancel
            </button>
            <button type="submit" className={primaryBtnClass}>
              Save Equipment
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
