'use client';

import { type ElementRef, useEffect, useMemo, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import { apiFetch } from '../../../../../lib/api';
import { ExportSpecForm, type CmsExportSpecV1 } from '../../components/ExportSpecForm';
import { EvidencePanel } from '../../components/EvidencePanel';
import { JsonBox } from '../../components/JsonBox';
import { RenderBadge } from '../../components/RenderBadge';
import { VerifyBadge } from '../../components/VerifyBadge';
import { SignedAttachEvidenceModal } from '../../components/SignedAttachEvidenceModal';
import { CommitHistoryPanel } from '../../components/CommitHistoryPanel';
import { CommitRecipeModal } from '../../components/CommitRecipeModal';

type CmsSession = {
  id: string;
  asset_id: string;
  input_object_key: string;
  input_sha256: string;
  input_mime: string;
  status: string;
  policy_id: string;
  cpc_id?: string;
  metrics_pack_id?: string;
  cpc_snapshot_sha256?: string;
  color_spec_id?: string;
  pipeline_version?: string;
  created_by: string;
  created_at: string;
  updated_at: string;
  active_recipe_id?: string | null;
};

type CmsGraph = {
  id: string;
  session_id: string;
  version: number;
  graph_sha256: string;
  graph_json: unknown;
  graph?: unknown;
  created_by: string;
  created_at: string;
};

type CmsRender = {
  id: string;
  session_id: string;
  graph_sha256: string;
  kind: 'preview' | 'master';
  status: string;
  out_sha256: string | null;
  created_at: string;
};

type CmsManifest = {
  id: string;
  session_id: string;
  graph_sha256: string;
  manifest_sha256: string;
  attestation_id: string | null;
  manifest_json: unknown;
  manifest?: unknown;
  created_at: string;
};

type CmsSessionDetail = {
  session: CmsSession;
  graphs: CmsGraph[];
  renders: CmsRender[];
  manifests?: CmsManifest[];
};

type CmsSessionDetailEnvelope = {
  ok: boolean;
  data: CmsSessionDetail;
};

type CmsEnqueueResponse = { render_id: string };
type CmsEnqueueEnvelope = { ok: boolean; data: CmsEnqueueResponse };

function unwrapDetail(response: CmsSessionDetail | CmsSessionDetailEnvelope): CmsSessionDetail {
  return 'data' in response ? response.data : response;
}

function unwrapEnqueue(response: CmsEnqueueResponse | CmsEnqueueEnvelope): CmsEnqueueResponse {
  return 'data' in response ? response.data : response;
}

function Chip(props: { label: string; kind: 'ok' | 'bad' | 'warn' | 'neutral' }) {
  const cls =
    props.kind === 'ok' ? 'bg-green-50 text-green-700 border-green-200' :
    props.kind === 'bad' ? 'bg-red-50 text-red-700 border-red-200' :
    props.kind === 'warn' ? 'bg-yellow-50 text-yellow-700 border-yellow-200' :
    'bg-gray-50 text-gray-600 border-gray-200';
  return <span className={`inline-flex rounded-xl border px-2 py-1 text-xs font-mono ${cls}`}>{props.label}</span>;
}

// ── Deterministic mismatch severity classifier ──────────────────────────────

const MISMATCH_CRITICAL_THRESHOLD = 3;

const CRITICAL_REASON_CODES = new Set([
  'cms.render.fingerprint.mismatch',
  'cms.session.cpc_snapshot.tampered',
]);

function classifyMismatchSeverity(mismatches: Array<{ render_status?: string; mismatch_reason_code?: string }>) {
  const hasSucceededMismatch = mismatches.some(
    (m) => String(m.render_status ?? '') === 'succeeded',
  );

  const hasCriticalReason = mismatches.some((m) => {
    const rc = String(m.mismatch_reason_code ?? '');
    return (
      CRITICAL_REASON_CODES.has(rc) ||
      rc.includes('tampered') ||
      rc.includes('changed_between_attempts') ||
      rc.includes('fingerprint.mismatch')
    );
  });

  const critical =
    mismatches.length >= MISMATCH_CRITICAL_THRESHOLD ||
    hasSucceededMismatch ||
    hasCriticalReason;

  return {
    severity: critical ? 'critical' as const : 'warning' as const,
    rationale: {
      mismatch_count: mismatches.length,
      threshold: MISMATCH_CRITICAL_THRESHOLD,
      has_succeeded_mismatch: hasSucceededMismatch,
      has_critical_reason: hasCriticalReason,
    },
  };
}

function parsedJson(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

// ── Measurement + Scorecard types ────────────────────────────────────────────

type MeasurementRow = {
  id: string;
  session_id: string;
  render_id: string | null;
  chart_type: string;
  patch_count: number;
  patches_sha256: string;
  created_by: string;
  created_at: string;
};

type ScorecardRow = {
  id: string;
  measurement_id: string;
  metrics_pack_id: string;
  de00_mean: number;
  de00_p95: number;
  de00_p99: number;
  de00_max: number;
  neutral_mean: number;
  neutral_max: number;
  trc_rmse: number;
  trc_max_deviation: number;
  passed: number;
  pass_details_json: string;
  scorecard_hash: string;
  created_at: string;
};

function MetricCell({ value, threshold, unit }: { value: number; threshold?: number; unit?: string }) {
  const pass = threshold == null || value <= threshold;
  return (
    <td className={`p-2 font-mono text-xs ${pass ? 'text-gray-900' : 'text-red-700 font-bold'}`}>
      {value.toFixed(2)}{unit ?? ''}
      {threshold != null && (
        <span className="text-gray-400 ml-1">/ {threshold.toFixed(1)}</span>
      )}
    </td>
  );
}

function ScorecardPanel({
  sessionId,
  measurements,
  scorecards,
  onScorecardsChange,
}: {
  sessionId: string;
  measurements: MeasurementRow[];
  scorecards: ScorecardRow[];
  onScorecardsChange: (sc: ScorecardRow[]) => void;
}) {
  const [loading, setLoading] = useState(false);
  const [computeBusy, setComputeBusy] = useState(false);
  const [computeError, setComputeError] = useState<string | null>(null);
  const [selectedMeasId, setSelectedMeasId] = useState('');

  async function fetchScorecards() {
    setLoading(true);
    try {
      const raw = await apiFetch<any>(`/v1/admin/cms/sessions/${encodeURIComponent(sessionId)}/scorecards`);
      onScorecardsChange(raw?.data?.items ?? raw?.items ?? []);
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchScorecards();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessionId]);

  // Auto-select highest-fidelity measurement (most patches, newest as tiebreaker)
  useEffect(() => {
    if (!selectedMeasId && measurements.length > 0) {
      const best = measurements.reduce((b, m) => (m.patch_count > b.patch_count ? m : b), measurements[0]);
      setSelectedMeasId(best.id);
    }
  }, [measurements, selectedMeasId]);

  async function computeScorecard() {
    if (!selectedMeasId) return;
    setComputeBusy(true);
    setComputeError(null);
    try {
      await apiFetch<any>(
        `/v1/admin/cms/sessions/${encodeURIComponent(sessionId)}/compute-scorecard`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ measurement_id: selectedMeasId }),
        },
      );
      await fetchScorecards();
    } catch (err) {
      setComputeError(err instanceof Error ? err.message : 'Failed to compute scorecard');
    } finally {
      setComputeBusy(false);
    }
  }

  if (loading && scorecards.length === 0) {
    return (
      <div className="rounded-2xl border p-4 space-y-2">
        <div className="text-sm font-semibold">Color Scorecards</div>
        <div className="text-sm text-gray-500">Loading…</div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border p-4 space-y-2">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <div className="text-sm font-semibold">Color Scorecards</div>
          <Chip label={`${measurements.length} measurement${measurements.length !== 1 ? 's' : ''}`} kind="neutral" />
        </div>
        <div className="flex items-center gap-2">
          {measurements.length > 0 && (
            <>
              <select
                className="rounded-xl border p-1 text-xs font-mono"
                value={selectedMeasId}
                onChange={(e) => setSelectedMeasId(e.target.value)}
              >
                {measurements.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.id} ({m.chart_type}, {m.patch_count} patches)
                  </option>
                ))}
              </select>
              <button
                className="rounded-xl border px-3 py-2 text-xs bg-blue-50 text-blue-700 border-blue-200"
                onClick={computeScorecard}
                disabled={computeBusy || !selectedMeasId}
              >
                {computeBusy ? 'Computing…' : 'Compute scorecard'}
              </button>
            </>
          )}
          <button
            className="rounded-xl border px-3 py-2 text-xs"
            onClick={fetchScorecards}
            disabled={loading}
          >
            {loading ? 'Refreshing…' : 'Refresh'}
          </button>
        </div>
      </div>

      {computeError && (
        <div className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-xl p-2">{computeError}</div>
      )}

      {scorecards.length === 0 ? (
        <div className="text-sm text-gray-600">
          {measurements.length === 0
            ? 'No measurements yet. Ingest a measurement first.'
            : 'No scorecards yet. Select a measurement and click "Compute scorecard".'}
        </div>
      ) : (
        <div className="rounded-2xl border overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="text-left p-2 text-xs">Result</th>
                <th className="text-left p-2 text-xs">ΔE mean</th>
                <th className="text-left p-2 text-xs">ΔE p95</th>
                <th className="text-left p-2 text-xs">ΔE max</th>
                <th className="text-left p-2 text-xs">Neutral mean</th>
                <th className="text-left p-2 text-xs">Neutral max</th>
                <th className="text-left p-2 text-xs">TRC RMSE</th>
                <th className="text-left p-2 text-xs">TRC max</th>
                <th className="text-left p-2 text-xs">Created</th>
              </tr>
            </thead>
            <tbody>
              {scorecards.map((sc) => {
                let details: Record<string, { value: number; threshold: number; passed: boolean }> = {};
                try { details = JSON.parse(sc.pass_details_json); } catch { /* */ }
                return (
                  <tr key={sc.id} className="border-t">
                    <td className="p-2">
                      <Chip label={sc.passed ? 'PASS' : 'FAIL'} kind={sc.passed ? 'ok' : 'bad'} />
                    </td>
                    <MetricCell value={sc.de00_mean} threshold={details.de00_mean?.threshold} />
                    <MetricCell value={sc.de00_p95} threshold={details.de00_p95?.threshold} />
                    <MetricCell value={sc.de00_max} threshold={details.de00_max?.threshold} />
                    <MetricCell value={sc.neutral_mean} threshold={details.neutral_mean?.threshold} />
                    <MetricCell value={sc.neutral_max} threshold={details.neutral_max?.threshold} />
                    <MetricCell value={sc.trc_rmse} threshold={details.trc_rmse?.threshold} />
                    <MetricCell value={sc.trc_max_deviation} threshold={details.trc_max_deviation?.threshold} />
                    <td className="p-2 font-mono text-xs text-gray-500">{sc.created_at}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {scorecards.length > 0 && (
        <details className="text-xs">
          <summary className="cursor-pointer text-gray-500">Scorecard details</summary>
          <div className="mt-2 space-y-2">
            {scorecards.map((sc) => (
              <div key={sc.id} className="rounded-xl border p-2 font-mono text-xs space-y-1">
                <div><span className="text-gray-500">id:</span> {sc.id}</div>
                <div><span className="text-gray-500">measurement:</span> {sc.measurement_id}</div>
                <div><span className="text-gray-500">metrics_pack:</span> {sc.metrics_pack_id}</div>
                <div><span className="text-gray-500">hash:</span> {sc.scorecard_hash}</div>
              </div>
            ))}
          </div>
        </details>
      )}
    </div>
  );
}

export default function CmsSessionDetailPage() {
  const params = useParams<{ id: string }>();
  const sessionId = useMemo(() => {
    if (!params?.id) return '';
    return Array.isArray(params.id) ? params.id[0] : params.id;
  }, [params]);

  const [data, setData] = useState<CmsSessionDetail | null>(null);
  const [graphSha, setGraphSha] = useState('');
  const [previewSize, setPreviewSize] = useState<1024 | 2048>(1024);
  const [renderId, setRenderId] = useState<string | null>(null);
  const [exportSpec, setExportSpec] = useState<CmsExportSpecV1 | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [verifyMap, setVerifyMap] = useState<Record<string, any>>({});
  const [verifyBusy, setVerifyBusy] = useState<Record<string, boolean>>({});
  const [bulkBusy, setBulkBusy] = useState<null | 'actionable' | 'all'>(null);
  const [mismatchesOnly, setMismatchesOnly] = useState(false);
  const [incidentBusy, setIncidentBusy] = useState(false);
  const [incidentResult, setIncidentResult] = useState<string | null>(null);
  const [raisedIncidentId, setRaisedIncidentId] = useState<string | null>(null);
  const [incidentEvidenceId, setIncidentEvidenceId] = useState<string | null>(null);
  const [incidentAttachOpen, setIncidentAttachOpen] = useState(false);
  const [measurements, setMeasurements] = useState<MeasurementRow[]>([]);
  const [scorecards, setScorecards] = useState<ScorecardRow[]>([]);
  const [renderComputeBusy, setRenderComputeBusy] = useState<Record<string, boolean>>({});
  const [quarantine, setQuarantine] = useState<{
    quarantine_status: string | null;
    quarantine_reason: string | null;
    quarantine_incident_id: string | null;
    quarantine_scopes_evidence_id: string | null;
    quarantined_at: string | null;
    quarantined_by: string | null;
  } | null>(null);
  const [snapshotEvidence, setSnapshotEvidence] = useState<{
    evidence_id: string; kind: string; created_at: string; payload_sha256?: string | null;
  } | null>(null);
  const [hashVerifyBusy, setHashVerifyBusy] = useState(false);
  const [hashVerifyResult, setHashVerifyResult] = useState<{
    status: 'match' | 'mismatch';
    incident_id?: string | null;
  } | null>(null);
  const [overrideJustification, setOverrideJustification] = useState('');
  const [overrideBusy, setOverrideBusy] = useState(false);
  const [overrideResult, setOverrideResult] = useState<{
    action_id: string; approval_request_id: string; action_status: string;
    cooldown_seconds?: number | null; required_groups?: string[] | null;
  } | null>(null);
  const [cooldownRemaining, setCooldownRemaining] = useState<number | null>(null);
  // Cooling-off countdown timer
  useEffect(() => {
    if (!overrideResult?.cooldown_seconds || overrideResult.action_status !== 'approved_waiting') {
      setCooldownRemaining(null);
      return;
    }
    setCooldownRemaining(overrideResult.cooldown_seconds);
    const interval = setInterval(() => {
      setCooldownRemaining((prev) => {
        if (prev === null || prev <= 1) {
          clearInterval(interval);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [overrideResult?.action_status, overrideResult?.cooldown_seconds]);

  const [commitOpen, setCommitOpen] = useState(false);
  const autoVerifyRanRef = useRef(false);
  const evidencePanelRef = useRef<ElementRef<typeof EvidencePanel>>(null);

  // ── Proof fingerprint verification (storage-level, governance-grade) ──
  const [proofVerifyBusyId, setProofVerifyBusyId] = useState<string | null>(null);
  const [proofVerifyBanner, setProofVerifyBanner] = useState<null | {
    status: 'match' | 'mismatch';
    render_id: string;
    stored_fp?: string | null;
    computed_fp?: string | null;
    severity?: 'warning' | 'critical';
    mismatch_reason_code?: string | null;
    incident_id?: string | null;
    evidence_id?: string | null;
    action_id?: string | null;
    approval_request_id?: string | null;
    incident_path?: string | null;
    approval_path?: string | null;
    message: string;
  }>(null);

  // Build per-render compliance state from scorecards + measurements
  const renderComplianceMap = useMemo(() => {
    const map: Record<string, 'compliant' | 'noncompliant' | 'unknown'> = {};
    if (!data?.renders) return map;

    // Build measurement_id → render_id lookup
    const measByRender: Record<string, string[]> = {};
    for (const m of measurements) {
      if (m.render_id) {
        (measByRender[m.render_id] ??= []).push(m.id);
      }
    }

    // Build measurement_id → scorecard[]
    const scorecardsByMeas: Record<string, ScorecardRow[]> = {};
    for (const sc of scorecards) {
      (scorecardsByMeas[sc.measurement_id] ??= []).push(sc);
    }

    for (const render of data.renders) {
      const measIds = measByRender[render.id];
      if (!measIds || measIds.length === 0) {
        map[render.id] = 'unknown';
        continue;
      }
      let hasScorecard = false;
      let allPassed = true;
      for (const mid of measIds) {
        const scs = scorecardsByMeas[mid];
        if (scs && scs.length > 0) {
          hasScorecard = true;
          if (scs.some((s) => !s.passed)) {
            allPassed = false;
          }
        }
      }
      map[render.id] = !hasScorecard ? 'unknown' : allPassed ? 'compliant' : 'noncompliant';
    }
    return map;
  }, [data?.renders, measurements, scorecards]);

  // Latest scorecard for compliance header (derived from already-loaded state)
  const latestScorecard = useMemo(() => {
    if (scorecards.length === 0) return null;
    return scorecards[0]; // already sorted DESC by created_at from backend
  }, [scorecards]);

  // Overall session compliance: all scorecards pass, any fail, or unknown
  const sessionCompliance = useMemo<'compliant' | 'noncompliant' | 'unknown'>(() => {
    if (scorecards.length === 0) return 'unknown';
    return scorecards.every((sc) => sc.passed) ? 'compliant' : 'noncompliant';
  }, [scorecards]);

  async function load() {
    if (!sessionId) return;

    setLoading(true);
    setError(null);
    try {
      const raw = await apiFetch<CmsSessionDetail | CmsSessionDetailEnvelope>(
        `/v1/admin/cms/sessions/${encodeURIComponent(sessionId)}`,
      );
      const payload = unwrapDetail(raw);
      setData(payload);
      if (!graphSha && payload.graphs.length > 0) {
        setGraphSha(payload.graphs[0].graph_sha256);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load session');
      setData(null);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load().catch(() => {});
  }, [sessionId]);

  useEffect(() => {
    if (!sessionId) return;
    apiFetch<any>(`/v1/admin/cms/sessions/${encodeURIComponent(sessionId)}/quarantine`)
      .then((raw) => {
        const q = raw?.data?.quarantine ?? raw?.quarantine ?? null;
        setQuarantine(q);
        setSnapshotEvidence(raw?.data?.snapshot_evidence ?? raw?.snapshot_evidence ?? null);
      })
      .catch(() => {});
  }, [sessionId]);

  useEffect(() => {
    if (!sessionId) return;
    apiFetch<any>(`/v1/admin/cms/sessions/${encodeURIComponent(sessionId)}/measurements`)
      .then((raw) => setMeasurements(raw?.data?.items ?? raw?.items ?? []))
      .catch(() => {});
  }, [sessionId]);

  // Build render_id → measurement lookup (prefer highest patch_count per render)
  const measurementsByRender = useMemo(() => {
    const map: Record<string, MeasurementRow> = {};
    for (const m of measurements) {
      if (m.render_id) {
        const existing = map[m.render_id];
        if (!existing || m.patch_count > existing.patch_count) {
          map[m.render_id] = m;
        }
      }
    }
    return map;
  }, [measurements]);

  // Best session-wide measurement: highest patch_count (highest fidelity), newest as tiebreaker
  const bestSessionMeasurement = useMemo<MeasurementRow | null>(() => {
    if (measurements.length === 0) return null;
    return measurements.reduce((best, m) => (m.patch_count > best.patch_count ? m : best), measurements[0]);
  }, [measurements]);

  function pickMeasurementForRender(rid: string): { meas: MeasurementRow; source: 'render' | 'session' } | null {
    const linked = measurementsByRender[rid];
    if (linked) return { meas: linked, source: 'render' };
    if (bestSessionMeasurement) return { meas: bestSessionMeasurement, source: 'session' };
    return null;
  }

  async function computeScorecardForRender(renderIdToCompute: string) {
    const pick = pickMeasurementForRender(renderIdToCompute);
    if (!pick) {
      setError('No measurement available to compute scorecard. Ingest a measurement first.');
      return;
    }
    const meas = pick.meas;

    setRenderComputeBusy((prev) => ({ ...prev, [renderIdToCompute]: true }));
    try {
      const raw = await apiFetch<any>(
        `/v1/admin/cms/sessions/${encodeURIComponent(sessionId)}/compute-scorecard`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ measurement_id: meas.id }),
        },
      );
      const sc = raw?.data ?? raw;
      const passed = sc?.passed ?? sc?.pass_fail;
      setError(null);

      // Refresh scorecards in parent (which updates compliance header + per-render compliance)
      const scRes = await apiFetch<any>(`/v1/admin/cms/sessions/${encodeURIComponent(sessionId)}/scorecards`);
      setScorecards(scRes?.data?.items ?? scRes?.items ?? []);

      // Refresh measurements too (in case metrics_pack was auto-frozen)
      const measRes = await apiFetch<any>(`/v1/admin/cms/sessions/${encodeURIComponent(sessionId)}/measurements`);
      setMeasurements(measRes?.data?.items ?? measRes?.items ?? []);

      if (sc?.duplicate) {
        setError(`Scorecard already exists for this measurement (${sc?.id ?? meas.id})`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to compute scorecard');
    } finally {
      setRenderComputeBusy((prev) => ({ ...prev, [renderIdToCompute]: false }));
    }
  }

  async function enqueuePreview() {
    if (!sessionId || !graphSha) return;

    try {
      const raw = await apiFetch<CmsEnqueueResponse | CmsEnqueueEnvelope>(
        `/v1/cms/sessions/${encodeURIComponent(sessionId)}/render/preview`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ graph_sha256: graphSha, size: previewSize }),
        },
      );
      const payload = unwrapEnqueue(raw);
      setRenderId(payload.render_id);
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to enqueue preview');
    }
  }

  async function enqueueExport() {
    if (!sessionId || !graphSha || !exportSpec) return;

    try {
      const raw = await apiFetch<CmsEnqueueResponse | CmsEnqueueEnvelope>(
        `/v1/cms/sessions/${encodeURIComponent(sessionId)}/export`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ graph_sha256: graphSha, export_spec: exportSpec }),
        },
      );
      const payload = unwrapEnqueue(raw);
      setRenderId(payload.render_id);
      await load();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to enqueue export');
    }
  }

  async function verifyRender(rId: string) {
    setVerifyBusy((p) => ({ ...p, [rId]: true }));
    try {
      const raw = await apiFetch<any>(`/v1/cms/renders/${encodeURIComponent(rId)}/verify`);
      const v = raw?.data ?? raw;
      setVerifyMap((p) => ({ ...p, [rId]: v }));
    } catch (err: unknown) {
      setVerifyMap((p) => ({ ...p, [rId]: { status: 'error', message: err instanceof Error ? err.message : 'verify failed' } }));
    } finally {
      setVerifyBusy((p) => ({ ...p, [rId]: false }));
    }
  }

  async function verifyProofFingerprint(rId: string) {
    setProofVerifyBusyId(rId);
    try {
      const raw = await apiFetch<any>(
        `/v1/admin/cms/renders/${encodeURIComponent(rId)}/verify-fingerprint`,
        { method: 'POST', headers: { 'Content-Type': 'application/json' } },
      );
      const res = raw?.data ?? raw;

      if (res.status === 'match') {
        setProofVerifyBanner({
          status: 'match',
          render_id: rId,
          stored_fp: res.stored_fp ?? null,
          computed_fp: res.computed_fp ?? null,
          message: 'Proof fingerprint verified: MATCH',
        });
        return;
      }

      // mismatch
      setProofVerifyBanner({
        status: 'mismatch',
        render_id: rId,
        stored_fp: res.stored_fp ?? null,
        computed_fp: res.computed_fp ?? null,
        severity: res.severity ?? 'warning',
        mismatch_reason_code: res.mismatch_reason_code ?? null,
        incident_id: res.incident_id ?? null,
        evidence_id: res.evidence_id ?? null,
        action_id: res.action_id ?? null,
        approval_request_id: res.approval_request_id ?? null,
        incident_path: res.drilldown?.incident_path ?? (res.incident_id ? `/admin/cms/incidents/${res.incident_id}` : null),
        approval_path: res.drilldown?.approval_path ?? (res.approval_request_id ? `/admin/cms/approvals/${res.approval_request_id}` : null),
        message:
          (res.severity === 'critical' ? 'CRITICAL drift detected' : 'Mismatch detected') +
          (res.mismatch_reason_code ? ` (${res.mismatch_reason_code})` : '') +
          (res.approval_request_id ? ' \u2014 approval required' : ''),
      });
    } catch (err: unknown) {
      setProofVerifyBanner({
        status: 'mismatch',
        render_id: rId,
        message: err instanceof Error ? err.message : 'Proof fingerprint verification failed',
      });
    } finally {
      setProofVerifyBusyId(null);
    }
  }

  async function verifyMany(renderIds: string[], delayMs = 120) {
    for (const rid of renderIds) {
      if (verifyMap[rid]?.status) continue;
      await verifyRender(rid);
      await new Promise((res) => setTimeout(res, delayMs));
    }
  }

  function getActionableRenderIds() {
    return (data?.renders ?? [])
      .filter((r) => ['queued', 'running', 'failed'].includes(r.status))
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
      .map((r) => r.id);
  }

  function getAllRenderIds() {
    return (data?.renders ?? [])
      .slice()
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
      .map((r) => r.id);
  }

  async function onVerifyActionable() {
    setBulkBusy('actionable');
    try {
      await verifyMany(getActionableRenderIds(), 120);
    } finally {
      setBulkBusy(null);
    }
  }

  async function onVerifyAll() {
    setBulkBusy('all');
    try {
      await verifyMany(getAllRenderIds(), 80);
    } finally {
      setBulkBusy(null);
    }
  }

  // Auto-verify newest N renders on load (rate-limited, sequential)
  const AUTO_VERIFY_N = 10;

  useEffect(() => {
    if (!data?.renders || data.renders.length === 0) return;
    if (autoVerifyRanRef.current) return;
    autoVerifyRanRef.current = true;

    let cancelled = false;

    async function run() {
      const sorted = [...data!.renders].sort((a, b) =>
        String(b.created_at).localeCompare(String(a.created_at)),
      );
      const target = sorted.slice(0, AUTO_VERIFY_N);

      for (const r of target) {
        if (cancelled) return;
        try {
          await verifyRender(r.id);
        } catch {
          // badge stays unknown
        }
        await new Promise((res) => setTimeout(res, 120));
      }
    }

    run();
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data?.renders]);

  function computeVerifySummary() {
    let match = 0, mismatch = 0, missing = 0;
    for (const k of Object.keys(verifyMap)) {
      const v = verifyMap[k];
      if (v?.status === 'match') match++;
      else if (v?.status === 'mismatch') mismatch++;
      else if (v?.status === 'missing') missing++;
    }
    return { match, mismatch, missing };
  }

  function getMismatchRows() {
    const rows: Array<{ render_id: string; render_status: string; mismatch_reason_code: string; stored_fp: string; expected_fp: string }> = [];
    for (const r of data?.renders ?? []) {
      const v = verifyMap[r.id];
      if (v?.status === 'mismatch') {
        rows.push({
          render_id: r.id,
          render_status: r.status,
          mismatch_reason_code: v.mismatch_reason_code ?? '',
          stored_fp: v.stored_fp ?? '',
          expected_fp: v.expected_fp ?? '',
        });
      }
    }
    return rows;
  }

  function csvEscape(v: unknown) {
    const s = String(v ?? '');
    if (s.includes('"') || s.includes(',') || s.includes('\n') || s.includes('\r')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  }

  function downloadTextFile(filename: string, text: string) {
    const blob = new Blob([text], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function exportMismatchesCsv() {
    const renders = (data?.renders ?? [])
      .slice()
      .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));

    const rows = renders
      .filter((r) => verifyMap[r.id]?.status === 'mismatch')
      .map((r) => {
        const v = verifyMap[r.id];
        return {
          render_id: r.id,
          kind: r.kind,
          render_status: r.status,
          created_at: r.created_at,
          stored_fp: v?.stored_fp ?? '',
          expected_fp: v?.expected_fp ?? '',
          mismatch_reason_code: v?.mismatch_reason_code ?? '',
        };
      });

    const header = [
      'render_id',
      'kind',
      'render_status',
      'created_at',
      'stored_fp',
      'expected_fp',
      'mismatch_reason_code',
    ];

    const lines = [
      header.join(','),
      ...rows.map((row) => header.map((k) => csvEscape((row as any)[k])).join(',')),
    ];

    const filename = `cms_mismatches_${sessionId}_${new Date().toISOString().replace(/[:.]/g, '-')}.csv`;
    downloadTextFile(filename, lines.join('\n'));
  }

  function exportVerifyBundleJson() {
    const payload = {
      schema: 'cms.verify_bundle.v1',
      exported_at: new Date().toISOString(),
      session_id: sessionId,
      session: data?.session ?? null,
      renders: (data?.renders ?? []).slice().sort((a, b) =>
        String(b.created_at).localeCompare(String(a.created_at)),
      ),
      verify_results: verifyMap,
    };
    const text = JSON.stringify(payload, null, 2);
    const filename = `cms_verify_bundle_${sessionId}_${new Date().toISOString().replace(/[:.]/g, '-')}.json`;
    downloadTextFile(filename, text);
  }

  async function raiseIncidentFromMismatches() {
    const mismatches = getMismatchRows();
    if (mismatches.length === 0) {
      setError('No mismatches to raise an incident for.');
      return;
    }

    const sev = classifyMismatchSeverity(mismatches);

    setIncidentBusy(true);
    setIncidentResult(null);
    setRaisedIncidentId(null);
    setIncidentEvidenceId(null);
    try {
      // 1) Create incident
      const raw = await apiFetch<any>('/v1/admin/incidents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          subject_type: 'cms_session',
          subject_id: sessionId,
          severity: sev.severity,
          title: `CMS fingerprint mismatches detected (${sev.severity})`,
          details_json: {
            schema: 'cms.mismatch_incident.v1',
            session_id: sessionId,
            severity: sev.severity,
            rationale: sev.rationale,
            mismatch_count: mismatches.length,
            mismatches,
            cpc_id: data?.session?.cpc_id ?? null,
            metrics_pack_id: data?.session?.metrics_pack_id ?? null,
            cpc_snapshot_sha256: data?.session?.cpc_snapshot_sha256 ?? null,
            color_spec_id: data?.session?.color_spec_id ?? null,
            pipeline_version: data?.session?.pipeline_version ?? null,
            latest_scorecard_summary: scorecards.length > 0 ? {
              scorecard_id: scorecards[0].id,
              passed: !!scorecards[0].passed,
              de00_mean: scorecards[0].de00_mean,
              de00_max: scorecards[0].de00_max,
              scorecard_hash: scorecards[0].scorecard_hash,
            } : null,
          },
        }),
      });
      const incidentId = raw?.data?.id ?? raw?.id ?? 'unknown';
      setRaisedIncidentId(incidentId);

      // 2) Upload verify bundle as attested evidence
      const bundle = {
        schema: 'cms.verify_bundle.v1',
        exported_at: new Date().toISOString(),
        session_id: sessionId,
        session: data?.session ?? null,
        renders: (data?.renders ?? []).slice().sort((a, b) =>
          String(b.created_at).localeCompare(String(a.created_at)),
        ),
        verify_results: verifyMap,
      };

      const evRes = await apiFetch<any>('/v1/admin/cms/evidence', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          kind: 'cms_verify_bundle',
          subject_type: 'incident',
          subject_id: incidentId,
          evidence_json: bundle,
          attest: true,
        }),
      });
      const evidenceId = evRes?.data?.evidence_id ?? evRes?.evidence_id ?? null;
      setIncidentEvidenceId(evidenceId);

      setIncidentResult(`Incident ${incidentId} created (${sev.severity})`);

      // 3) Open signed attach modal
      setIncidentAttachOpen(true);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create incident');
    } finally {
      setIncidentBusy(false);
    }
  }

  if (!sessionId) return <div className="p-6 text-gray-600">Missing session ID.</div>;
  if (loading && !data) return <div className="p-6 text-gray-600">Loading…</div>;
  if (!data) return <div className="p-6 text-red-700">Unable to load session.</div>;

  const latestGraph = data.graphs[0];

  return (
    <div className="p-6 space-y-4">
      <div>
        <div className="text-lg font-semibold">CMS Session</div>
        <div className="text-xs font-mono text-gray-600">{sessionId}</div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">
          {error}
        </div>
      )}

      {quarantine?.quarantine_status === 'quarantined' && (
        <div className="rounded-xl border border-red-300 bg-red-50 p-3 space-y-1">
          <div className="flex items-center gap-2 text-sm font-semibold text-red-800">
            <span>Quarantined</span>
            {quarantine.quarantined_at && (
              <span className="text-xs font-normal text-red-600">
                {quarantine.quarantined_at}
              </span>
            )}
          </div>
          {quarantine.quarantine_reason && (
            <div className="text-xs text-red-700">{quarantine.quarantine_reason}</div>
          )}
          <div className="flex gap-2 flex-wrap mt-1">
            {quarantine.quarantine_incident_id && (
              <a
                className="rounded-xl border border-red-200 bg-white px-3 py-1.5 text-xs text-red-700 hover:bg-red-100"
                href={`/admin/cms/incidents/${quarantine.quarantine_incident_id}`}
              >
                View incident
              </a>
            )}
            {quarantine.quarantine_scopes_evidence_id && (
              <div className="flex items-center gap-2">
                <a
                  className="rounded-xl border border-red-200 bg-white px-3 py-1.5 text-xs text-red-700 hover:bg-red-100"
                  href={`/admin/cms/incidents/${quarantine.quarantine_incident_id}`}
                  title={`Snapshot evidence: ${quarantine.quarantine_scopes_evidence_id}`}
                >
                  Open snapshot
                </a>
                <div className="rounded-full border border-red-200 bg-white px-2 py-1 text-[11px] text-red-600 opacity-80">
                  {snapshotEvidence?.created_at
                    ? `captured ${new Date(snapshotEvidence.created_at).toLocaleString()}`
                    : 'captured \u2014'}
                </div>
                {snapshotEvidence?.payload_sha256 && (
                  <button
                    className="rounded-full border border-red-200 bg-white px-2 py-1 text-[11px] text-red-600 opacity-80 hover:bg-red-100 font-mono"
                    onClick={() => navigator.clipboard.writeText(snapshotEvidence.payload_sha256!)}
                    title={`Full hash: ${snapshotEvidence.payload_sha256}`}
                  >
                    sha256 {snapshotEvidence.payload_sha256.slice(0, 12)}…
                  </button>
                )}
                {snapshotEvidence && (
                  <>
                    <button
                      className={`rounded-xl border px-3 py-1.5 text-xs ${
                        hashVerifyResult?.status === 'match'
                          ? 'border-green-300 bg-green-50 text-green-700'
                          : hashVerifyResult?.status === 'mismatch'
                            ? 'border-red-400 bg-red-100 text-red-800'
                            : 'border-red-200 bg-white text-red-700 hover:bg-red-100'
                      }`}
                      disabled={hashVerifyBusy}
                      onClick={async () => {
                        setHashVerifyBusy(true);
                        setHashVerifyResult(null);
                        try {
                          const r = await apiFetch<any>(
                            `/v1/admin/cms/evidence/${snapshotEvidence.evidence_id}/verify-hash`,
                            { method: 'POST' },
                          );
                          const d = r?.data ?? r;
                          setHashVerifyResult({
                            status: d.status,
                            incident_id: d.incident_id ?? null,
                          });
                        } catch {
                          setHashVerifyResult(null);
                        } finally {
                          setHashVerifyBusy(false);
                        }
                      }}
                    >
                      {hashVerifyBusy ? 'Verifying…'
                        : hashVerifyResult?.status === 'match' ? 'Hash verified'
                        : hashVerifyResult?.status === 'mismatch' ? 'MISMATCH'
                        : 'Verify hash'}
                    </button>
                    {hashVerifyResult?.status === 'mismatch' && hashVerifyResult.incident_id && (
                      <a
                        className="rounded-xl border border-red-400 bg-red-100 px-3 py-1.5 text-xs text-red-800 hover:bg-red-200"
                        href={`/admin/cms/incidents/${hashVerifyResult.incident_id}`}
                      >
                        View incident
                      </a>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
          {/* Override unquarantine — 2-person rule */}
          {hashVerifyResult?.status === 'mismatch' && (
            <div className="mt-2 rounded-lg border border-yellow-300 bg-yellow-50 p-2 space-y-2">
              <div className="text-xs font-semibold text-yellow-800">
                Unquarantine blocked — override requires approval (2-person rule)
              </div>
              {overrideResult ? (
                <div className="text-xs text-yellow-700 space-y-1">
                  <div>
                    Override requested — <span className="font-mono">{overrideResult.action_status}</span>
                    {' · '}
                    <a
                      className="underline hover:text-yellow-900"
                      href={`/admin/cms/approvals/${overrideResult.approval_request_id}`}
                    >
                      View approval request
                    </a>
                  </div>
                  {overrideResult.required_groups && overrideResult.required_groups.length > 0 && (
                    <div className="text-[10px] text-yellow-600">
                      Required groups: {overrideResult.required_groups.map((g) => (
                        <span key={g} className="inline-block rounded bg-yellow-200 px-1 mx-0.5 font-mono">{g}</span>
                      ))}
                    </div>
                  )}
                  {cooldownRemaining !== null && cooldownRemaining > 0 && (
                    <div className="flex items-center gap-1 text-[10px] text-orange-700 font-semibold">
                      <span className="animate-pulse">⏳</span>
                      Cooling-off: {Math.floor(cooldownRemaining / 60)}m {cooldownRemaining % 60}s remaining
                    </div>
                  )}
                  {cooldownRemaining === 0 && overrideResult.action_status === 'approved_waiting' && (
                    <div className="text-[10px] text-green-700 font-semibold">
                      Cooling-off complete — ready for execution
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex gap-2 items-end">
                  <textarea
                    className="flex-1 rounded border border-yellow-300 bg-white px-2 py-1 text-xs min-h-[40px]"
                    placeholder="Justification (min 10 chars)…"
                    value={overrideJustification}
                    onChange={(e) => setOverrideJustification(e.target.value)}
                  />
                  <button
                    className="rounded-xl border border-yellow-400 bg-yellow-100 px-3 py-1.5 text-xs font-semibold text-yellow-800 hover:bg-yellow-200 disabled:opacity-50"
                    disabled={overrideBusy || overrideJustification.trim().length < 10}
                    onClick={async () => {
                      setOverrideBusy(true);
                      try {
                        const r = await apiFetch<any>(
                          `/v1/admin/cms/sessions/${encodeURIComponent(sessionId)}/unquarantine-override/request`,
                          {
                            method: 'POST',
                            body: JSON.stringify({
                              incident_id: quarantine?.quarantine_incident_id ?? hashVerifyResult?.incident_id ?? '',
                              justification: overrideJustification.trim(),
                            }),
                          },
                        );
                        const d = r?.data ?? r;
                        setOverrideResult({
                          action_id: d.action_id,
                          approval_request_id: d.approval_request_id,
                          action_status: d.action_status,
                          cooldown_seconds: d.cooldown_seconds ?? null,
                          required_groups: d.required_groups ?? null,
                        });
                      } catch {
                        // leave form open for retry
                      } finally {
                        setOverrideBusy(false);
                      }
                    }}
                  >
                    {overrideBusy ? 'Requesting…' : 'Request override'}
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <div className="rounded-2xl border p-4 space-y-2">
        <div className="text-sm font-semibold">Session</div>
        <JsonBox value={data.session} />
        <div className="flex gap-2 flex-wrap mt-2">
          <Chip label={`cpc_id: ${data.session.cpc_id ?? 'none'}`} kind={data.session.cpc_id ? 'ok' : 'warn'} />
          <Chip label={`metrics_pack: ${data.session.metrics_pack_id ?? 'not frozen'}`} kind={data.session.metrics_pack_id ? 'ok' : 'neutral'} />
          {data.session.cpc_snapshot_sha256 && (
            <Chip label={`cpc_snapshot: ${data.session.cpc_snapshot_sha256.slice(0, 12)}…`} kind="ok" />
          )}
          <Chip label={`color_spec: ${data.session.color_spec_id ?? 'none'}`} kind={data.session.color_spec_id ? 'ok' : 'warn'} />
          <Chip label={`pipeline: ${data.session.pipeline_version ?? 'unknown'}`} kind={data.session.pipeline_version ? 'ok' : 'neutral'} />
        </div>
      </div>

      <div className="rounded-2xl border p-4">
        <div className="flex items-start justify-between gap-4">
          <div>
            <div className="text-sm font-semibold">Compliance Scorecard</div>
            <div className="text-xs text-gray-500 font-mono mt-1">
              color_spec={data.session.color_spec_id ?? '—'}
              {' · '}metrics_pack={data.session.metrics_pack_id ?? '—'}
              {' · '}pipeline={data.session.pipeline_version ?? '—'}
            </div>
          </div>
          <div className="text-right shrink-0">
            <Chip
              label={sessionCompliance === 'compliant' ? 'PASS' : sessionCompliance === 'noncompliant' ? 'FAIL' : 'No scorecard'}
              kind={sessionCompliance === 'compliant' ? 'ok' : sessionCompliance === 'noncompliant' ? 'bad' : 'neutral'}
            />
            {latestScorecard && (
              <div className="mt-1 text-[11px] text-gray-500 font-mono">
                latest: {latestScorecard.created_at}
              </div>
            )}
          </div>
        </div>

        {latestScorecard && (() => {
          let details: Record<string, { value: number; threshold: number; passed: boolean }> = {};
          try { details = JSON.parse(latestScorecard.pass_details_json); } catch { /* */ }
          return (
            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl border p-2">
                <div className="text-gray-500 mb-1">ΔE2000</div>
                <div className="font-mono space-y-0.5">
                  <div className={details.de00_mean?.passed === false ? 'text-red-700 font-bold' : ''}>
                    mean: {latestScorecard.de00_mean?.toFixed(2)} / {details.de00_mean?.threshold?.toFixed(1) ?? '—'}
                  </div>
                  <div className={details.de00_p95?.passed === false ? 'text-red-700 font-bold' : ''}>
                    p95: {latestScorecard.de00_p95?.toFixed(2)} / {details.de00_p95?.threshold?.toFixed(1) ?? '—'}
                  </div>
                  <div className={details.de00_max?.passed === false ? 'text-red-700 font-bold' : ''}>
                    max: {latestScorecard.de00_max?.toFixed(2)} / {details.de00_max?.threshold?.toFixed(1) ?? '—'}
                  </div>
                </div>
              </div>
              <div className="rounded-xl border p-2">
                <div className="text-gray-500 mb-1">Neutral Axis / TRC</div>
                <div className="font-mono space-y-0.5">
                  <div className={details.neutral_mean?.passed === false ? 'text-red-700 font-bold' : ''}>
                    neutral mean: {latestScorecard.neutral_mean?.toFixed(2)} / {details.neutral_mean?.threshold?.toFixed(1) ?? '—'}
                  </div>
                  <div className={details.neutral_max?.passed === false ? 'text-red-700 font-bold' : ''}>
                    neutral max: {latestScorecard.neutral_max?.toFixed(2)} / {details.neutral_max?.threshold?.toFixed(1) ?? '—'}
                  </div>
                  <div className={details.trc_rmse?.passed === false ? 'text-red-700 font-bold' : ''}>
                    TRC RMSE: {latestScorecard.trc_rmse?.toFixed(2)} / {details.trc_rmse?.threshold?.toFixed(1) ?? '—'}
                  </div>
                  <div className={details.trc_max_deviation?.passed === false ? 'text-red-700 font-bold' : ''}>
                    TRC max: {latestScorecard.trc_max_deviation?.toFixed(2)} / {details.trc_max_deviation?.threshold?.toFixed(1) ?? '—'}
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

        {!latestScorecard && (
          <div className="mt-2 text-xs text-gray-500">
            No scorecards computed yet. Ingest a measurement and compute a scorecard to establish compliance.
          </div>
        )}
      </div>

      <div className="rounded-2xl border p-4 space-y-2">
        <div className="flex items-center justify-between">
          <div>
            <div className="text-sm font-semibold">Graphs</div>
            <div className="text-xs text-gray-600">Pick a graph_sha256 to render/export.</div>
          </div>
          <button
            className="rounded-lg border border-green-300 bg-green-50 px-3 py-1.5 text-xs font-medium text-green-800"
            disabled={data.graphs.length === 0}
            onClick={() => setCommitOpen(true)}
          >
            Commit Recipe
          </button>
        </div>

        <select
          className="w-full rounded-xl border p-2 font-mono text-sm"
          value={graphSha}
          onChange={(e) => setGraphSha(e.target.value)}
        >
          <option value="">-- select graph_sha256 --</option>
          {data.graphs.map((g) => (
            <option key={g.id} value={g.graph_sha256}>
              v{g.version} • {g.graph_sha256}
            </option>
          ))}
        </select>

        {latestGraph && (
          <div className="rounded-2xl border p-3 mt-2">
            <div className="text-xs font-mono text-gray-600">latest graph_json</div>
            <JsonBox value={parsedJson(latestGraph.graph ?? latestGraph.graph_json)} />
          </div>
        )}
      </div>

      <div className="rounded-2xl border p-4 space-y-2">
        <div className="text-sm font-semibold">Preview</div>
        <div className="flex gap-2 items-center flex-wrap">
          <select
            className="rounded-xl border p-2 text-sm"
            value={previewSize}
            onChange={(e) => setPreviewSize(Number(e.target.value) as 1024 | 2048)}
          >
            <option value={1024}>1024</option>
            <option value={2048}>2048</option>
          </select>
          <button className="rounded-xl border px-3 py-2 text-sm" disabled={!graphSha} onClick={enqueuePreview}>
            Enqueue preview
          </button>
          {renderId && <span className="text-xs font-mono text-gray-600">last render_id: {renderId}</span>}
        </div>
      </div>

      <div className="rounded-2xl border p-4 space-y-2">
        <ExportSpecForm onSubmit={(spec) => setExportSpec(spec)} />
        <button
          className="rounded-xl border px-3 py-2 text-sm disabled:opacity-50"
          disabled={!graphSha || !exportSpec}
          onClick={enqueueExport}
        >
          Enqueue master export
        </button>
      </div>

      <div className="rounded-2xl border p-4 space-y-2">
        {(() => {
          const summary = computeVerifySummary();
          return (
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div className="text-sm font-semibold">Renders</div>
              <div className="flex items-center gap-2 flex-wrap">
                <Chip label={`match: ${summary.match}`} kind="ok" />
                <Chip label={`mismatch: ${summary.mismatch}`} kind={summary.mismatch > 0 ? 'bad' : 'neutral'} />
                <Chip label={`missing: ${summary.missing}`} kind={summary.missing > 0 ? 'warn' : 'neutral'} />
                <Chip label={`auto-verify: last ${AUTO_VERIFY_N}`} kind="neutral" />
                <button
                  className="rounded-xl border px-3 py-2 text-xs"
                  onClick={onVerifyActionable}
                  disabled={bulkBusy !== null}
                  title="Verifies queued/running/failed renders (most actionable)"
                >
                  {bulkBusy === 'actionable' ? 'Verifying actionable\u2026' : 'Verify actionable'}
                </button>
                <button
                  className="rounded-xl border px-3 py-2 text-xs"
                  onClick={onVerifyAll}
                  disabled={bulkBusy !== null}
                  title="Verifies all renders (rate-limited)"
                >
                  {bulkBusy === 'all' ? 'Verifying all\u2026' : 'Verify all'}
                </button>
                {(() => {
                  const mismatches = getMismatchRows();
                  if (mismatches.length === 0) return null;
                  const sevPreview = classifyMismatchSeverity(mismatches);
                  return (
                    <>
                      <Chip
                        label={`severity: ${sevPreview.severity}`}
                        kind={sevPreview.severity === 'critical' ? 'bad' : 'warn'}
                      />
                      <button
                        className="rounded-xl border px-3 py-2 text-xs bg-red-50 text-red-700 border-red-200"
                        onClick={raiseIncidentFromMismatches}
                        disabled={incidentBusy}
                        title={`Raise ${sevPreview.severity} incident for ${mismatches.length} mismatch(es)`}
                      >
                        {incidentBusy ? 'Raising\u2026' : `Raise incident (${mismatches.length})`}
                      </button>
                    </>
                  );
                })()}
                {incidentResult && (
                  <span className="text-xs font-mono text-green-700">
                    {incidentResult}
                    {raisedIncidentId && raisedIncidentId !== 'unknown' && (
                      <>
                        {' '}
                        <a
                          className="underline"
                          href={`/admin/incidents/${encodeURIComponent(raisedIncidentId)}`}
                        >
                          View incident
                        </a>
                      </>
                    )}
                  </span>
                )}
                <button
                  className={`rounded-xl border px-3 py-2 text-xs ${mismatchesOnly ? 'bg-red-50 text-red-700 border-red-200' : ''}`}
                  onClick={() => setMismatchesOnly((v) => !v)}
                  disabled={summary.mismatch === 0}
                  title="When enabled, table shows only renders with fingerprint mismatches"
                >
                  {mismatchesOnly ? 'Showing mismatches' : 'Show mismatches only'}
                </button>
                <button
                  className="rounded-xl border px-3 py-2 text-xs"
                  onClick={exportMismatchesCsv}
                  disabled={summary.mismatch === 0}
                  title="Exports mismatch rows with stored/expected fingerprints and reason codes"
                >
                  Export mismatches CSV
                </button>
                <button
                  className="rounded-xl border px-3 py-2 text-xs"
                  onClick={exportVerifyBundleJson}
                  title="Exports session + renders + verify results as a JSON forensic bundle"
                >
                  Export verify bundle JSON
                </button>
              </div>
            </div>
          );
        })()}

        {/* ── Proof Fingerprint Verification Banner ──────────────────────── */}
        {proofVerifyBanner && (
          <div className={`rounded-2xl border p-4 ${
            proofVerifyBanner.status === 'match'
              ? 'bg-green-50 border-green-200'
              : proofVerifyBanner.severity === 'critical'
                ? 'bg-red-50 border-red-300'
                : 'bg-yellow-50 border-yellow-200'
          }`}>
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-sm font-semibold">
                  {proofVerifyBanner.status === 'match' ? 'Verification OK' : 'Verification Alert'}
                </div>
                <div className="mt-1 text-xs opacity-80">
                  {proofVerifyBanner.message} · render={proofVerifyBanner.render_id}
                </div>

                {proofVerifyBanner.status === 'mismatch' && (
                  <div className="mt-2 text-xs opacity-80">
                    severity={proofVerifyBanner.severity ?? 'warning'}
                    {proofVerifyBanner.action_id ? ` · action=${proofVerifyBanner.action_id}` : ''}
                    {proofVerifyBanner.approval_request_id ? ` · approval=${proofVerifyBanner.approval_request_id}` : ''}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-2">
                {proofVerifyBanner.incident_path && (
                  <a className="rounded-xl border px-3 py-2 text-xs bg-white" href={proofVerifyBanner.incident_path}>
                    Open incident
                  </a>
                )}
                {proofVerifyBanner.approval_path && (
                  <a className="rounded-xl border px-3 py-2 text-xs bg-white" href={proofVerifyBanner.approval_path}>
                    Open approvals
                  </a>
                )}
                <button
                  className="rounded-xl border px-3 py-2 text-xs bg-white"
                  onClick={() => setProofVerifyBanner(null)}
                >
                  Dismiss
                </button>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
              <div className="rounded-xl border bg-white p-2">
                <div className="opacity-70">Stored fingerprint</div>
                <div className="font-mono break-all">{proofVerifyBanner.stored_fp ?? '\u2014'}</div>
              </div>
              <div className="rounded-xl border bg-white p-2">
                <div className="opacity-70">Computed fingerprint</div>
                <div className="font-mono break-all">{proofVerifyBanner.computed_fp ?? '\u2014'}</div>
              </div>
            </div>
          </div>
        )}

        <div className="rounded-2xl border overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-gray-50">
              <tr>
                <th className="text-left p-3">created</th>
                <th className="text-left p-3">render</th>
                <th className="text-left p-3">kind</th>
                <th className="text-left p-3">status</th>
                <th className="text-left p-3">out_sha</th>
                <th className="text-left p-3">verify</th>
                <th className="text-left p-3">compliance</th>
                <th className="text-left p-3">actions</th>
              </tr>
            </thead>
            <tbody>
              {(() => {
                const rendersFiltered = mismatchesOnly
                  ? data.renders.filter((r) => verifyMap[r.id]?.status === 'mismatch')
                  : data.renders;
                return rendersFiltered.slice().sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
              })().map((r) => {
                const v = verifyMap[r.id];
                const badgeStatus: 'unknown' | 'match' | 'mismatch' | 'missing' =
                  v?.status === 'match' ? 'match' :
                  v?.status === 'mismatch' ? 'mismatch' :
                  v?.status === 'missing' ? 'missing' :
                  'unknown';

                const title =
                  v?.status === 'mismatch' ? `reason: ${v.mismatch_reason_code}\nstored: ${v.stored_fp}\nexpected: ${v.expected_fp}` :
                  v?.status === 'missing' ? 'fingerprint missing on render row' :
                  v?.status === 'match' ? 'fingerprint verified' :
                  '';

                return (
                  <tr key={r.id} className="border-t">
                    <td className="p-3 font-mono text-xs">{r.created_at}</td>
                    <td className="p-3 font-mono">{r.id}</td>
                    <td className="p-3 font-mono text-xs">{r.kind}</td>
                    <td className="p-3">
                      <RenderBadge status={r.status} />
                    </td>
                    <td className="p-3 font-mono text-xs">{r.out_sha256 ? `${r.out_sha256.slice(0, 12)}…` : '—'}</td>
                    <td className="p-3">
                      <VerifyBadge status={badgeStatus} title={title} />
                    </td>
                    <td className="p-3">
                      {(() => {
                        const c = renderComplianceMap[r.id];
                        if (c === 'compliant') return <Chip label="compliant" kind="ok" />;
                        if (c === 'noncompliant') return <Chip label="noncompliant" kind="bad" />;
                        return <Chip label="—" kind="neutral" />;
                      })()}
                    </td>
                    <td className="p-3 text-xs">
                      <div className="flex gap-2">
                        <button
                          className="rounded-xl border px-3 py-2 text-xs"
                          onClick={() => verifyRender(r.id)}
                          disabled={!!verifyBusy[r.id]}
                        >
                          {verifyBusy[r.id] ? 'Verifying\u2026' : 'Verify'}
                        </button>
                        {r.status === 'succeeded' && (
                          <button
                            className="rounded-xl border px-3 py-2 text-xs bg-blue-50 text-blue-700 border-blue-200"
                            onClick={() => verifyProofFingerprint(r.id)}
                            disabled={!!proofVerifyBusyId}
                            title="Re-reads output bytes from storage and verifies SHA-256. Auto-creates incident + attaches evidence if mismatch."
                          >
                            {proofVerifyBusyId === r.id ? 'Verifying proof\u2026' : 'Verify proof'}
                          </button>
                        )}
                        {(() => {
                          const pick = pickMeasurementForRender(r.id);
                          return (
                            <button
                              className="rounded-xl border px-3 py-2 text-xs bg-blue-50 text-blue-700 border-blue-200"
                              onClick={() => computeScorecardForRender(r.id)}
                              disabled={!!renderComputeBusy[r.id] || !pick}
                              title={pick
                                ? `${pick.source === 'render' ? 'Render-linked' : 'Session'} measurement: ${pick.meas.id} (${pick.meas.chart_type}, ${pick.meas.patch_count} patches)`
                                : 'No measurements available'}
                            >
                              {renderComputeBusy[r.id] ? 'Computing\u2026' : 'Scorecard'}
                            </button>
                          );
                        })()}
                        <a
                          className="underline text-xs leading-8"
                          href={`/v1/cms/renders/${encodeURIComponent(r.id)}/verify`}
                          target="_blank"
                          rel="noreferrer"
                        >
                          JSON
                        </a>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {(() => {
                const rendersFiltered = mismatchesOnly
                  ? data.renders.filter((r) => verifyMap[r.id]?.status === 'mismatch')
                  : data.renders;
                return rendersFiltered.length === 0 ? (
                  <tr>
                    <td className="p-3 text-gray-600" colSpan={8}>
                      {mismatchesOnly ? 'No fingerprint mismatches.' : 'No renders yet.'}
                    </td>
                  </tr>
                ) : null;
              })()}
            </tbody>
          </table>
        </div>
      </div>

      <div className="rounded-2xl border p-4 space-y-2">
        <div className="text-sm font-semibold">Manifests</div>
        {(data.manifests ?? []).length === 0 && <div className="text-sm text-gray-600">No manifests yet.</div>}
        {(data.manifests ?? []).map((manifest) => (
          <details key={manifest.id} className="rounded-xl border p-3">
            <summary className="cursor-pointer font-mono text-xs">
              {manifest.id} • {manifest.manifest_sha256}
            </summary>
            <div className="mt-2">
              <JsonBox value={parsedJson(manifest.manifest ?? manifest.manifest_json)} />
            </div>
          </details>
        ))}
      </div>

      <CommitHistoryPanel
        sessionId={sessionId}
        activeRecipeId={data.session.active_recipe_id ?? null}
        onActiveRecipeChange={(_recipeId: string) => load().catch(() => {})}
        onProofEnqueued={() => load().catch(() => {})}
      />

      <ScorecardPanel
        sessionId={sessionId}
        measurements={measurements}
        scorecards={scorecards}
        onScorecardsChange={setScorecards}
      />

      <EvidencePanel ref={evidencePanelRef} linkType="cms_session" linkId={sessionId} />

      <SignedAttachEvidenceModal
        open={incidentAttachOpen}
        onClose={() => setIncidentAttachOpen(false)}
        linkType="incident"
        linkId={raisedIncidentId ?? ''}
        evidenceId={incidentEvidenceId}
        onExecuted={({ action_id, approval_request_id }) => {
          const detail = approval_request_id
            ? `Approvals required: ${approval_request_id}`
            : `action: ${action_id ?? 'done'}`;
          setIncidentResult((prev) => prev ? `${prev} | Evidence attached (${detail})` : `Evidence attached (${detail})`);
          evidencePanelRef.current?.refresh();
        }}
      />

      <CommitRecipeModal
        open={commitOpen}
        onClose={() => setCommitOpen(false)}
        sessionId={sessionId}
        setActiveAfterCommit
        onCommitted={() => load().catch(() => {})}
      />
    </div>
  );
}
