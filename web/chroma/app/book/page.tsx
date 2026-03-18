/**
 * Book Session — Service Catalog (Public Storefront)
 *
 * Displays available Chroma capture services with pricing and session types.
 * Each service has a "Book Now" CTA that navigates to the calendar picker.
 */

'use client';

import { useState, useEffect } from 'react';
import Link from 'next/link';
import { api, configureApi } from '@arc/shared/lib/api-client';
import type { ChromaServiceDTO } from '@arc/shared/lib/types';
import { SectionHeading } from '../../components/SectionHeading';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

const SESSION_TYPE_LABELS: Record<string, { label: string; accent: string }> = {
  museum_grade: { label: 'Museum Grade', accent: 'text-arc-gold-1 bg-arc-gold-1/10 border-arc-gold-1/30' },
  standard: { label: 'Standard', accent: 'text-[#00b4d8] bg-[#00b4d8]/10 border-[#00b4d8]/30' },
  quick_scan: { label: 'Quick Scan', accent: 'text-arc-success bg-arc-success/10 border-arc-success/30' },
};

function formatPrice(cents: number): string {
  return `$${(cents / 100).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
}

export default function BookSessionPage() {
  const [services, setServices] = useState<ChromaServiceDTO[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.chroma.listBookingServices()
      .then((res) => {
        setServices(res.services ?? []);
      })
      .catch((err: any) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6 lg:px-8">
      <SectionHeading
        title="Book a Capture Session"
        subtitle="Choose a capture service to photograph and digitize your artwork. Select a service to view available time slots."
      />

      {error && (
        <div className="mt-8 px-4 py-3 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger">
          {error}
        </div>
      )}

      {loading ? (
        <div className="mt-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 animate-pulse">
          {[...Array(3)].map((_, i) => (
            <div key={i} className="h-64 bg-arc-bg-3 rounded-[var(--arc-radius-card)]" />
          ))}
        </div>
      ) : services.length === 0 ? (
        <div className="text-center py-16">
          <p className="text-arc-text-3 text-sm">No capture services available at this time.</p>
        </div>
      ) : (
        <div className="mt-12 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {services.map((service) => {
            const typeInfo = SESSION_TYPE_LABELS[service.session_type] || SESSION_TYPE_LABELS.standard;
            return (
              <div
                key={service.service_id}
                className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-6 flex flex-col hover:border-arc-border-2 hover:shadow-[var(--arc-shadow-card)] transition-all"
              >
                {/* Type badge */}
                <span className={`inline-flex self-start items-center rounded-[var(--arc-radius-pill)] border px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-widest ${typeInfo.accent}`}>
                  {typeInfo.label}
                </span>

                {/* Title + description */}
                <h2 className="mt-3 text-lg font-semibold text-arc-text-1 font-display">{service.name}</h2>
                {service.description && (
                  <p className="mt-1.5 text-sm text-arc-text-3 line-clamp-2">{service.description}</p>
                )}

                {/* Details */}
                <div className="mt-4 space-y-1.5 text-xs text-arc-text-3">
                  <div className="flex items-center gap-2">
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                    <span>{service.duration_minutes} minutes</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <svg className="w-3.5 h-3.5" fill="none" viewBox="0 0 24 24" strokeWidth="1.5" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" d="M2.25 15.75l5.159-5.159a2.25 2.25 0 013.182 0l5.159 5.159m-1.5-1.5l1.409-1.409a2.25 2.25 0 013.182 0l2.909 2.909M3.75 21h16.5A2.25 2.25 0 0022.5 18.75V5.25A2.25 2.25 0 0020.25 3H3.75A2.25 2.25 0 001.5 5.25v13.5A2.25 2.25 0 003.75 21z" /></svg>
                    <span>Up to {service.max_artworks} artwork{service.max_artworks > 1 ? 's' : ''}</span>
                  </div>
                </div>

                {/* Price + CTA */}
                <div className="mt-auto pt-5 flex items-end justify-between">
                  <p className="text-2xl font-mono font-semibold text-[#00b4d8]">
                    {formatPrice(service.price_cents)}
                  </p>
                  <Link
                    href={`/book/${service.service_id}`}
                    className="px-4 py-2 text-sm font-semibold rounded-[var(--arc-radius-button)] bg-gradient-to-r from-[#00b4d8] to-[#0077b6] text-white hover:from-[#0096b7] hover:to-[#006399] transition-all"
                  >
                    Book Now
                  </Link>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
