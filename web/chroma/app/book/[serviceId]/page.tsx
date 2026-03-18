/**
 * Calendar Picker — Select date & time slot for a service (Public Storefront)
 *
 * Fetches available slots for the displayed calendar month, shows an
 * inline month-view calendar and time slot grid. On slot select,
 * creates a 10-min hold and redirects to checkout.
 */

'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { request, configureApi } from '@arc/shared/lib/api-client';
import { BookingCalendar } from '@arc/shared/components';
import type { ChromaServiceDTO, ChromaAvailableSlotDTO } from '@arc/shared/lib/types';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

export default function CalendarPickerPage() {
  const { serviceId } = useParams<{ serviceId: string }>();
  const router = useRouter();

  const [service, setService] = useState<ChromaServiceDTO | null>(null);
  const [slots, setSlots] = useState<ChromaAvailableSlotDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [holdLoading, setHoldLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>('');

  // Track which month is displayed in the calendar
  const now = useMemo(() => new Date(), []);
  const [viewMonth, setViewMonth] = useState({ year: now.getFullYear(), month: now.getMonth() });

  // Tomorrow as the minimum bookable date
  const tomorrowISO = useMemo(() => {
    const t = new Date();
    t.setDate(t.getDate() + 1);
    return t.toISOString().slice(0, 10);
  }, []);

  // Fetch availability whenever the displayed month or service changes
  useEffect(() => {
    if (!serviceId) return;

    setLoading(true);

    const startDate = `${viewMonth.year}-${String(viewMonth.month + 1).padStart(2, '0')}-01`;
    const lastDay = new Date(viewMonth.year, viewMonth.month + 1, 0).getDate();
    const endDate = `${viewMonth.year}-${String(viewMonth.month + 1).padStart(2, '0')}-${String(lastDay).padStart(2, '0')}`;

    request<{ slots: ChromaAvailableSlotDTO[]; service: ChromaServiceDTO | null }>(
      `/chroma/booking/availability?service_id=${serviceId}&start_date=${startDate}&end_date=${endDate}`,
      { public: true },
    )
      .then((res) => {
        setSlots(res.slots ?? []);
        setService(res.service || null);

        // Auto-select the first available date in this month
        const slotDates = [...new Set((res.slots ?? []).map((s) => s.slot_start.slice(0, 10)))].sort();
        const firstAvail = slotDates.find((d) => d >= tomorrowISO);
        if (firstAvail) setSelectedDate(firstAvail);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [serviceId, viewMonth.year, viewMonth.month, tomorrowISO]);

  // Derive the set of dates that have slots (for the calendar dots)
  const availableDates = useMemo(
    () => new Set(slots.map((s) => s.slot_start.slice(0, 10))),
    [slots],
  );

  // Slots for the currently selected date
  const slotsForDate = useMemo(
    () => slots.filter((s) => s.slot_start.slice(0, 10) === selectedDate),
    [slots, selectedDate],
  );

  const handleMonthChange = useCallback((year: number, month: number) => {
    setViewMonth({ year, month });
  }, []);

  const handleSelectSlot = useCallback(async (slot: ChromaAvailableSlotDTO) => {
    setHoldLoading(true);
    setError(null);

    try {
      const idempotencyKey = `${serviceId}-${slot.resource_id}-${slot.slot_start}-${Date.now()}`;
      const res = await request<{ hold_id: string }>(
        '/chroma/booking/holds',
        {
          method: 'POST',
          body: {
            service_id: serviceId,
            resource_id: slot.resource_id,
            slot_start: slot.slot_start,
            slot_end: slot.slot_end,
            idempotency_key: idempotencyKey,
          },
        },
      );

      router.push(`/book/checkout?hold_id=${res.hold_id}`);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setHoldLoading(false);
    }
  }, [serviceId, router]);

  return (
    <div className="mx-auto max-w-4xl px-4 py-16 sm:px-6 lg:px-8 space-y-8">
      <header>
        <Link href="/book" className="text-xs text-arc-text-3 hover:text-[#00b4d8] transition-colors mb-2 inline-block">
          &larr; Back to services
        </Link>
        <h1 className="text-2xl font-bold text-arc-text-1 font-display tracking-tight">
          {service?.name || 'Select a Time'}
        </h1>
        {service && (
          <p className="text-sm text-arc-text-3 mt-1">
            {service.duration_minutes} min &middot; ${(service.price_cents / 100).toFixed(0)}
          </p>
        )}
      </header>

      {error && (
        <div className="px-4 py-3 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger">
          {error}
        </div>
      )}

      {/* Month-view booking calendar */}
      <BookingCalendar
        selectedDate={selectedDate || null}
        onDateSelect={setSelectedDate}
        availableDates={availableDates}
        onMonthChange={handleMonthChange}
        minDate={tomorrowISO}
        loading={loading}
      />

      {/* Time slots for selected date */}
      {selectedDate && (
        <>
          {slotsForDate.length === 0 ? (
            <div className="text-center py-12 text-sm text-arc-text-3">
              {loading ? 'Loading availability...' : 'No available slots for this date.'}
            </div>
          ) : (
            <div>
              <p className="text-xs font-medium text-arc-text-3 mb-3 uppercase tracking-wider">
                Available times for {new Date(selectedDate + 'T12:00:00Z').toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}
              </p>
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {slotsForDate.map((slot) => (
                  <button
                    key={`${slot.resource_id}-${slot.slot_start}`}
                    onClick={() => handleSelectSlot(slot)}
                    disabled={holdLoading}
                    className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-4 text-left hover:border-[#00b4d8] hover:bg-[#00b4d8]/5 transition-all disabled:opacity-50"
                  >
                    <p className="text-sm font-semibold text-arc-text-1">{formatTime(slot.slot_start)}</p>
                    <p className="text-xs text-arc-text-3 mt-0.5">{slot.resource_name}</p>
                    <p className="text-xs text-arc-text-3">{slot.duration_minutes} min</p>
                  </button>
                ))}
              </div>
            </div>
          )}
        </>
      )}

      {holdLoading && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-8 text-center">
            <div className="animate-spin h-8 w-8 border-2 border-[#00b4d8] border-t-transparent rounded-full mx-auto" />
            <p className="mt-4 text-sm text-arc-text-2">Holding your slot...</p>
          </div>
        </div>
      )}
    </div>
  );
}
