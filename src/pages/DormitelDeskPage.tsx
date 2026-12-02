import React, { useCallback, useEffect, useState } from 'react';
import {
  BedDouble,
  CalendarPlus,
  CheckCircle2,
  Lock,
  Printer,
  RefreshCw,
  Save,
  Search,
  X,
} from 'lucide-react';
import { DormitelOccupancyCalendar } from '../components/dormitel/DormitelOccupancyCalendar.tsx';
import {
  DormitelReservationSlipModal,
  type PrintableDormitelPolicy,
} from '../components/dormitel/DormitelReservationSlipModal.tsx';
import { WalkInBookingModal } from '../components/dormitel/WalkInBookingModal.tsx';
import { useWebSocketMessaging } from '../components/pwa/PWAComponents.tsx';
import {
  EmptyState,
  ErrorBanner,
  LoadingRows,
  MetricLedger,
  StatusDot,
  UnderlineTabs,
  formatDate,
  formatDateTime,
  inputClass,
  labelClass,
  primaryBtnClass,
  secondaryBtnClass,
} from '../components/ui/Primitives.tsx';
import { ApiError, apiGet, apiPatch } from '../lib/api.ts';

interface StaffDormitelRoom {
  id: number;
  slug: string;
  name: string;
  roomCategory: string;
  description: string;
  maxGuests: number;
  totalUnits: number;
  availableUnits: number;
  occupiedTonight: number;
  memberRatePhp: number;
  guestRatePhp: number;
  amenities: string[];
  isActive: boolean;
}

