import React, { useEffect, useMemo, useState } from 'react';
import { CalendarPlus, CheckCircle2, Lock, X } from 'lucide-react';
import { ErrorBanner, inputClass, labelClass } from '../ui/Primitives.tsx';
import { ApiError, apiPost } from '../../lib/api.ts';

export interface WalkInRoomOption {
  id: number;
  name: string;
  maxGuests: number;
  totalUnits: number;
  memberRatePhp: number;
  guestRatePhp: number;
  isActive: boolean;
}

export interface CreatedWalkInBooking {
  id: number;
  bookingCode: string;
  roomId: number;
  roomName: string;
  roomCategory: string;
  memberId: number | null;
  guestType: 'verified_member' | 'member_portal' | 'public_guest';
  guestName: string;
  mobileNumber: string;
  email: string;
  schoolOrOrganization: string;
  checkInDate: string;
  checkOutDate: string;
  nights: number;
  roomsRequested: number;
  guestsCount: number;
  ratePerNightPhp: number;
  estimatedTotalPhp: number;
  purposeOfStay: string;
  specialRequests: string;
  status: 'pending' | 'confirmed' | 'checked_in' | 'checked_out' | 'cancelled' | 'declined';
  paymentStatus: 'unpaid' | 'deposit_paid' | 'paid' | 'refunded';
  officialReceiptNumber: string;
  assignedRoomNumber: string;
  staffRemarks: string;
  internalNotes: string;
  assignedUserId: number | null;
  assignedStaffName: string | null;
  createdAt: string;
  updatedAt: string;
}

const STAY_PURPOSES = [
  'Walk-In / Front Desk Stay',
  'DepEd Seminar / Training',
  'Cooperative Business / Loan Transaction',
  'Official School / Division Activity',
  'Board / General Assembly Attendance',
  'Family / Personal Stay',
];

