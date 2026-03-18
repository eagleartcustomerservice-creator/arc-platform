'use client';

/**
 * AttestationPanel — Anchor Attestation hash panel + chain binding + verification
 *
 * Fetches GET /v1/efos/rip/jobs/:job_id/attestation and renders:
 *   - Attestation ID, hash, pubkey_id, attested_at
 *   - Commitment hashes (merkle_root, manifest_hash, transport_options_hash)
 *   - Manifest signature summary
 *   - Chain binding section (form, locked when anchored)
 *   - Immutable badge when anchored
 *   - Download attestation bundle button
 *   - Auto-verify badge with collapsible reasons
 *   - Rotate attestation button (only when anchored)
 *   - Collapsible attestation JSON preview
 *
 * States:
 *   - Loading -> spinner
 *   - Not created -> "Attestation not created" message
 *   - 404 -> hidden (job doesn't exist context handled by parent)
 *   - 200 -> hash panel + chain binding + verify
 *   - Network error -> error banner
 */

import { useState, useEffect, useMemo, useCallback } from 'react';

// -- Types --

interface AttestationSuccess {
  ok: true;
  job_id: string;
  attestation: {
    attestation_id: string;
    attestation_version: string;
    attestation_hash: string;
    attestation_json: string;
    attested_at: string;
    commitments: {
      merkle_root_sha256: string;
      manifest_hash: string;
      transport_options_hash: string;
    };
    engine: {
      engine_build_id: string | null;
      engine_git_sha: string | null;
    };
    manifest_signature: {
      alg: string | null;
      signature_b64: string | null;
      pubkey_id: string | null;
    };
    signature: {
      alg: string;
      signature_b64: string;
      pubkey_id: string;
      pubkey_pem: string | null;
    };
    chain: {
      chain: string | null;
      chain_network: string | null;
      chain_tx_hash: string | null;
      chain_anchor_type: string | null;
      anchored_at: string | null;
    } | null;
  } | null;
}

interface VerifyResult {
  ok: true;
  verified: boolean;
  reasons: string[];
  attestation: {
    attestation_id: string;
    attestation_hash: string;
    computed_attestation_hash: string;
    signature_verified: boolean | null;
  } | null;
  manifest: {
    manifest_hash: string | null;
    signature_verified: boolean | null;
  } | null;
}

type PanelState =
  | { type: 'idle' }
  | { type: 'loading' }
  | { type: 'success'; data: AttestationSuccess }
  | { type: 'not_found' }
  | { type: 'error'; message: string };

type VerifyState =
  | { type: 'idle' }
  | { type: 'loading' }
  | { type: 'pass' }
  | { type: 'fail'; reasons: string[] }
  | { type: 'error'; message: string };

// -- Helpers --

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

// -- Hash Row --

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

// -- Info Row --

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

// -- Verify Badge --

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

// -- Main Component --

interface AttestationPanelProps {
  jobId: string;
}

// -- Chain Registry Types --

interface ChainRegistryNetwork {
  network: string;
  tx_hash_kind: string;
  explorer_tx_url_template: string | null;
}

interface ChainRegistryEntry {
  chain: string;
  networks: ChainRegistryNetwork[];
}

