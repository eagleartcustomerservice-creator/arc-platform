'use client';

import { useState, type FormEvent } from 'react';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000';

interface VerificationResult {
  found: boolean;
  status: string;
  entity_type: string | null;
  entity_id: string | null;
  public_ref: string | null;
  title: string | null;
  artist: string | null;
  medium: string | null;
  year: string | null;
  evidence_trail: Array<{ type: string; description: string; hash: string | null; timestamp: string; verified: boolean }>;
  provenance_chain: Array<{ event_type: string; description: string; actor: string | null; timestamp: string; signature: string | null; anchoring_tx: string | null }>;
  confidence: { overall: number; capture_integrity: number; provenance_depth: number; rights_clarity: number; chain_anchoring: number };
  asset_hash: string | null;
  verification_hash: string;
  summary: string;
  what_this_means: string;
}

const STATUS_STYLES: Record<string, { bg: string; border: string; text: string; label: string }> = {
  verified: { bg: 'bg-arc-success-dim', border: 'border-arc-success/30', text: 'text-[#2D8A5E]', label: 'Verified' },
  revoked: { bg: 'bg-arc-danger-dim', border: 'border-arc-danger/30', text: 'text-arc-danger', label: 'Revoked' },
  pending: { bg: 'bg-arc-warning-dim', border: 'border-arc-warning/30', text: 'text-arc-warning', label: 'Pending' },
  disputed: { bg: 'bg-arc-warning-dim', border: 'border-arc-warning/30', text: 'text-arc-warning', label: 'Disputed' },
  expired: { bg: 'bg-arc-info-dim', border: 'border-arc-info/30', text: 'text-arc-info', label: 'Expired' },
  not_found: { bg: 'bg-arc-bg-3', border: 'border-arc-border-2', text: 'text-arc-text-3', label: 'Not Found' },
};

