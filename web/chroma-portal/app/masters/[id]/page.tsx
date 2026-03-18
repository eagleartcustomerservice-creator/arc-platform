'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import { api, configureApi } from '@arc/shared/lib/api-client';
import { useApi } from '@arc/shared/hooks/useApi';
import type {
  MasterAsset,
  Token,
  OpticalCertification,
  MasterTransition,
  MasterLockStatus,
  LockMasterResult,
  SkuPrintReadiness,
} from '@arc/shared/lib/types';

configureApi({ baseUrl: process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3000' });

/* ── Helpers ────────────────────────────────────────────────── */

function StateBadge({ state }: { state: string }) {
  const map: Record<string, string> = {
    captured: 'bg-arc-info-dim text-arc-info border-arc-info/25',
    certified: 'bg-arc-success-dim text-arc-success border-arc-success/25',
    active_circulation: 'bg-arc-gold-dim text-arc-gold-1 border-arc-gold-border',
    distributed: 'bg-arc-warning-dim text-arc-warning border-arc-warning/25',
    archived: 'bg-arc-bg-3 text-arc-text-3 border-arc-border-1',
  };
  const label = state?.replace(/_/g, ' ') || 'Unknown';
  return (
    <span className={`inline-flex items-center text-[0.6875rem] font-semibold px-2.5 py-0.5 rounded-[var(--arc-radius-pill)] border uppercase tracking-wide ${map[state] ?? map.archived}`}>
      {label}
    </span>
  );
}

function NftStatusBadge({ status }: { status: string }) {
  const map: Record<string, string> = {
    minted: 'bg-arc-success-dim text-arc-success border-arc-success/25',
    minting: 'bg-arc-warning-dim text-arc-warning border-arc-warning/25',
    unminted: 'bg-arc-bg-3 text-arc-text-3 border-arc-border-1',
    failed: 'bg-arc-danger-dim text-arc-danger border-arc-danger/25',
  };
  return (
    <span className={`inline-flex items-center text-[0.6875rem] font-medium px-2 py-0.5 rounded-[var(--arc-radius-pill)] border ${map[status] ?? map.unminted}`}>
      {status || 'unminted'}
    </span>
  );
}

function TierBadge({ tier }: { tier: string }) {
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-[var(--arc-radius-pill)] bg-arc-gold-dim border border-arc-gold-border text-[0.6875rem] font-semibold uppercase tracking-wide text-arc-gold-1">
      {tier}
    </span>
  );
}

function SectionShell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] shadow-panel overflow-hidden">
      <div className="px-5 py-4 border-b border-arc-border-1">
        <h2 className="text-sm font-semibold text-arc-text-1">{title}</h2>
      </div>
      <div className="p-5">{children}</div>
    </section>
  );
}

function LoadingSpinner() {
  return (
    <div className="flex items-center justify-center h-64">
      <svg className="animate-spin h-8 w-8" viewBox="0 0 24 24" fill="none">
        <circle className="opacity-20" cx="12" cy="12" r="10" stroke="var(--arc-border-2)" strokeWidth="3" />
        <path className="opacity-80" d="M12 2a10 10 0 019.95 9" stroke="var(--arc-gold-1)" strokeWidth="3" strokeLinecap="round" />
      </svg>
    </div>
  );
}

/* ── Tokens Section ─────────────────────────────────────────── */

