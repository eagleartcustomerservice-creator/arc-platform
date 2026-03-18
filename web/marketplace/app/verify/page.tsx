/**
 * Verification Page — Certificate + Asset Passport
 *
 * Supports two verification modes:
 *   - ?cert=CERT-NUMBER  → certificate verification (existing)
 *   - ?asset_id=UUID     → asset passport verification (new)
 *   - No params          → dual-mode search form
 */

'use client';

import { Suspense, useEffect, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import Link from 'next/link';
import { api, request, configureApi } from '@arc/shared/lib/api-client';
import { UtilityTimeline } from '@arc/shared/components/UtilityTimeline';
import type { CertificateVerification, AssetPassportDTO } from '@arc/shared/lib/types';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

/* ── Trust Styles ─────────────────────────────────────────────── */

const TRUST_STYLES: Record<string, { bg: string; text: string; label: string }> = {
  CHROMA_CAPTURED: { bg: 'bg-arc-gold-dim border-arc-gold-border', text: 'text-arc-gold-1', label: 'Chroma Captured' },
  ARTIST_VERIFIED: { bg: 'bg-arc-success-dim border-arc-success/25', text: 'text-arc-success', label: 'Artist Verified' },
  UNVERIFIED: { bg: 'bg-arc-bg-3 border-arc-border-1', text: 'text-arc-text-3', label: 'Unverified' },
};

/* ── Inner View ───────────────────────────────────────────────── */

function VerifyView() {
  const params = useSearchParams();
  const certParam = params.get('cert') || '';
  const assetParam = params.get('asset_id') || '';

  // Determine initial mode from URL params
  const initialMode = assetParam ? 'asset' : 'cert';

  const [mode, setMode] = useState<'cert' | 'asset'>(initialMode);
  const [certNumber, setCertNumber] = useState(certParam);
  const [assetId, setAssetId] = useState(assetParam);

  // Certificate state
  const [certResult, setCertResult] = useState<CertificateVerification | null>(null);
  const [certLoading, setCertLoading] = useState(false);
  const [certError, setCertError] = useState<string | null>(null);

  // Passport state
  const [passport, setPassport] = useState<AssetPassportDTO | null>(null);
  const [passportLoading, setPassportLoading] = useState(false);
  const [passportError, setPassportError] = useState<string | null>(null);

  /* ── Auto-verify from URL params ───────────── */

  useEffect(() => {
    if (certParam) {
      setCertNumber(certParam);
      setMode('cert');
      verifyCertificate(certParam);
    }

  }, [certParam]);

  useEffect(() => {
    if (assetParam) {
      setAssetId(assetParam);
      setMode('asset');
      verifyAsset(assetParam);
    }

  }, [assetParam]);

  /* ── Verify actions ────────────────────────── */

  async function verifyCertificate(certNum: string) {
    if (!certNum.trim()) return;
    setCertLoading(true);
    setCertError(null);
    setCertResult(null);
    try {
      const data = await api.verifyCertificate(certNum.trim());
      setCertResult(data);
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '';
      setCertError(!message || message.toLowerCase() === 'failed to fetch'
        ? 'Verification error. Please try again.'
        : message);
    } finally {
      setCertLoading(false);
    }
  }

  async function verifyAsset(id: string) {
    if (!id.trim()) return;
    setPassportLoading(true);
    setPassportError(null);
    setPassport(null);
    try {
      const res = await request<{ ok: boolean; data: AssetPassportDTO }>(
        `/arc/assets/${encodeURIComponent(id.trim())}/passport/public`,
        { public: true },
      );
      if (res.ok && res.data) setPassport(res.data);
      else setPassportError('Passport not found for this asset.');
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : '';
      setPassportError(!message || message.toLowerCase() === 'failed to fetch'
        ? 'Verification error. Please try again.'
        : message);
    } finally {
      setPassportLoading(false);
    }
  }

  function handleCertSubmit(e: React.FormEvent) {
    e.preventDefault();
    verifyCertificate(certNumber);
  }

  function handleAssetSubmit(e: React.FormEvent) {
    e.preventDefault();
    verifyAsset(assetId);
  }

  return (
    <div className="max-w-2xl mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-16">
      {/* Header */}
      <div className="text-center mb-12">
        <div className="w-14 h-14 mx-auto mb-5 rounded-full bg-arc-gold-dim border border-arc-gold-border flex items-center justify-center">
          <svg className="w-7 h-7 text-arc-gold-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
          </svg>
        </div>
        <h1 className="font-display text-3xl font-bold text-arc-text-1 tracking-tight mb-2">
          Verify Authenticity
        </h1>
        <p className="text-sm text-arc-text-2 max-w-md mx-auto">
          Verify an artwork&apos;s authenticity by certificate number or asset passport ID.
        </p>
      </div>

      {/* Mode Tabs */}
      <div className="flex border-b border-arc-border-1 mb-8">
        <button
          type="button"
          onClick={() => setMode('cert')}
          className={`flex-1 px-4 py-3 text-sm font-semibold transition-colors ${
            mode === 'cert'
              ? 'text-arc-gold-1 border-b-2 border-arc-gold-1'
              : 'text-arc-text-3 hover:text-arc-text-2'
          }`}
        >
          By Certificate
        </button>
        <button
          type="button"
          onClick={() => setMode('asset')}
          className={`flex-1 px-4 py-3 text-sm font-semibold transition-colors ${
            mode === 'asset'
              ? 'text-arc-gold-1 border-b-2 border-arc-gold-1'
              : 'text-arc-text-3 hover:text-arc-text-2'
          }`}
        >
          By Asset ID
        </button>
      </div>

      {/* Certificate Form */}
      {mode === 'cert' && (
        <>
          <form onSubmit={handleCertSubmit} className="mb-10">
            <div className="flex gap-3">
              <input
                type="text"
                value={certNumber}
                onChange={(e) => setCertNumber(e.target.value)}
                placeholder="ARC-CERT-XXXXXXXXX"
                className="flex-1 px-4 py-3 text-sm bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none font-mono transition-colors"
              />
              <button
                type="submit"
                disabled={certLoading || !certNumber.trim()}
                className="px-6 py-3 bg-arc-gold-1 text-arc-black text-sm font-semibold rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 disabled:opacity-40 transition-all shadow-gold-glow arc-glint"
              >
                {certLoading ? 'Verifying...' : 'Verify'}
              </button>
            </div>
          </form>

          {/* Certificate Error */}
          {certError && (
            <div className="p-5 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-center mb-8">
              <svg className="w-8 h-8 text-arc-danger mx-auto mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M6 18L18 6M6 6l12 12" />
              </svg>
              <p className="text-sm text-arc-danger font-medium mb-1">Verification Error</p>
              <p className="text-xs text-arc-text-3">{certError}</p>
            </div>
          )}

          {/* Certificate Result */}
          {certResult && (
            <div className="bg-arc-bg-2 border border-arc-gold-border rounded-[var(--arc-radius-panel)] overflow-hidden arc-vault">
              <div className="px-6 py-5 border-b border-arc-border-1 flex items-center gap-3 bg-arc-gold-dim/30">
                <div className="w-10 h-10 rounded-full bg-arc-success-dim border border-arc-success/30 flex items-center justify-center">
                  <svg className="w-5 h-5 text-arc-success" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                </div>
                <div>
                  <p className="text-sm font-semibold text-arc-gold-1">Certificate Verified</p>
                  <p className="text-xs text-arc-text-3">This artwork is authenticated by ARC</p>
                </div>
              </div>
              <div className="p-6 space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-0.5">Certificate</p>
                    <p className="text-sm text-arc-text-1 font-mono">{certResult.certificate?.certificate_number || certNumber}</p>
                  </div>
                  <div>
                    <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-0.5">Fidelity Score</p>
                    <p className="text-sm text-arc-gold-1 font-mono font-semibold">
                      {certResult.certificate?.fidelity_score ? `${certResult.certificate.fidelity_score}%` : '\u2014'}
                    </p>
                  </div>
                  <div>
                    <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-0.5">Precision Level</p>
                    <p className="text-sm text-arc-text-1">{certResult.certificate?.precision_level || '\u2014'}</p>
                  </div>
                  <div>
                    <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-0.5">Certified Date</p>
                    <p className="text-sm text-arc-text-1">
                      {certResult.certificate?.certification_date
                        ? new Date(certResult.certificate.certification_date).toLocaleDateString()
                        : '\u2014'}
                    </p>
                  </div>
                </div>
                {certResult.certificate?.master_id && (
                  <div className="pt-3 border-t border-arc-border-1">
                    <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-0.5">Master Asset</p>
                    <p className="text-xs text-arc-text-2 font-mono">{certResult.certificate.master_id}</p>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {/* Asset Passport Form */}
      {mode === 'asset' && (
        <>
          <form onSubmit={handleAssetSubmit} className="mb-10">
            <div className="flex gap-3">
              <input
                type="text"
                value={assetId}
                onChange={(e) => setAssetId(e.target.value)}
                placeholder="Asset ID (UUID)"
                className="flex-1 px-4 py-3 text-sm bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none font-mono transition-colors"
              />
              <button
                type="submit"
                disabled={passportLoading || !assetId.trim()}
                className="px-6 py-3 bg-arc-gold-1 text-arc-black text-sm font-semibold rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 disabled:opacity-40 transition-all shadow-gold-glow arc-glint"
              >
                {passportLoading ? 'Verifying...' : 'Verify'}
              </button>
            </div>
          </form>

          {/* Passport Error */}
          {passportError && (
            <div className="p-5 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-center mb-8">
              <svg className="w-8 h-8 text-arc-danger mx-auto mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M6 18L18 6M6 6l12 12" />
              </svg>
              <p className="text-sm text-arc-danger font-medium mb-1">Verification Error</p>
              <p className="text-xs text-arc-text-3">{passportError}</p>
            </div>
          )}

          {/* Passport Verification Card */}
          {passport && (
            <div className="bg-arc-bg-2 border border-arc-gold-border rounded-[var(--arc-radius-panel)] overflow-hidden arc-vault">
              {/* Verified Header */}
              <div className="px-6 py-5 border-b border-arc-border-1 flex items-center gap-3 bg-arc-gold-dim/30">
                <div className="w-10 h-10 rounded-full bg-arc-success-dim border border-arc-success/30 flex items-center justify-center">
                  <svg className="w-5 h-5 text-arc-success" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                </div>
                <div className="flex-1">
                  <p className="text-sm font-semibold text-arc-gold-1">Asset Verified</p>
                  <p className="text-xs text-arc-text-3">Authenticated by the ARC Trust Framework</p>
                </div>
                {(() => {
                  const ts = TRUST_STYLES[passport.trust.provenance_class] || TRUST_STYLES.UNVERIFIED;
                  return (
                    <span className={`px-3 py-1 rounded-[var(--arc-radius-pill)] border text-xs font-bold ${ts.bg} ${ts.text}`}>
                      {ts.label}
                    </span>
                  );
                })()}
              </div>

              {/* Asset Info */}
              <div className="p-6 space-y-5">
                <div>
                  <h2 className="text-xl font-bold text-arc-text-1">{passport.asset.title}</h2>
                  {passport.asset.artist && (
                    <p className="text-sm text-arc-text-2 mt-1">by {passport.asset.artist.display_name}</p>
                  )}
                </div>

                {/* Rights Availability */}
                <div>
                  <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-2">Rights Availability</p>
                  <div className="flex gap-3">
                    {[
                      { label: 'Print', available: passport.rights.availability.can_print },
                      { label: 'License', available: passport.rights.availability.can_license },
                      { label: 'Mint', available: passport.rights.availability.can_mint },
                    ].map((r) => (
                      <div
                        key={r.label}
                        className={`flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--arc-radius-pill)] border text-xs font-semibold ${
                          r.available
                            ? 'border-arc-success/25 bg-arc-success-dim text-arc-success'
                            : 'border-arc-border-1 bg-arc-bg-3 text-arc-text-3'
                        }`}
                      >
                        {r.available ? (
                          <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                          </svg>
                        ) : (
                          <span>\u2014</span>
                        )}
                        {r.label}
                      </div>
                    ))}
                  </div>
                </div>

                {/* Compact Utility Timeline */}
                {(passport.utility.now.length > 0 || passport.utility.next_unlock || passport.utility.timeline.length > 0) && (
                  <div>
                    <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-2">Utility</p>
                    <UtilityTimeline
                      utility={passport.utility}
                      rights={passport.rights}
                      variant="compact"
                      showActions={false}
                      assetId={assetId}
                    />
                  </div>
                )}

                {/* View Full Passport */}
                <div className="pt-3 border-t border-arc-border-1">
                  <Link
                    href={`/passport?asset_id=${encodeURIComponent(assetId)}`}
                    className="inline-flex items-center gap-2 text-sm font-semibold text-arc-gold-1 hover:underline"
                  >
                    View Full Passport
                    <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
                    </svg>
                  </Link>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* ── Page Export ───────────────────────────────────────────────── */

export default function VerifyPage() {
  return (
    <Suspense fallback={<VerifyLoadingFallback />}>
      <VerifyView />
    </Suspense>
  );
}

function VerifyLoadingFallback() {
  return (
    <div className="max-w-2xl mx-auto px-[var(--arc-page-x)] lg:px-[var(--arc-page-x-lg)] py-16">
      <div className="text-center">
        <svg className="animate-spin h-8 w-8 mx-auto" viewBox="0 0 24 24" fill="none">
          <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2, #333)" strokeWidth="3" />
          <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="var(--arc-gold-1, #c5a44e)" strokeWidth="3" strokeLinecap="round" />
        </svg>
      </div>
    </div>
  );
}
