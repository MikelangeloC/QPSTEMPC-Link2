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
              className="px-2.5 py-1.5 text-xs bg-white border border-[#BDBDBD] rounded-md"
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
              <div className="p-3.5 rounded-lg bg-[#FAFAFA] border border-[#E5E8E5]">
                <p className="text-xs text-[#6B726B]">Campaigns in Period</p>
                <p className="text-xl font-semibold text-[#1E241E] tabular-nums mt-1">
                  {reportData.totals.campaignCount}
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-[#EEF7EA] border border-[#C5E1B8]">
                <p className="text-xs text-[#2E7D32]">Portal Delivered</p>
                <p className="text-xl font-semibold text-[#1E241E] tabular-nums mt-1">
                  {reportData.totals.portalDelivered}
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-[#FAFAFA] border border-[#E5E8E5]">
                <p className="text-xs text-[#6B726B]">Actual SMS Cost</p>
                <p className="text-xl font-semibold text-[#1E241E] tabular-nums mt-1">
                  ₱{reportData.totals.actualSmsCostPhp.toFixed(2)}
                </p>
                <p className="text-[11px] text-[#6B726B]">
                  {reportData.totals.actualSmsSegments} segments · {reportData.totals.smsSent} sent
                </p>
              </div>
              <div className="p-3.5 rounded-lg bg-[#FAFAFA] border border-[#E5E8E5]">
                <p className="text-xs text-[#6B726B]">Opt-Outs Suppressed</p>
                <p className="text-xl font-semibold text-[#B45309] tabular-nums mt-1">
                  {reportData.totals.suppressedOptOut}
                </p>
                <p className="text-[11px] text-[#6B726B]">
                  {reportData.totals.statusNoticesCount} status notices logged
                </p>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-[#E2E5E2] text-[#6B726B] font-semibold">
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
                <tbody className="divide-y divide-[#ECEEEC]">
                  {reportData.campaigns.map((row) => (
                    <tr key={String(row.id)}>
                      <td className="py-2.5 pr-3">
                        <div className="font-mono text-[11px] text-[#6B726B]">
                          {String(row.campaign_code)}
                        </div>
                        <div className="font-medium text-[#1E241E]">{String(row.title)}</div>
                      </td>
                      <td className="py-2.5 px-3">
                        <StatusIndicator status={String(row.status)} />
                      </td>
                      <td className="py-2.5 px-3 tabular-nums font-medium text-[#2E7D32]">
                        {Number(row.portal_delivered || 0)}
                      </td>
                      <td className="py-2.5 px-3 tabular-nums">{Number(row.sms_sent || 0)}</td>
                      <td className="py-2.5 px-3 tabular-nums">{Number(row.email_sent || 0)}</td>
                      <td className="py-2.5 px-3 tabular-nums text-[#B45309]">
                        {Number(row.suppressed_opt_out || 0)}
                      </td>
                      <td className="py-2.5 px-3 tabular-nums">
                        Est. ₱{Number(row.estimated_sms_cost_php || 0).toFixed(2)} / Act. ₱
                        {Number(row.actual_sms_cost_php || 0).toFixed(2)}
                      </td>
                      <td className="py-2.5 pl-3 text-[#6B726B]">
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
