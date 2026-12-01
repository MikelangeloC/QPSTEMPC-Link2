import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BedDouble,
  CalendarDays,
  CheckCircle2,
  Clock,
  Copy,
  MapPin,
  Phone,
  Printer,
  Search,
  ShieldCheck,
  X,
} from 'lucide-react';
import dormitelSuiteImg from '../../assets/images/qpstempc_dormitel_suite_1795779889134.jpg';
import { DormitelReservationSlipModal } from '../../components/dormitel/DormitelReservationSlipModal.tsx';
import { MemberShell } from '../../components/portal/MemberShell.tsx';
import { useWebSocketMessaging } from '../../components/pwa/PWAComponents.tsx';
import {
  EmptyState,
  ErrorBanner,
  LoadingRows,
  StatusIndicator,
  formatDate,
  formatDateTime,
  inputClass,
  labelClass,
} from '../../components/ui/Primitives.tsx';
import { useMemberAuth } from '../../context/MemberAuthContext.tsx';
import { ApiError, memberApiGet, memberApiPost } from '../../lib/api.ts';

interface DormitelRoom {
  id: number;
  slug: string;
  name: string;
  roomCategory: 'single' | 'twin' | 'family' | 'dormitory';
  description: string;
  maxGuests: number;
  totalUnits: number;
  availableUnits: number;
  memberRatePhp: number;
  guestRatePhp: number;
  amenities: string[];
  isActive: boolean;
}

interface DormitelPolicy {
  propertyName: string;
  address: string;
  dormitelMobile: string;
  mainOfficeLandline: string;
  checkInTime: string;
  checkOutTime: string;
  maxNightsPerBooking: number;
  rateNote: string;
}

interface DormitelBookingHistoryItem {
  id: number;
  actor_type: string;
  actor_name: string;
  action: string;
  from_status: string;
  to_status: string;
  notes: string;
  created_at: string;
}

interface DormitelBooking {
  id: number;
  bookingCode: string;
  roomId: number;
  roomName: string;
  roomCategory: string;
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
  paymentStatus?: 'unpaid' | 'deposit_paid' | 'paid' | 'refunded';
  officialReceiptNumber?: string;
  assignedRoomNumber: string;
  staffRemarks: string;
  createdAt: string;
  updatedAt: string;
  history?: DormitelBookingHistoryItem[];
}

const STAY_PURPOSES = [
  'DepEd Seminar / Training',
  'Cooperative Business / Loan Transaction',
  'Official School / Division Activity',
  'Board / General Assembly Attendance',
  'Family / Personal Stay',
  'Other',
];

