'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { apiFetch } from '../../../../lib/api';
import { SignedAttachEvidenceModal } from '../../cms/components/SignedAttachEvidenceModal';

type Props = {
  open: boolean;
  onClose: () => void;
  scopeType: 'printer' | 'queue';
  scopeId: string;
  onExecuted?: (result: {
    action_id: string;
    approval?: { required: boolean; approval_request_id: string | null };
  }) => void;
};

interface ProofStatus {
  ok: boolean;
  proof: {
    evidence_id: string;
    evidence_type: string;
    evidence_sha256: string;
    created_at: string;
  } | null;
  source: 'incident' | 'scope' | null;
  incident_id: string | null;
  accepted_kinds: string[];
  since: string | null;
}

interface ProofCandidate {
  evidence_id: string;
  evidence_type: string;
  evidence_sha256: string;
  created_at: string;
  source: 'incident' | 'scope';
  incident_id: string | null;
}

interface CandidatesResponse {
  ok: boolean;
  scope_type: string;
  scope_id: string;
  incident_id: string | null;
  accepted_kinds: string[];
  window_hours: number;
  since: string;
  candidates: ProofCandidate[];
}

interface BundleResponse {
  ok: boolean;
  evidence_id: string;
  incident_id: string;
  evidence_type: string;
  evidence_sha256: string;
  bundle_schema: string;
  artifact_count: number;
  artifacts: Array<{ evidence_id: string; evidence_type: string; evidence_sha256: string }>;
  created_at: string;
}

interface TestPrintJob {
  job_id: string;
  status: string;
  scope_type: string;
  scope_id: string;
  frozen_incident_id: string | null;
  title: string | null;
  error_code: string | null;
  error_message: string | null;
  created_at: string;
  finished_at: string | null;
}

const PROOF_KIND_LABELS: Record<string, string> = {
  efos_test_print_manifest: 'EFOS Test Print Manifest',
  cms_verify_bundle: 'CMS Verify Bundle',
  calibration_approval_bundle: 'Calibration Approval Attestation',
};

const TEST_PRINT_STATUS_LABELS: Record<string, { label: string; color: string }> = {
  queued: { label: 'Queued', color: 'text-gray-600' },
  claimed: { label: 'Claimed', color: 'text-blue-600' },
  decoding: { label: 'Decoding', color: 'text-blue-600' },
  geometry: { label: 'Geometry', color: 'text-blue-600' },
  color: { label: 'Color Transform', color: 'text-blue-600' },
  screening: { label: 'Screening', color: 'text-blue-600' },
  packing: { label: 'Packing', color: 'text-blue-600' },
  spooling: { label: 'Spooling', color: 'text-blue-600' },
  completed: { label: 'Completed', color: 'text-green-700' },
  failed: { label: 'Failed', color: 'text-red-700' },
  canceled: { label: 'Canceled', color: 'text-gray-500' },
};

const TERMINAL_STATUSES = new Set(['completed', 'failed', 'canceled']);

