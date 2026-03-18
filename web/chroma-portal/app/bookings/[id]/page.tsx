/**
 * Booking Detail — Ops view of a single booking
 *
 * Shows full booking info, intake data, and "Start Capture Session"
 * button for operators to bridge into the capture workflow.
 */

'use client';

import { useState, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useApi } from '@arc/shared/hooks/useApi';
import { request, configureApi } from '@arc/shared/lib/api-client';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

function BookingStatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    confirmed: 'bg-arc-info-dim text-arc-info border-arc-info/25',
    intake_complete: 'bg-[#00b4d8]/10 text-[#00b4d8] border-[#00b4d8]/25',
    in_progress: 'bg-arc-warning-dim text-arc-warning border-arc-warning/25',
    completed: 'text-arc-success bg-arc-success-dim border-arc-success/25',
    cancelled: 'text-arc-danger bg-arc-danger-dim border-arc-danger/25',
    no_show: 'text-arc-text-3 bg-arc-bg-3 border-arc-border-1',
  };
  const labels: Record<string, string> = {
    confirmed: 'Confirmed',
    intake_complete: 'Intake Complete',
    in_progress: 'In Progress',
    completed: 'Completed',
    cancelled: 'Cancelled',
    no_show: 'No Show',
  };
  return (
    <span className={`inline-flex items-center text-[0.6875rem] font-medium px-2 py-0.5 rounded-[var(--arc-radius-pill)] border ${map[status?.toLowerCase()] ?? map.confirmed}`}>
      {labels[status] || status}
    </span>
  );
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
  });
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