export default function VerifyPage() {
  const [identifier, setIdentifier] = useState('');
  const [result, setResult] = useState<VerificationResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleVerify(e: FormEvent) {
    e.preventDefault();
    if (!identifier.trim()) return;

    setLoading(true);
    setError(null);
    setResult(null);

    try {
      const res = await fetch(`${API_URL}/portal/verify/${encodeURIComponent(identifier.trim())}`);
      const data = await res.json();
      if (data.ok && data.data?.verification) {
        setResult(data.data.verification);
      } else {
        setError(data.error || 'Verification failed');
      }
    } catch (err) {
      setError('Unable to connect to verification service. Please try again.');
    } finally {
      setLoading(false);
    }
  }

  const statusStyle = result ? STATUS_STYLES[result.status] ?? STATUS_STYLES.not_found : null;

  return (
    <div className="mx-auto max-w-4xl px-6 py-16 lg:px-8 lg:py-24">
      {/* Header */}
      <div className="text-center mb-12">
        <div className="inline-flex items-center gap-2 rounded-[var(--arc-radius-pill)] border border-arc-gold-border bg-arc-gold-dim px-3 py-1 mb-6">
          <svg className="w-3.5 h-3.5 text-arc-gold-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
          </svg>
          <span className="text-xs font-semibold text-arc-gold-1 uppercase tracking-wider">Verification</span>
        </div>
        <h1 className="text-3xl sm:text-4xl font-bold font-display text-arc-text-1 tracking-tight">
          Verify Authenticity
        </h1>
        <p className="mt-4 text-base text-arc-text-2 max-w-lg mx-auto">
          Enter a token ID, certificate ID, passport ID, public reference, or asset hash
          to verify authenticity and view the immutable evidence trail.
        </p>
      </div>

      {/* Search Form */}
      <form onSubmit={handleVerify} className="mb-12">
        <div className="flex gap-3">
          <div className="flex-1 relative">
            <input
              type="text"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="Enter token ID, certificate ID, hash, or public reference..."
              className="w-full px-4 py-3.5 text-base bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none focus:shadow-[var(--arc-shadow-gold-glow)] transition-all"
              autoFocus
            />
            {identifier && (
              <button
                type="button"
                onClick={() => { setIdentifier(''); setResult(null); setError(null); }}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-arc-text-3 hover:text-arc-text-1 transition-colors"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            )}
          </div>
          <button
            type="submit"
            disabled={loading || !identifier.trim()}
            className="px-6 py-3.5 text-base font-semibold text-arc-black bg-arc-gold-1 rounded-[var(--arc-radius-card)] hover:bg-arc-gold-2 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-[var(--arc-shadow-gold-glow)] hover:shadow-[var(--arc-shadow-gold-glow-lg)]"
          >
            {loading ? (
              <svg className="animate-spin h-5 w-5" viewBox="0 0 24 24" fill="none">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z" />
              </svg>
            ) : (
              'Verify'
            )}
          </button>
        </div>
        <p className="mt-3 text-xs text-arc-text-3">
          Accepts: passport IDs, certification IDs, token IDs, SHA-256 asset hashes, or ARC public references
        </p>
      </form>

      {/* Error */}
      {error && (
        <div className="mb-8 p-4 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-sm text-arc-danger">
          {error}
        </div>
      )}

      {/* Results */}
      {result && statusStyle && (
        <div className="space-y-6">
          {/* Status Banner */}
          <div className={`p-6 rounded-[var(--arc-radius-panel)] ${statusStyle.bg} border ${statusStyle.border}`}>
            <div className="flex items-start gap-4">
              <div className={`flex h-12 w-12 items-center justify-center rounded-full ${statusStyle.bg} border ${statusStyle.border} shrink-0`}>
                {result.status === 'verified' ? (
                  <svg className="w-6 h-6 text-[#2D8A5E]" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                  </svg>
                ) : result.status === 'revoked' ? (
                  <svg className="w-6 h-6 text-arc-danger" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                ) : (
                  <svg className="w-6 h-6 text-arc-warning" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                  </svg>
                )}
              </div>
              <div className="flex-1">
                <div className="flex items-center gap-3 mb-1">
                  <span className={`inline-flex items-center px-2.5 py-0.5 rounded-[var(--arc-radius-pill)] text-xs font-semibold uppercase tracking-wider ${statusStyle.bg} border ${statusStyle.border} ${statusStyle.text}`}>
                    {statusStyle.label}
                  </span>
                  {result.entity_type && (
                    <span className="text-xs text-arc-text-3 font-mono">{result.entity_type}</span>
                  )}
                </div>
                <h2 className="text-xl font-semibold text-arc-text-1 font-display">{result.summary}</h2>
                <p className="mt-2 text-sm text-arc-text-2 leading-relaxed">{result.what_this_means}</p>
              </div>
            </div>
          </div>

          {/* Asset Info */}
          {result.title && (
            <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-6">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-4">Asset Information</h3>
              <div className="grid grid-cols-2 gap-4">
                {result.title && (
                  <div>
                    <p className="text-xs text-arc-text-3 mb-1">Title</p>
                    <p className="text-sm font-medium text-arc-text-1">{result.title}</p>
                  </div>
                )}
                {result.artist && (
                  <div>
                    <p className="text-xs text-arc-text-3 mb-1">Artist</p>
                    <p className="text-sm font-medium text-arc-text-1">{result.artist}</p>
                  </div>
                )}
                {result.medium && (
                  <div>
                    <p className="text-xs text-arc-text-3 mb-1">Medium</p>
                    <p className="text-sm font-medium text-arc-text-1">{result.medium}</p>
                  </div>
                )}
                {result.year && (
                  <div>
                    <p className="text-xs text-arc-text-3 mb-1">Year</p>
                    <p className="text-sm font-medium text-arc-text-1">{result.year}</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Confidence Score */}
          <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-6">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-4">Confidence Score</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {[
                { label: 'Overall', value: result.confidence.overall },
                { label: 'Capture Integrity', value: result.confidence.capture_integrity },
                { label: 'Provenance Depth', value: result.confidence.provenance_depth },
                { label: 'Chain Anchoring', value: result.confidence.chain_anchoring },
              ].map(({ label, value }) => (
                <div key={label} className="text-center">
                  <div className="relative inline-flex items-center justify-center">
                    <svg className="w-16 h-16 -rotate-90" viewBox="0 0 36 36">
                      <path d="M18 2.0845a15.9155 15.9155 0 010 31.831 15.9155 15.9155 0 010-31.831" fill="none" stroke="var(--arc-border-2)" strokeWidth="2.5" />
                      <path d="M18 2.0845a15.9155 15.9155 0 010 31.831 15.9155 15.9155 0 010-31.831" fill="none" stroke="var(--arc-gold-1)" strokeWidth="2.5" strokeDasharray={`${value * 100}, 100`} strokeLinecap="round" />
                    </svg>
                    <span className="absolute text-sm font-semibold text-arc-text-1 font-mono">{Math.round(value * 100)}%</span>
                  </div>
                  <p className="mt-2 text-[11px] text-arc-text-3 font-medium">{label}</p>
                </div>
              ))}
            </div>
          </div>

          {/* Evidence Trail */}
          {result.evidence_trail.length > 0 && (
            <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-6">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-4">
                Evidence Trail ({result.evidence_trail.length} items)
              </h3>
              <div className="space-y-3">
                {result.evidence_trail.map((item, i) => (
                  <div key={i} className="flex items-start gap-3 p-3 rounded-[var(--arc-radius-small)] bg-arc-bg-3/50">
                    <div className={`flex h-6 w-6 items-center justify-center rounded-full shrink-0 ${item.verified ? 'bg-arc-success-dim text-[#2D8A5E]' : 'bg-arc-bg-3 text-arc-text-3'}`}>
                      {item.verified ? (
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                        </svg>
                      ) : (
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4m0 4h.01" />
                        </svg>
                      )}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm text-arc-text-1">{item.description}</p>
                      <div className="flex items-center gap-3 mt-1">
                        <span className="text-[11px] text-arc-text-3">{new Date(item.timestamp).toLocaleString()}</span>
                        {item.hash && (
                          <span className="text-[10px] font-mono text-arc-text-3 truncate max-w-[200px]">
                            {item.hash}
                          </span>
                        )}
                      </div>
                    </div>
                    <span className="text-[10px] uppercase tracking-wider font-semibold text-arc-text-3 bg-arc-bg-3 px-2 py-0.5 rounded-[var(--arc-radius-small)]">
                      {item.type.replace(/_/g, ' ')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Provenance Chain */}
          {result.provenance_chain.length > 0 && (
            <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-6">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-4">
                Provenance Chain ({result.provenance_chain.length} events)
              </h3>
              <div className="relative">
                <div className="absolute left-3 top-2 bottom-2 w-px bg-arc-border-2" />
                <div className="space-y-4">
                  {result.provenance_chain.map((event, i) => (
                    <div key={i} className="relative flex items-start gap-4 pl-8">
                      <div className="absolute left-1.5 top-1 h-3 w-3 rounded-full border-2 border-arc-gold-1 bg-arc-bg-2" />
                      <div className="flex-1">
                        <p className="text-sm font-medium text-arc-text-1">{event.description}</p>
                        <div className="flex items-center gap-3 mt-1">
                          <span className="text-[11px] text-arc-text-3">{new Date(event.timestamp).toLocaleString()}</span>
                          {event.actor && <span className="text-[11px] text-arc-text-3">by {event.actor}</span>}
                          {event.anchoring_tx && (
                            <span className="text-[10px] font-mono text-arc-gold-1">⛓ anchored</span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* Cryptographic Hashes */}
          <div className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-6">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-4">Cryptographic Proof</h3>
            <div className="space-y-3">
              {result.asset_hash && (
                <div className="flex items-center justify-between p-3 rounded-[var(--arc-radius-small)] bg-arc-bg-3/50">
                  <span className="text-xs text-arc-text-3 font-medium">Asset Hash (SHA-256)</span>
                  <code className="text-[11px] font-mono text-arc-text-2 truncate max-w-[300px]">{result.asset_hash}</code>
                </div>
              )}
              <div className="flex items-center justify-between p-3 rounded-[var(--arc-radius-small)] bg-arc-bg-3/50">
                <span className="text-xs text-arc-text-3 font-medium">Verification Hash</span>
                <code className="text-[11px] font-mono text-arc-text-2 truncate max-w-[300px]">{result.verification_hash}</code>
              </div>
              {result.entity_id && (
                <div className="flex items-center justify-between p-3 rounded-[var(--arc-radius-small)] bg-arc-bg-3/50">
                  <span className="text-xs text-arc-text-3 font-medium">Entity ID</span>
                  <code className="text-[11px] font-mono text-arc-text-2">{result.entity_id}</code>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Explainer when no result */}
      {!result && !loading && (
        <div className="grid gap-6 sm:grid-cols-3">
          {[
            { icon: '🔍', title: 'Token ID', desc: 'Enter a digital token identifier to verify its authenticity and edition details.' },
            { icon: '📜', title: 'Certificate ID', desc: 'Verify a Certificate of Authenticity by entering the certification ID.' },
            { icon: '🔗', title: 'Asset Hash', desc: 'Paste a SHA-256 hash to check if the file matches a verified master asset.' },
          ].map((item) => (
            <div key={item.title} className="rounded-[var(--arc-radius-card)] border border-arc-border-1 bg-arc-bg-2 p-5 text-center">
              <span className="text-2xl mb-3 block">{item.icon}</span>
              <h3 className="text-sm font-semibold text-arc-text-1 mb-1">{item.title}</h3>
              <p className="text-xs text-arc-text-3 leading-relaxed">{item.desc}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