function TokensSection({ masterId }: { masterId: string }) {
  const { data: tokens, isLoading, error } = useApi<Token[]>(
    () => api.tokens.list().then((all) => all.filter((t) => t.master_id === masterId)),
    [masterId],
  );

  if (isLoading) return <LoadingSpinner />;
  if (error) return <p className="text-sm text-arc-danger">{error}</p>;

  const list = tokens ?? [];

  return (
    <SectionShell title={`Tokens (${list.length})`}>
      {list.length === 0 ? (
        <p className="text-sm text-arc-text-3 text-center py-4">No tokens minted yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-arc-border-1">
                <th className="text-left text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide pb-2 pr-4">Edition</th>
                <th className="text-left text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide pb-2 pr-4">Tier</th>
                <th className="text-left text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide pb-2 pr-4">NFT Status</th>
                <th className="text-left text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide pb-2 pr-4">Chain</th>
                <th className="text-left text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide pb-2">Owner</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-arc-border-1">
              {list.map((token) => (
                <tr key={token.token_id} className="hover:bg-arc-bg-3/30 transition-colors">
                  <td className="py-2 pr-4 font-mono tabular-nums text-arc-text-1">
                    #{token.edition_number}
                    {token.edition_total ? <span className="text-arc-text-3"> / {token.edition_total}</span> : null}
                  </td>
                  <td className="py-2 pr-4">
                    <TierBadge tier={token.tier} />
                  </td>
                  <td className="py-2 pr-4">
                    <NftStatusBadge status={token.nft_status} />
                  </td>
                  <td className="py-2 pr-4 text-arc-text-2">{token.chain || '—'}</td>
                  <td className="py-2 text-arc-text-3 font-mono text-xs truncate max-w-[140px]">
                    {token.owner_name || token.owner_person_id?.slice(0, 12) || '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </SectionShell>
  );
}

/* ── Certification Section ──────────────────────────────────── */

function CertificationSection({ masterId }: { masterId: string }) {
  const { data: cert, isLoading, error } = useApi<OpticalCertification | null>(
    () => api.certifications.getByMaster(masterId).catch(() => null),
    [masterId],
  );

  if (isLoading) return <LoadingSpinner />;

  if (error || !cert) {
    return (
      <SectionShell title="Optical Certification">
        <p className="text-sm text-arc-text-3 text-center py-4">No certification on file.</p>
      </SectionShell>
    );
  }

  return (
    <SectionShell title="Optical Certification">
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
        <div>
          <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-1">Certificate #</p>
          <p className="text-sm font-mono text-arc-text-1">{cert.certificate_number}</p>
        </div>
        <div>
          <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-1">Fidelity Score</p>
          <p className="text-sm font-semibold text-arc-success">{cert.fidelity_score?.toFixed(2) ?? '—'}</p>
        </div>
        <div>
          <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-1">Precision Level</p>
          <p className="text-sm text-arc-text-1 font-mono">{cert.precision_level ?? '—'}</p>
        </div>
        <div>
          <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-1">Certification Date</p>
          <p className="text-sm text-arc-text-2">
            {cert.certification_date ? new Date(cert.certification_date).toLocaleDateString() : '—'}
          </p>
        </div>
        <div className="col-span-2">
          <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-1">Certifying Technician</p>
          <p className="text-xs font-mono text-arc-text-3 truncate">{cert.certifying_technician_person_id || '—'}</p>
        </div>
      </div>
    </SectionShell>
  );
}

/* ── Master Lock Section ────────────────────────────────────── */

function MasterLockSection({ masterId }: { masterId: string }) {
  const { data: lockStatus, isLoading, error, refetch } = useApi<MasterLockStatus>(
    () => api.chroma.getLockStatus(masterId),
    [masterId],
  );

  // Lock form state
  const [filePath, setFilePath] = useState('');
  const [iccProfile, setIccProfile] = useState('Adobe RGB (1998)');
  const [pixelW, setPixelW] = useState('');
  const [pixelH, setPixelH] = useState('');
  const [bitDepth, setBitDepth] = useState('16');
  const [notes, setNotes] = useState('');
  const [isLocking, setIsLocking] = useState(false);
  const [lockError, setLockError] = useState<string | null>(null);
  const [lockResult, setLockResult] = useState<LockMasterResult | null>(null);
  const [showForm, setShowForm] = useState(false);

  async function handleLock() {
    if (!filePath.trim() || !pixelW || !pixelH) return;

    setIsLocking(true);
    setLockError(null);

    try {
      const result = await api.chroma.lockMaster({
        master_id: masterId,
        operator_id: 'current-operator', // resolved server-side from JWT
        file_path: filePath.trim(),
        icc_profile_name: iccProfile,
        pixel_width: Number(pixelW),
        pixel_height: Number(pixelH),
        bit_depth: Number(bitDepth) || 16,
        notes: notes.trim() || undefined,
      });
      setLockResult(result);
      setShowForm(false);
      refetch?.();
    } catch (err: unknown) {
      setLockError(err instanceof Error ? err.message : 'Lock operation failed');
    } finally {
      setIsLocking(false);
    }
  }

  if (isLoading) return <LoadingSpinner />;

  const status = lockStatus;
  const isLocked = status?.is_locked ?? false;

  return (
    <SectionShell title="Master Lock">
      {/* Current status */}
      <div className="flex items-start justify-between gap-4 mb-5">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex h-2.5 w-2.5 rounded-full ${
                isLocked ? 'bg-arc-success shadow-[0_0_6px_var(--arc-success)]' : 'bg-arc-text-3'
              }`}
            />
            <p className="text-sm font-semibold text-arc-text-1">
              {isLocked ? `Locked — ${status?.current_version ?? 'v001'}` : 'Unlocked'}
            </p>
          </div>
          {isLocked && status?.locked_at && (
            <p className="text-xs text-arc-text-3">
              Locked {new Date(status.locked_at).toLocaleString()}
              {status.locked_by ? ` by ${status.locked_by}` : ''}
            </p>
          )}
          {isLocked && (status?.version_count ?? 0) > 1 && (
            <p className="text-xs text-arc-text-3">
              {status!.version_count} version{status!.version_count !== 1 ? 's' : ''}
            </p>
          )}
        </div>

        {!showForm && (
          <button
            type="button"
            onClick={() => { setShowForm(true); setLockResult(null); setLockError(null); }}
            className={`shrink-0 px-4 py-2 text-xs font-semibold rounded-[var(--arc-radius-button)] border transition-colors ${
              isLocked
                ? 'border-arc-border-1 text-arc-text-2 bg-arc-bg-3 hover:border-arc-gold-border'
                : 'border-arc-gold-border text-arc-gold-1 bg-arc-gold-dim hover:bg-arc-gold-dim/80'
            }`}
          >
            {isLocked ? 'Re-lock (new version)' : 'Lock Master'}
          </button>
        )}
      </div>

      {/* Latest version details */}
      {isLocked && status?.latest_version && (
        <div className="mb-5 grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 rounded-[var(--arc-radius-card)] bg-arc-bg-3 border border-arc-border-1">
          <div>
            <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-0.5">Version</p>
            <p className="text-sm font-mono font-semibold text-arc-text-1">{status.latest_version.version_number}</p>
          </div>
          <div>
            <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-0.5">ICC Profile</p>
            <p className="text-xs text-arc-text-2 truncate">{status.latest_version.icc_profile_name}</p>
          </div>
          <div>
            <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-0.5">Dimensions</p>
            <p className="text-xs font-mono text-arc-text-2">
              {status.latest_version.pixel_width.toLocaleString()} × {status.latest_version.pixel_height.toLocaleString()}
            </p>
          </div>
          <div>
            <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-0.5">Bit Depth</p>
            <p className="text-xs font-mono text-arc-text-2">{status.latest_version.bit_depth}-bit</p>
          </div>
          <div className="col-span-2 sm:col-span-4">
            <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-0.5">SHA-256</p>
            <p className="text-[0.6875rem] font-mono text-arc-text-3 break-all">{status.latest_version.sha256_hash}</p>
          </div>
        </div>
      )}

      {/* Lock success banner */}
      {lockResult && (
        <div className="mb-4 p-3 rounded-[var(--arc-radius-card)] bg-arc-success-dim border border-arc-success/25">
          <p className="text-xs font-semibold text-arc-success">
            ✓ Master locked as {lockResult.version.version_number}
          </p>
          <p className="text-xs text-arc-text-3 mt-0.5 font-mono">{lockResult.canonical_filename}</p>
        </div>
      )}

      {/* Lock form */}
      {showForm && (
        <div className="space-y-4 border-t border-arc-border-1 pt-4">
          <p className="text-xs text-arc-text-3">
            {isLocked
              ? 'Re-locking creates a new immutable version record. The file must have different content (hash) from existing versions.'
              : 'Locking creates v001 — the first immutable version record for this master. Requires Adobe RGB (1998) at 16-bit.'}
          </p>

          <div className="grid grid-cols-1 gap-3">
            {/* File path */}
            <div className="space-y-1">
              <label className="block text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wider">
                File Path <span className="text-arc-danger">*</span>
              </label>
              <input
                type="text"
                value={filePath}
                onChange={(e) => setFilePath(e.target.value)}
                placeholder="/storage/masters/artwork-final.tif"
                className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors font-mono"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              {/* Pixel width */}
              <div className="space-y-1">
                <label className="block text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wider">
                  Pixel Width <span className="text-arc-danger">*</span>
                </label>
                <input
                  type="number"
                  min={1}
                  value={pixelW}
                  onChange={(e) => setPixelW(e.target.value)}
                  placeholder="e.g. 8000"
                  className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors"
                />
              </div>
              {/* Pixel height */}
              <div className="space-y-1">
                <label className="block text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wider">
                  Pixel Height <span className="text-arc-danger">*</span>
                </label>
                <input
                  type="number"
                  min={1}
                  value={pixelH}
                  onChange={(e) => setPixelH(e.target.value)}
                  placeholder="e.g. 5500"
                  className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              {/* ICC Profile */}
              <div className="space-y-1">
                <label className="block text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wider">
                  ICC Profile
                </label>
                <select
                  value={iccProfile}
                  onChange={(e) => setIccProfile(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 focus:border-arc-gold-1 focus:outline-none transition-colors"
                >
                  <option value="Adobe RGB (1998)">Adobe RGB (1998)</option>
                  <option value="sRGB">sRGB</option>
                  <option value="ProPhoto RGB">ProPhoto RGB</option>
                </select>
              </div>
              {/* Bit depth */}
              <div className="space-y-1">
                <label className="block text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wider">
                  Bit Depth
                </label>
                <select
                  value={bitDepth}
                  onChange={(e) => setBitDepth(e.target.value)}
                  className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 focus:border-arc-gold-1 focus:outline-none transition-colors"
                >
                  <option value="16">16-bit</option>
                  <option value="8">8-bit</option>
                </select>
              </div>
            </div>

            {/* Notes */}
            <div className="space-y-1">
              <label className="block text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wider">
                Notes (optional)
              </label>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                rows={2}
                placeholder="Reason for lock or version notes..."
                className="w-full px-3 py-2 text-sm bg-arc-bg-3 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-arc-text-1 placeholder:text-arc-text-3 focus:border-arc-gold-1 focus:outline-none transition-colors resize-none"
              />
            </div>
          </div>

          {/* Error */}
          {lockError && (
            <div className="px-3 py-2 rounded-[var(--arc-radius-card)] bg-arc-danger-dim border border-arc-danger/30 text-xs text-arc-danger">
              {lockError}
            </div>
          )}

          {/* Actions */}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={handleLock}
              disabled={isLocking || !filePath.trim() || !pixelW || !pixelH}
              className="flex-1 py-2.5 text-sm font-semibold rounded-[var(--arc-radius-button)] bg-arc-gold-1 text-arc-black hover:bg-arc-gold-2 disabled:opacity-40 transition-colors shadow-gold-glow"
            >
              {isLocking ? 'Locking...' : isLocked ? 'Lock New Version' : 'Lock Master'}
            </button>
            <button
              type="button"
              onClick={() => { setShowForm(false); setLockError(null); }}
              className="px-4 py-2.5 text-sm font-medium rounded-[var(--arc-radius-button)] bg-arc-bg-3 text-arc-text-2 border border-arc-border-1 hover:border-arc-border-2 transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {error && (
        <p className="text-xs text-arc-text-3 text-center py-2">Could not load lock status.</p>
      )}
    </SectionShell>
  );
}

/* ── SKU Readiness Section ──────────────────────────────────── */

function SkuReadinessSection({ masterId, pixelW, pixelH }: { masterId: string; pixelW?: number; pixelH?: number }) {
  const canCheck = !!(pixelW && pixelH && pixelW > 0 && pixelH > 0);

  const { data: readiness, isLoading, error } = useApi<SkuPrintReadiness[]>(
    () => canCheck
      ? api.chroma.checkSkuReadiness({ pixel_width: pixelW!, pixel_height: pixelH! })
      : Promise.resolve([]),
    [masterId, pixelW, pixelH],
  );

  if (!canCheck) {
    return (
      <SectionShell title="Print SKU Readiness">
        <p className="text-sm text-arc-text-3 text-center py-4">
          Lock the master to see which print sizes it qualifies for.
        </p>
      </SectionShell>
    );
  }

  if (isLoading) return <LoadingSpinner />;
  if (error || !readiness) {
    return (
      <SectionShell title="Print SKU Readiness">
        <p className="text-sm text-arc-text-3 text-center py-4">Could not load SKU readiness.</p>
      </SectionShell>
    );
  }

  const passing = readiness.filter((r) => r.status === 'PASS');
  const conditional = readiness.filter((r) => r.status === 'CONDITIONAL_PASS');
  const failing = readiness.filter((r) => r.status === 'FAIL');

  const statusColor = (status: string) => {
    if (status === 'PASS') return 'text-arc-success bg-arc-success-dim border-arc-success/25';
    if (status === 'CONDITIONAL_PASS') return 'text-arc-warning bg-arc-warning-dim border-arc-warning/25';
    return 'text-arc-danger bg-arc-danger-dim border-arc-danger/25';
  };

  return (
    <SectionShell title={`Print SKU Readiness (${passing.length} / ${readiness.length} ready)`}>
      {readiness.length === 0 ? (
        <p className="text-sm text-arc-text-3 text-center py-4">No SKUs available.</p>
      ) : (
        <div className="space-y-2">
          {/* Summary chips */}
          <div className="flex flex-wrap gap-2 mb-3">
            {passing.length > 0 && (
              <span className="text-xs font-medium px-2.5 py-0.5 rounded-[var(--arc-radius-pill)] bg-arc-success-dim text-arc-success border border-arc-success/25">
                ✓ {passing.length} ready
              </span>
            )}
            {conditional.length > 0 && (
              <span className="text-xs font-medium px-2.5 py-0.5 rounded-[var(--arc-radius-pill)] bg-arc-warning-dim text-arc-warning border border-arc-warning/25">
                ⚠ {conditional.length} conditional
              </span>
            )}
            {failing.length > 0 && (
              <span className="text-xs font-medium px-2.5 py-0.5 rounded-[var(--arc-radius-pill)] bg-arc-danger-dim text-arc-danger border border-arc-danger/25">
                ✕ {failing.length} insufficient resolution
              </span>
            )}
          </div>

          {/* SKU list */}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-arc-border-1">
                  <th className="text-left text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide pb-2 pr-4">SKU</th>
                  <th className="text-right text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide pb-2 pr-4">Eff. PPI</th>
                  <th className="text-right text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide pb-2 pr-4">Min Req</th>
                  <th className="text-right text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide pb-2 pr-4">Price</th>
                  <th className="text-left text-[0.6875rem] font-medium text-arc-text-3 uppercase tracking-wide pb-2">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-arc-border-1">
                {readiness.map((r) => (
                  <tr key={r.sku_code} className={`hover:bg-arc-bg-3/30 transition-colors ${r.status === 'FAIL' ? 'opacity-50' : ''}`}>
                    <td className="py-2 pr-4 font-mono text-xs text-arc-text-2">{r.sku_code}</td>
                    <td className="py-2 pr-4 text-right font-mono tabular-nums text-xs text-arc-text-1">
                      {r.effective_ppi.toFixed(0)}
                    </td>
                    <td className="py-2 pr-4 text-right font-mono tabular-nums text-xs text-arc-text-3">
                      {r.min_required_ppi}
                    </td>
                    <td className="py-2 pr-4 text-right text-xs text-arc-text-2">
                      {r.price_usd != null ? `$${r.price_usd.toFixed(2)}` : '—'}
                    </td>
                    <td className="py-2">
                      <span className={`inline-flex items-center text-[0.6875rem] font-semibold px-2 py-0.5 rounded-[var(--arc-radius-pill)] border ${statusColor(r.status)}`}>
                        {r.status === 'PASS' ? 'Ready' : r.status === 'CONDITIONAL_PASS' ? 'Conditional' : 'Insufficient'}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </SectionShell>
  );
}

/* ── Lifecycle History Section ──────────────────────────────── */

function LifecycleSection({ masterId }: { masterId: string }) {
  const { data: transitions, isLoading, error } = useApi<MasterTransition[]>(
    () => api.masters.transitions(masterId),
    [masterId],
  );

  if (isLoading) return <LoadingSpinner />;
  if (error) return null;

  const list = transitions ?? [];

  return (
    <SectionShell title="Lifecycle History">
      {list.length === 0 ? (
        <p className="text-sm text-arc-text-3 text-center py-4">No lifecycle transitions recorded.</p>
      ) : (
        <ol className="relative border-l border-arc-border-1 ml-2 space-y-4">
          {list.map((t, i) => (
            <li key={i} className="ml-4">
              <span className="absolute -left-1.5 mt-1.5 h-3 w-3 rounded-full bg-arc-gold-1 border-2 border-arc-bg-2" />
              <p className="text-xs text-arc-text-3">
                {(t.transitioned_at ?? t.performed_at)
                  ? new Date((t.transitioned_at ?? t.performed_at)!).toLocaleString()
                  : '—'}
              </p>
              <p className="text-sm text-arc-text-1 mt-0.5">
                <span className="text-arc-text-3">{t.from_state?.replace(/_/g, ' ')}</span>
                {' → '}
                <span className="font-medium">{t.to_state?.replace(/_/g, ' ')}</span>
              </p>
              {t.performed_by && (
                <p className="text-xs text-arc-text-3 font-mono mt-0.5">{t.performed_by}</p>
              )}
            </li>
          ))}
        </ol>
      )}
    </SectionShell>
  );
}

/* ── Page ──────────────────────────────────────────────────── */

export default function MasterDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);

  const { data: master, isLoading, error } = useApi<MasterAsset>(
    () => api.masters.get(id),
    [id],
  );

  if (isLoading) return <LoadingSpinner />;

  if (error) {
    return (
      <div className="max-w-3xl mx-auto py-16 text-center">
        <p className="text-sm text-arc-danger mb-4">{error}</p>
        <Link href="/masters" className="text-sm text-arc-text-2 hover:text-arc-gold-1 transition-colors">
          ← Back to Masters
        </Link>
      </div>
    );
  }

  if (!master) {
    return (
      <div className="max-w-3xl mx-auto py-16 text-center">
        <p className="text-sm text-arc-text-3 mb-4">Master asset not found.</p>
        <Link href="/masters" className="text-sm text-arc-text-2 hover:text-arc-gold-1 transition-colors">
          ← Back to Masters
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Breadcrumb */}
      <nav className="flex items-center gap-2 text-sm text-arc-text-3">
        <Link href="/masters" className="hover:text-arc-text-1 transition-colors">Masters</Link>
        <span>/</span>
        <span className="text-arc-text-2 truncate max-w-xs">{master.title || 'Untitled'}</span>
      </nav>

      {/* Header */}
      <header className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-arc-text-1 font-display truncate">
            {master.title || 'Untitled'}
          </h1>
          {master.artist_name && (
            <p className="mt-1 text-sm text-arc-text-3">by {master.artist_name}</p>
          )}
        </div>
        <div className="shrink-0">
          <StateBadge state={master.state} />
        </div>
      </header>

      {/* Properties grid */}
      <section className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-panel)] shadow-panel p-5">
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-5">
          <div>
            <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-1">Master ID</p>
            <p className="text-xs font-mono text-arc-text-2 truncate">{master.master_id}</p>
          </div>
          <div>
            <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-1">Asset Kind</p>
            <p className="text-sm text-arc-text-1">{master.asset_kind || '—'}</p>
          </div>
          <div>
            <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-1">Lifecycle Phase</p>
            <p className="text-sm text-arc-text-1">{master.lifecycle_phase?.replace(/_/g, ' ') || '—'}</p>
          </div>
          <div>
            <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-1">Certified</p>
            <p className={`text-sm font-semibold ${master.is_certified ? 'text-arc-success' : 'text-arc-text-3'}`}>
              {master.is_certified ? '✓ Yes' : 'No'}
            </p>
          </div>
          <div>
            <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-1">Editions</p>
            <p className="text-sm font-mono tabular-nums text-arc-text-1">
              {master.edition_count ?? master.token_count ?? 0}
            </p>
          </div>
          <div>
            <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-1">Created</p>
            <p className="text-sm text-arc-text-2">
              {master.created_at ? new Date(master.created_at).toLocaleDateString() : '—'}
            </p>
          </div>
          <div>
            <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-1">Last Updated</p>
            <p className="text-sm text-arc-text-2">
              {master.updated_at ? new Date(master.updated_at).toLocaleDateString() : '—'}
            </p>
          </div>
          <div>
            <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-1">Era ID</p>
            <p className="text-xs font-mono text-arc-text-3 truncate">{master.era_id || '—'}</p>
          </div>
        </div>

        {master.fingerprint_hash && (
          <div className="mt-5 pt-5 border-t border-arc-border-1">
            <p className="text-[0.6875rem] text-arc-text-3 uppercase tracking-wider mb-1">Fingerprint Hash</p>
            <p className="text-xs font-mono text-arc-text-3 break-all">{master.fingerprint_hash}</p>
          </div>
        )}
      </section>

      {/* Master Lock + SKU Readiness */}
      <MasterLockSection masterId={master.master_id} />
      <SkuReadinessSection
        masterId={master.master_id}
        pixelW={master.pixel_width}
        pixelH={master.pixel_height}
      />

      {/* Tokens, Certification, Lifecycle in parallel sections */}
      <TokensSection masterId={master.master_id} />
      <CertificationSection masterId={master.master_id} />
      <LifecycleSection masterId={master.master_id} />
    </div>
  );
}
