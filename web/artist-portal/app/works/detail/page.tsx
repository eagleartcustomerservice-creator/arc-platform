'use client';

import Link from 'next/link';
import { Suspense, useState } from 'react';
import { useSearchParams } from 'next/navigation';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

/* ── State lifecycle stepper ─────────────────────────────── */

const LIFECYCLE = [
  { key: 'captured', label: 'Captured' },
  { key: 'certified', label: 'Certified' },
  { key: 'active_circulation', label: 'Active' },
  { key: 'distributed', label: 'Distributed' },
  { key: 'archived', label: 'Archived' },
];

function lifeCycleIndex(state: string): number {
  const idx = LIFECYCLE.findIndex((s) => s.key === state);
  return idx >= 0 ? idx : 0;
}

/* ── Asset Detail Inner ──────────────────────────────────── */

function AssetDetail() {
  const params = useSearchParams();
  const masterId = params.get('id') || '';

  const { data: master, isLoading, error, refetch } = useApi(
    () => (masterId ? api.masters.get(masterId) : Promise.resolve(null)),
    [masterId]
  );

  const { data: cert } = useApi(
    () => (masterId ? api.certifications.getByMaster(masterId).catch(() => null) : Promise.resolve(null)),
    [masterId]
  );

  const { data: transitions } = useApi(
    () => (masterId ? api.masters.transitions(masterId).catch(() => []) : Promise.resolve([])),
    [masterId]
  );

  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  async function runAction(action: string) {
    setActionLoading(action);
    setActionMsg(null);
    try {
      if (action === 'certify') {
        await api.masters.certify(masterId);
        setActionMsg({ type: 'success', text: 'Asset certified successfully' });
      } else if (action === 'activate') {
        await api.masters.activate(masterId);
        setActionMsg({ type: 'success', text: 'Asset activated for circulation' });
      }
      refetch();
    } catch (err: unknown) {
      setActionMsg({ type: 'error', text: err instanceof Error ? err.message : `${action} failed` });
    } finally {
      setActionLoading(null);
    }
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <svg className="animate-spin h-8 w-8" viewBox="0 0 24 24" fill="none">
          <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
          <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="var(--arc-gold-1)" strokeWidth="3" strokeLinecap="round" />
        </svg>
      </div>
    );
  }

  if (error || !master) {
    return (
      <div className="text-center py-20">
        <p className="text-sm text-arc-danger mb-4">{error || 'Asset not found'}</p>
        <Link href="/works" className="text-sm text-arc-text-2 hover:text-arc-gold-1 transition-colors">&larr; Back to works</Link>
      </div>
    );
  }

  const currentStep = lifeCycleIndex(master.state);

  return (
    <div className="space-y-6">
      {/* Breadcrumb */}
      <nav className="text-sm text-arc-text-3">
        <Link href="/works" className="hover:text-arc-text-1 transition-colors">My Works</Link>
        <span className="mx-2">/</span>
        <span className="text-arc-text-2">{master.title}</span>
      </nav>

      {/* Header */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold text-arc-text-1 font-display tracking-tight">
            {master.title}
          </h1>
          <p className="text-xs text-arc-text-3 font-mono mt-1">{master.master_id}</p>
        </div>

        {/* Actions */}
        <div className="flex gap-2">
          {master.state === 'captured' && (
            <button
              onClick={() => runAction('certify')}
              disabled={actionLoading === 'certify'}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-arc-gold-1 text-arc-black text-sm font-semibold rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 disabled:opacity-40 transition-all shadow-gold-glow arc-glint"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
              </svg>
              {actionLoading === 'certify' ? 'Certifying...' : 'Certify'}
            </button>
          )}
          {master.state === 'certified' && (
            <>
              <button
                onClick={() => runAction('activate')}
                disabled={actionLoading === 'activate'}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-arc-gold-1 text-arc-black text-sm font-semibold rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 disabled:opacity-40 transition-all shadow-gold-glow arc-glint"
              >
                {actionLoading === 'activate' ? 'Activating...' : 'List for Sale'}
              </button>
              <Link
                href={`/editions/new?master_id=${encodeURIComponent(master.master_id)}`}
                className="inline-flex items-center gap-1.5 px-4 py-2 bg-arc-bg-3 border border-arc-border-1 text-arc-text-1 text-sm font-medium rounded-[var(--arc-radius-button)] hover:border-arc-gold-border hover:text-arc-gold-1 transition-colors"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
                </svg>
                Mint Edition
              </Link>
            </>
          )}
          {master.state === 'active_circulation' && (
            <Link
              href={`/editions/new?master_id=${encodeURIComponent(master.master_id)}`}
              className="inline-flex items-center gap-1.5 px-4 py-2 bg-arc-gold-1 text-arc-black text-sm font-semibold rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 transition-all shadow-gold-glow arc-glint"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" />
              </svg>
              Mint Edition
            </Link>
          )}
        </div>
      </div>

      {/* Action messages */}
      {actionMsg && (
        <div
          className={`px-4 py-3 rounded-[var(--arc-radius-card)] text-sm border ${
            actionMsg.type === 'success'
              ? 'bg-arc-success-dim border-arc-success/30 text-arc-success'
              : 'bg-arc-danger-dim border-arc-danger/30 text-arc-danger'
          }`}
        >
          {actionMsg.text}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* ── Left: Image + Details ────────────────────── */}
        <div className="lg:col-span-2 space-y-6">
          {/* Artwork Preview */}
          <div className="aspect-[4/3] bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] flex items-center justify-center">
            <div className="text-center">
              <svg className="w-16 h-16 text-arc-text-3 mx-auto mb-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1} d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
              </svg>
              <p className="text-sm text-arc-text-3">High-resolution capture</p>
            </div>
          </div>

          {/* Lifecycle stepper */}
          <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
            <h2 className="text-sm font-semibold text-arc-text-1 mb-4">Lifecycle</h2>
            <div className="flex items-center justify-between relative">
              <div className="absolute top-2.5 left-0 right-0 h-0.5 bg-arc-border-1" />
              <div
                className="absolute top-2.5 left-0 h-0.5 bg-arc-gold-1 transition-all duration-500"
                style={{ width: `${(currentStep / (LIFECYCLE.length - 1)) * 100}%` }}
              />
              {LIFECYCLE.map((step, i) => {
                const done = i <= currentStep;
                const active = i === currentStep;
                return (
                  <div key={step.key} className="relative flex flex-col items-center z-10">
                    <div
                      className={`w-5 h-5 rounded-full border-2 ${
                        active
                          ? 'bg-arc-gold-1 border-arc-gold-1 shadow-[0_0_10px_rgba(214,177,94,0.4)]'
                          : done
                            ? 'bg-arc-success border-arc-success'
                            : 'bg-arc-bg-3 border-arc-border-2'
                      }`}
                    />
                    <p className={`text-[0.5625rem] mt-1.5 ${active ? 'text-arc-gold-1 font-semibold' : done ? 'text-arc-text-2' : 'text-arc-text-3'}`}>
                      {step.label}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Provenance timeline */}
          {Array.isArray(transitions) && transitions.length > 0 && (
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
              <h2 className="text-sm font-semibold text-arc-text-1 mb-4">Provenance History</h2>
              <div className="space-y-4">
                {(transitions ?? []).map((t, i) => (
                  <div key={i} className="flex gap-3">
                    <div className="flex flex-col items-center">
                      <div className="w-2.5 h-2.5 rounded-full bg-arc-gold-1 mt-1" />
                      {i < transitions.length - 1 && <div className="flex-1 w-px bg-arc-border-1 my-1" />}
                    </div>
                    <div className="pb-4">
                      <p className="text-sm text-arc-text-1">{t.from_state} &rarr; {t.to_state}</p>
                      <p className="text-xs text-arc-text-3 font-mono mt-0.5">
                        {t.transitioned_at ? new Date(t.transitioned_at).toLocaleString() : ''}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* ── Right: Metadata panel ────────────────────── */}
        <div className="space-y-4">
          {/* Master Record */}
          <div className="bg-arc-black border border-arc-gold-border rounded-[var(--arc-radius-card)] p-5 arc-vault">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-arc-gold-1 mb-4">
              Master Record
            </h2>
            <dl className="space-y-3">
              <div>
                <dt className="text-[0.6875rem] text-arc-text-3">State</dt>
                <dd className="text-sm text-arc-text-1 mt-0.5">{master.state?.replace(/_/g, ' ')}</dd>
              </div>
              <div>
                <dt className="text-[0.6875rem] text-arc-text-3">Asset Kind</dt>
                <dd className="text-sm text-arc-text-1 mt-0.5">{master.asset_kind}</dd>
              </div>
              <div>
                <dt className="text-[0.6875rem] text-arc-text-3">Era</dt>
                <dd className="text-xs text-arc-text-2 font-mono mt-0.5">{master.era_id}</dd>
              </div>
              <div>
                <dt className="text-[0.6875rem] text-arc-text-3">Fingerprint</dt>
                <dd className="text-xs text-arc-text-2 font-mono mt-0.5 break-all">{master.fingerprint_hash}</dd>
              </div>
              <div>
                <dt className="text-[0.6875rem] text-arc-text-3">Digest</dt>
                <dd className="text-xs text-arc-text-2 font-mono mt-0.5 break-all">{master.asset_digest}</dd>
              </div>
              <div>
                <dt className="text-[0.6875rem] text-arc-text-3">Created</dt>
                <dd className="text-xs text-arc-text-2 mt-0.5">
                  {master.created_at ? new Date(master.created_at).toLocaleDateString() : '—'}
                </dd>
              </div>
            </dl>
          </div>

          {/* Certification */}
          {cert && (
            <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] p-5">
              <h2 className="text-xs font-semibold uppercase tracking-wider text-arc-text-3 mb-4 flex items-center gap-1.5">
                <svg className="w-3.5 h-3.5 text-arc-gold-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                </svg>
                Certification
              </h2>
              <dl className="space-y-2">
                <div>
                  <dt className="text-[0.6875rem] text-arc-text-3">Certificate</dt>
                  <dd className="text-sm text-arc-gold-1 font-mono font-semibold mt-0.5">{cert.certificate_number}</dd>
                </div>
                <div>
                  <dt className="text-[0.6875rem] text-arc-text-3">Fidelity</dt>
                  <dd className="text-sm text-arc-text-1 mt-0.5">
                    {cert.fidelity_score ? `${cert.fidelity_score}%` : '—'}
                  </dd>
                </div>
                <div>
                  <dt className="text-[0.6875rem] text-arc-text-3">Certified</dt>
                  <dd className="text-xs text-arc-text-2 mt-0.5">
                    {cert.certification_date ? new Date(cert.certification_date).toLocaleDateString() : '—'}
                  </dd>
                </div>
              </dl>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

/* ── Page wrapper ────────────────────────────────────────── */

export default function WorkDetailPage() {
  return (
    <Suspense
      fallback={
        <div className="flex items-center justify-center h-64">
          <svg className="animate-spin h-8 w-8" viewBox="0 0 24 24" fill="none">
            <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
            <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="var(--arc-gold-1)" strokeWidth="3" strokeLinecap="round" />
          </svg>
        </div>
      }
    >
      <AssetDetail />
    </Suspense>
  );
}
