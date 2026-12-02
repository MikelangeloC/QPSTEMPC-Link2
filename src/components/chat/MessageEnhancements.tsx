import React, { useEffect, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, Reply, SmilePlus, Star, X, XCircle } from 'lucide-react';

export const REACTION_EMOJIS = ['👍', '❤️', '🙏', '✅', '👀'] as const;

export interface MessageQuoteSnippet {
  id: number;
  sender_type: string;
  sender_name: string;
  visibility: string;
  body: string;
  created_at: string;
}

export interface MessageReactionGroup {
  emoji: string;
  count: number;
  reactedByMe: boolean;
  actors: string[];
}

export interface SlaStatusSummary {
  stage: 'first_response' | 'resolution' | 'completed';
  state: 'on_track' | 'at_risk' | 'breached' | 'met';
  dueAt: string | null;
  remainingMinutes: number | null;
  label: string;
}

export interface ConversationRating {
  conversation_id: number;
  member_id: number;
  rating: number;
  feedback: string;
  created_at: string;
  updated_at: string;
}

export interface ReplyTarget {
  id: number;
  sender_name: string;
  body: string;
  visibility: 'public' | 'internal_note';
}

export interface LoanAssessmentCardInfo {
  id: number;
  assessment_code: string;
  product_name: string;
  gross_amount: number;
  term_months: number;
  annual_rate_percent: number;
  net_proceeds: number;
  monthly_payment: number;
  decision_status: string;
  member_decision: 'pending' | 'approved' | 'declined';
  member_decision_at: string | null;
  member_decision_note: string;
}

export interface RemittanceConfirmationCardInfo {
  id: number;
  batch_id: number | null;
  voucher_number: string;
  gross_amount: number;
  transaction_fee: number;
  net_amount: number;
  reference_number: string;
  recipient_name: string;
  sender_name: string;
  remittance_channel: string;
  notes: string;
  created_at: string;
}

/* -------------------------------------------------------------------------- */
/* Quoted Reply Preview (inside message bubble)                               */
/* -------------------------------------------------------------------------- */

export function QuotedReplyPreview({
  quote,
  tone = 'light',
  onJumpToMessage,
}: {
  quote: MessageQuoteSnippet;
  tone?: 'light' | 'dark' | 'note';
  onJumpToMessage?: (messageId: number) => void;
}) {
  const toneClasses =
    tone === 'dark'
      ? 'bg-white/15 border-white/60 text-white/95 hover:bg-white/25'
      : tone === 'note'
        ? 'bg-link-warning-bg/70 border-link-warning text-link-warning hover:bg-link-warning-bg'
        : 'bg-[#F4F7F4] border-link-deep text-link-text hover:bg-link-tint';

  const senderClass =
    tone === 'dark' ? 'text-[#D7F0D4]' : tone === 'note' ? 'text-link-warning' : 'text-link-deep';

  return (
    <button
      type="button"
      onClick={() => onJumpToMessage?.(quote.id)}
      className={`w-full text-left mb-2 px-2.5 py-1.5 rounded-lg border-l-2 transition-colors ${toneClasses}`}
      title="Jump to quoted message"
    >
      <p className={`text-[10px] font-semibold truncate ${senderClass}`}>
        Replying to {quote.sender_name}
        {quote.visibility === 'internal_note' ? ' (Internal Note)' : ''}
      </p>
      <p className="text-[11px] opacity-90 line-clamp-2 break-words">{quote.body}</p>
    </button>
  );
}

/* -------------------------------------------------------------------------- */
/* Composer Reply Banner (above text input)                                   */
/* -------------------------------------------------------------------------- */

