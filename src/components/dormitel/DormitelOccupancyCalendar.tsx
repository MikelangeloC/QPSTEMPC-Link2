import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Printer,
  RefreshCw,
} from 'lucide-react';
import {
  ErrorBanner,
  LoadingRows,
  Panel,
  StatusIndicator,
  formatDate,
  inputClass,
} from '../ui/Primitives.tsx';
import { ApiError, apiGet } from '../../lib/api.ts';
import type { CreatedWalkInBooking } from './WalkInBookingModal.tsx';

interface CalendarDay {
  date: string;
  dayOfWeek: number;
  weekdayShort: string;
  dayNumber: number;
  monthShort: string;
  isWeekend: boolean;
  isToday: boolean;
}

interface CalendarCell {
  date: string;
  bookedUnits: number;
  pendingUnits: number;
  confirmedUnits: number;
  checkedInUnits: number;
  availableUnits: number;
  occupancyPct: number;
  arrivals: number;
  departures: number;
  bookingIds: number[];
}

interface CalendarRoomRow {
  room: {
    id: number;
    name: string;
    roomCategory: string;
    totalUnits: number;
    memberRatePhp: number;
    guestRatePhp: number;
    isActive: boolean;
  };
  cells: CalendarCell[];
}

interface CalendarResponse {
  startDate: string;
  endDate: string;
  today: string;
  days: CalendarDay[];
  matrix: CalendarRoomRow[];
  bookings: CreatedWalkInBooking[];
  summary: {
    totalRoomNightsCapacity: number;
    totalBookedRoomNights: number;
    averageOccupancyPct: number;
    peakOccupancyDate: string | null;
    peakOccupancyPct: number;
    arrivalsCount: number;
    departuresCount: number;
  };
}

