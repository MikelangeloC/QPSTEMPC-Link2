import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Printer, X } from 'lucide-react';
import { formatDate } from '../ui/Primitives.tsx';

export interface PrintableDormitelBooking {
  bookingCode: string;
  roomName: string;
  roomCategory?: string;
  guestType: 'verified_member' | 'member_portal' | 'public_guest';
  guestName: string;
  mobileNumber: string;
  email?: string;
  schoolOrOrganization?: string;
  checkInDate: string;
  checkOutDate: string;
  nights: number;
  roomsRequested: number;
  guestsCount: number;
  ratePerNightPhp: number;
  estimatedTotalPhp: number;
  purposeOfStay?: string;
  specialRequests?: string;
  status: string;
  paymentStatus?: string;
  officialReceiptNumber?: string;
  assignedRoomNumber?: string;
  staffRemarks?: string;
  createdAt?: string;
}

export interface PrintableDormitelPolicy {
  propertyName?: string;
  address?: string;
  dormitelMobile?: string;
  mainOfficeLandline?: string;
  checkInTime?: string;
  checkOutTime?: string;
}

function formatPhp(amount: number): string {
  return `₱${Number(amount || 0).toLocaleString('en-PH', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function humanStatus(status: string): string {
  return status.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}

function humanPayment(paymentStatus?: string): string {
  if (paymentStatus === 'paid') return 'Paid in Full';
  if (paymentStatus === 'deposit_paid') return 'Deposit Paid';
  if (paymentStatus === 'refunded') return 'Refunded';
  return 'Unpaid (Settle at Desk)';
}

export function DormitelReservationSlipModal({
  booking,
  policy,
  onClose,
}: {
  booking: PrintableDormitelBooking;
  policy?: PrintableDormitelPolicy | null;
  onClose: () => void;
}) {
  useEffect(() => {
    const prevMode = document.body.dataset.printMode;
    document.body.dataset.printMode = 'dormitel-slip';
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      if (prevMode) document.body.dataset.printMode = prevMode;
      else delete document.body.dataset.printMode;
    };
  }, [onClose]);

  const propertyName = policy?.propertyName || 'QPSTEMPC Dormitel';
  const address =
    policy?.address ||
    'QPSTA Building, M.L. Tagarao St. cor. Elias St., Barangay 5, Lucena City, Quezon';
  const dormitelMobile = policy?.dormitelMobile || '0998-889-2849';
  const landline = policy?.mainOfficeLandline || '(042) 373-0066 / (042) 719-2759';
  const checkInTime = policy?.checkInTime || '2:00 PM';
  const checkOutTime = policy?.checkOutTime || '12:00 NN';
  const issuedDate = new Date().toLocaleDateString('en-PH', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });

  const content = (
    <div
      data-dormitel-slip-overlay="true"
      role="dialog"
      aria-modal="true"
      aria-label={`Printable reservation slip ${booking.bookingCode}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-[70] bg-[#1E241E]/55 backdrop-blur-[1px] flex items-start justify-center p-4 sm:p-6 overflow-y-auto"
    >
      <div
        data-dormitel-slip-root="true"
        className="w-full max-w-3xl bg-white border border-[#DCDCDC] rounded-2xl shadow-2xl overflow-hidden my-auto qp-modal-enter"
      >
        {/* Screen-Only Action Bar */}
        <div className="no-print px-5 py-3.5 bg-[#F8FAF8] border-b border-[#E2E5E2] flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-[#1E241E]">
              Printable Dormitel Confirmation &amp; Check-In Slip
            </p>
            <p className="text-[11px] text-[#616961]">
              Prints cleanly on A4 / Letter or saves directly to PDF via your browser print dialog.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-4 py-2 rounded-lg bg-[#2E7D32] text-white text-xs font-semibold hover:bg-[#246628] whitespace-nowrap"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>Print / Save PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close printable slip"
              className="inline-flex items-center justify-center min-h-[38px] px-3 py-2 rounded-lg border border-[#DCDCDC] bg-white text-xs font-medium text-[#424242] hover:bg-[#F5F7F5]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Printable Document Body */}
        <div className="p-6 sm:p-8 space-y-6 text-[#1E241E]">
          {/* Cooperative Letterhead */}
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4 pb-5 border-b-2 border-[#2E7D32]">
            <div className="space-y-1">
              <p className="text-[11px] font-semibold text-[#2E7D32]">
                Quezon Public School Teachers &amp; Employees Multi-Purpose Cooperative
              </p>
              <h1 className="font-display text-xl font-bold text-[#1E241E] tracking-tight">
                {propertyName} — Reservation Slip
              </h1>
              <p className="text-xs text-[#424242]">{address}</p>
              <p className="text-xs text-[#616961] font-mono tabular-nums">
                Dormitel Desk: {dormitelMobile} · Main Office: {landline}
              </p>
            </div>
            <div className="sm:text-right shrink-0 border border-[#DCE8D7] bg-[#F4F8F2] rounded-xl px-4 py-2.5">
              <p className="text-[10.5px] font-medium text-[#375A39]">Booking Reference</p>
              <p className="font-mono text-lg font-bold text-[#2E7D32] tabular-nums">
                {booking.bookingCode}
              </p>
              <p className="text-[11px] font-semibold text-[#1E241E] mt-0.5">
                {humanStatus(booking.status)}
              </p>
            </div>
          </div>

          {/* Guest & Stay Details Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div className="space-y-2.5">
              <h2 className="text-xs font-semibold text-[#2E7D32] border-b border-[#ECEEEC] pb-1">
                Guest Information
              </h2>
              <dl className="space-y-1.5 text-xs">
                <div className="flex justify-between gap-3">
                  <dt className="text-[#616961]">Primary Guest</dt>
                  <dd className="font-semibold text-right">{booking.guestName}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[#616961]">Mobile Number</dt>
                  <dd className="font-mono tabular-nums text-right">{booking.mobileNumber}</dd>
                </div>
                {booking.email && (
                  <div className="flex justify-between gap-3">
                    <dt className="text-[#616961]">Email</dt>
                    <dd className="text-right break-all">{booking.email}</dd>
                  </div>
                )}
                <div className="flex justify-between gap-3">
                  <dt className="text-[#616961]">School / Agency</dt>
                  <dd className="text-right">{booking.schoolOrOrganization || 'Not specified'}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[#616961]">Rate Category</dt>
                  <dd className="font-medium text-right">
                    {booking.guestType === 'verified_member'
                      ? 'Verified QPSTEMPC Member'
                      : 'Standard Guest Rate'}
                  </dd>
                </div>
              </dl>
            </div>

            <div className="space-y-2.5">
              <h2 className="text-xs font-semibold text-[#2E7D32] border-b border-[#ECEEEC] pb-1">
                Accommodation &amp; Schedule
              </h2>
              <dl className="space-y-1.5 text-xs">
                <div className="flex justify-between gap-3">
                  <dt className="text-[#616961]">Room Type</dt>
                  <dd className="font-semibold text-right">{booking.roomName}</dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[#616961]">Assigned Room</dt>
                  <dd className="font-mono font-semibold text-right">
                    {booking.assignedRoomNumber || 'To be assigned upon check-in'}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[#616961]">Check-In</dt>
                  <dd className="font-mono tabular-nums text-right">
                    {formatDate(booking.checkInDate)} · {checkInTime}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[#616961]">Check-Out</dt>
                  <dd className="font-mono tabular-nums text-right">
                    {formatDate(booking.checkOutDate)} · {checkOutTime}
                  </dd>
                </div>
                <div className="flex justify-between gap-3">
                  <dt className="text-[#616961]">Occupancy</dt>
                  <dd className="font-mono tabular-nums text-right">
                    {booking.roomsRequested} room{booking.roomsRequested > 1 ? 's' : ''} · {booking.nights} night{booking.nights > 1 ? 's' : ''} · {booking.guestsCount} guest{booking.guestsCount > 1 ? 's' : ''}
                  </dd>
                </div>
              </dl>
            </div>
          </div>

          {/* Billing & Payment Summary */}
          <div className="border border-[#E2E5E2] rounded-xl overflow-hidden">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="bg-[#F8FAF8] border-b border-[#E2E5E2] text-[11px] font-semibold text-[#616961]">
                  <th className="py-2.5 px-4">Description</th>
                  <th className="py-2.5 px-4 text-right">Nightly Rate</th>
                  <th className="py-2.5 px-4 text-right">Nights × Rooms</th>
                  <th className="py-2.5 px-4 text-right">Amount</th>
                </tr>
              </thead>
              <tbody>
                <tr className="border-b border-[#ECEEEC]">
                  <td className="py-3 px-4">
                    <p className="font-semibold text-[#1E241E]">{booking.roomName}</p>
                    {booking.purposeOfStay && (
                      <p className="text-[11px] text-[#616961] mt-0.5">
                        Purpose: {booking.purposeOfStay}
                      </p>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {formatPhp(booking.ratePerNightPhp)}
                  </td>
                  <td className="py-3 px-4 text-right font-mono tabular-nums">
                    {booking.nights} × {booking.roomsRequested}
                  </td>
                  <td className="py-3 px-4 text-right font-mono font-bold tabular-nums">
                    {formatPhp(booking.estimatedTotalPhp)}
                  </td>
                </tr>
              </tbody>
              <tfoot>
                <tr className="bg-[#FCFCFC]">
                  <td colSpan={2} className="py-3 px-4 text-xs text-[#424242]">
                    <span className="font-semibold">Payment Status:</span>{' '}
                    <span>{humanPayment(booking.paymentStatus)}</span>
                    {booking.officialReceiptNumber && (
                      <span className="ml-2 font-mono font-semibold text-[#2E7D32]">
                        · OR #{booking.officialReceiptNumber}
                      </span>
                    )}
                  </td>
                  <td className="py-3 px-4 text-right text-xs font-semibold text-[#616961]">
                    Total Due / Paid
                  </td>
                  <td className="py-3 px-4 text-right font-mono text-base font-bold text-[#2E7D32] tabular-nums">
                    {formatPhp(booking.estimatedTotalPhp)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Guest-Visible Remarks & Special Requests */}
          {(booking.staffRemarks || booking.specialRequests) && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
              {booking.staffRemarks && (
                <div className="rounded-xl bg-[#F4F8F2] border border-[#DCE8D7] p-3.5">
                  <p className="font-semibold text-[#2E7D32]">Dormitel Desk Remarks</p>
                  <p className="text-[#1E241E] mt-1 leading-relaxed">{booking.staffRemarks}</p>
                </div>
              )}
              {booking.specialRequests && (
                <div className="rounded-xl bg-[#FAFAFA] border border-[#E2E5E2] p-3.5">
                  <p className="font-semibold text-[#424242]">Guest Special Requests</p>
                  <p className="text-[#424242] mt-1 leading-relaxed">{booking.specialRequests}</p>
                </div>
              )}
            </div>
          )}

          {/* Check-In Reminders */}
          <div className="text-[11px] text-[#616961] leading-relaxed border-t border-[#ECEEEC] pt-4 space-y-1">
            <p className="font-semibold text-[#424242]">Check-In Reminders &amp; House Guidelines</p>
            <p>
              Please present a valid DepEd / government-issued ID (and QPSTEMPC Member ID for Member Rates) together with this reservation slip at the Dormitel Front Desk. Standard check-in starts at {checkInTime} and check-out is at {checkOutTime}. For late arrivals or schedule changes, please contact {dormitelMobile}.
            </p>
          </div>

          {/* Physical Desk Signature Lines */}
          <div className="grid grid-cols-2 gap-8 pt-6 text-xs">
            <div>
              <div className="border-b border-[#8A948A] h-7" />
              <p className="font-medium text-[#1E241E] mt-1.5">Guest Signature Over Printed Name</p>
              <p className="text-[10.5px] text-[#616961]">Date &amp; Time Checked In</p>
            </div>
            <div>
              <div className="border-b border-[#8A948A] h-7" />
              <p className="font-medium text-[#1E241E] mt-1.5">Dormitel Desk Officer / Cashier</p>
              <p className="text-[10.5px] text-[#616961] font-mono tabular-nums">
                Slip Printed: {issuedDate}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );

  return createPortal(content, document.body);
}