export function ComposerReplyBanner({
  target,
  onClear,
}: {
  target: ReplyTarget;
  onClear: () => void;
}) {
  const isNote = target.visibility === 'internal_note';
  return (
    <div
      className={`flex items-start justify-between gap-2 px-3 py-2 rounded-lg border-l-2 text-xs ${
        isNote
          ? 'bg-link-warning-bg border-link-warning text-link-warning'
          : 'bg-[#F3F8F2] border-link-deep text-link-text-strong'
      }`}
    >
      <div className="min-w-0 flex-1">
        <p className={`text-[11px] font-semibold inline-flex items-center gap-1 ${isNote ? 'text-link-warning' : 'text-link-deep'}`}>
          <Reply className="w-3 h-3 shrink-0" />
          <span>
            Replying to {target.sender_name}
            {isNote ? ' (Internal Note)' : ''}
          </span>
        </p>
        <p className="text-[11px] opacity-85 truncate mt-0.5">{target.body}</p>
      </div>
      <button
        type="button"
        onClick={onClear}
        aria-label="Cancel reply"
        className="p-1 rounded hover:bg-black/5 text-link-text-muted hover:text-link-text-strong shrink-0"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Message Reaction Bar + Quick Reply Trigger                                 */
/* -------------------------------------------------------------------------- */

export function MessageReactionBar({
  reactions = [],
  align = 'left',
  canReact = true,
  canReply = true,
  onToggleReaction,
  onReply,
}: {
  reactions?: MessageReactionGroup[];
  align?: 'left' | 'right';
  canReact?: boolean;
  canReply?: boolean;
  onToggleReaction: (emoji: string) => void;
  onReply?: () => void;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!pickerOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setPickerOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [pickerOpen]);

  return (
    <div
      ref={wrapRef}
      className={`relative flex flex-wrap items-center gap-1 mt-1 ${
        align === 'right' ? 'justify-end' : 'justify-start'
      }`}
    >
      {reactions.map((r) => (
        <button
          key={r.emoji}
          type="button"
          disabled={!canReact}
          onClick={() => onToggleReaction(r.emoji)}
          title={r.actors.length > 0 ? r.actors.join(', ') : r.emoji}
          className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-[11px] border transition-colors ${
            r.reactedByMe
              ? 'bg-link-tint border-link-deep text-link-text-strong font-semibold'
              : 'bg-link-surface border-link-border-strong text-link-text hover:border-link-border-strong'
          }`}
        >
          <span>{r.emoji}</span>
          <span className="font-mono text-[10px]">{r.count}</span>
        </button>
      ))}

      {canReact && (
        <div className="relative">
          <button
            type="button"
            onClick={() => setPickerOpen((v) => !v)}
            aria-label="Add reaction"
            title="React"
            className="inline-flex items-center justify-center w-6 h-6 rounded-full border border-transparent hover:border-link-border-strong hover:bg-link-surface text-link-text-muted hover:text-link-text-strong transition-colors"
          >
            <SmilePlus className="w-3.5 h-3.5" />
          </button>

          {pickerOpen && (
            <div
              className={`absolute bottom-7 z-30 flex items-center gap-1 px-2 py-1 rounded-full bg-link-surface border border-link-border-strong shadow-md ${
                align === 'right' ? 'right-0' : 'left-0'
              }`}
            >
              {REACTION_EMOJIS.map((emoji) => (
                <button
                  key={emoji}
                  type="button"
                  onClick={() => {
                    onToggleReaction(emoji);
                    setPickerOpen(false);
                  }}
                  className="w-7 h-7 rounded-full hover:bg-link-tint flex items-center justify-center text-sm transition-transform hover:scale-110"
                  aria-label={`React with ${emoji}`}
                >
                  {emoji}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {canReply && onReply && (
        <button
          type="button"
          onClick={onReply}
          aria-label="Reply to this message"
          title="Reply"
          className="inline-flex items-center gap-1 px-1.5 h-6 rounded-full border border-transparent hover:border-link-border-strong hover:bg-link-surface text-[10px] font-medium text-link-text-muted hover:text-link-deep transition-colors"
        >
          <Reply className="w-3 h-3" />
          <span className="hidden sm:inline">Reply</span>
        </button>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Live SLA Countdown & Breach Warning Badge                                  */
/* -------------------------------------------------------------------------- */

export function SlaBadge({
  sla,
  compact = false,
}: {
  sla?: SlaStatusSummary | null;
  compact?: boolean;
}) {
  if (!sla) return null;

  const styles: Record<SlaStatusSummary['state'], string> = {
    breached: 'bg-link-danger-bg border-link-danger-border text-link-danger',
    at_risk: 'bg-link-warning-bg border-link-warning-border text-link-warning',
    on_track: 'bg-link-tint border-link-tint-border text-link-deep',
    met: 'bg-link-tint border-link-tint-border text-link-deep',
  };

  const Icon =
    sla.state === 'breached'
      ? AlertTriangle
      : sla.state === 'met'
        ? CheckCircle2
        : Clock;

  return (
    <span
      className={`inline-flex items-center gap-1 rounded border font-medium whitespace-nowrap ${
        compact ? 'px-1.5 py-0.5 text-[10px]' : 'px-2 py-0.5 text-[11px]'
      } ${styles[sla.state]}`}
      title={sla.dueAt ? `SLA Target: ${new Date(sla.dueAt).toLocaleString()}` : sla.label}
    >
      <Icon className={compact ? 'w-2.5 h-2.5 shrink-0' : 'w-3 h-3 shrink-0'} />
      <span>{sla.label}</span>
    </span>
  );
}

/* -------------------------------------------------------------------------- */
/* Post-Resolution Member Satisfaction (CSAT) Interactive Card                */
/* -------------------------------------------------------------------------- */

const STAR_LABELS: Record<number, string> = {
  1: 'Poor',
  2: 'Needs Improvement',
  3: 'Satisfactory',
  4: 'Very Good',
  5: 'Excellent',
};

export function MemberCsatCard({
  existingRating,
  onSubmit,
}: {
  existingRating?: ConversationRating | null;
  onSubmit: (rating: number, feedback: string) => Promise<void>;
}) {
  const [selected, setSelected] = useState<number>(existingRating?.rating || 0);
  const [hovered, setHovered] = useState<number>(0);
  const [feedback, setFeedback] = useState<string>(existingRating?.feedback || '');
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setSelected(existingRating?.rating || 0);
    setFeedback(existingRating?.feedback || '');
  }, [existingRating?.rating, existingRating?.feedback]);

  const activeStars = hovered || selected;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selected < 1 || selected > 5) return;
    setSaving(true);
    setSavedNotice(false);
    try {
      await onSubmit(selected, feedback.trim());
      setSavedNotice(true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-2xl bg-[#F6FAF5] border border-link-tint-border p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-bold text-link-text-strong">
            {existingRating ? 'Your Service Satisfaction Rating' : 'How was our service on this inquiry?'}
          </p>
          <p className="text-[11px] text-link-text-muted">
            Rate your experience so QPSTEMPC can continue improving member assistance.
          </p>
        </div>
        {activeStars > 0 && (
          <span className="text-xs font-semibold text-link-deep">
            {activeStars}/5 · {STAR_LABELS[activeStars]}
          </span>
        )}
      </div>

      <div className="flex items-center gap-1.5" role="radiogroup" aria-label="Service rating from 1 to 5 stars">
        {[1, 2, 3, 4, 5].map((star) => {
          const filled = star <= activeStars;
          return (
            <button
              key={star}
              type="button"
              role="radio"
              aria-checked={selected === star}
              aria-label={`${star} star${star > 1 ? 's' : ''} - ${STAR_LABELS[star]}`}
              onMouseEnter={() => setHovered(star)}
              onMouseLeave={() => setHovered(0)}
              onClick={() => {
                setSelected(star);
                setSavedNotice(false);
              }}
              className="p-1.5 rounded-lg hover:bg-white/80 transition-transform active:scale-95"
            >
              <Star
                className={`w-6 h-6 transition-colors ${
                  filled ? 'fill-[#F59E0B] text-link-warning' : 'text-[#9CA3AF]'
                }`}
              />
            </button>
          );
        })}
      </div>

      <div className="flex flex-col sm:flex-row gap-2">
        <input
          type="text"
          maxLength={600}
          value={feedback}
          onChange={(e) => {
            setFeedback(e.target.value);
            setSavedNotice(false);
          }}
          placeholder="Optional feedback or suggestion for our team..."
          className="flex-1 rounded-xl border border-[#C5D8C1] bg-link-surface px-3 py-2 text-xs text-link-text-strong focus:outline-none focus:border-link-deep"
        />
        <button
          type="submit"
          disabled={saving || selected < 1}
          className="min-h-[38px] px-4 py-2 rounded-xl bg-link-accent-bg text-white text-xs font-semibold hover:bg-link-accent-hover disabled:opacity-45 shrink-0"
        >
          {saving ? 'Saving...' : existingRating ? 'Update Rating' : 'Submit Rating'}
        </button>
      </div>

      {savedNotice && (
        <p className="text-[11px] font-medium text-link-deep inline-flex items-center gap-1">
          <CheckCircle2 className="w-3.5 h-3.5" />
          Thank you! Your feedback has been recorded for our cooperative quality team.
        </p>
      )}
    </form>
  );
}

/* -------------------------------------------------------------------------- */
/* Staff Read-Only CSAT Display (CRM Sidebar)                                 */
/* -------------------------------------------------------------------------- */

export function StaffCsatSummaryCard({ rating }: { rating: ConversationRating }) {
  return (
    <div className="rounded-lg bg-link-warning-bg border border-link-warning-border p-3 space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-0.5" aria-label={`Rated ${rating.rating} out of 5`}>
          {[1, 2, 3, 4, 5].map((star) => (
            <Star
              key={star}
              className={`w-3.5 h-3.5 ${
                star <= rating.rating ? 'fill-[#F59E0B] text-link-warning' : 'text-[#D1D5DB]'
              }`}
            />
          ))}
        </div>
        <span className="text-xs font-bold text-link-warning font-mono">
          {rating.rating}.0 / 5
        </span>
      </div>
      {rating.feedback ? (
        <p className="text-xs text-link-text italic">&ldquo;{rating.feedback}&rdquo;</p>
      ) : (
        <p className="text-[11px] text-link-text-muted">No written comment provided.</p>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Loan Assessment Interactive Decision Card (Member Approve/Deny & Staff)    */
/* -------------------------------------------------------------------------- */

function formatCardPhp(value: number): string {
  const safe = Number.isFinite(value) ? value : 0;
  return `₱${safe.toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function LoanAssessmentDecisionCard({
  assessment,
  mode,
  disabled = false,
  onSubmitDecision,
}: {
  assessment: LoanAssessmentCardInfo;
  mode: 'member' | 'staff';
  disabled?: boolean;
  onSubmitDecision?: (
    assessmentId: number,
    decision: 'approved' | 'declined',
    note: string
  ) => Promise<void>;
}) {
  const [pendingChoice, setPendingChoice] = useState<'approved' | 'declined' | null>(null);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [localError, setLocalError] = useState('');

  const handleConfirm = async () => {
    if (!pendingChoice || !onSubmitDecision) return;
    setSubmitting(true);
    setLocalError('');
    try {
      await onSubmitDecision(assessment.id, pendingChoice, note.trim());
      setPendingChoice(null);
      setNote('');
    } catch (err) {
      setLocalError(err instanceof Error ? err.message : 'Unable to record your response.');
    } finally {
      setSubmitting(false);
    }
  };

  const isPending = assessment.member_decision === 'pending';
  const isApproved = assessment.member_decision === 'approved';

  return (
    <div className="mt-3 rounded-xl border border-link-tint-border bg-[#F7FBF6] p-3 text-xs text-link-text-strong space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <span className="font-mono font-bold text-link-deep">{assessment.assessment_code}</span>
          <span className="mx-1.5 text-link-text-muted">·</span>
          <span className="font-semibold text-link-text-strong">{assessment.product_name}</span>
        </div>
        {!isPending && (
          <span
            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
              isApproved
                ? 'bg-link-tint border-link-tint-border text-link-deep'
                : 'bg-link-danger-bg border-link-danger-border text-link-danger'
            }`}
          >
            {isApproved ? (
              <CheckCircle2 className="w-3.5 h-3.5" />
            ) : (
              <XCircle className="w-3.5 h-3.5" />
            )}
            <span>{isApproved ? 'Approved' : 'Denied'}</span>
          </span>
        )}
        {isPending && mode === 'staff' && (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border bg-link-warning-bg border-link-warning-border text-link-warning text-[11px] font-semibold">
            <Clock className="w-3 h-3" />
            <span>Awaiting Member Response</span>
          </span>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2 pt-1 border-t border-link-tint-border text-[11px]">
        <div>
          <span className="text-link-text-muted block">Gross Loan</span>
          <span className="font-mono font-semibold text-link-text-strong">
            {formatCardPhp(assessment.gross_amount)}
          </span>
        </div>
        <div>
          <span className="text-link-text-muted block">Est. Net Proceeds</span>
          <span className="font-mono font-semibold text-link-deep">
            {formatCardPhp(assessment.net_proceeds)}
          </span>
        </div>
        <div>
          <span className="text-link-text-muted block">Term / Monthly</span>
          <span className="font-mono font-semibold text-link-text-strong">
            {assessment.term_months}m
            {assessment.monthly_payment > 0 ? ` · ${formatCardPhp(assessment.monthly_payment)}` : ''}
          </span>
        </div>
      </div>

      {isPending && mode === 'member' && !disabled && (
        <div className="pt-2 border-t border-link-tint-border space-y-2">
          {!pendingChoice ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setLocalError('');
                  setPendingChoice('approved');
                }}
                className="flex-1 min-h-[40px] px-3 py-2 rounded-lg bg-link-accent-bg hover:bg-link-accent-hover text-white font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Approved</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setLocalError('');
                  setPendingChoice('declined');
                }}
                className="flex-1 min-h-[40px] px-3 py-2 rounded-lg bg-link-surface hover:bg-link-danger-bg text-link-danger border border-link-danger-border font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <XCircle className="w-4 h-4" />
                <span>Denied</span>
              </button>
            </div>
          ) : (
            <div className="rounded-lg bg-link-surface border border-link-border-strong p-2.5 space-y-2">
              <p className="text-xs font-semibold text-link-text-strong">
                Confirm your response:{' '}
                <span className={pendingChoice === 'approved' ? 'text-link-deep' : 'text-link-danger'}>
                  {pendingChoice === 'approved' ? 'APPROVED' : 'DENIED'}
                </span>
              </p>
              <input
                type="text"
                maxLength={500}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Optional remarks (e.g. Proceed with processing, or preferred adjustment)..."
                className="w-full px-2.5 py-1.5 text-xs bg-link-surface border border-link-border-strong rounded-md text-link-text-strong focus:outline-none focus:border-link-deep"
              />
              {localError && <p className="text-[11px] text-link-danger font-medium">{localError}</p>}
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => {
                    setPendingChoice(null);
                    setNote('');
                    setLocalError('');
                  }}
                  className="px-3 py-1.5 rounded-md border border-link-border-strong text-xs font-medium text-link-text hover:bg-link-surface-hover"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={submitting}
                  onClick={() => void handleConfirm()}
                  className={`px-3 py-1.5 rounded-md text-xs font-semibold text-white inline-flex items-center gap-1.5 disabled:opacity-60 ${
                    pendingChoice === 'approved'
                      ? 'bg-link-accent-bg hover:bg-link-accent-hover'
                      : 'bg-[#B91C1C] hover:bg-[#991B1B]'
                  }`}
                >
                  {submitting
                    ? 'Submitting...'
                    : pendingChoice === 'approved'
                      ? 'Confirm Approved'
                      : 'Confirm Denied'}
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {!isPending && (
        <div
          className={`pt-2 border-t text-[11px] ${
            isApproved
              ? 'border-link-tint-border text-link-deep'
              : 'border-link-danger-border text-link-danger'
          }`}
        >
          <p className="font-medium">
            {mode === 'member'
              ? `You clicked ${isApproved ? 'Approved' : 'Denied'} on this loan assessment.`
              : `Member clicked ${isApproved ? 'Approved' : 'Denied'} on this loan assessment.`}
            {assessment.member_decision_at ? ` (${assessment.member_decision_at})` : ''}
          </p>
          {assessment.member_decision_note && (
            <p className="mt-0.5 italic text-link-text">
              Remarks: &ldquo;{assessment.member_decision_note}&rdquo;
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Remittance Released Confirmation Card (Collection Single & Bulk Dispatch)  */
/* -------------------------------------------------------------------------- */

export function RemittanceConfirmationCard({
  remittance,
}: {
  remittance: RemittanceConfirmationCardInfo;
}) {
  return (
    <div className="mt-2.5 rounded-xl border border-link-tint-border bg-[#F5FBF3] p-3 text-xs space-y-2.5 text-link-text-strong">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-link-accent-bg text-white text-[10px] font-bold uppercase tracking-wide">
              <CheckCircle2 className="w-3 h-3" />
              <span>Remittance Released</span>
            </span>
            {remittance.voucher_number && (
              <span className="font-mono text-[11px] font-semibold text-link-deep">
                Voucher: {remittance.voucher_number}
              </span>
            )}
          </div>
          {remittance.recipient_name && (
            <p className="text-xs font-semibold text-link-text-strong mt-1 truncate">
              Recipient: {remittance.recipient_name}
            </p>
          )}
        </div>
        {remittance.reference_number && (
          <div className="text-right">
            <span className="text-[10px] uppercase tracking-wide text-link-text-muted block">Reference No.</span>
            <span className="font-mono text-xs font-bold text-link-text-strong">{remittance.reference_number}</span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-3 gap-2 pt-2 border-t border-link-tint-border text-[11px]">
        <div>
          <span className="text-link-text-muted block">Gross Amount</span>
          <span className="font-mono font-semibold text-link-text-strong">
            {formatCardPhp(remittance.gross_amount)}
          </span>
        </div>
        <div>
          <span className="text-link-text-muted block">Transaction Fee</span>
          <span className="font-mono font-semibold text-link-text-muted">
            {formatCardPhp(remittance.transaction_fee)}
          </span>
        </div>
        <div>
          <span className="text-link-text-muted block">Net Released</span>
          <span className="font-mono font-bold text-link-deep">
            {formatCardPhp(remittance.net_amount)}
          </span>
        </div>
      </div>

      {(remittance.sender_name || remittance.remittance_channel || remittance.notes) && (
        <div className="pt-2 border-t border-link-tint-border flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-[11px] text-link-text">
          {remittance.sender_name && (
            <span>
              <strong className="text-link-text-muted font-medium">Sender:</strong> {remittance.sender_name}
            </span>
          )}
          {remittance.remittance_channel && (
            <span>
              <strong className="text-link-text-muted font-medium">Channel:</strong> {remittance.remittance_channel}
            </span>
          )}
          {remittance.notes && (
            <p className="w-full text-link-text italic mt-0.5">&ldquo;{remittance.notes}&rdquo;</p>
          )}
        </div>
      )}
    </div>
  );
}