export function UnfreezeBindingModal({ open, onClose, scopeType, scopeId, onExecuted }: Props) {
  const [ticketId, setTicketId] = useState('');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Proof status
  const [proof, setProof] = useState<ProofStatus | null>(null);
  const [proofBusy, setProofBusy] = useState(false);

  // Candidates
  const [candidates, setCandidates] = useState<ProofCandidate[]>([]);
  const [candidatesBusy, setCandidatesBusy] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [bundleNote, setBundleNote] = useState('');

  // Bundle creation
  const [bundleBusy, setBundleBusy] = useState(false);
  const [bundleResult, setBundleResult] = useState<BundleResponse | null>(null);

  // EFOS test print
  const [testJobId, setTestJobId] = useState<string | null>(null);
  const [testJobStatus, setTestJobStatus] = useState<string | null>(null);
  const [testBusy, setTestBusy] = useState(false);
  const pollCancelRef = useRef(false);

  // Signed attach
  const [attachOpen, setAttachOpen] = useState(false);
  const [attachLinkType, setAttachLinkType] = useState<string>('incident');
  const [attachLinkId, setAttachLinkId] = useState<string>('');

  // Result
  const [result, setResult] = useState<{
    action_id: string;
    approval: { required: boolean; approval_request_id: string | null };
    committed?: boolean;
    approval_pending?: boolean;
  } | null>(null);

  // ── Load proof status ──
  const loadProofStatus = useCallback(async () => {
    if (!scopeId) return;
    setProofBusy(true);
    try {
      const data = await apiFetch<ProofStatus>(
        `/v1/admin/scope/proof-status/${encodeURIComponent(scopeType)}/${encodeURIComponent(scopeId)}`,
      );
      setProof(data);
    } catch {
      setProof(null);
    } finally {
      setProofBusy(false);
    }
  }, [scopeType, scopeId]);

  // ── Load candidates ──
  const loadCandidates = useCallback(async () => {
    if (!scopeId) return;
    setCandidatesBusy(true);
    try {
      const data = await apiFetch<CandidatesResponse>(
        `/v1/admin/scope/proof/candidates/${encodeURIComponent(scopeType)}/${encodeURIComponent(scopeId)}`,
      );
      setCandidates(data.candidates);
    } catch {
      setCandidates([]);
    } finally {
      setCandidatesBusy(false);
    }
  }, [scopeType, scopeId]);

  useEffect(() => {
    if (open && scopeId) {
      loadProofStatus();
      loadCandidates();
    }
  }, [open, scopeId, loadProofStatus, loadCandidates]);

  // ── Poll test print job ──
  useEffect(() => {
    if (!testJobId) return;
    pollCancelRef.current = false;

    async function poll() {
      while (!pollCancelRef.current) {
        try {
          const d = await apiFetch<{ ok: boolean; job: TestPrintJob }>(
            `/v1/admin/scope/test-print/${encodeURIComponent(testJobId!)}`,
          );
          const st = d.job?.status ?? 'unknown';
          setTestJobStatus(st);

          if (TERMINAL_STATUSES.has(st)) {
            // If completed, finalize to write evidence (worker may have already done this)
            if (st === 'completed') {
              try {
                await apiFetch(`/v1/admin/scope/test-print/${encodeURIComponent(testJobId!)}/finalize`, {
                  method: 'POST',
                  body: JSON.stringify({}),
                });
              } catch {
                // Already finalized or evidence already written — ok
              }
            }
            // Refresh candidates + proof
            await Promise.all([loadCandidates(), loadProofStatus()]);
            return;
          }
        } catch {
          // Network error — keep polling
        }
        await new Promise((r) => setTimeout(r, 1500));
      }
    }

    poll().catch(() => {});
    return () => { pollCancelRef.current = true; };
  }, [testJobId, loadCandidates, loadProofStatus]);

  if (!open) return null;

  function toggleCandidate(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  // ── Run EFOS test print ──
  async function handleRunTestPrint() {
    if (!scopeId) return;
    setTestBusy(true);
    setError(null);
    try {
      const r = await apiFetch<{ ok: boolean; job_id: string; status: string }>(
        '/v1/admin/scope/test-print',
        {
          method: 'POST',
          body: JSON.stringify({
            scope_type: scopeType,
            scope_id: scopeId,
            note: 'Unfreeze proof test print',
          }),
        },
      );
      setTestJobId(r.job_id);
      setTestJobStatus(r.status);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to start test print');
    } finally {
      setTestBusy(false);
    }
  }

  // ── Create proof bundle from selected artifacts ──
  async function handleCreateBundle() {
    if (!scopeId || selectedIds.size === 0) return;
    setBundleBusy(true);
    setError(null);

    try {
      const res = await apiFetch<BundleResponse>('/v1/admin/scope/proof/bundle', {
        method: 'POST',
        body: JSON.stringify({
          scope_type: scopeType,
          scope_id: scopeId,
          selected_evidence_ids: Array.from(selectedIds),
          note: bundleNote.trim() || undefined,
        }),
      });

      setBundleResult(res);

      if (res.incident_id) {
        setAttachLinkType('incident');
        setAttachLinkId(res.incident_id);
      } else {
        setAttachLinkType(scopeType === 'printer' ? 'scope_printer' : 'scope_queue');
        setAttachLinkId(scopeId);
      }

      await Promise.all([loadProofStatus(), loadCandidates()]);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Bundle creation failed');
    } finally {
      setBundleBusy(false);
    }
  }

  // ── Prepare + Commit unfreeze ──
  async function handlePrepareAndCommit() {
    if (!scopeId) return;
    setBusy(true);
    setError(null);

    try {
      const prep = await apiFetch<{
        ok: boolean;
        action_id: string;
        canonical_json: string;
        canonical_sha256: string;
        approval: { required: boolean; approval_request_id: string | null; reason: string | null };
      }>('/v1/admin/scope/unfreeze/prepare', {
        method: 'POST',
        body: JSON.stringify({
          scope_type: scopeType,
          scope_id: scopeId,
          ticket_id: ticketId.trim().toUpperCase(),
          reason: reason.trim(),
        }),
      });

      if (prep.approval.required) {
        setResult({
          action_id: prep.action_id,
          approval: prep.approval,
          approval_pending: true,
        });
        onExecuted?.({ action_id: prep.action_id, approval: prep.approval });
        return;
      }

      const commit = await apiFetch<{
        ok: boolean;
        scope_type: string;
        scope_id: string;
        rollback_bundle_sha256?: string;
      }>('/v1/admin/scope/unfreeze/commit', {
        method: 'POST',
        body: JSON.stringify({ action_id: prep.action_id }),
      });

      setResult({
        action_id: prep.action_id,
        approval: prep.approval,
        committed: commit.ok,
      });
      onExecuted?.({ action_id: prep.action_id, approval: prep.approval });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unfreeze failed');
    } finally {
      setBusy(false);
    }
  }

  const reasonValid = reason.trim().length >= 30;
  const ticketValid = /^[A-Z][A-Z0-9]+-\d{1,10}$/i.test(ticketId.trim());
  const proofOk = proof?.ok === true;
  const testPrintTerminal = testJobStatus ? TERMINAL_STATUSES.has(testJobStatus) : false;
  const testPrintRunning = testJobId != null && !testPrintTerminal;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
      <div className="bg-white rounded-2xl border shadow-lg p-6 w-full max-w-xl space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <div className="text-sm font-semibold">Unfreeze Transport Binding (Governed)</div>
          <button className="rounded-xl border px-3 py-2 text-sm" onClick={onClose}>
            Close
          </button>
        </div>

        <div className="rounded-xl border p-3 bg-gray-50">
          <div className="text-xs font-mono text-gray-600">
            scope: {scopeType}:{scopeId}
          </div>
        </div>

        {error && (
          <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* ── Proof Status Panel ── */}
        <div className="rounded-2xl border p-4 space-y-3">
          <div className="text-sm font-semibold">Proof Status</div>

          {proofBusy ? (
            <div className="text-xs text-gray-500">Checking proof evidence...</div>
          ) : proofOk ? (
            <div className="rounded-xl border border-green-200 p-3 bg-green-50 space-y-1">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-green-500 inline-block" />
                <span className="text-sm font-semibold text-green-800">Proof found</span>
              </div>
              <div className="text-xs font-mono text-green-700 space-y-0.5">
                <div>kind: {proof!.proof!.evidence_type}</div>
                <div>id: {proof!.proof!.evidence_id}</div>
                <div>sha256: {proof!.proof!.evidence_sha256.slice(0, 16)}...</div>
                <div>created: {proof!.proof!.created_at}</div>
                <div>source: {proof!.source}</div>
              </div>
            </div>
          ) : (
            <div className="rounded-xl border border-red-200 p-3 bg-red-50 space-y-2">
              <div className="flex items-center gap-2">
                <span className="w-2 h-2 rounded-full bg-red-500 inline-block" />
                <span className="text-sm font-semibold text-red-800">Proof missing</span>
              </div>
              <div className="text-xs text-red-700">
                Required within last 24h. Accepted:
              </div>
              <ul className="text-xs text-red-700 space-y-0.5">
                {(proof?.accepted_kinds ?? []).map((kind) => (
                  <li key={kind} className="flex items-center gap-1.5">
                    <span className="w-1 h-1 rounded-full bg-red-400 inline-block" />
                    {PROOF_KIND_LABELS[kind] ?? kind}
                  </li>
                ))}
              </ul>
              {proof?.incident_id && (
                <div className="text-xs font-mono text-red-600">
                  incident: {proof.incident_id}
                </div>
              )}
            </div>
          )}

          <button
            className="rounded-xl border px-3 py-1.5 text-xs hover:bg-gray-50 disabled:opacity-40"
            onClick={async () => { await loadProofStatus(); await loadCandidates(); }}
            disabled={proofBusy || candidatesBusy}
          >
            {proofBusy ? 'Checking...' : 'Refresh'}
          </button>
        </div>

        {/* ── EFOS Test Print ── */}
        {!proofOk && !result && (
          <div className="rounded-2xl border p-4 space-y-3">
            <div className="text-sm font-semibold">EFOS Test Print</div>
            <div className="text-xs text-gray-500">
              Run a scope-bound test print. On completion, evidence is automatically
              created and linked to the freeze incident.
            </div>

            <div className="flex gap-2 items-center">
              <button
                className="rounded-xl border px-3 py-2 text-xs bg-indigo-600 text-white hover:bg-indigo-700 disabled:opacity-50"
                onClick={handleRunTestPrint}
                disabled={testBusy || testPrintRunning}
              >
                {testBusy ? 'Starting...' : testPrintRunning ? 'Running...' : 'Run EFOS test print'}
              </button>

              {testJobId && (
                <div className="flex-1 min-w-0">
                  <div className="text-xs font-mono text-gray-600 truncate">
                    job: {testJobId}
                  </div>
                  {testJobStatus && (
                    <div className={`text-xs font-semibold ${TEST_PRINT_STATUS_LABELS[testJobStatus]?.color ?? 'text-gray-600'}`}>
                      {TEST_PRINT_STATUS_LABELS[testJobStatus]?.label ?? testJobStatus}
                      {testPrintRunning && (
                        <span className="ml-1.5 inline-block w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse" />
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {testJobStatus === 'failed' && (
              <div className="rounded-xl border border-red-200 bg-red-50 p-2 text-xs text-red-700">
                Test print failed. Check EFOS logs and retry.
              </div>
            )}

            {testJobStatus === 'completed' && (
              <div className="rounded-xl border border-green-200 bg-green-50 p-2 text-xs text-green-700">
                Test print completed. Evidence should appear in candidates below.
              </div>
            )}
          </div>
        )}

        {/* ── Proof Artifact Registry (multi-select) ── */}
        {!proofOk && !result && (
          <div className="rounded-2xl border p-4 space-y-3">
            <div className="text-sm font-semibold">Proof Artifacts</div>
            <div className="text-xs text-gray-500">
              Select 1+ proof sources to create a verified proof bundle.
            </div>

            {candidatesBusy ? (
              <div className="text-xs text-gray-400">Loading candidates...</div>
            ) : candidates.length === 0 ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-700 space-y-1">
                <div className="font-semibold">No proof artifacts found</div>
                <div>
                  No evidence of accepted kind was found within the 24h freshness window.
                  Run an EFOS test print above, or complete a CMS verify bundle or calibration approval.
                </div>
              </div>
            ) : (
              <div className="space-y-1.5 max-h-48 overflow-y-auto">
                {candidates.map((c) => (
                  <label
                    key={c.evidence_id}
                    className={`flex items-start gap-2 rounded-xl border p-2.5 cursor-pointer transition-colors ${
                      selectedIds.has(c.evidence_id)
                        ? 'border-blue-400 bg-blue-50'
                        : 'border-gray-200 hover:bg-gray-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      className="mt-0.5"
                      checked={selectedIds.has(c.evidence_id)}
                      onChange={() => toggleCandidate(c.evidence_id)}
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-semibold">
                        {PROOF_KIND_LABELS[c.evidence_type] ?? c.evidence_type}
                      </div>
                      <div className="text-xs font-mono text-gray-500 space-y-0.5">
                        <div className="truncate">id: {c.evidence_id}</div>
                        <div className="truncate">sha256: {c.evidence_sha256.slice(0, 24)}...</div>
                        <div>created: {c.created_at}</div>
                        <div>source: {c.source}</div>
                      </div>
                    </div>
                  </label>
                ))}
              </div>
            )}

            {candidates.length > 0 && (
              <div className="space-y-2">
                <input
                  className="w-full rounded-xl border p-2 text-xs"
                  placeholder="Note (optional)"
                  value={bundleNote}
                  onChange={(e) => setBundleNote(e.target.value)}
                />

                <div className="flex gap-2">
                  <button
                    className="rounded-xl border px-3 py-1.5 text-xs bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-50"
                    onClick={handleCreateBundle}
                    disabled={bundleBusy || selectedIds.size === 0}
                  >
                    {bundleBusy
                      ? 'Creating bundle...'
                      : `Create proof bundle (${selectedIds.size} selected)`}
                  </button>
                </div>
              </div>
            )}

            {/* Bundle created — offer signed attach */}
            {bundleResult && (
              <div className="rounded-xl border border-green-200 bg-green-50 p-3 space-y-1.5">
                <div className="flex items-center gap-2">
                  <span className="w-2 h-2 rounded-full bg-green-500 inline-block" />
                  <span className="text-xs font-semibold text-green-800">
                    Proof bundle created ({bundleResult.artifact_count} artifact{bundleResult.artifact_count > 1 ? 's' : ''})
                  </span>
                </div>
                <div className="text-xs font-mono text-green-700 space-y-0.5">
                  <div>bundle_id: {bundleResult.evidence_id}</div>
                  <div>sha256: {bundleResult.evidence_sha256.slice(0, 24)}...</div>
                  <div>schema: {bundleResult.bundle_schema}</div>
                </div>
                <button
                  className="text-xs text-blue-700 underline"
                  onClick={() => setAttachOpen(true)}
                >
                  Signed attach for CMS attestation (optional)
                </button>
              </div>
            )}
          </div>
        )}

        {/* ── Result Panel ── */}
        {result ? (
          <div className="space-y-3">
            {result.approval_pending ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800 space-y-1">
                <div className="font-semibold">Approval Required</div>
                <div>
                  This is a production scope. Unfreeze requires approval before execution.
                </div>
                <div className="font-mono text-xs">action_id: {result.action_id}</div>
                {result.approval.approval_request_id && (
                  <div className="font-mono text-xs">
                    approval_request_id: {result.approval.approval_request_id}
                  </div>
                )}
              </div>
            ) : (
              <div className="rounded-xl border border-green-200 bg-green-50 p-3 text-sm text-green-700 space-y-1">
                <div className="font-semibold">Binding unfrozen successfully.</div>
                <div className="font-mono text-xs">action_id: {result.action_id}</div>
              </div>
            )}
          </div>
        ) : (
          /* ── Form: Ticket + Reason + Submit ── */
          <div className="space-y-3">
            <div>
              <label className="text-sm font-semibold block mb-1">Ticket ID</label>
              <input
                className="w-full rounded-xl border p-2 font-mono text-sm"
                placeholder="OPS-123"
                value={ticketId}
                onChange={(e) => setTicketId(e.target.value)}
              />
              {ticketId && !ticketValid && (
                <div className="text-xs text-red-500 mt-1">Format: ABC-123</div>
              )}
            </div>

            <div>
              <label className="text-sm font-semibold block mb-1">
                Reason ({reason.trim().length}/30 min)
              </label>
              <textarea
                className="w-full rounded-xl border p-2 text-sm h-24"
                placeholder="Why we are unfreezing this binding..."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
              />
            </div>

            <div className="flex items-center justify-between">
              {!proofOk && (
                <div className="text-xs text-amber-700">
                  Proof required before unfreeze.
                </div>
              )}
              <div className="flex justify-end flex-1">
                <button
                  className="rounded-xl border px-4 py-2 text-sm bg-blue-600 text-white disabled:opacity-50"
                  onClick={handlePrepareAndCommit}
                  disabled={busy || !ticketValid || !reasonValid || !proofOk}
                  title={!proofOk ? 'Create proof bundle from real artifacts first' : undefined}
                >
                  {busy ? 'Preparing\u2026' : 'Prepare + Sign'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ── Signed Attach Evidence Modal (optional CMS attestation) ── */}
      <SignedAttachEvidenceModal
        open={attachOpen}
        onClose={() => setAttachOpen(false)}
        linkType={attachLinkType}
        linkId={attachLinkId}
        evidenceId={bundleResult?.evidence_id ?? null}
        onExecuted={async () => {
          setAttachOpen(false);
          await Promise.all([loadProofStatus(), loadCandidates()]);
        }}
      />
    </div>
  );
}
