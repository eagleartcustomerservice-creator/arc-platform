/**
 * Checkout Page — Hold summary with countdown + Stripe redirect (Public Storefront)
 *
 * Shows hold details, 10-min countdown timer, and a "Pay with Stripe"
 * button that creates a Checkout Session and redirects to Stripe.
 */

'use client';

import { useState, useEffect, useCallback } from 'react';
import { useSearchParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { request, configureApi } from '@arc/shared/lib/api-client';
import type { ChromaBookingHoldDTO, ChromaServiceDTO } from '@arc/shared/lib/types';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
  });
}

export default function CheckoutPage() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const holdId = searchParams.get('hold_id');

  const [hold, setHold] = useState<ChromaBookingHoldDTO | null>(null);
  const [service, setService] = useState<ChromaServiceDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);

  useEffect(() => {
    if (!holdId) {
      setError('No hold ID provided');
      setLoading(false);
      return;
    }

    request<ChromaBookingHoldDTO>(`/chroma/booking/holds/${holdId}`)
      .then((holdData) => {
        setHold(holdData);

        const expiresAt = new Date(holdData.expires_at).getTime();
        const now = Date.now();
        const remaining = Math.max(0, Math.floor((expiresAt - now) / 1000));
        setSecondsLeft(remaining);

        return request<{ slots: any[]; service: ChromaServiceDTO | null }>(
          `/chroma/booking/availability?service_id=${holdData.service_id}&start_date=${holdData.slot_start.slice(0, 10)}&end_date=${holdData.slot_start.slice(0, 10)}`,
          { public: true },
        ).then((svcRes) => {
          if (svcRes.service) {
            setService(svcRes.service);
          }
        });
      })
      .catch((err) => {
        setError(err.message || 'Hold not found or expired');
      })
      .finally(() => setLoading(false));
  }, [holdId]);

  useEffect(() => {
    if (secondsLeft <= 0) return;

    const timer = setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [secondsLeft > 0]);

  const handlePay = useCallback(async () => {
    if (!holdId) return;
    setPaying(true);
    setError(null);

    try {
      const origin = window.location.origin;
      const res = await request<{ checkout_url: string; stripe_session_id: string }>(
        '/chroma/booking/checkout',
        {
          method: 'POST',
          body: {
            hold_id: holdId,
            success_url: `${origin}/book/confirmation?hold_id=${holdId}`,
            cancel_url: `${origin}/book/checkout?hold_id=${holdId}`,
          },
        },
      );

      if (res.checkout_url) {
        window.location.href = res.checkout_url;
      } else {
        setError('Failed to create checkout session');
        setPaying(false);
      }
    } catch (err: any) {
      setError(err.message);
      setPaying(false);
    }
  }, [holdId]);

  const minutes = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  const expired = secondsLeft === 0 && !loading && !!hold;

  if (loading) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 sm:px-6 space-y-8 animate-pulse">
        <div className="h-6 w-48 bg-arc-bg-3 rounded" />
        <div className="h-32 bg-arc-bg-3 rounded-[var(--arc-radius-card)]" />
        <div className="h-12 bg-arc-bg-3 rounded-[var(--arc-radius-button)]" />
      </div>
    );
  }

  if (!hold || error === 'No hold ID provided') {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center">
        <p className="text-sm text-arc-text-3">No booking hold found.</p>
        <Link href="/book" className="mt-4 inline-block text-sm text-[#00b4d8] hover:underline">
          Browse services
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-lg px-4 py-16 sm:px-6 space-y-8">
      <header>
        <Link href="/book" className="text-xs text-arc-text-3 hover:text-[#00b4d8] transition-colors mb-2 inline-block">
          &larr; Back to services
        </Link>
        <h1 className="text-2xl font-bold text-arc-text-1 font-display tracking-tight">
          Complete Your Booking
        </h1>
      </header>

      {error && (
        <div className="px-4 py-3 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger">
          {error}
        </div>
      )}

      {/* Countdown */}
      <div className={`text-center py-3 rounded-[var(--arc-radius-card)] border text-sm font-medium ${
        expired
          ? 'bg-arc-danger-dim border-arc-danger/30 text-arc-danger'
          : secondsLeft < 120
            ? 'bg-arc-gold-dim border-arc-gold-1/30 text-arc-gold-2'
            : 'bg-[#00b4d8]/10 border-[#00b4d8]/30 text-[#00b4d8]'
      }`}>
        {expired ? (
          'Your hold has expired'
        ) : (
          <>Hold expires in <span className="font-mono">{minutes}:{secs.toString().padStart(2, '0')}</span></>
        )}
      </div>

      {/* Booking summary */}
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-6 space-y-4">
        <div>
          <p className="text-xs text-arc-text-3 uppercase tracking-wide">Service</p>
          <p className="text-sm font-semibold text-arc-text-1 mt-0.5">
            {service?.name || 'Chroma Capture Session'}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div>
            <p className="text-xs text-arc-text-3 uppercase tracking-wide">Date</p>
            <p className="text-sm text-arc-text-2 mt-0.5">{formatDate(hold.slot_start)}</p>
          </div>
          <div>
            <p className="text-xs text-arc-text-3 uppercase tracking-wide">Time</p>
            <p className="text-sm text-arc-text-2 mt-0.5">
              {formatTime(hold.slot_start)} &ndash; {formatTime(hold.slot_end)}
            </p>
          </div>
        </div>

        {service && (
          <div className="grid grid-cols-2 gap-4">
            <div>
              <p className="text-xs text-arc-text-3 uppercase tracking-wide">Duration</p>
              <p className="text-sm text-arc-text-2 mt-0.5">{service.duration_minutes} min</p>
            </div>
            <div>
              <p className="text-xs text-arc-text-3 uppercase tracking-wide">Price</p>
              <p className="text-sm font-semibold text-arc-text-1 mt-0.5">
                ${(service.price_cents / 100).toFixed(2)}
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Pay button */}
      <button
        onClick={handlePay}
        disabled={paying || expired}
        className="w-full py-3 rounded-[var(--arc-radius-button)] text-sm font-semibold transition-all disabled:opacity-50 disabled:cursor-not-allowed bg-gradient-to-r from-[#00b4d8] to-[#0077b6] text-white hover:from-[#0096b7] hover:to-[#006399]"
      >
        {paying ? 'Redirecting to Stripe...' : expired ? 'Hold Expired' : 'Pay with Stripe'}
      </button>

      {expired && (
        <button
          onClick={() => router.back()}
          className="w-full py-3 rounded-[var(--arc-radius-button)] text-sm font-medium border border-arc-border-1 text-arc-text-2 hover:bg-arc-bg-2 transition-colors"
        >
          Select a new time slot
        </button>
      )}

      {paying && (
        <div className="fixed inset-0 bg-black/40 flex items-center justify-center z-50">
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-8 text-center">
            <div className="animate-spin h-8 w-8 border-2 border-[#00b4d8] border-t-transparent rounded-full mx-auto" />
            <p className="mt-4 text-sm text-arc-text-2">Creating checkout session...</p>
          </div>
        </div>
      )}
    </div>
  );
}
