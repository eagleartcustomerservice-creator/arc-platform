'use client';

/**
 * ManifestPanel — Print Manifest v1 hash panel + one-click download + verification
 *
 * Fetches GET /v1/efos/rip/jobs/:job_id/print-manifest and renders:
 *   - Hash rows (manifest_hash, merkle_root, pdf_sha256, transport_options_hash,
 *     transport_plan_hash, engine_build_id, engine_git_sha)
 *   - Signature section (alg, pubkey_id, signed_at, signature hash)
 *   - Copy-to-clipboard on each hash
 *   - Download manifest.json button (enabled only when finalized)
 *   - Download manifest bundle button (manifest + signature metadata)
 *   - Collapsible raw JSON preview
 *   - Collapsible lp_args_json section
 *   - Auto-verify badge (✅ / ❌) with collapsible reasons
 *
 * States:
 *   - Loading → spinner
 *   - 409 → "Manifest not ready" message
 *   - 404 → hidden (job doesn't exist context handled by parent)
 *   - 200 → hash panel + download + verify
 *   - Network error → error banner
 */

import { useState, useEffect, useMemo, useCallback } from 'react';

// ── Types ────────────────────────────────────────────────────────

interface ManifestSignature {
  alg: string | null;
  signature_b64: string | null;
  pubkey_id: string | null;
  signed_at: string | null;
  pubkey_pem: string | null;
}

interface ManifestSuccess {
  ok: true;
  job_id: string;
  manifest_id: string;
  manifest_hash: string;
  manifest_json: string;
  merkle_root_sha256: string;
  pdf_sha256: string;
  transport_options_hash: string;
  transport_plan_hash: string | null;
  lp_args_json: string | null;
  engine_build_id: string | null;
  engine_git_sha: string | null;
  signature: ManifestSignature;
  finalized_at: string;
}

interface ManifestError {
  ok: false;
  error: string;
  reason: string;
}

interface VerifyResult {
  ok: true;
  verified: boolean;
  reasons: string[];
  stored_manifest_hash: string | null;
  computed_manifest_hash: string | null;
  signature: {
    alg: string | null;
    signature_b64: string | null;
    pubkey_id: string | null;
    verified: boolean | null;
  } | null;
}

type ManifestState =
  | { type: 'idle' }
  | { type: 'loading' }
  | { type: 'success'; data: ManifestSuccess }
  | { type: 'not_ready'; reason: string }
  | { type: 'not_found' }
  | { type: 'error'; message: string };

type VerifyState =
  | { type: 'idle' }
  | { type: 'loading' }
  | { type: 'pass' }
  | { type: 'fail'; reasons: string[] }
  | { type: 'error'; message: string };

// ── Helpers ──────────────────────────────────────────────────────

function shorten(hex: string, n = 10): string {
  if (!hex || hex.length <= n * 2 + 1) return hex;
  return `${hex.slice(0, n)}\u2026${hex.slice(-n)}`;
}

function downloadText(filename: string, text: string): void {
  const blob = new Blob([text], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function prettyJson(raw: string): string {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}

// ── Hash Row ─────────────────────────────────────────────────────

function HashRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = useCallback(() => {
    navigator.clipboard.writeText(value).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  }, [value]);

  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <div className="text-xs uppercase tracking-wider text-arc-text-3 whitespace-nowrap min-w-[140px]">
        {label}
      </div>
      <div className="flex items-center gap-2 min-w-0">
        <span
          className="font-mono text-xs text-arc-text-2 truncate"
          title={value}
        >
          {shorten(value)}
        </span>
        <button
          onClick={handleCopy}
          className="px-2 py-0.5 text-xs font-mono bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-small)] text-arc-text-2 hover:text-arc-text-1 hover:border-arc-gold-1 transition-colors whitespace-nowrap"
        >
          {copied ? 'Copied' : 'Copy'}
        </button>
      </div>
    </div>
  );
}

// ── Info Row (non-hash, plain text) ───────────────────────────────

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-4 py-2">
      <div className="text-xs uppercase tracking-wider text-arc-text-3 whitespace-nowrap min-w-[140px]">
        {label}
      </div>
      <span className="font-mono text-xs text-arc-text-2 truncate" title={value}>
        {value}
      </span>
    </div>
  );
}

// ── Verify Badge ─────────────────────────────────────────────────

function VerifyBadge({ state }: { state: VerifyState }) {
  if (state.type === 'idle' || state.type === 'loading') return null;
  if (state.type === 'pass') {
    return <span className="text-green-500 text-sm font-semibold ml-2" title="Integrity verified">{'\u2705'} Verified</span>;
  }
  if (state.type === 'fail') {
    return <span className="text-arc-danger text-sm font-semibold ml-2" title={state.reasons.join(', ')}>{'\u274C'} Failed</span>;
  }
  return <span className="text-arc-warning text-sm font-semibold ml-2" title={state.message}>{'\u26A0'} Error</span>;
}

// ── Main Component ───────────────────────────────────────────────

interface ManifestPanelProps {
  jobId: string;
}