function shiftIsoDate(iso: string, deltaDays: number): string {
  const dt = new Date(`${iso}T00:00:00Z`);
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

function todayLocalIso(): string {
  const dt = new Date();
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function cellTone(cell: CalendarCell, totalUnits: number): string {
  if (totalUnits <= 0 || cell.bookedUnits === 0) {
    return 'bg-white text-[#616961] hover:bg-[#F4F8F2]';
  }
  if (cell.availableUnits === 0) {
    return 'bg-[#FEE2E2] text-[#991B1B] font-semibold hover:bg-[#FECACA]';
  }
  if (cell.occupancyPct >= 65) {
    return 'bg-[#FEF3C7] text-[#92400E] font-semibold hover:bg-[#FDE68A]';
  }
  return 'bg-[#EEF7EA] text-[#2E7D32] font-semibold hover:bg-[#DCEFD4]';
}

export function DormitelOccupancyCalendar({
  refreshSignal,
  onManageBooking,
  onPrintSlip,
  onStartWalkIn,
}: {
  refreshSignal: number;
  onManageBooking: (booking: CreatedWalkInBooking) => void;
  onPrintSlip: (booking: CreatedWalkInBooking) => void;
  onStartWalkIn: (roomId: number, checkInDate: string) => void;
}) {
  const [startDate, setStartDate] = useState(() => todayLocalIso());
  const [daysSpan, setDaysSpan] = useState<14 | 30>(14);
  const [calendar, setCalendar] = useState<CalendarResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [selectedCell, setSelectedCell] = useState<{ roomId: number; date: string } | null>(null);

  const loadCalendar = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiGet<CalendarResponse>(
        `/api/dormitel/staff/calendar?startDate=${encodeURIComponent(startDate)}&days=${daysSpan}`,
        { fresh: true }
      );
      setCalendar(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Unable to load Dormitel occupancy calendar.');
    } finally {
      setLoading(false);
    }
  }, [startDate, daysSpan]);

  useEffect(() => {
    void loadCalendar();
  }, [loadCalendar, refreshSignal]);

  const bookingsById = useMemo(() => {
    const map = new Map<number, CreatedWalkInBooking>();
    for (const b of calendar?.bookings || []) {
      map.set(b.id, b);
    }
    return map;
  }, [calendar]);

  const selectedContext = useMemo(() => {
    if (!selectedCell || !calendar) return null;
    const row = calendar.matrix.find((m) => m.room.id === selectedCell.roomId);
    if (!row) return null;
    const cell = row.cells.find((c) => c.date === selectedCell.date);
    if (!cell) return null;
    const cellBookings = cell.bookingIds
      .map((id) => bookingsById.get(id))
      .filter((b): b is CreatedWalkInBooking => Boolean(b));
    return { room: row.room, cell, bookings: cellBookings };
  }, [selectedCell, calendar, bookingsById]);

  return (
    <div className="space-y-4">
      <Panel
        title="Room Occupancy Calendar"
        subtitle="Inspect nightly booked vs. available units by room category. Click any cell to view guests or book a walk-in for that date."
        noPadding
        action={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center p-0.5 rounded-lg bg-[#F5F7F5] border border-[#E2E5E2]">
              <button
                type="button"
                onClick={() => setDaysSpan(14)}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  daysSpan === 14 ? 'bg-[#2E7D32] text-white' : 'text-[#424242] hover:bg-white'
                }`}
              >
                14 Days
              </button>
              <button
                type="button"
                onClick={() => setDaysSpan(30)}
                className={`px-2.5 py-1 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                  daysSpan === 30 ? 'bg-[#2E7D32] text-white' : 'text-[#424242] hover:bg-white'
                }`}
              >
                30 Days
              </button>
            </div>

            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => setStartDate((prev) => shiftIsoDate(prev, -7))}
                aria-label="Previous week"
                className="p-1.5 rounded-lg border border-[#DCDCDC] bg-white text-[#424242] hover:bg-[#F5F7F5]"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setStartDate(todayLocalIso())}
                className="px-2.5 py-1.5 rounded-lg border border-[#DCDCDC] bg-white text-xs font-medium text-[#424242] hover:bg-[#F5F7F5] whitespace-nowrap"
              >
                Today
              </button>
              <button
                type="button"
                onClick={() => setStartDate((prev) => shiftIsoDate(prev, 7))}
                aria-label="Next week"
                className="p-1.5 rounded-lg border border-[#DCDCDC] bg-white text-[#424242] hover:bg-[#F5F7F5]"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            <input
              type="date"
              aria-label="Calendar start date"
              value={startDate}
              onChange={(e) => {
                if (e.target.value) setStartDate(e.target.value);
              }}
              className={`${inputClass} w-auto py-1 text-xs font-mono`}
            />

            <button
              type="button"
              onClick={() => void loadCalendar()}
              aria-label="Refresh occupancy calendar"
              className="p-1.5 rounded-lg border border-[#DCDCDC] bg-white text-[#424242] hover:bg-[#F5F7F5]"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        }
      >
        {/* Summary Metrics & Legend Bar */}
        {calendar && (
          <div className="px-4 py-3 border-b border-[#ECEEEC] bg-[#FCFCFC] flex flex-wrap items-center justify-between gap-4 text-xs">
            <div className="flex flex-wrap items-center gap-4 text-[#424242]">
              <span>
                Window:{' '}
                <strong className="font-mono text-[#1E241E] tabular-nums">
                  {formatDate(calendar.startDate)} – {formatDate(calendar.endDate)}
                </strong>
              </span>
              <span className="text-[#C8CEC8]">·</span>
              <span>
                Avg Occupancy:{' '}
                <strong className="font-mono text-[#2E7D32] tabular-nums">
                  {calendar.summary.averageOccupancyPct}%
                </strong>{' '}
                <span className="font-mono text-[11px] text-[#616961] tabular-nums">
                  ({calendar.summary.totalBookedRoomNights}/{calendar.summary.totalRoomNightsCapacity} room-nights)
                </span>
              </span>
              <span className="text-[#C8CEC8]">·</span>
              <span className="font-mono tabular-nums">
                Arrivals: <strong className="text-[#1E241E]">{calendar.summary.arrivalsCount}</strong> · Departures:{' '}
                <strong className="text-[#1E241E]">{calendar.summary.departuresCount}</strong>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#616961]">
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded border border-[#E2E5E2] bg-white inline-block" />
                Open
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-[#EEF7EA] border border-[#C5E1B8] inline-block" />
                Booked (&lt;65%)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-[#FEF3C7] border border-[#FDE68A] inline-block" />
                High (65%+)
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span className="w-3 h-3 rounded bg-[#FEE2E2] border border-[#FECACA] inline-block" />
                Full
              </span>
            </div>
          </div>
        )}

        {error && (
          <div className="p-4">
            <ErrorBanner message={error} />
          </div>
        )}

        {loading ? (
          <div className="p-5">
            <LoadingRows rows={4} />
          </div>
        ) : !calendar ? null : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-[#ECEEEC] bg-[#FAFAFA] text-[11px] text-[#616961]">
                  <th className="py-2.5 px-4 sticky left-0 z-10 bg-[#FAFAFA] border-r border-[#ECEEEC] min-w-[210px] font-semibold">
                    Room Type (Booked / Units)
                  </th>
                  {calendar.days.map((day) => (
                    <th
                      key={day.date}
                      className={`py-2 px-1.5 text-center min-w-[54px] border-r border-[#F0F2F0] last:border-r-0 ${
                        day.isToday
                          ? 'bg-[#EEF7EA] text-[#2E7D32]'
                          : day.isWeekend
                            ? 'bg-[#F5F7F5]'
                            : ''
                      }`}
                    >
                      <div className="text-[10px] font-medium leading-none">{day.weekdayShort}</div>
                      <div className="font-mono text-xs font-bold tabular-nums mt-0.5 leading-none">
                        {day.dayNumber}
                      </div>
                      <div className="text-[9.5px] opacity-75 mt-0.5 leading-none">
                        {day.monthShort}
                      </div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#ECEEEC] text-xs">
                {calendar.matrix.map((row) => (
                  <tr key={row.room.id}>
                    <td className="py-2.5 px-4 sticky left-0 z-10 bg-white border-r border-[#ECEEEC]">
                      <p className="font-semibold text-[#1E241E] leading-tight">
                        {row.room.name}
                      </p>
                      <p className="text-[11px] text-[#616961] font-mono tabular-nums mt-0.5">
                        {row.room.totalUnits} unit{row.room.totalUnits > 1 ? 's' : ''} ·{' '}
                        {row.room.isActive ? 'Active' : 'Offline'}
                      </p>
                    </td>
                    {row.cells.map((cell) => {
                      const isSelected =
                        selectedCell?.roomId === row.room.id && selectedCell?.date === cell.date;
                      return (
                        <td
                          key={cell.date}
                          className="p-1 border-r border-[#F0F2F0] last:border-r-0 align-middle"
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setSelectedCell({ roomId: row.room.id, date: cell.date })
                            }
                            title={`${row.room.name} on ${cell.date}: ${cell.bookedUnits}/${row.room.totalUnits} booked (${cell.availableUnits} open)`}
                            className={`w-full min-h-[42px] rounded-lg px-1 py-1 text-center transition-colors flex flex-col items-center justify-center ${cellTone(
                              cell,
                              row.room.totalUnits
                            )} ${isSelected ? 'ring-2 ring-[#2E7D32] ring-offset-1' : ''}`}
                          >
                            <span className="font-mono text-[11px] tabular-nums leading-none">
                              {cell.bookedUnits}/{row.room.totalUnits}
                            </span>
                            <span className="text-[9.5px] mt-1 leading-none opacity-85">
                              {cell.availableUnits === 0
                                ? 'Full'
                                : cell.bookedUnits === 0
                                  ? 'Open'
                                  : `${cell.availableUnits} left`}
                            </span>
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Panel>

      {/* Selected Day & Room Inspector */}
      {selectedContext && (
        <Panel
          title={`${selectedContext.room.name} · ${formatDate(selectedContext.cell.date)}`}
          subtitle={`${selectedContext.cell.bookedUnits} of ${selectedContext.room.totalUnits} room unit(s) occupied · ${selectedContext.cell.availableUnits} available`}
          action={
            <div className="flex items-center gap-2">
              {selectedContext.cell.availableUnits > 0 && (
                <button
                  type="button"
                  onClick={() =>
                    onStartWalkIn(selectedContext.room.id, selectedContext.cell.date)
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#2E7D32] text-white text-xs font-semibold hover:bg-[#246628] whitespace-nowrap"
                >
                  <CalendarPlus className="w-3.5 h-3.5" />
                  <span>Book Walk-In for This Date</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedCell(null)}
                className="px-3 py-1.5 rounded-lg border border-[#DCDCDC] bg-white text-xs font-medium text-[#424242] hover:bg-[#F5F7F5]"
              >
                Close
              </button>
            </div>
          }
        >
          {selectedContext.bookings.length === 0 ? (
            <p className="text-xs text-[#616961]">
              No active bookings occupy {selectedContext.room.name} on{' '}
              {formatDate(selectedContext.cell.date)}. All {selectedContext.room.totalUnits} units are open for walk-in or portal reservations.
            </p>
          ) : (
            <div className="divide-y divide-[#ECEEEC]">
              {selectedContext.bookings.map((b) => (
                <div
                  key={b.id}
                  className="py-3 first:pt-0 last:pb-0 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono font-bold text-[#2E7D32]">{b.bookingCode}</span>
                      <span className="text-[#C8CEC8]">·</span>
                      <span className="font-semibold text-[#1E241E]">{b.guestName}</span>
                      <StatusIndicator status={b.status} />
                      {b.assignedRoomNumber && (
                        <>
                          <span className="text-[#C8CEC8]">·</span>
                          <span className="font-mono font-semibold text-[#1E241E]">
                            {b.assignedRoomNumber}
                          </span>
                        </>
                      )}
                    </div>
                    <p className="text-[#616961] font-mono tabular-nums">
                      {formatDate(b.checkInDate)} → {formatDate(b.checkOutDate)} · {b.roomsRequested} room{b.roomsRequested > 1 ? 's' : ''} · {b.guestsCount} guest{b.guestsCount > 1 ? 's' : ''} · {b.mobileNumber}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => onPrintSlip(b)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#DCDCDC] bg-white text-xs font-medium text-[#424242] hover:border-[#2E7D32] hover:text-[#2E7D32] whitespace-nowrap"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>Slip</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onManageBooking(b)}
                      className="px-3 py-1.5 rounded-lg bg-[#EEF7EA] text-[#2E7D32] border border-[#C5E1B8] text-xs font-semibold hover:bg-[#E1F1DA] whitespace-nowrap"
                    >
                      Manage
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </Panel>
      )}
    </div>
  );
}