function addDaysIso(offsetDays: number): string {
  const dt = new Date();
  dt.setDate(dt.getDate() + offsetDays);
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

function categoryLabel(cat: string): string {
  if (cat === 'single') return 'Single Occupancy';
  if (cat === 'twin') return 'Twin Sharing';
  if (cat === 'family') return 'Family Suite';
  if (cat === 'dormitory') return 'Group Dormitory';
  return 'Room';
}

function formatPaymentLabel(status?: string, orNumber?: string): { text: string; cls: string } {
  const suffix = orNumber ? ` · OR #${orNumber}` : '';
  if (status === 'paid') return { text: `Paid${suffix}`, cls: 'text-[#2E7D32]' };
  if (status === 'deposit_paid') return { text: `Deposit Paid${suffix}`, cls: 'text-[#1D4ED8]' };
  if (status === 'refunded') return { text: `Refunded${suffix}`, cls: 'text-[#616961]' };
  return { text: 'Pay at Desk (Unpaid)', cls: 'text-[#B45309]' };
}

function parseDormitelTab(routeOrSearch?: string): 'book' | 'track' | 'my-bookings' {
  const queryStr =
    routeOrSearch && routeOrSearch.includes('?')
      ? routeOrSearch.slice(routeOrSearch.indexOf('?'))
      : window.location.search;
  const params = new URLSearchParams(queryStr);
  const t = params.get('tab');
  if (t === 'track') return 'track';
  if (t === 'my-bookings') return 'my-bookings';
  return 'book';
}

export function PortalDormitelPage({
  onNavigate,
  currentRoute,
}: {
  onNavigate: (path: string) => void;
  currentRoute?: string;
}) {
  const { member } = useMemberAuth();
  const isVerifiedMember = member?.accountStatus === 'verified_member';

  const [tab, setTab] = useState<'book' | 'track' | 'my-bookings'>(() =>
    parseDormitelTab(currentRoute)
  );
  const [imgFailed, setImgFailed] = useState(false);
  const [customDormitelImg, setCustomDormitelImg] = useState('');
  const [customDormitelImgFailed, setCustomDormitelImgFailed] = useState(false);

  useEffect(() => {
    memberApiGet<{ siteContent?: { media?: { dormitelImageUrl?: string } } }>('/api/portal/public/overview')
      .then((res) => {
        const url = res.siteContent?.media?.dormitelImageUrl || '';
        if (url) setCustomDormitelImg(url);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!currentRoute) return;
    setTab(parseDormitelTab(currentRoute));
  }, [currentRoute]);

  // Availability search state
  const [checkIn, setCheckIn] = useState(() => addDaysIso(1));
  const [checkOut, setCheckOut] = useState(() => addDaysIso(3));
  const [guestFilter, setGuestFilter] = useState(1);

  const [rooms, setRooms] = useState<DormitelRoom[]>([]);
  const [policy, setPolicy] = useState<DormitelPolicy | null>(null);
  const [loadingRooms, setLoadingRooms] = useState(true);
  const [roomsError, setRoomsError] = useState('');

  // Booking modal state
  const [selectedRoom, setSelectedRoom] = useState<DormitelRoom | null>(null);
  const [roomsRequested, setRoomsRequested] = useState(1);
  const [guestsCount, setGuestsCount] = useState(1);
  const [guestName, setGuestName] = useState('');
  const [mobileNumber, setMobileNumber] = useState('');
  const [email, setEmail] = useState('');
  const [schoolOrOrganization, setSchoolOrOrganization] = useState('');
  const [purposeOfStay, setPurposeOfStay] = useState(STAY_PURPOSES[0]);
  const [specialRequests, setSpecialRequests] = useState('');
  const [privacyConsent, setPrivacyConsent] = useState(false);
  const [submittingBooking, setSubmittingBooking] = useState(false);
  const [bookingError, setBookingError] = useState('');
  const [confirmedBooking, setConfirmedBooking] = useState<DormitelBooking | null>(null);
  const [slipBooking, setSlipBooking] = useState<DormitelBooking | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  // Tracker state
  const [trackCode, setTrackCode] = useState('');
  const [trackVerify, setTrackVerify] = useState('');
  const [tracking, setTracking] = useState(false);
  const [trackError, setTrackError] = useState('');
  const [trackedResult, setTrackedResult] = useState<{
    booking: DormitelBooking;
    history: DormitelBookingHistoryItem[];
  } | null>(null);

  // My bookings state
  const [myBookings, setMyBookings] = useState<DormitelBooking[]>([]);
  const [loadingMyBookings, setLoadingMyBookings] = useState(false);
  const [myBookingsError, setMyBookingsError] = useState('');
  const [cancellingId, setCancellingId] = useState<number | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const [cancelBusy, setCancelBusy] = useState(false);

  const nights = useMemo(() => diffNights(checkIn, checkOut), [checkIn, checkOut]);
  const todayIso = useMemo(() => addDaysIso(0), []);

  const loadRooms = useCallback(async () => {
    setRoomsError('');
    if (nights <= 0) {
      setRoomsError('Check-out date must be after check-in date.');
      setLoadingRooms(false);
      return;
    }
    if (nights > 30) {
      setRoomsError('Online reservations support up to 30 nights per booking. Contact Dormitel Desk for extended stays.');
      setLoadingRooms(false);
      return;
    }
    setLoadingRooms(true);
    try {
      const data = await memberApiGet<{ rooms: DormitelRoom[]; policy: DormitelPolicy }>(
        `/api/dormitel/rooms?checkIn=${encodeURIComponent(checkIn)}&checkOut=${encodeURIComponent(checkOut)}`,
        { fresh: true }
      );
      setRooms(data.rooms);
      setPolicy(data.policy);
    } catch (err) {
      setRoomsError(err instanceof Error ? err.message : 'Unable to check Dormitel room availability.');
    } finally {
      setLoadingRooms(false);
    }
  }, [checkIn, checkOut, nights]);

  const loadMyBookings = useCallback(async () => {
    if (!member) return;
    setLoadingMyBookings(true);
    setMyBookingsError('');
    try {
      const data = await memberApiGet<{ bookings: DormitelBooking[] }>('/api/dormitel/me/bookings', { fresh: true });
      setMyBookings(data.bookings);
    } catch (err) {
      setMyBookingsError(err instanceof Error ? err.message : 'Failed to load your Dormitel bookings.');
    } finally {
      setLoadingMyBookings(false);
    }
  }, [member]);

  useEffect(() => {
    void loadRooms();
  }, [loadRooms]);

  useEffect(() => {
    if (tab === 'my-bookings' && member) {
      void loadMyBookings();
    }
  }, [tab, member, loadMyBookings]);

  useWebSocketMessaging('member', Boolean(member), (evt) => {
    if (evt.type === 'dormitel:updated') {
      void loadRooms();
      void loadMyBookings();
    }
  });

  useEffect(() => {
    if (!selectedRoom) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submittingBooking) {
        setSelectedRoom(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedRoom, submittingBooking]);

  const openBookingModal = (room: DormitelRoom) => {
    setBookingError('');
    setSelectedRoom(room);
    setRoomsRequested(1);
    setGuestsCount(Math.min(Math.max(1, guestFilter), room.maxGuests));
    setGuestName(member?.fullName || '');
    setMobileNumber(member?.mobileNumber || '');
    setEmail(member?.email || '');
    setSchoolOrOrganization(
      [member?.occupationOrAgency, member?.branchOrOffice].filter(Boolean).join(' · ')
    );
    setPurposeOfStay(STAY_PURPOSES[0]);
    setSpecialRequests('');
    setPrivacyConsent(false);
  };

  const handleSubmitBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedRoom) return;
    if (!privacyConsent) {
      setBookingError('Please confirm the Data Privacy consent notice before submitting your reservation.');
      return;
    }
    setBookingError('');
    setSubmittingBooking(true);
    try {
      const res = await memberApiPost<{ booking: DormitelBooking }>('/api/dormitel/bookings', {
        roomId: selectedRoom.id,
        checkInDate: checkIn,
        checkOutDate: checkOut,
        roomsRequested,
        guestsCount,
        guestName,
        mobileNumber,
        email,
        schoolOrOrganization,
        purposeOfStay,
        specialRequests,
        privacyConsent,
      });
      setConfirmedBooking(res.booking);
      setSelectedRoom(null);
      setCopiedCode(false);
      void loadRooms();
      if (member) void loadMyBookings();
    } catch (err) {
      setBookingError(err instanceof ApiError ? err.message : 'Failed to submit Dormitel reservation.');
    } finally {
      setSubmittingBooking(false);
    }
  };

  const handleTrackBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    setTrackError('');
    setTrackedResult(null);
    setTracking(true);
    try {
      const res = await memberApiPost<{
        booking: DormitelBooking;
        history: DormitelBookingHistoryItem[];
      }>('/api/dormitel/bookings/track', {
        bookingCode: trackCode.trim(),
        verification: trackVerify.trim(),
      });
      setTrackedResult(res);
    } catch (err) {
      setTrackError(
        err instanceof ApiError
          ? err.message
          : 'No matching reservation found. Check your code and surname or mobile last 4 digits.'
      );
    } finally {
      setTracking(false);
    }
  };

  const handleCancelMyBooking = async (bookingId: number) => {
    setCancelBusy(true);
    setMyBookingsError('');
    try {
      await memberApiPost(`/api/dormitel/me/bookings/${bookingId}/cancel`, {
        reason: cancelReason.trim() || 'Cancelled by member via portal',
      });
      setCancellingId(null);
      setCancelReason('');
      await Promise.all([loadMyBookings(), loadRooms()]);
    } catch (err) {
      setMyBookingsError(err instanceof ApiError ? err.message : 'Unable to cancel reservation.');
    } finally {
      setCancelBusy(false);
    }
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Clipboard API may be restricted in sandboxed contexts
    }
  };

  const activeRate = (room: DormitelRoom) =>
    isVerifiedMember ? room.memberRatePhp : room.guestRatePhp;

  return (
    <MemberShell currentPath="/portal/dormitel" onNavigate={onNavigate} title="QPSTEMPC Dormitel">
      <div className="space-y-6 pb-8">
        {/* Editorial Hero Banner */}
        <section className="rounded-3xl bg-white border border-[#E2E5E2] overflow-hidden">
          <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
            <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-5">
              <div className="space-y-3">
                <p className="text-xs font-medium text-[#2E7D32]">
                  QPSTEMPC Hospitality · Lucena City Main Complex
                </p>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#1E241E] tracking-tight text-balance leading-tight">
                  Reserve a comfortable room at QPSTEMPC Dormitel.
                </h1>
                <p className="text-sm text-[#424242] leading-relaxed max-w-xl">
                  Clean, air-conditioned cooperative accommodations for visiting DepEd teachers, seminar delegates, and cooperative members—steps away from the QPSTEMPC Main Office in Barangay 5, Lucena City.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-4 border-t border-[#ECEEEC] text-xs">
                <div className="flex items-start gap-2">
                  <MapPin className="w-4 h-4 text-[#2E7D32] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-[#1E241E]">Location</p>
                    <p className="text-[#6B726B] mt-0.5">M.L. Tagarao cor. Elias Sts., Brgy. 5, Lucena</p>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <Clock className="w-4 h-4 text-[#2E7D32] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-[#1E241E]">Check-In / Check-Out</p>
                    <p className="text-[#6B726B] font-mono tabular-nums mt-0.5">
                      {policy?.checkInTime || '2:00 PM'} / {policy?.checkOutTime || '12:00 NN'}
                    </p>
                  </div>
                </div>
                <div className="flex items-start gap-2">
                  <Phone className="w-4 h-4 text-[#2E7D32] shrink-0 mt-0.5" />
                  <div>
                    <p className="font-semibold text-[#1E241E]">Dormitel Desk</p>
                    <p className="text-[#6B726B] font-mono tabular-nums mt-0.5">
                      {policy?.dormitelMobile || '0998-889-2849'}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 relative min-h-[210px] bg-[#244126]">
              {!imgFailed ? (
                <img
                  src={(!customDormitelImgFailed && customDormitelImg) || dormitelSuiteImg}
                  alt="Bright air-conditioned guest room at QPSTEMPC Dormitel in Lucena City"
                  referrerPolicy="no-referrer"
                  onError={() => {
                    if (customDormitelImg && !customDormitelImgFailed) {
                      setCustomDormitelImgFailed(true);
                      return;
                    }
                    setImgFailed(true);
                  }}
                  className="w-full h-full object-cover absolute inset-0"
                />
              ) : (
                <div className="w-full h-full absolute inset-0 bg-gradient-to-br from-[#2E7D32] to-[#1B4D1E] flex items-center justify-center">
                  <BedDouble className="w-12 h-12 text-white/30" />
                </div>
              )}
              <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent" />
              <div className="relative h-full flex flex-col justify-end p-5 sm:p-6 text-white">
                {isVerifiedMember ? (
                  <div className="inline-flex items-center gap-2 text-xs font-medium text-[#D9F5CE]">
                    <ShieldCheck className="w-4 h-4 shrink-0" />
                    <span>Verified Member Rate Applied Automatically</span>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs text-white/90">
                      QPSTEMPC member? Sign in for discounted Member Rates.
                    </span>
                    {!member && (
                      <button
                        type="button"
                        onClick={() => onNavigate('/portal/login')}
                        className="px-3 py-1.5 rounded-lg bg-white text-[#1E241E] text-xs font-semibold hover:bg-[#EEF7EA] whitespace-nowrap"
                      >
                        Member Sign In
                      </button>
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Confirmation Banner after fresh submission */}
        {confirmedBooking && (
          <section className="rounded-2xl bg-[#EEF7EA] border border-[#C5E1B8] p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <CheckCircle2 className="w-6 h-6 text-[#2E7D32] shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-bold text-[#1E241E]">
                    Dormitel Reservation Request Submitted
                  </p>
                  <p className="text-xs text-[#375A39] mt-1 leading-relaxed">
                    Save your booking reference code below. The QPSTEMPC Dormitel Desk will review your dates and assign your room number shortly.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConfirmedBooking(null)}
                aria-label="Dismiss confirmation"
                className="self-end sm:self-start p-1.5 rounded-lg text-[#375A39] hover:bg-white/60"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-white rounded-xl border border-[#DCE8D7] p-4">
              <div>
                <p className="text-[11px] font-medium text-[#6B726B]">Booking Reference Code</p>
                <div className="flex items-center gap-2 mt-1">
                  <span className="font-mono text-base font-bold text-[#2E7D32] tabular-nums">
                    {confirmedBooking.bookingCode}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopyCode(confirmedBooking.bookingCode)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-[#DCDCDC] text-[11px] font-medium text-[#424242] hover:bg-[#F5F5F5] whitespace-nowrap"
                  >
                    <Copy className="w-3 h-3" />
                    <span>{copiedCode ? 'Copied' : 'Copy'}</span>
                  </button>
                </div>
              </div>
              <div>
                <p className="text-[11px] font-medium text-[#6B726B]">Stay Summary</p>
                <p className="text-xs font-semibold text-[#1E241E] mt-1">
                  {confirmedBooking.roomsRequested} × {confirmedBooking.roomName}
                </p>
                <p className="text-xs font-mono text-[#6B726B] tabular-nums mt-0.5">
                  {confirmedBooking.checkInDate} → {confirmedBooking.checkOutDate} ({confirmedBooking.nights}n)
                </p>
              </div>
              <div>
                <p className="text-[11px] font-medium text-[#6B726B]">Estimated Total</p>
                <p className="font-mono text-base font-bold text-[#1E241E] tabular-nums mt-1">
                  {formatPhp(confirmedBooking.estimatedTotalPhp)}
                </p>
                <p className="text-[11px] text-[#6B726B] mt-0.5">
                  {confirmedBooking.guestType === 'verified_member' ? 'Verified Member Rate' : 'Standard Guest Rate'} · Pay upon check-in
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-xs">
              <button
                type="button"
                onClick={() => setSlipBooking(confirmedBooking)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-white border border-[#C5E1B8] text-[#2E7D32] font-semibold hover:bg-[#F4F8F2] whitespace-nowrap"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Reservation Slip</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setTrackCode(confirmedBooking.bookingCode);
                  setTrackVerify(confirmedBooking.mobileNumber.replace(/\D/g, '').slice(-4));
                  setTab('track');
                }}
                className="px-4 py-2 rounded-xl bg-[#2E7D32] text-white font-semibold hover:bg-[#246628] whitespace-nowrap"
              >
                Track This Reservation
              </button>
              {member && (
                <button
                  type="button"
                  onClick={() => setTab('my-bookings')}
                  className="px-4 py-2 rounded-xl bg-white border border-[#C5E1B8] text-[#2E7D32] font-semibold hover:bg-[#F4F8F2] whitespace-nowrap"
                >
                  Open My Bookings
                </button>
              )}
              <span className="text-[#375A39]">
                Need urgent check-in? Call Dormitel Desk at{' '}
                <strong className="font-mono">{policy?.dormitelMobile || '0998-889-2849'}</strong>.
              </span>
            </div>
          </section>
        )}

        {/* Segmented Tabs */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E2E5E2] pb-3">
          <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-white border border-[#E2E5E2]">
            <button
              type="button"
              onClick={() => setTab('book')}
              className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                tab === 'book'
                  ? 'bg-[#2E7D32] text-white'
                  : 'text-[#424242] hover:bg-[#F5F5F5]'
              }`}
            >
              Browse &amp; Book Rooms
            </button>
            <button
              type="button"
              onClick={() => setTab('track')}
              className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap ${
                tab === 'track'
                  ? 'bg-[#2E7D32] text-white'
                  : 'text-[#424242] hover:bg-[#F5F5F5]'
              }`}
            >
              Track Booking
            </button>
            {member && (
              <button
                type="button"
                onClick={() => setTab('my-bookings')}
                className={`min-h-[38px] px-4 py-1.5 rounded-lg text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap inline-flex items-center gap-1.5 ${
                  tab === 'my-bookings'
                    ? 'bg-[#2E7D32] text-white'
                    : 'text-[#424242] hover:bg-[#F5F5F5]'
                }`}
              >
                <span>My Bookings</span>
                {myBookings.length > 0 && (
                  <span className="font-mono text-[11px] tabular-nums opacity-85">
                    ({myBookings.length})
                  </span>
                )}
              </button>
            )}
          </div>

          <p className="text-xs text-[#6B726B]">
            Main Office: <span className="font-mono">{policy?.mainOfficeLandline || '(042) 373-0066 / (042) 719-2759'}</span>
          </p>
        </div>

        {/* TAB 1: BROWSE & BOOK */}
        {tab === 'book' && (
          <div className="space-y-6">
            {/* Live Date & Guest Availability Bar */}
            <section className="rounded-2xl bg-white border border-[#E2E5E2] p-4 sm:p-5">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-4 items-end">
                <div className="lg:col-span-3">
                  <label htmlFor="dorm-checkin" className={labelClass}>
                    Check-In Date
                  </label>
                  <input
                    id="dorm-checkin"
                    type="date"
                    min={todayIso}
                    value={checkIn}
                    onChange={(e) => {
                      const nextIn = e.target.value;
                      setCheckIn(nextIn);
                      if (nextIn && checkOut <= nextIn) {
                        const dt = new Date(`${nextIn}T00:00:00Z`);
                        dt.setUTCDate(dt.getUTCDate() + 1);
                        setCheckOut(dt.toISOString().slice(0, 10));
                      }
                    }}
                    className={inputClass}
                  />
                </div>
                <div className="lg:col-span-3">
                  <label htmlFor="dorm-checkout" className={labelClass}>
                    Check-Out Date
                  </label>
                  <input
                    id="dorm-checkout"
                    type="date"
                    min={checkIn || todayIso}
                    value={checkOut}
                    onChange={(e) => setCheckOut(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <div className="lg:col-span-2">
                  <label htmlFor="dorm-guests" className={labelClass}>
                    Guests
                  </label>
                  <select
                    id="dorm-guests"
                    value={guestFilter}
                    onChange={(e) => setGuestFilter(Number(e.target.value))}
                    className={inputClass}
                  >
                    {[1, 2, 3, 4, 6, 8].map((n) => (
                      <option key={n} value={n}>
                        {n} {n === 1 ? 'Guest' : 'Guests'}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="lg:col-span-4 flex items-center justify-between gap-3 bg-[#F8FAF8] border border-[#E2E5E2] rounded-xl px-4 py-2.5 min-h-[42px]">
                  <div className="min-w-0">
                    <p className="text-[11px] text-[#6B726B]">Stay Duration</p>
                    <p className="text-sm font-semibold text-[#1E241E] font-mono tabular-nums">
                      {nights > 0 ? `${nights} night${nights > 1 ? 's' : ''}` : 'Select valid dates'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void loadRooms()}
                    className="px-3.5 py-2 rounded-lg bg-[#2E7D32] text-white text-xs font-semibold hover:bg-[#246628] whitespace-nowrap shrink-0"
                  >
                    Check Availability
                  </button>
                </div>
              </div>
              {policy?.rateNote && (
                <p className="text-[11px] text-[#6B726B] mt-3 pt-3 border-t border-[#ECEEEC]">
                  {policy.rateNote}
                </p>
              )}
            </section>

            {roomsError && <ErrorBanner message={roomsError} />}

            {/* Room Catalog Grid */}
            {loadingRooms ? (
              <div className="rounded-2xl bg-white border border-[#E2E5E2] p-6">
                <LoadingRows rows={4} />
              </div>
            ) : rooms.length === 0 ? (
              <EmptyState
                title="No Dormitel rooms listed"
                description="All room categories are currently offline for maintenance. Please call the Dormitel Desk for walk-in availability."
              />
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                {rooms.map((room) => {
                  const soldOut = room.availableUnits <= 0;
                  const fitsGuests = room.maxGuests >= guestFilter;
                  const unitRate = activeRate(room);
                  const stayEstimate = nights > 0 ? unitRate * nights : unitRate;

                  return (
                    <article
                      key={room.id}
                      className={`rounded-2xl bg-white border p-5 sm:p-6 flex flex-col justify-between gap-5 transition-colors ${
                        soldOut ? 'border-[#E2E5E2] opacity-80' : 'border-[#E2E5E2] hover:border-[#C5E1B8]'
                      }`}
                    >
                      <div className="space-y-3">
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <p className="text-xs font-medium text-[#2E7D32]">
                              {categoryLabel(room.roomCategory)} · Up to {room.maxGuests} guest{room.maxGuests > 1 ? 's' : ''}
                            </p>
                            <h2 className="font-display text-lg font-bold text-[#1E241E] mt-0.5">
                              {room.name}
                            </h2>
                          </div>
                          <span
                            className={`text-xs font-mono tabular-nums font-semibold whitespace-nowrap ${
                              soldOut ? 'text-[#B91C1C]' : 'text-[#2E7D32]'
                            }`}
                          >
                            {soldOut
                              ? 'Fully Booked'
                              : `${room.availableUnits} of ${room.totalUnits} open`}
                          </span>
                        </div>

                        <p className="text-sm text-[#424242] leading-relaxed">
                          {room.description}
                        </p>

                        {room.amenities.length > 0 && (
                          <p className="text-xs text-[#6B726B] leading-relaxed">
                            {room.amenities.join(' · ')}
                          </p>
                        )}

                        {!fitsGuests && !soldOut && (
                          <p className="text-xs text-[#92400E] bg-[#FFFBEB] border border-[#FDE68A] rounded-lg px-3 py-2">
                            Fits up to {room.maxGuests} guests per room — you can request multiple rooms in the booking form.
                          </p>
                        )}
                      </div>

                      <div className="pt-4 border-t border-[#ECEEEC] flex flex-col sm:flex-row sm:items-end justify-between gap-4">
                        <div className="flex items-baseline gap-5">
                          <div>
                            <p className="text-[11px] font-medium text-[#2E7D32]">Member Rate</p>
                            <p className="font-mono text-lg font-bold text-[#1E241E] tabular-nums">
                              {formatPhp(room.memberRatePhp)}
                              <span className="text-xs font-sans font-normal text-[#6B726B]">/night</span>
                            </p>
                          </div>
                          <div className="pl-4 border-l border-[#ECEEEC]">
                            <p className="text-[11px] font-medium text-[#6B726B]">Guest Rate</p>
                            <p className="font-mono text-base font-semibold text-[#424242] tabular-nums">
                              {formatPhp(room.guestRatePhp)}
                              <span className="text-xs font-sans font-normal text-[#6B726B]">/night</span>
                            </p>
                          </div>
                        </div>

                        <div className="flex flex-col sm:items-end gap-1">
                          {nights > 0 && (
                            <span className="text-[11px] font-mono text-[#6B726B] tabular-nums">
                              Est. {formatPhp(stayEstimate)} for {nights}n
                            </span>
                          )}
                          <button
                            type="button"
                            disabled={soldOut || nights <= 0}
                            onClick={() => openBookingModal(room)}
                            className="min-h-[42px] px-4 py-2 rounded-xl bg-[#2E7D32] text-white text-xs sm:text-sm font-semibold hover:bg-[#246628] disabled:opacity-45 disabled:cursor-not-allowed transition-colors whitespace-nowrap"
                          >
                            {soldOut ? 'Unavailable' : 'Reserve Room'}
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: TRACK RESERVATION */}
        {tab === 'track' && (
          <div className="max-w-2xl space-y-5">
            <section className="rounded-2xl bg-white border border-[#E2E5E2] p-5 sm:p-6 space-y-4">
              <div>
                <h2 className="font-display text-lg font-bold text-[#1E241E]">
                  Check Dormitel Reservation Status
                </h2>
                <p className="text-xs text-[#6B726B] mt-1">
                  Enter your booking reference code together with either your surname or the last 4 digits of the mobile number used when booking.
                </p>
              </div>

              <form onSubmit={handleTrackBooking} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label htmlFor="track-code" className={labelClass}>
                      Booking Reference Code
                    </label>
                    <input
                      id="track-code"
                      type="text"
                      required
                      value={trackCode}
                      onChange={(e) => setTrackCode(e.target.value)}
                      placeholder="DRM-2026-0001"
                      className={`${inputClass} font-mono uppercase`}
                    />
                  </div>
                  <div>
                    <label htmlFor="track-verify" className={labelClass}>
                      Surname or Mobile Last 4 Digits
                    </label>
                    <input
                      id="track-verify"
                      type="text"
                      required
                      value={trackVerify}
                      onChange={(e) => setTrackVerify(e.target.value)}
                      placeholder="e.g., Santos or 2849"
                      className={inputClass}
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={tracking}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl bg-[#2E7D32] text-white text-sm font-semibold hover:bg-[#246628] disabled:opacity-50 inline-flex items-center gap-2 whitespace-nowrap"
                >
                  <Search className="w-4 h-4" />
                  <span>{tracking ? 'Checking...' : 'Check Status'}</span>
                </button>
              </form>

              {trackError && <ErrorBanner message={trackError} />}
            </section>

            {trackedResult && (
              <section className="rounded-2xl bg-white border border-[#E2E5E2] p-5 sm:p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#ECEEEC]">
                  <div>
                    <p className="font-mono text-xs text-[#2E7D32] font-semibold">
                      {trackedResult.booking.bookingCode}
                    </p>
                    <h3 className="font-display text-lg font-bold text-[#1E241E] mt-0.5">
                      {trackedResult.booking.roomsRequested} × {trackedResult.booking.roomName}
                    </h3>
                    <p className="text-xs text-[#6B726B] mt-0.5">
                      Guest: {trackedResult.booking.guestName}
                      {trackedResult.booking.schoolOrOrganization
                        ? ` · ${trackedResult.booking.schoolOrOrganization}`
                        : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2.5">
                    <StatusIndicator status={trackedResult.booking.status} />
                    <button
                      type="button"
                      onClick={() => setSlipBooking(trackedResult.booking)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCDCDC] bg-white text-xs font-medium text-[#1E241E] hover:border-[#2E7D32] hover:text-[#2E7D32] whitespace-nowrap"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Print Slip</span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-4 text-xs">
                  <div>
                    <p className="text-[#6B726B]">Check-In</p>
                    <p className="font-mono font-semibold text-[#1E241E] mt-0.5">
                      {formatDate(trackedResult.booking.checkInDate)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#6B726B]">Check-Out</p>
                    <p className="font-mono font-semibold text-[#1E241E] mt-0.5">
                      {formatDate(trackedResult.booking.checkOutDate)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#6B726B]">Assigned Room</p>
                    <p className="font-mono font-semibold text-[#1E241E] mt-0.5">
                      {trackedResult.booking.assignedRoomNumber || 'Pending assignment'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#6B726B]">Estimated Total</p>
                    <p className="font-mono font-semibold text-[#1E241E] mt-0.5 tabular-nums">
                      {formatPhp(trackedResult.booking.estimatedTotalPhp)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[#6B726B]">Payment</p>
                    {(() => {
                      const pmt = formatPaymentLabel(
                        trackedResult.booking.paymentStatus,
                        trackedResult.booking.officialReceiptNumber
                      );
                      return (
                        <p className={`font-semibold mt-0.5 ${pmt.cls}`}>
                          {pmt.text}
                        </p>
                      );
                    })()}
                  </div>
                </div>

                {trackedResult.booking.staffRemarks && (
                  <div className="rounded-xl bg-[#F4F8F2] border border-[#DCE8D7] p-3.5 text-xs">
                    <p className="font-semibold text-[#2E7D32]">Dormitel Desk Remarks</p>
                    <p className="text-[#1E241E] mt-1 leading-relaxed">
                      {trackedResult.booking.staffRemarks}
                    </p>
                  </div>
                )}

                {trackedResult.history.length > 0 && (
                  <div className="space-y-2.5 pt-2 border-t border-[#ECEEEC]">
                    <p className="text-xs font-semibold text-[#1E241E]">Reservation Timeline</p>
                    <ol className="space-y-2">
                      {trackedResult.history.map((h) => (
                        <li
                          key={h.id}
                          className="text-xs flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 py-1.5 border-b border-[#F2F4F2] last:border-b-0"
                        >
                          <div className="text-[#1E241E]">
                            <span className="font-medium">{h.notes}</span>
                            <span className="text-[#6B726B]"> · {h.actor_name}</span>
                          </div>
                          <span className="font-mono text-[11px] text-[#6B726B] shrink-0 tabular-nums">
                            {formatDateTime(h.created_at)}
                          </span>
                        </li>
                      ))}
                    </ol>
                  </div>
                )}
              </section>
            )}
          </div>
        )}

        {/* TAB 3: MY BOOKINGS (AUTHENTICATED MEMBER) */}
        {tab === 'my-bookings' && member && (
          <div className="space-y-4">
            {myBookingsError && <ErrorBanner message={myBookingsError} />}
            {loadingMyBookings ? (
              <div className="rounded-2xl bg-white border border-[#E2E5E2] p-6">
                <LoadingRows rows={3} />
              </div>
            ) : myBookings.length === 0 ? (
              <EmptyState
                title="No Dormitel reservations yet"
                description="Your upcoming and past QPSTEMPC Dormitel stays will appear here once you submit a booking request."
                action={
                  <button
                    type="button"
                    onClick={() => setTab('book')}
                    className="px-4 py-2 rounded-xl bg-[#2E7D32] text-white text-xs font-semibold hover:bg-[#246628]"
                  >
                    Browse Dormitel Rooms
                  </button>
                }
              />
            ) : (
              <div className="space-y-4">
                {myBookings.map((b) => {
                  const canCancel = ['pending', 'confirmed'].includes(b.status);
                  const isCancelling = cancellingId === b.id;

                  return (
                    <article
                      key={b.id}
                      className="rounded-2xl bg-white border border-[#E2E5E2] p-5 space-y-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex flex-wrap items-center gap-2 text-xs">
                            <span className="font-mono font-bold text-[#2E7D32]">{b.bookingCode}</span>
                            <span className="text-[#C8CEC8]">·</span>
                            <span className="text-[#6B726B]">
                              {b.guestType === 'verified_member' ? 'Member Rate' : 'Guest Rate'}
                            </span>
                            {b.assignedRoomNumber && (
                              <>
                                <span className="text-[#C8CEC8]">·</span>
                                <span className="font-mono font-semibold text-[#1E241E]">
                                  {b.assignedRoomNumber}
                                </span>
                              </>
                            )}
                          </div>
                          <h3 className="font-display text-base font-bold text-[#1E241E] mt-1">
                            {b.roomsRequested} × {b.roomName}
                          </h3>
                          <p className="text-xs text-[#6B726B] font-mono tabular-nums mt-0.5">
                            {formatDate(b.checkInDate)} → {formatDate(b.checkOutDate)} · {b.nights} night{b.nights > 1 ? 's' : ''} · {b.guestsCount} guest{b.guestsCount > 1 ? 's' : ''}
                          </p>
                        </div>

                        <div className="flex flex-col items-end gap-1">
                          <StatusIndicator status={b.status} />
                          <span className="font-mono text-sm font-bold text-[#1E241E] tabular-nums">
                            {formatPhp(b.estimatedTotalPhp)}
                          </span>
                          {(() => {
                            const pmt = formatPaymentLabel(b.paymentStatus, b.officialReceiptNumber);
                            return (
                              <span className={`text-[11px] font-medium ${pmt.cls}`}>
                                {pmt.text}
                              </span>
                            );
                          })()}
                        </div>
                      </div>

                      {b.staffRemarks && (
                        <div className="rounded-xl bg-[#F4F8F2] border border-[#DCE8D7] px-3.5 py-2.5 text-xs">
                          <span className="font-semibold text-[#2E7D32]">Dormitel Desk: </span>
                          <span className="text-[#1E241E]">{b.staffRemarks}</span>
                        </div>
                      )}

                      {!isCancelling && (
                        <div className="pt-3 border-t border-[#ECEEEC] flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setSlipBooking(b)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-[#DCDCDC] bg-white text-xs font-medium text-[#1E241E] hover:border-[#2E7D32] hover:text-[#2E7D32] whitespace-nowrap"
                          >
                            <Printer className="w-3.5 h-3.5" />
                            <span>Print Slip</span>
                          </button>
                          {canCancel && (
                            <button
                              type="button"
                              onClick={() => {
                                setCancellingId(b.id);
                                setCancelReason('');
                              }}
                              className="px-3.5 py-1.5 rounded-lg border border-[#FECACA] text-xs font-medium text-[#B91C1C] hover:bg-[#FEF2F2] whitespace-nowrap"
                            >
                              Cancel Reservation
                            </button>
                          )}
                        </div>
                      )}

                      {isCancelling && (
                        <div className="pt-3 border-t border-[#ECEEEC] space-y-3 bg-[#FEF2F2]/50 rounded-xl p-3.5">
                          <p className="text-xs font-semibold text-[#991B1B]">
                            Confirm cancellation for {b.bookingCode}? This immediately releases your reserved room units.
                          </p>
                          <input
                            type="text"
                            value={cancelReason}
                            onChange={(e) => setCancelReason(e.target.value)}
                            placeholder="Optional reason (e.g., seminar rescheduled)"
                            className={inputClass}
                          />
                          <div className="flex items-center justify-end gap-2">
                            <button
                              type="button"
                              disabled={cancelBusy}
                              onClick={() => setCancellingId(null)}
                              className="px-3 py-1.5 rounded-lg border border-[#DCDCDC] bg-white text-xs font-medium text-[#424242]"
                            >
                              Keep Booking
                            </button>
                            <button
                              type="button"
                              disabled={cancelBusy}
                              onClick={() => void handleCancelMyBooking(b.id)}
                              className="px-3.5 py-1.5 rounded-lg bg-[#B91C1C] text-white text-xs font-semibold hover:bg-[#991B1B] disabled:opacity-50"
                            >
                              {cancelBusy ? 'Cancelling...' : 'Yes, Cancel Booking'}
                            </button>
                          </div>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* RESERVATION MODAL */}
      {selectedRoom && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Reserve ${selectedRoom.name}`}
          onClick={(e) => {
            if (e.target === e.currentTarget && !submittingBooking) setSelectedRoom(null);
          }}
          className="fixed inset-0 z-50 bg-[#1E241E]/50 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="w-full max-w-xl bg-white border border-[#DCDCDC] rounded-2xl shadow-2xl overflow-hidden my-auto">
            <div className="px-5 py-4 border-b border-[#ECEEEC] flex items-start justify-between gap-3 bg-[#FCFCFC]">
              <div>
                <p className="text-xs font-medium text-[#2E7D32]">QPSTEMPC Dormitel Reservation</p>
                <h2 className="font-display text-lg font-bold text-[#1E241E]">
                  {selectedRoom.name}
                </h2>
                <p className="text-xs font-mono text-[#6B726B] tabular-nums mt-0.5">
                  {checkIn} → {checkOut} · {nights} night{nights > 1 ? 's' : ''}
                </p>
              </div>
              <button
                type="button"
                disabled={submittingBooking}
                onClick={() => setSelectedRoom(null)}
                aria-label="Close reservation dialog"
                className="p-2 rounded-lg text-[#6B726B] hover:bg-[#F3F5F3]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitBooking} className="p-5 space-y-4 max-h-[80vh] overflow-y-auto">
              {bookingError && <ErrorBanner message={bookingError} />}

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label htmlFor="bk-rooms" className={labelClass}>
                    Rooms Needed
                  </label>
                  <select
                    id="bk-rooms"
                    value={roomsRequested}
                    onChange={(e) => {
                      const nextRooms = Number(e.target.value);
                      setRoomsRequested(nextRooms);
                      const maxG = selectedRoom.maxGuests * nextRooms;
                      if (guestsCount > maxG) setGuestsCount(maxG);
                    }}
                    className={inputClass}
                  >
                    {Array.from(
                      { length: Math.min(5, Math.max(1, selectedRoom.availableUnits)) },
                      (_, i) => i + 1
                    ).map((n) => (
                      <option key={n} value={n}>
                        {n} {n === 1 ? 'Room' : 'Rooms'}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="bk-guests" className={labelClass}>
                    Total Guests (Max {selectedRoom.maxGuests * roomsRequested})
                  </label>
                  <input
                    id="bk-guests"
                    type="number"
                    min={1}
                    max={selectedRoom.maxGuests * roomsRequested}
                    required
                    value={guestsCount}
                    onChange={(e) => setGuestsCount(Number(e.target.value))}
                    className={`${inputClass} font-mono tabular-nums`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="bk-name" className={labelClass}>
                    Primary Guest Full Name
                  </label>
                  <input
                    id="bk-name"
                    type="text"
                    required
                    minLength={3}
                    value={guestName}
                    onChange={(e) => setGuestName(e.target.value)}
                    placeholder="Juan Dela Cruz"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="bk-mobile" className={labelClass}>
                    Mobile Number
                  </label>
                  <input
                    id="bk-mobile"
                    type="tel"
                    required
                    minLength={10}
                    value={mobileNumber}
                    onChange={(e) => setMobileNumber(e.target.value)}
                    placeholder="0917-123-4567"
                    className={`${inputClass} font-mono`}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="bk-email" className={labelClass}>
                    Email Address (Optional)
                  </label>
                  <input
                    id="bk-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="teacher@deped.gov.ph"
                    className={inputClass}
                  />
                </div>
                <div>
                  <label htmlFor="bk-school" className={labelClass}>
                    School / Division / Agency
                  </label>
                  <input
                    id="bk-school"
                    type="text"
                    value={schoolOrOrganization}
                    onChange={(e) => setSchoolOrOrganization(e.target.value)}
                    placeholder="DepEd Quezon · Lucena District"
                    className={inputClass}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="bk-purpose" className={labelClass}>
                  Purpose of Stay
                </label>
                <select
                  id="bk-purpose"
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
                <label htmlFor="bk-requests" className={labelClass}>
                  Arrival Time / Special Requests (Optional)
                </label>
                <textarea
                  id="bk-requests"
                  rows={2}
                  value={specialRequests}
                  onChange={(e) => setSpecialRequests(e.target.value)}
                  placeholder="e.g., Estimated arrival 5:00 PM, ground-floor room if available"
                  className={inputClass}
                />
              </div>

              {/* Transparent Cost Estimate */}
              <div className="rounded-xl bg-[#F4F8F2] border border-[#DCE8D7] p-4 flex items-center justify-between gap-4">
                <div className="text-xs space-y-0.5">
                  <p className="font-semibold text-[#1E241E]">
                    {isVerifiedMember ? 'Verified Member Rate Applied' : 'Standard Guest Rate'}
                  </p>
                  <p className="text-[#375A39] font-mono tabular-nums">
                    {formatPhp(activeRate(selectedRoom))} × {nights} night{nights > 1 ? 's' : ''} × {roomsRequested} room{roomsRequested > 1 ? 's' : ''}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-[11px] text-[#375A39]">Estimated Total</p>
                  <p className="font-mono text-lg font-bold text-[#2E7D32] tabular-nums">
                    {formatPhp(activeRate(selectedRoom) * nights * roomsRequested)}
                  </p>
                </div>
              </div>

              <label
                htmlFor="bk-privacy-consent"
                className="flex items-start gap-2.5 rounded-xl border border-[#DCE8D7] bg-[#FAFCFA] p-3 text-xs text-[#3A443A] cursor-pointer"
              >
                <input
                  id="bk-privacy-consent"
                  type="checkbox"
                  required
                  checked={privacyConsent}
                  onChange={(e) => setPrivacyConsent(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded border-[#B7C9B4] text-[#2E7D32] focus:ring-[#2E7D32]"
                />
                <span>
                  I consent to the collection and processing of my reservation details by QPSTEMPC solely for
                  Dormitel booking verification and stay coordination in accordance with the Data Privacy Act of 2012
                  (RA 10173).{' '}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.preventDefault();
                      onNavigate('/portal/privacy');
                    }}
                    className="font-semibold text-[#2E7D32] underline hover:text-[#1F5C23]"
                  >
                    Read Privacy Notice
                  </button>
                </span>
              </label>

              <div className="flex items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={submittingBooking}
                  onClick={() => setSelectedRoom(null)}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-[#DCDCDC] bg-white text-xs sm:text-sm font-medium text-[#424242] hover:bg-[#F5F5F5]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingBooking || !privacyConsent}
                  className="min-h-[42px] px-5 py-2 rounded-xl bg-[#2E7D32] text-white text-xs sm:text-sm font-semibold hover:bg-[#246628] disabled:opacity-50 inline-flex items-center gap-2 whitespace-nowrap"
                >
                  <CalendarDays className="w-4 h-4" />
                  <span>{submittingBooking ? 'Submitting...' : 'Confirm Reservation Request'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
      {/* PRINTABLE RESERVATION SLIP MODAL */}
      {slipBooking && (
        <DormitelReservationSlipModal
          booking={slipBooking}
          policy={policy}
          onClose={() => setSlipBooking(null)}
        />
      )}
    </MemberShell>
  );
}