export default function ManifestPanel({ jobId }: ManifestPanelProps) {
  const [state, setState] = useState<ManifestState>({ type: 'idle' });
  const [verifyState, setVerifyState] = useState<VerifyState>({ type: 'idle' });

  const fetchManifest = useCallback(async (id: string) => {
    setState({ type: 'loading' });
    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || '';
      const res = await fetch(
        `${baseUrl}/v1/efos/rip/jobs/${encodeURIComponent(id)}/print-manifest`,
        { method: 'GET', headers: { Accept: 'application/json' }, cache: 'no-store' },
      );

      if (res.status === 404) {
        setState({ type: 'not_found' });
        return;
      }

      if (res.status === 409) {
        const body = (await res.json()) as ManifestError;
        setState({ type: 'not_ready', reason: body.reason || 'Manifest not ready' });
        return;
      }

      if (!res.ok) {
        const body = await res.json().catch(() => ({ reason: `HTTP ${res.status}` }));
        setState({ type: 'error', message: (body as ManifestError).reason || `HTTP ${res.status}` });
        return;
      }

      const body = (await res.json()) as ManifestSuccess;
      setState({ type: 'success', data: body });
    } catch (e: unknown) {
      setState({ type: 'error', message: (e as Error).message || 'Network error' });
    }
  }, []);

  const fetchVerify = useCallback(async (id: string) => {
    setVerifyState({ type: 'loading' });
    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || '';
      const res = await fetch(
        `${baseUrl}/v1/efos/rip/jobs/${encodeURIComponent(id)}/print-manifest/verify`,
        { method: 'GET', headers: { Accept: 'application/json' }, cache: 'no-store' },
      );

      if (!res.ok) {
        setVerifyState({ type: 'error', message: `HTTP ${res.status}` });
        return;
      }

      const body = (await res.json()) as VerifyResult;
      if (body.verified) {
        setVerifyState({ type: 'pass' });
      } else {
        setVerifyState({ type: 'fail', reasons: body.reasons });
      }
    } catch (e: unknown) {
      setVerifyState({ type: 'error', message: (e as Error).message || 'Network error' });
    }
  }, []);

  useEffect(() => {
    fetchManifest(jobId);
  }, [jobId, fetchManifest]);

  // Auto-verify when manifest is loaded and finalized
  useEffect(() => {
    if (state.type === 'success') {
      fetchVerify(jobId);
    }
  }, [state.type, jobId, fetchVerify]);

  const filename = useMemo(() => {
    if (state.type !== 'success') return `manifest_${jobId}.json`;
    return `manifest_${state.data.job_id}_${state.data.manifest_hash.slice(0, 12)}.json`;
  }, [state, jobId]);

  const bundleFilename = useMemo(() => {
    if (state.type !== 'success') return `manifest_bundle_${jobId}.json`;
    return `manifest_bundle_${state.data.job_id}_${state.data.manifest_hash.slice(0, 12)}.json`;
  }, [state, jobId]);

  const handleDownloadBundle = useCallback(() => {
    if (state.type !== 'success') return;
    const bundle = {
      schema: 'efos.manifest_bundle.v1',
      manifest: JSON.parse(state.data.manifest_json),
      manifest_hash: state.data.manifest_hash,
      signature: {
        alg: state.data.signature.alg,
        signature_b64: state.data.signature.signature_b64,
        pubkey_id: state.data.signature.pubkey_id,
        signed_at: state.data.signature.signed_at,
        pubkey_pem: state.data.signature.pubkey_pem,
      },
    };
    downloadText(bundleFilename, JSON.stringify(bundle, null, 2));
  }, [state, bundleFilename]);

  // ── Render ───────────────────────────────────────────────

  return (
    <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-3 bg-arc-bg-1 border-b border-arc-border-1">
        <div>
          <div className="flex items-center">
            <h3 className="font-semibold text-arc-text-1">Print Manifest</h3>
            <VerifyBadge state={verifyState} />
          </div>
          <div className="text-xs text-arc-text-3 mt-0.5">
            {state.type === 'loading' && 'Loading\u2026'}
            {state.type === 'success' &&
              `Finalized ${new Date(state.data.finalized_at).toLocaleString()}`}
            {state.type === 'not_ready' && 'Pending finalization'}
            {state.type === 'not_found' && 'Job not found'}
            {state.type === 'error' && 'Error'}
            {state.type === 'idle' && '\u00A0'}
          </div>
        </div>

        <div className="flex gap-2">
          <button
            onClick={() => {
              if (state.type === 'success') {
                downloadText(filename, state.data.manifest_json);
              }
            }}
            disabled={state.type !== 'success'}
            className="px-4 py-2 text-sm bg-arc-gold-1 text-arc-black font-semibold rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            Download manifest
          </button>
          <button
            onClick={handleDownloadBundle}
            disabled={state.type !== 'success'}
            className="px-4 py-2 text-sm bg-arc-bg-2 border border-arc-border-1 text-arc-text-2 rounded-[var(--arc-radius-button)] hover:text-arc-text-1 hover:border-arc-gold-1 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            Download bundle
          </button>
          <button
            onClick={() => fetchManifest(jobId)}
            className="px-4 py-2 text-sm bg-arc-bg-2 border border-arc-border-1 text-arc-text-2 rounded-[var(--arc-radius-button)] hover:text-arc-text-1 hover:border-arc-gold-1 transition-colors"
          >
            Refresh
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="px-5 py-4">
        {/* Loading */}
        {state.type === 'loading' && (
          <div className="text-center py-6 text-arc-text-3 text-sm">Loading manifest{'\u2026'}</div>
        )}

        {/* Not ready (409) */}
        {state.type === 'not_ready' && (
          <div className="py-4 px-4 bg-arc-warning-dim border border-arc-warning rounded-[var(--arc-radius-button)]">
            <div className="font-semibold text-arc-warning text-sm">Not Ready</div>
            <div className="text-arc-warning text-xs mt-1">{state.reason}</div>
          </div>
        )}

        {/* Error */}
        {state.type === 'error' && (
          <div className="py-4 px-4 bg-arc-danger-dim border border-arc-danger rounded-[var(--arc-radius-button)]">
            <div className="font-semibold text-arc-danger text-sm">Error</div>
            <div className="text-arc-danger text-xs mt-1 font-mono">{state.message}</div>
          </div>
        )}

        {/* Success: hash panel */}
        {state.type === 'success' && (
          <>
            {/* Core hashes */}
            <div className="divide-y divide-arc-border-1">
              <HashRow label="Manifest hash" value={state.data.manifest_hash} />
              <HashRow label="Merkle root" value={state.data.merkle_root_sha256} />
              <HashRow label="PDF SHA-256" value={state.data.pdf_sha256} />
              <HashRow label="Transport opts" value={state.data.transport_options_hash} />
              {state.data.transport_plan_hash && (
                <HashRow label="Transport plan" value={state.data.transport_plan_hash} />
              )}
            </div>

            {/* Build identity section */}
            {(state.data.engine_build_id || state.data.engine_git_sha) && (
              <div className="mt-4 pt-3 border-t border-arc-border-1">
                <div className="text-xs uppercase tracking-wider text-arc-text-3 mb-2 font-semibold">
                  Build Identity
                </div>
                <div className="divide-y divide-arc-border-1">
                  {state.data.engine_build_id && (
                    <InfoRow label="Engine build" value={state.data.engine_build_id} />
                  )}
                  {state.data.engine_git_sha && (
                    <HashRow label="Git SHA" value={state.data.engine_git_sha} />
                  )}
                </div>
              </div>
            )}

            {/* Signature section */}
            {state.data.signature.signature_b64 && (
              <div className="mt-4 pt-3 border-t border-arc-border-1">
                <div className="text-xs uppercase tracking-wider text-arc-text-3 mb-2 font-semibold">
                  Cryptographic Attestation
                </div>
                <div className="divide-y divide-arc-border-1">
                  <HashRow label="Signature" value={state.data.signature.signature_b64} />
                  {state.data.signature.alg && (
                    <InfoRow label="Algorithm" value={state.data.signature.alg} />
                  )}
                  {state.data.signature.pubkey_id && (
                    <InfoRow label="Pubkey ID" value={state.data.signature.pubkey_id} />
                  )}
                  {state.data.signature.signed_at && (
                    <InfoRow label="Signed at" value={new Date(state.data.signature.signed_at).toLocaleString()} />
                  )}
                </div>
              </div>
            )}

            {/* Verify failure reasons */}
            {verifyState.type === 'fail' && verifyState.reasons.length > 0 && (
              <details className="mt-4">
                <summary className="cursor-pointer text-xs text-arc-danger hover:text-arc-danger transition-colors font-semibold">
                  Verification failed — {verifyState.reasons.length} reason{verifyState.reasons.length > 1 ? 's' : ''}
                </summary>
                <ul className="mt-2 space-y-1 text-xs text-arc-danger font-mono pl-4">
                  {verifyState.reasons.map((reason, i) => (
                    <li key={i}>{'\u2022'} {reason}</li>
                  ))}
                </ul>
              </details>
            )}

            {/* Collapsible lp_args_json */}
            {state.data.lp_args_json && (
              <details className="mt-4">
                <summary className="cursor-pointer text-xs text-arc-text-3 hover:text-arc-text-2 transition-colors">
                  View lp_args_json (transport audit)
                </summary>
                <pre className="mt-3 p-4 bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-xs text-arc-text-2 font-mono overflow-auto max-h-[200px]">
                  {prettyJson(state.data.lp_args_json)}
                </pre>
              </details>
            )}

            {/* Collapsible JSON preview */}
            <details className="mt-4">
              <summary className="cursor-pointer text-xs text-arc-text-3 hover:text-arc-text-2 transition-colors">
                Preview manifest JSON
              </summary>
              <pre className="mt-3 p-4 bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-xs text-arc-text-2 font-mono overflow-auto max-h-[400px]">
                {prettyJson(state.data.manifest_json)}
              </pre>
            </details>
          </>
        )}
      </div>
    </div>
  );
}
