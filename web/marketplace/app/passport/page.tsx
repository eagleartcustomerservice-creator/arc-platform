/**
 * Public Asset Passport Viewer
 *
 * URL: /passport?asset_id=XXX
 * No auth required — fetches the redacted public passport.
 */

'use client';

import { useSearchParams, useRouter } from 'next/navigation';
import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { request, configureApi } from '@arc/shared/lib/api-client';
import { UtilityTimeline } from '@arc/shared/components/UtilityTimeline';
import type { AssetPassportDTO } from '@arc/shared/lib/types';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

/* ── Trust Badge ──────────────────────────────────────────────── */

const TRUST_STYLES: Record<string, { bg: string; text: string; label: string }> = {
  CHROMA_CAPTURED: { bg: 'bg-arc-gold-dim border-arc-gold-border', text: 'text-arc-gold-1', label: 'Chroma Captured' },
  ARTIST_VERIFIED: { bg: 'bg-arc-success-dim border-arc-success/25', text: 'text-arc-success', label: 'Artist Verified' },
  UNVERIFIED: { bg: 'bg-arc-bg-3 border-arc-border-1', text: 'text-arc-text-3', label: 'Unverified' },
};

/* ── Passport View ────────────────────────────────────────────── */

function PassportView() {
  const params = useSearchParams();
  const assetId = params.get('asset_id') || '';
  const [passport, setPassport] = useState<AssetPassportDTO | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const shareUrl = typeof window !== 'undefined'
    ? `${window.location.origin}/verify?asset_id=${encodeURIComponent(assetId)}`
    : '';

  const copyShareLink = useCallback(() => {
    if (!shareUrl) return;
    navigator.clipboard.writeText(shareUrl).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  }, [shareUrl]);

  useEffect(() => {
    if (!assetId) {
      setLoading(false);
      return;
    }
    request<{ ok: boolean; data: AssetPassportDTO }>(
      `/arc/assets/${encodeURIComponent(assetId)}/passport/public`,
      { public: true },
    )
      .then((res) => {
        if (res.ok && res.data) setPassport(res.data);
        else setError('Passport not found');
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load passport'))
      .finally(() => setLoading(false));
  }, [assetId]);

  const router = useRouter();
  const [searchId, setSearchId] = useState('');

  if (!assetId) {
    return (
      <div className="min-h-screen" style={{ background: 'var(--arc-bg-1, #0f0f0f)', color: 'var(--arc-text-1, #e5e5e5)' }}>
        <div className="max-w-2xl mx-auto px-6 py-20">
          {/* Header */}
          <div className="text-center mb-12">
            <div
              className="w-16 h-16 mx-auto mb-5 rounded-full flex items-center justify-center border"
              style={{ background: 'rgba(214,177,94,0.1)', borderColor: 'var(--arc-gold-border, #665830)' }}
            >
              <svg className="w-8 h-8" style={{ color: 'var(--arc-gold-1, #c5a44e)' }} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12.75L11.25 15 15 9.75m-3-7.036A11.959 11.959 0 013.598 6 11.99 11.99 0 003 9.749c0 5.592 3.824 10.29 9 11.623 5.176-1.332 9-6.03 9-11.622 0-1.31-.21-2.571-.598-3.751h-.152c-3.196 0-6.1-1.248-8.25-3.285z" />
              </svg>
            </div>
            <h1 className="text-3xl font-bold tracking-tight mb-2">Asset Passport</h1>
            <p className="text-sm" style={{ color: 'var(--arc-text-2, #bbb)' }}>
              Look up the full provenance, rights, and utility timeline for any ARC-authenticated artwork.
            </p>
          </div>

          {/* Search form */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (searchId.trim()) {
                router.push(`/passport?asset_id=${encodeURIComponent(searchId.trim())}`);
              }
            }}
            className="mb-10"
          >
            <div className="flex gap-3">
              <input
                type="text"
                value={searchId}
                onChange={(e) => setSearchId(e.target.value)}
                placeholder="Enter Asset ID"
                className="flex-1 px-4 py-3 text-sm rounded-[var(--arc-radius-button)] border font-mono transition-colors"
                style={{
                  background: 'var(--arc-bg-2, #1a1a1a)',
                  borderColor: 'var(--arc-border-1, #222)',
                  color: 'var(--arc-text-1, #e5e5e5)',
                }}
              />
              <button
                type="submit"
                disabled={!searchId.trim()}
                className="px-6 py-3 rounded-[var(--arc-radius-button)] text-sm font-semibold disabled:opacity-40 transition-all"
                style={{ background: 'var(--arc-gold-1, #c5a44e)', color: 'var(--arc-bg-1, #0f0f0f)' }}
              >
                Look Up
              </button>
            </div>
          </form>

          {/* Quick links */}
          <div className="text-center space-y-3">
            <p className="text-xs" style={{ color: 'var(--arc-text-3, #888)' }}>or</p>
            <div className="flex items-center justify-center gap-4">
              <Link
                href="/verify"
                className="text-sm font-semibold hover:underline"
                style={{ color: 'var(--arc-gold-1, #c5a44e)' }}
              >
                Verify Authenticity
              </Link>
              <span style={{ color: 'var(--arc-border-2, #333)' }}>|</span>
              <Link
                href="/collection"
                className="text-sm font-semibold hover:underline"
                style={{ color: 'var(--arc-gold-1, #c5a44e)' }}
              >
                My Collection
              </Link>
              <span style={{ color: 'var(--arc-border-2, #333)' }}>|</span>
              <Link
                href="/shop"
                className="text-sm font-semibold hover:underline"
                style={{ color: 'var(--arc-gold-1, #c5a44e)' }}
              >
                Browse Shop
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'var(--arc-bg-1, #0f0f0f)' }}>
        <svg className="animate-spin h-8 w-8" viewBox="0 0 24 24" fill="none">
          <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2, #333)" strokeWidth="3" />
          <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="var(--arc-gold-1, #c5a44e)" strokeWidth="3" strokeLinecap="round" />
        </svg>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen flex items-center justify-center" style={{ background: 'var(--arc-bg-1, #0f0f0f)' }}>
        <div className="text-center">
          <div className="text-5xl mb-4">⚠️</div>
          <p style={{ color: 'var(--arc-danger, #ef4444)' }} className="text-lg font-semibold">{error}</p>
          <Link href="/shop" className="mt-4 inline-block px-6 py-2 rounded-[var(--arc-radius-button)] text-sm font-semibold" style={{ background: 'var(--arc-gold-1, #c5a44e)', color: 'var(--arc-bg-1, #0f0f0f)' }}>
            Back to Shop
          </Link>
        </div>
      </div>
    );
  }

  if (!passport) return null;

  const trustStyle = TRUST_STYLES[passport.trust.provenance_class] || TRUST_STYLES.UNVERIFIED;

  return (
    <div className="min-h-screen" style={{ background: 'var(--arc-bg-1, #0f0f0f)', color: 'var(--arc-text-1, #e5e5e5)' }}>
      {/* Header */}
      <div className="border-b" style={{ borderColor: 'var(--arc-border-1, #222)' }}>
        <div className="max-w-4xl mx-auto px-6 py-8">
          <div className="flex items-center gap-3 mb-4">
            <Link href="/shop" className="text-sm hover:underline" style={{ color: 'var(--arc-text-3, #888)' }}>
              ← Back to Shop
            </Link>
          </div>
          <div className="flex items-start justify-between">
            <div>
              <div className="text-xs font-mono mb-1" style={{ color: 'var(--arc-text-3, #888)' }}>
                ARC Passport v{passport.passport_version}
              </div>
              <h1 className="text-3xl font-bold">{passport.asset.title}</h1>
              {passport.asset.artist && (
                <p className="mt-1" style={{ color: 'var(--arc-text-2, #bbb)' }}>
                  by {passport.asset.artist.display_name}
                </p>
              )}
            </div>
            <div className={`px-4 py-2 rounded-[var(--arc-radius-button)] border text-sm font-bold ${trustStyle.bg} ${trustStyle.text}`}>
              {trustStyle.label}
            </div>
          </div>
        </div>
      </div>

      {/* Share Bar */}
      <div className="border-b" style={{ borderColor: 'var(--arc-border-1, #222)' }}>
        <div className="max-w-4xl mx-auto px-6 py-3 flex items-center justify-between">
          <span className="text-xs font-medium" style={{ color: 'var(--arc-text-3, #888)' }}>
            Share this passport for instant verification
          </span>
          <button
            type="button"
            onClick={copyShareLink}
            className="inline-flex items-center gap-2 px-4 py-1.5 rounded-[var(--arc-radius-button)] border text-xs font-semibold transition-all"
            style={{
              borderColor: copied ? 'var(--arc-success, #22c55e)' : 'var(--arc-border-2, #333)',
              color: copied ? 'var(--arc-success, #22c55e)' : 'var(--arc-text-2, #bbb)',
              background: copied ? 'rgba(34, 197, 94, 0.1)' : 'transparent',
            }}
          >
            {copied ? (
              <>
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                </svg>
                Copied!
              </>
            ) : (
              <>
                <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1" />
                </svg>
                Copy Verify Link
              </>
            )}
          </button>
        </div>
      </div>

      <div className="max-w-4xl mx-auto px-6 py-8 space-y-10">
        {/* Availability */}
        <section>
          <h2 className="text-sm font-bold uppercase tracking-wide mb-4" style={{ color: 'var(--arc-text-3, #888)' }}>
            Rights Availability
          </h2>
          <div className="flex gap-4">
            {[
              { label: 'Print', available: passport.rights.availability.can_print },
              { label: 'License', available: passport.rights.availability.can_license },
              { label: 'Mint', available: passport.rights.availability.can_mint },
            ].map((r) => (
              <div
                key={r.label}
                className="px-6 py-3 rounded-[var(--arc-radius-button)] border text-center"
                style={{
                  borderColor: r.available ? 'var(--arc-success, #22c55e)' : 'var(--arc-border-1, #222)',
                  background: r.available ? 'rgba(34, 197, 94, 0.1)' : 'var(--arc-bg-2, #1a1a1a)',
                }}
              >
                <div className="text-lg font-bold" style={{ color: r.available ? 'var(--arc-success, #22c55e)' : 'var(--arc-text-3, #888)' }}>
                  {r.available ? '✓' : '—'}
                </div>
                <div className="text-xs mt-1" style={{ color: 'var(--arc-text-2, #bbb)' }}>{r.label}</div>
              </div>
            ))}
          </div>
        </section>

        {/* Utility Timeline — live countdown + milestone timeline + action buttons */}
        <section>
          <h2 className="text-sm font-bold uppercase tracking-wide mb-4" style={{ color: 'var(--arc-text-3, #888)' }}>
            Utility Timeline
          </h2>
          <UtilityTimeline
            utility={passport.utility}
            rights={passport.rights}
            variant="full"
            showActions={true}
            assetId={assetId}
          />
        </section>

        {/* Commerce SKUs */}
        {passport.commerce.skus.length > 0 && (
          <section>
            <h2 className="text-sm font-bold uppercase tracking-wide mb-4" style={{ color: 'var(--arc-text-3, #888)' }}>
              Available SKUs
            </h2>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
              {passport.commerce.skus.map((sku, i) => (
                <div
                  key={i}
                  className="rounded-[var(--arc-radius-button)] p-3 border"
                  style={{ background: 'var(--arc-bg-2, #1a1a1a)', borderColor: 'var(--arc-border-1, #222)' }}
                >
                  <div className="text-sm font-semibold">{sku.sku_code}</div>
                  <div className="text-xs mt-1" style={{ color: 'var(--arc-text-3, #888)' }}>
                    {sku.media_family} &middot; {sku.size}
                  </div>
                  {sku.price_usd !== null && (
                    <div className="font-bold mt-2" style={{ color: 'var(--arc-gold-1, #c5a44e)' }}>
                      ${sku.price_usd.toFixed(2)}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Derivatives */}
        {(passport.derivatives.print_ready.length > 0 || passport.derivatives.previews.length > 0) && (
          <section>
            <h2 className="text-sm font-bold uppercase tracking-wide mb-4" style={{ color: 'var(--arc-text-3, #888)' }}>
              Derivatives
            </h2>
            <div className="flex flex-wrap gap-2">
              {passport.derivatives.print_ready.map((d) => (
                <span
                  key={d.derivative_id}
                  className="px-3 py-1 rounded text-xs font-semibold border"
                  style={{ borderColor: 'var(--arc-success, #22c55e)', color: 'var(--arc-success, #22c55e)' }}
                >
                  Print: {d.format} ({d.size_class})
                </span>
              ))}
              {passport.derivatives.previews.map((d) => (
                <span
                  key={d.derivative_id}
                  className="px-3 py-1 rounded text-xs font-semibold border"
                  style={{ borderColor: 'var(--arc-border-2, #333)', color: 'var(--arc-text-2, #bbb)' }}
                >
                  Preview: {d.format}
                </span>
              ))}
            </div>
          </section>
        )}
      </div>

      {/* Footer */}
      <div className="border-t mt-12 py-8 text-center" style={{ borderColor: 'var(--arc-border-1, #222)' }}>
        <p className="text-xs" style={{ color: 'var(--arc-text-3, #888)' }}>
          ARC Asset Passport &middot; Verified by the ARC Trust Framework
        </p>
      </div>
    </div>
  );
}

/* ── Page Export ───────────────────────────────────────────────── */

export default function PassportPage() {
  return (
    <Suspense fallback={<PassportLoadingFallback />}>
      <PassportView />
    </Suspense>
  );
}

function PassportLoadingFallback() {
  return (
    <div className="min-h-screen flex items-center justify-center" style={{ background: 'var(--arc-bg-1, #0f0f0f)' }}>
      <svg className="animate-spin h-8 w-8" viewBox="0 0 24 24" fill="none">
        <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2, #333)" strokeWidth="3" />
        <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="var(--arc-gold-1, #c5a44e)" strokeWidth="3" strokeLinecap="round" />
      </svg>
    </div>
  );
}
