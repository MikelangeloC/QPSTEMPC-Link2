/**
 * Central reversible deferral configuration for Member Online Services transactions.
 *
 * Feature Status: Deferred — Pending BMS Integration Capability
 *
 * Scope of temporary deferral:
 *  1. New member loan applications
 *  2. Member co-maker approval, acceptance, decline, and replacement actions
 *  3. New savings withdrawal applications
 *  4. New Sukli (excess payment) refund applications
 *
 * Preserved workflows:
 *  - Read-only access to existing member application history, co-maker records, and attachments
 *  - Staff-side application review, processing, and remittance dispatch (/api/applications/staff/*)
 *  - Public Membership Application and Status Tracker (/api/applications/public/membership*)
 *  - Dormitel bookings, Loan Calculator, Public Loan Estimator, and Member Communications Center
 *
 * IMPORTANT: Never expose confidential vendor or technical integration details in
 * ONLINE_SERVICES_MEMBER_NOTICE. Re-enabling requires a documented BMS interface
 * specification and separate management approval.
 */

export const ONLINE_SERVICES_TRANSACTIONS_DEFERRED = true;

export const ONLINE_SERVICES_INTERNAL_STATUS =
  'Deferred — Pending BMS Integration Capability' as const;

export const ONLINE_SERVICES_DEFERRED_CODE = 'ONLINE_SERVICES_DEFERRED' as const;

export const ONLINE_SERVICES_MEMBER_NOTICE =
  'Online Services transactions are temporarily unavailable while system integration is being prepared. Existing transaction records remain preserved. For assistance, please contact QPSTEMPC through Member Communications.';

export type DeferredOnlineServiceTransactionType =
  | 'loan_application'
  | 'comaker_decision'
  | 'comaker_replacement'
  | 'comaker_lookup'
  | 'savings_withdrawal'
  | 'sukli_refund'
  | 'application_cancel';

export function resolvePortalServicesInitialModal(
  accountStatus: string | undefined,
  search: string,
  deferred: boolean = ONLINE_SERVICES_TRANSACTIONS_DEFERRED
): 'loan' | 'withdrawal' | 'sukli' | null {
  if (deferred) return null;
  if (accountStatus !== 'verified_member') return null;
  const action = new URLSearchParams(search).get('action');
  if (action === 'loan' || action === 'withdrawal' || action === 'sukli') {
    return action;
  }
  return null;
}
