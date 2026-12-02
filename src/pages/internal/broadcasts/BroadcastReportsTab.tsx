import React from 'react';
import { Download, FileSpreadsheet } from 'lucide-react';
import {
  LoadingRows,
  Panel,
  StatusIndicator,
  formatDateTime,
  primaryBtnClass,
  secondaryBtnClass,
} from '../../../components/ui/Primitives.tsx';

export interface BroadcastReportData {
  period: string;
  totals: {
    campaignCount: number;
    portalDelivered: number;
    smsSent: number;
    emailSent: number;
    suppressedOptOut: number;
    actualSmsSegments: number;
    actualSmsCostPhp: number;
    statusNoticesCount: number;
  };
  campaigns: Array<Record<string, unknown>>;
  statusNotices: Array<Record<string, unknown>>;
}

export function BroadcastReportsTab({
  reportPeriod,
  onPeriodChange,
  reportData,
  canExport,
  onExport,
}: {
  reportPeriod: 'all' | 'monthly' | 'yearly';
  onPeriodChange: (period: 'all' | 'monthly' | 'yearly') => void;
  reportData: BroadcastReportData | null;
  canExport: boolean;
  onExport: (path: string) => void;
}) {
  return (
    <div className="space-y-5">
      <Panel
        title="Campaign Delivery & SMS Cost Summary"
        subtitle="Audit-ready delivery totals, opt-out suppressions, and Philippine Peso SMS spend tracking."
        action={
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={reportPeriod}
              onChange={(e) => onPeriodChange(e.target.value as 'all' | 'monthly' | 'yearly')}
              className="px-2.5 py-1.5 text-xs bg-link-surface border border-link-border-strong rounded-md"
            >
              <option value="all">All Time</option>
              <option value="monthly">Last 30 Days</option>
              <option value="yearly">Last 12 Months</option>
            </select>
            {canExport && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    onExport(
                      `/api/broadcasts/reports/export?format=csv&period=${encodeURIComponent(reportPeriod)}`
                    )
                  }
                  className={secondaryBtnClass}
                >
                  <Download className="w-4 h-4" />
                  Export CSV
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onExport(
                      `/api/broadcasts/reports/export?format=xlsx&period=${encodeURIComponent(reportPeriod)}`
                    )
                  }
                  className={primaryBtnClass}
                >
                  <FileSpreadsheet className="w-4 h-4" />
                  Export Excel (.xlsx)
                </button>
              </>
            )}
          </div>
        }
      >
        {!reportData ? (
          <LoadingRows rows={4} />
        ) : (
          <div className="space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="p-3.5 rounded-lg bg-link-surface-alt border border-link-border">
                <p className="text-xs text-link-text-muted">Campaigns in Period</p>
                <p className="text-xl font-semibold text-link-text-strong tabular-nums mt-1">
                  {reportData.totals.campaignCount}
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-link-tint border border-link-tint-border">
                <p className="text-xs text-link-deep">Portal Delivered</p>
                <p className="text-xl font-semibold text-link-text-strong tabular-nums mt-1">
                  {reportData.totals.portalDelivered}
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-link-surface-alt border border-link-border">
                <p className="text-xs text-link-text-muted">Actual SMS Cost</p>
                <p className="text-xl font-semibold text-link-text-strong tabular-nums mt-1">
                  ₱{reportData.totals.actualSmsCostPhp.toFixed(2)}
                </p>
                <p className="text-[11px] text-link-text-muted">
                  {reportData.totals.actualSmsSegments} segments · {reportData.totals.smsSent} sent
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-link-surface-alt border border-link-border">
                <p className="text-xs text-link-text-muted">Opt-Outs Suppressed</p>
                <p className="text-xl font-semibold text-link-warning tabular-nums mt-1">
                  {reportData.totals.suppressedOptOut}
                </p>
                <p className="text-[11px] text-link-text-muted">
                  {reportData.totals.statusNoticesCount} status notices logged
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-link-border text-link-text-muted font-semibold">
                    <th className="py-2 pr-3">Campaign</th>
                    <th className="py-2 px-3">Status</th>
                    <th className="py-2 px-3">Portal</th>
                    <th className="py-2 px-3">SMS Sent</th>
                    <th className="py-2 px-3">Email Sent</th>
                    <th className="py-2 px-3">Opt-Outs</th>
                    <th className="py-2 px-3">Est. / Actual SMS Cost</th>
                    <th className="py-2 pl-3">Dispatched</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-link-border-subtle">
                  {reportData.campaigns.map((row) => (
                    <tr key={String(row.id)}>
                      <td className="py-2.5 pr-3">
                        <div className="font-mono text-[11px] text-link-text-muted">
                          {String(row.campaign_code)}
                        </div>
                        <div className="font-medium text-link-text-strong">{String(row.title)}</div>
                      </td>
                      <td className="py-2.5 px-3">
                        <StatusIndicator status={String(row.status)} />
                      </td>
                      <td className="py-2.5 px-3 tabular-nums font-medium text-link-deep">
                        {Number(row.portal_delivered || 0)}
                      </td>
                      <td className="py-2.5 px-3 tabular-nums">{Number(row.sms_sent || 0)}</td>
                      <td className="py-2.5 px-3 tabular-nums">{Number(row.email_sent || 0)}</td>
                      <td className="py-2.5 px-3 tabular-nums text-link-warning">
                        {Number(row.suppressed_opt_out || 0)}
                      </td>
                      <td className="py-2.5 px-3 tabular-nums">
                        Est. ₱{Number(row.estimated_sms_cost_php || 0).toFixed(2)} / Act. ₱
                        {Number(row.actual_sms_cost_php || 0).toFixed(2)}
                      </td>
                      <td className="py-2.5 pl-3 text-link-text-muted">
                        {formatDateTime(row.sent_at ? String(row.sent_at) : null)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </Panel>
    </div>
  );
}
