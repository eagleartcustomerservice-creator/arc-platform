'use client';

import { useState, useEffect, useCallback } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { apiFetch, ApiError } from '../../../../../../lib/api';

// ── Types ──────────────────────────────────────────────────────

interface BatchRecord {
  batch_id: string;
  chain_id: string;
  network: string;
  cadence: string;
  window_end_at: string;
  created_at: string;

  head_seq: number;
  head_event_hash: string;

  leaf_hash: string;
  merkle_root: string;
  payload_json: string;
  payload_sha256: string;

  status: string;
  tx_hash: string | null;
  submitted_at: string | null;
  confirmed_at: string | null;

  anchor_mode: string | null;
  anchor_contract_address: string | null;
  anchor_event_sig: string | null;
  anchor_fn_sig: string | null;
  chain_registry_version: number | null;
  rpc_provider_key: string | null;
  anchor_config_hash: string | null;

  explorer_tx_url_template: string | null;
  explorer_tx_url: string | null;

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
    case 'failed':
      return (
        <span className="inline-flex items-center gap-1 rounded-full px-3 py-1 text-sm font-semibold bg-red-100 text-red-800 border border-red-200">
          Failed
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

export default function OpsLedgerAnchorDetailPage() {
  const params = useParams<{ batch_id: string }>();
  const batchId = params?.batch_id ?? '';

  const [batch, setBatch] = useState<BatchRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  // On-chain verification state
  const [txVerifyBusy, setTxVerifyBusy] = useState(false);
  const [txVerifyResult, setTxVerifyResult] = useState<OnchainVerifyResult | null>(null);
  const [txVerifyErr, setTxVerifyErr] = useState<string | null>(null);
  const [txVerifyMode, setTxVerifyMode] = useState<string | null>(null);

  // Copy state
  const [rootCopied, setRootCopied] = useState(false);

  const load = useCallback(async () => {
    if (!batchId) return;
    setLoading(true);
    setErr(null);
    try {
      const data = await apiFetch<{
        batch: BatchRecord;
        anchor_integrity: BatchRecord['anchor_integrity'];
        anchor_integrity_incident: BatchRecord['anchor_integrity_incident'];
      }>(`/v1/efos/ops/ledger/anchors/batches/${encodeURIComponent(batchId)}`);
      const b = data.batch ?? null;
      if (b) {
        b.anchor_integrity = data.anchor_integrity;
        b.anchor_integrity_incident = data.anchor_integrity_incident;
      }
      setBatch(b);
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
  }, [batchId]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCopyRoot = useCallback(async () => {
    if (!batch?.merkle_root) return;
    await navigator.clipboard.writeText(batch.merkle_root);
    setRootCopied(true);
    setTimeout(() => setRootCopied(false), 2000);
  }, [batch?.merkle_root]);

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
      }>(`/v1/efos/ops/ledger/anchors/batches/${encodeURIComponent(batchId)}/verify-onchain`, {
        method: 'POST',
      });
      setTxVerifyResult(data.result);
      setTxVerifyMode(data.anchor_mode);
      // Refresh to pick up updated verification columns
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

  }, [batchId]);

  // ── Loading / Error states ─────────────────────────────────

  if (loading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <span className="text-gray-400">Loading ops ledger anchor batch...</span>
      </div>
    );
  }

  if (err || !batch) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="text-center">
          <p className="text-red-600 mb-4">{err ?? 'Batch not found'}</p>
          <Link href="/efos/ops/ledger/anchors" className="text-blue-600 hover:underline">
            Back to Ops Ledger Anchors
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
              head seq {batch.head_seq}
            </p>
          </div>
          <Link href="/efos/ops/ledger/anchors" className="text-sm text-blue-600 hover:underline">
            All Ops Ledger Anchors
          </Link>
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-6 py-6 space-y-6">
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

        {/* ─── Batch Summary ─────────────────────────────────── */}
        <div className="bg-white rounded-lg border border-gray-200 p-5">
          <h2 className="text-sm font-semibold text-gray-800 mb-4">Batch Summary</h2>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            <Field label="Batch ID" mono>{batch.batch_id}</Field>
            <Field label="Status">{statusBadge(batch.status)}</Field>
            <Field label="Chain">{batch.chain_id}/{batch.network}</Field>
            <Field label="Cadence">{batch.cadence}</Field>
            <Field label="Window End">
              {new Date(batch.window_end_at).toLocaleString()}
            </Field>
            <Field label="Created">
              {new Date(batch.created_at).toLocaleString()}
            </Field>
          </div>
        </div>

        {/* ─── Ops Ledger Head Snapshot ────────────────────────── */}
        <div className="bg-white rounded-lg border border-gray-200 p-5">
          <h2 className="text-sm font-semibold text-gray-800 mb-4">
            Ops Ledger Head Snapshot
          </h2>
          <div className="space-y-3">
            <Field label="Head Sequence" mono>
              <span className="font-semibold">{batch.head_seq}</span>
            </Field>
            <Field label="Head Event Hash" mono>{batch.head_event_hash}</Field>
            <Field label="Leaf Hash" mono>{batch.leaf_hash}</Field>
          </div>
        </div>

        {/* ─── Commitment Details ─────────────────────────────── */}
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

        {/* ─── On-chain Verify Panel ──────────────────────────── */}
        <div
          className="rounded-lg border p-5"
          style={{
            backgroundColor: '#1a1a2e',
            borderColor: '#2a2a4a',
          }}
        >
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-sm font-semibold" style={{ color: '#e0e0e0' }}>
              On-chain Verification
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
                  title="Copy Merkle root to clipboard"
                >
                  {rootCopied ? 'Copied!' : 'Copy root'}
                </button>
              )}

              {/* Explorer link */}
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

              {/* Verify tx button */}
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
                  {txVerifyBusy ? 'Checking...' : 'Verify now'}
                </button>
              ) : (
                <span className="text-xs" style={{ color: '#444' }}>
                  No tx to verify
                </span>
              )}

              {/* ON-CHAIN badges */}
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
            </div>
          </div>

          <p className="text-xs mb-4" style={{ color: '#888' }}>
            Verifies that the on-chain transaction receipt contains a commitment event
            matching this batch&apos;s Merkle root and payload SHA-256.
          </p>

          {/* On-chain verification error */}
          {txVerifyErr && (
            <div
              className="rounded p-3 mb-4 text-xs"
              style={{ backgroundColor: '#2d0a0a', color: '#f87171', border: '1px solid #5c1a1a' }}
            >
              On-chain: {txVerifyErr}
            </div>
          )}

          {/* On-chain verification result */}
          {txVerifyResult && (
            <div
              className="rounded-lg p-4"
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

          {/* Stored verification state */}
          {!txVerifyResult && batch.onchain_verified_at && (
            <div className="text-xs" style={{ color: '#888' }}>
              Last verified: {new Date(batch.onchain_verified_at).toLocaleString()}
              {batch.onchain_verified_error && (
                <span style={{ color: '#f87171' }}> — {batch.onchain_verified_error}</span>
              )}
            </div>
          )}
        </div>

        {/* ─── Payload JSON (collapsible) ────────────────────── */}
        {batch.payload_json && (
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
        )}
      </main>
    </div>
  );
}
