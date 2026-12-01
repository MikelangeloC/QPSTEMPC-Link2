import type { AppDb } from '../db/connection.ts';
import { recordAuditLog } from '../middleware/auth.ts';
import {
  resolveEmailProvider,
  resolveSmsProvider,
  sendEmail,
  sendSms,
} from './messagingService.ts';

export interface TransactionalNoticeParams {
  /** Optional portal member ID — used to load contact info and respect member SMS/Email notification preferences */
  memberId?: number | null;
  /** Explicit mobile number (required for public guests without a memberId; overrides member record if given) */
  mobileNumber?: string | null;
  /** Explicit email address (required for public guests without a memberId; overrides member record if given) */
  email?: string | null;
  /** Concise SMS copy (RA 10173 compliant — never include passwords, PINs, OTPs, or private internal notes) */
  smsText?: string;
  /** Email subject line */
  emailSubject?: string;
  /** Plain-text email body */
  emailBody?: string;
  /** Event label for diagnostics and audit logs */
  eventType: string;
  entityType: string;
  entityId?: string | number;
}

export interface TransactionalDispatchSummary {
  smsAttempted: boolean;
  smsOk: boolean;
  emailAttempted: boolean;
  emailOk: boolean;
}

/**
 * Best-effort outbound SMS and Email notification dispatcher for transactional cooperative events
 * (Dormitel bookings, Online Membership applications, Co-Maker nominations, Loan/Withdrawal/Sukli updates).
 *
 * - Respects member SMS/Email opt-in preferences when `memberId` is provided.
 * - Never blocks or throws when external SMS/Email providers are unconfigured or slow.
 * - Logs delivery failures to `audit_logs` without storing sensitive credentials.
 */
export function dispatchTransactionalNotice(
  db: AppDb,
  params: TransactionalNoticeParams
): Promise<TransactionalDispatchSummary> {
  let targetMobile = (params.mobileNumber || '').trim();
  let targetEmail = (params.email || '').trim();
  let smsAllowed = true;
  let emailAllowed = true;

  if (params.memberId) {
    try {
      const memberRow = db
        .prepare('SELECT mobile_number, email FROM member_accounts WHERE id = ?')
        .get(params.memberId) as { mobile_number?: string | null; email?: string | null } | undefined;
      if (memberRow) {
        if (!targetMobile && memberRow.mobile_number) targetMobile = String(memberRow.mobile_number).trim();
        if (!targetEmail && memberRow.email) targetEmail = String(memberRow.email).trim();
      }

      const prefs = db
        .prepare('SELECT sms_enabled, email_enabled FROM member_notification_preferences WHERE member_id = ?')
        .get(params.memberId) as { sms_enabled?: number; email_enabled?: number } | undefined;
      if (prefs) {
        if (prefs.sms_enabled === 0) smsAllowed = false;
        if (prefs.email_enabled === 0) emailAllowed = false;
      }
    } catch {
      // Never abort notification flow on lookup error
    }
  }

  const smsProvider = resolveSmsProvider();
  const emailProvider = resolveEmailProvider();

  const shouldSendSms = Boolean(smsAllowed && smsProvider.configured && targetMobile && params.smsText?.trim());
  const shouldSendEmail = Boolean(
    emailAllowed &&
      emailProvider.configured &&
      targetEmail &&
      params.emailSubject?.trim() &&
      params.emailBody?.trim()
  );

  if (!shouldSendSms && !shouldSendEmail) {
    return Promise.resolve({
      smsAttempted: false,
      smsOk: false,
      emailAttempted: false,
      emailOk: false,
    });
  }

  return (async () => {
    let smsOk = false;
    let emailOk = false;

    if (shouldSendSms) {
      try {
        const res = await sendSms({
          to: targetMobile,
          message: params.smsText!.trim(),
          purpose: 'notice',
        });
        smsOk = res.ok;
        if (!res.ok) {
          try {
            recordAuditLog(db, {
              action: 'TRANSACTIONAL_SMS_FAILED',
              entityType: params.entityType,
              entityId: params.entityId,
              severity: 'warning',
              details: {
                eventType: params.eventType,
                provider: res.provider,
                error: res.error || 'Unknown SMS error',
              },
            });
          } catch {
            // DB may be closed during test teardown
          }
        }
      } catch {
        smsOk = false;
      }
    }

    if (shouldSendEmail) {
      try {
        const res = await sendEmail({
          to: targetEmail,
          subject: params.emailSubject!.trim(),
          text: params.emailBody!.trim(),
        });
        emailOk = res.ok;
        if (!res.ok) {
          try {
            recordAuditLog(db, {
              action: 'TRANSACTIONAL_EMAIL_FAILED',
              entityType: params.entityType,
              entityId: params.entityId,
              severity: 'warning',
              details: {
                eventType: params.eventType,
                provider: res.provider,
                error: res.error || 'Unknown email error',
              },
            });
          } catch {
            // DB may be closed during test teardown
          }
        }
      } catch {
        emailOk = false;
      }
    }

    return {
      smsAttempted: shouldSendSms,
      smsOk,
      emailAttempted: shouldSendEmail,
      emailOk,
    };
  })();
}
