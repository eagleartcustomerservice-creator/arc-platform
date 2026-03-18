/**
 * Booking Confirmation — Post-payment success page
 *
 * Polls for confirmed booking after Stripe redirect, shows booking
 * details and "Complete Intake Form" CTA.
 */

'use client';

import { useState, useEffect } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import { request, configureApi } from '@arc/shared/lib/api-client';
import type { ChromaBookingDTO } from '@arc/shared/lib/types';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
  });
}

export default function ConfirmationPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const holdId = searchParams.get('hold_id');

  const [booking, setBooking] = useState<ChromaBookingDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [pollCount, setPollCount] = useState(0);

  // Poll for confirmed booking (webhook may take a few seconds)
  useEffect(() => {
    if (!holdId) {
      setError('No hold ID provided');
      setLoading(false);
      return;
    }

    let cancelled = false;
    const maxPolls = 15;

    async function pollBooking() {
      try {
        const res = await request<{ bookings: ChromaBookingDTO[]; pagination: any }>(
          '/chroma/booking/bookings?limit=10',
        );

        if (cancelled) return;

        // Find booking matching this hold
        const match = (res.bookings ?? []).find((b) => b.hold_id === holdId);
        if (match) {
          setBooking(match);
          setLoading(false);
          return;
        }

        setPollCount((prev) => {
          const next = prev + 1;
          if (next >= maxPolls) {
            setError('Booking confirmation is taking longer than expected. Check your bookings page.');
            setLoading(false);
            return next;
          }
          // Poll again in 2s
          setTimeout(pollBooking, 2000);
          return next;
        });
      } catch (err: any) {
        if (!cancelled) {
          setError(err.message);
          setLoading(false);
        }
      }
    }

    pollBooking();
    return () => { cancelled = true; };
  }, [holdId]);

  if (loading) {
    return (
      <div className="max-w-lg mx-auto text-center py-20 space-y-6">
        <div className="animate-spin h-10 w-10 border-2 border-[#00b4d8] border-t-transparent rounded-full mx-auto" />
        <div>
          <p className="text-sm text-arc-text-2 font-medium">Confirming your booking...</p>
          <p className="text-xs text-arc-text-3 mt-1">This may take a few moments</p>
        </div>
        {pollCount > 3 && (
          <p className="text-xs text-arc-text-3">Still waiting for payment confirmation...</p>
        )}
      </div>
    );
  }

  if (error && !booking) {
    return (
      <div className="max-w-lg mx-auto text-center py-20 space-y-4">
        <div className="text-4xl">&#x26A0;</div>
        <p className="text-sm text-arc-text-2">{error}</p>
        <button
          onClick={() => router.push('/bookings')}
          className="text-sm text-[#00b4d8] hover:underline"
        >
          View my bookings
        </button>
      </div>
    );
  }

  if (!booking) {
    return (
      <div className="max-w-lg mx-auto text-center py-20">
        <p className="text-sm text-arc-text-3">No booking found.</p>
        <button
          onClick={() => router.push('/book')}
          className="mt-4 text-sm text-[#00b4d8] hover:underline"
        >
          Browse services
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-lg mx-auto space-y-[var(--arc-section-gap)]">
      {/* Success header */}
      <div className="text-center py-6">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-arc-success-dim0/10 border border-arc-success/30 mb-4">
          <svg className="w-8 h-8 text-arc-success" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
          </svg>
        </div>
        <h1 className="text-xl font-semibold text-arc-text-1 font-display tracking-tight">
          Booking Confirmed
        </h1>
        <p className="text-sm text-arc-text-3 mt-1">Your capture session is booked</p>
      </div>

      {/* Booking details card */}
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-6 space-y-4">
        {booking.service_name && (
          <div>
            <p className="text-xs text-arc-text-3 uppercase tracking-wide">Service</p>
            <p className="text-sm font-semibold text-arc-text-1 mt-0.5">{booking.service_name}</p>
          </div>
        )}

        <div className="grid grid-cols-2 gap-4">
          <div>
            <p className="text-xs text-arc-text-3 uppercase tracking-wide">Date</p>
            <p className="text-sm text-arc-text-2 mt-0.5">{formatDate(booking.slot_start)}</p>
          </div>
          <div>
            <p className="text-xs text-arc-text-3 uppercase tracking-wide">Time</p>
            <p className="text-sm text-arc-text-2 mt-0.5">
              {formatTime(booking.slot_start)} &ndash; {formatTime(booking.slot_end)}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <p className="text-xs text-arc-text-3 uppercase tracking-wide">Status</p>
            <span className="inline-block mt-0.5 px-2 py-0.5 rounded-full text-xs font-medium bg-arc-success-dim0/10 text-arc-success border border-arc-success/30">
              {booking.status}
            </span>
          </div>
          <div>
            <p className="text-xs text-arc-text-3 uppercase tracking-wide">Amount</p>
            <p className="text-sm font-semibold text-arc-text-1 mt-0.5">
              ${(booking.price_cents / 100).toFixed(2)} {booking.currency.toUpperCase()}
            </p>
          </div>
        </div>

        <div className="pt-2 border-t border-arc-border-1">
          <p className="text-xs text-arc-text-3">
            Booking ID: <span className="font-mono">{booking.booking_id.slice(0, 8)}</span>
          </p>
        </div>
      </div>

      {/* Next steps */}
      <div className="space-y-3">
        <h2 className="text-sm font-semibold text-arc-text-1">Next Steps</h2>
        <p className="text-xs text-arc-text-3">
          Please complete the intake form before your session. This helps our team prepare the
          capture setup for your artwork.
        </p>

        <button
          onClick={() => router.push(`/book/intake/${booking.booking_id}`)}
          className="w-full py-3 rounded-[var(--arc-radius-button)] text-sm font-semibold bg-[#00b4d8] text-white hover:bg-[#0096b7] transition-colors"
        >
          Complete Intake Form
        </button>

        <button
          onClick={() => router.push('/bookings')}
          className="w-full py-3 rounded-[var(--arc-radius-button)] text-sm font-medium border border-arc-border-1 text-arc-text-2 hover:bg-arc-bg-2 transition-colors"
        >
          View My Bookings
        </button>
      </div>
    </div>
  );
}
