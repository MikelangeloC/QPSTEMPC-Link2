import React, { useState } from 'react';
import { Check, ChevronRight } from 'lucide-react';

/**
 * Pure-SVG circular completion/health ring computed strictly from real counts.
 */
export function CompletionRing({
  percentage,
  label,
  sublabel,
  size = 96,
  strokeWidth = 8,
  color = '#2E7D32',
}: {
  percentage: number;
  label: string;
  sublabel?: string;
  size?: number;
  strokeWidth?: number;
  color?: string;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(percentage)));
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference - (clamped / 100) * circumference;

  return (
    <div className="flex items-center gap-4">
      <div className="relative shrink-0" style={{ width: size, height: size }}>
        <svg
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
          role="img"
          aria-label={`${label}: ${clamped}%`}
          className="-rotate-90"
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke="#ECEEEC"
            strokeWidth={strokeWidth}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={color}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            className="transition-[stroke-dashoffset] duration-300 ease-out"
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-mono text-lg font-bold tabular-nums text-[#1E241E] leading-none">
            {clamped}%
          </span>
        </div>
      </div>
      <div className="min-w-0">
        <p className="text-xs font-semibold text-[#1E241E]">{label}</p>
        {sublabel && <p className="text-[11px] text-[#616961] mt-0.5 leading-snug">{sublabel}</p>}
      </div>
    </div>
  );
}

export interface DepartmentWorkloadRow {
  id: number;
  code: string;
  name: string;
  openTasks: number;
  completedTasks: number;
  openRequests: number;
  overdueTasks?: number;
}

/**
 * Interactive real-data departmental workload & completion visualization.
 * Hover highlights exact metrics; clicking navigates directly to the department workspace.
 */