export default function AttestationPanel({ jobId }: AttestationPanelProps) {
  const [state, setState] = useState<PanelState>({ type: 'idle' });
  const [verifyState, setVerifyState] = useState<VerifyState>({ type: 'idle' });

  // Chain/network registry (populated from GET /v1/efos/chain-networks)
  const [registry, setRegistry] = useState<ChainRegistryEntry[]>([]);

  // Chain binding form state
  const [chainForm, setChainForm] = useState({
    chain: '',
    chain_network: '',
    chain_tx_hash: '',
    chain_anchor_type: '',
  });
  const [chainSaving, setChainSaving] = useState(false);
  const [chainError, setChainError] = useState<string | null>(null);

  // Rotate state
  const [rotateSaving, setRotateSaving] = useState(false);
  const [rotateError, setRotateError] = useState<string | null>(null);

  const fetchAttestation = useCallback(async (id: string) => {
    setState({ type: 'loading' });
    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || '';
      const res = await fetch(
        `${baseUrl}/v1/efos/rip/jobs/${encodeURIComponent(id)}/attestation`,
        { method: 'GET', headers: { Accept: 'application/json' }, cache: 'no-store' },
      );

      if (res.status === 404) {
        setState({ type: 'not_found' });
        return;
      }

      if (!res.ok) {
        const body = await res.json().catch(() => ({ reason: `HTTP ${res.status}` }));
        setState({ type: 'error', message: (body as any).reason || `HTTP ${res.status}` });
        return;
      }

      const body = (await res.json()) as AttestationSuccess;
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
        `${baseUrl}/v1/efos/rip/jobs/${encodeURIComponent(id)}/attestation/verify`,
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

  const saveChainAnchor = useCallback(async () => {
    setChainSaving(true);
    setChainError(null);
    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || '';
      const res = await fetch(
        `${baseUrl}/v1/efos/rip/jobs/${encodeURIComponent(jobId)}/attestation/anchor`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify(chainForm),
        },
      );

      if (!res.ok) {
        const body = await res.json().catch(() => ({ reason: `HTTP ${res.status}` }));
        setChainError((body as any).reason || `HTTP ${res.status}`);
        return;
      }

      // Refresh attestation data
      await fetchAttestation(jobId);
    } catch (e: unknown) {
      setChainError((e as Error).message || 'Network error');
    } finally {
      setChainSaving(false);
    }
  }, [jobId, chainForm, fetchAttestation]);

  const handleRotate = useCallback(async () => {
    setRotateSaving(true);
    setRotateError(null);
    try {
      const baseUrl = process.env.NEXT_PUBLIC_API_URL || '';
      const res = await fetch(
        `${baseUrl}/v1/efos/rip/jobs/${encodeURIComponent(jobId)}/attestation/rotate`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        },
      );

      if (!res.ok) {
        const body = await res.json().catch(() => ({ reason: `HTTP ${res.status}` }));
        setRotateError((body as any).reason || `HTTP ${res.status}`);
        return;
      }

      // Reset chain form for new attestation
      setChainForm({ chain: '', chain_network: '', chain_tx_hash: '', chain_anchor_type: '' });
      // Refresh attestation data
      await fetchAttestation(jobId);
    } catch (e: unknown) {
      setRotateError((e as Error).message || 'Network error');
    } finally {
      setRotateSaving(false);
    }
  }, [jobId, fetchAttestation]);

  // Fetch chain/network registry on mount
  useEffect(() => {
    let cancelled = false;
    async function loadRegistry() {
      try {
        const baseUrl = process.env.NEXT_PUBLIC_API_URL || '';
        const res = await fetch(`${baseUrl}/v1/efos/chain-networks`, {
          method: 'GET',
          headers: { Accept: 'application/json' },
          cache: 'no-store',
        });
        if (!res.ok) return;
        const json = await res.json();
        if (!cancelled && json.ok) {
          setRegistry(json.chains ?? []);
        }
      } catch {
        // Registry failure is non-blocking — UI still works when anchored
      }
    }
    loadRegistry();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    fetchAttestation(jobId);
  }, [jobId, fetchAttestation]);

  // Auto-verify when attestation is loaded
  useEffect(() => {
    if (state.type === 'success' && state.data.attestation) {
      fetchVerify(jobId);
    }
  }, [state.type, jobId, fetchVerify]);

  const att = state.type === 'success' ? state.data.attestation : null;
  const anchored = !!(att?.chain?.chain_tx_hash);

  // Derive available networks for current chain selection
  const networksForChain = useMemo(() => {
    const c = (chainForm.chain || '').toLowerCase();
    const entry = registry.find((x) => x.chain === c);
    return entry?.networks ?? [];
  }, [registry, chainForm.chain]);

  // Derive tx_hash_kind for current chain + network selection
  const txKind = useMemo(() => {
    const n = networksForChain.find((x) => x.network === (chainForm.chain_network || '').toLowerCase());
    return n?.tx_hash_kind ?? null;
  }, [networksForChain, chainForm.chain_network]);

  // TX format hint based on registry tx_hash_kind
  const txFormatHint = useMemo(() => {
    if (txKind === 'evm') return 'Expected: 0x + 64 hex chars (EVM)';
    if (txKind === 'solana') return 'Expected: base58 signature (43\u201388 chars)';
    if (txKind === 'bitcoin') return 'Expected: 64 hex chars (no 0x)';
    return 'Expected: chain-specific tx hash format';
  }, [txKind]);

  // Pre-fill chain form from stored values when attestation loads
  useEffect(() => {
    if (!att) return;
    if (att.chain) {
      setChainForm({
        chain: att.chain.chain || '',
        chain_network: att.chain.chain_network || '',
        chain_tx_hash: att.chain.chain_tx_hash || '',
        chain_anchor_type: att.chain.chain_anchor_type || '',
      });
    }
  }, [att?.attestation_id]);

  const bundleFilename = useMemo(() => {
    if (!att) return `attestation_bundle_${jobId}.json`;
    return `attestation_bundle_${jobId}_${att.attestation_hash.slice(0, 12)}.json`;
  }, [att, jobId]);

  const handleDownloadBundle = useCallback(() => {
    if (!att) return;
    const bundle = {
      schema: 'efos.attestation_bundle.v1',
      attestation: JSON.parse(att.attestation_json),
      attestation_hash: att.attestation_hash,
      signature: {
        alg: att.signature.alg,
        signature_b64: att.signature.signature_b64,
        pubkey_id: att.signature.pubkey_id,
        pubkey_pem: att.signature.pubkey_pem,
      },
      chain: att.chain,
    };
    downloadText(bundleFilename, JSON.stringify(bundle, null, 2));
  }, [att, bundleFilename]);

  // -- Render --

  return (
    <div className="bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-card)] overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-5 py-3 bg-arc-bg-1 border-b border-arc-border-1">
        <div>
          <div className="flex items-center">
            <h3 className="font-semibold text-arc-text-1">Anchor Attestation</h3>
            {att && <VerifyBadge state={verifyState} />}
            {att && anchored && (
              <span
                className="ml-2 px-2 py-0.5 text-xs font-semibold bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-small)] text-arc-text-2"
                title="Chain binding is immutable. Rotate attestation to change."
              >
                {'\uD83D\uDD12'} Anchored / Immutable
              </span>
            )}
            {att && !anchored && (
              <span
                className="ml-2 px-2 py-0.5 text-xs font-semibold bg-arc-bg-2 border border-arc-border-1 rounded-[var(--arc-radius-small)] text-arc-text-3"
                title="Not anchored yet."
              >
                Not anchored
              </span>
            )}
          </div>
          <div className="text-xs text-arc-text-3 mt-0.5">
            {state.type === 'loading' && 'Loading\u2026'}
            {state.type === 'success' && att &&
              `Attested ${new Date(att.attested_at).toLocaleString()}`}
            {state.type === 'success' && !att && 'Not created'}
            {state.type === 'not_found' && 'Job not found'}
            {state.type === 'error' && 'Error'}
            {state.type === 'idle' && '\u00A0'}
          </div>
        </div>

        <div className="flex gap-2">
          <button
            onClick={handleDownloadBundle}
            disabled={!att}
            className="px-4 py-2 text-sm bg-arc-gold-1 text-arc-black font-semibold rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
          >
            Download bundle
          </button>
          <button
            onClick={() => fetchAttestation(jobId)}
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
          <div className="text-center py-6 text-arc-text-3 text-sm">Loading attestation{'\u2026'}</div>
        )}

        {/* Not created */}
        {state.type === 'success' && !att && (
          <div className="py-4 px-4 bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-button)]">
            <div className="text-arc-text-3 text-sm">
              Attestation not created for this job. Attestation is auto-created after manifest finalize + sign.
            </div>
          </div>
        )}

        {/* Error */}
        {state.type === 'error' && (
          <div className="py-4 px-4 bg-arc-danger-dim border border-arc-danger rounded-[var(--arc-radius-button)]">
            <div className="font-semibold text-arc-danger text-sm">Error</div>
            <div className="text-arc-danger text-xs mt-1 font-mono">{state.message}</div>
          </div>
        )}

        {/* Success: attestation detail */}
        {att && (
          <>
            {/* Attestation identity */}
            <div className="divide-y divide-arc-border-1">
              <InfoRow label="Attestation ID" value={att.attestation_id} />
              <HashRow label="Attestation hash" value={att.attestation_hash} />
              <InfoRow label="Pubkey ID" value={att.signature.pubkey_id} />
              <InfoRow label="Attested at" value={new Date(att.attested_at).toLocaleString()} />
            </div>

            {/* Commitments section */}
            <div className="mt-4 pt-3 border-t border-arc-border-1">
              <div className="text-xs uppercase tracking-wider text-arc-text-3 mb-2 font-semibold">
                Commitments
              </div>
              <div className="divide-y divide-arc-border-1">
                <HashRow label="Merkle root" value={att.commitments.merkle_root_sha256} />
                <HashRow label="Manifest hash" value={att.commitments.manifest_hash} />
                <HashRow label="Transport opts" value={att.commitments.transport_options_hash} />
              </div>
            </div>

            {/* Attestation signature */}
            <div className="mt-4 pt-3 border-t border-arc-border-1">
              <div className="text-xs uppercase tracking-wider text-arc-text-3 mb-2 font-semibold">
                Attestation Signature
              </div>
              <div className="divide-y divide-arc-border-1">
                <HashRow label="Signature" value={att.signature.signature_b64} />
                <InfoRow label="Algorithm" value={att.signature.alg} />
              </div>
            </div>

            {/* Manifest signature summary */}
            {att.manifest_signature.signature_b64 && (
              <div className="mt-4 pt-3 border-t border-arc-border-1">
                <div className="text-xs uppercase tracking-wider text-arc-text-3 mb-2 font-semibold">
                  Manifest Signature (copied)
                </div>
                <div className="divide-y divide-arc-border-1">
                  <InfoRow label="Algorithm" value={att.manifest_signature.alg || 'N/A'} />
                  <InfoRow label="Pubkey ID" value={att.manifest_signature.pubkey_id || 'N/A'} />
                </div>
              </div>
            )}

            {/* Chain binding section */}
            <div className="mt-4 pt-3 border-t border-arc-border-1">
              <div className="text-xs uppercase tracking-wider text-arc-text-3 mb-2 font-semibold">
                Chain Binding
              </div>
              <div className="text-xs text-arc-text-3 mb-3">
                {anchored
                  ? 'This attestation is anchored and immutable. To correct chain data, rotate the attestation.'
                  : 'Save a tx hash once. After anchoring, these fields become immutable.'}
              </div>

              <div className={`space-y-3 ${anchored ? 'opacity-60' : ''}`}>
                <div className="grid grid-cols-2 gap-3">
                  {/* Chain dropdown (from registry) */}
                  <select
                    value={chainForm.chain}
                    onChange={(e) => {
                      const next = e.target.value;
                      setChainForm((prev) => ({ ...prev, chain: next }));
                      // Auto-select first available network for the new chain
                      const entry = registry.find((x) => x.chain === next);
                      if (entry?.networks?.length) {
                        setChainForm((prev) => ({ ...prev, chain: next, chain_network: entry.networks[0].network }));
                      }
                    }}
                    disabled={anchored}
                    className="px-3 py-2 text-xs font-mono bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-small)] text-arc-text-1 focus:outline-none focus:border-arc-gold-1 disabled:cursor-not-allowed"
                  >
                    {!chainForm.chain && <option value="">Select chain</option>}
                    {registry.map((c) => (
                      <option key={c.chain} value={c.chain}>{c.chain}</option>
                    ))}
                  </select>

                  {/* Network dropdown (filtered by chain) */}
                  <select
                    value={chainForm.chain_network}
                    onChange={(e) => setChainForm((prev) => ({ ...prev, chain_network: e.target.value }))}
                    disabled={anchored || !chainForm.chain}
                    className="px-3 py-2 text-xs font-mono bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-small)] text-arc-text-1 focus:outline-none focus:border-arc-gold-1 disabled:cursor-not-allowed"
                  >
                    {!chainForm.chain_network && <option value="">Select network</option>}
                    {networksForChain.map((n) => (
                      <option key={n.network} value={n.network}>{n.network}</option>
                    ))}
                  </select>
                </div>

                {/* TX hash input */}
                <input
                  type="text"
                  placeholder="TX hash (e.g. 0xabc123...)"
                  value={chainForm.chain_tx_hash}
                  onChange={(e) => setChainForm((prev) => ({ ...prev, chain_tx_hash: e.target.value }))}
                  disabled={anchored}
                  className="w-full px-3 py-2 text-xs font-mono bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-small)] text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-gold-1 disabled:cursor-not-allowed"
                />
                {/* TX format hint from registry */}
                <div className="text-xs text-arc-text-3">{txFormatHint}</div>

                {/* Anchor type input */}
                <input
                  type="text"
                  placeholder="Anchor type (e.g. calldata)"
                  value={chainForm.chain_anchor_type}
                  onChange={(e) => setChainForm((prev) => ({ ...prev, chain_anchor_type: e.target.value }))}
                  disabled={anchored}
                  className="w-full px-3 py-2 text-xs font-mono bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-small)] text-arc-text-1 placeholder:text-arc-text-3 focus:outline-none focus:border-arc-gold-1 disabled:cursor-not-allowed"
                />
                {chainError && (
                  <div className="text-xs text-arc-danger font-mono">{chainError}</div>
                )}
                <button
                  onClick={saveChainAnchor}
                  disabled={
                    anchored ||
                    chainSaving ||
                    !chainForm.chain ||
                    !chainForm.chain_network ||
                    !chainForm.chain_tx_hash ||
                    !chainForm.chain_anchor_type
                  }
                  className="px-4 py-2 text-sm bg-arc-gold-1 text-arc-black font-semibold rounded-[var(--arc-radius-button)] hover:bg-arc-gold-2 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  {anchored ? 'Anchored (locked)' : chainSaving ? 'Saving\u2026' : 'Save chain tx'}
                </button>
              </div>

              {/* Anchored-at timestamp when anchored */}
              {att.chain?.anchored_at && (
                <div className="mt-2">
                  <InfoRow label="Anchored at" value={new Date(att.chain.anchored_at).toLocaleString()} />
                </div>
              )}
            </div>

            {/* Rotate attestation — only visible when anchored */}
            {anchored && (
              <div className="mt-4 pt-3 border-t border-arc-border-1">
                <div className="text-xs uppercase tracking-wider text-arc-text-3 mb-2 font-semibold">
                  Attestation Rotation
                </div>
                <div className="text-xs text-arc-text-3 mb-3">
                  Create a new attestation from the current manifest. The current attestation is preserved immutably.
                </div>
                {rotateError && (
                  <div className="text-xs text-arc-danger font-mono mb-2">{rotateError}</div>
                )}
                <button
                  onClick={handleRotate}
                  disabled={rotateSaving}
                  className="px-4 py-2 text-sm bg-arc-bg-2 border border-arc-border-1 text-arc-text-2 font-semibold rounded-[var(--arc-radius-button)] hover:text-arc-text-1 hover:border-arc-gold-1 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  {rotateSaving ? 'Rotating\u2026' : 'Rotate attestation'}
                </button>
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

            {/* Collapsible attestation JSON preview */}
            <details className="mt-4">
              <summary className="cursor-pointer text-xs text-arc-text-3 hover:text-arc-text-2 transition-colors">
                Preview attestation JSON
              </summary>
              <pre className="mt-3 p-4 bg-arc-bg-1 border border-arc-border-1 rounded-[var(--arc-radius-button)] text-xs text-arc-text-2 font-mono overflow-auto max-h-[400px]">
                {prettyJson(att.attestation_json)}
              </pre>
            </details>
          </>
        )}
      </div>
    </div>
  );
}
