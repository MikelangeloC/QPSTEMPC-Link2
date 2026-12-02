import React from 'react';
import { Modal, StatusIndicator, formatDateTime } from '../../../components/ui/Primitives.tsx';

export interface BroadcastCampaignDetailData {
  campaign: {
    campaign_code: string;
    title: string;
    creator_name: string;
    approver_name: string | null;
    created_at: string;
    sent_at: string | null;
    status: string;
    portal_body: string;
    sms_body: string;
    email_body: string;
  };
  deliveries: Array<{
    id: number;
    recipient_name: string;
    recipient_target: string;
    channel: string;
    status: string;
    sms_segments: number;
    cost_php: number;
    failure_reason: string;
    is_test: number;
    sent_at?: string;
    created_at?: string;
  }>;
  channelBreakdown: Array<{
    channel: string;
    status: string;
    count: number;
    segments: number;
    cost_php: number;
  }>;
}

export function BroadcastCampaignDetailModal({
  detailCampaign,
  onClose,
}: {
  detailCampaign: BroadcastCampaignDetailData | null;
  onClose: () => void;
}) {
  return (
    <Modal
      open={Boolean(detailCampaign)}
      onClose={onClose}
      title={
        detailCampaign
          ? `${detailCampaign.campaign.campaign_code} — ${detailCampaign.campaign.title}`
          : 'Campaign Details'
      }
      maxWidth="max-w-4xl"
    >
      {detailCampaign && (
        <div className="space-y-4 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-link-border-subtle">
            <div className="space-y-0.5">
              <div className="text-link-text-muted">
                Maker: <strong className="text-link-text-strong">{detailCampaign.campaign.creator_name}</strong> ·
                Checker:{' '}
                <strong className="text-link-text-strong">
                  {detailCampaign.campaign.approver_name || 'Pending'}
                </strong>
              </div>
              <div className="text-link-text-muted">
                Created {formatDateTime(detailCampaign.campaign.created_at)}
                {detailCampaign.campaign.sent_at
                  ? ` · Dispatched ${formatDateTime(detailCampaign.campaign.sent_at)}`
                  : ''}
              </div>
            </div>
            <StatusIndicator status={detailCampaign.campaign.status} />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            {detailCampaign.campaign.portal_body && (
              <div className="p-3 rounded bg-link-surface-alt border border-link-border">
                <p className="font-semibold text-link-text-strong mb-1">Portal Notice</p>
                <p className="text-link-text whitespace-pre-wrap">{detailCampaign.campaign.portal_body}</p>
              </div>
            )}
            {detailCampaign.campaign.sms_body && (
              <div className="p-3 rounded bg-link-surface-alt border border-link-border">
                <p className="font-semibold text-link-text-strong mb-1">SMS Body</p>
                <p className="text-link-text whitespace-pre-wrap">{detailCampaign.campaign.sms_body}</p>
              </div>
            )}
            {detailCampaign.campaign.email_body && (
              <div className="p-3 rounded bg-link-surface-alt border border-link-border">
                <p className="font-semibold text-link-text-strong mb-1">Email Body</p>
                <p className="text-link-text whitespace-pre-wrap">{detailCampaign.campaign.email_body}</p>
              </div>
            )}
          </div>

          {detailCampaign.channelBreakdown.length > 0 && (
            <div>
              <h4 className="font-semibold text-link-text-strong mb-2">Delivery Outcome Breakdown</h4>
              <div className="flex flex-wrap gap-2">
                {detailCampaign.channelBreakdown.map((b, idx) => (
                  <div
                    key={idx}
                    className="px-3 py-2 rounded border border-link-border bg-link-surface flex items-center gap-2"
                  >
                    <span className="uppercase font-semibold">{b.channel}</span>
                    <StatusIndicator status={b.status} />
                    <span className="font-mono font-semibold">{b.count}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div>
            <h4 className="font-semibold text-link-text-strong mb-2">
              Delivery & Test Audit Log ({detailCampaign.deliveries.length} rows)
            </h4>
            {detailCampaign.deliveries.length === 0 ? (
              <p className="text-link-text-muted">No dispatches or test sends logged yet.</p>
            ) : (
              <div className="max-h-64 overflow-y-auto border border-link-border-subtle rounded">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="bg-link-surface-alt border-b border-link-border-subtle text-link-text-muted">
                      <th className="py-2 px-3">Recipient</th>
                      <th className="py-2 px-3">Channel</th>
                      <th className="py-2 px-3">Status</th>
                      <th className="py-2 px-3">Notes / Cost</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-link-border-subtle">
                    {detailCampaign.deliveries.map((d) => (
                      <tr key={d.id}>
                        <td className="py-2 px-3">
                          <div className="font-medium text-link-text-strong">{d.recipient_name}</div>
                          <div className="font-mono text-[11px] text-link-text-muted">
                            {d.recipient_target}
                          </div>
                        </td>
                        <td className="py-2 px-3 uppercase font-medium">{d.channel}</td>
                        <td className="py-2 px-3">
                          <StatusIndicator status={d.status} />
                        </td>
                        <td className="py-2 px-3 text-link-text-muted">
                          {d.failure_reason || (d.cost_php > 0 ? `₱${d.cost_php.toFixed(2)}` : 'OK')}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}
    </Modal>
  );
}