function addDaysIso(baseIso: string, offsetDays: number): string {
  const dt = new Date(`${baseIso}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + offsetDays);
  return dt.toISOString().slice(0, 10);
}

function todayLocalIso(): string {
  const dt = new Date();
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function diffNights(checkIn: string, checkOut: string): number {
  const a = new Date(`${checkIn}T00:00:00Z`).getTime();
  const b = new Date(`${checkOut}T00:00:00Z`).getTime();
  if (Number.isNaN(a) || Number.isNaN(b) || b <= a) return 0;
  return Math.round((b - a) / 86_400_000);
}

function formatPhp(amount: number): string {
  return `₱${Number(amount || 0).toLocaleString('en-PH', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

export function WalkInBookingModal({
  rooms,
  initialRoomId,
  initialCheckInDate,
  onClose,
  onCreated,
}: {
  rooms: WalkInRoomOption[];
  initialRoomId?: number | null;
  initialCheckInDate?: string | null;
  onClose: () => void;
  onCreated: (booking: CreatedWalkInBooking) => void;
}) {
  const activeRooms = useMemo(
    () => (rooms.some((r) => r.isActive) ? rooms.filter((r) => r.isActive) : rooms),
    [rooms]
  );

  const defaultCheckIn = initialCheckInDate || todayLocalIso();
  const [roomId, setRoomId] = useState<number>(
    () => initialRoomId || activeRooms[0]?.id || rooms[0]?.id || 0
  );
  const [bookingChannel, setBookingChannel] = useState<'walk_in' | 'phone' | 'email_referral'>('walk_in');
  const [rateTier, setRateTier] = useState<'member' | 'guest'>('member');
  const [checkInDate, setCheckInDate] = useState(defaultCheckIn);
  const [checkOutDate, setCheckOutDate] = useState(() => addDaysIso(defaultCheckIn, 1));
  const [roomsRequested, setRoomsRequested] = useState(1);
  const [guestsCount, setGuestsCount] = useState(1);
  const [guestName, setGuestName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [email, setEmail] = useState('');
  const [schoolOrOrganization, setSchoolOrOrganization] = useState('');
  const [purposeOfStay, setPurposeOfStay] = useState(STAY_PURPOSES[0]);
  const [initialStatus, setInitialStatus] = useState<'pending' | 'confirmed' | 'checked_in'>('confirmed');
  const [paymentStatus, setPaymentStatus] = useState<'unpaid' | 'deposit_paid' | 'paid'>('unpaid');
  const [officialReceiptNumber, setOfficialReceiptNumber] = useState('');
  const [assignedRoomNumber, setAssignedRoomNumber] = useState('');
  const [staffRemarks, setStaffRemarks] = useState('');
  const [internalNotes, setInternalNotes] = useState('');
  const [sendNotification, setSendNotification] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose, submitting]);

  const selectedRoom = useMemo(
    () => rooms.find((r) => r.id === roomId) || activeRooms[0] || null,
    [rooms, activeRooms, roomId]
  );

  const nights = useMemo(() => diffNights(checkInDate, checkOutDate), [checkInDate, checkOutDate]);
  const nightlyRate = selectedRoom
    ? rateTier === 'member'
      ? selectedRoom.memberRatePhp
      : selectedRoom.guestRatePhp
    : 0;
  const totalPhp = nights > 0 ? nightlyRate * nights * roomsRequested : 0;
  const maxGuestsAllowed = selectedRoom ? selectedRoom.maxGuests * roomsRequested : 20;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRoom) {
      setError('Please select a room type.');
      return;
    }
    if (nights <= 0) {
      setError('Check-out date must be after check-in date.');
      return;
    }
    setError('');
    setSubmitting(true);
    try {
      const res = await apiPost<{ booking: CreatedWalkInBooking }>('/api/dormitel/staff/bookings', {
        roomId: selectedRoom.id,
        checkInDate,
        checkOutDate,
        roomsRequested,
        guestsCount,
        rateTier,
        bookingChannel,
        guestName: guestName.trim(),
        mobileNumber: mobileNumber.trim(),
        email: email.trim(),
        schoolOrOrganization: schoolOrOrganization.trim(),
        purposeOfStay,
        initialStatus,
        paymentStatus,
        officialReceiptNumber: officialReceiptNumber.trim(),
        assignedRoomNumber: assignedRoomNumber.trim(),
        staffRemarks: staffRemarks.trim(),
        internalNotes: internalNotes.trim(),
        sendNotification,
      });
      onCreated(res.booking);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to record walk-in reservation.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="New Walk-In or Phone Dormitel Reservation"
      onClick={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
      className="fixed inset-0 z-50 bg-[#1E241E]/45 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto"
    >
      <div className="w-full max-w-2xl bg-link-surface border border-link-border-strong rounded-2xl shadow-2xl overflow-hidden my-auto qp-modal-enter">
        <div className="px-5 py-4 border-b border-link-border-subtle flex items-start justify-between gap-3 bg-link-surface-alt">
          <div>
            <p className="text-xs font-semibold text-link-deep">Front Desk Reservation Entry</p>
            <h2 className="font-display text-base font-bold text-link-text-strong mt-0.5">
              Record Walk-In / Phone Dormitel Booking
            </h2>
            <p className="text-xs text-link-text-muted mt-0.5">
              Inventory availability is checked live before assigning the booking reference code.
            </p>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
            aria-label="Close walk-in booking form"
            className="p-2 rounded-lg text-link-text-muted hover:bg-link-surface-hover"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 space-y-4 max-h-[82vh] overflow-y-auto">
          {error && <ErrorBanner message={error} />}

          {/* Channel & Rate Tier */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="wi-channel" className={labelClass}>
                Booking Source
              </label>
              <select
                id="wi-channel"
                value={bookingChannel}
                onChange={(e) =>
                  setBookingChannel(e.target.value as 'walk_in' | 'phone' | 'email_referral')
                }
                className={inputClass}
              >
                <option value="walk_in">Front Desk Walk-In</option>
                <option value="phone">Phone / Hotline Reservation</option>
                <option value="email_referral">Office / DepEd Referral</option>
              </select>
            </div>

            <div>
              <label className={labelClass}>Rate Tier</label>
              <div className="grid grid-cols-2 gap-1.5 p-1 rounded-lg bg-link-surface-alt border border-link-border">
                <button
                  type="button"
                  onClick={() => setRateTier('member')}
                  className={`py-1.5 px-2.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                    rateTier === 'member'
                      ? 'bg-link-accent-bg text-white'
                      : 'text-link-text hover:bg-link-surface'
                  }`}
                >
                  Member Rate
                </button>
                <button
                  type="button"
                  onClick={() => setRateTier('guest')}
                  className={`py-1.5 px-2.5 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                    rateTier === 'guest'
                      ? 'bg-link-accent-bg text-white'
                      : 'text-link-text hover:bg-link-surface'
                  }`}
                >
                  Guest Rate
                </button>
              </div>
            </div>
          </div>

          {/* Room & Stay Schedule */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
            <div className="sm:col-span-6">
              <label htmlFor="wi-room" className={labelClass}>
                Room Type
              </label>
              <select
                id="wi-room"
                value={roomId}
                onChange={(e) => {
                  const nextId = Number(e.target.value);
                  setRoomId(nextId);
                  const nextRoom = rooms.find((r) => r.id === nextId);
                  if (nextRoom && guestsCount > nextRoom.maxGuests * roomsRequested) {
                    setGuestsCount(nextRoom.maxGuests * roomsRequested);
                  }
                }}
                className={inputClass}
              >
                {rooms.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} ({formatPhp(rateTier === 'member' ? r.memberRatePhp : r.guestRatePhp)}/n · {r.totalUnits} units)
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-3">
              <label htmlFor="wi-checkin" className={labelClass}>
                Check-In
              </label>
              <input
                id="wi-checkin"
                type="date"
                required
                value={checkInDate}
                onChange={(e) => {
                  const nextIn = e.target.value;
                  setCheckInDate(nextIn);
                  if (nextIn && checkOutDate <= nextIn) {
                    setCheckOutDate(addDaysIso(nextIn, 1));
                  }
                }}
                className={inputClass}
              />
            </div>
            <div className="sm:col-span-3">
              <label htmlFor="wi-checkout" className={labelClass}>
                Check-Out
              </label>
              <input
                id="wi-checkout"
                type="date"
                required
                min={checkInDate}
                value={checkOutDate}
                onChange={(e) => setCheckOutDate(e.target.value)}
                className={inputClass}
              />
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div>
              <label htmlFor="wi-rooms" className={labelClass}>
                Rooms
              </label>
              <input
                id="wi-rooms"
                type="number"
                min={1}
                max={selectedRoom?.totalUnits || 20}
                required
                value={roomsRequested}
                onChange={(e) => setRoomsRequested(Math.max(1, Number(e.target.value)))}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label htmlFor="wi-guests" className={labelClass}>
                Guests (Max {maxGuestsAllowed})
              </label>
              <input
                id="wi-guests"
                type="number"
                min={1}
                max={maxGuestsAllowed}
                required
                value={guestsCount}
                onChange={(e) => setGuestsCount(Math.max(1, Number(e.target.value)))}
                className={`${inputClass} font-mono tabular-nums`}
              />
            </div>
            <div>
              <label htmlFor="wi-status" className={labelClass}>
                Initial Status
              </label>
              <select
                id="wi-status"
                value={initialStatus}
                onChange={(e) =>
                  setInitialStatus(e.target.value as 'pending' | 'confirmed' | 'checked_in')
                }
                className={inputClass}
              >
                <option value="confirmed">Confirmed</option>
                <option value="checked_in">Checked In Now</option>
                <option value="pending">Pending</option>
              </select>
            </div>
            <div>
              <label htmlFor="wi-roomno" className={labelClass}>
                Assigned Room #
              </label>
              <input
                id="wi-roomno"
                type="text"
                value={assignedRoomNumber}
                onChange={(e) => setAssignedRoomNumber(e.target.value)}
                placeholder="e.g., Room 202"
                className={`${inputClass} font-mono`}
              />
            </div>
          </div>

          {/* Guest Details */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-link-border-subtle">
            <div>
              <label htmlFor="wi-guest" className={labelClass}>
                Guest Full Name
              </label>
              <input
                id="wi-guest"
                type="text"
                required
                minLength={3}
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                placeholder="e.g., Ma. Elena Villanueva"
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="wi-mobile" className={labelClass}>
                Mobile / Contact Number
              </label>
              <input
                id="wi-mobile"
                type="tel"
                required
                minLength={7}
                value={mobileNumber}
                onChange={(e) => setMobileNumber(e.target.value)}
                placeholder="0917-555-0192"
                className={`${inputClass} font-mono`}
              />
            </div>
            <div>
              <label htmlFor="wi-email" className={labelClass}>
                Email (Optional)
              </label>
              <input
                id="wi-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="guest@deped.gov.ph"
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="wi-org" className={labelClass}>
                School / Office / Affiliation
              </label>
              <input
                id="wi-org"
                type="text"
                value={schoolOrOrganization}
                onChange={(e) => setSchoolOrOrganization(e.target.value)}
                placeholder="DepEd Quezon · Tayabas District"
                className={inputClass}
              />
            </div>
          </div>

          {/* Payment & Purpose */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="wi-purpose" className={labelClass}>
                Purpose of Stay
              </label>
              <select
                id="wi-purpose"
                value={purposeOfStay}
                onChange={(e) => setPurposeOfStay(e.target.value)}
                className={inputClass}
              >
                {STAY_PURPOSES.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="wi-pay-status" className={labelClass}>
                Payment Status
              </label>
              <select
                id="wi-pay-status"
                value={paymentStatus}
                onChange={(e) =>
                  setPaymentStatus(e.target.value as 'unpaid' | 'deposit_paid' | 'paid')
                }
                className={inputClass}
              >
                <option value="unpaid">Unpaid (Settle Later)</option>
                <option value="deposit_paid">Deposit Paid</option>
                <option value="paid">Paid in Full</option>
              </select>
            </div>
            <div>
              <label htmlFor="wi-or" className={labelClass}>
                Official Receipt (OR) #
              </label>
              <input
                id="wi-or"
                type="text"
                value={officialReceiptNumber}
                onChange={(e) => setOfficialReceiptNumber(e.target.value)}
                placeholder="OR-2026-8801"
                className={`${inputClass} font-mono`}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="wi-remarks" className={labelClass}>
                Guest-Visible Remarks (Shown on Slip)
              </label>
              <textarea
                id="wi-remarks"
                rows={2}
                value={staffRemarks}
                onChange={(e) => setStaffRemarks(e.target.value)}
                placeholder="e.g., Verified DepEd ID; key issued at reception."
                className={inputClass}
              />
            </div>
            <div className="rounded-xl bg-link-warning-bg border border-link-warning-border p-3 space-y-1.5">
              <label
                htmlFor="wi-internal"
                className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-link-warning"
              >
                <Lock className="w-3 h-3" />
                <span>Private Internal Notes (Hidden from Slip)</span>
              </label>
              <textarea
                id="wi-internal"
                rows={2}
                value={internalNotes}
                onChange={(e) => setInternalNotes(e.target.value)}
                placeholder="Front desk handoff notes..."
                className="w-full rounded-lg border border-link-warning-border bg-link-surface px-2.5 py-1.5 text-xs text-link-text-strong focus:outline-none"
              />
            </div>
          </div>

          {/* Transparent Live Billing Preview */}
          <div className="rounded-xl bg-[#F4F8F2] border border-[#DCE8D7] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-1">
              <p className="text-xs font-semibold text-link-text-strong">
                {rateTier === 'member' ? 'Verified Member Rate' : 'Standard Guest Rate'} ·{' '}
                <span className="font-mono tabular-nums">
                  {formatPhp(nightlyRate)} × {nights}n × {roomsRequested} rm
                </span>
              </p>
              <label className="inline-flex items-center gap-2 text-xs text-link-deep cursor-pointer">
                <input
                  type="checkbox"
                  checked={sendNotification}
                  onChange={(e) => setSendNotification(e.target.checked)}
                  className="rounded border-link-tint-border text-link-deep focus:ring-link-deep"
                />
                <span>Send confirmation SMS &amp; email to guest</span>
              </label>
            </div>
            <div className="sm:text-right">
              <p className="text-[11px] text-link-deep">Total Charge</p>
              <p className="font-mono text-xl font-bold text-link-deep tabular-nums">
                {formatPhp(totalPhp)}
              </p>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2.5 pt-2 border-t border-link-border-subtle">
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              className="min-h-[40px] px-4 py-2 rounded-lg border border-link-border-strong bg-link-surface text-xs font-medium text-link-text"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || nights <= 0}
              className="min-h-[40px] px-5 py-2 rounded-lg bg-link-accent-bg text-white text-xs font-semibold hover:bg-link-accent-hover disabled:opacity-50 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              {submitting ? (
                <CheckCircle2 className="w-3.5 h-3.5 animate-pulse" />
              ) : (
                <CalendarPlus className="w-3.5 h-3.5" />
              )}
              <span>{submitting ? 'Recording Booking...' : 'Create Front-Desk Booking'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