export function DepartmentWorkloadChart({
  rows,
  onSelectDepartment,
}: {
  rows: DepartmentWorkloadRow[];
  onSelectDepartment?: (departmentId: number) => void;
}) {
  const [hoveredId, setHoveredId] = useState<number | null>(null);

  if (rows.length === 0) return null;

  const maxTotal = Math.max(
    1,
    ...rows.map((r) => r.openTasks + r.completedTasks)
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#616961]">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#2E7D32]" aria-hidden="true" />
            <span>Completed Tasks</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#6DBE45]/55" aria-hidden="true" />
            <span>Open Tasks</span>
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-sm bg-[#1D4ED8]/75" aria-hidden="true" />
            <span>Open Requests</span>
          </span>
        </div>
        <span className="font-mono text-[11px] text-[#7A827A]">
          Click any unit to open workspace
        </span>
      </div>

      <div className="divide-y divide-[#F0F2F0] border border-[#ECEEEC] rounded-lg overflow-hidden bg-white">
        {rows.map((row) => {
          const totalTasks = row.openTasks + row.completedTasks;
          const completedPct = (row.completedTasks / maxTotal) * 100;
          const openPct = (row.openTasks / maxTotal) * 100;
          const completionRate =
            totalTasks > 0 ? Math.round((row.completedTasks / totalTasks) * 100) : 0;
          const isHovered = hoveredId === row.id;

          return (
            <button
              key={row.id}
              type="button"
              onMouseEnter={() => setHoveredId(row.id)}
              onMouseLeave={() => setHoveredId(null)}
              onClick={() => onSelectDepartment?.(row.id)}
              disabled={!onSelectDepartment}
              className={`w-full text-left px-3.5 py-2.5 transition-colors flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 ${
                onSelectDepartment ? 'hover:bg-[#F7FAF6] cursor-pointer' : 'cursor-default'
              } ${isHovered ? 'bg-[#F7FAF6]' : ''}`}
            >
              <div className="sm:w-52 shrink-0 flex items-center justify-between sm:justify-start gap-2 min-w-0">
                <span className="font-mono text-[11px] font-semibold text-[#2E7D32] w-10 shrink-0">
                  {row.code}
                </span>
                <span className="text-xs font-medium text-[#1E241E] truncate">
                  {row.name}
                </span>
              </div>

              <div className="flex-1 min-w-0">
                <div className="h-2.5 w-full rounded-full bg-[#F0F2F0] overflow-hidden flex">
                  {row.completedTasks > 0 && (
                    <div
                      className="h-full bg-[#2E7D32] transition-[width] duration-300"
                      style={{ width: `${completedPct}%` }}
                    />
                  )}
                  {row.openTasks > 0 && (
                    <div
                      className="h-full bg-[#6DBE45]/60 transition-[width] duration-300"
                      style={{ width: `${openPct}%` }}
                    />
                  )}
                </div>
              </div>

              <div className="flex items-center justify-between sm:justify-end gap-3 sm:w-64 shrink-0 text-[11px] font-mono tabular-nums">
                <span className="text-[#2E7D32]" title="Completed tasks">
                  {row.completedTasks} done
                </span>
                <span className="text-[#424242]" title="Open tasks">
                  {row.openTasks} open
                </span>
                <span className="text-[#1D4ED8]" title="Open interdepartmental requests">
                  {row.openRequests} req
                </span>
                {typeof row.overdueTasks === 'number' && row.overdueTasks > 0 && (
                  <span className="text-[#B91C1C] font-semibold" title="Overdue tasks">
                    {row.overdueTasks} late
                  </span>
                )}
                <span className="text-[#616961] w-9 text-right">{completionRate}%</span>
                {onSelectDepartment && (
                  <ChevronRight className="w-3.5 h-3.5 text-[#9CA39C] hidden sm:inline shrink-0" />
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export interface SegmentedSegment {
  label: string;
  value: number;
  color: string;
}

/**
 * Clean horizontal stacked bar for status or category distributions.
 */
export function SegmentedDistributionBar({
  segments,
  emptyLabel = 'No records in current scope',
}: {
  segments: SegmentedSegment[];
  emptyLabel?: string;
}) {
  const total = segments.reduce((acc, s) => acc + s.value, 0);
  if (total <= 0) {
    return <p className="text-xs text-[#616961]">{emptyLabel}</p>;
  }

  return (
    <div className="space-y-2.5">
      <div className="h-2.5 w-full rounded-full bg-[#ECEEEC] overflow-hidden flex">
        {segments
          .filter((s) => s.value > 0)
          .map((s) => (
            <div
              key={s.label}
              title={`${s.label}: ${s.value} (${Math.round((s.value / total) * 100)}%)`}
              className="h-full transition-[width] duration-300"
              style={{
                width: `${(s.value / total) * 100}%`,
                backgroundColor: s.color,
              }}
            />
          ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
        {segments.map((s) => (
          <div key={s.label} className="inline-flex items-center gap-1.5">
            <span
              className="w-2 h-2 rounded-full shrink-0"
              style={{ backgroundColor: s.color }}
              aria-hidden="true"
            />
            <span className="text-[#616961]">{s.label}</span>
            <span className="font-mono tabular-nums font-semibold text-[#1E241E]">
              {s.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Horizontal workflow stage indicator showing current stage, completed steps, and next step.
 */
export function WorkflowStepper({
  steps,
  currentIndex,
  isBlockedOrRejected = false,
}: {
  steps: Array<{ key: string; label: string }>;
  currentIndex: number;
  isBlockedOrRejected?: boolean;
}) {
  return (
    <ol className="flex items-center w-full overflow-x-auto py-1 gap-1" aria-label="Workflow progress">
      {steps.map((step, idx) => {
        const isDone = idx < currentIndex && !isBlockedOrRejected;
        const isCurrent = idx === currentIndex;
        const isAlertCurrent = isCurrent && isBlockedOrRejected;

        return (
          <li
            key={step.key}
            className={`flex items-center ${idx < steps.length - 1 ? 'flex-1 min-w-[96px]' : 'shrink-0'}`}
          >
            <div className="flex items-center gap-2 shrink-0">
              <span
                className={`w-6 h-6 rounded-full text-[11px] font-mono font-semibold inline-flex items-center justify-center border transition-colors ${
                  isDone
                    ? 'bg-[#2E7D32] border-[#2E7D32] text-white'
                    : isAlertCurrent
                      ? 'bg-[#FEF2F2] border-[#B91C1C] text-[#B91C1C]'
                      : isCurrent
                        ? 'bg-[#EEF7EA] border-[#2E7D32] text-[#2E7D32]'
                        : 'bg-white border-[#D4D9D4] text-[#7A827A]'
                }`}
              >
                {isDone ? <Check className="w-3.5 h-3.5" /> : idx + 1}
              </span>
              <span
                className={`text-xs whitespace-nowrap ${
                  isAlertCurrent
                    ? 'font-semibold text-[#B91C1C]'
                    : isCurrent
                      ? 'font-semibold text-[#1E241E]'
                      : isDone
                        ? 'font-medium text-[#2E7D32]'
                        : 'text-[#616961]'
                }`}
              >
                {step.label}
              </span>
            </div>
            {idx < steps.length - 1 && (
              <div
                className={`h-[2px] flex-1 mx-2.5 rounded-full min-w-[16px] ${
                  isDone ? 'bg-[#6DBE45]' : 'bg-[#E2E5E2]'
                }`}
                aria-hidden="true"
              />
            )}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Daily opened vs resolved bar chart (pure SVG) for real Member Services reporting trends.
 */
export function DailyTrendChart({
  data,
}: {
  data: Array<{ day: string; opened: number; resolved: number }>;
}) {
  if (!data || data.length === 0) {
    return <p className="text-xs text-[#616961]">No daily conversation activity recorded for this period.</p>;
  }

  const slice = data.slice(-14);
  const maxVal = Math.max(1, ...slice.flatMap((d) => [d.opened, d.resolved]));

  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-4 text-[11px] text-[#616961]">
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-[#1D4ED8]/75" />
          <span>Opened</span>
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-[#2E7D32]" />
          <span>Resolved</span>
        </span>
      </div>
      <div className="grid gap-1.5 items-end h-36 pt-2" style={{ gridTemplateColumns: `repeat(${slice.length}, minmax(0, 1fr))` }}>
        {slice.map((d) => {
          const openH = Math.max(d.opened > 0 ? 6 : 0, Math.round((d.opened / maxVal) * 100));
          const resH = Math.max(d.resolved > 0 ? 6 : 0, Math.round((d.resolved / maxVal) * 100));
          return (
            <div key={d.day} className="flex flex-col items-center gap-1 h-full justify-end group">
              <div className="w-full flex items-end justify-center gap-0.5 flex-1">
                <div
                  title={`${d.day} — Opened: ${d.opened}`}
                  className="w-1/2 max-w-[12px] bg-[#1D4ED8]/75 rounded-t transition-opacity group-hover:opacity-90"
                  style={{ height: `${openH}%` }}
                />
                <div
                  title={`${d.day} — Resolved: ${d.resolved}`}
                  className="w-1/2 max-w-[12px] bg-[#2E7D32] rounded-t transition-opacity group-hover:opacity-90"
                  style={{ height: `${resH}%` }}
                />
              </div>
              <span className="font-mono text-[10px] text-[#7A827A] truncate w-full text-center">
                {d.day.slice(5)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/**
 * Clean vertical timeline for audit trails, approval actions, and recent organizational activity.
 */
export function AccountabilityTimeline({
  items,
  emptyText = 'No activity recorded yet.',
}: {
  items: Array<{
    id: string | number;
    actor: string;
    summary: string;
    detail?: string;
    timestamp: string;
    tone?: 'success' | 'info' | 'warning' | 'danger' | 'neutral';
  }>;
  emptyText?: string;
}) {
  if (items.length === 0) {
    return <p className="text-xs text-[#616961]">{emptyText}</p>;
  }

  return (
    <ol className="relative space-y-3 pl-4 before:absolute before:left-[5px] before:top-1.5 before:bottom-1.5 before:w-px before:bg-[#E2E5E2]">
      {items.map((item) => {
        const dotColor =
          item.tone === 'success'
            ? 'bg-[#2E7D32] ring-[#EEF7EA]'
            : item.tone === 'info'
              ? 'bg-[#1D4ED8] ring-[#EFF6FF]'
              : item.tone === 'warning'
                ? 'bg-[#D97706] ring-[#FFFBEB]'
                : item.tone === 'danger'
                  ? 'bg-[#B91C1C] ring-[#FEF2F2]'
                  : 'bg-[#9CA39C] ring-[#F5F5F5]';
        return (
          <li key={item.id} className="relative text-xs">
            <span
              className={`absolute -left-4 top-1 w-2.5 h-2.5 rounded-full ring-2 ${dotColor}`}
              aria-hidden="true"
            />
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
              <p className="text-[#1E241E] leading-snug">
                <span className="font-semibold">{item.actor}</span>{' '}
                <span className="text-[#424242]">{item.summary}</span>
              </p>
              <span className="font-mono text-[11px] text-[#7A827A] tabular-nums shrink-0">
                {item.timestamp}
              </span>
            </div>
            {item.detail && (
              <p className="text-[11px] text-[#616961] mt-0.5 leading-relaxed">{item.detail}</p>
            )}
          </li>
        );
      })}
    </ol>
  );
}