export default function BookingDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const { data: booking, isLoading, error } = useApi(
    () => request<{ ok: boolean; data: any }>(`/chroma/booking/bookings/${id}`).then((r) => r.data),
    [id],
  );

  const handleStartCapture = useCallback(async () => {
    if (!booking) return;
    setActionLoading(true);
    setActionError(null);

    try {
      // Create a capture session linked to this booking
      const res = await request<{ ok: boolean; data: any; error?: string }>('/chroma/sessions', {
        method: 'POST',
        body: {
          booking_id: booking.booking_id,
          service_id: booking.service_id,
          resource_id: booking.resource_id,
          session_type: booking.service?.session_type || 'standard',
        },
      });

      if (res.ok && res.data) {
        router.push(`/capture/${res.data.session_id}`);
      } else {
        setActionError(res.error || 'Failed to start capture session');
      }
    } catch (err: any) {
      setActionError(err.message);
    } finally {
      setActionLoading(false);
    }
  }, [booking, router]);

  if (isLoading) {
    return (
      <div className="space-y-8 animate-pulse max-w-3xl">
        <div className="h-6 w-48 bg-arc-bg-3 rounded" />
        <div className="h-64 bg-arc-bg-3 rounded-[var(--arc-radius-card)]" />
        <div className="h-48 bg-arc-bg-3 rounded-[var(--arc-radius-card)]" />
      </div>
    );
  }

  if (error || !booking) {
    return (
      <div className="text-center py-20">
        <p className="text-sm text-arc-text-3">{typeof error === 'string' ? error : 'Booking not found'}</p>
        <button onClick={() => router.push('/bookings')} className="mt-4 text-sm text-[#00b4d8] hover:underline">
          Back to bookings
        </button>
      </div>
    );
  }

  const canStartCapture = ['confirmed', 'intake_complete'].includes(booking.status);

  return (
    <div className="space-y-[var(--arc-section-gap)] max-w-3xl">
      <header>
        <button onClick={() => router.push('/bookings')} className="text-xs text-arc-text-3 hover:text-arc-text-2 mb-2">
          &larr; Back to bookings
        </button>
        <div className="flex items-center gap-3">
          <h1 className="text-xl font-semibold text-arc-text-1 font-display tracking-tight">
            {booking.service?.name || 'Capture Session'}
          </h1>
          <BookingStatusBadge status={booking.status} />
        </div>
        <p className="text-xs text-arc-text-3 font-mono mt-1">
          BK-{booking.booking_id.slice(-8).toUpperCase()}
        </p>
      </header>

      {actionError && (
        <div className="px-4 py-3 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger">
          {actionError}
        </div>
      )}

      {/* Booking Details */}
      <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-6 space-y-4">
        <h2 className="text-sm font-semibold text-arc-text-1 uppercase tracking-wide">Session Details</h2>

        <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
          <div>
            <p className="text-xs text-arc-text-3">Date</p>
            <p className="text-sm text-arc-text-2 mt-0.5">{formatDate(booking.slot_start)}</p>
          </div>
          <div>
            <p className="text-xs text-arc-text-3">Time</p>
            <p className="text-sm text-arc-text-2 mt-0.5">
              {formatTime(booking.slot_start)} &ndash; {formatTime(booking.slot_end)}
            </p>
          </div>
          <div>
            <p className="text-xs text-arc-text-3">Duration</p>
            <p className="text-sm text-arc-text-2 mt-0.5">
              {booking.service?.duration_minutes || '—'} min
            </p>
          </div>
          <div>
            <p className="text-xs text-arc-text-3">Service Type</p>
            <p className="text-sm text-arc-text-2 mt-0.5">
              {(booking.service?.session_type || '—').replace(/_/g, ' ')}
            </p>
          </div>
          <div>
            <p className="text-xs text-arc-text-3">Amount</p>
            <p className="text-sm font-semibold text-arc-text-1 mt-0.5">
              ${(booking.price_cents / 100).toFixed(2)} {(booking.currency || 'usd').toUpperCase()}
            </p>
          </div>
          <div>
            <p className="text-xs text-arc-text-3">Customer</p>
            <p className="text-sm text-arc-text-2 mt-0.5 font-mono">
              {booking.person_id?.slice(0, 8) || '—'}
            </p>
          </div>
        </div>

        {booking.capture_session_id && (
          <div className="pt-3 border-t border-arc-border-1">
            <p className="text-xs text-arc-text-3">Capture Session</p>
            <button
              onClick={() => router.push(`/capture/${booking.capture_session_id}`)}
              className="text-sm text-[#00b4d8] hover:underline mt-0.5"
            >
              {booking.capture_session_id.slice(0, 12)}...
            </button>
          </div>
        )}
      </div>

      {/* Intake Data */}
      {booking.intake ? (
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-6 space-y-4">
          <h2 className="text-sm font-semibold text-arc-text-1 uppercase tracking-wide">Artwork Intake</h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <p className="text-xs text-arc-text-3">Title</p>
              <p className="text-sm text-arc-text-1 mt-0.5 font-medium">{booking.intake.artwork_title}</p>
            </div>
            {booking.intake.artwork_medium && (
              <div>
                <p className="text-xs text-arc-text-3">Medium</p>
                <p className="text-sm text-arc-text-2 mt-0.5">{booking.intake.artwork_medium}</p>
              </div>
            )}
            {booking.intake.artwork_dimensions && (
              <div>
                <p className="text-xs text-arc-text-3">Dimensions</p>
                <p className="text-sm text-arc-text-2 mt-0.5">{booking.intake.artwork_dimensions}</p>
              </div>
            )}
            {booking.intake.insurance_value_usd != null && (
              <div>
                <p className="text-xs text-arc-text-3">Insurance Value</p>
                <p className="text-sm text-arc-text-2 mt-0.5">
                  ${Number(booking.intake.insurance_value_usd).toLocaleString()}
                </p>
              </div>
            )}
          </div>

          <div className="flex gap-4">
            {booking.intake.fragile && (
              <span className="inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-[var(--arc-radius-pill)] border bg-arc-warning-dim text-arc-warning border-arc-warning/25">
                Fragile
              </span>
            )}
            {booking.intake.requires_crating && (
              <span className="inline-flex items-center text-xs font-medium px-2 py-0.5 rounded-[var(--arc-radius-pill)] border bg-arc-info-dim text-arc-info border-arc-info/25">
                Requires Crating
              </span>
            )}
          </div>

          {booking.intake.special_requirements && (
            <div>
              <p className="text-xs text-arc-text-3">Special Requirements</p>
              <p className="text-sm text-arc-text-2 mt-0.5">{booking.intake.special_requirements}</p>
            </div>
          )}

          {booking.intake.artist_statement && (
            <div>
              <p className="text-xs text-arc-text-3">Artist Statement</p>
              <p className="text-sm text-arc-text-2 mt-0.5">{booking.intake.artist_statement}</p>
            </div>
          )}
        </div>
      ) : (
        <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-6 text-center">
          <p className="text-sm text-arc-text-3">Intake form not yet submitted</p>
        </div>
      )}

      {/* Actions */}
      <div className="flex gap-3">
        {canStartCapture && (
          <button
            onClick={handleStartCapture}
            disabled={actionLoading}
            className="flex-1 py-3 rounded-[var(--arc-radius-button)] text-sm font-semibold transition-colors disabled:opacity-50 bg-[#00b4d8] text-white hover:bg-[#0096b7]"
          >
            {actionLoading ? 'Starting...' : 'Start Capture Session'}
          </button>
        )}

        {booking.status === 'confirmed' && (
          <button
            onClick={() => {/* Mark as no-show — future feature */}}
            className="px-6 py-3 rounded-[var(--arc-radius-button)] text-sm font-medium border border-arc-border-1 text-arc-text-2 hover:bg-arc-bg-2 transition-colors"
          >
            No Show
          </button>
        )}
      </div>
    </div>
  );
}
