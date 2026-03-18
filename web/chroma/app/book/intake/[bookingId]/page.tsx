/**
 * Intake Form — Pre-session artwork details (Public Storefront)
 *
 * Collects artwork info (title, medium, dimensions, special requirements)
 * before the capture session. Updates booking status to intake_complete.
 */

'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams, useRouter } from 'next/navigation';
import Link from 'next/link';
import { request, configureApi } from '@arc/shared/lib/api-client';
import type { ChromaBookingDTO } from '@arc/shared/lib/types';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

interface IntakeFormData {
  artwork_title: string;
  artwork_medium: string;
  artwork_dimensions: string;
  special_requirements: string;
  artist_statement: string;
  insurance_value_usd: string;
  fragile: boolean;
  requires_crating: boolean;
}

const INITIAL_FORM: IntakeFormData = {
  artwork_title: '',
  artwork_medium: '',
  artwork_dimensions: '',
  special_requirements: '',
  artist_statement: '',
  insurance_value_usd: '',
  fragile: false,
  requires_crating: false,
};

export default function IntakeFormPage() {
  const { bookingId } = useParams<{ bookingId: string }>();
  const router = useRouter();

  const [booking, setBooking] = useState<ChromaBookingDTO | null>(null);
  const [form, setForm] = useState<IntakeFormData>(INITIAL_FORM);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  useEffect(() => {
    if (!bookingId) return;

    request<ChromaBookingDTO>(`/chroma/booking/bookings/${bookingId}`)
      .then((res) => {
        if (res && res.booking_id) {
          setBooking(res);
          if (res.intake) {
            const i = res.intake;
            setForm({
              artwork_title: i.artwork_title || '',
              artwork_medium: i.artwork_medium || '',
              artwork_dimensions: i.artwork_dimensions || '',
              special_requirements: i.special_requirements || '',
              artist_statement: i.artist_statement || '',
              insurance_value_usd: i.insurance_value_usd ? String(i.insurance_value_usd) : '',
              fragile: i.fragile ?? false,
              requires_crating: i.requires_crating ?? false,
            });
          }
        } else {
          setError('Booking not found');
        }
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, [bookingId]);

  const updateField = useCallback((field: keyof IntakeFormData, value: string | boolean) => {
    setForm((prev) => ({ ...prev, [field]: value }));
  }, []);

  const handleSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bookingId) return;

    if (!form.artwork_title.trim()) {
      setError('Artwork title is required');
      return;
    }

    setSubmitting(true);
    setError(null);

    try {
      await request<{ booking: ChromaBookingDTO }>(
        `/chroma/booking/bookings/${bookingId}/intake`,
        {
          method: 'POST',
          body: {
            artwork_title: form.artwork_title.trim(),
            artwork_medium: form.artwork_medium.trim() || undefined,
            artwork_dimensions: form.artwork_dimensions.trim() || undefined,
            special_requirements: form.special_requirements.trim() || undefined,
            artist_statement: form.artist_statement.trim() || undefined,
            insurance_value_usd: form.insurance_value_usd ? Number(form.insurance_value_usd) : undefined,
            fragile: form.fragile,
            requires_crating: form.requires_crating,
          },
        },
      );

      setSuccess(true);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }, [bookingId, form]);

  if (loading) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6 space-y-6 animate-pulse">
        <div className="h-6 w-48 bg-arc-bg-3 rounded" />
        <div className="space-y-4">
          {[...Array(5)].map((_, i) => (
            <div key={i} className="h-16 bg-arc-bg-3 rounded-[var(--arc-radius-card)]" />
          ))}
        </div>
      </div>
    );
  }

  if (success) {
    return (
      <div className="mx-auto max-w-lg px-4 py-20 text-center space-y-6">
        <div className="inline-flex items-center justify-center w-16 h-16 rounded-full bg-arc-success/10 border border-arc-success/30">
          <svg className="w-8 h-8 text-arc-success" fill="none" viewBox="0 0 24 24" strokeWidth={2} stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
          </svg>
        </div>
        <div>
          <h1 className="text-2xl font-bold text-arc-text-1 font-display tracking-tight">
            Intake Complete
          </h1>
          <p className="text-sm text-arc-text-3 mt-2">
            Your artwork details have been submitted. Our team will review them before your session.
          </p>
        </div>
        <div className="space-y-3">
          <Link
            href="/support#preparation"
            className="w-full py-3 rounded-[var(--arc-radius-button)] text-sm font-semibold bg-gradient-to-r from-[#00b4d8] to-[#0077b6] text-white hover:from-[#0096b7] hover:to-[#006399] transition-all text-center block"
          >
            View Session Preparation Guide
          </Link>
          <Link
            href="/book"
            className="w-full py-3 rounded-[var(--arc-radius-button)] text-sm font-medium border border-arc-border-1 text-arc-text-2 hover:bg-arc-bg-2 transition-colors text-center block"
          >
            Book Another Session
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-2xl px-4 py-16 sm:px-6 space-y-8">
      <header>
        <Link href="/book" className="text-xs text-arc-text-3 hover:text-[#00b4d8] transition-colors mb-2 inline-block">
          &larr; Back to services
        </Link>
        <h1 className="text-2xl font-bold text-arc-text-1 font-display tracking-tight">
          Artwork Intake Form
        </h1>
        <p className="text-sm text-arc-text-3 mt-1">
          Tell us about the artwork you&apos;re bringing to your capture session.
        </p>
      </header>

      {error && (
        <div className="px-4 py-3 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger">
          {error}
        </div>
      )}

      {booking?.status === 'intake_complete' && (
        <div className="px-4 py-3 rounded-[var(--arc-radius-card)] bg-[#00b4d8]/10 border border-[#00b4d8]/30 text-sm text-[#00b4d8]">
          Intake already submitted. You can update the details below.
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Artwork Title */}
        <div>
          <label className="block text-xs font-medium text-arc-text-2 mb-1.5">
            Artwork Title <span className="text-arc-danger">*</span>
          </label>
          <input
            type="text"
            value={form.artwork_title}
            onChange={(e) => updateField('artwork_title', e.target.value)}
            placeholder="e.g. Untitled #42"
            className="w-full px-3 py-2 bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-sm text-arc-text-1 placeholder:text-arc-text-3/50 focus:outline-none focus:border-[#00b4d8] focus:ring-1 focus:ring-[#00b4d8] transition-colors"
            required
          />
        </div>

        {/* Medium */}
        <div>
          <label className="block text-xs font-medium text-arc-text-2 mb-1.5">Medium</label>
          <input
            type="text"
            value={form.artwork_medium}
            onChange={(e) => updateField('artwork_medium', e.target.value)}
            placeholder="e.g. Oil on canvas, Bronze sculpture, Mixed media"
            className="w-full px-3 py-2 bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-sm text-arc-text-1 placeholder:text-arc-text-3/50 focus:outline-none focus:border-[#00b4d8] focus:ring-1 focus:ring-[#00b4d8] transition-colors"
          />
        </div>

        {/* Dimensions */}
        <div>
          <label className="block text-xs font-medium text-arc-text-2 mb-1.5">Dimensions</label>
          <input
            type="text"
            value={form.artwork_dimensions}
            onChange={(e) => updateField('artwork_dimensions', e.target.value)}
            placeholder='e.g. 24" x 36" x 2"'
            className="w-full px-3 py-2 bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-sm text-arc-text-1 placeholder:text-arc-text-3/50 focus:outline-none focus:border-[#00b4d8] focus:ring-1 focus:ring-[#00b4d8] transition-colors"
          />
        </div>

        {/* Special Requirements */}
        <div>
          <label className="block text-xs font-medium text-arc-text-2 mb-1.5">Special Requirements</label>
          <textarea
            value={form.special_requirements}
            onChange={(e) => updateField('special_requirements', e.target.value)}
            placeholder="e.g. Needs to be photographed from specific angles, UV-sensitive materials..."
            rows={3}
            className="w-full px-3 py-2 bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-sm text-arc-text-1 placeholder:text-arc-text-3/50 focus:outline-none focus:border-[#00b4d8] focus:ring-1 focus:ring-[#00b4d8] transition-colors resize-none"
          />
        </div>

        {/* Artist Statement */}
        <div>
          <label className="block text-xs font-medium text-arc-text-2 mb-1.5">Artist Statement</label>
          <textarea
            value={form.artist_statement}
            onChange={(e) => updateField('artist_statement', e.target.value)}
            placeholder="Brief description of the work for provenance documentation..."
            rows={3}
            className="w-full px-3 py-2 bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-sm text-arc-text-1 placeholder:text-arc-text-3/50 focus:outline-none focus:border-[#00b4d8] focus:ring-1 focus:ring-[#00b4d8] transition-colors resize-none"
          />
        </div>

        {/* Insurance Value */}
        <div>
          <label className="block text-xs font-medium text-arc-text-2 mb-1.5">Insurance Value (USD)</label>
          <input
            type="number"
            value={form.insurance_value_usd}
            onChange={(e) => updateField('insurance_value_usd', e.target.value)}
            placeholder="Estimated value for insurance coverage"
            min="0"
            step="1"
            className="w-full px-3 py-2 bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-sm text-arc-text-1 placeholder:text-arc-text-3/50 focus:outline-none focus:border-[#00b4d8] focus:ring-1 focus:ring-[#00b4d8] transition-colors"
          />
        </div>

        {/* Checkboxes */}
        <div className="space-y-3">
          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={form.fragile}
              onChange={(e) => updateField('fragile', e.target.checked)}
              className="w-4 h-4 rounded border-arc-border-1 bg-arc-bg-2 accent-[#00b4d8]"
            />
            <div>
              <p className="text-sm text-arc-text-2">Fragile artwork</p>
              <p className="text-xs text-arc-text-3">Requires extra care during handling</p>
            </div>
          </label>

          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={form.requires_crating}
              onChange={(e) => updateField('requires_crating', e.target.checked)}
              className="w-4 h-4 rounded border-arc-border-1 bg-arc-bg-2 accent-[#00b4d8]"
            />
            <div>
              <p className="text-sm text-arc-text-2">Requires crating</p>
              <p className="text-xs text-arc-text-3">Artwork needs professional crating for transport</p>
            </div>
          </label>
        </div>

        {/* Submit */}
        <button
          type="submit"
          disabled={submitting}
          className="w-full py-3 rounded-[var(--arc-radius-button)] text-sm font-semibold transition-all disabled:opacity-50 bg-gradient-to-r from-[#00b4d8] to-[#0077b6] text-white hover:from-[#0096b7] hover:to-[#006399]"
        >
          {submitting ? 'Submitting...' : 'Submit Intake Form'}
        </button>
      </form>
    </div>
  );
}
