'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { apiFetch, ApiError } from '../../../../../lib/api';

// ── Types ──────────────────────────────────────────────────────

interface BatchRecord {
  batch_id: string;
  chain_id: string;
  network: string;
  cadence: string;
  window_start_at: string;
  window_end_at: string;
  leaf_count: number;
  merkle_root: string;
  payload_json: string;
  payload_sha256: string;
  status: string;
  tx_hash: string | null;
  submitted_at: string | null;
  confirmed_at: string | null;
  created_at: string;
  explorer_tx_url_template: string | null;
  explorer_tx_url: string | null;
  anchor_mode: string | null;
  anchor_contract_address: string | null;
  anchor_event_sig: string | null;
  anchor_fn_sig: string | null;
  chain_registry_version: number | null;
  rpc_provider_key: string | null;
  anchor_config_hash: string | null;
  onchain_verified_ok: number | null;
  onchain_verified_at: string | null;
  onchain_verified_error: string | null;
  anchor_integrity?: {
    ok: boolean;
    error_code: string | null;
    error_message: string | null;
  };
  anchor_integrity_incident?: {
    incident_id: string;
    drilldown_href: string;
  } | null;
}

interface OnchainVerifyResult {
  onchain_ok: boolean;
  extracted_merkle_root: string | null;
  extracted_payload_sha256: string | null;
  error_code: string | null;
  error_message: string | null;
  checked_at: string;
}

interface LeafData {
  leaf_index: number;
  attestation_id: string;
  tail_event_hash: string;
  event_count: number;
  last_event_at: string;
  leaf_hash: string;
}

interface SiblingNode {
  side: 'left' | 'right';
  hash: string;
}

interface BatchProofResult {
  batch_id: string;
  attestation_id: string;
  leaf_index: number;
  leaf_hash: string;
  merkle_root: string;
  siblings: SiblingNode[];
  leaf_fields: {
    tail_event_hash: string;
    event_count: number;
    last_event_at: string;
  };
  batch_meta: {
    status: string;
    tx_hash: string | null;
    payload_sha256: string;
  };
  leaf_contract: {
    leaf_hash_formula: string;
    parent_hash_formula: string;
    odd_rule: string;
    encoding: string;
    hash: string;
  };
}

// ── §1.1  WebCrypto SHA-256 Helpers (browser-safe) ─────────────

/**
 * SHA-256 of a UTF-8 string, returned as lowercase hex.
 * Uses crypto.subtle for browser-safe execution.
 */