interface StaffDormitelBooking {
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

interface StaffBookingHistoryItem {
  id: number;
  visibility: 'public' | 'internal';
  actor_type: string;
  actor_name: string;
  action: string;
  from_status: string;
  to_status: string;
  notes: string;
  created_at: string;
}

interface OverviewPayload {
  kpis: {
    pendingCount: number;
    confirmedCount: number;
    checkedInCount: number;
    totalActiveUnits: number;
    projectedRevenuePhp: number;
  };
  rooms: StaffDormitelRoom[];
  bookings: StaffDormitelBooking[];
  policy?: PrintableDormitelPolicy;
}

const STATUS_OPTIONS: Array<{ value: string; label: string }> = [
  { value: 'all', label: 'All Statuses' },
  { value: 'pending', label: 'Pending' },
  { value: 'confirmed', label: 'Confirmed' },
  { value: 'checked_in', label: 'Checked In' },
  { value: 'checked_out', label: 'Checked Out' },
  { value: 'cancelled', label: 'Cancelled' },
  { value: 'declined', label: 'Declined' },
];

function formatPhp(amount: number): string {
  return `₱${Number(amount || 0).toLocaleString('en-PH', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  })}`;
}

function formatPaymentBadge(status?: string, orNumber?: string): { text: string; cls: string } {
  const orText = orNumber ? ` · ${orNumber}` : '';
  if (status === 'paid') return { text: `Paid${orText}`, cls: 'text-link-deep' };
  if (status === 'deposit_paid') return { text: `Deposit${orText}`, cls: 'text-link-text-strong' };
  if (status === 'refunded') return { text: `Refunded${orText}`, cls: 'text-link-text-muted' };
  return { text: 'Unpaid', cls: 'text-link-warning' };
}

function parseSearchQueryFromRoute(route?: string): string {
  const queryStr =
    route && route.includes('?') ? route.slice(route.indexOf('?')) : window.location.search;
  return new URLSearchParams(queryStr).get('q') || '';
}

export function DormitelDeskPage({ currentRoute }: { currentRoute?: string }) {
  const [activeTab, setActiveTab] = useState<'queue' | 'calendar' | 'inventory'>('queue');
  const [statusFilter, setStatusFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState(() => parseSearchQueryFromRoute(currentRoute));
  const [data, setData] = useState<OverviewPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [bannerMessage, setBannerMessage] = useState('');
  const [lastCreatedBooking, setLastCreatedBooking] = useState<StaffDormitelBooking | null>(null);
  const [quickBusyId, setQuickBusyId] = useState<number | null>(null);
  const [calendarRefreshSignal, setCalendarRefreshSignal] = useState(0);

  // Walk-in modal & printable slip state
  const [walkInOpen, setWalkInOpen] = useState(false);
  const [walkInPrefill, setWalkInPrefill] = useState<{
    roomId?: number;
    checkInDate?: string;
  } | null>(null);
  const [slipBooking, setSlipBooking] = useState<StaffDormitelBooking | null>(null);

  // Selected booking detail modal
  const [selectedBooking, setSelectedBooking] = useState<StaffDormitelBooking | null>(null);
  const [selectedHistory, setSelectedHistory] = useState<StaffBookingHistoryItem[]>([]);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [editStatus, setEditStatus] = useState<StaffDormitelBooking['status']>('pending');
  const [editPaymentStatus, setEditPaymentStatus] = useState<StaffDormitelBooking['paymentStatus']>('unpaid');
  const [editOrNumber, setEditOrNumber] = useState('');
  const [editRoomNo, setEditRoomNo] = useState('');
  const [editStaffRemarks, setEditStaffRemarks] = useState('');
  const [editInternalNotes, setEditInternalNotes] = useState('');
  const [savingBooking, setSavingBooking] = useState(false);
  const [detailError, setDetailError] = useState('');

  // Room inventory inline drafts
  const [roomDrafts, setRoomDrafts] = useState<
    Record<
      number,
      {
        name: string;
        description: string;
        maxGuests: number;
        totalUnits: number;
        memberRatePhp: number;
        guestRatePhp: number;
        isActive: boolean;
      }
    >
  >({});
  const [savingRoomId, setSavingRoomId] = useState<number | null>(null);

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const qs = new URLSearchParams();
      if (statusFilter !== 'all') qs.set('status', statusFilter);
      if (searchQuery.trim()) qs.set('q', searchQuery.trim());
      const url = `/api/dormitel/staff/overview${qs.toString() ? `?${qs.toString()}` : ''}`;
      const res = await apiGet<OverviewPayload>(url, { fresh: true });
      setData(res);
      setRoomDrafts((prev) => {
        const next = { ...prev };
        for (const r of res.rooms) {
          next[r.id] = {
            name: r.name,
            description: r.description,
            maxGuests: r.maxGuests,
            totalUnits: r.totalUnits,
            memberRatePhp: r.memberRatePhp,
            guestRatePhp: r.guestRatePhp,
            isActive: r.isActive,
          };
        }
        return next;
      });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load Dormitel Desk overview.');
    } finally {
      setLoading(false);
    }
  }, [statusFilter, searchQuery]);

  useEffect(() => {
    const q = parseSearchQueryFromRoute(currentRoute);
    if (q) {
      setActiveTab('queue');
      setStatusFilter('all');
      setSearchQuery(q);
    }
  }, [currentRoute]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadOverview();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [loadOverview]);

  useWebSocketMessaging('staff', true, (evt) => {
    if (evt.type === 'dormitel:updated') {
      void loadOverview();
      setCalendarRefreshSignal((n) => n + 1);
    }
  });

  useEffect(() => {
    if (!selectedBooking) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !savingBooking) {
        setSelectedBooking(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedBooking, savingBooking]);

  const handleQuickStatus = async (
    booking: StaffDormitelBooking,
    nextStatus: 'confirmed' | 'checked_in' | 'checked_out'
  ) => {
    setQuickBusyId(booking.id);
    setError('');
    setBannerMessage('');
    try {
      await apiPatch(`/api/dormitel/staff/bookings/${booking.id}`, { status: nextStatus });
      const label =
        nextStatus === 'confirmed'
          ? 'confirmed'
          : nextStatus === 'checked_in'
            ? 'checked in'
            : 'checked out';
      setBannerMessage(`Reservation ${booking.bookingCode} marked as ${label}.`);
      setLastCreatedBooking(null);
      await loadOverview();
      setCalendarRefreshSignal((n) => n + 1);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to update reservation status.');
    } finally {
      setQuickBusyId(null);
    }
  };

  const openBookingDetail = async (booking: StaffDormitelBooking) => {
    setSelectedBooking(booking);
    setEditStatus(booking.status);
    setEditPaymentStatus(booking.paymentStatus || 'unpaid');
    setEditOrNumber(booking.officialReceiptNumber || '');
    setEditRoomNo(booking.assignedRoomNumber || '');
    setEditStaffRemarks(booking.staffRemarks || '');
    setEditInternalNotes(booking.internalNotes || '');
    setDetailError('');
    setLoadingDetail(true);
    try {
      const detail = await apiGet<{
        booking: StaffDormitelBooking;
        history: StaffBookingHistoryItem[];
      }>(`/api/dormitel/staff/bookings/${booking.id}`, { fresh: true });
      setSelectedBooking(detail.booking);
      setSelectedHistory(detail.history);
      setEditStatus(detail.booking.status);
      setEditPaymentStatus(detail.booking.paymentStatus || 'unpaid');
      setEditOrNumber(detail.booking.officialReceiptNumber || '');
      setEditRoomNo(detail.booking.assignedRoomNumber || '');
      setEditStaffRemarks(detail.booking.staffRemarks || '');
      setEditInternalNotes(detail.booking.internalNotes || '');
    } catch (err) {
      setDetailError(err instanceof ApiError ? err.message : 'Unable to load full booking history.');
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleSaveBooking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedBooking) return;
    setSavingBooking(true);
    setDetailError('');
    try {
      const res = await apiPatch<{ booking: StaffDormitelBooking }>(
        `/api/dormitel/staff/bookings/${selectedBooking.id}`,
        {
          status: editStatus,
          paymentStatus: editPaymentStatus,
          officialReceiptNumber: editOrNumber.trim(),
          assignedRoomNumber: editRoomNo,
          staffRemarks: editStaffRemarks,
          internalNotes: editInternalNotes,
        }
      );
      setSelectedBooking(res.booking);
      setBannerMessage(
        `Updated reservation ${res.booking.bookingCode} (${res.booking.status.replace(/_/g, ' ')}).`
      );
      setLastCreatedBooking(null);
      await loadOverview();
      setCalendarRefreshSignal((n) => n + 1);
      const detail = await apiGet<{
        booking: StaffDormitelBooking;
        history: StaffBookingHistoryItem[];
      }>(`/api/dormitel/staff/bookings/${selectedBooking.id}`, { fresh: true });
      setSelectedHistory(detail.history);
    } catch (err) {
      setDetailError(err instanceof ApiError ? err.message : 'Unable to save reservation changes.');
    } finally {
      setSavingBooking(false);
    }
  };

  const handleSaveRoom = async (roomId: number) => {
    const draft = roomDrafts[roomId];
    if (!draft) return;
    setSavingRoomId(roomId);
    setError('');
    setBannerMessage('');
    try {
      await apiPatch(`/api/dormitel/staff/rooms/${roomId}`, draft);
      setBannerMessage(`Saved room inventory and rates for ${draft.name}.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Failed to update room inventory.');
    } finally {
      setSavingRoomId(null);
    }
  };

  const toggleStatusFilterFromKpi = (target: string) => {
    setActiveTab('queue');
    setStatusFilter((cur) => (cur === target ? 'all' : target));
  };

  return (
    <div className="space-y-4">
      <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between pb-3 border-b border-link-border">
        <div className="min-w-0">
          <h1 className="link-page-title">Dormitel Operations Desk</h1>
          <p className="link-meta mt-1">
            Front-desk reservation queue, room assignments, check-in/out workflow, occupancy calendar, and official nightly rates.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              void loadOverview();
              setCalendarRefreshSignal((n) => n + 1);
            }}
            className={secondaryBtnClass}
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Refresh Desk</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setWalkInPrefill(null);
              setWalkInOpen(true);
            }}
            className={primaryBtnClass}
          >
            <CalendarPlus className="w-3.5 h-3.5" />
            <span>Walk-In Booking</span>
          </button>
        </div>
      </header>

      {error && <ErrorBanner message={error} onRetry={loadOverview} />}
      {bannerMessage && (
        <div className="rounded-md bg-link-tint border border-link-tint-border px-4 py-2.5 text-[12px] text-link-deep flex flex-wrap items-center justify-between gap-3">
          <span className="inline-flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{bannerMessage}</span>
          </span>
          <div className="flex items-center gap-3">
            {lastCreatedBooking && (
              <button
                type="button"
                onClick={() => setSlipBooking(lastCreatedBooking)}
                className={primaryBtnClass}
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Check-In Slip</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setBannerMessage('');
                setLastCreatedBooking(null);
              }}
              className="text-link-deep hover:underline font-medium whitespace-nowrap"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Interactive 4-Cell Front-Desk Metric Ledger */}
      <MetricLedger
        ariaLabel="Dormitel operational status"
        items={[
          {
            id: 'pending',
            label: 'Pending Requests',
            value: data?.kpis.pendingCount ?? 0,
            tone: (data?.kpis.pendingCount ?? 0) > 0 ? 'warning' : 'default',
            hint: 'Awaiting confirmation',
            active: activeTab === 'queue' && statusFilter === 'pending',
            onClick: () => toggleStatusFilterFromKpi('pending'),
          },
          {
            id: 'confirmed',
            label: 'Confirmed Upcoming',
            value: data?.kpis.confirmedCount ?? 0,
            tone: 'accent',
            hint: 'Scheduled arrivals',
            active: activeTab === 'queue' && statusFilter === 'confirmed',
            onClick: () => toggleStatusFilterFromKpi('confirmed'),
          },
          {
            id: 'checked_in',
            label: 'Checked-In Now',
            value: data?.kpis.checkedInCount ?? 0,
            hint: 'Occupied stays',
            active: activeTab === 'queue' && statusFilter === 'checked_in',
            onClick: () => toggleStatusFilterFromKpi('checked_in'),
          },
          {
            id: 'units',
            label: 'Active Room Units',
            value: data?.kpis.totalActiveUnits ?? 0,
            hint: `Est. ${formatPhp(data?.kpis.projectedRevenuePhp ?? 0)}`,
            onClick: () => setActiveTab('inventory'),
            active: activeTab === 'inventory',
          },
        ]}
      />

      {/* Unified Hairline Desk Workspace */}
      <section className="bg-link-surface border border-link-border rounded-md overflow-hidden">
        <div className="px-4 pt-1 bg-link-surface">
          <UnderlineTabs
            ariaLabel="Dormitel desk views"
            activeTab={activeTab}
            onChange={setActiveTab}
            tabs={[
              { id: 'queue', label: 'Reservations Queue', count: data?.bookings.length ?? 0 },
              { id: 'calendar', label: 'Occupancy Calendar' },
              { id: 'inventory', label: 'Room Inventory & Rates', count: data?.rooms.length ?? 0 },
            ]}
          />
        </div>

        {/* TAB 1: RESERVATIONS QUEUE */}
        {activeTab === 'queue' && (
          <div>
            <div className="px-4 py-2.5 border-b border-link-border bg-link-surface-alt flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
                <div className="relative flex-1 min-w-[200px] max-w-sm">
                  <Search className="w-3.5 h-3.5 text-link-text-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search code, guest, school..."
                    aria-label="Search Dormitel reservations"
                    className={`${inputClass} pl-8 py-1.5`}
                  />
                </div>
                <div className="w-full sm:w-44 shrink-0">
                  <select
                    value={statusFilter}
                    onChange={(e) => setStatusFilter(e.target.value)}
                    aria-label="Filter reservation status"
                    className={`${inputClass} py-1.5`}
                  >
                    {STATUS_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <span className="font-mono text-[12px] text-link-text-muted tabular-nums">
                {data?.bookings.length ?? 0} reservation{(data?.bookings.length ?? 0) === 1 ? '' : 's'}
              </span>
            </div>

            {loading ? (
              <div className="p-5">
                <LoadingRows rows={5} />
              </div>
            ) : !data || data.bookings.length === 0 ? (
              <div className="p-6">
                <EmptyState
                  title="No matching Dormitel reservations"
                  description="Reservations submitted from the public portal or Member Portal will appear in this queue automatically."
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                <thead>
                    <tr className="border-b border-link-border bg-link-canvas text-[12px] font-medium text-link-text-muted">
                      <th className="py-2 pl-3 lg:pl-4 pr-2.5 font-medium">Reference</th>
                      <th className="py-2 px-2.5 font-medium">Guest &amp; Affiliation</th>
                      <th className="py-2 px-2.5 font-medium">Room &amp; Stay</th>
                      <th className="py-2 px-2.5 font-medium hidden xl:table-cell">Assigned</th>
                      <th className="py-2 px-2.5 font-medium text-right">Estimate &amp; OR</th>
                      <th className="py-2 px-2.5 font-medium">Status</th>
                      <th className="py-2 pl-2 pr-3 lg:pr-4 font-medium text-right">Front-Desk Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-link-border-subtle text-[13px]">
                    {data.bookings.map((b) => {
                      const pmt = formatPaymentBadge(b.paymentStatus, b.officialReceiptNumber);
                      return (
                        <tr key={b.id} className="hover:bg-link-surface-hover transition-colors">
                          <td className="py-2.5 pl-3 lg:pl-4 pr-2.5 align-top whitespace-nowrap">
                            <p className="font-mono text-[12px] font-semibold text-link-text-strong">
                              {b.bookingCode}
                            </p>
                            <p className="text-[12px] text-link-text-muted">
                              {b.guestType === 'verified_member' ? 'Verified Member' : 'Guest Rate'}
                            </p>
                          </td>
                          <td className="py-2.5 px-2.5 align-top min-w-0 max-w-[180px] lg:max-w-[220px]">
                            <p className="font-medium text-link-text-strong leading-snug">{b.guestName}</p>
                            <p className="text-[12px] text-link-text-muted font-mono tabular-nums">
                              {b.mobileNumber}
                            </p>
                            {b.schoolOrOrganization && (
                              <p className="text-[12px] text-link-text-muted truncate">
                                {b.schoolOrOrganization}
                              </p>
                            )}
                          </td>
                          <td className="py-2.5 px-2.5 align-top min-w-0">
                            <p className="font-medium text-link-text-strong leading-snug">
                              {b.roomsRequested} × {b.roomName}
                            </p>
                            <p className="text-[12px] font-mono text-link-text-muted tabular-nums">
                              {formatDate(b.checkInDate)} → {formatDate(b.checkOutDate)} ({b.nights}n · {b.guestsCount}g)
                            </p>
                            {b.assignedRoomNumber && (
                              <p className="text-[11px] font-mono text-link-deep xl:hidden mt-0.5">
                                Unit: {b.assignedRoomNumber}
                              </p>
                            )}
                          </td>
                          <td className="py-2.5 px-2.5 align-top font-mono text-[12px] text-link-text-strong whitespace-nowrap hidden xl:table-cell">
                            {b.assignedRoomNumber || <span className="text-link-text-muted">Unassigned</span>}
                          </td>
                          <td className="py-2.5 px-2.5 align-top text-right whitespace-nowrap">
                            <p className="font-mono text-[13px] font-semibold text-link-text-strong tabular-nums">
                              {formatPhp(b.estimatedTotalPhp)}
                            </p>
                            <p className={`text-[12px] font-mono ${pmt.cls}`}>{pmt.text}</p>
                          </td>
                          <td className="py-2.5 px-2.5 align-top whitespace-nowrap">
                            <StatusDot status={b.status} />
                          </td>
                          <td className="py-2.5 pl-2 pr-3 lg:pr-4 align-top text-right whitespace-nowrap">
                            <div className="inline-flex items-center justify-end gap-1.5">
                              {b.status === 'pending' && (
                                <button
                                  type="button"
                                  disabled={quickBusyId === b.id}
                                  onClick={() => void handleQuickStatus(b, 'confirmed')}
                                  className="px-2.5 py-1.5 rounded-md bg-link-accent-bg text-white text-[12px] font-medium hover:bg-link-accent-hover disabled:opacity-50 whitespace-nowrap"
                                >
                                  Confirm
                                </button>
                              )}
                              {b.status === 'confirmed' && (
                                <button
                                  type="button"
                                  disabled={quickBusyId === b.id}
                                  onClick={() => void handleQuickStatus(b, 'checked_in')}
                                  className="px-2.5 py-1.5 rounded-md bg-link-accent-bg text-white text-[12px] font-medium hover:bg-link-accent-hover disabled:opacity-50 whitespace-nowrap"
                                >
                                  Check In
                                </button>
                              )}
                              {b.status === 'checked_in' && (
                                <button
                                  type="button"
                                  disabled={quickBusyId === b.id}
                                  onClick={() => void handleQuickStatus(b, 'checked_out')}
                                  className="px-2.5 py-1.5 rounded-md bg-[#424242] text-white text-[12px] font-medium hover:bg-[#1E241E] disabled:opacity-50 whitespace-nowrap"
                                >
                                  Check Out
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setSlipBooking(b)}
                                title="Print reservation & check-in slip"
                                aria-label={`Print reservation slip for ${b.bookingCode}`}
                                className="p-1.5 rounded-md border border-link-border-strong bg-link-surface text-link-text hover:border-link-deep hover:text-link-deep"
                              >
                                <Printer className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => void openBookingDetail(b)}
                                className="px-2.5 py-1.5 rounded-md border border-link-border-strong bg-link-surface text-[12px] font-medium text-link-text-strong hover:border-link-deep hover:text-link-deep whitespace-nowrap"
                              >
                                Manage
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: INTERACTIVE OCCUPANCY CALENDAR */}
        {activeTab === 'calendar' && (
          <div className="p-4">
            <DormitelOccupancyCalendar
              refreshSignal={calendarRefreshSignal}
              onManageBooking={(booking) => void openBookingDetail(booking)}
              onPrintSlip={(booking) => setSlipBooking(booking)}
              onStartWalkIn={(roomId, checkInDate) => {
                setWalkInPrefill({ roomId, checkInDate });
                setWalkInOpen(true);
              }}
            />
          </div>
        )}

        {/* TAB 3: ROOM INVENTORY & RATES */}
        {activeTab === 'inventory' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 divide-y lg:divide-y-0 lg:divide-x divide-link-border">
            {(data?.rooms || []).map((room, idx) => {
              const draft = roomDrafts[room.id];
              if (!draft) return null;
              const isSaving = savingRoomId === room.id;

              return (
                <div
                  key={room.id}
                  className={`p-5 space-y-4 ${idx >= 2 ? 'border-t border-link-border' : ''}`}
                >
                  <div className="flex items-start justify-between gap-3 pb-3 border-b border-link-border-subtle">
                    <div>
                      <h2 className="link-section-title">{room.name}</h2>
                      <p className="text-[12px] text-link-text-muted font-mono tabular-nums mt-0.5">
                        Occupied tonight: {room.occupiedTonight} of {room.totalUnits} unit{room.totalUnits > 1 ? 's' : ''}
                      </p>
                    </div>
                    <label className="inline-flex items-center gap-2 text-[12px] text-link-text cursor-pointer shrink-0">
                      <input
                        type="checkbox"
                        checked={draft.isActive}
                        onChange={(e) =>
                          setRoomDrafts((prev) => ({
                            ...prev,
                            [room.id]: { ...prev[room.id], isActive: e.target.checked },
                          }))
                        }
                        className="rounded border-link-border-strong text-link-deep focus:ring-link-deep"
                      />
                      <span>Active on Portal</span>
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className={labelClass}>Member Rate (₱ / night)</label>
                      <input
                        type="number"
                        min={0}
                        step={50}
                        value={draft.memberRatePhp}
                        onChange={(e) =>
                          setRoomDrafts((prev) => ({
                            ...prev,
                            [room.id]: { ...prev[room.id], memberRatePhp: Number(e.target.value) },
                          }))
                        }
                        className={`${inputClass} font-mono tabular-nums`}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Guest Rate (₱ / night)</label>
                      <input
                        type="number"
                        min={0}
                        step={50}
                        value={draft.guestRatePhp}
                        onChange={(e) =>
                          setRoomDrafts((prev) => ({
                            ...prev,
                            [room.id]: { ...prev[room.id], guestRatePhp: Number(e.target.value) },
                          }))
                        }
                        className={`${inputClass} font-mono tabular-nums`}
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className={labelClass}>Total Room Units</label>
                      <input
                        type="number"
                        min={1}
                        max={100}
                        value={draft.totalUnits}
                        onChange={(e) =>
                          setRoomDrafts((prev) => ({
                            ...prev,
                            [room.id]: { ...prev[room.id], totalUnits: Number(e.target.value) },
                          }))
                        }
                        className={`${inputClass} font-mono tabular-nums`}
                      />
                    </div>
                    <div>
                      <label className={labelClass}>Max Guests / Room</label>
                      <input
                        type="number"
                        min={1}
                        max={20}
                        value={draft.maxGuests}
                        onChange={(e) =>
                          setRoomDrafts((prev) => ({
                            ...prev,
                            [room.id]: { ...prev[room.id], maxGuests: Number(e.target.value) },
                          }))
                        }
                        className={`${inputClass} font-mono tabular-nums`}
                      />
                    </div>
                  </div>

                  <div>
                    <label className={labelClass}>Public Description</label>
                    <textarea
                      rows={2}
                      value={draft.description}
                      onChange={(e) =>
                        setRoomDrafts((prev) => ({
                          ...prev,
                          [room.id]: { ...prev[room.id], description: e.target.value },
                        }))
                      }
                      className={inputClass}
                    />
                  </div>

                  <div className="flex justify-end pt-2 border-t border-link-border-subtle">
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => void handleSaveRoom(room.id)}
                      className={primaryBtnClass}
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>{isSaving ? 'Saving...' : 'Save Room Settings'}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* MANAGE RESERVATION MODAL */}
      {selectedBooking && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Manage reservation ${selectedBooking.bookingCode}`}
          onClick={(e) => {
            if (e.target === e.currentTarget && !savingBooking) setSelectedBooking(null);
          }}
          className="fixed inset-0 z-50 bg-[#1E241E]/45 backdrop-blur-[1px] flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="w-full max-w-2xl bg-link-surface border border-link-border-strong rounded-lg shadow-[0_8px_28px_rgba(30,36,30,0.14)] overflow-hidden my-auto">
            <div className="px-5 py-3.5 border-b border-link-border flex items-start justify-between gap-3 bg-link-surface-alt">
              <div>
                <div className="flex items-center gap-2.5">
                  <BedDouble className="w-4 h-4 text-link-deep" />
                  <span className="font-mono text-[12px] font-semibold text-link-deep">
                    {selectedBooking.bookingCode}
                  </span>
                  <StatusDot status={selectedBooking.status} />
                </div>
                <h2 className="text-[15px] font-semibold text-link-text-strong mt-1">
                  {selectedBooking.guestName} · {selectedBooking.roomsRequested} × {selectedBooking.roomName}
                </h2>
                <p className="text-[12px] text-link-text-muted font-mono tabular-nums mt-0.5">
                  {selectedBooking.checkInDate} → {selectedBooking.checkOutDate} ({selectedBooking.nights}n · {selectedBooking.guestsCount} guests · {formatPhp(selectedBooking.estimatedTotalPhp)})
                </p>
              </div>
              <button
                type="button"
                disabled={savingBooking}
                onClick={() => setSelectedBooking(null)}
                aria-label="Close reservation manager"
                className="p-1.5 rounded-md text-link-text-muted hover:text-link-text-strong hover:bg-link-border-subtle"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveBooking} className="p-5 space-y-5 max-h-[80vh] overflow-y-auto">
              {detailError && <ErrorBanner message={detailError} />}

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 rounded-md bg-link-surface-alt border border-link-border p-3.5 text-[12px]">
                <div>
                  <p className="text-link-text-muted">Contact</p>
                  <p className="font-mono font-medium text-link-text-strong mt-0.5">{selectedBooking.mobileNumber}</p>
                  {selectedBooking.email && (
                    <p className="text-link-text-muted truncate">{selectedBooking.email}</p>
                  )}
                </div>
                <div>
                  <p className="text-link-text-muted">School / Organization</p>
                  <p className="font-medium text-link-text-strong mt-0.5">
                    {selectedBooking.schoolOrOrganization || 'Not specified'}
                  </p>
                  <p className="text-link-text-muted">{selectedBooking.purposeOfStay}</p>
                </div>
                <div>
                  <p className="text-link-text-muted">Rate Applied</p>
                  <p className="font-mono font-semibold text-link-text-strong tabular-nums mt-0.5">
                    {formatPhp(selectedBooking.ratePerNightPhp)} / night
                  </p>
                  <p className="text-link-text-muted">
                    {selectedBooking.guestType === 'verified_member' ? 'Verified Member' : 'Standard Guest'}
                  </p>
                </div>
              </div>

              {selectedBooking.specialRequests && (
                <div className="text-[12px] rounded-md border border-link-border p-3.5">
                  <p className="font-semibold text-link-text-strong">Guest Special Requests</p>
                  <p className="text-link-text mt-1">{selectedBooking.specialRequests}</p>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label htmlFor="staff-status" className={labelClass}>
                    Reservation Status
                  </label>
                  <select
                    id="staff-status"
                    value={editStatus}
                    onChange={(e) => setEditStatus(e.target.value as StaffDormitelBooking['status'])}
                    className={inputClass}
                  >
                    <option value="pending">Pending</option>
                    <option value="confirmed">Confirmed</option>
                    <option value="checked_in">Checked In</option>
                    <option value="checked_out">Checked Out</option>
                    <option value="cancelled">Cancelled</option>
                    <option value="declined">Declined</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="staff-room-no" className={labelClass}>
                    Assigned Room Number(s)
                  </label>
                  <input
                    id="staff-room-no"
                    type="text"
                    value={editRoomNo}
                    onChange={(e) => setEditRoomNo(e.target.value)}
                    placeholder="e.g., Room 204"
                    className={`${inputClass} font-mono`}
                  />
                </div>
                <div>
                  <label htmlFor="staff-payment-status" className={labelClass}>
                    Payment Status
                  </label>
                  <select
                    id="staff-payment-status"
                    value={editPaymentStatus}
                    onChange={(e) =>
                      setEditPaymentStatus(e.target.value as StaffDormitelBooking['paymentStatus'])
                    }
                    className={inputClass}
                  >
                    <option value="unpaid">Unpaid (Pay at Desk)</option>
                    <option value="deposit_paid">Deposit Paid</option>
                    <option value="paid">Paid in Full</option>
                    <option value="refunded">Refunded</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="staff-or-number" className={labelClass}>
                    Official Receipt (OR) Number
                  </label>
                  <input
                    id="staff-or-number"
                    type="text"
                    value={editOrNumber}
                    onChange={(e) => setEditOrNumber(e.target.value)}
                    placeholder="e.g., OR-2026-5501"
                    className={`${inputClass} font-mono`}
                  />
                </div>
              </div>

              <div>
                <label htmlFor="staff-remarks" className={labelClass}>
                  Guest-Visible Staff Remarks
                </label>
                <textarea
                  id="staff-remarks"
                  rows={2}
                  value={editStaffRemarks}
                  onChange={(e) => setEditStaffRemarks(e.target.value)}
                  placeholder="Shown to the guest on the reservation tracker and member portal (e.g., Check-in ready at 2:00 PM; bring valid ID)."
                  className={inputClass}
                />
              </div>

              <div className="rounded-md bg-link-warning-bg border border-[#F2DF9F] p-4 space-y-2">
                <label
                  htmlFor="staff-internal-notes"
                  className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-link-warning"
                >
                  <Lock className="w-3.5 h-3.5" />
                  <span>Internal Staff Notes (Private — Never Visible to Guests)</span>
                </label>
                <textarea
                  id="staff-internal-notes"
                  rows={2}
                  value={editInternalNotes}
                  onChange={(e) => setEditInternalNotes(e.target.value)}
                  placeholder="Housekeeping prep notes, deposit OR number, VIP coordination..."
                  className="w-full rounded-md border border-[#E6CA75] bg-link-surface px-3 py-2 text-[13px] text-link-text-strong focus:outline-none focus:border-link-warning"
                />
              </div>

              <div className="space-y-2 pt-2 border-t border-link-border">
                <p className="text-[12px] font-semibold text-link-text-strong">Activity Log</p>
                {loadingDetail ? (
                  <LoadingRows rows={2} />
                ) : selectedHistory.length === 0 ? (
                  <p className="text-[12px] text-link-text-muted">No history entries recorded yet.</p>
                ) : (
                  <ol className="divide-y divide-link-border-subtle border border-link-border rounded-md max-h-40 overflow-y-auto">
                    {selectedHistory.map((h) => (
                      <li
                        key={h.id}
                        className={`text-[12px] px-3 py-2 flex flex-col sm:flex-row sm:items-baseline justify-between gap-1 ${
                          h.visibility === 'internal'
                            ? 'bg-link-warning-bg text-link-warning'
                            : 'bg-link-surface text-link-text-strong'
                        }`}
                      >
                        <div>
                          {h.visibility === 'internal' && (
                            <span className="font-semibold text-[11px] mr-1.5">[Internal]</span>
                          )}
                          <span>{h.notes}</span>
                          <span className="text-link-text-muted"> · {h.actor_name}</span>
                        </div>
                        <span className="font-mono text-[11px] text-link-text-muted shrink-0 tabular-nums">
                          {formatDateTime(h.created_at)}
                        </span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2.5 pt-3 border-t border-link-border">
                <button
                  type="button"
                  onClick={() => setSlipBooking(selectedBooking)}
                  className={secondaryBtnClass}
                >
                  <Printer className="w-3.5 h-3.5 text-link-deep" />
                  <span>Print Slip</span>
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={savingBooking}
                    onClick={() => setSelectedBooking(null)}
                    className={secondaryBtnClass}
                  >
                    Close
                  </button>
                  <button
                    type="submit"
                    disabled={savingBooking}
                    className={primaryBtnClass}
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingBooking ? 'Saving...' : 'Save Reservation Update'}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* WALK-IN / PHONE BOOKING MODAL */}
      {walkInOpen && data && (
        <WalkInBookingModal
          rooms={data.rooms}
          initialRoomId={walkInPrefill?.roomId}
          initialCheckInDate={walkInPrefill?.checkInDate}
          onClose={() => setWalkInOpen(false)}
          onCreated={(created) => {
            setWalkInOpen(false);
            setLastCreatedBooking(created);
            setBannerMessage(
              `Recorded walk-in reservation ${created.bookingCode} for ${created.guestName} (${created.status.replace(/_/g, ' ')}).`
            );
            void loadOverview();
            setCalendarRefreshSignal((n) => n + 1);
          }}
        />
      )}

      {/* PRINTABLE RESERVATION & CHECK-IN SLIP */}
      {slipBooking && (
        <DormitelReservationSlipModal
          booking={slipBooking}
          policy={data?.policy}
          onClose={() => setSlipBooking(null)}
        />
      )}
    </div>
  );
}