async function sha256HexUtf8(text: string): Promise<string> {
  const buf = new TextEncoder().encode(text);
  const hashBuf = await crypto.subtle.digest('SHA-256', buf);
  return Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

/**
 * Recompute the Merkle root from a leaf hash + proof siblings.
 *
 * Walk the sibling path upward:
 *   side="left"  → parent = sha256(sibling_hash + ":" + current)
 *   side="right" → parent = sha256(current + ":" + sibling_hash)
 */
async function verifyMerkleProofWeb(
  leafHash: string,
  siblings: SiblingNode[],
): Promise<string> {
  let current = leafHash;
  for (const sib of siblings) {
    const preimage =
      sib.side === 'left'
        ? `${sib.hash}:${current}`
        : `${current}:${sib.hash}`;
    current = await sha256HexUtf8(preimage);
  }
  return current;
}

/**
 * Recompute the leaf hash from its constituent fields.
 *
 * leaf_hash = sha256(attestation_id + ':' + tail_event_hash + ':' + event_count)
 */
async function computeLeafHashWeb(
  attestation_id: string,
  tail_event_hash: string,
  event_count: number,
): Promise<string> {
  return sha256HexUtf8(`${attestation_id}:${tail_event_hash}:${event_count}`);
}

// ── UI Helpers ──────────────────────────────────────────────────

function statusBadge(status: string) {
  switch (status) {
    case 'confirmed':
      return (
        <span className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-sm font-semibold bg-green-100 text-green-800 border border-green-200">
          Confirmed
        </span>
      );
    case 'submitted':
      return (
        <span className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-sm font-semibold bg-yellow-100 text-yellow-800 border border-yellow-200">
          Submitted
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-sm font-semibold bg-blue-100 text-blue-800 border border-blue-200">
          Created
        </span>
      );
  }
}

function Field({ label, children, mono }: { label: string; children: React.ReactNode; mono?: boolean }) {
  return (
    <div>
      <span className="text-xs text-gray-400 uppercase tracking-wide block mb-0.5">
        {label}
      </span>
      <span className={`text-sm text-gray-800 break-all ${mono ? 'font-mono text-xs' : ''}`}>
        {children}
      </span>
    </div>
  );
}

// ── Page ────────────────────────────────────────────────────────

export default function TailBatchDetailPage() {
  const params = useParams<{ batch_id: string }>();
  const batchId = params?.batch_id ?? '';

  // ── Batch + Leaves state ───────────────────────────────────
  const [batch, setBatch] = useState<BatchRecord | null>(null);
  const [leaves, setLeaves] = useState<LeafData[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  // ── §1.2  Proof Verify panel state ─────────────────────────
  const [selectedAtt, setSelectedAtt] = useState<string>('');
  const [proof, setProof] = useState<BatchProofResult | null>(null);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyErr, setVerifyErr] = useState<string | null>(null);
  const [verifyOk, setVerifyOk] = useState<boolean | null>(null);
  const [computedRoot, setComputedRoot] = useState<string | null>(null);
  const [computedLeaf, setComputedLeaf] = useState<string | null>(null);

  // ── Copy root state ────────────────────────────────────────
  const [rootCopied, setRootCopied] = useState(false);

  const handleCopyRoot = useCallback(async () => {
    if (!batch?.merkle_root) return;
    await navigator.clipboard.writeText(batch.merkle_root);
    setRootCopied(true);
    setTimeout(() => setRootCopied(false), 2000);
  }, [batch?.merkle_root]);

  // ── On-chain tx verification state ────────────────────────
  const [txVerifyBusy, setTxVerifyBusy] = useState(false);
  const [txVerifyResult, setTxVerifyResult] = useState<OnchainVerifyResult | null>(null);
  const [txVerifyErr, setTxVerifyErr] = useState<string | null>(null);
  const [txVerifyMode, setTxVerifyMode] = useState<string | null>(null);

  // ── Load batch + leaves ────────────────────────────────────
  const load = useCallback(async () => {
    if (!batchId) return;
    setLoading(true);
    setErr(null);
    try {
      const data = await apiFetch<{ batch: BatchRecord; leaves: LeafData[] }>(
        `/v1/efos/anchors/tail/batches/${batchId}`,
      );
      setBatch(data.batch ?? null);
      const lvs = data.leaves ?? [];
      setLeaves(lvs);
      // Auto-select first leaf for proof panel
      if (lvs.length > 0 && !selectedAtt) {
        setSelectedAtt(lvs[0].attestation_id);
      }
    } catch (e: unknown) {
      setErr(
        e instanceof ApiError
          ? `${e.message} (${e.status})`
          : e instanceof Error
            ? e.message
            : 'Failed to load batch',
      );
    } finally {
      setLoading(false);
    }
  }, [batchId, selectedAtt]);

  useEffect(() => {
    load();
  }, [load]);

  const handleVerifyTx = useCallback(async () => {
    if (!batchId) return;
    setTxVerifyBusy(true);
    setTxVerifyErr(null);
    setTxVerifyResult(null);
    setTxVerifyMode(null);
    try {
      const data = await apiFetch<{
        batch_id: string;
        tx_hash: string;
        verification_id: string;
        anchor_mode: string;
        result: OnchainVerifyResult;
      }>(`/v1/efos/anchors/tail/batches/${batchId}/verify-onchain`, {
        method: 'POST',
      });
      setTxVerifyResult(data.result);
      setTxVerifyMode(data.anchor_mode);
      // Refresh batch to pick up updated onchain_verified_ok/at
      load();
    } catch (e: unknown) {
      setTxVerifyErr(
        e instanceof ApiError
          ? `${e.message} (${e.status})`
          : e instanceof Error
            ? e.message
            : 'On-chain verification failed',
      );
    } finally {
      setTxVerifyBusy(false);
    }
  }, [batchId, load]);

  // ── §1.2  fetchAndVerify — proof fetch + WebCrypto verify ──
  const fetchAndVerify = useCallback(async () => {
    if (!batchId || !selectedAtt) return;
    setVerifyBusy(true);
    setVerifyErr(null);
    setVerifyOk(null);
    setProof(null);
    setComputedRoot(null);
    setComputedLeaf(null);

    try {
      // 1. Fetch proof from backend
      const qs = new URLSearchParams({
        batch_id: batchId,
        attestation_id: selectedAtt,
      });
      const data = await apiFetch<BatchProofResult>(
        `/v1/efos/anchors/tail/proof?${qs}`,
      );
      setProof(data);

      // 2. Recompute leaf hash locally using WebCrypto
      const localLeaf = await computeLeafHashWeb(
        data.attestation_id,
        data.leaf_fields.tail_event_hash,
        data.leaf_fields.event_count,
      );
      setComputedLeaf(localLeaf);

      // 3. Recompute Merkle root from leaf hash + siblings
      const localRoot = await verifyMerkleProofWeb(
        data.leaf_hash,
        data.siblings,
      );
      setComputedRoot(localRoot);

      // 4. Verdict: all hashes must match
      const leafMatch = localLeaf === data.leaf_hash;
      const rootMatch = localRoot === data.merkle_root;
      setVerifyOk(leafMatch && rootMatch);
    } catch (e: unknown) {
      setVerifyErr(
        e instanceof ApiError
          ? `${e.message} (${e.status})`
          : e instanceof Error
            ? e.message
            : 'Proof verification failed',
      );
      setVerifyOk(false);
    } finally {
      setVerifyBusy(false);
    }
  }, [batchId, selectedAtt]);

  // ── Loading / Error states ─────────────────────────────────

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <span className="text-gray-400">Loading tail batch...</span>
      </div>
    );
  }

  if (err || !batch) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <p className="text-red-600 mb-4">{err ?? 'Batch not found'}</p>
          <Link href="/efos/anchors/tail" className="text-blue-600 hover:underline">
            Back to Tail Batches
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <header className="bg-white border-b border-gray-200 px-6 py-4">
        <div className="max-w-5xl mx-auto flex items-center justify-between">
          <div>
            <div className="flex items-center gap-3">
              <h1 className="text-xl font-bold text-gray-900 font-mono">
                {batch.batch_id.length > 20
                  ? `${batch.batch_id.slice(0, 10)}...${batch.batch_id.slice(-8)}`
                  : batch.batch_id}
              </h1>
              {statusBadge(batch.status)}
            </div>
            <p className="text-sm text-gray-500 mt-1">
              {batch.chain_id}/{batch.network} &middot; {batch.cadence} &middot;{' '}
              {batch.leaf_count} leaf{batch.leaf_count !== 1 ? 'es' : ''}
            </p>
          </div>
          <Link href="/efos/anchors/tail" className="text-sm text-blue-600 hover:underline">
            All Tail Batches
          </Link>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-6 space-y-6">
        {/* ─── Batch Summary ─────────────────────────────────── */}
        <div className="bg-white rounded-lg border border-gray-200 p-5">
          <h2 className="text-sm font-semibold text-gray-800 mb-4">Batch Summary</h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            <Field label="Batch ID" mono>{batch.batch_id}</Field>
            <Field label="Status">{statusBadge(batch.status)}</Field>
            <Field label="Chain">{batch.chain_id}/{batch.network}</Field>
            <Field label="Cadence">{batch.cadence}</Field>
            <Field label="Leaf Count">
              <span className="font-mono font-semibold">{batch.leaf_count}</span>
            </Field>
            <Field label="Window Start">
              {new Date(batch.window_start_at).toLocaleString()}
            </Field>
            <Field label="Window End">
              {new Date(batch.window_end_at).toLocaleString()}
            </Field>
            <Field label="Created">
              {new Date(batch.created_at).toLocaleString()}
            </Field>
          </div>
        </div>

        {/* ─── Anchor Integrity Status ────────────────────────── */}
        {batch.anchor_integrity && (
          <div
            className="rounded-lg border p-4 flex items-center gap-3"
            style={{
              backgroundColor: batch.anchor_integrity.ok ? '#0a1f15' : '#1f0a0a',
              borderColor: batch.anchor_integrity.ok ? '#166534' : '#7f1d1d',
            }}
          >
            <span
              className="inline-flex items-center rounded-full px-3 py-1 text-xs font-bold uppercase tracking-wide"
              style={{
                backgroundColor: batch.anchor_integrity.ok ? '#0d3320' : '#3b0d0d',
                color: batch.anchor_integrity.ok ? '#22c55e' : '#ef4444',
                border: `1px solid ${batch.anchor_integrity.ok ? '#166534' : '#7f1d1d'}`,
              }}
            >
              {batch.anchor_integrity.ok ? 'IMMUTABILITY OK' : 'IMMUTABILITY FAIL'}
            </span>

            {!batch.anchor_integrity.ok && batch.anchor_integrity.error_code && (
              <span className="text-xs font-mono" style={{ color: '#f87171' }}>
                [{batch.anchor_integrity.error_code}]{' '}
                {batch.anchor_integrity.error_message}
              </span>
            )}

            {batch.anchor_integrity_incident && (
              <Link
                href={batch.anchor_integrity_incident.drilldown_href}
                className="ml-auto inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-semibold no-underline"
                style={{
                  backgroundColor: '#2d0a0a',
                  color: '#f87171',
                  border: '1px solid #5c1a1a',
                }}
              >
                View incident &#x2197;
              </Link>
            )}
          </div>
        )}

        {/* ─── Merkle Root & Payload ─────────────────────────── */}
        <div className="bg-white rounded-lg border border-gray-200 p-5">
          <h2 className="text-sm font-semibold text-gray-800 mb-4">Commitment Details</h2>
          <div className="space-y-3">
            <Field label="Merkle Root" mono>{batch.merkle_root}</Field>
            <Field label="Payload SHA-256" mono>{batch.payload_sha256}</Field>
            {batch.tx_hash && (
              <Field label="Tx Hash" mono>{batch.tx_hash}</Field>
            )}
            {batch.submitted_at && (
              <Field label="Submitted At">
                {new Date(batch.submitted_at).toLocaleString()}
              </Field>
            )}
            {batch.confirmed_at && (
              <Field label="Confirmed At">
                <span className="text-green-700 font-semibold">
                  {new Date(batch.confirmed_at).toLocaleString()}
                </span>
              </Field>
            )}
          </div>
        </div>

        {/* ─── Anchor Config (snapshotted at creation) ────────── */}
        {batch.anchor_mode && (
          <div className="bg-white rounded-lg border border-gray-200 p-5">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-sm font-semibold text-gray-800">
                Anchor Config
                <span className="ml-2 text-xs font-normal text-gray-400">
                  snapshotted at creation
                </span>
              </h2>
              {batch.anchor_config_hash && (
                <span
                  className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-mono bg-green-50 text-green-700 border border-green-200"
                  title={`anchor_config_hash: ${batch.anchor_config_hash}`}
                >
                  Immutable
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <Field label="Anchor Mode">
                <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                  batch.anchor_mode === 'evm.event'
                    ? 'bg-blue-50 text-blue-700 border border-blue-200'
                    : 'bg-yellow-50 text-yellow-700 border border-yellow-200'
                }`}>
                  {batch.anchor_mode}
                  {batch.anchor_mode === 'evm.event' && (
                    <span className="ml-1 text-blue-400" title="Gold standard">&#9733;</span>
                  )}
                </span>
              </Field>
              {batch.anchor_contract_address && (
                <Field label="Contract Address" mono>
                  {batch.anchor_contract_address}
                </Field>
              )}
              {batch.anchor_event_sig && (
                <Field label="Event Signature" mono>
                  {batch.anchor_event_sig}
                </Field>
              )}
              {batch.anchor_fn_sig && (
                <Field label="Function Signature" mono>
                  {batch.anchor_fn_sig}
                </Field>
              )}
              {batch.rpc_provider_key && (
                <Field label="RPC Provider Key" mono>
                  {batch.rpc_provider_key}
                </Field>
              )}
              {batch.chain_registry_version != null && (
                <Field label="Registry Version">
                  <span className="font-mono">v{batch.chain_registry_version}</span>
                </Field>
              )}
            </div>
            {batch.anchor_config_hash && (
              <div className="mt-3 pt-3 border-t border-gray-100">
                <Field label="Config Hash" mono>
                  {batch.anchor_config_hash}
                </Field>
              </div>
            )}
          </div>
        )}

        {/* ─── §1.3  Proof Verify Panel ──────────────────────── */}
        <div
          className="rounded-lg border p-5"
          style={{
            backgroundColor: '#1a1a2e',
            borderColor: '#2a2a4a',
          }}
        >
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold" style={{ color: '#e0e0e0' }}>
              Merkle Proof Verify
            </h2>
            <div className="flex items-center gap-2">
              {/* Copy Merkle Root */}
              {batch.merkle_root && (
                <button
                  onClick={handleCopyRoot}
                  className="inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-medium"
                  style={{
                    backgroundColor: rootCopied ? '#0d3320' : '#1e1e3a',
                    color: rootCopied ? '#22c55e' : '#a0a0c0',
                    border: `1px solid ${rootCopied ? '#166534' : '#333'}`,
                  }}
                  title="Copy Merkle root to clipboard for manual cross-check"
                >
                  {rootCopied ? 'Copied!' : 'Copy root'}
                </button>
              )}

              {/* Verify on-chain (explorer deep link) */}
              {batch.explorer_tx_url ? (
                <a
                  href={batch.explorer_tx_url}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-semibold no-underline"
                  style={{
                    backgroundColor: '#1e3a5f',
                    color: '#60a5fa',
                    border: '1px solid #1e40af',
                  }}
                  title="Open the anchoring transaction in a block explorer"
                >
                  Verify on-chain &#x2197;
                </a>
              ) : (
                <span
                  className="inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs"
                  style={{ color: '#555' }}
                  title={
                    !batch.tx_hash
                      ? 'No tx_hash — batch not yet submitted'
                      : 'No explorer template configured for this chain'
                  }
                >
                  On-chain link unavailable
                </span>
              )}

              {/* Verify tx → commitment match (deterministic on-chain check) */}
              {batch.tx_hash ? (
                <button
                  onClick={handleVerifyTx}
                  disabled={txVerifyBusy}
                  className="inline-flex items-center gap-1 rounded px-2.5 py-1 text-xs font-semibold disabled:opacity-40"
                  style={{
                    backgroundColor: txVerifyBusy ? '#333' : '#1e3a2e',
                    color: '#4ade80',
                    border: '1px solid #166534',
                  }}
                  title="Fetch tx receipt via RPC and compare commitment to expected root"
                >
                  {txVerifyBusy ? 'Checking...' : 'Verify tx'}
                </button>
              ) : (
                <span className="text-xs" style={{ color: '#444' }}>
                  No tx to verify
                </span>
              )}

              {/* ON-CHAIN badge (from latest verification or batch state) */}
              {(txVerifyResult?.onchain_ok === true || batch.onchain_verified_ok === 1) && (
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold"
                  style={{ backgroundColor: '#0d3320', color: '#22c55e', border: '1px solid #166534' }}
                >
                  ON-CHAIN MATCH
                </span>
              )}
              {(txVerifyResult?.onchain_ok === false ||
                (batch.onchain_verified_ok === 0 && txVerifyResult === null)) && (
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold"
                  style={{ backgroundColor: '#3b0d0d', color: '#ef4444', border: '1px solid #7f1d1d' }}
                >
                  ON-CHAIN MISMATCH
                </span>
              )}

              {/* Merkle VERIFIED / FAILED badge */}
              {verifyOk === true && (
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold"
                  style={{ backgroundColor: '#0d3320', color: '#22c55e', border: '1px solid #166534' }}
                >
                  VERIFIED
                </span>
              )}
              {verifyOk === false && (
                <span
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold"
                  style={{ backgroundColor: '#3b0d0d', color: '#ef4444', border: '1px solid #7f1d1d' }}
                >
                  FAILED
                </span>
              )}
            </div>
          </div>

          <p className="text-xs mb-4" style={{ color: '#888' }}>
            Select an attestation leaf, then verify its Merkle inclusion proof using
            browser-side WebCrypto SHA-256. This recomputes the leaf hash and walks the
            sibling path to the root — no server trust required.
          </p>

          {/* Attestation selector */}
          <div className="flex items-center gap-3 mb-4">
            <label className="text-xs font-medium" style={{ color: '#aaa' }}>
              Attestation:
            </label>
            <select
              value={selectedAtt}
              onChange={(e) => {
                setSelectedAtt(e.target.value);
                setProof(null);
                setVerifyOk(null);
                setVerifyErr(null);
                setComputedRoot(null);
                setComputedLeaf(null);
              }}
              className="flex-1 rounded px-2.5 py-1.5 text-xs font-mono"
              style={{
                backgroundColor: '#16162a',
                color: '#d0d0d0',
                border: '1px solid #333',
              }}
            >
              {leaves.map((l) => (
                <option key={l.attestation_id} value={l.attestation_id}>
                  [{l.leaf_index}] {l.attestation_id}
                </option>
              ))}
            </select>
            <button
              onClick={fetchAndVerify}
              disabled={verifyBusy || !selectedAtt}
              className="px-4 py-1.5 rounded text-xs font-semibold disabled:opacity-40"
              style={{
                backgroundColor: verifyBusy ? '#333' : '#4f46e5',
                color: '#fff',
              }}
            >
              {verifyBusy ? 'Verifying...' : 'Verify Proof'}
            </button>
          </div>

          {/* Merkle verify error */}
          {verifyErr && (
            <div
              className="rounded p-3 mb-4 text-xs"
              style={{ backgroundColor: '#2d0a0a', color: '#f87171', border: '1px solid #5c1a1a' }}
            >
              {verifyErr}
            </div>
          )}

          {/* On-chain tx verification error */}
          {txVerifyErr && (
            <div
              className="rounded p-3 mb-4 text-xs"
              style={{ backgroundColor: '#2d0a0a', color: '#f87171', border: '1px solid #5c1a1a' }}
            >
              On-chain: {txVerifyErr}
            </div>
          )}

          {/* On-chain tx verification result */}
          {txVerifyResult && (
            <div
              className="rounded-lg p-4 mb-4"
              style={{
                backgroundColor: txVerifyResult.onchain_ok ? '#0a1f15' : '#1f0a0a',
                border: `1px solid ${txVerifyResult.onchain_ok ? '#166534' : '#7f1d1d'}`,
              }}
            >
              <div className="flex items-center gap-2 mb-2">
                <h3
                  className="text-xs font-semibold uppercase tracking-wide"
                  style={{ color: txVerifyResult.onchain_ok ? '#22c55e' : '#ef4444' }}
                >
                  {txVerifyResult.onchain_ok
                    ? 'On-chain commitment verified'
                    : 'On-chain commitment mismatch'}
                </h3>
                {txVerifyMode && (
                  <span
                    className="inline-flex items-center rounded px-1.5 py-0.5 text-xs font-mono"
                    style={{
                      backgroundColor: txVerifyMode === 'evm.event' ? '#0d1f33' : '#1f1a0d',
                      color: txVerifyMode === 'evm.event' ? '#60a5fa' : '#fbbf24',
                      border: `1px solid ${txVerifyMode === 'evm.event' ? '#1e40af' : '#92400e'}`,
                    }}
                    title={
                      txVerifyMode === 'evm.event'
                        ? 'Gold standard: verified via contract event logs'
                        : 'Fallback: verified via calldata marker parsing'
                    }
                  >
                    {txVerifyMode}
                  </span>
                )}
                <span className="text-xs" style={{ color: '#666' }}>
                  {new Date(txVerifyResult.checked_at).toLocaleString()}
                </span>
              </div>
              <div className="space-y-1.5 text-xs">
                {txVerifyResult.extracted_merkle_root && (
                  <div className="flex items-start gap-2">
                    <span className="w-32 shrink-0" style={{ color: '#666' }}>extracted root:</span>
                    <code className="font-mono break-all" style={{
                      color: txVerifyResult.onchain_ok ? '#4ade80' : '#f87171',
                    }}>
                      {txVerifyResult.extracted_merkle_root}
                    </code>
                  </div>
                )}
                {txVerifyResult.extracted_payload_sha256 && (
                  <div className="flex items-start gap-2">
                    <span className="w-32 shrink-0" style={{ color: '#666' }}>extracted payload:</span>
                    <code className="font-mono break-all" style={{
                      color: txVerifyResult.onchain_ok ? '#4ade80' : '#f87171',
                    }}>
                      {txVerifyResult.extracted_payload_sha256}
                    </code>
                  </div>
                )}
                {txVerifyResult.error_message && (
                  <div className="flex items-start gap-2">
                    <span className="w-32 shrink-0" style={{ color: '#666' }}>error:</span>
                    <span style={{ color: '#f87171' }}>
                      [{txVerifyResult.error_code}] {txVerifyResult.error_message}
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Proof results */}
          {proof && (
            <div className="space-y-4">
              {/* Hash comparison grid */}
              <div
                className="rounded-lg p-4"
                style={{ backgroundColor: '#16162a', border: '1px solid #2a2a4a' }}
              >
                <h3
                  className="text-xs font-semibold uppercase tracking-wide mb-3"
                  style={{ color: '#888' }}
                >
                  Hash Comparison
                </h3>
                <div className="space-y-3">
                  {/* Leaf hash row */}
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-xs font-medium" style={{ color: '#aaa' }}>
                        Leaf Hash
                      </span>
                      {computedLeaf !== null && (
                        <span
                          className="text-xs font-bold"
                          style={{
                            color: computedLeaf === proof.leaf_hash ? '#22c55e' : '#ef4444',
                          }}
                        >
                          {computedLeaf === proof.leaf_hash ? 'MATCH' : 'MISMATCH'}
                        </span>
                      )}
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-start gap-2">
                        <span className="text-xs w-16 shrink-0" style={{ color: '#666' }}>
                          server:
                        </span>
                        <code
                          className="text-xs break-all font-mono"
                          style={{ color: '#d0d0d0' }}
                        >
                          {proof.leaf_hash}
                        </code>
                      </div>
                      {computedLeaf && (
                        <div className="flex items-start gap-2">
                          <span className="text-xs w-16 shrink-0" style={{ color: '#666' }}>
                            local:
                          </span>
                          <code
                            className="text-xs break-all font-mono"
                            style={{
                              color:
                                computedLeaf === proof.leaf_hash ? '#22c55e' : '#ef4444',
                            }}
                          >
                            {computedLeaf}
                          </code>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Merkle root row */}
                  <div>
                    <div className="flex items-center gap-2 mb-1">
                      <span className="text-xs font-medium" style={{ color: '#aaa' }}>
                        Merkle Root
                      </span>
                      {computedRoot !== null && (
                        <span
                          className="text-xs font-bold"
                          style={{
                            color: computedRoot === proof.merkle_root ? '#22c55e' : '#ef4444',
                          }}
                        >
                          {computedRoot === proof.merkle_root ? 'MATCH' : 'MISMATCH'}
                        </span>
                      )}
                    </div>
                    <div className="space-y-1">
                      <div className="flex items-start gap-2">
                        <span className="text-xs w-16 shrink-0" style={{ color: '#666' }}>
                          anchored:
                        </span>
                        <code
                          className="text-xs break-all font-mono"
                          style={{ color: '#d0d0d0' }}
                        >
                          {proof.merkle_root}
                        </code>
                      </div>
                      {computedRoot && (
                        <div className="flex items-start gap-2">
                          <span className="text-xs w-16 shrink-0" style={{ color: '#666' }}>
                            computed:
                          </span>
                          <code
                            className="text-xs break-all font-mono"
                            style={{
                              color:
                                computedRoot === proof.merkle_root ? '#22c55e' : '#ef4444',
                            }}
                          >
                            {computedRoot}
                          </code>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Proof path (siblings) */}
              <div
                className="rounded-lg p-4"
                style={{ backgroundColor: '#16162a', border: '1px solid #2a2a4a' }}
              >
                <h3
                  className="text-xs font-semibold uppercase tracking-wide mb-3"
                  style={{ color: '#888' }}
                >
                  Proof Path ({proof.siblings.length} sibling{proof.siblings.length !== 1 ? 's' : ''})
                </h3>
                {proof.siblings.length === 0 ? (
                  <p className="text-xs" style={{ color: '#666' }}>
                    Single-leaf tree — no siblings required.
                  </p>
                ) : (
                  <div className="space-y-1">
                    {proof.siblings.map((sib, i) => (
                      <div key={i} className="flex items-center gap-2">
                        <span
                          className="text-xs font-mono w-5 text-right"
                          style={{ color: '#555' }}
                        >
                          {i}
                        </span>
                        <span
                          className="inline-flex items-center rounded px-1.5 py-0.5 text-xs font-mono"
                          style={{
                            backgroundColor: sib.side === 'left' ? '#1e293b' : '#1e1b2e',
                            color: sib.side === 'left' ? '#60a5fa' : '#c084fc',
                            border: `1px solid ${sib.side === 'left' ? '#1e40af' : '#6b21a8'}`,
                          }}
                        >
                          {sib.side === 'left' ? 'L' : 'R'}
                        </span>
                        <code
                          className="text-xs font-mono break-all"
                          style={{ color: '#999' }}
                        >
                          {sib.hash}
                        </code>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Leaf fields */}
              <div
                className="rounded-lg p-4"
                style={{ backgroundColor: '#16162a', border: '1px solid #2a2a4a' }}
              >
                <h3
                  className="text-xs font-semibold uppercase tracking-wide mb-3"
                  style={{ color: '#888' }}
                >
                  Leaf Fields
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <div>
                    <span style={{ color: '#666' }}>attestation_id</span>
                    <p className="font-mono break-all" style={{ color: '#d0d0d0' }}>
                      {proof.attestation_id}
                    </p>
                  </div>
                  <div>
                    <span style={{ color: '#666' }}>tail_event_hash</span>
                    <p className="font-mono break-all" style={{ color: '#d0d0d0' }}>
                      {proof.leaf_fields.tail_event_hash}
                    </p>
                  </div>
                  <div>
                    <span style={{ color: '#666' }}>event_count</span>
                    <p className="font-mono" style={{ color: '#d0d0d0' }}>
                      {proof.leaf_fields.event_count}
                    </p>
                  </div>
                </div>
              </div>

              {/* Contract + batch meta */}
              <div
                className="rounded-lg p-4"
                style={{ backgroundColor: '#16162a', border: '1px solid #2a2a4a' }}
              >
                <h3
                  className="text-xs font-semibold uppercase tracking-wide mb-3"
                  style={{ color: '#888' }}
                >
                  Leaf Contract
                </h3>
                <div className="space-y-1.5 text-xs">
                  <div className="flex gap-2">
                    <span className="w-32 shrink-0" style={{ color: '#666' }}>leaf_hash</span>
                    <code className="font-mono" style={{ color: '#aaa' }}>
                      {proof.leaf_contract.leaf_hash_formula}
                    </code>
                  </div>
                  <div className="flex gap-2">
                    <span className="w-32 shrink-0" style={{ color: '#666' }}>parent_hash</span>
                    <code className="font-mono" style={{ color: '#aaa' }}>
                      {proof.leaf_contract.parent_hash_formula}
                    </code>
                  </div>
                  <div className="flex gap-2">
                    <span className="w-32 shrink-0" style={{ color: '#666' }}>odd_rule</span>
                    <code className="font-mono" style={{ color: '#aaa' }}>
                      {proof.leaf_contract.odd_rule}
                    </code>
                  </div>
                  <div className="flex gap-2">
                    <span className="w-32 shrink-0" style={{ color: '#666' }}>encoding</span>
                    <code className="font-mono" style={{ color: '#aaa' }}>
                      {proof.leaf_contract.encoding}
                    </code>
                  </div>
                  <div className="flex gap-2">
                    <span className="w-32 shrink-0" style={{ color: '#666' }}>hash</span>
                    <code className="font-mono" style={{ color: '#aaa' }}>
                      {proof.leaf_contract.hash}
                    </code>
                  </div>
                </div>
              </div>

              {/* Batch meta */}
              <div
                className="rounded-lg p-4"
                style={{ backgroundColor: '#16162a', border: '1px solid #2a2a4a' }}
              >
                <h3
                  className="text-xs font-semibold uppercase tracking-wide mb-3"
                  style={{ color: '#888' }}
                >
                  Batch Meta
                </h3>
                <div className="space-y-1.5 text-xs">
                  <div className="flex gap-2">
                    <span className="w-28 shrink-0" style={{ color: '#666' }}>status</span>
                    <span style={{ color: '#d0d0d0' }}>{proof.batch_meta.status}</span>
                  </div>
                  <div className="flex gap-2">
                    <span className="w-28 shrink-0" style={{ color: '#666' }}>tx_hash</span>
                    <code className="font-mono break-all" style={{ color: '#d0d0d0' }}>
                      {proof.batch_meta.tx_hash ?? '—'}
                    </code>
                  </div>
                  <div className="flex gap-2">
                    <span className="w-28 shrink-0" style={{ color: '#666' }}>payload_sha256</span>
                    <code className="font-mono break-all" style={{ color: '#d0d0d0' }}>
                      {proof.batch_meta.payload_sha256}
                    </code>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Empty state when no proof fetched */}
          {!proof && !verifyBusy && !verifyErr && (
            <p className="text-xs text-center py-4" style={{ color: '#555' }}>
              Select an attestation and click &quot;Verify Proof&quot; to run browser-side
              Merkle verification.
            </p>
          )}
        </div>

        {/* ─── Leaves Table ──────────────────────────────────── */}
        <div className="bg-white rounded-lg border border-gray-200 p-5">
          <h2 className="text-sm font-semibold text-gray-800 mb-4">
            Batch Leaves
            <span className="ml-2 text-xs font-normal text-gray-400">
              ({leaves.length})
            </span>
          </h2>

          {leaves.length === 0 ? (
            <p className="text-sm text-gray-400 text-center py-4">No leaves in this batch.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-gray-100 text-gray-400 uppercase tracking-wide">
                    <th className="text-left py-2 pr-3 font-medium">#</th>
                    <th className="text-left py-2 pr-3 font-medium">Attestation ID</th>
                    <th className="text-left py-2 pr-3 font-medium">Tail Event Hash</th>
                    <th className="text-right py-2 pr-3 font-medium">Events</th>
                    <th className="text-left py-2 pr-3 font-medium">Last Event</th>
                    <th className="text-left py-2 font-medium">Leaf Hash</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-50">
                  {leaves.map((l) => (
                    <tr
                      key={l.leaf_index}
                      className={`${
                        selectedAtt === l.attestation_id ? 'bg-indigo-50' : 'hover:bg-gray-50'
                      } transition-colors cursor-pointer`}
                      onClick={() => {
                        setSelectedAtt(l.attestation_id);
                        setProof(null);
                        setVerifyOk(null);
                        setVerifyErr(null);
                        setComputedRoot(null);
                        setComputedLeaf(null);
                      }}
                    >
                      <td className="py-2 pr-3 font-mono text-gray-500">{l.leaf_index}</td>
                      <td className="py-2 pr-3 font-mono text-gray-800">
                        {l.attestation_id.length > 24
                          ? `${l.attestation_id.slice(0, 10)}...${l.attestation_id.slice(-8)}`
                          : l.attestation_id}
                      </td>
                      <td className="py-2 pr-3 font-mono text-gray-500">
                        {l.tail_event_hash.slice(0, 16)}...
                      </td>
                      <td className="py-2 pr-3 text-right font-mono font-semibold text-gray-700">
                        {l.event_count}
                      </td>
                      <td className="py-2 pr-3 text-gray-500">
                        {new Date(l.last_event_at).toLocaleString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </td>
                      <td className="py-2 font-mono text-gray-500">
                        {l.leaf_hash.slice(0, 16)}...
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {/* ─── Payload JSON (collapsible) ────────────────────── */}
        <details className="bg-white rounded-lg border border-gray-200">
          <summary className="px-5 py-3 text-sm font-semibold text-gray-800 cursor-pointer hover:bg-gray-50">
            Payload JSON
          </summary>
          <div className="px-5 pb-4">
            <pre className="text-xs bg-gray-50 border border-gray-200 rounded p-3 overflow-x-auto whitespace-pre-wrap break-all font-mono text-gray-700">
              {(() => {
                try {
                  return JSON.stringify(JSON.parse(batch.payload_json), null, 2);
                } catch {
                  return batch.payload_json;
                }
              })()}
            </pre>
          </div>
        </details>
      </main>
    </div>
  );
}
